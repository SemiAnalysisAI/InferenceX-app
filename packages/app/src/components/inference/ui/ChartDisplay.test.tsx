// @test-environment jsdom
import { isValidElement, type ReactElement, type ReactNode } from 'react';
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
import { render } from '@/test/dom';
import { createMockInferenceContextValues, withProviders } from '@/test/mock-providers';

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

describe('hidden chart heading', () => {
  // jsdom has no 2D canvas, and the chart measures its tick labels to size the margins.
  const originalCanvas = globalThis.OffscreenCanvas;
  beforeEach(() => {
    globalThis.OffscreenCanvas = class {
      getContext() {
        return { font: '', measureText: (text: string) => ({ width: text.length * 7 }) };
      }
    } as unknown as typeof OffscreenCanvas;
  });
  afterEach(() => {
    globalThis.OffscreenCanvas = originalCanvas;
  });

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
});
