import type { DbClient } from '../connection.js';
import type { RunIdentity } from './across-dbs.js';

export interface ReliabilityRow {
  hardware: string;
  date: string;
  n_success: number;
  total: number;
}

/** Get all run_stats rows for reliability aggregation (latest attempt only). */
export async function getReliabilityStats(
  sql: DbClient,
): Promise<(ReliabilityRow & RunIdentity)[]> {
  const rows = await sql`
    SELECT rs.hardware, rs.date::text, rs.n_success, rs.total, wr.github_run_id, wr.run_attempt
    FROM run_stats rs
    JOIN latest_workflow_runs wr ON wr.id = rs.workflow_run_id
    ORDER BY rs.date DESC
  `;
  return rows as unknown as (ReliabilityRow & RunIdentity)[];
}
