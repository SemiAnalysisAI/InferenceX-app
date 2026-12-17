import { describe, expect, it } from 'bun:test';

import { HW_REGISTRY } from '@semianalysisai/inferencex-constants';
import { GET } from '@/app/social-card/[...path]/route';
import { getAllChipPages } from '@/lib/catalog/chip-pages';
import { getAllRankingPageEntries } from '@/lib/live-seo/rankings';
import { getAllRunPageEntries } from '@/lib/live-seo/run-pages';
import { PUBLIC_INFERENCE_MODEL_SLUGS } from '@/lib/routing/inference-model-slug';
import { useFeatureGatedModel } from '@/lib/testing/feature-gated-model';

import { catalogImage } from './catalog-cards';
import { socialCardForPath } from './social-pages';

describe('public catalog covers', () => {
  useFeatureGatedModel('GLM-5.3-Flash');

  it('keeps unreleased model details out of direct image requests', () => {
    expect(socialCardForPath('/infx/inference/glm-5-3-flash', 'zh')).toBeNull();
  });
});

describe('social card page descriptors', () => {
  it('redirects an older intro to the current version and rejects arbitrary overrides', async () => {
    const path = '/chips/h100';
    const card = socialCardForPath(path, 'en')!;
    const params = Promise.resolve({ path: ['en', 'chips', 'h100'] });
    const old = catalogImage(path, { ...card, intro: 'Hopper architecture' }).url;
    const current = catalogImage(path, card).url;
    const response = await GET(new Request(old), { params });
    expect(response.status).toBe(307);
    expect(new URL(response.headers.get('location')!, old).href).toBe(current);
    const invalid = await GET(new Request(`${current}&title=override`), { params });
    expect(invalid.status).toBe(404);
  });

  it('covers every public model and registered accelerator in both languages', () => {
    const paths = [
      ...PUBLIC_INFERENCE_MODEL_SLUGS.map(({ slug }) => `/infx/inference/${slug}`),
      ...Object.keys(HW_REGISTRY).map((key) => {
        const guide = getAllChipPages().find((page) => page.hwKey === key);
        return `/chips/${guide?.slug ?? key}`;
      }),
    ];
    for (const path of paths) {
      const en = socialCardForPath(path, 'en');
      const zh = socialCardForPath(path, 'zh');
      expect(en?.intro, path).toBeTruthy();
      expect(zh?.intro, path).toBeTruthy();
      expect(zh?.intro, path).not.toBe(en?.intro);
    }
  });

  it('distinguishes active parameter counts at prefill and decode from chip specs', () => {
    expect(socialCardForPath('/model/deepseek-v41-flash', 'en')?.intro).toContain(
      '8B active in prefill · 16B in decode',
    );
    expect(socialCardForPath('/chips/gb300-nvl72', 'zh')?.intro).toContain('单芯片 278 GB');
    expect(socialCardForPath('/chips/unknown-chip', 'zh')).toBeNull();
    expect(socialCardForPath('/infx/inference/glm-5-3', 'en')?.intro).not.toContain('40B');
  });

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
