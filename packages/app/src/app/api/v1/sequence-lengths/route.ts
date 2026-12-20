import { type NextRequest, NextResponse } from 'next/server';

import {
  mergeTokenLengthSketches,
  tokenLengthPercentiles,
} from '@semianalysisai/inferencex-constants';

import { cachedJson } from '@/lib/cache/api-cache';
import { PUBLIC_API_ERRORS, publicApiError } from '@/lib/api/public-api-errors';

import { parseIdsParam } from '../id-routes';
import { getCachedResidentSequenceLengths } from '../resident-sequence-lengths/route';

export const dynamic = 'force-dynamic';

/** IDs per cached sketch read, the chunk size the inference chart requests. */
const CHUNK_SIZE = 200;
const MAX_IDS = 1000;

/**
 * GET /api/v1/sequence-lengths?ids=1,2,3
 *
 * Completed-request ISL and OSL percentiles pooled over the given AgentX benchmark
 * results, the numbers the inference chart prints under its legend. The sketches are
 * merged before the percentiles are read, so the result for N ids is not an average of
 * per-id percentiles.
 */
export async function GET(request: NextRequest) {
  const ids = parseIdsParam(request, MAX_IDS);
  if (ids instanceof NextResponse) return ids;
  try {
    const chunks = await Promise.all(
      Array.from({ length: Math.ceil(ids.length / CHUNK_SIZE) }, (_, index) =>
        getCachedResidentSequenceLengths(ids.slice(index * CHUNK_SIZE, (index + 1) * CHUNK_SIZE)),
      ),
    );
    const coveredPoints = chunks.reduce((sum, chunk) => sum + chunk.coveredPoints, 0);
    const requestedPoints = chunks.reduce((sum, chunk) => sum + chunk.requestedPoints, 0);
    return cachedJson(request, {
      isl: tokenLengthPercentiles(mergeTokenLengthSketches(chunks.map((chunk) => chunk.isl))),
      osl: tokenLengthPercentiles(mergeTokenLengthSketches(chunks.map((chunk) => chunk.osl))),
      coveredPoints,
      requestedPoints,
      // The chart prints the line only when every requested point has a sketch.
      complete: coveredPoints === requestedPoints,
    });
  } catch (error) {
    console.error('Error fetching sequence lengths:', error);
    return publicApiError(PUBLIC_API_ERRORS.internal, 500);
  }
}
