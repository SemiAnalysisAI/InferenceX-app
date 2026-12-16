// Review child only, project silent-pond-29172997. No default DB or run override.
import { strict as assert } from 'node:assert';
import { createHash } from 'node:crypto';
import AdmZip from 'adm-zip';
import type { TransactionSql } from 'postgres';
import { checkChild } from './review-agentx-counters';
import { createAdminSql } from './etl/db-utils';
import { prepareTraceReplay } from './etl/trace-replay-ingest';
import type { ServerMetricsContext } from './etl/server-metrics-adapters';
import { CHART_SERIES_SUMMARY_VERSION } from './etl/chart-series-summary';
import { REQUEST_TIMELINE_VERSION } from './etl/compute-request-timeline';
import { REQUEST_CHART_DATA_VERSION } from './queries/request-chart-data';
import { SEQUENCE_LENGTH_SKETCHES_VERSION } from './queries/agentic-shared';
import {
  PROFILE_INLINE_BYTES,
  readTraceProfileChunks,
  writeTraceProfileChunks,
} from './lib/trace-profile-storage';

const branch = 'br-dry-hill-aib9iap4';
const endpoint = 'ep-flat-bar-aib3do83';
const fingerprint = '3b6bfdad1c8d3bf1130cdd63abcd841da7a34ed2b20e6ec017e43e2708ed2c03';
const image = 'rocm/atom-dev:nightly_202609140645-lirzhang-triton-build';
const base =
  'https://storage.googleapis.com/inferencemax-gha-backup/2026-09-14/Run_Sweep_-__AMD__AgentX__Add_MiniMax-M3_MXFP4_ATOM_AgentX_MTP_on_MI355X___在_MI355X_上添加_MiniMax-M3_M_34834280359/artifacts/';
const points = [
  {
    id: 442141,
    conc: 40,
    suffix: '7a7b76417dc64b70c06a',
    bmk: 10356610209,
    trace: 10356630005,
    bmkHash: 'b860f70f86f21405216f6da4ce0c73e15a0889f6c90bbd11d585d0ce8ef8afb9',
    traceHash: '308d88814dc9015e674ee8daaa9a8ea172379a5c0d5dc6245bca446132a15a03',
  },
  {
    id: 442150,
    conc: 48,
    suffix: '9ec81be20a367a418ed1',
    bmk: 10385618413,
    trace: 10385623336,
    bmkHash: '5f6a12f6cb9ee87738c857b817eb19b333858aa990011d716a86da413143ac6e',
    traceHash: '9804eee735c19d8343b3adbee289f56a5bf6574ba0b1478b0c48571f847cfa01',
  },
] as const;
const hash = (data: Buffer) => createHash('sha256').update(data).digest('hex');

export function checkRestore(args: string[], url: string, identity: string) {
  const repair = args[0] === `--repair-json-${branch}`;
  assert.deepEqual(args, [repair ? `--repair-json-${branch}` : `--restore-${branch}`]);
  checkReviewUrl(url, identity);
  return repair;
}

export function checkReviewUrl(url: string, identity: string) {
  assert.ok(URL.canParse(url), 'REVIEW_CHILD_URL required');
  checkChild(url, branch, identity);
  const u = new URL(url);
  assert.ok(
    ['postgres:', 'postgresql:'].includes(u.protocol) &&
      u.pathname === '/neondb' &&
      u.hostname.split('.')[0] === endpoint &&
      u.hostname.endsWith('.neon.tech') &&
      [...u.searchParams.keys()].every((k) => ['sslmode', 'channel_binding'].includes(k)),
    'Wrong child URL',
  );
}

export function checkSession(row: Record<string, unknown> | undefined) {
  assert.ok(
    row?.db === 'neondb' && row.br === branch && row.ep === endpoint,
    'Wrong child session',
  );
}

export function checkTargets(
  rows: readonly { id: string; conc: number; trace_replay_id: unknown }[],
  repair = false,
) {
  assert.deepEqual(
    rows.map((r) => [
      String(r.id),
      r.conc,
      r.trace_replay_id === null ? null : String(r.trace_replay_id),
    ]),
    points.map((p, i) => [String(p.id), p.conc, repair ? ['8043', '8044'][i] : null]),
  );
}

async function archive(name: string, digest: string) {
  const res = await fetch(base + name, { redirect: 'error' });
  assert.ok(res.ok, `Download failed: ${res.status}`);
  const bytes = Buffer.from(await res.arrayBuffer());
  assert.equal(hash(bytes), digest);
  return new AdmZip(bytes);
}

async function prepare(p: (typeof points)[number]) {
  const key = `minimaxm3_tp4_conc${p.conc}_kvdram-lmcache_spec-mtp_fp4_atom_tp4-pp1-dcp1-pcp1-ep1-dpafalse_disagg-false_s-${p.suffix}`;
  const bmk = await archive(`bmk_agentic_${key}_${p.bmk}.zip`, p.bmkHash);
  const bmkData = bmk.readFile(`${key}.json`);
  assert.ok(bmkData);
  const row = JSON.parse(bmkData.toString());
  // The producer labelled both MTP. The spec-method correction maps them to none.
  assert.ok(
    row.conc === p.conc &&
      row.recipe_fingerprint === fingerprint &&
      row.image === image &&
      row.hw === 'cluster:mi355x-amds' &&
      row.model === 'amd/MiniMax-M3-MXFP4' &&
      row.framework === 'atom' &&
      row.precision === 'fp4' &&
      row.tp === 4 &&
      row.spec_decoding === 'mtp' &&
      row.disagg === false &&
      row.kv_offloading === 'dram' &&
      row.kv_offload_backend.name === 'lmcache',
  );
  const zip = await archive(`agentic_${key}_${p.trace}.zip`, p.traceHash);
  return prepareReviewTrace(zip, p, { framework: 'atom', disagg: false });
}

export async function prepareReviewTrace(
  zip: AdmZip,
  p: { id: number; conc: number },
  context: ServerMetricsContext,
  prefix = '',
) {
  const read = (name: string) => {
    const data = zip.readFile(`${prefix}aiperf_artifacts/${name}`);
    assert.ok(data?.length);
    return data;
  };
  const t = await prepareTraceReplay(
    read('profile_export.jsonl'),
    read('server_metrics_export.csv'),
    read('server_metrics_export.json'),
    context,
  );
  assert.deepEqual(t.warnings, []);
  const { profileGz, serverMetricsCsv, serverMetricsJsonGz, aggregateStatsJson, chartSeriesJson } =
    t;
  assert.ok(
    profileGz &&
      serverMetricsCsv &&
      serverMetricsJsonGz &&
      aggregateStatsJson &&
      chartSeriesJson &&
      t.timelineRequests &&
      t.chartWindows &&
      t.requestTimelineGz &&
      t.requestChartDataGz &&
      t.chartSeriesSummaryGz,
  );
  console.log(
    `Verified ${p.id} c${p.conc}: ${t.timelineRequests} requests, ${t.chartWindows} windows`,
  );
  return {
    ...t,
    profileGz,
    serverMetricsCsv,
    serverMetricsJsonGz,
    aggregateStatsJson,
    chartSeriesJson,
  };
}

export async function insertReviewTrace(
  tx: TransactionSql,
  t: Awaited<ReturnType<typeof prepareReviewTrace>>,
) {
  const [session] =
    await tx`select current_database() db,current_setting('neon.branch_id') br,current_setting('neon.endpoint_id') ep`;
  checkSession(session);
  const chunked = t.profileGz.length > PROFILE_INLINE_BYTES;
  const [trace] = await tx<{ id: number; stats: string; chart: string }[]>`
          insert into agentic_trace_replay(profile_export_jsonl_gz,profile_export_uncompressed_size,
            server_metrics_csv,server_metrics_csv_size,server_metrics_json_gz,server_metrics_json_uncompressed_size,
            aggregate_stats,chart_series,chart_series_summary_gz,chart_series_summary_version,
            request_timeline_gz,request_timeline_version,request_count,request_chart_data_gz,request_chart_data_version,
            sequence_length_sketches,sequence_length_sketches_version)
          values (${chunked ? null : t.profileGz},${t.profileSize},${t.serverMetricsCsv},${t.serverMetricsCsvSize},
            ${t.serverMetricsJsonGz},${t.serverMetricsJsonSize},convert_from(${t.aggregateStatsJson}::bytea,'UTF8')::jsonb,
            convert_from(${t.chartSeriesJson}::bytea,'UTF8')::jsonb,${t.chartSeriesSummaryGz},${CHART_SERIES_SUMMARY_VERSION},
            ${t.requestTimelineGz},${REQUEST_TIMELINE_VERSION},${t.timelineRequests},${t.requestChartDataGz},
            ${REQUEST_CHART_DATA_VERSION},${t.sequenceLengthSketches},${t.sequenceLengthSketches ? SEQUENCE_LENGTH_SKETCHES_VERSION : null})
          returning id,jsonb_typeof(aggregate_stats) stats,jsonb_typeof(chart_series) chart`;
  assert.ok(trace);
  assert.equal(trace.stats, 'object');
  assert.equal(trace.chart, 'object');
  if (chunked) await writeTraceProfileChunks(tx, trace.id, t.profileGz);
  return trace;
}

async function main(args: string[]) {
  const checkOnly = args.length === 1 && args[0] === '--check-archives';
  const url = checkOnly ? '' : (process.env.REVIEW_CHILD_URL ?? '');
  const repair = !checkOnly && checkRestore(args, url, process.env.REVIEW_CHILD_IDENTITY ?? '');
  const traces: Awaited<ReturnType<typeof prepare>>[] = [];
  for (const p of points) traces.push(await prepare(p));
  if (checkOnly) return;
  const sql = createAdminSql({ url, max: 1 });
  try {
    await sql.begin(async (tx) => {
      const [session] =
        await tx`select current_database() db,current_setting('neon.branch_id') br,current_setting('neon.endpoint_id') ep`;
      checkSession(session);
      const rows = await tx<
        { id: string; conc: number; trace_replay_id: string | null; before_hash: string }[]
      >`
        select b.id,b.conc,b.trace_replay_id,md5((to_jsonb(b)-'trace_replay_id')::text) before_hash
        from benchmark_results b join workflow_runs w on w.id=b.workflow_run_id join configs c on c.id=b.config_id
        where b.id in (442141,442150) and w.github_run_id=34834280359 and w.run_attempt=2
          and b.recipe_fingerprint=${fingerprint} and b.image=${image} and b.offload_mode='on'
          and b.benchmark_type='agentic_traces' and b.isl is null and b.osl is null
          and c.id=1577 and c.model='minimaxm3' and c.framework='atom' and c.hardware='mi355x'
          and c.precision='fp4' and c.spec_method='none' and not c.disagg and not c.is_multinode
          and c.prefill_tp=4 and c.decode_tp=4 and c.prefill_ep=1 and c.decode_ep=1
          and not c.prefill_dp_attention and not c.decode_dp_attention
          and c.prefill_num_workers=0 and c.decode_num_workers=0 and c.num_prefill_gpu=4 and c.num_decode_gpu=4
        order by b.id for update of b for share of c,w`;
      checkTargets(rows, repair);
      if (repair) {
        // Lock and authenticate BOTH linked replays before changing either one.
        for (const [i, t] of traces.entries()) {
          const row = rows[i]!;
          const traceId = Number(row.trace_replay_id);
          const [stored] = await tx`
            select encode(sha256(a.server_metrics_csv),'hex') csv,
              encode(sha256(a.server_metrics_json_gz),'hex') metrics
            from agentic_trace_replay a
            where a.id=${traceId} and a.id in (8043,8044)
              and jsonb_typeof(a.aggregate_stats)='string' and jsonb_typeof(a.chart_series)='string'
              and jsonb_typeof((a.aggregate_stats #>> '{}')::jsonb)='object'
              and jsonb_typeof((a.chart_series #>> '{}')::jsonb)='object'
              and not exists (select 1 from benchmark_results b where b.trace_replay_id=a.id and b.id<>${row.id})
            for update of a`;
          assert.equal(stored?.csv, hash(t.serverMetricsCsv));
          assert.equal(stored?.metrics, hash(t.serverMetricsJsonGz));
          const digest = createHash('sha256');
          for await (const part of readTraceProfileChunks(tx, traceId)) digest.update(part);
          assert.equal(digest.digest('hex'), hash(t.profileGz));
        }
        const fixed = await tx`
          update agentic_trace_replay
          set aggregate_stats=(aggregate_stats #>> '{}')::jsonb,
              chart_series=(chart_series #>> '{}')::jsonb
          where id in (8043,8044) and jsonb_typeof(aggregate_stats)='string' and jsonb_typeof(chart_series)='string'
          returning jsonb_typeof(aggregate_stats) stats,jsonb_typeof(chart_series) chart`;
        assert.equal(fixed.length, 2);
        for (const result of fixed) {
          assert.equal(result.stats, 'object');
          assert.equal(result.chart, 'object');
        }
        return;
      }
      // Normal ingest also edits benchmark metrics. Insert only the prepared replay here.
      for (const [i, t] of traces.entries()) {
        const row = rows[i]!;
        const trace = await insertReviewTrace(tx, t);
        const changed = await tx`update benchmark_results set trace_replay_id=${trace.id}
          where id=${row.id} and trace_replay_id is null returning id`;
        assert.equal(changed.length, 1);
        const [after] = await tx`select md5((to_jsonb(b)-'trace_replay_id')::text) unchanged,
          encode(sha256(a.server_metrics_csv),'hex') csv,encode(sha256(a.server_metrics_json_gz),'hex') metrics
          from benchmark_results b join agentic_trace_replay a on a.id=b.trace_replay_id
          where b.id=${row.id} and a.id=${trace.id}`;
        assert.equal(after?.unchanged, row.before_hash);
        assert.equal(after?.csv, hash(t.serverMetricsCsv));
        assert.equal(after?.metrics, hash(t.serverMetricsJsonGz));
        const digest = createHash('sha256');
        for await (const part of readTraceProfileChunks(tx, trace.id)) digest.update(part);
        assert.equal(digest.digest('hex'), hash(t.profileGz));
      }
    });
    console.log(
      repair
        ? `Corrected JSON encoding for 8043 and 8044 on ${branch}`
        : `Restored only the trace links for 442141 and 442150 on ${branch}`,
    );
  } finally {
    await sql.end();
  }
}

if (import.meta.main)
  main(process.argv.slice(2)).catch((error: unknown) => {
    console.error(
      error instanceof assert.AssertionError ? error.message : 'Child trace restore failed',
    );
    process.exitCode = 1;
  });
