import { responseKeys } from '../agentx-evidence';
import type { ConfigParams } from './config-cache';
import { resolveConfigTopology } from './topology';
import type { SkipTracker } from './skip-tracker';
import {
  CPU_SIDE_POWER_METRIC_KEYS,
  IDLE_POWER_METRIC_KEYS,
  isActiveTokenWeightSource,
  MEASURED_POWER_METRIC_KEYS,
  METRIC_KEYS,
  PRECISION_KEYS,
  type ActiveTokenWeightSource,
} from '@semianalysisai/inferencex-constants';
import { flattenAgenticAggRow } from './agentic-v3-flatten';
import { materializeAgentXRequestMetrics } from './agentx-request-metrics';
import { materializeFixedThroughput } from './fixed-throughput';
import { hasRealPoolSplit, perPoolThroughputPatch } from './disagg-throughput';
import { preferFullResponseMetrics } from './full-response-interactivity';
import {
  resolveModelKey,
  hwBaseKey,
  hwToGpuKey,
  normalizeFramework,
  normalizePrecision,
  normalizeSpecMethod,
  parseNum,
  parseInt2,
} from './normalizers';
import { normalizeLegacyTpuRow } from './tpu-normalization';
import { resolveRunFramework } from './run-framework-overrides';
import { extractRuntimeMetadata } from './runtime-metadata';

export { flattenAgenticAggRow };

const NON_METRIC_KEYS = new Set([
  'hw',
  'model',
  'framework',
  'precision',
  'infmax_model_prefix',
  'isl',
  'osl',
  'conc',
  'image',
  'recipe_fingerprint',
  'run_attempt',
  'recipe-fingerprint',
  'disagg',
  'is_multinode',
  'spec_decoding',
  'tp',
  'ep',
  'dp_attention',
  'prefill_tp',
  'prefill_ep',
  'prefill_dp_attention',
  'prefill_num_workers',
  'decode_tp',
  'decode_ep',
  'decode_dp_attention',
  'decode_num_workers',
  'num_gpus',
  'fixed_throughput_version',
  'fixed_latency_ms',
  'throughput_gpu_count',
  'num_prefill_gpu',
  'num_decode_gpu',
  'num_aggregate_gpu',
  'scenario_type',
  'users',
  'offload_mode',
  'num_requests_total',
  'num_requests_successful',
  'kv_offloading',
  'kv_offload_backend',
  'kv_p2p_transfer',
  'router',
  'spec_algorithm',
  'spec_draft_model',
  'request_metrics',
  'server_metrics',
  'server_metrics_metadata',
  'server_metrics_ingest_version',
  'server_phase_cancellations',
  'server_phase_response_errors',
  'server_phase_request_errors',
  'server_phase_fingerprint',
  'server_counter_pair_verified',
  'server_mixed_window',
  'server_trace_identity_mismatch',
  'server_kv_ingest_version',
  'server_cache_incomplete',
  'server_cache_tiers_verified',
  'server_token_coverage_mismatch',
  'server_warmup_requests_excluded',
  'server_cache_worker_excess_requests',
  'server_request_histogram_verified',
  ...responseKeys,
  'dataset',
  'workers',
  'power_invalid_reasons',
  'power_audit',
  'active_token_weight_source',
  'benchmark_outcome',
  'require_power',
]);

export type BenchmarkType = 'single_turn' | 'agentic_traces';

function descriptorToOnOff(v: unknown): string | null {
  return typeof v === 'string' && v.length > 0 ? (v === 'none' ? 'off' : 'on') : null;
}

export interface WorkerPower {
  role: string;
  worker_idx: number;
  hosts?: string[];
  num_gpus: number;
  avg_power_w: number;
  avg_temp_c?: number;
  peak_temp_c?: number;
  avg_util_pct?: number;
  avg_mem_used_mb?: number;
}

export interface PowerAudit {
  window_start_unix?: number;
  window_end_unix?: number;
  expected_gpu_count?: number;
  observed_gpu_count?: number;
  sample_count?: number;
  max_sample_gap_s?: number;
  producer_sha?: string | null;
  exporter_image_sha256?: string | null;
  source?: string;
  observed_gpu_ids?: string[];
  cpu?: PowerAuditCpu;
  warnings?: string[];
  warning_details?: string[];
  idle_window_start_unix?: number;
  idle_window_end_unix?: number;
  idle_sample_count?: number;
  idle_reason_codes?: string[];
}

export const POWER_AUDIT_CPU_SENSOR_KINDS = [
  'module',
  'grace_socket',
  'vera_socket',
  'dcgm_cpu_rail',
  'rapl_package',
] as const;

export interface PowerAuditCpu {
  sensor_kind?: (typeof POWER_AUDIT_CPU_SENSOR_KINDS)[number];
  source?: string;
  expected_sockets?: number;
  observed_sockets?: number;
  sample_row_count?: number;
  reason_codes?: string[];
}

export interface BenchmarkParams {
  config: ConfigParams;
  benchmarkType: BenchmarkType;
  isl: number | null;
  osl: number | null;
  conc: number;
  offloadMode: string;
  image: string | null;
  recipeFingerprint: string | null;
  metrics: Record<string, number>;
  /** Cache tiers and pools measured or invalidated by the CSV, excluding producer fallbacks. */
  agentxScrapeKeys?: string[];
  workers?: WorkerPower[];
  powerInvalidReasons?: string[];
  powerAudit?: PowerAudit;
  /** Set only when the row also keeps both per-query energy percentiles. */
  activeTokenWeightSource?: ActiveTokenWeightSource;
}

export interface MapBenchmarkRowOptions {
  /** Unofficial-run overlays keep rows whose model or hardware has no registry entry, keyed by the raw identity. */
  allowUnregistered?: boolean;
}

export function isAgenticRow(row: Record<string, unknown>): boolean {
  return String(row.scenario_type ?? '').startsWith('agentic');
}

/**
 * Describes a mapped row the producer marked `require_power` whose power is not valid, else null.
 * REQUIRE_POWER failed that point, but AgentX results upload even from a failed job.
 * The reason prefers the producer's `power_missing`, which says why no power package arrived.
 */
export function requiredPowerFailure(
  raw: Record<string, unknown>,
  point: BenchmarkParams,
): string | null {
  if (raw.require_power !== true || point.metrics.power_valid === 1) return null;
  const { model, hardware, framework, precision } = point.config;
  const why =
    typeof raw.power_missing === 'string'
      ? `power_missing ${raw.power_missing}`
      : point.metrics.power_valid === undefined
        ? 'no power verdict'
        : `power_invalid_reasons ${(point.powerInvalidReasons ?? []).join(',') || 'none recorded'}`;
  return `${model} ${hardware} ${framework} ${precision} ${point.benchmarkType} conc ${point.conc}: ${why}`;
}

export function mapBenchmarkRow(
  row: Record<string, any>,
  tracker: SkipTracker,
  islOslFallback?: { isl: number; osl: number } | null,
  runId?: string | number | null,
  options: MapBenchmarkRowOptions = {},
): BenchmarkParams | null {
  // All readers, including unofficial runs, must use the same units and denominators.
  if ('request_signals' in row && 'fixed_throughput_version' in row) {
    throw new Error('Benchmark row declares both AgentX and fixed-sequence measurements');
  }
  row = materializeFixedThroughput(materializeAgentXRequestMetrics(row));
  row = normalizeLegacyTpuRow(flattenAgenticAggRow(row), runId);
  if (row.benchmark_outcome?.status === 'failed') {
    tracker.skips.failedRun++;
    return null;
  }

  const modelKey =
    resolveModelKey(row) ?? (options.allowUnregistered ? unregisteredModelKey(row) : null);
  if (!modelKey) {
    tracker.skips.unmappedModel++;
    const raw = String(row.infmax_model_prefix ?? row.model ?? '');
    if (raw) tracker.unmappedModels.add(raw);
    return null;
  }

  const hw = String(row.hw ?? '');
  const gpuKey = hwToGpuKey(hw) ?? (options.allowUnregistered ? hwBaseKey(hw) || null : null);
  if (!gpuKey) {
    tracker.skips.unmappedHw++;
    if (hw) tracker.unmappedHws.add(hw);
    return null;
  }

  const isAgentic = isAgenticRow(row);
  const benchmarkType: BenchmarkType = isAgentic ? 'agentic_traces' : 'single_turn';

  const isl = isAgentic ? null : (parseInt2(row.isl) ?? islOslFallback?.isl ?? null);
  const osl = isAgentic ? null : (parseInt2(row.osl) ?? islOslFallback?.osl ?? null);
  const conc = isAgentic ? (parseInt2(row.users) ?? parseInt2(row.conc)) : parseInt2(row.conc);
  if (!conc || (!isAgentic && (!isl || !osl))) {
    tracker.skips.noIslOsl++;
    return null;
  }

  if (
    typeof row.num_requests_successful === 'number' &&
    row.num_requests_successful === 0 &&
    typeof row.num_requests_total === 'number'
  ) {
    tracker.skips.failedRun++;
    return null;
  }

  const offloadModeRaw =
    typeof row.offload_mode === 'string' && row.offload_mode.length > 0
      ? row.offload_mode
      : (descriptorToOnOff(row.kv_offloading) ?? descriptorToOnOff(row.offloading) ?? 'off');

  const { framework: declaredFramework, disagg: frameworkDisagg } = normalizeFramework(
    String(row.framework ?? ''),
    row.disagg,
  );
  const { framework } = resolveRunFramework(runId, declaredFramework);
  const precision = normalizePrecision(String(row.precision ?? ''));
  if (!PRECISION_KEYS.has(precision)) {
    tracker.unmappedPrecisions.add(precision);
  }
  const specMethod = normalizeSpecMethod(row.spec_decoding);

  const topology = resolveConfigTopology(row, framework, frameworkDisagg);
  let metrics = captureNumericMetrics(row, tracker);
  normalizePowerContractMetrics(row, metrics);
  if (isAgentic) metrics = preferFullResponseMetrics(metrics);
  if (
    isAgentic &&
    hasRealPoolSplit({
      disagg: topology.disagg,
      num_prefill_gpu: topology.numPrefillGpu,
      num_decode_gpu: topology.numDecodeGpu,
      prefill_num_workers: topology.prefillNumWorkers,
      decode_num_workers: topology.decodeNumWorkers,
    })
  ) {
    const perPool = perPoolThroughputPatch(metrics, topology.numPrefillGpu, topology.numDecodeGpu);
    if (perPool) Object.assign(metrics, perPool);
  }
  if (!topology.disagg && (metrics.prefill_pp !== undefined || metrics.decode_pp !== undefined)) {
    const pp = Math.max(metrics.prefill_pp ?? 1, metrics.decode_pp ?? 1);
    metrics.prefill_pp = pp;
    metrics.decode_pp = pp;
  }

  if (isAgentic) {
    (metrics as Record<string, unknown>).offload_mode = offloadModeRaw;
  }
  Object.assign(metrics, extractRuntimeMetadata(row));

  if (isAgentic) {
    for (const k of ['mean', 'median', 'p75', 'p90', 'p95', 'p99', 'p99.9']) {
      const itl = metrics[`${k}_itl`];
      if (typeof itl === 'number' && itl > 0) {
        metrics[`${k}_intvty`] = 1 / itl;
      } else {
        delete metrics[`${k}_intvty`];
      }
    }
  }

  const image = row.image ? String(row.image).replaceAll('#', '/') : null;
  const rawRecipeFingerprint = row.recipe_fingerprint ?? row['recipe-fingerprint'];
  const recipeFingerprint =
    typeof rawRecipeFingerprint === 'string' && rawRecipeFingerprint.trim().length > 0
      ? rawRecipeFingerprint.trim()
      : null;

  const powerWithheld = scrubWithheldPowerMetrics(metrics);
  const workers = powerWithheld ? undefined : extractWorkers(row.workers);
  const powerInvalidReasons = extractPowerInvalidReasons(row.power_invalid_reasons);
  const powerAudit = extractPowerAudit(row.power_audit);
  const p50 = metrics.active_token_joules_per_query_p50;
  const p90 = metrics.active_token_joules_per_query_p90;
  const requestCount = metrics.active_token_request_count;
  // The app's `queryEnergy` test, so the label is never stored without a split the app draws.
  const activeTokenWeightSource =
    isActiveTokenWeightSource(row.active_token_weight_source) &&
    p50 !== undefined &&
    p90 !== undefined &&
    Number.isFinite(p50) &&
    p50 > 0 &&
    Number.isFinite(p90) &&
    p90 >= p50 &&
    requestCount !== undefined &&
    Number.isSafeInteger(requestCount) &&
    requestCount > 0
      ? row.active_token_weight_source
      : undefined;

  return {
    config: {
      hardware: gpuKey,
      framework,
      model: modelKey,
      precision,
      specMethod,
      ...topology,
    },
    benchmarkType,
    isl,
    osl,
    conc,
    offloadMode: offloadModeRaw,
    image,
    recipeFingerprint,
    metrics,
    workers,
    powerInvalidReasons,
    powerAudit,
    activeTokenWeightSource,
  };
}

function unregisteredModelKey(row: Record<string, any>): string | null {
  const raw = String(row.infmax_model_prefix ?? row.model_prefix ?? row.model ?? '').trim();
  return raw || null;
}

function captureNumericMetrics(
  row: Record<string, any>,
  tracker: SkipTracker,
): Record<string, number> {
  const metrics: Record<string, number> = {};
  for (const [rawKey, val] of Object.entries(row)) {
    if (NON_METRIC_KEYS.has(rawKey)) continue;
    if (
      row.fixed_throughput_version === 1 &&
      (rawKey === 'total_token_throughput' || rawKey === 'output_throughput')
    )
      continue;
    const n = parseNum(val);
    if (n === undefined) continue;
    metrics[rawKey] = n;
    if (!METRIC_KEYS.has(rawKey)) tracker.unexpectedMetrics.add(rawKey);
  }
  return metrics;
}

export function normalizePowerContractMetrics(
  row: Record<string, any>,
  metrics: Record<string, number>,
): void {
  for (const field of ['power_valid', 'cpu_power_valid', 'idle_power_valid'] as const) {
    if (Object.hasOwn(row, field)) {
      const verdict = row[field];
      metrics[field] = verdict === 1 || verdict === '1' ? 1 : 0;
    } else {
      delete metrics[field];
    }
  }

  if (!Object.hasOwn(row, 'power_metric_schema_version')) {
    delete metrics.power_metric_schema_version;
    return;
  }

  const rawVersion = row.power_metric_schema_version;
  const version =
    typeof rawVersion === 'number'
      ? rawVersion
      : typeof rawVersion === 'string' && /^[1-9]\d*$/u.test(rawVersion)
        ? Number(rawVersion)
        : undefined;
  if (typeof version === 'number' && Number.isSafeInteger(version) && version > 0) {
    metrics.power_metric_schema_version = version;
  } else {
    delete metrics.power_metric_schema_version;
  }
}

export function scrubWithheldPowerMetrics(metrics: Record<string, number>): boolean {
  if (metrics.cpu_power_valid !== 1) {
    for (const key of CPU_SIDE_POWER_METRIC_KEYS) delete metrics[key];
  }
  if (metrics.idle_power_valid !== 1) {
    for (const key of IDLE_POWER_METRIC_KEYS) delete metrics[key];
  }
  if (metrics.power_valid !== 0) return false;
  for (const key of MEASURED_POWER_METRIC_KEYS) {
    if (!CPU_SIDE_POWER_METRIC_KEYS.has(key)) delete metrics[key];
  }
  return true;
}

export function extractWorkers(raw: unknown): WorkerPower[] | undefined {
  if (!Array.isArray(raw) || raw.length === 0) return undefined;
  const out: WorkerPower[] = [];
  for (const entry of raw) {
    if (!entry || typeof entry !== 'object') continue;
    const e = entry as Record<string, unknown>;
    const role = typeof e.role === 'string' ? e.role : null;
    const worker_idx = parseInt2(e.worker_idx);
    const num_gpus = parseInt2(e.num_gpus);
    const avg_power_w = parseNum(e.avg_power_w);
    if (
      role === null ||
      worker_idx === undefined ||
      num_gpus === undefined ||
      avg_power_w === undefined
    )
      continue;

    const w: WorkerPower = { role, worker_idx, num_gpus, avg_power_w };
    if (Array.isArray(e.hosts) && e.hosts.every((h) => typeof h === 'string')) {
      w.hosts = e.hosts as string[];
    }
    const avg_temp_c = parseNum(e.avg_temp_c);
    if (avg_temp_c !== undefined) w.avg_temp_c = avg_temp_c;
    const peak_temp_c = parseNum(e.peak_temp_c);
    if (peak_temp_c !== undefined) w.peak_temp_c = peak_temp_c;
    const avg_util_pct = parseNum(e.avg_util_pct);
    if (avg_util_pct !== undefined) w.avg_util_pct = avg_util_pct;
    const avg_mem_used_mb = parseNum(e.avg_mem_used_mb);
    if (avg_mem_used_mb !== undefined) w.avg_mem_used_mb = avg_mem_used_mb;
    out.push(w);
  }
  return out.length > 0 ? out : undefined;
}

const POWER_REASON_CODE_RE = /^[a-z][a-z0-9_]*$/u;
const MAX_POWER_REASON_CODES = 32;
const MAX_POWER_REASON_LENGTH = 64;
const MAX_POWER_AUDIT_SHA_LENGTH = 128;

export function extractPowerInvalidReasons(raw: unknown): string[] | undefined {
  if (!Array.isArray(raw)) return undefined;
  const out: string[] = [];
  const seen = new Set<string>();
  for (const entry of raw) {
    if (typeof entry !== 'string') continue;
    const code = entry.trim();
    if (code.length === 0 || code.length > MAX_POWER_REASON_LENGTH) continue;
    if (!POWER_REASON_CODE_RE.test(code) || seen.has(code)) continue;
    seen.add(code);
    out.push(code);
    if (out.length >= MAX_POWER_REASON_CODES) break;
  }
  return out.length > 0 ? out : undefined;
}

function auditFiniteNum(v: unknown): number | undefined {
  const n = parseNum(v);
  return n !== undefined && Number.isFinite(n) ? n : undefined;
}

function auditCount(v: unknown): number | undefined {
  const n = parseInt2(v);
  return n !== undefined && Number.isSafeInteger(n) && n >= 0 ? n : undefined;
}

function auditSha(v: unknown): string | null {
  if (typeof v !== 'string') return null;
  const s = v.trim();
  return s.length > 0 && s.length <= MAX_POWER_AUDIT_SHA_LENGTH ? s : null;
}

function extractPowerAuditCpu(raw: unknown): PowerAuditCpu | undefined {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return undefined;
  const e = raw as Record<string, unknown>;
  const cpu: PowerAuditCpu = {};
  if ((POWER_AUDIT_CPU_SENSOR_KINDS as readonly unknown[]).includes(e.sensor_kind)) {
    cpu.sensor_kind = e.sensor_kind as PowerAuditCpu['sensor_kind'];
  }
  if (typeof e.source === 'string' && e.source.length > 0 && e.source.length <= 32) {
    cpu.source = e.source;
  }
  for (const field of ['expected_sockets', 'observed_sockets', 'sample_row_count'] as const) {
    const n = auditCount(e[field]);
    if (n !== undefined) cpu[field] = n;
  }
  if (Array.isArray(e.reason_codes)) {
    cpu.reason_codes = extractPowerInvalidReasons(e.reason_codes) ?? [];
  }
  return Object.keys(cpu).length > 0 ? cpu : undefined;
}

export function extractPowerAudit(raw: unknown): PowerAudit | undefined {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return undefined;
  const e = raw as Record<string, unknown>;
  const audit: PowerAudit = {};

  const window_start_unix = auditFiniteNum(e.window_start_unix);
  if (window_start_unix !== undefined) audit.window_start_unix = window_start_unix;
  const window_end_unix = auditFiniteNum(e.window_end_unix);
  if (window_end_unix !== undefined) audit.window_end_unix = window_end_unix;
  const max_sample_gap_s = auditFiniteNum(e.max_sample_gap_s);
  if (max_sample_gap_s !== undefined) audit.max_sample_gap_s = max_sample_gap_s;
  const expected_gpu_count = auditCount(e.expected_gpu_count);
  if (expected_gpu_count !== undefined) audit.expected_gpu_count = expected_gpu_count;
  const observed_gpu_count = auditCount(e.observed_gpu_count);
  if (observed_gpu_count !== undefined) audit.observed_gpu_count = observed_gpu_count;
  const sample_count = auditCount(e.sample_count);
  if (sample_count !== undefined) audit.sample_count = sample_count;
  if (
    typeof e.source === 'string' &&
    e.source.length <= 512 &&
    /^[a-zA-Z0-9_./-]+$/u.test(e.source) &&
    !e.source.startsWith('/') &&
    !e.source.split('/').includes('..')
  )
    audit.source = e.source;
  if (Array.isArray(e.observed_gpu_ids)) {
    const ids = e.observed_gpu_ids.filter(
      (id): id is string => typeof id === 'string' && id.length > 0 && id.length <= 128,
    );
    if (ids.length > 0) audit.observed_gpu_ids = [...new Set(ids)].slice(0, 1024);
  }
  const cpu = extractPowerAuditCpu(e.cpu);
  if (cpu !== undefined) audit.cpu = cpu;
  for (const field of ['idle_window_start_unix', 'idle_window_end_unix'] as const) {
    const n = auditFiniteNum(e[field]);
    if (n !== undefined) audit[field] = n;
  }
  const idle_sample_count = auditCount(e.idle_sample_count);
  if (idle_sample_count !== undefined) audit.idle_sample_count = idle_sample_count;
  if (Array.isArray(e.idle_reason_codes)) {
    audit.idle_reason_codes = extractPowerInvalidReasons(e.idle_reason_codes) ?? [];
  }
  const warnings = extractPowerInvalidReasons(e.warnings);
  if (warnings !== undefined) {
    audit.warnings = warnings;
    audit.warning_details = Array.isArray(e.warning_details)
      ? e.warning_details
          .filter((d): d is string => typeof d === 'string' && d.length > 0 && d.length <= 256)
          .slice(0, MAX_POWER_REASON_CODES)
      : [];
  }
  const hasNumericField = Object.keys(audit).length > 0;

  audit.producer_sha = auditSha(e.producer_sha);
  audit.exporter_image_sha256 = auditSha(e.exporter_image_sha256);
  if (!hasNumericField && audit.producer_sha === null && audit.exporter_image_sha256 === null) {
    return undefined;
  }
  return audit;
}
