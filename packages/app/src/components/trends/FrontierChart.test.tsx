// @test-environment jsdom
import * as NextNavigation from 'next/navigation';
import { expect, it, mock } from 'bun:test';

import { trendMetricDependencies } from '@/components/inference/hooks/interpolated-trend-core';
import type { BenchmarkRow } from '@/lib/api/api';
import { $$, fakeLayout, render } from '@/test/dom';

const actualNavigation = { ...NextNavigation };
mock.module('next/navigation', () => ({
  ...actualNavigation,
  usePathname: () => '/infx/historical',
}));
const { buildFrontierHistory } = await import('./frontier-history-core');
const { default: FrontierView } = await import('./FrontierView');

const row = (id: number, framework: string, x: number, y: number) =>
  ({
    id,
    hardware: 'b200',
    framework,
    model: 'dsr1',
    precision: 'fp8',
    spec_method: 'none',
    disagg: false,
    is_multinode: false,
    decode_tp: 8,
    decode_ep: 1,
    num_prefill_gpu: 8,
    num_decode_gpu: 8,
    benchmark_type: 'single_turn',
    isl: 1024,
    osl: 1024,
    conc: 64,
    metrics: { tput_per_gpu: y, median_intvty: x },
    date: '2026-03-01',
    run_url: null,
  }) as unknown as BenchmarkRow;
const rows = [
  row(1, 'vllm', 10, 1000),
  row(2, 'vllm', 50, 300),
  row(3, 'vllm', 100, 100),
  row(4, 'sglang', 50, 700),
];
const view = (...shown: string[]) => (
  <FrontierView
    chartId="historical-frontier"
    section="frontier"
    grouping="gpu"
    onGroupingChange={() => {}}
    vendors={['NVIDIA']}
    vendor={null}
    onVendorChange={() => {}}
    history={buildFrontierHistory(rows, {
      selectedPrecisions: ['fp8'],
      selectedYAxisMetric: 'y_tpPerGpu',
      metricKey: 'tpPerGpu',
      requestedMetrics: trendMetricDependencies('tpPerGpu'),
      higherIsBetter: true,
      hwKeyFilter: (key) => shown.includes(key),
      groupBy: 'gpu',
    })}
    styles={new Map([['b200', { label: 'B200', color: '#76b900' }]])}
    memesEnabled={false}
    vendorOf={() => 'NVIDIA'}
    hiddenVendors={[]}
    onAddPrecisions={() => {}}
    configLabel={(config) => config}
    xLabel="x"
    yLabel="y"
    logScale={false}
  />
);
const drawn = () => $$('.fr-stretches path').map((path) => path.getAttribute('d'));

it('redraws the curve when an engine that held only its middle is hidden', () => {
  fakeLayout(800);
  render(view('b200_vllm'));
  const vllmOnly = drawn();

  const { rerender } = render(view('b200_vllm', 'b200_sglang'));
  expect(drawn()).not.toEqual(vllmOnly);
  rerender(view('b200_vllm'));
  expect(drawn()).toEqual(vllmOnly);
});
