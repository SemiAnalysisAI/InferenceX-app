// @test-environment jsdom
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { afterEach, expect, it, mock, vi } from 'bun:test';
import * as NextNavigation from 'next/navigation';

import { compactAvailability } from '@/lib/benchmarks/compact-availability';
import { indexAvailability } from '@/lib/benchmarks/availability-index';
import { Model, Precision, Scenario } from '@/lib/catalog/data-mappings';
import {
  buildShareUrl,
  currentChartSearch,
  refreshUrlParams,
  writeUrlParams,
} from '@/lib/routing/url-state';
import { GlobalFilterProvider } from '@/providers/GlobalFilterContext';
import * as UnofficialRunProvider from '@/providers/unofficial-run-provider';
import { click, contains, get, render } from '@/test/dom';
import { settle, stubGlobal, unstubAllGlobals } from '@/test/helpers';
import { InferenceProvider, useInferenceDisplay } from '../InferenceContext';
import { AcceleratorBenchmark } from './AcceleratorBenchmark';

const path = '/infx/inference';
const navigation = { ...NextNavigation };
const unofficial = { ...UnofficialRunProvider };
mock.module('next/navigation', () => ({ ...navigation, usePathname: () => path }));
mock.module('@/providers/unofficial-run-provider', () => ({
  ...unofficial,
  useUnofficialRun: () => ({ availableModelsAndScenarios: [] }),
}));

const client = new QueryClient({
  defaultOptions: { queries: { retry: false, staleTime: Infinity } },
});
const commit = vi.fn();
const select = vi.fn();
function Probe({ show, loading }: { show: boolean; loading: boolean }) {
  const { memoryBasis, selectedYAxisMetric } = useInferenceDisplay();
  return (
    <>
      <output>
        {selectedYAxisMetric} {memoryBasis}
      </output>
      {show && (
        <AcceleratorBenchmark
          phoneViewport
          rows={{ officialRows: [], overlayRows: [] }}
          loading={loading}
          runIndexByUrl={{}}
          selection={{ source: 'official', pair: null, target: 350 }}
          onSelectionChange={select}
          onPricingCommit={commit}
          modelPicker={null}
          onFull={vi.fn()}
        />
      )}
    </>
  );
}

function page(show = true, loading = false) {
  return (
    <QueryClientProvider client={client}>
      <GlobalFilterProvider
        initialModel={Model.Kimi_K3_1_Pro}
        initialScenario={Scenario.AgenticTraces}
        initialPrecisions={[Precision.FP4]}
      >
        <InferenceProvider activeTab="inference">
          <Probe show={show} loading={loading} />
        </InferenceProvider>
      </GlobalFilterProvider>
    </QueryClientProvider>
  );
}

async function mount(search = '') {
  // Navigating back to inference normally restores the last committed pricing.
  writeUrlParams({ i_metric: '', i_mem: 'provisioned' });
  window.history.replaceState(null, '', path + search);
  refreshUrlParams();
  stubGlobal('fetch', (input: string) => {
    const workflow = { runs: [], changelogs: [], configs: [], runConfigs: [] };
    return Promise.resolve(Response.json(input.includes('workflow-info') ? workflow : []));
  });
  client.setQueryData(
    ['availability'],
    indexAvailability(
      compactAvailability([
        {
          model: 'kimik3.1',
          precision: 'fp4',
          hardware: 'b200',
          framework: 'sglang',
          spec_method: 'none',
          disagg: false,
          date: '2026-12-23',
          isl: null,
          osl: null,
          benchmark_type: 'agentic_traces',
        },
      ]),
    ),
  );
  const view = render(page());
  await settle();
  await settle();
  return view;
}

afterEach(() => {
  client.clear();
  unstubAllGlobals();
  commit.mockClear();
  select.mockClear();
});

function openSheet() {
  click(get('button[aria-label^="Pricing & metric"]'));
}

it('waits for benchmark rows before capturing the original pricing and speed', async () => {
  const { rerender } = await mount();
  rerender(page(true, true));
  const button = get('button[aria-label^="Pricing & metric"]');
  expect(button.hasAttribute('disabled')).toBe(true);
  expect(button.getAttribute('aria-label')).toContain('Total tokens per dollar');
  expect(document.querySelector('[role="dialog"]')).toBeNull();
  rerender(page());
  expect(button.hasAttribute('disabled')).toBe(false);
  openSheet();
  click(contains('button', 'Base rates per chip-hour'));
  expect(get('[role="dialog"]').textContent).toContain('16 GB');
  click(get('button[aria-label="Back to pricing"]'));
  click(get('button[aria-label="Cancel"]'));
  expect(commit).not.toHaveBeenCalled();
});

it('previews real display settings while shares and selections stay committed until Done', async () => {
  await mount();
  const before = currentChartSearch();
  openSheet();
  click(contains('button', 'Ownership · By use'));
  expect(get('output').textContent).toBe('y_tokensPerDollarH by-use');
  expect(currentChartSearch()).toBe(before);
  click(contains('button', 'Cloud rental'));
  expect(get('output').textContent).toBe('y_tokensPerDollarR provisioned');
  expect(new URL(buildShareUrl()).searchParams.has('i_metric')).toBe(false);
  expect(select).not.toHaveBeenCalled();
  expect(commit).not.toHaveBeenCalled();
  click(get('button[aria-label="Done"]'));
  expect(new URLSearchParams(currentChartSearch()).get('i_metric')).toBe('y_tokensPerDollarR');
  expect(select).toHaveBeenCalledTimes(1);
  expect(commit).toHaveBeenCalledWith('y_tokensPerDollarR', 'provisioned');
});

it('keeps a draft while inspecting base rates and shares its memory basis only on Done', async () => {
  await mount();
  const before = currentChartSearch();
  openSheet();
  click(contains('button', 'Ownership · By use'));
  click(contains('button', 'Base rates per chip-hour'));
  expect(currentChartSearch()).toBe(before);
  click(get('button[aria-label="Back to pricing"]'));
  expect(contains('button', 'Ownership · By use').getAttribute('aria-pressed')).toBe('true');
  expect(commit).not.toHaveBeenCalled();
  click(get('button[aria-label="Done"]'));
  expect(new URL(buildShareUrl()).searchParams.get('i_mem')).toBe('by-use');
  expect(commit).toHaveBeenCalledTimes(1);
  expect(commit).toHaveBeenCalledWith('y_tokensPerDollarH', 'by-use');
});

it('discards a draft on Cancel or when the compact view goes away', async () => {
  const { rerender } = await mount('?i_mem=by-use');
  const before = currentChartSearch();
  expect(new URLSearchParams(before).get('i_mem')).toBe('by-use');
  openSheet();
  click(contains('button', 'Throughput per chip'));
  expect(get('output').textContent).toBe('y_tpPerGpu provisioned');
  click(get('button[aria-label="Cancel"]'));
  expect(get('output').textContent).toBe('y_tokensPerDollarH by-use');
  openSheet();
  click(contains('button', 'Cloud rental'));
  expect(currentChartSearch()).toBe(before);
  rerender(page(false));
  expect(get('output').textContent).toBe('y_tokensPerDollarH by-use');
  expect(currentChartSearch()).toBe(before);
  expect(commit).not.toHaveBeenCalled();
  expect(select).not.toHaveBeenCalled();
});
