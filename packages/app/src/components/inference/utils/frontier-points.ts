import type { InferenceData } from '../types';
import { cachedShareSourceLabel } from './inference-table-data';
import { runAttemptFromUrl, runIdFromUrl } from './powerTimeline';
import { pointTopologyKey } from './topology-filter';

export const FRONTIER_EXPORT_HEADERS = [
  'hardware',
  'framework',
  'precision',
  'topology',
  'concurrency',
  'x',
  'y',
  'date',
  'run_url',
  'run_id',
  'run_attempt',
  'recipe_fingerprint',
  'image',
  'point_id',
] as const;

export function frontierExportRow(point: InferenceData): (string | number | null)[] {
  return [
    point.hwKey,
    point.framework ?? null,
    point.precision,
    pointTopologyKey(point),
    point.conc,
    point.x,
    point.y,
    point.actualDate ?? point.date,
    point.run_url ?? null,
    runIdFromUrl(point.run_url),
    runAttemptFromUrl(point.run_url),
    point.recipe_fingerprint ?? null,
    point.image ?? null,
    point.id ?? null,
  ];
}

/** Columns a J per active token export adds: the J per total token it came from and its cached share. */
export const FRONTIER_ACTIVE_TOKEN_HEADERS = [
  'j_per_total_token',
  'cached_share',
  'cached_share_source',
] as const;

export function frontierActiveTokenRow(point: InferenceData): (string | number | null)[] {
  const energy = point.active_token_energy;
  return energy
    ? [
        energy.joulesPerTotalToken,
        energy.cachedShare,
        cachedShareSourceLabel(energy.cachedShareSource, 'en'),
      ]
    : [null, null, null];
}
