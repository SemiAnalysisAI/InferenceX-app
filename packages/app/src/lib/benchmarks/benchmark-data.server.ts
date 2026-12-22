import { FIXTURES_MODE } from '@semianalysisai/inferencex-db/connection';
import type { BenchmarkRow } from '@semianalysisai/inferencex-db/queries/benchmarks';

import { agenticWorkflowMetadataOnly } from '@/lib/benchmarks/agentic-workflow-metadata';
import { getCachedBenchmarks as getCachedLatestBenchmarks } from '@/lib/benchmarks/benchmark-query-cache.server';
import { keepLatestReleaseRunPerLine } from '@/lib/benchmarks/benchmark-run-selection';
import { loadFixture } from '@/lib/testing/test-fixtures';

/** The latest snapshot the dashboard draws for a model: each line's latest run across interchangeable releases. */
export async function getCachedBenchmarks(dbModelKeys: string[]): Promise<BenchmarkRow[]> {
  if (FIXTURES_MODE) return loadFixture<BenchmarkRow[]>('benchmarks');
  return keepLatestReleaseRunPerLine(
    agenticWorkflowMetadataOnly(await getCachedLatestBenchmarks(dbModelKeys)),
  );
}

export async function getCachedBenchmarksAsOf(
  dbModelKeys: string[],
  date: string,
): Promise<BenchmarkRow[]> {
  if (FIXTURES_MODE) return loadFixture<BenchmarkRow[]>('benchmarks');
  return keepLatestReleaseRunPerLine(
    agenticWorkflowMetadataOnly(await getCachedLatestBenchmarks(dbModelKeys, date)),
  );
}
