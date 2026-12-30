/**
 * Rescales stored agentic disaggregated rows from per-total-chip input and output
 * throughput to the per-pool basis the rest of the data uses (input per prefill
 * chip, output per decode chip). Non-destructive: each row keeps its original
 * values as `input_tput_per_total_gpu` / `output_tput_per_total_gpu`. Rows already
 * rescaled or per pool are left alone, so the script is safe to rerun.
 */
import { hasNoSslFlag } from './cli-utils.js';
import { createAdminSql, type Sql } from './etl/db-utils.js';
import {
  isPerTotalAgenticCandidate,
  perPoolThroughputPatch,
  type PerPoolThroughputPatch,
} from './etl/disagg-throughput.js';
import { confirmProceed, jsonbParam, runBackfillMain } from './lib/backfill-runner.js';

interface CandidateRow {
  id: number;
  revision: string;
  benchmark_type: string;
  metrics: Record<string, unknown>;
  disagg: boolean;
  num_prefill_gpu: number;
  num_decode_gpu: number;
  prefill_num_workers: number;
  decode_num_workers: number;
}

async function readPatches(
  sql: Sql,
  ids: number[] | null,
): Promise<{ rows: CandidateRow[]; patches: Patch[] }> {
  const rows = await sql<CandidateRow[]>`
    select br.id, br.xmin::text as revision, br.benchmark_type, br.metrics, c.disagg,
      c.num_prefill_gpu, c.num_decode_gpu, c.prefill_num_workers, c.decode_num_workers
    from benchmark_results br
    join configs c on c.id = br.config_id
    where br.benchmark_type = 'agentic_traces'
      and c.disagg
      and (${ids === null} or br.id = any(${ids ?? []}::bigint[]))
    order by br.id
  `;
  const patches = rows.flatMap((row) => {
    if (!isPerTotalAgenticCandidate(row)) return [];
    const patch = perPoolThroughputPatch(row.metrics, row.num_prefill_gpu, row.num_decode_gpu);
    return patch ? [{ id: Number(row.id), revision: row.revision, patch }] : [];
  });
  return { rows, patches };
}

interface Patch {
  id: number;
  revision: string;
  patch: PerPoolThroughputPatch;
}

/** Writes each patch only onto the row version it was computed from; returns the ids that moved. */
function writePatches(sql: Sql, patches: Patch[]): Promise<number[]> {
  return sql.begin(async (tx) => {
    const missed: number[] = [];
    for (const { id, revision, patch } of patches) {
      const updated = await tx`
        update benchmark_results
        set metrics = metrics || ${jsonbParam(sql, patch)}
        where id = ${id} and xmin::text = ${revision}
        returning id
      `;
      if (updated.length === 0) missed.push(id);
    }
    return missed;
  });
}

export async function rescaleAgenticDisaggThroughput(
  sql: Sql,
  confirm: (label: string) => Promise<boolean> = confirmProceed,
): Promise<void> {
  const { rows, patches: initial } = await readPatches(sql, null);
  console.log(
    `  ${rows.length} agentic disaggregated row(s), ${initial.length} still per total chip`,
  );
  if (initial.length === 0) {
    console.log('\n  Nothing to do — all rows up to date.');
    return;
  }
  if (!(await confirm(`${initial.length} row(s) to rescale.`))) return;

  let patches = initial;
  let rescaled = 0;
  for (let attempt = 1; patches.length > 0; attempt++) {
    if (attempt > 3) throw new Error(`${patches.length} row(s) kept changing during the rescale`);
    const missed = await writePatches(sql, patches);
    rescaled += patches.length - missed.length;
    if (missed.length === 0) break;
    ({ patches } = await readPatches(sql, missed));
  }
  console.log(`  Rescaled ${rescaled} row(s).`);
  console.log(
    '  Invalidate the API cache after the backfill: bun run admin:cache:invalidate <origin> --immediate',
  );
}

if (import.meta.main) {
  const sql = createAdminSql({ noSsl: hasNoSslFlag(), max: 1, onnotice: () => {} });
  runBackfillMain('backfill-agentic-disagg-throughput', sql, async () => {
    console.log('=== backfill-agentic-disagg-throughput ===');
    await rescaleAgenticDisaggThroughput(sql);
  });
}
