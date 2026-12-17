/**
 * The course check (see docs/deployment.md):
 *
 *   npm run course-check -- <folder> [<folder> ...]
 *     checks programs in this copy, after npm run build, as if everything
 *     about them were new. The AI takes part only when DEEPSEEK_API_KEY is set.
 *
 *   node scripts/course-check/run.mjs --pull-request <number> --sha <commit> --site <dist> --out <file>
 *     checks the programs a pull request changes; preview.yml runs this from
 *     main. It reads the pull request's files through the GitHub API and its
 *     built pages from <dist>, as data, and writes { state, description,
 *     body } to <file>; body is null when the pull request changes no program.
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

const pageIn = (dist, folder) => {
  const file = join(dist, 'programs', folder, 'index.html');
  if (!existsSync(file)) return undefined;
  const page = readProgramPage(readFileSync(file, 'utf8'));
  return page.facts.length ? page : undefined;
};
const misnamedIn = (names) => names.filter((n) => PICTURE.test(n) && !['flyer.webp', 'image.webp'].includes(n));

async function local(folders) {
  const key = process.env.DEEPSEEK_API_KEY;
  const results = await Promise.all(
    folders.map((folder) => {
      const dir = join(ROOT, folder);
      if (!/^[a-z0-9-]+$/.test(folder) || !existsSync(dir)) fail(`there is no program folder ${dir}`);
      const read = (name) => (existsSync(join(dir, name)) ? readFileSync(join(dir, name)) : undefined);
      return checkProgram({
        folder, key, page: pageIn('dist', folder), flyer: read('flyer.webp'), image: read('image.webp'),
        changed: { flyer: true, image: true, alt: true }, misnamed: misnamedIn(readdirSync(dir)),
      });
    }),
  );
  const { state, body } = report(results, { noAi: key ? undefined : 'it runs on the pull request' });
  console.log(body);
  process.exitCode = state === 'failure' ? 1 : 0;
}

async function pullRequest({ number, sha, site }) {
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
    if (folder && f.status !== 'removed') programs.set(folder, [...(programs.get(folder) ?? []), { name, patch: f.patch ?? '' }]);
  }
  if (!programs.size) return { state: 'success', description: 'No program changed', body: null };

  // Current programs first: they are the ones the AI reads.
  const listed = [...programs.keys()].map((folder) => ({ folder, page: pageIn(site, folder) }));
  listed.sort((a, b) => Number(Boolean(a.page?.completed)) - Number(Boolean(b.page?.completed)));
  const checked = listed.slice(0, MAX_PROGRAMS);
  const results = await Promise.all(
    checked.map(async ({ folder, page }) => {
      const changes = programs.get(folder);
      const has = (name) => changes.some((c) => c.name === name);
      const read = async (name) => {
        const res = await api(`contents/${ROOT}${folder}/${name}?ref=${sha}`, 'application/vnd.github.raw+json');
        return res && Buffer.from(await res.arrayBuffer());
      };
      const live = await fetch(`${LIVE}/programs/${folder}/`).then(async (r) => (r.ok ? readProgramPage(await r.text()) : undefined), () => undefined);
      return checkProgram({
        folder, page, live, flyer: await read('flyer.webp'), image: await read('image.webp'), key: process.env.DEEPSEEK_API_KEY,
        changed: { flyer: has('flyer.webp'), image: has('image.webp'), alt: changes.some((c) => c.name === 'index.md' && /^[+-]\s*imageAlt:/m.test(c.patch)) },
        misnamed: misnamedIn(changes.map((c) => c.name)),
      });
    }),
  );
  const noAi = process.env.DEEPSEEK_API_KEY ? undefined : 'it runs only for members of the organization';
  return report(results, { sha, skipped: listed.slice(MAX_PROGRAMS).map((p) => p.folder), noAi });
}

const { values, positionals } = parseArgs({
  allowPositionals: true,
  options: { 'pull-request': { type: 'string' }, sha: { type: 'string' }, site: { type: 'string' }, out: { type: 'string' } },
});
if (values['pull-request']) {
  if (!/^\d+$/.test(values['pull-request']) || !/^[\da-f]{40}$/.test(values.sha ?? '') || !values.site || !values.out) {
    fail('--pull-request takes a number, and needs --sha <full commit>, --site <dist>, and --out <file>');
  }
  const result = await pullRequest({ number: values['pull-request'], sha: values.sha, site: values.site });
  writeFileSync(values.out, JSON.stringify(result));
  console.log(`${result.state}: ${result.description}`);
} else {
  if (!positionals.length) fail('name at least one program folder');
  await local(positionals);
}
