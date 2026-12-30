/**
 * Additive public-API fields for `/api/v1/benchmarks` rows, computed with the
 * same code the dashboard's inference table and CSV export use, so API clients
 * see the same parallelism label, topology, configuration and P90 headline.
 *
 * Every field here is new; nothing on the stored row is renamed, removed or
 * retyped. For AgentX (agentic_traces) rows the `metrics` object is re-keyed
 * so P90 interactivity, P90 TTFT and P90 E2E latency come first, then every
 * other P90 metric, then the rest in stored order. Values are unchanged.
 */
import { rowToScenario } from '@semianalysisai/inferencex-constants';
import type { BenchmarkRow } from '@semianalysisai/inferencex-db/queries/benchmarks';

import { pointParallelismLabel } from '@/components/inference/utils/parallelism-label';
import { pointTopologyKey, topologyLabel } from '@/components/inference/utils/topology-filter';
import { rowLatencyMetric, rowToAggDataEntry } from '@/lib/benchmarks/benchmark-transform';
import { getInferenceHardwareConfig } from '@/lib/benchmarks/inference-labels';
import { Percentile } from '@/lib/catalog/data-mappings';
import { createChartDataPoint, getHardwareKey } from '@/lib/charts/chart-utils';
import { getDisplayLabel } from '@/lib/shared/utils';

/** The stat the dashboard plots by default for AgentX rows. */
export const AGENTIC_HEADLINE_STAT = 'p90';

/** Metric keys that lead `metrics` on agentic rows, in this order. */
export const AGENTIC_LEAD_METRIC_KEYS = ['p90_intvty', 'p90_ttft', 'p90_e2el'] as const;

export interface BenchmarkApiHeadline {
  /** Always `p90`: the dashboard's default stat for AgentX scenarios. */
  stat: typeof AGENTIC_HEADLINE_STAT;
  /** P90 interactivity in tok/s/user, `1 / p90 full-response ITL` as the chart plots it. */
  intvty: number | null;
  /** P90 time to first token in seconds. */
  ttft: number | null;
  /** P90 end-to-end latency in seconds (falls back to P90 TTLT on older rows). */
  e2el: number | null;
}

export interface BenchmarkApiExtras {
  /** Scenario key, e.g. `agentic-traces` or `8k/1k`; null when ISL/OSL match none. */
  scenario: string | null;
  /** GitHub Actions run id parsed from `run_url`; null without one. */
  github_run_id: string | null;
  /** GitHub Actions run attempt parsed from `run_url`; null without one. */
  github_run_attempt: number | null;
  /** Dashboard configuration label (legend name), e.g. `B300 (SGLang)`. */
  configuration: string | null;
  /** Dashboard parallelism label, e.g. `TP8`, `TEP4` or `4xTP1+1xDEP8`. */
  parallelism: string | null;
  /** Dashboard topology label (English), as the CSV Topology column. */
  topology: string | null;
  /** Physical chips the deployment occupies. */
  physical_chips: number | null;
  /** Pipeline-parallel size (chart value, else stored `metrics.pp`); null when not recorded. */
  pp: number | null;
  /** Attention data-parallel size; null when not recorded. */
  dp: number | null;
  prefill_pp: number | null;
  decode_pp: number | null;
  prefill_dcp_size: number | null;
  decode_dcp_size: number | null;
  prefill_pcp_size: number | null;
  decode_pcp_size: number | null;
  prefill_dwdp_size: number | null;
  kv_offloading: string | null;
  spec_algorithm: string | null;
  spec_draft_model: string | null;
  /** P90 latency summary; present on agentic rows only, null otherwise. */
  headline: BenchmarkApiHeadline | null;
}

export type BenchmarkApiRow = BenchmarkRow & BenchmarkApiExtras;

const finiteOrNull = (value: unknown): number | null =>
  typeof value === 'number' && Number.isFinite(value) ? value : null;

const positiveOrNull = (value: unknown): number | null => {
  const n = finiteOrNull(value);
  return n !== null && n > 0 ? n : null;
};

const stringOrNull = (value: unknown): string | null =>
  typeof value === 'string' && value.trim().length > 0 ? value.trim() : null;

const runAttemptFromUrl = (url: string | null | undefined): number | null => {
  const attempt = url?.match(/\/attempts\/(?<attempt>\d+)/u)?.groups?.attempt;
  return attempt === undefined ? null : Number(attempt);
};

/** Agentic rows: P90 interactivity/TTFT/E2EL first, other P90 keys next, then the rest. */
export function p90FirstMetrics<T extends Record<string, unknown>>(metrics: T): T {
  const ordered: Record<string, unknown> = {};
  for (const key of AGENTIC_LEAD_METRIC_KEYS) {
    if (Object.hasOwn(metrics, key)) ordered[key] = metrics[key];
  }
  for (const [key, value] of Object.entries(metrics)) {
    if (key.startsWith('p90_') && !Object.hasOwn(ordered, key)) ordered[key] = value;
  }
  for (const [key, value] of Object.entries(metrics)) {
    if (!Object.hasOwn(ordered, key)) ordered[key] = value;
  }
  return ordered as T;
}

function agenticHeadline(row: BenchmarkRow): BenchmarkApiHeadline {
  return {
    stat: AGENTIC_HEADLINE_STAT,
    intvty: positiveOrNull(rowLatencyMetric(row, Percentile.P90, 'intvty')),
    ttft: positiveOrNull(rowLatencyMetric(row, Percentile.P90, 'ttft')),
    e2el: positiveOrNull(rowLatencyMetric(row, Percentile.P90, 'e2el')),
  };
}

type DerivedExtras = Omit<
  BenchmarkApiExtras,
  'scenario' | 'github_run_id' | 'github_run_attempt' | 'headline'
>;

const EMPTY_DERIVED: DerivedExtras = {
  configuration: null,
  parallelism: null,
  topology: null,
  physical_chips: null,
  pp: null,
  dp: null,
  prefill_pp: null,
  decode_pp: null,
  prefill_dcp_size: null,
  decode_dcp_size: null,
  prefill_pcp_size: null,
  decode_pcp_size: null,
  prefill_dwdp_size: null,
  kv_offloading: null,
  spec_algorithm: null,
  spec_draft_model: null,
};

/** Every key this module adds to a stored row, in response order. */
export const BENCHMARK_API_EXTRA_KEYS = [
  'scenario',
  'github_run_id',
  'github_run_attempt',
  ...(Object.keys(EMPTY_DERIVED) as (keyof DerivedExtras)[]),
  'headline',
] as const satisfies readonly (keyof BenchmarkApiExtras)[];

function derivedExtras(row: BenchmarkRow): DerivedExtras {
  const entry = rowToAggDataEntry(row);
  const hwKey = getHardwareKey(entry);
  entry.hwKey = hwKey;
  const point = createChartDataPoint(entry.date, entry, 'p90_intvty', 'tput_per_gpu', hwKey);
  // Agentic producers record one aggregate `metrics.pp`; the chart reads only
  // prefill_pp/decode_pp, so fall back to it rather than report null.
  const storedPp = finiteOrNull(row.metrics.pp);
  const aggregatePp = row.disagg ? null : storedPp;
  return {
    configuration: getDisplayLabel(getInferenceHardwareConfig(hwKey, point.model, [point])),
    parallelism: pointParallelismLabel(point),
    topology: topologyLabel(pointTopologyKey(point), 'en'),
    physical_chips: finiteOrNull(point.physicalChips),
    pp: finiteOrNull(point.pp) ?? storedPp,
    dp: finiteOrNull(point.dp),
    prefill_pp: finiteOrNull(point.prefill_pp) ?? aggregatePp,
    decode_pp: finiteOrNull(point.decode_pp) ?? aggregatePp,
    prefill_dcp_size: finiteOrNull(point.prefill_dcp_size),
    decode_dcp_size: finiteOrNull(point.decode_dcp_size),
    prefill_pcp_size: finiteOrNull(point.prefill_pcp_size),
    decode_pcp_size: finiteOrNull(point.decode_pcp_size),
    prefill_dwdp_size: finiteOrNull(point.prefill_dwdp_size),
    kv_offloading: stringOrNull(point.kv_offloading),
    spec_algorithm: stringOrNull(point.spec_algorithm),
    spec_draft_model: stringOrNull(point.spec_draft_model),
  };
}

/**
 * One public-API row: the stored row plus the dashboard-derived extras. A row
 * the dashboard transform cannot read keeps its stored fields and gets null
 * extras, so one malformed row never fails the whole response.
 */
export function toBenchmarkApiRow(row: BenchmarkRow): BenchmarkApiRow {
  const isAgentic = row.benchmark_type === 'agentic_traces';
  const hasMetrics = typeof row.metrics === 'object' && row.metrics !== null;
  let derived = EMPTY_DERIVED;
  if (hasMetrics) {
    try {
      derived = derivedExtras(row);
    } catch {
      derived = EMPTY_DERIVED;
    }
  }
  return {
    ...row,
    ...(hasMetrics && isAgentic ? { metrics: p90FirstMetrics(row.metrics) } : {}),
    scenario: rowToScenario(row),
    github_run_id: row.run_url?.match(/\/runs\/(?<runId>\d+)/u)?.groups?.runId ?? null,
    github_run_attempt: runAttemptFromUrl(row.run_url),
    ...derived,
    headline: isAgentic && hasMetrics ? agenticHeadline(row) : null,
  };
}

export function toBenchmarkApiRows(rows: readonly BenchmarkRow[]): BenchmarkApiRow[] {
  return rows.map(toBenchmarkApiRow);
}
