import { NextRequest } from 'next/server';
import { beforeEach, describe, expect, it, vi, mock } from 'bun:test';

import type { BenchmarkRow } from '@/lib/api/api';
import { Model } from '@/lib/catalog/data-mappings';
import { buildOverviewModelSummary } from '@/lib/overview/overview-data';
import { buildRankingRows } from '@/lib/live-seo/rankings';

const { mockGetCachedBenchmarks, mockCachedJson, mockCachedText } = {
  mockGetCachedBenchmarks: vi.fn(),
  mockCachedJson: vi.fn((_request: Request, data: unknown) => Response.json(data)),
  mockCachedText: vi.fn(
    (data: string, contentType: string) =>
      new Response(data, { headers: { 'Content-Type': contentType } }),
  ),
};

mock.module('@/lib/benchmarks/benchmark-data.server', () => ({
  getCachedBenchmarks: mockGetCachedBenchmarks,
}));

mock.module('@/lib/cache/api-cache', () => ({
  cachedDerivedData: <T, Args extends unknown[]>(fn: (...args: Args) => Promise<T>) => fn,
  cachedJson: mockCachedJson,
  cachedText: mockCachedText,
}));

// Imported after mock.module so the route builds its reader from the mocked cachedDerivedData.
const { GET } = await import('./route');

function request(path: string): NextRequest {
  return new NextRequest(new URL(path, 'http://localhost'));
}

let nextId = 1;

function row(overrides: Partial<BenchmarkRow> = {}): BenchmarkRow {
  return {
    id: nextId++,
    hardware: 'b200',
    framework: 'sglang',
    model: 'qwen3.5',
    precision: 'fp8',
    spec_method: 'mtp',
    disagg: false,
    is_multinode: false,
    prefill_tp: 8,
    prefill_ep: 1,
    prefill_dp_attention: false,
    prefill_num_workers: 1,
    decode_tp: 8,
    decode_ep: 1,
    decode_dp_attention: false,
    decode_num_workers: 1,
    num_prefill_gpu: 8,
    num_decode_gpu: 8,
    benchmark_type: 'single_turn',
    isl: 8192,
    osl: 1024,
    conc: 16,
    offload_mode: 'off',
    image: null,
    metrics: { median_intvty: 50, tput_per_gpu: 1000 },
    date: '2026-07-20',
    run_url: null,
    ...overrides,
  } as BenchmarkRow;
}

function frontier(hardware: string, totals: [number, number, number, number]): BenchmarkRow[] {
  return [30, 50, 75, 100].map((intvty, index) =>
    row({
      hardware,
      conc: index + 1,
      metrics: { median_intvty: intvty, tput_per_gpu: totals[index] },
    }),
  );
}

const QWEN_ROWS = [
  ...frontier('b200', [1400, 1000, 700, 500]),
  ...frontier('mi355x', [1100, 800, 500, 300]),
];

beforeEach(() => {
  vi.clearAllMocks();
  mockGetCachedBenchmarks.mockImplementation((dbKeys: string[]) =>
    Promise.resolve(dbKeys.includes('qwen3.5') ? QWEN_ROWS : []),
  );
});

const disaggregatedRows = (model: string) =>
  ['b200', 'gb200'].flatMap((hardware) =>
    [
      [140, 20, 4000],
      [90, 30, 7000],
    ].map(([interactivity, latency, throughput], index) =>
      row({
        model,
        hardware,
        precision: 'fp4',
        benchmark_type: 'agentic_traces',
        isl: null,
        osl: null,
        conc: index + 1,
        disagg: true,
        is_multinode: true,
        metrics: { p90_itl: 1 / interactivity, p90_ttlt: latency, tput_per_gpu: throughput },
      }),
    ),
  );

describe('GET /api/v1/views/rankings', () => {
  it('defaults to cheapest-gpu over every curated scenario for an explicit model', async () => {
    const response = await GET(request('/api/v1/views/rankings?model=qwen-3-5'));
    expect(response.status).toBe(200);
    const body = await response.json();

    expect(body.view).toBe('rankings');
    expect(body.apiVersion).toBe('v1');
    expect(body.generatedAt).toBe('2026-07-20');
    expect(body.params).toEqual({
      kind: 'cheapest-gpu',
      model: 'Qwen-3.5-397B-A17B',
      scenario: 'all',
      engine: 'community',
      format: 'json',
    });
    expect(body).not.toHaveProperty('tier');
    expect(
      body.entries.map((entry: { scenario: string; tier: number }) => [entry.scenario, entry.tier]),
    ).toEqual([
      ['single_turn_8k1k', 50],
      ['agentx', 125],
    ]);
    expect(body.entries[1].rows).toEqual([]);

    const summary = buildOverviewModelSummary(
      Model.Qwen3_5,
      QWEN_ROWS,
      50,
      'community',
      'single_turn_8k1k',
    );
    const expected = buildRankingRows(summary, 'cheapest-gpu');
    expect(expected.length).toBe(2);
    expect(body.entries[0].rows).toEqual(
      expected.map((rankingRow) => ({
        rank: rankingRow.rank,
        hardware: rankingRow.hardware,
        hardwareLabel: rankingRow.hardwareLabel,
        chip: rankingRow.chip?.slug ?? null,
        value: rankingRow.costPerMtok,
        unit: 'usd_per_million_tokens',
        throughputPerGpu: rankingRow.throughputPerGpu,
        costPerMtok: rankingRow.costPerMtok,
        framework: rankingRow.framework,
        precision: rankingRow.precision,
        disagg: rankingRow.disagg,
      })),
    );
    const values = body.entries[0].rows.map((r: { value: number }) => r.value);
    expect(values).toEqual([...values].sort((a, b) => a - b));
  });

  it('returns a null disagg for a model whose deployment is withheld', async () => {
    mockGetCachedBenchmarks.mockImplementation(([model]: string[]) =>
      Promise.resolve(disaggregatedRows(model)),
    );
    for (const [model, disagg] of [
      ['MiniMax-M4', null],
      [Model.GLM_5_2, true],
    ] as const) {
      const path = `/api/v1/views/rankings?model=${model}&scenario=agentx`;
      const response = await GET(request(path));
      const body = await response.json();
      const ranked = body.entries[0].rows;
      expect(ranked).toHaveLength(2);
      for (const entry of ranked) expect(entry.disagg).toBe(disagg);
      const csvResponse = await GET(request(`${path}&format=csv`));
      const csv = await csvResponse.text();
      const [header, ...lines] = csv.trim().split(/\r?\n/u);
      expect(lines).toHaveLength(2);
      const column = header.split(',').indexOf('disagg');
      for (const line of lines) expect(line.split(',')[column]).toBe(String(disagg ?? ''));
    }
  });

  it('ranks by throughput for kind=fastest-gpu', async () => {
    const response = await GET(
      request('/api/v1/views/rankings?kind=fastest-gpu&model=qwen-3-5&scenario=single_turn_8k1k'),
    );
    const body = await response.json();
    expect(body.entries).toHaveLength(1);
    const rows = body.entries[0].rows;
    expect(rows[0].unit).toBe('tokens_per_second_per_gpu');
    expect(rows[0].hardware).toBe('b200');
    expect(rows[0].value).toBe(1000);
    expect(rows[1].value).toBe(800);
  });

  it('canonicalizes scenario aliases: 8k-1k resolves like single_turn_8k1k', async () => {
    const aliasedRes = await GET(request('/api/v1/views/rankings?model=qwen-3-5&scenario=8k-1k'));
    const aliased = await aliasedRes.json();
    const canonicalRes = await GET(
      request('/api/v1/views/rankings?model=qwen-3-5&scenario=single_turn_8k1k'),
    );
    const canonical = await canonicalRes.json();
    expect(aliased).toEqual(canonical);
    expect(aliased.params.scenario).toBe('single_turn_8k1k');
  });

  it('drops rowless models from the all-models feed', async () => {
    const response = await GET(request('/api/v1/views/rankings'));
    expect(response.status).toBe(200);
    const body = await response.json();
    expect(body.entries.length).toBeGreaterThan(0);
    for (const entry of body.entries) {
      expect(entry.modelSlug).toBe('qwen-3-5');
      expect(entry.rows.length).toBeGreaterThan(0);
    }
  });

  it('rejects an unknown kind with the allowed list', async () => {
    const response = await GET(request('/api/v1/views/rankings?kind=slowest-gpu'));
    expect(response.status).toBe(400);
    expect(await response.json()).toEqual({
      error: 'Unknown kind: slowest-gpu',
      param: 'kind',
      allowed: ['fastest-gpu', 'cheapest-gpu'],
    });
  });

  it('rejects an unknown scenario with the allowed list', async () => {
    const response = await GET(request('/api/v1/views/rankings?scenario=2k-2k'));
    expect(response.status).toBe(400);
    const body = await response.json();
    expect(body.param).toBe('scenario');
    expect(body.allowed).toEqual(['single_turn_8k1k', 'agentx', '8k-1k', 'agentic']);
  });

  it('rejects an unknown model with the allowed list', async () => {
    const response = await GET(request('/api/v1/views/rankings?model=not-a-model'));
    expect(response.status).toBe(400);
    const body = await response.json();
    expect(body.param).toBe('model');
    expect(Array.isArray(body.allowed)).toBe(true);
  });

  it('serves format=csv with one flat row per ranked hardware', async () => {
    const response = await GET(
      request('/api/v1/views/rankings?model=qwen-3-5&scenario=8k-1k&format=csv'),
    );
    expect(response.status).toBe(200);
    expect(response.headers.get('Content-Type')).toContain('text/csv');
    const responseText = await response.text();
    const lines = responseText.trim().split('\r\n');
    expect(lines[0]).toBe(
      'kind,model,model_slug,scenario,tier,rank,hardware,hardware_label,chip,value,unit,framework,precision,disagg,throughput_per_gpu,cost_per_mtok',
    );
    expect(lines).toHaveLength(3);
  });
});
