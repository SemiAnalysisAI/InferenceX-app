import { strToU8, zipSync } from 'fflate';
import { NextRequest } from 'next/server';
import { afterEach, describe, expect, it, vi, mock } from 'bun:test';
import { mocked, stubEnv, stubGlobal, unstubAllEnvs } from '@/test/helpers';
import { fakeNextCache, resetFakeNextCache } from '@/lib/testing/fake-next-cache';
import { videoHistoryEntry, type VideoHistoryPage } from '@/components/video-benchmark/history';
import { servingArtifact } from '../../../../cypress/support/video-artifacts';

mock.module('next/cache', () => fakeNextCache);
mock.module('@semianalysisai/inferencex-db/connection', () => ({ FIXTURES_MODE: false }));
mock.module('@/lib/video/video-db-read', () => ({
  databaseVideoHistory: vi.fn(),
  databasePublishedArtifact: vi.fn(),
}));
// video-replay links the local replay readers eagerly, so the real module supplies them. They run
// only when a local replay manifest is configured, which no test does.
const actualQuality = { ...(await import('@/lib/video/video-quality')) };
mock.module('@/lib/video/video-storage', () => {
  const readIndex = vi.fn();
  return {
    approveVideoPublication: vi.fn(),
    readVideoPublication: vi.fn(),
    requireSelectedSource: vi.fn(),
    videoStorageEnabled: vi.fn(() => false),
    storedArtifacts: vi.fn(() => Promise.resolve([])),
    readStoredArtifact: readIndex,
    readPublishedArtifact: vi.fn(async (...args: unknown[]) => ({
      saved: await readIndex(...args),
      complete: true,
    })),
    derivedMedia: vi.fn(() => Promise.resolve(new Map())),
    storeVideoArtifact: vi.fn(),
  };
});
mock.module('@/lib/video/video-quality', () => ({
  ...actualQuality,
  publishVideoQuality: vi.fn(() => Promise.resolve(null)),
  liveTrustedQuality: vi.fn(() => Promise.resolve(null)),
}));
mock.module('@/lib/video/video-history-store', () => ({
  publishedVideoHistory: vi.fn(() =>
    Promise.resolve({ page: { schemaVersion: 1, entries: [], nextPage: null }, complete: true }),
  ),
  recordVideoHistory: vi.fn(() => Promise.resolve({ entries: 1, built: 1, skipped: 0 })),
}));
mock.module('@/lib/video/video-clips-store', () => ({
  VIDEO_CLIPS_PROJECTION: 1,
  storedClips: vi.fn(() => Promise.resolve(null)),
  recordClips: vi.fn(() => Promise.resolve([])),
  backfillClips: vi.fn(() => Promise.resolve({ artifacts: 1, built: 1, failed: 0 })),
}));

// Imported after mock.module so the route's read cache is built on the fake next/cache.
const { GET, POST } = await import('./route');
const { recordClips, storedClips } = await import('@/lib/video/video-clips-store');
const { publishedVideoHistory, recordVideoHistory } =
  await import('@/lib/video/video-history-store');
const { publishVideoQuality } = await import('@/lib/video/video-quality');
const {
  approveVideoPublication,
  readStoredArtifact,
  readVideoPublication,
  requireSelectedSource,
  derivedMedia,
  storedArtifacts,
  storeVideoArtifact,
  videoStorageEnabled,
} = await import('@/lib/video/video-storage');

const { databasePublishedArtifact, databaseVideoHistory } =
  await import('@/lib/video/video-db-read');

const fetchMock = vi.fn<typeof fetch>();
stubGlobal('fetch', fetchMock);
const response = (body: unknown, status = 200) => Response.json(body, { status });
const request = (query = '') => new NextRequest(`http://localhost/api/video-runs${query}`);
const post = (body: unknown, secret = 'test-secret') =>
  new Request('http://localhost/api/video-runs', {
    method: 'POST',
    headers: { Authorization: `Bearer ${secret}`, 'Content-Type': 'application/json' },
    body: JSON.stringify(body),
  });
afterEach(() => {
  resetFakeNextCache();
  fetchMock.mockReset();
  mocked(videoStorageEnabled).mockReturnValue(false);
  mocked(storedArtifacts).mockResolvedValue([]);
  mocked(publishedVideoHistory).mockClear();
  mocked(recordVideoHistory).mockClear();
  mocked(recordClips).mockClear();
  mocked(readStoredArtifact).mockReset();
  mocked(storeVideoArtifact).mockClear();
  mocked(approveVideoPublication).mockReset();
  mocked(readVideoPublication).mockReset();
  mocked(requireSelectedSource).mockReset();
  mocked(derivedMedia).mockReset().mockResolvedValue(new Map());
  unstubAllEnvs();
  vi.restoreAllMocks();
});

describe('H3 CI artifact access', () => {
  it.each(['published', 'clips', 'scans'])(
    'keeps metadata-only fixture %s reads local instead of falling through to production',
    async (format) => {
      stubEnv('NODE_ENV', 'development');
      stubEnv('E2E_FIXTURES', '1');
      const result = await GET(request(`?run=10&artifact=20&format=${format}`));
      expect(result.status).toBe(204);
      expect(fetchMock).not.toHaveBeenCalled();
    },
  );

  it('serves retained History from the shared cache while GitHub is down', async () => {
    fetchMock.mockRejectedValue(new Error('GitHub unavailable'));
    const first = await GET(request('?format=history'));
    const hit = await GET(request('?format=history'));
    expect(first.status).toBe(200);
    expect(hit.status).toBe(200);
    expect(hit.headers.get('cache-control')).toBe('private, no-store');
    expect(publishedVideoHistory).toHaveBeenCalledTimes(1);
    await GET(request('?format=history&page=1&pages=5'));
    expect(publishedVideoHistory).toHaveBeenLastCalledWith(1, 5);
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it('omits withdrawn results on a cache hit without changing the stored page', async () => {
    const entries = [18097469912, 18096438348, 18096286167].map((id) => ({
      ...videoHistoryEntry(servingArtifact(52395222846, id), null),
      approved: true,
    }));
    const page: VideoHistoryPage = { schemaVersion: 1, entries, nextPage: null };
    mocked(publishedVideoHistory).mockResolvedValueOnce({ page, complete: true });
    await GET(request('?format=history&pages=5'));
    const hit = await GET(request('?format=history&pages=5'));
    expect(await hit.json()).toEqual({
      ...page,
      entries: [entries[2]],
      sourceEntryCount: 3,
    });
    expect(publishedVideoHistory).toHaveBeenCalledTimes(1);
    expect(page.entries).toHaveLength(3);
  });

  it('blocks withdrawn artifacts without promoting an older live attempt', async () => {
    const runId = '52395222846';
    const id = 18097469912;
    mocked(videoStorageEnabled).mockReturnValue(true);
    const saved = servingArtifact(Number(runId), id);
    mocked(storedArtifacts).mockResolvedValue([saved.artifact]);
    mocked(readStoredArtifact).mockResolvedValue(saved);
    for (const format of ['published', 'clips', 'scans', 'live']) {
      const result = await GET(request(`?run=${runId}&artifact=${id}&format=${format}`));
      expect(result.status).toBe(204);
    }
    const artifacts = [id - 1, id].map((artifactId, index) => ({
      id: artifactId,
      name: `h3-results-${runId}-${index + 1}-${'a'.repeat(64)}`,
      workflow_run: { id: Number(runId) },
    }));
    fetchMock.mockResolvedValueOnce(response({ artifacts }));
    const live = await GET(request(`?format=live&run=${runId}`));
    const { entries } = await live.json();
    expect(entries).toEqual([]);
  });

  it('does not retain a failed History read', async () => {
    mocked(publishedVideoHistory).mockRejectedValueOnce(new Error('Unavailable'));
    const failed = await GET(request('?format=history'));
    const retried = await GET(request('?format=history'));
    expect(failed.status).toBe(502);
    expect(retried.status).toBe(200);
    expect(publishedVideoHistory).toHaveBeenCalledTimes(2);
  });

  it('marks a History page whose index or approval reads failed as incomplete', async () => {
    const page: VideoHistoryPage = { schemaVersion: 1, entries: [], nextPage: null };
    mocked(publishedVideoHistory)
      .mockResolvedValueOnce({ page, complete: false })
      .mockResolvedValueOnce({ page, complete: true });
    const degraded = await GET(request('?format=history&page=1&pages=5'));
    const complete = await GET(request('?format=history&page=1&pages=5'));
    expect(degraded.status).toBe(200);
    expect(degraded.headers.get('x-videogenx-incomplete')).toBe('1');
    expect(complete.headers.get('x-videogenx-incomplete')).toBeNull();
  });

  it('serves synthetic History only in development fixture mode', async () => {
    stubEnv('NODE_ENV', 'development');
    stubEnv('E2E_FIXTURES', '1');
    const result = await GET(request('?format=history&page=1'));
    expect(result.headers.get('x-videogenx-replay')).toBe('1');
    const data = await result.json();
    expect(data.entries.length).toBeGreaterThan(0);
  });

  it('reads up to five History pages in one request and rejects any other page count', async () => {
    const result = await GET(request('?format=history&page=1&pages=5'));
    expect(result.status).toBe(200);
    expect(publishedVideoHistory).toHaveBeenCalledWith(1, 5);
    const invalid = await Promise.all(
      [
        '?format=history&pages=6',
        '?format=history&pages=0',
        '?format=history&pages=01',
        '?format=history&pages=x',
        '?page=1&pages=2',
        '?run=10&pages=2',
      ].map((query) => GET(request(query))),
    );
    expect(invalid.map((item) => item.status)).toEqual([400, 400, 400, 400, 400, 400]);
    expect(publishedVideoHistory).toHaveBeenCalledTimes(1);
  });
  it('discovers native row artifacts beyond the first run page without duplicating overlapping IDs', async () => {
    const native = { id: 120, name: `h3-results-10-2-${'a'.repeat(64)}` };
    fetchMock
      .mockResolvedValueOnce(response({ id: 10, conclusion: 'failure' }))
      .mockResolvedValueOnce(
        response({
          artifacts: Array.from({ length: 100 }, (_, id) => ({ id, name: 'unrelated' })),
        }),
      )
      .mockResolvedValueOnce(
        response({ artifacts: [native, native, { id: 121, name: 'h3-results-11-1' }] }),
      );
    const result = await GET(request('?run=10'));
    const data = await result.json();
    expect(data.artifacts).toEqual([native]);
    expect(String(fetchMock.mock.calls[2][0])).toContain('artifacts?per_page=100&page=2');
    expect(storeVideoArtifact).not.toHaveBeenCalled();
  });
  it.each(['published', 'clips', 'scans'])(
    'answers a %s read with 204 when object storage is not configured',
    async (format) => {
      const result = await GET(request(`?run=10&artifact=20&format=${format}`));
      expect(result.status).toBe(204);
      expect(fetchMock).not.toHaveBeenCalled();
    },
  );
  it('adds a web rendition and poster only to clips whose sealed SHA256 has a receipt', async () => {
    mocked(videoStorageEnabled).mockReturnValue(true);
    const saved = servingArtifact(10, 20);
    const [source] = saved.sources;
    const cell = `${new Map(source.checksums).get('manifest.json')}:c1`;
    const originals = source.assets.filter(([path]) => path.startsWith('gpu/c1/'));
    const [first, ...others] = originals;
    const derived = {
      previewUrl: `https://store.test/h3-video-media/v1/objects/${'e'.repeat(64)}/web-h264-crf23.mp4`,
      posterUrl: `https://store.test/h3-video-media/v1/objects/${'f'.repeat(64)}/poster-f0-w672-q4.jpg`,
    };
    mocked(storedArtifacts).mockResolvedValue([saved.artifact]);
    mocked(readStoredArtifact).mockResolvedValue(saved);
    mocked(derivedMedia).mockResolvedValue(
      new Map([[new Map(source.checksums).get(first[0])!, derived]]),
    );
    const read = async () => {
      const clips = await GET(request('?run=10&artifact=20&format=clips'));
      const { sides } = await clips.json();
      return sides[cell].media.filter(([path]: [string]) => path.startsWith('gpu/c1/'));
    };
    // No receipt: neither field appears.
    expect(await read()).toEqual([[first[0], { ...first[1], ...derived }], ...others]);

    resetFakeNextCache();
    mocked(derivedMedia).mockRejectedValue(new Error('Blob list unavailable'));
    expect(await read()).toEqual(originals);
  });
  it('retains stored artifacts after GitHub removes them from the run', async () => {
    const artifact = {
      id: 20,
      name: 'h3-results-10-1',
      expired: false,
      size_in_bytes: 0,
      stored: true,
    };
    mocked(storedArtifacts).mockResolvedValue([artifact]);
    fetchMock
      .mockResolvedValueOnce(response({ id: 10, conclusion: 'success' }))
      .mockResolvedValueOnce(response({ artifacts: [] }));
    const result = await GET(request('?run=10'));
    const data = await result.json();
    expect(data.artifacts).toEqual([artifact]);
  });
  it('rejects invalid identifiers and removed reads without making requests', async () => {
    const rejected = await Promise.all(
      [
        '?run=../secret',
        '?artifact=123',
        // The CI run listing, the artifact ZIP download and the media alias were removed.
        '',
        '?page=2',
        '?run=10&artifact=20',
        '?run=10&artifact=20&format=media',
        '?run=10&format=published',
        '?run=10&format=clips',
        '?run=10&format=scans',
        '?run=10&artifact=20&format=toString',
      ].map((query) => GET(request(query))),
    );
    expect(new Set(rejected.map((result) => result.status))).toEqual(new Set([400]));
    expect(fetchMock).not.toHaveBeenCalled();
  });
});

describe('H3 published results in development', () => {
  const saved = {
    storageVersion: 1,
    runId: '10',
    artifact: { id: 20, name: 'h3-fidelity-10-1', stored: true },
    sources: [
      {
        id: '10',
        kind: 'fidelity',
        assets: [['clip.mp4', { url: 'https://cdn.example/clip.mp4' }]],
      },
    ],
  };

  it('reuses the published result without forwarded credentials', async () => {
    stubEnv('NODE_ENV', 'development');
    fetchMock.mockResolvedValueOnce(response(saved));
    const result = await GET(
      new NextRequest(
        'http://localhost/api/video-runs?run=10&artifact=20&format=published&origin=https://evil.example',
        { headers: { authorization: 'Bearer local-only', cookie: 'session=local-only' } },
      ),
    );
    expect(result.status).toBe(200);
    expect(await result.json()).toEqual(saved);
    expect(fetchMock).toHaveBeenCalledTimes(1);
    const [url, options] = fetchMock.mock.calls[0];
    expect(String(url)).toBe(
      'https://inferencex.semianalysis.com/api/video-runs?run=10&artifact=20&format=published',
    );
    expect(options).toMatchObject({ credentials: 'omit', redirect: 'error', cache: 'no-store' });
    expect(options?.headers).toBeUndefined();
    expect(options?.signal).toBeInstanceOf(AbortSignal);
    expect(storeVideoArtifact).not.toHaveBeenCalled();
  });

  it('reads the VideoGenX database instead of production when VIDEOGENX_SOURCE is database', async () => {
    stubEnv('NODE_ENV', 'development');
    stubEnv('VIDEOGENX_SOURCE', 'database');
    const history = { schemaVersion: 1 as const, entries: [], nextPage: null };
    mocked(databaseVideoHistory).mockResolvedValue({ page: history, complete: true });
    mocked(databasePublishedArtifact).mockResolvedValue(saved as never);
    const read = await GET(request('?format=history'));
    expect(await read.json()).toEqual(history);
    const result = await GET(request('?run=10&artifact=20&format=published'));
    expect(await result.json()).toEqual(saved);
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it.each([
    ['?run=10', { run: { id: 10 }, artifacts: [saved.artifact] }, '?run=10'],
    [
      '?format=history&pages=5',
      { schemaVersion: 1, entries: [], nextPage: null },
      '?format=history&page=1&pages=5',
    ],
  ])(
    'reuses the published read for %s, including retained artifacts',
    async (query, data, upstream) => {
      stubEnv('NODE_ENV', 'development');
      fetchMock.mockResolvedValueOnce(response(data));
      const result = await GET(request(query));
      expect(await result.json()).toEqual(data);
      expect(String(fetchMock.mock.calls[0][0])).toBe(
        `https://inferencex.semianalysis.com/api/video-runs${upstream}`,
      );
      expect(fetchMock).toHaveBeenCalledTimes(1);
    },
  );

  it('passes a production cache miss through without storing anything', async () => {
    stubEnv('NODE_ENV', 'development');
    fetchMock.mockResolvedValueOnce(new Response(null, { status: 204 }));
    const result = await GET(request('?run=10&artifact=20&format=published'));
    expect(result.status).toBe(204);
    expect(fetchMock).toHaveBeenCalledTimes(1);
    expect(storeVideoArtifact).not.toHaveBeenCalled();
  });

  it.each([
    ['clips', { runId: '10', artifactId: 20, sides: {} }],
    ['scans', { 'a:c1': [['measurement-r001-c001', { status: 'pending' }]] }],
  ])('reuses production’s %s of a published result', async (format, data) => {
    stubEnv('NODE_ENV', 'development');
    fetchMock.mockResolvedValueOnce(response(data));
    const query = `?run=10&artifact=20&format=${format}`;
    const result = await GET(request(query));
    expect(await result.json()).toEqual(data);
    expect(String(fetchMock.mock.calls[0][0])).toBe(
      `https://inferencex.semianalysis.com/api/video-runs${query}`,
    );
  });

  it.each([
    ['published', { ...saved, runId: '11' }],
    ['published', { ...saved, artifact: { id: 21 } }],
    ['published', { ...saved, sources: [] }],
    ['clips', { runId: '11', artifactId: 20, sides: {} }],
    ['clips', { runId: '10', artifactId: 21, sides: {} }],
  ])('rejects a mismatched or incomplete %s read', async (format, data) => {
    stubEnv('NODE_ENV', 'development');
    fetchMock.mockResolvedValueOnce(response(data));
    const result = await GET(request(`?run=10&artifact=20&format=${format}`));
    expect(result.status).toBe(502);
    expect(storeVideoArtifact).not.toHaveBeenCalled();
  });

  it('refuses a non-JSON production response instead of consuming it as stored media', async () => {
    stubEnv('NODE_ENV', 'development');
    const zip = new Response('not JSON', { headers: { 'Content-Type': 'application/zip' } });
    const cancel = vi.spyOn(zip.body!, 'cancel');
    fetchMock.mockResolvedValueOnce(zip);
    const result = await GET(request('?run=10&artifact=20&format=published'));
    expect(result.status).toBe(502);
    expect(cancel).toHaveBeenCalledOnce();
  });

  it('distinguishes a failed frame scan read from an unpublished result', async () => {
    stubEnv('NODE_ENV', 'production');
    stubEnv('VGX_VISUAL_PUBLIC', '1');
    mocked(videoStorageEnabled).mockReturnValue(true);
    mocked(storedClips).mockRejectedValueOnce(new Error('backend detail'));
    const result = await GET(request('?run=10&artifact=20&format=scans'));
    expect(result.status).toBe(503);
    expect(result.headers.get('cache-control')).toBe('private, no-store');
    expect(await result.json()).toEqual({ error: 'Frame scan read unavailable' });
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it('never publishes an uncached artifact through a production published read', async () => {
    stubEnv('NODE_ENV', 'production');
    mocked(videoStorageEnabled).mockReturnValue(true);
    const result = await GET(request('?run=10&artifact=20&format=published'));
    expect(result.status).toBe(204);
    expect(storedArtifacts).toHaveBeenCalledWith('10');
    expect(fetchMock).not.toHaveBeenCalled();
    expect(storeVideoArtifact).not.toHaveBeenCalled();
  });
});

const republish = () => POST(post({ runId: '10', artifactId: '20', mergeRunId: null }));

describe('explicit H3 publication', () => {
  const artifact = {
    id: 20,
    name: `h3-results-10-1-${'a'.repeat(64)}`,
    expired: false,
    size_in_bytes: 4,
    digest: `sha256:${'b'.repeat(64)}`,
    workflow_run: { id: 10, head_sha: 'c'.repeat(40) },
  };
  const unselected = { ...artifact, id: 21, name: `h3-results-10-1-${'e'.repeat(64)}` };
  const saved = { storageVersion: 1 as const, runId: '10', artifact, sources: [{ id: '10' }] };
  const selected = { manifestSha256: 'd'.repeat(64), sha256sumsSha256: 'f'.repeat(64) };
  const entry = (name: string) => ({
    name,
    manifest_sha256: selected.manifestSha256,
    sha256sums_sha256: selected.sha256sumsSha256,
  });
  const mergeBody = { runId: '10', mergeRunId: '99', selectionArtifactId: '7', artifactId: '20' };
  const receipt = {
    version: 2,
    runId: '10',
    artifactId: 20,
    artifactName: artifact.name,
    artifactDigest: artifact.digest,
    mergeRunId: '99',
    selected,
    sources: [{ id: '10', sha256: 'd'.repeat(64), checkoutSha: 'e'.repeat(40) }],
  };
  const repository = { full_name: 'SemiAnalysisAI/InferenceX', private: false };
  const selectionZip = (fields: object) =>
    zipSync({
      'video-publication-selection.json': strToU8(
        JSON.stringify({
          version: 1,
          source_run_id: '10',
          artifacts: [entry(artifact.name)],
          ...fields,
        }),
      ),
    });
  /**
   * GitHub as a merge approval reads it: source run 10 with both artifacts, Merge Ingest run 99
   * still in progress on main, and its selection artifact 7, which names artifact 20. `older` adds
   * selection artifact 6, as an earlier attempt of run 99 would have uploaded it. `meta` overrides
   * the metadata GitHub reports for each selection artifact.
   */
  function mockGithub({
    run = {},
    selection = {},
    older,
    meta = {},
  }: { run?: object; selection?: object; older?: object; meta?: object } = {}) {
    const zips: Record<string, Uint8Array> = {
      ...(older && { 6: selectionZip(older) }),
      7: selectionZip(selection),
    };
    fetchMock.mockImplementation((input, init) => {
      const url = String(input);
      const stored = /^https:\/\/storage\.test\/selection-(?<id>\d+)\.zip$/u.exec(url)?.groups!.id;
      if (stored) {
        const zip = zips[stored];
        const range = /^bytes=(?<start>\d+)-(?<end>\d+)$/u.exec(
          new Headers(init?.headers).get('range')!,
        )!.groups!;
        const [start, end] = [Number(range.start), Number(range.end)];
        return Promise.resolve(
          new Response(zip.slice(start, end + 1), {
            status: 206,
            headers: { 'Content-Range': `bytes ${start}-${end}/${zip.length}` },
          }),
        );
      }
      const path = url.replace('https://api.github.com/repos/SemiAnalysisAI/InferenceX', '');
      if (path === '/actions/artifacts/20/zip')
        return Promise.resolve(new Response(new Uint8Array([80, 75, 3, 4])));
      const download = /^\/actions\/artifacts\/(?<id>\d+)\/zip$/u.exec(path)?.groups!.id;
      if (download)
        return Promise.resolve(
          new Response(null, {
            status: 302,
            headers: { Location: `https://storage.test/selection-${download}.zip` },
          }),
        );
      const answers: Record<string, object> = {
        '/actions/runs/10/artifacts?per_page=100': { artifacts: [artifact, unselected] },
        '/actions/runs/99': {
          path: '.github/workflows/merge-ingest.yml',
          event: 'push',
          head_branch: 'main',
          head_sha: 'c'.repeat(40),
          status: 'in_progress',
          conclusion: null,
          repository,
          head_repository: repository,
          ...run,
        },
        [`/compare/${'c'.repeat(40)}...main`]: { status: 'identical' },
        ...Object.fromEntries(
          Object.entries(zips).map(([id, zip]) => [
            `/actions/artifacts/${id}`,
            {
              id: Number(id),
              name: 'video-publication-selection',
              expired: false,
              size_in_bytes: zip.length,
              workflow_run: { id: 99, head_sha: 'c'.repeat(40) },
              ...meta,
            },
          ]),
        ),
      };
      if (!(path in answers)) throw new Error(`Unexpected GitHub read: ${path}`);
      return Promise.resolve(response(answers[path]));
    });
  }
  it('rejects a missing secret or bearer before any external read or write', async () => {
    delete process.env.INVALIDATE_SECRET;
    const missingSecret = await POST(post({ runId: '10', artifactId: '20', mergeRunId: null }));
    expect(missingSecret.status).toBe(500);
    stubEnv('INVALIDATE_SECRET', 'test-secret');
    const unauthorized = await POST(
      post({ runId: '10', artifactId: '20', mergeRunId: null }, 'wrong'),
    );
    expect(unauthorized.status).toBe(401);
    expect(fetchMock).not.toHaveBeenCalled();
    expect(storeVideoArtifact).not.toHaveBeenCalled();
    expect(approveVideoPublication).not.toHaveBeenCalled();
  });

  it('rejects missing or malformed source, artifact and merge identities before external reads', async () => {
    stubEnv('INVALIDATE_SECRET', 'test-secret');
    mocked(videoStorageEnabled).mockReturnValue(true);
    for (const body of [
      { artifactId: '20', mergeRunId: null },
      { runId: '10', artifactId: '../20', mergeRunId: null },
      { runId: '10', artifactId: '9007199254740993', mergeRunId: null },
      { runId: '10', artifactId: '20' },
      { runId: '10', artifactId: '20', mergeRunId: '0', selectionArtifactId: '7' },
      { runId: '10', artifactId: '20', mergeRunId: '99' },
      { runId: '10', artifactId: '20', mergeRunId: null, selectionArtifactId: '7' },
      { runId: '10', mergeRunId: '99', selectionArtifactId: '7' },
    ]) {
      const result = await POST(post(body));
      expect(result.status).toBe(400);
    }
    expect(fetchMock).not.toHaveBeenCalled();
    expect(storeVideoArtifact).not.toHaveBeenCalled();
  });

  it.each([
    ['a pull_request run', { run: { event: 'pull_request' } }, 403],
    ["another workflow's run", { run: { path: '.github/workflows/run-sweep.yml' } }, 403],
    ['a failed run', { run: { status: 'completed', conclusion: 'failure' } }, 403],
    ['a cancelled run', { run: { status: 'completed', conclusion: 'cancelled' } }, 403],
    ['a selection made for another source run', { selection: { source_run_id: '11' } }, 403],
    ["another merge run's selection artifact", { meta: { workflow_run: { id: 98 } } }, 403],
    [
      'a selection that does not list the artifact',
      { selection: { artifacts: [entry(unselected.name)] } },
      409,
    ],
  ])('does not approve from %s', async (_, github, status) => {
    stubEnv('INVALIDATE_SECRET', 'test-secret');
    mocked(videoStorageEnabled).mockReturnValue(true);
    mocked(readStoredArtifact).mockResolvedValue(saved as never);
    mocked(approveVideoPublication).mockResolvedValue(receipt as never);
    mockGithub(github);
    const result = await POST(post(mergeBody));
    expect(result.status).toBe(status);
    expect(storeVideoArtifact).not.toHaveBeenCalled();
    expect(approveVideoPublication).not.toHaveBeenCalled();
    expect(recordVideoHistory).not.toHaveBeenCalled();
  });

  it('republishes without a merge run only an artifact that already holds an approval', async () => {
    stubEnv('INVALIDATE_SECRET', 'test-secret');
    mocked(videoStorageEnabled).mockReturnValue(true);
    // Never stored, then stored without a receipt: refused, and nothing is downloaded or written.
    const neverStored = await republish();
    mocked(storedArtifacts).mockResolvedValue([artifact]);
    mocked(readStoredArtifact).mockResolvedValue(saved as never);
    mocked(readVideoPublication).mockResolvedValueOnce(null);
    for (const refused of [neverStored, await republish()]) {
      expect(refused.status).toBe(409);
      expect(await refused.json()).toEqual({ error: 'Artifact has no approval to republish' });
    }
    expect(recordVideoHistory).not.toHaveBeenCalled();
    expect(recordClips).not.toHaveBeenCalled();
    mocked(readVideoPublication).mockResolvedValue(receipt as never);
    const result = await republish();
    expect(result.status).toBe(200);
    expect(await result.json()).toEqual({ ...receipt, quality: null, selectedArtifactIds: null });
    expect(recordVideoHistory).toHaveBeenCalledExactlyOnceWith(saved, receipt);
    expect(storeVideoArtifact).not.toHaveBeenCalled();
    expect(approveVideoPublication).not.toHaveBeenCalled();
  });

  it('stores the clips after the quality they carry, and fails a publication without them', async () => {
    stubEnv('INVALIDATE_SECRET', 'test-secret');
    mocked(videoStorageEnabled).mockReturnValue(true);
    mocked(storedArtifacts).mockResolvedValue([artifact]);
    mocked(readStoredArtifact).mockResolvedValue(saved as never);
    mocked(readVideoPublication).mockResolvedValue(receipt as never);
    const steps: string[] = [];
    mocked(publishVideoQuality).mockImplementationOnce(async () => {
      await Promise.resolve();
      steps.push('quality');
      return null;
    });
    mocked(recordClips).mockImplementationOnce(([{ runId, artifact: stored }]) => {
      steps.push(`clips of ${runId}/${stored.id}`);
      return Promise.resolve([]);
    });
    const published = await republish();
    expect(published.status).toBe(200);
    expect(steps).toEqual(['quality', 'clips of 10/20']);
    mocked(recordClips).mockResolvedValueOnce(['run 10 artifact 20: Blob unavailable']);
    const failed = await republish();
    expect(failed.status).toBe(502);
  });

  it('publishes a run whose quality is missing or cannot be attached', async () => {
    stubEnv('INVALIDATE_SECRET', 'test-secret');
    mocked(videoStorageEnabled).mockReturnValue(true);
    mocked(readStoredArtifact).mockResolvedValue(saved as never);
    mocked(approveVideoPublication).mockResolvedValue(receipt as never);
    mocked(publishVideoQuality).mockRejectedValueOnce(new Error('quality listing failed'));
    mockGithub({ selection: { artifacts: [entry(artifact.name), entry(unselected.name)] } });
    const result = await POST(post(mergeBody));
    expect(result.status).toBe(200);
    // Every artifact of the selection is named, so the job can tell a partial publication.
    expect(await result.json()).toEqual({
      ...receipt,
      quality: 'failed',
      selectedArtifactIds: [artifact.id, unselected.id],
    });
    expect(recordVideoHistory).toHaveBeenCalledExactlyOnceWith(saved, receipt);
  });

  it('backfills History and clips only for an authorized exact backfill request', async () => {
    stubEnv('INVALIDATE_SECRET', 'test-secret');
    mocked(videoStorageEnabled).mockReturnValue(true);
    const unauthorized = await POST(post({ history: 'backfill' }, 'wrong'));
    expect(unauthorized.status).toBe(401);
    const rejected = await Promise.all(
      [{ history: 'backfill', runId: '10' }, { history: 'rebuild' }].map((body) =>
        POST(post(body)),
      ),
    );
    expect(rejected.map((item) => item.status)).toEqual([400, 400]);
    expect(recordVideoHistory).not.toHaveBeenCalled();
    const result = await POST(post({ history: 'backfill' }));
    expect(result.status).toBe(200);
    expect(await result.json()).toEqual({
      entries: 1,
      built: 1,
      skipped: 0,
      clips: { artifacts: 1, built: 1, failed: 0 },
    });
    expect(recordVideoHistory).toHaveBeenCalledExactlyOnceWith(null, null);
    mocked(recordVideoHistory).mockRejectedValueOnce(new Error('list failed'));
    const failed = await POST(post({ history: 'backfill' }));
    expect(failed.status).toBe(502);
    expect(fetchMock).not.toHaveBeenCalled();
    expect(approveVideoPublication).not.toHaveBeenCalled();
  });

  it('downloads only the named artifact on an authorized cold publication', async () => {
    stubEnv('INVALIDATE_SECRET', 'test-secret');
    mocked(videoStorageEnabled).mockReturnValue(true);
    mocked(readStoredArtifact).mockResolvedValueOnce(null);
    mocked(storeVideoArtifact).mockResolvedValueOnce(saved as never);
    mocked(approveVideoPublication).mockResolvedValue(receipt as never);
    mockGithub();
    const result = await POST(post(mergeBody));
    expect(result.status).toBe(200);
    expect(storeVideoArtifact).toHaveBeenCalledWith(
      '10',
      artifact,
      expect.any(Blob),
      expect.any(AbortSignal),
      { artifact, ...selected },
    );
    expect(readStoredArtifact).toHaveBeenCalledTimes(1);
    expect(fetchMock.mock.calls.filter(([url]) => String(url).endsWith('/zip'))).toHaveLength(2);
  });

  it('keeps an existing index readable if approval storage fails', async () => {
    stubEnv('INVALIDATE_SECRET', 'test-secret');
    mocked(videoStorageEnabled).mockReturnValue(true);
    mocked(readStoredArtifact).mockResolvedValue(saved as never);
    mocked(storedArtifacts).mockResolvedValue([artifact]);
    mocked(approveVideoPublication).mockRejectedValue(new Error('approval storage failed'));
    mockGithub();
    const failed = await POST(post(mergeBody));
    expect(failed.status).toBe(502);
    const result = await GET(request('?run=10&artifact=20&format=published'));
    expect(await result.json()).toEqual(saved);
    expect(storeVideoArtifact).not.toHaveBeenCalled();
  });
});
