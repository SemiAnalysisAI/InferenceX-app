import type { DbClient } from '../connection.js';
import type { RunIdentity } from './across-dbs.js';

export interface SubmissionSummaryRow {
  model: string;
  hardware: string;
  framework: string;
  precision: string;
  spec_method: string;
  disagg: boolean;
  is_multinode: boolean;
  num_prefill_gpu: number;
  num_decode_gpu: number;
  prefill_tp: number;
  prefill_ep: number;
  decode_tp: number;
  decode_ep: number;
  date: string;
  total_datapoints: number;
  distinct_sequences: number;
  /** Scenario keys of the measured workloads, such as `8k/1k` or `agentic-traces`. */
  scenarios: string[];
  distinct_concurrencies: number;
  max_concurrency: number;
  image: string | null;
}

export interface SubmissionVolumeRow {
  date: string;
  hardware: string;
  datapoints: number;
}

/** One run's submissions of a config on a date. mergeSubmissionSummaries adds the runs up. */
export interface SubmissionSummaryRunRow
  extends
    Omit<SubmissionSummaryRow, 'distinct_sequences' | 'scenarios' | 'distinct_concurrencies'>,
    RunIdentity {
  /** `benchmark_type/isl/osl` per distinct sequence, without lengths for AgentX. */
  sequences: string[];
  concurrencies: number[];
}

export interface SubmissionVolumeRunRow extends SubmissionVolumeRow, RunIdentity {}

/** Get per-run config submissions (one row per config × date × run).
 *  Uses benchmark_results with error/workflow filters to include full history. */
export async function getSubmissionSummary(sql: DbClient): Promise<SubmissionSummaryRunRow[]> {
  const rows = await sql`
    SELECT
      c.model,
      c.hardware,
      c.framework,
      c.precision,
      c.spec_method,
      c.disagg,
      c.is_multinode,
      c.num_prefill_gpu,
      c.num_decode_gpu,
      c.prefill_tp,
      c.prefill_ep,
      c.decode_tp,
      c.decode_ep,
      br.date::text,
      wr.github_run_id,
      wr.run_attempt,
      COUNT(*)::int AS total_datapoints,
      ARRAY_AGG(DISTINCT CONCAT_WS('/', br.benchmark_type, br.isl, br.osl)) AS sequences,
      ARRAY_AGG(DISTINCT br.conc) AS concurrencies,
      MAX(br.conc)::int AS max_concurrency,
      (ARRAY_AGG(br.image) FILTER (WHERE br.image IS NOT NULL))[1] AS image
    FROM benchmark_results br
    JOIN configs c ON c.id = br.config_id
    JOIN latest_workflow_runs wr ON wr.id = br.workflow_run_id
    WHERE br.error IS NULL
    GROUP BY c.model, c.hardware, c.framework, c.precision, c.spec_method, c.disagg, c.is_multinode, c.num_prefill_gpu, c.num_decode_gpu, c.prefill_tp, c.prefill_ep, c.decode_tp, c.decode_ep, br.date, wr.github_run_id, wr.run_attempt
  `;
  return rows as unknown as SubmissionSummaryRunRow[];
}

/** Get daily datapoint counts by hardware and run for volume charts.
 *  Uses benchmark_results with error/workflow filters to include full history. */
export async function getSubmissionVolume(sql: DbClient): Promise<SubmissionVolumeRunRow[]> {
  const rows = await sql`
    SELECT
      br.date::text,
      c.hardware,
      wr.github_run_id,
      wr.run_attempt,
      COUNT(*)::int AS datapoints
    FROM benchmark_results br
    JOIN configs c ON c.id = br.config_id
    JOIN latest_workflow_runs wr ON wr.id = br.workflow_run_id
    WHERE br.error IS NULL
    GROUP BY br.date, c.hardware, wr.github_run_id, wr.run_attempt
  `;
  return rows as unknown as SubmissionVolumeRunRow[];
}
