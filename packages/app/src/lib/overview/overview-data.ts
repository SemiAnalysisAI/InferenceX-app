import {
  agentxDrafterGraph,
  type CategoryTag,
  drafterVariantClaims,
  modelDrafterVariants,
  resolveFrameworkPartLabel,
} from '@semianalysisai/inferencex-constants';

import type { BenchmarkRow } from '../api/api';
import { rowToAggDataEntry } from '../benchmarks/benchmark-transform';
import { withholdsLayout } from '../benchmarks/partner-preview';
import { buildAvailabilityHwKey } from '../charts/chart-utils';
import { getGpuSpecs, getHardwareConfig } from '../catalog/constants';
import { benchmarkRowPoolHardware, mixedPoolHardware, poolGpuSpecs } from '../catalog/pool-specs';
import {
  DEFAULT_MODELS,
  DEPRECATED_MODELS,
  getModelCategory,
  getModelLabel,
  MAINTENANCE_MODELS,
  Model,
  Precision,
} from '../catalog/data-mappings';
import { frameworkFamily } from '../catalog/framework-family';
import {
  benchmarkCurveDate,
  benchmarkCurveRunStartedAt,
  benchmarkCurveWorkflowRunId,
} from '../benchmarks/benchmark-run-selection';
import {
  computeTierReads,
  singleTurnInteractivity,
  type TcoTierBoundary,
  type TcoTierPoint,
  type TcoTierRead,
} from '../calculator/tco-feed';
import { lowestMeasured } from '@/components/calculator/interpolation';

export const OVERVIEW_WORKLOAD = { isl: 8192, osl: 1024 } as const;
export const OVERVIEW_TIERS = [30, 50, 75, 100, 150, 200] as const;
export type OverviewTier = (typeof OVERVIEW_TIERS)[number];
export const OVERVIEW_PRIMARY_TIER = 100;
export const OVERVIEW_HARDWARE = ['b200', 'mi355x', 'b300', 'gb200', 'gb300'] as const;
export type OverviewReferenceHardware = (typeof OVERVIEW_HARDWARE)[number];
export const OVERVIEW_DEFAULT_REFERENCE_HARDWARE: OverviewReferenceHardware = 'b200';
export const OVERVIEW_ENGINE_SCOPES = ['all', 'community'] as const;
export type OverviewEngineScope = (typeof OVERVIEW_ENGINE_SCOPES)[number];
export const OVERVIEW_DEFAULT_ENGINE_SCOPE: OverviewEngineScope = 'community';
export const OVERVIEW_HISTORY_WINDOWS = ['7d', '30d', '60d', '90d'] as const;
export type OverviewHistoryWindowKey = (typeof OVERVIEW_HISTORY_WINDOWS)[number];
export const OVERVIEW_DEFAULT_HISTORY_WINDOW: OverviewHistoryWindowKey = '30d';
export const OVERVIEW_HISTORY_WINDOW_DAYS: Record<OverviewHistoryWindowKey, number> = {
  '7d': 7,
  '30d': 30,
  '60d': 60,
  '90d': 90,
};
/** A history mode IS its window key, so `?compare=<key>` alone determines the
 *  payload and every href/caching path threads the window with no extra param. */
export type OverviewComparisonMode = 'hardware' | OverviewHistoryWindowKey;
export const OVERVIEW_DEFAULT_COMPARISON_MODE: OverviewComparisonMode = '30d';
export type OverviewModelScope = 'default' | 'all';
export const OVERVIEW_DEFAULT_MODEL_SCOPE: OverviewModelScope = 'default';
/** History mode only: `changed` narrows the matrix to rows that moved in the
 *  window. It is opt-in — the default shows every row, because an unchanged row
 *  still carries current cost the reader came to audit. Ignored in hardware
 *  mode, where every row carries a comparison. */
export type OverviewRowScope = 'changed' | 'all';
export const OVERVIEW_DEFAULT_ROW_SCOPE: OverviewRowScope = 'all';
/** Hardware mode only: `priced` drops rows that quote no platform at all, which
 *  carry neither a cost nor a comparison and exist purely to say "not measured".
 *  Deliberately not "rows without a delta against the reference": that would
 *  delete rows pricing three chips just because the reference happens to miss
 *  this scenario, and the count would swing with the chosen reference. */
export type OverviewHardwareRowScope = 'priced' | 'all';
export const OVERVIEW_DEFAULT_HARDWARE_ROW_SCOPE: OverviewHardwareRowScope = 'all';
export type OverviewScenario = 'single_turn_8k1k' | 'agentx';
/** Canonical scenario list. Its order decides headline selection on stat-led
 *  surfaces (single-turn first), NOT matrix row order — the matrix groups
 *  AgentX rows first via OVERVIEW_SCENARIO_ROW_ORDER below. */
export const OVERVIEW_SCENARIOS = ['single_turn_8k1k', 'agentx'] as const;
/** Matrix display order: the AgentX rows lead and the fixed-sequence 8K/1K
 *  rows follow, so the workload the overview headlines is not buried under
 *  legacy single-turn rows. Deliberately separate from OVERVIEW_SCENARIOS so
 *  /run and /rankings keep quoting single-turn where it exists. */
export const OVERVIEW_SCENARIO_ROW_ORDER = ['agentx', 'single_turn_8k1k'] as const;

export function resolveOverviewEngineScope(
  raw: string | string[] | undefined,
): OverviewEngineScope {
  const candidate = Array.isArray(raw) ? raw[0] : raw;
  return candidate === 'all' ? 'all' : OVERVIEW_DEFAULT_ENGINE_SCOPE;
}

export function resolveOverviewReferenceHardware(
  raw: string | readonly string[] | undefined,
): OverviewReferenceHardware {
  const candidate = Array.isArray(raw) ? raw[0] : raw;
  return (
    OVERVIEW_HARDWARE.find((hardware) => hardware === candidate) ??
    OVERVIEW_DEFAULT_REFERENCE_HARDWARE
  );
}

export function resolveOverviewComparisonMode(
  raw: string | readonly string[] | undefined,
): OverviewComparisonMode {
  const candidate = Array.isArray(raw) ? raw[0] : raw;
  if (candidate === 'hardware') return 'hardware';
  return (
    OVERVIEW_HISTORY_WINDOWS.find((window) => window === candidate) ??
    OVERVIEW_DEFAULT_COMPARISON_MODE
  );
}

export function resolveOverviewModelScope(
  raw: string | readonly string[] | undefined,
): OverviewModelScope {
  const candidate = Array.isArray(raw) ? raw[0] : raw;
  return candidate === 'all' ? 'all' : OVERVIEW_DEFAULT_MODEL_SCOPE;
}

export function resolveOverviewRowScope(
  raw: string | readonly string[] | undefined,
): OverviewRowScope {
  const candidate = Array.isArray(raw) ? raw[0] : raw;
  return candidate === 'changed' ? 'changed' : OVERVIEW_DEFAULT_ROW_SCOPE;
}

export function resolveOverviewHardwareRowScope(
  raw: string | readonly string[] | undefined,
): OverviewHardwareRowScope {
  const candidate = Array.isArray(raw) ? raw[0] : raw;
  return candidate === 'priced' ? 'priced' : OVERVIEW_DEFAULT_HARDWARE_ROW_SCOPE;
}

// Note (wenyao): row order is a contract — defaults, then maintenance, then
// deprecated, each in MODEL_REGISTRY declaration order; the overview e2e asserts
// inactive rows always sit below the default rows. Within each category band
// the matrix additionally groups AgentX rows above 8K/1K rows (see
// sortOverviewSummaries), which never reorders across bands.
export function overviewModelsForScope(scope: OverviewModelScope): Model[] {
  return scope === 'all'
    ? [...DEFAULT_MODELS, ...MAINTENANCE_MODELS, ...DEPRECATED_MODELS]
    : [...DEFAULT_MODELS];
}

export function resolveOverviewTier(raw: string | string[] | undefined): OverviewTier {
  const candidate = Number(Array.isArray(raw) ? raw[0] : raw);
  return OVERVIEW_TIERS.find((tier) => tier === candidate) ?? OVERVIEW_PRIMARY_TIER;
}

export interface OverviewTierValue {
  tier: number;
  /** Total (input + output) tok/s per DEPLOYED GPU on the frontier at `tier` —
   *  the overview's cost basis; null when the tier is not comparable. */
  value: number | null;
  boundary: TcoTierBoundary;
  /** True only when the tier value falls between observed frontier knots. */
  estimated: boolean;
  /** Bracketing frontier points when estimated, one observed point when the
   *  tier lands on a knot, and the minimum point when clamped. */
  evidenceDate: { from: string; to: string } | null;
  /** P/D topology labels from the frontier knot(s) backing this tier read. */
  evidenceTopologies: string[];
  /** Whether a run behind the read is disaggregated or multi-node; any run of the series when
   *  nothing was read. */
  disagg: boolean;
  isMultinode: boolean;
}

/** One chart-equivalent serving series. Topology and GPU-count variants may
 *  contribute points, while release/framework/spec/precision/deployment stay exact.
 *  On AgentX, spec, deployment and offload also vary by point. */
export interface OverviewConfigResult {
  key: string;
  dbModel: string;
  hardware: string;
  hwKey: string;
  framework: string;
  frameworkLabel: string;
  specMethod: string;
  specLabel: string;
  precision: string;
  sourceRunUrls: string[];
  /** The drafter graph the series is drawn on, for a model whose drafters are not comparable. */
  drafter?: string;
  tierValues: OverviewTierValue[];
  latestDate: string;
  /**
   * $/GPU/hr of the average chip per pool topology (the tier evidence label), set only
   * when the series runs its prefill and decode pools on different chips. A tier is 0
   * when either chip has no published rate for it.
   */
  costPerGpuHourByTopology?: Record<string, { costh: number; costr: number }>;
}

/** What actually reaches the client. `tierValues` is the interpolation input —
 *  the server reads it to produce a tier's value and nothing renders it, so it
 *  is stripped before serialization rather than shipped and ignored. */
export type OverviewConfigView = Omit<OverviewConfigResult, 'tierValues'> & {
  /** Null, like `isMultinode`, when the model's deployment is withheld. */
  disagg: boolean | null;
  isMultinode: boolean | null;
};

export interface OverviewTierRead {
  tier: number;
  value: number | null;
  boundary: TcoTierBoundary | null;
  estimated: boolean;
  evidenceDate: { from: string; to: string } | null;
  evidenceTopologies: string[];
  config: OverviewConfigView | null;
}

/** Why a platform shows `∞`. `cannot_reach_at_tier` = every
 *  eligible serving series tops out below the tier; `no_exact_at_tier` = merely
 *  under-swept. */
export type OverviewMissingReason =
  | 'int4_bf16_only'
  | 'no_scenario_data'
  | 'cannot_reach_at_tier'
  | 'no_exact_at_tier';

export type OverviewHistoricalStatus = 'comparable' | 'no_baseline' | 'no_newer_result';

export interface OverviewHistoricalComparison {
  status: OverviewHistoricalStatus;
  baselineCostPerMtok: number | null;
  costDeltaPct: number | null;
  baselineDate: string | null;
  /** Exact serving envelope that produced the historical value. */
  baselineConfig: OverviewConfigView | null;
}

export interface OverviewPlatformResult {
  hardware: string;
  hardwareLabel: string;
  precision: string | null;
  read: OverviewTierRead;
  missingReason: OverviewMissingReason | null;
  /** $ per million TOTAL (input + output) tokens at the hyperscaler $/GPU/hr
   *  tier (`HW_REGISTRY.costh`). */
  costPerMtok: number | null;
  /** Cost delta vs this row's selected reference cell; negative = cheaper.
   *  Null on the reference cell itself and whenever either cost is unavailable. */
  costVsReferencePct: number | null;
  historicalComparison: OverviewHistoricalComparison | null;
}

export interface OverviewModelSummary {
  model: Model;
  modelLabel: string;
  category: CategoryTag;
  scenario: OverviewScenario;
  platforms: OverviewPlatformResult[];
}

export interface OverviewPageData {
  models: OverviewModelSummary[];
  tier: OverviewTier;
  engineScope: OverviewEngineScope;
  comparisonMode: OverviewComparisonMode;
  referenceHardware: OverviewReferenceHardware;
  modelScope: OverviewModelScope;
  rowScope: OverviewRowScope;
  hardwareRowScope: OverviewHardwareRowScope;
  /** Rows with no 30-day change, counted over the full matrix regardless of the
   *  active scope, so the toggle can name the same number in both directions.
   *  Zero outside history mode and whenever filtering would change nothing. */
  unchangedRowCount: number;
  /** Rows quoting no platform at all, counted the same way for hardware mode.
   *  Zero outside hardware mode and whenever filtering would change nothing. */
  emptyRowCount: number;
  historicalWindow: OverviewHistoricalWindow | null;
}

export interface OverviewHistoricalWindow {
  key: OverviewHistoryWindowKey;
  snapshotDate: string;
  targetDate: string;
  earliestDate: string;
}

function overviewScenarioOfRow(row: BenchmarkRow): OverviewScenario | null {
  if (row.benchmark_type === 'agentic_traces') return 'agentx';
  if (
    row.benchmark_type === 'single_turn' &&
    row.isl === OVERVIEW_WORKLOAD.isl &&
    row.osl === OVERVIEW_WORKLOAD.osl
  ) {
    return 'single_turn_8k1k';
  }
  return null;
}

function subtractUtcDays(isoDate: string, days: number): string {
  const date = new Date(`${isoDate}T00:00:00Z`);
  date.setUTCDate(date.getUTCDate() - days);
  return date.toISOString().slice(0, 10);
}

export function overviewSnapshotDate(
  rowsByModel: Readonly<Record<string, readonly BenchmarkRow[]>>,
  engineScope: OverviewEngineScope = 'community',
): string | null {
  const dates = Object.entries(rowsByModel).flatMap(([modelKey, rows]) => {
    const scenarios = overviewScenariosForModel(modelKey as Model, rows);
    return overviewEngineRows(rows, engineScope)
      .filter((row) => {
        const scenario = overviewScenarioOfRow(row);
        return (
          (OVERVIEW_HARDWARE as readonly string[]).includes(row.hardware) &&
          scenario !== null &&
          scenarios.includes(scenario)
        );
      })
      .map(benchmarkCurveDate);
  });
  return dates.length === 0 ? null : (dates.toSorted().at(-1) ?? null);
}

/** Baseline band is one window-width wide ([snapshot−2w, snapshot−w]): wide
 *  enough that a benchmark cadence sparser than the window still finds a
 *  baseline, without ever reaching into results newer than the window. */
export function overviewHistoricalWindow(
  snapshotDate: string,
  key: OverviewHistoryWindowKey = OVERVIEW_DEFAULT_HISTORY_WINDOW,
): OverviewHistoricalWindow {
  const days = OVERVIEW_HISTORY_WINDOW_DAYS[key];
  return {
    key,
    snapshotDate,
    targetDate: subtractUtcDays(snapshotDate, days),
    earliestDate: subtractUtcDays(snapshotDate, days * 2),
  };
}

const OVERVIEW_SLICE_PRIORITY = [
  { speculative: true, precision: Precision.FP4 },
  { speculative: true, precision: Precision.FP8 },
  { speculative: false, precision: Precision.FP4 },
  { speculative: false, precision: Precision.FP8 },
] as const;
const OVERVIEW_PRECISIONS: readonly string[] = [Precision.FP4, Precision.FP8];
/** The registry label verbatim, rack SKU included — the matrix says
 *  "GB200 NVL72", not "GB200", so a rack part is never read as a board. */
export function overviewHardwareLabel(hardware: string, model?: Model): string {
  return getHardwareConfig(hardware, model).label;
}

const isSpeculativeDecode = (specMethod: string): boolean =>
  specMethod !== 'none' && specMethod !== '';

export function overviewScenarioForModel(
  model: Model,
  rows: readonly BenchmarkRow[] = [],
): OverviewScenario {
  if (
    rows.some(
      (row) =>
        row.benchmark_type === 'single_turn' &&
        row.isl === OVERVIEW_WORKLOAD.isl &&
        row.osl === OVERVIEW_WORKLOAD.osl,
    )
  ) {
    return 'single_turn_8k1k';
  }
  if (rows.some((row) => row.benchmark_type === 'agentic_traces')) return 'agentx';
  // AgentX-only models: Kimi K3, GLM 5.2 and Qwen3.8 Flash Next never swept
  // 8K/1K; MiniMax M3 retired it on 2026-08-04 (InferenceX#2493, MODELS.md)
  // and DeepSeek V4 Pro after 2026-09-08 (InferenceX#2728, MODELS.md).
  return model === Model.Kimi_K3 ||
    model === Model.GLM_5_3_Flash ||
    model === Model.GLM_5_2 ||
    model === Model.Qwen3_8_Flash_Next ||
    model === Model.MiniMax_M3 ||
    model === Model.DeepSeek_V4_Pro
    ? 'agentx'
    : 'single_turn_8k1k';
}

/**
 * Which scenarios each model is shown under, curated rather than derived: a
 * model can hold rows for a scenario the overview does not want to headline
 * for it, so presence of data alone must not add a row. Models listed with
 * both get one matrix row each, in OVERVIEW_SCENARIOS order.
 */
const OVERVIEW_MODEL_SCENARIOS: Partial<Record<Model, readonly OverviewScenario[]>> = {
  // Ergo entered the fleet on AgentX only (first sweep 2026-12-11, InferenceX#5545).
  [Model.Ergo]: ['agentx'],
  // M4's preview results are AgentX only.
  [Model.MiniMax_M4]: ['agentx'],
  // GLM-5.4 recipes are AgentX only (InferenceX#5977, #5978, #5980).
  [Model.GLM_5_4]: ['agentx'],
  [Model.GLM_5_3_Flash]: ['agentx'],
  [Model.Muse_Spark_Open]: ['agentx'],
  // DeepSeek V4 Pro's single-turn 8k1k sweep ran for the last time on
  // 2026-09-08 (InferenceX#2728, MODELS.md Deprecation Notice). Historical
  // 8K/1K rows stay queryable, but the matrix must not keep a fixed-sequence
  // row that will never refresh; AgentX is the model's only active scenario.
  [Model.DeepSeek_V4_Pro]: ['agentx'],
  // MiniMax M3's single-turn 8k1k sweep was retired on 2026-08-04
  // (InferenceX#2493, MODELS.md), so the matrix must not keep a fixed-sequence
  // row that will never refresh; AgentX is the model's only active scenario.
  [Model.MiniMax_M3]: ['agentx'],
  // M3.1 Flash entered the fleet on AgentX only (first sweep 2026-10-23,
  // InferenceX#4426, B200 agentic traces); no 8K/1K sweep exists.
  [Model.MiniMax_M3_1_Flash]: ['agentx'],
  [Model.Qwen3_5]: ['single_turn_8k1k', 'agentx'],
  [Model.Kimi_K3]: ['agentx'],
  // K3.1 Pro entered the fleet on AgentX only (first sweep 2026-11-04,
  // InferenceX#4803, B300 agentic traces); no 8K/1K sweep exists.
  [Model.Kimi_K3_1_Pro]: ['agentx'],
  [Model.GLM_5_2]: ['agentx'],
  [Model.Qwen3_8_Flash_Next]: ['agentx'],
  // V4.1 Flash entered the fleet on AgentX only (first sweep 2026-09-10,
  // InferenceX#2961, GB300 agentic traces); no 8K/1K sweep exists yet.
  [Model.DeepSeek_V4_1_Flash]: ['agentx'],
};

/** The scenarios this model gets a row for. Unlisted models keep the single
 *  data-derived scenario, so a new model renders one row until curated. */
export function overviewScenariosForModel(
  model: Model,
  rows: readonly BenchmarkRow[] = [],
): OverviewScenario[] {
  const curated = OVERVIEW_MODEL_SCENARIOS[model];
  return curated === undefined
    ? [overviewScenarioForModel(model, rows)]
    : // Normalized through OVERVIEW_SCENARIOS so row order stays single-turn
      // first however an entry above happens to be written.
      OVERVIEW_SCENARIOS.filter((scenario) => curated.includes(scenario));
}

/**
 * The single scenario a stat-led SEO surface quotes for a model: the first
 * curated scenario that actually has rows, then the first curated scenario.
 * Keeps /run and /rankings from headlining a workload the overview matrix
 * does not show for the model (Kimi K3 and GLM 5.2 stay on AgentX even when
 * single-turn rows exist).
 */
export function overviewHeadlineScenarioForModel(
  model: Model,
  rows: readonly BenchmarkRow[] = [],
): OverviewScenario {
  const scenarios = overviewScenariosForModel(model, rows);
  return (
    scenarios.find((scenario) => rows.some((row) => overviewScenarioOfRow(row) === scenario)) ??
    scenarios[0]
  );
}

function overviewEngineRows(
  rows: readonly BenchmarkRow[],
  engineScope: OverviewEngineScope,
): BenchmarkRow[] {
  if (engineScope === 'all') return [...rows];
  return rows.filter((row) => {
    const family = frameworkFamily(row.framework);
    return family === 'vllm' || family === 'sglang';
  });
}

export function overviewScenarioRows(
  model: Model,
  scenario: OverviewScenario,
  rows: readonly BenchmarkRow[],
): BenchmarkRow[] {
  if (scenario === 'agentx') {
    const nonStandardized = modelDrafterVariants(model).filter((v) => v.nonStandardized);
    return rows.filter(
      (row) =>
        row.benchmark_type === 'agentic_traces' &&
        !nonStandardized.some((v) => drafterVariantClaims(v, row.spec_method, row.framework)),
    );
  }
  return rows.filter(
    (row) =>
      row.benchmark_type === 'single_turn' &&
      row.isl === OVERVIEW_WORKLOAD.isl &&
      row.osl === OVERVIEW_WORKLOAD.osl,
  );
}

export type OverviewServingSeriesRow = Pick<
  BenchmarkRow,
  'model' | 'hardware' | 'framework' | 'spec_method' | 'precision' | 'disagg' | 'is_multinode'
> & {
  offload_mode?: string | null;
  benchmark_type?: string;
  metrics?: Readonly<Record<string, unknown>>;
};

/** Stable identity for one Overview serving envelope across topology points: on AgentX the
 *  complete curve, as `benchmark_curve_scope` defines it in SQL. */
export function overviewServingSeriesKey(row: OverviewServingSeriesRow): string {
  const agentic = row.benchmark_type === 'agentic_traces';
  // Pools on two different chips are a different deployment from the same hardware on
  // one, and from another chip pairing. Only such rows carry the two keys.
  const { prefill_hw: prefillHw, decode_hw: decodeHw } = row.metrics ?? {};
  const mixed = typeof prefillHw === 'string' && typeof decodeHw === 'string';
  return JSON.stringify([
    row.model,
    row.hardware,
    row.framework,
    agentic ? agentxDrafterGraph(row) : row.spec_method,
    row.precision,
    ...(agentic ? [] : [row.disagg, row.is_multinode, row.offload_mode ?? 'off']),
    ...(mixed ? [prefillHw, decodeHw] : []),
  ]);
}

/** Chart-equivalent serving series: topology variants are points on one curve. */
function buildConfigs(
  model: Model,
  scenario: OverviewScenario,
  scenarioRows: readonly BenchmarkRow[],
  tiers: readonly number[] = OVERVIEW_TIERS,
): OverviewConfigResult[] {
  const rowsByConfig = new Map<string, BenchmarkRow[]>();
  for (const row of scenarioRows) {
    if (!OVERVIEW_PRECISIONS.includes(row.precision)) continue;
    const key = overviewServingSeriesKey(row);
    const configRows = rowsByConfig.get(key);
    if (configRows) configRows.push(row);
    else rowsByConfig.set(key, [row]);
  }

  const configs: OverviewConfigResult[] = [];
  for (const [key, configRows] of rowsByConfig) {
    const latestDate = configRows.reduce(
      (latest, row) => (benchmarkCurveDate(row) > latest ? benchmarkCurveDate(row) : latest),
      benchmarkCurveDate(configRows[0]),
    );
    let latestRows = configRows.filter((row) => benchmarkCurveDate(row) === latestDate);
    if (
      scenario === 'agentx' &&
      latestRows.some((row) => benchmarkCurveWorkflowRunId(row) !== undefined)
    ) {
      const winningRow = latestRows.reduce((winner, row) => {
        const startedAt = benchmarkCurveRunStartedAt(row) ?? '';
        const winnerStartedAt = benchmarkCurveRunStartedAt(winner) ?? '';
        if (startedAt !== winnerStartedAt) return startedAt > winnerStartedAt ? row : winner;
        return (benchmarkCurveWorkflowRunId(row) ?? Number.NEGATIVE_INFINITY) >
          (benchmarkCurveWorkflowRunId(winner) ?? Number.NEGATIVE_INFINITY)
          ? row
          : winner;
      });
      latestRows = latestRows.filter(
        (row) => benchmarkCurveWorkflowRunId(row) === benchmarkCurveWorkflowRunId(winningRow),
      );
    }
    const config = buildConfigResult(
      model,
      scenario,
      latestRows[0].precision,
      key,
      latestRows,
      tiers,
    );
    if (config) configs.push(config);
  }
  return configs;
}

interface ConfigTierRead extends OverviewTierRead {
  config: OverviewConfigView;
}

function readConfigAtTier(config: OverviewConfigResult, tier: number): ConfigTierRead {
  const { tierValues, ...series } = config;
  const { disagg, isMultinode, ...read } = tierValues.find((value) => value.tier === tier)!;
  return { ...read, config: { ...series, disagg, isMultinode } };
}

/** In-range reads only: a clamped or unreachable read remains a coverage gap. */
const isInRangeTierRead = <T extends OverviewTierRead>(read: T): read is T & { value: number } =>
  read.value !== null && read.boundary === 'interpolated';

export function overviewTierEvidenceDate(read: OverviewTierRead): string | null {
  return read.evidenceDate?.to ?? read.config?.latestDate ?? null;
}

function readFreshness(read: ConfigTierRead): string {
  return overviewTierEvidenceDate(read) ?? read.config.latestDate;
}

function compareTierReads(a: ConfigTierRead, b: ConfigTierRead): number {
  return (
    (b.value ?? -1) - (a.value ?? -1) ||
    readFreshness(b).localeCompare(readFreshness(a)) ||
    b.config.latestDate.localeCompare(a.config.latestDate) ||
    a.config.key.localeCompare(b.config.key)
  );
}

function nullTierRead(tier: number): OverviewTierRead {
  return {
    tier,
    value: null,
    boundary: null,
    estimated: false,
    evidenceDate: null,
    evidenceTopologies: [],
    config: null,
  };
}

function nonComparableAsMissing(
  read: OverviewTierRead | undefined,
  tier: number,
): OverviewTierRead {
  if (read === undefined) return nullTierRead(tier);
  return isInRangeTierRead(read)
    ? read
    : {
        ...read,
        value: null,
        estimated: false,
        evidenceDate: null,
        evidenceTopologies: [],
      };
}

function configPriorityIndex(config: OverviewConfigView): number {
  return OVERVIEW_SLICE_PRIORITY.findIndex(
    ({ speculative, precision }) =>
      speculative === isSpeculativeDecode(config.specMethod) && precision === config.precision,
  );
}

function selectPlatformRead(
  configs: readonly OverviewConfigResult[],
  tier: number,
): OverviewTierRead {
  const reads = configs.map((config) => readConfigAtTier(config, tier));

  const serving: ConfigTierRead[] = [];
  for (const priority of OVERVIEW_SLICE_PRIORITY) {
    const slice = reads.filter(
      (read) =>
        read.value !== null &&
        read.config.precision === priority.precision &&
        isSpeculativeDecode(read.config.specMethod) === priority.speculative,
    );
    serving.push(...slice);
    // A series measured only above the tier never qualifies a chip, but it does beat a slower one.
    if (slice.some(isInRangeTierRead)) return serving.toSorted(compareTierReads)[0];
  }

  const bestMissingRead = reads.toSorted(
    (a, b) =>
      configPriorityIndex(a.config) - configPriorityIndex(b.config) || compareTierReads(a, b),
  )[0];
  return bestMissingRead ? nonComparableAsMissing(bestMissingRead, tier) : nullTierRead(tier);
}

export interface OverviewCubeRead extends Omit<OverviewTierRead, 'tier' | 'config'> {
  config: number | null;
  missingReason: OverviewMissingReason | null;
}

export interface OverviewCubePlatform {
  hardware: OverviewReferenceHardware;
  configs: OverviewConfigView[];
  reads: OverviewCubeRead[];
}

export interface OverviewCubeRow {
  model: Model;
  modelLabel: string;
  category: CategoryTag;
  scenario: OverviewScenario;
  platforms: OverviewCubePlatform[];
}

export interface OverviewCube {
  engineScope: OverviewEngineScope;
  modelScope: OverviewModelScope;
  rows: OverviewCubeRow[];
  history: { window: OverviewHistoricalWindow; baseline: OverviewCubeRow[] } | null;
}

function missingReasonForPlatform(
  hardwareRows: readonly BenchmarkRow[],
  configs: readonly OverviewConfigResult[],
  read: OverviewTierRead,
  tier: number,
): OverviewMissingReason | null {
  if (read.value !== null) return null;
  if (hardwareRows.length === 0) return 'no_scenario_data';
  if (!hardwareRows.some((row) => OVERVIEW_PRECISIONS.includes(row.precision))) {
    return 'int4_bf16_only';
  }
  if (configs.length === 0) return 'no_scenario_data';
  // `cannot reach` is a claim about the whole platform, so it holds only when
  // under-swept stack downgrades the gap to a missing exact read.
  return configs.every((config) => readConfigAtTier(config, tier).boundary === 'unreachable')
    ? 'cannot_reach_at_tier'
    : 'no_exact_at_tier';
}

/**
 * The overview's cost contract:
 *
 *   $ / 1M total tokens = HW_REGISTRY.costh × 1,000,000
 *                       ÷ (total tok/s per deployed GPU × 3,600)
 *
 * `costh` is the owning-at-large-hyperscaler-volume $/GPU/hr tier (not retail
 * `costr`), and the denominator counts TOTAL (input + output) tokens over
 * every deployed GPU — prefill + decode for disaggregated serving.
 */
/**
 * Owning $/GPU/hr behind a tier read. A series with mixed-hardware points prices the
 * read by the points that back it: one point's average chip on a measured point, the
 * mean of the two bracketing points when the read is estimated between them. Any other
 * read uses the hardware's own rate (undefined).
 */
export function overviewReadCostPerGpuHour(
  config: Pick<OverviewConfigResult, 'hardware' | 'costPerGpuHourByTopology'> | null | undefined,
  evidenceTopologies: readonly string[],
  tier: 'costh' | 'costr' = 'costh',
): number | undefined {
  const byTopology = config?.costPerGpuHourByTopology;
  if (!config || !byTopology || evidenceTopologies.length === 0) return undefined;
  const own = getGpuSpecs(config.hardware)[tier];
  const rates = evidenceTopologies.map((topology) => byTopology[topology]?.[tier] ?? own);
  return rates.every((rate) => rate > 0)
    ? rates.reduce((sum, rate) => sum + rate, 0) / rates.length
    : 0;
}

export function overviewCostPerMtok(
  hardware: string,
  totalTputPerGpu: number | null,
  /** A mixed-hardware read's own rate; defaults to the hardware's. */
  costPerGpuHour: number = getGpuSpecs(hardware).costh,
): number | null {
  if (totalTputPerGpu === null || totalTputPerGpu <= 0) return null;
  if (costPerGpuHour <= 0) return null;
  return (costPerGpuHour * 1_000_000) / (totalTputPerGpu * 3600);
}

/**
 * Removes the deployment from a withheld model's read. The key keeps the parts that identify
 * an AgentX curve, so the chart opened from the overview still finds its rows.
 */
function withoutReadLayout(read: OverviewTierRead): OverviewTierRead {
  if (read.config === null) return { ...read, evidenceTopologies: [] };
  const { costPerGpuHourByTopology: _rates, ...config } = read.config;
  return {
    ...read,
    evidenceTopologies: [],
    config: {
      ...config,
      key: JSON.stringify(JSON.parse(config.key).slice(0, 5)),
      hwKey: buildAvailabilityHwKey(
        config.hardware,
        config.framework,
        config.specMethod,
        false,
        'agentic_traces',
      ),
      disagg: null,
      isMultinode: null,
    },
  };
}

function sliceOverviewRow(
  row: OverviewCubeRow,
  tier: number,
  referenceHardware: OverviewReferenceHardware,
  tiers: readonly number[] = OVERVIEW_TIERS,
): OverviewModelSummary {
  const tierIndex = tiers.indexOf(tier);
  const withheld = withholdsLayout(row.model);
  const platforms = row.platforms.map((platform) => {
    const cubeRead = platform.reads[tierIndex];
    const config = cubeRead.config === null ? null : platform.configs[cubeRead.config];
    const read: OverviewTierRead = {
      tier,
      value: cubeRead.value,
      boundary: cubeRead.boundary,
      estimated: cubeRead.estimated,
      evidenceDate: cubeRead.evidenceDate,
      evidenceTopologies: cubeRead.evidenceTopologies,
      config,
    };
    return {
      hardware: platform.hardware,
      hardwareLabel: overviewHardwareLabel(platform.hardware, row.model),
      precision: config?.precision ?? null,
      read: withheld ? withoutReadLayout(read) : read,
      missingReason: cubeRead.missingReason,
      costPerMtok: overviewCostPerMtok(
        platform.hardware,
        cubeRead.value,
        overviewReadCostPerGpuHour(config, cubeRead.evidenceTopologies),
      ),
    };
  });

  const referenceCost =
    platforms.find((platform) => platform.hardware === referenceHardware)?.costPerMtok ?? null;
  return {
    model: row.model,
    modelLabel: row.modelLabel,
    category: row.category,
    scenario: row.scenario,
    platforms: platforms.map((platform) => ({
      ...platform,
      costVsReferencePct:
        platform.hardware === referenceHardware ||
        referenceCost === null ||
        platform.costPerMtok === null
          ? null
          : platform.costPerMtok / referenceCost - 1,
      historicalComparison: null,
    })),
  };
}

function topologyEvidence(row: BenchmarkRow): string | undefined {
  return row.disagg && row.num_prefill_gpu > 0 && row.num_decode_gpu > 0
    ? `${row.num_prefill_gpu}P+${row.num_decode_gpu}D`
    : undefined;
}

/** Tier reads where a tier between a curve's slowest run and its frontier counts as in range. */
function readMeasuredTiers(
  points: readonly TcoTierPoint[],
  tiers: readonly number[],
): TcoTierRead[] {
  const slowest = lowestMeasured(
    points,
    (point) => point.interactivity,
    (point) => point.throughput,
  );
  return computeTierReads(points, tiers).map((read) =>
    read.boundary === 'clamped_low' && read.tier >= slowest
      ? { ...read, boundary: 'interpolated' }
      : read,
  );
}

interface OverviewAgenticTierPoint extends TcoTierPoint {
  e2eLatency: number;
}

/** AgentX: the tier axis stays P90 interactivity (the chart's SLA contract);
 *  the throughput read at the tier is total tok/s per deployed GPU. The stored
 *  `tput_per_gpu` already divides total throughput by every deployed GPU
 *  (prefill + decode for disaggregated serving), so it is read as is. */
function buildAgenticTierReads(
  rows: readonly BenchmarkRow[],
  tiers: readonly number[],
): TcoTierRead[] {
  const points = rows.flatMap((row, index): OverviewAgenticTierPoint[] => {
    const entry = rowToAggDataEntry(row);
    const interactivity = entry.p90_intvty;
    const e2eLatency = entry.p90_e2el;
    const totalThroughput = entry.tput_per_gpu;
    if (
      !Number.isFinite(interactivity) ||
      interactivity <= 0 ||
      !Number.isFinite(e2eLatency) ||
      e2eLatency <= 0 ||
      !Number.isFinite(totalThroughput) ||
      totalThroughput <= 0
    ) {
      return [];
    }
    return [
      {
        interactivity,
        e2eLatency,
        throughput: totalThroughput,
        date: benchmarkCurveDate(row),
        evidenceLabel: String(index),
      },
    ];
  });
  return readMeasuredTiers(points, tiers);
}

/** Single-turn 8K/1K: frontier points at the chart's stored interactivity,
 *  valued in total (input + output) tok/s per DEPLOYED GPU, which is the stored
 *  `tput_per_gpu` as is. Rows without a
 *  usable total-throughput metric are dropped — the overview cannot price
 *  them, so they must not shape the frontier either. */
function buildSingleTurnTierReads(
  rows: readonly BenchmarkRow[],
  tiers: readonly number[],
): TcoTierRead[] {
  const points = rows.flatMap((row, index): TcoTierPoint[] => {
    const interactivity = singleTurnInteractivity(row.metrics);
    const totalTput = row.metrics.tput_per_gpu;
    if (interactivity === undefined || !Number.isFinite(totalTput) || totalTput <= 0) return [];
    return [
      {
        interactivity,
        throughput: totalTput,
        date: benchmarkCurveDate(row),
        evidenceLabel: String(index),
      },
    ];
  });
  return readMeasuredTiers(points, tiers);
}

function buildConfigResult(
  model: Model,
  scenario: OverviewScenario,
  precision: string,
  key: string,
  rows: BenchmarkRow[],
  tiers: readonly number[],
): OverviewConfigResult | null {
  const feed =
    scenario === 'agentx'
      ? buildAgenticTierReads(rows, tiers)
      : buildSingleTurnTierReads(rows, tiers);
  if (feed.length === 0) return null;

  const first = rows[0];
  const { hardware, framework } = first;
  const specMethods = [...new Set(rows.map((row) => row.spec_method))];
  const specMethod = specMethods.length === 1 ? specMethods[0] : 'mixed';
  const specLabel =
    specMethod === 'mixed'
      ? specMethods
          .map((method) =>
            method === 'none' || method === '' ? 'STP' : resolveFrameworkPartLabel(model, method),
          )
          .join(' + ')
      : resolveFrameworkPartLabel(model, specMethod);
  const sourceRunUrls = [
    ...new Set(rows.flatMap((row) => (row.run_url === null ? [] : [row.run_url]))),
  ].toSorted();
  const mixedRates: Record<string, { costh: number; costr: number }> = {};
  for (const row of rows) {
    const pools = benchmarkRowPoolHardware(row);
    const topology = topologyEvidence(row);
    if (topology === undefined || !mixedPoolHardware(pools)) continue;
    const { costh, costr } = poolGpuSpecs(pools, getGpuSpecs(row.hardware)).total;
    mixedRates[topology] = { costh, costr };
  }
  const drafter = modelDrafterVariants(model).find((v) =>
    drafterVariantClaims(v, specMethod, framework),
  )?.id;
  return {
    ...(Object.keys(mixedRates).length > 0 ? { costPerGpuHourByTopology: mixedRates } : {}),
    ...(drafter === undefined ? {} : { drafter }),
    key,
    dbModel: first.model,
    hardware,
    hwKey: buildAvailabilityHwKey(
      hardware,
      framework,
      specMethod,
      first.disagg,
      scenario === 'agentx' ? 'agentic_traces' : 'single_turn',
    ),
    framework,
    frameworkLabel: resolveFrameworkPartLabel(model, framework),
    specMethod,
    specLabel,
    precision,
    sourceRunUrls,
    tierValues: feed.map((row) => {
      const value =
        row.boundary === 'unreachable' && row.throughput_per_gpu === 0
          ? null
          : row.throughput_per_gpu;
      const evidence = row.evidence_labels?.map((index) => rows[Number(index)]) ?? rows;
      const topologies = evidence.map(topologyEvidence);
      return {
        tier: row.tier,
        value,
        boundary: row.boundary,
        estimated: value !== null && row.is_interpolated,
        evidenceDate: value === null ? null : row.evidence_date,
        evidenceTopologies:
          value === null || topologies.includes(undefined)
            ? []
            : [...new Set(topologies as string[])],
        disagg: evidence.some((point) => point.disagg),
        isMultinode: evidence.some((point) => point.is_multinode),
      };
    }),
    latestDate: feed[0].latest_date,
  };
}

function buildOverviewCubeRow(
  model: Model,
  rows: readonly BenchmarkRow[],
  engineScope: OverviewEngineScope,
  scenario: OverviewScenario,
  tiers: readonly number[] = OVERVIEW_TIERS,
  /** Limits each read to series drawn on the same drafter graph as this row's read. */
  comparedWith?: OverviewCubeRow,
): OverviewCubeRow {
  const scenarioRows = overviewScenarioRows(model, scenario, overviewEngineRows(rows, engineScope));
  return {
    model,
    modelLabel: getModelLabel(model),
    category: getModelCategory(model),
    scenario,
    platforms: OVERVIEW_HARDWARE.map((hardware, platformIndex) => {
      const hardwareRows = scenarioRows.filter((row) => row.hardware === hardware);
      const configs = buildConfigs(model, scenario, hardwareRows, tiers);
      const compared = comparedWith?.platforms[platformIndex];
      const selected: OverviewConfigView[] = [];
      const reads = tiers.map((tier, tierIndex): OverviewCubeRead => {
        const drafter = compared?.configs[compared.reads[tierIndex].config ?? -1]?.drafter;
        const read = selectPlatformRead(
          drafter === undefined
            ? configs
            : configs.filter((config) => (config.drafter ?? drafter) === drafter),
          tier,
        );
        let index = selected.findIndex(
          (view) =>
            view.key === read.config?.key &&
            view.disagg === read.config.disagg &&
            view.isMultinode === read.config.isMultinode,
        );
        if (read.config !== null && index === -1) index = selected.push(read.config) - 1;
        return {
          value: read.value,
          boundary: read.boundary,
          estimated: read.estimated,
          evidenceDate: read.evidenceDate,
          evidenceTopologies: read.evidenceTopologies,
          config: read.config === null ? null : index,
          missingReason: missingReasonForPlatform(hardwareRows, configs, read, tier),
        };
      });
      return { hardware, configs: selected, reads };
    }),
  };
}

export function buildOverviewModelSummary(
  model: Model,
  rows: BenchmarkRow[],
  tier: OverviewTier = OVERVIEW_PRIMARY_TIER,
  engineScope: OverviewEngineScope = 'community',
  scenario: OverviewScenario = overviewScenarioForModel(model, rows),
  referenceHardware: OverviewReferenceHardware = OVERVIEW_DEFAULT_REFERENCE_HARDWARE,
): OverviewModelSummary {
  return sliceOverviewRow(
    buildOverviewCubeRow(model, rows, engineScope, scenario),
    tier,
    referenceHardware,
  );
}

export function buildOverviewModelSummaries(
  model: Model,
  rows: BenchmarkRow[],
  tiers: readonly number[],
  engineScope: OverviewEngineScope,
  scenario: OverviewScenario,
): OverviewModelSummary[] {
  const row = buildOverviewCubeRow(model, rows, engineScope, scenario, tiers);
  return tiers.map((tier) =>
    sliceOverviewRow(row, tier, OVERVIEW_DEFAULT_REFERENCE_HARDWARE, tiers),
  );
}

/**
 * Tier reads for one hardware SKU without the OVERVIEW_HARDWARE restriction.
 * Same config building and read selection as the overview matrix, so a /run
 * page for H100-class hardware quotes the number the overview would show if
 * its matrix listed that SKU.
 */
export function overviewHardwareTierReader(
  model: Model,
  rows: BenchmarkRow[],
  scenario: OverviewScenario = overviewScenarioForModel(model, rows),
  engineScope: OverviewEngineScope = 'community',
): (
  hardware: string,
  tier: OverviewTier,
) => { read: OverviewTierRead; costPerMtok: number | null } {
  const scopedRows = overviewEngineRows(rows, engineScope);
  const scenarioRows = overviewScenarioRows(model, scenario, scopedRows);
  const configs = buildConfigs(model, scenario, scenarioRows);
  return (hardware, tier) => {
    const read = selectPlatformRead(
      configs.filter((config) => config.hardware === hardware),
      tier,
    );
    return {
      read,
      costPerMtok: overviewCostPerMtok(
        hardware,
        read.value,
        overviewReadCostPerGpuHour(read.config, read.evidenceTopologies),
      ),
    };
  };
}

const overviewCategoryRank = (category: CategoryTag): number =>
  category === 'default' ? 0 : category === 'maintenance' ? 1 : 2;
const overviewScenarioRank = (scenario: OverviewScenario): number =>
  OVERVIEW_SCENARIO_ROW_ORDER.indexOf(scenario);

/** Category bands stay in place (defaults, then maintenance, then deprecated)
 *  while AgentX rows lead within each band — 8K/1K rows follow — and each
 *  (band, scenario) group keeps MODEL_REGISTRY declaration order. The sort is
 *  stable, so ties never shuffle. */
function sortOverviewSummaries<T extends Pick<OverviewModelSummary, 'category' | 'scenario'>>(
  summaries: T[],
): T[] {
  return summaries.toSorted(
    (a, b) =>
      overviewCategoryRank(a.category) - overviewCategoryRank(b.category) ||
      overviewScenarioRank(a.scenario) - overviewScenarioRank(b.scenario),
  );
}

/** DEFAULT_MODELS fixes the row order within each (category, scenario) group,
 *  AgentX rows sit above 8K/1K rows (see sortOverviewSummaries), and a model
 *  benchmarked on both scenarios contributes one row per scenario; a rowless
 *  model still renders all platforms with missing reasons. Live and fixture
 *  paths both feed this. Scenario presence reads the unscoped rows so switching
 *  the engine scope changes cell contents, never the shape of the matrix. */
function buildOverviewCubeRows(
  rowsByModel: Record<string, BenchmarkRow[]>,
  engineScope: OverviewEngineScope,
  modelScope: OverviewModelScope,
  comparedWith: readonly OverviewCubeRow[] = [],
): OverviewCubeRow[] {
  return sortOverviewSummaries(
    overviewModelsForScope(modelScope).flatMap((model) => {
      const rows = rowsByModel[model] ?? [];
      return overviewScenariosForModel(model, rows).map((scenario) =>
        buildOverviewCubeRow(
          model,
          rows,
          engineScope,
          scenario,
          OVERVIEW_TIERS,
          comparedWith.find((row) => row.model === model && row.scenario === scenario),
        ),
      );
    }),
  );
}

export function buildOverviewCube(
  rowsByModel: Record<string, BenchmarkRow[]>,
  engineScope: OverviewEngineScope = 'community',
  modelScope: OverviewModelScope = OVERVIEW_DEFAULT_MODEL_SCOPE,
): OverviewCube {
  return {
    engineScope,
    modelScope,
    rows: buildOverviewCubeRows(rowsByModel, engineScope, modelScope),
    history: null,
  };
}

export function buildOverviewHistoricalCube(
  currentRowsByModel: Record<string, BenchmarkRow[]>,
  baselineRowsByModel: Record<string, BenchmarkRow[]>,
  window: OverviewHistoricalWindow,
  engineScope: OverviewEngineScope = 'community',
  modelScope: OverviewModelScope = OVERVIEW_DEFAULT_MODEL_SCOPE,
): OverviewCube {
  const rows = buildOverviewCubeRows(currentRowsByModel, engineScope, modelScope);
  return {
    engineScope,
    modelScope,
    rows,
    history: {
      window,
      baseline: buildOverviewCubeRows(baselineRowsByModel, engineScope, modelScope, rows),
    },
  };
}

export function assembleOverviewPageData(
  rowsByModel: Record<string, BenchmarkRow[]>,
  tier: OverviewTier = OVERVIEW_PRIMARY_TIER,
  engineScope: OverviewEngineScope = 'community',
  referenceHardware: OverviewReferenceHardware = OVERVIEW_DEFAULT_REFERENCE_HARDWARE,
  modelScope: OverviewModelScope = OVERVIEW_DEFAULT_MODEL_SCOPE,
): OverviewPageData {
  return sliceOverviewCube(
    buildOverviewCube(rowsByModel, engineScope, modelScope),
    tier,
    referenceHardware,
  );
}

/** A row earns its place in the 30-day matrix when at least one platform has a
 *  baseline to compare against. `comparable` is the only status carrying a
 *  `costDeltaPct`, so it is the same predicate the cells render from. */
export function overviewRowHasHistoricalChange(model: OverviewModelSummary): boolean {
  return model.platforms.some((platform) => platform.historicalComparison?.status === 'comparable');
}

/**
 * Counts the rows that did not move, and narrows the matrix to the ones that
 * did when the reader opted in.
 *
 * Hardware mode passes straight through. So does a window in which nothing is
 * comparable — filtering to nothing tells the reader less than the unfiltered
 * matrix, and the empty state is indistinguishable from a data outage.
 *
 * Note: an unchanged row is not an empty row. It routinely carries current
 * costs that exist nowhere else on the page — on the live site Kimi K3's only
 * row has no 30-day baseline yet still prices three platforms. That is why
 * narrowing is opt-in rather than the default.
 */
export function applyOverviewRowScope(
  data: OverviewPageData,
  rowScope: OverviewRowScope,
): OverviewPageData {
  // Hardware mode filters on its own terms, but the reader's answer here is
  // still carried so a tab switch can restore it. Only the count is zeroed:
  // there is no control to label while this mode is off screen.
  if (data.comparisonMode === 'hardware') {
    return { ...data, rowScope, unchangedRowCount: 0 };
  }

  const changed = data.models.filter(overviewRowHasHistoricalChange);
  const unchangedRowCount = data.models.length - changed.length;
  if (changed.length === 0 || unchangedRowCount === 0) {
    return { ...data, rowScope: 'all', unchangedRowCount: 0 };
  }

  return rowScope === 'changed'
    ? { ...data, models: changed, rowScope: 'changed', unchangedRowCount }
    : { ...data, rowScope: 'all', unchangedRowCount };
}

/** A row earns its place in the hardware matrix as soon as one platform quotes
 *  a cost. One price is still a fact about the row; zero prices is a row of
 *  dashes saying only that nothing was measured. */
export function overviewRowHasAnyCost(model: OverviewModelSummary): boolean {
  return model.platforms.some((platform) => platform.costPerMtok !== null);
}

/**
 * The hardware-mode counterpart of {@link applyOverviewRowScope}: counts the
 * rows that price nothing, and drops them when the reader opts in.
 *
 * History mode passes straight through, as does a matrix where every row is
 * empty — filtering to nothing would read as an outage rather than a filter.
 */
export function applyOverviewHardwareRowScope(
  data: OverviewPageData,
  hardwareRowScope: OverviewHardwareRowScope,
): OverviewPageData {
  // Carried rather than cleared, for the same reason as the history scope.
  if (data.comparisonMode !== 'hardware') {
    return { ...data, hardwareRowScope, emptyRowCount: 0 };
  }

  const priced = data.models.filter(overviewRowHasAnyCost);
  const emptyRowCount = data.models.length - priced.length;
  if (priced.length === 0 || emptyRowCount === 0) {
    return { ...data, hardwareRowScope: 'all', emptyRowCount: 0 };
  }

  return hardwareRowScope === 'priced'
    ? { ...data, models: priced, hardwareRowScope: 'priced', emptyRowCount }
    : { ...data, hardwareRowScope: 'all', emptyRowCount };
}

function overviewPlatformKey(
  model: OverviewModelSummary,
  platform: OverviewPlatformResult,
): string {
  return `${model.model}|${model.scenario}|${platform.hardware}`;
}

export function sliceOverviewCube(
  cube: OverviewCube,
  tier: OverviewTier,
  referenceHardware: OverviewReferenceHardware,
): OverviewPageData {
  const current: OverviewPageData = {
    models: cube.rows.map((row) => sliceOverviewRow(row, tier, referenceHardware)),
    tier,
    engineScope: cube.engineScope,
    comparisonMode: 'hardware',
    referenceHardware,
    modelScope: cube.modelScope,
    rowScope: 'all',
    hardwareRowScope: 'all',
    unchangedRowCount: 0,
    emptyRowCount: 0,
    historicalWindow: null,
  };
  if (cube.history === null) return current;

  const { window } = cube.history;
  const baselineByKey = new Map(
    cube.history.baseline.flatMap((row) => {
      const model = sliceOverviewRow(row, tier, referenceHardware);
      return model.platforms.map(
        (platform) => [overviewPlatformKey(model, platform), platform] as const,
      );
    }),
  );

  return {
    ...current,
    comparisonMode: window.key,
    historicalWindow: window,
    models: current.models.map((model) => ({
      ...model,
      platforms: model.platforms.map((platform) => {
        if (platform.costPerMtok === null) return platform;

        const previous = baselineByKey.get(overviewPlatformKey(model, platform));
        const currentDate = overviewTierEvidenceDate(platform.read);
        if (currentDate === null || currentDate <= window.targetDate) {
          return {
            ...platform,
            historicalComparison: {
              status: 'no_newer_result',
              baselineCostPerMtok: previous?.costPerMtok ?? null,
              costDeltaPct: null,
              baselineDate: previous === undefined ? null : overviewTierEvidenceDate(previous.read),
              baselineConfig: previous?.read.config ?? null,
            },
          };
        }

        if (previous === undefined || previous.costPerMtok === null) {
          return {
            ...platform,
            historicalComparison: {
              status: 'no_baseline',
              baselineCostPerMtok: null,
              costDeltaPct: null,
              baselineDate: null,
              baselineConfig: null,
            },
          };
        }

        return {
          ...platform,
          historicalComparison: {
            status: 'comparable',
            baselineCostPerMtok: previous.costPerMtok,
            costDeltaPct: platform.costPerMtok / previous.costPerMtok - 1,
            baselineDate: overviewTierEvidenceDate(previous.read),
            baselineConfig: previous.read.config,
          },
        };
      }),
    })),
  };
}

export function assembleOverviewHistoricalPageData(
  currentRowsByModel: Record<string, BenchmarkRow[]>,
  baselineRowsByModel: Record<string, BenchmarkRow[]>,
  window: OverviewHistoricalWindow,
  tier: OverviewTier = OVERVIEW_PRIMARY_TIER,
  engineScope: OverviewEngineScope = 'community',
  referenceHardware: OverviewReferenceHardware = OVERVIEW_DEFAULT_REFERENCE_HARDWARE,
  modelScope: OverviewModelScope = OVERVIEW_DEFAULT_MODEL_SCOPE,
): OverviewPageData {
  return sliceOverviewCube(
    buildOverviewHistoricalCube(
      currentRowsByModel,
      baselineRowsByModel,
      window,
      engineScope,
      modelScope,
    ),
    tier,
    referenceHardware,
  );
}
