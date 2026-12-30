import { NextRequest } from 'next/server';
import { afterEach, beforeEach, describe, expect, it, vi, mock } from 'bun:test';

import type { GpuPowerSeries } from '@/components/gpu-power/power-series';
import { poolSubsetSeries } from '@/components/inference/utils/powerTimeline';
import { loadSwingStatsFromSeries } from '@/lib/power/load-swing-stats';

const { readRevision, readCached, stored } = {
  readRevision: vi.fn(),
  readCached: vi.fn(),
  stored: vi.fn(),
};

mock.module('@semianalysisai/inferencex-db/connection', () => ({ getDb: () => ({}) }));
mock.module('@semianalysisai/inferencex-db/queries/gpu-metrics-revision', () => ({
  getGpuMetricsPointRevision: readRevision,
}));
mock.module('@semianalysisai/inferencex-db/queries/gpu-metrics', () => ({
  getGpuMetricsForPoint: vi.fn(),
}));
const powerSeries = {
  ...(await import('@semianalysisai/inferencex-db/power-series/stored-power-series')),
};
mock.module('@semianalysisai/inferencex-db/power-series/stored-power-series', () => ({
  ...powerSeries,
  storedPowerSeries: stored,
}));
let model = 'dsr1';
mock.module('@semianalysisai/inferencex-db/queries/benchmark-model', () => ({
  getBenchmarkModel: () => Promise.resolve(model),
}));
mock.module('@/lib/cache/api-cache', () => ({
  cachedQuery: () => readCached,
  cachedJson: (_request: Request, data: unknown) =>
    Response.json(data, { headers: { 'Cache-Control': 'public, max-age=3600' } }),
  cachedText: (data: string, contentType: string) =>
    new Response(data, { headers: { 'Content-Type': contentType } }),
  // ../route imports it. The stats handler uses ../route only for CACHE_KEY_PREFIX.
  notModifiedJson: () => null,
}));

// Imported after mock.module so the route's payload reader is the mocked cachedQuery result.
const { GET } = await import('./route');

const samples = [
  100, 100, 100, 110, 100, 300, 500, 520, 480, 500, 520, 480, 500, 500, 520, 480, 500, 300, 150,
  100,
];
const startMs = 1_700_000_000_000;
const series: GpuPowerSeries = {
  artifact: 'power_audit_sweep',
  source: 'power_validation_point.json',
  startMs,
  bucketSeconds: 1,
  gpus: [0, 1],
  t: samples.map((_, i) => i),
  power: [samples, samples.map((v) => v - 20)],
};
const payload = {
  benchmarkResultId: 7,
  series: [
    {
      artifactName: 'power_audit_sweep',
      powerAudits: [
        { source: 'bundle/power_validation_other.json', window_start_unix: 1, window_end_unix: 2 },
        {
          source: 'bundle/power_validation_point.json',
          window_start_unix: startMs / 1000 + 7,
          window_end_unix: startMs / 1000 + 16,
        },
      ],
    },
  ],
};

function request(query: string) {
  return new NextRequest(`http://localhost/api/v1/gpu-metrics-point/stats?${query}`);
}

async function getBody(query: string, as: 'json' | 'text' = 'json') {
  const response = await GET(request(query));
  return as === 'json' ? response.json() : response.text();
}

beforeEach(() => {
  vi.resetAllMocks();
  stored.mockReturnValue([series]);
});

afterEach(() => {
  vi.restoreAllMocks();
});

describe('GET /api/v1/gpu-metrics-point/stats', () => {
  it('returns the same statistics the Over time view computes, with the point window', async () => {
    readRevision.mockResolvedValue('rev-1');
    readCached.mockResolvedValue(payload);
    const response = await GET(request('id=7'));
    expect(response.status).toBe(200);
    expect(response.headers.get('Cache-Control')).toBe('no-store');
    const body = await response.json();
    expect(body).toMatchObject({
      benchmarkResultId: 7,
      apiVersion: 'v1',
      scale: 'gpu',
      unit: 'W per GPU',
      gpusPerRack: 72,
    });
    expect(body.caveats).toHaveLength(3);
    expect(body.series).toHaveLength(1);
    expect(body.series[0]).toMatchObject({
      artifact: 'power_audit_sweep',
      source: 'power_validation_point.json',
      gpuCount: 2,
      window: { startSeconds: 7, endSeconds: 16 },
    });
    expect(body.series[0].stats).toEqual(
      loadSwingStatsFromSeries(series, startMs + 7000, startMs + 16000),
    );
    expect(body.series[0].stats.peak).toBe(510);
    expect(body.series[0].stats.preWindowP5).toBe(90);
    expect(readCached).toHaveBeenCalledWith(7, 'rev-1');
  });

  it('reads an AgentX window from the audit that names the nested validation path', async () => {
    const source = 'power_validation_sweep_conc32.json';
    const path = 'LOGS/agentic/conc_32/power_validation.json';
    // Another concurrency of the same bundle shares the basename.
    const other = 'LOGS/agentic/conc_8/power_validation.json';
    const otherAudit = { source: other, window_start_unix: 1, window_end_unix: 2 };
    readRevision.mockResolvedValue('rev-1');
    readCached.mockResolvedValue({
      series: [
        {
          artifactName: series.artifact,
          sidecars: {
            validations: {
              'power_validation_sweep_conc8.json': { validation_path: other },
              [source]: { validation_path: path },
            },
          },
          powerAudits: [
            otherAudit,
            {
              source: path,
              window_start_unix: startMs / 1000 + 7,
              window_end_unix: startMs / 1000 + 16,
            },
            otherAudit,
          ],
        },
      ],
    });
    stored.mockReturnValue([{ ...series, source }]);
    const body = await getBody('id=7');
    expect(body.series[0].window).toEqual({ startSeconds: 7, endSeconds: 16 });
  });

  it('scales to an NVL72 rack on request', async () => {
    readRevision.mockResolvedValue('rev-1');
    readCached.mockResolvedValue(payload);
    const response = await GET(request('id=7&scale=nvl72'));
    const body = await response.json();
    expect(body.unit).toBe('kW per NVL72 rack');
    expect(body.series[0].stats.peak).toBeCloseTo((510 * 72) / 1000, 9);
    expect(body.series[0].stats.preWindowP5).toBeCloseTo((90 * 72) / 1000, 9);
    expect(body.series[0].stats.volatility).toBe(
      loadSwingStatsFromSeries(series, startMs + 7000, startMs + 16000)!.volatility,
    );
  });

  it('exports the per-second trace as CSV', async () => {
    readRevision.mockResolvedValue('rev-1');
    readCached.mockResolvedValue(payload);
    const response = await GET(request('id=7&format=csv'));
    expect(response.status).toBe(200);
    expect(response.headers.get('Content-Type')).toContain('text/csv');
    const text = await response.text();
    const lines = text.trim().split(/\r?\n/u);
    expect(lines[0]).toBe('artifact,source,t_s,since_serving_s,in_validated_window,w_per_gpu');
    expect(lines).toHaveLength(21);
    expect(lines[1]).toBe('power_audit_sweep,power_validation_point.json,0,-7,0,90');
    expect(lines[8]).toBe('power_audit_sweep,power_validation_point.json,7,0,1,510');
    // The NVL72 scale swaps the column for kW per rack: per-GPU W × 72 / 1000.
    const rack = await GET(request('id=7&scale=nvl72&format=csv'));
    const rackText = await rack.text();
    const rackLines = rackText.trim().split(/\r?\n/u);
    expect(rackLines[0]).toBe(
      'artifact,source,t_s,since_serving_s,in_validated_window,kw_per_nvl72_rack',
    );
    expect(rackLines[1]).toBe('power_audit_sweep,power_validation_point.json,0,-7,0,6.48');
  });

  it('adds the per-GPU trace and serving window only with series=1', async () => {
    readRevision.mockResolvedValue('rev-1');
    readCached.mockResolvedValue(payload);
    const plain = await getBody('id=7');
    expect(plain.series[0]).not.toHaveProperty('trace');
    expect(await getBody('id=7&series=0')).toEqual(plain);

    const response = await GET(request('id=7&series=1&scale=nvl72'));
    expect(response.status).toBe(200);
    expect(response.headers.get('Cache-Control')).toBe('no-store');
    const body = await response.json();
    // The statistics are unchanged by series=1; the trace stays W per GPU under nvl72.
    const rack = await getBody('id=7&scale=nvl72');
    expect(body.series[0].stats).toEqual(rack.series[0].stats);
    expect(body.series[0].trace).toEqual({
      unit: 'W per GPU',
      startUnixMs: startMs,
      bucketSeconds: 1,
      servingWindow: { startUnixMs: startMs + 7000, endUnixMs: startMs + 16000 },
      t: series.t,
      gpus: [0, 1],
      devices: null,
      power: series.power,
      meanWatts: samples.map((v) => v - 10),
    });
  });

  it('splits the trace rows by worker pool with series=1', async () => {
    readRevision.mockResolvedValue('rev-1');
    readCached.mockResolvedValue(payload);
    stored.mockReturnValue([
      {
        ...series,
        power: [samples, samples.map((v) => v + 40)],
        devices: [
          { id: 'prefill/0', role: 'prefill' },
          { id: 'decode/0', role: 'decode' },
        ],
      },
    ]);
    const all = await getBody('id=7&series=1');
    expect(all.series[0].trace.devices).toEqual([
      { id: 'prefill/0', role: 'prefill' },
      { id: 'decode/0', role: 'decode' },
    ]);
    const split = await getBody('id=7&role=split&series=1');
    expect(split.series.map((entry: { role: string }) => entry.role)).toEqual([
      'prefill',
      'decode',
    ]);
    expect(split.series[1].trace).toMatchObject({
      gpus: [1],
      devices: [{ id: 'decode/0', role: 'decode' }],
      power: [samples.map((v) => v + 40)],
      meanWatts: samples.map((v) => v + 40),
    });
  });

  it('rejects bad series flags and series=1 with CSV', async () => {
    for (const query of ['id=7&series=true', 'id=7&series=2', 'id=7&series=1&format=csv']) {
      const response = await GET(request(query));
      expect(response.status).toBe(400);
      expect(await response.json()).toEqual({
        error: 'series must be 0 or 1, and series=1 needs format=json',
      });
    }
    expect(readRevision).not.toHaveBeenCalled();
  });

  it('rejects bad ids, formats and scales without touching the database', async () => {
    for (const query of ['id=0', 'id=1.5', 'id=7&format=xml', 'id=7&scale=rack']) {
      const response = await GET(request(query));
      expect(response.status).toBe(400);
      expect(response.headers.get('Cache-Control')).toBe('no-store');
    }
    expect(readRevision).not.toHaveBeenCalled();
  });

  it('returns 404 when the point has no telemetry or no usable power series', async () => {
    readRevision.mockResolvedValue(null);
    const missing = await GET(request('id=7'));
    expect(missing.status).toBe(404);
    readRevision.mockResolvedValue('rev-1');
    readCached.mockResolvedValue(payload);
    stored.mockReturnValue([]);
    const noSeries = await GET(request('id=7'));
    expect(noSeries.status).toBe(404);
    const noCsv = await GET(request('id=7&format=csv'));
    expect(noCsv.status).toBe(404);
  });

  it('returns 404 when the stored telemetry is incomplete and 500 for any other fault', async () => {
    readRevision.mockResolvedValue('rev-1');
    // A bundle stored with no validation and no audit cannot be cut into series.
    readCached.mockResolvedValue({
      series: [{ artifactName: series.artifact, sidecars: { validations: {} }, powerAudits: [] }],
    });
    stored.mockImplementation(powerSeries.storedPowerSeries);
    // A role request still gets the plain body: the missing-pool message would be false here.
    for (const query of ['id=7&role=decode', 'id=7&format=csv']) {
      const response = await GET(request(query));
      expect(response.status).toBe(404);
      expect(await response.json()).toEqual({ error: 'Not found' });
    }
    vi.spyOn(console, 'error').mockImplementation(() => {});
    stored.mockImplementation(() => {
      throw new Error('unexpected');
    });
    const fault = await GET(request('id=7'));
    expect(fault.status).toBe(500);
  });

  describe('GPU role pools', () => {
    const disagg: GpuPowerSeries = {
      ...series,
      gpus: [0, 1, 2],
      power: [samples, samples.map((v) => v - 20), samples.map((v) => v + 40)],
      devices: (['prefill', 'decode', 'decode'] as const).map((role) => ({ id: role, role })),
    };

    it('computes each pool from only its GPU rows, with the same function as the lanes', async () => {
      readRevision.mockResolvedValue('rev-1');
      readCached.mockResolvedValue(payload);
      stored.mockReturnValue([disagg]);
      const decode = await getBody('id=7&role=decode');
      expect(decode.role).toBe('decode');
      expect(decode.series).toHaveLength(1);
      expect(decode.series[0]).toMatchObject({ role: 'decode', gpuCount: 2 });
      expect(decode.series[0].stats).toEqual(
        loadSwingStatsFromSeries(
          poolSubsetSeries(disagg, 'decode')!,
          startMs + 7000,
          startMs + 16000,
        ),
      );
      const split = await getBody('id=7&role=split');
      expect(split.series.map((entry: { role: string }) => entry.role)).toEqual([
        'prefill',
        'decode',
      ]);
      // The prefill pool is GPU 0 alone, so its peak is that GPU's 520 W, not the 510 W mean.
      expect(split.series[0].stats.peak).toBe(520);
      const csv = await getBody('id=7&role=prefill&format=csv', 'text');
      expect(csv.split(/\r?\n/u)[0]).toBe(
        'artifact,source,role,t_s,since_serving_s,in_validated_window,w_per_gpu',
      );
    });

    it('returns 404 for a role on an aggregated trace instead of the all-GPU numbers', async () => {
      const badRole = await GET(request('id=7&role=roles'));
      expect(badRole.status).toBe(400);
      readRevision.mockResolvedValue('rev-1');
      readCached.mockResolvedValue(payload);
      const response = await GET(request('id=7&role=prefill'));
      expect(response.status).toBe(404);
      const body = await response.json();
      expect(body.error).toContain('aggregated');
      const csv = await GET(request('id=7&role=decode&format=csv'));
      expect(csv.status).toBe(404);
    });
  });
});

describe('load swings of a preview model', () => {
  afterEach(() => {
    model = 'dsr1';
  });

  it.each(['', '&series=1', '&role=split', '&format=csv'])(
    'withholds the devices and roles for %s',
    async (query) => {
      readRevision.mockResolvedValue('rev-1');
      readCached.mockResolvedValue(payload);
      stored.mockReturnValue([series]);
      model = 'minimaxm4';
      const response = await GET(request(`id=7${query}`));
      expect(response.status).toBe(404);
      expect(await response.json()).toEqual({ error: 'Not found' });
      expect(readCached).not.toHaveBeenCalled();
    },
  );
});
