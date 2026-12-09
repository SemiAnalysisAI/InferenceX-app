import { describe, expect, it } from 'bun:test';

import type { SizingRow } from '@/lib/power/gw-sizing';

import {
  SIZING_STRINGS,
  sizingBarAxis,
  sizingCurveMarks,
  sizingCurveSpan,
  sizingHeadline,
  sizingThroughputHeadline,
} from './PowerXGwSizing';

const row = (key: string, gainPercent: number, runIndex?: number) =>
  ({ key, gainPercent, ...(runIndex === undefined ? {} : { runIndex }) }) as SizingRow;
const tput = (key: string, tpPerMw: number | null, runIndex?: number) =>
  ({ ...row(key, 0, runIndex), tpPerMw }) as SizingRow;

describe('PowerXGwSizing helpers', () => {
  it('keeps the bar axis at 0 to +50% and widens it for larger gains or losses', () => {
    expect(sizingBarAxis([row('a', 36), row('b', 9)])).toEqual({
      min: 0,
      max: 50,
      ticks: [0, 10, 20, 30, 40, 50],
    });
    expect(sizingBarAxis([row('a', 32), row('b', -5)])).toMatchObject({ min: -10, max: 50 });
    expect(sizingBarAxis([row('a', 120)]).ticks).toEqual([0, 20, 40, 60, 80, 100, 120]);
    // A wide span steps by 20 and still labels the negative end.
    expect(sizingBarAxis([row('a', 90), row('b', -5)])).toEqual({
      min: -20,
      max: 100,
      ticks: [-20, 0, 20, 40, 60, 80, 100],
    });
  });

  it('runs the curve to 60% headroom, or past a later break-even point', () => {
    expect(sizingCurveSpan(43)).toBe(60);
    expect(sizingCurveSpan(85)).toBe(100);
    expect(sizingCurveSpan(900)).toBe(200);
  });

  it('marks 0 / 10 / 25 / 50 and the chosen headroom without stacking labels', () => {
    expect(sizingCurveMarks(10, 60)).toEqual([0, 10, 25, 50]);
    expect(sizingCurveMarks(35, 60)).toEqual([0, 10, 25, 35, 50]);
    expect(sizingCurveMarks(23, 60)).toEqual([0, 10, 23, 50]);
  });

  it('states the gain range, or the best gain and the lines that gain nothing', () => {
    const t = SIZING_STRINGS.en;
    expect(sizingHeadline([row('a', 36), row('b', 9), row('c', 80, 0)], 10, t)).toBe(
      'Sizing to measured power fits 9% to 36% more GPUs into a gigawatt, until headroom eats the gain',
    );
    expect(sizingHeadline([row('a', 12)], 10, t)).toContain('fits 12% more GPUs');
    expect(sizingHeadline([row('a', 40), row('b', 0.3), row('c', -3)], 10, t)).toBe(
      'Sizing to measured power fits up to 40% more GPUs into a gigawatt; at 10% headroom, 2 of 3 GPU lines gain nothing',
    );
    expect(sizingHeadline([row('a', -2)], 50, t)).toBe(
      'At 50% headroom, no GPU line fits more GPUs into a gigawatt than sizing at the rating',
    );
  });

  it('states the tokens-per-MW range over the official lines', () => {
    const t = SIZING_STRINGS.en;
    expect(
      sizingThroughputHeadline(
        [tput('a', 2_390_000), tput('b', 10_840_000), tput('c', 50e6, 0), tput('d', null)],
        150,
        t,
      ),
    ).toBe(
      'Sized to measured power, a megawatt of GPU power serves 2.39M to 10.8M tok/s at 150 tok/s/user',
    );
    expect(sizingThroughputHeadline([tput('a', null)], 150, t)).toBeNull();
  });

  it('says where a line left out of the panel was measured', () => {
    const line = { label: 'H100 (vLLM) FP8', interactivityMin: 200.4, interactivityMax: 399.6 };
    const t = SIZING_STRINGS.en;
    expect(t.omittedLine(line, 150)).toBe('H100 (vLLM) FP8 (measured from 200 tok/s/user)');
    expect(t.omittedLine(line, 450)).toBe('H100 (vLLM) FP8 (measured up to 400 tok/s/user)');
    expect(t.omittedLine(line, 300)).toBe('H100 (vLLM) FP8');
    expect(SIZING_STRINGS.zh.omittedLine(line, 150)).toBe(
      'H100 (vLLM) FP8（实测自 200 tok/s/user 起）',
    );
  });
});
