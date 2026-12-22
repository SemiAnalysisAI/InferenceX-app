/** Let the stock render finish before doing decorative geometry. */
export function afterFrame(draw: () => void) {
  let task = 0;
  const frame = window.requestAnimationFrame(() => {
    task = window.setTimeout(draw, 0);
  });
  return () => {
    window.cancelAnimationFrame(frame);
    window.clearTimeout(task);
  };
}

type FlightSprites = () => (HTMLImageElement | null)[] | null;
const flights = new Set<FlightSprites>();
let cancelFlightSample: (() => void) | undefined;
let lastFlightSample = -Infinity;

function scheduleFlightSample() {
  if (flights.size === 0 || cancelFlightSample) return;
  cancelFlightSample = afterFrame(() => {
    cancelFlightSample = undefined;
    const now = performance.now();
    // Stock controls do not move with the sprite. Batch all overlap reads,
    // with headroom below the shortest allowed continuous cover.
    if (now - lastFlightSample >= 45) {
      lastFlightSample = now;
      const sprites = new Set<HTMLImageElement | null>();
      for (const flight of flights) {
        const current = flight();
        if (current) current.forEach((sprite) => sprites.add(sprite));
        else flights.delete(flight);
      }
      yieldSwitchLabels([...sprites]);
    }
    scheduleFlightSample();
  });
}

/** Observe active flights together; null retires a flight. */
export function watchFlightLabels(sprites: FlightSprites) {
  flights.add(sprites);
  scheduleFlightSample();
  return () => {
    flights.delete(sprites);
    if (flights.size > 0) return;
    cancelFlightSample?.();
    cancelFlightSample = undefined;
    lastFlightSample = -Infinity;
  };
}

/** Keep routes and dimensions; yield only where a sprite crosses a switch label. */
function yieldSwitchLabels(sprites: (HTMLImageElement | null)[]) {
  const visible = sprites.flatMap((sprite) => {
    if (!sprite) return [];
    const rect = sprite.getBoundingClientRect();
    if (rect.right + 6 <= 0 || rect.left - 6 >= innerWidth) return [];
    return [{ sprite, rect }];
  });
  if (visible.length === 0) return;
  const labels = [
    ...document.querySelectorAll<HTMLElement>(
      "label[for^='scatter-'], [data-testid='legend-advanced-toggle']",
    ),
  ]
    .map((label) => label.getBoundingClientRect())
    .filter((r) => r.width > 0 && r.height > 0 && r.bottom > 0 && r.top < innerHeight);
  for (const { sprite, rect } of visible) {
    const over = labels.some(
      (r) =>
        rect.right + 6 > r.left &&
        rect.left - 6 < r.right &&
        rect.bottom + 6 > r.top &&
        rect.top - 6 < r.bottom,
    );
    if (Object.hasOwn(sprite.dataset, 'mcYieldLabels') !== over)
      sprite.toggleAttribute('data-mc-yield-labels', over);
  }
}
