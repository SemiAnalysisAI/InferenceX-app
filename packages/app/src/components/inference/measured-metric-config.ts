import {
  POWER_BASES,
  CLIP_BASIS_FIELDS,
  POWER_BASIS_FIELDS,
  POWER_QUANTITIES,
  type PowerBasis,
  type PowerQuantity,
} from '@/lib/power/power-basis';
import type { ParetoDirection } from '@/lib/charts/chart-utils';
import type { QueryStatistic } from '@/lib/power/query-energy';
import type { MetricConfigKey } from './metric-registry';
import type { InferenceData, QueryEnergyOmitted, RenderableGraph } from './types';
import { scatterSeriesKey } from './utils/point-identity';
import { seriesRooflines } from './utils/powerCurves';

export type MeasuredMetricFamily = 'power' | 'energy';
type MeasuredScope = 'all' | 'prefill' | 'decode';
export type MeasuredPowerDisplay = 'watts' | 'tdp' | 'timeline';
/** `active` counts the uncached prompt tokens plus the output tokens of an AgentX point. */
export type MeasuredEnergyDenominator = 'input' | 'output' | 'total' | 'active' | 'query' | 'clip';

export type MeasuredMetricConfig =
  | {
      family: 'power';
      basis: PowerBasis;
      scope: MeasuredScope;
      statistic: 'average' | 'p75' | 'p90';
      display: MeasuredPowerDisplay;
    }
  | {
      family: 'energy';
      basis: PowerBasis;
      scope: MeasuredScope;
      denominator: MeasuredEnergyDenominator;
      unit: 'joules' | 'wattHours' | 'kilojoules';
      /** Per-query energy only: the request median or P90. Absent means the mean. */
      statistic?: Exclude<QueryStatistic, 'average'>;
    };

export type MeasuredMetricConfigChange = Partial<{
  family: MeasuredMetricFamily;
  basis: PowerBasis;
  scope: MeasuredScope;
  statistic: 'average' | 'p75' | 'p90' | 'median';
  display: MeasuredPowerDisplay;
  denominator: MeasuredEnergyDenominator;
  unit: 'joules' | 'wattHours' | 'kilojoules';
}>;

export const MEASURED_METRIC_DEFAULTS = {
  power: 'y_measuredAvgPower',
  energy: 'y_measuredJPerTotalToken',
} as const satisfies Record<MeasuredMetricFamily, MetricConfigKey>;

const measured = { basis: 'gpu-measured' } as const;

const POWER_QUANTITY_CONFIGS = {
  watts: { family: 'power', scope: 'all', statistic: 'average', display: 'watts' },
  joulesPerOutputToken: { family: 'energy', scope: 'all', denominator: 'output', unit: 'joules' },
  joulesPerTotalToken: { family: 'energy', scope: 'all', denominator: 'total', unit: 'joules' },
  whPerQuery: { family: 'energy', scope: 'all', denominator: 'query', unit: 'wattHours' },
  medianWhPerQuery: {
    family: 'energy',
    scope: 'all',
    denominator: 'query',
    unit: 'wattHours',
    statistic: 'median',
  },
  p90WhPerQuery: {
    family: 'energy',
    scope: 'all',
    denominator: 'query',
    unit: 'wattHours',
    statistic: 'p90',
  },
} as const satisfies Record<PowerQuantity, MeasuredMetricConfigChange>;

const MEASURED_METRIC_CONFIGS: readonly (readonly [MetricConfigKey, MeasuredMetricConfig])[] = [
  [
    'y_measuredAvgPower',
    { family: 'power', ...measured, scope: 'all', statistic: 'average', display: 'watts' },
  ],
  [
    'y_measuredP75Power',
    { family: 'power', ...measured, scope: 'all', statistic: 'p75', display: 'watts' },
  ],
  [
    'y_measuredP90Power',
    { family: 'power', ...measured, scope: 'all', statistic: 'p90', display: 'watts' },
  ],
  [
    'y_measuredPrefillAvgPower',
    { family: 'power', ...measured, scope: 'prefill', statistic: 'average', display: 'watts' },
  ],
  [
    'y_measuredDecodeAvgPower',
    { family: 'power', ...measured, scope: 'decode', statistic: 'average', display: 'watts' },
  ],
  [
    'y_measuredPowerPercentTdp',
    { family: 'power', ...measured, scope: 'all', statistic: 'average', display: 'tdp' },
  ],
  [
    'y_measuredPowerTimeline',
    { family: 'power', ...measured, scope: 'all', statistic: 'average', display: 'timeline' },
  ],
  [
    'y_measuredJPerInputToken',
    { family: 'energy', ...measured, scope: 'all', denominator: 'input', unit: 'joules' },
  ],
  [
    'y_measuredJPerOutputToken',
    { family: 'energy', ...measured, scope: 'all', denominator: 'output', unit: 'joules' },
  ],
  [
    'y_measuredJPerTotalToken',
    { family: 'energy', ...measured, scope: 'all', denominator: 'total', unit: 'joules' },
  ],
  [
    'y_measuredJPerActiveToken',
    { family: 'energy', ...measured, scope: 'all', denominator: 'active', unit: 'joules' },
  ],
  [
    'y_measuredPrefillJPerInputToken',
    { family: 'energy', ...measured, scope: 'prefill', denominator: 'input', unit: 'joules' },
  ],
  [
    'y_measuredDecodeJPerOutputToken',
    { family: 'energy', ...measured, scope: 'decode', denominator: 'output', unit: 'joules' },
  ],
  [
    'y_measuredJPerSuccessfulQuery',
    { family: 'energy', ...measured, scope: 'all', denominator: 'query', unit: 'joules' },
  ],
  [
    'y_measuredWhPerSuccessfulQuery',
    { family: 'energy', ...measured, scope: 'all', denominator: 'query', unit: 'wattHours' },
  ],
  ...(['median', 'p90'] as const).flatMap((statistic) =>
    (['joules', 'wattHours'] as const).map(
      (unit): readonly [MetricConfigKey, MeasuredMetricConfig] => [
        `y_measured${statistic === 'median' ? 'Median' : 'P90'}${unit === 'joules' ? 'J' : 'Wh'}PerSuccessfulQuery`,
        { family: 'energy', ...measured, scope: 'all', denominator: 'query', unit, statistic },
      ],
    ),
  ),
  [
    'y_measuredKjPerClip',
    { family: 'energy', ...measured, scope: 'all', denominator: 'clip', unit: 'kilojoules' },
  ],
  ...POWER_BASES.filter((basis) => basis !== 'gpu-measured').flatMap((basis) =>
    POWER_QUANTITIES.flatMap((quantity): (readonly [MetricConfigKey, MeasuredMetricConfig])[] => {
      const field = POWER_BASIS_FIELDS[basis][quantity];
      return field ? [[`y_${field}`, { ...POWER_QUANTITY_CONFIGS[quantity], basis }]] : [];
    }),
  ),
  ...POWER_BASES.filter((basis) => basis !== 'gpu-measured').map(
    (basis): readonly [MetricConfigKey, MeasuredMetricConfig] => [
      `y_${CLIP_BASIS_FIELDS[basis]}`,
      { family: 'energy', basis, scope: 'all', denominator: 'clip', unit: 'kilojoules' },
    ],
  ),
];

export function measuredMetricBases(family: MeasuredMetricFamily): PowerBasis[] {
  return POWER_BASES.filter((basis) =>
    MEASURED_METRIC_CONFIGS.some(
      ([, config]) => config.family === family && config.basis === basis,
    ),
  );
}

export function getMeasuredMetricConfig(metric: string): MeasuredMetricConfig | undefined {
  const config = MEASURED_METRIC_CONFIGS.find(([key]) => key === metric)?.[1];
  return config ? { ...config } : undefined;
}

const OTHER_DIMENSIONS = ['scope', 'statistic', 'display', 'denominator', 'unit'] as const;

export function changeMeasuredMetricConfig(
  metric: string,
  change: MeasuredMetricConfigChange,
): MetricConfigKey {
  const current = getMeasuredMetricConfig(metric);
  const family = change.family ?? current?.family ?? 'power';
  const config =
    current?.family === family
      ? current
      : getMeasuredMetricConfig(MEASURED_METRIC_DEFAULTS[family])!;
  const basis = change.basis ?? (current ?? config).basis;
  if (basis !== 'gpu-measured') {
    const unchanged: MeasuredMetricConfigChange = config;
    const wanted = { ...unchanged, ...definedFields(change) };
    if (family === 'energy') {
      // A query keeps its median or P90 across boundaries. On any other energy metric a requested
      // statistic matches nothing here, so it falls back to GPU measured below.
      const statistic =
        change.statistic ?? (wanted.denominator === 'query' ? unchanged.statistic : undefined);
      wanted.statistic =
        statistic === 'average' && wanted.denominator === 'query' ? undefined : statistic;
    }
    const onBasis = MEASURED_METRIC_CONFIGS.filter(
      ([, candidate]) => candidate.family === family && candidate.basis === basis,
    );
    const published = onBasis.find(([, candidate]: readonly [string, MeasuredMetricConfigChange]) =>
      OTHER_DIMENSIONS.every((key) => candidate[key] === wanted[key]),
    );
    if (published) return published[0];
    if (change.basis !== undefined) return onBasis[0]?.[0] ?? MEASURED_METRIC_DEFAULTS[family];
  }
  let scope = change.scope ?? config.scope;

  if (config.family === 'power') {
    const statistic = scope === 'all' ? (change.statistic ?? config.statistic) : 'average';
    const display =
      scope === 'all' && statistic === 'average' ? (change.display ?? config.display) : 'watts';
    return (
      MEASURED_METRIC_CONFIGS.find(
        ([, candidate]) =>
          candidate.family === 'power' &&
          candidate.basis === 'gpu-measured' &&
          candidate.scope === scope &&
          candidate.statistic === statistic &&
          candidate.display === display,
      )?.[0] ?? MEASURED_METRIC_DEFAULTS.power
    );
  }

  const denominator = change.denominator ?? config.denominator;
  if (
    (scope === 'prefill' && denominator !== 'input') ||
    (scope === 'decode' && denominator !== 'output')
  ) {
    scope = 'all';
  }
  const unit =
    denominator === 'query'
      ? (change.unit ?? config.unit)
      : denominator === 'clip'
        ? 'kilojoules'
        : 'joules';
  const statistic = energyStatistic(denominator, change.statistic ?? config.statistic);
  return (
    MEASURED_METRIC_CONFIGS.find(
      ([, candidate]) =>
        candidate.family === 'energy' &&
        candidate.basis === 'gpu-measured' &&
        candidate.scope === scope &&
        candidate.denominator === denominator &&
        candidate.unit === unit &&
        (candidate.statistic ?? 'average') === statistic,
    )?.[0] ?? MEASURED_METRIC_DEFAULTS.energy
  );
}

/** Only per-query energy has a median and P90; every other energy metric is a mean. */
function energyStatistic(
  denominator: MeasuredEnergyDenominator | undefined,
  requested: MeasuredMetricConfigChange['statistic'],
): QueryStatistic {
  return denominator === 'query' && (requested === 'median' || requested === 'p90')
    ? requested
    : 'average';
}

function definedFields(change: MeasuredMetricConfigChange): MeasuredMetricConfigChange {
  return Object.fromEntries(Object.entries(change).filter(([, value]) => value !== undefined));
}

/** The per-query statistic a metric shows: the request median or P90, or the mean. */
export function queryStatisticOf(metric: string): QueryStatistic {
  const config = getMeasuredMetricConfig(metric);
  return config?.family === 'energy' ? (config.statistic ?? 'average') : 'average';
}

/** For a median or P90 per-query metric, the mean per-query metric drawn in its place. */
export function queryMeanMetric(metric: string): MetricConfigKey | undefined {
  return queryStatisticOf(metric) === 'average'
    ? undefined
    : changeMeasuredMetricConfig(metric, { statistic: 'average' });
}

/**
 * Of the points the mean per query shows, those the median or P90 `metric` cannot draw: they
 * carry no request split. Pass exactly what Mean returns or draws for the same request or
 * chart state, so a point Mean leaves out (token gate, plot limits, frontier) is not counted.
 */
export function queryEnergyOmittedPoints<T extends InferenceData>(
  meanPoints: readonly T[],
  metric: string,
): T[] {
  if (queryStatisticOf(metric) === 'average') return [];
  const field = metric.slice(2) as keyof InferenceData;
  return meanPoints.filter((point) => point[field] === undefined);
}

/**
 * What the Mean graph built for the same chart shows without a request split: `data` is what
 * it plots, `clippedData` what the plot limits move to the table only.
 */
export function queryEnergyOmittedRows(
  mean: Pick<RenderableGraph, 'data' | 'clippedData'>,
  metric: string,
  direction: ParetoDirection | undefined,
): QueryEnergyOmitted | undefined {
  const drawn = queryEnergyOmittedPoints(mean.data, metric);
  const listed = [
    ...drawn,
    ...queryEnergyOmittedPoints(
      (mean.clippedData ?? []).map((entry) => entry.point),
      metric,
    ),
  ];
  if (listed.length === 0) return undefined;
  // Optimal Only keeps each series' frontier per run date, taken over every Mean point.
  const series: Record<string, InferenceData[]> = {};
  for (const point of mean.data) (series[scatterSeriesKey(point)] ??= []).push(point);
  const frontier = new Set(Object.values(seriesRooflines(series, direction)).flat());
  const optimal = direction ? drawn.filter((point) => frontier.has(point)) : drawn;
  return { drawn, optimal, listed, mean: mean.data };
}

/**
 * The PowerX note's count: omitted rows Mean would show in the table, or in the chart with or
 * without Optimal Only. `visible` applies the view's legend, precision, filter and date
 * selection; a row a boundary comparison draws once per boundary is counted once.
 */
export function shownQueryEnergyOmitted(
  omitted: QueryEnergyOmitted | undefined,
  view: { readonly table: boolean; readonly optimalOnly: boolean },
  visible: (rows: InferenceData[]) => readonly InferenceData[],
): number {
  if (!omitted) return 0;
  const rows = view.table ? omitted.listed : view.optimalOnly ? omitted.optimal : omitted.drawn;
  return new Set(visible([...rows]).map((point) => point.id ?? point)).size;
}
