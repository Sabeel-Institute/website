// A pull request retargeted to main must run its checks again, and the
// workflow shell steps must survive their edge cases.
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { test } from 'node:test';
import yaml from 'js-yaml';

const scope = fs.readFileSync('.github/workflows/scope.yml', 'utf8');
const siteText = fs.readFileSync('.github/workflows/site.yml', 'utf8');
const site = yaml.load(siteText);

test('retargeting a pull request to main triggers scope and site checks, but other edits do not rebuild', () => {
  for (const workflow of [scope, siteText]) {
    assert.match(workflow, /types: \[[^\]]*\bedited\b[^\]]*\]/);
    assert.match(workflow, /github\.event\.action != 'edited' \|\| github\.event\.changes\.base != null/);
  }
  // The no-op run from a title/body edit must not share the running build's concurrency group.
  assert.match(siteText, /github\.event\.action == 'edited' && github\.event\.changes\.base == null && '-noop'/);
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

test("Find main's build falls back to rebuilding main when gh fails", () => {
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
  const year = new Date().getUTCFullYear();
  gh(`echo "123 ${year}-06-01T00:00:00Z"`);
  assert.equal(run(), 'run=123');
});
