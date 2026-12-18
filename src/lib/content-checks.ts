import yaml from 'js-yaml';
import { frontmatterOf } from './schedule.ts';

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
      return `${file} entry ${index + 1} has no id: give every ${what} its own id. See ${see} in AGENTS.md.`;
    }
    if (seen.has(id)) {
      return `${file} lists the id "${id}" more than once: each ${what} needs its own id. See ${see} in AGENTS.md.`;
    }
    seen.add(id);
  }
  return undefined;
}

/**
 * The error for a program file whose front matter is not YAML between `---`
 * lines, or is malformed YAML, naming the file and line; undefined when it
 * reads. Astro would also read TOML between `+++` lines, which the date check
 * does not read, so it is refused. A one-line `registration: zeffy: name` is
 * the usual YAML mistake.
 */
export function frontmatterProblem(file: string, source: string): string | undefined {
  const frontmatter = frontmatterOf(source);
  if (!frontmatter) return undefined;
  if (frontmatter.kind === 'toml') {
    return `${file}: the fields start with "+++". Write them in YAML between "---" lines, as every other program does (see Fields in AGENTS.md).`;
  }
  try {
    yaml.load(frontmatter.raw);
    return undefined;
  } catch (error) {
    const reason = error instanceof Error ? error.message : String(error);
    const mark = (error as { mark?: { line?: number } }).mark;
    const line = typeof mark?.line === 'number' ? frontmatter.line + mark.line : undefined;
    return (
      `${file}${line ? ` line ${line}` : ''}: ${reason.split('\n')[0]}. In YAML, a line whose value contains ": " must be in quotes, ` +
      'and a field with lines under it puts them on the next line, indented (see Fields in AGENTS.md).'
    );
  }
}
