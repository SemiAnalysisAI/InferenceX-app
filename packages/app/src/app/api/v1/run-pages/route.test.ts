import { beforeEach, describe, expect, it, mock, spyOn, vi } from 'bun:test';
import { NextRequest } from 'next/server';

import type { BenchmarkRow } from '@/lib/api/api';
import * as models from '@/lib/catalog/data-mappings';
import { getChipHw } from '@/lib/catalog/chip-pages';
import { getRunPageEntry } from '@/lib/live-seo/run-pages';

const benchmarks = vi.fn<(keys: string[]) => Promise<BenchmarkRow[]>>();
const availability = vi.fn(() => Promise.resolve([{ model: 'qwen3.5', hardware: 'b200' }]));

mock.module('@/lib/cache/api-cache', () => ({
  cachedDerivedData: <T>(fn: T) => fn,
  cachedJson: (_request: Request, data: unknown) => Response.json(data),
  cachedQuery: () => availability,
}));
mock.module('@/lib/benchmarks/benchmark-data.server', () => ({ getCachedBenchmarks: benchmarks }));

const { GET } = await import('./route');
const { getRunPageData } = await import('@/lib/live-seo/run-rankings-data.server');

const slug = 'qwen-3-5-on-b200';
const pairing = {
  slug,
  path: '/run/qwen-3-5-on-b200',
  model: 'Qwen-3.5-397B-A17B',
  modelSlug: 'qwen-3-5',
  modelLabel: 'Qwen3.5',
  chip: 'b200',
  hardware: 'b200',
  hardwareLabel: 'B200',
};

function read(search = '') {
  return GET(new NextRequest(`http://localhost/api/v1/run-pages${search}`));
}

function row(id: number, speed: number, throughput: number): BenchmarkRow {
  return {
    id,
    model: 'qwen3.5',
    hardware: 'b200',
    framework: 'sglang',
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
    conc: id,
    offload_mode: 'off',
    image: null,
    metrics: {
      median_intvty: speed,
      tput_per_gpu: throughput,
      median_ttft: (100 + id) / 1000,
      median_tpot: 1 / speed,
    },
    date: '2026-07-20',
    run_url: null,
  };
}

async function readData(rows: BenchmarkRow[], runSlug = slug) {
  benchmarks.mockResolvedValue(rows);
  const response = await read(`?slug=${runSlug}`);
  const body = await response.json();
  return body.entries[0].data;
}

beforeEach(() => {
  vi.clearAllMocks();
  benchmarks.mockResolvedValue([]);
});

describe('GET /api/v1/run-pages', () => {
  it('lists only available pairs without loading model benchmarks', async () => {
    const response = await read();
    expect(response.status).toBe(200);
    expect(await response.json()).toEqual({
      params: { slug: null },
      entries: [{ ...pairing, data: null }],
    });
    expect(benchmarks).not.toHaveBeenCalled();
  });

  it('resolves a page alias and returns the same per-chip ladder and costs as the UI', async () => {
    benchmarks.mockResolvedValue([
      row(1, 30, 1400),
      row(2, 50, 1000),
      row(3, 75, 700),
      row(4, 100, 500),
      { ...row(5, 200, 9000), hardware: 'mi355x' },
    ]);
    const response = await read('?slug=Qwen3.5-on-B200');
    expect(response.status).toBe(200);
    expect(benchmarks).toHaveBeenCalledWith(['qwen3.5']);
    const body = await response.json();
    expect(body).toEqual({
      params: { slug },
      entries: [{ ...pairing, data: await getRunPageData(slug) }],
    });
    const { data } = body.entries[0];
    expect(data).toMatchObject({
      hasData: true,
      configCount: 4,
      scenario: 'single_turn_8k1k',
      primaryTier: 50,
      bestThroughputPerGpu: 1400,
      bestMedianTtft: 0.101,
      bestMedianTpot: 0.01,
    });
    const { costh, costr } = getChipHw(getRunPageEntry(slug)!.chip);
    expect(data.tierLadder[1]).toMatchObject({ tier: 50, throughputPerGpu: 1000 });
    expect(data.tierLadder[1].costPerMtok).toBeCloseTo(costh / 3.6);
    expect(data.costTiers[0].costPerMtok).toBeCloseTo(costh / 3.6);
    expect(data.costTiers[1].costPerMtok).toBeCloseTo(costr / 3.6);
  });

  it('takes the peak and the best latencies from the scenario the page names', async () => {
    const data = await readData([
      row(1, 50, 1000),
      row(2, 100, 500),
      {
        ...row(3, 300, 9000),
        isl: 1024,
        metrics: { ...row(3, 300, 9000).metrics, median_ttft: 0.02 },
      },
    ]);
    expect(data).toMatchObject({
      scenario: 'single_turn_8k1k',
      configCount: 3,
      bestThroughputPerGpu: 1000,
      bestMedianTtft: 0.101,
      bestMedianTpot: 0.01,
    });
  });

  it.each([
    ['faster', 150, [row(1, 140, 4000), row(2, 210, 1000)]],
    ['slower', 30, [row(1, 25, 4000), row(2, 40, 3000)]],
  ])('leads with the next %s target when nothing ran at 50 tok/s/user', async (_, tier, rows) => {
    const data = await readData(rows);
    const lead = data.tierLadder.find((entry: { tier: number }) => entry.tier === tier);
    expect(data.primaryTier).toBe(tier);
    expect(lead.costPerMtok).toBeGreaterThan(0);
    expect(data.costTiers[0].costPerMtok).toBeCloseTo(lead.costPerMtok);
  });

  it('names an engine only at measured speeds', async () => {
    const { tierLadder } = await readData([row(1, 50, 1000), row(2, 100, 500)]);
    expect(tierLadder).toMatchObject([
      { tier: 30, framework: null, precision: null },
      { tier: 50, framework: 'SGLang', precision: 'fp8' },
      { tier: 75, framework: 'SGLang', precision: 'fp8' },
      { tier: 100, framework: 'SGLang', precision: 'fp8' },
      { tier: 150, framework: null, precision: null },
      { tier: 200, framework: null, precision: null },
    ]);
  });

  it.each([
    ['https://github.com/SemiAnalysisAI/InferenceX/actions/runs/51381665852', true],
    ['https://github.com/NVIDIA/nv-perf-sa-review/actions/runs/47898613009', false],
    [null, false],
  ])('tells whether InferenceX CI ran every result when one comes from %s', async (url, fleet) => {
    const ours = 'https://github.com/SemiAnalysisAI/InferenceX/actions/runs/51381665851';
    const data = await readData([
      { ...row(1, 50, 1000), run_url: ours },
      { ...row(2, 100, 500), run_url: url },
    ]);
    expect(data.measuredByFleet).toBe(fleet);
  });

  it('keeps missing measurements null on a public page without results', async () => {
    const response = await read(`?slug=${slug}`);
    expect(response.status).toBe(200);
    const body = await response.json();
    const { data } = body.entries[0];
    expect(data).toMatchObject({
      hasData: false,
      configCount: 0,
      bestThroughputPerGpu: null,
      bestMedianTtft: null,
      bestMedianTpot: null,
      costTiers: [],
      oldest: null,
      newest: null,
    });
    expect(data.tierLadder).toHaveLength(6);
    for (const tier of data.tierLadder) {
      expect(tier).toMatchObject({ throughputPerGpu: null, costPerMtok: null });
    }
  });

  it('omits gated models from the index and does not read their benchmarks via an alias', async () => {
    const visible = spyOn(models, 'isModelVisible').mockReturnValue(false);
    try {
      const index = await read();
      expect(await index.json()).toEqual({ params: { slug: null }, entries: [] });
      const response = await read('?slug=qwen3.5-on-b200');
      expect(response.status).toBe(404);
      expect(await response.json()).toEqual({ error: 'Not found' });
      expect(benchmarks).not.toHaveBeenCalled();
    } finally {
      visible.mockRestore();
    }
  });

  it.each([
    ['?slug=unknown-on-b200', 404],
    ['?slug=', 400],
    ['?slug=%20', 400],
    [`?slug=${slug}&slug=${slug}`, 400],
    [`?slug=${slug}&unofficialrun=123`, 400],
    ['?runId=123', 400],
  ] as const)('rejects %s before loading data', async (query, status) => {
    const response = await read(query);
    expect(response.status).toBe(status);
    expect(benchmarks).not.toHaveBeenCalled();
    expect(availability).not.toHaveBeenCalled();
  });

  it('returns a generic error on a failed data read', async () => {
    benchmarks.mockRejectedValueOnce(new Error('query failure'));
    const log = spyOn(console, 'error').mockImplementation(() => {});
    try {
      const response = await read(`?slug=${slug}`);
      expect(response.status).toBe(500);
      expect(await response.json()).toEqual({ error: 'Internal server error' });
    } finally {
      log.mockRestore();
    }
  });

  // Partner snapshots store placeholder flags, so a false is as misleading as a true.
  it.each([true, false])('withholds the deployment flags stored as %s', async (stored) => {
    const curve = (model: string, hardware: string) =>
      [row(1, 140, 4000), row(2, 40, 7000)].map((point) => ({
        ...point,
        model,
        hardware,
        framework: 'dynamo-sglang',
        disagg: stored,
        is_multinode: stored,
        benchmark_type: 'agentic_traces',
        isl: null,
        osl: null,
        metrics: {
          ...point.metrics,
          p90_itl: 1 / point.metrics.median_intvty,
          p90_ttlt: 20 + point.id,
        },
      }));
    const hidden = await readData(curve('minimaxm4', 'gb300'), 'minimax-m4-on-gb300-nvl72');
    expect(hidden).toMatchObject({ hasData: true, hasDisagg: null, hasMultinode: null });
    const measured = hidden.tierLadder.filter(
      (tier: { throughputPerGpu: number | null }) => tier.throughputPerGpu !== null,
    );
    expect(measured.length).toBeGreaterThan(0);
    for (const tier of hidden.tierLadder) expect(tier.disagg).toBeNull();

    const shown = await readData(curve('glm5.4', 'gb300'), 'glm-5-4-on-gb300-nvl72');
    expect(shown).toMatchObject({ hasDisagg: stored, hasMultinode: stored });
    const at = (data: typeof shown) =>
      data.tierLadder.map(
        (tier: { throughputPerGpu: number | null; costPerMtok: number | null }) => [
          tier.throughputPerGpu,
          tier.costPerMtok,
        ],
      );
    expect(at(hidden)).toEqual(at(shown));
    expect(
      shown.tierLadder.some((tier: { disagg: boolean | null }) => tier.disagg === stored),
    ).toBe(true);
  });
});
