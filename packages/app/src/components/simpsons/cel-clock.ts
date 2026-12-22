/** Advance the plot's drawings together at a cel cadence rather than
 * continuously invalidating Chromium's input hit-test frame. Stock, the
 * header and the panel keep their own native timelines. Media pauses and
 * the end/finish callbacks of one-shot rides remain authoritative. */
export function celClock(layer: HTMLElement) {
  const captured = new Map<Animation, { at: number; end: number; held: boolean }>();
  const nativeRoutes = new WeakSet<Animation>();
  const sleeping = new Set<Animation>();
  let timer = 0;
  let inputUntil = 0;
  let changed = true;
  const added = new MutationObserver(() => {
    changed = true;
  });
  const discover = () => {
    changed = true;
  };
  const capture = (a: Animation, at: number) => {
    if (
      nativeRoutes.has(a) ||
      captured.has(a) ||
      a.playState !== 'running' ||
      !(a.effect instanceof KeyframeEffect)
    )
      return;
    // The two resident skaters have transform-only infinite routes. Let the
    // compositor advance them continuously; do not seek them on the input
    // thread. Temporary stunts still pause/resume the real route handles.
    if (
      a.effect.getTiming().iterations === Infinity &&
      a.effect.target instanceof HTMLElement &&
      a.effect.target.matches('[data-chart-cast="bart"],[data-chart-cast="lisa"]') &&
      a.effect.getKeyframes().every((k) => typeof k.transform === 'string')
    ) {
      nativeRoutes.add(a);
      return;
    }
    const end = Number(a.effect.getComputedTiming().endTime ?? Infinity);
    a.pause();
    captured.set(a, { at, end, held: false });
  };
  const tick = () => {
    const now = performance.now();
    if (now < inputUntil) return;
    if (changed) {
      changed = false;
      for (const a of layer.getAnimations({ subtree: true })) capture(a, now);
    }
    // Read every timeline before seeking any of them. A computed-timing
    // query following another player's seek can synchronously flush styles.
    const updates: [Animation, number, boolean][] = [];
    for (const [a, state] of captured) {
      if (a.playState === 'idle' || a.playState === 'finished') {
        captured.delete(a);
        continue;
      }
      const next = Number(a.currentTime ?? 0) + (state.held ? 0 : now - state.at);
      state.at = now;
      if (!state.held) updates.push([a, next, next >= state.end]);
    }
    for (const [a, next, ends] of updates) {
      if (ends) {
        a.finish();
        captured.delete(a);
      } else a.currentTime = next;
    }
  };
  const stop = () => {
    added.disconnect();
    layer.removeEventListener('animationstart', discover, true);
    layer.removeEventListener('transitionrun', discover, true);
    clearInterval(timer);
    timer = 0;
    for (const a of sleeping) if (a.playState === 'paused') a.play();
    sleeping.clear();
    for (const [a, state] of captured) if (!state.held && a.playState === 'paused') a.play();
    captured.clear();
  };
  return {
    suspend() {
      clearInterval(timer);
      timer = 0;
      const now = performance.now();
      for (const a of layer.getAnimations({ subtree: true })) {
        capture(a, now);
        // A transform-only resident route has no end callback and Chromium
        // does not paint a hidden document. Keep its timebase intact instead
        // of restarting the compositor during the first foreground input.
        if (
          !captured.has(a) &&
          a.playState === 'running' &&
          a.effect?.getTiming().iterations !== Infinity
        ) {
          a.pause();
          sleeping.add(a);
        }
      }
    },
    newRide(animations: Animation[]) {
      // planCircuit emits only transform keyframes and an infinite timing.
      // Its complete path never needs to be copied back out of the compositor.
      for (const a of animations) nativeRoutes.add(a);
    },
    input() {
      // The next cel catches up to wall time. Do not raster a decorative
      // frame in the task that constructs the native point detail panel.
      inputUntil = performance.now() + 75;
    },
    active(on: boolean) {
      if (!on) stop();
      else if (!timer) {
        changed = true;
        added.observe(layer, { childList: true, subtree: true });
        layer.addEventListener('animationstart', discover, true);
        layer.addEventListener('transitionrun', discover, true);
        const now = performance.now();
        // A foreground click should not rebuild or seek the riders before
        // the native point is hit. Resume the saved pose at the next cel.
        for (const state of captured.values()) state.at = now;
        for (const a of sleeping) if (a.playState === 'paused') a.play();
        sleeping.clear();
        timer = window.setInterval(tick, 100);
      }
    },
    hold(a: Animation, held: boolean) {
      const state = captured.get(a);
      if (state) {
        state.at = performance.now();
        state.held = held;
      } else if (held) a.pause();
      else if (a.playState === 'paused') a.play();
    },
    stop,
  };
}
