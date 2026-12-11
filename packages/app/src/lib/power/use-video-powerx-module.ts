import { useEffect, useState } from 'react';

import type * as VideoPowerX from './video-powerx';

/** `video-powerx.ts`: the VideoGenX History transforms behind PowerX's video scenario. */
export type VideoPowerXModule = typeof VideoPowerX;

let loaded: VideoPowerXModule | undefined;
let pending: Promise<VideoPowerXModule> | undefined;

/** Starts (or joins) the chunk load; tests await it so a first render already has the module. */
export function loadVideoPowerX(): Promise<VideoPowerXModule> {
  pending ??= import('./video-powerx').then(
    (module) => (loaded = module),
    (error: unknown) => {
      // Let a later mount retry a failed chunk load.
      pending = undefined;
      throw error;
    },
  );
  return pending;
}

/**
 * Loads `video-powerx.ts` and the /vgx results code it reads in their own chunk, only where the
 * video scenario needs them. The global filter and the inference chart mount on every route, so
 * a static import would put them in every page's first JavaScript. It does not need a
 * QueryClient because the global filter provider mounts outside one in tests.
 */
export function useVideoPowerXModule(enabled: boolean): {
  module: VideoPowerXModule | undefined;
  error: Error | null;
} {
  const [state, setState] = useState<{ module?: VideoPowerXModule; error: Error | null }>(() => ({
    module: loaded,
    error: null,
  }));
  useEffect(() => {
    if (!enabled || state.module) return;
    let active = true;
    loadVideoPowerX().then(
      (module) => active && setState({ module, error: null }),
      (error: unknown) =>
        active && setState({ error: error instanceof Error ? error : new Error(String(error)) }),
    );
    return () => {
      active = false;
    };
  }, [enabled, state.module]);
  return {
    module: enabled ? (state.module ?? loaded) : undefined,
    error: enabled ? state.error : null,
  };
}
