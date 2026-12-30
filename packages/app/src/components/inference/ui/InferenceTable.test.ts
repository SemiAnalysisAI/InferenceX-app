import { describe, it, expect } from 'bun:test';
import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';

import type { ChartDefinition, InferenceData } from '@/components/inference/types';
import InferenceTable, {
  formatInferenceTableNumber,
  inferenceTableHeaderLabels,
  p90LatencySeconds,
} from '@/components/inference/ui/InferenceTable';
import { expandPowerCompareSeries } from '../utils/power-compare';

import * as inferenceTableModule from './InferenceTable';
import { chartDefinitions } from '../metric-registry';
import { sortRowsByYMetric } from './inference-table-sort';

const CHART_DEF = {
  chartType: 'interactivity',
  heading: 'vs. Interactivity',
  x: 'median_intvty',
  x_label: 'Interactivity (tok/s/user)',
  x_labelZh: '交互性 (tok/s/user)',
  y: 'tput_per_gpu',
  y_tpPerGpu: 'tpPerGpu.y',
  y_tpPerGpu_label: 'Token Throughput per GPU (tok/s/gpu)',
  y_tpPerGpu_labelZh: '单 GPU token 吞吐量 (tok/s/gpu)',
  y_tpPerGpu_title: 'Token Throughput per GPU',
  y_tpPerGpu_roofline: 'upper_left',
} as unknown as ChartDefinition;

function makePoint(overrides: Partial<InferenceData>): InferenceData {
  return {
    x: 10,
    y: 100,
    hwKey: 'b200_sglang',
    date: '2026-04-07',
    tp: 8,
    conc: 16,
    precision: 'fp8',
    tpPerGpu: { y: 500, roof: false },
    tpPerMw: { y: 200, roof: false },
    costh: { y: 0.5, roof: false },
    costr: { y: 0.3, roof: false },
    costhi: { y: 0.2, roof: false },
    costri: { y: 0.1, roof: false },
    tokensPerDollarH: { y: 2_000_000, roof: false },
    ...overrides,
  } as InferenceData;
}

describe('InferenceTable sorting logic', () => {
  it.each(['roles', 'boundaries'] as const)(
    'renders and sorts each %s comparison by its plotted value',
    (mode) => {
      const base = makePoint({
        hwKey: 'gb300_dynamo-trt',
        y: 708.1,
        measuredAvgPower: { y: 708.1, roof: false },
        measuredPrefillAvgPower: { y: 760.442, roof: false },
        measuredDecodeAvgPower: { y: 690.652, roof: false },
        utilityModeledWatts: { y: 1920, roof: false },
      });
      const points = expandPowerCompareSeries([base], 'y_measuredAvgPower', mode);
      const sorted = sortRowsByYMetric(points, chartDefinitions[0], 'y_measuredAvgPower');
      expect(sorted.map((point) => point.y)).toEqual(
        mode === 'roles' ? [690.652, 708.1, 760.442] : [708.1, 1920],
      );

      const html = renderToStaticMarkup(
        createElement(InferenceTable, {
          data: points,
          chartDefinition: chartDefinitions[0],
          selectedYAxisMetric: 'y_measuredAvgPower',
        }),
      );
      const body = html.split('<tbody>')[1].split('</tbody>')[0];
      const cells = [...body.matchAll(/<tr\b[^>]*>(?<row>.*?)<\/tr>/gu)].map((match) =>
        [...match.groups!.row.matchAll(/<td\b[^>]*>(?<cell>.*?)<\/td>/gu)].map(
          (cell) => cell.groups!.cell,
        ),
      );
      expect(cells.map((row) => [row[2], row[4]])).toEqual(
        mode === 'roles'
          ? [
              ['Decode GPUs', '691'],
              ['All GPUs', '708'],
              ['Prefill GPUs', '760'],
            ]
          : [
              ['GPU Level Measured', '708'],
              ['All in Measured', '1,920'],
            ],
      );
      expect(points.every((point) => point.measuredAvgPower?.y === 708.1)).toBe(true);
    },
  );

  it('shows J per active token with its J per total token and cached share source', () => {
    const point = makePoint({
      hwKey: 'h200_vllm',
      measuredJPerActiveToken: { y: 2.438, roof: false },
      active_token_energy: {
        joulesPerToken: 2.438,
        joulesPerTotalToken: 0.0546,
        cachedShare: 0.9836,
        cachedShareSource: 'measured',
      },
    });
    const html = renderToStaticMarkup(
      createElement(InferenceTable, {
        data: [point],
        chartDefinition: chartDefinitions[0],
        selectedYAxisMetric: 'y_measuredJPerActiveToken',
      }),
    );
    expect(html).toContain('J/total token');
    expect(html).toContain('0.055');
    expect(html).toContain('98.4% (Measured)');
  });

  it('shows a P90 per query with its request split and count, and the mean without them', () => {
    const point = makePoint({
      measuredP90WhPerSuccessfulQuery: { y: 2, roof: false },
      query_energy: { medianJ: 1800, p90J: 7200, requestCount: 40, weightSource: 'uniform_share' },
    });
    const table = (selectedYAxisMetric: string) =>
      renderToStaticMarkup(
        createElement(InferenceTable, {
          data: [point],
          chartDefinition: chartDefinitions[0],
          selectedYAxisMetric,
        }),
      );
    const html = table('y_measuredP90WhPerSuccessfulQuery');
    expect(html).toContain('Split by');
    expect(html).toContain('point cache share (Assumed)');
    expect(html).toContain('>40<');
    expect(table('y_measuredWhPerSuccessfulQuery')).not.toContain('Split by');
  });

  it('provides locale-aware table headers without changing the English source', () => {
    const headerLabels = (
      inferenceTableModule as typeof inferenceTableModule & {
        inferenceTableHeaderLabels?: (
          chartDefinition: ChartDefinition,
          selectedYAxisMetric: string,
          locale: 'en' | 'zh',
        ) => Record<string, string>;
      }
    ).inferenceTableHeaderLabels;

    expect(headerLabels).toBeTypeOf('function');
    const en = headerLabels?.(CHART_DEF, 'y_tpPerGpu', 'en');
    const zh = headerLabels?.(CHART_DEF, 'y_tpPerGpu', 'zh');
    expect(en).toMatchObject({
      chip: 'Chip',
      precision: 'Precision',
      concurrency: 'Conc',
      throughput: 'Throughput/Chip (tok/s)',
    });
    expect(Object.keys(zh ?? {})).toEqual(Object.keys(en ?? {}));
    expect(zh).toMatchObject({ chip: '芯片', precision: '精度', concurrency: '并发数' });
    expect(zh?.yMetric).not.toBe(en?.yMetric);
    expect(zh?.xMetric).not.toBe(en?.xMetric);
  });

  it('sorts by Y value descending for upper_left roofline (throughput)', () => {
    const points = [
      makePoint({ tpPerGpu: { y: 100, roof: false } }),
      makePoint({ tpPerGpu: { y: 500, roof: true } }),
      makePoint({ tpPerGpu: { y: 300, roof: false } }),
    ];

    const definition = chartDefinitions.find((chart) => chart.chartType === 'interactivity')!;
    const sorted = sortRowsByYMetric(points, definition, 'y_tpPerGpu');

    expect(sorted.map((point) => point.tpPerGpu.y)).toEqual([500, 300, 100]);
  });

  it('sorts tokens-per-dollar purchasing power descending', () => {
    const points = [
      makePoint({ tokensPerDollarH: { y: 800_000, roof: false } }),
      makePoint({ tokensPerDollarH: { y: 200_000, roof: false } }),
      makePoint({ tokensPerDollarH: { y: 1_500_000, roof: true } }),
    ];

    const definition = chartDefinitions.find((chart) => chart.chartType === 'interactivity')!;
    const sorted = sortRowsByYMetric(points, definition, 'y_tokensPerDollarH');

    expect(sorted.map((point) => point.tokensPerDollarH?.y)).toEqual([1_500_000, 800_000, 200_000]);
  });
});

describe('formatInferenceTableNumber', () => {
  it('groups large chart values with commas', () => {
    expect(formatInferenceTableNumber(87_000)).toBe('87,000');
    expect(formatInferenceTableNumber(125_500)).toBe('125,500');
  });

  it('preserves the requested fixed precision while grouping thousands', () => {
    expect(formatInferenceTableNumber(125_500, 1)).toBe('125,500.0');
  });

  it('keeps the existing magnitude-based precision for smaller values', () => {
    expect(formatInferenceTableNumber(12.34)).toBe('12.3');
    expect(formatInferenceTableNumber(0.1234)).toBe('0.123');
    expect(formatInferenceTableNumber(0.00123)).toBe('0.0012');
    expect(formatInferenceTableNumber(0.000_474)).toBe('0.00047');
  });
});

describe('InferenceTable P90 latency columns', () => {
  it('labels P90 TTFT and P90 E2E latency in both locales and blanks unreported values', () => {
    const chart = CHART_DEF;
    expect(inferenceTableHeaderLabels(chart, 'y_tpPerGpu', 'en').p90Ttft).toBe('P90 TTFT (s)');
    expect(inferenceTableHeaderLabels(chart, 'y_tpPerGpu', 'en').p90E2el).toBe(
      'P90 E2E Latency (s)',
    );
    expect(inferenceTableHeaderLabels(chart, 'y_tpPerGpu', 'zh').p90Ttft).toBe(
      'P90 首 token 延迟 (s)',
    );
    const row = { p90_ttft: 0.86, p90_e2el: 0, rawMetricKeys: ['p90_e2el'] } as never;
    expect(p90LatencySeconds(row, 'p90_ttft')).toBeNull();
    expect(p90LatencySeconds(row, 'p90_e2el')).toBe(0);
  });
});
