import type { NextRequest } from 'next/server';

import { cachedJsonResponse } from '@/lib/cache/api-cache';
import {
  loadBenchmarkApiRows,
  parseBenchmarksQuery,
} from '@/lib/benchmarks/benchmarks-endpoint.server';
import { PUBLIC_API_ERRORS, publicApiError } from '@/lib/api/public-api-errors';

export const dynamic = 'force-dynamic';

// Plain JSON without `Vary: Accept-Encoding`: the CDN keeps one entry per URL
// and compresses it per client. Origin compression made every distinct
// Accept-Encoding string its own CDN entry and its own origin miss.
// v3: rows carry the additive dashboard fields (parallelism, topology, headline…).
const benchmarksResponse = cachedJsonResponse(loadBenchmarkApiRows, 'benchmarks-response-v4', {
  compression: 'cdn',
});

export async function GET(request: NextRequest) {
  const query = parseBenchmarksQuery(request.nextUrl.searchParams);
  if (query instanceof Response) return query;
  try {
    return await benchmarksResponse(request, query);
  } catch (error) {
    console.error('Error fetching benchmarks:', error);
    return publicApiError(PUBLIC_API_ERRORS.internal, 500);
  }
}
