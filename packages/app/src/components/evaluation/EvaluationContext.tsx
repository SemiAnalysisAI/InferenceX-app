'use client';

import {
  type ReactNode,
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
} from 'react';

import { track } from '@/lib/analytics/analytics';
import { DISPLAY_MODEL_TO_DB } from '@semianalysisai/inferencex-constants';

import {
  useGlobalFilterActions,
  useGlobalFilterAvailability,
  useGlobalFilterRun,
  useGlobalFilterSelection,
  useWarmFilterChange,
} from '@/providers/GlobalFilterContext';
import { useUnofficialRun } from '@/providers/unofficial-run-provider';
import { useEvaluations } from '@/hooks/api/use-evaluations';
import {
  resolveAvailableSelection,
  useChartToggleSet,
  useChartUIState,
  useUrlStateSync,
} from '@/hooks/useChartContext';
import { useUrlState } from '@/hooks/useUrlState';
import type { EvalRow } from '@/lib/api/api';
import type { Model } from '@/lib/catalog/data-mappings';
import { useLocale } from '@/lib/i18n/use-locale';

import {
  aggregateEvaluationChartRows,
  buildEvalChangelogEntries,
  buildEvaluationChartRows,
} from './chart-data';
import type { EvalChangelogEntry, EvaluationChartContextType, EvaluationChartData } from './types';

export const EvaluationContext = createContext<EvaluationChartContextType | undefined>(undefined);

import { resolveEvaluationDate } from './date-resolution';
export { resolveEvaluationDate } from './date-resolution';

export function retryFailedEvaluationQueries({
  availabilityFailed,
  evaluationsFailed,
  refetchAvailability,
  refetchEvaluations,
}: {
  availabilityFailed: boolean;
  evaluationsFailed: boolean;
  refetchAvailability: () => unknown;
  refetchEvaluations: () => unknown;
}): void {
  if (availabilityFailed) void refetchAvailability();
  if (evaluationsFailed) void refetchEvaluations();
}

export function EvaluationProvider({ children }: { children: ReactNode }) {
  const { selectedModel, effectivePrecisions } = useGlobalFilterSelection();
  const {
    setSelectedModel,
    setSelectedRunDate: setGlobalRunDate,
    setSelectedPrecisions,
  } = useGlobalFilterActions();
  const { selectedRunDate: globalRunDate, selectedRunDateRev } = useGlobalFilterRun();
  const {
    availableModels: benchmarkedModels,
    availableDates: inferenceAvailableDates,
    availablePrecisions: globalAvailablePrecisions,
    availabilityError,
    availabilityIsError,
    retryAvailability,
  } = useGlobalFilterAvailability();
  const { getUrlParam } = useUrlState();
  const {
    data: rawRows,
    isLoading: loading,
    isSuccess: evaluationsSucceeded,
    isError: evaluationsError,
    error: queryError,
    refetch: refetchEvaluations,
  } = useEvaluations();
  const isEvaluationDataSettled = evaluationsSucceeded || evaluationsError;
  const { unofficialEvalRows, localOfficialOverride } = useUnofficialRun();

  const error = availabilityError || (queryError ? queryError.message : null);
  const retry = useCallback(
    () =>
      retryFailedEvaluationQueries({
        availabilityFailed: availabilityIsError,
        evaluationsFailed: evaluationsError,
        refetchAvailability: retryAvailability,
        refetchEvaluations,
      }),
    [availabilityIsError, evaluationsError, retryAvailability, refetchEvaluations],
  );
  const rawData: EvalRow[] = rawRows ?? [];
  const unofficialRawData: EvalRow[] = unofficialEvalRows ?? [];
  const locale = useLocale();

  const [dateIntent, setDateIntent] = useState(() => ({
    date: getUrlParam('e_rundate') || '',
    globalRevision: selectedRunDateRev,
  }));

  const [requestedBenchmark, setRequestedBenchmark] = useState<string | undefined>(
    () => getUrlParam('e_bench') || undefined,
  );

  const { highContrast, setHighContrast, isLegendExpanded, setIsLegendExpanded } = useChartUIState({
    urlPrefix: 'e_',
  });

  const [showLabels, setShowLabels] = useState<boolean>(() => getUrlParam('e_labels') === '1');

  const {
    activeSet: enabledHardware,
    setActiveSet: setEnabledHardware,
    toggle: toggleHwRaw,
    selectAll: selectAllHwRaw,
    remove: removeHwRaw,
  } = useChartToggleSet();
  // Counts the reader's hardware actions, so only they send the settled-selection event.
  const [readerHwPicks, setReaderHwPicks] = useState(0);

  const [pendingActiveHardware, setPendingActiveHardware] = useState<Set<string> | null>(() => {
    const value = getUrlParam('e_active');
    if (!value) return null;
    const set = new Set(value.split(',').filter(Boolean));
    return set.size > 0 ? set : null;
  });

  // A model carried over from another page stays listed even without evaluations.
  const availableModels = useMemo(() => {
    if (!evaluationsSucceeded) return benchmarkedModels;
    const evaluated = new Set([...rawData, ...unofficialRawData].map((row) => row.model));
    return benchmarkedModels.filter(
      (model) =>
        model === selectedModel ||
        (DISPLAY_MODEL_TO_DB[model] ?? []).some((key) => evaluated.has(key)),
    );
  }, [benchmarkedModels, evaluationsSucceeded, rawData, unofficialRawData, selectedModel]);

  const availableBenchmarks = useMemo(() => {
    const dbModelKeys = DISPLAY_MODEL_TO_DB[selectedModel] ?? [];
    const rows = [...rawData, ...unofficialRawData];
    const modelRows = rows.filter((item) => dbModelKeys.includes(item.model));
    const tasks = new Set((modelRows.length > 0 ? modelRows : rows).map((item) => item.task));
    return [...tasks].toSorted();
  }, [rawData, unofficialRawData, selectedModel]);

  const availableDates = useMemo(() => {
    const dbModelKeys = DISPLAY_MODEL_TO_DB[selectedModel] ?? [];
    const dates = new Set(
      rawData
        .filter((item) => dbModelKeys.includes(item.model))
        .map((item) => item.date)
        .filter(Boolean),
    );
    return [...dates].toSorted();
  }, [rawData, selectedModel]);

  const selectedBenchmark =
    requestedBenchmark && availableBenchmarks.includes(requestedBenchmark)
      ? requestedBenchmark
      : availableBenchmarks[0];

  const preferredRunDate =
    selectedRunDateRev > dateIntent.globalRevision
      ? globalRunDate
      : dateIntent.date || globalRunDate;
  const selectedRunDate = resolveEvaluationDate(preferredRunDate, availableDates);

  const handleSetSelectedRunDate = useCallback(
    (date: string) => {
      const updatesGlobal =
        inferenceAvailableDates.length === 0 || inferenceAvailableDates.includes(date);
      setDateIntent({
        date,
        globalRevision: selectedRunDateRev + (updatesGlobal ? 1 : 0),
      });
      if (updatesGlobal) setGlobalRunDate(date);
    },
    [inferenceAvailableDates, selectedRunDateRev, setGlobalRunDate],
  );

  const availablePrecisions = useMemo(() => {
    const dbModelKeys = DISPLAY_MODEL_TO_DB[selectedModel];
    if (!dbModelKeys || dbModelKeys.length === 0) return globalAvailablePrecisions;
    const precs = [
      ...new Set(
        [...rawData, ...unofficialRawData]
          .filter((r) => dbModelKeys.includes(r.model))
          .map((r) => r.precision),
      ),
    ].toSorted();
    return precs.length > 0 ? precs : globalAvailablePrecisions;
  }, [rawData, unofficialRawData, selectedModel, globalAvailablePrecisions]);

  const unfilteredChartData: EvaluationChartData[] = useMemo(
    () =>
      buildEvaluationChartRows(
        rawData,
        selectedBenchmark,
        selectedModel,
        effectivePrecisions,
        selectedRunDate,
        locale,
      ),
    [rawData, selectedBenchmark, selectedModel, selectedRunDate, effectivePrecisions, locale],
  );

  const unfilteredUnofficialChartData: EvaluationChartData[] = useMemo(
    () =>
      buildEvaluationChartRows(
        unofficialRawData,
        selectedBenchmark,
        selectedModel,
        effectivePrecisions,
        undefined,
        locale,
      ),
    [unofficialRawData, selectedBenchmark, selectedModel, effectivePrecisions, locale],
  );

  const effectiveEnabledHardware = localOfficialOverride ?? enabledHardware;

  const chartData = useMemo(
    () => aggregateEvaluationChartRows(unfilteredChartData, effectiveEnabledHardware),
    [unfilteredChartData, effectiveEnabledHardware],
  );

  const unofficialHardwareWithData = useMemo(
    () => new Set(unfilteredUnofficialChartData.map((data) => String(data.hwKey))),
    [unfilteredUnofficialChartData],
  );

  const unofficialChartData = useMemo(
    () => aggregateEvaluationChartRows(unfilteredUnofficialChartData, unofficialHardwareWithData),
    [unfilteredUnofficialChartData, unofficialHardwareWithData],
  );

  const highlightedConfigs = useMemo(() => {
    const highlighted = new Set<string>();
    unfilteredChartData.forEach((data) => {
      if (data.date === selectedRunDate) highlighted.add(data.configLabel);
    });
    return highlighted;
  }, [unfilteredChartData, selectedRunDate]);

  const changelogEntries: EvalChangelogEntry[] = useMemo(
    () =>
      buildEvalChangelogEntries(
        rawData,
        selectedRunDate,
        selectedModel,
        effectivePrecisions,
        locale,
      ),
    [rawData, selectedRunDate, selectedModel, effectivePrecisions, locale],
  );

  const modelHasEvalData = useMemo(() => {
    if (!selectedModel) return false;
    const dbModelKeys = DISPLAY_MODEL_TO_DB[selectedModel] ?? [];
    return [...rawData, ...unofficialRawData].some((item) => dbModelKeys.includes(item.model));
  }, [rawData, unofficialRawData, selectedModel]);

  const hwTypesWithData = useMemo(
    () => new Set(unfilteredChartData.map((data) => String(data.hwKey))),
    [unfilteredChartData],
  );

  const hardwareScopeKey = `${selectedModel}|${selectedBenchmark ?? ''}|${selectedRunDate}|${effectivePrecisions.join(',')}`;
  const lastHardwareScopeRef = useRef('');
  useEffect(() => {
    const scopeChanged = lastHardwareScopeRef.current !== hardwareScopeKey;
    const resolution = resolveAvailableSelection({
      active: enabledHardware,
      available: hwTypesWithData,
      pending: pendingActiveHardware,
      scopeChanged,
      settled: evaluationsSucceeded,
    });
    if (!evaluationsSucceeded) return;
    lastHardwareScopeRef.current = hardwareScopeKey;
    if (resolution.selection !== enabledHardware) setEnabledHardware(resolution.selection);
    if (resolution.consumedPending) setPendingActiveHardware(null);
  }, [
    enabledHardware,
    evaluationsSucceeded,
    hardwareScopeKey,
    hwTypesWithData,
    pendingActiveHardware,
    setEnabledHardware,
  ]);

  const selectAllHwTypes = useCallback(() => {
    setReaderHwPicks((picks) => picks + 1);
    selectAllHwRaw(hwTypesWithData);
  }, [selectAllHwRaw, hwTypesWithData]);

  const toggleHardware = useCallback(
    (hwKey: string) => {
      setReaderHwPicks((picks) => picks + 1);
      toggleHwRaw(hwKey, hwTypesWithData);
    },
    [toggleHwRaw, hwTypesWithData],
  );
  const removeHardware = useCallback(
    (hwKey: string) => {
      setReaderHwPicks((picks) => picks + 1);
      removeHwRaw(hwKey);
    },
    [removeHwRaw],
  );

  const handleSetSelectedModel = useCallback(
    (model: string | undefined) => {
      if (model) setSelectedModel(model as Model);
    },
    [setSelectedModel],
  );

  // Effects rebuild the same selection as a new Set, so only a change of keys counts.
  const settledGpus = useMemo(() => [...enabledHardware].toSorted().join(','), [enabledHardware]);
  // Automatic selections (defaults, URL restores, scope resets) are not reader picks.
  const reportedReaderHwPicks = useRef(0);
  useEffect(() => {
    if (readerHwPicks === reportedReaderHwPicks.current || !settledGpus) return;
    const timer = setTimeout(() => {
      reportedReaderHwPicks.current = readerHwPicks;
      const gpus = settledGpus.split(',');
      track('evaluation_hw_selection_settled', {
        gpus,
        gpu_count: gpus.length,
        model: selectedModel,
        benchmark: selectedBenchmark,
      });
    }, 3000);
    return () => clearTimeout(timer);
  }, [settledGpus, readerHwPicks]);

  const eActiveStr = useMemo(() => {
    if (enabledHardware.size === 0) return '';
    if (enabledHardware.size === hwTypesWithData.size) {
      let same = true;
      for (const k of enabledHardware) {
        if (!hwTypesWithData.has(k)) {
          same = false;
          break;
        }
      }
      if (same) return '';
    }
    return [...enabledHardware].toSorted().join(',');
  }, [enabledHardware, hwTypesWithData]);

  useUrlStateSync(
    {
      e_rundate: selectedRunDate === globalRunDate ? '' : selectedRunDate,
      e_bench: selectedBenchmark || '',
      e_hc: highContrast ? '1' : '',
      e_labels: showLabels ? '1' : '',
      e_legend: isLegendExpanded ? '' : '0',
      e_active: eActiveStr,
    },
    [
      selectedRunDate,
      globalRunDate,
      selectedBenchmark,
      highContrast,
      showLabels,
      isLegendExpanded,
      eActiveStr,
    ],
  );
  const warmFilterChange = useWarmFilterChange();

  const value: EvaluationChartContextType = useMemo(
    () => ({
      loading,
      isEvaluationDataSettled,
      error,
      isError: availabilityIsError || evaluationsError,
      isAvailabilityError: availabilityIsError,
      isEvaluationDataError: evaluationsError,
      retry,
      selectedBenchmark,
      setSelectedBenchmark: setRequestedBenchmark,
      selectedModel,
      setSelectedModel: handleSetSelectedModel,
      selectedRunDate,
      setSelectedRunDate: handleSetSelectedRunDate,
      availableBenchmarks,
      availableModels,
      availableDates,
      chartData,
      unofficialChartData,
      unfilteredChartData,
      enabledHardware,
      toggleHardware,
      removeHardware,
      highContrast,
      setHighContrast,
      showLabels,
      setShowLabels,
      isLegendExpanded,
      setIsLegendExpanded,
      hwTypesWithData,
      selectAllHwTypes,
      highlightedConfigs,
      changelogEntries,
      modelHasEvalData,
      selectedPrecisions: effectivePrecisions,
      setSelectedPrecisions,
      availablePrecisions,
      warmFilterChange,
    }),
    [
      loading,
      isEvaluationDataSettled,
      error,
      availabilityIsError,
      evaluationsError,
      retry,
      selectedBenchmark,
      selectedModel,
      handleSetSelectedModel,
      selectedRunDate,
      handleSetSelectedRunDate,
      availableBenchmarks,
      availableModels,
      availableDates,
      chartData,
      unofficialChartData,
      unfilteredChartData,
      enabledHardware,
      toggleHardware,
      removeHardware,
      highContrast,
      showLabels,
      isLegendExpanded,
      hwTypesWithData,
      selectAllHwTypes,
      highlightedConfigs,
      changelogEntries,
      modelHasEvalData,
      effectivePrecisions,
      setSelectedPrecisions,
      availablePrecisions,
      warmFilterChange,
    ],
  );

  return <EvaluationContext.Provider value={value}>{children}</EvaluationContext.Provider>;
}

export function useEvaluation(): EvaluationChartContextType {
  const context = useContext(EvaluationContext);
  if (context === undefined) {
    throw new Error('useEvaluation must be used within an EvaluationProvider');
  }
  return context;
}
