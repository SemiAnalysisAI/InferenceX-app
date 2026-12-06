import { chartDefinitions } from '@/components/inference/metric-registry';
import { paretoMaximizesX, type ParetoDirection } from '@/lib/charts/chart-utils';
import { globalParetoFrontier } from '@/lib/charts/pareto-frontier';
import type { Dot, Plot } from './chart-rail';
import { pathTrack, readAxis } from './reading-rails';

export type Measured = Dot & { row: { x: number; y: number } };
export function frontierStops(svg: SVGSVGElement, rows: Measured[]) {
  const key = document.querySelector<HTMLElement>('[data-testid=yaxis-metric-selector][data-value]')
    ?.dataset.value;
  const chart =
    chartDefinitions[
      /interactivity|交互/u.test(
        (svg.querySelector('.x-axis-label')?.textContent || '').toLowerCase(),
      )
        ? 0
        : 1
    ];
  const dir = chart[`${key}_roofline`] as ParetoDirection | undefined;
  if (!dir) return [];
  return globalParetoFrontier(
    rows.map((p) => ({ ...p.row, point: p })),
    paretoMaximizesX(dir),
    dir.startsWith('upper'),
  ).map((s) => s.point);
}
/** Compare all curves at ONE shared x. Prefer the centre read-head; if fewer
 * than two curves reach it, move to the nearest usable decile. No extrapolation. */
export function closeRails(plot: Plot, svg: SVGSVGElement) {
  const paths = plot.lines.map((l) => pathTrack(l, plot.origin)).filter((p) => p !== undefined);
  const { bounds: g } = plot,
    at = (n: number, axis: 'x' | 'y', y: number) =>
      readAxis(svg, axis, { x: n + plot.origin.x, y: y + plot.origin.y });
  for (const frac of [0.5, 0.4, 0.6, 0.3, 0.7, 0.2, 0.8, 0.1, 0.9]) {
    const x = g.x + g.w * frac;
    const entries = paths
      .filter((l) => l.name && l.min <= x && l.max >= x)
      .map((l) => {
        const q = l.sample(x);
        return { l, q, y: at(x, 'y', q.y) };
      })
      .filter((a) => Number.isFinite(a.y) && a.q.y >= g.y && a.q.y <= g.y + g.h);
    let best: { a: (typeof entries)[number]; b: (typeof entries)[number]; gap: number } | undefined;
    for (const [i, a] of entries.entries())
      for (const b of entries.slice(i + 1)) {
        const gap = Math.abs(b.y - a.y);
        if (a.l.name !== b.l.name && (!best || gap < best.gap)) best = { a, b, gap };
      }
    if (!best) continue;
    const { a, b, gap } = best,
      lo = Math.max(g.x, a.l.min, b.l.min, x - g.w * 0.21),
      hi = Math.min(g.x + g.w, a.l.max, b.l.max, x + g.w * 0.21);
    if (hi - lo < 4) continue;
    const route = (l: typeof a.l) =>
      Array.from({ length: 19 }, (_, i) => l.sample(lo + ((hi - lo) * i) / 18));
    const make = (v: typeof a): Measured => ({
      ...v.q,
      hw: v.l.name,
      row: { x: at(x, 'x', v.q.y), y: v.y, model: plot.points[0]?.row?.model },
    });
    return { a: make(a), b: make(b), gap, first: route(a.l), second: route(b.l) };
  }
}
