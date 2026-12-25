import yaml from 'js-yaml';

/**
 * The error for a YAML list whose ids repeat, or undefined. Astro's file
 * loader keeps the last entry with a repeated id and only logs a warning, so
 * this is checked before the build relies on the ids.
 */
export function duplicateId(file: string, source: string, what: string, see: string): string | undefined {
  let rows: unknown;
  try {
    rows = yaml.load(source, { schema: yaml.JSON_SCHEMA });
  } catch (error) {
    const reason = error instanceof Error ? error.message.split('\n')[0] : String(error);
    const mark = (error as { mark?: { line?: number } }).mark;
    const line = typeof mark?.line === 'number' ? ` line ${mark.line + 1}` : '';
    return `${file}${line} is not valid YAML: ${reason}. Fix the entry, or put a line containing ": " in quotes.`;
  }
  if (!Array.isArray(rows)) return `${file} must be a list of entries starting with "- ".`;
  const seen = new Set<string>();
  for (const [index, row] of rows.entries()) {
    const rawId = row && typeof row === 'object' && !Array.isArray(row) && 'id' in row ? row.id : undefined;
    const id = rawId === null || rawId === undefined ? '' : String(rawId);
    if (!id.trim()) {
      return `${file} entry ${index + 1} has no id: give every ${what} its own id. See ${see} in docs/guides/people-and-places.md.`;
    }
    if (seen.has(id)) {
      return `${file} lists the id "${id}" more than once: each ${what} needs its own id. See ${see} in docs/guides/people-and-places.md.`;
    }
    seen.add(id);
  }
  return undefined;
}

/** Front matter as Astro finds it: after an optional BOM or blank lines, between `---` (YAML) or `+++` (TOML) lines. */
const FRONTMATTER = /(?:^\uFEFF?|^\s*\n)(---|\+\+\+)([\s\S]*?\n)(?:---|\+\+\+)/;

/**
 * The error for a program file whose fields are TOML (Astro would read them,
 * but programs are YAML), or that has a date not on the calendar, or
 * undefined. YAML turns an unquoted `2027-02-29` into March 1 before the
 * schema sees it, so dates are checked in the text.
 */
export function frontmatterProblem(file: string, source: string): string | undefined {
  const match = FRONTMATTER.exec(source);
  if (!match) return undefined;
  if (match[1] === '+++') {
    return `${file}: the fields start with "+++". Write them in YAML between "---" lines, as every other program does (see Fields in docs/guides/programs.md).`;
  }
  for (const [date, y, m, d] of match[2]!.matchAll(/(?<!\d)(\d{4})-(\d{2})-(\d{2})(?!\d)/g)) {
    const day = new Date(Date.UTC(Number(y), Number(m) - 1, Number(d)));
    if (day.getUTCMonth() !== Number(m) - 1 || day.getUTCDate() !== Number(d)) {
      return `${file}: ${date} is not a date on the calendar (see Schedule in docs/guides/schedule.md).`;
    }
  }
  return undefined;
}
