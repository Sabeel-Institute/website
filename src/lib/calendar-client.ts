// Shared by the calendar's scripts in the browser. Days are counted in
// Houston's time, as the site's dates are.

const houston = new Intl.DateTimeFormat('en-CA', { timeZone: 'America/Chicago' });

/** Today in Houston, "YYYY-MM-DD". */
export const houstonToday = () => houston.format(new Date());

/** Which of the months built (keys "YYYY-MM", in order) holds `day`; the first or last when it is outside them. */
export function monthAt(keys: string[], day: string): number {
  const month = day.slice(0, 7);
  return month < keys[0]! ? 0 : month > keys.at(-1)! ? keys.length - 1 : keys.indexOf(month);
}

/**
 * Marks `day` and the days before it on elements with `data-day`
 * (`data-today`, `data-past`), and as `data-past` the runs that ended before
 * it (`data-until`).
 */
export function markDays(root: ParentNode, day: string) {
  for (const el of root.querySelectorAll<HTMLElement>('[data-day]')) {
    if (el.dataset.day! < day) el.dataset.past = '';
    if (el.dataset.day === day) el.dataset.today = '';
  }
  for (const el of root.querySelectorAll<HTMLElement>('[data-until]')) {
    if (el.dataset.until! < day) el.dataset.past = '';
  }
}
