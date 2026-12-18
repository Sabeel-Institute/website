/**
 * Content schemas. Every program, team member, testimonial, and venue is
 * validated against these at build time, so a missing or mistyped field fails
 * `npm run build` with a message naming the file and the field.
 *
 * How to add or change content: see AGENTS.md.
 */
import { defineCollection, reference } from 'astro:content';
import { glob, file } from 'astro/loaders';
import { z } from 'astro/zod';
import { FORMATS, checkPart, overlappingParts, regularSessions, repeatsForever, type Format, type SchedulePart } from './lib/schedule';
import { curlQuotes } from './lib/text';

/** The three program areas that organise Programs and the archive. */
export const PROGRAM_AREAS = ['hikam-foundations', 'womens-learning', 'youth-children'] as const;

const PROGRAM_STATUSES = ['open', 'ongoing', 'closed', 'upcoming', 'completed'] as const;

/** Route segments under /programs/ that belong to pages, not programs. */
const RESERVED_SLUGS = new Set(['womens-learning', 'youth-children']);
const slugPattern = /^[a-z0-9]+(?:-[a-z0-9]+)*$/;

/** One message for every way a homePriority can be wrong: not a number, a fraction, or out of range. */
const homePriorityError = 'homePriority is a whole number from 0 to 100';

/** Names a field the schema lacks, so a misspelt field fails the build instead of being dropped. */
const unknownField = (what: string) => ({
  error: (issue: { code?: string; keys?: string[] }) =>
    issue.code === 'unrecognized_keys'
      ? `${issue.keys?.join(', ')}: not a ${what} field (see AGENTS.md)` +
        (issue.keys?.includes('location') ? '. Where a program meets is its format and its venue, a place in src/content/venues.yaml' : '')
      : undefined,
});

/** Text people read, with straight quotes made curly (see CLAUDE.md). */
const text = z.string().min(1).transform(curlQuotes);

/**
 * Text people read: one line, or a list of lines. In YAML, a line that
 * contains ": " is read as a field unless it is in quotes, hence the hint.
 */
const lines = (field: string) =>
  z.union([text, z.array(text).min(1)], {
    error: `${field} is a line of text or a list of lines; put a line that contains ": " in quotes`,
  });

/**
 * A calendar day, written YYYY-MM-DD, held as UTC midnight: what YAML makes
 * of an unquoted one, so a date reads the same in every time zone.
 */
const DAY_FORM = 'a date is written YYYY-MM-DD, e.g. 2026-09-14';
const isDay = (v: string) => {
  const d = new Date(`${v}T00:00:00Z`);
  return /^\d{4}-\d{2}-\d{2}$/.test(v) && !Number.isNaN(+d) && d.toISOString().startsWith(v);
};
const day = z
  .union([z.date(), z.string().refine(isDay, DAY_FORM)], { error: DAY_FORM })
  .transform((v) => (typeof v === 'string' ? new Date(`${v}T00:00:00Z`) : v))
  .refine((d) => d.toISOString().endsWith('T00:00:00.000Z'), DAY_FORM);

type Venue = { id: string };
/** What a program says about how and where people attend. */
type Attendance = {
  status: (typeof PROGRAM_STATUSES)[number];
  format?: Format;
  venue?: Venue | Venue[];
  schedule?: SchedulePart[];
};

/**
 * Problems with how a program says how and where people attend: [field,
 * message]. Each fact is written once, on the program when it holds for every
 * session and on the parts when it changes.
 */
function attendanceProblems({ status, format, venue, schedule = [] }: Attendance): ['format' | 'venue' | 'schedule', string][] {
  const problems: ['format' | 'venue' | 'schedule', string][] = [];
  const see = '(see Format and place in AGENTS.md)';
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
  if (!venue && onSite.length > 1 && onSite.every((p) => p.venue) && new Set(onSite.map((p) => p.venue!.id)).size === 1) {
    problems.push(['schedule', `every on-site part meets at ${onSite[0]!.venue!.id}: write venue once, on the program, and take it off the parts ${see}`]);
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
function withAttendance<T extends Attendance>(d: T): T {
  const schedule = d.schedule?.map((p) => {
    const format = p.format ?? d.format;
    const venue = format === 'Online' || Array.isArray(d.venue) ? p.venue : (p.venue ?? d.venue);
    return { ...p, format, venue };
  });
  const formats = new Set(schedule?.map((p) => p.format));
  return { ...d, schedule, format: formats.size > 1 ? 'Online & on-site' : (d.format ?? [...formats][0]) };
}

const programs = defineCollection({
  loader: glob({
    pattern: '*/index.md',
    base: './src/content/programs',
    generateId: ({ entry }) => {
      const id = entry.split('/')[0]!;
      if (!slugPattern.test(id)) {
        throw new Error(`Program folder "${id}" must be lowercase words joined by hyphens, e.g. "mommy-burnout-2026".`);
      }
      if (RESERVED_SLUGS.has(id)) {
        throw new Error(`Program folder "${id}" is reserved for a program-area page; choose another name.`);
      }
      return id;
    },
  }),
  schema: ({ image }) => {
    /** A team member id (file name in src/content/team) or a guest written inline. */
    const instructor = z.union([
      reference('team'),
      z.strictObject({
        name: text,
        role: text.optional(),
        highlights: z.array(text).max(3).optional(),
      }, unknownField('guest instructor')),
    ], {
      error: 'an instructor is a team file name (sameera-shah), or a guest with name:, and optionally role: and highlights: (see Fields in AGENTS.md)',
    });

    /**
     * One part of a schedule: a first day, and optionally a time, a repeat
     * rule (iCalendar RRULE), dates to skip, or the last day of one
     * continuous multi-day event (see Schedule in AGENTS.md).
     */
    const part = z
      .strictObject({
        /** First day (YYYY-MM-DD). */
        start: day,
        /** Last day of one continuous multi-day event, such as a camping trip. */
        end: day.optional(),
        /** Central time as people read it: "12:00–1:30 PM", "10:00 AM–1:00 PM", "6:00 PM". */
        time: z.string().min(1).optional(),
        /** How it repeats: FREQ=WEEKLY;BYDAY=MO;COUNT=7. */
        repeat: z.string().min(1).optional(),
        /** Dates the rule gives that do not take place. */
        skip: z.array(day).min(1).optional(),
        /** How people attend this part, when parts differ; then every part says it, and the program does not. */
        format: z.enum(FORMATS).optional(),
        /** Where this part meets, when not at the program's venue. */
        venue: reference('venues').optional(),
        /** A name for this part ("Book club", "Girls 14+"), or a time set by prayer ("After Maghrib"). */
        label: text.optional(),
      }, unknownField('schedule part'))
      .superRefine((p, ctx) => {
        // Zod runs this even when a field failed; its dates are only usable once they parsed.
        if (![p.start, p.end ?? p.start, ...(p.skip ?? [])].every((d) => d instanceof Date)) return;
        for (const [field, message] of checkPart(p)) ctx.addIssue({ code: 'custom', path: [field], message });
      });

    return z
      .strictObject({
        status: z.enum(PROGRAM_STATUSES),
        title: text,
        /** Optional tagline under the title. */
        subtitle: text.optional(),
        /** One clear sentence: what students will learn and why it matters. Used in link previews. */
        summary: text.optional(),
        area: z.enum(PROGRAM_AREAS),
        /** When it meets: one part, or several (see Schedule in AGENTS.md). */
        schedule: z.array(part).min(1).optional(),
        /** Without a schedule: the first day, or a best guess (YYYY-MM-DD). Pages show its year. */
        date: day.optional(),
        /** Who may attend, e.g. "Adult women" or "Boys 12–16 · Girls 13+". */
        audience: lines('audience').optional(),
        /** How people attend, when every session is the same; otherwise each part of the schedule says it. */
        format: z.enum(FORMATS).optional(),
        /**
         * Where its on-site sessions meet: a place in src/content/venues.yaml.
         * A list only in a completed program whose record does not say which
         * sessions met where.
         */
        venue: z.union([reference('venues'), z.array(reference('venues')).min(2)]).optional(),
        /** Price as people should read it, e.g. "$150", or one line per price. */
        fee: lines('fee').optional(),
        /** false leaves out the Financial aid link under the fee, for a free program. */
        financialAid: z.boolean().default(true),
        /**
         * How people join: `{ zeffy: <name> }`, the Zeffy ticketing form named
         * after /ticketing/ in its links, which Register opens in a dialog;
         * `{ link: <https url> }`, another site's form, which it opens in a new
         * tab; or `none`, for a program anyone can come to. Left out,
         * Register says the form is a work in progress.
         */
        registration: z
          .union(
            [
              z.literal('none'),
              z.strictObject({
                zeffy: z.string().regex(slugPattern, 'zeffy is the name after /ticketing/ in the Zeffy form links, e.g. "anchored-hearts-sisters-circle"'),
              }, unknownField('registration')),
              z.strictObject({
                link: z.url({
                  protocol: /^https$/,
                  // A Zeffy form opens in the site's dialog, so it is `zeffy`, never `link`.
                  hostname: /^(?!(?:.+\.)?zeffy\.com$)/,
                  error: (issue) =>
                    'note' in issue && issue.note === 'Invalid hostname'
                      ? 'a Zeffy form is not a link: write zeffy: <the name after /ticketing/ in its links> (see Registration in AGENTS.md)'
                      : 'link is the form\'s full address, starting with https://',
                }),
              }, unknownField('registration')),
            ],
            {
              error:
                'registration is none, or has one line under it: zeffy: <the name after /ticketing/ in the Zeffy ' +
                'form links>, or link: <the address of another site\'s form> (see Registration in AGENTS.md)',
            },
          )
          .optional(),
        /** Registration deadline as people should read it. */
        deadline: lines('deadline').optional(),
        /** A short line in bold above the Register button: an early-bird price, limited seats, a new date. */
        highlight: text.optional(),
        /**
         * Only without a schedule: one or two lines a card, or a Programs list,
         * shows in place of its dates ("2 years · Starts 2027").
         */
        card: z.union([text, z.array(text).min(1).max(2)]).optional(),
        /** Three to five things students will learn. */
        outcomes: z.array(text).min(1).max(8).optional(),
        instructors: z.array(instructor).min(1).optional(),
        /** Teaching format, activities, homework, parent role, participation, and anything to bring or know first; Markdown without headings. */
        expect: z.string().min(1).optional(),
        /** Attendance, refunds, recording, accessibility, safeguarding; Markdown without headings. */
        policies: z.string().min(1).optional(),
        /**
         * The program image: a 16:9 photograph or artwork (1920 × 1080 px), shown
         * on its card, at the top of its page, and in link previews.
         */
        image: image().optional(),
        imageAlt: text.optional(),
        /** The original flyer, US Letter portrait (2550 × 3300 px), shown lower on the page. */
        flyer: image().optional(),
        /** always puts the program on the home page, ahead of the others, until it is completed; never keeps it off. */
        home: z.enum(['always', 'never']).optional(),
        /** With home: always, its place among those programs: highest first; without it, 0. */
        homePriority: z
          .number(homePriorityError)
          .int(homePriorityError)
          .min(0, homePriorityError)
          .max(100, homePriorityError)
          .optional(),
        /** true keeps the program in the repository but off the site: no page and no listing. */
        draft: z.boolean().optional(),
        /**
         * Bespoke page path (e.g. "/hikam-foundations/"). When set, listings link
         * there and the standard template does not render this program.
         */
        page: z
          .string()
          .regex(/^\/[a-z0-9-]+(?:\/[a-z0-9-]+)*\/$/, 'page must look like "/hikam-foundations/"')
          .optional(),
      }, unknownField('program'))
      .superRefine((d, ctx) => {
        const issue = (path: string, message: string) => ctx.addIssue({ code: 'custom', path: [path], message });
        if (d.image && !d.imageAlt) issue('imageAlt', 'imageAlt is required when image is set');
        if (!d.schedule && !d.date) issue('schedule', 'give the program a schedule, or a date when its schedule is not known (see Schedule in AGENTS.md)');
        if (d.schedule && d.date) issue('date', 'a program with a schedule takes its date from it: remove date');
        if (d.schedule && d.card) {
          issue('card', 'card is only for a program without a schedule: cards word a schedule\'s dates and times themselves (see Cards in AGENTS.md)');
        }
        // A part that failed its own checks may hold no date to compare.
        if (d.schedule?.every((p) => p.start instanceof Date)) {
          for (const message of regularSessions(d.schedule)) issue('schedule', message);
          // Only parts that pass their own checks can be expanded.
          if (d.schedule.every((p) => !checkPart(p).length)) {
            for (const message of overlappingParts(d.schedule)) issue('schedule', message);
          }
        }
        for (const [field, message] of attendanceProblems(d)) issue(field, message);
        if (d.status !== 'completed' && !d.summary) issue('summary', 'summary is required until the program is completed');
        if (d.homePriority !== undefined && d.home !== 'always') {
          issue('homePriority', 'homePriority orders the programs with home: always: add home: always, or remove homePriority');
        }
        if (d.status === 'completed' && d.schedule?.some(repeatsForever)) {
          issue('schedule', 'a completed program\'s schedule ends: give its repeat COUNT or UNTIL, or keep only the first session');
        }
      })
      .transform(withAttendance);
  },
});

const team = defineCollection({
  loader: glob({ pattern: '*.md', base: './src/content/team' }),
  schema: z.strictObject({
    name: text,
    honorific: z.enum(['Ustadhah', 'Ust.', 'Sr.', 'Br.', 'Dr.']),
    /** Section on the Teachers & Team page. */
    group: z.enum(['founder', 'board', 'teachers', 'volunteers']),
    /** Position within the group, ascending. */
    order: z.number().int(),
    /** e.g. "Program Director and Teacher". */
    role: text.optional(),
    /** Optional subtitle below the main role/title. */
    sub: text.optional(),
    /** The short bio under the name: studies and degrees, one short line each ("Sabeel Graduate", "‘Alimiyyah"). The body is the long bio. */
    highlights: z.array(text).max(3).optional(),
    /** false keeps the file but hides the person from the site. */
    listed: z.boolean().default(true),
  }, unknownField('team')),
});

const testimonials = defineCollection({
  loader: file('src/content/testimonials.yaml'),
  schema: z.strictObject({
    /** Unique; what tells the quotes apart. */
    id: z.string().min(1),
    program: text,
    quote: text,
  }, unknownField('testimonial')),
});

/** Places programs meet, and rooms in them; a program names one by its id in `venue`. */
const venues = defineCollection({
  loader: file('src/content/venues.yaml'),
  schema: z.strictObject({
    /** What programs write in `venue`, e.g. "masjid-istiqlal". */
    id: z.string().min(1),
    name: text,
    /** For a room: the id of the place it is in. Pages say "Sabeel Classroom at Masjid Istiqlal" and use that place's address. */
    at: reference('venues').optional(),
    /** Street address, linked to a map on program pages. Only as the organisation gives it. */
    address: z.string().min(1).optional(),
  }, unknownField('venue')).refine((v) => !(v.at && v.address), {
    path: ['address'],
    message: 'a room takes the address of the place it is in (at): remove address',
  }),
});

/**
 * Photos from past programs, shown in a row near the bottom of the home page.
 * The file's one entry, `photos`, is a list, so the row keeps its order:
 * entries of a collection come back sorted by id.
 */
const gallery = defineCollection({
  loader: file('src/content/gallery.yaml'),
  schema: ({ image }) =>
    z.array(
      z.strictObject({
        /** The photo: a WebP file in src/content/gallery/. */
        image: image(),
        /** What the photo shows, for people who cannot see it. */
        alt: text,
        /** The program the photo is from; its name and year, linked to its page, go under the photo. */
        program: reference('programs').optional(),
      }, unknownField('gallery photo')),
    ),
});

export const collections = { programs, team, testimonials, venues, gallery };
