import type { DbClient } from '../connection';

/** The DB model key of one benchmark point, or null when the id is unknown. */
export async function getBenchmarkModel(
  sql: DbClient,
  benchmarkResultId: number,
): Promise<string | null> {
  const [row] = await sql`
    select c.model
    from benchmark_results br
    join configs c on c.id = br.config_id
    where br.id = ${benchmarkResultId}
  `;
  return typeof row?.model === 'string' ? row.model : null;
}
