import type { QueryFunctionContext } from '@tanstack/react-query';

import type { GpuPowerSeriesResponse } from '@/components/gpu-power/power-series';
import type { PowerTimelineRequest } from '@/components/inference/utils/powerTimeline';
import { ApiRequestError } from '@/lib/api/api-request-error';

/** ETag of each response held in the query cache, to ask the server whether it still stands. */
const responseEtags = new WeakMap<GpuPowerSeriesResponse, string>();

/**
 * `bucketSeconds` null reads the one-second series; a width reads its bucketed projection with
 * the statistics of each source's serving window. `held` is the response already in the query
 * cache for the same request: the server answers 304 while it is still current.
 */
async function fetchPowerSeries(
  request: PowerTimelineRequest,
  bucketSeconds: number | null,
  signal: AbortSignal,
  held: GpuPowerSeriesResponse | undefined,
): Promise<GpuPowerSeriesResponse> {
  const params = new URLSearchParams({ runId: request.runId, series: 'power' });
  if (request.prefix) params.set('prefix', request.prefix);
  if (bucketSeconds !== null) params.set('bucketSeconds', String(bucketSeconds));
  const url = `/api/gpu-metrics?${params.toString()}`;
  const heldEtag = held && responseEtags.get(held);
  const response = await fetch(url, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      ...(heldEtag ? { 'If-None-Match': heldEtag } : {}),
    },
    body: JSON.stringify(
      bucketSeconds === null
        ? { sources: request.sources }
        : { sources: request.sources, windows: request.windows },
    ),
    cache: 'no-store',
    signal,
  });
  if (response.status === 304 && held) return held;
  const body = (await response.json()) as GpuPowerSeriesResponse | { error: string };
  if (!response.ok) {
    throw new ApiRequestError(
      'error' in body ? body.error : `HTTP ${response.status}`,
      response.status,
      url,
    );
  }
  const etag = response.headers.get('ETag');
  if (etag) responseEtags.set(body as GpuPowerSeriesResponse, etag);
  return body as GpuPowerSeriesResponse;
}

/**
 * One run's power series as the Over time view reads it. Always stale, so the view revalidates
 * whenever it opens or regains focus and a re-ingested run shows at once.
 */
export function powerSeriesQueryOptions(
  request: PowerTimelineRequest,
  bucketSeconds: number | null,
) {
  return {
    queryKey: [
      'power-timeline',
      request.runId,
      request.prefix,
      request.sources,
      request.windows,
      bucketSeconds,
    ] as const,
    queryFn: ({ signal, client, queryKey }: QueryFunctionContext) =>
      fetchPowerSeries(request, bucketSeconds, signal, client.getQueryData(queryKey)),
    staleTime: 0,
    refetchOnWindowFocus: true,
    retry: 1,
  };
}
