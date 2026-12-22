import { describe, expect, it } from 'bun:test';

import { getAllNews, type NewsEntry } from './news';
import { LOGO } from './entries/logos';
import { NEWS_SUBMISSIONS } from './entries/submissions';
import { newsFacets, newsLogos } from './news-facets';

const BASE: NewsEntry = {
  id: '2026-12-07-example',
  date: '2026-12-07',
  publishedAt: '2026-12-07T00:00:00Z',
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

describe('newsLogos', () => {
  it('pairs Rubin engine headlines with the same badge on snapshots and comparisons', () => {
    const entries = getAllNews();
    for (const [date, system, prefix, engine, badge] of [
      ['2026-10-08', 'vr200_dynamo-vllm', 'First', 'vLLM', LOGO.vllm],
      ['2026-11-13', 'vr200_dynamo-vllm', 'First', 'vLLM', LOGO.vllm],
      ['2026-12-03', 'vr200_dynamo-sglang', 'New', 'SGLang', LOGO.sglang],
      ['2026-12-07', 'vr200_dynamo-vllm', 'New', 'vLLM', LOGO.vllm],
    ] as const) {
      const entry = entries.find(
        (item) => item.date === date && (item.snapshot?.system ?? item.compare?.gpus[0]) === system,
      )!;
      expect(entry.en.title).toStartWith(`${prefix} ${engine} `);
      expect(entry.zh.title).toContain(engine);
      expect(newsLogos(entry)).toEqual({ src: LOGO.nvidia, badge });
    }
  });

  it('names TokenSpeed in both Vera Rubin headlines and pairs its mark with NVIDIA', () => {
    const entry = NEWS_SUBMISSIONS.find(
      (item) => item.date === '2026-11-26' && item.snapshot?.system === 'vr200_tokenspeed',
    )!;
    expect(entry.en.title).toBe('New TokenSpeed Vera Rubin NVL72 preview on Qwen3.8 Flash Next');
    expect(entry.zh.title).toContain('TokenSpeed');
    expect(newsLogos(entry)).toEqual({ src: LOGO.nvidia, badge: LOGO.tokenspeed });
  });

  it('shows the accelerator vendor large and the engine small, whatever logo the entry set', () => {
    const expected = { src: LOGO.nvidia, badge: LOGO.vllm };
    expect(newsLogos(vllmOnGb300(LOGO.nvidia))).toEqual(expected);
    expect(newsLogos(vllmOnGb300(LOGO.vllm))).toEqual(expected);
  });

  it('drops the engine mark when the entry spans several engines', () => {
    const twoEngines = vllmOnGb300(LOGO.vllm);
    twoEngines.compare = { ...twoEngines.compare!, gpus: ['gb300_dynamo-vllm', 'h100_sglang'] };
    expect(newsLogos(twoEngines)).toEqual({ src: LOGO.nvidia, badge: null });
  });

  it('keeps the entry logo when it spans several vendors or has no dashboard view', () => {
    const twoVendors = vllmOnGb300(LOGO.vllm);
    twoVendors.compare = { ...twoVendors.compare!, gpus: ['gb300_dynamo-vllm', 'mi355x_vllm'] };
    expect(newsLogos(twoVendors)).toEqual({ src: LOGO.vllm, badge: null });
    expect(newsLogos({ ...BASE, logo: LOGO.deepseek })).toEqual({
      src: LOGO.deepseek,
      badge: null,
    });
  });

  it('shows only the model maker, even for day-zero results on a single vendor', () => {
    const model: NewsEntry = { ...BASE, tag: 'new-model', logo: LOGO.kimi, accelerator: 'mi355x' };
    expect(newsLogos(model)).toEqual({ src: LOGO.kimi, badge: null });
    expect(newsLogos({ ...model, accelerator: undefined })).toEqual({
      src: LOGO.kimi,
      badge: null,
    });
  });

  it('keeps a vendor logo when the vendor made the model, without a second mark', () => {
    const model: NewsEntry = {
      ...vllmOnGb300(LOGO.nvidia),
      tag: 'new-model',
      accelerator: 'gb300',
    };
    expect(newsLogos(model)).toEqual({ src: LOGO.nvidia, badge: null });
    expect(newsFacets(model)).toEqual({ engines: ['vllm'], vendors: ['NVIDIA'] });
  });
});
