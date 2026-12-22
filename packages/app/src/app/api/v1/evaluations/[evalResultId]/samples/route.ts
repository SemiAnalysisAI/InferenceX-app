import { getPayloadDb } from '@semianalysisai/inferencex-db/lib/payload-db';
import {
  getEvalSampleOffset,
  getEvalSamples,
} from '@semianalysisai/inferencex-db/queries/eval-samples';

import { PUBLIC_API_ERRORS, publicApiError } from '@/lib/api/public-api-errors';
import { cachedJson, cachedQuery } from '@/lib/cache/api-cache';
import { type Demonstration, parseDemonstrations } from '@/lib/evaluation/eval-sample-utils';

export const dynamic = 'force-dynamic';

export const EVAL_SAMPLE_FILTERS = ['all', 'passed', 'failed'] as const;
export type PublishedEvalSampleFilter = (typeof EVAL_SAMPLE_FILTERS)[number];
export const EVAL_SAMPLES_DEFAULT_LIMIT = 100;
export const EVAL_SAMPLES_MAX_LIMIT = 500;
const ALLOWED_PARAMS = ['filter', 'offset', 'limit', 'docId'] as const;

export const EVAL_SAMPLES_ERRORS = {
  evalResultId: 'evalResultId must be a positive integer',
  filter: 'filter must be one of: all, passed, failed',
  offset: 'offset must be a non-negative integer',
  limit: `limit must be an integer from 1 to ${EVAL_SAMPLES_MAX_LIMIT}`,
  docId: 'docId must be a non-negative integer',
  docIdWithWindow: 'docId cannot be combined with offset or filter',
} as const;

export interface PublishedEvalSample {
  docId: number;
  prompt: string | null;
  target: string | null;
  response: string | null;
  rawResponse: string | null;
  demonstrations: Demonstration[] | null;
  passed: boolean | null;
  score: number | null;
  metrics: Record<string, number>;
}

export interface PublishedEvalSamplesResponse {
  apiVersion: 'v1';
  evalResultId: number;
  filter: PublishedEvalSampleFilter;
  docId: number | null;
  offset: number;
  limit: number;
  /** Samples matching `filter`. */
  total: number;
  passedTotal: number;
  failedTotal: number;
  /** Offset of the next page, or null on the last page. */
  nextOffset: number | null;
  samples: PublishedEvalSample[];
}

interface EvalSamplesPage {
  samples: PublishedEvalSample[];
  total: number;
  passedTotal: number;
  failedTotal: number;
}

// Same payload-DB query as the drawer's /api/v1/eval-samples, under its own key so the
// published shape can evolve independently of the page-owned one.
const getCachedEvalSamplesPage = cachedQuery(
  async (
    evalResultId: number,
    filter: PublishedEvalSampleFilter,
    offset: number,
    limit: number,
  ): Promise<EvalSamplesPage> => {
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
  'eval-samples-published-v1',
);

const getCachedEvalSampleOffset = cachedQuery(
  async (evalResultId: number, docId: number) =>
    getEvalSampleOffset(await getPayloadDb(evalResultId), evalResultId, docId),
  'eval-sample-offset',
);

/** Digits only, so `1.5`, `1e3`, `' 7 '`, `-1` and `''` are rejected rather than coerced. */
function parseInteger(value: string, minimum: number, maximum = Number.MAX_SAFE_INTEGER) {
  if (!/^\d+$/u.test(value)) return null;
  const parsed = Number(value);
  return Number.isSafeInteger(parsed) && parsed >= minimum && parsed <= maximum ? parsed : null;
}

type ParsedRequest =
  | {
      evalResultId: number;
      filter: PublishedEvalSampleFilter;
      offset: number;
      limit: number;
      docId: number | null;
    }
  | { error: Response };

function fail(message: string, param?: string, allowed?: readonly string[]): { error: Response } {
  return {
    error: publicApiError(
      message,
      400,
      param && allowed ? { param, allowed: [...allowed] } : undefined,
    ),
  };
}

function parseRequest(rawId: string, params: URLSearchParams): ParsedRequest {
  for (const key of params.keys()) {
    if (!(ALLOWED_PARAMS as readonly string[]).includes(key)) {
      return fail(`Unknown parameter: ${key}`, key, ALLOWED_PARAMS);
    }
  }
  const evalResultId = parseInteger(rawId, 1);
  if (evalResultId === null) return fail(EVAL_SAMPLES_ERRORS.evalResultId);

  const filterParam = params.get('filter');
  const filter = filterParam ?? 'all';
  if (!(EVAL_SAMPLE_FILTERS as readonly string[]).includes(filter)) {
    return fail(EVAL_SAMPLES_ERRORS.filter, 'filter', EVAL_SAMPLE_FILTERS);
  }
  const offsetParam = params.get('offset');
  const offset = offsetParam === null ? 0 : parseInteger(offsetParam, 0);
  if (offset === null) return fail(EVAL_SAMPLES_ERRORS.offset);
  const limitParam = params.get('limit');
  const limit =
    limitParam === null
      ? EVAL_SAMPLES_DEFAULT_LIMIT
      : parseInteger(limitParam, 1, EVAL_SAMPLES_MAX_LIMIT);
  if (limit === null) return fail(EVAL_SAMPLES_ERRORS.limit);
  const docIdParam = params.get('docId');
  const docId = docIdParam === null ? null : parseInteger(docIdParam, 0);
  if (docIdParam !== null && docId === null) return fail(EVAL_SAMPLES_ERRORS.docId);
  if (docId !== null && (offsetParam !== null || filterParam !== null)) {
    return fail(EVAL_SAMPLES_ERRORS.docIdWithWindow);
  }
  return { evalResultId, filter: filter as PublishedEvalSampleFilter, offset, limit, docId };
}

/**
 * GET /api/v1/evaluations/{evalResultId}/samples?filter=all|passed|failed&offset=0&limit=100&docId=N
 *
 * Published per-question drill-down for one stored `eval_results` row (the `id` of
 * `/api/v1/evaluations`): prompt, target, response, few-shot demonstrations, pass/fail and
 * per-sample metrics, ordered by docId. `docId` returns the page that contains that sample.
 * Reads stored samples only; live workflow artifacts (unofficial runs) stay on the page-owned
 * `/api/v1/eval-samples-live`. 404 when the id has no stored samples or `docId` is not one of them.
 */
export async function GET(
  request: Request,
  { params }: { params: Promise<{ evalResultId: string }> },
): Promise<Response> {
  const { evalResultId: rawId } = await params;
  const parsed = parseRequest(rawId, new URL(request.url).searchParams);
  if ('error' in parsed) return parsed.error;
  const { evalResultId, limit, docId } = parsed;
  try {
    let { filter, offset } = parsed;
    if (docId !== null) {
      const sampleOffset = await getCachedEvalSampleOffset(evalResultId, docId);
      if (sampleOffset === null) return publicApiError(PUBLIC_API_ERRORS.notFound, 404);
      filter = 'all';
      offset = Math.floor(sampleOffset / limit) * limit;
    }
    const page = await getCachedEvalSamplesPage(evalResultId, filter, offset, limit);
    if (page.total === 0 && page.passedTotal === 0 && page.failedTotal === 0) {
      // Under filter=passed|failed a zero count can still hide samples with no pass/fail
      // verdict; an unfiltered count decides whether the id has any stored samples.
      const any =
        filter === 'all' ? page : await getCachedEvalSamplesPage(evalResultId, 'all', 0, 1);
      if (any.total === 0) return publicApiError(PUBLIC_API_ERRORS.notFound, 404);
    }
    const body: PublishedEvalSamplesResponse = {
      apiVersion: 'v1',
      evalResultId,
      filter,
      docId,
      offset,
      limit,
      total: page.total,
      passedTotal: page.passedTotal,
      failedTotal: page.failedTotal,
      nextOffset: offset + limit < page.total ? offset + limit : null,
      samples: page.samples,
    };
    return cachedJson(request, body);
  } catch (error) {
    console.error('Error fetching published eval samples:', error);
    return publicApiError(PUBLIC_API_ERRORS.internal, 500);
  }
}
