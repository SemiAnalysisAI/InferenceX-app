import { type NextRequest, NextResponse } from 'next/server';

import { getPayloadDb } from '@semianalysisai/inferencex-db/lib/payload-db';
import {
  getEvalSampleOffset,
  getEvalSamples,
} from '@semianalysisai/inferencex-db/queries/eval-samples';

import { cachedJson, cachedQuery } from '@/lib/cache/api-cache';
import { parseDemonstrations } from '@/lib/evaluation/eval-sample-utils';
import { parseEvalSampleWindow } from '@/lib/evaluation/eval-sample-params';

export const dynamic = 'force-dynamic';

const getCachedEvalSamples = cachedQuery(
  async (
    evalResultId: number,
    filter: 'all' | 'passed' | 'failed',
    offset: number,
    limit: number,
  ) => {
    const result = await getEvalSamples(
      await getPayloadDb(evalResultId),
      evalResultId,
      filter,
      offset,
      limit,
    );
    return {
      samples: result.samples.map((s) => ({
        docId: s.doc_id,
        prompt: s.prompt,
        target: s.target,
        response: s.response,
        rawResponse: s.raw_response,
        demonstrations: parseDemonstrations(s.fewshot_source),
        passed: s.passed,
        score: s.score === null ? null : Number(s.score),
        metrics: s.metrics ?? {},
      })),
      total: result.total,
      passedTotal: result.passedTotal,
      failedTotal: result.failedTotal,
    };
  },
  'eval-samples-page',
);
const getCachedEvalSampleOffset = cachedQuery(
  async (evalResultId: number, docId: number) =>
    getEvalSampleOffset(await getPayloadDb(evalResultId), evalResultId, docId),
  'eval-sample-offset',
);

/** Digits only, so `Number()` coercions such as `1.5`, `1e3`, `' 7 '` and `''` are rejected. */
function parseIntegerParam(value: string, minimum: number): number | null {
  if (!/^\d+$/u.test(value)) return null;
  const parsed = Number(value);
  return Number.isSafeInteger(parsed) && parsed >= minimum ? parsed : null;
}

/**
 * GET /api/v1/eval-samples?eval_result_id=N&filter=all|passed|failed&offset=0&limit=200&doc_id=N
 *
 * Returns a paginated slice of per-prompt samples for one `eval_results` row,
 * plus passed/failed totals for the filter-chip badges. Drawer use only —
 * agg metrics live on `/api/v1/evaluations`.
 *
 * For unofficial / un-ingested runs the live-fetch fallback (TODO) will be
 * added in a follow-up; this v1 covers the DB path only.
 */
export async function GET(request: NextRequest) {
  const params = request.nextUrl.searchParams;
  const evalResultId = parseIntegerParam(params.get('eval_result_id') ?? '', 1);
  const docIdParam = params.get('doc_id');
  const docId = docIdParam === null ? null : parseIntegerParam(docIdParam, 0);

  if (evalResultId === null) {
    return NextResponse.json(
      { error: 'eval_result_id is required and must be a positive integer' },
      { status: 400 },
    );
  }
  if (docIdParam !== null && docId === null) {
    return NextResponse.json({ error: 'doc_id must be a non-negative integer' }, { status: 400 });
  }
  const window = parseEvalSampleWindow(params);
  if ('error' in window) {
    return NextResponse.json(window, { status: 400 });
  }
  const { filter, offset, limit } = window;

  try {
    const sampleOffset =
      docId === null ? null : await getCachedEvalSampleOffset(evalResultId, docId);
    if (docId !== null && sampleOffset === null) {
      return NextResponse.json({ error: 'Sample not found' }, { status: 404 });
    }
    const resolvedOffset =
      sampleOffset === null ? offset : Math.floor(sampleOffset / limit) * limit;
    const resolvedFilter = docId === null ? filter : 'all';
    const page = await getCachedEvalSamples(evalResultId, resolvedFilter, resolvedOffset, limit);
    return cachedJson(request, {
      ...page,
      source: 'db' as const,
      offset: resolvedOffset,
    });
  } catch (error) {
    console.error('Error fetching eval samples:', error);
    return NextResponse.json({ error: 'Internal server error' }, { status: 500 });
  }
}
