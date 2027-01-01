import {
  DB_MODEL_TO_DISPLAY,
  DISPLAY_MODEL_TO_DB,
  POWER_METRIC_KEYS,
  TOKEN_SCENARIO_KEYS,
} from '@semianalysisai/inferencex-constants';
import { COLLECTIVEX_READER_VERSION, COLLECTIVEX_VERSIONS } from '@/components/collectivex/types';

import {
  text,
  stringSchema,
  numberSchema,
  integerSchema,
  booleanSchema,
  nullableStringSchema,
  nullableNumberSchema,
  databaseIdSchema,
  databaseTimestampSchema,
  errorSchema,
  objectSchema,
  objectSchemaWithOptional,
  resultRowSchema,
  arraySchema,
} from './api-documentation-helpers';

import { POWER_VALIDITY_FILTERS } from '../benchmarks/benchmark-power-validity';
import { PUBLIC_API_ERRORS } from './public-api-errors';
import { operations as siteOperations } from './site-docs';
import { operations as runPageOperations } from './run-pages-docs';
import { MODEL_PARAM_FORMS } from './api-documentation-base';
import { PARETO_DIRECTIONS } from './pareto-api';
import { operations as calculatorViews } from '../views-api/docs/calculator';
import { operations as compareViews } from '../views-api/docs/compare';
import { operations as evaluationViews } from '../views-api/docs/evaluation';
import {
  collectiveXEpCaseSchema,
  collectiveXEpSeriesSchema,
  extendViewOperations,
  operations as extensionViews,
} from '../views-api/docs/extensions';
import { operations as fleetViews } from '../views-api/docs/fleet';
import { operations as gpuSpecsViews } from '../views-api/docs/gpu-specs';
import { operations as historicalViews } from '../views-api/docs/historical';
import { operations as inferenceViews } from '../views-api/docs/inference';
import { operations as agentxViews } from '../views-api/docs/agentx';
import { operations as modelArchitectureViews } from '../views-api/docs/model-architectures';
import { operations as operatorXViews } from '../views-api/docs/operatorx';
import { operations as optionsViews } from '../views-api/docs/options';
import { operations as overviewViews } from '../views-api/docs/overview';
import { operations as powerxRatingViews } from '../views-api/docs/powerx-rating';
import { operations as rankingsViews } from '../views-api/docs/rankings';
import { operations as reliabilityViews } from '../views-api/docs/reliability';

export type ApiDocumentationLocale = 'en' | 'zh';
export type ApiGroupId =
  | 'views'
  | 'site'
  | 'core'
  | 'external'
  | 'datasets'
  | 'collectivex'
  | 'diagnostics';
export type ApiHttpMethod = 'GET';
export type ApiParameterLocation = 'path' | 'query';
export type ApiAudience = 'public';
export type ApiStability = 'stable' | 'beta';
export type BilingualText = Readonly<{ en: string; zh: string }>;

type JsonSchemaType = 'array' | 'boolean' | 'integer' | 'null' | 'number' | 'object' | 'string';

export interface ApiSchema {
  readonly type?: JsonSchemaType | readonly JsonSchemaType[];
  readonly format?: string;
  readonly description?: string;
  readonly 'x-description-zh'?: string;
  readonly enum?: readonly (boolean | number | string)[];
  readonly default?: boolean | number | string;
  readonly minimum?: number;
  readonly maximum?: number;
  readonly minLength?: number;
  readonly maxLength?: number;
  readonly pattern?: string;
  readonly items?: ApiSchema;
  readonly properties?: Readonly<Record<string, ApiSchema>>;
  readonly required?: readonly string[];
  readonly additionalProperties?: boolean | ApiSchema;
  readonly oneOf?: readonly ApiSchema[];
}

export interface ApiParameter {
  readonly name: string;
  readonly location: ApiParameterLocation;
  readonly allowEmptyValue?: boolean;
  readonly required: boolean;
  readonly type: string;
  readonly description: BilingualText;
  readonly schema: ApiSchema;
  readonly example: boolean | number | string;
}

export interface ApiResponseRepresentation {
  readonly mediaType: 'application/json' | 'text/csv';
  readonly schema: ApiSchema;
  readonly example: unknown;
}

export interface ApiResponse {
  readonly status: `${number}`;
  readonly description: BilingualText;
  readonly schema: ApiSchema;
  readonly example: unknown;
  readonly mediaType?: 'application/json' | 'text/csv';
  readonly alternateRepresentations?: readonly ApiResponseRepresentation[];
}

export interface ApiOperation {
  readonly id: string;
  readonly group: ApiGroupId;
  readonly method: ApiHttpMethod;
  readonly path: string;
  readonly summary: BilingualText;
  readonly description: BilingualText;
  readonly audience: ApiAudience;
  readonly stability: ApiStability;
  readonly parameters: readonly ApiParameter[];
  readonly responses: readonly ApiResponse[];
  readonly responseShapeName: string;
  readonly curlUrl: string;
}

export interface LocalizedApiParameter extends Omit<ApiParameter, 'description'> {
  readonly description: string;
}

export interface LocalizedApiResponse extends Omit<ApiResponse, 'description'> {
  readonly description: string;
}

export interface LocalizedApiOperation extends Omit<
  ApiOperation,
  'description' | 'parameters' | 'responses' | 'summary'
> {
  readonly summary: string;
  readonly description: string;
  readonly parameters: readonly LocalizedApiParameter[];
  readonly responses: readonly LocalizedApiResponse[];
}

export interface ApiDocumentationGroup {
  readonly id: ApiGroupId;
  readonly title: BilingualText;
  readonly description: BilingualText;
}

export interface OpenApiDocument {
  readonly openapi: '3.1.0';
  readonly info: Readonly<Record<string, unknown>>;
  readonly servers: readonly Readonly<Record<string, unknown>>[];
  readonly externalDocs: Readonly<Record<string, unknown>>;
  readonly tags: readonly Readonly<Record<string, unknown>>[];
  readonly paths: Readonly<Record<string, unknown>>;
  readonly components: Readonly<{ schemas: Readonly<Record<string, ApiSchema>> }>;
}

export const API_BASE_URL = 'https://inferencex.semianalysis.com' as const;
export const API_VERSION = 'v1' as const;
export const OPENAPI_VERSION = '3.1.0' as const;
export const API_DOCUMENT_VERSION = '1.0.0' as const;
export const OPENAPI_DISPLAY_VERSION = 'OpenAPI 3.1' as const;
export const OPENAPI_DOCUMENT_URL = '/api/openapi.json' as const;

export const SUPPORTED_BENCHMARK_MODELS = Object.freeze(
  Object.keys(DISPLAY_MODEL_TO_DB).toSorted(),
);
export const SUPPORTED_TCO_MODELS = Object.freeze(
  [...new Set([...Object.keys(DB_MODEL_TO_DISPLAY), ...SUPPORTED_BENCHMARK_MODELS])].toSorted(),
);

/** Accepted `model=` forms on the benchmark reads, plus how DB keys and unknown models behave. */
const MODEL_ALIAS_NOTE = text(
  `The enum lists the canonical display names. ${MODEL_PARAM_FORMS.en} A DB key returns its whole display model, not only that key's rows: model=kimik2.6 also returns kimik2.5 and kimik2.7-code rows. Every row keeps its own model DB key, so filter on it to keep one release. Family names that cover several current models (deepseek, kimi, qwen, glm, minimax) are ambiguous and return 400. An unknown model returns 400 with param and the allowed display names.`,
  `枚举列出规范的展示名称。${MODEL_PARAM_FORMS.zh}DB 键返回其所属的整个展示模型，而不只是该键的数据行：model=kimik2.6 也会返回 kimik2.5 和 kimik2.7-code 的数据行。每一行都保留自己的 model DB 键，如只需某个版本，请按该字段筛选。涵盖多个现有模型的系列名称（deepseek、kimi、qwen、glm、minimax）存在歧义，返回 400。未知模型返回 400，响应体包含 param 和允许的展示名称。`,
);

const UNKNOWN_MODEL_EXAMPLE = {
  param: 'model',
  allowed: SUPPORTED_BENCHMARK_MODELS,
} as const;

const metricMapSchema: ApiSchema = { type: 'object', additionalProperties: numberSchema };
const anyObjectSchema: ApiSchema = { type: 'object', additionalProperties: true };

const mapSchema = (items: ApiSchema): ApiSchema => ({
  type: 'object',
  additionalProperties: items,
});

const parameter = (
  name: string,
  location: ApiParameterLocation,
  required: boolean,
  type: string,
  en: string,
  zh: string,
  schema: ApiSchema,
  example: boolean | number | string,
): ApiParameter => ({ name, location, required, type, description: text(en, zh), schema, example });

const success = (
  en: string,
  zh: string,
  schema: ApiSchema,
  example: unknown,
  alternateRepresentations?: readonly ApiResponseRepresentation[],
): ApiResponse => ({
  status: '200',
  description: text(en, zh),
  schema,
  example,
  mediaType: 'application/json',
  alternateRepresentations,
});

const errorResponse = (
  status: `${number}`,
  en: string,
  zh: string,
  error: string,
  detail?: Readonly<Record<string, unknown>>,
): ApiResponse => ({
  status,
  description: text(en, zh),
  schema: errorSchema,
  example: { error, ...detail },
  mediaType: 'application/json',
});

const powerMetricDescriptions: Readonly<Record<(typeof POWER_METRIC_KEYS)[number], string>> = {
  power_valid:
    'Publication verdict: 1 = validated measurement window; 0 = failed validation — measured power/energy values are withheld from this row end-to-end, so treat any that remain as unreliable; absent = no validation verdict is available in this response. Absence alone establishes neither the reason, the measurement age, nor invalidity.',
  power_metric_schema_version:
    'Power schema version. Version 2 defines every unprefixed joules_per_* field as whole-deployment energy, including on disaggregated runs.',
  avg_power_w: 'Mean per-GPU power draw in watts during the measured load window.',
  avg_total_gpu_power_w: 'Mean total GPU power draw in watts across the measured deployment.',
  total_gpu_energy_j:
    'Total GPU energy integrated over the measured deployment load window, in joules.',
  p75_power_w:
    'Time-weighted P75 of synchronized total GPU-board watts, divided by participating GPU count, over the validated benchmark window with piecewise-linear interpolation. Not a percentile of individual-device percentiles; absent when not measured.',
  p75_total_gpu_power_w:
    'Time-weighted P75 of synchronized total GPU-board watts over the validated benchmark window with piecewise-linear interpolation. Accelerator boards only, not chassis or facility power.',
  p90_power_w:
    'Time-weighted P90 of synchronized total GPU-board watts, divided by participating GPU count, over the validated benchmark window with piecewise-linear interpolation. Not a percentile of individual-device percentiles; absent when not measured.',
  p90_total_gpu_power_w:
    'Time-weighted P90 of synchronized total GPU-board watts over the validated benchmark window with piecewise-linear interpolation. Accelerator boards only, not chassis or facility power.',
  joules_per_successful_query: 'Whole-deployment energy in joules divided by successful requests.',
  active_token_joules_per_query_p50:
    'Median GPU joules per request when the window energy is split across completed requests by active tokens (uncached prompt + output). The split’s mean is joules_per_successful_query; active_token_weight_source says how cached tokens were counted.',
  active_token_joules_per_query_p90:
    'P90 GPU joules per request from the same split as active_token_joules_per_query_p50.',
  active_token_request_count: 'Completed requests the per-request energy split covers.',
  joules_per_output_token:
    'Energy per generated output token in joules; cluster-wide on schema-version-2 rows, including disaggregated runs.',
  joules_per_total_token:
    'Total system energy divided by input plus output tokens; a workload-shape-fair view that does not treat prompt tokens as free.',
  prefill_avg_power_w:
    'Mean per-GPU power draw in watts across prefill workers; emitted only for deployments with distinct prefill and decode roles.',
  decode_avg_power_w:
    'Mean per-GPU power draw in watts across decode workers; emitted only for deployments with distinct prefill and decode roles.',
  joules_per_input_token:
    'Energy per input token in joules; cluster-wide on schema-version-2 rows.',
  prefill_joules_per_input_token: 'Role-local prefill energy per input token in joules.',
  decode_joules_per_output_token: 'Role-local decode energy per generated output token in joules.',
  avg_temp_c: 'Mean per-GPU temperature in degrees Celsius during the load window.',
  peak_temp_c:
    'Maximum instantaneous per-GPU temperature in degrees Celsius during the load window.',
  avg_util_pct: 'Mean per-GPU utilization percentage (0-100) during the load window.',
  avg_mem_used_mb: 'Mean per-GPU memory used in MB during the load window.',
  cpu_power_valid:
    'CPU-side leg verdict (NVL72 Grace sockets or single-node AMD EPYC RAPL packages), independent of power_valid: 1 = the CPU-side (and module, when present) keys were integrated over the validated window with full socket coverage; 0 = the leg failed and no CPU-side keys are emitted; absent = the run had no CPU-side leg. Ingest withholds the CPU-side keys unless this verdict is 1, and power_valid = 0 does not remove them. GPU power and energy never change because of this verdict.',
  avg_cpu_socket_power_w:
    'Mean over Grace sockets of each socket’s window-mean Grace-side power in watts (ACPI hwmon Grace Power Socket sensor, which NVIDIA defines only as the Grace socket power; modeled as the CPU and SysIO rails, LPDDR5X and socket regulation) over the same validated window as GPU energy. On single-node AMD rows (power_audit.cpu.sensor_kind = rapl_package) it is instead each EPYC package’s RAPL energy-counter power, which has no DRAM domain.',
  avg_total_cpu_power_w:
    'Sum over every CPU socket in the deployment of window-mean socket power in watts (Grace side on NVL72, RAPL package on single-node AMD); dividing by avg_cpu_socket_power_w recovers the socket count (two per compute tray or AMD host).',
  total_cpu_energy_j:
    'CPU-side energy in joules (Grace side on NVL72, RAPL package on single-node AMD) integrated over the validated window across every socket. Additive to total_gpu_energy_j, never included in it.',
  avg_total_module_power_w:
    'Sum over sockets of window-mean compute-module power in watts (Grace + its Blackwell GPUs + HBM + LPDDR5X + regulator loss, ACPI hwmon Module Power Socket sensor); emitted only when the module sensor exists on every socket. It already contains the GPU-board watts, so do not add avg_total_gpu_power_w to it.',
  total_module_energy_j:
    'Compute-module energy in joules over the validated window across every socket; emitted with avg_total_module_power_w and includes the GPU energy.',
  avg_total_cpu_rail_power_w:
    'Sum over Grace sockets of window-mean CPU core rail power in watts (ACPI CPU Power Socket sensor, no SysIO); emitted only when every socket reports a gap-free rail. A breakdown inside avg_total_cpu_power_w, not additive to it. NVL72 only.',
  total_cpu_rail_energy_j:
    'CPU core rail energy in joules over the validated window across every socket; emitted with avg_total_cpu_rail_power_w and already included in total_cpu_energy_j.',
  avg_total_vera_plus_gpu_power_w:
    'vr200 only: both Vera sockets’ Total Input Power plus every GPU on those hosts, in watts, so it already includes avg_total_gpu_power_w. Present only when every host had all 4 GPUs sampled, cpu_power_valid is 1 and power_valid is not 0.',
  total_vera_plus_gpu_energy_j:
    'total_cpu_energy_j plus total_gpu_energy_j, in joules: the energy behind avg_total_vera_plus_gpu_power_w.',
  idle_power_valid:
    "Idle-window verdict, independent of power_valid: 1 = the window recorded after startup and before the first request passed the producer's idle gate (GPUs near 0% utilization throughout, power settled); 0 = it failed; absent = the run recorded no idle window. The idle_* keys are present only when this is 1.",
  idle_duration_s:
    'Seconds of idle window averaged into the idle_* keys, after the first 15 seconds are dropped to let power settle.',
  idle_avg_power_w: 'Mean per-GPU power draw in watts over the validated idle window.',
  idle_avg_total_gpu_power_w:
    'Mean total GPU power draw in watts across the deployment over the validated idle window.',
  idle_avg_cpu_socket_power_w:
    'Mean per-socket CPU-side power in watts over the validated idle window, from the same sensor as avg_cpu_socket_power_w (Grace side on NVL72, RAPL package on single-node AMD); emitted only when the CPU-side leg covered the idle window.',
  idle_avg_total_module_power_w:
    'Sum over sockets of mean compute-module power in watts over the validated idle window; includes the GPU-board watts, like avg_total_module_power_w.',
  avg_total_cpu_sysio_power_w:
    'Sum over Grace sockets of window-mean SysIO rail power in watts (ACPI SysIO Power Socket sensor); emitted only when every socket reports a gap-free rail. A breakdown inside avg_total_cpu_power_w, not additive to it. NVL72 only.',
  total_cpu_sysio_energy_j:
    'SysIO rail energy in joules over the validated window across every socket; emitted with avg_total_cpu_sysio_power_w and already included in total_cpu_energy_j.',
};
const agentxEvidenceProperties = {
  server_profile_invalid: {
    type: 'integer',
    enum: [1],
    description:
      'One or more profiling counts are missing or invalid: completed requests, mean input tokens or mean output tokens. All trace measurements, including worker and response data, are withheld.',
  },
  server_trace_identity_mismatch: {
    type: 'integer',
    enum: [1],
    description:
      'The attached trace does not match the benchmark point. No trace measurements, including worker and response data, are usable.',
  },
  server_response_prompt_tokens: {
    type: 'number',
    description: 'Sum of input tokens reported by successful profiling responses.',
  },
  server_response_generation_tokens: {
    type: 'number',
    description: 'Sum of output tokens reported by successful profiling responses.',
  },
  server_response_requests: {
    type: 'number',
    description:
      'Successful profiling requests contributing both response usage totals. All three fields appear together and require a matching trace and a valid profiling population.',
  },
  server_counter_status: {
    type: 'string',
    enum: ['verified', 'mismatch', 'missing', 'unverified'],
    description:
      'Only verified AgentX profiling totals are published. Missing means required counts are absent or invalid. Mismatch indicates a trace identity failure, a mixed warmup and profiling window, or a difference above 5% on either token count. Unverified means the aligned pair lacks verified ingest.',
  },
  server_cache_available: {
    type: 'boolean',
    description:
      'Whether profiling cache rates passed the counter and tier checks. False means unavailable, not zero.',
  },
} as const;

const TEXT_METRIC_KEYS = [
  'offload_mode',
  'kv_offloading',
  'kv_offload_backend',
  'kv_offload_backend_version',
  'kv_p2p_transfer',
  'router_name',
  'router_version',
  'spec_algorithm',
  'spec_draft_model',
] as const;
const benchmarkMetricsSchema: ApiSchema = {
  type: 'object',
  additionalProperties: numberSchema,
  description:
    'Scalar metric map. For agentic_traces, metrics.server_counter_status must be verified for total_prompt_tokens and total_generation_tokens to appear. When server_cache_available is false, server cache hit rates are omitted. This read filter leaves stored measurements unchanged. If server_trace_identity_mismatch is 1, the attached trace does not belong to this point. If server_profile_invalid is 1, the completed request count or the mean input or output token count is missing or invalid. Either flag withholds service counters, response usage and trace gauges. The optional server_response_prompt_tokens, server_response_generation_tokens and server_response_requests report usage from successful profiling responses. They can appear together despite a token-count mismatch, but never for a mismatched trace, an invalid profile or as substitute service counters. Time metrics, including p99_itl and p99_tpot, are in seconds. p99_itl measures inter-token latency; p99_tpot measures per-request time per output token. Use the actual p99_itl field for an inter-token latency requirement, not the reciprocal of p99_intvty. Throughput metrics use tokens per second per GPU unless their name states otherwise; output_tput_per_gpu counts output tokens. On disaggregated rows tput_per_gpu divides by every chip, input_tput_per_gpu by prefill chips and output_tput_per_gpu by decode chips, for fixed-sequence and agentic runs alike. Agentic disaggregated rows also keep the original per-total-chip rates from the producer as input_tput_per_total_gpu and output_tput_per_total_gpu. A disaggregated row whose pools run on different chips also carries the string keys prefill_hw and decode_hw, the chip key of each pool; both are absent when the two pools use the same chip. Keys evolve independently; measured power / energy / GPU-telemetry keys are typed below.',
  properties: {
    ...agentxEvidenceProperties,
    ...Object.fromEntries(TEXT_METRIC_KEYS.map((key): [string, ApiSchema] => [key, stringSchema])),
    total_prompt_tokens: numberSchema,
    total_generation_tokens: numberSchema,
    prefill_hw: {
      type: 'string',
      description:
        'Chip key of the prefill pool. Present only on a disaggregated row whose pools run on different chips.',
    },
    decode_hw: {
      type: 'string',
      description:
        'Chip key of the decode pool. Present only on a disaggregated row whose pools run on different chips.',
    },
    server_gpu_cache_hit_rate: numberSchema,
    server_cpu_cache_hit_rate: numberSchema,
    server_external_cache_hit_rate: numberSchema,
    ...Object.fromEntries(
      POWER_METRIC_KEYS.map((key): [string, ApiSchema] => [
        key,
        { type: 'number', description: powerMetricDescriptions[key] },
      ]),
    ),
    server_cache_hit_rate_source: {
      type: 'string',
      enum: ['producer', 'trace_counters'],
      description:
        'Agentic rows: where the cache hit rates came from. producer = the benchmark result’s own valid rates; trace_counters = rates derived from the trace’s prompt-token counters. Absent on older rows.',
    },
    server_cache_incomplete: {
      type: 'integer',
      enum: [1],
      description:
        'Cache evidence is incomplete, inconsistent or cannot be assigned to prefill. This includes conflicting mirror rates, missing worker counters and contradictory tier totals. Missing rates do not imply zero hits.',
    },
    server_cache_tiers_verified: {
      type: 'integer',
      enum: [1],
      description:
        'TRT or vLLM tier counters close to an independent cached-token measurement within one percentage point. External includes host.',
    },
    server_token_coverage_mismatch: {
      type: 'integer',
      enum: [1],
      description:
        'Server counters failed a coverage, endpoint identity or profiling window check. This can occur even if both counts are within 5% of client totals.',
    },
    server_metrics_ingest_version: {
      type: 'integer',
      description: 'Version of the AgentX profiling CSV derivation used at ingest.',
    },
    server_warmup_requests_excluded: {
      type: 'integer',
      minimum: 1,
      description:
        'Number of warmup responses excluded after both phase-tagged usage sums matched the two whole-window server counters exactly.',
    },
    server_cache_worker_excess_requests: {
      type: 'integer',
      minimum: 1,
      description:
        'Requests the server counters covered beyond the completed requests. The cache hit rates include those extra requests.',
    },
    server_request_histogram_verified: {
      type: 'integer',
      enum: [1],
      description:
        'Request histogram counts and token sums matched the profiling window or reconciled with phase-tagged response usage after warmup exclusion.',
    },
    server_kv_ingest_version: {
      type: 'integer',
      description: 'Version of the AgentX KV capacity derivation from profiling gauges.',
    },
  },
};
const powerAuditSchema: ApiSchema = {
  type: 'object',
  properties: {
    window_start_unix: numberSchema,
    window_end_unix: numberSchema,
    expected_gpu_count: integerSchema,
    observed_gpu_count: integerSchema,
    sample_count: integerSchema,
    max_sample_gap_s: numberSchema,
    producer_sha: nullableStringSchema,
    exporter_image_sha256: nullableStringSchema,
    source: stringSchema,
    observed_gpu_ids: arraySchema(stringSchema),
    cpu: {
      type: 'object',
      properties: {
        sensor_kind: {
          type: 'string',
          enum: ['module', 'grace_socket', 'vera_socket', 'dcgm_cpu_rail', 'rapl_package'],
        },
        source: {
          ...stringSchema,
          description:
            'Collector that produced the CPU-side samples: acpi (hwmon), dcgm, or rapl (AMD EPYC package energy counter).',
        },
        expected_sockets: integerSchema,
        observed_sockets: integerSchema,
        sample_row_count: integerSchema,
        reason_codes: arraySchema(stringSchema),
      },
      additionalProperties: true,
      description:
        'CPU-side leg provenance emitted alongside cpu_power_valid: the sensor kind that fed the CPU-side keys (on NVL72, module preferred over grace_socket over dcgm_cpu_rail; rapl_package on single-node AMD EPYC hosts), its collector, expected vs. observed sockets (two per compute tray or AMD host), stored sample rows, and the leg’s reason codes (empty when valid). Absent on runs without the CPU-side leg.',
    },
    idle_window_start_unix: numberSchema,
    idle_window_end_unix: numberSchema,
    idle_sample_count: integerSchema,
    idle_reason_codes: {
      ...arraySchema(stringSchema),
      description:
        'Reason codes of the idle window recorded before the first request (empty when idle_power_valid = 1), such as idle_gpu_busy or idle_not_settled.',
    },
    warnings: {
      ...arraySchema(stringSchema),
      description:
        'Producer warning codes that do not withhold power by themselves; power_valid and power_invalid_reasons still carry the verdict. topology_env_mismatch_warning means the job’s declared role GPU counts differed from the srt-slurm manifest placement, and the row took its GPU counts from the placement.',
    },
    warning_details: {
      ...arraySchema(stringSchema),
      description: 'Human-readable text for the warnings, such as both role GPU counts.',
    },
  },
  additionalProperties: true,
  description:
    'Compact power measurement-window audit emitted alongside the power_valid verdict: window bounds, expected vs. observed GPU counts, sample statistics, and producer identity (producer_sha / exporter_image_sha256 are null for single-node telemetry without an srt-slurm producer). source names the validation document: a relative path within the source run artifact bundle or, on AgentX rows whose retained window ingest or backfill recovered, the alias power_validation_<stem>_conc<N>.json for LOGS/agentic/conc_<N>/power_validation.json in the power_audit_<stem> artifact (such rows carry only source and the window bounds); observed_gpu_ids contains producer device identifiers, which may be indices rather than physical UUIDs. cpu carries the CPU-side leg’s provenance (NVL72 or single-node AMD) when that leg ran. warnings and warning_details list producer warnings that do not withhold power by themselves, such as topology_env_mismatch_warning. Present on valid and invalid rows when emitted; absence alone does not establish age or validity.',
};
const workerPowerSchema = objectSchemaWithOptional(
  {
    role: stringSchema,
    worker_idx: integerSchema,
    hosts: arraySchema(stringSchema),
    num_gpus: integerSchema,
    avg_power_w: numberSchema,
    avg_temp_c: numberSchema,
    peak_temp_c: numberSchema,
    avg_util_pct: numberSchema,
    avg_mem_used_mb: numberSchema,
  },
  ['hosts', 'avg_temp_c', 'peak_temp_c', 'avg_util_pct', 'avg_mem_used_mb'],
);

const benchmarkRowSchema = resultRowSchema(
  {
    id: databaseIdSchema,
    hardware: stringSchema,
    framework: stringSchema,
    model: stringSchema,
    precision: stringSchema,
    spec_method: stringSchema,
    disagg: booleanSchema,
    is_multinode: booleanSchema,
    prefill_tp: integerSchema,
    prefill_ep: integerSchema,
    prefill_dp_attention: booleanSchema,
    prefill_num_workers: integerSchema,
    decode_tp: integerSchema,
    decode_ep: integerSchema,
    decode_dp_attention: booleanSchema,
    decode_num_workers: integerSchema,
    num_prefill_gpu: {
      ...integerSchema,
      description:
        'Physical prefill chips; aggregate engines may mirror their single chip count in both role columns.',
    },
    num_decode_gpu: {
      ...integerSchema,
      description:
        'Physical decode chips, independent of logical TP and DP. Sum role counts only for disaggregated engines.',
    },
    benchmark_type: stringSchema,
    isl: nullableNumberSchema,
    osl: nullableNumberSchema,
    conc: integerSchema,
    offload_mode: stringSchema,
    image: nullableStringSchema,
    recipe_fingerprint: nullableStringSchema,
    metrics: benchmarkMetricsSchema,
    workers: { ...arraySchema(workerPowerSchema), type: ['array', 'null'] },
    power_invalid_reasons: {
      ...arraySchema(stringSchema),
      type: ['array', 'null'],
      description:
        'Producer snake_case reason codes explaining a withheld measurement, present when metrics.power_valid == 0. Null or absent on legacy rows and validated rows.',
    },
    power_audit: { ...powerAuditSchema, type: ['object', 'null'] },
    active_token_weight_source: {
      type: ['string', 'null'],
      description:
        'How metrics.active_token_joules_per_query_p50/p90 counted cached prompt tokens: per_request = each request’s reported cached tokens (Measured); uniform_share = the point’s engine cache share for every request (Assumed); total_tokens = no cached tokens (Assumed). Null without those metrics.',
    },
    date: { type: 'string', format: 'date' },
    workflow_run_id: databaseIdSchema,
    run_started_at: { ...databaseTimestampSchema, type: ['string', 'null'] },
    run_url: nullableStringSchema,
    curve_date: {
      type: 'string',
      format: 'date',
      description:
        'Date of the curve snapshot this point belongs to. Later than date when an append-only run carried the point forward.',
    },
    curve_workflow_run_id: {
      ...databaseIdSchema,
      description: 'InferenceX ingest ID of the run that published the curve snapshot.',
    },
    curve_run_started_at: { ...databaseTimestampSchema, type: ['string', 'null'] },
  },
  [
    'workers',
    'power_invalid_reasons',
    'power_audit',
    'active_token_weight_source',
    'workflow_run_id',
    'run_started_at',
    'curve_date',
    'curve_workflow_run_id',
    'curve_run_started_at',
  ],
);
const benchmarkRowsSchema = arraySchema(benchmarkRowSchema);
const nullableIntegerSchema: ApiSchema = { type: ['integer', 'null'] };
const benchmarkApiHeadlineSchema: ApiSchema = {
  ...objectSchema({
    stat: { type: 'string', enum: ['p90'] },
    intvty: {
      ...nullableNumberSchema,
      description:
        'P90 interactivity in tok/s/user, 1 / P90 full-response ITL, the value the AgentX chart plots.',
    },
    ttft: { ...nullableNumberSchema, description: 'P90 time to first token, seconds.' },
    e2el: {
      ...nullableNumberSchema,
      description: 'P90 end-to-end latency, seconds (P90 TTLT on rows without p90_e2el).',
    },
  }),
  type: ['object', 'null'],
  description:
    'AgentX (agentic_traces) rows only, null on fixed-sequence rows: the P90 stats the dashboard plots by default for AgentX. Null members mean the producer did not record that metric.',
};
/**
 * `/api/v1/benchmarks` and Pareto observation rows: the stored row plus the
 * additive dashboard fields from lib/benchmarks/benchmark-api-row.ts, which
 * `view=calculator` leaves out.
 */
const benchmarkApiRowSchema: ApiSchema = {
  ...benchmarkRowSchema,
  properties: {
    ...benchmarkRowSchema.properties,
    metrics: {
      ...benchmarkMetricsSchema,
      description: `${benchmarkMetricsSchema.description} On agentic_traces rows the keys are ordered p90_intvty, p90_ttft, p90_e2el, then the other p90_* keys, then the rest; JSON key order is a convenience, not a contract.`,
    },
    scenario: {
      ...nullableStringSchema,
      description:
        'Workload scenario key for the row (one of the scenario parameter values, e.g. agentic-traces or 8k/1k), as the CSV Scenario column; null when ISL/OSL match no scenario.',
    },
    github_run_id: {
      ...nullableStringSchema,
      description:
        'GitHub Actions run ID parsed from run_url, as a string. workflow_run_id is the separate InferenceX ingest ID. Null without a GitHub run URL.',
    },
    github_run_attempt: {
      ...nullableIntegerSchema,
      description:
        'GitHub Actions run attempt parsed from run_url; null when the URL has no attempt.',
    },
    configuration: {
      ...nullableStringSchema,
      description:
        'Dashboard configuration (legend) label, as in the CSV Configuration column. Configuration, parallelism, topology and the hoisted parallelism fields are null only for a row the dashboard transform cannot read.',
    },
    parallelism: {
      ...nullableStringSchema,
      description:
        'Dashboard parallelism label, as in the inference table and CSV Parallelism column (e.g. TP8, DEP8, 1xTEP4+2xDEP8).',
    },
    topology: {
      ...nullableStringSchema,
      description:
        'Dashboard topology label in English, as in the CSV Topology column (e.g. Single-node · GPU 8 · TP 8 · EP 1 · PP 1 · …).',
    },
    physical_chips: {
      ...nullableIntegerSchema,
      description: 'Physical chips the deployment occupies, as the CSV Physical Chips column.',
    },
    pp: {
      ...nullableIntegerSchema,
      description:
        'Pipeline-parallel size: the value the chart uses, else metrics.pp; null when not recorded.',
    },
    dp: {
      ...nullableIntegerSchema,
      description: 'Attention data-parallel size; null when not recorded.',
    },
    ...Object.fromEntries(
      [
        ['prefill_pp', 'Prefill pipeline-parallel size (aggregate rows fall back to metrics.pp)'],
        ['decode_pp', 'Decode pipeline-parallel size (aggregate rows fall back to metrics.pp)'],
        ['prefill_dcp_size', 'Prefill decode-context-parallel size'],
        ['decode_dcp_size', 'Decode decode-context-parallel size'],
        ['prefill_pcp_size', 'Prefill prefill-context-parallel size'],
        ['decode_pcp_size', 'Decode prefill-context-parallel size'],
        ['prefill_dwdp_size', 'Prefill DWDP size'],
      ].map(([key, label]): [string, ApiSchema] => [
        key,
        {
          ...nullableIntegerSchema,
          description: `${label}, hoisted from metrics the way the dashboard reads it; null when not recorded.`,
        },
      ]),
    ),
    kv_offloading: {
      ...nullableStringSchema,
      description: 'KV offloading mode, hoisted from metrics.',
    },
    spec_algorithm: {
      ...nullableStringSchema,
      description: 'Speculative algorithm, hoisted from metrics.',
    },
    spec_draft_model: {
      ...nullableStringSchema,
      description: 'Draft model, hoisted from metrics.',
    },
    headline: benchmarkApiHeadlineSchema,
  },
};
const benchmarkApiRowsSchema = arraySchema(benchmarkApiRowSchema);
const paretoBoundarySchema = arraySchema(
  objectSchema({
    x: numberSchema,
    y: numberSchema,
    observations: benchmarkApiRowsSchema,
  }),
);
const paretoResponseSchema = objectSchema({
  source_url: {
    type: 'string',
    description:
      'Relative raw benchmark request URL, including snapshot and power selectors. Resolve against the API origin.',
  },
  selection: objectSchema({
    model: stringSchema,
    rawModel: stringSchema,
    scenario: { type: 'string', enum: TOKEN_SCENARIO_KEYS },
    sequence: {
      type: 'string',
      enum: TOKEN_SCENARIO_KEYS,
      description: 'Older name of scenario, kept for existing clients.',
    },
    xMetric: stringSchema,
    yMetric: stringSchema,
    xDirection: { type: 'string', enum: PARETO_DIRECTIONS },
    yDirection: { type: 'string', enum: PARETO_DIRECTIONS },
    hardware: nullableStringSchema,
    framework: nullableStringSchema,
    precision: nullableStringSchema,
  }),
  counts: objectSchema({
    returned: {
      type: 'integer',
      description: 'Rows from the raw request after any powerValid filter.',
    },
    selected: {
      type: 'integer',
      description: 'Rows after raw-model, workload, hardware, framework and precision selection.',
    },
    eligible: {
      type: 'integer',
      description:
        'Selected observations with both finite numeric axes, including coordinate ties.',
    },
    missing_or_nonfinite: {
      type: 'integer',
      description: 'Selected observations excluded for absent or non-finite axes.',
    },
  }),
  frontier: paretoBoundarySchema,
  hinterland: paretoBoundarySchema,
});
const storedBenchmarkExample = [
  {
    id: '449374',
    hardware: 'h200',
    framework: 'sglang',
    model: 'dsr1',
    precision: 'fp8',
    spec_method: 'none',
    disagg: false,
    is_multinode: false,
    prefill_tp: 8,
    prefill_ep: 1,
    prefill_dp_attention: false,
    prefill_num_workers: 0,
    decode_tp: 8,
    decode_ep: 1,
    decode_dp_attention: false,
    decode_num_workers: 0,
    num_prefill_gpu: 8,
    num_decode_gpu: 8,
    benchmark_type: 'single_turn',
    offload_mode: 'off',
    isl: 8192,
    osl: 1024,
    conc: 32,
    image:
      'lmsysorg/sglang:v0.5.22-cu130@sha256:e3a4f06001a29542fc4a8638536d9ffc5eb9c9942b08603c09b19a56eae4a1ae',
    recipe_fingerprint: '71b99fe843f38a3ba7791e814b478cf3d0986228a77b23ac182c5b6757f7c664',
    metrics: {
      median_ttft: 0.348374,
      median_tpot: 0.0310923,
      median_intvty: 32.1623,
      tput_per_gpu: 1108.2,
      output_tput_per_gpu: 123.927,
      power_valid: 1,
      power_metric_schema_version: 2,
      avg_power_w: 646.547,
      joules_per_output_token: 5.21715,
      joules_per_total_token: 0.583422,
    },
    workers: [
      { role: 'agg', hosts: ['worker-12'], num_gpus: 8, worker_idx: 0, avg_power_w: 646.547 },
    ],
    date: '2026-12-11',
    run_url: 'https://github.com/SemiAnalysisAI/InferenceX/actions/runs/48758267612/attempts/1',
    curve_date: '2026-12-11',
    curve_workflow_run_id: '3127',
    curve_run_started_at: '2026-12-11 20:37:55+00',
  },
];
const benchmarkExample = [
  {
    ...storedBenchmarkExample[0],
    scenario: '8k/1k',
    github_run_id: '48758267612',
    github_run_attempt: 1,
    configuration: 'H200 (SGLang)',
    parallelism: 'TP8',
    topology: 'Single-node · GPU8 · DP? · TP8 · EP1 · PP? · DCP1 · PCP1 · DPA0 · offload off',
    physical_chips: 8,
    pp: 1,
    dp: null,
    prefill_pp: 1,
    decode_pp: 1,
    prefill_dcp_size: 1,
    decode_dcp_size: 1,
    prefill_pcp_size: 1,
    decode_pcp_size: 1,
    prefill_dwdp_size: null,
    kv_offloading: null,
    spec_algorithm: null,
    spec_draft_model: null,
    headline: null,
  },
];

const availabilitySchema = arraySchema(
  resultRowSchema({
    model: stringSchema,
    isl: nullableNumberSchema,
    osl: nullableNumberSchema,
    precision: stringSchema,
    hardware: stringSchema,
    framework: stringSchema,
    spec_method: stringSchema,
    disagg: booleanSchema,
    benchmark_type: stringSchema,
    date: { type: 'string', format: 'date' },
  }),
);
const evaluationsSchema = arraySchema(
  objectSchema({
    id: databaseIdSchema,
    config_id: integerSchema,
    hardware: stringSchema,
    framework: stringSchema,
    model: stringSchema,
    precision: stringSchema,
    spec_method: stringSchema,
    spec_algorithm: {
      ...nullableStringSchema,
      description:
        'Speculative algorithm recorded by a benchmark result for the same config and workflow run, or null when none was recorded.',
    },
    spec_draft_model: {
      ...nullableStringSchema,
      description:
        'Draft model recorded alongside spec_algorithm ("native" for built-in heads), or null when none was recorded.',
    },
    disagg: booleanSchema,
    is_multinode: booleanSchema,
    prefill_tp: integerSchema,
    prefill_ep: integerSchema,
    prefill_dp_attention: booleanSchema,
    prefill_num_workers: integerSchema,
    decode_tp: integerSchema,
    decode_ep: integerSchema,
    decode_dp_attention: booleanSchema,
    decode_num_workers: integerSchema,
    num_prefill_gpu: {
      ...integerSchema,
      description:
        'Physical prefill chips; aggregate engines may mirror their single chip count in both role columns.',
    },
    num_decode_gpu: {
      ...integerSchema,
      description:
        'Physical decode chips, independent of logical TP and DP. Sum role counts only for disaggregated engines.',
    },
    task: stringSchema,
    date: { type: 'string', format: 'date' },
    conc: nullableNumberSchema,
    metrics: {
      ...metricMapSchema,
      properties: {
        prefill_hw: benchmarkMetricsSchema.properties!.prefill_hw,
        decode_hw: benchmarkMetricsSchema.properties!.decode_hw,
      },
    },
    timestamp: { type: 'string', format: 'date-time' },
    run_url: nullableStringSchema,
  }),
);
const workflowInfoSchema = objectSchema({
  runs: arraySchema(
    objectSchema({
      github_run_id: databaseIdSchema,
      name: stringSchema,
      conclusion: nullableStringSchema,
      run_attempt: integerSchema,
      html_url: nullableStringSchema,
      created_at: { type: 'string', format: 'date-time' },
      date: { type: 'string', format: 'date' },
    }),
  ),
  changelogs: arraySchema(anyObjectSchema),
  configs: arraySchema(anyObjectSchema),
  runConfigs: arraySchema(anyObjectSchema),
});
const workflowChangelogRangeSchema = objectSchema({
  from: { type: 'string', format: 'date' },
  to: { type: 'string', format: 'date' },
  dates: arraySchema(
    objectSchema({
      date: { type: 'string', format: 'date' },
      runs: workflowInfoSchema.properties!.runs!,
      changelogs: arraySchema(anyObjectSchema),
      runConfigs: arraySchema(anyObjectSchema),
    }),
  ),
});
const reliabilitySchema = arraySchema(
  objectSchema({
    hardware: stringSchema,
    date: { type: 'string', format: 'date' },
    n_success: integerSchema,
    total: integerSchema,
  }),
);
const tcoFeedSchema: ApiSchema = {
  oneOf: [
    objectSchema({
      model: stringSchema,
      db_model_keys: arraySchema(stringSchema),
      date: { type: ['string', 'null'], format: 'date' },
      workloads: arraySchema(stringSchema),
      tiers: arraySchema(numberSchema),
      rows: arraySchema(anyObjectSchema),
    }),
    objectSchema({
      model: stringSchema,
      db_model_keys: arraySchema(stringSchema),
      date: { type: ['string', 'null'], format: 'date' },
      workloads: arraySchema(stringSchema),
      tiers: arraySchema(numberSchema),
      weights: arraySchema(numberSchema),
      workload_weights: arraySchema(numberSchema),
      alpha: numberSchema,
      rows: arraySchema(anyObjectSchema),
    }),
  ],
};
const submissionsSchema = objectSchema({
  summary: arraySchema(
    resultRowSchema({
      model: stringSchema,
      hardware: stringSchema,
      framework: stringSchema,
      precision: stringSchema,
      spec_method: stringSchema,
      disagg: booleanSchema,
      is_multinode: booleanSchema,
      num_prefill_gpu: {
        ...integerSchema,
        description:
          'Physical prefill chips; aggregate engines may mirror their single chip count in both role columns.',
      },
      num_decode_gpu: {
        ...integerSchema,
        description:
          'Physical decode chips, independent of logical TP and DP. Sum role counts only for disaggregated engines.',
      },
      prefill_tp: integerSchema,
      prefill_ep: integerSchema,
      decode_tp: integerSchema,
      decode_ep: integerSchema,
      date: { type: 'string', format: 'date' },
      total_datapoints: integerSchema,
      distinct_sequences: integerSchema,
      scenarios: arraySchema(stringSchema),
      distinct_concurrencies: integerSchema,
      max_concurrency: integerSchema,
      image: nullableStringSchema,
    }),
  ),
  volume: arraySchema(
    objectSchema({
      date: { type: 'string', format: 'date' },
      hardware: stringSchema,
      datapoints: integerSchema,
    }),
  ),
});
const latestImagesSchema = arraySchema(
  objectSchema({
    model: stringSchema,
    hardware: stringSchema,
    framework: stringSchema,
    precision: stringSchema,
    spec_method: stringSchema,
    disagg: booleanSchema,
    isl: nullableNumberSchema,
    osl: nullableNumberSchema,
    benchmark_type: stringSchema,
    image: stringSchema,
    date: { type: 'string', format: 'date' },
  }),
);
const datasetRecordSchema = objectSchema({
  id: stringSchema,
  slug: stringSchema,
  label: stringSchema,
  variant: stringSchema,
  description: nullableStringSchema,
  hf_url: nullableStringSchema,
  license: nullableStringSchema,
  conversation_count: integerSchema,
  summary: anyObjectSchema,
  ingested_at: databaseTimestampSchema,
});
const conversationItemSchema = objectSchema({
  conv_id: stringSchema,
  models: arraySchema(stringSchema),
  num_turns: integerSchema,
  num_subagent_groups: integerSchema,
  total_in: integerSchema,
  total_out: integerSchema,
  total_cached: integerSchema,
});
const collectiveXReaderParam = parameter(
  'v',
  'query',
  false,
  'integer',
  'Use v=2 to bypass responses cached before EP model selection. The stored contract stays at version=1.',
  '传入 v=2 可避开支持 EP 模型选择之前缓存的响应。已存储数据的契约版本仍为 version=1。',
  integerSchema,
  COLLECTIVEX_READER_VERSION,
);
const collectiveXDatasetSchema = objectSchema(
  {
    version: integerSchema,
    run: objectSchemaWithOptional(
      {
        run_id: stringSchema,
        run_attempt: integerSchema,
        generated_at: { type: 'string', format: 'date-time' },
        conclusion: nullableStringSchema,
        source_sha: {
          ...stringSchema,
          description:
            'Last upload revision. Retained measurements may use older revisions. 最近一次上传的版本，沿用的测量结果可能来自更早版本。',
        },
        source_repository: stringSchema,
        requested_cases: integerSchema,
        terminal_cases: integerSchema,
        measured_cases: integerSchema,
        unsupported_cases: integerSchema,
        failed_cases: integerSchema,
        requested_points: integerSchema,
        terminal_points: integerSchema,
        measured_points: integerSchema,
        covered_skus: arraySchema(stringSchema),
        swap_requested_cases: integerSchema,
        swap_measured_cases: integerSchema,
        kv_requested_cases: integerSchema,
        kv_measured_cases: integerSchema,
      },
      [
        'source_repository',
        'kv_requested_cases',
        'kv_measured_cases',
        'swap_requested_cases',
        'swap_measured_cases',
      ],
    ),
    coverage: arraySchema(collectiveXEpCaseSchema),
    series: arraySchema(collectiveXEpSeriesSchema),
    kv: arraySchema(anyObjectSchema),
    swap_blocks: arraySchema(
      objectSchema({
        result_id: stringSchema,
        sku: stringSchema,
        runtime: anyObjectSchema,
        timing: stringSchema,
        warmup: integerSchema,
        iterations: integerSchema,
        max_payload_bytes: { oneOf: [integerSchema, { type: 'null' }] },
        skipped_points: integerSchema,
        points: arraySchema(
          objectSchema({
            direction: { type: 'string', enum: ['h2d', 'd2h', 'd2d'] },
            layout: { type: 'string', enum: ['contiguous', 'random'] },
            block_bytes: integerSchema,
            num_blocks: integerSchema,
            payload_bytes: integerSchema,
            seed: integerSchema,
            host_memory: nullableStringSchema,
            api: stringSchema,
            sample_count: integerSchema,
            latency_us: anyObjectSchema,
            payload_gbps_at_latency_percentile: anyObjectSchema,
          }),
        ),
      }),
    ),
  },
  ['version', 'run', 'coverage', 'series'],
);
const collectiveRunSummarySchema = objectSchemaWithOptional(
  {
    run_id: stringSchema,
    run_attempt: integerSchema,
    generated_at: { type: 'string', format: 'date-time' },
    conclusion: nullableStringSchema,
    source_repository: stringSchema,
    covered_skus: arraySchema(stringSchema),
    requested_cases: integerSchema,
    measured_cases: integerSchema,
    requested_points: integerSchema,
    terminal_points: integerSchema,
    terminal_counts: objectSchema({
      measured: integerSchema,
      unsupported: integerSchema,
      failed: integerSchema,
    }),
    swap_cases: objectSchema({ requested: integerSchema, measured: integerSchema }),
    kv_cases: objectSchema({
      requested: integerSchema,
      measured: integerSchema,
    }),
  },
  ['source_repository', 'kv_cases', 'swap_cases'],
);
const percentileSchema = objectSchema({
  mean: numberSchema,
  p50: numberSchema,
  p75: numberSchema,
  p90: numberSchema,
  p95: numberSchema,
  p99: numberSchema,
  n: integerSchema,
});
const nullablePercentileSchema: ApiSchema = { oneOf: [percentileSchema, { type: 'null' }] };
const tokenLengthPercentileSchema: ApiSchema = {
  oneOf: [
    objectSchema({
      p50: numberSchema,
      p75: numberSchema,
      p90: numberSchema,
      p95: numberSchema,
      p99: numberSchema,
      n: integerSchema,
    }),
    { type: 'null' },
  ],
};
const idListSchema: ApiSchema = { type: 'string', pattern: String.raw`^\d+(,\d+)*$` };
const positiveIdSchema: ApiSchema = { type: 'integer', minimum: 1 };
const safePositiveIdSchema: ApiSchema = { ...positiveIdSchema, maximum: Number.MAX_SAFE_INTEGER };
const contentBlobRedirectParameter = parameter(
  'redirect',
  'query',
  false,
  'enum',
  'Send 0 to always receive JSON from this route instead of a 307 redirect to the gzip copy on the CDN.',
  '传入 0 时始终由本接口直接返回 JSON，不再 307 重定向到 CDN 上的 gzip 副本。',
  { type: 'string', enum: ['0'] },
  '0',
);
const nullableBooleanSchema: ApiSchema = { type: ['boolean', 'null'] };
const loadSwingTraceSchema = objectSchema({
  unit: { type: 'string', enum: ['W per GPU'] },
  startUnixMs: numberSchema,
  bucketSeconds: numberSchema,
  servingWindow: {
    oneOf: [objectSchema({ startUnixMs: numberSchema, endUnixMs: numberSchema }), { type: 'null' }],
  },
  t: arraySchema(numberSchema),
  gpus: arraySchema(integerSchema),
  devices: {
    oneOf: [
      arraySchema(
        objectSchema({
          id: stringSchema,
          role: { oneOf: [{ type: 'string', enum: ['prefill', 'decode'] }, { type: 'null' }] },
        }),
      ),
      { type: 'null' },
    ],
  },
  power: arraySchema(arraySchema(nullableNumberSchema)),
  meanWatts: arraySchema(nullableNumberSchema),
});
const evalSampleSchema = objectSchema({
  docId: integerSchema,
  prompt: nullableStringSchema,
  target: nullableStringSchema,
  response: nullableStringSchema,
  rawResponse: nullableStringSchema,
  demonstrations: {
    oneOf: [
      arraySchema(objectSchema({ question: stringSchema, answer: stringSchema })),
      { type: 'null' },
    ],
  },
  passed: nullableBooleanSchema,
  score: nullableNumberSchema,
  metrics: metricMapSchema,
});

export const apiDocumentationGroups: readonly ApiDocumentationGroup[] = [
  {
    id: 'views',
    title: text('Read-only dashboard views', '仪表板只读视图'),
    description: text(
      'Dashboard data and calculations with explicit filters.',
      '通过显式筛选参数读取仪表板数据和计算结果。',
    ),
  },
  {
    id: 'site',
    title: text('Site directory and publications', '站点目录与已发布内容'),
    description: text(
      'Find the public reads behind a page, or retrieve articles and news directly.',
      '按页面查找公开的只读接口，或直接获取文章和动态。',
    ),
  },
  {
    id: 'core',
    title: text('Core benchmark data', '核心基准数据'),
    description: text(
      'Benchmark results, availability, workflow provenance, evaluations, and reliability.',
      '基准结果、可用配置、工作流来源、评估与可靠性数据。',
    ),
  },
  {
    id: 'external',
    title: text('External feeds', '外部数据源'),
    description: text(
      'Stable feeds for spreadsheets, release tracking, submissions, and runtime images.',
      '面向电子表格、版本跟踪、提交记录和运行镜像的稳定数据源。',
    ),
  },
  {
    id: 'datasets',
    title: text('Datasets', '数据集'),
    description: text(
      'Dataset registry, metadata, conversation indexes, and conversation structures.',
      '数据集目录、元数据、会话索引与会话结构。',
    ),
  },
  {
    id: 'collectivex',
    title: text('CollectiveX', 'CollectiveX'),
    description: text(
      'Versioned collective communication benchmark results, one run per results upload.',
      '带版本的集合通信基准测试结果，每次结果上传对应一次运行。',
    ),
  },
  {
    id: 'diagnostics',
    title: text('Diagnostic reads', '诊断读取'),
    description: text(
      'Per-result trace, cache, request, sibling, and server metric diagnostics.',
      '按结果提供跟踪、缓存、请求、同组结果和服务器指标诊断。',
    ),
  },
];

// OperatorX remains a page-bff, recorded in api-route-catalog.ts rather than
// published OpenAPI. Its hardware[].reference normalization basis, bandwidth
// assumptions, cross-backend argument alignment (fastest successful backend per
// hardware/case, with measurements[].backend provenance), and workload-resolved
// chart defaults, optional distribution quantiles and per-hardware/shared-cohort roofline
// median/best summaries with precision/hardware/normalization/cohort selectors are
// documented in docs/operatorx.md. Ingest-time compact run
// projections are fetched in one revision-aware bulk query, preserving response
// and source identities; legacy fallback and
// partial-read cache behavior are documented there as well. Timeline references
// share one raw read per run, with at most four concurrent runs; reference order,
// revision checks, null/known behavior and error contracts are preserved. Merged
// comparisons may use a revision-keyed shared Blob cache; scope invalidation awaits
// deletion and partial/concurrently replaced generations remain uncached.
const datasetExample = {
  id: 'semianalysisai/cc-traces-weka-062126',
  slug: 'cc-traces-weka-062126',
  label: 'CC Traces Weka 062126',
  variant: 'full',
  description:
    'Real Claude Code agentic conversation traces captured for the InferenceX agentic benchmark. Each conversation is a sequence of turns (and subagent groups) with per-turn input/output token counts and 64-token KV-block hash IDs used to compute prefix-cache reuse.',
  hf_url: 'https://huggingface.co/datasets/semianalysisai/cc-traces-weka-062126',
  license: 'apache-2.0',
  conversation_count: 393,
  summary: { version: 3, totalIn: 21635381376, totalOut: 106474498, totalCached: 21206048768 },
  ingested_at: '2026-07-03 00:52:32.637534+00',
};
const collectiveXDatasetExample = {
  version: 1,
  run: {
    run_id: '1793194483',
    run_attempt: 1,
    generated_at: '2026-10-28T13:34:43Z',
    conclusion: 'success',
    source_sha: '4ae10b9f71779dbc856a2fb53ff92440983b3faa',
    requested_cases: 250,
    terminal_cases: 49,
    measured_cases: 42,
    unsupported_cases: 6,
    failed_cases: 1,
    requested_points: 2146,
    terminal_points: 672,
    measured_points: 614,
    covered_skus: ['mi300x', 'mi325x'],
    swap_requested_cases: 18,
    swap_measured_cases: 4,
    kv_requested_cases: 0,
    kv_measured_cases: 0,
  },
  coverage: [],
  series: [],
  kv: [],
  swap_blocks: [],
};

export const apiOperations: readonly ApiOperation[] = [
  ...extendViewOperations([
    ...optionsViews,
    ...inferenceViews,
    ...historicalViews,
    ...calculatorViews,
    ...fleetViews,
    ...evaluationViews,
    ...reliabilityViews,
    ...gpuSpecsViews,
    ...powerxRatingViews,
    ...overviewViews,
    ...rankingsViews,
    ...compareViews,
    ...operatorXViews,
  ]),
  ...extensionViews,
  ...agentxViews,
  ...modelArchitectureViews,
  ...siteOperations,
  ...runPageOperations,

  {
    id: 'get-pareto',
    group: 'external',
    method: 'GET',
    path: '/api/v1/pareto',
    summary: text('Read Pareto frontier and hinterland', '读取 Pareto 前沿和最差边界'),
    description: text(
      'Computes both global boundaries over stored benchmark observations using the chart’s dominance algorithm. Frontier uses the requested axis preferences; hinterland reverses both. Coordinates are raw metrics (no display-unit conversion), ordered by ascending x; observations preserves all ties and producer/snapshot fields. No interpolation, shaded geometry or scenery is returned. Missing/non-finite axes are excluded and counted; zero and negative finite values remain valid. The selected workload and raw model are required. Axes are required for fixed-sequence scenarios; for agentic-traces an omitted xMetric defaults to p90_intvty (max) and an omitted yMetric to tput_per_gpu (max). Observations carry the same additive dashboard fields as /api/v1/benchmarks rows. This is not a reproduction of browser-only Optimal Only, quick filters, hidden series, log-axis exclusions or unofficial artifact overlays. Power axes require powerValid=strictV2. Empty selections return 200 with empty boundaries. Chart Advanced has a separate Pareto Frontier control: i_frontier=1 means plain green shading, 2 means scenic background; omit to disable. Retired i_hinterland share params are ignored by the dashboard and rejected here. Do not pass chart UI parameters to this endpoint.',
      '使用图表共用的支配关系算法，计算已存储基准测试观测值的两条全局边界。前沿遵循请求指定的坐标轴优劣方向；最差边界将两个方向同时反转。坐标直接使用原始指标，不转换显示单位，并按 x 升序排列；observations 保留同坐标的全部观测值及其来源、快照字段。不返回插值、填充区域或背景图。缺失或非有限的坐标会被排除并计数；有限的零值和负值仍有效。必须指定工作负载和原始模型。固定长度场景必须指定两个坐标轴；agentic-traces 省略 xMetric 时默认为 p90_intvty（max），省略 yMetric 时默认为 tput_per_gpu（max）。observations 与 /api/v1/benchmarks 数据行带有相同的新增仪表板字段。此接口不复现浏览器中的 Optimal Only、快捷筛选、隐藏系列、对数轴排除规则或非官方产物叠加。功率或能耗坐标轴必须指定 powerValid=strictV2。空选择返回 200 和空边界。图表 Advanced 另有独立的 Pareto Frontier 控件：i_frontier=1 表示绿色填充，2 表示场景背景，省略则关闭。已停用的 i_hinterland 分享参数会被仪表板忽略，并被此接口拒绝。不要向此端点传入图表界面参数。',
    ),
    audience: 'public',
    stability: 'beta',
    parameters: [
      parameter(
        'model',
        'query',
        true,
        'string',
        'Display model name.',
        '展示模型名称。',
        { type: 'string', enum: SUPPORTED_BENCHMARK_MODELS },
        'DeepSeek-R1-0528',
      ),
      parameter(
        'rawModel',
        'query',
        true,
        'string',
        'Exact stored model key belonging to model; prevents pooling variants.',
        'model 对应的原始模型键，精确匹配，避免混合不同变体。',
        stringSchema,
        'dsr1',
      ),
      parameter(
        'scenario',
        'query',
        true,
        'enum',
        'Exact workload scenario. AgentX uses benchmark_type=agentic_traces; fixed workloads use single_turn and matching ISL/OSL.',
        '精确匹配的工作负载场景。AgentX 对应 benchmark_type=agentic_traces；固定长度工作负载对应 single_turn 和匹配的 ISL/OSL。',
        { type: 'string', enum: TOKEN_SCENARIO_KEYS },
        '1k/1k',
      ),
      parameter(
        'sequence',
        'query',
        false,
        'enum',
        'Older name of scenario, still accepted in its place. scenario takes precedence when both are sent.',
        'scenario 的旧参数名，仍可代替 scenario 使用。同时传入时以 scenario 为准。',
        { type: 'string', enum: TOKEN_SCENARIO_KEYS },
        '1k/1k',
      ),
      ...(['xMetric', 'yMetric'] as const).map((key) =>
        parameter(
          key,
          'query',
          false,
          'string',
          `Raw metrics object key, not a chart label. Unknown or absent keys produce no eligible observations. Units follow BenchmarkRow.metrics. Required for fixed-sequence scenarios. For scenario=agentic-traces it defaults to ${key === 'xMetric' ? 'p90_intvty (P90, as the AgentX chart plots)' : 'tput_per_gpu'}.`,
          `原始 metrics 对象中的键，不是图表标签。未知或缺失的键不会产生有效观测值。单位遵循 BenchmarkRow.metrics。固定长度场景必填。scenario=agentic-traces 时默认为 ${key === 'xMetric' ? 'p90_intvty（P90，与 AgentX 图表一致）' : 'tput_per_gpu'}。`,
          { type: 'string', pattern: '^[a-z][a-z0-9_.]{0,99}$' },
          key === 'xMetric' ? 'median_intvty' : 'output_tput_per_gpu',
        ),
      ),
      ...(['xDirection', 'yDirection'] as const).map((key) =>
        parameter(
          key,
          'query',
          false,
          'enum',
          'Explicit preference: max for higher-is-better, min for lower-is-better. Required whenever its metric is sent; defaults to max only when an agentic-traces metric is defaulted.',
          '显式指定优劣方向：max 表示越高越好，min 表示越低越好。传入对应指标时必填；仅当 agentic-traces 的指标使用默认值时默认为 max。',
          { type: 'string', enum: PARETO_DIRECTIONS },
          'max',
        ),
      ),
      ...(['hardware', 'framework', 'precision'] as const).map((key) =>
        parameter(
          key,
          'query',
          false,
          'string',
          'One exact stored key. Omit to pool all matching values; unknown values produce an empty selection.',
          '单个原始键，精确匹配。省略则汇总所有匹配值；未知值产生空选择。',
          stringSchema,
          { hardware: 'h200', framework: 'trt', precision: 'fp8' }[key],
        ),
      ),
      parameter(
        'date',
        'query',
        false,
        'date',
        'As-of snapshot date; exact=true selects that snapshot date. Observation dates can be older. Cannot accompany exactRun=true.',
        '截至指定日期的快照；exact=true 选择该日期的快照。观测日期可能更早。不能与 exactRun=true 同时使用。',
        { type: 'string', format: 'date' },
        '2026-08-08',
      ),
      parameter(
        'exact',
        'query',
        false,
        'boolean',
        'Requires date when true. Only literal true/false accepted.',
        '为 true 时必须提供 date。仅接受字面值 true/false。',
        { type: 'boolean', default: false },
        false,
      ),
      parameter(
        'runId',
        'query',
        false,
        'string',
        'Run ID, a nonzero safe integer; negative for results published outside GitHub Actions. Constrains the latest lookup unless exactRun=true; malformed values are rejected.',
        '运行 ID，非零安全整数；在 GitHub Actions 之外发布的结果为负数。未指定 exactRun=true 时限定最新结果查询范围；格式错误会被拒绝。',
        { type: 'string', pattern: '^-?[1-9][0-9]*$' },
        '123456789',
      ),
      parameter(
        'exactRun',
        'query',
        false,
        'boolean',
        'With runId, read its logical stored snapshot. Append-only runs include predecessors whose shared topologies keep the same image. Cannot accompany date or exact. Only literal true/false accepted.',
        '与 runId 一起读取该运行已存储的逻辑快照；append-only 运行还会包含此前运行的数据，前提是两者共有的拓扑使用同一镜像。不能同时提供 date 或 exact。仅接受字面值 true/false。',
        { type: 'boolean', default: false },
        false,
      ),
      parameter(
        'powerValid',
        'query',
        false,
        'enum',
        'strictV2 is required for registered power/energy metric axes; optional otherwise. Filters raw rows before selection and counting.',
        '已注册的功率或能耗指标作为坐标轴时必须设为 strictV2，其他情况可选。在选择和计数前筛选原始数据行。',
        { type: 'string', enum: POWER_VALIDITY_FILTERS },
        'strictV2',
      ),
      parameter(
        'engine',
        'query',
        false,
        'enum',
        'MiniMax-M4 supports sglang and vllm. Kimi-K3.1-Pro also supports csplash for vLLM draft_model rows. Kimi TokenSpeed mtp rows follow vllm and draft_model rows follow sglang. Unassigned rows appear on every graph. Filtering precedes selection and counting. Omit engine for all rows. Unsupported values return 400.',
        'MiniMax-M4 支持 sglang 和 vllm。Kimi-K3.1-Pro 另有 csplash，单独显示 vLLM 的 draft_model 数据。Kimi 的 TokenSpeed 数据按方法分图，mtp 归入 vllm，draft_model 归入 sglang。未分组的数据出现在所有图中。先筛选再选点和计数。省略 engine 时返回所有数据，传入不支持的值会返回 400。',
        { type: 'string', enum: ['sglang', 'vllm', 'csplash'] },
        'sglang',
      ),
    ],
    responses: [
      success(
        'Boundary coordinates and source observations; empty results are valid.',
        '边界坐标及来源观测值；空结果有效。',
        paretoResponseSchema,
        {
          source_url: '/api/v1/benchmarks?model=DeepSeek-R1-0528',
          selection: {
            model: 'DeepSeek-R1-0528',
            rawModel: 'dsr1',
            scenario: '1k/1k',
            sequence: '1k/1k',
            xMetric: 'median_intvty',
            yMetric: 'output_tput_per_gpu',
            xDirection: 'max',
            yDirection: 'max',
            hardware: null,
            framework: null,
            precision: null,
          },
          counts: { returned: 0, selected: 0, eligible: 0, missing_or_nonfinite: 0 },
          frontier: [],
          hinterland: [],
        },
      ),
      errorResponse(
        '400',
        'Missing, invalid, empty, repeated or unknown parameters, incompatible snapshot selectors, or power axes without strictV2.',
        '参数缺失、无效、为空、重复或未知，快照选择条件冲突，或功率坐标轴未指定 strictV2。',
        'Invalid xDirection',
      ),
      errorResponse(
        '500',
        'The source benchmark query or boundary computation failed.',
        '来源基准测试查询或边界计算失败。',
        PUBLIC_API_ERRORS.internal,
      ),
    ],
    responseShapeName: 'ParetoBoundaries',
    curlUrl: `${API_BASE_URL}/api/v1/pareto?model=DeepSeek-R1-0528&rawModel=dsr1&scenario=1k%2F1k&xMetric=median_intvty&yMetric=output_tput_per_gpu&xDirection=max&yDirection=max`,
  },
  {
    id: 'get-availability',
    group: 'core',
    method: 'GET',
    path: '/api/v1/availability',
    summary: text('List available benchmark configurations', '列出可用的基准配置'),
    description: text(
      'MiniMax M4 preview rows omit disagg. Returns model, sequence, precision, hardware, framework, speculative method, benchmark type, and date combinations that have benchmark data.',
      'MiniMax M4 预览结果不返回 disagg。返回已有基准数据的模型、序列、精度、硬件、框架、投机解码方式、基准类型和日期组合。',
    ),
    audience: 'public',
    stability: 'stable',
    parameters: [],
    responses: [
      success('Available configuration rows.', '可用配置行。', availabilitySchema, [
        {
          model: 'dsr1',
          isl: 1024,
          osl: 1024,
          precision: 'fp8',
          hardware: 'h200',
          framework: 'trt',
          spec_method: 'none',
          disagg: false,
          benchmark_type: 'single_turn',
          date: '2025-09-29',
        },
      ]),
      errorResponse(
        '500',
        'The availability query failed.',
        '可用配置查询失败。',
        'Internal server error',
      ),
    ],
    responseShapeName: 'AvailabilityRows',
    curlUrl: `${API_BASE_URL}/api/v1/availability`,
  },
  {
    id: 'list-benchmarks',
    group: 'core',
    method: 'GET',
    path: '/api/v1/benchmarks',
    summary: text('Read benchmark results', '读取基准结果'),
    description: text(
      'MiniMax M4 preview rows omit deployment fields, including chip counts and parallelism. Returns benchmark rows for a display model. For agentic_traces, metrics.server_counter_status must be verified for total_prompt_tokens and total_generation_tokens to appear. When server_cache_available is false, server cache hit rates are omitted. This read filter leaves stored measurements unchanged. If server_trace_identity_mismatch is 1, the attached trace does not belong to this point. If server_profile_invalid is 1, the completed request count or the mean input or output token count is missing or invalid. Either flag withholds service counters, response usage and trace gauges. The optional server_response_prompt_tokens, server_response_generation_tokens and server_response_requests report usage from successful profiling responses. They can appear together despite a token-count mismatch, but never for a mismatched trace, an invalid profile or as substitute service counters. Use date for an as-of snapshot, exact=true for that exact date, runId to constrain the latest lookup, or exactRun=true with a numeric runId for that run’s logical snapshot. AgentX groups curves by model, hardware, framework, precision and workload. When the speculative method selects a registered drafter graph, each graph updates independently. A normal run replaces all previous topology, speculative decoding and offload variants within each curve it updates. Each point release of a grouped model (for example glm5.2 and glm5.3 under GLM-5.2) keeps its own curve here; where a model marks its releases interchangeable (interchangeableReleases in /api/v1/views/options, today only GLM-5.2), the dashboard and /api/v1/views/* draw only the release that ran last on a hardware, framework, and precision line that more than one has run. Explicit append-only runs may include the preceding same-image snapshot; producer IDs and URLs are preserved. TPU tooltips and point-detail headers omit GitHub run links; API run_url remains the original producer URL. Official preview results published outside CI carry their source page as run_url, or null. Historical snapshots remain accessible. view=calculator returns a trimmed page-owned projection (measured power metrics and workers are removed; its allowlist may change). powerValid=strictV2 selects validated schema-v2 power measurements and cannot be combined with view=calculator. Omit powerValid to keep general benchmark results regardless of power validity. Every row except view=calculator also carries the dashboard fields the inference table and CSV export show: scenario, github_run_id and github_run_attempt (from run_url), configuration, parallelism, topology, physical_chips, and pp, dp, prefill/decode pp, dcp_size and pcp_size, prefill_dwdp_size, kv_offloading, spec_algorithm and spec_draft_model hoisted from metrics (null when not recorded). AgentX (agentic_traces) rows default to P90, as the dashboard does: headline holds P90 interactivity (tok/s/user), TTFT (s) and E2E latency (s), and metrics lists p90_intvty, p90_ttft and p90_e2el first, then the other p90_* keys. Fixed-sequence rows have headline null and their metrics in stored order. These fields are additive; no stored field changes.',
      'MiniMax M4 预览结果不返回卡数、并行方式等部署字段。返回指定展示模型的基准测试数据行。对 agentic_traces，只有 metrics.server_counter_status 为 verified 时才返回 total_prompt_tokens 和 total_generation_tokens。server_cache_available 为 false 时省略服务端 cache 命中率。过滤仅作用于响应，不修改存储值。server_trace_identity_mismatch 为 1 表示关联的 trace 与该数据点不匹配。server_profile_invalid 为 1 表示已完成请求数、平均输入或平均输出 token 数中至少有一项缺失或无效。两种情况下均不返回服务计数器、响应计量或 trace 采样值。可选字段 server_response_prompt_tokens、server_response_generation_tokens 和 server_response_requests 同时返回，分别统计 profiling 阶段成功响应中的输入 token、输出 token 和请求数。token 计数不一致时仍可返回这三项，但 trace 不匹配或 profiling 数据无效时不返回，也不能用它们代替服务计数器。使用 date 可获取截至指定日期的快照；exact=true 仅返回该日期的数据；runId 用于限定最新结果的查询范围；将 exactRun=true 与数值型 runId 搭配使用，可获取该次运行对应的逻辑快照。AgentX 按模型、硬件、框架、精度和工作负载划分曲线。如果推测解码方法决定数据点归属哪张 drafter 图，各图的曲线独立更新。常规运行会整体替换所更新曲线上此前的所有拓扑、推测解码和 offload 变体。归入同一展示模型的各个小版本（point release，例如 GLM-5.2 下的 glm5.2 和 glm5.3）在本接口中各自保留自己的曲线；如果模型把小版本标记为可互换（/api/v1/views/options 中的 interchangeableReleases，目前只有 GLM-5.2），且多个小版本在同一硬件、框架和精度下都有数据，仪表板和 /api/v1/views/* 只绘制最近一次运行的那个小版本。显式标记为 append-only 的运行可继承此前使用相同镜像的快照，并保留各数据点来源运行的 ID 和 URL。TPU 提示框和数据点详情页头部不显示 GitHub 运行链接，API 的 run_url 仍保留来源运行的原始 URL。非 CI 发布的官方预览结果以其来源页面作为 run_url，或为 null。历史快照仍可查询。view=calculator 返回页面专用的裁剪投影（会移除实测功率指标和 workers，其允许列表可能变化）。powerValid=strictV2 仅返回采用 schema v2 且功率测量通过验证的数据行，不能与 view=calculator 组合使用。省略 powerValid 则保留常规基准测试结果，不按功率有效性筛选。除 view=calculator 外，每行还包含推理表格和 CSV 导出显示的仪表板字段：scenario、从 run_url 解析的 github_run_id 和 github_run_attempt、configuration、parallelism、topology、physical_chips，以及从 metrics 提升到顶层的 pp、dp、prefill/decode 的 pp、dcp_size、pcp_size、prefill_dwdp_size、kv_offloading、spec_algorithm 和 spec_draft_model（未记录时为 null）。AgentX（agentic_traces）数据行与仪表板一致默认使用 P90：headline 给出 P90 交互性（tok/s/user）、TTFT（秒）和端到端时延（秒），metrics 依次以 p90_intvty、p90_ttft、p90_e2el 开头，随后是其他 p90_* 键。固定长度数据行的 headline 为 null，metrics 保持存储顺序。这些字段均为新增，不改变任何已有字段。',
    ),
    audience: 'public',
    stability: 'stable',
    parameters: [
      parameter(
        'model',
        'query',
        true,
        'string',
        `Display model name. GLM-5.3-Flash maps only to glm5.3flash, separately from GLM-5.2/5.3, and supports 8k/1k and agentic-traces. Registration does not imply published observations or hardware qualification. Unofficial-run overlays are separate from published benchmark results. ${MODEL_ALIAS_NOTE.en}`,
        `展示模型名称。GLM-5.3-Flash 仅对应 glm5.3flash，与 GLM-5.2/5.3 分开，支持 8k/1k 和 agentic-traces。注册模型不代表已有公开发布的实测数据，也不代表硬件已通过验证。非官方运行叠加数据与已发布的基准结果分开。${MODEL_ALIAS_NOTE.zh}`,
        { type: 'string', enum: SUPPORTED_BENCHMARK_MODELS },
        'DeepSeek-R1-0528',
      ),
      parameter(
        'date',
        'query',
        false,
        'date',
        'Latest data on or before this calendar date (YYYY-MM-DD), unless exact is true. An empty value means the latest data; any other value, such as latest, yields 400.',
        '返回该日期（YYYY-MM-DD）当日或之前的最新数据，exact 为 true 时仅限当日。空值表示最新数据；不是有效日期的取值（如 latest）返回 400。',
        { type: 'string', format: 'date' },
        '2026-08-08',
      ),
      parameter(
        'exact',
        'query',
        false,
        'boolean',
        'Set true to require the supplied date exactly. Only true and false are accepted.',
        '设为 true 时严格匹配所给日期。仅接受 true 或 false。',
        { type: 'boolean', default: false },
        false,
      ),
      parameter(
        'runId',
        'query',
        false,
        'integer',
        'Run ID, a nonzero integer; negative for results published outside GitHub Actions. Other values yield 400.',
        '运行 ID，须为非零整数；在 GitHub Actions 之外发布的结果为负数。其他取值返回 400。',
        integerSchema,
        123456789,
      ),
      parameter(
        'exactRun',
        'query',
        false,
        'boolean',
        'With a numeric runId, return that run’s logical snapshot. Append-only runs include predecessors whose shared topologies keep the same image. Only true and false are accepted, and true requires runId.',
        '与数字 runId 一起使用时，返回该次运行对应的逻辑快照；append-only 运行的快照还会包含此前运行的数据，前提是两者共有的拓扑使用同一镜像。仅接受 true 或 false，且为 true 时必须提供 runId。',
        { type: 'boolean', default: false },
        false,
      ),
      parameter(
        'view',
        'query',
        false,
        'enum',
        'calculator trims each row to the page-owned metric allowlist the throughput calculator consumes and removes workers; measured power metrics are excluded from this view. Requires scenario. Omit for every stored metric, including measured power. Other values yield 400 Unknown view.',
        'calculator 会将每行裁剪为吞吐量计算器所需的页面专用指标允许列表并移除 workers；此视图不包含实测功率指标。需要同时提供 scenario。省略则返回全部已存储指标，包括实测功率。其他取值返回 400 Unknown view。',
        { type: 'string', enum: ['calculator'] },
        'calculator',
      ),
      parameter(
        'scenario',
        'query',
        false,
        'enum',
        'Required when view=calculator and ignored otherwise. Unknown values yield 400 Unknown calculator scenario.',
        '当 view=calculator 时必填，其余情况会被忽略。未知值返回 400 Unknown calculator scenario。',
        { type: 'string', enum: TOKEN_SCENARIO_KEYS },
        '1k/1k',
      ),
      parameter(
        'sequence',
        'query',
        false,
        'enum',
        'Older name of scenario, still accepted in its place. scenario takes precedence when both are sent. Unknown values yield 400 Unknown calculator sequence.',
        'scenario 的旧参数名，仍可代替 scenario 使用。同时传入时以 scenario 为准。未知值返回 400 Unknown calculator sequence。',
        { type: 'string', enum: TOKEN_SCENARIO_KEYS },
        '1k/1k',
      ),
      parameter(
        'powerValid',
        'query',
        false,
        'enum',
        'Only strictV2 is accepted. It keeps rows whose metrics.power_valid is the number 1 and metrics.power_metric_schema_version is the number 2 (whole-deployment energy semantics). Omit this parameter to apply no power filter, preserving throughput and latency results even when power is missing or invalid. Other values, including an empty value, yield 400 Unknown powerValid filter. Cannot be combined with view=calculator.',
        '仅接受 strictV2：保留 metrics.power_valid 为数字 1、且 metrics.power_metric_schema_version 为数字 2 的数据行，其能耗指标采用整个部署的统计口径。省略此参数则不按功率筛选，即使功率缺失或无效，也会保留吞吐量和延迟结果。其他取值（包括空值）返回 400 Unknown powerValid filter。不能与 view=calculator 组合使用。',
        { type: 'string', enum: POWER_VALIDITY_FILTERS },
        'strictV2',
      ),
      parameter(
        'engine',
        'query',
        false,
        'enum',
        'MiniMax-M4 supports sglang and vllm. Kimi-K3.1-Pro also supports csplash for vLLM draft_model rows. Kimi TokenSpeed mtp rows follow vllm and draft_model rows follow sglang. Unassigned rows appear on every graph. Filtering precedes selection and counting. Omit engine for all rows. Unsupported values return 400.',
        'MiniMax-M4 支持 sglang 和 vllm。Kimi-K3.1-Pro 另有 csplash，单独显示 vLLM 的 draft_model 数据。Kimi 的 TokenSpeed 数据按方法分图，mtp 归入 vllm，draft_model 归入 sglang。未分组的数据出现在所有图中。先筛选再选点和计数。省略 engine 时返回所有数据，传入不支持的值会返回 400。',
        { type: 'string', enum: ['sglang', 'vllm', 'csplash'] },
        'sglang',
      ),
    ],
    responses: [
      success(
        'Benchmark rows with scalar metrics in the metrics object, plus the additive dashboard fields (null headline on fixed-sequence rows).',
        '基准行，标量指标位于 metrics 对象中，并附带新增的仪表板字段（固定长度数据行的 headline 为 null）。',
        benchmarkApiRowsSchema,
        benchmarkExample,
      ),
      errorResponse(
        '400',
        'A query parameter is malformed, so nothing is read from the database: the model is missing or unsupported, date is not a YYYY-MM-DD calendar date, exact or exactRun is not true or false, runId is not a nonzero integer, exactRun=true has no runId, view is not calculator, the calculator scenario is unknown, a supplied powerValid value is not strictV2, powerValid=strictV2 is combined with view=calculator, or engine names an engine the model is not split by. For an unknown model the body also has param: "model" and allowed, the display names. Unknown parameters are ignored.',
        '查询参数格式错误，请求不会读取数据库：模型缺失或不受支持、date 不是 YYYY-MM-DD 格式的有效日期、exact 或 exactRun 不是 true 或 false、runId 不是非零整数、exactRun=true 但未提供 runId、view 不是 calculator、计算器场景未知、提供的 powerValid 取值不是 strictV2、powerValid=strictV2 与 view=calculator 组合使用，或 engine 不是该模型提供的取值。模型未知时，响应体还包含 param: "model" 和列出展示名称的 allowed。未知参数会被忽略。',
        PUBLIC_API_ERRORS.unknownModel,
        UNKNOWN_MODEL_EXAMPLE,
      ),
      errorResponse(
        '500',
        'The benchmark query failed.',
        '基准查询失败。',
        PUBLIC_API_ERRORS.internal,
      ),
    ],
    responseShapeName: 'BenchmarkRows',
    curlUrl: `${API_BASE_URL}/api/v1/benchmarks?model=DeepSeek-R1-0528`,
  },
  {
    id: 'list-benchmark-history',
    group: 'core',
    method: 'GET',
    path: '/api/v1/benchmarks/history',
    summary: text('Read benchmark history', '读取基准历史'),
    description: text(
      'Returns historical logical snapshots for one model and either a fixed input/output token pair or Agentic Traces. Replaced AgentX variants remain in their earlier snapshots. Append-only snapshots include inherited points with original producer metadata and separate curve snapshot metadata.',
      '返回指定模型在固定输入/输出 token 组合或 Agentic Traces 条件下的历史逻辑快照。被替换的 AgentX 变体仍保留在此前的快照中。append-only 快照包含继承的数据点，并分别提供各点的原始来源运行元数据和曲线快照元数据。',
    ),
    audience: 'public',
    stability: 'stable',
    parameters: [
      parameter(
        'model',
        'query',
        true,
        'string',
        `Display model name. ${MODEL_ALIAS_NOTE.en}`,
        `展示模型名称。${MODEL_ALIAS_NOTE.zh}`,
        { type: 'string', enum: SUPPORTED_BENCHMARK_MODELS },
        'DeepSeek-R1-0528',
      ),
      parameter(
        'isl',
        'query',
        false,
        'integer',
        'Positive input sequence length in tokens. Required unless benchmarkType=agentic_traces.',
        '正整数输入序列长度，单位为 token；除非 benchmarkType=agentic_traces，否则必填。',
        positiveIdSchema,
        8192,
      ),
      parameter(
        'osl',
        'query',
        false,
        'integer',
        'Positive output sequence length in tokens. Required unless benchmarkType=agentic_traces.',
        '正整数输出序列长度，单位为 token；除非 benchmarkType=agentic_traces，否则必填。',
        positiveIdSchema,
        1024,
      ),
      parameter(
        'benchmarkType',
        'query',
        false,
        'string',
        'Set to agentic_traces to read Agentic Traces history without ISL/OSL.',
        '设为 agentic_traces 可在不提供 ISL/OSL 的情况下读取 Agentic Traces 历史。',
        { type: 'string', enum: ['agentic_traces'] },
        'agentic_traces',
      ),
      parameter(
        'view',
        'query',
        false,
        'enum',
        'calculator trims each row to the metrics the throughput calculator consumes, for a smaller payload. Omit to retain other history metrics, including measured power when present. Both views omit mean_* and std_* statistics for ttft, tpot, itl, e2el, and intvty.',
        'calculator 会将每行裁剪为吞吐量计算器所需的指标，以减小响应体积。省略后会保留历史接口提供的其他指标，包括已记录的实测功率。两种视图都不返回 ttft、tpot、itl、e2el 和 intvty 的 mean_* 与 std_* 统计值。',
        { type: 'string', enum: ['calculator'] },
        'calculator',
      ),
    ],
    responses: [
      success(
        'Historical benchmark rows.',
        '历史基准行。',
        benchmarkRowsSchema,
        storedBenchmarkExample,
      ),
      errorResponse(
        '400',
        'Required parameters are missing or the model is unsupported. An unknown model also returns param: "model" and allowed, the display names.',
        '必填参数缺失或模型不受支持。模型未知时，响应体还包含 param: "model" 和列出展示名称的 allowed。',
        PUBLIC_API_ERRORS.benchmarkHistoryParameters,
      ),
      errorResponse(
        '500',
        'The history query failed.',
        '历史查询失败。',
        PUBLIC_API_ERRORS.internal,
      ),
    ],
    responseShapeName: 'BenchmarkHistoryRows',
    curlUrl: `${API_BASE_URL}/api/v1/benchmarks/history?model=DeepSeek-R1-0528&isl=8192&osl=1024`,
  },
  {
    id: 'get-workflow-info',
    group: 'core',
    method: 'GET',
    path: '/api/v1/workflow-info',
    summary: text('Read workflow provenance', '读取工作流溯源信息'),
    description: text(
      'Returns workflow runs, changelogs, available configurations, and per-run configuration coverage for one date. date is required.',
      '返回指定日期的工作流运行、变更记录、可用配置，以及各次运行涵盖的配置。date 为必填参数。',
    ),
    audience: 'public',
    stability: 'stable',
    parameters: [
      parameter(
        'date',
        'query',
        true,
        'date',
        'Required YYYY-MM-DD date.',
        '必填的 YYYY-MM-DD 日期。',
        { type: 'string', format: 'date' },
        '2026-08-08',
      ),
      parameter(
        'benchmarkType',
        'query',
        false,
        'string',
        'Set to agentic_traces to scope per-run configuration coverage to Agentic Traces.',
        '设为 agentic_traces 可将每次运行的配置覆盖限定为 Agentic Traces。',
        { type: 'string', enum: ['agentic_traces'] },
        'agentic_traces',
      ),
    ],
    responses: [
      success(
        'Workflow provenance grouped into four arrays.',
        '工作流溯源信息，分为四个数组。',
        workflowInfoSchema,
        {
          runs: [
            {
              github_run_id: '31192602558',
              name: 'Run Sweep - perf(agentx): refresh dsv4-fp4-b200-vllm-agentic-mtp harness',
              conclusion: 'success',
              run_attempt: 3,
              html_url: 'https://github.com/SemiAnalysisAI/InferenceX/actions/runs/31192602558',
              created_at: '2026-08-08T22:59:03Z',
              date: '2026-08-08',
            },
          ],
          changelogs: [
            {
              workflow_run_id: '31192602558',
              date: '2026-08-08',
              base_ref: 'a86615433994c2da27f7f450e0332044b9484284',
              head_ref: 'c34114228206d944cc37dd45eabf953e2d59c8fd',
              config_keys: ['dsv4-fp4-b200-vllm-agentic-mtp'],
              description:
                'Refresh submission with up to date AgentX harness.\nCapture the vLLM backend Prometheus endpoint for every topology and require vllm: metrics before publishing AgentX results.',
              pr_link: 'https://github.com/SemiAnalysisAI/InferenceX/pull/2516',
              append_only: false,
            },
          ],
          configs: [
            {
              model: 'dsv4',
              isl: null,
              osl: null,
              precision: 'fp4',
              hardware: 'b200',
              framework: 'vllm',
              spec_method: 'mtp',
              disagg: false,
            },
          ],
          runConfigs: [
            {
              github_run_id: '31192602558',
              run_started_at: '2026-08-08T22:59:03Z',
              html_url: 'https://github.com/SemiAnalysisAI/InferenceX/actions/runs/31192602558',
              head_sha: 'dd5a7eca02da4f75d3c6a69c82b3dcbf0d3063e7',
              model: 'dsv4',
              precision: 'fp4',
              hardware: 'b200',
              framework: 'vllm',
              spec_method: 'mtp',
              disagg: false,
            },
          ],
        },
      ),
      errorResponse(
        '400',
        'date is missing or not YYYY-MM-DD.',
        '缺少 date，或 date 不是 YYYY-MM-DD。',
        PUBLIC_API_ERRORS.invalidDate,
      ),
      errorResponse(
        '500',
        'The workflow query failed.',
        '工作流查询失败。',
        PUBLIC_API_ERRORS.internal,
      ),
    ],
    responseShapeName: 'WorkflowInfo',
    curlUrl: `${API_BASE_URL}/api/v1/workflow-info?date=2026-08-08`,
  },
  {
    id: 'list-workflow-changelogs',
    group: 'core',
    method: 'GET',
    path: '/api/v1/workflow-info/changelogs',
    summary: text('List workflow changelogs in a date range', '列出日期范围内的工作流变更记录'),
    description: text(
      'Returns every date from from to to (inclusive) that has at least one changelog entry, in ascending order, with that date’s workflow runs, changelogs and per-run configuration coverage. These are the changelog markers the comparison and historical charts draw, in one request instead of one workflow-info call per date. Rows have the workflow-info row types; the per-date configs list is not included. Dates without a changelog are omitted.',
      '返回 from 到 to（含首尾）之间至少有一条变更记录的每个日期，按升序排列，并附带该日期的工作流运行、变更记录和各次运行涵盖的配置。即比较图表和历史图表绘制的变更标记，一次请求即可获取，无需逐日调用 workflow-info。各行与 workflow-info 的行类型相同，但不含按日期列出的 configs。没有变更记录的日期不会返回。',
    ),
    audience: 'public',
    stability: 'stable',
    parameters: [
      parameter(
        'from',
        'query',
        true,
        'date',
        'Required YYYY-MM-DD start date, inclusive.',
        '必填的 YYYY-MM-DD 起始日期（含）。',
        { type: 'string', format: 'date' },
        '2026-08-01',
      ),
      parameter(
        'to',
        'query',
        true,
        'date',
        'Required YYYY-MM-DD end date, inclusive, on or after from.',
        '必填的 YYYY-MM-DD 结束日期（含），不得早于 from。',
        { type: 'string', format: 'date' },
        '2026-08-31',
      ),
      parameter(
        'benchmarkType',
        'query',
        false,
        'string',
        'Set to agentic_traces to scope per-run configuration coverage to Agentic Traces.',
        '设为 agentic_traces 可将每次运行的配置覆盖限定为 Agentic Traces。',
        { type: 'string', enum: ['agentic_traces'] },
        'agentic_traces',
      ),
    ],
    responses: [
      success(
        'The range and its changelog dates.',
        '日期范围及其中有变更记录的日期。',
        workflowChangelogRangeSchema,
        {
          from: '2026-08-01',
          to: '2026-08-31',
          dates: [
            {
              date: '2026-08-28',
              runs: [
                {
                  github_run_id: '33146794748',
                  name: 'Run Sweep - Update B200 Kimi K3 agentx configs',
                  conclusion: 'success',
                  run_attempt: 2,
                  html_url: 'https://github.com/SemiAnalysisAI/InferenceX/actions/runs/33146794748',
                  created_at: '2026-08-28T21:09:58Z',
                  date: '2026-08-28',
                },
              ],
              changelogs: [
                {
                  workflow_run_id: '33146794748',
                  date: '2026-08-28',
                  base_ref: '502c828731f57594dae6b4bab928724cbae51fad',
                  head_ref: '7c9b72e073802e349bcff2015517e407acde1993',
                  config_keys: ['kimik3-fp4-b200-dynamo-vllm-agentic-dspark'],
                  description: 'Update the vLLM B200 Kimi-K3 AgentX configs.',
                  pr_link: 'https://github.com/SemiAnalysisAI/InferenceX/pull/2776',
                  append_only: false,
                },
              ],
              runConfigs: [
                {
                  github_run_id: '33146794748',
                  run_started_at: '2026-08-28T21:09:58Z',
                  html_url: 'https://github.com/SemiAnalysisAI/InferenceX/actions/runs/33146794748',
                  head_sha: 'f16abe864f1ad4ad24536b86434b23a9b014d380',
                  model: 'kimik3',
                  precision: 'fp4',
                  hardware: 'b200',
                  framework: 'dynamo-vllm',
                  spec_method: 'mtp',
                  disagg: false,
                },
              ],
            },
          ],
        },
      ),
      errorResponse(
        '400',
        'from or to is missing or not YYYY-MM-DD, or from is after to.',
        '缺少 from 或 to，或其格式不是 YYYY-MM-DD，或 from 晚于 to。',
        PUBLIC_API_ERRORS.invalidDate,
      ),
      errorResponse(
        '500',
        'The workflow query failed.',
        '工作流查询失败。',
        PUBLIC_API_ERRORS.internal,
      ),
    ],
    responseShapeName: 'WorkflowChangelogRange',
    curlUrl: `${API_BASE_URL}/api/v1/workflow-info/changelogs?from=2026-08-01&to=2026-08-31`,
  },
  {
    id: 'list-evaluations',
    group: 'core',
    method: 'GET',
    path: '/api/v1/evaluations',
    summary: text('List evaluation aggregates', '列出评估汇总'),
    description: text(
      'Returns latest-attempt evaluation results with configuration, task, provenance, and metric values.',
      '返回最新尝试的评估结果，包含配置、任务、来源和指标值。',
    ),
    audience: 'public',
    stability: 'stable',
    parameters: [],
    responses: [
      success('Evaluation result rows.', '评估结果行。', evaluationsSchema, [
        {
          id: '13545',
          config_id: 3345,
          hardware: 'gb300',
          framework: 'dynamo-vllm',
          model: 'dsv41flash',
          precision: 'fp4',
          spec_method: 'mtp',
          spec_algorithm: 'dspark',
          spec_draft_model: 'native',
          disagg: true,
          is_multinode: true,
          prefill_tp: 2,
          prefill_ep: 2,
          prefill_dp_attention: true,
          prefill_num_workers: 7,
          decode_tp: 16,
          decode_ep: 16,
          decode_dp_attention: true,
          decode_num_workers: 1,
          num_prefill_gpu: 14,
          num_decode_gpu: 16,
          task: 'gpqa_diamond',
          date: '2026-12-23',
          conc: 6600,
          metrics: { n_eff: 396, em_strict: 0.896465, em_strict_se: 0.0153289 },
          timestamp: '2026-12-23T09:58:51Z',
          run_url: 'https://github.com/SemiAnalysisAI/InferenceX/actions/runs/51224613589',
        },
      ]),
      errorResponse(
        '500',
        'The evaluation query failed.',
        '评估查询失败。',
        'Internal server error',
      ),
    ],
    responseShapeName: 'EvaluationRows',
    curlUrl: `${API_BASE_URL}/api/v1/evaluations`,
  },
  {
    id: 'list-evaluation-samples',
    group: 'core',
    method: 'GET',
    path: '/api/v1/evaluations/{evalResultId}/samples',
    summary: text('List evaluation samples', '列出评估样本'),
    description: text(
      'Per-question drill-down for one stored evaluation result (the id of /api/v1/evaluations): prompt, target, parsed response, raw model response, few-shot demonstrations, pass/fail verdict, score and per-sample metrics, ordered by docId and paginated. total counts the samples matching filter; passedTotal and failedTotal count the whole result (samples without a verdict are in neither). nextOffset is null on the last page. docId returns the page of limit samples that contains it, unfiltered. Only stored samples are served: unofficial runs read from live workflow artifacts are not published. Unknown parameters return 400.',
      '某条已存储评估结果（/api/v1/evaluations 中的 id）的逐题下钻：提示词、目标答案、解析后的回答、模型原始回答、少样本示例、通过/未通过判定、得分及每样本指标，按 docId 排序并分页。total 为符合 filter 的样本数；passedTotal 与 failedTotal 统计整条结果（没有判定的样本不计入两者）。最后一页的 nextOffset 为 null。docId 返回包含该样本、不经过滤、大小为 limit 的那一页。只提供已存储的样本：从实时工作流产物读取的非官方运行不公开。未知参数返回 400。',
    ),
    audience: 'public',
    stability: 'beta',
    parameters: [
      parameter(
        'evalResultId',
        'path',
        true,
        'integer',
        'Evaluation result id, the id field of /api/v1/evaluations rows. Digits only.',
        '评估结果 ID，即 /api/v1/evaluations 数据行的 id 字段。仅限数字。',
        safePositiveIdSchema,
        13545,
      ),
      parameter(
        'filter',
        'query',
        false,
        'enum',
        'all, passed (verdict true) or failed (verdict false). Cannot be combined with docId.',
        'all、passed（判定为 true）或 failed（判定为 false）。不能与 docId 同时使用。',
        { type: 'string', enum: ['all', 'passed', 'failed'], default: 'all' },
        'failed',
      ),
      parameter(
        'offset',
        'query',
        false,
        'integer',
        'Zero-based sample offset within the filtered, docId-ordered list. Cannot be combined with docId.',
        '在已过滤、按 docId 排序的列表中从 0 开始的样本偏移。不能与 docId 同时使用。',
        { type: 'integer', minimum: 0, default: 0 },
        0,
      ),
      parameter(
        'limit',
        'query',
        false,
        'integer',
        'Page size, 1 through 500. Out-of-range values return 400.',
        '每页数量，1 到 500。超出范围返回 400。',
        { type: 'integer', minimum: 1, maximum: 500, default: 100 },
        100,
      ),
      parameter(
        'docId',
        'query',
        false,
        'integer',
        'Return the unfiltered page that contains this sample; offset in the response is that page start. 404 when the result has no such sample.',
        '返回包含该样本的未过滤页面；响应中的 offset 为该页起点。结果中没有该样本时返回 404。',
        { type: 'integer', minimum: 0 },
        12,
      ),
    ],
    responses: [
      success(
        'One page of stored samples with totals.',
        '一页已存储样本及其计数。',
        objectSchema({
          apiVersion: { type: 'string', enum: ['v1'] },
          evalResultId: safePositiveIdSchema,
          filter: { type: 'string', enum: ['all', 'passed', 'failed'] },
          docId: nullableIntegerSchema,
          offset: integerSchema,
          limit: integerSchema,
          total: integerSchema,
          passedTotal: integerSchema,
          failedTotal: integerSchema,
          nextOffset: nullableIntegerSchema,
          samples: arraySchema(evalSampleSchema),
        }),
        {
          apiVersion: 'v1',
          evalResultId: 13545,
          filter: 'failed',
          docId: null,
          offset: 0,
          limit: 50,
          total: 41,
          passedTotal: 355,
          failedTotal: 41,
          nextOffset: null,
          samples: [
            {
              docId: 88,
              prompt: null,
              target: 'D',
              response: 'C',
              rawResponse: 'Answer: C',
              demonstrations: null,
              passed: false,
              score: 0,
              metrics: { exact_match: 0 },
            },
          ],
        },
      ),
      errorResponse(
        '400',
        'evalResultId is not a positive integer, filter / offset / limit / docId is invalid, docId is combined with offset or filter, or the query has an unknown parameter.',
        'evalResultId 不是正整数，filter / offset / limit / docId 无效，docId 与 offset 或 filter 同时使用，或查询包含未知参数。',
        'evalResultId must be a positive integer',
      ),
      errorResponse(
        '404',
        'The evaluation result has no stored samples, or docId is not one of them.',
        '该评估结果没有已存储的样本，或 docId 不在其中。',
        PUBLIC_API_ERRORS.notFound,
      ),
      errorResponse(
        '500',
        'The sample query failed.',
        '样本查询失败。',
        PUBLIC_API_ERRORS.internal,
      ),
    ],
    responseShapeName: 'EvaluationSamplesPage',
    curlUrl: `${API_BASE_URL}/api/v1/evaluations/13545/samples?filter=failed&limit=50`,
  },
  {
    id: 'list-reliability',
    group: 'core',
    method: 'GET',
    path: '/api/v1/reliability',
    summary: text('List benchmark reliability', '列出基准可靠性'),
    description: text(
      'Returns successful and total run counts by hardware and date, up to 2026-07-09.',
      '按硬件和日期返回成功运行数与总运行数，数据截至 2026-07-09。',
    ),
    audience: 'public',
    stability: 'stable',
    parameters: [],
    responses: [
      success('Reliability count rows.', '可靠性计数行。', reliabilitySchema, [
        { hardware: 'b200', date: '2026-07-02', n_success: 39, total: 42 },
      ]),
      errorResponse(
        '500',
        'The reliability query failed.',
        '可靠性查询失败。',
        'Internal server error',
      ),
    ],
    responseShapeName: 'ReliabilityRows',
    curlUrl: `${API_BASE_URL}/api/v1/reliability`,
  },
  {
    id: 'get-tco-feed',
    group: 'external',
    method: 'GET',
    path: '/api/v1/tco-feed',
    summary: text('Compute a TCO feed', '计算 TCO 数据源'),
    description: text(
      'Computes Pareto-frontier throughput points or weighted scores for spreadsheet TCO models. GLM-5.2 and GLM-5.3 are interchangeable releases of one model: a hardware, framework, and precision line that both have run contributes only the release that ran there last. Every scoring assumption is encoded in the URL. CSV returns the same selected view as a flat table.',
      '为电子表格中的 TCO 模型计算帕累托前沿上的吞吐量数据点或加权分数。GLM-5.2 与 GLM-5.3 是同一模型下可互换的小版本（point release）：两者在同一硬件、框架和精度下都有数据时，只取最近一次运行的那个小版本。所有评分假设都编码在 URL 中。CSV 会以扁平表格形式返回当前所选视图中的相同数据。',
    ),
    audience: 'public',
    stability: 'stable',
    parameters: [
      parameter(
        'model',
        'query',
        false,
        'string',
        'DB model key or display model name.',
        '数据库模型键或展示模型名称。',
        { type: 'string', enum: SUPPORTED_TCO_MODELS, default: 'dsv4' },
        'dsv4',
      ),
      parameter(
        'workloads',
        'query',
        false,
        'CSV workload list',
        'Comma-separated <isl>x<osl> token pairs.',
        '以逗号分隔的 <isl>x<osl> token 组合。',
        {
          type: 'string',
          default: '1024x1024,8192x1024',
          pattern: String.raw`^\d+x\d+(,\d+x\d+)*$`,
        },
        '1024x1024,8192x1024',
      ),
      parameter(
        'tiers',
        'query',
        false,
        'CSV number list',
        'Positive interactivity targets in output tokens per second per user.',
        '正数交互性目标，单位为每用户每秒输出 token。',
        { type: 'string', default: '30,50,75,100' },
        '30,50,75,100',
      ),
      parameter(
        'date',
        'query',
        false,
        'date',
        'Use data on or before YYYY-MM-DD. Omit for latest.',
        '使用 YYYY-MM-DD 当日或之前的数据。省略则使用最新数据。',
        { type: 'string', format: 'date' },
        '2026-08-08',
      ),
      parameter(
        'format',
        'query',
        false,
        'enum',
        'Response encoding.',
        '响应编码。',
        { type: 'string', enum: ['json', 'csv'], default: 'json' },
        'json',
      ),
      parameter(
        'view',
        'query',
        false,
        'enum',
        'points returns one row per hardware, workload, and tier. scores returns one row per hardware.',
        'points 针对每个硬件、工作负载与档位的组合返回一行；scores 针对每个硬件返回一行。',
        { type: 'string', enum: ['points', 'scores'], default: 'points' },
        'points',
      ),
      parameter(
        'weights',
        'query',
        false,
        'CSV number list',
        'scores only. One non-negative weight per tier, normalized to sum to 1.',
        '仅用于 scores。每个档位一个非负权重，并归一化为总和 1。',
        { type: 'string', default: '0.35,0.4,0.2,0.05' },
        '0.35,0.4,0.2,0.05',
      ),
      parameter(
        'workload_weights',
        'query',
        false,
        'CSV number list',
        'scores only. One non-negative weight per workload, normalized to sum to 1. Defaults to equal weights.',
        '仅用于 scores。每个工作负载对应一个非负权重；所有权重归一化后总和为 1，默认使用等权重。',
        { type: 'string' },
        '0.5,0.5',
      ),
      parameter(
        'alpha',
        'query',
        false,
        'number',
        'scores only. Input-token value ratio in [0, 10].',
        '仅用于 scores。输入 token 价值比，范围为 [0, 10]。',
        { type: 'number', minimum: 0, maximum: 10, default: 0.25 },
        0.25,
      ),
    ],
    responses: [
      success(
        'The selected points or scores envelope.',
        '所选 points 或 scores 视图的响应对象。',
        tcoFeedSchema,
        {
          model: 'dsv4',
          db_model_keys: ['dsv4'],
          date: null,
          workloads: ['1024x1024', '8192x1024'],
          tiers: [30, 50, 75, 100],
          rows: [
            {
              hardware: 'b200',
              workload: '1024x1024',
              output_tput_per_gpu: 1358.856,
              tier: 50,
              boundary: 'interpolated',
              is_interpolated: true,
              frontier_points: 15,
              frontier_min_interactivity: 7.18,
              frontier_max_interactivity: 193.739,
              latest_date: '2026-07-12',
              oldest_frontier_date: '2026-06-12',
              evidence_date: { from: '2026-06-12', to: '2026-07-12' },
            },
          ],
        },
        [
          {
            mediaType: 'text/csv',
            schema: stringSchema,
            example:
              'hardware,workload,tier,output_tput_per_gpu,boundary,frontier_points,frontier_min_interactivity,frontier_max_interactivity,latest_date,oldest_frontier_date\nb200,1024x1024,50,1358.856,interpolated,15,7.18,193.739,2026-07-12,2026-06-12\n',
          },
        ],
      ),
      errorResponse(
        '400',
        'A model, date, view, format, workload, tier, weight, or alpha value is invalid.',
        '模型、日期、视图、格式、工作负载、档位、权重或 alpha 值无效。',
        'Invalid tiers: expected comma-separated positive numbers',
      ),
      errorResponse(
        '500',
        'The TCO calculation failed.',
        'TCO 计算失败。',
        'Internal server error',
      ),
    ],
    responseShapeName: 'TcoFeed',
    curlUrl: `${API_BASE_URL}/api/v1/tco-feed?model=dsv4&workloads=1024x1024,8192x1024&tiers=30,50,75,100&view=points&format=json`,
  },
  {
    id: 'get-submissions',
    group: 'external',
    method: 'GET',
    path: '/api/v1/submissions',
    summary: text('Read submission coverage', '读取提交覆盖'),
    description: text(
      'MiniMax M4 preview rows omit deployment fields, including chip counts and parallelism. Returns configuration-level submission summaries and daily hardware submission volume.',
      'MiniMax M4 预览结果不返回卡数、并行方式等部署字段。返回配置级提交汇总和每日硬件提交量。',
    ),
    audience: 'public',
    stability: 'stable',
    parameters: [],
    responses: [
      success('Submission summary and volume arrays.', '提交汇总和数量数组。', submissionsSchema, {
        summary: [
          {
            model: 'dsv41flash',
            hardware: 'mi355x',
            framework: 'vllm',
            precision: 'fp4',
            spec_method: 'mtp',
            disagg: false,
            is_multinode: false,
            num_prefill_gpu: 2,
            num_decode_gpu: 2,
            prefill_tp: 2,
            prefill_ep: 1,
            decode_tp: 2,
            decode_ep: 1,
            date: '2026-12-03',
            total_datapoints: 10,
            max_concurrency: 384,
            image: 'vllm/vllm-openai-rocm:deepseek-v41-flash-8a13616',
            distinct_sequences: 1,
            scenarios: ['agentic-traces'],
            distinct_concurrencies: 10,
          },
        ],
        volume: [{ date: '2026-12-03', hardware: 'mi355x', datapoints: 22 }],
      }),
      errorResponse(
        '500',
        'The submissions query failed.',
        '提交查询失败。',
        'Internal server error',
      ),
    ],
    responseShapeName: 'Submissions',
    curlUrl: `${API_BASE_URL}/api/v1/submissions`,
  },
  {
    id: 'get-framework-releases',
    group: 'external',
    method: 'GET',
    path: '/api/v1/framework-releases',
    summary: text('Read latest framework releases', '读取最新框架版本'),
    description: text(
      'Returns the highest-versioned non-draft, non-prerelease engine release (tag starting with v) among the 20 most recent GitHub releases for vLLM and SGLang, with its publish time. commits maps each unversioned nightly commit in an active benchmark image to its GitHub compare status against that release; behind means the commit is an ancestor of the release. Commits GitHub cannot resolve are omitted. A null value means the upstream lookup had no usable release.',
      '返回 vLLM 和 SGLang 最近 20 个 GitHub release 中版本号最高的非草稿、非预发布引擎版本（标签以 v 开头）及其发布时间。commits 列出当前基准测试镜像中不带版本号的 nightly commit，以及 GitHub 比较该 commit 与此 release 的结果；behind 表示该 commit 是此 release 的祖先提交。GitHub 无法解析的 commit 不会列出。null 表示上游查询没有可用版本。',
    ),
    audience: 'public',
    stability: 'stable',
    parameters: [],
    responses: [
      success(
        'Framework keys mapped to the release tag, ISO 8601 publish time and nightly commit statuses, or null.',
        '框架键映射到版本标签、ISO 8601 发布时间和 nightly commit 比较结果；无可用版本时为 null。',
        mapSchema({
          oneOf: [
            objectSchema({
              tag: stringSchema,
              publishedAt: { type: 'string', format: 'date-time' },
              commits: mapSchema({
                type: 'string',
                enum: ['ahead', 'behind', 'diverged', 'identical'],
              }),
            }),
            { type: 'null' },
          ],
        }),
        {
          vllm: {
            tag: 'v0.36.0',
            publishedAt: '2026-12-25T10:21:27Z',
            commits: {
              '01fba62': 'behind',
              '5a6706eb7264f6906bc32e39863abf7625d59605': 'diverged',
            },
          },
          sglang: {
            tag: 'v1.0.1',
            publishedAt: '2026-12-22T05:08:06Z',
            commits: { '11249fb5': 'behind', b7dd2d4a: 'diverged' },
          },
        },
      ),
      errorResponse('500', 'The release lookup failed.', '版本查询失败。', 'Internal server error'),
    ],
    responseShapeName: 'FrameworkReleases',
    curlUrl: `${API_BASE_URL}/api/v1/framework-releases`,
  },
  {
    id: 'get-latest-images',
    group: 'external',
    method: 'GET',
    path: '/api/v1/latest-images',
    summary: text('Read latest runtime images', '读取最新运行镜像'),
    description: text(
      'Returns the latest container image observed for each benchmark configuration and sequence.',
      '返回每个基准配置和序列最近观测到的容器镜像。',
    ),
    audience: 'public',
    stability: 'stable',
    parameters: [],
    responses: [
      success('Latest image rows.', '最新镜像行。', latestImagesSchema, [
        {
          model: 'dsr1',
          hardware: 'b200',
          framework: 'dynamo-sglang',
          precision: 'fp4',
          spec_method: 'mtp',
          disagg: true,
          isl: 1024,
          osl: 1024,
          benchmark_type: 'single_turn',
          image: 'lmsysorg/sglang:v0.5.12.post1',
          date: '2026-07-08',
        },
        {
          model: 'dsv4',
          hardware: 'b200',
          framework: 'dynamo-sglang',
          precision: 'fp4',
          spec_method: 'mtp',
          disagg: false,
          isl: null,
          osl: null,
          benchmark_type: 'agentic_traces',
          image: 'lmsysorg/sglang:nightly-dev-20260916-c9a8fba9',
          date: '2026-09-22',
        },
      ]),
      errorResponse('500', 'The image query failed.', '镜像查询失败。', 'Internal server error'),
    ],
    responseShapeName: 'LatestImageRows',
    curlUrl: `${API_BASE_URL}/api/v1/latest-images`,
  },
  {
    id: 'list-datasets',
    group: 'datasets',
    method: 'GET',
    path: '/api/v1/datasets',
    summary: text('List ingested datasets', '列出已导入的数据集'),
    description: text(
      'Returns dataset registry cards without the large chart_data field.',
      '返回数据集目录卡片，不包含较大的 chart_data 字段。',
    ),
    audience: 'public',
    stability: 'stable',
    parameters: [],
    responses: [
      success('Dataset registry records.', '数据集目录记录。', arraySchema(datasetRecordSchema), [
        datasetExample,
      ]),
      errorResponse(
        '500',
        'The dataset registry query failed.',
        '数据集目录查询失败。',
        'Internal server error',
      ),
    ],
    responseShapeName: 'DatasetRecords',
    curlUrl: `${API_BASE_URL}/api/v1/datasets`,
  },
  {
    id: 'get-dataset',
    group: 'datasets',
    method: 'GET',
    path: '/api/v1/datasets/{slug}',
    summary: text('Read dataset details', '读取数据集详情'),
    description: text(
      'Returns one dataset registry record plus its precomputed chart_data distributions.',
      '返回一条数据集目录记录及其预计算的 chart_data 分布。',
    ),
    audience: 'public',
    stability: 'stable',
    parameters: [
      parameter(
        'slug',
        'path',
        true,
        'string',
        'Dataset slug from the registry.',
        '目录中的数据集 slug。',
        { type: 'string', minLength: 1 },
        'cc-traces-weka-062126',
      ),
    ],
    responses: [
      success(
        'Dataset metadata with chart_data.',
        '包含 chart_data 的数据集元数据。',
        objectSchema({ ...datasetRecordSchema.properties, chart_data: anyObjectSchema }),
        {
          ...datasetExample,
          chart_data: {
            version: 3,
            turnsPerConversation: {
              bins: [{ x0: 0, x1: 74.425, count: 224 }],
              stats: {
                max: 2977,
                min: 2,
                p75: 140,
                p90: 330.2,
                p95: 553.4,
                mean: 144.524,
                count: 393,
                median: 65,
              },
            },
          },
        },
      ),
      errorResponse('404', 'No dataset has this slug.', '没有使用此 slug 的数据集。', 'Not found'),
      errorResponse(
        '500',
        'The dataset query failed.',
        '数据集查询失败。',
        'Internal server error',
      ),
    ],
    responseShapeName: 'DatasetDetail',
    curlUrl: `${API_BASE_URL}/api/v1/datasets/cc-traces-weka-062126`,
  },
  {
    id: 'list-dataset-conversations',
    group: 'datasets',
    method: 'GET',
    path: '/api/v1/datasets/{slug}/conversations',
    summary: text('List dataset conversations', '列出数据集会话'),
    description: text(
      'Returns a searchable, sorted, paginated conversation index. It contains counts only, not the full conversation structure.',
      '返回可搜索、排序和分页的会话索引。只包含计数，不包含完整会话结构。',
    ),
    audience: 'public',
    stability: 'stable',
    parameters: [
      parameter(
        'slug',
        'path',
        true,
        'string',
        'Dataset slug from the registry.',
        '目录中的数据集 slug。',
        { type: 'string', minLength: 1 },
        'cc-traces-weka-062126',
      ),
      parameter(
        'search',
        'query',
        false,
        'string',
        'Trimmed conversation ID search, at most 100 characters.',
        '按会话 ID 搜索，会先去除首尾空格，最多 100 个字符。',
        { type: 'string', maxLength: 100 },
        '00ca01c4aaeccee751ae6285beb54dea262f',
      ),
      parameter(
        'limit',
        'query',
        false,
        'integer',
        'Page size, clamped to 1 through 200.',
        '每页数量；小于 1 时按 1 处理，大于 200 时按 200 处理。',
        { type: 'integer', minimum: 1, maximum: 200, default: 50 },
        50,
      ),
      parameter(
        'offset',
        'query',
        false,
        'integer',
        'Zero-based row offset. Negative values become 0.',
        '从 0 开始的行偏移。负数会变为 0。',
        { type: 'integer', minimum: 0, default: 0 },
        0,
      ),
      parameter(
        'sort',
        'query',
        false,
        'enum',
        'Sort by tokens, turns, subagents, or id. Unknown values fall back to tokens.',
        '按 tokens、turns、subagents 或 id 排序。未知值回退到 tokens。',
        { type: 'string', enum: ['tokens', 'turns', 'subagents', 'id'], default: 'tokens' },
        'tokens',
      ),
    ],
    responses: [
      success(
        'Total count and conversation index items.',
        '总数和会话索引项。',
        objectSchema({ total: integerSchema, items: arraySchema(conversationItemSchema) }),
        {
          total: 393,
          items: [
            {
              conv_id: '5b6e131844fbcb4a57f8cf516831dc679004',
              models: ['claude-fable-5', 'claude-haiku-4-5-20251001', 'claude-opus-4-8'],
              num_turns: 2977,
              num_subagent_groups: 75,
              total_in: 1505889984,
              total_out: 5055414,
              total_cached: 1488303808,
            },
          ],
        },
      ),
      errorResponse(
        '400',
        'search exceeds 100 characters.',
        'search 超过 100 个字符。',
        'search too long',
      ),
      errorResponse('404', 'No dataset has this slug.', '没有使用此 slug 的数据集。', 'Not found'),
      errorResponse(
        '500',
        'The conversation query failed.',
        '会话查询失败。',
        'Internal server error',
      ),
    ],
    responseShapeName: 'ConversationList',
    curlUrl: `${API_BASE_URL}/api/v1/datasets/cc-traces-weka-062126/conversations?limit=50&offset=0&sort=tokens`,
  },
  {
    id: 'get-dataset-conversation',
    group: 'datasets',
    method: 'GET',
    path: '/api/v1/datasets/{slug}/conversations/{convId}',
    summary: text('Read a conversation structure', '读取会话结构'),
    description: text(
      'Returns one conversation and its flamegraph-ready nested structure. App Router decodes each path value once.',
      '返回单个会话及可用于火焰图的嵌套结构。App Router 对每个路径值解码一次。',
    ),
    audience: 'public',
    stability: 'stable',
    parameters: [
      parameter(
        'slug',
        'path',
        true,
        'string',
        'Dataset slug from the registry.',
        '目录中的数据集 slug。',
        { type: 'string', minLength: 1 },
        'cc-traces-weka-062126',
      ),
      parameter(
        'convId',
        'path',
        true,
        'string',
        'Conversation ID exactly as listed by the conversation index.',
        '会话 ID，必须与会话索引中列出的值完全一致。',
        { type: 'string', minLength: 1 },
        '00ca01c4aaeccee751ae6285beb54dea262f',
      ),
    ],
    responses: [
      success(
        'Conversation counts and nested structure.',
        '会话计数和嵌套结构。',
        objectSchema({ ...conversationItemSchema.properties, structure: anyObjectSchema }),
        {
          conv_id: '00ca01c4aaeccee751ae6285beb54dea262f',
          models: ['claude-fable-5', 'claude-haiku-4-5-20251001'],
          num_turns: 29,
          num_subagent_groups: 3,
          total_in: 3971584,
          total_out: 35287,
          total_cached: 3609536,
          structure: {
            blockSize: 64,
            totals: {
              in: 3971584,
              out: 35287,
              cached: 3609536,
              numTurns: 29,
              uncached: 362048,
              numSubagentGroups: 3,
            },
            nodes: [
              {
                in: 640,
                out: 24,
                endS: 5.396,
                kind: 'turn',
                model: 'claude-fable-5',
                cached: 0,
                startS: 0,
                rawIndex: 0,
                uncached: 640,
                turnIndex: 0,
              },
            ],
          },
        },
      ),
      errorResponse(
        '404',
        'The dataset or conversation does not exist.',
        '数据集或会话不存在。',
        'Not found',
      ),
      errorResponse(
        '500',
        'The conversation query failed.',
        '会话查询失败。',
        'Internal server error',
      ),
    ],
    responseShapeName: 'ConversationDetail',
    curlUrl: `${API_BASE_URL}/api/v1/datasets/cc-traces-weka-062126/conversations/00ca01c4aaeccee751ae6285beb54dea262f`,
  },
  {
    id: 'get-collectivex-latest',
    group: 'collectivex',
    method: 'GET',
    path: '/api/v1/collectivex/latest',
    summary: text('Read the latest CollectiveX dataset', '读取最新 CollectiveX 数据集'),
    description: text(
      'Returns the versioned neutral dataset of the newest stored run. Each run is one uploaded CollectiveX results directory laid over the previous latest run (each uploaded case replaces the stored result of the same case) and holds at least one measured result: run_id is the upload time in epoch seconds (raised past the newest stored run when needed), run_attempt is 1, and run.source_sha identifies the last upload. Retained measurements can differ. Use series[].source_sha for each EP measurement. run.covered_skus lists only pools with a measured result. Runs are ingested when an operator uploads them, never on read. In series[].points[], components.*.latency_us, components.*.activation_data_rate_gbps_at_latency_percentile, components.*.payload_data_rate_gbps_at_latency_percentile and roundtrip_token_rate_at_latency_percentile carry p50, p90, p95 and p99; p90, p95 and p99 are null where the harness withheld a tail because too many samples were misaligned or host-stalled, while p50 is always a number. series[].library_version is the backend build the case ran (null where the result recorded none). Optional swap_blocks results contain verified copy latency in microseconds and payload GB/s (bytes counted once), with block_bytes, num_blocks, runtime provenance and skipped-point counts. Multi-pool sweeps preserve each GPU pool as an independent result. Each (sku, case_id) must be unique in the matrix. EP replacements must match the stored workload, routing, hidden, topk and experts. Series and coverage rows agree on workload, routing, hidden (token width), topk and experts. Unrecorded fields are null. Activation rates and payload_bytes aggregate all ranks. Payload rates are per rank (aggregate divided by EP size). Each series carries maturity (candidate when no serving engine can select the configuration), and components.pair_period is the chained steady-state period, the headline latency.',
      '返回最新已存储运行的带版本中立数据集。每次运行对应一次上传的 CollectiveX 结果目录，叠加在上一次最新运行之上（上传的 case 会替换该 case 已存储的结果），且至少包含一个已测量结果：run_id 为上传时间的 Unix 秒级时间戳（必要时递增至最新已存储运行之后），run_attempt 为 1，run.source_sha 对应最近一次上传。沿用的 EP 测量结果可能来自其他版本，具体见 series[].source_sha。run.covered_skus 只列出有已测量结果的资源池。运行在运维人员上传时导入，读取时不会导入。 在 series[].points[] 中，components.*.latency_us、components.*.activation_data_rate_gbps_at_latency_percentile、components.*.payload_data_rate_gbps_at_latency_percentile 与 roundtrip_token_rate_at_latency_percentile 包含 p50、p90、p95 和 p99；若测试工具因过多样本未对齐或被主机阻塞而未发布尾部延迟，p90、p95 和 p99 为 null，p50 始终为数值。series[].library_version 为该 case 运行的后端构建版本（结果未记录时为 null）。可选的 swap_blocks 结果包含校验通过的复制延迟（微秒）和有效载荷 GB/s（字节数仅计算一次），并保留 block_bytes、num_blocks、运行环境来源及未测量组合数。多池扫描分别保留各 GPU 池的独立结果。矩阵中的 (sku, case_id) 必须唯一。替换 EP 结果时，workload、routing、hidden、topk 和 experts 须与已存储的结果一致。序列与覆盖记录中的 workload、routing、hidden（token 维度）、topk 和 experts 须一致。未记录的字段为 null。激活数据速率和 payload_bytes 均为所有 rank 的合计值，载荷速率为每个 rank 的平均值（总速率除以 EP 规模）。每个序列带有 maturity（candidate 表示目前没有推理引擎可以选用该配置），components.pair_period 为连续成对的稳态周期，即主延迟指标。',
    ),
    audience: 'public',
    stability: 'beta',
    parameters: [
      parameter(
        'version',
        'query',
        true,
        'enum',
        'CollectiveX contract version.',
        'CollectiveX 契约版本。',
        { type: 'integer', enum: [...COLLECTIVEX_VERSIONS] },
        COLLECTIVEX_VERSIONS.at(-1) ?? 1,
      ),
      collectiveXReaderParam,
    ],
    responses: [
      success(
        'Latest CollectiveX run, coverage, series and swap_blocks results. The kv-transfer suite was archived on 2026-11-10; kv is empty unless the stored run still carries KV cases.',
        '最新的 CollectiveX 运行记录、覆盖情况、序列和 swap_blocks 结果。kv-transfer 套件已于 2026-11-10 归档；除非已存储的运行仍包含 KV 用例，否则 kv 为空。',
        collectiveXDatasetSchema,
        collectiveXDatasetExample,
      ),
      errorResponse(
        '400',
        'version is missing or unsupported.',
        'version 缺失或不受支持。',
        'Unknown version',
      ),
      errorResponse(
        '404',
        'No run is stored for the version.',
        '该版本下没有已存储的运行。',
        'Not found',
      ),
      errorResponse(
        '500',
        'The stored run query failed.',
        '已存储运行查询失败。',
        'Internal server error',
      ),
    ],
    responseShapeName: 'CollectiveXDataset',
    curlUrl: `${API_BASE_URL}/api/v1/collectivex/latest?version=1&v=${COLLECTIVEX_READER_VERSION}`,
  },
  {
    id: 'list-collectivex-runs',
    group: 'collectivex',
    method: 'GET',
    path: '/api/v1/collectivex/runs',
    summary: text('List CollectiveX runs', '列出 CollectiveX 运行'),
    description: text(
      'Returns every stored run summary, newest upload first. Only uploads with at least one measured result are runs, and covered_skus lists only pools with a measured result. Runs are ingested ahead of reads, so discovery_complete is always true; the field is kept for existing clients.',
      '按上传时间从新到旧返回全部已存储的运行汇总。只有至少包含一个已测量结果的上传才构成运行，covered_skus 只列出有已测量结果的资源池。运行在读取前即已导入，因此 discovery_complete 始终为 true；保留该字段是为了兼容现有客户端。',
    ),
    audience: 'public',
    stability: 'beta',
    parameters: [
      parameter(
        'version',
        'query',
        true,
        'enum',
        'CollectiveX contract version.',
        'CollectiveX 契约版本。',
        { type: 'integer', enum: [...COLLECTIVEX_VERSIONS] },
        COLLECTIVEX_VERSIONS.at(-1) ?? 1,
      ),
    ],
    responses: [
      success(
        'Version, run summaries, and discovery_complete (always true).',
        '版本、运行汇总以及 discovery_complete（始终为 true）。',
        objectSchema({
          version: integerSchema,
          runs: arraySchema(collectiveRunSummarySchema),
          discovery_complete: booleanSchema,
        }),
        {
          version: 1,
          runs: [
            {
              run_id: '1793194483',
              kv_cases: { measured: 0, requested: 0 },
              conclusion: 'success',
              swap_cases: { measured: 4, requested: 18 },
              run_attempt: 1,
              covered_skus: ['mi300x', 'mi325x'],
              generated_at: '2026-10-28T13:34:43Z',
              measured_cases: 42,
              requested_cases: 250,
              terminal_counts: { failed: 1, measured: 42, unsupported: 6 },
              terminal_points: 672,
              requested_points: 2146,
            },
          ],
          discovery_complete: true,
        },
      ),
      errorResponse(
        '400',
        'version is missing or unsupported.',
        'version 缺失或不受支持。',
        'Unknown version',
      ),
      errorResponse(
        '500',
        'The stored run list query failed.',
        '已存储运行列表查询失败。',
        'Internal server error',
      ),
    ],
    responseShapeName: 'CollectiveXRunList',
    curlUrl: `${API_BASE_URL}/api/v1/collectivex/runs?version=1`,
  },
  {
    id: 'list-collectivex-changelog',
    group: 'collectivex',
    method: 'GET',
    path: '/api/v1/collectivex/changelog',
    summary: text('List CollectiveX changelog entries', '列出 CollectiveX 变更记录'),
    description: text(
      'Returns the InferenceX collectivex/perf-changelog.yaml entries linked to stored runs, newest first. Each row covers one entry in one run and gives the pair-period p50 before and after each selected case changed. When linking runs, a new case or a change in workload, routing, hidden, topk or experts yields before=null. For older changes without an EP workload, the API matches (sku, case_id) in the linked run’s request matrix or result documents before filtering. Entries with no matching changes are omitted. With v=2, each change includes workload, which is null if no model could be recovered. The dashboard shows the smallest and largest tokens-per-rank values in after and matches before by token count. Compare only successful results. A rounded zero baseline has no percentage change. The pools field retains the original scope of the entry. Use changes[].sku for pools affected by the selected model.',
      '按时间从新到旧返回已关联到运行的 InferenceX collectivex/perf-changelog.yaml 变更记录。每次运行的每条记录占一行，列出相关用例变更前后的成对周期 p50。关联运行时，若用例为新增用例，或 workload、routing、hidden、topk、experts 中任一字段发生变化，before 为 null。若旧记录缺少 EP 模型键，API 会先按 (sku, case_id) 在关联运行的用例矩阵或结果文件中查找 workload，再筛选变更。没有匹配用例变更的记录不会返回。传入 v=2 时，每项变更都包含 workload 字段。若仍无法确定模型，该字段为 null。仪表板选取 after 中每个 rank 的最小和最大 token 数，按相同的 token 数匹配 before。仅比较测量成功的结果。若基准值舍入后为零，则不计算变化百分比。pools 保留原记录涉及的全部 GPU 池。要查看所选模型涉及哪些池，请读取 changes[].sku。',
    ),
    audience: 'public',
    stability: 'beta',
    parameters: [
      parameter(
        'version',
        'query',
        true,
        'enum',
        'CollectiveX contract version.',
        'CollectiveX 契约版本。',
        { type: 'integer', enum: [...COLLECTIVEX_VERSIONS] },
        COLLECTIVEX_VERSIONS.at(-1) ?? 1,
      ),
      parameter(
        'workload',
        'query',
        false,
        'string',
        'Filter changes by a nonempty EP model key. Only changes that still lack an EP model appear under every model. Omit to read all models in this version, as the dashboard does for swap-only runs. The dashboard shows the first six changes per entry after filtering.',
        '按非空的 EP 模型键筛选用例变更。只有仍无法确定 EP 模型的变更才会在所有模型下显示。省略此参数时返回该版本中所有模型的变更，与仅含 swap_blocks 的运行在仪表板上的展示范围一致。仪表板在筛选后只展示每条记录的前六项变更。',
        { type: 'string', minLength: 1, pattern: String.raw`\S` },
        'deepseek-v4-pro',
      ),
      collectiveXReaderParam,
    ],
    responses: [
      success(
        'Version and linked changelog entries. The example uses synthetic case data.',
        '版本和已关联的变更记录。示例中的用例数据为模拟数据。',
        objectSchema({
          version: integerSchema,
          entries: arraySchema(
            objectSchema({
              run_id: stringSchema,
              entry_index: integerSchema,
              pr_number: integerSchema,
              pr_link: stringSchema,
              date: stringSchema,
              pools: arraySchema(stringSchema),
              selectors: anyObjectSchema,
              description: stringSchema,
              changes: arraySchema(
                objectSchema(
                  {
                    sku: stringSchema,
                    case_id: stringSchema,
                    workload: nullableStringSchema,
                    before: { type: ['object', 'null'], additionalProperties: true },
                    after: anyObjectSchema,
                  },
                  ['sku', 'case_id', 'before', 'after'],
                ),
              ),
            }),
          ),
        }),
        {
          version: 1,
          entries: [
            {
              run_id: '1793344844',
              entry_index: 14,
              pr_number: 4674,
              pr_link: 'https://github.com/SemiAnalysisAI/InferenceX/pull/4674',
              date: '2026-10-30',
              pools: ['mi300x'],
              selectors: { backends: ['uccl-ep'], modes: ['low-latency'], precisions: ['fp8'] },
              description: "Model UCCL-EP's in-kernel FP8 cast exactly in Low-latency mode.",
              changes: [
                {
                  sku: 'mi300x',
                  case_id: 'mi300x-uccl-ep-deepseek-v4-pro-low-latency-decode-ep8-uniform-fp8',
                  workload: 'deepseek-v4-pro',
                  before: null,
                  after: {
                    run_id: '1793344844',
                    status: 'success',
                    kernel_generation: null,
                    library_version: null,
                    pair_period_p50_us: [[1, 871]],
                  },
                },
              ],
            },
          ],
        },
      ),
      errorResponse(
        '400',
        'version is missing or unsupported, or workload is blank.',
        'version 缺失或不受支持，或 workload 为空。',
        'Unknown version',
      ),
      errorResponse(
        '500',
        'The changelog query failed.',
        '变更记录查询失败。',
        'Internal server error',
      ),
    ],
    responseShapeName: 'CollectiveXChangelog',
    curlUrl: `${API_BASE_URL}/api/v1/collectivex/changelog?version=1&v=${COLLECTIVEX_READER_VERSION}`,
  },
  {
    id: 'get-collectivex-run',
    group: 'collectivex',
    method: 'GET',
    path: '/api/v1/collectivex/runs/{runId}',
    summary: text('Read a CollectiveX run', '读取 CollectiveX 运行'),
    description: text(
      'Returns one stored run as a versioned CollectiveX dataset. The run ID is the upload time in epoch seconds (raised past the newest stored run when needed), as listed by /api/v1/collectivex/runs. run.source_sha identifies the last upload. Retained measurements can differ. Use series[].source_sha for each EP measurement. In series[].points[], components.*.latency_us, components.*.activation_data_rate_gbps_at_latency_percentile, components.*.payload_data_rate_gbps_at_latency_percentile and roundtrip_token_rate_at_latency_percentile carry p50, p90, p95 and p99; p90, p95 and p99 are null where the harness withheld a tail because too many samples were misaligned or host-stalled, while p50 is always a number. Each (sku, case_id) must be unique in the matrix. EP replacements must match the stored workload, routing, hidden, topk and experts. Series and coverage rows agree on workload, routing, hidden (token width), topk and experts. Unrecorded fields are null. Activation rates and payload_bytes aggregate all ranks. Payload rates are per rank (aggregate divided by EP size). Each series carries maturity (candidate when no serving engine can select the configuration), and components.pair_period is the chained steady-state period, the headline latency.',
      '以带版本的 CollectiveX 数据集返回一次已存储的运行。运行 ID 为上传时间的 Unix 秒级时间戳（必要时递增至最新已存储运行之后），与 /api/v1/collectivex/runs 列出的一致。run.source_sha 对应最近一次上传。沿用的 EP 测量结果可能来自其他版本，具体见 series[].source_sha。在 series[].points[] 中，components.*.latency_us、components.*.activation_data_rate_gbps_at_latency_percentile、components.*.payload_data_rate_gbps_at_latency_percentile 与 roundtrip_token_rate_at_latency_percentile 包含 p50、p90、p95 和 p99；若测试工具因过多样本未对齐或被主机阻塞而未发布尾部延迟，p90、p95 和 p99 为 null，p50 始终为数值。矩阵中的 (sku, case_id) 必须唯一。替换 EP 结果时，workload、routing、hidden、topk 和 experts 须与已存储的结果一致。序列与覆盖记录中的 workload、routing、hidden（token 维度）、topk 和 experts 须一致。未记录的字段为 null。激活数据速率和 payload_bytes 均为所有 rank 的合计值，载荷速率为每个 rank 的平均值（总速率除以 EP 规模）。每个序列带有 maturity（candidate 表示目前没有推理引擎可以选用该配置），components.pair_period 为连续成对的稳态周期，即主延迟指标。',
    ),
    audience: 'public',
    stability: 'beta',
    parameters: [
      parameter(
        'runId',
        'path',
        true,
        'integer',
        'Positive run ID: the upload time in epoch seconds, below 10^10.',
        '正整数运行 ID：上传时间的 Unix 秒级时间戳，小于 10^10。',
        positiveIdSchema,
        1793194483,
      ),
      parameter(
        'version',
        'query',
        true,
        'enum',
        'CollectiveX contract version.',
        'CollectiveX 契约版本。',
        { type: 'integer', enum: [...COLLECTIVEX_VERSIONS] },
        COLLECTIVEX_VERSIONS.at(-1) ?? 1,
      ),
      collectiveXReaderParam,
    ],
    responses: [
      success(
        'The requested CollectiveX dataset.',
        '请求的 CollectiveX 数据集。',
        collectiveXDatasetSchema,
        collectiveXDatasetExample,
      ),
      errorResponse(
        '400',
        'version or runId is invalid.',
        'version 或 runId 无效。',
        'Unknown version or run id',
      ),
      errorResponse('404', 'The run is not stored.', '该运行未存储。', 'Not found'),
      errorResponse('500', 'The run query failed.', '运行查询失败。', 'Internal server error'),
    ],
    responseShapeName: 'CollectiveXDataset',
    curlUrl: `${API_BASE_URL}/api/v1/collectivex/runs/1793194483?version=1&v=${COLLECTIVEX_READER_VERSION}`,
  },
  {
    id: 'get-agentic-aggregates',
    group: 'diagnostics',
    method: 'GET',
    path: '/api/v1/agentic-aggregates',
    summary: text('Read agentic aggregate percentiles', '读取智能体汇总百分位'),
    description: text(
      'Returns ISL, OSL, KV-cache utilization, and prefix-cache hit-rate percentiles keyed by benchmark result ID. Prefix percentiles are null when cache evidence or interval coverage cannot be verified. Split deployments require verified service or frontend measurements for prefix percentiles. Pooled samples are excluded. KV utilization is independent. The optional serverChartWindow gives profiling bounds in nanoseconds. Only metrics flagged true use chart samples within that window, excluding ambiguous boundary samples. If the trace identity does not match the point or server_profile_invalid is 1, all four percentile sets are null. IDs are deduplicated and at most 200 are accepted.',
      '按基准结果 ID 返回 ISL、OSL、KV 缓存利用率和前缀缓存命中率百分位。无法核实缓存计数或采样区间覆盖范围时，前缀缓存命中率百分位为 null。分离式部署的前缀缓存命中率百分位仅使用经过核实的服务或前端数据，不采用 pooled 样本。KV 利用率独立统计。可选的 serverChartWindow 给出 profiling 阶段的起止时间（纳秒）。仅标记为 true 的指标采用该范围内的图表样本，已排除边界不明确的样本。关联的 trace 与数据点不匹配或 server_profile_invalid 为 1 时，四类百分位均为 null。ID 会去重，最多接受 200 个。',
    ),
    audience: 'public',
    stability: 'beta',
    parameters: [
      parameter(
        'ids',
        'query',
        true,
        'comma-separated integers',
        'One to 200 positive benchmark result IDs.',
        '1 到 200 个正整数基准结果 ID。',
        idListSchema,
        '447975,447974',
      ),
    ],
    responses: [
      success(
        'Result IDs mapped to aggregate percentiles or null metric groups.',
        '结果 ID 映射到汇总百分位或 null 指标组。',
        mapSchema(
          objectSchemaWithOptional(
            {
              id: integerSchema,
              isl: nullablePercentileSchema,
              osl: nullablePercentileSchema,
              kvCacheUtil: nullablePercentileSchema,
              prefixCacheHitRate: nullablePercentileSchema,
              serverChartWindow: objectSchema(
                {
                  startNs: integerSchema,
                  endNs: integerSchema,
                  missingEndSeconds: {
                    type: 'number',
                    description:
                      'Partial coverage: seconds missing at the end of profiling. No samples are interpolated.',
                  },
                  kvCacheUtil: { type: 'boolean', enum: [true] },
                  prefixCacheHitRate: { type: 'boolean', enum: [true] },
                },
                ['startNs', 'endNs'],
              ),
            },
            ['serverChartWindow'],
          ),
        ),
        {
          '447975': {
            id: 447975,
            isl: {
              n: 11789,
              p50: 88821,
              p75: 190165,
              p90: 349905,
              p95: 559520,
              p99: 774465,
              mean: 148545,
            },
            osl: {
              n: 11789,
              p50: 461,
              p75: 1109,
              p90: 2385.6,
              p95: 3919.2,
              p99: 9059.96,
              mean: 1038.17,
            },
            kvCacheUtil: {
              n: 7261,
              p50: 0.0421898,
              p75: 0.0545528,
              p90: 0.0688355,
              p95: 0.0779174,
              p99: 0.0943579,
              mean: 0.0427425,
            },
            prefixCacheHitRate: {
              n: 6085,
              p50: 0.980693,
              p75: 0.990449,
              p90: 0.994336,
              p95: 0.995871,
              p99: 0.998128,
              mean: 0.944963,
            },
          },
        },
      ),
      errorResponse(
        '400',
        'ids is missing, malformed, or exceeds 200 unique IDs.',
        'ids 缺失、格式错误或超过 200 个唯一 ID。',
        PUBLIC_API_ERRORS.idsRequired,
      ),
      errorResponse(
        '500',
        'The aggregate query failed.',
        '汇总查询失败。',
        PUBLIC_API_ERRORS.internal,
      ),
    ],
    responseShapeName: 'AgenticAggregateMap',
    curlUrl: `${API_BASE_URL}/api/v1/agentic-aggregates?ids=447975,447974`,
  },
  {
    id: 'get-sequence-lengths',
    group: 'diagnostics',
    method: 'GET',
    path: '/api/v1/sequence-lengths',
    summary: text('Read pooled ISL and OSL percentiles', '读取合并后的 ISL 与 OSL 百分位'),
    description: text(
      'Returns completed-request input (ISL) and output (OSL) token-length percentiles pooled over the given AgentX benchmark result IDs: the line the inference chart prints under its legend for the points it draws. Each point’s stored sketch is merged before percentiles are read, so the result is not an average of per-point percentiles. Sketch bins are 1/256 octave wide, so percentiles are approximate to about 0.3%. coveredPoints counts IDs with a usable sketch; the chart prints the line only when complete is true. isl and osl are null when no ID has a sketch. IDs are deduplicated and at most 1000 are accepted.',
      '返回给定 AgentX 基准结果 ID 合并后的已完成请求输入（ISL）与输出（OSL）token 长度百分位，即推理图表在图例下方为所绘数据点显示的一行。先合并各数据点存储的 sketch，再读取百分位，因此结果并非各点百分位的平均值。sketch 分箱宽度为 1/256 倍频程，百分位误差约 0.3%。coveredPoints 为具有可用 sketch 的 ID 数；仅当 complete 为 true 时图表才显示该行。所有 ID 均无 sketch 时 isl 和 osl 为 null。ID 会去重，最多接受 1000 个。',
    ),
    audience: 'public',
    stability: 'beta',
    parameters: [
      parameter(
        'ids',
        'query',
        true,
        'comma-separated integers',
        'One to 1000 positive AgentX benchmark result IDs.',
        '1 到 1000 个正整数 AgentX 基准结果 ID。',
        idListSchema,
        '447975,447974',
      ),
    ],
    responses: [
      success(
        'Pooled ISL and OSL percentiles with sketch coverage.',
        '合并后的 ISL 与 OSL 百分位及 sketch 覆盖情况。',
        objectSchema({
          isl: tokenLengthPercentileSchema,
          osl: tokenLengthPercentileSchema,
          coveredPoints: integerSchema,
          requestedPoints: integerSchema,
          complete: booleanSchema,
        }),
        {
          isl: { p50: 90367.5, p75: 196352, p90: 358912, p95: 564531, p99: 771072, n: 12518 },
          osl: { p50: 461, p75: 1125.5, p90: 2483.5, p95: 4051.5, p99: 9071.5, n: 12518 },
          coveredPoints: 2,
          requestedPoints: 2,
          complete: true,
        },
      ),
      errorResponse(
        '400',
        'ids is missing, malformed, or exceeds 1000 unique IDs.',
        'ids 缺失、格式错误或超过 1000 个唯一 ID。',
        PUBLIC_API_ERRORS.idsRequired,
      ),
      errorResponse(
        '500',
        'The sketch query failed.',
        'sketch 查询失败。',
        PUBLIC_API_ERRORS.internal,
      ),
    ],
    responseShapeName: 'SequenceLengthPercentiles',
    curlUrl: `${API_BASE_URL}/api/v1/sequence-lengths?ids=447975,447974`,
  },
  {
    id: 'get-benchmark-siblings',
    group: 'diagnostics',
    method: 'GET',
    path: '/api/v1/benchmark-siblings',
    summary: text('Read sibling benchmark points', '读取同组基准点'),
    description: text(
      'Returns the benchmark SKU and every point in the same hardware, framework, model, precision, method, benchmark type, and workflow run. Siblings may have different workloads. is_current is true only for the requested result ID; false does not mean stale, invalid, or superseded.',
      '返回基准 SKU，以及同一硬件、框架、模型、精度、方法、基准类型和工作流运行中的全部点。同组结果的工作负载可能不同。is_current 仅在结果 ID 与请求的 ID 相同时为 true；false 不表示结果已过时、无效或已被替代。',
    ),
    audience: 'public',
    stability: 'beta',
    parameters: [
      parameter(
        'id',
        'query',
        true,
        'integer',
        'Positive safe-integer benchmark result ID.',
        '基准结果 ID，必须为正安全整数。',
        safePositiveIdSchema,
        447975,
      ),
    ],
    responses: [
      success(
        'SKU metadata and sibling navigation rows.',
        'SKU 元数据和同组导航行。',
        objectSchema({ sku: anyObjectSchema, siblings: arraySchema(anyObjectSchema) }),
        {
          sku: {
            hardware: 'gb200',
            framework: 'vllm',
            model: 'dsv41flash',
            precision: 'fp4',
            spec_method: 'mtp',
            benchmark_type: 'agentic_traces',
            github_run_id: 42626988505,
            date: '2026-11-11',
            dataset_slug: 'cc-traces-weka-062126',
            mixed_pool_hardware: false,
          },
          siblings: [
            {
              id: 447975,
              conc: 64,
              offload_mode: 'off',
              decode_tp: 4,
              decode_ep: 4,
              decode_pp: null,
              decode_dcp_size: 1,
              decode_pcp_size: 1,
              decode_dp_attention: true,
              decode_num_workers: 0,
              prefill_tp: 4,
              prefill_ep: 4,
              prefill_pp: null,
              prefill_dcp_size: 1,
              prefill_pcp_size: 1,
              prefill_dwdp_size: null,
              prefill_dp_attention: true,
              prefill_num_workers: 0,
              num_prefill_gpu: 4,
              num_decode_gpu: 4,
              disagg: false,
              is_multinode: false,
              tput_per_gpu: 121607,
              total_requests: 11789,
              is_current: true,
              has_trace: true,
            },
          ],
        },
      ),
      errorResponse(
        '400',
        'id is missing or invalid.',
        'id 缺失或无效。',
        PUBLIC_API_ERRORS.idRequired,
      ),
      errorResponse(
        '404',
        'No benchmark result has this ID.',
        '没有使用此 ID 的基准结果。',
        PUBLIC_API_ERRORS.notFound,
      ),
      errorResponse(
        '500',
        'The sibling query failed.',
        '同组查询失败。',
        PUBLIC_API_ERRORS.internal,
      ),
    ],
    responseShapeName: 'BenchmarkSiblings',
    curlUrl: `${API_BASE_URL}/api/v1/benchmark-siblings?id=447975`,
  },
  {
    id: 'get-derived-agentic-metrics',
    group: 'diagnostics',
    method: 'GET',
    path: '/api/v1/derived-agentic-metrics',
    summary: text('Read derived agentic metrics', '读取派生智能体指标'),
    description: text(
      'Returns normalized interactivity percentiles keyed by benchmark result ID. IDs are deduplicated and at most 200 are accepted.',
      '按基准结果 ID 返回归一化交互性百分位。ID 会去重，最多接受 200 个。',
    ),
    audience: 'public',
    stability: 'beta',
    parameters: [
      parameter(
        'ids',
        'query',
        true,
        'comma-separated integers',
        'One to 200 positive benchmark result IDs.',
        '1 到 200 个正整数基准结果 ID。',
        idListSchema,
        '447975,447974',
      ),
    ],
    responses: [
      success(
        'Result IDs mapped to p75 and p90 normalized interactivity.',
        '结果 ID 映射到 p75 和 p90 归一化交互性。',
        mapSchema(
          objectSchema({
            id: integerSchema,
            p75_e2e_norm_intvty: nullableNumberSchema,
            p90_e2e_norm_intvty: nullableNumberSchema,
          }),
        ),
        { '447975': { id: 447975, p75_e2e_norm_intvty: 126.45, p90_e2e_norm_intvty: 71.4332 } },
      ),
      errorResponse(
        '400',
        'ids is missing, malformed, or exceeds 200 unique IDs.',
        'ids 缺失、格式错误或超过 200 个唯一 ID。',
        PUBLIC_API_ERRORS.idsRequired,
      ),
      errorResponse(
        '500',
        'The derived metric query failed.',
        '派生指标查询失败。',
        PUBLIC_API_ERRORS.internal,
      ),
    ],
    responseShapeName: 'DerivedAgenticMetricMap',
    curlUrl: `${API_BASE_URL}/api/v1/derived-agentic-metrics?ids=447975,447974`,
  },
  {
    id: 'get-request-timeline',
    group: 'diagnostics',
    method: 'GET',
    path: '/api/v1/request-timeline',
    summary: text('Read a request timeline', '读取请求时间线'),
    description: text(
      'Returns a versioned benchmark window and per-request replay identity, source provenance, dispatch, acknowledgement, completion, token, phase, worker, and cancellation timing. Current stored timelines stream directly as gzip JSON with all request records preserved (decompressed for clients whose Accept-Encoding excludes gzip, and without an ETag). Once a timeline has been copied to the content-addressed CDN store, requests get a 307 redirect to those exact gzip bytes, whatever their Accept-Encoding. The copy is served as Content-Type application/gzip without Content-Encoding, so decompress it yourself (for example curl -L ... | gunzip), or send redirect=0 to always get JSON. Legacy timelines retain the same response shape.',
      '返回带版本号的基准测试时间窗口，以及每个请求的重放标识、来源追溯信息、调度/确认/完成/取消时间、token 指标、阶段和 worker 信息。当前版本的已存储时间线以 gzip JSON 直接流式传输，保留全部请求记录（若客户端的 Accept-Encoding 不含 gzip，则解压后返回，且不带 ETag）。时间线复制到按内容寻址的 CDN 存储后，无论 Accept-Encoding 为何，请求都会收到 307 重定向，指向完全相同的 gzip 字节。该副本的 Content-Type 为 application/gzip 且没有 Content-Encoding，需要自行解压（例如 curl -L ... | gunzip）；也可传入 redirect=0，始终直接获取 JSON。旧版时间线的响应结构不变。',
    ),
    audience: 'public',
    stability: 'beta',
    parameters: [
      parameter(
        'id',
        'query',
        true,
        'integer',
        'Positive safe-integer benchmark result ID.',
        '基准结果 ID，必须为正安全整数。',
        safePositiveIdSchema,
        447975,
      ),
      contentBlobRedirectParameter,
    ],
    responses: [
      success(
        'Timeline metadata and request records. Nanosecond event fields are offsets from startNs.',
        '时间线元数据和请求记录。纳秒事件字段是相对 startNs 的偏移。',
        objectSchema({
          version: integerSchema,
          startNs: integerSchema,
          endNs: integerSchema,
          durationS: numberSchema,
          requests: arraySchema(
            objectSchemaWithOptional(
              {
                cid: stringSchema,
                ri: integerSchema,
                ti: integerSchema,
                srcTrace: stringSchema,
                srcOuter: integerSchema,
                srcInner: integerSchema,
                srcKind: stringSchema,
                wid: stringSchema,
                ad: integerSchema,
                phase: stringSchema,
                credit: integerSchema,
                start: integerSchema,
                ack: nullableNumberSchema,
                end: integerSchema,
                ttftMs: nullableNumberSchema,
                tpotMs: nullableNumberSchema,
                isl: nullableNumberSchema,
                osl: nullableNumberSchema,
                cancelled: booleanSchema,
              },
              ['ri', 'srcTrace', 'srcOuter', 'srcInner', 'srcKind'],
            ),
          ),
        }),
        {
          version: 6,
          startNs: 1794238291958282500,
          endNs: 1794242058568579600,
          durationS: 3766.610297088,
          requests: [
            {
              cid: '3107040f1d498b9c8b61bd74f2da2a514e37',
              ri: 81,
              ti: 0,
              srcTrace: '3107040f1d498b9c8b61bd74f2da2a514e37',
              srcOuter: 0,
              srcKind: 'weka_main',
              wid: 'worker_4e9bceb2',
              ad: 0,
              phase: 'profiling',
              credit: 141335167744,
              start: 141338833408,
              ack: 141341923328,
              end: 144737477888,
              ttftMs: 2081.68,
              tpotMs: 3.05552,
              isl: 36575,
              osl: 432,
              cancelled: false,
            },
          ],
        },
      ),
      errorResponse(
        '400',
        'id is missing or invalid.',
        'id 缺失或无效。',
        PUBLIC_API_ERRORS.idRequired,
      ),
      errorResponse(
        '404',
        'No timeline exists for this result, or the attached trace does not match the result.',
        '该结果没有时间线，或关联的 trace 与结果不匹配。',
        PUBLIC_API_ERRORS.notFound,
      ),
      errorResponse(
        '500',
        'The timeline query failed.',
        '时间线查询失败。',
        PUBLIC_API_ERRORS.internal,
      ),
    ],
    responseShapeName: 'RequestTimeline',
    curlUrl: `${API_BASE_URL}/api/v1/request-timeline?id=447975&redirect=0`,
  },
  {
    id: 'get-server-log',
    group: 'diagnostics',
    method: 'GET',
    path: '/api/v1/server-log',
    summary: text('Read a benchmark server log', '读取基准服务器日志'),
    description: text(
      'MiniMax M4 preview points return 404 because deployment details are withheld. Returns one stored file for a benchmark result ID: a .log/.out file or a launch file such as recipe.lock.yaml. Use file with a name from server-log-files. Add offset or limit for a bounded chunk; add download=1 to stream the complete selected file as a text attachment. Without offset, limit, or download, files over 16 MiB return 413; download=1 returns 413 for files over 512 MiB, which must be read in offset/limit ranges. Stored logs never change, so successful responses are CDN-cached for a year.',
      'MiniMax M4 预览结果不公开部署配置，因此返回 404。返回某个基准测试结果 ID 对应的一份已存储文件：.log/.out 文件，或 recipe.lock.yaml 等启动文件。file 应使用 server-log-files 返回的文件名。可添加 offset 或 limit，按指定范围分块读取；添加 download=1 可将完整的所选文件作为文本附件流式下载。不带 offset、limit 或 download 时，超过 16 MiB 的文件返回 413；使用 download=1 时，超过 512 MiB 的文件返回 413，需改用 offset/limit 分段读取。已存储的日志不会变化，因此成功响应会在 CDN 缓存一年。',
    ),
    audience: 'public',
    stability: 'beta',
    parameters: [
      parameter(
        'id',
        'query',
        true,
        'integer',
        'Positive benchmark result ID.',
        '正整数基准结果 ID。',
        positiveIdSchema,
        447975,
      ),
      parameter(
        'file',
        'query',
        false,
        'string',
        'Artifact-relative filename. Omit it to read the primary/legacy file.',
        '产物内的相对文件名。省略时读取主文件或旧版日志文件。',
        { type: 'string', minLength: 1, maxLength: 1024 },
        'results/benchmark.log',
      ),
      parameter(
        'offset',
        'query',
        false,
        'integer',
        'Zero-based character offset. Supplying offset or limit enables chunked mode.',
        '从零开始的字符偏移量。提供 offset 或 limit 后启用分块模式。',
        { type: 'integer', minimum: 0, maximum: 2_000_000_000, default: 0 },
        0,
      ),
      parameter(
        'limit',
        'query',
        false,
        'integer',
        'Chunk size in characters, from 1 to 262144. Defaults to 65536.',
        '分块字符数，范围为 1 到 262144，默认值为 65536。',
        { type: 'integer', minimum: 1, maximum: 262_144, default: 65_536 },
        65_536,
      ),
      parameter(
        'download',
        'query',
        false,
        'integer',
        'Set to 1 to stream the complete selected file as a text attachment. Cannot be combined with offset or limit.',
        '设为 1 时，将完整的所选文件作为文本附件流式下载；不能与 offset 或 limit 同时使用。',
        { type: 'integer', enum: [1] },
        1,
      ),
    ],
    responses: [
      success(
        'Benchmark result ID and server log text, plus range metadata in chunked mode.',
        '基准结果 ID 和服务器日志文本；分块模式还会返回范围元数据。',
        {
          oneOf: [
            objectSchema({ id: integerSchema, serverLog: stringSchema }),
            objectSchema({
              id: integerSchema,
              fileName: stringSchema,
              serverLog: stringSchema,
              offset: integerSchema,
              nextOffset: nullableNumberSchema,
            }),
          ],
        },
        {
          id: 447975,
          fileName: 'results/benchmark.log',
          serverLog: '15:31:27.501 INFO     Starting AIPerf System (_single_run.py:64)\n...',
          offset: 0,
          nextOffset: 65536,
        },
      ),
      errorResponse(
        '400',
        'id is missing or invalid.',
        'id 缺失或无效。',
        PUBLIC_API_ERRORS.idRequired,
      ),
      errorResponse(
        '404',
        'No server log exists for this result.',
        '该结果没有服务器日志。',
        'Not found',
      ),
      errorResponse(
        '413',
        'The file exceeds the size limit for a complete read (16 MiB, JSON body with bytes and maxBytes) or a download (512 MiB, plain-text body).',
        '文件超过完整读取（16 MiB，JSON 响应体包含 bytes 和 maxBytes）或下载（512 MiB，纯文本响应体）的大小上限。',
        'Log file is 951652286 bytes, above the 16777216-byte limit for this mode. Read it with offset and limit, or stream it with download=1.',
      ),
      errorResponse(
        '500',
        'The server log query failed.',
        '服务器日志查询失败。',
        'Internal server error',
      ),
    ],
    responseShapeName: 'ServerLog',
    curlUrl: `${API_BASE_URL}/api/v1/server-log?id=447975&file=results%2Fbenchmark.log&offset=0&limit=65536`,
  },
  {
    id: 'search-server-logs',
    group: 'diagnostics',
    method: 'GET',
    path: '/api/v1/server-log-search',
    summary: text('Search complete benchmark logs', '搜索完整基准测试日志'),
    description: text(
      'MiniMax M4 preview points always return no matches because deployment details are withheld. Runs a literal, case-insensitive search across every stored .log/.out file for one benchmark result. Launch files such as recipe.lock.yaml are not searched. The bounded response contains contextual snippets without transferring complete log files. One request scans at most 64 million characters across all files; incomplete is true when that budget stopped the scan before the end. A search that exceeds its time budget returns 504.',
      'MiniMax M4 预览结果不公开部署配置，搜索结果始终为空。在某个基准测试结果对应的所有已存储 .log/.out 文件中，按字面值执行不区分大小写的搜索，不搜索 recipe.lock.yaml 等启动文件。响应仅返回数量受限的上下文片段，无需传输完整日志文件。单次请求在所有文件中最多扫描 6,400 万个字符；若扫描因该上限而未到达末尾，incomplete 为 true。搜索超时则返回 504。',
    ),
    audience: 'public',
    stability: 'beta',
    parameters: [
      parameter(
        'id',
        'query',
        true,
        'integer',
        'Positive benchmark result ID.',
        '正整数基准结果 ID。',
        positiveIdSchema,
        447975,
      ),
      parameter(
        'q',
        'query',
        true,
        'string',
        'Literal search text, from 1 to 256 characters.',
        '按字面值匹配的搜索文本，长度为 1 到 256 个字符。',
        { type: 'string', minLength: 1, maxLength: 256 },
        'Starting AIPerf',
      ),
      parameter(
        'limit',
        'query',
        false,
        'integer',
        'Maximum matches to return, from 1 to 100. Defaults to 50.',
        '最多返回的匹配数，范围为 1 到 100，默认值为 50。',
        { type: 'integer', minimum: 1, maximum: 100, default: 50 },
        50,
      ),
    ],
    responses: [
      success(
        'Bounded matches with filenames, character offsets, and contextual text.',
        '数量有上限的匹配结果，包含文件名、字符偏移量和上下文文本。',
        objectSchema({
          id: integerSchema,
          query: stringSchema,
          matches: arraySchema(
            objectSchema({
              fileName: stringSchema,
              offset: integerSchema,
              before: stringSchema,
              match: stringSchema,
              after: stringSchema,
            }),
          ),
          truncated: booleanSchema,
          incomplete: booleanSchema,
        }),
        {
          id: 447975,
          query: 'Starting AIPerf',
          matches: [
            {
              fileName: 'results/benchmark.log',
              offset: 22,
              before: '15:31:27.501 INFO     ',
              match: 'Starting AIPerf',
              after: ' System (_single_run.py:64)\n...',
            },
          ],
          truncated: false,
          incomplete: false,
        },
      ),
      errorResponse('400', 'The search parameters are invalid.', '搜索参数无效。', 'Invalid query'),
      errorResponse(
        '504',
        'The search exceeded its time budget.',
        '搜索超时。',
        'Search timed out. Try a more specific term.',
      ),
      errorResponse(
        '500',
        'The complete-log search failed.',
        '完整日志搜索失败。',
        'Internal server error',
      ),
    ],
    responseShapeName: 'ServerLogSearchResult',
    curlUrl: `${API_BASE_URL}/api/v1/server-log-search?id=447975&q=Starting%20AIPerf&limit=50`,
  },
  {
    id: 'get-server-log-files',
    group: 'diagnostics',
    method: 'GET',
    path: '/api/v1/server-log-files',
    summary: text('List stored benchmark log files', '列出已存储的基准测试日志文件'),
    description: text(
      'MiniMax M4 preview points return 404 because deployment details are withheld. Lists every file retained from the matching server-log artifact: each .log and .out file, plus the launch files srtctl and the engines write (recipe.lock.yaml, srtctl config.yaml, fingerprint_<role>_w<N>.json, trtllm_config_*.yaml, SGLang *_config.json and benchmark_command.txt). Paths are returned relative to the artifact root, with the primary log file first. Bundles ingested before launch files were kept list only logs until they are backfilled.',
      'MiniMax M4 预览结果不公开部署配置，因此返回 404。列出匹配服务器日志产物中保留的所有文件：每个 .log 和 .out 文件，以及 srtctl 和推理引擎写出的启动文件（recipe.lock.yaml、srtctl 的 config.yaml、fingerprint_<role>_w<N>.json、trtllm_config_*.yaml、SGLang 的 *_config.json 和 benchmark_command.txt）。路径相对于产物根目录返回，主日志文件排在首位。早于此改动导入的文件集合在完成回填前只包含日志文件。',
    ),
    audience: 'public',
    stability: 'beta',
    parameters: [
      parameter(
        'id',
        'query',
        true,
        'integer',
        'Positive safe-integer benchmark result ID.',
        '基准结果 ID，必须为正安全整数。',
        safePositiveIdSchema,
        447975,
      ),
    ],
    responses: [
      success(
        'Artifact-relative log and launch filenames.',
        '相对于产物根目录的日志和启动文件名。',
        arraySchema(stringSchema),
        [
          'results/benchmark.log',
          'srt-setup.log',
          'srt-single-node-logs/config.yaml',
          'srt-single-node-logs/logs/benchmark.out',
        ],
      ),
      errorResponse(
        '400',
        'id is missing or invalid.',
        'id 缺失或无效。',
        PUBLIC_API_ERRORS.idRequired,
      ),
      errorResponse(
        '404',
        'No log bundle exists for this result.',
        '该结果没有日志文件集合。',
        PUBLIC_API_ERRORS.notFound,
      ),
      errorResponse(
        '500',
        'The log filename query failed.',
        '日志文件名查询失败。',
        PUBLIC_API_ERRORS.internal,
      ),
    ],
    responseShapeName: 'ServerLogFileNames',
    curlUrl: `${API_BASE_URL}/api/v1/server-log-files?id=447975`,
  },
  {
    id: 'get-reproduce',
    group: 'diagnostics',
    method: 'GET',
    path: '/api/v1/reproduce',
    summary: text('Read how a benchmark result was produced', '读取基准测试结果的复现信息'),
    description: text(
      'MiniMax M4 preview points return 404 because deployment details are withheld. Returns the stored configuration of one benchmark result, its producing workflow run, and the launch facts its stored logs record. config is identical to the stored config the dashboard Reproduce drawer shows. logs.launch lists the services, workers, frontends and benchmark command with each exact environment and command line that srtctl wrote to its sweep log (first 2 MiB); it is null for runs launched without srtctl. logs.engine has the arguments vLLM or SGLang printed at startup and the NCCL, CUDA (NCCL build) and TensorRT-LLM versions found in the first 1 MiB of one engine log. logs.config_files holds the srtctl recipe (config.yaml, recipe.lock.yaml) and engine config files saved with the logs, deduplicated by content; logs.fingerprints summarizes each worker fingerprint (GPU, driver, CUDA toolkit, NCCL, Python, OS, framework build); logs.benchmark_command is the benchmark client command. Bundles stored before these files were kept have empty lists. logs is null when no log bundle is stored. Nothing is inferred from the configuration. command and environment are what the Reproduce drawer derives from these facts: the recorded launch script or engine arguments (or why there is none), and each recorded version or setting, null where the artifacts do not record it. Both are null for results the dashboard offers no Reproduce drawer for, such as accelerators other than NVIDIA and AMD GPUs.',
      'MiniMax M4 预览结果不公开部署配置，因此返回 404。返回某个基准测试结果的已存储配置、产生该结果的工作流运行，以及其已存储日志中记录的启动信息。config 与仪表盘复现抽屉中显示的已存储配置完全一致。logs.launch 列出 srtctl 写入 sweep 日志（前 2 MiB）的各个服务、worker、前端和基准测试命令，以及每一项的完整环境变量和命令行；未使用 srtctl 启动的运行该字段为 null。logs.engine 包含 vLLM 或 SGLang 启动时输出的参数，以及在某个引擎日志前 1 MiB 中找到的 NCCL、CUDA（NCCL 构建版本）和 TensorRT-LLM 版本。logs.config_files 包含随日志保存的 srtctl 配置方案（config.yaml、recipe.lock.yaml）和引擎配置文件，内容相同的文件只保留一份；logs.fingerprints 汇总每个 worker 的环境指纹（GPU、驱动、CUDA 工具包、NCCL、Python、操作系统和框架构建版本）；logs.benchmark_command 为基准测试客户端命令。在开始保存这些文件之前存储的文件集合，对应列表为空。没有已存储日志时 logs 为 null。所有信息均不从配置推断。command 和 environment 是复现抽屉根据上述信息生成的内容：记录的启动脚本或引擎参数（没有时给出原因），以及各项已记录的版本和设置，未记录的项为 null。仪表盘不提供复现抽屉的结果（例如 NVIDIA 和 AMD GPU 以外的加速器），这两个字段均为 null。',
    ),
    audience: 'public',
    stability: 'beta',
    parameters: [
      parameter(
        'id',
        'query',
        true,
        'integer',
        'Positive safe-integer benchmark result ID.',
        '基准结果 ID，必须为正安全整数。',
        safePositiveIdSchema,
        447975,
      ),
      parameter(
        'prompt',
        'query',
        false,
        'boolean',
        'Add prompt, the deployment instructions for a coding agent that the drawer copies.',
        '返回 prompt，即复现抽屉中可复制给编程智能体的部署说明。',
        { type: 'boolean', default: false },
        true,
      ),
    ],
    responses: [
      success(
        'Stored config, producing run, and recorded launch facts.',
        '已存储的配置、产生结果的运行，以及记录的启动信息。',
        objectSchemaWithOptional(
          {
            id: integerSchema,
            config: anyObjectSchema,
            run: objectSchema({
              github_run_id: integerSchema,
              run_attempt: integerSchema,
              head_sha: nullableStringSchema,
              run_url: nullableStringSchema,
              created_at: nullableStringSchema,
            }),
            logs: {
              oneOf: [
                objectSchema({
                  files: arraySchema(stringSchema),
                  launch_file: nullableStringSchema,
                  engine_file: nullableStringSchema,
                  launch: { oneOf: [anyObjectSchema, { type: 'null' }] },
                  engine: { oneOf: [anyObjectSchema, { type: 'null' }] },
                  config_files: arraySchema(
                    objectSchema({ file: stringSchema, text: stringSchema }),
                  ),
                  fingerprints: arraySchema(anyObjectSchema),
                  benchmark_command: nullableStringSchema,
                }),
                { type: 'null' },
              ],
            },
            command: {
              oneOf: [
                objectSchema({
                  kind: { type: 'string', enum: ['recorded'] },
                  file: stringSchema,
                  script: stringSchema,
                }),
                objectSchema({
                  kind: { type: 'string', enum: ['engine-args'] },
                  file: stringSchema,
                  engine: { type: 'string', enum: ['vLLM', 'SGLang'] },
                  text: stringSchema,
                }),
                objectSchema({
                  kind: { type: 'string', enum: ['unavailable'] },
                  reason: { type: 'string', enum: ['no-logs', 'not-recorded'] },
                }),
                { type: 'null' },
              ],
            },
            environment: {
              oneOf: [
                arraySchema(
                  objectSchemaWithOptional(
                    { key: stringSchema, value: nullableStringSchema, href: stringSchema },
                    ['href'],
                  ),
                ),
                { type: 'null' },
              ],
            },
            prompt: nullableStringSchema,
          },
          ['prompt'],
        ),
        {
          id: 447975,
          config: {
            model: 'DeepSeek-V4.1-Flash',
            hardware: 'gb200',
            framework: 'vllm',
            precision: 'fp4',
            spec_decoding: 'mtp',
            spec_algorithm: 'dspark',
            spec_draft_model: 'native',
            benchmark_type: 'agentic_traces',
            isl: null,
            osl: null,
            conc: 64,
            disagg: false,
            is_multinode: false,
            physical_chips: 4,
            topology: { tp: 4, ep: 4, dp_attention: true, dcp_size: 1, pcp_size: 1 },
            offload_mode: 'off',
            kv_offloading: 'none',
            router_name: 'vllm-router',
            router_version: '0.1.14',
            image:
              'vllm/vllm-openai:cu134-nightly-cf5cea2da37d3dfed27d2e0aa3041c3e553c2d57@sha256:78d6583c2d9c63d69e4250733eb0aacaa30d9afd4f867b65f1b7f1f51e20da4a',
            recipe_fingerprint: '8b7b90a18a1fcbbc5089c61b154762795be20f836e31c0ef38b4000d7808e779',
            date: '2026-11-11',
            run_url:
              'https://github.com/SemiAnalysisAI/InferenceX/actions/runs/42626988505/attempts/1',
          },
          run: {
            github_run_id: 42626988505,
            run_attempt: 1,
            head_sha: '64c53a235e02f2686eb7cde3b20e754613cf07a6',
            run_url:
              'https://github.com/SemiAnalysisAI/InferenceX/actions/runs/42626988505/attempts/1',
            created_at: '2026-11-11 04:20:48+00',
          },
          logs: {
            files: [
              'results/benchmark.log',
              'srt-single-node-logs/logs/sweep_32572.log',
              'srt-single-node-logs/logs/watchtower-navy-cn07_agg_w0.out',
            ],
            launch_file: 'srt-single-node-logs/logs/sweep_32572.log',
            engine_file: 'srt-single-node-logs/logs/watchtower-navy-cn07_agg_w0.out',
            launch: {
              container: 'vllm_vllm-openai_cu134-nightly-cf5cea2d_sha256_78d6583c.sqsh',
              srtctl_version: '2.66.2.post0+gacfb4dcc3.d20261109',
              recipe: 'dsv41flash-fp4-gb200-vllm-agentic_dep4_0',
              resources: {
                nodes: '1 (host)',
                cpu: 'ARM CPU implementer 0x41 part 0xd4f (144 logical, aarch64)',
                gpus: '4 backend / 4 configured (4/node, gb200)',
              },
              steps: [
                {
                  kind: 'worker',
                  role: 'agg',
                  index: 0,
                  hosts: ['host'],
                  env: 'NCCL_CUMEM_ENABLE=1 VLLM_USE_V2_MODEL_RUNNER=1',
                  command: 'vllm serve deepseek-ai/DeepSeek-V4.1-Flash --data-parallel-size 4',
                },
              ],
            },
            engine: {
              engine_args: {
                source: 'vllm-non-default-args',
                args: { model_tag: 'deepseek-ai/DeepSeek-V4.1-Flash', data_parallel_size: 4 },
              },
              versions: { nccl: '2.32.3', cuda: '13.4', tensorrt_llm: null },
            },
            config_files: [
              {
                file: 'srt-single-node-logs/config.yaml',
                text: 'schema: 2\nname: dsv41flash-fp4-gb200-vllm-agentic_dep4_0\n',
              },
            ],
            fingerprints: [
              {
                file: 'srt-single-node-logs/logs/fingerprint_agg_w0.json',
                hostname: 'watchtower-navy-cn07',
                os: 'Ubuntu 24.04.5 LTS',
                arch: 'aarch64',
                cpu: 'ARM CPU implementer 0x41 part 0xd4f (architecture 8, variant 0x0, revision 0)',
                gpu: 'NVIDIA GB200',
                gpu_count: 4,
                driver: '580.126.20',
                cuda: '13.4.92',
                nccl: '2.30.7',
                python: '3.12.3',
                frameworks: { vllm: '0.33.0rc1.dev1030+gcf5cea2da.d20261108.cu134' },
              },
            ],
            benchmark_command:
              'agentx profile --url http://10.30.1.109:8000 --model deepseek-ai/DeepSeek-V4.1-Flash --concurrency 64',
          },
          command: {
            kind: 'recorded',
            file: 'srt-single-node-logs/logs/sweep_32572.log',
            script: 'vllm serve deepseek-ai/DeepSeek-V4.1-Flash --data-parallel-size 4',
          },
          environment: [
            { key: 'gpu_sku', value: 'gb200' },
            { key: 'driver_version', value: '580.126.20' },
          ],
        },
      ),
      errorResponse(
        '400',
        'id is missing or invalid, or prompt is not a boolean.',
        'id 缺失或无效，或 prompt 不是布尔值。',
        PUBLIC_API_ERRORS.idRequired,
      ),
      errorResponse(
        '404',
        'No benchmark result has this ID.',
        '不存在该 ID 的基准结果。',
        PUBLIC_API_ERRORS.notFound,
      ),
      errorResponse(
        '500',
        'The reproduce query failed.',
        '复现信息查询失败。',
        PUBLIC_API_ERRORS.internal,
      ),
    ],
    responseShapeName: 'ReproduceRecord',
    curlUrl: `${API_BASE_URL}/api/v1/reproduce?id=447975`,
  },
  {
    id: 'get-log-availability',
    group: 'diagnostics',
    method: 'GET',
    path: '/api/v1/log-availability',
    summary: text('Check server-log availability', '检查服务器日志可用性'),
    description: text(
      'Returns only benchmark result IDs that have a stored server log. IDs are deduplicated and at most 500 are accepted.',
      '仅返回具有已存储服务器日志的基准结果 ID。ID 会去重，最多接受 500 个。',
    ),
    audience: 'public',
    stability: 'beta',
    parameters: [
      parameter(
        'ids',
        'query',
        true,
        'comma-separated integers',
        'One to 500 positive benchmark result IDs.',
        '1 到 500 个正整数基准结果 ID。',
        idListSchema,
        '447975,447974',
      ),
    ],
    responses: [
      success(
        'Available result IDs mapped to true. Missing keys have no server log.',
        '可用结果 ID 映射为 true。缺失的键表示没有服务器日志。',
        mapSchema(booleanSchema),
        { '447974': true, '447975': true },
      ),
      errorResponse(
        '400',
        'ids is missing, malformed, or exceeds 500 unique IDs.',
        'ids 缺失、格式错误或超过 500 个唯一 ID。',
        'Expected ids as comma-separated positive integers',
      ),
      errorResponse(
        '500',
        'The server-log availability query failed.',
        '服务器日志可用性查询失败。',
        'Internal server error',
      ),
    ],
    responseShapeName: 'LogAvailabilityMap',
    curlUrl: `${API_BASE_URL}/api/v1/log-availability?ids=447975,447974`,
  },
  {
    id: 'get-trace-availability',
    group: 'diagnostics',
    method: 'GET',
    path: '/api/v1/trace-availability',
    summary: text('Check trace availability', '检查跟踪可用性'),
    description: text(
      'Returns only benchmark result IDs that have a stored trace. IDs are deduplicated and at most 500 are accepted.',
      '仅返回具有已存储跟踪的基准结果 ID。ID 会去重，最多接受 500 个。',
    ),
    audience: 'public',
    stability: 'beta',
    parameters: [
      parameter(
        'ids',
        'query',
        true,
        'comma-separated integers',
        'One to 500 positive benchmark result IDs.',
        '1 到 500 个正整数基准结果 ID。',
        idListSchema,
        '447975,447974',
      ),
    ],
    responses: [
      success(
        'Available result IDs mapped to true. Missing keys have no trace.',
        '可用结果 ID 映射为 true。缺失的键表示没有跟踪。',
        mapSchema(booleanSchema),
        { '447974': true, '447975': true },
      ),
      errorResponse(
        '400',
        'ids is missing, malformed, or exceeds 500 unique IDs.',
        'ids 缺失、格式错误或超过 500 个唯一 ID。',
        PUBLIC_API_ERRORS.idsRequired,
      ),
      errorResponse(
        '500',
        'The trace availability query failed.',
        '跟踪可用性查询失败。',
        PUBLIC_API_ERRORS.internal,
      ),
    ],
    responseShapeName: 'TraceAvailabilityMap',
    curlUrl: `${API_BASE_URL}/api/v1/trace-availability?ids=447975,447974`,
  },
  {
    id: 'get-gpu-metrics-point-stats',
    group: 'diagnostics',
    method: 'GET',
    path: '/api/v1/gpu-metrics-point/stats',
    summary: text('Read power load-swing statistics', '读取功耗负载波动统计'),
    description: text(
      'Load-swing statistics of one benchmark point’s power trace, from stored per-GPU one-second means: peak, min, pre-window P5, window mean, P5/P95, largest 1 s and 5 s change, ramp rates, volatility and skipped telemetry gaps. One entry per power series. scale=nvl72 gives kW per rack as an upper bound; format=csv returns the per-second trace. series=1 (JSON only) adds a trace object to each entry: the per-GPU one-second buckets the Power Timeline draws (t, gpus, devices with worker role, power rows in W per GPU, meanWatts) plus the serving window in unix ms. To open the raw telemetry, pass series[].artifact and the benchmark point’s runId (from /api/v1/views/inference) to /api/v1/views/gpu-metrics. If that artifact holds several files, the view names them <artifact>/<file> and an unmatched name returns 400 with the available names. MiniMax M4 preview points return 404 because their deployment details are withheld. Responses are no-store.',
      '某基准测试点的功耗负载波动统计，基于每 GPU 一秒均值：峰值、最小值、窗口前 P5、窗口均值、P5/P95、最大 1 秒与 5 秒变化、升降速率、波动率及遥测间断数。每个功耗序列一条。scale=nvl72 为每机架 kW 上限；format=csv 返回逐秒曲线。series=1（仅 JSON）为每条记录增加 trace 对象：功耗时间线绘制所用的每 GPU 一秒数据桶（t、gpus、带工作角色的 devices、以每 GPU 瓦数计的 power 行、meanWatts），以及以 unix 毫秒表示的服务窗口。如需查看原始遥测，将 series[].artifact 与该数据点的 runId（来自 /api/v1/views/inference）传给 /api/v1/views/gpu-metrics。若一个产物包含多个文件，该视图中的名称为 <artifact>/<file>；名称不匹配时返回 400，并列出可用名称。MiniMax M4 预览结果不公开部署配置，因此返回 404。响应为 no-store。',
    ),
    audience: 'public',
    stability: 'beta',
    parameters: [
      parameter(
        'id',
        'query',
        true,
        'integer',
        'Positive safe-integer benchmark result ID.',
        '正安全整数基准结果 ID。',
        safePositiveIdSchema,
        445805,
      ),
      parameter(
        'format',
        'query',
        false,
        'enum',
        'json returns the statistics; csv returns the per-second trace (artifact, source, t_s, since_serving_s, in_validated_window, w_per_gpu or kw_per_nvl72_rack).',
        'json 返回统计；csv 返回逐秒曲线（artifact、source、t_s、since_serving_s、in_validated_window、w_per_gpu 或 kw_per_nvl72_rack）。',
        { type: 'string', enum: ['json', 'csv'], default: 'json' },
        'json',
      ),
      parameter(
        'scale',
        'query',
        false,
        'enum',
        'gpu: W per GPU (the per-GPU mean of each bucket). nvl72: × 72 in kW per NVL72 rack, an upper bound that assumes all GPUs swing together; volatility is unchanged.',
        'gpu：每 GPU 瓦数（每桶的每 GPU 均值）。nvl72：× 72 换算为每 NVL72 机架 kW，假设全部 GPU 同步波动的上限；波动率不变。',
        { type: 'string', enum: ['gpu', 'nvl72'], default: 'gpu' },
        'gpu',
      ),
      parameter(
        'role',
        'query',
        false,
        'enum',
        'GPU role (PowerX i_role). all: every GPU of the trace. prefill / decode: only that worker pool’s GPU rows (devices[].role), same buckets, window and function. split: one entry per pool. Traces without role pools (aggregated serving: every GPU does both) are skipped; 404 when none has the pool. CSV adds a role column for roles other than all.',
        'GPU 角色（PowerX i_role）。all：曲线中的全部 GPU。prefill / decode：仅该工作池的 GPU 行（devices[].role），使用同样的数据桶、窗口与函数。split：每个池各一条。没有分池的曲线（聚合部署：每块 GPU 同时承担两者）会被跳过；均无该池时返回 404。非 all 角色的 CSV 增加 role 列。',
        { type: 'string', enum: ['all', 'prefill', 'decode', 'split'], default: 'all' },
        'decode',
      ),
      parameter(
        'series',
        'query',
        false,
        'enum',
        '1 adds series[].trace: the entry’s per-GPU one-second buckets (t in seconds from startUnixMs, gpus, devices[].role, power rows in W per GPU whatever scale is, meanWatts as the per-GPU mean the statistics read) and servingWindow in unix ms from the power audit. Under role=prefill|decode|split each trace holds only that pool’s GPU rows. JSON only: series=1 with format=csv returns 400.',
        '1 增加 series[].trace：该记录的每 GPU 一秒数据桶（t 为距 startUnixMs 的秒数、gpus、devices[].role、power 行，无论 scale 为何均为每 GPU 瓦数、meanWatts 即统计所读的每 GPU 均值），以及来自功耗审计、以 unix 毫秒表示的 servingWindow。role=prefill|decode|split 时每条 trace 只含该池的 GPU 行。仅限 JSON：series=1 与 format=csv 同时使用返回 400。',
        { type: 'string', enum: ['0', '1'], default: '0' },
        '1',
      ),
    ],
    responses: [
      success(
        'Statistics per linked power series, with definitions and caveats.',
        '各关联功耗序列的统计，附定义与注意事项。',
        objectSchema({
          benchmarkResultId: safePositiveIdSchema,
          apiVersion: { type: 'string', enum: ['v1'] },
          scale: { type: 'string', enum: ['gpu', 'nvl72'] },
          role: { type: 'string', enum: ['all', 'prefill', 'decode', 'split'] },
          unit: { type: 'string', enum: ['W per GPU', 'kW per NVL72 rack'] },
          gpusPerRack: integerSchema,
          definitions: mapSchema(stringSchema),
          caveats: arraySchema(stringSchema),
          series: arraySchema(
            objectSchemaWithOptional(
              {
                artifact: stringSchema,
                role: { type: 'string', enum: ['all', 'prefill', 'decode'] },
                source: nullableStringSchema,
                gpuCount: integerSchema,
                window: {
                  oneOf: [
                    objectSchema({ startSeconds: numberSchema, endSeconds: numberSchema }),
                    { type: 'null' },
                  ],
                },
                trace: loadSwingTraceSchema,
                stats: objectSchema({
                  unit: stringSchema,
                  sampleIntervalSeconds: numberSchema,
                  sampleCount: integerSchema,
                  windowSampleCount: integerSchema,
                  preServingSampleCount: integerSchema,
                  gapCount: integerSchema,
                  peak: numberSchema,
                  min: numberSchema,
                  preWindowP5: nullableNumberSchema,
                  mean: nullableNumberSchema,
                  p5: nullableNumberSchema,
                  p95: nullableNumberSchema,
                  maxDelta1s: numberSchema,
                  maxDelta5s: numberSchema,
                  rampUpPerSecond: numberSchema,
                  rampDownPerSecond: numberSchema,
                  volatility: nullableNumberSchema,
                }),
              },
              ['trace'],
            ),
          ),
        }),
        {
          benchmarkResultId: 445805,
          apiVersion: 'v1',
          scale: 'gpu',
          role: 'all',
          unit: 'W per GPU',
          gpusPerRack: 72,
          definitions: {
            peak_min_delta_ramp: 'whole run, per-GPU mean of each one-second bucket',
            mean_p5_p95_volatility: 'validated serving window only',
            pre_window_p5:
              '5th percentile of the samples before the serving window starts; those seconds can carry requests, so it is not an idle measurement',
            ramp: 'largest change over a 5-second span divided by that span',
            gaps: 'buckets more than 1.5× the sample interval apart are counted and never bridged',
          },
          caveats: [
            'One-second DCGM samples; sub-second swings are not captured.',
            'Single node or NVL72 rack, inference only.',
            'The NVL72 scale multiplies the per-GPU trace by 72 and assumes every GPU swings together, so it is an upper bound on rack-level swings.',
          ],
          series: [
            {
              artifact:
                'power_audit_dsv4_tp8_conc64_kvdram-vllm-simple_spec-draft_model_fp4_vllm_tp8-pp1-dcp1-pcp1-ep8-dpatrue_disagg-f-157e2edfb5381ab6c590',
              role: 'all',
              source:
                'power_validation_dsv4_tp8_conc64_kvdram-vllm-simple_spec-draft_model_fp4_vllm_tp8-pp1-dcp1-pcp1-ep8-dpatrue_disagg-f-157e2edfb5381ab6c590.json',
              gpuCount: 8,
              window: { startSeconds: 59.4, endSeconds: 3699.4 },
              stats: {
                unit: 'W per GPU',
                sampleIntervalSeconds: 1,
                sampleCount: 3760,
                windowSampleCount: 3640,
                preServingSampleCount: 60,
                gapCount: 0,
                peak: 773.9,
                min: 291.5,
                preWindowP5: 384.9,
                mean: 658,
                p5: 448.8,
                p95: 738.6,
                maxDelta1s: 273.8,
                maxDelta5s: 319.2,
                rampUpPerSecond: 63.4,
                rampDownPerSecond: 62.5,
                volatility: 0.126,
              },
            },
          ],
        },
        [
          {
            mediaType: 'text/csv',
            schema: stringSchema,
            example:
              'artifact,source,t_s,since_serving_s,in_validated_window,w_per_gpu\r\npower_audit_dsv4_tp8_conc64_kvdram-vllm-simple_spec-draft_model_fp4_vllm_tp8-pp1-dcp1-pcp1-ep8-dpatrue_disagg-f-157e2edfb5381ab6c590,power_validation_dsv4_tp8_conc64_kvdram-vllm-simple_spec-draft_model_fp4_vllm_tp8-pp1-dcp1-pcp1-ep8-dpatrue_disagg-f-157e2edfb5381ab6c590.json,0.3,-59.1,0,513.3',
          },
        ],
      ),
      errorResponse(
        '400',
        'id is missing or not a positive safe integer, or format / scale / role / series is not an allowed value (series=1 needs format=json).',
        'id 缺失或不是正安全整数，或 format / scale / role / series 不是允许的值（series=1 需要 format=json）。',
        PUBLIC_API_ERRORS.idRequired,
      ),
      errorResponse(
        '404',
        'The point has no linked telemetry or no usable power series, or (role other than all) no trace has the requested worker pool.',
        '该数据点没有关联遥测或没有可用的功耗序列，或（非 all 角色）没有曲线包含所请求的工作池。',
        PUBLIC_API_ERRORS.notFound,
      ),
      errorResponse(
        '500',
        'The telemetry lookup failed.',
        '遥测查询失败。',
        PUBLIC_API_ERRORS.internal,
      ),
    ],
    responseShapeName: 'GpuMetricsPointLoadSwingStats',
    curlUrl: `${API_BASE_URL}/api/v1/gpu-metrics-point/stats?id=445805`,
  },
  {
    id: 'get-trace-histograms',
    group: 'diagnostics',
    method: 'GET',
    path: '/api/v1/trace-histograms',
    summary: text('Read trace histograms', '读取跟踪直方图'),
    description: text(
      'Returns input and output token count arrays for each benchmark result ID. IDs are deduplicated and at most 200 are accepted. Once a response has been copied to the content-addressed CDN store, requests get a 307 redirect to the gzip of the same JSON, whatever their Accept-Encoding. The copy is served as Content-Type application/gzip without Content-Encoding, so decompress it yourself, or send redirect=0 to always get JSON.',
      '按基准结果 ID 返回输入和输出 token 计数数组。ID 会去重，最多接受 200 个。响应复制到按内容寻址的 CDN 存储后，无论 Accept-Encoding 为何，请求都会收到 307 重定向，指向相同 JSON 的 gzip。该副本的 Content-Type 为 application/gzip 且没有 Content-Encoding，需要自行解压；也可传入 redirect=0，始终直接获取 JSON。',
    ),
    audience: 'public',
    stability: 'beta',
    parameters: [
      parameter(
        'ids',
        'query',
        true,
        'comma-separated integers',
        'One to 200 positive benchmark result IDs.',
        '1 到 200 个正整数基准结果 ID。',
        idListSchema,
        '447975,447974',
      ),
      contentBlobRedirectParameter,
    ],
    responses: [
      success(
        'Result IDs mapped to raw ISL and OSL samples.',
        '结果 ID 映射到原始 ISL 和 OSL 样本。',
        mapSchema(
          objectSchema({
            id: integerSchema,
            isl: arraySchema(numberSchema),
            osl: arraySchema(numberSchema),
          }),
        ),
        { '447975': { id: 447975, isl: [61291, 49124, 58322], osl: [1, 1, 1] } },
      ),
      errorResponse(
        '400',
        'ids is missing, malformed, or exceeds 200 unique IDs.',
        'ids 缺失、格式错误或超过 200 个唯一 ID。',
        PUBLIC_API_ERRORS.idsRequired,
      ),
      errorResponse(
        '500',
        'The histogram query failed.',
        '直方图查询失败。',
        PUBLIC_API_ERRORS.internal,
      ),
    ],
    responseShapeName: 'TraceHistogramMap',
    curlUrl: `${API_BASE_URL}/api/v1/trace-histograms?ids=447975,447974&redirect=0`,
  },
  {
    id: 'get-trace-server-metrics',
    group: 'diagnostics',
    method: 'GET',
    path: '/api/v1/trace-server-metrics',
    summary: text('Read trace server metrics', '读取跟踪服务器指标'),
    description: text(
      'For MiniMax M4 preview points, meta keeps only the identity of the point and its completed response usage. Topology, worker, offload and router fields and cache rates are absent, scope and kvCachePoolTokens are null, and every series and metricSources is empty. If meta.server_trace_identity_mismatch or meta.server_profile_invalid is 1, the response contains point metadata but no trace data: all series and sources are empty and zero time bounds indicate an unavailable window. A linked replay with valid completed response usage but no server metrics file also returns metadata with zero bounds and empty series, retaining the three response usage fields. If meta.server_partial_capture is 1, stored aggregate throughput intervals failed coverage checks and gauges reflect only reporting endpoints. A gauge-only capture does not set this flag. When meta.server_counter_status is not verified, the default throughput and cache series are empty. Physical worker and role throughput, queue depth and KV occupancy remain independent. When meta.server_cache_available is false, cache rates are null and cache series are empty for all sources. A verified profiling total does not guarantee valid intervals. When invalid default prefix hit rates are omitted, meta.server_prefix_samples_omitted and meta.server_prefix_samples_total cover the full trace. If none remain, meta.server_prefix_samples_reason is no_valid_samples. The optional server_response_prompt_tokens, server_response_generation_tokens and server_response_requests report usage from successful profiling responses. They can appear together despite a token-count mismatch, but never for a mismatched trace, an invalid profile or as substitute service counters. ATOM divides cache hits by admitted prompt tokens. Do not add prefill bootstrap tokens when decode already covers client output. When ATOM exports host KV pool occupancy (0–1), hostKvCacheUsage averages reporting endpoints. Scope identifies the token series: aggregate for a non-disaggregated deployment, service for prefill input and decode output, frontend for checked request-level counters and pooled for potentially overlapping endpoints. In pooled scope the default prefillTps, decodeTps, prefixCacheHitRate, prefixCacheHitsTps and promptTokensBySource are empty even if separate profiling totals are verified. Select an explicit source to inspect physical work. Role totals and physical work are alternatives to worker series, not additional measurements. Returns point metadata, including prefill/decode TP, EP, DP attention, worker counts, physical GPU counts and recipe_fingerprint for cache-reuse links, and chart-ready aggregate time series for cache usage, queue depth, prefill and decode throughput, and prompt-token sources. metricSources contains source descriptors; source-specific arrays are loaded by the point-detail UI only when selected. For TokenSpeed, the cache-hit rate and prompt-token sources divide device (HBM) and host (CPU offload) prefix hits by the prompt tokens of admitted requests, excluding the decode endpoints of a disaggregated deployment; prefillTps counts the prompt tokens of ended requests and decodeTps the generated tokens. hostKvCacheUsage is the occupied fraction (0–1) of the Host cache blocks, evictable cached prefixes included. Any series whose metrics the run did not export stays empty. Disaggregated TRT-LLM aggregate prompt and cache-hit series exclude identified decode endpoints; per-source drilldowns retain their own measurements. Source endpoint URLs, source ids and engine labels are sanitized like server logs: public addresses read ***REDACTED***, and ids that would then collide gain a #2, #3 suffix.',
      'MiniMax M4 预览结果的 meta 只保留数据点标识和已完成响应的用量，不含拓扑、worker、offload、路由字段和 cache 命中率。scope 和 kvCachePoolTokens 为 null，各项序列和 metricSources 均为空。meta.server_trace_identity_mismatch 或 meta.server_profile_invalid 为 1 时只返回数据点元数据，各项序列和来源均为空，时间边界为 0 表示采集窗口不可用。已关联的回放若有有效的已完成响应计量但缺少服务端指标文件，也只返回元数据、零时间边界和空序列，保留三项响应计量。meta.server_partial_capture 为 1 表示已有的汇总吞吐量序列未通过覆盖范围检查，KV 占用率和队列仅反映上报数据的端点。仅采集占用率或队列时不设置此标记。meta.server_counter_status 不为 verified 时，默认吞吐量和缓存序列为空。各 worker 和角色的物理吞吐量、队列深度和 KV 占用率独立显示。meta.server_cache_available 为 false 时，缓存命中率为 null，所有来源的缓存命中和构成序列均为空。profiling 汇总值已核实不代表各时间区间均有效。默认前缀缓存命中率存在无效样本时，meta.server_prefix_samples_omitted 和 meta.server_prefix_samples_total 分别表示完整 trace 中排除的样本数和原始样本总数。全部无效时，meta.server_prefix_samples_reason 为 no_valid_samples。可选字段 server_response_prompt_tokens、server_response_generation_tokens 和 server_response_requests 同时返回，分别统计 profiling 阶段成功响应中的输入 token、输出 token 和请求数。token 计数不一致时仍可返回这三项，但 trace 不匹配或 profiling 数据无效时不返回，也不能用它们代替服务计数器。ATOM 的缓存命中率以准入阶段的输入 token 总数为分母；解码端计数覆盖客户端输出时，不再重复加上预填充端生成的首个 token。当 ATOM 导出主机 KV 池占用率（0–1）时，hostKvCacheUsage 取上报端点的平均值。scope 表示 token 计数范围：aggregate 为非分离部署，service 统计预填充端输入和解码端输出，frontend 采用与客户端核对过的前端计数，pooled 表示各端点可能重复计数。scope 为 pooled 时，即使单独核实了 profiling 汇总值，默认的 prefillTps、decodeTps、prefixCacheHitRate、prefixCacheHitsTps 和 promptTokensBySource 仍为空。需要主动选择数据源才能查看物理工作量。不要把角色汇总值与各工作进程的数值相加。返回数据点元数据（含 prefill/decode TP、EP、DP attention、worker 数、物理 GPU 数及 recipe_fingerprint，用于缓存复用链接），以及可直接用于图表的聚合时间序列，涵盖缓存使用率、队列深度、prefill/decode 吞吐量和 prompt token 来源。metricSources 包含各来源的描述信息；仅当用户在数据点详情界面选择某个来源时，才会加载该来源对应的数组。TokenSpeed 的缓存命中率和 prompt token 来源以已准入请求的 prompt token 数为分母，分别统计设备（HBM）和主机（CPU offload）的 prefix 命中，且不计入分离式部署的 decode 端点；prefillTps 统计已结束请求的 prompt token，decodeTps 统计生成的 token。hostKvCacheUsage 为主机 cache block 的已占用比例（0–1），包括可淘汰的 prefix cache。运行未导出对应指标的序列为空。分离式 TRT-LLM 的聚合 prompt 和缓存命中率序列不计入已识别的 decode 端点；按来源查看时，仍保留各端点自身的测量值。来源端点 URL、来源 ID 和引擎标签按服务器日志的规则脱敏：公网地址显示为 ***REDACTED***，脱敏后重复的 ID 会加上 #2、#3 后缀。',
    ),
    audience: 'public',
    stability: 'beta',
    parameters: [
      parameter(
        'id',
        'query',
        true,
        'integer',
        'Positive safe-integer benchmark result ID.',
        '基准结果 ID，必须为正安全整数。',
        safePositiveIdSchema,
        447975,
      ),
    ],
    responses: [
      success(
        'Point metadata, window bounds, and server metric series.',
        '点元数据、窗口边界和服务器指标序列。',
        objectSchema({
          meta: {
            ...anyObjectSchema,
            properties: {
              prefill_tp: integerSchema,
              prefill_ep: integerSchema,
              prefill_dp_attention: booleanSchema,
              prefill_num_workers: integerSchema,
              ...agentxEvidenceProperties,
              server_partial_capture: {
                type: 'integer',
                enum: [1],
                description:
                  'A verified aggregate had stored token series but failed the interval coverage check. Gauges describe reporting endpoints only. Absent on gauge-only captures.',
              },
              server_prefix_samples_total: {
                ...integerSchema,
                description:
                  'Full-trace sample count before filtering invalid default prefix cache hit rates. Present only when samples were omitted.',
              },
              server_prefix_samples_omitted: {
                ...integerSchema,
                description:
                  'Number of invalid default prefix cache hit rates omitted across the full trace. Not a phase or worker count.',
              },
              server_prefix_samples_reason: {
                type: 'string',
                enum: ['no_valid_samples'],
                description:
                  'Present only if all default prefix cache hit-rate samples were invalid.',
              },
              server_cache_tiers_verified: nullableNumberSchema,
              server_gpu_cache_hit_rate: nullableNumberSchema,
              server_cpu_cache_hit_rate: nullableNumberSchema,
              server_external_cache_hit_rate: {
                ...nullableNumberSchema,
                description:
                  'External KV reuse includes host hits. Do not add the CPU share again.',
              },
              server_metrics_ingest_version: nullableNumberSchema,
              server_cache_incomplete: nullableNumberSchema,
              server_cache_hit_rate_source: nullableStringSchema,
              decode_tp: integerSchema,
              decode_ep: integerSchema,
              decode_dp_attention: booleanSchema,
              decode_num_workers: integerSchema,
              num_prefill_gpu: integerSchema,
              num_decode_gpu: integerSchema,
              recipe_fingerprint: nullableStringSchema,
            },
          },
          startNs: integerSchema,
          endNs: integerSchema,
          durationS: numberSchema,
          timeslicesCount: integerSchema,
          kvCacheUsage: arraySchema(anyObjectSchema),
          prefixCacheHitRate: arraySchema(anyObjectSchema),
          queueDepth: arraySchema(anyObjectSchema),
          promptTokensBySource: mapSchema(arraySchema(anyObjectSchema)),
          prefillTps: arraySchema(anyObjectSchema),
          decodeTps: arraySchema(anyObjectSchema),
          prefixCacheHitsTps: arraySchema(anyObjectSchema),
          hostKvCacheUsage: arraySchema(anyObjectSchema),
          kvCacheUsageByEngine: arraySchema(anyObjectSchema),
          kvCachePoolTokens: {
            ...nullableNumberSchema,
            description:
              'For split TRT-LLM deployments, only the independently measured decode pool is shown. A combined prefill and decode capacity cannot support this reference line.',
          },
          scope: {
            oneOf: [
              { type: 'string', enum: ['aggregate', 'service', 'frontend', 'pooled'] },
              { type: 'null' },
            ],
            description:
              'Null for a preview whose deployment is withheld. Scope of token series. Pooled scope withholds default throughput and cache-hit intervals. Queue and occupancy still describe the deployment.',
          },
          metricSources: arraySchema(anyObjectSchema),
        }),
        {
          meta: {
            id: 447975,
            hardware: 'gb200',
            framework: 'vllm',
            model: 'dsv41flash',
            precision: 'fp4',
            spec_method: 'mtp',
            conc: 64,
            benchmark_type: 'agentic_traces',
            date: '2026-11-11',
          },
          startNs: 1794238291958390500,
          endNs: 1794242063500162300,
          durationS: 3771.541771776,
          timeslicesCount: 3631,
          kvCacheUsage: [{ t: 600.48, value: 0.0765546 }],
          prefixCacheHitRate: [{ t: 787, value: 0.985191 }],
          queueDepth: [{ t: 601, total: 25.3333, running: 23.6667, waiting: 1.66667 }],
          promptTokensBySource: {
            local_compute: [{ t: 153, value: 2360 }],
            local_cache_hit: [{ t: 198, value: 276096 }],
          },
          prefillTps: [{ t: 601, value: 483585 }],
          decodeTps: [{ t: 601, value: 4918 }],
          prefixCacheHitsTps: [{ t: 601, value: 408576 }],
          hostKvCacheUsage: [],
          kvCacheUsageByEngine: [{ points: [{ t: 600.48, value: 0.0765891 }], engineLabel: '0' }],
          kvCachePoolTokens: 13868792,
          scope: 'aggregate',
          metricSources: [],
        },
      ),
      errorResponse(
        '400',
        'id is missing or invalid.',
        'id 缺失或无效。',
        PUBLIC_API_ERRORS.idRequired,
      ),
      errorResponse(
        '404',
        'No server metrics exist for this result.',
        '该结果没有服务器指标。',
        PUBLIC_API_ERRORS.notFound,
      ),
      errorResponse(
        '500',
        'The server metric query failed.',
        '服务器指标查询失败。',
        PUBLIC_API_ERRORS.internal,
      ),
    ],
    responseShapeName: 'TraceServerMetrics',
    curlUrl: `${API_BASE_URL}/api/v1/trace-server-metrics?id=447975`,
  },
];

const overview = {
  title: text('InferenceX API reference', 'InferenceX API 参考文档'),
  eyebrow: text('Public data API', '公开数据 API'),
  description: text(
    'Read benchmark, provenance, dataset, CollectiveX, and diagnostic data from the same sources that power InferenceX.',
    '从 InferenceX 使用的同一组数据源中，读取基准测试数据、溯源信息、数据集、CollectiveX 数据和诊断数据。',
  ),
  auth: {
    title: text('Authentication', '身份验证'),
    description: text(
      'Published read endpoints do not require authentication.',
      '已发布的只读端点不需要身份验证。',
    ),
  },
  format: {
    title: text('Response format', '响应格式'),
    description: text(
      'Responses are JSON unless an endpoint explicitly documents CSV. Dates use YYYY-MM-DD and timestamps use UTC ISO 8601.',
      '除非端点明确说明 CSV，否则响应均为 JSON。日期使用 YYYY-MM-DD，时间戳使用 UTC ISO 8601。',
    ),
  },
  conventions: [
    {
      id: 'client-attribution',
      title: text('Client request counts', '客户端请求统计'),
      description: text(
        'Optional inferencex-cli/<version> or inferencex-skill/<version> User-Agent markers attribute public GET arrivals, including cache hits and retries. X-InferenceX-Traffic separates normal, ci and validation requests. Only route templates, package versions, transport, environment and traffic class are recorded; no query values or user identifiers. Packaged clients can omit attribution with INFERENCEX_TELEMETRY=0. These headers do not affect authentication, response data or caching.',
        '可选的 inferencex-cli/<version> 或 inferencex-skill/<version> User-Agent 标识用于归类公开 GET 请求，包括缓存命中及重试。X-InferenceX-Traffic 区分 normal、ci 和 validation 流量。仅记录接口路径模板、包版本、客户端类型（CLI 或 skill）、部署环境与流量类别，不记录查询参数值或用户标识。包内客户端可设置 INFERENCEX_TELEMETRY=0 关闭来源标记。这些请求头不影响身份验证、响应数据或缓存。',
      ),
    },
    {
      id: 'errors',
      title: text('Errors', '错误'),
      description: text(
        'JSON errors contain an error string. A 400 response means a parameter is missing or invalid, 404 means the requested record is absent, and 500 means the server query failed.',
        'JSON 错误包含 error 字符串。400 表示参数缺失或无效，404 表示请求的记录不存在，500 表示服务器查询失败。',
      ),
    },
    {
      id: 'cache',
      title: text('Caching', '缓存'),
      description: text(
        'Read endpoints may be served from shared caches. JSON is brotli- or gzip-compressed when Accept-Encoding allows it and uncompressed otherwise, with Vary: Accept-Encoding. /api/v1/benchmarks is the exception: the shared cache compresses it, so its ETag and Vary headers come from that cache. Most database-backed JSON responses carry a strong ETag; send it in If-None-Match to receive an empty 304 while the data is unchanged. Browsers may reuse those responses for 60 seconds. Right after a data ingest, a cache may serve the previous response once while it refreshes. CollectiveX responses, including /api/v1/views/collectivex, stay cached until a results upload purges them, and framework releases use a one-hour shared cache.',
        '只读端点可能由共享缓存提供。若 Accept-Encoding 允许，JSON 以 brotli 或 gzip 压缩，否则不压缩，并附带 Vary: Accept-Encoding。/api/v1/benchmarks 例外：由共享缓存负责压缩，因此其 ETag 和 Vary 头由该缓存决定。大多数基于数据库的 JSON 响应带有强 ETag；在 If-None-Match 中回传该值，数据未变化时将收到无响应体的 304。浏览器最多可复用这些响应 60 秒。新数据导入后，缓存刷新期间可能再返回一次旧响应。CollectiveX 响应（包括 /api/v1/views/collectivex）会一直缓存，直到结果上传时被清除；框架版本使用一小时共享缓存。',
      ),
    },
    {
      id: 'identifiers',
      title: text('Identifiers', '标识符'),
      description: text(
        'Benchmark result IDs and GitHub run IDs are positive integers. Results published outside GitHub Actions have a negative run ID. Raw rows send these IDs as strings of decimal digits. Bulk diagnostic endpoints accept comma-separated, deduplicated IDs.',
        '基准结果 ID 和 GitHub 运行 ID 为正整数；在 GitHub Actions 之外发布的结果，其运行 ID 为负数。原始数据行以十进制数字字符串返回这些 ID。批量诊断端点接受以逗号分隔并去重的 ID。',
      ),
    },
  ],
  schemaNotes: [
    {
      id: 'dwdp',
      title: text('DWDP prefill topology', 'DWDP 预填充拓扑'),
      description: text(
        'Optional metrics.prefill_dwdp_size records ranks per distributed weight-data parallel prefill group. prefill_tp stays 1; prefill_num_workers counts groups. Two groups of size 8 use 16 prefill chips. Sibling rows expose nullable prefill_dwdp_size. Missing or 1 means DWDP is disabled.',
        '可选字段 metrics.prefill_dwdp_size 记录每个分布式权重数据并行预填充组的 rank 数。prefill_tp 保持为 1，prefill_num_workers 统计组数。两个大小为 8 的组使用 16 颗预填充芯片。同组导航行提供可空字段 prefill_dwdp_size。缺失或为 1 表示未启用 DWDP。',
      ),
      shape: 'BenchmarkRows',
      example: { prefill_tp: 1, prefill_num_workers: 2, metrics: { prefill_dwdp_size: 8 } },
    },
    {
      id: 'benchmark-row',
      title: text('BenchmarkRow', 'BenchmarkRow'),
      description: text(
        'Configuration fields sit beside a metrics map. Time metrics are seconds. Throughput fields ending in _per_gpu retain their legacy names but measure tokens per second per physical chip, including TPUs. num_prefill_gpu and num_decode_gpu count physical chips independently of logical TP; aggregate engines may mirror one count in both columns, so sum them only for disaggregated rows with nonzero prefill_num_workers and decode_num_workers, unequal counts, or different chips named in metrics.prefill_hw and metrics.decode_hw; legacy disaggregated rows without workers (2025-09-29 to 2025-12-05) mirror the deployment size in both columns too. Optional metrics.dp records data parallelism when supplied. For a P99 inter-token latency requirement, compare p99_itl in seconds (multiply by 1000 for milliseconds). p99_tpot measures per-request time per output token; the reciprocal of p99_intvty is not a substitute for p99_itl.',
        '配置字段与 metrics 映射位于同一层级，时间指标以秒为单位。以 _per_gpu 结尾的吞吐量字段保留历史名称，实际表示每颗物理芯片每秒处理的 token 数，TPU 也使用此单位。num_prefill_gpu 和 num_decode_gpu 表示物理芯片数，与逻辑 TP 独立；聚合部署可能在两列中重复记录同一芯片数；只有 prefill_num_workers 与 decode_num_workers 均非零、两列数值不同，或 metrics.prefill_hw 与 metrics.decode_hw 给出不同芯片的分离式部署才应将两列相加；2025-09-29 至 2025-12-05 期间未记录 worker 的旧分离式数据同样在两列中重复记录整套部署的芯片数。可选字段 metrics.dp 记录产物中提供的数据并行度。判断 P99 inter-token latency 是否达标时，应使用以秒为单位的 p99_itl（乘以 1000 可换算为毫秒）。p99_tpot 表示请求内每个输出 token 的平均耗时；不能用 p99_intvty 的倒数代替 p99_itl。',
      ),
      shape: 'BenchmarkRows',
      example: benchmarkExample[0],
    },
    {
      id: 'measured-power',
      title: text('Measured power', '实测功率'),
      description: text(
        'Benchmark rows may carry measured power, energy, and GPU-telemetry metric keys (avg_power_w, avg_total_gpu_power_w, total_gpu_energy_j, p75_power_w, p75_total_gpu_power_w, p90_power_w, p90_total_gpu_power_w, joules_per_*, avg_temp_c, peak_temp_c, avg_util_pct, avg_mem_used_mb). power_valid is tri-state: 1 means the measurement window was validated; 0 means validation failed and measured values are withheld end-to-end (the producer strips them and ingest scrubs them — treat any that remain as unreliable); absent means no validation verdict is available in this response. Legacy rows can lack the field, but absence alone establishes neither the reason, the measurement age, nor invalidity. power_metric_schema_version == 2 defines every unprefixed joules_per_* field as whole-deployment energy — unversioned disaggregated joules are ambiguous because those fields previously carried role-local values. workers[] carries the per-worker power/telemetry breakdown on multinode and disaggregated runs. power_invalid_reasons lists producer reason codes. power_audit optionally carries measurement-window bounds, device and sample counts, producer identity and the retained audit reference on valid and invalid rows. Missing audit metadata does not establish the measurement age or validity. NVL72 (GB200/GB300) rows may add Grace-side and compute-module keys integrated over the same window: avg_cpu_socket_power_w, avg_total_cpu_power_w, total_cpu_energy_j, avg_total_module_power_w / total_module_energy_j when the module sensor exists on every socket, and the CPU core and SysIO rail breakdowns avg_total_cpu_rail_power_w / total_cpu_rail_energy_j and avg_total_cpu_sysio_power_w / total_cpu_sysio_energy_j when every socket reports them. The rails are inside the Grace-side total; never add them to it. Single-node AMD MI300X/MI325X/MI355X rows may add only avg_cpu_socket_power_w, avg_total_cpu_power_w and total_cpu_energy_j, read from the EPYC RAPL package energy counter (sensor_kind rapl_package), which has no DRAM domain. cpu_power_valid is their own tri-state verdict, independent of power_valid: the CPU-side keys are withheld on cpu_power_valid != 1, not on power_valid, and power_audit.cpu records the sensor kind, collector, socket coverage and reason codes. A module reading already contains the GPU-board watts. For measured-power requests, use powerValid=strictV2 to require power_valid == 1 and power_metric_schema_version == 2. It is the only supported power filter. Omit powerValid for general benchmark requests so results remain available even when they lack valid power measurements.',
        '基准测试数据行可能包含实测功率、能耗和 GPU 遥测指标（avg_power_w、avg_total_gpu_power_w、total_gpu_energy_j、p75_power_w、p75_total_gpu_power_w、p90_power_w、p90_total_gpu_power_w、joules_per_*、avg_temp_c、peak_temp_c、avg_util_pct、avg_mem_used_mb）。power_valid 有三种状态：1 表示测量窗口已通过验证；0 表示验证失败，生产端会移除实测值，摄取端也会再次清除，若仍有残留，应视为不可靠；缺失表示当前响应未提供验证结论。旧数据可能缺少该字段，但仅凭字段缺失，既无法判断缺失原因，也无法判断数据新旧或测量是否无效。power_metric_schema_version == 2 规定所有无前缀的 joules_per_* 字段均按整个部署统计能耗。未标注版本的分离式部署数据中，这些字段曾记录单个角色的能耗，因此其统计口径不明确。多节点和分离式运行中，各 worker 的功率和遥测明细位于 workers[]。power_invalid_reasons 列出生产端的原因码。power_audit 可在有效与无效行上提供测量窗口、设备和采样数量、生产端标识及保留的审计产物引用。缺少审计信息不能证明测量的新旧或有效性。NVL72（GB200/GB300）数据行可能附带 Grace 侧和计算模块指标，它们在同一测量窗口内积分：avg_cpu_socket_power_w、avg_total_cpu_power_w、total_cpu_energy_j，在每个 socket 都有模块传感器时的 avg_total_module_power_w / total_module_energy_j，以及在每个 socket 都上报相应供电轨时的 CPU 核心轨和 SysIO 轨分项 avg_total_cpu_rail_power_w / total_cpu_rail_energy_j、avg_total_cpu_sysio_power_w / total_cpu_sysio_energy_j。供电轨分项已包含在 Grace 侧总功耗内，不能再与之相加。单节点 AMD MI300X/MI325X/MI355X 数据行可能附带的 CPU 侧指标仅有 avg_cpu_socket_power_w、avg_total_cpu_power_w 和 total_cpu_energy_j，均来自 EPYC 的 RAPL 封装能耗计数器（sensor_kind 为 rapl_package）；该计数器没有 DRAM 域。cpu_power_valid 是这些指标独立于 power_valid 的三态验证结论：CPU 侧指标仅在 cpu_power_valid != 1 时被清除，与 power_valid 无关；power_audit.cpu 记录传感器类型、采集来源、socket 覆盖情况和原因码。模块读数已包含 GPU 板卡功耗。查询实测功率时，使用 powerValid=strictV2，仅保留 power_valid == 1 且 power_metric_schema_version == 2 的行。这是唯一支持的功率筛选值。常规基准测试请求应省略 powerValid，以保留缺少有效功率测量的结果。',
      ),
      shape: 'BenchmarkRows',
      example: {
        power_valid: 1,
        power_metric_schema_version: 2,
        avg_power_w: 678.5,
        joules_per_output_token: 5.3,
        cpu_power_valid: 1,
        avg_cpu_socket_power_w: 250.5,
        avg_total_cpu_power_w: 501,
      },
    },
    {
      id: 'metric-maps',
      title: text('ID-keyed maps', '以 ID 为键的映射'),
      description: text(
        'Bulk diagnostic responses are JSON objects whose keys are decimal benchmark result IDs. A missing key means no value was available for that ID.',
        '批量诊断响应是以十进制基准结果 ID 为键的 JSON 对象。缺少某个键表示该 ID 没有可用值。',
      ),
      shape: 'Record<string, value>',
      example: { '447975': true },
    },
    {
      id: 'collectivex-version',
      title: text('CollectiveX versions', 'CollectiveX 版本'),
      description: text(
        `CollectiveX reads require an explicit supported contract version. Supported versions: ${COLLECTIVEX_VERSIONS.join(', ')}.`,
        `CollectiveX 读取需要明确指定受支持的契约版本。受支持版本：${COLLECTIVEX_VERSIONS.join('、')}。`,
      ),
      shape: 'CollectiveXDataset',
    },
  ],
};

const quickstartOperationIds = ['get-availability', 'list-benchmarks'] as const;
const quickstartText = {
  'get-availability': {
    title: text('Discover configurations', '查询可用配置'),
    description: text(
      'Start with availability to choose real model, hardware, framework, and sequence values.',
      '先查询 availability，选择实际可用的模型、硬件、框架和序列取值。',
    ),
  },
  'list-benchmarks': {
    title: text('Fetch benchmark rows', '获取基准行'),
    description: text(
      'Then request the latest raw benchmark rows for a supported display model.',
      '然后为受支持的展示模型请求最新原始基准行。',
    ),
  },
} as const;

/** Prose type labels and placeholder examples; schema type names stay as identifiers. */
const PARAMETER_TEXT_ZH: Record<string, string> = {
  'CSV list': 'CSV 列表',
  'CSV number list': 'CSV 数字列表',
  'CSV GPU list': 'CSV GPU 列表',
  'CSV workload list': 'CSV 工作负载列表',
  'comma-separated integers': '逗号分隔的整数',
  'Exact key returned in serviceSources': 'serviceSources 中返回的完整键',
};

function localizeParameterText<T>(value: T, locale: ApiDocumentationLocale): T | string {
  if (locale !== 'zh' || typeof value !== 'string') return value;
  return PARAMETER_TEXT_ZH[value] ?? value;
}

function localizeOperation(
  operation: ApiOperation,
  locale: ApiDocumentationLocale,
): LocalizedApiOperation {
  return {
    ...operation,
    summary: operation.summary[locale],
    description: operation.description[locale],
    // Keep the original OpenAPI component key for clients with stored $refs.
    responseShapeName:
      operation.id === 'get-collectivex-view' ? 'CollectiveXView' : operation.responseShapeName,
    parameters: operation.parameters.map((item) => ({
      ...item,
      type: localizeParameterText(item.type, locale),
      example: localizeParameterText(item.example, locale),
      description: item.description[locale],
    })),
    responses: operation.responses.map((item) => ({
      ...item,
      description: item.description[locale],
    })),
  };
}

function createLocalizedDocumentation(locale: ApiDocumentationLocale) {
  const operationById = new Map(apiOperations.map((operation) => [operation.id, operation]));
  return {
    locale,
    title: overview.title[locale],
    eyebrow: overview.eyebrow[locale],
    description: overview.description[locale],
    baseUrl: API_BASE_URL,
    version: API_VERSION,
    specVersion: OPENAPI_DISPLAY_VERSION,
    openApiUrl: OPENAPI_DOCUMENT_URL,
    auth: {
      title: overview.auth.title[locale],
      description: overview.auth.description[locale],
    },
    format: {
      title: overview.format.title[locale],
      description: overview.format.description[locale],
    },
    quickstarts: quickstartOperationIds.map((id) => {
      const operation = operationById.get(id)!;
      return {
        id,
        label: quickstartText[id].title[locale],
        description: quickstartText[id].description[locale],
        command: `curl "${operation.curlUrl}"`,
      };
    }),
    conventions: overview.conventions.map((item) => ({
      id: item.id,
      title: item.title[locale],
      description: item.description[locale],
    })),
    schemaNotes: overview.schemaNotes.map((item) => ({
      id: item.id,
      title: item.title[locale],
      description: item.description[locale],
      shape: item.shape,
      ...('example' in item ? { example: item.example } : {}),
    })),
    groups: apiDocumentationGroups.map((group) => ({
      id: group.id,
      title: group.title[locale],
      description: group.description[locale],
      operations: apiOperations
        .filter((operation) => operation.group === group.id)
        .map((operation) => localizeOperation(operation, locale)),
    })),
  };
}

const localizedDocumentation = {
  en: createLocalizedDocumentation('en'),
  zh: createLocalizedDocumentation('zh'),
} as const;

export function getApiDocumentation(locale: ApiDocumentationLocale) {
  return localizedDocumentation[locale];
}

export function buildOpenApiDocument(serverUrl: string = API_BASE_URL): OpenApiDocument {
  const normalizedServerUrl = serverUrl.replace(/\/$/u, '');
  const schemas: Record<string, ApiSchema> = { ErrorResponse: errorSchema };
  const paths: Record<string, Record<string, unknown>> = {};

  for (const operation of apiOperations) {
    const successResponse = operation.responses.find((response) =>
      response.status.startsWith('2'),
    )!;
    schemas[operation.responseShapeName] ??= successResponse.schema;

    const responses = Object.fromEntries(
      operation.responses.map((response) => {
        const mediaType = response.mediaType ?? 'application/json';
        const primarySchema = response.status.startsWith('2')
          ? { $ref: `#/components/schemas/${operation.responseShapeName}` }
          : { $ref: '#/components/schemas/ErrorResponse' };
        const content: Record<string, unknown> = {
          [mediaType]: { schema: primarySchema, example: response.example },
        };
        for (const alternate of response.alternateRepresentations ?? []) {
          content[alternate.mediaType] = { schema: alternate.schema, example: alternate.example };
        }
        return [
          response.status,
          {
            description: response.description.en,
            'x-description-zh': response.description.zh,
            ...(response.status === '204' ? {} : { content }),
          },
        ];
      }),
    );

    paths[operation.path] = {
      ...paths[operation.path],
      [operation.method.toLowerCase()]: {
        operationId: operation.id,
        tags: [operation.group],
        summary: operation.summary.en,
        description: operation.description.en,
        'x-summary-zh': operation.summary.zh,
        'x-description-zh': operation.description.zh,
        'x-audience': operation.audience,
        'x-stability': operation.stability,
        security: [],
        'x-response-shape': operation.responseShapeName,
        parameters: operation.parameters.map((item) => ({
          name: item.name,
          in: item.location,
          ...(item.allowEmptyValue ? { allowEmptyValue: true } : {}),
          required: item.required,
          description: item.description.en,
          'x-description-zh': item.description.zh,
          schema: item.schema,
          example: item.example,
        })),
        responses,
      },
    };
  }
  return {
    openapi: OPENAPI_VERSION,
    info: {
      title: 'InferenceX Data API',
      version: API_DOCUMENT_VERSION,
      description: `${overview.description.en}\n\n${overview.conventions.find((item) => item.id === 'client-attribution')!.description.en}`,
      'x-description-zh': `${overview.description.zh}\n\n${overview.conventions.find((item) => item.id === 'client-attribution')!.description.zh}`,
    },
    servers: [{ url: normalizedServerUrl, description: 'InferenceX production API' }],
    externalDocs: {
      description: 'InferenceX API reference',
      url: `${normalizedServerUrl}/api`,
    },
    tags: apiDocumentationGroups.map((group) => ({
      name: group.id,
      description: group.description.en,
      'x-name-zh': group.title.zh,
      'x-description-zh': group.description.zh,
    })),
    paths,
    components: { schemas },
  };
}
