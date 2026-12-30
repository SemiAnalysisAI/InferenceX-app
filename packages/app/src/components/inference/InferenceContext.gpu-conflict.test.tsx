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
import type { AvailabilityRow } from '@/lib/api/api';
import { compactAvailability } from '@/lib/benchmarks/compact-availability';
import { Model, Precision, Scenario } from '@/lib/catalog/data-mappings';
import { refreshUrlParams } from '@/lib/routing/url-state';
import {
  GlobalFilterProvider,
  useGlobalFilterActions,
  useGlobalFilterSelection,
} from '@/providers/GlobalFilterContext';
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
let setScenario: ((scenario: Scenario) => void) | null = null;
let scenario: Scenario | null = null;
let selectedGPUs: string[] = [];

function Probe() {
  actions = useInferenceActions();
  selectedGPUs = useInferenceFilters().selectedGPUs;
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

async function renderPage(initialScenario: Scenario) {
  act(() =>
    root.render(
      <QueryClientProvider client={client}>
        <EphemeralUrlStateContext.Provider value>
          <GlobalFilterProvider
            initialModel={Model.DeepSeek_V4_Pro}
            initialScenario={initialScenario}
            initialPrecisions={[Precision.FP4]}
          >
            <InferenceProvider activeTab="inference">
              <Probe />
            </InferenceProvider>
          </GlobalFilterProvider>
        </EphemeralUrlStateContext.Provider>
      </QueryClientProvider>,
    ),
  );
  await settle(() => scenario === initialScenario && fetchMock.mock.calls.length > 0);
}

async function openKimiLink(chips: string) {
  const search = `?g_model=${Model.Kimi_K3_1_Pro}&i_gpus=${chips}`;
  window.history.replaceState(null, '', `/infx/inference${search}`);
  refreshUrlParams();
  await renderPage(Scenario.EightK_OneK);
  await settle(() => false);
}

beforeEach(() => {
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
