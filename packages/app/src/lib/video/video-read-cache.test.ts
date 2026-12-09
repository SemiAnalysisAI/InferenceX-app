import { afterEach, beforeEach, describe, expect, it, vi, mock } from 'bun:test';
import { mocked } from '@/test/helpers';
import { fakeNextCache, resetFakeNextCache } from '@/lib/testing/fake-next-cache';
import type { VideoHistoryPage } from '@/components/video-benchmark/history';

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
}));

// Imported after mock.module so the read cache is built on the fake next/cache.
const { publishedVideoHistory } = await import('./video-history-store');
const { databasePublishedArtifact, databaseVideoHistory } = await import('./video-db-read');
const { readPublishedArtifact, derivedMedia, storedArtifacts } = await import('./video-storage');
const { cachedPublishedArtifact, cachedVideoHistory } = await import('./video-read-cache');

const page = (entries: VideoHistoryPage['entries'] = []): VideoHistoryPage => ({
  schemaVersion: 1,
  entries,
  nextPage: null,
});
const artifact = { id: 20, name: 'h3-results-10-1', expired: false, size_in_bytes: 0 };
const saved = { storageVersion: 1 as const, runId: '10', artifact, sources: [] };

beforeEach(() => {
  mocked(derivedMedia).mockResolvedValue(new Map());
});
afterEach(() => {
  delete process.env.VIDEOGENX_SOURCE;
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

  it('reads the VideoGenX database only when VIDEOGENX_SOURCE is database', async () => {
    mocked(publishedVideoHistory).mockResolvedValue({ page: page(), complete: false });
    mocked(databaseVideoHistory).mockResolvedValue({ page: page(), complete: false });
    mocked(storedArtifacts).mockResolvedValue([]);
    await cachedVideoHistory(1, 1);
    await cachedPublishedArtifact('10', '20');
    expect(databaseVideoHistory).not.toHaveBeenCalled();
    expect(databasePublishedArtifact).not.toHaveBeenCalled();
    process.env.VIDEOGENX_SOURCE = 'database';
    mocked(databasePublishedArtifact).mockResolvedValue(saved);
    await cachedVideoHistory(1, 1);
    await expect(cachedPublishedArtifact('10', '20')).resolves.toEqual(saved);
    expect(publishedVideoHistory).toHaveBeenCalledTimes(1);
    expect(storedArtifacts).toHaveBeenCalledTimes(1);
  });
});
