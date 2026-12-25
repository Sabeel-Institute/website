# Past programs

To end a program that is on the site now, see "End a program" in
[programs.md](programs.md). This guide is for a past program that was never on
the site, and for the series of past programs on Youth & Children.

## A past program that only has a flyer

(a past program that only has a flyer): a folder with
`status: completed`, `title`, `area`, `schedule` from the flyer (or `date`
when its dates are not known), optionally `subtitle`, `summary`,
`audience`, `format`, `venue`, `instructors`, and `flyer`. No
body. Its year is the one the organisation gives, as in its folder name.
When the flyer's weekday does not fall on its date in that year, keep the
weekday and the month, and use the nearest day of that month with that
weekday. A flyer that prints neither a year nor a weekday gets `date` only,
so its page shows only the year; one that gives a start but no end gets that
first session only, with `label: First session`. Nights of Ramadan follow
the calculated calendar (Fiqh Council of North America), as Sabeel's flyers
do: the 21st night of Ramadan 2025 was the evening of March 20.

## The series on Youth & Children

`AreaPage` builds Women’s Learning from its programs. The Youth & Children
page, `src/pages/programs/youth-children.astro`, shows its programs that are
not over the same way (`AreaPrograms`), below an introduction that links to
them and to its past programs. Under Explore past programs it keeps three
series on the page, so families see what Sabeel offers: Summer Garden, Camp
Futuwwah, and courses for young children. Each series in that file has its
programs by folder name, photo slots, a description for Summer Garden and
Camp Futuwwah, and a video for Camp Futuwwah. A description fits every
edition, so it leaves out what changes from year to year, such as how many
days the program runs. When a new edition ends, add its folder to its series;
the build stops if a folder is not a program on the site. That edits the page,
so it is a structural change (see Routine and structural changes in [pull-requests.md](pull-requests.md)).
