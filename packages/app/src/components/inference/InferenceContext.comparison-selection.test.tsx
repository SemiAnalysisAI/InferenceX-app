// @test-environment jsdom
import { DISPLAY_MODEL_TO_DB, scenarioToIslOsl } from '@semianalysisai/inferencex-constants';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import * as NextNavigation from 'next/navigation';
import { setTimeout as sleep } from 'node:timers/promises';
import { act, startTransition } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it, vi, mock } from 'bun:test';
import { stubGlobal, unstubAllGlobals } from '@/test/helpers';

import {
  InferenceProvider,
  useInferenceActions,
  useInferenceData,
  useInferenceFilters,
} from '@/components/inference/InferenceContext';
import type { InferenceActionsContextType } from '@/components/inference/types';
import { EphemeralUrlStateContext } from '@/hooks/useUrlState';
import type { AvailabilityRow, BenchmarkRow } from '@/lib/api/api';
import { compactAvailability } from '@/lib/benchmarks/compact-availability';
import { Model, Precision, Scenario } from '@/lib/catalog/data-mappings';
import { loadSystemPowerModeler } from '@/lib/power/system-power-modeler';
import { refreshUrlParams } from '@/lib/routing/url-state';
import { GlobalFilterProvider } from '@/providers/GlobalFilterContext';
import * as UnofficialRunProvider from '@/providers/unofficial-run-provider';

let overlayRequested = false;
let pathname = '/infx/inference';
const actualNavigation = { ...NextNavigation };
const actualUnofficialRun = { ...UnofficialRunProvider };
mock.module('next/navigation', () => ({
  ...actualNavigation,
  usePathname: () => pathname,
}));
mock.module('@/providers/unofficial-run-provider', () => ({
  ...actualUnofficialRun,
  useUnofficialRun: () => ({
    availableModelsAndScenarios: [],
    isUnofficialRunRequested: overlayRequested,
    activeOverlayHwTypes: new Set<string>(),
    getOverlayData: () => null,
  }),
}));

await loadSystemPowerModeler();

// The main run date is OLD and the comparison date NEW. h200_trt first ran on NEW, so only the
// comparison query carries it.
const OLD = '2026-06-01';
const NEW = '2026-06-12';
const MODELS = [Model.Kimi_K3, Model.Kimi_K3_1_Pro, Model.DeepSeek_V4_Pro];
const CONFIGS = [
  { hardware: 'b200', framework: 'vllm', dates: [OLD, NEW] },
  { hardware: 'b300', framework: 'vllm', dates: [OLD, NEW] },
  { hardware: 'h200', framework: 'trt', dates: [NEW] },
];
const B300_SGLANG = { hardware: 'b300', framework: 'sglang', dates: [OLD, NEW] };
let extraConfigs: typeof CONFIGS = [];
// URL state remembers values across tests, so a link without hardware names an empty i_active.
const COMPARE = `i_gpus=b200_vllm,b300_vllm,h200_trt&i_dates=${NEW}`;
const dbModel = (model: Model) => DISPLAY_MODEL_TO_DB[model]![0]!;

const AVAILABILITY = compactAvailability(
  MODELS.flatMap((model) =>
    CONFIGS.flatMap(({ hardware, framework, dates }) =>
      dates.map((date): AvailabilityRow => ({
        model: dbModel(model),
        precision: Precision.FP4,
        hardware,
        framework,
        spec_method: 'none',
        disagg: false,
        date,
        ...scenarioToIslOsl(Scenario.EightK_OneK)!,
        benchmark_type: 'fixed',
      })),
    ),
  ),
);

let nextRowId = 1;
const rowsAt = (model: string, date: string): BenchmarkRow[] =>
  [...CONFIGS, ...extraConfigs]
    .filter((config) => config.dates.includes(date))
    .flatMap(({ hardware, framework }) =>
      [16, 64].map(
        (conc) =>
          ({
            id: nextRowId++,
            hardware,
            framework,
            model,
            precision: Precision.FP4,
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
            ...scenarioToIslOsl(Scenario.EightK_OneK)!,
            conc,
            image: 'example.invalid/inference:fixture',
            metrics: {
              tput_per_gpu: 900 / Math.sqrt(conc),
              input_tput_per_gpu: 50,
              median_intvty: 400 / conc,
              median_e2el: conc / 10,
              p90_ttft: 0.5,
            },
            date,
            run_url: null,
          }) as BenchmarkRow,
      ),
    );

// The comparison rows of `heldModel` wait until the test releases them.
let heldModel: Model | null = null;
let releaseComparison: () => void = () => {};
let comparisonGate = Promise.resolve();
const fetchMock = vi.fn((input: string) => {
  const url = new URL(input, 'http://localhost');
  if (url.pathname === '/api/v1/availability/compact') {
    return Promise.resolve(Response.json(AVAILABILITY));
  }
  if (url.pathname === '/api/v1/workflow-info') {
    return Promise.resolve(
      Response.json({ runs: [], changelogs: [], configs: [], runConfigs: [] }),
    );
  }
  if (url.pathname === '/api/v1/benchmarks') {
    const model = url.searchParams.get('model') as Model;
    // Without a date the API answers with the latest run, NEW.
    const date = (url.searchParams.get('date') ?? NEW) === NEW ? NEW : OLD;
    const rows = () => Response.json(rowsAt(dbModel(model), date));
    if (date === NEW && model === heldModel) return comparisonGate.then(rows);
    return Promise.resolve(rows());
  }
  return Promise.resolve(Response.json([]));
});

let actions: InferenceActionsContextType | null = null;
let activeHwTypes = new Set<string>();
let hwTypesWithData = new Set<string>();
let loading = true;
let selectedModel: Model | null = null;
function Probe() {
  actions = useInferenceActions();
  const filters = useInferenceFilters();
  const data = useInferenceData();
  activeHwTypes = filters.activeHwTypes;
  selectedModel = filters.selectedModel;
  hwTypesWithData = data.hwTypesWithData;
  loading = data.loading;
  return null;
}

async function settle(until: () => boolean): Promise<void> {
  for (let pass = 0; pass < 80 && !until(); pass++) await act(() => sleep(0));
  for (let pass = 0; pass < 5; pass++) await act(() => sleep(0));
}

const active = () => [...activeHwTypes].toSorted();
const comparisonLanded = () => !loading && hwTypesWithData.has('h200_trt');

let root: Root;
let container: HTMLDivElement;
let client: QueryClient;

beforeEach(() => {
  const gate = Promise.withResolvers<void>();
  comparisonGate = gate.promise;
  releaseComparison = gate.resolve;
  heldModel = Model.Kimi_K3;
  overlayRequested = false;
  stubGlobal('fetch', fetchMock);
  client = new QueryClient({ defaultOptions: { queries: { retry: false, staleTime: Infinity } } });
  container = document.createElement('div');
  document.body.append(container);
  root = createRoot(container);
});

afterEach(() => {
  act(() => root.unmount());
  container.remove();
  client.clear();
  unstubAllGlobals();
});

function mount(search: string, runDate = OLD, model = Model.Kimi_K3) {
  window.history.replaceState(null, '', `/infx/inference?${search}`);
  refreshUrlParams();
  act(() =>
    root.render(
      <QueryClientProvider client={client}>
        <EphemeralUrlStateContext.Provider value>
          <GlobalFilterProvider
            initialModel={model}
            initialScenario={Scenario.EightK_OneK}
            initialPrecisions={[Precision.FP4]}
            initialRunDate={runDate}
          >
            <InferenceProvider activeTab="inference">
              <Probe />
            </InferenceProvider>
          </GlobalFilterProvider>
        </EphemeralUrlStateContext.Provider>
      </QueryClientProvider>,
    ),
  );
}

/** Opens `search` on Kimi-K3 and waits for the base rows, with the comparison rows still out. */
async function open(search: string) {
  mount(search);
  await settle(() => activeHwTypes.size > 0);
  expect(loading).toBe(true);
  expect(hwTypesWithData.has('h200_trt')).toBe(false);
}

/** Opens a page on DeepSeek V4 Pro, with `chips` a comparison of them. */
async function visit(path: string, chips?: string[], quoted?: string[]) {
  act(() => root.render(null));
  pathname = path;
  window.history.pushState(null, '', path);
  act(() =>
    root.render(
      <QueryClientProvider client={client}>
        <GlobalFilterProvider
          initialModel={Model.DeepSeek_V4_Pro}
          initialScenario={Scenario.EightK_OneK}
          initialPrecisions={[Precision.FP4]}
        >
          <InferenceProvider
            activeTab={chips ? 'compare' : 'inference'}
            initialActiveHwTypes={chips}
            quotedHwTypes={quoted}
            initialBenchmarkModel={Model.DeepSeek_V4_Pro}
          >
            <Probe />
          </InferenceProvider>
        </GlobalFilterProvider>
      </QueryClientProvider>,
    ),
  );
  await settle(() => !loading && activeHwTypes.size > 0);
}

/** Opens a dashboard page from another one. The shell keeps the filter provider mounted. */
async function openChart(path: string) {
  pathname = path;
  window.history.pushState(null, '', path);
  act(() =>
    root.render(
      <QueryClientProvider client={client}>
        <GlobalFilterProvider
          initialScenario={Scenario.EightK_OneK}
          initialPrecisions={[Precision.FP4]}
        >
          <InferenceProvider key={path} activeTab="inference">
            <Probe />
          </InferenceProvider>
        </GlobalFilterProvider>
      </QueryClientProvider>,
    ),
  );
  await settle(() => !loading && activeHwTypes.size > 0);
}

it('opens the chart of another model on its own lines and the first as it was left', async () => {
  heldModel = null;
  await openChart('/infx/inference/kimi-k3');
  act(() => actions!.toggleHwType('b300_vllm'));
  expect(active()).toEqual(['b300_vllm']);

  await openChart('/infx/inference/deepseek-v4');
  expect(selectedModel).toBe(Model.DeepSeek_V4_Pro);
  expect(active()).toEqual(['b200_vllm', 'b300_vllm', 'h200_trt']);

  await openChart('/infx/inference/kimi-k3');
  expect(selectedModel).toBe(Model.Kimi_K3);
  expect(active()).toEqual(['b300_vllm']);

  // The default graph of Kimi K3.1 Pro lacks the picked line.
  await openChart('/infx/inference/kimi-k31-pro');
  expect(active()).toEqual(['h200_trt']);
  await openChart('/infx/inference/kimi-k3');
  expect(active()).toEqual(['b300_vllm']);
  pathname = '/infx/inference';
});

describe('a page about its own model and chips', () => {
  const COMPARISON = '/compare/deepseek-v4-b200-vs-b300';

  beforeEach(() => {
    heldModel = null;
  });

  afterEach(() => {
    pathname = '/infx/inference';
    extraConfigs = [];
  });

  it('opens on them after another model and one of its lines were picked on the dashboard', async () => {
    await visit('/infx/inference/deepseek-v4');
    act(() => actions!.setSelectedModel(Model.Kimi_K3));
    await settle(() => !loading && selectedModel === Model.Kimi_K3);
    act(() => actions!.toggleHwType('h200_trt'));
    expect(active()).toEqual(['h200_trt']);

    await visit(COMPARISON, ['b200', 'b300']);
    expect(selectedModel).toBe(Model.DeepSeek_V4_Pro);
    expect(active()).toEqual(['b200_vllm', 'b300_vllm']);
  });

  // Reopening the page that was open last keeps its selection, so these two use other pages.
  it('opens a chip that ran on both engines on the one the page quotes', async () => {
    extraConfigs = [B300_SGLANG];
    await visit(`${COMPARISON}/8k-1k`, ['b200', 'b300'], ['b200_vllm', 'b300_sglang']);
    expect(active()).toEqual(['b200_vllm', 'b300_sglang']);

    act(() => actions!.toggleHwType('b300_vllm'));
    expect(active()).toEqual(['b200_vllm', 'b300_vllm']);
    act(() => actions!.selectAllHwTypes());
    expect(active()).toEqual(['b200_vllm', 'b300_sglang', 'h200_trt']);
  });

  it('forgets the quoted engine on another model and opens on it again after coming back', async () => {
    extraConfigs = [B300_SGLANG];
    await visit(
      '/compare-per-dollar/deepseek-v4-b200-vs-b300',
      ['b200', 'b300'],
      ['b200_vllm', 'b300_sglang'],
    );

    act(() => actions!.setSelectedModel(Model.Kimi_K3));
    await settle(() => !loading && selectedModel === Model.Kimi_K3);
    expect(active()).toEqual(['b200_vllm', 'b300_vllm', 'h200_trt']);

    act(() => actions!.setSelectedModel(Model.DeepSeek_V4_Pro));
    await settle(() => !loading && selectedModel === Model.DeepSeek_V4_Pro);
    expect(active()).toEqual(['b200_vllm', 'b300_sglang', 'h200_trt']);
  });

  it('keeps the line the reader picked there when the language changes', async () => {
    await visit(COMPARISON, ['b200', 'b300']);
    act(() => actions!.toggleHwType('b300_vllm'));
    expect(active()).toEqual(['b300_vllm']);

    await visit(`/zh${COMPARISON}`, ['b200', 'b300']);
    expect(active()).toEqual(['b300_vllm']);
  });
});

describe('GPU-over-dates comparison whose rows land after the base rows', () => {
  it('shows every hardware key a shared link names once the comparison rows land', async () => {
    await open(`${COMPARE}&i_active=b200_vllm,h200_trt`);
    expect(active()).toEqual(['b200_vllm']);

    releaseComparison();
    await settle(comparisonLanded);
    expect(active()).toEqual(['b200_vllm', 'h200_trt']);
  });

  it('honours the shared link in the preview scope an unofficial run request opens', async () => {
    overlayRequested = true;
    await open(`${COMPARE}&i_active=b200_vllm,h200_trt`);

    releaseComparison();
    await settle(comparisonLanded);
    expect(active()).toEqual(['b200_vllm', 'h200_trt']);
  });

  it('shows every selected GPU by default once the comparison rows land', async () => {
    await open(`${COMPARE}&i_best=0&i_active=`);
    expect(active()).toEqual(['b200_vllm', 'b300_vllm']);

    releaseComparison();
    await settle(comparisonLanded);
    expect(active()).toEqual(['b200_vllm', 'b300_vllm', 'h200_trt']);
  });

  it('keeps a legend pick made while the comparison rows load', async () => {
    await open(`${COMPARE}&i_best=0&i_active=`);
    act(() => actions!.toggleHwType('b300_vllm'));
    expect(active()).toEqual(['b300_vllm']);

    releaseComparison();
    await settle(comparisonLanded);
    expect(active()).toEqual(['b300_vllm']);
  });

  it('does not bring back a GPU hidden on the previous model after a new legend pick', async () => {
    heldModel = Model.DeepSeek_V4_Pro;
    mount(`${COMPARE}&i_best=0&i_active=`);
    await settle(() => comparisonLanded() && activeHwTypes.size === 3);
    // On Kimi-K3 the reader shows b200_vllm and h200_trt.
    act(() => actions!.toggleHwType('b200_vllm'));
    act(() => actions!.toggleHwType('h200_trt'));
    expect(active()).toEqual(['b200_vllm', 'h200_trt']);

    act(() => startTransition(() => actions!.setSelectedModel(Model.DeepSeek_V4_Pro)));
    await settle(
      () => selectedModel === Model.DeepSeek_V4_Pro && hwTypesWithData.size === 2 && loading,
    );
    // The reader isolates b200_vllm while DeepSeek's comparison rows are still out.
    act(() => actions!.toggleHwType('b200_vllm'));
    expect(active()).toEqual(['b200_vllm']);

    releaseComparison();
    await settle(comparisonLanded);
    expect(active()).toEqual(['b200_vllm']);
  });
});

describe('legend picks across run dates', () => {
  it('brings back a picked GPU when the reader returns to a run date that has it', async () => {
    heldModel = null;
    mount('i_gpus=&i_dates=&i_active=&i_best=', NEW);
    await settle(() => !loading && activeHwTypes.size === 3);
    act(() => actions!.toggleHwType('b200_vllm'));
    act(() => actions!.toggleHwType('h200_trt'));
    expect(active()).toEqual(['b200_vllm', 'h200_trt']);

    act(() => actions!.setSelectedRunDate(OLD));
    await settle(() => !loading && hwTypesWithData.size === 2);
    expect(active()).toEqual(['b200_vllm']);

    act(() => actions!.setSelectedRunDate(NEW));
    await settle(() => !loading && hwTypesWithData.size === 3);
    expect(active()).toEqual(['b200_vllm', 'h200_trt']);
  });
});

it('shows every chip a link names for another engine when the rows are already loaded', async () => {
  heldModel = null;
  mount('i_gpus=&i_dates=&i_active=&i_best=', NEW, Model.Kimi_K3_1_Pro);
  await settle(() => !loading && activeHwTypes.size > 0);
  act(() => root.unmount());
  root = createRoot(container);
  activeHwTypes = new Set();
  // The default SGLang graph has only h200_trt of these.
  mount('g_engine=vllm&i_active=b200_vllm,h200_trt', NEW, Model.Kimi_K3_1_Pro);
  await settle(() => !loading && activeHwTypes.size > 0);

  expect(active()).toEqual(['b200_vllm', 'h200_trt']);
});
