import { describe, expect, it } from 'bun:test';

import { comparisonDomain, seriesSlots } from './benchmark-scale';
import { bestPerRun } from './overlay-ranking';
import { withoutMapGroupBy } from '@/test/helpers';
import type { InferenceData } from '@/components/inference/types';
import { EMPTY_QUICK_FILTERS } from '@/components/inference/utils/quickFilters';
import { rankSystems } from '@/components/inference/utils/system-readings';
import {
  benchmarkCurves,
  bounds,
  bracket,
  compareAt,
  formatValue,
  hasReading,
  percent,
  plotWindow,
  reversalAtTick,
  pricingFor,
  readingsAt,
  speedRanges,
  startingSpeed,
  systems,
  sourceGroups,
  type Reading,
} from './benchmark-data';

const model = 'DeepSeek-V4.1-Flash';
const date = '2026-12-23';
const pair = { subject: 'b300', baseline: 'b200' };
const run = 'https://github.com/org/repo/actions/runs/101';

it('keeps the colors of the leaders through a change of rank and reuses vacated slots', () => {
  const reference = seriesSlots(['vr200', 'gb300', 'gb200']);
  expect(seriesSlots(['gb300', 'vr200', 'gb200'], reference)).toBe(reference);
  expect(seriesSlots(['b300', 'vr200', 'gb200'], reference)).toEqual(['vr200', 'b300', 'gb200']);
  const remaining = seriesSlots(['gb200'], reference);
  expect(remaining).toEqual([null, null, 'gb200']);
  expect(seriesSlots(['h100', 'gb200'], remaining)).toEqual(['h100', null, 'gb200']);
});

it('preserves both new leaders through a crossing after the original three have left', () => {
  const initial = seriesSlots(['vr200', 'gb300', 'gb200']);
  const displaced = seriesSlots(['b300', 'mi355x', 'tpuv7'], initial);
  expect(displaced).toEqual(['b300', 'mi355x', 'tpuv7']);
  expect(seriesSlots(['b300', 'tpuv7', 'mi355x'], displaced)).toBe(displaced);
});

function point(x: number, y: number, fields: Partial<InferenceData> = {}): InferenceData {
  const metric = { y, roof: false };
  return {
    model,
    hwKey: 'b300_vllm',
    framework: 'vllm',
    precision: 'fp4',
    date,
    conc: 32,
    tp: 8,
    x,
    y,
    tpPerGpu: metric,
    tpPerMw: metric,
    costh: metric,
    costr: metric,
    costhi: metric,
    costri: metric,
    ...fields,
  };
}

function curveFor(runUrl: string, key: string, y: number) {
  const fields = { run_url: runUrl, hwKey: key, framework: key.split('_')[1] };
  return [point(300, y, fields), point(400, y - 100, fields)];
}

function reading(
  gpu: string,
  framework: string,
  value: number,
  fields: Partial<Reading> = {},
): Reading {
  return {
    gpu,
    name: gpu.toUpperCase(),
    hwKey: `${gpu}_${framework}`,
    framework,
    label: framework,
    precision: 'fp4',
    date,
    source: 'official',
    runIndex: null,
    preview: false,
    points: [],
    value,
    ...fields,
  };
}

function curve(gpu: string, a: number, b: number, source = 'official') {
  return reading(gpu, 'sglang', 0, { source, points: [point(a, 160), point(b, 100)] });
}

const overlay = (data: InferenceData[]) => ({
  data,
  tableData: data,
  hardwareConfig: {},
  label: 'Runs',
});

describe('accelerator benchmark curves', () => {
  it('ranks, groups and compares without a browser Map.groupBy implementation', () => {
    withoutMapGroupBy(() => {
      const b200 = { hwKey: 'b200_vllm' };
      const curves = benchmarkCurves(
        {
          officialRows: [
            point(300, 300),
            point(400, 100),
            point(300, 150, b200),
            point(400, 50, b200),
          ],
          overlayRows: [point(300, 400, { run_url: run }), point(400, 200, { run_url: run })],
        },
        model,
        { [run]: 0 },
      );
      const groups = sourceGroups(curves, { [run]: 0, 101: 0 });
      const rows = readingsAt(groups.get('official')!.curves, 350);
      expect(rankSystems(rows).map((r) => r.gpu)).toEqual(['b300', 'b200']);
      expect(compareAt(rows, pair)?.change).toBe(1);
      expect(groups.get(run)?.curves).toHaveLength(1);
    });
  });

  it('keeps an unpriced run separate instead of falling through to official results', () => {
    const official = reading('b300', 'vllm', 100);
    const groups = sourceGroups([official], { [run]: 0, 101: 0 });
    expect([...groups.keys()]).toEqual(['official', run]);
    expect(groups.get(run)).toEqual({ runIndex: 0, curves: [] });
    expect(groups.get('official')?.curves).toEqual([official]);
  });

  it('only offers whole speeds inside a nondegenerate measured interval', () => {
    const thin = reading('b200', 'vllm', 0, { points: [point(10.1, 3), point(10.5, 2)] });
    const singleton = reading('b200', 'vllm', 0, { points: [point(50, 1)] });
    const measured = reading('b300', 'vllm', 0, { points: [point(100.2, 4), point(120.4, 1)] });
    expect(bounds([thin, singleton])).toBeNull();
    expect(bounds([thin, singleton, measured])).toEqual({ min: 101, max: 120 });
    expect(startingSpeed([thin, singleton, measured])).toBe(101);
  });

  it('reads the plotted frontier and keeps the source dates of stitched measurements', () => {
    const left = point(300, 500, { date: '2026-12-18', curve_date: date });
    const right = point(400, 300, { curve_date: date });
    const rows = [right, point(350, 200), left, point(300, 410), point(NaN, 600)];
    const curves = benchmarkCurves({ officialRows: rows, overlayRows: [] }, model, {});
    expect(curves).toHaveLength(1);
    expect(curves[0].date).toBe(date);
    expect(curves[0].points).toEqual([left, right]);
    expect(readingsAt(curves, 350)[0].value).toBe(400);
    expect(bracket(curves[0].points, 350)).toEqual([left, right]);
    expect(bracket(curves[0].points, 400)).toEqual([right]);
    expect(bracket(curves[0].points, 401)).toEqual([right]);
    expect(bracket([], 350)).toEqual([]);
    expect(readingsAt(curves, 299)).toEqual([]);
    expect(readingsAt(curves, 401)).toEqual([]);
  });

  it('lists common whole speeds without bridging gaps or mixing sources', () => {
    const ranges = [
      curve('b300', 10.2, 20.2),
      curve('b300', 26.8, 40.9),
      curve('b200', 15.1, 27.8),
      curve('b200', 32.1, 36.5),
      curve('b200', 36.8, 55.1),
      curve('b200', 20, 45, run),
      curve('h100', 1, 1800),
    ];
    expect(speedRanges(ranges, pair)).toEqual([
      { min: 16, max: 20 },
      { min: 27, max: 27 },
      { min: 33, max: 40 },
    ]);
    expect(speedRanges(ranges.slice(0, 2), null)).toEqual([
      { min: 11, max: 20 },
      { min: 27, max: 40 },
    ]);
    expect(speedRanges([ranges[0], ranges[4], ranges[5]], pair)).toEqual([]);
    expect(speedRanges(ranges, null)).toEqual([{ min: 1, max: 1800 }]);
  });
  it('guards gaps on the slider and in the exact-speed form for the selected pair', () => {
    const b300 = reading('b300', 'vllm', 100, { points: [point(300, 300), point(400, 200)] });
    const b200 = reading('b200', 'vllm', 100, { points: [point(280, 300), point(360, 200)] });
    expect(hasReading([b300, b200], pair, 250)).toBe(false);
    expect(hasReading([b300, b200], pair, 350)).toBe(true);
    expect(hasReading([b300, b200], pair, 380)).toBe(false);
    expect(hasReading([b300, b200], null, 380)).toBe(true);
  });

  it('never joins isolated measurements across precisions or snapshots', () => {
    const officialRows = [
      point(300, 500),
      point(400, 300, { precision: 'fp8' }),
      point(400, 250, { date: '2026-12-20' }),
    ];
    const curves = benchmarkCurves({ officialRows, overlayRows: [] }, model, {});
    expect(curves).toHaveLength(3);
    expect(systems(curves).map(([gpu]) => gpu)).toEqual(['b300']);
    expect(readingsAt(curves, 300)).toEqual([]);
    expect(readingsAt(curves, 350)).toEqual([]);
    expect(bracket(curves[0].points, 300)).toEqual([officialRows[0]]);
  });

  it('keeps the same GPU on official and two unofficial runs separate, including preview status', () => {
    const second = 'https://github.com/org/repo/actions/runs/202';
    const hardware = { hwKey: 'vr200_dynamo-vllm', framework: 'dynamo-vllm' };
    const officialRows = [point(300, 400, hardware), point(400, 200, hardware)];
    const overlayRows = [
      point(300, 600, { ...hardware, run_url: run }),
      point(300, 900, { ...hardware, run_url: second }),
      point(400, 400, { ...hardware, run_url: run }),
      point(400, 700, { ...hardware, run_url: second }),
    ];
    const curves = benchmarkCurves({ officialRows, overlayRows }, model, { '101': 1, [second]: 3 });
    const ranked = rankSystems(readingsAt(curves, 350));
    expect(ranked.map((row) => [row.source, row.runIndex, row.preview, row.value])).toEqual([
      ['official', null, true, 300],
      [run, 1, false, 500],
      [second, 3, false, 800],
    ]);
  });

  it('selects the best configuration independently within each unofficial run', () => {
    const second = 'https://github.com/org/repo/actions/runs/202';
    const a = curveFor(run, 'b300_vllm', 500);
    const b = curveFor(second, 'b300_sglang', 700);
    const shared = curveFor(second, 'b300_vllm', 200);
    const data = [...a, ...b, ...shared];
    const original = { data, tableData: data, hardwareConfig: {}, label: 'Runs' };
    const best = bestPerRun(original, ['fp4'], EMPTY_QUICK_FILTERS)!;
    expect(best.keys).toEqual(new Set(['b300_vllm', 'b300_sglang']));
    expect(best.overlay.data).toEqual([...a, ...b]);
    expect(best.overlay.tableData).toEqual([...a, ...b]);
    expect(original.data).toHaveLength(6);
    const curves = benchmarkCurves({ officialRows: [], overlayRows: best.overlay.data }, model, {
      [run]: 0,
      [second]: 1,
    });
    expect(readingsAt(curves, 350).map((row) => [row.source, row.value])).toEqual([
      [run, 450],
      [second, 650],
    ]);
    expect(bestPerRun({ ...original, data: a }, ['fp4'], EMPTY_QUICK_FILTERS)).toBeNull();
  });

  it('scores only eligible configurations for both one and multiple unofficial runs', () => {
    const second = 'https://github.com/org/repo/actions/runs/202';
    const firstRows = curveFor(run, 'b300_sglang', 400);
    const secondRows = curveFor(second, 'b300_sglang', 600);
    const first = [...curveFor(run, 'b300_vllm', 900), ...firstRows];
    const both = [...first, ...curveFor(second, 'b300_vllm', 800), ...secondRows];
    const filters = { ...EMPTY_QUICK_FILTERS, frameworks: ['sglang'] };
    expect(bestPerRun(overlay(both), ['fp4'], EMPTY_QUICK_FILTERS)?.keys).toEqual(
      new Set(['b300_vllm']),
    );
    expect(bestPerRun(overlay(first), ['fp4'], filters)?.overlay.data).toEqual(firstRows);
    const best = bestPerRun(overlay(both), ['fp4'], filters)!;
    expect(best.keys).toEqual(new Set(['b300_sglang']));
    expect(best.overlay.data).toEqual([...firstRows, ...secondRows]);
    expect(best.overlay.tableData).toEqual(best.overlay.data);
    expect(both).toHaveLength(8);
  });

  it('prefers 350 when covered, otherwise maximizes distinct GPUs, not framework count', () => {
    const early = [point(10, 900), point(60, 700)];
    const slow = [
      ...early,
      ...early.map((p) => ({ ...p, hwKey: 'b300_sglang', framework: 'sglang' })),
      point(90, 800, { hwKey: 'b200_vllm' }),
      point(130, 600, { hwKey: 'b200_vllm' }),
      point(100.2, 500, { hwKey: 'h200_vllm' }),
      point(120, 400, { hwKey: 'h200_vllm' }),
    ];
    const curves = benchmarkCurves({ officialRows: slow, overlayRows: [] }, model, {});
    expect(startingSpeed(curves)).toBe(101);
    expect(bounds(curves)).toEqual({ min: 10, max: 130 });
    const fast = benchmarkCurves(
      { officialRows: [point(310, 500), point(350, 300)], overlayRows: [] },
      model,
      {},
    );
    expect(startingSpeed([...curves, ...fast])).toBe(350);
    expect(startingSpeed([])).toBe(350);
  });
});

describe('mobile comparisons', () => {
  it('uses the best visible result per accelerator even when a shared engine would reverse the winner', () => {
    const a = reading('b300', 'vllm', 150);
    const b = reading('b200', 'sglang', 125);
    const shared = reading('b300', 'sglang', 100);
    const rows = [
      a,
      b,
      shared,
      reading('b200', 'vllm', 120, { precision: 'fp8' }),
      reading('b300', 'sglang', 90, { date: '2026-12-20' }),
      reading('b200', '', 107),
      reading('b300', '', 89),
      reading('h200', 'vllm', 200),
    ];
    const result = compareAt(rows, pair);
    expect(result).toMatchObject({ subject: a, baseline: b });
    expect(result!.change).toBeCloseTo(0.2);
    const reverse = compareAt(rows, { subject: 'b200', baseline: 'b300' });
    expect(reverse).toMatchObject({ subject: b, baseline: a });
    expect(reverse!.change).toBeCloseTo(125 / 150 - 1);
  });
  it('rejects a second configuration of the same accelerator as a comparison', () => {
    const same = { subject: 'b300', baseline: 'b300' };
    const curves = [
      reading('b300', 'sglang', 0, { points: [point(300, 150), point(400, 100)] }),
      reading('b300', 'vllm', 0, { points: [point(300, 200), point(400, 90)] }),
    ];
    expect(compareAt(readingsAt(curves, 350), same)).toBeNull();
    expect(hasReading(curves, same, 350)).toBe(false);
    expect(speedRanges(curves, same)).toEqual([]);
  });

  it('does not infer an advantage from a missing, zero, or cross-run baseline', () => {
    const a = reading('b300', 'vllm', 100);
    const b = reading('b200', 'vllm', 80, { source: run, runIndex: 1 });
    const official = reading('b200', 'vllm', 90);
    for (const rows of [[a], [a, b], [a, official, b], [a, reading('b200', 'vllm', 0)]])
      expect(compareAt(rows, pair)).toBeNull();
    expect(compareAt([{ ...a, source: run, runIndex: 1 }, b], pair)?.change).toBeCloseTo(0.25);
  });

  it('ranks before rounding and retains the sign of tiny differences in the underlying values', () => {
    const a = reading('b300', 'vllm', 100001);
    const b = reading('b200', 'vllm', 100000);
    expect(formatValue(a.value)).toBe(formatValue(b.value));
    expect(rankSystems([b, a])[0]).toBe(a);
    expect(compareAt([a, b], pair)!.change).toBeCloseTo(0.00001, 10);
    expect(percent(-0)).toBe('0.0%');
    expect(percent(-0.125)).toBe('−12.5%');
    expect(percent(0.125)).toBe('+12.5%');
  });

  it('uses host memory basis only for ownership', () => {
    expect(pricingFor('y_tokensPerDollarH', 'provisioned')).toBe('own');
    expect(pricingFor('y_tokensPerDollarH', 'by-use')).toBe('use');
    expect(pricingFor('y_tokensPerDollarR', 'by-use')).toBe('rental');
    expect(pricingFor('y_tpPerGpu', 'by-use')).toBe('chip');
  });
});

describe('the speed window', () => {
  it('keeps the selected speed and nearby round ticks visible even with a long tail', () => {
    expect(plotWindow(350, 1800, false)).toEqual([100, 600]);
    expect(plotWindow(350, 1800, true)).toEqual([275, 425]);
    for (const maximum of [1, 7, 30, 81, 188, 310, 350, 622, 963, 1821]) {
      for (const anchor of [1, Math.ceil(maximum / 2), maximum]) {
        const [lo, hi] = plotWindow(anchor, maximum, true);
        expect(lo).toBeLessThanOrEqual(anchor);
        expect(hi).toBeGreaterThanOrEqual(anchor);
        expect(hi).toBeLessThanOrEqual(maximum);
        expect(hi).toBeGreaterThan(lo);
      }
    }
  });
  it('keeps an identical window on a landing handoff and ignores unrelated and singleton tails', () => {
    const curves = [
      reading('b300', 'sglang', 1, { points: [point(250, 200), point(750, 60)] }),
      reading('b200', 'vllm', 1, { points: [point(120, 200), point(943, 78)] }),
      reading('b200', 'tilert', 1, { points: [point(1300, 40)] }),
      reading('h200', 'vllm', 1, { points: [point(120, 40), point(1800, 4)] }),
    ];
    for (const target of [300, 350, 400]) {
      const { maximum, anchor } = comparisonDomain(curves, pair, target);
      expect(maximum).toBe(943);
      expect(plotWindow(anchor, maximum, true, target)).toEqual([275, 425]);
    }
    expect(comparisonDomain(curves, pair, 700).anchor).toBe(700);
  });

  it('recenters a stale speed window instead of clamping a different value to a tick', () => {
    expect(plotWindow(350, 1800, true, 300)).toEqual([275, 425]);
    for (const speed of [5, 249, 401, 500, 1700]) {
      const [from, to] = plotWindow(350, 1800, true, speed);
      expect(from).toBeLessThanOrEqual(speed);
      expect(to).toBeGreaterThanOrEqual(speed);
    }
  });
  it('shows a crossover across different engines only while both winning accelerator curves stay fixed', () => {
    const a = reading('b300', 'sglang', 0, { points: [point(300, 120), point(400, 40)] });
    const b = reading('b200', 'vllm', 0, { points: [point(300, 100), point(400, 80)] });
    const curves = [a, b];
    expect(compareAt(readingsAt(curves, 350), pair)?.change).toBeCloseTo(80 / 90 - 1);
    const other = reversalAtTick(curves, pair, 350, 350, 400);
    expect(other?.target).toBe(300);
    expect(other?.change).toBeCloseTo(0.2);
    expect(reversalAtTick(curves, pair, 300, 350, 400)?.target).toBe(350);
    const competitor = reading('b300', 'vllm', 0, { points: [point(300, 125), point(330, 100)] });
    expect(reversalAtTick([...curves, competitor], pair, 350, 350, 400)).toBeNull();
    const baselineSwap = reading('b200', 'sglang', 0, {
      points: [point(300, 105), point(330, 95)],
    });
    expect(reversalAtTick([...curves, baselineSwap], pair, 350, 350, 400)).toBeNull();
  });
  it('does not relabel a real difference a tie or display a thousand thousands', () => {
    expect(percent(0.00001)).toBe('+0.001%');
    expect(percent(-0.00001)).toBe('−0.001%');
    expect(formatValue(999999)).toBe('1M');
    expect(formatValue(2061000123)).toBe('2.06B');
    expect(startingSpeed([reading('b300', 'vllm', 100, { points: [point(24, 185)] })])).toBe(350);
  });
});
