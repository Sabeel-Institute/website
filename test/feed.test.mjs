// The calendar feed (src/lib/feed.ts): calendar apps read the same sessions
// from it as the calendar page lists with `meetings`.
import assert from 'node:assert/strict';
import { test } from 'node:test';
import ICAL from 'ical.js';
import { calendarFeed, fold } from '../src/lib/feed.ts';
import { meetings } from '../src/lib/schedule.ts';

const day = (iso) => new Date(`${iso}T00:00:00Z`);
const made = new Date('2027-01-01T12:00:00Z');

const parts = {
  weekly: { start: day('2027-01-12'), time: '6:00–7:30 PM', repeat: 'FREQ=WEEKLY;BYDAY=TU;COUNT=3' },
  until: { start: day('2027-01-12'), time: '12:00–1:30 PM', repeat: 'FREQ=WEEKLY;BYDAY=TU,TH;UNTIL=20270128', skip: [day('2027-01-19')] },
  endless: { start: day('2027-01-27'), time: '7:00 PM', repeat: 'FREQ=MONTHLY;BYDAY=-1WE' },
  // Central time moves to daylight time on March 14, 2027.
  daylight: { start: day('2027-03-09'), time: '6:00–7:00 PM', repeat: 'FREQ=WEEKLY;BYDAY=TU;COUNT=2' },
  midnight: { start: day('2027-03-20'), time: '11:45 PM–1:00 AM' },
  prayer: { start: day('2027-03-01'), label: 'After Isha', repeat: 'FREQ=DAILY;COUNT=5', skip: [day('2027-03-03')] },
  trip: { start: day('2027-07-10'), end: day('2027-07-12'), time: '4:00 PM–2:00 PM' },
  camp: { start: day('2027-07-20'), end: day('2027-07-23') },
};

const feed = calendarFeed(
  'Sabeel Institute',
  Object.entries(parts).map(([id, part]) => ({
    uid: `${id}@oursabeel.com`,
    title: `Program, ${id}; ${part.label ?? 'no label'}`,
    part,
    location: 'Masjid Istiqlal, 15303 Mc Kaskle Rd, Sugar Land, TX 77498 or online',
    description: 'Line one.\n\nhttps://oursabeel.com/programs/x/',
    url: 'https://oursabeel.com/programs/x/',
  })),
  made,
);
const calendar = new ICAL.Component(ICAL.parse(feed));
ICAL.TimezoneService.register(calendar.getFirstSubcomponent('vtimezone'));
const events = new Map(calendar.getAllSubcomponents('vevent').map((v) => [v.getFirstPropertyValue('uid'), new ICAL.Event(v)]));
const until = day('2028-12-31');

/** An event's occurrences up to `until`, skips left out: [YYYY-MM-DD, minutes after midnight, or undefined for a whole day]. */
function occurrences(event) {
  const out = [];
  const it = event.iterator();
  for (let t = it.next(); t && t.compare(ICAL.Time.fromDateString('2028-12-31')) <= 0; t = it.next()) {
    out.push([t.toString().slice(0, 10), t.isDate ? undefined : t.hour * 60 + t.minute]);
  }
  return out;
}

test('every session the calendar page lists is an occurrence in the feed, at its time', () => {
  for (const id of ['weekly', 'until', 'endless', 'daylight', 'midnight', 'prayer']) {
    const expected = meetings(parts[id], day('2027-01-01'), until).map((m) => [m.day.toISOString().slice(0, 10), m.starts]);
    assert.deepEqual(occurrences(events.get(`${id}@oursabeel.com`)), expected, id);
  }
});

test('a multi-day event is one event from its first day to its last', () => {
  const trip = events.get('trip@oursabeel.com');
  assert.equal(trip.startDate.toString(), '2027-07-10T16:00:00');
  assert.equal(trip.endDate.toString(), '2027-07-12T14:00:00');
  const camp = events.get('camp@oursabeel.com');
  assert.equal(camp.startDate.toString(), '2027-07-20');
  // A whole-day event's end is the day after its last.
  assert.equal(camp.endDate.toString(), '2027-07-24');
  assert.equal(meetings(parts.camp, day('2027-01-01'), until).length, 4);
});

test('times are Central, through the change to daylight time', () => {
  const it = events.get('daylight@oursabeel.com').iterator();
  const [before, after] = [it.next(), it.next()];
  assert.equal(before.toJSDate().toISOString(), '2027-03-10T00:00:00.000Z');
  assert.equal(after.toJSDate().toISOString(), '2027-03-16T23:00:00.000Z');
});

test('an event ends at its end time, after midnight on the next day, or not at all without one', () => {
  assert.equal(events.get('weekly@oursabeel.com').endDate.toString(), '2027-01-12T19:30:00');
  assert.equal(events.get('midnight@oursabeel.com').endDate.toString(), '2027-03-21T01:00:00');
  assert.equal(events.get('endless@oursabeel.com').component.hasProperty('dtend'), false);
});

test('a rule that ends on a date counts its days instead, skipped ones included, since its start has a time zone', () => {
  assert.doesNotMatch(feed, /UNTIL=/);
  assert.match(feed, /RRULE:FREQ=WEEKLY;BYDAY=TU,TH;COUNT=6\r\n/);
});

test('text keeps its commas, semicolons, and line breaks', () => {
  const e = events.get('prayer@oursabeel.com');
  assert.equal(e.summary, 'Program, prayer; After Isha');
  assert.equal(e.location, 'Masjid Istiqlal, 15303 Mc Kaskle Rd, Sugar Land, TX 77498 or online');
  assert.equal(e.description, 'Line one.\n\nhttps://oursabeel.com/programs/x/');
  assert.equal(calendar.getFirstPropertyValue('x-wr-calname'), 'Sabeel Institute');
});

test('lines are at most 75 bytes, end in CRLF, and are never cut inside a character', () => {
  assert.ok(feed.endsWith('END:VCALENDAR\r\n'));
  assert.doesNotMatch(feed.replaceAll('\r\n', ''), /[\r\n]/);
  const long = `DESCRIPTION:${'Sabeel’s “Qur’an” — '.repeat(12)}`;
  const folded = fold(long);
  for (const line of folded.split('\r\n')) {
    const bytes = new TextEncoder().encode(line);
    assert.ok(bytes.length <= 75, line);
    assert.doesNotThrow(() => new TextDecoder('utf-8', { fatal: true }).decode(bytes));
  }
  assert.equal(folded.replaceAll('\r\n ', ''), long);
});
