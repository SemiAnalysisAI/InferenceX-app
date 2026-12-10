import { describe, expect, it } from 'bun:test';

import { changedSymbols, checkCoChanges, type FileChange } from './co-change';

const modified = (path: string, symbols?: string[]): FileChange => ({
  status: 'M',
  path,
  symbols,
});

describe('checkCoChanges', () => {
  it('requires each companion file unless the rule id is allowed', () => {
    const pairs = [
      [
        'packages/app/src/components/calculator/interpolation.ts',
        '.claude/skills/write-inferencex-blog/iso_interactivity.py',
        'interpolation',
      ],
      [
        'packages/app/src/lib/compare/compare-ssr.ts',
        'packages/app/src/lib/compare/compare-ssr-zh.ts',
        'compare-zh',
      ],
      [
        'packages/app/src/lib/compare/compare-variant-ssr.ts',
        'packages/app/src/lib/compare/compare-variant-ssr-zh.ts',
        'compare-variant-zh',
      ],
    ];
    for (const [trigger, companion, id] of pairs) {
      const errors = checkCoChanges([modified(trigger)], []);
      expect(errors).toHaveLength(1);
      expect(errors[0]).toStartWith(`[${id}] ${trigger}`);
      expect(checkCoChanges([modified(trigger), modified(companion)], [])).toEqual([]);
      expect(checkCoChanges([modified(trigger)], [id])).toEqual([]);
      // Neither another rule's waiver nor another changed file stands in for the companion.
      const otherIds = pairs.map((pair) => pair[2]).filter((other) => other !== id);
      expect(checkCoChanges([modified(trigger), modified('README.md')], otherIds)).toHaveLength(1);
    }
    // A Chinese-only fix needs no English change.
    expect(
      checkCoChanges([modified('packages/app/src/lib/compare/compare-ssr-zh.ts')], []),
    ).toEqual([]);
  });

  it('rejects edits, deletions and renames of applied migrations but accepts new ones', () => {
    for (const dir of ['migrations', 'migrations-collectivex', 'migrations-operatorx']) {
      const path = `packages/db/${dir}/001_initial_schema.sql`;
      for (const status of ['M', 'D', 'T']) {
        expect(checkCoChanges([{ status, path }], [])).toHaveLength(1);
      }
      expect(checkCoChanges([{ status: 'A', path }], [])).toEqual([]);
    }
    expect(checkCoChanges([modified('packages/db/src/migrate.ts')], [])).toEqual([]);
  });

  it('fires the interpolation rule only for the mirrored declarations', () => {
    const before = [
      'const SLOPE_SCALE = 2;',
      '/** Steffen slopes. */',
      'export function monotoneSlopes(xs: number[]) { return xs.map((x) => x * SLOPE_SCALE); }',
      'export function getCostField() { return 1; }',
      'const PROPORTIONAL_TO_THROUGHPUT = { a: 1 };',
    ].join('\n');
    // Comments and layout, also inside a body, change no number.
    const comment = before
      .replace('Steffen slopes.', 'Monotone slopes.')
      .replace('{ return xs.map', '{\n  // scaled\n  return xs.map');
    const unrelated = before.replace('return 1;', 'return 2;');
    const mirrored = before.replace('{ a: 1 }', '{ a: 2 }');
    const helper = before.replace('SLOPE_SCALE = 2', 'SLOPE_SCALE = 3');
    const path = 'packages/app/src/components/calculator/interpolation.ts';
    expect(changedSymbols(path, before, comment)).toEqual([]);
    expect(changedSymbols(path, before, unrelated)).toEqual(['getCostField']);
    expect(changedSymbols(path, before, mirrored)).toEqual(['PROPORTIONAL_TO_THROUGHPUT']);
    // A constant the mirrored function reads changes the function too.
    expect(changedSymbols(path, before, helper)).toEqual(['SLOPE_SCALE', 'monotoneSlopes']);
    // So does a constant bound by destructuring.
    const destructured = before.replace(
      'const SLOPE_SCALE = 2;',
      'const [, { SLOPE_SCALE }] = [0, { SLOPE_SCALE: 2 }];',
    );
    expect(
      changedSymbols(path, destructured, destructured.replace('SLOPE_SCALE: 2', 'SLOPE_SCALE: 3')),
    ).toEqual(['SLOPE_SCALE', 'monotoneSlopes']);

    expect(checkCoChanges([modified(path, ['getCostField'])], [])).toEqual([]);
    expect(checkCoChanges([modified(path, ['monotoneSlopes'])], [])).toHaveLength(1);
  });
});
