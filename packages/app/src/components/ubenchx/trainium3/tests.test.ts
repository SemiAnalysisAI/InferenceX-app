import { describe, expect, it } from 'bun:test';
import { existsSync } from 'node:fs';
import path from 'node:path';

import {
  TRAINIUM3_DEFAULT_TEST,
  TRAINIUM3_ROUTE_PREFIX,
  TRAINIUM3_TEST_GROUPS,
  TRAINIUM3_TEST_SLUGS,
  TRAINIUM3_TESTS,
  trainium3MenuTests,
  trainium3TestPath,
} from './tests';

const APP_DIR = path.resolve(import.meta.dirname, '../../../app');

/** The slugs the menu lists under one section. */
const sectionOf = (group: string) =>
  trainium3MenuTests()
    .filter((test) => test.group === group)
    .map((test) => test.slug);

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

  it('groups the menu into memory, compute and communication', () => {
    expect(TRAINIUM3_TEST_GROUPS).toEqual(['memory', 'compute', 'communication']);
    expect(sectionOf('memory')).toEqual(['hbm-bandwidth', 'psum-sbuf-bandwidth']);
    // The tensor engine views and the transcendental functions. The section opens on the matmul
    // measurements; the model that explains them follows.
    expect(sectionOf('compute')).toEqual([
      'matmul-performance',
      'systolic-array',
      'power-throttling',
      'transcendental-functions',
    ]);
    // The collectives, the topology, and the topology's measurements as heatmaps.
    expect(sectionOf('communication')).toEqual(['collectives', 'topology', 'heatmap']);
  });

  it('opens the first test of the menu by default', () => {
    expect(TRAINIUM3_DEFAULT_TEST).toBe(trainium3MenuTests()[0].slug);
    expect(TRAINIUM3_DEFAULT_TEST).toBe('hbm-bandwidth');
    expect(trainium3TestPath(TRAINIUM3_DEFAULT_TEST)).toBe(
      `${TRAINIUM3_ROUTE_PREFIX}/${TRAINIUM3_DEFAULT_TEST}`,
    );
  });

  it('leaves the intra-LNC view out of the menu and keeps it as a page and an API test', () => {
    const menu = trainium3MenuTests().map((test) => test.slug);
    expect(menu).toEqual([
      'hbm-bandwidth',
      'psum-sbuf-bandwidth',
      'matmul-performance',
      'systolic-array',
      'power-throttling',
      'transcendental-functions',
      'collectives',
      'topology',
      'heatmap',
    ]);
    // The same menu on every listed page, whichever page it is drawn on.
    for (const slug of menu)
      expect(trainium3MenuTests(slug).map((test) => test.slug)).toEqual(menu);
    // The Collectives view draws the intra-LNC measurement; the page and its result stay.
    expect(TRAINIUM3_TEST_SLUGS).toContain('intra-lnc-communication');
    expect(TRAINIUM3_TEST_SLUGS).not.toContain('intra-chip-collectives');
    // On its own page the selector still names it, in its place of the article's order.
    expect(trainium3MenuTests('intra-lnc-communication').map((test) => test.slug)).toEqual(
      TRAINIUM3_TEST_SLUGS,
    );
    // Every group of the menu still has a view.
    for (const group of TRAINIUM3_TEST_GROUPS)
      expect(trainium3MenuTests().some((test) => test.group === group)).toBe(true);
  });

  it('has an English and a Chinese page for every test', () => {
    for (const slug of TRAINIUM3_TEST_SLUGS) {
      const route = trainium3TestPath(slug);
      expect(existsSync(path.join(APP_DIR, `.${route}`, 'page.tsx'))).toBe(true);
      expect(existsSync(path.join(APP_DIR, 'zh', `.${route}`, 'page.tsx'))).toBe(true);
    }
  });
});
