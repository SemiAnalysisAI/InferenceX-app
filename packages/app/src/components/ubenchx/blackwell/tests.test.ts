import { describe, expect, it } from 'bun:test';
import { existsSync } from 'node:fs';
import path from 'node:path';

import { BLACKWELL_RESULTS } from './results';
import {
  BLACKWELL_DEFAULT_TEST,
  BLACKWELL_ROUTE_PREFIX,
  BLACKWELL_TEST_GROUPS,
  BLACKWELL_TEST_SLUGS,
  BLACKWELL_TESTS,
  blackwellTestPath,
} from './tests';

const APP_DIR = path.resolve(import.meta.dirname, '../../../app');
const REPOSITORY_ROOT = path.resolve(import.meta.dirname, '../../../../../..');

/** The slugs the menu lists under one section. */
const sectionOf = (group: string) =>
  BLACKWELL_TESTS.filter((test) => test.group === group).map((test) => test.slug);

describe('Blackwell test registry', () => {
  it('lists unique URL-safe slugs in known groups, in menu order', () => {
    expect(new Set(BLACKWELL_TEST_SLUGS).size).toBe(BLACKWELL_TESTS.length);
    const groups: readonly (string | null)[] = BLACKWELL_TEST_GROUPS;
    for (const test of BLACKWELL_TESTS) {
      expect(test.slug).toMatch(/^[a-z0-9]+(?:-[a-z0-9]+)*$/u);
      if (test.group !== null) expect(groups).toContain(test.group);
    }
    // The sections in their order, then the views that stand on their own.
    const groupOrder = BLACKWELL_TESTS.map((test) =>
      test.group === null ? groups.length : groups.indexOf(test.group),
    );
    expect(groupOrder).toEqual(groupOrder.toSorted((a, b) => a - b));
  });

  it('groups the menu into the memory subsystem and compute, with TPC Skyline and the core memory-access profile on their own after them', () => {
    expect(BLACKWELL_TEST_GROUPS).toEqual(['memory', 'compute']);
    expect(sectionOf('memory')).toEqual([
      'async-copy-vs-tma',
      'async-copy',
      'tma',
      'tma-multicast',
    ]);
    expect(sectionOf('compute')).toEqual(['mma', 'mma-in-flight']);
    expect(BLACKWELL_TESTS.filter((test) => test.group === null).map((test) => test.slug)).toEqual([
      'tpc-skyline',
      'core-memory-profile',
    ]);
    expect(BLACKWELL_TEST_SLUGS.slice(-2)).toEqual(['tpc-skyline', 'core-memory-profile']);
  });

  it('opens the first test of the menu by default', () => {
    expect(BLACKWELL_DEFAULT_TEST).toBe('async-copy-vs-tma');
    expect(blackwellTestPath(BLACKWELL_DEFAULT_TEST)).toBe(
      `${BLACKWELL_ROUTE_PREFIX}/${BLACKWELL_DEFAULT_TEST}`,
    );
  });

  it('has an English page, a Chinese page and a docs page for every test', () => {
    for (const slug of BLACKWELL_TEST_SLUGS) {
      const route = blackwellTestPath(slug);
      expect(existsSync(path.join(APP_DIR, `.${route}`, 'page.tsx'))).toBe(true);
      expect(existsSync(path.join(APP_DIR, 'zh', `.${route}`, 'page.tsx'))).toBe(true);
      expect(existsSync(path.join(REPOSITORY_ROOT, 'docs/ubenchx-blackwell', `${slug}.md`))).toBe(
        true,
      );
    }
  });

  it('has one result per test, named for it, from the pinned microbench-blackwell commit', () => {
    expect(Object.keys(BLACKWELL_RESULTS).toSorted()).toEqual(BLACKWELL_TEST_SLUGS.toSorted());
    for (const slug of BLACKWELL_TEST_SLUGS) {
      expect(BLACKWELL_RESULTS[slug].test).toBe(slug);
      // TPC Skyline is the app's own measurement, checked below.
      if (slug === 'tpc-skyline') continue;
      const result = BLACKWELL_RESULTS[slug];
      // The SM matrix was measured through InferenceX ubenchX and names no result file.
      if (slug === 'core-memory-profile') continue;
      expect(result.metadata.sources.length).toBeGreaterThan(0);
      for (const source of result.metadata.sources) {
        expect(source.repository).toBe('SemiAnalysisAI/microbench-blackwell');
        expect(source.commit).toBe('9a068d853d5c3676939eb46fe21ff6d6a2a4133b');
      }
    }
  });

  it('gives TPC Skyline a table and a heatmap that name their own sources', () => {
    const { tpcSkyline, smL2Distance } = BLACKWELL_RESULTS['tpc-skyline'];
    expect(tpcSkyline.gpus.length).toBeGreaterThan(0);
    expect(smL2Distance.gpus.length).toBeGreaterThan(0);
    for (const entry of [...tpcSkyline.gpus, ...smL2Distance.gpus])
      expect(entry.metadata.sourceUrl).toMatch(/^https:\/\/github\.com\/SemiAnalysisAI\//u);
  });
});
