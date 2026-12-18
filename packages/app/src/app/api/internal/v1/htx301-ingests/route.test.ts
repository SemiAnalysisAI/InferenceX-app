import { beforeEach, describe, expect, it, vi } from 'vitest';

const mocks = vi.hoisted(() => ({
  end: vi.fn(),
  persist: vi.fn(),
  prepare: vi.fn(),
  purge: vi.fn(),
  refresh: vi.fn(),
}));

vi.mock('@semianalysisai/inferencex-db/etl/db-utils', () => ({
  createAdminSql: vi.fn(() => ({ end: mocks.end })),
  refreshLatestBenchmarks: mocks.refresh,
}));

vi.mock('@semianalysisai/inferencex-db/manual-htx301-ingest', () => ({
  persistManualHtx301Ingest: mocks.persist,
  prepareManualHtx301Ingest: mocks.prepare,
}));

vi.mock('@/lib/api-cache', () => ({ purgeAll: mocks.purge }));

import { POST } from './route';

function request(body = '{}', token = 'test-secret', headers: Record<string, string> = {}) {
  return new Request('http://localhost/api/internal/v1/htx301-ingests', {
    method: 'POST',
    body,
    headers: {
      authorization: `Bearer ${token}`,
      'content-type': 'application/json',
      ...headers,
    },
  });
}

describe('POST /api/internal/v1/htx301-ingests', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    process.env.HTX301_INGEST_SECRET = 'test-secret';
    mocks.prepare.mockReturnValue({ ok: true, value: { prepared: true } });
    mocks.persist.mockResolvedValue({
      alreadyIngested: false,
      bundleId: `sha256:${'a'.repeat(64)}`,
      pointCount: 4,
      workflowRunId: 42,
    });
  });

  it('rejects requests before reading or processing the body when auth fails', async () => {
    const response = await POST(request('{}', 'wrong-secret'));

    expect(response.status).toBe(401);
    expect(mocks.prepare).not.toHaveBeenCalled();
  });

  it('rejects unsupported media types and malformed JSON', async () => {
    const wrongType = await POST(request('{}', 'test-secret', { 'content-type': 'text/plain' }));
    const malformed = await POST(request('{'));

    expect(wrongType.status).toBe(415);
    expect(malformed.status).toBe(400);
  });

  it('returns a stable validation error without opening the database', async () => {
    mocks.prepare.mockReturnValue({ ok: false, error: 'invalid_source' });

    const response = await POST(request());

    expect(response.status).toBe(400);
    await expect(response.json()).resolves.toEqual({
      error: 'invalid HTX301 ingest payload',
      detail: 'invalid_source',
    });
    expect(mocks.persist).not.toHaveBeenCalled();
  });

  it('returns 201 only after persistence, view refresh, and cache purge', async () => {
    const response = await POST(request());

    expect(response.status).toBe(201);
    await expect(response.json()).resolves.toEqual({
      bundle_id: `sha256:${'a'.repeat(64)}`,
      already_ingested: false,
      workflow_run_id: 42,
      points: 4,
    });
    expect(mocks.persist).toHaveBeenCalledOnce();
    expect(mocks.refresh).toHaveBeenCalledOnce();
    expect(mocks.purge).toHaveBeenCalledOnce();
    expect(mocks.end).toHaveBeenCalledOnce();
  });

  it('returns 200 for an idempotent retry and repeats post-commit maintenance', async () => {
    mocks.persist.mockResolvedValue({
      alreadyIngested: true,
      bundleId: `sha256:${'b'.repeat(64)}`,
      pointCount: 4,
      workflowRunId: 42,
    });

    const response = await POST(request());

    expect(response.status).toBe(200);
    expect(mocks.refresh).toHaveBeenCalledOnce();
    expect(mocks.purge).toHaveBeenCalledOnce();
  });

  it('returns a retryable error and closes the database client on failure', async () => {
    mocks.refresh.mockRejectedValue(new Error('refresh failed'));

    const response = await POST(request());

    expect(response.status).toBe(500);
    expect(mocks.end).toHaveBeenCalledOnce();
  });
});
