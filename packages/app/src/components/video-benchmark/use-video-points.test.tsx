// @test-environment jsdom
import { act, createElement } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, describe, expect, it, vi } from 'bun:test';
import { stubGlobal, unstubAllGlobals } from '@/test/helpers';

import { liveHistoryEntry, type VideoHistoryPage } from './history';
import { referenceQualityFixture } from './reference-quality.fixture';
import { useVideoPoints } from './use-video-points';

const empty: VideoHistoryPage = { schemaVersion: 1, entries: [], nextPage: null };
const live: VideoHistoryPage = {
  schemaVersion: 1,
  entries: [liveHistoryEntry(referenceQualityFixture(20).stored)],
  nextPage: null,
};
const initial = { pages: [empty], replay: false };

function Probe({ runId }: { runId: string | null }) {
  const { namedSource, error } = useVideoPoints(runId, initial);
  return createElement('output', null, error === null ? namedSource : 'failed');
}

let root: Root;
afterEach(() => {
  act(() => root.unmount());
  unstubAllGlobals();
});

describe('useVideoPoints live overlay', () => {
  it('reports a failed live read and reads a dismissed run again', async () => {
    const fetch = vi
      .fn()
      .mockResolvedValueOnce(new Response(null, { status: 502 }))
      .mockResolvedValueOnce(Response.json(live));
    stubGlobal('fetch', fetch);
    (globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
    const container = document.createElement('div');
    root = createRoot(container);
    const render = async (runId: string | null) => {
      await act(async () => {
        root.render(createElement(Probe, { runId }));
        await Promise.resolve();
      });
    };

    await render('123');
    expect(container.textContent).toBe('failed');
    await render(null);
    await render('123');
    expect(fetch).toHaveBeenCalledTimes(2);
    expect(container.textContent).toBe('live');
  });
});

function ReadProbe() {
  const { points, error, loading } = useVideoPoints(null);
  return createElement(
    'output',
    null,
    JSON.stringify({ points: points.length, failed: error !== null, loading }),
  );
}

describe('useVideoPoints History read', () => {
  it('keeps an incomplete page but reports the read as failed, so retry stays available', async () => {
    const page: VideoHistoryPage = {
      schemaVersion: 1,
      entries: [{ ...live.entries[0], approved: true }],
      nextPage: null,
    };
    stubGlobal(
      'fetch',
      vi
        .fn()
        .mockResolvedValueOnce(Response.json(page, { headers: { 'X-VideoGenX-Incomplete': '1' } })),
    );
    (globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
    const container = document.createElement('div');
    root = createRoot(container);
    await act(async () => {
      root.render(createElement(ReadProbe));
      await new Promise<void>((resolve) => {
        setTimeout(resolve, 0);
      });
    });
    const read = JSON.parse(container.textContent ?? '{}') as {
      points: number;
      failed: boolean;
      loading: boolean;
    };
    expect(read.points).toBeGreaterThan(0);
    expect(read).toMatchObject({ failed: true, loading: false });
  });
});

/** Lets the History read and the later-page read that follows it land. */
const settle = () =>
  act(async () => {
    for (let tick = 0; tick < 5; tick++)
      await new Promise<void>((resolve) => {
        setTimeout(resolve, 0);
      });
  });

let retryRead = () => {};
function PublishedProbe() {
  const { published, retry } = useVideoPoints(null);
  retryRead = retry;
  return createElement('output', null, published === null ? 'unknown' : String(published.length));
}

describe('useVideoPoints earlier pages', () => {
  it('forgets the earlier pages a retry could not read again', async () => {
    const first: VideoHistoryPage = { schemaVersion: 1, entries: [], nextPage: 6 };
    const later: VideoHistoryPage = {
      schemaVersion: 1,
      entries: [{ ...live.entries[0], approved: true }],
      nextPage: null,
    };
    stubGlobal(
      'fetch',
      vi
        .fn()
        .mockResolvedValueOnce(Response.json(first))
        .mockResolvedValueOnce(Response.json(later))
        .mockResolvedValueOnce(Response.json(first))
        .mockResolvedValueOnce(
          Response.json(later, { headers: { 'X-VideoGenX-Incomplete': '1' } }),
        ),
    );
    (globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
    const container = document.createElement('div');
    root = createRoot(container);
    act(() => root.render(createElement(PublishedProbe)));
    await settle();
    expect(container.textContent).not.toBe('unknown');
    act(() => retryRead());
    await settle();
    // The reread's earlier pages came back partial, so the first read's must not stand in.
    expect(container.textContent).toBe('unknown');
  });
});
