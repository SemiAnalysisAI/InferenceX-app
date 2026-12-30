// @test-environment jsdom
import { DISPLAY_MODEL_TO_DB, scenarioToIslOsl } from '@semianalysisai/inferencex-constants';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import * as NextNavigation from 'next/navigation';
import { setTimeout as sleep } from 'node:timers/promises';
import { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it, vi, mock } from 'bun:test';
import { stubGlobal, unstubAllGlobals } from '@/test/helpers';

import {
  InferenceProvider,
  useInferenceActions,
  useInferenceFilters,
} from '@/components/inference/InferenceContext';
import { EngineComparisonConflictNotice } from '@/components/inference/ui/engine-comparison-conflict-notice';
import type { InferenceActionsContextType } from '@/components/inference/types';
import { EphemeralUrlStateContext } from '@/hooks/useUrlState';
import type { AvailabilityRow, BenchmarkRow } from '@/lib/api/api';
import { compactAvailability } from '@/lib/benchmarks/compact-availability';
import { Model, Precision, Scenario } from '@/lib/catalog/data-mappings';
import { loadSystemPowerModeler } from '@/lib/power/system-power-modeler';
import { refreshUrlParams } from '@/lib/routing/url-state';
import {
  GlobalFilterProvider,
  useGlobalFilterActions,
  useGlobalFilterSelection,
} from '@/providers/GlobalFilterContext';
import * as UnofficialRunProvider from '@/providers/unofficial-run-provider';

const actualNavigation = { ...NextNavigation };
const actualUnofficialRun = { ...UnofficialRunProvider };
let pathname = '/infx/inference';
mock.module('next/navigation', () => ({
  ...actualNavigation,
  usePathname: () => pathname,
}));
mock.module('@/providers/unofficial-run-provider', () => ({
  ...actualUnofficialRun,
  useUnofficialRun: () => ({
    availableModelsAndScenarios: [],
    activeOverlayHwTypes: new Set<string>(),
    getOverlayData: () => null,
  }),
}));

await loadSystemPowerModeler();

// DeepSeek-V4-Pro runs vLLM and SGLang on B300 for 1k/1k, which shares a graph across engines,
// and for 8k/1k, which keeps one engine family per SKU. Kimi K3.1 Pro has a graph per engine.
const AVAILABILITY = compactAvailability(
  [Model.DeepSeek_V4_Pro, Model.Kimi_K3_1_Pro].flatMap((model) =>
    [Scenario.OneK_OneK, Scenario.EightK_OneK].flatMap((scenario) =>
      ['vllm', 'sglang'].map((framework): AvailabilityRow => ({
        model: DISPLAY_MODEL_TO_DB[model]![0]!,
        precision: 'fp4',
        hardware: 'b300',
        framework,
        spec_method: 'none',
        disagg: false,
        date: '2026-06-12',
        ...scenarioToIslOsl(scenario)!,
        benchmark_type: 'fixed',
      })),
    ),
  ),
);

const line = (hardware: string, framework: string, throughput: number) =>
  [16, 64].map(
    (conc) =>
      ({
        id: conc,
        hardware,
        framework,
        model: DISPLAY_MODEL_TO_DB[Model.DeepSeek_V4_Pro]![0]!,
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
          tput_per_gpu: throughput / Math.sqrt(conc),
          input_tput_per_gpu: 50,
          median_intvty: 400 / conc,
          median_e2el: conc / 10,
          p90_ttft: 0.5,
        },
        date: '2026-06-12',
        run_url: null,
      }) as BenchmarkRow,
  );
// The chart opens B300 with SGLang, its better line, although vLLM is the usual choice.
const LINES = [
  ...line('b300', 'sglang', 1800),
  ...line('b300', 'vllm', 900),
  ...line('h200', 'vllm', 600),
  ...line('mi355x', 'sglang', 700),
];
const B300_ON_SGLANG = ['b300_sglang', 'h200_vllm', 'mi355x_sglang'];
const B300_ON_VLLM = ['b300_vllm', 'h200_vllm', 'mi355x_sglang'];
let rows: BenchmarkRow[] = [];

const fetchMock = vi.fn((input: string) => {
  const path = new URL(input, 'http://localhost').pathname;
  if (path === '/api/v1/benchmarks') return Promise.resolve(Response.json(rows));
  if (path === '/api/v1/availability/compact') return Promise.resolve(Response.json(AVAILABILITY));
  if (path === '/api/v1/workflow-info') {
    return Promise.resolve(
      Response.json({ runs: [], changelogs: [], configs: [], runConfigs: [] }),
    );
  }
  return Promise.resolve(Response.json([]));
});

let actions: InferenceActionsContextType | null = null;
let setScenario: ((scenario: Scenario) => void) | null = null;
let scenario: Scenario | null = null;
let selectedGPUs: string[] = [];
let shown: string[] = [];

function Probe() {
  actions = useInferenceActions();
  const filters = useInferenceFilters();
  selectedGPUs = filters.selectedGPUs;
  shown = [...filters.activeHwTypes].toSorted();
  setScenario = useGlobalFilterActions().setSelectedScenario;
  scenario = useGlobalFilterSelection().effectiveScenario;
  return <EngineComparisonConflictNotice />;
}

let root: Root;
let container: HTMLDivElement;
let client: QueryClient;

async function settle(until: () => boolean): Promise<void> {
  for (let pass = 0; pass < 50 && !until(); pass++) await act(() => sleep(0));
}

const notice = () => document.querySelector('[data-testid="engine-comparison-conflict-notice"]');
const switchButton = () => notice()!.querySelector<HTMLButtonElement>('button:not([aria-label])')!;

async function renderPage(
  initialScenario: Scenario,
  tab: 'inference' | 'historical' = 'inference',
  ephemeral = true,
) {
  act(() =>
    root.render(
      <QueryClientProvider client={client}>
        <EphemeralUrlStateContext.Provider value={ephemeral}>
          <GlobalFilterProvider
            initialModel={Model.DeepSeek_V4_Pro}
            initialScenario={initialScenario}
            initialPrecisions={[Precision.FP4]}
          >
            <InferenceProvider key={pathname} activeTab={tab}>
              <Probe />
            </InferenceProvider>
          </GlobalFilterProvider>
        </EphemeralUrlStateContext.Provider>
      </QueryClientProvider>,
    ),
  );
  await settle(() => scenario === initialScenario && fetchMock.mock.calls.length > 0);
}

async function openChart(tab?: 'historical') {
  rows = LINES;
  await renderPage(Scenario.EightK_OneK, tab);
  await settle(() => shown.length > 0);
  await settle(() => false);
}

/** Opens a dashboard page from another one. The shell keeps the filter provider mounted. */
async function openPage(path: string, tab: 'inference' | 'historical') {
  pathname = path;
  window.history.pushState(null, '', path);
  await renderPage(Scenario.EightK_OneK, tab, false);
  await settle(() => shown.length > 0);
  await settle(() => false);
}

async function openKimiLink(chips: string) {
  const search = `?g_model=${Model.Kimi_K3_1_Pro}&i_gpus=${chips}`;
  window.history.replaceState(null, '', `/infx/inference${search}`);
  refreshUrlParams();
  await renderPage(Scenario.EightK_OneK);
  await settle(() => false);
}

beforeEach(() => {
  rows = [];
  stubGlobal('fetch', fetchMock);
  client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  container = document.createElement('div');
  document.body.append(container);
  root = createRoot(container);
  // Values missing from the address come from the test before.
  window.history.replaceState(null, '', '/infx/inference?g_model=&i_gpus=');
  refreshUrlParams();
});

afterEach(() => {
  act(() => root.unmount());
  container.remove();
  client.clear();
  unstubAllGlobals();
});

describe('engine conflict notice for a reader GPU comparison', () => {
  it('explains the drop when a sequence switch splits GPUs the reader picked', async () => {
    await renderPage(Scenario.OneK_OneK);

    act(() => actions!.setSelectedGPUs(['b300_vllm', 'b300_sglang']));
    await settle(() => false);
    expect(notice()).toBeNull();

    act(() => setScenario!(Scenario.EightK_OneK));
    await settle(() => notice() !== null);
    expect(notice()?.textContent).toContain('SGLang');
  });

  it('replaces the other engine with a picked GPU and offers the way back', async () => {
    await renderPage(Scenario.EightK_OneK);
    await settle(() => false);
    act(() => actions!.setSelectedGPUs(['b300_vllm']));
    act(() => void actions!.setSelectedGPUs(['b300_vllm', 'b300_sglang']));
    expect(selectedGPUs).toEqual(['b300_sglang']);
    expect(notice()?.textContent).toContain('Showing SGLang instead of vLLM on B300');

    expect(switchButton().textContent).toBe('Switch back to vLLM');
    act(() => switchButton().click());
    expect(selectedGPUs).toEqual(['b300_vllm']);
    expect(notice()).toBeNull();
  });
});

describe('"Reset filter" on a chart where one chip has lines of two engines', () => {
  it('brings back the lines a quick filter had hidden', async () => {
    await openChart();
    act(() => actions!.setQuickFilterVendors(['AMD']));
    await settle(() => shown.length === 1);
    expect(shown).toEqual(['mi355x_sglang']);

    act(() => {
      actions!.selectAllHwTypes();
      actions!.setQuickFilterVendors([]);
    });
    await settle(() => false);
    expect(shown).toEqual(B300_ON_SGLANG);
  });

  it('brings back the lines a saved view leaves out', async () => {
    window.history.replaceState(null, '', '/infx/inference?preset=dsv4-launch-nvidia');
    await openChart();
    expect(shown).toEqual(['b300_vllm', 'h200_vllm']);

    act(() => actions!.selectAllHwTypes());
    expect(shown).toEqual(B300_ON_SGLANG);
  });

  it('goes back to the engine the page opened with', async () => {
    await openChart();
    expect(shown).toEqual(B300_ON_SGLANG);
    act(() => actions!.toggleHwType('b300_vllm'));
    expect(shown).toEqual(B300_ON_VLLM);

    act(() => actions!.selectAllHwTypes());
    expect(shown).toEqual(B300_ON_SGLANG);
  });

  it('goes back to vLLM on the trend page, which opens every chip with it', async () => {
    await openChart('historical');
    expect(shown).toEqual(B300_ON_VLLM);
    act(() => actions!.toggleHwType('b300_sglang'));
    expect(shown).toEqual(B300_ON_SGLANG);

    act(() => actions!.selectAllHwTypes());
    expect(shown).toEqual(B300_ON_VLLM);
  });

  it('explains the missing lines until the next pick', async () => {
    await openChart();
    act(() => actions!.selectAllHwTypes());
    expect(notice()?.textContent).toContain("Configs from different engines can't share a graph");

    act(() => actions!.toggleHwType('h200_vllm'));
    expect(shown).toEqual(['h200_vllm']);
    expect(notice()).toBeNull();
  });
});

it('opens the main chart on its own lines after the trend page', async () => {
  rows = LINES;
  await openPage('/infx/historical/deepseek-v4', 'historical');
  expect(shown).toEqual(B300_ON_VLLM);
  await openPage('/infx/inference/deepseek-v4', 'inference');
  expect(shown).toEqual(B300_ON_SGLANG);
  pathname = '/infx/inference';
});

describe('a link without an engine to a model with a graph per engine', () => {
  it('selects a chip of the other engine', async () => {
    await openKimiLink('b300_vllm');
    expect(selectedGPUs).toEqual(['b300_vllm']);
    expect(notice()).toBeNull();
  });

  it('keeps the engine of the open graph when it names both', async () => {
    await openKimiLink('b300_vllm,b300_sglang');
    expect(selectedGPUs).toEqual(['b300_sglang']);
    expect(notice()?.textContent).toContain('Kept SGLang and removed vLLM configs.');
  });
});
