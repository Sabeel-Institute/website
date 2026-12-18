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

/** Every page address in a built site, for matching redirect globs. */
function pageRoutes(dist) {
  return readdirSync(dist, { recursive: true })
    .filter((file) => file.endsWith('.html'))
    .map((file) => {
      const posix = file.split('\\').join('/');
      if (posix === 'index.html') return '/';
      if (posix.endsWith('/index.html')) return `/${posix.slice(0, -'index.html'.length)}`;
      return `/${posix}`;
    });
}

/** A redirect source with its brace alternatives expanded. */
function expandBraces(source) {
  const match = /^([^{}]*)\{([^{}]*)\}(.*)$/.exec(source);
  if (!match) return [source];
  return match[2].split(',').flatMap((option) => expandBraces(`${match[1]}${option}${match[3]}`));
}

/** Whether a brace-expanded source path is a plain literal. */
const isLiteral = (path) => !/[*:?[\]!@()]/.test(path);

/**
 * A Firebase Hosting glob source as a regular expression: `**` matches any
 * characters, `*` any without `/`, `:name` one path segment (`:name*` the
 * rest), `?` one character without `/`, and `@(a|b)` either alternative.
 */
function globMatcher(pattern) {
  let re = '^';
  for (let i = 0; i < pattern.length; i++) {
    const c = pattern[i];
    if (c === '*') {
      if (pattern[i + 1] === '*') {
        re += '.*';
        i++;
      } else {
        // A lone `*` path segment needs at least one character: `/dir/*`
        // redirects children, not `/dir/` itself.
        const segmentStart = i === 0 || pattern[i - 1] === '/';
        const segmentEnd = i + 1 === pattern.length || pattern[i + 1] === '/';
        re += segmentStart && segmentEnd ? '[^/]+' : '[^/]*';
      }
    } else if (c === ':') {
      let j = i + 1;
      while (j < pattern.length && /\w/.test(pattern[j])) j++;
      if (pattern[j] === '*') {
        re += '.*';
        i = j;
      } else {
        re += '[^/]+';
        i = j - 1;
      }
    } else if (c === '?') re += '[^/]';
    else if (c === '@' && pattern[i + 1] === '(') {
      let depth = 0;
      let j = i + 1;
      for (; j < pattern.length; j++) {
        if (pattern[j] === '(') depth++;
        else if (pattern[j] === ')' && --depth === 0) break;
      }
      if (j < pattern.length) {
        const inner = pattern.slice(i + 2, j).split('|').map((part) => part.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')).join('|');
        re += `(?:${inner})`;
        i = j;
      } else re += '\\@';
    } else re += c.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  }
  return new RegExp(`${re}$`);
}

/** The page address a redirect source hides, if it hides one. */
function hiddenPage(source, served, pages) {
  for (const path of expandBraces(source)) {
    if (isLiteral(path)) {
      if (served(path) === 'page') return path;
      continue;
    }
    if (!pages.length) continue;
    const match = globMatcher(path);
    const hit = pages.find((route) => match.test(route) || (route !== '/' && match.test(route.slice(0, -1))));
    if (hit) return hit;
  }
  return undefined;
}

/**
 * Redirects that lead nowhere or hide a page: Firebase applies redirects
 * before serving pages. `served(path)` says whether the site has it; `pages`
 * are the build's page addresses, for matching wildcard sources.
 */
export function redirectProblems(redirects, served, pages = []) {
  const problems = [];
  for (const { source, destination } of redirects) {
    if (destination.startsWith('/') && !destination.includes(':') && !served(destination)) {
      problems.push(`firebase.json redirects ${source} to ${destination}, which is not a page on the site: point it at one that is`);
    }
    if (source) {
      const hidden = hiddenPage(source, served, pages);
      if (hidden) problems.push(`firebase.json redirects ${source}, so the page at ${hidden} can never be seen: remove the redirect, or move the page`);
    }
  }
  return problems;
}

const decodeQuotes = (text) =>
  text
    .replace(/&#0*39;|&#x0*27;|&apos;/gi, "'")
    .replace(/&quot;|&#0*34;|&#x0*22;/gi, '"');

const VISIBLE_ATTRS = new Set(['alt', 'title', 'placeholder', 'aria-label', 'aria-description', 'aria-valuetext', 'data-title', 'data-alt']);
const BLOCK_TAGS = /<\/?(?:address|article|aside|blockquote|br|dd|details|dialog|div|dl|dt|fieldset|figcaption|figure|footer|form|h[1-6]|header|hr|li|main|nav|ol|p|pre|section|summary|table|tbody|td|tfoot|th|thead|tr|ul)\b[^>]*>/gi;
const INLINE_TAGS = /<\/?(?:a|abbr|b|bdi|bdo|cite|data|del|dfn|em|i|ins|kbd|mark|q|rp|rt|ruby|s|samp|small|span|strong|sub|sup|time|u|var|wbr)\b[^>]*>/gi;

function visibleAttributes(html) {
  const attrs = [];
  for (const tag of html.matchAll(/<([a-z][\w:-]*)([^>]*)>/gi)) {
    const name = tag[1].toLowerCase();
    for (const attr of tag[2].matchAll(/([:\w-]+)\s*=\s*"([^"]*)"/g)) {
      const key = attr[1].toLowerCase();
      const visible =
        VISIBLE_ATTRS.has(key) ||
        (key === 'value' && name === 'input' && !/\btype\s*=\s*"?hidden"?/i.test(tag[2]));
      if (visible) attrs.push(decodeQuotes(attr[2]));
    }
  }
  return attrs;
}

/** Text people read in a page, with straight quotes, which the site writes curly (see Writing conventions in AGENTS.md). */
export function straightQuotes(html) {
  const withoutCode = html.replace(/<(script|style|pre|code|template)\b[\s\S]*?<\/\1>/gi, '');
  const svgs = [...withoutCode.matchAll(/<svg\b[\s\S]*?<\/svg>/gi)].map((m) => m[0]);
  const svgText = svgs.flatMap((svg) => [...svg.matchAll(/<(?:text|title)\b[^>]*>([\s\S]*?)<\/(?:text|title)>/gi)].map((m) => m[1]));
  const svgAttrs = svgs.flatMap(visibleAttributes);
  const shown = withoutCode.replace(/<svg\b[\s\S]*?<\/svg>/gi, '');
  const text = [
    ...shown
      .replace(INLINE_TAGS, '')
      .replace(BLOCK_TAGS, '\n')
      .replace(/<[^>]+>/g, '')
      .split('\n')
      .map((t) => decodeQuotes(t).replace(/\s+/g, ' ').trim()),
    ...[...visibleAttributes(shown), ...svgAttrs].map((t) => t.replace(/\s+/g, ' ').trim()),
    ...svgText.map((t) => decodeQuotes(t.replace(/<[^>]+>/g, '')).replace(/\s+/g, ' ').trim()),
  ];
  return text.filter((t) => t && /['"]/.test(t));
}

/** Every problem in the built site at `dist`, with firebase.json from the repository root. */
export function builtSiteProblems(dist, firebase = 'firebase.json') {
  const { redirects = [] } = JSON.parse(readFileSync(firebase, 'utf8')).hosting;
  const problems = redirectProblems(redirects, servedIn(dist), pageRoutes(dist));
  const quoted = new Map();
  for (const file of readdirSync(dist, { recursive: true }).filter((f) => f.endsWith('.html'))) {
    for (const t of straightQuotes(readFileSync(join(dist, file), 'utf8'))) quoted.set(t, [...(quoted.get(t) ?? []), file]);
  }
  for (const [t, files] of quoted) {
    const where = files.length > 1 ? `${files.length} pages, such as ${files[0]}` : files[0];
    problems.push(`straight quote in “${t.slice(0, 100)}” (${where}): write ’ or “ ”`);
  }
  return problems;
}
