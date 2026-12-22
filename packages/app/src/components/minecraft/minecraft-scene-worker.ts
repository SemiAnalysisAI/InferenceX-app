import { createBlockDrift, type BlockDrift, type DriftSize } from './minecraft-blocks';

export type DriftMessage =
  | { type: 'start'; canvas: OffscreenCanvas; size: DriftSize; motion: boolean }
  | { type: 'resize'; size: DriftSize }
  | { type: 'motion'; motion: boolean };

let backdrop: BlockDrift | undefined;
self.addEventListener('message', ({ data }: MessageEvent<DriftMessage>) => {
  try {
    if (data.type === 'start') {
      backdrop = createBlockDrift(data.canvas);
      backdrop.resize(data.size);
      backdrop.animate(data.motion);
    } else if (data.type === 'resize') backdrop?.resize(data.size);
    else backdrop?.animate(data.motion);
  } catch {
    // DedicatedWorkerGlobalScope.postMessage has no target-origin argument.
    // oxlint-disable-next-line unicorn/require-post-message-target-origin
    self.postMessage('fallback');
  }
});

// Signal that the module graph has loaded before the owner transfers a surface.
// oxlint-disable-next-line unicorn/require-post-message-target-origin
self.postMessage('ready');
