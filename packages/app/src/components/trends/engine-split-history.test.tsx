// @test-environment jsdom

import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { act, createElement } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it, vi, mock } from 'bun:test';

import { type DrafterVariant, resolveDrafterVariant } from '@semianalysisai/inferencex-constants';

import type { BenchmarkRow } from '@/lib/api/api';
import { Model, Scenario } from '@/lib/catalog/data-mappings';

// Each hook hands its engine-filtered rows to one builder; capture what reaches it.
const received = {
  trend: vi.fn(),
  frontier: vi.fn(),
  historicalBest: vi.fn(),
};

const actualTrendCore = {
  ...(await import('@/components/inference/hooks/interpolated-trend-core')),
};
mock.module('@/components/inference/hooks/interpolated-trend-core', () => ({
  ...actualTrendCore,
  prepareTrendRows: (rows: BenchmarkRow[], ...rest: unknown[]) => {
    received.trend(rows.map((row) => row.id));
    return (actualTrendCore.prepareTrendRows as (...args: unknown[]) => unknown)(rows, ...rest);
  },
}));
const actualFrontier = { ...(await import('@/components/trends/frontier-history-core')) };
mock.module('@/components/trends/frontier-history-core', () => ({
  ...actualFrontier,
  buildFrontierHistory: (rows: BenchmarkRow[], ...rest: unknown[]) => {
    received.frontier(rows.map((row) => row.id));
    return (actualFrontier.buildFrontierHistory as (...args: unknown[]) => unknown)(rows, ...rest);
  },
}));
const actualHistoricalBest = { ...(await import('@/components/calculator/historical-best')) };
mock.module('@/components/calculator/historical-best', () => ({
  ...actualHistoricalBest,
  groupHistoryByHwKeyAndDate: (input: { rows: BenchmarkRow[] }) => {
    received.historicalBest(input.rows.map((row) => row.id));
    return (actualHistoricalBest.groupHistoryByHwKeyAndDate as (arg: unknown) => unknown)(input);
  },
}));

const { useInterpolatedTrendData } =
  await import('@/components/inference/hooks/useInterpolatedTrendData');
const { useFrontierHistory } = await import('./useFrontierHistory');
const { useHistoricalBest } = await import('@/components/calculator/useHistoricalBest');
const { useProfitHistory } = await import('@/components/calculator/useProfitHistory');
const { benchmarkQueryOptions } = await import('@/hooks/api/use-benchmarks');

declare global {
  var IS_REACT_ACT_ENVIRONMENT: boolean;
}

globalThis.IS_REACT_ACT_ENVIRONMENT = true;

function kimiRow(id: number, hardware: string, framework: string, spec_method: string) {
  return {
    id,
    hardware,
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
    conc: 64,
    image: 'example.invalid/inference:fixture',
    metrics: { tput_per_gpu: 450, median_intvty: 12.5, p90_intvty: 12.5 },
    date: '2026-11-20',
    run_url: null,
  } as BenchmarkRow;
}

// Ids: 1 vLLM, 2 wrapped SGLang, 3 another wrapped SGLang, 4 another engine.
const ROWS = [
  kimiRow(1, 'b200', 'vllm', 'mtp'),
  kimiRow(2, 'h200', 'dynamo-sglang', 'draft_model'),
  kimiRow(3, 'b300', 'infera-sglang', 'none'),
  kimiRow(4, 'mi355x', 'atom', 'mtp'),
];
const SGLANG = resolveDrafterVariant(Model.Kimi_K3_1_Pro, 'sglang');
const VLLM = resolveDrafterVariant(Model.Kimi_K3_1_Pro, 'vllm');
const EXPECTED: [string, DrafterVariant | null, number[]][] = [
  ['sglang', SGLANG, [2, 3, 4]],
  ['vllm', VLLM, [1, 4]],
  ['no variant', null, [1, 2, 3, 4]],
];

let root: Root;
let client: QueryClient;
let profitRows: number[] = [];

function Probe({ drafter }: { drafter: DrafterVariant | null }) {
  useInterpolatedTrendData({
    selectedModel: Model.Kimi_K3_1_Pro,
    selectedScenario: Scenario.OneK_OneK,
    selectedPrecisions: ['fp4'],
    selectedYAxisMetric: 'y_tpPerGpu',
    pickedTarget: 10,
    activeHwKeys: new Set(),
    availableDates: ['2026-11-20'],
    enabled: true,
    drafter,
  });
  useFrontierHistory({
    selectedModel: Model.Kimi_K3_1_Pro,
    selectedScenario: Scenario.OneK_OneK,
    selectedPrecisions: ['fp4'],
    selectedYAxisMetric: 'y_tpPerGpu',
    higherIsBetter: true,
    tokenRevenuePricing: null,
    tcoBasis: 'internal',
    chipBasis: 'pool',
    activeHwKeys: new Set<string>(),
    groupBy: 'vendor',
    enabled: true,
    drafter,
  } as Parameters<typeof useFrontierHistory>[0]);
  useHistoricalBest({
    model: Model.Kimi_K3_1_Pro,
    sequence: Scenario.OneK_OneK,
    precisions: ['fp4'],
    targetValue: 10,
    mode: 'interactivity_to_throughput',
    costProvider: 'costh',
    costType: 'total',
    drafter,
    enabled: true,
  } as Parameters<typeof useHistoricalBest>[0]);
  const profit = useProfitHistory({
    model: Model.Kimi_K3_1_Pro,
    sequence: Scenario.OneK_OneK,
    selectedGPUs: ['b200'],
    selectedDates: ['2026-11-20'],
    dateRange: { startDate: '', endDate: '' },
    currentRunDate: undefined,
    drafter,
  });
  profitRows = profit.rowsByDate.flatMap((entry) => entry.rows.map((row) => row.id));
  return null;
}

async function renderFor(drafter: DrafterVariant | null) {
  act(() =>
    root.render(createElement(QueryClientProvider, { client }, createElement(Probe, { drafter }))),
  );
  await act(async () => {
    await Promise.all(
      client
        .getQueryCache()
        .getAll()
        .map((query) => query.promise),
    );
  });
}

const last = (spy: ReturnType<typeof vi.fn>) => spy.mock.calls.at(-1)?.[0] as number[] | undefined;

beforeEach(() => {
  for (const spy of Object.values(received)) spy.mockClear();
  profitRows = [];
  client = new QueryClient({ defaultOptions: { queries: { staleTime: Infinity, retry: false } } });
  for (const view of ['trends', 'full', 'calculator']) {
    client.setQueryData(
      ['benchmark-history', Model.Kimi_K3_1_Pro, 1024, 1024, 'fixed', view],
      ROWS,
    );
  }
  // The profit history's exact-date query, keyed as the hook builds it.
  client.setQueryData(
    benchmarkQueryOptions(Model.Kimi_K3_1_Pro, '2026-11-20', true, true, undefined, undefined, {
      type: 'calculator',
      sequence: Scenario.OneK_OneK,
    }).queryKey,
    ROWS,
  );
  root = createRoot(document.createElement('div'));
});

afterEach(() => {
  act(() => root.unmount());
  client.clear();
});

describe('history hooks engine split', () => {
  it.each(EXPECTED)('the %s graph keeps rows %j', async (_name, drafter, ids) => {
    await renderFor(drafter);
    expect(last(received.trend)?.toSorted()).toEqual(ids);
    expect(last(received.frontier)?.toSorted()).toEqual(ids);
    expect(last(received.historicalBest)?.toSorted()).toEqual(ids);
    expect(profitRows.toSorted()).toEqual(ids);
  });
});
