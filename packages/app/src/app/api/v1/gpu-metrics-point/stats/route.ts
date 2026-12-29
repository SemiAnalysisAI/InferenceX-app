import { getPayloadDb } from '@semianalysisai/inferencex-db/lib/payload-db';
import { isRecord } from '@semianalysisai/inferencex-db/lib/records';
import { getGpuMetricsPointRevision } from '@semianalysisai/inferencex-db/queries/gpu-metrics-revision';
import type { NextRequest } from 'next/server';
import {
  getGpuMetricsForPoint,
  type GpuMetricsPointPayload,
} from '@semianalysisai/inferencex-db/queries/gpu-metrics';
import {
  storedPowerSeries,
  StoredTelemetryIncompleteError,
} from '@semianalysisai/inferencex-db/power-series/stored-power-series';

import {
  meanPowerAt,
  type GpuPowerRole,
  type GpuPowerSeries,
} from '@/components/gpu-power/power-series';
import {
  POWERX_ROLES,
  powerXRolePools,
  type PowerXRole,
} from '@/components/inference/powerx/powerx-role';
import { poolSubsetSeries } from '@/components/inference/utils/powerTimeline';
import { PUBLIC_API_ERRORS, publicApiError } from '@/lib/api/public-api-errors';
import { withholdsPointLayout } from '@/lib/benchmarks/partner-preview.server';
import { cachedJson, cachedQuery } from '@/lib/cache/api-cache';
import {
  loadSwingStatsFromSeries,
  loadSwingTraceRows,
  NVL72_GPUS_PER_RACK,
  scaleLoadSwingStatsToRack,
  type LoadSwingStats,
} from '@/lib/power/load-swing-stats';
import { csvResponse } from '@/lib/views-api/csv';

import { CACHE_KEY_PREFIX } from '../route';

export const dynamic = 'force-dynamic';

export const LOAD_SWING_SCALES = ['gpu', 'nvl72'] as const;
export type LoadSwingScale = (typeof LOAD_SWING_SCALES)[number];
const FORMATS = ['json', 'csv'] as const;
const SERIES_FLAGS = ['0', '1'] as const;
export const LOAD_SWING_SERIES_ERROR = 'series must be 0 or 1, and series=1 needs format=json';
/** Returned as 404 when no trace of the point has the requested worker pool. */
const LOAD_SWING_NO_ROLE_POOLS =
  'No prefill/decode GPU pools in this trace (aggregated serving: every GPU does both)';

type LoadSwingPool = 'all' | GpuPowerRole;

/** The series one role reads: the whole trace, or each pool's GPU rows on their own. */
function roleSeries(
  series: GpuPowerSeries,
  role: PowerXRole,
): { pool: LoadSwingPool; series: GpuPowerSeries }[] {
  if (role === 'all') return [{ pool: 'all', series }];
  return powerXRolePools(role).flatMap((pool) => {
    const subset = poolSubsetSeries(series, pool);
    return subset ? [{ pool, series: subset }] : [];
  });
}

export const LOAD_SWING_DEFINITIONS = {
  peak_min_delta_ramp: 'whole run, per-GPU mean of each one-second bucket',
  mean_p5_p95_volatility: 'validated serving window only',
  pre_window_p5:
    '5th percentile of the samples before the serving window starts; those seconds can carry requests, so it is not an idle measurement',
  ramp: 'largest change over a 5-second span divided by that span',
  gaps: 'buckets more than 1.5× the sample interval apart are counted and never bridged',
} as const;

export const LOAD_SWING_CAVEATS = [
  'One-second DCGM samples; sub-second swings are not captured.',
  'Single node or NVL72 rack, inference only.',
  'The NVL72 scale multiplies the per-GPU trace by 72 and assumes every GPU swings together, so it is an upper bound on rack-level swings.',
] as const;

export interface LoadSwingSeriesEntry {
  artifact: string;
  /** GPU pool the row covers: every GPU, or the prefill or decode workers. */
  role: LoadSwingPool;
  /** Validation window file for bundle sweeps; absent for single-node CSV artifacts. */
  source: string | null;
  gpuCount: number;
  /** Serving window as seconds from the first bucket, or null when none is recorded. */
  window: { startSeconds: number; endSeconds: number } | null;
  stats: LoadSwingStats;
  /** Present only with `series=1`: the per-GPU one-second trace these statistics read. */
  trace?: LoadSwingTrace;
}

/**
 * The per-GPU one-second buckets of one series entry, as the Over time Power Timeline draws
 * them. Always W per GPU, whatever `scale` is; rows follow `gpus` (and `devices`).
 */
export interface LoadSwingTrace {
  unit: 'W per GPU';
  /** Unix ms of the first bucket; `t` is seconds from it. */
  startUnixMs: number;
  bucketSeconds: number;
  /** Validated serving window in unix ms, or null when none is recorded. */
  servingWindow: { startUnixMs: number; endUnixMs: number } | null;
  t: number[];
  gpus: number[];
  /** Device id and worker role per row; null on single-node traces with no device list. */
  devices: { id: string; role: GpuPowerRole | null }[] | null;
  /** Watts per GPU row per bucket; null where that GPU reported nothing in the bucket. */
  power: (number | null)[][];
  /** Mean over this entry's GPU rows per bucket: the lane line and the statistics input. */
  meanWatts: (number | null)[];
}

export interface LoadSwingResponse {
  benchmarkResultId: number;
  apiVersion: 'v1';
  scale: LoadSwingScale;
  role: PowerXRole;
  unit: LoadSwingStats['unit'];
  gpusPerRack: number;
  definitions: typeof LOAD_SWING_DEFINITIONS;
  caveats: readonly string[];
  series: LoadSwingSeriesEntry[];
}

const getCachedGpuMetricsForPoint = cachedQuery(
  async (id: number, _revision: string): Promise<GpuMetricsPointPayload | null> =>
    getGpuMetricsForPoint(await getPayloadDb(id), id),
  CACHE_KEY_PREFIX,
  { blobOnly: true },
);

function unixSecondsToMs(value: unknown): number | null {
  return typeof value === 'number' && Number.isFinite(value) ? value * 1000 : null;
}

/**
 * The validated serving window of one cut series: the audit whose validation
 * source names the series, or the only audit on the artifact.
 */
export function windowForSeries(
  series: GpuPowerSeries,
  payload: GpuMetricsPointPayload,
): { startMs: number; endMs: number } | null {
  const { source } = series;
  const entries = payload.series.filter((entry) => entry.artifactName === series.artifact);
  const audits = entries.flatMap((entry) => entry.powerAudits ?? []);
  let audit = source
    ? audits.find(
        (candidate) =>
          typeof candidate.source === 'string' &&
          candidate.source.slice(candidate.source.lastIndexOf('/') + 1) === source,
      )
    : audits[0];
  if (!audit && source) {
    // An AgentX audit names its nested power_validation.json, a basename every
    // concurrency shares; ingest keeps that path on the validation stored as `source`.
    const path = entries
      .map(({ sidecars }) => (isRecord(sidecars.validations) ? sidecars.validations[source] : null))
      .find(isRecord)?.validation_path;
    if (typeof path === 'string') audit = audits.find((candidate) => candidate.source === path);
  }
  if (!audit) return null;
  const startMs = unixSecondsToMs(audit.window_start_unix);
  const endMs = unixSecondsToMs(audit.window_end_unix);
  return startMs !== null && endMs !== null && endMs > startMs ? { startMs, endMs } : null;
}

function round2(value: number | null): number | null {
  return value === null ? null : Math.round(value * 100) / 100;
}

export function loadSwingTrace(
  entry: GpuPowerSeries,
  window: { startMs: number; endMs: number } | null,
): LoadSwingTrace {
  return {
    unit: 'W per GPU',
    startUnixMs: entry.startMs,
    bucketSeconds: entry.bucketSeconds,
    servingWindow: window ? { startUnixMs: window.startMs, endUnixMs: window.endMs } : null,
    t: entry.t,
    gpus: entry.gpus,
    devices: entry.devices?.map((device) => ({ id: device.id, role: device.role ?? null })) ?? null,
    power: entry.power,
    meanWatts: entry.t.map((_, column) => round2(meanPowerAt(entry, column))),
  };
}

export function buildLoadSwingResponse(
  id: number,
  payload: GpuMetricsPointPayload,
  scale: LoadSwingScale,
  role: PowerXRole,
  includeSeries = false,
): LoadSwingResponse | null {
  const series = storedPowerSeries(payload.series);
  const entries: LoadSwingSeriesEntry[] = [];
  for (const full of series) {
    // The window comes from the whole trace; a pool shares its buckets and audit.
    const window = windowForSeries(full, payload);
    for (const { pool, series: entry } of roleSeries(full, role)) {
      const stats = loadSwingStatsFromSeries(entry, window?.startMs ?? null, window?.endMs ?? null);
      if (!stats) continue;
      entries.push({
        artifact: entry.artifact,
        role: pool,
        source: entry.source ?? null,
        gpuCount: entry.gpus.length,
        window: window
          ? {
              startSeconds: (window.startMs - entry.startMs) / 1000,
              endSeconds: (window.endMs - entry.startMs) / 1000,
            }
          : null,
        stats: scale === 'nvl72' ? scaleLoadSwingStatsToRack(stats) : stats,
        ...(includeSeries ? { trace: loadSwingTrace(entry, window) } : {}),
      });
    }
  }
  if (entries.length === 0) return null;
  return {
    benchmarkResultId: id,
    apiVersion: 'v1',
    scale,
    role,
    unit: entries[0].stats.unit,
    gpusPerRack: NVL72_GPUS_PER_RACK,
    definitions: LOAD_SWING_DEFINITIONS,
    caveats: LOAD_SWING_CAVEATS,
    series: entries,
  };
}

export function buildLoadSwingCsv(
  payload: GpuMetricsPointPayload,
  scale: LoadSwingScale,
  role: PowerXRole,
): Record<string, number | string>[] {
  return storedPowerSeries(payload.series).flatMap((full) => {
    const window = windowForSeries(full, payload);
    return roleSeries(full, role).flatMap(({ pool, series: entry }) =>
      loadSwingTraceRows(entry, window?.startMs ?? null, window?.endMs ?? null, scale).map(
        (row) => ({
          artifact: entry.artifact,
          source: entry.source ?? '',
          ...(role === 'all' ? {} : { role: pool }),
          ...row,
        }),
      ),
    );
  });
}

/**
 * GET /api/v1/gpu-metrics-point/stats?id=N[&format=json|csv][&scale=gpu|nvl72][&role=all|prefill|decode|split][&series=0|1]
 *
 * Load-swing statistics of the PowerX power trace recorded while one benchmark
 * point ran, computed from the same stored one-second buckets the Over time
 * view draws and with the same `lib/power/load-swing-stats` function, so the
 * dashboard and the API cannot diverge. `format=csv` returns the per-second
 * trace (per-GPU mean) instead. `role=prefill|decode` computes the same statistics over only
 * that worker pool's GPU rows (the Over time lane of the GPU role control); `split` returns
 * one row per pool. `series=1` (JSON only) adds each entry's per-GPU one-second trace, device
 * roles and serving-window bounds in unix ms, the data the Power Timeline draws. 404 when the
 * point has no linked telemetry, its stored telemetry is
 * incomplete, or no trace carries the requested pool (aggregated serving).
 */
export async function GET(request: NextRequest): Promise<Response> {
  const response = await handle(request);
  // The live revision check must run even when a point used to be missing.
  response.headers.set('Cache-Control', 'no-store');
  return response;
}

async function handle(request: NextRequest): Promise<Response> {
  const params = request.nextUrl.searchParams;
  const id = Number(params.get('id'));
  if (!Number.isSafeInteger(id) || id <= 0) {
    return publicApiError(PUBLIC_API_ERRORS.idRequired, 400);
  }
  const format = params.get('format') ?? 'json';
  if (!FORMATS.includes(format as (typeof FORMATS)[number])) {
    return publicApiError('format must be json or csv', 400);
  }
  const scale = params.get('scale') ?? 'gpu';
  if (!LOAD_SWING_SCALES.includes(scale as LoadSwingScale)) {
    return publicApiError('scale must be gpu or nvl72', 400);
  }
  const role = params.get('role') ?? 'all';
  if (!POWERX_ROLES.includes(role as PowerXRole)) {
    return publicApiError('role must be all, prefill, decode or split', 400);
  }
  const seriesFlag = params.get('series') ?? '0';
  if (
    !SERIES_FLAGS.includes(seriesFlag as (typeof SERIES_FLAGS)[number]) ||
    (seriesFlag === '1' && format !== 'json')
  ) {
    return publicApiError(LOAD_SWING_SERIES_ERROR, 400);
  }
  const notFound = () =>
    publicApiError(role === 'all' ? PUBLIC_API_ERRORS.notFound : LOAD_SWING_NO_ROLE_POOLS, 404);
  try {
    // The devices and their roles are the layout.
    if (await withholdsPointLayout(id)) return publicApiError(PUBLIC_API_ERRORS.notFound, 404);
    const revision = await getGpuMetricsPointRevision(await getPayloadDb(id), id);
    const payload = revision === null ? null : await getCachedGpuMetricsForPoint(id, revision);
    if (!payload) return publicApiError(PUBLIC_API_ERRORS.notFound, 404);
    if (format === 'csv') {
      const rows = buildLoadSwingCsv(payload, scale as LoadSwingScale, role as PowerXRole);
      if (rows.length === 0) return notFound();
      return csvResponse(rows);
    }
    const body = buildLoadSwingResponse(
      id,
      payload,
      scale as LoadSwingScale,
      role as PowerXRole,
      seriesFlag === '1',
    );
    if (!body) return notFound();
    return cachedJson(request, body);
  } catch (error) {
    if (error instanceof StoredTelemetryIncompleteError) {
      return publicApiError(PUBLIC_API_ERRORS.notFound, 404);
    }
    console.error('Error computing gpu metrics point load-swing stats:', error);
    return publicApiError(PUBLIC_API_ERRORS.internal, 500);
  }
}
