import { NextRequest, NextResponse } from 'next/server';
import { beforeEach, expect, it, vi, mock } from 'bun:test';
import { mocked } from '@/test/helpers';

import {
  type Comparison,
  type ComparisonCase,
  type ComparisonRow,
  comparisonView,
} from '@semianalysisai/inferencex-db/operatorx/compare';
import { sliceKey } from '@semianalysisai/inferencex-db/operatorx/visualization';

import { peakBandwidthTBs } from '@/components/operatorx/compare/hardware';
import { metricById } from '@/components/operatorx/compare/metrics';
import { ridgeShare, rooflineBound } from '@/components/operatorx/compare/roofline-bound';
import { sizeBin } from '@/components/operatorx/model-view/OpBars';
import { getComparison } from '@/lib/operatorx/service';

import { GET } from './route';

mock.module('@/lib/operatorx/service', () => ({
  getComparison: vi.fn(),
  getComparisonScope: vi.fn(),
  getTimelines: vi.fn(),
  listRuns: vi.fn(),
  isPartialComparison: vi.fn(() => false),
}));
mock.module('@/lib/cache/api-cache', () => ({
  cachedJson: vi.fn((_request: Request, body: unknown) => NextResponse.json(body)),
  operatorXCacheTag: vi.fn(() => 'opx'),
}));

const row = (m: number, precision: 'bf16' | 'fp8'): ComparisonRow => ({
  caseKey: `${precision}-${m}`,
  hardware: 'h200',
  testlist: 'gemm',
  opType: 'gemm',
  parallel: '',
  workloads: ['gemm:test'],
  sources: [],
  shape: `${m}×64×128`,
  precision,
  computePrecision: precision,
  x: m,
  dims: { m, n: 64, k: 128 },
  status: 'ok',
  latencyUs: 1,
  flops: 1e6,
  bytes: 1e6,
  work: null,
  kernel: null,
  cudaGraph: false,
  runId: 'run',
  resultIndex: 0,
  revision: 'rev',
});

/** Three GEMM cases on one GPU: bf16 at 64 and 128 tokens, fp8 at 128 tokens. */
function comparison(): Comparison {
  return {
    op: 'gemm',
    hardware: [{ id: 'h200', runner: 'h200', runs: [] }],
    workloads: [{ id: 'gemm:test', label: 'Test', cases: 3, hardware: ['h200'] }],
    rows: [row(64, 'bf16'), row(128, 'bf16'), row(128, 'fp8')],
  };
}

const get = (query: string) =>
  GET(new NextRequest(`http://localhost/api/v1/views/operatorx?op=gemm&${query}`));

async function json(query: string) {
  const response = await get(query);
  return response.json();
}

const from = (r: ComparisonRow, ...models: string[]): ComparisonRow => ({
  ...r,
  sources: models.map((model) => ({ model, roles: ['q_proj'] })),
});

beforeEach(() => mocked(getComparison).mockResolvedValue(comparison()));

it('filters rows by the model view precision and token bin, using the UI bin function', async () => {
  const bin = sizeBin(128);
  const response = await get(`precision=bf16&bin=${bin}`);
  const body = await response.json();
  expect(body.params).toMatchObject({ precision: 'bf16', bin });
  expect(body.rows.map((r: { case_key: string }) => r.case_key)).toEqual(['bf16-128']);
  expect(body.total).toBe(1);
});

it('returns every case when the filters are omitted', async () => {
  const response = await get('');
  const body = await response.json();
  expect(body.params).toMatchObject({ precision: null, bin: null });
  expect(body.total).toBe(3);
});

it('rejects an unknown precision or a malformed bin', async () => {
  expect(await get('precision=fp64')).toHaveProperty('status', 400);
  expect(await get('bin=1.5')).toHaveProperty('status', 400);
  expect(await get('bin=-1')).toHaveProperty('status', 400);
});

it('filters rows to one Metric vs size slice and lists the slices with the chart default', async () => {
  const all = await json('');
  expect(all.params.slice).toBeNull();
  expect(all.options.slices).toEqual([
    { key: 'N=64 K=128 · bf16', cases: 2 },
    { key: 'N=64 K=128 · fp8', cases: 1 },
  ]);
  const view = comparisonView(comparison(), null);
  expect(all.defaults).toEqual({
    slice: view.defaults.metricVsSizeSlice,
    rooflinePrecision: view.defaults.rooflinePrecision,
  });
  expect(all.rows.map((r: { slice: string }) => r.slice)).toEqual(
    view.cases.map((c) => sliceKey('gemm', c)),
  );
  const one = await json(`slice=${encodeURIComponent('N=64 K=128 · bf16')}`);
  expect(one.params.slice).toBe('N=64 K=128 · bf16');
  expect(one.rows.map((r: { case_key: string }) => r.case_key)).toEqual(['bf16-64', 'bf16-128']);
  const unknown = await get('slice=N%3D1');
  expect(unknown.status).toBe(400);
  expect(await unknown.json()).toHaveProperty(
    'allowed',
    expect.arrayContaining(['N=64 K=128 · fp8']),
  );
});

it('returns the roofline parts and position the chart plots', async () => {
  const work = {
    parts: [
      { precision: 'bf16', flops: 9e8, bytes: 1e6 },
      { precision: 'fp8', flops: 1e6, bytes: 1e8 },
    ],
    links: [{ bytes: 1e6 }],
  };
  const c = { ...row(256, 'bf16'), latencyUs: 200, flops: 901e6, bytes: 101e6, work };
  const bare = { ...row(64, 'bf16'), flops: null, bytes: null };
  mocked(getComparison).mockResolvedValue({
    ...comparison(),
    rows: [c, bare],
  } as unknown as Comparison);
  const { rows } = await json('');
  const [plotted, empty] = ['bf16-256', 'bf16-64'].map((key) =>
    rows.find((r: { case_key: string }) => r.case_key === key),
  );
  const shown = c as unknown as ComparisonCase;
  const bound = rooflineBound(shown, 'h200')!;
  expect(bound.link).toBeGreaterThan(0);
  expect(plotted).toMatchObject({
    roofline_us: bound.us,
    roofline_compute_us: bound.compute,
    roofline_memory_us: bound.memory,
    roofline_link_us: bound.link,
    flop_per_byte: 901 / 101,
    ridge_fraction: ridgeShare(shown, 'h200', 'bf16'),
    peak_fraction: metricById('computeUtil').value(shown, 200, 'h200'),
    peak_bandwidth_fraction: metricById('bandwidthUtil').value(shown, 200, 'h200'),
  });
  expect(plotted.effective_flop_per_byte).toBeCloseTo(
    901e6 / (bound.us * 1e6) / peakBandwidthTBs('h200')!,
    9,
  );
  for (const field of [
    'roofline_compute_us',
    'roofline_memory_us',
    'roofline_link_us',
    'flop_per_byte',
    'effective_flop_per_byte',
    'ridge_fraction',
    'peak_fraction',
    'peak_bandwidth_fraction',
  ])
    expect(empty[field]).toBeNull();
});

it('appends the new CSV columns after the existing ones', async () => {
  const response = await get('format=csv');
  const csv = await response.text();
  const [header] = csv.split('\r\n');
  expect(
    header.endsWith(
      'run_id,result_index,revision,roofline_compute_us,roofline_memory_us,roofline_link_us,flop_per_byte,effective_flop_per_byte,ridge_fraction,peak_fraction,peak_bandwidth_fraction,slice',
    ),
  ).toBe(true);
});

it('withholds the new fields on cases only a layout-withheld model contributes', async () => {
  mocked(getComparison).mockResolvedValue({
    ...comparison(),
    rows: [
      from(row(64, 'bf16'), 'MiniMax-M4'),
      from(row(128, 'bf16'), 'MiniMax-M4'),
      from(row(128, 'fp8'), 'MiniMax-M4', 'DeepSeek-V4-Pro'),
    ],
  });
  const body = await json('');
  expect(body.options.slices).toEqual([{ key: 'N=64 K=128 · fp8', cases: 1 }]);
  expect(body.defaults.slice).toBeNull();
  const [hidden, , shared] = body.rows;
  expect(hidden).toMatchObject({ slice: null, roofline_link_us: null, peak_fraction: null });
  expect(shared.slice).toBe('N=64 K=128 · fp8');
  const denied = await get(`slice=${encodeURIComponent('N=64 K=128 · bf16')}`);
  expect(denied.status).toBe(400);
  expect(await denied.text()).not.toContain('"N=64 K=128 · bf16"');
});
