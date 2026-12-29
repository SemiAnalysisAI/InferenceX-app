/**
 * Transforms raw BenchmarkRow[] from the API into InferenceData[] for charts.
 */

import {
  benchmarkCurveScope,
  benchmarkLineScope,
  DB_MODEL_TO_DISPLAY,
} from '@semianalysisai/inferencex-constants';

import chartDefinitions from '@/components/inference/metric-registry';
import type {
  AggDataEntry,
  ChartDefinition,
  HardwareConfig,
  InferenceData,
} from '@/components/inference/types';
import {
  createChartDataPoint,
  deploymentChipCount,
  getHardwareKey,
} from '@/lib/charts/chart-utils';
import {
  DEFAULT_TCO_BASIS,
  getGpuSpecs,
  type GpuSpecs,
  type TcoBasis,
} from '@/lib/catalog/constants';
import { Percentile } from '@/lib/catalog/data-mappings';
import { getInferenceHardwareConfig } from '@/lib/benchmarks/inference-labels';
import { isPersistedBenchmarkId } from '@/lib/benchmarks/benchmark-id';
import { cacheUnavailable, counterStatus } from '@/lib/benchmarks/server-evidence';
import { activeTokenEnergy } from '@/lib/power/active-token-energy';
import { idleGpuWatts } from '@/lib/power/measured-gpu-watts';
import { queryEnergy } from '@/lib/power/query-energy';
import { resolvePowerTier } from '@/lib/power/power-tier';
import type { SystemPowerModeler } from '@/lib/power/system-power-modeler';
import type { BenchmarkRow } from '@/lib/api/api';
import {
  DEFAULT_CHIP_BASIS,
  inputTputPerTotalChip,
  rowsWithChipBasis,
  storedPoolChips,
  withChipBasis,
  type ChipBasis,
  type ChipBasisRow,
} from '@/lib/benchmarks/chip-basis';

/**
 * Producer schema version whose unprefixed `joules_per_*` fields are documented
 * as whole-deployment energy. Mirrors `POWER_METRIC_SCHEMA_VERSION` in the
 * runner's `utils/aggregate_power.py`; bump both together when the semantics of
 * those fields change again.
 */
const WHOLE_DEPLOYMENT_ENERGY_SCHEMA_VERSION = 2;

export type LatencyPercentile = 'mean' | 'median' | Percentile | 'p95' | 'p99' | 'p99.9';

interface AgenticPercentileKeys {
  fullResponseItl: string;
  itl: string;
  ttlt: string;
  e2el: string;
  tpot: string;
  intvty: string;
  ttft: string;
}

function agenticKeys(suffix: LatencyPercentile): AgenticPercentileKeys {
  return {
    fullResponseItl: `${suffix}_full_response_itl`,
    itl: `${suffix}_itl`,
    ttlt: `${suffix}_ttlt`,
    e2el: `${suffix}_e2el`,
    tpot: `${suffix}_tpot`,
    intvty: `${suffix}_intvty`,
    ttft: `${suffix}_ttft`,
  };
}

const AGENTIC_KEYS_BY_PERCENTILE: Record<LatencyPercentile, AgenticPercentileKeys> = {
  mean: agenticKeys('mean'),
  median: agenticKeys('median'),
  [Percentile.P75]: agenticKeys(Percentile.P75),
  [Percentile.P90]: agenticKeys(Percentile.P90),
  p95: agenticKeys('p95'),
  p99: agenticKeys('p99'),
  'p99.9': agenticKeys('p99.9'),
};
const AGENTIC_PERCENTILE_KEYS = Object.values(AGENTIC_KEYS_BY_PERCENTILE);

function hasFullResponseItl(raw: Record<string, number>): boolean {
  return AGENTIC_PERCENTILE_KEYS.some((keys) => typeof raw[keys.fullResponseItl] === 'number');
}

function aliasedItl(
  raw: Record<string, number>,
  keys: AgenticPercentileKeys,
  fullResponse: boolean,
): number | undefined {
  const fullResponseItl = raw[keys.fullResponseItl];
  const itl =
    typeof fullResponseItl === 'number' && fullResponseItl > 0
      ? fullResponseItl
      : fullResponse
        ? undefined
        : raw[keys.itl];
  return typeof itl === 'number' && itl > 0 ? itl : undefined;
}

/**
 * Agentic trace-replay runs (`benchmark_type === 'agentic_traces'`) emit ttft/ttlt/itl
 * but not the intvty/e2el/tpot keys the chart pipeline expects. Bridge them here:
 *   e2el   ≡ ttlt   (time-to-last-token == end-to-end latency)
 *   tpot   ≡ itl    (time-per-output-token == inter-token-latency for single-output)
 *   intvty ≡ 1/itl  (tok/s from the user's perspective)
 *
 * e2el/tpot only fill gaps (existing fields win). `intvty` is ALWAYS 1/itl:
 * derived where itl is valid, overriding any artifact-supplied value, AND any
 * artifact `*_intvty` is DROPPED where itl is absent/zero/invalid rather than
 * passed through. The harness definition of `*_intvty` has drifted (some versions
 * emit `p(1/ITL)`, which inverts percentile order), so for a slow-tail selector
 * interactivity must be `1/p(ITL)`. This matches the ingest mapper for official
 * rows; doing it here keeps overlay / `?unofficialrun=` rows (transformed live
 * from raw artifacts, never through the DB) on the same single definition.
 */
function applyAgenticMetricAliases(raw: Record<string, number>): Record<string, number> {
  const m: Record<string, number> = { ...raw };
  const fullResponse = hasFullResponseItl(raw);
  for (const keys of AGENTIC_PERCENTILE_KEYS) {
    const itl = aliasedItl(raw, keys, fullResponse);
    const ttlt = raw[keys.ttlt];
    if (m[keys.e2el] === undefined && ttlt !== undefined) m[keys.e2el] = ttlt;
    if (itl === undefined) {
      delete m[keys.itl];
      delete m[keys.intvty];
    } else {
      m[keys.itl] = itl;
      if (m[keys.tpot] === undefined) m[keys.tpot] = itl;
      m[keys.intvty] = 1 / itl;
    }
  }
  if (typeof raw.std_full_response_itl === 'number') {
    m.std_itl = raw.std_full_response_itl;
  }
  if (typeof raw.std_full_response_intvty === 'number') {
    m.std_intvty = raw.std_full_response_intvty;
  }
  return m;
}

export function rowLatencyMetric(
  row: Pick<BenchmarkRow, 'benchmark_type' | 'metrics'>,
  percentile: LatencyPercentile,
  metric: 'intvty' | 'e2el' | 'ttft',
): number {
  const raw = row.metrics;
  const keys = AGENTIC_KEYS_BY_PERCENTILE[percentile];
  if (row.benchmark_type !== 'agentic_traces' || metric === 'ttft') return raw[keys[metric]] ?? 0;
  if (metric === 'e2el')
    return (raw[keys.e2el] === undefined ? raw[keys.ttlt] : raw[keys.e2el]) ?? 0;
  const itl = aliasedItl(raw, keys, hasFullResponseItl(raw));
  return itl === undefined ? 0 : 1 / itl;
}

export interface AggDataEntryOptions {
  /**
   * Estimates the row's modeled system power. Without it `modeledSystemPower` stays undefined.
   * Browser callers on the inference chart pass the lazily loaded model (`useSystemPowerModeler`).
   */
  modelSystemPower?: SystemPowerModeler;
}

function aggregateUsesPrefill(row: BenchmarkRow): boolean {
  return (
    !row.disagg &&
    (row.decode_tp <= 0 ||
      row.decode_ep <= 0 ||
      (row.decode_num_workers <= 0 &&
        row.num_decode_gpu <= 0 &&
        (row.prefill_num_workers > 0 || row.num_prefill_gpu > 0)))
  );
}

function aggregatePipelineParallel(
  row: BenchmarkRow,
  m: Record<string, number>,
  usesPrefill: boolean,
): number | undefined {
  return !row.disagg && (m.prefill_pp !== undefined || m.decode_pp !== undefined)
    ? Math.max(m.prefill_pp ?? 1, m.decode_pp ?? 1)
    : usesPrefill
      ? m.prefill_pp
      : m.decode_pp;
}

export function benchmarkRowPhysicalChips(row: BenchmarkRow): number {
  const usesPrefill = aggregateUsesPrefill(row);
  return deploymentChipCount(
    {
      disagg: row.disagg,
      num_prefill_gpu: row.num_prefill_gpu,
      num_decode_gpu: row.num_decode_gpu,
      prefill_num_workers: row.prefill_num_workers,
      decode_num_workers: row.decode_num_workers,
      ...storedPoolChips(row.metrics),
      tp: usesPrefill ? row.prefill_tp : row.decode_tp,
      pp: aggregatePipelineParallel(row, row.metrics, usesPrefill),
    },
    row.hardware,
  );
}

export function rowToAggDataEntry(
  row: ChipBasisRow,
  { modelSystemPower }: AggDataEntryOptions = {},
): AggDataEntry {
  const isAgentic = row.benchmark_type === 'agentic_traces';
  const m = isAgentic ? applyAgenticMetricAliases(row.metrics) : row.metrics;
  const status = isAgentic ? counterStatus(m) : undefined;
  const totalsBlocked = status !== undefined && status !== 'verified';
  const cacheBlocked = isAgentic && cacheUnavailable(m);
  const usesPrefill = aggregateUsesPrefill(row);
  const aggregateTp = usesPrefill ? row.prefill_tp : row.decode_tp;
  const aggregateEp = usesPrefill ? row.prefill_ep : row.decode_ep;
  const aggregatePp = aggregatePipelineParallel(row, m, usesPrefill);
  const aggregateDpAttention = usesPrefill ? row.prefill_dp_attention : row.decode_dp_attention;
  // An explicit invalid verdict is authoritative. Legacy rows without the
  // verdict remain eligible so historical single-node measurements do not
  // disappear. Unversioned disaggregated joules are withheld because their
  // unprefixed fields changed from role-local to whole-deployment semantics.
  const measuredPowerValid = m.power_valid !== 0;
  // Match the version exactly rather than `>= 2`: an open bound would silently
  // admit a future schema whose semantics changed again, which is the exact
  // failure that made versioning necessary in the first place.
  const hasWholeDeploymentEnergySemantics =
    !row.disagg || m.power_metric_schema_version === WHOLE_DEPLOYMENT_ENERGY_SCHEMA_VERSION;
  // Tier derivation must see exactly the measured values the chart can render.
  const avgPowerW = measuredPowerValid ? m.avg_power_w : undefined;
  const p75PowerW =
    m.power_valid === 1 && m.power_metric_schema_version === 2 ? m.p75_power_w : undefined;
  const p90PowerW =
    m.power_valid === 1 && m.power_metric_schema_version === 2 ? m.p90_power_w : undefined;
  const prefillAvgPowerW = measuredPowerValid ? m.prefill_avg_power_w : undefined;
  const decodeAvgPowerW = measuredPowerValid ? m.decode_avg_power_w : undefined;
  const joulesPerSuccessfulQuery =
    measuredPowerValid && hasWholeDeploymentEnergySemantics
      ? m.joules_per_successful_query
      : undefined;
  const joulesPerOutputToken =
    measuredPowerValid && hasWholeDeploymentEnergySemantics ? m.joules_per_output_token : undefined;
  const joulesPerTotalToken =
    measuredPowerValid && hasWholeDeploymentEnergySemantics ? m.joules_per_total_token : undefined;
  const joulesPerInputToken =
    measuredPowerValid && hasWholeDeploymentEnergySemantics ? m.joules_per_input_token : undefined;
  const hasMeasuredTelemetry = [
    avgPowerW,
    p75PowerW,
    p90PowerW,
    prefillAvgPowerW,
    decodeAvgPowerW,
    joulesPerSuccessfulQuery,
    joulesPerOutputToken,
    joulesPerTotalToken,
    joulesPerInputToken,
  ].some((value) => typeof value === 'number');
  // Prefer the dedicated column (added in migration 004); fall back to the
  // legacy stash inside `metrics` for any rows ingested before that column
  // existed.
  const rawMetrics = row.metrics as Record<string, unknown>;
  const offloadMode =
    row.offload_mode ??
    (typeof rawMetrics.offload_mode === 'string' ? rawMetrics.offload_mode : undefined);
  const stringMetric = (key: string): string | undefined => {
    const value = rawMetrics[key];
    return typeof value === 'string' && value.trim().length > 0 ? value.trim() : undefined;
  };
  // Postgres bigint comes through the SQL client as a string; coerce it. Overlay
  // rows (transformed live from raw artifacts) carry no id, so `Number(undefined)`
  // is NaN — collapse any non-persisted value to undefined so downstream link /
  // fetch sites (guarded by isPersistedBenchmarkId) skip it cleanly rather than
  // emitting `?ids=NaN` or an `/infx/inference/agentic/NaN` link.
  const numericId = typeof row.id === 'number' ? row.id : Number(row.id);
  const entry: AggDataEntry = {
    rawMetricKeys: Object.keys(m),
    id: isPersistedBenchmarkId(numericId) ? numericId : undefined,
    recipe_fingerprint: row.recipe_fingerprint ?? undefined,
    hw: row.hardware,
    framework: row.framework,
    model: DB_MODEL_TO_DISPLAY[row.model] ?? row.model,
    precision: row.precision,
    hwKey: '',
    tp: aggregateTp,
    conc: row.conc,
    tput_per_gpu: m.tput_per_gpu ?? 0,
    output_tput_per_gpu: m.output_tput_per_gpu ?? 0,
    input_tput_per_gpu: m.input_tput_per_gpu ?? 0,
    mean_ttft: m.mean_ttft ?? 0,
    median_ttft: m.median_ttft ?? 0,
    std_ttft: m.std_ttft ?? 0,
    p75_ttft: m.p75_ttft ?? 0,
    p90_ttft: m.p90_ttft ?? 0,
    p95_ttft: m.p95_ttft ?? 0,
    p99_ttft: m.p99_ttft ?? 0,
    'p99.9_ttft': m['p99.9_ttft'] ?? 0,
    mean_tpot: m.mean_tpot ?? 0,
    median_tpot: m.median_tpot ?? 0,
    std_tpot: m.std_tpot ?? 0,
    p75_tpot: m.p75_tpot ?? 0,
    p90_tpot: m.p90_tpot ?? 0,
    p95_tpot: m.p95_tpot ?? 0,
    p99_tpot: m.p99_tpot ?? 0,
    'p99.9_tpot': m['p99.9_tpot'] ?? 0,
    mean_intvty: m.mean_intvty ?? 0,
    mean_tpot_intvty:
      typeof m.mean_tpot === 'number' && Number.isFinite(m.mean_tpot) && m.mean_tpot > 0
        ? 1 / m.mean_tpot
        : undefined,
    median_intvty: m.median_intvty ?? 0,
    std_intvty: m.std_intvty ?? 0,
    p75_intvty: m.p75_intvty ?? 0,
    p90_intvty: m.p90_intvty ?? 0,
    p95_intvty: m.p95_intvty ?? 0,
    p99_intvty: m.p99_intvty ?? 0,
    'p99.9_intvty': m['p99.9_intvty'] ?? 0,
    mean_itl: m.mean_itl ?? 0,
    median_itl: m.median_itl ?? 0,
    std_itl: m.std_itl ?? 0,
    p75_itl: m.p75_itl ?? 0,
    p90_itl: m.p90_itl ?? 0,
    p95_itl: m.p95_itl ?? 0,
    p99_itl: m.p99_itl ?? 0,
    'p99.9_itl': m['p99.9_itl'] ?? 0,
    mean_e2el: m.mean_e2el ?? 0,
    median_e2el: m.median_e2el ?? 0,
    std_e2el: m.std_e2el ?? 0,
    p75_e2el: m.p75_e2el ?? 0,
    p90_e2el: m.p90_e2el ?? 0,
    p95_e2el: m.p95_e2el ?? 0,
    p99_e2el: m.p99_e2el ?? 0,
    'p99.9_e2el': m['p99.9_e2el'] ?? 0,
    p75_e2e_norm_intvty: m.p75_e2e_norm_intvty,
    p90_e2e_norm_intvty: m.p90_e2e_norm_intvty,
    // Measured GPU telemetry (runner's aggregate_power.py). Left undefined for
    // rows predating the field so downstream chart code can distinguish
    // "no measurement" from "0 W" via createChartDataPoint's typeof guard.
    power_valid: m.power_valid,
    power_audit: row.power_audit ?? undefined,
    // SQL NULL and omitted legacy fields both mean no diagnostic was supplied.
    power_invalid_reasons:
      Array.isArray(row.power_invalid_reasons) && row.power_invalid_reasons.length > 0
        ? row.power_invalid_reasons
        : undefined,
    power_metric_schema_version: m.power_metric_schema_version,
    modeledSystemPower: modelSystemPower?.(row),
    power_tier: resolvePowerTier({
      powerValid: m.power_valid,
      wholeDeploymentSemantics: hasWholeDeploymentEnergySemantics,
      hasMeasuredTelemetry,
    }),
    avg_power_w: avgPowerW,
    idle_avg_power_w: measuredPowerValid ? (idleGpuWatts(m) ?? undefined) : undefined,
    p75_power_w: p75PowerW,
    p90_power_w: p90PowerW,
    joules_per_successful_query: joulesPerSuccessfulQuery,
    joules_per_output_token: joulesPerOutputToken,
    joules_per_total_token: joulesPerTotalToken,
    // Role power remains unambiguous across schema versions. Version 2 also
    // publishes explicit role energy alongside whole-deployment joules.
    prefill_avg_power_w: prefillAvgPowerW,
    decode_avg_power_w: decodeAvgPowerW,
    joules_per_input_token: joulesPerInputToken,
    prefill_joules_per_input_token: measuredPowerValid
      ? m.prefill_joules_per_input_token
      : undefined,
    decode_joules_per_output_token: measuredPowerValid
      ? m.decode_joules_per_output_token
      : undefined,
    // Cluster-wide GPU telemetry beyond power. Emitted when the perfmon CSVs
    // include the corresponding sample columns; left undefined otherwise so
    // the chart layer can distinguish "no measurement" from a real zero.
    avg_temp_c: measuredPowerValid ? m.avg_temp_c : undefined,
    peak_temp_c: measuredPowerValid ? m.peak_temp_c : undefined,
    avg_util_pct: measuredPowerValid ? m.avg_util_pct : undefined,
    avg_mem_used_mb: measuredPowerValid ? m.avg_mem_used_mb : undefined,
    // Per-worker measured power. Surfaced on BenchmarkRow as a sibling of the
    // scalar `metrics` dict (see api.ts). Narrow defensively so a malformed
    // payload can't poison downstream consumers.
    workers: measuredPowerValid && Array.isArray(row.workers) ? row.workers : undefined,
    physicalChips: deploymentChipCount(
      {
        disagg: row.disagg,
        num_prefill_gpu: row.num_prefill_gpu,
        num_decode_gpu: row.num_decode_gpu,
        prefill_num_workers: row.prefill_num_workers,
        decode_num_workers: row.decode_num_workers,
        ...storedPoolChips(row.metrics),
        tp: aggregateTp,
        pp: aggregatePp,
      },
      row.hardware,
    ),
    disagg: row.disagg,
    num_prefill_gpu: row.num_prefill_gpu,
    num_decode_gpu: row.num_decode_gpu,
    chip_basis: row.chip_basis,
    spec_decoding: row.spec_method,
    ep: aggregateEp,
    // Pipeline parallelism has no configs-table column — the ingest mapper
    // auto-captures the artifact's prefill_pp/decode_pp into the metrics
    // JSONB, so both official DB rows and live-transformed overlay rows read
    // it from there. Undefined for artifacts predating the field.
    pp: aggregatePp,
    dp_attention: aggregateDpAttention,
    dp: m.dp,
    is_multinode: row.is_multinode,
    prefill_tp: row.disagg ? row.prefill_tp : aggregateTp,
    prefill_ep: row.disagg ? row.prefill_ep : aggregateEp,
    prefill_pp: row.disagg ? m.prefill_pp : aggregatePp,
    prefill_dp_attention: row.disagg ? row.prefill_dp_attention : aggregateDpAttention,
    prefill_num_workers: row.prefill_num_workers,
    decode_tp: row.disagg ? row.decode_tp : aggregateTp,
    decode_ep: row.disagg ? row.decode_ep : aggregateEp,
    decode_pp: row.disagg ? m.decode_pp : aggregatePp,
    // Context-parallel widths are emitted by the runtime into metrics JSONB.
    // Preserve both role-shaped values even for aggregate deployments: the
    // tooltip collapses the transport-only role names for aggregate serving,
    // while disaggregated serving displays the values per role.
    prefill_dcp_size: m.prefill_dcp_size ?? m.dcp_size,
    decode_dcp_size: m.decode_dcp_size ?? m.dcp_size,
    prefill_pcp_size: m.prefill_pcp_size ?? m.pcp_size,
    prefill_dwdp_size: m.prefill_dwdp_size,
    decode_pcp_size: m.decode_pcp_size ?? m.pcp_size,
    decode_dp_attention: row.disagg ? row.decode_dp_attention : aggregateDpAttention,
    decode_num_workers: row.decode_num_workers,
    image: row.image ?? undefined,
    date: row.date,
    actualDate: (row as any).actualDate ?? row.date,
    run_url: row.run_url ?? undefined,
    curve_date: row.curve_date,
    curve_workflow_run_id: row.curve_workflow_run_id,
    benchmark_type: row.benchmark_type,
    isl: row.isl,
    osl: row.osl,
    offload_mode: offloadMode,
    kv_offloading: stringMetric('kv_offloading'),
    kv_offload_dram_gb: m.kv_offload_dram_gb,
    kv_offload_nvme_gb: m.kv_offload_nvme_gb,
    kv_offload_backend: stringMetric('kv_offload_backend'),
    kv_offload_backend_version: stringMetric('kv_offload_backend_version'),
    kv_p2p_transfer: stringMetric('kv_p2p_transfer'),
    router_name: stringMetric('router_name'),
    router_version: stringMetric('router_version'),
    spec_algorithm: stringMetric('spec_algorithm'),
    spec_draft_model: stringMetric('spec_draft_model'),
    prefill_hw: stringMetric('prefill_hw'),
    decode_hw: stringMetric('decode_hw'),
    server_gpu_cache_hit_rate: cacheBlocked ? undefined : m.server_gpu_cache_hit_rate,
    server_external_cache_hit_rate: cacheBlocked ? undefined : m.server_external_cache_hit_rate,
    server_cpu_cache_hit_rate: cacheBlocked ? undefined : m.server_cpu_cache_hit_rate,
    theoretical_cache_hit_rate: m.theoretical_cache_hit_rate,
    num_requests_total: m.num_requests_total,
    num_requests_successful: m.num_requests_successful,
    total_prompt_tokens: totalsBlocked ? undefined : m.total_prompt_tokens,
  };
  // oxlint-disable-next-line unicorn/no-immediate-mutation -- V8 gives a 128-property literal a map per object
  entry.total_generation_tokens = totalsBlocked ? undefined : m.total_generation_tokens;
  if (isAgentic) {
    // The server's own totals can include warmup or count a prompt twice.
    entry.client_prompt_tokens = Math.round(m.input_tput_tps * m.duration_seconds);
    entry.client_generation_tokens = Math.round(m.output_tput_tps * m.duration_seconds);
  }
  entry.spec_acceptance_length = m.spec_acceptance_length;
  if (status !== undefined) {
    entry.server_counter_status = status;
    entry.server_cache_available = !cacheBlocked;
  }
  if (cacheBlocked) entry.server_cache_incomplete = 1;
  if (isAgentic && m.server_profile_invalid === 1) entry.server_profile_invalid = 1;
  if (!cacheBlocked && m.server_cache_tiers_verified === 1) entry.server_cache_tiers_verified = 1;
  // Computed from the stored total-token joules, before the uncached token basis rescales them.
  const activeEnergy = activeTokenEnergy({
    benchmark_type: row.benchmark_type,
    disagg: row.disagg,
    framework: row.framework,
    kv_offloading: entry.kv_offloading,
    offload_mode: offloadMode,
    server_counter_status: status,
    server_cache_available: entry.server_cache_available,
    server_cache_incomplete: entry.server_cache_incomplete,
    server_gpu_cache_hit_rate: entry.server_gpu_cache_hit_rate,
    server_cpu_cache_hit_rate: entry.server_cpu_cache_hit_rate,
    server_external_cache_hit_rate: entry.server_external_cache_hit_rate,
    server_cache_tiers_verified: entry.server_cache_tiers_verified,
    theoretical_cache_hit_rate: m.theoretical_cache_hit_rate,
    joules_per_total_token: joulesPerTotalToken,
    joules_per_output_token: joulesPerOutputToken,
    total_prompt_tokens: entry.total_prompt_tokens,
    total_requests_completed: m.total_requests_completed,
    mean_input_tokens: m.mean_input_tokens,
  });
  if (activeEnergy) entry.active_token_energy = activeEnergy;
  // The split's mean is joules_per_successful_query, so it needs the same validity.
  const perQuery =
    joulesPerSuccessfulQuery === undefined
      ? undefined
      : queryEnergy(m, row.active_token_weight_source);
  if (perQuery) entry.query_energy = perQuery;
  return entry;
}

/**
 * Which input tokens the token-rate metrics count. `uncached` drops each
 * agentic trace's theoretically cacheable prompt prefix (its infinite-cache
 * hit rate), so throughput, cost, and energy metrics count only the new input
 * suffix plus output. Fixed-sequence prompts share no prefix, so both bases
 * are identical there.
 */
export type TokenBasis = 'total' | 'uncached';

/**
 * Rescale an agentic entry's token rates to the uncached basis in place.
 * Returns false when the entry lacks the rate or input throughput needed to
 * do so, so callers can drop it instead of mixing bases on one chart.
 */
export function applyUncachedTokenBasis(entry: AggDataEntry): boolean {
  if (entry.benchmark_type !== 'agentic_traces') return true;
  const rate = entry.theoretical_cache_hit_rate;
  if (typeof rate !== 'number' || !(rate >= 0 && rate <= 1) || !entry.input_tput_per_gpu) {
    return false;
  }
  const totalTput = entry.tput_per_gpu;
  // A disaggregated per-pool row reports input per prefill chip; the prefix
  // removed from the per-total-chip `tput_per_gpu` must use the same denominator.
  const prefixTput = (inputTputPerTotalChip(entry) ?? 0) * rate;
  entry.input_tput_per_gpu -= entry.input_tput_per_gpu * rate;
  entry.tput_per_gpu = Math.max(0, totalTput - prefixTput);
  const inputScale = rate < 1 ? 1 / (1 - rate) : undefined;
  const scaleInputJoules = (joules: number | undefined) =>
    joules === undefined || inputScale === undefined ? undefined : joules * inputScale;
  entry.joules_per_input_token = scaleInputJoules(entry.joules_per_input_token);
  entry.prefill_joules_per_input_token = scaleInputJoules(entry.prefill_joules_per_input_token);
  if (entry.joules_per_total_token !== undefined) {
    entry.joules_per_total_token = entry.tput_per_gpu
      ? (entry.joules_per_total_token * totalTput) / entry.tput_per_gpu
      : undefined;
  }
  return true;
}

/**
 * Rewrite a chart x-axis key to use a different latency percentile prefix
 * (`median_` → `p99_` etc). Only touches keys that start with a known
 * percentile prefix; leaves everything else alone.
 */
export function withPercentile(key: string, percentile: string): string {
  return key.replace(/^(?:mean|median|p75|p90|p95|p99|p99\.9)_/u, `${percentile}_`);
}

// Fixed-sequence replacement granularity is an exact generated topology.
// An append-only run may touch one TP/EP search-space row while the displayed
// curve also contains sibling topologies from the preceding snapshot.
const runScopeKey = (r: BenchmarkRow): string =>
  JSON.stringify([
    r.model,
    r.precision,
    r.hardware,
    r.framework,
    r.spec_method,
    r.disagg,
    r.is_multinode,
    r.prefill_tp,
    r.prefill_ep,
    r.prefill_dp_attention,
    r.prefill_num_workers,
    r.decode_tp,
    r.decode_ep,
    r.decode_dp_attention,
    r.decode_num_workers,
    r.benchmark_type,
    r.isl,
    r.osl,
    r.offload_mode ?? 'off',
    r.recipe_fingerprint ?? null,
    r.num_prefill_gpu,
    r.num_decode_gpu,
    r.metrics.dp ?? null,
  ]);

// AgentX run reads already reconstruct the complete logical snapshot, including
// explicit append-only ancestors. Filling from the current base would reinsert
// removed topologies or points from a later run into a historical selection.
const rowIdentityKey = (row: BenchmarkRow) =>
  row.benchmark_type === 'agentic_traces' ? benchmarkCurveScope(row) : runScopeKey(row);

/**
 * Merge run-scoped benchmark rows with the normal latest-per-config rows.
 *
 * A selected AgentX run owns every point in its curve scope. Other engines,
 * hardware, precisions and workloads retain their normal carry-forward rows.
 * Fixed-sequence rows retain exact generated-topology replacement. This also
 * keeps a same-day run selection from hiding unrelated curves.
 *
 * The selected run's point release holds each chart line it is on: an interchangeable
 * release's base rows leave that line, or a later run of that release would displace the
 * selected run when the snapshot keeps each line's latest run.
 */
export function mergeRunScopedRows(
  runRows: BenchmarkRow[],
  baseRows: BenchmarkRow[],
): BenchmarkRow[] {
  if (runRows.length === 0) return baseRows;
  const claimed = new Set(runRows.map(rowIdentityKey));
  const runReleases = new Map<string, Set<string>>();
  for (const row of runRows) {
    const line = benchmarkLineScope(row);
    runReleases.set(line, (runReleases.get(line) ?? new Set()).add(row.model));
  }
  return [
    ...runRows,
    ...baseRows.filter((row) => {
      if (claimed.has(rowIdentityKey(row))) return false;
      const releases = runReleases.get(benchmarkLineScope(row));
      return !releases || releases.has(row.model);
    }),
  ];
}

/**
 * Transform raw BenchmarkRow[] into chart-ready InferenceData[][] and HardwareConfig.
 * Returns one InferenceData[] per chart definition (e2e, interactivity).
 *
 * Converts each row to AggDataEntry once and builds its points for every chart definition
 * right away, so the entry dies with its row.
 *
 * @param percentile Optional latency percentile for the chart x-axis
 *   (default 'median'). Swaps `median_intvty`/`median_e2el` in the chart
 *   definition for the chosen percentile — only agentic rows carry the
 *   full set (median/p90/p99/p99.9) so this mainly affects that scenario.
 * @param tokenBasis Whether token-rate metrics count cached prompt prefix
 *   tokens; see {@link TokenBasis}.
 * @param chipBasis Which chips divide disaggregated input/output throughput;
 *   see {@link ChipBasis}.
 * @param modelSystemPower Estimates each row's modeled system power, as
 *   {@link AggDataEntryOptions} describes.
 */
export function transformBenchmarkRows(
  rows: BenchmarkRow[],
  percentile = 'median',
  tcoBasis: TcoBasis = DEFAULT_TCO_BASIS,
  tokenBasis: TokenBasis = 'total',
  chipBasis: ChipBasis = DEFAULT_CHIP_BASIS,
  modelSystemPower?: SystemPowerModeler,
): {
  chartData: InferenceData[][];
  hardwareConfig: HardwareConfig;
} {
  const axes = (chartDefinitions as ChartDefinition[]).map((chartDef) => ({
    xKey: withPercentile(chartDef.x, percentile) as keyof AggDataEntry,
    yKey: chartDef.y as keyof AggDataEntry,
  }));
  const specsByHw = new Map<string, GpuSpecs>();
  const pointsByHw: Record<string, InferenceData[][]> = {};
  for (const row of rowsWithChipBasis(rows, chipBasis)) {
    const entry = rowToAggDataEntry(row, { modelSystemPower });
    if (tokenBasis === 'uncached' && !applyUncachedTokenBasis(entry)) continue;
    const hwKey = getHardwareKey(entry);
    entry.hwKey = hwKey;
    let specs = specsByHw.get(hwKey);
    if (!specs) {
      specs = getGpuSpecs(hwKey, tcoBasis);
      specsByHw.set(hwKey, specs);
    }
    let charts = pointsByHw[hwKey];
    if (!charts) {
      charts = axes.map(() => Array.of<InferenceData>());
      pointsByHw[hwKey] = charts;
    }
    const point = createChartDataPoint(
      entry.date,
      entry,
      axes[0].xKey,
      axes[0].yKey,
      hwKey,
      specs,
      tcoBasis,
    );
    charts[0].push(point);
    for (let chart = 1; chart < axes.length; chart++) {
      const { xKey, yKey } = axes[chart];
      charts[chart].push({
        ...point,
        x: (entry[xKey] ?? 0) as number,
        y: (entry[yKey] ?? 0) as number,
      });
    }
  }

  const gpuConfig: HardwareConfig = {};
  const chartData = axes.map((): InferenceData[] => []);
  for (const [hwKey, charts] of Object.entries(pointsByHw)) {
    gpuConfig[hwKey] = {
      ...getInferenceHardwareConfig(hwKey, charts[0][0].model, charts[0]),
      name: hwKey,
    };
    for (let chart = 0; chart < axes.length; chart++) {
      for (const point of charts[chart]) chartData[chart].push(point);
    }
  }

  return { chartData, hardwareConfig: gpuConfig };
}

export function transformChartRowsForPrecisions(
  rows: readonly BenchmarkRow[],
  chartIndex: number,
  precisions: ReadonlySet<string>,
  percentile = 'median',
  tcoBasis: TcoBasis = DEFAULT_TCO_BASIS,
  chipBasis: ChipBasis = DEFAULT_CHIP_BASIS,
  modelSystemPower?: SystemPowerModeler,
  tokenBasis: TokenBasis = 'total',
): InferenceData[] {
  const chartDef = (chartDefinitions as ChartDefinition[])[chartIndex];
  const xKey = withPercentile(chartDef.x, percentile) as keyof AggDataEntry;
  const yKey = chartDef.y as keyof AggDataEntry;
  const pointsByHw: Record<string, InferenceData[]> = {};
  const specsByHw = new Map<string, GpuSpecs>();
  for (const row of rows) {
    const hwKey = getHardwareKey({
      hw: row.hardware,
      framework: row.framework,
      disagg: row.disagg,
      benchmark_type: row.benchmark_type,
      spec_decoding: row.spec_method,
    });
    let points = pointsByHw[hwKey];
    if (!points) {
      points = [];
      pointsByHw[hwKey] = points;
    }
    if (!precisions.has(row.precision)) continue;
    let specs = specsByHw.get(hwKey);
    if (!specs) {
      specs = getGpuSpecs(hwKey, tcoBasis);
      specsByHw.set(hwKey, specs);
    }
    const entry = rowToAggDataEntry(withChipBasis(row, chipBasis), { modelSystemPower });
    // Same rule as transformBenchmarkRows: an entry that cannot be rescaled is dropped.
    if (tokenBasis === 'uncached' && !applyUncachedTokenBasis(entry)) continue;
    entry.hwKey = hwKey;
    points.push(createChartDataPoint(entry.date, entry, xKey, yKey, hwKey, specs, tcoBasis));
  }
  return Object.values(pointsByHw).flat();
}
