import { getPayloadDb } from '@semianalysisai/inferencex-db/lib/payload-db';

import {
  getTraceServerMetrics,
  TRACE_SERVER_METRICS_VERSION,
  type TraceServerMetrics,
} from '@semianalysisai/inferencex-db/queries/trace-server-metrics';

import { publicServerMetrics } from '@/lib/benchmarks/partner-preview-metrics';
import { cachedQuery } from '@/lib/cache/api-cache';

import { idQueryRoute } from '../id-routes';

export const dynamic = 'force-dynamic';

// The slow path re-parses `server_metrics_json_gz`, which reaches 448 MB
// compressed (several GB of JSON) on the largest agentic points and takes
// minutes to stream. That only happens for rows whose stored `chart_series`
// predates the current version — i.e. after a version bump, until
// `db:backfill-chart-series` drains them — but the platform default would
// cut those requests off mid-parse and the blob cache only populates on
// success, so every visitor would re-pay. Ask for the maximum instead.
export const maxDuration = 300;

// Key derived from TRACE_SERVER_METRICS_VERSION (governs chart_series plus
// the separately queried point-metadata payload).
// The blob cache is write-once with no post-backfill purge, so the
// version-derived key is what rolls the namespace on a bump — a hand-written
// string would serve stale blob-cached series forever.
/** Version-derived blob-cache key namespace (exported for the key-derivation test). */
export const CACHE_KEY_PREFIX = `trace-server-metrics-v${TRACE_SERVER_METRICS_VERSION}`;

const getCachedTraceServerMetrics = cachedQuery(
  async (id: number): Promise<TraceServerMetrics | null> =>
    getTraceServerMetrics(await getPayloadDb(id), id),
  CACHE_KEY_PREFIX,
  { blobOnly: true },
);

/**
 * GET /api/v1/trace-server-metrics?id=N
 *
 * Returns parsed time-series for the agentic detail view: KV cache usage,
 * prefix cache hit rate per interval, queue depth, and per-source prompt
 * token rates. Times are in seconds from benchmark start. 404 if the point
 * has no stored server_metrics_export.json blob. A preview model keeps its
 * identity and time bounds only.
 */
export const GET = idQueryRoute({
  logLabel: 'trace server metrics',
  fetch: async (id) => {
    const metrics = await getCachedTraceServerMetrics(id);
    return metrics && publicServerMetrics(metrics);
  },
});
