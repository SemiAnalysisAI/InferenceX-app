import { beforeEach, describe, expect, it, vi, mock } from 'bun:test';

const { mockGetChangelogDatesInRange } = { mockGetChangelogDatesInRange: vi.fn() };

mock.module('@semianalysisai/inferencex-db/connection', () => ({
  getDb: vi.fn(() => 'mock-sql'),
  FIXTURES_MODE: false,
}));

mock.module('@semianalysisai/inferencex-db/lib/payload-db', () => ({
  getReadDbs: () => Promise.resolve(['mock-sql']),
}));

mock.module('@semianalysisai/inferencex-db/queries/workflow-info', () => ({
  getChangelogDatesInRange: mockGetChangelogDatesInRange,
}));

mock.module('@/lib/cache/api-cache', () => ({
  cachedQuery: (fn: (...args: any[]) => any) => fn,
  cachedJson: (_request: Request, data: unknown) => Response.json(data),
}));

import { NextRequest } from 'next/server';

// Imported after mock.module so both routes read through the mocked query.
const { GET } = await import('./route');
const { GET: pageGET } = await import('../../workflow-changelogs/route');

function req(url: string): NextRequest {
  return new NextRequest(new URL(url, 'http://localhost'));
}

async function json(url: string, handler = GET) {
  const response = await handler(req(url));
  return response.json();
}
const run = {
  github_run_id: 123,
  name: 'nightly-h200',
  conclusion: 'success',
  run_attempt: 1,
  html_url: 'https://github.com/org/repo/actions/runs/123',
  created_at: '2026-03-02T03:00:00Z',
  date: '2026-03-02',
};
const changelog = {
  workflow_run_id: 123,
  date: '2026-03-02',
  base_ref: 'main',
  head_ref: 'bump',
  config_keys: ['dsr1-fp8-h200-sglang'],
  description: 'Bump image',
  pr_link: null,
  append_only: false,
};
const runConfig = { date: '2026-03-02', github_run_id: 123, model: 'dsr1', hardware: 'h200' };
const DATES = [
  { date: '2026-03-02', runs: [run], changelogs: [changelog], runConfigs: [runConfig] },
  {
    date: '2026-03-09',
    runs: [],
    changelogs: [{ ...changelog, date: '2026-03-09' }],
    runConfigs: [],
  },
];

beforeEach(() => {
  vi.clearAllMocks();
  mockGetChangelogDatesInRange.mockResolvedValue(DATES);
});

describe('GET /api/v1/workflow-info/changelogs', () => {
  it('returns every changelog date in the range with the page markers’ rows', async () => {
    const res = await GET(req('/api/v1/workflow-info/changelogs?from=2026-03-01&to=2026-03-31'));
    expect(res.status).toBe(200);
    const body = await res.json();
    expect(body).toEqual({ from: '2026-03-01', to: '2026-03-31', dates: DATES });
    expect(mockGetChangelogDatesInRange).toHaveBeenCalledWith(
      ['mock-sql'],
      '2026-03-01',
      '2026-03-31',
    );

    // Same dates and rows as the comparison chart's page route.
    const page = await json('/api/v1/workflow-changelogs?from=2026-03-01&to=2026-03-31', pageGET);
    expect(page).toEqual({ dates: body.dates });
  });

  it('keeps only the documented per-date fields', async () => {
    mockGetChangelogDatesInRange.mockResolvedValueOnce([{ ...DATES[0], extra: 1 }]);
    const body = await json('/api/v1/workflow-info/changelogs?from=2026-03-01&to=2026-03-02');
    expect(Object.keys(body.dates[0]).toSorted()).toEqual([
      'changelogs',
      'date',
      'runConfigs',
      'runs',
    ]);
  });

  it('leaves out the placeholder deployment of a preview model on both routes', async () => {
    const preview = { ...runConfig, model: 'minimaxm4', disagg: false };
    const { disagg, ...published } = preview;
    mockGetChangelogDatesInRange.mockResolvedValue([
      { ...DATES[0], runConfigs: [{ ...runConfig, disagg }, preview] },
    ]);
    const range = 'from=2026-03-01&to=2026-03-02';
    const body = await json(`/api/v1/workflow-info/changelogs?${range}`);
    expect(body.dates[0].runConfigs).toEqual([{ ...runConfig, disagg }, published]);
    expect(await json(`/api/v1/workflow-changelogs?${range}`, pageGET)).toEqual({
      dates: body.dates,
    });
  });

  it('scopes run coverage only when agentic is explicitly requested', async () => {
    await GET(
      req(
        '/api/v1/workflow-info/changelogs?from=2026-03-01&to=2026-03-31&benchmarkType=agentic_traces',
      ),
    );
    expect(mockGetChangelogDatesInRange).toHaveBeenCalledWith(
      ['mock-sql'],
      '2026-03-01',
      '2026-03-31',
      'agentic_traces',
    );
  });

  it.each([
    '/api/v1/workflow-info/changelogs',
    '/api/v1/workflow-info/changelogs?from=2026-03-01',
    '/api/v1/workflow-info/changelogs?to=2026-03-01',
    '/api/v1/workflow-info/changelogs?from=2026-3-1&to=2026-03-31',
  ])('returns 400 without querying for a missing or malformed bound (%s)', async (url) => {
    const res = await GET(req(url));
    expect(res.status).toBe(400);
    expect(await res.json()).toEqual({ error: 'Invalid date format (YYYY-MM-DD required)' });
    expect(mockGetChangelogDatesInRange).not.toHaveBeenCalled();
  });

  it('returns 400 when from is after to', async () => {
    const res = await GET(req('/api/v1/workflow-info/changelogs?from=2026-04-01&to=2026-03-01'));
    expect(res.status).toBe(400);
    expect(await res.json()).toEqual({ error: 'from must be on or before to' });
    expect(mockGetChangelogDatesInRange).not.toHaveBeenCalled();
  });

  it('returns 500 when the query throws', async () => {
    const logged = vi.spyOn(console, 'error').mockImplementation(() => {});
    mockGetChangelogDatesInRange.mockRejectedValueOnce(new Error('Timeout'));
    const res = await GET(req('/api/v1/workflow-info/changelogs?from=2026-03-01&to=2026-03-31'));
    expect(res.status).toBe(500);
    expect(await res.json()).toEqual({ error: 'Internal server error' });
    logged.mockRestore();
  });
});
