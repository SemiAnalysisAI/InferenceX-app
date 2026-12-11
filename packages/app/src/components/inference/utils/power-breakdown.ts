import type { AggDataEntry, InferenceData } from '../types';
import { getGpuSpecs, getHardwareConfig, getModelSortIndex } from '@/lib/catalog/constants';
import { getPrecisionLabel, type Precision } from '@/lib/catalog/data-mappings';
import { getDisplayLabel } from '@/lib/shared/utils';
import { getOverlayLineLabel, type OverlayRunIdentity } from '@/lib/benchmarks/inference-labels';
import { overlayRunIndex } from '@/lib/charts/overlay-run-style';
import { isPositive, modeledFacilityWattsPerGpu } from '@/lib/power/power-basis';
import {
  VIDEO_X_FIELDS,
  videoGpuCountName,
  type VideoPowerXXMetric,
} from '@/lib/power/video-powerx-axis';
import {
  MEASURED_SYSTEM_POWER_CATEGORIES,
  SYSTEM_POWER_CATEGORIES,
  type SystemPowerBreakdown,
  type SystemPowerCategory,
} from '@/lib/power/system-power-categories';
import { formatInteractivity } from './interactivity-format';
import {
  equalServiceSourceKey,
  getEqualServiceSources,
  observedPoints,
  type EqualServiceSource,
} from './equal-service-comparison';

/**
 * Per-point "what each power account counts" breakdown (PowerX Figure 1): the
 * All in Measured W/GPU of one point split into measured GPU board power,
 * measured CPU sockets (NVL72 Grace sockets or x86 RAPL packages, when
 * validated), the modeled host CPUs, memory, NICs, NVSwitch, storage and PCIe
 * parts, fans, PSU loss, the scale-out network share and PUE facility
 * overhead. Every part is the deployment's share divided by its allocated
 * GPUs, so the parts sum to the point's All in Measured W/GPU exactly.
 */

export type { SystemPowerCategory };

/**
 * The plot draws six layers, not twelve parts (PowerX Figure 1's boxes):
 * measured GPU boards, measured CPU sockets, the modeled server parts (host
 * CPUs, memory, NICs, NVSwitch, storage, PCIe), fans + PSU loss, the
 * scale-out network share and the facility overhead PUE adds. The parts list
 * beside the chart carries the per-component detail.
 */
export const POWER_BANDS = [
  'gpu',
  'measuredCpu',
  'server',
  'fansPsu',
  'network',
  'facility',
] as const;
export type PowerBand = (typeof POWER_BANDS)[number];

export const POWER_BAND_CATEGORIES: Record<PowerBand, readonly SystemPowerCategory[]> = {
  gpu: ['gpu'],
  measuredCpu: ['measuredCpu'],
  server: ['cpu', 'memory', 'nic', 'nvswitch', 'storage', 'other'],
  fansPsu: ['fans', 'psuLoss'],
  network: ['network'],
  facility: ['facility'],
};

const BAND_OF_CATEGORY = Object.fromEntries(
  POWER_BANDS.flatMap((band) => POWER_BAND_CATEGORIES[band].map((category) => [category, band])),
) as Record<SystemPowerCategory, PowerBand>;

export function powerBandOf(category: SystemPowerCategory): PowerBand {
  return BAND_OF_CATEGORY[category];
}

/** The layers read from telemetry; every other layer is the model's estimate. */
export const MEASURED_POWER_BANDS: ReadonlySet<PowerBand> = new Set(
  POWER_BANDS.filter((band) =>
    POWER_BAND_CATEGORIES[band].every((category) => MEASURED_SYSTEM_POWER_CATEGORIES.has(category)),
  ),
);

/** The bands a series draws, in stack order: those with at least one non-empty part. */
export function powerBandsOf(categories: readonly SystemPowerCategory[]): PowerBand[] {
  return POWER_BANDS.filter((band) => categories.some((key) => powerBandOf(key) === band));
}

/**
 * How a part behaves across load: read from telemetry, modeled from the GPU
 * load (fans, PSU loss, and the PUE overhead that scales with IT) or a fixed
 * figure of the chassis (`system-power-model.test.ts` pins which is which).
 */
export type PowerPartBehaviour = 'measured' | 'load' | 'fixed';

export const POWER_PART_BEHAVIOUR: Record<SystemPowerCategory, PowerPartBehaviour> = {
  gpu: 'measured',
  measuredCpu: 'measured',
  cpu: 'fixed',
  memory: 'fixed',
  nic: 'fixed',
  nvswitch: 'fixed',
  storage: 'fixed',
  other: 'fixed',
  fans: 'load',
  psuLoss: 'load',
  network: 'fixed',
  facility: 'load',
};

/**
 * One color per hardware line (the same vendor color as the main chart legend);
 * layers step down in opacity like the Profit Estimator's stacked bars, and the
 * facility overhead is hatched like its loss segment. Measured layers are the
 * most opaque so the metered base reads first. A layer's step is fixed, so it
 * reads the same with or without the facility on top.
 */
export const POWER_BAND_OPACITY: Record<PowerBand, number> = {
  gpu: 0.9,
  measuredCpu: 0.72,
  server: 0.5,
  fansPsu: 0.34,
  network: 0.2,
  facility: 0,
};

/** Background behind the facility hatch, so the stripes sit on a tint of the chip colour. */
const HATCH_OPACITY = 0.18;

/** Modeled layers are hatched (estimates), measured layers solid. */
export const isHatchedBand = (band: PowerBand) => !MEASURED_POWER_BANDS.has(band);

/** The chip-colour tint under a layer: its step, or the hatch tint for the facility. */
export const powerBandFillOpacity = (band: PowerBand): number =>
  band === 'facility' ? HATCH_OPACITY : POWER_BAND_OPACITY[band];

/**
 * Each modeled layer gets its own stripe angle, so neighbouring estimates stay
 * distinguishable without relying on opacity alone. Degrees, SVG convention:
 * the rotation applied to a vertical stripe (0 = vertical, 90 = horizontal).
 */
export const HATCH_ANGLE: Record<PowerBand, number> = {
  gpu: 45,
  measuredCpu: 45,
  server: 45,
  fansPsu: 135,
  network: 0,
  facility: 90,
};

/** CSS `repeating-linear-gradient` angle that draws the same stripes as the SVG pattern. */
export const cssHatchAngle = (band: PowerBand) => (HATCH_ANGLE[band] + 90) % 360;

/** The chip colour at a layer's step, for CSS backgrounds (legend swatches, comparison segments). */
export const powerLayerFill = (color: string, opacity: number): string =>
  `color-mix(in oklab, ${color} ${Math.round(opacity * 100)}%, transparent)`;

/**
 * The layer a viewer is telling apart: hovered (transient) or pinned by a click.
 * A parts-list row drives it through its component, so the row and its layer
 * light together; the plot and the legends drive it by layer alone.
 */
export interface PowerLayerHighlight {
  band: PowerBand;
  category: SystemPowerCategory | null;
  pinned: boolean;
  /** The chip a hover is on: only its bar and drill-down light. Unset lights every chip. */
  chip?: string;
}

export type PowerLayerTarget = Pick<PowerLayerHighlight, 'band' | 'category'>;

/** The highlight as one chip shows it: a hover on that chip, a legend hover or a pin. */
export const layerHighlightOn = (
  highlight: PowerLayerHighlight | null,
  chip: string | undefined,
): PowerLayerHighlight | null =>
  highlight?.chip === undefined || highlight.chip === chip ? highlight : null;

export const bandTarget = (band: PowerBand): PowerLayerTarget => ({ band, category: null });

export const partTarget = (category: SystemPowerCategory): PowerLayerTarget => ({
  band: powerBandOf(category),
  category,
});

export const sameLayerTarget = (
  a: PowerLayerTarget | null | undefined,
  b: PowerLayerTarget | null | undefined,
): boolean => a?.band === b?.band && (a?.category ?? null) === (b?.category ?? null);

/** Faded siblings of a highlighted band keep this much of their opacity. */
export const POWER_LAYER_FADED_OPACITY = 0.25;

export type PowerLayerEmphasis = 'highlighted' | 'faded' | 'plain';

export function powerLayerEmphasis(
  band: PowerBand,
  highlight: PowerLayerHighlight | null | undefined,
): PowerLayerEmphasis {
  if (!highlight) return 'plain';
  return highlight.band === band ? 'highlighted' : 'faded';
}

/** A parts-list row: its own component, a sibling in the highlighted band, or neither. */
type PowerPartEmphasis = 'highlighted' | 'band' | 'plain';

export function powerPartEmphasis(
  category: SystemPowerCategory,
  highlight: PowerLayerHighlight | null | undefined,
): PowerPartEmphasis {
  if (!highlight) return 'plain';
  if (highlight.category === category) return 'highlighted';
  return highlight.category === null && highlight.band === powerBandOf(category) ? 'band' : 'plain';
}

export interface PowerBreakdownPoint {
  point: InferenceData;
  concurrency: number;
  /** x position: the point's interactivity (tok/s/user), see `powerBreakdownInteractivity`. */
  interactivity: number;
  /** The equal-service configuration this point belongs to (date, topology, recipe...). */
  configKey: string;
  configLabel: string;
  /** W/GPU per part; sums to `totalWattsPerGpu`. */
  wattsPerGpu: SystemPowerBreakdown;
  /** All in Measured W/GPU. */
  totalWattsPerGpu: number;
  pue: number;
  cpuBasis: 'measured' | 'modeled';
  chassisBasis: 'full' | 'extrapolated';
}

/**
 * One hardware line of the main chart: a hardware key at one precision, the
 * same grouping and color the scatter legend uses. Its points may span several
 * equal-service configurations (topologies, recipes), each labeled per point.
 */
export interface PowerBreakdownSeries {
  key: string;
  hwKey: string;
  precision: string;
  label: string;
  points: PowerBreakdownPoint[];
  /** Categories with watts on at least one point, in stack order. */
  categories: SystemPowerCategory[];
  tdpWattsPerGpu: number | null;
  allInProvisionedWattsPerGpu: number | null;
}

const DERIVED_INTERACTIVITY = /^p\d+_e2e_norm_intvty$/u;

interface PowerBreakdownInteractivity {
  /** The interactivity field the x positions come from. */
  field: string;
  /** True when that is the main chart's own x-axis (so its axis label applies). */
  fromChart: boolean;
  value: (point: InferenceData) => number | null | undefined;
}

/**
 * The breakdown is always drawn against interactivity. On an interactivity
 * chart that is the chart's own x (including the trace-derived AgentX P90/P75
 * axes, which live only on `point.x`), so a bar sits under its scatter point;
 * on a latency chart it falls back to median interactivity.
 */
export function powerBreakdownInteractivity(
  xField?: keyof AggDataEntry | string,
): PowerBreakdownInteractivity {
  const field = xField === undefined ? '' : String(xField);
  // The video scenario reads its own X-Axis Metric, stored on `point.x`.
  if (DERIVED_INTERACTIVITY.test(field) || videoAxisOf(field) !== null) {
    return { field, fromChart: true, value: (point) => point.x };
  }
  if (/(?:^|_)intvty$/u.test(field)) {
    return {
      field,
      fromChart: true,
      value: (point) => point[field as keyof InferenceData] as number | undefined,
    };
  }
  return { field: 'median_intvty', fromChart: false, value: (point) => point.median_intvty };
}

const videoAxisOf = (field: string): VideoPowerXXMetric | null =>
  (Object.entries(VIDEO_X_FIELDS).find(([, videoField]) => videoField === field)?.[0] as
    | VideoPowerXXMetric
    | undefined) ?? null;

/**
 * A video deployment measures GPU board power only: its stack is the measured GPU layer alone
 * (no modeled part, no PUE), keyed by its GPU count, the one deployment per GPU count /vgx draws.
 */
function videoBreakdownForPoint(point: InferenceData, x: number): PowerBreakdownPoint | null {
  const gpuWatts = point.measuredAvgPower?.y;
  if (!point.video?.powerValid || !isPositive(gpuWatts)) return null;
  const wattsPerGpu = Object.fromEntries(
    SYSTEM_POWER_CATEGORIES.map((key) => [key, key === 'gpu' ? gpuWatts : 0]),
  ) as SystemPowerBreakdown;
  return {
    point,
    concurrency: point.tp,
    interactivity: x,
    configKey: '',
    configLabel: '',
    wattsPerGpu,
    totalWattsPerGpu: gpuWatts,
    pue: 1,
    cpuBasis: 'measured',
    chassisBasis: 'full',
  };
}

function powerBreakdownForPoint(
  point: InferenceData,
  config?: EqualServiceSource,
  interactivity: PowerBreakdownInteractivity = powerBreakdownInteractivity(),
): PowerBreakdownPoint | null {
  const x = interactivity.value(point);
  if (!isPositive(x)) return null;
  if (point.video) return videoBreakdownForPoint(point, x);
  const model = point.modeledSystemPower;
  if (model?.status !== 'supported') return null;
  const total = modeledFacilityWattsPerGpu(point);
  if (total === null || !isPositive(point.utilityModeledWatts?.y)) return null;
  const parts = model.deploymentBreakdownWatts;
  if (!parts) return null;
  const wattsPerGpu = {} as SystemPowerBreakdown;
  for (const key of SYSTEM_POWER_CATEGORIES) {
    const watts = parts[key] / model.gpuCount;
    if (!Number.isFinite(watts) || watts < 0) return null;
    wattsPerGpu[key] = watts;
  }
  return {
    point,
    concurrency: point.conc,
    interactivity: x,
    configKey: config?.key ?? '',
    configLabel: config?.label ?? '',
    wattsPerGpu,
    totalWattsPerGpu: total,
    pue: model.pue,
    cpuBasis: model.cpuBasis,
    chassisBasis: model.chassisBasis,
  };
}

export const powerBreakdownSeriesKey = (point: Pick<InferenceData, 'hwKey' | 'precision'>) =>
  `${point.hwKey}|${point.precision}`;

export function buildPowerBreakdowns(
  points: readonly InferenceData[],
  locale: 'en' | 'zh' = 'en',
  interactivity: PowerBreakdownInteractivity = powerBreakdownInteractivity(),
): PowerBreakdownSeries[] {
  const configs = new Map(
    getEqualServiceSources(points, locale).map((source) => [source.key, source]),
  );
  const groups = new Map<string, PowerBreakdownPoint[]>();
  for (const point of observedPoints(points)) {
    const breakdown = powerBreakdownForPoint(
      point,
      configs.get(equalServiceSourceKey(point)) ?? { key: equalServiceSourceKey(point), label: '' },
      interactivity,
    );
    if (!breakdown) continue;
    const key = powerBreakdownSeriesKey(point);
    groups.set(key, [...(groups.get(key) ?? []), breakdown]);
  }
  return [...groups]
    .map(([key, entries]): PowerBreakdownSeries => {
      const sorted = entries.toSorted(
        (a, b) =>
          a.interactivity - b.interactivity ||
          a.concurrency - b.concurrency ||
          a.configKey.localeCompare(b.configKey) ||
          (a.point.id ?? 0) - (b.point.id ?? 0),
      );
      const first = sorted[0].point;
      const specs = getGpuSpecs(first.hwKey);
      return {
        key,
        hwKey: first.hwKey,
        precision: first.precision,
        label: [
          getDisplayLabel(getHardwareConfig(first.hwKey, first.model)),
          getPrecisionLabel(first.precision as Precision),
        ]
          .filter(Boolean)
          .join(' '),
        points: sorted,
        categories: SYSTEM_POWER_CATEGORIES.filter((category) =>
          sorted.some((entry) => entry.wattsPerGpu[category] > 0),
        ),
        tdpWattsPerGpu: isPositive(specs.tdp) ? specs.tdp : null,
        // Video measures no system part, so it draws no all-in provisioned reference.
        allInProvisionedWattsPerGpu:
          isPositive(specs.power) && !first.video ? specs.power * 1000 : null,
      };
    })
    .toSorted((a, b) => a.label.localeCompare(b.label) || a.key.localeCompare(b.key));
}

/** A series drawn from an unofficial-run overlay: coloured by `overlayRunColor(overlayRunIndex)`. */
export interface PowerBreakdownDisplaySeries extends PowerBreakdownSeries {
  overlayRunIndex?: number;
}

interface PowerBreakdownOverlayInput {
  points: readonly InferenceData[];
  runIndexByUrl: Record<string, number>;
  runInfos: readonly OverlayRunIdentity[];
}

/**
 * The official series followed by one series per unofficial run and hardware
 * line, keyed `hwKey|precision|run<N>` and labelled with the run tag the chart's
 * line pills use, so an overlay never merges into the official line it shadows.
 * Only the dashboard uses this; the read-only API keeps `buildPowerBreakdowns`.
 */
export function buildPowerBreakdownsWithOverlays(
  points: readonly InferenceData[],
  overlay: PowerBreakdownOverlayInput | undefined,
  locale: 'en' | 'zh' = 'en',
  interactivity: PowerBreakdownInteractivity = powerBreakdownInteractivity(),
): PowerBreakdownDisplaySeries[] {
  const overlayPoints = new Set(overlay?.points);
  const official: PowerBreakdownDisplaySeries[] = buildPowerBreakdowns(
    points.filter((point) => !overlayPoints.has(point)),
    locale,
    interactivity,
  );
  if (!overlay || overlay.points.length === 0) return orderBreakdownSeriesForDisplay(official);
  const byRun = new Map<number, InferenceData[]>();
  for (const point of overlay.points) {
    const runIndex = overlayRunIndex(point.run_url ?? null, overlay.runIndexByUrl);
    byRun.set(runIndex, [...(byRun.get(runIndex) ?? []), point]);
  }
  const overlays = [...byRun]
    .toSorted(([a], [b]) => a - b)
    .flatMap(([runIndex, group]) =>
      buildPowerBreakdowns(group, locale, interactivity).map(
        (series): PowerBreakdownDisplaySeries => {
          const run = overlay.runInfos[runIndex];
          return {
            ...series,
            key: `${series.key}|run${runIndex}`,
            label: run ? getOverlayLineLabel(series.label, run, true) : series.label,
            overlayRunIndex: runIndex,
          };
        },
      ),
    );
  return orderBreakdownSeriesForDisplay([...official, ...overlays]);
}

/**
 * The dashboard's fixed series order: official lines in the registry's hardware
 * order (the one the chart legend uses), then by label; unofficial-run lines after
 * them in run order. The chip comparison lists its rows in this order whatever the
 * slider reads, so a chip never changes place when the compared point moves.
 */
export function orderBreakdownSeriesForDisplay<S extends PowerBreakdownDisplaySeries>(
  series: readonly S[],
): S[] {
  return series.toSorted(
    (a, b) =>
      (a.overlayRunIndex ?? -1) - (b.overlayRunIndex ?? -1) ||
      getModelSortIndex(a.hwKey) - getModelSortIndex(b.hwKey) ||
      a.hwKey.localeCompare(b.hwKey) ||
      a.label.localeCompare(b.label) ||
      a.key.localeCompare(b.key),
  );
}

/**
 * What the Breakdown's x reads in: interactivity (tok/s/user) with points named by
 * concurrency, or the video X-Axis Metric with deployments named by GPU count.
 */
export interface PowerBreakdownAxis {
  /** The video X-Axis Metric, or null for interactivity. */
  video: VideoPowerXXMetric | null;
  /** The unit after a value, with its leading space. */
  unit: string;
  format: (x: number) => string;
  /** A point's short name: `c16`, or `8 GPUs`. */
  pointName: (concurrency: number) => string;
  /** A point and where it sits: `c16 · 42 tok/s/user`, `8 GPUs · 109 s`, or `8 GPUs`. */
  at: (entry: Pick<PowerBreakdownPoint, 'concurrency' | 'interactivity'>) => string;
}

const VIDEO_AXIS_UNITS = {
  p50: { en: ' s', zh: ' s' },
  videosPerGpuHour: { en: ' videos/GPU-h', zh: ' 条/GPU 小时' },
  gpus: { en: ' GPUs', zh: ' 块 GPU' },
} as const satisfies Record<VideoPowerXXMetric, Record<'en' | 'zh', string>>;

export function powerBreakdownAxis(
  xField: keyof AggDataEntry | string | undefined,
  locale: 'en' | 'zh' = 'en',
): PowerBreakdownAxis {
  const video = videoAxisOf(xField === undefined ? '' : String(xField));
  if (video === null) {
    return {
      video,
      unit: ' tok/s/user',
      format: formatInteractivity,
      pointName: (concurrency) => `c${concurrency}`,
      at: (entry) =>
        `c${entry.concurrency} · ${formatInteractivity(entry.interactivity)} tok/s/user`,
    };
  }
  const unit = VIDEO_AXIS_UNITS[video][locale];
  const format = video === 'gpus' ? (x: number) => String(Math.round(x)) : formatInteractivity;
  const pointName = (gpus: number) => videoGpuCountName(gpus, locale);
  return {
    video,
    unit,
    format,
    pointName,
    at: (entry) =>
      video === 'gpus'
        ? pointName(entry.concurrency)
        : `${pointName(entry.concurrency)} · ${format(entry.interactivity)}${unit}`,
  };
}

/**
 * Category labels for x ticks: `c16`, disambiguated as `c16 · 2` when a source
 * has more than one point at one concurrency. A video axis names its deployments
 * by GPU count instead.
 */
export function powerBreakdownPointLabels(
  points: readonly PowerBreakdownPoint[],
  axis?: Pick<PowerBreakdownAxis, 'pointName'>,
): string[] {
  const name = axis?.pointName ?? ((concurrency: number) => `c${concurrency}`);
  const totals = new Map<number, number>();
  for (const entry of points) {
    totals.set(entry.concurrency, (totals.get(entry.concurrency) ?? 0) + 1);
  }
  const seen = new Map<number, number>();
  return points.map((entry) => {
    const index = (seen.get(entry.concurrency) ?? 0) + 1;
    seen.set(entry.concurrency, index);
    return (totals.get(entry.concurrency) ?? 0) > 1
      ? `${name(entry.concurrency)} · ${index}`
      : name(entry.concurrency);
  });
}

/**
 * The same series counted at the IT boundary: the facility (PUE) part is
 * dropped from the categories and from every point's total, so a stack, a
 * total label and a comparison bar all read IT W/GPU. The source series is
 * returned unchanged when the facility is included.
 */
export function breakdownSeriesAtBoundary(
  series: PowerBreakdownSeries,
  includeFacility: boolean,
): PowerBreakdownSeries {
  if (includeFacility) return series;
  return {
    ...series,
    categories: series.categories.filter((category) => category !== 'facility'),
    points: series.points.map((entry) => ({
      ...entry,
      wattsPerGpu: { ...entry.wattsPerGpu, facility: 0 },
      totalWattsPerGpu: entry.totalWattsPerGpu - entry.wattsPerGpu.facility,
    })),
  };
}

/** IT W/GPU of a breakdown point: every part but the facility overhead. */
export function breakdownItWattsPerGpu(entry: Pick<PowerBreakdownPoint, 'wattsPerGpu'>): number {
  return SYSTEM_POWER_CATEGORIES.reduce(
    (sum, category) => (category === 'facility' ? sum : sum + entry.wattsPerGpu[category]),
    0,
  );
}

interface StackedSegment<K extends string = PowerBand> {
  key: K;
  y0: number;
  y1: number;
  watts: number;
}

/** W/GPU of one band at a point: the sum of its parts. */
export function bandWattsPerGpu(entry: Pick<PowerBreakdownPoint, 'wattsPerGpu'>, band: PowerBand) {
  return POWER_BAND_CATEGORIES[band].reduce((sum, key) => sum + entry.wattsPerGpu[key], 0);
}

/** The layer stack of a point, bottom up, in the given band order. */
export function stackPowerBands(
  entry: PowerBreakdownPoint,
  bands: readonly PowerBand[],
): StackedSegment<PowerBand>[] {
  let y = 0;
  return bands.map((key) => {
    const watts = bandWattsPerGpu(entry, key);
    const segment = { key, y0: y, y1: y + watts, watts };
    y += watts;
    return segment;
  });
}

/** The parts of one band with watts at a point, in stack order. */
export function bandPartsAt(
  entry: Pick<PowerBreakdownPoint, 'wattsPerGpu'>,
  band: PowerBand,
): { category: SystemPowerCategory; watts: number }[] {
  return POWER_BAND_CATEGORIES[band]
    .map((category) => ({ category, watts: entry.wattsPerGpu[category] }))
    .filter((part) => part.watts > 0);
}

export interface PowerPartRow {
  category: SystemPowerCategory;
  band: PowerBand;
  behaviour: PowerPartBehaviour;
  /** W/GPU at the selected point. */
  watts: number;
  /** Share of the point's IT W/GPU; the facility row's share of its facility total. */
  share: number;
  /** The part's W/GPU at every point of the series, in interactivity order. */
  history: number[];
  /** Top of this row's own sparkline scale: the part's largest W/GPU across the series. */
  max: number;
  /** Index of the selected point within `history`. */
  selectedIndex: number;
  /** Set on the GPU row's per-pool rows under a GPU role: the pool and its measured draw. */
  pool?: GpuPoolShare & { pool: GpuPool };
}

/**
 * The parts list beside the chart: one row per non-empty part of the chip at
 * the selected point, heaviest first, the facility overhead last. Shares of
 * the IT rows sum to 1; the facility row is its share of the facility total.
 */
export function powerPartRows(
  series: Pick<PowerBreakdownSeries, 'points'>,
  entry: PowerBreakdownPoint,
): PowerPartRow[] {
  const itWatts = breakdownItWattsPerGpu(entry);
  const selectedIndex = Math.max(0, series.points.indexOf(entry));
  const rows = SYSTEM_POWER_CATEGORIES.filter((category) => entry.wattsPerGpu[category] > 0).map(
    (category): PowerPartRow => {
      const history = series.points.map((point) => point.wattsPerGpu[category]);
      const watts = entry.wattsPerGpu[category];
      return {
        category,
        band: powerBandOf(category),
        behaviour: POWER_PART_BEHAVIOUR[category],
        watts,
        share:
          category === 'facility'
            ? watts / entry.totalWattsPerGpu
            : itWatts > 0
              ? watts / itWatts
              : 0,
        history,
        max: Math.max(0, ...history),
        selectedIndex,
      };
    },
  );
  return rows.toSorted((a, b) => {
    if (a.category === 'facility' || b.category === 'facility') {
      return a.category === 'facility' ? 1 : -1;
    }
    return b.watts - a.watts || a.category.localeCompare(b.category);
  });
}

interface SparklineGeometry {
  /** Closed area path from the baseline. */
  area: string;
  /** The top edge alone, for a 1 px stroke. */
  line: string;
  /** The selected point. */
  dot: { x: number; y: number };
}

/**
 * A tiny area of `values` on its own 0..max scale, one evenly spaced x per
 * value (the PowerX chart spaces points evenly too), 1 px inset so the stroke
 * and the dot stay inside the box. A single value draws a flat line.
 */
const roundPx = (value: number) => Math.round(value * 100) / 100;

export function sparklineGeometry(
  values: readonly number[],
  selectedIndex: number,
  width: number,
  height: number,
): SparklineGeometry {
  const inset = 1;
  const max = Math.max(0, ...values);
  const n = Math.max(1, values.length);
  const x = (index: number) =>
    n === 1 ? width / 2 : inset + (index / (n - 1)) * (width - 2 * inset);
  const y = (value: number) =>
    height - inset - (max > 0 ? (value / max) * (height - 2 * inset) : 0);
  const points = (values.length === 0 ? [0] : values).map((value, index) => [x(index), y(value)]);
  const f = roundPx;
  const line = points
    .map(([px, py], index) => `${index === 0 ? 'M' : 'L'}${f(px)},${f(py)}`)
    .join('');
  const area = `${line}L${f(points.at(-1)![0])},${height - inset}L${f(points[0][0])},${height - inset}Z`;
  const selected = points[Math.min(Math.max(0, selectedIndex), points.length - 1)];
  return { area, line, dot: { x: f(selected[0]), y: f(selected[1]) } };
}

interface PowerBreakdownComparisonRow<S extends PowerBreakdownSeries = PowerBreakdownSeries> {
  series: S;
  /**
   * The compared point: the one pinned for this chip, else the series' benchmark
   * point closest to the target interactivity (log distance).
   */
  entry: PowerBreakdownPoint;
  /** True when `entry` is the chip's pinned point rather than the slider's nearest. */
  pinned: boolean;
}

/**
 * Compared points pinned per chip by a click on a column of its drill-down:
 * series key (`hwKey|precision`, `|run<N>` for an unofficial run) to concurrency.
 * A pinned chip is compared at that point whatever the slider reads; moving the
 * slider drops every pin. Shared as `i_pbpoint`, `key:concurrency` pairs joined
 * by commas; a pair naming a chip or a concurrency the view does not have is
 * carried but applies to nothing.
 */
export type PowerComparedPoints = Readonly<Record<string, number>>;

const COMPARED_POINT_PAIR = /^\s*(?<key>[^:,\s]+)\s*:\s*(?<concurrency>\d+)\s*$/u;

export function parseComparedPoints(value: string | null | undefined): PowerComparedPoints {
  const points: Record<string, number> = {};
  if (!value) return points;
  for (const pair of value.split(',')) {
    const match = COMPARED_POINT_PAIR.exec(pair);
    if (!match?.groups) continue;
    const concurrency = Number(match.groups.concurrency);
    if (Number.isInteger(concurrency) && concurrency > 0) points[match.groups.key] = concurrency;
  }
  return points;
}

/** The `i_pbpoint` value of a set of pins; empty (the parameter's default) when none. */
export function serializeComparedPoints(points: PowerComparedPoints): string {
  return Object.entries(points)
    .toSorted(([a], [b]) => a.localeCompare(b))
    .map(([key, concurrency]) => `${key}:${concurrency}`)
    .join(',');
}

/**
 * The series' point at `concurrency`, or null when it has none. A source with two
 * points at one concurrency (`c16 · 1`, `c16 · 2`) gives the one nearest `near`.
 */
export function breakdownPointAtConcurrency(
  series: Pick<PowerBreakdownSeries, 'points'>,
  concurrency: number,
  near: number | null = null,
): PowerBreakdownPoint | null {
  const candidates = series.points.filter((point) => point.concurrency === concurrency);
  if (candidates.length <= 1 || near === null) return candidates[0] ?? null;
  return nearestBreakdownPoint({ points: candidates }, near);
}

/** A chip is compared only when its nearest point is within this ratio of the target. */
export const COMPARISON_MAX_RATIO = 1.5;

/**
 * Interactivity every series can be compared at: the geometric middle of the
 * range all series cover, or of the full range when they do not overlap.
 */
export function defaultComparisonInteractivity(
  series: readonly PowerBreakdownSeries[],
): number | null {
  const ranges = series
    .map((entry) => entry.points.map((point) => point.interactivity))
    .filter((values) => values.length > 0)
    .map((values) => [Math.min(...values), Math.max(...values)] as const);
  if (ranges.length === 0) return null;
  const lo = Math.max(...ranges.map(([min]) => min));
  const hi = Math.min(...ranges.map(([, max]) => max));
  const [a, b] =
    lo <= hi
      ? [lo, hi]
      : [Math.min(...ranges.map(([min]) => min)), Math.max(...ranges.map(([, max]) => max))];
  return Math.sqrt(a * b);
}

/** The series' point nearest `target` on a log scale, whatever the distance; null when empty. */
export function nearestBreakdownPoint(
  series: Pick<PowerBreakdownSeries, 'points'>,
  target: number,
): PowerBreakdownPoint | null {
  if (!(target > 0)) return series.points[0] ?? null;
  let best: PowerBreakdownPoint | null = null;
  let bestDistance = Infinity;
  for (const point of series.points) {
    const distance = Math.abs(Math.log(point.interactivity / target));
    if (distance < bestDistance) {
      best = point;
      bestDistance = distance;
    }
  }
  return best;
}

/**
 * One row per series, in the order given, at its pinned point when it has one,
 * else at its point nearest `target`. A series without a pin is left out when
 * its closest point is more than `maxRatio`× away, so a chip is never compared
 * at a load it was not benchmarked near.
 */
export function compareBreakdownsAt<S extends PowerBreakdownSeries>(
  series: readonly S[],
  target: number,
  maxRatio = COMPARISON_MAX_RATIO,
  pinnedPoints: PowerComparedPoints = {},
): { rows: PowerBreakdownComparisonRow<S>[]; outOfRange: S[] } {
  const rows: PowerBreakdownComparisonRow<S>[] = [];
  const outOfRange: S[] = [];
  const near = target > 0 ? target : null;
  for (const entry of series) {
    const pinnedConcurrency = pinnedPoints[entry.key];
    const pinned =
      pinnedConcurrency === undefined
        ? null
        : breakdownPointAtConcurrency(entry, pinnedConcurrency, near);
    if (pinned) {
      rows.push({ series: entry, entry: pinned, pinned: true });
      continue;
    }
    const best = near === null ? null : nearestBreakdownPoint(entry, near);
    if (best && Math.abs(Math.log(best.interactivity / target)) <= Math.log(maxRatio)) {
      rows.push({ series: entry, entry: best, pinned: false });
    } else {
      outOfRange.push(entry);
    }
  }
  return { rows, outOfRange };
}

/**
 * Every band at an arbitrary x, linearly interpolated between the two
 * neighbouring points (clamped to the ends), so a hover between columns can
 * name the band under the cursor and its W/GPU there.
 */
export function stackedBandsAt(
  points: readonly { x: number; entry: PowerBreakdownPoint }[],
  x: number,
  bands: readonly PowerBand[],
): StackedSegment<PowerBand>[] {
  if (points.length === 0) return [];
  const sorted = points.toSorted((a, b) => a.x - b.x);
  let right = sorted.findIndex((point) => point.x >= x);
  if (right === -1) right = sorted.length - 1;
  const left = Math.max(0, right - 1);
  const a = sorted[left];
  const b = sorted[right];
  const span = b.x - a.x;
  const mix = span > 0 ? Math.min(1, Math.max(0, (x - a.x) / span)) : 0;
  const stackA = stackPowerBands(a.entry, bands);
  const stackB = stackPowerBands(b.entry, bands);
  const lerp = (from: number, to: number) => from + (to - from) * mix;

  return stackA.map((segment, index) => {
    const other = stackB[index];
    return {
      key: segment.key,
      y0: lerp(segment.y0, other.y0),
      y1: lerp(segment.y1, other.y1),
      watts: lerp(segment.watts, other.watts),
    };
  });
}

/** The band (in stack order) that contains `watts`; null above the stack or below zero. */
export function bandAtWatts<K extends string>(
  bands: readonly StackedSegment<K>[],
  watts: number,
): StackedSegment<K> | null {
  if (!(watts >= 0)) return null;
  return bands.find((band) => band.watts > 0 && watts >= band.y0 && watts <= band.y1) ?? null;
}

/** One measured GPU pool of a disaggregated deployment. */
export interface GpuPoolShare {
  /** GPUs in the pool. */
  gpus: number;
  /** The pool's measured average board power per GPU. */
  watts: number;
  /** The pool's share of the deployment's measured GPU watts (the two pools sum to 1). */
  share: number;
}

export type GpuPool = 'prefill' | 'decode';
export const GPU_POOLS = ['prefill', 'decode'] as const satisfies readonly GpuPool[];

export type GpuPoolSplit = Record<GpuPool, GpuPoolShare>;

/**
 * How a disaggregated point's measured GPU layer splits between its prefill and
 * decode pools: each pool weighted by its GPU count × its measured W/GPU, so
 * prefill share = Np·Wp / (Np·Wp + Nd·Wd). Null when the point cannot split: an
 * aggregated run (every GPU does both) or a disaggregated one missing either
 * pool's GPU count or measured watts. Only the GPU layer splits; the modeled
 * layers describe the whole deployment.
 */
export function gpuPoolSplit(
  point: Pick<
    InferenceData,
    | 'disagg'
    | 'num_prefill_gpu'
    | 'num_decode_gpu'
    | 'measuredPrefillAvgPower'
    | 'measuredDecodeAvgPower'
  >,
): GpuPoolSplit | null {
  if (!point.disagg) return null;
  const prefillGpus = point.num_prefill_gpu;
  const decodeGpus = point.num_decode_gpu;
  const prefillWatts = point.measuredPrefillAvgPower?.y;
  const decodeWatts = point.measuredDecodeAvgPower?.y;
  if (
    !isPositive(prefillGpus) ||
    !isPositive(decodeGpus) ||
    !isPositive(prefillWatts) ||
    !isPositive(decodeWatts)
  ) {
    return null;
  }
  const prefill = prefillGpus * prefillWatts;
  const decode = decodeGpus * decodeWatts;
  const total = prefill + decode;
  return {
    prefill: { gpus: prefillGpus, watts: prefillWatts, share: prefill / total },
    decode: { gpus: decodeGpus, watts: decodeWatts, share: decode / total },
  };
}

/** One pool's slice of a breakdown point's GPU layer, in the stack's W/GPU. */
export interface GpuPoolSegment extends GpuPoolShare {
  pool: GpuPool;
  /** The pool's slice of the GPU layer (W per allocated GPU): layer × share. */
  layerWatts: number;
  /** Bottom and top of the slice in the stack (prefill sits under decode). */
  y0: number;
  y1: number;
}

/** The GPU layer of a breakdown point cut into its pools, bottom up; null when it cannot split. */
export function gpuPoolSegments(
  entry: Pick<PowerBreakdownPoint, 'point' | 'wattsPerGpu'>,
): GpuPoolSegment[] | null {
  const split = gpuPoolSplit(entry.point);
  if (!split) return null;
  const layer = bandWattsPerGpu(entry, 'gpu');
  let y = 0;
  return GPU_POOLS.map((pool) => {
    const layerWatts = layer * split[pool].share;
    const segment = {
      pool,
      ...split[pool],
      layerWatts,
      y0: y,
      y1: y + layerWatts,
    };
    y += layerWatts;
    return segment;
  });
}

/** A dimmed pool keeps this share of its layer's fill. */
export const GPU_POOL_DIMMED_OPACITY = 0.3;

/**
 * The parts list under a GPU role: the GPU row becomes one row per pool (prefill, then
 * decode), each the pool's slice of the GPU layer with its GPU count and measured W/GPU;
 * every other row is unchanged. A point that cannot split keeps its whole GPU row.
 */
export function powerPartRowsByPool(
  series: Pick<PowerBreakdownSeries, 'points'>,
  entry: PowerBreakdownPoint,
): PowerPartRow[] {
  const rows = powerPartRows(series, entry);
  const segments = gpuPoolSegments(entry);
  if (!segments) return rows;
  const itWatts = breakdownItWattsPerGpu(entry);
  return rows.flatMap((row) => {
    if (row.category !== 'gpu') return [row];
    return segments.map((segment): PowerPartRow => {
      const history = series.points.map(
        (point) =>
          gpuPoolSegments(point)?.find((other) => other.pool === segment.pool)?.layerWatts ?? 0,
      );
      return {
        ...row,
        watts: segment.layerWatts,
        share: itWatts > 0 ? segment.layerWatts / itWatts : 0,
        history,
        max: Math.max(0, ...history),
        pool: {
          pool: segment.pool,
          gpus: segment.gpus,
          watts: segment.watts,
          share: segment.share,
        },
      };
    });
  });
}
