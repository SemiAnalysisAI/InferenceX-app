// @test-environment jsdom
import { zoomTransform } from 'd3';
import { PathnameContext } from 'next/dist/shared/lib/hooks-client-context.shared-runtime';
import { act, isValidElement, type ReactElement, type ReactNode } from 'react';
import { afterEach, beforeEach, describe, expect, it } from 'bun:test';

import { queryEnergyOmittedRows } from '@/components/inference/measured-metric-config';
import chartDefinitions from '@/components/inference/metric-registry';
import type { ChartDefinition } from '@/components/inference/types';
import { PowerXSurfaceContext } from '@/components/inference/ui/powerx-surface';
import { processOverlayChartDataWithClipping } from '@/components/inference/utils';
import { bestSeriesPerSku, skuColumns } from '@/components/inference/utils/best-series-per-sku';
import type { BenchmarkRow } from '@/lib/api/api';
import { transformBenchmarkRows } from '@/lib/benchmarks/benchmark-transform';
import type { ParetoDirection } from '@/lib/charts/chart-utils';
import { Model, Precision, Scenario } from '@/lib/catalog/data-mappings';
import {
  clear,
  click,
  contains,
  dispatch,
  eventually,
  fakeLayout,
  get,
  hydrate,
  isVisible,
  press,
  render,
  setViewport,
  type,
} from '@/test/dom';
import { stubGlobal, unstubAllGlobals } from '@/test/helpers';
import {
  createMockInferenceContextValues,
  createMockInferenceData,
  withProviders,
  type ProviderOverrides,
} from '@/test/mock-providers';

import ChartDisplay from './ChartDisplay';

const MEAN = 'y_measuredWhPerSuccessfulQuery';
const P90 = 'y_measuredP90WhPerSuccessfulQuery';
const definition = (chartDefinitions as ChartDefinition[]).find(
  (candidate) => candidate.chartType === 'interactivity',
)!;
const direction = (metric: string) =>
  definition[`${metric}_roofline` as keyof ChartDefinition] as ParetoDirection;
const run = {
  id: 999,
  name: 'test',
  branch: 'test',
  sha: 'abc',
  createdAt: '2026-03-01T00:00:00Z',
  url: 'https://github.com/org/repo/actions/runs/999',
  conclusion: 'success',
  status: 'completed',
  isNonMainBranch: true,
};

/** One TRT 8k/1k point at concurrency `conc`; `split` adds the per-request percentiles. */
function row(conc: number, hardware: string, split: boolean, overlay = false): BenchmarkRow {
  return {
    id: conc,
    hardware,
    framework: 'trt',
    model: 'dsr1',
    precision: 'fp8',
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
    isl: 8192,
    osl: 1024,
    conc,
    date: '2026-03-01',
    run_url: overlay ? run.url : 'https://github.com/org/repo/actions/runs/777',
    active_token_weight_source: split ? 'per_request' : null,
    metrics: {
      tput_per_gpu: 450,
      output_tput_per_gpu: 400,
      median_intvty: conc * 20,
      median_ttft: 0.1,
      power_valid: 1,
      power_metric_schema_version: 2,
      avg_power_w: 500,
      joules_per_successful_query: 3600 * conc,
      ...(split
        ? {
            active_token_joules_per_query_p50: 1800 * conc,
            active_token_joules_per_query_p90: 7200 * conc,
            active_token_request_count: 40,
          }
        : {}),
    },
  } as unknown as BenchmarkRow;
}

/** The count ChartDisplay hands the PowerX controls' left-out note at P90. */
function noteCount(rows: BenchmarkRow[], bestPerSku: boolean): number | undefined {
  const official = transformBenchmarkRows(rows.filter((r) => r.run_url !== run.url));
  const overlay = transformBenchmarkRows(rows.filter((r) => r.run_url === run.url));
  const plot = (metric: string) =>
    processOverlayChartDataWithClipping(official.chartData[0], 'interactivity', metric, null);
  const graph = plot(P90);
  // Best per SKU picks by the metric shown, as InferenceContext does.
  const active = bestPerSku
    ? bestSeriesPerSku(skuColumns(graph.data), direction(P90), ['fp8'])
    : new Set(['b200_trt']);
  const base = createMockInferenceContextValues();

  let count: number | undefined;
  // ChartDisplay runs as this component's body, so the count is read from the props it builds
  // for the PowerX controls without laying out the chart.
  function Probe() {
    const find = (node: ReactNode): void => {
      if (Array.isArray(node)) return node.forEach(find);
      if (!isValidElement(node)) return;
      const props = node.props as {
        powerXControls?: (args: object) => ReactElement<{ queryEnergyOmitted?: number }>;
        children?: ReactNode;
      };
      if (props.powerXControls) count = props.powerXControls({}).props.queryEnergyOmitted;
      find(props.children);
    };
    find(ChartDisplay());
    return null;
  }
  render(
    withProviders(
      <PowerXSurfaceContext.Provider value>
        <Probe />
      </PowerXSurfaceContext.Provider>,
      {
        inference: {
          bestPerSku,
          hideNonOptimal: bestPerSku,
          powerRoleSplit: false,
          selectedPrecisions: ['fp8'],
          activeHwTypes: active,
          hwTypesWithData: active,
          hardwareConfig: official.hardwareConfig,
          storedYAxisMetric: P90,
          selectedYAxisMetric: P90,
          graphs: [
            {
              ...base.graphs[0],
              chartDefinition: definition,
              ...graph,
              queryEnergyOmitted: queryEnergyOmittedRows(plot(MEAN), P90, direction(MEAN)),
            },
          ],
        },
        globalFilters: { tcoBasis: 'external' },
        unofficial: overlay.chartData[0]?.length
          ? {
              isUnofficialRun: true,
              unofficialRunInfo: run,
              unofficialRunInfos: [run],
              runIndexByUrl: { [run.url]: 0 },
              activeOverlayHwTypes: new Set(['b200_trt']),
              getOverlayData: () => ({
                data: overlay.chartData[0],
                hardwareConfig: overlay.hardwareConfig,
              }),
            }
          : {},
      },
    ),
  );
  return count;
}

describe('PowerX left-out note at P90', () => {
  it("counts the overlay run's point that has no split", () => {
    const rows = [row(1, 'b200', true), row(2, 'b200', true, true), row(3, 'b200', false, true)];
    expect(noteCount(rows, false)).toBe(1);
  });

  it('counts a SKU Best per SKU keeps under Mean but drops at P90 for lack of a split', () => {
    expect(noteCount([row(1, 'b200', false), row(2, 'h100', true)], true)).toBe(1);
  });
});

const mountHeading = (hideHeading: boolean) => {
  const { container } = render(
    withProviders(<ChartDisplay embedded hideHeading={hideHeading} />, {
      inference: { minimalChrome: true },
      unofficial: {},
      globalFilters: {},
    }),
  );
  const text = (id: string) => container.querySelector(`[data-testid="${id}"]`)?.textContent;
  return {
    heading: container.querySelector('[data-testid="chart-figure"] h2')!,
    model: text('result-context-model'),
    workload: text('result-context-workload'),
  };
};

// jsdom has no 2D canvas, and the chart measures its tick labels to size the margins.
function stubChartCanvas() {
  stubGlobal(
    'OffscreenCanvas',
    class {
      getContext() {
        return { font: '', measureText: (text: string) => ({ width: text.length * 7 }) };
      }
    },
  );
}

describe('chart heading and caption', () => {
  beforeEach(stubChartCanvas);
  afterEach(unstubAllGlobals);

  it('keeps the heading for screen readers and names the model and workload in the caption', () => {
    const { heading, model, workload } = mountHeading(true);
    expect(heading.classList.contains('sr-only')).toBe(true);
    expect(model).toBeTruthy();
    expect(workload).toBeTruthy();
    expect(heading.textContent).toContain(`${model} ${workload}`);
  });

  it('shows the heading by default', () => {
    const { heading, model } = mountHeading(false);
    expect(heading.classList.contains('sr-only')).toBe(false);
    expect(model).toBeUndefined();
  });

  it('keeps the editable caption and its export value on charts outside the workspace', () => {
    const { container } = render(
      withProviders(<ChartDisplay />, { inference: {}, unofficial: {}, globalFilters: {} }),
    );
    const caption = get('[data-testid="result-context"] [data-testid="result-context-scenario"]');
    expect(container.querySelectorAll('#scenario-select')).toHaveLength(1);
    expect(caption.contains(get('#scenario-select'))).toBe(true);
    expect(caption.querySelector('.export-only')?.textContent).toContain('8K / 1K');
  });
});

const dashboard = (
  selectedModel = Model.DeepSeek_V4_1_Flash,
  inference: ProviderOverrides['inference'] = {},
  scenarioResolved = true,
) =>
  withProviders(<ChartDisplay centerOnEnter />, {
    inference: {
      selectedModel,
      selectedScenario: Scenario.AgenticTraces,
      graphs: [],
      selectedDates: [],
      loading: true,
      selectedYAxisMetric: 'y_tokensPerDollarH',
      ...inference,
    },
    globalFilters: { selectedModel, effectiveScenario: Scenario.AgenticTraces, scenarioResolved },
    unofficial: {},
  });

const zhDashboard = (inference: ProviderOverrides['inference']) => (
  <PathnameContext.Provider value="/zh/infx/inference/deepseek-v41-flash">
    {dashboard(undefined, { loading: false, ...inference })}
  </PathnameContext.Provider>
);

function pairDashboard(overrides: ProviderOverrides['inference'] = {}, speeds = [300, 400]) {
  const model = Model.DeepSeek_V4_1_Flash;
  const hardware = ['b200_trt', 'mi355x_trt'];
  const data = hardware.flatMap((hwKey, index) =>
    speeds.map((x) => createMockInferenceData({ model, hwKey, x, y: 500 - x + index * 10 })),
  );
  return dashboard(model, {
    loading: false,
    hideNonOptimal: true,
    selectedDateRange: { startDate: '', endDate: '' },
    activeHwTypes: new Set(hardware),
    hwTypesWithData: new Set(hardware),
    graphs: [{ model, sequence: Scenario.AgenticTraces, chartDefinition: definition, data }],
    ...overrides,
  });
}

const sheet = () => get('[data-testid="benchmark-sheet"]');
const openPricing = () => click(get('button[aria-label^="Pricing & metric"]'));
const confirmPricing = () => click(get('button[aria-label="Done"]'));
const chartZoom = () =>
  zoomTransform(get<SVGSVGElement>('[data-testid="scatter-graph"] [data-testid="d3-chart-svg"]')).k;

describe('dashboard summary navigation', () => {
  const linked =
    '/infx/inference/deepseek-v41-flash?i_accelerators=b200%2Cmi355x&i_speed=350&i_prec=fp4&i_seq=agentic-traces&utm_source=example';
  const ranking =
    '/infx/inference/deepseek-v41-flash?i_speed=400&i_prec=fp4&i_seq=agentic-traces&utm_source=example';
  const slider = '[data-testid="accelerator-benchmark"] input[type="range"]';
  const controls = '[data-testid="benchmark-full-controls"]';
  const back = '[data-testid="benchmark-back"]';
  const readout = '[data-testid="benchmark-readout"]';

  beforeEach(() => {
    stubChartCanvas();
    stubGlobal('fetch', () => Promise.resolve(Response.json([])));
    window.history.replaceState({ marker: 1 }, '', linked);
  });
  afterEach(() => {
    window.history.replaceState(null, '', '/');
    unstubAllGlobals();
  });

  it('moves focus to the corresponding action and keeps the linked comparison through Full controls', async () => {
    const before = window.history.length;
    hydrate(dashboard());
    await eventually(() => expect(get(controls).textContent).toBe('Full controls'));
    click(get(controls));
    expect(document.activeElement).toBe(get(back));
    expect(window.location.search).toContain('i_full=1');
    expect(get(back).textContent).toBe('Back to comparison');
    click(get(back));
    await eventually(() => expect(document.activeElement).toBe(get(controls)));
    expect(window.location.search).not.toContain('i_full');
    expect(window.location.search).toContain('i_speed=350');
    click(contains('button', 'Back to accelerators'));
    expect(window.location.search).toBe(
      '?i_speed=350&i_prec=fp4&i_seq=agentic-traces&utm_source=example',
    );
    expect(window.history.state).toEqual({ marker: 1 });
    expect(window.history.length).toBe(before);
    click(get(controls));
    expect(get(back).textContent).toBe('Back to accelerators');
  });

  it('restores a linked ranking at its original speed after incompatible chart edits', async () => {
    window.history.replaceState(null, '', ranking);
    const view = render(dashboard());
    await eventually(() => get(controls));
    click(get(controls));
    expect(get(back).textContent).toBe('Back to accelerators');
    view.rerender(dashboard(undefined, { logScale: true }));
    const restore = get('a[data-testid="benchmark-restore"]');
    expect(restore.getAttribute('href')).toBe(ranking);
    expect(restore.textContent).toBe('Restore ranking');
    expect(window.location.search).toBe('?utm_source=example');
  });

  it('shows the linked pair while Full controls still represent it, without stale or filtered readings', async () => {
    const view = render(pairDashboard());
    click(await eventually(() => get(controls)));
    const values = await eventually(() => get(readout));
    expect(values.textContent).toContain('350 tok/s/user');
    expect(values.textContent).toContain('B200 150');
    expect(values.textContent).toContain('MI355X 160');
    view.rerender(pairDashboard({ refreshing: true }));
    expect(document.querySelector(readout)).toBeNull();
    view.rerender(pairDashboard({ memoryBasis: 'by-use' }));
    expect(get(readout).textContent).toContain('Owned · By use');
    view.rerender(pairDashboard({ bestPerSku: false }));
    expect(document.querySelector(readout)).toBeNull();
    expect(get('a[data-testid="benchmark-restore"]').getAttribute('href')).toBe(linked);
  });

  it('keeps the chosen speed through Full controls, a shared link and the summary', async () => {
    const before = window.history.length;
    render(pairDashboard());
    click(await eventually(() => get(controls)));
    const field = () => get<HTMLInputElement>(`${readout} input[inputmode="numeric"]`);
    click(get(`${readout} button[aria-label^="Set speed"]`));
    clear(field());
    type(field(), '375');
    expect(window.location.search).toContain('i_speed=350');
    press('Enter', field());
    await eventually(() => expect(get(readout).textContent).toContain('B200 125'));
    expect(get(readout).textContent).toContain('MI355X 135');
    expect(window.location.pathname + window.location.search).toBe(
      `${linked.replace('350', '375')}&i_full=1`,
    );
    expect(window.history.length).toBe(before);
    expect(window.history.state).toEqual({ marker: 1 });
    click(get(back));
    await eventually(() => expect(get<HTMLInputElement>(slider).value).toBe('375'));
    expect(window.location.pathname + window.location.search).toBe(linked.replace('350', '375'));
  });

  it('restores the last deliberate speed when a filter makes the linked comparison unavailable', async () => {
    const view = render(pairDashboard());
    click(await eventually(() => get(controls)));
    click(get(`${readout} button[aria-label^="Set speed"]`));
    const input = get<HTMLInputElement>(`${readout} input[inputmode="numeric"]`);
    clear(input);
    type(input, '305');
    press('Enter', input);
    await eventually(() => expect(window.location.search).toContain('i_speed=305'));
    view.rerender(pairDashboard({ bestPerSku: false }));
    expect(document.querySelector(readout)).toBeNull();
    expect(get('a[data-testid="benchmark-restore"]').getAttribute('href')).toBe(
      linked.replace('350', '305'),
    );
  });

  for (const mode of ['chart', 'table']) {
    it(`releases the automatic zoom after an offscreen ${mode} speed edit and a filter change`, async () => {
      fakeLayout(900);
      const model = Model.DeepSeek_V4_1_Flash;
      const data = ['b200_trt', 'mi355x_trt'].flatMap((hwKey, index) =>
        [25, 300, 400].map((x) =>
          createMockInferenceData({ model, hwKey, x, y: (x === 25 ? 3000 : 500 - x) + index * 10 }),
        ),
      );
      const graphs = [
        { model, sequence: Scenario.AgenticTraces, chartDefinition: definition, data },
      ];
      const view = render(pairDashboard({ graphs }));
      click(await eventually(() => get(controls)));
      await eventually(() => expect(chartZoom()).toBeGreaterThan(1));
      if (mode === 'table') click(get('[data-testid="inference-table-view-btn"]'));
      const range = get<HTMLInputElement>(`${readout} input[type="range"]`);
      range.valueAsNumber = 150;
      dispatch(range, new Event('input', { bubbles: true }));
      await eventually(() => expect(window.location.search).toContain('i_speed=150'));
      if (mode === 'table') click(get('[data-testid="inference-chart-view-btn"]'));
      await eventually(() => expect(chartZoom()).toBe(8));
      view.rerender(pairDashboard({ graphs, bestPerSku: false }));
      await eventually(() => expect(chartZoom()).toBe(1));
    });
  }

  it('never revives a transient drag after the data refreshes', async () => {
    const view = render(pairDashboard());
    click(await eventually(() => get(controls)));
    const range = get<HTMLInputElement>(`${readout} input[type="range"]`);
    dispatch(range, new PointerEvent('pointerdown', { bubbles: true, pointerId: 2, button: 0 }));
    range.valueAsNumber = 325;
    dispatch(range, new Event('input', { bubbles: true }));
    expect(get(readout).textContent).toContain('B200 175');
    expect(window.location.search).toContain('i_speed=350');
    view.rerender(pairDashboard({ refreshing: true }));
    expect(document.querySelector(readout)).toBeNull();
    view.rerender(pairDashboard());
    expect(get(readout).textContent).toContain('B200 150');
    expect(window.location.search).toContain('i_speed=350');
  });

  it('discards a pending drag when coverage narrows without an intermediate loading state', async () => {
    const view = render(pairDashboard());
    click(await eventually(() => get(controls)));
    const range = () => get<HTMLInputElement>(`${readout} input[type="range"]`);
    dispatch(range(), new PointerEvent('pointerdown', { bubbles: true, pointerId: 3, button: 0 }));
    range().valueAsNumber = 375;
    dispatch(range(), new Event('input', { bubbles: true }));
    expect(get(readout).textContent).toContain('B200 125');
    view.rerender(pairDashboard({}, [349.7, 350.3]));
    expect(get(readout).textContent).toContain('350 tok/s/user');
    expect(document.querySelector(`${readout} input[type="range"]`)).toBeNull();
    view.rerender(pairDashboard());
    expect(range().value).toBe('350');
    range().valueAsNumber = 351;
    dispatch(range(), new Event('input', { bubbles: true }));
    await eventually(() => expect(window.location.search).toContain('i_speed=351'));
  });

  it('restores the metric that actually covers a newly selected speed', async () => {
    const view = render(pairDashboard({}, [300, 360]));
    click(await eventually(() => get(controls)));
    const chip = { selectedYAxisMetric: 'y_tpPerGpu' };
    view.rerender(pairDashboard(chip));
    const field = get<HTMLInputElement>(`${readout} input[type="range"]`);
    field.valueAsNumber = 395;
    dispatch(field, new Event('input', { bubbles: true }));
    await eventually(() => expect(window.location.search).toContain('i_speed=395'));
    view.rerender(pairDashboard({ ...chip, logScale: true }));
    const href = get<HTMLAnchorElement>('a[data-testid="benchmark-restore"]').href;
    const params = new URL(href).searchParams;
    expect(params.get('i_speed')).toBe('395');
    expect(params.get('i_metric')).toBe('y_tpPerGpu');
    expect(params.has('i_full')).toBe(false);
  });

  it('follows a refresh in the compact sheet and closes a replaced run', async () => {
    const view = render(pairDashboard());
    click(await eventually(() => contains('button', 'View measurements')));
    expect(sheet().textContent).toContain('300.00');
    view.rerender(pairDashboard({}, [315, 390]));
    expect(sheet().textContent).not.toContain('300.00');
    click(contains('section button', '315.00', sheet()));
    expect(sheet().textContent).toContain('315.00 tok/s/user');
    view.rerender(pairDashboard());
    expect(document.querySelector('[data-testid="benchmark-sheet"]')).toBeNull();
    view.rerender(pairDashboard({}, [315, 390]));
    expect(document.querySelector('[data-testid="benchmark-sheet"]')).toBeNull();
  });

  it('keeps a direct visit clean until Full controls and restores the ranking on reload', async () => {
    const path = '/infx/inference/deepseek-v41-flash?utm_source=example';
    window.history.replaceState({ marker: 1 }, '', path);
    const before = window.history.length;
    const view = render(pairDashboard());
    await eventually(() => get(controls));
    expect(window.location.search).toBe('?utm_source=example');
    click(get(controls));
    const values = await eventually(() => get(readout));
    expect(values.textContent).toContain('350 tok/s/user');
    expect(values.textContent).toContain('#1 MI355X 160');
    const ranked = `${path}&i_speed=350&i_prec=fp4&i_seq=agentic-traces`;
    expect(window.location.pathname + window.location.search).toBe(`${ranked}&i_full=1`);
    expect(document.activeElement).toBe(get(back));
    view.unmount();
    render(pairDashboard());
    await eventually(() => expect(get(readout).textContent).toContain('#1 MI355X 160'));
    click(get(back));
    await eventually(() => expect(get<HTMLInputElement>(slider).value).toBe('350'));
    expect(document.querySelector(readout)).toBeNull();
    expect(window.location.pathname + window.location.search).toBe(ranked);
    expect(window.history.state).toEqual({ marker: 1 });
    expect(window.history.length).toBe(before);
  });

  for (const [context, overrides] of [
    ['manually selected lines', { bestPerSku: false }],
    ['mixed precision', { selectedPrecisions: [Precision.FP4, Precision.FP8] }],
  ] satisfies [string, ProviderOverrides['inference']][]) {
    it(`does not create a default FP4 ranking link for ${context}`, async () => {
      window.history.replaceState(null, '', '/infx/inference/deepseek-v41-flash');
      render(pairDashboard(overrides));
      click(await eventually(() => get(controls)));
      await eventually(() => get(back));
      expect(window.location.search).toBe('');
    });
  }

  it('keeps the linked ranking target and committed pricing through a pair, return and reload', async () => {
    window.history.replaceState(null, '', ranking);
    const view = render(pairDashboard());
    await eventually(() => get(controls));
    expect(get<HTMLInputElement>(slider).value).toBe('400');
    openPricing();
    click(contains('button', 'Ownership · By use'));
    view.rerender(pairDashboard({ memoryBasis: 'by-use' }));
    confirmPricing();
    const priced = `${ranking}&i_mem=by-use`;
    expect(window.location.pathname + window.location.search).toBe(priced);
    click(contains('button', /^Compare$/u));
    click(contains('button', 'View comparison'));
    expect(window.location.search).toContain('i_accelerators=mi355x%2Cb200');
    expect(get<HTMLInputElement>(slider).value).toBe('400');
    click(contains('button', 'Back to accelerators'));
    expect(window.location.pathname + window.location.search).toBe(priced);
    view.unmount();
    render(pairDashboard({ memoryBasis: 'by-use' }));
    await eventually(() => get('[data-testid="system-ranking"]'));
    expect(get<HTMLInputElement>(slider).value).toBe('400');
  });

  it('leaves legacy pairs on a clean ranking while keeping their speed in memory', async () => {
    window.history.replaceState(
      null,
      '',
      '/infx/inference/deepseek-v41-flash?i_accelerators=b200%2Cmi355x&i_speed=333',
    );
    render(pairDashboard());
    await eventually(() => get(controls));
    click(contains('button', 'Back to accelerators'));
    expect(window.location.search).toBe('');
    expect(get<HTMLInputElement>(slider).value).toBe('333');
  });

  it('keeps the speed and both results when a short phone resizes the full chart', async () => {
    setViewport(393, 754);
    render(pairDashboard());
    click(await eventually(() => get(controls)));
    const plot = '[data-testid="scatter-graph"] [data-testid="d3-chart-svg"]';
    await eventually(() => expect(get(plot).getAttribute('height')).toBe('372'));
    const before = get(readout).textContent;
    expect(before).toContain('B200 150');
    expect(before).toContain('MI355X 160');
    setViewport(375, 667);
    await eventually(() => expect(get(plot).getAttribute('height')).toBe('340'));
    expect(get(readout).textContent).toBe(before);
    expect(window.location.search).toContain('i_speed=350');
  });

  it('keeps the phone toolbar and its focus in place while swapping the chart and measured runs', async () => {
    setViewport(393, 852);
    render(pairDashboard());
    click(await eventually(() => get(controls)));
    await eventually(() => get('[data-testid="scatter-graph"]'));
    const chart = get<HTMLButtonElement>('[data-testid="inference-chart-view-btn"]');
    const table = get<HTMLButtonElement>('[data-testid="inference-table-view-btn"]');
    const download = get('[data-testid="export-button"]');
    const toolbar = get('[data-slot="chart-actions"]');
    const figure = get('[data-testid="chart-figure"]');
    const expectToolbarFirst = (active: HTMLButtonElement) => {
      expect(document.activeElement).toBe(active);
      expect(active.getAttribute('aria-selected')).toBe('true');
      expect(get('[data-testid="export-button"]')).toBe(download);
      expect(
        toolbar.compareDocumentPosition(get('h2', figure)) & Node.DOCUMENT_POSITION_FOLLOWING,
      ).toBeTruthy();
    };
    click(table);
    await eventually(() => get('[data-testid="benchmark-runs"]'));
    expectToolbarFirst(table);
    click(chart);
    await eventually(() => get('[data-testid="scatter-graph"]'));
    expectToolbarFirst(chart);
    expect(window.location.search).toContain('i_speed=350');
  });

  it('shares a priced pair from the phone and reopens Full controls with the same guide on desktop', async () => {
    setViewport(393, 852);
    const byUse = { memoryBasis: 'by-use' as const };
    const phone = render(pairDashboard(byUse));
    click(await eventually(() => get(controls)));
    await eventually(() => get(readout));
    click(get('[data-testid="share-button"]'));
    const url = await eventually(() => {
      const value = get<HTMLInputElement>('[data-testid="share-url-input"]').value;
      expect(value).toContain('i_full=1');
      return new URL(value);
    });
    expect(url.searchParams.get('i_accelerators')).toBe('b200,mi355x');
    expect(url.searchParams.get('i_speed')).toBe('350');
    expect(url.searchParams.get('i_mem')).toBe('by-use');
    expect(url.searchParams.has('utm_source')).toBe(false);
    phone.unmount();
    setViewport(1440, 960);
    window.history.replaceState(null, '', url.pathname + url.search);
    render(pairDashboard(byUse));
    const legend = await eventually(() => get(readout));
    expect(legend.textContent).toContain('B200 150');
    expect(legend.textContent).toContain('MI355X 160');
    expect(legend.textContent).toContain('Owned · By use');
    click(get(back));
    await eventually(() => expect(get<HTMLInputElement>(slider).value).toBe('350'));
    expect(window.location.search).not.toContain('i_full');
    expect(window.location.search).toContain('i_mem=by-use');
  });

  it('keeps the phone return and share actions available while editing a linked comparison', async () => {
    setViewport(393, 852);
    render(dashboard());
    click(await eventually(() => get(controls)));
    const header = get('[data-inference-workspace] header');
    expect(header.contains(get(back))).toBe(true);
    expect(header.contains(get('[data-testid="share-button"]'))).toBe(true);
    expect(header.querySelector('h2')?.textContent).toBe('Full controls');
    const toggle = get('[data-testid="inference-secondary-controls"] > button');
    expect(isVisible(get('[data-testid="yaxis-metric-selector"]'))).toBe(false);
    click(toggle);
    expect(isVisible(get('[data-testid="yaxis-metric-selector"]'))).toBe(true);
    expect(isVisible(get(back))).toBe(true);
    click(get(back));
    await eventually(() => expect(document.activeElement).toBe(get(controls)));
    expect(window.location.search).toContain('i_speed=350');
  });

  it('opens the model selector on clean desktop visits and the original controls on a linked filter', async () => {
    const path = '/infx/inference/deepseek-v41-flash';
    window.history.replaceState(null, '', path);
    const summary = render(dashboard());
    await eventually(() => get(controls));
    expect(get('[data-testid="model-selector"]').textContent).toContain('DeepSeek V4.1 Flash');
    expect(document.querySelector('[data-testid="precision-multiselect"]')).toBeNull();
    summary.unmount();
    window.history.replaceState(null, '', `${path}?i_prec=fp4`);
    render(pairDashboard());
    expect(document.querySelector(controls)).toBeNull();
    expect(document.querySelector(readout)).toBeNull();
    expect(get('[data-testid="precision-multiselect"]').textContent).toContain('FP4');
  });

  it('opens a chart fragment without reloading and returns to the linked pair on Back', async () => {
    render(dashboard());
    await eventually(() => get(controls));
    const original = window.location.search;
    await act(async () => {
      const changed = new Promise<void>((resolve) => {
        window.addEventListener('hashchange', () => resolve(), { once: true });
      });
      window.location.hash = '#chart-0';
      await changed;
    });
    expect(window.location.hash).toBe('#chart-0');
    expect(window.location.search).toBe(original);
    expect(document.querySelector(controls)).toBeNull();
    expect(get('[data-testid="precision-multiselect"]').textContent).toContain('FP4');
    await act(async () => {
      const navigated = new Promise<void>((resolve) => {
        window.addEventListener('popstate', () => resolve(), { once: true });
      });
      window.history.back();
      await navigated;
    });
    expect(window.location.hash).toBe('');
    expect(window.location.search).toBe(original);
    await eventually(() => get(controls));
    click(get(controls));
    expect(get(back).textContent).toBe('Back to comparison');
  });

  it('keeps a cold default scenario behind a skeleton and exposes failure recovery', async () => {
    const pending = dashboard(undefined, { selectedScenario: Scenario.EightK_OneK }, false);
    const view = render(pending);
    expect(get('[data-testid="inference-chart-display"]').getAttribute('aria-busy')).toBe('true');
    expect(document.querySelector('[data-testid="model-selector"]')).toBeNull();
    view.rerender(dashboard(undefined, { loading: false, error: 'unavailable' }, false));
    expect(get('[data-testid="inference-query-error"]').textContent).toContain('Retry');
    view.rerender(dashboard());
    await eventually(() => get(controls));
    expect(document.querySelector('[data-testid="inference-query-error"]')).toBeNull();
  });

  it('does not silently compare a fallback precision in place of FP4', () => {
    render(dashboard(undefined, { selectedPrecisions: [Precision.FP8], loading: false }));
    expect(document.querySelector(controls)).toBeNull();
    expect(get('[role="status"]').textContent).toContain('FP4 comparison is unavailable');
  });

  it('explains a missing AgentX workload instead of relabelling a fixed scenario', () => {
    render(dashboard(undefined, { selectedScenario: Scenario.EightK_OneK, loading: false }));
    expect(document.querySelector(controls)).toBeNull();
    expect(get('[role="status"]').textContent).toContain('AgentX comparison is unavailable');
    expect(document.querySelectorAll('#scenario-select')).toHaveLength(1);
    expect(get('[data-testid="inference-workload"] #scenario-select').textContent).toContain(
      '8K / 1K',
    );
    expect(document.querySelector('[data-testid="result-context"] #scenario-select')).toBeNull();
  });

  it('limits the Chinese fallback to the linked comparison', () => {
    const view = render(zhDashboard({ selectedPrecisions: [Precision.FP8] }));
    expect(get('[role="status"]').textContent).toBe(
      '当前无法进行这组 FP4 对比。下方图表显示可用的配置。',
    );
    view.rerender(zhDashboard({ selectedScenario: Scenario.EightK_OneK }));
    expect(get('[role="status"]').textContent).toBe(
      '当前无法进行这组 AgentX 对比。下方图表显示可用的工作负载。',
    );
  });

  it('keeps the comparison when workflow data arrives and offers Restore for an explicit run', async () => {
    const view = render(dashboard(undefined, { selectedRunId: '' }));
    await eventually(() => get(controls));
    click(get(controls));
    view.rerender(dashboard(undefined, { selectedRunId: '456' }));
    expect(window.location.pathname + window.location.search).toBe(`${linked}&i_full=1`);
    expect(get(back).textContent).toBe('Back to comparison');
    view.rerender(dashboard(undefined, { selectedRunId: '123', runPinned: true }));
    expect(window.location.search).toBe('?utm_source=example');
    expect(get('a[data-testid="benchmark-restore"]').getAttribute('href')).toBe(linked);
  });

  it('tracks supported pricing in Full controls but never publishes customized comparisons', async () => {
    const view = render(dashboard());
    await eventually(() => get(controls));
    click(get(controls));
    view.rerender(dashboard(undefined, { selectedYAxisMetric: 'y_tpPerGpu' }));
    expect(window.location.search).toContain('i_metric=y_tpPerGpu');
    expect(get(back).textContent).toBe('Back to comparison');
    view.rerender(dashboard(undefined, { selectedYAxisMetric: 'y_tpPerGpu', bestPerSku: false }));
    expect(window.location.search).toBe('?utm_source=example');
    expect(get('a[data-testid="benchmark-restore"]').getAttribute('href')).toBe(linked);
  });

  it('retains the original comparison as a native link after incompatible chart changes', async () => {
    const view = render(dashboard());
    await eventually(() => get(controls));
    click(get(controls));
    view.rerender(dashboard(undefined, { logScale: true }));
    expect(get('a[data-testid="benchmark-restore"]').getAttribute('href')).toBe(linked);
    expect(window.location.search).toBe('?utm_source=example');
    expect(document.querySelector(back)).toBeNull();
    view.rerender(dashboard(Model.DeepSeek_V4_Pro));
    expect(document.querySelector('[data-testid="benchmark-restore"]')).toBeNull();
  });

  it('writes only confirmed pricing, cancels a preview and returns to default ownership', async () => {
    const view = render(dashboard(undefined, { loading: false }));
    await eventually(() => get(controls));
    openPricing();
    click(contains('button', 'Ownership · By use'));
    view.rerender(dashboard(undefined, { loading: false, memoryBasis: 'by-use' }));
    expect(window.location.search).not.toContain('i_mem');
    confirmPricing();
    expect(window.location.search).toContain('i_mem=by-use');
    openPricing();
    click(contains('button', 'Cloud rental'));
    view.rerender(
      dashboard(undefined, { loading: false, selectedYAxisMetric: 'y_tokensPerDollarR' }),
    );
    click(get('button[aria-label="Cancel"]'));
    expect(window.location.search).toContain('i_mem=by-use');
    expect(window.location.search).not.toContain('i_metric');
    view.rerender(dashboard(undefined, { loading: false, memoryBasis: 'by-use' }));
    openPricing();
    click(contains('button', 'Ownership · Provisioned'));
    view.rerender(dashboard(undefined, { loading: false }));
    confirmPricing();
    expect(window.location.pathname + window.location.search).toBe(linked);
  });

  it('links an explicit pair without adding history and restores the order on a fresh mount', async () => {
    const path = '/infx/inference/deepseek-v41-flash';
    window.history.replaceState({ marker: 1 }, '', `${path}?utm_source=example`);
    const before = window.history.length;
    const view = render(pairDashboard());
    await eventually(() => get(controls));
    click(contains('button', /^Compare$/u));
    expect(window.location.search).toBe('?utm_source=example');
    click(contains('button', 'View comparison'));
    const params = new URLSearchParams(window.location.search);
    expect(params.get('i_accelerators')).toBe('mi355x,b200');
    expect(params.get('i_speed')).toBe('350');
    expect(params.get('utm_source')).toBe('example');
    expect(window.history.length).toBe(before);
    expect(window.history.state).toEqual({ marker: 1 });
    view.unmount();
    render(pairDashboard());
    await eventually(() => contains('button', 'MI355X vs B200'));
    click(contains('button', 'Back to accelerators'));
    expect(window.location.search).toBe(
      '?utm_source=example&i_speed=350&i_prec=fp4&i_seq=agentic-traces',
    );
  });

  it('keeps a comparison of manually selected lines local', async () => {
    window.history.replaceState(null, '', '/infx/inference/deepseek-v41-flash');
    render(pairDashboard({ bestPerSku: false }));
    await eventually(() => get(controls));
    expect(get('[data-testid="accelerator-benchmark"]').textContent).toContain(
      'Only configurations selected in Full controls are included.',
    );
    click(contains('button', /^Compare$/u));
    click(contains('button', 'View comparison'));
    expect(contains('button', 'MI355X vs B200')).toBeTruthy();
    expect(window.location.search).toBe('');
  });

  it('undoes a confirmed price that loses a comparison, including in the URL', async () => {
    const view = render(pairDashboard());
    await eventually(() => get(controls));
    openPricing();
    click(contains('button', 'Cloud rental'));
    view.rerender(
      dashboard(undefined, { loading: false, selectedYAxisMetric: 'y_tokensPerDollarR' }),
    );
    confirmPricing();
    expect(window.location.search).toContain('i_metric=y_tokensPerDollarR');
    click(contains('button', 'Undo'));
    expect(window.location.pathname + window.location.search).toBe(linked);
  });

  it('keeps the price sheet open when the latest date and run finish loading', async () => {
    const view = render(pairDashboard({ selectedRunDate: '', selectedRunId: '' }));
    await eventually(() => get(controls));
    openPricing();
    view.rerender(pairDashboard({ selectedRunDate: '2026-12-23', selectedRunId: '456' }));
    expect(get('button[aria-label="Cancel"]')).toBeTruthy();
    expect(window.location.pathname + window.location.search).toBe(linked);
    view.rerender(
      pairDashboard({ selectedRunDate: '2026-12-22', selectedRunId: '123', runPinned: true }),
    );
    expect(document.querySelector('button[aria-label="Cancel"]')).toBeNull();
  });

  it('drops stale pricing Undo after the filters change', async () => {
    const view = render(pairDashboard());
    await eventually(() => get(controls));
    openPricing();
    click(contains('button', 'Cloud rental'));
    const rental = { loading: false, selectedYAxisMetric: 'y_tokensPerDollarR' };
    view.rerender(dashboard(undefined, rental));
    confirmPricing();
    expect(contains('button', 'Undo')).toBeTruthy();
    const quickFilters = {
      ...createMockInferenceContextValues().quickFilters,
      vendors: ['NVIDIA'],
    };
    view.rerender(dashboard(undefined, { ...rental, quickFilters }));
    expect(get('[data-testid="accelerator-benchmark"]').textContent).not.toContain('Undo');
  });

  it('keeps the address bar unchanged when pricing edits are made on the plain ranking', async () => {
    window.history.replaceState(null, '', '/infx/inference/deepseek-v41-flash');
    const view = render(dashboard(undefined, { loading: false }));
    await eventually(() => get(controls));
    openPricing();
    click(contains('button', 'Throughput per chip'));
    view.rerender(dashboard(undefined, { loading: false, selectedYAxisMetric: 'y_tpPerGpu' }));
    confirmPricing();
    expect(window.location.search).toBe('');
  });

  it('forgets the handoff when switching models and does not replay it on return', async () => {
    const view = render(dashboard());
    await eventually(() => get(controls));
    click(get(controls));
    view.rerender(dashboard(Model.DeepSeek_V4_Pro));
    expect(window.location.search).toBe('?utm_source=example');
    view.rerender(dashboard());
    expect(get(back).textContent).toBe('Back to accelerators');
  });
});
