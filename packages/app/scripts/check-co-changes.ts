#!/usr/bin/env bun
// Fails when a branch breaks a co-change rule in src/lib/testing/co-change.ts. Diffs the merge base
// of CO_CHANGE_BASE (default origin/main) and CO_CHANGE_HEAD (default HEAD). CO_CHANGE_ALLOW is a
// comma-separated label list; each `co-change/<id>` label waives that rule.
import { execFileSync } from 'node:child_process';
import path from 'node:path';

import {
  CO_CHANGE_RULES,
  changedSymbols,
  checkCoChanges,
  matchesPattern,
  topLevelDeclarations,
  type FileChange,
} from '../src/lib/testing/co-change';

const LABEL_PREFIX = 'co-change/';

// git prints paths relative to its working directory, and the rules are written from the repo root.
const repo = path.resolve(import.meta.dirname, '../../..');
function git(args: readonly string[]): string {
  return execFileSync('git', args, { cwd: repo, encoding: 'utf8', maxBuffer: 64 * 1024 * 1024 });
}

const base = process.env.CO_CHANGE_BASE || 'origin/main';
const head = process.env.CO_CHANGE_HEAD || 'HEAD';
const mergeBase = git(['merge-base', base, head]).trim();

const symbolTriggers = new Map(
  CO_CHANGE_RULES.flatMap((rule) => rule.when)
    .filter((trigger) => typeof trigger !== 'string')
    .map((trigger) => [trigger.path, trigger.symbols]),
);

const fields = git(['diff', '--name-status', '-z', '--no-renames', mergeBase, head]).split('\0');
const changes: FileChange[] = [];
for (let index = 0; index + 1 < fields.length; index += 2) {
  const [status, file] = [fields[index][0], fields[index + 1]];
  const symbols = symbolTriggers.has(file)
    ? changedSymbols(
        file,
        status === 'A' ? '' : git(['show', `${mergeBase}:${file}`]),
        status === 'D' ? '' : git(['show', `${head}:${file}`]),
      )
    : undefined;
  changes.push({ status, path: file, symbols });
}

// GitHub label names are unique without regard to case, so the match ignores it too.
const labels = (process.env.CO_CHANGE_ALLOW ?? '')
  .split(',')
  .map((label) => label.trim().toLowerCase());
const allow = labels
  .filter((label) => label.startsWith(LABEL_PREFIX))
  .map((label) => label.slice(LABEL_PREFIX.length));
const ruleIds = new Set(CO_CHANGE_RULES.map((rule) => rule.id));
for (const id of allow) {
  if (!ruleIds.has(id)) console.warn(`check-co-changes: ${LABEL_PREFIX}${id} names no rule.`);
}

// A renamed file or declaration would silently retire its rule, so every reference must resolve.
const headFiles = git(['ls-tree', '-r', '--name-only', '-z', head]).split('\0');
const stale: string[] = [];
for (const rule of CO_CHANGE_RULES) {
  const patterns = [
    ...rule.when.map((trigger) => (typeof trigger === 'string' ? trigger : trigger.path)),
    ...(rule.requires ? [rule.requires] : []),
  ];
  for (const pattern of patterns) {
    if (!headFiles.some((file) => matchesPattern(pattern, file))) {
      stale.push(`[${rule.id}] ${pattern} matches no file`);
    }
  }
}
for (const [file, symbols] of symbolTriggers) {
  if (!headFiles.includes(file)) continue;
  const declarations = topLevelDeclarations(file, git(['show', `${head}:${file}`]));
  for (const symbol of symbols.filter((name) => !declarations.has(name))) {
    stale.push(`${file} no longer declares ${symbol}`);
  }
}

const errors = checkCoChanges(changes, allow);
for (const error of errors) console.error(error);
if (errors.length > 0) {
  console.error(
    `\ncheck-co-changes: make the companion change, or add the ${LABEL_PREFIX}<id> label when the rule does not apply.`,
  );
}
if (stale.length > 0) {
  console.error('\ncheck-co-changes: update CO_CHANGE_RULES in src/lib/testing/co-change.ts:');
  for (const line of stale) console.error(`  ${line}`);
}
if (errors.length > 0 || stale.length > 0) process.exit(1);
console.log(
  `check-co-changes: OK (${changes.length} changed file(s) since ${mergeBase.slice(0, 9)})`,
);
