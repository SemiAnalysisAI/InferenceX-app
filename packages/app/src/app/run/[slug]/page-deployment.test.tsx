// @test-environment jsdom
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { describe, expect, it, mock } from 'bun:test';
import type { ReactElement } from 'react';

import type { BenchmarkRow } from '@/lib/api/api';
import { render } from '@/test/dom';

const disaggregatedRows = (model: string) =>
  [
    [140, 20, 4000],
    [40, 30, 7000],
  ].map(([interactivity, latency, throughput], index) => ({
    id: index + 1,
    model,
    hardware: 'gb300',
    framework: 'sglang',
    precision: 'fp4',
    spec_method: 'none',
    disagg: true,
    is_multinode: true,
    num_prefill_gpu: 16,
    num_decode_gpu: 8,
    benchmark_type: 'agentic_traces',
    isl: null,
    osl: null,
    conc: index + 1,
    offload_mode: 'on',
    metrics: { p90_itl: 1 / interactivity, p90_ttlt: latency, tput_per_gpu: throughput },
    date: '2026-12-28',
    run_url: null,
  })) as unknown as BenchmarkRow[];

mock.module('@/lib/cache/api-cache', () => ({
  cachedDerivedData: <T,>(fn: T) => fn,
  cachedJson: (_request: Request, data: unknown) => Response.json(data),
  cachedQuery: () => () => Promise.resolve([]),
}));
mock.module('@/lib/benchmarks/benchmark-data.server', () => ({
  getCachedBenchmarks: ([model]: string[]) => Promise.resolve(disaggregatedRows(model)),
}));

const { default: RunPage } = await import('@/app/run/[slug]/page');
const { default: ZhRunPage } = await import('@/app/zh/run/[slug]/page');

/** Page text plus its structured data, which repeats the FAQ answers. */
async function read(page: Promise<ReactElement>) {
  const { container, unmount } = render(
    <QueryClientProvider client={new QueryClient()}>{await page}</QueryClientProvider>,
  );
  const html = container.innerHTML;
  unmount();
  return html;
}

const params = (slug: string) => ({ params: Promise.resolve({ slug }) });
const DEPLOYMENT = /disagg|multi-?node|single-?node|aggregated|多节点|单节点|分离|16P|8D/iu;

describe('deployment wording on a run page', () => {
  it('says nothing either way when the deployment is withheld', async () => {
    const page = await read(RunPage(params('minimax-m4-on-gb300-nvl72')));
    expect(page).toContain('The runs behind this page used SGLang in FP4. Engines');
    expect(page).not.toMatch(DEPLOYMENT);
    const zh = await read(ZhRunPage(params('minimax-m4-on-gb300-nvl72')));
    expect(zh).toContain('本页数据来自 SGLang，精度覆盖 FP4。');
    expect(zh).not.toMatch(DEPLOYMENT);
  });

  it('still names the deployment of other models', async () => {
    const page = await read(RunPage(params('glm-5-4-on-gb300-nvl72')));
    expect(page).toContain('including disaggregated prefill and multi-node serving');
    const zh = await read(ZhRunPage(params('glm-5-4-on-gb300-nvl72')));
    expect(zh).toContain('包含 prefill 分离部署，并包含多节点部署');
  });
});
