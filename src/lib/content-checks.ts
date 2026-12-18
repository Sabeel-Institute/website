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
  } catch {
    return undefined; // YAML syntax errors are reported by the loader
  }
  if (!Array.isArray(rows)) return undefined;
  const seen = new Set<string>();
  for (const row of rows) {
    if (!row || typeof row !== 'object' || !('id' in row)) continue;
    const id = String(row.id);
    if (seen.has(id)) {
      return `${file} lists the id "${id}" more than once: each ${what} needs its own id. See ${see} in AGENTS.md.`;
    }
    seen.add(id);
  }
  return undefined;
}
