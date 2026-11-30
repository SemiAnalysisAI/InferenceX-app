import { NextRequest } from 'next/server';
import { afterEach, beforeEach, describe, expect, it, vi, mock } from 'bun:test';
import { stubEnv, stubGlobal, unstubAllEnvs, unstubAllGlobals } from '@/test/helpers';

import type { GpuMetricSeries } from '@semianalysisai/inferencex-db/queries/gpu-metrics';
import { storedPowerSeries } from '@semianalysisai/inferencex-db/power-series/stored-power-series';
import type { GpuPowerSeries } from '@/components/gpu-power/power-series';
import { parseCsvData } from '@/components/gpu-power/types';
import {
  allGpuPool,
  summarizeTraceWindow,
  tracePools,
} from '@/components/inference/utils/powerTimeline';
import { loadSwingStatsFromSeries } from '@/lib/power/load-swing-stats';

const { readRun, readPrecomputed } = {
  readRun: vi.fn(),
  readPrecomputed: vi.fn(),
};
mock.module('@semianalysisai/inferencex-db/connection', () => ({
  getDb: () => ({}),
}));
mock.module('@semianalysisai/inferencex-db/queries/gpu-metrics', () => ({
  getGpuMetricsForRun: readRun,
}));
mock.module('@semianalysisai/inferencex-db/queries/gpu-power-series', () => ({
  getPrecomputedPowerSeries: readPrecomputed,
}));

import { GET, POST } from './route';

const RUN_ID = '12345';
const RUN_URL = `https://github.com/SemiAnalysisAI/InferenceX/actions/runs/${RUN_ID}`;
const NAME_A = 'dsr1_conc32_b200';
const NAME_B = 'dsr1_conc64_b200';
const source = (name: string) => `power_validation_${name}.json`;
const csvName = (name: string) => `gpu_metrics_${name}`;
const SOURCE_A = source(NAME_A);
const SOURCE_B = source(NAME_B);
const START = Date.parse('2026-03-01T00:00:00Z') / 1000;
const workflowRun = {
  id: 1,
  githubRunId: Number(RUN_ID),
  runAttempt: 1,
  name: 'Run Sweep',
  date: '2026-03-01',
  htmlUrl: RUN_URL,
  headBranch: 'main',
  headSha: 'abc123',
  conclusion: 'success',
  status: 'completed',
  createdAt: '2026-03-01T00:00:00Z',
};

function csv(power: number): string {
  return [
    'timestamp, index, power.draw [W], temperature.gpu, clocks.current.sm [MHz], clocks.current.memory [MHz], utilization.gpu [%], utilization.memory [%]',
    `2026/03/01 00:00:00.000, 0, ${power} W, 65, 1500 MHz, 2000 MHz, 95 %, 80 %`,
    `2026/03/01 00:00:01.000, 0, ${power + 10} W, 65, 1500 MHz, 2000 MHz, 95 %, 80 %`,
  ].join('\n');
}

function stored(name: string, power = 100): GpuMetricSeries {
  return {
    id: 1,
    artifactName: csvName(name),
    fileName: 'gpu_metrics.csv',
    vendor: 'nvidia',
    sampleIntervalS: 1,
    sampleCount: 2,
    gpuCount: 1,
    startedAt: '2026-03-01T00:00:00Z',
    endedAt: '2026-03-01T00:00:01Z',
    sidecars: {
      seriesInventory: [{ fileName: 'gpu_metrics.csv', sampleCount: 2 }],
    },
    stats: [],
    data: parseCsvData(csv(power)).map((row, index) => ({
      ...row,
      timestamp: new Date((START + index) * 1000).toISOString(),
    })),
  };
}

function request(
  body: unknown,
  query: Record<string, string> = {},
  headers: Record<string, string> = {},
): NextRequest {
  const params = new URLSearchParams({
    runId: RUN_ID,
    series: 'power',
    prefix: 'dsr1_',
    ...query,
  });
  return new NextRequest(`http://localhost/api/gpu-metrics?${params}`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', ...headers },
    body: JSON.stringify(body),
  });
}

beforeEach(() => {
  const series = [stored(NAME_A), stored(NAME_B, 300)];
  readRun.mockReset().mockResolvedValue({ workflowRun, series });
  readPrecomputed.mockReset().mockResolvedValue({ workflowRun, series: storedPowerSeries(series) });
  stubEnv('DATABASE_READONLY_URL', 'postgresql://readonly.example.test/test');
  stubEnv('GITHUB_TOKEN', 'test-token');
  stubGlobal('fetch', vi.fn().mockRejectedValue(new Error('Unexpected GitHub request')));
  vi.spyOn(console, 'error').mockImplementation(() => {});
});

afterEach(() => {
  unstubAllEnvs();
  unstubAllGlobals();
  vi.restoreAllMocks();
});

describe('precomputed power series', () => {
  it('serves stored series without reading samples, scoped like the samples path', async () => {
    const response = await POST(request({ sources: [SOURCE_A] }));
    expect(response.status).toBe(200);
    expect(readPrecomputed).toHaveBeenCalledWith({}, Number(RUN_ID), {
      prefix: 'dsr1_',
      sourceResults: [NAME_A],
    });
    expect(readRun).not.toHaveBeenCalled();
    const body = await response.json();
    expect(body.source).toBe('database');
    expect(body.series.map((entry: { artifact: string }) => entry.artifact)).toEqual([
      csvName(NAME_A),
    ]);
    expect(body.sourceCoverage).toEqual({ status: 'complete', missingSources: [] });
  });

  it('answers exactly what bucketing the stored samples answers', async () => {
    const sources = { sources: [SOURCE_A, SOURCE_B, source('dsr1_conc128_b200')] };
    const precomputedResponse = await POST(request(sources));
    const precomputed = await precomputedResponse.json();
    readPrecomputed.mockResolvedValue(null);
    const samplesResponse = await POST(request(sources));
    const fromSamples = await samplesResponse.json();
    expect(readRun).toHaveBeenCalledTimes(1);
    expect(precomputed).toEqual(fromSamples);
    expect(precomputed.sourceCoverage.status).toBe('incomplete');
  });

  it('falls back to the samples when the precomputed read fails', async () => {
    readPrecomputed.mockRejectedValue(new Error('relation "gpu_power_series" does not exist'));
    const response = await POST(request({ sources: [SOURCE_B] }));
    expect(response.status).toBe(200);
    expect(readRun).toHaveBeenCalledTimes(1);
    const body = await response.json();
    expect(body.series).toHaveLength(1);
  });

  it('is not consulted for the raw metrics view', async () => {
    const params = new URLSearchParams({ runId: RUN_ID, prefix: 'dsr1_' });
    const response = await GET(new NextRequest(`http://localhost/api/gpu-metrics?${params}`));
    expect(response.status).toBe(200);
    expect(readPrecomputed).not.toHaveBeenCalled();
  });
});

/** The series of a successful response. */
async function seriesOf(response: Response) {
  expect(response.status).toBe(200);
  const body = await response.json();
  return body.series;
}

describe('series=power&bucketSeconds projection', () => {
  // Two GPUs, one per worker role. Seconds 0-4 hold a one-second spike (GPU 0) and dip (GPU 1),
  // GPU 1 stops reporting at 5 s, nothing is recorded from 7 s to 17 s, and one reading is negative.
  const EDGE: GpuPowerSeries = {
    artifact: csvName(NAME_A),
    startMs: START * 1000,
    bucketSeconds: 1,
    gpus: [0, 1],
    t: [0.4, 1.4, 2.4, 3.4, 4.4, 5.4, 6.4, 17.4, 20.4, 21.4, 22.4],
    power: [
      [100, 100, 900, 100, 100, 200, 201, -5, 300, 301, 301],
      [400, 400, 400, 10, 400, null, null, 50, null, null, null],
    ],
    devices: [
      { id: 'a/0', role: 'prefill' },
      { id: 'a/1', role: 'decode' },
    ],
  };
  const WINDOW: [number, number] = [START + 1, START + 6.5];
  const SOURCES = { sources: [SOURCE_A] };
  const WINDOWED = { ...SOURCES, windows: { [SOURCE_A]: WINDOW } };
  const bucketed = { bucketSeconds: '5' };

  beforeEach(() => {
    readPrecomputed.mockResolvedValue({ workflowRun, series: [EDGE] });
  });

  it('leaves the one-second response untouched when bucketSeconds is absent', async () => {
    const response = await POST(request(SOURCES));
    expect(await response.text()).toBe(
      JSON.stringify({
        source: 'database',
        runInfo: {
          id: Number(RUN_ID),
          name: 'Run Sweep',
          branch: 'main',
          sha: 'abc123',
          createdAt: '2026-03-01T00:00:00Z',
          url: RUN_URL,
          conclusion: 'success',
          status: 'completed',
        },
        series: [EDGE],
        sourceCoverage: { status: 'complete', missingSources: [] },
      }),
    );
    expect(response.headers.get('Cache-Control')).toBe('no-store');
    expect(response.headers.has('ETag')).toBe(false);
  });

  it('buckets by time, keeps each bucket’s one-second range and invents no reading', async () => {
    const response = await POST(request(SOURCES, bucketed));
    expect(response.headers.get('Cache-Control')).toBe('no-store');
    const [series] = await seriesOf(response);
    expect(series).toMatchObject({
      artifact: EDGE.artifact,
      startMs: EDGE.startMs,
      bucketSeconds: 5,
      gpus: [0, 1],
      devices: EDGE.devices,
      // Buckets start at 0, 5, 15 and 20 s; the empty 10-15 s bucket has no column.
      t: [0.4, 5.4, 17.4, 20.4],
      power: [
        [260, 200.5, -5, 300.667],
        [322, null, 50, null],
      ],
      range: {
        all: { min: [10, 200, -5, 300], max: [900, 201, 50, 301] },
        prefill: { min: [100, 200, -5, 300], max: [900, 201, -5, 301] },
        decode: { min: [10, null, 50, null], max: [400, null, 50, null] },
      },
    });
  });

  it('returns a series no finer than it is stored, down to an empty one', async () => {
    const single = { ...EDGE, t: [3.4], power: [[100], [10]] };
    const empty = { ...EDGE, t: [], power: [[], []] };
    readPrecomputed.mockResolvedValue({ workflowRun, series: [EDGE, single, empty] });
    const series = await seriesOf(await POST(request(SOURCES, { bucketSeconds: '1' })));
    expect(series.map(({ t, power }: GpuPowerSeries) => [t, power])).toEqual(
      [EDGE, single, empty].map(({ t, power }) => [t, power]),
    );
    expect(series[0].bucketSeconds).toBe(1);
    expect(series[1].range.all).toEqual({ min: [10], max: [100] });
    expect(series[2].range.all).toEqual({ min: [], max: [] });
    expect(series[2].stats.loadSwing).toBeNull();
  });

  it('orders columns by time whatever order they are stored in', async () => {
    const [expected] = await seriesOf(await POST(request(SOURCES, bucketed)));
    const order = [7, 2, 10, 0, 5, 9, 3, 1, 8, 6, 4];
    readPrecomputed.mockResolvedValue({
      workflowRun,
      series: [
        {
          ...EDGE,
          t: order.map((column) => EDGE.t[column]),
          power: EDGE.power.map((row) => order.map((column) => row[column])),
        },
      ],
    });
    const [shuffled] = await seriesOf(await POST(request(SOURCES, bucketed)));
    expect(shuffled).toMatchObject({
      t: expected.t,
      power: expected.power,
      range: expected.range,
    });
  });

  it('reports the statistics the timeline computes from the one-second series', async () => {
    const [full] = await seriesOf(await POST(request(SOURCES)));
    for (const window of [WINDOW, null]) {
      const [{ stats }] = await seriesOf(
        await POST(request(window ? WINDOWED : SOURCES, bucketed)),
      );
      const trace = {
        series: full,
        windowStartMs: window ? window[0] * 1000 : null,
        windowEndMs: window ? window[1] * 1000 : null,
      };
      expect(stats).toEqual({
        window,
        pools: summarizeTraceWindow(trace, [allGpuPool(full), ...tracePools(full)]).pools,
        loadSwing: loadSwingStatsFromSeries(full, trace.windowStartMs, trace.windowEndMs),
      });
    }
    // The 900 W second sits inside the window; its 5-second mean does not reach it.
    const [windowed] = await seriesOf(await POST(request(WINDOWED, bucketed)));
    expect(windowed.stats.pools).toEqual([
      { role: 'all', gpuCount: 2, peakWatts: 1300 },
      { role: 'prefill', gpuCount: 1, peakWatts: 900 },
      { role: 'decode', gpuCount: 1, peakWatts: 400 },
    ]);
  });

  it('answers GET with the same projection and no window statistics', async () => {
    const params = new URLSearchParams({ runId: RUN_ID, series: 'power', ...bucketed });
    const response = await GET(new NextRequest(`http://localhost/api/gpu-metrics?${params}`));
    const body = await response.json();
    expect(body.series[0].t).toEqual([0.4, 5.4, 17.4, 20.4]);
    expect(body.series[0].stats.window).toBeNull();
    expect(body.series[0].stats.loadSwing.mean).toBeNull();
    expect(body.sourceCoverage.status).toBe('unknown');
  });

  it('keeps reporting sources the run does not hold', async () => {
    readPrecomputed.mockResolvedValue({ workflowRun, series: [] });
    const response = await POST(request({ sources: [SOURCE_B] }, bucketed));
    expect(await response.json()).toMatchObject({
      series: [],
      sourceCoverage: { status: 'incomplete', missingSources: [SOURCE_B] },
    });
  });

  it('rejects a bucket width that is not an integer from 1 to 3600', async () => {
    for (const value of ['0', '-5', '2.5', '5s', '1e2', '05', ' 5', '', '3601', '99999']) {
      const response = await POST(request(SOURCES, { bucketSeconds: value }));
      expect([value, response.status]).toEqual([value, 400]);
      expect(await response.json()).toEqual({
        error: 'bucketSeconds must be an integer from 1 to 3600 and requires series=power',
      });
    }
    const raw = new URLSearchParams({ runId: RUN_ID, bucketSeconds: '5' });
    const rawResponse = await GET(new NextRequest(`http://localhost/api/gpu-metrics?${raw}`));
    expect(rawResponse.status).toBe(400);
    expect(readPrecomputed).not.toHaveBeenCalled();
    expect(readRun).not.toHaveBeenCalled();
  });

  it('rejects windows that are malformed, name another source or lack bucketSeconds', async () => {
    const invalid: unknown[] = [
      [],
      'all',
      { [SOURCE_B]: WINDOW },
      { [SOURCE_A]: [WINDOW[1], WINDOW[0]] },
      { [SOURCE_A]: [WINDOW[0], WINDOW[0]] },
      { [SOURCE_A]: [String(WINDOW[0]), WINDOW[1]] },
      { [SOURCE_A]: [WINDOW[0], WINDOW[1], 0] },
      { [SOURCE_A]: null },
    ];
    for (const windows of invalid) {
      const response = await POST(request({ ...SOURCES, windows }, bucketed));
      expect([windows, response.status]).toEqual([windows, 400]);
    }
    const unbucketed = await POST(request(WINDOWED));
    expect(unbucketed.status).toBe(400);
    expect(await unbucketed.json()).toEqual({
      error:
        'windows requires bucketSeconds and must map requested sources to [startUnix, endUnix] with endUnix after startUnix',
    });
    expect(readPrecomputed).not.toHaveBeenCalled();
  });

  it('answers 304 only while a fresh read yields the same bytes', async () => {
    const first = await POST(request(WINDOWED, bucketed));
    const etag = first.headers.get('ETag')!;
    expect(etag).toMatch(/^"[\w-]+"$/u);

    for (const held of [etag, `W/${etag}`]) {
      const unchanged = await POST(request(WINDOWED, bucketed, { 'If-None-Match': held }));
      expect(unchanged.status).toBe(304);
      expect(await unchanged.text()).toBe('');
      expect(unchanged.headers.get('Cache-Control')).toBe('no-store');
    }
    // Another window is another answer, so the tag of the first does not match it.
    const otherWindow = await POST(request(SOURCES, bucketed, { 'If-None-Match': etag }));
    expect(otherWindow.status).toBe(200);

    // A re-ingest that changes one reading inside a bucket.
    readPrecomputed.mockResolvedValue({
      workflowRun,
      series: [{ ...EDGE, power: [EDGE.power[0].with(1, 101), EDGE.power[1]] }],
    });
    const reingested = await POST(request(WINDOWED, bucketed, { 'If-None-Match': etag }));
    expect(reingested.headers.get('ETag')).not.toBe(etag);
    const [series] = await seriesOf(reingested);
    expect(series.power[0][0]).toBe(260.2);
    // Every conditional request read the stored series again.
    expect(readPrecomputed).toHaveBeenCalledTimes(5);
  });
});
