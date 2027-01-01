/**
 * Correct SGLang AgentX `kv_cache_pool_tokens` values that the retired
 * benchmark-job producer miscounted.
 *
 *   --plan plan.json [--run-id <id>]  recount through DATABASE_READONLY_URL, save the changes
 *   --apply plan.json [--yes]         write exactly that plan through DATABASE_WRITE_URL
 *   --restore plan.json [--yes]       put the plan's previous values back
 */
import { readFile, writeFile } from 'node:fs/promises';
import { parseArgs } from 'node:util';

import { hasNoSslFlag } from './cli-utils.js';
import { readAgentxWorkerLogs } from './etl/agentx-server-metrics/db.js';
import { capacityEngine } from './etl/agentx-server-metrics/index.js';
import {
  kvCorrection,
  scrapedPools,
  writeKvChanges,
  type KvChange,
} from './etl/agentx-server-metrics/kv-correction.js';
import { createAdminSql } from './etl/db-utils.js';
import { confirmProceed, runBackfillMain } from './lib/backfill-runner.js';

const { values: args } = parseArgs({
  options: {
    plan: { type: 'string' },
    apply: { type: 'string' },
    restore: { type: 'string' },
    'run-id': { type: 'string' },
    yes: { type: 'boolean', short: 'y' },
    'no-ssl': { type: 'boolean' },
  },
});
if ([args.plan, args.apply, args.restore].filter(Boolean).length !== 1) {
  throw new Error('Pass exactly one of --plan, --apply or --restore with a file path');
}

const CONNECTIONS = 4;
const BATCH = 25;
const sql = createAdminSql({
  readonly: Boolean(args.plan),
  noSsl: hasNoSslFlag(),
  max: CONNECTIONS,
  onnotice: () => {},
});

type Candidate = Omit<KvChange, 'after'> & {
  trace_replay_id: string;
  framework: string;
  disagg: boolean;
  point: string;
};

async function plan(path: string): Promise<void> {
  const runId = args['run-id'] ?? null;
  const rows = await sql<Candidate[]>`
    select br.id, br.config_id, br.server_log_id, br.trace_replay_id, c.framework, c.disagg,
      (br.metrics->>'kv_cache_pool_tokens')::float8 as before,
      concat_ws(' ', c.model, c.hardware, c.framework, case when c.disagg then 'disagg' end) as point
    from benchmark_results br
    join configs c on c.id = br.config_id
    join latest_workflow_runs wr on wr.id = br.workflow_run_id
    where br.benchmark_type = 'agentic_traces' and br.server_log_id is not null
      and br.trace_replay_id is not null
      and jsonb_typeof(br.metrics->'kv_cache_pool_tokens') = 'number'
      and (${runId}::bigint is null or wr.github_run_id = ${runId}::bigint)
    order by br.server_log_id, br.id
  `;
  const candidates = rows.filter((row) => capacityEngine(row.framework) === 'sglang');
  const changes: (KvChange & { cause: string; point: string })[] = [];
  const unproven: string[] = [];
  let confirmed = 0;

  const recount = async (batch: Candidate[]) => {
    const suspects = new Map<string, { row: Candidate; pools: ReturnType<typeof scrapedPools> }>();
    for (const row of batch) {
      const [trace] = await sql<{ csv: Uint8Array | null }[]>`
        select server_metrics_csv as csv from agentic_trace_replay where id = ${row.trace_replay_id}`;
      const pools = scrapedPools(new TextDecoder().decode(trace?.csv ?? new Uint8Array()));
      // The scrape already confirms this headline, so skip its large logs.
      if (!row.disagg && pools.engines === row.before) {
        confirmed++;
        continue;
      }
      suspects.set(row.id, { row, pools });
    }
    const corrections = await readAgentxWorkerLogs(
      sql,
      [...suspects.keys()].map(Number),
      (config, logs) => {
        const { row, pools } = suspects.get(config.id)!;
        return kvCorrection(config, logs, pools, row.before);
      },
    );
    for (const { row } of suspects.values()) {
      const correction = corrections.get(Number(row.id));
      if (!correction) continue;
      const { after, cause } = correction;
      const { id, config_id, server_log_id, before, point } = row;
      if (cause) changes.push({ id, config_id, server_log_id, before, after, cause, point });
      else unproven.push(`${id}: ${before}, logs give ${after}`);
    }
  };
  let next = 0;
  await Promise.all(
    Array.from({ length: CONNECTIONS }, async () => {
      while (next < candidates.length) {
        const start = next;
        next += BATCH;
        await recount(candidates.slice(start, start + BATCH));
      }
    }),
  );

  changes.sort((a, b) => Number(a.id) - Number(b.id));
  await writeFile(path, `${JSON.stringify(changes, null, 1)}\n`, { flag: 'wx' });
  const counts = new Map<string, number>();
  for (const { cause, point } of changes) {
    for (const key of [cause, `  ${point}`]) counts.set(key, (counts.get(key) ?? 0) + 1);
  }
  for (const [key, count] of counts) console.log(`${count}\t${key}`);
  console.log(`\n${candidates.length} row(s) checked, ${changes.length} to correct -> ${path}`);
  console.log(`${confirmed} confirmed by the scrape without reading logs`);
  console.log(`${unproven.length} mismatch(es) left alone for lack of proof`);
  for (const line of unproven) console.log(`  ${line}`);
}

async function write(path: string, restore: boolean): Promise<void> {
  const planned = JSON.parse(await readFile(path, 'utf8')) as KvChange[];
  const changes = restore
    ? planned.map((change) => ({ ...change, before: change.after, after: change.before }))
    : planned;
  if (!(await confirmProceed(`${changes.length} row(s) to ${restore ? 'restore' : 'correct'}.`)))
    return;
  await writeKvChanges(sql, changes);
  console.log(`${changes.length} row(s) written. Then run the Cache Refresh workflow.`);
}

runBackfillMain('backfill-agentx-kv-capacity', sql, () =>
  args.plan ? plan(args.plan) : write((args.apply ?? args.restore)!, Boolean(args.restore)),
);
