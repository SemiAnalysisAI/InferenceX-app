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

import {
  InferenceProvider,
  useInferenceActions,
  useInferenceFilters,
} from '@/components/inference/InferenceContext';
import type { InferenceActionsContextType } from '@/components/inference/types';
import { EphemeralUrlStateContext } from '@/hooks/useUrlState';
import type { AvailabilityRow, BenchmarkRow } from '@/lib/api/api';
import { registerAnalyticsClient } from '@/lib/analytics/analytics';
import { compactAvailability } from '@/lib/benchmarks/compact-availability';
import { Model, Precision, Scenario } from '@/lib/catalog/data-mappings';
import { loadSystemPowerModeler } from '@/lib/power/system-power-modeler';
import { refreshUrlParams } from '@/lib/routing/url-state';
import { GlobalFilterProvider } from '@/providers/GlobalFilterContext';
import * as UnofficialRunProvider from '@/providers/unofficial-run-provider';

const actualNavigation = { ...NextNavigation };
const actualUnofficialRun = { ...UnofficialRunProvider };
mock.module('next/navigation', () => ({
  ...actualNavigation,
  usePathname: () => '/infx/inference',
}));
mock.module('@/providers/unofficial-run-provider', () => ({
  ...actualUnofficialRun,
  useUnofficialRun: () => ({ availableModelsAndScenarios: [] }),
}));

await loadSystemPowerModeler();

const DATE = '2026-06-12';
const MODEL_KEY = DISPLAY_MODEL_TO_DB[Model.DeepSeek_V4_Pro]![0]!;
const QWEN_KEY = DISPLAY_MODEL_TO_DB[Model.Qwen3_5]![0]!;
const SEQUENCE = scenarioToIslOsl(Scenario.EightK_OneK)!;
// fp4 runs on three chips, fp8 only on H200, so a precision pick resets the hardware.
const RUNS = [
  ['b200', 'fp4'],
  ['b300', 'fp4'],
  ['h200', 'fp4'],
  ['h200', 'fp8'],
] as const;

const ENGINES = ['sglang', 'vllm'];

const AVAILABILITY = compactAvailability([
  ...[...RUNS, ['b300', 'fp4', 'trt'] as const].map(
    ([hardware, precision, framework = 'vllm']): AvailabilityRow => ({
      model: MODEL_KEY,
      precision,
      hardware,
      framework,
      spec_method: 'none',
      disagg: false,
      date: DATE,
      ...SEQUENCE,
      benchmark_type: 'fixed',
    }),
  ),
  ...RUNS.map(([hardware, precision]): AvailabilityRow => ({
    model: QWEN_KEY,
    precision,
    hardware,
    framework: 'vllm',
    spec_method: 'none',
    disagg: false,
    date: DATE,
    ...SEQUENCE,
    benchmark_type: 'fixed',
  })),
  ...ENGINES.map((framework): AvailabilityRow => ({
    model: MODEL_KEY,
    precision: 'fp4',
    hardware: 'b300',
    framework,
    spec_method: 'none',
    disagg: false,
    date: DATE,
    isl: null,
    osl: null,
    benchmark_type: 'agentic_traces',
  })),
]);

const ALL_ROWS = RUNS.flatMap(([hardware, precision], index) =>
  [16, 64].map(
    (conc) =>
      ({
        id: index * 100 + conc,
        hardware,
        framework: 'vllm',
        model: MODEL_KEY,
        precision,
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
        ...SEQUENCE,
        conc,
        image: 'example.invalid/inference:fixture',
        metrics: {
          tput_per_gpu: 900 / Math.sqrt(conc),
          input_tput_per_gpu: 50,
          median_intvty: 400 / conc,
          median_e2el: conc / 10,
          p90_ttft: 0.5,
        },
        date: DATE,
        run_url: null,
      }) as BenchmarkRow,
  ),
);
let rows = ALL_ROWS;

// The same chip under a second engine, slower at every point.
const SECOND_SETUP_ROWS = ALL_ROWS.filter((row) => row.hardware === 'b300').map((row) => ({
  ...row,
  id: row.id + 5000,
  framework: 'trt',
  metrics: { ...row.metrics, tput_per_gpu: row.metrics.tput_per_gpu! / 2 },
}));

// At equal throughput SGLang ends its requests sooner and vLLM spends less time per output token.
const AGENTIC_ROWS = ENGINES.flatMap((framework, index) =>
  [16, 64].map(
    (conc) =>
      ({
        ...ALL_ROWS[0],
        id: 1000 + index * 100 + conc,
        hardware: 'b300',
        framework,
        benchmark_type: 'agentic_traces',
        isl: null,
        osl: null,
        conc,
        metrics: {
          tput_per_gpu: 100 * conc,
          p90_itl: conc / 1000,
          p90_e2el: conc * (index + 1),
          p90_e2e_norm_intvty: (400 * (index + 1)) / conc,
        },
      }) as BenchmarkRow,
  ),
);

let rowsDelay = 0;
const fetchMock = vi.fn((input: string) => {
  const path = new URL(input, 'http://localhost').pathname;
  if (path === '/api/v1/availability/compact') return Promise.resolve(Response.json(AVAILABILITY));
  if (path === '/api/v1/benchmarks') {
    const response = Response.json(rows);
    if (rowsDelay === 0) return Promise.resolve(response);
    return new Promise((resolve) => {
      setTimeout(() => resolve(response), rowsDelay);
    });
  }
  if (path === '/api/v1/workflow-info') {
    return Promise.resolve(
      Response.json({ runs: [], changelogs: [], configs: [], runConfigs: [] }),
    );
  }
  return Promise.resolve(Response.json([]));
});

const capture = vi.fn();
const settled = () =>
  capture.mock.calls
    .filter(([name]) => name === 'inference_gpu_selection_settled')
    .map(([, props]) => props);

let actions: InferenceActionsContextType | null = null;
let activeHwTypes = new Set<string>();
let bestPerSku = false;

function Probe() {
  actions = useInferenceActions();
  ({ activeHwTypes, bestPerSku } = useInferenceFilters());
  return null;
}

let root: Root;
let container: HTMLDivElement;
let client: QueryClient;

async function settle(until: () => boolean) {
  for (let pass = 0; pass < 100 && !until(); pass++) await act(() => advanceTimersByTimeAsync(1));
}

async function mount(
  scenario = Scenario.EightK_OneK,
  model = Model.DeepSeek_V4_Pro,
  autoSelectAllGpus = false,
) {
  act(() =>
    root.render(
      <QueryClientProvider client={client}>
        <EphemeralUrlStateContext.Provider value>
          <GlobalFilterProvider
            initialModel={model}
            initialScenario={scenario}
            initialPrecisions={[Precision.FP4]}
          >
            <InferenceProvider activeTab="inference" autoSelectAllGpus={autoSelectAllGpus}>
              <Probe />
            </InferenceProvider>
          </GlobalFilterProvider>
        </EphemeralUrlStateContext.Provider>
      </QueryClientProvider>,
    ),
  );
  await settle(() => activeHwTypes.size > 0);
  expect(activeHwTypes.size).toBeGreaterThan(0);
}

beforeEach(() => {
  useFakeTimers({ toFake: ['setTimeout', 'clearTimeout', 'setInterval', 'clearInterval'] });
  stubGlobal('fetch', fetchMock);
  rows = ALL_ROWS;
  rowsDelay = 0;
  capture.mockClear();
  registerAnalyticsClient({ capture });
  client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  container = document.createElement('div');
  document.body.append(container);
  root = createRoot(container);
  // Values missing from the address come from the test before.
  window.history.replaceState(null, '', '/infx/inference?i_gpus=&i_active=&i_best=');
  refreshUrlParams();
});

afterEach(() => {
  act(() => root.unmount());
  container.remove();
  client.clear();
  unstubAllGlobals();
  useRealTimers();
});

describe('best per SKU', () => {
  it.each([
    ['e2e', 'b300_sglang'],
    ['e2e-normalized-interactivity', 'b300_vllm'],
  ])('picks the engine that leads on the %s axis', async (mode, best) => {
    window.history.replaceState(null, '', `/infx/inference?i_metric=y_tpPerGpu&i_xmode=${mode}`);
    refreshUrlParams();
    rows = AGENTIC_ROWS;
    await mount(Scenario.AgenticTraces);
    expect([...activeHwTypes]).toEqual([best]);
  });

  it('shows both setups of one chip once the reader picks them, and the best again after', async () => {
    rows = [...ALL_ROWS, ...SECOND_SETUP_ROWS];
    await mount();
    const automatic = ['b200_vllm', 'b300_vllm', 'h200_vllm'];
    expect([...activeHwTypes].toSorted()).toEqual(automatic);

    act(() => void actions!.setSelectedGPUs(['b300_vllm']));
    await settle(() => activeHwTypes.size === 1);
    act(() => void actions!.setSelectedGPUs(['b300_vllm', 'b300_trt']));
    await settle(() => activeHwTypes.size === 2);
    expect([...activeHwTypes].toSorted()).toEqual(['b300_trt', 'b300_vllm']);
    expect(bestPerSku).toBe(false);

    act(() => void actions!.setSelectedGPUs([]));
    await settle(() => activeHwTypes.size === 3);
    expect([...activeHwTypes].toSorted()).toEqual(automatic);
  });

  it.each([
    ['i_active=&i_best=', ['b300_trt', 'b300_vllm']],
    ['i_active=&i_best=1', ['b300_vllm']],
    ['i_active=b300_trt&i_best=', ['b300_trt']],
  ])('opens a link to two setups of one chip with %s', async (options, shown) => {
    window.history.replaceState(null, '', `/infx/inference?i_gpus=b300_vllm,b300_trt&${options}`);
    refreshUrlParams();
    rows = [...ALL_ROWS, ...SECOND_SETUP_ROWS];
    await mount();
    await settle(() => activeHwTypes.size === shown.length);
    expect([...activeHwTypes].toSorted()).toEqual(shown);
  });

  it('opens a model page on the best line per chip, on the first visit and the next', async () => {
    rows = [...ALL_ROWS, ...SECOND_SETUP_ROWS];
    // The page picks its chips from the availability, which lands before the rows.
    rowsDelay = 20;
    const automatic = ['b200_vllm', 'b300_vllm', 'h200_vllm'];
    await mount(Scenario.EightK_OneK, Model.DeepSeek_V4_Pro, true);
    await act(() => advanceTimersByTimeAsync(50));
    expect([...activeHwTypes].toSorted()).toEqual(automatic);

    act(() => root.render(null));
    await mount(Scenario.EightK_OneK, Model.DeepSeek_V4_Pro, true);
    await act(() => advanceTimersByTimeAsync(50));
    expect([...activeHwTypes].toSorted()).toEqual(automatic);
  });

  it('shows both setups of one chip on a model page whose link names them', async () => {
    window.history.replaceState(null, '', '/infx/inference?i_gpus=b300_vllm,b300_trt&i_best=');
    refreshUrlParams();
    rows = [...ALL_ROWS, ...SECOND_SETUP_ROWS];
    await mount(Scenario.EightK_OneK, Model.DeepSeek_V4_Pro, true);
    await settle(() => activeHwTypes.size === 2);
    expect([...activeHwTypes].toSorted()).toEqual(['b300_trt', 'b300_vllm']);
  });

  // Qwen3.5 starts without H200.
  it('shows a picked chip the model starts without', async () => {
    rows = ALL_ROWS.map((row) => ({ ...row, model: QWEN_KEY }));
    await mount(Scenario.EightK_OneK, Model.Qwen3_5);
    expect([...activeHwTypes].toSorted()).toEqual(['b200_vllm', 'b300_vllm']);
    act(() => void actions!.setSelectedGPUs(['h200_vllm']));
    await settle(() => activeHwTypes.has('h200_vllm'));
    expect([...activeHwTypes]).toEqual(['h200_vllm']);

    act(() => void actions!.setSelectedGPUs([]));
    await settle(() => !activeHwTypes.has('h200_vllm'));
    expect([...activeHwTypes].toSorted()).toEqual(['b200_vllm', 'b300_vllm']);
  });

  it('opens a link to a chip the model starts without', async () => {
    window.history.replaceState(null, '', '/infx/inference?i_gpus=h200_vllm&i_active=&i_best=');
    refreshUrlParams();
    rows = ALL_ROWS.map((row) => ({ ...row, model: QWEN_KEY }));
    await mount(Scenario.EightK_OneK, Model.Qwen3_5);
    expect([...activeHwTypes]).toEqual(['h200_vllm']);
  });

  it('brings a legend selection back after the reader clears the picks', async () => {
    rows = [...ALL_ROWS, ...SECOND_SETUP_ROWS];
    await mount();
    act(() => actions!.removeHwType('b200_vllm'));
    act(() => void actions!.setSelectedGPUs(['b200_vllm']));
    await settle(() => activeHwTypes.has('b200_vllm'));
    expect([...activeHwTypes]).toEqual(['b200_vllm']);
    act(() => void actions!.setSelectedGPUs(['b200_vllm', 'b300_trt']));
    await settle(() => activeHwTypes.size === 2);
    expect([...activeHwTypes].toSorted()).toEqual(['b200_vllm', 'b300_trt']);

    act(() => void actions!.setSelectedGPUs([]));
    await settle(() => activeHwTypes.size === 4);
    expect([...activeHwTypes].toSorted()).toEqual([
      'b200_vllm',
      'b300_trt',
      'b300_vllm',
      'h200_vllm',
    ]);
  });
});

describe('inference_gpu_selection_settled', () => {
  it('is not sent for the default selection made when the data loads', async () => {
    await mount();
    await act(() => advanceTimersByTimeAsync(5000));
    expect(settled()).toEqual([]);
  });

  it('is not sent when best-per-SKU reselects as the rows arrive in parts', async () => {
    rows = ALL_ROWS.filter((row) => row.hardware !== 'h200');
    await mount();
    expect(bestPerSku).toBe(true);
    expect([...activeHwTypes].toSorted()).toEqual(['b200_vllm', 'b300_vllm']);
    rows = ALL_ROWS;
    await act(() => client.invalidateQueries());
    await settle(() => activeHwTypes.size === 3);
    expect(activeHwTypes.size).toBe(3);
    await act(() => advanceTimersByTimeAsync(5000));
    expect(settled()).toEqual([]);
  });

  it('is not sent when a precision pick resets the hardware', async () => {
    await mount();
    await act(() => advanceTimersByTimeAsync(5000));
    act(() => actions!.setSelectedPrecisions([Precision.FP8]));
    await settle(() => activeHwTypes.size === 1);
    expect([...activeHwTypes]).toEqual(['h200_vllm']);
    await act(() => advanceTimersByTimeAsync(5000));
    expect(settled()).toEqual([]);
  });

  it('is sent once for a GPU the reader toggles', async () => {
    await mount();
    act(() => actions!.toggleHwType([...activeHwTypes][0]!));
    const expected = [...activeHwTypes].toSorted();
    await act(() => advanceTimersByTimeAsync(5000));
    expect(settled().map((props) => props.gpus)).toEqual([expected]);
  });

  it('is sent once when turning best-per-SKU off keeps the same chips', async () => {
    await mount();
    const before = [...activeHwTypes].toSorted();
    act(() => actions!.setBestPerSku(false));
    expect([...activeHwTypes].toSorted()).toEqual(before);
    await act(() => advanceTimersByTimeAsync(5000));
    expect(settled().map((props) => props.gpus)).toEqual([before]);
  });

  it('is sent once with the preset for a preset pick that keeps the same chips', async () => {
    window.history.replaceState(null, '', '/infx/inference?preset=dsv4-launch-nvidia');
    refreshUrlParams();
    await mount();
    await act(() => advanceTimersByTimeAsync(5000));
    expect(settled().map((props) => [props.gpus, props.preset_id])).toEqual([
      [['b200_vllm', 'b300_vllm', 'h200_vllm'], 'dsv4-launch-nvidia'],
    ]);
  });
});
