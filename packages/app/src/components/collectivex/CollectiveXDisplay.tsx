'use client';

import { BookOpen, ExternalLink, Loader2, RefreshCw } from 'lucide-react';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';

import { GITHUB_REPO_FULL } from '@semianalysisai/inferencex-constants';

import { Button, buttonVariants } from '@/components/ui/button';
import { MultiSelect } from '@/components/ui/multi-select';
import { Card } from '@/components/ui/card';
import { ControlPanel } from '@/components/ui/control-panel';
import { EmptyState } from '@/components/ui/empty-state';
import { Heading } from '@/components/ui/heading';
import ChartLegend from '@/components/ui/chart-legend';
import { Label } from '@/components/ui/label';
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
  useCollectiveXRunDatasets,
  useCollectiveXRuns,
  useInvalidateCollectiveXChangelog,
} from '@/hooks/api/use-collectivex';
import { useClientSearchParams } from '@/hooks/useClientSearch';
import { replaceClientSearch } from '@/lib/routing/client-navigation';
import { useChartChoice } from '@/hooks/useChartChoice';
import { useThemeColors } from '@/hooks/useThemeColors';
import { track } from '@/lib/analytics/analytics';
import { useChartSeriesParam } from '@/hooks/useChartSeriesParam';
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
  collectiveXLegendLabel,
  collectiveXSelectionDescription,
  legacyRangeAliases,
  legacySeriesAliases,
  collectiveXRangeBands,
  collectiveXRangeColorKey,
  collectiveXRunDasharray,
  collectiveXTopologyLabel,
  collectiveXWorkloadLabel,
  workloadsWithVariants,
} from './data';
import { useCollectiveXChoice } from './use-collectivex-choice';
import {
  CX_CHOICES,
  changeEpControl,
  dashboardEpControls,
  epOperation,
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
    operation: {
      dispatch: 'Dispatch',
      stage: 'Stage',
      combine: 'Combine',
      roundtrip: 'Round trip (fresh entry)',
      pair_period: 'Pair period (headline)',
    },
    operationHeading: {
      dispatch: 'Dispatch',
      stage: 'Stage',
      combine: 'Combine',
      roundtrip: 'Round trip (fresh entry)',
      pair_period: 'Pair period (chained)',
    },
    phase: { decode: 'Decode', prefill: 'Prefill' },
    phaseValue: { decode: 'decode', prefill: 'prefill' },
    mode: { normal: 'Normal', 'low-latency': 'Low-latency' },
    precision: { bf16: 'BF16', fp8: 'FP8' },
    yAxis: {
      latency: 'Latency',
      'tokens-per-second': 'Token rate at selected latency percentile',
      'activation-rate': 'Activation-data rate at selected latency percentile',
      'payload-rate': 'Payload bandwidth at selected latency percentile (per chip)',
    },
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
    selectedRunsFailed: 'One or more selected runs failed to load',
    runControl: 'Run',
    loadRuns: 'Load runs',
    loadingRuns: 'Loading runs…',
    latestPublished: 'Latest run',
    modelControl: 'Model',
    invalidFilters: 'Invalid filter values in this link',
    removeInvalid: 'Remove invalid filters',
    unavailableModel: (model: string) => `${model} is unavailable in this run.`,
    chooseModel: 'Choose a model',
    epControl: 'EP degree',
    operationControl: 'Operation',
    phaseControl: 'Phase',
    phaseAria: 'CollectiveX phase',
    modeControl: 'Kernel mode',
    modeAria: 'CollectiveX kernel mode',
    precisionControl: 'Precision',
    precisionAria: 'CollectiveX precision',
    latencyPercentile: 'Latency percentile',
    percentileAria: 'CollectiveX percentile',
    sku: 'SKU',
    backend: 'Backend',
    viewControl: 'View',
    viewSeries: 'Series',
    viewRange: 'Range by SKU',
    viewBest: 'Best by SKU',
    bestNote:
      'Each line is the best value (lowest latency, highest rate) across every library and selected mode at that token count; the tooltip names the winner.',
    rangeNote:
      'Each band spans the lowest to the highest value across every library and selected mode at that token count; the line is their median.',
    yAxisControl: 'Y axis',
    tokenRateOption: 'Token rate',
    activationRateOption: 'Activation rate',
    payloadRateOption: 'Payload BW / chip',
    noSeries: 'No measured series match these filters',
    candidateNote:
      '† Candidate: the library supports this configuration, but no serving engine can select it today.',
    payloadNote:
      'Activation-data rate is derived at the selected latency percentile and is not physical link bandwidth.',
    payloadBandwidthNote:
      'Payload bandwidth is the full logical payload (incl. FP8 scale bytes) ÷ latency, per chip — a derived rate over logical bytes, not physical link bandwidth. The tooltip β/α is a least-squares fit of latency vs bytes across the ladder (β = per-chip bandwidth term, α = fixed overhead).',
    atLatency: (percentile: string) => `at ${percentile} latency`,
    chartControlsHeading: 'Chart Filters',
  },
  zh: {
    operation: {
      dispatch: '分发',
      stage: '中间处理',
      combine: '合并',
      roundtrip: '往返（单次）',
      pair_period: '成对周期（主指标）',
    },
    operationHeading: {
      dispatch: '分发',
      stage: '中间处理',
      combine: '合并',
      roundtrip: '往返（单次）',
      pair_period: '成对周期（连续）',
    },
    phase: { decode: '解码', prefill: '预填充' },
    phaseValue: { decode: '解码', prefill: '预填充' },
    precision: { bf16: 'BF16', fp8: 'FP8' },
    yAxis: {
      latency: '延迟',
      'tokens-per-second': '所选延迟分位点的 token 速率',
      'activation-rate': '所选延迟分位点的激活数据速率',
      'payload-rate': '所选延迟分位点的载荷带宽（每芯片）',
    },
    mode: { normal: '常规', 'low-latency': '低延迟' },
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
    version: '基准版本',
    suiteControl: '测试套件',
    suiteAria: '选择要显示的 CollectiveX 测试套件',
    selectRuns: '尚未保存任何 CollectiveX 结果',
    selectedRunsFailed: '至少一个所选运行加载失败',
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
      '每条线为该 token 数下所有集合通信库与所选模式中的最佳值（延迟最低、速率最高），提示框会标明最佳的集合通信库。',
    rangeNote: '每个色带覆盖该 token 数下所有集合通信库与所选模式的最低值到最高值，线为其中位数。',
    yAxisControl: 'Y 轴',
    tokenRateOption: 'Token 速率',
    activationRateOption: '激活数据速率',
    payloadRateOption: '每芯片载荷带宽',
    noSeries: '没有实测序列符合当前筛选条件',
    candidateNote: '† 候选：集合通信库支持该配置，但目前没有推理引擎可以选用。',
    payloadNote: '逻辑载荷速率按所选延迟分位点派生，不代表物理链路带宽。',
    payloadBandwidthNote:
      '载荷带宽为完整逻辑载荷（含 FP8 缩放字节）÷ 延迟（每芯片），是基于逻辑字节的派生速率，不代表物理链路带宽。工具提示中的 β/α 根据各 token 档位下的字节数与延迟做最小二乘拟合（β = 每芯片带宽项，α = 固定开销）。',
    atLatency: (percentile: string) => `${percentile} 延迟分位点`,
    chartControlsHeading: '图表筛选',
  },
} as const;

function ControlGroup({
  label,
  htmlFor,
  children,
}: {
  label: string;
  htmlFor?: string;
  children: React.ReactNode;
}) {
  return (
    <div className="min-w-0 space-y-1.5">
      <Label htmlFor={htmlFor}>{label}</Label>
      {children}
    </div>
  );
}

function selectOptions(
  values: string[],
  allLabel: string,
  format: (value: string) => string = (value) => value,
): SelectOption<string>[] {
  return values.map((value) => ({
    value,
    label: value === 'all' ? allLabel : format(value),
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
  const orderedVisibleRunIds = useMemo(() => {
    const runs = runsQuery.data?.runs ?? [];
    const latest = runs.find((run) => run.measured_cases > 0) ?? runs[0];
    return latest ? [latest.run_id] : [];
  }, [runsQuery.data]);
  const runQueries = useCollectiveXRunDatasets(version, orderedVisibleRunIds);
  const datasets = useMemo(
    () => runQueries.flatMap((query) => (query.data ? [query.data] : [])),
    [runQueries],
  );
  const selectedRunIndexById = useMemo(
    () => new Map(orderedVisibleRunIds.map((runId, index) => [runId, index])),
    [orderedVisibleRunIds],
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
  // Retain the notice through the URL migration, but only for that run and link.
  const [migration, setMigration] = useState<{
    runId: string;
    search: string;
    notice: NonNullable<typeof controls.legacyWorkloadNotice>;
  } | null>(null);
  useEffect(() => {
    // Repair links written by clients that received a pre-selector dataset.
    if (params.has('cx_workload', 'unknown')) {
      const clean = new URLSearchParams(params);
      clean.delete('cx_workload', 'unknown');
      replaceClientSearch(clean);
      return;
    }
    if (
      !workload ||
      workload === 'unknown' ||
      params.has('cx_workload') ||
      controls.invalidFilters.length > 0
    )
      return;
    const pinned = pinEpControls(datasets, params, controls);
    const notice = controls.legacyWorkloadNotice;
    setMigration(
      notice ? { runId: datasets[0].run.run_id, search: pinned.toString(), notice } : null,
    );
    replaceClientSearch(pinned);
  }, [controls, datasets, params, workload]);
  const updateEpControl = (key: EpControl, value: string) => {
    if (key === 'cx_workload') {
      setUnrecordedRun(value === 'unknown' ? datasets[0].run.run_id : null);
    }
    const next = changeEpControl(datasets, epParams, key, value);
    if (next.toString() !== params.toString()) replaceClientSearch(next);
  };
  const variants = useMemo(() => workloadsWithVariants(combinedSeries), [combinedSeries]);
  const coverage = epDatasets.flatMap((dataset) => dataset.coverage);
  const loadingRunIds = useMemo(
    () =>
      new Set(
        orderedVisibleRunIds.filter(
          (_runId, index) => runQueries[index]?.isLoading || runQueries[index]?.isFetching,
        ),
      ),
    [orderedVisibleRunIds, runQueries],
  );
  const selectedRunErrors = runQueries.filter((query) => query.error).length;
  const isFetching = runsQuery.isFetching || runQueries.some((query) => query.isFetching);
  const [selectedOperation, setOperation] = useCollectiveXChoice('cx_operation');
  const [percentile, setPercentile] = useCollectiveXChoice('cx_percentile');
  const [selectedYAxis, setYAxis] = useCollectiveXChoice('cx_axis');
  const [view, setView] = useCollectiveXChoice('cx_view');
  const [legendExpanded, setLegendExpanded] = useState(true);
  const mainChartRef = useRef<HTMLDivElement | null>(null);
  // The band a pinned point focused before a legend hover took over the highlight.
  const pinnedBandRef = useRef<string | null>(null);
  // Results older than the chained family carry no pair period: fall back to the round trip.
  // Derived, not an effect: a run without a pair period never renders the empty headline.
  const operation = epOperation(selectedOperation, hasPairPeriod);
  // Token rate exists for the round trip only, whichever way the operation was reached.
  const yAxis: CollectiveXYAxis =
    selectedYAxis === 'tokens-per-second' && operation !== 'roundtrip' ? 'latency' : selectedYAxis;
  const operationOptions: SelectOption<CollectiveXOperation>[] = [
    ...(hasPairPeriod ? [{ value: 'pair_period' as const, label: t.operation.pair_period }] : []),
    { value: 'dispatch', label: t.operation.dispatch },
    { value: 'stage', label: t.operation.stage },
    { value: 'combine', label: t.operation.combine },
    { value: 'roundtrip', label: t.operation.roundtrip },
  ];
  const versionOptions: SelectOption<CollectiveXVersion>[] = COLLECTIVEX_VERSIONS.map((value) => ({
    value,
    label: collectiveXVersionLabel(value),
  }));

  const phaseOptions: SegmentedToggleOption<CollectiveXPhase>[] = availablePhases.map((value) => ({
    value,
    label: t.phase[value],
  }));
  const modeOptions = [...new Set([...availableModes, ...modes])].map((value) => ({
    value,
    label: t.mode[value],
    disabled: !availableModes.includes(value),
  }));
  const precisionOptions: SegmentedToggleOption<CollectiveXPrecision>[] = availablePrecisions.map(
    (value) => ({ value, label: t.precision[value] }),
  );
  // Keep unmatched constraints visible without offering them as measured options.
  if (params.has('cx_phase') && !availablePhases.includes(phase)) {
    phaseOptions.push({ value: phase, label: t.phase[phase], disabled: true });
  }
  if (params.has('cx_precision') && !availablePrecisions.includes(precision)) {
    precisionOptions.push({ value: precision, label: t.precision[precision], disabled: true });
  }
  const seriesKeys = useMemo(() => phaseSeries.map((item) => item.series_id), [phaseSeries]);
  const oldScope = `${phase}:${sku}:${backend}`;
  const scope = `${workload}:${oldScope}`;
  const legacyScope = workload === legacyModel ? oldScope : undefined;
  const [hiddenSeriesIds, setHiddenSeriesIds] = useChartSeriesParam(
    'cx_hidden',
    seriesKeys,
    scope,
    legacyScope,
    legacySeriesAliases(phaseSeries),
  );
  const activeSeries = useMemo(
    () => phaseSeries.filter((item) => !hiddenSeriesIds.has(item.series_id)),
    [hiddenSeriesIds, phaseSeries],
  );
  // The range and best views combine every library, so they only apply while Backend is All.
  const rangeView = view !== 'series' && backend === 'all';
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
  const [hiddenRangeIds, setHiddenRangeIds] = useChartSeriesParam(
    'cx_range_hidden',
    rangeKeys,
    scope,
    legacyScope,
    legacyScope ? legacyRangeAliases(phaseSeries) : undefined,
  );
  const shownRangeBands = useMemo(
    () => rangeBands.filter((band) => !hiddenRangeIds.has(band.id)),
    [hiddenRangeIds, rangeBands],
  );
  const colorKeys = useMemo(
    () => [
      ...new Set([
        ...phaseSeries.map(collectiveXColorKey),
        ...(rangeView ? phaseSeries.map(collectiveXRangeColorKey) : []),
      ]),
    ],
    [phaseSeries, rangeView],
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
    if (rangeView) {
      setHiddenRangeIds(computeHiddenToggle(rangeKeys, hiddenRangeIds, id, hide));
      track('collectivex_range_toggled', { range: id, ...options });
    } else {
      setHiddenSeriesIds(computeHiddenToggle(seriesKeys, hiddenSeriesIds, id, hide));
      track('collectivex_series_toggled', { series: id, ...options });
    }
  };
  const legendItems = rangeView
    ? rangeBands.map((band) => ({
        name: band.id,
        label: band.label,
        color: colors[band.colorKey] ?? 'var(--muted-foreground)',
        lineDasharray: collectiveXRunDasharray(band.runIndex),
        isActive: !hiddenRangeIds.has(band.id),
        title: band.label,
        onClick: toggle,
      }))
    : phaseSeries.map((item) => ({
        name: item.series_id,
        label: collectiveXLegendLabel(item, locale, variants),
        color: colors[collectiveXColorKey(item)] ?? 'var(--muted-foreground)',
        lineDasharray: collectiveXRunDasharray(item.run_index),
        isActive: !hiddenSeriesIds.has(item.series_id),
        title: `EP${item.system.ep_size} · ${collectiveXTopologyLabel(item.system, locale)}`,
        onClick: toggle,
      }));
  const handleRefresh = useCallback(() => {
    track('collectivex_data_refreshed');
    void runsQuery.refetch();
    for (const query of runQueries) void query.refetch();
    void invalidateChangelog();
  }, [invalidateChangelog, runQueries, runsQuery]);

  if (runsQuery.isLoading) {
    return (
      <EmptyState data-testid="collectivex-loading" className="min-h-svh">
        <Loader2 className="mx-auto size-6 animate-spin" />
        <p className="mt-3">{t.loadingRuns}</p>
      </EmptyState>
    );
  }
  if (runsQuery.error || !runsQuery.data) {
    return (
      <Card data-testid="collectivex-error" className="border-destructive/30">
        <Heading as="h1" level="card">
          {t.unavailable}
        </Heading>
        <p className="mt-2 text-sm text-destructive">{t.loadError}</p>
        <div className="mt-4 flex flex-wrap items-end gap-3">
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
      </Card>
    );
  }
  if (controls.invalidFilters.length > 0) {
    return (
      <Card role="alert" className="flex flex-wrap items-center gap-3">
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
              !clean.has('cx_workload') &&
              ![...clean.keys()].some((key) => key.startsWith('cx_'))
            ) {
              clean.set('cx_workload', workload);
            }
            replaceClientSearch(clean);
            track('collectivex_invalid_filters_removed', { filters: controls.invalidFilters });
          }}
        >
          {t.removeInvalid}
        </Button>
      </Card>
    );
  }
  const singleDataset = datasets.length === 1 ? datasets[0] : null;
  const sourceRepository = singleDataset?.run.source_repository ?? GITHUB_REPO_FULL;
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
  const modelSelect = workloads.length > 0 && (
    <SelectControl
      className="w-full sm:w-52"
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
    <section data-testid="collectivex-display" className="flex flex-col gap-4">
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
          <div className="flex shrink-0 flex-wrap items-end gap-2">
            {datasets.length > 0 && (
              <ControlGroup label={t.suiteControl}>
                <SegmentedToggle
                  value={shownSuite}
                  options={suiteOptions}
                  onValueChange={(next) => {
                    setSuite(next);
                    track('collectivex_suite_changed', { suite: next });
                  }}
                  ariaLabel={t.suiteAria}
                  testId="collectivex-suite-filter"
                />
              </ControlGroup>
            )}
            {singleDataset && (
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
            )}
            <Button variant="outline" size="xs" onClick={handleRefresh} disabled={isFetching}>
              {isFetching ? <Loader2 className="animate-spin" /> : <RefreshCw />}
              {t.refresh}
            </Button>
          </div>
        </div>
        {(datasets.length > 0 || orderedVisibleRunIds.length > 0) && (
          <dl className="mt-5 grid grid-cols-2 gap-4 sm:grid-cols-3">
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
        )}
      </Card>

      {orderedVisibleRunIds.length === 0 && (
        <EmptyState data-testid="collectivex-no-runs-selected">{t.selectRuns}</EmptyState>
      )}
      {orderedVisibleRunIds.length > 0 && datasets.length === 0 && loadingRunIds.size > 0 && (
        <EmptyState data-testid="collectivex-selected-runs-loading" className="min-h-40">
          <Loader2 className="mx-auto size-6 animate-spin" />
          <p className="mt-3">{t.loading}</p>
        </EmptyState>
      )}
      {selectedRunErrors > 0 && (
        <Card data-testid="collectivex-selected-runs-error" className="border-destructive/30 py-4">
          <p className="text-sm text-destructive">{t.selectedRunsFailed}</p>
        </Card>
      )}

      {datasets.length > 0 && (
        <>
          {migration &&
            migration.runId === singleDataset?.run.run_id &&
            migration.search === params.toString() && (
              <p
                role="status"
                data-testid="collectivex-legacy-notice"
                className="text-sm text-muted-foreground"
              >
                {migration.notice[locale]}
              </p>
            )}
          {unavailableWorkload !== null && (
            <Card className="flex flex-wrap items-end gap-4">
              <p role="alert" className="text-sm text-destructive">
                {t.unavailableModel(
                  collectiveXWorkloadLabel(unavailableWorkload, locale) || 'cx_workload',
                )}
              </p>
              {modelSelect}
            </Card>
          )}
          {shownSuite === 'swap' && (
            <CollectiveXSwapSection datasets={datasets} runIndexById={selectedRunIndexById} />
          )}
          {shownSuite === 'ep' && unavailableWorkload === null && (
            <>
              {phaseSeries.length === 0 && (
                <EmptyState data-testid="collectivex-empty-state">{t.noSeries}</EmptyState>
              )}
              <Card className="relative z-10 py-4 md:py-5" data-testid="collectivex-chart-filters">
                <ControlPanel
                  legend={t.chartControlsHeading}
                  className="gap-x-5 gap-y-3 sm:grid-cols-2 lg:grid-cols-4 xl:grid-cols-6"
                >
                  {workload && (
                    <div className="col-span-full flex min-w-0 flex-wrap items-end gap-x-5 gap-y-1.5">
                      {modelSelect}
                      {description && (
                        <p
                          data-testid="collectivex-workload-description"
                          className="py-1.5 text-sm text-muted-foreground"
                        >
                          {description}
                        </p>
                      )}
                    </div>
                  )}
                  <SelectControl
                    label={t.epControl}
                    testId="collectivex-ep-select"
                    value={String(epSize)}
                    missingLabel={params.has('cx_ep') ? `EP${epSize}` : undefined}
                    options={availableEpSizes.map((value) => ({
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
                      if (next !== 'roundtrip' && yAxis === 'tokens-per-second')
                        setYAxis('latency');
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
                      testId="collectivex-phase-toggle"
                    />
                  </ControlGroup>
                  {(modeOptions.length > 1 || modeOptions.some((option) => option.disabled)) && (
                    <ControlGroup label={t.modeControl} htmlFor="collectivex-mode-select">
                      <MultiSelect
                        triggerId="collectivex-mode-select"
                        triggerTestId="collectivex-mode-select"
                        ariaLabel={t.modeAria}
                        options={modeOptions}
                        value={modes}
                        onChange={(values) => {
                          const next = values as CollectiveXMode[];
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
                  )}
                  <ControlGroup label={t.precisionControl}>
                    <SegmentedToggle
                      value={precision}
                      options={precisionOptions}
                      onValueChange={(next) => {
                        updateEpControl('cx_precision', next);
                        track('collectivex_precision_changed', { precision: next });
                      }}
                      ariaLabel={t.precisionAria}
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
                      testId="collectivex-percentile-toggle"
                      buttonClassName="px-1.5"
                    />
                  </ControlGroup>
                  <SelectControl
                    label={t.sku}
                    testId="collectivex-sku-select"
                    value={sku}
                    missingLabel={sku.toUpperCase()}
                    options={selectOptions(skuOptions, t.all, (value) => value.toUpperCase())}
                    onChange={(next) => {
                      updateEpControl('cx_sku', next);
                      track('collectivex_sku_changed', { gpu: next });
                    }}
                  />
                  <SelectControl
                    label={t.backend}
                    testId="collectivex-backend-select"
                    value={backend}
                    missingLabel={collectiveXBackendLabel(backend)}
                    options={selectOptions(backendOptions, t.all, collectiveXBackendLabel)}
                    onChange={(next) => {
                      updateEpControl('cx_backend', next);
                      track('collectivex_backend_changed', { backend: next });
                    }}
                  />
                  {backend === 'all' && (
                    <SelectControl
                      label={t.viewControl}
                      testId="collectivex-view-select"
                      value={view}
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
                  )}
                  <SelectControl
                    label={t.yAxisControl}
                    testId="collectivex-y-axis-select"
                    value={yAxis}
                    onChange={(next) => {
                      setYAxis(next);
                      track('collectivex_y_axis_changed', { y_axis: next });
                    }}
                    options={[
                      { value: 'latency', label: t.yAxis.latency },
                      ...(operation === 'roundtrip'
                        ? ([{ value: 'tokens-per-second', label: t.tokenRateOption }] as const)
                        : []),
                      { value: 'activation-rate', label: t.activationRateOption },
                      { value: 'payload-rate', label: t.payloadRateOption },
                    ]}
                  />
                </ControlPanel>
              </Card>
              <Card ref={mainChartRef} data-testid="collectivex-main-chart" className="relative">
                <CollectiveXChart
                  key={workload}
                  chartId="collectivex-explorer"
                  testId="collectivex-explorer-chart"
                  series={rangeView ? [] : activeSeries}
                  variants={variants}
                  ranges={rangeView ? shownRangeBands : undefined}
                  rangeMode={view === 'best' ? 'best' : 'range'}
                  colors={colors}
                  operation={operation}
                  percentile={percentile}
                  yAxis={yAxis}
                  caption={
                    <>
                      <Heading level="card">
                        {t.operationHeading[operation]} · {t.phaseValue[phase]} ·{' '}
                        {yAxis === 'latency' ? percentile : t.atLatency(percentile)}
                      </Heading>
                      <p className="text-sm text-muted-foreground">{t.yAxis[yAxis]}</p>
                    </>
                  }
                  legendElement={
                    <ChartLegend
                      variant="sidebar"
                      legendItems={legendItems}
                      onItemHover={(id) => {
                        pinnedBandRef.current = isolateCollectiveXSeries(mainChartRef.current, id);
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
                          : activeSeries.length >= phaseSeries.length,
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
                {rangeView && (
                  <p
                    className="mt-2 text-xs text-muted-foreground"
                    data-testid="collectivex-range-note"
                  >
                    {view === 'best' ? t.bestNote : t.rangeNote}
                  </p>
                )}
                {phaseSeries.some((item) => item.maturity === 'candidate') && (
                  <p
                    className="mt-2 text-xs text-muted-foreground"
                    data-testid="collectivex-candidate-note"
                  >
                    {t.candidateNote}
                  </p>
                )}
                {yAxis === 'activation-rate' && (
                  <p className="mt-2 text-xs text-muted-foreground">{t.payloadNote}</p>
                )}
                {yAxis === 'payload-rate' && (
                  <p className="mt-2 text-xs text-muted-foreground">{t.payloadBandwidthNote}</p>
                )}
              </Card>
            </>
          )}
        </>
      )}
      {unavailableWorkload === null && (
        <CollectiveXSupportMatrices series={combinedSeries} workload={workload} />
      )}
      {unavailableWorkload === null && datasets.length > 0 && (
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
  className,
}: {
  label: string;
  testId: string;
  value: T;
  options: SelectOption<T>[];
  onChange: (value: T) => void;
  placeholder?: string;
  missingLabel?: string;
  className?: string;
}) {
  return (
    <div className={className}>
      <ControlGroup label={label} htmlFor={testId}>
        <Select
          value={String(value)}
          onValueChange={(next) => {
            const match = options.find((item) => String(item.value) === next);
            if (match) onChange(match.value);
          }}
        >
          <SelectTrigger id={testId} data-testid={testId} className="min-w-0 w-full">
            <SelectValue placeholder={placeholder}>
              {options.some((option) => option.value === value) ? undefined : missingLabel}
            </SelectValue>
          </SelectTrigger>
          <SelectContent>
            {options.map((item) => (
              <SelectItem key={String(item.value)} value={String(item.value)}>
                {item.label}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
      </ControlGroup>
    </div>
  );
}
