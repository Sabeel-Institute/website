// Error messages that send people to a section of AGENTS.md name one that exists.
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { test } from 'node:test';

test('every "(see … in AGENTS.md)" names a heading of AGENTS.md', () => {
  const headings = new Set([...fs.readFileSync('AGENTS.md', 'utf8').matchAll(/^#{2,4} (.+)$/gm)].map((m) => m[1].replace(/ \(.*\)$/, '')));
  const files = fs.readdirSync('src', { recursive: true }).filter((f) => /\.(ts|astro|mjs)$/.test(f));
  const missing = [];
  for (const file of files) {
    for (const m of fs.readFileSync(`src/${file}`, 'utf8').matchAll(/\(see ([^()]+?) in AGENTS\.md\)/g)) {
      const section = m[1].split(' → ').at(-1);
      if (!headings.has(section)) missing.push(`${file}: ${m[1]}`);
    }
  }
  assert.deepEqual(missing, []);
});
