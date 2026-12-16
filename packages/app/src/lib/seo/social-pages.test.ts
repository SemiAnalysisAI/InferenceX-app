import { describe, expect, it } from 'bun:test';

import { getAllRankingPageEntries } from '@/lib/live-seo/rankings';
import { getAllRunPageEntries } from '@/lib/live-seo/run-pages';

import { socialCardForPath } from './social-pages';

describe('social card page descriptors', () => {
  it('keeps the homepage brand and localizes the featured inference card', () => {
    expect(socialCardForPath('/', 'en')).toMatchObject({
      art: 'home',
      title: 'AcceleratorX',
    });
    expect(socialCardForPath('/infx/inference/deepseek-v41-flash', 'zh')).toMatchObject({
      art: 'inference',
      title: 'InferenceX',
      caption: expect.stringContaining('DeepSeek'),
    });
    expect(socialCardForPath('/infx/inference', 'en')).toMatchObject({
      title: 'InferenceX',
      caption: 'AI inference benchmarks',
    });
    expect(socialCardForPath('/vgx/quality', 'zh')).toMatchObject({
      art: 'quality',
      title: 'VideoGenX',
      caption: '视频质量评分方法',
    });
  });

  it('uses validated published route registries for details and never echoes an unknown slug', () => {
    const ranking = getAllRankingPageEntries()[0];
    const run = getAllRunPageEntries()[0];
    expect(socialCardForPath(`/rankings/${ranking.slug}`, 'en')?.title).toContain(
      ranking.model.seoName,
    );
    expect(socialCardForPath(`/run/${run.slug}`, 'zh')?.title).toContain(run.chip.label);
    expect(socialCardForPath('/rankings/made-up-product', 'en')).toBeNull();
    expect(socialCardForPath('/infx/inference/made-up-product', 'en')).toBeNull();
  });

  it('distinguishes a Chinese operator benchmark from the per-layer model view', () => {
    expect(socialCardForPath('/opx/gemm', 'zh')?.caption).toBe('GEMM 吞吐量与延迟');
    expect(socialCardForPath('/opx/model', 'zh')?.caption).toBe('模型各层的算子耗时');
  });

  it('names uBenchX tests from known topics in both languages', () => {
    expect(socialCardForPath('/ubx/trainium3/hbm-bandwidth', 'en')).toMatchObject({
      title: 'uBenchX',
      caption: 'Trainium3 HBM bandwidth',
    });
    expect(socialCardForPath('/ubx/trainium3/hbm-bandwidth', 'zh')).toMatchObject({
      title: 'uBenchX',
      caption: 'Trainium3 HBM 带宽',
    });
    expect(socialCardForPath('/ubx/trainium3/random', 'en')).toBeNull();
  });
});
