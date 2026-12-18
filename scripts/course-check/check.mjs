/**
 * Checks one program and writes the comment. Every finding is either `fix`,
 * which holds the pull request until it is corrected or the admin merges
 * it, or `look`, which only tells people. The levels are set here:
 *
 * | Finding                                         | Found by | Level |
 * |-------------------------------------------------|----------|-------|
 * | Flyer and page disagree on a fact               | AI       | fix   |
 * | The flyer's QR code leads to another form       | code     | fix   |
 * | The page's facts and its write-up disagree      | AI       | fix   |
 * | Either of these, already on the live site       | AI       | look  |
 * | New image: wrong name or not WebP               | code     | fix   |
 * | New image: too small for where the site shows it| code     | look  |
 * | Days, dates, or times typed in the description  | code     | look  |
 * | CST or CDT instead of CT                        | code     | look  |
 * | Course picture breaks a rule in picture.md      | AI       | look  |
 * | New typing slips in the page's text (text.md)   | AI       | look  |
 *
 * A completed program is a record, and its page may correct its flyer (see
 * Archive-only record in AGENTS.md), so only its images are measured, and
 * nothing about it is `fix`.
 */
import { Unavailable, checkPicture, compareFlyer, proofread, spent } from './ai.mjs';
import { fileProblems } from './files.mjs';
import { followLink, registrationMismatch } from './registration.mjs';

/** An hour on a 12-hour clock. */
const HOUR = String.raw`(?:1[0-2]|0?[1-9])`;

/**
 * A clock time or range, a month and day, a slash date, or a weekday. A
 * clock time has AM/PM (or is part of a range), so scripture references such
 * as "2:25" are not read as times; a slash date is checked by the context
 * around it, so grades such as "Grades 3/4" and fractions are not dates.
 */
const TYPED = new RegExp(
  [
    String.raw`${HOUR}(?::\d{2})? ?(?:[ap]\.?m\.?)? ?[–-] ?${HOUR}(?::\d{2})? ?[ap]\.?m\b`,
    String.raw`${HOUR}:[0-5]\d ?(?:a|p)\.?m\.?\b`,
    String.raw`${HOUR} ?(?:a|p)\.?m\.?\b`,
    String.raw`(?:jan|feb|mar|apr|may|june?|july?|aug|sept?|oct|nov|dec)(?:uary|ruary|ch|il|ust|ember|tember|ober)?\.? \d{1,2}(?:st|nd|rd|th)?\b`,
    String.raw`\d{1,2}\/\d{1,2}(?:\/\d{2,4})?`,
    String.raw`(?:sun|mon|tues|wednes|thurs|fri|satur)days?\b`,
  ].map((p) => `\\b${p}`).join('|'),
  'gi',
);

/** Whether a slash date is really a date, not a grade, an age, a fraction, or a measurement. */
const isDate = (description, match, offset) => {
  const [month, day, year] = match.split('/').map(Number);
  if (month < 1 || month > 12 || day < 1 || day > 31) return false;
  if (year !== undefined && day > 31) return false;
  const before = description.slice(Math.max(0, offset - 24), offset);
  const after = description.slice(offset + match.length, offset + match.length + 48);
  if (/\b(?:grades?|ages?|levels?|parts?|chapters?|juz|verses?|ayat|surahs?)\s*$/i.test(before)) return false;
  if (/^[\s-]*of\s+an?\s+(?:hour|minute|day|week|month|year)\b/i.test(after)) return false;
  if (/^[\s-]*%/.test(after)) return false;
  const units =
    'percent|hours?|hrs?|minutes?|mins?|seconds?|secs?|days?|weeks?|months?|years?|cups?|teaspoons?|tablespoons?|tbsp|tsp|inch(?:es)?|feet|foot|ft|miles?|kilometers?|kilometres?|km|centimeters?|centimetres?|cm|millimeters?|millimetres?|mm|meters?|metres?|ounces?|oz|pounds?|lbs?|grams?|kilograms?|kg|degrees?';
  // A second quantity after a range word or dash ("1/2 to 1 cup", "1/2–1 cup").
  if (new RegExp(`^[\\s]*(?:[–-]|to\\b|or\\b)\\s*\\d+(?:\\.\\d+)?\\s*(?:(?:${units})\\b|%|["″])`, 'i').test(after)) return false;
  if (new RegExp(`^[\\s-]*(?:(?:${units})\\b|%|["″])`, 'i').test(after)) return false;
  return true;
};

/** The days, dates, and times a description gives, each once. */
export const typedDates = (description) => [
  ...new Set(
    [...description.matchAll(TYPED)]
      .filter((m) => !/\d\/\d/.test(m[0]) || isDate(description, m[0], m.index))
      .map((m) => m[0]),
  ),
];

const shorten = (s, max) => (s.length > max ? `${s.slice(0, max - 1).trimEnd()}…` : s);

/**
 * Text from a page, a flyer, a file name, or the AI, safe to put in a
 * comment: Markdown and HTML characters are escaped, `&` too, so no entity
 * such as &commat; is read; and an invisible word joiner after "@", "#",
 * "GH", "://", and "www" stops GitHub reading a mention, an issue, or a link.
 */
const plain = (s) =>
  shorten(s.replace(/\s+/g, ' ').trim(), 220)
    .replace(/[\\`*_[\]<>|~&]/g, '\\$&')
    .replace(/[@#]|:\/\/|(?<![A-Za-z0-9])www\.|(?<![A-Za-z0-9])gh-/gi, (m) => `${m[0]}\u2060${m.slice(1)}`);
const quote = (s) => `“${plain(s.replace(/^["“]+|["”]+$/g, ''))}”`;
const sentence = (s) => (s ? ` ${plain(s.replace(/[.\s]*$/, '.'))}` : '');

const NAME = {
  dates: 'Dates', days: 'Days', sessions: 'Number of sessions', time: 'Time', place: 'Place', attendance: 'Online or on site',
  audience: 'Who may attend', price: 'Price', teacher: 'Teacher', deadline: 'Registration deadline',
};

const norm = (s) => s.toLowerCase().replace(/["“”]/g, '').replace(/\s+/g, ' ').trim();
/** A page's lines as people read them: each line of its facts and of its write-up. */
const linesOf = (p) => [...p.facts.flatMap((f) => f.lines), ...p.writeup.split('\n')].map(norm);

/**
 * Whether the live page already says `quoted` as this page does: each line
 * of this page that quotes it is on the live page, unchanged. A line, not
 * the page's text, so "Women" is not found in "Women and girls".
 */
function unchanged(quoted, page, live) {
  if (!live) return false;
  const q = norm(quoted);
  const now = linesOf(page).filter((l) => l.includes(q));
  const before = new Set(linesOf(live));
  return now.length > 0 && now.every((l) => before.has(l));
}

/** Whether the live page already says what a finding quotes, so this pull request did not bring it. */
function alreadyLive(finding, page, live, flyerChanged) {
  if (flyerChanged) return false;
  const said = finding.against === 'flyer' ? [finding.page || finding.writeup] : [finding.page, finding.writeup];
  const pieces = said.flatMap((s) => s.split(/\.\.\.|…|\||·|;/)).filter((s) => norm(s));
  return pieces.length > 0 && pieces.every((p) => unchanged(p, page, live));
}

/**
 * `page`: the built page as readProgramPage gives it, if the program has one;
 * `live`: the same from the live site. `flyer` and `image` are the files'
 * bytes; `changed` says which of `flyer`, `image`, and `alt` this pull
 * request changes, and `misnamed` lists other pictures it adds. `codes` are
 * what the QR codes on the flyer say, and `follow` follows a link. `people`
 * are the team's names with their titles, for proofreading. Without `key`,
 * the AI's part is left out.
 */
export async function checkProgram({ folder, page, live, flyer, image, changed, misnamed = [], codes = [], follow = followLink, people = [], key }) {
  const fix = [];
  const look = [];
  let unavailable;
  const name = { flyer: 'Flyer', image: 'Course picture' };
  for (const f of misnamed) {
    (page?.completed ? look : fix).push(`**File name.** ${quote(f)} is neither “flyer.webp” nor “image.webp”. Save the flyer and the course picture under those names.`);
  }
  for (const [kind, bytes] of [['flyer', flyer], ['image', image]]) {
    if (!bytes || !changed[kind]) continue;
    const found = fileProblems(kind, bytes);
    (page?.completed ? look : fix).push(...found.fix.map((t) => `**${name[kind]}.** ${t}`));
    look.push(...found.note.map((t) => `**${name[kind]}.** ${t}`));
  }

  if (page && !page.completed) {
    const typed = typedDates(page.description);
    if (typed.length) {
      look.push(
        `**Days or times in the description.** It says ${typed.slice(0, 6).map(quote).join(', ')}${typed.length > 6 ? `, and ${typed.length - 6} more` : ''}. ` +
          'The page already gives these from the schedule. Take them out of the description, so that a later change to the schedule cannot leave it wrong.',
      );
    }
    // While people cannot join (Coming soon, Registration closed) the page has no form to compare.
    const mismatch = page.joinable && (await registrationMismatch(codes, page.register, follow));
    if (mismatch) {
      const form = (f) =>
        ({
          zeffy: () => `the Zeffy form ${quote(f.name)}`,
          donation: () => `the Zeffy donation form ${quote(f.name)}`,
          google: () => 'a Google Form',
          site: () => 'a page on this site',
          other: () => `a form on ${plain(f.host)}`,
        })[f.kind]();
      const { code, flyer, page: other } = mismatch;
      const scanned = `The flyer's QR code (${quote(code.replace(/^https?:\/\//, ''))}) leads to ${form(flyer)}`;
      const line = other
        ? `**Registration link.** ${scanned}, but the page's Register button leads to ` +
          `${other.kind === 'google' && flyer.kind === 'google' ? 'a different Google Form' : form(other)}: ` +
          'people who scan the flyer would register somewhere else. Ask which form is right, then correct the flyer or `registration`.'
        : `**Registration link.** ${scanned}, but the page has no registration form. ` +
          'Ask whether people register there; if they do, set `registration` to that form.';
      const same = live?.joinable && !changed.flyer && live.register?.href === page.register?.href;
      if (same) look.push(`${line} This is on the site already, so it does not hold up this change, but please sort it out.`);
      else fix.push(line);
    }
    const zone = /\b(?:CST|CDT)\b/.exec(`${page.facts.map((f) => f.lines.join(' ')).join(' ')} ${page.writeup}`);
    if (zone) look.push(`**Time zone.** The page says ${zone[0]}. Write CT, which is right all year.`);

    const none = Promise.resolve([]);
    const [conflicts, broken, slips] = await Promise.allSettled([
      key && flyer ? compareFlyer(key, page, flyer) : none,
      key && image && (changed.image || changed.alt) ? checkPicture(key, page.imageAlt ?? '', image) : none,
      key ? proofread(key, page.writeup, people) : none,
    ]);
    for (const r of [conflicts, broken, slips]) {
      if (r.status === 'rejected') {
        if (!(r.reason instanceof Unavailable)) throw r.reason;
        unavailable = r.reason.message;
      }
    }
    for (const c of conflicts.value ?? []) {
      const says =
        c.against === 'flyer'
          ? `The flyer says ${quote(c.flyer)}; the page says ${quote(c.page || c.writeup)}.`
          : `The facts at the top say ${quote(c.page)}; the description says ${quote(c.writeup)}.`;
      const line = `**${NAME[c.fact]}.** ${says}${sentence(c.why)}`;
      if (alreadyLive(c, page, live, changed.flyer)) look.push(`${line} This is on the site already, so it does not hold up this change, but please sort it out.`);
      else fix.push(line);
    }
    for (const b of broken.value ?? []) {
      const rule = { 1: 'It carries details that belong on the page', 2: 'Something is cut off at an edge', 3: 'Its description does not fit it' }[b.rule];
      look.push(`**${name.image}.** ${rule}: ${quote(b.what)}.${sentence(b.why)}`);
    }
    // Only slips this pull request brings: one on a line the live page already has is left alone.
    const fresh = (slips.value ?? []).filter((s) => !unchanged(s.text, page, live));
    if (fresh.length) {
      look.push(
        `**Typing slips.** ${fresh.map((s) => `${quote(s.text)} may be meant as ${quote(s.fix)}`).join('; ')}. ` +
          'Ask the person who gave you the text whether to correct them.',
      );
    }
  }
  return { folder, title: page?.title ?? folder, page: Boolean(page), completed: Boolean(page?.completed), fix, look, unavailable };
}

/** The status and comment for all programs checked. `skipped`: folders past the limit. */
export function report(results, { sha, skipped = [], noAi } = {}) {
  const fixes = results.reduce((n, r) => n + r.fix.length, 0);
  const looks = results.reduce((n, r) => n + r.look.length, 0);
  const down = noAi ?? results.find((r) => r.unavailable)?.unavailable;
  const things = (n) => `${n} ${n === 1 ? 'thing' : 'things'}`;
  const head = fixes ? `${things(fixes)} to fix before merging` : looks ? `nothing to fix, ${things(looks)} to look at` : down ? 'nothing found, but the AI part did not run' : 'nothing to fix';
  const out = [`**Course check: ${head}.**`];
  for (const r of results.filter((x) => x.fix.length || x.look.length)) {
    out.push(`### ${plain(r.title)}`);
    if (r.fix.length) out.push('**Fix before merging**', r.fix.map((t) => `- ${t}`).join('\n'));
    if (r.look.length) out.push('**Please look** (does not stop merging)', r.look.map((t) => `- ${t}`).join('\n'));
  }
  if (fixes) {
    out.push(
      'Correct what is wrong, on the page or on the flyer, and push again: this check then runs again. ' +
        'Ask the person who gave you the facts which one is right; do not guess. ' +
        'If both are right as they are, or the check is mistaken, ask the admin to merge.',
    );
  }
  if (down) out.push(`The AI did not compare the flyer with the page this time: ${down}. Please compare them yourself before merging.`);
  const clean = results.filter((r) => !r.fix.length && !r.look.length).map((r) => plain(r.title));
  if (clean.length && !down) out.push(`Nothing found in: ${clean.join(', ')}.`);
  if (skipped.length) out.push(`Too many programs for one check; not looked at: ${skipped.map((f) => `\`${f}\``).join(', ')}.`);
  const cost = spent.answers ? ` The AI (DeepSeek's deepseek-flash) answered ${spent.answers} times this run, for at most $${spent.dollars.toFixed(2)}.` : '';
  out.push(
    `<sub>Image sizes, and dates in descriptions, are found by code. An AI compares the flyer with the page, looks at the course picture, and looks for typing slips; it can be wrong.${cost} Checked ${sha ? sha.slice(0, 7) : 'the local build'}.</sub>`,
  );
  return {
    state: fixes ? 'failure' : 'success',
    description: head[0].toUpperCase() + head.slice(1),
    body: out.join('\n\n'),
  };
}
