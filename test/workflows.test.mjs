// A pull request retargeted to main must run its checks again.
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { test } from 'node:test';

test('retargeting a pull request to main triggers scope and site checks, but other edits do not rebuild', () => {
  const scope = fs.readFileSync('.github/workflows/scope.yml', 'utf8');
  const site = fs.readFileSync('.github/workflows/site.yml', 'utf8');
  for (const workflow of [scope, site]) {
    assert.match(workflow, /types: \[[^\]]*\bedited\b[^\]]*\]/);
    assert.match(workflow, /github\.event\.action != 'edited' \|\| github\.event\.changes\.base != null/);
  }
});
