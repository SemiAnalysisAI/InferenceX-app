import { expect, it } from 'bun:test';

import { changeEpControl, dashboardEpControls } from './selection';
import { buildDataset, makeMixedWorkloadDataset, makeRawShard } from './test-fixture';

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

it('keeps an inferred EP16 when editing a later control removes the last distinguishing filter', () => {
  const datasets = [makeMixedWorkloadDataset()];
  const url = new URLSearchParams('cx_precision=fp8');
  expect(dashboardEpControls(datasets, url).epSize).toBe(16);
  const edited = changeEpControl(datasets, url, 'cx_precision', 'fp8');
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
  const url = new URLSearchParams('cx_sku=h200&cx_backend=deepep-v2');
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
