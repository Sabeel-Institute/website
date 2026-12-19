// Runs in the page, right after its screenshot, and lists what the page
// shows, in document order: each block of text (a paragraph, a heading, a
// button's label), each image, icon, and form field, and each box (an
// element with a background, border, or shadow), with where it is drawn
// on the screenshot, the heading it comes under, and the styles that decide
// how text looks. changes.mjs pairs these lists across the two builds.
//
// page.evaluate sends this function's source to the page, so it must not use
// anything from this module.
export function collect() {
  const sx = scrollX;
  const sy = scrollY;
  const items = [];
  const styles = new Map();
  const style = (el) => {
    let cs = styles.get(el);
    if (!cs) styles.set(el, (cs = getComputedStyle(el)));
    return cs;
  };
  const words = (text) => text.replace(/\s+/g, ' ').trim();

  // The part of the page an element's ancestors let it draw on: an element
  // with overflow other than visible clips what is inside it, such as a
  // gallery's photos beyond its edge.
  const EVERYWHERE = [-Infinity, -Infinity, Infinity, Infinity];
  const clips = new Map();
  const clipOf = (el) => {
    if (!el || el === document.documentElement) return EVERYWHERE;
    let clip = clips.get(el);
    if (clip) return clip;
    const cs = style(el);
    clip = cs.position === 'fixed' ? EVERYWHERE : clipOf(el.parentElement);
    // Hidden from sight but not from screen readers, as a skip link is.
    if (cs.clipPath === 'inset(50%)' || /^rect\(0px,? 0px,? 0px,? 0px\)$/.test(cs.clip)) clip = [0, 0, 0, 0];
    if (cs.overflowX !== 'visible' || cs.overflowY !== 'visible') {
      const r = el.getBoundingClientRect();
      clip = [
        Math.max(clip[0], r.left + sx),
        Math.max(clip[1], r.top + sy),
        Math.min(clip[2], r.right + sx),
        Math.min(clip[3], r.bottom + sy),
      ];
    }
    clips.set(el, clip);
    return clip;
  };
  // [x, y, width, height] on the screenshot of the visible part of the
  // rectangles, or null when too little of them shows.
  const place = (rects, el) => {
    let [l, t, r, b] = [Infinity, Infinity, -Infinity, -Infinity];
    for (const rect of rects) {
      if (rect.width <= 0 || rect.height <= 0) continue;
      l = Math.min(l, rect.left + sx);
      t = Math.min(t, rect.top + sy);
      r = Math.max(r, rect.right + sx);
      b = Math.max(b, rect.bottom + sy);
    }
    const clip = clipOf(el);
    [l, t, r, b] = [Math.max(l, clip[0]), Math.max(t, clip[1]), Math.min(r, clip[2]), Math.min(b, clip[3])];
    if (r - l < 2 || b - t < 2) return null;
    const round = (n) => Math.round(n * 100) / 100;
    return [round(l), round(t), round(r - l), round(b - t)];
  };
  const shows = (el) => el.checkVisibility({ opacityProperty: true, visibilityProperty: true });
  const hash = (text) => {
    let h = 5381;
    for (let i = 0; i < text.length; i++) h = (h * 33) ^ text.charCodeAt(i);
    return (h >>> 0).toString(36);
  };
  const look = (el) => {
    const cs = style(el);
    return {
      color: cs.color,
      'font size': cs.fontSize,
      'font weight': cs.fontWeight,
      'font style': cs.fontStyle,
      font: cs.fontFamily.split(',')[0].replace(/["']/g, ''),
      underline: cs.textDecorationLine,
      capitals: cs.textTransform,
      'letter spacing': cs.letterSpacing,
      'line height': cs.lineHeight,
      ...effects(cs),
    };
  };

  const effects = (cs) => ({ opacity: cs.opacity, filter: cs.filter, transform: cs.transform });
  const boxLook = (cs) => ({
    ...effects(cs),
    background: cs.backgroundImage === 'none' ? cs.backgroundColor : cs.backgroundImage,
    border: `${cs.borderTopWidth} ${cs.borderTopStyle} ${cs.borderTopColor}, ${cs.borderRightWidth} ${cs.borderRightColor}, ${cs.borderBottomWidth} ${cs.borderBottomColor}, ${cs.borderLeftWidth} ${cs.borderLeftColor}`,
    corners: cs.borderRadius,
    shadow: cs.boxShadow,
  });
  const drawsBox = (cs) =>
    cs.backgroundImage !== 'none' ||
    !/^(transparent|rgba\(.*, 0\))$/.test(cs.backgroundColor) ||
    cs.boxShadow !== 'none' ||
    ['Top', 'Right', 'Bottom', 'Left'].some((side) => cs[`border${side}Style`] !== 'none' && parseFloat(cs[`border${side}Width`]) > 0);

  // The element a text belongs to: its nearest ancestor that is not inline,
  // so a paragraph with a link in it is one block of text.
  const blockOf = (node) => {
    for (let el = node.parentElement; el && el !== document.body; el = el.parentElement) {
      const display = style(el).display;
      if (display !== 'inline' && display !== 'contents') return el;
    }
    return document.body;
  };

  let heading = '';
  const blocks = new Map();
  const walker = document.createTreeWalker(document.body, NodeFilter.SHOW_ELEMENT | NodeFilter.SHOW_TEXT, {
    acceptNode(node) {
      // An icon is one item: what is drawn inside it is skipped.
      const inIcon = (node.nodeType === Node.TEXT_NODE ? node.parentElement : node).ownerSVGElement;
      if (inIcon) return NodeFilter.FILTER_REJECT;
      if (node.nodeType === Node.TEXT_NODE) return NodeFilter.FILTER_ACCEPT;
      if (/^(SCRIPT|STYLE|NOSCRIPT|TEMPLATE)$/.test(node.tagName)) return NodeFilter.FILTER_REJECT;
      return node.checkVisibility() ? NodeFilter.FILTER_ACCEPT : NodeFilter.FILTER_REJECT;
    },
  });
  const add = (item) => {
    if (item.r) items.push({ ...item, h: heading });
  };
  for (let node = walker.nextNode(); node; node = walker.nextNode()) {
    if (node.nodeType === Node.TEXT_NODE) {
      if (!node.data.trim() || !shows(node.parentElement)) continue;
      const block = blockOf(node);
      let entry = blocks.get(block);
      if (!entry) {
        entry = { nodes: [], first: node.parentElement, h: heading };
        blocks.set(block, entry);
        items.push(entry);
      }
      entry.nodes.push(node);
      continue;
    }
    const el = node;
    if (/^H[1-4]$/.test(el.tagName)) heading = words(el.textContent).slice(0, 120);
    if (el.tagName === 'IMG') {
      if (shows(el)) add({ what: 'image', key: `image:${new URL(el.currentSrc || el.src, location.href).pathname}`, text: el.alt, r: place([el.getBoundingClientRect()], el.parentElement), s: effects(style(el)) });
    } else if (el.tagName === 'VIDEO' || el.tagName === 'IFRAME' || el.tagName === 'CANVAS') {
      if (shows(el)) add({ what: 'image', key: `image:${el.poster || el.src || el.tagName}`, r: place([el.getBoundingClientRect()], el.parentElement) });
    } else if (el.tagName.toLowerCase() === 'svg') {
      if (shows(el)) add({ what: 'icon', key: `icon:${hash(el.innerHTML)}`, r: place([el.getBoundingClientRect()], el.parentElement), s: { color: style(el).color, ...effects(style(el)) } });
    } else if (/^(INPUT|TEXTAREA|SELECT)$/.test(el.tagName) && el.type !== 'hidden') {
      if (shows(el)) add({ what: 'field', key: `field:${el.type}:${el.value || el.placeholder || ''}`, text: el.value || el.placeholder || '', r: place([el.getBoundingClientRect()], el.parentElement) });
    } else if (el !== document.body && drawsBox(style(el)) && shows(el)) {
      const name = [el.tagName.toLowerCase(), ...[...el.classList].sort()].join('.');
      add({ what: 'box', key: `box:${name}`, r: place([el.getBoundingClientRect()], el), s: boxLook(style(el)) });
    }
  }

  // Turn each block's text nodes into one item.
  const range = document.createRange();
  return items
    .map((item) => {
      if (!item.nodes) return item;
      const rects = item.nodes.flatMap((node) => {
        range.selectNodeContents(node);
        return [...range.getClientRects()];
      });
      const text = words(item.nodes.map((node) => node.data).join(''));
      return { what: 'text', key: `text:${text}`, text, r: place(rects, item.first), s: look(item.first), h: item.h };
    })
    .filter((item) => item.r);
}
