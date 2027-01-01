// @test-environment jsdom
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import * as NextNavigation from 'next/navigation';
import { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it, mock } from 'bun:test';

import { stubGlobal, unstubAllGlobals, waitFor } from '@/test/helpers';
import { InferenceProvider, useInferenceActions } from '@/components/inference/InferenceContext';
import type { AvailabilityRow, BenchmarkRow } from '@/lib/api/api';
import { compactAvailability } from '@/lib/benchmarks/compact-availability';
import { Model, Precision, Scenario } from '@/lib/catalog/data-mappings';
import { loadSystemPowerModeler } from '@/lib/power/system-power-modeler';
import { refreshUrlParams } from '@/lib/routing/url-state';
import { GlobalFilterProvider } from '@/providers/GlobalFilterContext';
import { UnofficialRunProvider } from '@/providers/unofficial-run-provider';

import ChartDisplay from './ChartDisplay';

const actualNavigation = { ...NextNavigation };
mock.module('next/navigation', () => ({
  ...actualNavigation,
  usePathname: () => '/infx/inference',
  useRouter: () => ({ push() {}, replace() {}, prefetch() {} }),
}));
await loadSystemPowerModeler();

const EARLIER_DATE = '2026-11-01';
const LATEST_DATE = '2026-11-20';
const LINE = {
  model: 'kimik3.1',
  hardware: 'b200',
  framework: 'sglang',
  precision: 'fp4',
  spec_method: 'draft_model',
  disagg: false,
  isl: null,
  osl: null,
  benchmark_type: 'agentic_traces',
};
const AVAILABILITY = compactAvailability(
  [EARLIER_DATE, LATEST_DATE].map((date) => ({ ...LINE, date }) as AvailabilityRow),
);
const rowsOf = (date: string) =>
  [1, 2, 3].map(
    (id) =>
      ({
        ...LINE,
        id: date === EARLIER_DATE ? id + 10 : id,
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
        offload_mode: 'off',
        conc: 8 * id,
        image: null,
        metrics: { tput_per_gpu: 400 + id, median_intvty: 10 + id, p90_intvty: 8 + id },
        date,
        run_url: null,
      }) as unknown as BenchmarkRow,
  );

let failing: RegExp | null;
let actions: ReturnType<typeof useInferenceActions>;
let container: HTMLDivElement;
let root: Root;
let client: QueryClient;

function Actions() {
  actions = useInferenceActions();
  return null;
}

function answer(url: URL): Response {
  if (failing?.test(url.pathname + url.search)) return new Response('busy', { status: 503 });
  switch (url.pathname) {
    case '/api/v1/availability/compact': {
      return Response.json(AVAILABILITY);
    }
    case '/api/v1/benchmarks': {
      return Response.json(rowsOf(url.searchParams.get('date') || LATEST_DATE));
    }
    case '/api/v1/workflow-info': {
      return Response.json({ runs: [], changelogs: [], configs: [], runConfigs: [] });
    }
    case '/api/v1/workflow-changelogs': {
      return Response.json({ dates: [] });
    }
    default: {
      return Response.json([]);
    }
  }
}

const loadError = () => container.querySelector('[data-testid="inference-query-error"]');
const chart = () => container.querySelector('[data-testid="d3-chart-svg"]');
const settled = (check: () => void) => act(() => waitFor(check));

beforeEach(() => {
  globalThis.OffscreenCanvas = class {
    getContext() {
      return { font: '', measureText: (text: string) => ({ width: text.length * 7 }) };
    }
  } as unknown as typeof OffscreenCanvas;
  stubGlobal('fetch', (input: string) =>
    Promise.resolve(answer(new URL(input, 'http://localhost'))),
  );
  window.history.replaceState(null, '', '/infx/inference');
  refreshUrlParams();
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

function mount({ centerOnEnter = false } = {}) {
  act(() =>
    root.render(
      <QueryClientProvider client={client}>
        <UnofficialRunProvider showBanner={false}>
          <GlobalFilterProvider
            initialModel={Model.Kimi_K3_1_Pro}
            initialScenario={centerOnEnter ? undefined : Scenario.AgenticTraces}
            initialPrecisions={[Precision.FP4]}
          >
            <InferenceProvider activeTab="inference">
              <Actions />
              <ChartDisplay centerOnEnter={centerOnEnter} />
            </InferenceProvider>
          </GlobalFilterProvider>
        </UnofficialRunProvider>
      </QueryClientProvider>,
    ),
  );
}

async function expectRetryToRepair() {
  await settled(() => expect(loadError()).not.toBeNull());
  expect(chart()).toBeNull();
  failing = null;
  act(() => loadError()!.querySelector('button')!.click());
  await settled(() => expect(chart()).not.toBeNull());
  expect(loadError()).toBeNull();
  expect(container.textContent).not.toContain('No data available');
}

describe('ChartDisplay after a failed request', () => {
  it('keeps the entry error visible until the user retries availability', async () => {
    failing = /\/availability\/compact/;
    mount({ centerOnEnter: true });
    await settled(() => expect(loadError()).not.toBeNull());
    expect(client.getQueryState(['availability'])?.fetchStatus).toBe('idle');
    expect(client.getQueryState(['availability'])?.errorUpdateCount).toBe(1);
    await expectRetryToRepair();
    expect(client.getQueryState(['availability'])?.status).toBe('success');
  });

  it('offers to retry the rows instead of loading forever', async () => {
    failing = /\/benchmarks\?/;
    mount();
    await expectRetryToRepair();
  });

  it('offers to retry a comparison date instead of leaving it out', async () => {
    failing = new RegExp(`/benchmarks\\?.*date=${EARLIER_DATE}`);
    mount();
    await settled(() => expect(chart()).not.toBeNull());
    act(() => {
      actions.setSelectedGPUs(['b200_sglang']);
      actions.setSelectedDates([EARLIER_DATE]);
    });
    await expectRetryToRepair();
  });
});
