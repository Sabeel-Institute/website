// The course check (scripts/course-check/), with DeepSeek's answers faked:
// these tests never call it.
import assert from 'node:assert/strict';
import { mkdirSync, mkdtempSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { beforeEach, test } from 'node:test';
import { spent } from '../scripts/course-check/ai.mjs';
import { checkProgram, report, typedDates } from '../scripts/course-check/check.mjs';
import { pullRequest } from '../scripts/course-check/gather.mjs';
import { registrationMismatch } from '../scripts/course-check/registration.mjs';
import { readProgramPage } from '../scripts/program-page.mjs';

// The AI is retried after a pause; the tests need no pause.
const wait = globalThis.setTimeout;
globalThis.setTimeout = (f, ms, ...rest) => wait(f, Math.min(ms, 1), ...rest);

const KEY = 'test-key';
const page = {
  title: 'Surviving the Well',
  status: 'Registration open · Women’s Learning',
  completed: false,
  joinable: true,
  facts: [
    { label: 'Dates', lines: ['Nov 7 – Dec 19 · 4 sessions'] },
    { label: 'Schedule', lines: ['Every other Saturday · 12:30–1:45 PM CT'] },
  ],
  register: { href: 'https://www.zeffy.com/en-US/ticketing/surviving-the-well' },
  imageAlt: undefined,
  writeup: 'A Surah Yusuf series for women.\nReflect on patience and trust.',
  description: 'A Surah Yusuf series for women. Reflect on patience and trust.',
};
// The header of a 2550 × 3300 WebP flyer (VP8X), which is all files.mjs reads.
const flyer = Buffer.alloc(30);
flyer.write('RIFF', 0, 'latin1');
flyer.write('WEBPVP8X', 8, 'latin1');
flyer.writeUIntLE(2550 - 1, 24, 3);
flyer.writeUIntLE(3300 - 1, 27, 3);
const fact = (o = {}) => ({ fact: 'time', flyer: '1:00 PM', page: '12:30–1:45 PM CT', writeup: '', flyer_conflict: true, page_conflict: false, why: 'The times differ.', ...o });

// What the fake DeepSeek answers: one entry per call to the flyer question
// (a list of facts, an HTTP status, a string, or null to fail the request),
// and the slips the proofreading question finds.
let answers;
let slips;
let calls;
beforeEach(() => {
  answers = [[]];
  slips = [];
  calls = 0;
  globalThis.fetch = async (url, { body, headers }) => {
    assert.equal(headers.authorization, `Bearer ${KEY}`);
    const reply = (content) => ({
      ok: true,
      json: async () => ({ usage: { prompt_tokens: 3000, prompt_cache_miss_tokens: 3000, completion_tokens: 500 }, choices: [{ message: { content } }] }),
    });
    assert.equal(new URL(url).hostname, 'api.deepseek.com');
    if (body.includes('You look for slips')) return reply(JSON.stringify({ slips }));
    const a = answers[Math.min(calls++, answers.length - 1)];
    if (typeof a === 'number') return { ok: false, status: a };
    if (a === null) throw new Error('network down');
    return reply(typeof a === 'string' ? a : JSON.stringify({ facts: a }));
  };
});
const ask = (...list) => {
  answers = list;
  calls = 0;
};
const check = (o = {}) => checkProgram({ folder: 'surviving-the-well-2026', page, flyer, changed: {}, key: KEY, ...o });

test('a finding needs two answers that agree', async () => {
  ask([fact()], [fact()]);
  assert.equal((await check()).fix.length, 1);
  assert.equal(calls, 2);
  ask([fact()], [], []);
  assert.equal((await check()).fix.length, 0);
  assert.equal(calls, 3);
  ask([fact()], [], [fact()]);
  assert.equal((await check()).fix.length, 1);
});

test('a disagreement already on the live site only warns, unless the flyer is new', async () => {
  ask([fact()], [fact()]);
  let r = await check({ live: page });
  assert.equal(r.fix.length, 0);
  assert.match(r.look[0], /on the site already/);
  r = await check({ live: page, changed: { flyer: true } });
  assert.equal(r.fix.length, 1);
  ask([fact({ page: '1:30–2:45 PM CT' })], [fact({ page: '1:30–2:45 PM CT' })]);
  assert.equal((await check({ live: page })).fix.length, 1);
});

test('what two answers agree on stands when a third cannot be had', async () => {
  ask([fact(), fact({ fact: 'price', flyer: '$30', page: '$35' })], [fact()], 402);
  const r = await check();
  assert.equal(r.fix.length, 1);
  assert.match(r.fix[0], /^\*\*Time\.\*\*/);
  assert.equal(r.unavailable, undefined);
});

test('only an unchanged line of the live page makes a finding already live', async () => {
  const audience = (now) => ({ ...page, facts: [...page.facts, { label: 'Audience', lines: [now] }] });
  const said = fact({ fact: 'audience', flyer: 'Women and teen girls', page: 'Women' });
  ask([said], [said]);
  assert.equal((await check({ page: audience('Women'), live: audience('Women and girls') })).fix.length, 1);
  ask([said], [said]);
  assert.equal((await check({ page: audience('Women'), live: audience('Women') })).fix.length, 0);
});

test('a typing slip on a new line is reported, though the live page has the same letters elsewhere', async () => {
  slips = [{ rule: 1, text: 'the the', should_be: 'the' }];
  const now = { ...page, writeup: `${page.writeup}\nWe will read the the story together.` };
  const live = { ...page, writeup: `${page.writeup}\nWe examine the thematic heart of the story.` };
  assert.equal((await check({ page: now, live })).look.filter((l) => l.includes('Typing slips')).length, 1);
});

test('nothing about a completed program holds up a pull request', async () => {
  const r = await check({ key: '', page: { ...page, completed: true, joinable: false }, misnamed: ['flyer.png'] });
  assert.equal(r.fix.length, 0);
  assert.equal(r.look.length, 1);
});

test('verses and 24-hour numbers are not times, and slash dates are dates only in date context', () => {
  assert.deepEqual(typedDates('Ayat al-Kursi (2:255) and Surah Ar-Ra‘d 13:28 at 7:30 p.m.'), ['7:30 p.m']);
  assert.deepEqual(typedDates('Study Surah Al-Baqarah 2:25 and 3:45.'), []);
  assert.deepEqual(typedDates('Register by 11/14.'), ['11/14']);
  assert.deepEqual(typedDates('Grades 3/4 and ages 5/6; 1/2 hour; on 11/14/26.'), ['11/14/26']);
  assert.deepEqual(typedDates('A 1/2 day retreat, with 1/2 of an hour for questions. The 1/2-hour session.'), []);
  assert.deepEqual(typedDates('Use 1/2 teaspoon, 1/2% off, a 1/2-inch strip, and 1/2–1 cup.'), []);
  assert.deepEqual(typedDates('Register by 11/14 1 day before.'), ['11/14']);
  assert.deepEqual(typedDates('Use 1/2 to 1 cup. Cut a 1/2" strip.'), []);
});

test('every registration QR code must agree with Register, not just one of them', async () => {
  const right = 'https://www.zeffy.com/en-US/ticketing/right';
  const wrong = 'https://www.zeffy.com/en-US/ticketing/wrong';
  const follow = async (u) => u;
  const page = { href: right };
  let r = await registrationMismatch([right, wrong], page, follow);
  assert.equal(r.code, wrong);
  r = await registrationMismatch([wrong, right], page, follow);
  assert.equal(r.code, wrong);
  const google = { href: 'https://docs.google.com/forms/d/e/ABC/viewform' };
  const googleCode = 'https://docs.google.com/forms/d/e/ABC/viewform';
  assert.equal(await registrationMismatch([googleCode, googleCode], google, follow), undefined);
  assert.equal((await registrationMismatch([googleCode, wrong], google, follow)).code, wrong);
});

test('a page body link saying Register is not the Register button, and ongoing no-registration pages are joinable', () => {
  const closed = readProgramPage(
    '<main><p class="eyebrow">Registration closed · Women’s Learning</p><h1>Old Program</h1>' +
      '<p><a href="https://example.org/register">Register here</a></p>' +
      '<dl><dt>Dates</dt><dd><span class="block">Jan 1, 2027</span></dd></dl><section>Interested?</section></main>',
  );
  assert.equal(closed.joinable, false);
  assert.ok(!closed.register);
  const ongoing = readProgramPage(
    '<main><p class="eyebrow">Ongoing series · Women’s Learning</p><h1>Ongoing</h1>' +
      '<a href="/contact/" class="btn btn-primary">Ask a Question</a>' +
      '<dl><dt>Dates</dt><dd><span class="block">Jan 1, 2027</span></dd></dl><section>Ready?</section></main>',
  );
  assert.equal(ongoing.joinable, true);
  assert.ok(!ongoing.register);
  const open = readProgramPage(
    '<main><p class="eyebrow">Registration open · Women’s Learning</p><h1>Open</h1>' +
      '<a href="https://www.zeffy.com/en-US/ticketing/x" class="btn btn-primary">Register</a>' +
      '<dl><dt>Dates</dt><dd><span class="block">Jan 1, 2027</span></dd></dl><section>Ready?</section></main>',
  );
  assert.equal(open.joinable, true);
  assert.equal(open.register.href, 'https://www.zeffy.com/en-US/ticketing/x');
});

test('a finding whose quote crosses an inline link is still already live', async () => {
  const html =
    '<main><p class="eyebrow">Registration open · Women’s Learning</p><h1>Surviving the Well</h1>' +
    '<p class="prose">Taught by <a href="/teachers-and-team/x/">Ustadhah Sameer Shah</a>.</p>' +
    '<dl><dt>Dates</dt><dd><span class="block">Jan 1, 2027</span></dd></dl><section>Ready?</section></main>';
  const read = readProgramPage(html);
  assert.ok(read.writeup.includes('Taught by Ustadhah Sameer Shah.'));
  ask([fact({ fact: 'teacher', flyer: 'Ustadhah Sameer Shah', page: '', writeup: 'Taught by Ustadhah Sameer Shah' })], [
    fact({ fact: 'teacher', flyer: 'Ustadhah Sameer Shah', page: '', writeup: 'Taught by Ustadhah Sameer Shah' }),
  ]);
  const r = await checkProgram({ folder: 'surviving-the-well-2026', page: read, live: read, flyer, changed: {}, key: KEY });
  assert.equal(r.fix.length, 0);
  assert.ok(r.look.some((l) => l.includes('on the site already')));
});

test('adjacent buttons in a page stay separate lines in its write-up', () => {
  const read = readProgramPage(
    '<main><p class="eyebrow">Program completed · Women’s Learning</p><h1>Old</h1>' +
      '<div><a href="/x/" class="btn">Join the Interest List</a><a href="/programs/" class="btn">View Current Programs</a></div>' +
      '<dl><dt>Dates</dt><dd><span class="block">Jan 1, 2027</span></dd></dl><section>Ready?</section></main>',
  );
  assert.ok(read.writeup.includes('Join the Interest List\nView Current Programs'));
  assert.ok(!read.writeup.includes('Join the Interest ListView Current Programs'));
});

test('a web address after an underscore is defused in the comment', async () => {
  const r = await check({ key: '', misnamed: ['_www.evil.com'] });
  const { body } = report([r]);
  assert.match(body, /w\u2060ww\./);
  assert.doesNotMatch(body, /www\./);
});

test('an AI that cannot answer never blocks, and the key never reaches the comment', async () => {
  for (const [answer, says] of [[402, /out of credit/], [401, /refused the key/], [503, /error 503/], [null, /usable answer/], ['not json', /usable answer/], ['{"a":1}', /usable answer/]]) {
    ask(answer);
    const r = report([await check()]);
    assert.equal(r.state, 'success');
    assert.match(r.body, says);
    assert.match(r.body, /compare them yourself/);
    assert.ok(!r.body.includes(KEY));
  }
});

test('what the AI writes cannot mention people, link, or add markup in the comment', async () => {
  const why = '@khadija-muhammad0 &commat;octocat see [x](https://evil.example) www.example.com #64 GH-1 <img src=x> `a`';
  ask([fact({ why, page: 'other' })], [fact({ why, page: 'other' })]);
  const { body } = report([await check()]);
  for (const bad of [/@khadija/, /[^\\]&commat;/, /https:\/\//, /\bwww\./, /#64/, /\bGH-1/, /[^\\]<img/, /[^\\]\[x/]) assert.doesNotMatch(body, bad);
  const { look } = await check({ key: '', page: { ...page, completed: true }, misnamed: ['a` @octocat [click](https://example.com) `.png'] });
  assert.doesNotMatch(look[0], /@octocat|https:\/\/|[^\\]\[/);
});

test('a completed program, or a run without the key, asks the AI nothing', async () => {
  await check({ page: { ...page, completed: true } });
  await check({ key: '' });
  assert.equal(calls, 0);
});

test('a new flyer that is not WebP, and a picture under another name, must be fixed', async () => {
  const r = await check({ key: '', misnamed: ['poster.png'], changed: { flyer: true }, flyer: Buffer.from('PNG'.repeat(20)) });
  assert.equal(r.fix.length, 2);
});

test('days, dates, and times typed in a description are found', () => {
  assert.deepEqual(typedDates('Every day from 12:30 PM–1:30 PM CT, from February 2nd. Week 1 — Syria. Ages 5–9. Meets at 7pm on Fridays.'), [
    '12:30 PM–1:30 PM',
    'February 2nd',
    '7pm',
    'Fridays',
  ]);
});

test('proofreading keeps only slips quoted from the page and not already live', async () => {
  slips = [
    { rule: 1, text: 'patience', should_be: 'patients' },
    { rule: 1, text: 'notonthepage', should_be: 'x' },
  ];
  let r = await check();
  assert.equal(r.look.filter((l) => l.includes('Typing slips')).length, 1);
  assert.ok(!r.look.join().includes('notonthepage'));
  r = await check({ live: page });
  assert.equal(r.look.filter((l) => l.includes('Typing slips')).length, 0);
});

test('the comment says how many answers the run took and their most cost', async () => {
  await check();
  assert.ok(spent.answers > 0 && spent.dollars > 0);
  assert.match(report([await check()]).body, /answered \d+ times this run, for at most \$\d+\.\d\d/);
});

// QR codes: `follow` stands in for following a link on the web.
const follow = async (u) =>
  ({ 'https://forms.gle/x': 'https://docs.google.com/forms/d/e/ABC/viewform', 'https://short/p': 'https://oursabeel.com/programs/x/' })[u] ?? u;
const zeffy = { ...page, register: { href: 'https://www.zeffy.com/en-US/ticketing/x' } };
const qr = (codes, o = {}) => check({ key: '', page: zeffy, codes, follow, ...o });

test('a QR code that leads to another form stops the merge, unless it is already live', async () => {
  assert.equal((await qr(['https://forms.gle/x'])).fix.filter((l) => l.includes('Registration link')).length, 1);
  const live = await qr(['https://forms.gle/x'], { live: zeffy });
  assert.equal(live.fix.length, 0);
  assert.ok(live.look.some((l) => l.includes('Registration link')));
  assert.equal((await qr(['https://forms.gle/x'], { live: zeffy, changed: { flyer: true } })).fix.length, 1);
});

test('QR codes for the same form, this site, or other things pass', async () => {
  for (const code of ['https://short/p', 'https://www.zeffy.com/en-US/ticketing/x', 'https://chat.whatsapp.com/y', 'not a link']) {
    const r = await qr([code]);
    assert.equal(r.fix.length, 0, code);
    assert.ok(!r.look.some((l) => l.includes('Registration link')), code);
  }
});

test('Google Forms are compared by their published id only', async () => {
  const google = (href) => ({ ...page, register: { href } });
  assert.match((await qr(['https://forms.gle/x'], { page: google('https://docs.google.com/forms/d/e/PAGE/viewform') })).fix[0], /a different Google Form/);
  assert.equal((await qr(['https://forms.gle/x'], { page: google('https://docs.google.com/forms/d/EDIT/viewform') })).fix.length, 0);
  assert.equal((await qr(['https://forms.gle/x'], { page: google('https://docs.google.com/forms/d/e/ABC/viewform') })).fix.length, 0);
});

test('a QR code is compared only while people can join', async () => {
  const closed = { ...zeffy, status: 'Registration closed · Women’s Learning', joinable: false, register: undefined };
  assert.equal((await qr(['https://www.zeffy.com/en-US/ticketing/x', 'https://forms.gle/x'], { page: closed, live: zeffy })).fix.length, 0);
  const none = { ...zeffy, status: 'No registration needed · Women’s Learning', register: undefined };
  assert.match((await qr(['https://forms.gle/x'], { page: none })).fix[0], /has no registration form/);
});

test('a Register button that leads to this site is compared without failing', async () => {
  const contact = { ...page, register: { href: 'https://oursabeel.com/contact/' } };
  assert.match((await qr(['https://forms.gle/x'], { page: contact })).fix[0], /leads to a page on this site/);
});

test('the code that differs is the one named, and a donation form is not a registration form', async () => {
  const r = await qr(['https://maps.app.goo.gl/abc', 'https://forms.gle/x']);
  assert.match(r.fix[0], /forms\.gle/);
  assert.doesNotMatch(r.fix[0], /maps/);
  assert.equal((await qr(['https://www.zeffy.com/en-US/donation-form/give'])).fix.length, 0);
});

test('a QR code is named plainly in the comment', async () => {
  const r = await qr(['https://www.zeffy.com/en-US/ticketing/[evil](x)@y']);
  assert.ok(!/\[evil\]\(/.test(r.fix[0]) && !/ @y/.test(r.fix[0]), r.fix[0]);
  assert.match((await qr(['https://www.zeffy.com/en-US/ticketing/x'], { page: { ...page, register: undefined } })).fix[0], /has no registration form/);
  assert.match((await qr(['https://www.zeffy.com/en-US/ticketing/x'], { page: { ...page, register: { href: 'https://example.org/signup' } } })).fix[0], /a form on example\.org/);
});

// A pull request, with GitHub, the live site, and DeepSeek faked: main's files
// and the built page are in a folder of their own.
test('a flyer moved out of a program folder is removed, but a copied one is not', async () => {
  for (const [label, file, expectPicture] of [
    [
      'moved-out',
      { filename: 'src/assets/archive/flyer.webp', status: 'renamed', previous_filename: 'flyer.webp' },
      false,
    ],
    [
      'copied',
      { filename: 'src/assets/archive/flyer.webp', status: 'copied', previous_filename: 'flyer.webp' },
      true,
    ],
  ]) {
    const dir = mkdtempSync(join(tmpdir(), 'course-check-'));
    const folder = 'gather-and-grow-2026';
    const at = (...p) => join(dir, ...p);
    mkdirSync(at('src/content/programs', folder), { recursive: true });
    mkdirSync(at('src/content/team'), { recursive: true });
    mkdirSync(at('site/programs', folder), { recursive: true });
    writeFileSync(at('src/content/programs', folder, 'index.md'), '---\ntitle: Gather & Grow\n---\n');
    writeFileSync(at('src/content/programs', folder, 'flyer.webp'), flyer);
    writeFileSync(at('src/content/team/a.md'), '---\nname: A\n---\n');
    writeFileSync(
      at('site/programs', folder, 'index.html'),
      '<main><p class="eyebrow">Registration open · Women’s Learning</p><h1>Gather &amp; Grow</h1>' +
        '<a href="https://www.zeffy.com/en-US/ticketing/gg" class="btn btn-primary">Register</a>' +
        '<dl><dt>Dates</dt><dd><span class="block">Jan 21, 2027</span></dd></dl><section>Ready to join?</section></main>',
    );
    const sent = [];
    globalThis.fetch = async (url, init = {}) => {
      const u = new URL(url);
      if (u.hostname === 'oursabeel.com') return { ok: false, status: 404 };
      if (u.hostname === 'api.deepseek.com') {
        sent.push(init.body.includes('image_url'));
        return { ok: true, json: async () => ({ usage: { prompt_tokens: 1, completion_tokens: 1 }, choices: [{ message: { content: '{"facts":[],"slips":[]}' } }] }) };
      }
      assert.equal(u.hostname, 'api.github.com');
      if (u.pathname.endsWith('/pulls/7/files')) {
        return {
          ok: true,
          status: 200,
          json: async () => [
            { filename: `src/content/programs/${folder}/index.md`, status: 'modified' },
            {
              ...file,
              filename: file.filename,
              previous_filename: file.previous_filename && `src/content/programs/${folder}/${file.previous_filename}`,
            },
          ],
        };
      }
      if (u.pathname.endsWith('/index.md')) {
        return { ok: true, status: 200, arrayBuffer: async () => Buffer.from('---\ntitle: Gather & Grow\ndate: 2027-01-21\n---\n') };
      }
      throw new Error(`${label}: unexpected ${u.pathname}`);
    };
    const cwd = process.cwd();
    process.env.GITHUB_REPOSITORY = 'org/repo';
    process.env.DEEPSEEK_API_KEY = KEY;
    try {
      process.chdir(dir);
      const result = await pullRequest({ number: '7', sha: 'a'.repeat(40), site: 'site' });
      assert.equal(result.state, 'success', label);
      assert.equal(sent.includes(true), expectPicture, label);
    } finally {
      process.chdir(cwd);
      delete process.env.DEEPSEEK_API_KEY;
    }
  }
});

test('a flyer the pull request deletes or renames away is not compared', async () => {
  for (const removedFile of [
    { filename: 'flyer.webp', status: 'removed' },
    { filename: 'flyer-renamed.webp', status: 'renamed', previous_filename: 'flyer.webp' },
  ]) {
    const dir = mkdtempSync(join(tmpdir(), 'course-check-'));
    const folder = 'gather-and-grow-2026';
    const at = (...p) => join(dir, ...p);
    mkdirSync(at('src/content/programs', folder), { recursive: true });
    mkdirSync(at('src/content/team'), { recursive: true });
    mkdirSync(at('site/programs', folder), { recursive: true });
    writeFileSync(at('src/content/programs', folder, 'index.md'), '---\ntitle: Gather & Grow\n---\n');
    writeFileSync(at('src/content/programs', folder, 'flyer.webp'), flyer);
    writeFileSync(at('src/content/team/a.md'), '---\nname: A\n---\n');
    writeFileSync(
      at('site/programs', folder, 'index.html'),
      '<main><p class="eyebrow">Registration open · Women’s Learning</p><h1>Gather &amp; Grow</h1>' +
        '<a href="https://www.zeffy.com/en-US/ticketing/gg" class="btn btn-primary">Register</a>' +
        '<dl><dt>Dates</dt><dd><span class="block">Jan 21, 2027</span></dd></dl><section>Ready to join?</section></main>',
    );
    assert.equal(readProgramPage(await (await import('node:fs/promises')).readFile(at('site/programs', folder, 'index.html'), 'utf8')).facts.length, 1);
    const sent = [];
    globalThis.fetch = async (url, init = {}) => {
      const u = new URL(url);
      if (u.hostname === 'oursabeel.com') return { ok: false, status: 404 };
      if (u.hostname === 'api.deepseek.com') {
        sent.push(init.body.includes('image_url'));
        return { ok: true, json: async () => ({ usage: { prompt_tokens: 1, completion_tokens: 1 }, choices: [{ message: { content: '{"facts":[],"slips":[]}' } }] }) };
      }
      assert.equal(u.hostname, 'api.github.com');
      if (u.pathname.endsWith('/pulls/7/files')) {
        return {
          ok: true,
          status: 200,
          json: async () => [{ filename: `src/content/programs/${folder}/index.md`, status: 'modified' }, { ...removedFile, filename: `src/content/programs/${folder}/${removedFile.filename}`, previous_filename: removedFile.previous_filename && `src/content/programs/${folder}/${removedFile.previous_filename}` }],
        };
      }
      if (u.pathname.endsWith('/index.md')) {
        return { ok: true, status: 200, arrayBuffer: async () => Buffer.from('---\ntitle: Gather & Grow\ndate: 2027-01-21\n---\n') };
      }
      assert.match(u.pathname, /\.webp$/);
      return { ok: true, status: 200, arrayBuffer: async () => flyer };
    };
    const cwd = process.cwd();
    process.env.GITHUB_REPOSITORY = 'org/repo';
    process.env.DEEPSEEK_API_KEY = KEY;
    try {
      process.chdir(dir);
      const result = await pullRequest({ number: '7', sha: 'a'.repeat(40), site: 'site' });
      assert.equal(result.state, removedFile.status === 'removed' ? 'success' : 'failure');
      assert.ok(sent.length > 0 && !sent.includes(true), 'no picture is sent');
    } finally {
      process.chdir(cwd);
      delete process.env.DEEPSEEK_API_KEY;
    }
  }
});
