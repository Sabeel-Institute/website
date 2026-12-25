# When, how, and where a program meets

## Format and place

Two fields say how and where people attend, and the site words the rest:

- `format`: `Online`, `On-site`, or `Online & on-site` (people choose).
  Programs and the area pages group current programs under these three
  headings, and each card shows it.
- `venue`: where the on-site sessions meet, a place or room from
  `src/content/venues.yaml` by its id (`sabeel-classroom`). Add a new place
  there first (see Venues in [people-and-places.md](people-and-places.md)). An online program has none.

```yaml
format: Online & on-site
venue: sabeel-classroom
```

The page's Location then reads “Sabeel Classroom at Masjid Istiqlal or
online”, with the address linked to a map. Name the service an online class
uses, such as Zoom, in the program's text if people need to know it.

Write each on the program when it holds for every session. When it changes
from session to session, write it on the parts of the schedule instead: each
session is in one part, and every part has its `format`. A `venue` on the
program covers every on-site part; parts that meet in different places each
name their own.

```yaml
schedule:
  - start: 2027-01-12
    time: 12:30–1:30 PM
    repeat: FREQ=WEEKLY;BYDAY=TU;COUNT=3
    format: Online
  - start: 2027-01-14
    time: 12:30–1:30 PM
    repeat: FREQ=WEEKLY;BYDAY=TH;COUNT=3
    format: Online & on-site
venue: sabeel-classroom
```

Cards and pages then end each part's line with it: “Tuesdays · 12:30–1:30 PM
CT · Online”, “Thursdays · 12:30–1:30 PM CT · Online & on-site”. The program
is listed under Online & on-site. The first eight sessions both ways and the
last three online are two parts in the same way, one after the other.

Two groups that meet at the same hour, such as boys and girls in separate
rooms, are one part; the program's text says who goes where. The build stops
on parts that meet at the same time, a venue on an online session, an on-site
program people can join without one, and a format or venue written on every
part that belongs on the program.

When a flyer does not say which sessions are online and which are on-site,
ask; do not choose.

## Schedule

`schedule` says when a program meets, as a list of parts. Each part has a
first day, and as much of the rest as it needs:

| Field | Meaning | Example |
|---|---|---|
| `start` | First day, `YYYY-MM-DD` | `2026-09-14` |
| `time` | Central time as people read it; the site adds “CT”. Leave it out for an all-day event, or a time set by prayer (give it in `label`) | `12:00–1:30 PM`, `10:00 AM–1:00 PM`, `6:00 PM` |
| `repeat` | How it repeats, as a calendar rule (below) | `FREQ=WEEKLY;BYDAY=MO;COUNT=7` |
| `skip` | Dates the rule gives that do not take place | `[2026-11-26]` |
| `end` | Last day of one continuous multi-day event, such as a camping trip. With `time`, the start time is on the first day and the end time on the last | `2026-07-12` |
| `format` | How people attend this part, when it is not the same for every session; then every part has it (see Format and place) | `Online` |
| `venue` | This part's place, when parts meet in different places | `masjid-al-aqsa` |
| `label` | A name for this part, or a time set by prayer, in your own words | `Book club`, `Girls 14+`, `Half an hour after Maghrib` |

```yaml
schedule:
  - start: 2026-09-14
    time: 12:00–1:30 PM
    repeat: FREQ=WEEKLY;BYDAY=MO;COUNT=7
```

A part without `repeat` or `end` is one session on `start`. An evening event
that runs past midnight is written `11:45 PM–1:00 AM`. `repeat` is a rule in
the form calendar apps use (iCalendar RRULE):

| The program meets | `repeat` |
|---|---|
| 7 Mondays | `FREQ=WEEKLY;BYDAY=MO;COUNT=7` |
| Tuesdays and Thursdays until March 28 | `FREQ=WEEKLY;BYDAY=TU,TH;UNTIL=20240328` |
| Every other Sunday, 4 times | `FREQ=WEEKLY;INTERVAL=2;BYDAY=SU;COUNT=4` |
| Monday to Thursday, for two weeks | `FREQ=WEEKLY;BYDAY=MO,TU,WE,TH;COUNT=8` |
| 5 days in a row | `FREQ=DAILY;COUNT=5` |
| The last Wednesday of each month, with no end | `FREQ=MONTHLY;BYDAY=-1WE` |
| The third Friday of each month | `FREQ=MONTHLY;BYDAY=3FR` |

`start` is the first session, so it is a day the rule gives. `COUNT` is the
number of sessions and `UNTIL` the last day (`YYYYMMDD`); use one of them, or
neither for a gathering that continues. A weekly rule names its days in
`BYDAY`, as the flyer prints them, so the build can check that `start` is one
of them. A rule uses only `FREQ` (`DAILY`, `WEEKLY`, `MONTHLY`), `INTERVAL`,
`COUNT`, `UNTIL`, `BYDAY`, and `BYMONTHDAY`. The build stops on any other
part, a weekly rule without `BYDAY`, a `start` the rule does not give, a
`skip` that is not one of its dates or that is `start`, a date that is not
on the calendar, or a completed program whose rule has no end. To move one
session, skip it and add a part for the new day; to move the first, start
the rule at the second instead, with one less in `COUNT`.

Sessions that follow a pattern are one part with `repeat`, never a part per
date: the build stops on two or more one-session parts at the same time,
each a day, a week, or two weeks after the one before, and names the part to
write instead.

Dates are in the year the flyer or the organisation gives. When they give
none, a new program's dates are the next ones after today: run `date` for
today's date rather than assuming the year. Every date falls on the weekday
the flyer prints; a weekly rule's `BYDAY` makes the build check it.

Several parts describe a program in pieces: blocks of dates, different days
at different times, two places, or activities on the same nights (an
activity after midnight starts on the next day):

```yaml
schedule:
  - start: 2026-07-25
    time: 4:45–7:45 PM
    repeat: FREQ=DAILY;COUNT=4
    venue: maryam-islamic-center
  - start: 2026-07-29
    time: 4:45–7:45 PM
    repeat: FREQ=DAILY;COUNT=4
    venue: masjid-al-aqsa
```

When the dates are not known, as for a program announced for a year or an
old record, leave out `schedule` and give `date`: the first day, or a best
guess. Pages then show only its year. A program has `schedule` or `date`,
not both.

Cards and pages word the schedule themselves: “Sept 14 – Oct 26 · 7
sessions”, “Mondays · 12:00–1:30 PM CT”, “Every other Saturday”, “Last
Wednesday of each month”. Up to four sessions on separate days in one year
are listed by date: “Nov 1 & Nov 8”, “Nov 7, Nov 21, Dec 5 & Dec 19”. Weekly
parts that run side by side are lines without dates; parts one after the other
each give theirs.

`label` is the one text of your own in a schedule. People read it at the start
of the part's line; the site does nothing with it. It has two uses: a name
(“Book club”, “Girls 14+”, “First session”), and a time that has no clock
time (“After Isha”, “Between Maghrib and Isha”). Several parts with labels
are taken as activities or groups people may not all attend, so the site
gives no total of their sessions. The build stops on a label with a weekday, a date, a clock
time, online or on-site, or a place in `venues.yaml`: each has its own field.
The calendar shows each session on its day (see Calendar in [pages.md](pages.md)).

The calendar page, and the calendars people subscribe to, follow the schedule
and the status by themselves: never edit them for a program.
