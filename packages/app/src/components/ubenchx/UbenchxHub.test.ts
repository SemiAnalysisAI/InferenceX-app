import { describe, expect, it } from 'bun:test';
import { existsSync } from 'node:fs';
import path from 'node:path';
import { NextRequest } from 'next/server';

import { GET } from '@/app/api/v1/views/ubenchx/route';

import { TRAINIUM3_DEFAULT_PAGE, trainium3PagePath } from './trainium3/tests';
import { UBENCHX_DEFAULT_SET, UBENCHX_SETS, UBENCHX_TESTS } from './UbenchxHub';

const APP_DIR = path.resolve(import.meta.dirname, '../../app');

describe('uBenchX benchmark sets', () => {
  it('lists the cross-hardware set first and by default, then one set per accelerator', () => {
    expect(UBENCHX_SETS.map((set) => set.key)).toEqual(['all', 'trainium3']);
    expect(UBENCHX_DEFAULT_SET).toBe('all');
    for (const set of UBENCHX_SETS) expect(set.key).toMatch(/^[a-z0-9]+(?:-[a-z0-9]+)*$/u);
  });

  it('opens each set on the first entry of its menu', () => {
    const paths = Object.fromEntries(UBENCHX_SETS.map((set) => [set.key, set.path]));
    expect(paths).toEqual({
      all: '/ubx/mem-bw',
      trainium3: '/ubx/trainium3/memory-bandwidth',
    });
    expect(paths.all).toBe(`/ubx/${UBENCHX_TESTS[0].slug}`);
    expect(paths.trainium3).toBe(trainium3PagePath(TRAINIUM3_DEFAULT_PAGE));
  });

  it('has an English and a Chinese page behind every set', () => {
    for (const set of UBENCHX_SETS) {
      expect(existsSync(path.join(APP_DIR, `.${set.path}`, 'page.tsx'))).toBe(true);
      expect(existsSync(path.join(APP_DIR, 'zh', `.${set.path}`, 'page.tsx'))).toBe(true);
    }
  });

  it('keeps an accelerator set under its own path, clear of the cross-hardware test slugs', () => {
    const crossHardwareSlugs: readonly string[] = UBENCHX_TESTS.map((test) => test.slug);
    for (const set of UBENCHX_SETS) {
      if (set.key === UBENCHX_DEFAULT_SET) continue;
      expect(set.path.startsWith(`/ubx/${set.key}/`)).toBe(true);
      expect(crossHardwareSlugs).not.toContain(set.key);
    }
  });

  it('names an accelerator set by its product name and leaves the cross-hardware name to the hub strings', () => {
    const labels = UBENCHX_SETS.map((set) => ('label' in set ? set.label : null));
    expect(labels).toEqual([null, 'Trainium3']);
  });

  it('uses keys that the read-only API accepts as its hardware parameter', async () => {
    for (const set of UBENCHX_SETS) {
      const response = await GET(
        new NextRequest(`http://localhost/api/v1/views/ubenchx?hardware=${set.key}`),
      );
      expect(response.status).toBe(200);
      const body = await response.json();
      expect(body.params.hardware).toBe(set.key);
    }
  });
});
