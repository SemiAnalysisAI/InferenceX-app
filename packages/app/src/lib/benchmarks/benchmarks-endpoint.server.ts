import { rowInDrafterVariant } from '@semianalysisai/inferencex-constants';
import { FIXTURES_MODE } from '@semianalysisai/inferencex-db/connection';
import type { BenchmarkRow } from '@semianalysisai/inferencex-db/queries/benchmarks';

import { publicApiError } from '@/lib/api/public-api-errors';
import { agenticWorkflowMetadataOnly } from '@/lib/benchmarks/agentic-workflow-metadata';
import { toCalculatorBenchmarkRows } from '@/lib/benchmarks/benchmark-api-view';
import { type BenchmarkApiRow, toBenchmarkApiRows } from '@/lib/benchmarks/benchmark-api-row';
import { filterByPowerValidity } from '@/lib/benchmarks/benchmark-power-validity';
import {
  getCachedBenchmarks,
  getCachedBenchmarksForRun,
  getCachedCalculatorBenchmarks,
} from '@/lib/benchmarks/benchmark-query-cache.server';
import {
  type BenchmarkRequestParams,
  parseBenchmarkRequest,
} from '@/lib/benchmarks/benchmark-request-params';
import { loadFixture } from '@/lib/testing/test-fixtures';

export function parseBenchmarksQuery(params: URLSearchParams): BenchmarkRequestParams | Response {
  const parsed = parseBenchmarkRequest(params);
  return parsed.ok ? parsed.params : publicApiError(parsed.error, 400, parsed.detail);
}

export async function loadBenchmarks(query: BenchmarkRequestParams): Promise<BenchmarkRow[]> {
  const rows = await loadModelBenchmarks(query);
  const { drafter } = query;
  return drafter === null
    ? rows
    : rows.filter((row) => rowInDrafterVariant(drafter, row.spec_method, row.framework));
}

/**
 * The public `/api/v1/benchmarks` body: the stored rows plus the additive
 * dashboard fields (see benchmark-api-row.ts). The compact calculator view
 * keeps its trimmed rows unchanged.
 */
export async function loadBenchmarkApiRows(
  query: BenchmarkRequestParams,
): Promise<BenchmarkRow[] | BenchmarkApiRow[]> {
  const rows = await loadBenchmarks(query);
  return query.view === 'calculator' ? rows : toBenchmarkApiRows(rows);
}

async function loadModelBenchmarks(query: BenchmarkRequestParams): Promise<BenchmarkRow[]> {
  const { dbModelKeys, date, runId, scenario, powerValid } = query;
  if (FIXTURES_MODE) {
    const fixture = loadFixture<BenchmarkRow[]>('benchmarks');
    return query.view === 'calculator'
      ? toCalculatorBenchmarkRows(fixture, scenario)
      : filterByPowerValidity(fixture, powerValid);
  }
  if (query.view === 'calculator') {
    return agenticWorkflowMetadataOnly(
      await getCachedCalculatorBenchmarks(dbModelKeys, scenario, date),
    );
  }
  const rows =
    query.exactRun && runId
      ? await getCachedBenchmarksForRun(dbModelKeys, runId)
      : await getCachedBenchmarks(dbModelKeys, date, query.exact, runId);
  return agenticWorkflowMetadataOnly(filterByPowerValidity(rows, powerValid));
}
