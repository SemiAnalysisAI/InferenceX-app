/**
 * bun packages/db/src/backfill-agentx-evidence.ts --audit run.csv
 *   [--shard 0 --shards 1] [--batch-size 16] [--after-id 0] [--limit N] [--apply]
 *
 * DATABASE_WRITE_URL and independently supplied AGENTX_EXPECTED_DATABASE,
 * AGENTX_EXPECTED_BRANCH and AGENTX_EXPECTED_ENDPOINT are required. All reads
 * use read-only snapshots. Only --apply can open a short write transaction.
 * Use a fresh audit path per invocation. Retry failures from the last good ID.
 */
import { open } from 'node:fs/promises';
import { isDeepStrictEqual, parseArgs } from 'node:util';
import type { TransactionSql } from 'postgres';
import {
  agentxEvidence,
  invalidPopulation,
  isLegacyAgentxRead,
  responseKeys,
  responseUsage,
} from './agentx-evidence';
import {
  applyAgentxScrape,
  CACHE_RATE_KEYS,
  clientCoverage,
  processAgentxProfile,
} from './etl/agentx-ingest';
import { AGENTX_KV_METRIC_KEYS, capacityEngine } from './etl/agentx-server-metrics';
import { CHART_SERIES_SUMMARY_VERSION } from './etl/chart-series-summary';
import { computeProfileAggregateStatsFromCompressedChunks } from './etl/compute-aggregate-stats';
import type { ConfigParams } from './etl/config-cache';
import { createAdminSql, type Sql } from './etl/db-utils';
import type { DbClient } from './connection';
import type { prepareChartStatsRebuild } from './lib/agentx-chart-stats-rebuild';
import { readTraceProfileChunks, readTraceProfileLines } from './lib/trace-profile-storage';
import { readStoredPhase } from './lib/agentx-stored-phase';
import type { AgentxPhaseProof } from './etl/agentx-phase-log';
import {
  ensureAgentxBeforeImages,
  captureAgentxBeforeImage,
  sealAgentxBeforeImage,
  restoreAgentxBeforeImage,
} from './lib/agentx-before-image';
import {
  hasRate,
  projectionLoss,
  publicFields,
  visibilityAudit,
  visibilityColumns,
  visibleStatus,
  type ProjectionLoss,
} from './lib/agentx-visibility';

const evidenceKeys = [
  'server_phase_cancellations',
  'server_phase_response_errors',
  'server_phase_request_errors',
  'server_phase_fingerprint',
  ...responseKeys,
  ...CACHE_RATE_KEYS,
  ...AGENTX_KV_METRIC_KEYS,
  'server_kv_ingest_version',
  'server_metrics_ingest_version',
  'server_counter_pair_verified',
  'server_trace_identity_mismatch',
  'server_mixed_window',
  'total_prompt_tokens',
  'total_generation_tokens',
  'gpu_kv_cache_usage_pct',
  'server_cache_hit_rate_source',
  'server_cache_incomplete',
  'server_cache_tiers_verified',
  'server_token_coverage_mismatch',
  'server_warmup_requests_excluded',
  'server_request_histogram_verified',
  'server_cache_worker_excess_requests',
];

function integer(text: string, min: number, max = Number.MAX_SAFE_INTEGER) {
  const n = Number(text);
  if (!/^(?:0|[1-9]\d*)$/u.test(text) || !Number.isSafeInteger(n) || n < min || n > max)
    throw new Error('Invalid numeric argument');
  return n;
}

export function evidenceOptions(args: string[], env: Record<string, string | undefined>) {
  const { values, tokens } = parseArgs({
    args,
    strict: true,
    allowPositionals: false,
    tokens: true,
    options: {
      audit: { type: 'string' },
      'restore-image': { type: 'string' },
      apply: { type: 'boolean', default: false },
      'batch-size': { type: 'string', default: '16' },
      'after-id': { type: 'string', default: '0' },
      limit: { type: 'string' },
      shards: { type: 'string', default: '1' },
      shard: { type: 'string', default: '0' },
    },
  });
  const names = tokens.filter((t) => t.kind === 'option').map((t) => t.name);
  if (!values.audit?.trim() || new Set(names).size !== names.length)
    throw new Error('Supply one --audit path and no duplicate flags');
  const database = env.AGENTX_EXPECTED_DATABASE;
  const branch = env.AGENTX_EXPECTED_BRANCH;
  const endpoint = env.AGENTX_EXPECTED_ENDPOINT;
  if (
    !database?.trim() ||
    !branch ||
    !/^br-[a-z0-9-]+$/u.test(branch) ||
    !endpoint ||
    !/^ep-[a-z0-9-]+$/u.test(endpoint)
  )
    throw new Error('Expected database, branch and endpoint required');
  const shards = integer(values.shards, 1, 256);
  const restore = values['restore-image'];
  if (
    restore !== undefined &&
    (!values.apply ||
      !/^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/u.test(restore) ||
      names.some((name) => !['restore-image', 'apply', 'audit'].includes(name)))
  )
    throw new Error('Restore requires --apply, --audit and one image UUID only');
  return {
    restore,
    database,
    branch,
    endpoint,
    audit: values.audit,
    apply: values.apply,
    batchSize: integer(values['batch-size'], 1, 128),
    after: integer(values['after-id'], 0),
    limit: values.limit === undefined ? Number.MAX_SAFE_INTEGER : integer(values.limit, 1),
    shards,
    shard: integer(values.shard, 0, shards - 1),
  };
}

type Options = ReturnType<typeof evidenceOptions>;
type Metrics = Record<string, number>;
type Rebuild = typeof prepareChartStatsRebuild;
type Chart = Awaited<ReturnType<Rebuild>>;
interface Snapshot {
  log_id?: number | null;
  conc?: number;
  id: number;
  trace: number | null;
  revision: string;
  trace_revision: string;
  config_revision: string;
  metrics: Metrics;
  config: ConfigParams;
  failed: boolean;
  shared: boolean;
  csv: Buffer | null;
  has_profile: boolean;
  profile_in: number | null;
  profile_out: number | null;
}

// Never replace a corrected physical window with the original warmup-inclusive
// scrape. Re-run the ordinary ingest path for other rows, not a list of IDs.
export async function planEvidence(
  row: Snapshot,
  profile: () => AsyncIterable<string> | Iterable<string>,
  recheck?: () => Promise<boolean>,
  phaseLog?: () => Promise<AgentxPhaseProof | number | null | undefined>,
): Promise<{ skip: string; metrics?: never } | { metrics: Metrics; quarantine: boolean }> {
  const { metrics: prior, config, csv } = row;
  if (!row.trace) return { skip: 'unlinked' } as const;
  if (row.failed || row.shared) return { skip: row.failed ? 'failed' : 'shared' } as const;
  if (
    !prior ||
    !config.framework ||
    typeof config.disagg !== 'boolean' ||
    invalidPopulation(prior) ||
    !Number.isSafeInteger(prior.total_requests_completed) ||
    ![prior.mean_input_tokens, prior.mean_output_tokens_actual].every(
      (n) => Number.isFinite(n) && n > 0,
    ) ||
    prior.server_profile_invalid
  )
    return { skip: 'invalid_population' } as const;
  if (prior.server_trace_identity_mismatch) return { skip: 'quarantined' } as const;
  if (
    [prior.server_metrics_ingest_version, prior.server_kv_ingest_version].some(
      (v) => v !== undefined && v !== null && v !== 1 && v !== 0,
    )
  )
    return { skip: 'newer_version' } as const;
  const counts = [row.profile_in, row.profile_out].filter((n) => n !== null);
  if (counts.some((n) => !Number.isSafeInteger(n) || n < 0))
    return { skip: 'invalid_counts' } as const;
  // Older aggregate stats may include warmup. Only a fresh, complete
  // profile matching on both axes can clear a stored contradiction.
  if (
    counts.some((n) => n !== prior.total_requests_completed) &&
    !(row.has_profile && recheck && (await recheck()))
  )
    return { metrics: { ...prior, server_trace_identity_mismatch: 1 }, quarantine: true } as const;

  const metrics = { ...prior };
  const verified = agentxEvidence(prior).status === 'verified';
  const corrected =
    prior.server_warmup_requests_excluded || prior.server_request_histogram_verified;
  if (corrected) {
    if (
      !prior.server_token_coverage_mismatch &&
      csv?.length &&
      agentxEvidence({ ...prior, server_counter_pair_verified: 1 }).status === 'verified'
    )
      metrics.server_counter_pair_verified = 1;
    return { metrics, quarantine: false } as const;
  }
  const candidate = csv?.length
    ? applyAgentxScrape({ config, metrics, benchmarkType: 'agentic_traces' }, prior, csv)
    : undefined;
  // Don't delete a historical headline for a missing TRT leg, or downgrade a
  // server-log capacity to a CSV fallback when there are no logs to compare.
  for (const key of AGENTX_KV_METRIC_KEYS) {
    if (
      key in prior &&
      (!metrics[key] || (prior[key] > 0 && capacityEngine(config.framework) !== 'trtllm'))
    )
      metrics[key] = prior[key];
  }
  if (
    !AGENTX_KV_METRIC_KEYS.some((k) => metrics[k] > 0 && prior[k] !== metrics[k]) &&
    !('server_kv_ingest_version' in prior)
  )
    delete metrics.server_kv_ingest_version;
  if (
    row.has_profile &&
    (candidate || (!responseUsage(prior) && agentxEvidence(metrics).status !== 'verified'))
  ) {
    const logged = candidate?.pendingWindow && phaseLog ? await phaseLog() : undefined;
    await processAgentxProfile(
      metrics,
      candidate,
      profile(),
      csv
        ? { csv, logged, replay: logged === undefined || 'server_phase_fingerprint' in prior }
        : undefined,
    );
    if (!responseUsage(metrics) && agentxEvidence(metrics).status !== 'verified')
      Object.assign(metrics, responseUsage(prior));
  }
  // A partial replay cannot disprove a previously corroborated pair. Require
  // a measured population conflict on that pair before withdrawing it.
  if (
    verified &&
    agentxEvidence(metrics).status !== 'verified' &&
    !(
      metrics.server_mixed_window &&
      metrics.total_prompt_tokens === prior.total_prompt_tokens &&
      metrics.total_generation_tokens === prior.total_generation_tokens
    )
  )
    return { metrics: prior, quarantine: false } as const;
  return { metrics, quarantine: false } as const;
}

const identityError = new Error('Database identity mismatch');
const concurrentChange = new Error('Concurrent change');
const diagnosticCodes = new Set([
  '40001',
  '40P01',
  '55P03',
  '57014',
  '42501',
  '42703',
  '42P01',
  '23514',
  '22003',
  '22P02',
  '54000',
  '53200',
  'ECONNRESET',
  'ETIMEDOUT',
  'Z_DATA_ERROR',
  'Z_BUF_ERROR',
]);
function failureCode(error: unknown) {
  if (error === concurrentChange) return 'concurrent_change';
  if (error instanceof SyntaxError) return 'invalid_json';
  if (error instanceof RangeError) return 'out_of_range';
  if (
    error &&
    typeof error === 'object' &&
    'code' in error &&
    typeof error.code === 'string' &&
    diagnosticCodes.has(error.code)
  )
    return error.code;
  return 'failed';
}

async function verify(tx: TransactionSql, options: Options, write = false) {
  const [check] = await tx`
    select current_database() db, current_setting('neon.branch_id', true) branch,
      current_setting('neon.endpoint_id', true) endpoint, current_setting('transaction_read_only') ro`;
  if (
    !check ||
    check.db !== options.database ||
    check.branch !== options.branch ||
    check.endpoint !== options.endpoint ||
    check.ro !== (write ? 'off' : 'on')
  )
    throw identityError;
}

async function snapshot(tx: TransactionSql, id: number) {
  const [row] = await tx<Snapshot[]>`
    select b.id::int id, a.id::int trace, b.xmin::text revision, a.xmin::text trace_revision,
      b.conc::int conc, case when not exists (
        select 1 from benchmark_results other where other.server_log_id=b.server_log_id and other.id<>b.id
      ) then b.server_log_id::int end as log_id,
      c.xmin::text config_revision, b.metrics, b.error is not null as failed,
      exists(select 1 from benchmark_results other where other.trace_replay_id=a.id
        and other.id<>b.id) as shared,
      a.server_metrics_csv csv,
      (a.profile_export_jsonl_gz is not null or coalesce(a.profile_export_chunk_count,0)>0) has_profile,
      a.aggregate_stats #> '{isl,n}' as profile_in, a.aggregate_stats #> '{osl,n}' as profile_out,
      jsonb_build_object('framework',c.framework,'disagg',c.disagg,
        'prefillTp',c.prefill_tp,'decodeTp',c.decode_tp,
        'prefillNumWorkers',c.prefill_num_workers,'decodeNumWorkers',c.decode_num_workers,
        'prefillDpAttn',c.prefill_dp_attention,'decodeDpAttn',c.decode_dp_attention) config
    from benchmark_results b join configs c on c.id=b.config_id
    left join agentic_trace_replay a on a.id=b.trace_replay_id
    where b.id=${id} and b.benchmark_type='agentic_traces'`;
  if (!row) throw concurrentChange;
  return row;
}

const ledgerColumns = [
  'id',
  'action',
  'evidence',
  'chart_stats',
  'profile_read',
  'before',
  'after',
  'cache_before',
  'cache_after',
  'response_usage',
  'error_step',
  'error_code',
  'phase_cancellations',
  'benchmark_loss',
  'trace_loss',
  'stats_loss',
  ...visibilityColumns,
  'before_image',
];

function delta(before: Metrics, after: Metrics) {
  const changed = evidenceKeys.filter((k) => !isDeepStrictEqual(before[k], after[k]));
  const patch = Object.fromEntries(changed.filter((k) => k in after).map((k) => [k, after[k]]));
  return { changed, patch };
}

/** The metrics the evidence update would leave, matching its JSON merge. */
function written(before: Metrics, { changed, patch }: ReturnType<typeof delta>) {
  const after = { ...before };
  for (const key of changed) delete after[key];
  return { ...after, ...patch };
}

function commit(
  sql: Sql,
  options: Options,
  row: Snapshot,
  change: ReturnType<typeof delta>,
  chart: Chart,
  progress: { step: string },
  setup: boolean,
) {
  if (!options.apply) throw new Error('Apply was not requested');
  return sql.begin(async (tx) => {
    progress.step = 'guard';
    await verify(tx, options, true);
    await tx`set local lock_timeout='5s'`;
    await tx`set local statement_timeout='90s'`;
    // Lock only after profile/JSON parsing. A changed config, link or export
    // invalidates both projections. A separate query checks for new FK links
    // after the trace lock excludes concurrent link insertions.
    const locked = await tx`
      select b.id from benchmark_results b join configs c on c.id=b.config_id
      join agentic_trace_replay a on a.id=b.trace_replay_id
      where b.id=${row.id} and a.id=${row.trace} and b.benchmark_type='agentic_traces'
        and b.xmin::text=${row.revision} and a.xmin::text=${row.trace_revision}
        and c.xmin::text=${row.config_revision}
      for update of b,a for share of c`;
    if (locked.length !== 1) throw concurrentChange;
    const others = await tx`select id from benchmark_results
      where trace_replay_id=${row.trace} and id<>${row.id} limit 1`;
    if (others.length > 0) throw concurrentChange;
    progress.step = 'before_image';
    if (setup) await ensureAgentxBeforeImages(tx, options);
    const image = await captureAgentxBeforeImage(tx, options, row.id, row.trace!);
    if (change.changed.length > 0) {
      progress.step = 'write_evidence';
      const updated = await tx`
        update benchmark_results set metrics=(metrics - ${change.changed}::text[]) ||
          ${JSON.stringify(change.patch)}::text::jsonb
        where id=${row.id} and xmin::text=${row.revision} and trace_replay_id=${row.trace}
        returning id`;
      if (updated.length !== 1) throw concurrentChange;
    }
    if (!('skip' in chart)) {
      progress.step = 'write_chart_stats';
      const updated = await tx`
        update agentic_trace_replay set chart_series=${chart.json}::text::jsonb,
          chart_series_summary_gz=${chart.summary},
          chart_series_summary_version=${CHART_SERIES_SUMMARY_VERSION},
          aggregate_stats=(coalesce(aggregate_stats,'{}'::jsonb) - ${chart.clear}::text[]) ||
            ${JSON.stringify(chart.patch)}::text::jsonb,
          sequence_length_sketches=${chart.sketches},
          sequence_length_sketches_version=${chart.sketchVersion}
        where id=${row.trace} and xmin::text=${row.trace_revision}
        returning id`;
      if (updated.length !== 1) throw concurrentChange;
    }
    progress.step = 'seal_image';
    await sealAgentxBeforeImage(tx, options, image);
    progress.step = 'commit';
    return image;
  });
}

const readOnly = 'isolation level repeatable read read only';

async function processRow(
  sql: Sql,
  options: Options,
  id: number,
  rebuild: Rebuild,
  progress: { step: string },
  storage: { ready: boolean },
) {
  let read = false;
  let stale = false;
  const result = await sql.begin(readOnly, async (tx) => {
    await verify(tx, options);
    const row = await snapshot(tx, id);
    progress.step = 'scrape';
    const plan = await planEvidence(
      row,
      () => {
        progress.step = 'profile';
        read = true;
        return readTraceProfileLines(tx, row.trace!);
      },
      async () => {
        progress.step = 'profile_counts';
        read = true;
        const warnings: string[] = [];
        const fresh = await computeProfileAggregateStatsFromCompressedChunks(
          readTraceProfileChunks(tx, row.trace!),
          warnings,
        );
        const n = row.metrics.total_requests_completed;
        stale = warnings.length === 0 && fresh.isl?.n === n && fresh.osl?.n === n;
        progress.step = 'scrape';
        return stale;
      },
      () => {
        if (!row.log_id || !row.conc) return Promise.resolve(undefined);
        progress.step = 'phase_log';
        return readStoredPhase(tx, row.log_id, row.conc, row.metrics.total_requests_completed);
      },
    );
    if ('skip' in plan) return { row, skip: plan.skip };
    const { metrics, quarantine } = plan;
    const change = delta(row.metrics, metrics);
    // An unmarked row can still have its own valid raw chart and profile.
    // Rebuilding them is independent of proving the service counter pair.
    if (isLegacyAgentxRead(metrics) && !row.has_profile && change.changed.length === 0)
      return { row, skip: 'legacy' };
    progress.step = 'chart_stats';
    const chart = quarantine
      ? { skip: 'quarantine' }
      : await rebuild(tx, row.trace!, {
          id,
          evidenceChanged: stale || change.changed.length > 0,
          framework: row.config.framework,
          disagg: row.config.disagg,
          metrics,
          endpointRoles: clientCoverage(metrics, metrics).endpointRoles,
        });
    let next = { change, chart, metrics };
    if ('skip' in chart && chart.skip === 'identity_mismatch') {
      const held: Metrics = { ...row.metrics, server_trace_identity_mismatch: 1 };
      next = { change: delta(row.metrics, held), chart, metrics: held };
    }
    // Run this after every possible quarantine, including fresh profile
    // validation. Do not write the trace independently of a blocked pair.
    progress.step = 'visibility';
    const loss: ProjectionLoss =
      next.change.changed.length > 0 || !('skip' in next.chart)
        ? await projectionLoss(
            tx as unknown as DbClient,
            id,
            row.metrics,
            written(row.metrics, next.change),
            row.config,
            'skip' in next.chart ? undefined : next.chart,
          )
        : { benchmark: [], trace: [], stats: [] };
    return { row, ...next, loss };
  });
  if ('skip' in result) {
    const { metrics, config, csv } = result.row;
    const prior = metrics ?? {};
    const reader = publicFields(prior, config);
    return [
      id,
      'skipped',
      result.skip,
      '',
      Number(read),
      visibleStatus(prior),
      visibleStatus(prior),
      hasRate(prior),
      hasRate(reader),
      Number(Boolean(responseUsage(prior))),
      '',
      '',
      '',
      '',
      '',
      '',
      ...visibilityAudit(prior, prior, config, false, !csv?.length),
    ];
  }
  const { row, change, chart, metrics, loss } = result;
  const blocked = Object.values(loss).some((lost) => lost.length > 0);
  const final = blocked ? row.metrics : metrics;
  const audit = visibilityAudit(row.metrics, metrics, row.config, blocked, !row.csv?.length);
  const changed = change.changed.length > 0 || !('skip' in chart);
  let image = '';
  if (!blocked && changed && options.apply) {
    image = await commit(sql, options, row, change, chart, progress, !storage.ready);
    storage.ready = true;
  }
  const reason = 'skip' in chart ? chart.skip : 'rebuild';
  return [
    id,
    blocked ? 'protected' : changed ? (options.apply ? 'applied' : 'planned') : 'unchanged',
    blocked
      ? 'public_field_loss'
      : metrics.server_trace_identity_mismatch
        ? 'quarantine'
        : change.changed.length > 0
          ? 'evidence'
          : 'none',
    blocked ? 'preserved' : /^[a-z][a-z0-9_]{0,50}$/u.test(reason) ? reason : 'held',
    Number(read),
    visibleStatus(row.metrics),
    visibleStatus(final),
    hasRate(row.metrics),
    hasRate(publicFields(final, row.config)),
    Number(Boolean(responseUsage(final))),
    '',
    '',
    metrics.server_phase_cancellations ?? '',
    loss.benchmark.join('|'),
    loss.trace.join('|'),
    loss.stats.join('|'),
    ...audit,
    image,
  ];
}

export async function backfillEvidence(sql: Sql, options: Options, rebuild: Rebuild) {
  const file = await open(options.audit, 'wx', 0o600);
  const storage = { ready: false };
  let after = options.after,
    scanned = 0,
    errors = 0;
  try {
    if (options.restore) {
      const image = options.restore;
      const result = await sql.begin(async (tx) => {
        await verify(tx, options, true);
        return restoreAgentxBeforeImage(tx, options, image);
      });
      await file.writeFile(`id,action,before_image\n${result.id},restored,${image}\n`);
      await file.sync();
      return { scanned: 1, errors: 0 };
    }
    await file.writeFile(`${ledgerColumns.join(',')}\n`);
    const ceiling = await sql.begin(readOnly, async (tx) => {
      await verify(tx, options);
      const [row] = await tx`select coalesce(max(id),0)::text ceiling from benchmark_results
        where benchmark_type='agentic_traces'`;
      return integer(row!.ceiling, 0);
    });
    while (after < ceiling && scanned < options.limit) {
      const cursor = after,
        size = Math.min(options.batchSize, options.limit - scanned);
      const batch = await sql.begin(readOnly, async (tx) => {
        await verify(tx, options);
        return tx<{ id: number }[]>`select id::int id from benchmark_results
          where benchmark_type='agentic_traces' and id>${cursor} and id<=${ceiling}
            and mod(id,${options.shards}::bigint)=${options.shard}
          order by id limit ${size}`;
      });
      if (batch.length === 0) break;
      for (const { id } of batch) {
        let entry;
        const progress = { step: 'snapshot' };
        try {
          entry = await processRow(sql, options, id, rebuild, progress, storage);
        } catch (error) {
          if (error === identityError) throw error;
          // No exceptions in logs: database and decompression errors can
          // contain raw benchmark data or connection details.
          entry = [id, 'error', '', '', '', '', '', '', '', '', progress.step, failureCode(error)];
          errors++;
        }
        await file.writeFile(
          `${entry.join(',')}${','.repeat(ledgerColumns.length - entry.length)}\n`,
        );
        after = id;
        scanned++;
      }
      await file.sync();
      console.log(`Scanned ${scanned}; failures ${errors}; last ID ${after}`);
    }
    return { scanned, errors };
  } finally {
    await file.close();
  }
}

async function main() {
  const options = evidenceOptions(process.argv.slice(2), process.env);
  const { prepareChartStatsRebuild } = await import('./lib/agentx-chart-stats-rebuild');
  const sql = createAdminSql({ max: 1, onnotice: () => {} });
  try {
    const result = await backfillEvidence(sql, options, prepareChartStatsRebuild);
    if (result.errors) process.exitCode = 1;
  } finally {
    await sql.end();
  }
}

if (import.meta.main)
  main().catch((error: unknown) => {
    console.error(
      error === identityError
        ? 'Database identity mismatch'
        : 'AgentX backfill stopped. Check flags, target settings and audit path.',
    );
    process.exitCode = 1;
  });
