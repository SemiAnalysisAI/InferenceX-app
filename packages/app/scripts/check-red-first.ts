#!/usr/bin/env bun
// Fails when a branch modifies existing app source and changes app unit tests, but every changed
// test also passes on the base tree, so none shows it can catch the change. Diffs the merge base of
// RED_FIRST_BASE (default origin/main) and HEAD, copies the branch's changed unit tests and test
// fixtures onto a checkout of that base and runs the tests there until one fails. RED_FIRST_LABELS
// is a comma-separated label list; `red-first/waived` skips the check for a refactor.
import { execFileSync, spawnSync } from 'node:child_process';
import { cpSync, mkdirSync, mkdtempSync, realpathSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';

import { type ChangedFile, planRedFirst, RED_FIRST_WAIVER } from '../src/lib/testing/red-first';

const repo = path.resolve(import.meta.dirname, '../../..');
const git = (args: readonly string[]) =>
  execFileSync('git', args, { cwd: repo, encoding: 'utf8', maxBuffer: 64 * 1024 * 1024 });

const mergeBase = git(['merge-base', process.env.RED_FIRST_BASE || 'origin/main', 'HEAD']).trim();
const fields = git(['diff', '--name-status', '-z', '--no-renames', mergeBase, 'HEAD']).split('\0');
const changes: ChangedFile[] = [];
for (let index = 0; index + 1 < fields.length; index += 2) {
  changes.push({ status: fields[index][0], path: fields[index + 1] });
}
const labels = (process.env.RED_FIRST_LABELS ?? '').split(',').map((label) => label.trim());

const plan = planRedFirst(changes, labels);
if (plan.kind === 'skip') {
  console.log(`check-red-first: skipped (${plan.reason})`);
  process.exit(0);
}

// A signal would end the process before `finally` and leave the worktree registered. With a
// listener the running child still stops, the loop below ends, and the cleanup runs.
let interrupted = false;
const noteInterrupt = () => {
  interrupted = true;
};
process.on('SIGINT', noteInterrupt);
process.on('SIGTERM', noteInterrupt);

// The resolved path is the one git registers, so it still names the worktree once the directory is gone.
const base = path.join(realpathSync(mkdtempSync(path.join(tmpdir(), 'red-first-'))), 'base');
let red: string | undefined;
try {
  execFileSync('git', ['worktree', 'add', '--detach', base, mergeBase], {
    cwd: repo,
    stdio: 'ignore',
  });
  // No install scripts: the root `prepare` script would point the repository's shared git hooks at
  // this temporary tree, and a postinstall would download the Cypress binary no unit test uses.
  execFileSync('bun', ['install', '--frozen-lockfile', '--ignore-scripts'], {
    cwd: base,
    // Piped stderr lands in the thrown error, so a failed install says why.
    stdio: ['ignore', 'ignore', 'pipe'],
    encoding: 'utf8',
  });
  for (const file of [...plan.tests, ...plan.support]) {
    mkdirSync(path.dirname(path.join(base, file)), { recursive: true });
    cpSync(path.join(repo, file), path.join(base, file));
  }
  for (const test of plan.tests) {
    const run = spawnSync('bun', ['scripts/test-unit.ts', test.slice('packages/app/'.length)], {
      cwd: path.join(base, 'packages/app'),
      stdio: 'ignore',
    });
    if (run.error) throw run.error;
    if (run.signal) interrupted = true;
    if (interrupted) break;
    if (run.status !== 0) {
      red = test;
      break;
    }
  }
} finally {
  // Directory first: git refuses to remove a tree a stopping test worker still writes to, and it
  // drops the registration of a tree that is already gone.
  rmSync(path.dirname(base), { recursive: true, force: true, maxRetries: 3 });
  spawnSync('git', ['worktree', 'remove', '--force', base], { cwd: repo, stdio: 'ignore' });
}
// Lets a queued signal listener run before the verdict.
await new Promise<void>((resolve) => {
  setImmediate(resolve);
});
if (interrupted) process.exit(130);

const baseName = mergeBase.slice(0, 9);
if (red) {
  console.log(`check-red-first: OK (${red} fails on ${baseName})`);
} else if (plan.cypress) {
  console.log(
    `check-red-first: changed unit tests pass on ${baseName}; a Cypress spec also changed`,
  );
} else {
  console.error(
    `check-red-first: every changed unit test passes on ${baseName}, so none shows the change:`,
  );
  for (const test of plan.tests) console.error(`  ${test}`);
  console.error(
    `Add a test that fails without the change, or the ${RED_FIRST_WAIVER} label for a refactor.`,
  );
  process.exit(1);
}
