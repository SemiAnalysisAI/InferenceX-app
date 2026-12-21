import { describe, expect, it } from 'bun:test';
import { withoutMapGroupBy } from '@/test/helpers';

import { bucketPowerSeries, bucketTimeMs } from '@/components/gpu-power/power-series';
import type { InferenceData } from '@/components/inference/types';
import { mixedPoolRatings } from '@/lib/catalog/pool-specs';

import {
  powerTimelineStatus,
  prioritizeRuns,
  traceLanes,
  summarizeTraceWindow,
  traceDistinctions,
  tracePools,
  windowPhase,
  type TraceIdentity,
  type PowerTimelineTrace,
  mostCoveredConcurrency,
  distinctTraceLabelTexts,
  mixedReferenceLines,
  uniqueReferenceLines,
  timelineTdpWatts,
} from './powerTimeline';
import { MIXED_POOLS } from '@/lib/testing/mixed-pools';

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

describe('traceLanes', () => {
  const disagg = {
    power: [[500], [520], [300], [320], [340]],
    devices: [
      { id: 'p/0', role: 'prefill' as const },
      { id: 'p/1', role: 'prefill' as const },
      { id: 'd/0', role: 'decode' as const },
      { id: 'd/1', role: 'decode' as const },
      { id: 'd/2', role: 'decode' as const },
    ],
  };
  const aggregated = { power: [[400], [410]], devices: [{ id: 'g/0' }, { id: 'g/1' }] };

  it.each([
    ['all', disagg, ['lane:all:0,1,2,3,4']],
    ['prefill', disagg, ['lane:prefill:0,1']],
    ['decode', disagg, ['lane:decode:2,3,4']],
    ['split', disagg, ['context:all:0,1,2,3,4', 'lane:prefill:0,1', 'lane:decode:2,3,4']],
    // An aggregated trace has no role pools: one dimmed all-GPU lane under every role.
    ['split', aggregated, ['aggregated:all:0,1']],
  ] as const)('draws the %s lanes', (role, series, lanes) => {
    const shape = traceLanes(series, role).map(
      (lane) => `${lane.kind}:${lane.role}:${lane.rows.join(',')}`,
    );
    expect(shape).toEqual([...lanes]);
  });
});

const identity = (key: string, over: Partial<TraceIdentity> = {}): TraceIdentity => ({
  key,
  gpu: 'H200',
  group: 'c16',
  framework: 'vLLM',
  parallelism: 'TP8',
  gpus: 8,
  ...over,
});

type Parts = Record<string, [framework: boolean, parallelism: string | null, gpus: number | null]>;

describe('traceDistinctions', () => {
  // DeepSeek V4.1 Flash c16 drew two "H200 c16 · aggregated" lines: H200 vLLM at TP8 and TP4.
  const rows: [string, TraceIdentity[], Parts][] = [
    [
      'nothing when the GPU name already tells the traces apart',
      [identity('a'), identity('b', { gpu: 'B300', parallelism: 'TP4' })],
      { a: [false, null, null], b: [false, null, null] },
    ],
    [
      'the framework when two traces share a GPU at one concurrency',
      [identity('a'), identity('b', { framework: 'Dynamo SGLang' })],
      { a: [true, null, null], b: [true, null, null] },
    ],
    [
      'the parallelism when the GPU and framework match',
      [identity('tp8'), identity('tp4', { parallelism: 'TP4', gpus: 4 })],
      { tp8: [false, 'TP8', null], tp4: [false, 'TP4', null] },
    ],
    [
      'parallelism only inside the framework that needs it',
      [
        identity('vllm-tp8'),
        identity('vllm-tp4', { parallelism: 'TP4', gpus: 4 }),
        identity('sglang', { framework: 'SGLang' }),
      ],
      {
        'vllm-tp8': [true, 'TP8', null],
        'vllm-tp4': [true, 'TP4', null],
        sglang: [true, null, null],
      },
    ],
    [
      'the GPU count when framework and parallelism match',
      [identity('a', { gpus: 8 }), identity('b', { gpus: 16 })],
      { a: [false, null, 8], b: [false, null, 16] },
    ],
    [
      'nothing across concurrencies',
      [identity('c16', { framework: 'SGLang' }), identity('c32', { group: 'c32' })],
      { c16: [false, null, null], c32: [false, null, null] },
    ],
  ];
  it('tells traces apart in browsers without Map.groupBy', () => {
    const [, traces] = rows[3];
    expect(withoutMapGroupBy(() => traceDistinctions(traces))).toEqual(traceDistinctions(traces));
  });

  it.each(rows)('adds %s', (_, traces, expected) => {
    const parts = traceDistinctions(traces);
    for (const [key, [framework, parallelism, gpus]] of Object.entries(expected)) {
      expect(parts.get(key)).toEqual({ framework, parallelism, gpus });
    }
  });
});

const poolRows = (count: number) => Array.from({ length: count }, (_, row) => row);

describe('mixed-hardware rated references', () => {
  // 192 B200 prefill chips and 128 SN50 decode chips; the row itself is keyed `sn50`.
  const mixed = { hwKey: 'sn50_vllm', hw: 'sn50', ...MIXED_POOLS };

  it('draws each pool total against its own chip and all chips against the average', () => {
    const lines = mixedReferenceLines(
      mixedPoolRatings(mixed)!,
      {
        pools: [
          { role: 'prefill', rows: poolRows(192) },
          { role: 'decode', rows: poolRows(128) },
          { role: 'all', rows: poolRows(320) },
        ],
      },
      true,
    );
    expect(lines.map((line) => [line.role, line.kind, line.size, line.watts])).toEqual([
      ['prefill', 'tdp', 192, 192_000],
      ['prefill', 'utility', 192, 328_320],
      ['decode', 'tdp', 128, 160_000],
      ['decode', 'utility', 128, 170_240],
      ['all', 'tdp', 320, 352_000],
      ['all', 'utility', 320, 498_560],
    ]);
  });

  it('adds up the pool totals for every chip of an uneven deployment', () => {
    // 8 B200 + 4 SN50: 8 x 1710 + 4 x 1330 = 19,000 W, not 12 x round(1583.33) = 18,996 W.
    const uneven = { ...mixed, num_prefill_gpu: 8, num_decode_gpu: 4 };
    const lines = mixedReferenceLines(
      mixedPoolRatings(uneven)!,
      { pools: [{ role: 'all', rows: poolRows(12) }] },
      true,
    );
    expect(lines.map((line) => [line.kind, line.watts])).toEqual([
      ['tdp', 13_000],
      ['utility', 19_000],
    ]);
  });

  it('draws per-GPU lines per chip, and no utility line unless asked', () => {
    const lines = mixedReferenceLines(
      mixedPoolRatings(mixed)!,
      { roles: ['prefill', 'decode', 'all'] },
      false,
    );
    expect(lines.map((line) => [line.role, line.kind, line.size, line.watts])).toEqual([
      ['prefill', 'tdp', null, 1000],
      ['decode', 'tdp', null, 1250],
      ['all', 'tdp', null, 1100],
    ]);
  });

  it('reads a pool against its own chip and a single-chip row against its key', () => {
    expect(timelineTdpWatts(mixed, 'prefill', 192)).toBe(192_000);
    expect(timelineTdpWatts(mixed, 'decode', 128)).toBe(160_000);
    expect(timelineTdpWatts(mixed, 'all', 320)).toBe(352_000);
    expect(timelineTdpWatts(mixed, 'prefill')).toBe(1000);
    expect(timelineTdpWatts(mixed, 'all')).toBe(1100);
    // One chip type: every pool is the row's own chip, as before.
    const single = { ...mixed, prefill_hw: undefined, decode_hw: undefined };
    expect(timelineTdpWatts(single, 'prefill', 192)).toBe(240_000);
    expect(timelineTdpWatts(single, 'all')).toBe(1250);
    expect(timelineTdpWatts({ hwKey: 'b200_sglang' }, 'decode', 4)).toBe(4000);
    expect(timelineTdpWatts({ hwKey: 'not-a-chip' }, 'all')).toBe(0);
  });
});

describe('distinctTraceLabelTexts', () => {
  it('adds the row\u2019s own hardware to mixed-hardware labels that read the same', () => {
    // Two deployments with B200 prefill pools and different decode chips, same concurrency.
    expect(
      distinctTraceLabelTexts([
        { text: 'B200 c32 · Prefill', own: 'SN50 (vLLM)' },
        { text: 'B200 c32 · Prefill', own: 'GB200 NVL72 (Dynamo)' },
        { text: 'SN50 c32 · Decode', own: 'SN50 (vLLM)' },
      ]),
    ).toEqual([
      'B200 c32 · Prefill (SN50 (vLLM))',
      'B200 c32 · Prefill (GB200 NVL72 (Dynamo))',
      'SN50 c32 · Decode',
    ]);
  });

  it('leaves single-chip labels as they are, also beside a mixed one that matches', () => {
    expect(
      distinctTraceLabelTexts([
        { text: 'B200 c32 · Prefill', own: null },
        { text: 'B200 c32 · Prefill', own: 'SN50 (vLLM)' },
        { text: 'c8' },
        { text: 'c8' },
      ]),
    ).toEqual(['B200 c32 · Prefill', 'B200 c32 · Prefill (SN50 (vLLM))', 'c8', 'c8']);
  });
});

describe('uniqueReferenceLines', () => {
  it('draws a chip shared by a single-chip and a mixed trace once, keeping the first id', () => {
    const lines = [
      { id: 'tdp:b200', kind: 'tdp', label: 'B200 TDP 1000 W', watts: 1000 },
      { id: 'utility:b200', kind: 'utility', label: 'B200 all-in 1710 W', watts: 1.71 * 1000 },
      { id: 'tdp:mixed:B200:prefill:gpu:1000', kind: 'tdp', label: 'B200 TDP 1000 W', watts: 1000 },
      {
        id: 'utility:mixed:B200:prefill:gpu:1710',
        kind: 'utility',
        label: 'B200 all-in 1710 W',
        watts: 1710,
      },
      { id: 'tdp:mixed:SN50:decode:gpu:1250', kind: 'tdp', label: 'SN50 TDP 1250 W', watts: 1250 },
    ];
    expect(uniqueReferenceLines(lines).map((line) => line.id)).toEqual([
      'tdp:b200',
      'utility:b200',
      'tdp:mixed:SN50:decode:gpu:1250',
    ]);
  });

  it('keeps lines that differ in kind, label or watts', () => {
    const lines = [
      { kind: 'tdp', label: 'B200 TDP 1000 W', watts: 1000 },
      { kind: 'utility', label: 'B200 TDP 1000 W', watts: 1000 },
      { kind: 'tdp', label: 'B200 prefill ×4 TDP 4000 W', watts: 4000 },
      { kind: 'tdp', label: 'B200 TDP 1000 W', watts: 1100 },
    ];
    expect(uniqueReferenceLines(lines)).toEqual(lines);
  });
});
