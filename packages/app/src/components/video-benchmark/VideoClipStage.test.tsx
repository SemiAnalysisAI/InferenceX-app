// @test-environment jsdom
import { afterEach, beforeEach, expect, it, mock, vi } from 'bun:test';
import { act } from 'react';
import * as media from '@/hooks/useMediaQuery';
import { $, $$, click, get, render } from '@/test/dom';
import * as helpers from '@/test/helpers';
import VideoClipStage, { type VideoClipStageProps } from './VideoClipStage';

mock.module('@/lib/i18n/use-locale', () => ({ useLocale: () => 'en' }));
beforeEach(() => {
  vi.spyOn(media, 'useIsCoarsePointer').mockReturnValue(false);
  helpers.useFakeTimers({ toFake: ['requestAnimationFrame', 'cancelAnimationFrame'] });
});
afterEach(() => {
  vi.restoreAllMocks();
  helpers.useRealTimers();
  helpers.unstubAllGlobals();
});

const clip = (id: string, preview = false): VideoClipStageProps['a'] => ({
  id,
  source: id,
  label: id,
  color: null,
  meta: '',
  empty: '',
  url: `/${id}.mp4`,
  previewUrl: preview ? `/${id}-web.mp4` : undefined,
  posterUrl: `/${id}.jpg`,
});
const stage = (
  a: VideoClipStageProps['a'],
  b: VideoClipStageProps['b'],
  view: 'wipe' | 'diff',
  onMediaError: VideoClipStageProps['onMediaError'] = () => {},
) => (
  <VideoClipStage
    a={a}
    b={b}
    view={view}
    selection={JSON.stringify([a.source, b.source])}
    fps={24}
    frames={48}
    onMediaError={onMediaError}
    loadedFrames={new Set(['/a.jpg', '/b.jpg'])}
    swapped={false}
    onSwappedChange={() => {}}
  />
);
const frame = (ms = 120) => act(() => helpers.advanceTimersByTime(ms));
const play = () => get('[data-testid="video-results-play"]');
const speaker = () => $$('[data-testid="video-results-speaker"]')[0];

/** Every side ready at 0 s, framed like its source: 672×384 web renditions, 1344×768 originals. */
function readyVideos() {
  for (const video of $$<HTMLVideoElement>('video'))
    Object.defineProperties(video, {
      readyState: { configurable: true, value: 4 },
      duration: { configurable: true, value: 2 },
      currentTime: { configurable: true, get: () => 0, set: () => {} },
      videoWidth: { configurable: true, get: () => (video.src.includes('-web') ? 672 : 1344) },
      videoHeight: { configurable: true, get: () => (video.src.includes('-web') ? 384 : 768) },
    });
}

it('keeps the chosen audio side when a pause interrupts its pending play()', async () => {
  const pending: ((reason: unknown) => void)[] = [];
  let starved = false;
  vi.spyOn(HTMLMediaElement.prototype, 'play').mockImplementation(() => {
    if (!starved) return Promise.resolve();
    const { promise, reject } = Promise.withResolvers<void>();
    pending.push(reject);
    return promise;
  });
  // The HTML pause steps reject the element's pending play() promises with AbortError.
  vi.spyOn(HTMLMediaElement.prototype, 'pause').mockImplementation(() => {
    for (const reject of pending.splice(0))
      reject(
        new DOMException('The play() request was interrupted by a call to pause().', 'AbortError'),
      );
  });
  render(stage(clip('a'), clip('b'), 'wipe'));
  readyVideos();
  click(play());
  frame(16);
  expect(play().getAttribute('aria-pressed')).toBe('true');
  // Side a has run out of data, so the play() its speaker starts stays pending.
  starved = true;
  click(speaker());
  expect(pending).toHaveLength(1);
  click(play());
  await act(async () => {});
  expect(play().getAttribute('aria-pressed')).toBe('false');
  expect(speaker().getAttribute('aria-pressed')).toBe('true');
  expect($$<HTMLVideoElement>('video').map((video) => video.muted)).toEqual([false, true]);
});

it('mutes the chosen side again when the browser refuses its unmuted play()', async () => {
  let refuse = false;
  vi.spyOn(HTMLMediaElement.prototype, 'play').mockImplementation(() =>
    refuse
      ? Promise.reject(new DOMException('Autoplay refused.', 'NotAllowedError'))
      : Promise.resolve(),
  );
  vi.spyOn(HTMLMediaElement.prototype, 'pause').mockImplementation(() => {});
  render(stage(clip('a'), clip('b'), 'wipe'));
  readyVideos();
  click(play());
  frame(16);
  refuse = true;
  click(speaker());
  await act(async () => {});
  expect(speaker().getAttribute('aria-pressed')).toBe('false');
  expect($$<HTMLVideoElement>('video')[0].muted).toBe(true);
});

it('draws Difference again once a rendition fallback leaves both sides one size', () => {
  const view = render(stage(clip('a', true), clip('b', true), 'diff'));
  readyVideos();
  frame();
  expect($('[data-testid="video-results-difference"]')).not.toBeNull();
  // Side a's rendition fails and it plays its larger original beside b's rendition.
  view.rerender(stage(clip('a'), clip('b', true), 'diff'));
  frame();
  expect($('[data-testid="video-results-difference"]')).toBeNull();
  expect(get('[role="status"]').textContent).toContain('Difference unavailable');
  // b's rendition fails too, under the same selection. Both originals now match.
  view.rerender(stage(clip('a'), clip('b'), 'diff'));
  frame();
  expect(
    get('[data-testid="video-results-stage"]').querySelector('video[src="/b.mp4"]'),
  ).not.toBeNull();
  expect($('[data-testid="video-results-difference"]')).not.toBeNull();
  expect($('[role="status"]')?.textContent ?? '').not.toContain('Difference unavailable');
});

it('ignores a late play rejection from a previous comparison', async () => {
  const pending = Promise.withResolvers<void>();
  const onError = vi.fn();
  vi.spyOn(HTMLMediaElement.prototype, 'play').mockImplementation(() => pending.promise);
  vi.spyOn(HTMLMediaElement.prototype, 'pause').mockImplementation(() => {});
  const mounted = render(stage(clip('a'), clip('b'), 'wipe', onError));
  click(play());
  mounted.rerender(stage(clip('a'), clip('other'), 'wipe', onError));
  await act(async () => {
    pending.reject(new DOMException('No play', 'NotAllowedError'));
    await Promise.resolve();
  });
  expect(onError).not.toHaveBeenCalled();
});
