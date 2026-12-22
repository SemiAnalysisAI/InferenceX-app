import { NextRequest } from 'next/server';
import { afterEach, beforeEach, describe, expect, it, vi, mock } from 'bun:test';
import { stubEnv, stubGlobal, unstubAllEnvs, unstubAllGlobals } from '@/test/helpers';

// The own database holds attempt 2 of the run, whose telemetry is not stored yet. Public holds
// attempt 1 with its telemetry.
const ownDb = (strings: TemplateStringsArray) =>
  Promise.resolve(strings.join('?').includes('pg_sequences') ? [] : [{ found: 1 }]);
const publicDb = () => Promise.resolve([]);
const publicAttempt = {
  workflowRun: {
    id: 1,
    githubRunId: 12345,
    runAttempt: 1,
    name: 'Run Sweep',
    date: '2026-03-01',
    htmlUrl: null,
    headBranch: 'main',
    headSha: 'abc123',
    conclusion: 'success',
    status: 'completed',
    createdAt: '2026-03-01T00:00:00Z',
  },
  series: [],
};

mock.module('@semianalysisai/inferencex-db/connection', () => ({
  getDb: (overrides?: { url?: string }) => (overrides?.url ? publicDb : ownDb),
}));
mock.module('@semianalysisai/inferencex-db/queries/gpu-metrics', () => ({
  getGpuMetricsForRun: (sql: unknown) => Promise.resolve(sql === ownDb ? null : publicAttempt),
}));
mock.module('@semianalysisai/inferencex-db/queries/gpu-power-series', () => ({
  getPrecomputedPowerSeries: (sql: unknown) =>
    Promise.resolve(sql === ownDb ? null : publicAttempt),
}));

import { GET, POST } from './route';

beforeEach(() => {
  stubEnv('DATABASE_READONLY_URL', 'postgresql://readonly.example.test/test');
  stubEnv('PUBLIC_DATABASE_READONLY_URL', 'postgresql://public.example.test/test');
  stubEnv('GITHUB_TOKEN', 'test-token');
  stubGlobal('fetch', vi.fn().mockRejectedValue(new Error('GitHub unavailable')));
  vi.spyOn(console, 'error').mockImplementation(() => {});
});

afterEach(() => {
  unstubAllEnvs();
  unstubAllGlobals();
  vi.restoreAllMocks();
});

describe('a run whose newer attempt is downstream', () => {
  it('does not serve the public attempt telemetry for the raw metrics view', async () => {
    const response = await GET(new NextRequest('http://localhost/api/gpu-metrics?runId=12345'));
    const body = await response.json();
    expect(body.source).not.toBe('database');
    expect(body.error).toBe('GitHub unavailable');
  });

  it('does not serve the public attempt power series', async () => {
    const params = new URLSearchParams({ runId: '12345', series: 'power', prefix: 'dsr1_' });
    const response = await POST(
      new NextRequest(`http://localhost/api/gpu-metrics?${params}`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ sources: ['power_validation_dsr1_conc32_b200.json'] }),
      }),
    );
    const body = await response.json();
    expect(body.source).not.toBe('database');
    expect(body.error).toBe('GitHub unavailable');
  });
});
