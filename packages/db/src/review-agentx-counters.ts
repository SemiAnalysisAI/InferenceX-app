// Deliberately separate from production backfills. Compare the current
// profiling parser against an isolated snapshot without redownloading CI
// bundles or replacing client, power, capacity or request-profile data.
import { strict as assert } from 'node:assert';
import { createHash } from 'node:crypto';
import { applyAgentxScrape, clientCoverage, processAgentxProfile } from './etl/agentx-ingest.js';
import { agentxEvidence, responseKeys, responseUsage } from './agentx-evidence.js';
import { readTraceProfileLines } from './lib/trace-profile-storage.js';
import { agrees } from './etl/agentx-counters.js';
import type { ConfigParams } from './etl/config-cache.js';
import { createAdminSql } from './etl/db-utils.js';

const fields = [
  ...responseKeys,
  'server_counter_pair_verified',
  'server_trace_identity_mismatch',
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
    return { id, revision, patch: { ...original, server_trace_identity_mismatch: 1 } };
  }
  if (agentxEvidence(m).status === 'verified') return;
  // The preceding review pass already required exact whole-window sums for
  // these two markers. Do not reapply warmup or clear its held cache fields.
  if (
    row.csv &&
    (m.server_warmup_requests_excluded || m.server_request_histogram_verified) &&
    !m.server_token_coverage_mismatch &&
    agentxEvidence({ ...m, server_counter_pair_verified: 1 }).status === 'verified'
  )
    return { id, revision, patch: { ...original, server_counter_pair_verified: 1 } };
  const priorUsage = responseUsage(m);
  const change = await inspectRow(row, priorUsage ? undefined : profile);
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
  if (profile && agentxEvidence(metrics).status !== 'verified')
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

async function main() {
  const url = process.env.REVIEW_CHILD_URL ?? '';
  const { branch, endpoint } = checkChild(
    url,
    process.env.REVIEW_BRANCH_ID ?? '',
    process.env.REVIEW_CHILD_IDENTITY ?? '',
  );
  const sql = createAdminSql({ url, max: 4, onnotice: () => {} });
  try {
    const [proof] =
      await sql`select current_database() db,current_setting('neon.branch_id') br,current_setting('neon.endpoint_id') ep`;
    assert.ok(
      proof?.db === 'neondb' && proof.br === branch && proof.ep === endpoint,
      'Child session mismatch',
    );
    console.log('Verified neondb branch and endpoint against review digest');
    const changes: NonNullable<Awaited<ReturnType<typeof reviewChange>>>[] = [];
    let last = '0';
    for (;;) {
      const rows = await sql<(Row & { trace: string })[]>`
        select b.id,b.xmin::text revision,b.metrics,a.id as trace,a.server_metrics_csv csv,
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
          and b.id>${last}
        order by b.id limit 32`;
      if (rows.length === 0) break;
      for (let offset = 0; offset < rows.length; offset += 4) {
        await Promise.all(
          rows.slice(offset, offset + 4).map(async (row) => {
            const change = await reviewChange(row, () =>
              readTraceProfileLines(sql, Number(row.trace)),
            );
            if (change) changes.push(change);
          }),
        );
      }
      last = rows.at(-1)!.id;
    }
    console.log('Validated server-only candidates:', changes.length);
    if (changes.length === 0) return;
    // One transaction after the full dry run. A concurrent ingest changes
    // xmin, causing a count mismatch and rolling the whole update back.
    await sql.begin(async (tx) => {
      const [identity] =
        await tx`select current_database() db,current_setting('neon.branch_id') br,current_setting('neon.endpoint_id') ep`;
      assert.ok(identity?.db === 'neondb' && identity.br === branch && identity.ep === endpoint);
      const updated = await tx`with changes as (
          select * from jsonb_to_recordset(${JSON.stringify(changes)}::text::jsonb) x(id bigint,revision text,patch jsonb)
        )
        update benchmark_results b set metrics=(b.metrics-${fields}::text[])||changes.patch
        from changes where b.id=changes.id and b.xmin::text=changes.revision
        and b.benchmark_type='agentic_traces' and current_database()='neondb'
        and current_setting('neon.branch_id')=${branch} and current_setting('neon.endpoint_id')=${endpoint}
        returning b.id`;
      assert.ok(updated.length === changes.length, 'Concurrent change, rolling back');
    });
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
