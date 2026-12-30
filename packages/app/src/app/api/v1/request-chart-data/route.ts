import type { NextRequest } from 'next/server';

import { getPayloadDb } from '@semianalysisai/inferencex-db/lib/payload-db';

import {
  getRequestChartArrays,
  getRequestChartData,
  REQUEST_CHART_DATA_VERSION,
} from '@semianalysisai/inferencex-db/queries/request-chart-data';
import { getCurrentRequestTimelineSha256s } from '@semianalysisai/inferencex-db/queries/request-timeline';

import {
  REQUEST_CHARTS_VERSION,
  requestChartsForBrowser,
} from '@/components/inference/agentic-point/request-charts';
import { PUBLIC_API_ERRORS, publicApiError } from '@/lib/api/public-api-errors';
import {
  cachedJsonStoringContentBlob,
  contentBlobKey,
  contentBlobRedirect,
} from '@/lib/cache/content-blob';

export const dynamic = 'force-dynamic';

/** Version-derived blob-cache key namespace (exported for the key-derivation test). */
export const CACHE_KEY_PREFIX = `request-chart-data-v${REQUEST_CHART_DATA_VERSION}-identity-v2`;
export const CHARTS_CACHE_KEY_PREFIX = `request-charts-v${REQUEST_CHART_DATA_VERSION}-lines-v${REQUEST_CHARTS_VERSION}`;

/**
 * GET /api/v1/request-chart-data?id=N[&charts=1]
 *
 * Returns the compact request fields used by the default point charts. The
 * full request timeline remains a separate, timeline-view-only download. The
 * point page asks for `charts=1`, which returns a long run as its chart lines.
 */
export async function GET(request: NextRequest): Promise<Response> {
  const { searchParams } = request.nextUrl;
  const id = Number(searchParams.get('id'));
  const charts = searchParams.get('charts') === '1';
  if (!Number.isSafeInteger(id) || id <= 0) {
    return publicApiError(PUBLIC_API_ERRORS.idRequired, 400);
  }
  try {
    const db = await getPayloadDb(id);
    const sha256s = await getCurrentRequestTimelineSha256s(db, [id]);
    const sha256 = sha256s.get(id);
    const key = sha256
      ? contentBlobKey(charts ? CHARTS_CACHE_KEY_PREFIX : CACHE_KEY_PREFIX, sha256)
      : null;
    const redirect = key ? await contentBlobRedirect(request, key) : null;
    if (redirect) return redirect;
    const data = charts ? await getRequestChartArrays(db, id) : await getRequestChartData(db, id);
    if (!data) return publicApiError(PUBLIC_API_ERRORS.notFound, 404);
    return cachedJsonStoringContentBlob(
      request,
      'columns' in data ? requestChartsForBrowser(data) : data,
      key,
    );
  } catch (error) {
    console.error('Error fetching request chart data:', error);
    return publicApiError(PUBLIC_API_ERRORS.internal, 500);
  }
}
