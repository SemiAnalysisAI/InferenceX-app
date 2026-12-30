// @test-environment jsdom
/* oxlint-disable max-classes-per-file -- stand-ins for the muxer and WebCodecs classes */
import { afterEach, describe, expect, it, mock } from 'bun:test';

mock.module('mp4-muxer', () => ({
  Muxer: class {
    target: { buffer: ArrayBuffer };
    constructor(options: { target: { buffer: ArrayBuffer } }) {
      this.target = options.target;
    }
    addVideoChunk() {}
    finalize() {}
  },
  ArrayBufferTarget: class {
    buffer = new ArrayBuffer(8);
  },
}));
mock.module('@jpinsonneau/html-to-image', () => ({
  toCanvas: () => {
    const canvas = document.createElement('canvas');
    canvas.width = 20;
    canvas.height = 10;
    return Promise.resolve(canvas);
  },
}));

const ctx = new Proxy(
  {},
  {
    get: (_target, key) => (key === 'measureText' ? () => ({ width: 1 }) : () => {}),
    set: () => true,
  },
);
HTMLCanvasElement.prototype.getContext = (() => ctx) as never;

let encoderClosed = 0;
class FakeVideoEncoder {
  state = 'unconfigured';
  encodeQueueSize = 0;
  configure() {
    this.state = 'configured';
  }
  encode() {}
  flush() {
    return Promise.resolve();
  }
  close() {
    this.state = 'closed';
    encoderClosed += 1;
  }
}
(globalThis as Record<string, unknown>).VideoEncoder = FakeVideoEncoder;
(globalThis as Record<string, unknown>).VideoFrame = class {
  close() {}
};

const downloads: string[] = [];
HTMLAnchorElement.prototype.click = function (this: HTMLAnchorElement) {
  downloads.push(this.download);
};
let objectUrls = 0;
URL.createObjectURL = () => {
  objectUrls += 1;
  return `blob:replay-${objectUrls}`;
};
URL.revokeObjectURL = () => {};

// Records the timers the export starts so the test can see which are still pending.
const realSetTimeout = globalThis.setTimeout;
const realClearTimeout = globalThis.clearTimeout;
const pending = new Map<unknown, number>();
globalThis.setTimeout = ((fn: () => void, ms?: number) => {
  const id = realSetTimeout(
    () => {
      pending.delete(id);
      fn();
    },
    Math.min(ms ?? 0, 5),
  );
  pending.set(id, ms ?? 0);
  return id;
}) as typeof setTimeout;
globalThis.clearTimeout = ((id: ReturnType<typeof setTimeout>) => {
  pending.delete(id);
  realClearTimeout(id);
}) as typeof clearTimeout;

// The mocks must be registered before exportMp4 loads, so it is imported after them.
const { exportReplayMp4 } = await import('../exportMp4');

function panel() {
  const root = document.createElement('div');
  root.innerHTML = '<svg></svg>';
  document.body.append(root);
  return root;
}

afterEach(() => {
  downloads.length = 0;
  objectUrls = 0;
  encoderClosed = 0;
  pending.clear();
});

describe('exportReplayMp4 cancellation', () => {
  it('a cancel during the last frame saves no file', async () => {
    const controller = new AbortController();
    const frames: number[] = [];
    const run = exportReplayMp4({
      captureRoot: panel(),
      fileName: 'replay',
      fps: 1,
      durationSec: 2,
      signal: controller.signal,
      renderFrame: (fraction) => {
        frames.push(fraction);
        if (fraction === 1) controller.abort();
        return Promise.resolve();
      },
    });
    await expect(run).rejects.toThrow('Export cancelled');
    expect(frames).toEqual([0, 1]);
    expect(downloads).toHaveLength(0);
    expect(objectUrls).toBe(0);
    expect(encoderClosed).toBe(1);
  });

  it('a cancel during the flush saves no file', async () => {
    const controller = new AbortController();
    const flush = FakeVideoEncoder.prototype.flush;
    FakeVideoEncoder.prototype.flush = function () {
      controller.abort();
      return Promise.resolve();
    };
    try {
      const run = exportReplayMp4({
        captureRoot: panel(),
        fileName: 'replay',
        fps: 1,
        durationSec: 2,
        signal: controller.signal,
        renderFrame: async () => {},
      });
      await expect(run).rejects.toThrow('Export cancelled');
    } finally {
      FakeVideoEncoder.prototype.flush = flush;
    }
    expect(downloads).toHaveLength(0);
    expect(objectUrls).toBe(0);
    expect(encoderClosed).toBe(1);
  });

  it('a finished export leaves no flush timeout pending', async () => {
    await exportReplayMp4({
      captureRoot: panel(),
      fileName: 'replay',
      fps: 1,
      durationSec: 2,
      renderFrame: async () => {},
    });
    expect(downloads).toHaveLength(1);
    expect(encoderClosed).toBe(1);
    expect([...pending.values()]).not.toContain(30_000);
  });

  it('a cancel before the last frame saves nothing', async () => {
    const controller = new AbortController();
    const run = exportReplayMp4({
      captureRoot: panel(),
      fileName: 'replay',
      fps: 1,
      durationSec: 3,
      signal: controller.signal,
      renderFrame: (fraction) => {
        if (fraction === 0) controller.abort();
        return Promise.resolve();
      },
    });
    await expect(run).rejects.toThrow('Export cancelled');
    expect(downloads).toHaveLength(0);
  });
});
