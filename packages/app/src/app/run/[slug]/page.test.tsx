// @test-environment jsdom
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { describe, expect, it, mock } from 'bun:test';
import type { ReactElement } from 'react';

import RunPage from '@/app/run/[slug]/page';
import ZhRunPage from '@/app/zh/run/[slug]/page';
import { render } from '@/test/dom';

const results = {
  hasData: true,
  scenario: 'agentx',
  configCount: 11,
  precisions: ['fp4'],
  hasDisagg: false,
  hasMultinode: false,
  bestThroughputPerGpu: 174_616,
  bestMedianTtft: 0.9,
  bestMedianTpot: 0.006,
  primaryTier: 50,
  tierLadder: [],
  costTiers: [],
  oldest: '2026-12-28',
  newest: '2026-12-28',
};
mock.module('@/lib/live-seo/run-rankings-data.server', () => ({
  getPrerenderedRunParams: () => Promise.resolve([]),
  getRunPageData: (slug: string) =>
    Promise.resolve(
      slug.startsWith('minimax-m4')
        ? {
            ...results,
            frameworks: ['SGLang'],
            hwKeys: ['gb300_sglang'],
            measuredByFleet: false,
          }
        : { ...results, frameworks: ['vLLM'], hwKeys: ['b300_vllm'], measuredByFleet: true },
    ),
}));

const params = (slug: string) => ({ params: Promise.resolve({ slug }) });

async function read(page: Promise<ReactElement>) {
  const { container, unmount } = render(
    <QueryClientProvider client={new QueryClient()}>{await page}</QueryClientProvider>,
  );
  const text = container.textContent;
  const notes = [...container.querySelectorAll('[role="note"]')].map((note) => note.textContent);
  unmount();
  return { text, notes };
}

describe('who measured the results of a run page', () => {
  it('labels partner results as a preview and does not credit the InferenceX fleet', async () => {
    const page = await read(RunPage(params('minimax-m4-on-gb300-nvl72')));
    expect(page.text).toContain('Every number is measured on real GB300 NVL72 hardware, sweeping');
    expect(page.text).not.toContain('InferenceX fleet');
    expect(page.notes).toEqual([expect.stringContaining('MiniMax M4 results are an official')]);

    const zh = await read(ZhRunPage(params('minimax-m4-on-gb300-nvl72')));
    expect(zh.text).toContain('所有数字均在真实 GB300 NVL72 硬件上实测');
    expect(zh.text).not.toContain('InferenceX 集群');
    expect(zh.notes).toEqual([expect.stringContaining('MiniMax M4 结果为官方预览')]);
  });

  it('credits the fleet with the results it ran itself', async () => {
    const page = await read(RunPage(params('glm-5-4-on-b300')));
    expect(page.text).toContain('measured on real B300 hardware by the InferenceX fleet');
    expect(page.notes).toEqual([]);

    const zh = await read(ZhRunPage(params('glm-5-4-on-b300')));
    expect(zh.text).toContain('所有数字均由 InferenceX 集群在真实 B300 硬件上实测');
    expect(zh.notes).toEqual([]);
  });
});
