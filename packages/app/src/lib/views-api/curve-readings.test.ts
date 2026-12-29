import { curveMonotoneX, line, scaleLinear, scaleLog } from 'd3';
import { describe, expect, it } from 'bun:test';

import {
  computeIsoXRulerGeometry,
  intersectPathAtX,
  type PerfRulerPathLike,
} from '@/lib/d3-chart/layers/perf-ruler';

import { buildCurveReadings, readCurveAt, readingScale, type CurveScope } from './curve-readings';
import type { InferenceCurve } from './series';

const A = [
  { x: 12, y: 5200 },
  { x: 31, y: 3900 },
  { x: 58, y: 2100 },
  { x: 140, y: 700 },
];
const B = [
  { x: 20, y: 2600 },
  { x: 45, y: 1500 },
  { x: 90, y: 450 },
];

const curve = (hwKey: string, points: InferenceCurve['points'], date = '2026-03-01') => ({
  hwKey,
  precision: 'fp8',
  powerRole: null,
  label: hwKey,
  date,
  points,
});

/** The SVG path the chart draws, sampled: jsdom has no path geometry. */
function drawnPath(
  points: InferenceCurve['points'],
  x: (value: number) => number,
  y: (value: number) => number,
): PerfRulerPathLike {
  const path = line<{ x: number; y: number }>()
    .x((point) => x(point.x))
    .y((point) => y(point.y))
    .curve(curveMonotoneX)([...points])!;
  const numbers = path.match(/-?\d+(?:\.\d+)?(?:e-?\d+)?/gu)!.map(Number);
  const samples: { x: number; y: number }[] = [];
  let [x0, y0] = numbers;
  // d3 draws two points as `M x,y L x,y`, not as a Bézier segment.
  if (path.includes('L')) {
    const [x1, y1] = numbers.slice(2);
    samples.push({ x: x0, y: y0 }, { x: x1, y: y1 });
    numbers.length = 2;
  }
  for (let index = 2; index < numbers.length; index += 6) {
    const [x1, y1, x2, y2, x3, y3] = numbers.slice(index, index + 6);
    for (let step = 0; step <= 4000; step++) {
      const t = step / 4000;
      const at = (a: number, b: number, c: number, d: number) =>
        (1 - t) ** 3 * a + 3 * (1 - t) ** 2 * t * b + 3 * (1 - t) * t ** 2 * c + t ** 3 * d;
      samples.push({ x: at(x0, x1, x2, x3), y: at(y0, y1, y2, y3) });
    }
    [x0, y0] = [x3, y3];
  }
  return {
    getTotalLength: () => samples.length - 1,
    getPointAtLength: (length) => {
      const low = Math.min(samples.length - 1, Math.max(0, Math.floor(length)));
      const high = Math.min(samples.length - 1, low + 1);
      const f = length - low;
      return {
        x: samples[low].x + (samples[high].x - samples[low].x) * f,
        y: samples[low].y + (samples[high].y - samples[low].y) * f,
      };
    },
  };
}

const drawnAt = (xs: number[]) => [{ series: [{ points: xs.map((x) => ({ x })) }] }] as never;

describe('curve readings', () => {
  for (const scale of ['linear', 'log'] as const) {
    it(`matches the drawn ruler on a ${scale} x axis`, () => {
      const x = (scale === 'log' ? scaleLog() : scaleLinear()).domain([10, 150]).range([0, 900]);
      const y = scaleLinear().domain([0, 6000]).range([500, 0]);
      const scopes: CurveScope[] = [{ source: 'official', curves: [curve('a', A), curve('b', B)] }];
      const at = [21, 37.5, 60, 88];
      const { readings } = buildCurveReadings(scopes, at, 'a', scale);
      for (const target of at) {
        const [a, b] = [A, B].map((points) => {
          const hit = intersectPathAtX(drawnPath(points, x, y), x(target), {
            tolerance: 1e-9,
            maxIterations: 200,
          })!;
          return { py: hit.y, rawY: y.invert(hit.y) };
        });
        const [readA, readB] = readings.filter((reading) => reading.at === target);
        expect(readA.value! / a.rawY).toBeCloseTo(1, 4);
        expect(readB.value! / b.rawY).toBeCloseTo(1, 4);
        expect(readA.ratioToBaseline).toBe(1);
        const ruler = computeIsoXRulerGeometry(x(target), a, b)!;
        expect(1 / readB.ratioToBaseline!).toBeCloseTo(ruler.ratio, 3);
      }
    });
  }

  // Two points are the segment d3 draws; the end segments of three use d3's one-sided slopes.
  const SHORT_CURVES: [string, InferenceCurve['points']][] = [
    ['two falling points', A.slice(0, 2)],
    ['two rising points', [A[2], { x: 140, y: 5000 }]],
    ['three falling points', B],
    ['three points with a peak', [B[0], { x: 45, y: 4100 }, B[2]]],
    ['three points with a flat start', [B[0], { x: 45, y: 2600 }, B[2]]],
  ];
  for (const scale of ['linear', 'log'] as const) {
    it.each(SHORT_CURVES)(`matches the drawn path of %s on a ${scale} x axis`, (_name, points) => {
      const x = (scale === 'log' ? scaleLog() : scaleLinear()).domain([10, 150]).range([0, 900]);
      const y = scaleLinear().domain([0, 6000]).range([500, 0]);
      const path = drawnPath(points, x, y);
      for (const [index, start] of points.slice(0, -1).entries()) {
        for (const f of [0.1, 0.5, 0.9]) {
          const target = start.x + (points[index + 1].x - start.x) * f;
          const hit = intersectPathAtX(path, x(target), { tolerance: 1e-9, maxIterations: 200 })!;
          expect(readCurveAt(points, target, scale)! / y.invert(hit.y)).toBeCloseTo(1, 4);
        }
      }
    });
  }

  it('reads two points on the straight segment between them', () => {
    const points = [
      { x: 10, y: 100 },
      { x: 30, y: 20 },
    ];
    expect(readCurveAt(points, 20)).toBeCloseTo(60, 12);
    expect(readCurveAt(points, Math.sqrt(300), 'log')).toBeCloseTo(60, 12);
  });

  it('returns measured points exactly and nothing outside them', () => {
    expect(readCurveAt(A, 31)).toBe(3900);
    expect(readCurveAt(A, 12)).toBe(5200);
    expect(readCurveAt(A, 11.9)).toBeNull();
    expect(readCurveAt(A, 140.1)).toBeNull();
    expect(readCurveAt(A.slice(0, 1), 12)).toBeNull();
  });

  it('leaves ratios null where a curve or the baseline has no value', () => {
    const scopes = [{ source: 'official', curves: [curve('a', A), curve('b', B)] }];
    const { readings, baseline } = buildCurveReadings(scopes, [15, 120], 'b', 'linear');
    expect(baseline).toBe('official|b|fp8|all|2026-03-01');
    expect(readings.map(({ value }) => value === null)).toEqual([false, true, false, true]);
    expect(readings.every(({ ratioToBaseline }) => ratioToBaseline === null)).toBe(true);
    expect(readings[0].xMaxRatioToBaseline).toBeCloseTo(140 / 90, 12);
  });

  it('accepts a short baseline only while it names one official curve', () => {
    const scopes = [
      { source: 'official', curves: [curve('a', A), curve('a', B, '2026-02-01'), curve('b', B)] },
      { source: '2026-01-01', curves: [curve('b', A), curve('c', A)] },
    ];
    expect(buildCurveReadings(scopes, [40], 'b|fp8', 'linear').baseline).toBe(
      'official|b|fp8|all|2026-03-01',
    );
    expect(
      buildCurveReadings(scopes, [40], '2026-01-01|c|fp8|all|2026-03-01', 'linear').baseline,
    ).toBe('2026-01-01|c|fp8|all|2026-03-01');
    for (const value of ['a', 'c', 'nope'])
      expect(() => buildCurveReadings(scopes, [40], value, 'linear')).toThrow('readBaseline');
  });

  it('uses the chart’s automatic x scale', () => {
    expect(readingScale(drawnAt([0.1, 9]), 'y_inputTputPerGpu', 'p90_ttft')).toBe('log');
    expect(readingScale(drawnAt([1, 9]), 'y_inputTputPerGpu', 'p90_ttft')).toBe('linear');
    expect(readingScale(drawnAt([0.1, 9]), 'y_tpPerGpu', 'p90_ttft')).toBe('linear');
  });
});
