import { describe, expect, it } from 'bun:test';
import { existsSync } from 'node:fs';
import path from 'node:path';

import {
  TRAINIUM3_DEFAULT_TEST,
  TRAINIUM3_ROUTE_PREFIX,
  TRAINIUM3_TEST_GROUPS,
  TRAINIUM3_TEST_SLUGS,
  TRAINIUM3_TESTS,
  trainium3TestPath,
} from './tests';

const APP_DIR = path.resolve(import.meta.dirname, '../../../app');

describe('Trainium3 test registry', () => {
  it('lists unique URL-safe slugs in known groups, in menu order', () => {
    expect(new Set(TRAINIUM3_TEST_SLUGS).size).toBe(TRAINIUM3_TESTS.length);
    for (const test of TRAINIUM3_TESTS) {
      expect(test.slug).toMatch(/^[a-z0-9]+(?:-[a-z0-9]+)*$/u);
      expect(TRAINIUM3_TEST_GROUPS).toContain(test.group);
    }
    const groupOrder = TRAINIUM3_TESTS.map((test) => TRAINIUM3_TEST_GROUPS.indexOf(test.group));
    expect(groupOrder).toEqual(groupOrder.toSorted((a, b) => a - b));
  });

  it('opens the first test of the menu by default', () => {
    expect(TRAINIUM3_DEFAULT_TEST).toBe(TRAINIUM3_TESTS[0].slug);
    expect(trainium3TestPath(TRAINIUM3_DEFAULT_TEST)).toBe(
      `${TRAINIUM3_ROUTE_PREFIX}/${TRAINIUM3_TESTS[0].slug}`,
    );
  });

  it('has an English and a Chinese page for every test', () => {
    for (const slug of TRAINIUM3_TEST_SLUGS) {
      const route = trainium3TestPath(slug);
      expect(existsSync(path.join(APP_DIR, `.${route}`, 'page.tsx'))).toBe(true);
      expect(existsSync(path.join(APP_DIR, 'zh', `.${route}`, 'page.tsx'))).toBe(true);
    }
  });
});
