import { describe, expect, it } from 'bun:test';
import { existsSync, readFileSync } from 'node:fs';
import path from 'node:path';
import { NextRequest } from 'next/server';

import { GET } from '@/app/api/v1/views/ubenchx/route';

import { BLACKWELL_DEFAULT_TEST, blackwellTestPath } from './blackwell/tests';
import { TRAINIUM3_DEFAULT_TEST, trainium3TestPath } from './trainium3/tests';
import { UBENCHX_DEFAULT_SET, UBENCHX_SETS, UBENCHX_TESTS } from './UbenchxHub';

const APP_DIR = path.resolve(import.meta.dirname, '../../app');
const LOGO_DIR = path.resolve(APP_DIR, '../../public/logos');

const readLogo = (file: string) => readFileSync(path.join(LOGO_DIR, file), 'utf8').trim();

/** The paths of a logo file, in drawing order: each one's fill and outline. */
const logoPaths = (svg: string) =>
  [...svg.matchAll(/<path(?<attrs>[^>]*) d="(?<d>[^"]+)"/gu)].map((match) => ({
    fill: /fill="(?<fill>[^"]+)"/u.exec(match.groups!.attrs)?.groups?.fill,
    d: match.groups!.d,
  }));

describe('uBenchX benchmark sets', () => {
  it('lists the cross-hardware set first and by default, then one set per accelerator', () => {
    expect(UBENCHX_SETS.map((set) => set.key)).toEqual(['all', 'trainium3', 'blackwell']);
    expect(UBENCHX_DEFAULT_SET).toBe('all');
    for (const set of UBENCHX_SETS) expect(set.key).toMatch(/^[a-z0-9]+(?:-[a-z0-9]+)*$/u);
  });

  it('opens each set on its first microbenchmark', () => {
    const paths = Object.fromEntries(UBENCHX_SETS.map((set) => [set.key, set.path]));
    expect(paths).toEqual({
      all: '/ubx/mem-bw',
      trainium3: '/ubx/trainium3/hbm-bandwidth',
      blackwell: '/ubx/blackwell/async-copy-vs-tma',
    });
    expect(paths.all).toBe(`/ubx/${UBENCHX_TESTS[0].slug}`);
    expect(paths.trainium3).toBe(trainium3TestPath(TRAINIUM3_DEFAULT_TEST));
    expect(paths.blackwell).toBe(blackwellTestPath(BLACKWELL_DEFAULT_TEST));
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
    expect(labels).toEqual([null, 'Trainium3', 'Blackwell']);
  });

  it('puts its maker’s logo on the button of an accelerator set, and none on the cross-hardware one', () => {
    const logos = UBENCHX_SETS.map((set) => ('logo' in set ? set.logo : null));
    expect(logos).toEqual([
      null,
      {
        light: 'aws.svg',
        dark: 'aws-dark.svg',
        selected: { light: 'aws-color.svg', dark: 'aws-color-dark.svg' },
      },
      {
        light: 'nvidia.svg',
        dark: 'nvidia-dark.svg',
        // NVIDIA green reads on a light and on a dark surface.
        selected: { light: 'nvidia-color.svg', dark: 'nvidia-color.svg' },
      },
    ]);
    // Every file is the site's own.
    for (const logo of logos)
      for (const file of logo
        ? [logo.light, logo.dark, logo.selected.light, logo.selected.dark]
        : [])
        expect(existsSync(path.join(LOGO_DIR, file))).toBe(true);
  });

  it('shows the Blackwell logo as the plain NVIDIA mark, and in NVIDIA green once selected', () => {
    const [plain] = logoPaths(readLogo('nvidia.svg'));
    for (const [file, ink] of [
      // Black on a light surface and white on a dark one until the set is chosen.
      ['nvidia.svg', '#000000'],
      ['nvidia-dark.svg', '#FFFFFF'],
      ['nvidia-color.svg', '#76B900'],
    ] as const) {
      const svg = readLogo(file);
      // One ink per file, on the same drawing.
      expect(svg.match(/fill="[^"]+"/gu)).toEqual([`fill="${ink}"`]);
      expect(logoPaths(svg).map((drawn) => drawn.d)).toEqual([plain.d]);
    }
  });

  it('shows the selected Trainium3 logo in Amazon colors: the plain logo with an orange smile', () => {
    const plain = logoPaths(readLogo('aws.svg'));
    expect(plain).toHaveLength(1);
    for (const [file, ink] of [
      ['aws-color.svg', '#161D26'],
      ['aws-color-dark.svg', '#FFFFFF'],
    ] as const) {
      const [letters, smile] = logoPaths(readLogo(file));
      // The letters keep the plain logo's ink for that surface; the smile is Amazon orange.
      expect(letters.fill).toBe(ink);
      expect(smile.fill).toBe('#FF9900');
      // The same drawing as the plain logo: its smile subpaths, then its letters.
      expect(smile.d + letters.d).toBe(plain[0].d);
      // The smile is the two subpaths under the letters.
      expect(smile.d.match(/M/gu)).toHaveLength(2);
    }
    expect(readLogo('aws.svg')).toContain('fill="#161D26"');
    expect(readLogo('aws-dark.svg')).toContain('fill="#FFFFFF"');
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
