import type { NextRequest } from 'next/server';

import { FIXTURES_MODE } from '@semianalysisai/inferencex-db/connection';

import type { WorkflowChangelogDate } from '@/lib/api/api';
import { cachedJson } from '@/lib/cache/api-cache';
import { PUBLIC_API_ERRORS, publicApiError } from '@/lib/api/public-api-errors';
import {
  fixtureWorkflowChangelogDates,
  getCachedWorkflowChangelogs,
} from '@/lib/api/workflow-changelog-range';

export const dynamic = 'force-dynamic';

const DATE_RE = /^\d{4}-\d{2}-\d{2}$/u;

/** The published per-date shape: the workflow-info row types, without per-date configs. */
function publicDate(entry: WorkflowChangelogDate): WorkflowChangelogDate {
  return {
    date: entry.date,
    runs: entry.runs,
    changelogs: entry.changelogs,
    runConfigs: entry.runConfigs,
  };
}

/**
 * GET /api/v1/workflow-info/changelogs?from=YYYY-MM-DD&to=YYYY-MM-DD
 *
 * Every date in the inclusive range with at least one changelog entry, ascending, with
 * that date's runs, changelogs and per-run configuration coverage: the markers the
 * comparison and historical charts draw, in one request instead of one per date.
 */
export async function GET(request: NextRequest) {
  const params = request.nextUrl.searchParams;
  const from = params.get('from') ?? '';
  const to = params.get('to') ?? '';
  const benchmarkType =
    params.get('benchmarkType') === 'agentic_traces' ? 'agentic_traces' : undefined;
  if (!DATE_RE.test(from) || !DATE_RE.test(to)) {
    return publicApiError(PUBLIC_API_ERRORS.invalidDate, 400);
  }
  if (from > to) return publicApiError(PUBLIC_API_ERRORS.invalidDateRange, 400);

  try {
    const range = FIXTURES_MODE
      ? { dates: fixtureWorkflowChangelogDates(from, to) }
      : await getCachedWorkflowChangelogs(from, to, benchmarkType);
    const dates = range.dates;
    return cachedJson(request, { from, to, dates: dates.map(publicDate) });
  } catch (error) {
    console.error('Error fetching workflow changelog range:', error);
    return publicApiError(PUBLIC_API_ERRORS.internal, 500);
  }
}
