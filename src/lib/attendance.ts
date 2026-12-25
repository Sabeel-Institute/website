/**
 * How a program says how and where people attend: its `format` and `venue`,
 * or each part of its schedule's. The program schema (src/content.config.ts)
 * checks them with `attendanceProblems` and fills them in with
 * `withAttendance`.
 */
import type { Format, SchedulePart } from './schedule';

type Venue = { id: string };
/** What a program says about how and where people attend. */
type Attendance = {
  status: string;
  format?: Format;
  venue?: Venue | Venue[];
  schedule?: SchedulePart[];
};

/**
 * Problems with how a program says how and where people attend: [field,
 * message]. Each fact is written once, on the program when it holds for every
 * session and on the parts when it changes.
 */
export function attendanceProblems({ status, format, venue, schedule = [] }: Attendance): ['format' | 'venue' | 'schedule', string][] {
  const problems: ['format' | 'venue' | 'schedule', string][] = [];
  const see = '(see Format and place in docs/guides/schedule.md)';
  const own = new Set(schedule.map((p) => p.format));
  const ownFormats = schedule.some((p) => p.format);
  if (ownFormats && format) {
    problems.push(['format', `format is on the program when every session is the same, or on each part of the schedule when it changes, not both ${see}`]);
  } else if (ownFormats && own.has(undefined)) {
    problems.push(['schedule', `some parts have a format and some do not: give every part its own ${see}`]);
  } else if (ownFormats && own.size === 1) {
    problems.push(['schedule', `every part is ${[...own][0]}: write format once, on the program, and take it off the parts ${see}`]);
  } else if (!ownFormats && !format && (status === 'open' || status === 'ongoing')) {
    problems.push(['format', `format is required while people can join: Online, On-site, or Online & on-site; it decides where the program is listed ${see}`]);
  }
  const parts = (schedule.length ? schedule : [{ format: undefined, venue: undefined }]).map((p) => ({ format: p.format ?? format, venue: p.venue }));
  const onSite = parts.filter((p) => p.format !== 'Online');
  if (parts.some((p) => p.format === 'Online' && p.venue)) {
    problems.push(['schedule', `a part that is Online has no venue: remove it, or correct the format ${see}`]);
  }
  if (venue && !onSite.length) problems.push(['venue', `a program that is Online has no venue: remove it, or correct the format ${see}`]);
  if (venue && onSite.length && onSite.every((p) => p.venue)) {
    problems.push(['venue', `every on-site part names its own venue: remove the program's ${see}`]);
  }
  if (!venue && schedule.length && onSite.length && onSite.every((p) => p.venue) && new Set(onSite.map((p) => p.venue!.id)).size === 1) {
    const where = onSite.length > 1 ? 'every on-site part meets' : 'the on-site sessions meet';
    problems.push(['schedule', `${where} at ${onSite[0]!.venue!.id}: write venue once, on the program, and take it off the schedule ${see}`]);
  }
  if (Array.isArray(venue) && status !== 'completed') {
    problems.push(['venue', `a program that meets in several places names each on the part of the schedule that meets there ${see}`]);
  }
  if ((status === 'open' || status === 'ongoing') && !venue && onSite.some((p) => p.format && !p.venue)) {
    problems.push(['venue', `an on-site program names its venue, a place in src/content/venues.yaml; add the place there first if it is new ${see}`]);
  }
  return problems;
}

/**
 * Gives every part its format and venue, its own or the program's, and the
 * program the format that covers them all, so pages, cards, and listings read
 * one place.
 */
export function withAttendance<T extends Attendance>(d: T): T {
  const schedule = d.schedule?.map((p) => {
    const format = p.format ?? d.format;
    const venue = format === 'Online' || Array.isArray(d.venue) ? p.venue : (p.venue ?? d.venue);
    return { ...p, format, venue };
  });
  const formats = new Set(schedule?.map((p) => p.format));
  return { ...d, schedule, format: formats.size > 1 ? 'Online & on-site' : (d.format ?? [...formats][0]) };
}
