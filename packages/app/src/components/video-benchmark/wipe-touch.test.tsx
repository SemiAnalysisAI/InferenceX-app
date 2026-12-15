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
}));

const { default: VideoClipStage } = await import('./VideoClipStage');

const side = (role: 'a' | 'b') => ({
  source: role,
  id: role === 'a' ? 'b200' : 'h100',
  label: role === 'a' ? 'B200' : 'H100',
  meta: '',
  color: '#0f0',
  url: `/${role}.mp4`,
  posterUrl: `/${role}.jpg`,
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
const control = <T extends HTMLElement = HTMLElement>(name: string) =>
  get<T>(`[data-testid="video-results-${name}"]`);
const stage = () => control('stage');
const contact = (type: string, clientX: number, clientY = 100, identifier = 0) => {
  const event = new Event(type, { bubbles: true, cancelable: true });
  const point = { clientX, clientY, identifier };
  Object.assign(event, { touches: type === 'touchmove' ? [point] : [], changedTouches: [point] });
  dispatch(stage(), event);
  return event.defaultPrevented;
};
const handle = () => control('split');
const split = () =>
  Number.parseFloat(handle().parentElement!.style.getPropertyValue('--vgx-split'));
const mountWipe = (onRender = () => {}) =>
  render(
    <Profiler id="stage" onRender={onRender}>
      <VideoClipStage
        a={side('a')}
        b={side('b')}
        view="wipe"
        selection="pair"
        fps={24}
        frames={48}
        onPreviewError={() => {}}
        loadedFrames={new Set(['/a.jpg', '/b.jpg'])}
        swapped={false}
        onSwappedChange={() => {}}
      />
    </Profiler>,
  );

it('drags the split from its handle by touch, even after a tap locked it', () => {
  mountWipe();
  const button = handle();
  // A finger that meant to grab the handle taps it first, which locks the split.
  touch('pointerdown', button, 200);
  touch('pointerup', button, 200);
  dispatch(button, new MouseEvent('click', { bubbles: true }));
  expect(button.getAttribute('aria-pressed')).toBe('true');
  expect(split()).toBe(50);
  touch('pointerdown', button, 200);
  touch('pointermove', button, 100, 140);
  touch('pointerup', button, 100, 140);
  expect(split()).toBeCloseTo(25, 1);
  dispatch(button, new MouseEvent('click', { bubbles: true, detail: 1 }));
  expect(button.getAttribute('aria-pressed')).toBe('true');
});

it('gives a finger a strip down the split that drags it and never scrolls the page', () => {
  mountWipe();
  const grip = control('split-grip');
  // touch-action: none, so the browser hands the whole gesture to the drag.
  expect(grip.className).toContain('touch-none');
  expect(handle().className).toContain('touch-none');
  // A press beside the handle, off by a few px vertically, still moves the split.
  touch('pointerdown', grip, 210, 40);
  touch('pointermove', grip, 300, 60);
  touch('pointerup', grip, 300, 60);
  expect(split()).toBeCloseTo(75, 1);
});

it.each(['paused', 'playing'])(
  'coalesces a %s wipe without React commits or layout reads',
  (mode) => {
    const commits = vi.fn();
    mountWipe(commits);
    const picture = stage();
    const videos = picture.querySelectorAll('video');
    expect(videos).toHaveLength(2);
    let seconds = 0.5;
    if (mode === 'playing') {
      vi.spyOn(HTMLMediaElement.prototype, 'play').mockResolvedValue();
      const currentTime = { get: () => seconds };
      for (const video of videos) {
        Object.defineProperties(video, {
          currentTime,
          duration: { value: 2 },
          readyState: { value: 4 },
        });
        dispatch(video, new Event('loadedmetadata'));
      }
      click(control('play'));
      paint();
      click(control('inspect-toggle'));
    }
    expect(commits).toHaveBeenCalled();
    commits.mockClear();
    const bounds = vi.spyOn(picture, 'getBoundingClientRect');
    touch('pointerdown', picture, 60);
    for (const x of [100, 120, 140]) {
      touch('pointermove', picture, x - 5);
      touch('pointermove', picture, x);
      expect(frames.size).toBe(mode === 'playing' ? 2 : 1);
      seconds += 0.25;
      paint(seconds * 1000);
      expect(split()).toBe(x / 4);
      if (mode === 'playing') {
        expect(control<HTMLInputElement>('scrub').valueAsNumber).toBeCloseTo(seconds, 1);
        expect(control('frame').textContent).toContain(String(seconds * 24 + 1));
      }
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
    press('ArrowLeft', handle());
    expect(split()).toBe(70);
  },
);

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
it.each(['touchend', 'touchcancel', 'blur', 'unmount'])(
  'tracks the original finger through pointercancel and unlocks on %s',
  (end) => {
    const mounted = mountPage();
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
    contact('touchmove', 280);
    contact('touchmove', 340, 100, 1);
    contact('touchend', 340, 100, 1);
    paint();
    expect(split()).toBe(70);
    expect(pageLocked()).toBe(true);
    contact('touchmove', 290);
    if (end === 'blur') dispatch(window, new Event('blur'));
    else if (end === 'unmount') mounted.unmount();
    else contact(end, 300);
    if (end === 'touchend') expect(split()).toBe(75);
    expect(pageLocked()).toBe(false);
    expect(frames.size).toBe(0);
  },
);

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
