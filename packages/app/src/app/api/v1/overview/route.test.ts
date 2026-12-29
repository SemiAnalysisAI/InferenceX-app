import { beforeEach, describe, expect, it, vi, mock } from 'bun:test';
import { NextRequest } from 'next/server';

const { mockGetOverviewPageData, mockCachedJson } = {
  mockGetOverviewPageData: vi.fn(),
  mockCachedJson: vi.fn((_request: Request, data: unknown) => Response.json(data)),
};

mock.module('@/lib/overview/overview-data.server', () => ({
  getOverviewPageData: mockGetOverviewPageData,
}));

mock.module('@/lib/cache/api-cache', () => ({
  cachedJson: mockCachedJson,
}));

import type { BenchmarkRow } from '@/lib/api/api';
import { Model } from '@/lib/catalog/data-mappings';
import { assembleOverviewPageData } from '@/lib/overview/overview-data';

import { GET } from './route';

function request(path: string): NextRequest {
  return new NextRequest(new URL(path, 'http://localhost'));
}

beforeEach(() => {
  vi.clearAllMocks();
});

const disaggregatedRows = (model: string) =>
  [
    [140, 20, 4000],
    [90, 30, 7000],
  ].map(([interactivity, latency, throughput], index) => ({
    id: index + 1,
    model,
    hardware: 'b200',
    framework: 'sglang',
    precision: 'fp4',
    spec_method: 'none',
    disagg: true,
    is_multinode: true,
    num_prefill_gpu: 16,
    num_decode_gpu: 8,
    benchmark_type: 'agentic_traces',
    isl: null,
    osl: null,
    conc: index + 1,
    offload_mode: 'on',
    metrics: { p90_itl: 1 / interactivity, p90_ttlt: latency, tput_per_gpu: throughput },
    date: '2026-12-28',
    run_url: null,
  })) as unknown as BenchmarkRow[];

describe('GET /api/v1/overview', () => {
  it('returns no deployment details for a model whose deployment is withheld', async () => {
    mockGetOverviewPageData.mockResolvedValueOnce(
      assembleOverviewPageData({
        [Model.MiniMax_M4]: disaggregatedRows('minimaxm4'),
        [Model.GLM_5_2]: disaggregatedRows('glm5.2'),
      }),
    );
    const response = await GET(request('/api/v1/overview?tier=100'));
    const { models } = await response.json();
    const readOf = (model: Model) =>
      models
        .find(
          (m: { model: string; scenario: string }) => m.model === model && m.scenario === 'agentx',
        )
        .platforms.find((p: { hardware: string }) => p.hardware === 'b200').read;

    const hidden = readOf(Model.MiniMax_M4);
    expect(hidden.value).toBeGreaterThan(0);
    expect(hidden.evidenceTopologies).toEqual([]);
    expect(hidden.config).toMatchObject({
      disagg: null,
      isMultinode: null,
      key: JSON.stringify(['minimaxm4', 'b200', 'sglang', '', 'fp4']),
    });
    const shown = readOf(Model.GLM_5_2);
    expect(shown.evidenceTopologies).toEqual(['16P+8D']);
    expect(shown.config).toMatchObject({ disagg: true, isMultinode: true });
  });

  it('returns the resolved overview selection as cached JSON', async () => {
    const data = {
      tier: 75,
      engineScope: 'all',
      comparisonMode: '30d',
      referenceHardware: 'b300',
      models: [],
      historicalWindow: null,
    };
    mockGetOverviewPageData.mockResolvedValueOnce(data);

    const response = await GET(
      request(
        '/api/v1/overview?tier=75&engine=all&compare=30d&ref=b300&models=all&rows=changed&hwrows=priced',
      ),
    );

    expect(response.status).toBe(200);
    expect(await response.json()).toEqual(data);
    expect(mockGetOverviewPageData).toHaveBeenCalledWith(
      75,
      'all',
      '30d',
      'b300',
      'all',
      'changed',
      'priced',
    );
    expect(mockCachedJson).toHaveBeenCalledWith(expect.anything(), data);
  });

  it('normalizes unsupported query values to overview defaults', async () => {
    mockGetOverviewPageData.mockResolvedValueOnce({ models: [] });

    await GET(
      request(
        '/api/v1/overview?tier=999&engine=vendor&compare=weekly&ref=h100&models=inactive&rows=some&hwrows=blank',
      ),
    );

    expect(mockGetOverviewPageData).toHaveBeenCalledWith(
      100,
      'community',
      '30d',
      'b200',
      'default',
      'all',
      'all',
    );
  });

  it('returns 500 when overview assembly fails', async () => {
    const logged = vi.spyOn(console, 'error').mockImplementation(() => {});
    mockGetOverviewPageData.mockRejectedValueOnce(new Error('database unavailable'));

    const response = await GET(request('/api/v1/overview?tier=100'));

    expect(response.status).toBe(500);
    expect(await response.json()).toEqual({ error: 'Internal server error' });
    expect(logged).toHaveBeenCalledWith(
      'Error fetching overview:',
      expect.objectContaining({ message: 'database unavailable' }),
    );
    logged.mockRestore();
  });
});
