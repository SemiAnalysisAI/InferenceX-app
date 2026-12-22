import { afterEach, beforeEach, describe, expect, it, vi, mock } from 'bun:test';
import { mocked } from '@/test/helpers';
import { fakeNextCache, resetFakeNextCache } from '@/lib/testing/fake-next-cache';
import type { VideoHistoryPage } from '@/components/video-benchmark/history';

const visualRead = vi.fn();
mock.module('./video-visual', () => ({ withVisualChecks: visualRead }));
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
const { publishedVideoHistory } = await import('./video-history-store');
const { databasePublishedArtifact, databaseVideoHistory } = await import('./video-db-read');
const { readPublishedArtifact, derivedMedia, storedArtifacts } = await import('./video-storage');
const { cachedPublishedArtifact, cachedPublishedVisual, cachedVideoHistory } =
  await import('./video-read-cache');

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
  delete process.env.VGX_VISUAL_PUBLIC;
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

  it('keeps serving the approved media when the optional visual store stalls or is disabled', async () => {
    mocked(storedArtifacts).mockResolvedValue([artifact]);
    mocked(readPublishedArtifact).mockResolvedValue({ saved, complete: true });
    const stalled = Promise.withResolvers<typeof saved>();
    visualRead.mockReturnValueOnce(stalled.promise);
    process.env.VGX_VISUAL_PUBLIC = '1';
    await expect(cachedPublishedArtifact('10', '20')).resolves.toEqual({
      ...saved,
      visual: [],
      visualUnavailable: true,
    });
    await expect(cachedPublishedArtifact('10', '20')).resolves.toEqual({
      ...saved,
      visual: [],
      visualUnavailable: true,
    });
    expect(visualRead).toHaveBeenCalledTimes(1);
    stalled.resolve(saved);
    visualRead.mockResolvedValueOnce({ ...saved, visual: [] });
    await expect(cachedPublishedArtifact('10', '20')).resolves.toEqual({ ...saved, visual: [] });
    delete process.env.VGX_VISUAL_PUBLIC;
    await expect(cachedPublishedArtifact('10', '20')).resolves.toEqual(saved);
    expect(visualRead).toHaveBeenCalledTimes(2);
  });

  it('retries a cold scan read after its stalled query drains without reloading media', async () => {
    mocked(storedArtifacts).mockResolvedValue([artifact]);
    mocked(readPublishedArtifact).mockResolvedValue({ saved, complete: true });
    const stalled = Promise.withResolvers<typeof saved>();
    visualRead.mockReturnValueOnce(stalled.promise);
    process.env.VGX_VISUAL_PUBLIC = '1';
    await expect(cachedPublishedArtifact('10', '20')).resolves.toMatchObject({
      visual: [],
      visualUnavailable: true,
    });
    await expect(cachedPublishedVisual('10', '20')).resolves.toEqual({ status: 'unavailable' });
    expect(visualRead).toHaveBeenCalledTimes(1);
    stalled.resolve(saved);
    await stalled.promise;
    const visual = Array.from({ length: 20 }, (_, index) => ({
      cell: 'c1',
      slot: `measurement-r001-c${String(index + 1).padStart(3, '0')}`,
      mediaSha: 'f'.repeat(64),
      assessment: { status: 'pending' as const },
    }));
    visualRead.mockResolvedValueOnce({ ...saved, visual });
    await expect(cachedPublishedVisual('10', '20')).resolves.toEqual({
      status: 'available',
      visual,
    });
    expect(readPublishedArtifact).toHaveBeenCalledTimes(1);
    delete process.env.VGX_VISUAL_PUBLIC;
    await expect(cachedPublishedVisual('10', '20')).resolves.toEqual({ status: 'absent' });
    expect(visualRead).toHaveBeenCalledTimes(2);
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
    await expect(cachedVideoHistory(1, 1)).resolves.toMatchObject({ page: blob });
    await expect(cachedPublishedArtifact('10', '20')).resolves.toEqual(saved);
    process.env.VIDEOGENX_SOURCE = 'database';
    await expect(cachedVideoHistory(1, 1)).resolves.toMatchObject({ page: database });
    await expect(cachedPublishedArtifact('10', '20')).resolves.toEqual(stored);
  });
});
