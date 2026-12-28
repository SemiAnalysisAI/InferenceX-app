import { afterEach, beforeEach, describe, expect, it, vi, mock } from 'bun:test';
import { mocked, stubEnv, unstubAllEnvs } from '@/test/helpers';
import { GET } from '@/app/api/video-runs/route';
import { artifactClips } from '@/components/video-benchmark/artifact-clips';
import { VIDEO_HISTORY_MAX_PAGES, videoHistoryEntry } from '@/components/video-benchmark/history';
import { referenceQualityFixture } from '@/components/video-benchmark/reference-quality.fixture';
import { loadVideoPageData } from './video-page-data';

mock.module('@/app/api/video-runs/route', () => ({ GET: vi.fn() }));
beforeEach(() => stubEnv('BLOB_READ_WRITE_TOKEN', 'test-token'));
afterEach(() => {
  vi.resetAllMocks();
  unstubAllEnvs();
});

describe('VideoGenX first document', () => {
  it('loads the complete bounded cohort and only its URL-selected named media before rendering', async () => {
    const original = referenceQualityFixture(20, '123', 7);
    const named = referenceQualityFixture(20, '456', 8, 'b'.repeat(64), 'NVIDIA H100');
    const path = named.attachment.pairs[0].candidate.media_path;
    named.stored.sources[0].assets = [[path, { url: '/named.mp4', downloadUrl: '/named.mp4' }]];
    mocked(GET).mockImplementation(async (request) => {
      const query = request.nextUrl.searchParams;
      if (query.get('format') === 'history') {
        expect([query.get('page'), query.get('pages')]).toEqual([
          '1',
          String(VIDEO_HISTORY_MAX_PAGES),
        ]);
        return Response.json(
          {
            schemaVersion: 1,
            entries: [original.stored, named.stored].map((saved) => videoHistoryEntry(saved, null)),
            nextPage: null,
          },
          { headers: { 'X-VideoGenX-Replay': '1' } },
        );
      }
      expect(query.toString()).toBe('format=clips&run=456&artifact=8');
      return await Promise.resolve(Response.json(artifactClips(named.stored)));
    });
    const initial = await loadVideoPageData({ unofficialrun: '456' });
    expect(initial.state.unofficialRun).toBe('456');
    expect(initial.history?.pages[0].entries).toHaveLength(2);
    expect(initial.history?.replay).toBe(true);
    const sides = Object.values(initial.sides);
    expect(sides).toHaveLength(1);
    expect(sides[0]?.hardwareKey).toBe('h100');
    expect(sides[0]?.media.get(path)?.url).toBe('/named.mp4');
    expect(GET).toHaveBeenCalledTimes(2);
  });

  it('leaves an incomplete History read to the browser instead of seeding it', async () => {
    const { stored } = referenceQualityFixture(20);
    mocked(GET).mockResolvedValueOnce(
      Response.json(
        {
          schemaVersion: 1,
          entries: [
            {
              ...videoHistoryEntry(stored, null),
              approved: false,
              sources: [],
              error: 'Stored result unavailable',
            },
          ],
          nextPage: null,
        },
        { headers: { 'X-VideoGenX-Incomplete': '1' } },
      ),
    );
    const initial = await loadVideoPageData({});
    expect(initial.history).toBeNull();
    expect(initial.sides).toEqual({});
    expect(GET).toHaveBeenCalledTimes(1);
  });
  it('seeds History from the database read when VIDEOGENX_SOURCE is database and Blob has no token', async () => {
    stubEnv('BLOB_READ_WRITE_TOKEN', '');
    stubEnv('VIDEOGENX_SOURCE', 'database');
    const page = { schemaVersion: 1, entries: [], nextPage: null };
    mocked(GET).mockResolvedValue(Response.json(page));
    const initial = await loadVideoPageData({});
    expect(initial.history?.pages).toEqual([page]);
  });
});
