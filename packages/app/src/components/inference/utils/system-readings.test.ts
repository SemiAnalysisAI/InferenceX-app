import { describe, expect, it } from 'bun:test';
import { curveMonotoneX, path } from 'd3';

import {
  rankSystems,
  readCurveAt,
  relativeChange,
  supportsSystemRanking,
  systemGpu,
} from './system-readings';

const reading = (hwKey: string, value: number | null, source = 'official') => ({
  source,
  hwKey,
  value,
  precision: 'fp4',
  date: '2026-03-01',
});

describe('system readings at one interactivity', () => {
  it('selects the winning curve for each exact GPU separately in every source', () => {
    const winner = { ...reading('b300_vllm', 12), detail: 'measured endpoints' };
    const variant = reading('b300-nvl_sglang', 15);
    const overlay = reading('b300_sglang', 19, 'run/1');
    const other = reading('b200_vllm', 9, 'run/1');
    const earlier = reading('b300_sglang', 8, '2026-02-01');
    const readings = Object.freeze([
      reading('b300_sglang', 10),
      other,
      earlier,
      variant,
      winner,
      overlay,
      reading('h200_vllm', null),
      reading('h100_vllm', Number.NaN),
      reading('mi355x_vllm', Infinity),
    ]);
    expect(systemGpu('b300-nvl_sglang_mtp')).toBe('b300-nvl');
    const systems = rankSystems(readings);
    expect(systems).toEqual([variant, winner, overlay, other, earlier]);
    expect(systems[1]).toBe(winner);
  });

  it('breaks equal values by hardware key, precision and date regardless of input order', () => {
    const first = reading('b200_sglang', 20);
    const second = reading('b300_vllm', 20);
    const tied = [
      second,
      { ...first, date: '2026-03-02' },
      { ...first, precision: 'fp8' },
      reading('b200_vllm', 20),
      first,
    ];
    expect(rankSystems(tied)).toEqual([first, second]);
    expect(rankSystems(tied.toReversed())).toEqual([first, second]);
  });

  it('compares interpolated values, preserves missing ranges and rejects invalid baselines', () => {
    const curve = [
      { x: 300, y: 60 },
      { x: 400, y: 20 },
    ];
    expect(readCurveAt(curve, 350)).toBe(40);
    expect(relativeChange(readCurveAt(curve, 350), 32)).toBeCloseTo(0.25);
    expect(relativeChange(32, 40)).toBeCloseTo(-0.2);
    expect(relativeChange(readCurveAt(curve, 401), 32)).toBeNull();
    for (const baseline of [null, 0, -1, NaN, Infinity])
      expect(relativeChange(1, baseline)).toBeNull();
    expect(relativeChange(Infinity, 1)).toBeNull();
    expect(rankSystems([reading('b200_vllm', null)])).toEqual([]);
  });

  for (const scale of ['linear', 'log'] as const) {
    it(`matches the drawn D3 curve between unevenly spaced runs on a ${scale} axis`, () => {
      const points = [
        { x: 125, y: 510 },
        { x: 215, y: 285 },
        { x: 260, y: 270 },
        { x: 540, y: 83 },
      ];
      const project = scale === 'log' ? Math.log : (x: number) => x;
      const invert = scale === 'log' ? Math.exp : (x: number) => x;
      const trace = path();
      let segments = 0;
      // Sample the midpoint of each cubic D3 draws, independently of the
      // interpolator used for the readout. The Bezier weights are 1:3:3:1.
      trace.bezierCurveTo = (x1, y1, x2, y2, x3, y3) => {
        const start = points[segments++];
        const x = invert((project(start.x) + 3 * x1 + 3 * x2 + x3) / 8);
        const y = (start.y + 3 * y1 + 3 * y2 + y3) / 8;
        expect(readCurveAt(points, x, scale)).toBeCloseTo(y, 9);
      };
      const curve = curveMonotoneX(trace);
      curve.lineStart();
      for (const { x, y } of points) curve.point(project(x), y);
      curve.lineEnd();
      expect(segments).toBe(points.length - 1);
    });
  }

  it('only ranks supported higher-is-better metrics', () => {
    for (const key of ['y_tokensPerDollarH', 'y_tokensPerDollarR', 'y_tpPerGpu'])
      expect(supportsSystemRanking(key)).toBe(true);
    expect(supportsSystemRanking('y_costh')).toBe(false);
    expect(supportsSystemRanking('y_measuredAvgPower')).toBe(false);
  });
});
