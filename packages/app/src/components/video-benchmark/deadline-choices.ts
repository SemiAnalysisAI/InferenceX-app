import type { CostTier } from './hardware';
import { positive } from './metrics';
import { isLossy } from './optimizations';
import { qualifies } from './points';
import type { ResultCell } from './results';
import { type CostBasis, resultsPointKey } from './results-chart';

type Delivery = ResultCell & { deliveryP50: number; deliveryMax: number };

function completeDelivery(cell: ResultCell): cell is Delivery {
  const { point, evidence, deliveryP50, deliveryMax } = cell;
  return (
    point.approved === true &&
    !point.preview &&
    !cell.overlay &&
    qualifies(point) &&
    !isLossy(point) &&
    evidence?.verified === true &&
    point.valid === point.scheduled &&
    evidence.latencies?.length === point.valid &&
    positive(deliveryP50) &&
    positive(deliveryMax) &&
    evidence.latencies.every((time) => positive(time) && time <= deliveryMax)
  );
}

/** Rank observed deliveries for the selected workload, including engines outside the chart. */
export function deadlineChoices(cells: readonly ResultCell[], seconds: number, tier: CostTier) {
  const measured = cells.filter(completeDelivery);
  const byTime = measured
    .filter((cell) => cell.deliveryMax <= seconds)
    .sort(
      (a, b) =>
        a.deliveryP50 - b.deliveryP50 || resultsPointKey(a).localeCompare(resultsPointKey(b)),
    );

  const priced = (basis: CostBasis) => {
    const price = (cell: Delivery) => cell.cost[basis]?.perVideo ?? 0;
    // Stable sort keeps median time and point key as the price tie-breakers.
    return byTime
      .filter((cell) => positive(price(cell)))
      .sort((a, b) => price(a) - price(b))
      .map(resultsPointKey);
  };
  return {
    measured: measured.length,
    quickestMax: measured.length > 0 ? Math.min(...measured.map((cell) => cell.deliveryMax)) : null,
    byTime: byTime.map(resultsPointKey),
    participating: priced('participating'),
    allocated: tier === 'e' ? [] : priced('allocated'),
  };
}
