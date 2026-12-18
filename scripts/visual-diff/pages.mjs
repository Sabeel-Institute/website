// Which pages of the site the visual comparison screenshots (see run.mjs).
//
// A page whose HTML is identical in both builds renders identically as long
// as every file it loads is identical. Astro names the files it generates
// under _astro/ after a hash, so a page that loads changed styles, scripts,
// fonts or images has changed HTML. Any other file that differs (a file from
// public/, or a generated file that kept its name) is looked for by name:
// the pages whose HTML names it are compared, and every page is when a style
// or script names it. A file nothing names, such as the sitemap, changes no
// page.

import fs from 'node:fs/promises';
import path from 'node:path';

/** Every page in both builds, with its route, title, and status: added, removed, changed, or unchanged. */
export async function classifyPages(before, after) {
  const beforeFiles = await listFiles(before);
  const afterFiles = await listFiles(after);
  const all = [...new Set([...beforeFiles, ...afterFiles])].sort();
  const same = async (file) =>
    (await fs.readFile(path.join(before, file))).equals(await fs.readFile(path.join(after, file)));

  // A file under _astro/ that only one build has is covered by the HTML check:
  // its name is new, so only pages whose HTML changed load it.
  const changedNames = [];
  for (const file of all) {
    if (file.endsWith('.html')) continue;
    const inBoth = beforeFiles.has(file) && afterFiles.has(file);
    if (inBoth ? await same(file) : file.startsWith('_astro/')) continue;
    changedNames.push(path.posix.basename(file));
  }
  const namesChanged = (text) => changedNames.find((name) => text.includes(name));
  const read = (root, file) => fs.readFile(path.join(root, file), 'utf8');
  // A style or script may load a file on any page.
  let everyPage = false;
  for (const [root, files] of changedNames.length ? [[before, beforeFiles], [after, afterFiles]] : []) {
    for (const file of [...files].filter((name) => /\.(css|js)$/.test(name))) {
      const name = namesChanged(await read(root, file));
      if (name) {
        console.log(`${name} differs and ${file} names it, so every page is compared`);
        everyPage = true;
        break;
      }
    }
    if (everyPage) break;
  }

  const pages = [];
  for (const file of all.filter((name) => name.endsWith('.html'))) {
    const inAfter = afterFiles.has(file);
    let status;
    if (!beforeFiles.has(file)) status = 'added';
    else if (!inAfter) status = 'removed';
    else if (everyPage || !(await same(file))) status = 'changed';
    else status = changedNames.length && namesChanged(await read(after, file)) ? 'changed' : 'unchanged';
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

const ENTITIES = { amp: '&', lt: '<', gt: '>', quot: '"', apos: "'", nbsp: ' ' };

// The page's title up to " | ", which leaves out the site name.
function titleOf(html) {
  const raw = html.match(/<title[^>]*>([\s\S]*?)<\/title>/i)?.[1].split(' | ')[0].trim() ?? '';
  return raw.replace(/&(#x[0-9a-f]+|#[0-9]+|[a-z]+);/gi, (entity, name) => {
    if (name[0] !== '#') return ENTITIES[name.toLowerCase()] ?? entity;
    const code = name[1].toLowerCase() === 'x' ? parseInt(name.slice(2), 16) : Number(name.slice(1));
    return code <= 0x10ffff ? String.fromCodePoint(code) : entity;
  });
}
