// @test-environment jsdom
import { afterEach, beforeEach, expect, it, mock, vi } from 'bun:test';
import { readFileSync } from 'node:fs';
import { act, Profiler } from 'react';
import * as media from '@/hooks/useMediaQuery';
import { click, dispatch, get, press, render } from '@/test/dom';
import * as helpers from '@/test/helpers';
import VideoClipStage from './VideoClipStage';

mock.module('@/lib/i18n/use-locale', () => ({ useLocale: () => 'en' }));
beforeEach(() => {
  vi.spyOn(media, 'useIsCoarsePointer').mockReturnValue(true);
  helpers.useFakeTimers({ toFake: ['requestAnimationFrame', 'cancelAnimationFrame'] });
});
afterEach(() => {
  vi.restoreAllMocks();
  helpers.useRealTimers();
  helpers.unstubAllGlobals();
  Reflect.deleteProperty(document, 'scrollingElement');
  Reflect.deleteProperty(document.documentElement, 'clientWidth');
  document.documentElement.style.removeProperty('overflow-y');
});

const clip = (id: string) => ({
  id,
  source: id,
  label: id,
  color: null,
  meta: '',
  empty: '',
  url: `/${id}.mp4`,
  posterUrl: `/${id}.jpg`,
});
const paint = (ms = 16) => act(() => helpers.advanceTimersByTime(ms));
const control = <T extends HTMLElement = HTMLElement>(name: string) =>
  get<T>(`[data-testid="video-results-${name}"]`);
const split = () =>
  Number.parseFloat(control('split').parentElement!.style.getPropertyValue('--vgx-split'));
const pointer = (type: string, clientX: number, clientY = 100, target = control('stage')) =>
  dispatch(
    target,
    new PointerEvent(type, { bubbles: true, pointerId: 7, pointerType: 'touch', clientX, clientY }),
  );
const contact = (type: string, clientX: number, clientY = 100, identifier = 0) => {
  const event = new Event(type, { bubbles: true, cancelable: true });
  const point = { clientX, clientY, identifier };
  Object.assign(event, { touches: type === 'touchmove' ? [point] : [], changedTouches: [point] });
  dispatch(control('stage'), event);
  return event.defaultPrevented;
};

function mount() {
  const commits = mock(() => {});
  const { unmount } = render(
    <Profiler id="stage" onRender={commits}>
      <VideoClipStage
        a={clip('a')}
        b={clip('b')}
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
  const stage = control('stage');
  const bounds = vi
    .spyOn(stage, 'getBoundingClientRect')
    .mockReturnValue(DOMRect.fromRect({ width: 400 }));
  const root = document.documentElement;
  Object.defineProperty(document, 'scrollingElement', { configurable: true, value: root });
  Object.defineProperty(root, 'clientWidth', { configurable: true, value: window.innerWidth });
  helpers.stubGlobal('visualViewport', { scale: 1, height: window.innerHeight });
  // Bun omits CSS modules. Use the stage's real scroll rules and their local class.
  stage.parentElement!.classList.add('stageColumn');
  const css = document.createElement('style');
  css.textContent = readFileSync(new URL('results.module.css', import.meta.url), 'utf8');
  document.body.append(css);
  return { stage, bounds, commits, unmount };
}

it.each(['split', 'split-grip'])(
  'drags the %s even when locked and suppresses its click',
  (name) => {
    mount();
    const handle = control('split');
    pointer('pointerdown', 200, 100, handle);
    pointer('pointerup', 200, 100, handle);
    dispatch(handle, new MouseEvent('click', { bubbles: true, detail: 1 }));
    expect(handle.getAttribute('aria-pressed')).toBe('true');
    expect(split()).toBe(50);
    const grip = control(name);
    expect(grip.className).toContain('touch-none');
    pointer('pointerdown', 210, 40, grip);
    pointer('pointermove', 100, 180, grip);
    pointer('pointerup', 100, 180, grip);
    expect(split()).toBe(25);
    dispatch(grip, new MouseEvent('click', { bubbles: true, detail: 1 }));
    expect(handle.getAttribute('aria-pressed')).toBe('true');
  },
);

it.each(['paused', 'playing'])(
  'coalesces a %s wipe without React commits or layout reads',
  (mode) => {
    const { stage, bounds, commits } = mount();
    const playing = mode === 'playing';
    let seconds = 0.5;
    if (playing) {
      vi.spyOn(HTMLMediaElement.prototype, 'play').mockResolvedValue();
      const currentTime = { get: () => seconds };
      for (const video of stage.querySelectorAll('video')) {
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
    expect(stage.querySelectorAll('video')).toHaveLength(2);
    expect(commits).toHaveBeenCalled();
    commits.mockClear();
    pointer('pointerdown', 60);
    // The first sample claims the gesture, the last determines its position.
    const move = new PointerEvent('pointermove', { bubbles: true, pointerId: 7, clientX: 110 });
    Object.defineProperty(move, 'getCoalescedEvents', {
      value: () => [
        { clientX: 90, clientY: 100 },
        { clientX: 100, clientY: 160 },
      ],
    });
    dispatch(stage, move);
    paint();
    expect(split()).toBe(25);
    for (const x of [100, 120, 140]) {
      pointer('pointermove', x - 5);
      pointer('pointermove', x);
      expect(helpers.getTimerCount()).toBe(playing ? 2 : 1);
      seconds += 0.25;
      paint(112); // Allow a 100 ms playback readout tick.
      expect(split()).toBe(x / 4);
      if (playing) {
        expect(control<HTMLInputElement>('scrub').valueAsNumber).toBeCloseTo(seconds, 1);
        expect(control('frame').textContent).toContain(String(seconds * 24 + 1));
      }
    }
    expect(bounds).toHaveBeenCalledTimes(1);
    expect(stage.dataset.wipeMoving).toBeDefined();
    bounds.mockReturnValue(DOMRect.fromRect({ x: 20, width: 200 }));
    dispatch(window, new Event('resize'));
    pointer('pointermove', 100);
    paint();
    expect(split()).toBe(40);
    expect(bounds).toHaveBeenCalledTimes(2);
    pointer('pointermove', 120);
    pointer('pointerup', 170);
    paint();
    expect(split()).toBe(75);
    expect(stage.dataset.wipeMoving).toBeUndefined();
    expect(commits).not.toHaveBeenCalled();
    press('ArrowLeft', control('split'));
    expect(split()).toBe(70);
  },
);

const pageLocked = () => getComputedStyle(document.documentElement).overflowY === 'hidden';

function diagonal(fast = false) {
  pointer('pointerdown', 60);
  expect(pageLocked()).toBe(false);
  pointer('pointermove', 69, 111);
  if (fast) expect(contact('touchmove', 69, 111)).toBe(true);
  paint();
  pointer('pointermove', 76, 124);
  expect(contact('touchmove', 76, 124)).toBe(true);
  paint();
}

it('does not capture or block a vertical scroll on the picture', () => {
  const { stage } = mount();
  const capture = vi.spyOn(stage, 'setPointerCapture');
  pointer('pointerdown', 60);
  pointer('pointermove', 68, 130);
  expect(contact('touchmove', 68, 130)).toBe(false);
  expect(pageLocked()).toBe(false);
  expect(capture).not.toHaveBeenCalled();
  pointer('pointercancel', 68, 130);
  expect(split()).toBe(50);
});

it.each(['touchend', 'touchcancel', 'blur', 'unmount'])(
  'tracks the original finger through pointercancel and unlocks on %s',
  (end) => {
    const { unmount, commits } = mount();
    commits.mockClear();
    diagonal();
    expect(pageLocked()).toBe(true);
    expect(contact('touchmove', 88, 134)).toBe(false);
    pointer('pointercancel', 88, 134);
    pointer('lostpointercapture', 88, 134);
    contact('touchmove', 280);
    contact('touchmove', 340, 100, 1);
    contact('touchend', 340, 100, 1);
    paint();
    expect(split()).toBe(70);
    expect(commits).not.toHaveBeenCalled();
    expect(pageLocked()).toBe(true);
    contact('touchmove', 290);
    if (end === 'blur') dispatch(window, new Event('blur'));
    else if (end === 'unmount') unmount();
    else contact(end, 300);
    if (end !== 'unmount') expect(split()).toBe(end === 'touchend' ? 75 : 72.5);
    expect(pageLocked()).toBe(false);
    expect(helpers.getTimerCount()).toBe(0);
  },
);

it.each(['fast start', 'CSS override', 'nested scroller'])(
  'keeps canceling scroll on %s',
  (reason) => {
    const { stage } = mount();
    const capture = vi.spyOn(stage, 'setPointerCapture');
    if (reason === 'CSS override') document.documentElement.style.overflowY = 'auto';
    if (reason === 'nested scroller') {
      const parent = stage.parentElement!;
      parent.style.overflowY = 'auto';
      Object.defineProperty(parent, 'scrollHeight', { value: 600 });
    }
    diagonal(reason === 'fast start');
    expect(capture).toHaveBeenCalledWith(7);
    expect(pageLocked()).toBe(false);
    pointer('pointermove', 120, 230);
    expect(contact('touchmove', 120, 230)).toBe(true);
    paint();
    expect(split()).toBe(30);
    pointer('pointerup', 120);
    expect(contact('touchmove', 120, 230)).toBe(false);
  },
);

it('follows a drag after a page scrollbar moves the stage without resizing it', () => {
  const observers: { targets: Element[]; notify: () => void }[] = [];
  helpers.stubGlobal(
    'ResizeObserver',
    class {
      targets: Element[] = [];
      constructor(callback: ResizeObserverCallback) {
        observers.push({
          targets: this.targets,
          notify: () => callback([], this as unknown as ResizeObserver),
        });
      }
      observe(target: Element) {
        this.targets.push(target);
      }
      unobserve() {}
      disconnect() {}
    },
  );
  const { bounds } = mount();
  const grip = control('split-grip');
  pointer('pointerdown', 200, 100, grip);
  pointer('pointermove', 100, 100, grip);
  paint();
  expect(split()).toBe(25);
  // A classic scrollbar appears, so the root narrows and the centred stage shifts 20 px.
  bounds.mockReturnValue(DOMRect.fromRect({ x: 20, width: 400 }));
  for (const observer of observers)
    if (observer.targets.includes(document.documentElement)) observer.notify();
  pointer('pointermove', 120, 100, grip);
  paint();
  expect(split()).toBe(25);
  pointer('pointerup', 120, 100, grip);
});
