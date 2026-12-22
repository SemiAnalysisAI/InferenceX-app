/**
 * What the theme's people make of a pinned run, read from the same datum the stock details
 * panel shows for it:
 * - Tonya's tow slip: the nearest real run on the chart that beats the pinned one on both
 *   axes, with the signed differences on each ("Wasted" when there is one).
 * - Lazlow's board: the run's p99 end-to-end latency over its median.
 * - Maude's docket: the run's power reading, when the panel calls it not validated under the
 *   current method (power tier "legacy"), with its average watts and joules per output token.
 */
import { formatHoverValue } from '@/components/inference/utils/tooltipUtils';

import { axisTitles } from './gta-dock';
import { chartFrontier, runName } from './gta-frontier';
import { nearestBeater, pct } from './gta-goals';

type Datum = Record<string, unknown>;

const num = (value: unknown): number | null =>
  typeof value === 'number' && Number.isFinite(value) ? value : null;

export interface PinRead {
  /** The pinned run, as the dock names it: series · precision · concurrency. */
  run: string;
  /** The nearest run that beats it on both axes, if any. */
  tow: { run: string; dx: string; dy: string; x: string; y: string; datum: unknown } | null;
  lazlow: { p99: string; median: string; ratio: string } | null;
  maude: { watts: string; joules: string } | null;
}

export function readPin(
  svg: SVGSVGElement,
  key: string,
  datum: unknown,
  concWord: string,
): PinRead | null {
  if (!datum || typeof datum !== 'object') return null;
  const d = datum as Datum;
  const run = runName(key, d, concWord);
  const frontier = chartFrontier(svg);
  let tow: PinRead['tow'] = null;
  const self =
    frontier?.all.find((point) => point.datum === datum) ??
    frontier?.all.find(
      (point) =>
        point.key === key &&
        (point.datum as Datum | null)?.x === d.x &&
        (point.datum as Datum | null)?.y === d.y,
    );
  const best = frontier && self ? nearestBeater(self, frontier.all, frontier.goals) : null;
  const other = best?.datum as Datum | undefined;
  const ox = num(other?.x);
  const oy = num(other?.y);
  const px = num(d.x);
  const py = num(d.y);
  if (best && other && ox !== null && oy !== null && px !== null && py !== null) {
    const titles = axisTitles(svg);
    tow = {
      run: runName(best.key, other, concWord),
      dx: pct(px, ox),
      dy: pct(py, oy),
      x: titles.x || 'x',
      y: titles.y || 'y',
      datum: best.datum,
    };
  }
  const p99 = num(d.p99_e2el);
  const median = num(d.median_e2el);
  const lazlow =
    p99 !== null && median !== null && median > 0 && p99 > 0
      ? { p99: p99.toFixed(2), median: median.toFixed(2), ratio: (p99 / median).toFixed(2) }
      : null;
  const watts = num(d.avg_power_w);
  const joules = num(d.joules_per_output_token);
  const maude =
    d.power_tier === 'legacy' && watts !== null && joules !== null
      ? { watts: formatHoverValue(watts), joules: formatHoverValue(joules) }
      : null;
  return { run, tow, lazlow, maude };
}
