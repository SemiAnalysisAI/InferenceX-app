'use client';

import { ArrowDown, BarChart3, ChevronDown, ChevronRight, Table2, TrendingUp } from 'lucide-react';
import dynamic from 'next/dynamic';
import {
  Activity,
  startTransition,
  Suspense,
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
  useSyncExternalStore,
  useTransition,
  type ReactNode,
} from 'react';
import { useLocale } from '@/lib/i18n/use-locale';
import { track } from '@/lib/analytics/analytics';
import { useDialogCloseTracking } from '@/lib/analytics/use-dialog-close-tracking';
import { getPrecisionLabel, type Precision } from '@/lib/catalog/data-mappings';
import { cn } from '@/lib/shared/utils';
import { buildShareUrl } from '@/lib/routing/url-state';
import { pushClientSearch, replaceClientSearch } from '@/lib/routing/client-navigation';
import { MOBILE_VIEWPORT_QUERY, useIsCoarsePointer, useMediaQuery } from '@/hooks/useMediaQuery';
import { useThemeColors } from '@/hooks/useThemeColors';
import { useStableValue } from '@/hooks/useStableValue';
import { overlayRunColor } from '@/lib/charts/overlay-run-style';
import { Button } from '@/components/ui/button';
import { ShareButton } from '@/components/ui/share-button';
import { ChartCardSkeleton, Skeleton } from '@/components/ui/skeleton';
import { Card } from '@/components/ui/card';
import { ChartSection } from '@/components/ui/chart-section';
import { Dialog, DialogContent, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { ControlPanel } from '@/components/ui/control-panel';
import { PrecisionSelector } from '@/components/ui/chart-selectors';
import { InfoHelp } from '@/components/ui/option-info';
import { Heading, HeadingQualifier } from '@/components/ui/heading';
import { MobileControlSection } from '@/components/ui/mobile-control-section';
import { SegmentedToggle } from '@/components/ui/segmented-toggle';
import { SearchableSelect, type SearchableSelectGroup } from '@/components/ui/searchable-select';
import { LogoImage } from '@/components/ui/model-logo';
import { DatePicker } from '@/components/ui/date-picker';
import { DateRangePicker } from '@/components/ui/date-range-picker';
import { LabelWithTooltip } from '@/components/ui/label-with-tooltip';
import { MultiSelect } from '@/components/ui/multi-select';
import { RUN_CONTEXT_GRID, RunField } from '@/components/inference/ui/WorkflowInfoDisplay';
import { isUnofficialRunParam } from '@/lib/routing/unofficial-run-param';
import { costPerGpuHour, hardwareLabel } from './hardware';
import { compareDeployments, layoutLabel, runtimeKey } from './deployment';
import { engineLabel, engineSort } from './engines';
import { modelLabel, modelLogo } from './models';
import { useVideoPoints } from './use-video-points';
import { COST_TIERS, type VideoPoint } from './metrics';
import { unpackInitialData, type VideoPageSeed } from './initial-data';
import {
  DEFAULT_RESULTS_STATE,
  MAX_CHIP_CONFIGS,
  isResultsParam,
  parseResultsState,
  precisionTag,
  resultProjection,
  resultsSearch,
  resultMetadata,
  workloadMenuLabels,
  WORKLOAD_SETTINGS_COPY,
  workloadSummary,
  type ResultCell,
  type ResultsState,
} from './results';
import {
  chartedCells,
  clipLength,
  costTierName,
  plottedXMetric,
  RESULTS_X_METRIC_KEYS,
  RESULTS_X_METRICS,
  RESULTS_Y_METRIC_KEYS,
  RESULTS_Y_METRICS,
  resultsMetricLabel,
  resultsMetricName,
  resultsPlotSeries,
  resultsDetailCell,
  resultsPointKey,
  stageOpenings,
} from './results-chart';
import { isLossy, optimizationsOf, runtimeLabel } from './optimizations';
import { scalingView } from './scaling';
import type { ClipLink } from './VideoResultsChart';
import { PLOT_HEIGHT, VIDEO_RESULTS_CHART_ID } from './VideoResultsCharts';
import VideoCostContext from './VideoCostContext';
import VideoDeploymentFinder from './VideoDeploymentFinder';
import VideoResultsClips from './VideoResultsClips';
import {
  defaultPairing,
  isStageParam,
  nextPairing,
  officialCounterpart,
  parseStage,
  stageSearch,
  stagePointKey,
  writeStage,
  type StagePair,
  type StageState,
} from './clip-stage';
import { useStageValue } from './use-stage-value';
import { seeChangesPair } from './quality-method';
import { READOUT_ID } from './VideoClipReadout';
import { LossyQualityHint } from './QualityMethod';
import { resultsClipPoints } from './results-clips';
import styles from './results.module.css';
import { WorkloadSizeInfo } from './WorkloadSizeInfo';

const STRINGS = {
  en: {
    title: 'VideoGenX',
    description: (touch: boolean) =>
      `Compare delivery time, cost and GPU energy across deployments. ${touch ? 'Tap a point to see its clip and measurements' : 'Click a point to pin its measurements and play its clips above'}. Hollow points have no clips. View telemetry opens that deployment.`,
    descriptionPhone: 'Tap a point for its clip and measurements. Hollow points have no clips.',
    benchmarkConfig: 'Benchmark Config',
    edit: 'Edit',
    done: 'Done',
    allDeployments: 'All deployments',
    cohortShort: '20 clips',
    model: 'Model',
    modelHelp: 'The video generation model being benchmarked.',
    workload: 'Video workload',
    workloadHelp: 'The output resolution and clip settings for the selected model.',
    precisionHelp:
      "Numerical precision the model weights are served in. BF16 is the default and the Diffusers reference's precision; FP8 runs serve the diffusion transformer quantized to 8-bit floats and are drawn as separate lines.",
    chartConfig: 'Chart Config',
    runContext: 'Run context',
    compareHistory: 'Compare history',
    chipConfig: 'Chip Config',
    chipConfigHelp:
      'Select up to 4 chip configurations to compare their runs over time. This shows how software updates affect a specific deployment.',
    layoutHelp:
      "In a layout such as “TP1 × Ulysses 4”, TP is tensor parallelism: the model's weights are split across that many GPUs, for a model that does not fit on one card. Ulysses is sequence parallelism: that many copies of the model each take a slice of one clip's token sequence.",
    chipConfigPlaceholder: 'Select Chip Config',
    compareRange: 'Comparison Date Range',
    compareRangeHelp:
      'The start and end execution dates of the runs plotted for the selected chip configs.',
    compareRangePlaceholder: 'Select date range',
    secondaryControls: 'More chart controls',
    changed: 'changed',
    engine: 'Engine',
    bestEngine: 'Best',
    engineHelp:
      'Best shows the lossless engine with the largest Pareto frontier area on each GPU. Lossy optimizations are never ranked.',
    date: 'Run date',
    xAxis: 'X-Axis Metric',
    xAxisHelp:
      "The metric displayed on the chart's X-axis. Time to generate is the median over a deployment's valid clips at concurrency 1, from request submit to downloaded media.",
    xUnmeasured: 'Not measured yet',
    xUnmeasuredMetrics: ['Quality loss vs lossless (LPIPS)', 'Per-GPU peak memory'],
    yAxis: 'Y-Axis Metric',
    yAxisHelp:
      "The metric displayed on the chart's Y-axis. Cost metrics divide by the dollar picked under Cost Tier; energy is GPU-board energy only.",
    prices: 'Pricing assumptions',
    tier: 'Cost Tier',
    tierHelp:
      'Use $/GPU-hour rates from the SemiAnalysis AI Cloud TCO Model or enter custom rates.',
    costAssumptions: [
      'The chart charges participating GPUs. Allocated cost includes every reserved GPU.',
      'Requests run back to back, one at a time.',
      'The $/GPU/hr rate is the whole cost; nothing else is added.',
      'A video-second is a decoded second of output, not the requested clip length.',
    ],
    electricityHelp: 'Electricity cost is measured GPU-board energy per clip times your $/kWh.',
    electricityAssumptions: [
      'Only the GPU boards that served the request are metered: no host, cooling or idle GPUs.',
      'No purchase, depreciation or rental cost is included.',
      'They run one request at a time, with no idle time between requests.',
    ],
    ...WORKLOAD_SETTINGS_COPY.en,
    loading: 'Loading video results…',
    error: 'Could not load video results',
    retry: 'Retry',
    cohort: '20-clip C1 cohort · ≥10 valid per hardware',
    cohortHelp:
      'One canonical 20-clip C1 workload; at least 10 valid samples on every hardware. A fixture replay reads retained evidence and is not a new measurement.',
    replay: 'Local replay · unpublished',
    vs: 'vs.',
    howToRead: 'How to Read These Results',
    howToReadItems: [
      'One cohort is 20 scheduled clips at concurrency 1 (C1) per hardware. A hardware appears only with at least 10 valid clips of the same workload.',
      'Latency runs from request submit to downloaded media.',
      'Power is GPU-board power of the participating GPUs only. Host, chassis and facility power are excluded.',
      'TCO is modelled from registry $/GPU-hr and measured output, for both participating and allocated GPUs. It is not a measurement or an API bill.',
      "GPU memory is the peak one engine process reports, shown under View telemetry against one card's memory for runs whose engine reported it. It is not a per-GPU maximum and not independently measured.",
    ],
    notMeasured:
      "Not measured yet: host memory, per-GPU peak memory, SSIM, VBench, CLIP, overall VLM quality score, sustained load, LoRA switch time and best topology per GPU count. A deployment's telemetry shows its first clip after load, and server start time and engine-reported stage timing only for runs that recorded them.",
    overlay: 'Unofficial run',
    overlayMissing:
      'No matching stored observation for this run. Loading it does not publish or generate media.',
    overlayLive: 'Unpublished run read live from its GitHub artifacts; media is not shown.',
    dismiss: 'Dismiss',
    sources: 'Read-only data',
    api: 'View API',
    csv: 'Download CSV',
    viewMode: 'View mode',
    chart: 'Chart',
    table: 'Table',
    tableTitle: 'Deployments',
    tableBasis: 'the chart’s points, fastest first',
    scaling: 'Scaling',
    scalingTitle: 'Multi-GPU Scaling',
    scalingBasis: 'one request, vs. each chip’s fewest measured GPUs',
  },
  zh: {
    title: 'VideoGenX',
    description: (touch: boolean) =>
      `比较不同部署的交付时间、成本和 GPU 能耗。${touch ? '轻点数据点可查看其视频和测量值' : '点击数据点可固定显示其测量值，并在上方播放其视频'}。空心点没有视频。${touch ? '轻点' : '点击'}“查看遥测”可打开对应部署。`,
    descriptionPhone: '轻点数据点可查看视频和测量值。空心点没有视频。',
    benchmarkConfig: '基准测试配置',
    edit: '编辑',
    done: '完成',
    allDeployments: '全部部署',
    cohortShort: '20 条视频',
    model: '模型',
    modelHelp: '正在进行基准测试的视频生成模型。',
    workload: '视频工作负载',
    workloadHelp: '所选模型的输出分辨率和视频片段设置。',
    precisionHelp:
      '模型权重在推理时使用的数值精度。默认为 BF16，与 Diffusers 参考的精度一致；FP8 运行使用量化为 8 位浮点的扩散 Transformer，在图表中单独成线。',
    chartConfig: '图表配置',
    runContext: '运行信息',
    compareHistory: '对比历史趋势',
    chipConfig: '芯片配置',
    chipConfigHelp:
      '最多选择 4 个芯片配置以对比其各次运行的趋势。可用于追踪软件更新对特定部署的影响。',
    layoutHelp:
      '在“TP1 × Ulysses 4”这样的布局中，TP 指张量并行（tensor parallelism）：模型权重拆分到相应数量的 GPU 上，用于单卡放不下的模型。Ulysses 指序列并行（sequence parallelism）：相应数量的模型副本各处理同一条视频 token 序列的一段。',
    chipConfigPlaceholder: '选择芯片配置',
    compareRange: '对比日期范围',
    compareRangeHelp: '图表绘制的所选芯片配置各次运行的起止执行日期。',
    compareRangePlaceholder: '选择日期范围',
    secondaryControls: '更多图表设置',
    changed: '项已更改',
    engine: '引擎',
    bestEngine: '最优',
    engineHelp: '「最优」显示每张 GPU 上 Pareto 前沿面积最大的无损引擎。有损优化不参与评选。',
    date: '运行日期',
    xAxis: 'X 轴指标',
    xAxisHelp:
      '图表 X 轴显示的指标。生成耗时取每个部署在并发 1 下有效视频的中位数，从提交请求算到下载完媒体。',
    xUnmeasured: '尚未测量',
    xUnmeasuredMetrics: ['相对无损输出的质量损失（LPIPS）', '各 GPU 的峰值显存'],
    yAxis: 'Y 轴指标',
    yAxisHelp:
      '图表 Y 轴显示的指标。成本类指标按“成本层级”所选的美元口径计算；能耗只统计 GPU 板卡。',
    prices: '计价口径',
    tier: '成本层级',
    tierHelp:
      '本页所有成本和每美元指标所依据的 $/GPU/小时价格口径：价格来自 SemiAnalysis AI Cloud TCO 模型，也可以在图表下方的表格中填入自己的价格。成本估算基于以下假设：',
    costAssumptions: [
      '图表只计入参与计算的 GPU。按分配数量计费时，则计入预留的所有 GPU。',
      '每次只处理一个请求，请求之间没有空闲时间。',
      '成本只按 $/GPU/小时价格计算，不另加其他费用。',
      '视频秒数按实际解码出的输出时长计算，而非请求的视频时长。',
    ],
    electricityHelp: '电费等于每条视频实测的 GPU 板卡能耗乘以自填电价（$/kWh）。',
    electricityAssumptions: [
      '只计量处理请求的 GPU 板卡，不含主机、散热和闲置 GPU。',
      '不含购置、折旧或租赁成本。',
      '每次只处理一个请求，请求之间没有空闲时间。',
    ],
    ...WORKLOAD_SETTINGS_COPY.zh,
    loading: '正在加载视频结果…',
    error: '无法加载视频结果',
    retry: '重试',
    cohort: '20 条视频的 C1 工作负载 · 每种硬件至少 10 个有效样本',
    cohortHelp:
      '所有硬件共用一个固定的 20 条视频 C1 工作负载，至少需要 10 个有效样本。Fixture 回放只读取已保留的证据，不是新测量。',
    replay: '本地回放 · 未发布',
    vs: 'vs',
    howToRead: '如何解读这些结果',
    howToReadItems: [
      '每种硬件的一组结果为并发 1（C1）下计划生成的 20 条视频；同一工作负载至少有 10 条有效视频时，该硬件才会显示。',
      '延迟从提交请求开始计算，到下载完生成的媒体为止。',
      '功率仅统计参与计算的 GPU 板卡，不含主机、机箱和设施功耗。',
      'TCO 根据硬件注册表中的 $/GPU-hr 和实测产出估算，同时给出参与计算和分配的 GPU 两种口径；它不是实测值，也不是 API 账单。',
      'GPU 显存是引擎单个进程上报的峰值；引擎上报了该值的运行，可在“查看遥测”中对照单张 GPU 的显存容量查看。它不是各 GPU 中的最大值，也未经独立测量。',
    ],
    notMeasured:
      '尚未测量：主机内存、各 GPU 的峰值显存、SSIM、VBench、CLIP、VLM 画质总分、持续负载、LoRA 切换时间，以及各 GPU 数量下的最优拓扑。遥测显示加载后首条视频的耗时。服务启动耗时和引擎上报的阶段耗时仅在有记录时显示。',
    overlay: '非官方运行',
    overlayMissing: '这个运行没有匹配的已存储观测；加载不会发布或生成媒体。',
    overlayLive: '该运行尚未发布，数据直接从其 GitHub 产物实时读取；不显示媒体。',
    dismiss: '移除',
    sources: '只读数据',
    api: '视图 API',
    csv: '下载 CSV',
    viewMode: '视图模式',
    chart: '图表',
    table: '表格',
    tableTitle: '部署一览',
    tableBasis: '图表中的数据点，从快到慢',
    scaling: '扩展性',
    scalingTitle: '多 GPU 扩展性',
    scalingBasis: '单个请求，以各芯片实测的最少 GPU 数为基线',
  },
};
const subscribe = () => () => {};
/**
 * Read on first use, so the page's first load does not carry them. They have no loading
 * fallback of their own: the view toggle switches in a transition, so the chart card keeps the
 * last view until the chunk arrives instead of shrinking into a short placeholder.
 */
const VideoResultsChart = dynamic(() => import('./VideoResultsChart'));
const VideoResultsTable = dynamic(() => import('./VideoResultsTable'));
const VideoScalingTable = dynamic(() => import('./VideoScalingTable'));
const chartSkeleton = (
  <div data-testid="video-results-chart-skeleton">
    <ChartCardSkeleton plotHeight={PLOT_HEIGHT} />
  </div>
);
/**
 * A deployment's own page opens from a pinned point or a link to it; the Results page does not carry
 * it. Resting on a chart point starts the read, so the page is usually there by the time it opens.
 */
const VideoDeploymentDetail = dynamic(() => import('./VideoDeploymentDetail'), {
  loading: () => <Skeleton className="h-96 w-full" />,
});

function MetricSelect({
  id,
  label,
  tooltip,
  value,
  groups,
  onValueChange,
}: {
  id: string;
  label: string;
  tooltip: ReactNode;
  value: string;
  groups: SearchableSelectGroup[];
  onValueChange: (value: string) => void;
}) {
  return (
    <div className="flex min-w-0 flex-col space-y-1.5">
      <LabelWithTooltip htmlFor={id} label={label} tooltip={tooltip} />
      <SearchableSelect
        triggerId={id}
        triggerTestId={id}
        value={value}
        onValueChange={onValueChange}
        groups={groups}
        placeholder={label}
        searchable={false}
      />
    </div>
  );
}

/** `live` with its results keys replaced by those of `state`; the stage's keys and others stay. */
function resultsParams(live: URLSearchParams, state: ResultsState): URLSearchParams {
  const params = new URLSearchParams(
    [...live].filter(
      ([key]) => (!isResultsParam(key) || isStageParam(key)) && !isUnofficialRunParam(key),
    ),
  );
  for (const [key, value] of new URLSearchParams(resultsSearch(state))) params.set(key, value);
  return params;
}

/** Marks a detail this page pushed, so in-page Back pops it even after reload or Forward. */
const DETAIL_ENTRY = 'videoResultsDetail';
const onDetailEntry = () =>
  (window.history.state as Record<string, unknown> | null)?.[DETAIL_ENTRY] === true;

export default function VideoDashboard({
  seed,
  pending = false,
  phoneGuess = false,
}: {
  seed?: VideoPageSeed;
  /** The server's guess that a phone asked for the page, until the viewport is known. */
  phoneGuess?: boolean;
  /** The server is still streaming the results; show the loading state and do not read in the browser. */
  pending?: boolean;
}) {
  const locale = useLocale(),
    s = STRINGS[locale];
  const touch = useIsCoarsePointer();
  const phone = useMediaQuery(MOBILE_VIEWPORT_QUERY, phoneGuess);
  const initialData = useMemo(() => seed && unpackInitialData(seed), [seed]);
  const [state, setState] = useState<ResultsState>(initialData?.state ?? DEFAULT_RESULTS_STATE);
  const latest = useRef(state);
  const { points, published, namedPoints, namedSource, loading, error, replay, retry } =
    useVideoPoints(state.unofficialRun, initialData?.history, pending);
  // Until the reader sets the switch, a phone's narrow plot leaves the GPU-count labels off.
  const [labelsPick, setLabels] = useState<boolean | null>(null);
  const labels = labelsPick ?? !phone;
  const [legendExpanded, setLegendExpanded] = useState(true);
  const [editWorkload, setEditWorkload] = useState(false);
  const deploymentsRef = useRef<HTMLElement>(null);
  const [pickedView, setView] = useState<'chart' | 'table' | 'scaling'>('chart');
  // A view's code loads on its first pick; the view on screen stays until it lands.
  const [viewChanging, startViewChange] = useTransition();
  /** The legend row whose deployments a dialog lists. */
  const [pointsHardware, setPointsHardware] = useState<string | null>(null);
  useDialogCloseTracking(pointsHardware !== null, 'video_results_legend_points_table_closed');
  /** The chart points the clip stage plays, which the chart badges. */
  const [stagePair, setStagePair] = useState<StagePair>({
    playing: null,
    baseline: null,
    posters: {},
  });
  const shareClips = useCallback(() => {
    const url = new URL(buildShareUrl());
    if (stagePair.share) {
      const stage = { ...parseStage(url.search), ...stagePair.share };
      url.search = stageSearch(stage, url.search).toString();
    }
    return url.href;
  }, [stagePair.share]);
  /** What the stage compares its subject with, by `StageOption.value` (`v_vs`); null pairs it by default. */
  const against = useStageValue('vs');
  /** Whether the reader has picked a clip yet; until then playable chart points pulse. */
  const [picked, setPicked] = useState(false);
  /** The chart point the reader rests on, whose clips are read ahead for its hover card. */
  const [peek, setPeek] = useState<string | null>(null);
  // A transition, so the tap or rest that asks for the read does not wait for this page to render.
  const peekAt = useCallback((key: string) => {
    // A failed speculative fetch must not trigger the global chunk-error reload on a hover.
    import('./VideoDeploymentDetail').catch(() => undefined);
    startTransition(() => setPeek(key));
  }, []);
  const pickAgainst = useCallback((value: string | null) => {
    setPicked(true);
    writeStage({ ...parseStage(location.search), vs: value });
  }, []);
  /** Counts requests to bring the stage into view; the stage answers once its reads land. */
  const [reveal, setReveal] = useState(0);
  const requestReveal = useCallback(() => setReveal((count) => count + 1), []);
  /** Plays the chart point with this key, against the baseline the reader picked, if any (`nextPairing`). */
  const pickClip = useCallback(
    (key: string) => {
      setPicked(true);
      const stage = parseStage(location.search);
      writeStage({
        ...stage,
        clip: key,
        prompt: stagePair.playing ? stage.prompt : null,
        vs: key === stagePair.playing ? stage.vs : nextPairing(stage.vs, stagePair.baseline, key),
      });
    },
    [stagePair.playing, stagePair.baseline],
  );
  const onStagePair = useCallback(
    (pair: StagePair) =>
      setStagePair((previous) =>
        JSON.stringify(previous) === JSON.stringify(pair) ? previous : pair,
      ),
    [],
  );
  const clipLink = useMemo<ClipLink>(
    () => ({
      ...stagePair,
      pulse: !picked,
      onSelect: pickClip,
      onPeek: peekAt,
      onReveal: requestReveal,
    }),
    [stagePair, picked, pickClip, peekAt, requestReveal],
  );
  const overviewScroll = useRef(0);
  const pendingAnchor = useRef<string | null>(null);
  /** A Back traversal is queued, so a second close before its popstate would leave the page. */
  const leaving = useRef(false);
  useEffect(() => {
    const read = () => {
      leaving.current = false;
      const next = parseResultsState(location.search);
      latest.current = next;
      setState(next);
      // An old link's `r_` keys read as the site's names, and the address bar takes those names.
      const live = new URLSearchParams(location.search);
      if ([...live.keys()].some((key) => key.startsWith('r_')))
        replaceClientSearch(
          resultsParams(stageSearch(parseStage(location.search), location.search), next),
        );
    };
    // A Back that left the document comes back from the back/forward cache with pageshow, not popstate.
    const restored = () => {
      leaving.current = false;
    };
    read();
    window.addEventListener('popstate', read);
    window.addEventListener('pageshow', restored);
    return () => {
      window.removeEventListener('popstate', read);
      window.removeEventListener('pageshow', restored);
    };
  }, []);
  const commit = useCallback((next: ResultsState, mode: 'replace' | 'push', stage?: StageState) => {
    latest.current = next;
    const live = stage ? stageSearch(stage, location.search) : new URLSearchParams(location.search);
    const params = resultsParams(live, next);
    if (mode === 'push') pushClientSearch(params, { [DETAIL_ENTRY]: true });
    else replaceClientSearch(params);
    setState(next);
  }, []);
  const update = useCallback(
    (patch: Partial<ResultsState>) => {
      // An intentional model switch or hiding a selected GPU removes its pick from the URL.
      // A shared link or Back traversal keeps its request intact, even when filtered out.
      const stage = parseStage(location.search);
      const removed = (key: string | null) =>
        key &&
        (patch.hidden || patch.unofficialRun === null) &&
        [...points, ...namedPoints].some((point) => {
          const gpu = point.hardwareKey ?? '';
          return (
            (stagePointKey(point) === key || gpu === key) &&
            ((patch.hidden?.includes(gpu) && !latest.current.hidden.includes(gpu)) ||
              (patch.unofficialRun === null && point.runId === latest.current.unofficialRun))
          );
        });
      const resetClip = patch.workload !== undefined || removed(stage.clip);
      const reset = resetClip || removed(stage.vs);
      commit(
        { ...latest.current, ...patch },
        'replace',
        reset
          ? {
              ...stage,
              clip: resetClip ? null : stage.clip,
              vs: null,
              prompt: patch.workload === undefined ? stage.prompt : null,
            }
          : undefined,
      );
      track('video_results_config_changed', { controls: Object.keys(patch).join(',') });
    },
    [commit, points, namedPoints],
  );
  const openPoint = useCallback(
    (key: string, source: 'popover' | 'table' | 'legend_table' | 'readout') => {
      overviewScroll.current = window.scrollY;
      commit({ ...latest.current, point: key }, 'push');
      track('video_results_detail_opened', { source });
    },
    [commit],
  );
  const openFromTable = useCallback((key: string) => openPoint(key, 'table'), [openPoint]);
  const closeDetail = useCallback(
    (anchor: string | null = null) => {
      if (leaving.current) return;
      pendingAnchor.current = anchor;
      track('video_results_detail_closed');
      if (onDetailEntry()) {
        leaving.current = true;
        window.history.back();
      } else commit({ ...latest.current, point: null }, 'replace');
    },
    [commit],
  );
  // Hidden hardware is filtered here, not in the projection, so the legend can still re-show it.
  const projection = useMemo(
    () => resultProjection(points, { ...state, hidden: [] }, namedPoints),
    [points, state, namedPoints],
  );
  const { options } = projection;
  // Equal by content, so a commit that keeps the hardware does not recolour and redraw every layer.
  const roster = useStableValue(
    projection.roster,
    (previous, next) =>
      previous.length === next.length && previous.every((key, index) => key === next[index]),
  );
  // A link that names a run but no workload opens on the workload that run measured, as the
  // inference charts open on an unofficial run's model. Decided once per run, so a later pick stays.
  const openedRun = useRef<string | null>(null);
  useEffect(() => {
    const run = state.unofficialRun;
    if (run === null || openedRun.current === run) return;
    if (namedSource !== 'history' && namedSource !== 'live') return;
    openedRun.current = run;
    if (state.workload !== null || projection.overlayCells.length > 0) return;
    let best: { workload: string; hardware: number } | null = null;
    for (const { key, slug } of options.workloads) {
      const workload = slug ?? key;
      const drawn = resultProjection(points, { ...state, hidden: [], workload }, namedPoints);
      const hardware = new Set(drawn.overlayCells.map((cell) => cell.point.hardwareKey)).size;
      if (hardware > (best?.hardware ?? 0)) best = { workload, hardware };
    }
    if (best) commit({ ...latest.current, workload: best.workload }, 'replace');
  }, [state, namedSource, projection, options, points, namedPoints, commit]);
  const dayRuns = projection.runs.filter((run) => run.date === projection.run?.date);
  const hidden = useMemo(() => new Set(state.hidden), [state.hidden]);
  // A workload's key, in the projection's state and options, is the ID of one of these points.
  const workloadPoints = useMemo(
    () => new Map([...points, ...namedPoints].map((p) => [p.id, p])),
    [points, namedPoints],
  );
  const workloadPoint = workloadPoints.get(projection.state.workload ?? '');
  const workloadLabel = workloadPoint ? workloadSummary(workloadPoint, s) : null;
  const listedWorkloads = useMemo(
    () =>
      options.workloads.map(({ key, slug }) => {
        const point = workloadPoints.get(key)!;
        return { key, slug, point, model: resultMetadata(point).model };
      }),
    [options.workloads, workloadPoints],
  );
  const selected = workloadPoint ? resultMetadata(workloadPoint) : null;
  const selectedModel = selected?.model ?? null;
  const length = workloadPoint && selected && clipLength(workloadPoint.frameCount, selected.fps);
  const summary = [
    selected?.resolution,
    length && `${length.seconds} s`,
    projection.precisions.map((p) => getPrecisionLabel(p as Precision)).join(' / '),
  ]
    .filter(Boolean)
    .join(' · ');
  const modelOptions = useMemo(
    () =>
      [...new Set(listedWorkloads.map(({ model }) => model))].map((model) => ({
        value: model,
        label: modelLabel(model),
        icon: <LogoImage logo={modelLogo(model)} />,
      })),
    [listedWorkloads],
  );
  // The model's workloads, named by resolution unless two share one.
  const modelWorkloads = useMemo(() => {
    const listed = listedWorkloads.filter(({ model }) => model === selectedModel);
    const names = workloadMenuLabels(
      listed.map(({ point }) => point),
      locale,
    );
    return listed.map(({ key }, index) => ({ value: key, label: names[index]! }));
  }, [listedWorkloads, selectedModel, locale]);
  const selectWorkload = (workload: string) => {
    track('video_results_workload_selected', { workload });
    // Run, pinned point, chip configs and workload filters (including
    // retired URL filters) belong to the previous workload.
    update({
      // The readable slug when it selects this workload, else its point ID.
      workload: listedWorkloads.find((option) => option.key === workload)?.slug ?? workload,
      model: null,
      resolution: null,
      duration: null,
      mode: null,
      steps: null,
      engine: null,
      date: null,
      run: null,
      point: null,
      configs: [],
      compareFrom: null,
      compareTo: null,
    });
  };
  // Each listed workload's DiT work per clip, named as in the model and workload menus, so the
  // selected one can be stated against the others.
  const workloadSizes = useMemo(() => {
    const sized = [...new Set(listedWorkloads.map(({ model }) => model))].flatMap((model) => {
      const ofModel = listedWorkloads.filter((workload) => workload.model === model);
      const names = workloadMenuLabels(
        ofModel.map(({ point }) => point),
        locale,
      );
      return ofModel.flatMap(({ key, point }, index) => {
        const size = resultMetadata(point).size;
        const label =
          ofModel.length > 1 ? `${modelLabel(model)} · ${names[index]}` : modelLabel(model);
        return size ? [{ key, label, size }] : [];
      });
    });
    const own = sized.find((workload) => workload.key === projection.state.workload);
    return own ? { size: own.size, others: sized.filter((workload) => workload !== own) } : null;
  }, [listedWorkloads, locale, projection.state.workload]);
  const deploymentCells = useMemo(
    () => [...projection.cells, ...projection.overlayCells],
    [projection],
  );
  /** The cohort's first read is out: the chart card is a skeleton, with no plot to export. */
  const firstLoad = loading && deploymentCells.length === 0;
  /** A reread or a view's first code load holds the drawn chart, dimmed. */
  const chartStale = (loading && !firstLoad) || viewChanging;
  // Clips pick among the runtimes the chart draws, so they name its engine.
  const allCharted = useMemo(() => chartedCells(projection, state), [projection, state]);
  // Memoized: a render that changes none of these must not make the stage work its pairs out again.
  const charted = useMemo(
    () => allCharted.filter((cell) => !hidden.has(cell.point.hardwareKey ?? '')),
    [allCharted, hidden],
  );
  const engines = [
    ...new Set(
      deploymentCells.flatMap(({ metadata }) => (metadata.engine ? [metadata.engine] : [])),
    ),
  ].toSorted((a, b) => engineSort(a) - engineSort(b));
  const engineControl = options.engines.length > 1 || state.engine !== null;
  const compareConfigs = projection.state.configs;
  // Chip Config plots earlier runs, so their popovers open cells outside the as-of set.
  const detailCell = resultsDetailCell(projection, state);
  const detailSiblings =
    detailCell === undefined
      ? []
      : (deploymentCells.includes(detailCell)
          ? deploymentCells
          : projection.history.filter((cell) => cell.point.runId === detailCell.point.runId)
        )
          .filter(
            (cell) =>
              cell.point.hardwareKey === detailCell.point.hardwareKey &&
              runtimeKey(cell.point) === runtimeKey(detailCell.point) &&
              cell.overlay === detailCell.overlay,
          )
          .toSorted((a, b) => compareDeployments(a.point, b.point));
  // Left in the URL, a dead key would reopen its detail once its hardware is shown again. A named
  // run's key waits for that run's live read.
  const deadPoint =
    state.point !== null &&
    !loading &&
    !error &&
    namedSource !== 'pending' &&
    detailCell === undefined;
  useEffect(() => {
    if (deadPoint) commit({ ...latest.current, point: null }, 'replace');
  }, [deadPoint, commit]);
  const detailHardware = detailCell?.point.hardwareKey ?? null;
  const shownDetail = useRef<string | null>(null);
  useEffect(() => {
    const previous = shownDetail.current;
    shownDetail.current = detailHardware;
    if (detailHardware !== null && previous === null) window.scrollTo({ top: 0 });
    if (detailHardware === null && previous !== null) {
      const anchor = pendingAnchor.current && document.querySelector(`#${pendingAnchor.current}`);
      pendingAnchor.current = null;
      if (anchor) anchor.scrollIntoView();
      else window.scrollTo({ top: overviewScroll.current });
    }
  }, [detailHardware]);
  const { resolveColor, getCssColor } = useThemeColors({
    highContrast: useStageValue('hc'),
    activeKeys: roster,
  });
  const mounted = useSyncExternalStore(
    subscribe,
    () => true,
    () => false,
  );
  const colorFor = useCallback(
    (key: string) => (mounted ? getCssColor(resolveColor(key)) : 'var(--muted-foreground)'),
    [mounted, getCssColor, resolveColor],
  );
  const color = (cell: ResultCell) =>
    cell.overlay ? overlayRunColor(0) : colorFor(cell.point.hardwareKey ?? '');
  // A lossy named run owns its clip without leading a card.
  const clipPoints = useMemo(() => resultsClipPoints(charted), [charted]);
  const stageClipPoints = useMemo(
    () => stageOpenings(projection, state, clipPoints),
    [projection, state, clipPoints],
  );
  const officialOpenings = useMemo(
    () => stageOpenings(projection, state, resultsClipPoints(charted.filter((c) => !c.overlay))),
    [projection, state, charted],
  );
  const chipHistory = compareConfigs.length > 0;
  const xMetric = plottedXMetric(state.xMetric, chipHistory);
  const plotSeries = useMemo(
    () => resultsPlotSeries(deploymentCells, chipHistory ? projection.history : null, state),
    [deploymentCells, chipHistory, projection.history, state],
  );
  const drawnSeries = useMemo(
    () => plotSeries.filter((item) => !hidden.has(item.hardwareKey)),
    [plotSeries, hidden],
  );
  const scaling = useMemo(() => scalingView(projection, state), [projection, state]);
  // Each is offered only while a shown chip has something to compare, so a view is never empty.
  const view = pickedView === 'scaling' && scaling.length === 0 ? 'chart' : pickedView;
  // The frontier may omit a different engine or a deployment without a chart price.
  const drawnPoints = useMemo(
    () => drawnSeries.flatMap((item) => item.points.map(({ cell }) => cell.point)),
    [drawnSeries],
  );
  const visible = useMemo(
    () => projection.cells.filter(({ point }) => !hidden.has(point.hardwareKey ?? '')),
    [projection.cells, hidden],
  );
  const clipKey = useStageValue('clip');
  const offeredPoints = useMemo(() => {
    const pinned = visible.filter(
      ({ point }) =>
        [clipKey, against].includes(stagePointKey(point)) &&
        !drawnPoints.includes(point) &&
        point.approved === true &&
        !point.preview &&
        !isLossy(point),
    );
    return pinned.length > 0 ? [...drawnPoints, ...pinned.map(({ point }) => point)] : drawnPoints;
  }, [visible, clipKey, against, drawnPoints]);
  const deploymentPoints = useMemo(
    () => [...deploymentCells, ...projection.history].map((cell) => cell.point),
    [deploymentCells, projection.history],
  );
  /** Plays `point` against the `compare` option in Wipe, then brings the stage into view. */
  const showOnStage = (point: VideoPoint, compare: string, pinPair = false) => {
    setPicked(true);
    const own = officialCounterpart(
      point,
      deploymentPoints,
      officialOpenings,
      state.unofficialRun ?? undefined,
    );
    const stage = parseStage(location.search);
    writeStage({
      ...stage,
      clip: stagePointKey(point),
      prompt: stagePair.playing ? stage.prompt : null,
      view: 'wipe',
      // Pin finder decisions across screen sizes, including an explicit reference.
      vs: !pinPair && compare === defaultPairing(point, own) && !phone ? null : compare,
    });
    requestReveal();
  };
  const seeChangesCell = useMemo(
    () => seeChangesPair(drawnPoints, deploymentPoints, state.unofficialRun),
    [drawnPoints, deploymentPoints, state.unofficialRun],
  );
  // A chart pick or a lossless twin may sit outside the cohort, so every cell lends its cost.
  const clipCosts = useMemo(
    () =>
      Object.fromEntries(
        [...projection.history, ...deploymentCells].map((c) => [resultsPointKey(c), c.cost]),
      ),
    [projection.history, deploymentCells],
  );
  const apiUrl = `/api/v1/views/video?${['view=overview', resultsSearch(state, 'api')].filter(Boolean).join('&')}`;
  const secondaryChanged = [
    state.xMetric !== DEFAULT_RESULTS_STATE.xMetric,
    state.yMetric !== DEFAULT_RESULTS_STATE.yMetric,
    state.costTier !== DEFAULT_RESULTS_STATE.costTier,
    state.engine !== null,
    state.date !== null || state.run !== null,
    chipHistory,
  ].filter(Boolean).length;
  const model = deploymentCells[0]?.metadata.model ?? state.model ?? s.title;
  const csvUrl = `${apiUrl}&format=csv`;
  /** The card's title: the model, then what the view shows. */
  const cardHeading = (title: string, qualifier: string) => (
    <div className="min-w-0 pr-0 md:pr-88">
      <Heading
        as="h2"
        level="card"
        id="video-results-chart-title"
        logo={<LogoImage logo={modelLogo(model)} className="size-6" />}
      >
        {modelLabel(model)}
        {` ${title}`}
        {/* A phone leaves the x metric to the axis title right under the plot. */}
        <span className="max-md:hidden">
          <HeadingQualifier>{qualifier}</HeadingQualifier>
        </span>
      </Heading>
    </div>
  );

  const costTierSelect = (id: string) => (
    <MetricSelect
      id={id}
      label={s.tier}
      tooltip={
        <>
          {state.costTier === 'e' ? s.electricityHelp : s.tierHelp}
          <ul className="mt-1.5 list-disc space-y-1 pl-4">
            {(state.costTier === 'e'
              ? [...s.electricityAssumptions, s.costAssumptions[3]]
              : s.costAssumptions
            ).map((item) => (
              <li key={item}>{item}</li>
            ))}
          </ul>
        </>
      }
      value={state.costTier}
      groups={[
        {
          label: '',
          // A tier with no rate for any measured GPU would leave the chart empty.
          options: COST_TIERS.filter(
            (tier) =>
              tier === state.costTier ||
              deploymentCells.some((cell) =>
                tier === 'e'
                  ? cell.joulesPerClip !== null
                  : costPerGpuHour(cell.point.hardwareKey ?? '', tier, state.userRates) !== null,
              ),
          ).map((tier) => ({
            value: tier,
            label: costTierName(tier, locale),
          })),
        },
      ]}
      onValueChange={(value) => {
        track('video_results_cost_tier_selected', { cost_tier: value });
        update({ costTier: value as ResultsState['costTier'] });
      }}
    />
  );
  const costContext = (editor = false) => (
    <VideoCostContext
      editor={editor}
      state={state}
      hardwareKeys={roster.filter(
        (key) => !hidden.has(key) && deploymentCells.some((cell) => cell.point.hardwareKey === key),
      )}
      date={projection.run?.date ?? null}
      // Typing a price redraws the chart on every key, so it is not a tracked config change.
      onPrices={(prices) => commit({ ...latest.current, ...prices }, 'replace')}
    />
  );
  const priceEditor = (id: string) => (
    <>
      {costTierSelect(id)}
      {costContext(true)}
    </>
  );
  const tableCard = (title: string, basis: string, table: ReactNode) => (
    <div>
      <figcaption>{cardHeading(title, basis)}</figcaption>
      {table}
      <div className="mt-3">{costContext()}</div>
    </div>
  );
  const workloadLine = workloadLabel && [workloadLabel, ...engines.map(engineLabel)].join(' · ');

  return (
    <div
      className={`${styles.page} flex w-full min-w-0 flex-col gap-4`}
      data-testid="video-results"
      // The streamed dashboard remounts in place of this shell, so edits made here would be lost.
      inert={pending}
    >
      {detailCell && (
        <VideoDeploymentDetail
          cell={detailCell}
          published={published}
          siblings={detailSiblings}
          gpuCounts={options.gpuCounts}
          workloadLabel={workloadLabel ?? detailCell.point.workload}
          state={state}
          color={color(detailCell)}
          notMeasured={s.notMeasured}
          onBack={() => closeDetail()}
          onSelect={(cell) => {
            commit({ ...latest.current, point: resultsPointKey(cell) }, 'replace');
            track('video_results_detail_deployment_changed', {
              gpus: cell.point.participating ?? 0,
            });
          }}
          onPsnr={() => closeDetail(phone ? READOUT_ID : 'comparison-clips')}
        />
      )}
      {/* Hidden, not unmounted: clip media, the selected clip group and chart state survive a detail visit. */}
      <Activity mode={detailCell ? 'hidden' : 'visible'}>
        <div className="flex flex-col gap-4">
          <Card className="gap-3 max-md:px-3 max-md:pt-2 md:gap-4">
            <header className="grid min-w-0 grid-cols-1 items-center gap-x-2 gap-y-1 sm:grid-cols-[minmax(0,1fr)_auto] lg:gap-x-5">
              <Heading as="h1" level="section" className="sr-only">
                {s.title}
              </Heading>
              <div className="flex min-w-0 items-center justify-between gap-2 md:justify-start md:gap-4">
                <Button
                  type="button"
                  variant="ghost"
                  size="sm"
                  title={editWorkload ? s.done : s.edit}
                  aria-expanded={editWorkload}
                  aria-controls="results-benchmark-config"
                  data-testid="results-workload-edit"
                  className="h-auto min-h-11 min-w-0 shrink gap-2.5 px-1.5 py-0.5 text-left whitespace-normal md:h-auto"
                  onClick={() => {
                    setEditWorkload(!editWorkload);
                    track('video_results_benchmark_toggled', { enabled: !editWorkload });
                  }}
                >
                  {selectedModel && (
                    <LogoImage logo={modelLogo(selectedModel)} className="size-7" />
                  )}
                  <span className="min-w-0" data-testid="results-workload-summary">
                    <span className="flex items-center gap-1 text-base leading-5 font-semibold tracking-tight [overflow-wrap:anywhere] lg:text-lg lg:leading-6">
                      {selectedModel ? modelLabel(selectedModel) : s.benchmarkConfig}
                      <ChevronDown
                        aria-hidden="true"
                        className={cn('size-4 text-foreground/65', editWorkload && 'rotate-180')}
                      />
                    </span>
                    {selectedModel && (
                      <span className="block text-xs font-normal tabular-nums text-foreground/75">
                        {summary}
                      </span>
                    )}
                  </span>
                </Button>
                <div className="flex shrink-0 items-center text-xs text-muted-foreground">
                  <span className="hidden xl:inline">{s.cohortShort}</span>
                  <InfoHelp
                    label={s.cohort}
                    value="cohort"
                    triggerTestId="results-cohort-help"
                    triggerClassName="[--hit-x:-8px]"
                  >
                    {s.cohortHelp}
                  </InfoHelp>
                </div>
              </div>
              <div className="flex items-center justify-between gap-1 sm:justify-end md:gap-3">
                <VideoDeploymentFinder
                  cells={visible}
                  state={state}
                  workload={
                    selectedModel ? `${modelLabel(selectedModel)} · ${summary}` : s.benchmarkConfig
                  }
                  prices={() => priceEditor('results-find-cost-tier')}
                  onCompare={(deadlineSeconds, point, againstKey) => {
                    update({ deadlineSeconds });
                    showOnStage(point, againstKey, true);
                  }}
                />
                <Button
                  type="button"
                  variant="ghost"
                  size="xs"
                  title={s.allDeployments}
                  className="max-sm:has-[>svg]:px-1"
                  data-testid="results-all-deployments"
                  aria-controls="results-deployments"
                  onClick={() => {
                    deploymentsRef.current?.focus({ preventScroll: true });
                    deploymentsRef.current?.scrollIntoView({ block: 'start' });
                    track('video_results_deployments_jump');
                  }}
                >
                  {s.allDeployments}
                  <ArrowDown aria-hidden="true" className="size-3.5" />
                </Button>
                <ShareButton
                  shareUrl={shareClips}
                  className="border-transparent shadow-none dark:border-transparent dark:bg-transparent"
                />
              </div>
            </header>
            {replay && (
              <span
                className="text-xs font-medium text-muted-foreground"
                data-testid="results-replay"
              >
                {s.replay}
              </span>
            )}
            <div id="results-benchmark-config" hidden={!editWorkload}>
              <ControlPanel legend={s.benchmarkConfig} data-testid="results-benchmark-config">
                <div className="grid min-w-0 grid-cols-2 items-start gap-3 md:grid-cols-4">
                  <div className="col-span-2 flex min-w-0 flex-col space-y-1.5">
                    <LabelWithTooltip
                      htmlFor="results-workload"
                      label={s.model}
                      tooltip={s.modelHelp}
                    />
                    <MultiSelect
                      triggerId="results-workload"
                      triggerTestId="results-workload"
                      options={modelOptions}
                      value={selectedModel === null ? [] : [selectedModel]}
                      placeholder={s.model}
                      minSelections={1}
                      maxSelections={1}
                      showClearAll={false}
                      searchable={false}
                      plainSelectedText
                      showSelectionSummary={false}
                      onChange={([chosen]) => {
                        if (!chosen || chosen === selectedModel) return;
                        const ofModel = listedWorkloads.filter((w) => w.model === chosen);
                        selectWorkload((ofModel.find((w) => w.slug) ?? ofModel[0]!).key);
                      }}
                    />
                  </div>
                  <MetricSelect
                    id="results-video-workload"
                    label={s.workload}
                    tooltip={s.workloadHelp}
                    value={projection.state.workload ?? ''}
                    groups={[{ label: '', options: modelWorkloads }]}
                    onValueChange={(workload) => {
                      if (workload !== projection.state.workload) selectWorkload(workload);
                    }}
                  />
                  <div className="min-w-0">
                    <PrecisionSelector
                      id="results-precision"
                      data-testid="results-precision"
                      value={projection.precisions}
                      availablePrecisions={options.precisions}
                      tooltip={s.precisionHelp}
                      onChange={(precisions) => {
                        track('video_results_precision_selected', {
                          precision: precisions.join(','),
                        });
                        update({ precisions });
                      }}
                    />
                  </div>
                </div>
                {workloadLine && (
                  <p className="text-xs text-muted-foreground [overflow-wrap:anywhere]">
                    {workloadLine}
                    {workloadSizes && (
                      <WorkloadSizeInfo {...workloadSizes} testId="results-workload-size" />
                    )}
                  </p>
                )}
              </ControlPanel>
            </div>
            <VideoResultsClips
              phone={phone}
              cohortLoading={pending || loading || namedSource === 'pending'}
              costTier={state.costTier}
              priceDialog={
                <DialogContent
                  aria-describedby={undefined}
                  data-testid="results-price-dialog"
                  className="flex max-h-[90dvh] flex-col overflow-y-auto sm:max-w-xl"
                  onOpenAutoFocus={(event) => {
                    event.preventDefault();
                    document.querySelector<HTMLElement>('#results-dialog-cost-tier')?.focus();
                  }}
                >
                  <DialogTitle>{s.prices}</DialogTitle>
                  {priceEditor('results-dialog-cost-tier')}
                </DialogContent>
              }
              initialSides={initialData?.sides}
              points={clipPoints}
              openings={stageClipPoints}
              drawn={offeredPoints}
              deployments={deploymentPoints}
              officialOpenings={officialOpenings}
              onPairChange={onStagePair}
              against={against}
              onAgainstChange={pickAgainst}
              onSubjectChange={pickClip}
              onShow={showOnStage}
              onOpenTelemetry={(key) => openPoint(key, 'readout')}
              peek={peek}
              reveal={reveal}
              colorFor={colorFor}
              costs={clipCosts}
              unofficialRun={state.unofficialRun ?? undefined}
            />
          </Card>
          <Card>
            <div className="flex flex-col gap-4">
              <p className="text-sm text-muted-foreground">
                {phone ? s.descriptionPhone : s.description(touch)}
              </p>
              <div className="grid min-w-0 items-start gap-x-6 gap-y-4 lg:grid-cols-12">
                <MobileControlSection
                  label={s.secondaryControls}
                  count={secondaryChanged}
                  countLabel={s.changed}
                  testId="results-secondary-controls"
                >
                  <ControlPanel
                    legend={s.chartConfig}
                    className="lg:col-span-8"
                    data-testid="results-chart-config"
                  >
                    <div className="grid min-w-0 items-start gap-3 sm:grid-cols-2">
                      <MetricSelect
                        id="results-x-metric"
                        label={s.xAxis}
                        tooltip={s.xAxisHelp}
                        value={xMetric}
                        groups={[
                          {
                            label: '',
                            options: RESULTS_X_METRIC_KEYS.filter(
                              (metric) => plottedXMetric(metric, chipHistory) === metric,
                            ).map((metric) => ({
                              value: metric,
                              label: resultsMetricLabel(RESULTS_X_METRICS[metric], locale),
                            })),
                          },
                          {
                            label: s.xUnmeasured,
                            heading: (
                              <span data-testid="results-x-unmeasured">
                                {s.xUnmeasured}
                                {s.xUnmeasuredMetrics.map((metric) => (
                                  <span key={metric} className="mt-1 block font-normal opacity-70">
                                    {metric}
                                  </span>
                                ))}
                              </span>
                            ),
                            options: [],
                          },
                        ]}
                        onValueChange={(value) =>
                          update({ xMetric: value as ResultsState['xMetric'] })
                        }
                      />
                      <MetricSelect
                        id="results-y-metric"
                        label={s.yAxis}
                        tooltip={s.yAxisHelp}
                        value={state.yMetric}
                        groups={[
                          {
                            label: '',
                            options: RESULTS_Y_METRIC_KEYS.map((metric) => ({
                              value: metric,
                              label: resultsMetricLabel(
                                RESULTS_Y_METRICS[metric],
                                locale,
                                null,
                                state.costTier,
                              ),
                            })),
                          },
                        ]}
                        onValueChange={(value) =>
                          update({ yMetric: value as ResultsState['yMetric'] })
                        }
                      />
                      {/* Under the Y-axis metric, whose dollar it sets; a phone lists it right after. */}
                      <div className="min-w-0 sm:col-start-2 sm:row-start-2">
                        {costTierSelect('results-cost-tier')}
                      </div>
                      {engineControl && (
                        <div className="min-w-0 sm:col-start-1 sm:row-start-2">
                          <MetricSelect
                            id="results-engine"
                            label={s.engine}
                            tooltip={s.engineHelp}
                            value={state.engine ?? 'best'}
                            groups={[
                              {
                                label: '',
                                options: [
                                  { value: 'best', label: s.bestEngine },
                                  ...options.engines.map((engine) => ({
                                    value: engine,
                                    label: engineLabel(engine),
                                  })),
                                ],
                              },
                            ]}
                            onValueChange={(value) => {
                              track('video_results_engine_selected', { engine: value });
                              update({ engine: value === 'best' ? null : value });
                            }}
                          />
                        </div>
                      )}
                    </div>
                  </ControlPanel>
                  <ControlPanel
                    legend={s.compareHistory}
                    className="lg:col-span-4"
                    data-testid="results-compare-history"
                  >
                    <div className="grid min-w-0 gap-3">
                      <div className="flex min-w-0 flex-col space-y-1.5">
                        <LabelWithTooltip
                          htmlFor="results-chip-config"
                          label={s.chipConfig}
                          tooltip={
                            <>
                              <p>{s.chipConfigHelp}</p>
                              <p>{s.layoutHelp}</p>
                            </>
                          }
                        />
                        <MultiSelect
                          triggerId="results-chip-config"
                          triggerTestId="results-chip-config"
                          options={projection.chipConfigs.map(({ key, point }) => ({
                            value: key,
                            // One engine per GPU: another engine's config on a picked GPU is off.
                            disabled: projection.chipConfigs.some(
                              (other) =>
                                compareConfigs.includes(other.key) &&
                                other.point.hardwareKey === point.hardwareKey &&
                                (other.point.results?.engine ?? null) !==
                                  (point.results?.engine ?? null),
                            ),
                            label: [
                              hardwareLabel(point.hardwareKey ?? ''),
                              runtimeLabel(point.results?.engine ?? null, optimizationsOf(point)),
                              precisionTag(point),
                              layoutLabel(point, locale),
                            ]
                              .filter(Boolean)
                              .join(' · '),
                          }))}
                          value={compareConfigs}
                          onChange={(configs) => {
                            track('video_results_chip_config_selected', {
                              configs: configs.join(','),
                            });
                            update(
                              configs.length === 0
                                ? { configs, compareFrom: null, compareTo: null }
                                : { configs },
                            );
                          }}
                          placeholder={s.chipConfigPlaceholder}
                          maxSelections={MAX_CHIP_CONFIGS}
                          closeOnSelect={false}
                          searchPlaceholder={locale === 'zh' ? '搜索…' : undefined}
                          noResultsLabel={locale === 'zh' ? '无结果' : undefined}
                          clearSearchLabel={locale === 'zh' ? '清除搜索' : undefined}
                          selectedSuffix={locale === 'zh' ? ' 已选' : undefined}
                        />
                      </div>
                      {chipHistory && (
                        <div className="flex min-w-0 flex-col space-y-1.5">
                          <LabelWithTooltip
                            htmlFor="date-picker"
                            label={s.compareRange}
                            tooltip={s.compareRangeHelp}
                          />
                          <DateRangePicker
                            dateRange={{
                              startDate: state.compareFrom ?? '',
                              endDate: state.compareTo ?? '',
                            }}
                            onChange={({ startDate, endDate }) => {
                              track('video_results_compare_range_changed', {
                                start_date: startDate,
                                end_date: endDate,
                              });
                              update({
                                compareFrom: startDate || null,
                                compareTo: endDate || null,
                              });
                            }}
                            placeholder={s.compareRangePlaceholder}
                            availableDates={options.dates}
                            isCheckingAvailableDates={loading}
                          />
                        </div>
                      )}
                    </div>
                  </ControlPanel>
                  <ControlPanel
                    legend={s.runContext}
                    className="lg:col-span-12"
                    data-testid="results-run-context"
                  >
                    <div className={RUN_CONTEXT_GRID}>
                      <DatePicker
                        label={s.date}
                        date={projection.run?.date}
                        onChange={(date) => update({ date, run: null })}
                        availableDates={options.dates}
                        isCheckingAvailableDates={loading}
                        isLatestRunSelected={projection.run?.id === projection.runs.at(-1)?.id}
                        onGoToLatestRun={() => update({ date: null, run: null })}
                      />
                      {projection.run && (
                        <RunField
                          runIds={dayRuns.map((run) => run.id)}
                          runs={Object.fromEntries(
                            dayRuns.map((run) => [
                              run.id,
                              {
                                conclusion: 'success',
                                runUrl: `https://github.com/SemiAnalysisAI/InferenceX/actions/runs/${run.id}`,
                              },
                            ]),
                          )}
                          selectedRunId={projection.run.id}
                          onSelect={(run, source) => {
                            if (!run) return;
                            track('video_results_run_selected', { source });
                            update({ date: projection.run!.date, run });
                          }}
                        />
                      )}
                    </div>
                  </ControlPanel>
                </MobileControlSection>
              </div>
            </div>
          </Card>
          <p role="status" className="sr-only">
            {loading ? s.loading : ''}
          </p>
          {error && (
            <div role="alert" className="flex flex-wrap items-center gap-3 text-sm">
              <span>{s.error}</span>
              <Button
                variant="outline"
                size="sm"
                onClick={() => {
                  track('video_results_retry');
                  retry();
                }}
              >
                {s.retry}
              </Button>
            </div>
          )}
          {state.unofficialRun && (
            <div
              className="flex min-w-0 flex-wrap items-center gap-x-3 gap-y-2 rounded-xl border border-destructive/60 bg-destructive/15 px-4 py-3 text-xs md:px-6"
              data-testid="results-overlay"
            >
              <span className="inline-flex items-center gap-2 font-medium">
                <span
                  aria-hidden="true"
                  className="inline-block size-2 shrink-0 rounded-full"
                  style={{ background: overlayRunColor(0) }}
                />
                {s.overlay} #{state.unofficialRun}
              </span>
              {namedSource === 'pending' ? (
                <span className="text-muted-foreground">{s.loading}</span>
              ) : namedSource === 'live' ? (
                <span className="text-muted-foreground">{s.overlayLive}</span>
              ) : (
                !deploymentCells.some((c) => c.point.runId === state.unofficialRun) && (
                  <span className="text-muted-foreground">{s.overlayMissing}</span>
                )
              )}
              <Button
                variant="ghost"
                size="sm"
                className="sm:ml-auto"
                data-testid="results-overlay-dismiss"
                onClick={() => {
                  // A workload only the named run publishes does not resolve without it.
                  const approved = resultProjection(points, { ...state, unofficialRun: null });
                  update({
                    unofficialRun: null,
                    ...(approved.workloadKey === null ? { workload: null } : {}),
                  });
                  track('video_results_overlay_dismissed');
                }}
              >
                {s.dismiss}
              </Button>
            </div>
          )}
          <ChartSection
            ref={deploymentsRef}
            aria-label={s.allDeployments}
            tabIndex={-1}
            id="results-deployments"
            data-testid="results-deployments"
            className="min-w-0 scroll-mt-24 rounded-xl"
            chartId={VIDEO_RESULTS_CHART_ID}
            analyticsPrefix="video_results"
            setIsLegendExpanded={setLegendExpanded}
            exportFileName="videogenx-results"
            hideImageExport={firstLoad || view !== 'chart'}
            leadingControls={
              <SegmentedToggle
                value={view}
                options={[
                  {
                    value: 'chart',
                    label: s.chart,
                    icon: <BarChart3 className="size-3.5" />,
                    testId: 'results-chart-view-btn',
                  },
                  {
                    value: 'table',
                    label: s.table,
                    icon: <Table2 className="size-3.5" />,
                    testId: 'results-table-view-btn',
                  },
                  ...(scaling.length > 0
                    ? [
                        {
                          value: 'scaling' as const,
                          label: s.scaling,
                          icon: <TrendingUp className="size-3.5" />,
                          testId: 'results-scaling-view-btn',
                        },
                      ]
                    : []),
                ]}
                onValueChange={(next) => {
                  startViewChange(() => setView(next));
                  track('video_results_view_changed', { view: next });
                }}
                ariaLabel={s.viewMode}
                testId="results-view-toggle"
                // Four segments wrap on a phone; one select keeps the toolbar to a row.
                variant={phone ? 'select' : 'segments'}
                className={phone ? 'w-full' : undefined}
              />
            }
            onExportCsv={() => {
              const link = document.createElement('a');
              link.href = csvUrl;
              link.download = 'videogenx-results.csv';
              link.click();
            }}
          >
            <div
              className="motion-stale flex min-w-0 flex-col gap-6"
              data-testid="video-results-chart-card"
              data-stale={chartStale || undefined}
              // The dim waits one fast beat, so a switch that draws at once never flickers.
              style={chartStale ? { transitionDelay: 'var(--motion-dur-fast)' } : undefined}
            >
              <Suspense fallback={chartSkeleton}>
                {view === 'scaling' ? (
                  tableCard(
                    s.scalingTitle,
                    s.scalingBasis,
                    <VideoScalingTable
                      lines={scaling}
                      basis={state.costBasis}
                      colorFor={colorFor}
                    />,
                  )
                ) : firstLoad ? (
                  chartSkeleton
                ) : view === 'table' ? (
                  tableCard(
                    s.tableTitle,
                    s.tableBasis,
                    <VideoResultsTable
                      clipLink={clipLink}
                      series={drawnSeries}
                      state={state}
                      history={chipHistory}
                      onOpen={openFromTable}
                    />,
                  )
                ) : (
                  <VideoResultsChart
                    cells={deploymentCells}
                    published={published}
                    history={chipHistory ? projection.history : null}
                    state={state}
                    colorFor={colorFor}
                    labels={labels}
                    onLabelsChange={setLabels}
                    legendExpanded={legendExpanded}
                    onLegendExpandedChange={setLegendExpanded}
                    onUpdate={update}
                    onOpen={openPoint}
                    onShowPoints={(gpu) => {
                      setPointsHardware(gpu);
                      track('video_results_legend_points_table_opened', { gpu });
                    }}
                    clipLink={clipLink}
                    phone={phone}
                    heading={cardHeading(
                      resultsMetricName(RESULTS_Y_METRICS[state.yMetric], locale, state.costTier),
                      `${s.vs} ${RESULTS_X_METRICS[xMetric].label[locale]}`,
                    )}
                    lossyNote={
                      <LossyQualityHint
                        lossy={seeChangesCell}
                        onSeeChanges={(lossy) => showOnStage(lossy, 'twin')}
                      />
                    }
                    footer={costContext()}
                  />
                )}
              </Suspense>
            </div>
          </ChartSection>
          {phone ? (
            // A phone folds the notes into one closed row, in the style of "How we score quality".
            <details
              className="group/how-to-read text-xs"
              data-testid="results-how-to-read"
              onToggle={(event) =>
                track('video_results_how_to_read_toggled', { enabled: event.currentTarget.open })
              }
            >
              <summary className="flex w-full cursor-pointer list-none items-center gap-2 rounded-lg border border-border/30 bg-card px-3 py-2.5 text-sm font-semibold group-open/how-to-read:rounded-b-none hover:bg-muted/10 [&::-webkit-details-marker]:hidden">
                <ChevronRight
                  aria-hidden="true"
                  className="size-3.5 shrink-0 transition-transform group-open/how-to-read:rotate-90"
                />
                <h2>{s.howToRead}</h2>
              </summary>
              <ul className="list-disc space-y-1.5 rounded-b-lg border border-t-0 border-border/30 bg-card p-3.5 pl-8 leading-relaxed text-muted-foreground">
                {s.howToReadItems.map((item) => (
                  <li key={item}>{item}</li>
                ))}
                <li data-testid="results-not-measured">{s.notMeasured}</li>
              </ul>
            </details>
          ) : (
            <Card>
              <section
                className="flex min-w-0 flex-col gap-3"
                aria-labelledby="results-how-to-read-title"
                data-testid="results-how-to-read"
              >
                <Heading as="h2" level="card" id="results-how-to-read-title">
                  {s.howToRead}
                </Heading>
                <ul className="list-disc space-y-1.5 pl-5 text-sm text-muted-foreground">
                  {s.howToReadItems.map((item) => (
                    <li key={item}>{item}</li>
                  ))}
                  <li data-testid="results-not-measured">{s.notMeasured}</li>
                </ul>
              </section>
            </Card>
          )}
          <footer className="flex flex-wrap justify-end gap-x-4 gap-y-1 border-t pt-4 text-xs text-muted-foreground">
            <a
              className="text-brand-fill hover:underline"
              href={csvUrl}
              download="videogenx-results.csv"
              onClick={() => track('video_results_csv_downloaded', { source: 'footer' })}
            >
              {s.csv}
            </a>
            <a
              className="text-brand-fill hover:underline"
              href={apiUrl}
              onClick={() => track('video_results_api_opened')}
            >
              {s.sources} · {s.api}
            </a>
          </footer>
        </div>
      </Activity>
      {pointsHardware !== null && (
        <Dialog open onOpenChange={(open) => !open && setPointsHardware(null)}>
          <DialogContent
            aria-describedby={undefined}
            data-testid="results-legend-points-dialog"
            className="flex max-h-[80vh] flex-col gap-3 sm:max-w-5xl"
          >
            <DialogHeader>
              <DialogTitle className="flex items-center gap-2 text-base">
                <span
                  aria-hidden="true"
                  className="size-3 shrink-0 rounded-full"
                  style={{ backgroundColor: colorFor(pointsHardware) }}
                />
                {hardwareLabel(pointsHardware)}
              </DialogTitle>
            </DialogHeader>
            <div className="min-h-0 overflow-y-auto">
              {/* The dialog opens outside a transition, so it waits for the table code here, not
                  at the page's boundary. */}
              <Suspense fallback={<Skeleton className="h-64 w-full" />}>
                <VideoResultsTable
                  series={plotSeries.filter((item) => item.hardwareKey === pointsHardware)}
                  state={state}
                  history={chipHistory}
                  searchable={false}
                  clipLink={
                    hidden.has(pointsHardware)
                      ? undefined
                      : {
                          onSelect: clipLink.onSelect,
                          onReveal: () => {
                            setPointsHardware(null);
                            requestReveal();
                          },
                        }
                  }
                  onOpen={(key) => {
                    setPointsHardware(null);
                    openPoint(key, 'legend_table');
                  }}
                />
              </Suspense>
            </div>
          </DialogContent>
        </Dialog>
      )}
    </div>
  );
}
