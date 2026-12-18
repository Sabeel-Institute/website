// Schedules: how parts are checked (src/lib/schedule.ts, src/lib/attendance.ts)
// and worded. The cases follow Schedule and Format and place in AGENTS.md.
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { attendanceProblems } from '../src/lib/attendance.ts';
import { checkPart, describeSchedule, frontmatterOf, impossibleDate, lastDay, overlappingParts, regularSessions } from '../src/lib/schedule.ts';

const day = (iso) => new Date(`${iso}T00:00:00Z`);
const part = (o = {}) => ({ start: day('2027-01-12'), time: '6:00–7:30 PM', repeat: 'FREQ=WEEKLY;BYDAY=TU;COUNT=3', ...o });
const tuesday = part();
const thursday = part({ start: day('2027-01-14'), repeat: 'FREQ=WEEKLY;BYDAY=TH;COUNT=3' });
const fields = (problems) => problems.map(([field]) => field);
const place = (id) => ({ id });
const names = { 'masjid-istiqlal': 'Masjid Istiqlal', 'masjid-al-aqsa': 'Masjid Al-Aqsa' };
const words = (parts) => describeSchedule(parts, (id) => names[id] ?? id);

test('a label names a part or a prayer time, nothing the schedule says elsewhere', () => {
  const names = ['Book club', 'Half an hour after Maghrib', '1/2 hour after Isha', 'Girls 14+', 'Monthly', 'Surah Maryam 1–40', 'Juniors 1', 'Marriage 2', 'Janazah 1', 'Decision 2', 'Grades 3/4', 'Ages 5/6', 'May the best team win'];
  for (const label of names) assert.deepEqual(checkPart(part({ label })), [], label);
  const facts = ['On Tuesdays', 'Tue group', 'Starts Jan 12', 'Opening night, Jan 10th', '14 November', '2026-11-14', 'Due 11/14/26', 'Sept. 3', 'Doors at 5:30', 'Book club (online)', 'Virtual', 'In person', 'At 7pm'];
  for (const label of facts) {
    assert.deepEqual(fields(checkPart(part({ label }))), ['label'], label);
  }
});

test('times are written as people read them, without the zone', () => {
  for (const time of ['6:00–7:30 PM', '10:00 AM–1:00 PM', '6:00 PM', '11:45 PM–1:00 AM']) assert.deepEqual(checkPart(part({ time })), [], time);
  for (const time of ['6:00 PM CT', '6–7 PM', 'evening']) assert.deepEqual(fields(checkPart(part({ time }))), ['time'], time);
});

test('a rule must give start, each skip but start, and an end that comes after it', () => {
  assert.deepEqual(fields(checkPart(part({ skip: [day('2027-01-12')] }))), ['skip']);
  // An endless rule whose start is off it names start, not an empty rule.
  assert.match(checkPart(part({ start: day('2027-03-25'), repeat: 'FREQ=MONTHLY;BYDAY=-1WE' }))[0][1], /^start \(Thursday, March 25, 2027\) is not a day/);
  assert.deepEqual(checkPart(part({ start: day('2027-03-31'), repeat: 'FREQ=MONTHLY;BYDAY=-1WE', skip: [day('2027-12-29')] })), []);
  assert.deepEqual(checkPart(part({ repeat: 'FREQ=DAILY', start: day('2027-01-12') })), []);
  assert.deepEqual(fields(checkPart(part({ start: day('2027-01-13') }))), ['start']);
  assert.deepEqual(fields(checkPart(part({ skip: [day('2027-01-13')] }))), ['skip']);
  assert.deepEqual(checkPart(part({ skip: [day('2027-01-19')] })), []);
  assert.deepEqual(fields(checkPart(part({ repeat: 'FREQ=WEEKLY;BYDAYS=TU' }))), ['repeat']);
  assert.deepEqual(fields(checkPart(part({ repeat: 'FREQ=WEEKLY;BYDAY=TU;COUNT=0' }))), ['repeat']);
  assert.deepEqual(fields(checkPart(part({ repeat: undefined, end: day('2027-01-11') }))), ['end']);
  assert.deepEqual(fields(checkPart(part({ end: day('2027-01-14') }))), ['end']);
  assert.deepEqual(checkPart(part({ repeat: undefined, time: '6:00 PM–11:00 AM', end: day('2027-01-14') })), []);
  assert.deepEqual(checkPart(part({ repeat: undefined, time: '9:00 AM–9:00 AM', end: day('2027-01-14') })), []);
  assert.deepEqual(fields(checkPart(part({ time: '9:00 AM–9:00 AM' }))), ['time']);
});

test('two parts that meet at the same time are one part', () => {
  assert.equal(overlappingParts([part({ label: 'Girls' }), part({ label: 'Boys', time: '7:00–8:00 PM' })]).length, 1);
  assert.deepEqual(overlappingParts([part({ label: 'Halaqah' }), part({ label: 'Games', time: '7:30–8:30 PM' })]), []);
  assert.deepEqual(
    overlappingParts([
      part({ time: '11:45 PM–1:00 AM', repeat: 'FREQ=DAILY;COUNT=3', label: 'Reflections' }),
      part({ start: day('2027-01-13'), time: '2:00 AM', repeat: 'FREQ=DAILY;COUNT=3', label: 'Nasheeds' }),
    ]),
    [],
  );
});

test('single sessions that repeat regularly are written as a rule', () => {
  const singles = ['2027-01-12', '2027-01-19', '2027-01-26'].map((d) => part({ start: day(d), repeat: undefined }));
  assert.match(regularSessions(singles)[0], /repeat: FREQ=WEEKLY;BYDAY=TU;COUNT=3/);
  // The same time written another way is the same time.
  const written = [part({ repeat: undefined }), part({ start: day('2027-01-19'), repeat: undefined, time: '6:00 PM–7:30 PM' })];
  assert.equal(regularSessions(written).length, 1);
});

test('the site words a schedule itself', () => {
  assert.deepEqual(words([{ start: day('2026-09-14'), time: '12:00–1:30 PM', repeat: 'FREQ=WEEKLY;BYDAY=MO;COUNT=7' }]), {
    first: day('2026-09-14'),
    cardDates: 'Sept 14 – Oct 26 · 7 sessions',
    cardLines: ['Mondays · 12:00–1:30 PM CT'],
    pageDates: 'Sept 14 – Oct 26, 2026',
    pageLines: ['Mondays · 12:00–1:30 PM CT'],
    length: '7 sessions',
  });
  const blocks = words([
    { start: day('2026-07-25'), time: '4:45–7:45 PM', repeat: 'FREQ=DAILY;COUNT=4', venue: place('masjid-istiqlal') },
    { start: day('2026-07-29'), time: '4:45–7:45 PM', repeat: 'FREQ=DAILY;COUNT=4', venue: place('masjid-al-aqsa') },
  ]);
  assert.equal(blocks.cardDates, 'July 25 – Aug 1');
  // Where a part meets stays on the line with its time (a no-break space before the dot).
  assert.deepEqual(blocks.cardLines, [
    'July 25–28: Sat–Tue · 4:45–7:45 PM CT\u00a0· Masjid Istiqlal',
    'July 29 – Aug 1: Wed–Sat · 4:45–7:45 PM CT\u00a0· Masjid Al-Aqsa',
  ]);
  const monthly = words([{ start: day('2026-01-28'), time: '10:00–10:30 AM', repeat: 'FREQ=MONTHLY;BYDAY=-1WE' }]);
  assert.equal(monthly.cardDates, 'From Jan 28, 2026');
  assert.deepEqual(monthly.cardLines, ['Last Wednesday of each month · 10:00–10:30 AM CT']);
  assert.equal(words([{ start: day('2026-10-24'), time: '3:00–5:00 PM' }]).pageDates, 'Saturday, October 24, 2026');
});

test('sessions on days apart are listed, whatever their labels or places', () => {
  const two = words([
    { start: day('2027-01-10'), time: '6:00 PM', label: 'Opening' },
    { start: day('2027-01-17'), time: '6:00 PM', label: 'Closing' },
  ]);
  assert.equal(two.pageDates, 'Jan 10 & Jan 17, 2027');
  assert.equal(two.length, undefined);
});

test('a night with an activity after midnight is not counted as two days', () => {
  const night = words([
    { start: day('2027-03-20'), time: '9:00–11:30 PM' },
    { start: day('2027-03-21'), time: '12:30–2:00 AM' },
  ]);
  assert.equal(night.length, undefined);
  assert.equal(night.pageDates, 'March 20–21, 2027');
});

test('a multi-day event is one event: its days are not sessions, and its one time is its start', () => {
  const trip = { start: day('2027-07-09'), end: day('2027-07-11') };
  assert.equal(words([trip, { start: day('2027-07-18'), time: '6:00 PM' }]).length, undefined);
  assert.equal(words([trip, { start: day('2027-07-16'), end: day('2027-07-18') }]).length, '6 days');
  assert.deepEqual(words([{ ...trip, time: '4:00 PM' }]).cardLines, ['Fri 4:00 PM CT – Sun']);
  assert.deepEqual(words([{ ...trip, time: '4:00 PM–2:00 PM' }]).cardLines, ['Fri 4:00 PM – Sun 2:00 PM CT']);
});

test('a daily part names the days it meets, without the ones it skips', () => {
  const daily = (skip) => words([{ start: day('2027-07-05'), time: '9:00 AM', repeat: 'FREQ=DAILY;COUNT=6', skip }]);
  assert.deepEqual(daily(undefined).cardLines, ['Mon–Sat · 9:00 AM CT']);
  assert.deepEqual(daily([day('2027-07-07')]).cardLines, ['Mon, Tue & Thu–Sat · 9:00 AM CT']);
  assert.equal(daily([day('2027-07-07')]).length, '5 days');
});

test('parts that take turns on the same weekday each give their dates', () => {
  const turns = words([
    { start: day('2027-01-11'), time: '6:00 PM', repeat: 'FREQ=WEEKLY;INTERVAL=2;BYDAY=MO;COUNT=4', format: 'Online' },
    { start: day('2027-01-18'), time: '6:00 PM', repeat: 'FREQ=WEEKLY;INTERVAL=2;BYDAY=MO;COUNT=4', format: 'On-site' },
  ]);
  assert.match(turns.cardLines[0], /^Jan 11 – Feb 22: Every other Monday/);
  const sideBySide = words([
    { ...tuesday, format: 'Online' },
    { ...thursday, format: 'On-site' },
  ]);
  assert.match(sideBySide.cardLines[0], /^Tuesdays/);
});

test('a date that is not on the calendar is found before YAML moves it', () => {
  const file = (yaml) => `---\n${yaml}\n---\nBody 2027-02-30\n`;
  assert.equal(impossibleDate(file('schedule:\n  - start: 2027-02-29\n    time: 6:00 PM')), '2027-02-29');
  assert.equal(impossibleDate(file('    skip: [2027-11-30, 2027-11-31]')), '2027-11-31');
  assert.equal(impossibleDate(file('    skip:\n      - 2027-06-31 # moved')), '2027-06-31');
  assert.equal(impossibleDate(file('date: 2027-13-01')), '2027-13-01');
  assert.equal(impossibleDate(file('start: 2028-02-29\nregistration:\n  zeffy: camp-2027-02-30')), undefined);
  assert.equal(impossibleDate('\uFEFF---\ndate: 2027-12-32\n---\n'), '2027-12-32');
  assert.equal(impossibleDate('\n---\ndate: 2027-12-32\n---\n'), '2027-12-32');
  assert.equal(impossibleDate('--- \ndate: 2027-12-32\n---\n'), '2027-12-32');
  assert.equal(impossibleDate('---\nschedule: [{ start: 2027-12-32 }]\n---\n'), '2027-12-32');
  assert.equal(impossibleDate('---\ndate: 2027-12-32T00:00:00Z\n---\n'), '2027-12-32');
  assert.equal(impossibleDate('---\n# example start: 2027-02-29\nschedule:\n  - start: 2027-01-04\n---\n'), undefined);
  assert.equal(impossibleDate('---\nexpect: |\n  No class: 2027-02-30\n---\n'), undefined);
});

test('front matter line numbers account for leading blank lines', () => {
  assert.equal(frontmatterOf('---\na: 1\n---\n').line, 1);
  assert.equal(frontmatterOf('\n\n---\na: 1\n---\n').line, 3);
  assert.equal(frontmatterOf('\uFEFF---\na: 1\n---\n').line, 1);
});

test('wording names the days that actually meet when a rule is cut short or skipped', () => {
  const rule = (start, repeat, skip) => words([{ start: day(start), time: '9:00 AM', repeat, ...(skip ? { skip } : {}) }]);
  assert.deepEqual(rule('2027-01-04', 'FREQ=WEEKLY;BYDAY=MO,TU,WE;COUNT=2').cardLines, ['Mondays & Tuesdays · 9:00 AM CT']);
  assert.deepEqual(rule('2027-01-04', 'FREQ=WEEKLY;BYDAY=MO,WE,FR;COUNT=3', [day('2027-01-08')]).cardLines, ['Mondays & Wednesdays · 9:00 AM CT']);
  assert.deepEqual(rule('2027-01-01', 'FREQ=MONTHLY;BYMONTHDAY=1,10,20;COUNT=2').cardLines, ['The 1st & 10th of each month · 9:00 AM CT']);
  assert.deepEqual(rule('2027-01-04', 'FREQ=MONTHLY;BYDAY=1MO,3MO;COUNT=3', [day('2027-01-18')]).cardLines, ['First Monday of each month · 9:00 AM CT']);
});

test('a daily part longer than a week with skipped days is not called Daily', () => {
  const camp = words([
    {
      start: day('2027-07-05'),
      time: '9:00 AM–12:00 PM',
      repeat: 'FREQ=DAILY;COUNT=14',
      skip: [day('2027-07-10'), day('2027-07-11'), day('2027-07-17'), day('2027-07-18')],
    },
  ]);
  assert.equal(camp.length, '10 days');
  assert.deepEqual(camp.cardLines, ['Mon–Fri · 9:00 AM–12:00 PM CT']);
});

test('duplicate calendar days with a gap are sessions, not days', () => {
  const mixed = words([
    { start: day('2027-01-01'), time: '1:00 AM', repeat: 'FREQ=DAILY;COUNT=2' },
    { start: day('2027-01-02'), time: '9:00 AM' },
    { start: day('2027-01-04'), time: '9:00 AM', repeat: 'FREQ=DAILY;COUNT=3' },
  ]);
  assert.equal(mixed.length, '6 sessions');
  assert.equal(mixed.cardDates, 'Jan 1–6 · 6 sessions');
});

test('monthly day numbers and ordinals read the same in any rule order', () => {
  assert.deepEqual(
    words([{ start: day('2027-01-15'), time: '9:00 AM', repeat: 'FREQ=MONTHLY;BYMONTHDAY=15,1;COUNT=4' }]).cardLines,
    words([{ start: day('2027-01-01'), time: '9:00 AM', repeat: 'FREQ=MONTHLY;BYMONTHDAY=1,15;COUNT=4' }]).cardLines,
  );
  assert.match(
    words([{ start: day('2027-03-01'), time: '9:00 AM', repeat: 'FREQ=MONTHLY;BYDAY=3MO,1MO;COUNT=4' }]).cardLines[0],
    /^First & third Mondays of each month/,
  );
});

test('every-other-week parts in different weeks each show their dates', () => {
  const offset = words([
    { start: day('2027-01-04'), time: '9:00 AM', repeat: 'FREQ=WEEKLY;INTERVAL=2;BYDAY=MO;COUNT=3' },
    { start: day('2027-01-12'), time: '6:00 PM', repeat: 'FREQ=WEEKLY;INTERVAL=2;BYDAY=TU;COUNT=2' },
  ]);
  assert.match(offset.cardLines[0], /^Jan 4 – Feb 1: Every other Monday/);
  assert.match(offset.cardLines[1], /^Jan 12–26: Every other Tuesday/);
});

test('overlapping multi-day events share days, so they get no day count', () => {
  const overlapping = words([
    { start: day('2027-07-01'), end: day('2027-07-05') },
    { start: day('2027-07-03'), end: day('2027-07-07') },
  ]);
  assert.equal(overlapping.length, undefined);
  assert.equal(overlapping.cardDates, 'July 1–7');
});

test('a timed multi-day event with only a start time overlaps days inside it, and names the clashing day', () => {
  const clash = overlappingParts([
    { start: day('2027-07-09'), end: day('2027-07-11'), time: '9:00 AM' },
    { start: day('2027-07-10'), time: '10:00 AM' },
  ]);
  assert.equal(clash.length, 1);
  assert.match(clash[0], /Saturday, July 10, 2027/);
});

test('endless rules are followed past 500 occurrences to their comparison window', () => {
  assert.equal(overlappingParts([{ start: day('2027-01-04'), time: '6:00 PM', repeat: 'FREQ=DAILY' }, { start: day('2028-09-04'), time: '6:00 PM' }]).length, 1);
  assert.deepEqual(checkPart({ start: day('2027-01-04'), time: '6:00 PM', repeat: 'FREQ=DAILY', skip: [day('2028-09-04')] }), []);
});

test('weekday abbreviations in labels are refused whatever their case; ordinary words are allowed', () => {
  for (const label of [
    'Sun group',
    'Weds group',
    'mon group',
    'Tue group',
    'Thurs group',
    'On Sun',
    'Mon & Wed',
    'Sat. group',
    'Weds. class',
    'Mon. session',
    'Every other Sat',
    'Every second Sat',
    'Sat mornings',
    'Mon classes',
    'Sat sessions',
    'Sat.',
    'Weds.',
    'Starts Sat',
    'Begins Wed',
  ]) {
    assert.deepEqual(fields(checkPart(part({ label }))), ['label'], label);
  }
  for (const label of ['Fun in the sun', 'Thus begins', 'Sat in the park', 'Sunrise', 'SAT class', 'SAT morning', 'SAT prep', 'SAT prep & SAT math']) {
    assert.deepEqual(checkPart(part({ label })), [], label);
  }
  for (const label of ['SAT & Sun', 'SAT & Mon group']) {
    assert.deepEqual(fields(checkPart(part({ label }))), ['label'], label);
  }
});

test('a skipped date keeps the days a part meets on: the dates and count show it', () => {
  for (const [item, line] of [
    [{ start: '2026-11-05', time: '10:00 AM–1:00 PM', repeat: 'FREQ=WEEKLY;BYDAY=TH;COUNT=6', skip: [day('2026-11-26')] }, 'Thursdays · 10:00 AM–1:00 PM CT'],
    [{ start: '2027-01-05', time: '7:00–8:30 PM', repeat: 'FREQ=WEEKLY;BYDAY=TU,TH;COUNT=8', skip: [day('2027-01-12')] }, 'Tuesdays & Thursdays · 7:00–8:30 PM CT'],
    [{ start: '2027-01-05', time: '6:00 PM', repeat: 'FREQ=WEEKLY;BYDAY=TU', skip: [day('2027-01-12')] }, 'Tuesdays · 6:00 PM CT'],
    [{ start: '2026-10-28', time: '7:00 PM', repeat: 'FREQ=MONTHLY;BYDAY=-1WE', skip: [day('2026-12-30')] }, 'Last Wednesday of each month · 7:00 PM CT'],
    [{ start: '2027-01-15', time: '6:00 PM', repeat: 'FREQ=MONTHLY;BYMONTHDAY=15', skip: [day('2027-02-15')] }, 'The 15th of each month · 6:00 PM CT'],
    [{ start: '2027-01-03', time: '9:00 AM', repeat: 'FREQ=WEEKLY;INTERVAL=2;BYDAY=SU', skip: [day('2027-01-17')] }, 'Every other Sunday · 9:00 AM CT'],
    [{ start: '2027-01-05', time: '6:00 PM', repeat: 'FREQ=DAILY', skip: [day('2027-01-12')] }, 'Daily · 6:00 PM CT'],
  ]) {
    assert.deepEqual(words([{ ...item, start: day(item.start) }]).cardLines, [line]);
  }
  const thanksgiving = words([{ start: day('2026-11-05'), time: '10:00 AM–1:00 PM', repeat: 'FREQ=WEEKLY;BYDAY=TH;COUNT=6', skip: [day('2026-11-26')] }]);
  assert.equal(thanksgiving.cardDates, 'Nov 5 – Dec 10 · 5 sessions');
});

test('mixed endless and finite weekly parts keep the finite part dates', () => {
  const open = { start: day('2027-01-04'), time: '6:00–7:30 PM', repeat: 'FREQ=WEEKLY;INTERVAL=2;BYDAY=MO' };
  const block = { start: day('2027-01-05'), time: '9:00–10:00 AM', repeat: 'FREQ=WEEKLY;BYDAY=TU,WE;COUNT=4' };
  const mixed = words([open, block]);
  assert.match(mixed.cardLines[0], /^From Jan 4: Every other Monday/);
  assert.match(mixed.cardLines[1], /^Jan 5–13: Tuesdays & Wednesdays/);
});

test('negative weekday ordinals and negative monthdays are found in overlaps', () => {
  const ordinal = { start: day('2027-01-20'), time: '6:00 PM', repeat: 'FREQ=MONTHLY;BYDAY=-2WE' };
  assert.equal(overlappingParts([ordinal, { ...ordinal }]).length, 1);
  const monthday = { start: day('2027-01-31'), time: '6:00 PM', repeat: 'FREQ=MONTHLY;BYMONTHDAY=-1' };
  assert.equal(overlappingParts([monthday, { ...monthday }]).length, 1);
});

test('a plain monthly rule skips months without its start day, without rolling into the next month', () => {
  const day31 = { start: day('2027-01-31'), time: '6:00 PM', repeat: 'FREQ=MONTHLY;INTERVAL=2' };
  const first = { start: day('2027-01-01'), time: '6:00 PM', repeat: 'FREQ=MONTHLY;BYMONTHDAY=1' };
  assert.deepEqual(overlappingParts([day31, first]), []);
  const also31 = { start: day('2027-01-31'), time: '6:00 PM', repeat: 'FREQ=MONTHLY;BYMONTHDAY=31' };
  assert.equal(overlappingParts([day31, also31]).length, 1);
});

test('extreme four-digit years do not crash the schedule check', () => {
  assert.doesNotThrow(() => checkPart({ start: new Date('0001-01-01T00:00:00Z'), time: '6:00 PM', repeat: 'FREQ=DAILY;COUNT=2' }));
  assert.doesNotThrow(() => checkPart({ start: new Date('9999-12-31T00:00:00Z'), time: '6:00 PM', repeat: 'FREQ=DAILY;COUNT=2' }));
});

test('a skipped date inside a finite rule keeps its pattern, and the count drops by one', () => {
  const daily = words([{ start: day('2027-07-05'), time: '9:00 AM', repeat: 'FREQ=DAILY;COUNT=15', skip: [day('2027-07-14')] }]);
  assert.deepEqual(daily.cardLines, ['Daily · 9:00 AM CT']);
  assert.equal(daily.length, '14 days');
  const weekly = words([{ start: day('2027-07-05'), time: '9:00 AM', repeat: 'FREQ=WEEKLY;BYDAY=MO,TU,WE,TH,FR;COUNT=10', skip: [day('2027-07-07')] }]);
  assert.deepEqual(weekly.cardLines, ['Mon–Fri · 9:00 AM CT']);
  assert.equal(weekly.length, '9 sessions');
  const monthly = words([{ start: day('2027-01-20'), time: '9:00 AM', repeat: 'FREQ=MONTHLY;BYMONTHDAY=20;COUNT=6', skip: [day('2027-03-20')] }]);
  assert.deepEqual(monthly.cardLines, ['The 20th of each month · 9:00 AM CT']);
  const everyOther = words([{ start: day('2027-01-03'), time: '9:00 AM', repeat: 'FREQ=WEEKLY;INTERVAL=2;BYDAY=SU;COUNT=6', skip: [day('2027-01-17')] }]);
  assert.deepEqual(everyOther.cardLines, ['Every other Sunday · 9:00 AM CT']);
});

test('a day of the month that some months lack is not called "of each month"', () => {
  const thirtieth = words([{ start: day('2027-01-30'), time: '9:00 AM', repeat: 'FREQ=MONTHLY;BYMONTHDAY=30;COUNT=6' }]);
  assert.deepEqual(thirtieth.cardLines, ['9:00 AM CT']);
});

test('side-by-side weekly parts with a partial week show their own dates', () => {
  const partial = words([
    { start: day('2027-01-04'), time: '6:00 PM', repeat: 'FREQ=WEEKLY;BYDAY=MO,TU;COUNT=3' },
    { start: day('2027-01-08'), time: '9:00 AM', repeat: 'FREQ=WEEKLY;BYDAY=FR;COUNT=2' },
  ]);
  assert.match(partial.cardLines[0], /^Jan 4–11: Mondays & Tuesdays/);
  assert.match(partial.cardLines[1], /^Jan 8–15: Fridays/);
});

test('parts with the same start date word the same in any input order', () => {
  const sameDay = [
    { start: day('2027-01-05'), time: '6:00 PM' },
    { start: day('2027-01-05'), time: '9:00 AM' },
  ];
  assert.deepEqual(words(sameDay).cardLines, words([...sameDay].reverse()).cardLines);
});

test('endless parts are compared for two years past the latest date any part names', () => {
  // The 15th falls on a Wednesday in September 2027, inside the window.
  const near = overlappingParts([
    { start: day('2027-01-15'), time: '6:00 PM', repeat: 'FREQ=MONTHLY;BYMONTHDAY=15' },
    { start: day('2027-01-06'), time: '6:00 PM', repeat: 'FREQ=WEEKLY;BYDAY=WE' },
  ]);
  assert.equal(near.length, 1);
  assert.match(near[0], /Wednesday, September 15, 2027/);
  // A yearly January 15th first falls on a Wednesday in 2031, past the window.
  assert.deepEqual(
    overlappingParts([
      { start: day('2027-01-15'), time: '6:00 PM', repeat: 'FREQ=MONTHLY;INTERVAL=12;BYMONTHDAY=15' },
      { start: day('2027-01-06'), time: '6:00 PM', repeat: 'FREQ=WEEKLY;BYDAY=WE' },
    ]),
    [],
  );
  // A finite part's own dates are always compared, however far ahead they run.
  assert.equal(
    overlappingParts([
      { start: day('2027-01-15'), time: '6:00 PM', repeat: 'FREQ=MONTHLY;BYMONTHDAY=15;UNTIL=20350101' },
      { start: day('2027-01-06'), time: '6:00 PM', repeat: 'FREQ=DAILY' },
    ]).length,
    1,
  );
});

test('impossible date check ignores text fields that merely start with a date-like string', () => {
  assert.equal(impossibleDate('---\nexpect: |\n  2027-02-30 was a Monday\n---\n'), undefined);
  assert.equal(impossibleDate('---\ntitle: "2027-02-30 planning"\n---\n'), undefined);
  assert.equal(impossibleDate('---\ndate: 2027-02-30\n---\n'), '2027-02-30');
});


test('the last day of a schedule, and none for a rule with no end', () => {
  assert.deepEqual(lastDay([tuesday, thursday]), day('2027-01-28'));
  assert.equal(lastDay([part({ repeat: 'FREQ=WEEKLY;BYDAY=TU' })]), undefined);
});

const open = (o) => ({ status: 'open', schedule: [tuesday], ...o });
test('format is written once: on the program, or on every part when it changes', () => {
  assert.deepEqual(attendanceProblems(open({ format: 'Online' })), []);
  assert.deepEqual(
    attendanceProblems(open({ schedule: [part({ format: 'Online' }), { ...thursday, format: 'Online & on-site' }], venue: place('sabeel-classroom') })),
    [],
  );
  assert.deepEqual(fields(attendanceProblems(open({}))), ['format']);
  assert.deepEqual(fields(attendanceProblems(open({ schedule: [part({ format: 'Online' }), thursday] }))), ['schedule']);
  assert.deepEqual(fields(attendanceProblems(open({ schedule: [part({ format: 'Online' }), { ...thursday, format: 'Online' }] }))), ['schedule']);
  assert.deepEqual(
    fields(attendanceProblems(open({ format: 'Online', venue: place('masjid-istiqlal'), schedule: [part({ format: 'Online' }), { ...thursday, format: 'On-site' }] }))),
    ['format'],
  );
  assert.deepEqual(attendanceProblems({ status: 'upcoming', schedule: [tuesday] }), []);
});

test('a venue that holds for every on-site session is written on the program', () => {
  assert.deepEqual(fields(attendanceProblems(open({ format: 'On-site', schedule: [part({ venue: place('masjid-arafat') })] }))), ['schedule']);
  assert.deepEqual(
    fields(attendanceProblems(open({ schedule: [part({ format: 'Online' }), { ...thursday, format: 'On-site', venue: place('masjid-arafat') }] }))),
    ['schedule'],
  );
  assert.deepEqual(
    attendanceProblems(open({ format: 'On-site', schedule: [part({ venue: place('a') }), { ...thursday, venue: place('b') }] })),
    [],
  );
});

test('an on-site program names its place, and an online one names none', () => {
  assert.deepEqual(fields(attendanceProblems(open({ format: 'On-site' }))), ['venue']);
  assert.deepEqual(attendanceProblems(open({ format: 'On-site', venue: place('masjid-istiqlal') })), []);
  assert.deepEqual(fields(attendanceProblems(open({ format: 'Online', venue: place('masjid-istiqlal') }))), ['venue']);
  assert.deepEqual(fields(attendanceProblems(open({ format: 'On-site', venue: [place('a'), place('b')] }))), ['venue']);
  assert.deepEqual(attendanceProblems({ status: 'completed', format: 'On-site', venue: [place('a'), place('b')], schedule: [tuesday] }), []);
  assert.deepEqual(attendanceProblems({ status: 'upcoming', format: 'On-site', schedule: [tuesday] }), []);
});
