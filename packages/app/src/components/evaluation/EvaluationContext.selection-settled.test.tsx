// @test-environment jsdom
import { DISPLAY_MODEL_TO_DB, scenarioToIslOsl } from '@semianalysisai/inferencex-constants';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import * as NextNavigation from 'next/navigation';
import { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it, vi, mock } from 'bun:test';
import {
  advanceTimersByTimeAsync,
  stubGlobal,
  unstubAllGlobals,
  useFakeTimers,
  useRealTimers,
} from '@/test/helpers';

import { compactEvalRows } from '@/components/evaluation/compact-rows';
import { EvaluationProvider, useEvaluation } from '@/components/evaluation/EvaluationContext';
import type { AvailabilityRow, EvalRow } from '@/lib/api/api';
import { registerAnalyticsClient } from '@/lib/analytics/analytics';
import { compactAvailability } from '@/lib/benchmarks/compact-availability';
import { Model, Precision, Scenario } from '@/lib/catalog/data-mappings';
import { refreshUrlParams, writeUrlParams } from '@/lib/routing/url-state';
import { GlobalFilterProvider } from '@/providers/GlobalFilterContext';
import * as UnofficialRunProvider from '@/providers/unofficial-run-provider';

const actualNavigation = { ...NextNavigation };
const actualUnofficialRun = { ...UnofficialRunProvider };
mock.module('next/navigation', () => ({
  ...actualNavigation,
  usePathname: () => '/infx/evaluation',
}));
mock.module('@/providers/unofficial-run-provider', () => ({
  ...actualUnofficialRun,
  useUnofficialRun: () => ({
    availableModelsAndScenarios: [],
    unofficialEvalRows: undefined,
    localOfficialOverride: null,
  }),
}));

const DATE = '2026-03-01';
const MODEL_KEY = DISPLAY_MODEL_TO_DB[Model.DeepSeek_R1]![0]!;
const OTHER_MODEL_KEY = 'ergo';
// fp8 runs on two chips, fp4 only on H200, so a precision pick resets the hardware.
const RUNS = [
  ['b200', 'fp8'],
  ['h200', 'fp8'],
  ['h200', 'fp4'],
] as const;

// Benchmarked but never evaluated.
const UNEVALUATED_RUN = ['h100', 'fp8', DISPLAY_MODEL_TO_DB[Model.Llama3_3_70B]![0]!] as const;

const AVAILABILITY = compactAvailability(
  [...RUNS, UNEVALUATED_RUN].map(([hardware, precision, model = MODEL_KEY]): AvailabilityRow => ({
    model,
    precision,
    hardware,
    framework: 'sglang',
    spec_method: 'none',
    disagg: false,
    date: DATE,
    ...scenarioToIslOsl(Scenario.EightK_OneK)!,
    benchmark_type: 'fixed',
  })),
);

const EVAL_ROWS = RUNS.map(
  ([hardware, precision], index) =>
    ({
      id: index + 1,
      config_id: index + 1,
      hardware,
      framework: 'sglang',
      model: MODEL_KEY,
      precision,
      spec_method: 'none',
      spec_algorithm: null,
      spec_draft_model: null,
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
      task: 'gsm8k',
      date: DATE,
      conc: 128,
      metrics: { em_strict: 0.9, em_strict_se: 0.01 },
      timestamp: `${DATE}T00:00:00Z`,
      run_url: null,
    }) as EvalRow,
);
// Another model alone has a benchmark that sorts before gsm8k.
const EVALUATIONS = compactEvalRows([
  ...EVAL_ROWS,
  {
    ...EVAL_ROWS[0]!,
    id: 9,
    config_id: 9,
    model: OTHER_MODEL_KEY,
    task: 'gpqa_diamond',
  } as EvalRow,
]);

const fetchMock = vi.fn((input: string) => {
  const path = new URL(input, 'http://localhost').pathname;
  if (path === '/api/v1/availability/compact') return Promise.resolve(Response.json(AVAILABILITY));
  if (path === '/api/v1/evaluations/compact') return Promise.resolve(Response.json(EVALUATIONS));
  if (path === '/api/v1/workflow-info') {
    return Promise.resolve(
      Response.json({ runs: [], changelogs: [], configs: [], runConfigs: [] }),
    );
  }
  return Promise.resolve(Response.json([]));
});

const capture = vi.fn();

let enabledHardware = new Set<string>();
let selectedBenchmark: string | undefined;
let availableBenchmarks: string[] = [];
let availableModels: Model[] = [];
let setSelectedModel: (model: string) => void = () => {};
let toggleHardware: (hwKey: string) => void = () => {};
let setSelectedPrecisions: (precisions: string[]) => void = () => {};

function Probe() {
  ({
    enabledHardware,
    toggleHardware,
    setSelectedPrecisions,
    selectedBenchmark,
    availableBenchmarks,
    availableModels,
    setSelectedModel,
  } = useEvaluation());
  return null;
}

let root: Root;
let container: HTMLDivElement;
let client: QueryClient;

async function mount() {
  act(() =>
    root.render(
      <QueryClientProvider client={client}>
        <GlobalFilterProvider
          initialModel={Model.DeepSeek_R1}
          initialScenario={Scenario.EightK_OneK}
          initialPrecisions={[Precision.FP8]}
        >
          <EvaluationProvider>
            <Probe />
          </EvaluationProvider>
        </GlobalFilterProvider>
      </QueryClientProvider>,
    ),
  );
  for (let pass = 0; pass < 100 && enabledHardware.size === 0; pass++)
    await act(() => advanceTimersByTimeAsync(1));
  expect(enabledHardware.size).toBe(2);
}

beforeEach(() => {
  useFakeTimers({ toFake: ['setTimeout', 'clearTimeout', 'setInterval', 'clearInterval'] });
  stubGlobal('fetch', fetchMock);
  capture.mockClear();
  registerAnalyticsClient({ capture });
  client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  container = document.createElement('div');
  document.body.append(container);
  root = createRoot(container);
  window.history.replaceState(null, '', '/infx/evaluation');
  writeUrlParams({ g_model: undefined });
  refreshUrlParams();
});

afterEach(() => {
  act(() => root.unmount());
  container.remove();
  client.clear();
  unstubAllGlobals();
  useRealTimers();
});

describe('benchmark selection', () => {
  it('opens on a benchmark the selected model has results for', async () => {
    await mount();
    expect(selectedBenchmark).toBe('gsm8k');
    expect(availableBenchmarks).toEqual(['gsm8k']);
  });

  it('ignores a linked benchmark the selected model has no results for', async () => {
    window.history.replaceState(null, '', '/infx/evaluation?e_bench=gpqa_diamond');
    refreshUrlParams();
    await mount();
    expect(selectedBenchmark).toBe('gsm8k');
  });
});

describe('model menu', () => {
  it('leaves out models without evaluations unless one is already selected', async () => {
    await mount();
    expect(availableModels).toEqual([Model.DeepSeek_R1]);
    act(() => setSelectedModel(Model.Llama3_3_70B));
    expect(availableModels).toEqual([Model.DeepSeek_R1, Model.Llama3_3_70B]);
  });
});

describe('evaluation_hw_selection_settled', () => {
  it('is not sent for the default selection made when the evaluations load', async () => {
    await mount();
    await act(() => advanceTimersByTimeAsync(5000));
    expect(capture.mock.calls.map(([name]) => name)).not.toContain(
      'evaluation_hw_selection_settled',
    );
  });

  it('is not sent when a precision pick resets the hardware', async () => {
    await mount();
    await act(() => advanceTimersByTimeAsync(5000));
    act(() => setSelectedPrecisions([Precision.FP4]));
    for (let pass = 0; pass < 100 && enabledHardware.size !== 1; pass++)
      await act(() => advanceTimersByTimeAsync(1));
    expect([...enabledHardware]).toEqual(['h200_sglang']);
    await act(() => advanceTimersByTimeAsync(5000));
    expect(capture.mock.calls.map(([name]) => name)).not.toContain(
      'evaluation_hw_selection_settled',
    );
  });

  it('is sent once for a GPU the reader toggles', async () => {
    await mount();
    act(() => toggleHardware([...enabledHardware][0]!));
    const expected = [...enabledHardware].toSorted();
    await act(() => advanceTimersByTimeAsync(5000));
    expect(
      capture.mock.calls
        .filter(([name]) => name === 'evaluation_hw_selection_settled')
        .map(([, props]) => props.gpus),
    ).toEqual([expected]);
  });
});
