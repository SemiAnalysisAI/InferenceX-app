/**
 * The stock chart's goals and frontier for optional themes, from the stock chart code alone.
 *
 * Given the active y-metric key and x-axis mode, this answers what the stock chart answers:
 * which corner its roofline points to (so whether each axis is maximised or minimised), which
 * visible points sit on its global Pareto frontier, and which points its per-series roofline
 * lines pass through. It never reads axis label text: two cost tiers share one label, and an
 * x-axis label like "Median End-to-end Latency (s)" does not carry the direction.
 *
 * The rules mirror stock, step for step:
 * - chart: the 'interactivity' mode renders the interactivity chart; 'ttft', 'e2e' and the derived
 *   'e2e-normalized-interactivity' mode render the e2e chart (ChartDisplay.visibleGraphs);
 * - corner: the chart definition's `${y}_roofline` (metric-registry rooflineDirection), flipped
 *   when the resolved x field leaves the chart's natural x, except a TTFT x on the e2e chart
 *   (useChartData rooflineOverrides), then mirrored for the derived mode (ChartDisplay
 *   derivedModeRoofline);
 * - axes: maximise x = paretoMaximizesX(corner); maximise y = the corner is an upper one
 *   (ScatterGraph's global Pareto highlight);
 * - global frontier: globalParetoFrontier over the visible frontier-eligible points;
 * - roofline: per stock series key and run date, chartFrontier (or the upper power envelope for
 *   measured-power metrics), as ScatterGraph draws it.
 *
 * Pure apart from `readStockGoals`, which reads the active chart controls from the page.
 */
import {
  derivedModeRoofline,
  flipRooflineDirection,
  type RooflineDirection,
  type XAxisMode,
} from '@/components/inference/hooks/chart-data-core';
import chartDefinitions from '@/components/inference/metric-registry';
import type { ChartDefinition, InferenceData } from '@/components/inference/types';
import { scatterSeriesKey } from '@/components/inference/utils/point-identity';
import {
  chartFrontier,
  isPowerCurveMetric,
  isPowerGaugeSeries,
  upperPowerEnvelope,
} from '@/components/inference/utils/powerCurves';
import {
  resolveXAxisField,
  type FixedSequenceStatistic,
} from '@/components/inference/utils/resolveXAxisField';
import { isFrontierEligible, paretoMaximizesX } from '@/lib/charts/chart-utils';
import { globalParetoFrontier } from '@/lib/charts/pareto-frontier';

export interface StockView {
  /** Y metric: a config key (`y_costh`) or a registry key (`costh`). */
  yMetric: string;
  xAxisMode: XAxisMode;
  /** Agentic sequences plot percentile fields. */
  agentic?: boolean;
  /** Agentic percentile (`p75` | `p90`). */
  percentile?: string;
  /** Fixed-sequence service statistic. */
  fixedSequenceStatistic?: FixedSequenceStatistic;
}

export interface StockGoals {
  chartType: 'interactivity' | 'e2e';
  /** The y metric's config key. */
  yKey: string;
  /** The data field the x-axis plots. */
  xField: string;
  /** The roofline corner the stock chart uses. */
  direction: RooflineDirection;
  maximizeX: boolean;
  maximizeY: boolean;
  /** Measured-power metrics draw an upper envelope instead of a roofline. */
  powerEnvelope: boolean;
}

/** A plotted point: x and y as drawn, plus what stock groups series by. */
export interface StockPoint {
  x?: number;
  y?: number;
  hwKey?: string | number;
  precision?: string;
  date?: string;
}

const configKey = (metric: string) => (metric.startsWith('y_') ? metric : `y_${metric}`);

/** The direction of each axis on the stock chart for this view, or null if it has no roofline. */
export function stockGoals(view: StockView): StockGoals | null {
  const yKey = configKey(view.yMetric);
  const chartType = view.xAxisMode === 'interactivity' ? 'interactivity' : 'e2e';
  const chartDef = (chartDefinitions as ChartDefinition[]).find((d) => d.chartType === chartType);
  if (!chartDef) return null;
  const configured = chartDef[`${yKey}_roofline` as keyof ChartDefinition] as
    | RooflineDirection
    | undefined;
  if (!configured) return null;
  const resolved = resolveXAxisField(chartDef, yKey, null, {
    isAgentic: Boolean(view.agentic),
    percentile: view.percentile ?? 'p90',
    xAxisMode: view.xAxisMode,
    fixedSequenceStatistic: view.fixedSequenceStatistic,
  });
  const flipped =
    resolved.xAxisField !== resolved.naturalX &&
    !(chartDef.chartType === 'e2e' && resolved.isTtftOverride);
  let direction = flipped ? flipRooflineDirection(configured) : configured;
  if (view.xAxisMode === 'e2e-normalized-interactivity' && chartDef.chartType === 'e2e')
    direction = derivedModeRoofline(direction, true) ?? direction;
  return {
    chartType,
    yKey,
    xField: String(resolved.xAxisField),
    direction,
    maximizeX: paretoMaximizesX(direction),
    maximizeY: direction.startsWith('upper'),
    powerEnvelope: isPowerCurveMetric(yKey),
  };
}

type Plotted<T> = T & { x: number; y: number };
const plotted = <T extends StockPoint>(r: T): r is Plotted<T> =>
  typeof r.x === 'number' && typeof r.y === 'number' && isFrontierEligible(r as { x: number });

/**
 * The global Pareto frontier the stock chart highlights: the visible, frontier-eligible points no
 * other visible point beats on both axes in the stock directions. Sorted by x.
 */
export function stockGlobalFrontier<T extends StockPoint>(
  visible: readonly T[],
  goals: StockGoals,
): Plotted<T>[] {
  return globalParetoFrontier(visible.filter(plotted), goals.maximizeX, goals.maximizeY);
}

/**
 * The points the stock roofline lines pass through, per series (hardware key and precision) and
 * run date; for measured-power metrics, the upper power envelope the chart draws instead.
 */
export function stockRooflinePoints<T extends StockPoint>(
  visible: readonly T[],
  goals: StockGoals,
): Set<T> {
  const groups = new Map<string, Map<string, T[]>>();
  for (const r of visible) {
    const series = scatterSeriesKey(r as unknown as InferenceData);
    let byDate = groups.get(series);
    if (!byDate) groups.set(series, (byDate = new Map()));
    const date = r.date ?? '';
    const bucket = byDate.get(date);
    if (bucket) bucket.push(r);
    else byDate.set(date, [r]);
  }
  const on = new Set<T>();
  for (const byDate of groups.values())
    for (const bucket of byDate.values()) {
      // Stock's front helpers sort their input; hand them copies of the list.
      const points = [...bucket] as unknown as InferenceData[];
      const front = goals.powerEnvelope
        ? upperPowerEnvelope(points, goals.direction, isPowerGaugeSeries(goals.yKey, points[0]))
        : chartFrontier(points, goals.direction);
      for (const p of front) on.add(p as unknown as T);
    }
  return on;
}

const isXAxisMode = (mode: string | undefined): mode is XAxisMode =>
  mode === 'interactivity' ||
  mode === 'e2e' ||
  mode === 'ttft' ||
  mode === 'e2e-normalized-interactivity';

const controlValue = (testId: string) =>
  document.querySelector<HTMLElement>(`[data-testid="${testId}"][data-value]`)?.dataset.value;

/**
 * The goals of the inference chart on the page, read from its stock controls. Null when the page
 * has no y-metric control or the metric has no roofline; callers should then skip anything that
 * ranks runs as better or worse.
 */
export function readStockGoals(): StockGoals | null {
  const yMetric = controlValue('yaxis-metric-selector');
  if (!yMetric) return null;
  const mode = controlValue('x-axis-mode-selector');
  const statistic = controlValue('fixed-sequence-statistic-selector');
  return stockGoals({
    yMetric,
    xAxisMode: isXAxisMode(mode) ? mode : 'interactivity',
    agentic: controlValue('scenario-selector') === 'agentic-traces',
    percentile: new URLSearchParams(window.location.search).get('i_pctl') ?? undefined,
    fixedSequenceStatistic: statistic === 'mean' || statistic === 'median' ? statistic : undefined,
  });
}

/** Sort comparator that puts the best y first under these goals. */
export const bestYFirst =
  (goals: Pick<StockGoals, 'maximizeY'>) =>
  (a: { y: number }, b: { y: number }): number =>
    goals.maximizeY ? b.y - a.y : a.y - b.y;

/** The run with the best y under these goals, or undefined for an empty list. */
export function bestByY<T extends { y: number }>(
  points: readonly T[],
  goals: Pick<StockGoals, 'maximizeY'>,
): T | undefined {
  let best: T | undefined;
  for (const p of points) if (!best || (goals.maximizeY ? p.y > best.y : p.y < best.y)) best = p;
  return best;
}
