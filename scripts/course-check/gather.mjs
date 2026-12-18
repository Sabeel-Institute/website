/**
 * What the course check reads for a pull request: the files it changes,
 * through the GitHub API, main's files in this checkout, the built pages,
 * the live pages, and the flyers' QR codes. run.mjs is the command.
 */
import { existsSync, readFileSync, readdirSync } from 'node:fs';
import { join } from 'node:path';
import { readProgramPage } from '../program-page.mjs';
import { checkProgram, report } from './check.mjs';

export const ROOT = 'src/content/programs/';
const LIVE = 'https://oursabeel.com';
/** More programs than this in one pull request is a site-wide edit, not a course change. */
const MAX_PROGRAMS = 10;
const PICTURE = /\.(?:webp|png|jpe?g|gif|avif|svg|tiff?)$/i;

/** Everyone in src/content/team/, as "Ust. Mariam Sattar", for proofreading. */
export function people() {
  const dir = 'src/content/team';
  return readdirSync(dir)
    .filter((f) => f.endsWith('.md'))
    .map((f) => {
      const text = readFileSync(join(dir, f), 'utf8');
      const field = (k) => new RegExp(`^${k}: *["']?(.*?)["']? *$`, 'm').exec(text)?.[1] ?? '';
      return `${field('honorific')} ${field('name')}`.trim();
    });
}

export const readIf = (file) => (existsSync(file) ? readFileSync(file) : undefined);
export const pageIn = (dist, folder) => {
  const file = join(dist, 'programs', folder, 'index.html');
  if (!existsSync(file)) return undefined;
  const page = readProgramPage(readFileSync(file, 'utf8'));
  return page.facts.length ? page : undefined;
};
export const misnamedIn = (names) => names.filter((n) => PICTURE.test(n) && !['flyer.webp', 'image.webp'].includes(n));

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

export async function pullRequest({ number, sha, site, codes: codesFile }) {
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
  /** Files this pull request deletes or renames away: the program has none, not main's. */
  const removed = new Set();
  const markRemoved = (path) => {
    const [, folder, name] = /^src\/content\/programs\/([a-z0-9-]+)\/(.+)$/.exec(path) ?? [];
    if (folder) removed.add(`${folder}/${name}`);
  };
  for (const f of files) {
    // A rename removes its old path even when the new path is outside the
    // program folder; a copy leaves the old file in place.
    if ((f.status === 'removed' || f.status === 'renamed') && f.previous_filename) markRemoved(f.previous_filename);
    const [, folder, name] = /^src\/content\/programs\/([a-z0-9-]+)\/(.+)$/.exec(f.filename) ?? [];
    if (!folder) continue;
    if (f.status === 'removed') markRemoved(f.filename);
    else programs.set(folder, [...(programs.get(folder) ?? []), name]);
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
      const read = (name) => (removed.has(`${folder}/${name}`) ? undefined : (changed.get(name)?.bytes ?? readIf(join(ROOT, folder, name))));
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
