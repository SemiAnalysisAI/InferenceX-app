import { describe, expect, it } from 'bun:test';
import { existsSync, readFileSync, readdirSync } from 'node:fs';
import path from 'node:path';
import { NextRequest } from 'next/server';

import { GET } from '@/app/api/v1/views/ubenchx/route';

import { BLACKWELL_DEFAULT_TEST, BLACKWELL_TEST_SLUGS, blackwellTestPath } from './blackwell/tests';
import { HUAWEI_DEFAULT_TEST, HUAWEI_TEST_SLUGS, huaweiTestPath } from './huawei/tests';
import { RUBIN_DEFAULT_TEST, rubinTestPath } from './rubin/tests';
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
  it('lists one set per accelerator, Rubin first, then the cross-hardware set, the default for a page naming none', () => {
    expect(UBENCHX_SETS.map((set) => set.key)).toEqual([
      'rubin',
      'trainium3',
      'blackwell',
      'huawei',
      'all',
    ]);
    expect(UBENCHX_DEFAULT_SET).toBe('all');
    for (const set of UBENCHX_SETS) expect(set.key).toMatch(/^[a-z0-9]+(?:-[a-z0-9]+)*$/u);
  });

  it('opens each set on its first microbenchmark', () => {
    const paths = Object.fromEntries(UBENCHX_SETS.map((set) => [set.key, set.path]));
    expect(paths).toEqual({
      all: '/ubx/mem-bw',
      trainium3: '/ubx/trainium3/matmul-performance',
      blackwell: '/ubx/blackwell/async-copy-vs-tma',
      rubin: '/ubx/rubin/mma-best-k',
      huawei: '/ubx/huawei/concurrent-pointer-chases',
    });
    expect(paths.all).toBe(`/ubx/${UBENCHX_TESTS[0].slug}`);
    expect(paths.trainium3).toBe(trainium3TestPath(TRAINIUM3_DEFAULT_TEST));
    expect(paths.blackwell).toBe(blackwellTestPath(BLACKWELL_DEFAULT_TEST));
    expect(paths.huawei).toBe(huaweiTestPath(HUAWEI_DEFAULT_TEST));
  });

  it('links the header straight to the view /ubx opens, the first Rubin view', () => {
    // The header spells the path out so it does not load the Rubin registry; keep the two in step.
    const header = readFileSync(path.resolve(APP_DIR, '../components/header/header.tsx'), 'utf8');
    expect(rubinTestPath(RUBIN_DEFAULT_TEST)).toBe('/ubx/rubin/mma-best-k');
    expect(header).toContain(`path: '${rubinTestPath(RUBIN_DEFAULT_TEST)}'`);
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
    expect(labels).toEqual(['Rubin SM107', 'Trainium3', 'Blackwell SM100', 'Ascend 950PR', null]);
  });

  it('puts its maker’s logo on the button of an accelerator set, and none on the cross-hardware one', () => {
    const logos = UBENCHX_SETS.map((set) => ('logo' in set ? set.logo : null));
    expect(logos).toEqual([
      {
        light: 'nvidia.svg',
        dark: 'nvidia-dark.svg',
        // NVIDIA green reads on a light and on a dark surface.
        selected: { light: 'nvidia-color.svg', dark: 'nvidia-color.svg' },
      },
      'amazon-color.svg',
      {
        light: 'nvidia.svg',
        dark: 'nvidia-dark.svg',
        selected: { light: 'nvidia-color.svg', dark: 'nvidia-color.svg' },
      },
      // Huawei's mark is plain until the set is selected, then red on both surfaces.
      {
        light: 'huawei.svg',
        dark: 'huawei-dark.svg',
        selected: { light: 'huawei-color.svg', dark: 'huawei-color.svg' },
      },
      null,
    ]);
    // Every file is the site's own.
    for (const logo of logos)
      for (const file of typeof logo === 'string'
        ? [logo]
        : logo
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

  it('uses the square Amazon mark and keeps retired AWS artwork out of the logo catalog', () => {
    const mark = readLogo('amazon-color.svg');
    expect(mark).toContain('viewBox="0 0 24 24"');
    expect(mark).toContain('fill="#FF9900"');
    expect(readdirSync(LOGO_DIR).filter((file) => /^aws[.-]/iu.test(file))).toEqual([]);
  });

  it('shows the Ascend 950PR logo plain until the set is selected: the red mark in the ink of its surface', () => {
    const red = readLogo('huawei-color.svg');
    expect(red.match(/fill="[^"]+"/gu)).toEqual(['fill="#FF0000"']);
    // The same drawing in the plain light and dark inks.
    expect(readLogo('huawei.svg')).toBe(red.replace('#FF0000', '#161D26'));
    expect(readLogo('huawei-dark.svg')).toBe(red.replace('#FF0000', '#FFFFFF'));
  });

  it('keeps each core memory-access profile under its hardware’s set, not the cross-hardware one', () => {
    expect(UBENCHX_TESTS.map((test) => test.slug)).toEqual(['mem-bw', 'tpc-skyline']);
    expect(HUAWEI_TEST_SLUGS).toContain('core-memory-profile');
    // The B200 SM matrix is part of the Blackwell TPC Skyline page, not a menu entry of its own.
    expect(BLACKWELL_TEST_SLUGS).toContain('tpc-skyline');
    expect(BLACKWELL_TEST_SLUGS as readonly string[]).not.toContain('core-memory-profile');
    // Blackwell still opens on its first view.
    expect(BLACKWELL_DEFAULT_TEST).toBe('async-copy-vs-tma');
    // The pages that used to show the profiles stay as redirects.
    for (const legacy of ['core-memory-profiles', 'sm-l2-distance'])
      for (const locale of ['', 'zh'])
        expect(
          readFileSync(path.join(APP_DIR, locale, 'ubx', legacy, 'page.tsx'), 'utf8'),
        ).toContain('permanentRedirect(');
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
