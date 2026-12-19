// Explains how a page changed between two screenshots, from what collect.mjs
// listed on each: text, images, icons, and fields. Items are paired across
// the two lists (kept, moved to another place in the page's order, or edited
// in place); a pair whose pixels are the same but whose place differs only
// shifted, which the report counts rather than marks. Whatever else differs
// in the pixels between items (a background, a border, a line) is found by
// comparing each pixel with the one the nearest item above it came from.
//
// Pure functions of the two lists and the two images' raw RGBA pixels, so
// the tests can run them without a browser.

// Pairs of blocks of text in one place whose words overlap at least this much
// are one block edited, not one removed and another added.
const SIMILAR = 0.5;
// Pixels that differ outside every item are gathered on a grid of this size.
const CELL = 16;
// A pixel outside every item may have moved as far as any item within this
// many pixels above or below it.
const NEAR = 256;
// Rows share the shifts they try in bands of this many pixels.
const BAND = 64;
// Colour channels this close count as the same. A box that moves by part of
// a pixel draws its edges and shadows a little differently, and a gradient
// behind a section whose height changed shifts the colour behind its text.
// A change of text colour is found from its styles.
const CLOSE = 8;
// Pixels of an item that may differ beyond CLOSE while it counts as the same:
// this many, or this share of its pixels if more. Its words, file, and styles
// are compared already; its pixels catch what they do not say, which changes
// much more of it than Chromium does when it draws the same icon or picture
// at another place on the page.
const STRAYS = 8;
const STRAY_SHARE = 0.05;
const near = (p, q) =>
  p === q ||
  (Math.abs((p & 255) - (q & 255)) <= CLOSE &&
    Math.abs(((p >>> 8) & 255) - ((q >>> 8) & 255)) <= CLOSE &&
    Math.abs(((p >>> 16) & 255) - ((q >>> 16) & 255)) <= CLOSE &&
    Math.abs((p >>> 24) - (q >>> 24)) <= CLOSE);
// Above this many cells in the table that pairs the two lists, unique items
// alone are paired, in order.
const TABLE_MAX = 16e6;

// Changes closer than this many pixels, on either screenshot, are one area
// of the page, shown in one picture.
const AREA_GAP = 40;

/**
 * before, after: { items, image: { data, width, height } }, items as
 * collect() lists them and image the screenshot's raw RGBA pixels.
 * Returns { areas, shifts }. areas: the parts of the page that changed, in
 * page order, each { before, after, changes, signature }: its rectangle
 * [x, y, width, height] on each screenshot, the changes in it, each
 * { kind, what, before, after, ... } (a change's rectangle on the side that
 * does not have it is where it would be, with `missing` naming that side),
 * and a signature that is the same for the same change on another page.
 * shifts: the items that only moved, grouped by how far.
 */
export function findChanges(before, after) {
  const A = before.items;
  const B = after.items;
  const pairs = pair(A, B);
  const paired = { a: new Set(pairs.map((p) => p.a)), b: new Set(pairs.map((p) => p.b)) };
  const one = pixels(before.image);
  const two = pixels(after.image);

  const changes = [];
  const moves = new Map();
  for (const p of pairs) {
    const { a, b } = p;
    const dx = b.r[0] - a.r[0];
    const dy = b.r[1] - a.r[1];
    const sized = Math.abs(a.r[2] - b.r[2]) < 0.5 && Math.abs(a.r[3] - b.r[3]) < 0.5;
    const whole = (n) => Math.abs(n - Math.round(n)) < 0.01;
    // An icon with the same drawing, colour, and size is the same icon;
    // Chromium draws it a little differently at another place on the page.
    const looks = b.what === 'icon' && sized ? true : sized && whole(dx) && whole(dy) ? sameCrop(one, a.r, two, b.r) : null;
    const styled = styleChanges(a.s, b.s);
    const base = { what: b.what, key: b.key, before: a.r, after: b.r, section: b.h, from: a.h };
    if (p.how === 'edited') {
      const words = b.what === 'text' || b.what === 'field';
      changes.push({ ...base, kind: 'edited', text: b.text, old: words ? a.text : a.key, new: words ? b.text : b.key, styles: styled });
    } else if (p.how === 'moved') {
      changes.push({ ...base, kind: 'moved', text: b.text, styles: styled });
    } else if (looks === true || (looks === null && sized && !styled.length)) {
      // The same pixels, or a shift by part of a pixel, which changes how
      // text is drawn but nothing else when its styles are the same.
      if (dx || dy) {
        const key = `${Math.round(dx)},${Math.round(dy)}`;
        const group = moves.get(key) ?? { dx: Math.round(dx), dy: Math.round(dy), count: 0, section: b.h };
        group.count++;
        moves.set(key, group);
      }
    } else if (styled.length) {
      changes.push({ ...base, kind: 'restyled', text: b.text, styles: styled });
    } else if (!sized) {
      changes.push({ ...base, kind: 'resized', text: b.text });
    } else {
      changes.push({ ...base, kind: 'looks', text: b.text });
    }
  }
  for (const a of A) {
    if (!paired.a.has(a)) changes.push({ kind: 'removed', what: a.what, key: a.key, text: a.text, before: a.r, after: null, section: a.h });
  }
  for (const b of B) {
    if (!paired.b.has(b)) changes.push({ kind: 'added', what: b.what, key: b.key, text: b.text, before: null, after: b.r, section: b.h });
  }
  // A box whose only difference is its size or pixels, around a change, is
  // explained by that change: a card grows when its text does. So is a new
  // or removed box around new or removed content, such as a banner.
  const within = (inner, outer) =>
    inner && outer && inner[0] >= outer[0] - 1 && inner[1] >= outer[1] - 1 && inner[0] + inner[2] <= outer[0] + outer[2] + 1 && inner[1] + inner[3] <= outer[1] + outer[3] + 1;
  const explains = (box, other) =>
    other !== box &&
    other.what !== 'box' &&
    (box.kind === 'added' || box.kind === 'removed' ? other.kind === box.kind : true) &&
    (within(other.after, box.after) || within(other.before, box.before));
  const explained = (box) =>
    box.what === 'box' && ['resized', 'looks', 'added', 'removed'].includes(box.kind) && changes.some((other) => explains(box, other));
  for (let k = changes.length - 1; k >= 0; k--) if (explained(changes[k])) changes.splice(k, 1);
  for (const region of residual(one, two, A, B, pairs)) changes.push({ kind: 'other', what: 'region', ...region });
  for (const change of changes) {
    if (!change.before) Object.assign(change, { before: carry(change.after, pairs, 'b', 'a'), missing: 'before' });
    if (!change.after) Object.assign(change, { after: carry(change.before, pairs, 'a', 'b'), missing: 'after' });
    change.signature = signature(change, one, two);
  }
  return { areas: gather(changes), shifts: [...moves.values()].sort((x, y) => y.count - x.count) };
}

// Where a rectangle on one side would be on the other: moved as far as the
// nearest item above it that was kept.
function carry(r, pairs, from, to) {
  let best = null;
  for (const p of pairs) {
    if (p.how !== 'kept' || p[from].r[1] > r[1]) continue;
    if (!best || p[from].r[1] > best[from].r[1]) best = p;
  }
  if (!best) return [...r];
  return [r[0] + best[to].r[0] - best[from].r[0], r[1] + best[to].r[1] - best[from].r[1], r[2], r[3]];
}

// What makes a change the same as one on another page, and on the other
// screen where it can: its words or file, and the styles that changed (a
// size, which differs between screens, by name alone); for what is known
// only by its pixels, those pixels.
function signature(change, one, two) {
  // An image's file name ends in the size it was made at for that screen.
  const file = (key) => key?.replace(/_[\w-]+(\.\w+)$/, '$1');
  const words = [change.kind, change.what, file(change.key), file(change.old), file(change.new)].filter((part) => part !== undefined);
  const styles = (change.styles ?? []).map((s) => (/px/.test(`${s.from}${s.to}`) ? s.name : `${s.name}:${s.from}>${s.to}`));
  const byPixels = change.kind === 'looks' || change.kind === 'resized' || change.what === 'region' || change.what === 'box' || change.what === 'icon';
  const drawn = byPixels
    ? [change.missing === 'before' ? '' : pixelHash(one, change.before), change.missing === 'after' ? '' : pixelHash(two, change.after)]
    : [];
  return [...words, ...styles, ...drawn].join('|');
}

function pixelHash(image, r) {
  let h = 2166136261;
  for (let y = Math.max(0, Math.floor(r[1])); y < Math.min(image.height, Math.ceil(r[1] + r[3])); y++) {
    for (let x = Math.max(0, Math.floor(r[0])); x < Math.min(image.width, Math.ceil(r[0] + r[2])); x++) {
      h = Math.imul(h ^ image.px[y * image.width + x], 16777619);
    }
  }
  return (h >>> 0).toString(36);
}

// Joins changes that are near each other on either screenshot into areas.
function gather(changes) {
  const touch = (p, q) =>
    p[0] - AREA_GAP < q[0] + q[2] && q[0] - AREA_GAP < p[0] + p[2] && p[1] - AREA_GAP < q[1] + q[3] && q[1] - AREA_GAP < p[1] + p[3];
  const union = (p, q) => {
    const x = Math.min(p[0], q[0]);
    const y = Math.min(p[1], q[1]);
    return [x, y, Math.max(p[0] + p[2], q[0] + q[2]) - x, Math.max(p[1] + p[3], q[1] + q[3]) - y];
  };
  let areas = changes.map((change) => ({ before: change.before, after: change.after, changes: [change] }));
  for (let merged = true; merged; ) {
    merged = false;
    const next = [];
    for (const area of areas) {
      const into = next.find((other) => touch(other.before, area.before) || touch(other.after, area.after));
      if (!into) {
        next.push(area);
        continue;
      }
      into.before = union(into.before, area.before);
      into.after = union(into.after, area.after);
      into.changes.push(...area.changes);
      merged = true;
    }
    areas = next;
  }
  for (const area of areas) {
    area.changes.sort((p, q) => p.after[1] - q.after[1] || p.after[0] - q.after[0]);
    // Sorted, since the same changes can be in another order on the other
    // screen.
    area.signature = area.changes.map((change) => change.signature).sort().join('\n');
  }
  return areas.sort((p, q) => p.after[1] - q.after[1]);
}

// Pairs items across the two lists: the longest common sequence of the same
// items stays where it was; an item that left one place and appears in
// another moved; and in each stretch between kept items, items removed and
// added that resemble each other are one item edited.
export function pair(A, B) {
  const kept = common(
    A.map((item) => item.key),
    B.map((item) => item.key),
  );
  const pairs = kept.map(([i, j]) => ({ a: A[i], b: B[j], how: 'kept' }));
  const usedA = new Set(kept.map(([i]) => i));
  const usedB = new Set(kept.map(([, j]) => j));

  const waiting = new Map();
  A.forEach((item, i) => {
    if (usedA.has(i)) return;
    if (!waiting.has(item.key)) waiting.set(item.key, []);
    waiting.get(item.key).push(i);
  });
  B.forEach((item, j) => {
    if (usedB.has(j)) return;
    const i = waiting.get(item.key)?.shift();
    if (i === undefined) return;
    pairs.push({ a: A[i], b: item, how: 'moved' });
    usedA.add(i);
    usedB.add(j);
  });

  // The stretches between kept items, on both sides.
  const bounds = [[-1, -1], ...kept, [A.length, B.length]];
  for (let k = 1; k < bounds.length; k++) {
    const [i0, j0] = bounds[k - 1];
    const [i1, j1] = bounds[k];
    const left = range(i0 + 1, i1).filter((i) => !usedA.has(i));
    const right = range(j0 + 1, j1).filter((j) => !usedB.has(j));
    if (!left.length || !right.length) continue;
    const candidates = [];
    for (const i of left) {
      for (const j of right) {
        const score = resemblance(A[i], B[j], left.length === 1 && right.length === 1);
        if (score >= SIMILAR) candidates.push({ i, j, score });
      }
    }
    candidates.sort((x, y) => y.score - x.score);
    for (const { i, j } of candidates) {
      if (usedA.has(i) || usedB.has(j)) continue;
      pairs.push({ a: A[i], b: B[j], how: 'edited' });
      usedA.add(i);
      usedB.add(j);
    }
  }
  return pairs;
}

const range = (from, to) => Array.from({ length: Math.max(0, to - from) }, (_, k) => from + k);

// How much two items look like one item edited, from 0 to 1. Text compares
// words; an image or icon replaced by one of the same size, or a lone block
// of text replaced by one styled the same way, counts as edited.
function resemblance(a, b, alone) {
  if (a.what !== b.what) return 0;
  if (a.what === 'text') {
    const score = overlap(a.text, b.text);
    if (alone && !styleChanges(a.s, b.s).length) return Math.max(score, SIMILAR);
    return score;
  }
  const close = (x, y) => Math.abs(x - y) <= Math.max(x, y) * 0.1;
  return close(a.r[2], b.r[2]) && close(a.r[3], b.r[3]) ? SIMILAR : 0;
}

// Dice coefficient of the two texts' words.
function overlap(one, two) {
  const count = (text) => {
    const words = new Map();
    for (const word of text.toLowerCase().split(/\s+/)) if (word) words.set(word, (words.get(word) ?? 0) + 1);
    return words;
  };
  const x = count(one);
  const y = count(two);
  let shared = 0;
  let total = 0;
  for (const n of x.values()) total += n;
  for (const [word, n] of y) {
    total += n;
    shared += Math.min(n, x.get(word) ?? 0);
  }
  return total ? (2 * shared) / total : 0;
}

// The longest common subsequence of two lists of keys, as index pairs.
// Common starts and ends are matched first; a middle too large for the table
// is paired by the keys that appear once in each list, in order.
export function common(x, y) {
  const head = [];
  let s = 0;
  while (s < x.length && s < y.length && x[s] === y[s]) head.push([s, s++]);
  const tail = [];
  let ex = x.length;
  let ey = y.length;
  while (ex > s && ey > s && x[ex - 1] === y[ey - 1]) tail.unshift([--ex, --ey]);
  const n = ex - s;
  const m = ey - s;
  let middle = [];
  if (n && m) {
    if ((n + 1) * (m + 1) <= TABLE_MAX) {
      const table = new Uint32Array((n + 1) * (m + 1));
      const at = (i, j) => i * (m + 1) + j;
      for (let i = n - 1; i >= 0; i--) {
        for (let j = m - 1; j >= 0; j--) {
          table[at(i, j)] = x[s + i] === y[s + j] ? table[at(i + 1, j + 1)] + 1 : Math.max(table[at(i + 1, j)], table[at(i, j + 1)]);
        }
      }
      for (let i = 0, j = 0; i < n && j < m; ) {
        if (x[s + i] === y[s + j]) middle.push([s + i++, s + j++]);
        else if (table[at(i + 1, j)] >= table[at(i, j + 1)]) i++;
        else j++;
      }
    } else {
      middle = uniqueInOrder(x.slice(s, ex), y.slice(s, ey)).map(([i, j]) => [s + i, s + j]);
    }
  }
  return [...head, ...middle, ...tail];
}

// Keys that appear once in each list, paired, keeping the longest run in
// the same order (patience sorting).
function uniqueInOrder(x, y) {
  const once = (list) => {
    const seen = new Map();
    list.forEach((key, i) => seen.set(key, seen.has(key) ? -1 : i));
    return seen;
  };
  const inX = once(x);
  const inY = once(y);
  const candidates = [];
  for (const [key, i] of inX) if (i >= 0 && inY.get(key) >= 0) candidates.push([i, inY.get(key)]);
  candidates.sort((p, q) => p[0] - q[0]);
  // Longest increasing run of j.
  const tails = [];
  const prev = new Array(candidates.length);
  candidates.forEach(([, j], k) => {
    let lo = 0;
    let hi = tails.length;
    while (lo < hi) {
      const mid = (lo + hi) >> 1;
      if (candidates[tails[mid]][1] < j) lo = mid + 1;
      else hi = mid;
    }
    prev[k] = lo ? tails[lo - 1] : -1;
    tails[lo] = k;
  });
  const run = [];
  for (let k = tails.at(-1) ?? -1; k >= 0; k = prev[k]) run.unshift(candidates[k]);
  return run;
}

function styleChanges(a = {}, b = {}) {
  return Object.keys(b)
    .filter((name) => a[name] !== b[name])
    .map((name) => ({ name, from: a[name], to: b[name] }));
}

function pixels({ data, width, height }) {
  // Uint32Array needs a 4-byte aligned offset.
  const bytes = data.byteOffset % 4 ? Uint8Array.from(data) : data;
  return { px: new Uint32Array(bytes.buffer, bytes.byteOffset, width * height), width, height };
}

// Whether a rectangle of the first image has the same pixels, within CLOSE,
// as one of the same size in the second, but for a few strays (STRAYS). The rectangles may start part way into a pixel; both cover the
// same whole pixels when they are a whole number apart.
function sameCrop(one, ra, two, rb) {
  const x0 = Math.floor(ra[0]);
  const y0 = Math.floor(ra[1]);
  const w = Math.ceil(ra[0] + ra[2]) - x0;
  const h = Math.ceil(ra[1] + ra[3]) - y0;
  const dx = Math.round(rb[0] - ra[0]);
  const dy = Math.round(rb[1] - ra[1]);
  let strays = Math.max(STRAYS, Math.floor(w * h * STRAY_SHARE));
  for (let y = Math.max(0, y0, -dy); y < Math.min(y0 + h, one.height, two.height - dy); y++) {
    for (let x = Math.max(0, x0, -dx); x < Math.min(x0 + w, one.width, two.width - dx); x++) {
      if (!near(one.px[y * one.width + x], two.px[(y + dy) * two.width + x + dx]) && --strays < 0) return false;
    }
  }
  return true;
}

// Regions of the second image, outside every item, whose pixels differ from
// the first image's at every place they may have come from: each pixel is
// tried with the shift of each item kept or moved near its row, so a border
// or background between items that shifted by different amounts still finds
// its match. Pixels that come from inside an item of the first image are
// left to that item's comparison.
function residual(one, two, A, B, pairs) {
  const inside = (image, items) => {
    const mask = new Uint8Array(image.width * image.height);
    for (const { r } of items) {
      const x0 = Math.max(0, Math.floor(r[0]));
      const x1 = Math.min(image.width, Math.ceil(r[0] + r[2]));
      for (let y = Math.max(0, Math.floor(r[1])); y < Math.min(image.height, Math.ceil(r[1] + r[3])); y++) {
        mask.fill(1, y * image.width + x0, y * image.width + x1);
      }
    }
    return mask;
  };
  const maskA = inside(one, A);
  const maskB = inside(two, B);

  // The shifts each band of rows tries: no shift, then those of the items
  // near it, most common first.
  const bands = Array.from({ length: Math.ceil(two.height / BAND) }, () => new Map([['0,0', Infinity]]));
  for (const { a, b, how } of pairs) {
    if (how === 'edited') continue;
    const key = `${Math.round(b.r[0] - a.r[0])},${Math.round(b.r[1] - a.r[1])}`;
    const first = Math.max(0, Math.floor((b.r[1] - NEAR) / BAND));
    const last = Math.min(bands.length - 1, Math.floor((b.r[1] + b.r[3] + NEAR) / BAND));
    for (let k = first; k <= last; k++) bands[k].set(key, (bands[k].get(key) ?? 0) + 1);
  }
  // An item's place is measured in fractions of a pixel, and the box around
  // it may be drawn a pixel either side, so each shift is also tried one
  // pixel up and down.
  const shifts = bands.map((band) =>
    [...band]
      .sort((p, q) => q[1] - p[1])
      .flatMap(([key]) => {
        const [dx, dy] = key.split(',').map(Number);
        return [[dx, dy], [dx, dy - 1], [dx, dy + 1]];
      }),
  );

  const matches = (x, y, i) =>
    shifts[Math.floor(y / BAND)].some(([dx, dy]) => {
      const sx = x - dx;
      const sy = y - dy;
      if (sx < 0 || sy < 0 || sx >= one.width || sy >= one.height) return false;
      const j = sy * one.width + sx;
      return maskA[j] === 1 || near(one.px[j], two.px[i]);
    });

  const columns = Math.ceil(two.width / CELL);
  const rows = Math.ceil(two.height / CELL);
  const cells = new Uint8Array(columns * rows);
  for (let y = 0; y < two.height; y++) {
    for (let x = 0; x < two.width; x++) {
      const i = y * two.width + x;
      if (maskB[i] || matches(x, y, i)) continue;
      cells[Math.floor(y / CELL) * columns + Math.floor(x / CELL)] = 1;
    }
  }

  // Cells that touch, even at a corner, are one region.
  const regions = [];
  const seen = new Uint8Array(cells.length);
  for (let start = 0; start < cells.length; start++) {
    if (!cells[start] || seen[start]) continue;
    let [c0, r0, c1, r1] = [Infinity, Infinity, -1, -1];
    const stack = [start];
    seen[start] = 1;
    while (stack.length) {
      const cell = stack.pop();
      const c = cell % columns;
      const r = (cell - c) / columns;
      [c0, r0, c1, r1] = [Math.min(c0, c), Math.min(r0, r), Math.max(c1, c), Math.max(r1, r)];
      for (let dr = -1; dr <= 1; dr++) {
        for (let dc = -1; dc <= 1; dc++) {
          const nc = c + dc;
          const nr = r + dr;
          const next = nr * columns + nc;
          if (nc >= 0 && nr >= 0 && nc < columns && nr < rows && cells[next] && !seen[next]) {
            seen[next] = 1;
            stack.push(next);
          }
        }
      }
    }
    const x = c0 * CELL;
    const y = r0 * CELL;
    const after = [x, y, Math.min(two.width, (c1 + 1) * CELL) - x, Math.min(two.height, (r1 + 1) * CELL) - y];
    const [dx, dy] = shifts[Math.floor(y / BAND)].find(([dx, dy]) => dx || dy) ?? [0, 0];
    regions.push({ after, before: [x - dx, y - dy, after[2], after[3]] });
  }
  return regions;
}
