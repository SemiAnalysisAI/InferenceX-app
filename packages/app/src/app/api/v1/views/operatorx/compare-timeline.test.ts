import { NextRequest, NextResponse } from 'next/server';
import { beforeEach, expect, it, vi, mock } from 'bun:test';
import { mocked } from '@/test/helpers';

import {
  type Comparison,
  type ComparisonRow,
  comparisonView,
} from '@semianalysisai/inferencex-db/operatorx/compare';
import type { OperatorXTimeline } from '@semianalysisai/inferencex-db/operatorx/timeline';

import { getComparison, getComparisonScope, getTimelines, listRuns } from '@/lib/operatorx/service';

import { advantageBars } from '@/components/operatorx/compare/advantage';
import { metricById } from '@/components/operatorx/compare/metrics';
import { comparisonValues, geomeanAdvantage } from '@/components/operatorx/compare/model';

import { GET as pageCompare } from '../../operatorx/compare/route';
import { GET as pageTimelines } from '../../operatorx/timelines/route';
import { GET } from './route';

mock.module('@/lib/operatorx/service', () => ({
  getComparison: vi.fn(),
  getComparisonScope: vi.fn(),
  getTimelines: vi.fn(),
  listRuns: vi.fn(),
  isPartialComparison: vi.fn(() => false),
  errorMessage: vi.fn((_error: unknown, fallback: string) => fallback),
  errorStatus: vi.fn(() => 500),
}));
mock.module('@/lib/cache/api-cache', () => ({
  cachedJson: vi.fn((_request: Request, body: unknown) => NextResponse.json(body)),
  operatorXCacheTag: vi.fn(() => 'opx'),
}));

const row = (
  hardware: string,
  m: number,
  latencyUs: number,
  status: ComparisonRow['status'] = 'ok',
): ComparisonRow => ({
  caseKey: `bf16-${m}`,
  hardware,
  testlist: 'gemm',
  opType: 'gemm',
  parallel: '',
  workloads: ['gemm:test'],
  sources: [],
  shape: `${m}×4096×4096`,
  precision: 'bf16',
  computePrecision: 'bf16',
  x: m,
  dims: { m, n: 4096, k: 4096 },
  status,
  latencyUs: status === 'ok' ? latencyUs : null,
  flops: 2 * m * 4096 * 4096,
  bytes: 2 * (m * 4096 + 4096 * 4096 + m * 4096),
  work: null,
  kernel: null,
  cudaGraph: false,
  runId: `${hardware}-run`,
  resultIndex: m,
  revision: 'rev',
});

/** Two GPUs measured on three large GEMMs, plus one GPU with only an error. */
function comparison(): Comparison {
  const sizes = [4096, 8192, 16384];
  return {
    op: 'gemm',
    hardware: ['h200', 'b200', 'mi355x'].map((id) => ({ id, runner: id, runs: [] })),
    workloads: [{ id: 'gemm:test', label: 'Test', cases: 3, hardware: ['h200', 'b200', 'mi355x'] }],
    rows: [
      ...sizes.map((m) => row('h200', m, m / 20)),
      ...sizes.map((m) => row('b200', m, m / 40)),
      row('mi355x', 4096, 0, 'error'),
    ],
  };
}

const timeline: OperatorXTimeline = {
  spanUs: 10,
  busyUs: 9,
  gapUs: 1,
  overlapUs: 0,
  lanes: ['stream 7'],
  names: ['nvjet_gemm'],
  categories: ['gemm'],
  events: [[0, 0, 0, 9]],
  kernels: [
    {
      name: 0,
      usPerCall: 9,
      countPerCall: 1,
      grid: [132, 1, 1],
      block: [384, 1, 1],
      regs: 168,
      smemBytes: 232448,
      occupancyPct: 12.5,
    },
  ],
  truncated: false,
  ranks: null,
};

async function json(pending: Promise<Response>) {
  const response = await pending;
  return response.json();
}

const view = (query: string) =>
  GET(new NextRequest(`http://localhost/api/v1/views/operatorx?${query}`));

beforeEach(() => {
  mocked(getComparison).mockResolvedValue(comparison());
  mocked(getComparisonScope).mockResolvedValue(comparison());
  mocked(getTimelines).mockReset();
  mocked(listRuns).mockReset();
});

it('view=compare returns the page compare route’s quantile boxes and roofline bars', async () => {
  const response = await view('view=compare&op=gemm&metric=tflops&summaryPrecision=bf16');
  expect(response.status).toBe(200);
  const body = await response.json();
  // GPUs with a successful result, as the page charts them; mi355x only errored.
  expect(body.params).toMatchObject({
    view: 'compare',
    op: 'gemm',
    workload: 'gemm:test',
    parallel: '1',
    metric: 'tflops',
    matchedOnly: true,
    normalized: false,
    summaryPrecision: 'bf16',
    summaryNormalized: true,
    summarySharedOnly: true,
  });
  expect(body.params.hardware.toSorted()).toEqual(['b200', 'h200']);
  const hw = body.params.hardware.join(',');
  const page = await pageCompare(
    new NextRequest(
      `http://localhost/api/v1/operatorx/compare?op=gemm&distributionMetric=tflops&distributionHardware=${hw}&rooflinePrecision=bf16&rooflineHardware=${hw}`,
    ),
  );
  const pageBody = await page.json();
  expect(body.distribution).toEqual(pageBody.distribution);
  expect(body.rooflineSummary).toEqual(pageBody.rooflineSummary);
  expect(body.distribution.boxes).toHaveLength(2);
  expect(body.rooflineSummary.bars.length).toBeGreaterThan(0);
  // caseIndices point into the returned cases, in the page's case order.
  expect(body.cases.map((c: { case_key: string }) => c.case_key)).toEqual(
    pageBody.cases.map((c: { key: string }) => c.key),
  );
});

it('view=compare publishes the hardware peak references the page normalizes against', async () => {
  const body = await json(view('view=compare&op=gemm'));
  const h200 = body.hardware.find((h: { id: string }) => h.id === 'h200');
  expect(h200).toMatchObject({ id: 'h200', label: 'H200', runner: 'h200', reference: null });
  expect(h200.peakTflops.bf16).toBeGreaterThan(0);
  expect(h200.memoryBandwidthTBs).toBeGreaterThan(0);
  expect(body.url).toBe('/opx/gemm?workload=gemm%3Atest');
});

it('view=compare narrows to picked GPUs and matches page normalization', async () => {
  const body = await json(
    view('view=compare&op=gemm&hardware=h200&normalized=true&summaryNormalized=false'),
  );
  expect(body.params.hardware).toEqual(['h200']);
  const page = await json(
    pageCompare(
      new NextRequest(
        'http://localhost/api/v1/operatorx/compare?op=gemm&distributionNormalized=true&distributionHardware=h200&rooflineNormalized=false&rooflineHardware=h200',
      ),
    ),
  );
  expect(body.distribution).toEqual(page.distribution);
  expect(body.distribution.metric).toBe('computeUtil');
  expect(body.rooflineSummary).toEqual(page.rooflineSummary);
  expect(body.url).toContain('hardware=h200');
});

it('rejects parameters that belong to another view and invalid compare selectors', async () => {
  expect(await view('view=compare&page=1')).toHaveProperty('status', 400);
  expect(await view('view=compare&format=csv')).toHaveProperty('status', 400);
  expect(await view('view=compare&metric=speed')).toHaveProperty('status', 400);
  expect(await view('view=compare&summaryPrecision=fp64')).toHaveProperty('status', 400);
  expect(await view('view=compare&matchedOnly=maybe')).toHaveProperty('status', 400);
  expect(await view('view=compare&hardware=tpu')).toHaveProperty('status', 400);
  expect(await view('metric=tflops')).toHaveProperty('status', 400);
  expect(await view('run=1')).toHaveProperty('status', 400);
  expect(await view('view=charts')).toHaveProperty('status', 400);
});

it('view=timeline returns the same timeline the page timelines route serves', async () => {
  mocked(getTimelines).mockResolvedValue({
    timelines: { 'h200-run:4096:rev': timeline },
    known: true,
  });
  const response = await view('view=timeline&op=gemm&run=h200-run&index=4096&revision=rev');
  expect(response.status).toBe(200);
  const body = await response.json();
  const page = await json(
    pageTimelines(
      new NextRequest('http://localhost/api/v1/operatorx/timelines?op=gemm&r=h200-run:4096:rev'),
    ),
  );
  const { kernelTimes: times, ...stored } = body.timeline;
  expect(stored).toEqual(page['h200-run:4096:rev']);
  expect(times).toEqual([{ name: 0, usPerCall: 9, share: 1 }]);
  expect(body).toMatchObject({
    view: 'operatorx',
    apiVersion: 'v1',
    params: { view: 'timeline', op: 'gemm', run: 'h200-run', index: 4096, revision: 'rev' },
    ref: 'h200-run:4096:rev',
  });
  expect(body.categories.map((c: { id: string }) => c.id)).toContain('gemm');
  expect(mocked(getTimelines)).toHaveBeenCalledWith('gemm', ['h200-run:4096:rev']);
});

it('view=timeline resolves an omitted revision from the run list', async () => {
  mocked(listRuns).mockResolvedValue([
    {
      run_id: '42',
      run_attempt: 2,
      source_sha: 'abc',
      source_branch: null,
      generated_at: '2026-12-01T00:00:00Z',
      conclusion: 'success',
    },
  ]);
  mocked(getTimelines).mockResolvedValue({ timelines: { '42:3:2': null }, known: true });
  const body = await json(view('view=timeline&op=moe&run=42&index=3'));
  expect(body.params.revision).toBe('2');
  // The result exists but stored no trace.
  expect(body.timeline).toBeNull();
  expect(mocked(getTimelines)).toHaveBeenCalledWith('moe', ['42:3:2']);
});

it('view=timeline answers 404 for an unknown run or a replaced result and 400 for bad refs', async () => {
  mocked(listRuns).mockResolvedValue([]);
  const unknownRun = await view('view=timeline&run=9&index=0');
  expect(unknownRun.status).toBe(404);
  expect(await unknownRun.json()).toMatchObject({ code: 'run_not_found' });

  mocked(getTimelines).mockResolvedValue({ timelines: { '9:0:1': null }, known: false });
  const gone = await view('view=timeline&run=9&index=0&revision=1');
  expect(gone.status).toBe(404);
  expect(gone.headers.get('Cache-Control')).toBe('private, no-store');

  expect(await view('view=timeline&index=0')).toHaveProperty('status', 400);
  expect(await view('view=timeline&run=9')).toHaveProperty('status', 400);
  expect(await view('view=timeline&run=9&index=-1')).toHaveProperty('status', 400);
  expect(await view('view=timeline&run=a:b&index=0')).toHaveProperty('status', 400);
  expect(await view('view=timeline&run=9&index=0&workload=gemm:test')).toHaveProperty(
    'status',
    400,
  );
});

it('view=timeline answers 503 when the source cannot be read', async () => {
  mocked(getTimelines).mockRejectedValue(new Error('db down'));
  expect(await view('view=timeline&run=9&index=0&revision=1')).toHaveProperty('status', 503);
});

it('view=compare returns the baseline advantage bars the page charts', async () => {
  const none = await json(view('view=compare&op=gemm'));
  expect(none.advantage).toBeNull();
  expect(none.params).toMatchObject({ baseline: null, groupBy: null });

  const model = comparisonValues(
    comparisonView(comparison(), null),
    metricById('latency'),
    none.params.hardware,
  );
  for (const groupBy of ['none', 'precision', 'size'] as const) {
    const body = await json(
      view(`view=compare&op=gemm&metric=latency&baseline=H200&groupBy=${groupBy}`),
    );
    expect(body.params).toMatchObject({ baseline: 'h200', groupBy });
    expect(body.url).toContain('baseline=h200');
    expect(body.advantage.bars).toEqual(
      advantageBars(model, 'h200', groupBy).map(({ hw, ...bar }) => ({ hardware: hw, ...bar })),
    );
    expect(body.advantage.bars.length).toBeGreaterThan(0);
    // Half the latency is twice as good; grouping leaves out the baseline's own bars.
    const b200 = body.advantage.bars.filter((b: { hardware: string }) => b.hardware === 'b200');
    for (const bar of b200) expect(bar.value).toBeCloseTo(2, 9);
    expect(body.advantage.hardware.includes('h200')).toBe(groupBy === 'none');
  }
  const { advantage } = await json(view('view=compare&op=gemm&metric=latency&baseline=h200'));
  expect(advantage.bars.find((b: { hardware: string }) => b.hardware === 'b200')).toEqual({
    group: 'All',
    hardware: 'b200',
    ...geomeanAdvantage(model, 'b200', 'h200'),
  });
});

it('view=compare rejects a baseline that is not charted and a groupBy without one', async () => {
  // mi355x only errored, and h200 is not among the picked GPUs.
  expect(await view('view=compare&baseline=mi355x')).toHaveProperty('status', 400);
  expect(await view('view=compare&hardware=b200&baseline=h200')).toHaveProperty('status', 400);
  expect(await view('view=compare&groupBy=size')).toHaveProperty('status', 400);
  expect(await view('view=compare&baseline=h200&groupBy=vendor')).toHaveProperty('status', 400);
  expect(await view('baseline=h200')).toHaveProperty('status', 400);
});
