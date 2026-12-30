// @test-environment jsdom
import { onlineManager, QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { act } from 'react';
import { createRoot, hydrateRoot, type Root } from 'react-dom/client';
import { renderToString } from 'react-dom/server';
import { prerender } from 'react-dom/static';
import { afterEach, expect, it, vi, mock } from 'bun:test';
import { stubGlobal, unstubAllGlobals, withoutMapGroupBy } from '@/test/helpers';
import { click, eventually, get, render as mount } from '@/test/dom';
import VideoResultsClips from './VideoResultsClips';
import VideoFrameScan from './VideoFrameScan';
import { artifactClips } from './artifact-clips';
import { videoHistoryEntry, type VideoHistoryPage } from './history';
import { namedRunPoints } from './points';
import { referenceQualityFixture } from './reference-quality.fixture';
import { publishedResultsSide, resultsClipGroups } from './results-clips';
import { useVideoPoints } from './use-video-points';
import { videoClipSourceKey } from './initial-data';

mock.module('@/lib/i18n/use-locale', () => ({ useLocale: () => 'en' }));

let root: Root | undefined;
let container: HTMLDivElement | undefined;
afterEach(() => {
  if (root) act(() => root?.unmount());
  container?.remove();
  unstubAllGlobals();
  vi.restoreAllMocks();
});

it.each([true, false])(
  'renders seeded points/media (available=%s) before effects and hydrates without refetching',
  async (available) => {
    stubGlobal('IS_REACT_ACT_ENVIRONMENT', true);
    const fetch = vi.fn();
    stubGlobal('fetch', fetch);
    vi.spyOn(HTMLMediaElement.prototype, 'pause').mockImplementation(() => {});
    vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockReturnValue(null);
    const fixture = referenceQualityFixture(20);
    const path = fixture.attachment.pairs[0].candidate.media_path;
    fixture.stored.sources[0].assets = [
      [path, { url: '/retained.mp4', downloadUrl: '/retained.mp4' }],
    ];
    const page: VideoHistoryPage = {
      schemaVersion: 1,
      entries: [videoHistoryEntry(fixture.stored, null)],
      nextPage: null,
    };
    const initial = { pages: [page], replay: true };
    const point = namedRunPoints(initial.pages, '123').find(
      (candidate) => candidate.cell === 'c1',
    )!;
    const side = publishedResultsSide(fixture.stored, point);
    const queryClient = new QueryClient();
    function InitialResults() {
      const { points, namedPoints, loading, replay } = useVideoPoints('123', initial);
      return (
        <QueryClientProvider client={queryClient}>
          <output>
            {JSON.stringify({
              official: points.length,
              named: namedPoints.length,
              loading,
              replay,
            })}
          </output>
          <VideoResultsClips
            points={[point]}
            initialSides={{ [videoClipSourceKey(point)]: available ? side : null }}
            colorFor={() => 'black'}
            against="reference"
            onAgainstChange={() => {}}
            onSubjectChange={() => {}}
            onShow={() => {}}
            reveal={0}
          />
        </QueryClientProvider>
      );
    }
    // Waits for the lazy frame scan, as the page's streamed document does.
    const { prelude } = await prerender(<InitialResults />);
    container = document.createElement('div');
    container.innerHTML = await new Response(prelude).text();
    document.body.append(container);
    for (const video of container.querySelectorAll('video')) {
      Object.defineProperty(video, 'readyState', { value: 4 });
      Object.defineProperty(video, 'duration', { value: 5 });
    }
    expect(container.querySelector('video')?.getAttribute('src')).toBe(
      available ? '/retained.mp4' : undefined,
    );
    if (available)
      expect(
        container.querySelector('video')?.getAttribute('preload'),
        'no media before Play',
      ).toBe('none');
    expect(container.querySelector('output')?.textContent).toBe(
      JSON.stringify({ official: 0, named: 3, loading: false, replay: true }),
    );
    const hydrationError = vi.fn();
    await act(async () => {
      root = hydrateRoot(container!, <InitialResults />, { onRecoverableError: hydrationError });
      await Promise.resolve();
    });
    expect(hydrationError).not.toHaveBeenCalled();
    // Only the frame scans, which the first document never waits for, are read after it.
    expect(fetch.mock.calls.filter(([url]) => !url.includes('format=scans'))).toEqual([]);
    expect(
      container.querySelector<HTMLButtonElement>('[data-testid="video-results-play"]')?.disabled,
    ).toBe(!available);
    expect(container.querySelector('video')?.getAttribute('src')).toBe(
      available ? '/retained.mp4' : undefined,
    );
  },
);

it('renders the clips in a browser without Map.groupBy', () => {
  const { stored } = referenceQualityFixture(20);
  const point = namedRunPoints(
    [{ schemaVersion: 1, entries: [videoHistoryEntry(stored, null)], nextPage: null }],
    stored.runId,
  ).find((p) => p.cell === 'c1')!;
  const html = withoutMapGroupBy(() =>
    renderToString(
      <QueryClientProvider client={new QueryClient()}>
        <VideoResultsClips
          points={[point]}
          initialSides={{ [videoClipSourceKey(point)]: null }}
          colorFor={() => 'black'}
          against="reference"
          onAgainstChange={() => {}}
          onSubjectChange={() => {}}
          onShow={() => {}}
          reveal={0}
        />
      </QueryClientProvider>,
    ),
  );
  expect(html).toContain('data-testid="video-results-play"');
});

function scannedClipFixture() {
  const { stored, attachment } = referenceQualityFixture(20);
  const candidate = attachment.pairs[0].candidate;
  stored.sources[0].assets = [[candidate.media_path, { url: '/a.mp4', downloadUrl: '/a.mp4' }]];
  const point = namedRunPoints(
    [{ schemaVersion: 1, entries: [videoHistoryEntry(stored, null)], nextPage: null }],
    stored.runId,
  ).find((p) => p.cell === 'c1')!;
  const side = publishedResultsSide(stored, point);
  return { point: { ...point, approved: true }, side, candidate };
}

it('seeks the cited frame on an approved named run and removes withdrawn checks without moving the player', async () => {
  const { point, side, candidate } = scannedClipFixture();
  const scan = {
    status: 'complete',
    frameCount: 124,
    revision: 'vgx-frames-v1',
    checkedAt: '2026-12-17',
    darkFrames: { count: 1, first: 0.25 },
    stillSpans: { count: 1, first: 1.25 },
    brightnessAlternation: null,
  };
  const fetch = vi.fn((_url: string) => Promise.resolve(Response.json({ [point.id]: [] })));
  fetch.mockResolvedValueOnce(Response.json({ [point.id]: [[candidate.slot_id, scan]] }));
  stubGlobal('fetch', fetch);
  vi.spyOn(HTMLMediaElement.prototype, 'load').mockImplementation(() => {});
  const client = new QueryClient();
  mount(
    <QueryClientProvider client={client}>
      <VideoResultsClips
        points={[point]}
        unofficialRun={point.runId}
        initialSides={{ [videoClipSourceKey(point)]: side }}
        colorFor={() => 'black'}
        against="reference"
        onAgainstChange={() => {}}
        onSubjectChange={() => {}}
        onShow={() => {}}
        reveal={0}
      />
    </QueryClientProvider>,
  );
  const evidence = await eventually(() => get('button[aria-label$="at 1.25 s"]'));
  const panel = evidence.closest('details')!;
  click(get('summary', panel));
  expect(panel.textContent).toContain('2 of 3 patterns detected');
  const video = get<HTMLVideoElement>('[data-side="a"] video');
  expect(panel.textContent).toContain('Near-black frames');
  click(get('button[aria-label$="at 0.25 s"]', panel));
  expect(video.currentTime).toBeCloseTo(0.25 + 0.5 / 24);
  click(evidence);
  expect(video.currentTime).toBeCloseTo(1.25 + 0.5 / 24);
  expect(fetch).toHaveBeenCalledTimes(1);
  const now = Date.now;
  vi.spyOn(Date, 'now').mockImplementation(() => now() + 61_000);
  act(() => {
    window.dispatchEvent(new Event('visibilitychange'));
    window.dispatchEvent(new Event('visibilitychange'));
  });
  await eventually(() => expect(panel.isConnected).toBe(false));
  await eventually(() => expect(document.body.textContent).toContain('No result for this clip'));
  const read = `/api/video-runs?run=${point.runId}&artifact=${point.artifactId}&format=scans`;
  expect(fetch.mock.calls.map(([url]) => url)).toEqual([read, read]);
  expect(video.isConnected).toBe(true);
  expect(video.currentTime).toBeCloseTo(1.25 + 0.5 / 24);
});

it('waits for connectivity before reporting whether a scan is public', async () => {
  const { point, side } = scannedClipFixture();
  const clip = resultsClipGroups([side])[0].clips.get(side.hardwareKey)!;
  const fetch = vi.fn().mockResolvedValue(new Response(null, { status: 204 }));
  stubGlobal('fetch', fetch);
  onlineManager.setOnline(false);
  try {
    const view = mount(
      <QueryClientProvider client={new QueryClient()}>
        <VideoFrameScan clip={clip} point={point} label="H200" locale="en" onSeek={() => {}} />
      </QueryClientProvider>,
    );
    expect(view.container.textContent).toContain('Waiting for connection');
    expect(fetch).not.toHaveBeenCalled();
    act(() => onlineManager.setOnline(true));
    await eventually(() => expect(view.container.textContent).toContain('No public scan'));
  } finally {
    onlineManager.setOnline(true);
  }
});

it('retries a temporary read once and keeps manual retry distinct from a failed scan', async () => {
  const { point, side } = scannedClipFixture();
  const clip = resultsClipGroups([side])[0].clips.get(side.hardwareKey)!;
  const fetch = vi
    .fn()
    .mockResolvedValueOnce(new Response(null, { status: 503 }))
    .mockResolvedValueOnce(new Response(null, { status: 503 }))
    .mockResolvedValueOnce(
      Response.json({ [point.id]: [[clip.record.slotId, { status: 'failed' }]] }),
    );
  stubGlobal('fetch', fetch);
  const view = mount(
    <QueryClientProvider client={new QueryClient()}>
      <VideoFrameScan clip={clip} point={point} label="H200" locale="zh" onSeek={() => {}} />
    </QueryClientProvider>,
  );
  const retry = await eventually(() => get('button', view.container));
  expect(view.container.textContent).toContain('暂时无法读取');
  expect(fetch).toHaveBeenCalledTimes(2);
  click(retry);
  await eventually(() => expect(view.container.textContent).toContain('检查失败'));
  expect(fetch).toHaveBeenCalledTimes(3);
  expect(view.container.querySelector('button')).toBeNull();
});

it('defers distant phone posters until their tiles approach the strip without changing the stage', async () => {
  stubGlobal('IS_REACT_ACT_ENVIRONMENT', true);
  vi.spyOn(HTMLMediaElement.prototype, 'pause').mockImplementation(() => {});
  vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockReturnValue(null);
  let enter: (tile: Element) => void;
  stubGlobal(
    'IntersectionObserver',
    class {
      constructor(callback: IntersectionObserverCallback, options?: IntersectionObserverInit) {
        if (
          options?.root instanceof HTMLElement &&
          options.root.dataset.testid === 'video-results-prompt-strip'
        ) {
          enter = (tile) =>
            callback(
              [{ target: tile, isIntersecting: true } as IntersectionObserverEntry],
              this as unknown as IntersectionObserver,
            );
        }
      }
      observe() {}
      unobserve() {}
      disconnect() {}
    },
  );
  const { stored } = referenceQualityFixture(20);
  stored.sources[0].assets = Array.from({ length: 20 }, (_, index) => {
    const slot = String(index + 1).padStart(3, '0');
    return [
      `gpu/c1/baseline/artifacts/measurement-r${slot}-c001.mp4`,
      { url: `/${slot}.mp4`, downloadUrl: `/${slot}.mp4`, posterUrl: `/${slot}.jpg` },
    ];
  });
  const point = namedRunPoints(
    [{ schemaVersion: 1, entries: [videoHistoryEntry(stored, null)], nextPage: null }],
    stored.runId,
  ).find((candidate) => candidate.cell === 'c1')!;
  const tree = (
    <QueryClientProvider client={new QueryClient()}>
      <VideoResultsClips
        points={[point]}
        phone
        initialSides={{ [videoClipSourceKey(point)]: publishedResultsSide(stored, point) }}
        colorFor={() => 'black'}
        against="reference"
        onAgainstChange={() => {}}
        onSubjectChange={() => {}}
        onShow={() => {}}
        reveal={0}
      />
    </QueryClientProvider>
  );
  container = document.createElement('div');
  container.innerHTML = renderToString(tree);
  document.body.append(container);
  const tiles = container.querySelectorAll('[data-strip-prompt]');
  expect(tiles).toHaveLength(20);
  expect(tiles[0].querySelector('img')?.getAttribute('src')).toBe('/001.jpg');
  expect(tiles[4].querySelector('source')?.getAttribute('media')).toBe('(min-width: 25rem)');
  expect(tiles[7].querySelector('source')?.getAttribute('srcset')).toBe('/008.jpg');
  expect(tiles[19].querySelector('img[src]')).toBeNull();
  const hydrationError = vi.fn();
  await act(() => {
    root = hydrateRoot(container!, tree, { onRecoverableError: hydrationError });
  });
  expect(hydrationError).not.toHaveBeenCalled();
  expect(tiles[19].querySelector('img[src]')).toBeNull();
  act(() => enter(tiles[19]));
  expect(tiles[19].querySelector('img')?.getAttribute('src')).toBe('/020.jpg');
  expect(tiles[10].querySelector('img[src]')).toBeNull();
  expect(tiles[0].getAttribute('aria-pressed')).toBe('true');
  expect(container.querySelector('video')?.getAttribute('preload')).toBe('none');
  act(() => (tiles[10] as HTMLElement).click());
  act(() => (tiles[0] as HTMLElement).click());
  expect(tiles[10].querySelector('img')?.getAttribute('src')).toBe('/011.jpg');
});

it('shows a newly read clip while another selected source is still pending', async () => {
  stubGlobal('IS_REACT_ACT_ENVIRONMENT', true);
  vi.spyOn(HTMLMediaElement.prototype, 'pause').mockImplementation(() => {});
  vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockReturnValue(null);
  const fast = referenceQualityFixture(20, '123', 7);
  const slow = referenceQualityFixture(20, '456', 8, 'b'.repeat(64), 'NVIDIA H100');
  const points = [fast, slow].map((fixture) => {
    const path = fixture.attachment.pairs[0].candidate.media_path;
    fixture.stored.sources[0].assets = [
      [path, { url: `/${fixture.stored.runId}.mp4`, downloadUrl: '/clip.mp4' }],
    ];
    return namedRunPoints(
      [{ schemaVersion: 1, entries: [videoHistoryEntry(fixture.stored, null)], nextPage: null }],
      fixture.stored.runId,
    ).find((candidate) => candidate.cell === 'c1')!;
  });
  const pending = Promise.withResolvers<Response>();
  stubGlobal(
    'fetch',
    vi.fn((url: string) => {
      if (url.includes('format=scans')) return Promise.resolve(new Response(null, { status: 204 }));
      return url.includes('run=123')
        ? Promise.resolve(Response.json(artifactClips(fast.stored)))
        : pending.promise;
    }),
  );
  container = document.createElement('div');
  document.body.append(container);
  await act(async () => {
    root = createRoot(container!);
    root.render(
      <QueryClientProvider client={new QueryClient()}>
        <VideoResultsClips
          points={points}
          colorFor={() => 'black'}
          against="reference"
          onAgainstChange={() => {}}
          onSubjectChange={() => {}}
          onShow={() => {}}
          reveal={0}
        />
      </QueryClientProvider>,
    );
    await Promise.resolve();
  });
  expect(container.querySelectorAll('video')).toHaveLength(1);
  expect(container.querySelector('video')?.getAttribute('src')).toBe('/123.mp4');
  expect(container.textContent).toContain('Loading retained clips');
  await act(async () => {
    pending.resolve(Response.json(artifactClips(slow.stored)));
    await pending.promise;
  });
  expect(container.querySelectorAll('video')).toHaveLength(1);
  expect(container.querySelector('video')?.getAttribute('src')).toBe('/123.mp4');
  expect(container.textContent).not.toContain('Loading retained clips');
});

it('holds the prompt row and stage with a skeleton while the subject is read', () => {
  stubGlobal('IS_REACT_ACT_ENVIRONMENT', true);
  vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockReturnValue(null);
  stubGlobal(
    'fetch',
    vi.fn(() => new Promise<Response>(() => {})),
  );
  const fixture = referenceQualityFixture(20);
  const point = namedRunPoints(
    [{ schemaVersion: 1, entries: [videoHistoryEntry(fixture.stored, null)], nextPage: null }],
    fixture.stored.runId,
  ).find((candidate) => candidate.cell === 'c1')!;
  container = document.createElement('div');
  document.body.append(container);
  act(() => {
    root = createRoot(container!);
    root.render(
      <VideoResultsClips
        points={[point]}
        colorFor={() => 'black'}
        against="reference"
        onAgainstChange={() => {}}
        onSubjectChange={() => {}}
        onShow={() => {}}
        reveal={0}
      />,
    );
  });
  expect(container.querySelector('[data-testid="video-results-clips-skeleton"]')).not.toBeNull();
  expect(container.querySelector('[data-testid="video-results-stage"]')).toBeNull();
  expect(container.querySelector('[role="status"]')?.textContent).toBe('Loading retained clips…');
  // Before the cohort arrives there are no points at all: the stage still holds its height at
  // every width and never claims that no clips exist.
  act(() => {
    root!.render(
      <VideoResultsClips
        points={[]}
        cohortLoading
        colorFor={() => 'black'}
        against="reference"
        onAgainstChange={() => {}}
        onSubjectChange={() => {}}
        onShow={() => {}}
        reveal={0}
      />,
    );
  });
  const skeleton = container.querySelector('[data-testid="video-results-clips-skeleton"]');
  expect(skeleton?.className).not.toContain('md:hidden');
  expect(container.textContent).not.toContain('No retained clips');
});

it('waits for a newly wanted side before a reveal scrolls, even after an earlier read failed', async () => {
  stubGlobal('IS_REACT_ACT_ENVIRONMENT', true);
  vi.spyOn(HTMLMediaElement.prototype, 'pause').mockImplementation(() => {});
  vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockReturnValue(null);
  const scroll = vi.fn();
  Element.prototype.scrollIntoView = scroll;
  const broken = referenceQualityFixture(20, '123', 7);
  const later = referenceQualityFixture(20, '456', 8, 'b'.repeat(64), 'NVIDIA H100');
  const points = [broken, later].map((fixture) => {
    const path = fixture.attachment.pairs[0].candidate.media_path;
    fixture.stored.sources[0].assets = [
      [path, { url: `/${fixture.stored.runId}.mp4`, downloadUrl: '/clip.mp4' }],
    ];
    return namedRunPoints(
      [{ schemaVersion: 1, entries: [videoHistoryEntry(fixture.stored, null)], nextPage: null }],
      fixture.stored.runId,
    ).find((candidate) => candidate.cell === 'c1')!;
  });
  const pending = Promise.withResolvers<Response>();
  stubGlobal(
    'fetch',
    vi.fn((url: string) => {
      if (url.includes('format=scans')) return Promise.resolve(new Response(null, { status: 204 }));
      return url.includes('run=123')
        ? Promise.resolve(new Response(null, { status: 500 }))
        : pending.promise;
    }),
  );
  const queryClient = new QueryClient();
  const render = (shown: typeof points, reveal: number) => (
    <QueryClientProvider client={queryClient}>
      <VideoResultsClips
        points={shown}
        colorFor={() => 'black'}
        against="reference"
        onAgainstChange={() => {}}
        onSubjectChange={() => {}}
        onShow={() => {}}
        reveal={reveal}
      />
    </QueryClientProvider>
  );
  container = document.createElement('div');
  document.body.append(container);
  try {
    await act(async () => {
      root = createRoot(container!);
      root.render(render([points[0]], 0));
      await Promise.resolve();
    });
    expect(container.textContent, 'the first read failed').toContain('Retry clips');
    await act(async () => {
      root!.render(render(points, 1));
      await Promise.resolve();
    });
    expect(scroll, 'no scroll while the new side is still being read').not.toHaveBeenCalled();
    await act(async () => {
      pending.resolve(Response.json(artifactClips(later.stored)));
      await pending.promise;
    });
    expect(scroll).toHaveBeenCalledTimes(1);
  } finally {
    delete (Element.prototype as { scrollIntoView?: unknown }).scrollIntoView;
  }
});
