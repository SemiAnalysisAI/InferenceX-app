import { formatHoverValue } from '@/components/inference/utils/tooltipUtils';
import { axisLabelUnit } from '@/lib/d3-chart/tooltip-shell';
import { axisTitles } from './gta-dock';
import { chartFrontier, seriesName, type FrontierPoint } from './gta-frontier';

export type Scene =
  | 'amanda'
  | 'simeon'
  | 'friedlander'
  | 'norton'
  | 'wade'
  | 'tracey'
  | 'franklin-bike';
interface Anchor {
  x: number;
  y: number;
}
type Lines = readonly [title: string, body: string];

export interface SceneRead {
  anchor: Anchor;
  lines: Lines;
  route?: Anchor[];
}

export const artWidth: Record<Scene, number> = {
  amanda: 77,
  simeon: 80,
  friedlander: 116,
  norton: 99,
  wade: 63,
  tracey: 96,
  'franklin-bike': 139,
};

interface Datum {
  id?: unknown;
  conc?: number;
  x?: number;
  y?: number;
  precision?: string;
  date?: string;
}
const datum = (point: FrontierPoint) => point.datum as Datum;
const yValue = (point: FrontierPoint) => datum(point).y;
const number = (value: unknown): value is number =>
  typeof value === 'number' && Number.isFinite(value);

/** Infrastructure run IDs can span concurrency. Keep each actual plotted coordinate distinct. */
export function pointKey(point: FrontierPoint): string {
  const { id, conc, x, y, precision, date } = datum(point);
  return JSON.stringify([point.key, id, date, precision, conc, x, y]);
}

const seriesCount = (points: FrontierPoint[]) => new Set(points.map((p) => p.key)).size;

export function readStreetScene(
  scene: Scene,
  svg: SVGSVGElement,
  points: FrontierPoint[],
  earlier: FrontierPoint[],
  left: Anchor,
  date: string,
  zh: boolean,
): SceneRead | null {
  if (points.length === 0) return null;
  const values = points
    .filter((p) => number(yValue(p)))
    .toSorted((a, b) => yValue(a)! - yValue(b)!);
  const low = values[0];
  const high = values.at(-1);
  const count = points.length;
  const series = seriesCount(points);
  switch (scene) {
    case 'amanda': {
      if (!high || !low || yValue(low)! <= 0) return null;
      const value = formatHoverValue(yValue(high)!);
      const ratio = formatHoverValue(yValue(high)! / yValue(low)!);
      const name = seriesName(low.key, low.datum);
      return {
        anchor: high,
        lines: zh
          ? ['阿曼达的账单', `每百万 token $${value}，是最低价（${name}）的 ${ratio} 倍。`]
          : ['Amanda’s tab', `$${value}/M tok, ${ratio}× the cheapest (${name}).`],
      };
    }
    case 'simeon': {
      if (!date) return null;
      return {
        anchor: left,
        lines: zh
          ? ['顶级豪华车行', `二手库存，${date}。车场现有 ${count} 次运行，${series} 个系列。`]
          : [
              'Premium Deluxe Motorsport',
              `Pre-owned, ${date}. ${count} runs, ${series} series on the lot.`,
            ],
      };
    }
    case 'friedlander': {
      if (!high || !low || yValue(low)! <= 0) return null;
      const ratio = formatHoverValue(yValue(high)! / yValue(low)!);
      const names = `${seriesName(high.key, high.datum)} ${zh ? '对比' : 'vs'} ${seriesName(low.key, low.datum)}`;
      return {
        anchor: { x: left.x, y: high.y },
        lines: zh
          ? ['弗里德兰德医生：换个角度', `最高 ÷ 最低 = ${ratio} 倍（${names}）。`]
          : ['Dr. Friedlander: Let’s get some perspective', `Top ÷ bottom = ${ratio}× (${names}).`],
      };
    }
    case 'norton': {
      const keys = new Set(points.map(pointKey));
      const removed = earlier.filter((p) => !keys.has(pointKey(p)));
      if (removed.length === 0) return null;
      return {
        anchor: removed[0],
        lines: zh
          ? [
              '戴夫·诺顿：FIB 档案清理',
              `${earlier.length} 次运行中删去 ${removed.length} 次，剩余 ${count} 次在案。`,
            ]
          : [
              'Dave Norton: FIB file cleaned',
              `${removed.length} of ${earlier.length} runs redacted, ${count} stay on record.`,
            ],
      };
    }
    case 'wade': {
      // Each stock gradient pill sits 14 SVG units above its segment's middle measured point.
      // Match only painted pills, using hardware, precision and the pill's position.
      const labels = [...svg.querySelectorAll<SVGGElement>('.parallelism-label')];
      const labeled = labels.flatMap((label) => {
        const box = label.getBoundingClientRect();
        if (!box.width || Number(getComputedStyle(label).opacity) < 0.9) return [];
        const matrix = label.getScreenCTM();
        if (!matrix) return [];
        const { x, y } = new DOMPoint(0, 14).matrixTransform(matrix);
        const nearest = points
          .filter(
            (p) => p.key === label.dataset.hwKey && datum(p).precision === label.dataset.precision,
          )
          .reduce<FrontierPoint | undefined>(
            (best, p) =>
              !best || Math.hypot(p.x - x, p.y - y) < Math.hypot(best.x - x, best.y - y) ? p : best,
            undefined,
          );
        return nearest && Math.hypot(nearest.x - x, nearest.y - y) < 4 ? [nearest] : [];
      });
      const point = labeled
        .filter((p) => number(datum(p).conc) && number(yValue(p)))
        .toSorted((a, b) => datum(b).conc! - datum(a).conc!)[0];
      if (!point) return null;
      const unit = axisLabelUnit(axisTitles(svg).y);
      const value = `${formatHoverValue(yValue(point)!)} ${unit}`;
      return {
        anchor: point,
        lines: zh
          ? [
              '韦德找到了',
              `${seriesName(point.key, point.datum)}，并发 ${datum(point).conc}，${value}。`,
            ]
          : [
              'Wade found it',
              `conc ${datum(point).conc} on ${seriesName(point.key, point.datum)}, ${value}.`,
            ],
      };
    }
    case 'tracey': {
      return {
        anchor: points.toSorted((a, b) => b.x - a.x)[0],
        lines: zh
          ? ['崔西：名声或耻辱', `即将发出 ${count} 次运行、${series} 个系列。`]
          : ['Tracey: Fame or Shame', `${count} runs, ${series} series going out.`],
      };
    }
    case 'franklin-bike': {
      const route = chartFrontier(svg)?.points;
      const first = route?.[0];
      const last = route?.at(-1);
      if (!route || !first || !last || !number(datum(first).x) || !number(datum(last).x))
        return null;
      const axis = axisTitles(svg).x;
      const metric = /^(?<name>.*?)\s*[(（](?<unit>[^()（）]+)[)）]\s*$/u.exec(axis)?.groups;
      const name = metric?.name ?? '';
      const hint = name ? `${zh ? name : name.toLocaleLowerCase('en')} ` : '';
      const span = `${hint}${formatHoverValue(datum(first).x!)} → ${formatHoverValue(datum(last).x!)} ${metric?.unit ?? axisLabelUnit(axis)}`;
      return {
        anchor: last,
        route,
        lines: zh
          ? ['富兰克林的追逐路线', `${route.length} 站，${span}。`]
          : ['Franklin’s chase route', `${route.length} stops, ${span}.`],
      };
    }
  }
}
