import { afterEach, beforeEach, describe, expect, it, vi } from 'bun:test';
import { stubGlobal, unstubAllGlobals } from '@/test/helpers';

import {
  STAR_COUNT_FAILURE_BACKOFF_MS,
  STAR_COUNT_STORAGE_KEY,
  STAR_COUNT_TTL_MS,
  STAR_COUNT_URL,
  loadGitHubStarCount,
} from './github-star-count';

const fetchMock = vi.fn();
let storage: Map<string, string>;

beforeEach(() => {
  storage = new Map();
  stubGlobal('localStorage', {
    getItem: (key: string) => storage.get(key) ?? null,
    setItem: (key: string, value: string) => storage.set(key, value),
  });
  stubGlobal('fetch', fetchMock);
  fetchMock.mockReset();
});

afterEach(() => {
  unstubAllGlobals();
});

const ok = (count: number) => ({
  ok: true,
  json: () => Promise.resolve({ stars: count }),
});
const rateLimited = { ok: false, json: () => Promise.resolve({}) };

describe('loadGitHubStarCount', () => {
  it('reads the same-origin route instead of the GitHub API', async () => {
    fetchMock.mockResolvedValue(ok(42));
    expect(await loadGitHubStarCount(1_000)).toBe(42);
    expect(STAR_COUNT_URL).toBe('/api/v1/github-stars');
    expect(fetchMock).toHaveBeenCalledWith('/api/v1/github-stars');
  });

  it('caches a successful count for the TTL', async () => {
    fetchMock.mockResolvedValue(ok(42));
    expect(await loadGitHubStarCount(1_000)).toBe(42);
    expect(await loadGitHubStarCount(1_000 + STAR_COUNT_TTL_MS - 1)).toBe(42);
    expect(fetchMock).toHaveBeenCalledTimes(1);
  });

  it('backs off after a failure instead of retrying every load', async () => {
    fetchMock.mockResolvedValue(rateLimited);
    expect(await loadGitHubStarCount(1_000)).toBeNull();
    expect(await loadGitHubStarCount(1_000 + STAR_COUNT_FAILURE_BACKOFF_MS - 1)).toBeNull();
    expect(fetchMock).toHaveBeenCalledTimes(1);

    fetchMock.mockResolvedValue(ok(7));
    expect(await loadGitHubStarCount(1_000 + STAR_COUNT_FAILURE_BACKOFF_MS)).toBe(7);
    expect(fetchMock).toHaveBeenCalledTimes(2);
  });

  it('keeps the last known count during backoff', async () => {
    storage.set(STAR_COUNT_STORAGE_KEY, JSON.stringify({ count: 5, fetchedAt: 0 }));
    fetchMock.mockRejectedValue(new Error('network'));
    const now = STAR_COUNT_TTL_MS + 1;
    expect(await loadGitHubStarCount(now)).toBe(5);
    expect(await loadGitHubStarCount(now + 1)).toBe(5);
    expect(fetchMock).toHaveBeenCalledTimes(1);
    expect(JSON.parse(storage.get(STAR_COUNT_STORAGE_KEY)!)).toEqual({
      count: 5,
      fetchedAt: 0,
      failedAt: now,
    });
  });

  it('keeps a newer count another tab stored while this request was failing', async () => {
    storage.set(STAR_COUNT_STORAGE_KEY, JSON.stringify({ count: 100, fetchedAt: 0 }));
    const now = STAR_COUNT_TTL_MS + 1;
    const { promise, reject } = Promise.withResolvers<never>();
    fetchMock.mockReturnValue(promise);
    const load = loadGitHubStarCount(now);
    storage.set(STAR_COUNT_STORAGE_KEY, JSON.stringify({ count: 250, fetchedAt: now }));
    reject(new Error('network'));
    expect(await load).toBe(250);
    expect(JSON.parse(storage.get(STAR_COUNT_STORAGE_KEY)!).count).toBe(250);
    expect(await loadGitHubStarCount(now + 1)).toBe(250);
  });

  it('keeps a first count another tab stored while this request was failing', async () => {
    const now = 5_000_000;
    const { promise, reject } = Promise.withResolvers<never>();
    fetchMock.mockReturnValue(promise);
    const load = loadGitHubStarCount(now);
    storage.set(STAR_COUNT_STORAGE_KEY, JSON.stringify({ count: 250, fetchedAt: now }));
    reject(new Error('network'));
    await load;
    expect(await loadGitHubStarCount(now + 60_000)).toBe(250);
    expect(fetchMock).toHaveBeenCalledTimes(1);
  });
});
