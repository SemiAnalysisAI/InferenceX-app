// @test-environment jsdom
import { afterEach, beforeEach, expect, it, mock, vi } from 'bun:test';
import { readFileSync } from 'node:fs';
import { act, Profiler } from 'react';

import { click, dispatch, get, press, render } from '@/test/dom';
import { stubGlobal, unstubAllGlobals } from '@/test/helpers';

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

const frames = new Map<number, FrameRequestCallback>();
const paint = (now = 0) => {
  const pending = [...frames.values()];
  frames.clear();
  act(() => pending.forEach((callback) => callback(now)));
};

beforeEach(() => {
  // The stage is 400 px wide from the viewport's left edge.
  vi.spyOn(HTMLElement.prototype, 'getBoundingClientRect').mockReturnValue(
    DOMRect.fromRect({ x: 0, y: 0, width: 400, height: 225 }),
  );
  let nextFrame = 0;
  frames.clear();
  vi.spyOn(window, 'requestAnimationFrame').mockImplementation((callback) => {
    frames.set(++nextFrame, callback);
    return nextFrame;
  });
  vi.spyOn(window, 'cancelAnimationFrame').mockImplementation((id) => frames.delete(id));
});
afterEach(() => {
  vi.restoreAllMocks();
  unstubAllGlobals();
  Reflect.deleteProperty(document, 'scrollingElement');
  Reflect.deleteProperty(document.documentElement, 'clientWidth');
  document.documentElement.style.removeProperty('overflow-y');
});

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
const stage = () => get('[data-testid="video-results-stage"]');
const contact = (type: string, clientX: number, clientY = 100, identifier = 0) => {
  const event = new Event(type, { bubbles: true, cancelable: true });
  const point = { clientX, clientY, identifier };
  Object.assign(event, { touches: type === 'touchmove' ? [point] : [], changedTouches: [point] });
  dispatch(stage(), event);
  return event.defaultPrevented;
};
const split = () =>
  Number.parseFloat(
    get('[data-testid="video-results-split"]').parentElement!.style.getPropertyValue('--vgx-split'),
  );
const mountWipe = (onRender = () => {}) =>
  render(
    <Profiler id="stage" onRender={onRender}>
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
      />
    </Profiler>,
  );

it('updates the playhead during a playing wipe without committing the stage', () => {
  const commits = vi.fn();
  mountWipe(commits);
  const picture = stage();
  const range = get<HTMLInputElement>('[data-testid="video-results-scrub"]');
  const videos = picture.querySelectorAll('video');
  vi.spyOn(HTMLMediaElement.prototype, 'play').mockResolvedValue();
  let seconds = 0.5;
  const currentTime = { get: () => seconds };
  for (const video of videos) {
    Object.defineProperties(video, {
      duration: { value: 2 },
      readyState: { value: 4 },
      currentTime,
    });
    dispatch(video, new Event('loadedmetadata'));
  }
  click(get('[data-testid="video-results-play"]'));
  paint();
  click(get('[data-testid="video-results-inspect-toggle"]'));
  const frame = get('[data-testid="video-results-frame"]');
  const initial = frame.textContent;
  commits.mockClear();
  touch('pointerdown', picture, 40);
  for (const x of [80, 120, 160, 200]) {
    seconds += 0.25;
    touch('pointermove', picture, x);
    paint(seconds * 1000);
    expect(range.valueAsNumber).toBeCloseTo(seconds, 1);
    expect(split()).toBe(x / 4);
  }
  touch('pointerup', picture, 200);
  expect(frame.textContent).not.toBe(initial);
  expect(commits).not.toHaveBeenCalled();
});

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
  dispatch(handle, new MouseEvent('click', { bubbles: true, detail: 1 }));
  expect(handle.getAttribute('aria-pressed')).toBe('true');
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

it('wipes without re-rendering the clips or remeasuring the stage on each move', () => {
  const commits = vi.fn();
  mountWipe(commits);
  expect(commits).toHaveBeenCalled();
  commits.mockClear();
  const picture = stage();
  expect(picture.querySelectorAll('video')).toHaveLength(2);
  const bounds = vi.spyOn(picture, 'getBoundingClientRect');
  touch('pointerdown', picture, 60);
  for (const x of [100, 120, 140]) {
    touch('pointermove', picture, x - 5);
    touch('pointermove', picture, x);
    expect(frames.size).toBe(1);
    paint();
    expect(split()).toBe(x / 4);
  }
  expect(bounds).toHaveBeenCalledTimes(1);
  expect(picture.dataset.wipeMoving).toBeDefined();

  bounds.mockReturnValue(DOMRect.fromRect({ x: 20, width: 200 }));
  dispatch(window, new Event('resize'));
  const move = new PointerEvent('pointermove', { bubbles: true, pointerId: 7, clientX: 110 });
  Object.defineProperty(move, 'getCoalescedEvents', {
    value: () => [{ clientX: 90 }, { clientX: 100 }],
  });
  dispatch(picture, move);
  paint();
  expect(split()).toBe(40);
  expect(bounds).toHaveBeenCalledTimes(2);
  expect(commits).not.toHaveBeenCalled();

  touch('pointermove', picture, 120);
  touch('pointerup', picture, 170);
  paint();
  expect(split()).toBe(75);
  expect(picture.dataset.wipeMoving).toBeUndefined();
  press('ArrowLeft', get('[data-testid="video-results-split"]'));
  expect(split()).toBe(70);
});

it('keeps a horizontal wipe through vertical drift but leaves page scroll available elsewhere', () => {
  mountWipe();
  const picture = stage();
  const capture = vi.spyOn(picture, 'setPointerCapture');

  touch('pointerdown', picture, 60);
  touch('pointermove', picture, 68, 130);
  expect(contact('touchmove', 68, 130)).toBe(false);
  expect(capture).not.toHaveBeenCalled();
  touch('pointercancel', picture, 68, 130);
  expect(split()).toBe(50);

  touch('pointerdown', picture, 60);
  touch('pointermove', picture, 69, 111);
  expect(capture).toHaveBeenCalledWith(7);
  expect(contact('touchmove', 69, 111)).toBe(true);
  touch('pointermove', picture, 120, 230);
  expect(contact('touchmove', 120, 230)).toBe(true);
  paint();
  expect(split()).toBe(30);
  touch('pointerup', picture, 120, 230);
  expect(contact('touchmove', 120, 230)).toBe(false);
});

function mountPage() {
  const mounted = mountWipe();
  const root = document.documentElement;
  Object.defineProperty(document, 'scrollingElement', { configurable: true, value: root });
  Object.defineProperty(root, 'clientWidth', { configurable: true, value: window.innerWidth });
  stubGlobal('visualViewport', { scale: 1, height: window.innerHeight });
  // Bun omits CSS modules. Give jsdom the stage's real scroll rules and their local class.
  stage().parentElement!.classList.add('stageColumn');
  const css = document.createElement('style');
  css.textContent = readFileSync(new URL('results.module.css', import.meta.url), 'utf8');
  document.body.append(css);
  return mounted;
}

const pageLocked = () => getComputedStyle(document.documentElement).overflowY === 'hidden';
function handOff() {
  const picture = stage();
  touch('pointerdown', picture, 60);
  expect(pageLocked()).toBe(false);
  touch('pointermove', picture, 69, 111);
  paint();
  touch('pointermove', picture, 76, 124);
  expect(contact('touchmove', 76, 124)).toBe(true);
  paint();
  expect(pageLocked()).toBe(true);
  expect(contact('touchmove', 88, 134)).toBe(false);
  touch('pointercancel', picture, 88, 134);
  touch('lostpointercapture', picture, 88, 134);
}

it('keeps following the first finger after pan-y cancels the pointer', () => {
  mountPage();
  handOff();
  contact('touchmove', 280);
  contact('touchmove', 340, 100, 1);
  contact('touchend', 340, 100, 1);
  paint();
  expect(split()).toBe(70);
  expect(pageLocked()).toBe(true);
  contact('touchend', 300);
  expect(split()).toBe(75);
  expect(pageLocked()).toBe(false);
});

it.each(['fast start', 'CSS override', 'nested scroller'])(
  'keeps canceling scroll on %s',
  (caseName) => {
    mountPage();
    const picture = stage();
    if (caseName === 'CSS override') document.documentElement.style.overflowY = 'auto';
    if (caseName === 'nested scroller') {
      const parent = picture.parentElement!;
      parent.style.overflowY = 'auto';
      Object.defineProperty(parent, 'scrollHeight', { value: 600 });
    }
    touch('pointerdown', picture, 60);
    touch('pointermove', picture, 74, 118);
    if (caseName === 'fast start') expect(contact('touchmove', 74, 118)).toBe(true);
    paint();
    touch('pointermove', picture, 90, 135);
    paint();
    expect(pageLocked()).toBe(false);
    expect(contact('touchmove', 90, 135)).toBe(true);
    touch('pointerup', picture, 120);
    expect(split()).toBe(30);
  },
);

it.each(['cancel', 'blur', 'unmount'])('releases page scroll on %s during a swipe', (reason) => {
  const mounted = mountPage();
  handOff();
  contact('touchmove', 200);
  if (reason === 'unmount') mounted.unmount();
  else if (reason === 'blur') dispatch(window, new Event('blur'));
  else contact('touchcancel', 200);
  expect(pageLocked()).toBe(false);
  expect(frames.size).toBe(0);
});
