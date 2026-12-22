import { useEffect, useRef } from 'react';
import { untilMinecraftExit } from './minecraft-activation';
import type { BlockDrift, DriftSize } from './minecraft-blocks';
import { minecraftGameIsOpen, onMinecraftGameActivity } from './minecraft-game-activity';
import type { DriftMessage } from './minecraft-scene-worker';

function mountDrift(host: HTMLDivElement) {
  // The drawing surface is owned entirely by this layer, never a stock canvas.
  let canvas: HTMLCanvasElement | undefined;
  let worker: Worker | undefined;
  let local: BlockDrift | undefined;
  let disposed = false;
  let workerReady = false;
  let usingFallback = false;
  const motion = window.matchMedia('(prefers-reduced-motion: reduce)');
  const playing = () => !motion.matches && !document.hidden;
  const size = (): DriftSize => ({
    width: host.clientWidth,
    height: host.clientHeight,
    dpr: window.devicePixelRatio,
  });
  const send = (command: DriftMessage, transfer: Transferable[] = []) =>
    workerReady && worker?.postMessage(command, transfer);
  const mountCanvas = () => {
    canvas?.remove();
    canvas = document.createElement('canvas');
    canvas.className = 'block h-full w-full pointer-events-none';
    host.append(canvas);
    return canvas;
  };
  const play = () => {
    const active = playing();
    send({ type: 'motion', motion: active });
    local?.animate(active);
  };
  const resize = () => {
    const dimensions = size();
    send({ type: 'resize', size: dimensions });
    local?.resize(dimensions);
  };
  const fallback = async () => {
    if (disposed || usingFallback) return;
    usingFallback = true;
    worker?.terminate();
    worker = undefined;
    const target = mountCanvas();
    try {
      const { createBlockDrift } = await import('./minecraft-blocks');
      if (disposed) return;
      local = createBlockDrift(target);
      resize();
      play();
    } catch {
      target.remove();
    }
  };

  const target = mountCanvas();
  if (typeof Worker === 'undefined' || typeof target.transferControlToOffscreen !== 'function') {
    void fallback();
  } else {
    try {
      // A transparent software-WebGL swap can block its caller on a GPU
      // readback. Transfer this independent surface so chart frames need
      // not share a requestAnimationFrame callback with the cube renderer.
      // oxlint-disable-next-line unicorn/relative-url-style
      const backdropWorker = new Worker(new URL('./minecraft-scene-worker.ts', import.meta.url), {
        type: 'module',
      });
      worker = backdropWorker;
      backdropWorker.addEventListener(
        'error',
        () => {
          if (disposed) backdropWorker.terminate();
          else void fallback();
        },
        { once: true },
      );
      backdropWorker.addEventListener('message', ({ data }) => {
        if (disposed) {
          backdropWorker.terminate();
          return;
        }
        if (data === 'ready' && !workerReady) {
          workerReady = true;
          try {
            const offscreen = target.transferControlToOffscreen();
            send({ type: 'start', canvas: offscreen, size: size(), motion: playing() }, [
              offscreen,
            ]);
          } catch {
            void fallback();
          }
        } else if (data === 'fallback') void fallback();
      });
    } catch {
      void fallback();
    }
  }

  const observer = new ResizeObserver(resize);
  observer.observe(host);
  window.addEventListener('resize', resize);
  document.addEventListener('visibilitychange', play);
  motion.addEventListener('change', play);
  return () => {
    disposed = true;
    observer.disconnect();
    window.removeEventListener('resize', resize);
    document.removeEventListener('visibilitychange', play);
    motion.removeEventListener('change', play);
    // A quick theme exit can happen while the worker still imports its
    // chunks. Ending it then aborts that bootstrap as a network error.
    // The canvas is removed now; a not-yet-ready worker exits on readiness
    // without ever receiving the surface or creating a renderer.
    if (workerReady) worker?.terminate();
    local?.dispose();
    canvas?.remove();
  };
}

export default function MinecraftScene() {
  const surface = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const host = surface.current;
    if (!host) return;
    let release: (() => void) | undefined;
    const reconcile = () => {
      if (minecraftGameIsOpen() || !document.documentElement.classList.contains('minecraft')) {
        release?.();
        release = undefined;
      } else {
        release ??= mountDrift(host);
      }
    };
    const unlisten = onMinecraftGameActivity(reconcile);
    reconcile();
    return untilMinecraftExit(() => {
      unlisten();
      release?.();
    });
  }, []);

  return (
    <div
      ref={surface}
      aria-hidden="true"
      className="h-full w-full pointer-events-none"
      style={{ contain: 'strict' }}
    />
  );
}
