import { type ComparisonValues, geomeanAdvantage } from './model';
import { SIZE_BUCKETS, sizeBucket } from './slices';

export const ADVANTAGE_GROUPINGS = ['none', 'precision', 'size'] as const;
export type AdvantageGrouping = (typeof ADVANTAGE_GROUPINGS)[number];

const PRECISIONS = ['fp4', 'fp8', 'bf16', 'other'];

export interface AdvantageBar {
  group: string;
  hw: string;
  /** Geomean advantage over the baseline: above 1 is better, whatever the metric. */
  value: number;
  cases: number;
}

export function groupCases(
  model: ComparisonValues,
  grouping: AdvantageGrouping,
): [string, number[]][] {
  const all = model.view.cases.map((_, i) => i);
  if (grouping === 'none') return [['All', all]];
  const key = (i: number) =>
    grouping === 'precision'
      ? model.view.cases[i].computePrecision
      : sizeBucket(model.view.cases[i].x);
  const order = grouping === 'precision' ? PRECISIONS : SIZE_BUCKETS.map((b) => b.label);
  return order
    .map((g): [string, number[]] => [g, all.filter((i) => key(i) === g)])
    .filter(([, idx]) => idx.length > 0);
}

/** GPUs with bars: grouped bars leave out the baseline, which is 1 in every group. */
export function advantageSeries(
  hardware: string[],
  baseline: string,
  grouping: AdvantageGrouping,
): string[] {
  return grouping === 'none' ? hardware : hardware.filter((hw) => hw !== baseline);
}

export function advantageBars(
  model: ComparisonValues,
  baseline: string,
  grouping: AdvantageGrouping,
): AdvantageBar[] {
  const series = advantageSeries(model.hardware, baseline, grouping);
  return groupCases(model, grouping).flatMap(([group, idx]) =>
    series.flatMap((hw) => {
      const g = geomeanAdvantage(model, hw, baseline, idx);
      return g ? [{ group, hw, value: g.value, cases: g.cases }] : [];
    }),
  );
}
