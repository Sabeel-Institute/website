/**
 * The course check (see docs/deployment.md):
 *
 *   npm run course-check -- <folder> [<folder> ...]
 *     checks programs in this copy, after npm run build, as if everything
 *     about them were new. The AI takes part only when DEEPSEEK_API_KEY is set.
 *
 *   node scripts/course-check/run.mjs --pull-request <number> --sha <commit> --site <dist> --codes <file> --out <file>
 *     checks the programs a pull request changes; preview.yml runs this in a
 *     checkout of main, whose files it compares with the pull request's. It
 *     reads those through the GitHub API, and the built pages from <dist>, as
 *     data, and the flyers' QR codes from <codes> (written by
 *     scripts/flyer-codes.mjs in the build), and writes { state,
 *     description, body } to <file>; body is null when there is nothing to
 *     check.
 */
import { existsSync, readFileSync, readdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { parseArgs } from 'node:util';
import { readProgramPage } from '../program-page.mjs';
import { checkProgram, report } from './check.mjs';

const ROOT = 'src/content/programs/';
const LIVE = 'https://oursabeel.com';
/** More programs than this in one pull request is a site-wide edit, not a course change. */
const MAX_PROGRAMS = 10;
const PICTURE = /\.(?:webp|png|jpe?g|gif|avif|svg|tiff?)$/i;

function fail(message) {
  console.error(`course-check: ${message}\nUsage: npm run course-check -- <folder> [<folder> ...], after npm run build`);
  process.exit(1);
}

/** Everyone in src/content/team/, as "Ust. Mariam Sattar", for proofreading. */
function people() {
  const dir = 'src/content/team';
  return readdirSync(dir)
    .filter((f) => f.endsWith('.md'))
    .map((f) => {
      const text = readFileSync(join(dir, f), 'utf8');
      const field = (k) => new RegExp(`^${k}: *["']?(.*?)["']? *$`, 'm').exec(text)?.[1] ?? '';
      return `${field('honorific')} ${field('name')}`.trim();
    });
}

const readIf = (file) => (existsSync(file) ? readFileSync(file) : undefined);
const pageIn = (dist, folder) => {
  const file = join(dist, 'programs', folder, 'index.html');
  if (!existsSync(file)) return undefined;
  const page = readProgramPage(readFileSync(file, 'utf8'));
  return page.facts.length ? page : undefined;
};
const misnamedIn = (names) => names.filter((n) => PICTURE.test(n) && !['flyer.webp', 'image.webp'].includes(n));

async function local(folders) {
  const key = process.env.DEEPSEEK_API_KEY;
  // Locally the packages are installed, so the codes are read here.
  const { flyerCodes } = await import('../flyer-codes.mjs');
  const results = await Promise.all(
    folders.map(async (folder) => {
      const dir = join(ROOT, folder);
      if (!/^[a-z0-9-]+$/.test(folder) || !existsSync(dir)) fail(`there is no program folder ${dir}`);
      const read = (name) => readIf(join(dir, name));
      return checkProgram({
        folder, key, page: pageIn('dist', folder), flyer: read('flyer.webp'), image: read('image.webp'), people: people(),
        codes: existsSync(join(dir, 'flyer.webp')) ? await flyerCodes(join(dir, 'flyer.webp')) : [],
        changed: { flyer: true, image: true, alt: true }, misnamed: misnamedIn(readdirSync(dir)),
      });
    }),
  );
  const { state, body } = report(results, { noAi: key ? undefined : 'it runs on the pull request' });
  console.log(body);
  process.exitCode = state === 'failure' ? 1 : 0;
}

/** The build's QR codes, by folder: data from the pull request, so only strings are kept. */
function readCodes(file) {
  if (!file || !existsSync(file)) return {};
  try {
    const all = JSON.parse(readFileSync(file, 'utf8'));
    return Object.fromEntries(
      Object.entries(all).map(([folder, codes]) => [folder, Array.isArray(codes) ? codes.filter((c) => typeof c === 'string' && c.length < 2000).slice(0, 4) : []]),
    );
  } catch {
    return {};
  }
}

async function pullRequest({ number, sha, site, codes: codesFile }) {
  const codes = readCodes(codesFile);
  const repo = process.env.GITHUB_REPOSITORY;
  const api = async (path, accept = 'application/vnd.github+json') => {
    const res = await fetch(`https://api.github.com/repos/${repo}/${path}`, {
      headers: { accept, authorization: `Bearer ${process.env.GH_TOKEN}`, 'x-github-api-version': '2022-11-28' },
    });
    if (res.status === 404) return undefined;
    if (!res.ok) throw new Error(`GitHub answered ${res.status} for ${path}`);
    return res;
  };
  const files = [];
  for (let page = 1; ; page++) {
    const batch = await (await api(`pulls/${number}/files?per_page=100&page=${page}`)).json();
    files.push(...batch);
    if (batch.length < 100) break;
  }
  const programs = new Map();
  for (const f of files) {
    const [, folder, name] = /^src\/content\/programs\/([a-z0-9-]+)\/(.+)$/.exec(f.filename) ?? [];
    if (folder && f.status !== 'removed') programs.set(folder, [...(programs.get(folder) ?? []), name]);
  }

  const changes = [];
  for (const [folder, names] of programs) {
    // GitHub can list files that only main changed, when a branch has taken
    // in a newer main; a file is changed when it also differs from main's.
    const changed = new Map();
    for (const name of names) {
      const res = await api(`contents/${ROOT}${folder}/${encodeURIComponent(name)}?ref=${sha}`, 'application/vnd.github.raw+json');
      const bytes = res && Buffer.from(await res.arrayBuffer());
      const before = readIf(join(ROOT, folder, name));
      if (bytes && !(before && bytes.equals(before))) changed.set(name, { bytes, before });
    }
    const page = pageIn(site, folder);
    // A completed program, a draft, or one with its own page has only its pictures checked.
    if (changed.size && ((page && !page.completed) || [...changed.keys()].some((n) => PICTURE.test(n)))) changes.push({ folder, page, changed });
  }
  if (!changes.length) return { state: 'success', description: 'No current program or picture changed', body: null };

  // Current programs first: they are the ones the AI reads.
  const current = (c) => Boolean(c.page && !c.page.completed);
  changes.sort((a, b) => Number(current(b)) - Number(current(a)));
  const alt = (md) => /^imageAlt:.*$/m.exec(md?.toString() ?? '')?.[0];
  const results = await Promise.all(
    changes.slice(0, MAX_PROGRAMS).map(async ({ folder, page, changed }) => {
      const read = (name) => changed.get(name)?.bytes ?? readIf(join(ROOT, folder, name));
      const live = await fetch(`${LIVE}/programs/${folder}/`).then(async (r) => (r.ok ? readProgramPage(await r.text()) : undefined), () => undefined);
      const md = changed.get('index.md');
      return checkProgram({
        folder, page, live, flyer: read('flyer.webp'), image: read('image.webp'), key: process.env.DEEPSEEK_API_KEY,
        changed: { flyer: changed.has('flyer.webp'), image: changed.has('image.webp'), alt: Boolean(md) && alt(md.bytes) !== alt(md.before) },
        misnamed: misnamedIn([...changed.keys()]), people: people(), codes: Object.hasOwn(codes, folder) ? codes[folder] : [],
      });
    }),
  );
  const noAi = process.env.DEEPSEEK_API_KEY ? undefined : 'it runs only for members of the organization';
  return report(results, { sha, skipped: changes.slice(MAX_PROGRAMS).map((c) => c.folder), noAi });
}

const { values, positionals } = parseArgs({
  allowPositionals: true,
  options: { 'pull-request': { type: 'string' }, sha: { type: 'string' }, site: { type: 'string' }, codes: { type: 'string' }, out: { type: 'string' } },
});
if (values['pull-request']) {
  if (!/^\d+$/.test(values['pull-request']) || !/^[\da-f]{40}$/.test(values.sha ?? '') || !values.site || !values.out) {
    fail('--pull-request takes a number, and needs --sha <full commit>, --site <dist>, and --out <file>');
  }
  const result = await pullRequest({ number: values['pull-request'], sha: values.sha, site: values.site, codes: values.codes });
  writeFileSync(values.out, JSON.stringify(result));
  console.log(`${result.state}: ${result.description}`);
} else {
  if (!positionals.length) fail('name at least one program folder');
  await local(positionals);
}
