import { NextRequest } from 'next/server';
import { beforeEach, describe, expect, it, mock, vi } from 'bun:test';

const mockGetCachedBenchmarks = vi.fn();
const mockUnofficialRunPayload = vi.fn();
const mockBuildInferenceSeries = vi.fn();

mock.module('@semianalysisai/inferencex-db/connection', () => ({
  FIXTURES_MODE: false,
  getDb: vi.fn(() => ({}) as unknown),
}));
mock.module('@/lib/benchmarks/benchmark-query-cache.server', () => ({
  getCachedBenchmarks: mockGetCachedBenchmarks,
}));
mock.module('@/lib/views-api/source', () => ({ unofficialRunPayload: mockUnofficialRunPayload }));
mock.module('@/lib/views-api/series', () => ({ buildInferenceSeries: mockBuildInferenceSeries }));
mock.module('@/lib/cache/api-cache', () => ({
  cachedJson: (_request: Request, data: unknown) => Response.json(data),
}));

import { resolveModelName } from '@/lib/catalog/model-name-resolver';

import { GET } from './route';

const point = (hwKey: string, avg: number, p90: number) => ({
  hwKey,
  measuredAvgPower: { y: avg },
  measuredP90Power: { y: p90 },
});

const request = (query: string) =>
  new NextRequest(new URL(`/api/v1/views/powerx-rating?${query}`, 'http://localhost'));

beforeEach(() => {
  mockGetCachedBenchmarks.mockReset();
  mockUnofficialRunPayload.mockReset();
  mockBuildInferenceSeries.mockReset();
  mockUnofficialRunPayload.mockResolvedValue({ benchmarks: [] });
  // One row per call stands in for the model's rows; the series returns its points.
  mockGetCachedBenchmarks.mockImplementation((keys: string[]) =>
    Promise.resolve([{ model: keys[0], precision: 'fp8' }]),
  );
  mockBuildInferenceSeries.mockImplementation((rows: { model: string; run_url?: string }[]) => ({
    observedPoints: rows[0]?.run_url
      ? [point('h100', 560, 700)]
      : [point('h100', 350, 600), point('vr200', 900, 1700), point('mi355x', 700, 1100)],
  }));
});

describe('GET /api/v1/views/powerx-rating', () => {
  it('pools the selected models per GPU type and leaves out an unsettled rating', async () => {
    const response = await GET(request('models=DeepSeek-V4.1-Flash,GLM-5.2&date=2026-12-01'));
    expect(response.status).toBe(200);
    const body = await response.json();
    expect(mockGetCachedBenchmarks.mock.calls.map((call) => call[1])).toEqual([
      '2026-12-01',
      '2026-12-01',
    ]);
    expect(mockBuildInferenceSeries.mock.calls[0][1]).toMatchObject({
      sequence: 'agentic-traces',
      precisions: ['fp8'],
      metricConfigKey: 'y_measuredAvgPower',
      optimal: false,
      best: false,
      allPoints: true,
    });
    expect(body.excludedGpus).toEqual(['vr200']);
    expect(body.gpus.map((row: { gpu: string }) => row.gpu)).toEqual(['h100', 'mi355x']);
    expect(body.gpus[0].rating).toMatchObject({ points: 2, medianPercent: 50 });
    expect(body.models).toEqual([
      { model: 'DeepSeek-V4.1-Flash', points: 2 },
      { model: 'GLM-5.2', points: 2 },
    ]);
    expect(body.points).toBe(4);
    expect(body.overlays).toEqual([]);
  });

  it('pools each unofficial run on its own', async () => {
    const [dbKey] = resolveModelName('GLM-5.2')!.dbModelKeys;
    mockUnofficialRunPayload.mockResolvedValue({
      benchmarks: [{ model: dbKey, precision: 'fp8', run_url: 'https://run/9' }],
    });
    const response = await GET(request('models=GLM-5.2&unofficialrun=9'));
    const body = await response.json();
    expect(body.overlays).toHaveLength(1);
    expect(body.overlays[0]).toMatchObject({ runUrl: 'https://run/9', points: 1 });
    expect(body.overlays[0].gpus[0].rating.medianPercent).toBe(80);
  });

  it('names a measured chip without a verified TDP in excludedGpus', async () => {
    const [dbKey] = resolveModelName('GLM-5.2')!.dbModelKeys;
    mockUnofficialRunPayload.mockResolvedValue({
      benchmarks: [{ model: dbKey, precision: 'fp8', run_url: 'https://run/9' }],
    });
    mockBuildInferenceSeries.mockImplementation((rows: { run_url?: string }[]) => ({
      observedPoints: rows[0]?.run_url
        ? [point('h100', 560, 700), point('trn3_vllm', 500, 600)]
        : [point('h100', 350, 600)],
    }));
    const response = await GET(request('models=GLM-5.2&unofficialrun=9'));
    const body = await response.json();
    expect(body.excludedGpus).toEqual(['vr200', 'trn3']);
    expect(body.overlays[0].gpus.map((row: { gpu: string }) => row.gpu)).toEqual(['h100']);
  });

  it('rejects an unknown model or parameter', async () => {
    const unknown = await GET(request('models=nope'));
    const unlisted = await GET(request('model=GLM-5.2'));
    expect([unknown.status, unlisted.status]).toEqual([400, 400]);
  });
});
