# Adding and changing programs

Programs (courses, series, camps, gatherings) are the main subsystem. Every
program, current or past, is one folder in `src/content/programs/`. The folder
name is the program's ID and URL: `mommy-burnout/` → `/programs/mommy-burnout/`.
Names are lowercase words joined by hyphens; add the year for repeated
programs (`summer-garden-2026`). `womens-learning` and `youth-children` are
reserved for the area pages.

**First the job, then the checklist.** Read with this guide:

- [schedule.md](schedule.md), when the job sets or changes dates, days, times,
  online or on-site, or the place
- [program-images.md](program-images.md), when it brings a flyer or a picture
- [writing.md](writing.md), when it changes any text

## Add a program

1. Copy `src/content/programs/example-program/` to a new folder named for the
   program (see the naming rule at the top). It shows every field in
   use; it is a draft, so it is not on the site. Delete the comments at the
   top of the copy and its `draft: true` line.
2. In `index.md`, set `status` (`upcoming` until registration opens, then
   `open`) and every field that status needs (see Fields), copying names,
   dates, fees, and the Zeffy form or registration link (see Registration)
   exactly as the organisation gives them. Delete the fields the program
   does not have.
3. Add the flyer as `flyer.webp` and the program image as `image.webp`: the
   designers' image, or one made from the flyer with `npm run program-image`
   (see [program-images.md](program-images.md)). Then add the `image`, `imageAlt`, and `flyer` lines,
   with `imageAlt` saying what the image shows (`Title artwork: Race to
   Jannah, A BoxCar Adventure`).
4. Write the Markdown body, or delete it if there is nothing beyond the
   fields.
5. Go through the Program checklist.

## Change a program

Change only what was asked, in the program's `index.md`, and keep every other
field. “Say X, not Y” means X goes where Y was; the page itself never says “not
Y”. The fields are below; dates and places are in [schedule.md](schedule.md).
Then go through the Program checklist.

## The next session of a recurring gathering

A gathering on a fixed day, such as the last
Wednesday of each month, has one repeating part in `schedule` and needs no
edit each month. For one whose day is set each time (for example Anchored
Hearts), edit the same folder each cycle: the one part of `schedule`, the
next session with `label: Monthly`; `registration` (when the session has its
own form); instructors; and the “This month” text.
Replace `flyer.webp` with the new flyer under the same name, and make
`image.webp` again from it with `npm run program-image` (see [program-images.md](program-images.md))
whenever the flyer's title area changed, as a month's name in it does. The
folder always describes the next session; earlier sessions are not kept.

## Close registration early

When registration closes while the program is
still running, change only `status` to `closed`.

## End a program

After its last session, change `status` to
`completed` and keep every other field. A gathering that repeats with no end
also gets `UNTIL`, its last day, in its rule, and so does one that ended
before its schedule did.

## Keep a program off the site

Add `draft: true`; remove it to publish the
program. Everything else about it stays as it is. If a redirect in
`firebase.json` leads to its page, the build stops: while the program is
off the site, that redirect leads to its area page instead (a structural
change).

## Program checklist

Before opening a pull request that adds or changes a
program, check each of these. The build stops on the ones marked (build),
and its error says what to change.

1. Every fact (title, dates, times, fee, audience, place, instructors,
   registration) is copied from the flyer or the organisation's message. A
   fact you were not given is left out, and the pull request says so.
2. Their text is copied as they wrote it, compared with their message word by
   word after you write it: the same words, spelling,
   punctuation, symbols such as `•` and `+`, and capital letters, and every
   part of it (“Weekly Themes & Activities” stays “Weekly themes &
   activities”, never “Weekly themes”). The only changes are the Writing
   conventions' ([writing.md](writing.md)): curly quotes, no emoji, sentence-case
   headings, and dashes;
   and days, dates, and times come out of descriptions (item 6).
   A change you would suggest, such as “Story board” to “Storyboard”, goes in
   the pull request as a suggestion, not in the file. A field they did not
   write, such as `summary`, is made from their own sentences, and the pull
   request says so.
3. The dates are in the year the flyer gives, or, without one, the next ones
   after today (run `date`). Each falls on the weekday the flyer prints: a
   weekly rule names it in `BYDAY` (build).
4. Sessions on a pattern are one part with `repeat` (build), and the program
   has no `card` (build) unless it has only `date`.
5. `summary` is one sentence. Body headings are `##` and `###`, in sentence
   case, and each has text under it. `expect` does not repeat the body.
6. `summary`, `expect`, and the body give no weekday, date, or clock time:
   the page shows them from `schedule`, and a typed copy stays wrong when the
   schedule changes. Leave out the words that give them, and say so in the
   pull request. Text follows the Writing conventions: curly quotes and
   apostrophes, no emoji (build), dates without a leading zero (`Nov 7`).
7. `image.webp` has nothing touching its edges (see [program-images.md](program-images.md)).
8. `status` fits today: `completed` only after the last session, and a
   program that ended early has its rule end there; a program that ended
   more than 30 days ago is `completed` (build).
9. `npm run build` ends with `0 errors`. Then
   `npm run --silent facts -- <folder>` prints what the program's page
   says: compare it with the flyer line by line, and paste its output,
   unchanged, in a code block in the pull request's description, under
   “What the page says”.
10. `npm run --silent course-check -- <folder>` finds nothing marked “Fix
    before merging”. It measures the images and looks for typed dates; the
    comparison of the flyer with the page runs on the pull request.

## Status

```mermaid
stateDiagram-v2
  [*] --> upcoming: announced
  upcoming --> open: people can join
  [*] --> open
  open --> ongoing: series underway, still joinable
  open --> closed: registration closes, program continues
  ongoing --> closed
  open --> completed
  ongoing --> completed
  closed --> completed
  upcoming --> completed
  completed --> [*]
```

| `status` | Use when | Shown as | Listed on | Its page offers |
|---|---|---|---|---|
| `open` | People can join: registration is open, or none is needed | Registration open, or No registration needed | Home (see Home page), Programs, its area page, the calendar | Register buttons, unless no registration is needed (see Registration) |
| `ongoing` | A series has begun and people can still join | Ongoing series | Same places, after open programs | The same as `open` |
| `closed` | Registration has closed; the program is still running | Registration closed | “Registration closed” on Programs and its area page; Home when there is room (see Home page); the calendar | Join the Interest List |
| `upcoming` | Announced; registration is not open yet | Coming soon | “Coming soon” on Programs and its area page; Home only with `home: always`; the calendar | Join the Interest List |
| `completed` | The program has ended | Program completed | Past Programs; the calendar, dimmed, for its sessions this month, and the calendar feed for a year (see Calendar in [pages.md](pages.md)) | Join the Interest List; kept as a record |

Current programs (open and ongoing) are listed open before ongoing, latest
start date first. When registration closes before a program ends, change only
`status` to `closed`; when a program ends, after its last session, change
`status` to `completed` (and end a repeat that has no end; see End a program). Keep
every other field: the page stays up, its registration buttons go, and shared
links keep working.

The build of a pull request stops on a program that is not `completed` and
whose last session was more than 30 days ago, naming it: if it has ended, set
it to `completed`; if not, its dates are in the wrong year. It also stops on a
`completed` program whose schedule has a session after today: a program that
ended early has its rule end at its last session (`UNTIL`, or a smaller
`COUNT`), so its schedule says which sessions were held.

## Fields

Every program needs `status`, `title`, `area`, and `schedule` or `date`.
Until it is `completed` it also needs `summary`, and while it is `open` or
`ongoing`, `format`, which decides where it is listed, and, when any of it is
on-site, `venue`. Everything else is optional. The build stops on a field that is not in this table, naming it.

| Field | Meaning | Example |
|---|---|---|
| `status` | See Status | `open` |
| `title` | Name as on the flyer | `Mommy Burnout` |
| `subtitle` | Tagline under the title | `A Journey from Burnout to Barakah` |
| `summary` | One sentence: what students learn and why it matters; at the top of the page and in link previews | |
| `area` | See Areas | `womens-learning` |
| `schedule` | When it meets; see Schedule in [schedule.md](schedule.md) | |
| `date` | Only without a schedule: the first day or a best guess, `YYYY-MM-DD`; pages show its year | `2027-01-01` |
| `audience` | Who may attend | `Adult women`, `Boys 12–16 · Girls 13+` |
| `format` | How people attend, unless the parts of the schedule say it; see Format and place in [schedule.md](schedule.md) | `Online & on-site` |
| `venue` | Where it meets, a place or room in `venues.yaml`; see Format and place in [schedule.md](schedule.md) | `sabeel-classroom` |
| `fee` | Price as people should read it; one line per price | `$150`, `Free` |
| `financialAid` | `false` leaves out the Financial aid link under the fee, for a free program | `false` |
| `registration` | How people join (see Registration): `none`, or on the line under it, `zeffy:` a Zeffy form or `link:` another site's form | `zeffy: anchored-hearts-sisters-circle` |
| `deadline` | Registration deadline text | `Register by Wednesday, October 7` |
| `highlight` | A short line above the Register button: an early-bird price, limited seats, a new date. Shown until registration closes | `Register by October 20 and save $5.` |
| `card` | Only without a schedule: one or two lines a card, or a Programs list, shows in place of its year; see Cards | `2 years · Starts 2027` |
| `outcomes` | Three to five things students will learn (list) | |
| `instructors` | Team file names and/or inline guests `{ name, role, highlights }` | `sameera-shah` |
| `expect` | Teaching format, activities, participation, and anything to bring or know first; Markdown without headings (see below) | |
| `policies` | Attendance, refunds, recording, safeguarding; Markdown without headings (see below) | |
| `image`, `imageAlt` | The program image, 16:9 (see [program-images.md](program-images.md)); alt text required with it | `./image.webp` |
| `flyer` | Original flyer, any shape (see [program-images.md](program-images.md)) | `./flyer.webp` |
| `page` | Bespoke page path | `/hikam-foundations/` |
| `home` | `always` puts the program on the home page ahead of the others until it is completed; `never` keeps it off. Without it, the home page chooses (see Home page) | `always` |
| `homePriority` | Only with `home: always`: its place among those programs, a whole number from 0 to 100, highest first; 0 without it (see Home page) | `90` |
| `draft` | `true` keeps the program in the repository but off the site: no page, no listing | |

`audience`, `fee`, and `deadline` are one line, or a list of
lines shown one under another. Write a price that changes on a date with its
date, so it stays true after the date passes:

```yaml
fee:
  - $30 early bird, through Oct 20
  - $35 from Oct 21
highlight: Register by October 20 and save $5.
```

In YAML, a line that contains “: ” must be in quotes. Quote it; never change
their punctuation to avoid it.

The Markdown body after the front matter is “Program details”, or “What to
know” when the program has no `outcomes`. Use `##` and `###` headings (never
`#`), each with text under it: a list of session titles or names with nothing
more to say about each is a `-` list, not a run of headings. Use `-`
bullets, `1.` numbered lists, `**bold**`, `*italics*`, and site-relative
links that end in `/` (for example `/teachers-and-team/sameera-shah/`).

`expect` and `policies` take the same formatting except headings, which the
build refuses there: each is a card with its own title. Write them as a YAML
block, indented under the field, with a blank line between paragraphs and
before a list:

```yaml
expect: |
  Each session has three parts:

  - **Nourish** — a halaqah
  - **Connect** — a conversation with guests
```

Every other text field is plain: one line (`title`, `subtitle`, `summary`,
`highlight`), one line or a list of lines (`audience`, `fee`, `deadline`), one
or two lines (`card`), or a list of short points
(`outcomes`).

## Registration

`registration` says how people join a program. While the program is `open`
or `ongoing`, its page works by it:

```yaml
registration:
  zeffy: anchored-hearts-sisters-circle
```

- **A Zeffy form** (`zeffy`), for most programs, free or paid: people
  register, and pay if there is a fee, through a ticketing form in the
  organisation's Zeffy account, with a ticket for each price ($0 when the
  program is free); the form asks for their details. `zeffy` is the name
  after `/ticketing/` in the form's links: for
  `https://www.zeffy.com/embed/ticketing/anchored-hearts-sisters-circle?modal=true`
  it is `anchored-hearts-sisters-circle`. Register opens the form in a
  dialog. Ticket names and prices are set on zeffy.com; keep `fee` the same
  as them.
- **Another site's form** (`link`), for example a partner organisation's
  Google Form: its full address, starting with `https://`, copied exactly
  (`link: https://forms.gle/…`). Register opens it in a new tab. A Zeffy
  form is always `zeffy`, never `link`.
- **No registration** (`registration: none`), for a program anyone can come
  to. Cards and the page say “No registration needed” in place of
  “Registration open”, the page has no Register buttons, and Ask a Question
  is its main button.

Until the form exists, leave `registration` out: Register then opens a
dialog saying the registration form is a work in progress. Under the fee,
the page links to Financial Aid while people can join, unless the program
sets `financialAid: false`, as a free program does.

The form's name is all the site needs; do not add Zeffy's embed code (its
`zeffy-form-link` attribute and script) to a page.

A QR code on the flyer leads to the same form as Register, or to the
program's page on this site. The course check reads it and says when it
leads to another form.

## Cards

Every current program's card shows the same lines, in this order: audience;
the dates (“Sept 14 – Oct 26 · 7 sessions”, “Nov 1 & Nov 8”, “Saturday, Oct
24”); the days and time, one line per part of the schedule (“Mondays ·
12:00–1:30 PM CT”, ending with how or where it meets when parts differ); and
format. They come from `schedule`, so to change them,
change the schedule.

A program without a schedule (only `date`) shows its year: “Starts 2027”.
For such a program, `card` gives one or two lines of your own in its place,
on the card and in the Coming soon and Registration closed lists on Programs:

```yaml
card: 2 years · Starts 2027
```

The build stops on `card` in a program with a schedule.

How dates and times are worded is the site's, the same for every program.
When someone asks for one program's dates worded another way, keep its
schedule as it is, tell them what the card and page show (from `npm run
facts`), and say that changing the wording is a structural change for the
admin (see Routine and structural changes in [pull-requests.md](pull-requests.md)). Never change `src/lib/` or the
schema for one program.

## Home page

The home page shows up to three programs (`homeProgramCount` in
`src/site.config.ts`), in this order:

1. Programs with `home: always`, whatever their status, highest
   `homePriority` first: a whole number from 0 to 100, or 0 without one.
   Pinned programs with the same priority come open, ongoing, closed, then
   coming soon, each latest start date first.
2. The other open programs, then ongoing, then closed ones, each latest start
   date first.

```yaml
home: always
homePriority: 90
```

`home: never` keeps a program off the home page, and a coming-soon program is
there only with `home: always`; either way it stays on Programs and its area
page. A program leaves the home page when it is completed, so `home` can stay
on it. The build stops, naming them, if more programs have `home: always` than
the home page shows.

## Areas

Every program belongs to one area (`area:`). The labels, descriptions, and
page links live in `areas` in `src/site.config.ts`. An area whose `href` is
`null` has no page on the site, so it gets no card on Programs, no place in
the Programs menu, no links, and no interest-list option.

| `area` | Label | Page |
|---|---|---|
| `hikam-foundations` | Hikam Foundations | `/hikam-foundations/` |
| `womens-learning` | Women’s Learning | `/programs/womens-learning/` |
| `youth-children` | Youth & Children | `/programs/youth-children/` |
