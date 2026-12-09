import type {
  CanvasPointLayerElement,
  ScatterPointSnapshot,
} from '@/lib/d3-chart/layers/canvas-points';
import {
  CANVAS_POINT_LAYER_SELECTOR,
  POINT_HIT_AREA_CLASS,
  canvasPointLayerOf,
} from '@/lib/d3-chart/layers/canvas-point-registry';

interface Frame {
  left: number;
  top: number;
  right: number;
  bottom: number;
}

/** ScatterGraph sets `interactive` from its stock isPointVisible predicate.
 * Legend hover updates paint opacity only. A caption follows the selection,
 * not the temporary appearance of the marks. */
export function selectedRun(p: ScatterPointSnapshot, frame?: Frame, margin = 0.1) {
  return p.interactive && inFrame(p, frame, margin);
}

/** Whether a mark sits inside the plot frame, give or take `margin` pixels. */
export function inFrame(p: { clientX: number; clientY: number }, frame?: Frame, margin = 0.1) {
  return (
    !frame ||
    (p.clientX >= frame.left - margin &&
      p.clientX <= frame.right + margin &&
      p.clientY >= frame.top - margin &&
      p.clientY <= frame.bottom + margin)
  );
}

/** The run a click on a chart's point layer lands on, found with stock's own hit grid, so it is
 * the run stock pins. Undefined when the click missed every run. */
export function clickedRun(target: Element, event: MouseEvent): ScatterPointSnapshot | undefined {
  if (!target.classList.contains(POINT_HIT_AREA_CLASS)) return undefined;
  const element = target.closest<CanvasPointLayerElement>(CANVAS_POINT_LAYER_SELECTOR);
  const layer = canvasPointLayerOf(element);
  const points = element?.scatterPoints?.();
  const origin = points?.[0];
  if (!layer || !points || !origin) return undefined;
  // Snapshot client coordinates are the plot origin plus the layer's own coordinates.
  const index = layer.hitTest(
    event.clientX - (origin.clientX - origin.x),
    event.clientY - (origin.clientY - origin.y),
  );
  return index >= 0 ? points[index] : undefined;
}
