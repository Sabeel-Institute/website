// The workflows' shell steps, run here with stand-ins for the tools they call.
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { test } from 'node:test';
import yaml from 'js-yaml';

const siteText = fs.readFileSync('.github/workflows/site.yml', 'utf8');
const site = yaml.load(siteText);



test('delete-preview fails visibly when Firebase cannot list channels', () => {
  const preview = yaml.load(fs.readFileSync('.github/workflows/preview.yml', 'utf8'));
  const step = preview.jobs['delete-preview'].steps.find((s) => s.name === 'Delete preview channel');
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'delete-preview-'));
  const bin = path.join(dir, 'bin');
  fs.mkdirSync(bin);
  fs.writeFileSync(path.join(dir, 'firebase.json'), '{"hosting":{"site":"oursabeel-website"}}');
  const npx = (body) => fs.writeFileSync(path.join(bin, 'npx'), `#!/usr/bin/env bash\n${body}\n`, { mode: 0o755 });
  const run = () =>
    execFileSync('bash', ['-eo', 'pipefail', '-c', step.run], {
      cwd: dir,
      env: { PATH: `${bin}:${process.env.PATH}`, CHANNEL: 'pr-7' },
      stdio: 'pipe',
    });
  npx('echo "Error: Failed to list channels: HTTP 403" >&2; exit 1');
  assert.throws(run);
  npx('echo "not json"; exit 0');
  assert.throws(run);
  for (const bad of ['{"result":{"channels":[{}]}}', '{"result":{"channels":[null]}}', '{"result":{"channels":[{"name":42}]}}']) {
    npx(`printf '%s\\n' '${bad}'`);
    assert.throws(run, undefined, bad);
  }
  npx('printf \'%s\\n\' \'{"result":{"channels":[{"name":"/channels/pr-8"}]}}\'');
  assert.doesNotThrow(run);
});

test('every visual-diff job step has a time limit, and they fit inside the job limit', () => {
  const job = site.jobs['visual-diff'];
  assert.ok(job['timeout-minutes'] > 0);
  let total = 0;
  for (const step of job.steps) {
    const name = step.name ?? step.uses;
    assert.ok(Number.isInteger(step['timeout-minutes']) && step['timeout-minutes'] > 0, `${name} has no timeout-minutes`);
    total += step['timeout-minutes'];
  }
  assert.ok(total <= job['timeout-minutes'], `step limits sum to ${total}, over the job's ${job['timeout-minutes']}`);
});

test("Find main's build rebuilds main when gh fails or main's build is from another month", () => {
  const step = site.jobs['visual-diff'].steps.find((s) => s.name === "Find main's build");
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'find-main-'));
  const bin = path.join(dir, 'bin');
  fs.mkdirSync(bin);
  const gh = (body) => {
    fs.writeFileSync(path.join(bin, 'gh'), `#!/usr/bin/env bash\n${body}\n`, { mode: 0o755 });
  };
  const git = path.join(bin, 'git');
  fs.writeFileSync(git, '#!/usr/bin/env bash\necho 0123456789abcdef0123456789abcdef01234567\n', { mode: 0o755 });
  const run = () => {
    const out = path.join(dir, 'out');
    fs.writeFileSync(out, '');
    execFileSync('bash', ['-eo', 'pipefail', '-c', step.run], {
      env: { PATH: `${bin}:${process.env.PATH}`, GITHUB_REPOSITORY: 'org/repo', GITHUB_OUTPUT: out },
      stdio: 'pipe',
    });
    return fs.readFileSync(out, 'utf8').trim();
  };
  gh('echo "HTTP 502" >&2; exit 1');
  assert.equal(run(), 'run=');
  gh('echo "null null"');
  assert.equal(run(), 'run=');
  gh('echo "123 2020-01-01T00:00:00Z"');
  assert.equal(run(), 'run=');
  gh(`echo "123 ${new Date().toISOString()}"`);
  assert.equal(run(), 'run=123');
  // The calendar starts at the build's month, so a build from another month is not reused.
  gh(`echo "123 ${new Date(Date.now() - 40 * 86_400_000).toISOString()}"`);
  assert.equal(run(), 'run=');
});

test('pull requests can publish a static preview while the required build check fails', () => {
  const mergeChecks = yaml.load(fs.readFileSync('.github/workflows/merge-checks.yml', 'utf8'));
  const preview = yaml.load(fs.readFileSync('.github/workflows/preview.yml', 'utf8'));
  const artifactBuild = site.jobs['build-site'];
  const siteBuild = artifactBuild.steps.find((step) => step.run === 'npx astro build');
  const requiredBuild = mergeChecks.jobs.build;

  assert.equal(siteBuild.env.CHECK_PROGRAM_DATES, 'false');
  assert.equal(artifactBuild.steps.find((step) => step.run === 'npm test').if, "github.event_name == 'push'");
  assert.equal(site.jobs['visual-diff'].needs, 'build-site');
  assert.equal(site.jobs['deploy-live'].needs, 'build-site');

  assert.ok(Object.hasOwn(mergeChecks.on, 'pull_request'));
  assert.ok(requiredBuild.steps.some((step) => step.run === 'npm test' && !step.if));
  assert.equal(requiredBuild.steps.find((step) => step.run === 'npm run build').env.CHECK_PROGRAM_DATES, 'true');
  assert.ok(requiredBuild.steps.some((step) => step.run?.startsWith('node scripts/flyer-codes.mjs') && !step['continue-on-error']));
  assert.equal(requiredBuild['continue-on-error'], undefined);
  assert.deepEqual(preview.on.workflow_run.workflows, [site.name]);
});
