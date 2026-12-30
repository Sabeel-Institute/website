# Pages, settings, and design

For a change to the site itself: a page, a menu, a layout, a setting, a new
field. All of it is structural (see [pull-requests.md](pull-requests.md)): only
the admin merges it, in a pull request of its own.

## How the site is put together

```mermaid
flowchart LR
  subgraph content["src/content/ — data"]
    P["programs/&lt;slug&gt;/index.md"]
    T["team/&lt;slug&gt;.md"]
    Q["testimonials.yaml"]
    V["venues.yaml"]
    G["gallery.yaml"]
  end
  CFG["src/site.config.ts<br/>links, areas, nav"]
  PH["src/assets/photos/"]
  VI["src/assets/videos/"]
  LIB["src/lib/content.ts<br/>queries and helpers"]
  CMP["src/components/<br/>shared building blocks"]
  PG["src/pages/<br/>one file per route"]
  content --> LIB --> PG
  CFG --> PG
  CFG --> CMP
  PH --> CMP
  VI --> CMP
  CMP --> PG
```

| Path | Holds |
|---|---|
| `src/content/programs/` | One folder per program: `index.md` plus its flyer and program image |
| `src/content/team/` | One Markdown file per person |
| `src/content/testimonials.yaml` | Student quotes |
| `src/content/venues.yaml` | Places programs meet, with their addresses |
| `src/content/gallery.yaml` | Photos from past programs for the home page; the files are in `src/content/gallery/` |
| `src/content.config.ts` | Schemas: every field each content file may have, with comments |
| `src/site.config.ts` | Contact email, social and form links, program areas, navigation |
| `src/lib/content.ts` | Collection queries and shared helpers (use these; do not re-query ad hoc) |
| `src/lib/video.ts` | Reads a video's length while the site builds (for `Video`) |
| `src/lib/feed.ts` | Writes the calendar feed, `/calendar.ics` (see Calendar) |
| `src/pages/` | Routes. `[slug].astro` files render one page per content entry |
| `src/components/` | Shared layout pieces (catalogue below) |
| `src/layouts/BaseLayout.astro` | `<head>`, header, footer, interest-list dialog |
| `src/styles/global.css` | Design tokens and shared classes |
| `src/assets/` | Images processed at build time (`photos/`, `images/`, `decor/`), and videos (`videos/`) |
| `public/` | Files served as-is (favicons, the impact report’s PDF) |
| `firebase.json` | Hosting settings, and redirects for moved pages and the old WordPress site's addresses |
| `.github/workflows/` | Build and deploy (see docs/deployment.md) |
| `scripts/visual-diff/` | Screenshot comparison of each pull request with `main` (see docs/deployment.md) |
| `scripts/program-image.mjs`, `scripts/program-facts.mjs` | `npm run program-image` and `npm run facts` (see [programs.md](programs.md)) |
| `scripts/course-check/` | The course check: what it looks for, and what the AI is told (see After you open a pull request in [pull-requests.md](pull-requests.md)) |
| `test/` | Tests of the scripts and the schedule code, run by `npm test` and by every build on GitHub |

## Pages and components

Routes: `/`, `/about/`, `/programs/`, `/programs/<slug>/`,
`/programs/womens-learning/`, `/programs/youth-children/`,
`/hikam-foundations/`, `/calendar/` and its feed `/calendar.ics`,
`/past-programs/`, `/impact-reports/2026/`, `/teachers-and-team/`, `/teachers-and-team/<slug>/`,
`/support/`, `/contact/`, `/financial-aid/`, the 404 page, and the unlisted
staff guide, `/course-guide-yild5ztlpf/` (see Staff guide).

| Component | Use for |
|---|---|
| `BaseLayout` | Every page. Props: `title`, `description`, `shareImage` |
| `Header`, `Footer` | The logo and menus on every page; the menus come from `mainNav` and `footerNav`. A header item with a `menu` opens a drop-down menu on wide screens, by hover or its arrow, and a list under it in the phone menu |
| `PageHero` | Page opening: `eyebrow`, `title`, optional lead text (default slot), `actions` slot, and optionally a photo slot or `media` slot beside the text, or an `aside` slot of further text beside a larger lead |
| `SectionHeading` | Section opening: `eyebrow`, `title`, gold divider; the default slot is aside text on the right, and the `link` slot one link at the right end |
| `CtaBand` | Closing band: `title`, optional `eyebrow` and text, and an `actions` slot |
| `FactsBar` | A program's facts, three to a row (`facts=[{ label, value, places, note }]`): a value can be several lines, `places` are map links, `note` a line ending in a link |
| `InfoCard` | A short card on a program page: its instructors, or formatted text (What to expect, Policies) |
| `ProgramCard` | A program's card: the same lines for every current program (see Cards in [programs.md](programs.md)); completed ones show year and summary |
| `CurrentPrograms` | Current programs grouped by format |
| `AreaCards` | The three program-area cards on Programs |
| `FlyerArchive` | Completed programs' flyers, one tab per year; the page also includes `Lightbox` |
| `AreaPage` | A whole program-area page: Women’s Learning |
| `AreaPrograms` | An area's programs that are not over: open and ongoing ones by format, then Coming soon and Registration closed |
| `EventCalendar` | The calendar of sessions, a month at a time (see Calendar) |
| `CalendarSubscribe` | Subscribe to the Calendar on the calendar page, and its dialog of ways to add the calendar feed to a calendar app (see Calendar) |
| `TeamCard` | A person |
| `Photo` | A photo slot (`slot=`) or a specific image (`image=`), with the pattern fallback (never for people; see Photos in [photos-and-videos.md](photos-and-videos.md)) |
| `Collage` | Three photo slots side by side, the same size, with captions |
| `Gallery` | The row of photos from past programs on the home page (see Gallery in [photos-and-videos.md](photos-and-videos.md)) |
| `Video` | A 16:9 or portrait video that downloads only when played: its cover, a play button, and its length, then the player with captions on (see Videos in [photos-and-videos.md](photos-and-videos.md)) |
| `MailingListForm`, `InterestDialog` | Newsletter and interest-list sign-up. Any link with `data-interest` opens the dialog; `data-interest="<area>"` opens it with only that area ticked |
| `ZeffyDialog` | A Zeffy form in a dialog: the donation form on Support, a program's registration form on its page, or a note that the form is a work in progress. A link with `data-zeffy="<id>"` opens the dialog with that `id` |
| `Lightbox` | Enlarging flyers: links with `data-lightbox="<group>"` |
| `SabeelDifference` | The three-column band on Home and About |
| `Divider`, `Icon` | Gold diamond divider; inline icons (add new ones to `Icon.astro` using Lucide paths) |

Queries and helpers in `src/lib/content.ts`: `getCurrentPrograms(area?)`,
`getUpcomingPrograms(area?)`, `getClosedPrograms(area?)`,
`getCompletedPrograms(area?)`, `getHomePrograms()` (see Home page in [programs.md](programs.md)),
`getCalendar()` and `getCalendarFeed()` (see Calendar), `programHref`,
`statusLabel` (a program's status as cards and pages show it), `STATUS_LABEL`,
`programSchedule` (the schedule as cards and pages word it),
`programLocation`, `firstDay`, `programYear`, `asLines`, `resolveInstructors`,
`getGalleryPhotos`, `getTeamGroup`, `displayName`, `teamHasPage`, `excerpt`.
`src/lib/schedule.ts` reads and words schedules, and lists the days a part
meets for the calendar; `src/lib/feed.ts` writes them as the calendar feed.

**A new page** is a file in `src/pages/` wrapped in `BaseLayout`, opening with
`PageHero`, with sections that open with `SectionHeading`, and ending with a
`CtaBand`. Add it to `mainNav` or `footerNav` in `src/site.config.ts` if it
belongs in a menu.

The header’s 2026 Impact Report link opens the magazine as a web page,
`src/pages/impact-reports/2026.astro`: its words, figures, and pictures are
the magazine’s, so change them only when the magazine changes. The page is
built from `Chapter` (a chapter’s artwork and title panel, then its content),
`Heading`, `Quote`, and `Figure` (a big number beside its words) in
`src/components/impact-report/`. The magazine’s pictures are in
`src/assets/impact-reports/`, and the PDF that Download PDF gives is in
`public/impact-reports/`.

**Moving or removing a page:** add a 301 redirect for the old path to
`redirects` in `firebase.json` so shared links keep working:

```json
{ "source": "/old-path{,/}", "destination": "/new-path/", "type": 301 }
```

`redirects` also sends each page address of the WordPress site that
oursabeel.com served before this one to its match here: its courses
(`/my-courses/…`) to their programs, people (`/aminamian/`) to their bio
pages, and its donation pages to Support. Firebase applies redirects before
serving pages, so a redirect's `source` must never be the address of a page
on this site, and a page that a redirect leads to keeps its address or gets
a redirect of its own. The build stops on a redirect that leads to no page,
or whose source is a page's address.

## Design rules

The design uses Cormorant Garamond for headings, Inter for body text, and DM
Sans for small labels; gold diamond dividers; ivory and sage sections; and
raspberry for headings, links, and buttons. The colours are the Sabeel brand
palette, defined as tokens in `src/styles/global.css`. The palette, the logo
files, and design guidance for every Sabeel surface live in
[Sabeel-Institute/brand](https://github.com/Sabeel-Institute/brand); this
site's colour tokens, logo, and favicons follow it.

- **Colour tokens only.** Use the Tailwind names defined in
  `src/styles/global.css`: backgrounds `bg-canvas`, `bg-surface`, `bg-inset`,
  `bg-sage-wash`, `bg-sage-mist`, `bg-raspberry`; text `text-ink`,
  `text-ink-soft`, `text-raspberry`, `text-gold-text`, `text-on-raspberry`;
  borders `border-border`, `border-gold`. No hex colours in pages or
  components.
- **Classes live in code.** Tailwind generates CSS only for class names it
  finds in `src/` outside `src/content/`. Write classes in components and
  pages, as whole names (not assembled from pieces), never in content files.
- **Contrast.** Body text is `text-ink` or `text-ink-soft`; on sage
  backgrounds use `text-ink`. Gold (`text-gold`) and taupe (`text-muted`) are
  decoration only; readable gold text is `text-gold-text`. Raspberry is for
  headings, links, buttons, and small bands, not large backgrounds. There is
  one light theme; do not add a dark mode.
- **Type.** Page titles `display-xl` / `display-lg`; section titles
  `display-md` (or `heading-sans` where the home page uses it); small labels
  `eyebrow`; long Markdown text in `prose-sabeel`.
- **Layout.** Wrap content in `container-page`. Sections use
  `py-14 md:py-16`. Cards use `rounded-card` with gold borders
  (`border border-gold/60`, often `border-t-4 border-t-gold`) on `bg-surface`.
  Lists of program cards use `card-grid`: up to three to a row, with a short
  last row centred.
- **Section backgrounds.** Sections sit on ivory, the page background, with no
  background class; where two ivory sections meet, the lower one has
  `border-t border-border`. Light sage (`bg-sage-mist`) marks an occasional
  highlight band: never a page's main content, and never next to another sage
  band. The stronger sage (`bg-sage-wash`) is only the closing `CtaBand`.
  `bg-surface` is for cards and panels, never a whole section.
- **Buttons and links.** `btn btn-primary` for the main action,
  `btn btn-outline` for a secondary one, `link-arrow` with an `arrow-right`
  icon for text links. External registration links open in a new tab with
  `rel="noopener"` and an `external` icon.
- **Images.** Use `Image` from `astro:assets` with `widths` and `sizes`, never
  a plain `<img>` for local images. Meaningful images have alt text;
  decorative ones use `alt=""`.
- **Accessibility.** One `h1` per page; headings in order; icon-only controls
  have a `label`. Buttons and other controls are at least 44 px tall, as
  `btn` and the existing icon buttons are; text links (menus, the footer,
  breadcrumbs, `link-arrow`, links in text) are the height of their text.
- **Phone first.** Check every change at about 390 px wide as well as desktop.

## Site settings (`src/site.config.ts`)

Contact and finance emails (`email`, and `financeEmail` for financial aid
questions and larger gifts), location, social links, financial-aid form, the
Zeffy donation campaign, tax ID, `mailingListAction`, Google Calendar's copy
of the calendar feed (`googleCalendar`, see Calendar), how many programs the
home page shows (`homeProgramCount`), program areas, and the header
(`mainNav`) and footer (`footerNav`) menus. A header item's `menu` lists the
links in its drop-down menu (a link with `icon` comes after a rule, with that
icon); Programs lists the program areas that have a page, then the calendar.
Change a value here, never by typing it into a page.

### Newsletter

`mailingListAction` is the `action` URL from the Mailchimp embedded form's
code (`https://<account>.<dc>.list-manage.com/subscribe/post?u=…&id=…&f_id=…`);
the rest of Mailchimp's embed code, its CSS and scripts, is not used. The
newsletter form (`MailingListForm`) keeps the site's own styling, submits to
that URL in the background, and shows Mailchimp's reply under the button. The
Mailchimp form must require only the email address, and reCAPTCHA must be off
for it: the site's form cannot show Mailchimp's reCAPTCHA. Choosing double
opt-in in the audience settings switches reCAPTCHA on, so switch it off again
after. While `mailingListAction` is `null`, and always for the interest-list
form, signing up opens a pre-filled email to the organisation.

### Donations

`zeffyCampaign`, at the top of the file, is the name at the end of the Zeffy
donation campaign's links (`https://www.zeffy.com/en-US/donation-form/<name>`).
The Support page's Support Sabeel and Donate online buttons open that
campaign's form in a dialog, where donors choose the amount and how often to
give. The suggested amounts, frequencies, and the form's colour are set in the
campaign editor on zeffy.com (the organisation's Zeffy account) and need no
change here; change `zeffyCampaign` only to switch to another campaign.
`taxId` and `financeEmail` appear on the Support page. Every gift is a general
gift: the Support page describes what gifts support, and the donation form
asks only for the amount and how often to give.

## Standard and bespoke pages

Every program gets a page in one of two ways:

- **Standard (default).** `src/pages/programs/[slug].astro` builds the page
  from the fields, in a fixed order:
  1. Status and area label, title, summary, `highlight`, Register and Ask a
     Question buttons, photo.
  2. The facts: Audience, Dates, Schedule, Location, Fee (omitted from a
     completed program's record; with the Financial aid link under it while
     people can join), and Registration deadline.
  3. “About this program”. A program with `outcomes` or a Markdown body
     shows “What students will learn” (or the body as “What to know”, or
     “About the program” for a completed program), then the Instructor, What
     to expect, and Policies cards, then the body as “Program details”, with
     the original flyer pinned beside them. A program with neither shows its
     flyer with the cards beside it.
  4. A closing band (“Ready to join?”; “Registration opens soon.”, or
     “Coming soon.” without registration; or “Interested in a future
     offering?”, by status).

  Sections with no data are left out. Change the template only when the
  change should apply to every program.
- **Bespoke.** A hand-designed page for a flagship program, like
  `/hikam-foundations/`. The program folder keeps the facts and adds
  `page: /hikam-foundations/`; the page file reads them with
  `getEntry('programs', '<folder>')` instead of retyping them. Listings,
  cards, the archive, and link previews all keep working, and the standard
  template skips it. If `page` names a file that does not exist, the build
  fails and says which file to create.

To make a standard program bespoke: create `src/pages/<name>.astro` from the
components and conventions below, then add `page: /<name>/` to the program.
To go back, delete the page file and the `page` field.

The Hikam Foundations page, `src/pages/hikam-foundations.astro`, is its
area's page and the bespoke page of its next intake (currently
`hikam-foundations-2027`), an `upcoming` program with `page:
/hikam-foundations/` that Programs lists under Coming soon. The page's
announcement of the intake takes its year from that program and shows only
while it is `upcoming`; a draft, open, or completed intake has no Coming soon
section.

## Add a new program field

Add it to the program schema in
`src/content.config.ts` as optional, with a one-line comment; render it in the
standard template (and in bespoke pages that need it); add a row to the Fields
table in [programs.md](programs.md); use it in at least one program. Existing programs must stay
valid without it.

## Calendar

The calendar, `/calendar/`, shows every session of each program that has a
`schedule`: open, ongoing, closed, and coming-soon programs alike, and a
completed program's sessions, dimmed. It shows the visitor's month and at
least the next three (`CALENDAR_AHEAD` in `src/lib/content.ts`), and further
when a schedule with an end meets later: through the month of its last
session. A repeat with no end does not make it longer. Each session sits on
its day with its start time, coloured by area, and links to its program's
page. The areas' colours are raspberry for Women's Learning, sage for Youth &
Children, and gold for Hikam Foundations. A part that meets on days in a row,
such as a four-day camp or a weekend trip (`end`), is one bar across those
days. On a large screen, pointing at a session or focusing it shows its area,
status, days, time, place, and audience. On smaller screens, a small month,
with a dot for each area that meets on a day, leads to a list of the month's
sessions, where days in a row are one entry that says when they end. Visitors
can hide an area's sessions.

Three links lead to it: See the Calendar beside Explore Programs at the top
of the home page, a button whose small calendar page shows today's date; the
last item in the Programs menu; and the link beside Current programs on
Programs. The last two have a calendar icon.

Visitors subscribe to it with Subscribe to the Calendar at the top of its
page, the only control on the site that adds sessions to a calendar app. Its
dialog adds the calendar feed, `/calendar.ics`, to Apple Calendar, Google
Calendar, or Outlook from a link, or copies the link for any other app.
Google Calendar adds Google's own copy of the feed, `googleCalendar` in
`src/site.config.ts`, because its phone app adds no feed by its address; a
Sabeel Google account keeps that copy by staying subscribed to the feed. The
feed has every session of each program that is not completed, and of a
completed one until a year after its last session (`FEED_KEEPS_DAYS` in
`src/lib/content.ts`): its title and label, time, place with the address,
summary, and a link to its page; not its status, which changes by date.
Calendar apps fetch the feed again by themselves, Google about once a day, so
a change reaches subscribers within a day of its merge, and a repeat with no
end goes on in their calendars between builds.

It needs no edit of its own: a program appears, moves, or leaves as its
`schedule` and `status` change, and a skipped date (`skip`) is not shown. A
program with only `date` has no sessions to show. A part's `label` appears
with its time, and its place is how and where it meets, as its format and
venue say (see Format and place in [schedule.md](schedule.md)).

The site is built with at least six months, from the month it is built in
(Houston time), and each visitor's browser picks their own month and those
after it, and marks today. A build therefore stays right for two months;
after that, until the site is next built, visitors see fewer months ahead,
and once every month built has passed, the last of them, its days all past.

## Staff guide

The staff guide, `src/pages/course-guide-yild5ztlpf.astro`, shows staff
everything a program can show and what to ask an agent for, with annotated
screenshots of the site. It is on the site at
`https://oursabeel.com/course-guide-yild5ztlpf/` and unlisted: never link to
it from a page, a menu, or the footer. Staff have the link.

Update it in the same pull request whenever what a program can show changes:
a field, the program page, its card, the listings, how dates are worded, or
how people register. Change its wording where the change shows, and retake
every picture that shows something different (see the staff guide notes in
[maintaining-site.md](../maintaining-site.md) for how they are taken). Its pictures are in
`src/assets/course-guide/`; it shows each one by name with `shot('<name>')`.

It is a page of its own: no `BaseLayout` and no site stylesheet. Its styles
are in the page, built on the site's colour and font tokens, so keep its
look, its sections, and their order as they are; add to them in the same
style. It is structural, like every page, so only the admin merges a change
to it.
