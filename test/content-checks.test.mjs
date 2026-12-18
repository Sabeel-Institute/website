import assert from 'node:assert/strict';
import { test } from 'node:test';
import { duplicateId, frontmatterProblem } from '../src/lib/content-checks.ts';
import { excerpt } from '../src/lib/text.ts';

test('a repeated, missing, or unparseable id in a YAML content list fails the build', () => {
  const venue = '- id: masjid\n  name: Masjid\n- id: masjid\n  name: Duplicate\n';
  assert.match(duplicateId('src/content/venues.yaml', venue, 'venue', 'Venues'), /src\/content\/venues\.yaml lists the id "masjid" more than once/);
  assert.equal(duplicateId('src/content/venues.yaml', '- id: a\n  name: A\n- id: b\n  name: B\n', 'venue', 'Venues'), undefined);
  assert.match(duplicateId('src/content/venues.yaml', 'not: yaml: at: all: [', 'venue', 'Venues'), /not valid YAML/);
  assert.match(duplicateId('src/content/venues.yaml', '- name: No Id\n', 'venue', 'Venues'), /entry 1 has no id/);
  assert.match(duplicateId('src/content/venues.yaml', '- id:\n  name: Null Venue\n', 'venue', 'Venues'), /entry 1 has no id/);
  assert.match(duplicateId('src/content/venues.yaml', '- id: null\n  name: Null Venue\n', 'venue', 'Venues'), /entry 1 has no id/);
  assert.match(duplicateId('src/content/venues.yaml', '', 'venue', 'Venues'), /must be a list/);
});

test('a team bio excerpt has curly quotes, no Markdown markers, and a word limit', () => {
  const text = excerpt(`Test's "straight" quotes and a **bold** word.\n\n- item one\n- item two`, 40);
  assert.equal(text, 'Test’s “straight” quotes and a bold word. item one item two');
  assert.equal(excerpt('one two three four', 2), 'one two…');
});

test('program fields are YAML, and every date in them is on the calendar', () => {
  const file = 'src/content/programs/x/index.md';
  const check = (fields) => frontmatterProblem(file, `---\n${fields}\n---\nBody 2027-02-30\n`);
  assert.equal(check('status: open\nschedule:\n  - start: 2028-02-29\n    skip: [2028-03-07]'), undefined);
  assert.match(frontmatterProblem(file, '+++\nstatus = "open"\n+++\n'), /x\/index\.md: the fields start with "\+\+\+"\. Write them in YAML/);
  assert.match(check('schedule:\n  - start: 2027-02-29\n    time: 6:00 PM'), /x\/index\.md: 2027-02-29 is not a date on the calendar/);
  assert.match(check('    skip: [2027-11-30, 2027-11-31]'), /2027-11-31/);
  assert.match(check('date: 2027-13-01'), /2027-13-01/);
  assert.match(check('date: 2027-12-32T00:00:00Z'), /2027-12-32/);
  assert.match(frontmatterProblem(file, '\uFEFF---\ndate: 2027-12-32\n---\n'), /2027-12-32/);
  assert.match(frontmatterProblem(file, '\n\n---\ndate: 2027-12-32\n---\n'), /2027-12-32/);
});
