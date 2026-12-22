// Recount SGLang AgentX KV capacity from stored worker logs. Before the parser counted
// pipeline stages that log only a PP tag as one engine, it summed one pool per stage.
// The default dry run reads through DATABASE_READONLY_URL; --apply writes through
// DATABASE_WRITE_URL and lowers only the values that the recount shows were inflated.
import { hasNoSslFlag } from './cli-utils.js';
import { readAgentxKvCapacity } from './etl/agentx-server-metrics/db.js';
import { AGENTX_KV_METRIC_KEYS, capacityEngine } from './etl/agentx-server-metrics/index.js';
import { createAdminSql } from './etl/db-utils.js';
import { confirmProceed, parseRunIdFlag, runBackfillMain } from './lib/backfill-runner.js';

type KvKey = (typeof AGENTX_KV_METRIC_KEYS)[number];
type Pools = Partial<Record<KvKey, number>>;

const apply = process.argv.includes('--apply');
const runId = parseRunIdFlag() ?? null;
const sql = createAdminSql({ readonly: !apply, noSsl: hasNoSslFlag(), max: 1, onnotice: () => {} });
const BATCH = 100;

async function main(): Promise<void> {
  const mode = apply ? 'apply' : 'dry run';
  console.log(`=== backfill-agentx-kv-capacity: ${runId ?? 'all runs'} (${mode}) ===`);
  const rows = await sql<{ id: string; framework: string; stored: Pools }[]>`
    select br.id, c.framework, (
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

  const changes: { id: number; before: Pools; after: Pools }[] = [];
  for (let start = 0; start < candidates.length; start += BATCH) {
    const batch = candidates.slice(start, start + BATCH);
    const recounted = await readAgentxKvCapacity(
      sql,
      batch.map((row) => Number(row.id)),
    );
    for (const row of batch) {
      const id = Number(row.id);
      const before: Pools = {};
      const after: Pools = {};
      for (const key of AGENTX_KV_METRIC_KEYS) {
        const stored = row.stored[key];
        const logged = recounted.get(id)?.[key];
        if (stored === undefined || logged === undefined || logged === stored) continue;
        // The stage bug only inflates, so a higher or new value has another cause.
        if (logged > stored) {
          console.log(`  id=${id}: ${key} left at ${stored}; the logs now give ${logged}`);
          continue;
        }
        before[key] = stored;
        after[key] = logged;
      }
      if (Object.keys(after).length === 0) continue;
      changes.push({ id, before, after });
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
  if (!apply) {
    console.log(`\n  ${changes.length} row(s) would change. Rerun with --apply to write them.`);
    return;
  }
  if (!(await confirmProceed(`${changes.length} row(s) to lower.`))) return;
  let written = 0;
  for (const { id, before, after } of changes) {
    // Skip a row whose capacity changed after the recount read it.
    const updated = await sql`
      update benchmark_results set metrics = metrics || ${sql.json(after)}
      where id = ${id} and metrics @> ${sql.json(before)}
    `;
    written += updated.count;
  }
  console.log(`\n=== ${written} of ${changes.length} row(s) written ===`);
  console.log('  Invalidate the API cache: bun run admin:cache:invalidate <origin> --immediate');
  if (written !== changes.length) process.exitCode = 1;
}

runBackfillMain('backfill-agentx-kv-capacity', sql, main);
