import type { ImageMetadata } from 'astro';
import { getCollection, getEntry, type CollectionEntry } from 'astro:content';
import { satteri } from '@astrojs/markdown-satteri';
import { readFileSync } from 'node:fs';
import { site, type AreaId } from '../site.config';
import { calendarFeed, type FeedEvent } from './feed';
import { attendance, calendarMonths, describeSchedule, lastDay, meetings, type Meeting, type ScheduleText } from './schedule';
import { duplicateId } from './content-checks';
import { EMOJI } from './text';

export { excerpt } from './text';

export type Program = CollectionEntry<'programs'>;
export type TeamMember = CollectionEntry<'team'>;
export type Instructor = { name: string; role?: string; highlights?: readonly string[]; href?: string };

/* ---------- Programs ---------- */

type Status = Program['data']['status'];

/** A program's first day: from its schedule, or its `date` when it has none. */
export function firstDay(program: Program): Date {
  const { schedule, date } = program.data;
  return schedule ? new Date(Math.min(...schedule.map((p) => +p.start))) : date!;
}

const newestFirst = (a: Program, b: Program) => +firstDay(b) - +firstDay(a);
const statusRank: Record<Status, number> = { open: 0, ongoing: 1, closed: 2, upcoming: 3, completed: 4 };
/** Open, ongoing, closed, then upcoming; newest start first within each. */
const byStatus = (a: Program, b: Program) => statusRank[a.data.status] - statusRank[b.data.status] || newestFirst(a, b);

/** Programs on the site (not drafts) with one of these statuses. */
const withStatus = (statuses: readonly Status[], area?: AreaId) =>
  getCollection(
    'programs',
    (p) => !p.data.draft && statuses.includes(p.data.status) && (!area || p.data.area === area),
  );

/** Programs people can join: open first, then newest start first. */
export async function getCurrentPrograms(area?: AreaId): Promise<Program[]> {
  return (await withStatus(['open', 'ongoing'], area)).sort(byStatus);
}

/**
 * The home page's programs, up to `site.homeProgramCount`: those with
 * `home: always` first, highest `homePriority` first, then open, ongoing, and
 * closed ones without `home`. Fails the build when more are pinned than fit
 * (see Home page in docs/guides/programs.md).
 */
export async function getHomePrograms(): Promise<Program[]> {
  const count = site.homeProgramCount;
  const list = (await withStatus(['open', 'ongoing', 'closed', 'upcoming'])).sort(byStatus);
  const pinned = list
    .filter((p) => p.data.home === 'always')
    .sort((a, b) => (b.data.homePriority ?? 0) - (a.data.homePriority ?? 0) || byStatus(a, b));
  if (pinned.length > count) {
    throw new Error(
      `${pinned.length} programs have home: always (${pinned.map((p) => p.id).join(', ')}), but the home page ` +
        `shows ${count}. Keep home: always on at most ${count} of them (see Home page in docs/guides/programs.md).`,
    );
  }
  const others = list.filter((p) => !p.data.home && p.data.status !== 'upcoming');
  return [...pinned, ...others].slice(0, count);
}

export async function getUpcomingPrograms(area?: AreaId): Promise<Program[]> {
  const list = await withStatus(['upcoming'], area);
  return list.sort((a, b) => +firstDay(a) - +firstDay(b));
}

/** Running programs whose registration has closed. */
export async function getClosedPrograms(area?: AreaId): Promise<Program[]> {
  return (await withStatus(['closed'], area)).sort(newestFirst);
}

export async function getCompletedPrograms(area?: AreaId): Promise<Program[]> {
  return (await withStatus(['completed'], area)).sort(newestFirst);
}

/** Where a program lives: its bespoke page, or the standard template page. */
export function programHref(program: Program): string {
  return program.data.page ?? `/programs/${program.id}/`;
}

export const STATUS_LABEL = {
  open: 'Registration open',
  ongoing: 'Ongoing series',
  closed: 'Registration closed',
  upcoming: 'Coming soon',
  completed: 'Program completed',
} as const;

/** The status as cards and pages show it; an open program anyone can come to says so. */
export function statusLabel(program: Program): string {
  const { status, registration } = program.data;
  return status === 'open' && registration === 'none' ? 'No registration needed' : STATUS_LABEL[status];
}

/** Astro's own Markdown renderer, with the settings it renders a program's body with. */
const markdown = satteri().createRenderer({ syntaxHighlight: false });

/**
 * A short Markdown field (`expect`, `policies`) as HTML for its card. Cards
 * have their own title, so the build stops on a heading in one.
 */
export async function renderCardText(program: Program, field: 'expect' | 'policies'): Promise<string | undefined> {
  const text = program.data[field];
  if (!text) return undefined;
  const html = (await (await markdown).render(text)).code;
  if (/<h[1-6][\s>]/.test(html)) {
    throw new Error(
      `Program "${program.id}" has a heading in ${field}. A card's text has no headings: ` +
        'use bold or a list, or move the section to the body (see Fields in docs/guides/programs.md).',
    );
  }
  return html;
}

/** Lines of text a field holds: one line, or a list of them. */
export const asLines = (value: string | readonly string[] | undefined): string[] => [value ?? []].flat().filter(Boolean);

/**
 * When a program meets, as cards and pages word it (see `describeSchedule`).
 * Without a schedule, only the year of its `date` is known.
 */
export async function programSchedule(program: Program): Promise<ScheduleText> {
  const { schedule, date, status } = program.data;
  if (schedule) {
    const venues = await venueIndex();
    return describeSchedule(schedule, (id) => venues.get(id)!.name);
  }
  const year = String(date!.getUTCFullYear());
  return { first: date!, cardDates: status === 'completed' ? year : `Starts ${year}`, cardLines: [], pageDates: year, pageLines: [] };
}

type Venue = {
  /** Just the place or room's own name, as written in venues.yaml. */
  ownName: string;
  /** As pages name it: a room with the place it is in, "Sabeel Classroom at Masjid Istiqlal". */
  name: string;
  /** The place itself, for a room the one it is in. */
  site: { id: string; name: string; address?: string };
};

/** Every place in venues.yaml, by id. Fails the build for a room in a place that is not there. */
async function venueIndex(): Promise<Map<string, Venue>> {
  const all = new Map((await getCollection('venues')).map((v) => [v.id, v.data]));
  return new Map(
    [...all].map(([id, v]) => {
      if (!v.at) return [id, { ownName: v.name, name: v.name, site: v }];
      const site = all.get(v.at.id);
      if (!site || site.at) {
        throw new Error(
          `The room "${id}" in src/content/venues.yaml is at "${v.at.id}", which is ${site ? 'itself a room' : 'not in the file'}. ` +
            'at is the id of the building or park the room is in (see Venues in docs/guides/people-and-places.md).',
        );
      }
      return [id, { ownName: v.name, name: `${v.name} at ${site.name}`, site }];
    }),
  );
}

/** The ids of every venue a program names, its schedule's included. */
const venueIds = ({ data: { venue, schedule } }: Program): string[] => [
  ...new Set([...[venue ?? []].flat(), ...(schedule ?? []).flatMap((p) => p.venue ?? [])].map((v) => v.id)),
];

/**
 * A program names only places in venues.yaml, and a part's label does not
 * name one: the part's venue does.
 */
export async function assertProgramPlaces(programs: Program[]): Promise<void> {
  const venues = await venueIndex();
  const names = [...new Set([...venues.values()].flatMap((v) => [v.ownName, v.name, v.site.name]))].sort((a, b) => b.length - a.length);
  for (const p of programs) {
    const unknown = venueIds(p).filter((id) => !venues.has(id));
    if (unknown.length) {
      throw new Error(
        `Program "${p.id}" names the venue ${unknown.map((id) => `"${id}"`).join(', ')}, which is not in src/content/venues.yaml. ` +
          `Use the id of a place there (${[...venues.keys()].join(', ')}), or add the new place first (see Venues in docs/guides/people-and-places.md).`,
      );
    }
    for (const { label } of p.data.schedule ?? []) {
      const place = label && names.find((n) => label.toLowerCase().includes(n.toLowerCase()));
      if (place) {
        throw new Error(
          `Program "${p.id}" has a place in a label (“${label}”). Name it in the part's venue instead, and take ` +
            `“${place}” out of the label (see Schedule in docs/guides/schedule.md).`,
        );
      }
    }
  }
}

/** A venue address to link to a map; `label` names the venue too when the program meets at several. */
export type Place = { label: string; map: string };

/**
 * Where a program meets, from its format and places: "Online", "Masjid
 * Arafat", "Masjid Arafat or online"; when its sessions differ, "Online" and
 * the places (or "On-site" until one is named) on lines of their own,
 * because the schedule says which is which.
 * `places` are the addresses to link to a map.
 */
export async function programLocation(program: Program): Promise<{ lines: string[]; places: Place[] }> {
  const { format, schedule } = program.data;
  const index = await venueIndex();
  const venues = venueIds(program).map((id) => index.get(id)!);
  const names = venues.map((v) => v.name).join(' and ') || undefined;
  const changes = new Set(schedule?.map((p) => p.format)).size > 1;
  const lines = changes ? ['Online', names ?? 'On-site'] : [attendance(format, names)];
  const sites = [...new Map(venues.map((v) => [v.site.id, v.site])).values()];
  const places = sites.flatMap((s) =>
    s.address
      ? [
          {
            label: sites.length > 1 ? `${s.name}, ${s.address}` : s.address,
            map: `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(`${s.name}, ${s.address}`)}`,
          },
        ]
      : [],
  );
  return { lines: lines.filter((l) => l !== undefined), places };
}

export function programYear(program: Program): number {
  return firstDay(program).getUTCFullYear();
}

/**
 * Every program's `instructors` names a team file that exists, so a missing
 * reference fails with the program and field rather than a TypeError later.
 */
export async function assertProgramInstructors(programs: Program[]): Promise<void> {
  for (const p of programs) {
    for (const item of p.data.instructors ?? []) {
      if ('name' in item) continue;
      const member = await getEntry(item);
      if (!member) {
        throw new Error(
          `Program "${p.id}" lists the instructor "${item.id}", but src/content/team/${item.id}.md does not exist. ` +
            'Correct the file name, or add the person under src/content/team/ (see Team in docs/guides/people-and-places.md).',
        );
      }
    }
  }
}

/**
 * Every venue and testimonial id is unique. Astro's file loader keeps the
 * last entry with a repeated id and only warns, so this fails the build.
 */
export function assertUniqueIds(): void {
  const files: [string, string, string][] = [
    ['src/content/venues.yaml', 'venue', 'Venues'],
    ['src/content/testimonials.yaml', 'testimonial', 'Testimonials'],
  ];
  for (const [file, what, see] of files) {
    const error = duplicateId(file, readFileSync(file, 'utf8'), what, see);
    if (error) throw new Error(error);
  }
}

/** Team references become linked names; inline guests pass through. */
export async function resolveInstructors(program: Program): Promise<Instructor[]> {
  const list = program.data.instructors;
  if (!list) return [];
  return Promise.all(
    list.map(async (item) => {
      if ('name' in item) return item;
      const member = await getEntry(item);
      if (!member) {
        throw new Error(
          `Program "${program.id}" lists the instructor "${item.id}", but src/content/team/${item.id}.md does not exist. ` +
            'Correct the file name, or add the person under src/content/team/ (see Team in docs/guides/people-and-places.md).',
        );
      }
      return {
        name: displayName(member),
        role: member.data.role,
        highlights: member.data.highlights,
        href: teamHasPage(member) ? `/teachers-and-team/${member.id}/` : undefined,
      };
    }),
  );
}

/**
 * Every `page:` a program points to must exist, so a listing can never link to
 * a missing page. Called while the build generates program pages.
 */
const pageRoutes = new Set(
  Object.keys(import.meta.glob('/src/pages/**/*.astro'))
    // Astro builds no page from a file or folder whose name starts with "_".
    .filter((file) => !file.includes('/_'))
    .map((file) =>
      file
        .replace(/^\/src\/pages/, '')
        .replace(/(\/index)?\.astro$/, '/')
        .replace(/\/+$/, '/'),
    ),
);

export function assertBespokePages(programs: Program[]): void {
  for (const p of programs) {
    if (p.data.page && !pageRoutes.has(p.data.page)) {
      throw new Error(
        `Program "${p.id}" sets page: ${p.data.page}, but there is no page file for it in src/pages/. ` +
          `Create src/pages${p.data.page.replace(/\/$/, '')}.astro or remove the page field.`,
      );
    }
  }
}

/** Program images are 16:9 (see docs/guides/program-images.md). */
export function assertProgramImages(programs: Program[]): void {
  for (const p of programs) {
    const img = p.data.image;
    if (img && Math.abs(img.width / img.height - 16 / 9) > 0.02) {
      throw new Error(
        `Program "${p.id}" has an image of ${img.width} × ${img.height} px, which is not 16:9. ` +
          'Use a 16:9 image, for example 1920 × 1080 px (see docs/guides/program-images.md).',
      );
    }
  }
}

/**
 * Program text has no emoji (see docs/guides/writing.md): they
 * look different on every system, and Windows shows a flag as two letters.
 */
export function assertProgramText(programs: Program[]): void {
  for (const p of programs) {
    const found = [...new Set(`${JSON.stringify(p.data)}\n${p.body ?? ''}`.match(EMOJI) ?? [])];
    if (found.length) {
      throw new Error(
        `Program "${p.id}" has emoji (${found.join(' ')}). Remove them from its fields and text: ` +
          'the site uses none (see docs/guides/writing.md).',
      );
    }
  }
}

/** Today in Houston, held as UTC midnight like the schedule's days. */
const houstonToday = (now: Date) => new Date(`${now.toLocaleDateString('en-CA', { timeZone: 'America/Chicago' })}T00:00:00Z`);

/** Days after its last session that a program can still be listed as current. */
const ENDED_DAYS = 30;

/**
 * A program's status fits its dates. One that is not completed has sessions
 * within the last `ENDED_DAYS` days or later: one that ended earlier has
 * dates in the wrong year, or needs `status: completed`. A completed one has
 * none after today, so its schedule is the record of the sessions held (the
 * calendar shows them all). Local builds and the required `build` check
 * (`.github/workflows/merge-checks.yml`) check it; the builds for previews and
 * the live site (`site.yml`) set CHECK_PROGRAM_DATES=false, so they go out
 * whatever the date.
 */
export function assertProgramDates(programs: Program[], now = new Date()): void {
  if (process.env.CHECK_PROGRAM_DATES === 'false') return;
  const today = houstonToday(now);
  const when = new Intl.DateTimeFormat('en-US', { dateStyle: 'full', timeZone: 'UTC' });
  const problems = programs.flatMap((p) => {
    const last = p.data.schedule && lastDay(p.data.schedule);
    if (!last) return [];
    if (p.data.status === 'completed') {
      return last > today
        ? [
            `Program "${p.id}" is completed, but its schedule has sessions until ${when.format(last)}, after today. ` +
              'If it ended early, end its rule at its last session (UNTIL, or a smaller COUNT); if not, it is not completed yet (see Status in docs/guides/programs.md).',
          ]
        : [];
    }
    return (+today - +last) / 86_400_000 > ENDED_DAYS
      ? [
          `Program "${p.id}" is ${p.data.status}, but its last session was ${when.format(last)}, more than ${ENDED_DAYS} days ago. ` +
            'If it has ended, set its status to completed; if not, check the year of its dates (see Status in docs/guides/programs.md).',
        ]
      : [];
  });
  if (problems.length) throw new Error(problems.join('\n'));
}

/* ---------- Calendar ---------- */

/** A day a program meets, as the calendar shows it. */
export type Session = Meeting & {
  program: Program;
  /** Which part of the program's schedule it comes from. */
  part: number;
  /** Its schedule part's own words ("Book club", "Monthly"). */
  label?: string;
  /** How and where it meets: “Online”, its venue, or “<venue> or online”. */
  place?: string;
};

/** A part's sessions on days in a row, in order: one bar or list entry on the calendar. */
export type Run = Session[];

const ALL_STATUSES = ['open', 'ongoing', 'closed', 'upcoming', 'completed'] as const;

/** Months the calendar shows at least after the visitor's own (see Calendar in docs/guides/pages.md). */
export const CALENDAR_AHEAD = 3;
/** Months built beyond those, so a build stays right for that many months after it is made. */
const CALENDAR_SPARE = 2;

/**
 * The calendar, from this month in Houston: its months, each as its first
 * day, through the last day a schedule with an end meets, and at least
 * `CALENDAR_AHEAD + CALENDAR_SPARE` months after this one; that last day
 * (`ends`), from which visitors' browsers pick how far to show; and the runs
 * of sessions in those months, in order of first day and time. A completed
 * program's are the sessions it held (`assertProgramDates`). Programs with
 * only `date` have none.
 */
export async function getCalendar(): Promise<{ months: Date[]; ends?: Date; runs: Run[] }> {
  const today = houstonToday(new Date());
  const programs = await withStatus(ALL_STATUSES);
  const parts = programs.flatMap((program) => program.data.schedule ?? []);
  const ends = parts.reduce<Date | undefined>((last, part) => {
    const end = lastDay([part]);
    return end && (!last || end > last) ? end : last;
  }, undefined);
  const months = calendarMonths(new Date(Date.UTC(today.getUTCFullYear(), today.getUTCMonth(), 1)), CALENDAR_AHEAD + CALENDAR_SPARE, ends);
  const from = months[0]!;
  const last = months.at(-1)!;
  const to = new Date(Date.UTC(last.getUTCFullYear(), last.getUTCMonth() + 1, 0));
  const venues = await venueIndex();
  // Every part has its own format and venue (withAttendance in the schema).
  const sessions: Session[] = programs.flatMap((program) =>
    (program.data.schedule ?? []).flatMap((part, index) => {
      const place = attendance(part.format, part.venue && venues.get(part.venue.id)!.name);
      return meetings(part, from, to).map((m) => ({ ...m, program, part: index, label: part.label, place }));
    }),
  );
  sessions.sort(
    (a, b) => +a.day - +b.day || (a.starts ?? -1) - (b.starts ?? -1) || a.program.data.title.localeCompare(b.program.data.title),
  );
  const runs: Run[] = [];
  const latest = new Map<string, Run>();
  for (const s of sessions) {
    const key = `${s.program.id}/${s.part}`;
    const run = latest.get(key);
    if (run && +s.day - +run.at(-1)!.day === 86_400_000) run.push(s);
    else {
      runs.push([s]);
      latest.set(key, runs.at(-1)!);
    }
  }
  return { months, ends, runs };
}

/** Days after its last session that a completed program stays in the calendar feed. */
const FEED_KEEPS_DAYS = 365;

/**
 * The calendar feed (`calendarFeed`): one event for each schedule part of
 * every program that is not completed, and of a completed one until
 * `FEED_KEEPS_DAYS` after its last session. An event has the program's
 * title, with the part's label; where it meets, with the address; the
 * summary; and the program's page. Nothing in it changes by date, such as
 * the status, because subscribers' apps keep it until the site is next
 * built.
 */
export async function getCalendarFeed(origin: URL, now = new Date()): Promise<string> {
  const today = houstonToday(now);
  const programs = (await withStatus(ALL_STATUSES))
    .filter(
      ({ data: { schedule, status } }) =>
        schedule && (status !== 'completed' || (+today - +lastDay(schedule)!) / 86_400_000 <= FEED_KEEPS_DAYS),
    )
    .sort((a, b) => a.id.localeCompare(b.id));
  const venues = await venueIndex();
  const events: FeedEvent[] = programs.flatMap((program) =>
    program.data.schedule!.map((part, index) => {
      const url = new URL(programHref(program), origin).href;
      const venue = part.venue && venues.get(part.venue.id)!;
      const place = venue && [venue.name, venue.site.address].filter(Boolean).join(', ');
      return {
        uid: `${program.id}-${index + 1}@${origin.hostname}`,
        title: [program.data.title, part.label].filter(Boolean).join(' · '),
        part,
        location: attendance(part.format, place),
        description: [program.data.summary, url].filter(Boolean).join('\n\n'),
        url,
      };
    }),
  );
  return calendarFeed(site.name, events, now);
}

/* ---------- Gallery ---------- */

export type GalleryPhoto = {
  image: ImageMetadata;
  alt: string;
  /** The program the photo is from, named under the photo. */
  program?: { title: string; year: number; href: string };
};

/**
 * The home page's photos from past programs, in the order gallery.yaml lists
 * them. Fails the build for a photo that is not WebP or names a draft program
 * (see Gallery in docs/guides/photos-and-videos.md).
 */
export async function getGalleryPhotos(): Promise<GalleryPhoto[]> {
  const entry = await getEntry('gallery', 'photos');
  if (!entry) {
    throw new Error('src/content/gallery.yaml needs a photos list, which may be empty: photos: [] (see Gallery in docs/guides/photos-and-videos.md).');
  }
  return Promise.all(
    entry.data.map(async ({ image, alt, program: ref }) => {
      if (image.format !== 'webp') {
        throw new Error(
          `The gallery photo "${alt}" is a ${image.format.toUpperCase()} file. ` +
            'Convert it to WebP with the command under Gallery in docs/guides/photos-and-videos.md.',
        );
      }
      if (!ref) return { image, alt };
      const program = await getEntry(ref);
      if (!program) {
        throw new Error(
          `The gallery photo "${alt}" names program "${ref.id}", which is not a program in src/content/programs/. ` +
            'Correct the photo’s program field, or remove it.',
        );
      }
      if (program.data.draft) {
        throw new Error(
          `The gallery photo "${alt}" names program "${program.id}", which is a draft and not on the site. ` +
            'Remove the photo’s program field or publish the program.',
        );
      }
      return { image, alt, program: { title: program.data.title, year: programYear(program), href: programHref(program) } };
    }),
  );
}

/* ---------- Team ---------- */

export async function getTeamGroup(group: TeamMember['data']['group']): Promise<TeamMember[]> {
  const list = await getCollection('team', (m) => m.data.listed && m.data.group === group);
  return list.sort((a, b) => a.data.order - b.data.order);
}

export function teamHasPage(member: TeamMember): boolean {
  return member.data.listed && Boolean(member.body?.trim());
}

export function displayName(member: TeamMember): string {
  return `${member.data.honorific} ${member.data.name}`;
}
