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
import { VR_DEFAULT_RUN } from '@/components/inference/default-run-preference';
import { EngineComparisonConflictNotice } from '@/components/inference/ui/engine-comparison-conflict-notice';
import type { InferenceActionsContextType } from '@/components/inference/types';
import { EphemeralUrlStateContext } from '@/hooks/useUrlState';
import type { AvailabilityRow, BenchmarkRow } from '@/lib/api/api';
import { compactAvailability } from '@/lib/benchmarks/compact-availability';
import { Model, Scenario } from '@/lib/catalog/data-mappings';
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

// On AgentX, DeepSeek V4 Pro prefers the VR200 line of the default run, which loads after the
// base rows. B200 runs both vLLM and SGLang there, which cannot share a graph.
const DB = DISPLAY_MODEL_TO_DB[Model.DeepSeek_V4_Pro]![0]!;
const VR_DATE = VR_DEFAULT_RUN.date;
const FIXED = scenarioToIslOsl(Scenario.EightK_OneK)!;
interface Line {
  hardware: string;
  framework: string;
  agentic: boolean;
  disagg?: boolean;
}
const LINES: Line[] = [
  { hardware: 'b200', framework: 'vllm', agentic: false },
  { hardware: 'h200', framework: 'vllm', agentic: false },
  { hardware: 'b200', framework: 'vllm', agentic: true },
  { hardware: 'b200', framework: 'sglang', agentic: true },
  { hardware: 'vr200', framework: 'trt', agentic: true, disagg: true },
];
const AVAILABILITY = compactAvailability(
  LINES.map(
    (l): AvailabilityRow =>
      ({
        model: DB,
        precision: 'fp4',
        hardware: l.hardware,
        framework: l.framework,
        spec_method: 'none',
        disagg: l.disagg ?? false,
        date: VR_DATE,
        ...(l.agentic ? { isl: null, osl: null } : FIXED),
        benchmark_type: l.agentic ? 'agentic_traces' : 'fixed',
      }) as AvailabilityRow,
  ),
);
let nextRowId = 1;
const row = (l: Line) =>
  ({
    id: nextRowId++,
    hardware: l.hardware,
    framework: l.framework,
    model: DB,
    precision: 'fp4',
    spec_method: 'none',
    disagg: l.disagg ?? false,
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
    benchmark_type: l.agentic ? 'agentic_traces' : 'single_turn',
    offload_mode: 'off',
    ...(l.agentic ? { isl: null, osl: null } : FIXED),
    conc: 32,
    image: 'example.invalid/inference:fixture',
    metrics: {
      tput_per_gpu: 450,
      input_tput_per_gpu: 50,
      median_intvty: 12.5,
      median_e2el: 2.3,
      p90_ttft: 0.5,
      median_full_response_itl: 0.00775,
      p90_full_response_itl: 0.01509,
    },
    date: VR_DATE,
    run_url: null,
  }) as unknown as BenchmarkRow;

const gate = Promise.withResolvers<void>();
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
    // The preferred default-run rows wait until the test releases them.
    if (url.searchParams.get('date') === VR_DATE)
      return gate.promise.then(() => Response.json(LINES.filter((l) => l.disagg).map(row)));
    return Promise.resolve(Response.json(LINES.map(row)));
  }
  return Promise.resolve(Response.json([]));
});

let actions: InferenceActionsContextType | null = null;
let activeHwTypes = new Set<string>();
let hwTypesWithData = new Set<string>();
let loading = true;
let selectedScenario: string | null = null;
function Probe() {
  actions = useInferenceActions();
  const filters = useInferenceFilters();
  const data = useInferenceData();
  activeHwTypes = filters.activeHwTypes;
  selectedScenario = filters.selectedScenario;
  hwTypesWithData = data.hwTypesWithData;
  loading = data.loading;
  return null;
}
async function settle(until: () => boolean) {
  for (let pass = 0; pass < 80 && !until(); pass++) await act(() => sleep(0));
  for (let pass = 0; pass < 5; pass++) await act(() => sleep(0));
}
const notice = () => document.querySelector('[data-testid="engine-comparison-conflict-notice"]');
const switchButton = () => notice()!.querySelector<HTMLButtonElement>('button:not([aria-label])')!;

let root: Root;
let container: HTMLDivElement;
let client: QueryClient;
beforeEach(() => {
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

async function renderPage(initialScenario: Scenario) {
  window.history.replaceState(null, '', '/infx/inference');
  refreshUrlParams();
  act(() =>
    root.render(
      <QueryClientProvider client={client}>
        <EphemeralUrlStateContext.Provider value>
          <GlobalFilterProvider
            initialModel={Model.DeepSeek_V4_Pro}
            initialScenario={initialScenario}
            initialPrecisions={['fp4']}
          >
            <InferenceProvider activeTab="inference">
              <Probe />
              <EngineComparisonConflictNotice />
            </InferenceProvider>
          </GlobalFilterProvider>
        </EphemeralUrlStateContext.Provider>
      </QueryClientProvider>,
    ),
  );
  await settle(() => !loading && activeHwTypes.size > 0);
}

describe('engine conflict notice of a scope reset made while the default run loads', () => {
  it('stays closed once the reader dismisses it and the preferred rows land', async () => {
    await renderPage(Scenario.EightK_OneK);
    // A legend pick on 8k/1k, so the AgentX reset reports the engine family it drops.
    act(() => actions!.toggleHwType('b200_vllm'));
    act(() => startTransition(() => actions!.setSelectedScenario(Scenario.AgenticTraces)));
    await settle(() => selectedScenario === Scenario.AgenticTraces && hwTypesWithData.size > 0);
    expect(loading).toBe(true);
    expect(notice()?.textContent).toContain('removed SGLang');

    act(() => notice()!.querySelector<HTMLButtonElement>('button[aria-label="Dismiss"]')!.click());
    expect(notice()).toBeNull();

    gate.resolve();
    await settle(() => !loading);
    expect([...activeHwTypes].toSorted()).toEqual(['b200_vllm', 'vr200_trt']);
    expect(notice()).toBeNull();
  });
});

describe('a legend click on the other engine of a chip', () => {
  beforeEach(async () => {
    gate.resolve();
    await renderPage(Scenario.AgenticTraces);
    expect([...activeHwTypes].toSorted()).toEqual(['b200_sglang', 'vr200_trt']);
    act(() => actions!.toggleHwType('b200_vllm'));
  });

  it('shows the clicked line in place of the other engine and can switch back', () => {
    expect([...activeHwTypes].toSorted()).toEqual(['b200_vllm', 'vr200_trt']);
    expect(notice()?.textContent).toContain('Showing vLLM instead of SGLang on B200');

    expect(switchButton().textContent).toBe('Switch back to SGLang');
    act(() => switchButton().click());
    expect([...activeHwTypes].toSorted()).toEqual(['b200_sglang', 'vr200_trt']);
    expect(notice()).toBeNull();
  });

  it('closes the notice once the reader changes the selection again', () => {
    act(() => actions!.removeHwType('vr200_trt'));
    expect([...activeHwTypes]).toEqual(['b200_vllm']);
    expect(notice()).toBeNull();
  });
});
