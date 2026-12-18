// Which pages the visual comparison screenshots (scripts/visual-diff/pages.mjs).
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { test } from 'node:test';
import { classifyPages } from '../scripts/visual-diff/pages.mjs';

/** Two small builds: `change` edits a copy of the first. */
function builds(change) {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'pages-'));
  const before = path.join(root, 'before');
  const page = (route, extra = '') =>
    `<title>${route} | Sabeel</title><link rel="icon" href="/icon-32.png"><link rel="stylesheet" href="/_astro/site.abc.css">${extra}`;
  for (const [file, text] of Object.entries({
    'index.html': page('Home'),
    'about/index.html': page('About'),
    'programs/a/index.html': page('A', '<img src="/photo.png">'),
    '_astro/site.abc.css': 'body { background: url(/decor.png) }',
    'icon-32.png': 'icon',
    'photo.png': 'photo',
    'decor.png': 'decor',
    'sitemap-0.xml': '<url>/about/</url>',
  })) {
    fs.mkdirSync(path.dirname(path.join(before, file)), { recursive: true });
    fs.writeFileSync(path.join(before, file), text);
  }
  const after = path.join(root, 'after');
  fs.cpSync(before, after, { recursive: true });
  change(after);
  return { before, after };
}

async function statuses(change) {
  const { before, after } = builds(change);
  return Object.fromEntries((await classifyPages(before, after)).map((p) => [p.route, p.status]));
}

test('a new course adds its page and changes no other, though the sitemap changes', async () => {
  const result = await statuses((dir) => {
    fs.mkdirSync(path.join(dir, 'programs/b'));
    fs.writeFileSync(path.join(dir, 'programs/b/index.html'), '<title>B | Sabeel</title>');
    fs.appendFileSync(path.join(dir, 'sitemap-0.xml'), '<url>/programs/b/</url>');
  });
  assert.deepEqual(result, { '/': 'unchanged', '/about/': 'unchanged', '/programs/a/': 'unchanged', '/programs/b/': 'added' });
});

test('a changed file is compared on the pages that name it', async () => {
  const result = await statuses((dir) => fs.appendFileSync(path.join(dir, 'photo.png'), '!'));
  assert.deepEqual(result, { '/': 'unchanged', '/about/': 'unchanged', '/programs/a/': 'changed' });
});

test('every page is compared when a file every page names changes', async () => {
  const result = await statuses((dir) => fs.appendFileSync(path.join(dir, 'icon-32.png'), '!'));
  assert.deepEqual(Object.values(result), ['changed', 'changed', 'changed']);
});

test('every page is compared when a file a stylesheet names changes', async () => {
  const result = await statuses((dir) => fs.appendFileSync(path.join(dir, 'decor.png'), '!'));
  assert.deepEqual(Object.values(result), ['changed', 'changed', 'changed']);
});

test('a page whose HTML changed is compared, and a removed page is reported', async () => {
  const result = await statuses((dir) => {
    fs.appendFileSync(path.join(dir, 'about/index.html'), '<p>new</p>');
    fs.rmSync(path.join(dir, 'programs/a'), { recursive: true });
  });
  assert.deepEqual(result, { '/': 'unchanged', '/about/': 'changed', '/programs/a/': 'removed' });
});
