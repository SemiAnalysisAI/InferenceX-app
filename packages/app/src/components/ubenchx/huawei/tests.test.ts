import { describe, expect, it } from 'bun:test';
import { existsSync, readFileSync } from 'node:fs';
import path from 'node:path';

import { HUAWEI_RESULTS } from './results';
import {
  HUAWEI_DEFAULT_TEST,
  HUAWEI_ROUTE_PREFIX,
  HUAWEI_TEST_GROUPS,
  HUAWEI_TEST_SLUGS,
  HUAWEI_TESTS,
  huaweiTestPath,
} from './tests';

const APP_DIR = path.resolve(import.meta.dirname, '../../../app');
const REPOSITORY_ROOT = path.resolve(import.meta.dirname, '../../../../../..');

/** The slugs the menu lists under one section. */
const sectionOf = (group: string) =>
  HUAWEI_TESTS.filter((test) => test.group === group).map((test) => test.slug);

describe('Huawei test registry', () => {
  it('lists unique URL-safe slugs in known groups, in menu order', () => {
    expect(new Set(HUAWEI_TEST_SLUGS).size).toBe(HUAWEI_TESTS.length);
    for (const test of HUAWEI_TESTS) {
      expect(test.slug).toMatch(/^[a-z0-9]+(?:-[a-z0-9]+)*$/u);
      expect(HUAWEI_TEST_GROUPS).toContain(test.group);
    }
    const groupOrder = HUAWEI_TESTS.map((test) => HUAWEI_TEST_GROUPS.indexOf(test.group));
    expect(groupOrder).toEqual(groupOrder.toSorted((a, b) => a - b));
  });

  it('groups the menu into memory and compute, with the core profile under memory', () => {
    expect(HUAWEI_TEST_GROUPS).toEqual(['memory', 'compute']);
    expect(sectionOf('memory')).toContain('core-memory-profile');
  });

  it('opens the first test of the menu by default', () => {
    expect(HUAWEI_DEFAULT_TEST).toBe(HUAWEI_TESTS[0].slug);
    expect(huaweiTestPath(HUAWEI_DEFAULT_TEST)).toBe(
      `${HUAWEI_ROUTE_PREFIX}/${HUAWEI_DEFAULT_TEST}`,
    );
  });

  it('has an English page, a Chinese page and a row in the set’s docs for every test', () => {
    const docs = readFileSync(path.join(REPOSITORY_ROOT, 'docs/ubenchx-huawei.md'), 'utf8');
    for (const slug of HUAWEI_TEST_SLUGS) {
      const route = huaweiTestPath(slug);
      expect(existsSync(path.join(APP_DIR, `.${route}`, 'page.tsx'))).toBe(true);
      expect(existsSync(path.join(APP_DIR, 'zh', `.${route}`, 'page.tsx'))).toBe(true);
      expect(docs).toContain(`| \`${slug}\``);
    }
  });

  it('has one result per test, named for it, with its sources at a pinned commit', () => {
    expect(Object.keys(HUAWEI_RESULTS)).toEqual([...HUAWEI_TEST_SLUGS]);
    for (const slug of HUAWEI_TEST_SLUGS) {
      const result = HUAWEI_RESULTS[slug];
      expect(result.test).toBe(slug);
      expect(result.metadata.sources.length).toBeGreaterThan(0);
      for (const source of result.metadata.sources) {
        expect(source.commit).toMatch(/^[0-9a-f]{40}$/u);
        expect(source.sha256).toMatch(/^[0-9a-f]{64}$/u);
        expect(source.url).toBe(
          `https://github.com/${source.repository}/blob/${source.commit}/${source.path}`,
        );
      }
    }
  });
});
