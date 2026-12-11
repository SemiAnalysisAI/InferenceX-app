import type { Locale } from '@/lib/i18n/i18n';
import { CLIP_BASIS_FIELDS, POWER_BASIS_FIELDS } from '@/lib/power/power-basis';
import type { QueryStatistic } from '@/lib/power/query-energy';

import {
  changeMeasuredMetricConfig,
  getMeasuredMetricConfig,
  queryStatisticOf,
} from '../measured-metric-config';
import type { PowerCompare } from '../types';
import { powerCompareVariants } from '../utils/power-compare';

/** The four PowerX views; each maps onto existing metric + compare state, so no new URL param. */
export type PowerXView = 'energy' | 'power' | 'breakdown' | 'time';
export const POWERX_VIEWS = [
  'energy',
  'power',
  'breakdown',
  'time',
] as const satisfies readonly PowerXView[];
/**
 * The view id analytics events carry. Power draw and Breakdown were `draw` and `where`
 * before the rename; events keep those values on purpose, so existing PowerX tab series
 * do not split in two at the release. Nothing else reads view ids from outside: links
 * encode the view through `i_metric` + `i_pcompare`.
 */
export const POWERX_VIEW_ANALYTICS_ID = {
  energy: 'energy',
  power: 'draw',
  breakdown: 'where',
  time: 'time',
} as const satisfies Record<PowerXView, string>;

/** The three boundaries the Boundary toggle names: GPU only, IT (no PUE), Facility. */
type PowerXBoundary = 'gpu' | 'it' | 'system';
/** Boundary on the Energy view: one boundary, or all three on one chart. */
export type PowerXCount = PowerXBoundary | 'both';
/** What one unit of energy is charged to on the Energy view. */
export type EnergyPer = 'output' | 'input' | 'total' | 'active' | 'query' | 'clip';

type BoundaryMetrics = Record<PowerXBoundary, string>;

/**
 * The Energy view's metric for each Energy per unit and boundary. Total and output tokens and
 * queries and video clips have IT and facility boundaries; input tokens and AgentX active tokens
 * are GPU-only readings.
 */
const ENERGY_METRICS = {
  total: {
    gpu: 'y_measuredJPerTotalToken',
    it: 'y_itModeledJPerTotalToken',
    system: 'y_utilityModeledJPerTotalToken',
  },
  output: {
    gpu: 'y_measuredJPerOutputToken',
    it: 'y_itModeledJPerOutputToken',
    system: 'y_utilityModeledJPerOutputToken',
  },
  input: { gpu: 'y_measuredJPerInputToken' },
  active: { gpu: 'y_measuredJPerActiveToken' },
  query: {
    gpu: 'y_measuredWhPerSuccessfulQuery',
    it: 'y_itModeledWhPerSuccessfulQuery',
    system: 'y_utilityModeledWhPerSuccessfulQuery',
  },
  clip: {
    gpu: 'y_measuredKjPerClip',
    it: 'y_itModeledKjPerClip',
    system: 'y_utilityModeledKjPerClip',
  },
} as const satisfies Record<EnergyPer, Partial<BoundaryMetrics> & Pick<BoundaryMetrics, 'gpu'>>;

/**
 * Energy is charged to every token by default. Aggregated serving runs prefill and decode
 * on the same GPUs, so their joules cannot be split by phase and J per output token would
 * bill the prompt to the output.
 */
const DEFAULT_ENERGY_PER = 'total' satisfies EnergyPer;

export const POWERX_DEFAULT_METRIC = ENERGY_METRICS[DEFAULT_ENERGY_PER].gpu;

/** Metric keys behind each view/boundary pair; the Energy view opens on the default unit. */
export const VIEW_METRICS: Record<Exclude<PowerXView, 'time'>, BoundaryMetrics> = {
  power: { gpu: 'y_measuredAvgPower', it: 'y_itModeledWatts', system: 'y_utilityModeledWatts' },
  energy: ENERGY_METRICS[DEFAULT_ENERGY_PER],
  breakdown: { gpu: 'y_measuredAvgPower', it: 'y_measuredAvgPower', system: 'y_measuredAvgPower' },
};

/** True when the unit has IT and facility boundaries; only token units also have the provisioned bound. */
export function energyPerHasBoundaries(per: EnergyPer): boolean {
  return 'it' in ENERGY_METRICS[per];
}

function energyMetric(per: EnergyPer, boundary: PowerXBoundary, from?: string): string {
  const metrics: Partial<BoundaryMetrics> = ENERGY_METRICS[per];
  const metric = metrics[boundary] ?? ENERGY_METRICS[per].gpu;
  // A boundary switch keeps the per-query median or P90.
  const statistic = from === undefined ? 'average' : queryStatisticOf(from);
  return per === 'query' && statistic !== 'average'
    ? changeMeasuredMetricConfig(metric, { statistic })
    : metric;
}

const MEAN_QUERY_TITLE = {
  en: 'Measured Wh per Query (Mean)',
  zh: '每次请求实测瓦时能耗（均值）',
} as const satisfies Record<Locale, string>;

/** PowerX names the per-query statistic in the GPU mean's title too; /infx keeps the shared title. */
export function powerXChartTitle(metric: string, title: string, locale: Locale): string {
  return metric === ENERGY_METRICS.query.gpu ? MEAN_QUERY_TITLE[locale] : title;
}

/** The Energy view's per-query statistic toggle: the mean, or the request median or P90. */
export function selectPowerXQueryStatistic(
  next: QueryStatistic,
  current: PowerXSelection,
): PowerXSelection {
  return {
    metric: changeMeasuredMetricConfig(current.metric, { statistic: next }),
    compare: current.compare,
  };
}

/** The unit an overlay of boundaries draws on: the current one, or the default when it has none. */
function boundaryEnergyPer(metric: string): EnergyPer {
  const per = energyPerFor(metric);
  return energyPerHasBoundaries(per) ? per : DEFAULT_ENERGY_PER;
}

/** The unit the rated pair draws on: queries have boundaries but no provisioned bound. */
function ratedEnergyPer(metric: string): EnergyPer {
  const per = boundaryEnergyPer(metric);
  return powerXRatedAvailable(ENERGY_METRICS[per].gpu) ? per : DEFAULT_ENERGY_PER;
}

/** The compare mode behind the Breakdown view (`i_pcompare=breakdown`). */
export const BREAKDOWN_COMPARE = 'breakdown' satisfies PowerCompare;

const POWER_TIMELINE_METRIC = 'y_measuredPowerTimeline';
export const POWER_PERCENT_TDP_METRIC = 'y_measuredPowerPercentTdp';

export function energyPerFor(metric: string): EnergyPer {
  if (metric.endsWith('JPerInputToken')) return 'input';
  if (metric.endsWith('JPerTotalToken')) return 'total';
  if (metric.endsWith('JPerActiveToken')) return 'active';
  if (metric.endsWith('PerSuccessfulQuery')) return 'query';
  if (metric.endsWith('PerClip')) return 'clip';
  return 'output';
}

export function powerXViewFor(metric: string, compare: PowerCompare): PowerXView | null {
  const config = getMeasuredMetricConfig(metric);
  if (!config) return null;
  // The breakdown stacks are the Breakdown view; a boundary overlay (Boundary: All, the rated
  // pair, or a share link's five lines) and the per-role lines a GPU role draws stay on
  // the metric's own view. Old `i_pcompare=roles` links are rewritten onto `i_role`.
  if (compare === 'breakdown') return 'breakdown';
  if (config.family === 'energy') return 'energy';
  return config.display === 'timeline' ? 'time' : 'power';
}

export function powerXBoundaryFor(metric: string): PowerXBoundary {
  const basis = getMeasuredMetricConfig(metric)?.basis;
  if (basis === 'gpu-measured') return 'gpu';
  return basis === 'it-modeled' ? 'it' : 'system';
}

export interface PowerXSelection {
  metric: string;
  compare: PowerCompare;
}

/** The metric + compare pair a view tab selects, keeping the current boundary where it applies. */
export function selectPowerXView(next: PowerXView, current: PowerXSelection): PowerXSelection {
  const view = powerXViewFor(current.metric, current.compare);
  if (next === view) return current;
  if (next === 'time') return { metric: POWER_TIMELINE_METRIC, compare: 'none' };
  const boundary = powerXBoundaryFor(current.metric);
  if (next === 'breakdown')
    return { metric: VIEW_METRICS.breakdown.gpu, compare: BREAKDOWN_COMPARE };
  return { metric: VIEW_METRICS[next][boundary], compare: 'none' };
}

export function powerXCountFor(metric: string, compare: PowerCompare): PowerXCount {
  return compare === 'boundaries' || compare === 'all' ? 'both' : powerXBoundaryFor(metric);
}

/**
 * The Boundary toggle (GPU only | IT (no PUE) | Facility | All) on the Energy and Power draw
 * views. All overlays the three boundaries on the view's own chart: GPU only solid,
 * IT dashed and Facility dash-dot per chip.
 */
export function selectPowerXCount(next: PowerXCount, current: PowerXSelection): PowerXSelection {
  const view = powerXViewFor(current.metric, current.compare);
  if (next === 'both') {
    return {
      metric:
        view === 'power'
          ? VIEW_METRICS.power.gpu
          : energyMetric(boundaryEnergyPer(current.metric), 'gpu', current.metric),
      compare: 'boundaries',
    };
  }
  if (view === 'power') return { metric: VIEW_METRICS.power[next], compare: 'none' };
  const per = next === 'gpu' ? energyPerFor(current.metric) : boundaryEnergyPer(current.metric);
  return { metric: energyMetric(per, next, current.metric), compare: 'none' };
}

/**
 * True when the all-in provisioned line exists for the metric: it is a J per output or
 * total token series, so W per GPU has no rated pair to draw.
 */
export function powerXRatedAvailable(metric: string): boolean {
  return powerCompareVariants(metric, 'provisioned').some(
    (series) => series.variant.id === 'utility-provisioned',
  );
}

/** True when the chart draws the rated pair, or a share link's five boundaries (`all`). */
export function powerXRatedOn(compare: PowerCompare): boolean {
  return compare === 'provisioned' || compare === 'all';
}

/**
 * The Provisioned bound toggle in Chart Config. On draws exactly two lines per GPU config,
 * measured GPU power (solid) and the all-in provisioned bound (dashed), on the view's
 * GPU-only metric (`i_pcompare=provisioned`); the five-line `all` stays reachable from
 * share links only. Off returns to the single GPU-only series, or to the three
 * boundaries when a share link's `all` is turned off.
 */
export function selectPowerXRated(on: boolean, current: PowerXSelection): PowerXSelection {
  if (on) {
    const view = powerXViewFor(current.metric, current.compare);
    return {
      metric:
        view === 'power'
          ? VIEW_METRICS.power.gpu
          : ENERGY_METRICS[ratedEnergyPer(current.metric)].gpu,
      compare: 'provisioned',
    };
  }
  if (current.compare === 'all') return { metric: current.metric, compare: 'boundaries' };
  return {
    metric: current.metric,
    compare: current.compare === 'provisioned' ? 'none' : current.compare,
  };
}

/** The Energy per toggle on the Energy view; only output and total tokens keep an IT or facility basis. */
export function selectPowerXPer(next: EnergyPer, current: PowerXSelection): PowerXSelection {
  if (next === energyPerFor(current.metric)) return current;
  const keepsBoundaries = energyPerHasBoundaries(next);
  const metric = energyMetric(next, keepsBoundaries ? powerXBoundaryFor(current.metric) : 'gpu');
  if (!keepsBoundaries) return { metric, compare: 'none' };
  if (!powerXRatedOn(current.compare) || powerXRatedAvailable(metric)) {
    return { metric, compare: current.compare };
  }
  // Queries have no rated bound, so the rated pair turns off as the Provisioned bound toggle
  // does: a share link's `all` keeps its three boundaries, `provisioned` its one GPU line.
  return { metric, compare: current.compare === 'all' ? 'boundaries' : 'none' };
}

export type PowerXShowAs = 'watts' | 'tdp';

export function powerXShowAsFor(metric: string): PowerXShowAs {
  const config = getMeasuredMetricConfig(metric);
  return config?.family === 'power' && config.display === 'tdp' ? 'tdp' : 'watts';
}

/** The Show as toggle on the Power draw view; % of TDP is a GPU-only reading. */
export function selectPowerXShowAs(next: PowerXShowAs): string {
  return next === 'tdp' ? POWER_PERCENT_TDP_METRIC : VIEW_METRICS.power.gpu;
}

/** True on the Power draw view shown as % of TDP, where the headroom shading and table apply. */
export function powerXShowsHeadroom(metric: string, compare: PowerCompare): boolean {
  return metric === POWER_PERCENT_TDP_METRIC && compare === 'none';
}

/**
 * How many PowerX Chart Config controls are off their default, for the mobile
 * "More chart controls (N changed)" fold: Boundary (GPU only), Energy per (all tokens, or
 * per clip, video's only unit), the per-query Statistic (mean), Show as (W per GPU), Power
 * statistic (average) and
 * Provisioned bound (off). The GPU role is counted by the caller.
 */
export function powerXChangedCount(selection: PowerXSelection): number {
  const view = powerXViewFor(selection.metric, selection.compare);
  if (view !== 'energy' && view !== 'power') return 0;
  const config = getMeasuredMetricConfig(selection.metric);
  let changed = powerXCountFor(selection.metric, selection.compare) === 'gpu' ? 0 : 1;
  if (view === 'energy') {
    const per = energyPerFor(selection.metric);
    if (per !== DEFAULT_ENERGY_PER && per !== 'clip') changed += 1;
    if (queryStatisticOf(selection.metric) !== 'average') changed += 1;
    if (powerXRatedOn(selection.compare)) changed += 1;
  } else {
    if (powerXShowAsFor(selection.metric) === 'tdp') changed += 1;
    if (config?.family === 'power' && config.statistic !== 'average') changed += 1;
  }
  return changed;
}

/**
 * The selection a scenario kind can draw, at the same basis. Video energy is per clip and
 * video rows carry no GPU role or P75/P90; a token scenario never draws the clip unit, so a
 * clip metric opens per total token. The stored choice is kept, so switching back restores it.
 */
export function resolvePowerXScenarioKind(
  selection: PowerXSelection,
  kind: 'fixed-seq' | 'agentic' | 'video',
): PowerXSelection {
  const per = energyPerFor(selection.metric);
  const config = getMeasuredMetricConfig(selection.metric);
  if (kind !== 'video') {
    if (per !== 'clip') return selection;
    const field = config && POWER_BASIS_FIELDS[config.basis].joulesPerTotalToken;
    return { metric: field ? `y_${field}` : POWERX_DEFAULT_METRIC, compare: selection.compare };
  }
  const view = powerXViewFor(selection.metric, selection.compare);
  const compare = selection.compare === 'roles' ? 'none' : selection.compare;
  if (view === 'breakdown')
    return { metric: VIEW_METRICS.breakdown.gpu, compare: BREAKDOWN_COMPARE };
  if (config && view === 'energy' && per !== 'clip') {
    // The basis, not `powerXBoundaryFor`: that reads a rated bound as the Facility boundary.
    return { metric: `y_${CLIP_BASIS_FIELDS[config.basis]}`, compare };
  }
  if (config?.family === 'power' && (config.statistic !== 'average' || config.scope !== 'all')) {
    return { metric: VIEW_METRICS.power.gpu, compare: 'none' };
  }
  return compare === selection.compare ? selection : { metric: selection.metric, compare };
}
