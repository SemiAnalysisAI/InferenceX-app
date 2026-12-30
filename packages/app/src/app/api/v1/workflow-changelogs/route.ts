import type { NextRequest } from 'next/server';

import { FIXTURES_MODE } from '@semianalysisai/inferencex-db/connection';

import { cachedJson } from '@/lib/cache/api-cache';
import { PUBLIC_API_ERRORS, publicApiError } from '@/lib/api/public-api-errors';
import {
  fixtureWorkflowChangelogDates,
  getCachedWorkflowChangelogs,
} from '@/lib/api/workflow-changelog-range';

export const dynamic = 'force-dynamic';

const DATE_RE = /^\d{4}-\d{2}-\d{2}$/u;

export async function GET(request: NextRequest) {
  const params = request.nextUrl.searchParams;
  const from = params.get('from') ?? '';
  const to = params.get('to') ?? '';
  const benchmarkType =
    params.get('benchmarkType') === 'agentic_traces' ? 'agentic_traces' : undefined;
  if (!DATE_RE.test(from) || !DATE_RE.test(to)) {
    return publicApiError(PUBLIC_API_ERRORS.invalidDate, 400);
  }
  if (FIXTURES_MODE) return cachedJson(request, { dates: fixtureWorkflowChangelogDates(from, to) });

  try {
    return cachedJson(request, await getCachedWorkflowChangelogs(from, to, benchmarkType));
  } catch (error) {
    console.error('Error fetching workflow changelogs:', error);
    return publicApiError(PUBLIC_API_ERRORS.internal, 500);
  }
}
