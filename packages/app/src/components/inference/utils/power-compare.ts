import { getGpuSpecs } from '@/lib/catalog/constants';
import { mixedPoolRatings } from '@/lib/catalog/pool-specs';
import type { Locale } from '@/lib/i18n/i18n';
import {
  CLIP_BASIS_FIELDS,
  isPositive,
  POWER_BASES,
  POWER_BASIS_FIELDS,
  POWER_QUANTITIES,
  powerBasisLabel,
  type PowerBasis,
  type PowerBasisField,
  type ClipBasisField,
  type PowerBasisLabelStyle,
  type PowerQuantity,
} from '@/lib/power/power-basis';

import { getMeasuredMetricConfig } from '../measured-metric-config';
import { POWERX_VOCAB } from '../powerx/powerx-strings';
import type { InferenceData, PowerCompare, PowerRole, PowerVariant } from '../types';

export const POWER_COMPARE_MODES = [
  'none',
  'boundaries',
  'all',
  'roles',
] as const satisfies readonly PowerCompare[];

export function parsePowerCompare(value: string | null | undefined): PowerCompare {
  return value === 'boundaries' ||
    value === 'provisioned' ||
    value === 'all' ||
    value === 'roles' ||
    value === 'breakdown'
    ? value
    : 'none';
}

export type PowerSeriesField = keyof Pick<
  InferenceData,
  | PowerBasisField
  | ClipBasisField
  | 'measuredPrefillAvgPower'
  | 'measuredDecodeAvgPower'
  | 'measuredDecodeJPerOutputToken'
  | 'reconstructedPrefillJPerOutputToken'
  | 'measuredPrefillJPerInputToken'
>;

export interface PowerCompareSeries {
  variant: PowerVariant;
  /** The row field the series plots, or null for a value derived from several fields. */
  field: PowerSeriesField | null;
  value: (point: InferenceData) => { y: number; roof: boolean } | undefined;
}

function fieldSeries(variant: PowerVariant, field: PowerSeriesField): PowerCompareSeries {
  return { variant, field, value: (point) => point[field] };
}

/**
 * % of TDP of one GPU pool, from the pool's average draw: the row's whole-deployment
 * % of TDP scaled by the pool's W over the all-GPU W (TDP is per GPU, so the ratio holds).
 */
function poolPercentTdp(
  point: Pick<InferenceData, 'measuredPowerPercentTdp' | 'measuredAvgPower'>,
  poolWatts: { y: number; roof: boolean } | undefined,
): { y: number; roof: boolean } | undefined {
  const pct = point.measuredPowerPercentTdp?.y;
  const all = point.measuredAvgPower?.y;
  if (!poolWatts || !Number.isFinite(pct) || !Number.isFinite(all) || !all) return undefined;
  return { y: (pct! * poolWatts.y) / all!, roof: poolWatts.roof };
}

/**
 * The same for a row whose pools run on different chips: the row's % of TDP is against
 * the deployment's average chip, so a pool's share is rescaled to its own chip's TDP.
 * Undefined when either rating is unknown.
 */
function rolePercentTdp(
  point: InferenceData,
  role: PowerRole,
): { y: number; roof: boolean } | undefined {
  const value = poolPercentTdp(point, point[ROLE_WATT_FIELDS[role]]);
  const ratings = mixedPoolRatings(point);
  if (!value || !ratings || role === 'all') return value;
  const deployment = ratings.all.tdpWatts;
  const pool = ratings[role].tdpWatts;
  if (deployment === null || pool === null) return undefined;
  return { y: (value.y * deployment) / pool, roof: value.roof };
}

const ROLES = ['all', 'prefill', 'decode'] as const satisfies readonly PowerRole[];

const ROLE_WATT_FIELDS: Record<PowerRole, PowerSeriesField> = {
  all: 'measuredAvgPower',
  prefill: 'measuredPrefillAvgPower',
  decode: 'measuredDecodeAvgPower',
};
const ROLE_ENERGY_FIELDS: Record<PowerRole, PowerSeriesField> = {
  all: 'measuredJPerOutputToken',
  prefill: 'reconstructedPrefillJPerOutputToken',
  decode: 'measuredDecodeJPerOutputToken',
};

const VARIANT_DASH: Record<string, string> = {
  'gpu-measured': '',
  'gpu-provisioned': '8 4',
  'utility-provisioned': '3 3',
  'it-modeled': '6 3',
  'utility-modeled': '10 3 2 3',
  all: '',
  prefill: '7 3',
  decode: '2 3',
};

function boundaryQuantity(metric: string, basis: PowerBasis): PowerQuantity | null {
  return (
    POWER_QUANTITIES.find((quantity) => {
      const field = POWER_BASIS_FIELDS[basis][quantity];
      return field !== undefined && metric === `y_${field}`;
    }) ?? null
  );
}

/** The metric's field at every basis: a token quantity's, or energy per video clip's. */
function boundaryFields(
  metric: string,
  basis: PowerBasis,
): Partial<Record<PowerBasis, PowerSeriesField>> | null {
  if (metric === `y_${CLIP_BASIS_FIELDS[basis]}`) return CLIP_BASIS_FIELDS;
  const quantity = boundaryQuantity(metric, basis);
  return (
    quantity && Object.fromEntries(POWER_BASES.map((b) => [b, POWER_BASIS_FIELDS[b][quantity]]))
  );
}

export function powerCompareBase(metric: string, mode: PowerCompare): PowerVariant | null {
  const config = getMeasuredMetricConfig(metric);
  // The Breakdown view's breakdown stacks are panels, not sibling series on the chart.
  if (!config || mode === 'none' || mode === 'breakdown') return null;
  if (mode === 'boundaries' || mode === 'provisioned' || mode === 'all') {
    return boundaryFields(metric, config.basis) ? { kind: 'basis', id: config.basis } : null;
  }
  if (config.basis !== 'gpu-measured') return null;
  if (config.family === 'power') {
    if (config.display === 'tdp') return { kind: 'role', id: 'all' };
    return config.statistic === 'average' && config.display === 'watts'
      ? { kind: 'role', id: config.scope }
      : null;
  }
  // J per input token splits for the prefill GPUs only: decode reads no input tokens.
  if (config.denominator === 'input' && config.scope === 'all') return { kind: 'role', id: 'all' };
  return config.denominator === 'output' && config.unit === 'joules' && config.scope !== 'prefill'
    ? { kind: 'role', id: config.scope }
    : null;
}

/**
 * The three boundaries the PowerX tab's "Count" control names (GPU
 * only, IT without PUE, Facility). `boundaries` draws just these; `all` (share
 * links only) adds the two rated provisioned bounds.
 */
const COUNT_COMPARE_BASES = [
  'gpu-measured',
  'it-modeled',
  'utility-modeled',
] as const satisfies readonly PowerBasis[];

/**
 * The PowerX "Rated boundaries: All-in provisioned" pair: measured GPU power
 * (solid) against the all-in provisioned bound (dashed), and nothing else, so
 * the chart stays readable.
 */
const PROVISIONED_COMPARE_BASES = [
  'gpu-measured',
  'utility-provisioned',
] as const satisfies readonly PowerBasis[];

/**
 * The Power draw view's rated pair: rated TDP and the all-in provisioned power per GPU,
 * drawn as flat reference lines over whichever boundary the chart shows.
 */
const RATED_WATTS_BASES = [
  'gpu-provisioned',
  'utility-provisioned',
] as const satisfies readonly PowerBasis[];

function defaultCompareBases(mode: PowerCompare, watts: boolean): readonly PowerBasis[] {
  if (mode === 'all') return POWER_BASES;
  if (mode !== 'provisioned') return COUNT_COMPARE_BASES;
  return watts ? RATED_WATTS_BASES : PROVISIONED_COMPARE_BASES;
}

/**
 * Rated watts are one constant per hardware, so they are not row fields or metrics: the
 * chart reads them from the hardware registry, as the Breakdown view's reference lines do.
 * A chip without a verified TDP draws no TDP line.
 */
const RATED_WATTS: Partial<Record<PowerBasis, (point: InferenceData) => number | null>> = {
  'gpu-provisioned': (point) => {
    const ratings = mixedPoolRatings(point);
    return ratings ? ratings.all.tdpWatts : getGpuSpecs(point.hwKey).tdp;
  },
  'utility-provisioned': (point) => {
    const ratings = mixedPoolRatings(point);
    return ratings ? ratings.all.allInWatts : getGpuSpecs(point.hwKey).power * 1000;
  },
};

function ratedWattsSeries(basis: PowerBasis): PowerCompareSeries[] {
  const rated = RATED_WATTS[basis];
  if (!rated) return [];
  return [
    {
      variant: { kind: 'basis', id: basis },
      field: null,
      value: (point) => {
        const watts = rated(point);
        return isPositive(watts) ? { y: watts, roof: false } : undefined;
      },
    },
  ];
}

export function powerCompareVariants(metric: string, mode: PowerCompare): PowerCompareSeries[] {
  const base = powerCompareBase(metric, mode);
  const config = getMeasuredMetricConfig(metric);
  if (!base || !config) return [];
  if (base.kind === 'basis') {
    const fields = boundaryFields(metric, base.id);
    if (!fields) return [];
    const watts = boundaryQuantity(metric, base.id) === 'watts';
    const bases = defaultCompareBases(mode, watts);
    return POWER_BASES.flatMap((basis): PowerCompareSeries[] => {
      if (basis === base.id || !bases.includes(basis)) return [];
      const field = fields[basis];
      if (field) return [fieldSeries({ kind: 'basis', id: basis }, field)];
      return watts ? ratedWattsSeries(basis) : [];
    });
  }
  const others = ROLES.filter((role) => role !== base.id);
  if (config.family === 'power' && config.display === 'tdp') {
    return others.map((role) => ({
      variant: { kind: 'role', id: role },
      field: null,
      value: (point: InferenceData) => rolePercentTdp(point, role),
    }));
  }
  if (config.family === 'energy' && config.denominator === 'input') {
    return [fieldSeries({ kind: 'role', id: 'prefill' }, 'measuredPrefillJPerInputToken')];
  }
  const fields = config.family === 'power' ? ROLE_WATT_FIELDS : ROLE_ENERGY_FIELDS;
  return others.map((role) => fieldSeries({ kind: 'role', id: role }, fields[role]));
}

export function powerCompareAvailable(metric: string, mode: PowerCompare): boolean {
  return mode === 'none' || powerCompareVariants(metric, mode).length > 0;
}

export function expandPowerCompareSeries(
  points: readonly InferenceData[],
  metric: string,
  mode: PowerCompare,
): InferenceData[] {
  const series = powerCompareVariants(metric, mode);
  if (series.length === 0) return [...points];
  const result: InferenceData[] = [...points];
  for (const { variant, value: read } of series) {
    for (const point of points) {
      const value = read(point);
      if (!value || !Number.isFinite(value.y)) continue;
      result.push({ ...point, y: value.y, roof: value.roof, powerVariant: variant });
    }
  }
  return result;
}

export function inferPowerCompare(points: readonly InferenceData[]): PowerCompare {
  for (const point of points) {
    if (point.powerVariant?.kind === 'basis') return 'boundaries';
    if (point.powerVariant?.kind === 'role') return 'roles';
  }
  return 'none';
}

export function powerVariantsInData(
  points: readonly InferenceData[],
  metric: string,
): PowerVariant[] {
  const mode = inferPowerCompare(points);
  if (mode === 'none') return [];
  const present = new Set(points.map((point) => point.powerVariant?.id).filter(Boolean));
  const base = powerCompareBase(metric, mode);
  const ordered: PowerVariant[] =
    mode === 'boundaries'
      ? POWER_BASES.map((id) => ({ kind: 'basis', id }))
      : ROLES.map((id) => ({ kind: 'role', id }));
  return ordered.filter((variant) => variant.id === base?.id || present.has(variant.id));
}

export function powerVariantId(variant: PowerVariant | null | undefined): string {
  return variant?.id ?? '';
}

export function powerVariantDash(variant: PowerVariant | null | undefined): string {
  return variant ? VARIANT_DASH[variant.id] : '';
}

export function powerVariantLabel(
  variant: PowerVariant,
  locale: Locale,
  style: PowerBasisLabelStyle = 'basis',
): string {
  return variant.kind === 'basis'
    ? powerBasisLabel(variant.id, locale, style)
    : variant.id === 'all'
      ? POWERX_VOCAB[locale].roles.all
      : POWERX_VOCAB[locale].pools[variant.id];
}

// Same names as the boundary control and legend; only the TDP boundary is abbreviated.
export function powerVariantShortLabel(
  variant: PowerVariant,
  locale: Locale,
  style: PowerBasisLabelStyle = 'basis',
): string {
  if (variant.kind === 'basis' && variant.id === 'gpu-provisioned') return 'TDP';
  return powerVariantLabel(variant, locale, style);
}

/** A value and its unit joined by a no-break space, so a wrapped pill keeps them together. */
export function formatWatts(watts: number): string {
  if (Math.abs(watts) >= 1000) {
    return `${(watts / 1000).toFixed(2).replace(/\.?0+$/u, '')}\u00A0kW`;
  }
  return `${Math.round(watts)}\u00A0W`;
}

export function flatSeriesValue(values: readonly number[], relTolerance = 0.005): number | null {
  const finite = values.filter((value) => Number.isFinite(value));
  if (finite.length === 0) return null;
  const first = finite[0];
  const tolerance = Math.abs(first) * relTolerance;
  return finite.every((value) => Math.abs(value - first) <= tolerance) ? first : null;
}

export interface PowerLineLabelOptions {
  isBase: boolean;
  locale: Locale;
  flatWatts?: number | null;
  labelStyle?: PowerBasisLabelStyle;
}

const LINE_LABEL_SUFFIX_SEPARATOR = ' · ';

export function powerLineLabelSuffix(
  variant: PowerVariant | null | undefined,
  opts: PowerLineLabelOptions,
): string {
  if (opts.isBase || !variant) return '';
  const watts =
    typeof opts.flatWatts === 'number' && Number.isFinite(opts.flatWatts)
      ? ` ${formatWatts(opts.flatWatts)}`
      : '';
  return `${LINE_LABEL_SUFFIX_SEPARATOR}${powerVariantShortLabel(variant, opts.locale, opts.labelStyle)}${watts}`;
}

const LINE_LABEL_SERIES_DELIMITER = '::';

export function lineLabelSeriesId(
  hw: string,
  variant: PowerVariant | null | undefined,
  isBase: boolean,
): string {
  return isBase || !variant ? hw : `${hw}${LINE_LABEL_SERIES_DELIMITER}${variant.id}`;
}

export function lineLabelHardwareKey(seriesId: string): string {
  const index = seriesId.indexOf(LINE_LABEL_SERIES_DELIMITER);
  return index === -1 ? seriesId : seriesId.slice(0, index);
}

export function metricPlotsWatts(metric: string): boolean {
  const config = getMeasuredMetricConfig(metric);
  return config?.family === 'power' && config.display === 'watts';
}

/**
 * True for a point on a rated reference line of a watts chart (TDP or all-in provisioned):
 * a per-hardware constant, so the chart draws the line and its label but no markers.
 */
export function isRatedWattsPoint(
  point: Pick<InferenceData, 'powerVariant'>,
  metric: string,
): boolean {
  const variant = point.powerVariant;
  return (
    variant?.kind === 'basis' && RATED_WATTS[variant.id] !== undefined && metricPlotsWatts(metric)
  );
}

export function powerSeriesLabel(
  point: Pick<InferenceData, 'powerVariant'>,
  metric: string,
  mode: PowerCompare,
  locale: Locale,
  style: PowerBasisLabelStyle = 'basis',
): string {
  const variant = point.powerVariant ?? powerCompareBase(metric, mode);
  return variant ? powerVariantLabel(variant, locale, style) : '';
}
