import { NextRequest } from 'next/server';
import { beforeEach, describe, expect, it, vi, mock } from 'bun:test';

import type { BenchmarkRow } from '@/lib/api/api';
import type { ComparePageDerivedData } from '@/lib/compare/compare-page-data.server';
import { buildGpuGroups } from '@/components/calculator/throughput-data';
import { Scenario } from '@/lib/catalog/data-mappings';
import * as compareAvailability from '@/lib/compare/compare-availability';
import { computeCompareTableData, summarize } from '@/lib/compare/compare-ssr';
import { compareTableDataFromPoints, splitPointsByGpu } from '@/lib/compare/compare-table-view';
import {
  computeVariantCompareTableData,
  type VariantCompareSide,
} from '@/lib/compare/compare-variant-ssr';
import { buildCompareTable } from '@/lib/views-api/compare-view';

const {
  mockGetComparePageDerivedData,
  mockGetCachedBenchmarks,
  mockGetCachedBenchmarksAsOf,
  mockAvailability,
  mockCachedJson,
  mockCachedText,
} = {
  mockGetCachedBenchmarks: vi.fn(),
  mockGetCachedBenchmarksAsOf: vi.fn(),
  mockAvailability: vi.fn(),
  mockGetComparePageDerivedData: vi.fn(),
  mockCachedJson: vi.fn((_request: Request, data: unknown) => Response.json(data)),
  mockCachedText: vi.fn(
    (data: string, contentType: string) =>
      new Response(data, { headers: { 'Content-Type': contentType } }),
  ),
};

mock.module('@/lib/compare/compare-page-data.server', () => ({
  getComparePageDerivedData: mockGetComparePageDerivedData,
}));

mock.module('@/lib/benchmarks/benchmark-data.server', () => ({
  getCachedBenchmarks: mockGetCachedBenchmarks,
  getCachedBenchmarksAsOf: mockGetCachedBenchmarksAsOf,
}));

mock.module('@/lib/cache/api-cache', () => ({
  cachedJson: mockCachedJson,
  cachedText: mockCachedText,
  cachedDerivedData: (load: unknown) => load,
}));

const actualAvailability = { ...compareAvailability };
mock.module('@/lib/compare/compare-availability', () => ({
  ...actualAvailability,
  getCachedAvailability: mockAvailability,
}));

import { GET } from './route';

function request(path: string): NextRequest {
  return new NextRequest(new URL(path, 'http://localhost'));
}

let nextId = 1;

function stubRow(overrides: Partial<BenchmarkRow> = {}): BenchmarkRow {
  return {
    id: nextId++,
    hardware: 'h200',
    framework: 'sglang',
    model: 'dsr1',
    precision: 'fp8',
    spec_method: 'none',
    disagg: false,
    is_multinode: false,
    prefill_tp: 8,
    prefill_ep: 1,
    prefill_dp_attention: false,
    prefill_num_workers: 0,
    decode_tp: 8,
    decode_ep: 1,
    decode_dp_attention: false,
    decode_num_workers: 0,
    num_prefill_gpu: 8,
    num_decode_gpu: 8,
    benchmark_type: 'single_turn',
    offload_mode: 'off',
    isl: 1024,
    osl: 1024,
    conc: 128,
    image: null,
    metrics: { tput_per_gpu: 100, median_intvty: 30 },
    date: '2026-03-01',
    run_url: null,
    ...overrides,
  } as BenchmarkRow;
}

function pairRows(): BenchmarkRow[] {
  const rows: BenchmarkRow[] = [];
  const knots: [number, number][] = [
    [16, 40],
    [32, 30],
    [64, 20],
    [128, 10],
  ];
  for (const hardware of ['b200', 'h200']) {
    const scale = hardware === 'b200' ? 1.5 : 1;
    for (const [conc, intvty] of knots) {
      rows.push(
        stubRow({
          hardware,
          conc,
          metrics: { tput_per_gpu: conc * 10 * scale, median_intvty: intvty },
        }),
      );
    }
  }
  return rows;
}

function buildDerived(rows: BenchmarkRow[]): ComparePageDerivedData {
  const { defaultTargets, ssrRows, interactivityRange } = computeCompareTableData(
    rows,
    'b200',
    'h200',
    '1k/1k',
    'fp8',
  );
  return {
    sequence: '1k/1k',
    precision: 'fp8',
    summaryA: summarize(rows, 'b200'),
    summaryB: summarize(rows, 'h200'),
    defaultTargets,
    ssrRows,
    interactivityRange,
    oldest: '2026-03-01',
    newest: '2026-03-01',
    initialPairBenchmarkRows: rows,
  };
}

const ROWS = pairRows();

beforeEach(() => {
  vi.clearAllMocks();
  mockGetComparePageDerivedData.mockResolvedValue(buildDerived(ROWS));
  mockGetCachedBenchmarks.mockResolvedValue(ROWS);
});

describe('GET /api/v1/views/compare', () => {
  it('uses the shared Muse label without changing the measured model identity', async () => {
    const response = await GET(request('/api/v1/views/compare?slug=muse-spark-open-b200-vs-h200'));
    expect(response.status).toBe(200);
    const body = await response.json();

    expect(body.model).toEqual({
      slug: 'muse-spark-open',
      displayName: 'Muse-Spark-Open',
      label: 'Muse Spark 1.3/Open 816B',
    });
    expect(body.params.model).toBe('Muse-Spark-Open');
    expect(mockGetComparePageDerivedData.mock.calls[0][0]).toEqual(['musespark']);
  });

  it('serves a slug pair with page-parity table rows', async () => {
    const response = await GET(request('/api/v1/views/compare?slug=deepseek-r1-h200-vs-b200'));
    expect(response.status).toBe(200);
    const body = await response.json();

    expect(body.view).toBe('compare');
    expect(body.apiVersion).toBe('v1');
    expect(body.generatedAt).toBe('2026-03-01');
    expect(body.params.slug).toBe('deepseek-r1-b200-vs-h200');
    expect(body.gpus).toEqual(['b200', 'h200']);
    expect(body.model).toEqual({
      slug: 'deepseek-r1',
      displayName: 'DeepSeek-R1-0528',
      label: 'DeepSeek R1',
    });
    expect(body.scenario).toBe('1k/1k');
    expect(body.precision).toBe('fp8');
    expect(mockGetComparePageDerivedData).toHaveBeenCalledWith(
      ['dsr1'],
      'b200',
      'h200',
      null,
      null,
      '8k/1k',
    );

    const derived = buildDerived(ROWS);
    expect(body.table).toEqual(
      structuredClone(buildCompareTable(derived.ssrRows, 'default', 'b200', 'h200')),
    );
    expect(body.tiers).toEqual(derived.defaultTargets);
    expect(body.table).toHaveLength(3);
    for (const row of body.table) {
      expect(row.basis).toBe('throughputPerGpu');
      expect(row.winner).toBe('b200');
      expect(row.a.throughputPerGpu).toBeGreaterThan(row.b.throughputPerGpu);
      expect(row.a).not.toHaveProperty('nearestPoints');
    }
    expect(body.summary.headToHead?.faster).toBe('B200');
    expect(body.summary.a.configCount).toBeGreaterThan(0);
  });

  it('accepts model+gpus and matches the slug spelling', async () => {
    const bySlugRes = await GET(request('/api/v1/views/compare?slug=deepseek-r1-b200-vs-h200'));
    const bySlug = await bySlugRes.json();
    const byPairRes = await GET(request('/api/v1/views/compare?model=deepseek-r1&gpus=h200,b200'));
    const byPair = await byPairRes.json();
    expect(byPair).toEqual(bySlug);
  });

  it('switches the winner basis to cost for variant=per-dollar', async () => {
    const response = await GET(
      request('/api/v1/views/compare?slug=deepseek-r1-b200-vs-h200&variant=per-dollar'),
    );
    const body = await response.json();
    for (const row of body.table) {
      expect(row.basis).toBe('costPerMtok');
      const expectedWinner = row.a.costPerMtok < row.b.costPerMtok ? 'b200' : 'h200';
      expect(row.winner).toBe(expectedWinner);
    }
  });

  it('interpolates custom tiers and drops out-of-range requests', async () => {
    const response = await GET(
      request('/api/v1/views/compare?slug=deepseek-r1-b200-vs-h200&tiers=15,25,500'),
    );
    const body = await response.json();
    expect(body.tiers).toEqual([15, 25]);
    expect(body.params.tiers).toEqual([15, 25, 500]);
    for (const row of body.table) {
      expect(row.a).not.toBeNull();
      expect(row.b).not.toBeNull();
    }
    expect(body.summary.headToHead?.faster).toBe('B200');
  });

  it('adds a spec-decode breakdown for variant=spec-decode', async () => {
    const response = await GET(
      request('/api/v1/views/compare?slug=deepseek-r1-b200-vs-h200&variant=spec-decode'),
    );
    const body = await response.json();
    expect(body.summary.bySpecDecode).toHaveLength(1);
    const entry = body.summary.bySpecDecode[0];
    expect(entry.specMethod).toBe('none');
    expect(entry.a?.hardware).toBe('b200');
    expect(entry.b?.hardware).toBe('h200');
    expect(entry.a.throughputPerGpu).toBeGreaterThan(entry.b.throughputPerGpu);
  });

  it('rejects an unknown slug', async () => {
    const response = await GET(request('/api/v1/views/compare?slug=not-a-pair'));
    expect(response.status).toBe(400);
    const responseBody = await response.json();
    expect(responseBody.param).toBe('slug');
    expect(mockGetComparePageDerivedData).not.toHaveBeenCalled();
  });

  it('rejects gpus lists that are not exactly two known keys', async () => {
    const single = await GET(request('/api/v1/views/compare?model=deepseek-r1&gpus=b200'));
    expect(single.status).toBe(400);
    const singleBody = await single.json();
    expect(singleBody.param).toBe('gpus');

    const unknown = await GET(request('/api/v1/views/compare?model=deepseek-r1&gpus=b200,warp9'));
    expect(unknown.status).toBe(400);
    const body = await unknown.json();
    expect(body.param).toBe('gpus');
    expect(body.allowed).toContain('b200');
  });

  it('rejects an incomplete selector', async () => {
    const response = await GET(request('/api/v1/views/compare?model=deepseek-r1'));
    expect(response.status).toBe(400);
    const responseBody = await response.json();
    expect(responseBody.param).toBe('slug');
  });

  it('rejects malformed tiers and unknown scenario aliases', async () => {
    const tiers = await GET(
      request('/api/v1/views/compare?slug=deepseek-r1-b200-vs-h200&tiers=15,-3'),
    );
    expect(tiers.status).toBe(400);
    const tiersBody = await tiers.json();
    expect(tiersBody.param).toBe('tiers');

    const scenario = await GET(
      request('/api/v1/views/compare?slug=deepseek-r1-b200-vs-h200&scenario=16k-16k'),
    );
    expect(scenario.status).toBe(400);
    const scenarioBody = await scenario.json();
    expect(scenarioBody.param).toBe('scenario');
  });

  it('serves format=csv with one row per tier', async () => {
    const response = await GET(
      request('/api/v1/views/compare?slug=deepseek-r1-b200-vs-h200&format=csv'),
    );
    expect(response.status).toBe(200);
    expect(response.headers.get('Content-Type')).toContain('text/csv');
    const responseText = await response.text();
    const lines = responseText.trim().split('\r\n');
    expect(lines[0].startsWith('model,scenario,tier,basis,delta_pct,winner,a_hardware')).toBe(true);
    expect(lines).toHaveLength(4);
  });

  it('returns 500 when compare assembly fails', async () => {
    const logged = vi.spyOn(console, 'error').mockImplementation(() => {});
    mockGetComparePageDerivedData.mockRejectedValueOnce(new Error('database unavailable'));
    const response = await GET(request('/api/v1/views/compare?slug=deepseek-r1-b200-vs-h200'));
    expect(response.status).toBe(500);
    expect(await response.json()).toEqual({ error: 'Internal server error' });
    expect(logged).toHaveBeenCalledWith(
      'Error building compare view:',
      expect.objectContaining({ message: 'database unavailable' }),
    );
    logged.mockRestore();
  });
});

function curve(overrides: Partial<BenchmarkRow>, scale: number): BenchmarkRow[] {
  const knots: [number, number][] = [
    [16, 40],
    [32, 30],
    [64, 20],
    [128, 10],
  ];
  return knots.map(([conc, intvty]) =>
    stubRow({
      ...overrides,
      conc,
      metrics: { tput_per_gpu: conc * 10 * scale, median_intvty: intvty },
    }),
  );
}

async function getJson(query: string) {
  const response = await GET(request(`/api/v1/views/compare?${query}`));
  expect(response.status).toBe(200);
  return response.json();
}

describe('comparisons on a single GPU', () => {
  const rows = [
    ...curve({ hardware: 'b200', precision: 'fp4' }, 2),
    ...curve({ hardware: 'b200', precision: 'fp4', spec_method: 'mtp' }, 3),
    ...curve({ hardware: 'b200', precision: 'fp8' }, 1),
    ...curve({ hardware: 'h200', precision: 'fp4' }, 9),
  ];
  const tableFor = (sideA: VariantCompareSide, sideB: VariantCompareSide) =>
    computeVariantCompareTableData(rows, 'b200', '1k/1k', sideA, sideB);

  beforeEach(() => mockGetCachedBenchmarks.mockResolvedValue(rows));

  it('serves a precision slug with the page table, in either order or spelling', async () => {
    const body = await getJson('slug=deepseek-r1-b200-fp4-vs-fp8');
    const expected = tableFor({ precision: 'fp4' }, { precision: 'fp8' });
    expect(body.tiers).toEqual(expected.defaultTargets);
    expect(body.table.length).toBeGreaterThan(0);
    expect(body.table).toEqual(
      structuredClone(
        buildCompareTable(expected.ssrRows, 'default', 'fp4', 'fp8', { a: 'b200', b: 'b200' }),
      ),
    );
    expect(body.comparison).toEqual({
      kind: 'precision',
      a: { id: 'fp4', label: 'FP4', hardware: 'b200', precision: 'fp4', specMethod: null },
      b: { id: 'fp8', label: 'FP8', hardware: 'b200', precision: 'fp8', specMethod: null },
    });
    expect(body.gpus).toEqual(['b200']);
    expect(body.precision).toBeNull();
    expect(body.precisions).toEqual(['fp4', 'fp8']);
    expect(body.table[0].winner).toBe('fp4');
    expect(body.summary.headToHead.faster).toBe('FP4');
    expect(body.summary.a.configCount).toBe(8);
    expect(body.summary.b.configCount).toBe(4);

    expect(await getJson('slug=deepseek-r1-b200-fp8-vs-fp4')).toEqual(body);
    const spelled = await getJson('model=deepseek-r1&gpu=b200&precisions=fp8,fp4');
    expect(spelled.table).toEqual(body.table);
    expect(spelled.params.slug).toBe('deepseek-r1-b200-fp4-vs-fp8');
    expect(mockGetComparePageDerivedData).not.toHaveBeenCalled();
  });

  it('serves a spec-decode slug with the page table, in either spelling', async () => {
    const body = await getJson('slug=deepseek-r1-b200-fp4-mtp-vs-none');
    const expected = tableFor(
      { precision: 'fp4', specMethod: 'mtp' },
      { precision: 'fp4', specMethod: 'none' },
    );
    expect(body.table.length).toBeGreaterThan(0);
    expect(body.table).toEqual(
      structuredClone(
        buildCompareTable(expected.ssrRows, 'default', 'mtp', 'none', { a: 'b200', b: 'b200' }),
      ),
    );
    expect(body.comparison.kind).toBe('spec-decode');
    expect(body.comparison.a).toMatchObject({ id: 'mtp', precision: 'fp4', specMethod: 'mtp' });
    expect(body.comparison.b).toMatchObject({ id: 'none', precision: 'fp4', specMethod: 'none' });
    expect(body.table[0].winner).toBe('mtp');
    expect(await getJson('model=deepseek-r1&gpu=b200&precision=fp4&specMethod=mtp')).toEqual(body);
  });

  it('reads custom tiers inside the measured range and supports per-dollar', async () => {
    const body = await getJson(
      'slug=deepseek-r1-b200-fp4-vs-fp8&tiers=20,25,500&variant=per-dollar',
    );
    expect(body.tiers).toEqual([20, 25]);
    // 20 tok/s is measured at 640 tok/s/GPU times the scale. Like the page, the FP4 side
    // includes its speculative decoding runs, so its best curve is the 3x one.
    expect(body.table[0].a.throughputPerGpu).toBeCloseTo(1920, 6);
    expect(body.table[0].b.throughputPerGpu).toBeCloseTo(640, 6);
    expect(body.table[0].basis).toBe('costPerMtok');
    expect(body.table[0].winner).toBe('fp4');
  });

  it('names the sides in CSV', async () => {
    const response = await GET(
      request('/api/v1/views/compare?slug=deepseek-r1-b200-fp4-vs-fp8&format=csv'),
    );
    const csv = await response.text();
    const [header, first] = csv.trim().split('\r\n');
    expect(header.endsWith(',a_side,b_side')).toBe(true);
    expect(first.endsWith(',fp4,fp8')).toBe(true);
  });

  it('reads a past date from the snapshot at that date', async () => {
    const past = rows.map((row) => ({
      ...row,
      date: '2026-01-10',
      metrics: { ...row.metrics, tput_per_gpu: (row.metrics.tput_per_gpu as number) / 2 },
    }));
    mockGetCachedBenchmarksAsOf.mockResolvedValue(past);
    const body = await getJson('slug=deepseek-r1-b200-fp4-vs-fp8&date=2026-01-15&tiers=20');
    expect(mockGetCachedBenchmarksAsOf).toHaveBeenCalledWith(['dsr1'], '2026-01-15');
    expect(body.table[0].b.throughputPerGpu).toBeCloseTo(320, 6);
    expect(body.generatedAt).toBe('2026-01-10');
    expect(body.precisions).toEqual(['fp4', 'fp8']);
  });

  it('keeps withheld deployment details out of every comparison kind', async () => {
    const withheld = rows.map((row) => ({ ...row, model: 'minimaxm4', disagg: true }));
    mockGetCachedBenchmarks.mockResolvedValue(withheld);
    mockGetComparePageDerivedData.mockResolvedValue(buildDerived(withheld));
    for (const query of [
      'slug=minimax-m4-b200-vs-h200&precisions=fp4,fp8',
      'slug=minimax-m4-b200-fp4-vs-fp8',
      'slug=minimax-m4-b200-fp4-mtp-vs-none',
    ]) {
      const body = await getJson(query);
      expect(body.table.length).toBeGreaterThan(0);
      expect(JSON.stringify(body)).not.toMatch(
        /disagg|topolog|multinode|num_(?:prefill|decode)|prefill|decode_|offload|"tp"|image/iu,
      );
    }
  });
});

function pageTable(source: BenchmarkRow[], precisions: string[]) {
  const { grouped } = buildGpuGroups(source, {
    sequence: Scenario.OneK_OneK,
    precisions,
    classify: (hwKey) => ({ key: hwKey, meta: { hwKey } }),
  });
  const { pointsA, pointsB } = splitPointsByGpu(Object.values(grouped).flat(), 'b200', 'h200');
  return compareTableDataFromPoints(pointsA, pointsB);
}

describe('date and precisions controls', () => {
  const rows = [
    ...ROWS,
    ...curve({ hardware: 'b200', precision: 'fp4', framework: 'vllm' }, 4),
    ...curve({ hardware: 'b200', precision: 'fp4' }, 2),
    ...curve({ hardware: 'h200', precision: 'fp4' }, 1.2),
  ];
  const SLUG = 'slug=deepseek-r1-b200-vs-h200';

  beforeEach(() => mockGetCachedBenchmarks.mockResolvedValue(rows));

  it('matches the page table for selected precisions, with the best engine of each chip', async () => {
    const body = await getJson(`${SLUG}&precisions=fp4`);
    const expected = pageTable(rows, ['fp4']);
    expect(body.tiers).toEqual(expected.defaultTargets);
    expect(body.table.length).toBeGreaterThan(0);
    expect(body.table).toEqual(
      structuredClone(buildCompareTable(expected.ssrRows, 'default', 'b200', 'h200')),
    );
    for (const row of body.table) {
      expect(row.a).toMatchObject({ configKey: 'b200_vllm', precision: 'fp4' });
    }
    expect(body.precision).toBe('fp4');

    const both = await getJson(`${SLUG}&precisions=fp4,fp8`);
    expect(both.precision).toBeNull();
    expect(both.precisions).toEqual(['fp4', 'fp8']);
    expect(both.table).toEqual(
      structuredClone(
        buildCompareTable(pageTable(rows, ['fp4', 'fp8']).ssrRows, 'default', 'b200', 'h200'),
      ),
    );
  });

  it('keeps the default response for the newest date and the default precision', async () => {
    const { params: _params, ...expected } = await getJson(SLUG);
    for (const query of ['date=2026-03-01', 'date=2026-12-01', 'precisions=fp8']) {
      const { params, ...body } = await getJson(`${SLUG}&${query}`);
      expect(body).toEqual(expected);
      expect(params).not.toEqual(_params);
    }
    expect(mockGetCachedBenchmarksAsOf).not.toHaveBeenCalled();
  });

  it('builds a past date from that snapshot only', async () => {
    const past = pairRows().map((row) => ({ ...row, date: '2026-01-10' }));
    mockGetCachedBenchmarksAsOf.mockResolvedValue(past);
    const body = await getJson(`${SLUG}&date=2026-01-15`);
    expect(body.params.date).toBe('2026-01-15');
    expect(body.dataRange).toEqual({ oldest: '2026-01-10', newest: '2026-01-10' });
    expect(body.table).toEqual(
      structuredClone(
        buildCompareTable(pageTable(past, ['fp8']).ssrRows, 'default', 'b200', 'h200'),
      ),
    );
  });

  it('returns an empty table before the first run', async () => {
    mockGetCachedBenchmarksAsOf.mockResolvedValue([]);
    const body = await getJson(`${SLUG}&date=2024-01-15`);
    expect(body.table).toEqual([]);
    expect(body.generatedAt).toBeNull();
    expect(body.summary.headToHead).toBeNull();
  });

  it('falls back to a measured precision and reports it', async () => {
    const body = await getJson(`${SLUG}&precisions=bf16`);
    expect(body.params.precisions).toEqual(['bf16']);
    expect(body.precisions).not.toContain('bf16');
    expect(body.table.length).toBeGreaterThan(0);
  });

  it('breaks AgentX down by speculative decoding method', async () => {
    const agentic = [
      ['b200', 'mtp', 2],
      ['b200', 'none', 1.5],
      ['h200', 'none', 1],
    ].flatMap(([hardware, spec_method, scale]) =>
      [0.1, 0.05, 0.025].map((itl, i) =>
        stubRow({
          hardware: hardware as string,
          spec_method: spec_method as string,
          benchmark_type: 'agentic_traces',
          isl: null,
          osl: null,
          conc: 64 / 2 ** i,
          metrics: { tput_per_gpu: (1000 - i * 300) * (scale as number), p90_itl: itl },
        }),
      ),
    );
    mockGetComparePageDerivedData.mockResolvedValue({
      ...buildDerived(agentic),
      ...computeCompareTableData(agentic, 'b200', 'h200', 'agentic-traces', 'fp8'),
      sequence: 'agentic-traces',
    });
    const body = await getJson(`${SLUG}&variant=spec-decode&tiers=20`);
    expect(body.scenario).toBe('agentic-traces');
    expect(body.summary.bySpecDecode).toHaveLength(2);
    const [mtp, none] = body.summary.bySpecDecode;
    expect(mtp).toMatchObject({ specMethod: 'mtp', tier: 20, b: null });
    expect(mtp.a.throughputPerGpu).toBeCloseTo(1400, 6);
    expect(none.a.throughputPerGpu).toBeCloseTo(1050, 6);
    expect(none.b.throughputPerGpu).toBeCloseTo(700, 6);
  });
});

describe('selector validation', () => {
  const PAIR = 'slug=deepseek-r1-b200-vs-h200';
  it.each([
    [`${PAIR}&gpu=b200`, 'gpu'],
    ['model=deepseek-r1&gpu=b200&gpus=b200,h200', 'gpu'],
    ['model=deepseek-r1&gpu=b200', 'gpu'],
    ['model=deepseek-r1&gpu=b200&precision=fp4', 'gpu'],
    ['model=deepseek-r1&gpu=warp9&precisions=fp4,fp8', 'gpu'],
    ['model=deepseek-r1&gpu=b200&precisions=fp4', 'precisions'],
    ['model=deepseek-r1&gpu=b200&precisions=fp4,nope', 'precisions'],
    ['model=deepseek-r1&gpu=b200&precisions=fp4,fp8&precision=fp4', 'precisions'],
    ['model=deepseek-r1&gpu=b200&precision=nope&specMethod=mtp', 'precision'],
    ['model=deepseek-r1&gpu=b200&precision=fp4&specMethod=none', 'specMethod'],
    [`${PAIR}&precision=fp4`, 'precision'],
    [`${PAIR}&specMethod=mtp`, 'specMethod'],
    [`${PAIR}&precisions=nope`, 'precisions'],
    [`${PAIR}&date=2026-02-31`, 'date'],
    ['slug=deepseek-r1-b200-fp4-vs-fp8&precisions=fp4,fp8', 'precisions'],
    ['slug=deepseek-r1-b200-fp4-vs-fp8&variant=precision', 'variant'],
    ['slug=deepseek-r1-b200-fp4-mtp-vs-none&variant=spec-decode', 'variant'],
    ['scenario=8k-1k', 'slug'],
  ])('rejects %s', async (query, param) => {
    const response = await GET(request(`/api/v1/views/compare?${query}`));
    expect(response.status).toBe(400);
    const body = await response.json();
    expect(body.param).toBe(param);
  });
});

describe('comparison catalogue', () => {
  beforeEach(() =>
    mockAvailability.mockResolvedValue(
      [
        ['b200', 'fp4', 'mtp'],
        ['b200', 'fp4', 'none'],
        ['b200', 'fp8', 'none'],
        ['h200', 'fp8', 'none'],
      ].map(([hardware, precision, spec_method]) => ({
        model: 'dsr1',
        isl: 1024,
        osl: 1024,
        benchmark_type: 'single_turn',
        hardware,
        precision,
        spec_method,
        framework: 'sglang',
        disagg: false,
        date: '2026-03-01',
      })),
    ),
  );

  it('lists every comparison with data when nothing is selected', async () => {
    const body = await getJson('format=json');
    expect(body.generatedAt).toBe('2026-03-01');
    expect(body.available).toEqual([
      {
        kind: 'gpu',
        slug: 'deepseek-r1-b200-vs-h200',
        model: 'deepseek-r1',
        gpus: ['b200', 'h200'],
        precisions: [],
        specMethod: null,
      },
      {
        kind: 'precision',
        slug: 'deepseek-r1-b200-fp4-vs-fp8',
        model: 'deepseek-r1',
        gpus: ['b200'],
        precisions: ['fp4', 'fp8'],
        specMethod: null,
      },
      {
        kind: 'spec-decode',
        slug: 'deepseek-r1-b200-fp4-mtp-vs-none',
        model: 'deepseek-r1',
        gpus: ['b200'],
        precisions: ['fp4'],
        specMethod: 'mtp',
      },
    ]);
    for (const { slug, kind } of body.available) {
      const comparison = await getJson(`slug=${slug}`);
      expect(comparison.params.slug).toBe(slug);
      expect(comparison.comparison.kind).toBe(kind);
    }
  });

  it('serves the list as CSV', async () => {
    const response = await GET(request('/api/v1/views/compare?format=csv'));
    const csv = await response.text();
    const lines = csv.trim().split('\r\n');
    expect(lines).toHaveLength(4);
    expect(lines[2]).toContain('deepseek-r1-b200-fp4-vs-fp8');
  });
});
