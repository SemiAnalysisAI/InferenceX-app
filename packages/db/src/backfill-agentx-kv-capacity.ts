// Recount SGLang AgentX KV capacity from stored worker logs. Before the parser counted
// pipeline stages that log only a PP tag as one engine, it summed one pool per stage.
// The default dry run reads through DATABASE_READONLY_URL; --apply writes through
// DATABASE_WRITE_URL only for verified PP duplicates.
import { hasNoSslFlag } from './cli-utils.js';
import { readAgentxWorkerLogs } from './etl/agentx-server-metrics/db.js';
import { AGENTX_KV_METRIC_KEYS, capacityEngine } from './etl/agentx-server-metrics/index.js';
import { ppCorrection, type Pools } from './etl/agentx-server-metrics/pp-backfill.js';
import { createAdminSql } from './etl/db-utils.js';
import { confirmProceed, parseRunIdFlag, runBackfillMain } from './lib/backfill-runner.js';

type KvKey = (typeof AGENTX_KV_METRIC_KEYS)[number];
interface Candidate {
  id: string;
  config_id: string;
  server_log_id: string;
  framework: string;
  topology: string;
  stored: Pools;
}

const apply = process.argv.includes('--apply');
const runId = parseRunIdFlag() ?? null;
const sql = createAdminSql({ readonly: !apply, noSsl: hasNoSslFlag(), max: 1, onnotice: () => {} });
const BATCH = 100;

async function main(): Promise<void> {
  const mode = apply ? 'apply' : 'dry run';
  console.log(`=== backfill-agentx-kv-capacity: ${runId ?? 'all runs'} (${mode}) ===`);
  const rows = await sql<Candidate[]>`
    select br.id, br.config_id, br.server_log_id, c.framework,
      format('%s | %s | %s | %s | multinode=%s | P=%s/%s/%s/%s/%s D=%s/%s/%s/%s/%s',
        c.model, c.hardware, c.framework, case when c.disagg then 'disagg' else 'agg' end,
        c.is_multinode, c.prefill_tp, c.prefill_ep, c.prefill_dp_attention,
        c.prefill_num_workers, c.num_prefill_gpu, c.decode_tp, c.decode_ep,
        c.decode_dp_attention, c.decode_num_workers, c.num_decode_gpu) as topology, (
      select coalesce(jsonb_object_agg(key, value), '{}')
      from jsonb_each(br.metrics)
      where key = any(${[...AGENTX_KV_METRIC_KEYS]}) and jsonb_typeof(value) = 'number'
    ) as stored
    from benchmark_results br
    join configs c on c.id = br.config_id
    join latest_workflow_runs wr on wr.id = br.workflow_run_id
    where br.benchmark_type = 'agentic_traces' and br.server_log_id is not null
      and (${runId}::bigint is null or wr.github_run_id = ${runId}::bigint)
    order by br.id
  `;
  const candidates = rows.filter((row) => capacityEngine(row.framework) === 'sglang');
  console.log(`  ${candidates.length} SGLang AgentX row(s) with stored worker logs`);

  const changes: { row: Candidate; before: Pools; after: Pools }[] = [];
  const counts = new Map<string, number>();
  for (let start = 0; start < candidates.length; start += BATCH) {
    const batch = candidates.slice(start, start + BATCH);
    const byId = new Map(batch.map((row) => [String(row.id), row]));
    const recounted = await readAgentxWorkerLogs(
      sql,
      batch.map((row) => Number(row.id)),
      (config, logs) => {
        const row = byId.get(String(config.id));
        if (
          !row ||
          row.server_log_id !== config.server_log_id ||
          row.config_id !== config.config_id
        ) {
          return null;
        }
        return ppCorrection(config, logs, row.stored);
      },
    );
    for (const row of batch) {
      const id = Number(row.id);
      const change = recounted.get(id);
      if (!change) continue;
      const { before, after, stages } = change;
      changes.push({ row, before, after });
      const group = `${row.topology} | PP ranks=${JSON.stringify(stages)}`;
      counts.set(group, (counts.get(group) ?? 0) + 1);
      const diff = Object.keys(after).map(
        (key) => `${key} ${before[key as KvKey]} -> ${after[key as KvKey]}`,
      );
      console.log(`  id=${id}: ${diff.join(', ')}`);
    }
  }

  if (changes.length === 0) {
    console.log('\n  Nothing to lower.');
    return;
  }
  console.log(
    '\nPoints | model | hardware | framework | mode | multinode | P/D=TP/EP/DP-attn/workers/GPUs | observed PP',
  );
  for (const [group, count] of [...counts].sort(([a], [b]) => a.localeCompare(b))) {
    console.log(`${count} | ${group}`);
  }
  if (!apply) {
    console.log(`\n  ${changes.length} row(s) would change. Rerun with --apply to write them.`);
    return;
  }
  if (!(await confirmProceed(`${changes.length} row(s) to lower.`))) return;
  let written = 0;
  for (const { row, before, after } of changes) {
    // Skip a row whose capacity changed after the recount read it.
    const updated = await sql`
      update benchmark_results set metrics = metrics || ${sql.json(after)}
      where id = ${row.id} and config_id = ${row.config_id} and server_log_id = ${row.server_log_id}
        and metrics @> ${sql.json(before)}
    `;
    written += updated.count;
  }
  console.log(`\n=== ${written} of ${changes.length} row(s) written ===`);
  console.log('  Invalidate the API cache: bun run admin:cache:invalidate <origin> --immediate');
  if (written !== changes.length) process.exitCode = 1;
}

runBackfillMain('backfill-agentx-kv-capacity', sql, main);
