#!/usr/bin/env bun
// Checks each route's first-load JavaScript from the last `next build` against
// scripts/route-bundle-budgets.json. `--base <commit>` lets a route be over budget if the changes
// since that commit added little to it. `--update` rewrites every budget to the current size plus
// the file's tolerance. See docs/testing.md.
import { execFileSync } from 'node:child_process';
import { existsSync, mkdtempSync, readFileSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { parseArgs } from 'node:util';

import {
  checkRouteBudgets,
  parseRouteBundleStats,
  updatedRouteBudgets,
  type RouteBudgets,
  type RouteBundleStat,
} from '../src/lib/testing/route-budget-gate';

const REPO = path.resolve(import.meta.dirname, '../../..');
const STATS = 'packages/app/.next/diagnostics/route-bundle-stats.json';
const STATS_PATH = path.join(REPO, STATS);
const BUDGETS_PATH = path.join(import.meta.dirname, 'route-bundle-budgets.json');

const { values: options } = parseArgs({
  options: { base: { type: 'string' }, update: { type: 'boolean' } },
});

function run(cwd: string, command: string, ...args: string[]) {
  execFileSync(command, args, {
    cwd,
    env: { ...process.env, E2E_FIXTURES: '1' },
    stdio: ['ignore', 'ignore', 'inherit'],
  });
}

/** Compiles `commit` in a checkout of its own. Prerendering is left out: it changes no size. */
function statsAt(commit: string): RouteBundleStat[] {
  // /tmp on the CI runners is too small for a second checkout.
  const temporary = process.env.RUNNER_TEMP ?? tmpdir();
  const checkout = mkdtempSync(path.join(temporary, 'route-budgets-'));
  run(REPO, 'git', 'worktree', 'add', '--detach', checkout, commit);
  try {
    run(checkout, 'bun', 'install', '--frozen-lockfile', '--ignore-scripts');
    const app = path.join(checkout, 'packages/app');
    run(app, 'bun', 'next', 'build', '--turbopack', '--experimental-build-mode', 'compile');
    return parseRouteBundleStats(JSON.parse(readFileSync(path.join(checkout, STATS), 'utf8')));
  } finally {
    run(REPO, 'git', 'worktree', 'remove', '--force', checkout);
  }
}

if (!existsSync(STATS_PATH)) {
  console.error(`check-route-budgets: ${STATS_PATH} is missing. Run \`bun run build\` first.`);
  process.exit(1);
}
let stats;
try {
  stats = parseRouteBundleStats(JSON.parse(readFileSync(STATS_PATH, 'utf8')));
} catch (error) {
  console.error(`check-route-budgets: ${(error as Error).message}`);
  process.exit(1);
}
const budgets: RouteBudgets = JSON.parse(readFileSync(BUDGETS_PATH, 'utf8'));

if (options.update) {
  let updated;
  try {
    updated = updatedRouteBudgets(stats, budgets);
  } catch (error) {
    console.error(`check-route-budgets: ${(error as Error).message}`);
    process.exit(1);
  }
  writeFileSync(BUDGETS_PATH, `${JSON.stringify(updated, null, 2)}\n`);
  console.log(
    `check-route-budgets: ${Object.keys(updated.routes).length} route budgets set to their size + ${updated.tolerancePercent}%.`,
  );
  process.exit(0);
}

let report = checkRouteBudgets(stats, budgets);
if (report.errors.length > 0 && options.base) {
  report = checkRouteBudgets(stats, budgets, statsAt(options.base));
}
const { errors, crept, stale, slack } = report;

if (errors.length > 0) {
  console.error('check-route-budgets: first-load JS grew past the route budget:\n');
  for (const error of errors) console.error(`  ${error}`);
  console.error(
    [
      '',
      'Keep code a first render does not need out of the route (next/dynamic, import() on use).',
      'If the growth is intended, rebuild with E2E_FIXTURES=1, raise the budget with',
      '`bun run check:route-budgets --update` and say why in the PR.',
    ].join('\n'),
  );
}
if (stale.length > 0) {
  console.error('\ncheck-route-budgets: budgets name routes the build no longer has:\n');
  for (const route of stale) console.error(`  ${route}`);
  console.error('\nRemove them with `bun run check:route-budgets --update`.');
}
if (errors.length > 0 || stale.length > 0) process.exit(1);

if (crept.length > 0) {
  console.log(
    `check-route-budgets: ${crept.length} route(s) are over budget, but this change adds at most ${budgets.allowedGrowthBytes.toLocaleString('en-US')} B to each:`,
  );
  for (const line of crept) console.log(`  ${line}`);
}
if (slack.length > 0) {
  console.log(
    `check-route-budgets: ${slack.length} route(s) shrank below their budget. Ratchet down with \`bun run check:route-budgets --update\`:`,
  );
  for (const line of slack) console.log(`  ${line}`);
}
console.log(`check-route-budgets: OK, ${stats.length - crept.length} routes within budget.`);
