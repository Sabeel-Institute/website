/**
 * Checks of the built site that no single page can make, run when the build
 * ends (astro.config.mjs): every redirect in firebase.json leads to a page,
 * and none hides one. Problems fail the build.
 */
import { existsSync, readFileSync, statSync } from 'node:fs';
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

/** A redirect source with its brace alternatives expanded. */
function expandBraces(source) {
  const match = /^([^{}]*)\{([^{}]*)\}(.*)$/.exec(source);
  if (!match) return [source];
  return match[2].split(',').flatMap((option) => expandBraces(`${match[1]}${option}${match[3]}`));
}

/**
 * Redirects that lead nowhere or hide a page: Firebase applies redirects
 * before serving pages. `served(path)` says whether the site has it. A
 * source with a wildcard is not compared with the pages.
 */
export function redirectProblems(redirects, served) {
  const problems = [];
  for (const { source, destination } of redirects) {
    if (destination.startsWith('/') && !destination.includes(':') && !served(destination)) {
      problems.push(`firebase.json redirects ${source} to ${destination}, which is not a page on the site: point it at one that is`);
    }
    const hidden = expandBraces(source).find((path) => !/[*:?[\]!@()]/.test(path) && served(path) === 'page');
    if (hidden) problems.push(`firebase.json redirects ${source}, so the page at ${hidden} can never be seen: remove the redirect, or move the page`);
  }
  return problems;
}

/** Every problem in the built site at `dist`, with firebase.json from the repository root. */
export function builtSiteProblems(dist, firebase = 'firebase.json') {
  const { redirects = [] } = JSON.parse(readFileSync(firebase, 'utf8')).hosting;
  return redirectProblems(redirects, servedIn(dist));
}
