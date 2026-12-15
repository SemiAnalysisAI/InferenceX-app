// @test-environment jsdom
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { afterEach, expect, it, mock } from 'bun:test';
import { act } from 'react';
import { createRoot } from 'react-dom/client';

import { SavedUrlStateContext, useUrlState } from '@/hooks/useUrlState';
import { indexAvailability } from '@/lib/benchmarks/availability-index';
import { compactAvailability } from '@/lib/benchmarks/compact-availability';
import { newsComparisonHref, newsSnapshotHref } from '@/lib/news/news';
import {
  getInferenceNavigationModel,
  setInferenceNavigationModel,
} from '@/lib/routing/inference-navigation-state';
import { readUrlParams, refreshUrlParams } from '@/lib/routing/url-state';
import { GlobalFilterProvider, useSelectedDrafter } from '@/providers/GlobalFilterContext';
import { UnofficialRunProvider, useUnofficialRun } from '@/providers/unofficial-run-provider';
import { stubGlobal, unstubAllGlobals } from '@/test/helpers';

import { InferenceProvider, useInferenceDisplay, useInferenceFilters } from './InferenceContext';

mock.module('next/navigation', () => ({ usePathname: () => '/news/test' }));

const client = new QueryClient({
  defaultOptions: { queries: { retry: false, staleTime: Infinity } },
});
const root = createRoot(document.createElement('div'));
const model = 'Kimi-K3.1-Pro';
const view = { model, precision: 'fp8', engine: 'vllm', spec: 'stp' } as const;
const before = '2026-11-25';
const after = '2026-11-29';
const system = 'gb200_vllm';

function useChartState() {
  const { getUrlParam } = useUrlState();
  return {
    filters: useInferenceFilters(),
    display: useInferenceDisplay(),
    engine: useSelectedDrafter()?.id,
    unofficial: useUnofficialRun().isUnofficialRunRequested,
    focus: getUrlParam('i_focus'),
    focusDate: getUrlParam('i_focus_date'),
  };
}

let chart: ReturnType<typeof useChartState>;
function Probe() {
  chart = useChartState();
  return null;
}

function show(href: string) {
  const params = Object.fromEntries(new URL(href, window.location.origin).searchParams);
  act(() =>
    root.render(
      <QueryClientProvider client={client}>
        <SavedUrlStateContext.Provider key={href} value={params}>
          <UnofficialRunProvider showBanner={false}>
            <GlobalFilterProvider>
              <InferenceProvider activeTab="inference">
                <Probe />
              </InferenceProvider>
            </GlobalFilterProvider>
          </UnofficialRunProvider>
        </SavedUrlStateContext.Provider>
      </QueryClientProvider>,
    ),
  );
}

afterEach(() => {
  act(() => root.unmount());
  client.clear();
  unstubAllGlobals();
  setInferenceNavigationModel(undefined);
});

it('isolates pinned comparisons and unpinned snapshots from dashboard, article and prior chart state', () => {
  stubGlobal('fetch', (input: string) => {
    const workflow = { runs: [], changelogs: [], configs: [], runConfigs: [] };
    return Promise.resolve(Response.json(input.includes('workflow-info') ? workflow : []));
  });
  client.setQueryData(
    ['availability'],
    indexAvailability(
      compactAvailability(
        [before, after, '2026-12-01'].map((date) => ({
          date,
          model: 'kimik3.1',
          precision: 'fp8',
          hardware: 'gb200',
          framework: 'vllm',
          spec_method: 'none',
          disagg: false,
          isl: null,
          osl: null,
          benchmark_type: 'agentic_traces',
        })),
      ),
    ),
  );
  window.history.replaceState(
    null,
    '',
    '/infx/inference?i_gpus=h200_vllm&i_best=0&i_active=h200_vllm',
  );
  setInferenceNavigationModel('Kimi-K3');
  const remembered = { ...refreshUrlParams() };
  const url = '/news/test?g_model=Kimi-K3&i_prec=fp4&preset=kimi-k3-launch&unofficialrun=123456789';
  window.history.replaceState(null, '', url);

  show(
    newsComparisonHref({
      ...view,
      gpus: [system],
      before,
      after,
      metric: 'y_tpPerGpu',
      runs: { before: '46227481371', after: '48390981473' },
    }),
  );
  expect(chart.filters).toMatchObject({
    selectedModel: model,
    selectedScenario: 'agentic-traces',
    selectedPrecisions: ['fp8'],
    selectedRunDate: after,
    selectedDates: ['2026-11-25~r46227481371', '2026-11-29~r48390981473'],
    selectedGPUs: [system],
    quickFilters: { spec: ['stp'] },
  });
  expect(chart.engine).toBe('vllm');
  expect(chart.unofficial).toBe(false);
  expect(chart.focus).toBe(system);
  expect(chart.focusDate).toBe('2026-11-29~r48390981473');
  expect(chart.display.selectedYAxisMetric).toBe('y_tpPerGpu');

  show(newsSnapshotHref({ ...view, system, date: before }));
  expect(chart.filters).toMatchObject({
    selectedRunDate: before,
    selectedGPUs: [],
    selectedDates: [],
    bestPerSku: true,
  });
  expect(chart.focus).toBe(system);
  expect(chart.focusDate).toBeUndefined();
  expect(chart.display.selectedYAxisMetric).toBe('y_tokensPerDollarH');
  expect(window.location.pathname + window.location.search).toBe(url);
  expect(readUrlParams()).toEqual(remembered);
  expect(getInferenceNavigationModel()).toBe('Kimi-K3');
});
