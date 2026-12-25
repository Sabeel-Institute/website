/**
 * Prints what a program's built page says, for checking against the flyer
 * and for the pull request's description (see docs/guides/programs.md):
 *
 *   npm run build
 *   npm run facts -- <folder> [<folder> ...]
 *
 * It reads dist/programs/<folder>/index.html: the status line, the title,
 * the facts (Audience, Dates, Schedule, Location, Fee, Registration
 * deadline), and where Register leads.
 */
import { existsSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { readProgramPage } from './program-page.mjs';

const USAGE = 'Usage: npm run facts -- <folder> [<folder> ...], after npm run build';
/** Facts every current program's page should show; a missing one is named. */
const EXPECTED = ['Audience', 'Dates', 'Schedule', 'Location', 'Fee'];

function fail(message) {
  console.error(`facts: ${message}\n${USAGE}`);
  process.exit(1);
}

function facts(folder) {
  const file = join('dist/programs', folder, 'index.html');
  if (!existsSync(file)) {
    fail(
      `there is no page ${file}. Run npm run build first; a program with draft: true has no page, ` +
        'and one with page: is on its own page',
    );
  }
  const page = readProgramPage(readFileSync(file, 'utf8'));
  const lines = [`**${page.title}** (/programs/${folder}/)`, `- Status: ${page.status}`];
  for (const { label, lines: values } of page.facts) lines.push(`- ${label}: ${values.join(' · ')}`);
  // A completed program's page shows no fee.
  const shown = page.facts.map((f) => f.label);
  for (const label of EXPECTED.filter((l) => !shown.includes(l) && !(page.completed && l === 'Fee'))) {
    lines.push(`- ${label}: not on the page`);
  }

  const a = page.register;
  lines.push(
    !a
      ? '- Register: no Register button'
      : a['data-zeffy'] && a.href.includes('zeffy.com')
        ? `- Register: Zeffy form ${a.href}`
        : a['data-zeffy']
          ? '- Register: no form yet (the dialog says the registration form is a work in progress)'
          : `- Register: another site's form, ${a.href}`,
  );
  return lines.join('\n');
}

const folders = process.argv.slice(2);
if (!folders.length) fail('name at least one program folder');
console.log(folders.map(facts).join('\n\n'));
