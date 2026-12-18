/**
 * Whether the QR codes on a flyer lead to the same registration form as the
 * page's Register button. Only Zeffy ticketing forms and Google Forms are
 * registration forms here: a code for a donation form, this site, a map, a
 * group, or a video is not about registration. Short links are followed to
 * where they lead; one that leads on only by a script, as scan.page does,
 * stays a short link and is not compared.
 */

/**
 * The form a link leads to: { kind: 'zeffy', name } for a Zeffy ticketing
 * form, { kind: 'donation', name } for a Zeffy donation form, { kind:
 * 'google', id } for a Google Form (`id` only in a published form's /forms/
 * d/e/ address: the editor's id differs), { kind: 'site' } for this site,
 * and undefined for anything else.
 */
export function formOf(link) {
  let url;
  try {
    url = new URL(link);
  } catch {
    return undefined;
  }
  const host = url.hostname.replace(/^www\./, '');
  const zeffy = /\/(ticketing|donation-form)\/([^/?#]+)/.exec(url.pathname);
  if (host === 'zeffy.com' && zeffy) return { kind: zeffy[1] === 'ticketing' ? 'zeffy' : 'donation', name: zeffy[2] };
  const google = /^\/forms\/(?:u\/\d+\/)?d\/(e\/)?([\w-]+)/.exec(url.pathname);
  if (host === 'docs.google.com' && google) return { kind: 'google', id: google[1] ? google[2] : undefined };
  if (host === 'oursabeel.com') return { kind: 'site' };
  return undefined;
}

const registers = (form) => form?.kind === 'zeffy' || form?.kind === 'google';

/** Whether two forms are the same, or cannot be told apart (a Google Form's editor id). */
function same(a, b) {
  if (a.kind !== b.kind) return false;
  if (a.kind === 'google') return !a.id || !b.id || a.id === b.id;
  return a.name === b.name;
}

/**
 * Where a link ends up after redirects; the link itself when it cannot be
 * reached. Zeffy links are not followed: Zeffy turns scripts away.
 */
export async function followLink(link) {
  if (!/^https?:\/\//i.test(link)) return undefined;
  const form = formOf(link);
  if (form && !(form.kind === 'google' && !form.id)) return link;
  try {
    const res = await fetch(link, { redirect: 'follow', signal: AbortSignal.timeout(15_000), headers: { 'user-agent': 'Mozilla/5.0' } });
    await res.body?.cancel();
    return res.url;
  } catch {
    return link;
  }
}

/**
 * The flyer's codes against the page's Register button (`register`, from
 * readProgramPage). Returns undefined when they agree or cannot be
 * compared, or { code, flyer, page }: the code that differs, the form it
 * leads to, and the page's: a form from formOf, { kind: 'other', host } for
 * a link this does not know, or undefined when the page has no form.
 */
export async function registrationMismatch(codes, register, follow = followLink) {
  const scanned = [];
  for (const code of codes) {
    const form = formOf((await follow(code)) ?? '');
    if (registers(form)) scanned.push({ code, form });
  }
  if (!scanned.length) return undefined;
  const href = register?.href;
  let page;
  if (href && /^https?:/.test(href)) {
    const to = (await follow(href)) ?? href;
    page = formOf(to) ?? { kind: 'other', host: new URL(to).hostname };
  }
  // Every registration QR code on the flyer must agree with Register: one
  // matching code does not excuse another that leads somewhere else.
  const wrong = page ? scanned.find((s) => !same(s.form, page)) : scanned[0];
  if (!wrong) return undefined;
  return { code: wrong.code, flyer: wrong.form, page };
}
