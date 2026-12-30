import { NextRequest } from 'next/server';
import { describe, expect, it, mock } from 'bun:test';

import type { AvailabilityRow, BenchmarkRow } from '@/lib/api/api';

let availability: Pick<AvailabilityRow, 'model' | 'hardware' | 'benchmark_type' | 'isl' | 'osl'>[] =
  [];

const agentic = (model: string, hardware: string) => ({
  model,
  hardware,
  benchmark_type: 'agentic_traces',
  isl: null,
  osl: null,
});
const fixed = (model: string, hardware: string, isl = 8192) => ({
  model,
  hardware,
  benchmark_type: 'single_turn',
  isl,
  osl: 1024,
});

const AGENTIC_ROWS = [
  { conc: 1, interactivity: 60, throughput: 500 },
  { conc: 16, interactivity: 25, throughput: 1500 },
].map(({ conc, interactivity, throughput }) => ({
  id: conc,
  hardware: 'b200',
  framework: 'vllm',
  model: 'dsv41flash',
  precision: 'fp4',
  spec_method: 'none',
  disagg: false,
  is_multinode: false,
  prefill_tp: 8,
  prefill_ep: 8,
  prefill_dp_attention: false,
  prefill_num_workers: 0,
  decode_tp: 8,
  decode_ep: 8,
  decode_dp_attention: false,
  decode_num_workers: 0,
  num_prefill_gpu: 8,
  num_decode_gpu: 8,
  benchmark_type: 'agentic_traces',
  isl: null,
  osl: null,
  conc,
  offload_mode: 'off',
  image: null,
  metrics: {
    p90_itl: 1 / interactivity,
    tput_per_gpu: throughput,
    output_tput_per_gpu: throughput / 5,
    input_tput_per_gpu: (throughput * 4) / 5,
    server_gpu_cache_hit_rate: 0.9,
  },
  date: '2026-12-01',
  run_url: null,
})) as BenchmarkRow[];

mock.module('@semianalysisai/inferencex-db/connection', () => ({
  FIXTURES_MODE: false,
  getDb: () => ({}),
}));
mock.module('@semianalysisai/inferencex-db/queries/benchmarks', () => ({
  getLatestBenchmarks: () => Promise.resolve(AGENTIC_ROWS),
  getBenchmarksForRun: () => Promise.resolve([]),
  getAllBenchmarksForHistory: (_sql: unknown, _models: string[], isl: number | null) =>
    Promise.resolve(isl === null ? AGENTIC_ROWS : []),
}));
mock.module('@/lib/compare/compare-availability', () => ({
  getCachedAvailability: () => Promise.resolve(availability),
}));
mock.module('@/lib/cache/api-cache', () => ({
  cachedQuery: (fn: (...args: unknown[]) => unknown) => fn,
  cachedDerivedData: (fn: (...args: unknown[]) => unknown) => fn,
  cachedJson: (_request: Request, data: unknown) => Response.json(data),
  cachedText: (data: string) => new Response(data),
}));

const calculator = await import('@/app/api/v1/views/calculator/route');
const fleet = await import('@/app/api/v1/views/fleet/route');
const historical = await import('@/app/api/v1/views/historical/route');
const inference = await import('@/app/api/v1/views/inference/route');
const { resolveScenarioParam } = await import('./default-scenario.server');

const defaultFor = (...models: string[]) => resolveScenarioParam(new URLSearchParams(), models);

describe('workload of a request that names none', () => {
  it.each([
    ['calculator', calculator.GET, ''],
    ['fleet', fleet.GET, '&mw=10'],
    ['historical', historical.GET, ''],
    ['inference', inference.GET, ''],
  ] as const)(
    'answers %s with the AgentX results of a model without 8K/1K',
    async (view, get, query) => {
      availability = [agentic('dsv41flash', 'b200'), fixed('dsr1', 'b200'), fixed('dsr1', 'h200')];
      const response = await get(
        new NextRequest(`http://localhost/api/v1/views/${view}?model=DeepSeek-V4.1-Flash${query}`),
      );
      const answer = await response.json();
      expect(answer.params.scenario).toBe('agentic-traces');
      expect(answer.count).toBeGreaterThan(0);
    },
  );

  it('keeps 8K/1K while it compares at least two chips', async () => {
    availability = [
      agentic('dsv4', 'b200'),
      agentic('dsv4', 'h200'),
      fixed('dsv4', 'b200'),
      fixed('dsv4', 'h200'),
    ];
    expect(await defaultFor('dsv4')).toBe('8k/1k');
  });

  it('counts the chips of 8K/1K over every release of the model', async () => {
    availability = [
      agentic('glm5.2', 'b200'),
      fixed('glm5.3', 'mi355x'),
      fixed('glm5.3', 'mi355x'),
      fixed('glm5.3', 'b200', 1024),
    ];
    expect(await defaultFor('glm5.2', 'glm5.3')).toBe('agentic-traces');
    availability.push(fixed('glm5.2', 'b200'));
    expect(await defaultFor('glm5.2', 'glm5.3')).toBe('8k/1k');
  });

  it('keeps 8K/1K for a model without AgentX results', async () => {
    availability = [fixed('kimik2.6', 'b200'), agentic('kimik3', 'b200')];
    expect(await defaultFor('kimik2.6')).toBe('8k/1k');
  });

  it('leaves a named workload alone, also under its older name', async () => {
    availability = [agentic('dsv41flash', 'b200')];
    for (const query of ['scenario=8k/1k', 'sequence=8k-1k']) {
      expect(await resolveScenarioParam(new URLSearchParams(query), ['dsv41flash'])).toBe('8k/1k');
    }
  });
});
