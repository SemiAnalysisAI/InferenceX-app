// @test-environment jsdom
import {
  buildComparison,
  comparisonView,
  type ComparisonView,
} from '@semianalysisai/inferencex-db/operatorx/compare';
import { normalizeBundle } from '@semianalysisai/inferencex-db/operatorx/normalize';
import { QueryClient, QueryClientProvider, type UseQueryResult } from '@tanstack/react-query';
import { act } from 'react';
import { expect, it, mock } from 'bun:test';

import { $$, click, render, searchParam } from '@/test/dom';

import type { ComparisonModel } from '../compare/model';

let dialog: ComparisonModel;
mock.module('next/navigation', () => ({ usePathname: () => '/opx' }));
mock.module('../viz/roofline', () => ({
  roofline: {
    title: { en: '', zh: '' },
    Component: ({ model }: { model: ComparisonModel }) => {
      dialog = model;
      return null;
    },
  },
}));
mock.module('../viz/metric-vs-size', () => ({
  metricVsSize: { title: { en: '', zh: '' }, Component: () => null },
}));
mock.module('../CaseDetail', () => ({ CaseDetail: () => null }));
const { ModelView } = await import('./ModelView');

const shape = {
  type: 'gemm',
  args: { m: 64, n: 64, k: 128, a: { dtype: 'bf16' }, b: { dtype: 'bf16' } },
  sources: ['deepseek-ai/DeepSeek-V4-Pro/attn.wq_a'],
};
const dataset = (id: string, cluster: string) =>
  normalizeBundle({
    run: {
      run_id: id,
      run_attempt: 1,
      source_sha: 'a'.repeat(40),
      source_branch: 'main',
      generated_at: '2026-09-26T00:00:00Z',
      conclusion: 'success',
    },
    manifest: {
      include: [
        {
          id: 's1',
          runner: `cluster:${cluster}`,
          mode: 'timing',
          backends: ['vllm'],
          cases: [{ testlist: 'gemm', shape }],
        },
      ],
    },
    shards: [
      {
        id: 's1',
        attempt: 1,
        docs: [
          {
            run: { cluster },
            rows: [
              {
                testlist: 'gemm',
                op: { ...shape, backend: 'vllm' },
                status: 'ok',
                metrics: { latency_us: 10 },
              },
            ],
          },
        ],
      },
    ],
  } as never);
const query = (data?: ComparisonView) =>
  ({ data, error: null, isLoading: false }) as unknown as UseQueryResult<ComparisonView>;

it('applies legend clicks in the op dialog to its own charts', () => {
  const runners = ['h200-dgxc', 'b200-nscale', 'mi355x-amds'];
  const comparison = buildComparison(
    'gemm',
    runners.map((runner, i) => ({ runner, dataset: dataset(String(101 + i), runner) })) as never,
  );
  window.history.replaceState(null, '', '/opx?model=DeepSeek-V4-Pro');
  render(
    <QueryClientProvider client={new QueryClient()}>
      <ModelView
        gemm={query(comparisonView(comparison, null, 'DeepSeek-V4-Pro'))}
        moe={query()}
        attention={query()}
      />
    </QueryClientProvider>,
  );
  const slot = $$<HTMLButtonElement>('[data-testid^="operatorx-model-slot-"]').find(
    (button) => !button.disabled,
  )!;
  click(slot);
  const [first, second, third] = dialog.hardware;
  expect(third).toBeDefined();

  act(() => dialog.toggle(first));
  expect(dialog.hardware).toEqual([first]);
  act(() => dialog.toggle(second));
  expect(dialog.hardware).toEqual([first, second]);
  expect(searchParam('hardware')).toBe(`${first},${second}`);
});
