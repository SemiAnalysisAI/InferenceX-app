import {
  CPU_SIDE_POWER_METRIC_KEYS,
  MEASURED_POWER_METRIC_KEYS,
} from '@semianalysisai/inferencex-constants';
import type { ISql } from 'postgres';
import { benchmarkPointIngestKey } from './benchmark-ingest';
import type { BenchmarkParams } from './benchmark-mapper';
import { benchmarkPointKey } from './retry-copies';
import { isBenchmarkPointPurged, isRunAttemptPurged, planBenchmarkPoint } from './run-overrides';

const gpuWatts = [...MEASURED_POWER_METRIC_KEYS].filter(
  (key) => key.endsWith('_power_w') && !CPU_SIDE_POWER_METRIC_KEYS.has(key),
);

type StoredPoint = Parameters<typeof benchmarkPointIngestKey>[0] & {
  attempt: number;
  validPower: boolean;
  measuredWatts: string[];
  powerV2: boolean;
};

/** A new workflow_runs row hides the previous attempt, even for an empty retry. */
export async function assertRetryCoverage(
  sql: ISql,
  run: { githubRunId: number; runAttempt: number },
  files: readonly { path: string; rows: readonly BenchmarkParams[] }[],
  hasUnknownJob: boolean,
  withheldKeys: ReadonlySet<string>,
  findConfigId: (config: BenchmarkParams['config']) => number | undefined,
): Promise<void> {
  const prior = await sql<StoredPoint[]>`
    select w.run_attempt as attempt, b.config_id as "configId", b.benchmark_type as "benchmarkType",
      b.isl, b.osl, b.conc, b.offload_mode as "offloadMode", b.recipe_fingerprint as "recipeFingerprint",
      b.metrics @> '{"power_valid":1}' as "validPower",
      b.metrics @> '{"power_valid":1,"power_metric_schema_version":2}' as "powerV2",
      array(select k from unnest(${gpuWatts}::text[]) as k
        where not (b.metrics @> '{"power_valid":0}') and
          jsonb_typeof(b.metrics->k) = 'number' and b.metrics->k > '0'::jsonb) as "measuredWatts"
    from latest_workflow_runs w join benchmark_results b on b.workflow_run_id = w.id
    where w.github_run_id = ${run.githubRunId} and w.run_attempt < ${run.runAttempt}
      and b.error is null`;
  if (prior.length === 0 || isRunAttemptPurged(run.githubRunId, prior[0].attempt)) return;
  const replacements = new Map<string, BenchmarkParams['metrics']>();
  const seen = new Map<string, string>();
  for (const file of files) {
    if (hasUnknownJob && !file.path.startsWith('bmk_')) continue;
    for (const row of file.rows) {
      // A duplicate cannot prove that a withheld job was repaired.
      if (withheldKeys.has(benchmarkPointKey(row))) continue;
      // A backfill can match the source settings before the source config has an ID.
      const configId = findConfigId(row.config) ?? -1;
      const plan = planBenchmarkPoint(run, { ...row, configId }, seen);
      if (plan.kind === 'purged') continue;
      const target = findConfigId(plan.point.config);
      if (target !== undefined) {
        const key = benchmarkPointIngestKey({ ...plan.point, configId: target });
        replacements.set(key, plan.point.metrics); // Last eligible row wins in the upsert.
      }
    }
  }
  for (const point of prior) {
    if (isBenchmarkPointPurged(run.githubRunId, point.attempt, point)) continue;
    const key = benchmarkPointIngestKey(point);
    const next = replacements.get(key);
    if (
      !next ||
      (point.validPower && next.power_valid !== 1) ||
      (point.powerV2 && next.power_metric_schema_version !== 2) ||
      point.measuredWatts.some((field) => !Number.isFinite(next[field]) || next[field] <= 0)
    ) {
      throw new Error(
        `Run ${run.githubRunId} attempt ${run.runAttempt} would hide ${next ? 'measured power' : 'a benchmark point'} from attempt ${point.attempt}. Retry with the complete set. Missing or unverified key ${key}`,
      );
    }
  }
}
