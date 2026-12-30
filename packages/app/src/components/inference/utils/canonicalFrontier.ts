import {
  isFrontierEligible,
  paretoFrontForDirection,
  type ParetoDirection,
} from '@/lib/charts/chart-utils';

import type { InferenceData } from '../types';

export function canonicalParetoIntersection(
  points: InferenceData[],
  direction: ParetoDirection,
): InferenceData[] | null {
  const isCanonical = points.some(
    (point) => point.isOnNormalizedInteractivityFrontier !== undefined,
  );
  if (!isCanonical) return null;
  const selectedAxisFrontier = paretoFrontForDirection(direction)(
    points.filter(isFrontierEligible),
  );
  return selectedAxisFrontier.filter((point) => point.isOnNormalizedInteractivityFrontier === true);
}
