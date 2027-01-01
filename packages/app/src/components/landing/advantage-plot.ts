import {
  compareAt,
  comparisonDomain,
  plotWindow,
  readingsAt,
  type Pair,
} from '@/components/inference/benchmark/benchmark-scale';
import type { AcceleratorCurve, AcceleratorReading } from './accelerator-data';

// Keep the nearby dashboard ticks, then reveal more of the shared domain on
// both sides. A single far-away measurement mustn't flatten a close race.
export function advantageWindow(curves: readonly AcceleratorCurve[], pair: Pair, initial: number) {
  const { anchor, maximum } = comparisonDomain(curves, pair, initial);
  const [start, end] = plotWindow(anchor, maximum, true, initial);
  const limits = [pair.subject, pair.baseline].map((gpu) => {
    const series = curves.filter((c) => c.gpu === gpu && c.points.length >= 2);
    return {
      start: Math.ceil(Math.min(...series.map((c) => c.points[0].x))),
      end: Math.floor(Math.max(...series.map((c) => c.points.at(-1)!.x))),
    };
  });
  const low = Math.max(1, Math.min(start, initial, Math.max(...limits.map((l) => l.start))));
  const high = Math.max(end, initial, Math.min(...limits.map((l) => l.end)));
  const span = Math.min(high - low, Math.round((end - start) * 2.2));
  const from = Math.max(low, Math.min(high - span, Math.round((start + end - span) / 2)));
  return { from, to: from + span };
}

interface Sample {
  speed: number;
  change: number;
}

// One sample per selectable speed on a typical window. Bound the number of
// spline evaluations on wider ranges and keep the exact initial reading.
export function advantageSamples(
  curves: readonly AcceleratorCurve[],
  pair: Pair,
  initial: number,
  from: number,
  to: number,
) {
  const count = Math.max(1, Math.min(384, to - from));
  const speeds = new Set([initial]);
  for (let i = 0; i <= count; i++) speeds.add(from + Math.round(((to - from) * i) / count));

  const segments: Sample[][] = [];
  let previous: ReturnType<typeof compareAt<AcceleratorReading>> = null;
  for (const speed of [...speeds].sort((a, b) => a - b)) {
    const row = compareAt(readingsAt(curves, speed), pair);
    if (row) {
      // Don't draw a ramp across a coverage gap or a change of winning configuration.
      if (
        !previous ||
        row.subject.points !== previous.subject.points ||
        row.baseline.points !== previous.baseline.points
      )
        segments.push([]);
      segments.at(-1)!.push({ speed, change: row.change });
    }
    previous = row;
  }
  return segments;
}

interface Point {
  x: number;
  y: number;
}

export const WIDTH = 400;
export const HEIGHT = 251;

function longestRegion(series: Point[][], eligible: (p: Point) => boolean) {
  let start = 0;
  let width = 0;
  for (const segment of series) {
    let left: number | null = null;
    for (const point of segment) {
      if (!eligible(point)) {
        left = null;
        continue;
      }
      left ??= point.x;
      if (point.x - left > width) {
        start = left;
        width = point.x - left;
      }
    }
  }
  return { start, width };
}

const coord = (x: number, y: number) => `${x.toFixed(2)},${y.toFixed(2)}`;

// Bend only the interior mesh. Its top edge always follows the sampled data,
// and the filled area clips the texture at zero crossings and missing readings.
function paths(series: Point[][], zero: number) {
  let edge = '';
  let area = '';
  let mesh = '';
  for (const segment of series) {
    const first = segment[0];
    const last = segment.at(-1)!;
    const outline = `M${segment.map((p) => coord(p.x, p.y)).join('L')}`;
    edge += outline;
    area += `${outline}V${zero}H${first.x.toFixed(2)}Z`;
    const stride = Math.max(1, Math.round((segment.length * 4.5) / (last.x - first.x || WIDTH)));
    const knots = segment
      .filter((p, i) => i % stride === 0 || p === last)
      .map(({ x, y }) => ({ x, y, bow: Math.sin((x / WIDTH) * 2 * Math.PI) * 17 }));
    for (const { x, y, bow } of knots) {
      mesh += `M${coord(x, y)}Q${coord(x + bow, (y + zero) / 2)} ${coord(x + bow * 0.65, zero)}`;
    }
    for (let j = 1; j < 16; j++) {
      const t = j / 16;
      const row = knots.map(({ x, y, bow }) =>
        coord(x + bow * t * (2 - 1.35 * t), y + (zero - y) * t),
      );
      mesh += `M${row.join('L')}`;
    }
  }
  return { edge, area, mesh };
}

export function advantageGeometry(
  curves: readonly AcceleratorCurve[],
  pair: Pair,
  initial: number,
  { from, to } = advantageWindow(curves, pair, initial),
) {
  const samples = advantageSamples(curves, pair, initial, from, to);
  const changes = samples.flat().map((p) => p.change);
  const up = Math.max(0, ...changes);
  const down = -Math.min(0, ...changes);
  const zero = up && !down ? 198 : down && !up ? 28 : 136;
  const scale = Math.max(up / (zero - 20), down / (211 - zero)) || 1;
  const x = (value: number) => ((value - from) / Math.max(to - from, 1)) * WIDTH;
  const y = (change: number) => zero - change / scale;
  const series = samples.map((row) => row.map((p) => ({ x: x(p.speed), y: y(p.change) })));
  const crossing = series.flatMap((row) =>
    row.filter((p, i) => i > 0 && p.y > zero !== row[i - 1].y > zero),
  )[0];

  return {
    from,
    to,
    x,
    y,
    zero,
    crossing,
    ...paths(series, zero),
    positive: longestRegion(series, (p) => p.y < zero - 33),
    negative: longestRegion(series, (p) => p.y > zero + 33),
    singles: series.filter((row) => row.length === 1).map((row) => row[0]),
  };
}
