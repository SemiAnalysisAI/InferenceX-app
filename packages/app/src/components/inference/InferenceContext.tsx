'use client';

import { isVideoModelId } from '@/components/video-benchmark/models';
import {
  type ReactNode,
  type SetStateAction,
  createContext,
  startTransition,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useOptimistic,
  useRef,
  useState,
} from 'react';
import { usePathname } from 'next/navigation';

import { DISPLAY_MODEL_TO_DB, rowInDrafterVariant } from '@semianalysisai/inferencex-constants';
import type { BenchmarkRow } from '@/lib/api/api';
import { track, trackOncePerPageview } from '@/lib/analytics/analytics';
import {
  type SelectionAnalyticsContext,
  selectionAnalyticsContext,
} from '@/lib/analytics/selection-context';
import { EngineComparisonConfirmation } from '@/components/inference/ui/engine-comparison-confirmation';
import {
  needsEngineComparisonConsent,
  supportsEngineComparisonConsent,
  useEngineComparisonConsent,
} from './hooks/use-engine-comparison-consent';
import {
  FAVORITE_PRESETS,
  type FavoritePreset,
  matchesPresetHwFilter,
} from '@/components/favorites/favorite-presets';

import {
  useGlobalFilterActions,
  useGlobalFilterAvailability,
  useGlobalFilterRun,
  drafterLines,
  useGlobalFilterSelection,
  useGlobalFilterWorkflow,
  useWarmFilterChange,
} from '@/providers/GlobalFilterContext';
import { useUnofficialRun } from '@/providers/unofficial-run-provider';
import { useFeatureGate } from '@/lib/runtime/use-feature-gate';
import type {
  InferenceActionsContextType,
  InferenceData,
  InferenceDataContextType,
  InferenceDisplayContextType,
  InferenceFiltersContextType,
  InferencePricing,
  PowerCompare,
  TokenRevenuePriceSource,
} from '@/components/inference/types';
import {
  resolveMetricConfigKey,
  tokenBasisForMetric,
} from '@/components/inference/metric-registry';
import { Button } from '@/components/ui/button';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';
import {
  useChartUIState,
  useChartToggleSet,
  useChartDataFilter,
  useUrlStateSync,
} from '@/hooks/useChartContext';
import { SavedUrlStateContext, useUrlState } from '@/hooks/useUrlState';
import { serializeMaxXRulers, serializePerfRulers } from '@/lib/d3-chart/layers/perf-ruler';
import type { FixedSequenceStatistic } from '@/components/inference/utils/resolveXAxisField';
import { parsePowerCompare } from '@/components/inference/utils/power-compare';
import {
  hasIdleWindow,
  parseUtilization,
  UTILIZATION_DEFAULT,
} from '@/components/inference/utils/utilization';
import {
  hasPowerRoleRows,
  parsePowerXRole,
  resolvePowerXRole,
  rewriteLegacyPowerRoleParams,
  type PowerXRole,
} from '@/components/inference/powerx/powerx-role';
import {
  PERSISTED_PERF_RULER_CHART_ID,
  PerfRulerStoreContext,
  persistedPerfRulerAxisKey,
  usePerfRulerStoreValue,
} from '@/components/inference/perf-ruler-store';
import { useParetoHighlightToggle } from './hooks/useParetoHighlightToggle';
import { customCostsFromUrl, customCostsToUrl, publishedCostsForTier } from './published-costs';
import { useOpenRouterPricing } from '@/hooks/api/use-openrouter-pricing';
import {
  DEFAULT_Y_AXIS_METRIC,
  hasExplicitUrlParam,
  isNeonAvailable,
  isNeonKey,
  openLines,
} from '@/lib/routing/url-state';
import { computeToggle } from '@/hooks/useTogglableSet';
import { setsEqual } from '@/lib/shared/toggle-set';
import { datesOfLines, linesForModels } from '@/lib/benchmarks/availability-index';
import {
  getHardwareConfig,
  getModelSortIndex,
  GPU_KEY_ALIASES,
  isKnownGpu,
  tcoBasisFromParam,
} from '@/lib/catalog/constants';
import { frameworkFamily } from '@/lib/catalog/framework-family';
import {
  getOpenRouterModelId,
  isBestPerSkuDefaultOff,
  Scenario,
  scenarioKind,
} from '@/lib/catalog/data-mappings';
import { NORMALIZED_TOKEN_REVENUE_PRICING, usesTokenSalePricing } from './token-revenue';
import { useLocale } from '@/lib/i18n/use-locale';
import {
  EngineComparisonConflictProvider,
  type EngineComparisonConflictDetail,
  type EngineSwap,
} from '@/components/inference/ui/engine-comparison-conflict-notice';
import {
  effectiveLegendItems,
  exclusionResolutionFamilies,
  resolveExclusionGroups,
  resolveExclusionToggle,
  type Exclusion,
  type ExclusionConflictPolicy,
} from '@/lib/benchmarks/exclusion';
import type { TokenBasis } from '@/lib/benchmarks/benchmark-transform';
import type { MemoryBasis } from '@/lib/benchmarks/memory-basis';
import { getDisplayLabel } from '@/lib/shared/utils';
import {
  isAgenticOnlyXAxisMode,
  useChartData,
  X_AXIS_MODES,
  type XAxisMode,
} from './hooks/useChartData';
import { buildActiveComparisonIds, resolveComparisonEntries } from './utils/comparisonEntry';
import {
  comparisonDefaultGroup,
  comparisonExclusionPolicy,
  comparisonExclusion as resolveComparisonExclusion,
  isEngineGuardLifted,
  overlayAwareExclusion,
} from './utils/comparison-exclusion';
import { resolveLabelState, serializeLabelState } from './utils/label-defaults';
import { defaultInferenceHardware, defaultInferenceXAxisMode } from './utils/model-defaults';
import { POWERX_DEFAULT_METRIC, resolvePowerXScenarioKind } from './powerx/powerx-views';
import {
  isVideoPowerXXMetric,
  VIDEO_POWERX_DEFAULT_X,
  type VideoPowerXXMetric,
} from '@/lib/power/video-powerx-axis';
import { usePowerXSurface } from './ui/powerx-surface';
import { bestSeriesPerSku, skuColumns, withUnrankedSkus } from './utils/best-series-per-sku';
import { resolveBenchmarkSeed } from './utils/benchmark-seed';
import { resolveChartRuns } from './utils/chart-runs';
import { warmInferenceSelection } from './selection-warm';
import {
  EMPTY_QUICK_FILTERS,
  parseDeploymentModes,
  parsePowerTiers,
  matchesQuickFilters,
  type DeploymentMode,
  type PowerTier,
  type QuickFilters,
  type SpecMode,
} from './utils/quickFilters';

const splitUrlList = (value: string | undefined): string[] =>
  value ? value.split(',').filter(Boolean) : [];

const NO_NEON_KEYS: string[] = [];

const InferenceDataContext = createContext<InferenceDataContextType | undefined>(undefined);
const InferenceFiltersContext = createContext<InferenceFiltersContextType | undefined>(undefined);
const InferenceDisplayContext = createContext<InferenceDisplayContextType | undefined>(undefined);
const InferenceActionsContext = createContext<InferenceActionsContextType | undefined>(undefined);

export const INFERENCE_CONTEXT_STRINGS = {
  en: {
    dateRangeResetTitle: 'Date Range Reset',
    dateRangeResetDescription:
      'The chip configs are not available in the selected date range. The date range will be reset.',
    ok: 'OK',
  },
  zh: {
    dateRangeResetTitle: '重置日期范围',
    dateRangeResetDescription: '所选日期范围内没有这些芯片配置，将重置日期范围。',
    ok: '确定',
  },
} as const;

/** Selectable keys a hardware request names; a bare GPU (`b200`) covers every engine on it. */
export function matchRequestedHw(
  request: ReadonlySet<string>,
  selectable: ReadonlySet<string>,
): Set<string> {
  const prefixes = [...request].filter((k) => !k.includes('_'));
  return new Set(
    [...selectable].filter(
      (k) => request.has(k) || prefixes.some((p) => k.startsWith(`${p}_`) || k === p),
    ),
  );
}

/**
 * Engine families dropped from the keys a URL request named outright. Expanding a bare GPU or
 * falling back to every selectable key is a default, which resolves without a notice.
 */
export function requestedHwConflict(
  request: ReadonlySet<string>,
  proposed: ReadonlySet<string>,
  result: ReadonlySet<string>,
  exclusion: Exclusion,
): { kept: string[]; dropped: string[]; partial: string[] } | null {
  const families = exclusionResolutionFamilies(
    [...proposed].filter((key) => request.has(key)),
    result,
    exclusion,
  );
  return families.dropped.length > 0 || families.partial.length > 0 ? families : null;
}

function useStableInferenceActions(
  actions: InferenceActionsContextType,
): InferenceActionsContextType {
  const actionsRef = useRef(actions);
  actionsRef.current = actions;

  return useMemo(() => {
    const stableActions = {} as InferenceActionsContextType;
    const writableActions = stableActions as unknown as Record<
      keyof InferenceActionsContextType,
      (...args: never[]) => unknown
    >;
    for (const key of Object.keys(actions) as (keyof InferenceActionsContextType)[]) {
      writableActions[key] = (...args: never[]) => {
        const currentAction = actionsRef.current[key] as (...currentArgs: never[]) => unknown;
        return currentAction(...args);
      };
    }
    return stableActions;
  }, []);
}

export function InferenceContextsProvider({
  children,
  data,
  filters,
  display,
  actions,
}: {
  children: ReactNode;
  data: InferenceDataContextType;
  filters: InferenceFiltersContextType;
  display: InferenceDisplayContextType;
  actions: InferenceActionsContextType;
}) {
  const stableActions = useStableInferenceActions(actions);
  return (
    <InferenceActionsContext.Provider value={stableActions}>
      <InferenceDataContext.Provider value={data}>
        <InferenceFiltersContext.Provider value={filters}>
          <InferenceDisplayContext.Provider value={display}>
            {children}
          </InferenceDisplayContext.Provider>
        </InferenceFiltersContext.Provider>
      </InferenceDataContext.Provider>
    </InferenceActionsContext.Provider>
  );
}

export function resolveEffectiveXAxisMode(
  requestedMode: XAxisMode,
  scenario: Parameters<typeof scenarioKind>[0],
  scenarioResolved: boolean,
): XAxisMode {
  if (!scenarioResolved) return requestedMode;
  // The video scenario has one chart; its own x axes swap on it, as agentic's modes do.
  if (scenarioKind(scenario) === 'video') return 'e2e';
  return scenarioKind(scenario) === 'fixed-seq' && isAgenticOnlyXAxisMode(requestedMode)
    ? 'interactivity'
    : requestedMode;
}

/**
 * The chart's loading and error state. Availability and workflow runs describe benchmark data;
 * the video scenario charts VideoGenX History alone, so only its own read can fail or hold it.
 */
export function chartLoadState(
  kind: 'fixed-seq' | 'agentic' | 'video',
  state: {
    availabilityError: string | null;
    workflowError: string | null;
    chartDataError: string | null;
    loading: boolean;
    refreshing: boolean;
  },
): { loading: boolean; refreshing: boolean; error: string | null } {
  const availabilityError = kind === 'video' ? null : state.availabilityError;
  const workflowError = kind === 'video' ? null : state.workflowError;
  return {
    loading: !availabilityError && state.loading,
    refreshing: !availabilityError && state.refreshing,
    error: availabilityError || workflowError || state.chartDataError,
  };
}

export function resolveE2eXAxisMetric(
  requestedMetric: string | null,
  mode: XAxisMode,
  scenario: Parameters<typeof scenarioKind>[0],
  percentile: string,
  fixedSequenceStatistic: FixedSequenceStatistic = 'median',
): string | null {
  if (mode === 'ttft') {
    return scenarioKind(scenario) === 'agentic'
      ? `${percentile}_ttft`
      : `${fixedSequenceStatistic}_ttft`;
  }
  if (mode === 'e2e') return null;
  return requestedMetric;
}

function readXAxisMode(value: string | undefined) {
  return X_AXIS_MODES.find((mode) => mode === value) ?? null;
}

export function InferenceProvider({
  children,
  activeTab,
  initialActiveHwTypes,
  quotedHwTypes,
  compareGpuPair,
  benchmarkQueryScope,
  initialBenchmarkModel,
  initialBenchmarkRows,
  initialBenchmarkScenario,
  initialYAxisMetric,
  autoSelectAllGpus = false,
  lockedFrameworks,
  minimalChrome = false,
  quietEngineResolution = false,
}: {
  children: ReactNode;
  activeTab: string;
  initialActiveHwTypes?: string[];
  /** Lines the page quotes for `initialBenchmarkModel`. Where engines clash, a chip opens on theirs. */
  quotedHwTypes?: readonly string[];
  compareGpuPair?: readonly [string, string];
  benchmarkQueryScope?: string;
  initialBenchmarkModel?: string;
  initialBenchmarkRows?: BenchmarkRow[];
  /** Sequence the seed rows cover; omit when they cover every sequence. */
  initialBenchmarkScenario?: string;
  initialYAxisMetric?: string;
  autoSelectAllGpus?: boolean;
  lockedFrameworks?: readonly string[];
  minimalChrome?: boolean;
  quietEngineResolution?: boolean;
}) {
  const locale = useLocale();
  const localeStrings = INFERENCE_CONTEXT_STRINGS[locale];
  const isActive =
    activeTab === 'inference' || activeTab === 'historical' || activeTab === 'compare';

  const {
    selectedModel,
    selectedDrafter,
    effectiveScenario,
    scenarioResolved,
    effectivePrecisions,
    tcoBasis,
    chipBasis,
  } = useGlobalFilterSelection();
  const {
    setSelectedModel,
    setSelectedScenario,
    setSelectedPrecisions,
    setSelectedRunDate,
    setSelectedRunId,
  } = useGlobalFilterActions();
  const { selectedRunDate, selectedRunDateRev, selectedRunId, effectiveRunDate } =
    useGlobalFilterRun();
  const {
    availableModels,
    availableScenarios,
    availablePrecisions,
    availableDates,
    availability,
    availabilitySettled,
    availabilityError,
  } = useGlobalFilterAvailability();
  const { availableRuns, workflowError } = useGlobalFilterWorkflow();
  // The requested flag is known on the first render. Waiting for overlay data would start the
  // page on official-only rules and flip them (resetting the GPU selection) when it lands.
  const { isUnofficialRunRequested, getOverlayData, activeOverlayHwTypes } = useUnofficialRun();
  const featureGateUnlocked = useFeatureGate();
  const engineGuardLifted = isEngineGuardLifted(isUnofficialRunRequested, featureGateUnlocked);
  const engineConsent = useEngineComparisonConsent(
    `${selectedModel}|${effectiveScenario}|${effectivePrecisions.join(',')}`,
  );
  const consentSupported = supportsEngineComparisonConsent(effectiveScenario);
  const comparisonGuardLifted = engineGuardLifted || (consentSupported && engineConsent.accepted);

  const { getUrlParam, setUrlParams, hasUrlParam, isSaved } = useUrlState();
  if (!isSaved) openLines(selectedModel);
  const isExplicit = isSaved ? hasUrlParam : hasExplicitUrlParam;
  const pathname = usePathname();
  const [hasExplicitRunSelection, setHasExplicitRunSelection] = useState(() =>
    Boolean(getUrlParam('g_rundate') || getUrlParam('g_runid')),
  );
  const runPinned = hasExplicitRunSelection || selectedRunDateRev !== 0;
  const selectRunManually = useCallback(
    (runId: string) => {
      setHasExplicitRunSelection(true);
      setSelectedRunId(runId);
    },
    [setSelectedRunId],
  );

  const [overviewHistoryPair, setOverviewHistoryPair] = useState(() => {
    const currentConfigKey = getUrlParam('i_overview_current');
    const baselineConfigKey = getUrlParam('i_overview_baseline');
    return currentConfigKey && baselineConfigKey
      ? { currentConfigKey, baselineConfigKey }
      : undefined;
  });
  const clearOverviewHistoryPair = useCallback(() => {
    setOverviewHistoryPair(undefined);
    setUrlParams({ i_overview_current: '', i_overview_baseline: '' });
  }, [setUrlParams]);

  const exclusion = useMemo(
    () =>
      resolveComparisonExclusion(
        selectedModel,
        effectiveScenario,
        comparisonGuardLifted,
        overviewHistoryPair !== undefined,
      ),
    [selectedModel, effectiveScenario, comparisonGuardLifted, overviewHistoryPair],
  );
  const requestEngineComparison = useCallback(
    (keys: Iterable<string>, apply: () => void): boolean => {
      if (!consentSupported || !needsEngineComparisonConsent(keys, exclusion)) return false;
      engineConsent.request(apply);
      track('inference_engine_comparison_confirmation_opened');
      return true;
    },
    [consentSupported, exclusion, engineConsent.request],
  );
  const defaultExclusionGroup = useMemo(
    () =>
      selectedDrafter?.engineFamily ?? comparisonDefaultGroup(effectiveScenario, engineGuardLifted),
    [selectedDrafter, effectiveScenario, engineGuardLifted],
  );
  const exclusionPolicy: ExclusionConflictPolicy = comparisonExclusionPolicy(effectiveScenario);

  const [selectedDates, setSelectedDates] = useState<string[]>(() => {
    const urlDates = getUrlParam('i_dates');
    return urlDates ? urlDates.split(',').filter(Boolean) : [];
  });
  const [selectedDateRange, setSelectedDateRange] = useState<{
    startDate: string;
    endDate: string;
  }>(() => {
    const startDate = getUrlParam('i_dstart') || '';
    const endDate = getUrlParam('i_dend') || '';
    return startDate && endDate ? { startDate, endDate } : { startDate: '', endDate: '' };
  });
  const [isCheckingAvailableDates] = useState(false);
  const [showDateRangeDialog, setShowDateRangeDialog] = useState(false);

  const [engineConflict, setEngineConflict] = useState<EngineComparisonConflictDetail | null>(null);
  const dismissEngineConflict = useCallback(() => setEngineConflict(null), []);
  useEffect(() => {
    if (comparisonGuardLifted) setEngineConflict(null);
  }, [comparisonGuardLifted]);

  const [selectedGpuState, setSelectedGpuState] = useState<string[]>([]);
  const [gpuUrlHydrated, setGpuUrlHydrated] = useState(false);
  // The reader picked these GPUs, here or in a shared URL; remembered or automatic picks are not.
  const gpuSelectionChosenRef = useRef(false);
  useEffect(() => {
    const urlGpus = getUrlParam('i_gpus');
    if (urlGpus) setSelectedGpuState(urlGpus.split(',').filter(Boolean));
    // Effects run after the layout-effect URL refresh, so this reads the live URL.
    gpuSelectionChosenRef.current = Boolean(urlGpus) && isExplicit('i_gpus');
    setGpuUrlHydrated(true);
  }, [getUrlParam, isExplicit]);
  const selectedGpuResolution = useMemo(() => {
    if (!scenarioResolved || !exclusion || selectedGpuState.length < 2) return null;
    const resolution = resolveExclusionGroups(
      new Set(selectedGpuState),
      new Set(),
      exclusion,
      exclusionPolicy,
      defaultExclusionGroup,
    );
    const selection = [...resolution.result];
    if (
      selection.length === selectedGpuState.length &&
      selection.every((gpu, index) => gpu === selectedGpuState[index])
    ) {
      return null;
    }
    return {
      selection,
      ...exclusionResolutionFamilies(selectedGpuState, resolution.result, exclusion),
    };
  }, [selectedGpuState, scenarioResolved, exclusion, exclusionPolicy, defaultExclusionGroup]);
  const selectedGPUs = selectedGpuResolution?.selection ?? selectedGpuState;
  const notifiedGpuResolutionRef = useRef('');
  useEffect(() => {
    if (!selectedGpuResolution) {
      notifiedGpuResolutionRef.current = '';
      return;
    }
    const resolutionKey = `${selectedGpuResolution.selection.join(',')}|${selectedGpuResolution.dropped.join(',')}|${selectedGpuResolution.partial.join(',')}`;
    if (resolutionKey === notifiedGpuResolutionRef.current) return;
    notifiedGpuResolutionRef.current = resolutionKey;
    // A selection the reader never made resolves silently; the reader's own is explained.
    if (
      gpuSelectionChosenRef.current &&
      (selectedGpuResolution.dropped.length > 0 || selectedGpuResolution.partial.length > 0)
    ) {
      setEngineConflict({
        kind: 'resolved',
        kept: selectedGpuResolution.kept,
        dropped: selectedGpuResolution.dropped,
        partial: selectedGpuResolution.partial,
      });
    }
  }, [selectedGpuResolution]);
  const powerXSurface = usePowerXSurface();
  // Old PowerX share links encoded a GPU role in i_metric or i_pcompare; read them onto i_role
  // once. Outside PowerX the role metrics are still Scope choices, so their links stay as they are.
  const [initialRoleParams] = useState(() => {
    const params = {
      metric: getUrlParam('i_metric'),
      compare: getUrlParam('i_pcompare'),
      role: getUrlParam('i_role'),
    };
    return powerXSurface ? rewriteLegacyPowerRoleParams(params) : params;
  });
  const [storedYAxisMetric, setStoredYAxisMetric] = useState<string>(() =>
    resolveMetricConfigKey(initialRoleParams.metric, initialYAxisMetric ?? DEFAULT_Y_AXIS_METRIC),
  );
  const [storedPowerCompare, setPowerCompare] = useState<PowerCompare>(() =>
    parsePowerCompare(initialRoleParams.compare),
  );
  const [powerRoleState, setPowerRole] = useState<PowerXRole>(() =>
    parsePowerXRole(initialRoleParams.role),
  );
  // False once the loaded rows have no per-pool telemetry: the charts then draw All GPUs and
  // the stored role waits for a model or scenario that splits.
  const [powerRoleSplit, setPowerRoleSplit] = useState(true);
  // The GPU role only exists on PowerX; elsewhere every chart reads all GPUs.
  const storedPowerRole: PowerXRole = powerXSurface ? powerRoleState : 'all';
  const powerRole: PowerXRole = powerRoleSplit ? storedPowerRole : 'all';
  const selectedScenarioKind = scenarioKind(effectiveScenario);
  const effectivePowerSelection = useMemo(
    () =>
      resolvePowerXRole(
        resolvePowerXScenarioKind(
          { metric: storedYAxisMetric, compare: storedPowerCompare },
          selectedScenarioKind,
        ),
        powerRole,
      ),
    [storedYAxisMetric, storedPowerCompare, powerRole, selectedScenarioKind],
  );
  // What the charts draw: the stored choice, or the metric + compare a GPU role pins.
  const selectedYAxisMetric = effectivePowerSelection.metric;
  const powerCompare = effectivePowerSelection.compare;
  const [tokenRevenuePriceSource, setTokenRevenuePriceSource] = useState<TokenRevenuePriceSource>(
    () => (getUrlParam('i_revenue') === 'openrouter' ? 'openrouter' : 'normalized'),
  );
  const openRouterModelId = getOpenRouterModelId(selectedModel);
  const openRouterPricingQuery = useOpenRouterPricing(
    openRouterModelId,
    usesTokenSalePricing(selectedYAxisMetric) && tokenRevenuePriceSource === 'openrouter',
  );
  const tokenRevenuePricing =
    tokenRevenuePriceSource === 'normalized'
      ? NORMALIZED_TOKEN_REVENUE_PRICING
      : (openRouterPricingQuery.data ?? null);
  const openRouterPricingError =
    tokenRevenuePriceSource === 'openrouter'
      ? openRouterModelId
        ? openRouterPricingQuery.error instanceof Error
          ? openRouterPricingQuery.error.message
          : null
        : 'No OpenRouter model mapping is configured.'
      : null;
  const [selectedXAxisMetric, setSelectedXAxisMetric] = useState<string | null>(
    () => getUrlParam('i_xmetric') || 'p90_ttft',
  );
  const [requestedE2eXAxisMetric] = useState<string | null>(
    () => getUrlParam('i_e2e_xmetric') || 'p90_ttft',
  );
  const [requestedXAxisMode, setRequestedXAxisMode] = useState<XAxisMode | null>(() =>
    isSaved ? readXAxisMode(getUrlParam('i_xmode')) : null,
  );
  const xAxisModeFromUrlRef = useRef(isSaved);
  useEffect(() => {
    if (xAxisModeFromUrlRef.current) return;
    const value = readXAxisMode(getUrlParam('i_xmode'));
    if (value) {
      xAxisModeFromUrlRef.current = true;
      setRequestedXAxisMode(value);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  const defaultXAxisMode =
    activeTab === 'inference' ? defaultInferenceXAxisMode(selectedModel) : 'interactivity';
  const selectedXAxisMode = resolveEffectiveXAxisMode(
    requestedXAxisMode ?? defaultXAxisMode,
    effectiveScenario,
    scenarioResolved,
  );
  const handleSetXAxisMode = useCallback((mode: XAxisMode) => {
    xAxisModeFromUrlRef.current = true;
    setRequestedXAxisMode(mode);
  }, []);
  const [fixedSequenceStatistic, setFixedSequenceStatistic] =
    useState<FixedSequenceStatistic>('median');
  useEffect(() => {
    setFixedSequenceStatistic(getUrlParam('i_mstat') === 'mean' ? 'mean' : 'median');
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  const [requestedTokenBasis, setTokenBasis] = useState<TokenBasis>('total');
  useEffect(() => {
    setTokenBasis(getUrlParam('i_tokens') === 'uncached' ? 'uncached' : 'total');
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  // The Horace He Metric is hidden behind the feature gate; locked viewers always see the total basis.
  const tokenBasis: TokenBasis = featureGateUnlocked ? requestedTokenBasis : 'total';
  const [requestedMemoryBasis, setMemoryBasis] = useState<MemoryBasis>('provisioned');
  useEffect(() => {
    setMemoryBasis(getUrlParam('i_mem') === 'by-use' ? 'by-use' : 'provisioned');
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  const [storedUtilization, setUtilization] = useState(UTILIZATION_DEFAULT);
  useEffect(() => {
    setUtilization(parseUtilization(getUrlParam('i_putil')) ?? UTILIZATION_DEFAULT);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  const utilization =
    powerXSurface && powerRole === 'all' && selectedScenarioKind !== 'video'
      ? storedUtilization
      : UTILIZATION_DEFAULT;

  const selectedPercentile = 'p90';
  const selectedE2eXAxisMetric = resolveE2eXAxisMetric(
    requestedE2eXAxisMetric,
    selectedXAxisMode,
    effectiveScenario,
    selectedPercentile,
    fixedSequenceStatistic,
  );
  const [scaleType, setScaleType] = useState<'auto' | 'linear' | 'log'>(
    () => (getUrlParam('i_scale') as 'auto' | 'linear' | 'log') || 'auto',
  );

  const [quickFilterVendors, setQuickFilterVendors] = useState<string[]>([]);
  const [quickFilterFrameworksState, setQuickFilterFrameworksState] = useState<string[]>([]);
  const frameworkLock = useMemo<string[] | null>(
    () => (lockedFrameworks && lockedFrameworks.length > 0 ? [...lockedFrameworks] : null),
    [lockedFrameworks],
  );
  const quickFilterFrameworks = frameworkLock ?? quickFilterFrameworksState;
  const setQuickFilterFrameworks = useCallback(
    (next: SetStateAction<string[]>) => {
      if (frameworkLock) return;
      setQuickFilterFrameworksState(next);
    },
    [frameworkLock],
  );
  const [quickFilterDeployment, setQuickFilterDeployment] = useState<DeploymentMode[]>([]);
  const [quickFilterSpec, setQuickFilterSpec] = useState<SpecMode[]>([]);
  const [quickFilterPower, setQuickFilterPower] = useState<PowerTier[]>([]);
  const [quickFilterTopologies, setQuickFilterTopologies] = useState<string[]>([]);
  useEffect(() => {
    const parse = (key: 'i_vendor' | 'i_fw' | 'i_disagg' | 'i_spec' | 'i_power' | 'i_topology') =>
      splitUrlList(getUrlParam(key));
    const vendors = parse('i_vendor');
    const frameworks = parse('i_fw');
    const deployment = parseDeploymentModes(parse('i_disagg'));
    const spec = parse('i_spec') as SpecMode[];
    const power = parsePowerTiers(parse('i_power'));
    const topologies = parse('i_topology');
    if (vendors.length > 0) setQuickFilterVendors(vendors);
    if (frameworks.length > 0) setQuickFilterFrameworks(frameworks);
    if (deployment.length > 0) setQuickFilterDeployment(deployment);
    if (spec.length > 0) setQuickFilterSpec(spec);
    if (power.length > 0) setQuickFilterPower(power);
    if (topologies.length > 0) setQuickFilterTopologies(topologies);
  }, [getUrlParam, setQuickFilterFrameworks]);
  const quickFilters = useMemo<QuickFilters>(
    () => ({
      vendors: quickFilterVendors,
      frameworks: quickFilterFrameworks,
      deployment: quickFilterDeployment,
      spec: quickFilterSpec,
      power: quickFilterPower,
      topologies: quickFilterTopologies,
    }),
    [
      quickFilterVendors,
      quickFilterFrameworks,
      quickFilterDeployment,
      quickFilterSpec,
      quickFilterPower,
      quickFilterTopologies,
    ],
  );
  const dataQuickFilters = useMemo(
    () =>
      activeTab === 'historical'
        ? EMPTY_QUICK_FILTERS
        : effectiveScenario === Scenario.AgenticTraces
          ? { ...quickFilters, spec: [] }
          : quickFilters,
    [activeTab, effectiveScenario, quickFilters],
  );
  const { highContrast, setHighContrast, isLegendExpanded, setIsLegendExpanded } = useChartUIState({
    urlPrefix: 'i_',
  });

  const [hideNonOptimal, setHideNonOptimal] = useState(() => getUrlParam('i_optimal') !== '0');
  const [bestPerSkuChoice, setBestPerSku] = useState<boolean | null>(() => {
    if (activeTab !== 'inference') return false;
    const raw = getUrlParam('i_best');
    if (raw === '0' || raw === '1') return raw === '1';
    // An explicit hardware request would otherwise be replaced by the best-per-SKU set.
    return getUrlParam('i_active') || initialActiveHwTypes?.length ? false : null;
  });
  // Chips picked by name all show, so the automatic choices below leave them alone. A model page
  // picks every chip itself, which names none.
  const chipsPicked = selectedGPUs.length > 0 && (!autoSelectAllGpus || hasUrlParam('i_gpus'));
  const bestPerSkuDefault =
    !chipsPicked && !isBestPerSkuDefaultOff(selectedModel, effectiveScenario);
  const bestPerSku = bestPerSkuChoice ?? bestPerSkuDefault;
  const labelScenarioKind = scenarioKind(effectiveScenario);
  const initialLabelState = useMemo(
    () =>
      resolveLabelState('fixed-seq', {
        i_label: getUrlParam('i_label'),
        i_nolabel: getUrlParam('i_nolabel'),
        i_advlabel: getUrlParam('i_advlabel'),
        i_linelabel: getUrlParam('i_linelabel'),
      }),
    [getUrlParam],
  );
  const [showPointLabels, setShowPointLabels] = useState(initialLabelState.showPointLabels);
  const [logScale, setLogScale] = useState(() => getUrlParam('i_log') === '1');
  // A null selection means off; an empty selection is armed for the first click.
  // A saved chart, such as a news item's, carries its own neon selection.
  const savedChart = useContext(SavedUrlStateContext) !== null;
  const neonAvailable = savedChart || isNeonAvailable(pathname);
  const [neonSelection, setNeonSelection] = useState<string[] | null>(() =>
    neonAvailable && getUrlParam('i_neon') === '1'
      ? splitUrlList(getUrlParam('i_neon_keys'))
      : null,
  );
  const neonEnabled = neonAvailable && neonSelection !== null;
  const neonKeys = neonEnabled ? neonSelection : NO_NEON_KEYS;
  const setNeonEnabled = useCallback((enabled: boolean) => {
    setNeonSelection((keys) => (enabled ? (keys ?? []) : null));
  }, []);
  const toggleNeonKey = useCallback((key: string) => {
    if (!isNeonKey(key)) return;
    setNeonSelection((keys) => {
      if (!keys) return null;
      return keys.includes(key) ? keys.filter((item) => item !== key) : [...keys, key];
    });
  }, []);
  const [useAdvancedLabels, setUseAdvancedLabels] = useState(initialLabelState.useAdvancedLabels);
  const [showConcurrencyLabels, setShowConcurrencyLabels] = useState(
    () => getUrlParam('i_conclabel') === '1',
  );
  const [showGradientLabels, setShowGradientLabels] = useState(
    () => getUrlParam('i_gradlabel') === '1',
  );
  const [showLineLabels, setShowLineLabels] = useState(initialLabelState.showLineLabels);
  const [showOffloadingLabel, setShowOffloadingLabel] = useState(
    () => getUrlParam('i_offloadlabel') === '1',
  );
  const [showFrameworkLabel, setShowFrameworkLabel] = useState(
    () => getUrlParam('i_frameworklabel') !== '0',
  );
  const {
    visible: showParetoFrontier,
    playful: paretoFrontierPlayful,
    setVisible: setShowParetoFrontier,
  } = useParetoHighlightToggle(getUrlParam('i_frontier'));
  // `tcoBasis` takes the link's basis only after the first render.
  const [enteredCosts, setUserCosts] = useState(() =>
    customCostsFromUrl(getUrlParam('i_costs'), tcoBasisFromParam(getUrlParam('g_tco'))),
  );
  const customCostMetric =
    selectedYAxisMetric === 'y_costUser' || selectedYAxisMetric === 'y_tokensPerDollarUser';
  const userCosts = useMemo(
    () => enteredCosts ?? (customCostMetric ? publishedCostsForTier('custom', tcoBasis) : null),
    [enteredCosts, customCostMetric, tcoBasis],
  );
  const [userPowers, setUserPowers] = useState<Record<string, number | undefined> | null>(null);

  const [pendingHwFilter, setPendingHwFilter] = useState<string[] | null>(null);
  const [activePresetId, setActivePresetId] = useState<string | null>(null);
  const presetHwFilterRef = useRef<string[] | null>(null);

  const [pendingActiveHwTypes, setPendingActiveHwTypes] = useState<Set<string> | null>(() => {
    const v = getUrlParam('i_active');
    if (v) {
      const set = new Set(v.split(',').filter(Boolean));
      return set.size > 0 ? set : null;
    }
    if (initialActiveHwTypes && initialActiveHwTypes.length > 0) {
      return new Set(initialActiveHwTypes);
    }
    return null;
  });
  // 'page': the page or URL picked the hardware; true: the reader did.
  const [hardwareDefaultsOverridden, setHardwareDefaultsOverriddenState] = useState<
    boolean | 'page'
  >(() =>
    getUrlParam('i_active') || initialActiveHwTypes?.length || autoSelectAllGpus ? 'page' : false,
  );
  // Every reader hardware action marks the defaults overridden, so each one counts as a reader pick.
  const [readerHwPicks, setReaderHwPicks] = useState(0);
  const setHardwareDefaultsOverridden = useCallback((value: boolean | 'page') => {
    if (value === true) setReaderHwPicks((picks) => picks + 1);
    setHardwareDefaultsOverriddenState(value);
  }, []);
  const [requestedHwSelection, setRequestedHwSelection] = useState<Set<string> | null>(null);
  // The keys the page asked for, kept while that request is still the reader's selection.
  const requestedHwKeysRef = useRef<ReadonlySet<string> | null>(null);
  // Model, sequence and precision picks render as transitions, and the hardware reset for the new
  // scope runs only once one lands. Until then the legend shows the old scope, so hardware actions
  // wait, since a click there would commit first and the reset would then undo it. React drops the
  // flag when the pick's transition ends, whether or not the pick changed the scope.
  const [scopePickPending, setScopePickPending] = useOptimistic(false);
  const markScopePick = useCallback(
    () => startTransition(() => setScopePickPending(true)),
    [setScopePickPending],
  );

  const latestDate = availableDates.length > 0 ? availableDates.at(-1) : undefined;

  const { filteredAvailableRuns, effectiveSelectedRunId, asOfRunId, benchmarkRunId } = useMemo(
    () => resolveChartRuns(availableRuns, selectedRunId, selectedModel, effectivePrecisions),
    [availableRuns, selectedRunId, selectedModel, effectivePrecisions],
  );
  const { rows: seedRows, scope: chartQueryScope } = resolveBenchmarkSeed({
    scope: benchmarkQueryScope,
    seedRows: initialBenchmarkRows,
    seedModel: initialBenchmarkModel,
    seedScenario: initialBenchmarkScenario,
    selectedModel,
    selectedScenario: effectiveScenario,
  });
  const warmFilterChange = useWarmFilterChange((preview, queryClient) =>
    warmInferenceSelection(queryClient, preview, {
      activeTab,
      isActive,
      scope: benchmarkQueryScope,
      seedRows: initialBenchmarkRows,
      seedModel: initialBenchmarkModel,
      seedScenario: initialBenchmarkScenario,
    }),
  );

  // Only AgentX points declare their offload pools, so the by-use basis applies there alone.
  const memoryBasis: MemoryBasis =
    effectiveScenario === Scenario.AgenticTraces ? requestedMemoryBasis : 'provisioned';
  // The price sheet previews the same official and overlay calculations as the chart.
  // Share state, presets and saved rulers continue to read the committed settings.
  const [pricingPreview, setPricingPreview] = useState<InferencePricing | null>(null);
  const chartMetric = pricingPreview?.metric ?? selectedYAxisMetric;
  const chartMemoryBasis = pricingPreview?.memoryBasis ?? memoryBasis;
  const [videoXAxisMetric, setVideoXAxisMetric] = useState<VideoPowerXXMetric>(() => {
    const value = getUrlParam('i_vx');
    return isVideoPowerXXMetric(value) ? value : VIDEO_POWERX_DEFAULT_X;
  });
  const [requestedVideoWorkload, setVideoWorkload] = useState<string | null>(
    () => getUrlParam('i_vwork') || null,
  );
  // A workload belongs to its model: leaving a video model drops its pick (and `i_vwork`).
  const [videoWorkloadModel, setVideoWorkloadModel] = useState(selectedModel);
  if (videoWorkloadModel !== selectedModel) {
    setVideoWorkloadModel(selectedModel);
    if (isVideoModelId(videoWorkloadModel) && requestedVideoWorkload !== null)
      setVideoWorkload(null);
  }
  const videoChartSelection = useMemo(
    () =>
      selectedScenarioKind === 'video'
        ? { x: videoXAxisMetric, workload: requestedVideoWorkload }
        : null,
    [selectedScenarioKind, videoXAxisMetric, requestedVideoWorkload],
  );
  const {
    graphs,
    selectionPoints,
    loading: chartDataLoading,
    refreshing: chartDataRefreshing,
    error: chartDataError,
    hardwareConfig,
    availableQuickFilters,
    videoWorkloads,
    videoWorkload,
  } = useChartData(
    selectedModel,
    effectiveScenario,
    effectivePrecisions,
    chartMetric,
    selectedXAxisMetric,
    selectedE2eXAxisMetric,
    selectedGPUs,
    selectedDates,
    selectedDateRange,
    userCosts,
    userPowers,
    tokenRevenuePricing,
    tokenRevenuePriceSource,
    effectiveRunDate,
    isActive && scenarioResolved,
    latestDate,
    selectedPercentile,
    compareGpuPair ?? null,
    benchmarkRunId,
    selectedXAxisMode,
    asOfRunId,
    dataQuickFilters,
    overviewHistoryPair,
    chartQueryScope,
    seedRows,
    tcoBasis,
    activeTab === 'inference' && !autoSelectAllGpus && !isUnofficialRunRequested && !runPinned,
    powerCompare,
    fixedSequenceStatistic,
    tokenBasisForMetric(chartMetric, tokenBasis),
    isActive && !scenarioResolved && !effectiveRunDate && !seedRows,
    chipBasis,
    selectedDrafter,
    chartMemoryBasis,
    utilization,
    videoChartSelection,
  );
  const video = useMemo(
    () =>
      videoChartSelection
        ? { x: videoChartSelection.x, workload: videoWorkload, workloads: videoWorkloads }
        : null,
    [videoChartSelection, videoWorkload, videoWorkloads],
  );

  const dbModelKeys = useMemo<string[]>(
    () => DISPLAY_MODEL_TO_DB[selectedModel] ?? [selectedModel],
    [selectedModel],
  );

  const dateRangeAvailableDates = useMemo(() => {
    if (selectedGPUs.length === 0) return availableDates;
    if (!availability) return availableDates;
    const lines = drafterLines(linesForModels(availability, dbModelKeys), selectedDrafter).filter(
      (line) =>
        line.sequence === effectiveScenario &&
        effectivePrecisions.includes(line.precision) &&
        line.hwKey !== null &&
        selectedGPUs.includes(line.hwKey),
    );
    const dates = datesOfLines(availability, lines);
    return dates.length > 0 ? dates : availableDates;
  }, [
    availability,
    dbModelKeys,
    selectedDrafter,
    effectiveScenario,
    effectivePrecisions,
    selectedGPUs,
    availableDates,
  ]);

  const availableGPUs = useMemo(() => {
    if (!availability) return [];
    const hwKeys = new Set<string>();
    for (const line of drafterLines(linesForModels(availability, dbModelKeys), selectedDrafter)) {
      if (line.sequence !== effectiveScenario) continue;
      if (!effectivePrecisions.includes(line.precision)) continue;
      if (line.hwKey === null) continue;
      if (frameworkLock) {
        const family = frameworkFamily(line.framework);
        if (!family || !frameworkLock.includes(family)) continue;
      }
      if (isKnownGpu(line.hwKey)) hwKeys.add(line.hwKey);
    }
    return [...hwKeys]
      .toSorted((a, b) => getModelSortIndex(a) - getModelSortIndex(b) || a.localeCompare(b))
      .map((hw) => {
        const config = getHardwareConfig(hw, selectedModel);
        return { value: hw, label: getDisplayLabel(config), keywords: config.gpu };
      });
  }, [
    availability,
    dbModelKeys,
    selectedDrafter,
    effectiveScenario,
    effectivePrecisions,
    selectedModel,
    frameworkLock,
  ]);

  const autoSelectedGpusRef = useRef(false);
  useEffect(() => {
    if (!autoSelectAllGpus || autoSelectedGpusRef.current) return;
    if (!gpuUrlHydrated || !availabilitySettled || !scenarioResolved) return;
    if (getUrlParam('i_gpus') || selectedGpuState.length > 0) {
      autoSelectedGpusRef.current = true;
      return;
    }
    if (availableGPUs.length === 0) return;
    autoSelectedGpusRef.current = true;
    const all = new Set(availableGPUs.map((gpu) => gpu.value));
    const selection = exclusion
      ? [
          ...resolveExclusionGroups(
            all,
            new Set(),
            exclusion,
            exclusionPolicy,
            defaultExclusionGroup,
          ).result,
        ]
      : [...all];
    setSelectedGpuState(selection);
  }, [
    autoSelectAllGpus,
    gpuUrlHydrated,
    availabilitySettled,
    scenarioResolved,
    exclusion,
    exclusionPolicy,
    defaultExclusionGroup,
    availableGPUs,
    selectedGpuState,
    getUrlParam,
  ]);

  useEffect(() => {
    if (!scenarioResolved) return;
    const labelState = resolveLabelState(labelScenarioKind, {
      i_label: getUrlParam('i_label'),
      i_nolabel: getUrlParam('i_nolabel'),
      i_advlabel: getUrlParam('i_advlabel'),
      i_linelabel: getUrlParam('i_linelabel'),
    });
    setShowPointLabels(labelState.showPointLabels);
    setUseAdvancedLabels(labelState.useAdvancedLabels);
    setShowLineLabels(labelState.showLineLabels);
  }, [labelScenarioKind, scenarioResolved, getUrlParam]);

  const presetGuardRef = useRef(false);
  const clearPresetOnChange = useCallback(() => {
    if (presetGuardRef.current) return;
    setActivePresetId((prev) => (prev === null ? prev : null));
    presetHwFilterRef.current = null;
  }, []);
  const clearScopedSelectionOnChange = useCallback(() => {
    clearPresetOnChange();
    clearOverviewHistoryPair();
  }, [clearOverviewHistoryPair, clearPresetOnChange]);
  const setSelectedModelAndClear = useCallback(
    (v: typeof selectedModel) => {
      markScopePick();
      if (v !== selectedModel) {
        if (activeTab === 'inference' && defaultInferenceXAxisMode(v) === 'e2e') {
          setRequestedXAxisMode(null);
        }
        setBestPerSku(activeTab === 'inference' ? null : false);
        setPendingActiveHwTypes(null);
        requestedHwKeysRef.current = null;
        setHardwareDefaultsOverridden(
          initialActiveHwTypes?.length || autoSelectAllGpus ? 'page' : false,
        );
      }
      setSelectedModel(v);
      clearScopedSelectionOnChange();
    },
    [
      selectedModel,
      activeTab,
      markScopePick,
      setSelectedModel,
      clearScopedSelectionOnChange,
      initialActiveHwTypes,
      autoSelectAllGpus,
    ],
  );
  const setSelectedScenarioAndClear = useCallback(
    (v: typeof effectiveScenario) => {
      markScopePick();
      setSelectedScenario(v);
      clearScopedSelectionOnChange();
    },
    [markScopePick, setSelectedScenario, clearScopedSelectionOnChange],
  );
  const setSelectedPrecisionsAndClear = useCallback(
    (v: typeof effectivePrecisions) => {
      markScopePick();
      if (activeTab === 'inference' && defaultInferenceXAxisMode(selectedModel) === 'e2e') {
        setRequestedXAxisMode(null);
      }
      setSelectedPrecisions(v);
      clearScopedSelectionOnChange();
    },
    [activeTab, selectedModel, markScopePick, setSelectedPrecisions, clearScopedSelectionOnChange],
  );
  const setSelectedYAxisMetricAndClear = useCallback(
    (v: string) => {
      setStoredYAxisMetric(v);
      clearPresetOnChange();
    },
    [setStoredYAxisMetric, clearPresetOnChange],
  );
  const setSelectedGPUsAndClear = useCallback(
    (next: string[]): boolean => {
      gpuSelectionChosenRef.current = true;
      if (
        requestEngineComparison(next, () => {
          setSelectedGpuState(next);
          clearScopedSelectionOnChange();
        })
      )
        return false;
      setEngineConflict(null);
      if (!exclusion) {
        setSelectedGpuState(next);
        clearScopedSelectionOnChange();
        return true;
      }

      const previous = new Set(selectedGPUs);
      const proposed = new Set(next);
      const added = [...proposed].filter((gpu) => !previous.has(gpu));
      if (added.length === 1) {
        const available = new Set([...availableGPUs.map((gpu) => gpu.value), ...proposed]);
        const decision = resolveExclusionToggle(
          previous,
          added[0],
          available,
          exclusion,
          exclusionPolicy,
        );
        if (decision.kind === 'swap') {
          setEngineConflict({
            kind: 'swapped',
            sku: getHardwareConfig(added[0], selectedModel).label,
            shown: decision.shown,
            hidden: decision.hidden,
            swap: { source: 'picker', before: previous, after: decision.result },
          });
        }
        if (decision.kind !== 'fallthrough') {
          setSelectedGpuState([...decision.result]);
          clearScopedSelectionOnChange();
          return false;
        }
        setSelectedGpuState(next);
        clearScopedSelectionOnChange();
        return true;
      }

      const { result, droppedGroups } = resolveExclusionGroups(
        proposed,
        previous,
        exclusion,
        exclusionPolicy,
      );
      setSelectedGpuState([...result]);
      if (droppedGroups.length > 0) {
        setEngineConflict({
          kind: 'resolved',
          ...exclusionResolutionFamilies(proposed, result, exclusion),
        });
      }
      clearScopedSelectionOnChange();
      return result.size === proposed.size;
    },
    [
      selectedGPUs,
      availableGPUs,
      selectedModel,
      exclusion,
      exclusionPolicy,
      clearScopedSelectionOnChange,
      requestEngineComparison,
    ],
  );
  const setSelectedDatesAndClear = useCallback(
    (v: SetStateAction<string[]>) => {
      setSelectedDates(v);
      clearScopedSelectionOnChange();
    },
    [setSelectedDates, clearScopedSelectionOnChange],
  );
  const setSelectedDateRangeAndClear = useCallback(
    (v: { startDate: string; endDate: string }) => {
      setSelectedDateRange(v);
      clearScopedSelectionOnChange();
    },
    [setSelectedDateRange, clearScopedSelectionOnChange],
  );

  const openRouterPricingLoading =
    usesTokenSalePricing(selectedYAxisMetric) &&
    tokenRevenuePriceSource === 'openrouter' &&
    openRouterPricingQuery.isLoading;
  const { loading, refreshing, error } = chartLoadState(selectedScenarioKind, {
    availabilityError,
    workflowError,
    chartDataError,
    loading: chartDataLoading || openRouterPricingLoading,
    refreshing: chartDataRefreshing,
  });

  const perfRulerStore = usePerfRulerStoreValue(
    PERSISTED_PERF_RULER_CHART_ID,
    getUrlParam('i_rulers'),
    persistedPerfRulerAxisKey(graphs, selectedXAxisMode, selectedYAxisMetric),
    getUrlParam('i_hrulers'),
  );
  const iRulersStr = useMemo(
    () => serializePerfRulers(perfRulerStore.state),
    [perfRulerStore.state],
  );

  const {
    activeSet: activeHwTypes,
    setActiveSet: setActiveHwTypes,
    remove: removeHwRaw,
  } = useChartToggleSet();
  const {
    activeSet: activeDates,
    setActiveSet: setActiveDates,
    toggle: toggleDateRaw,
    selectAll: selectAllDatesRaw,
    remove: removeDateRaw,
  } = useChartToggleSet();

  const hwFilteredPoints = useMemo(
    () =>
      graphs.flatMap((graph) =>
        graph.data.filter((point) => effectivePrecisions.includes(point.precision)),
      ),
    [graphs, effectivePrecisions],
  );
  const hwSelectablePoints = useMemo(
    () => selectionPoints.filter((point) => effectivePrecisions.includes(point.precision)),
    [selectionPoints, effectivePrecisions],
  );
  // Whether an official or unofficial-run row of the PowerX selection has pool telemetry,
  // whatever metric the chart draws.
  const rowsSplitByRole = useMemo(
    () =>
      !powerXSurface ||
      hasPowerRoleRows(
        hwSelectablePoints,
        getOverlayData(selectedModel, effectiveScenario, 'interactivity')?.data ?? [],
        effectivePrecisions,
        quickFilters,
      ),
    [
      powerXSurface,
      hwSelectablePoints,
      getOverlayData,
      selectedModel,
      effectiveScenario,
      effectivePrecisions,
      quickFilters,
    ],
  );
  const selectionHasIdleWindow = useMemo(
    () =>
      powerXSurface &&
      (hwSelectablePoints.some(
        (point) =>
          activeHwTypes.has(point.hwKey as string) && hasIdleWindow(point, selectedYAxisMetric),
      ) ||
        (getOverlayData(selectedModel, effectiveScenario, 'interactivity')?.data ?? []).some(
          (point) =>
            effectivePrecisions.includes(point.precision) &&
            matchesQuickFilters(point, quickFilters) &&
            rowInDrafterVariant(selectedDrafter, point.spec_decoding, point.framework) &&
            activeOverlayHwTypes.has(String(point.hwKey)) &&
            hasIdleWindow(point, selectedYAxisMetric),
        )),
    [
      powerXSurface,
      hwSelectablePoints,
      activeHwTypes,
      selectedYAxisMetric,
      getOverlayData,
      selectedModel,
      effectiveScenario,
      effectivePrecisions,
      quickFilters,
      selectedDrafter,
      activeOverlayHwTypes,
    ],
  );
  // The rows come from a hook the drawn role feeds, so this is adjusted during render.
  if (!chartDataLoading && rowsSplitByRole !== powerRoleSplit) setPowerRoleSplit(rowsSplitByRole);
  const extractHwKey = useCallback((point: InferenceData) => point.hwKey as string, []);

  const comparisonExclusion = useMemo(() => overlayAwareExclusion(exclusion), [exclusion]);
  const activeHwTypesRef = useRef(activeHwTypes);
  activeHwTypesRef.current = activeHwTypes;
  const preferredHwTypesRef = useRef(activeHwTypes);
  if (activeHwTypes.size > 1) preferredHwTypesRef.current = activeHwTypes;
  const exclusionRef = useRef(comparisonExclusion);
  exclusionRef.current = comparisonExclusion;
  const exclusionPolicyRef = useRef(exclusionPolicy);
  exclusionPolicyRef.current = exclusionPolicy;
  const defaultExclusionGroupRef = useRef(defaultExclusionGroup);
  defaultExclusionGroupRef.current = defaultExclusionGroup;
  const resolveHwSelection = useCallback((proposed: Set<string>, prev?: Set<string>) => {
    const currentExclusion = exclusionRef.current;
    if (!currentExclusion) {
      return { result: proposed, keptGroup: null, droppedGroups: [] };
    }
    return resolveExclusionGroups(
      proposed,
      prev ?? activeHwTypesRef.current,
      currentExclusion,
      exclusionPolicyRef.current,
      defaultExclusionGroupRef.current,
    );
  }, []);
  const toggleComparisonSelection = useCallback(
    (prev: Set<string>, item: string, allItems: Set<string>): Set<string> => {
      const currentExclusion = exclusionRef.current;
      const toggleUniverse = currentExclusion
        ? effectiveLegendItems(allItems, prev, currentExclusion, preferredHwTypesRef.current)
        : allItems;
      if (currentExclusion) {
        const decision = resolveExclusionToggle(
          prev,
          item,
          toggleUniverse,
          currentExclusion,
          exclusionPolicyRef.current,
          defaultExclusionGroupRef.current,
        );
        if (decision.kind === 'swap') {
          setEngineConflict({
            kind: 'swapped',
            sku: getHardwareConfig(item, selectedModelRef.current).label,
            shown: decision.shown,
            hidden: decision.hidden,
            swap: { source: 'legend', before: prev, after: decision.result },
          });
        }
        if (decision.kind !== 'fallthrough') {
          if (decision.result.size > 1) preferredHwTypesRef.current = decision.result;
          return decision.result;
        }
      }
      const result = computeToggle(prev, item, toggleUniverse);
      if (result.size > 1) preferredHwTypesRef.current = result;
      return result;
    },
    [],
  );

  const pendingHwFilterRef = useRef(pendingHwFilter);
  pendingHwFilterRef.current = pendingHwFilter;
  const selectedModelRef = useRef(selectedModel);
  selectedModelRef.current = selectedModel;
  const setActiveHwTypesDispatch = setActiveHwTypes as (
    u: Set<string> | ((prev: Set<string>) => Set<string>),
  ) => void;
  const setActiveHwTypesWithFilter = useCallback(
    (update: Set<string> | ((prev: Set<string>) => Set<string>)) => {
      const filter = pendingHwFilterRef.current;
      if (!filter) {
        setActiveHwTypesDispatch((prev) => {
          const proposed = typeof update === 'function' ? update(prev) : update;
          return resolveHwSelection(proposed, prev).result;
        });
        return;
      }
      const base: Set<string> = typeof update === 'function' ? update(new Set()) : update;
      const filtered = new Set(
        [...base].filter((k) => matchesPresetHwFilter(k, filter, selectedModelRef.current)),
      );
      if (filtered.size > 0) {
        setActiveHwTypes(resolveHwSelection(filtered).result);
        setPendingHwFilter(null);
      } else {
        setActiveHwTypes(resolveHwSelection(base).result);
      }
    },
    [resolveHwSelection, setActiveHwTypes, setActiveHwTypesDispatch],
  );

  const chosenHwTypes = useMemo(
    () =>
      chipsPicked ? selectedGPUs.flatMap((gpu) => [gpu, ...(GPU_KEY_ALIASES[gpu] ?? [])]) : [],
    [chipsPicked, selectedGPUs],
  );
  const selectableHwTypes = useChartDataFilter(
    hwSelectablePoints,
    activeHwTypes,
    setActiveHwTypesWithFilter,
    extractHwKey,
    { chosen: chosenHwTypes },
  );
  const hwTypesWithData = useMemo(
    () => new Set(hwFilteredPoints.map(extractHwKey)),
    [hwFilteredPoints, extractHwKey],
  );
  const engineSwap = engineConflict?.kind === 'swapped' ? engineConflict.swap : undefined;
  // Switching back restores the whole selection, so any other change ends the offer.
  useEffect(() => {
    if (!engineSwap) return;
    const selection = engineSwap.source === 'legend' ? activeHwTypes : new Set(selectedGPUs);
    if (!setsEqual(selection, engineSwap.after)) setEngineConflict(null);
  }, [engineSwap, activeHwTypes, selectedGPUs]);

  const bestHwTypes = useMemo(() => {
    const wantedType = selectedXAxisMode === 'interactivity' ? 'interactivity' : 'e2e';
    const graph = graphs.find((candidate) => candidate.chartDefinition.chartType === wantedType);
    if (!graph) return hwTypesWithData;
    const tableCandidates = graph.tableData?.filter((point) =>
      effectivePrecisions.includes(point.precision),
    );
    const unrankedHwTypes = tableCandidates
      ? new Set(tableCandidates.map(extractHwKey))
      : hwTypesWithData;
    const direction =
      graph.chartDefinition[`${chartMetric}_roofline` as keyof typeof graph.chartDefinition];
    if (
      direction !== 'upper_right' &&
      direction !== 'upper_left' &&
      direction !== 'lower_left' &&
      direction !== 'lower_right'
    ) {
      return unrankedHwTypes;
    }
    const best = bestSeriesPerSku(skuColumns(graph.data), direction, effectivePrecisions);
    if (best.size === 0) return unrankedHwTypes;
    return tableCandidates ? withUnrankedSkus(best, graph.data, tableCandidates) : best;
  }, [graphs, hwTypesWithData, selectedXAxisMode, chartMetric, effectivePrecisions, extractHwKey]);

  const openingHwTypes = useMemo(
    () => new Set(selectedModel === initialBenchmarkModel ? quotedHwTypes : undefined),
    [selectedModel, initialBenchmarkModel, quotedHwTypes],
  );

  // Every line; where engines clash, each chip gets back the one the page opens with.
  const resetHwTypes = useMemo(() => {
    if (!exclusion) return selectableHwTypes;
    const opensWithBest = activeTab === 'inference' && bestPerSkuDefault;
    return resolveExclusionGroups(
      selectableHwTypes,
      opensWithBest ? bestHwTypes : openingHwTypes,
      exclusion,
      exclusionPolicy,
      defaultExclusionGroup,
    ).result;
  }, [
    selectableHwTypes,
    activeTab,
    bestPerSkuDefault,
    bestHwTypes,
    openingHwTypes,
    exclusion,
    exclusionPolicy,
    defaultExclusionGroup,
  ]);

  const setBestPerSkuAndApply = useCallback(
    (enabled: boolean, options?: { applySelection?: boolean }) => {
      if (scopePickPending) return;
      if (
        !enabled &&
        options?.applySelection !== false &&
        requestEngineComparison(selectableHwTypes, () => {
          setHardwareDefaultsOverridden(true);
          setBestPerSku(false);
          setActiveHwTypes(selectableHwTypes);
          setActivePresetId(null);
          presetHwFilterRef.current = null;
        })
      )
        return;
      setHardwareDefaultsOverridden(true);
      setBestPerSku(enabled);
      if (options?.applySelection === false) return;
      const target = enabled ? bestHwTypes : selectableHwTypes;
      setActiveHwTypes(resolveHwSelection(target).result);
      setActivePresetId(null);
      presetHwFilterRef.current = null;
    },
    [
      scopePickPending,
      bestHwTypes,
      selectableHwTypes,
      resolveHwSelection,
      setActiveHwTypes,
      requestEngineComparison,
    ],
  );

  useEffect(() => {
    if (!pendingHwFilter || selectableHwTypes.size === 0) return;
    const filtered = new Set(
      [...selectableHwTypes].filter((k) =>
        matchesPresetHwFilter(k, pendingHwFilter, selectedModel),
      ),
    );
    if (filtered.size > 0) {
      setActiveHwTypes(resolveHwSelection(filtered).result);
      setPendingHwFilter(null);
    }
  }, [pendingHwFilter, selectableHwTypes, selectedModel, resolveHwSelection, setActiveHwTypes]);

  const applyHwTypes = useCallback(
    (next: Set<string>) => {
      setHardwareDefaultsOverridden(true);
      setActiveHwTypes(next);
      setBestPerSku(false);
      setActivePresetId(null);
      presetHwFilterRef.current = null;
    },
    [setActiveHwTypes],
  );
  const toggleHwType = useCallback(
    (hw: string) => {
      if (scopePickPending) return;
      const proposed = computeToggle(activeHwTypes, hw, selectableHwTypes);
      if (!activeHwTypes.has(hw) && requestEngineComparison(proposed, () => applyHwTypes(proposed)))
        return;
      setEngineConflict(null);
      applyHwTypes(toggleComparisonSelection(activeHwTypes, hw, selectableHwTypes));
    },
    [
      scopePickPending,
      activeHwTypes,
      selectableHwTypes,
      applyHwTypes,
      toggleComparisonSelection,
      requestEngineComparison,
    ],
  );
  const undoEngineSwap = ({ source, before }: EngineSwap) => {
    if (source === 'legend') {
      applyHwTypes(before);
      return;
    }
    setSelectedGpuState([...before]);
    clearScopedSelectionOnChange();
  };

  const removeHwType = useCallback(
    (hw: string) => {
      if (scopePickPending) return;
      setEngineConflict(null);
      setHardwareDefaultsOverridden(true);
      removeHwRaw(hw);
      setBestPerSku(false);
      setActivePresetId(null);
      presetHwFilterRef.current = null;
    },
    [scopePickPending, removeHwRaw],
  );

  const allDateIds = useMemo(() => {
    const dates = resolveComparisonEntries(selectedDates, selectedDateRange);
    return buildActiveComparisonIds(
      selectedGPUs,
      dates,
      overviewHistoryPair === undefined ? undefined : effectiveRunDate,
    );
  }, [selectedDateRange, selectedDates, selectedGPUs, overviewHistoryPair, effectiveRunDate]);

  const toggleActiveDate = useCallback(
    (id: string) => toggleDateRaw(id, allDateIds),
    [toggleDateRaw, allDateIds],
  );
  const removeActiveDate = useCallback((id: string) => removeDateRaw(id), [removeDateRaw]);
  const [resetRequested, setResetRequested] = useState(false);
  const selectAllHwTypes = useCallback(() => {
    if (scopePickPending) return;
    const reset = () => setResetRequested(true);
    if (!requestEngineComparison(selectableHwTypes, reset)) reset();
  }, [scopePickPending, selectableHwTypes, requestEngineComparison]);
  const selectAllActiveDates = useCallback(
    () => selectAllDatesRaw(allDateIds),
    [selectAllDatesRaw, allDateIds],
  );

  const precisionsKey = effectivePrecisions.join(',');
  const hwResetKey = `${selectedModel}|${effectiveScenario}|${precisionsKey}|${
    engineGuardLifted ? 'preview' : 'official'
  }`;
  const lastHwResetKeyRef = useRef('');
  const lastHwResetModelRef = useRef(selectedModel);
  // A selection made while comparison rows were still landing, redone once they all have.
  const provisionalHwSelectionRef = useRef<Set<string> | null>(null);
  // The engine notice the last hardware reset posted, so its re-apply does not reopen it.
  const postedHwConflictRef = useRef('');
  // PowerX compares every compatible accelerator, including older Qwen hardware.
  const automaticHardware = useCallback(
    (hardware: Set<string>) =>
      powerXSurface || chipsPicked ? hardware : defaultInferenceHardware(selectedModel, hardware),
    [selectedModel, powerXSurface, chipsPicked],
  );

  // Other effects may rebuild the same selection as a new Set; the request holds while keys match.
  const requestStillActive =
    requestedHwSelection !== null &&
    requestedHwSelection.size === activeHwTypes.size &&
    [...requestedHwSelection].every((key) => activeHwTypes.has(key));
  const requestedHwActiveRef = useRef(false);
  requestedHwActiveRef.current = requestStillActive;

  useEffect(() => {
    if (!pendingActiveHwTypes) return;
    if (pendingHwFilterRef.current) return;
    if (selectableHwTypes.size === 0) return;
    let restored = matchRequestedHw(pendingActiveHwTypes, selectableHwTypes);
    const matchedRequest = restored.size > 0;
    // Seeded rows can list a subset of the hardware; wait for the full rows before giving up.
    if (!matchedRequest && chartDataLoading) return;
    requestedHwKeysRef.current = matchedRequest ? pendingActiveHwTypes : null;
    if (!matchedRequest) restored = selectableHwTypes;
    if (exclusion) {
      const proposed = restored;
      const resolved = resolveHwSelection(restored, openingHwTypes);
      restored = resolved.result;
      const conflict =
        matchedRequest && isExplicit('i_active')
          ? requestedHwConflict(pendingActiveHwTypes, proposed, resolved.result, exclusion)
          : null;
      if (conflict) setEngineConflict({ kind: 'resolved', ...conflict });
    }
    setActiveHwTypes(restored);
    provisionalHwSelectionRef.current = chartDataLoading ? restored : null;
    setRequestedHwSelection(matchedRequest ? restored : null);
    lastHwResetKeyRef.current = hwResetKey;
    lastHwResetModelRef.current = selectedModel;
    setPendingActiveHwTypes(null);
  }, [
    pendingActiveHwTypes,
    isExplicit,
    selectableHwTypes,
    chartDataLoading,
    exclusion,
    selectedModel,
    effectiveScenario,
    precisionsKey,
    hwResetKey,
    resolveHwSelection,
    openingHwTypes,
    setActiveHwTypes,
  ]);

  useEffect(() => {
    if (pendingHwFilterRef.current) return;
    if (pendingActiveHwTypes) return;
    if (selectableHwTypes.size === 0) return;
    const scopeChanged = lastHwResetKeyRef.current !== hwResetKey;
    const modelChanged = lastHwResetModelRef.current !== selectedModel;
    const presetFilter = presetHwFilterRef.current;
    // Official legend picks replace the Set, which cancels the re-apply. Overlay-mode legend picks
    // keep their own selection, so they are not seen here.
    const settling =
      !chartDataLoading && provisionalHwSelectionRef.current === activeHwTypesRef.current;
    if (!chartDataLoading) provisionalHwSelectionRef.current = null;
    if (!scopeChanged && !bestPerSku && !presetFilter && !settling) return;
    const postedConflict = postedHwConflictRef.current;
    postedHwConflictRef.current = '';
    const select = (selection: Set<string>) => {
      setActiveHwTypes(selection);
      if (chartDataLoading) provisionalHwSelectionRef.current = selection;
    };
    lastHwResetKeyRef.current = hwResetKey;
    lastHwResetModelRef.current = selectedModel;
    const previousSelection = modelChanged ? openingHwTypes : undefined;
    if (modelChanged) preferredHwTypesRef.current = new Set();
    // Loading an overlay changes the scope; keep the page's request instead of the defaults.
    const request = requestedHwKeysRef.current;
    if (request && requestedHwActiveRef.current && !bestPerSku) {
      const matched = matchRequestedHw(request, selectableHwTypes);
      if (matched.size > 0) {
        const selection = exclusion
          ? resolveHwSelection(matched, previousSelection).result
          : matched;
        select(selection);
        setRequestedHwSelection(selection);
        return;
      }
    }
    if (presetFilter) {
      const filtered = new Set(
        [...selectableHwTypes].filter((k) => matchesPresetHwFilter(k, presetFilter, selectedModel)),
      );
      if (filtered.size > 0) {
        select(resolveHwSelection(filtered, previousSelection).result);
        return;
      }
    }
    const candidates = bestPerSku ? bestHwTypes : selectableHwTypes;
    const automaticSelection =
      activeTab === 'inference' && !hardwareDefaultsOverridden
        ? automaticHardware(candidates)
        : candidates;
    if (exclusion) {
      const { result, droppedGroups } = resolveHwSelection(automaticSelection, previousSelection);
      select(result);
      if (droppedGroups.length > 0 && hardwareDefaultsOverridden === true) {
        const conflict = exclusionResolutionFamilies(automaticSelection, result, exclusion);
        const conflictKey = JSON.stringify(conflict);
        if (!settling || conflictKey !== postedConflict) {
          setEngineConflict({ kind: 'resolved', ...conflict });
        }
        postedHwConflictRef.current = conflictKey;
      }
      return;
    }
    select(automaticSelection);
  }, [
    selectedModel,
    effectiveScenario,
    precisionsKey,
    hwResetKey,
    selectableHwTypes,
    chartDataLoading,
    bestHwTypes,
    bestPerSku,
    exclusion,
    pendingActiveHwTypes,
    resolveHwSelection,
    openingHwTypes,
    activeTab,
    hardwareDefaultsOverridden,
    automaticHardware,
  ]);

  // "Reset filter" clears the quick filters in the same click, so it picks lines once those are
  // gone, after the effect above has made its automatic selection.
  useEffect(() => {
    if (!resetRequested) return;
    setResetRequested(false);
    applyHwTypes(resetHwTypes);
    if (exclusion && resetHwTypes.size < selectableHwTypes.size) {
      setEngineConflict({
        kind: 'resolved',
        ...exclusionResolutionFamilies(selectableHwTypes, resetHwTypes, exclusion),
      });
    }
  }, [resetRequested, applyHwTypes, resetHwTypes, selectableHwTypes, exclusion]);

  useEffect(() => {
    if (!availabilitySettled || !scenarioResolved || selectedGPUs.length === 0) return;
    const validKeys = new Set(availableGPUs.map((gpu) => gpu.value));
    const valid = selectedGPUs.filter((gpu) => validKeys.has(gpu));
    if (valid.length !== selectedGPUs.length) setSelectedGpuState(valid);
  }, [availabilitySettled, scenarioResolved, availableGPUs, selectedGPUs]);

  useEffect(() => {
    if (!gpuUrlHydrated) return;
    if (selectedGPUs.length === 0) {
      setSelectedDateRange({ startDate: '', endDate: '' });
      setSelectedDates([]);
    }
  }, [gpuUrlHydrated, selectedGPUs]);

  useEffect(() => {
    if (!selectedDateRange.startDate || !selectedDateRange.endDate) return;
    if (selectedGPUs.length === 0) return;
    if (dateRangeAvailableDates.length === 0) return;
    const dateSet = new Set(dateRangeAvailableDates);
    if (!dateSet.has(selectedDateRange.startDate) || !dateSet.has(selectedDateRange.endDate)) {
      setSelectedDateRange({ startDate: '', endDate: '' });
      setSelectedDates([]);
    }
  }, [dateRangeAvailableDates]);

  useEffect(() => {
    setActiveDates(allDateIds);
  }, [allDateIds, setActiveDates]);

  useEffect(() => {
    if (!customCostMetric) setUserCosts((prev) => (prev === null ? prev : null));
    if (selectedYAxisMetric !== 'y_powerUser')
      setUserPowers((prev) => (prev === null ? prev : null));
  }, [selectedModel, effectiveScenario, effectivePrecisions, selectedYAxisMetric]);

  // Effects rebuild the same selection as a new Set, so only a change of keys counts.
  const settledGpus = useMemo(() => [...activeHwTypes].toSorted().join(','), [activeHwTypes]);
  // Automatic selections (defaults, URL restores, refetches, scope resets) are not reader picks.
  const reportedReaderHwPicks = useRef(0);
  useEffect(() => {
    if (readerHwPicks === reportedReaderHwPicks.current || !settledGpus) return;
    const timer = setTimeout(() => {
      reportedReaderHwPicks.current = readerHwPicks;
      const gpus = settledGpus.split(',');
      track('inference_gpu_selection_settled', {
        gpus,
        gpu_count: gpus.length,
        model: selectedModel,
        sequence: effectiveScenario,
        preset_id: activePresetId,
        metric: selectedYAxisMetric,
      });
    }, 3000);
    return () => clearTimeout(timer);
  }, [settledGpus, readerHwPicks]);

  const e2eTrackMounted = useRef(false);
  useEffect(() => {
    if (!e2eTrackMounted.current) {
      e2eTrackMounted.current = true;
      return;
    }
    if (activeDates.size === 0) return;
    const timer = setTimeout(() => {
      const pairs = [...activeDates].toSorted();
      track('interactivity_selection_settled', {
        date_gpu_pairs: pairs,
        pair_count: pairs.length,
        gpus: [...new Set(pairs.map((p) => p.split('_').slice(1).join('_')))].toSorted(),
        model: selectedModel,
        sequence: effectiveScenario,
        metric: selectedYAxisMetric,
      });
    }, 3000);
    return () => clearTimeout(timer);
  }, [activeDates]);

  useEffect(() => {
    trackOncePerPageview('inference_chart_view', {
      metric: selectedYAxisMetric,
      source: getUrlParam('i_metric') ? 'url' : 'default',
    });
  }, []);

  const iActiveStr = useMemo(() => {
    if (activeHwTypes.size === 0) return '';
    const defaultSelection = (items: Set<string>) =>
      activeTab === 'inference' && !initialActiveHwTypes?.length && !autoSelectAllGpus
        ? automaticHardware(items)
        : items;
    const defaultBest = defaultSelection(bestHwTypes);
    const defaultAll =
      activeTab === 'historical' ? resetHwTypes : defaultSelection(selectableHwTypes);
    if (bestPerSku && activeHwTypes.size === defaultBest.size) {
      let same = true;
      for (const k of activeHwTypes) {
        if (!defaultBest.has(k)) {
          same = false;
          break;
        }
      }
      if (same) return '';
    }
    if (activeHwTypes.size === defaultAll.size) {
      let same = true;
      for (const k of activeHwTypes) {
        if (!defaultAll.has(k)) {
          same = false;
          break;
        }
      }
      if (same) return '';
    }
    return [...activeHwTypes].toSorted().join(',');
  }, [
    activeHwTypes,
    selectableHwTypes,
    resetHwTypes,
    bestHwTypes,
    bestPerSku,
    activeTab,
    automaticHardware,
    initialActiveHwTypes,
    autoSelectAllGpus,
  ]);

  // Label defaults depend on the scenario kind, so until the sequence resolves the URL's label
  // overrides pass through unchanged. Serializing against the provisional kind would drop an
  // override that matches its defaults (e.g. `i_label=0` while the kind still reads fixed-seq)
  // before the effect above applies it to the resolved agentic scenario.
  const serializedLabelState = scenarioResolved
    ? serializeLabelState(labelScenarioKind, {
        showPointLabels,
        useAdvancedLabels,
        showLineLabels,
      })
    : {
        i_label: getUrlParam('i_label') ?? '',
        i_advlabel: getUrlParam('i_advlabel') ?? '',
        i_linelabel: getUrlParam('i_linelabel') ?? '',
      };

  useUrlStateSync(
    {
      i_metric:
        storedYAxisMetric ===
        (powerXSurface ? POWERX_DEFAULT_METRIC : (initialYAxisMetric ?? DEFAULT_Y_AXIS_METRIC))
          ? ''
          : storedYAxisMetric,
      i_costs: customCostMetric && enteredCosts ? customCostsToUrl(enteredCosts, tcoBasis) : '',
      i_revenue: usesTokenSalePricing(selectedYAxisMetric) ? tokenRevenuePriceSource : 'normalized',
      i_mstat: fixedSequenceStatistic,
      i_tokens: tokenBasis,
      i_mem: requestedMemoryBasis,
      i_putil: String(utilization),
      i_gpus: selectedGPUs.join(','),
      i_dates: selectedDates.join(','),
      i_dstart: selectedDateRange.startDate,
      i_dend: selectedDateRange.endDate,
      i_optimal: hideNonOptimal ? '' : '0',
      ...(activeTab === 'inference' && {
        i_best:
          bestPerSkuChoice === null || bestPerSkuChoice === bestPerSkuDefault
            ? ''
            : bestPerSkuChoice
              ? '1'
              : '0',
      }),
      i_label: serializedLabelState.i_label,
      i_hc: highContrast ? '1' : '',
      i_log: logScale ? '1' : '',
      ...(neonAvailable && {
        i_neon: neonEnabled ? '1' : '',
        i_neon_keys: neonKeys.join(','),
      }),
      i_xmetric: selectedXAxisMetric || '',
      i_e2e_xmetric: selectedE2eXAxisMetric || '',
      i_xmode: requestedXAxisMode === null ? '' : selectedXAxisMode,
      i_vx: videoXAxisMetric,
      i_vwork: requestedVideoWorkload ?? '',
      i_scale: scaleType,
      i_legend: isLegendExpanded ? '' : '0',
      i_advlabel: serializedLabelState.i_advlabel,
      i_conclabel: showConcurrencyLabels ? '1' : '',
      i_offloadlabel: showOffloadingLabel ? '1' : '0',
      i_frameworklabel: showFrameworkLabel ? '1' : '0',
      i_gradlabel: showGradientLabels ? '1' : '',
      i_frontier: showParetoFrontier ? (paretoFrontierPlayful ? '2' : '1') : '',
      i_linelabel: serializedLabelState.i_linelabel,
      // Repricing can temporarily change the best visible series for a chip.
      ...(!pricingPreview && { i_active: iActiveStr }),
      i_vendor: quickFilterVendors.join(','),
      i_fw: quickFilterFrameworks.join(','),
      i_disagg: quickFilterDeployment.join(','),
      i_spec: quickFilterSpec.join(','),
      i_power: quickFilterPower.join(','),
      i_topology: quickFilterTopologies.join(','),
      i_rulers: iRulersStr,
      i_hrulers: serializeMaxXRulers(perfRulerStore.maxX),
      i_pcompare: storedPowerCompare === 'none' ? '' : storedPowerCompare,
      i_role: storedPowerRole === 'all' ? '' : storedPowerRole,
    },
    [
      storedYAxisMetric,
      storedPowerRole,
      selectedYAxisMetric,
      initialYAxisMetric,
      powerXSurface,
      enteredCosts,
      tcoBasis,
      tokenRevenuePriceSource,
      selectedXAxisMetric,
      selectedE2eXAxisMetric,
      selectedXAxisMode,
      requestedXAxisMode,
      videoXAxisMetric,
      requestedVideoWorkload,
      fixedSequenceStatistic,
      tokenBasis,
      requestedMemoryBasis,
      utilization,
      scaleType,
      selectedGPUs,
      selectedDates,
      selectedDateRange,
      hideNonOptimal,
      bestPerSkuChoice,
      bestPerSkuDefault,
      showPointLabels,
      highContrast,
      logScale,
      neonAvailable,
      neonEnabled,
      neonKeys,
      isLegendExpanded,
      useAdvancedLabels,
      showConcurrencyLabels,
      showOffloadingLabel,
      showFrameworkLabel,
      showGradientLabels,
      showParetoFrontier,
      paretoFrontierPlayful,
      showLineLabels,
      pricingPreview,
      iActiveStr,
      quickFilterVendors,
      quickFilterFrameworks,
      quickFilterDeployment,
      quickFilterSpec,
      quickFilterPower,
      quickFilterTopologies,
      iRulersStr,
      perfRulerStore.maxX,
      storedPowerCompare,
    ],
  );

  const urlPresetAppliedRef = useRef(false);
  const presetVersionRef = useRef(0);
  const [pendingTimelinePreset, setPendingTimelinePreset] = useState<
    FavoritePreset['config'] | null
  >(null);
  const pendingPresetVersionRef = useRef(0);

  useEffect(() => {
    if (!pendingTimelinePreset || dateRangeAvailableDates.length === 0) return;
    if (pendingPresetVersionRef.current !== presetVersionRef.current) {
      setPendingTimelinePreset(null);
      return;
    }
    const first = dateRangeAvailableDates[0];
    const last = dateRangeAvailableDates.at(-1)!;
    presetGuardRef.current = true;
    setSelectedDateRange({ startDate: first, endDate: last });
    setSelectedDates([]);
    presetGuardRef.current = false;
    setPendingTimelinePreset(null);
  }, [pendingTimelinePreset, dateRangeAvailableDates, setSelectedDateRange, setSelectedDates]);

  const applyPreset = useCallback(
    (preset: FavoritePreset) => {
      clearOverviewHistoryPair();
      const version = ++presetVersionRef.current;
      const { config } = preset;
      presetGuardRef.current = true;
      setSelectedModel(config.model, { userSelection: false });
      setSelectedScenario(config.sequence);
      setSelectedPrecisions(config.precisions);
      setStoredYAxisMetric(config.yAxisMetric);
      setPendingHwFilter(config.hwFilter ?? null);
      presetHwFilterRef.current = config.hwFilter ?? null;
      setActivePresetId(preset.id);
      setReaderHwPicks((picks) => picks + 1);
      setHighContrast(true);
      if (config.gpus && config.gpus.length > 0) {
        setSelectedGpuState(config.gpus);
        if (config.useDateRange) {
          setSelectedDateRange({ startDate: '', endDate: '' });
          setSelectedDates([]);
          pendingPresetVersionRef.current = version;
          setPendingTimelinePreset(config);
        } else {
          setSelectedDateRange({ startDate: '', endDate: '' });
          setSelectedDates([]);
        }
      } else {
        setSelectedGpuState([]);
        setSelectedDateRange({ startDate: '', endDate: '' });
        setSelectedDates([]);
      }
      presetGuardRef.current = false;
      track('favorite_preset_applied', {
        preset_id: preset.id,
        preset_title: preset.title,
        category: preset.category,
      });
    },
    [
      setSelectedModel,
      setSelectedScenario,
      setSelectedPrecisions,
      setStoredYAxisMetric,
      setSelectedGpuState,
      setSelectedDates,
      setSelectedDateRange,
      setActivePresetId,
      setHighContrast,
      clearOverviewHistoryPair,
    ],
  );

  useEffect(() => {
    if (isSaved || urlPresetAppliedRef.current || scopePickPending) return;
    if (typeof window === 'undefined') return;
    const sp = new URLSearchParams(window.location.search);
    const presetId = sp.get('preset');
    if (!presetId) return;
    const preset = FAVORITE_PRESETS.find((p) => p.id === presetId);
    if (!preset) return;
    urlPresetAppliedRef.current = true;
    sp.delete('preset');
    const search = sp.toString();
    window.history.replaceState(
      null,
      '',
      `${window.location.pathname}${search ? `?${search}` : ''}`,
    );
    applyPreset(preset);
  }, [applyPreset, scopePickPending, isSaved]);

  const handleDateRangeDialogOk = () => {
    clearOverviewHistoryPair();
    setSelectedDateRange({ startDate: '', endDate: '' });
    setSelectedDates([]);
    setShowDateRangeDialog(false);
  };

  const dataValue = useMemo<InferenceDataContextType>(
    () => ({
      hwTypesWithData,
      resetHwTypes,
      hardwareConfig,
      graphs,
      selectionPoints,
      loading,
      refreshing,
      error,
      availableQuickFilters,
      availableGPUs,
      availableDates,
      dateRangeAvailableDates,
      isCheckingAvailableDates,
      availableRuns: filteredAvailableRuns,
      availablePrecisions,
      availableScenarios,
      availableModels,
    }),
    [
      hwTypesWithData,
      resetHwTypes,
      hardwareConfig,
      graphs,
      selectionPoints,
      loading,
      refreshing,
      error,
      availableQuickFilters,
      availableGPUs,
      availableDates,
      dateRangeAvailableDates,
      isCheckingAvailableDates,
      filteredAvailableRuns,
      availablePrecisions,
      availableScenarios,
      availableModels,
    ],
  );

  const requestedHwTypes = requestStillActive ? requestedHwSelection : null;

  const filtersValue = useMemo<InferenceFiltersContextType>(
    () => ({
      activeHwTypes,
      bestPerSku,
      requestedHwTypes,
      scopePickPending,
      selectedModel,
      selectedScenario: effectiveScenario,
      selectedPrecisions: effectivePrecisions,
      quickFilters,
      selectedGPUs,
      selectedDates,
      selectedDateRange,
      activeDates,
      userCosts,
      selectedRunDate,
      selectedRunId: effectiveSelectedRunId,
      runPinned,
      userPowers,
      activePresetId,
      presetGuardRef,
      compareGpuPair: compareGpuPair ?? null,
      lockedFrameworks: frameworkLock,
      minimalChrome,
    }),
    [
      activeHwTypes,
      bestPerSku,
      requestedHwTypes,
      scopePickPending,
      selectedModel,
      effectiveScenario,
      effectivePrecisions,
      quickFilters,
      selectedGPUs,
      selectedDates,
      selectedDateRange,
      activeDates,
      userCosts,
      selectedRunDate,
      effectiveSelectedRunId,
      runPinned,
      userPowers,
      activePresetId,
      compareGpuPair,
      frameworkLock,
      minimalChrome,
    ],
  );

  const displayValue = useMemo<InferenceDisplayContextType>(
    () => ({
      selectedYAxisMetric: chartMetric,
      tokenRevenuePriceSource,
      tokenRevenuePricing,
      openRouterModelId,
      openRouterPricingLoading,
      openRouterPricingError,
      selectedPercentile,
      selectedXAxisMetric,
      selectedE2eXAxisMetric,
      selectedXAxisMode,
      fixedSequenceStatistic,
      tokenBasis,
      memoryBasis: chartMemoryBasis,
      utilization,
      defaultXAxisMode,
      video,
      scaleType,
      powerCompare,
      storedYAxisMetric,
      storedPowerCompare,
      powerRole,
      storedPowerRole,
      powerRoleSplit,
      selectionHasIdleWindow,
      isLegendExpanded,
      hideNonOptimal,
      showPointLabels,
      highContrast,
      logScale,
      neonAvailable,
      neonEnabled,
      neonKeys,
      useAdvancedLabels,
      showConcurrencyLabels,
      showOffloadingLabel,
      showFrameworkLabel,
      showGradientLabels,
      showParetoFrontier,
      paretoFrontierPlayful,
      showLineLabels,
    }),
    [
      chartMetric,
      tokenRevenuePriceSource,
      tokenRevenuePricing,
      openRouterModelId,
      openRouterPricingLoading,
      openRouterPricingError,
      selectedPercentile,
      selectedXAxisMetric,
      selectedE2eXAxisMetric,
      selectedXAxisMode,
      fixedSequenceStatistic,
      tokenBasis,
      chartMemoryBasis,
      utilization,
      defaultXAxisMode,
      video,
      scaleType,
      powerCompare,
      storedYAxisMetric,
      storedPowerCompare,
      powerRole,
      storedPowerRole,
      powerRoleSplit,
      selectionHasIdleWindow,
      isLegendExpanded,
      hideNonOptimal,
      showPointLabels,
      highContrast,
      logScale,
      neonAvailable,
      neonEnabled,
      neonKeys,
      useAdvancedLabels,
      showConcurrencyLabels,
      showOffloadingLabel,
      showFrameworkLabel,
      showGradientLabels,
      showParetoFrontier,
      paretoFrontierPlayful,
      showLineLabels,
    ],
  );

  const actionsValue: InferenceActionsContextType = {
    toggleActiveDate,
    removeActiveDate,
    selectAllActiveDates,
    toggleHwType,
    removeHwType,
    selectAllHwTypes,
    setBestPerSku: setBestPerSkuAndApply,
    resolveComparisonSelection: resolveHwSelection,
    toggleComparisonSelection,
    setSelectedModel: setSelectedModelAndClear,
    setSelectedScenario: setSelectedScenarioAndClear,
    setSelectedPrecisions: setSelectedPrecisionsAndClear,
    setSelectedYAxisMetric: setSelectedYAxisMetricAndClear,
    setTokenRevenuePriceSource,
    setFixedSequenceStatistic,
    setTokenBasis,
    setMemoryBasis,
    setPricingPreview,
    setUtilization,
    setSelectedXAxisMetric,
    setSelectedXAxisMode: handleSetXAxisMode,
    setVideoXAxisMetric,
    setVideoWorkload,
    setScaleType,
    setPowerCompare,
    setPowerRole,
    setQuickFilterVendors,
    setQuickFilterFrameworks,
    setQuickFilterDeployment,
    setQuickFilterSpec,
    setQuickFilterPower,
    setQuickFilterTopologies,
    setIsLegendExpanded,
    setHideNonOptimal,
    setShowPointLabels,
    setHighContrast,
    setLogScale,
    setNeonEnabled,
    toggleNeonKey,
    setUseAdvancedLabels,
    setShowConcurrencyLabels,
    setShowGradientLabels,
    setShowParetoFrontier,
    setShowLineLabels,
    setShowOffloadingLabel,
    setShowFrameworkLabel,
    setSelectedGPUs: setSelectedGPUsAndClear,
    setSelectedDates: setSelectedDatesAndClear,
    setSelectedDatesFromRunExpansion: setSelectedDates,
    setSelectedDateRange: setSelectedDateRangeAndClear,
    setUserCosts,
    setSelectedRunDate,
    setSelectedRunId: selectRunManually,
    setUserPowers,
    setHwFilter: setPendingHwFilter,
    setActivePresetId,
    warmFilterChange,
  };

  return (
    <>
      <InferenceContextsProvider
        data={dataValue}
        filters={filtersValue}
        display={displayValue}
        actions={actionsValue}
      >
        <PerfRulerStoreContext.Provider value={perfRulerStore}>
          <EngineComparisonConflictProvider
            detail={
              comparisonGuardLifted ||
              (quietEngineResolution && engineConflict?.kind === 'resolved')
                ? null
                : engineConflict
            }
            onDismiss={dismissEngineConflict}
            onCompare={
              consentSupported
                ? () => {
                    const keys = selectedGpuState.length > 0 ? selectedGpuState : selectableHwTypes;
                    requestEngineComparison(keys, () => {
                      setBestPerSku(false);
                      setActiveHwTypes(new Set(keys));
                      setEngineConflict(null);
                    });
                  }
                : undefined
            }
            onUndoSwap={engineSwap && (() => undoEngineSwap(engineSwap))}
          >
            {children}
          </EngineComparisonConflictProvider>
        </PerfRulerStoreContext.Provider>
      </InferenceContextsProvider>
      <EngineComparisonConfirmation
        open={engineConsent.open}
        onCancel={() => {
          engineConsent.cancel();
          track('inference_engine_comparison_confirmation_cancelled');
        }}
        onConfirm={() => {
          engineConsent.confirm();
          track('inference_engine_comparison_confirmation_accepted');
        }}
      />
      <Dialog open={showDateRangeDialog} onOpenChange={setShowDateRangeDialog}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>{localeStrings.dateRangeResetTitle}</DialogTitle>
            <DialogDescription>{localeStrings.dateRangeResetDescription}</DialogDescription>
          </DialogHeader>
          <DialogFooter>
            <Button onClick={handleDateRangeDialogOk}>{localeStrings.ok}</Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </>
  );
}

function useRequiredInferenceContext<T>(context: T | undefined, hookName: string): T {
  if (context === undefined) {
    throw new Error(`${hookName} must be used within an InferenceProvider`);
  }
  return context;
}

export function useInferenceData() {
  return useRequiredInferenceContext(useContext(InferenceDataContext), 'useInferenceData');
}

export function useInferenceFilters() {
  return useRequiredInferenceContext(useContext(InferenceFiltersContext), 'useInferenceFilters');
}

export function useInferenceDisplay() {
  return useRequiredInferenceContext(useContext(InferenceDisplayContext), 'useInferenceDisplay');
}

export function useInferenceActions() {
  return useRequiredInferenceContext(useContext(InferenceActionsContext), 'useInferenceActions');
}

/**
 * The selected model, sequence and precision, to spread into inference analytics events. Returns an
 * empty object outside an InferenceProvider, so shared components can call it anywhere.
 */
export function useInferenceAnalyticsContext(): SelectionAnalyticsContext {
  const filters = useContext(InferenceFiltersContext);
  const model = filters?.selectedModel;
  const scenario = filters?.selectedScenario;
  const precisions = filters?.selectedPrecisions;
  return useMemo(
    () => selectionAnalyticsContext({ model, sequence: scenario, precisions }),
    [model, scenario, precisions],
  );
}
