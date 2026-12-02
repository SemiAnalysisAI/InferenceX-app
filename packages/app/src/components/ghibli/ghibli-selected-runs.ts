import type { ScatterPointSnapshot } from '@/lib/d3-chart/layers/canvas-points';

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
  return (
    p.interactive &&
    (!frame ||
      (p.clientX >= frame.left - margin &&
        p.clientX <= frame.right + margin &&
        p.clientY >= frame.top - margin &&
        p.clientY <= frame.bottom + margin))
  );
}
