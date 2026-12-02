import { describe, expect, it } from 'bun:test';
import { quickAnswers } from './quick-answers';
import type { ResultsChartPoint, ResultsChartSeries } from './results-chart';

/** One plotted configuration: median seconds, dollars and joules per clip; null where it has none. */
const config = (
  key: string,
  seconds: number | null,
  dollars: number | null,
  joules: number | null,
) =>
  ({
    key,
    cell: {
      point: { p50: seconds },
      cost: { participating: dollars === null ? null : { perVideo: dollars } },
      joulesPerClip: joules,
    },
  }) as unknown as ResultsChartPoint;

const line = (points: ResultsChartPoint[], change: Partial<ResultsChartSeries> = {}) =>
  ({ precision: 'bf16', lossy: false, overlay: false, points, ...change }) as ResultsChartSeries;

const summary = (series: ResultsChartSeries[]) =>
  quickAnswers(series).map(({ kinds, point }) => `${kinds.join('+')}: ${point.key}`);

describe('quickAnswers', () => {
  it('names the fastest, the cheapest and the lowest-energy configuration with their values', () => {
    const answers = quickAnswers([
      line([config('b200-8', 20, 0.08, 36_000), config('b200-1', 130, 0.06, 43_200)]),
      line([config('h100-4', 60, 0.07, 28_800)]),
    ]);
    expect(
      answers.map(({ kinds, point, seconds, perVideo, wattHours }) => ({
        kinds,
        key: point.key,
        seconds,
        perVideo,
        wattHours,
      })),
    ).toEqual([
      { kinds: ['fastest'], key: 'b200-8', seconds: 20, perVideo: 0.08, wattHours: 10 },
      { kinds: ['cheapest'], key: 'b200-1', seconds: 130, perVideo: 0.06, wattHours: 12 },
      { kinds: ['energy'], key: 'h100-4', seconds: 60, perVideo: 0.07, wattHours: 8 },
    ]);
  });

  it('lists a configuration that wins twice or three times once', () => {
    const fast = config('fast', 20, 0.08, 36_000);
    expect(summary([line([fast, config('lean', 130, 0.06, 28_800)])])).toEqual([
      'fastest: fast',
      'cheapest+energy: lean',
    ]);
    expect(summary([line([fast, config('worse', 130, 0.09, 43_200)])])).toEqual([
      'fastest+cheapest+energy: fast',
    ]);
  });

  it('leaves out an answer no configuration has a value for', () => {
    // No rate for the tier, and power that failed validation.
    expect(summary([line([config('a', 20, null, null), config('b', 130, null, null)])])).toEqual([
      'fastest: a',
    ]);
    // One configuration without a cost still answers the other questions.
    expect(
      summary([line([config('a', 20, null, 36_000), config('b', 130, 0.06, 43_200)])]),
    ).toEqual(['fastest+energy: a', 'cheapest: b']);
    expect(summary([line([config('unplaced', null, 0.01, 3600)])])).toEqual([]);
    expect(summary([])).toEqual([]);
  });

  it('keeps the configuration the chart lists first on a tie', () => {
    expect(
      summary([
        line([config('first', 20, 0.06, 36_000)]),
        line([config('second', 20, 0.06, 36_000)]),
      ]),
    ).toEqual(['fastest+cheapest+energy: first']);
  });

  it('ranks only official lossless lines of one precision', () => {
    const official = line([config('official', 60, 0.07, 36_000)]);
    const quicker = [config('quicker', 10, 0.01, 3600)];
    expect(
      summary([
        official,
        line(quicker, { lossy: true }),
        line(quicker, { overlay: true }),
        line(quicker, { twin: true }),
        line(quicker, { precision: 'fp8' }),
      ]),
    ).toEqual(['fastest+cheapest+energy: official']);
    // FP8 answers when it is the only precision plotted.
    expect(summary([line(quicker, { precision: 'fp8' })])).toEqual([
      'fastest+cheapest+energy: quicker',
    ]);
  });
});
