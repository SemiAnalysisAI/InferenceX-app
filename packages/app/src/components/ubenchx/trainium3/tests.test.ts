import { describe, expect, it } from 'bun:test';
import { existsSync, readdirSync } from 'node:fs';
import path from 'node:path';

import {
  TRAINIUM3_DEFAULT_PAGE,
  TRAINIUM3_PAGE_SLUGS,
  TRAINIUM3_PAGES,
  TRAINIUM3_ROUTE_PREFIX,
  TRAINIUM3_TEST_GROUPS,
  TRAINIUM3_TEST_SLUGS,
  TRAINIUM3_TESTS,
  TRAINIUM3_UNLISTED_TESTS,
  trainium3MenuEntries,
  trainium3PagePath,
  trainium3PageTests,
  trainium3TestPath,
} from './tests';

const APP_DIR = path.resolve(import.meta.dirname, '../../../app');

describe('Trainium3 test registry', () => {
  it('lists unique URL-safe slugs in known groups, in the article’s order', () => {
    expect(new Set(TRAINIUM3_TEST_SLUGS).size).toBe(TRAINIUM3_TESTS.length);
    for (const test of TRAINIUM3_TESTS) {
      expect(test.slug).toMatch(/^[a-z0-9]+(?:-[a-z0-9]+)*$/u);
      expect(TRAINIUM3_TEST_GROUPS).toContain(test.group);
    }
    const groupOrder = TRAINIUM3_TESTS.map((test) => TRAINIUM3_TEST_GROUPS.indexOf(test.group));
    expect(groupOrder).toEqual(groupOrder.toSorted((a, b) => a - b));
  });

  it('has one page per group: memory, compute and communication', () => {
    expect(TRAINIUM3_TEST_GROUPS).toEqual(['memory', 'compute', 'communication']);
    expect(TRAINIUM3_PAGES.map((page) => page.group)).toEqual([...TRAINIUM3_TEST_GROUPS]);
    expect(TRAINIUM3_PAGE_SLUGS).toEqual([
      'memory-bandwidth',
      'compute-throughput',
      'communication-bandwidth',
    ]);
    for (const slug of TRAINIUM3_PAGE_SLUGS) expect(slug).toMatch(/^[a-z0-9]+(?:-[a-z0-9]+)*$/u);
    // A page and a view never share a slug: a view's slug is an anchor and an API test.
    for (const slug of TRAINIUM3_PAGE_SLUGS) expect(TRAINIUM3_TEST_SLUGS).not.toContain(slug);
  });

  it('draws the views of a group on its page, one after another', () => {
    expect(trainium3PageTests('memory-bandwidth')).toEqual([
      'hbm-bandwidth',
      'psum-sbuf-bandwidth',
    ]);
    // The tensor engine views and the transcendental functions.
    expect(trainium3PageTests('compute-throughput')).toEqual([
      'systolic-array',
      'matmul-performance',
      'power-throttling',
      'transcendental-functions',
    ]);
    // The collectives, the topology, and the topology's measurements as heatmaps.
    expect(trainium3PageTests('communication-bandwidth')).toEqual([
      'collectives',
      'topology',
      'heatmap',
    ]);
    // Every listed view is on exactly one page, and every page draws something.
    const drawn = TRAINIUM3_PAGE_SLUGS.flatMap(trainium3PageTests);
    expect(drawn).toEqual(
      TRAINIUM3_TESTS.filter((test) => !('unlisted' in test)).map((test) => test.slug),
    );
    for (const page of TRAINIUM3_PAGE_SLUGS)
      expect(trainium3PageTests(page).length).toBeGreaterThan(0);
  });

  it('lists only the three pages in the menu', () => {
    expect(trainium3MenuEntries()).toEqual([...TRAINIUM3_PAGE_SLUGS]);
    // The same menu on every page, whichever page it is drawn on.
    for (const page of TRAINIUM3_PAGE_SLUGS)
      expect(trainium3MenuEntries(page)).toEqual([...TRAINIUM3_PAGE_SLUGS]);
  });

  it('opens the first page of the menu by default', () => {
    expect(TRAINIUM3_DEFAULT_PAGE).toBe('memory-bandwidth');
    expect(TRAINIUM3_DEFAULT_PAGE).toBe(trainium3MenuEntries()[0]);
    expect(trainium3PagePath(TRAINIUM3_DEFAULT_PAGE)).toBe(
      `${TRAINIUM3_ROUTE_PREFIX}/memory-bandwidth`,
    );
  });

  it('leaves the intra-LNC view off the pages and keeps it as a page of its own and an API test', () => {
    expect(TRAINIUM3_UNLISTED_TESTS.map((test) => test.slug)).toEqual(['intra-lnc-communication']);
    // The Collectives view draws the intra-LNC measurement; the page and its result stay.
    expect(TRAINIUM3_TEST_SLUGS).toContain('intra-lnc-communication');
    expect(TRAINIUM3_TEST_SLUGS).not.toContain('intra-chip-collectives');
    for (const page of TRAINIUM3_PAGE_SLUGS)
      expect(trainium3PageTests(page)).not.toContain('intra-lnc-communication');
    // On its own page the selector still names it, after the three pages.
    expect(trainium3MenuEntries('intra-lnc-communication')).toEqual([
      ...TRAINIUM3_PAGE_SLUGS,
      'intra-lnc-communication',
    ]);
    expect(trainium3TestPath('intra-lnc-communication')).toBe(
      '/ubx/trainium3/intra-lnc-communication',
    );
  });

  it('finds a view at its section of its page', () => {
    expect(trainium3TestPath('hbm-bandwidth')).toBe(
      '/ubx/trainium3/memory-bandwidth#hbm-bandwidth',
    );
    expect(trainium3TestPath('power-throttling')).toBe(
      '/ubx/trainium3/compute-throughput#power-throttling',
    );
    expect(trainium3TestPath('heatmap')).toBe('/ubx/trainium3/communication-bandwidth#heatmap');
    for (const page of TRAINIUM3_PAGE_SLUGS)
      for (const slug of trainium3PageTests(page))
        expect(trainium3TestPath(slug)).toBe(`${trainium3PagePath(page)}#${slug}`);
  });

  it('has an English and a Chinese route for every menu entry, and for nothing else', () => {
    const routes = [
      ...TRAINIUM3_PAGE_SLUGS,
      ...TRAINIUM3_UNLISTED_TESTS.map((test) => test.slug),
    ].toSorted();
    for (const slug of routes) {
      const route = trainium3PagePath(slug);
      expect(existsSync(path.join(APP_DIR, `.${route}`, 'page.tsx'))).toBe(true);
      expect(existsSync(path.join(APP_DIR, 'zh', `.${route}`, 'page.tsx'))).toBe(true);
    }
    // A listed view has no route of its own.
    expect(readdirSync(path.join(APP_DIR, `.${TRAINIUM3_ROUTE_PREFIX}`)).toSorted()).toEqual(
      routes,
    );
    expect(readdirSync(path.join(APP_DIR, 'zh', `.${TRAINIUM3_ROUTE_PREFIX}`)).toSorted()).toEqual(
      routes,
    );
  });
});
