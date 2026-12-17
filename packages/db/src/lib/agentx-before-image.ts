import type { TransactionSql } from 'postgres';

interface Target {
  database: string;
  branch: string;
  endpoint: string;
  apply: boolean;
}

async function verify(tx: TransactionSql, target: Target) {
  if (!target.apply || !target.database || !target.branch || !target.endpoint)
    throw new Error('Explicit AgentX apply and database identity required');
  const rows = await tx`
    select 1 where current_database() = ${target.database}
      and current_setting('neon.branch_id', true) = ${target.branch}
      and current_setting('neon.endpoint_id', true) = ${target.endpoint}
      and current_setting('transaction_read_only') = 'off'`;
  if (rows.length !== 1) throw new Error('AgentX before-image target mismatch');
}

/** Run once in an explicit apply transaction, never on a dry run or restore. */
export async function ensureAgentxBeforeImages(tx: TransactionSql, target: Target) {
  await verify(tx, target);
  await tx`select pg_advisory_xact_lock(721394, 1)`;
  await tx`create schema if not exists agentx_private`;
  await tx`revoke all on schema agentx_private from public`;
  await tx`create table if not exists agentx_private.before_images (
    image_id uuid primary key default gen_random_uuid(),
    database_name text not null, branch text not null, endpoint text not null,
    captured_at timestamptz not null default clock_timestamp(),
    capture_xid bigint not null default txid_current(),
    benchmark_id bigint not null, trace_id bigint not null, config_id bigint not null,
    config_revision text not null, benchmark_before text not null, trace_before text not null,
    metrics jsonb, chart_series jsonb, chart_series_summary_gz bytea,
    chart_series_summary_version smallint, aggregate_stats jsonb,
    sequence_length_sketches bytea, sequence_length_sketches_version smallint,
    benchmark_after text, trace_after text, restored_at timestamptz,
    unique(capture_xid, benchmark_id)
  )`;
  await tx`revoke all on table agentx_private.before_images from public`;
  // No policies: even pg_read_all_data cannot read the owner's snapshots.
  await tx`alter table agentx_private.before_images enable row level security`;
  // Reject unexpected ownership or role grants, including inherited defaults.
  const safe = await tx`
    select 1 from pg_namespace n join pg_class c on c.relnamespace=n.oid
    where n.nspname='agentx_private' and c.relname='before_images'
      and c.relkind='r' and c.relpersistence='p'
      and n.nspowner=current_user::regrole and c.relowner=n.nspowner
      and c.relrowsecurity and not exists (select 1 from pg_policy where polrelid=c.oid)
      and not exists (select 1 from aclexplode(n.nspacl) where grantee<>n.nspowner)
      and not exists (select 1 from aclexplode(c.relacl) where grantee<>c.relowner)`;
  if (safe.length !== 1) throw new Error('AgentX before-image storage is not private');
}

function requireOne(rows: readonly unknown[]) {
  if (rows.length !== 1) throw new Error('Missing or stale AgentX before-image or linked row');
}

// This query must run after the trace FOR UPDATE lock. A concurrent link
// inserted before we acquired it may not have been visible to that statement.
async function exclusive(tx: TransactionSql, id: number, trace: number) {
  const shared = await tx`select 1 from public.benchmark_results
    where trace_replay_id=${trace} and id<>${id} limit 1`;
  if (shared.length > 0) throw new Error('Shared AgentX trace cannot be restored independently');
}

/** Copy in SQL: no JS number conversion, JSON serialization or bytea roundtrip. */
export async function captureAgentxBeforeImage(
  tx: TransactionSql,
  target: Target,
  id: number,
  trace: number,
): Promise<string> {
  await verify(tx, target);
  const images = await tx<{ image_id: string }[]>`
    insert into agentx_private.before_images (
      database_name, branch, endpoint, benchmark_id, trace_id, config_id,
      config_revision, benchmark_before, trace_before, metrics, chart_series,
      chart_series_summary_gz, chart_series_summary_version, aggregate_stats,
      sequence_length_sketches, sequence_length_sketches_version
    )
    select current_database(), current_setting('neon.branch_id'), current_setting('neon.endpoint_id'),
      b.id, a.id, c.id, c.xmin::text, b.xmin::text, a.xmin::text, b.metrics, a.chart_series,
      a.chart_series_summary_gz, a.chart_series_summary_version, a.aggregate_stats,
      a.sequence_length_sketches, a.sequence_length_sketches_version
    from public.benchmark_results b join public.agentic_trace_replay a on a.id=b.trace_replay_id
      join public.configs c on c.id=b.config_id
    where b.id=${id} and a.id=${trace} and b.benchmark_type='agentic_traces'
    for update of b,a for share of c
    returning image_id`;
  requireOne(images);
  await exclusive(tx, id, trace);
  return images[0]!.image_id;
}

/** Must follow the updates in the same transaction that captured the image. */
export async function sealAgentxBeforeImage(tx: TransactionSql, target: Target, imageId: string) {
  await verify(tx, target);
  const sealed = await tx`
    update agentx_private.before_images i
    set benchmark_after=b.xmin::text, trace_after=a.xmin::text
    from public.benchmark_results b join public.agentic_trace_replay a on a.id=b.trace_replay_id
      join public.configs c on c.id=b.config_id
    where i.image_id=${imageId}::uuid and i.capture_xid=txid_current()
      and i.database_name=current_database() and i.branch=${target.branch} and i.endpoint=${target.endpoint}
      and i.benchmark_after is null and i.trace_after is null
      and b.id=i.benchmark_id and a.id=i.trace_id and c.id=i.config_id
      and c.xmin::text=i.config_revision and b.benchmark_type='agentic_traces'
      and (b.xmin::text<>i.benchmark_before or a.xmin::text<>i.trace_before)
    returning i.image_id`;
  requireOne(sealed);
}

/** Run in a dedicated transaction. Propagate failures to abort the whole restore. */
export async function restoreAgentxBeforeImage(
  tx: TransactionSql,
  target: Target,
  imageId: string,
) {
  await verify(tx, target);
  const rows = await tx<
    { id: number; trace: number; metrics_changed: boolean; trace_changed: boolean }[]
  >`
    select b.id::int id, a.id::int trace, i.benchmark_before<>i.benchmark_after metrics_changed,
      i.trace_before<>i.trace_after trace_changed
    from agentx_private.before_images i
      join public.benchmark_results b on b.id=i.benchmark_id and b.config_id=i.config_id
      join public.agentic_trace_replay a on a.id=i.trace_id and a.id=b.trace_replay_id
      join public.configs c on c.id=i.config_id
    where i.image_id=${imageId}::uuid and i.restored_at is null
      and i.database_name=current_database() and i.branch=${target.branch} and i.endpoint=${target.endpoint}
      and b.benchmark_type='agentic_traces' and b.xmin::text=i.benchmark_after
      and a.xmin::text=i.trace_after and c.xmin::text=i.config_revision
    for update of i,b,a for share of c`;
  requireOne(rows);
  const row = rows[0]!;
  await exclusive(tx, row.id, row.trace);
  if (row.metrics_changed)
    requireOne(
      await tx`
    update public.benchmark_results b set metrics=i.metrics
    from agentx_private.before_images i where i.image_id=${imageId}::uuid
      and b.id=i.benchmark_id and b.trace_replay_id=i.trace_id and b.xmin::text=i.benchmark_after
    returning b.id`,
    );
  if (row.trace_changed)
    requireOne(
      await tx`
    update public.agentic_trace_replay a set chart_series=i.chart_series,
      chart_series_summary_gz=i.chart_series_summary_gz,
      chart_series_summary_version=i.chart_series_summary_version,
      aggregate_stats=i.aggregate_stats, sequence_length_sketches=i.sequence_length_sketches,
      sequence_length_sketches_version=i.sequence_length_sketches_version
    from agentx_private.before_images i where i.image_id=${imageId}::uuid
      and a.id=i.trace_id and a.xmin::text=i.trace_after returning a.id`,
    );
  requireOne(
    await tx`update agentx_private.before_images set restored_at=clock_timestamp()
    where image_id=${imageId}::uuid and restored_at is null returning image_id`,
  );
  return { id: row.id, trace: row.trace };
}
