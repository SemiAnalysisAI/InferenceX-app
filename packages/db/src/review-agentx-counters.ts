// Deliberately separate from production backfills. Compare the current
// profiling parser against an isolated snapshot without redownloading CI
// bundles or replacing client, power, capacity or request-profile data.
import { strict as assert } from 'node:assert';
import { createHash } from 'node:crypto';
import { writeFile } from 'node:fs/promises';
import { applyAgentxScrape, clientCoverage, processAgentxProfile } from './etl/agentx-ingest.js';
import { agentxEvidence, responseKeys, responseUsage } from './agentx-evidence.js';
import { readTraceProfileLines } from './lib/trace-profile-storage.js';
import { agrees } from './etl/agentx-counters.js';
import type { ConfigParams } from './etl/config-cache.js';
import { createAdminSql, type Sql } from './etl/db-utils.js';

const fields = [
  ...responseKeys,
  'server_counter_pair_verified',
  'server_trace_identity_mismatch',
  'server_mixed_window',
  'total_prompt_tokens',
  'total_generation_tokens',
  'gpu_kv_cache_usage_pct',
  'server_gpu_cache_hit_rate',
  'server_cpu_cache_hit_rate',
  'server_external_cache_hit_rate',
  'server_cache_hit_rate_source',
  'server_cache_incomplete',
  'server_cache_tiers_verified',
  'server_token_coverage_mismatch',
  'server_warmup_requests_excluded',
  'server_request_histogram_verified',
  'server_cache_worker_excess_requests',
  'server_metrics_ingest_version',
];

export function checkChild(url: string, branch: string, digest: string) {
  const { hostname, pathname, protocol } = new URL(url);
  const endpoint = hostname.split('.')[0]!;
  assert.ok(['postgres:', 'postgresql:'].includes(protocol) && pathname === '/neondb');
  assert.ok(/^br-[a-z0-9-]+$/u.test(branch) && /^ep-[a-z0-9-]+$/u.test(endpoint));
  const signature = createHash('sha256')
    .update(['neondb', branch, endpoint, hostname].join('|'))
    .digest('hex');
  assert.ok(signature === digest, 'Unexpected child identity');
  return { branch, endpoint };
}

interface Row {
  id: string;
  revision: string;
  metrics: Record<string, number>;
  config: ConfigParams;
  csv: Buffer | null;
  profileIn?: number | null;
  profileOut?: number | null;
}

function observedFields(metrics: Record<string, number>) {
  return Object.fromEntries(
    fields.filter((k) => Object.hasOwn(metrics, k)).map((k) => [k, metrics[k]]),
  );
}

// Reopen only accepted pairs whose generation total can be tied to a
// larger request population with measured aborts. Do not reapply warmup,
// replace the observed work, or invalidate a different, better window.
export async function reviewAborts(
  row: Row,
  profile: () => AsyncIterable<string> | Iterable<string>,
  review: { coverageOnly?: boolean; prefillBootstrap?: number } = {},
) {
  const { id, revision, metrics: m, csv } = row;
  if (
    !csv ||
    agentxEvidence(m).status !== 'verified' ||
    m.server_warmup_requests_excluded ||
    m.server_request_histogram_verified ||
    m.server_trace_identity_mismatch
  )
    return;
  const metrics = { ...m };
  const candidate = applyAgentxScrape(
    { config: row.config, benchmarkType: 'agentic_traces', metrics },
    {},
    csv,
    review,
  );
  // Revalidate worker coverage on the very same aggregate pair. A new
  // parser rejecting the pair itself is not proof against its old cache.
  const conflictingCache =
    !row.config.disagg &&
    row.config.framework === 'vllm' &&
    metrics.server_cache_incomplete === 1 &&
    agentxEvidence(metrics).status === 'verified';
  if (
    conflictingCache &&
    m.total_prompt_tokens === metrics.total_prompt_tokens &&
    m.total_generation_tokens === metrics.total_generation_tokens
  ) {
    // A matching longer-window histogram can also invalidate the frontend pair.
    // Recheck this even on rows whose cache was already withheld.
    if (metrics.server_mixed_window === 1) return reviewChange(row, profile);
    // A rejected rescrape can leave an older pair intact. Worker cache
    // evidence still fails independently of that pair.
    if (!agentxEvidence(m).cacheAvailable) return;
    const patch = observedFields(m);
    for (const key of [
      'server_cache_tiers_verified',
      'server_cache_worker_excess_requests',
      'server_cache_hit_rate_source',
      'server_gpu_cache_hit_rate',
      'server_cpu_cache_hit_rate',
      'server_external_cache_hit_rate',
    ])
      delete patch[key];
    patch.server_cache_incomplete = 1;
    return { id, revision, patch };
  }
  if (
    candidate?.histogram &&
    metrics.server_mixed_window === 1 &&
    m.total_prompt_tokens === metrics.total_prompt_tokens &&
    m.total_generation_tokens === metrics.total_generation_tokens
  )
    return reviewChange(row, profile);
  if (candidate?.splitPopulation && m.total_prompt_tokens !== metrics.total_prompt_tokens) return;
  // A legacy TRT pair can include one prefill token per request. Keep that
  // raw observation and reject it only if both the input and P+D close.
  const legacyBootstrap =
    candidate?.splitPopulation &&
    review.prefillBootstrap !== undefined &&
    m.total_generation_tokens === metrics.total_generation_tokens + review.prefillBootstrap;
  if (
    !(candidate?.abortWitness || candidate?.splitPopulation) ||
    (!legacyBootstrap && m.total_generation_tokens !== metrics.total_generation_tokens)
  )
    return;
  assert.ok(metrics.server_mixed_window === 1 && !metrics.server_counter_pair_verified);
  assert.ok(
    [row.profileIn, row.profileOut].every(
      (n) => n === null || n === undefined || n === m.total_requests_completed,
    ),
  );
  await processAgentxProfile(metrics, candidate, profile());
  if (agentxEvidence(metrics).status === 'verified') return;
  const patch = observedFields(m);
  for (const key of [
    'server_counter_pair_verified',
    'server_cache_tiers_verified',
    'server_cache_worker_excess_requests',
    'server_cache_hit_rate_source',
    'server_gpu_cache_hit_rate',
    'server_cpu_cache_hit_rate',
    'server_external_cache_hit_rate',
    ...responseKeys,
  ])
    delete patch[key];
  Object.assign(
    patch,
    {
      server_mixed_window: 1,
      server_token_coverage_mismatch: 1,
      server_cache_incomplete: 1,
    },
    responseUsage(metrics),
  );
  return { id, revision, patch };
}

export async function reviewChange(
  row: Row,
  profile: () => AsyncIterable<string> | Iterable<string>,
) {
  const { id, revision, metrics: m } = row;
  const original = observedFields(m);
  // Both distributions count successful profiling requests, unlike the
  // timeline which includes warmup. A contradiction blocks the entire link.
  if (
    m.server_trace_identity_mismatch ||
    [row.profileIn, row.profileOut].some(
      (n) => typeof n === 'number' && n !== m.total_requests_completed,
    )
  ) {
    if (m.server_trace_identity_mismatch) return;
    return {
      id,
      revision,
      patch: { ...original, server_trace_identity_mismatch: 1 },
    };
  }
  const verified = agentxEvidence(m).status === 'verified';
  // The preceding review pass already required exact whole-window sums for
  // these two markers. Do not reapply warmup or clear its held cache fields.
  if (
    row.csv &&
    (m.server_warmup_requests_excluded || m.server_request_histogram_verified) &&
    !m.server_token_coverage_mismatch &&
    agentxEvidence({ ...m, server_counter_pair_verified: 1 }).status === 'verified'
  )
    return verified
      ? undefined
      : {
          id,
          revision,
          patch: { ...original, server_counter_pair_verified: 1 },
        };
  const priorUsage = responseUsage(m);
  const change = await inspectRow(row, priorUsage && !verified ? undefined : profile);
  if (verified) {
    // A new parser alone is not permission to replace a corroborated pair.
    // Only a same-population count witness or exact response closure qualifies.
    if (!change.patch.server_mixed_window && !change.patch.server_warmup_requests_excluded) return;
    assert.equal(change.patch.server_cache_incomplete, 1);
    assert.ok(!change.patch.server_cache_hit_rate_source);
    if (change.patch.server_mixed_window) {
      assert.ok(!change.patch.server_counter_pair_verified);
      if (
        change.patch.total_prompt_tokens !== m.total_prompt_tokens ||
        change.patch.total_generation_tokens !== m.total_generation_tokens
      )
        return;
    }
    return change;
  }
  if (
    change.patch.server_counter_pair_verified === 1 &&
    agentxEvidence({ ...m, ...change.patch }).status === 'verified'
  )
    return change;
  if (!m.server_metrics_ingest_version && change.patch.server_metrics_ingest_version === 1)
    return change;
  const usage = responseUsage({ ...m, ...change.patch });
  if (usage && !priorUsage) return { id, revision, patch: { ...original, ...usage } };
}

export async function inspectRow(
  row: Row,
  profile?: () => AsyncIterable<string> | Iterable<string>,
) {
  const metrics = structuredClone(row.metrics);
  for (const key of responseKeys) delete metrics[key];
  delete metrics.server_token_coverage_mismatch;
  delete metrics.server_cache_incomplete;
  const candidate = row.csv
    ? applyAgentxScrape(
        { config: row.config, benchmarkType: 'agentic_traces', metrics },
        {},
        row.csv,
      )
    : undefined;
  if (profile && (candidate || agentxEvidence(metrics).status !== 'verified'))
    await processAgentxProfile(metrics, candidate, profile());
  const { clientPromptTokens: input, clientGenerationTokens: output } = clientCoverage(
    {},
    row.metrics,
  );
  for (const [key, ref] of [
    ['total_prompt_tokens', input],
    ['total_generation_tokens', output],
  ] as const) {
    if (ref && agrees(row.metrics[key] ?? null, ref))
      assert.ok(agrees(metrics[key] ?? null, ref), 'Lost validated counter');
  }
  const gpu = metrics.server_gpu_cache_hit_rate ?? 0;
  const external = metrics.server_external_cache_hit_rate ?? metrics.server_cpu_cache_hit_rate ?? 0;
  if (metrics.server_cache_hit_rate_source)
    assert.ok(gpu >= 0 && external >= 0 && gpu + external <= 1 + 1e-9, 'Invalid cache partition');
  const patch = observedFields(metrics);
  return { id: row.id, revision: row.revision, patch };
}

type ReviewedChange = NonNullable<Awaited<ReturnType<typeof reviewChange>>> & {
  trace: string;
  traceRevision: string;
};

// One transaction after the full dry run. A concurrent ingest or trace rebuild
// changes xmin, causing a count mismatch and rolling the whole update back.
export async function commitReview(
  sql: Sql,
  changes: ReviewedChange[],
  branch: string,
  endpoint: string,
) {
  await sql.begin(async (tx) => {
    const [identity] =
      await tx`select current_database() db,current_setting('neon.branch_id') br,current_setting('neon.endpoint_id') ep`;
    assert.ok(identity?.db === 'neondb' && identity.br === branch && identity.ep === endpoint);
    const updated = await tx`with changes as (
        select * from jsonb_to_recordset(${JSON.stringify(changes)}::text::jsonb)
          x(id bigint,revision text,patch jsonb,trace bigint,"traceRevision" text)
      )
      update benchmark_results b set metrics=(b.metrics-${fields}::text[])||changes.patch
      from changes join agentic_trace_replay a on a.id=changes.trace
      where b.id=changes.id and b.xmin::text=changes.revision
      and b.trace_replay_id=changes.trace and a.xmin::text=changes."traceRevision"
      and b.benchmark_type='agentic_traces' and current_database()='neondb'
      and current_setting('neon.branch_id')=${branch} and current_setting('neon.endpoint_id')=${endpoint}
      returning b.id`;
    assert.ok(updated.length === changes.length, 'Concurrent change, rolling back');
  });
}

async function main() {
  const url = process.env.REVIEW_CHILD_URL ?? '';
  const { branch, endpoint } = checkChild(
    url,
    process.env.REVIEW_BRANCH_ID ?? '',
    process.env.REVIEW_CHILD_IDENTITY ?? '',
  );
  const scan = process.env.REVIEW_WINDOW_SCAN === '1';
  const aborts = scan || process.env.REVIEW_ABORTS === '1';
  const audit = aborts || process.env.REVIEW_PHASE_CHECK === '1';
  const shard = audit ? Number(process.env.PARITY_SHARD) : 0;
  const shards = audit ? Number(process.env.PARITY_SHARDS) : 1;
  if (audit) {
    assert.equal(branch, 'br-dry-hill-aib9iap4');
    assert.equal(endpoint, 'ep-flat-bar-aib3do83');
    assert.ok(
      shards === 16 &&
        Number.isInteger(shard) &&
        shard >= 0 &&
        shard < shards &&
        process.env.PARITY_CSV,
    );
  }
  const ledger = ['id,completed,read_profile,prior_pair,action,excluded,usage'];
  const sql = createAdminSql({ url, max: audit ? 1 : 4, onnotice: () => {} });
  try {
    const [proof] =
      await sql`select current_database() db,current_setting('neon.branch_id') br,current_setting('neon.endpoint_id') ep`;
    assert.ok(
      proof?.db === 'neondb' && proof.br === branch && proof.ep === endpoint,
      'Child session mismatch',
    );
    console.log('Verified neondb branch and endpoint against review digest');
    const changes: ReviewedChange[] = [];
    let last = '0';
    for (;;) {
      const rows = await sql<(Row & { trace: string; traceRevision: string })[]>`
        select b.id,b.xmin::text revision,b.metrics,a.id as trace,a.xmin::text "traceRevision",
          a.server_metrics_csv csv,
          (a.aggregate_stats->'isl'->>'n')::int as "profileIn",
          (a.aggregate_stats->'osl'->>'n')::int as "profileOut",
          jsonb_build_object('framework',c.framework,'disagg',c.disagg,
            'prefillTp',c.prefill_tp,'decodeTp',c.decode_tp,
            'prefillNumWorkers',c.prefill_num_workers,'decodeNumWorkers',c.decode_num_workers,
            'prefillDpAttn',c.prefill_dp_attention,'decodeDpAttn',c.decode_dp_attention) config
        from benchmark_results b join configs c on b.config_id=c.id
        join agentic_trace_replay a on a.id=b.trace_replay_id
        where b.benchmark_type='agentic_traces'
          and b.id not between 445233 and 445241 and b.id not between 447345 and 447349
          and mod(b.id,${shards}::bigint)=${shard}
          and b.id>${last}
        order by b.id limit 32`;
      if (rows.length === 0) break;
      const lanes = audit ? 1 : 4;
      for (let offset = 0; offset < rows.length; offset += lanes) {
        await Promise.all(
          rows.slice(offset, offset + lanes).map(async (row) => {
            let read = false;
            const observation: { coverageOnly?: boolean } = {};
            const review = aborts ? reviewAborts : reviewChange;
            const change =
              audit && agentxEvidence(row.metrics).status !== 'verified'
                ? undefined
                : await review(
                    row,
                    () => {
                      if (scan) return [];
                      read = true;
                      return readTraceProfileLines(sql, Number(row.trace));
                    },
                    observation,
                  );
            if (audit) {
              const patch = change?.patch;
              if (patch)
                assert.ok(
                  patch.server_mixed_window ||
                    patch.server_warmup_requests_excluded ||
                    (aborts &&
                      patch.server_cache_incomplete === 1 &&
                      patch.server_counter_pair_verified === 1),
                  'Unexpected adjustment during phase-only review',
                );
              ledger.push(
                [
                  row.id,
                  row.metrics.total_requests_completed,
                  Number(read),
                  Number(row.metrics.server_counter_pair_verified === 1),
                  patch
                    ? patch.server_mixed_window
                      ? 'withheld'
                      : patch.server_warmup_requests_excluded
                        ? 'phase_verified'
                        : 'worker_cache_held'
                    : observation.coverageOnly
                      ? 'coverage_only'
                      : 'unchanged',
                  patch?.server_warmup_requests_excluded,
                  patch?.server_response_requests,
                ].join(','),
              );
            }
            if (change)
              changes.push({ ...change, trace: row.trace, traceRevision: row.traceRevision });
          }),
        );
      }
      last = rows.at(-1)!.id;
    }
    console.log('Validated server-only candidates:', changes.length);
    if (audit) await writeFile(process.env.PARITY_CSV!, `${ledger.join('\n')}\n`);
    if (scan || changes.length === 0) return;
    await commitReview(sql, changes, branch, endpoint);
    console.log('Committed isolated review rows:', changes.length);
  } finally {
    await sql.end();
  }
}

if (import.meta.main)
  main().catch((error: unknown) => {
    console.error(error instanceof assert.AssertionError ? error.message : 'Child review failed');
    process.exitCode = 1;
  });
