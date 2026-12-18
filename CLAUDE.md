@AGENTS.md

## Maintainer notes

- The program schema (`src/content.config.ts`) types only what the site acts
  on: `status`, `area`, `format`, the schedule, `registration`,
  `financialAid`, `page`, `home`, `homePriority`, venues, and instructors;
  what people only read (`audience`, `fee`, `deadline`, `highlight`,
  `card`, a part's `label`) is free text, one line or a list. Its `superRefine`
  requires `schedule` or `date` (not both), `summary` until a program is
  completed, `format` (and `venue` for on-site sessions) while it is open or
  ongoing, and `home: always` with `homePriority`. The program object, a schedule part, an inline guest
  instructor, and the team, venue, testimonial, and gallery photo schemas
  are strict, so a field the schema lacks fails the build (named by
  `unknownField`) instead of being dropped. The `file()` loader keeps each
  entry's `id` in its data, so the venue and testimonial schemas declare it.
  `registration` is `none` or one of two strict objects, `{ zeffy }` and
  `{ link }` (each with `unknownField`, which catches a field indented under
  `registration` by mistake), so a program cannot set two; it alone decides
  what Register does, and `financialAid` (on unless `false`) whether the page
  links to Financial Aid.
  `link` must be `https` and not on zeffy.com, whose forms open in the
  dialog through `zeffy`; the error names which, from the issue's `note`.
  `statusLabel` shows an open program with `registration: none` as “No
  registration needed”. Folder names are validated in `generateId`, and
  `womens-learning` / `youth-children` are reserved for the area pages.
  `card` is refused with a `schedule`: the wording comes from the schedule,
  and free text over it can contradict it unnoticed, a wrong year included.
- Plain text fields people read go through the schema's `text`, which
  curls straight quotes (`curlQuotes`, `src/lib/text.ts`): a quote after a
  space, an opening bracket or quote, or a dash opens, and any other closes
  or is an apostrophe. It is a safety net for content written with straight
  quotes; AGENTS.md asks for curly ones and does not mention it. Markdown
  (the body, `expect`, `policies`) is curled by Astro's processor.
- Staff edit programs through AI agents that follow errors more reliably
  than prose, so the build checks the program conventions it can, each with an
  error that names the fix. `regularSessions` (`src/lib/schedule.ts`, from the
  program `superRefine`) finds one-session parts with the same time, label,
  format, and venue a day, a week, or two weeks apart and names the `repeat` to write;
  wider gaps are left alone (two dates five weeks apart are the second Sunday
  of two months). `ruleProblem` refuses a weekly rule without `BYDAY`, since
  without one ical.js repeats on `start`'s weekday and a wrong year passes.
  `assertProgramText` (`src/lib/content.ts`) refuses emoji (`EMOJI`: flags,
  emoji-presentation characters, and symbols with U+FE0F) in a program's data
  and body. `assertProgramDates` refuses a program that is not completed and
  whose `lastDay` is more than `ENDED_DAYS` (30) days before today in Houston;
  it runs unless `CHECK_PROGRAM_DATES` is `false`, which `site.yml` sets for
  the build that deploys `main` and for the visual comparison's build of
  `main`, so the date never stops a deploy. Flyers have no orientation check:
  the archive has square and landscape ones.
- `src/content/programs/example-program/` is the program agents copy
  (`draft: true`): the schema checks it on every build, so it always shows
  fields that work, while a current program may carry one-off choices.
- `scripts/program-image.mjs` (`npm run program-image`) crops a flyer's rows
  to 16:9; when the flyer is narrower than 16:9 needs, the band's edge
  columns are stretched outward (`extend` with `copy`), blurred while
  shrunk, and the band is composited over them. Each sharp step is its own
  pipeline: one pipeline resizes once and applies `extend` after `resize`
  whatever the call order. `scripts/program-facts.mjs` (`npm run facts`)
  reads the facts back from `dist/` by `FactsBar`'s `<dl>`, the eyebrow before
  the `<h1>`, and the first Register link; a markup change there needs a
  matching change in it.
- `assertBespokePages` (`src/lib/content.ts`) runs while program pages are
  generated and fails the build when a `page:` value has no matching file in
  `src/pages/`. Its route list skips files and folders starting with `_`, as
  Astro does, so a published program cannot point at an unbuilt page.
- `src/lib/schedule.ts` checks schedule parts (`checkPart`, from the
  schema's part `superRefine`) and words them (`describeSchedule`, through
  `programSchedule` in `src/lib/content.ts`), so dates, days, times, and
  counts on cards, pages, and the Programs rows come from one source. It
  expands rules with ical.js. Days are UTC midnight, as `z.coerce.date()`
  reads `YYYY-MM-DD`, and times stay Central wall-clock minutes, so wording
  needs no time-zone arithmetic. ical.js silently drops rule parts it does
  not know (`BYDAYS=MO` becomes plain weekly), hence the `RULE_PARTS` list;
  and it skips a DTSTART the rule does not give, which is how a `start` off
  the rule is caught (first occurrence ≠ `start`). It also reads `COUNT=0`
  as endless and lets a malformed `BYDAY` through until the rule is
  iterated, so `ruleProblem` checks whole numbers and `checkPart` catches
  iteration errors. Dates go through the schema's `day`, which takes only
  `YYYY-MM-DD` and holds UTC midnight; `z.coerce.date()` would read
  `2026-9-14` as local midnight. YAML rolls an unquoted impossible date
  such as `2027-02-29` into the next real day before the schema sees it, and
  TOML rolls valid-shaped dates the same way (while a day 32 is a TOML parse
  error); each program's `generateId` therefore parses its front matter
  (`impossibleDate`: Astro's own front-matter pattern, js-yaml with
  timestamps kept as text for `---`, TOML date fields outside comments for
  `+++`; text fields are not scanned) and fails on a date field that is not
  on the calendar. Malformed front matter (`---` YAML or `+++` TOML) is
  caught before the loader runs (`checkProgramYaml` in
  `src/content.config.ts`), naming the file and line (with leading blank
  lines counted), with the YAML quoting/indentation rule or the TOML check
  hint. `day` normalizes `Date` subclasses (TOML dates) to plain UTC-midnight
  `Date`s. An endless rule is
  followed `COMPARE_DAYS` past its start and skips when checked, so a `start`
  off it is named as such; `ruleDays` follows endless rules to that window,
  not just 500 occurrences. A time may end before it starts, or at the
  minute it starts, only past midnight (PM to AM) or on a multi-day event.
  The count (“7 sessions”) is given for one part, or for unlabelled parts:
  labelled ones are tracks or activities, blocks of dates one after another
  at different places may be one camp run twice, and a session that starts
  before `NIGHT_ENDS` (6:00 AM) shares the night before with the evening's
  parts. A multi-day event counts as days only beside other days, never as
  sessions, and overlapping spans share days. Finite rules word their days
  from the dates that actually meet (COUNT/UNTIL/skips included), but only
  when no occurrence the wording claims is skipped (a dropped day inside a
  longer range omits the pattern wording instead of claiming it); monthly
  day numbers above 28 are not called “of each month”. Open-ended rules use
  their rule parts. Weekly parts that run side by side (`sideBySide`) are
  counted whatever their places, and their lines leave out their dates, only
  when every claimed weekday occurrence in the program's range is present;
  parts every other week that take turns or start in different weeks keep
  their dates. Parts with the same start are ordered by a stable key so
  equivalent schedules word alike. Overlap checks test finite rules against
  the other rule's dates, and compare endless rules by calendar progressions
  (CRT for daily/weekly; calendar and month cycles for monthly) rather than a
  400-day sample. Up to `LIST_SESSIONS`
  (4) sessions in one year, not all on consecutive days, are listed by date
  (“Nov 1 & Nov 8”), without a count, whatever their labels or places,
  because “Nov 1–8 · 2 sessions” reads as every day between. `programLocation`
  words the program's format and venues, and gives map links for every
  building they are in: Google Maps search URLs built from its name and
  address, not a room's name, which Maps does not know.
- How and where people attend is written once: on the program, or on the
  schedule's parts when it changes. `attendanceProblems`
  (`src/lib/attendance.ts`) refuses both at once, and a value every part
  repeats; `withAttendance`, the schema's transform, then gives every part
  its `format` and `venue` and the program the `format` that covers them, so
  code reads `format` and `venue` from either without asking where they were
  written. A list in `venue` is only for a completed program whose record does
  not say which sessions met where. `overlappingParts` (`src/lib/schedule.ts`)
  compares parts that have a clock time, an endless one up to `COMPARE_DAYS`
  past the latest start. `NOT_A_LABEL` holds the patterns a label is refused
  for; places are checked in `assertProgramPlaces` (`src/lib/content.ts`),
  because the schema cannot read `venues.yaml`.
- `expect` and `policies` are Markdown, rendered by `renderCardText`
  (`src/lib/content.ts`) with Astro's own processor (`satteri()` from
  `@astrojs/markdown-satteri`, a direct dependency at the version Astro
  uses), so they format like the body. A heading in either fails the build
  there, from the rendered HTML, which catches every heading syntax.
- The staff guide, `src/pages/course-guide-yild5ztlpf.astro`, is unlisted:
  the sitemap's `filter` in `astro.config.mjs` leaves it out, it sets
  `noindex, nofollow`, and nothing links to it. The repository is public,
  so its address is unlisted, not secret. It stands alone, without
  `BaseLayout` or `global.css`: Tailwind's preflight would take away the
  paragraph spacing, list markers, and link underlines its own CSS relies
  on. `@source not` in `global.css` keeps Tailwind from reading its words,
  so editing it leaves the site's stylesheet, and every other page's HTML,
  unchanged. Its colours and fonts are the site's tokens, read from the
  `@theme` block of `global.css` (`?raw`) while it builds, under short local
  names; the build fails naming a token that `@theme` no longer defines. It
  loads the fonts with the same Fontsource packages. Its pictures in
  `src/assets/course-guide/` are WebP screenshots of the built site, taken
  with Playwright at twice the pixel density, with the numbered markers
  drawn into the page before each capture; desktop captures are taken at
  1440 px wide and scaled to 1600 px. States no program is in (Coming soon,
  No registration needed, no form yet) come from a scratch copy with sample
  settings, and the guide says so.
- `draft: true` programs are left out by `withStatus`, which every listing
  query uses, and by `getStaticPaths` in `programs/[slug].astro`, so they get
  no page and no listing. Drafts skip the bespoke-page and image checks.
- `assertProgramImages` (`src/lib/content.ts`) runs in the same place and
  fails the build when a program's `image` is not 16:9 (within 0.02). It
  cannot be a schema rule: `image()` does not know an image's size when the
  schema is checked.
- `getHomePrograms` (`src/lib/content.ts`) fails the build, while the home
  page builds, when more programs have `home: always` than
  `site.homeProgramCount`: the schema checks one program at a time, so it
  cannot count them. Completed and draft programs are not counted, so a pin
  can stay on a program that has ended. It orders programs with `byStatus`,
  the order of current programs, which places closed and coming-soon ones
  after them, and pinned programs by `homePriority` before that.
- `src/assets/images/logo.png` is `sabeel-logo.png` from the brand
  repository (`skills/sabeel-brand/logo/`), scaled to 1600 px wide.
  `public/icon-*.png` are its `sabeel-icon.png` design: the calligraphy
  without the wordmark on an ivory tile, rounded for the 32 and 192 px icons
  and square for the 180 px Apple touch icon, which iOS rounds itself.
- `Photo.astro` resolves named slots from `src/assets/photos/` with
  `import.meta.glob`; a missing file renders the geometric fallback, so slots
  never break the build.
- `gallery.yaml` has one entry, `photos`, whose value is the whole list:
  Astro returns a collection's entries sorted by id, so one entry per photo
  would lose the order editors set. `getGalleryPhotos` (`src/lib/content.ts`)
  checks that each photo is WebP and names no draft program while the home
  page builds, because `image()` does not know a file's format when the
  schema is checked.
- `Gallery` never moves on its own: content that moves by itself needs a
  pause control (WCAG 2.2.2), and people choose when to see the next photo.
  Its arrows are disabled, and so hidden, at either end and while every photo
  fits.
- `Header`'s drop-down menus keep their state in the button's
  `aria-expanded`, which shows the menu through `peer-aria-expanded`. Hover
  opens a menu only for a mouse (`pointerType`), so a tap on a touch screen
  follows the item's link; the button opens it for keyboards and touch
  screens and keeps it open until it is pressed again, Escape, or a click or
  focus elsewhere. Escape also closes a menu that hover opened, as WCAG
  1.4.13 asks of content shown on hover.
- `Video` shows its cover as a link rather than a `<video>` with `poster` and
  `controls`: the browser's controls would cover the lower part of the cover
  and its middle, and Chrome shows the length as 0:00 until the file loads.
  The player waits in a `<template>` that a click clones, so the page requests
  neither the video nor its captions before then; the cover's `currentSrc`
  becomes the poster, and since the cover is the video's first frame, nothing
  changes on screen when it starts. The click also sets the caption track's
  mode to `showing`, because browsers weigh `default` against the viewer's own
  caption settings differently. The files are found with root-relative
  `import.meta.glob`, so `mp4Duration` (`src/lib/video.ts`) can open the MP4
  from `process.cwd()`; it reads the `mvhd` box with `node:fs` (hence
  `@types/node`) and fails the build when `mdat` comes before `moov`.
  The wrapper's `aspect-ratio` comes from the cover's size, so a portrait
  video needs no other setting.
- `ZeffyDialog` shows Zeffy's plain embed (`/embed/donation-form/<name>`,
  or `/embed/ticketing/<name>` for a program's `registration.zeffy`) in the
  site's own `<dialog>` and loads it on first open; without a form (an open
  program with no `registration` yet), the same dialog says so; `zeffyForm` in
  `src/site.config.ts` builds a form's page and embed links. Zeffy's pop-up
  script (`embed-form-script.min.js`) is not used: it loads the form in a
  hidden frame on every page view, and its pop-up has no dialog role or
  focus handling. The plain embed scrolls inside a fixed-height frame. Its
  `?modal=true` variant adds a close button on narrow screens, which this
  dialog provides itself. Zeffy takes no amount from a link, so donors
  choose it in its form.
- A past program's schedule follows its flyer, in the year its folder
  names. Where the printed weekday does not fall on the printed date in
  that year, the weekday and month stand and the day moves to the nearest
  one with that weekday in that month (the organisation's rule). A flyer
  with neither a year nor a weekday gives only `date`, so pages show the
  year; one with a start and no end gives its first session only, because a
  completed program's rules must end (`repeatsForever` in the schema's
  `superRefine`; an endless past program would recur forever in a
  calendar). Dates given as nights of Ramadan follow the calculated
  calendar (FCNA), which Sabeel's own flyers match (the 21st night was
  March 30 in 2024 and March 20 in 2025).
- `firebase.json` redirects other addresses for these pages (`/courses/`,
  `/our-team/`, `/seminary/`, `/donate/`, `/our-mission/`, and more), and
  every page address in the WordPress site's sitemap (`sitemap_index.xml`,
  78 addresses on 2026-10-10), so existing links keep working: courses to
  their programs (any other `/my-courses/` address to Programs), people to
  their bios, or to Teachers & Team when they are not listed, course
  categories to the area pages, donation pages to Support, testimonials to
  Hikam Foundations or the program they name, and WordPress's own archive
  pages to the home page, and a course whose program is a draft to its area
  page. Specific sources come before the catch-alls, because Firebase uses
  the first match. Firebase's local emulator (superstatic) reads
  `/my-courses/:rest*` as literal text when the destination does not use
  `:rest`; Firebase Hosting itself matches it (checked 2026-12-17).
- `scripts/site-checks.mjs` runs when the build ends (`astro:build:done`,
  in `astro.config.mjs`) and fails it on a redirect whose destination the
  site does not serve, a redirect whose source matches a built page's
  address (literal or wildcard: brace alternatives are expanded and Firebase
  globs are matched against the page routes, so `/testimonials{,/**}` hiding
  a `/testimonials/` page is caught; a source like `/index.html` names a
  file and may redirect), and a straight quote in a page's visible text,
  visible/accessible attributes (`alt`, `title`, `aria-label`,
  `placeholder`, input `value`), inline SVG text, or SVG accessible
  attributes outside `<code>`, `<pre>`, scripts, and templates. Text across
  inline tags is joined before checking; `option` and `button` values are
  not visible text. Redirect source globs follow Firebase/minimatch: a lone
  `*` path segment needs a non-slash character (`/dir/*` does not hide
  `/dir/`, `/dir/**` does). Content text is made curly by `curlQuotes` and
  Markdown by smartypants, so a straight quote there comes from a page or
  component. Drafts and unlisted people lose their pages, which is how a
  redirect breaks: the check makes that a build failure, not a 404.
- `assertUniqueIds`, `assertProgramInstructors`, and `assertProgramPlaces`
  (`src/lib/content.ts`, called from the program page's `getStaticPaths`)
  fail the build when `venues.yaml` or `testimonials.yaml` is malformed,
  has an entry without an id, or repeats an id (`duplicateId` in
  `src/lib/content-checks.ts`; Astro's file loader only logs and keeps the
  last), when an `instructors` reference names no team file, or when a venue
  is missing; `getGalleryPhotos` names a missing gallery program instead of
  dereferencing nothing. The Hikam page finds its intake by
  `page: /hikam-foundations/` among published `upcoming` programs, so a
  draft, open, completed, or renamed intake has no Coming soon section
  instead of crashing or showing stale copy; the Teachers & Team founder
  sections come from listed founders (with per-founder anchors for bio back
  links), the bio paragraph is Sameera Shah's only, and hidden/absent
  founders and lead names are omitted.
- `BaseLayout` asks `getImage` for the link-preview image at most 1200 px
  wide and never wider than the image, so `og:image:width` and `height`
  match the file served: `getImage` does not enlarge. The 404 page has no
  canonical address or `og:url` (`canonical={false}`): it is served at
  every missing address.
- Deploys, the Google identity pool, and every setting to change when the
  project, account, repository, branch, or domain moves are documented in
  `docs/deployment.md`. `preview.yml` runs from `main` via `workflow_run` and
  must never execute pull-request code.
- The visual comparison (`scripts/visual-diff/`, described in
  `docs/deployment.md`) skips pages whose HTML is identical in both builds
  and whose rendered resources did not change (`classifyPages` in
  `pages.mjs`). It maps each changed file to the pages whose rendered
  elements load it (relative URLs resolved from the HTML file's own
  directory, inline styles and `data-src`/srcset included, comments
  ignored), and changed styles/scripts to the pages that load those (CSS
  URLs resolved from the CSS file, not bare basename substrings); only the
  metadata files such as the favicon or link preview do not count. That
  relies on Astro naming what it generates under `_astro/` after a hash, so
  a changed asset changes the HTML that loads it; if `build.assets` or the
  asset naming changes, update `classifyPages`. Its
  `main` is the `site` artifact of the push that built it, which can be
  days older than the pull request's build: the job reuses the push run's
  build even while `deploy-live` is running or after it fails, and rebuilds
  `main` when that run was created in another year (the footer prints the
  build year). Anything else that makes the build depend on the date must
  also rebuild `main` in the job. Tailwind reads class names only from `src/`
  outside `src/content/` (top of `global.css`), so content, docs, and tooling
  edits leave the stylesheet, and with it every other page's HTML, unchanged.
- BackstopJS only takes the screenshots (its `reference` command, both
  builds in one run); pixelmatch compares them exactly (threshold 0,
  anti-aliasing counted), after padding both to the larger size. Exact
  comparison works because capture is repeatable: screenshots use the
  Chromium build that matches the Playwright version in
  `scripts/visual-diff/package-lock.json`, not the system Chrome, which lays
  some full-page screenshots out at the wrong width when its version is far
  from Playwright's. To check repeatability, compare a build with a copy of
  itself whose HTML files each have a comment appended: every page must come
  out the same.
- `engine/before.cjs` sets reduced motion, a fixed clock, and a seeded
  `Math.random` before each page loads. `run.mjs`'s local server rewrites
  lazy `<img loading="lazy">` tags to eager before parsing HTML, and the
  program page's sticky flyer figure uses `will-change-transform` so Chromium
  does not rasterize its fractional sticky layer one pixel differently
  between identical concurrent captures. `engine/ready.cjs` waits for the
  page's load event, for every visible image to be `complete` (`img.decode()`
  alone can reject before an image has loaded, for example when its request
  is replaced), and for fonts, each for at most 10 seconds; its budget uses
  `performance.now()` because `before.cjs` freezes `Date.now()`. Images in
  hidden tab panels are not loaded or decoded, and visible images are
  decoded one at a time: decoding every flyer on Past Programs at once with
  several captures in parallel can crash Chromium. If anything is still
  loading it logs the files and calls `window.stop()` (Playwright's
  screenshot otherwise waits for a font that never loads). It then finishes
  or cancels every Web Animation. A screenshot that still fails is replaced by BackstopJS with a
  small placeholder, which `run.mjs` detects by its width and reports as
  "could not capture"; a screenshot file a browser crash never wrote is
  reported the same way for that page, so the rest of the report is still
  written. `run.mjs` compares and publishes images a few at a time in
  parallel. Each step of the `visual-diff` job has its own time limit
  because a step that times out fails (covered by `continue-on-error`), while
  a job that times out is cancelled, which would stop the preview.
- Pages that differ or fail are captured a second time and the second
  result stands, when there are at most `RECHECK_MAX` (40) of them. On
  GitHub's four-core runners a capture occasionally shows an image not yet
  painted; the second capture clears it.
- The viewports and the 20-page cap are `VIEWPORTS` and `MAX_SHOWN` in
  `run.mjs`; the report's screen switch is generated from `VIEWPORTS`. Update
  the figures in `docs/deployment.md` and AGENTS.md when changing them.
- BackstopJS requires Puppeteer when it loads, although it drives Playwright
  here. `overrides` in `scripts/visual-diff/package.json` pins a Puppeteer
  release whose dependencies have no known vulnerabilities, and
  `allowScripts` (honoured by npm 11.18 and later) stops Puppeteer
  downloading its own Chrome.
- The ruleset requires `preview.yml`'s `preview` status (from GitHub
  Actions) as well as `build` and `change scope`, so a pull request cannot
  be merged before its preview is deployed. Staff agents often cannot start
  a browser, so the preview is often the only look anyone gets before a
  merge. Keep the status's context named `preview`, posted only after a
  successful deploy: if `deploy-preview` stops posting it, no routine pull
  request can be merged (the admin can still bypass).
- The course check (`scripts/course-check/`, described in
  `docs/deployment.md`) is a job in `preview.yml`, not a workflow of its own,
  because `find-pr` and the Actions event policy already cover that file. It
  runs `main`'s scripts with no packages installed, so nothing but Node and
  this repository's code runs beside the DeepSeek key; keep it that way.
  QR codes are therefore read in `site.yml`'s build job, which installs the
  packages and holds no key, by `scripts/flyer-codes.mjs` with `zxing-wasm`
  (ZXing compiled to WebAssembly, loaded from `node_modules`, not its CDN);
  `gather.mjs` keeps only short strings from that file, as it comes from
  pull-request code, and reads a file the pull request deletes or renames
  away (even to a path outside the program folder) as missing, not as
  `main`'s copy; a `copied` file leaves the original in place. Every
  registration QR code on a flyer must agree with Register, not just one of
  them. Zeffy links are never fetched (Zeffy refuses scripts). Google Forms
  are compared only by the `/forms/d/e/` id: the editor's `/forms/d/` id is
  a different one for the same form. `typedDates` does not read bare
  chapter-and-verse numbers as times, and a slash date is flagged only
  outside grade/fraction/measurement context. `readProgramPage` keeps inline
  links within a prose line for already-live quotes, but puts adjacent
  `<a>` controls on separate lines.
  The key goes to one step through `env`, `ai.mjs` never puts DeepSeek's own
  error text in its messages, and `plain` in `check.mjs` escapes Markdown,
  HTML, and `&` (so no entity is read), and puts a word joiner (U+2060) after
  `@`, `#`, `GH`, `://`, and `www`, in everything a page, a file name, or the
  AI says before it goes in the comment: GitHub links an issue reference
  even after a backslash. A finding is already live only when every line of
  the page that holds what it quotes is on the live page unchanged: the
  live page's whole text would hold "Women" inside "Women and girls". The
  AI's part ends `DEADLINE` (14 minutes) into the run, because a job that
  reaches its `timeout-minutes` is cancelled before the status is set.
- `flyer.md` makes the AI write down what the flyer, the facts, and the
  write-up each say about ten named facts before it judges them. Asking only
  for a list of differences found fewer of them from run to run. When
  changing it or `picture.md`, try it on every current program several times,
  and on copies of their pages with planted mistakes: on 2026-12-17 it found
  81 of 81, and nothing on the programs whose flyer and page agree.
- `deepseek-flash` is DeepSeek's name for its latest Flash model, not a
  fixed version (DeepSeek-V4.1-Flash-1214 when the prompts were tested, on
  2026-12-17). If the course check's findings change with no change to
  its files, a new model is the likely cause; DeepSeek's change log
  (api-docs.deepseek.com/updates) lists them.
- `text.md` (proofreading) is meant to let things through: it names three
  slips, lists what never to report, and says an empty answer is usual. On
  2026-12-17 it found every planted slip and reported nothing in three
  readings of each of the 89 program pages. `proofread` keeps only slips
  quoted exactly from the page, and `checkProgram` only those the live page
  does not have.
- `alreadyLive` in `check.mjs` compares what a finding quotes with the live
  page, so someone who edits one line of a program is not held up by an
  older disagreement. A new flyer is never treated as already live.
- `scripts/program-page.mjs` reads a program's built page for both
  `npm run facts` and the course check, by its markup: `h1`, the `eyebrow`
  above it, `FactsBar`'s `dl`, and `data-highlight` on the highlight, the one
  line of a page meant to carry a typed date. A change to those needs the
  same change there.
- `scope.yml`'s `change scope` status is what holds a structural pull
  request: the ruleset requires it from GitHub Actions, and only the admin
  can bypass it. The ruleset's code-owner review (0 required approvals)
  cannot do it alone: a structural pull request opened from the admin's
  account, which is the only code owner, was mergeable without review when
  tested on 2026-10-10, and the admin's account opens pull requests too.
  The workflow judges a pull request by its changed files' paths alone,
  from `main`, against CODEOWNERS on the base branch, as GitHub does: the
  last pattern that matches a file decides, and a file with no owner is
  routine. It reads only `*`, `/folder/`, and `/file` patterns, and fails on
  any other rather than misjudge. It reports through a commit status on the
  pull request's head commit, and its own job passes either way, so a
  structural pull request does not send its author a failed-run email. A
  pull request it has not judged has no status and cannot be merged until a
  push, or closing and reopening it, runs the workflow. The list under
  "Routine and structural changes" in AGENTS.md and the comment's
  description of routine content must match CODEOWNERS.
- `scope.yml` and `preview.yml`'s `delete-preview` run on
  `pull_request_target`, which GitHub blocks in public repositories without
  an Actions event policy of their own. The repository's policy (in the
  settings table in `docs/deployment.md`) allows it for those two files
  only, and lists `workflow_run` too, which `preview.yml` also runs on. A
  blocked run ends in `startup_failure` with no jobs and cannot be re-run;
  closing and reopening the pull request starts new runs. Because an
  applicable policy exists, GitHub's default block no longer covers other
  workflow files, so a new `pull_request_target` workflow needs the same
  review as these two. `site.yml` and `scope.yml` also listen for a pull
  request's `edited` action, guarded on `changes.base`, so retargeting a pull
  request to `main` runs the checks while a title or body edit does not;
  the no-op run uses its own concurrency group so it cannot cancel the
  running build. `find-pr` fails visibly when GitHub's pull request lookup
  errors instead of treating the empty answer as a closed pull request. The
  Firebase CLI is cached from main runs into preview and delete-preview; the
  Playwright browser cache is keyed by the visual-diff lockfile but is scoped
  to each pull request's merge ref, so it helps repeated runs of a pull
  request, not a new pull request. Every visual-diff step has a time limit
  and their sum fits inside the job's limit.
- `preview.yml`'s `delete-preview` job runs on `pull_request_target`, which
  GitHub runs from `main` with `ref` set to `refs/heads/main`, so the identity
  pool's condition accepts it. It checks out only `main`'s Firebase settings
  and must never check out or run pull-request code. `deploy-preview` sets its
  channel's `retainedReleaseCount` to 1 through the Hosting API, with the
  access token the auth step mints. `delete-preview` fails if Firebase cannot
  list channels or returns malformed JSON; only a clean list with no matching
  channel reports “No preview channel”.
- The required `build` context is a commit status posted by preview.yml's
  `build-status` job from the Site workflow_run's success or failure, not the
  Site build job's check run (renamed `Site build`); a title/body-only edit
  creates an all-skipped Site run whose conclusion is `skipped`, so it does
  not overwrite an earlier failed build status while `build-status` still
  runs from main with only `statuses: write`.
- `preview.yml` treats the `visual-diff` artifact as untrusted: it publishes
  only static files, drops the report if it is over 50 MB, and reads nothing
  from it except the five whole-number counts in `summary.json`, which must
  be the file's only JSON value. Adding a count means changing the key list
  in `preview.yml` in the same pull request.
- Every run of a pull request's report is published at the same preview
  address, and Firebase lets browsers keep files for an hour unless told
  otherwise. So `publish` in `run.mjs` names each report image after a hash of
  its content, and `firebase.json` serves `/_visual-diff/**` with
  `Cache-Control: no-cache`; without them, a reopened report can show an
  earlier run's image under another page's heading.
