// The instructions agents follow: one short AGENTS.md that sends them to a
// guide for the job, and error messages that send them to a section of one.
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { test } from 'node:test';

const read = (file) => fs.readFileSync(file, 'utf8');
const guides = fs.readdirSync('docs/guides').map((name) => `docs/guides/${name}`);
const headings = (file) => new Set([...read(file).matchAll(/^#{1,4} (.+)$/gm)].map((m) => m[1].replace(/ \(.*\)$/, '')));

test('AGENTS.md is the only instructions file, and short enough to be read whole', () => {
  // Claude Code skips AGENTS.md where a CLAUDE.md is; Codex reads no CLAUDE.md
  // and stops at 32 KiB; every agent follows a short file better.
  const files = execFileSync('git', ['ls-files', '--cached', '--others', '--exclude-standard'], { encoding: 'utf8' }).split('\n').filter((file) => fs.existsSync(file));
  assert.deepEqual(files.filter((file) => /(^|\/)(CLAUDE(\.local)?|AGENTS\.override)\.md$/.test(file)), []);
  const text = read('AGENTS.md');
  assert.ok(text.split('\n').length <= 200, 'AGENTS.md is over 200 lines: move what only some jobs need to docs/guides/');
  for (const file of ['AGENTS.md', ...guides]) assert.ok(Buffer.byteLength(read(file)) <= 25_000, `${file} is over 25 KB: split it by job`);
});

test('AGENTS.md lists every guide, and only files that exist', () => {
  const text = read('AGENTS.md');
  const named = new Set([...text.matchAll(/`((?:docs\/)?[\w/-]+\.md)`/g)].map((m) => (m[1].startsWith('docs/') ? m[1] : `docs/guides/${m[1]}`)));
  assert.deepEqual([...named].filter((file) => !fs.existsSync(file)), []);
  assert.deepEqual(guides.filter((file) => !named.has(file)), []);
});

test('the guides link to files and sections that exist', () => {
  const broken = [];
  for (const file of ['AGENTS.md', ...guides, 'docs/maintaining-site.md', 'docs/maintaining-checks.md', 'docs/deployment.md']) {
    for (const [, target] of read(file).matchAll(/\]\(([\w./-]+\.md)\)/g)) {
      if (!fs.existsSync(path.join(path.dirname(file), target))) broken.push(`${file}: ${target}`);
    }
    for (const [, section, target] of read(file).matchAll(/[Ss]ee\s+([A-Z][\w,& ]+?(?:\n\s*[\w,& ]+?)?)\s+in\s+\[([\w-]+\.md)\]/g)) {
      const to = path.join(path.dirname(file), target);
      if (fs.existsSync(to) && !headings(to).has(section.replace(/\s+/g, ' ')) && !read(to).includes(`**${section.replace(/\s+/g, ' ')}`)) broken.push(`${file}: ${section} in ${target}`);
    }
  }
  assert.deepEqual(broken, []);
});

test('every "see … in docs/guides/…" in the code names a section of that guide', () => {
  const missing = [];
  let found = 0;
  const files = ['src', 'scripts', 'test'].flatMap((dir) => fs.readdirSync(dir, { recursive: true }).map((file) => path.join(dir, file)))
    .filter((file) => /\.(ts|astro|mjs|md|yaml)$/.test(file) && !/(^|\/)(node_modules|docs\.test\.mjs)/.test(file));
  for (const file of files) {
    for (const [, section, guide] of read(file).matchAll(/(?:(?:[Ss]ee |under |')([A-Z](?:(?! under )[\w& ])+?) in[\s*#/]+)?(docs\/guides\/[\w-]+\.md)/g)) {
      found += 1;
      if (!fs.existsSync(guide)) missing.push(`${file}: ${guide}`);
      else if (section && !headings(guide).has(section)) missing.push(`${file}: ${section} in ${guide}`);
    }
  }
  assert.ok(found > 40, `found only ${found} pointers: this test no longer reads them`);
  assert.deepEqual(missing, []);
});
