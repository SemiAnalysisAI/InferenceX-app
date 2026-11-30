import { describe, expect, it, vi, beforeEach, afterEach, mock } from 'bun:test';

const { mockParseCsvData, zipArchives } = {
  mockParseCsvData: vi.fn((csv: string) => {
    if (csv.trim().length === 0) return [];
    return [
      {
        timestamp: '2026-03-01T00:00:00Z',
        index: 0,
        power: 300,
        temperature: 65,
        smClock: 1500,
        memClock: 2000,
        gpuUtil: 95,
        memUtil: 80,
      },
    ];
  }),
  zipArchives: { byKey: new Map<string, { entryName: string; data: string }[]>() },
};

mock.module('@semianalysisai/inferencex-constants', () => ({
  GITHUB_API_BASE: 'https://api.github.com',
  benchmarkSourceRepos: () => ['TestOwner/TestRepo'],
}));

mock.module('@/components/gpu-power/types', () => ({
  parseCsvData: mockParseCsvData,
}));

const { mockGetGpuMetricsForRun } = {
  mockGetGpuMetricsForRun: vi.fn(),
};

mock.module('@semianalysisai/inferencex-db/connection', () => ({
  getDb: () => ({}),
}));

mock.module('@semianalysisai/inferencex-db/queries/gpu-metrics', () => ({
  getGpuMetricsForRun: mockGetGpuMetricsForRun,
}));
mock.module('@semianalysisai/inferencex-db/queries/gpu-power-series', () => ({
  getPrecomputedPowerSeries: () => Promise.resolve(null),
}));

mock.module('adm-zip', () => {
  const csvContent = 'timestamp,index,power\n2026-03-01T00:00:00Z,0,300';
  class MockAdmZip {
    private readonly buffer: Buffer;
    constructor(buffer: Buffer) {
      this.buffer = buffer;
    }
    getEntries() {
      if (this.buffer.toString('utf8') === 'corrupt') throw new Error('Invalid zip format');
      const entries = zipArchives.byKey.get(this.buffer.toString('utf8')) ?? [
        { entryName: 'gpu_metrics_0.csv', data: csvContent },
      ];
      return entries.map((entry) => ({
        entryName: entry.entryName,
        isDirectory: false,
        getData: () => Buffer.from(entry.data),
      }));
    }
  }
  return { default: MockAdmZip };
});

import { databasePayloadToResponse, GET, readGpuMetricsForView } from './route';
import { NextRequest } from 'next/server';

const originalFetch = globalThis.fetch;
let origToken: string | undefined;
let origReadonlyUrl: string | undefined;

function req(url: string): NextRequest {
  return new NextRequest(new URL(url, 'http://localhost'));
}

beforeEach(() => {
  vi.clearAllMocks();
  zipArchives.byKey.clear();
  origToken = process.env.GITHUB_TOKEN;
  origReadonlyUrl = process.env.DATABASE_READONLY_URL;
  process.env.GITHUB_TOKEN = 'test-gh-token';
  delete process.env.DATABASE_READONLY_URL;
  mockGetGpuMetricsForRun.mockResolvedValue(null);
});

afterEach(() => {
  globalThis.fetch = originalFetch;
  if (origToken === undefined) {
    delete process.env.GITHUB_TOKEN;
  } else {
    process.env.GITHUB_TOKEN = origToken;
  }
  if (origReadonlyUrl === undefined) {
    delete process.env.DATABASE_READONLY_URL;
  } else {
    process.env.DATABASE_READONLY_URL = origReadonlyUrl;
  }
});

const multinodeSeries = {
  artifactName: 'gpu_metrics_multinode_b200-x_0',
  fileName: 'results/gpu_metrics_rank0.csv',
  vendor: 'nvidia',
  sampleIntervalS: 1,
  sampleCount: 0,
  gpuCount: 0,
  startedAt: '2026-09-11T04:19:41.982Z',
  endedAt: '2026-09-11T04:19:41.982Z',
  sidecars: {},
  stats: [],
  data: [],
};
const storedRunPayload = {
  coverage: { status: 'complete' as const, missingArtifacts: [] },
  workflowRun: {
    id: 7,
    githubRunId: 34557177019,
    runAttempt: 1,
    name: 'Run Sweep - dsr1 fp4 b200',
    date: '2026-09-11',
    htmlUrl: 'https://github.com/SemiAnalysisAI/InferenceX/actions/runs/34557177019',
    headBranch: 'main',
    headSha: 'deadbeef',
    conclusion: 'success',
    status: 'completed',
    createdAt: '2026-09-11T04:00:00.000Z',
  },
  series: [
    {
      ...multinodeSeries,
      id: 1,
      artifactName: 'gpu_metrics_dsr1_conc32_b200-x_0',
      fileName: 'gpu_metrics.csv',
      sampleCount: 2,
      gpuCount: 1,
      endedAt: '2026-09-11T04:19:42.990Z',
      data: [
        { timestamp: '2026-09-11T04:19:41.982Z', index: 0, power: 187.8 },
        { timestamp: '2026-09-11T04:19:42.990Z', index: 0, power: 912.1 },
      ],
    },
    { ...multinodeSeries, id: 2 },
    { ...multinodeSeries, id: 3, fileName: 'results/gpu_metrics_rank1.csv' },
  ],
};

describe('databasePayloadToResponse', () => {
  it('shapes the stored digest like the GitHub payload and disambiguates multinode CSVs', () => {
    const response = databasePayloadToResponse(storedRunPayload);
    expect(response.source).toBe('database');
    expect(response.coverage).toEqual(storedRunPayload.coverage);
    expect(response.runInfo).toEqual({
      id: 34557177019,
      name: 'Run Sweep - dsr1 fp4 b200',
      branch: 'main',
      sha: 'deadbeef',
      createdAt: '2026-09-11T04:00:00.000Z',
      url: 'https://github.com/SemiAnalysisAI/InferenceX/actions/runs/34557177019',
      conclusion: 'success',
      status: 'completed',
    });
    expect(response.artifacts.map((artifact) => artifact.name)).toEqual([
      'gpu_metrics_dsr1_conc32_b200-x_0',
      'gpu_metrics_multinode_b200-x_0/results/gpu_metrics_rank0.csv',
      'gpu_metrics_multinode_b200-x_0/results/gpu_metrics_rank1.csv',
    ]);
    expect(response.artifacts[0]!.data).toHaveLength(2);
    expect(response.artifacts[0]!.series?.id).toBe(1);
    expect(response.artifacts[0]!.series).not.toHaveProperty('data');
  });
});

describe('GET /api/gpu-metrics — database first', () => {
  it('answers stored runs without GitHub, reading every artifact for GET and one host for a view', async () => {
    process.env.DATABASE_READONLY_URL = 'postgresql://readonly.example.test/db';
    globalThis.fetch = vi.fn();
    const names = databasePayloadToResponse(storedRunPayload).artifacts.map((entry) => entry.name);
    mockGetGpuMetricsForRun.mockResolvedValueOnce(storedRunPayload);
    const all = await GET(req('/api/gpu-metrics?runId=34557177019'));
    expect(await all.json()).toMatchObject({
      source: 'database',
      artifacts: names.map((name) => ({ name })),
    });
    expect(mockGetGpuMetricsForRun).toHaveBeenCalledWith({}, 34557177019, {
      prefix: null,
      sourceResults: null,
    });
    mockGetGpuMetricsForRun.mockResolvedValueOnce({
      ...storedRunPayload,
      artifactNames: names,
      series: [storedRunPayload.series[2]],
    });
    const response = await readGpuMetricsForView(
      req('/api/gpu-metrics?runId=34557177019'),
      names[2]!,
    );
    expect(await response.json()).toMatchObject({
      artifactNames: names,
      artifacts: [{ name: names[2] }],
    });
    expect(mockGetGpuMetricsForRun).toHaveBeenCalledWith({}, 34557177019, {
      prefix: null,
      sourceResults: null,
      artifact: names[2],
    });
    mockGetGpuMetricsForRun.mockResolvedValueOnce({
      ...storedRunPayload,
      artifactNames: names,
      series: [],
    });
    const missing = await readGpuMetricsForView(
      req('/api/gpu-metrics?runId=34557177019'),
      'missing',
    );
    expect(await missing.json()).toMatchObject({ artifactNames: names, artifacts: [] });
    expect(globalThis.fetch).not.toHaveBeenCalled();
  });

  it('preserves partial stored-run coverage without mixing in GitHub telemetry', async () => {
    process.env.DATABASE_READONLY_URL = 'postgresql://readonly.example.test/db';
    const coverage = { status: 'partial', missingArtifacts: ['gpu_metrics_missing_host'] };
    mockGetGpuMetricsForRun.mockResolvedValueOnce({ ...storedRunPayload, coverage });
    globalThis.fetch = vi.fn();
    const response = await GET(req('/api/gpu-metrics?runId=34557177019'));
    expect(response.status).toBe(200);
    expect(await response.json()).toMatchObject({ source: 'database', coverage });
    expect(globalThis.fetch).not.toHaveBeenCalled();
  });

  it('reports a database failure separately instead of treating it as missing data', async () => {
    const logged = vi.spyOn(console, 'error').mockImplementation(() => {});
    process.env.DATABASE_READONLY_URL = 'postgresql://readonly.example.test/db';
    mockGetGpuMetricsForRun.mockRejectedValueOnce(new Error('relation does not exist'));
    globalThis.fetch = vi.fn().mockResolvedValueOnce({ ok: false, status: 404 });

    const res = await GET(req('/api/gpu-metrics?runId=99'));
    expect(res.status).toBe(503);
    expect(await res.json()).toMatchObject({ code: 'DATABASE_UNAVAILABLE' });
    expect(globalThis.fetch).not.toHaveBeenCalled();
    expect(logged).toHaveBeenCalledWith(
      'gpu-metrics: database lookup failed for run 99:',
      expect.objectContaining({ message: 'relation does not exist' }),
    );
    logged.mockRestore();
  });
});

const run = { ok: true, json: () => Promise.resolve({ id: 12345, name: 'Run' }) };
const listing = (...ids: number[]) => ({
  ok: true,
  json: () =>
    Promise.resolve({
      artifacts: ids.map((id) => ({
        id,
        name: `gpu_metrics_dsr1_${id}`,
        archive_download_url: `https://example.com/dl/${id}`,
      })),
    }),
});
const failedDownload = (status: number) => ({ ok: false, status, statusText: String(status) });
const read = async (...responses: unknown[]) => {
  const fetch = vi.fn();
  for (const response of responses) fetch.mockResolvedValueOnce(response);
  globalThis.fetch = fetch;
  const res = await GET(req('/api/gpu-metrics?runId=12345'));
  return { status: res.status, body: await res.json() };
};

describe('GET /api/gpu-metrics', () => {
  it('returns 400 when runId is missing', async () => {
    const res = await GET(req('/api/gpu-metrics'));
    expect(res.status).toBe(400);
    const body = await res.json();
    expect(body.error).toBe('runId must be a numeric workflow run ID');
  });

  it('returns 400 when runId is not numeric', async () => {
    const res = await GET(req('/api/gpu-metrics?runId=abc'));
    expect(res.status).toBe(400);
    const body = await res.json();
    expect(body.error).toBe('runId must be a numeric workflow run ID');
  });

  it.each([
    '123abc',
    '0',
    '-1',
    '1.5',
    '1e21',
    '9007199254740992',
    '9007199254740993',
    '99999999999999999999',
  ])('rejects invalid runId %s before any source lookup', async (runId) => {
    process.env.DATABASE_READONLY_URL = 'postgresql://readonly.example.test/db';
    globalThis.fetch = vi.fn();
    const res = await GET(req(`/api/gpu-metrics?runId=${runId}`));
    expect(res.status).toBe(400);
    expect(mockGetGpuMetricsForRun).not.toHaveBeenCalled();
    expect(globalThis.fetch).not.toHaveBeenCalled();
  });

  it('falls back to live telemetry when the configured database has no stored run', async () => {
    process.env.DATABASE_READONLY_URL = 'postgresql://readonly.example.test/db';
    const mockRunData = {
      id: 12345,
      name: 'GPU Benchmark',
      head_branch: 'main',
      head_sha: 'abc123',
      created_at: '2026-03-01T00:00:00Z',
      html_url: 'https://github.com/TestOwner/TestRepo/actions/runs/12345',
      conclusion: 'success',
      status: 'completed',
    };

    globalThis.fetch = vi
      .fn()
      .mockResolvedValueOnce({
        ok: true,
        json: () => Promise.resolve(mockRunData),
      })
      .mockResolvedValueOnce({
        ok: true,
        json: () =>
          Promise.resolve({
            artifacts: [
              {
                id: 1,
                name: 'gpu_metrics_dsr1_h200',
                archive_download_url: 'https://example.com/dl/1',
              },
              {
                id: 2,
                name: 'power_audit_dsr1_h200',
                archive_download_url: 'https://example.com/dl/native',
              },
            ],
          }),
      })
      .mockResolvedValueOnce({
        ok: true,
        headers: new Headers({ 'Content-Length': '1024' }),
        arrayBuffer: () => Promise.resolve(new ArrayBuffer(0)),
      });

    const res = await GET(req('/api/gpu-metrics?runId=12345'));
    expect(res.status).toBe(200);
    expect(res.headers.get('Cache-Control')).toBe('no-store');
    expect(mockGetGpuMetricsForRun).toHaveBeenCalledWith({}, 12345, {
      prefix: null,
      sourceResults: null,
    });
    const body = await res.json();
    expect(body.source).toBe('github');
    expect(body).not.toHaveProperty('coverage');
    expect(body.runInfo).toEqual({
      id: 12345,
      name: 'GPU Benchmark',
      branch: 'main',
      sha: 'abc123',
      createdAt: '2026-03-01T00:00:00Z',
      url: 'https://github.com/TestOwner/TestRepo/actions/runs/12345',
      conclusion: 'success',
      status: 'completed',
    });
    expect(body.artifacts).toHaveLength(1);
    expect(body.artifacts[0].name).toBe('gpu_metrics_dsr1_h200');
    expect(body.artifacts[0].data).toHaveLength(1);
    expect(globalThis.fetch).toHaveBeenCalledTimes(3);
  });

  it.each(['', '&series=power&bucketSeconds=5'])(
    'returns 404 when GitHub has no such workflow run (%s)',
    async (query) => {
      globalThis.fetch = vi.fn().mockResolvedValueOnce({
        ok: false,
        status: 404,
      });

      const res = await GET(req(`/api/gpu-metrics?runId=99999${query}`));
      expect(res.status).toBe(404);
      expect(await res.json()).toEqual({
        error: 'Workflow run 99999 was not found',
        code: 'RUN_NOT_FOUND',
      });
    },
  );

  it('returns 500 when GITHUB_TOKEN is not set', async () => {
    const logged = vi.spyOn(console, 'error').mockImplementation(() => {});
    delete process.env.GITHUB_TOKEN;

    const res = await GET(req('/api/gpu-metrics?runId=12345'));
    expect(res.status).toBe(500);
    const body = await res.json();
    expect(body.error).toContain('GitHub token not configured');
    expect(logged).toHaveBeenCalledWith(
      'Error fetching GPU power data:',
      expect.objectContaining({ message: 'GitHub token not configured' }),
    );
    logged.mockRestore();
  });

  it('returns 404 when the run has no telemetry artifacts', async () => {
    globalThis.fetch = vi
      .fn()
      .mockResolvedValueOnce({
        ok: true,
        json: () =>
          Promise.resolve({
            id: 12345,
            name: 'Run',
            head_branch: 'main',
            head_sha: 'a',
            created_at: '',
            html_url: '',
            conclusion: '',
            status: '',
          }),
      })
      .mockResolvedValueOnce({
        ok: true,
        json: () =>
          Promise.resolve({
            artifacts: [
              {
                id: 1,
                name: 'benchmark_results',
                archive_download_url: 'https://example.com/dl/1',
              },
            ],
          }),
      });

    const res = await GET(req('/api/gpu-metrics?runId=12345'));
    expect(res.status).toBe(404);
    const body = await res.json();
    expect(body.code).toBe('NO_TELEMETRY');
    expect(body.error).toContain('No telemetry artifacts');
  });

  it('skips artifacts that fail to download', async () => {
    const warned = vi.spyOn(console, 'warn').mockImplementation(() => {});
    globalThis.fetch = vi
      .fn()
      .mockResolvedValueOnce({
        ok: true,
        json: () =>
          Promise.resolve({
            id: 12345,
            name: 'Run',
            head_branch: 'main',
            head_sha: 'a',
            created_at: '',
            html_url: '',
            conclusion: '',
            status: '',
          }),
      })
      .mockResolvedValueOnce({
        ok: true,
        json: () =>
          Promise.resolve({
            artifacts: [
              {
                id: 1,
                name: 'gpu_metrics_dsr1_h200',
                archive_download_url: 'https://example.com/dl/1',
              },
              {
                id: 2,
                name: 'gpu_metrics_dsr1_b200',
                archive_download_url: 'https://example.com/dl/2',
              },
            ],
          }),
      })
      .mockResolvedValueOnce({
        ok: false,
        statusText: 'Forbidden',
      })
      .mockResolvedValueOnce({
        ok: true,
        headers: new Headers({ 'Content-Length': '512' }),
        arrayBuffer: () => Promise.resolve(new ArrayBuffer(0)),
      });

    const res = await GET(req('/api/gpu-metrics?runId=12345'));
    expect(res.status).toBe(200);
    const body = await res.json();
    expect(body.artifacts).toHaveLength(1);
    expect(body.artifacts[0].name).toBe('gpu_metrics_dsr1_b200');
    expect(warned).toHaveBeenCalledWith(
      'Failed to download artifact gpu_metrics_dsr1_h200: Forbidden',
    );
    warned.mockRestore();
  });

  it('skips artifacts exceeding 50MB', async () => {
    const warned = vi.spyOn(console, 'warn').mockImplementation(() => {});
    globalThis.fetch = vi
      .fn()
      .mockResolvedValueOnce({
        ok: true,
        json: () =>
          Promise.resolve({
            id: 12345,
            name: 'Run',
            head_branch: 'main',
            head_sha: 'a',
            created_at: '',
            html_url: '',
            conclusion: '',
            status: '',
          }),
      })
      .mockResolvedValueOnce({
        ok: true,
        json: () =>
          Promise.resolve({
            artifacts: [
              {
                id: 1,
                name: 'gpu_metrics_dsr1_h200',
                archive_download_url: 'https://example.com/dl/1',
              },
              {
                id: 2,
                name: 'gpu_metrics_dsr1_b200',
                archive_download_url: 'https://example.com/dl/2',
              },
            ],
          }),
      })
      .mockResolvedValueOnce({
        ok: true,
        headers: new Headers({ 'Content-Length': String(60 * 1024 * 1024) }),
        arrayBuffer: () => Promise.resolve(new ArrayBuffer(0)),
      })
      .mockResolvedValueOnce({
        ok: true,
        headers: new Headers({ 'Content-Length': '512' }),
        arrayBuffer: () => Promise.resolve(new ArrayBuffer(0)),
      });

    const res = await GET(req('/api/gpu-metrics?runId=12345'));
    expect(res.status).toBe(200);
    const body = await res.json();
    expect(body.artifacts).toHaveLength(1);
    expect(body.artifacts[0].name).toBe('gpu_metrics_dsr1_b200');
    expect(warned).toHaveBeenCalledWith('Artifact gpu_metrics_dsr1_h200 exceeds 50 MB, skipping');
    warned.mockRestore();
  });

  describe('when no artifact yields telemetry', () => {
    let warned: ReturnType<typeof vi.spyOn>;
    beforeEach(() => {
      warned = vi.spyOn(console, 'warn').mockImplementation(() => {});
    });
    afterEach(() => {
      warned.mockRestore();
    });

    it('asks for a retry when GitHub cannot list the artifacts', async () => {
      const { status, body } = await read(run, { ok: false, status: 503 });
      expect(status).toBe(503);
      expect(body.code).toBe('GITHUB_UNAVAILABLE');
    });

    it('asks for a retry when a download fails for a reason other than expiry', async () => {
      const { status, body } = await read(
        run,
        listing(1, 2),
        failedDownload(410),
        failedDownload(502),
      );
      expect(status).toBe(503);
      expect(body.code).toBe('GITHUB_UNAVAILABLE');
    });

    it('reports no telemetry only when every archive expired or held no series', async () => {
      zipArchives.byKey.set('empty', []);
      const { status, body } = await read(run, listing(1, 2), failedDownload(410), {
        ok: true,
        headers: new Headers({ 'Content-Length': '1' }),
        arrayBuffer: () => Promise.resolve(new TextEncoder().encode('empty').buffer),
      });
      expect(status).toBe(404);
      expect(body.code).toBe('NO_TELEMETRY');
    });

    const corruptArchive = {
      ok: true,
      headers: new Headers({ 'Content-Length': '7' }),
      arrayBuffer: () => Promise.resolve(new TextEncoder().encode('corrupt').buffer),
    };

    it('reports no telemetry for archives that downloaded but cannot be read', async () => {
      const { status, body } = await read(run, listing(1, 2), corruptArchive, corruptArchive);
      expect(status).toBe(404);
      expect(body.code).toBe('NO_TELEMETRY');
      expect(warned).toHaveBeenCalledWith(
        'Failed to read artifact gpu_metrics_dsr1_1:',
        expect.anything(),
      );
    });

    it('asks for a retry when a corrupt archive sits beside a failed download', async () => {
      const { status, body } = await read(run, listing(1, 2), corruptArchive, failedDownload(502));
      expect(status).toBe(503);
      expect(body.code).toBe('GITHUB_UNAVAILABLE');
    });

    it('names the size cap instead of reporting missing telemetry', async () => {
      const { status, body } = await read(run, listing(1), {
        ok: true,
        headers: new Headers({ 'Content-Length': String(60 * 1024 * 1024) }),
        arrayBuffer: () => Promise.resolve(new ArrayBuffer(0)),
      });
      expect(status).toBe(422);
      expect(body.code).toBe('ARTIFACT_TOO_LARGE');
    });
  });

  describe('when no artifact yields telemetry', () => {
    it('asks for a retry when GitHub cannot list the artifacts', async () => {
      const { status, body } = await read(run, { ok: false, status: 503 });
      expect(status).toBe(503);
      expect(body.code).toBe('GITHUB_UNAVAILABLE');
    });

    it('asks for a retry when a download fails for a reason other than expiry', async () => {
      const { status, body } = await read(
        run,
        listing(1, 2),
        failedDownload(410),
        failedDownload(502),
      );
      expect(status).toBe(503);
      expect(body.code).toBe('GITHUB_UNAVAILABLE');
    });

    it('reports no telemetry only when every archive expired or held no series', async () => {
      zipArchives.byKey.set('empty', []);
      const { status, body } = await read(run, listing(1, 2), failedDownload(410), {
        ok: true,
        headers: new Headers({ 'Content-Length': '1' }),
        arrayBuffer: () => Promise.resolve(new TextEncoder().encode('empty').buffer),
      });
      expect(status).toBe(404);
      expect(body.code).toBe('NO_TELEMETRY');
    });

    const corruptArchive = {
      ok: true,
      headers: new Headers({ 'Content-Length': '7' }),
      arrayBuffer: () => Promise.resolve(new TextEncoder().encode('corrupt').buffer),
    };

    it('reports no telemetry for archives that downloaded but cannot be read', async () => {
      const { status, body } = await read(run, listing(1, 2), corruptArchive, corruptArchive);
      expect(status).toBe(404);
      expect(body.code).toBe('NO_TELEMETRY');
    });

    it('asks for a retry when a corrupt archive sits beside a failed download', async () => {
      const { status, body } = await read(run, listing(1, 2), corruptArchive, failedDownload(502));
      expect(status).toBe(503);
      expect(body.code).toBe('GITHUB_UNAVAILABLE');
    });

    it('names the size cap instead of reporting missing telemetry', async () => {
      const { status, body } = await read(run, listing(1), {
        ok: true,
        headers: new Headers({ 'Content-Length': String(60 * 1024 * 1024) }),
        arrayBuffer: () => Promise.resolve(new ArrayBuffer(0)),
      });
      expect(status).toBe(422);
      expect(body.code).toBe('ARTIFACT_TOO_LARGE');
    });
  });
});

it('shows temperature from native bundles before ingestion without mixing host-local GPU indices', async () => {
  zipArchives.byKey.set('native-temperature', [
    {
      entryName: 'LOGS/power/samples.csv',
      data: [
        'schema_version,timestamp_unix,scrape_seq,hostname,gpu_index,gpu_uuid,power_w,gpu_util_pct,sm_active,temperature_c',
        '3,1772323200,0,node-a,0,GPU-a,400,,,65.5',
        '3,1772323201,1,node-a,0,GPU-a,420,,,',
        '3,1772323200,0,node-b,0,GPU-b,300,,,0',
      ].join('\n'),
    },
  ]);
  globalThis.fetch = vi
    .fn()
    .mockResolvedValueOnce({
      ok: true,
      json: () =>
        Promise.resolve({
          id: 12345,
          name: 'Run',
          head_branch: 'main',
          head_sha: 'abc',
          created_at: '2026-03-01T00:00:00Z',
          html_url: '',
          conclusion: 'success',
          status: 'completed',
        }),
    })
    .mockResolvedValueOnce({
      ok: true,
      json: () =>
        Promise.resolve({
          artifacts: [
            {
              id: 1,
              name: 'power_audit_dsr1_b200',
              archive_download_url: 'https://example.com/dl/native',
            },
          ],
        }),
    })
    .mockResolvedValueOnce({
      ok: true,
      headers: new Headers(),
      arrayBuffer: () => Promise.resolve(Buffer.from('native-temperature')),
    });
  const response = await GET(req('/api/gpu-metrics?runId=12345'));
  expect(response.status).toBe(200);
  const body = await response.json();
  expect(body.artifacts.map((a: { name: string }) => a.name)).toEqual([
    'power_audit_dsr1_b200/LOGS/power/samples.csv#node-a',
    'power_audit_dsr1_b200/LOGS/power/samples.csv#node-b',
  ]);
  expect(body.artifacts[0].data[0]).toMatchObject({ power: 400, index: 0, temperature: 65.5 });
  expect(body.artifacts[0].data[1]).not.toHaveProperty('temperature');
  expect(body.artifacts[1].data[0]).toMatchObject({ power: 300, index: 0, temperature: 0 });
});
