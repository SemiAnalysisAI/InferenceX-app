import type { PointShape } from '@/components/effects/canvas-point-paint';
import { canvasPointLayerOf } from '@/lib/d3-chart/layers/canvas-point-registry';
import { SHAPE_ORDER } from '@/lib/charts/chart-rendering';
import { getPrecisionLabel, type Precision } from '@/lib/catalog/data-mappings';
import { decorateDonut, ns } from './donut-glyph';

const foods: Record<PointShape, [string, string]> = {
  circle: ['Donut', '甜甜圈'],
  square: ['Duff', '达夫罐'],
  triangle: ['Squishee', '冰沙杯'],
  diamond: ['Krusty Burger', '小丑汉堡'],
};
const ink = '#3b2443';
const painted = new WeakMap<HTMLElement, string>();

/**
 * Each point shape on the chart and the precisions it stands for. The stock chart picks a
 * shape from the precision's place in the selected list, so read it from the plotted points.
 */
export function shapePrecisions(
  points: readonly { shape: PointShape; opacity: number; datum: unknown }[],
) {
  const byShape = new Map<PointShape, Set<string>>();
  for (const point of points) {
    const precision = (point.datum as { precision?: unknown } | null)?.precision;
    if (point.opacity <= 0 || typeof precision !== 'string' || !precision) continue;
    const seen = byShape.get(point.shape);
    if (seen) seen.add(precision);
    else byShape.set(point.shape, new Set([precision]));
  }
  return SHAPE_ORDER.flatMap((shape) => {
    const seen = byShape.get(shape);
    return seen
      ? [{ shape, precisions: [...seen].map((p) => getPrecisionLabel(p as Precision)) }]
      : [];
  });
}

/** Fill the printed key with the shapes this figure plots. Hidden when there are none. */
export function paintPrecisionKey(legend: HTMLElement, figure: Element | null, paper: string) {
  const zh = document.documentElement.lang.startsWith('zh');
  const entries = shapePrecisions(canvasPointLayerOf(figure)?.snapshot() ?? []);
  const signature = `${zh}|${paper}|${entries.map((e) => `${e.shape}:${e.precisions}`).join(';')}`;
  if (painted.get(legend) === signature) return;
  painted.set(legend, signature);
  legend.hidden = entries.length === 0;
  legend.setAttribute('aria-label', zh ? '精度图例' : 'Precision key');
  legend.replaceChildren(
    ...entries.map(({ shape, precisions }) => {
      const cell = document.createElement('span'),
        icon = document.createElementNS(ns, 'svg');
      icon.setAttribute('viewBox', '-1.4 -1.4 2.8 2.8');
      icon.setAttribute('width', '16');
      icon.setAttribute('height', '16');
      icon.setAttribute('aria-hidden', 'true');
      decorateDonut(icon, shape, ink, paper || '#fff5d1');
      cell.append(icon, `${foods[shape][zh ? 1 : 0]} · ${precisions.join(' / ')}`);
      return cell;
    }),
  );
}
