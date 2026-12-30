import { publicPreviewRow } from '@/lib/benchmarks/partner-preview';
import type { NextRequest } from 'next/server';

import { islOslToScenario } from '@semianalysisai/inferencex-constants';
import { FIXTURES_MODE } from '@semianalysisai/inferencex-db/connection';

import { cachedJson } from '@/lib/cache/api-cache';
import { toCalculatorBenchmarkRows } from '@/lib/benchmarks/benchmark-api-view';
import {
  getCachedAgenticBenchmarkHistory,
  getCachedBenchmarkHistory,
} from '@/lib/benchmarks/benchmark-query-cache.server';
import { PUBLIC_API_ERRORS, publicApiError } from '@/lib/api/public-api-errors';
import { loadFixture } from '@/lib/testing/test-fixtures';
import { resolveModelName } from '@/lib/catalog/model-name-resolver';
import { UNKNOWN_MODEL_DETAIL } from '@/lib/benchmarks/benchmark-request-params';
import { agenticWorkflowMetadataOnly } from '@/lib/benchmarks/agentic-workflow-metadata';

export const dynamic = 'force-dynamic';

/**
 * Trim a history response to the calculator's metric allowlist.
 *
 * Opt-in only. `CALCULATOR_METRIC_KEYS` excludes the measured-power metrics
 * (`measured_avg_power_w`, `joules_per_output_token`, …) that Historical Trends
 * plots, so applying this to every history response would silently blank those
 * charts. The sequence is derived from the route's own isl/osl rather than
 * taken as a parameter, so the two can never disagree.
 *
 * Agentic requests carry no isl/osl and so have no sequence to key on. Those
 * responses pass through untrimmed rather than guessing a sequence — the trim is
 * a payload optimisation, and the agentic payload is a fraction of a fixed one.
 * The calculator's lifecycle section consumes them either way.
 */
function applyCalculatorView<
  T extends {
    benchmark_type: string;
    isl: number | null;
    osl: number | null;
    metrics: Record<string, unknown>;
  },
>(rows: T[], isl: number | null, osl: number | null): T[] {
  if (isl === null || osl === null) return rows;
  const sequence = islOslToScenario(isl, osl);
  if (!sequence) return rows;
  return toCalculatorBenchmarkRows(rows, sequence);
}

export async function GET(request: NextRequest) {
  const model = request.nextUrl.searchParams.get('model') ?? '';
  const rawIsl = request.nextUrl.searchParams.get('isl');
  const rawOsl = request.nextUrl.searchParams.get('osl');
  const benchmarkType = request.nextUrl.searchParams.get('benchmarkType') ?? undefined;
  const isl = rawIsl === null ? null : Number(rawIsl);
  const osl = rawOsl === null ? null : Number(rawOsl);
  const isAgentic = benchmarkType === 'agentic_traces';
  const calculatorView = request.nextUrl.searchParams.get('view') === 'calculator';

  if (!model) {
    return publicApiError(PUBLIC_API_ERRORS.benchmarkHistoryParameters, 400);
  }
  if (!isAgentic && (!isl || !osl)) {
    return publicApiError(PUBLIC_API_ERRORS.benchmarkHistoryParameters, 400);
  }
  if (FIXTURES_MODE) {
    const fixture = loadFixture('benchmarks-history');
    return cachedJson(
      request,
      calculatorView && Array.isArray(fixture) ? applyCalculatorView(fixture, isl, osl) : fixture,
    );
  }

  try {
    const resolved = resolveModelName(model);
    if (!resolved) {
      return publicApiError(PUBLIC_API_ERRORS.unknownModel, 400, UNKNOWN_MODEL_DETAIL);
    }
    const modelKeys = [...resolved.dbModelKeys];
    const rows = isAgentic
      ? await getCachedAgenticBenchmarkHistory(modelKeys)
      : await getCachedBenchmarkHistory(modelKeys, isl!, osl!);
    // Both trims run after the cache, so every view shares one cached query.
    const trimmed = agenticWorkflowMetadataOnly(rows);
    return cachedJson(
      request,
      (calculatorView ? applyCalculatorView(trimmed, isl, osl) : trimmed).map(publicPreviewRow),
    );
  } catch (error) {
    console.error('Error fetching benchmark history:', error);
    return publicApiError(PUBLIC_API_ERRORS.internal, 500);
  }
}
