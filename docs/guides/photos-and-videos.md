# Photos and videos

## Photos (`src/assets/photos/<slot>.jpg`)

Pages have named photo slots. Drop a file named after the slot (`.jpg`,
`.png`, or `.webp`) to fill it; until then the slot shows a geometric panel.
Photos are cropped to fill their frame, so use landscape photos with the
subject near the centre, at least 1600 × 1200 px (4:3); `about-story` is 5:4,
at least 1500 × 1200 px.

| Page | Slots |
|---|---|
| About | `about-hero`; `about-story` (5:4) |
| Programs | `programs-women`, `programs-teens`, `programs-children` (collage, cropped to 3:4) |
| Women’s Learning, Youth & Children | `area-womens-learning`, `area-youth-children` |
| Youth & Children | `youth-summer-garden-1`, `youth-summer-garden-2`; `youth-camp-futuwwah` (cropped to 9:16 beside the video); `youth-young-children-1`, `youth-young-children-2` |
| Teachers & Team | `team-hero` |
| Support | `rukaiya` |

A new slot on a page gets a row here. Use only real, approved Sabeel photos.
Children's faces are blurred or turned away unless their families have agreed
to show them.

Link previews (WhatsApp, Instagram, email) of pages without an image of their
own show `src/assets/images/link-preview.webp`, a landscape photo at least
1200 × 630 px.

Team cards, the founder's section on Teachers & Team, and bio pages are text
only: do not add a photo slot, an initials badge, or any other stand-in picture
for a person.

## Gallery (`src/content/gallery.yaml`)

The home page ends with a row of photos from past programs, just above the
newsletter sign-up. People swipe through it on a phone or use its arrows on a
larger screen; it never moves by itself. It shows the photos in
`gallery.yaml` in the order listed, and is left out while the list is empty.
Keep it to a few photos, four to eight, and replace them as programs happen.

| Field | Meaning | Example |
|---|---|---|
| `image` | The photo, a WebP file in `src/content/gallery/` | `./gallery/nature-walk.webp` |
| `alt` | What the photo shows, for people who cannot see it | `Women walking together along a wooded trail` |
| `program` | Optional: the program the photo is from, by folder name. Its name and year go under the photo, linked to its page | `summer-garden-2025` |

Each photo keeps its own shape at one height, so portrait and landscape photos
both work. Use only photos the organisation approves for the website. Its
photo consent says that faces are blurred and that children’s names are never
shared without separate permission, so use photos with faces blurred or turned
away, unless the people shown (for children, their families) have agreed to
show them, and never name a child in `alt`.

To add a photo, convert it to WebP from the repository root. This also turns
it upright, scales it to at most 1600 px on its longest side, and removes the
camera’s details, including where the photo was taken:

```bash
node -e "require('sharp')(process.argv[1]).rotate().resize({ width: 1600, height: 1600, fit: 'inside', withoutEnlargement: true }).webp({ quality: 85 }).toFile(process.argv[2])" photo.jpg src/content/gallery/<name>.webp
```

Then add it to the list, where it should appear:

```yaml
photos:
  - image: ./gallery/<name>.webp
    alt: What the photo shows
    program: <program folder>
```

To replace a photo, add the new file, point its entry at it, rewrite `alt` and
`program`, and delete the old file. To remove one, delete its entry and its
file. The build stops, naming the photo, if it is not WebP or if its `program`
is not a program on the site.

## Videos (`src/assets/videos/`)

A video is three files in `src/assets/videos/` with the same name, shown on a
page with `<Video name="<name>" title="…" />`:

| File | What it is |
|---|---|
| `<name>.mp4` | The video, 16:9 or portrait (9:16), encoded as below |
| `<name>.vtt` | Its captions (WebVTT), timed to the speech |
| `<name>.webp` | Its cover, 1920 × 1080 px (1080 × 1920 portrait): the video's first frame |

The page shows the cover with a play button and the video's length, which the
build reads from the file, and downloads nothing of the video until someone
presses play. The player then starts with captions on; its captions control
turns them off. The player takes the cover's shape. `title` says what the
video is, for people who cannot see the cover. The play button sits in the
middle of the cover at 15% of its width; when the cover leaves room for it
elsewhere, pass `play={{ x, y, size }}`: the centre of that room in percent of
the cover's width and height, and the button's size in percent of its width.

Encode the video from the repository root. This makes it 1280 × 720 at 30
frames a second with mono sound, and removes the camera's details, including
where it was filmed. For a portrait video, use `scale=720:1280`. When the sound
is music, keep it in stereo: replace `-ac 1 -b:a 64k` with `-b:a 96k`.

```bash
ffmpeg -i original.mp4 -vf "fps=30,scale=1280:720:flags=lanczos,format=yuv420p" -c:v libx264 -preset veryslow -crf 30 -aq-mode 3 -profile:v high -g 120 -maxrate 2000k -bufsize 4000k -colorspace bt709 -color_primaries bt709 -color_trc bt709 -color_range tv -c:a aac -ac 1 -b:a 64k -map_metadata -1 -movflags +faststart src/assets/videos/<name>.mp4
```

`-movflags +faststart` puts the file's index at its start, so the video plays
before it has finished downloading; the build stops if it is missing. Make the
cover from the original's first frame:

```bash
ffmpeg -i original.mp4 -frames:v 1 cover.png
node -e "require('sharp')(process.argv[1]).resize({ width: 1920, height: 1920, fit: 'inside', withoutEnlargement: true }).webp({ quality: 90 }).toFile(process.argv[2])" cover.png src/assets/videos/<name>.webp
```

Captions give every spoken word, in cues of at most two lines of up to 42
characters, with Arabic words in their usual English spelling (`Qur’an`,
`nahw`, `i‘jaz`). A video whose sound is only music has one cue that names it,
such as `♪ Nasheed in Arabic ♪`. Use only videos the organisation approves for the website,
with permission from the people in them, and from the parents of children.
