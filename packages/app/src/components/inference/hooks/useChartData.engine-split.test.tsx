// @test-environment jsdom

import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { act, createElement } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it, vi, mock } from 'bun:test';

import { type DrafterVariant, resolveDrafterVariant } from '@semianalysisai/inferencex-constants';

import type { BenchmarkRow } from '@/lib/api/api';
import { Model, Scenario } from '@/lib/catalog/data-mappings';

const mockFetchBenchmarks = vi.fn();
const actual = { ...(await import('@/lib/api/api')) };
mock.module('@/lib/api/api', () => ({
  ...actual,
  fetchBenchmarks: mockFetchBenchmarks,
}));

const mockGetLatestBenchmarks = vi.fn();
mock.module('@/app/api/unofficial-run/route', () => ({
  GET: () => Response.json({ benchmarks: [], evaluations: [] }),
}));
mock.module('@semianalysisai/inferencex-db/connection', () => ({
  getDb: () => 'mock-sql',
  FIXTURES_MODE: false,
}));
mock.module('@semianalysisai/inferencex-db/queries/benchmarks', () => ({
  getLatestBenchmarks: mockGetLatestBenchmarks,
  getBenchmarksForRun: vi.fn(),
}));
mock.module('@/lib/cache/api-cache', () => ({
  cachedQuery: (fn: (...args: unknown[]) => unknown) => fn,
  cachedDerivedData: (fn: (...args: unknown[]) => unknown) => fn,
  cachedJson: (_request: Request, data: unknown) => Response.json(data),
  cachedText: (data: string, contentType: string) =>
    new Response(data, { headers: { 'Content-Type': contentType } }),
}));

import { NextRequest } from 'next/server';

import { GET as inferenceView } from '@/app/api/v1/views/inference/route';

import { useChartData } from './useChartData';
import { loadSystemPowerModeler } from '@/lib/power/system-power-modeler';

await loadSystemPowerModeler();

declare global {
  var IS_REACT_ACT_ENVIRONMENT: boolean;
}

globalThis.IS_REACT_ACT_ENVIRONMENT = true;

/** One Kimi K3.1 Pro row per framework, told apart by its concurrency. */
function kimiRow(id: number, framework: string, spec_method: string, conc: number) {
  return {
    id,
    hardware: 'b200',
    framework,
    model: 'kimik3.1',
    precision: 'fp4',
    spec_method,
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
    conc,
    image: 'example.invalid/inference:fixture',
    metrics: {
      tput_per_gpu: 450,
      input_tput_per_gpu: 50,
      median_intvty: 12.5,
      median_e2el: 2.3,
      p90_ttft: 0.5,
    },
    date: '2026-11-20',
    run_url: null,
  } as BenchmarkRow;
}

// Concurrency encodes the engine: 1 vLLM, 2 SGLang, 3 wrapped SGLang, 4 another engine,
// 5 TokenSpeed with RadixArk DFlash, 6 TokenSpeed with Inferact DSpark.
const ROWS = [
  kimiRow(1, 'vllm', 'mtp', 1),
  kimiRow(2, 'sglang', 'draft_model', 2),
  kimiRow(3, 'dynamo-sglang', 'none', 3),
  kimiRow(4, 'atom', 'mtp', 4),
  kimiRow(5, 'tokenspeed', 'draft_model', 5),
  kimiRow(6, 'tokenspeed', 'mtp', 6),
];

type ChartDataResult = ReturnType<typeof useChartData>;
const renders: ChartDataResult[] = [];

function Probe({ drafter }: { drafter: DrafterVariant | null }) {
  renders.push(
    useChartData(
      Model.Kimi_K3_1_Pro,
      Scenario.OneK_OneK,
      ['fp4'],
      'y_tpPerGpu',
      null,
      null,
      [],
      [],
      { startDate: '', endDate: '' },
      null,
      null,
      null,
      'normalized',
      undefined,
      true,
      undefined,
      'p90',
      null,
      undefined,
      undefined,
      undefined,
      undefined,
      undefined,
      undefined,
      undefined,
      undefined,
      undefined,
      undefined,
      undefined,
      undefined,
      false,
      undefined,
      drafter,
    ),
  );
  return null;
}

let root: Root;
let client: QueryClient;

async function concsFor(drafter: DrafterVariant | null): Promise<number[]> {
  act(() =>
    root.render(createElement(QueryClientProvider, { client }, createElement(Probe, { drafter }))),
  );
  await act(() => client.getQueryCache().find({ queryKey: ['benchmarks'] })?.promise);
  act(() =>
    root.render(createElement(QueryClientProvider, { client }, createElement(Probe, { drafter }))),
  );
  return [...new Set(renders.at(-1)!.selectionPoints.map((point) => point.conc))].toSorted();
}

async function apiConcs(engine: string): Promise<number[]> {
  const response = await inferenceView(
    new NextRequest(
      new URL(
        `/api/v1/views/inference?model=Kimi-K3.1-Pro&sequence=1k/1k&precisions=fp4&best=false&allPoints=true&engine=${engine}`,
        'http://localhost',
      ),
    ),
  );
  const body: { series: { points: { concurrency: number }[] }[] } = await response.json();
  return [
    ...new Set(body.series.flatMap((series) => series.points.map((point) => point.concurrency))),
  ].toSorted();
}

beforeEach(() => {
  renders.length = 0;
  mockFetchBenchmarks.mockResolvedValue(ROWS);
  mockGetLatestBenchmarks.mockResolvedValue(ROWS);
  client = new QueryClient({ defaultOptions: { queries: { staleTime: Infinity, retry: false } } });
  root = createRoot(document.createElement('div'));
});

afterEach(() => {
  act(() => root.unmount());
  client.clear();
  vi.clearAllMocks();
});

describe('useChartData engine split', () => {
  it('plots SGLang, TokenSpeed DFlash and other engines on the SGLang graph, never vLLM', async () => {
    expect(await concsFor(resolveDrafterVariant(Model.Kimi_K3_1_Pro, 'sglang'))).toEqual([
      2, 3, 4, 5,
    ]);
  });

  it('plots vLLM, TokenSpeed DSpark and other engines on the vLLM graph, never SGLang', async () => {
    expect(await concsFor(resolveDrafterVariant(Model.Kimi_K3_1_Pro, 'vllm'))).toEqual([1, 4, 6]);
  });

  it('keeps every row without an engine variant', async () => {
    expect(await concsFor(null)).toEqual([1, 2, 3, 4, 5, 6]);
  });
});

describe('engine split UI/API parity', () => {
  it.each(['sglang', 'vllm'])(
    'the %s graph and the inference view API keep the same rows',
    async (engine) => {
      const ui = await concsFor(resolveDrafterVariant(Model.Kimi_K3_1_Pro, engine));
      expect(await apiConcs(engine)).toEqual(ui);
    },
  );
});
