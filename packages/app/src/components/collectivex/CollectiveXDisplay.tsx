'use client';

import { BookOpen, ExternalLink, Loader2, RefreshCw } from 'lucide-react';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';

import { GITHUB_REPO_FULL } from '@semianalysisai/inferencex-constants';

import { Button, buttonVariants } from '@/components/ui/button';
import { MultiSelect } from '@/components/ui/multi-select';
import { Card } from '@/components/ui/card';
import { seriesDash } from './chart-layout';
import { CAPTION, CHART_CARD, ChartPlaceholder, ControlGroup, FilterCard, NOTES } from './layout';
import { EmptyState } from '@/components/ui/empty-state';
import { Heading } from '@/components/ui/heading';
import ChartLegend from '@/components/ui/chart-legend';
import { SegmentedToggle, type SegmentedToggleOption } from '@/components/ui/segmented-toggle';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select';
import { Stat } from '@/components/ui/stat';
import {
  useCollectiveXChangelogFetching,
  useCollectiveXRunDatasets,
  useCollectiveXRuns,
  useInvalidateCollectiveXChangelog,
} from '@/hooks/api/use-collectivex';
import { useClientSearchParams } from '@/hooks/useClientSearch';
import { ApiRequestError } from '@/lib/api/api-request-error';
import { replaceClientSearch } from '@/lib/routing/client-navigation';
import { useChartChoice } from '@/hooks/useChartChoice';
import { useThemeColors } from '@/hooks/useThemeColors';
import { track } from '@/lib/analytics/analytics';
import { epVisibilityKey, useCollectiveXVisibility } from './use-collectivex-visibility';
import { computeHiddenToggle } from '@/lib/shared/toggle-set';
import { useLocale } from '@/lib/i18n/use-locale';

import {
  CollectiveXChart,
  isolateCollectiveXSeries,
  restoreCollectiveXSeries,
} from './CollectiveXChart';
import { CollectiveXSwapSection, SwapBlocksName } from './CollectiveXSwapSection';
import { CollectiveXChangelog } from './CollectiveXChangelog';
import { CollectiveXSupportMatrices } from './CollectiveXSupportMatrices';
import {
  collectiveXBackendLabel,
  collectiveXColorKey,
  chartPoints,
  normalizeCollectiveXSku,
  EP_LABELS,
  collectiveXSkuLabel,
  collectiveXSelectionDescription,
  legacyRangeAliases,
  legacySeriesAliases,
  poolCaseKey,
  collectiveXRangeBands,
  collectiveXRangeColorKey,
  collectiveXWorkloadLabel,
  workloadsWithVariants,
} from './data';
import { collectiveXLegend, compareHardware } from './legend';
import { useCollectiveXChoice } from './use-collectivex-choice';
import {
  CX_CHOICES,
  changeEpControl,
  dashboardEpControls,
  epOperation,
  normalizeEpAxes,
  hasDashboardControls,
  pinEpControls,
  type EpControl,
} from './selection';
import {
  COLLECTIVEX_VERSIONS,
  COLLECTIVEX_DEFAULT_VERSION,
  parseCollectiveXVersion,
  collectiveXVersionLabel,
  type CollectiveXMode,
  type CollectiveXOperation,
  type CollectiveXPercentile,
  type CollectiveXPhase,
  type CollectiveXPrecision,
  type CollectiveXVersion,
  type CollectiveXYAxis,
} from './types';

interface SelectOption<T extends string | number> {
  value: T;
  label: string;
  disabled?: boolean;
}

type CollectiveXSuite = 'ep' | 'swap';

const METHODOLOGY_DOC: Record<CollectiveXSuite, string> = {
  ep: 'methodology',
  swap: 'swap-blocks',
};

const PERCENTILE_OPTIONS: SegmentedToggleOption<CollectiveXPercentile>[] =
  CX_CHOICES.cx_percentile.map((value) => ({ value, label: value }));
const STRINGS = {
  en: {
    ...EP_LABELS.en,
    unavailableValue: 'Unavailable',
    invalidSku: 'Invalid SKU key',
    missing: (value: string) => `${value} (unavailable)`,
    all: 'All',
    loading: 'Resolving CollectiveX run…',
    unavailable: 'CollectiveX Run Unavailable',
    loadError: 'The CollectiveX dataset failed to load',
    retry: 'Retry',
    description: (
      <>
        Compare EP communication and vLLM <SwapBlocksName /> latency and payload bandwidth
      </>
    ),
    source: 'Source',
    methodology: 'Methodology',
    refresh: 'Refresh',
    seriesCount: 'Series',
    measuredCases: 'Measured cases',
    terminalCases: 'Terminal cases',
    publishedUtc: 'Published (UTC)',
    version: 'Benchmark version',
    suiteControl: 'Suites',
    suiteAria: 'Choose which CollectiveX suite to show',
    selectRuns: 'No CollectiveX results are stored yet',
    selectedRunsFailed: 'The selected run failed to load.',
    refreshError: 'Refresh failed. Showing the last loaded results.',
    runControl: 'Run',
    loadRuns: 'Load runs',
    loadingRuns: 'Loading runs…',
    latestPublished: 'Latest run',
    modelControl: 'Model',
    invalidFilters: 'Invalid filter values in this link',
    removeInvalid: 'Remove invalid filters',
    unavailableModel: (model: string) => `${model} is unavailable in this run.`,
    chooseModel: 'Choose a model',
    clearModel: 'Clear model filter',
    missingSuite: (name: string, shown: string) =>
      `${name} is unavailable in this run. Showing ${shown}.`,
    epControl: 'EP degree',
    operationControl: 'Operation',
    phaseControl: 'Phase',
    phaseAria: 'CollectiveX phase',
    modeControl: 'Kernel mode',
    modeAria: 'CollectiveX kernel mode',
    precisionControl: 'Precision',
    precisionAria: 'CollectiveX precision',
    latencyPercentile: 'Latency percentile',
    percentileAria: 'CollectiveX latency percentile',
    sku: 'SKU',
    backend: 'Backend',
    viewControl: 'View',
    viewSeries: 'Series',
    viewRange: 'Range by SKU',
    viewBest: 'Best by SKU',
    bestNote:
      'Each point shows the best value (lowest latency or highest rate) across libraries and selected modes at that token count. The tooltip lists all winning libraries and kernel modes, including ties.',
    rangeNote:
      'Each band spans the lowest to the highest value across every library and selected mode at that token count. The line shows the median.',
    yAxisControl: 'Y axis',
    noSeries: 'No measured series match these filters',
    allHidden: 'All series with measurements are hidden. Reset the legend to show them.',
    noOperation: (name: string) => `No matching series measured ${name}.`,
    noPercentile: (percentile: string) => `No matching series reports ${percentile} latency.`,
    candidateNote:
      '† marks a candidate configuration supported by the library but unavailable in serving engines. In aggregate views, see the contributors in point details.',
    payloadNote:
      'Aggregate activation-data rate is derived at the selected latency percentile and does not measure physical link bandwidth.',
    payloadBandwidthNote:
      'Payload bandwidth per chip equals the logical payload in bytes per chip (including FP8 scale bytes) divided by latency. It does not measure physical link bandwidth.',
    fitNote:
      'Point details show a least-squares fit of latency at the selected percentile against payload bytes per chip across token counts. β estimates bandwidth and α estimates fixed overhead.',
  },
  zh: {
    ...EP_LABELS.zh,
    unavailableValue: '不可用',
    invalidSku: 'SKU 键无效',
    missing: (value: string) => `${value}（不可用）`,
    all: '全部',
    loading: '正在加载 CollectiveX 运行数据……',
    unavailable: 'CollectiveX 运行暂不可用',
    loadError: 'CollectiveX 数据集加载失败',
    retry: '重试',
    description: (
      <>
        对比 EP 通信及 vLLM <SwapBlocksName /> 的延迟与有效载荷带宽
      </>
    ),
    source: '源代码',
    methodology: '测试方法',
    refresh: '刷新',
    seriesCount: '序列数',
    measuredCases: '实测用例',
    terminalCases: '终态用例',
    publishedUtc: '发布时间（UTC）',
    version: '基准测试版本',
    suiteControl: '测试套件',
    suiteAria: '选择要显示的 CollectiveX 测试套件',
    selectRuns: '尚未保存任何 CollectiveX 结果',
    selectedRunsFailed: '所选运行加载失败。',
    refreshError: '刷新失败，仍显示上次加载的结果。',
    runControl: '运行',
    loadRuns: '加载运行',
    loadingRuns: '正在加载运行……',
    latestPublished: '最新运行',
    modeControl: 'Kernel 模式',
    modeAria: 'CollectiveX Kernel 模式',
    modelControl: '模型',
    invalidFilters: '链接中有无效的筛选值',
    removeInvalid: '移除无效筛选条件',
    unavailableModel: (model: string) => `本次运行中没有 ${model} 的数据。`,
    chooseModel: '选择模型',
    clearModel: '清除模型筛选条件',
    missingSuite: (name: string, shown: string) =>
      `本次运行没有 ${name} 的数据，已改为显示 ${shown}。`,
    epControl: 'EP 并行度',
    operationControl: '操作',
    phaseControl: '阶段',
    phaseAria: 'CollectiveX 阶段',
    precisionControl: '精度',
    precisionAria: 'CollectiveX 精度',
    latencyPercentile: '延迟分位点',
    percentileAria: 'CollectiveX 延迟分位点',
    sku: 'SKU',
    backend: '后端',
    viewControl: '视图',
    viewSeries: '序列',
    viewRange: '按 SKU 显示范围',
    viewBest: '按 SKU 显示最佳',
    bestNote:
      '曲线上的每个点表示在该 token 数下，各集合通信库和所选模式中的最佳值（最低延迟或最高速率）。提示框会列出所有并列最佳的通信库和 Kernel 模式。',
    rangeNote: '每个色带覆盖该 token 数下所有集合通信库与所选模式的最低值到最高值，线为其中位数。',
    yAxisControl: 'Y 轴',
    noSeries: '没有实测序列符合当前筛选条件',
    allHidden: '有实测数据的序列均已隐藏。重置图例筛选即可显示这些序列。',
    noOperation: (name: string) => `符合条件的序列均未测量“${name}”。`,
    noPercentile: (percentile: string) => `符合条件的序列均未提供 ${percentile} 延迟。`,
    candidateNote:
      '† 表示候选配置。集合通信库支持该配置，但目前没有推理引擎可以选用。按 SKU 汇总时，可在数据点详情中查看各配置。',
    payloadNote: '激活数据总速率按所选延迟分位点计算，不代表物理链路带宽。',
    payloadBandwidthNote:
      '每芯片有效载荷带宽等于每颗芯片的逻辑载荷字节数（含 FP8 缩放因子所占的字节）除以延迟。该指标不代表物理链路带宽。',
    fitNote:
      '数据点详情展示基于各 token 档位的最小二乘拟合结果。拟合以每颗芯片的载荷字节数为自变量，以所选分位点的延迟为因变量。β 和 α 分别表示带宽和固定开销的估算值。',
  },
} as const;

function latestId(runs: readonly { measured_cases: number; run_id: string }[]) {
  return (runs.find((run) => run.measured_cases > 0) ?? runs[0])?.run_id;
}

function selectOptions(
  values: string[],
  available: string[],
  allLabel: string,
  format: (value: string) => string = (value) => value,
): SelectOption<string>[] {
  return values.map((value) => ({
    value,
    label: value === 'all' ? allLabel : format(value),
    disabled: !available.includes(value),
  }));
}

export default function CollectiveXDisplay() {
  const locale = useLocale();
  const t = STRINGS[locale];
  const [versionKey, setVersionKey] = useChartChoice(
    'cx_version',
    COLLECTIVEX_VERSIONS.toReversed().map(String),
  );
  const version = parseCollectiveXVersion(versionKey) ?? COLLECTIVEX_DEFAULT_VERSION;
  const [suite, setSuite] = useCollectiveXChoice('cx_suite');
  const runsQuery = useCollectiveXRuns(version);
  const invalidateChangelog = useInvalidateCollectiveXChangelog(version);
  // The page shows the latest run: the newest with a measured case, else the newest. It is
  // derived from the current list, so a refresh or a removed run moves it without extra state.
  const requestedId = latestId(runsQuery.data?.runs ?? []);
  const [runQuery] = useCollectiveXRunDatasets(version, requestedId ? [requestedId] : []);
  // Keep all displayed metadata, controls and links tied to the same successful response.
  // Never retain a removed last run, or a run from another contract version.
  const missingRun = runQuery?.error instanceof ApiRequestError && runQuery.error.status === 404;
  const refetchRuns = runsQuery.refetch;
  useEffect(() => {
    if (missingRun) void refetchRuns();
  }, [missingRun, requestedId, refetchRuns]);
  // React Query retains the old data even after a failed refetch (including 404).
  const loaded = runQuery?.isSuccess ? runQuery.data : undefined;
  const [previous, setPrevious] = useState<typeof loaded>();
  const retainPrevious =
    !missingRun &&
    previous?.version === version &&
    runsQuery.data?.runs.some((run) => run.run_id === previous.run.run_id);
  useEffect(() => {
    if (loaded || !retainPrevious) setPrevious(loaded);
  }, [loaded, retainPrevious]);
  const singleDataset = loaded ?? (retainPrevious ? previous : undefined);
  const datasets = useMemo(() => (singleDataset ? [singleDataset] : []), [singleDataset]);
  const selectedRunIndexById = useMemo(
    () => new Map(datasets.map((dataset, index) => [dataset.run.run_id, index])),
    [datasets],
  );
  const params = useClientSearchParams();
  // A run can contain both identified and unidentified cases. Keep an explicit
  // choice of the latter local to this run, outside the shareable search string.
  const [unrecordedRun, setUnrecordedRun] = useState<string | null>(null);
  const epParams = useMemo(() => {
    if (params.has('cx_workload') || unrecordedRun !== datasets[0]?.run.run_id) return params;
    const local = new URLSearchParams(params);
    local.set('cx_workload', 'unknown');
    return local;
  }, [datasets, params, unrecordedRun]);
  const controls = useMemo(() => dashboardEpControls(datasets, epParams), [datasets, epParams]);
  const {
    workloads,
    workload,
    legacyModel,
    unavailableWorkload,
    epDatasets,
    combined: combinedSeries,
    epSizes: availableEpSizes,
    epSize,
    phases: availablePhases,
    phase,
    availableModes,
    modes,
    precisions: availablePrecisions,
    precision,
    skuOptions,
    sku,
    backendOptions,
    backend,
    selected: phaseSeries,
    hasPairPeriod,
  } = controls;
  // Requested EP cases keep the model selector accessible before any EP results arrive.
  const hasSwap = datasets.some((dataset) => dataset.swap_blocks?.length);
  const suiteOptions: SegmentedToggleOption<CollectiveXSuite>[] = [
    ...(workloads.length > 0 || !hasSwap ? [{ value: 'ep' as const, label: 'EP' }] : []),
    // swap_blocks is a vLLM function name, so it reads as code.
    ...(hasSwap ? [{ value: 'swap' as const, label: 'swap_blocks', className: 'font-mono' }] : []),
  ];
  const shownSuite = suiteOptions.some((option) => option.value === suite)
    ? suite
    : suiteOptions[0].value;
  // Retain the notice through the URL migration, but only for that run and link.
  const [migration, setMigration] = useState<{
    runId: string;
    search: string;
    notice: typeof controls.legacyWorkloadNotice;
    unavailableSuite: CollectiveXSuite | null;
  } | null>(null);
  useEffect(() => {
    if (!singleDataset || controls.invalidFilters.length > 0) return;
    // Repair links written by clients that received a pre-selector dataset.
    if (params.getAll('cx_workload').length === 1 && params.get('cx_workload') === 'unknown') {
      const clean = new URLSearchParams(params);
      clean.delete('cx_workload', 'unknown');
      replaceClientSearch(clean);
      return;
    }
    const pinModel = workload && workload !== 'unknown' && !params.has('cx_workload');
    const next = pinModel ? pinEpControls(datasets, params, controls) : new URLSearchParams(params);
    if (!pinModel && workload) normalizeEpAxes(next, hasPairPeriod);
    // A bare swap-only link must still open swap after EP results arrive.
    if (suite !== shownSuite) next.set('cx_suite', shownSuite);
    if (next.toString() === params.toString()) return;
    setMigration({
      runId: singleDataset.run.run_id,
      search: next.toString(),
      notice: controls.legacyWorkloadNotice,
      unavailableSuite: params.has('cx_suite') && suite !== shownSuite ? suite : null,
    });
    replaceClientSearch(next);
  }, [controls, datasets, params, workload, singleDataset, hasPairPeriod, suite, shownSuite]);
  const migrated =
    migration?.runId === singleDataset?.run.run_id && migration?.search === params.toString()
      ? migration
      : null;
  const notice = controls.legacyWorkloadNotice ?? migrated?.notice;
  const updateEpControl = (key: EpControl, value: string) => {
    if (key === 'cx_workload') {
      setUnrecordedRun(value === 'unknown' ? datasets[0].run.run_id : null);
    }
    const next = changeEpControl(datasets, epParams, key, value);
    if (next.toString() !== params.toString()) replaceClientSearch(next);
  };
  const coverage = useMemo(() => epDatasets.flatMap((dataset) => dataset.coverage), [epDatasets]);
  const variants = useMemo(
    () => workloadsWithVariants([...combinedSeries, ...coverage]),
    [combinedSeries, coverage],
  );
  const historyFetching = useCollectiveXChangelogFetching(version);
  const isFetching = runsQuery.isFetching || runQuery?.isFetching || historyFetching;
  const refreshFailed = singleDataset && (runsQuery.error || runQuery?.error);
  const [swapExpanded, setSwapExpanded] = useState(true);
  const [selectedOperation, setOperation] = useCollectiveXChoice('cx_operation');
  const [percentile, setPercentile] = useCollectiveXChoice('cx_percentile');
  const [selectedYAxis, setYAxis] = useCollectiveXChoice('cx_axis');
  const [view, setView] = useCollectiveXChoice('cx_view');
  const [legendExpanded, setLegendExpanded] = useState(true);
  const mainChartRef = useRef<HTMLDivElement | null>(null);
  // Both the legend and the plot restore the same pin after hover or focus.
  const pinnedBandRef = useRef<string | null>(null);
  // Results older than the chained family carry no pair period: fall back to the round trip.
  // Derived, not an effect: a run without a pair period never renders the empty headline.
  const operation = epOperation(selectedOperation, hasPairPeriod);
  // Token rate exists for the round trip only, whichever way the operation was reached.
  const yAxis: CollectiveXYAxis =
    selectedYAxis === 'tokens-per-second' && operation !== 'roundtrip' ? 'latency' : selectedYAxis;
  const operationOptions: SelectOption<CollectiveXOperation>[] = [
    { value: 'pair_period', label: t.operation.pair_period, disabled: !hasPairPeriod },
    { value: 'dispatch', label: t.operation.dispatch },
    { value: 'stage', label: t.operation.stage },
    { value: 'combine', label: t.operation.combine },
    { value: 'roundtrip', label: t.operation.roundtrip },
  ];
  const versionOptions: SelectOption<CollectiveXVersion>[] = COLLECTIVEX_VERSIONS.map((value) => ({
    value,
    label: collectiveXVersionLabel(value),
  }));

  const phaseOptions: SegmentedToggleOption<CollectiveXPhase>[] = CX_CHOICES.cx_phase.map(
    (value) => ({
      value,
      label: t.phase[value],
      disabled: !availablePhases.includes(value),
    }),
  );
  const modeOptions = CX_CHOICES.cx_mode.map((value) => ({
    value,
    label: t.mode[value],
    disabled: !availableModes.includes(value),
  }));
  const modeDisabled =
    availableModes.length <= 1 && modes.every((mode) => availableModes.includes(mode));
  const precisionOptions: SegmentedToggleOption<CollectiveXPrecision>[] = CX_CHOICES.cx_precision
    .toReversed()
    .map((value) => ({
      value,
      label: value.toUpperCase(),
      disabled: !availablePrecisions.includes(value),
    }));
  const measured = singleDataset?.series ?? [];
  const degrees = [...new Set(measured.map((s) => s.system.ep_size))].toSorted((a, b) => a - b);
  const skus = [...new Set(measured.map((s) => normalizeCollectiveXSku(s.system.sku)))].toSorted(
    compareHardware,
  );
  const backends = [...new Set(measured.map((s) => s.backend))].toSorted((a, b) =>
    collectiveXBackendLabel(a).localeCompare(collectiveXBackendLabel(b)),
  );
  // Use original IDs from the view projection, but only offer positive,
  // finite points in the legend. A missing statistic must not become isolatable.
  const drawable = useMemo(() => {
    const ids = new Set(
      chartPoints(phaseSeries, operation, percentile, yAxis, locale, variants).map(
        (p) => p.seriesId,
      ),
    );
    return phaseSeries.filter((s) => ids.has(s.series_id));
  }, [phaseSeries, operation, percentile, yAxis, locale, variants]);
  let unavailableReason: string | undefined;
  if (drawable.length === 0 && phaseSeries.length > 0) {
    const components = phaseSeries.flatMap((item) =>
      item.points.map((point) => point.components[operation]),
    );
    if (!components.some(Boolean)) unavailableReason = t.noOperation(t.operation[operation]);
    else if (!components.some((c) => c && Number.isFinite(c.latency_us[percentile])))
      unavailableReason = t.noPercentile(percentile);
  }
  // Decode shared visibility against all original IDs. Changing the metric must
  // not reveal a hidden series when the only visible series lacks a measurement.
  const seriesKeys = useMemo(
    () => new Map(phaseSeries.map((item) => [item.series_id, epVisibilityKey(item)])),
    [phaseSeries],
  );
  const seriesAliases = useMemo(() => {
    const aliases = legacySeriesAliases(phaseSeries);
    // A previously shared case ID may now be unique and lose its pool prefix.
    for (const item of phaseSeries) {
      aliases.set(`${item.run_id}@${poolCaseKey(item)}`, [item.series_id]);
    }
    return aliases;
  }, [phaseSeries]);
  const rangeAliases = useMemo(() => legacyRangeAliases(phaseSeries), [phaseSeries]);
  const oldScope = `${phase}:${sku}:${backend}`;
  const scope = `${workload}:${oldScope}`;
  const legacyScope = workload === legacyModel ? oldScope : undefined;
  const [hiddenSeriesIds, setHiddenSeriesIds] = useCollectiveXVisibility('cx_hidden', seriesKeys, {
    scope,
    legacyScope,
    legacy: seriesAliases,
  });
  const activeSeries = useMemo(
    () => drawable.filter((item) => !hiddenSeriesIds.has(item.series_id)),
    [hiddenSeriesIds, drawable],
  );
  // The range and best views combine every library, so they only apply while Backend is All.
  const rangeView = view !== 'series' && backend === 'all';
  if (!rangeView && drawable.length > 0 && activeSeries.length === 0)
    unavailableReason = t.allHidden;
  // Built whenever Backend is All (not only in the range view), so legend-hidden bands survive a
  // visit to the series view.
  const rangeBands = useMemo(
    () =>
      backend === 'all'
        ? collectiveXRangeBands(phaseSeries, operation, percentile, yAxis, locale, variants)
        : [],
    [backend, locale, operation, percentile, phaseSeries, yAxis, variants],
  );
  const rangeKeys = useMemo(() => rangeBands.map((band) => band.id), [rangeBands]);
  const rangeIdentities = useMemo(
    () =>
      new Map(
        phaseSeries.map((item) => {
          const key = collectiveXRangeColorKey(item);
          return [`${item.run_id}:${key}`, key] as const;
        }),
      ),
    [phaseSeries],
  );
  const [hiddenRangeIds, setHiddenRangeIds] = useCollectiveXVisibility(
    'cx_range_hidden',
    rangeIdentities,
    { scope, legacyScope, legacy: legacyScope ? rangeAliases : undefined },
  );
  const shownRangeBands = useMemo(
    () => rangeBands.filter((band) => !hiddenRangeIds.has(band.id)),
    [hiddenRangeIds, rangeBands],
  );
  if (rangeView && rangeBands.length > 0 && shownRangeBands.length === 0)
    unavailableReason = t.allHidden;
  // A control change should not reassign the colors of configurations that remain.
  const colorKeys = useMemo(
    () => [
      ...new Set(combinedSeries.map(rangeView ? collectiveXRangeColorKey : collectiveXColorKey)),
    ],
    [combinedSeries, rangeView],
  );
  const { resolveColor, getCssColor } = useThemeColors({
    highContrast: false,
    activeKeys: colorKeys,
    hcKeys: colorKeys,
    hcVendorKeyFor: (key) => key.split('_')[0],
  });
  const colors = useMemo(
    () => Object.fromEntries(colorKeys.map((key) => [key, getCssColor(resolveColor(key, key))])),
    [colorKeys, getCssColor, resolveColor],
  );
  const restoreHighlight = () =>
    restoreCollectiveXSeries(mainChartRef.current, pinnedBandRef.current);
  const toggle = (id: string, hide = false) => {
    restoreHighlight();
    const options = hide ? { enabled: false } : {};
    const keys = rangeView ? rangeKeys : drawable.map((item) => item.series_id);
    const hidden = rangeView ? hiddenRangeIds : hiddenSeriesIds;
    const next = computeHiddenToggle(keys, hidden, id, hide);
    for (const key of hidden) if (!keys.includes(key)) next.add(key);
    if (rangeView) {
      setHiddenRangeIds(next);
      track('collectivex_range_toggled', { range: id, ...options });
    } else {
      setHiddenSeriesIds(next);
      track('collectivex_series_toggled', { series: id, ...options });
    }
  };
  const legend = useMemo(
    () => collectiveXLegend(drawable, locale, variants, rangeView ? rangeBands : undefined),
    [drawable, locale, variants, rangeView, rangeBands],
  );
  const legendSources = new Map(
    rangeView
      ? rangeBands.map((band) => [band.id, { key: band.colorKey, index: band.runIndex }] as const)
      : phaseSeries.map(
          (s) => [s.series_id, { key: collectiveXColorKey(s), index: s.run_index }] as const,
        ),
  );
  const legendItems = legend.items.map((item) => {
    const source = legendSources.get(item.name)!;
    return {
      ...item,
      color: colors[source.key] ?? 'var(--muted-foreground)',
      forceLineSwatch: true,
      lineDasharray: seriesDash(colorKeys, source.key, source.index),
      isActive: !(rangeView ? hiddenRangeIds : hiddenSeriesIds).has(item.name),
      onClick: toggle,
    };
  });
  const handleRefresh = useCallback(async () => {
    track('collectivex_data_refreshed');
    const next = await runsQuery.refetch();
    if (next.error) return;
    // A changed id already starts its own request through the query key.
    if (requestedId && latestId(next.data?.runs ?? []) === requestedId) void runQuery?.refetch();
    void invalidateChangelog();
  }, [invalidateChangelog, requestedId, runQuery, runsQuery]);

  let status: React.ReactNode;
  if (
    runsQuery.isLoading ||
    (!singleDataset && requestedId && !runsQuery.error && !runQuery?.error)
  ) {
    status = (
      <div
        role="status"
        data-testid={requestedId ? 'collectivex-selected-runs-loading' : 'collectivex-loading'}
        className="flex items-center gap-2"
      >
        <Loader2 className="size-5 animate-spin" />
        {requestedId ? t.loading : t.loadingRuns}
      </div>
    );
  } else if (!runsQuery.data || (runsQuery.error && !singleDataset)) {
    status = (
      <div
        className="flex flex-wrap items-center justify-between gap-2"
        role="alert"
        data-testid="collectivex-error"
      >
        <div>
          <Heading level="card">{t.unavailable}</Heading>
          <p className="text-sm text-destructive">{t.loadError}</p>
        </div>
        <div className="flex flex-wrap items-end gap-3">
          <div className="min-w-32">
            <SelectControl
              label={t.version}
              testId="collectivex-error-version-select"
              value={version}
              options={versionOptions}
              onChange={(value) => {
                setVersionKey(String(value));
                track('collectivex_version_changed', { version: value });
              }}
            />
          </div>
          <Button variant="outline" onClick={handleRefresh}>
            <RefreshCw className="size-4" />
            {t.retry}
          </Button>
        </div>
      </div>
    );
  } else if (!requestedId) {
    status = (
      <EmptyState bare role="status" data-testid="collectivex-no-runs-selected">
        {t.selectRuns}
      </EmptyState>
    );
  } else if (!singleDataset) {
    status = (
      <div
        role="alert"
        data-testid="collectivex-selected-runs-error"
        className="flex flex-wrap items-center gap-3"
      >
        <p className="text-sm text-destructive">{t.selectedRunsFailed}</p>
        <Button variant="outline" onClick={handleRefresh} disabled={isFetching}>
          {t.retry}
        </Button>
      </div>
    );
  } else if (controls.invalidFilters.length > 0) {
    status = (
      <div role="alert" className="flex flex-wrap items-center gap-3">
        <p className="text-sm text-destructive">{t.invalidFilters}</p>
        {controls.invalidFilters.map((key) => (
          <code className="break-all text-sm" key={key}>
            {params
              .getAll(key)
              .map((value) => `${key}=${value}`)
              .join(' & ')}
          </code>
        ))}
        <Button
          variant="outline"
          onClick={() => {
            const clean = new URLSearchParams(params);
            for (const key of controls.invalidFilters) clean.delete(key);
            // Removing the only legacy control must not switch models.
            if (
              workload &&
              workload !== 'unknown' &&
              !params.has('cx_workload') &&
              !hasDashboardControls(clean)
            ) {
              clean.set('cx_workload', workload);
            }
            replaceClientSearch(clean);
            track('collectivex_invalid_filters_removed', { filters: controls.invalidFilters });
          }}
        >
          {t.removeInvalid}
        </Button>
      </div>
    );
  }
  const missingModel = unavailableWorkload !== null;
  const sourceRepository = singleDataset?.run.source_repository ?? GITHUB_REPO_FULL;
  const modelSelect = workloads.length > 0 && (
    <SelectControl
      className="min-w-0 w-full"
      label={t.modelControl}
      testId="collectivex-model-select"
      value={workload ?? ''}
      placeholder={t.chooseModel}
      options={workloads.map((value) => ({
        value,
        label: collectiveXWorkloadLabel(value, locale),
      }))}
      onChange={(next) => {
        updateEpControl('cx_workload', next);
        track('collectivex_workload_changed', { workload: next });
      }}
    />
  );
  const missingNotice = missingModel && (
    <div role="alert" className="text-destructive">
      {t.unavailableModel(collectiveXWorkloadLabel(unavailableWorkload, locale) || 'cx_workload')}
      {workloads.length === 0 && (
        <Button
          variant="outline"
          size="xs"
          onClick={() => {
            const clean = new URLSearchParams(params);
            clean.delete('cx_workload');
            clean.delete('cx_hidden');
            clean.delete('cx_range_hidden');
            replaceClientSearch(clean);
            track('collectivex_workload_cleared');
          }}
        >
          {t.clearModel}
        </Button>
      )}
    </div>
  );
  const description = collectiveXSelectionDescription([...combinedSeries, ...coverage], locale);
  const swapResults = datasets.flatMap((dataset) => dataset.swap_blocks ?? []);
  const measuredCases =
    shownSuite === 'ep'
      ? coverage.filter((item) => item.outcome === 'success').length
      : swapResults.length;
  const requestedCases =
    shownSuite === 'ep'
      ? coverage.length
      : datasets.reduce((sum, dataset) => sum + (dataset.run.swap_requested_cases ?? 0), 0);
  const terminalCases =
    shownSuite === 'ep'
      ? coverage.filter((item) => item.points.every((point) => point.terminal_status !== 'pending'))
          .length
      : measuredCases;
  const seriesCount =
    shownSuite === 'ep'
      ? combinedSeries.length
      : swapResults.reduce(
          (n, result) =>
            n +
            new Set(
              result.points.map((p) => `${p.direction}:${p.layout}:${p.num_blocks}:${p.seed}`),
            ).size,
          0,
        );

  return (
    <section
      data-testid="collectivex-display"
      className="flex min-w-0 flex-col gap-4 [overflow-wrap:anywhere] [&_:focus-visible]:outline-solid [&_:focus-visible]:outline-2 [&_:focus-visible]:outline-foreground [&_[aria-pressed=true]]:border-b-current"
    >
      <Card>
        <div className="flex flex-col gap-4 lg:flex-row lg:items-start lg:justify-between">
          <div>
            <Heading as="h1" level="title">
              CollectiveX
            </Heading>
            <p data-testid="collectivex-description" className="mt-1 text-sm text-muted-foreground">
              {t.description}
            </p>
          </div>
          <div className="grid min-w-0 items-end gap-2 sm:grid-cols-[12rem_minmax(0,20rem)] lg:w-[32.5rem] lg:shrink-0">
            {singleDataset ? (
              <ControlGroup label={t.suiteControl}>
                <SegmentedToggle
                  value={shownSuite}
                  options={suiteOptions}
                  onValueChange={(next) => {
                    setSuite(next);
                    track('collectivex_suite_changed', { suite: next });
                  }}
                  ariaLabel={t.suiteAria}
                  role="group"
                  size="default"
                  className="flex w-full flex-nowrap [&>button]:grow"
                  testId="collectivex-suite-filter"
                />
              </ControlGroup>
            ) : (
              <div aria-hidden="true" className="h-18 md:h-[3.875rem]" />
            )}
            <div className="grid grid-cols-[1fr_1.4fr_1fr] items-end gap-1 sm:gap-2 max-sm:[&_svg]:hidden [&>*]:px-1!">
              {singleDataset ? (
                <>
                  <a
                    data-testid="collectivex-source-link"
                    href={`https://github.com/${sourceRepository}/tree/${singleDataset.run.source_sha}/collectivex`}
                    target="_blank"
                    rel="noopener noreferrer"
                    onClick={() =>
                      track('collectivex_source_opened', {
                        source_sha: singleDataset.run.source_sha,
                      })
                    }
                    className={buttonVariants({ variant: 'outline', size: 'xs' })}
                  >
                    {t.source} <ExternalLink />
                  </a>
                  <a
                    data-testid="collectivex-methodology-link"
                    href={`https://github.com/${sourceRepository}/blob/${singleDataset.run.source_sha}/collectivex/docs/${METHODOLOGY_DOC[shownSuite]}.md`}
                    target="_blank"
                    rel="noopener noreferrer"
                    onClick={() =>
                      track('collectivex_methodology_opened', {
                        source_sha: singleDataset.run.source_sha,
                      })
                    }
                    className={buttonVariants({ variant: 'outline', size: 'xs' })}
                  >
                    <BookOpen /> {t.methodology}
                  </a>
                </>
              ) : (
                <>
                  <span />
                  <span />
                </>
              )}
              <Button variant="outline" size="xs" onClick={handleRefresh} disabled={isFetching}>
                {isFetching ? <Loader2 className="animate-spin" /> : <RefreshCw />}
                {t.refresh}
              </Button>
            </div>
          </div>
        </div>
        <div className="mt-1 h-10 overflow-y-auto text-sm text-destructive sm:h-5" role="status">
          {refreshFailed ? t.refreshError : null}
          {!status && migrated?.unavailableSuite && (
            <span role="alert">
              {t.missingSuite(
                migrated.unavailableSuite === 'ep' ? 'EP' : 'swap_blocks',
                shownSuite === 'ep' ? 'EP' : 'swap_blocks',
              )}
            </span>
          )}
        </div>
        <dl className="grid grid-cols-2 gap-4 sm:grid-cols-3 [&_dd]:overflow-x-auto max-sm:[&_dd]:text-lg">
          <Stat size="lg" value={datasets.length > 0 ? seriesCount : '-'} label={t.seriesCount} />
          <Stat
            size="lg"
            value={datasets.length > 0 ? `${measuredCases}/${requestedCases}` : '-'}
            label={t.measuredCases}
          />
          <Stat
            size="lg"
            value={datasets.length > 0 ? `${terminalCases}/${requestedCases}` : '-'}
            label={t.terminalCases}
          />
        </dl>
      </Card>

      {status ? (
        <>
          <FilterCard
            context={
              <div className="col-span-full max-h-38 overflow-y-auto sm:max-h-20">{status}</div>
            }
            disabled
          >
            {Array.from({ length: 10 }, (_, i) => (
              <div key={i} aria-hidden="true" className="h-10 self-end rounded-md bg-muted/30" />
            ))}
          </FilterCard>
          <ChartPlaceholder />
        </>
      ) : shownSuite === 'swap' ? (
        <CollectiveXSwapSection
          recovery={
            missingModel && (
              <>
                {modelSelect}
                <div className="h-18 overflow-y-auto text-sm">{missingNotice}</div>
              </>
            )
          }
          datasets={datasets}
          runIndexById={selectedRunIndexById}
          expanded={swapExpanded}
          onExpandedChange={setSwapExpanded}
        />
      ) : (
        <>
          <FilterCard
            testId="collectivex-chart-filters"
            disabled={missingModel}
            context={
              <>
                {modelSelect}
                <div className="h-18 min-w-0 overflow-y-auto text-sm text-muted-foreground [overflow-wrap:anywhere] sm:h-20">
                  {missingModel ? (
                    missingNotice
                  ) : (
                    <>
                      {notice && (
                        <p role="status" data-testid="collectivex-legacy-notice">
                          {notice[locale]}
                        </p>
                      )}
                      {description && (
                        <p data-testid="collectivex-workload-description">{description}</p>
                      )}
                    </>
                  )}
                </div>
              </>
            }
          >
            <SelectControl
              label={t.epControl}
              testId="collectivex-ep-select"
              value={String(epSize)}
              missingLabel={params.has('cx_ep') ? `EP${epSize}` : t.unavailableValue}
              disabled={availableEpSizes.length === 0}
              options={degrees.map((value) => ({
                disabled: !availableEpSizes.includes(value),
                value: String(value),
                label: `EP${value}`,
              }))}
              onChange={(value) => {
                updateEpControl('cx_ep', value);
                track('collectivex_ep_changed', { ep: Number(value) });
              }}
            />
            <SelectControl
              label={t.operationControl}
              testId="collectivex-operation-select"
              value={operation}
              options={operationOptions}
              onChange={(next) => {
                setOperation(next);
                track('collectivex_operation_changed', { operation: next });
              }}
            />
            <ControlGroup label={t.phaseControl}>
              <SegmentedToggle
                value={phase}
                options={phaseOptions}
                onValueChange={(next) => {
                  updateEpControl('cx_phase', next);
                  track('collectivex_phase_changed', { phase: next });
                }}
                ariaLabel={t.phaseAria}
                role="group"
                size="default"
                className="grid w-full grid-cols-2"
                testId="collectivex-phase-toggle"
              />
            </ControlGroup>
            <ControlGroup label={t.modeControl} htmlFor="collectivex-mode-select">
              <MultiSelect
                disabled={modeDisabled}
                placeholder={t.unavailableValue}
                triggerId="collectivex-mode-select"
                triggerTestId="collectivex-mode-select"
                ariaLabel={t.modeAria}
                options={modeOptions}
                value={CX_CHOICES.cx_mode.filter((mode) => modes.includes(mode))}
                selectionSeparator={locale === 'zh' ? '、' : ', '}
                plainSummary={
                  availableModes.length > 1 && modes.length === availableModes.length
                    ? t.all
                    : undefined
                }
                contentClassName="[&_[role=option]:focus-visible]:-outline-offset-2"
                onChange={(values) => {
                  const next = values as CollectiveXMode[];
                  if (
                    modes.some((mode) => availableModes.includes(mode)) &&
                    !next.some((mode) => availableModes.includes(mode))
                  )
                    return;
                  if (
                    availableModes.length <= 1 &&
                    next.every((mode) => availableModes.includes(mode))
                  ) {
                    // The trigger is about to become disabled, so return focus to the next filter.
                    requestAnimationFrame(() =>
                      document
                        .querySelector<HTMLElement>(
                          '[data-testid="collectivex-precision-toggle"] button:enabled, [data-testid="collectivex-percentile-toggle"] button:enabled',
                        )
                        ?.focus({ preventScroll: true }),
                    );
                  }
                  // Removing the only (unavailable) mode restores the available modes.
                  updateEpControl('cx_mode', next.length === 1 ? next[0] : 'all');
                  track('collectivex_mode_changed', { modes: next });
                }}
                minSelections={modes.some((mode) => availableModes.includes(mode)) ? 1 : 0}
                showClearAll={false}
                plainSelectedText
                searchable={false}
              />
            </ControlGroup>
            <ControlGroup label={t.precisionControl}>
              <SegmentedToggle
                value={precision}
                options={precisionOptions}
                onValueChange={(next) => {
                  updateEpControl('cx_precision', next);
                  track('collectivex_precision_changed', { precision: next });
                }}
                ariaLabel={t.precisionAria}
                role="group"
                size="default"
                className="grid w-full grid-cols-2"
                testId="collectivex-precision-toggle"
              />
            </ControlGroup>
            <ControlGroup label={t.latencyPercentile}>
              <SegmentedToggle
                value={percentile}
                options={PERCENTILE_OPTIONS}
                onValueChange={(next) => {
                  setPercentile(next);
                  track('collectivex_percentile_changed', { percentile: next });
                }}
                ariaLabel={t.percentileAria}
                role="group"
                size="default"
                className="grid w-full grid-cols-4"
                testId="collectivex-percentile-toggle"
                buttonClassName="px-1.5"
              />
            </ControlGroup>
            <SelectControl
              label={t.sku}
              testId="collectivex-sku-select"
              value={sku}
              missingLabel={
                sku === normalizeCollectiveXSku(sku)
                  ? t.missing(collectiveXSkuLabel(sku))
                  : t.invalidSku
              }
              options={selectOptions(['all', ...skus], skuOptions, t.all, collectiveXSkuLabel)}
              onChange={(next) => {
                updateEpControl('cx_sku', next);
                track('collectivex_sku_changed', { gpu: next });
              }}
            />
            <SelectControl
              label={t.backend}
              testId="collectivex-backend-select"
              value={backend}
              missingLabel={t.missing(collectiveXBackendLabel(backend))}
              options={selectOptions(
                ['all', ...backends],
                backendOptions,
                t.all,
                collectiveXBackendLabel,
              )}
              onChange={(next) => {
                updateEpControl('cx_backend', next);
                track('collectivex_backend_changed', { backend: next });
              }}
            />
            <SelectControl
              label={t.viewControl}
              testId="collectivex-view-select"
              value={backend === 'all' ? view : 'series'}
              disabled={backend !== 'all'}
              options={[
                { value: 'series', label: t.viewSeries },
                { value: 'range', label: t.viewRange },
                { value: 'best', label: t.viewBest },
              ]}
              onChange={(next) => {
                setView(next);
                track('collectivex_view_changed', { view: next });
              }}
            />
            <SelectControl
              label={t.yAxisControl}
              testId="collectivex-y-axis-select"
              value={yAxis}
              onChange={(next) => {
                setYAxis(next);
                track('collectivex_y_axis_changed', { y_axis: next });
              }}
              options={[
                { value: 'latency', label: t.metric.latency },
                {
                  value: 'tokens-per-second',
                  label: t.metric['tokens-per-second'],
                  disabled: operation !== 'roundtrip',
                },
                { value: 'activation-rate', label: t.metric['activation-rate'] },
                { value: 'payload-rate', label: t.metric['payload-rate'] },
              ]}
            />
          </FilterCard>
          {missingModel ? (
            <ChartPlaceholder />
          ) : (
            <Card ref={mainChartRef} data-testid="collectivex-main-chart" className={CHART_CARD}>
              <CollectiveXChart
                pinned={pinnedBandRef}
                emptyMessage={phaseSeries.length === 0 ? t.noSeries : undefined}
                unavailableReason={unavailableReason}
                chartId="collectivex-explorer"
                testId="collectivex-explorer-chart"
                series={activeSeries}
                matchedSeries={phaseSeries}
                coverage={coverage}
                variants={variants}
                ranges={rangeView ? shownRangeBands : undefined}
                rangeMode={view === 'best' ? 'best' : 'range'}
                colors={colors}
                colorKeys={colorKeys}
                phase={phase}
                precision={precision}
                operation={operation}
                percentile={percentile}
                yAxis={yAxis}
                caption={
                  <div className={CAPTION}>
                    {phaseSeries.length > 0 && (
                      <>
                        <Heading level="card">
                          {t.operation[operation]} · {t.phase[phase]} ·{' '}
                          {yAxis === 'latency' ? percentile : t.atLatency(percentile)}
                        </Heading>
                        <p className="text-sm text-muted-foreground">{t.metric[yAxis]}</p>
                      </>
                    )}
                    {legend.caption && (
                      <p
                        data-testid="collectivex-legend-caption"
                        className="text-xs text-muted-foreground [overflow-wrap:anywhere]"
                      >
                        {legend.caption}
                      </p>
                    )}
                  </div>
                }
                legendElement={
                  <ChartLegend
                    variant="sidebar"
                    disableActiveSort
                    legendItems={legendItems}
                    onItemHover={(id) => {
                      isolateCollectiveXSeries(mainChartRef.current, id);
                    }}
                    onItemHoverEnd={restoreHighlight}
                    onItemRemove={(id) => toggle(id, true)}
                    isLegendExpanded={legendExpanded}
                    onExpandedChange={(expanded) => {
                      setLegendExpanded(expanded);
                      track('collectivex_legend_expanded', { enabled: expanded });
                    }}
                    reset={{
                      id: 'collectivex-reset-filter',
                      disabled: rangeView
                        ? hiddenRangeIds.size === 0
                        : activeSeries.length >= drawable.length,
                      onClick: () => {
                        restoreHighlight();
                        if (rangeView) setHiddenRangeIds(new Set());
                        else setHiddenSeriesIds(new Set());
                        track('collectivex_series_filter_reset');
                      },
                    }}
                  />
                }
              />
              <div className={NOTES}>
                {drawable.length > 0 && rangeView && (
                  <p
                    className="mt-2 text-xs text-muted-foreground"
                    data-testid="collectivex-range-note"
                  >
                    {view === 'best' ? t.bestNote : t.rangeNote}
                  </p>
                )}
                {drawable.some((item) => item.maturity === 'candidate') && (
                  <p
                    className="mt-2 text-xs text-muted-foreground"
                    data-testid="collectivex-candidate-note"
                  >
                    {t.candidateNote}
                  </p>
                )}
                {drawable.length > 0 && yAxis === 'activation-rate' && (
                  <p className="mt-2 text-xs text-muted-foreground">{t.payloadNote}</p>
                )}
                {drawable.length > 0 && yAxis === 'payload-rate' && (
                  <p className="mt-2 text-xs text-muted-foreground">
                    {t.payloadBandwidthNote}
                    {!rangeView && (locale === 'zh' ? '' : ' ') + t.fitNote}
                  </p>
                )}
              </div>
            </Card>
          )}
        </>
      )}
      {((!missingModel && !status) || (runsQuery.data && !requestedId)) && (
        <CollectiveXSupportMatrices series={combinedSeries} workload={workload} />
      )}
      {(unavailableWorkload === null || workloads.length === 0) && !status && (
        <CollectiveXChangelog version={version} workload={workload} />
      )}
    </section>
  );
}

function SelectControl<T extends string | number>({
  label,
  testId,
  value,
  options,
  onChange,
  placeholder,
  missingLabel,
  disabled,
  className,
}: {
  label: string;
  testId: string;
  value: T;
  options: SelectOption<T>[];
  onChange: (value: T) => void;
  placeholder?: string;
  missingLabel?: string;
  disabled?: boolean;
  className?: string;
}) {
  return (
    <div className={`min-w-0 ${className ?? ''}`}>
      <ControlGroup label={label} htmlFor={testId}>
        <Select
          disabled={disabled || options.length === 0}
          value={String(value)}
          onValueChange={(next) => {
            const match = options.find((item) => String(item.value) === next);
            if (match && !match.disabled) onChange(match.value);
          }}
        >
          <SelectTrigger
            id={testId}
            data-testid={testId}
            className="min-w-0 w-full [&_[data-slot=select-value]]:min-w-0"
          >
            <SelectValue placeholder={placeholder}>
              {options.some((option) => option.value === value && !option.disabled)
                ? undefined
                : missingLabel}
            </SelectValue>
          </SelectTrigger>
          <SelectContent
            aria-label={label}
            className="max-w-[calc(100vw-2rem)] [overflow-wrap:anywhere]"
          >
            {options.map((item) => (
              <SelectItem
                key={String(item.value)}
                value={String(item.value)}
                disabled={item.disabled}
                className="data-highlighted:bg-accent data-highlighted:outline-2 data-highlighted:-outline-offset-2 data-highlighted:outline-foreground"
              >
                {item.label}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
      </ControlGroup>
    </div>
  );
}
