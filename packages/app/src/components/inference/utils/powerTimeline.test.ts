import { describe, expect, it } from 'bun:test';

import {
  bucketPowerSeries,
  bucketTimeMs,
  meanPowerAt,
  type GpuPowerSeries,
} from '@/components/gpu-power/power-series';
import type { InferenceData } from '@/components/inference/types';
import { EMPTY_QUICK_FILTERS } from '@/components/inference/utils/quickFilters';
import { projectPowerSeries } from '@/lib/power/power-series-projection';

import {
  planPowerTimelineOpening,
  planPowerTimelineRequests,
  POWER_TIMELINE_BUCKET_SECONDS,
  POWER_TIMELINE_SMOOTH_SECONDS,
  powerTimelineStatus,
  prioritizeRuns,
  rollingMean,
  summarizeTraceWindow,
  tracePools,
  windowPhase,
  type PowerTimelineTrace,
  mostCoveredConcurrency,
} from './powerTimeline';

const RUN_URL = 'https://github.com/SemiAnalysisAI/InferenceX/actions/runs/34716669498';
const NAME_B =
  'qwen3.5_8k1k_fp8_dynamo-sglang_prefill-tp4-pp1-dcp1-pcp1-ep1-dpfalse-nw1_decode-tp4-5b35252b29d80b104d11_sa-bench_isl_8192_osl_1024_conc1_gpus_8_ctx_4_gen_4';

function point(overrides: Partial<InferenceData>): InferenceData {
  return {
    x: 1,
    y: 1,
    hwKey: 'b200_sglang',
    tp: 4,
    conc: 16,
    precision: 'fp8',
    date: '2026-09-12',
    run_url: RUN_URL,
    ...overrides,
  } as InferenceData;
}

describe('summarizeTraceWindow', () => {
  const pooled: PowerTimelineTrace = {
    key: `34716669498:${NAME_B}`,
    point: point({ disagg: true, conc: 4 }),
    runId: '34716669498',
    series: {
      artifact: `power_audit_${NAME_B}`,
      startMs: 1_000_000,
      bucketSeconds: 1,
      gpus: [0, 1, 2, 3],
      t: [10, 11, 12, 13, 14],
      power: [
        [900, 250, 260, 270, 900],
        [900, 250, null, 270, 900],
        [900, 400, 410, 420, 900],
        [900, 400, 410, 420, 900],
      ],
      devices: [
        { id: 'a/0', role: 'prefill' },
        { id: 'a/1', role: 'prefill' },
        { id: 'b/0', role: 'decode' },
        { id: 'b/1', role: 'decode' },
      ],
    },
    windowStartMs: 1_011_000,
    windowEndMs: 1_013_500,
  };

  it('reports window length and each pool’s peak summed bucket inside the window', () => {
    const summary = summarizeTraceWindow(pooled, tracePools(pooled.series));
    expect(summary.windowSeconds).toBe(2.5);
    expect(summary.bucketSeconds).toBe(1);
    expect(summary.pools).toEqual([
      { role: 'prefill', gpuCount: 2, peakWatts: 540 },
      { role: 'decode', gpuCount: 2, peakWatts: 840 },
    ]);
  });

  it('reads a bucketed series’ peaks from its one-second statistics, not its bucket means', () => {
    const window = [pooled.windowStartMs! / 1000, pooled.windowEndMs! / 1000] as const;
    const bucketed = { ...pooled, series: projectPowerSeries(pooled.series, 5, window) };
    expect(bucketed.series.t).toHaveLength(1);
    expect(summarizeTraceWindow(bucketed, tracePools(bucketed.series)).pools).toEqual(
      summarizeTraceWindow(pooled, tracePools(pooled.series)).pools,
    );
  });
});

const smoothedMeanLine = (series: GpuPowerSeries) =>
  rollingMean(
    series.t.map((_, column) => meanPowerAt(series, column)),
    POWER_TIMELINE_SMOOTH_SECONDS / series.bucketSeconds,
  );

const audited = (name: string, bounds: object) =>
  point({ power_audit: { source: `power_validation_${name}.json`, ...bounds } });

describe('POWER_TIMELINE_BUCKET_SECONDS', () => {
  // 20 minutes of two GPUs with a load step, a one-second spike and a one-second dip.
  const seconds = Array.from({ length: 1200 }, (_, second) => second);
  const full: GpuPowerSeries = {
    artifact: 'gpu_metrics_trace',
    startMs: 1_000_000,
    bucketSeconds: 1,
    gpus: [0, 1],
    t: seconds.map((second) => second + 0.537),
    power: [0, 1].map((gpu) =>
      seconds.map((second) => {
        if (second === 400 + gpu) return 1180.25;
        if (second === 800 + gpu) return 61.5;
        const load = second > 300 ? 520 : 210;
        return Math.round((load + 35 * Math.sin(second / (7 + gpu)) + (second % 3)) * 100) / 100;
      }),
    ),
  };
  it('draws the smoothed line through the values the one-second series gives it', () => {
    const bucketed = projectPowerSeries(full, POWER_TIMELINE_BUCKET_SECONDS, null);
    const fullLine = smoothedMeanLine(full);
    const bucketedLine = smoothedMeanLine(bucketed);
    expect(bucketed.t).toHaveLength(1200 / POWER_TIMELINE_BUCKET_SECONDS);
    bucketed.t.forEach((time, bucket) => {
      // Same x as the one-second column the bucket starts at, same smoothed y.
      const column = bucket * POWER_TIMELINE_BUCKET_SECONDS;
      expect(time).toBe(full.t[column]);
      expect(bucketedLine[bucket]).toBeCloseTo(fullLine[column]!, 9);
    });
  });

  it('keeps the spike and the dip in the range of their bucket', () => {
    const bucketed = projectPowerSeries(full, POWER_TIMELINE_BUCKET_SECONDS, null);
    expect(bucketed.range.all.max[400 / POWER_TIMELINE_BUCKET_SECONDS]).toBe(1180.25);
    expect(bucketed.range.all.min[800 / POWER_TIMELINE_BUCKET_SECONDS]).toBe(61.5);
    expect(Math.max(...bucketed.power.flat().map(Number))).toBeLessThan(700);
  });
});

describe('planPowerTimelineRequests', () => {
  it('sends each source’s serving window and none for a point without valid bounds', () => {
    const [request] = planPowerTimelineRequests([
      audited('m_conc8', { window_start_unix: 100.25, window_end_unix: 3700.5 }),
      audited('m_conc4', { window_start_unix: 100.25 }),
      audited('m_conc2', { window_start_unix: 50, window_end_unix: 50 }),
    ]);
    expect(request.sources).toEqual([
      'power_validation_m_conc2.json',
      'power_validation_m_conc4.json',
      'power_validation_m_conc8.json',
    ]);
    expect(request.windows).toEqual({ 'power_validation_m_conc8.json': [100.25, 3700.5] });
  });
});

describe('windowPhase', () => {
  it('classifies each bucket by its samples’ time, not the start of their second', () => {
    const windowStartMs = Date.UTC(2026, 9, 13, 18, 25, 28, 354);
    const rows = [-0.484, 0.516, 1.516, 2.516, 3.516].map((offset, i) => ({
      timestamp: new Date(windowStartMs + offset * 1000).toISOString(),
      index: 0,
      power: 400 + i,
      temperature: 40,
      smClock: 1,
      memClock: 1,
      gpuUtil: 0,
      memUtil: 0,
    }));
    const series = bucketPowerSeries('power_audit_edge', rows)!;
    const trace: PowerTimelineTrace = {
      key: 'edge',
      point: point({}),
      runId: '38460258140',
      series,
      windowStartMs,
      windowEndMs: windowStartMs + 2711,
    };
    expect(series.t.map((_, column) => windowPhase(trace, bucketTimeMs(series, column)))).toEqual([
      'before',
      'window',
      'window',
      'window',
      'after',
    ]);
    expect(bucketTimeMs(series, 1)).toBe(windowStartMs + 516);
  });
});

describe('prioritizeRuns', () => {
  const requests = ['1', '2', '3', '4', '5'].map((runId) => ({
    runId,
    prefix: '',
    sources: [],
    windows: {},
  }));

  it('moves overlay runs ahead of official runs and keeps both orders', () => {
    expect(prioritizeRuns(requests, new Set(['5', '3'])).map((request) => request.runId)).toEqual([
      '3',
      '5',
      '1',
      '2',
      '4',
    ]);
  });
});

const runUrl = (id: number) => `https://github.com/SemiAnalysisAI/InferenceX/actions/runs/${id}`;

describe('planPowerTimelineOpening', () => {
  const traced = (id: number, hwKey: string, conc: number) =>
    point({
      run_url: runUrl(id),
      hwKey,
      conc,
      measuredPowerTimeline: { y: 1, roof: false },
      power_audit: { source: `power_validation_${hwKey}_conc${conc}.json` },
    } as Partial<InferenceData>);
  // Five runs share conc 8; run 1 also ran conc 64, and h200 is not on the legend.
  const rows = [
    traced(1, 'b200', 8),
    traced(1, 'b200', 64),
    traced(2, 'h200', 8),
    traced(3, 'mi355x', 8),
    traced(4, 'gb200', 8),
    traced(5, 'vr200', 8),
    point({ run_url: runUrl(6), hwKey: 'b300', conc: 8 }),
  ];
  const opening = (overrides: Partial<Parameters<typeof planPowerTimelineOpening>[0]>) =>
    planPowerTimelineOpening({
      rows,
      precisions: ['fp8'],
      quickFilters: EMPTY_QUICK_FILTERS,
      shownHwTypes: new Set(['b200', 'mi355x', 'gb200', 'vr200']),
      view: { concurrency: null, focus: null, raw: false },
      focus: null,
      ...overrides,
    });
  const sent = (plan: ReturnType<typeof opening>) =>
    plan.requests.map((request) => [request.runId, request.sources.length]);

  it('opens on the shared load: runs with a visible line first, four at most, bucketed', () => {
    const plan = opening({});
    expect(sent(plan)).toEqual([
      ['1', 1],
      ['3', 1],
      ['4', 1],
      ['5', 1],
    ]);
    expect(plan.bucketSeconds).toBe(POWER_TIMELINE_BUCKET_SECONDS);
  });

  it('keeps every load and puts the focused run first for a point’s power trace', () => {
    expect(sent(opening({ focus: '5:vr200_conc8' }))).toEqual([
      ['5', 1],
      ['1', 2],
      ['3', 1],
      ['4', 1],
    ]);
  });

  it('follows the load, the focus and the raw samples the URL asks for', () => {
    const plan = opening({ view: { concurrency: 64, focus: null, raw: true } });
    expect(sent(plan)).toEqual([['1', 1]]);
    expect(plan.bucketSeconds).toBeNull();
    expect(
      sent(opening({ view: { concurrency: null, focus: '2:h200_conc8', raw: false } }))[0],
    ).toEqual(['2', 1]);
  });

  it('plots only the selected precisions', () => {
    expect(opening({ precisions: ['fp4'] }).requests).toEqual([]);
  });
});

describe('mostCoveredConcurrency', () => {
  it('picks the concurrency shared by the most hardware configs', () => {
    // conc 4 has the most rows (four b200), conc 64 the most distinct configs.
    expect(
      mostCoveredConcurrency([
        { conc: 4, hwKey: 'b200' },
        { conc: 4, hwKey: 'b200' },
        { conc: 4, hwKey: 'b200' },
        { conc: 4, hwKey: 'b200' },
        { conc: 64, hwKey: 'b200' },
        { conc: 64, hwKey: 'mi355x' },
        { conc: 64, hwKey: 'mi355x' },
      ]),
    ).toBe(64);
    // A tie breaks toward the higher load.
    expect(
      mostCoveredConcurrency([
        { conc: 8, hwKey: 'b200' },
        { conc: 32, hwKey: 'h200' },
      ]),
    ).toBe(32);
  });
});

describe('powerTimelineStatus', () => {
  const base = {
    loadingRuns: 0,
    fetchedRuns: 2,
    failedRuns: 0,
    hasAnyArtifact: true,
    visibleTraces: 2,
    missingWindows: 0,
    drawable: true,
  };

  it('shows nothing once lines are drawn and every run has settled', () => {
    expect(powerTimelineStatus(base)).toBeNull();
  });

  it('blocks the plot while nothing is drawable yet, so no placeholder axes show', () => {
    expect(
      powerTimelineStatus({ ...base, loadingRuns: 2, visibleTraces: 0, drawable: false }),
    ).toEqual({ kind: 'loading', runs: 2, blocking: true });
  });

  it('keeps drawn lines visible while further runs are loading', () => {
    expect(powerTimelineStatus({ ...base, loadingRuns: 1 })).toEqual({
      kind: 'loading',
      runs: 1,
      blocking: false,
    });
  });

  it('reports a failure instead of the legend hint when every request failed', () => {
    expect(
      powerTimelineStatus({ ...base, failedRuns: 2, visibleTraces: 0, drawable: false }),
    ).toMatchObject({ kind: 'error', blocking: true });
    expect(
      powerTimelineStatus({ ...base, failedRuns: 1, visibleTraces: 0, drawable: false }),
    ).toMatchObject({ kind: 'empty', reason: 'noTraces' });
  });

  it('prefers the missing-artifact and missing-window explanations', () => {
    expect(
      powerTimelineStatus({ ...base, hasAnyArtifact: false, fetchedRuns: 0, drawable: false }),
    ).toMatchObject({ kind: 'empty', reason: 'noArtifacts' });
    expect(powerTimelineStatus({ ...base, missingWindows: 2, drawable: false })).toEqual({
      kind: 'empty',
      reason: 'missingWindow',
      missing: 2,
      blocking: true,
    });
  });
});
