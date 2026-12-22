import { describe, expect, it } from 'bun:test';

import {
  canDraw,
  holdsStill,
  keepsRunning,
  sways,
  wheelGesture,
  type LoopState,
} from './interaction';

const wheel = (deltaY: number, keys: { ctrlKey?: boolean; metaKey?: boolean } = {}, mode = 0) => ({
  ctrlKey: false,
  metaKey: false,
  ...keys,
  deltaY,
  deltaMode: mode,
});

describe('wheel over the 3D model', () => {
  it('leaves the plain wheel to the page, in every delta mode', () => {
    for (const deltaY of [-300, -100, -1, 0, 1, 100, 300])
      for (const mode of [0, 1, 2])
        expect(wheelGesture(wheel(deltaY, {}, mode))).toEqual({ kind: 'scroll' });
  });

  it('zooms with Ctrl or Cmd held: away for wheel down, closer for wheel up', () => {
    const down = wheelGesture(wheel(100, { ctrlKey: true }));
    const up = wheelGesture(wheel(-100, { ctrlKey: true }));
    if (down.kind !== 'zoom' || up.kind !== 'zoom') throw new Error('expected a zoom');
    // One notch of 100 px: 0.95 ** -0.9 away, and the inverse closer.
    expect(down.factor).toBeCloseTo(1.0472, 4);
    expect(up.factor).toBeCloseTo(1 / 1.0472, 4);
    expect(down.factor * up.factor).toBeCloseTo(1, 12);
    expect(wheelGesture(wheel(100, { metaKey: true }))).toEqual(down);
    expect(wheelGesture(wheel(0, { ctrlKey: true }))).toEqual({ kind: 'zoom', factor: 1 });
  });

  it('reads line and page deltas as 16 and 100 pixels', () => {
    const pixels = wheelGesture(wheel(48, { ctrlKey: true }));
    expect(wheelGesture(wheel(3, { ctrlKey: true }, 1))).toEqual(pixels);
    expect(wheelGesture(wheel(1, { ctrlKey: true }, 2))).toEqual(
      wheelGesture(wheel(100, { ctrlKey: true })),
    );
  });

  it('amplifies the small steps of a trackpad pinch ten times', () => {
    const pinch = wheelGesture(wheel(4, { ctrlKey: true }), true);
    expect(pinch).toEqual(wheelGesture(wheel(40, { ctrlKey: true })));
    // Without the pinch flag the same event is a tenth of that step.
    const key = wheelGesture(wheel(4, { ctrlKey: true }));
    if (pinch.kind !== 'zoom' || key.kind !== 'zoom') throw new Error('expected a zoom');
    expect(Math.log(pinch.factor) / Math.log(key.factor)).toBeCloseTo(10, 9);
  });

  it('never moves the camera by more than a factor of 1.6 in one event', () => {
    expect(wheelGesture(wheel(100_000, { ctrlKey: true }))).toEqual({ kind: 'zoom', factor: 1.6 });
    expect(wheelGesture(wheel(-100_000, { ctrlKey: true }))).toEqual({
      kind: 'zoom',
      factor: 1 / 1.6,
    });
  });
});

const REST: LoopState = {
  onScreen: true,
  tabHidden: false,
  autoRotate: false,
  pointerInside: false,
  scrolling: false,
  travelling: false,
  settling: false,
};

describe('frame loop of the 3D model', () => {
  it('asks for no further frame while the scene rests', () => {
    expect(canDraw(REST)).toBe(true);
    expect(sways(REST)).toBe(false);
    expect(keepsRunning(REST)).toBe(false);
    // Scrolling the page or resting the pointer on the scene does not start the loop either.
    expect(keepsRunning({ ...REST, scrolling: true })).toBe(false);
    expect(keepsRunning({ ...REST, pointerInside: true })).toBe(false);
  });

  it('draws nothing off screen or in a hidden tab, whatever else is on', () => {
    const busy: LoopState = { ...REST, autoRotate: true, travelling: true, settling: true };
    for (const hidden of [
      { ...busy, onScreen: false },
      { ...busy, tabHidden: true },
    ]) {
      expect(canDraw(hidden)).toBe(false);
      expect(sways(hidden)).toBe(false);
      expect(keepsRunning(hidden)).toBe(false);
    }
  });

  it('sways with auto-rotate on, and rests under the pointer', () => {
    const rotating = { ...REST, autoRotate: true };
    expect(sways(rotating)).toBe(true);
    expect(keepsRunning(rotating)).toBe(true);
    expect(holdsStill(rotating)).toBe(false);
    const hovered = { ...rotating, pointerInside: true };
    expect(sways(hovered)).toBe(false);
    expect(keepsRunning(hovered)).toBe(false);
    expect(holdsStill(hovered)).toBe(false);
  });

  it('holds the camera still while the page scrolls, and resumes by itself', () => {
    const scrolling = { ...REST, autoRotate: true, scrolling: true };
    expect(sways(scrolling)).toBe(false);
    expect(holdsStill(scrolling)).toBe(true);
    // The loop keeps asking for frames, so the sway resumes when the page stops.
    expect(keepsRunning(scrolling)).toBe(true);
    // A camera the reader threw waits for the page too, and finishes afterwards.
    const thrown = { ...REST, scrolling: true, settling: true };
    expect(holdsStill(thrown)).toBe(true);
    expect(keepsRunning(thrown)).toBe(true);
  });

  it('lets a moved camera settle, then stops', () => {
    expect(keepsRunning({ ...REST, settling: true })).toBe(true);
    expect(keepsRunning({ ...REST, settling: true, pointerInside: true })).toBe(true);
    expect(keepsRunning({ ...REST, settling: false })).toBe(false);
  });

  it('keeps drawing while the camera travels, even while the page scrolls', () => {
    const travelling = { ...REST, autoRotate: true, travelling: true };
    expect(sways(travelling)).toBe(false);
    expect(holdsStill({ ...travelling, scrolling: true })).toBe(false);
    expect(keepsRunning(travelling)).toBe(true);
    expect(keepsRunning({ ...REST, travelling: true })).toBe(true);
  });
});
