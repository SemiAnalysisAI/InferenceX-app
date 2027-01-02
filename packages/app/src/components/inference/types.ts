import type React from 'react';
import type { PowerAudit, WorkerPower } from '@semianalysisai/inferencex-db/queries/benchmarks';

import type { HardwareEntry } from '@/lib/catalog/constants';
import type { D3ChartHandle } from '@/lib/d3-chart/D3Chart/types';
import type { ComparisonReadout } from './benchmark/comparison-readout';
import type { ServerCounterStatus } from '@/lib/benchmarks/server-evidence';
import type { Model, Scenario } from '@/lib/catalog/data-mappings';
import type { ActiveTokenEnergy } from '@/lib/power/active-token-energy';
import type { QueryEnergy } from '@/lib/power/query-energy';
import type { PowerTier } from '@/lib/power/power-tier';
import type { SystemPowerEstimate } from '@/lib/power/modeled-system-power';
import type { MetricKey } from './metric-registry';
import type { FixedSequenceStatistic } from './utils/resolveXAxisField';
import type { XAxisMode } from './hooks/chart-data-core';
import type { PowerBasis } from '@/lib/power/power-basis';
import type { TokenBasis } from '@/lib/benchmarks/benchmark-transform';
import type { MemoryBasis } from '@/lib/benchmarks/memory-basis';
import type { ChipBasis } from '@/lib/benchmarks/chip-basis';
import type { FilterChange } from '@/providers/GlobalFilterContext';
import type { PowerXRole } from './powerx/powerx-role';
import type { VideoPowerXXMetric } from '@/lib/power/video-powerx-axis';
import type { VideoWorkloadOption } from '@/lib/power/video-powerx';

export type { WorkerPower };

export type WorkerRole = 'prefill' | 'decode' | 'agg' | 'frontend';

export interface AggDataEntry {
  trendSource?: TrendSource;
  rawMetricKeys?: string[];
  id?: number;
  recipe_fingerprint?: string;
  hw: string;
  mtp?: string;
  hwKey: string;
  physicalChips?: number;
  dp?: number;
  tp: number;
  conc: number;
  model: string;
  framework: string;
  precision: string;
  tput_per_gpu: number;
  output_tput_per_gpu: number;
  input_tput_per_gpu: number;
  mean_ttft: number;
  median_ttft: number;
  std_ttft: number;
  p75_ttft: number;
  p90_ttft: number;
  p95_ttft: number;
  p99_ttft: number;
  'p99.9_ttft': number;
  mean_tpot: number;
  mean_intvty: number;
  mean_tpot_intvty?: number;
  median_tpot: number;
  median_intvty: number;
  std_tpot: number;
  std_intvty: number;
  p75_tpot: number;
  p75_intvty: number;
  p90_tpot: number;
  p90_intvty: number;
  p95_tpot: number;
  p95_intvty: number;
  p99_tpot: number;
  p99_intvty: number;
  'p99.9_tpot': number;
  'p99.9_intvty': number;
  mean_itl: number;
  median_itl: number;
  std_itl: number;
  p75_itl: number;
  p90_itl: number;
  p95_itl: number;
  p99_itl: number;
  'p99.9_itl': number;
  mean_e2el: number;
  median_e2el: number;
  std_e2el: number;
  p75_e2el: number;
  p90_e2el: number;
  p95_e2el: number;
  p99_e2el: number;
  'p99.9_e2el': number;
  p75_e2e_norm_intvty?: number;
  p90_e2e_norm_intvty?: number;
  power_valid?: number;
  power_invalid_reasons?: string[];
  power_audit?: PowerAudit;
  power_metric_schema_version?: number;
  power_tier?: PowerTier;
  avg_power_w?: number;
  idle_avg_power_w?: number;
  p75_power_w?: number;
  p90_power_w?: number;
  modeledSystemPower?: SystemPowerEstimate;
  joules_per_successful_query?: number;
  joules_per_output_token?: number;
  joules_per_total_token?: number;
  /** AgentX only: window GPU energy per uncached prompt plus output token. */
  active_token_energy?: ActiveTokenEnergy;
  /** Median and P90 GPU joules per query, from window energy split by active-token share. */
  query_energy?: QueryEnergy;
  prefill_avg_power_w?: number;
  decode_avg_power_w?: number;
  joules_per_input_token?: number;
  prefill_joules_per_input_token?: number;
  decode_joules_per_output_token?: number;
  avg_temp_c?: number;
  peak_temp_c?: number;
  avg_util_pct?: number;
  avg_mem_used_mb?: number;
  workers?: WorkerPower[];
  disagg: boolean;
  num_prefill_gpu: number;
  num_decode_gpu: number;
  spec_decoding: string;
  ep?: number;
  pp?: number;
  dp_attention?: boolean | string;
  is_multinode?: boolean;
  prefill_tp?: number;
  prefill_ep?: number;
  prefill_pp?: number;
  prefill_dp_attention?: boolean | string;
  prefill_num_workers?: number;
  decode_tp?: number;
  decode_ep?: number;
  decode_pp?: number;
  prefill_dcp_size?: number;
  decode_dcp_size?: number;
  prefill_pcp_size?: number;
  prefill_dwdp_size?: number;
  decode_pcp_size?: number;
  decode_dp_attention?: boolean | string;
  decode_num_workers?: number;
  image?: string;
  date: string;
  actualDate?: string;
  run_url?: string;
  curve_date?: string;
  curve_workflow_run_id?: number;
  benchmark_type?: string;
  /** Set to 'total' when input/output rates were rescaled to every deployment chip. */
  chip_basis?: ChipBasis;
  isl?: number | null;
  osl?: number | null;
  offload_mode?: string;
  kv_offloading?: string;
  /** Declared host DRAM offload pool for the whole deployment, in decimal GB. */
  kv_offload_dram_gb?: number;
  /** Declared NVMe offload pool for the whole deployment, in decimal GB. */
  kv_offload_nvme_gb?: number;
  kv_offload_backend?: string;
  kv_offload_backend_version?: string;
  kv_p2p_transfer?: string;
  router_name?: string;
  router_version?: string;
  spec_algorithm?: string;
  spec_draft_model?: string;
  /** Speculative-decoding acceptance length the run was pinned to (golden AL). */
  spec_acceptance_length?: number;
  /** Chip key of the prefill pool; set only when it differs from the decode pool's. */
  prefill_hw?: string;
  /** Chip key of the decode pool; set only when it differs from the prefill pool's. */
  decode_hw?: string;
  server_gpu_cache_hit_rate?: number;
  server_cache_incomplete?: number;
  server_counter_status?: ServerCounterStatus;
  server_profile_invalid?: 1;
  server_cache_available?: boolean;
  server_cache_tiers_verified?: number;
  server_external_cache_hit_rate?: number;
  server_cpu_cache_hit_rate?: number;
  theoretical_cache_hit_rate?: number;
  num_requests_total?: number;
  num_requests_successful?: number;
  total_prompt_tokens?: number;
  total_generation_tokens?: number;
  client_prompt_tokens?: number;
  client_generation_tokens?: number;
}

type AggDataConflictKeys =
  | 'hwKey'
  | 'dp_attention'
  | 'prefill_dp_attention'
  | 'decode_dp_attention'
  | 'disagg'
  | 'num_prefill_gpu'
  | 'num_decode_gpu';

export interface PointUtilization {
  pct: number;
  multipliers: { gpu: number | null; it: number | null };
  removed: readonly string[];
}

export interface InferenceData extends Partial<Omit<AggDataEntry, AggDataConflictKeys>> {
  x: number;
  y: number;
  roof?: boolean;
  hidden?: boolean;
  isOnNormalizedInteractivityFrontier?: boolean;

  hwKey: string;
  dp_attention?: boolean;
  prefill_dp_attention?: boolean;
  decode_dp_attention?: boolean;
  disagg?: boolean;
  num_prefill_gpu?: number;
  num_decode_gpu?: number;

  date: string;
  tp: number;
  conc: number;
  precision: string;

  tpPerGpu: { y: number; roof: boolean };
  outputTputPerGpu?: { y: number; roof: boolean };
  inputTputPerGpu?: { y: number; roof: boolean };
  tokenRevenuePerGpuHour?: { y: number; roof: boolean };
  tokensPerDollarH?: { y: number; roof: boolean };
  tokensPerDollarR?: { y: number; roof: boolean };
  tpPerMw: { y: number; roof: boolean };
  inputTputPerMw?: { y: number; roof: boolean };
  outputTputPerMw?: { y: number; roof: boolean };
  costh: { y: number; roof: boolean };
  costr: { y: number; roof: boolean };
  costhOutput?: { y: number; roof: boolean };
  costrOutput?: { y: number; roof: boolean };
  costhi: { y: number; roof: boolean };
  costri: { y: number; roof: boolean };
  costUser?: { y: number; roof: boolean };
  outputTokensPerDollarH?: { y: number; roof: boolean };
  outputTokensPerDollarR?: { y: number; roof: boolean };
  inputTokensPerDollarH?: { y: number; roof: boolean };
  inputTokensPerDollarR?: { y: number; roof: boolean };
  tokensPerDollarUser?: { y: number; roof: boolean };
  powerUser?: { y: number; roof: boolean };

  jTotal?: { y: number; roof: boolean };
  jOutput?: { y: number; roof: boolean };
  jInput?: { y: number; roof: boolean };

  measuredAvgPower?: { y: number; roof: boolean };
  measuredP75Power?: { y: number; roof: boolean };
  measuredP90Power?: { y: number; roof: boolean };
  measuredPrefillAvgPower?: { y: number; roof: boolean };
  measuredDecodeAvgPower?: { y: number; roof: boolean };
  measuredJPerOutputToken?: { y: number; roof: boolean };
  measuredJPerTotalToken?: { y: number; roof: boolean };
  measuredJPerActiveToken?: { y: number; roof: boolean };
  measuredJPerInputToken?: { y: number; roof: boolean };
  measuredPrefillJPerInputToken?: { y: number; roof: boolean };
  measuredDecodeJPerOutputToken?: { y: number; roof: boolean };
  measuredJPerSuccessfulQuery?: { y: number; roof: boolean };
  measuredWhPerSuccessfulQuery?: { y: number; roof: boolean };
  measuredMedianJPerSuccessfulQuery?: { y: number; roof: boolean };
  measuredP90JPerSuccessfulQuery?: { y: number; roof: boolean };
  measuredMedianWhPerSuccessfulQuery?: { y: number; roof: boolean };
  measuredP90WhPerSuccessfulQuery?: { y: number; roof: boolean };
  measuredPowerPercentTdp?: { y: number; roof: boolean };
  measuredPowerTimeline?: { y: number; roof: boolean };
  /** VideoGenX: GPU-board kJ per valid clip (the `video` scenario kind). */
  measuredKjPerClip?: { y: number; roof: boolean };
  /** Set on `video` scenario rows only; see `lib/power/video-powerx.ts`. */
  video?: VideoPowerXIdentity;
  reconstructedPrefillJPerOutputToken?: { y: number; roof: boolean };
  powerVariant?: PowerVariant;
  utilization?: PointUtilization;

  gpuProvisionedJPerOutputToken?: { y: number; roof: boolean };
  gpuProvisionedJPerTotalToken?: { y: number; roof: boolean };
  utilityProvisionedJPerOutputToken?: { y: number; roof: boolean };
  utilityProvisionedJPerTotalToken?: { y: number; roof: boolean };
  itModeledWatts?: { y: number; roof: boolean };
  itModeledJPerOutputToken?: { y: number; roof: boolean };
  itModeledJPerTotalToken?: { y: number; roof: boolean };
  itModeledWhPerSuccessfulQuery?: { y: number; roof: boolean };
  itModeledMedianWhPerSuccessfulQuery?: { y: number; roof: boolean };
  itModeledP90WhPerSuccessfulQuery?: { y: number; roof: boolean };
  utilityModeledWatts?: { y: number; roof: boolean };
  utilityModeledJPerOutputToken?: { y: number; roof: boolean };
  utilityModeledJPerTotalToken?: { y: number; roof: boolean };
  utilityModeledWhPerSuccessfulQuery?: { y: number; roof: boolean };
  utilityModeledMedianWhPerSuccessfulQuery?: { y: number; roof: boolean };
  utilityModeledP90WhPerSuccessfulQuery?: { y: number; roof: boolean };
  gpuProvisionedKjPerClip?: { y: number; roof: boolean };
  utilityProvisionedKjPerClip?: { y: number; roof: boolean };
  itModeledKjPerClip?: { y: number; roof: boolean };
  utilityModeledKjPerClip?: { y: number; roof: boolean };
}

/** A video row's cell and the GPU-only power facts PowerX reads beyond the charted metrics. */
export interface VideoPowerXIdentity {
  /** /vgx's point key (`resultsPointKey`), the deployment detail's address. */
  key: string;
  /** The video point's id; with `runId`, `artifactId` and `cell` it reads the artifact. */
  id: string;
  runId: string;
  artifactId: number;
  cell: string | null;
  allocated: number | null;
  validClips: number | null;
  /** Median seconds to generate one clip, GPU count and videos per GPU-hour: the x axes. */
  p50Seconds: number | null;
  videosPerGpuHour: number | null;
  powerValid: boolean;
  /** Samples History recorded in the window; only a recorded zero rules a trace out. */
  powerSamples: number | null;
  /** History's observed aggregate peak ÷ GPUs; null unless power is valid. */
  peakWattsPerGpu: number | null;
  tdpWatts: number | null;
}

/**
 * `boundaries`: GPU only, IT (no PUE) and Facility. `all`: also the two rated provisioned
 * bounds. `roles`: prefill vs decode GPUs. `breakdown`: the PowerX Breakdown
 * view (per-chip stacks at one interactivity); it overlays no series on the chart.
 */
export type PowerCompare = 'none' | 'boundaries' | 'provisioned' | 'all' | 'roles' | 'breakdown';
export type PowerRole = 'all' | 'prefill' | 'decode';
export type PowerVariant = { kind: 'basis'; id: PowerBasis } | { kind: 'role'; id: PowerRole };

export type PowerBasisFieldKey =
  | 'gpuProvisionedJPerOutputToken'
  | 'gpuProvisionedJPerTotalToken'
  | 'utilityProvisionedJPerOutputToken'
  | 'utilityProvisionedJPerTotalToken'
  | 'itModeledWatts'
  | 'itModeledJPerOutputToken'
  | 'itModeledJPerTotalToken'
  | 'itModeledWhPerSuccessfulQuery'
  | 'itModeledMedianWhPerSuccessfulQuery'
  | 'itModeledP90WhPerSuccessfulQuery'
  | 'utilityModeledWatts'
  | 'utilityModeledJPerOutputToken'
  | 'utilityModeledJPerTotalToken'
  | 'utilityModeledWhPerSuccessfulQuery'
  | 'utilityModeledMedianWhPerSuccessfulQuery'
  | 'utilityModeledP90WhPerSuccessfulQuery';

export type { PowerBasis } from '@/lib/power/power-basis';

export type ChartClipReason = 'cost' | 'latency';

export interface ClippedInferenceData {
  point: InferenceData;
  reasons: ChartClipReason[];
}

export type YAxisMetricKey = MetricKey;

export type TokenRevenuePriceSource = 'normalized' | 'openrouter';

export interface TokenRevenuePricing {
  source: TokenRevenuePriceSource;
  inputPerMillion: number;
  cachedInputPerMillion?: number;
  outputPerMillion: number;
  openRouterModelId?: string;
}

export type InferenceChartType = 'e2e' | 'interactivity';

export interface ChartDefinition {
  [key: string]: string | number | undefined;
  chartType: InferenceChartType;
  heading: string;
  /** A heading `zhHeading` can't translate, such as the video scenario's x axes. */
  headingZh?: string;
  x: keyof AggDataEntry;
  x_scale_field: string;
  x_label: string;
  x_labelZh: string;
  y: keyof AggDataEntry;
  y_label?: string;

  y_cost_limit?: number;
  y_latency_limit?: number;
}

export interface RenderableGraph {
  model: string;
  sequence: string;
  chartDefinition: ChartDefinition;
  data: InferenceData[];
  tableData?: InferenceData[];
  clippedData?: ClippedInferenceData[];
  /** Median or P90 energy per query: what Mean shows that has no request split. */
  queryEnergyOmitted?: QueryEnergyOmitted;
  utilizationBaseline?: UtilizationBaseline;
}
/** The rows the mean per query shows that a median or P90 cannot draw: no request split. */
export interface QueryEnergyOmitted {
  /** Mean's plotted points. */
  readonly drawn: readonly InferenceData[];
  /** Those of `drawn` on Mean's per-series frontier, the ones Optimal Only keeps. */
  readonly optimal: readonly InferenceData[];
  /** Mean's table rows: plotted and clipped. */
  readonly listed: readonly InferenceData[];
  /** Every point Mean plots; Best per SKU picks Mean's series from these. */
  readonly mean: readonly InferenceData[];
}
export interface UtilizationBaseline {
  data: InferenceData[];
  hidden: InferenceData[];
}
export interface OverlayData {
  data: InferenceData[];
  tableData?: InferenceData[];
  clippedData?: ClippedInferenceData[];
  utilizationBaseline?: UtilizationBaseline;
  hardwareConfig: HardwareConfig;
  label: string;
  runUrl?: string;
  getRunForRow?: (row: InferenceData) => { branch: string; url: string } | undefined;
}

export interface ScatterGraphProps {
  chartId: string;
  modelLabel: string;
  data: InferenceData[];
  clippedData?: ClippedInferenceData[];
  xLabel: string;
  yLabel: string;
  chartDefinition: ChartDefinition;
  caption?: React.ReactNode;
  footer?: React.ReactNode;
  /**
   * Drops the legend panel and names every curve on the plot instead. A phone-width plot with
   * more curves than it can label keeps the legend.
   */
  hideLegend?: boolean;
  /** Use the responsive series and display controls on the inference dashboard. */
  workspaceLegend?: boolean;
  onShowTable?: () => void;
  showAllHardwareTypes?: boolean;
  hardwareConfigOverride?: HardwareConfig;
  overlayData?: OverlayData;
  transitionDuration?: number;
  niceAxes?: boolean;
  pinLineLabels?: boolean;
  xExtentOverride?: [number, number];
  yExtentOverride?: [number, number];
  runNumbering?: Map<string, number>;
  /** Plot height in px; the default is the shared 600 px chart height. */
  plotHeight?: number;
  /** Resolved comparison carried from the summary to the full plot. */
  comparison?: ComparisonReadout;
  comparisonChartRef?: React.RefObject<D3ChartHandle | null>;
  onComparisonReady?: () => void;
  /** Points Mean would show that the median or P90 leaves out for lack of a per-query split. */
  queryEnergyOmitted?: number;
  utilizationBaseline?: UtilizationBaseline;
  onUtilizationHiddenChange?: (chartId: string, points: number | null) => void;
}

export interface LegendItemProps {
  hwKey: string;
  hwName: string;
  hwConfigColor: string;
  gpuTitle: string;
  isActive: boolean;
  onClick: (key: string) => void;
}

export interface RunInfo {
  runId: string;
  runDate: string;
  runUrl: string;
  conclusion: string | null;
  changelog?: ChangelogMetadata;
}

export type DeploymentMode = 'single-node' | 'multi-node' | 'disagg';
export type SpecMode = 'mtp' | 'stp';

export interface QuickFilters {
  vendors: string[];
  frameworks: string[];
  deployment: DeploymentMode[];
  spec: SpecMode[];
  power: PowerTier[];
  topologies?: string[];
}

export type AvailableQuickFilters = QuickFilters;

export interface InferenceDataContextType {
  hwTypesWithData: Set<string>;
  /** The lines "Reset filter" brings back. */
  resetHwTypes: Set<string>;
  hardwareConfig: HardwareConfig;
  graphs: RenderableGraph[];
  selectionPoints: InferenceData[];
  loading: boolean;
  refreshing: boolean;
  error: string | null;
  availableQuickFilters: AvailableQuickFilters;
  availableGPUs: { value: string; label: string; keywords?: string }[];
  availableDates: string[];
  dateRangeAvailableDates: string[];
  isCheckingAvailableDates: boolean;
  availableRuns: Record<string, RunInfo>;
  availablePrecisions: string[];
  availableScenarios: Scenario[];
  availableModels: string[];
}

export interface InferenceFiltersContextType {
  activeHwTypes: Set<string>;
  bestPerSku: boolean;
  /**
   * The hardware the page asked for (`i_active` or `initialActiveHwTypes`), while it is still the
   * active selection. Unofficial-run overlays seed their official selection from it.
   */
  requestedHwTypes: ReadonlySet<string> | null;
  /**
   * A model, sequence or precision pick is still rendering. The legend shows the old scope until
   * it lands, so hardware actions do nothing and legends render busy.
   */
  scopePickPending: boolean;
  selectedModel: Model;
  selectedScenario: Scenario;
  selectedPrecisions: string[];
  quickFilters: QuickFilters;
  selectedGPUs: string[];
  selectedDates: string[];
  selectedDateRange: { startDate: string; endDate: string };
  activeDates: Set<string>;
  userCosts: Record<string, number | undefined> | null;
  selectedRunDate: string;
  selectedRunId: string;
  /** True for a requested date or run, not the latest run resolved from workflow data. */
  runPinned: boolean;
  userPowers: Record<string, number | undefined> | null;
  activePresetId: string | null;
  presetGuardRef: React.RefObject<boolean>;
  compareGpuPair: readonly [string, string] | null;
  lockedFrameworks: readonly string[] | null;
  minimalChrome: boolean;
}

export interface InferenceVideoSelection {
  x: VideoPowerXXMetric;
  /** The workload drawn: the requested one, or /vgx's default when none is. */
  workload: string | null;
  workloads: readonly VideoWorkloadOption[];
}

export interface InferenceDisplayContextType {
  selectedYAxisMetric: string;
  tokenRevenuePriceSource: TokenRevenuePriceSource;
  tokenRevenuePricing: TokenRevenuePricing | null;
  openRouterModelId: string | null;
  openRouterPricingLoading: boolean;
  openRouterPricingError: string | null;
  selectedPercentile: string;
  fixedSequenceStatistic: FixedSequenceStatistic;
  tokenBasis: TokenBasis;
  /** How owning TCO prices host memory; `by-use` applies only to AgentX. */
  memoryBasis: MemoryBasis;
  utilization: number;
  selectedXAxisMetric: string | null;
  selectedE2eXAxisMetric: string | null;
  selectedXAxisMode: XAxisMode;
  defaultXAxisMode: XAxisMode;
  /** The video scenario's x axis and /vgx workload; null for token scenarios. */
  video: InferenceVideoSelection | null;
  scaleType: 'auto' | 'linear' | 'log';
  /** The compare the chart draws: the stored one, or `roles` under a PowerX GPU role. */
  powerCompare: PowerCompare;
  /** The user's own metric and compare, kept while a GPU role pins the drawn pair. */
  storedYAxisMetric: string;
  storedPowerCompare: PowerCompare;
  /** The PowerX GPU role the charts draw; always `all` off PowerX and when no row splits. */
  powerRole: PowerXRole;
  /** The picked role (`i_role`), kept while the selection has no prefill/decode split. */
  storedPowerRole: PowerXRole;
  /** Whether a row of the selection carries per-pool telemetry, so a role can draw. */
  powerRoleSplit: boolean;
  selectionHasIdleWindow: boolean;
  isLegendExpanded: boolean;
  hideNonOptimal: boolean;
  showPointLabels: boolean;
  highContrast: boolean;
  logScale: boolean;
  neonAvailable: boolean;
  neonEnabled: boolean;
  neonKeys: string[];
  useAdvancedLabels: boolean;
  showConcurrencyLabels: boolean;
  showOffloadingLabel: boolean;
  showFrameworkLabel: boolean;
  showGradientLabels: boolean;
  showLineLabels: boolean;
  showParetoFrontier: boolean;
  paretoFrontierPlayful: boolean;
}

export interface InferencePricing {
  metric: string;
  memoryBasis: MemoryBasis;
}

export interface InferenceActionsContextType {
  toggleActiveDate: (date: string) => void;
  removeActiveDate: (date: string) => void;
  selectAllActiveDates: () => void;
  toggleHwType: (hw: string) => void;
  removeHwType: (hw: string) => void;
  selectAllHwTypes: () => void;
  setBestPerSku: (enabled: boolean, options?: { applySelection?: boolean }) => void;
  resolveComparisonSelection: (
    proposed: Set<string>,
    prev?: Set<string>,
  ) => { result: Set<string>; keptGroup: string | null; droppedGroups: string[] };
  toggleComparisonSelection: (
    prev: Set<string>,
    item: string,
    allItems: Set<string>,
  ) => Set<string>;
  setSelectedModel: (model: Model) => void;
  setSelectedScenario: (scenario: Scenario) => void;
  setSelectedPrecisions: (precisions: string[]) => void;
  setSelectedYAxisMetric: (metric: string) => void;
  setTokenRevenuePriceSource: (source: TokenRevenuePriceSource) => void;
  setFixedSequenceStatistic: (statistic: FixedSequenceStatistic) => void;
  setTokenBasis: (basis: TokenBasis) => void;
  setMemoryBasis: (basis: MemoryBasis) => void;
  /** Recalculate visible results while keeping the saved chart settings intact. */
  setPricingPreview: (preview: InferencePricing | null) => void;
  setUtilization: (utilization: number) => void;
  setSelectedXAxisMetric: (metric: string | null) => void;
  setSelectedXAxisMode: (mode: XAxisMode) => void;
  setVideoXAxisMetric: (metric: VideoPowerXXMetric) => void;
  /** A /vgx workload key, or null for /vgx's best-covered workload of the model. */
  setVideoWorkload: (workload: string | null) => void;
  setScaleType: (type: 'auto' | 'linear' | 'log') => void;
  setPowerCompare: (mode: PowerCompare) => void;
  setPowerRole: (role: PowerXRole) => void;
  setQuickFilterVendors: (vendors: string[]) => void;
  setQuickFilterFrameworks: (frameworks: string[]) => void;
  setQuickFilterDeployment: (modes: DeploymentMode[]) => void;
  setQuickFilterSpec: (modes: SpecMode[]) => void;
  setQuickFilterPower: (tiers: PowerTier[]) => void;
  setQuickFilterTopologies: (topologies: string[]) => void;
  setIsLegendExpanded: (expanded: boolean) => void;
  setHideNonOptimal: (hide: boolean) => void;
  setShowPointLabels: (show: boolean) => void;
  setHighContrast: (highContrast: boolean) => void;
  setLogScale: (logScale: boolean) => void;
  setNeonEnabled: (enabled: boolean) => void;
  toggleNeonKey: (key: string) => void;
  setUseAdvancedLabels: (useAdvancedLabels: boolean) => void;
  setShowConcurrencyLabels: (showConcurrencyLabels: boolean) => void;
  setShowOffloadingLabel: (show: boolean) => void;
  setShowFrameworkLabel: (show: boolean) => void;
  setShowGradientLabels: (showGradientLabels: boolean) => void;
  setShowLineLabels: (showLineLabels: boolean) => void;
  setShowParetoFrontier: (show: boolean) => void;
  /** False when the picks are not applied as given: consent is pending, blocked or rewritten. */
  setSelectedGPUs: (gpus: string[]) => boolean;
  setSelectedDates: (dates: string[] | ((prev: string[]) => string[])) => void;
  setSelectedDatesFromRunExpansion: (dates: string[] | ((prev: string[]) => string[])) => void;
  setSelectedDateRange: (dateRange: { startDate: string; endDate: string }) => void;
  setUserCosts: (userCosts: Record<string, number | undefined> | null) => void;
  setSelectedRunDate: (date: string) => void;
  setSelectedRunId: (runId: string) => void;
  setUserPowers: (userPowers: Record<string, number | undefined> | null) => void;
  setHwFilter: (filter: string[] | null) => void;
  setActivePresetId: (id: string | null) => void;
  /** Warms the data the chart loads once `change` applies, before the user makes it. */
  warmFilterChange: (change: FilterChange) => void;
}
export interface CalculateUserCostsRequest {
  model: string;
  sequence: string;
  precision: string;
  userCosts: Record<string, number | undefined>;
}

export interface CalculateUserCostsResponse {
  success: boolean;
  data?: InferenceData[][];
  error?: string;
}
export type UserCostInputs = Record<string, string | undefined>;

export type HardwareConfig = Record<string, HardwareEntry>;

export interface TrendSource {
  date: string;
  runId: number;
  runUrl: string;
  model: string;
  precision: string;
  hwKey: string;
  benchmarkType: 'single_turn' | 'agentic_traces';
}

export interface TrendDataPoint {
  date: string;
  value: number;
  x: number;
  synthetic?: boolean;
  sources?: readonly TrendSource[];
  /** False when a legacy fallback would make a waterfall comparison ambiguous. */
  waterfallEligible?: boolean;
}

export interface TrendLineConfig {
  id: string;
  hwKey: string;
  label: string;
  color: string;
  precision?: string;
}

export interface ChangelogMetadata {
  base_ref?: string;
  head_ref?: string;
  entries: {
    config_keys: string[];
    description: string;
    pr_link: string | null;
    head_ref?: string;
    evals_only?: boolean;
    append_only?: boolean;
  }[];
}
