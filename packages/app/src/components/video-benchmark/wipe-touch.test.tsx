// @test-environment jsdom
import { afterEach, beforeEach, expect, it, mock, vi } from 'bun:test';

import { dispatch, get, render } from '@/test/dom';

mock.module('@/lib/i18n/use-locale', () => ({ useLocale: () => 'en' }));
// jsdom has no media queries: this is a phone's touch screen.
const actual = { ...(await import('@/hooks/useMediaQuery')) };
mock.module('@/hooks/useMediaQuery', () => ({
  ...actual,
  useIsCoarsePointer: () => true,
  useIsMobileViewport: () => true,
}));

const { default: VideoClipStage } = await import('./VideoClipStage');

const POSTERS = ['/a.jpg', '/b.jpg'];
const side = (role: 'a' | 'b', poster: string) => ({
  source: role,
  id: role === 'a' ? 'b200' : 'h100',
  label: role === 'a' ? 'B200' : 'H100',
  meta: '',
  color: '#0f0',
  url: `/${role}.mp4`,
  posterUrl: poster,
  empty: '',
});

beforeEach(() => {
  // The stage is 400 px wide from the viewport's left edge.
  vi.spyOn(HTMLElement.prototype, 'getBoundingClientRect').mockReturnValue(
    DOMRect.fromRect({ x: 0, y: 0, width: 400, height: 225 }),
  );
  HTMLElement.prototype.setPointerCapture = () => {};
  vi.spyOn(window, 'requestAnimationFrame').mockImplementation((callback) => {
    callback(0);
    return 1;
  });
});
afterEach(() => vi.restoreAllMocks());

const touch = (type: string, target: Element, clientX: number, clientY = 100) =>
  dispatch(
    target,
    new PointerEvent(type, {
      bubbles: true,
      cancelable: true,
      pointerId: 7,
      pointerType: 'touch',
      isPrimary: true,
      clientX,
      clientY,
    }),
  );
/** The share of the stage the baseline shows, from its clip-path. */
const split = () => {
  const insets = /inset\((?<insets>[^)]*)\)/u
    .exec(get<HTMLElement>('[data-side="b"] > div').style.clipPath)
    ?.groups?.insets.split(' ');
  const index = insets?.findIndex((inset) => inset.endsWith('%')) ?? -1;
  const percent = Number.parseFloat(insets?.[index] ?? '');
  return index === 1 ? 100 - percent : percent;
};
const mountWipe = () =>
  render(
    <VideoClipStage
      a={side('a', POSTERS[0]!)}
      b={side('b', POSTERS[1]!)}
      view="wipe"
      selection="pair"
      fps={24}
      frames={48}
      onPreviewError={() => {}}
      loadedFrames={new Set(POSTERS)}
      swapped={false}
      onSwappedChange={() => {}}
    />,
  );

it('drags the split from its handle by touch, even after a tap locked it', () => {
  mountWipe();
  const handle = get('[data-testid="video-results-split"]');
  // A finger that meant to grab the handle taps it first, which locks the split.
  touch('pointerdown', handle, 200);
  touch('pointerup', handle, 200);
  dispatch(handle, new MouseEvent('click', { bubbles: true }));
  expect(handle.getAttribute('aria-pressed')).toBe('true');
  expect(split()).toBe(50);
  touch('pointerdown', handle, 200);
  touch('pointermove', handle, 100, 140);
  touch('pointerup', handle, 100, 140);
  expect(split()).toBeCloseTo(25, 1);
});

it('gives a finger a strip down the split that drags it and never scrolls the page', () => {
  mountWipe();
  const grip = get('[data-testid="video-results-split-grip"]');
  // touch-action: none, so the browser hands the whole gesture to the drag.
  expect(grip.className).toContain('touch-none');
  expect(get('[data-testid="video-results-split"]').className).toContain('touch-none');
  // A press beside the handle, off by a few px vertically, still moves the split.
  touch('pointerdown', grip, 210, 40);
  touch('pointermove', grip, 300, 60);
  touch('pointerup', grip, 300, 60);
  expect(split()).toBeCloseTo(75, 1);
});
