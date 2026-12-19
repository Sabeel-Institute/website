// Compares two builds of the site and writes a visual report.
//
//   node scripts/visual-diff/run.mjs --before <dist> --after <dist> --out <dir>
//
// Both builds are served locally. Playwright's Chromium screenshots, in both
// builds, each page whose HTML differs, on a phone and a desktop screen, and
// pixelmatch compares the screenshots pixel for pixel. For a page that
// differs, changes.mjs pairs what the two versions show and says what
// changed, from the lists collect.mjs makes of each. A
// page that cannot be captured is reported as such rather than stopping the
// run. The report folder holds index.html (the page reviewers read),
// summary.json (counts for the pull request comment) and the images it shows.
//
// The report is published on the Firebase preview, whose data transfer counts
// against the same quota as the live site. It therefore shows screenshots for
// at most MAX_SHOWN pages, and only for the screens on which a page changed.

import { createHash } from 'node:crypto';
import { createReadStream } from 'node:fs';
import fs from 'node:fs/promises';
import { createServer } from 'node:http';
import os from 'node:os';
import path from 'node:path';
import { parseArgs } from 'node:util';
import pixelmatch from 'pixelmatch';
import { chromium } from 'playwright';
import sharp from 'sharp';
import { findChanges } from './changes.mjs';
import { collect } from './collect.mjs';
import { renderSummary } from './summary.mjs';

const VIEWPORTS = [
  { label: 'phone', width: 390, height: 844 },
  { label: 'desktop', width: 1440, height: 900 },
];
const MAX_SHOWN = 20;
// How long a page may take to load its images and fonts before it is
// screenshotted as it is.
const WAIT = 10000;
// The clock every page sees, so that anything worked out from today's date
// is the same in both builds.
const CLOCK = new Date('2026-01-01T12:00:00Z');
// Pages that look different are captured a second time, and the second result
// stands, when there are at most this many of them.
const RECHECK_MAX = 40;
// Changes shown with pictures; the report lists any more in words. A change
// that looks the same on several pages counts once.
const PICTURED_MAX = 60;
// Pixels of the page beside and above and below a change in its pictures,
// so the heading it comes under is usually in them, and their most height.
const CROP_SIDE = 48;
const CROP_MARGIN = 120;
const CROP_HEIGHT = 1600;
// Screenshots taken at the same time on the first pass: GitHub's runners
// have four cores, and more at once can crash Chromium on the tallest pages.
const CAPTURES = Math.min(os.availableParallelism(), 4);
// Colour of changed pixels in the difference images.
const CHANGED = [255, 0, 255];
// WebP cannot encode taller images; those are published as JPEG, and images
// taller than JPEG allows are scaled down to fit.
const WEBP_MAX = 16383;
const JPEG_MAX = 65500;

const TYPES = {
  '.avif': 'image/avif',
  '.css': 'text/css',
  '.gif': 'image/gif',
  '.html': 'text/html; charset=utf-8',
  '.ico': 'image/x-icon',
  '.jpeg': 'image/jpeg',
  '.jpg': 'image/jpeg',
  '.js': 'text/javascript',
  '.json': 'application/json',
  '.pdf': 'application/pdf',
  '.png': 'image/png',
  '.svg': 'image/svg+xml',
  '.txt': 'text/plain; charset=utf-8',
  '.webp': 'image/webp',
  '.woff': 'font/woff',
  '.woff2': 'font/woff2',
  '.xml': 'application/xml',
};

class UsageError extends Error {}

async function main() {
  const { before, after, out } = await readArgs();
  const pages = await classifyPages(before, after);
  const work = await fs.mkdtemp(path.join(os.tmpdir(), 'visual-diff-'));
  const { shown, groups } = await compareAndPublish(pages, { before, after, work, out }).finally(() =>
    fs.rm(work, { recursive: true, force: true }),
  );

  const count = (...statuses) => pages.filter((page) => statuses.includes(page.status)).length;
  const summary = {
    different: count('different'),
    added: count('added'),
    removed: count('removed'),
    failed: count('failed'),
    unchanged: count('unchanged', 'same'),
  };
  await fs.writeFile(path.join(out, 'summary.json'), `${JSON.stringify(summary, null, 2)}\n`);
  await fs.writeFile(path.join(out, 'index.html'), renderSummary({ pages, shown, groups, summary, viewports: VIEWPORTS }));
  console.log(
    `${summary.different} different, ${summary.added} added, ${summary.removed} removed, ` +
      `${summary.failed} not captured, ${summary.unchanged} unchanged. Report: ${path.join(out, 'index.html')}`,
  );
}

async function readArgs() {
  let values;
  try {
    ({ values } = parseArgs({
      options: {
        before: { type: 'string' },
        after: { type: 'string' },
        out: { type: 'string' },
      },
    }));
  } catch (error) {
    throw new UsageError(error.message);
  }
  for (const name of ['before', 'after', 'out']) {
    if (!values[name]) throw new UsageError(`--${name} is required`);
  }
  const before = path.resolve(values.before);
  const after = path.resolve(values.after);
  const out = path.resolve(values.out);
  for (const [name, dir] of [['before', before], ['after', after]]) {
    if (!(await isFile(path.join(dir, 'index.html')))) {
      throw new UsageError(`--${name} ${dir} is not a built site: it has no index.html`);
    }
  }
  const existing = await fs.readdir(out).catch((error) => {
    if (error.code === 'ENOENT') return [];
    throw new UsageError(`--out ${out} is not a usable folder: ${error.message}`);
  });
  if (existing.length) throw new UsageError(`--out ${out} must be empty or not exist yet`);
  return { before, after, out };
}

// Every page in either build, with a status: unchanged, changed, added or
// removed. Changed pages become different or same once their screenshots are
// compared, and any page becomes failed if a screenshot of it failed.
//
// Only pages whose HTML differs are screenshotted. Astro names every file it
// generates under _astro/ after a hash of its content, so a page that loads a
// changed image, style, script or font has changed HTML. Files outside
// _astro/ (icons, sitemap, robots.txt) are not drawn on any page.
async function classifyPages(before, after) {
  const beforeFiles = await listFiles(before);
  const afterFiles = await listFiles(after);
  const all = [...new Set([...beforeFiles, ...afterFiles])].filter((file) => file.endsWith('.html')).sort();
  const pages = [];
  for (const file of all) {
    const inAfter = afterFiles.has(file);
    const html = await fs.readFile(path.join(inAfter ? after : before, file));
    let status;
    if (!beforeFiles.has(file)) status = 'added';
    else if (!inAfter) status = 'removed';
    else status = html.equals(await fs.readFile(path.join(before, file))) ? 'unchanged' : 'changed';
    pages.push({ route: routeOf(file), title: titleOf(html.toString('utf8')), status, inAfter });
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

async function isFile(file) {
  return (await fs.stat(file).catch(() => null))?.isFile() ?? false;
}

function routeOf(file) {
  if (file === 'index.html') return '/';
  if (file.endsWith('/index.html')) return `/${file.slice(0, -'index.html'.length)}`;
  return `/${file}`;
}

const ENTITIES = { amp: '&', lt: '<', gt: '>', quot: '"', apos: "'", nbsp: '\u00a0' };

// The page's title up to " | ", which leaves out the site name.
function titleOf(html) {
  const raw = html.match(/<title[^>]*>([\s\S]*?)<\/title>/i)?.[1].split(' | ')[0].trim() ?? '';
  return raw.replace(/&(#x[0-9a-f]+|#[0-9]+|[a-z]+);/gi, (entity, name) => {
    if (name[0] !== '#') return ENTITIES[name.toLowerCase()] ?? entity;
    const code = name[1].toLowerCase() === 'x' ? parseInt(name.slice(2), 16) : Number(name.slice(1));
    return code <= 0x10ffff ? String.fromCodePoint(code) : entity;
  });
}

// Screenshots the pages that are not unchanged, settles whether each changed
// page looks different, and publishes images for the pages chosen by pick().
// Returns those pages.
async function compareAndPublish(pages, { before, after, work, out }) {
  const compared = pages.filter((page) => page.status !== 'unchanged');
  console.log(`${pages.length} pages, ${compared.length} to compare`);
  for (const page of compared) page.kind = page.status;
  if (compared.length) {
    await assess(compared, before, after, path.join(work, 'first'), CAPTURES);
    // Captures are repeatable, but a rare timing problem on a busy machine can
    // still spoil one, and a very tall page can crash Chromium while others
    // are captured beside it. Pages that look different or failed are captured
    // again, one at a time, unless so many changed that one spoiled capture
    // would not matter.
    const recheck = compared.filter((page) => page.status === 'different' || page.status === 'failed');
    if (recheck.length && recheck.length <= RECHECK_MAX) {
      console.log(`Capturing again the pages that differ or failed: ${recheck.length}`);
      await assess(recheck, before, after, path.join(work, 'again'), 1);
    }
  }
  const shown = pick(pages);
  await fs.mkdir(path.join(out, 'images'), { recursive: true });
  await eachLimit(shown, Math.max(1, Math.min(os.availableParallelism(), 4)), async (page, index) => {
    page.images = await publishImages(page, index, out);
  });
  const groups = groupChanges(pages);
  await eachLimit(groups.slice(0, PICTURED_MAX), Math.max(1, Math.min(os.availableParallelism(), 4)), async (group, index) => {
    for (const [label, example] of Object.entries(group.screens)) {
      example.crops = await publishCrops(example, path.join(work, `crop-${index}-${label}`), path.join(out, 'images', `change-${index}-${label}`));
    }
  });
  return { shown, groups };
}

// The changes of every page that looks different, each change once: an area
// of a page that changed the same way on other pages or the other screen
// (a new line in the footer, say) is one group, which names its pages.
// Groups on more pages come first, then in the order of the pages.
function groupChanges(pages) {
  const groups = new Map();
  for (const page of pages) {
    if (page.status !== 'different') continue;
    for (const { label } of VIEWPORTS) {
      const shot = page.shots[label];
      if (!shot.differs) continue;
      for (const area of shot.changes.areas) {
        let group = groups.get(area.signature);
        if (!group) groups.set(area.signature, (group = { pages: [], screens: {}, headings: new Set() }));
        if (!group.pages.includes(page)) group.pages.push(page);
        group.headings.add(heading(area));
        group.screens[label] ??= { page, shot, area };
      }
    }
  }
  return [...groups.values()].sort((a, b) => b.pages.length - a.pages.length);
}

// The heading the area's first change comes under.
const heading = (area) => area.changes.find((change) => change.section)?.section ?? '';

// Writes pictures of one area of a page, before and after, cut from the
// screenshots with some of the page around it. Both pictures cover the same
// columns, so they line up side by side. Returns them with each change's
// rectangle on each, in percent of the picture.
async function publishCrops({ shot, area }, scratch, target) {
  const crops = {};
  const x0 = Math.max(0, Math.floor(Math.min(area.before[0], area.after[0]) - CROP_SIDE));
  const x1 = Math.ceil(Math.max(area.before[0] + area.before[2], area.after[0] + area.after[2]) + CROP_SIDE);
  for (const side of ['before', 'after']) {
    const { width, height } = await sharp(shot[side]).metadata();
    const r = area[side];
    const left = Math.min(x0, width - 1);
    const top = Math.min(height - 1, Math.max(0, Math.floor(r[1] - CROP_MARGIN)));
    const box = {
      left,
      top,
      width: Math.max(1, Math.min(width, x1) - left),
      height: Math.max(1, Math.min(height, Math.ceil(r[1] + r[3] + CROP_MARGIN), top + CROP_HEIGHT) - top),
    };
    await sharp(shot[side]).extract(box).png({ compressionLevel: 1 }).toFile(`${scratch}-${side}.png`);
    const marks = area.changes
      .filter((change) => change.missing !== side && !(side === 'before' && change.kind === 'added') && !(side === 'after' && change.kind === 'removed'))
      .map((change) => {
        const [x, y, w, h] = change[side];
        const pct = (n, of) => +((100 * n) / of).toFixed(3);
        return { kind: change.kind, left: pct(x - box.left, box.width), top: pct(y - box.top, box.height), width: pct(w, box.width), height: pct(h, box.height) };
      });
    crops[side] = { ...(await publish(`${scratch}-${side}.png`, `${target}-${side}`)), marks, cut: r[1] + r[3] + CROP_MARGIN > box.top + box.height };
  }
  return crops;
}

/** Runs `fn` over `items`, at most `limit` at a time, keeping their order. */
async function eachLimit(items, limit, fn) {
  let next = 0;
  const workers = Array.from({ length: Math.min(limit, items.length) }, async () => {
    while (next < items.length) {
      const index = next++;
      await fn(items[index], index);
    }
  });
  await Promise.all(workers);
}

// Screenshots the pages in both builds into dir and sets each page's status:
// failed if a screenshot failed, otherwise added or removed as classified, or
// different or same once the screenshots of a changed page are compared.
async function assess(pages, before, after, dir, limit) {
  const shots = await capture(pages, before, after, dir, limit);
  await eachLimit(pages, Math.max(1, Math.min(os.availableParallelism(), 4)), async (page) => {
    page.shots = shots.get(page.route);
    page.failures = Object.entries(page.shots).flatMap(([label, shot]) => shot.failed.map((side) => `${side} on a ${label}`));
    if (page.failures.length) page.status = 'failed';
    else if (page.kind !== 'changed') page.status = page.kind;
    else {
      for (const [label, shot] of Object.entries(page.shots)) {
        Object.assign(shot, await compare(shot, path.join(dir, `diff-${shot.index}-${label}.png`)));
      }
      page.status = Object.values(page.shots).some((shot) => shot.differs) ? 'different' : 'same';
    }
  });
}

// The pages the report shows screenshots of: new and removed pages, then the
// pages that changed most, keeping at least half of the MAX_SHOWN places for
// changed pages when there are enough of them.
function pick(pages) {
  const newOrGone = pages.filter((page) => page.status === 'added' || page.status === 'removed');
  const different = pages
    .filter((page) => page.status === 'different')
    .sort((a, b) => score(b) - score(a));
  const first = newOrGone.slice(0, Math.max(MAX_SHOWN / 2, MAX_SHOWN - different.length));
  return [...first, ...different.slice(0, MAX_SHOWN - first.length)];
}

// The share of the page, in percent, that changed on the screen where it
// changed most.
function score(page) {
  return Math.max(...Object.values(page.shots).map((shot) => shot.mismatch));
}

// Screenshots the given pages in both builds into dir, limit at a time.
// Returns, for each route and viewport, the two screenshot files and the
// sides whose screenshot failed.
async function capture(pages, before, after, dir, limit) {
  const servers = await Promise.all([serve(before), serve(after)]);
  const urls = servers.map((server) => `http://127.0.0.1:${server.address().port}`);
  await fs.mkdir(dir, { recursive: true });
  const jobs = ['before', 'after'].flatMap((side, s) =>
    pages.flatMap((page, index) =>
      VIEWPORTS.map((viewport) => ({
        side,
        page,
        viewport,
        url: urls[s] + encodeRoute(page.route),
        file: path.join(dir, `${side}-${index}-${viewport.label}.png`),
      })),
    ),
  );
  const failures = [];
  // A crash can take the whole browser down with the captures in progress;
  // the captures after it start a new one.
  let launching = chromium.launch();
  const browser = async () => {
    const current = await launching;
    if (current.isConnected()) return current;
    if ((await launching) === current) launching = chromium.launch();
    return launching;
  };
  try {
    await eachLimit(jobs, limit, async (job) => {
      try {
        const pending = await screenshot(await browser(), job);
        if (pending.length) console.log(`${job.page.route} (${job.viewport.label}, ${job.side}): still loading after ${WAIT} ms, so stopped: ${pending.join(' ')}`);
      } catch (error) {
        job.failed = true;
        failures.push(`${job.side} ${job.page.route} (${job.viewport.label}): ${error.message.split('\n')[0]}`);
      }
    });
  } finally {
    await (await launching).close().catch(() => {});
    for (const server of servers) server.close();
  }
  if (failures.length) {
    console.warn(`Screenshots failed: ${failures.slice(0, 4).join('; ')}${failures.length > 4 ? `; and ${failures.length - 4} more` : ''}`);
  }

  const results = new Map();
  for (const [index, page] of pages.entries()) {
    const shots = {};
    for (const viewport of VIEWPORTS) {
      const [before, after] = ['before', 'after'].map((side) => jobs.find((job) => job.page === page && job.viewport === viewport && job.side === side));
      shots[viewport.label] = {
        index,
        before: before.file,
        after: after.file,
        failed: [before, after].filter((job) => job.failed).map((job) => job.side),
      };
    }
    results.set(page.route, shots);
  }
  return results;
}

// Loads one page in its own browser context and screenshots the whole of it.
// Reduced motion, a fixed clock, and a seeded Math.random make two loads of
// the same page behave the same way. Writes what the page shows, from
// collect(), next to the screenshot. Returns the images and fonts still
// loading when the wait ran out.
async function screenshot(browser, { url, viewport, file }) {
  const context = await browser.newContext({
    viewport: { width: viewport.width, height: viewport.height },
    reducedMotion: 'reduce',
  });
  try {
    const page = await context.newPage();
    await page.clock.setFixedTime(CLOCK);
    await page.addInitScript(() => {
      let seed = 1;
      Math.random = () => {
        seed = (seed * 16807) % 2147483647;
        return (seed - 1) / 2147483646;
      };
    });
    // settle() waits for the rest of the page, with a time limit.
    await page.goto(url, { waitUntil: 'domcontentloaded' });
    const pending = await page.evaluate(settle, WAIT);
    await page.screenshot({ path: file, fullPage: true });
    await fs.writeFile(itemsFile(file), JSON.stringify(await page.evaluate(collect)));
    return pending;
  } finally {
    await context.close();
  }
}

// Runs in the page before its screenshot. It loads lazy images and waits for
// the page, its visible images, and its web fonts, each for at most wait
// milliseconds. It then stops anything still loading, which would otherwise
// hold up the screenshot, and brings every animation and transition to a
// fixed state, so that two captures of the same page are identical pixel for
// pixel. Returns what was still loading.
async function settle(wait) {
  const timeout = () => new Promise((resolve) => setTimeout(resolve, wait));
  if (document.readyState !== 'complete') {
    await Promise.race([new Promise((resolve) => addEventListener('load', resolve, { once: true })), timeout()]);
  }
  // Images in closed tabs or hidden panels are never painted, and decoding
  // all of a large archive's hidden flyers at once can crash Chromium.
  const images = [...document.images].filter((img) => img.getClientRects().length > 0);
  for (const img of images) if (img.loading === 'lazy') img.loading = 'eager';
  // Wait for every visible image to finish loading or fail. img.decode()
  // alone is not enough: it can reject before the image has loaded, for
  // example when the browser replaces the image's request.
  const loaded = () => images.every((img) => img.complete);
  // performance.now() advances under the fixed clock; Date.now() would stay
  // frozen and leave a fresh decode wait for each image.
  const started = performance.now();
  for (let waited = 0; !loaded() && waited < wait; waited += 50) {
    await new Promise((resolve) => setTimeout(resolve, 50));
  }
  // Decode one at a time within what is left of the wait, rather than all at
  // once: a page such as Past Programs has many large flyer images.
  for (const img of images) {
    const left = wait - (performance.now() - started);
    if (left <= 0) break;
    await Promise.race([img.decode().catch(() => {}), new Promise((resolve) => setTimeout(resolve, left))]);
  }
  await Promise.race([document.fonts.ready, timeout()]);
  const pending = [];
  if (!loaded() || document.fonts.status !== 'loaded') {
    pending.push(...images.filter((img) => !img.complete).map((img) => img.currentSrc || img.src));
    if (!pending.length) pending.push('fonts');
    // Playwright's screenshot would otherwise wait for a font that never loads.
    window.stop();
  }
  // Let animations that scripts start on the next frames begin, then bring
  // them to a fixed state: finite animations jump to their end, endless ones
  // go back to the start.
  await new Promise((resolve) => requestAnimationFrame(() => requestAnimationFrame(resolve)));
  for (const animation of document.getAnimations()) {
    try {
      if (animation.effect?.getComputedTiming().endTime === Infinity) animation.cancel();
      else animation.finish();
    } catch {
      animation.cancel();
    }
  }
  for (const svg of document.querySelectorAll('svg')) {
    svg.pauseAnimations();
    svg.setCurrentTime(0);
  }
  return pending;
}

const itemsFile = (screenshot) => screenshot.replace(/\.png$/, '.json');

const encodeRoute = (route) => route.split('/').map(encodeURIComponent).join('/');

// Compares two screenshots exactly. Screenshots of different sizes are
// compared on the larger size, where pixels only one of them has count as
// changed. Writes the difference image to diffFile when they differ, and
// finds what changed between them (changes.mjs).
async function compare(shot, diffFile) {
  const [a, b] = await Promise.all([fs.readFile(shot.before), fs.readFile(shot.after)]);
  if (a.equals(b)) return { differs: false, mismatch: 0 };
  const [one, two] = await Promise.all(
    [a, b].map((png) => sharp(png).ensureAlpha().raw().toBuffer({ resolveWithObject: true })),
  );
  const width = Math.max(one.info.width, two.info.width);
  const height = Math.max(one.info.height, two.info.height);
  const pad = ({ data, info }) => {
    if (info.width === width && info.height === height) return data;
    const padded = Buffer.alloc(width * height * 4);
    for (let y = 0; y < info.height; y++) data.copy(padded, y * width * 4, y * info.width * 4, (y + 1) * info.width * 4);
    return padded;
  };
  const diff = Buffer.alloc(width * height * 4);
  pixelmatch(pad(one), pad(two), diff, width, height, { threshold: 0, includeAA: true, alpha: 0.3, diffColor: CHANGED });

  const commonWidth = Math.min(one.info.width, two.info.width);
  const commonHeight = Math.min(one.info.height, two.info.height);
  const pixels = new Uint32Array(diff.buffer, diff.byteOffset, width * height);
  const changed = new Uint32Array(new Uint8Array([...CHANGED, 255]).buffer)[0];
  let count = 0;
  const bounds = [Infinity, Infinity, -1, -1];
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      const i = y * width + x;
      if (x >= commonWidth || y >= commonHeight) pixels[i] = changed;
      if (pixels[i] !== changed) continue;
      count++;
      [bounds[0], bounds[1], bounds[2], bounds[3]] = [Math.min(bounds[0], x), Math.min(bounds[1], y), Math.max(bounds[2], x), Math.max(bounds[3], y)];
    }
  }
  // The files can differ while the pixels are the same.
  if (!count) return { differs: false, mismatch: 0 };
  await sharp(diff, { raw: { width, height, channels: 4 } })
    .png({ compressionLevel: 1 })
    .toFile(diffFile);
  const side = async (png, file) => ({
    items: JSON.parse(await fs.readFile(itemsFile(file), 'utf8')),
    image: { data: png.data, width: png.info.width, height: png.info.height },
  });
  const changes = findChanges(await side(one, shot.before), await side(two, shot.after));
  // Pixels can differ where nothing on the page explains it, such as a
  // shift of part of a pixel: then the area is wherever they differ.
  if (!changes.areas.length) {
    const r = [bounds[0], bounds[1], bounds[2] - bounds[0] + 1, bounds[3] - bounds[1] + 1];
    const change = { kind: 'other', what: 'region', before: r, after: r };
    changes.areas.push({ before: r, after: r, changes: [change], signature: `pixels|${shot.index}|${r}` });
  }
  return { differs: true, diff: diffFile, changes, mismatch: (100 * count) / (width * height) };
}

// Writes the images the summary shows for a page into out/images: the new
// screenshots of an added page, the old ones of a removed page, and before,
// after and difference images for each screen on which a page changed.
async function publishImages(page, index, out) {
  const images = {};
  for (const { label } of VIEWPORTS) {
    const shot = page.shots[label];
    const name = (kind) => path.join(out, 'images', `${index}-${label}-${kind}`);
    if (page.status === 'added') images[label] = { after: await publish(shot.after, name('after')) };
    else if (page.status === 'removed') images[label] = { before: await publish(shot.before, name('before')) };
    else if (shot.differs) {
      images[label] = {
        before: await publish(shot.before, name('before')),
        after: await publish(shot.after, name('after')),
        diff: await publish(shot.diff, name('diff')),
        changes: shot.changes.areas.map((area) => [Math.round(area.after[1])]),
        shifts: shot.changes.shifts,
      };
    }
  }
  return images;
}

// Returns the screenshot's own size, which the summary lays images out by,
// even when the published image is scaled down. The file name ends in a hash
// of its content: every run of a pull request is published at the same
// address, and a browser that cached an earlier run's image under the same
// name would otherwise show it under another page.
async function publish(source, target) {
  const { width, height } = await sharp(source).metadata();
  const webp = width <= WEBP_MAX && height <= WEBP_MAX;
  let image = sharp(source).flatten({ background: '#ffffff' });
  if (height > JPEG_MAX) image = image.resize({ height: JPEG_MAX });
  const data = await (webp ? image.webp({ quality: 80 }) : image.jpeg({ quality: 80, mozjpeg: true })).toBuffer();
  const hash = createHash('sha256').update(data).digest('hex').slice(0, 12);
  const file = `${target}-${hash}.${webp ? 'webp' : 'jpg'}`;
  await fs.writeFile(file, data);
  return { src: `images/${path.basename(file)}`, width, height };
}

// Serves a built site the way Firebase Hosting does for these requests:
// folders serve their index.html and missing files get 404.html.
async function serve(root) {
  const server = createServer(async (request, response) => {
    let file;
    try {
      file = path.join(root, decodeURIComponent(new URL(request.url, 'http://localhost').pathname));
    } catch {
      response.writeHead(400).end();
      return;
    }
    if ((await fs.stat(file).catch(() => null))?.isDirectory()) file = path.join(file, 'index.html');
    const found = file.startsWith(root + path.sep) && (await isFile(file));
    if (!found) {
      file = path.join(root, '404.html');
      if (!(await isFile(file))) {
        response.writeHead(404, { 'content-type': TYPES['.txt'] }).end('Not found');
        return;
      }
    }
    const type = TYPES[path.extname(file).toLowerCase()] ?? 'application/octet-stream';
    response.writeHead(found ? 200 : 404, { 'content-type': type });
    if (type.startsWith('text/html')) {
      // Make lazy images eager before the browser parses them, and give
      // sticky elements their own layer: otherwise Chromium sometimes draws a
      // sticky flyer figure one pixel off between identical captures. Both
      // builds are served the same way, and the live pages are unchanged.
      const html = (await fs.readFile(file, 'utf8'))
        .replace(/<img\b[^>]*>/gi, (tag) => tag.replace(/\sloading\s*=\s*["']lazy["']/i, ' loading="eager"'))
        .replace(/<\/head>/i, '<style>[class*="sticky"]{will-change:transform}</style></head>');
      response.end(html);
      return;
    }
    createReadStream(file)
      .on('error', () => response.destroy())
      .pipe(response);
  });
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
  return server;
}

try {
  await main();
} catch (error) {
  console.error(error instanceof UsageError ? `run.mjs: ${error.message}` : error);
  process.exitCode = error instanceof UsageError ? 2 : 1;
}
