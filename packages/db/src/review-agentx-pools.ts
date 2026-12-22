// One-time review of the pre-migration child. No default connection or production path.
import { strict as assert } from 'node:assert';
import { writeFile } from 'node:fs/promises';
import type { TransactionSql } from 'postgres';
import { deriveAgentxKvCapacity, type KvConfig } from './etl/agentx-server-metrics';
import { createAdminSql } from './etl/db-utils';
import { paritySettings, verifySession } from './review-agentx-parity';

const branch = 'br-dry-hill-aib9iap4';
const endpoint = 'ep-flat-bar-aib3do83';

export function poolSettings() {
  const settings = paritySettings();
  assert.ok(settings.branch === branch && settings.endpoint === endpoint);
  assert.ok(settings.shards === 1 && settings.shard === 0);
  const path = process.env.PARITY_CSV;
  assert.ok(path);
  return { url: settings.url, path, apply: process.env.POOLS_APPLY === '1' };
}

interface Snapshot {
  id: number;
  revision: string;
  trace: string | null;
  trace_revision: string | null;
  config_revision: string;
  config: KvConfig;
  prior: number | null;
  scoped: boolean;
  blocked: boolean;
  csv: Buffer | null;
}

export function planPool(row: Snapshot) {
  const { id, revision, trace, trace_revision, config_revision, config, prior, csv } = row;
  assert.ok(Number.isSafeInteger(id) && id > 0);
  assert.ok(!(id >= 445233 && id <= 445241) && !(id >= 447345 && id <= 447349));
  assert.ok(config.disagg && ['dynamo-trt', 'trt'].includes(config.framework));
  assert.ok(prior === null || Number.isSafeInteger(prior));
  // The snapshot has only unscoped legacy headlines. A second run after
  // applying, or an independent scoped ingest, must not overwrite that work.
  assert.ok(!row.scoped, 'Unexpected scoped pool data');
  const audit = {
    id,
    framework: config.framework,
    dp: config.decodeDpAttn,
    prior,
  };
  if (!csv?.length)
    return {
      ...audit,
      action: 'no_csv',
      decode: undefined,
      prefill: undefined,
      change: undefined,
    } as const;
  assert.ok(!row.blocked && trace && trace_revision, 'Untrusted trace link');
  assert.ok(
    [config.prefillNumWorkers, config.decodeNumWorkers].every(
      (n) => Number.isSafeInteger(n) && n > 0,
    ),
  );
  const { kv_cache_pool_decode_tokens: decode, kv_cache_pool_prefill_tokens: prefill } =
    deriveAgentxKvCapacity(config, [], { scrapeCsv: csv });
  const action = decode ? 'decode' : 'no_decode';
  // A complete prefill leg is useful independently, never as the headline.
  const change =
    decode || prefill || prior !== null
      ? { id, revision, trace, trace_revision, config_revision, decode, prefill }
      : undefined;
  return { ...audit, action, decode, prefill, change } as const;
}

type Plan = ReturnType<typeof planPool>;

export function verifyPools(rows: Plan[]) {
  assert.equal(rows.length, 137);
  assert.equal(new Set(rows.map((r) => r.id)).size, 137);
  const dynamo = rows.filter((r) => r.framework === 'dynamo-trt');
  const plain = rows.filter((r) => r.framework === 'trt');
  assert.equal(dynamo.length, 125);
  assert.equal(plain.length, 12);
  assert.equal(plain.filter((r) => r.action === 'no_csv').length, 12);
  assert.equal(plain.filter((r) => r.prior !== null).length, 6);
  assert.equal(dynamo.filter((r) => r.prior !== null).length, 119);
  assert.equal(dynamo.filter((r) => r.dp).length, 42);
  assert.equal(dynamo.filter((r) => r.action === 'decode').length, 81);
  assert.equal(dynamo.filter((r) => r.action === 'no_decode').length, 44);
  assert.equal(dynamo.filter((r) => r.prefill).length, 56);
  assert.equal(dynamo.filter((r) => r.prefill && r.decode).length, 52);
  for (const { decode, prefill, prior } of dynamo) {
    if (!decode) continue;
    assert.ok(prior !== null && decode < prior, 'Decode must be below legacy capacity');
    if (prefill) assert.equal(decode + prefill, prior, 'Role sum differs from legacy capacity');
  }
}

export function poolLedger(rows: Plan[]) {
  const lines = rows.map((row) =>
    [
      row.id,
      row.framework,
      Number(row.dp),
      row.prior,
      row.action,
      row.decode,
      row.prefill,
      Number(Boolean(row.change)),
    ].join(','),
  );
  return [
    'id,framework,decode_dp,prior_pool_tokens,action,decode_tokens,prefill_tokens,change',
    ...lines,
    '',
  ].join('\n');
}

async function snapshot(tx: TransactionSql) {
  await verifySession(tx, branch, endpoint);
  const [count] = await tx`
    select count(*)::int n from benchmark_results where benchmark_type='agentic_traces'`;
  assert.equal(count?.n, 7173);
  const plans: Plan[] = [];
  const batches = tx<Snapshot[]>`
    select b.id::int id, b.xmin::text revision, a.id::text trace,
      a.xmin::text trace_revision, c.xmin::text config_revision,
      b.metrics->'kv_cache_pool_tokens' as prior,
      b.metrics ?| array['kv_cache_pool_decode_tokens','kv_cache_pool_prefill_tokens',
        'server_kv_ingest_version'] as scoped,
      b.metrics->>'server_trace_identity_mismatch' is not distinct from '1' as blocked,
      jsonb_build_object('framework',c.framework,'disagg',c.disagg,
        'prefillTp',c.prefill_tp,'decodeTp',c.decode_tp,
        'prefillNumWorkers',c.prefill_num_workers,'decodeNumWorkers',c.decode_num_workers,
        'prefillDpAttn',c.prefill_dp_attention,'decodeDpAttn',c.decode_dp_attention) config,
      a.server_metrics_csv csv
    from benchmark_results b join configs c on c.id=b.config_id
    left join agentic_trace_replay a on a.id=b.trace_replay_id
    where b.benchmark_type='agentic_traces' and c.disagg and c.framework in ('dynamo-trt','trt')
      and b.id not between 445233 and 445241 and b.id not between 447345 and 447349
    order by b.id`.cursor(4);
  for await (const batch of batches) {
    for (const row of batch) plans.push(planPool(row));
  }
  return plans;
}

async function main() {
  const { url, path, apply } = poolSettings();
  const sql = createAdminSql({ url, readonly: !apply, max: 1, onnotice: () => {} });
  try {
    const plans = await sql.begin('isolation level repeatable read read only', snapshot);
    const changes = plans.flatMap((p) => (p.change ? [p.change] : []));
    await writeFile(path, poolLedger(plans), { flag: 'wx', mode: 0o600 });
    console.log(
      'Decode pools:',
      plans.filter((p) => p.decode).length,
      'planned changes:',
      changes.length,
    );
    verifyPools(plans);
    if (!apply) return;
    await sql.begin('isolation level repeatable read', async (tx) => {
      const [proof] = await tx`select current_database() db,current_setting('neon.branch_id') br,
        current_setting('neon.endpoint_id') ep, current_setting('transaction_read_only') ro`;
      assert.ok(
        proof?.db === 'neondb' &&
          proof.br === branch &&
          proof.ep === endpoint &&
          proof.ro === 'off',
      );
      await tx`set local lock_timeout='5s'`;
      await tx`set local statement_timeout='90s'`;
      const updated = await tx`
        with changes as (
          select * from jsonb_to_recordset(${JSON.stringify(changes)}::text::jsonb)
          x(id bigint, revision text, trace bigint, trace_revision text, config_revision text,
            decode bigint, prefill bigint)
        )
        update benchmark_results b
        set metrics=(b.metrics - 'kv_cache_pool_tokens') || jsonb_strip_nulls(jsonb_build_object(
          'kv_cache_pool_tokens',x.decode,'kv_cache_pool_decode_tokens',x.decode,
          'kv_cache_pool_prefill_tokens',x.prefill,'server_kv_ingest_version',1))
        from changes x join agentic_trace_replay a on a.id=x.trace, configs c
        where b.id=x.id and b.xmin::text=x.revision and b.trace_replay_id=x.trace
          and a.xmin::text=x.trace_revision and octet_length(a.server_metrics_csv)>0
          and c.id=b.config_id and c.xmin::text=x.config_revision
          and b.benchmark_type='agentic_traces' and c.disagg and c.framework='dynamo-trt'
          and b.id not between 445233 and 445241 and b.id not between 447345 and 447349
          and b.metrics->>'server_trace_identity_mismatch' is distinct from '1'
          and current_database()='neondb' and current_setting('neon.branch_id')=${branch}
          and current_setting('neon.endpoint_id')=${endpoint}
        returning b.id`;
      assert.equal(updated.length, changes.length, 'Concurrent change; rolling back');
    });
    console.log('Committed child pool changes:', changes.length);
  } finally {
    await sql.end();
  }
}

if (import.meta.main)
  main().catch((error: unknown) => {
    console.error(
      error instanceof assert.AssertionError ? error.message : 'Child pool review failed',
    );
    process.exitCode = 1;
  });
