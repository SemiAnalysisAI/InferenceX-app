import type { InferenceData } from '@/components/inference/types';
import { getGpuSpecs } from '@/lib/catalog/constants';
import { mixedPoolHardware } from '@/lib/catalog/pool-specs';

import { HW_REGISTRY, publishedTdp } from '@semianalysisai/inferencex-constants';

import { isPositive } from './power-basis';

/**
 * Where measured points sit against the rating: average GPU W per chip as a share of
 * TDP over every point (lowest, median, highest) and the highest P90 draw. Counts
 * points as measured; nothing is interpolated.
 */
export interface RatingShare {
  points: number;
  minPercent: number;
  medianPercent: number;
  maxPercent: number;
  maxP90Percent: number;
}

/** Points with measured average and P90 GPU power. */
export const hasMeasuredPower = (point: InferenceData) =>
  isPositive(point.measuredAvgPower?.y) && isPositive(point.measuredP90Power?.y);

function median(sorted: readonly number[]): number {
  const mid = sorted.length >> 1;
  return sorted.length % 2 ? sorted[mid] : (sorted[mid - 1] + sorted[mid]) / 2;
}

/** The share of `tdpWatts` over `points`, which must all have measured power. */
export function ratingShare(points: readonly InferenceData[], tdpWatts: number): RatingShare {
  const avg = points
    .map((point) => (point.measuredAvgPower!.y / tdpWatts) * 100)
    .toSorted((a, b) => a - b);
  return {
    points: avg.length,
    minPercent: avg[0],
    medianPercent: median(avg),
    maxPercent: avg.at(-1)!,
    maxP90Percent: Math.max(...points.map((point) => (point.measuredP90Power!.y / tdpWatts) * 100)),
  };
}

/** GPU types left out of the cross-model chart because their rating is not settled. */
export const RATING_UNSETTLED_GPUS: ReadonlySet<string> = new Set(['vr200']);

/** A chip's verified vendor TDP: null when unverified or only a modeling assumption. */
function verifiedTdp(gpu: string): number | null {
  const entry = HW_REGISTRY[gpu];
  return entry ? publishedTdp(entry) : null;
}

/** `b200_sglang` → `b200`, the registry key a TDP belongs to. */
export function gpuTypeOf(hwKey: string): string {
  return hwKey.split(/[-_]/u)[0];
}

const vendorRank = (vendor: string) => (vendor === 'NVIDIA' ? 0 : vendor === 'AMD' ? 1 : 2);

/** NVIDIA first, then AMD, then other vendors; each oldest to newest by registry order. */
export function compareGpuTypes(a: string, b: string): number {
  return (
    vendorRank(HW_REGISTRY[a].vendor) - vendorRank(HW_REGISTRY[b].vendor) ||
    HW_REGISTRY[b].sort - HW_REGISTRY[a].sort
  );
}

export interface GpuTypeRatingRow {
  /** Registry key, e.g. `gb200`. */
  gpu: string;
  label: string;
  vendor: string;
  tdpWatts: number;
  /** Points each contributing model adds, in request order. */
  models: { model: string; points: number }[];
  rating: RatingShare;
}

/**
 * One row per GPU type, pooling every measured point of every model. NVIDIA first,
 * then AMD (then other vendors), each oldest to newest by the registry order.
 */
export function buildGpuTypeRatingRows(
  pointsByModel: readonly { model: string; points: readonly InferenceData[] }[],
): GpuTypeRatingRow[] {
  const groups = new Map<string, { models: Map<string, number>; points: InferenceData[] }>();
  for (const { model, points } of pointsByModel) {
    for (const point of points) {
      const gpu = gpuTypeOf(point.hwKey);
      if (RATING_UNSETTLED_GPUS.has(gpu) || !HW_REGISTRY[gpu] || !hasMeasuredPower(point)) continue;
      // A row whose pools run on two chips measures neither chip type against its rating.
      if (mixedPoolHardware(point)) continue;
      const group = groups.get(gpu) ?? {
        models: new Map<string, number>(),
        points: [] as InferenceData[],
      };
      group.models.set(model, (group.models.get(model) ?? 0) + 1);
      group.points.push(point);
      groups.set(gpu, group);
    }
  }
  return [...groups]
    .flatMap(([gpu, group]) => {
      // An assumed TDP is not a rating to measure a chip against: no row, as for a null TDP.
      const tdpWatts = verifiedTdp(gpu) === null ? null : getGpuSpecs(gpu).tdp;
      if (!isPositive(tdpWatts)) return [];
      const entry = HW_REGISTRY[gpu];
      return [
        {
          gpu,
          label: entry.label,
          vendor: entry.vendor,
          tdpWatts,
          models: [...group.models].map(([model, points]) => ({ model, points })),
          rating: ratingShare(group.points, tdpWatts),
        },
      ];
    })
    .toSorted((a, b) => compareGpuTypes(a.gpu, b.gpu));
}

/** Registry GPU types that have measured points but no verified TDP, so no rating row. */
export function unratedGpuTypes(
  pointsByModel: readonly { points: readonly InferenceData[] }[],
): string[] {
  const measured = new Set(
    pointsByModel.flatMap(({ points }) =>
      points.filter(hasMeasuredPower).map((point) => gpuTypeOf(point.hwKey)),
    ),
  );
  return [...measured]
    .filter((gpu) => HW_REGISTRY[gpu] && verifiedTdp(gpu) === null)
    .toSorted(compareGpuTypes);
}

/** Rows pooled over models, as the cross-model view returns them. */
export interface PooledRating {
  gpus: GpuTypeRatingRow[];
  models: { model: string; points: number }[];
  points: number;
}

/** `GET /api/v1/views/powerx-rating` JSON body. */
export interface PowerxRatingView extends PooledRating {
  view: 'powerx-rating';
  params: { sequence: string; date: string | null; models: string[]; unofficialrun: string | null };
  excludedGpus: string[];
  overlays: (PooledRating & { runUrl: string })[];
}
