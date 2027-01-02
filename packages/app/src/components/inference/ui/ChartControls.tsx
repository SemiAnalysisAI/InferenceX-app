'use client';

import { ControlPanel } from '@/components/ui/control-panel';
import { ChevronDown, History, SlidersHorizontal } from 'lucide-react';
import dynamic from 'next/dynamic';
import { type ReactNode, useEffect, useId, useMemo, useState } from 'react';

import { useSelectedDrafter, useSetSelectedModelDrafter } from '@/providers/GlobalFilterContext';
import { track } from '@/lib/analytics/analytics';
import { replaceRouterPathname } from '@/lib/routing/client-navigation';
import { AGENTX_NEW_MODEL_DISPLAY_NAMES } from '@/lib/compare/compare-agentx';
import { inferenceModelRouteForSelection } from '@/lib/routing/inference-model-slug';
import { useFeatureGate } from '@/lib/runtime/use-feature-gate';

import {
  useInferenceActions,
  useInferenceAnalyticsContext,
  useInferenceData,
  useInferenceDisplay,
  useInferenceFilters,
} from '@/components/inference/InferenceContext';
import {
  ModelSelector,
  ScenarioSelector,
  PrecisionSelector,
} from '@/components/ui/chart-selectors';
import { CONTROL_HEIGHT } from '@/components/ui/control-styles';
import { LabelWithTooltip } from '@/components/ui/label-with-tooltip';
import { MultiSelect } from '@/components/ui/multi-select';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select';
import { SearchableSelect } from '@/components/ui/searchable-select';
import { TooltipProvider } from '@/components/ui/tooltip';
import { cn } from '@/lib/shared/utils';
import { MobileControlSection } from '@/components/ui/mobile-control-section';
import {
  isPerPointOnlyMetric,
  METRIC_CONTROL_GROUPS,
  PRIMARY_Y_AXIS_METRICS,
  METRIC_REGISTRY,
  costMetricFamily,
  isMetricKey,
  metricChartTitle,
  metricCostTier,
  metricForCostTier,
  metricOptionTitle,
  type CostMetricFamilyId,
  type CostTier,
  type MetricKey,
  countsInputTokens,
  isInputMetric,
} from '@/components/inference/metric-registry';
import {
  cachedInputPricePerMillion,
  formatTokenPriceLabel,
  usesTokenSalePricing,
} from '@/components/inference/token-revenue';
import { useOpenDropdown } from '@/hooks/useOpenDropdown';
import { useIsMobileViewport } from '@/hooks/useMediaQuery';
import { InferenceScenarioSelector } from './InferenceScenarioSelector';
import { ModelArchitectureInfoLink } from './ModelArchitectureInfoLink';
import { MetricExplanation } from './metric-explanation-lazy';
import { MeasuredMetricControls } from './MeasuredMetricControls';
import { usePowerXSurface } from './powerx-surface';
import { usePowerXModelBadges } from '../powerx/PowerXModelBadges';
import type { PowerXChartConfigSlots } from '../powerx/PowerXChartConfig';
import {
  changeMeasuredMetricConfig,
  getMeasuredMetricConfig,
  MEASURED_METRIC_DEFAULTS,
  type MeasuredMetricFamily,
} from '../measured-metric-config';
import { VideoWorkloadSelector } from './VideoPowerXSelectors';
import { VIDEO_POWERX_DEFAULT_X } from '@/lib/power/video-powerx-axis';
import { XAxisModeSelector } from './XAxisModeSelector';
import { TokenBasisToggle } from './TokenBasisToggle';
import {
  Scenario,
  type Model,
  getScenarioLabel,
  MODEL_OPTIONS,
  isModelVisible,
  isRegisteredModel,
  modelRequiresObservations,
} from '@/lib/catalog/data-mappings';
import { useLocale } from '@/lib/i18n/use-locale';
import { DEFAULT_Y_AXIS_METRIC } from '@/lib/routing/url-state';
import styles from './inference-workspace.module.css';

// Comparing historical runs is optional. Keep the chart and run-date selector
// immediately available, and load the range calendar only after a GPU is chosen.
const DateRangePicker = dynamic(
  () => import('@/components/ui/date-range-picker').then((module) => module.DateRangePicker),
  {
    loading: () => (
      <div aria-busy="true" className={cn(CONTROL_HEIGHT.default, 'rounded-md bg-muted')} />
    ),
  },
);

// A model pick moves the page to the model's path, where the path names the model instead.
const MODEL_ROUTE_DROPPED_PARAMS = ['g_model'];

const STRINGS = {
  en: {
    measuredPower: 'Measured Power',
    measuredEnergy: 'Measured Energy',
    measuredGroup: 'Measured',
    advanced: 'Advanced',
    newsMetricTooltip:
      'Compare total or output tokens per dollar, throughput per chip, or total throughput per megawatt.',
    benchmarkControls: 'Benchmark Config',
    chartControls: 'Chart Config',
    compareHistory: 'Compare history',
    yAxisMetric: 'Y-Axis Metric',
    yAxisMetricTooltip:
      "The performance metric displayed on the chart's Y-axis. Options include throughput, token revenue per GPU hour, cost per million tokens, tokens per $1 TCO, and custom user-defined values.",
    xAxisMetric: 'X-Axis Metric',
    xAxisMetricTooltip:
      "The latency metric displayed on the chart's X-axis: P90 Time To First Token.",
    xAxisScale: 'X-Axis Scale',
    xAxisScaleTooltip:
      'The scale type for the X-axis. Auto automatically chooses between linear and logarithmic based on the data range. Linear uses a linear scale. Logarithmic uses a log scale for better visualization of wide-ranging values.',
    scaleAuto: 'Auto',
    scaleLinear: 'Linear',
    scaleLog: 'Logarithmic',
    gpuConfig: 'Chip Config',
    gpuConfigTooltip:
      'Select up to 4 chip configurations to compare their historical performance over time. This allows for tracking how software updates may affect specific hardware.',
    gpuConfigPlaceholder: 'Select Chip Config',
    comparisonDateRange: 'Comparison Date Range',
    comparisonDateRangeTooltip:
      'Select the start and end dates for the historical comparison. The chart will show performance data for the selected chip configs across this time range.',
    dateRangePlaceholder: 'Select date range',
    revenuePriceSource: 'Token Price Source',
    revenuePriceSourceTooltip:
      'Choose the token sale prices used for revenue. For Agentic traces, measured cache hits use a separate cached-input price. Normalized pricing uses $1/M uncached input and output plus $0.10/M cached input. OpenRouter uses the selected model’s current public prices, falling back to 10% of its input price when no cache-read price is published.',
    normalizedPrice: 'Normalized ($1/M uncached + output, $0.10/M cached)',
    openRouterPrice: 'OpenRouter current pricing',
    openRouterLoading: 'Loading OpenRouter pricing…',
    openRouterUnavailable: 'OpenRouter pricing is unavailable for this model',
    openRouterSummary: (input: string, cached: string | null, output: string) =>
      cached === null
        ? `Input $${input}/M tok · Output $${output}/M tok`
        : `Uncached input $${input}/M tok · Cached input $${cached}/M tok · Output $${output}/M tok`,
    viewOpenRouter: 'View OpenRouter pricing',
    secondaryControls: 'More chart controls',
    shortControls: 'Controls',
    runHistory: 'Runs & history',
    workload: 'Workload',
    changed: 'changed',
  },
  zh: {
    measuredPower: '实测功率',
    measuredEnergy: '实测能耗',
    measuredGroup: '实测',
    advanced: '高级',
    newsMetricTooltip: '可比较每美元的总 token 数或输出 token 数、单芯片吞吐量，或每兆瓦总吞吐量。',
    benchmarkControls: '基准测试配置',
    chartControls: '图表配置',
    compareHistory: '对比历史趋势',
    yAxisMetric: 'Y 轴指标',
    yAxisMetricTooltip:
      '图表 Y 轴显示的性能指标，包括吞吐量、每 GPU 小时 token 收入、每百万 token 成本、每 1 美元 TCO 对应的 token 数以及自定义值。',
    xAxisMetric: 'X 轴指标',
    xAxisMetricTooltip: '图表 X 轴显示的延迟指标：P90 Time To First Token。',
    xAxisScale: 'X 轴刻度',
    xAxisScaleTooltip:
      'X 轴的刻度类型。自动模式根据数据范围自动选择线性或对数刻度。线性使用线性刻度。对数使用对数刻度，更适合展示范围较大的数据。',
    scaleAuto: '自动',
    scaleLinear: '线性',
    scaleLog: '对数',
    gpuConfig: '芯片配置',
    gpuConfigTooltip:
      '最多选择 4 个芯片配置以对比其历史性能趋势。可用于追踪软件更新对特定硬件的影响。',
    gpuConfigPlaceholder: '选择芯片配置',
    comparisonDateRange: '对比日期范围',
    comparisonDateRangeTooltip:
      '选择历史对比的起止日期。图表将展示所选芯片配置在此时间范围内的性能数据。',
    dateRangePlaceholder: '选择日期范围',
    revenuePriceSource: 'token 计价来源',
    revenuePriceSourceTooltip:
      '选择计算 token 收入所用的售价。Agentic trace 按实测缓存命中率采用单独的缓存输入价格。标准化模式下，未缓存输入和输出均为 $1/百万，缓存输入为 $0.10/百万。OpenRouter 模式采用所选模型当前公开的价格；未提供缓存读取价格时，按输入价格的 10% 计算。',
    normalizedPrice: '标准化（未缓存输入和输出 $1/百万，缓存输入 $0.10/百万）',
    openRouterPrice: 'OpenRouter 当前价格',
    openRouterLoading: '正在加载 OpenRouter 价格…',
    openRouterUnavailable: 'OpenRouter 暂无该模型的价格',
    openRouterSummary: (input: string, cached: string | null, output: string) =>
      cached === null
        ? `输入 $${input}/百万 token · 输出 $${output}/百万 token`
        : `未缓存输入 $${input}/百万 token · 缓存输入 $${cached}/百万 token · 输出 $${output}/百万 token`,
    viewOpenRouter: '查看 OpenRouter 定价',
    secondaryControls: '更多图表设置',
    shortControls: '设置',
    runHistory: '运行记录与历史对比',
    workload: '工作负载',
    changed: '项已更改',
  },
} as const;

const METRIC_GROUPS = METRIC_CONTROL_GROUPS;

const METRIC_TITLE_MAP = new Map(
  (Object.keys(METRIC_REGISTRY) as MetricKey[]).map((key) => [
    `y_${key}`,
    metricOptionTitle(key, 'en'),
  ]),
);

const METRIC_TITLE_ZH_MAP = new Map(
  (Object.keys(METRIC_REGISTRY) as MetricKey[]).map((key) => [
    `y_${key}`,
    metricOptionTitle(key, 'zh'),
  ]),
);

const metricGroupMap = new Map<string, string>(
  METRIC_GROUPS.flatMap((g) => g.metrics.map((m) => [m, g.label] as const)),
);

export function ChartConfigPanel({
  children,
  className,
}: {
  children: ReactNode;
  className?: string;
}) {
  const locale = useLocale();
  return (
    <ControlPanel
      legend={STRINGS[locale].chartControls}
      data-testid="inference-chart-configuration"
      className={className}
    >
      <div className="min-w-0 items-start gap-3 grid sm:grid-cols-[minmax(0,1fr)_minmax(0,1fr)]">
        {children}
      </div>
    </ControlPanel>
  );
}

interface ChartControlsProps {
  /** The standalone inference dashboard owns a compact row above its plot. */
  workspace?: boolean;
  workspaceHeader?: (modelPicker: ReactNode) => ReactNode;
  /** Comparison results travel with the date and chip pickers in the standalone view. */
  historyDetails?: ReactNode;
  /** Keep model routing, engine selection and prefetch identical in the phone heading. */
  modelOnly?: boolean;
  scenarioInFooter?: boolean;
  hideGpuComparison?: boolean;
  tcoSource?: 'inference' | 'historical';
  showXAxisMode?: boolean;
  runContext?: ReactNode;
  trailingPanel?: ReactNode;
  /** PowerX arranges the shared selectors beside the active view's own controls. */
  powerXControls?: (slots: PowerXChartConfigSlots) => ReactNode;
  drafterHelp?: ReactNode;
  /** Extra details on each model's row in the model dropdown, e.g. its benchmark history. */
  modelDetails?: ReadonlyMap<string, ReactNode>;
}

/** Keep the selectors mounted when collapsed, including any pending run selection. */
function SecondaryControls({
  workspace,
  mobile,
  count,
  historyControls,
  historyDetails,
  children,
}: {
  workspace: boolean;
  mobile: boolean;
  count: number;
  historyControls: ReactNode;
  historyDetails?: ReactNode;
  children: ReactNode;
}) {
  const locale = useLocale();
  const t = STRINGS[locale];
  const { selectedGPUs, selectedRunDate, runPinned, selectedModel } = useInferenceFilters();
  const [expanded, setExpanded] = useState<boolean | null>(null);
  const panelId = useId();
  const testId = 'inference-secondary-controls';
  if (!workspace) {
    return (
      <MobileControlSection
        label={t.secondaryControls}
        count={count}
        countLabel={t.changed}
        testId={testId}
      >
        {children}
        {historyControls}
      </MobileControlSection>
    );
  }

  const comparing = selectedGPUs.length > 0;
  const open = expanded ?? (!mobile && comparing);
  const Icon = mobile ? SlidersHorizontal : History;
  const pinnedDate = !comparing && runPinned && selectedRunDate;
  const mobileLabel =
    count > 0 ? `${t.secondaryControls} (${count} ${t.changed})` : t.secondaryControls;
  return (
    <div className={styles.secondary} data-testid={testId}>
      {!mobile && children}
      <button
        type="button"
        className={styles.disclosure}
        title={mobile ? mobileLabel : undefined}
        aria-label={mobile ? mobileLabel : undefined}
        aria-controls={panelId}
        aria-expanded={open}
        onClick={() => {
          setExpanded(!open);
          track('selector_secondary_controls_toggled', { section: testId, enabled: !open });
        }}
      >
        <Icon aria-hidden="true" size={17} />
        <span>
          {mobile ? (
            <>
              <span className={styles.fullLabel}>{t.secondaryControls}</span>
              <span aria-hidden="true" className={styles.shortLabel}>
                {t.shortControls}
              </span>
            </>
          ) : (
            t.runHistory
          )}
        </span>
        {pinnedDate && !mobile ? (
          <time dateTime={pinnedDate}>{pinnedDate}</time>
        ) : mobile && count > 0 ? (
          <span className={styles.changes}>
            {count} <span className="sr-only">{t.changed}</span>
          </span>
        ) : null}
        <ChevronDown aria-hidden="true" size={16} />
      </button>
      <div id={panelId} className={styles.options} hidden={!open}>
        {mobile && children}
        <div className={styles.history}>{historyControls}</div>
        {historyDetails}
        {mobile && (
          <div className={styles.architecture}>
            <ModelArchitectureInfoLink model={selectedModel} locale={locale} />
          </div>
        )}
      </div>
    </div>
  );
}

export default function ChartControls({
  workspace = false,
  workspaceHeader,
  historyDetails,
  modelOnly = false,
  scenarioInFooter = false,
  hideGpuComparison = false,
  tcoSource = 'inference',
  showXAxisMode = false,
  runContext,
  trailingPanel,
  powerXControls,
  drafterHelp,
  modelDetails,
}: ChartControlsProps) {
  const chipConfigId = useId();
  const locale = useLocale();
  const t = STRINGS[locale];
  const isMobile = useIsMobileViewport();
  const [mounted, setMounted] = useState(false);
  useEffect(() => setMounted(true), []);

  const { openDropdown, handleDropdownOpenChange } = useOpenDropdown<string>();
  const { selectedModel, selectedScenario, selectedPrecisions, selectedGPUs, selectedDateRange } =
    useInferenceFilters();
  const selectedDrafter = useSelectedDrafter();
  const setSelectedModelDrafter = useSetSelectedModelDrafter();
  const {
    graphs,
    availableGPUs,
    dateRangeAvailableDates,
    isCheckingAvailableDates,
    availablePrecisions,
    availableScenarios,
    availableModels,
  } = useInferenceData();
  const {
    selectedYAxisMetric,
    tokenRevenuePriceSource,
    tokenRevenuePricing,
    openRouterModelId,
    openRouterPricingLoading,
    openRouterPricingError,
    selectedXAxisMetric,
    selectedXAxisMode,
    defaultXAxisMode,
    scaleType,
    powerCompare,
    video,
  } = useInferenceDisplay();
  const {
    setSelectedModel,
    setSelectedScenario,
    setSelectedPrecisions,
    setSelectedYAxisMetric,
    setTokenRevenuePriceSource,
    setSelectedGPUs,
    setSelectedDateRange,
    setSelectedXAxisMetric,
    setScaleType,
    setPowerCompare,
    warmFilterChange,
  } = useInferenceActions();
  const powerXSurface = usePowerXSurface();
  const featureGateUnlocked = useFeatureGate();
  // Pending registrations are discoverable on inference without making them
  // measured choices in shared calculator/TCO, PowerX, or historical selectors.
  const selectableModels = useMemo(
    () =>
      tcoSource === 'inference' && !powerXSurface
        ? [
            ...MODEL_OPTIONS.filter(
              (model) =>
                isModelVisible(model, featureGateUnlocked) &&
                (availableModels.includes(model) || modelRequiresObservations(model)),
            ),
            ...availableModels.filter((model) => !isRegisteredModel(model)),
          ]
        : availableModels,
    [availableModels, powerXSurface, tcoSource, featureGateUnlocked],
  );
  const powerXModelBadges = usePowerXModelBadges(powerXSurface, selectableModels);
  const analyticsContext = useInferenceAnalyticsContext();

  // Measured power and energy live on PowerX; only Historical Trends keeps them here.
  const showsMeasuredMetrics = tcoSource === 'historical';

  // The setters commit on a later render, so the handler passes the value it just chose.
  const trackCombinedFilters = ({
    model = selectedModel,
    sequence = selectedScenario,
    precisions = selectedPrecisions,
    metric = selectedYAxisMetric,
  }: {
    model?: Model;
    sequence?: Scenario;
    precisions?: string[];
    metric?: string;
  }) => {
    if (model && sequence && precisions.length > 0 && metric) {
      track('inference_filters_changed', {
        model,
        sequence,
        precision: precisions.join(','),
        metric,
        metric_label: METRIC_TITLE_MAP.get(metric) ?? metric,
        metric_group: metricGroupMap.get(metric) ?? 'Unknown',
      });
    }
  };

  const handleModelDrafterChange = (value: Model, drafter: string | null) => {
    setSelectedModelDrafter?.(value, drafter);
    if (value === selectedModel) {
      track('inference_drafter_selected', { ...analyticsContext, model: value, drafter });
      return;
    }
    handleModelChange(value);
  };

  const handleModelChange = (value: Model) => {
    setSelectedModel(value);
    const target = inferenceModelRouteForSelection(window.location.pathname, value);
    // Re-picking the shown model only canonicalizes a bare /infx/inference path. That is not a new page.
    if (target !== null) {
      replaceRouterPathname(target, MODEL_ROUTE_DROPPED_PARAMS, {
        pageview: value !== selectedModel,
      });
    }
    track('inference_model_selected', {
      ...analyticsContext,
      model: value,
    });
    trackCombinedFilters({ model: value });
  };

  // The provider re-applies route selections when the pick moves the page to another path.
  const handleModelIntent = (value: Model, drafter: string | null) => {
    const target = inferenceModelRouteForSelection(window.location.pathname, value);
    const search = new URLSearchParams(window.location.search);
    for (const param of MODEL_ROUTE_DROPPED_PARAMS) search.delete(param);
    warmFilterChange({
      model: value,
      // A Kimi K3.1 Pro engine entry warms that engine's graph, not the default one.
      ...(drafter ? { drafter } : {}),
      navigation:
        target === null || target === window.location.pathname
          ? undefined
          : { pathname: target, search: search.toString() },
    });
  };

  const handleScenarioChange = (value: Scenario) => {
    setSelectedScenario(value);
    track('inference_sequence_selected', {
      ...analyticsContext,
      sequence: value,
    });
    trackCombinedFilters({ sequence: value });
  };

  const handlePrecisionChange = (value: string[]) => {
    setSelectedPrecisions(value);
    track('inference_precision_selected', {
      ...analyticsContext,
      precision: value.join(','),
    });
    trackCombinedFilters({ precisions: value });
  };

  const handleYAxisMetricChange = (value: string) => {
    setSelectedYAxisMetric(value);
    track('inference_y_axis_metric_selected', {
      ...analyticsContext,
      metric: value,
      metric_label: METRIC_TITLE_MAP.get(value) ?? value,
      metric_group: metricGroupMap.get(value) ?? 'Unknown',
    });
    trackCombinedFilters({ metric: value });
  };

  const handleGPUChange = (value: string[]) => {
    const applied = setSelectedGPUs(value);
    track('inference_gpu_selected', {
      ...analyticsContext,
      gpus: value.join(','),
    });
    trackCombinedFilters({});
    return applied;
  };

  const handleXAxisMetricChange = (value: string) => {
    setSelectedXAxisMetric(value);
    track('inference_x_axis_metric_selected', {
      ...analyticsContext,
      metric: value,
    });
  };

  const handleScaleTypeChange = (value: 'auto' | 'linear' | 'log') => {
    setScaleType(value);
    track('inference_scale_type_selected', {
      ...analyticsContext,
      scale_type: value,
    });
  };

  const selectedIsInputMetric = isInputMetric(selectedYAxisMetric);

  const handleDateRangeChange = (range: { startDate: string; endDate: string }) => {
    setSelectedDateRange(range);
    track('inference_date_range_changed', {
      start_date: range.startDate,
      end_date: range.endDate,
    });
  };

  const secondaryCount =
    (selectedYAxisMetric === DEFAULT_Y_AXIS_METRIC ? 0 : 1) +
    // A video model swaps in its own x axis and fixes the token x-axis mode.
    (video
      ? video.x === VIDEO_POWERX_DEFAULT_X
        ? 0
        : 1
      : (showXAxisMode && selectedXAxisMode !== defaultXAxisMode ? 1 : 0) +
        (selectedXAxisMetric === undefined || selectedXAxisMetric === 'p90_ttft' ? 0 : 1)) +
    (scaleType === 'auto' ? 0 : 1) +
    (selectedGPUs.length > 0 ? 1 : 0) +
    (selectedDateRange.startDate && selectedDateRange.endDate ? 1 : 0);
  const tokenBasisVisible =
    mounted &&
    featureGateUnlocked &&
    tcoSource === 'inference' &&
    selectedScenario === Scenario.AgenticTraces &&
    countsInputTokens(selectedYAxisMetric);

  const scenarioSelector = !scenarioInFooter && !workspaceHeader && (
    <div className="min-w-0">
      <ScenarioSelector
        value={selectedScenario}
        onChange={handleScenarioChange}
        open={openDropdown === 'sequence'}
        onOpenChange={handleDropdownOpenChange('sequence')}
        onOptionIntent={(scenario) => warmFilterChange({ sequence: scenario })}
        availableScenarios={availableScenarios}
        model={selectedModel}
        data-testid="scenario-selector"
      />
    </div>
  );

  const phoneModel = modelOnly || ((powerXSurface || workspace) && isMobile);
  const workload = video
    ? video.workloads.length > 1 && <VideoWorkloadSelector />
    : availableScenarios.length > 1 && scenarioSelector;
  const modelSelector = (
    <ModelSelector
      value={selectedModel}
      onChange={handleModelChange}
      drafter={selectedDrafter?.id ?? null}
      onDrafterChange={setSelectedModelDrafter && handleModelDrafterChange}
      open={openDropdown === 'model'}
      onOpenChange={handleDropdownOpenChange('model')}
      onOptionIntent={handleModelIntent}
      availableModels={selectableModels}
      data-testid="model-selector"
      heading={phoneModel || Boolean(workspaceHeader)}
      trailing={
        !modelOnly &&
        !(workspace && isMobile) && (
          <>
            {phoneModel && drafterHelp}
            <ModelArchitectureInfoLink model={selectedModel} locale={locale} />
          </>
        )
      }
      newModels={AGENTX_NEW_MODEL_DISPLAY_NAMES}
      modelDetails={modelDetails}
      modelBadges={powerXModelBadges}
    />
  );
  const precisionSelector = (
    <PrecisionSelector
      inline={phoneModel}
      value={selectedPrecisions}
      onChange={handlePrecisionChange}
      open={openDropdown === 'precision'}
      onOpenChange={handleDropdownOpenChange('precision')}
      onOptionIntent={(precisions) => warmFilterChange({ precisions })}
      availablePrecisions={availablePrecisions}
      data-testid="precision-multiselect"
    />
  );
  const xAxisScale = graphs.some((g) => g.chartDefinition?.chartType === 'interactivity') &&
    selectedIsInputMetric && (
      <div className="flex flex-col space-y-1.5 lg:col-span-1">
        <LabelWithTooltip
          htmlFor="scale-type-select"
          label={t.xAxisScale}
          tooltip={t.xAxisScaleTooltip}
        />
        <Select onValueChange={handleScaleTypeChange} value={scaleType}>
          <SelectTrigger
            id="scale-type-select"
            data-testid="scale-type-selector"
            className="w-full"
          >
            <SelectValue />
          </SelectTrigger>
          <SelectContent portalled={false}>
            <SelectItem value="auto">{t.scaleAuto}</SelectItem>
            <SelectItem value="linear">{t.scaleLinear}</SelectItem>
            <SelectItem value="log">{t.scaleLog}</SelectItem>
          </SelectContent>
        </Select>
      </div>
    );
  const historyControls = (
    <>
      {runContext && (
        <div
          className={cn(
            'min-w-0',
            !workspace && (powerXSurface ? 'lg:col-span-8' : 'lg:order-last lg:col-span-12'),
            // PowerX's run context shares its row with Compare history, so the date and run
            // fields share the width and Changelog keeps the far right, as on Infx.
            powerXSurface &&
              'lg:[&_[data-testid=inference-run-context]>div]:grid-cols-[minmax(0,1fr)_minmax(0,1fr)_auto]',
          )}
        >
          {runContext}
        </div>
      )}
      {!hideGpuComparison && (
        <ControlPanel
          legend={t.compareHistory}
          className={powerXSurface && !runContext ? 'lg:col-span-12' : 'lg:col-span-4'}
        >
          <div className="grid min-w-0 gap-3">
            <div className="flex min-w-0 flex-col space-y-1.5">
              <LabelWithTooltip
                htmlFor={chipConfigId}
                label={t.gpuConfig}
                tooltip={t.gpuConfigTooltip}
              />
              <div data-testid="gpu-multiselect" className="min-w-0">
                <MultiSelect
                  triggerId={chipConfigId}
                  options={availableGPUs}
                  value={selectedGPUs}
                  onChange={handleGPUChange}
                  open={openDropdown === 'gpu'}
                  onOpenChange={handleDropdownOpenChange('gpu')}
                  placeholder={t.gpuConfigPlaceholder}
                  maxSelections={4}
                  closeOnSelect={false}
                  searchPlaceholder={locale === 'zh' ? '搜索…' : undefined}
                  noResultsLabel={locale === 'zh' ? '无结果' : undefined}
                  clearSearchLabel={locale === 'zh' ? '清除搜索' : undefined}
                  selectedSuffix={locale === 'zh' ? ' 已选' : undefined}
                />
              </div>
            </div>

            {selectedGPUs.length > 0 && (
              <div className="flex min-w-0 flex-col space-y-1.5">
                <LabelWithTooltip
                  htmlFor="date-picker"
                  label={t.comparisonDateRange}
                  tooltip={t.comparisonDateRangeTooltip}
                />
                <DateRangePicker
                  dateRange={selectedDateRange}
                  onChange={handleDateRangeChange}
                  placeholder={t.dateRangePlaceholder}
                  availableDates={dateRangeAvailableDates}
                  isCheckingAvailableDates={isCheckingAvailableDates}
                />
              </div>
            )}
          </div>
        </ControlPanel>
      )}
    </>
  );

  if (modelOnly) return <TooltipProvider>{modelSelector}</TooltipProvider>;

  if (powerXSurface) {
    return (
      <TooltipProvider>
        {powerXControls?.({
          benchmark: (
            <fieldset
              className={cn(
                'grid min-w-0 grid-cols-[minmax(0,1fr)_auto] items-center gap-2 md:items-start md:gap-3',
                workload
                  ? 'md:flex-[1_1_38rem] md:grid-cols-[minmax(0,2fr)_minmax(0,1fr)_minmax(7rem,0.75fr)]'
                  : 'md:flex-[1_1_29rem] md:grid-cols-[minmax(0,3fr)_minmax(7rem,1fr)]',
              )}
            >
              <legend className="sr-only">{t.benchmarkControls}</legend>
              <div
                className={cn(
                  'min-w-0 max-md:[&_a]:size-11 max-md:[&_a]:border-transparent max-md:[&_a]:shadow-none max-md:[&_[data-slot=select-content]]:min-w-[calc(100vw-4rem)]',
                  availablePrecisions.length === 0 && 'max-md:col-span-full',
                )}
              >
                {modelSelector}
              </div>
              {!isMobile && workload && <div className="min-w-0">{workload}</div>}
              {availablePrecisions.length > 0 && (
                <div className="min-w-0 max-md:max-w-24">{precisionSelector}</div>
              )}
            </fieldset>
          ),
          phoneWorkload: isMobile && workload,
          xAxisSelector: showXAxisMode ? <XAxisModeSelector /> : null,
          xAxisScale,
          runs: !hideGpuComparison && (
            <div className="grid min-w-0 items-start gap-3 lg:grid-cols-12">{historyControls}</div>
          ),
        })}
      </TooltipProvider>
    );
  }

  return (
    <TooltipProvider>
      {workspaceHeader?.(<div className={styles.model}>{modelSelector}</div>)}
      <div
        className={
          workspace ? styles.controls : 'grid min-w-0 items-start gap-x-6 gap-y-4 lg:grid-cols-12'
        }
      >
        <ControlPanel
          legend={t.benchmarkControls}
          className={workspace ? styles.selection : 'lg:col-span-12'}
        >
          <div
            className={
              workspace
                ? styles.fields
                : `grid min-w-0 grid-cols-2 items-start gap-3 ${scenarioInFooter ? 'md:grid-cols-3' : 'md:grid-cols-4'}`
            }
          >
            {workspaceHeader ? (
              <div className={styles.workload} data-testid="inference-workload">
                <span className={styles.workloadLabel}>{t.workload}</span>
                {availableScenarios.length > 1 ? (
                  <dl>
                    <InferenceScenarioSelector variant="caption" />
                  </dl>
                ) : selectedScenario === Scenario.AgenticTraces ? (
                  'AgentX'
                ) : (
                  getScenarioLabel(selectedScenario, locale)
                )}
              </div>
            ) : (
              <div className={workspace ? styles.model : 'min-w-0 col-span-2'}>{modelSelector}</div>
            )}
            {!isMobile && scenarioSelector && (
              <div className="hidden md:contents">{scenarioSelector}</div>
            )}
            {(!workspace || availablePrecisions.length > 0) && (
              <div className={workspace ? styles.precision : 'min-w-0 col-span-2 md:col-span-1'}>
                {precisionSelector}
              </div>
            )}
          </div>
        </ControlPanel>

        <SecondaryControls
          workspace={workspace}
          mobile={isMobile}
          count={secondaryCount}
          historyControls={historyControls}
          historyDetails={historyDetails}
        >
          {isMobile && scenarioSelector && (
            <div className="grid min-w-0 grid-cols-2 items-start gap-3 md:hidden">
              {scenarioSelector}
            </div>
          )}
          <ChartConfigPanel
            className={
              trailingPanel
                ? 'lg:col-span-5'
                : hideGpuComparison
                  ? 'lg:col-span-12'
                  : 'lg:col-span-8'
            }
          >
            {showXAxisMode && <XAxisModeSelector />}
            <YAxisMetricSelector
              className={showXAxisMode ? undefined : 'sm:col-span-2'}
              tokenBasisVisible={tokenBasisVisible}
              showsMeasuredMetrics={showsMeasuredMetrics}
              onValueChange={handleYAxisMetricChange}
            />

            {mounted && showsMeasuredMetrics && getMeasuredMetricConfig(selectedYAxisMetric) && (
              <MeasuredMetricControls
                metric={selectedYAxisMetric}
                onChange={handleYAxisMetricChange}
                compare={powerCompare}
                onCompareChange={setPowerCompare}
              />
            )}

            {mounted && usesTokenSalePricing(selectedYAxisMetric) && (
              <div className="flex min-w-0 flex-col space-y-1.5 sm:col-span-2">
                <LabelWithTooltip
                  htmlFor="token-revenue-price-source"
                  label={t.revenuePriceSource}
                  tooltip={t.revenuePriceSourceTooltip}
                />
                <Select
                  value={tokenRevenuePriceSource}
                  onValueChange={(value) => {
                    setTokenRevenuePriceSource(value as 'normalized' | 'openrouter');
                    track('inference_token_revenue_price_source_selected', {
                      ...analyticsContext,
                      source: value,
                    });
                  }}
                >
                  <SelectTrigger
                    id="token-revenue-price-source"
                    data-testid="token-revenue-price-source"
                    className="w-full"
                  >
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent portalled={false}>
                    <SelectItem value="normalized">{t.normalizedPrice}</SelectItem>
                    <SelectItem value="openrouter">{t.openRouterPrice}</SelectItem>
                  </SelectContent>
                </Select>
                {tokenRevenuePriceSource === 'openrouter' && (
                  <p
                    data-testid="openrouter-price-summary"
                    className="text-xs text-muted-foreground"
                  >
                    {openRouterPricingLoading
                      ? t.openRouterLoading
                      : openRouterPricingError || !tokenRevenuePricing
                        ? t.openRouterUnavailable
                        : t.openRouterSummary(
                            formatTokenPriceLabel(tokenRevenuePricing.inputPerMillion),
                            selectedScenario === Scenario.AgenticTraces
                              ? formatTokenPriceLabel(
                                  cachedInputPricePerMillion(tokenRevenuePricing),
                                )
                              : null,
                            formatTokenPriceLabel(tokenRevenuePricing.outputPerMillion),
                          )}{' '}
                    {openRouterModelId && (
                      <a
                        href={`https://openrouter.ai/${openRouterModelId}`}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="underline underline-offset-2"
                        data-testid="openrouter-pricing-link"
                        onClick={() => {
                          track('inference_openrouter_pricing_opened', {
                            model: selectedModel,
                            openrouter_model_id: openRouterModelId,
                          });
                        }}
                      >
                        {t.viewOpenRouter}
                      </a>
                    )}
                  </p>
                )}
              </div>
            )}

            {!showXAxisMode &&
              graphs.some((g) => g.chartDefinition?.chartType === 'interactivity') &&
              selectedIsInputMetric &&
              selectedScenario !== Scenario.AgenticTraces && (
                <div className="flex flex-col space-y-1.5 lg:col-span-1">
                  <LabelWithTooltip
                    htmlFor="x-axis-select"
                    label={t.xAxisMetric}
                    tooltip={t.xAxisMetricTooltip}
                  />
                  <Select
                    onValueChange={handleXAxisMetricChange}
                    value={selectedXAxisMetric ?? 'p90_ttft'}
                  >
                    <SelectTrigger
                      id="x-axis-select"
                      data-testid="xaxis-metric-selector"
                      className="w-full"
                    >
                      <SelectValue />
                    </SelectTrigger>
                    <SelectContent portalled={false}>
                      <SelectItem value="p90_ttft">P90 TTFT</SelectItem>
                    </SelectContent>
                  </Select>
                </div>
              )}

            {xAxisScale}
          </ChartConfigPanel>
        </SecondaryControls>
        {trailingPanel && <div className="min-w-0 lg:col-span-7">{trailingPanel}</div>}
      </div>
    </TooltipProvider>
  );
}

export function YAxisMetricSelector({
  onValueChange,
  primaryOnly = false,
  showsMeasuredMetrics = false,
  tokenBasisVisible = false,
  className,
}: {
  onValueChange: (value: string) => void;
  primaryOnly?: boolean;
  showsMeasuredMetrics?: boolean;
  tokenBasisVisible?: boolean;
  className?: string;
}) {
  const locale = useLocale();
  const t = STRINGS[locale];
  const { selectedYAxisMetric } = useInferenceDisplay();
  const featureGateUnlocked = useFeatureGate();
  const visibleGroups = useMemo(
    () =>
      METRIC_GROUPS.filter(
        (g) =>
          !g.gated ||
          featureGateUnlocked ||
          (g.metrics as readonly string[]).includes(selectedYAxisMetric),
      ),
    [featureGateUnlocked, selectedYAxisMetric],
  );
  const selectedMetricKey = selectedYAxisMetric.replace(/^y_/u, '');
  const selectedTier: CostTier | undefined = isMetricKey(selectedMetricKey)
    ? metricCostTier(selectedMetricKey)
    : undefined;
  const carriedTier: CostTier = selectedTier ?? 'hyperscaler';

  const searchableYAxisOptions = useMemo(() => {
    const seenFamilies = new Set<CostMetricFamilyId>();
    return visibleGroups
      .map((group) => {
        const options = group.metrics.flatMap((m) => {
          // A trend value blends points whose basis is Measured or Assumed, so J per active
          // token and the per-query percentiles are offered only per point on PowerX.
          if (!METRIC_TITLE_MAP.has(m) || isPerPointOnlyMetric(m)) return [];
          const key = m.replace(/^y_/u, '') as MetricKey;
          const family = costMetricFamily(key);
          if (family) {
            if (seenFamilies.has(family)) return [];
            seenFamilies.add(family);
            const tieredKey = metricForCostTier(family, carriedTier) ?? key;
            return [
              {
                value: `y_${tieredKey}`,
                help: <MetricExplanation metricKey={tieredKey} />,
                label: metricChartTitle(key, locale),
              },
            ];
          }
          return [
            {
              value: m,
              help: <MetricExplanation metricKey={key} />,
              label:
                (locale === 'zh' ? METRIC_TITLE_ZH_MAP.get(m) : undefined) ??
                METRIC_TITLE_MAP.get(m)!,
            },
          ];
        });
        return {
          groupLabel: locale === 'zh' ? group.labelZh : group.label,
          options,
        };
      })
      .filter((g) => g.options.length > 0);
  }, [visibleGroups, locale, carriedTier]);

  const pickerYAxisOptions = useMemo(
    () =>
      showsMeasuredMetrics
        ? searchableYAxisOptions
        : searchableYAxisOptions
            .map((group) => ({
              ...group,
              options: group.options.filter((option) => !getMeasuredMetricConfig(option.value)),
            }))
            .filter((group) => group.options.length > 0),
    [searchableYAxisOptions, showsMeasuredMetrics],
  );

  const groupedYAxisOptions = useMemo(() => {
    const selectedConfig = getMeasuredMetricConfig(selectedYAxisMetric);
    const seen = new Set<MeasuredMetricFamily>();
    return pickerYAxisOptions.map((group) => ({
      ...group,
      groupLabel: group.options.some((option) => getMeasuredMetricConfig(option.value))
        ? t.measuredGroup
        : group.groupLabel,
      options: group.options.flatMap((option) => {
        const config = getMeasuredMetricConfig(option.value);
        if (!config) return [option];
        if (seen.has(config.family)) return [];
        seen.add(config.family);
        const value =
          selectedConfig?.family === config.family
            ? selectedYAxisMetric
            : selectedConfig
              ? changeMeasuredMetricConfig(selectedYAxisMetric, {
                  family: config.family,
                })
              : MEASURED_METRIC_DEFAULTS[config.family];
        return [
          {
            value,
            label: config.family === 'power' ? t.measuredPower : t.measuredEnergy,
            help: <MetricExplanation metricKey={value.replace(/^y_/u, '') as MetricKey} />,
          },
        ];
      }),
    }));
  }, [pickerYAxisOptions, selectedYAxisMetric, t]);

  const options = groupedYAxisOptions.flatMap((group) => group.options);
  const primary = PRIMARY_Y_AXIS_METRICS.flatMap((metric) => {
    const family = costMetricFamily(metric.slice(2) as MetricKey);
    const tiered = family && metricForCostTier(family, carriedTier);
    return options.filter((option) => option.value === (tiered ? `y_${tiered}` : metric));
  });
  const groups = [{ label: '', options: primary }];
  if (!primaryOnly) {
    groups.push({
      label: t.advanced,
      options: options.filter((option) => !primary.includes(option)),
    });
  }

  return (
    <div className={cn('flex min-w-0 flex-col space-y-1.5', className)}>
      <div className="flex items-center justify-between gap-2">
        <LabelWithTooltip
          htmlFor="y-axis-select"
          label={t.yAxisMetric}
          tooltip={primaryOnly ? t.newsMetricTooltip : t.yAxisMetricTooltip}
        />
        {tokenBasisVisible && <TokenBasisToggle />}
      </div>
      <SearchableSelect
        triggerId="y-axis-select"
        triggerTestId="yaxis-metric-selector"
        fallbackLabel={
          primaryOnly && isMetricKey(selectedMetricKey)
            ? metricChartTitle(selectedMetricKey, locale)
            : undefined
        }
        value={selectedYAxisMetric}
        onValueChange={onValueChange}
        placeholder={t.yAxisMetric}
        trackPrefix="yaxis_metric"
        groups={groups}
        searchable={!primaryOnly}
        searchGroups={
          primaryOnly
            ? undefined
            : groupedYAxisOptions.map((g, index) => ({
                label: g.groupLabel,
                options: [
                  ...g.options.filter((option) => getMeasuredMetricConfig(option.value)),
                  ...pickerYAxisOptions[index].options,
                ],
              }))
        }
        searchPlaceholder={locale === 'zh' ? '搜索…' : undefined}
        searchAriaLabel={locale === 'zh' ? '搜索指标选项' : undefined}
        noResultsLabel={locale === 'zh' ? '无结果' : undefined}
        clearSearchLabel={locale === 'zh' ? '清除搜索' : undefined}
      />
    </div>
  );
}
