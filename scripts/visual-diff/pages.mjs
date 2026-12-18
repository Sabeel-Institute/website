// Which pages of the site the visual comparison screenshots (see run.mjs).
//
// A page whose HTML is identical in both builds renders identically as long
// as every file it shows or styles itself with is identical. Astro names the
// files it generates under _astro/ after a hash, so a page that loads changed
// styles, scripts, fonts or images has changed HTML. Any other file that
// differs (a file from public/, or a generated file that kept its name) is
// matched to the pages whose rendered resources name it; a style or script
// counts for the pages that load it. Files that only appear in metadata, such
// as the favicon or a link preview, are not screenshotted, and a file nothing
// names (the sitemap) changes no page.

import fs from 'node:fs/promises';
import path from 'node:path';

export async function classifyPages(before, after) {
  const beforeFiles = await listFiles(before);
  const afterFiles = await listFiles(after);
  const all = [...new Set([...beforeFiles, ...afterFiles])].sort();
  const same = async (file) =>
    (await fs.readFile(path.join(before, file))).equals(await fs.readFile(path.join(after, file)));

  // A file under _astro/ that only one build has is covered by the HTML check:
  // its name is new, so only pages whose HTML changed load it.
  const changedFiles = [];
  for (const file of all) {
    if (file.endsWith('.html')) continue;
    const inBoth = beforeFiles.has(file) && afterFiles.has(file);
    if (inBoth ? await same(file) : file.startsWith('_astro/')) continue;
    changedFiles.push(file);
  }

  const read = (root, file) => fs.readFile(path.join(root, file), 'utf8');
  const pages = [];
  const htmlFiles = all.filter((file) => file.endsWith('.html'));
  const pageAssetRefs = new Map();
  const assetPages = new Map(); // asset path -> Set of page routes loading it

  const addAsset = (route, asset) => {
    if (!asset) return;
    let refs = pageAssetRefs.get(route);
    if (!refs) pageAssetRefs.set(route, (refs = new Set()));
    refs.add(asset);
    let routes = assetPages.get(asset);
    if (!routes) assetPages.set(asset, (routes = new Set()));
    routes.add(route);
  };

  for (const file of htmlFiles) {
    const inAfter = afterFiles.has(file);
    const route = routeOf(file);
    const html = await read(inAfter ? after : before, file);
    const dir = path.posix.dirname(file);
    const baseDir = dir === '.' ? '' : dir;
    for (const asset of resourcesIn(html, baseDir)) addAsset(route, asset);
  }

  // Pages whose rendered resources changed, directly or through a changed CSS
  // or JS file their pages load.
  const pagesToCompare = new Set();
  for (const file of changedFiles) {
    for (const route of assetPages.get(file) ?? []) pagesToCompare.add(route);
    for (const [root, files] of [
      [before, beforeFiles],
      [after, afterFiles],
    ]) {
      for (const asset of files) {
        if (!/\.(css|js)$/.test(asset)) continue;
        const text = await read(root, asset);
        const matches = asset.endsWith('.css') ? cssReferencesFile(text, asset, file) : mentionsFile(text, file);
        if (!matches) continue;
        for (const route of assetPages.get(asset) ?? []) pagesToCompare.add(route);
      }
    }
  }

  for (const file of htmlFiles) {
    const inAfter = afterFiles.has(file);
    let status;
    if (!beforeFiles.has(file)) status = 'added';
    else if (!inAfter) status = 'removed';
    else if (!(await same(file))) status = 'changed';
    else status = pagesToCompare.has(routeOf(file)) ? 'changed' : 'unchanged';
    const html = await fs.readFile(path.join(inAfter ? after : before, file), 'utf8');
    pages.push({ route: routeOf(file), title: titleOf(html), status, inAfter });
  }
  return pages;
}

async function listFiles(root) {
  const entries = await fs.readdir(root, { recursive: true, withFileTypes: true });
  return new Set(
    entries
      .filter((entry) => entry.isFile())
      .map((entry) => path.relative(root, path.join(entry.parentPath, entry.name)).split(path.sep).join('/')),
  );
}

function routeOf(file) {
  if (file === 'index.html') return '/';
  if (file.endsWith('/index.html')) return `/${file.slice(0, -'index.html'.length)}`;
  return `/${file}`;
}

const ENTITIES = { amp: '&', lt: '<', gt: '>', quot: '"', apos: "'", nbsp: ' ' };

function decodeEntities(text) {
  return text.replace(/&(#x[0-9a-f]+|#[0-9]+|[a-z]+);/gi, (entity, name) => {
    if (name[0] !== '#') return ENTITIES[name.toLowerCase()] ?? entity;
    const code = name[1].toLowerCase() === 'x' ? parseInt(name.slice(2), 16) : Number(name.slice(1));
    return code <= 0x10ffff ? String.fromCodePoint(code) : entity;
  });
}

/** A URL as a file path relative to the build root, or undefined for an external or data URL. */
function assetPath(ref, baseDir) {
  const clean = decodeEntities(ref.trim()).replace(/[?#].*$/, '');
  if (!clean || /^(?:[a-z][a-z0-9+.-]*:|\/\/)/i.test(clean)) return undefined;
  let decoded;
  try {
    decoded = decodeURIComponent(clean);
  } catch {
    decoded = clean;
  }
  if (decoded.startsWith('/')) return decoded.slice(1);
  if (decoded.startsWith('./')) decoded = decoded.slice(2);
  const joined = baseDir ? path.posix.join(baseDir, decoded) : decoded;
  const normalized = path.posix.normalize(joined);
  return normalized.startsWith('..') ? undefined : normalized;
}

const ATTRS = /([:\w-]+)\s*=\s*(?:"([^"]*)"|'([^']*)'|([^\s>]+))/g;
function attrsOf(tag) {
  const attrs = {};
  for (const m of tag.matchAll(ATTRS)) attrs[m[1].toLowerCase()] = m[2] ?? m[3] ?? m[4] ?? '';
  return attrs;
}

function srcsetPaths(srcset, baseDir) {
  return srcset
    .split(',')
    .map((candidate) => candidate.trim().split(/\s+/)[0])
    .map((ref) => assetPath(ref, baseDir))
    .filter(Boolean);
}

/** The local files a page's rendered elements load. */
function resourcesIn(html, baseDir) {
  const assets = new Set();
  const add = (asset) => asset && assets.add(asset);
  const cleaned = html.replace(/<!--[\s\S]*?-->/g, '');
  // Keep opening tags so a <script src> is still seen; its body is not markup.
  const withoutCode = cleaned.replace(/<(script|style)\b([^>]*)>[\s\S]*?<\/\1>/gi, '<$1$2>');
  for (const tag of withoutCode.matchAll(/<(link|script|img|source|video|audio|embed|object|input)\b([^>]*)>/gi)) {
    const name = tag[1].toLowerCase();
    const attrs = attrsOf(tag[2]);
    if (name === 'link') {
      const rel = (attrs.rel ?? '').toLowerCase().split(/\s+/);
      if (rel.includes('stylesheet') || (rel.includes('preload') && !['icon', 'favicon'].some((r) => rel.includes(r)))) {
        add(assetPath(attrs.href ?? '', baseDir));
      }
    } else if (name === 'script') {
      add(assetPath(attrs.src ?? '', baseDir));
    } else if (name === 'input') {
      if ((attrs.type ?? '').toLowerCase() === 'image') add(assetPath(attrs.src ?? '', baseDir));
    } else {
      add(assetPath(attrs.src ?? '', baseDir));
      if (attrs.poster) add(assetPath(attrs.poster, baseDir));
      if (attrs.srcset) for (const asset of srcsetPaths(attrs.srcset, baseDir)) add(asset);
      if (attrs.data) add(assetPath(attrs.data, baseDir));
    }
    if (attrs.style) for (const ref of cssUrls(attrs.style)) add(assetPath(ref, baseDir));
  }
  // Inline styles and lazy-image data attributes can sit on any element.
  for (const tag of withoutCode.matchAll(/<([a-z][\w:-]*)([^>]*)>/gi)) {
    const attrs = attrsOf(tag[2]);
    if (attrs.style) for (const ref of cssUrls(attrs.style)) add(assetPath(ref, baseDir));
    for (const key of ['data-src', 'data-bg', 'data-background', 'data-poster']) {
      if (attrs[key]) add(assetPath(attrs[key], baseDir));
    }
    if (attrs['data-srcset']) for (const asset of srcsetPaths(attrs['data-srcset'], baseDir)) add(asset);
  }
  for (const style of cleaned.matchAll(/<style\b[^>]*>([\s\S]*?)<\/style>/gi)) {
    for (const ref of cssUrls(style[1])) add(assetPath(ref, baseDir));
  }
  return assets;
}

function cssUrls(text) {
  return [...text.matchAll(/url\(\s*(?:"([^"]*)"|'([^']*)'|([^'")]+))\s*\)/gi)].map((m) => m[1] ?? m[2] ?? m[3]);
}

/** Whether a CSS file's URLs point at `file`. */
function cssReferencesFile(text, cssFile, file) {
  const dir = path.posix.dirname(cssFile);
  const baseDir = dir === '.' ? '' : dir;
  const refs = new Set();
  for (const ref of cssUrls(text)) {
    const asset = assetPath(ref, baseDir);
    if (asset) refs.add(asset);
  }
  for (const match of text.matchAll(/@import\s+(?:url\(\s*)?["']([^"']+)["']/gi)) {
    const asset = assetPath(match[1], baseDir);
    if (asset) refs.add(asset);
  }
  return refs.has(file);
}

/** Whether JS text names a changed file, without matching a longer path's tail. */
function mentionsFile(text, file) {
  const escape = (s) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  const relative = [file, encodeURI(file)];
  const rooted = ['/' + file, '/' + encodeURI(file)];
  return (
    relative.some((name) => new RegExp(`(?<![\\w./-])${escape(name)}(?![\\w./-])`).test(text)) ||
    rooted.some((name) => new RegExp(`(?<![\\w.-])${escape(name)}(?![\\w./-])`).test(text))
  );
}

// The page's title up to " | ", which leaves out the site name.
function titleOf(html) {
  const raw = html.match(/<title[^>]*>([\s\S]*?)<\/title>/i)?.[1].split(' | ')[0].trim() ?? '';
  return decodeEntities(raw);
}
