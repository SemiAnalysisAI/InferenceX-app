'use client';
import { isVideoModelId } from '@/components/video-benchmark/models';
import { CHIP_BASIS_METRICS, chipBasisCsvNote } from '@/lib/benchmarks/chip-basis';
import { applyByUseMemoryCost } from '@/lib/benchmarks/memory-basis';
import { DISPLAY_MODEL_TO_DB, rowInDrafterVariant } from '@semianalysisai/inferencex-constants';
import { track } from '@/lib/analytics/analytics';
import { selectionAnalyticsContext } from '@/lib/analytics/selection-context';
import { useCallback, useEffect, useId, useMemo, useRef, useState } from 'react';
import { useQueryClient } from '@tanstack/react-query';
import dynamic from 'next/dynamic';
import { BarChart3, Sparkles, Table2 } from 'lucide-react';
import { BottomToast } from '@/components/ui/bottom-toast';
import { isDismissed, markShown } from '@/lib/nudges/persistence';

import chartDefinitions, {
  costTierLabel,
  costTierOptionLabel,
  metricCostTier,
  metricOptionTitle,
  tokenBasisForMetric,
  tokenMetricTypeForConfigKey,
  type MetricKey,
} from '@/components/inference/metric-registry';
import {
  getMeasuredMetricConfig,
  queryEnergyOmittedRows,
  queryMeanMetric,
  shownQueryEnergyOmitted,
} from '@/components/inference/measured-metric-config';
import {
  DEFAULT_Y_AXIS_METRIC,
  readUrlParams,
  setLiveAddressBar,
  writeUrlParams,
} from '@/lib/routing/url-state';
import {
  noteInferenceChartLeft,
  noteInferenceChartShown,
} from '@/lib/routing/agentic-detail-origin';
import { AIR_COOLED_SYSTEM_PUE, LIQUID_COOLED_RACK_PUE } from '@/lib/power/facility-pue';
import { useUiVariant } from '@/components/redesign/use-ui-variant';
import { CompactFilterBar } from '@/components/redesign/compact-filter-bar';
import { ChartProvenanceRow } from '@/components/redesign/chart-provenance-row';
import { computeStatedResult, selectCuratedSeries } from '@/lib/redesign/weeks-curve-helpers';
import { SYSTEM_POWER_MODEL_REVISION } from '@/lib/power/system-power-categories';
import {
  ALL_IN_MEASURED_AGENTIC_NOTE,
  ALL_IN_MEASURED_EMPTY,
  ALL_IN_MEASURED_NOTE,
} from '@/lib/power/power-basis';
import {
  applyTokenRevenuePricing,
  cachedInputPricePerMillion,
  formatTokenPriceLabel,
  usesTokenSalePricing,
} from '@/components/inference/token-revenue';
import {
  useInferenceActions,
  useInferenceData,
  useInferenceDisplay,
  useInferenceFilters,
} from '@/components/inference/InferenceContext';
import { useGlobalFilterActions, useGlobalFilterSelection } from '@/providers/GlobalFilterContext';
import type {
  AggDataEntry,
  ChartDefinition,
  InferenceData,
  OverlayData,
  RenderableGraph,
} from '@/components/inference/types';
import { overlayChartData, placeChartOnX } from '@/components/inference/utils';
import {
  comparisonEntryDate,
  isRunComparisonEntry,
  makeRunComparisonEntry,
  numberDayRuns,
} from '@/components/inference/utils/comparisonEntry';
import { dataRunsForDate } from '@/components/inference/utils/runEnumeration';
import { matchesQuickFilters } from '@/components/inference/utils/quickFilters';
import { bestSeriesPerSku, skuColumns } from '@/components/inference/utils/best-series-per-sku';
import ScatterGraph from '@/components/inference/ui/ScatterGraph';
import { POWERX_VOCAB } from '@/components/inference/powerx/powerx-strings';
import type { PowerBreakdownView } from './PowerBreakdownPanel';
import {
  POWERX_DEFAULT_METRIC,
  powerXChartHeading,
  powerXShowsHeadroom,
  powerXViewFor,
  type PowerXSelection,
} from '@/components/inference/powerx/powerx-views';
import {
  powerRoleTableRows,
  powerXRoleTitle,
  type PowerXRole,
} from '@/components/inference/powerx/powerx-role';
import {
  usePowerXSurface,
  useSetPowerXActivePoint,
  useSetPowerXCompareRange,
} from '@/components/inference/ui/powerx-surface';
import { powerXCoveredRangeOfRows } from '@/components/inference/powerx/powerx-compare-at';
import { POWERX_LEGEND_NOTICE_QUERY } from '@/components/inference/powerx/PowerXChartNotices';
import { surfaceMetricText } from '@/components/inference/powerx/powerx-gpu-wording';
import { useMediaQuery } from '@/hooks/useMediaQuery';
import { Card } from '@/components/ui/card';
import { ChartButtons } from '@/components/ui/chart-buttons';
import { ShareButton } from '@/components/ui/share-button';
import { DashboardSectionHeader } from '@/components/ui/dashboard-section-header';
import { EmptyState } from '@/components/ui/empty-state';
import { RetryableQueryError } from '@/components/ui/retryable-query-error';
import { Heading, HeadingQualifier } from '@/components/ui/heading';
import { type SegmentedToggleOption, SegmentedToggle } from '@/components/ui/segmented-toggle';
import {
  MetricAssumptionNotes,
  MixedPoolRatesNote,
  PricesSourceLink,
  metricCostAssumptions,
} from '@/components/ui/chart-display-helpers';
import { ChipBasisCaption } from '@/components/ui/chip-basis-toggle';
import { metricChartTitle, metricLabel, xAxisLabel } from '@/lib/charts/chart-utils';
import { exportToCsv } from '@/lib/export/csv-export';
import { knownIssueCsvNote, matchKnownConfigIssues } from '@/lib/benchmarks/known-issues';
import {
  calculateCostsForGpus,
  calculatePowerForGpus,
  getDisplayLabel,
  getFrameworkLabel,
} from '@/lib/shared/utils';
import { ChartCardSkeleton, ChartViewSkeleton } from '@/components/ui/skeleton';
import {
  useOverlayScopeReconciliation,
  useUnofficialRun,
} from '@/providers/unofficial-run-provider';
import {
  type Model,
  type Precision,
  Scenario,
  getModelLabel,
  getPrecisionLabel,
  getScenarioLabel,
  isModelDeprecated,
  isRegisteredModel,
  scenarioKind,
} from '@/lib/catalog/data-mappings';
import {
  shouldFetchComparisonChangelogs,
  useComparisonChangelogs,
} from '@/hooks/api/use-comparison-changelogs';
import {
  derivedModeRoofline,
  isAgenticOnlyXAxisMode,
  supportsPointTokenMetric,
  type RooflineDirection,
  type XAxisMode,
} from '@/components/inference/hooks/useChartData';
import {
  useDerivedAgenticMetrics,
  type DerivedAgenticMetric,
} from '@/hooks/api/use-derived-agentic-metrics';
import { useResidentSequenceLengths } from '@/hooks/api/use-resident-sequence-lengths';
import { getHardwareConfig, isKnownGpu } from '@/lib/catalog/constants';
import { mixedPoolHardware } from '@/lib/catalog/pool-specs';
import { plottedChipBases } from '@/components/ui/editable-tco-badges';
import { isPersistedBenchmarkId } from '@/lib/benchmarks/benchmark-id';
import { useLocale } from '@/lib/i18n/use-locale';
import type { Locale } from '@/lib/i18n/i18n';

import { ATOM_FOOTNOTE_MARKER, AtomEngineFootnote } from '@/components/ui/atom-engine-footnote';
import { OffloadHaloLegendKey } from '@/components/inference/ui/OffloadHaloLegendKey';
import { UnplottedPowerNote } from '@/components/inference/ui/UnplottedPowerNote';
import {
  UtilizationHiddenNote,
  utilizationCsvNote,
} from '@/components/inference/ui/UtilizationHiddenNote';
import {
  UTILIZATION_DEFAULT,
  UTILIZATION_QUALIFIER,
  utilizationAppliesTo,
} from '@/components/inference/utils/utilization';
import { overlayRunIndex } from '@/lib/charts/overlay-run-style';
import { unplottedModeledPower } from '@/components/inference/utils/power-chip-coverage';
import { ActiveQuickFilters } from '@/components/inference/ui/ActiveQuickFilters';
import { ResultContext } from '@/components/ui/result-context';
import { InferenceScenarioSelector } from './InferenceScenarioSelector';
import { ModelLogo } from '@/components/ui/model-logo';

import ChartNotices from './ChartNotices';
import { MetricExplanation } from './metric-explanation-lazy';
import { InfoHelp, OptionInfo } from '@/components/ui/option-info';
import ChartControls from './ChartControls';
import { CostTierSelector } from './CostTierSelector';
import { TcoBasisCaption } from './TcoBasisCaption';
import { MemoryBasisCaption } from './MemoryBasisCaption';
import { InferenceTcoBadges } from './InferenceTcoBadges';
import { XAxisModeSelector } from './XAxisModeSelector';
import CustomPowers from './CustomPowers';
import ReplayLauncher, { type ReplayLauncherHandle } from '../replay/ReplayLauncher';

import PowerTimelineLoader from './PowerTimelineLoader';
import WorkflowInfoDisplay from './WorkflowInfoDisplay';
import { FocusCurveGlow } from './focus-curve-glow';
import { useFirstChartRenderTiming } from './use-first-chart-render-timing';
import { useCenterOnEnter } from '@/hooks/useCenterOnEnter';

/** The table's rows: all-in metrics keep the points the chart cannot draw. */
const tableRows = (source: Pick<OverlayData, 'data' | 'clippedData' | 'tableData'>) =>
  source.tableData ?? [...source.data, ...(source.clippedData ?? []).map((entry) => entry.point)];
const ReproduceLinkHost = dynamic(
  () =>
    import('@/components/inference/reproduce/ReproduceLinkHost').then(
      (module) => module.ReproduceLinkHost,
    ),
  { ssr: false },
);
const InferenceTable = dynamic(() => import('@/components/inference/ui/InferenceTable'), {
  loading: ChartViewSkeleton,
});
const GPUGraph = dynamic(() => import('./GPUGraph'), { loading: ChartViewSkeleton });
const PowerAnalysisPanels = dynamic(() => import('@/components/inference/ui/PowerAnalysisPanels'), {
  loading: ChartViewSkeleton,
});
const PowerXHeadroomTable = dynamic(() =>
  import('@/components/inference/powerx/PowerXHeadroomTable').then(
    (module) => module.PowerXHeadroomTable,
  ),
);
const PowerXVideoHeadroom = dynamic(() =>
  import('@/components/inference/powerx/PowerXVideoHeadroom').then(
    (module) => module.PowerXVideoHeadroom,
  ),
);
const PowerXVideoDeployment = dynamic(
  () =>
    import('@/components/inference/powerx/PowerXVideoDeployment').then(
      (module) => module.PowerXVideoDeployment,
    ),
  { loading: ChartViewSkeleton },
);
const ComparisonChangelog = dynamic(() => import('./ComparisonChangelog'));
const PowerXRoleSplitBars = dynamic(
  () => import('@/components/inference/powerx/PowerXRoleSplitBars'),
);
// Keep the chart mounted and fetching while the controls' chunk arrives.
const PowerXChartConfig = dynamic(
  () =>
    import('@/components/inference/powerx/PowerXChartConfig').then(
      (module) => module.PowerXChartConfig,
    ),
  { loading: () => <div aria-hidden="true" className="h-48 lg:h-32" /> },
);
type InferenceViewMode = 'chart' | 'table';

const NEON_TIP_KEY = 'inferencex-neon-export-tip';
const STRINGS = {
  en: {
    inferencePerformance: 'Inference Performance',
    neonTitle: 'Highlight a curve',
    neonTip: 'Turn on Neon in Advanced, then select a curve to make it glow in your next PNG.',
    neonAction: 'Enable Neon',
    inferencePerformanceDesc:
      'Agentic inference metrics from the AgentX scenario and fixed-sequence inference metrics across models, hardware configurations, and serving parameters',
    chart: 'Chart',
    table: 'Table',
    revenuePrices: (input: string, cached: string | null, output: string) =>
      cached === null
        ? `Input $${input}/M tok · Output $${output}/M tok`
        : `Uncached $${input}/M tok · Cached $${cached}/M tok · Output $${output}/M tok`,
    updated: 'Updated:',
    e2eNormIntvtyDisclaimer:
      'E2E Normalized Interactivity requires persisted per-request traces, so unofficial-run overlays are unavailable for this experimental view.',
    engineSplitDisclaimer:
      'Kimi K3.1 Pro’s Inferact DSpark results (vLLM and TokenSpeed), RadixArk DFlash results (SGLang and TokenSpeed) and Celeris CSplash results (vLLM) use different speculative drafters, so the graphs are not comparable with each other.',
    completedSequenceLengths: (count: string) =>
      `Completed requests across all resident points (n=${count})`,
    viewMode: 'View mode',
    loadError: 'Failed to load benchmark data',
    noChartData:
      'No benchmark data matches the current model, scenario, and filter selection. Adjust the filters above to see results.',
    powerBasisAssumptions: {
      'gpu-provisioned':
        'GPU Level Provisioned (TDP) · Joules per output token = rated TDP per GPU from the hardware registry × allocated GPUs ÷ whole-deployment output tok/s, and joules per total token divides by input + output tok/s instead; disaggregated configurations count prefill and decode GPUs together. Hardware without a published TDP is omitted.',
      'utility-provisioned':
        'All in Provisioned · Joules per output token = all-in provisioned utility W per GPU from the hardware registry (SemiAnalysis Datacenter Industry Model) × allocated GPUs ÷ whole-deployment output tok/s, and joules per total token divides by input + output tok/s instead; disaggregated configurations count prefill and decode GPUs together, unlike the ungated All-in Provisioned J per Output Token, which divides per decode GPU.',
      'it-modeled': `All in Measured IT (no PUE) · Measured GPU power carried through the InferenceX power model to the IT boundary: modeled IT power (chassis CPU, DRAM, NICs, fans, and PSU losses, plus the chassis share of scale-out switches; on a whole x86 chassis with validated RAPL telemetry, measured CPU package power replaces the modeled CPU; on NVL72, measured or modeled Grace sockets and the tray's share of NVSwitch trays, power shelves and scale-out switches) divided by the measured GPUs, with no PUE applied; joules per output token and per total token scale measured joules by the same ratio. Facility = IT × PUE. Same coverage and admission rules as All in Measured.`,
      'utility-modeled': `All in Measured · Measured GPU power carried through the InferenceX power model to the utility meter: modeled IT power (chassis CPU, DRAM, NICs, fans, and PSU losses, plus the chassis share of scale-out switches) × assumed PUE ${AIR_COOLED_SYSTEM_PUE} (air-cooled, applied once), divided by the measured GPUs; joules per output token and per total token scale measured joules by the same ratio. On a whole x86 chassis whose run has validated RAPL telemetry, measured CPU package power replaces the modeled host CPU (DRAM stays modeled). On GB200/GB300 NVL72, measured Grace-socket power replaces the modeled CPU and memory when the run has validated socket telemetry (otherwise both are modeled); each tray adds NICs, drives, fans, and conversion loss and an equal share of its rack's NVSwitch trays, power shelves, and scale-out switches, × assumed PUE ${LIQUID_COOLED_RACK_PUE} (liquid-cooled). Host power follows each run's workload state (fixed sequence length, agentic, or agentic with KV cache offload) and whether scale-out is on (more than one chassis or NVL72 rack, disaggregated, or Mooncake KV store runs). Power model revision ${SYSTEM_POWER_MODEL_REVISION.slice(0, 7)}. Requires validated GPU telemetry on supported eight-GPU HGX/OAM or NVL72 hardware; points without values are omitted from the chart, while the table keeps them with their measured GPU power and reason.`,
    },
    vsTtft: (word: string) => `vs. ${word} Time To First Token`,
    vsE2eLatency: (pctl?: string) =>
      pctl ? `vs. ${pctl} End-to-end Latency` : 'vs. End-to-end Latency',
    unregisteredModel: ' (unregistered model) ',
    unregisteredHardware: (hw: string) =>
      `Unregistered hardware ${hw} is labeled by its raw runner name.`,
  },
  zh: {
    inferencePerformance: '推理性能',
    neonTitle: '突出显示曲线',
    neonTip: '在“高级”中开启霓虹高亮，再点选曲线。下次导出 PNG 时，所选曲线会发光。',
    neonAction: '开启霓虹高亮',
    inferencePerformanceDesc:
      '不同模型、硬件配置和服务参数下，来自 AgentX 场景的智能体推理指标与固定序列推理指标',
    chart: '图表',
    table: '表格',
    revenuePrices: (input: string, cached: string | null, output: string) =>
      cached === null
        ? `输入 $${input}/百万 token · 输出 $${output}/百万 token`
        : `未缓存 $${input}/百万 token · 缓存 $${cached}/百万 token · 输出 $${output}/百万 token`,
    updated: '更新时间：',
    e2eNormIntvtyDisclaimer:
      '端到端归一化交互性需要持久化的逐请求 trace 数据，因此该实验性视图不支持非官方运行覆盖。',
    engineSplitDisclaimer:
      'Kimi K3.1 Pro 的 Inferact DSpark 结果（vLLM 和 TokenSpeed）、RadixArk DFlash 结果（SGLang 和 TokenSpeed）与 Celeris CSplash 结果（vLLM）使用不同的投机解码 drafter，acceptance length 不同，因此各图表之间不可直接比较。',
    completedSequenceLengths: (count: string) => `当前所有数据点的已完成请求（n=${count}）`,
    viewMode: '视图模式',
    noChartData: '当前模型、场景与筛选条件下没有匹配的基准测试数据。请调整上方筛选条件查看结果。',
    powerBasisAssumptions: {
      'gpu-provisioned':
        'GPU 额定功耗（TDP）· 每输出 token 能耗 = 硬件注册表中每 GPU 的额定 TDP × 分配的 GPU 数 ÷ 整个部署的输出 tok/s，每总 token 能耗则改为除以输入 + 输出 tok/s；分离式配置将 prefill 与 decode GPU 一并计入。未公布 TDP 的硬件不绘制。',
      'utility-provisioned':
        '整体预配功耗 · 每输出 token 能耗 = 硬件注册表中每 GPU 的整体预配市电功率（来源：SemiAnalysis Datacenter Industry Model）× 分配的 GPU 数 ÷ 整个部署的输出 tok/s，每总 token 能耗则改为除以输入 + 输出 tok/s；分离式配置将 prefill 与 decode GPU 一并计入，这与未加门控的“每输出 token 全电源配置能耗”按 decode GPU 计算不同。',
      'it-modeled': `整体实测 IT 功耗（不含 PUE）· 将 GPU 实测功耗经 InferenceX 功耗模型推算至 IT 边界：IT 功耗估算（机箱内 CPU、DRAM、NIC、风扇与 PSU 损耗，加上该机箱分摊的 scale-out 交换机功耗；完整分配且带有已验证 RAPL 遥测的 x86 机箱以实测 CPU 封装功耗代替 CPU 估算值；NVL72 上为实测或建模的 Grace socket 以及该 tray 分摊的 NVSwitch tray、电源架和 scale-out 交换机）除以实测 GPU 数，不乘 PUE；每输出 token 与每总 token 能耗均按同一比例放大实测能耗。数据中心功耗 = IT × PUE。覆盖范围与准入规则与整体实测功耗相同。`,
      'utility-modeled': `整体实测功耗 · 将 GPU 实测功耗经 InferenceX 功耗模型推算至市电侧：IT 功耗估算（机箱内 CPU、DRAM、NIC、风扇与 PSU 损耗，加上该机箱分摊的 scale-out 交换机功耗）× 假定 PUE ${AIR_COOLED_SYSTEM_PUE}（风冷，仅应用一次），再除以实测 GPU 数；每输出 token 与每总 token 能耗均按同一比例放大实测能耗。完整分配的 x86 机箱带有已验证的 RAPL 遥测时，以实测 CPU 封装功耗代替主机 CPU 估算值（DRAM 仍为估算值）。GB200/GB300 NVL72 的运行带有已验证的 Grace socket 遥测时，以实测功耗代替 CPU 和内存的估算值（否则二者均按模型估算）；每个 tray 另计网卡、硬盘、风扇和转换损耗，并平均分摊所在机架的 NVSwitch tray、电源架和 scale-out 交换机功耗，再 × 假定 PUE ${LIQUID_COOLED_RACK_PUE}（液冷）。主机功耗按每次运行的工作负载状态（固定序列长度、智能体，或带 KV cache offload 的智能体）以及是否开启 scale-out（跨多个机箱或 NVL72 机架、分离式部署或使用 Mooncake KV 存储的运行）建模。功耗模型版本 ${SYSTEM_POWER_MODEL_REVISION.slice(0, 7)}。需要已验证的 GPU 遥测数据及受支持的八卡 HGX/OAM 或 NVL72 硬件；缺少数值的数据点不绘制，但表格仍保留这些数据点，并显示实测 GPU 功耗和不可用原因。`,
    },
    vsTtft: (word: string) => `vs. ${word === 'Median' ? '中位' : word} 首 token 延迟（TTFT）`,
    vsE2eLatency: (pctl?: string) => (pctl ? `vs. ${pctl} 端到端延迟` : 'vs. 端到端延迟'),
    unregisteredModel: '（未注册模型）',
    loadError: '基准测试数据加载失败',
    unregisteredHardware: (hw: string) => `未注册硬件 ${hw} 以其原始 runner 名称标注。`,
  },
} as const;

const HEADING_SUBJECT_ZH: Record<string, string> = {
  'E2E Normalized Interactivity': '端到端归一化交互性',
  Interactivity: '交互性',
  'End-to-end Latency': '端到端延迟',
  'Time To First Token': '首 token 延迟（TTFT）',
};

function zhHeading(configured: string): string {
  const match = /^vs\.\s+(?:(?<pctl>Median|Mean|P\d+(?:\.\d+)?)\s+)?(?<subject>.+)$/iu.exec(
    configured,
  );
  const subjectZh = match?.groups && HEADING_SUBJECT_ZH[match.groups.subject];
  if (!subjectZh) return configured;
  const pctl = match.groups?.pctl;
  const statisticZh =
    pctl === 'Mean' ? '平均' : pctl === 'Median' ? '中位' : pctl ? `${pctl} ` : '';
  return `vs. ${statisticZh}${subjectZh}`;
}

interface DerivedXModeSpec {
  xField: (percentile: string) => string;
  xLabel: (percentileLabel: string) => string;
  xLabelZh?: (percentileLabel: string) => string;
  heading: (percentileLabel: string) => string;
  headingZh?: (percentileLabel: string) => string;
  value: (m: DerivedAgenticMetric | undefined, percentile: string) => number | null | undefined;
  toX: (raw: number) => number;
}

const DERIVED_X_MODE_SPECS: Partial<Record<XAxisMode, DerivedXModeSpec>> = {
  'e2e-normalized-interactivity': {
    xField: (percentile) => `${percentile}_e2e_norm_intvty`,
    xLabel: (pctl) => `${pctl} E2E Normalized Interactivity (tok/s/user)`,
    xLabelZh: (pctl) => `${pctl} 端到端归一化交互性 (tok/s/user)`,
    heading: (pctl) => `vs. ${pctl} E2E Normalized Interactivity`,
    headingZh: (pctl) => `vs. ${pctl} 端到端归一化交互性`,
    value: (m, percentile) =>
      percentile === 'p75' ? m?.p75_e2e_norm_intvty : m?.p90_e2e_norm_intvty,
    toX: (raw) => raw,
  },
};

const VIEW_MODE_OPTIONS: SegmentedToggleOption<InferenceViewMode>[] = [
  {
    value: 'chart',
    label: 'Chart',
    icon: <BarChart3 className="size-3.5" />,
    testId: 'inference-chart-view-btn',
  },
  {
    value: 'table',
    label: 'Table',
    icon: <Table2 className="size-3.5" />,
    testId: 'inference-table-view-btn',
  },
];

export function formatTokenLength(value: number): string {
  const rounded = Math.round(value);
  if (rounded < 1_000) return String(rounded);
  if (rounded < 10_000) return `${(rounded / 1_000).toFixed(1).replace(/\.0$/u, '')}k`;
  if (rounded < 1_000_000) return `${Math.round(rounded / 1_000)}k`;
  return `${(rounded / 1_000_000).toFixed(2).replace(/\.0+$/u, '')}m`;
}

export default function ChartDisplay({
  embedded = false,
  centerOnEnter = false,
  headerLevel = 'title',
  homeStage = false,
  featuredHwKey = null,
}: {
  embedded?: boolean;
  centerOnEnter?: boolean;
  headerLevel?: 'title' | 'card';
  homeStage?: boolean;
  featuredHwKey?: string | null;
} = {}) {
  const uiVariant = useUiVariant();
  const locale = useLocale();
  const t = STRINGS[locale];
  const chartRootRef = useRef<HTMLDivElement>(null);
  useFirstChartRenderTiming(chartRootRef);
  // An agentic detail page opened from this chart can then return with history.
  useEffect(() => {
    noteInferenceChartShown();
    return noteInferenceChartLeft;
  }, []);
  const queryClient = useQueryClient();
  const { graphs, loading, refreshing, error, dateRangeAvailableDates, hwTypesWithData } =
    useInferenceData();
  const {
    selectedGPUs,
    selectedPrecisions,
    selectedDates,
    selectedDateRange,
    selectedModel,
    selectedScenario,
    selectedRunDate,
    activeHwTypes,
    bestPerSku,
    requestedHwTypes,
    activeDates,
    compareGpuPair,
    quickFilters,
    minimalChrome,
    userCosts,
    userPowers,
  } = useInferenceFilters();
  const {
    selectedYAxisMetric,
    selectedXAxisMetric,
    selectedE2eXAxisMetric,
    neonAvailable,
    neonEnabled,
    selectedPercentile,
    fixedSequenceStatistic,
    selectedXAxisMode,
    tokenRevenuePricing,
    showLineLabels,
    showOffloadingLabel,
    powerCompare,
    storedYAxisMetric,
    storedPowerCompare,
    powerRole,
    storedPowerRole,
    powerRoleSplit,
    selectionHasIdleWindow,
    tokenBasis,
    memoryBasis,
    utilization,
    highContrast,
    hideNonOptimal,
    video,
  } = useInferenceDisplay();
  // The Breakdown and role-split bars colour a chip as ScatterGraph does under High Contrast.
  const highContrastKeys = useMemo(
    () => (highContrast ? [...hwTypesWithData] : undefined),
    [highContrast, hwTypesWithData],
  );
  const {
    setSelectedDates,
    setSelectedDatesFromRunExpansion,
    setIsLegendExpanded,
    setNeonEnabled,
    setSelectedYAxisMetric,
    setPowerCompare,
    setPowerRole,
    setUtilization,
    setHwFilter,
  } = useInferenceActions();
  const powerXSurface = usePowerXSurface();
  const isCompactVariantDashboard = Boolean(
    uiVariant && !embedded && !minimalChrome && !powerXSurface,
  );
  const [dashCuratedMode, setDashCuratedMode] = useState(true);
  const dashCuratedAppliedRef = useRef<string>('');
  const primaryGraphPoints = useMemo(() => graphs[0]?.data ?? [], [graphs]);
  const dashCuration = useMemo(
    () =>
      isCompactVariantDashboard
        ? selectCuratedSeries(primaryGraphPoints, selectedYAxisMetric, 5)
        : { keys: [] as string[], featuredKey: null as string | null, totalAvailable: 0 },
    [isCompactVariantDashboard, primaryGraphPoints, selectedYAxisMetric],
  );
  useEffect(() => {
    if (!isCompactVariantDashboard || !dashCuratedMode) return;
    if (selectedGPUs.length > 0 || dashCuration.keys.length === 0) return;
    if (typeof window !== 'undefined') {
      const qs = new URLSearchParams(window.location.search);
      if (qs.has('i_hw') || qs.has('g_gpus')) return;
    }
    const sig = `${selectedModel}|${selectedYAxisMetric}|${dashCuration.keys.join(',')}`;
    if (dashCuratedAppliedRef.current === sig) return;
    dashCuratedAppliedRef.current = sig;
    setHwFilter(dashCuration.keys);
  }, [
    dashCuratedMode,
    dashCuration.keys,
    isCompactVariantDashboard,
    selectedGPUs.length,
    selectedModel,
    selectedYAxisMetric,
    setHwFilter,
  ]);
  const effectiveFeaturedHwKey =
    featuredHwKey ??
    (isCompactVariantDashboard && dashCuratedMode ? dashCuration.featuredKey : null);
  const dashStatedResult = useMemo(
    () =>
      isCompactVariantDashboard
        ? computeStatedResult(
            primaryGraphPoints,
            selectedYAxisMetric,
            selectedModel,
            locale,
            effectiveFeaturedHwKey,
          )
        : null,
    [
      effectiveFeaturedHwKey,
      isCompactVariantDashboard,
      locale,
      primaryGraphPoints,
      selectedModel,
      selectedYAxisMetric,
    ],
  );
  const handleToggleDashCurated = useCallback(() => {
    if (dashCuratedMode) {
      setDashCuratedMode(false);
      setHwFilter(null);
    } else {
      setDashCuratedMode(true);
      dashCuratedAppliedRef.current = '';
      if (dashCuration.keys.length > 0) setHwFilter(dashCuration.keys);
    }
  }, [dashCuratedMode, dashCuration.keys, setHwFilter]);
  const [showNeonTip, setShowNeonTip] = useState(false);
  useEffect(() => {
    if (neonEnabled || !neonAvailable) setShowNeonTip(false);
  }, [neonEnabled, neonAvailable]);
  const offerNeon = () => {
    if (isDismissed(NEON_TIP_KEY, { type: 'session' })) return;
    markShown(NEON_TIP_KEY, { type: 'session' });
    setShowNeonTip(true);
    track('inference_neon_export_tip_shown');
  };
  // URL-driven metric state differs between server and client; render PowerX chrome after mount.
  const [powerXMounted, setPowerXMounted] = useState(false);
  // Only a reproduce link needs the drawer host. Chart actions load their own drawer.
  const [linkedDrawer] = useState(
    () =>
      typeof window !== 'undefined' && new URLSearchParams(window.location.search).has('reproduce'),
  );
  // Breakdown's chart style (`i_pbview`): set in Chart Config on the PowerX layout, in the
  // drill-down elsewhere.
  const [powerXBreakdownView, setPowerXBreakdownView] = useState<PowerBreakdownView>(() =>
    readUrlParams().i_pbview === 'bars' ? 'bars' : 'area',
  );
  const changePowerXBreakdownView = useCallback((next: PowerBreakdownView) => {
    setPowerXBreakdownView(next);
    writeUrlParams({ i_pbview: next });
  }, []);
  useEffect(() => setPowerXMounted(true), []);
  const selectedMeasuredConfig = getMeasuredMetricConfig(selectedYAxisMetric);
  const selectedPowerBasis = selectedMeasuredConfig?.basis;
  // The PowerX tab always shows a power metric; land on measured J per output token.
  useEffect(() => {
    if (powerXSurface && !getMeasuredMetricConfig(selectedYAxisMetric)) {
      setSelectedYAxisMetric(POWERX_DEFAULT_METRIC);
    }
  }, [powerXSurface, selectedYAxisMetric, setSelectedYAxisMetric]);
  // PowerX v2: the view tabs and legend toggles write metric + compare as one selection.
  // Controls read and write the stored choice; a GPU role only changes what is drawn.
  const powerXSelection = useMemo<PowerXSelection>(
    () => ({ metric: storedYAxisMetric, compare: storedPowerCompare }),
    [storedYAxisMetric, storedPowerCompare],
  );
  const setPowerXActivePoint = useSetPowerXActivePoint();
  const setPowerXSelection = useCallback(
    (next: PowerXSelection) => {
      if (next.metric !== storedYAxisMetric) setSelectedYAxisMetric(next.metric);
      if (next.compare !== storedPowerCompare) setPowerCompare(next.compare);
      // A new view or boundary drops the pinned point.
      setPowerXActivePoint?.(null);
    },
    [
      storedYAxisMetric,
      storedPowerCompare,
      setSelectedYAxisMetric,
      setPowerCompare,
      setPowerXActivePoint,
    ],
  );
  const handlePowerRoleChange = useCallback(
    (next: PowerXRole) => {
      setPowerRole(next);
      setPowerXActivePoint?.(null);
    },
    [setPowerRole, setPowerXActivePoint],
  );
  const powerXHeadroom = powerXSurface && powerXShowsHeadroom(selectedYAxisMetric, powerCompare);
  const phoneViewport = useMediaQuery('(max-width: 767px)');
  const belowLgViewport = useMediaQuery('(max-width: 1023px)');
  const narrowViewport = useMediaQuery(POWERX_LEGEND_NOTICE_QUERY);
  const powerXChartHeight = powerXSurface
    ? phoneViewport
      ? 456
      : belowLgViewport
        ? 480
        : 600
    : undefined;
  // Power metrics live on the PowerX tab only; old Inference Performance links are
  // redirected there by the request proxy. Anything else falls back to the default metric.
  useEffect(() => {
    if (powerXSurface || embedded || minimalChrome || !getMeasuredMetricConfig(selectedYAxisMetric))
      return;
    setSelectedYAxisMetric(DEFAULT_Y_AXIS_METRIC);
  }, [powerXSurface, embedded, minimalChrome, selectedYAxisMetric, setSelectedYAxisMetric]);

  const powerXTab = powerXViewFor(selectedYAxisMetric, powerCompare);
  // PowerX v2 owns the page frame; embeds and minimal chrome keep the shared layout.
  const powerXLayout = powerXSurface && !embedded && !minimalChrome;
  // The tab strip follows the stored selection, even when a GPU role changes the plotted metric.
  const powerXPanelId = useId();
  const activeView =
    powerXLayout && powerXMounted
      ? powerXViewFor(powerXSelection.metric, powerXSelection.compare)
      : null;
  const uncachedEnergy =
    powerXSurface &&
    selectedScenario === Scenario.AgenticTraces &&
    tokenBasisForMetric(selectedYAxisMetric, tokenBasis) === 'uncached';
  const yMetricLabel = (chartDefinition: ChartDefinition, labelLocale: Locale = locale) => {
    const label = metricLabel(chartDefinition, selectedYAxisMetric, labelLocale);
    if (!uncachedEnergy) return surfaceMetricText(label, powerXSurface, labelLocale);
    const { name, suffix } = powerXChartHeading(
      selectedYAxisMetric,
      label,
      labelLocale,
      powerCompare === 'none',
      true,
    );
    return name + (suffix ?? '');
  };
  // PowerX keeps the address bar current (tab, options, Compare at) so links share state.
  useEffect(() => {
    if (!powerXLayout) return;
    setLiveAddressBar(true);
    return () => setLiveAddressBar(false);
  }, [powerXLayout]);
  const isPowerTimeline =
    selectedMeasuredConfig?.family === 'power' && selectedMeasuredConfig.display === 'timeline';
  const selectedBenchmarkType: 'single_turn' | 'agentic_traces' =
    selectedScenario === Scenario.AgenticTraces ? 'agentic_traces' : 'single_turn';
  const workflowInfoBenchmarkType =
    selectedScenario === Scenario.AgenticTraces ? 'agentic_traces' : undefined;

  const [changelogOpened, setChangelogOpened] = useState(false);
  const changelogsEnabled = shouldFetchComparisonChangelogs({
    embedded,
    changelogOpened,
    selectedDateRange,
    selectedDates,
  });
  const {
    changelogs,
    loading: changelogsLoading,
    totalDatesQueried,
  } = useComparisonChangelogs(
    selectedGPUs,
    selectedDateRange,
    dateRangeAvailableDates,
    workflowInfoBenchmarkType,
    changelogsEnabled,
  );

  const modelDbKeys = useMemo(
    () => DISPLAY_MODEL_TO_DB[selectedModel] ?? [selectedModel],
    [selectedModel],
  );
  const runNumbering = useMemo(() => {
    const map = new Map<string, number>();
    for (const c of changelogs) {
      const runs = dataRunsForDate(c.runConfigs, {
        modelDbKeys,
        selectedGPUs,
        selectedPrecisions,
        benchmarkType: selectedBenchmarkType,
      });
      numberDayRuns(c.date, runs, map);
    }
    return map;
  }, [changelogs, modelDbKeys, selectedGPUs, selectedPrecisions, selectedBenchmarkType]);

  useEffect(() => {
    const runConfigsByDate = new Map(changelogs.map((c) => [c.date, c.runConfigs]));
    const scope = {
      modelDbKeys,
      selectedGPUs,
      selectedPrecisions,
      benchmarkType: selectedBenchmarkType,
    };
    setSelectedDatesFromRunExpansion((prev) => {
      let changed = false;
      const out: string[] = [];
      for (const entry of prev) {
        if (isRunComparisonEntry(entry)) {
          out.push(entry);
          continue;
        }
        const rc = runConfigsByDate.get(entry);
        const runs = rc ? dataRunsForDate(rc, scope) : [];
        if (runs.length > 1) {
          changed = true;
          for (const run of runs) out.push(makeRunComparisonEntry(entry, run.runId));
        } else {
          out.push(entry);
        }
      }
      if (!changed) return prev;
      return [...new Set(out)];
    });
  }, [
    changelogs,
    modelDbKeys,
    selectedGPUs,
    selectedPrecisions,
    selectedBenchmarkType,
    selectedDates,
    setSelectedDatesFromRunExpansion,
  ]);

  const [viewModes, setViewModes] = useState<Record<number, InferenceViewMode>>({});
  const replayHandlesRef = useRef<Record<number, ReplayLauncherHandle | null>>({});
  const getViewMode = (index: number): InferenceViewMode => viewModes[index] ?? 'chart';
  const handleViewModeChange = (index: number, value: InferenceViewMode) => {
    // The phone toolbar moves between captions. Keep focus on the figure that survives the move.
    if (powerXLayout) {
      const figure = chartRootRef.current?.querySelector<HTMLElement>(
        `[id="${powerXPanelId}-${index}"]`,
      );
      figure?.focus({ preventScroll: true });
      if (figure && figure.getBoundingClientRect().top < 64) {
        figure.scrollIntoView({ block: 'start', behavior: 'instant' });
      }
    }
    setViewModes((prev) => ({ ...prev, [index]: value }));
    track('inference_view_changed', { view: value, chart_index: index });
  };
  const [scatterUtilizationHidden, setScatterUtilizationHidden] = useState<Record<string, number>>(
    {},
  );
  const reportUtilizationHidden = useCallback((chartId: string, points: number | null) => {
    setScatterUtilizationHidden((prev) => {
      if (points === null) {
        return chartId in prev
          ? Object.fromEntries(Object.entries(prev).filter(([id]) => id !== chartId))
          : prev;
      }
      return prev[chartId] === points ? prev : { ...prev, [chartId]: points };
    });
  }, []);

  const viewModeOptions = useMemo<SegmentedToggleOption<InferenceViewMode>[]>(
    () =>
      VIEW_MODE_OPTIONS.map((opt) => ({
        ...opt,
        label: opt.value === 'chart' ? t.chart : t.table,
      })),
    [t],
  );

  const {
    unofficialRunInfo,
    unofficialRunInfos,
    runIndexByUrl,
    getOverlayData,
    isUnofficialRun,
    isUnofficialRunRequested,
    activeOverlayHwTypes,
    localOfficialOverride,
  } = useUnofficialRun();
  const { tcoBasis, chipBasis, selectedDrafter, scenarioResolved } = useGlobalFilterSelection();
  const drafterHelp = powerXLayout && selectedDrafter && (
    <InfoHelp
      label={selectedDrafter.label}
      value="powerx-drafter"
      triggerTestId="engine-split-disclaimer"
    >
      {t.engineSplitDisclaimer}
    </InfoHelp>
  );
  const { setChipBasis } = useGlobalFilterActions();
  // Active tokens exist on AgentX only, so a fixed-sequence view falls back to all tokens.
  useEffect(() => {
    if (
      scenarioResolved &&
      selectedScenario !== Scenario.AgenticTraces &&
      storedYAxisMetric === 'y_measuredJPerActiveToken'
    ) {
      setSelectedYAxisMetric('y_measuredJPerTotalToken');
    }
  }, [scenarioResolved, selectedScenario, storedYAxisMetric, setSelectedYAxisMetric]);
  const chipBasisControl = useMemo(
    () => ({ value: chipBasis, onChange: setChipBasis, source: 'inference' }),
    [chipBasis, setChipBasis],
  );
  const readOnlyChipBasisControl = useMemo(
    () => ({ ...chipBasisControl, readOnly: true }),
    [chipBasisControl],
  );

  const overlayDataByChartType = useMemo(() => {
    if (!unofficialRunInfo || !getOverlayData) {
      return { e2e: null, interactivity: null, queryMean: null };
    }

    const overlayTokenBasis = tokenBasisForMetric(selectedYAxisMetric, tokenBasis);
    const e2eRaw = getOverlayData(
      selectedModel,
      selectedScenario,
      'e2e',
      overlayTokenBasis,
      chipBasis,
    );
    const interactivityRaw = getOverlayData(
      selectedModel,
      selectedScenario,
      'interactivity',
      overlayTokenBasis,
      chipBasis,
    );

    const getRunForRow = (row: InferenceData) => {
      const url = row.run_url ?? null;
      if (!url) return undefined;
      if (url in runIndexByUrl) {
        const info = unofficialRunInfos[runIndexByUrl[url]];
        return info ? { branch: info.branch, url: info.url } : undefined;
      }
      const idMatch = url.match(/\/runs\/(?<runId>\d+)/u);
      if (idMatch && idMatch[1] in runIndexByUrl) {
        const info = unofficialRunInfos[runIndexByUrl[idMatch[1]]];
        return info ? { branch: info.branch, url: info.url } : undefined;
      }
      return undefined;
    };

    const processData = (
      rawData: { data: InferenceData[]; hardwareConfig: any } | null,
      chartType: 'e2e' | 'interactivity',
      metric: string = selectedYAxisMetric,
    ): OverlayData | null => {
      if (!rawData || rawData.data.length === 0) return null;

      const tokenType = tokenMetricTypeForConfigKey(selectedYAxisMetric);
      // Overlay points follow the selected drafter's graph like official points do.
      const drafterData = rawData.data.filter((point) =>
        rowInDrafterVariant(selectedDrafter, point.spec_decoding, point.framework),
      );
      const memoryPricedData =
        memoryBasis === 'by-use' ? applyByUseMemoryCost(drafterData, tcoBasis) : drafterData;
      // The same custom cost and power entries official points get, so the overlay stays
      // on the chart under the custom-value metrics.
      const customCost =
        selectedYAxisMetric === 'y_costUser' || selectedYAxisMetric === 'y_tokensPerDollarUser';
      const customData =
        customCost && userCosts
          ? calculateCostsForGpus(memoryPricedData, userCosts, tcoBasis)
          : selectedYAxisMetric === 'y_powerUser' && userPowers
            ? calculatePowerForGpus(memoryPricedData, userPowers, tcoBasis)
            : memoryPricedData;
      const pricedData = usesTokenSalePricing(selectedYAxisMetric)
        ? applyTokenRevenuePricing(customData, tokenRevenuePricing)
        : customData;
      const overlay = overlayChartData(
        pricedData.filter((point) => supportsPointTokenMetric(point, tokenType)),
        rawData.hardwareConfig,
        chartType,
        metric,
        chartType === 'e2e' ? selectedE2eXAxisMetric : selectedXAxisMetric,
        {
          isAgentic: scenarioKind(selectedScenario) === 'agentic',
          selectedPercentile,
          fixedSequenceStatistic,
          tcoBasis,
          selectedXAxisMode,
          powerCompare,
          utilization,
          compareGpuPair,
        },
      );
      return (
        overlay && {
          ...overlay,
          label: unofficialRunInfo.branch,
          runUrl: unofficialRunInfo.url,
          getRunForRow,
        }
      );
    };

    const meanMetric = queryMeanMetric(selectedYAxisMetric);
    return {
      e2e: processData(e2eRaw, 'e2e'),
      interactivity: processData(interactivityRaw, 'interactivity'),
      // A median or P90 per query: what Mean draws from the run, for the left-out note.
      queryMean: meanMetric
        ? {
            e2e: processData(e2eRaw, 'e2e', meanMetric),
            interactivity: processData(interactivityRaw, 'interactivity', meanMetric),
          }
        : null,
    };
  }, [
    unofficialRunInfo,
    unofficialRunInfos,
    runIndexByUrl,
    getOverlayData,
    selectedModel,
    selectedDrafter,
    selectedScenario,
    selectedYAxisMetric,
    selectedXAxisMetric,
    selectedE2eXAxisMetric,
    selectedPercentile,
    fixedSequenceStatistic,
    powerCompare,
    selectedXAxisMode,
    tokenRevenuePricing,
    userCosts,
    userPowers,
    tcoBasis,
    tokenBasis,
    memoryBasis,
    utilization,
    chipBasis,
    compareGpuPair,
  ]);
  const unregisteredOverlayHardware = useMemo(() => {
    const bases = new Set<string>();
    for (const overlay of [overlayDataByChartType.e2e, overlayDataByChartType.interactivity]) {
      for (const hwKey of Object.keys(overlay?.hardwareConfig ?? {})) {
        if (!isKnownGpu(hwKey)) bases.add(hwKey.split('_')[0].toUpperCase());
      }
    }
    return [...bases].toSorted().join(', ');
  }, [overlayDataByChartType]);

  const overlayScope = useMemo(() => {
    const eligibleKeys = new Set<string>();
    for (const overlay of [overlayDataByChartType.e2e, overlayDataByChartType.interactivity]) {
      const points = [
        ...(overlay?.tableData ?? overlay?.data ?? []),
        ...(overlay?.clippedData ?? []).map((entry) => entry.point),
        ...(overlay?.utilizationBaseline?.hidden ?? []),
      ];
      for (const point of points) {
        const key = String(point.hwKey);
        if (
          selectedPrecisions.includes(point.precision) &&
          matchesQuickFilters(point, quickFilters)
        ) {
          eligibleKeys.add(key);
        }
      }
    }
    return eligibleKeys;
  }, [overlayDataByChartType, selectedPrecisions, quickFilters]);
  const officialScope = useMemo(() => {
    const eligibleKeys = new Set<string>();
    for (const graph of graphs) {
      const points = [
        ...(graph.tableData ?? [
          ...graph.data,
          ...(graph.clippedData ?? []).map((entry) => entry.point),
        ]),
        ...(graph.utilizationBaseline?.hidden ?? []),
      ];
      for (const point of points) {
        if (
          selectedPrecisions.includes(point.precision) &&
          matchesQuickFilters(point, quickFilters)
        ) {
          eligibleKeys.add(String(point.hwKey));
        }
      }
    }
    return eligibleKeys;
  }, [graphs, selectedPrecisions, quickFilters]);
  const scopedBestSelections = useMemo(() => {
    if (!bestPerSku) return { official: officialScope, overlay: overlayScope };
    const wantedType = selectedXAxisMode === 'interactivity' ? 'interactivity' : 'e2e';
    const graph = graphs.find((candidate) => candidate.chartDefinition.chartType === wantedType);
    const direction =
      graph?.chartDefinition[`${selectedYAxisMetric}_roofline` as keyof ChartDefinition];
    if (
      !graph ||
      (direction !== 'upper_right' &&
        direction !== 'upper_left' &&
        direction !== 'lower_left' &&
        direction !== 'lower_right')
    ) {
      return { official: officialScope, overlay: overlayScope };
    }
    const overlay = overlayDataByChartType[wantedType];
    const officialBest = bestSeriesPerSku(skuColumns(graph.data), direction, selectedPrecisions);
    const overlayBest = bestSeriesPerSku(
      skuColumns(overlay?.data ?? []),
      direction,
      selectedPrecisions,
    );
    return {
      official: officialBest.size > 0 ? officialBest : officialScope,
      overlay: overlayBest.size > 0 ? overlayBest : overlayScope,
    };
  }, [
    bestPerSku,
    graphs,
    officialScope,
    overlayDataByChartType,
    overlayScope,
    selectedXAxisMode,
    selectedYAxisMetric,
    selectedPrecisions,
  ]);
  const overlayRowsScopeKey = `${selectedModel}|${selectedScenario}|${selectedPrecisions.join(
    ',',
  )}|${unofficialRunInfos.map((run) => run.url).join(',')}|official:${[...officialScope]
    .toSorted()
    .join(',')}|overlay:${[...overlayScope].toSorted().join(',')}`;
  const selectedOfficialHwTypes = isUnofficialRun
    ? (localOfficialOverride ?? activeHwTypes)
    : activeHwTypes;
  const scopedActiveOverlayHwTypes = useMemo(
    () => new Set([...activeOverlayHwTypes].filter((key) => overlayScope.has(key))),
    [activeOverlayHwTypes, overlayScope],
  );
  const captionHwKeys = useMemo(
    () => new Set([...selectedOfficialHwTypes, ...scopedActiveOverlayHwTypes]),
    [selectedOfficialHwTypes, scopedActiveOverlayHwTypes],
  );
  const overlayScopeRegistration = useMemo(
    () =>
      isUnofficialRun
        ? {
            scopeKey: overlayRowsScopeKey,
            officialHwTypes: officialScope,
            overlayHwTypes: overlayScope,
            bestOfficialHwTypes: scopedBestSelections.official,
            bestOverlayHwTypes: scopedBestSelections.overlay,
            bestPerSku,
            requestedOfficialHwTypes: requestedHwTypes,
            ready: !loading || officialScope.size > 0,
          }
        : null,
    [
      isUnofficialRun,
      overlayRowsScopeKey,
      officialScope,
      overlayScope,
      scopedBestSelections,
      bestPerSku,
      requestedHwTypes,
      loading,
      activeOverlayHwTypes,
      localOfficialOverride,
    ],
  );
  useOverlayScopeReconciliation(overlayScopeRegistration);

  const visibleComparisonRows = useCallback(
    (
      officialRows: InferenceData[],
      overlay: Pick<OverlayData, 'data'> | null | undefined,
      // Series to show in place of the legend's, as the left-out note's Best per SKU count needs.
      series?: { official?: ReadonlySet<string>; overlay?: ReadonlySet<string> },
    ) => {
      const eligibleOfficialRows = officialRows.filter(
        (point) =>
          selectedPrecisions.includes(point.precision) && matchesQuickFilters(point, quickFilters),
      );
      const eligibleOverlayRows = (overlay?.data ?? []).filter(
        (point) =>
          selectedPrecisions.includes(point.precision) && matchesQuickFilters(point, quickFilters),
      );
      const availableOfficialKeys = new Set(
        eligibleOfficialRows.map((point) => String(point.hwKey)),
      );
      const availableOverlayKeys = new Set(eligibleOverlayRows.map((point) => String(point.hwKey)));
      const activeOfficialKeys = new Set(
        [...(series?.official ?? selectedOfficialHwTypes)].filter((key) =>
          availableOfficialKeys.has(key),
        ),
      );
      const officialKeys = activeOfficialKeys;
      const overlayKeys = new Set(
        [...(series?.overlay ?? scopedActiveOverlayHwTypes)].filter((key) =>
          availableOverlayKeys.has(key),
        ),
      );

      return {
        officialRows: eligibleOfficialRows.filter((point) => officialKeys.has(String(point.hwKey))),
        overlayRows: eligibleOverlayRows.filter((point) => overlayKeys.has(String(point.hwKey))),
      };
    },
    [selectedPrecisions, quickFilters, selectedOfficialHwTypes, scopedActiveOverlayHwTypes],
  );
  const visibleDateComparisonRows = useCallback(
    (officialRows: InferenceData[], overlay: OverlayData | null | undefined) => ({
      officialRows: officialRows.filter(
        (point) =>
          !point.powerVariant &&
          selectedPrecisions.includes(point.precision) &&
          matchesQuickFilters(point, quickFilters) &&
          activeDates.has(`${point.date}_${point.hwKey}`),
      ),
      overlayRows: visibleComparisonRows([], overlay).overlayRows.filter(
        (point) => !point.powerVariant,
      ),
    }),
    [selectedPrecisions, quickFilters, activeDates, visibleComparisonRows],
  );
  const visibleTableRows = useCallback(
    (
      graph: Pick<OverlayData, 'data' | 'clippedData' | 'tableData'>,
      overlay: OverlayData | null | undefined,
      dateComparison: boolean,
    ) =>
      (dateComparison ? visibleDateComparisonRows : visibleComparisonRows)(
        tableRows(graph),
        overlay && { ...overlay, data: tableRows(overlay) },
      ),
    [visibleComparisonRows, visibleDateComparisonRows],
  );
  // The rows the table, CSV and power note list under the PowerX GPU role.
  const roleRows = <T extends InferenceData>(rows: T[]) =>
    powerXSurface ? powerRoleTableRows(rows, powerRole, selectedYAxisMetric) : rows;

  const isFirstLoad = loading && graphs.length === 0;
  const isRefetching = refreshing && graphs.length > 0;

  const effectiveGraphs = useMemo<RenderableGraph[]>(() => {
    if (graphs.length > 0) return graphs;
    if (!overlayDataByChartType.e2e && !overlayDataByChartType.interactivity) return graphs;
    return (chartDefinitions as ChartDefinition[]).map((chartDefinition) => ({
      model: selectedModel,
      sequence: selectedScenario,
      chartDefinition,
      data: [] as InferenceData[],
      clippedData: [],
      tableData: undefined,
    }));
  }, [graphs, overlayDataByChartType, selectedModel, selectedScenario]);

  const visibleGraphs = useMemo(() => {
    const wantedType = selectedXAxisMode === 'interactivity' ? 'interactivity' : 'e2e';
    const filtered = effectiveGraphs.filter((g) => g.chartDefinition.chartType === wantedType);
    return filtered.length > 0 ? filtered : effectiveGraphs;
  }, [effectiveGraphs, selectedXAxisMode]);

  // The PowerX note counts what Mean would show in the same view that the median or P90 cannot,
  // from the official rows and the overlay run alike.
  const queryEnergyOmitted = useMemo(() => {
    const meanMetric = queryMeanMetric(selectedYAxisMetric);
    const graph = visibleGraphs[0];
    if (!meanMetric || !graph) return 0;
    const dateComparison =
      selectedGPUs.length > 0 &&
      Boolean(
        (selectedDateRange.startDate && selectedDateRange.endDate) || selectedDates.length > 0,
      );
    const roofline = graph.chartDefinition[`${meanMetric}_roofline` as keyof ChartDefinition];
    const direction =
      roofline === 'upper_right' ||
      roofline === 'upper_left' ||
      roofline === 'lower_left' ||
      roofline === 'lower_right'
        ? roofline
        : undefined;
    const overlayMean =
      overlayDataByChartType.queryMean?.[
        graph.chartDefinition.chartType === 'e2e' ? 'e2e' : 'interactivity'
      ];
    const official = 'queryEnergyOmitted' in graph ? graph.queryEnergyOmitted : undefined;
    const overlay = overlayMean
      ? queryEnergyOmittedRows(overlayMean, selectedYAxisMetric, direction)
      : undefined;
    // Best per SKU ranks each SKU's series by the metric shown, so a SKU whose best series has no
    // split drops out of the median's and P90's picks; Mean's picks are what Mean would show.
    const meanBest = (rows: readonly InferenceData[] | undefined) => {
      if (!bestPerSku || !rows || !direction) return undefined;
      const best = bestSeriesPerSku(skuColumns(rows), direction, selectedPrecisions);
      return best.size > 0 ? best : undefined;
    };
    const series = { official: meanBest(official?.mean), overlay: meanBest(overlay?.mean) };
    const visible = (officialRows: InferenceData[], overlayRows: InferenceData[]) =>
      dateComparison
        ? visibleDateComparisonRows(
            officialRows,
            overlayMean && { ...overlayMean, data: overlayRows },
          )
        : visibleComparisonRows(officialRows, { data: overlayRows }, series);
    const roles = (rows: InferenceData[]) =>
      powerXSurface ? powerRoleTableRows(rows, powerRole, meanMetric) : rows;
    const view = { table: (viewModes[0] ?? 'chart') === 'table', optimalOnly: hideNonOptimal };
    return (
      shownQueryEnergyOmitted(official, view, (rows) => roles(visible(rows, []).officialRows)) +
      shownQueryEnergyOmitted(overlay, view, (rows) => roles(visible([], rows).overlayRows))
    );
  }, [
    selectedYAxisMetric,
    selectedGPUs,
    selectedDateRange,
    selectedDates,
    selectedPrecisions,
    visibleGraphs,
    overlayDataByChartType,
    bestPerSku,
    viewModes,
    hideNonOptimal,
    visibleComparisonRows,
    visibleDateComparisonRows,
    powerXSurface,
    powerRole,
  ]);

  const isAgenticScenario = scenarioKind(selectedScenario) === 'agentic';
  const residentPointIds = useMemo(() => {
    if (!isAgenticScenario) return [] as number[];
    const ids = new Set<number>();
    for (const graph of visibleGraphs) {
      const points = graph.tableData ?? [
        ...graph.data,
        ...(graph.clippedData ?? []).map((entry) => entry.point),
      ];
      for (const point of points) {
        if (
          selectedPrecisions.includes(point.precision) &&
          point.benchmark_type === 'agentic_traces' &&
          isPersistedBenchmarkId(point.id)
        ) {
          ids.add(point.id);
        }
      }
    }
    return [...ids];
  }, [isAgenticScenario, selectedPrecisions, visibleGraphs]);
  // PowerX drops the ISL/OSL footer line, so it never asks for the sketches either. The overlay
  // gate uses the requested flag: official chart data can land before the overlay run's.
  const residentSequenceLengthsQuery = useResidentSequenceLengths(
    residentPointIds,
    isAgenticScenario && !isUnofficialRunRequested && !powerXSurface,
  );
  const residentSequenceLengths =
    residentSequenceLengthsQuery.data?.coveredPoints ===
    residentSequenceLengthsQuery.data?.requestedPoints
      ? residentSequenceLengthsQuery.data
      : null;
  const useDerivedXAxis = isAgenticScenario && isAgenticOnlyXAxisMode(selectedXAxisMode);
  const derivedTargetIds = useMemo(() => {
    if (!useDerivedXAxis) return [] as number[];
    const ids = new Set<number>();
    for (const graph of visibleGraphs) {
      const points = graph.tableData ?? [
        ...graph.data,
        ...(graph.clippedData ?? []).map((entry) => entry.point),
      ];
      for (const point of points) {
        if (point.benchmark_type === 'agentic_traces' && isPersistedBenchmarkId(point.id)) {
          ids.add(point.id);
        }
      }
    }
    return [...ids];
  }, [useDerivedXAxis, visibleGraphs]);
  const derivedQuery = useDerivedAgenticMetrics(derivedTargetIds, isAgenticScenario);
  const derivedMetrics = derivedQuery.data;
  const isDerivedXAxisLoading =
    useDerivedXAxis &&
    derivedTargetIds.length > 0 &&
    (derivedQuery.isPending || derivedQuery.isFetching) &&
    !derivedMetrics;
  const derivedSpec = useDerivedXAxis ? DERIVED_X_MODE_SPECS[selectedXAxisMode] : undefined;

  const renderableGraphs = useMemo(() => {
    if (!isAgenticScenario) return visibleGraphs;
    if (!derivedMetrics) {
      if (!derivedSpec && derivedTargetIds.length === 0) return visibleGraphs;
      return visibleGraphs.map((graph) => ({
        ...graph,
        data: [],
        clippedData: [],
        tableData: graph.tableData ? [] : undefined,
        utilizationBaseline: undefined,
      }));
    }
    return visibleGraphs.map((graph) => {
      const rooflineKey = `${selectedYAxisMetric}_roofline` as keyof typeof graph.chartDefinition;
      const configuredCorner = graph.chartDefinition[rooflineKey] as RooflineDirection | undefined;
      const derivedCorner =
        graph.chartDefinition.chartType === 'e2e'
          ? derivedModeRoofline(configuredCorner, true)
          : configuredCorner;

      const preparePoint = (point: InferenceData): InferenceData | null => {
        const pointId = isPersistedBenchmarkId(point.id) ? point.id : null;
        if (!derivedSpec) return point;
        if (pointId === null) return null;
        const raw = derivedSpec.value(derivedMetrics[pointId], selectedPercentile);
        if (raw === null || raw === undefined || !Number.isFinite(raw)) return null;
        return { ...point, x: derivedSpec.toX(raw) };
      };

      const placed = placeChartOnX(graph, preparePoint);
      if (!derivedSpec) return placed;

      const chartDefinition = {
        ...graph.chartDefinition,
        x_scale_field: derivedSpec.xField(selectedPercentile),
        x_label: derivedSpec.xLabel(selectedPercentile.toUpperCase()),
        x_labelZh: (derivedSpec.xLabelZh ?? derivedSpec.xLabel)(selectedPercentile.toUpperCase()),
        y_latency_limit: undefined,
        ...(derivedCorner ? { [rooflineKey]: derivedCorner } : {}),
      };
      return { ...placed, chartDefinition };
    });
  }, [
    isAgenticScenario,
    derivedSpec,
    derivedTargetIds.length,
    selectedXAxisMode,
    visibleGraphs,
    derivedMetrics,
    selectedYAxisMetric,
    selectedPercentile,
  ]);

  const utilizationHiddenPoints = (
    graph: (typeof renderableGraphs)[number],
    graphIndex: number,
  ): number => {
    const reported = scatterUtilizationHidden[`chart-${graphIndex}`];
    if (reported !== undefined) return reported;
    const overlay = overlayDataByChartType[graph.chartDefinition.chartType];
    const isGpuComparison =
      selectedGPUs.length > 0 &&
      ((selectedDateRange.startDate && selectedDateRange.endDate) || selectedDates.length > 0);
    const hiddenRows = (isGpuComparison ? visibleDateComparisonRows : visibleComparisonRows)(
      graph.utilizationBaseline?.hidden ?? [],
      overlay?.utilizationBaseline && { ...overlay, data: overlay.utilizationBaseline.hidden },
    );
    return hiddenRows.officialRows.length + hiddenRows.overlayRows.length;
  };

  const renderChartButtons = (graph: (typeof renderableGraphs)[number], graphIndex: number) => {
    const isTimelineMode = Boolean(
      selectedDateRange.startDate && selectedDateRange.endDate && selectedGPUs.length > 0,
    );
    const replayAvailable = getViewMode(graphIndex) === 'chart' && !isTimelineMode;
    const isGpuComparison =
      selectedGPUs.length > 0 &&
      ((selectedDateRange.startDate && selectedDateRange.endDate) || selectedDates.length > 0);
    return (
      <ChartButtons
        chartId={`chart-${graphIndex}`}
        analyticsContext={selectionAnalyticsContext({
          model: selectedModel,
          sequence: selectedScenario,
          precisions: selectedPrecisions,
          gpuCount: selectedOfficialHwTypes.size,
        })}
        mobileVisible
        className={`md:absolute md:right-6 md:top-6 md:z-10 md:mb-0 ${powerXLayout ? 'max-md:justify-between' : ''}`}
        analyticsPrefix={
          isTimelineMode
            ? 'gpu_timeseries'
            : graph.chartDefinition.chartType === 'e2e'
              ? 'latency'
              : 'interactivity'
        }
        leadingControls={
          <SegmentedToggle
            value={getViewMode(graphIndex)}
            options={viewModeOptions}
            onValueChange={(v) => handleViewModeChange(graphIndex, v)}
            ariaLabel={t.viewMode}
            testId={`inference-view-toggle-${graphIndex}`}
          />
        }
        hideImageExport={getViewMode(graphIndex) === 'table'}
        onExportPng={
          neonAvailable && !neonEnabled && !isGpuComparison && !powerXSurface && !embedded
            ? offerNeon
            : undefined
        }
        setIsLegendExpanded={setIsLegendExpanded}
        // The legend carries preview and issue notices on narrow plots and the Energy view.
        hideLegendOnExport={
          showLineLabels &&
          !(powerXSurface && (narrowViewport || powerXTab === 'energy') && !isTimelineMode)
        }
        exportFileName={`InferenceX_${selectedModel}_${graph.chartDefinition.chartType}`}
        onExportMp4={
          replayAvailable ? () => replayHandlesRef.current[graphIndex]?.open() : undefined
        }
        onExportCsv={async () => {
          const { inferenceChartToCsv } = await import('@/lib/export/csv-export-helpers');
          const overlay = overlayDataByChartType[graph.chartDefinition.chartType];
          const { officialRows: visibleData, overlayRows: visibleOverlayRowsForExport } =
            getViewMode(graphIndex) === 'table'
              ? visibleTableRows(graph, overlay, Boolean(isGpuComparison))
              : isGpuComparison
                ? visibleDateComparisonRows(graph.data, overlay)
                : visibleComparisonRows(graph.data, overlay);
          const { headers, rows } = inferenceChartToCsv(
            roleRows(visibleData),
            graph.model,
            graph.sequence,
            roleRows(visibleOverlayRowsForExport),
            {
              // CSV headers stay English so one schema serves every locale.
              yHeader: yMetricLabel(graph.chartDefinition, 'en'),
              yPath: (graph.chartDefinition as ChartDefinition)[selectedYAxisMetric] as string,
              xHeader: xAxisLabel(graph.chartDefinition, 'en'),
            },
            powerRole,
          );
          const issueNotes = matchKnownConfigIssues(graph.model, [
            ...visibleData,
            ...visibleOverlayRowsForExport,
          ]).map((issue) =>
            knownIssueCsvNote(issue, getDisplayLabel(getHardwareConfig(issue.hwKey))),
          );
          exportToCsv(
            `InferenceX_${selectedModel}_${graph.sequence}_${graph.chartDefinition.chartType}`,
            headers,
            rows,
            // The fixed input/output throughput columns follow the chip basis on
            // every metric, not just the plotted one.
            [
              // Scope of this file: what the reader would need to rebuild the same view.
              `Scope: ${graph.sequence}, precisions ${selectedPrecisions.join('|') || 'all'}, ${getViewMode(graphIndex)} view, optimal only ${hideNonOptimal ? 'on' : 'off'}, ${rows.length} rows (${roleRows(visibleOverlayRowsForExport).length} unofficial)`,
              ...issueNotes,
              chipBasisCsvNote(chipBasis, locale),
              ...(utilization < UTILIZATION_DEFAULT && utilizationAppliesTo(selectedYAxisMetric)
                ? [
                    utilizationCsvNote(
                      utilization,
                      utilizationHiddenPoints(graph, graphIndex),
                      locale,
                    ),
                  ]
                : []),
            ],
          );
        }}
      />
    );
  };

  // PowerX: the visible plotted points.
  const powerXVisibleRows = useMemo(() => {
    const graph = renderableGraphs[0];
    if (!powerXLayout || !graph) return null;
    const overlay = overlayDataByChartType[graph.chartDefinition.chartType];
    const isGpuComparison =
      selectedGPUs.length > 0 &&
      ((selectedDateRange.startDate && selectedDateRange.endDate) || selectedDates.length > 0);
    const { officialRows, overlayRows } = isGpuComparison
      ? visibleDateComparisonRows(graph.data, overlay)
      : visibleComparisonRows(graph.data, overlay);
    return [...officialRows, ...overlayRows];
  }, [
    powerXLayout,
    renderableGraphs,
    selectedXAxisMode,
    overlayDataByChartType,
    selectedGPUs.length,
    selectedDateRange.startDate,
    selectedDateRange.endDate,
    selectedDates.length,
    visibleDateComparisonRows,
    visibleComparisonRows,
  ]);
  // Compare at and its slider stay inside the interactivity range the visible GPUs cover.
  const setPowerXCompareRange = useSetPowerXCompareRange();
  const powerXCoveredInteractivity = useMemo(
    () =>
      powerXVisibleRows &&
      powerXCoveredRangeOfRows(
        powerXVisibleRows,
        renderableGraphs[0]?.chartDefinition.x_scale_field,
      ),
    [powerXVisibleRows, renderableGraphs],
  );
  const powerXCompareAxis = video?.x ?? 'tokens';
  useEffect(() => {
    setPowerXCompareRange?.(powerXCoveredInteractivity, powerXCompareAxis);
  }, [setPowerXCompareRange, powerXCoveredInteractivity, powerXCompareAxis]);
  // The PUEs Breakdown's Facility switch names: one per visible system with a modeled stack.
  const powerXBreakdownPues = useMemo(
    () =>
      powerXTab === 'breakdown'
        ? (renderableGraphs[0]?.data ?? []).flatMap((point) =>
            point.modeledSystemPower?.status === 'supported' ? [point.modeledSystemPower.pue] : [],
          )
        : [],
    [powerXTab, renderableGraphs],
  );

  const displayGraphs =
    isFirstLoad || isDerivedXAxisLoading
      ? [
          <Card key="skeleton-0">
            <ChartCardSkeleton />
          </Card>,
        ]
      : renderableGraphs.length === 0
        ? [
            <EmptyState key="empty-0" data-testid="chart-empty-state" className="min-h-80">
              {selectedPowerBasis === 'utility-modeled'
                ? ALL_IN_MEASURED_EMPTY[locale]
                : t.noChartData}
            </EmptyState>,
          ]
        : renderableGraphs.map((graph, graphIndex) => {
            const resolvedXLabel = xAxisLabel(graph.chartDefinition, locale);
            const isTimelineMode = Boolean(
              selectedDateRange.startDate && selectedDateRange.endDate && selectedGPUs.length > 0,
            );
            const replayAvailable = getViewMode(graphIndex) === 'chart' && !isTimelineMode;
            const isGpuComparison =
              selectedGPUs.length > 0 &&
              ((selectedDateRange.startDate && selectedDateRange.endDate) ||
                selectedDates.length > 0);
            const powerXBreakdownOnly =
              powerXLayout && powerXTab === 'breakdown' && !isGpuComparison;
            const footerOverlay = overlayDataByChartType[graph.chartDefinition.chartType];
            const footerPoints = [
              ...graph.data,
              ...(footerOverlay?.data ?? []),
              ...(footerOverlay?.clippedData ?? []).map((entry) => entry.point),
            ];
            const hasOffloadHalo =
              showOffloadingLabel && footerPoints.some((point) => point.offload_mode === 'on');
            const footerOfficialRows = [
              ...graph.data,
              ...(graph.clippedData ?? []).map((entry) => entry.point),
            ];
            const footerOverlayRows = footerOverlay
              ? {
                  ...footerOverlay,
                  data: [
                    ...footerOverlay.data,
                    ...(footerOverlay.clippedData ?? []).map((entry) => entry.point),
                  ],
                }
              : footerOverlay;
            const selectedFooterRows = isGpuComparison
              ? visibleDateComparisonRows(footerOfficialRows, footerOverlayRows)
              : visibleComparisonRows(footerOfficialRows, footerOverlayRows);
            const hasAtomSeries = [
              ...selectedFooterRows.officialRows,
              ...selectedFooterRows.overlayRows,
            ].some(
              (point) =>
                point.framework !== undefined &&
                getFrameworkLabel(point.framework).includes(ATOM_FOOTNOTE_MARKER),
            );
            // Only a drawn scatter can leave points out; the Breakdown panels carry their own note.
            const unplottedRows =
              getViewMode(graphIndex) === 'chart' && !powerXBreakdownOnly
                ? visibleTableRows(graph, footerOverlay, Boolean(isGpuComparison))
                : null;
            const unplottedPower =
              unplottedRows &&
              unplottedModeledPower(
                roleRows(unplottedRows.officialRows),
                roleRows(unplottedRows.overlayRows),
                selectedYAxisMetric,
                // GPU and date comparisons draw no compare lines (`GPUGraph` gets base points only).
                isGpuComparison ? 'none' : powerCompare,
                (point) => overlayRunIndex(point.run_url ?? null, runIndexByUrl),
              );
            const utilizationHidden =
              unplottedPower?.missing === 'points' ? 0 : utilizationHiddenPoints(graph, graphIndex);
            const footerNotices =
              (residentSequenceLengths && !minimalChrome && !powerXSurface) ||
              unplottedPower ||
              utilizationHidden > 0 ? (
                <>
                  {utilizationHidden > 0 && (
                    <UtilizationHiddenNote points={utilizationHidden} pct={utilization} />
                  )}
                  {unplottedPower && (
                    <UnplottedPowerNote
                      summary={unplottedPower}
                      labelStyle={powerXSurface ? 'count' : 'basis'}
                      // The table shows the status column only for an all-in metric, and an
                      // embed hides the Chart/Table toggle that leads back.
                      onShowTable={
                        unplottedPower.missing === 'points' && !minimalChrome
                          ? () => handleViewModeChange(graphIndex, 'table')
                          : undefined
                      }
                    />
                  )}
                  {residentSequenceLengths && !minimalChrome && !powerXSurface && (
                    <p
                      className="text-3xs leading-tight text-muted-foreground/70"
                      data-testid="resident-sequence-lengths"
                    >
                      {t.completedSequenceLengths(
                        residentSequenceLengths.isl.n.toLocaleString(
                          locale === 'zh' ? 'zh-CN' : 'en-US',
                        ),
                      )}{' '}
                      · ISL p50 {formatTokenLength(residentSequenceLengths.isl.p50)} · p75{' '}
                      {formatTokenLength(residentSequenceLengths.isl.p75)} · p90{' '}
                      {formatTokenLength(residentSequenceLengths.isl.p90)} · p95{' '}
                      {formatTokenLength(residentSequenceLengths.isl.p95)} · p99{' '}
                      {formatTokenLength(residentSequenceLengths.isl.p99)} | OSL p50{' '}
                      {formatTokenLength(residentSequenceLengths.osl.p50)} · p75{' '}
                      {formatTokenLength(residentSequenceLengths.osl.p75)} · p90{' '}
                      {formatTokenLength(residentSequenceLengths.osl.p90)} · p95{' '}
                      {formatTokenLength(residentSequenceLengths.osl.p95)} · p99{' '}
                      {formatTokenLength(residentSequenceLengths.osl.p99)}
                    </p>
                  )}
                </>
              ) : undefined;
            const costAssumptions = minimalChrome
              ? null
              : metricCostAssumptions(selectedYAxisMetric, tcoBasis, userCosts);
            const footerCostBases = costAssumptions
              ? plottedChipBases(
                  [
                    ...[...selectedFooterRows.officialRows, ...selectedFooterRows.overlayRows].map(
                      (point) => String(point.hwKey),
                    ),
                    ...costAssumptions.blankedBases,
                  ],
                  (base) =>
                    base in costAssumptions.values || costAssumptions.blankedBases.includes(base),
                )
              : [];
            const footerHasMixedPools =
              footerCostBases.length > 0 &&
              [...selectedFooterRows.officialRows, ...selectedFooterRows.overlayRows].some(
                (point) => mixedPoolHardware(point),
              );
            // Breakdown's chip comparison and parts from the plotted rows (official and overlay),
            // drawn in place of the chart (powerXBreakdownOnly) or under it.
            const renderBreakdownPanels = () => {
              const { officialRows, overlayRows } = isGpuComparison
                ? visibleDateComparisonRows(graph.data, footerOverlay)
                : visibleComparisonRows(graph.data, footerOverlay);
              return (
                <PowerAnalysisPanels
                  chartId={`chart-${graphIndex}`}
                  contextLabel={`${getModelLabel(selectedModel)} · ${getScenarioLabel(selectedScenario)}`}
                  data={[...officialRows, ...overlayRows]}
                  overlayData={overlayRows}
                  xField={graph.chartDefinition.x_scale_field as keyof AggDataEntry}
                  xLabel={resolvedXLabel}
                  role={powerRole}
                  placement="before"
                  breakdownView={powerXBreakdownView}
                  onBreakdownViewChange={powerXLayout ? undefined : changePowerXBreakdownView}
                  highContrastKeys={highContrastKeys}
                />
              );
            };
            return (
              <section key={graphIndex}>
                <figure
                  data-testid="chart-figure"
                  id={powerXLayout ? `${powerXPanelId}-${graphIndex}` : undefined}
                  tabIndex={powerXLayout ? -1 : undefined}
                  aria-label={powerXLayout ? getModelLabel(graph.model as Model) : undefined}
                  className="relative min-w-0 focus:scroll-mt-16"
                >
                  {/* Breakdown has no chart to export: Download PNG captures the card, at the
                      width its rows have on screen. */}
                  <Card
                    data-coach-mark-root=""
                    className="relative"
                    id={powerXBreakdownOnly ? `chart-${graphIndex}` : undefined}
                    data-export-width={powerXBreakdownOnly ? 'live' : undefined}
                  >
                    {!minimalChrome && renderChartButtons(graph, graphIndex)}
                    {(() => {
                      const metricTitle = metricChartTitle(
                        graph.chartDefinition,
                        selectedYAxisMetric,
                        locale,
                      );
                      const workload =
                        powerXLayout && isAgenticScenario
                          ? 'AgentX'
                          : getScenarioLabel(graph.sequence as Scenario, locale);
                      const powerHeading = powerXSurface
                        ? powerXChartHeading(
                            selectedYAxisMetric,
                            metricTitle,
                            locale,
                            powerCompare === 'none' || Boolean(isGpuComparison),
                            uncachedEnergy,
                          )
                        : null;
                      const chartHeading = (
                        <>
                          <div
                            className={`flex items-start gap-1 ${minimalChrome ? '' : 'md:pr-64'}`}
                          >
                            <Heading
                              as="h2"
                              level="card"
                              className={powerXLayout ? 'powerx-heading' : undefined}
                              logo={<ModelLogo model={graph.model as Model} className="size-6" />}
                            >
                              <span className="chart-heading-context">
                                {getModelLabel(graph.model as Model)}
                                {!isRegisteredModel(graph.model) &&
                                  !isVideoModelId(graph.model) && (
                                    <span data-testid="unregistered-model-label">
                                      {t.unregisteredModel}
                                    </span>
                                  )}
                                {powerXLayout &&
                                  selectedDrafter &&
                                  ` · ${locale === 'zh' ? selectedDrafter.labelZh : selectedDrafter.label}`}
                                {powerXLayout ? ' · ' : ' '}
                                {workload}
                                {powerXLayout ? ' · ' : ' '}
                              </span>
                              {powerXRoleTitle(
                                surfaceMetricText(
                                  powerHeading?.name ?? metricTitle,
                                  powerXSurface,
                                  locale,
                                ),
                                powerRole,
                                locale,
                              )}
                              {powerHeading?.suffix && (
                                <span className="chart-heading-context">{powerHeading.suffix}</span>
                              )}
                              {utilization < UTILIZATION_DEFAULT &&
                                utilizationAppliesTo(selectedYAxisMetric) && (
                                  <span data-testid="chart-utilization-qualifier">
                                    {UTILIZATION_QUALIFIER[locale](utilization)}
                                  </span>
                                )}
                              {powerXLayout && phoneViewport && (
                                <span className="powerx-axis-summary hidden text-sm font-normal text-muted-foreground">
                                  {powerHeading?.unit && `${powerHeading.unit} · `}
                                  {workload}
                                </span>
                              )}
                              <HeadingQualifier>
                                {(() => {
                                  // Neither the trace nor the Breakdown bars plot against x.
                                  if (isPowerTimeline || powerXBreakdownOnly) return null;
                                  if (!isAgenticScenario) {
                                    const heading = String(graph.chartDefinition.heading);
                                    if (locale !== 'zh') return heading;
                                    return graph.chartDefinition.headingZh ?? zhHeading(heading);
                                  }
                                  const xField = graph.chartDefinition.x_scale_field;
                                  if (xField?.endsWith('_ttft')) {
                                    const percentile = xField.replace(/_ttft$/u, '');
                                    return t.vsTtft(
                                      percentile === 'median' ? 'Median' : percentile.toUpperCase(),
                                    );
                                  }

                                  if (graph.chartDefinition.chartType === 'e2e') {
                                    const modeSpec = DERIVED_X_MODE_SPECS[selectedXAxisMode];
                                    if (modeSpec) {
                                      const heading =
                                        locale === 'zh' && modeSpec.headingZh
                                          ? modeSpec.headingZh
                                          : modeSpec.heading;
                                      return heading(selectedPercentile.toUpperCase());
                                    }
                                    return isAgenticScenario
                                      ? t.vsE2eLatency(selectedPercentile.toUpperCase())
                                      : t.vsE2eLatency();
                                  }

                                  const configured = graph.chartDefinition.heading;
                                  return locale === 'zh'
                                    ? zhHeading(String(configured))
                                    : configured;
                                })()}
                              </HeadingQualifier>
                            </Heading>
                            {!phoneViewport && drafterHelp}
                            {embedded && !minimalChrome && (
                              <OptionInfo
                                label={metricOptionTitle(
                                  selectedYAxisMetric.replace(/^y_/u, '') as MetricKey,
                                  locale,
                                )}
                                value={selectedYAxisMetric}
                              >
                                <MetricExplanation
                                  metricKey={selectedYAxisMetric.replace(/^y_/u, '') as MetricKey}
                                />
                              </OptionInfo>
                            )}
                          </div>
                          {unregisteredOverlayHardware && (
                            <p
                              data-testid="unregistered-hardware-label"
                              className="text-muted-foreground text-sm"
                            >
                              {t.unregisteredHardware(unregisteredOverlayHardware)}
                            </p>
                          )}
                          {!powerXLayout && selectedDrafter && (
                            <p
                              className="mt-1 text-xs text-muted-foreground"
                              data-testid="engine-split-disclaimer"
                            >
                              {t.engineSplitDisclaimer}
                            </p>
                          )}
                        </>
                      );
                      const chartContext = (
                        <div>
                          <ResultContext
                            locale={locale}
                            scenario={
                              !powerXSurface && !embedded && !minimalChrome ? (
                                <InferenceScenarioSelector
                                  variant="caption"
                                  id={
                                    graphIndex === 0
                                      ? 'scenario-select'
                                      : `scenario-select-${graphIndex}`
                                  }
                                />
                              ) : undefined
                            }
                            deprecated={isModelDeprecated(selectedModel)}
                            precision={
                              embedded
                                ? selectedPrecisions
                                    .map((precision) => getPrecisionLabel(precision as Precision))
                                    .join(', ')
                                : undefined
                            }
                            costTier={(() => {
                              const tier = metricCostTier(
                                selectedYAxisMetric.replace(/^y_/u, '') as MetricKey,
                              );
                              if (!tier) return undefined;
                              return embedded || minimalChrome
                                ? costTierLabel(tier, locale)
                                : costTierOptionLabel(tier, locale);
                            })()}
                            costTierControl={
                              embedded || minimalChrome ? undefined : <CostTierSelector footer />
                            }
                            tcoBasis={
                              <>
                                <TcoBasisCaption
                                  hardwareKeys={captionHwKeys}
                                  source="inference"
                                  interactive={!embedded && !minimalChrome}
                                  footer
                                />
                                <MemoryBasisCaption interactive={!embedded && !minimalChrome} />
                              </>
                            }
                            chipBasis={
                              !minimalChrome && CHIP_BASIS_METRICS.has(selectedYAxisMetric) ? (
                                <ChipBasisCaption control={chipBasisControl} />
                              ) : undefined
                            }
                            date={selectedRunDate}
                            dates={
                              minimalChrome ? selectedDates.map(comparisonEntryDate) : selectedDates
                            }
                            dateRange={
                              selectedDateRange.startDate && selectedDateRange.endDate
                                ? {
                                    start: selectedDateRange.startDate,
                                    end: selectedDateRange.endDate,
                                  }
                                : undefined
                            }
                            source={
                              isUnofficialRun
                                ? locale === 'zh'
                                  ? 'SemiAnalysis InferenceX™ + 非官方 overlays'
                                  : 'SemiAnalysis InferenceX™ + unofficial overlays'
                                : 'SemiAnalysis InferenceX™'
                            }
                            costBasis={
                              usesTokenSalePricing(selectedYAxisMetric) && tokenRevenuePricing
                                ? t.revenuePrices(
                                    formatTokenPriceLabel(tokenRevenuePricing.inputPerMillion),
                                    graph.sequence === Scenario.AgenticTraces
                                      ? formatTokenPriceLabel(
                                          cachedInputPricePerMillion(tokenRevenuePricing),
                                        )
                                      : null,
                                    formatTokenPriceLabel(tokenRevenuePricing.outputPerMillion),
                                  )
                                : undefined
                            }
                            costBasisTestId={
                              usesTokenSalePricing(selectedYAxisMetric) && tokenRevenuePricing
                                ? 'token-revenue-subtitle-prices'
                                : undefined
                            }
                            layout="footer"
                            priceTable={
                              costAssumptions && footerCostBases.length > 0 ? (
                                <InferenceTcoBadges
                                  bases={footerCostBases}
                                  values={costAssumptions.values}
                                  editable={costAssumptions.editable}
                                />
                              ) : undefined
                            }
                            markers={hasOffloadHalo ? <OffloadHaloLegendKey /> : undefined}
                            metaEnd={
                              costAssumptions && !costAssumptions.custom ? (
                                <>
                                  <PricesSourceLink />
                                  {footerHasMixedPools && <MixedPoolRatesNote />}
                                </>
                              ) : undefined
                            }
                          />
                          {minimalChrome ? (
                            <MetricAssumptionNotes
                              selectedYAxisMetric={selectedYAxisMetric}
                              chipBasis={readOnlyChipBasisControl}
                              caveatsOnly
                            />
                          ) : (
                            <MetricAssumptionNotes
                              tcoBasis={tcoBasis}
                              selectedYAxisMetric={selectedYAxisMetric}
                              activeHwKeys={captionHwKeys}
                              userCosts={userCosts}
                              omitCostValues
                              chipBasis={readOnlyChipBasisControl}
                            />
                          )}
                          {!powerXSurface && (
                            <>
                              {/* One caption line for the power method: boundary, then the modeled-
                              parts note when comparing, then the AgentX calibration caveat. */}
                              {selectedPowerBasis &&
                                (selectedPowerBasis !== 'gpu-measured' ||
                                  powerCompare === 'boundaries' ||
                                  powerCompare === 'all') && (
                                  <p className="mb-2 text-xs text-muted-foreground">
                                    {selectedPowerBasis !== 'gpu-measured' && (
                                      <span
                                        data-testid="power-basis-assumptions"
                                        data-power-basis={selectedPowerBasis}
                                      >
                                        {t.powerBasisAssumptions[selectedPowerBasis]}{' '}
                                      </span>
                                    )}
                                    {(powerCompare === 'boundaries' || powerCompare === 'all') &&
                                      selectedPowerBasis !== 'utility-modeled' && (
                                        <span data-testid="power-compare-model-note">
                                          {ALL_IN_MEASURED_NOTE[locale]}{' '}
                                        </span>
                                      )}
                                    {isAgenticScenario &&
                                      (selectedPowerBasis === 'utility-modeled' ||
                                        powerCompare === 'boundaries' ||
                                        powerCompare === 'all') && (
                                        <span data-testid="power-agentic-model-note">
                                          {ALL_IN_MEASURED_AGENTIC_NOTE[locale]}
                                        </span>
                                      )}
                                  </p>
                                )}
                            </>
                          )}
                          {isUnofficialRun &&
                            selectedXAxisMode === 'e2e-normalized-interactivity' && (
                              <p className="mb-2 text-xs text-muted-foreground">
                                {t.e2eNormIntvtyDisclaimer}
                              </p>
                            )}
                        </div>
                      );
                      // PowerX reads its run context under the chart, as AgentX does; Over time
                      // keeps the base caption (context under the title, which also clears its
                      // control row from the Chart/Table buttons), as do the compare pages that
                      // borrow PowerX's wording.
                      const contextAbove = powerXSurface && (!powerXLayout || isPowerTimeline);
                      const chartCaption = (
                        <>
                          {chartHeading}
                          {contextAbove && chartContext}
                        </>
                      );
                      const chartFooter = (!contextAbove || hasAtomSeries) && (
                        <div className="mt-3">
                          {!contextAbove && chartContext}
                          {hasAtomSeries && <AtomEngineFootnote className="mt-2" />}
                        </div>
                      );

                      if (getViewMode(graphIndex) === 'table') {
                        const { officialRows, overlayRows } = visibleTableRows(
                          graph,
                          overlayDataByChartType[graph.chartDefinition.chartType],
                          Boolean(isGpuComparison),
                        );
                        return (
                          <>
                            {chartCaption}
                            <InferenceTable
                              data={roleRows([...officialRows, ...overlayRows])}
                              chartDefinition={graph.chartDefinition}
                              selectedYAxisMetric={selectedYAxisMetric}
                              role={powerRole}
                            />
                            {chartFooter}
                          </>
                        );
                      }

                      if (video && isPowerTimeline) {
                        return (
                          <>
                            <div className="order-first md:min-h-12">{chartCaption}</div>
                            <PowerXVideoDeployment
                              points={graph.data.filter((point) => !point.powerVariant)}
                            />
                            {chartFooter}
                          </>
                        );
                      }

                      if (isPowerTimeline) {
                        return (
                          <div className="relative">
                            <PowerTimelineLoader
                              role={powerRole}
                              chartId={`chart-${graphIndex}`}
                              data={[
                                ...graph.data,
                                ...(graph.clippedData ?? []).map((entry) => entry.point),
                              ]}
                              overlayData={
                                overlayDataByChartType[graph.chartDefinition.chartType] ?? undefined
                              }
                              caption={chartCaption}
                              footer={chartFooter}
                              comparison={Boolean(isGpuComparison)}
                              runNumbering={runNumbering}
                              height={powerXLayout ? powerXChartHeight : undefined}
                            />
                          </div>
                        );
                      }

                      if (isGpuComparison)
                        return (
                          <GPUGraph
                            chartId={`chart-${graphIndex}`}
                            modelLabel={graph.model}
                            data={graph.data.filter((point) => !point.powerVariant)}
                            xLabel={resolvedXLabel}
                            yLabel={yMetricLabel(graph.chartDefinition)}
                            chartDefinition={graph.chartDefinition}
                            caption={chartCaption}
                            footer={chartFooter}
                            overlayData={footerOverlay ?? undefined}
                            runNumbering={runNumbering}
                          />
                        );
                      const renderScatter = (caption: React.ReactNode) => (
                        <div className="relative">
                          <ScatterGraph
                            chartId={`chart-${graphIndex}`}
                            modelLabel={graph.model}
                            data={graph.data}
                            clippedData={graph.clippedData}
                            onShowTable={() => handleViewModeChange(graphIndex, 'table')}
                            xLabel={resolvedXLabel}
                            yLabel={yMetricLabel(graph.chartDefinition)}
                            chartDefinition={graph.chartDefinition}
                            caption={caption}
                            footer={chartFooter}
                            overlayData={
                              overlayDataByChartType[graph.chartDefinition.chartType] ?? undefined
                            }
                            plotHeight={
                              homeStage ? 430 : isCompactVariantDashboard ? 490 : powerXChartHeight
                            }
                            featuredHwKey={effectiveFeaturedHwKey}
                            utilizationBaseline={graph.utilizationBaseline}
                            onUtilizationHiddenChange={reportUtilizationHidden}
                            queryEnergyOmitted={queryEnergyOmitted}
                          />
                        </div>
                      );
                      const scatter = renderScatter(chartCaption);
                      // Breakdown view: the caption stays at the top of the card and the GPU
                      // comparison is the visual; the boundary curves live on Power draw
                      // under Boundary: All.
                      if (powerXBreakdownOnly) {
                        // Breakdown: the caption, the chip comparison, then the same footer as
                        // the other tabs (run context and one ATOM note).
                        return (
                          <>
                            {/* One title line is shorter than the Chart/Table toolbar beside it. */}
                            <div className="order-first md:min-h-12">{chartCaption}</div>
                            {renderBreakdownPanels()}
                            {chartFooter}
                            <div className="max-h-0 overflow-hidden">
                              <div id={`chart-${graphIndex}-export`} className="p-4" />
                            </div>
                          </>
                        );
                      }
                      // Energy under Prefill vs decode: one stacked bar per point splits the
                      // J per output token into its prefill and decode share.
                      if (powerXLayout && powerXTab === 'energy' && powerRole === 'split') {
                        const { officialRows, overlayRows } = isGpuComparison
                          ? visibleDateComparisonRows(graph.data, footerOverlay)
                          : visibleComparisonRows(graph.data, footerOverlay);
                        return (
                          <>
                            {chartCaption}
                            <PowerXRoleSplitBars
                              points={officialRows}
                              overlayPoints={overlayRows}
                              highContrastKeys={highContrastKeys}
                            />
                            {chartFooter}
                          </>
                        );
                      }
                      if (powerXLayout && powerXHeadroom) {
                        const { officialRows, overlayRows } = isGpuComparison
                          ? visibleDateComparisonRows(graph.data, footerOverlay)
                          : visibleComparisonRows(graph.data, footerOverlay);
                        if (video)
                          return (
                            <>
                              {scatter}
                              <PowerXVideoHeadroom points={officialRows} />
                            </>
                          );
                        return (
                          <>
                            {scatter}
                            <PowerXHeadroomTable
                              points={officialRows}
                              overlayPoints={overlayRows}
                              contextLabel={`${getModelLabel(selectedModel)} · ${getScenarioLabel(selectedScenario)}`}
                              sequence={selectedScenario}
                            />
                          </>
                        );
                      }
                      return scatter;
                    })()}
                    {powerXSurface &&
                      powerXTab === 'breakdown' &&
                      !powerXBreakdownOnly &&
                      getViewMode(graphIndex) !== 'table' &&
                      renderBreakdownPanels()}
                    <ChartNotices chartId={`chart-${graphIndex}`} notices={footerNotices} />
                    {replayAvailable && !minimalChrome && (
                      <ReplayLauncher
                        ref={(handle) => {
                          replayHandlesRef.current[graphIndex] = handle;
                        }}
                        parentChartId={`chart-${graphIndex}`}
                        chartDefinition={graph.chartDefinition}
                        yLabel={yMetricLabel(graph.chartDefinition)}
                        xLabel={resolvedXLabel}
                      />
                    )}
                  </Card>
                </figure>
              </section>
            );
          });

  useCenterOnEnter(chartRootRef, '[data-testid="chart-figure"]', {
    enabled: centerOnEnter && !embedded && !minimalChrome && !powerXSurface,
    ready: !isFirstLoad && !isDerivedXAxisLoading && renderableGraphs.length > 0,
    // Half the gap-4 between the controls card and the chart.
    topPadding: 8,
  });

  const neonTipVisible = showNeonTip && !neonEnabled && neonAvailable;
  return (
    <div
      ref={chartRootRef}
      data-block-nudge-toasts={neonTipVisible ? '' : undefined}
      data-testid="inference-chart-display"
      // PowerX phones: globals.css enlarges shared chart chrome under this marker.
      data-powerx-surface={powerXLayout ? '' : undefined}
      className="flex flex-col gap-4"
    >
      <FocusCurveGlow />
      {neonTipVisible && (
        <BottomToast
          testId="neon-export-tip"
          icon={<Sparkles />}
          title={t.neonTitle}
          description={t.neonTip}
          wrapOnMobile
          onDismiss={() => setShowNeonTip(false)}
          action={{
            label: t.neonAction,
            onClick: () => {
              setShowNeonTip(false);
              setNeonEnabled(true);
              track('inference_neon_toggled', { enabled: true, source: 'png_export' });
            },
          }}
        />
      )}
      {!minimalChrome && isCompactVariantDashboard && (
        <section className="relative z-20 flex flex-col gap-1.5">
          <CompactFilterBar
            curatedActive={dashCuratedMode}
            totalSeries={dashCuration.totalAvailable}
            visibleSeriesCount={dashCuration.keys.length}
            onToggleCurated={handleToggleDashCurated}
            drawerContent={
              <div className="flex flex-col gap-4">
                <div className="flex items-center justify-between">
                  <span className="text-xs font-medium text-muted-foreground">
                    {t.inferencePerformance}
                  </span>
                  <ShareButton />
                </div>
                <ChartControls
                  scenarioInFooter={!powerXSurface}
                  drafterHelp={drafterHelp}
                  showXAxisMode
                  runContext={
                    video === null && selectedGPUs.length === 0 ? (
                      <WorkflowInfoDisplay />
                    ) : undefined
                  }
                  hideGpuComparison={video !== null}
                />
              </div>
            }
          />
          {dashStatedResult && (
            <p
              data-testid="uiv-dash-stated-result"
              className="uiv-editorial-title px-1 text-sm leading-snug text-pretty text-foreground sm:text-base"
            >
              {dashStatedResult.headline}
            </p>
          )}
        </section>
      )}
      {!minimalChrome && !isCompactVariantDashboard && !(homeStage && embedded) && (
        <section className="relative z-20">
          <Card className={powerXLayout ? 'p-3 md:p-4' : undefined}>
            <div className="flex flex-col gap-4">
              {!embedded && (
                <>
                  {powerXLayout ? (
                    <DashboardSectionHeader
                      headingAs="h1"
                      title={POWERX_VOCAB[locale].title}
                      className="sr-only"
                    />
                  ) : (
                    <DashboardSectionHeader
                      title={t.inferencePerformance}
                      level={headerLevel}
                      description={t.inferencePerformanceDesc}
                      actions={<ShareButton />}
                    />
                  )}
                  <ChartControls
                    scenarioInFooter={!powerXSurface}
                    drafterHelp={drafterHelp}
                    showXAxisMode
                    // Run date and Compare history pick benchmark runs; the video scenario reads
                    // VideoGenX History, so neither applies to it.
                    runContext={
                      video === null && selectedGPUs.length === 0 ? (
                        <WorkflowInfoDisplay />
                      ) : undefined
                    }
                    hideGpuComparison={video !== null}
                    powerXControls={
                      powerXLayout && powerXMounted
                        ? (slots) => (
                            <PowerXChartConfig
                              panelId={powerXPanelId}
                              actions={
                                <ShareButton className="max-md:border-transparent max-md:shadow-none dark:max-md:border-transparent dark:max-md:bg-transparent" />
                              }
                              selection={powerXSelection}
                              onSelectionChange={setPowerXSelection}
                              role={storedPowerRole}
                              roleSplit={powerRoleSplit}
                              onRoleChange={handlePowerRoleChange}
                              agenticTokenBasis={isAgenticScenario ? tokenBasis : undefined}
                              queryEnergyOmitted={queryEnergyOmitted}
                              utilization={{
                                value: utilization,
                                onChange: setUtilization,
                                idleWindow: selectionHasIdleWindow,
                              }}
                              slots={slots}
                              video={video !== null}
                              breakdown={{
                                view: powerXBreakdownView,
                                onViewChange: changePowerXBreakdownView,
                                pues: powerXBreakdownPues,
                              }}
                            />
                          )
                        : undefined
                    }
                  />
                </>
              )}
              {embedded && (
                <div className="w-full max-w-sm">
                  <XAxisModeSelector />
                </div>
              )}
              {embedded && selectedGPUs.length === 0 && <WorkflowInfoDisplay />}
              {selectedGPUs.length > 0 && (
                <ComparisonChangelog
                  changelogs={changelogs}
                  selectedGPUs={selectedGPUs}
                  selectedPrecisions={selectedPrecisions}
                  modelDbKeys={modelDbKeys}
                  selectedScenario={selectedScenario}
                  defaultExpanded={!embedded}
                  loading={changelogsLoading}
                  deferred={!changelogsEnabled}
                  onExpandedChange={(expanded) => {
                    if (expanded) setChangelogOpened(true);
                  }}
                  totalDatesQueried={totalDatesQueried}
                  selectedDates={selectedDates}
                  selectedDateRange={selectedDateRange}
                  onAddDate={(date) => {
                    setSelectedDates((prev) => (prev.includes(date) ? prev : [...prev, date]));
                  }}
                  onRemoveDate={(date) => {
                    setSelectedDates((prev) => prev.filter((d) => d !== date));
                  }}
                  onAddAllDates={(dates) => {
                    setSelectedDates((prev) => [...new Set([...prev, ...dates])]);
                  }}
                  firstAvailableDate={dateRangeAvailableDates[0]}
                />
              )}
            </div>
          </Card>
        </section>
      )}

      {!minimalChrome && selectedYAxisMetric === 'y_powerUser' && (
        <section>
          <CustomPowers loading={loading} />
        </section>
      )}
      {!minimalChrome && !isCompactVariantDashboard && <ActiveQuickFilters />}
      {!embedded && !uiVariant && (!powerXSurface || linkedDrawer) && <ReproduceLinkHost />}
      <div
        className="motion-stale flex flex-col gap-4"
        id={powerXLayout && powerXMounted ? powerXPanelId : undefined}
        role={activeView ? 'tabpanel' : undefined}
        aria-labelledby={activeView ? `${powerXPanelId}-tab-${activeView}` : undefined}
        data-stale={isRefetching || undefined}
        aria-busy={isRefetching || undefined}
      >
        {!loading && error ? (
          <RetryableQueryError
            message={t.loadError}
            analyticsEvent="inference_data_retry_clicked"
            onRetry={() =>
              queryClient.refetchQueries({ predicate: (query) => query.state.status === 'error' })
            }
            testId="inference-query-error"
          />
        ) : (
          displayGraphs
        )}
        {isCompactVariantDashboard && (
          <ChartProvenanceRow className="uiv-surface-card rounded-lg border border-border" />
        )}
        {!powerXSurface && !embedded && !minimalChrome && renderableGraphs.length === 0 && (
          <ResultContext
            locale={locale}
            layout="footer"
            scenario={<InferenceScenarioSelector variant="caption" />}
          />
        )}
      </div>
    </div>
  );
}
