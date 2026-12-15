import type { CostTier } from './hardware';
import { positive } from './metrics';
import { isLossy } from './optimizations';
import { qualifies } from './points';
import type { ResultCell } from './results';
import { type CostBasis, resultsPointKey } from './results-chart';

export interface DeadlineChoices {
  measured: number;
  quickestMax: number | null;
  byTime: string[];
  participating: string[];
  allocated: string[];
}

/** Compare complete observed deliveries across the selected workload, including undrawn engines. */
export function deadlineChoices(
  cells: readonly ResultCell[],
  deadlineSeconds: number,
  tier: CostTier,
): DeadlineChoices {
  const measured = cells.flatMap((cell) => {
    const { point, evidence, deliveryP50, deliveryMax } = cell;
    if (
      point.approved !== true ||
      point.preview ||
      cell.overlay ||
      !qualifies(point) ||
      isLossy(point) ||
      evidence?.verified !== true ||
      point.valid !== point.scheduled ||
      evidence.latencies?.length !== point.valid ||
      !positive(deliveryP50) ||
      !positive(deliveryMax) ||
      !evidence.latencies.every((time) => positive(time) && time <= deliveryMax)
    )
      return [];
    return [{ key: resultsPointKey(cell), median: deliveryP50, max: deliveryMax, cost: cell.cost }];
  });
  const within = measured
    .filter((row) => row.max <= deadlineSeconds)
    .toSorted((a, b) => a.median - b.median || a.key.localeCompare(b.key));
  const priced = (basis: CostBasis) =>
    within
      .flatMap(({ key, cost }) => {
        const amount = cost[basis]?.perVideo;
        return positive(amount) ? [{ key, amount }] : [];
      })
      .toSorted((a, b) => a.amount - b.amount)
      .map(({ key }) => key);
  return {
    measured: measured.length,
    quickestMax: measured.length > 0 ? Math.min(...measured.map((row) => row.max)) : null,
    byTime: within.map(({ key }) => key),
    participating: priced('participating'),
    allocated: tier === 'e' ? [] : priced('allocated'),
  };
}
