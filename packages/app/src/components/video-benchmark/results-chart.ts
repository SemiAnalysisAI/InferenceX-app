import { frontierArea } from '@/components/inference/utils/best-series-per-sku';
import { comparePrecisions } from '@/lib/benchmarks/default-precisions';
import { chipConfigKey, isQueueing, losslessTwin, runtimeKey } from './deployment';
import { engineSort } from './engines';
import { hardwareSort, type CostTier } from './hardware';
import { isLossy, optimizationsOf } from './optimizations';
import { precisionOf, REFERENCE_PRECISION } from './precision';
import { videosPerGpuHour, type VideoPoint } from './metrics';
import type { ResultCell, ResultsState } from './results';

export type CostBasis = 'participating' | 'allocated';
export const COST_BASES: readonly CostBasis[] = ['participating', 'allocated'];

export interface ResultsMetricContext {
  basis: CostBasis;
  tier: CostTier;
}

/** The clip length and frame rate every plotted deployment generates. */
export interface ResultsClip {
  seconds: number;
  fps: number;
}

export interface ResultsChartMetric {
  label: { en: string; zh: string };
  /** The axis title once the plotted clip is known, so a latency names the clip it measures. */
  clipLabel?: (clip: ResultsClip) => { en: string; zh: string };
  /** Its name under a hover-card value, which no axis title qualifies on the GPU axis. */
  hoverLabel?: { en: string; zh: string };
  /** Empty when the label already names the unit. */
  unit: string;
  better: 'lower' | 'higher';
  digits: number;
  scale?: 'log';
  rankOn?: ResultsXMetric;
  value: (cell: ResultCell, context: ResultsMetricContext) => number | null;
}

export const RESULTS_X_METRIC_KEYS = ['p50', 'gpus'] as const;
/** The race board's four metrics, one per-video-second family; the chart's y axis plots the selected one. */
export const RESULTS_Y_METRIC_KEYS = [
  'interactivity',
  'videoSecondsPerGpuHour',
  'centsPerVideoSecond',
  'kjPerVideoSecond',
] as const;
export type ResultsXMetric = (typeof RESULTS_X_METRIC_KEYS)[number];
export type ResultsYMetric = (typeof RESULTS_Y_METRIC_KEYS)[number];

/** A y metric names its race board tab, and the unit line under the chart title. */
export interface ResultsYMetricDef extends ResultsChartMetric {
  tab: { en: string; zh: string };
  caption: { en: string; zh: string };
  /** Written after a value: "0.265×", "2.69¢", "25.7 kJ". */
  suffix: string;
}

export const RESULTS_X_METRICS: Record<ResultsXMetric, ResultsChartMetric> = {
  p50: {
    label: { en: 'Median latency per clip', zh: '单条视频中位延迟' },
    clipLabel: ({ seconds, fps }) => ({
      en: `Median latency per ${seconds} s clip at ${fps} fps`,
      zh: `生成一段 ${seconds} 秒、${fps} fps 视频的中位延迟`,
    }),
    hoverLabel: { en: 'Median s', zh: '中位延迟 (s)' },
    unit: 's',
    better: 'lower',
    digits: 1,
    value: (cell) => cell.point.p50,
  },
  gpus: {
    label: { en: 'GPUs per deployment', zh: '每个部署的 GPU 数' },
    unit: '',
    better: 'lower',
    digits: 0,
    scale: 'log',
    rankOn: 'p50',
    value: ({ point }) =>
      point.participating !== null && point.participating > 0 ? point.participating : null,
  },
};

/**
 * Decoded output seconds per valid clip, the video-seconds every metric below divides by.
 * Requested duration is never a fallback, so a cell without decoded durations has none.
 */
export function clipSeconds(cell: ResultCell): number | null {
  return cell.videoSecondsPerSecond === null || cell.clipsPerSecond === null
    ? null
    : cell.videoSecondsPerSecond / cell.clipsPerSecond;
}

export const RESULTS_Y_METRICS: Record<ResultsYMetric, ResultsYMetricDef> = {
  interactivity: {
    label: { en: 'Interactivity (× real time)', zh: '交互性（实时速度的倍数）' },
    tab: { en: 'Interactivity', zh: '交互性' },
    caption: { en: '× real time', zh: '实时速度的倍数' },
    unit: '',
    suffix: '×',
    better: 'higher',
    digits: 2,
    scale: 'log',
    value: (cell) => {
      const seconds = clipSeconds(cell),
        p50 = cell.point.p50;
      return seconds === null || p50 === null || p50 <= 0 ? null : seconds / p50;
    },
  },
  videoSecondsPerGpuHour: {
    label: { en: 'Video-seconds per GPU-hour', zh: '每 GPU 小时生成的视频秒数' },
    tab: { en: 'Throughput', zh: '吞吐量' },
    caption: { en: 'Video-seconds per GPU-hour', zh: '每 GPU 小时生成的视频秒数' },
    unit: '',
    suffix: '',
    better: 'higher',
    digits: 0,
    value: (cell, { basis }) => {
      const videos = videosPerGpuHour(cell.clipsPerSecond, cell.point[basis]),
        seconds = clipSeconds(cell);
      return videos === null || seconds === null ? null : videos * seconds;
    },
  },
  centsPerVideoSecond: {
    label: { en: 'Cents per video-second', zh: '每视频秒成本（美分）' },
    tab: { en: 'Cost', zh: '成本' },
    caption: { en: '¢ per video-second', zh: '每视频秒成本（美分）' },
    unit: '',
    suffix: '¢',
    better: 'lower',
    digits: 2,
    value: (cell, { basis }) => {
      const dollars = cell.cost[basis]?.perVideoSecond ?? null;
      return dollars === null ? null : dollars * 100;
    },
  },
  kjPerVideoSecond: {
    label: { en: 'GPU energy per video-second', zh: '每视频秒 GPU 能耗' },
    tab: { en: 'Energy', zh: '能耗' },
    caption: {
      en: 'kJ per video-second, GPU board power',
      zh: '每视频秒能耗（kJ），仅计 GPU 板卡',
    },
    unit: 'kJ',
    suffix: ' kJ',
    better: 'lower',
    digits: 1,
    value: (cell) => {
      const seconds = clipSeconds(cell);
      return cell.joulesPerClip === null || seconds === null
        ? null
        : cell.joulesPerClip / 1000 / seconds;
    },
  },
};

/**
 * Old share links name the y metrics the chart plotted before the race board; each opens on
 * the board metric that measures the same thing per video-second.
 */
export const LEGACY_Y_METRICS: Readonly<Record<string, ResultsYMetric>> = {
  videosPerGpuHour: 'videoSecondsPerGpuHour',
  videoSecondsPerDollar: 'centsPerVideoSecond',
  kjPerClip: 'kjPerVideoSecond',
};

export const isResultsXMetric = (value: string | null): value is ResultsXMetric =>
  value !== null && Object.hasOwn(RESULTS_X_METRICS, value);
export const isResultsYMetric = (value: string | null): value is ResultsYMetric =>
  value !== null && Object.hasOwn(RESULTS_Y_METRICS, value);

export const plottedXMetric = (x: ResultsXMetric, history: boolean): ResultsXMetric =>
  (history && RESULTS_X_METRICS[x].rankOn) || x;

export function resultsMetricLabel(
  metric: ResultsChartMetric,
  locale: 'en' | 'zh',
  clip: ResultsClip | null = null,
): string {
  const label = (clip && metric.clipLabel?.(clip)) ?? metric.label;
  return metric.unit ? `${label[locale]} (${metric.unit})` : label[locale];
}

/** The clip every cell generates, or null when a cell lacks it or the cells disagree. */
export function resultsClip(cells: readonly ResultCell[]): ResultsClip | null {
  const first = cells[0]?.metadata;
  const seconds = first?.duration ?? null,
    fps = first?.fps ?? null;
  if (seconds === null || fps === null || seconds <= 0 || fps <= 0) return null;
  return cells.every(({ metadata }) => metadata.duration === seconds && metadata.fps === fps)
    ? { seconds, fps }
    : null;
}

/** Run-qualified so a re-exported observation ID in a named run never opens the official cell. */
export const resultsPointKey = (cell: Pick<ResultCell, 'point'>): string =>
  `${cell.point.runId}:${cell.point.id}`;

export interface ResultsChartPoint {
  key: string;
  cell: ResultCell;
  x: number;
  y: number;
}

export interface ResultsChartSeries {
  /** Unique per hardware, runtime (engine, optimizations and precision) and run channel. */
  key: string;
  hardwareKey: string;
  /** Serving engine; null when the cells did not record one. */
  engine: string | null;
  /** Declared runtime optimizations, sorted. */
  optimizations: readonly string[];
  /** Weight precision, such as `bf16`; each precision of a runtime is its own line, as in AgentX. */
  precision: string;
  /** Any optimization changes the generated video, so the series never ranks against exact ones. */
  lossy: boolean;
  overlay: boolean;
  /**
   * The line: at each GPU count the deployment the race board ranks there, by ascending x. A Chip
   * config history line is every run of one deployment, in measurement order.
   */
  points: ResultsChartPoint[];
  /** Deployments with both axis values, before one is kept per GPU count. */
  measured: number;
  /** Drawn only as a drawn lossy line's lossless twin, so it never stands for its hardware. */
  twin?: boolean;
}

export interface ResultsChartSelection extends ResultsMetricContext {
  x: ResultsXMetric;
  y: ResultsYMetric;
  lossy: boolean;
}

export const resultsSelection = (state: ResultsState): ResultsChartSelection => ({
  x: state.xMetric,
  y: state.yMetric,
  basis: state.costBasis,
  tier: state.costTier,
  lossy: state.lossy,
});

/** Series order: hardware, engine, precision, lossless before lossy, the named run after the official one. */
const seriesOrder = (a: ResultsChartSeries, b: ResultsChartSeries) =>
  hardwareSort(a.hardwareKey) - hardwareSort(b.hardwareKey) ||
  engineSort(a.engine) - engineSort(b.engine) ||
  comparePrecisions(a.precision, b.precision) ||
  Number(a.lossy) - Number(b.lossy) ||
  Number(a.overlay) - Number(b.overlay);

const seriesRuntime = (cell: ResultCell) => ({
  engine: cell.metadata.engine,
  optimizations: optimizationsOf(cell.point),
  precision: precisionOf(cell.point),
  lossy: isLossy(cell.point),
});

/** Values this close, as a fraction of the larger, tie: one GPU time split two ways can differ in its last bits. */
const TIE = 1e-9;

/** How far `a` is ahead of `b` on a metric with this direction; 0 when they tie. */
export function aheadBy(better: ResultsChartMetric['better'], a: number, b: number): number {
  const gap = better === 'higher' ? a - b : b - a;
  return Math.abs(gap) > TIE * Math.max(Math.abs(a), Math.abs(b)) ? gap : 0;
}

/**
 * Which of two deployments the race board ranks ahead on a metric: the better value, then fewer
 * GPUs, then the earlier run. Callers break a remaining tie on their own keys.
 */
export const boardOrder =
  (better: ResultsChartMetric['better']) =>
  (a: { cell: ResultCell; value: number }, b: { cell: ResultCell; value: number }): number => {
    const dateA = a.cell.metadata.date,
      dateB = b.cell.metadata.date;
    return (
      aheadBy(better, b.value, a.value) ||
      (a.cell.point.participating ?? 0) - (b.cell.point.participating ?? 0) ||
      Number(dateA === null) - Number(dateB === null) ||
      (dateA ?? '').localeCompare(dateB ?? '')
    );
  };

/** Points the chart can place: finite values on both axes. */
function plottedPoints(
  cells: readonly ResultCell[],
  selection: ResultsChartSelection,
): { hardwareKey: string; point: ResultsChartPoint }[] {
  const x = RESULTS_X_METRICS[selection.x],
    y = RESULTS_Y_METRICS[selection.y];
  return cells.flatMap((cell) => {
    const hardwareKey = cell.point.hardwareKey;
    if (hardwareKey === null) return [];
    const xValue = x.value(cell, selection),
      yValue = y.value(cell, selection);
    if (xValue === null || yValue === null || !Number.isFinite(xValue) || !Number.isFinite(yValue))
      return [];
    return [{ hardwareKey, point: { key: resultsPointKey(cell), cell, x: xValue, y: yValue } }];
  });
}

/**
 * Chip Config history: one series per selected deployment, its runs in measurement
 * order and joined by a line, and a separate series for the named overlay run.
 * Every run is plotted; nothing is dominated.
 */
export function resultsHistorySeries(
  cells: readonly ResultCell[],
  selection: ResultsChartSelection,
): ResultsChartSeries[] {
  const groups = Map.groupBy(
    plottedPoints(cells, selection).map(({ point }) => point),
    (point) => `${chipConfigKey(point.cell.point)}${point.cell.overlay ? '-overlay' : ''}`,
  );
  return [...groups]
    .map(([key, points]) => {
      const ordered = points.toSorted((a, b) =>
        (a.cell.point.observedAt ?? '').localeCompare(b.cell.point.observedAt ?? ''),
      );
      return {
        key,
        hardwareKey: ordered[0].cell.point.hardwareKey!,
        ...seriesRuntime(ordered[0].cell),
        overlay: ordered[0].cell.overlay,
        points: ordered,
        measured: ordered.length,
      };
    })
    .toSorted(seriesOrder);
}

/** A hardware's official cells and a named run's cells are ranked apart. */
const channelKey = (hardwareKey: string | null, overlay: boolean) =>
  `${hardwareKey}${overlay ? '-overlay' : ''}`;

export const seriesKey = ({ point, overlay }: Pick<ResultCell, 'point' | 'overlay'>) =>
  `${point.hardwareKey}:${runtimeKey(point)}${overlay ? '-overlay' : ''}`;

/**
 * Each hardware's lossless series with the largest Pareto frontier area over all its
 * deployments, per run channel and precision: InferenceX's best-series rule. Precisions never
 * rank against each other, because no score yet compares an FP8 clip with its BF16 twin, so FP8
 * points never decide the BF16 winner. A GPU never shows two engines: the BF16 winner (else the
 * first precision's) picks the channel's engine, and every other precision draws that engine's
 * own best line, or none. Ties keep the earlier series in display order.
 */
function bestPerHardware(
  series: readonly ResultsChartSeries[],
  selection: ResultsChartSelection,
  measured: ReadonlyMap<string, readonly ResultsChartPoint[]>,
): ResultsChartSeries[] {
  const maximizeX = RESULTS_X_METRICS[selection.x].better === 'higher',
    maximizeY = RESULTS_Y_METRICS[selection.y].better === 'higher';
  const rank = (pool: readonly ResultsChartSeries[]) => {
    const best = new Map<string, { item: ResultsChartSeries; area: number }>();
    for (const item of pool.toSorted(seriesOrder)) {
      const scope = `${channelKey(item.hardwareKey, item.overlay)}:${item.precision}`;
      const area = frontierArea(measured.get(item.key) ?? [], maximizeX, maximizeY);
      if (area > (best.get(scope)?.area ?? -1)) best.set(scope, { item, area });
    }
    return [...best.values()].map(({ item }) => item);
  };
  const leadFirst = (a: ResultsChartSeries, b: ResultsChartSeries) =>
    Number(b.precision === REFERENCE_PRECISION) - Number(a.precision === REFERENCE_PRECISION) ||
    comparePrecisions(a.precision, b.precision);
  return rank(oneEnginePerChannel(rank(series).toSorted(leadFirst), series));
}

/**
 * The series of `pool` whose engine is the one `ordered` names first for their hardware and
 * run channel, so no GPU ever shows two serving engines. A named run is ranked on its own,
 * so its engine differing from the official one is not a second engine.
 */
function oneEnginePerChannel(
  ordered: readonly ResultsChartSeries[],
  pool: readonly ResultsChartSeries[],
): ResultsChartSeries[] {
  const engines = new Map<string, string | null>();
  for (const item of ordered) {
    const channel = channelKey(item.hardwareKey, item.overlay);
    if (!engines.has(channel)) engines.set(channel, item.engine);
  }
  return pool.filter((item) => {
    const channel = channelKey(item.hardwareKey, item.overlay);
    return !engines.has(channel) || engines.get(channel) === item.engine;
  });
}

/**
 * Series to plot, one per hardware, runtime and run channel, each joining the deployment the race
 * board ranks at each GPU count. Lossless runtimes compete for each hardware's line on the area
 * under their latency frontier. Lossy series never compete and appear only when requested, for
 * the engine that GPU draws, each with the lossless line it is compared with.
 */
export function resultsChartSeries(
  cells: readonly ResultCell[],
  selection: ResultsChartSelection,
): ResultsChartSeries[] {
  const x = RESULTS_X_METRICS[selection.x],
    y = RESULTS_Y_METRICS[selection.y];
  if (x.rankOn) return onAttributeAxis(cells, selection, x.rankOn);
  const order = boardOrder(y.better);
  const deployments = new Map<string, ResultsChartPoint[]>();
  const groups = Map.groupBy(plottedPoints(cells, selection), ({ point }) => seriesKey(point.cell));
  const series = [...groups].map(([key, plotted]): ResultsChartSeries => {
    const measured = plotted.map(({ point }) => point);
    deployments.set(key, measured);
    const points = [...Map.groupBy(measured, (point) => point.cell.point.participating).values()]
      .map(
        (atCount) =>
          atCount.toSorted(
            (a, b) =>
              order({ cell: a.cell, value: a.y }, { cell: b.cell, value: b.y }) ||
              a.key.localeCompare(b.key),
          )[0],
      )
      .toSorted((a, b) => a.x - b.x);
    return {
      key,
      hardwareKey: plotted[0].hardwareKey,
      ...seriesRuntime(measured[0].cell),
      overlay: measured[0].cell.overlay,
      points,
      measured: measured.length,
    };
  });
  const lossless = series.filter((item) => !item.lossy);
  const shown = bestPerHardware(lossless, selection, deployments);
  // Lossy lines show only for the engine a GPU's Best line draws, or its first engine without one.
  const lossy = selection.lossy
    ? oneEnginePerChannel(
        [...shown, ...series.filter((item) => item.lossy).toSorted(seriesOrder)],
        series.filter((item) => item.lossy),
      )
    : [];
  // A lossy line keeps the lossless line it is compared with, even where another engine leads.
  const pool = cells.map((cell) => cell.point);
  const twinKeys = new Set(
    lossy.flatMap((item) =>
      item.points.flatMap(({ cell }) => {
        const twin = losslessTwin(cell.point, pool);
        return twin ? [seriesKey({ point: twin, overlay: cell.overlay })] : [];
      }),
    ),
  );
  const twins = lossless
    .filter((item) => twinKeys.has(item.key) && !shown.includes(item))
    .map((item) => ({ ...item, twin: true }));
  return [...shown, ...twins, ...lossy].toSorted(seriesOrder);
}

/**
 * The series the results chart plots: Chip config runs when `history` is set, else the
 * deployments.
 */
export const resultsPlotSeries = (
  cells: readonly ResultCell[],
  history: readonly ResultCell[] | null,
  state: ResultsState,
): ResultsChartSeries[] =>
  (history ? resultsHistorySeries : resultsChartSeries)(history ?? cells, {
    ...resultsSelection(state),
    x: plottedXMetric(state.xMetric, history !== null),
  });

/**
 * Picks the engine and each GPU count's deployment on `rankOn`, then moves each point to its
 * attribute value. A deployment the axis cannot place never ranks, so it cannot win a
 * hardware's line and then vanish.
 */
function onAttributeAxis(
  cells: readonly ResultCell[],
  selection: ResultsChartSelection,
  rankOn: ResultsXMetric,
): ResultsChartSeries[] {
  const x = RESULTS_X_METRICS[selection.x];
  const placed = cells.filter((cell) => x.value(cell, selection) !== null);
  return resultsChartSeries(placed, { ...selection, x: rankOn }).map((item) => ({
    ...item,
    points: item.points
      .map((point) => ({ ...point, x: x.value(point.cell, selection)! }))
      .toSorted((a, b) => a.x - b.x),
  }));
}

/**
 * Cells that may stand for their hardware in cards and clips: those of
 * a runtime the chart draws for that hardware and run channel, other than a lossy
 * line's twin, so they name the chart's engine. A channel the chart draws nothing for
 * keeps every cell. The page, its server seed and the overview API all pick clips
 * from these cells.
 */
export function chartedCells(
  projection: Record<'cells' | 'overlayCells', readonly ResultCell[]>,
  state: ResultsState,
): ResultCell[] {
  const cells = [...projection.cells, ...projection.overlayCells];
  const series = resultsChartSeries(cells, resultsSelection(state)).filter((item) => !item.twin);
  const drawn = new Set(series.map((item) => item.key));
  const channels = new Set(series.map((item) => channelKey(item.hardwareKey, item.overlay)));
  return cells.filter(
    (cell) =>
      !channels.has(channelKey(cell.point.hardwareKey, cell.overlay)) || drawn.has(seriesKey(cell)),
  );
}

/**
 * The deployment the clip stage opens on in place of each clip lead: the lower-median latency
 * deployment of the lead's chart line, so the stage starts mid-line (B200's 4 GPUs among 1, 2, 4
 * and 8) instead of at the efficient end `leadCell` picks for cards, or at the costliest fastest
 * end. A lead whose series the chart does not draw opens as itself.
 */
export function stageOpenings(
  projection: Record<'cells' | 'overlayCells', readonly ResultCell[]>,
  state: ResultsState,
  leads: readonly VideoPoint[],
): VideoPoint[] {
  const series = resultsChartSeries(
    [...projection.cells, ...projection.overlayCells],
    resultsSelection(state),
  );
  return leads.map((lead) => {
    const key = seriesKey({ point: lead, overlay: lead.runId === state.unofficialRun });
    const line = (series.find((item) => !item.twin && item.key === key)?.points ?? [])
      .map(({ cell }) => cell.point)
      .filter((point) => point.p50 !== null && !isQueueing(point))
      .toSorted((a, b) => a.p50! - b.p50!);
    return line[Math.floor((line.length - 1) / 2)] ?? lead;
  });
}
