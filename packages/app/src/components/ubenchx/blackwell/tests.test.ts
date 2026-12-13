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
    for (const test of BLACKWELL_TESTS) {
      expect(test.slug).toMatch(/^[a-z0-9]+(?:-[a-z0-9]+)*$/u);
      expect(BLACKWELL_TEST_GROUPS).toContain(test.group);
    }
    const groupOrder = BLACKWELL_TESTS.map((test) => BLACKWELL_TEST_GROUPS.indexOf(test.group));
    expect(groupOrder).toEqual(groupOrder.toSorted((a, b) => a - b));
  });

  it('groups the menu into memory and compute', () => {
    expect(BLACKWELL_TEST_GROUPS).toEqual(['memory', 'compute']);
    expect(sectionOf('memory')).toEqual(['async-copy', 'core-memory-profile']);
  });

  it('opens the first test of the menu by default', () => {
    expect(BLACKWELL_DEFAULT_TEST).toBe('async-copy');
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
    expect(Object.keys(BLACKWELL_RESULTS)).toEqual([...BLACKWELL_TEST_SLUGS]);
    for (const slug of BLACKWELL_TEST_SLUGS) {
      const result = BLACKWELL_RESULTS[slug];
      expect(result.test).toBe(slug);
      // The SM matrix was measured through InferenceX ubenchX and names no result file.
      if (slug === 'core-memory-profile') continue;
      expect(result.metadata.sources.length).toBeGreaterThan(0);
      for (const source of result.metadata.sources) {
        expect(source.repository).toBe('SemiAnalysisAI/microbench-blackwell');
        expect(source.commit).toBe('9a068d853d5c3676939eb46fe21ff6d6a2a4133b');
      }
    }
  });
});
