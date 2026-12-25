/**
 * The calendar feed, `/calendar.ics`: an iCalendar file of program sessions
 * that calendar apps subscribe to and fetch again by themselves (see
 * Calendar in docs/guides/pages.md). Each schedule part is one event that repeats by
 * its own rule, so a rule with no end goes on in subscribers' calendars
 * between builds. Times stay Central wall-clock times, marked with the time
 * zone, so each app shows them in its own.
 */
import { feedRule, parseTime, type SchedulePart, type TimeRange } from './schedule.ts';

/** One schedule part, as an event in the feed. */
export type FeedEvent = {
  /** The same from build to build, so apps change an event rather than add another. */
  uid: string;
  title: string;
  part: SchedulePart;
  /** How and where it meets, with the address. */
  location?: string;
  description?: string;
  url: string;
};

const ZONE = 'America/Chicago';
const DAY_MS = 86_400_000;

/** Central time's rules since 2007, which every date in the feed follows. */
const VTIMEZONE = [
  'BEGIN:VTIMEZONE',
  `TZID:${ZONE}`,
  'BEGIN:DAYLIGHT',
  'TZOFFSETFROM:-0600',
  'TZOFFSETTO:-0500',
  'TZNAME:CDT',
  'DTSTART:20070311T020000',
  'RRULE:FREQ=YEARLY;BYMONTH=3;BYDAY=2SU',
  'END:DAYLIGHT',
  'BEGIN:STANDARD',
  'TZOFFSETFROM:-0500',
  'TZOFFSETTO:-0600',
  'TZNAME:CST',
  'DTSTART:20071104T020000',
  'RRULE:FREQ=YEARLY;BYMONTH=11;BYDAY=1SU',
  'END:STANDARD',
  'END:VTIMEZONE',
];

const pad = (n: number) => String(n).padStart(2, '0');
const date = (d: Date) => d.toISOString().slice(0, 10).replaceAll('-', '');
/** `;TZID=America/Chicago:20261012T183000`: `minutes` after the start of `day`, past midnight on the next day. */
const at = (day: Date, minutes: number) => {
  const d = new Date(+day + Math.floor(minutes / 1440) * DAY_MS);
  const m = minutes % 1440;
  return `;TZID=${ZONE}:${date(d)}T${pad(Math.floor(m / 60))}${pad(m % 60)}00`;
};

/**
 * When a part meets. A timed part starts at its time and ends at its end
 * time, on the next day when that is earlier; a time with no end gives no
 * end, so the event ends when it starts. A multi-day event runs from its
 * start time on its first day to its end time on its last, or to the end of
 * its last day. A part without a time, such as one set by prayer, is a
 * whole day, or whole days.
 */
function when(part: SchedulePart): string[] {
  // The schema has checked the time.
  const t = part.time === undefined ? undefined : (parseTime(part.time, Boolean(part.end)) as TimeRange);
  const last = part.end ?? part.start;
  const lines: string[] = [];
  if (t) {
    lines.push(`DTSTART${at(part.start, t.from)}`);
    if (part.end) lines.push(`DTEND${at(last, t.to ?? 1440)}`);
    else if (t.to !== undefined) lines.push(`DTEND${at(last, t.to > t.from ? t.to : t.to + 1440)}`);
  } else {
    lines.push(`DTSTART;VALUE=DATE:${date(part.start)}`, `DTEND;VALUE=DATE:${date(new Date(+last + DAY_MS))}`);
  }
  if (part.repeat) lines.push(`RRULE:${feedRule(part)}`);
  for (const skip of part.skip ?? []) lines.push(t ? `EXDATE${at(skip, t.from)}` : `EXDATE;VALUE=DATE:${date(skip)}`);
  return lines;
}

/** Text as iCalendar writes it: backslash, semicolon, and comma escaped, line breaks as `\n`. */
const text = (s: string) => s.replace(/[\\;,]/g, (c) => `\\${c}`).replace(/\r?\n/g, '\\n');

const encoder = new TextEncoder();

/** A line cut into lines of at most 75 bytes, each after the first starting with a space, never inside a character. */
export function fold(line: string): string {
  const lines: string[] = [];
  let current = '';
  let bytes = 0;
  for (const ch of line) {
    const n = encoder.encode(ch).length;
    if (bytes + n > 75) {
      lines.push(current);
      current = ' ';
      bytes = 1;
    }
    current += ch;
    bytes += n;
  }
  return [...lines, current].join('\r\n');
}

/** The feed: a calendar named `name` with these events, made at `made`. */
export function calendarFeed(name: string, events: FeedEvent[], made: Date): string {
  const stamp = made.toISOString().replace(/[-:]|\.\d+/g, '');
  const lines = [
    'BEGIN:VCALENDAR',
    'VERSION:2.0',
    `PRODID:-//${text(name)}//Calendar//EN`,
    'CALSCALE:GREGORIAN',
    'METHOD:PUBLISH',
    `NAME:${text(name)}`,
    `X-WR-CALNAME:${text(name)}`,
    `X-WR-TIMEZONE:${ZONE}`,
    // How often to fetch it again; apps treat this as a suggestion, and Google ignores it.
    'REFRESH-INTERVAL;VALUE=DURATION:PT1H',
    'X-PUBLISHED-TTL:PT1H',
    ...VTIMEZONE,
    ...events.flatMap((e) => [
      'BEGIN:VEVENT',
      `UID:${e.uid}`,
      `DTSTAMP:${stamp}`,
      ...when(e.part),
      `SUMMARY:${text(e.title)}`,
      ...(e.location ? [`LOCATION:${text(e.location)}`] : []),
      ...(e.description ? [`DESCRIPTION:${text(e.description)}`] : []),
      `URL:${e.url}`,
      'END:VEVENT',
    ]),
    'END:VCALENDAR',
  ];
  return `${lines.map(fold).join('\r\n')}\r\n`;
}
