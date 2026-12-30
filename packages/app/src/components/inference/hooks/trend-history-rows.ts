import type { BenchmarkRow } from '@/lib/api/api';

const TREND_METRIC_KEYS = [
  'tput_per_gpu',
  'output_tput_per_gpu',
  'input_tput_per_gpu',
  'power_valid',
  'power_metric_schema_version',
  'avg_power_w',
  'p75_power_w',
  'p90_power_w',
  'prefill_avg_power_w',
  'decode_avg_power_w',
  'joules_per_successful_query',
  'joules_per_output_token',
  'joules_per_total_token',
  'joules_per_input_token',
  'prefill_joules_per_input_token',
  'decode_joules_per_output_token',
  'server_gpu_cache_hit_rate',
  'server_cache_incomplete',
  'server_counter_status',
  'server_cache_available',
  'server_metrics_ingest_version',
  'server_token_coverage_mismatch',
  'server_cache_tiers_verified',
  'server_external_cache_hit_rate',
  'server_cpu_cache_hit_rate',
  'theoretical_cache_hit_rate',
  'total_prompt_tokens',
  'total_generation_tokens',
  'avg_total_gpu_power_w',
  'cpu_power_valid',
  'avg_cpu_socket_power_w',
  'avg_total_cpu_power_w',
  'pp',
  'prefill_pp',
  'decode_pp',
  'pcp_size',
  'prefill_pcp_size',
  'decode_pcp_size',
  'kv_offloading',
  'offload_mode',
  'kv_offload_backend',
];

const FIXED_AXIS_KEYS = ['median_intvty'];

// Legacy active-token energy compares measured prompts with the client population.
const AGENTIC_POPULATION_KEYS = [
  'total_requests_completed',
  'mean_input_tokens',
  'server_profile_invalid',
];
const AGENTIC_AXIS_KEYS = [...AGENTIC_POPULATION_KEYS, 'p90_full_response_itl'];
const AGENTIC_FALLBACK_AXIS_KEYS = [
  ...AGENTIC_POPULATION_KEYS,
  'p90_full_response_itl',
  'mean_full_response_itl',
  'median_full_response_itl',
  'p75_full_response_itl',
  'p95_full_response_itl',
  'p99_full_response_itl',
  'p99.9_full_response_itl',
  'p90_itl',
];

const METRIC_KEYS = [...TREND_METRIC_KEYS, ...FIXED_AXIS_KEYS, ...AGENTIC_FALLBACK_AXIS_KEYS];
const METRIC_INDEX = new Map(METRIC_KEYS.map((key, index) => [key, index]));

type CompactTrendConfig = [
  hardware: string,
  framework: string,
  model: string,
  precision: string,
  specMethod: string,
  disagg: boolean,
  isMultinode: boolean,
  prefillTp: number,
  prefillEp: number,
  prefillDpAttention: boolean,
  prefillNumWorkers: number,
  decodeTp: number,
  decodeEp: number,
  decodeDpAttention: boolean,
  decodeNumWorkers: number,
  numPrefillGpu: number,
  numDecodeGpu: number,
  benchmarkType: string,
  isl: number | null,
  osl: number | null,
  offloadMode: string,
  image: string | null,
  recipeFingerprint: string | null,
  /** Present only on rows whose prefill and decode pools run on different chips. */
  prefillHw?: string,
  decodeHw?: string,
];

type CompactTrendRun = Pick<
  BenchmarkRow,
  | 'date'
  | 'run_url'
  | 'workflow_run_id'
  | 'run_started_at'
  | 'curve_date'
  | 'curve_workflow_run_id'
  | 'curve_run_started_at'
>;

type CompactTrendPower = Pick<BenchmarkRow, 'workers' | 'power_audit'>;

type CompactTrendRow =
  | [id: number, config: number, run: number, conc: number, metrics: number[]]
  | [
      id: number,
      config: number,
      run: number,
      conc: number,
      metrics: number[],
      power: CompactTrendPower,
    ];

export interface CompactTrendHistory {
  readonly metricKeys: readonly string[];
  readonly configs: CompactTrendConfig[];
  readonly runs: CompactTrendRun[];
  readonly rows: CompactTrendRow[];
}

export function compactTrendHistory(historyRows: readonly BenchmarkRow[]): CompactTrendHistory {
  const configIndex = new Map<string, number>();
  const runIndex = new Map<string, number>();
  const compact: CompactTrendHistory = {
    metricKeys: METRIC_KEYS,
    configs: [],
    runs: [],
    rows: [],
  };
  for (const row of historyRows) {
    const config: CompactTrendConfig = [
      row.hardware,
      row.framework,
      row.model,
      row.precision,
      row.spec_method,
      row.disagg,
      row.is_multinode,
      row.prefill_tp,
      row.prefill_ep,
      row.prefill_dp_attention,
      row.prefill_num_workers,
      row.decode_tp,
      row.decode_ep,
      row.decode_dp_attention,
      row.decode_num_workers,
      row.num_prefill_gpu,
      row.num_decode_gpu,
      row.benchmark_type,
      row.isl,
      row.osl,
      row.offload_mode,
      row.image,
      row.recipe_fingerprint ?? null,
    ];
    // String keys, so they cannot ride in the numeric metric pairs.
    const { prefill_hw: prefillHw, decode_hw: decodeHw } = row.metrics as Record<string, unknown>;
    if (typeof prefillHw === 'string' && typeof decodeHw === 'string') {
      config.push(prefillHw, decodeHw);
    }
    const configKey = JSON.stringify(config);
    let configId = configIndex.get(configKey);
    if (configId === undefined) {
      configId = compact.configs.length;
      configIndex.set(configKey, configId);
      compact.configs.push(config);
    }

    const run: CompactTrendRun = { date: row.date, run_url: row.run_url };
    if (row.workflow_run_id !== undefined) run.workflow_run_id = row.workflow_run_id;
    if (row.run_started_at !== undefined) run.run_started_at = row.run_started_at;
    if (row.curve_date !== undefined) run.curve_date = row.curve_date;
    if (row.curve_workflow_run_id !== undefined)
      run.curve_workflow_run_id = row.curve_workflow_run_id;
    if (row.curve_run_started_at !== undefined) run.curve_run_started_at = row.curve_run_started_at;
    const runKey = JSON.stringify(run);
    let runId = runIndex.get(runKey);
    if (runId === undefined) {
      runId = compact.runs.length;
      runIndex.set(runKey, runId);
      compact.runs.push(run);
    }

    const axisKeys =
      row.benchmark_type === 'agentic_traces'
        ? typeof row.metrics.p90_full_response_itl === 'number'
          ? AGENTIC_AXIS_KEYS
          : AGENTIC_FALLBACK_AXIS_KEYS
        : FIXED_AXIS_KEYS;
    const metrics: number[] = [];
    for (const keys of [TREND_METRIC_KEYS, axisKeys]) {
      for (const key of keys) {
        if (Object.hasOwn(row.metrics, key))
          metrics.push(METRIC_INDEX.get(key)!, row.metrics[key]!);
      }
    }

    const power: CompactTrendPower = {};
    if (row.workers) power.workers = row.workers;
    if (row.power_audit?.cpu) power.power_audit = { cpu: row.power_audit.cpu };
    compact.rows.push(
      row.workers || power.power_audit
        ? [row.id, configId, runId, row.conc, metrics, power]
        : [row.id, configId, runId, row.conc, metrics],
    );
  }
  return compact;
}

export function expandTrendHistory({
  metricKeys,
  configs,
  runs,
  rows,
}: CompactTrendHistory): BenchmarkRow[] {
  return rows.map(([id, config, run, conc, pairs, power]) => {
    const [
      hardware,
      framework,
      model,
      precision,
      spec_method,
      disagg,
      is_multinode,
      prefill_tp,
      prefill_ep,
      prefill_dp_attention,
      prefill_num_workers,
      decode_tp,
      decode_ep,
      decode_dp_attention,
      decode_num_workers,
      num_prefill_gpu,
      num_decode_gpu,
      benchmark_type,
      isl,
      osl,
      offload_mode,
      image,
      recipe_fingerprint,
      prefill_hw,
      decode_hw,
    ] = configs[config]!;
    const metrics: Record<string, number> = {};
    for (let i = 0; i < pairs.length; i += 2) metrics[metricKeys[pairs[i]!]!] = pairs[i + 1]!;
    if (prefill_hw && decode_hw) Object.assign(metrics, { prefill_hw, decode_hw });
    return {
      id,
      hardware,
      framework,
      model,
      precision,
      spec_method,
      disagg,
      is_multinode,
      prefill_tp,
      prefill_ep,
      prefill_dp_attention,
      prefill_num_workers,
      decode_tp,
      decode_ep,
      decode_dp_attention,
      decode_num_workers,
      num_prefill_gpu,
      num_decode_gpu,
      benchmark_type,
      isl,
      osl,
      conc,
      offload_mode,
      image,
      recipe_fingerprint,
      metrics,
      ...power,
      ...runs[run]!,
    };
  });
}
