// @test-environment jsdom
import { afterAll, beforeAll, expect, it } from 'bun:test';

import { focus, get, press, render } from '@/test/dom';
import { stubGlobal, unstubAllGlobals } from '@/test/helpers';

import { AggregateChart } from './aggregate-chart';
import { AggregatesGrid } from './aggregates-grid';
import type { BenchmarkSibling } from '@/hooks/api/use-benchmark-siblings';
import { PathnameContext } from 'next/dist/shared/lib/hooks-client-context.shared-runtime';

beforeAll(() => {
  stubGlobal(
    'OffscreenCanvas',
    class {
      getContext() {
        return { font: '', measureText: (text: string) => ({ width: text.length * 6 }) };
      }
    },
  );
});
afterAll(() => unstubAllGlobals());

it('announces each configuration, including gaps in the percentile data', () => {
  render(
    <AggregateChart
      unit="ms"
      points={[
        { label: 'Batch 1', values: { p50: 12 }, chartSample: true },
        { label: 'Batch 2', values: {} },
        { label: 'Batch 4', values: { p99: 30 } },
      ]}
    />,
  );
  const slider = get('[role="slider"]');
  expect(slider.getAttribute('aria-label')).toBe('Percentiles by configuration (ms)');
  focus(slider);
  expect(slider.getAttribute('aria-valuetext')).toContain('P50: 12');
  expect(slider.getAttribute('aria-valuetext')).toContain('Chart samples within profiling window');
  expect(document.body.textContent).toContain('Ambiguous boundary samples are excluded');
  press('ArrowRight', slider);
  expect(slider.getAttribute('aria-valuetext')).toContain('Batch 2');
  expect(slider.getAttribute('aria-valuetext')).toContain('Unavailable');
  expect(get('[role="tooltip"]').textContent).toContain('Unavailable');
  press('ArrowRight', slider);
  expect(slider.getAttribute('aria-valuetext')).toContain('P99: 30');
  expect(slider.getAttribute('aria-valuetext')).not.toContain('Chart samples');
});

it('marks only chart-sampled metrics within a configuration', () => {
  const values = { n: 1, mean: 0.6, p50: 0.6, p75: 0.6, p90: 0.6, p95: 0.6, p99: 0.6 };
  render(
    <PathnameContext.Provider value="/zh/infx/inference">
      <AggregatesGrid
        siblings={[{ id: 3, conc: 8, decode_tp: 1, decode_ep: 1 } as BenchmarkSibling]}
        aggregates={{
          3: {
            id: 3,
            isl: null,
            osl: null,
            kvCacheUtil: values,
            prefixCacheHitRate: values,
            serverChartWindow: {
              startNs: 1,
              endNs: 2,
              kvCacheUtil: true,
              missingEndSeconds: 23.378,
            },
          },
        }}
        isLoading={false}
      />
    </PathnameContext.Provider>,
  );
  const sliders = document.querySelectorAll('[role="slider"]');
  expect(sliders).toHaveLength(2);
  expect(sliders[0]?.getAttribute('aria-valuetext')).toContain('profiling 阶段内的图表样本');
  expect(sliders[0]?.getAttribute('aria-valuetext')).toContain('末尾缺少 23.378 秒');
  expect(sliders[1]?.getAttribute('aria-valuetext')).not.toContain('23.378');
  expect(sliders[1]?.getAttribute('aria-valuetext')).not.toContain('profiling');
});

it.each([
  [
    '/infx/inference',
    'No valid request samples',
    'No valid KV utilization samples',
    'No verified cache intervals',
  ],
  [
    '/zh/infx/inference',
    '没有有效的请求样本',
    '没有有效的 KV cache 利用率样本',
    '没有经过核实的 cache 命中率采样区间',
  ],
])(
  'explains unsupported aggregates but plots a measured zero in %s',
  (path, request, kv, prefix) => {
    const values = { n: 1, mean: 0, p50: 0, p75: 0, p90: 0, p95: 0, p99: 0 };
    render(
      <PathnameContext.Provider value={path}>
        <AggregatesGrid
          siblings={[{ id: 3, conc: 8, decode_tp: 1, decode_ep: 1 } as BenchmarkSibling]}
          aggregates={{
            3: {
              id: 3,
              isl: values,
              osl: null,
              kvCacheUtil: { ...values, n: 0 },
              prefixCacheHitRate: values,
            },
          }}
          blockedPrefixId={3}
          isLoading={false}
        />
      </PathnameContext.Provider>,
    );
    for (const reason of [request, kv, prefix]) expect(document.body.textContent).toContain(reason);
    expect(document.querySelectorAll('[role="slider"]')).toHaveLength(1);
    expect(get('[role="slider"]').getAttribute('aria-valuetext')).toContain('P50: 0');
  },
);
