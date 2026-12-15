'use client';

import { BookOpen, ExternalLink, Loader2, RefreshCw } from 'lucide-react';
import { useCallback, useMemo, useRef, useState } from 'react';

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
import { useCollectiveXRunDatasets, useCollectiveXRuns } from '@/hooks/api/use-collectivex';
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
  collectiveXRangeBands,
  collectiveXRangeColorKey,
  collectiveXRunDasharray,
  collectiveXSeriesForRun,
  collectiveXTopologyLabel,
  collectiveXWorkloadDescription,
  collectiveXWorkloadData,
  collectiveXWorkloadLabel,
  collectiveXWorkloads,
  normalizeCollectiveXSku,
  seriesMatchesSelection,
  type CollectiveXSeriesSelection,
} from './data';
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
  type CollectiveXRunSeries,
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

const PERCENTILE_OPTIONS: SegmentedToggleOption<CollectiveXPercentile>[] = [
  { value: 'p50', label: 'p50' },
  { value: 'p90', label: 'p90' },
  { value: 'p95', label: 'p95' },
  { value: 'p99', label: 'p99' },
];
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
  const [suite, setSuite] = useChartChoice<CollectiveXSuite>('cx_suite', ['ep', 'swap']);
  const runsQuery = useCollectiveXRuns(version);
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
  const workloads = useMemo(() => collectiveXWorkloads(datasets), [datasets]);
  const [workload, setWorkload] = useChartChoice('cx_workload', workloads);
  const epDatasets = useMemo(
    () =>
      datasets.map((dataset) => ({
        run: dataset.run,
        ...collectiveXWorkloadData(dataset, workload),
      })),
    [datasets, workload],
  );
  const coverage = epDatasets.flatMap((dataset) => dataset.coverage);
  const combinedSeries = useMemo<CollectiveXRunSeries[]>(
    () =>
      epDatasets.flatMap((dataset) =>
        collectiveXSeriesForRun(
          dataset.series,
          dataset.run.run_id,
          selectedRunIndexById.get(dataset.run.run_id) ?? 0,
        ),
      ),
    [epDatasets, selectedRunIndexById],
  );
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
  const [selectedOperation, setOperation] = useChartChoice<CollectiveXOperation>('cx_operation', [
    'pair_period',
    'dispatch',
    'stage',
    'combine',
    'roundtrip',
  ]);
  const [percentile, setPercentile] = useChartChoice(
    'cx_percentile',
    PERCENTILE_OPTIONS.map(({ value }) => value),
  );
  const [selectedYAxis, setYAxis] = useChartChoice<CollectiveXYAxis>('cx_axis', [
    'latency',
    'tokens-per-second',
    'activation-rate',
    'payload-rate',
  ]);
  const [view, setView] = useChartChoice('cx_view', ['range', 'series', 'best'] as const);
  const [legendExpanded, setLegendExpanded] = useState(true);
  const mainChartRef = useRef<HTMLDivElement | null>(null);
  // The band a pinned point focused before a legend hover took over the highlight.
  const pinnedBandRef = useRef<string | null>(null);
  // Results older than the chained family carry no pair period: fall back to the round trip.
  const hasPairPeriod = useMemo(
    () =>
      combinedSeries.some((item) =>
        item.points.some((point) => point.components.pair_period !== null),
      ),
    [combinedSeries],
  );
  // Derived, not an effect: a run without a pair period never renders the empty headline.
  const operation: CollectiveXOperation =
    selectedOperation === 'pair_period' && !hasPairPeriod ? 'roundtrip' : selectedOperation;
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

  const availableEpSizes = useMemo(
    () => [...new Set(combinedSeries.map((item) => item.system.ep_size))].toSorted((a, b) => a - b),
    [combinedSeries],
  );
  const [epKey, setEpKey] = useChartChoice('cx_ep', ['8', ...availableEpSizes.map(String)]);
  const epSize = availableEpSizes.includes(Number(epKey))
    ? Number(epKey)
    : (availableEpSizes[0] ?? 8);
  const availablePhases = useMemo(
    () =>
      [
        ...new Set(
          combinedSeries.filter((item) => item.system.ep_size === epSize).map((item) => item.phase),
        ),
      ].toSorted((left, right) =>
        left === right ? 0 : left === 'decode' ? -1 : right === 'decode' ? 1 : 0,
      ),
    [combinedSeries, epSize],
  );
  const phaseOptions: SegmentedToggleOption<CollectiveXPhase>[] = availablePhases.map((value) => ({
    value,
    label: t.phase[value],
  }));
  const [phase, setPhase] = useChartChoice<CollectiveXPhase>(
    'cx_phase',
    availablePhases.length > 0 ? availablePhases : ['decode'],
  );
  const availableModes = useMemo(
    () =>
      [
        ...new Set(
          combinedSeries
            .filter((item) => item.system.ep_size === epSize && item.phase === phase)
            .map((item) => item.mode),
        ),
      ].toSorted((left, right) =>
        left === right ? 0 : left === 'normal' ? -1 : right === 'normal' ? 1 : 0,
      ),
    [combinedSeries, epSize, phase],
  );
  const modeOptions = availableModes.map((value) => ({
    value,
    label: t.mode[value],
  }));
  const [modeChoice, setModeChoice] = useChartChoice<CollectiveXMode | 'all'>('cx_mode', [
    'all',
    ...availableModes,
  ]);
  const modes = useMemo<CollectiveXMode[]>(
    () => (modeChoice === 'all' ? availableModes : [modeChoice]),
    [modeChoice, availableModes],
  );
  const availablePrecisions = useMemo(
    () =>
      [
        ...new Set(
          combinedSeries
            .filter(
              (item) =>
                item.system.ep_size === epSize && item.phase === phase && modes.includes(item.mode),
            )
            .map((item) => item.precision),
        ),
      ].toSorted(),
    [combinedSeries, epSize, modes, phase],
  );
  const precisionOptions: SegmentedToggleOption<CollectiveXPrecision>[] = availablePrecisions.map(
    (value) => ({ value, label: t.precision[value] }),
  );
  const [requestedPrecision, setPrecision] = useChartChoice<CollectiveXPrecision>('cx_precision', [
    'fp8',
    'bf16',
  ]);
  const precision = availablePrecisions.includes(requestedPrecision)
    ? requestedPrecision
    : (availablePrecisions[0] ?? 'fp8');
  const seriesSelection = useMemo<CollectiveXSeriesSelection>(
    () => ({ workload, epSize, phase, modes, precision }),
    [workload, epSize, modes, phase, precision],
  );
  const matchedSeries = useMemo(
    () => combinedSeries.filter((item) => seriesMatchesSelection(item, seriesSelection)),
    [combinedSeries, seriesSelection],
  );
  const skuOptions = useMemo(
    () => [
      'all',
      ...new Set(matchedSeries.map((item) => normalizeCollectiveXSku(item.system.sku))),
    ],
    [matchedSeries],
  );
  const [sku, setSku] = useChartChoice('cx_sku', skuOptions);
  const backendOptions = useMemo(
    () => [
      'all',
      ...new Set(
        matchedSeries
          .filter((item) => sku === 'all' || normalizeCollectiveXSku(item.system.sku) === sku)
          .map((item) => item.backend),
      ),
    ],
    [matchedSeries, sku],
  );
  const [backend, setBackend] = useChartChoice('cx_backend', backendOptions);
  const phaseSeries = useMemo(
    () =>
      matchedSeries.filter(
        (item) =>
          (sku === 'all' || normalizeCollectiveXSku(item.system.sku) === sku) &&
          (backend === 'all' || item.backend === backend),
      ),
    [backend, matchedSeries, sku],
  );
  const seriesKeys = useMemo(() => phaseSeries.map((item) => item.series_id), [phaseSeries]);
  const scope = `${workload}:${phase}:${sku}:${backend}`;
  const [hiddenSeriesIds, setHiddenSeriesIds] = useChartSeriesParam('cx_hidden', seriesKeys, scope);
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
        ? collectiveXRangeBands(phaseSeries, operation, percentile, yAxis, locale)
        : [],
    [backend, locale, operation, percentile, phaseSeries, yAxis],
  );
  const rangeKeys = useMemo(() => rangeBands.map((band) => band.id), [rangeBands]);
  const [hiddenRangeIds, setHiddenRangeIds] = useChartSeriesParam(
    'cx_range_hidden',
    rangeKeys,
    scope,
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
        label: collectiveXLegendLabel(item, locale),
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
  }, [runQueries, runsQuery]);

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
  const singleDataset = datasets.length === 1 ? datasets[0] : null;
  const sourceRepository = singleDataset?.run.source_repository ?? GITHUB_REPO_FULL;
  // Offer only the suites the shown run carries; EP leads and is the default. A run with no
  // other suite still offers EP, so its empty state stays reachable.
  const hasSwap = datasets.some((dataset) => dataset.swap_blocks?.length);
  const suiteOptions: SegmentedToggleOption<CollectiveXSuite>[] = [
    ...(datasets.some((dataset) => dataset.series.length > 0) || !hasSwap
      ? [{ value: 'ep' as const, label: 'EP' }]
      : []),
    // swap_blocks is a vLLM function name, so it reads as code.
    ...(hasSwap ? [{ value: 'swap' as const, label: 'swap_blocks', className: 'font-mono' }] : []),
  ];
  const shownSuite = suiteOptions.some((option) => option.value === suite)
    ? suite
    : suiteOptions[0].value;
  const model = combinedSeries[0] ?? coverage[0];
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
          {shownSuite === 'swap' && (
            <CollectiveXSwapSection datasets={datasets} runIndexById={selectedRunIndexById} />
          )}
          {shownSuite === 'ep' && (
            <>
              {phaseSeries.length === 0 && (
                <EmptyState data-testid="collectivex-empty-state">{t.noSeries}</EmptyState>
              )}
              <Card className="relative z-10 py-4 md:py-5" data-testid="collectivex-chart-filters">
                <ControlPanel
                  legend={t.chartControlsHeading}
                  className="gap-x-5 gap-y-3 sm:grid-cols-2 lg:grid-cols-4 xl:grid-cols-6"
                >
                  {model && (
                    <div className="col-span-full flex min-w-0 flex-wrap items-end gap-x-5 gap-y-1.5">
                      <SelectControl
                        className="w-full sm:w-52"
                        label={t.modelControl}
                        testId="collectivex-model-select"
                        value={workload}
                        options={workloads.map((value) => ({
                          value,
                          label: collectiveXWorkloadLabel(value, locale),
                        }))}
                        onChange={(next) => {
                          setWorkload(next);
                          track('collectivex_workload_changed', { workload: next });
                        }}
                      />
                      <p
                        data-testid="collectivex-workload-description"
                        className="py-1.5 text-sm text-muted-foreground"
                      >
                        {collectiveXWorkloadDescription(model, locale)}
                      </p>
                    </div>
                  )}
                  <SelectControl
                    label={t.epControl}
                    testId="collectivex-ep-select"
                    value={String(epSize)}
                    options={availableEpSizes.map((value) => ({
                      value: String(value),
                      label: `EP${value}`,
                    }))}
                    onChange={(value) => {
                      setEpKey(value);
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
                        setPhase(next);
                        track('collectivex_phase_changed', { phase: next });
                      }}
                      ariaLabel={t.phaseAria}
                      testId="collectivex-phase-toggle"
                    />
                  </ControlGroup>
                  {availableModes.length > 1 && (
                    <ControlGroup label={t.modeControl} htmlFor="collectivex-mode-select">
                      <MultiSelect
                        triggerId="collectivex-mode-select"
                        triggerTestId="collectivex-mode-select"
                        ariaLabel={t.modeAria}
                        options={modeOptions}
                        value={modes}
                        onChange={(values) => {
                          const next = values as CollectiveXMode[];
                          if (next.length === 0) return;
                          setModeChoice(next.length > 1 ? 'all' : next[0]);
                          track('collectivex_mode_changed', { modes: next });
                        }}
                        minSelections={1}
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
                        setPrecision(next);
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
                    options={selectOptions(skuOptions, t.all, (value) => value.toUpperCase())}
                    onChange={(next) => {
                      setSku(next);
                      track('collectivex_sku_changed', { gpu: next });
                    }}
                  />
                  <SelectControl
                    label={t.backend}
                    testId="collectivex-backend-select"
                    value={backend}
                    options={selectOptions(backendOptions, t.all, collectiveXBackendLabel)}
                    onChange={(next) => {
                      setBackend(next);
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
      <CollectiveXSupportMatrices series={combinedSeries} workload={workload ?? null} />
      <CollectiveXChangelog version={version} />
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
  className,
}: {
  label: string;
  testId: string;
  value: T;
  options: SelectOption<T>[];
  onChange: (value: T) => void;
  placeholder?: string;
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
            <SelectValue placeholder={placeholder} />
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
