# Flyers and program images

A program has up to two images. The site uses the program image as it is,
and shows the flyer whole, whatever its shape:

| Image | Size | Where the site shows it |
|---|---|---|
| Flyer (`flyer`) | Any shape, at least 1000 px on its shorter side. US Letter portrait (8.5 × 11 in, 2550 × 3300 px) prints best | Whole, lower on the program page, in Past Programs, and enlarged in the flyer viewer |
| Program image (`image`) | 16:9 landscape: 1920 × 1080 px, and at least 1200 px wide | On the program's card, at the top of its page, and in link previews, which trim it slightly to 1.91:1 |

The program image is a photograph or artwork, not a copy of the flyer: its
title, and at most a few short marketing lines or badges, such as when the
program starts or the last day to register, but not the flyer's details
(session times, fees, the address, a QR code, small print), which are on the
page. A date on it has to be changed with the schedule. Keep anything
important at least 5% in from each edge. The build stops if a
program image is not 16:9, and the course check if either image is not WebP
under its own name (`flyer.webp`, `image.webp`); the course check warns about
one smaller than the sizes above. Never stretch or crop a flyer: the site
shows it whole, whatever its shape. Until a program has its own, its image can be a
16:9 crop of its flyer's title area, as the current programs use. Designers'
guidance is the `sabeel-flyers` skill in
[Sabeel-Institute/brand](https://github.com/Sabeel-Institute/brand).

To make the program image from the flyer, find where the flyer's title area
starts and ends, in percent of the flyer's height from its top edge, and run
from the repository root:

```bash
npm run program-image -- <folder> <top> <bottom> [centre]
```

The title area is the logo, title, and subtitle. End above the first line
after them that gives a name, a date, a time, or a place (“Taught by…”,
“Sundays, 12:00…”), even when it is large. Every element in the title area,
or beside it at the same height, such as an age badge, goes in whole: start
above the highest one and end below the lowest, with a gap of about 2% of
the flyer's height on each side. A picture or panel that would be cut by the
bottom edge is a sign to end higher. The image takes
those rows of `flyer.webp`, as wide as 16:9 needs, centred at `centre`
percent of the flyer's width (50 when left out), and writes `image.webp`,
1920 × 1080 px. When the flyer is narrower than that, its edges are drawn out
and blurred on both sides, so a tall title area still fits whole. For
example, `npm run program-image -- folktales-and-faith 2.6 63` keeps that
flyer's age badge and subtitle, and `npm run program-image -- anchored-hearts
0 34.3 38` its logo and “Sister’s Circle”.

Then open `image.webp` and look at all four edges: no letter, logo, or badge
may touch or cross one, not even a sliver of it. If one does, move `top` up
or `bottom` down to take it in whole, and run the command again. Never take
the top of the flyer as it comes: a title's lower lines end up cut in half.

Both are stored as WebP (`flyer.webp`, `image.webp`). To convert a JPG or PNG,
run this from the repository root:

```bash
node -e "require('sharp')(process.argv[1]).webp({ quality: 90 }).toFile(process.argv[2])" flyer.png src/content/programs/<name>/flyer.webp
```
