import assert from 'node:assert/strict';
import test from 'node:test';
import { common, findChanges } from '../scripts/visual-diff/changes.mjs';

// A page as collect() lists it, with a screenshot on which each item is a
// rectangle of its own colour on white.
function page(items, height = 400, width = 300) {
  const data = Buffer.alloc(width * height * 4, 255);
  for (const item of items) {
    let h = 7;
    for (const c of item.key + (item.paint ?? '')) h = (h * 31 + c.charCodeAt(0)) & 0xffffff;
    const [x0, y0, w, hgt] = item.r;
    for (let y = y0; y < y0 + hgt; y++) {
      for (let x = x0; x < x0 + w; x++) {
        const i = (y * width + x) * 4;
        data[i] = h & 255;
        data[i + 1] = (h >> 8) & 255;
        data[i + 2] = (h >> 16) & 255;
      }
    }
  }
  return { items, image: { data, width, height } };
}

const text = (words, y, extra = {}) => ({ what: 'text', key: `text:${words}`, text: words, r: [10, y, 200, 20], s: { color: 'black' }, h: 'Heading', ...extra });
const kinds = (result) => result.areas.flatMap((area) => area.changes.map((change) => change.kind));

test('the same page has no changes', () => {
  const items = [text('One', 10), text('Two', 40)];
  const result = findChanges(page(items), page(items));
  assert.deepEqual(result.areas, []);
  assert.deepEqual(result.shifts, []);
});

test('a removed paragraph is one change, and what is below it only moved', () => {
  const before = [text('Title', 10), text('Gone', 40), text('Three', 70), text('Four', 100)];
  const after = [text('Title', 10), text('Three', 40), text('Four', 70)];
  const result = findChanges(page(before), page(after));
  assert.deepEqual(kinds(result), ['removed']);
  assert.equal(result.areas[0].changes[0].text, 'Gone');
  assert.equal(result.areas[0].changes[0].missing, 'after');
  assert.deepEqual(result.shifts, [{ dx: 0, dy: -30, count: 2, section: 'Heading' }]);
});

test('text changed in place is one edit', () => {
  const before = [text('Fee', 10), text('Adult women', 40), text('End', 70)];
  const after = [text('Fee', 10), text('Adult women and girls', 40), text('End', 70)];
  const [change] = findChanges(page(before), page(after)).areas.flatMap((area) => area.changes);
  assert.equal(change.kind, 'edited');
  assert.equal(change.old, 'Adult women');
  assert.equal(change.new, 'Adult women and girls');
});

test('items that swap places are reported as moved', () => {
  const before = [text('Start', 10), text('First point', 40), text('Second point', 70), text('End', 100)];
  const after = [text('Start', 10), text('Second point', 40), text('First point', 70), text('End', 100)];
  assert.deepEqual(kinds(findChanges(page(before), page(after))), ['moved']);
});

test('a style change is named', () => {
  const before = [text('Title', 10)];
  const after = [text('Title', 10, { s: { color: 'red' }, paint: 'red' })];
  const [change] = findChanges(page(before), page(after)).areas[0].changes;
  assert.equal(change.kind, 'restyled');
  assert.deepEqual(change.styles, [{ name: 'color', from: 'black', to: 'red' }]);
});

test('a drawn line between items is found, and only it', () => {
  const items = [text('One', 10), text('Two', 100)];
  const before = page(items);
  const after = page(items);
  const { data, width } = after.image;
  for (let x = 10; x < 210; x++) data.fill(0, (60 * width + x) * 4, (60 * width + x) * 4 + 3);
  const result = findChanges(before, after);
  assert.deepEqual(kinds(result), ['other']);
  const [x, y] = result.areas[0].after;
  assert.ok(x <= 10 && y <= 60 && y + result.areas[0].after[3] > 60);
});

test('the same change has the same signature on another page', () => {
  const one = findChanges(page([text('Footer', 10)]), page([text('Footer', 10), text('New line', 40)]));
  const two = findChanges(page([text('Other', 200), text('Footer', 10)]), page([text('Other', 200), text('Footer', 10), text('New line', 40)]));
  assert.equal(one.areas[0].signature, two.areas[0].signature);
});

test('common pairs the longest run of equal keys in order', () => {
  assert.deepEqual(common(['a', 'b', 'c', 'd'], ['a', 'c', 'b', 'd']).length, 3);
  assert.deepEqual(common(['x', 'a', 'b'], ['a', 'b', 'y']), [
    [1, 0],
    [2, 1],
  ]);
  assert.deepEqual(common([], ['a']), []);
});
