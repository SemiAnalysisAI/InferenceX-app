import { afterEach, beforeEach, describe, expect, it, vi, mock } from 'bun:test';
import {
  advanceTimersByTimeAsync,
  mocked,
  stubEnv,
  unstubAllEnvs,
  useFakeTimers,
  useRealTimers,
} from '@/test/helpers';
import { fakeNextCache, resetFakeNextCache } from '@/lib/testing/fake-next-cache';
import type { ArtifactClips } from '@/components/video-benchmark/artifact-clips';
import type { VideoHistoryPage } from '@/components/video-benchmark/history';

const frameScans = vi.fn();
mock.module('./video-visual', () => ({ frameScans }));
mock.module('./video-clips-store', () => ({ storedClips: vi.fn(), VIDEO_CLIPS_PROJECTION: 1 }));
mock.module('next/cache', () => fakeNextCache);
mock.module('@semianalysisai/inferencex-db/connection', () => ({ FIXTURES_MODE: false }));
mock.module('./video-history-store', () => ({ publishedVideoHistory: vi.fn() }));
mock.module('./video-db-read', () => ({
  databaseVideoHistory: vi.fn(),
  databasePublishedArtifact: vi.fn(),
}));
mock.module('./video-storage', () => ({
  storedArtifacts: vi.fn(),
  readPublishedArtifact: vi.fn(),
  derivedMedia: vi.fn(),
  videoStorageEnabled: vi.fn(() => true),
}));

// Imported after mock.module so the read cache is built on the fake next/cache.
const { storedClips } = await import('./video-clips-store');
const { publishedVideoHistory } = await import('./video-history-store');
const { databasePublishedArtifact, databaseVideoHistory } = await import('./video-db-read');
const { readPublishedArtifact, derivedMedia, storedArtifacts } = await import('./video-storage');
const { cachedPublishedArtifact, cachedPublishedClips, cachedVideoHistory, publishedScans } =
  await import('./video-read-cache');

const page = (entries: VideoHistoryPage['entries'] = []): VideoHistoryPage => ({
  schemaVersion: 1,
  entries,
  nextPage: null,
});
const artifact = { id: 20, name: 'h3-results-10-1', expired: false, size_in_bytes: 0 };
const saved = { storageVersion: 1 as const, runId: '10', artifact, sources: [] };
/** What `saved` projects to; a stored file differs from it by its one side. */
const projected: ArtifactClips = { runId: '10', artifactId: 20, sides: {} };
const side = {
  records: [],
  media: [],
  fileChecks: [],
  referenceFamily: null,
  quality: [],
  unscored: [],
  cfg: null,
};
const clips: ArtifactClips = { ...projected, sides: { 'a:c1': side } };

beforeEach(() => {
  mocked(derivedMedia).mockResolvedValue(new Map());
});
afterEach(() => {
  unstubAllEnvs();
  resetFakeNextCache();
  vi.resetAllMocks();
});

describe('shared VideoGenX read cache', () => {
  it('keeps an empty first page but not pages past the end, so arbitrary page numbers add no entries', async () => {
    mocked(publishedVideoHistory).mockResolvedValue({ page: page(), complete: true });
    await cachedVideoHistory(1, 1);
    await cachedVideoHistory(1, 1);
    await cachedVideoHistory(9000, 1);
    await cachedVideoHistory(9000, 1);
    expect(publishedVideoHistory).toHaveBeenCalledTimes(3);
  });

  it('retains a published artifact but keeps looking for an absent one', async () => {
    mocked(storedArtifacts).mockImplementation((runId) =>
      Promise.resolve(runId === '10' ? [artifact] : []),
    );
    mocked(readPublishedArtifact).mockResolvedValue({ saved, complete: true });
    await expect(cachedPublishedArtifact('10', '20')).resolves.toEqual(saved);
    await expect(cachedPublishedArtifact('10', '20')).resolves.toEqual(saved);
    expect(readPublishedArtifact).toHaveBeenCalledTimes(1);
    await expect(cachedPublishedArtifact('11', '20')).resolves.toBeNull();
    await expect(cachedPublishedArtifact('11', '20')).resolves.toBeNull();
    expect(storedArtifacts).toHaveBeenCalledTimes(3);
    // A failed quality read still serves the media but is read again next time.
    mocked(storedArtifacts).mockResolvedValue([{ ...artifact, id: 21 }]);
    mocked(readPublishedArtifact).mockResolvedValue({ saved, complete: false });
    await expect(cachedPublishedArtifact('12', '21')).resolves.toEqual(saved);
    await expect(cachedPublishedArtifact('12', '21')).resolves.toEqual(saved);
    expect(readPublishedArtifact).toHaveBeenCalledTimes(3);
  });

  it('reads stored clips without their artifact, and projects an artifact only until it has some', async () => {
    mocked(storedArtifacts).mockResolvedValue([artifact]);
    mocked(readPublishedArtifact).mockResolvedValue({ saved, complete: true });
    mocked(storedClips).mockResolvedValueOnce(null).mockResolvedValue(clips);
    await expect(cachedPublishedClips('10', '20')).resolves.toEqual(projected);
    expect(readPublishedArtifact).toHaveBeenCalledTimes(1);
    await expect(cachedPublishedClips('10', '20')).resolves.toEqual(clips);
    await expect(cachedPublishedClips('10', '20')).resolves.toEqual(clips);
    expect(storedClips).toHaveBeenCalledTimes(2);
    expect(readPublishedArtifact).toHaveBeenCalledTimes(1);
    expect(derivedMedia).toHaveBeenCalledTimes(1);
    mocked(storedArtifacts).mockResolvedValue([]);
    mocked(storedClips).mockResolvedValue(null);
    await expect(cachedPublishedClips('11', '20')).resolves.toBeNull();
  });

  it('distinguishes disabled scans from a stalled store and resumes after the query drains', async () => {
    mocked(storedClips).mockResolvedValue(clips);
    await expect(publishedScans('10', '20')).resolves.toBeNull();
    expect(frameScans).not.toHaveBeenCalled();
    stubEnv('VGX_VISUAL_PUBLIC', '1');
    const scans = { 'a:c1': [['measurement-r001-c001', { status: 'pending' }]] };
    const stalled = Promise.withResolvers<typeof scans>();
    frameScans.mockReturnValueOnce(stalled.promise);
    useFakeTimers();
    try {
      const first = publishedScans('10', '20').catch((error: Error) => error.message);
      await advanceTimersByTimeAsync(3000);
      expect(await first).toContain('timed out');
    } finally {
      useRealTimers();
    }
    await expect(publishedScans('10', '20')).rejects.toThrow('still running');
    expect(frameScans).toHaveBeenCalledTimes(1);
    stalled.resolve(scans);
    frameScans.mockResolvedValue(scans);
    await expect(publishedScans('10', '20')).resolves.toEqual(scans as never);
    expect(frameScans).toHaveBeenLastCalledWith(clips);
    frameScans.mockRejectedValueOnce(new Error('database unavailable'));
    await expect(publishedScans('10', '20')).rejects.toThrow('database unavailable');
  });

  it('caches each read source apart, so turning VIDEOGENX_SOURCE on never serves Blob values', async () => {
    const blob = page([{ id: 'blob' } as VideoHistoryPage['entries'][number]]);
    const database = page([{ id: 'database' } as VideoHistoryPage['entries'][number]]);
    const stored = { ...saved, runId: 'database' };
    mocked(publishedVideoHistory).mockResolvedValue({ page: blob, complete: true });
    mocked(databaseVideoHistory).mockResolvedValue({ page: database, complete: true });
    mocked(storedArtifacts).mockResolvedValue([artifact]);
    mocked(readPublishedArtifact).mockResolvedValue({ saved, complete: true });
    mocked(databasePublishedArtifact).mockResolvedValue(stored);
    mocked(storedClips).mockResolvedValue(clips);
    await expect(cachedVideoHistory(1, 1)).resolves.toMatchObject({ page: blob });
    await expect(cachedPublishedArtifact('10', '20')).resolves.toEqual(saved);
    await expect(cachedPublishedClips('10', '20')).resolves.toEqual(clips);
    stubEnv('VIDEOGENX_SOURCE', 'database');
    await expect(cachedVideoHistory(1, 1)).resolves.toMatchObject({ page: database });
    await expect(cachedPublishedArtifact('10', '20')).resolves.toEqual(stored);
    await expect(cachedPublishedClips('10', '20')).resolves.toEqual({
      ...projected,
      runId: 'database',
    });
  });
});
