// The checks of the whole built site (scripts/site-checks.mjs), on a small
// made-up site.
import assert from 'node:assert/strict';
import { mkdirSync, mkdtempSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'node:test';
import { redirectProblems, servedIn, straightQuotes } from '../scripts/site-checks.mjs';

const dist = mkdtempSync(join(tmpdir(), 'site-checks-'));
for (const page of ['', 'programs', 'programs/womens-learning', 'support']) {
  mkdirSync(join(dist, page), { recursive: true });
  writeFileSync(join(dist, page, 'index.html'), '<h1>Page</h1>');
}
writeFileSync(join(dist, 'favicon.ico'), '');
const served = servedIn(dist);

test('a redirect must lead to a page or a file of the site', () => {
  const to = (destination) => redirectProblems([{ source: '/old{,/}', destination }], served);
  assert.deepEqual(to('/programs/womens-learning/'), []);
  assert.deepEqual(to('/favicon.ico'), []);
  assert.deepEqual(to('https://example.org/'), []);
  assert.deepEqual(to('/programs/:rest'), []);
  assert.match(to('/programs/raising-with-purpose/')[0], /not a page on the site/);
});

test('a redirect must not hide a page, though it may send a file to its page', () => {
  const from = (source) => redirectProblems([{ source, destination: '/' }], served);
  assert.match(from('/support{,/}')[0], /can never be seen/);
  assert.deepEqual(from('/index.html'), []);
  assert.deepEqual(from('/donate{,/}'), []);
  assert.deepEqual(from('/my-courses/:rest*'), []);
});

test('straight quotes in text people read are found; code and scripts are not text', () => {
  assert.deepEqual(straightQuotes('<p>(Qur&#39;an 20:114)</p><p>Qur’an</p>'), ['(Qur\'an 20:114)']);
  assert.deepEqual(straightQuotes('<img alt="a course\'s form">'), ["a course's form"]);
  assert.deepEqual(straightQuotes('<a href="/x/" class="link">“Quoted”</a><code>time: "6:00 PM"</code><script>a = "b"</script>'), []);
});
