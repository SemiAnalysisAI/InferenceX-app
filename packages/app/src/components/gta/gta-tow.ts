/**
 * What the theme's people make of a pinned run, read from the same datum the stock details
 * panel shows for it:
 * - Tonya's tow slip: the nearest real run on the chart that beats the pinned one on both
 *   axes, with the signed differences on each ("Wasted" when there is one).
 * - Lazlow's board: the run's p99 end-to-end latency over its median.
 * - Maude's docket: the run's power reading, when the panel calls it not validated under the
 *   current method (power tier "legacy"), with its average watts and joules per output token.
 */
import { axisTitles, fmt, pct } from './gta-dock';
import { chartFrontier, seriesName } from './gta-frontier';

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

/** The run's name as the dock writes it. */
export function runName(key: string, datum: Datum, concWord: string): string {
  const precision = String(datum.precision ?? '').toUpperCase();
  const conc = concWord.replaceAll('{n}', String(datum.conc ?? '–'));
  return [seriesName(key), precision, conc].filter(Boolean).join(' · ');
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
  if (frontier) {
    const all = frontier.all;
    const self =
      frontier.all.find((point) => point.datum === datum) ??
      frontier.all.find(
        (point) =>
          point.key === key &&
          (point.datum as Datum | null)?.x === d.x &&
          (point.datum as Datum | null)?.y === d.y,
      );
    if (self) {
      const u = (p: { x: number }) => frontier.sx * p.x;
      const v = (p: { y: number }) => -frontier.sy * p.y;
      // Which way each axis's values run on screen (a y axis runs up), read from the points, so
      // "beats" is decided on the values the slip prints as well as on where the points sit.
      const lean = (screen: (p: (typeof all)[number]) => number, value: 'x' | 'y') => {
        let sum = 0;
        for (const p of all) {
          const a = num((p.datum as Datum | null)?.[value]);
          const b = num(d[value]);
          if (a !== null && b !== null)
            sum += Math.sign(screen(p) - screen(self)) * Math.sign(a - b);
        }
        return sum >= 0 ? 1 : -1;
      };
      const ux = lean(u, 'x');
      const vy = lean(v, 'y');
      const gain = (p: (typeof all)[number], value: 'x' | 'y') => {
        const a = num((p.datum as Datum | null)?.[value]);
        const b = num(d[value]);
        return a === null || b === null ? 0 : (value === 'x' ? ux : vy) * (a - b);
      };
      const span = Math.max(1, ...frontier.all.map((p) => Math.abs(p.x - self.x)));
      const tall = Math.max(1, ...frontier.all.map((p) => Math.abs(p.y - self.y)));
      let best: { point: (typeof frontier.all)[number]; far: number } | null = null;
      for (const point of frontier.all) {
        if (point === self) continue;
        const du = u(point) - u(self);
        const dv = v(point) - v(self);
        // Beats it on both axes: at least as good on each, clearly better on one.
        if (du < -0.5 || dv < -0.5 || (du <= 0.5 && dv <= 0.5)) continue;
        // And on the values: no worse on either axis, so the slip never prints a loss.
        const gx = gain(point, 'x');
        const gy = gain(point, 'y');
        if (gx < 0 || gy < 0 || (gx === 0 && gy === 0)) continue;
        const far = Math.hypot(du / span, dv / tall);
        if (!best || far < best.far) best = { point, far };
      }
      const other = best?.point.datum as Datum | undefined;
      const ox = num(other?.x);
      const oy = num(other?.y);
      const px = num(d.x);
      const py = num(d.y);
      if (best && other && ox !== null && oy !== null && px !== null && py !== null) {
        const titles = axisTitles(svg);
        tow = {
          run: runName(best.point.key, other, concWord),
          dx: pct(px, ox),
          dy: pct(py, oy),
          x: titles.x || 'x',
          y: titles.y || 'y',
          datum: best.point.datum,
        };
      }
    }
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
      ? { watts: fmt(watts), joules: fmt(joules) }
      : null;
  return { run, tow, lazlow, maude };
}
