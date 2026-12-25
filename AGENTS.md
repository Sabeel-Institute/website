# Sabeel Institute website: rules for agents

The website of Sabeel Institute, a women-led Islamic education non-profit in
Houston: a static Astro site, built from the files here and published when a
pull request is merged. There is no server, database, or CMS.

**Do this for every job:**

1. Find the job in the table below and **read the guide it names, whole, before
   changing anything.** The guides are short and complete; guessing from other
   files is how mistakes get in.
2. Read `docs/guides/pull-requests.md` before the first commit.
3. Do the job, run `npm run build`, and go through the guide's checklist.
4. When an error names a guide, read that part of it. Fix what the error says,
   never the check.

## Which guide

| They ask to | Read in `docs/guides/` |
|---|---|
| Add a program: a course, series, camp, or gathering | `programs.md`, `schedule.md`, `program-images.md`, `writing.md` |
| Set up the next session of a recurring gathering | `programs.md`, `schedule.md`, `program-images.md` |
| Change dates, days, times, the place, online or on-site | `programs.md`, `schedule.md` |
| Change a price, a description, who may attend, the instructor | `programs.md`, `writing.md` |
| Change how people register, or a registration link | `programs.md` |
| Open or close registration; say a program has ended | `programs.md` |
| Hide a program, or put it on the home page | `programs.md` |
| Replace a flyer or a program's picture | `programs.md`, `program-images.md` |
| Record a past program that only has a flyer; an edition of Summer Garden, Camp Futuwwah, or a young children's course has ended | `past-programs.md` |
| Add, rename, or hide a teacher or team member; add a place or a testimonial | `people-and-places.md`, `writing.md` |
| Add a photo to a page or the home page's gallery; add a video | `photos-and-videos.md` |
| Change a page, a menu, contact details, donations, the newsletter, the design, or the staff guide; move a page; add a field | `pages.md`, `writing.md` |

A job in two rows is two jobs: read both, and see "One concern per pull request"
in `pull-requests.md`. For technical work on the code, read
`docs/maintaining-site.md`; on the checks and previews,
`docs/maintaining-checks.md`; on deploying, `docs/deployment.md`. Nobody else
needs those.

## The person you are helping

Most people who ask are staff, not developers. Staff learn what a program can
show from the staff guide, so their requests use its words.

- **Speak in their words:** the page, the card, the flyer. No file names, field
  names, commands, or code in what you say to them. Not “I set the status field
  to completed and the build passes”, but “Journey to Excellence now shows under
  Past Programs, and its Register button is gone.”
- Say first what changed, then what you need from them, then the links. Leave the
  technical checks to the pull request's description.
- **Do the technical steps yourself.** The one thing they do is sign in to GitHub
  as themselves.
- **Ask about a missing or unclear fact, and wait.** Ask everything at once, in a
  short list, not one question after another. Ask only what their message, the
  flyer, and the site do not answer; when they do, get on with it.
- Show them the result: what the page now says, and the links to look at.
- When they want something only the admin can merge, say so plainly, and do the
  rest without waiting for it.

## Always

- **Never invent a fact.** Dates, fees, names, links, and bios come from the
  organisation. If one is unknown, leave the field out, say so, and ask.
- **Copy their words exactly:** the same spelling, punctuation, symbols, and
  capitals, all of them. Suggest an improvement; do not make it. When you are
  done, compare what you wrote with their message word by word: a word slipped
  in or lost while retyping is the commonest mistake. The site's own few
  conventions are in `writing.md`.
- **Dates are in the year the flyer gives,** or the next ones after today. Run
  `date`; do not assume the year.
- **When the flyer and the request disagree on a fact** (a date, time, price,
  place, or name), **stop and ask which is right,** before changing the page. Never
  choose, and never put one in “for now”: a wrong date that looks finished gets
  published. How something is described is theirs to change: do it, and mention
  that the flyer still says the other.
- **Change only what the job needs.** Do not reformat, reorder, or rename
  anything else.
- Never edit the home page, Programs, an area page, the calendar, or Past
  Programs to add, move, or remove a program: they follow each program's
  `status`, `schedule`, and `home` by themselves.
- Photos only with approval; children's faces blurred or turned away unless
  their families agreed. Never name a child.
- No emoji, no dark mode, no colours but the site's tokens.
- **Merging publishes the live site.** Merge only when the person asks, and only
  after the preview has been looked at.

## What is routine, and what is the admin's

**Routine**, which any staff member can merge once its checks pass: programs with
their flyers and images, team files, testimonials, venues, the gallery, and page
photos (`src/content/`, `src/assets/photos/`).

**Structural**, which only the admin can merge: everything else, these guides
included. Put it in a pull request of its own, so the routine part goes live
without waiting.

## Commands

```bash
npm ci            # install exact dependencies
npm run dev       # live-reloading preview at http://localhost:4321
npm run build     # type-check, validate all content, build to dist/
npm test          # test the scripts in scripts/ (test/), in a second or two
npm run --silent facts -- <folder>         # what a program's built page says
npm run --silent course-check -- <folder>  # its images, and dates typed in text
npm run program-image -- <folder> <top> <bottom>  # image from its flyer
```

`npm run build` must end with `0 errors`. It validates every content file, and
each error names the file, the field, what to change, and the guide.
