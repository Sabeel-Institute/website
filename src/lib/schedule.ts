/**
 * Program schedules. A schedule is a list of parts, each with a first day,
 * and optionally a time, a repeat rule in the iCalendar (RRULE) form that
 * calendar apps use, dates to skip, or a last day for one continuous
 * multi-day event. The content schema checks parts with `checkPart`; cards
 * and pages word them with `describeSchedule`.
 *
 * Days are calendar days held as UTC midnight, as `z.coerce.date()` reads
 * `YYYY-MM-DD`; times are Central wall-clock times, so no time-zone
 * arithmetic is needed to word them.
 */
import ICAL from 'ical.js';
import yaml from 'js-yaml';

/** How people attend. Current programs are grouped by this on Programs and area pages. */
export const FORMATS = ['Online', 'On-site', 'Online & on-site'] as const;
export type Format = (typeof FORMATS)[number];

export type SchedulePart = {
  start: Date;
  /** Last day of one continuous multi-day event. */
  end?: Date;
  time?: string;
  repeat?: string;
  skip?: Date[];
  format?: Format;
  venue?: { id: string };
  label?: string;
};

/* ---------- Times ---------- */

/** Minutes after midnight; `to` is earlier than `from` when the event runs past midnight. */
export type TimeRange = { from: number; to?: number };

const TIME = /^(\d{1,2}):(\d{2})(?: ?([AP]M))?(?: ?[–-] ?(\d{1,2}):(\d{2}) ?([AP]M))?$/;
const TIME_FORM = 'time is written like "12:00–1:30 PM", "10:00 AM–1:00 PM", or "6:00 PM", without "CT": the site adds it';

/**
 * A part's time, or the reason it cannot be read. `acrossDays` is for a
 * multi-day event, whose end time is on its last day.
 */
export function parseTime(text: string, acrossDays = false): TimeRange | string {
  const m = TIME.exec(text.trim());
  if (!m) return TIME_FORM;
  const [, h1, m1, ap1, h2, m2, ap2] = m;
  if (!ap1 && !h2) return TIME_FORM;
  const clock = (h: string, min: string, ap: string) => {
    const hour = Number(h);
    const minute = Number(min);
    if (hour < 1 || hour > 12 || minute > 59) return undefined;
    return ((hour % 12) + (ap === 'PM' ? 12 : 0)) * 60 + minute;
  };
  const to = h2 ? clock(h2, m2!, ap2!) : undefined;
  const from = clock(h1!, m1!, ap1 ?? ap2!);
  if (from === undefined || (h2 && to === undefined)) return TIME_FORM;
  if (to !== undefined && !ap1 && from > to) {
    return `write AM or PM after the start time too, e.g. "${h1}:${m1} AM–${h2}:${m2} ${ap2}"`;
  }
  if (from === to && !acrossDays) return 'time starts and ends at the same minute';
  // Only an evening event runs past midnight; any other end before the start is an AM/PM slip.
  if (to !== undefined && to < from && !acrossDays && !(ap1 === 'PM' && ap2 === 'AM')) return 'time ends before it starts';
  return { from, to };
}

function clock(minutes: number): { text: string; ap: 'AM' | 'PM' } {
  const h = Math.floor(minutes / 60) % 24;
  return { text: `${h % 12 || 12}:${String(minutes % 60).padStart(2, '0')}`, ap: h < 12 ? 'AM' : 'PM' };
}

/** "12:00–1:30 PM CT", "10:00 AM–1:00 PM CT", "11:45 PM–1:00 AM CT", "6:00 PM CT". */
export function formatTime(t: TimeRange): string {
  const a = clock(t.from);
  if (t.to === undefined) return `${a.text} ${a.ap} CT`;
  const b = clock(t.to);
  return a.ap === b.ap && t.to > t.from ? `${a.text}–${b.text} ${b.ap} CT` : `${a.text} ${a.ap}–${b.text} ${b.ap} CT`;
}

/* ---------- Repeat rules ---------- */

/** The rule parts Sabeel schedules use; ical.js silently drops parts it does not know. */
const RULE_PARTS = ['FREQ', 'INTERVAL', 'COUNT', 'UNTIL', 'BYDAY', 'BYMONTHDAY'];
const RULE_FREQS = ['DAILY', 'WEEKLY', 'MONTHLY'];
/** Enough for any finite schedule, so expanding a mistyped COUNT cannot run away. */
const MAX_SESSIONS = 500;

const iso = (d: Date) =>
  `${String(d.getUTCFullYear()).padStart(4, '0')}-${String(d.getUTCMonth() + 1).padStart(2, '0')}-${String(d.getUTCDate()).padStart(2, '0')}`;
const utcDate = (year: number, month: number, day: number): Date => {
  const d = new Date(0);
  d.setUTCFullYear(year, month, day);
  d.setUTCHours(0, 0, 0, 0);
  return d;
};
const fromIcal = (t: ICAL.Time) => utcDate(t.year, t.month - 1, t.day);

/**
 * A file's front matter, extracted exactly as Astro's parser finds it: an
 * optional BOM or leading blank lines, then `---` (YAML) or `+++` (TOML).
 * `line` is the 1-based line of the opening delimiter in the file.
 */
const FRONTMATTER = /(?:^\uFEFF?|^\s*\n)(---|\+\+\+)([\s\S]*?\n)(?:---|\+\+\+)/;
export function frontmatterOf(file: string): { kind: 'yaml' | 'toml'; raw: string; line: number } | undefined {
  const match = FRONTMATTER.exec(file);
  if (!match) return undefined;
  const delimiterStart = match.index + match[0].indexOf(match[1]!);
  return {
    kind: match[1] === '+++' ? 'toml' : 'yaml',
    raw: match[2]!,
    line: file.slice(0, delimiterStart).split('\n').length,
  };
}

/** YAML timestamps kept as written, so an impossible calendar date is not rolled forward before it is checked. */
const TIMESTAMP_AS_TEXT = new yaml.Type('tag:yaml.org,2002:timestamp', {
  kind: 'scalar',
  resolve: (data: unknown) => typeof data === 'string' && /^\d{4}-\d{1,2}-\d{1,2}(?:[Tt ].*)?$/.test(data),
  construct: (data: unknown) => data,
});
const FRONTMATTER_SCHEMA = yaml.JSON_SCHEMA.extend({ implicit: [TIMESTAMP_AS_TEXT], explicit: [TIMESTAMP_AS_TEXT] });

/** Parses a file's YAML front matter with timestamps left as text (for the date check). */
export function programFrontmatter(file: string): unknown {
  const frontmatter = frontmatterOf(file);
  if (frontmatter?.kind !== 'yaml') return undefined;
  return yaml.load(frontmatter.raw, { schema: FRONTMATTER_SCHEMA });
}

function invalidDate(yS: string, mS: string, dS: string): string | undefined {
  const [y, m, d] = [Number(yS), Number(mS), Number(dS)];
  const parsed = new Date(Date.UTC(y, m - 1, d));
  parsed.setUTCFullYear(y);
  const valid = parsed.getUTCFullYear() === y && parsed.getUTCMonth() === m - 1 && parsed.getUTCDate() === d;
  return valid ? undefined : `${yS}-${mS}-${dS}`;
}

const DATE_KEYS = new Set(['date', 'start', 'end', 'skip']);

function impossibleValue(value: unknown, seen = new Set<object>(), inDateField = false): string | undefined {
  if (typeof value === 'string') {
    if (!inDateField) return undefined;
    const match = /^(\d{4})-(\d{1,2})-(\d{1,2})(?:$|[Tt ]\d{1,2}:\d{2})/.exec(value);
    return match ? invalidDate(match[1]!, match[2]!, match[3]!) : undefined;
  }
  if (value && typeof value === 'object' && !seen.has(value)) {
    seen.add(value);
    if (Array.isArray(value)) {
      for (const child of value) {
        const found = impossibleValue(child, seen, inDateField);
        if (found) return found;
      }
    } else {
      for (const [key, child] of Object.entries(value)) {
        const found = impossibleValue(child, seen, inDateField || DATE_KEYS.has(key));
        if (found) return found;
      }
    }
  }
  return undefined;
}

/** Reads a TOML string at `start`, returning its content and the index after it. */
function readTomlString(raw: string, start: number): { end: number; content: string } {
  const quote = raw[start]!;
  const triple = raw.slice(start, start + 3) === quote.repeat(3);
  const open = triple ? quote.repeat(3) : quote;
  let i = start + open.length;
  let content = '';
  while (i < raw.length) {
    if (triple && raw.slice(i, i + open.length) === open) return { end: i + open.length, content };
    if (!triple && raw[i] === quote) return { end: i + 1, content };
    if (quote === '"' && raw[i] === '\\') {
      content += raw[i]!;
      i++;
      if (i < raw.length) {
        content += raw[i]!;
        i++;
      }
      continue;
    }
    content += raw[i]!;
    i++;
  }
  return { end: raw.length, content };
}

function skipTomlTrivia(raw: string, i: number): number {
  while (i < raw.length) {
    const c = raw[i]!;
    if (c === ' ' || c === '\t' || c === '\r' || c === '\n') {
      i++;
      continue;
    }
    if (c === '#') {
      while (i < raw.length && raw[i] !== '\n') i++;
      continue;
    }
    break;
  }
  return i;
}

function dateTokensIn(text: string): string | undefined {
  for (const match of text.matchAll(/(?<![\d-])(\d{4})-(\d{1,2})-(\d{1,2})(?![0-9])/g)) {
    const bad = invalidDate(match[1]!, match[2]!, match[3]!);
    if (bad) return bad;
  }
  return undefined;
}

/**
 * TOML dates in date fields, including fields inside inline tables and arrays;
 * comments and text strings are skipped, and triple-quoted strings are skipped
 * whole. TOML moves impossible dates like YAML does.
 */
function impossibleTomlDate(raw: string): string | undefined {
  let i = 0;
  while (i < raw.length) {
    const c = raw[i]!;
    if (c === ' ' || c === '\t' || c === '\r' || c === '\n') {
      i++;
      continue;
    }
    if (c === '#') {
      while (i < raw.length && raw[i] !== '\n') i++;
      continue;
    }
    if (c === '"' || c === "'") {
      i = readTomlString(raw, i).end;
      continue;
    }
    if (/[A-Za-z_]/.test(c)) {
      let j = i + 1;
      while (j < raw.length && /[\w-]/.test(raw[j]!)) j++;
      const key = raw.slice(i, j);
      i = j;
      if (!DATE_KEYS.has(key)) continue;
      let k = skipTomlTrivia(raw, i);
      if (raw[k] !== '=') continue;
      k = skipTomlTrivia(raw, k + 1);
      const valueStart = k;
      const ch = raw[k];
      if (ch === '[') {
        let depth = 0;
        let content = '';
        while (k < raw.length) {
          const c2 = raw[k]!;
          if (c2 === '"' || c2 === "'") {
            const str = readTomlString(raw, k);
            content += str.content;
            k = str.end;
            continue;
          }
          if (c2 === '#') {
            while (k < raw.length && raw[k] !== '\n') k++;
            continue;
          }
          if (c2 === '[') {
            depth++;
            k++;
            continue;
          }
          if (c2 === ']') {
            depth--;
            k++;
            if (depth === 0) break;
            continue;
          }
          content += c2;
          k++;
        }
        const bad = dateTokensIn(content);
        if (bad) return bad;
        i = k;
        continue;
      }
      if (ch === '"' || ch === "'") {
        const str = readTomlString(raw, k);
        const bad = dateTokensIn(str.content);
        if (bad) return bad;
        i = str.end;
        continue;
      }
      let end = valueStart;
      while (end < raw.length && !/[\s,\]}]/.test(raw[end]!)) end++;
      const bad = dateTokensIn(raw.slice(valueStart, end));
      if (bad) return bad;
      i = end;
      continue;
    }
    i++;
  }
  return undefined;
}

/**
 * The first date in a file's front matter that is not a day of the calendar,
 * such as 2027-02-29: YAML and TOML make it the next real day (March 1)
 * before the schema sees it. Reads the parsed YAML (so comments, flow maps,
 * block text, anchors, and quoting are handled), with timestamps kept as
 * written; TOML dates are checked in the source outside comments.
 */
export function impossibleDate(file: string): string | undefined {
  const frontmatter = frontmatterOf(file);
  if (!frontmatter) return undefined;
  if (frontmatter.kind === 'toml') return impossibleTomlDate(frontmatter.raw);
  let data: unknown;
  try {
    data = yaml.load(frontmatter.raw, { schema: FRONTMATTER_SCHEMA });
  } catch {
    return undefined; // malformed YAML is reported by the content loader
  }
  return impossibleValue(data);
}

/** The reason a repeat rule is not usable, if it is not. */
function ruleProblem(rule: string): string | undefined {
  if (/\s/.test(rule)) return 'repeat is written without spaces, e.g. FREQ=WEEKLY;BYDAY=MO;COUNT=7';
  const pairs = rule.split(';').map((p) => p.split('='));
  if (pairs.some((p) => p.length !== 2 || !p[0] || !p[1])) return 'repeat is parts like FREQ=WEEKLY joined by ";", with no ";" at the end';
  const keys = pairs.map((p) => p[0]!);
  const value = (key: string) => pairs.find((p) => p[0] === key)?.[1];
  const unknown = keys.filter((k) => !RULE_PARTS.includes(k));
  if (unknown.length) return `repeat uses ${unknown.join(', ')}; a Sabeel schedule's rule uses only ${RULE_PARTS.join(', ')}`;
  if (new Set(keys).size !== keys.length) return 'repeat names a rule part twice';
  if (!keys.includes('FREQ')) return 'repeat needs FREQ, e.g. FREQ=WEEKLY;BYDAY=MO;COUNT=7';
  if (keys.includes('COUNT') && keys.includes('UNTIL')) return 'repeat has COUNT or UNTIL, not both';
  for (const key of ['COUNT', 'INTERVAL']) {
    const n = value(key);
    if (n !== undefined && !/^[1-9]\d*$/.test(n)) return `${key} is a whole number from 1 up`;
  }
  const until = value('UNTIL');
  if (until !== undefined) {
    const d = new Date(`${until.slice(0, 4)}-${until.slice(4, 6)}-${until.slice(6)}T00:00:00Z`);
    if (!/^\d{8}$/.test(until) || Number.isNaN(+d) || iso(d).replaceAll('-', '') !== until) {
      return 'UNTIL is the last date as YYYYMMDD, e.g. UNTIL=20261124';
    }
  }
  let recur: ICAL.Recur;
  try {
    recur = ICAL.Recur.fromString(rule);
  } catch (e) {
    return `repeat is not a valid rule: ${(e as Error).message}`;
  }
  if (!RULE_FREQS.includes(recur.freq)) return `repeat's FREQ is ${RULE_FREQS.join(', ')}`;
  const byday: string[] = recur.parts.BYDAY ?? [];
  if (recur.freq !== 'MONTHLY' && (keys.includes('BYMONTHDAY') || byday.some((d) => /\d/.test(d)))) {
    return 'only a MONTHLY rule names days of the month (BYMONTHDAY=15) or weeks of it (BYDAY=-1WE)';
  }
  if (recur.freq === 'DAILY' && byday.length) return 'a rule for some weekdays is WEEKLY, e.g. FREQ=WEEKLY;BYDAY=MO,WE';
  // Without BYDAY a weekly rule repeats on start's weekday, whatever it is, so
  // a date in the wrong year would pass; with it, a start off the rule fails.
  if (recur.freq === 'WEEKLY' && !byday.length) {
    return 'a weekly repeat names its days as the flyer gives them, e.g. BYDAY=SA for Saturdays: FREQ=WEEKLY;BYDAY=SA;COUNT=4';
  }
  return undefined;
}

/* ---------- Expanding parts ---------- */

type Expanded = {
  part: SchedulePart;
  kind: 'single' | 'span' | 'repeat';
  /** Session days; only the first when the rule has no end. */
  dates: Date[];
  /** Last day; undefined when the rule has no end. */
  last?: Date;
  /** Days or sessions it counts for. */
  count: number;
  recur?: ICAL.Recur;
  time?: TimeRange;
};

const DAY_MS = 86_400_000;

function expand(part: SchedulePart): Expanded {
  const parsed = part.time ? parseTime(part.time, Boolean(part.end)) : undefined;
  const time = typeof parsed === 'object' ? parsed : undefined;
  if (part.end) {
    return { part, kind: 'span', dates: [part.start], last: part.end, count: (+part.end - +part.start) / DAY_MS + 1, time };
  }
  if (!part.repeat) return { part, kind: 'single', dates: [part.start], last: part.start, count: 1, time };
  const recur = ICAL.Recur.fromString(part.repeat);
  const finite = recur.isFinite();
  const skip = new Set((part.skip ?? []).map(iso));
  const it = recur.iterator(ICAL.Time.fromDateString(iso(part.start)));
  const dates: Date[] = [];
  // Every session of a finite rule; of an endless one, the first that takes place.
  for (let t = it.next(), n = 0; t && n < MAX_SESSIONS && (finite || !dates.length); t = it.next(), n++) {
    const d = fromIcal(t);
    if (!skip.has(iso(d))) dates.push(d);
  }
  // A finite rule that gives one session reads as that session.
  const kind = finite && dates.length === 1 ? 'single' : 'repeat';
  return { part, kind, dates, last: finite ? dates.at(-1) : undefined, count: dates.length, recur, time };
}

/** The most endless occurrences followed when a rule starts years before `until`. */
const MAX_RULE_DAYS = 200_000;

/** The days a rule gives, without skips: all of a finite rule, or an endless one's up to `until`. */
function ruleDays(part: SchedulePart, until: Date): Date[] {
  const recur = ICAL.Recur.fromString(part.repeat!);
  const finite = recur.isFinite();
  const it = recur.iterator(ICAL.Time.fromDateString(iso(part.start)));
  const days: Date[] = [];
  const limit = finite ? MAX_SESSIONS + 1 : MAX_RULE_DAYS;
  for (let t = it.next(), n = 0; t && n < limit; t = it.next(), n++) {
    const d = fromIcal(t);
    if (!finite && d > until) break;
    days.push(d);
  }
  return days;
}

/** A month's name or its short form, as a whole word: "Nov", "Sept.", "November"; not "Maryam" or "Decision". */
const MONTH = '(?:jan(?:uary)?|feb(?:ruary)?|mar(?:ch)?|apr(?:il)?|may|june?|july?|aug(?:ust)?|sept?(?:ember)?|oct(?:ober)?|nov(?:ember)?|dec(?:ember)?)\\.?';
const ORDINAL = '(?:st|nd|rd|th)?';

/** What a label never says, because the part has a field for it: [what it is, pattern, where it goes]. */
const NOT_A_LABEL: [string, RegExp, string][] = [
  ['a weekday', /\b(?:sunday|monday|tuesday|wednesday|thursday|friday|saturday)s?\b/i, 'the days are BYDAY in repeat'],
  ['a date', new RegExp(`\\b${MONTH} \\d{1,2}${ORDINAL}\\b|\\b\\d{1,2}${ORDINAL} (?:of )?${MONTH}\\b|\\b\\d{4}-\\d{2}-\\d{2}\\b|\\b\\d{1,2}/\\d{1,2}/\\d{2,4}\\b`, 'i'), 'dates are start, repeat, and skip'],
  ['a clock time', /\b\d{1,2}:\d{2}\b|\b\d{1,2} ?[ap]\.?m\b/i, 'the time is time'],
  ['how people attend', /\b(?:online|virtual(?:ly)?|on[- ]?site|in[- ]person|zoom)\b/i, 'that is format: Online, On-site, or Online & on-site, on each part when it changes'],
];

/**
 * A weekday abbreviation ("Mon group", "On Sun", "Wed & Fri", "Sat.") is
 * refused, but ordinary words and acronyms such as "Fun in the sun",
 * "Thus begins", "Sat in the park", or "SAT class" are not. Full weekday
 * names are always refused above.
 */
function weekdayAbbreviation(label: string): string | undefined {
  const matches = [...label.matchAll(/(?<![A-Za-z])(?:sun|mon|tues?|weds?|thu(?:rs?)?|fri|sat)\.?(?![A-Za-z])/gi)];
  if (!matches.length) return undefined;
  const coreOf = (match: RegExpExecArray) => match[0].replace(/\.$/, '');
  const nonSat = matches.filter((match) => coreOf(match) !== 'SAT');
  if (!nonSat.length) return undefined; // SAT (test prep) is an acronym, not Saturday.
  if (matches.length >= 2) return coreOf(nonSat[0]!);
  const match = nonSat[0]!;
  const text = match[0];
  const core = coreOf(match);
  if (text.endsWith('.')) return core;
  const start = match.index!;
  const end = start + text.length;
  const before = label.slice(0, start);
  const after = label.slice(end);
  if (/\b(?:(?:on|every|each)\s+(?:(?:other|first|second|third|fourth|fifth|\d+(?:st|nd|rd|th)?)\s+)?|(?:starts?|begins?)\s+)$/i.test(before)) return core;
  if (
    /^\s+(?:groups?|classes?|tracks?|sessions?|cohorts?|circles?|sections?|levels?|mornings?|afternoons?|evenings?|nights?|boys?|girls?|kids?|women|men|teens?|youth|adults?|only|programs?|series|parts?)\b/i.test(
      after,
    )
  ) {
    return core;
  }
  return undefined;
}

/** Problems with one part, for the content schema: [field, message]. */
export function checkPart(part: SchedulePart): [keyof SchedulePart, string][] {
  const problems: [keyof SchedulePart, string][] = [];
  for (const [what, pattern, instead] of NOT_A_LABEL) {
    const found = pattern.exec(part.label ?? '');
    if (found) {
      problems.push([
        'label',
        `label has ${what} (“${found[0]}”): ${instead}. A label only names the part (“Book club”), or gives a time set by prayer (“After Maghrib”); remove the rest (see Schedule in AGENTS.md)`,
      ]);
    }
  }
  const abbreviated = weekdayAbbreviation(part.label ?? '');
  if (abbreviated) {
    problems.push([
      'label',
      `label has a weekday (“${abbreviated}”): the days are BYDAY in repeat. A label only names the part (“Book club”), or gives a time set by prayer (“After Maghrib”); remove the rest (see Schedule in AGENTS.md)`,
    ]);
  }
  if (part.time) {
    const t = parseTime(part.time, Boolean(part.end));
    if (typeof t === 'string') problems.push(['time', t]);
  }
  if (part.end && part.repeat) problems.push(['end', 'a part has end (one continuous event) or repeat, not both']);
  if (part.end && part.end <= part.start) problems.push(['end', 'end is the last day, after start']);
  if (part.skip && !part.repeat) problems.push(['skip', 'skip leaves out dates of a repeat; this part does not repeat']);
  if (part.skip?.some((d) => +d === +part.start)) {
    problems.push(['skip', 'start is the first session, so skip never names it: make start the first date that takes place, and count COUNT from there']);
  }
  if (!part.repeat || problems.length) return problems;
  const problem = ruleProblem(part.repeat);
  if (problem) return [...problems, ['repeat', problem]];
  const skip = part.skip ?? [];
  let all: Date[];
  try {
    all = ruleDays(part, new Date(Math.max(+part.start, ...skip.map(Number)) + COMPARE_DAYS * DAY_MS));
  } catch (e) {
    return [...problems, ['repeat', `repeat is not a valid rule: ${(e as Error).message}`]];
  }
  if (!all.length) return [...problems, ['repeat', 'repeat gives no dates after start']];
  if (+all[0]! !== +part.start) {
    problems.push(['start', `start (${longDate(part.start)}) is not a day the rule repeats on; its first day would be ${longDate(all[0]!)}`]);
  }
  if (!repeatsForever(part) && all.length > MAX_SESSIONS) problems.push(['repeat', `repeat gives more than ${MAX_SESSIONS} sessions`]);
  const given = new Set(all.map(iso));
  for (const s of skip) {
    if (!given.has(iso(s))) problems.push(['skip', `${iso(s)} is not one of the dates the rule gives`]);
  }
  if (!problems.length && !expand(part).dates.length) problems.push(['skip', 'skip leaves no sessions']);
  return problems;
}

/**
 * Single sessions that one repeating part could give: two or more with the
 * same time, label, format, and place, a day, a week, or two weeks apart. A rule
 * names the weekday, so the build checks each date against it, and cards
 * word it ("Every other Saturday"). Wider gaps are left alone: two dates
 * five weeks apart are more likely a monthly pattern (the second Sunday)
 * than a weekly one. Returns, for each such group, the part to write
 * instead.
 */
export function regularSessions(parts: readonly SchedulePart[]): string[] {
  const groups = new Map<string, Date[]>();
  for (const p of parts) {
    if (p.repeat || p.end) continue;
    const time = p.time ? parseTime(p.time) : '';
    const key = [typeof time === 'object' ? formatTime(time) : time, p.label ?? '', p.format ?? '', p.venue?.id ?? ''].join('|');
    groups.set(key, [...(groups.get(key) ?? []), p.start]);
  }
  const found: string[] = [];
  for (const days of groups.values()) {
    if (days.length < 2) continue;
    days.sort((a, b) => +a - +b);
    const gap = (+days[1]! - +days[0]!) / DAY_MS;
    if (gap < 1 || !days.every((d, i) => !i || (+d - +days[i - 1]!) / DAY_MS === gap)) continue;
    const weeks = gap / 7;
    let rule: string;
    if (gap === 1) rule = `FREQ=DAILY;COUNT=${days.length}`;
    else if (weeks === 1 || weeks === 2) {
      const code = Object.keys(ICAL_DAY).find((c) => ICAL_DAY[c] === days[0]!.getUTCDay())!;
      rule = `FREQ=WEEKLY;${weeks === 2 ? 'INTERVAL=2;' : ''}BYDAY=${code};COUNT=${days.length}`;
    } else continue;
    found.push(
      `the sessions on ${and(days.map(md))} repeat ${gap === 1 ? 'daily' : weeks === 1 ? 'weekly' : 'every other week'}: ` +
        `write them as one part with start: ${iso(days[0]!)} and repeat: ${rule} (see Schedule in AGENTS.md)`,
    );
  }
  return found;
}

/**
 * How far an endless part is followed: past its start and skips, to check
 * them, and past the latest start, to compare it with the others.
 */
const COMPARE_DAYS = 400;

type Interval = { from: number; to: number };

const overlaps = (a: Interval, b: Interval): boolean => a.from === b.from || (a.from < b.to && b.from < a.to);

const dayNumber = (d: Date): number => Math.round(+d / DAY_MS);
const fromDayNumber = (n: number): Date => new Date(n * DAY_MS);
const gcd = (a: number, b: number): number => {
  a = Math.abs(a);
  b = Math.abs(b);
  while (b) [a, b] = [b, a % b];
  return a;
};
const lcm = (a: number, b: number): number => (a / gcd(a, b)) * b;

function modInverse(a: number, m: number): number {
  if (m === 1) return 0;
  let [r0, r1] = [a % m, m];
  let [s0, s1] = [1, 0];
  while (r1 !== 0) {
    const q = Math.floor(r0 / r1);
    [r0, r1] = [r1, r0 - q * r1];
    [s0, s1] = [s1, s0 - q * s1];
  }
  return ((s0 % m) + m) % m;
}

/** First x >= min with x ≡ a1 (mod m1) and x ≡ a2 (mod m2); its period is lcm(m1, m2). */
function firstCongruent(a1: number, m1: number, a2: number, m2: number, min: number): { x: number; l: number } | undefined {
  const g = gcd(m1, m2);
  const diff = a2 - a1;
  if (diff % g !== 0) return undefined;
  const m1g = m1 / g;
  const m2g = m2 / g;
  const l = m1g * m2;
  const t = m2g === 1 ? 0 : (((diff / g) * modInverse(m1g % m2g, m2g)) % m2g + m2g) % m2g;
  let x = ((a1 + m1 * t) % l + l) % l;
  const k = Math.ceil((min - x) / l);
  if (k > 0) x += k * l;
  return { x, l };
}

type RuleInfo = {
  recur: ICAL.Recur;
  start: Date;
  interval: number;
  freq: string;
  parts: Record<string, unknown>;
  skip: Set<number>;
};

function ruleInfo(part: SchedulePart): RuleInfo {
  const recur = ICAL.Recur.fromString(part.repeat!);
  return {
    recur,
    start: part.start,
    interval: recur.interval,
    freq: recur.freq,
    parts: recur.parts as Record<string, unknown>,
    skip: new Set((part.skip ?? []).map(dayNumber)),
  };
}

/** Whether an endless rule has a session on the given day number, respecting skips. */
function occursOn(part: SchedulePart, info: RuleInfo, day: number): boolean {
  if (info.skip.has(day)) return false;
  const startNum = dayNumber(part.start);
  if (day < startNum) return false;
  const d = fromDayNumber(day);
  if (info.freq === 'DAILY') return (day - startNum) % info.interval === 0;
  if (info.freq === 'WEEKLY') {
    const codes = (info.parts.BYDAY as string[] | undefined) ?? [];
    const weekday = d.getUTCDay();
    if (!codes.some((c) => ICAL_DAY[c] === weekday)) return false;
    const mondayOffset = (x: Date) => (x.getUTCDay() + 6) % 7;
    const weeks = (day - mondayOffset(d) - (startNum - mondayOffset(part.start))) / 7;
    return weeks >= 0 && weeks % info.interval === 0;
  }
  if (info.freq === 'MONTHLY') {
    const startMonth = part.start.getUTCFullYear() * 12 + part.start.getUTCMonth();
    const month = d.getUTCFullYear() * 12 + d.getUTCMonth();
    if (month < startMonth || (month - startMonth) % info.interval !== 0) return false;
    const bymonthday = info.parts.BYMONTHDAY as number[] | undefined;
    const byday = info.parts.BYDAY as string[] | undefined;
    let dayMatch: boolean | undefined;
    if (bymonthday?.length) {
      const monthDays = utcDate(d.getUTCFullYear(), d.getUTCMonth() + 1, 0).getUTCDate();
      const dom = d.getUTCDate();
      dayMatch = bymonthday.some((n) => (n > 0 ? n === dom : monthDays + n + 1 === dom));
    }
    let bydayMatch: boolean | undefined;
    if (byday?.length) {
      for (const code of byday) {
        const m = /^(-?\d)?([A-Z]{2})$/.exec(code);
        if (!m) continue;
        const weekday = ICAL_DAY[m[2]!];
        if (weekday === undefined || d.getUTCDay() !== weekday) continue;
        if (!m[1] || isNthWeekday(d, weekday, Number(m[1]))) {
          bydayMatch = true;
          break;
        }
      }
      if (bydayMatch === undefined) bydayMatch = false;
    }
    if (dayMatch !== undefined && bydayMatch !== undefined) return dayMatch && bydayMatch;
    if (dayMatch !== undefined) return dayMatch;
    if (bydayMatch !== undefined) return bydayMatch;
    return d.getUTCDate() === part.start.getUTCDate();
  }
  return false;
}

/** The sessions an endless weekly/daily rule has on one day, as an absolute interval. */
function repeatInterval(t: TimeRange, day: number): Interval {
  const from = day * DAY_MS + t.from * 60_000;
  if (t.to === undefined) return { from, to: from };
  const toDay = t.to <= t.from ? day + 1 : day;
  return { from, to: toDay * DAY_MS + t.to * 60_000 };
}

/** The absolute interval(s) of a finite part's sessions (a span is one interval). */
function finiteSessions(part: SchedulePart, t: TimeRange): Interval[] {
  if (part.end) {
    const from = +part.start + t.from * 60_000;
    const to = t.to === undefined ? +part.end + DAY_MS : +part.end + t.to * 60_000;
    return [{ from, to }];
  }
  const dates = part.repeat ? expand(part).dates : [part.start];
  return dates.map((day) => repeatInterval(t, dayNumber(day)));
}

/** Days in a monthly rule's overlap period, accounting for week phase and calendar cycle. */
function monthlyHorizonMonths(iter: RuleInfo, other: RuleInfo): number {
  const cycle = lcm(iter.interval, 4800);
  if (other.freq === 'MONTHLY') return lcm(cycle, other.interval);
  if (other.freq === 'DAILY') {
    const days = (cycle / 4800) * 146097;
    return cycle * (other.interval / gcd(other.interval, days));
  }
  const weeks = (cycle / 4800) * 20871;
  return cycle * (other.interval / gcd(other.interval, weeks));
}

/** Weekdays a rule can fall on, or null when it can fall on any day. */
function possibleWeekdays(part: SchedulePart, info: RuleInfo): Set<number> | null {
  if (info.freq === 'DAILY') return info.interval % 7 === 0 ? new Set([part.start.getUTCDay()]) : null;
  if (info.freq !== 'WEEKLY' && info.freq !== 'MONTHLY') return null;
  const codes = (info.parts.BYDAY as string[] | undefined) ?? [];
  if (!codes.length) return null;
  const set = new Set<number>();
  for (const code of codes) {
    const match = /^(-?\d)?([A-Z]{2})$/.exec(code);
    const wd = match ? ICAL_DAY[match[2]!] : undefined;
    if (wd !== undefined) set.add(wd);
  }
  return set.size > 0 && set.size < 7 ? set : null;
}

/** An endless monthly rule's dates up to `end`, in order (arithmetic, without ical iteration). */
function* monthlyDatesUntil(part: SchedulePart, info: RuleInfo, end: Date): Generator<Date> {
  const byday = (info.parts.BYDAY as string[] | undefined) ?? [];
  const bymonthday = (info.parts.BYMONTHDAY as number[] | undefined) ?? [];
  const startMonth = part.start.getUTCFullYear() * 12 + part.start.getUTCMonth();
  const endTime = +end;
  for (let step = 0; step < 100000; step++) {
    const monthIndex = startMonth + step * info.interval;
    const y = Math.floor(monthIndex / 12);
    const m = monthIndex - y * 12;
    if (y > 275760) break;
    if (+utcDate(y, m, 1) > endTime) break;
    const monthDays = utcDate(y, m + 1, 0).getUTCDate();
    let days: number[] | undefined;
    if (bymonthday.length) {
      const set = new Set<number>();
      for (const n of bymonthday) {
        const day = n > 0 ? n : monthDays + n + 1;
        if (day >= 1 && day <= monthDays) set.add(day);
      }
      days = [...set];
    }
    if (byday.length) {
      const set = new Set<number>();
      for (const code of byday) {
        const match = /^(-?\d)?([A-Z]{2})$/.exec(code);
        const wd = match ? ICAL_DAY[match[2]!] : undefined;
        if (wd === undefined) continue;
        if (match![1]) {
          const d = dateForOrdinal(y, m, Number(match![1]), wd);
          if (d) set.add(d.getUTCDate());
        } else {
          for (let day = 1; day <= monthDays; day++) if (utcDate(y, m, day).getUTCDay() === wd) set.add(day);
        }
      }
      days = days ? days.filter((d) => set.has(d)) : [...set];
    }
    if (!days) {
      const startDay = part.start.getUTCDate();
      days = startDay <= monthDays ? [startDay] : [];
    }
    days.sort((a, b) => a - b);
    for (const day of days) {
      const d = utcDate(y, m, day);
      if (+d < +part.start || +d > endTime) continue;
      if (info.skip.has(dayNumber(d))) continue;
      yield d;
    }
  }
}

type Progression = { anchor: number; step: number; skip: Set<number> };

function progressions(part: SchedulePart, info: RuleInfo): Progression[] {
  const start = dayNumber(part.start);
  if (info.freq === 'DAILY') return [{ anchor: start, step: info.interval, skip: info.skip }];
  if (info.freq === 'WEEKLY') {
    const codes = (info.parts.BYDAY as string[] | undefined) ?? [];
    const monday = start - ((part.start.getUTCDay() + 6) % 7);
    const step = 7 * info.interval;
    return codes.flatMap((code) => {
      const wd = ICAL_DAY[code];
      if (wd === undefined) return [];
      let anchor = monday + ((wd + 6) % 7);
      while (anchor < start) anchor += step;
      return [{ anchor, step, skip: info.skip }];
    });
  }
  return [];
}

/** A day D where A occurs and B occurs on D + k, for two endless daily/weekly rules. */
function commonNonMonthlyDay(a: SchedulePart, b: SchedulePart, k: number, infoA: RuleInfo, infoB: RuleInfo): number | undefined {
  for (const pa of progressions(a, infoA)) {
    for (const pb of progressions(b, infoB)) {
      const min = Math.max(pa.anchor, pb.anchor - k);
      const res = firstCongruent(pa.anchor, pa.step, pb.anchor - k, pb.step, min);
      if (!res) continue;
      let x = res.x;
      for (let tries = 0; tries <= pa.skip.size + pb.skip.size; tries++) {
        if (!pa.skip.has(x) && !pb.skip.has(x + k)) return x;
        x += res.l;
      }
    }
  }
  return undefined;
}

/** A day D where A occurs and B occurs on D + k, when at least one rule is monthly. */
function commonMonthlyDay(a: SchedulePart, b: SchedulePart, k: number, infoA: RuleInfo, infoB: RuleInfo): number | undefined {
  const iterIsA = infoA.freq === 'MONTHLY' && (infoB.freq !== 'MONTHLY' || infoA.interval >= infoB.interval);
  const iterPart = iterIsA ? a : b;
  const iterInfo = iterIsA ? infoA : infoB;
  const otherPart = iterIsA ? b : a;
  const otherInfo = iterIsA ? infoB : infoA;
  const sign = iterIsA ? k : -k;
  const months = Math.min(monthlyHorizonMonths(iterInfo, otherInfo), 3_000_000);
  const earliest = Math.max(dayNumber(iterPart.start), dayNumber(otherPart.start) - sign);
  const searchStart = fromDayNumber(earliest);
  let end = utcDate(searchStart.getUTCFullYear(), searchStart.getUTCMonth() + months, 0);
  if (!Number.isFinite(+end)) end = new Date(8.64e15);
  let seen = 0;
  for (const d of monthlyDatesUntil(iterPart, iterInfo, end)) {
    if (++seen > 150000) break;
    const e = dayNumber(d);
    if (e < earliest) continue;
    const otherDate = e + sign;
    if (!occursOn(otherPart, otherInfo, otherDate)) continue;
    return iterIsA ? e : otherDate;
  }
  return undefined;
}

/**
 * Parts with sessions at the same time: a program is never in two places at
 * once, so one of them is a mistake, or both are one part. Only parts with a
 * clock time can be compared; one session may start when another ends.
 * Returns a message for each such pair.
 */
export function overlappingParts(parts: readonly SchedulePart[]): string[] {
  const times = parts.map((p) => {
    const t = p.time ? parseTime(p.time, Boolean(p.end)) : undefined;
    return typeof t === 'object' ? t : undefined;
  });
  const finite = parts.map((p) => {
    if (!p.repeat) return true;
    try {
      return ICAL.Recur.fromString(p.repeat).isFinite();
    } catch {
      return true;
    }
  });
  const infoCache = new Map<SchedulePart, RuleInfo>();
  const infoOf = (part: SchedulePart): RuleInfo => {
    let info = infoCache.get(part);
    if (!info) infoCache.set(part, (info = ruleInfo(part)));
    return info;
  };
  const clashDay = (fromA: number, fromB: number): Date => new Date(Math.floor(Math.max(fromA, fromB) / DAY_MS) * DAY_MS);
  const found: string[] = [];
  for (let a = 0; a < parts.length; a++) {
    for (let b = a + 1; b < parts.length; b++) {
      const tA = times[a];
      const tB = times[b];
      if (!tA || !tB) continue;
      const partA = parts[a]!;
      const partB = parts[b]!;
      let day: Date | undefined;
      if (finite[a] && finite[b]) {
        const datesA = finiteSessions(partA, tA);
        const datesB = finiteSessions(partB, tB);
        const pair = datesA.flatMap((x) => datesB.filter((y) => overlaps(x, y)).map((y) => [x, y] as const))[0];
        if (pair) day = clashDay(pair[0].from, pair[1].from);
      } else if (finite[a] !== finite[b]) {
        const finitePart = finite[a] ? partA : partB;
        const endlessPart = finite[a] ? partB : partA;
        const t = finite[a] ? tA : tB;
        const tEndless = finite[a] ? tB : tA;
        const info = infoOf(endlessPart);
        const sessions = finiteSessions(finitePart, t);
        outer: for (const session of sessions) {
          const first = Math.floor(session.from / DAY_MS) - 1;
          const last = Math.floor(Math.max(session.from, session.to) / DAY_MS) + 1;
          for (let d = first; d <= last; d++) {
            if (!occursOn(endlessPart, info, d)) continue;
            const other = repeatInterval(tEndless, d);
            if (overlaps(session, other)) {
              day = clashDay(session.from, other.from);
              break outer;
            }
          }
        }
      } else {
        const infoA = infoOf(partA);
        const infoB = infoOf(partB);
        const minutes = (t: TimeRange): Interval => ({
          from: t.from,
          to: t.to === undefined ? t.from : t.to <= t.from ? t.to + 1440 : t.to,
        });
        const mA = minutes(tA);
        const mB = minutes(tB);
        const daysA = possibleWeekdays(partA, infoA);
        const daysB = possibleWeekdays(partB, infoB);
        for (const k of [-1, 0, 1]) {
          if (!overlaps(mA, { from: mB.from + k * 1440, to: mB.to + k * 1440 })) continue;
          if (daysA && daysB) {
            let possible = false;
            for (const w of daysA) {
              if (daysB.has((((w + k) % 7) + 7) % 7)) {
                possible = true;
                break;
              }
            }
            if (!possible) continue;
          }
          const common =
            infoA.freq === 'MONTHLY' || infoB.freq === 'MONTHLY'
              ? commonMonthlyDay(partA, partB, k, infoA, infoB)
              : commonNonMonthlyDay(partA, partB, k, infoA, infoB);
          if (common === undefined) continue;
          const fromA = common * DAY_MS + mA.from * 60_000;
          const fromB = (common + k) * DAY_MS + mB.from * 60_000;
          day = clashDay(fromA, fromB);
          break;
        }
      }
      if (!day) continue;
      found.push(
        `parts ${a + 1} and ${b + 1} both meet on ${longDate(day)} at the same time. Each session is in one part: ` +
          'if people can come or join online, it is one part with format: Online & on-site; if two groups meet at the ' +
          'same hour, it is one part, and the program’s text says who goes where; otherwise correct the days or times ' +
          '(see Schedule in AGENTS.md)',
      );
    }
  }
  return found;
}

/** A schedule's last day; undefined when a part repeats with no end. */
export function lastDay(parts: readonly SchedulePart[]): Date | undefined {
  const xs = parts.map(expand);
  return xs.some((x) => !x.last) ? undefined : new Date(Math.max(...xs.map((x) => +x.last!)));
}

/** True when a part repeats with no end; false too when its rule does not parse, which `checkPart` reports. */
export function repeatsForever(part: SchedulePart): boolean {
  try {
    return Boolean(part.repeat) && !ICAL.Recur.fromString(part.repeat!).isFinite();
  } catch {
    return false;
  }
}

/* ---------- Wording ---------- */

const MONTHS = ['Jan', 'Feb', 'March', 'April', 'May', 'June', 'July', 'Aug', 'Sept', 'Oct', 'Nov', 'Dec'];
const DAYS = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];
const DAYS_SHORT = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];
const ICAL_DAY: Record<string, number> = { SU: 0, MO: 1, TU: 2, WE: 3, TH: 4, FR: 5, SA: 6 };
const NTH: Record<string, string> = { '1': 'first', '2': 'second', '3': 'third', '4': 'fourth', '-1': 'last' };

const longFormat = new Intl.DateTimeFormat('en-US', { weekday: 'long', month: 'long', day: 'numeric', year: 'numeric', timeZone: 'UTC' });
const longDate = (d: Date) => longFormat.format(d);
const md = (d: Date) => `${MONTHS[d.getUTCMonth()]} ${d.getUTCDate()}`;
const capital = (s: string) => s.charAt(0).toUpperCase() + s.slice(1);
const and = (xs: string[]) => (xs.length < 2 ? xs.join('') : `${xs.slice(0, -1).join(', ')} & ${xs.at(-1)}`);
const ordinal = (n: number) => `${n}${n % 10 === 1 && n !== 11 ? 'st' : n % 10 === 2 && n !== 12 ? 'nd' : n % 10 === 3 && n !== 13 ? 'rd' : 'th'}`;

/** "Oct 5–8", "Sept 14 – Oct 26", "Dec 28, 2026 – Jan 4, 2027"; `year` adds the year to a range within one year. */
function range(a: Date, b: Date, year = false): string {
  const y = a.getUTCFullYear();
  if (y !== b.getUTCFullYear()) return `${md(a)}, ${y} – ${md(b)}, ${b.getUTCFullYear()}`;
  const tail = year ? `, ${y}` : '';
  if (+a === +b) return `${md(a)}${tail}`;
  if (a.getUTCMonth() === b.getUTCMonth()) return `${md(a)}–${b.getUTCDate()}${tail}`;
  return `${md(a)} – ${md(b)}${tail}`;
}

/** Weekdays by name, three or more in a row as a range: "Mon, Wed & Fri", "Wed–Fri, Sun & Mon". */
function dayRuns(weekdays: number[]): string[] {
  const runs: number[][] = [];
  for (const d of weekdays) {
    const run = runs.at(-1);
    if (run && d === (run.at(-1)! + 1) % 7) run.push(d);
    else runs.push([d]);
  }
  return runs.flatMap((r) => (r.length < 3 ? r.map((d) => DAYS_SHORT[d]!) : [`${DAYS_SHORT[r[0]!]}–${DAYS_SHORT[r.at(-1)!]}`]));
}

/**
 * Weekly parts that run side by side for the whole schedule, such as Tuesdays
 * online and Thursdays on site: no occurrence their wording claims is
 * missing inside the program's dates, so their own dates would only repeat
 * the program's.
 */
function sideBySide(xs: Expanded[]): boolean {
  const first = Math.min(...xs.map((x) => +x.dates[0]!));
  const last = Math.max(...xs.map((x) => +(x.last ?? 0)));
  // Every-other-week parts on the same weekday take turns: only their dates say which week is which.
  const codes = xs.flatMap((x) => (x.recur?.parts.BYDAY as string[] | undefined) ?? []);
  const turns = xs.some((x) => x.recur && x.recur.interval > 1) && new Set(codes).size < codes.length;
  if (xs.length <= 1 || turns) return false;
  // A finite part beside an open-ended one would lose its end date and read as ongoing too.
  const anyOpen = xs.some((x) => !x.last);
  if (anyOpen && !xs.every((x) => !x.last)) return false;
  return xs.every((x) => {
    if (x.recur?.freq !== 'WEEKLY' || !days(x) || x.kind !== 'repeat') return false;
    const interval = x.recur.interval;
    const byday = (x.recur.parts.BYDAY as string[] | undefined) ?? [];
    // Every-other-week parts must start in the schedule's first week, or
    // "Every other Tuesday" would not say which week it meets.
    if (+x.dates[0]! - first >= 7 * DAY_MS) return false;
    if (interval > 1) {
      if (interval !== 2 || byday.length !== 1) return false;
      const actual = new Set(x.dates.map(iso));
      for (let t = +x.dates[0]!; last && t <= +last; t += 14 * DAY_MS) {
        if (!actual.has(iso(new Date(t)))) return false;
      }
      return true;
    }
    const weekdays = byday.map((c) => ICAL_DAY[c]!).filter((n) => n !== undefined);
    if (!weekdays.length) return false;
    if (!last) return true; // all parts are open-ended: their rule wording is the pattern
    const claimed = new Set(weekdays);
    const actual = new Set(x.dates.map(iso));
    for (let t = +first; t <= +last; t += DAY_MS) {
      const day = new Date(t);
      if (claimed.has(day.getUTCDay()) && !actual.has(iso(day))) return false;
    }
    return true;
  });
}

/** Whether a date is the nth weekday of its month; -1 is the month's last one. */
function isNthWeekday(d: Date, weekday: number, n: number): boolean {
  if (d.getUTCDay() !== weekday) return false;
  if (n < 0) {
    const last = utcDate(d.getUTCFullYear(), d.getUTCMonth() + 1, 0);
    return Math.floor((last.getUTCDate() - d.getUTCDate()) / 7) + 1 === -n;
  }
  return Math.floor((d.getUTCDate() - 1) / 7) + 1 === n;
}

/** The date of a month's nth weekday, or undefined when that month has no such day. */
function dateForOrdinal(year: number, month: number, n: number, weekday: number): Date | undefined {
  if (n < 0) {
    const last = utcDate(year, month + 1, 0);
    const delta = (last.getUTCDay() - weekday + 7) % 7;
    const day = last.getUTCDate() - delta - 7 * (-n - 1);
    const result = utcDate(year, month, day);
    return result.getUTCMonth() === month ? result : undefined;
  }
  const firstDay = utcDate(year, month, 1);
  const delta = (weekday - firstDay.getUTCDay() + 7) % 7;
  const day = 1 + delta + 7 * (n - 1);
  const result = utcDate(year, month, day);
  return result.getUTCMonth() === month ? result : undefined;
}

/** True when every occurrence of the claimed weekdays in the range is an actual session. */
function matchesClaimedDays(x: Expanded, weekdays: readonly number[]): boolean {
  if (!x.last) return true;
  const claimed = new Set(weekdays);
  const actual = new Set(x.dates.map(iso));
  let matched = 0;
  for (let t = +x.dates[0]!; t <= +x.last; t += DAY_MS) {
    const day = new Date(t);
    if (!claimed.has(day.getUTCDay())) continue;
    if (!actual.has(iso(day))) return false;
    matched++;
  }
  return matched === x.dates.length;
}

/** True when every-other-week dates really alternate by 14 days. */
function everyOtherMatches(x: Expanded): boolean {
  if (!x.last || x.dates.length < 2) return false;
  return x.dates.every((d, i) => !i || (+d - +x.dates[i - 1]!) / DAY_MS === 14);
}

/** True when every month in the range that has one of the day numbers meets on it. */
function matchesMonthlyDays(x: Expanded, numbers: readonly number[]): boolean {
  if (!x.last) return true;
  const actual = new Set(x.dates.map(iso));
  const endY = x.last.getUTCFullYear();
  const endM = x.last.getUTCMonth();
  let matched = 0;
  for (let y = x.dates[0]!.getUTCFullYear(), m = x.dates[0]!.getUTCMonth(); y < endY || (y === endY && m <= endM); ) {
    for (const n of numbers) {
      const d = utcDate(y, m, n);
      if (d.getUTCMonth() !== m || +d < +x.dates[0]! || +d > +x.last) continue;
      if (!actual.has(iso(d))) return false;
      matched++;
    }
    m++;
    if (m > 11) {
      m = 0;
      y++;
    }
  }
  return matched === x.dates.length;
}

/** True when every month in the range has the selected ordinal weekdays. */
function matchesMonthlyOrdinals(x: Expanded, entries: readonly { n: string; day: string }[]): boolean {
  if (!x.last) return true;
  const actual = new Set(x.dates.map(iso));
  const endY = x.last.getUTCFullYear();
  const endM = x.last.getUTCMonth();
  let matched = 0;
  for (let y = x.dates[0]!.getUTCFullYear(), m = x.dates[0]!.getUTCMonth(); y < endY || (y === endY && m <= endM); ) {
    for (const entry of entries) {
      const d = dateForOrdinal(y, m, Number(entry.n), ICAL_DAY[entry.day]!);
      if (!d || +d < +x.dates[0]! || +d > +x.last) continue;
      if (!actual.has(iso(d))) return false;
      matched++;
    }
    m++;
    if (m > 11) {
      m = 0;
      y++;
    }
  }
  return matched === x.dates.length;
}

/** The days a part meets on: "Mondays", "Every other Sunday", "Last Wednesday of each month", "Mon–Thu". */
function days(x: Expanded): string {
  const first = x.dates[0]!;
  if (x.kind === 'single') return '';
  if (x.kind === 'span') {
    if (x.count >= 7) return '';
    return `${DAYS_SHORT[first.getUTCDay()]}${x.count === 2 ? ' & ' : '–'}${DAYS_SHORT[x.last!.getUTCDay()]}`;
  }
  const { freq, interval } = x.recur!;
  const byday: string[] = x.recur!.parts.BYDAY ?? [];
  const bymonthday: number[] = x.recur!.parts.BYMONTHDAY ?? [];
  const finite = Boolean(x.last);
  // An endless rule with a skip no longer meets every occurrence its pattern names.
  if (!finite && x.part.skip?.length) return '';
  if (freq === 'DAILY') {
    if (interval !== 1) return '';
    if (!finite) return 'Daily';
    const from = (d: number) => (d - first.getUTCDay() + 7) % 7;
    // The days it meets, so a skipped day is not read into "Mon–Fri" or "Daily".
    const weekdays = [...new Set(x.dates.map((d) => d.getUTCDay()))].sort((a, b) => from(a) - from(b));
    if (!matchesClaimedDays(x, weekdays)) return '';
    if (weekdays.length === 7) return 'Daily';
    return and(dayRuns(weekdays));
  }
  if (freq === 'WEEKLY') {
    // In week order from the first session's day, so a Saturday start reads "Saturdays & Sundays".
    const from = (d: number) => (d - first.getUTCDay() + 7) % 7;
    const weekdays = (
      finite ? [...new Set(x.dates.map((d) => d.getUTCDay()))] : byday.length ? byday.map((c) => ICAL_DAY[c]!) : [first.getUTCDay()]
    ).sort((a, b) => from(a) - from(b));
    if (interval === 1) {
      if (finite && !matchesClaimedDays(x, weekdays)) return '';
      if (weekdays.length < 3) return and(weekdays.map((d) => `${DAYS[d]}s`));
      const run = weekdays.every((d, i) => !i || d === (weekdays[i - 1]! + 1) % 7);
      if (run) return `${DAYS_SHORT[weekdays[0]!]}–${DAYS_SHORT[weekdays.at(-1)!]}`;
      return and(dayRuns(weekdays));
    }
    if (interval === 2 && weekdays.length === 1) {
      if (finite && !everyOtherMatches(x)) return '';
      return `Every other ${DAYS[weekdays[0]!]}`;
    }
    return '';
  }
  if (freq === 'MONTHLY' && interval === 1 && !(byday.length && bymonthday.length)) {
    const nth = byday.map((c) => /^(-?\d)([A-Z]{2})$/.exec(c));
    if (nth.length && nth.every((m) => m && NTH[m[1]!] && m[2] === nth[0]![2])) {
      const order = (n: string) => (n === '-1' ? 99 : Number(n));
      let entries = [...new Map(nth.map((m) => [m![1]!, { n: m![1]!, day: m![2]! }])).values()].sort((a, b) => order(a.n) - order(b.n));
      if (finite) entries = entries.filter((e) => x.dates.some((d) => isNthWeekday(d, ICAL_DAY[e.day]!, Number(e.n))));
      if (!entries.length) return '';
      if (finite && !matchesMonthlyOrdinals(x, entries)) return '';
      const day = DAYS[ICAL_DAY[entries[0]!.day]!];
      return `${capital(and(entries.map((e) => NTH[e.n]!)))} ${day}${entries.length > 1 ? 's' : ''} of each month`;
    }
    if (!byday.length) {
      let dates = bymonthday.length ? bymonthday : [first.getUTCDate()];
      if (finite) {
        const observed = new Set(x.dates.map((d) => d.getUTCDate()));
        dates = dates.filter((n) => observed.has(n));
        if (!dates.length) return '';
      }
      dates = [...new Set(dates)].sort((a, b) => a - b);
      // Months without a 30th or 31st are skipped by the rule, so "of each month" would be false.
      if (!dates.every((n) => n > 0 && n <= 28)) return '';
      if (finite && !matchesMonthlyDays(x, dates)) return '';
      return `The ${and(dates.map(ordinal))} of each month`;
    }
  }
  return '';
}

/**
 * A part's time: "12:00–1:30 PM CT"; across a multi-day event, "Fri 4:00 PM –
 * Sun 2:00 PM CT", or "Fri 4:00 PM CT – Sun" when only its start is given.
 */
function partTime(x: Expanded): string {
  if (!x.time) return '';
  if (x.kind !== 'span') return formatTime(x.time);
  const a = clock(x.time.from);
  const [from, to] = [DAYS_SHORT[x.dates[0]!.getUTCDay()], DAYS_SHORT[x.last!.getUTCDay()]];
  if (x.time.to === undefined) return `${from} ${a.text} ${a.ap} CT – ${to}`;
  const b = clock(x.time.to);
  return `${from} ${a.text} ${a.ap} – ${to} ${b.text} ${b.ap} CT`;
}

/** How people attend, with the place: "Online", "Masjid Arafat", "Masjid Arafat or online". */
export function attendance(format: Format | undefined, place: string | undefined): string | undefined {
  if (!place || format === 'Online') return format;
  return format === 'Online & on-site' ? `${place} or online` : place;
}

export type ScheduleText = {
  /** First day; orders listings. */
  first: Date;
  /** Card line: "Sept 14 – Oct 26 · 7 sessions", "Nov 1 & Nov 8", "Saturday, Oct 24", "From March 25, 2026". */
  cardDates: string;
  /** Card lines, one per part: "Mondays · 12:00–1:30 PM CT", ending with how or where it meets when parts differ. */
  cardLines: string[];
  /** Page: "Sept 14 – Oct 26, 2026", "Nov 1 & Nov 8, 2026", "Saturday, October 24, 2026". */
  pageDates: string;
  /** Page lines: the card's, with each labelled part's dates. */
  pageLines: string[];
  /**
   * "7 sessions", "3 days"; only for more than one, and not where a count
   * would mislead (labelled parts, the same program again at another place,
   * parts that share a day) or when the dates are listed.
   */
  length?: string;
};

/**
 * Up to this many sessions on separate days in one year are listed by date
 * ("Nov 7, Nov 21, Dec 5 & Dec 19"): a range ("Nov 1–8 · 2 sessions") reads
 * as every day between.
 */
const LIST_SESSIONS = 4;

/** A session that starts before 6:00 AM belongs to the night before, as an activity after midnight does. */
const NIGHT_ENDS = 6 * 60;

/** A stable order for parts that start on the same day, independent of input order. */
const partOrder = (p: SchedulePart): string =>
  [p.time ?? '', p.label ?? '', p.format ?? '', p.venue?.id ?? '', p.repeat ?? '', p.end ? iso(p.end) : '', ...(p.skip ?? []).map(iso)].join('\u0000');

/**
 * How a schedule reads on cards and pages. Every part carries its format and
 * venue, its own or the program's; `venueName` names a venue.
 */
export function describeSchedule(parts: readonly SchedulePart[], venueName: (id: string) => string): ScheduleText {
  const xs = [...parts].sort((a, b) => +a.start - +b.start || partOrder(a).localeCompare(partOrder(b))).map(expand);
  const first = xs[0]!.part.start;
  const openEnded = xs.some((x) => !x.last);
  const last = openEnded ? undefined : new Date(Math.max(...xs.map((x) => +x.last!)));
  const count = xs.reduce((n, x) => n + x.count, 0);
  const spanDays = (x: Expanded) => {
    const days: Date[] = [];
    for (let t = +x.dates[0]!; x.last && t <= +x.last; t += DAY_MS) days.push(new Date(t));
    return days;
  };
  const nights = xs.flatMap((x) =>
    x.kind === 'span' ? spanDays(x).map(iso) : x.dates.map((d) => iso(x.time && x.time.from < NIGHT_ENDS ? new Date(+d - DAY_MS) : d)),
  );
  const shareDays = new Set(nights).size < nights.length;
  const calendarDays = new Set(xs.flatMap((x) => (x.kind === 'span' ? spanDays(x) : x.dates)).map(iso));
  const everyDay = xs.length > 1 && last && count === (+last - +first) / DAY_MS + 1 && calendarDays.size === count;
  const daysOnly = xs.every((x) => x.kind === 'span' || x.recur?.freq === 'DAILY');
  const noun = everyDay || daysOnly ? 'days' : 'sessions';
  // A multi-day event is one event, not a session a day, so it adds to a count of days only.
  const oneUnit = everyDay || daysOnly || xs.every((x) => x.kind !== 'span');
  const formatsDiffer = new Set(xs.map((x) => x.part.format)).size > 1;
  const placesDiffer = new Set(xs.flatMap((x) => x.part.venue?.id ?? [])).size > 1;
  const together = sideBySide(xs);
  // Labelled parts are tracks or activities people may not all attend, and
  // blocks of dates at different places may be the same program twice, so
  // neither is counted.
  const oneClass = xs.length === 1 || (xs.every((x) => !x.part.label) && (!placesDiffer || together));
  const counted = last && count > 1 && oneClass && !shareDays && oneUnit;
  const oneSession = xs.length === 1 && xs[0]!.kind === 'single';
  // Consecutive days read well as a range ("Oct 5–8"), and a multi-day event is one.
  const sessions = [...new Set(xs.flatMap((x) => x.dates.map(Number)))].sort((a, b) => a - b).map((n) => new Date(n));
  const listed =
    last &&
    sessions.length > 1 &&
    sessions.length <= LIST_SESSIONS &&
    xs.every((x) => x.kind !== 'span') &&
    sessions.some((d, i) => i > 0 && +d - +sessions[i - 1]! > DAY_MS) &&
    first.getUTCFullYear() === last.getUTCFullYear()
      ? and(sessions.map(md))
      : undefined;
  const length = counted && !listed ? `${count} ${noun}` : undefined;

  const cardDates = openEnded
    ? `From ${md(first)}, ${first.getUTCFullYear()}`
    : oneSession
      ? `${DAYS[first.getUTCDay()]}, ${md(first)}`
      : (listed ?? [range(first, last!), length].filter(Boolean).join(' · '));
  const pageDates = openEnded
    ? `From ${md(first)}, ${first.getUTCFullYear()}`
    : oneSession
      ? longDate(first)
      : listed
        ? `${listed}, ${first.getUTCFullYear()}`
        : range(first, last!, true);

  // A timed multi-day event names its days in its time.
  const detail = (x: Expanded) => (x.kind === 'span' && x.time ? partTime(x) : [days(x), partTime(x)].filter(Boolean).join(' · '));
  let cardLines: string[];
  let pageLines: string[];
  if (xs.length === 1) {
    const line = [xs[0]!.part.label, detail(xs[0]!)].filter(Boolean).join(' · ');
    cardLines = pageLines = line ? [line] : [];
  } else {
    const dates = (x: Expanded) => (x.last ? range(x.dates[0]!, x.last) : `from ${md(x.dates[0]!)}`);
    // How or where a part meets, only when the parts differ in it.
    const where = ({ part }: Expanded) =>
      placesDiffer ? attendance(part.format, part.venue && venueName(part.venue.id)) : formatsDiffer ? part.format : undefined;
    const line = (lead: string | undefined, x: Expanded) => {
      // No-break spaces keep the dot off the start of a line, and a format whole.
      const rest = [detail(x), where(x)?.replace(' & ', '\u00a0&\u00a0')].filter(Boolean).join('\u00a0· ');
      return capital([lead, rest].filter(Boolean).join(': '));
    };
    cardLines = xs.map((x) => line(x.part.label ?? (together ? undefined : dates(x)), x));
    pageLines = xs.map((x) => line(x.part.label ? `${x.part.label}, ${dates(x)}` : together ? undefined : dates(x), x));
  }
  return { first, cardDates, cardLines, pageDates, pageLines, length };
}
