import { errorMessage } from '../lib/error-message';
import { readTraceProfileLines } from '../lib/trace-profile-storage';

import type { DbClient } from '../connection.js';
import {
  percentilesOf,
  pushRecordIslOsl,
  readableStatsVersion,
  readNum,
  sequenceLengthSketches,
  STATS_VERSION,
  writeBackTraceReplayJsonb,
  type MetricPercentiles,
  type SequenceLengthSketches,
} from './agentic-shared';

export interface DerivedAgenticMetric {
  id: number;
  p75_e2e_norm_intvty: number | null;
  p90_e2e_norm_intvty: number | null;
}

export type DerivedAgenticMetricMap = Record<number, DerivedAgenticMetric>;

interface StoredAggregateStats {
  version: number;
  isl: MetricPercentiles | null;
  osl: MetricPercentiles | null;
  kvCacheUtil: MetricPercentiles | null;
  prefixCacheHitRate: MetricPercentiles | null;
  e2elPerOsl: MetricPercentiles | null;
  sequenceLengths: SequenceLengthSketches;
}

interface StoredDerivedRow {
  benchmark_result_id: number;
  version: unknown;
  e2el_per_osl_p75: unknown;
  e2el_per_osl_p90: unknown;
  kv_cache_util: MetricPercentiles | null;
  prefix_cache_hit_rate: MetricPercentiles | null;
}

const QUERY_CHUNK_SIZE = 6;

interface RecordMetrics {
  request_latency?: { value?: number; unit?: string } | number;
  time_to_first_token?: { value?: number; unit?: string } | number;
  input_sequence_length?: { value?: number } | number;
  output_sequence_length?: { value?: number } | number;
}

interface RecordMetadata {
  conversation_id?: string;
  turn_index?: number;
  benchmark_phase?: string;
}

interface ProfileRecord {
  metadata?: RecordMetadata;
  metrics?: RecordMetrics;
}

interface TurnFields {
  request_latency_ms: number;
  ttft_ms: number;
  isl: number;
  osl: number;
}

function extractTurn(rec: ProfileRecord): TurnFields | null {
  const m = rec.metrics ?? {};
  const rl = readNum(m.request_latency);
  const tt = readNum(m.time_to_first_token);
  const isl = readNum(m.input_sequence_length);
  const osl = readNum(m.output_sequence_length);
  if (rl === undefined || tt === undefined || isl === undefined || osl === undefined) return null;
  if (rl <= 0 || tt <= 0 || isl <= 0 || osl <= 0) return null;
  return { request_latency_ms: rl, ttft_ms: tt, isl, osl };
}

function invertRatio(v: unknown): number | null {
  return typeof v === 'number' && Number.isFinite(v) && v > 0 ? 1 / v : null;
}

export function computeDerivedFromBlob(jsonl: string): {
  e2el_per_osl: MetricPercentiles | null;
} {
  const ratios: number[] = [];
  for (const line of jsonl.split('\n')) {
    if (!line) continue;
    let rec: ProfileRecord;
    try {
      rec = JSON.parse(line) as ProfileRecord;
    } catch {
      continue;
    }
    if (rec.metadata?.benchmark_phase && rec.metadata.benchmark_phase !== 'profiling') continue;
    const turn = extractTurn(rec);
    if (!turn) continue;
    ratios.push(turn.request_latency_ms / 1000 / turn.osl);
  }
  return { e2el_per_osl: percentilesOf(ratios) };
}

export async function computeStoredProfileDistributions(sql: DbClient, traceReplayId: number) {
  const isl: number[] = [];
  const osl: number[] = [];
  const ratios: number[] = [];
  for await (const line of readTraceProfileLines(sql, traceReplayId)) {
    if (!line) continue;
    let record: ProfileRecord;
    try {
      record = JSON.parse(line) as ProfileRecord;
    } catch {
      continue;
    }
    if (record.metadata?.benchmark_phase && record.metadata.benchmark_phase !== 'profiling')
      continue;
    pushRecordIslOsl(record, isl, osl);
    const turn = extractTurn(record);
    if (turn) ratios.push(turn.request_latency_ms / 1000 / turn.osl);
  }
  return { isl, osl, e2el_per_osl: percentilesOf(ratios) };
}

export async function getDerivedAgenticMetrics(
  sql: DbClient,
  benchmarkResultIds: number[],
): Promise<DerivedAgenticMetricMap> {
  if (benchmarkResultIds.length === 0) return {};

  const result: DerivedAgenticMetricMap = {};

  const statsRows = (await sql`
    select
      br.id as benchmark_result_id,
      atr.aggregate_stats->'version' as version,
      atr.aggregate_stats#>'{e2elPerOsl,p75}' as e2el_per_osl_p75,
      atr.aggregate_stats#>'{e2elPerOsl,p90}' as e2el_per_osl_p90,
      case when atr.aggregate_stats->'version' = to_jsonb(${STATS_VERSION}::int) then null
        else atr.aggregate_stats->'kvCacheUtil' end as kv_cache_util,
      case when atr.aggregate_stats->'version' = to_jsonb(${STATS_VERSION}::int) then null
        else atr.aggregate_stats->'prefixCacheHitRate' end as prefix_cache_hit_rate
    from benchmark_results br
    join agentic_trace_replay atr on atr.id = br.trace_replay_id
      and br.metrics->>'server_trace_identity_mismatch' is distinct from '1'
      and not (
        br.metrics->>'total_requests_completed' is not null
        and br.metrics->>'mean_input_tokens' is null
        and br.metrics->>'mean_output_tokens_actual' is null
      )
      and least(1,
        (br.metrics->>'total_requests_completed')::numeric,
        (br.metrics->>'mean_input_tokens')::numeric,
        (br.metrics->>'mean_output_tokens_actual')::numeric
      ) > 0
    where br.id = any(${benchmarkResultIds}::bigint[])
  `) as unknown as StoredDerivedRow[];

  const idsNeedingBlob: number[] = [];
  const staleRowsById = new Map<number, StoredDerivedRow>();
  for (const row of statsRows) {
    const id = Number(row.benchmark_result_id);
    if (readableStatsVersion(Number(row.version))) {
      result[id] = {
        id,
        p75_e2e_norm_intvty: invertRatio(row.e2el_per_osl_p75),
        p90_e2e_norm_intvty: invertRatio(row.e2el_per_osl_p90),
      };
    } else {
      idsNeedingBlob.push(id);
      staleRowsById.set(id, row);
    }
  }

  if (idsNeedingBlob.length === 0) return result;

  const rows: {
    benchmark_result_id: number;
    trace_replay_id: number;
    has_server_metrics: boolean;
  }[] = [];
  for (let i = 0; i < idsNeedingBlob.length; i += QUERY_CHUNK_SIZE) {
    const chunk = idsNeedingBlob.slice(i, i + QUERY_CHUNK_SIZE);
    const chunkRows = (await sql`
      select
        br.id as benchmark_result_id,
        atr.id as trace_replay_id,
        atr.server_metrics_json_gz is not null as has_server_metrics
      from benchmark_results br
      join agentic_trace_replay atr on atr.id = br.trace_replay_id
        and br.metrics->>'server_trace_identity_mismatch' is distinct from '1'
        and not (
          br.metrics->>'total_requests_completed' is not null
          and br.metrics->>'mean_input_tokens' is null
          and br.metrics->>'mean_output_tokens_actual' is null
        )
        and least(1,
          (br.metrics->>'total_requests_completed')::numeric,
          (br.metrics->>'mean_input_tokens')::numeric,
          (br.metrics->>'mean_output_tokens_actual')::numeric
        ) > 0
      where br.id = any(${chunk}::bigint[])
        and (atr.profile_export_jsonl_gz is not null or atr.profile_export_chunk_count > 0)
    `) as { benchmark_result_id: number; trace_replay_id: number; has_server_metrics: boolean }[];
    rows.push(...chunkRows);
  }

  for (const row of rows) {
    const id = Number(row.benchmark_result_id);
    try {
      const { isl, osl, e2el_per_osl } = await computeStoredProfileDistributions(
        sql,
        Number(row.trace_replay_id),
      );
      result[id] = {
        id,
        p75_e2e_norm_intvty: invertRatio(e2el_per_osl?.p75),
        p90_e2e_norm_intvty: invertRatio(e2el_per_osl?.p90),
      };

      const prior = staleRowsById.get(id);
      const kvCacheUtil = prior?.kv_cache_util ?? null;
      const prefixCacheHitRate = prior?.prefix_cache_hit_rate ?? null;
      if (kvCacheUtil || prefixCacheHitRate || !row.has_server_metrics) {
        const merged: StoredAggregateStats = {
          version: STATS_VERSION,
          isl: percentilesOf(isl),
          osl: percentilesOf(osl),
          kvCacheUtil,
          prefixCacheHitRate,
          e2elPerOsl: e2el_per_osl,
          sequenceLengths: sequenceLengthSketches(isl, osl),
        };
        writeBackTraceReplayJsonb(sql, 'aggregate_stats', Number(row.trace_replay_id), merged);
      }
    } catch (error) {
      console.warn(
        `[derived-agentic-metrics] no E2E normalized interactivity for benchmark_result_id=${id}, ` +
          `trace_replay_id=${row.trace_replay_id}. Its stored profile could not be read (${errorMessage(error)})`,
      );
    }
  }
  return result;
}
