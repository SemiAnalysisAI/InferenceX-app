import { describe, expect, it, mock } from 'bun:test';

import {
  HW_REGISTRY,
  MODEL_REGISTRY,
  MODELS_WITHOUT_RESULTS,
  type ModelName,
  SITE_URL,
} from '@semianalysisai/inferencex-constants';

import { getLocalizedModelPage } from '@/lib/catalog/model-pages-zh';

const hardwareBySlug = new Map<string, Set<string>>([
  ['deepseek-r1', new Set(['h100', 'mi355x', 'b200'])],
  ['kimi-k3', new Set()],
]);

mock.module('@/lib/compare/compare-availability', () => ({
  getHardwareByModelSlug: () => Promise.resolve(hardwareBySlug),
}));

mock.module('@/lib/cache/api-cache', () => ({
  cachedDerivedData: <T>(fn: () => Promise<T>) => fn,
}));

// Imported after mock.module so the measured-hardware reader is built from the mocked cachedDerivedData.
const { modelDetailMetadata, modelIndexMetadata } =
  await import('@/lib/catalog/model-page-metadata');

describe('model page metadata locale pairing', () => {
  it('pairs the English and Chinese index canonicals and hreflang values', () => {
    const enIndexMetadata = modelIndexMetadata('en');
    const zhIndexMetadata = modelIndexMetadata('zh');
    expect(enIndexMetadata.alternates).toEqual({
      canonical: `${SITE_URL}/model`,
      languages: {
        en: `${SITE_URL}/model`,
        'zh-CN': `${SITE_URL}/zh/model`,
        'x-default': `${SITE_URL}/model`,
      },
    });
    expect(zhIndexMetadata.alternates).toEqual({
      canonical: `${SITE_URL}/zh/model`,
      languages: enIndexMetadata.alternates?.languages,
    });
    expect(zhIndexMetadata.openGraph).toMatchObject({
      locale: 'zh_CN',
      url: `${SITE_URL}/zh/model`,
    });
    expect(zhIndexMetadata.title).toEqual({
      absolute: '模型架构：各模型的 MoE 架构、注意力机制与评估结果 | InferenceX',
    });
    expect(zhIndexMetadata.openGraph).toMatchObject({
      title: '模型架构：各模型的 MoE 架构、注意力机制与评估结果',
    });
  });

  it('keeps model facts in search and describes the guide in both social previews', async () => {
    const en = await modelDetailMetadata('deepseek-r1', 'en');
    const zh = await modelDetailMetadata('deepseek-r1', 'zh');

    expect(en.alternates).toEqual({
      canonical: `${SITE_URL}/model/deepseek-r1`,
      languages: {
        en: `${SITE_URL}/model/deepseek-r1`,
        'zh-CN': `${SITE_URL}/zh/model/deepseek-r1`,
        'x-default': `${SITE_URL}/model/deepseek-r1`,
      },
    });
    expect(zh.alternates).toEqual({
      canonical: `${SITE_URL}/zh/model/deepseek-r1`,
      languages: en.alternates?.languages,
    });
    expect(en.title).toEqual({
      absolute: 'DeepSeek R1 0528 — Architecture, Evals & Inference Performance | InferenceX',
    });
    expect(zh.title).toEqual({
      absolute: 'DeepSeek R1 0528：架构、评估与推理性能 | InferenceX',
    });
    expect(zh.description).toContain('671B');
    expect(en.description).toBe(
      `DeepSeek R1 0528: 671B / 37B active, 164K context. Measured tok/s and $/M tok on ${HW_REGISTRY.b200.label}, ${HW_REGISTRY.mi355x.label} and ${HW_REGISTRY.h100.label}, plus architecture and evals.`,
    );
    expect(zh.description).toContain(`${HW_REGISTRY.b200.label}、`);
    expect(en.openGraph?.description).toBe('How it learned to reason');
    expect(en.twitter?.description).toBe(en.openGraph?.description);
    expect(zh.twitter?.description).toBe(zh.openGraph?.description);
    expect(zh.openGraph).toMatchObject({
      description: '模型如何学会推理',
      locale: 'zh_CN',
      url: `${SITE_URL}/zh/model/deepseek-r1`,
    });
  });
});

describe('model detail metadata without measured chips', () => {
  it('keeps the spec lead and omits the chip list', async () => {
    const en = await modelDetailMetadata('kimi-k3', 'en');
    expect(en.description).toMatch(/^Kimi K3: 2\.8T \/ 104B active, 1M context\. /u);
    expect(en.description).not.toContain('Measured');
  });

  it('promises only the architecture for a model without results', async () => {
    for (const name of MODELS_WITHOUT_RESULTS) {
      const { slug } = MODEL_REGISTRY[name as ModelName];
      for (const [locale, suffix] of [
        ['en', ' — Model Architecture'],
        ['zh', '：模型架构'],
      ] as const) {
        const { meta } = getLocalizedModelPage(slug, locale)!;
        const { title, description } = await modelDetailMetadata(slug, locale);
        expect(title).toEqual({ absolute: `${meta.title}${suffix} | InferenceX` });
        expect(description).toBe(meta.description);
      }
    }
  });

  it('names the chips of a listed model as soon as it has results', async () => {
    for (const name of MODELS_WITHOUT_RESULTS) {
      const { slug } = MODEL_REGISTRY[name as ModelName];
      hardwareBySlug.set(slug, new Set(['b200']));
      const { title, description } = await modelDetailMetadata(slug, 'en');
      hardwareBySlug.delete(slug);
      expect(title).toEqual({ absolute: expect.stringContaining('Inference Performance') });
      expect(description).toContain(`Measured tok/s and $/M tok on ${HW_REGISTRY.b200.label}`);
    }
  });
});
