import { GPU_VENDOR_KEYS } from '@semianalysisai/inferencex-constants';

import type { CalculatorMode, CostProvider, CostType } from '@/components/calculator/types';
import {
  DEFAULT_METRIC_CONFIG_KEY,
  isMetricKey,
  type MetricConfigKey,
} from '@/components/inference/metric-registry';
import {
  FRAMEWORK_FAMILIES,
  parseDeploymentModes,
  VENDOR_ORDER,
  type DeploymentMode,
  type SpecMode,
} from '@/components/inference/utils/quickFilters';
import { isRunId } from '@/lib/benchmarks/benchmark-request-params';
import { DEFAULT_TCO_BASIS, type TcoBasis } from '@/lib/catalog/constants';
import { DEFAULT_CHIP_BASIS, type ChipBasis } from '@/lib/benchmarks/chip-basis';
import type { TokenBasis } from '@/lib/benchmarks/benchmark-transform';
import { DEFAULT_MEMORY_BASIS, type MemoryBasis } from '@/lib/benchmarks/memory-basis';
import {
  Percentile,
  PRECISION_OPTIONS,
  Scenario,
  SCENARIO_OPTIONS,
  type Precision,
} from '@/lib/catalog/data-mappings';
import {
  MODEL_DISPLAY_NAMES,
  resolveModelName,
  type ResolvedModel,
} from '@/lib/catalog/model-name-resolver';
import { SCENARIO_BY_SEGMENT } from '@/lib/compare/compare-scenario-route';

import { ViewsApiParamError } from './errors';

/**
 * Shared query-parameter parsing for the read-only views API.
 *
 * Conventions:
 * - Unknown enum values are a 400 (`ViewsApiParamError` with the allowed list),
 *   never a silent fallback — API consumers must find typos immediately.
 * - List parameters are comma-separated, trimmed, deduplicated, and returned in
 *   a canonical (sorted) order so logically identical requests share cache keys.
 * - Model accepts what `resolveModelName` does: the display name, legacy names,
 *   DB model keys, and dashboard slugs and their aliases (e.g. `deepseek-v4`).
 */

const DATE_PATTERN = /^\d{4}-\d{2}-\d{2}$/u;

export function resolveModelParam(value: string | null, param = 'model'): ResolvedModel {
  if (!value) {
    throw new ViewsApiParamError(param, `${param} is required`, MODEL_DISPLAY_NAMES);
  }
  // The views API has always resolved compare-page family aliases such as `deepseek`.
  const resolved = resolveModelName(value, { familyAliases: true });
  if (!resolved)
    throw new ViewsApiParamError(param, `Unknown model: ${value}`, MODEL_DISPLAY_NAMES);
  return resolved;
}

const SCENARIO_ALIASES: Readonly<Record<string, Scenario>> = {
  ...Object.fromEntries(SCENARIO_OPTIONS.map((scenario) => [scenario, scenario])),
  ...SCENARIO_BY_SEGMENT,
  // The benchmark_type that agentic rows are stored under.
  agentic_traces: Scenario.AgenticTraces,
};

/** The key a request names its scenario with: `scenario`, or the older `sequence`. */
export function scenarioParamName(search: URLSearchParams): 'scenario' | 'sequence' {
  return search.has('sequence') && !search.has('scenario') ? 'sequence' : 'scenario';
}

export function parseScenarioValue(
  value: string | null,
  fallback: Scenario,
  param: string,
): Scenario {
  if (!value) return fallback;
  const alias = value.toLowerCase();
  if (alias === Scenario.VideoClip || alias === 'video')
    throw new ViewsApiParamError(
      param,
      `${value} is VideoGenX's PowerX scenario; read it from /api/v1/views/video?view=powerx`,
      SCENARIO_OPTIONS,
    );
  if (!Object.hasOwn(SCENARIO_ALIASES, alias)) {
    throw new ViewsApiParamError(param, `Unknown ${param}: ${value}`, SCENARIO_OPTIONS);
  }
  return SCENARIO_ALIASES[alias];
}

/** Reads `scenario`, or `sequence` when a client still sends the older name. */
export function parseScenarioParam(search: URLSearchParams, fallback: Scenario): Scenario {
  const param = scenarioParamName(search);
  return parseScenarioValue(search.get(param), fallback, param);
}

export function parseEnumParam<T extends string>(
  value: string | null,
  param: string,
  allowed: readonly T[],
  fallback: T,
): T {
  if (!value) return fallback;
  if ((allowed as readonly string[]).includes(value)) return value as T;
  const lowered = value.toLowerCase();
  const match = allowed.find((candidate) => candidate.toLowerCase() === lowered);
  if (match) return match;
  throw new ViewsApiParamError(param, `Unknown ${param}: ${value}`, allowed);
}

/** Comma list restricted to `allowed`; returns canonical sorted unique values. */
export function parseListParam<T extends string>(
  value: string | null,
  param: string,
  allowed: readonly T[],
): T[] {
  if (!value) return [];
  const items = value
    .split(',')
    .map((item) => item.trim())
    .filter((item) => item.length > 0);
  const resolved = items.map((item) => {
    const lowered = item.toLowerCase();
    const match = allowed.find((candidate) => candidate.toLowerCase() === lowered);
    if (!match) {
      throw new ViewsApiParamError(param, `Unknown ${param} entry: ${item}`, allowed);
    }
    return match;
  });
  return [...new Set(resolved)].toSorted();
}

/**
 * Free-form comma list (e.g. hardware keys); canonical lowercase sorted unique
 * values. Case-folding happens BEFORE dedup/sort so `B200,b200` collapses to
 * one entry and mixed-case input yields the same canonical list (and thus the
 * same derived-data cache key) as lowercase input.
 */
export function parseFreeListParam(value: string | null): string[] {
  if (!value) return [];
  const items = value
    .split(',')
    .map((item) => item.trim().toLowerCase())
    .filter((item) => item.length > 0);
  return [...new Set(items)].toSorted();
}

export function parsePrecisionsParam(value: string | null, param = 'precisions'): Precision[] {
  return parseListParam(value, param, PRECISION_OPTIONS);
}

export function parseBoolParam(value: string | null, param: string, fallback: boolean): boolean {
  if (value === null || value === '') return fallback;
  if (value === '1' || value.toLowerCase() === 'true') return true;
  if (value === '0' || value.toLowerCase() === 'false') return false;
  throw new ViewsApiParamError(param, `Invalid ${param}: ${value}`, ['1', '0', 'true', 'false']);
}

export interface NumberParamOptions {
  readonly min?: number;
  readonly max?: number;
  readonly integer?: boolean;
}

export function parseNumberParam(
  value: string | null,
  param: string,
  fallback: number,
  options: NumberParamOptions = {},
): number {
  if (value === null || value === '') return fallback;
  const parsed = Number(value);
  if (!Number.isFinite(parsed)) {
    throw new ViewsApiParamError(param, `Invalid ${param}: ${value} (number required)`);
  }
  if (options.integer && !Number.isSafeInteger(parsed)) {
    throw new ViewsApiParamError(param, `Invalid ${param}: ${value} (integer required)`);
  }
  if (options.min !== undefined && parsed < options.min) {
    throw new ViewsApiParamError(param, `Invalid ${param}: ${value} (minimum ${options.min})`);
  }
  if (options.max !== undefined && parsed > options.max) {
    throw new ViewsApiParamError(param, `Invalid ${param}: ${value} (maximum ${options.max})`);
  }
  return parsed;
}

/** Comma list of positive numbers, sorted and deduplicated, at most `max` of them. */
export function parsePositiveListParam(value: string | null, param: string, max: number): number[] {
  if (!value) return [];
  const numbers = value.split(',').map((item) => (item.trim() ? Number(item) : Number.NaN));
  if (!numbers.every((number) => Number.isFinite(number) && number > 0))
    throw new ViewsApiParamError(param, `Invalid ${param}: ${value} (positive numbers required)`);
  const unique = [...new Set(numbers)].toSorted((a, b) => a - b);
  if (unique.length > max)
    throw new ViewsApiParamError(param, `${param} accepts at most ${max} values`);
  return unique;
}

/** An opaque identity, compared as given; undefined when omitted. Empty or oversized is a 400. */
export function parseOpaqueKeyParam(
  value: string | null,
  param: string,
  max = 4096,
): string | undefined {
  if (value === null) return undefined;
  if (!value || value.length > max)
    throw new ViewsApiParamError(param, `${param} must have 1 to ${max} characters`);
  return value;
}

/**
 * Optional facility PUE override for modeled facility power: a finite number >= 1, or
 * undefined when omitted (the model's cooling default, air 1.3 or liquid 1.1, applies).
 */
export function parsePueParam(value: string | null): number | undefined {
  if (value === null || value === '') return undefined;
  const parsed = Number(value);
  if (!Number.isFinite(parsed) || parsed < 1) {
    throw new ViewsApiParamError('pue', `Invalid pue: ${value} (finite number >= 1 required)`);
  }
  return parsed;
}

export function parseDateParam(value: string | null, param: string): string | undefined {
  if (!value) return undefined;
  if (
    !DATE_PATTERN.test(value) ||
    !Number.isFinite(Date.parse(value)) ||
    new Date(value).toISOString().slice(0, 10) !== value
  ) {
    throw new ViewsApiParamError(param, `Invalid ${param}: ${value} (YYYY-MM-DD required)`);
  }
  return value;
}

const METRIC_CONFIG_VALUES = ['y', 'y_*', 'see /api/v1/views/options metrics[].configKey'];

/** Accepts `y_costh`, `costh`, and the legacy `y` alias; unknown metrics are a 400. */
export function parseMetricParam(
  value: string | null,
  fallback: MetricConfigKey = DEFAULT_METRIC_CONFIG_KEY,
  param = 'metric',
): MetricConfigKey {
  if (!value) return fallback;
  if (value === 'y') return 'y_tpPerGpu';
  const configKey = value.startsWith('y_') ? value : `y_${value}`;
  const metricKey = configKey.slice(2);
  if (isMetricKey(metricKey)) return configKey as MetricConfigKey;
  throw new ViewsApiParamError(param, `Unknown ${param}: ${value}`, METRIC_CONFIG_VALUES);
}

const RUN_ID_PATTERN = /^[1-9]\d*$/u;
/** Upper bound on run ids one request may overlay or compare. */
export const MAX_RUN_ID_LIST = 8;

function isValidRunId(value: string): boolean {
  return RUN_ID_PATTERN.test(value) && Number.isSafeInteger(Number(value));
}

/**
 * Optional published run id: digits with at most a leading minus (no exponent or
 * hex), returned as the string the DB queries key on. Empty means "latest".
 */
export function parseRunIdParam(value: string | null, param = 'runId'): string | undefined {
  if (value === null || value === '') return undefined;
  if (!isRunId(value)) {
    throw new ViewsApiParamError(param, `Invalid ${param}: ${value} (nonzero integer required)`);
  }
  return value;
}

/** Bounded list of positive safe run ids (unofficial-run overlays, CollectiveX runs). */
export function assertRunIdList(ids: readonly string[], param: string): void {
  if (ids.length > MAX_RUN_ID_LIST || ids.some((id) => !isValidRunId(id))) {
    throw new ViewsApiParamError(
      param,
      `Expected up to ${MAX_RUN_ID_LIST} positive safe numeric run IDs`,
    );
  }
}

/** Comma list of run ids, deduplicated in caller order (overlay precedence is stable). */
export function parseRunIdListParam(value: string | null, param: string): string[] {
  if (!value) return [];
  const ids = [
    ...new Set(
      value
        .split(',')
        .map((id) => id.trim())
        .filter((id) => id.length > 0),
    ),
  ];
  assertRunIdList(ids, param);
  return ids;
}

/** Percentile tiers the TCO calculator publishes (the dashboard exposes no others there). */
export const CALCULATOR_PERCENTILE_VALUES = [Percentile.P75, Percentile.P90] as const;

/** URL modes are hyphenated; the interpolation engine's are underscored. */
export const CALCULATOR_MODE_VALUES = [
  'interactivity-to-throughput',
  'throughput-to-interactivity',
] as const;
export type CalculatorModeParam = (typeof CALCULATOR_MODE_VALUES)[number];
export const CALCULATOR_MODE_TO_INTERNAL: Record<CalculatorModeParam, CalculatorMode> = {
  'interactivity-to-throughput': 'interactivity_to_throughput',
  'throughput-to-interactivity': 'throughput_to_interactivity',
};
/** Default interactivity target (tok/s/user) for the calculator view and its docs. */
export const CALCULATOR_DEFAULT_TARGET = 35;

export const TCO_BASIS_VALUES = ['internal', 'external'] as const satisfies readonly TcoBasis[];
export const CHIP_BASIS_VALUES = ['pool', 'total'] as const satisfies readonly ChipBasis[];
export const COST_PROVIDER_VALUES = ['costh', 'costr'] as const satisfies readonly CostProvider[];
export const COST_TYPE_VALUES = ['total', 'input', 'output'] as const satisfies readonly CostType[];
export const DEFAULT_COST_PROVIDER: CostProvider = 'costh';
export const DEFAULT_COST_TYPE: CostType = 'total';

export function parseTcoBasisParam(value: string | null, param = 'tcoBasis'): TcoBasis {
  return parseEnumParam(value, param, TCO_BASIS_VALUES, DEFAULT_TCO_BASIS);
}

/** Which chips divide disaggregated input/output throughput; see `ChipBasis`. */
export function parseChipBasisParam(value: string | null, param = 'chipBasis'): ChipBasis {
  return parseEnumParam(value, param, CHIP_BASIS_VALUES, DEFAULT_CHIP_BASIS);
}

export const TOKEN_BASIS_VALUES = ['total', 'uncached'] as const satisfies readonly TokenBasis[];
export const DEFAULT_TOKEN_BASIS: TokenBasis = 'total';

/** Which input tokens token-rate metrics count (dashboard `i_tokens`); see `TokenBasis`. */
export function parseTokenBasisParam(value: string | null, param = 'tokenBasis'): TokenBasis {
  return parseEnumParam(value, param, TOKEN_BASIS_VALUES, DEFAULT_TOKEN_BASIS);
}

export const MEMORY_BASIS_VALUES = [
  'provisioned',
  'by-use',
] as const satisfies readonly MemoryBasis[];

/** Host memory the owning cost prices (dashboard `i_mem`); see `MemoryBasis`. */
export function parseMemoryBasisParam(value: string | null, param = 'memoryBasis'): MemoryBasis {
  return parseEnumParam(value, param, MEMORY_BASIS_VALUES, DEFAULT_MEMORY_BASIS);
}

export function parseCostProviderParam(value: string | null, param = 'costProvider'): CostProvider {
  return parseEnumParam(value, param, COST_PROVIDER_VALUES, DEFAULT_COST_PROVIDER);
}

export function parseCostTypeParam(value: string | null, param = 'costType'): CostType {
  return parseEnumParam(value, param, COST_TYPE_VALUES, DEFAULT_COST_TYPE);
}

const REGISTRY_VENDORS = new Set(Object.values(GPU_VENDOR_KEYS));
/**
 * Vendors known to the hardware registry, in the dashboard's quick-filter pill
 * order; any registry vendor the pill order does not list follows, sorted.
 */
export const VENDOR_VALUES: readonly string[] = [
  ...VENDOR_ORDER.filter((vendor) => REGISTRY_VENDORS.has(vendor)),
  ...[...REGISTRY_VENDORS].filter((vendor) => !VENDOR_ORDER.includes(vendor)).toSorted(),
];
/** Serving-framework families, keyed like the dashboard's quick-filter pills. */
export const FRAMEWORK_FAMILY_VALUES: readonly string[] = FRAMEWORK_FAMILIES.map(
  (family) => family.key,
).toSorted();
/** Deployment modes the dashboard's quick-filter pills expose. */
export const DEPLOYMENT_MODES = [
  'single-node',
  'multi-node',
  'disagg',
] as const satisfies readonly DeploymentMode[];
/** Deployment modes plus the legacy `agg` alias shared dashboard links still carry. */
export const DEPLOYMENT_VALUES = ['agg', ...DEPLOYMENT_MODES] as const;
/** Speculative-decoding quick-filter modes. */
export const SPEC_MODES = ['mtp', 'stp'] as const satisfies readonly SpecMode[];

export function parseVendorsParam(value: string | null, param = 'vendors'): string[] {
  return parseListParam(value, param, VENDOR_VALUES);
}

export function parseFrameworkFamiliesParam(value: string | null, param = 'frameworks'): string[] {
  return parseListParam(value, param, FRAMEWORK_FAMILY_VALUES);
}

/** `agg` expands to both aggregate modes, mirroring `parseDeploymentModes` in the dashboard. */
export function parseDeploymentParam(value: string | null, param = 'deployment'): DeploymentMode[] {
  return parseDeploymentModes(parseListParam(value, param, DEPLOYMENT_VALUES)).toSorted();
}

export function parseSpecModesParam(value: string | null, param = 'spec'): SpecMode[] {
  return parseListParam(value, param, SPEC_MODES);
}

/**
 * Hardware filter shared by every view with a `gpus=` list: a lowercase entry
 * matches either the full hwKey (`b200_sglang`) or its base chip (`b200`).
 * Empty list matches everything.
 */
export function matchesHardware(hwKey: string, gpus: readonly string[]): boolean {
  if (gpus.length === 0) return true;
  const lowered = hwKey.toLowerCase();
  const base = lowered.split('_')[0];
  return gpus.some((gpu) => gpu === lowered || gpu === base);
}

export const VIEWS_FORMATS = ['json', 'csv'] as const;
export type ViewsFormat = (typeof VIEWS_FORMATS)[number];

export function parseFormatParam(value: string | null): ViewsFormat {
  return parseEnumParam(value, 'format', VIEWS_FORMATS, 'json');
}

/** Reject misspelled, unsupported, or repeated controls instead of changing scope silently. */
export function validateParams(search: URLSearchParams, allowed: readonly string[]): void {
  for (const key of search.keys()) {
    if (!allowed.includes(key))
      throw new ViewsApiParamError(key, `Unknown parameter: ${key}`, allowed);
    if (search.getAll(key).length > 1)
      throw new ViewsApiParamError(key, `Repeated parameter: ${key}`);
  }
}

export function parseNumberMap(value: string | null, param: string): Record<string, number> {
  if (!value) return {};
  let object: unknown;
  try {
    object = JSON.parse(value);
  } catch {
    throw new ViewsApiParamError(
      param,
      'Expected a JSON object of hardware keys and non-negative numbers',
    );
  }
  if (!object || Array.isArray(object) || typeof object !== 'object')
    throw new ViewsApiParamError(param, 'Expected an object');
  const entries = Object.entries(object);
  if (
    entries.length > 100 ||
    entries.some(
      ([key, v]) =>
        !/^[a-zA-Z0-9_-]+$/.test(key) ||
        ['__proto__', 'constructor', 'prototype'].includes(key) ||
        typeof v !== 'number' ||
        !Number.isFinite(v) ||
        v < 0,
    )
  )
    throw new ViewsApiParamError(
      param,
      'Expected at most 100 hardware keys with finite non-negative values',
    );
  return Object.fromEntries(entries.toSorted(([a], [b]) => a.localeCompare(b)));
}
