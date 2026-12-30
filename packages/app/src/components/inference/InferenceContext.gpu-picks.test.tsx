// @test-environment jsdom
import { DISPLAY_MODEL_TO_DB, scenarioToIslOsl } from '@semianalysisai/inferencex-constants';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import * as NextNavigation from 'next/navigation';
import { setTimeout as sleep } from 'node:timers/promises';
import { act } from 'react';
import { createRoot, hydrateRoot, type Root } from 'react-dom/client';
import { renderToString } from 'react-dom/server';
import { afterEach, beforeEach, describe, expect, it, vi, mock } from 'bun:test';
import { stubGlobal, unstubAllGlobals } from '@/test/helpers';

import {
  InferenceProvider,
  useInferenceActions,
  useInferenceData,
  useInferenceDisplay,
  useInferenceFilters,
} from '@/components/inference/InferenceContext';
import { customCostsFromUrl, publishedCostsForTier } from '@/components/inference/published-costs';
import type {
  InferenceActionsContextType,
  InferenceDisplayContextType,
  InferenceFiltersContextType,
} from '@/components/inference/types';
import { EphemeralUrlStateContext } from '@/hooks/useUrlState';
import type { AvailabilityRow } from '@/lib/api/api';
import { compactAvailability } from '@/lib/benchmarks/compact-availability';
import { Model, Precision, Scenario } from '@/lib/catalog/data-mappings';
import { buildShareUrl, refreshUrlParams } from '@/lib/routing/url-state';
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

// 8k/1k asks before comparing vLLM with SGLang on one chip. On 1k/1k, DeepSeek V4 Pro keeps one
// engine per chip among MTP runs, with no consent to ask for.
const row = (scenario: Scenario, framework: string, specMethod: string): AvailabilityRow => ({
  model: DISPLAY_MODEL_TO_DB[Model.DeepSeek_V4_Pro]![0]!,
  precision: 'fp4',
  hardware: 'b300',
  framework,
  spec_method: specMethod,
  disagg: false,
  date: '2026-06-12',
  ...scenarioToIslOsl(scenario)!,
  benchmark_type: 'fixed',
});
const AVAILABILITY = compactAvailability([
  row(Scenario.EightK_OneK, 'vllm', 'none'),
  row(Scenario.EightK_OneK, 'sglang', 'none'),
  row(Scenario.OneK_OneK, 'vllm', 'mtp'),
  row(Scenario.OneK_OneK, 'trt', 'mtp'),
]);

const fetchMock = vi.fn((input: string) => {
  const path = new URL(input, 'http://localhost').pathname;
  if (path === '/api/v1/availability/compact') return Promise.resolve(Response.json(AVAILABILITY));
  if (path === '/api/v1/workflow-info') {
    return Promise.resolve(
      Response.json({ runs: [], changelogs: [], configs: [], runConfigs: [] }),
    );
  }
  return Promise.resolve(Response.json([]));
});

let actions: InferenceActionsContextType | null = null;
let display: InferenceDisplayContextType;
let selectedGPUs: string[] = [];
let userCosts: InferenceFiltersContextType['userCosts'] = null;
let availableGPUs: string[] = [];
let chipKeywords: (string | undefined)[] = [];

function Probe() {
  actions = useInferenceActions();
  display = useInferenceDisplay();
  ({ selectedGPUs, userCosts } = useInferenceFilters());
  const chips = useInferenceData().availableGPUs;
  availableGPUs = chips.map((gpu) => gpu.value);
  chipKeywords = chips.map((gpu) => gpu.keywords);
  return null;
}

let root: Root;
let container: HTMLDivElement;
let client: QueryClient;

async function settle(until: () => boolean): Promise<void> {
  for (let pass = 0; pass < 50 && !until(); pass++) await act(() => sleep(0));
}

const page = (scenario: Scenario, ephemeral: boolean) => (
  <QueryClientProvider client={client}>
    <EphemeralUrlStateContext.Provider value={ephemeral}>
      <GlobalFilterProvider
        initialModel={Model.DeepSeek_V4_Pro}
        initialScenario={scenario}
        initialPrecisions={[Precision.FP4]}
      >
        <InferenceProvider activeTab="inference">
          <Probe />
        </InferenceProvider>
      </GlobalFilterProvider>
    </EphemeralUrlStateContext.Provider>
  </QueryClientProvider>
);

async function mount(scenario: Scenario, ephemeral = true) {
  act(() => root.render(page(scenario, ephemeral)));
  await settle(() => availableGPUs.length === 2);
}

/** Opens the page the way a shared link does: the server's HTML first, then the browser's state. */
async function openLink(scenario: Scenario, search: string) {
  window.history.replaceState(null, '', `/infx/inference?${search}`);
  refreshUrlParams();
  act(() => root.unmount());
  container.innerHTML = renderToString(page(scenario, false));
  act(() => {
    root = hydrateRoot(container, page(scenario, false));
  });
  await settle(() => availableGPUs.length === 2);
}

function pick(gpus: string[]): boolean {
  let applied = false;
  act(() => {
    applied = actions!.setSelectedGPUs(gpus);
  });
  return applied;
}

beforeEach(() => {
  stubGlobal('fetch', fetchMock);
  client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  container = document.createElement('div');
  document.body.append(container);
  root = createRoot(container);
  window.history.replaceState(null, '', '/infx/inference');
});

describe('Neon picks', () => {
  it('starts off, toggles independently of GPU picks, and forgets all highlights on disable', async () => {
    refreshUrlParams();
    await mount(Scenario.EightK_OneK);
    const initialGPUs = [...selectedGPUs];
    expect(display.neonAvailable).toBe(true);
    expect(display.neonEnabled).toBe(false);
    act(() => actions!.toggleNeonKey('b300_vllm'));
    expect(display.neonKeys).toEqual([]);
    act(() => {
      actions!.setNeonEnabled(true);
      actions!.toggleNeonKey('b300_vllm');
      actions!.toggleNeonKey('overlay-run-12345');
      actions!.toggleNeonKey('bad,key');
    });
    expect(display.neonKeys).toEqual(['b300_vllm', 'overlay-run-12345']);
    act(() => actions!.toggleNeonKey('b300_vllm'));
    expect(display.neonKeys).toEqual(['overlay-run-12345']);
    act(() => actions!.setNeonEnabled(false));
    expect(display.neonEnabled).toBe(false);
    act(() => actions!.setNeonEnabled(true));
    expect(display.neonKeys).toEqual([]);
    expect(selectedGPUs).toEqual(initialGPUs);
  });

  it('restores shared picks and updates the share URL without changing news focus', async () => {
    window.history.replaceState(
      null,
      '',
      '/infx/inference?i_focus=h200_vllm&i_neon=1&i_neon_keys=b300_vllm',
    );
    refreshUrlParams();
    await mount(Scenario.EightK_OneK, false);
    expect(display.neonEnabled).toBe(true);
    expect(display.neonKeys).toEqual(['b300_vllm']);
    act(() => actions!.toggleNeonKey('overlay-run-12345'));
    expect(new URL(buildShareUrl()).searchParams.get('i_neon_keys')).toBe(
      'b300_vllm,overlay-run-12345',
    );
    act(() => actions!.setNeonEnabled(false));
    const query = new URL(buildShareUrl()).searchParams;
    expect(query.has('i_neon')).toBe(false);
    expect(query.has('i_neon_keys')).toBe(false);
    expect(query.get('i_focus')).toBe('h200_vllm');
  });
});

const sharedCosts = () => new URL(buildShareUrl()).searchParams.get('i_costs');

describe('custom prices', () => {
  it('opens the prices a link names, shares edits and drops them on a published tier', async () => {
    await openLink(
      Scenario.EightK_OneK,
      'g_tco=internal&i_metric=y_costUser&i_costs=b200:,gb300:9',
    );
    const published = publishedCostsForTier('custom', 'internal');
    expect(userCosts).toEqual({ ...published, b200: undefined, gb300: 9 });
    act(() => actions!.setUserCosts({ ...userCosts, gb300: 8.5 }));
    pick(['b300_vllm']);
    pick([]);
    expect(userCosts!.gb300).toBe(8.5);
    expect(sharedCosts()).toBe('b200:,gb300:8.5');
    act(() => actions!.setSelectedYAxisMetric('y_tokensPerDollarH'));
    expect(sharedCosts()).toBeNull();
  });

  it('shares prices that start from the rental tier', async () => {
    await openLink(Scenario.EightK_OneK, 'g_tco=external&i_metric=y_costUser');
    expect(sharedCosts()).toBeNull();
    const edited = { ...publishedCostsForTier('rental', 'external'), gb300: 4.5 };
    act(() => actions!.setUserCosts(edited));
    expect(sharedCosts()).toBe('rental,gb300:4.5');
    // An emptied price keeps its input, so a chip without a rental price must not become one.
    expect(customCostsFromUrl(sharedCosts()!, 'external')).toStrictEqual(edited);
    act(() => actions!.setSelectedYAxisMetric('y_tokensPerDollarH'));
  });
});

afterEach(() => {
  act(() => root.unmount());
  container.remove();
  client.clear();
  unstubAllGlobals();
});

// A false result keeps the GPU select from showing picks the app does not commit as given.
describe('setSelectedGPUs result', () => {
  it('names the vendor and generation of each chip for search', async () => {
    await mount(Scenario.EightK_OneK);
    expect(chipKeywords).toEqual([
      "NVIDIA 'Blackwell' B300 SGLang",
      "NVIDIA 'Blackwell' B300 vLLM",
    ]);
  });

  it('accepts a pick it commits as given', async () => {
    await mount(Scenario.EightK_OneK);
    expect(pick(['b300_vllm'])).toBe(true);
    expect(selectedGPUs).toEqual(['b300_vllm']);
  });

  it('rejects a pick that waits for engine-comparison consent', async () => {
    await mount(Scenario.EightK_OneK);
    pick(['b300_vllm']);
    expect(pick(['b300_vllm', 'b300_sglang'])).toBe(false);
    expect(selectedGPUs).toEqual(['b300_vllm']);
  });

  it('rejects a pick blocked by another engine on the same chip', async () => {
    await mount(Scenario.OneK_OneK);
    pick(['b300_vllm_mtp']);
    expect(pick(['b300_vllm_mtp', 'b300_trt_mtp'])).toBe(false);
    expect(selectedGPUs).toEqual(['b300_vllm_mtp']);
  });

  it('rejects a pick the engine rules rewrite', async () => {
    await mount(Scenario.OneK_OneK);
    // Two engines on one chip at once: the clear-all policy keeps neither.
    expect(pick(['b300_vllm_mtp', 'b300_trt_mtp'])).toBe(false);
    expect(selectedGPUs).toEqual([]);
  });
});
