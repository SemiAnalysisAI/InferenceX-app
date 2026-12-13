import { describe, expect, it } from 'bun:test';

import type { NewsEntry } from './news';
import { newsFacets } from './news-facets';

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
