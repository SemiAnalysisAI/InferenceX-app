import { group as groupBy } from 'd3';
import { costTierOptionLabel } from '@/components/inference/metric-registry';
import { frontierArea } from '@/components/inference/utils/best-series-per-sku';
import { comparePrecisions } from '@/lib/benchmarks/default-precisions';
import { getModelSortIndex } from '@/lib/catalog/constants';
import { globalParetoFrontier } from '@/lib/charts/pareto-frontier';
import { chipConfigKey, isQueueing, losslessTwin, runtimeKey } from './deployment';
import { engineSort } from './engines';
import { costPerGpuHour, hardwareSort, type CostTier } from './hardware';
import { isLossy, optimizationsOf } from './optimizations';
import { leadPrecisionFirst, precisionOf } from './precision';
import { positive, videosPerGpuHour, type VideoPoint } from './metrics';
import type { ResultCell, ResultsState } from './results';

export type CostBasis = 'participating' | 'allocated';
export const COST_BASES: readonly CostBasis[] = ['participating', 'allocated'];

export interface ResultsMetricContext {
  basis: CostBasis;
}

const INFERENCE_TIER = { h: 'hyperscaler', r: 'rental', u: 'custom' } as const;
/** The one tier the inference chart has no name for: it prices measured energy, not GPU-hours. */
const ELECTRICITY = { en: 'Electricity Only – GPUs You Already Own', zh: '仅电费 - 已有 GPU' };

/** A tier's name as the inference chart writes it, so the two charts agree. */
export const costTierName = (tier: CostTier, locale: 'en' | 'zh'): string =>
  tier === 'e' ? ELECTRICITY[locale] : costTierOptionLabel(INFERENCE_TIER[tier], locale);

/** The clip every plotted deployment delivers. */
export interface ResultsClip {
  /** `frames / fps` to two decimals: 124 frames at 24 fps is 5.17 s, whatever length was requested. */
  seconds: number;
  frames: number;
  fps: number;
}

/** A valid clip decodes to exactly the recorded frames at the recorded rate; null unless both are recorded. */
export const clipLength = (frames: number | null, fps: number | null): ResultsClip | null =>
  frames !== null && fps !== null && frames > 0 && fps > 0
    ? { seconds: Number((frames / fps).toFixed(2)), frames, fps }
    : null;

interface ResultsChartMetric {
  label: { en: string; zh: string };
  /** The axis title once the plotted clip is known, so a latency names the clip it measures. */
  clipLabel?: (clip: ResultsClip) => { en: string; zh: string };
  /** A cost metric's name under each tier, so it names the dollar it divides by. */
  tierLabel?: Record<CostTier, { en: string; zh: string }>;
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
export const RESULTS_Y_METRIC_KEYS = [
  'usdPerClip',
  'usdPerVideoSecond',
  'videoSecondsPerDollar',
  'videosPerGpuHour',
  'kjPerClip',
] as const;
export type ResultsXMetric = (typeof RESULTS_X_METRIC_KEYS)[number];
export type ResultsYMetric = (typeof RESULTS_Y_METRIC_KEYS)[number];

export const RESULTS_X_METRICS: Record<ResultsXMetric, ResultsChartMetric> = {
  p50: {
    // "Time to generate", never "latency": the title also names the clip's own length in seconds.
    label: { en: 'Median time to generate one clip', zh: '生成一条视频的中位耗时' },
    clipLabel: ({ seconds, fps }) => ({
      en: `Median time to generate one ${seconds} s clip at ${fps} fps`,
      zh: `生成一段 ${seconds} 秒、${fps} fps 视频的中位耗时`,
    }),
    hoverLabel: { en: 'Median s', zh: '中位耗时 (s)' },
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

export const RESULTS_Y_METRICS: Record<ResultsYMetric, ResultsChartMetric> = {
  // The two units providers quote; `resultCell` models both, so the chart only reads them.
  usdPerClip: {
    label: { en: '$ per clip', zh: '每条视频成本 ($)' },
    tierLabel: {
      h: { en: '$ per clip (owned-GPU TCO)', zh: '每条视频的自有 GPU TCO 成本 ($)' },
      r: { en: '$ per clip (GPU rental)', zh: '每条视频的 GPU 租金成本 ($)' },
      u: { en: '$ per clip (your GPU rates)', zh: '按自定义 GPU 价格的每条视频成本 ($)' },
      e: { en: '$ per clip (GPU electricity)', zh: '每条视频的 GPU 电费 ($)' },
    },
    unit: '',
    better: 'lower',
    digits: 3,
    value: (cell, { basis }) => cell.cost[basis]?.perVideo ?? null,
  },
  usdPerVideoSecond: {
    label: { en: '$ per second of video', zh: '每秒视频成本 ($)' },
    tierLabel: {
      h: { en: '$ per second of video (owned-GPU TCO)', zh: '每秒视频的自有 GPU TCO 成本 ($)' },
      r: { en: '$ per second of video (GPU rental)', zh: '每秒视频的 GPU 租金成本 ($)' },
      u: {
        en: '$ per second of video (your GPU rates)',
        zh: '按自定义 GPU 价格的每秒视频成本 ($)',
      },
      e: { en: '$ per second of video (GPU electricity)', zh: '每秒视频的 GPU 电费 ($)' },
    },
    unit: '',
    better: 'lower',
    digits: 4,
    value: (cell, { basis }) => cell.cost[basis]?.perVideoSecond ?? null,
  },
  videoSecondsPerDollar: {
    label: { en: 'Video-seconds per $1 TCO', zh: '每 1 美元 TCO 生成的视频秒数' },
    tierLabel: {
      h: {
        en: 'Video-seconds per $1 of owned-GPU TCO',
        zh: '每 1 美元自有 GPU TCO 生成的视频秒数',
      },
      r: { en: 'Video-seconds per $1 of GPU rental', zh: '每 1 美元 GPU 租金生成的视频秒数' },
      u: {
        en: 'Video-seconds per $1 at your GPU rates',
        zh: '按自定义 GPU 价格每 1 美元生成的视频秒数',
      },
      e: { en: 'Video-seconds per $1 of GPU electricity', zh: '每 1 美元 GPU 电费生成的视频秒数' },
    },
    unit: '',
    better: 'higher',
    digits: 1,
    value: (cell, { basis }) => {
      const cost = cell.cost[basis]?.perVideoSecond ?? null;
      return cost === null || cost <= 0 ? null : 1 / cost;
    },
  },
  videosPerGpuHour: {
    label: { en: 'Videos per GPU-hour', zh: '每 GPU 小时生成视频数' },
    unit: '',
    better: 'higher',
    digits: 2,
    value: (cell, { basis }) => videosPerGpuHour(cell.clipsPerSecond, cell.point[basis]),
  },
  kjPerClip: {
    label: { en: 'GPU energy per valid clip', zh: '每条有效视频的 GPU 能耗' },
    unit: 'kJ',
    better: 'lower',
    digits: 1,
    value: (cell) => (cell.joulesPerClip === null ? null : cell.joulesPerClip / 1000),
  },
};

export const isResultsXMetric = (value: string | null): value is ResultsXMetric =>
  value !== null && Object.hasOwn(RESULTS_X_METRICS, value);
export const isResultsYMetric = (value: string | null): value is ResultsYMetric =>
  value !== null && Object.hasOwn(RESULTS_Y_METRICS, value);

export const plottedXMetric = (x: ResultsXMetric, history: boolean): ResultsXMetric =>
  (history && RESULTS_X_METRICS[x].rankOn) || x;

/** A metric's name without its unit: a cost names the dollar of `tier`, a latency the `clip` it measures. */
export const resultsMetricName = (
  metric: ResultsChartMetric,
  locale: 'en' | 'zh',
  tier: CostTier | null = null,
  clip: ResultsClip | null = null,
): string =>
  ((clip && metric.clipLabel?.(clip)) ?? (tier && metric.tierLabel?.[tier]) ?? metric.label)[
    locale
  ];

export function resultsMetricLabel(
  metric: ResultsChartMetric,
  locale: 'en' | 'zh',
  clip: ResultsClip | null = null,
  tier: CostTier | null = null,
): string {
  const name = resultsMetricName(metric, locale, tier, clip);
  return metric.unit ? `${name} (${metric.unit})` : name;
}

/** Why a cell has no Y value: its GPU has no rate under the tier, or its run no valid GPU power. */
export type ResultsUnplottedReason = 'rate' | 'power';

export interface ResultsUnplotted {
  reason: ResultsUnplottedReason;
  /** One chip per shown hardware and run channel, in hardware order. */
  chips: { hardwareKey: string; overlay: boolean; points: number }[];
}

/**
 * The shown cells the Y metric cannot place for lack of a rate or a power measurement, grouped
 * by reason, as the inference chart's notices name points a metric leaves out. Hidden hardware
 * and, with lossy lines off, lossy cells are not counted, since neither would be drawn anyway.
 * A cell missing a value for another reason (no throughput, say) is not filed under this one.
 */
export function resultsUnplotted(
  cells: readonly ResultCell[],
  state: Pick<
    ResultsState,
    'yMetric' | 'costTier' | 'costBasis' | 'hidden' | 'lossy' | 'userRates'
  >,
): ResultsUnplotted[] {
  const metric = RESULTS_Y_METRICS[state.yMetric];
  const reason: ResultsUnplottedReason | null = metric.tierLabel
    ? state.costTier === 'e'
      ? 'power'
      : 'rate'
    : state.yMetric === 'kjPerClip'
      ? 'power'
      : null;
  if (!reason) return [];
  const lacks = (cell: ResultCell, hardwareKey: string) =>
    reason === 'rate'
      ? costPerGpuHour(hardwareKey, state.costTier, state.userRates) === null
      : cell.joulesPerClip === null ||
        (metric.tierLabel !== undefined && !positive(cell.point.avgPowerW));
  const chips = new Map<string, ResultsUnplotted['chips'][number]>();
  for (const cell of cells) {
    const { hardwareKey } = cell.point;
    if (!hardwareKey || state.hidden.includes(hardwareKey)) continue;
    if (!state.lossy && isLossy(cell.point)) continue;
    if (metric.value(cell, { basis: state.costBasis }) !== null || !lacks(cell, hardwareKey))
      continue;
    const key = `${hardwareKey}|${cell.overlay}`;
    const chip = chips.get(key) ?? { hardwareKey, overlay: cell.overlay, points: 0 };
    chip.points += 1;
    chips.set(key, chip);
  }
  if (chips.size === 0) return [];
  return [
    {
      reason,
      chips: [...chips.values()].toSorted(
        (a, b) =>
          getModelSortIndex(a.hardwareKey) - getModelSortIndex(b.hardwareKey) ||
          a.hardwareKey.localeCompare(b.hardwareKey) ||
          Number(a.overlay) - Number(b.overlay),
      ),
    },
  ];
}

/** The clip every cell generates, or null when a cell lacks it or the cells disagree. */
export function resultsClip(cells: readonly ResultCell[]): ResultsClip | null {
  const [first] = cells;
  if (!first) return null;
  const frames = first.point.frameCount,
    fps = first.metadata.fps;
  return cells.every(({ point, metadata }) => point.frameCount === frames && metadata.fps === fps)
    ? clipLength(frames, fps)
    : null;
}

/** Run-qualified so a re-exported observation ID in a named run never opens the official cell. */
export const resultsPointKey = (cell: Pick<ResultCell, 'point'>): string =>
  `${cell.point.runId}:${cell.point.id}`;

/**
 * The cell a deployment detail opens: the deployment or Chip Config run `state.point` names, on
 * shown hardware. Undefined for an unknown or filtered-out key, which shows the overview.
 */
export const resultsDetailCell = (
  projection: Record<'cells' | 'overlayCells' | 'history', readonly ResultCell[]>,
  state: Pick<ResultsState, 'point' | 'hidden'>,
): ResultCell | undefined =>
  state.point === null
    ? undefined
    : [...projection.cells, ...projection.overlayCells, ...projection.history].find(
        (cell) =>
          !state.hidden.includes(cell.point.hardwareKey ?? '') &&
          resultsPointKey(cell) === state.point,
      );

export interface ResultsChartPoint {
  key: string;
  cell: ResultCell;
  x: number;
  y: number;
  /** On its series' Pareto frontier for the selected axes, or for `rankOn` when the x axis has one. */
  optimal: boolean;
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
  /** Plotted points: the frontier only when Optimal Only is on. */
  points: ResultsChartPoint[];
  /** Ascending x; a curve needs two or more. */
  frontier: ResultsChartPoint[];
  /** Deployments with both axis values, before Optimal Only. */
  measured: number;
  /** Drawn only as a drawn lossy line's lossless twin, so it never stands for its hardware. */
  twin?: boolean;
}

export interface ResultsChartSelection extends ResultsMetricContext {
  x: ResultsXMetric;
  y: ResultsYMetric;
  optimal: boolean;
  hidden: readonly string[];
  lossy: boolean;
}

export const resultsSelection = (state: ResultsState): ResultsChartSelection => ({
  x: state.xMetric,
  y: state.yMetric,
  basis: state.costBasis,
  optimal: state.optimal,
  hidden: state.hidden,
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

/** Points the chart can place: visible hardware with finite values on both axes. */
function plottedPoints(
  cells: readonly ResultCell[],
  selection: ResultsChartSelection,
): { hardwareKey: string; point: ResultsChartPoint }[] {
  const x = RESULTS_X_METRICS[selection.x],
    y = RESULTS_Y_METRICS[selection.y];
  return cells.flatMap((cell) => {
    const hardwareKey = cell.point.hardwareKey;
    if (hardwareKey === null || selection.hidden.includes(hardwareKey)) return [];
    const xValue = x.value(cell, selection),
      yValue = y.value(cell, selection);
    if (xValue === null || yValue === null || !Number.isFinite(xValue) || !Number.isFinite(yValue))
      return [];
    return [
      {
        hardwareKey,
        point: { key: resultsPointKey(cell), cell, x: xValue, y: yValue, optimal: false },
      },
    ];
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
  const groups = new Map<string, ResultsChartPoint[]>();
  for (const { point } of plottedPoints(cells, selection)) {
    const key = `${chipConfigKey(point.cell.point)}${point.cell.overlay ? '-overlay' : ''}`;
    groups.set(key, [...(groups.get(key) ?? []), { ...point, optimal: true }]);
  }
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
        frontier: ordered,
        measured: ordered.length,
      };
    })
    .toSorted(seriesOrder);
}

/** A hardware's official cells and a named run's cells are ranked apart. */
export const channelKey = (hardwareKey: string | null, overlay: boolean) =>
  `${hardwareKey}${overlay ? '-overlay' : ''}`;

const seriesKey = ({ point, overlay }: Pick<ResultCell, 'point' | 'overlay'>) =>
  `${point.hardwareKey}:${runtimeKey(point)}${overlay ? '-overlay' : ''}`;

/**
 * Each hardware's lossless series with the largest frontier area, per run channel and
 * precision: InferenceX's best-series rule. Precisions never rank against each other,
 * because no score yet compares an FP8 clip with its BF16 twin, so FP8 points never
 * decide the BF16 winner. A GPU never shows two engines: the BF16 winner (else the first
 * precision's) picks the channel's engine, and every other precision draws that engine's
 * own best line, or none. Ties keep the earlier series in display order.
 */
function bestPerHardware(
  series: readonly ResultsChartSeries[],
  selection: ResultsChartSelection,
): ResultsChartSeries[] {
  const maximizeX = RESULTS_X_METRICS[selection.x].better === 'higher',
    maximizeY = RESULTS_Y_METRICS[selection.y].better === 'higher';
  const rank = (pool: readonly ResultsChartSeries[]) => {
    const best = new Map<string, { item: ResultsChartSeries; area: number }>();
    for (const item of pool.toSorted(seriesOrder)) {
      const scope = `${channelKey(item.hardwareKey, item.overlay)}:${item.precision}`;
      const area = frontierArea(item.frontier, maximizeX, maximizeY);
      if (area > (best.get(scope)?.area ?? -1)) best.set(scope, { item, area });
    }
    return [...best.values()].map(({ item }) => item);
  };
  return rank(
    oneEnginePerChannel(
      rank(series).toSorted((a, b) => leadPrecisionFirst(a.precision, b.precision)),
      series,
    ),
  );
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
 * Series to plot, one per hardware, runtime and run channel, each with its own
 * deployment frontier so Optimal Only never lets one runtime hide another's.
 * Lossless series compete for each hardware's default line. Lossy series never
 * compete and appear only when requested, for the engine that GPU draws.
 */
export function resultsChartSeries(
  cells: readonly ResultCell[],
  selection: ResultsChartSelection,
): ResultsChartSeries[] {
  const x = RESULTS_X_METRICS[selection.x],
    y = RESULTS_Y_METRICS[selection.y];
  if (x.rankOn) return onAttributeAxis(cells, selection, x.rankOn);
  const groups = groupBy(plottedPoints(cells, selection), ({ point }) => seriesKey(point.cell));
  const series = [...groups].map(([key, plotted]): ResultsChartSeries => {
    const points = plotted.map(({ point }) => point);
    const frontier = globalParetoFrontier(points, x.better === 'higher', y.better === 'higher');
    for (const point of frontier) point.optimal = true;
    return {
      key,
      hardwareKey: plotted[0].hardwareKey,
      ...seriesRuntime(points[0].cell),
      overlay: points[0].cell.overlay,
      points: selection.optimal ? frontier : points,
      frontier,
      measured: points.length,
    };
  });
  const lossless = series.filter((item) => !item.lossy);
  const shown = bestPerHardware(lossless, selection);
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
 * deployments. Hidden hardware stays in, so the legend can still name its engines.
 */
export const resultsPlotSeries = (
  cells: readonly ResultCell[],
  history: readonly ResultCell[] | null,
  state: ResultsState,
): ResultsChartSeries[] =>
  (history ? resultsHistorySeries : resultsChartSeries)(history ?? cells, {
    ...resultsSelection(state),
    x: plottedXMetric(state.xMetric, history !== null),
    hidden: [],
  });

/**
 * Ranks the cells the axis can place on `rankOn`, then moves each point to its
 * attribute value. A deployment the axis cannot place never ranks, so it cannot
 * dominate a sibling and then vanish.
 */
function onAttributeAxis(
  cells: readonly ResultCell[],
  selection: ResultsChartSelection,
  rankOn: ResultsXMetric,
): ResultsChartSeries[] {
  const x = RESULTS_X_METRICS[selection.x];
  const placed = cells.filter((cell) => x.value(cell, selection) !== null);
  const ranked = resultsChartSeries(placed, { ...selection, x: rankOn, optimal: false });
  // More GPUs usually buy lower latency, so within one GPU count the slower
  // deployment comes first and the line keeps the latency frontier's order.
  const worseFirst = RESULTS_X_METRICS[rankOn].better === 'lower' ? -1 : 1;
  return ranked.map((item) => {
    const points = item.points
      .toSorted((a, b) => worseFirst * (a.x - b.x))
      .map((point) => ({ ...point, x: x.value(point.cell, selection)! }))
      .toSorted((a, b) => a.x - b.x);
    const frontier = points.filter((point) => point.optimal);
    return {
      ...item,
      points: selection.optimal ? frontier : points,
      frontier,
      measured: points.length,
    };
  });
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
  const series = resultsChartSeries(cells, { ...resultsSelection(state), hidden: [] }).filter(
    (item) => !item.twin,
  );
  const drawn = new Set(series.map((item) => item.key));
  const channels = new Set(series.map((item) => channelKey(item.hardwareKey, item.overlay)));
  return cells.filter(
    (cell) =>
      !channels.has(channelKey(cell.point.hardwareKey, cell.overlay)) || drawn.has(seriesKey(cell)),
  );
}

/**
 * The deployment the clip stage opens on in place of each clip lead: the lower-median latency
 * point of the lead's frontier, so the stage starts mid-curve (B200's 4 GPUs among 1, 2, 4 and 8)
 * instead of at the efficient end `leadCell` picks for cards, or at the costliest
 * fastest end. A lead whose series the chart does not draw opens as itself.
 */
export function stageOpenings(
  projection: Record<'cells' | 'overlayCells', readonly ResultCell[]>,
  state: ResultsState,
  leads: readonly VideoPoint[],
): VideoPoint[] {
  const series = resultsChartSeries([...projection.cells, ...projection.overlayCells], {
    ...resultsSelection(state),
    hidden: [],
  });
  return leads.map((lead) => {
    const key = seriesKey({ point: lead, overlay: lead.runId === state.unofficialRun });
    const frontier = (series.find((item) => !item.twin && item.key === key)?.frontier ?? [])
      .map(({ cell }) => cell.point)
      .filter((point) => point.p50 !== null && !isQueueing(point))
      .toSorted((a, b) => a.p50! - b.p50!);
    return frontier[Math.floor((frontier.length - 1) / 2)] ?? lead;
  });
}
