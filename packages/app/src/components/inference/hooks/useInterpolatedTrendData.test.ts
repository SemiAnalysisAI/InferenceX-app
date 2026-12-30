import { describe, it, expect } from 'bun:test';

import type { InferenceData } from '@/components/inference/types';
import { NORMALIZED_TOKEN_REVENUE_PRICING } from '@/components/inference/token-revenue';

import type { BenchmarkRow } from '@/lib/api/api';

import {
  interpolateMetricAtInteractivity,
  rowToLightweightPoint,
  rowSupportsTrendMetric,
  trendMetricDependencies,
} from './useInterpolatedTrendData';
import previewSnapshots from '../../../../cypress/fixtures/preview-snapshots.json';
import interactivityCases from '../../../../../skills/test/fixtures/agentic-interactivity.json';
import { agenticP90Interactivity } from '../../../../../skills/skills/inferencex-api/scripts/agentic-interactivity.mjs';
import { rowToAggDataEntry } from '@/lib/benchmarks/benchmark-transform';
import {
  buildTrendCurves,
  buildTrendLines,
  defaultTrendTarget,
  evaluateTrendCurves,
  groupTrendRows,
  groupTrendRowsByDate,
  prepareTrendRows,
} from './interpolated-trend-core';

function makePoint(overrides: Partial<InferenceData> = {}): InferenceData {
  return {
    date: '2025-06-15',
    x: 100,
    y: 500,
    tp: 8,
    conc: 64,
    hwKey: 'h100',
    precision: 'fp8',
    tpPerGpu: { y: 1000, roof: false },
    tpPerMw: { y: 50, roof: false },
    costh: { y: 1.2, roof: false },
    costr: { y: 0.7, roof: false },
    costhi: { y: 0.5, roof: false },
    costri: { y: 0.3, roof: false },
    ...overrides,
  } as InferenceData;
}

function makeBenchmarkRow(overrides: Partial<BenchmarkRow> = {}): BenchmarkRow {
  return {
    id: 1,
    hardware: 'h200',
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
    isl: 1024,
    osl: 1024,
    conc: 64,
    image: 'test',
    metrics: {
      tput_per_gpu: 400,
      median_intvty: 20,
    },
    date: '2026-03-01',
    run_url: null,
    ...overrides,
  };
}

describe('rowToLightweightPoint', () => {
  it('prices token revenue from the measured mix identically on both chip bases', () => {
    // 4 prefill + 16 decode chips; measured mix 51% input at ISL:OSL 1:1.
    const total = 3816.2;
    const row = makeBenchmarkRow({
      hardware: 'gb200',
      framework: 'dynamo-trt',
      disagg: true,
      is_multinode: true,
      prefill_num_workers: 1,
      decode_num_workers: 1,
      num_prefill_gpu: 4,
      num_decode_gpu: 16,
      isl: 1024,
      osl: 1024,
      metrics: {
        tput_per_gpu: total,
        input_tput_per_gpu: (total * 0.51 * 20) / 4,
        output_tput_per_gpu: (total * 0.49 * 20) / 16,
        median_intvty: 50,
      },
    });
    const revenue = (basis: 'pool' | 'total') =>
      rowToLightweightPoint(
        row,
        ['tokenRevenuePerGpuHour'],
        { source: 'normalized', inputPerMillion: 1, outputPerMillion: 10 },
        undefined,
        basis,
      )?.tokenRevenuePerGpuHour?.y;
    expect(revenue('pool')).toBeGreaterThan(0);
    expect(revenue('total')).toBeCloseTo(revenue('pool')!, 9);
  });

  it('reads AgentX interactivity at P90 and fixed-sequence interactivity at the median', () => {
    // The drifted artifact p90_intvty (99) must lose to 1/p90_itl, as on the AgentX charts.
    const metrics = { tput_per_gpu: 400, median_intvty: 50, p90_intvty: 99, p90_itl: 0.05 };
    const agentic = rowToLightweightPoint(
      makeBenchmarkRow({ benchmark_type: 'agentic_traces', isl: null, osl: null, metrics }),
      ['tpPerGpu'],
    );
    const fixed = rowToLightweightPoint(makeBenchmarkRow({ metrics }), ['tpPerGpu']);
    expect(agentic?.x).toBeCloseTo(20);
    expect(fixed?.x).toBe(50);
  });

  it.each(interactivityCases)('AgentX P90 parity: $name', (fixture) => {
    const row = makeBenchmarkRow({
      benchmark_type: 'agentic_traces',
      isl: null,
      osl: null,
      metrics: {
        tput_per_gpu: 400,
        median_intvty: 70,
        ...fixture.metrics,
      } as unknown as BenchmarkRow['metrics'],
    });
    const point = rowToLightweightPoint(row, ['tpPerGpu']);
    expect(point?.x ?? null).toBe(fixture.expected);
    expect(agenticP90Interactivity(row.metrics)?.value ?? null).toBe(fixture.expected);
    if (point) expect(point.x).toBe(rowToAggDataEntry(row).p90_intvty);
  });

  it.each([NaN, Infinity, -Infinity, Number.MIN_VALUE])(
    'omits invalid AgentX P90 latency %s',
    (latency) => {
      expect(
        rowToLightweightPoint(
          makeBenchmarkRow({
            benchmark_type: 'agentic_traces',
            metrics: { tput_per_gpu: 400, p90_full_response_itl: latency, median_intvty: 70 },
          }),
          ['tpPerGpu'],
        ),
      ).toBeNull();
    },
  );

  it('keeps single-turn median interactivity even when P90 fields disagree', () => {
    const row = makeBenchmarkRow({
      metrics: { tput_per_gpu: 400, median_intvty: 70, p90_itl: 0.025, p90_intvty: 999 },
    });
    expect(rowToLightweightPoint(row, ['tpPerGpu'])?.x).toBe(70);
  });
  it('uses the selected TPU cost basis for historical cost and tokens per dollar', () => {
    const row = makeBenchmarkRow({ hardware: 'tpuv7', framework: 'vllm' });
    const metrics = ['costhOutput', 'outputTokensPerDollarH', 'tpPerMw'] as const;
    const external = rowToLightweightPoint(row, metrics, undefined, 'external')!;
    const internal = rowToLightweightPoint(row, metrics, undefined, 'internal')!;
    expect(internal.costhOutput!.y).toBeCloseTo((external.costhOutput!.y * 1.03) / 1.21);
    expect(internal.outputTokensPerDollarH!.y).toBeCloseTo(
      (external.outputTokensPerDollarH!.y * 1.21) / 1.03,
    );
    expect(internal.tpPerMw).toEqual(external.tpPerMw);
  });

  it('preserves legacy output-throughput trends when the explicit field is absent', () => {
    const point = rowToLightweightPoint(makeBenchmarkRow(), [
      'outputTputPerGpu',
      'costhOutput',
      'outputTokensPerDollarH',
    ]);

    expect(point?.outputTputPerGpu?.y).toBe(400);
    expect(point?.costhOutput?.y).toBeGreaterThan(0);
    expect(point?.outputTokensPerDollarH?.y).toBeGreaterThan(0);
  });

  it('derives only the requested trend metrics', () => {
    const point = rowToLightweightPoint(makeBenchmarkRow(), ['tpPerGpu', 'costh'])!;
    expect(point.tpPerGpu).toEqual({ y: 400, roof: false });
    expect(point.costh).toBeDefined();
    expect(point.tokensPerDollarH).toBeUndefined();
    expect(point.tpPerMw).toBeUndefined();
    expect(point.tokenRevenuePerGpuHour).toBeUndefined();
  });

  it.each(['single_turn', 'agentic_traces'] as const)(
    'keeps the legacy output-throughput fallback for %s power boundaries',
    (benchmarkType) => {
      const point = rowToLightweightPoint(
        makeBenchmarkRow({
          benchmark_type: benchmarkType,
          metrics: { tput_per_gpu: 400, median_intvty: 20, p90_itl: 0.05 },
        }),
        ['gpuProvisionedJPerOutputToken'],
      );
      expect(point?.gpuProvisionedJPerOutputToken?.y).toBeGreaterThan(0);
    },
  );

  it('skips rows whose hardware is not in the registry', () => {
    expect(
      rowToLightweightPoint(makeBenchmarkRow({ hardware: 'nonexistent-chip' }), ['tpPerGpu']),
    ).toBeNull();
  });

  it('counts physical chips from the populated topology side, as the full entry does', () => {
    const row = makeBenchmarkRow({
      prefill_tp: 8,
      decode_tp: 0,
      decode_ep: 0,
      prefill_num_workers: 1,
      num_prefill_gpu: 4,
      num_decode_gpu: 0,
    });
    expect(rowToLightweightPoint(row, ['tpPerGpu'])?.physicalChips).toBe(8);
    expect(rowToAggDataEntry(row).physicalChips).toBe(8);
  });

  it('applies OpenRouter input and output prices to historical points', () => {
    const point = rowToLightweightPoint(
      makeBenchmarkRow({
        metrics: {
          tput_per_gpu: 400,
          input_tput_per_gpu: 320,
          output_tput_per_gpu: 80,
          median_intvty: 20,
        },
      }),
      ['tokenRevenuePerGpuHour'],
      {
        source: 'openrouter',
        inputPerMillion: 1.122,
        outputPerMillion: 3.366,
        openRouterModelId: 'deepseek/deepseek-v4-pro-0813',
      },
    );

    expect(point?.tokenRevenuePerGpuHour?.y).toBeCloseTo(2.261952, 10);
  });

  it('applies measured cache hits and cache-read pricing to historical points', () => {
    const point = rowToLightweightPoint(
      makeBenchmarkRow({
        metrics: {
          tput_per_gpu: 1_000,
          input_tput_per_gpu: 800,
          output_tput_per_gpu: 200,
          median_intvty: 20,
          server_gpu_cache_hit_rate: 0.8,
          server_external_cache_hit_rate: 0.1,
          server_cpu_cache_hit_rate: 0.05,
        },
      }),
      ['tokenRevenuePerGpuHour'],
      {
        source: 'openrouter',
        inputPerMillion: 2,
        cachedInputPerMillion: 0.2,
        outputPerMillion: 10,
      },
    );

    expect(point?.tokenRevenuePerGpuHour?.y).toBeCloseTo(8.2944, 10);
  });

  it('leaves token revenue off when split pricing meets an unknown token mix', () => {
    const point = rowToLightweightPoint(
      makeBenchmarkRow({ isl: null, osl: null }),
      ['tokenRevenuePerGpuHour'],
      { source: 'openrouter', inputPerMillion: 1, outputPerMillion: 3 },
    )!;
    expect(point.y).toBe(400);
    expect(Object.hasOwn(point, 'tokenRevenuePerGpuHour')).toBe(false);
  });

  it('derives infrastructure total tokens per dollar from throughput and hourly cost', () => {
    const point = rowToLightweightPoint(makeBenchmarkRow(), [
      'tokensPerDollarH',
      'tokensPerDollarR',
      'costh',
      'costr',
    ]);

    expect(point!.tokensPerDollarH!.y * point!.costh!.y).toBeCloseTo(1_000_000, 8);
    expect(point!.tokensPerDollarR!.y * point!.costr!.y).toBeCloseTo(1_000_000, 8);
  });
});

function groupedPoints(rows: BenchmarkRow[], selectedPrecisions: string[]): InferenceData[] {
  return [
    ...groupTrendRowsByDate(rows, {
      selectedPrecisions,
      selectedYAxisMetric: 'y_tpPerGpu',
      requestedMetrics: ['tpPerGpu'],
    }).values(),
  ].flatMap((groups) => [...groups.values()].flat());
}

describe('groupTrendRowsByDate row preparation', () => {
  it('gives every point the run source of its own row', () => {
    const runUrl = 'https://github.com/org/repo/actions/runs/777';
    const rows = [
      makeBenchmarkRow({ run_url: runUrl, precision: 'fp4' }),
      makeBenchmarkRow({ run_url: runUrl }),
      makeBenchmarkRow({ run_url: runUrl, model: 'dsr1-0528' }),
      makeBenchmarkRow({ run_url: runUrl, model: 'dsr1-0528', date: '2026-03-02' }),
    ];
    expect(
      groupedPoints(rows, ['fp4', 'fp8']).map(({ trendSource }) => [
        trendSource?.precision,
        trendSource?.model,
        trendSource?.date,
      ]),
    ).toEqual([
      ['fp4', 'dsr1', '2026-03-01'],
      ['fp8', 'dsr1', '2026-03-01'],
      ['fp8', 'dsr1-0528', '2026-03-01'],
      ['fp8', 'dsr1-0528', '2026-03-02'],
    ]);
  });

  it('resolves the hardware key per benchmark type for otherwise identical configs', () => {
    const metrics = { tput_per_gpu: 400, median_intvty: 20, p90_itl: 0.05 };
    const rows = [
      makeBenchmarkRow({ spec_method: 'mtp', metrics }),
      makeBenchmarkRow({ spec_method: 'mtp', benchmark_type: 'agentic_traces', metrics }),
    ];
    expect(groupedPoints(rows, ['fp8']).at(-1)?.hwKey).toBe('h200_trt');
  });

  it('keys groups and run ids by each row hardware, framework, precision and run', () => {
    const rows = [
      makeBenchmarkRow({ precision: 'fp4', run_url: 'https://github.com/org/repo/actions/runs/1' }),
      makeBenchmarkRow({ run_url: 'https://github.com/org/repo/actions/runs/1' }),
      makeBenchmarkRow({
        framework: 'vllm',
        run_url: 'https://github.com/org/repo/actions/runs/2',
      }),
    ];
    const grouped = groupTrendRowsByDate(rows, {
      selectedPrecisions: ['fp4', 'fp8'],
      selectedYAxisMetric: 'y_tpPerGpu',
      requestedMetrics: ['tpPerGpu'],
    });
    const groups = grouped.get('2026-03-01')!;
    expect([...groups.keys()]).toEqual(['h200_trt__fp4', 'h200_trt__fp8', 'h200_vllm__fp8']);
    expect([...groups.values()].flat().map((point) => point.trendSource?.runId)).toEqual([1, 1, 2]);
  });

  it('keeps the fields of one metric change out of the next', () => {
    const prepared = prepareTrendRows([makeBenchmarkRow()]);
    const options = { selectedPrecisions: ['fp8'], selectedYAxisMetric: 'y_tpPerGpu' };
    const [costPoint] = groupTrendRows(prepared, {
      ...options,
      requestedMetrics: ['tpPerGpu', 'costh'],
    })
      .get('2026-03-01')!
      .get('h200_trt')!;
    const [throughputPoint] = groupTrendRows(prepared, {
      ...options,
      requestedMetrics: ['tpPerGpu'],
    })
      .get('2026-03-01')!
      .get('h200_trt')!;

    expect(costPoint.costh).toBeDefined();
    expect(throughputPoint.costh).toBeUndefined();
  });
});

const revenuePoint = (
  interactivity: number,
  throughput: number,
  cacheHitRate?: number,
  benchmark_type = 'single_turn',
) =>
  rowToLightweightPoint(
    makeBenchmarkRow({
      benchmark_type,
      metrics: {
        tput_per_gpu: throughput,
        input_tput_per_gpu: throughput * 0.8,
        output_tput_per_gpu: throughput * 0.2,
        median_intvty: interactivity,
        p90_itl: 1 / interactivity,
        ...(cacheHitRate === undefined ? {} : { server_gpu_cache_hit_rate: cacheHitRate }),
      },
    }),
    ['tokenRevenuePerGpuHour', 'tpPerGpu'],
  )!;

const agenticRevenueAt30 = (cacheHitRate?: number) =>
  interpolateMetricAtInteractivity(
    [
      revenuePoint(20, 800, 0.8, 'agentic_traces'),
      revenuePoint(40, 600, cacheHitRate, 'agentic_traces'),
    ],
    30,
    'tokenRevenuePerGpuHour',
    NORMALIZED_TOKEN_REVENUE_PRICING,
  );

describe('cache-aware token revenue interpolation', () => {
  it('interpolates throughput, token share, and cache hit before pricing dollars', () => {
    const cacheAware = [revenuePoint(20, 800, 0.8), revenuePoint(40, 600, 0.9)];
    const uncached = [revenuePoint(20, 800), revenuePoint(40, 600)];

    const cachedRevenue = interpolateMetricAtInteractivity(
      cacheAware,
      30,
      'tokenRevenuePerGpuHour',
      NORMALIZED_TOKEN_REVENUE_PRICING,
    );
    const uncachedRevenue = interpolateMetricAtInteractivity(
      uncached,
      30,
      'tokenRevenuePerGpuHour',
      NORMALIZED_TOKEN_REVENUE_PRICING,
    );

    expect(cachedRevenue).not.toBeNull();
    expect(uncachedRevenue).not.toBeNull();
    expect(cachedRevenue!).toBeLessThan(uncachedRevenue!);
    expect(cachedRevenue).toBeCloseTo(0.935015625, 10);
  });

  it('leaves out an AgentX sweep when one run has no cache rate', () => {
    expect(agenticRevenueAt30(0.9)).toBeCloseTo(0.935015625, 10);
    expect(agenticRevenueAt30()).toBeNull();
  });

  it('prices one-price revenue without a token mix', () => {
    const point = rowToLightweightPoint(makeBenchmarkRow({ isl: null, osl: null }), [
      'tokenRevenuePerGpuHour',
    ])!;
    expect(point.tokenRevenuePerGpuHour?.y).toBeCloseTo(400 * 0.0036, 12);
  });

  it('withholds split-price revenue when a frontier knot has no token mix', () => {
    const unknownMix = rowToLightweightPoint(
      makeBenchmarkRow({ isl: null, osl: null, metrics: { tput_per_gpu: 600, median_intvty: 40 } }),
      ['tokenRevenuePerGpuHour', 'tpPerGpu'],
    )!;
    const points = [revenuePoint(20, 800), unknownMix];
    const split = { source: 'openrouter', inputPerMillion: 1, outputPerMillion: 3 } as const;
    expect(
      interpolateMetricAtInteractivity(points, 30, 'tokenRevenuePerGpuHour', split),
    ).toBeNull();
    expect(
      interpolateMetricAtInteractivity(
        points,
        30,
        'tokenRevenuePerGpuHour',
        NORMALIZED_TOKEN_REVENUE_PRICING,
      ),
    ).toBeCloseTo(interpolateMetricAtInteractivity(points, 30, 'tpPerGpu')! * 0.0036, 10);
  });
});

describe('rowSupportsTrendMetric', () => {
  const julyRubin = (previewSnapshots as unknown as BenchmarkRow[]).find(
    (row) => row.hardware === 'vr200',
  )!;

  it('limits the July Vera Rubin snapshot to output-token trend metrics', () => {
    expect(rowSupportsTrendMetric(julyRubin, 'y_outputTputPerGpu')).toBe(true);
    expect(rowSupportsTrendMetric(julyRubin, 'y_tpPerGpu')).toBe(false);
    expect(rowSupportsTrendMetric(julyRubin, 'y_inputTputPerGpu')).toBe(false);
  });

  it('drops the July Vera Rubin snapshot from total-token trend groups only', () => {
    const options = {
      selectedPrecisions: [julyRubin.precision],
      requestedMetrics: ['tpPerGpu' as const],
    };

    expect(
      groupTrendRowsByDate([julyRubin], { ...options, selectedYAxisMetric: 'y_tpPerGpu' }).size,
    ).toBe(0);
    expect(
      groupTrendRowsByDate([julyRubin], { ...options, selectedYAxisMetric: 'y_outputTputPerGpu' })
        .size,
    ).toBe(1);
  });

  it('leaves a Vera Rubin row that stores total throughput unrestricted', () => {
    const fullRubin = { ...julyRubin, metrics: { ...julyRubin.metrics, tput_per_gpu: 1000 } };

    expect(rowSupportsTrendMetric(fullRubin, 'y_tpPerGpu')).toBe(true);
  });
});

describe('interpolateMetricAtInteractivity', () => {
  it('returns null for empty points', () => {
    expect(interpolateMetricAtInteractivity([], 100, 'tpPerGpu')).toBeNull();
  });

  it('returns null when target is below data range', () => {
    const points = [
      makePoint({ x: 50, tpPerGpu: { y: 800, roof: false } }),
      makePoint({ x: 100, tpPerGpu: { y: 400, roof: false } }),
    ];
    expect(interpolateMetricAtInteractivity(points, 30, 'tpPerGpu')).toBeNull();
  });

  it('reads the best run when only runs past saturation were slower than the target', () => {
    const points = [
      makePoint({ x: 20, tpPerGpu: { y: 500, roof: false } }),
      makePoint({ x: 60, tpPerGpu: { y: 900, roof: false } }),
      makePoint({ x: 90, tpPerGpu: { y: 400, roof: false } }),
    ];
    expect(interpolateMetricAtInteractivity(points, 35, 'tpPerGpu')).toBe(900);
    expect(interpolateMetricAtInteractivity(points.slice(0, 2), 35, 'tpPerGpu')).toBe(900);
    expect(interpolateMetricAtInteractivity(points, 10, 'tpPerGpu')).toBeNull();
  });

  it('returns null when target is above data range', () => {
    const points = [
      makePoint({ x: 50, tpPerGpu: { y: 800, roof: false } }),
      makePoint({ x: 100, tpPerGpu: { y: 400, roof: false } }),
    ];
    expect(interpolateMetricAtInteractivity(points, 150, 'tpPerGpu')).toBeNull();
  });

  it('interpolates throughput at a mid-range interactivity point', () => {
    const points = [
      makePoint({ x: 20, tpPerGpu: { y: 800, roof: false } }),
      makePoint({ x: 40, tpPerGpu: { y: 600, roof: false } }),
      makePoint({ x: 60, tpPerGpu: { y: 400, roof: false } }),
      makePoint({ x: 80, tpPerGpu: { y: 200, roof: false } }),
    ];
    const result = interpolateMetricAtInteractivity(points, 50, 'tpPerGpu');
    expect(result).not.toBeNull();
    expect(result!).toBeGreaterThan(350);
    expect(result!).toBeLessThan(650);
  });

  it('returns exact value at a frontier knot point', () => {
    const points = [
      makePoint({ x: 20, tpPerGpu: { y: 800, roof: false } }),
      makePoint({ x: 40, tpPerGpu: { y: 600, roof: false } }),
      makePoint({ x: 60, tpPerGpu: { y: 400, roof: false } }),
    ];
    const result = interpolateMetricAtInteractivity(points, 40, 'tpPerGpu');
    expect(result).not.toBeNull();
    expect(result!).toBeCloseTo(600, 0);
  });

  it('clamps negative spline overshoots to zero', () => {
    const points = [
      makePoint({ x: 10, tpPerGpu: { y: 100, roof: false }, costh: { y: 0.1, roof: false } }),
      makePoint({ x: 20, tpPerGpu: { y: 50, roof: false }, costh: { y: 0.05, roof: false } }),
      makePoint({ x: 30, tpPerGpu: { y: 10, roof: false }, costh: { y: 0.01, roof: false } }),
    ];
    const result = interpolateMetricAtInteractivity(points, 25, 'costh');
    expect(result).not.toBeNull();
    expect(result!).toBeGreaterThanOrEqual(0);
  });

  it('uses the matching output-throughput Pareto knots for output tokens per dollar', () => {
    const points = [
      makePoint({
        x: 20,
        tpPerGpu: { y: 1000, roof: false },
        outputTputPerGpu: { y: 100, roof: false },
        outputTokensPerDollarH: { y: 100_000, roof: false },
      }),
      makePoint({
        x: 40,
        tpPerGpu: { y: 800, roof: false },
        outputTputPerGpu: { y: 700, roof: false },
        outputTokensPerDollarH: { y: 700_000, roof: false },
      }),
      makePoint({
        x: 60,
        tpPerGpu: { y: 900, roof: false },
        outputTputPerGpu: { y: 500, roof: false },
        outputTokensPerDollarH: { y: 500_000, roof: false },
      }),
    ];

    expect(interpolateMetricAtInteractivity(points, 50, 'outputTokensPerDollarH')).toBeCloseTo(
      581_250,
      0,
    );
  });

  it('uses the matching input-throughput Pareto knots for input tokens per dollar', () => {
    const points = [
      makePoint({
        x: 20,
        tpPerGpu: { y: 1000, roof: false },
        inputTputPerGpu: { y: 100, roof: false },
        inputTokensPerDollarH: { y: 200_000, roof: false },
      }),
      makePoint({
        x: 40,
        tpPerGpu: { y: 800, roof: false },
        inputTputPerGpu: { y: 700, roof: false },
        inputTokensPerDollarH: { y: 1_400_000, roof: false },
      }),
      makePoint({
        x: 60,
        tpPerGpu: { y: 900, roof: false },
        inputTputPerGpu: { y: 500, roof: false },
        inputTokensPerDollarH: { y: 1_000_000, roof: false },
      }),
    ];

    expect(interpolateMetricAtInteractivity(points, 50, 'inputTokensPerDollarH')).toBeCloseTo(
      1_162_500,
      0,
    );
  });

  it('keeps infrastructure total tokens per dollar proportional to total throughput', () => {
    const points = [
      makePoint({
        x: 20,
        tpPerGpu: { y: 800, roof: false },
        tokensPerDollarH: { y: 2_000_000, roof: false },
      }),
      makePoint({
        x: 60,
        tpPerGpu: { y: 400, roof: false },
        tokensPerDollarH: { y: 1_000_000, roof: false },
      }),
    ];

    const throughput = interpolateMetricAtInteractivity(points, 40, 'tpPerGpu');
    const purchasingPower = interpolateMetricAtInteractivity(points, 40, 'tokensPerDollarH');
    expect(purchasingPower).toBeCloseTo(throughput! * 2_500, 10);
  });

  it('filters dominated points via Pareto front', () => {
    const points = [
      makePoint({ x: 20, tpPerGpu: { y: 800, roof: false } }),
      makePoint({ x: 30, tpPerGpu: { y: 300, roof: false } }),
      makePoint({ x: 60, tpPerGpu: { y: 400, roof: false } }),
    ];
    const result = interpolateMetricAtInteractivity(points, 40, 'tpPerGpu');
    expect(result).not.toBeNull();
    expect(result!).toBeGreaterThan(400);
    expect(result!).toBeLessThan(800);
  });

  it('handles single point matching target exactly', () => {
    const points = [makePoint({ x: 50, tpPerGpu: { y: 1000, roof: false } })];
    const result = interpolateMetricAtInteractivity(points, 50, 'tpPerGpu');
    expect(result).toBe(1000);
  });

  it('returns null for single point not matching target', () => {
    const points = [makePoint({ x: 50, tpPerGpu: { y: 1000, roof: false } })];
    expect(interpolateMetricAtInteractivity(points, 60, 'tpPerGpu')).toBeNull();
  });

  it('works with tpPerMw metric', () => {
    const points = [
      makePoint({ x: 20, tpPerGpu: { y: 800, roof: false }, tpPerMw: { y: 100, roof: false } }),
      makePoint({ x: 40, tpPerGpu: { y: 600, roof: false }, tpPerMw: { y: 80, roof: false } }),
      makePoint({ x: 60, tpPerGpu: { y: 400, roof: false }, tpPerMw: { y: 60, roof: false } }),
    ];
    const result = interpolateMetricAtInteractivity(points, 30, 'tpPerMw');
    expect(result).not.toBeNull();
    expect(result!).toBeGreaterThan(70);
    expect(result!).toBeLessThan(100);
  });

  it('works with energy metric (jTotal)', () => {
    const points = [
      makePoint({
        x: 20,
        tpPerGpu: { y: 800, roof: false },
        jTotal: { y: 2.5, roof: false },
      }),
      makePoint({
        x: 40,
        tpPerGpu: { y: 600, roof: false },
        jTotal: { y: 3, roof: false },
      }),
      makePoint({
        x: 60,
        tpPerGpu: { y: 400, roof: false },
        jTotal: { y: 4, roof: false },
      }),
    ];
    const result = interpolateMetricAtInteractivity(points, 30, 'jTotal');
    expect(result).not.toBeNull();
    expect(result!).toBeGreaterThan(2);
    expect(result!).toBeLessThan(3.5);
  });

  it.each([
    'measuredJPerSuccessfulQuery',
    'measuredWhPerSuccessfulQuery',
    'measuredPowerPercentTdp',
  ] as const)('interpolates the derived measured metric %s', (metricKey) => {
    const points = [
      makePoint({
        x: 20,
        tpPerGpu: { y: 800, roof: false },
        [metricKey]: { y: 80, roof: false },
      }),
      makePoint({
        x: 60,
        tpPerGpu: { y: 400, roof: false },
        [metricKey]: { y: 40, roof: false },
      }),
    ];

    const result = interpolateMetricAtInteractivity(points, 40, metricKey);
    expect(result).not.toBeNull();
    expect(result!).toBeGreaterThan(40);
    expect(result!).toBeLessThan(80);
  });

  it('returns null when metric field is missing from data points', () => {
    const points = [
      makePoint({ x: 20, tpPerGpu: { y: 800, roof: false } }),
      makePoint({ x: 40, tpPerGpu: { y: 600, roof: false } }),
    ];
    const result = interpolateMetricAtInteractivity(points, 30, 'jOutput');
    expect(result).toBeNull();
  });

  it('returns null when a frontier point lacks the metric', () => {
    const points = [
      makePoint({ x: 20, tpPerGpu: { y: 800, roof: false }, tpPerMw: { y: 40, roof: false } }),
      makePoint({ x: 60, tpPerGpu: { y: 400, roof: false }, tpPerMw: undefined }),
    ];
    expect(interpolateMetricAtInteractivity(points, 40, 'tpPerMw')).toBeNull();
  });

  it('returns null when a frontier point lacks the throughput a cost is derived from', () => {
    const points = [
      makePoint({
        x: 20,
        tpPerGpu: { y: 800, roof: false },
        outputTputPerGpu: { y: 700, roof: false },
        costhOutput: { y: 1, roof: false },
      }),
      makePoint({ x: 60, tpPerGpu: { y: 400, roof: false }, costhOutput: { y: 2, roof: false } }),
    ];
    expect(interpolateMetricAtInteractivity(points, 40, 'costhOutput')).toBeNull();
  });

  it('handles two frontier points at close x values', () => {
    const points = [
      makePoint({ x: 50, tpPerGpu: { y: 900, roof: false } }),
      makePoint({ x: 50.001, tpPerGpu: { y: 800, roof: false } }),
      makePoint({ x: 100, tpPerGpu: { y: 400, roof: false } }),
    ];
    const result = interpolateMetricAtInteractivity(points, 75, 'tpPerGpu');
    expect(result).not.toBeNull();
    expect(result!).toBeGreaterThan(300);
    expect(result!).toBeLessThan(900);
  });

  it('works with outputTputPerGpu metric', () => {
    const points = [
      makePoint({
        x: 20,
        tpPerGpu: { y: 800, roof: false },
        outputTputPerGpu: { y: 700, roof: false },
      }),
      makePoint({
        x: 60,
        tpPerGpu: { y: 400, roof: false },
        outputTputPerGpu: { y: 350, roof: false },
      }),
    ];
    const result = interpolateMetricAtInteractivity(points, 40, 'outputTputPerGpu');
    expect(result).not.toBeNull();
    expect(result!).toBeGreaterThan(300);
    expect(result!).toBeLessThan(700);
  });

  it('keeps token revenue proportional to the interpolated total throughput', () => {
    const points = [
      makePoint({
        x: 20,
        tpPerGpu: { y: 800, roof: false },
        tokenRevenuePerGpuHour: { y: 2.88, roof: false },
      }),
      makePoint({
        x: 60,
        tpPerGpu: { y: 400, roof: false },
        tokenRevenuePerGpuHour: { y: 1.44, roof: false },
      }),
    ];

    const throughput = interpolateMetricAtInteractivity(points, 40, 'tpPerGpu');
    const revenue = interpolateMetricAtInteractivity(points, 40, 'tokenRevenuePerGpuHour');
    expect(revenue).toBeCloseTo(throughput! * 0.0036, 10);
  });

  it('returns exact boundary value at the lowest frontier x', () => {
    const points = [
      makePoint({ x: 10, tpPerGpu: { y: 1000, roof: false } }),
      makePoint({ x: 50, tpPerGpu: { y: 500, roof: false } }),
      makePoint({ x: 100, tpPerGpu: { y: 200, roof: false } }),
    ];
    const result = interpolateMetricAtInteractivity(points, 10, 'tpPerGpu');
    expect(result).not.toBeNull();
    expect(result!).toBeCloseTo(1000, 0);
  });

  it('returns exact boundary value at the highest frontier x', () => {
    const points = [
      makePoint({ x: 10, tpPerGpu: { y: 1000, roof: false } }),
      makePoint({ x: 50, tpPerGpu: { y: 500, roof: false } }),
      makePoint({ x: 100, tpPerGpu: { y: 200, roof: false } }),
    ];
    const result = interpolateMetricAtInteractivity(points, 100, 'tpPerGpu');
    expect(result).not.toBeNull();
    expect(result!).toBeCloseTo(200, 0);
  });
});

describe('trendMetricDependencies', () => {
  it('selects only the metric and matching throughput needed by reciprocal formulas', () => {
    expect(trendMetricDependencies('costhOutput')).toEqual([
      'tpPerGpu',
      'costhOutput',
      'outputTputPerGpu',
    ]);
  });

  it('loads total throughput with infrastructure purchasing power', () => {
    expect(trendMetricDependencies('tokensPerDollarH')).toEqual(['tpPerGpu', 'tokensPerDollarH']);
  });

  it('does not route custom user metrics through benchmark-derived history fields', () => {
    expect(trendMetricDependencies('costUser')).toEqual(['tpPerGpu']);
  });
});

function trendLinesAt15(rows: BenchmarkRow[]) {
  return buildTrendLines(
    groupTrendRowsByDate(rows, {
      selectedPrecisions: ['fp8'],
      selectedYAxisMetric: 'y_tpPerGpu',
      requestedMetrics: trendMetricDependencies('tpPerGpu'),
    }),
    { targetInteractivity: 15, trendMetricKey: 'tpPerGpu' },
  ).trendLines;
}

function costhOutputWaterfallEligibility(rows: BenchmarkRow[]): (boolean | undefined)[] {
  return [
    ...buildTrendLines(
      groupTrendRowsByDate(rows, {
        selectedPrecisions: ['fp8'],
        selectedYAxisMetric: 'y_costhOutput',
        requestedMetrics: trendMetricDependencies('costhOutput'),
      }),
      { targetInteractivity: 15, trendMetricKey: 'costhOutput' },
    ).trendLines.values(),
  ].flatMap((line) => line.map((point) => point.waterfallEligible));
}

function targetAndLines(measured: Record<string, number[]>, shown = Object.keys(measured)) {
  const rows = Object.entries(measured).flatMap(([hardware, interactivities]) =>
    interactivities.map((median_intvty, i) =>
      makeBenchmarkRow({
        hardware,
        conc: 2 ** (9 - i),
        metrics: { tput_per_gpu: 900 - i * 100, median_intvty },
      }),
    ),
  );
  const curves = buildTrendCurves(
    groupTrendRowsByDate(rows, {
      selectedPrecisions: ['fp8'],
      selectedYAxisMetric: 'y_tpPerGpu',
      requestedMetrics: trendMetricDependencies('tpPerGpu'),
    }),
    { trendMetricKey: 'tpPerGpu' },
  );
  const target = defaultTrendTarget(curves, 35, new Set(shown.map((hw) => `${hw}_trt`)));
  return [target, evaluateTrendCurves(curves, { targetInteractivity: target }).trendLines.size];
}

describe('defaultTrendTarget', () => {
  it('keeps the usual target while any line covers it', () => {
    expect(targetAndLines({ h100: [30, 60], h200: [50, 90], b200: [50, 90] })).toEqual([35, 1]);
  });

  it('opens where the most lines have data, as near the usual target as possible', () => {
    expect(targetAndLines({ h100: [43.6, 80], h200: [60.2, 200], b200: [61.4, 200] })).toEqual([
      62, 3,
    ]);
    expect(targetAndLines({ h100: [5, 20.7], h200: [8, 25.3] })).toEqual([20, 2]);
  });

  it('opens where a shown line has data although a hidden one covers the usual target', () => {
    expect(targetAndLines({ h100: [30, 45], h200: [50, 90] }, ['h200'])).toEqual([50, 1]);
  });

  it('opens on the exact measurement when no whole number was measured', () => {
    expect(targetAndLines({ b200: [269.54] })).toEqual([269.54, 1]);
  });
});

describe('buildTrendLines', () => {
  const RUN = 'https://github.com/SemiAnalysisAI/InferenceX/actions/runs/123';
  const sweep = (date: string) => [
    makeBenchmarkRow({ date, conc: 64, run_url: `${RUN}/attempts/1` }),
    makeBenchmarkRow({
      date,
      conc: 128,
      run_url: `${RUN}/attempts/2`,
      metrics: { tput_per_gpu: 600, median_intvty: 10 },
    }),
  ];

  it('orders each line by date whatever order the rows arrive in', () => {
    const [line] = trendLinesAt15([
      ...sweep('2026-03-05'),
      ...sweep('2026-03-01'),
      ...sweep('2026-03-03'),
    ]).values();

    expect(line.map((point) => point.date)).toEqual(['2026-03-01', '2026-03-03', '2026-03-05']);
  });

  it('lists a run once, with the source of its last frontier point', () => {
    const [line] = trendLinesAt15(sweep('2026-03-01')).values();

    expect(line[0].sources).toEqual([
      expect.objectContaining({ runId: 123, runUrl: `${RUN}/attempts/1` }),
    ]);
  });

  it('orders lines by their first bucket with a value, in the order the rows list dates', () => {
    const early = sweep('2026-03-01');
    const earlyH100 = early.map((row) => ({ ...row, hardware: 'h100' }));
    const lateH100 = sweep('2026-03-05').map((row) => ({ ...row, hardware: 'h100' }));
    const outOfRange = makeBenchmarkRow({
      date: '2026-03-05',
      hardware: 'h100',
      metrics: { tput_per_gpu: 400, median_intvty: 50 },
    });

    expect([...trendLinesAt15([...lateH100, ...early, ...earlyH100]).keys()]).toEqual([
      'h100_trt',
      'h200_trt',
    ]);
    expect([...trendLinesAt15([outOfRange, ...early, ...earlyH100]).keys()]).toEqual([
      'h200_trt',
      'h100_trt',
    ]);
  });

  it('keeps output-metric points from legacy rows out of the waterfall', () => {
    const legacy = sweep('2026-03-01');
    const measured = legacy.map((row) => ({
      ...row,
      metrics: { ...row.metrics, output_tput_per_gpu: row.metrics.tput_per_gpu },
    }));

    expect(costhOutputWaterfallEligibility(legacy)).toEqual([false]);
    expect(costhOutputWaterfallEligibility(measured)).toEqual([true]);
  });
});
