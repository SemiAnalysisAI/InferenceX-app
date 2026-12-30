// @test-environment jsdom
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { describe, expect, it, mock } from 'bun:test';
import type { ReactElement } from 'react';

import {
  MODEL_REGISTRY,
  MODELS_WITHOUT_RESULTS,
  type ModelName,
} from '@semianalysisai/inferencex-constants';

import ModelPage from '@/app/model/[slug]/page';
import RankingPage from '@/app/rankings/[slug]/page';
import RunPage from '@/app/run/[slug]/page';
import ZhModelPage from '@/app/zh/model/[slug]/page';
import ZhRankingPage from '@/app/zh/rankings/[slug]/page';
import ZhRunPage from '@/app/zh/run/[slug]/page';
import ModelDetailContent from '@/components/model/ModelDetailContent';
import { chipProfile } from '@/lib/catalog/chip-profiles';
import { getModelPageSlugs } from '@/lib/catalog/model-pages';
import { getLocalizedModelPage } from '@/lib/catalog/model-pages-zh';
import { getRankingPageEntry } from '@/lib/live-seo/rankings';
import { INFERENCE_MODEL_SLUGS } from '@/lib/routing/inference-model-slug';
import { render } from '@/test/dom';

mock.module('@/lib/live-seo/run-rankings-data.server', () => ({
  getAvailableRunEntries: () => Promise.resolve([]),
  getPrerenderedRunParams: () => Promise.resolve([]),
  getRunPageData: () =>
    Promise.resolve({
      hasData: false,
      scenario: 'agentic-traces',
      configCount: 0,
      frameworks: [],
      precisions: [],
      bestThroughputPerGpu: null,
      bestMedianTtft: null,
      bestMedianTpot: null,
      primaryTier: 50,
      tierLadder: [],
      costTiers: [],
      oldest: null,
      newest: null,
    }),
  getRankingPageData: () =>
    Promise.resolve({
      scenario: 'agentic-traces',
      tier: 50,
      rows: [],
      unranked: [],
      oldest: null,
      newest: null,
    }),
}));

// Shiki decodes its WASM with atob, which jsdom rejects.
mock.module('@/lib/blog/blog-mdx', () => ({
  compileBlogMdx: () => Promise.resolve({ content: null, hasMath: false }),
}));

const client = new QueryClient();
const params = (slug: string) => ({ params: Promise.resolve({ slug }) });

async function links(page: Promise<ReactElement>): Promise<(string | null)[]> {
  const { container, unmount } = render(
    <QueryClientProvider client={client}>{await page}</QueryClientProvider>,
  );
  const hrefs = [...container.querySelectorAll('a')].map((link) => link.getAttribute('href'));
  unmount();
  return hrefs;
}

describe('links from run and ranking pages to the model', () => {
  const articles = new Set(getModelPageSlugs());

  for (const { slug } of INFERENCE_MODEL_SLUGS) {
    it(`links ${slug} to its dashboard, and to its article only when there is one`, async () => {
      const pages = [
        ['', RunPage(params(`${slug}-on-b300`))],
        ['', RankingPage(params(`fastest-gpu-for-${slug}`))],
        ['/zh', ZhRunPage(params(`${slug}-on-b300`))],
        ['/zh', ZhRankingPage(params(`fastest-gpu-for-${slug}`))],
      ] as const;
      for (const [locale, page] of pages) {
        const hrefs = await links(page);
        expect(hrefs).toContain(`${locale}/infx/inference/${slug}`);
        expect(hrefs.includes(`${locale}/model/${slug}`)).toBe(articles.has(slug));
      }
    });
  }
});

describe('articles of models without results', () => {
  it('say so and link to no result page of the model', async () => {
    for (const name of MODELS_WITHOUT_RESULTS) {
      const { slug } = MODEL_REGISTRY[name as ModelName];
      for (const [locale, sentence] of [
        ['en', 'InferenceX has not published benchmark results for this model.'],
        ['zh', 'InferenceX 尚未发布该模型的基准测试结果。'],
      ] as const) {
        const page = getLocalizedModelPage(slug, locale)!;
        const { container, unmount } = render(
          <QueryClientProvider client={client}>
            {await ModelDetailContent({ slug, page, locale })}
          </QueryClientProvider>,
        );
        expect(container.querySelector('header')?.textContent).toContain(sentence);
        expect(container.querySelector('[data-testid="model-page-dashboard"]')).toBeNull();
        expect(
          [...container.querySelectorAll('a')]
            .map((link) => link.getAttribute('href'))
            .filter((href) => href?.includes(`/inference/${slug}`) || href?.includes('g_model=')),
        ).toEqual([]);
        unmount();
      }
    }
  });
});

describe('addresses visitors guess', () => {
  it.each([
    ['kimi-k31-pro', '/infx/inference/kimi-k31-pro', 307],
    ['glm-5-4', '/infx/inference/glm-5-4', 307],
    ['deepseek-v4-1-flash', '/model/deepseek-v41-flash', 308],
    ['glm-5-2', '/model/glm-5-3', 308],
  ])('sends /model/%s to %s', async (slug, target, status) => {
    await expect(ModelPage(params(slug))).rejects.toMatchObject({
      digest: expect.stringContaining(`;${target};${status};`),
    });
    await expect(ZhModelPage(params(slug))).rejects.toMatchObject({
      digest: expect.stringContaining(`;/zh${target};${status};`),
    });
  });

  it('keeps unknown models a 404', async () => {
    await expect(ModelPage(params('claude-opus-5'))).rejects.toMatchObject({
      digest: 'NEXT_HTTP_ERROR_FALLBACK;404',
    });
  });

  it.each([
    ['vera-rubin-nvl72', 'vr200'],
    ['tpu-v7', 'tpuv7'],
    ['rtx-pro-6000', 'rtx6000pro'],
    ['openai-jalapeno', 'jalapeno'],
    ['nvidia-gb300-nvl72', 'gb300-nvl72'],
    ['h100-sxm', 'h100'],
  ])('reads the chip %s as %s', (name, slug) => {
    expect(chipProfile(name)?.slug).toBe(slug);
  });

  it('reads other spellings of a model in a ranking address', () => {
    expect(getRankingPageEntry('fastest-gpu-for-kimi-k3-1-pro')?.slug).toBe(
      'fastest-gpu-for-kimi-k31-pro',
    );
    expect(getRankingPageEntry('fastest-gpu-for-step-5')).toBeUndefined();
    expect(chipProfile('h20')).toBeNull();
  });
});
