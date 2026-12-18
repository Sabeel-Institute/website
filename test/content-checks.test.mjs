import assert from 'node:assert/strict';
import { test } from 'node:test';
import { duplicateId } from '../src/lib/content-checks.ts';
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
