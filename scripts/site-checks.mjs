/**
 * Checks of the built site that no single page can make, run when the build
 * ends (astro.config.mjs): every redirect in firebase.json leads to a page,
 * none hides one, and no page shows a straight quote. Problems fail the
 * build.
 */
import { existsSync, readFileSync, readdirSync, statSync } from 'node:fs';
import { join } from 'node:path';

/**
 * What the built site at `dist` serves at a path: 'page' for an address like
 * "/programs/" (dist/programs/index.html), 'file' for a file such as
 * "/index.html" or "/favicon.ico", or undefined.
 */
export const servedIn = (dist) => (path) => {
  const file = join(dist, decodeURI(path.replace(/[?#].*$/, '')));
  if (existsSync(join(file, 'index.html'))) return 'page';
  return existsSync(file) && statSync(file).isFile() ? 'file' : undefined;
};

/** "/a{,/}" as "/a" and "/a/"; undefined for a pattern (`*`, `:name`, `?`, `[`). */
function literal(source) {
  const [, head, options, tail] = /^([^{]*)\{([^}]*)\}(.*)$/.exec(source) ?? [, source, '', ''];
  const paths = options.split(',').map((o) => `${head}${o}${tail}`);
  return paths.some((p) => /[*:?[!{]/.test(p)) ? undefined : paths;
}

/**
 * Redirects that lead nowhere or hide a page: Firebase applies redirects
 * before serving pages. `served(path)` says whether the site has it.
 */
export function redirectProblems(redirects, served) {
  const problems = [];
  for (const { source, destination } of redirects) {
    if (destination.startsWith('/') && !destination.includes(':') && !served(destination)) {
      problems.push(`firebase.json redirects ${source} to ${destination}, which is not a page on the site: point it at one that is`);
    }
    const hidden = literal(source)?.find((p) => served(p) === 'page');
    if (hidden) problems.push(`firebase.json redirects ${source}, so the page at ${hidden} can never be seen: remove the redirect, or move the page`);
  }
  return problems;
}

/** Text people read in a page, with straight quotes, which the site writes curly (see Writing conventions in AGENTS.md). */
export function straightQuotes(html) {
  const shown = html.replace(/<(script|style|pre|code|template|svg)\b[\s\S]*?<\/\1>/g, '');
  const alts = [...shown.matchAll(/\balt="([^"]*)"/g)].map((m) => m[1]);
  const text = [...shown.replace(/<[^>]+>/g, '\n').split('\n'), ...alts].map((t) => t.replace(/&#0*39;|&#x0*27;|&apos;/gi, "'").replace(/&quot;|&#0*34;/g, '"'));
  return text.filter((t) => /\w['"]|['"]\w/.test(t)).map((t) => t.trim());
}

/** Every problem in the built site at `dist`, with firebase.json from the repository root. */
export function builtSiteProblems(dist, firebase = 'firebase.json') {
  const { redirects = [] } = JSON.parse(readFileSync(firebase, 'utf8')).hosting;
  const problems = redirectProblems(redirects, servedIn(dist));
  const quoted = new Map();
  for (const file of readdirSync(dist, { recursive: true }).filter((f) => f.endsWith('.html'))) {
    for (const t of straightQuotes(readFileSync(join(dist, file), 'utf8'))) quoted.set(t, [...(quoted.get(t) ?? []), file]);
  }
  for (const [t, files] of quoted) {
    const where = files.length > 1 ? `${files.length} pages, such as ${files[0]}` : files[0];
    problems.push(`straight quote in “${t.slice(0, 80)}” (${where}): write ’ or “ ”`);
  }
  return problems;
}
