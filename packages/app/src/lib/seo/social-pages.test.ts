import { describe, expect, it } from 'bun:test';

import { HW_REGISTRY } from '@semianalysisai/inferencex-constants';
import { GET } from '@/app/social-card/[...path]/route';
import { getAllChipVsPages } from '@/lib/catalog/chip-pages';
import { chipProfile } from '@/lib/catalog/chip-profiles';
import { getModelPageSlugs } from '@/lib/catalog/model-pages';
import { getLocalizedModelPage } from '@/lib/catalog/model-pages-zh';
import { isFeatureGatedModelPath } from '@/lib/routing/model-feature-visibility';
import { getAllRankingPageEntries } from '@/lib/live-seo/rankings';
import { getAllRunPageEntries } from '@/lib/live-seo/run-pages';
import { PUBLIC_INFERENCE_MODEL_SLUGS } from '@/lib/routing/inference-model-slug';
import { useFeatureGatedModel } from '@/lib/testing/feature-gated-model';

import { catalogImage } from './catalog-cards';
import { chipSocialMetadata } from './chip-meta';
import { socialCardForPath } from './social-pages';

function expectCatalogCover(path: string, enName: string, zhName = enName) {
  const en = socialCardForPath(path, 'en');
  const zh = socialCardForPath(path, 'zh');
  const nameField = path.startsWith('/infx/inference/') ? 'caption' : 'title';
  expect(en?.[nameField], path).toBe(enName);
  expect(zh?.[nameField], path).toBe(zhName);
  expect(en?.intro, path).toBeTruthy();
  expect(zh?.intro, path).toBeTruthy();
  expect(zh?.intro, path).not.toBe(en?.intro);
  for (const card of [en, zh]) {
    // Names can contain a model size or version. The intro describes the linked page.
    expect(card?.intro, path).not.toMatch(/\d[\d,.]*\s*(?:[BTKM]|GB|W|TB\/s)\b|\$\d/u);
  }
}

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

  it('matches every public model and chip cover to its page in both languages', () => {
    for (const { slug, seoName } of PUBLIC_INFERENCE_MODEL_SLUGS) {
      expectCatalogCover(`/infx/inference/${slug}`, seoName);
    }
    for (const slug of getModelPageSlugs()) {
      const path = `/model/${slug}`;
      if (isFeatureGatedModelPath(path)) continue;
      expectCatalogCover(
        path,
        getLocalizedModelPage(slug, 'en')!.meta.title,
        getLocalizedModelPage(slug, 'zh')!.meta.title,
      );
    }
    for (const { slug, a, b } of getAllChipVsPages()) {
      expectCatalogCover(`/chips/${slug}`, `${a.label} vs ${b.label}`);
    }
    for (const key of Object.keys(HW_REGISTRY)) {
      const { slug, title } = chipProfile(key)!;
      expectCatalogCover(`/chips/${slug}`, title);
    }
  });

  it('describes the page people will open and preserves official model names', () => {
    expect(socialCardForPath('/model/deepseek-v41-flash', 'en')?.intro).toContain('prefill');
    expect(socialCardForPath('/infx/inference/deepseek-v41-flash', 'en')?.intro).toContain('cost');
    expect(socialCardForPath('/infx/inference/llama-3-3-70b', 'en')?.caption).toContain('70B');
    expect(socialCardForPath('/chips/gb300-nvl72', 'zh')?.intro).toContain('推理');
    expect(socialCardForPath('/chips/unknown-chip', 'zh')).toBeNull();
  });

  it('keeps the spec and price search title out of compact chat previews', () => {
    const profile = chipProfile('gb300')!;
    const card = socialCardForPath(`/chips/${profile.slug}`, 'en')!;
    const { openGraph, twitter } = chipSocialMetadata(profile, 'en');
    for (const preview of [openGraph, twitter]) {
      expect(preview?.title).toBe(`${profile.title} | InferenceX`);
      expect(preview?.description).toBe(card.intro);
    }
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
