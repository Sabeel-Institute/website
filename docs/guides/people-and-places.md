# People, places, and testimonials

## Team (`src/content/team/<name>.md`)

Front matter: `name`, `honorific` (`Ustadhah`, `Ust.`, `Sr.`, `Br.`, `Dr.`),
`group` (`founder`, `board`, `teachers`, `volunteers`), `order` (ascending
within the group; use steps of 10), optional `role`, `sub` (a second line
under the role), `highlights`, and `listed` (`false` hides the person).
Each person has a short bio and a long one, both as the organisation writes
them. The short bio is `highlights`: up to three short lines of studies and
degrees, never roles or jobs (`Sabeel Graduate`, `‘Alimiyyah`,
`BS Biochemistry`), shown under the name and `role` on their Teachers & Team
card and on their own page (the founder's section on Teachers & Team shows
her role, sub line, and bio link instead). The long bio is the Markdown
body, shown on the person's own page, `/teachers-and-team/<name>/`, which
every listed person with a body gets.
Refer to people in programs by file name under `instructors`; the build stops
on an instructor file name that does not exist.

- **Add a person:** create `src/content/team/<name>.md`, where `<name>` is
  their name in lowercase words joined by hyphens (`sameera-shah`). Give it an
  `order` between those of the people it should sit between, and start the
  bio with the plain name (see [writing.md](writing.md)).
- **Hide a person:** set `listed: false`. Their card and bio page go; programs
  that list them still show their name, without a link. If a redirect in
  `firebase.json` leads to their bio page, change its destination to
  `/teachers-and-team/`.
- **Rename a person:** correct `name`, rename the file, change every
  `instructors` entry that uses the old file name, fix the old spelling
  wherever else it appears in `src/`, and add a 301 redirect from
  `/teachers-and-team/<old>{,/}` to `/teachers-and-team/<new>/` (see Moving or removing a page in [pages.md](pages.md)).

## Venues (`src/content/venues.yaml`)

The places programs meet, and the rooms in them. A place has an `id`, a
`name`, and an optional `address`, as the organisation gives them; program
pages link the address to a map. A room has an `id`, a `name`, and `at`, the
`id` of the place it is in: pages name both (“Sabeel Classroom at Masjid
Istiqlal”) and link that place's address.

```yaml
- id: masjid-istiqlal
  name: Masjid Istiqlal
  address: 15303 Mc Kaskle Rd, Sugar Land, TX 77498
- id: sabeel-classroom
  name: Sabeel Classroom
  at: masjid-istiqlal
```

Programs name one by its `id` in `venue`, or in a part of their `schedule`.
Look for the place here first, under any spelling, and add it only if it is
new. The build stops on a venue that is not in this file, or on a repeated
id.

## Testimonials (`src/content/testimonials.yaml`)

`id` (unique; the build stops on a repeated id), `program` (the program the
quote is about, as the student or parent names it), and `quote` (their words,
exactly as given). No page shows testimonials at the moment.
