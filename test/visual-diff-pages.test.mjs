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

test('a changed favicon, which no screenshot shows, compares no page', async () => {
  const result = await statuses((dir) => fs.appendFileSync(path.join(dir, 'icon-32.png'), '!'));
  assert.deepEqual(Object.values(result), ['unchanged', 'unchanged', 'unchanged']);
});

test('every page is compared when a file a shared stylesheet names changes', async () => {
  const result = await statuses((dir) => fs.appendFileSync(path.join(dir, 'decor.png'), '!'));
  assert.deepEqual(Object.values(result), ['changed', 'changed', 'changed']);
});

test('a file named only in one page stylesheet compares only the pages loading that stylesheet', async () => {
  const result = await statuses((dir) => {
    fs.mkdirSync(path.join(dir, 'guide'), { recursive: true });
    fs.writeFileSync(path.join(dir, 'guide/index.html'), '<title>Guide | Sabeel</title><link rel="stylesheet" href="/_astro/guide.abc.css">');
    fs.writeFileSync(path.join(dir, '_astro/guide.abc.css'), 'body { background: url(/guide-photo.png) }');
    fs.writeFileSync(path.join(dir, 'guide-photo.png'), 'photo');
  });
  // A second change after the new page exists: only the guide loads its stylesheet.
  const { before, after } = (() => {
    const root = fs.mkdtempSync(path.join(os.tmpdir(), 'pages-'));
    const a = path.join(root, 'before');
    const b = path.join(root, 'after');
    for (const [file, text] of Object.entries({
      'index.html': '<title>Home | Sabeel</title><link rel="stylesheet" href="/_astro/site.abc.css">',
      'guide/index.html': '<title>Guide | Sabeel</title><link rel="stylesheet" href="/_astro/guide.abc.css">',
      '_astro/site.abc.css': 'body { color: black }',
      '_astro/guide.abc.css': 'body { background: url(/guide-photo.png) }',
      'guide-photo.png': 'photo',
    })) {
      fs.mkdirSync(path.dirname(path.join(a, file)), { recursive: true });
      fs.writeFileSync(path.join(a, file), text);
    }
    fs.cpSync(a, b, { recursive: true });
    fs.appendFileSync(path.join(b, 'guide-photo.png'), '!');
    return { before: a, after: b };
  })();
  assert.deepEqual(
    Object.fromEntries((await classifyPages(before, after)).map((p) => [p.route, p.status])),
    { '/': 'unchanged', '/guide/': 'changed' },
  );
  assert.deepEqual(result, { '/': 'unchanged', '/about/': 'unchanged', '/programs/a/': 'unchanged', '/guide/': 'added' });
});

test('resources of every kind on nested pages and scripts are matched', async () => {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'pages-'));
  const before = path.join(root, 'before');
  const after = path.join(root, 'after');
  const files = {
    'index.html':
      '<title>Home | Sabeel</title><link rel="stylesheet" href="/_astro/site.css"><script src="/app.js"></script>' +
      '<div style="background:url(/hero.png)"></div><!-- <img src="/commented.png"> -->',
    'about/index.html': '<title>About | Sabeel</title><link rel="stylesheet" href="/_astro/site.css"><img src="photo.png"><img data-src="/lazy.png">',
    'about/photo.png': 'photo',
    'lazy.png': 'lazy',
    'app.js': 'const a = "./images/spin.png"; const b = "../images/other.png";',
    'hero.png': 'hero',
    'commented.png': 'commented',
    'images/hero.png': 'images',
    'images/spin.png': 'spin',
    'images/other.png': 'other',
    'old/hero.png': 'old',
    '_astro/site.css': 'body { background: url(/old/hero.png) }',
  };
  for (const [file, text] of Object.entries(files)) {
    fs.mkdirSync(path.dirname(path.join(before, file)), { recursive: true });
    fs.writeFileSync(path.join(before, file), text);
  }
  fs.cpSync(before, after, { recursive: true });
  const statusOf = async () => Object.fromEntries((await classifyPages(before, after)).map((p) => [p.route, p.status]));
  // Changing a nested relative photo marks only /about/.
  fs.appendFileSync(path.join(after, 'about/photo.png'), '!');
  assert.deepEqual(await statusOf(), { '/': 'unchanged', '/about/': 'changed' });
  // Restore and test script, inline style, data-src, comment, and CSS path collision.
  fs.copyFileSync(path.join(before, 'about/photo.png'), path.join(after, 'about/photo.png'));
  for (const [file, expected] of [
    ['app.js', { '/': 'changed', '/about/': 'unchanged' }],
    ['hero.png', { '/': 'changed', '/about/': 'unchanged' }],
    ['lazy.png', { '/': 'unchanged', '/about/': 'changed' }],
    ['commented.png', { '/': 'unchanged', '/about/': 'unchanged' }],
    ['images/hero.png', { '/': 'unchanged', '/about/': 'unchanged' }],
    ['images/spin.png', { '/': 'changed', '/about/': 'unchanged' }],
    ['images/other.png', { '/': 'changed', '/about/': 'unchanged' }],
  ]) {
    fs.copyFileSync(path.join(before, file), path.join(after, file));
    fs.appendFileSync(path.join(after, file), '!');
    assert.deepEqual(await statusOf(), expected, file);
    fs.copyFileSync(path.join(before, file), path.join(after, file));
  }
});

test('a changed file whose name is URL-encoded in a page compares that page', async () => {
  const { before, after } = (() => {
    const root = fs.mkdtempSync(path.join(os.tmpdir(), 'pages-'));
    const a = path.join(root, 'before');
    const b = path.join(root, 'after');
    for (const [file, text] of Object.entries({
      'index.html': '<title>Home | Sabeel</title><link rel="stylesheet" href="/_astro/site.abc.css"><img src="/my%20photo.png">',
      '_astro/site.abc.css': 'body { color: black }',
      'my photo.png': 'photo',
    })) {
      fs.mkdirSync(path.dirname(path.join(a, file)), { recursive: true });
      fs.writeFileSync(path.join(a, file), text);
    }
    fs.cpSync(a, b, { recursive: true });
    fs.appendFileSync(path.join(b, 'my photo.png'), '!');
    return { before: a, after: b };
  })();
  assert.deepEqual(
    Object.fromEntries((await classifyPages(before, after)).map((p) => [p.route, p.status])),
    { '/': 'changed' },
  );
});

test('a page whose HTML changed is compared, and a removed page is reported', async () => {
  const result = await statuses((dir) => {
    fs.appendFileSync(path.join(dir, 'about/index.html'), '<p>new</p>');
    fs.rmSync(path.join(dir, 'programs/a'), { recursive: true });
  });
  assert.deepEqual(result, { '/': 'unchanged', '/about/': 'changed', '/programs/a/': 'removed' });
});
