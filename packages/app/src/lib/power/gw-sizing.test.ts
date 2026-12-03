import { describe, expect, it } from 'bun:test';

import type { InferenceData } from '@/components/inference/types';

import {
  buildSizingRows,
  defaultSizingRow,
  formatGain,
  formatGpuCount,
  gpusPerGw,
  parseSizingAt,
  parseSizingHeadroom,
  resolveSizingAt,
  sizingOmittedLabels,
  sizedGpusPerGw,
  sizingCurve,
} from './gw-sizing';

const metric = (y: number) => ({ y, roof: false });

/** A frontier sweep on one chip: faster per-user serving draws less per GPU. */
function sweep(hwKey: string, p90s: [number, number, number], xs = [50, 150, 300]) {
  return xs.map(
    (x, i) =>
      ({
        hwKey,
        precision: 'fp4',
        model: 'dsv4',
        conc: 64 >> i,
        x,
        y: p90s[i] - 50,
        date: '2026-11-01',
        tpPerGpu: metric(3000 / (i + 1)),
        measuredAvgPower: metric(p90s[i] - 50),
        measuredP90Power: metric(p90s[i]),
      }) as InferenceData,
  );
}

describe('gw sizing math', () => {
  it('matches the GB300 NVL72 figures at a P90 of 70% of its 1,400 W rating', () => {
    const p90 = 0.7 * 1400;
    expect(formatGpuCount(gpusPerGw(1400))).toBe('714K');
    expect(formatGpuCount(sizedGpusPerGw(p90, 0))).toBe('1,020K');
    expect(formatGpuCount(sizedGpusPerGw(p90, 10))).toBe('928K');
    expect(formatGain((sizedGpusPerGw(p90, 10) / gpusPerGw(1400) - 1) * 100)).toBe('+30%');
    expect(formatGain((sizedGpusPerGw(p90, 50) / gpusPerGw(1400) - 1) * 100)).toBe('\u22125%');
    expect((1400 / p90 - 1) * 100).toBeCloseTo(42.86, 2);
  });

  it('formats signs and counts', () => {
    expect(formatGain(0.4)).toBe('0%');
    expect(formatGain(35.6)).toBe('+36%');
    expect(formatGpuCount(1_090_909)).toBe('1,091K');
  });

  it('traces the curve from no headroom down past the rating', () => {
    const curve = sizingCurve(980, 60, 6);
    expect(curve).toHaveLength(7);
    expect(curve[0]).toEqual({ headroomPercent: 0, gpusPerGw: 1e9 / 980 });
    expect(curve.at(-1)?.headroomPercent).toBe(60);
    const values = curve.map((point) => point.gpusPerGw);
    expect(values).toEqual([...values].toSorted((a, b) => b - a));
  });

  it('parses the share-link params with defaults and limits', () => {
    expect(parseSizingAt(undefined)).toBe(150);
    expect(parseSizingAt('-3')).toBe(150);
    expect(parseSizingAt('80')).toBe(80);
    expect(parseSizingHeadroom('')).toBe(10);
    expect(parseSizingHeadroom('99')).toBe(60);
    expect(parseSizingHeadroom('-1')).toBe(0);
    expect(parseSizingHeadroom('24.6')).toBe(25);
  });
});

describe('buildSizingRows', () => {
  it('reads P90 at the chosen interactivity, orders by gain and drops lines off the range', () => {
    const points = [
      ...sweep('b200_vllm', [950, 830, 700]),
      ...sweep('mi355x_vllm', [1100, 940, 800]),
      // Measured only past 150 tok/s/user.
      ...sweep('h100_vllm', [650, 600, 550], [200, 250, 400]),
    ];
    const rows = buildSizingRows(points, { interactivity: 150, headroomPercent: 10 });
    expect(rows.map((row) => row.hwKey)).toEqual(['mi355x_vllm', 'b200_vllm']);
    const [mi355x, b200] = rows;
    expect(mi355x.tdpWatts).toBe(1400);
    expect(mi355x.p90Watts).toBeCloseTo(940, 6);
    expect(mi355x.p90PercentTdp).toBeCloseTo((940 / 1400) * 100, 6);
    expect(mi355x.gpusPerGw).toBeCloseTo(1e9 / (940 * 1.1), 3);
    expect(mi355x.gainPercent).toBeCloseTo((1400 / (940 * 1.1) - 1) * 100, 6);
    expect(mi355x.breakEvenHeadroomPercent).toBeCloseTo((1400 / 940 - 1) * 100, 6);
    expect(b200.gainPercent).toBeLessThan(mi355x.gainPercent);
  });

  it('picks the share-link row, then GB300 NVL72, then the largest gain', () => {
    const rows = [
      { key: 'mi355x|fp4', hwKey: 'mi355x_vllm' },
      { key: 'gb300|fp4', hwKey: 'gb300_dynamo-trt' },
      { key: 'gb300|fp4|run0', hwKey: 'gb300_dynamo-trt', runIndex: 0 },
    ];
    expect(defaultSizingRow(rows, 'gb300|fp4|run0')?.key).toBe('gb300|fp4|run0');
    expect(defaultSizingRow(rows, 'gone')?.key).toBe('gb300|fp4');
    expect(defaultSizingRow(rows.slice(0, 1), undefined)?.key).toBe('mi355x|fp4');
    expect(defaultSizingRow([], undefined)).toBeUndefined();
  });

  it('names the lines left out because they were not measured at the Read at', () => {
    const points = [
      ...sweep('b200_vllm', [950, 830, 700]),
      ...sweep('h100_vllm', [650, 600, 550], [200, 250, 400]),
    ];
    expect(sizingOmittedLabels(points, 150)).toEqual([expect.stringContaining('H100')]);
    expect(sizingOmittedLabels(points, 250)).toEqual([]);
  });
});

const covers = (x: number) => x >= 40 && x <= 120;

describe('resolveSizingAt', () => {
  it('keeps a covered pick', () => {
    expect(resolveSizingAt(80, covers)).toEqual({ interactivity: 80, fellBack: false });
  });
  it('falls back to the nearest covered preset on a log scale', () => {
    expect(resolveSizingAt(150, covers)).toEqual({ interactivity: 100, fellBack: true });
    expect(resolveSizingAt(20, covers)).toEqual({ interactivity: 50, fellBack: true });
  });
  it('keeps the pick when no preset is covered', () => {
    expect(resolveSizingAt(150, () => false)).toEqual({ interactivity: 150, fellBack: false });
  });
});
