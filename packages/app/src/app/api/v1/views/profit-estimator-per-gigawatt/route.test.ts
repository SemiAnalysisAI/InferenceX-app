import { NextRequest } from 'next/server';
import { beforeEach, describe, expect, it, mock, vi } from 'bun:test';

const mockGetLatestBenchmarks = vi.fn();

mock.module('@semianalysisai/inferencex-db/connection', () => ({
  getDb: () => 'mock-sql',
  FIXTURES_MODE: false,
}));
mock.module('@semianalysisai/inferencex-db/queries/benchmarks', () => ({
  getLatestBenchmarks: mockGetLatestBenchmarks,
  getBenchmarksForRun: mockGetLatestBenchmarks,
}));
mock.module('@/lib/cache/api-cache', () => ({
  cachedQuery: (fn: (...args: unknown[]) => unknown) => fn,
  cachedDerivedData: (fn: (...args: unknown[]) => unknown) => fn,
  cachedJson: (_request: Request, data: unknown) => Response.json(data),
  cachedText: (data: string, contentType: string) =>
    new Response(data, { headers: { 'Content-Type': contentType } }),
}));

import { GET } from './route';

const url = (params: string) =>
  new NextRequest(
    new URL(
      `/api/v1/views/profit-estimator-per-gigawatt?model=DeepSeek-V4.1-Flash&sequence=agentic-traces&priceSource=custom${params}`,
      'http://localhost',
    ),
  );

beforeEach(() => {
  vi.clearAllMocks();
  mockGetLatestBenchmarks.mockResolvedValue([]);
});

describe('GET /api/v1/views/profit-estimator-per-gigawatt — pue', () => {
  it('rejects a pue outside the modeled power basis or below 1', async () => {
    for (const [params, error] of [
      ['&pue=1.5', 'pue requires powerBasis=modeled or compare'],
      ['&powerBasis=provisioned&pue=1.5', 'pue requires powerBasis=modeled or compare'],
      ['&powerBasis=modeled&pue=0.5', 'Invalid pue: 0.5 (finite number >= 1 required)'],
      ['&powerBasis=compare&pue=Infinity', 'Invalid pue: Infinity (finite number >= 1 required)'],
    ]) {
      const response = await GET(url(params));
      expect(response.status, params).toBe(400);
      expect(await response.json()).toMatchObject({ error, param: 'pue' });
    }
  });

  it('echoes the pue only when given', async () => {
    const plain = await GET(url('&powerBasis=modeled'));
    expect(plain.status).toBe(200);
    const plainBody = await plain.json();
    expect(plainBody.params).not.toHaveProperty('pue');
    const override = await GET(url('&powerBasis=modeled&pue=1.5'));
    expect(override.status).toBe(200);
    const overrideBody = await override.json();
    expect(overrideBody.params).toMatchObject({ powerBasis: 'modeled', pue: 1.5 });
  });
});
