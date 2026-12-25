import type { NextRequest } from 'next/server';

import type { DbClient } from '@semianalysisai/inferencex-db/connection';
import { REQUEST_TIMELINE_VERSION } from '@semianalysisai/inferencex-db/etl/compute-request-timeline';
import { scanRequestTimelineGz } from '@semianalysisai/inferencex-db/etl/request-timeline-codec';
import { getPayloadDb } from '@semianalysisai/inferencex-db/lib/payload-db';
import {
  getRequestTimeline,
  getStoredRequestTimelineGz,
  type StoredRequestTimelineGz,
} from '@semianalysisai/inferencex-db/queries/request-timeline';

import {
  createTimelineLanesEncoder,
  TIMELINE_LANES_VERSION,
} from '@/components/inference/agentic-point/timeline-lanes';
import { PUBLIC_API_ERRORS, publicApiError } from '@/lib/api/public-api-errors';
import {
  cachedJsonPiecesStoringContentBlob,
  contentBlobKey,
  contentBlobRedirect,
} from '@/lib/cache/content-blob';

export const dynamic = 'force-dynamic';

/** Version-derived blob-cache key namespace (exported for the key-derivation test). */
export const CACHE_KEY_PREFIX = `request-timeline-v${REQUEST_TIMELINE_VERSION}-lanes-v${TIMELINE_LANES_VERSION}`;

async function timelineLanesJson(
  db: DbClient,
  id: number,
  stored: StoredRequestTimelineGz | null,
): Promise<Iterable<string> | null> {
  if (stored) {
    const encoder = createTimelineLanesEncoder(stored.requestCount);
    await scanRequestTimelineGz(stored.chunks, encoder.add);
    return encoder.json();
  }
  const timeline = await getRequestTimeline(db, id);
  if (!timeline) return null;
  const encoder = createTimelineLanesEncoder(timeline.requests.length);
  for (const request of timeline.requests) encoder.add(request);
  return encoder.json();
}

/**
 * GET /api/v1/request-timeline-lanes?id=N
 *
 * Returns the fields that the point page's timeline draws, for every request, one array per
 * field. This is about a sixth of the public `/api/v1/request-timeline` download.
 */
export async function GET(request: NextRequest): Promise<Response> {
  const id = Number(request.nextUrl.searchParams.get('id'));
  if (!Number.isSafeInteger(id) || id <= 0) {
    return publicApiError(PUBLIC_API_ERRORS.idRequired, 400);
  }
  try {
    const db = await getPayloadDb(id);
    const stored = await getStoredRequestTimelineGz(db, id);
    const key = stored?.sha256 ? contentBlobKey(CACHE_KEY_PREFIX, stored.sha256) : null;
    const redirect = key ? await contentBlobRedirect(request, key) : null;
    if (redirect) return redirect;
    const json = await timelineLanesJson(db, id, stored);
    if (!json) return publicApiError(PUBLIC_API_ERRORS.notFound, 404);
    return await cachedJsonPiecesStoringContentBlob(request, json, key);
  } catch (error) {
    console.error('Error fetching request timeline lanes:', error);
    return publicApiError(PUBLIC_API_ERRORS.internal, 500);
  }
}
