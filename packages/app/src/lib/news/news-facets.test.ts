import { describe, expect, it } from 'bun:test';

import type { NewsEntry } from './news';
import { LOGO } from './entries/logos';
import { newsFacets, newsLogoBadge } from './news-facets';

const BASE: NewsEntry = {
  id: '2026-12-07-example',
  date: '2026-12-07',
  tag: 'results',
  logo: '/logos/nvidia-color.svg',
  en: { title: '', summary: '' },
  zh: { title: '', summary: '' },
};

describe('newsFacets', () => {
  it('reads the engine under orchestration, offload and MTP suffixes', () => {
    const facets = newsFacets({
      ...BASE,
      compare: {
        model: 'DeepSeek-R1-0528',
        precision: 'fp4',
        gpus: ['gb300_dynamo-vllm', 'mi355x_mori-sglang', 'b200_tilert_mtp'],
        before: '2026-12-01',
        after: '2026-12-07',
      },
    });
    expect(facets.engines.toSorted()).toEqual(['sglang', 'tilert', 'vllm']);
    expect(facets.vendors.toSorted()).toEqual(['AMD', 'NVIDIA']);
  });

  it('features only the snapshot system, not the chips pinned beside it', () => {
    const facets = newsFacets({
      ...BASE,
      snapshot: {
        model: 'DeepSeek-R1-0528',
        precision: 'fp4',
        date: '2026-12-07',
        system: 'tpuv7_vllm',
        pinned: ['mi355x_sglang', 'gb300_tokenspeed'],
      },
    });
    expect(facets).toEqual({ engines: ['vllm'], vendors: ['Google'] });
  });

  it('features nothing for an entry without a dashboard view', () => {
    expect(newsFacets({ ...BASE, href: '/blog/example' })).toEqual({ engines: [], vendors: [] });
  });
});

const vllmOnGb300 = (logo: string): NewsEntry => ({
  ...BASE,
  logo,
  compare: {
    model: 'DeepSeek-V4.1-Flash',
    precision: 'fp4',
    gpus: ['gb300_dynamo-vllm'],
    before: '2026-10-20',
    after: '2026-11-20',
  },
});

describe('newsLogoBadge', () => {
  it('adds the engine beside a chip vendor logo and the vendor beside an engine logo', () => {
    expect(newsLogoBadge(vllmOnGb300(LOGO.nvidia))).toBe(LOGO.vllm);
    expect(newsLogoBadge(vllmOnGb300(LOGO.vllm))).toBe(LOGO.nvidia);
  });

  it('adds nothing when the entry spans several engines or uses another logo', () => {
    expect(newsLogoBadge(vllmOnGb300(LOGO.semianalysis))).toBeNull();
    const twoEngines = vllmOnGb300(LOGO.nvidia);
    twoEngines.compare = { ...twoEngines.compare!, gpus: ['gb300_dynamo-vllm', 'h100_sglang'] };
    expect(newsLogoBadge(twoEngines)).toBeNull();
  });
});
