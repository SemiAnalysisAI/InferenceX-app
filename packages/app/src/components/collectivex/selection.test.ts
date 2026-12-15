import { expect, it } from 'bun:test';

import { changeEpControl, dashboardEpControls } from './selection';
import {
  buildDataset,
  makeCollectiveXDataset,
  makeCollectiveXSeries,
  makeMixedWorkloadDataset,
  makeRawShard,
} from './test-fixture';

it('resolves EP16 before a stale H200 filter even after adding Kimi on H200', () => {
  const dataset = makeCollectiveXDataset();
  dataset.series.push(makeCollectiveXSeries({ workload: 'kimi-k3.1-pro' }));
  const controls = dashboardEpControls([dataset], new URLSearchParams('cx_sku=h200&cx_ep=16'));
  expect(controls).toMatchObject({ workload: 'deepseek-v4-pro', epSize: 16, sku: 'all' });
  expect(controls.selected.map((item) => item.system.sku)).toEqual(['mi355x']);
});

it.each([
  ['kimi-k3.1-pro', 'cx_ep=16'],
  ['deepseek-v4-pro', 'cx_backend=deepep-v26'],
  ['deepseek-v4-pro', 'cx_phase=prefill'],
  ['deepseek-v4-pro', 'cx_mode=low-latency'],
  ['deepseek-v4-pro', 'cx_ep=8&cx_precision=fp8'],
  ['deepseek-v4-pro', 'cx_sku=h200'],
  ['deepseek-v4-pro', 'cx_precision=fp16'],
  ['deepseek-v4-pro', 'cx_ep=0'],
  ['deepseek-v4-pro', 'cx_mode=unknown'],
  ['deepseek-v4-pro', 'cx_phase=unknown'],
])('never substitutes other measurements for %s with %s', (workload, filters) => {
  const url = new URLSearchParams(`cx_workload=${workload}&${filters}`);
  expect(dashboardEpControls([makeMixedWorkloadDataset()], url).selected).toEqual([]);
});

it('preserves unmatched earlier constraints when editing a downstream filter', () => {
  const datasets = [makeMixedWorkloadDataset()];
  const url = new URLSearchParams('cx_workload=kimi-k3.1-pro&cx_ep=16&cx_sku=b200');
  const edited = changeEpControl(datasets, url, 'cx_sku', 'all');
  expect(edited.get('cx_ep')).toBe('16');
  expect(dashboardEpControls(datasets, edited).selected).toEqual([]);
});

it('applies FP8 on the current EP8 and clears the conflicting SKU instead of reverting to BF16', () => {
  const datasets = [
    buildDataset({
      shards: [
        makeRawShard({ sku: 'b200-nscale' }),
        makeRawShard({ sku: 'h200-dgxc', precision: 'fp8' }),
        makeRawShard({ sku: 'b200-nscale', precision: 'fp8', ep: 16 }),
      ],
    }),
  ];
  const url = new URLSearchParams('cx_workload=deepseek-v4-pro&cx_sku=b200');
  expect(dashboardEpControls(datasets, url)).toMatchObject({
    epSize: 8,
    precision: 'bf16',
    precisions: ['bf16', 'fp8'],
  });
  const edited = changeEpControl(datasets, url, 'cx_precision', 'fp8');
  expect(edited.has('cx_sku')).toBe(false);
  const result = dashboardEpControls(datasets, edited);
  expect(result).toMatchObject({ epSize: 8, precision: 'fp8', sku: 'all' });
  expect(result.selected.map((s) => s.system.sku)).toEqual(['h200-dgxc']);
});

it('pins inferred EP16 when switching to FP8 removes the last distinguishing filter', () => {
  const datasets = [
    buildDataset({
      shards: [
        makeRawShard({ precision: 'fp8' }),
        makeRawShard({ ep: 16, precision: 'bf16' }),
        makeRawShard({ ep: 16, precision: 'fp8' }),
      ],
    }),
  ];
  const url = new URLSearchParams('cx_workload=deepseek-v4-pro&cx_precision=bf16');
  expect(dashboardEpControls(datasets, url).epSize).toBe(16);
  const edited = changeEpControl(datasets, url, 'cx_precision', 'fp8');
  expect(edited.has('cx_precision')).toBe(false);
  expect(edited.get('cx_ep')).toBe('16');
  expect(dashboardEpControls(datasets, edited)).toMatchObject({
    workload: 'deepseek-v4-pro',
    epSize: 16,
    precision: 'fp8',
  });
});

it('keeps the resolved phase when a SKU click invalidates a backend in that phase', () => {
  const datasets = [
    buildDataset({
      shards: [
        makeRawShard({ backend: 'deepep-v2', phase: 'prefill' }),
        makeRawShard({ sku: 'b200-nscale', backend: 'deepep-v26', phase: 'prefill' }),
        makeRawShard({ sku: 'b200-nscale', backend: 'deepep-v2' }),
      ],
    }),
  ];
  const url = new URLSearchParams('cx_workload=deepseek-v4-pro&cx_sku=h200&cx_backend=deepep-v2');
  expect(dashboardEpControls(datasets, url).phase).toBe('prefill');
  const edited = changeEpControl(datasets, url, 'cx_sku', 'b200');
  expect(dashboardEpControls(datasets, edited)).toMatchObject({
    phase: 'prefill',
    sku: 'b200',
    backend: 'all',
  });
});

it('offers pair period only where the selected series measure it', () => {
  const dataset = makeMixedWorkloadDataset();
  for (const point of dataset.series[0].points) point.components.pair_period = null;
  const url = new URLSearchParams('cx_workload=deepseek-v4-pro&cx_ep=16&cx_operation=pair_period');
  expect(dashboardEpControls([dataset], url).hasPairPeriod).toBe(true);
  const edited = changeEpControl([dataset], url, 'cx_ep', '8');
  expect(dashboardEpControls([dataset], edited).hasPairPeriod).toBe(false);
  expect(edited.has('cx_operation')).toBe(false);
});
