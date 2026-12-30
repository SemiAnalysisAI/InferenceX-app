import { beforeEach, describe, expect, it, vi, mock } from 'bun:test';

import { compactDataset } from '@semianalysisai/inferencex-db/collectivex/compact';
import { makeCollectiveXDataset } from '@semianalysisai/inferencex-db/collectivex/test-fixture';

const { mockGetDataset, mockGetCompact, mockGetWriteDb, mockCachedJson, mockStoredJson } = {
  mockGetDataset: vi.fn(),
  mockGetCompact: vi.fn(),
  mockGetWriteDb: vi.fn(() => 'mock-write-sql'),
  mockCachedJson: vi.fn((_request: Request, data: unknown) => Response.json(data)),
  mockStoredJson: vi.fn((_request: Request, body: Uint8Array<ArrayBuffer>) => new Response(body)),
};

mock.module('@semianalysisai/inferencex-db/connection', () => ({
  getCollectiveXWriteDb: mockGetWriteDb,
  FIXTURES_MODE: false,
}));

mock.module('@semianalysisai/inferencex-db/queries/collectivex', () => ({
  getCollectiveXDataset: mockGetDataset,
  getCompactCollectiveXRun: mockGetCompact,
}));

mock.module('@/lib/cache/api-cache', () => ({
  cachedJson: mockCachedJson,
  collectiveXCacheTag: () => 'collectivex',
  storedBrotliJson: mockStoredJson,
}));

import { NextRequest } from 'next/server';

import { GET } from './route';

function req(url: string): NextRequest {
  return new NextRequest(new URL(url, 'http://localhost'));
}

const dataset = makeCollectiveXDataset();

beforeEach(() => {
  vi.clearAllMocks();
  vi.spyOn(console, 'error').mockImplementation(() => {});
  mockGetDataset.mockResolvedValue(dataset);
  mockGetCompact.mockResolvedValue(null);
});

describe('GET /api/v1/collectivex/latest', () => {
  it('returns 400 for a missing or unknown version', async () => {
    for (const url of ['/api/v1/collectivex/latest', '/api/v1/collectivex/latest?version=99']) {
      const res = await GET(req(url));
      expect(res.status).toBe(400);
    }
    expect(mockGetDataset).not.toHaveBeenCalled();
  });

  it('serves the newest stored run assembled as a dataset under the CollectiveX tag', async () => {
    const res = await GET(req('/api/v1/collectivex/latest?version=1'));
    expect(res.status).toBe(200);
    expect(mockCachedJson).toHaveBeenCalledWith(expect.anything(), dataset, { tag: 'collectivex' });
  });

  it('passes the stored compact form through without assembling the run', async () => {
    const stored = new Uint8Array([11, 2, 128]);
    mockGetCompact.mockResolvedValue(stored);
    const res = await GET(req('/api/v1/collectivex/latest?version=1&v=2&format=compact'));
    expect(new Uint8Array(await res.arrayBuffer())).toEqual(stored);
    expect(mockStoredJson).toHaveBeenCalledWith(expect.anything(), stored, { tag: 'collectivex' });
    expect(mockGetDataset).not.toHaveBeenCalled();
  });

  it('compacts the assembled run when no current compact form is stored', async () => {
    const res = await GET(req('/api/v1/collectivex/latest?version=1&v=2&format=compact'));
    expect(await res.json()).toEqual(compactDataset(dataset));
  });

  it.each(['', '&format=compact'])(
    'returns 404 when nothing is stored for the version (%s)',
    async (format) => {
      mockGetDataset.mockResolvedValue(null);
      const res = await GET(req(`/api/v1/collectivex/latest?version=1${format}`));
      expect(res.status).toBe(404);
    },
  );

  it('returns 500 without leaking details on DB failure', async () => {
    mockGetDataset.mockRejectedValue(new Error('boom'));
    const res = await GET(req('/api/v1/collectivex/latest?version=1'));
    expect(res.status).toBe(500);
    expect(await res.json()).toEqual({ error: 'Internal server error' });
  });
});
