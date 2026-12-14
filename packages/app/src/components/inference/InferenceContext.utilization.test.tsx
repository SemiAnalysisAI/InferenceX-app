// @test-environment jsdom
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import * as NextNavigation from 'next/navigation';
import { setTimeout as sleep } from 'node:timers/promises';
import { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, expect, it, mock, vi } from 'bun:test';

import fixture from '../../../cypress/fixtures/api/video-history.json';
import {
  InferenceProvider,
  useInferenceData,
  useInferenceDisplay,
  useInferenceFilters,
} from '@/components/inference/InferenceContext';
import type { InferenceData } from '@/components/inference/types';
import { PowerXSurfaceProvider } from '@/components/inference/ui/powerx-surface-provider';
import type { VideoHistoryPage } from '@/components/video-benchmark/history';
import type { ResultsEvidence } from '@/components/video-benchmark/results-evidence';
import { videoPoints } from '@/components/video-benchmark/points';
import { EphemeralUrlStateContext } from '@/hooks/useUrlState';
import type { BenchmarkRow } from '@/lib/api/api';
import { compactAvailability } from '@/lib/benchmarks/compact-availability';
import { Model, Scenario } from '@/lib/catalog/data-mappings';
import { loadSystemPowerModeler } from '@/lib/power/system-power-modeler';
import { loadVideoPowerX } from '@/lib/power/use-video-powerx-module';
import { videoPowerXAvailability } from '@/lib/power/video-powerx';
import { refreshUrlParams } from '@/lib/routing/url-state';
import { FEATURE_GATE_KEY } from '@/lib/runtime/use-feature-gate';
import { GlobalFilterProvider } from '@/providers/GlobalFilterContext';
import * as UnofficialRunProvider from '@/providers/unofficial-run-provider';
import { stubGlobal, unstubAllGlobals } from '@/test/helpers';

const KIMI_OFFERS = [
  { model: 'Kimi-K3.1-Pro', sequence: Scenario.AgenticTraces, precisions: ['fp4'] },
];
const unofficial = {
  offers: KIMI_OFFERS as unknown[],
  overlay: [] as Partial<InferenceData>[],
  activeOverlayHwTypes: new Set<string>(),
};
const actualNavigation = { ...NextNavigation };
const actualUnofficialRun = { ...UnofficialRunProvider };
mock.module('next/navigation', () => ({ ...actualNavigation, usePathname: () => '/pwx' }));
mock.module('@/providers/unofficial-run-provider', () => ({
  ...actualUnofficialRun,
  useUnofficialRun: () => ({
    isUnofficialRunRequested: unofficial.overlay.length > 0,
    availableModelsAndScenarios: unofficial.offers,
    getOverlayData: () => (unofficial.overlay.length > 0 ? { data: unofficial.overlay } : null),
    activeOverlayHwTypes: unofficial.activeOverlayHwTypes,
  }),
}));

const agenticAvailability = (hardware: string) => ({
  model: 'kimik3.1',
  precision: 'fp4',
  hardware,
  framework: 'sglang',
  spec_method: 'draft_model',
  disagg: false,
  date: '2026-06-12',
  isl: null,
  osl: null,
  benchmark_type: 'agentic_traces',
});
const AVAILABILITY = compactAvailability([
  agenticAvailability('b200'),
  agenticAvailability('h200'),
]);
const fetchMock = vi.fn((input: string) => {
  const path = new URL(input, 'http://localhost').pathname;
  if (path === '/api/v1/availability/compact') return Promise.resolve(Response.json(AVAILABILITY));
  if (path === '/api/v1/workflow-info')
    return Promise.resolve(
      Response.json({ runs: [], changelogs: [], configs: [], runConfigs: [] }),
    );
  return Promise.resolve(Response.json([]));
});

const POWER = {
  tput_per_gpu: 450,
  input_tput_per_gpu: 50,
  median_intvty: 12.5,
  median_e2el: 2.3,
  p90_ttft: 0.5,
  median_full_response_itl: 0.00775,
  p90_full_response_itl: 0.01509,
  power_valid: 1,
  power_metric_schema_version: 2,
  avg_power_w: 600,
  avg_total_gpu_power_w: 4800,
  joules_per_total_token: 0.5,
};
const IDLE = { idle_power_valid: 1, idle_avg_power_w: 150, idle_avg_total_gpu_power_w: 1200 };
const kimiRow = (id: number, hardware: string, metrics: Record<string, number>) =>
  ({
    id,
    hardware,
    framework: 'sglang',
    model: 'kimik3.1',
    precision: 'fp4',
    spec_method: 'draft_model',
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
    benchmark_type: 'agentic_traces',
    offload_mode: 'off',
    isl: null,
    osl: null,
    conc: 32,
    image: 'example.invalid/inference:fixture',
    metrics,
    date: '2026-11-20',
    run_url: null,
  }) as unknown as BenchmarkRow;
const KIMI_ROWS = [kimiRow(1, 'b200', POWER), kimiRow(2, 'h200', { ...POWER, ...IDLE })];

let display: ReturnType<typeof useInferenceDisplay> | null = null;
let data: ReturnType<typeof useInferenceData> | null = null;
let activeHwTypes = new Set<string>();
function Probe() {
  display = useInferenceDisplay();
  data = useInferenceData();
  activeHwTypes = useInferenceFilters().activeHwTypes;
  return null;
}

let root: Root;
let container: HTMLDivElement;
let client: QueryClient;
async function settle(until: () => boolean): Promise<void> {
  for (let pass = 0; pass < 50 && !until(); pass++) await act(() => sleep(0));
}
function render(model: Model, scenario: Scenario, precisions: string[], rows?: BenchmarkRow[]) {
  act(() =>
    root.render(
      <QueryClientProvider client={client}>
        <EphemeralUrlStateContext.Provider value>
          <GlobalFilterProvider
            initialModel={model}
            initialScenario={scenario}
            initialPrecisions={precisions}
          >
            <PowerXSurfaceProvider>
              <InferenceProvider
                activeTab="inference"
                initialBenchmarkModel={rows ? 'Kimi-K3.1-Pro' : undefined}
                initialBenchmarkRows={rows}
                initialYAxisMetric="y_measuredJPerTotalToken"
              >
                <Probe />
              </InferenceProvider>
            </PowerXSurfaceProvider>
          </GlobalFilterProvider>
        </EphemeralUrlStateContext.Provider>
      </QueryClientProvider>,
    ),
  );
}

beforeEach(() => {
  stubGlobal('fetch', fetchMock);
  client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  container = document.createElement('div');
  document.body.append(container);
  root = createRoot(container);
  unofficial.offers = KIMI_OFFERS;
  unofficial.overlay = [];
  unofficial.activeOverlayHwTypes = new Set();
});
afterEach(() => {
  act(() => root.unmount());
  container.remove();
  client.clear();
  unstubAllGlobals();
  localStorage.removeItem(FEATURE_GATE_KEY);
});

const VLLM_OVERLAY = [{ framework: 'vllm', hwKey: 'b300_vllm', spec_decoding: 'mtp' }];
it.each([
  { active: 'b200_sglang', overlay: [], idleWindow: false },
  { active: 'b200_sglang', overlay: VLLM_OVERLAY, idleWindow: false },
  { active: 'b200_sglang,h200_sglang', overlay: [], idleWindow: true },
])(
  'opens Utilization only when a drawn point has an idle window: $active, $overlay.length overlay rows',
  async ({ active, overlay, idleWindow }) => {
    await loadSystemPowerModeler();
    unofficial.overlay = overlay.map((row) => ({
      ...row,
      precision: 'fp4',
      avg_power_w: 600,
      idle_avg_power_w: 150,
      measuredJPerTotalToken: { y: 2, roof: false },
    }));
    unofficial.activeOverlayHwTypes = new Set(overlay.map((row) => row.hwKey));
    window.history.replaceState(
      null,
      '',
      `/pwx?g_model=Kimi-K3.1-Pro&g_engine=sglang&i_seq=agentic-traces&i_active=${active}&i_best=0`,
    );
    refreshUrlParams();
    render(Model.Kimi_K3_1_Pro, Scenario.AgenticTraces, ['fp4'], KIMI_ROWS);
    await settle(() => [...activeHwTypes].join(',') === active && !data?.loading);
    expect(display?.selectionHasIdleWindow).toBe(idleWindow);
  },
);

it('draws video at 100% when a link carries a lower utilization', async () => {
  await loadVideoPowerX();
  const sample = videoPoints([fixture as unknown as VideoHistoryPage]).find(
    (p) => p.hardwareKey === 'h200' && p.concurrency === 1 && p.scheduled === 20,
  )!;
  const point = {
    ...sample,
    id: 'h200:c1',
    runId: '100',
    participating: 4,
    allocated: 4,
    p50: 60,
    p90: 61,
    avgPowerW: 2000,
    energyKj: 400,
    enforcedLimitW: 2800,
    results: {
      ...(sample.results as ResultsEvidence),
      engine: 'sglang',
      precision: 'bf16',
      powerValid: true,
      powerSamples: 120,
      peakPowerW: 2400,
    },
  };
  // A locked visitor gets PowerX's default model for a video one.
  localStorage.setItem(FEATURE_GATE_KEY, '1');
  unofficial.offers = videoPowerXAvailability([point]);
  client.setQueryData(['video-history', 'first-read'], [point]);
  window.history.replaceState(
    null,
    '',
    `/pwx?i_putil=50&i_seq=video-clip&g_model=${encodeURIComponent(sample.model)}`,
  );
  refreshUrlParams();
  render(sample.model as Model, Scenario.VideoClip, ['bf16']);
  await settle(() => (data?.graphs[0]?.data.length ?? 0) > 0);
  expect([display?.utilization, data?.graphs[0]?.data.map((p) => p.y)]).toEqual([100, [400]]);
});
