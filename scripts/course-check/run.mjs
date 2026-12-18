/**
 * The course check (see docs/deployment.md):
 *
 *   npm run course-check -- <folder> [<folder> ...]
 *     checks programs in this copy, after npm run build, as if everything
 *     about them were new. The AI takes part only when DEEPSEEK_API_KEY is set.
 *
 *   node scripts/course-check/run.mjs --pull-request <number> --sha <commit> --site <dist> --codes <file> --out <file>
 *     checks the programs a pull request changes; preview.yml runs this in a
 *     checkout of main, whose files it compares with the pull request's. It
 *     reads those through the GitHub API, and the built pages from <dist>, as
 *     data, and the flyers' QR codes from <codes> (written by
 *     scripts/flyer-codes.mjs in the build), and writes { state,
 *     description, body } to <file>; body is null when there is nothing to
 *     check.
 */
import { existsSync, readdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { parseArgs } from 'node:util';
import { checkProgram, report } from './check.mjs';
import { ROOT, misnamedIn, pageIn, people, pullRequest, readIf } from './gather.mjs';

function fail(message) {
  console.error(`course-check: ${message}\nUsage: npm run course-check -- <folder> [<folder> ...], after npm run build`);
  process.exit(1);
}

async function local(folders) {
  const key = process.env.DEEPSEEK_API_KEY;
  // Locally the packages are installed, so the codes are read here.
  const { flyerCodes } = await import('../flyer-codes.mjs');
  const results = await Promise.all(
    folders.map(async (folder) => {
      const dir = join(ROOT, folder);
      if (!/^[a-z0-9-]+$/.test(folder) || !existsSync(dir)) fail(`there is no program folder ${dir}`);
      const read = (name) => readIf(join(dir, name));
      return checkProgram({
        folder, key, page: pageIn('dist', folder), flyer: read('flyer.webp'), image: read('image.webp'), people: people(),
        codes: existsSync(join(dir, 'flyer.webp')) ? await flyerCodes(join(dir, 'flyer.webp')) : [],
        changed: { flyer: true, image: true, alt: true }, misnamed: misnamedIn(readdirSync(dir)),
      });
    }),
  );
  const { state, body } = report(results, { noAi: key ? undefined : 'it runs on the pull request' });
  console.log(body);
  process.exitCode = state === 'failure' ? 1 : 0;
}

const { values, positionals } = parseArgs({
  allowPositionals: true,
  options: { 'pull-request': { type: 'string' }, sha: { type: 'string' }, site: { type: 'string' }, codes: { type: 'string' }, out: { type: 'string' } },
});
if (values['pull-request']) {
  if (!/^\d+$/.test(values['pull-request']) || !/^[\da-f]{40}$/.test(values.sha ?? '') || !values.site || !values.out) {
    fail('--pull-request takes a number, and needs --sha <full commit>, --site <dist>, and --out <file>');
  }
  const result = await pullRequest({ number: values['pull-request'], sha: values.sha, site: values.site, codes: values.codes });
  writeFileSync(values.out, JSON.stringify(result));
  console.log(`${result.state}: ${result.description}`);
} else {
  if (!positionals.length) fail('name at least one program folder');
  await local(positionals);
}
