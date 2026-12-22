// @test-environment jsdom
/* oxlint-disable max-classes-per-file -- stand-ins for the WebGL renderer and browser observers */
import { afterEach, beforeEach, describe, expect, it, mock, vi } from 'bun:test';

import { stubGlobal, unstubAllGlobals } from '@/test/helpers';

const realThree = await import('three');
const render = vi.fn();
// jsdom gives no WebGL context, so only the renderer is replaced.
class FakeRenderer {
  domElement = document.createElement('canvas');
  setPixelRatio() {}
  setSize() {}
  render = render;
  dispose() {}
  forceContextLoss() {}
}
mock.module('three', () => ({ ...realThree, WebGLRenderer: FakeRenderer }));

const { createScene3D } = await import('./scene3d');

let frames: FrameRequestCallback[];
let onIntersect: IntersectionObserverCallback;

const flushFrames = () => {
  for (let i = 0; i < 100 && frames.length > 0; i++) frames.shift()!(performance.now());
};

beforeEach(() => {
  frames = [];
  render.mockClear();
  stubGlobal(
    'ResizeObserver',
    class {
      observe() {}
      disconnect() {}
    },
  );
  stubGlobal(
    'IntersectionObserver',
    class {
      constructor(callback: IntersectionObserverCallback) {
        onIntersect = callback;
      }
      observe() {}
      disconnect() {}
    },
  );
  stubGlobal('requestAnimationFrame', (frame: FrameRequestCallback) => frames.push(frame));
  stubGlobal('cancelAnimationFrame', () => {});
});

afterEach(() => {
  unstubAllGlobals();
  document.body.replaceChildren();
});

describe('createScene3D', () => {
  it('draws the scene again when a lost WebGL context is restored', () => {
    const container = document.createElement('div');
    document.body.append(container);
    const scene = createScene3D({
      container,
      labels: [],
      reducedMotion: true,
      onPick: () => {},
      onHover: () => {},
      onReady: () => {},
      onPlainWheel: () => {},
      onViews: () => {},
    });
    onIntersect(
      [{ isIntersecting: true } as IntersectionObserverEntry],
      {} as IntersectionObserver,
    );
    flushFrames();
    expect(render).toHaveBeenCalled();
    expect(frames).toEqual([]);
    render.mockClear();

    scene.canvas.dispatchEvent(new Event('webglcontextlost', { cancelable: true }));
    scene.canvas.dispatchEvent(new Event('webglcontextrestored'));
    flushFrames();

    expect(render).toHaveBeenCalledTimes(1);
    scene.dispose();
  });
});
