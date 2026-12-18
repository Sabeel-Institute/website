/**
 * Reads a program's built page: its status, title, facts, where Register
 * leads, and its write-up. Used by `npm run facts` and the course check, so
 * both see what a visitor sees.
 */

const ENTITIES = { amp: '&', lt: '<', gt: '>', quot: '"', apos: "'", nbsp: ' ' };
const decode = (s) =>
  s.replace(/&(#x[\da-f]+|#\d+|[a-z]+);/gi, (m, e) =>
    e[0] === '#' ? String.fromCodePoint(/^#x/i.test(e) ? parseInt(e.slice(2), 16) : Number(e.slice(1))) : (ENTITIES[e] ?? m),
  );

/** The text of an HTML fragment: tags removed, entities decoded, spaces collapsed. */
export const textOf = (html) => decode(html.replace(/<[^>]+>/g, ' ')).replace(/\s+/g, ' ').trim();

/** The same, with a line for each paragraph, heading, list item, and block; links in prose stay inline. */
const linesOf = (html) =>
  decode(
    html
      .replace(/\s+/g, ' ')
      // Adjacent buttons/links are separate controls, not one word.
      .replace(/<\/a>\s*(?=<a\b)/g, '</a>\n')
      .replace(/<\/?(?:p|h[1-6]|li|ul|ol|div|section|br|table|tr|blockquote)\b[^>]*>/g, '\n')
      .replace(/<[^>]+>/g, ''),
  )
    .split('\n')
    .map((l) => l.replace(/\s+/g, ' ').trim())
    .filter(Boolean)
    .join('\n');

/** The attributes of an opening tag, by name. */
const attrs = (tag) => Object.fromEntries([...tag.matchAll(/([\w-]+)="([^"]*)"/g)].map((m) => [m[1], textOf(m[2])]));

export function readProgramPage(html) {
  const h1 = html.indexOf('<h1');
  const title = textOf(/<h1[^>]*>([\s\S]*?)<\/h1>/.exec(html)?.[1] ?? '');
  const status = textOf([...html.slice(0, h1).matchAll(/<p class="eyebrow">([\s\S]*?)<\/p>/g)].at(-1)?.[1] ?? '');

  // The facts block: each <dt> is a label; its <dd>s hold the value's lines and map links.
  const dl = /<dl[^>]*>([\s\S]*?)<\/dl>/.exec(html)?.[1] ?? '';
  const facts = dl.split('<dt').slice(1).map((fact) => ({
    label: textOf(/^[^>]*>([\s\S]*?)<\/dt>/.exec(fact)?.[1] ?? ''),
    lines: [
      ...[...fact.matchAll(/<span class="block">([\s\S]*?)<\/span>/g)].map((m) => textOf(m[1])),
      ...[...fact.matchAll(/<a [^>]*>([\s\S]*?)<\/a>/g)]
        .filter((m) => m[0].includes('google.com/maps'))
        .map((m) => textOf(m[1].replace(/<span class="sr-only">[\s\S]*?<\/span>/, ''))),
    ],
  }));

  // The first Register button in the opening, before the facts: a link in
  // the program's text that happens to say "Register" is not the button.
  const factsStart = html.indexOf('<dl', h1);
  const opening = html.slice(h1, factsStart > h1 ? factsStart : undefined);
  const button = /(<a\b[^>]*\bclass="[^"]*\bbtn\b[^"]*"[^>]*>)\s*Register\b/.exec(opening);

  // Everything else people read: the main part without the breadcrumb, the
  // facts, the flyer, and the closing band, which repeats the facts.
  const main = (/<main[^>]*>([\s\S]*?)<\/main>/.exec(html)?.[1] ?? '')
    .replace(/<(script|style|template|dialog|svg|nav|figure|dl)\b[\s\S]*?<\/\1>/g, '')
    .replace(/<span class="sr-only">[\s\S]*?<\/span>/g, '');
  const writeup = main.slice(0, main.lastIndexOf('<section'));

  // The program image is the only picture in the page's opening.
  const picture = /<img\b[^>]*>/.exec(html.slice(h1, html.indexOf('<dl', h1)));

  return {
    title,
    status,
    completed: status.startsWith('Program completed'),
    /** People can join: open or ongoing, with a Register button or no registration needed. */
    joinable:
      status.startsWith('Registration open') ||
      status.startsWith('Ongoing series') ||
      status.startsWith('No registration needed'),
    facts,
    register: button && attrs(button[1]),
    imageAlt: picture ? (attrs(picture[0]).alt ?? '') : undefined,
    writeup: linesOf(writeup),
    /** The write-up without the highlight, the one line meant to carry a date. */
    description: linesOf(writeup.replace(/<p [^>]*data-highlight[^>]*>[\s\S]*?<\/p>/g, '')),
  };
}
