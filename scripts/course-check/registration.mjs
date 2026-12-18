/**
 * Whether the QR code on a flyer leads to the same registration form as the
 * page's Register button. Only Zeffy forms and Google Forms are compared; a
 * code that leads to the course's page on this site is right, and codes for
 * maps, groups, or videos are not about registration. Short links are
 * followed to where they lead.
 */

/**
 * A registration form a link leads to: "Zeffy form <name>", "Google Form
 * <id>" (the id in a published form's /forms/d/e/ address), or "Google
 * Form" when the address holds the editor's id, which differs; "page" for
 * this site; undefined otherwise.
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
  if (host === 'zeffy.com' && zeffy) return `Zeffy ${zeffy[1] === 'ticketing' ? 'form' : 'donation form'} ${zeffy[2]}`;
  const google = /^\/forms\/(?:u\/\d+\/)?d\/(e\/)?([\w-]+)/.exec(url.pathname);
  if (host === 'docs.google.com' && google) return google[1] ? `Google Form ${google[2]}` : 'Google Form';
  if (host === 'oursabeel.com') return 'page';
  return undefined;
}

/**
 * Where a link ends up after redirects; the link itself when it cannot be
 * reached. Zeffy links are not followed: Zeffy turns scripts away.
 */
export async function followLink(link) {
  if (!/^https?:\/\//i.test(link)) return undefined;
  const form = formOf(link);
  if (form && form !== 'Google Form') return link;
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
 * compared, or { code, flyer, page }: the code, and the forms each leads
 * to (`page` is the Register link itself when it is no form this knows,
 * and undefined when the page has no form).
 */
export async function registrationMismatch(codes, register, follow = followLink) {
  const forms = [];
  for (const code of codes) {
    const form = formOf((await follow(code)) ?? '');
    if (form && form !== 'page') forms.push(form);
  }
  if (!forms.length) return undefined;
  const href = register?.href;
  const page = href && /^https?:/.test(href) ? (formOf((await follow(href)) ?? '') ?? href) : undefined;
  if (page && forms.includes(page)) return undefined;
  // Two Google Forms whose ids cannot be compared: say nothing.
  if (page?.startsWith('Google Form') && forms.some((f) => f.startsWith('Google Form') && (f === 'Google Form' || page === 'Google Form'))) return undefined;
  return { code: codes.find((c) => formOf(c) !== 'page'), flyer: forms[0], page };
}
