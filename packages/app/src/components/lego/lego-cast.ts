/**
 * The cast on the chart. Minifigures rest on the plot of every chart and each one has a job
 * that reads the chart: a point, a line, an axis. Nothing here takes pointer input, changes a
 * colour of the data or touches the chart's own nodes: the figures live in one layer beside the
 * chart's canvas, and positions are read from `scatterPoints()`, `plotBounds` and the series
 * paths when the chart paints, never per animation frame.
 *
 * At rest (at most six):
 * - Unikitty sits on the highest point of the chart and turns into Angry Kitty on a reset;
 * - Emmet stands on the newest point holding the instructions, open at its date;
 * - Benny flies between curves, and takes out his spaceship when a chart is rebuilt;
 * - Wyldstyle climbs the leading line; a zoom gives her Master Builder vision, which numbers
 *   the parts in view;
 * - Lord Business inspects a brick and glues down the pinned point;
 * - the builder lays the leading line stud by stud, patrols it, and takes a series apart into
 *   a pile under the x-axis when it is switched off in the legend.
 *
 * Guests: the giant hand picks up the hovered brick, the brick separator pries a series off,
 * ghost Vitruvius hangs over an emptied chart, a loose brick waits under the x-axis.
 */
import { plotBounds } from '@/lib/d3-chart/plot-bounds';
import { formatLargeNumber } from '@/lib/charts/chart-rendering';
import {
  CANVAS_POINT_LAYER_SELECTOR,
  POINT_HIT_AREA_CLASS,
} from '@/lib/d3-chart/layers/canvas-point-registry';
import type { CanvasPointLayerElement } from '@/lib/d3-chart/layers/canvas-points';
import { chartExportSources } from '@/lib/d3-chart/export-registry';
import { formatPerfRatio } from '@/lib/d3-chart/layers/perf-ruler';
import { placeFloatingTooltip, stickyHeaderBottom } from '@/lib/d3-chart/tooltip-placement';
import { getHardwareConfig } from '@/lib/catalog/constants';
import { getPointHardwareConfig } from '@/lib/benchmarks/inference-labels';
import { getInferenceModelBySlug } from '@/lib/routing/inference-model-slug';
import { formatNumber, getDisplayLabel } from '@/lib/shared/utils';
import {
  costMetricFamily,
  costTierOptionLabel,
  metricCostTier,
  metricForCostTier,
  METRIC_REGISTRY,
  resolveMetricConfigKey,
  type MetricDefinition,
  type MetricKey,
} from '@/components/inference/metric-registry';
import { formatHoverValue } from '@/components/inference/utils/tooltipUtils';
import { baseSku } from '@/components/inference/utils/best-series-per-sku';
import { watchReading } from './lego-reading-witness';
import { prefersReducedMotion } from './lego-store';

const IMG = '/decorative/lego/img/';
const CHART_SVG = "svg[data-testid='d3-chart-svg']";
const LAYER_CLASS = 'lego-cast';
const SHY_DISTANCE = 50;
const RESET_BUTTON =
  "[data-testid='zoom-reset-button'], [data-testid='scatter-reset-filter'], [data-testid='legend-toolbar'] button:not([data-testid='legend-close-button'], [data-testid='legend-open-button'], [data-testid='legend-advanced-toggle'])";
/** The "Log Scale" switch of a chart's legend, and its label. */
const LOG_SWITCH = "[id$='log-scale'], label[for$='log-scale']";
const OPTIMAL_SWITCH = "[role='switch'][id$='hide-non-optimal']";
const STOCK_READING_CONTROL =
  '.perf-ruler-hit, [data-testid="inference-chart-view-btn"], [data-testid="quick-filter-best-per-sku"], [data-testid^="quick-filter-vendor-"][aria-pressed], [data-slot="select-item"][data-value^="y_"]';
const BUILD_MS = 1500;

type Name =
  | 'unikitty'
  | 'emmet'
  | 'benny'
  | 'wyldstyle'
  | 'business'
  | 'builder'
  | 'hanger'
  | 'hand'
  | 'spaceship'
  | 'separator'
  | 'vitruvius';

/** Cutouts and their width over height. */
const ART: Record<Name, { file: string; ratio: number; scale: number }> = {
  unikitty: { file: 'unikitty.webp', ratio: 163 / 176, scale: 0.8 },
  emmet: { file: 'emmet.webp', ratio: 105 / 176, scale: 1 },
  benny: { file: 'benny-float.webp', ratio: 213 / 260, scale: 0.9 },
  wyldstyle: { file: 'wyldstyle.webp', ratio: 104 / 176, scale: 1 },
  business: { file: 'business.webp', ratio: 104 / 176, scale: 1.1 },
  builder: { file: 'builder.webp', ratio: 105 / 176, scale: 1 },
  hanger: { file: 'emmet-run.webp', ratio: 203 / 300, scale: 1 },
  hand: { file: 'hand.webp', ratio: 220 / 195, scale: 1.1 },
  spaceship: { file: 'spaceship.webp', ratio: 439 / 300, scale: 1 },
  separator: { file: 'separator.webp', ratio: 141 / 120, scale: 0.7 },
  vitruvius: { file: 'vitruvius.webp', ratio: 156 / 176, scale: 1.2 },
};

const RESTING: readonly Name[] = ['unikitty', 'emmet', 'benny', 'wyldstyle', 'business', 'builder'];

export type LegoCastEvent =
  | { type: 'hover'; stuck: boolean }
  | { type: 'put-back' }
  | { type: 'pin'; x: number; y: number }
  | { type: 'unpin' }
  | { type: 'series-off'; pieces: number }
  | { type: 'series-on' }
  | { type: 'zoom'; parts: number }
  | { type: 'crown'; series: string; count: number }
  | { type: 'compare'; series: string; left: string; right: string }
  | { type: 'booklet'; before: string; after: string; pieces: number }
  | { type: 'reset'; pieces: number; svg: SVGSVGElement }
  | { type: 'foot'; x: number; y: number }
  | { type: 'stud'; step: number }
  | { type: 'flight' }
  | { type: 'helmet'; series: string; value: string; unit: string }
  | { type: 'collect'; x: number; y: number }
  | { type: 'pry'; x: number; y: number }
  | { type: 'cop'; log: boolean; low: string; high: string; decades: string }
  | { type: 'oracle'; series: string; value: string; unit: string }
  | { type: 'bridge'; first: string; second: string }
  | { type: 'octan'; before: number; after: number; precision: string }
  | { type: 'couch'; prefill: number; decode: number }
  | { type: 'parts'; chips: number }
  | { type: 'separator-run'; series: string; value: string; unit: string }
  | { type: 'managers'; count: number; total: number }
  | { type: 'view-changed' }
  | { type: 'moment-front'; topic: string | null }
  | { type: 'reading-cue'; kind: ReadingKind; current: () => boolean }
  | { type: 'gear'; log: boolean; low: string; high: string };

export interface LegoCastCallbacks {
  onEvent: (event: LegoCastEvent) => void;
  movieLabel: (event: MovieEvent) => string;
  movieRail: (event: MovieEvent) => string;
  dockPlate: (topic: string, text: string | null, queued?: boolean) => void;
  emptyLabel: () => string;
  /** Text of the booklet Emmet holds, for the date of the newest point. */
  newestLabel: (date: string) => string;
  /** The label on the glue. */
  glueLabel: () => string;
  /** True while the brick separator tool is in hand. */
  separatorHeld: () => boolean;
}

export interface LegoCast {
  /** A chart started its build-in animation. */
  build: (svg: SVGSVGElement, rebuilt: boolean) => void;
  /** A chart painted a frame: positions may have changed. */
  painted: (svg: SVGSVGElement) => void;
  noticed: (svg: SVGSVGElement, notices: Element) => void;
  /** A scatter chart lost all of its points. */
  emptied: (element: Element) => void;
  /** The spaceship crosses the chart and drops studs on it. */
  flyover: () => void;
  freeze: (on: boolean) => void;
  dispose: () => void;
}

interface Pt {
  datum: unknown;
  key: string;
  x: number;
  y: number;
  series: string;
  color: string;
  actualDate: string;
  id: string;
  hovered: boolean;
  interactive: boolean;
  label: string;
  value: number;
  hardware: string;
  precision: string;
  chips: number;
  runUrl: string;
  routerName: string;
  model: string;
  prefill: number;
  decode: number;
  disagg: boolean;
}

interface Line {
  series: string;
  color: string;
  node?: SVGPathElement;
  /** Points along the drawn path, left to right, in layer pixels. */
  path: { x: number; y: number }[];
}

interface Box {
  left: number;
  top: number;
  width: number;
  height: number;
}

type MovieEvent =
  | Extract<
      LegoCastEvent,
      {
        type: 'bridge' | 'octan' | 'couch' | 'helmet' | 'oracle' | 'parts' | 'separator-run';
      }
    >
  | { type: ReadingKind; [field: string]: string | number };
const READING_ART = {
  'metalbeard-haul': ['metalbeard.webp', 68, 64],
  'trench-run': ['tie-death-star.webp', 57, 71],
  'cheese-slope': ['cheese-slope.webp', 65, 51],
  'trophy-podium': ['trophy-cup.webp', 42, 46],
  'city-race': ['city-race-car.webp', 72, 55],
  'stud-price-tag': ['round-stud-price.webp', 38, 37],
  'technic-ratio': ['technic-gear-large.webp', 62, 45],
  'batman-first-try': ['batman-first-try.webp', 49, 55],
  'kragle-series-off': ['kragle-lord-business.webp', 33, 94],
  'awesome-leader': ['everyone-awesome-display.webp', 76, 52],
  'spaceship-slope': ['spaceship.webp', 79, 50],
  'taco-countdown': ['taco-tuesday.webp', 49, 58],
  'duplo-arrival': ['duplo-alien.webp', 53, 97],
  'head-swap': ['emmet.webp', 38, 64],
  'barefoot-brick': ['barefoot-lifeguard.webp', 44, 58],
  'sorting-tray': ['sorting-tray.webp', 64, 47],
  'stud-stack': ['brick-stack-1x2.webp', 54, 52],
  'the-special': ['piece-of-resistance.webp', 55, 61],
  'missing-pants': ['pantsguy.webp', 57, 100],
  'closest-series': ['separator.webp', 61, 52],
  'ideas-supporters': ['brick-2x4-red.webp', 63, 47],
  'six-bricks': ['brick-2x4-red.webp', 63, 47],
  'classic-space': ['benny.webp', 43, 70],
  'instruction-steps': ['emmet.webp', 38, 64],
  'lloyd-spinjitzu': ['lloyd-spinjitzu.webp', 42, 70],
  'falcon-payload': ['ucs-falcon.webp', 83, 49],
  'stud-ruler': ['minifigure-ruler.webp', 75, 58],
  'cop-leader-flip': ['cop-happy.webp', 51, 71],
  'newsroom-filter': ['friends-newsroom-van.webp', 74, 65],
  'starting-grid': ['ferrari-grid.webp', 76, 52],
  'sku-shelf': ['friends-grocery.webp', 79, 60],
  'cloud-cost-tier': ['cloud-car.webp', 70, 55],
} as const;
type ReadingKind = keyof typeof READING_ART;
const CONTROL_MOMENTS: ReadonlySet<ReadingKind> = new Set([
  'stud-ruler',
  'cop-leader-flip',
  'newsroom-filter',
  'starting-grid',
  'sku-shelf',
  'cloud-cost-tier',
]);
const FEATURED_MOMENTS = new Set<ReadingKind>([
  ...CONTROL_MOMENTS,
  'the-special',
  'missing-pants',
  'closest-series',
  'ideas-supporters',
  'six-bricks',
  'classic-space',
  'instruction-steps',
  'lloyd-spinjitzu',
  'falcon-payload',
  'head-swap',
]);
const featuresReading = (kind: MovieEvent['type'], plot: Pick<Survey['plot'], 'left' | 'right'>) =>
  // The desktop trench caption fits beside its prop; only the narrow caption needs the rail.
  kind === 'trench-run' ? plot.right - plot.left < 400 : FEATURED_MOMENTS.has(kind as ReadingKind);
type PlateKind = MovieEvent['type'] | 'newest' | 'kragle';
// These live props have a stock-data reading of their own. Give the active
// caption a safe seat with its artwork instead of displacing it before it reads.
const PAIRED_FRONT_PLATES: ReadonlySet<PlateKind> = new Set([
  'awesome-leader',
  'barefoot-brick',
  'cop-leader-flip',
  'head-swap',
  'ideas-supporters',
  'lloyd-spinjitzu',
  'missing-pants',
  'six-bricks',
  'stud-stack',
]);
const NARRATED_PLATES: ReadonlySet<PlateKind> = new Set([
  'barefoot-brick',
  'bridge',
  'octan',
  'couch',
  'helmet',
  'oracle',
  'separator-run',
]);
const PARALLEL_NARRATION: ReadonlySet<PlateKind> = new Set(['barefoot-brick', 'separator-run']);
const RAIL_ON_DISPLACEMENT: ReadonlySet<PlateKind> = new Set([
  'kragle-series-off',
  'batman-first-try',
]);
const PLOT_READING_MS = 3220;
const PAIRED_READING_MS = 1900;
const WIDE_SWAP_READING_MS = 2100;
const SOLO_PODIUM_READING_MS = 2320;
const GLUE_RELEASE_MS = 310;
const RESTORED_PLOT_PLATES: ReadonlySet<PlateKind> = new Set([
  'awesome-leader',
  'barefoot-brick',
  'batman-first-try',
  'classic-space',
  'closest-series',
  'couch',
  'duplo-arrival',
  'helmet',
  'kragle',
  'kragle-series-off',
  'metalbeard-haul',
  'missing-pants',
  'octan',
  'oracle',
  'parts',
  'separator-run',
  'sku-shelf',
  'spaceship-slope',
  'stud-price-tag',
  'taco-countdown',
  'the-special',
  'trophy-podium',
]);
const QUEUED_PHONE_PLOT_PLATES: ReadonlySet<PlateKind> = new Set([
  'batman-first-try',
  'oracle',
  'stud-price-tag',
  'taco-countdown',
  'trophy-podium',
]);
const dockedDatumTopic = (kind: PlateKind) =>
  kind === 'helmet' ? 'cast-helmet-landing' : kind === 'octan' ? 'cast-octan-count' : undefined;
interface Anchor {
  x: number;
  y: number;
}
interface Plate {
  label: HTMLElement;
  leader: HTMLElement;
  anchor: Anchor;
  prop: HTMLElement;
  rail: string;
  docked: boolean;
  pointKey?: string;
  settled?: Box;
  priority?: boolean;
  shownAt?: number;
  releaseUntil?: number;
  railReadyAt?: number;
}

interface Seat extends Box {
  /** What the seat was chosen for; a figure keeps its seat while this is unchanged. */
  anchor: string;
}

interface Survey {
  hasVisibleMarker: boolean;
  plot: { left: number; top: number; right: number; bottom: number };
  points: Pt[];
  pointsIncludingFaded: Pt[];
  plottedValues: string[];
  lines: Line[];
  labels: Box[];
  bars: Box[];
  axisLabel: Box | null;
  grip: { x: number; y: number; kind: 'label' | 'panel' | 'brick' } | null;
}

interface Stage {
  svg: SVGSVGElement;
  host: HTMLElement;
  layer: HTMLDivElement;
  captionLayer: HTMLDivElement;
  figures: Map<Name, HTMLElement>;
  seats: Map<Name, Seat>;
  survey: Survey | null;
  series: Map<string, Line>;
  piles: Map<string, HTMLElement>;
  studs: HTMLElement | null;
  studsOf: string;
  hoverKey: string | null;
  tapKey: string | null;
  pinKey: string | null;
  lastStockPin: { key: string; view: string } | null;
  pinHistory: Set<string>;
  crossedPin: string | null;
  grabbing: boolean;
  glue: HTMLElement | null;
  plates: Map<PlateKind, Plate>;
  floor: HTMLElement | null;
  loops: Map<Name, { signature: string; animation: Animation; corridor: Box[] }>;
  ghost: boolean;
  hadPoints: boolean;
  busyUntil: number;
  walking: Animation | null;
  walkingCorridor: Box[];
  subject: string;
  model: string;
  modelLabel: string;
  heading: string;
  bookletReadyAt: number;
  newestReadyAt: number;
  newestExportUntil?: number;
  visionBoxes: Box[];
  timer: number | undefined;
  lastSurvey: number;
  viewKey: string;
  zoomRequest: number;
  legendReadingRequest: number;
  loose: HTMLElement[];
  /** The y-axis tick labels at the last look. */
  ticks: string;
  /** Set when "Log Scale" is pressed, until the axis has been redrawn. */
  gearWatch: number;
  h100Presented: boolean;
  legendWatch: {
    leader: Pt | null;
    pointsBefore: ReadonlySet<string>;
    arrivalScheduled?: boolean;
    lineup: string;
    until: number;
    after: number;
    id: string;
    fromLabel: boolean;
    h100: boolean;
    hidesSeries: boolean;
    restoresSeries: boolean;
  } | null;
  gear: { element: HTMLElement; seat: Box } | null;
}

const field = (datum: unknown, name: string): unknown =>
  datum && typeof datum === 'object' ? (datum as Record<string, unknown>)[name] : undefined;

const text = (value: unknown): string =>
  typeof value === 'string' || typeof value === 'number' ? String(value) : '';

const live = (element: Element): boolean =>
  element.checkVisibility?.({
    opacityProperty: true,
    visibilityProperty: true,
  }) ?? true;

function overlaps(a: Box, b: Box): boolean {
  return (
    a.left < b.left + b.width &&
    a.left + a.width > b.left &&
    a.top < b.top + b.height &&
    a.top + a.height > b.top
  );
}

/** Reserve the space swept between the compositor's stops, not just its current frame. */
function sweptBoxes(stops: Box[]): Box[] {
  return stops.slice(1).map((b, i) => {
    const a = stops[i];
    const left = Math.min(a.left, b.left);
    const top = Math.min(a.top, b.top);
    return {
      left,
      top,
      width: Math.max(a.left + a.width, b.left + b.width) - left,
      height: Math.max(a.top + a.height, b.top + b.height) - top,
    };
  });
}

/** Include the nested sprite's seven-degree tilt and three-pixel hop, plus rounding. */
function gaitBox(box: Box): Box {
  return {
    left: box.left - 9,
    top: box.top - 7,
    width: box.width + 18,
    height: box.height + 11,
  };
}

function inset(box: Box, by: number): Box {
  return {
    left: box.left + box.width * by,
    top: box.top + box.height * by,
    width: box.width * (1 - by * 2),
    height: box.height * (1 - by * 2),
  };
}

function tickValue(label: string): number {
  const groups = /^(?<number>[\d.,]+)\s*(?<scale>[kmbt]?)$/iu.exec(label)?.groups;
  if (!groups) return NaN;
  const power = ['', 'k', 'm', 'b', 't'].indexOf(groups.scale.toLowerCase());
  return Number(groups.number.replaceAll(',', '')) * 1000 ** power;
}

function subjectOf(svg: SVGSVGElement): string {
  return svg.closest('figure')?.querySelector('figcaption')?.textContent ?? '';
}

function runDateEdge(points: readonly Pt[], newest: boolean): Pt | undefined {
  let edge: Pt | undefined;
  for (const point of points) {
    if (!point.actualDate) continue;
    if (!edge) {
      edge = point;
      continue;
    }
    const order = point.actualDate.localeCompare(edge.actualDate);
    if (
      (newest ? order > 0 : order < 0) ||
      (order === 0 && point.key.localeCompare(edge.key) < 0)
    ) {
      edge = point;
    }
  }
  return edge;
}

function chartModel(): string {
  const url = new URL(window.location.href);
  return (
    url.searchParams.get('g_model') ??
    /^\/(?:zh\/)?infx\/inference\/(?<slug>[^/]+)\/?$/u.exec(url.pathname)?.groups?.slug ??
    ''
  );
}

const leaderPoint = (survey: Survey) =>
  survey.points.reduce<Pt | null>((top, point) => (!top || point.y < top.y ? point : top), null);

const metricLeader = (survey: Survey, metric: MetricKey) => {
  const direction = METRIC_REGISTRY[metric].polarity;
  if (!direction) return null;
  return survey.points
    .filter(({ value }) => Number.isFinite(value))
    .toSorted(
      (a, b) =>
        (direction === 'lower' ? a.value - b.value : b.value - a.value) ||
        a.key.localeCompare(b.key),
    )[0];
};
const withUnit = (value: string, unit: string) => [value, unit].filter(Boolean).join(' ');

const stockExportMenu = () =>
  document
    .querySelector('[data-testid="export-png-button"]')
    ?.closest('[data-state="open"][role="dialog"]');

const seriesName = (series: string) => series.split('_')[0]?.toUpperCase() ?? series;
const lineup = (survey: Survey) =>
  [...new Set(survey.points.map((point) => point.series))].sort().join('|');
const h100Solo = (survey: Survey) =>
  survey.points.length > 0 &&
  survey.points.every((point) => /^h100(?:$|[^0-9])/i.test(point.hardware));
const pointMetric = (stage: Stage, point: Pt) => ({
  series: getDisplayLabel(
    getPointHardwareConfig(
      {
        hwKey: point.hardware,
        model: point.model || chartModel(),
        run_url: point.runUrl,
        router_name: point.routerName,
      },
      getHardwareConfig(point.hardware, chartModel()),
    ),
  ),
  value: formatHoverValue(
    point.value,
    new URLSearchParams(location.search).get('i_metric') ?? undefined,
  ),
  unit:
    /[（(](?<unit>[^（）()]*)[）)]\s*$/u.exec(
      stage.svg.querySelector('.y-axis-label')?.textContent ?? '',
    )?.groups?.unit ?? '',
});
const chartYMetric = (svg: SVGSVGElement, metricKey?: string) => {
  const axis = (svg.querySelector('.y-axis-label')?.textContent ?? '').trim();
  const key = resolveMetricConfigKey(
    metricKey ?? new URLSearchParams(location.search).get('i_metric'),
  );
  const unit = /[（(](?<unit>[^（）()]*)[）)]\s*$/u.exec(axis);
  const axisFormat = (value: number) => {
    let result: string | undefined;
    chartExportSources.get(svg)?.(({ yAxis }) => {
      result = yAxis?.tickFormat?.(value);
    });
    return result || formatLargeNumber(value);
  };
  return {
    name: unit ? axis.slice(0, unit.index).trim() : axis,
    unit: unit?.groups?.unit ?? '',
    format: (value: number) => formatHoverValue(value, key),
    axisFormat,
  };
};
const selectedMetricKey = (selector?: string) => {
  const control = selector
    ? [...document.querySelectorAll<HTMLElement>(selector)].find(live)
    : undefined;
  return resolveMetricConfigKey(
    control?.dataset.value ?? new URLSearchParams(location.search).get('i_metric'),
  ).slice(2) as MetricKey;
};
const readingLocale = () =>
  document.documentElement.lang.toLowerCase().startsWith('zh') ? 'zh' : 'en';
const datumMetric = (datum: unknown, metric: MetricKey) => {
  const value = field(field(datum, metric), 'y');
  return typeof value === 'number' && Number.isFinite(value) ? value : NaN;
};
interface ReadingProof {
  values: Record<string, string>;
  operands: Record<string, unknown>;
}

function readingNumbers(
  stage: Stage,
  survey: Survey,
  point: Pt,
  kind: ReadingKind,
  ranks: readonly Pt[],
  comparison: readonly Pt[],
): ReadingProof | undefined {
  const metric = chartYMetric(stage.svg);
  const pinnedPoint = () => ({ point: point.key, value: point.value });
  const x = (entry: Pt) => Number(field(entry.datum, 'x'));
  const count = (points: readonly Pt[]) => points.reduce((total) => total + 1, 0);
  switch (kind) {
    case 'the-special': {
      const yDirection = METRIC_REGISTRY[selectedMetricKey()].polarity === 'lower' ? 'min' : 'max';
      const points = survey.points.filter(({ value }) => Number.isFinite(value));
      const bestY = Math[yDirection](...points.map(({ value }) => value));
      const winners = points.filter((entry) => entry.value === bestY);
      if (winners.length !== 1 || winners[0].key !== point.key) return;
      return {
        values: { x: formatHoverValue(x(point)), y: metric.format(bestY) },
        operands: {
          ...pinnedPoint(),
          x: x(point),
          yDirection,
          runs: points.map((entry) => ({ key: entry.key, x: x(entry), y: entry.value })),
        },
      };
    }
    case 'lloyd-spinjitzu': {
      const best = Math.max(...survey.points.map(x).filter(Number.isFinite));
      return {
        values: { speed: formatHoverValue(best) },
        operands: { point: point.key, x: x(point), best },
      };
    }
    case 'ideas-supporters': {
      const threshold = 10 ** 4;
      const best = Math.min(
        ...survey.points.map(({ value }) => value).filter((value) => value >= threshold),
      );
      return {
        values: {
          threshold: metric.format(threshold).replace(/\.0(?=[kK]$)/u, ''),
          value: metric.format(best),
        },
        operands: { ...pinnedPoint(), threshold, best },
      };
    }
    case 'six-bricks': {
      const keys = [...stage.pinHistory];
      return {
        values: { pins: formatNumber(new Set(keys).size), combinations: formatNumber(915_103_765) },
        operands: { keys, catalogueCombinations: 915_103_765 },
      };
    }
    case 'classic-space': {
      const oldest = survey.points
        .map(({ actualDate }) => actualDate)
        .filter(Boolean)
        .toSorted()[0];
      if (!oldest) return;
      return {
        values: { date: oldest.slice(0, 10) },
        operands: { point: point.key, actualDate: point.actualDate, oldest },
      };
    }
    case 'instruction-steps': {
      const concurrencies = [
        ...new Set(
          survey.points
            .filter(
              ({ series, label }) =>
                series === point.series && label && Number.isFinite(Number(label)),
            )
            .map(({ label }) => label),
        ),
      ].sort((a, b) => Number(a) - Number(b));
      return {
        values: {
          count: formatNumber(concurrencies.length),
          from: concurrencies[0],
          to: concurrencies.at(-1)!,
        },
        operands: { point: point.key, concurrencies },
      };
    }
    case 'falcon-payload': {
      return {
        values: {
          pieces: new Intl.NumberFormat('en-US').format(7_541),
          count: formatNumber(count(survey.points)),
        },
        operands: { cataloguePieces: 7_541, plottedKeys: survey.points.map(({ key }) => key) },
      };
    }
    case 'closest-series': {
      const other = ranks[0];
      if (!other) return;
      return {
        values: {
          gap: metric.format(Math.abs(other.value - point.value)),
          x: formatHoverValue(x(point)),
          otherX: formatHoverValue(x(other)),
        },
        operands: {
          first: pinnedPoint(),
          second: { point: other.key, value: other.value },
          x: x(point),
          otherX: x(other),
        },
      };
    }
    case 'missing-pants':
    case 'duplo-arrival': {
      const keys = new Set(survey.points.map(({ key }) => key));
      const changed = comparison.filter(({ key }) =>
        kind === 'missing-pants' ? !keys.has(key) : keys.has(key),
      );
      return {
        values:
          kind === 'missing-pants'
            ? { count: formatNumber(count(changed)) }
            : { count: formatNumber(count(comparison)), value: metric.format(point.value) },
        operands: {
          ...pinnedPoint(),
          comparedKeys: comparison.map(({ key }) => key),
          changedKeys: changed.map(({ key }) => key),
        },
      };
    }
    case 'awesome-leader': {
      const values = survey.points.map(({ value }) => value).filter(Number.isFinite);
      const best =
        METRIC_REGISTRY[selectedMetricKey()].polarity === 'lower'
          ? Math.min(...values)
          : Math.max(...values);
      return { values: { value: metric.format(best) }, operands: { ...pinnedPoint(), best } };
    }
    case 'barefoot-brick': {
      return { values: { value: metric.format(point.value) }, operands: pinnedPoint() };
    }
    case 'taco-countdown': {
      const date = point.actualDate.slice(0, 10);
      const weekday = new Date(`${date}T00:00:00Z`).getUTCDay();
      const days = weekday <= 2 ? 2 - weekday : 9 - weekday;
      return {
        values: { date, days: formatNumber(days) },
        operands: { point: point.key, date, weekday },
      };
    }
    case 'head-swap': {
      const previous = ranks[0];
      if (!previous) return;
      const delta = point.value - previous.value;
      return {
        values: {
          change: `${delta > 0 ? '+' : ''}${metric.format(delta)}`,
          endpoints: `${previous.label}→${point.label}`,
        },
        operands: { from: previous.key, to: point.key, before: previous.value, after: point.value },
      };
    }
    case 'sorting-tray': {
      const inputs = survey.points.filter(({ value }) => Number.isFinite(value));
      const minimum = inputs.reduce((min, { value }) => Math.min(min, value), Infinity);
      return {
        values: { value: metric.format(minimum), count: formatNumber(inputs.length) },
        operands: {
          ...pinnedPoint(),
          minimum,
          count: inputs.length,
          plotted: inputs.map(({ key, value }) => [key, value]),
        },
      };
    }
    case 'stud-stack': {
      const chips = point.chips;
      const groups = 8 * Math.max(1, Math.ceil(chips / 96));
      const height = chips / groups;
      return {
        values: {
          chips: formatNumber(chips),
          unit: formatNumber(groups),
          height: Number.isInteger(height) ? formatNumber(height) : formatHoverValue(height),
        },
        operands: { point: point.key, chips, chipsPerStud: groups },
      };
    }
    case 'spaceship-slope':
    case 'trench-run': {
      const [from, to] = comparison;
      if (!from || !to) return;
      const dy = to.value - from.value;
      const dx = Number(to.label) - Number(from.label);
      return {
        values: {
          slope: metric.axisFormat(kind === 'trench-run' ? Math.abs(dy / dx) : dy / dx),
          from: from.label,
          to: to.label,
        },
        operands: { from: from.key, to: to.key, dy, dx, unit: metric.unit, per: 'concurrency' },
      };
    }
  }
}
const PIN_READINGS = [
  'stud-price-tag',
  'technic-ratio',
  'awesome-leader',
  'taco-countdown',
  'head-swap',
  'barefoot-brick',
  'stud-stack',
  'six-bricks',
  'the-special',
  'ideas-supporters',
  'lloyd-spinjitzu',
] as const;
const precisionLabel = () =>
  [
    ...document.querySelectorAll(
      '[data-testid="precision-multiselect"] [data-slot="select-chip"] [title]',
    ),
  ]
    .map((chip) => chip.getAttribute('title'))
    .join(' / ');

/** The y of a line at x, or null where the line does not reach. */
function lineAt(line: Line, x: number): number | null {
  const { path } = line;
  for (let index = 1; index < path.length; index++) {
    const a = path[index - 1];
    const b = path[index];
    if (x >= a.x && x <= b.x) {
      const t = b.x === a.x ? 0 : (x - a.x) / (b.x - a.x);
      return a.y + (b.y - a.y) * t;
    }
  }
  return null;
}

function place(element: HTMLElement, box: Box): void {
  element.style.width = `${box.width}px`;
  element.style.height = `${box.height}px`;
  element.style.transform = `translate3d(${Math.round(box.left)}px, ${Math.round(box.top)}px, 0)`;
}

function movieFigure(name: Name): HTMLImageElement {
  const image = new Image();
  image.src = `${IMG}${ART[name].file}`;
  image.alt = '';
  return image;
}

/** The steepest stretch between two neighbouring bricks of one series. */
function steepest(survey: Survey): { series: string; a: Pt; b: Pt } | null {
  let best: ReturnType<typeof steepest> = null;
  let bestScore = 0;
  for (const line of survey.lines) {
    const own = survey.points
      .filter((point) => point.series === line.series)
      .toSorted((a, b) => a.x - b.x);
    for (let index = 1; index < own.length; index++) {
      const a = own[index - 1];
      const b = own[index];
      const dx = b.x - a.x;
      const dy = Math.abs(b.y - a.y);
      if (dx < 8 || dy < 40) continue;
      const score = (dy / dx) * Math.min(1, dy / 120);
      if (score > bestScore) {
        bestScore = score;
        best = { series: line.series, a, b };
      }
    }
  }
  return best;
}

function buildStuds(line: Line, survey: Survey) {
  return line.path.flatMap((at, index) => {
    const { plot } = survey;
    return at.x >= plot.left &&
      at.x <= plot.right &&
      at.y >= plot.top &&
      at.y <= plot.bottom &&
      !survey.points.some((point) => Math.hypot(point.x - at.x, point.y - at.y) < 11)
      ? [{ at, index }]
      : [];
  });
}

function touchSpan(touches: TouchList): number {
  return Math.hypot(
    touches[0].clientX - touches[1].clientX,
    touches[0].clientY - touches[1].clientY,
  );
}

export function mountLegoCast(callbacks: LegoCastCallbacks): LegoCast {
  const stages = new Map<SVGSVGElement, Stage>();
  const timers = new Set<number>();
  const glued = new Set<Animation>();
  let disposed = false;
  let frozen = false;
  let pointer: { x: number; y: number } | null = null;
  let lastFoot = 0;
  let lastZoom = -Infinity;
  let exportStage: Stage | null = null;
  let exportControl: HTMLButtonElement | null = null;
  let exportRequest = 0;
  let exportMenuVisit = 0;
  let readingControlRequest = 0;
  const seenRulers = new WeakMap<SVGSVGElement, Set<number>>();
  let couchAfterResetUntil = 0;
  let featured: { stage: Stage; prop: HTMLElement } | null = null;
  let lastMove = 0;
  let pinch: { stage: Stage; span: number; moved: boolean } | null = null;
  let previousModel = '';
  let previousModelLabel = '';
  let previousHeading = '';

  const later = (fn: () => void, ms: number) => {
    const id = window.setTimeout(() => {
      timers.delete(id);
      if (!disposed) fn();
    }, ms);
    timers.add(id);
    return id;
  };

  const clearPlate = (stage: Stage, kind: PlateKind, owner?: HTMLElement, expired = false) => {
    const plate = stage.plates.get(kind);
    if (!plate || (owner && owner !== plate.prop)) return;
    plate.label.remove();
    plate.leader.remove();
    if (PARALLEL_NARRATION.has(kind)) callbacks.dockPlate(`cast-${kind}`, null);
    if (plate.docked) {
      const datumTopic = dockedDatumTopic(kind);
      if (datumTopic) callbacks.dockPlate(datumTopic, null);
      else if (!NARRATED_PLATES.has(kind) && !(expired && RAIL_ON_DISPLACEMENT.has(kind)))
        callbacks.dockPlate(`cast-${kind}`, null);
    }
    if (featured?.stage === stage && featured.prop === plate.prop) {
      featured = null;
      callbacks.onEvent({ type: 'moment-front', topic: null });
    }
    stage.plates.delete(kind);
  };

  const setPlate = (
    stage: Stage,
    kind: PlateKind,
    anchor: Anchor,
    prop: HTMLElement,
    caption: string,
    rail = caption,
    pointKey?: string,
  ) => {
    const previous = stage.plates.get(kind);
    if (
      previous?.rail === rail &&
      (previous.prop === prop || (kind === 'newest' && previous.pointKey === pointKey))
    ) {
      previous.prop = prop;
      previous.anchor = anchor;
      previous.pointKey = pointKey;
      if (pointKey) previous.label.dataset.legoAnchor = pointKey;
      else delete previous.label.dataset.legoAnchor;
      return;
    }
    clearPlate(stage, kind);
    const label = document.createElement('span');
    label.className =
      kind === 'newest'
        ? 'lego-cast-booklet lego-plot-plate'
        : 'lego-movie-caption lego-plot-plate';
    label.dataset.legoMoment = kind;
    if (pointKey) label.dataset.legoAnchor = pointKey;
    if (kind === 'newest' && /\d{4}-\d{2}-\d{2}$/u.test(caption)) {
      const date = document.createElement('span');
      date.className = 'lego-booklet-date';
      date.textContent = caption.slice(-10);
      label.append(caption.slice(0, -10), date);
    } else {
      label.textContent = caption;
    }
    const leader = document.createElement('i');
    leader.className = 'lego-plate-leader';
    leader.dataset.legoLeader = kind;
    stage.plates.set(kind, {
      label,
      leader,
      anchor,
      prop,
      rail,
      pointKey,
      docked: false,
    });
  };

  const rulerControls = (stage: Stage, frame = stage.layer.getBoundingClientRect()): Box[] =>
    [...stage.svg.querySelectorAll('g.perf-ruler :is(.pr-delete, .pr-drag)')].flatMap((control) => {
      const box = control.getBoundingClientRect();
      if (!box.width && !box.height) return [];
      return [
        {
          left: box.left - frame.left - 4,
          top: box.top - frame.top - 4,
          width: box.width + 8,
          height: box.height + 8,
        },
      ];
    });

  const tilePlates = (stage: Stage, survey: Survey) => {
    if (stage.plates.size === 0) return;
    const { plot } = survey;
    const frame = stage.layer.getBoundingClientRect();
    const boxOf = (element: Element): Box => {
      const box = element.getBoundingClientRect();
      return {
        left: box.left - frame.left,
        top: box.top - frame.top,
        width: box.width,
        height: box.height,
      };
    };
    // Reserve the stock notices, floating tooltip and stock Export menu. The
    // last can cross the plot on phones while the user confirms a download.
    const exportMenu = stockExportMenu();
    const stockText = [
      ...stage.svg.querySelectorAll('.known-issue-annotation, .known-issue-dismiss'),
      ...document.querySelectorAll('[data-chart-tooltip]:not([data-sheet])'),
      ...(exportMenu ? [exportMenu] : []),
    ]
      .filter(live)
      .map(boxOf)
      .filter(({ width, height }) => width > 0 && height > 0)
      .map(({ left, top, width, height }) => ({
        left: left - 3,
        top: top - 3,
        width: width + 6,
        height: height + 6,
      }));
    const helmet = stage.plates.get('helmet');
    const landing = helmet && survey.points.find(({ key }) => key === helmet.pointKey);
    if (helmet && landing) {
      const dimensions = sizeOf(stage, 'benny');
      place(helmet.prop, {
        left: landing.x - dimensions.width / 2,
        top: landing.y - dimensions.height,
        ...dimensions,
      });
      helmet.prop.dataset.anchorX = String(landing.x);
      helmet.prop.dataset.anchorY = String(landing.y);
    }
    const art = [
      ...stage.figures.values(),
      ...stage.layer.querySelectorAll(
        '.lego-cast-figure img, .lego-chart-guest img, .lego-movie-prop, .lego-movie-prop img, .lego-chart-oracle, .lego-cast-glue b',
      ),
      ...stage.captionLayer.querySelectorAll('.lego-chart-reading-prop, .lego-podium-medal'),
    ];
    const liveArt = art.filter(live).map(boxOf);
    const hanger = stage.svg
      .closest('[data-slot="card"]')
      ?.querySelector<HTMLElement>('.lego-hanger[data-edge="inside"]');
    // Reserve the whole resting arc from the fixed grip box, not from a moving image.
    const grip = hanger && boxOf(hanger);
    const edge = grip
      ? [
          {
            left: grip.left - 28,
            top: grip.top - 36,
            width: grip.width + 39,
            height: grip.height + 47,
          },
        ]
      : [];
    const sliding = [...stage.figures.values()].filter(live).flatMap((element) => {
      const seat = boxOf(element);
      return element.getAnimations().flatMap((animation) => {
        if (!('transitionProperty' in animation) || animation.transitionProperty !== 'transform')
          return [];
        const frames = (animation.effect as KeyframeEffect | null)?.getKeyframes() ?? [];
        const motion = frames.flatMap(({ transform }) => {
          if (typeof transform !== 'string') return [];
          const matrix = transform === 'none' ? new DOMMatrix() : new DOMMatrix(transform);
          return [
            {
              ...seat,
              left: element.offsetLeft + matrix.e,
              top: element.offsetTop + matrix.f,
            },
          ];
        });
        const [first] = motion;
        const last = motion.at(-1);
        if (!first || !last || motion.length < 2) return [];
        // The seat's cubic easing briefly passes its destination, by under 4%.
        return sweptBoxes([
          first,
          {
            ...last,
            left: last.left + (last.left - first.left) * 0.04,
            top: last.top + (last.top - first.top) * 0.04,
          },
        ]);
      });
    });
    const artSpace = [
      ...liveArt,
      ...sliding,
      ...stage.seats.values(),
      ...[...stage.loops.values()].flatMap(({ corridor }) => corridor),
      ...stage.walkingCorridor,
      ...edge,
    ];
    const hand = stage.figures.get('hand');
    if (hand && !prefersReducedMotion()) {
      // The hand's illustration reaches down from 46px right and 70px above the
      // brick. Reserve the rotated image's full reach and withdrawal.
      const box = boxOf(hand);
      const leaving = hand.classList.contains('lego-cast-leaving');
      const reaching = hand
        .querySelector('img')
        ?.getAnimations()
        .some(
          (anim) =>
            anim.playState === 'running' &&
            'animationName' in anim &&
            anim.animationName === 'lego-cast-reach',
        );
      if (reaching || leaving) {
        artSpace.push({
          left: box.left - 15,
          top: box.top - 91,
          width: box.width + 76,
          height: box.height + 110,
        });
      } else {
        artSpace.push({
          left: box.left - 12,
          top: box.top - 16,
          width: box.width + 28,
          height: box.height + 30,
        });
      }
    }
    const stageArt = [...artSpace];
    // The page crew is animated outside the plot layer. Keep its entire floor lane clear,
    // including Benny's floating arc, so a plate never needs to chase a walker.
    if (!prefersReducedMotion()) {
      const height = (window.innerWidth < 640 ? 34 : 46) * 1.45 + 10;
      artSpace.push({
        left: plot.left,
        top: plot.bottom - height,
        width: plot.right - plot.left,
        height,
      });
    }
    const rulerButtons = rulerControls(stage, frame);
    const taken = [
      ...artSpace,
      ...survey.labels,
      ...stage.visionBoxes,
      ...rulerButtons,
      ...stockText,
      ...survey.points.map(({ x, y }) => ({
        left: x - 1,
        top: y - 1,
        width: 2,
        height: 2,
      })),
    ];
    const platesTaken: Box[] = [];
    let pinPlatePlaced = false;
    const toRail: [PlateKind, Plate, boolean][] = [];
    const plotWidth = plot.right - plot.left;
    const narrow = plotWidth < 400;
    const pin = survey.points.find(({ key }) => key === stage.pinKey);
    const protectedPin = pin ? [{ left: pin.x - 9, top: pin.y - 9, width: 18, height: 18 }] : [];
    const front = stage.captionLayer.querySelector('.lego-reading-front');
    const pairedFront = (kind: PlateKind, plate: Plate) =>
      plate.prop === front && PAIRED_FRONT_PLATES.has(kind);
    const visible = visibleSurvey(stage, survey).plot;
    const activeArt = front
      ? [
          front,
          ...front.querySelectorAll(
            '.lego-podium-medal, .lego-swap-figure, .lego-instruction-step',
          ),
        ].map(boxOf)
      : [];
    const dock = (kind: PlateKind, plate: Plate, queued = false) => {
      plate.label.remove();
      plate.leader.remove();
      if (kind === 'duplo-arrival') {
        if (plate.shownAt === undefined) {
          // Let the preceding reading open the chart seat before showing
          // a rail fallback that otherwise flashes on its way to the plot.
          if (plate.railReadyAt === undefined) {
            plate.railReadyAt = performance.now() + 1800;
            later(() => {
              if (stage.svg.isConnected && stage.plates.get(kind) === plate) schedule(stage);
            }, 1800);
          }
          if (performance.now() < plate.railReadyAt) return;
        } else {
          // After its plot turn, the same caption may finish in the rail, but
          // it must not flash back through a newly vacated seat.
          plate.settled = undefined;
        }
      }
      toRail.push([kind, plate, queued && !RAIL_ON_DISPLACEMENT.has(kind)]);
    };
    const exportDate = (kind: PlateKind) =>
      narrow &&
      ((kind === 'classic-space' && Boolean(exportMenu)) ||
        (kind === 'newest' &&
          (Boolean(exportMenu) || performance.now() < (stage.newestExportUntil ?? 0))));
    // Give restored plot plates their reading turn before fitting the next
    // featured plate. Captions that no longer fit safely use the rail.
    const layoutTime = performance.now();
    const solo = h100Solo(survey);
    const dateHasTurn = (kind: PlateKind) => kind === 'newest' && !solo;
    const order = ([kind, plate]: [PlateKind, Plate]) => {
      if (kind === 'newest' && exportDate(kind)) return 8;
      const restored = RESTORED_PLOT_PLATES.has(kind);
      const duration =
        narrow && kind === 'trophy-podium' && solo
          ? SOLO_PODIUM_READING_MS
          : kind === 'newest'
            ? 1500
            : PLOT_READING_MS;
      if (
        (restored || dateHasTurn(kind)) &&
        plate.settled &&
        plate.shownAt !== undefined &&
        layoutTime - plate.shownAt < duration
      )
        return 7;
      if (exportDate(kind)) return 6.75;
      if (pairedFront(kind, plate)) return 6.5;
      if (
        plate.priority ||
        (narrow && plate.shownAt === undefined && QUEUED_PHONE_PLOT_PLATES.has(kind))
      )
        return 6;
      if (restored && plate.settled) return 5;
      if (narrow && dateHasTurn(kind) && plate.shownAt === undefined) return 4;
      if (plate.prop === front && featured?.prop === front) return 3;
      if (
        (narrow && kind === 'helmet') ||
        (kind === 'newest' && !front && pin && plate.pointKey === pin.key)
      )
        return 2;
      return plate.prop === front ? 1 : 0;
    };
    for (const [kind, plate] of [...stage.plates]
      .toReversed()
      .sort((a, b) => order(b) - order(a))) {
      if (!plate.prop.isConnected) {
        clearPlate(stage, kind);
        continue;
      }
      const point = plate.pointKey ? survey.points.find(({ key }) => key === plate.pointKey) : null;
      const dimmedPoint =
        !point &&
        plate.pointKey &&
        survey.plottedValues.some((value) => value.startsWith(`${plate.pointKey}:`));
      if (plate.pointKey && !point && !dimmedPoint) {
        clearPlate(stage, kind);
        if (kind !== 'newest' && kind !== 'kragle') plate.prop.remove();
        continue;
      }
      const { label, leader } = plate;
      const pinPlate = Boolean(pin && plate.pointKey === pin.key);
      const reserveSeriesLabels = exportDate(kind);
      const priority = plate.priority || reserveSeriesLabels;
      const paired = pairedFront(kind, plate);
      const wrapBooklet =
        narrow &&
        kind === 'newest' &&
        (Boolean(exportMenu) ||
          (plate.settled !== undefined && Object.hasOwn(label.dataset, 'legoBookletWrap')));
      if (kind === 'newest' && Object.hasOwn(label.dataset, 'legoBookletWrap') !== wrapBooklet) {
        if (wrapBooklet) label.dataset.legoBookletWrap = '';
        else delete label.dataset.legoBookletWrap;
        plate.settled = undefined;
      }
      // The full trench reading includes both concurrency endpoints and the stock metric
      // with its units. On narrow plots give it a stable rail slot while the ship stays
      // anchored to the actual run, rather than repeatedly trying to fit between the cast.
      const restoreInPlot = RESTORED_PLOT_PLATES.has(kind) || (narrow && dateHasTurn(kind));
      if (kind === 'duplo-arrival' && plate.docked && plate.shownAt !== undefined) {
        dock(kind, plate, true);
        continue;
      }
      if (narrow && kind === 'trench-run') {
        dock(kind, plate, platesTaken.length >= 2);
        continue;
      }
      if (
        (!restoreInPlot && plate.prop.classList.contains('lego-reading-retired')) ||
        (!paired &&
          !restoreInPlot &&
          !priority &&
          narrow &&
          platesTaken.length >= 2 &&
          !plate.settled) ||
        (!restoreInPlot &&
          !paired &&
          pinPlate &&
          (pinPlatePlaced || (!priority && front !== null && plate.prop !== front)))
      ) {
        dock(kind, plate, true);
        continue;
      }
      const { x, y } = point ?? plate.anchor;
      const source = boxOf(plate.prop);
      const blocked = [...taken, source, ...protectedPin, ...activeArt];
      const upcomingTip: Box[] = [];
      // Touch opens the stock details sheet rather than a floating hover card. Do not
      // reserve an imaginary card on that plot; a mouse at the same width still needs it.
      if (
        (kind === 'helmet' || kind === 'barefoot-brick') &&
        point &&
        window.matchMedia('(any-hover: hover)').matches
      ) {
        const tooltip = document.querySelector<HTMLElement>(
          '[data-chart-tooltip]:not([data-sheet])',
        );
        const bounds = plotBounds(stage.svg) ?? stage.svg.getBoundingClientRect();
        const root = document.documentElement;
        const width = Math.min(root.clientWidth - 16, tooltip?.offsetWidth || 310);
        const height = tooltip?.offsetHeight || 240;
        const stock = placeFloatingTooltip({
          x: x + frame.left,
          y: y + frame.top,
          width,
          height,
          offset: 12,
          placement: 'below',
          bounds,
          viewportWidth: root.clientWidth,
          viewportHeight: root.clientHeight,
          headerBottom: stickyHeaderBottom(),
        });
        // The hover card can flip at the viewport edge. Reserve its actual box too.
        upcomingTip.push({
          left: stock.left - frame.left,
          top: stock.top - frame.top,
          width,
          height,
        });
        blocked.push(...upcomingTip);
      }
      if (!label.isConnected) stage.captionLayer.append(label);
      const stepX = narrow ? 12 : 20;
      const stepY = narrow ? 12 : 16;
      // A narrow gap may fit a taller, wrapped plate even when the usual width fails.
      // Keep the exact text, font size and margin; try those shapes before using the rail.
      let fit: Box | undefined;
      const widths = narrow
        ? kind === 'newest'
          ? [142]
          : [142, 116, 98, 78]
        : [kind === 'trophy-podium' ? 242 : 198];
      const settled = plate.settled;
      if (settled) {
        const collision = [
          ...liveArt,
          ...activeArt,
          ...platesTaken,
          ...protectedPin,
          ...rulerButtons,
          ...stockText,
          ...upcomingTip,
        ];
        if (
          reserveSeriesLabels ||
          settled.left < plot.left ||
          settled.top < plot.top ||
          settled.left + settled.width > plot.right ||
          settled.top + settled.height > plot.bottom ||
          (paired &&
            (settled.top < visible.top || settled.top + settled.height > visible.bottom)) ||
          collision.some((box) => overlaps(box, settled))
        ) {
          plate.settled = undefined;
        } else {
          fit = settled;
        }
      }
      for (const maxWidth of fit ? [] : widths) {
        label.style.maxInlineSize = `${Math.min(plotWidth - 8, maxWidth)}px`;
        const width = label.offsetWidth;
        const height = label.offsetHeight;
        if (label.scrollWidth > width) continue;
        const candidate = (left: number, top: number): Box => ({
          left: Math.max(
            Math.ceil(plot.left) + 3,
            Math.min(Math.round(left), Math.floor(plot.right) - width - 3),
          ),
          top: Math.max(
            Math.ceil(plot.top) + 3,
            Math.min(Math.round(top), Math.floor(plot.bottom) - height - 3),
          ),
          width,
          height,
        });
        const clear = (box: Box) =>
          box.left + width + 3 <= plot.right &&
          box.top + height + 3 <= plot.bottom &&
          (!paired || (box.top >= visible.top && box.top + height <= visible.bottom)) &&
          !blocked.some((area) =>
            overlaps(area, {
              left: box.left - 2,
              top: box.top - 2,
              width: width + 4,
              height: height + 4,
            }),
          );
        fit = [
          candidate(source.left + source.width + 7, source.top),
          candidate(source.left - width - 7, source.top),
          candidate(x - width / 2, source.top - height - 7),
          candidate(x - width / 2, source.top + source.height + 7),
        ].find(clear);
        if (!fit) {
          // Check a regular grid nearest the data first, including the far plot edges.
          const columns = Math.ceil(plotWidth / stepX);
          const rows = Math.ceil((plot.bottom - plot.top) / stepY);
          const grid: { left: number; top: number; distance: number }[] = [];
          for (let row = 0; row <= rows; row++) {
            for (let col = 0; col <= columns; col++) {
              const left = plot.left + col * stepX - width / 2;
              const top = plot.top + row * stepY - height / 2;
              grid.push({
                left,
                top,
                distance: Math.hypot(left + width / 2 - x, top + height / 2 - y),
              });
            }
          }
          fit = grid
            .sort((a, b) => a.distance - b.distance)
            .map(({ left, top }) => candidate(left, top))
            .find(clear);
        }
        if (fit) break;
      }
      const compactReading = narrow && (kind === 'helmet' || kind === 'separator-run');
      if (!fit && (kind in READING_ART || compactReading || priority || restoreInPlot)) {
        // Dense phone plots can have stock labels in every quiet slot. Preserve the reading
        // beside its prop rather than waiting behind unrelated rail narration.
        const physical = [
          // On a busy phone allow the landing to use space outside the crew's reserved
          // page-wide floor band, but not a seat, walking path or loop they travel through.
          ...(priority
            ? [...liveArt, ...sliding, ...edge]
            : kind === 'helmet' || restoreInPlot
              ? stageArt
              : artSpace),
          source,
          ...platesTaken,
          ...protectedPin,
          ...activeArt,
          ...rulerButtons,
          ...stockText,
          ...(reserveSeriesLabels ? survey.labels : []),
          // Also include the predicted floating tip added above for the cases
          // that can reveal one as part of the same input.
          ...upcomingTip,
        ];
        const fallbackWidths =
          kind === 'newest'
            ? narrow
              ? [142, 128, 116, 104, 100, 92, 86, 78]
              : [142, 128, 116, 104]
            : priority && narrow
              ? [204, 180, 152, 130, 102, 86]
              : compactReading
                ? [142, 128, 116, 98, 86]
                : narrow
                  ? restoreInPlot || paired
                    ? [180, 152, 130, 102, 88, 78, 70]
                    : [152, 130, 102]
                  : [198];
        for (const maxWidth of fallbackWidths) {
          if (kind === 'newest' && narrow && maxWidth === 100) label.dataset.legoBookletWrap = '';
          label.style.maxInlineSize = `${Math.min(plotWidth - 8, maxWidth)}px`;
          const width = label.offsetWidth;
          const height = label.offsetHeight;
          const options: Box[] = [];
          const stride = reserveSeriesLabels ? 4 : 8;
          if (label.scrollWidth > width) continue;
          for (let top = visible.top + 4; top + height <= visible.bottom - 3; top += stride) {
            for (let left = visible.left + 4; left + width <= visible.right - 3; left += stride) {
              const box = { left, top, width, height };
              if (!physical.some((other) => overlaps(box, other))) options.push(box);
            }
          }
          if (options.length === 0 && narrow && (restoreInPlot || reserveSeriesLabels || paired)) {
            // A free slot can be narrower than the sampling stride. A gap bounded
            // by obstacles has a corner at one of these exact row and column edges.
            const lefts = new Set([Math.ceil(visible.left + 3)]);
            const tops = new Set([Math.ceil(visible.top + 3)]);
            for (const box of physical) {
              lefts.add(Math.ceil(box.left + box.width + 1));
              tops.add(Math.ceil(box.top + box.height + 1));
            }
            for (const top of tops) {
              if (top < visible.top + 3 || top + height > visible.bottom - 3) continue;
              for (const left of lefts) {
                if (left < visible.left + 3 || left + width > visible.right - 3) continue;
                const box = { left, top, width, height };
                if (!physical.some((other) => overlaps(box, other))) options.push(box);
              }
            }
          }
          fit = options.sort(
            (a, b) =>
              Math.hypot(a.left + width / 2 - x, a.top + height / 2 - y) -
              Math.hypot(b.left + width / 2 - x, b.top + height / 2 - y),
          )[0];
          if (fit) break;
        }
      }
      let inDeck = false;
      const dateInDeck = reserveSeriesLabels && (kind === 'classic-space' || kind === 'newest');
      if (!fit && (dateInDeck || (paired && narrow))) {
        // Use the existing phone deck before deferring the foreground reading
        // to the rail. It doesn't move the plot, stock controls or the art.
        const deck = stage.host.closest('figure')?.querySelector('.lego-chart-deck');
        if (deck) {
          const bounds = boxOf(deck);
          const physical = [
            ...stockText,
            ...(paired ? artSpace : liveArt),
            ...platesTaken,
            ...[...deck.children].map(boxOf),
          ];
          const maxWidth = Math.min(bounds.width - 12, 226);
          const minTop = Math.max(bounds.top + 4, stickyHeaderBottom() - frame.top + 4);
          const maxBottom = Math.min(
            bounds.top + bounds.height - 4,
            window.innerHeight - frame.top - 4,
          );
          if (maxWidth >= 100) {
            label.style.maxInlineSize = `${maxWidth}px`;
            const width = label.offsetWidth;
            const height = label.offsetHeight;
            for (let top = minTop; !fit && top + height <= maxBottom; top += 4) {
              for (
                let left = bounds.left + 6;
                left + width <= bounds.left + bounds.width - 6;
                left += 4
              ) {
                const box = { left, top, width, height };
                if (physical.every((other) => !overlaps(box, other))) {
                  fit = box;
                  inDeck = true;
                  break;
                }
              }
            }
          }
        }
      }
      if (!fit) {
        dock(kind, plate, narrow && Boolean(front) && plate.prop !== front);
        continue;
      }
      if (plate.docked) {
        const datum = dockedDatumTopic(kind);
        if (datum) callbacks.dockPlate(datum, null);
        else if (!NARRATED_PLATES.has(kind)) callbacks.dockPlate(`cast-${kind}`, null);
      }
      plate.docked = false;
      plate.settled = fit;
      plate.shownAt ??= layoutTime;
      taken.push(fit);
      platesTaken.push(fit);
      if (pinPlate) pinPlatePlaced = true;
      label.style.left = `${fit.left}px`;
      label.style.top = `${fit.top}px`;
      const dx = Math.max(fit.left, Math.min(x, fit.left + fit.width)) - x;
      const dy = Math.max(fit.top, Math.min(y, fit.top + fit.height)) - y;
      leader.style.width = `${Math.hypot(dx, dy)}px`;
      leader.style.transform = `translate(${x}px, ${y}px) rotate(${Math.atan2(dy, dx)}rad)`;
      if (inDeck) leader.remove();
      else if (!leader.isConnected) stage.captionLayer.append(leader);
    }
    for (const [kind, plate, queued] of toRail.toReversed()) {
      if (!plate.docked) {
        const datumTopic = narrow ? dockedDatumTopic(kind) : undefined;
        if (datumTopic) {
          // Keep the datum caption separate from its film line. Once it moves to the
          // rail it stays there for the rest of this moment, rather than chasing gaps.
          callbacks.dockPlate(datumTopic, plate.label.textContent, false);
        } else if (!NARRATED_PLATES.has(kind) || (kind === 'couch' && queued)) {
          callbacks.dockPlate(`cast-${kind}`, plate.rail, queued || undefined);
        }
      }
      plate.docked = true;
    }
  };

  // The stock popover can move independently of the canvas when the page
  // scrolls or a touch gives its controls focus. Refit only when it moves;
  // this short-lived frame check has no cost on a cold chart or an ordinary pin.
  const followExportMenu = (stage: Stage) => {
    const visit = ++exportMenuVisit;
    const opener = exportControl;
    const until = performance.now() + 1500;
    let last = '';
    const update = () => {
      if (
        visit !== exportMenuVisit ||
        stage !== exportStage ||
        !stage.svg.isConnected ||
        !opener?.isConnected
      ) {
        return;
      }
      const menu = stockExportMenu();
      if (!menu && (last || performance.now() >= until)) {
        if (last && stage.survey) tilePlates(stage, stage.survey);
        return;
      }
      if (menu && stage.survey) {
        const tray = menu.getBoundingClientRect();
        const plot = stage.layer.getBoundingClientRect();
        const geometry = `${tray.left}/${tray.top}/${tray.width}/${tray.height}/${plot.left}/${plot.top}/${plot.width}/${plot.height}`;
        if (last !== geometry) {
          last = geometry;
          tilePlates(stage, stage.survey);
        }
      }
      requestAnimationFrame(update);
    };
    requestAnimationFrame(update);
  };

  const moviePlate = (
    stage: Stage,
    survey: Survey,
    prop: HTMLElement,
    anchor: Anchor,
    event: MovieEvent,
    pointKey?: string,
    priority = false,
  ) => {
    setPlate(
      stage,
      event.type,
      anchor,
      prop,
      callbacks.movieLabel(event),
      callbacks.movieRail(event),
      pointKey,
    );
    const plate = stage.plates.get(event.type);
    if (plate) plate.priority = priority;
    if (PARALLEL_NARRATION.has(event.type)) {
      callbacks.dockPlate(`cast-${event.type}`, callbacks.movieRail(event), false);
    }
    if (featuresReading(event.type, survey.plot)) {
      featured = { stage, prop };
      callbacks.onEvent({ type: 'moment-front', topic: `cast-${event.type}` });
    }
    tilePlates(stage, survey);
  };

  const expireMovie = (
    stage: Stage,
    event: MovieEvent,
    prop: HTMLElement,
    ms: number,
    fitGrace = 0,
  ) => {
    const hardStop = performance.now() + ms + fitGrace;
    const expire = () => {
      const current = stage.plates.get(event.type);
      // A small plot can seat this plate after another reading's turn. Start
      // its dwell at the first fit, but never extend a displaced/stale datum.
      if (fitGrace > 0 && current?.prop === prop && prop.isConnected && current.shownAt) {
        const remaining = Math.min(hardStop, current.shownAt + ms) - performance.now();
        if (remaining > 0) {
          later(expire, Math.ceil(remaining));
          return;
        }
      }
      prop.remove();
      clearPlate(stage, event.type, prop, true);
      if (stage.survey) tilePlates(stage, stage.survey);
    };
    later(expire, ms);
  };

  const sizeOf = (stage: Stage, name: Name): { width: number; height: number } => {
    const plot = stage.survey?.plot;
    const wide = plot ? plot.right - plot.left >= 560 : true;
    const height = Math.round((wide ? 58 : 40) * ART[name].scale);
    return { width: Math.round(height * ART[name].ratio), height };
  };

  const figure = (stage: Stage, name: Name): HTMLElement => {
    let element = stage.figures.get(name);
    if (element) return element;
    element = document.createElement('span');
    element.className = `lego-cast-figure lego-cast-${name}`;
    element.dataset.chartCast = name;
    element.setAttribute('aria-hidden', 'true');
    const image = document.createElement('img');
    image.src = `${IMG}${ART[name].file}`;
    image.alt = '';
    image.decoding = 'async';
    image.draggable = false;
    element.append(image);
    stage.layer.append(element);
    stage.figures.set(name, element);
    return element;
  };

  const dismiss = (stage: Stage, name: Name) => {
    stage.loops.get(name)?.animation.cancel();
    stage.loops.delete(name);
    stage.figures.get(name)?.remove();
    stage.figures.delete(name);
    stage.seats.delete(name);
  };

  // ------------------------------------------------------------ reading the chart
  const read = (stage: Stage, includeFaded = false): Survey | null => {
    const { svg, layer } = stage;
    const frame = layer.getBoundingClientRect();
    const bounds = plotBounds(svg);
    const svgBox = svg.getBoundingClientRect();
    if (svgBox.width < 120 || svgBox.height < 80) return null;
    const plot = bounds
      ? {
          left: bounds.left - frame.left,
          top: bounds.top - frame.top,
          right: bounds.right - frame.left,
          bottom: bounds.bottom - frame.top,
        }
      : {
          left: svgBox.left - frame.left + 48,
          top: svgBox.top - frame.top + 12,
          right: svgBox.right - frame.left - 12,
          bottom: svgBox.bottom - frame.top - 44,
        };
    const points: Pt[] = [];
    const pointsIncludingFaded: Pt[] = [];
    const plottedValues: string[] = [];
    let hasVisibleMarker = false;
    for (const group of svg.querySelectorAll<CanvasPointLayerElement>(
      CANVAS_POINT_LAYER_SELECTOR,
    )) {
      for (const point of group.scatterPoints?.() ?? []) {
        const x = point.clientX - frame.left;
        const y = point.clientY - frame.top;
        if (
          point.opacity > 0 &&
          x >= plot.left - 6 &&
          x <= plot.right + 6 &&
          y >= plot.top - 6 &&
          y <= plot.bottom + 6
        )
          hasVisibleMarker = true;
        if (point.opacity <= 0) continue;
        if (x < plot.left - 2 || x > plot.right + 2 || y < plot.top - 2 || y > plot.bottom + 2) {
          continue;
        }
        const value = Number(field(point.datum, 'y'));
        plottedValues.push(`${point.key}:${value}`);
        const precision = point.attrs?.precision ?? '';
        const datum: Pt = {
          datum: point.datum,
          key: point.key,
          x,
          y,
          series: `${point.attrs?.['hw-key'] ?? ''}_${precision}`,
          color: point.color,
          actualDate: text(field(point.datum, 'actualDate') ?? field(point.datum, 'date')),
          id: text(field(point.datum, 'id')),
          hovered: point.hovered,
          interactive: point.interactive,
          label: text(field(point.datum, 'conc')),
          value,
          hardware: point.attrs?.['hw-key'] ?? '',
          precision,
          chips: Number(field(point.datum, 'physicalChips') ?? field(point.datum, 'tp') ?? 0),
          runUrl: text(field(point.datum, 'run_url')),
          routerName: text(field(point.datum, 'router_name')),
          model: text(field(point.datum, 'model')),
          prefill: Number(field(point.datum, 'num_prefill_gpu') ?? 0),
          decode: Number(field(point.datum, 'num_decode_gpu') ?? 0),
          disagg: field(point.datum, 'disagg') === true,
        };
        pointsIncludingFaded.push(datum);
        if (includeFaded || point.opacity > 0.5) points.push(datum);
      }
    }
    const shown = new Map<string, string>();
    for (const point of points) shown.set(point.series, point.color);
    const lines: Line[] = [];
    for (const path of points.length > 0
      ? svg.querySelectorAll<SVGPathElement>('.roofline-path')
      : []) {
      const series = [...path.classList]
        .find((name) => name.startsWith('roofline-') && name !== 'roofline-path')
        ?.slice('roofline-'.length);
      if (!series || !shown.has(series) || !path.getAttribute('d')) continue;
      const matrix = path.getScreenCTM();
      const length = path.getTotalLength();
      if (!matrix || !(length > 8)) continue;
      const steps = Math.max(6, Math.min(40, Math.round(length / 14)));
      const samples: { x: number; y: number }[] = [];
      for (let index = 0; index <= steps; index++) {
        const at = path.getPointAtLength((length * index) / steps);
        samples.push({
          x: matrix.a * at.x + matrix.c * at.y + matrix.e - frame.left,
          y: matrix.b * at.x + matrix.d * at.y + matrix.f - frame.top,
        });
      }
      if (samples[0].x > (samples.at(-1)?.x ?? 0)) samples.reverse();
      lines.push({
        series,
        color: shown.get(series) ?? '',
        path: samples,
        node: path,
      });
    }
    const boxOf = (element: Element): Box => {
      const box = element.getBoundingClientRect();
      return {
        left: box.left - frame.left,
        top: box.top - frame.top,
        width: box.width,
        height: box.height,
      };
    };
    // Labels of series that are switched off keep their boxes: only the ones on show count.
    const labels = [
      ...svg.querySelectorAll(
        '.ll-bg, .parallelism-label, .point-label-layer text, .known-issue-annotation',
      ),
      ...document.querySelectorAll('[data-chart-tooltip], [data-testid="point-details-panel"]'),
    ]
      .filter(live)
      .map(boxOf)
      .filter((box) => box.width > 4);
    const bars = [...svg.querySelectorAll('rect.bar')].map(boxOf).filter((box) => box.width > 1);
    const axis = svg.querySelector('.x-axis-label');
    const panel = svg.closest('figure')?.querySelector('[data-testid="point-details-panel"]');
    const rung = [...svg.querySelectorAll('.ll-bg')]
      .filter(live)
      .map(boxOf)
      .find(
        (box) =>
          box.width > 24 &&
          box.top > plot.top + 28 &&
          box.top < plot.bottom - 78 &&
          box.left + box.width < plot.right - 6,
      );
    const panelBox = panel && live(panel) ? boxOf(panel) : null;
    const grip =
      panelBox && panelBox.width > 165
        ? {
            x: panelBox.left + panelBox.width - 64,
            y: panelBox.top + 4,
            kind: 'panel' as const,
          }
        : rung
          ? {
              x: rung.left + rung.width * 0.8,
              y: rung.top + rung.height,
              kind: 'label' as const,
            }
          : points.length > 0
            ? {
                x: points[Math.floor(points.length / 2)].x,
                y: points[Math.floor(points.length / 2)].y,
                kind: 'brick' as const,
              }
            : null;
    return {
      plot,
      points,
      pointsIncludingFaded,
      plottedValues,
      lines,
      labels,
      bars,
      axisLabel: axis ? boxOf(axis) : null,
      grip,
      hasVisibleMarker,
    };
  };

  // ------------------------------------------------------------ seats
  const captionBoxes = (stage: Stage): Box[] => {
    const frame = stage.layer.getBoundingClientRect();
    return [...stage.plates.values()]
      .filter(({ label }) => label.isConnected)
      .map(({ label }) => {
        const box = label.getBoundingClientRect();
        return {
          left: box.left - frame.left,
          top: box.top - frame.top,
          width: box.width,
          height: box.height,
        };
      });
  };
  const freeTile = (
    stage: Stage,
    survey: Survey,
    x: number,
    y: number,
    width: number,
    height: number,
    occupied: readonly Box[] = [],
  ): Box | undefined => {
    const { plot } = survey;
    const seats = [...stage.seats.values()];
    const captions = captionBoxes(stage);
    const clear = (box: Box) =>
      box.left >= plot.left + 4 &&
      box.left + width <= plot.right - 4 &&
      box.top >= plot.top + 4 &&
      box.top + height <= plot.bottom - 4 &&
      !survey.labels.some((label) => overlaps(box, label)) &&
      !captions.some((label) => overlaps(box, label)) &&
      !occupied.some((label) => overlaps(box, label)) &&
      !seats.some((seat) => overlaps(box, seat)) &&
      !survey.points.some((point) =>
        overlaps(box, {
          left: point.x - 8,
          top: point.y - 7,
          width: 16,
          height: 14,
        }),
      );
    for (const dy of [-height - 10, 10, -height - 26, 26]) {
      for (const dx of [10, -width - 10, -width / 2]) {
        const box = { left: x + dx, top: y + dy, width, height };
        if (clear(box)) return box;
      }
    }
    let best: Box | undefined;
    let distance = Infinity;
    for (let top = plot.top + 5; top + height <= plot.bottom - 4; top += height + 5) {
      for (let left = plot.left + 5; left + width <= plot.right - 4; left += width + 5) {
        const d = Math.hypot(x - left - width / 2, y - top - height / 2);
        const box = { left, top, width, height };
        if (d < distance && clear(box)) {
          distance = d;
          best = box;
        }
      }
    }
    return best;
  };

  const isFree = (stage: Stage, survey: Survey, box: Box, self: Name): boolean => {
    const core = box;
    if (box.left < survey.plot.left - 6 || box.left + box.width > survey.plot.right + 10) {
      return false;
    }
    if (
      box.top < survey.plot.top - box.height * 0.7 ||
      box.top + box.height > survey.plot.bottom + 4
    ) {
      return false;
    }
    for (const point of survey.points) {
      if (
        point.x > core.left - 7 &&
        point.x < core.left + core.width + 7 &&
        point.y > core.top - 5 &&
        point.y < core.top + core.height + 5
      ) {
        return false;
      }
    }
    // The whole box, not the core: a figure never touches a line label, even by an edge.
    for (const label of survey.labels) if (overlaps(inset(box, -0.045), label)) return false;
    for (const label of captionBoxes(stage)) if (overlaps(inset(box, -0.045), label)) return false;
    for (const [name, seat] of stage.seats) {
      if (name !== self && overlaps(inset(seat, 0.05), box)) return false;
    }
    return true;
  };

  /** Seats to try for a figure, best first. */
  const candidates = (stage: Stage, survey: Survey, name: Name): Seat[] => {
    const { width, height } = sizeOf(stage, name);
    const { plot, points, lines, bars } = survey;
    const out: Seat[] = [];
    const add = (left: number, top: number, anchor: string) =>
      out.push({ left, top, width, height, anchor });
    const byY = [...points].toSorted((a, b) => a.y - b.y);
    const highest = byY[0];
    const leader = highest ? lines.find((line) => line.series === highest.series) : undefined;
    const onLine = (line: Line, x: number, anchor: string) => {
      const y = lineAt(line, x);
      if (y !== null) add(x - width / 2, y - height + 2, anchor);
    };
    /** Gaps between the bricks of a line, widest first. */
    const gaps = (line: Line): number[] => {
      const xs = points
        .filter((point) => point.series === line.series)
        .map((point) => point.x)
        .toSorted((a, b) => a - b);
      const mids: { x: number; gap: number }[] = [];
      for (let index = 1; index < xs.length; index++) {
        mids.push({
          x: (xs[index] + xs[index - 1]) / 2,
          gap: xs[index] - xs[index - 1],
        });
      }
      return mids.toSorted((a, b) => b.gap - a.gap).map((mid) => mid.x);
    };
    switch (name) {
      case 'unikitty': {
        if (highest) {
          for (const dx of [0, -0.45, 0.45, -0.9, 0.9]) {
            add(highest.x - width / 2 + dx * width, highest.y - 9 - height, `top:${highest.key}`);
          }
        } else if (bars.length > 0) {
          const tall = bars.toSorted((a, b) => a.top - b.top)[0];
          add(tall.left + tall.width / 2 - width / 2, tall.top - height, 'bar-top');
        }
        add(plot.left + (plot.right - plot.left) * 0.3, plot.top + 3, 'frame-top');
        break;
      }
      case 'emmet': {
        const newest = runDateEdge(points, true);
        if (newest) {
          const anchor = `new:${newest.key}`;
          add(newest.x + 11, newest.y + 6 - height, anchor);
          add(newest.x - 11 - width, newest.y + 6 - height, anchor);
          add(newest.x - width / 2, newest.y - 10 - height, anchor);
          add(newest.x + 11 + width * 0.6, newest.y + 6 - height, anchor);
          add(newest.x - 11 - width * 1.6, newest.y + 6 - height, anchor);
        } else if (bars.length > 0) {
          const last = bars.toSorted((a, b) => b.left - a.left)[0];
          add(last.left + last.width / 2 - width / 2, last.top - height, 'bar-last');
        }
        add(plot.left + 8, plot.bottom - height, 'frame-left');
        add(plot.left + 8 + width, plot.bottom - height, 'frame-left');
        break;
      }
      case 'benny': {
        const steep = steepest(survey);
        if (steep) {
          const mx = (steep.a.x + steep.b.x) / 2;
          const my = (steep.a.y + steep.b.y) / 2;
          const anchor = `steep:${steep.series}:${Math.round(mx)}`;
          add(mx + 14, my - height - 6, anchor);
          add(mx - 14 - width, my + 6, anchor);
          add(mx + 14 + width * 0.5, my - height * 0.5, anchor);
          add(mx + 14, my - height * 1.6, anchor);
        }
        add(plot.right - width - 10, plot.top + 10, 'frame-corner');
        add(plot.right - width * 2.2, plot.top + 10, 'frame-corner');
        add(plot.right - width - 10, plot.top + 10 + height, 'frame-corner');
        break;
      }
      case 'wyldstyle': {
        const order = leader ? [leader, ...lines.filter((line) => line !== leader)] : lines;
        for (const line of order.slice(0, 4)) {
          for (const x of gaps(line).slice(0, 3)) onLine(line, x, `line:${line.series}`);
        }
        add(plot.left + (plot.right - plot.left) * 0.62, plot.top + 3, 'frame-top');
        add(plot.left + (plot.right - plot.left) * 0.5, plot.top + 3, 'frame-top');
        break;
      }
      case 'business': {
        const pinned = stage.pinKey ? points.find((point) => point.key === stage.pinKey) : null;
        const last = [...points].toSorted((a, b) => b.x - a.x)[0];
        const target = pinned ?? last;
        const base = target ? target.x : plot.right - width;
        const anchor = pinned ? `pin:${pinned.key}` : `axis:${Math.round(base)}`;
        if (pinned) {
          // He comes to the point himself, tube in hand.
          add(pinned.x + 12, pinned.y + 8 - height, anchor);
          add(pinned.x - 12 - width, pinned.y + 8 - height, anchor);
          add(pinned.x + 12, pinned.y - 10, anchor);
          add(pinned.x - 12 - width, pinned.y - 10, anchor);
          // Crowded corner: the nearest clear spot in widening rings round the point.
          for (const ring of [1, 1.7, 2.4, 3.2]) {
            for (let turn = 0; turn < 8; turn++) {
              const angle = (turn / 8) * Math.PI * 2 - Math.PI / 2;
              add(
                pinned.x + Math.cos(angle) * ring * 46 - width / 2,
                pinned.y + Math.sin(angle) * ring * 46 - height / 2,
                anchor,
              );
            }
          }
        }
        for (const dx of [0, -1, 1, -2, 2, -3, 3, -4, -5, -6]) {
          const left = Math.min(
            plot.right - width,
            Math.max(plot.left, base - width / 2 + dx * width * 0.7),
          );
          add(left, plot.bottom - height, anchor);
        }
        // Anywhere on the axis that is clear, then the top of the frame: his office tower.
        for (let step = 1; step < 16; step++) {
          add(
            plot.right - width - ((plot.right - plot.left - width) * step) / 16,
            plot.bottom - height,
            anchor,
          );
        }
        add(plot.left + (plot.right - plot.left) * 0.1, plot.top + 3, anchor);
        break;
      }
      case 'builder': {
        if (leader) {
          const end = leader.path.at(-1);
          if (end) add(end.x + 9, end.y + 4 - height, `end:${leader.series}`);
        }
        const second = byY.find((point) => highest && point.series !== highest.series);
        const next = second ? lines.find((line) => line.series === second.series) : undefined;
        for (const line of [next, ...lines].filter((entry): entry is Line => Boolean(entry))) {
          for (const x of gaps(line).slice(0, 2)) onLine(line, x, `line:${line.series}`);
        }
        add(plot.right - width - 4, plot.bottom - height, 'frame-right');
        add(plot.left + (plot.right - plot.left) * 0.45, plot.bottom - height, 'frame-right');
        break;
      }
      default: {
        break;
      }
    }
    // Nobody is sent home: the top edge of the frame always has room.
    for (const share of [0.2, 0.44, 0.56, 0.32, 0.08, 0.66]) {
      add(plot.left + (plot.right - plot.left) * share, plot.top + 3, out[0]?.anchor ?? 'frame');
    }
    return out;
  };

  /** A route is built from one chart survey; the compositor moves the cast without a frame loop. */
  const onBricks = (stage: Stage, survey: Survey) => {
    const { plot, points, lines } = survey;
    const byY = points.toSorted((a, b) => a.y - b.y);
    const highest = byY[0];
    const newest = runDateEdge(points, true) ?? highest;
    const pinned = points.find((point) => point.key === stage.pinKey);
    const rail = (line: Line) =>
      line.path.filter(
        ({ x, y }) => x >= plot.left && x <= plot.right && y >= plot.top && y <= plot.bottom,
      );
    const tracks = [...lines]
      .sort((a, b) => Number(b.series === highest.series) - Number(a.series === highest.series))
      .map((line) => ({ series: line.series, path: rail(line) }))
      .filter((track) => track.path.length > 2);
    const leader = tracks[0]?.path;
    const other = tracks[1]?.path;
    const halt = (name: Name) => {
      stage.loops.get(name)?.animation.cancel();
      stage.loops.delete(name);
    };
    const stand = (name: Name, at: { x: number; y: number }, anchor: string) => {
      halt(name);
      const element = figure(stage, name);
      const { width, height } = sizeOf(stage, name);
      const seat = {
        left: at.x - width / 2,
        top: at.y - height + 3,
        width,
        height,
        anchor,
      };
      element.dataset.brickJob = anchor;
      stage.seats.set(name, seat);
      place(element, seat);
    };
    const ride = (name: Name, path: Line['path'], duration: number, job: string) => {
      if (path.length === 0) return;
      if (path.length < 2 || prefersReducedMotion()) {
        stand(name, path[Math.floor(path.length / 2)], job);
        return;
      }
      const { width, height } = sizeOf(stage, name);
      const stops = [
        0,
        ...path
          .slice(1)
          .map((at, i) => Math.max(2, Math.hypot(at.x - path[i].x, at.y - path[i].y))),
      ];
      for (let i = 1; i < stops.length; i++) stops[i] += stops[i - 1];
      const distance = stops.at(-1) ?? 1;
      const signature = `${job}:${width}:${height}:${path.map((at) => `${Math.round(at.x)},${Math.round(at.y)}`).join(';')}`;
      const existing = stage.loops.get(name);
      if (existing?.signature === signature) return;
      const phase = existing?.animation.currentTime;
      halt(name);
      const element = figure(stage, name);
      element.dataset.brickJob = job;
      const box = (at: Line['path'][number]) => ({
        left: at.x - width / 2,
        top: at.y - height + 3,
        width,
        height,
      });
      place(element, box(path[0]));
      stage.seats.delete(name);
      const animation = element.animate(
        path.map((at, i) => {
          const { left, top } = box(at);
          return {
            transform: `translate3d(${Math.round(left)}px, ${Math.round(top)}px, 0)`,
            offset: stops[i] / distance,
          };
        }),
        {
          duration,
          iterations: Infinity,
          direction: 'alternate',
          easing: 'linear',
        },
      );
      animation.currentTime =
        typeof phase === 'number'
          ? phase
          : duration * (name === 'benny' ? 0.53 : name === 'builder' ? 0.36 : 0.1);
      if (frozen || document.hidden) animation.pause();
      stage.loops.set(name, {
        signature,
        animation,
        corridor: sweptBoxes(path.map((at) => gaitBox(box(at)))),
      });
    };
    // They stand on the bricks themselves, even while somebody reads a label or pins it.
    stand('unikitty', highest, `highest:${highest.key}`);
    stand('emmet', newest, `newest:${newest.key}`);
    const inspector =
      pinned ??
      byY.find((point, i) => i >= byY.length * 0.38 && point.series !== highest.series) ??
      byY[Math.floor(byY.length * 0.55)];
    stand('business', inspector, `${pinned ? 'pinned' : 'inspects'}:${inspector.key}`);
    if (leader) {
      const climb = leader.slice(0, Math.max(3, Math.ceil(leader.length * 0.68)));
      ride('wyldstyle', climb, 4600, 'climbs the leader');
      const launch = climb[Math.floor(climb.length * 0.64)];
      const branch = other ?? leader.slice(Math.floor(leader.length * 0.53));
      const landing = branch[Math.floor(branch.length * 0.38)];
      ride(
        'benny',
        [
          ...climb.slice(0, climb.indexOf(launch) + 1),
          {
            x: (launch.x + landing.x) / 2,
            y: Math.min(launch.y, landing.y) - 23,
          },
          ...branch.slice(branch.indexOf(landing)),
        ],
        5200,
        'boosts between lines',
      );
      if (!stage.walking) {
        ride(
          'builder',
          leader.slice(Math.floor(leader.length * 0.33)),
          4900,
          'builds on the leader',
        );
      }
    } else {
      stand('wyldstyle', byY[Math.floor(byY.length * 0.25)], 'stands on a brick');
      stand('benny', byY[Math.floor(byY.length * 0.42)], 'balances on a brick');
      if (!stage.walking) stand('builder', byY.at(-1) ?? newest, 'builds on a brick');
    }
    if (survey.grip) {
      const hanger = figure(stage, 'hanger');
      hanger.dataset.brickJob = survey.grip.kind;
      // Register the real gripping hand in the cutout on the label or panel edge.
      place(hanger, {
        left: survey.grip.x - 52,
        top: survey.grip.y - 27,
        width: 58,
        height: 86,
      });
    } else dismiss(stage, 'hanger');
  };

  const seatAll = (stage: Stage, survey: Survey) => {
    if (stage.ghost && stage.floor) {
      studLine(stage, survey);
      const { plot } = survey;
      const span = plot.right - plot.left;
      const frame = stage.layer.getBoundingClientRect();
      stage.layer.style.clipPath = `inset(${plot.top}px ${frame.width - plot.right}px ${frame.height - plot.bottom}px ${plot.left}px)`;
      place(stage.floor, {
        left: plot.left + 4,
        top: plot.bottom - 17,
        width: span - 8,
        height: 13,
      });
      RESTING.forEach((name, index) => {
        const element = figure(stage, name);
        const dimensions = sizeOf(stage, name);
        const seat = {
          ...dimensions,
          left: plot.left + ((index + 0.5) * span) / RESTING.length - dimensions.width / 2,
          top: plot.bottom - 15 - dimensions.height,
          anchor: 'empty-floor',
        };
        element.dataset.brickJob = 'empty-floor';
        stage.seats.set(name, seat);
        place(element, seat);
      });
      const sign = stage.floor.querySelector<HTMLElement>('.lego-empty-sign');
      if (sign)
        sign.style.bottom = `${Math.max(...RESTING.map((name) => sizeOf(stage, name).height)) + 18}px`;
      const hanger = stage.figures.get('hanger');
      if (hanger) {
        place(hanger, {
          left: plot.right - 69,
          top: plot.top + 4,
          width: 58,
          height: 86,
        });
      }
      return;
    }
    if (survey.points.length > 0 && !stage.ghost) {
      onBricks(stage, survey);
      emmetBooklet(stage, survey);
      studLine(stage, survey);
      return;
    }
    dismiss(stage, 'hanger');
    const small = survey.plot.right - survey.plot.left < 560;
    const wanted = small ? RESTING.slice(0, 5) : RESTING;
    const hasData = survey.points.length > 0 || survey.bars.length > 0 || survey.lines.length > 0;
    for (const name of RESTING) {
      if (name === 'builder' && stage.walking) continue;
      if (!wanted.includes(name) || !hasData || (stage.ghost && name !== 'business')) {
        if (stage.figures.has(name)) dismiss(stage, name);
        continue;
      }
      const options = candidates(stage, survey, name);
      const current = stage.seats.get(name);
      // A figure keeps its seat while its anchor stands and the seat is still clear.
      if (
        current &&
        options[0]?.anchor === current.anchor &&
        isFree(stage, survey, current, name)
      ) {
        continue;
      }
      const preferred = options.find((option) => isFree(stage, survey, option, name));
      const first = options[0];
      const spare =
        preferred || !first
          ? undefined
          : freeTile(
              stage,
              survey,
              first.left + first.width / 2,
              first.top + first.height / 2,
              first.width + 6,
              first.height + 6,
            );
      const seat =
        preferred ||
        (spare && {
          left: spare.left + 3,
          top: spare.top + 3,
          width: first.width,
          height: first.height,
          anchor: first.anchor,
        });
      if (!seat) {
        dismiss(stage, name);
        continue;
      }
      const element = figure(stage, name);
      stage.seats.set(name, seat);
      if (name !== 'builder' || performance.now() >= stage.busyUntil) place(element, seat);
    }
    emmetBooklet(stage, survey);
    studLine(stage, survey);
  };

  // ------------------------------------------------------------ Emmet's instructions
  const emmetBooklet = (stage: Stage, survey: Survey) => {
    if (performance.now() < stage.newestReadyAt) return;
    const emmet = stage.figures.get('emmet');
    const newest = runDateEdge(survey.points, true);
    if (!emmet || !newest) return clearPlate(stage, 'newest');
    setPlate(
      stage,
      'newest',
      newest,
      emmet,
      callbacks.newestLabel(newest.actualDate.slice(0, 10)),
      undefined,
      newest.key,
    );
  };

  // ------------------------------------------------------------ the stud line
  const studLine = (stage: Stage, survey: Survey, animate = false) => {
    const highest = leaderPoint(survey);
    const leader = highest ? survey.lines.find((line) => line.series === highest.series) : null;
    const signature = leader
      ? `${leader.series}:${leader.path.map((at) => `${Math.round(at.x)},${Math.round(at.y)}`).join(' ')}`
      : '';
    if (signature === stage.studsOf && !animate) return;
    stage.studsOf = signature;
    stage.studs?.remove();
    stage.studs = null;
    if (!leader) return;
    const group = document.createElement('span');
    group.className = 'lego-cast-studs';
    if (animate && !prefersReducedMotion()) group.dataset.build = '';
    for (const { at, index } of buildStuds(leader, survey)) {
      const stud = document.createElement('i');
      stud.style.transform = `translate3d(${Math.round(at.x - 4)}px, ${Math.round(at.y - 6)}px, 0)`;
      stud.style.setProperty('--lego-cast-color', leader.color);
      stud.style.setProperty(
        '--lego-cast-delay',
        `${Math.round((index / Math.max(1, leader.path.length - 1)) * BUILD_MS)}ms`,
      );
      group.append(stud);
    }
    stage.layer.prepend(group);
    stage.studs = group;
  };

  // ------------------------------------------------------------ jobs
  /** Walk a figure along a line, left to right. */
  const walk = (stage: Stage, name: Name, line: Line, ms: number, done?: () => void) => {
    const element = figure(stage, name);
    const { width, height } = sizeOf(stage, name);
    if (prefersReducedMotion()) {
      done?.();
      return;
    }
    stage.loops.get(name)?.animation.cancel();
    stage.loops.delete(name);
    const frames = line.path.map((at) => ({
      transform: `translate3d(${Math.round(at.x - width / 2)}px, ${Math.round(at.y - height + 2)}px, 0)`,
    }));
    element.style.width = `${width}px`;
    element.style.height = `${height}px`;
    element.classList.add('lego-cast-walking');
    stage.busyUntil = performance.now() + ms;
    const animation = element.animate(frames, {
      duration: ms,
      easing: 'linear',
    });
    stage.walking?.cancel();
    stage.walking = animation;
    stage.walkingCorridor = sweptBoxes(
      line.path.map(({ x, y }) =>
        gaitBox({
          left: x - width / 2,
          top: y - height + 2,
          width,
          height,
        }),
      ),
    );
    animation.addEventListener('finish', () => {
      if (stage.walking !== animation) return;
      stage.walking = null;
      stage.walkingCorridor = [];
      element.classList.remove('lego-cast-walking');
      if (stage.survey) seatAll(stage, stage.survey);
      done?.();
    });
  };

  const showBooklet = (stage: Stage, survey: Survey) => {
    const model = chartModel();
    const heading = stage.svg.closest('figure')?.querySelector('h2')?.textContent;
    if (!model || !heading || survey.points.length === 0) return;
    const before = stage.model || previousModel;
    const beforeLabel = stage.modelLabel || previousModelLabel;
    const label =
      document.querySelector('[data-testid="model-selector"]')?.textContent?.trim() ||
      getInferenceModelBySlug(model)?.model ||
      model;
    const oldHeading = stage.heading || previousHeading;
    if (before && before !== model) {
      // The controls and URL can change before the plot. Wait until the destination chart
      // heading has committed and the chart has painted after that change.
      if (heading === oldHeading) return;
      if (stage.bookletReadyAt === 0) {
        stage.bookletReadyAt = performance.now() + 180;
        later(() => {
          if (!document.hidden && stage.svg.isConnected) schedule(stage, 0);
        }, 190);
        return;
      }
      if (performance.now() < stage.bookletReadyAt) return;
    }
    stage.bookletReadyAt = 0;
    stage.model = model;
    stage.modelLabel = label;
    stage.heading = heading;
    previousModel = model;
    previousModelLabel = label;
    previousHeading = heading;
    if (!before || before === model) return;
    callbacks.onEvent({
      type: 'booklet',
      before: beforeLabel || getInferenceModelBySlug(before)?.model || before,
      after: label,
      pieces: survey.points.length,
    });
    const leading = leaderPoint(survey);
    if (leading) {
      const points = survey.points.filter(({ series }) => series === leading.series);
      const first = points.reduce((a, b) => (a.x <= b.x ? a : b));
      reading(stage, survey, first, {
        type: 'city-race',
        series: seriesName(leading.series),
        count: points.length,
      });
    }
    const booklet = stage.figures.get('emmet')?.querySelector('.lego-cast-booklet');
    if (!prefersReducedMotion()) {
      booklet?.animate([{ rotate: 'y 0deg' }, { rotate: 'y -80deg' }, { rotate: 'y 0deg' }], {
        duration: 620,
        easing: 'ease-in-out',
      });
    }
  };

  const buildLine = (stage: Stage, rebuilt: boolean) => {
    const survey = read(stage);
    stage.survey = survey;
    if (!survey) return;
    seatAll(stage, survey);
    tilePlates(stage, survey);
    showBooklet(stage, survey);
    studLine(stage, survey, true);
    const highest = leaderPoint(survey);
    const leader = highest ? survey.lines.find((line) => line.series === highest.series) : null;
    if (leader) {
      const { plot } = survey;
      const path = leader.path.filter(
        ({ x, y }) => x >= plot.left && x <= plot.right && y >= plot.top && y <= plot.bottom,
      );
      if (path.length > 1) walk(stage, 'builder', { ...leader, path }, BUILD_MS);
      buildStuds(leader, survey).forEach(({ index }, step) => {
        later(
          () => {
            if (!document.hidden && stage.svg.isConnected)
              callbacks.onEvent({ type: 'stud', step });
          },
          (index / Math.max(1, leader.path.length - 1)) * BUILD_MS,
        );
      });
    }
    if (rebuilt) later(() => flight(stage), 500);
  };

  /** Benny's spaceship flies the steepest segment. */
  const flight = (stage: Stage, across = false) => {
    const survey = stage.survey;
    if (!survey || stage.figures.has('spaceship')) return;
    const steep = across ? null : steepest(survey);
    const { plot } = survey;
    const from = steep ? steep.a : { x: plot.left - 30, y: plot.bottom - 40 };
    const to = steep ? steep.b : { x: plot.right + 30, y: plot.top + 30 };
    const ship = figure(stage, 'spaceship');
    const height = Math.round(sizeOf(stage, 'emmet').height * (across ? 1.5 : 0.9));
    const width = Math.round(height * ART.spaceship.ratio);
    const angle = (Math.atan2(to.y - from.y, to.x - from.x) * 180) / Math.PI;
    const at = (t: number) => {
      const x = from.x + (to.x - from.x) * t;
      const y = from.y + (to.y - from.y) * t;
      return `translate3d(${Math.round(x - width / 2)}px, ${Math.round(y - height / 2)}px, 0) rotate(${angle.toFixed(1)}deg)`;
    };
    ship.style.width = `${width}px`;
    ship.style.height = `${height}px`;
    callbacks.onEvent({ type: 'flight' });
    const benny = stage.figures.get('benny');
    benny?.classList.add('lego-cast-aboard');
    const target = steep?.b ?? leaderPoint(survey);
    // The stock hit tester must be able to resolve the landing as the named run, not a
    // second series painted at the same pixel. Choose the closest identifiable endpoint.
    const benchmark =
      !across && target
        ? survey.points
            .filter(
              (point) =>
                point.interactive &&
                !survey.points.some(
                  (other) =>
                    other !== point &&
                    other.interactive &&
                    Math.hypot(other.x - point.x, other.y - point.y) < 3,
                ),
            )
            .sort(
              (a, b) =>
                Number(b.series === target.series) - Number(a.series === target.series) ||
                Math.hypot(a.x - target.x, a.y - target.y) -
                  Math.hypot(b.x - target.x, b.y - target.y),
            )[0]
        : null;
    if (benchmark && Number.isFinite(benchmark.value)) {
      later(
        () => {
          if (document.hidden || !stage.svg.isConnected) return;
          const landing = stage.survey;
          const point = landing?.points.find((entry) => entry.key === benchmark.key);
          if (!landing || !point) return;
          const pilot = document.createElement('span');
          pilot.className = 'lego-movie-prop lego-movie-pilot';
          pilot.dataset.legoPoint = point.key;
          pilot.dataset.anchorX = String(point.x);
          pilot.dataset.anchorY = String(point.y);
          const crack = document.createElement('i');
          crack.className = 'lego-helmet-crack';
          crack.dataset.legoHelmet = 'cracked';
          pilot.append(movieFigure('benny'), crack);
          const dimensions = sizeOf(stage, 'benny');
          const box = {
            left: point.x - dimensions.width / 2,
            top: point.y - dimensions.height,
            ...dimensions,
          };
          place(pilot, box);
          stage.layer.querySelector('.lego-movie-pilot')?.remove();
          stage.layer.append(pilot);
          const metric = pointMetric(stage, point);
          const event = {
            type: 'helmet',
            ...metric,
            series: `${metric.series} ${point.precision.toUpperCase()}`.trim(),
          } as const;
          callbacks.onEvent(event);
          moviePlate(stage, landing, pilot, point, event, point.key);
          expireMovie(stage, event, pilot, 4300);
        },
        prefersReducedMotion() ? 600 : 1650,
      );
    }
    const end = () => {
      dismiss(stage, 'spaceship');
      benny?.classList.remove('lego-cast-aboard');
    };
    if (prefersReducedMotion()) {
      ship.style.transform = at(0.5);
      later(end, 1800);
      return;
    }
    const duration = across ? 3200 : 1900;
    const animation = ship.animate(
      [
        { transform: at(-0.25), opacity: 0 },
        { transform: at(0), opacity: 1, offset: 0.15 },
        { transform: at(1), opacity: 1, offset: 0.85 },
        { transform: at(1.25), opacity: 0 },
      ],
      { duration, easing: 'ease-in-out' },
    );
    animation.addEventListener('finish', end);
    if (across) {
      // Studs fall out of the hold and land on the plot; the pointer collects them.
      for (let index = 0; index < 6; index++) {
        const t = 0.2 + index * 0.1;
        later(
          () => {
            const stud = document.createElement('i');
            stud.className = 'lego-cast-loose';
            const x = from.x + (to.x - from.x) * t;
            const y = from.y + (to.y - from.y) * t;
            const landing = Math.min(plot.bottom - 14, y + 60 + ((index * 37) % 90));
            stud.style.left = `${Math.round(x)}px`;
            stud.style.top = `${Math.round(landing)}px`;
            stud.dataset.x = String(Math.round(x));
            stud.dataset.y = String(Math.round(landing));
            stage.layer.append(stud);
            stage.loose.push(stud);
            later(() => {
              stud.remove();
              stage.loose = stage.loose.filter((entry) => entry !== stud);
            }, 14_000);
          },
          Math.round(duration * (0.15 + t * 0.7)),
        );
      }
    }
  };

  /** The giant hand picks up the hovered brick. */
  const hover = (stage: Stage, survey: Survey) => {
    const hovered =
      survey.points.find((point) => point.key === stage.tapKey) ??
      survey.points.find((point) => point.hovered) ??
      null;
    const key = hovered?.key ?? null;
    if (key === stage.hoverKey) {
      if (hovered) placeHand(stage, hovered);
      else if (stage.grabbing && survey.grip) placeHand(stage, survey.grip);
      return;
    }
    const had = stage.hoverKey !== null;
    stage.hoverKey = key;
    if (!hovered) {
      if (stage.grabbing && survey.grip) {
        placeHand(stage, survey.grip);
        return;
      }
      const hand = stage.figures.get('hand');
      if (hand) {
        hand.classList.add('lego-cast-leaving');
        later(() => {
          if (!stage.hoverKey && !stage.grabbing) dismiss(stage, 'hand');
        }, 260);
      }
      if (had) callbacks.onEvent({ type: 'put-back' });
      return;
    }
    const stuck = stage.pinKey === key;
    const hand = figure(stage, 'hand');
    hand.classList.remove('lego-cast-leaving');
    hand.classList.toggle('lego-cast-stuck', stuck);
    placeHand(stage, hovered);
    callbacks.onEvent({ type: 'hover', stuck });
  };

  const placeHand = (stage: Stage, point: { x: number; y: number }) => {
    const hand = stage.figures.get('hand');
    const survey = stage.survey;
    if (!hand || !survey) return;
    const { width, height } = sizeOf(stage, 'hand');
    // Finger and thumb meet at the left of the picture: that is where the brick is held.
    const mirror = point.x + width + 10 > survey.plot.right;
    hand.toggleAttribute('data-mirror', mirror);
    place(hand, {
      left: mirror ? point.x - width + 7 : point.x - 7,
      top: point.y - height * 0.72,
      width,
      height,
    });
  };

  /** Lord Business glues the pinned point down. */
  const glue = (stage: Stage, survey: Survey) => {
    const pinned = stage.pinKey ? survey.points.find((point) => point.key === stage.pinKey) : null;
    if (!pinned) {
      const plate = stage.plates.get('kragle');
      if (
        !stage.pinKey &&
        plate?.releaseUntil !== undefined &&
        performance.now() < plate.releaseUntil &&
        survey.plottedValues.some((value) => value.startsWith(`${plate.pointKey}:`))
      ) {
        return;
      }
      clearPlate(stage, 'kragle');
      stage.glue?.remove();
      stage.glue = null;
      return;
    }
    if (!stage.glue) {
      const drip = document.createElement('span');
      drip.className = 'lego-cast-glue';
      const tube = document.createElement('b');
      // The printed label is legible as a plate rather than sharing the rotated tube's box.
      drip.append(tube, document.createElement('i'), document.createElement('u'));
      stage.layer.append(drip);
      stage.glue = drip;
    }
    stage.glue.style.transform = `translate3d(${Math.round(pinned.x)}px, ${Math.round(pinned.y)}px, 0)`;
    const plate = stage.plates.get('kragle');
    if (plate) delete plate.releaseUntil;
    const tube = stage.glue.querySelector('b');
    if (tube) setPlate(stage, 'kragle', pinned, tube, callbacks.glueLabel(), undefined, pinned.key);
  };

  const setPin = (stage: Stage, key: string | null) => {
    if (stage.pinKey === key) return;
    const was = stage.pinKey;
    stage.pinKey = key;
    stage.crossedPin = null;
    const gluePlate = stage.plates.get('kragle');
    if (
      was &&
      !key &&
      gluePlate?.settled &&
      matchMedia('(min-width: 640px) and (any-hover: hover)').matches
    ) {
      gluePlate.releaseUntil = performance.now() + GLUE_RELEASE_MS;
      later(() => {
        if (stage.svg.isConnected && !stage.pinKey && stage.plates.get('kragle') === gluePlate) {
          const current = read(stage);
          if (current) glue(stage, current);
        }
      }, GLUE_RELEASE_MS);
    }
    for (const kind of PIN_READINGS) {
      const current = stage.plates.get(kind);
      const remaining =
        current?.shownAt !== undefined && RESTORED_PLOT_PLATES.has(kind)
          ? current.shownAt + PLOT_READING_MS - performance.now()
          : 0;
      if (current && remaining > 0 && kind !== 'barefoot-brick') {
        later(() => {
          clearPlate(stage, kind, current.prop);
          current.prop.remove();
          if (stage.survey && stage.svg.isConnected) tilePlates(stage, stage.survey);
        }, Math.ceil(remaining));
      } else {
        stage.layer.querySelector(`[data-lego-reading="${kind}"]`)?.remove();
        stage.captionLayer.querySelector(`[data-lego-reading="${kind}"]`)?.remove();
        clearPlate(stage, kind);
      }
    }
    const survey = stage.survey;
    if (!survey) return;
    stage.seats.delete('business');
    seatAll(stage, survey);
    glue(stage, survey);
    if (key && !was && matchMedia('(any-hover: hover)').matches) tilePlates(stage, survey);
    const point = key ? survey.points.find((entry) => entry.key === key) : null;
    const frame = stage.layer.getBoundingClientRect();
    const view = stage.viewKey;
    const replacePinPlate = (kind: 'parts' | 'couch', present?: () => void) => {
      const current = stage.plates.get(kind);
      const replace = () => {
        if (stage.viewKey !== view || stage.pinKey !== key || !stage.svg.isConnected) return;
        if (current) {
          clearPlate(stage, kind, current.prop);
          current.prop.remove();
        }
        present?.();
        if (!present && stage.survey) tilePlates(stage, stage.survey);
      };
      const remaining =
        current?.shownAt === undefined ? 0 : current.shownAt + PLOT_READING_MS - performance.now();
      if (remaining > 0) later(replace, Math.ceil(remaining));
      else replace();
    };
    const priorityCouch = Boolean(point?.disagg && performance.now() < couchAfterResetUntil);
    if (point) {
      couchAfterResetUntil = 0;
      later(() => {
        if (stage.pinKey === key && stage.svg.isConnected) pinReading(stage, point);
      }, 220);
      callbacks.onEvent({
        type: 'pin',
        x: frame.left + point.x,
        y: frame.top + point.y,
      });
    }
    replacePinPlate(
      'parts',
      point && Number.isInteger(point.chips) && point.chips > 0
        ? () => {
            const parts = document.createElement('span');
            parts.className = 'lego-movie-prop lego-movie-parts';
            parts.dataset.chartCast = 'instruction-parts';
            parts.dataset.point = point.key;
            for (const count of String(point.chips)) {
              const tile = document.createElement('i');
              tile.textContent = count;
              parts.append(tile);
            }
            parts.append(movieFigure('emmet'));
            const { plot } = survey;
            const width = Math.max(36, String(point.chips).length * 15 + 8);
            place(parts, {
              left: Math.max(plot.left, Math.min(point.x - width - 12, plot.right - width)),
              top: Math.max(plot.top, Math.min(point.y + 7, plot.bottom - 25)),
              width,
              height: 24,
            });
            stage.layer.append(parts);
            const event = { type: 'parts', chips: point.chips } as const;
            moviePlate(stage, survey, parts, point, event, point.key);
            expireMovie(stage, event, parts, 6400);
          }
        : undefined,
    );
    replacePinPlate(
      'couch',
      point?.disagg && point.prefill > 0 && point.decode > 0
        ? () => {
            const couch = document.createElement('span');
            couch.className = 'lego-movie-prop lego-movie-couch';
            couch.dataset.chartCast = 'double-decker-couch';
            couch.append(movieFigure('emmet'));
            for (const count of [point.prefill, point.decode]) {
              const level = document.createElement('i');
              level.textContent = String(count);
              couch.append(level);
            }
            const { plot } = survey;
            const box = {
              left: Math.max(plot.left, Math.min(point.x + 12, plot.right - 48)),
              top: Math.max(plot.top, Math.min(point.y - 38, plot.bottom - 42)),
              width: 46,
              height: 40,
            };
            place(couch, box);
            stage.layer.append(couch);
            const event = {
              type: 'couch',
              prefill: point.prefill,
              decode: point.decode,
            } as const;
            callbacks.onEvent(event);
            moviePlate(stage, survey, couch, point, event, point.key, priorityCouch);
            expireMovie(stage, event, couch, 5200);
          }
        : undefined,
    );
    if (!point && was) {
      callbacks.onEvent({ type: 'unpin' });
    }
    tilePlates(stage, survey);
  };

  /** A series was switched off: its bricks come down into a pile under the x-axis. */
  const takeApart = (stage: Stage, survey: Survey, line: Line): number => {
    const { plot, axisLabel } = survey;
    const pile = document.createElement('span');
    pile.className = 'lego-cast-pile';
    pile.dataset.series = line.series;
    const count = Math.max(6, Math.min(14, Math.round(line.path.length / 2)));
    const middle = line.path[Math.floor(line.path.length / 2)];
    let heapX = Math.min(plot.right - 40, Math.max(plot.left + 20, middle.x));
    const heapY = plot.bottom + 23;
    if (axisLabel && heapX > axisLabel.left - 30 && heapX < axisLabel.left + axisLabel.width + 30) {
      heapX =
        heapX < axisLabel.left + axisLabel.width / 2
          ? axisLabel.left - 46
          : axisLabel.left + axisLabel.width + 16;
    }
    heapX += (stage.piles.size % 3) * 9;
    for (let index = 0; index < count; index++) {
      const at = line.path[Math.round((index / (count - 1)) * (line.path.length - 1))];
      const brick = document.createElement('i');
      brick.style.setProperty('--lego-cast-color', line.color);
      const row = index % 3;
      const restX = heapX + ((index * 7) % 30) - row * 2;
      const restY = heapY + 8 - row * 5;
      const rest = `translate3d(${Math.round(restX)}px, ${Math.round(restY)}px, 0) rotate(${((index * 47) % 50) - 25}deg)`;
      brick.style.transform = rest;
      pile.append(brick);
      if (!prefersReducedMotion()) {
        brick.animate(
          [
            {
              transform: `translate3d(${Math.round(at.x - 5)}px, ${Math.round(at.y - 3)}px, 0)`,
            },
            {
              transform: `translate3d(${Math.round(at.x - 5)}px, ${Math.round(at.y - 12)}px, 0) rotate(-20deg)`,
              offset: 0.18,
            },
            { transform: rest },
          ],
          {
            duration: 760,
            delay: index * 55,
            easing: 'cubic-bezier(0.5, 0, 0.9, 0.6)',
            fill: 'backwards',
          },
        );
      }
    }
    stage.layer.append(pile);
    stage.piles.get(line.series)?.remove();
    stage.piles.set(line.series, pile);
    // The brick separator pries the line off at its left end.
    const tool = figure(stage, 'separator');
    const { width, height } = sizeOf(stage, 'separator');
    const start = line.path[0];
    place(tool, {
      left: start.x - width * 0.2,
      top: start.y - height * 0.9,
      width,
      height,
    });
    tool.classList.remove('lego-cast-prying');
    void tool.offsetWidth;
    tool.classList.add('lego-cast-prying');
    later(() => dismiss(stage, 'separator'), 1100);
    return count;
  };

  const putBack = (stage: Stage, line: Line) => {
    const pile = stage.piles.get(line.series);
    if (!pile) return;
    stage.piles.delete(line.series);
    if (prefersReducedMotion()) {
      pile.remove();
      return;
    }
    const bricks = [...pile.querySelectorAll<HTMLElement>('i')];
    bricks.forEach((brick, index) => {
      const at =
        line.path[Math.round((index / Math.max(1, bricks.length - 1)) * (line.path.length - 1))];
      brick.animate(
        [
          { transform: brick.style.transform, opacity: 1 },
          {
            transform: `translate3d(${Math.round(at.x - 5)}px, ${Math.round(at.y - 3)}px, 0)`,
            opacity: 1,
            offset: 0.8,
          },
          {
            transform: `translate3d(${Math.round(at.x - 5)}px, ${Math.round(at.y - 3)}px, 0)`,
            opacity: 0,
          },
        ],
        {
          duration: 620,
          delay: index * 40,
          easing: 'ease-out',
          fill: 'forwards',
        },
      );
    });
    later(() => pile.remove(), 620 + bricks.length * 40 + 80);
  };

  /** Series that came or went since the last look, for a chart whose subject is unchanged. */
  const diffSeries = (stage: Stage, survey: Survey) => {
    const now = new Map(survey.lines.map((line) => [line.series, line]));
    const subject = subjectOf(stage.svg);
    const sameChart = subject === stage.subject && performance.now() >= stage.busyUntil;
    stage.subject = subject;
    if (sameChart && stage.series.size > 0 && survey.points.length > 0) {
      const gone = [...stage.series.values()].filter((line) => !now.has(line.series));
      const back = [...now.values()].filter((line) => !stage.series.has(line.series));
      // A legend row can switch one series off or leave only one on: the crew takes apart
      // up to four lines at a time, the rest are simply gone.
      let pieces = 0;
      for (const line of gone.slice(0, 4)) pieces += takeApart(stage, survey, line);
      if (gone.length > 0) callbacks.onEvent({ type: 'series-off', pieces });
      const returned = back.some((line) => stage.piles.has(line.series));
      for (const line of back) putBack(stage, line);
      if (returned) callbacks.onEvent({ type: 'series-on' });
    } else if (!sameChart) {
      for (const pile of stage.piles.values()) pile.remove();
      stage.piles.clear();
    }
    stage.series = now;
  };

  const crownLeader = (stage: Stage) => {
    if (!stage.svg.isConnected || document.hidden) return;
    const survey = read(stage);
    const best = survey && leaderPoint(survey);
    if (!survey || !best) return;
    callbacks.onEvent({
      type: 'crown',
      series: seriesName(best.series),
      count: survey.points.filter((point) => point.series === best.series).length,
    });
    const crown = document.createElement('i');
    crown.className = 'lego-cast-crown';
    crown.style.transform = `translate3d(${Math.round(best.x - 12)}px, ${Math.round(best.y - 30)}px, 0)`;
    stage.layer.querySelector('.lego-cast-crown')?.remove();
    stage.layer.append(crown);
    later(() => crown.remove(), 850);
    presentH100(stage, survey);
  };

  const guest = (
    stage: Stage,
    survey: Survey,
    name: 'cop' | 'oracle' | 'manager' | 'angrykitty',
    x: number,
    y: number,
    width: number,
    height: number,
    tiles: Box[],
    file?: string,
    lifetime?: number,
  ): HTMLElement | undefined => {
    if (document.hidden) return;
    const { plot } = survey;
    const visible = visibleSurvey(stage, survey);
    const guarded = name === 'cop' || name === 'angrykitty';
    const seat =
      freeTile(stage, guarded ? visible : survey, x, y, width, height, tiles) ??
      (name === 'oracle' || guarded
        ? {
            left: Math.min(Math.max(plot.left + 4, x + 6), plot.right - width - 4),
            top: Math.min(Math.max(visible.plot.top + 4, y - height), plot.bottom - height - 4),
            width,
            height,
          }
        : null);
    const element = document.createElement('span');
    element.className = `lego-chart-guest lego-chart-${name}`;
    element.dataset.chartCast = name;
    element.setAttribute('aria-hidden', 'true');
    if (file) {
      const image = new Image();
      image.alt = '';
      image.src = `${IMG}${file}`;
      element.append(image);
    } else element.append(document.createElement('i'));
    if (seat) {
      tiles.push(seat);
      place(element, seat);
      stage.layer.append(element);
    } else {
      element.style.width = `${width}px`;
      element.style.height = `${height}px`;
      element.classList.add('lego-chart-guest-docked');
      const deck = stage.host.closest('figure')?.querySelector('.lego-chart-deck');
      if (!deck) return;
      deck.append(element);
    }
    later(() => element.remove(), lifetime ?? (guarded ? 4400 : name === 'oracle' ? 3300 : 2700));
    return element;
  };

  const visibleSurvey = (stage: Stage, survey: Survey): Survey => {
    const frame = stage.layer.getBoundingClientRect();
    const top = Math.max(survey.plot.top, stickyHeaderBottom() - frame.top + 10);
    const bottom = Math.min(survey.plot.bottom, window.innerHeight - frame.top - 16);
    return bottom - top >= 70 ? { ...survey, plot: { ...survey.plot, top, bottom } } : survey;
  };

  const reading = (
    stage: Stage,
    survey: Survey,
    point: Pt,
    event: Extract<MovieEvent, { type: ReadingKind }>,
    ranks: readonly Pt[] = [],
    comparison: readonly Pt[] = [],
    proof?: ReadingProof,
  ) => {
    if (document.hidden || !stage.svg.isConnected) return;
    const previousReading = stage.captionLayer.querySelector<HTMLElement>('.lego-reading-front');
    const sameKind = stage.plates.get(event.type);
    const sameKindUntil =
      sameKind?.shownAt !== undefined && RESTORED_PLOT_PLATES.has(event.type)
        ? sameKind.shownAt + PLOT_READING_MS
        : 0;
    const remaining =
      Math.max(Number(previousReading?.dataset.legoReadingUntil ?? 0), sameKindUntil) -
      performance.now();
    if (remaining > 0) {
      const { viewKey, pinKey } = stage;
      later(() => {
        if (stage.viewKey === viewKey && stage.pinKey === pinKey)
          reading(stage, survey, point, event, ranks, comparison, proof);
      }, Math.ceil(remaining));
      return;
    }
    const [file, artWidth, artHeight] = READING_ART[event.type];
    const artwork =
      event.type === 'cop-leader-flip' && event.face === 'bad' ? 'cop-stern.webp' : file;
    const compactPodium = event.type === 'trophy-podium' && window.innerWidth < 640;
    const compactPants = event.type === 'missing-pants' && window.innerWidth < 640;
    const width = compactPodium ? 26 : compactPants ? 39 : artWidth;
    const baseHeight = compactPodium ? 36 : compactPants ? 68 : artHeight;
    const studs = event.type === 'stud-stack' ? Number(event.studs) : 0;
    const height = studs ? baseHeight + Math.ceil(studs * 5) : baseHeight;
    const visible = visibleSurvey(stage, survey);
    const { plot } = visible;
    if (plot.right - plot.left < width + 8 || plot.bottom - plot.top < height + 8) return;
    const fallback = {
      left: Math.max(plot.left + 4, Math.min(plot.right - width - 4, point.x + 12)),
      top: Math.max(plot.top + 4, Math.min(plot.bottom - height - 4, point.y + 12)),
      width,
      height,
    };
    const abovePoint = point.y - height - 7;
    const podiumSlots = new Map<string, Box>();
    if (event.type === 'trophy-podium') {
      const placements = [point, ...ranks];
      const captions = captionBoxes(stage);
      const frame = stage.layer.getBoundingClientRect();
      for (const control of stage.svg.querySelectorAll(
        '.known-issue-annotation, .known-issue-dismiss',
      )) {
        if (!live(control)) continue;
        const rect = control.getBoundingClientRect();
        captions.push({
          left: rect.left - frame.left,
          top: rect.top - frame.top,
          width: rect.width,
          height: rect.height,
        });
      }
      const markers = placements.map(({ x, y }) => ({
        left: x - 6,
        top: y - 6,
        width: 12,
        height: 12,
      }));
      for (const { x, y, key } of placements) {
        const options: Box[] = [
          [x - width / 2, y - height - 7],
          [x - width / 2, y + 7],
          [x + 7, y - height / 2],
          [x - width - 7, y - height / 2],
          [x + 7, y - height - 7],
          [x - width - 7, y - height - 7],
          [x + 7, y + 7],
          [x - width - 7, y + 7],
        ].map(([left, top]) => ({ left, top, width, height }));
        const safe = options.filter(
          (box) =>
            !markers.some((marker) => overlaps(box, marker)) &&
            !captions.some((caption) => overlaps(box, caption)),
        );
        const choice = safe.find(
          (box) =>
            box.left >= plot.left &&
            box.left + width <= plot.right &&
            box.top >= plot.top &&
            box.top + height <= plot.bottom &&
            ![...podiumSlots.values()].some((placed) => overlaps(box, placed)),
        );
        podiumSlots.set(key, choice ?? safe[0] ?? options[0]);
      }
    }
    const pinClearance =
      event.type === 'lloyd-spinjitzu' || CONTROL_MOMENTS.has(event.type)
        ? [{ left: point.x - 25, top: point.y - 25, width: 50, height: 50 }]
        : [];
    const pantsSeat = () => {
      const frame = stage.layer.getBoundingClientRect();
      const occupied = [
        ...captionBoxes(stage),
        ...[...stage.figures.values()].filter(live).map((element) => {
          const rect = element.getBoundingClientRect();
          return {
            left: rect.left - frame.left,
            top: rect.top - frame.top,
            width: rect.width,
            height: rect.height,
          };
        }),
      ];
      const seats: Box[] = [];
      for (const dy of [-height - 5, 5, -height / 2]) {
        for (const dx of [8, -width - 8, -width / 2, 24, -width - 24]) {
          seats.push({
            left: Math.max(plot.left + 4, Math.min(plot.right - width - 4, point.x + dx)),
            top: Math.max(plot.top + 4, Math.min(plot.bottom - height - 4, point.y + dy)),
            width,
            height,
          });
        }
      }
      return seats.find((seat) => !occupied.some((box) => overlaps(seat, box))) ?? seats[0];
    };
    const controlSeat = () => {
      const buttons = rulerControls(stage);
      return (
        freeTile(stage, visible, point.x, point.y, width, height, [...pinClearance, ...buttons]) ??
        freeTile(
          stage,
          { ...visible, labels: [], points: [] },
          point.x,
          point.y,
          width,
          height,
          buttons,
        )
      );
    };
    const leaderSeat = () => {
      const top = abovePoint < plot.top + 2 ? point.y + 7 : abovePoint;
      return {
        ...fallback,
        left: Math.max(plot.left + 2, Math.min(plot.right - width - 2, point.x - width / 2)),
        // The stock phone details panel can scroll the winning point behind
        // the header. Keep the display anchored horizontally and within the
        // visible plot instead of drawing part of the photo behind the header.
        top:
          event.type === 'awesome-leader' && plot.right - plot.left < 400
            ? Math.max(plot.top + 4, Math.min(plot.bottom - height - 4, top))
            : top,
      };
    };
    const seat = CONTROL_MOMENTS.has(event.type)
      ? controlSeat()
      : event.type === 'cheese-slope' || event.type === 'trench-run'
        ? {
            ...fallback,
            left: Math.max(
              survey.plot.left,
              Math.min(survey.plot.right - width, point.x - width / 2),
            ),
            top: Math.max(
              survey.plot.top,
              Math.min(survey.plot.bottom - height, point.y - height / 2),
            ),
          }
        : event.type === 'trophy-podium'
          ? (podiumSlots.get(point.key) ?? {
              ...fallback,
              left: point.x - width / 2,
              top: abovePoint,
            })
          : event.type === 'duplo-arrival' || event.type === 'awesome-leader'
            ? leaderSeat()
            : event.type === 'classic-space'
              ? {
                  ...fallback,
                  left: Math.max(plot.left, Math.min(plot.right - width, point.x - width / 2)),
                  top: Math.max(plot.top, Math.min(plot.bottom - height, point.y - height + 3)),
                }
              : event.type === 'missing-pants'
                ? pantsSeat()
                : (freeTile(stage, visible, point.x, point.y, width, height, pinClearance) ??
                  fallback);
    if (!seat) return;
    const prop = document.createElement('span');
    prop.className = 'lego-movie-prop lego-chart-reading-prop';
    prop.dataset.legoReading = event.type;
    prop.dataset.point = point.key;
    if (event.type === 'missing-pants' || event.type === 'classic-space') {
      prop.dataset.anchorX = String(point.x);
      prop.dataset.anchorY = String(point.y);
    }
    const image = new Image();
    image.src = `${IMG}${artwork}`;
    image.alt = '';
    image.draggable = false;
    prop.append(image);
    if (event.type === 'cop-leader-flip' && !prefersReducedMotion()) {
      const previousFace = new Image();
      previousFace.src = `${IMG}${event.face === 'bad' ? 'cop-happy.webp' : 'cop-stern.webp'}`;
      previousFace.alt = '';
      previousFace.draggable = false;
      previousFace.className = 'lego-cop-leader-previous';
      image.className = 'lego-cop-leader-next';
      prop.prepend(previousFace);
    }
    if (event.type === 'closest-series') {
      prop.dataset.legoSeparator = JSON.stringify({
        firstKey: point.key,
        secondKey: ranks[0]?.key,
        first: event.first,
        second: event.second,
        firstValue: point.value,
        secondValue: ranks[0]?.value,
        x: Number(field(point.datum, 'x')),
        secondX: Number(field(ranks[0]?.datum, 'x')),
        unit: event.unit,
        xUnit: event.xUnit,
      });
    }
    if (event.type === 'closest-series' || event.type === 'missing-pants') {
      for (const mark of [point, ...ranks]) {
        const x = Math.max(seat.left, Math.min(mark.x, seat.left + seat.width));
        const y = Math.max(seat.top, Math.min(mark.y, seat.top + seat.height));
        const dx = mark.x - x;
        const dy = mark.y - y;
        const tether = document.createElement('i');
        tether.className = 'lego-podium-tether';
        tether.style.width = `${Math.hypot(dx, dy)}px`;
        tether.style.left = `${x - seat.left}px`;
        tether.style.top = `${y - seat.top}px`;
        tether.style.rotate = `${Math.atan2(dy, dx)}rad`;
        prop.append(tether);
      }
    }
    if (event.type === 'technic-ratio') {
      const small = new Image();
      small.src = `${IMG}technic-gear-small.webp`;
      small.alt = '';
      small.draggable = false;
      small.className = 'lego-technic-pinion';
      prop.classList.add('lego-technic-pair');
      prop.append(small);
    }
    if (event.type === 'head-swap' && ranks[0]) {
      const previous = ranks[0];
      image.remove();
      const priorSeat = freeTile(stage, visible, previous.x, previous.y, width, height, [seat]) ?? {
        ...seat,
        left: Math.max(plot.left, Math.min(plot.right - width, previous.x - width / 2)),
        top: Math.max(plot.top, Math.min(plot.bottom - height, previous.y - height - 7)),
      };
      const otherSeat =
        overlaps(priorSeat, seat) && plot.right - plot.left >= width * 2 + 4
          ? {
              ...priorSeat,
              left: seat.left + (seat.left - plot.left >= width + 4 ? -1 : 1) * (width + 4),
            }
          : priorSeat;
      const swappedFigure = (box: Box, mark: Pt, body: string, head: string) => {
        const swapped = document.createElement('span');
        swapped.className = 'lego-swap-figure';
        swapped.dataset.point = mark.key;
        swapped.style.left = `${box.left - seat.left}px`;
        swapped.style.top = `${box.top - seat.top}px`;
        for (const [part, art] of [
          ['body', body],
          ['head', head],
        ]) {
          const photo = new Image();
          photo.className = `lego-swap-${part}`;
          photo.src = `${IMG}${art}.webp`;
          photo.alt = '';
          photo.draggable = false;
          swapped.append(photo);
        }
        const dx = mark.x - box.left - width / 2;
        const dy = mark.y - box.top - height;
        const tether = document.createElement('i');
        tether.className = 'lego-podium-tether';
        tether.style.width = `${Math.max(0, Math.hypot(dx, dy) - 4)}px`;
        tether.style.left = '50%';
        tether.style.top = '100%';
        tether.style.rotate = `${Math.atan2(dy, dx)}rad`;
        swapped.append(tether);
        prop.append(swapped);
      };
      swappedFigure(otherSeat, previous, 'emmet', 'badcop');
      swappedFigure(seat, point, 'badcop', 'emmet');
    }
    if (event.type === 'stud-stack') {
      prop.dataset.studs = String(studs);
      const tower = document.createElement('i');
      tower.className = 'lego-measured-stack';
      tower.style.blockSize = `${studs * 5}px`;
      tower.style.backgroundSize = '100% 5px';
      prop.prepend(tower);
    }
    if (event.type === 'instruction-steps') {
      for (const [index, marker] of [point, ...ranks].entries()) {
        const step = document.createElement('i');
        step.className = 'lego-instruction-step';
        step.dataset.point = marker.key;
        step.textContent = formatNumber(index + 1);
        step.style.left = `${Math.max(plot.left, Math.min(plot.right - 22, marker.x + 8)) - seat.left}px`;
        step.style.top = `${Math.max(plot.top, Math.min(plot.bottom - 22, marker.y - 25)) - seat.top}px`;
        prop.append(step);
      }
    }
    if (event.type === 'trophy-podium') {
      prop.dataset.legoPodium = '';
      const podium = document.createElement('i');
      podium.className = 'lego-podium-places';
      podium.dataset.rank = '1';
      podium.textContent = '1';
      prop.prepend(podium);
      const tether = (container: HTMLElement, box: Box, mark: Pt) => {
        const edgeX = Math.max(box.left, Math.min(mark.x, box.left + box.width));
        const edgeY = Math.max(box.top, Math.min(mark.y, box.top + box.height));
        const dx = mark.x - edgeX;
        const dy = mark.y - edgeY;
        const line = document.createElement('i');
        line.className = 'lego-podium-tether';
        line.style.width = `${Math.max(0, Math.hypot(dx, dy) - 4)}px`;
        line.style.left = `${edgeX - box.left}px`;
        line.style.top = `${edgeY - box.top}px`;
        line.style.rotate = `${Math.atan2(dy, dx)}rad`;
        container.append(line);
      };
      tether(prop, seat, point);
      ranks.forEach((ranked, i) => {
        const medal = document.createElement('span');
        medal.className = 'lego-podium-medal';
        medal.dataset.point = ranked.key;
        const box = podiumSlots.get(ranked.key) ?? {
          ...seat,
          left: seat.left + ranked.x - point.x,
          top: seat.top + ranked.y - point.y,
        };
        medal.style.left = `${Math.round(box.left - seat.left)}px`;
        medal.style.top = `${Math.round(box.top - seat.top)}px`;
        const step = podium.cloneNode() as HTMLElement;
        step.textContent = String(i + 2);
        step.dataset.rank = step.textContent;
        medal.append(step, image.cloneNode());
        tether(medal, box, ranked);
        prop.append(medal);
      });
    }
    stage.layer.querySelector(`[data-lego-reading="${event.type}"]`)?.remove();
    stage.captionLayer.querySelector(`[data-lego-reading="${event.type}"]`)?.remove();
    const prior = stage.captionLayer.querySelector('.lego-reading-front');
    prior?.classList.replace('lego-reading-front', 'lego-reading-retired');
    if (featured?.prop === prior && !featuresReading(event.type, survey.plot)) {
      featured = null;
      callbacks.onEvent({ type: 'moment-front', topic: null });
    }
    prop.classList.add('lego-reading-front');
    // Leave time to read the full numeric caption after the photo has
    // finished painting. The wide swap also names both series and both
    // endpoints, and the wide DUPLO return shares its turn with a queued podium.
    // A different pin or view still retires stale readings.
    const readingTurn =
      event.type === 'the-special' || event.type === 'sku-shelf'
        ? PLOT_READING_MS
        : event.type === 'awesome-leader'
          ? 3900
          : event.type === 'missing-pants'
            ? 2700
            : event.type === 'head-swap' && plot.right - plot.left >= 400
              ? WIDE_SWAP_READING_MS
              : PAIRED_FRONT_PLATES.has(event.type) ||
                  (event.type === 'duplo-arrival' && plot.right - plot.left >= 400)
                ? PAIRED_READING_MS
                : 1350;
    prop.dataset.legoReadingUntil = String(performance.now() + readingTurn);
    stage.captionLayer.append(prop);
    place(prop, seat);
    moviePlate(
      stage,
      survey,
      prop,
      point,
      event,
      // Aggregate readings retain their placement anchor when a marker is dimmed
      // by the pointer. A real chart-view change still retires them.
      [
        'kragle-series-off',
        'duplo-arrival',
        'missing-pants',
        'closest-series',
        'trench-run',
        'instruction-steps',
        'falcon-payload',
        'starting-grid',
        'sorting-tray',
      ].includes(event.type)
        ? undefined
        : point.key,
      (event.type === 'the-special' ||
        event.type === 'closest-series' ||
        event.type === 'duplo-arrival' ||
        (event.type === 'trophy-podium' && h100Solo(survey)) ||
        event.type === 'spaceship-slope') &&
        plot.right - plot.left < 400,
    );
    const numbers = proof ?? readingNumbers(stage, survey, point, event.type, ranks, comparison);
    if (numbers) {
      watchReading({
        prop,
        layer: stage.layer,
        plot: survey.plot,
        images: event.type === 'head-swap' ? [...prop.querySelectorAll('img')] : [image],
        caption: () => {
          const plate = stage.plates.get(event.type);
          if (plate?.prop !== prop) return null;
          if (plate.label.isConnected) return plate.label;
          const rail = stage.host.closest('figure')?.querySelector(':scope > .lego-caption-rail');
          if (!rail) return null;
          return (
            rail.querySelector<HTMLElement>(
              `[data-lego-topic="cast-${event.type}"]:not([data-lego-caption-retiring])`,
            ) ?? null
          );
        },
        recomputed: numbers.values,
        operands: numbers.operands,
        headerBottom: stickyHeaderBottom,
      });
    }
    if (!prefersReducedMotion() && event.type === 'city-race') {
      image.animate(
        [
          {
            transform: 'translateX(-20px) rotate(-10deg)',
          },
          { transform: 'none' },
        ],
        { duration: 460, easing: 'cubic-bezier(.2,.75,.3,1)' },
      );
    }
    callbacks.onEvent({
      type: 'reading-cue',
      kind: event.type,
      current: () => prop.isConnected && !document.hidden,
    });
    expireMovie(stage, event, prop, 9000);
  };

  const pinReading = (stage: Stage, point: Pt) => {
    let stockPin: unknown;
    chartExportSources.get(stage.svg)?.((_props, _scales, pinned) => {
      stockPin = pinned;
    });
    if (!stockPin || stockPin !== point.datum) return;
    const survey = read(stage);
    const pinned = survey?.points.find(({ datum }) => datum === stockPin);
    if (!survey || !pinned) return;
    synchronizeView(stage, survey);
    const active = selectedMetricKey();
    const metric = chartYMetric(stage.svg);
    const previous =
      stage.lastStockPin?.view === stage.viewKey && stage.lastStockPin.key !== pinned.key
        ? survey.points.find(({ key }) => key === stage.lastStockPin?.key)
        : undefined;
    const view = stage.viewKey;
    stage.lastStockPin = { key: pinned.key, view };
    const pending: { present: (current: Survey, anchor: Pt) => void; delay: number }[] = [];
    const livePin = (present: (current: Survey, anchor: Pt) => void, delay: number) =>
      pending.push({ present, delay });
    const before = stage.pinHistory.size;
    stage.pinHistory.add(pinned.key);
    if (before === 5 && stage.pinHistory.size === 6)
      livePin(
        (current, anchor) =>
          reading(stage, current, anchor, {
            type: 'six-bricks',
            count: formatNumber(stage.pinHistory.size),
            combinations: formatNumber(915103765),
          }),
        3450,
      );
    const { polarity } = METRIC_REGISTRY[active];
    const leader =
      Number.isFinite(pinned.value) &&
      polarity &&
      survey.points.every(
        ({ value }) =>
          !Number.isFinite(value) ||
          (polarity === 'lower' ? pinned.value <= value : pinned.value >= value),
      );
    const points = survey.points.filter(({ value }) => Number.isFinite(value));
    const xAxis = stage.svg.querySelector('.x-axis-label')?.textContent ?? '';
    const intvty = /interactivity|交互/u.test(xAxis.toLowerCase());
    const xValue = (run: Pt) => Number(field(run.datum, 'x'));
    const finiteX = points.map(xValue).filter(Number.isFinite);
    const bestX = intvty ? Math.max(...finiteX) : Math.min(...finiteX);
    const allPoints = (read(stage, true) ?? survey).points.filter(({ value }) =>
      Number.isFinite(value),
    );
    const winningValue = Math[polarity === 'lower' ? 'min' : 'max'](
      ...allPoints.map(({ value }) => value),
    );
    const winners = allPoints.filter(({ value }) => value === winningValue);
    const special = Boolean(polarity && winners.length === 1 && winners[0].key === pinned.key);
    const pointValue = (run: Pt) =>
      [metric.format(run.value), metric.unit].filter(Boolean).join(' ');
    if (special) {
      livePin(
        (current, anchor) =>
          reading(stage, read(stage, true) ?? current, anchor, {
            type: 'the-special',
            series: pointMetric(stage, anchor).series,
            x: formatHoverValue(xValue(anchor)),
            axis: xAxis,
            metric: metric.name,
            value: pointValue(anchor),
          }),
        1200,
      );
    }
    const threshold = points
      .filter(({ value }) => value >= 10000)
      .sort((a, b) => a.value - b.value || a.key.localeCompare(b.key))[0];
    if (threshold?.key === pinned.key) {
      livePin(
        (current, anchor) =>
          reading(stage, current, anchor, {
            type: 'ideas-supporters',
            series: pointMetric(stage, anchor).series,
            metric: metric.name,
            milestone: [metric.format(10000).replace(/\.0(?=[kK]$)/u, ''), metric.unit]
              .filter(Boolean)
              .join(' '),
            value: pointValue(anchor),
          }),
        3330,
      );
    }
    if (intvty && xValue(pinned) === bestX) {
      livePin(
        (current, anchor) =>
          reading(stage, current, anchor, {
            type: 'lloyd-spinjitzu',
            series: pointMetric(stage, anchor).series,
            speed: formatHoverValue(bestX),
          }),
        2750,
      );
    }
    if (previous && Number.isFinite(previous.value) && Number.isFinite(pinned.value)) {
      livePin((current, anchor) => {
        const from = current.points.find(({ key }) => key === previous.key);
        if (!from) return;
        const delta = anchor.value - from.value;
        reading(
          stage,
          current,
          anchor,
          {
            type: 'head-swap',
            from: pointMetric(stage, from).series,
            to: pointMetric(stage, anchor).series,
            endpoints: [from.label, anchor.label].join('→'),
            metric: metric.name,
            change: [`${delta > 0 ? '+' : ''}${metric.format(delta)}`, metric.unit]
              .filter(Boolean)
              .join(' '),
            delta,
          },
          [from],
        );
      }, 2100);
    } else if (leader || pinned.actualDate) {
      livePin((current, anchor) => {
        if (leader) {
          reading(stage, current, anchor, {
            type: 'awesome-leader',
            series: pointMetric(stage, anchor).series,
            metric: metric.name,
            value: [metric.format(anchor.value), metric.unit].filter(Boolean).join(' '),
          });
        } else {
          const date = anchor.actualDate.slice(0, 10);
          const utc = new Date(`${date}T00:00:00Z`);
          if (!Number.isFinite(utc.getTime())) return;
          reading(stage, current, anchor, {
            type: 'taco-countdown',
            series: pointMetric(stage, anchor).series,
            date,
            days: formatNumber((9 - utc.getUTCDay()) % 7),
          });
        }
      }, 2100);
    }
    if (Number.isInteger(pinned.chips) && pinned.chips > 0) {
      livePin((current, anchor) => {
        const unit = 8 * Math.max(1, Math.ceil(anchor.chips / 96));
        const studs = anchor.chips / unit;
        reading(stage, current, anchor, {
          type: 'stud-stack',
          series: pointMetric(stage, anchor).series,
          chips: formatNumber(anchor.chips),
          unit: formatNumber(unit),
          height: Number.isInteger(studs) ? formatNumber(studs) : formatHoverValue(studs),
          heightUnit: studs === 1 ? 'stud' : 'studs',
          studs,
        });
      }, 5950);
    }
    // A unique winner can earn several readings from one input. Preserve the
    // immediate cue and leave time for each of the subsequent readings.
    let nextReading = 0;
    const queueReading = (present: (current: Survey, anchor: Pt) => void, due: number) => {
      later(() => {
        if (stage.pinKey !== pinned.key || stage.viewKey !== view) return;
        const current = read(stage);
        const anchor = current?.points.find(({ datum }) => datum === stockPin);
        if (current && anchor) present(current, anchor);
      }, due);
    };
    for (const { present, delay } of pending.toSorted((a, b) => a.delay - b.delay)) {
      const due = special ? Math.max(nextReading, delay) : delay;
      nextReading = due + 1500;
      queueReading(present, due);
    }
    const family = costMetricFamily(active);
    const tier = metricCostTier(active);
    if (family && tier) {
      const costFamily =
        family === 'tokensPerDollar'
          ? 'cost'
          : family === 'outputTokensPerDollar'
            ? 'costOutput'
            : family === 'inputTokensPerDollar'
              ? 'costInput'
              : family;
      const cost = metricForCostTier(costFamily, tier);
      if (cost) {
        const value = cost === active ? pinned.value : datumMetric(pinned.datum, cost);
        if (Number.isFinite(value) && value >= 0) {
          const definition = METRIC_REGISTRY[cost];
          reading(stage, survey, pinned, {
            type: 'stud-price-tag',
            metric: readingLocale() === 'zh' ? definition.titleZh : definition.title,
            currency: '$',
            price: formatHoverValue(value, `y_${cost}`),
            basis: costTierOptionLabel(tier, readingLocale()),
          });
        }
      }
      return;
    }
    const chipAxis =
      active === 'tpPerGpu' || active === 'outputTputPerGpu' || active === 'inputTputPerGpu';
    const perChip = (candidate: Pt) =>
      chipAxis ? candidate.value : datumMetric(candidate.datum, 'tpPerGpu');
    const own = perChip(pinned);
    const throughputLeader = survey.points.reduce<Pt | null>((best, candidate) => {
      const value = perChip(candidate);
      return value > 0 && (!best || value > perChip(best)) ? candidate : best;
    }, null);
    if (!throughputLeader || !Number.isFinite(own) || own < 0) return;
    const top = perChip(throughputLeader);
    reading(stage, survey, pinned, {
      type: 'technic-ratio',
      own: formatHoverValue(own, chipAxis ? `y_${active}` : 'y_tpPerGpu'),
      top: formatHoverValue(top, chipAxis ? `y_${active}` : 'y_tpPerGpu'),
      ratio: (own / top).toPrecision(3),
    });
  };

  const firstTry = (stage: Stage, survey: Survey, legendId: string) => {
    const hardware = survey.points[0]?.hardware;
    if (
      !hardware ||
      !(legendId === `checkbox-${hardware}` || legendId.endsWith(`-${hardware}`)) ||
      survey.points.some((point) => point.hardware !== hardware)
    )
      return;
    const metric = chartYMetric(stage.svg);
    const { polarity }: MetricDefinition = METRIC_REGISTRY[selectedMetricKey()];
    if (!metric.name || !polarity) return;
    const [best] = survey.points
      .filter(({ value }) => Number.isFinite(value))
      .sort(
        (a, b) =>
          (polarity === 'lower' ? a.value - b.value : b.value - a.value) ||
          a.key.localeCompare(b.key),
      );
    if (!best) return;
    reading(stage, survey, best, {
      type: 'batman-first-try',
      series: pointMetric(stage, best).series,
      metric: metric.name,
      value: [pointMetric(stage, best).value, metric.unit].filter(Boolean).join(' '),
    });
  };

  const haul = (stage: Stage, survey: Survey) => {
    const plotted = read(stage, true) ?? survey;
    const heaviest = plotted.points.reduce<Pt | null>(
      (best, point) => (point.chips > (best?.chips ?? 0) ? point : best),
      null,
    );
    if (heaviest) {
      const tied = [
        ...new Set(
          plotted.points
            .filter((point) => point.chips === heaviest.chips)
            .map((point) => seriesName(point.series)),
        ),
      ];
      reading(stage, plotted, heaviest, {
        type: 'metalbeard-haul',
        series: tied.join(' / '),
        tie: tied.length > 1 ? (readingLocale() === 'zh' ? '（并列）' : ' (tie)') : '',
        chips: heaviest.chips,
      });
    }
  };

  const podium = (stage: Stage, survey: Survey) => {
    const metric = chartYMetric(stage.svg);
    if (!metric.name) return;
    const [one, two, three] = survey.points
      .filter(({ value }) => Number.isFinite(value))
      .sort((a, b) => b.value - a.value);
    if (one && two && three)
      reading(
        stage,
        survey,
        one,
        {
          type: 'trophy-podium',
          metric: metric.name,
          first: `${seriesName(one.series)} ${pointMetric(stage, one).value}`,
          second: `${seriesName(two.series)} ${pointMetric(stage, two).value}`,
          third: `${seriesName(three.series)} ${pointMetric(stage, three).value}`,
        },
        [two, three],
      );
  };

  // Stock controls can update the scales and the canvas in different frames. Read only
  // after those updates, and synchronize before mounting the data-bound prop.
  const settledReading = (
    stage: Stage,
    show: (stage: Stage, survey: Survey) => void,
    delay = 450,
  ) => {
    later(() => {
      const active = stage.svg.isConnected
        ? stage
        : [...stages.values()].find((entry) => entry.svg.isConnected && entry.hadPoints);
      const current = active ? read(active) : null;
      if (!active || !current?.points.length) return;
      synchronizeView(active, current);
      show(active, current);
    }, delay);
  };

  const activeStage = () =>
    [...stages.values()].find((entry) => entry.svg.isConnected && entry.hadPoints);

  const afterControl = (present: (stage: Stage, survey: Survey) => void, dialog?: string) => {
    const request = ++readingControlRequest;
    const until = performance.now() + 15_000;
    let lastView: string | undefined;
    const probe = () => {
      if (request !== readingControlRequest || document.hidden) return;
      const current = activeStage();
      const modal = dialog && document.querySelector(dialog);
      if (!current || (modal && live(modal))) {
        if (performance.now() < until) later(probe, 180);
        return;
      }
      const survey = read(current, true);
      if (!survey?.points.length) {
        if (performance.now() < until) later(probe, 180);
        return;
      }
      const view = readingViewKey(current, survey);
      if (view !== lastView) {
        lastView = view;
        if (performance.now() < until) later(probe, 180);
        return;
      }
      synchronizeView(current, read(current) ?? survey);
      present(current, survey);
    };
    later(probe, 725);
  };

  const watchStockRuler = (stage: Stage) => {
    later(() => {
      if (!stage.svg.isConnected || document.hidden) return;
      const group = [...stage.svg.querySelectorAll<SVGGElement>('g.perf-ruler')].at(-1);
      const line = group?.querySelector<SVGLineElement>('.pr-line');
      const displayed = group?.querySelector('.pr-text-ratio')?.textContent?.trim();
      if (!group || !line || !displayed) return;
      const id = Number(field(field(group, '__data__'), 'id'));
      if (!Number.isFinite(id) || seenRulers.get(stage.svg)?.has(id)) return;
      let rawY: number[] = [];
      chartExportSources.get(stage.svg)?.((_props, { yScale }) => {
        if (!('invert' in yScale)) return;
        const invert = yScale.invert as (pixel: number) => number;
        rawY = [Number(invert(line.y1.baseVal.value)), Number(invert(line.y2.baseVal.value))];
      });
      if (rawY.length !== 2 || rawY.some((entry) => !Number.isFinite(entry) || entry <= 0)) return;
      const quotient = rawY[0] / rawY[1];
      const ratio = formatPerfRatio(quotient < 1 ? 1 / quotient : quotient);
      if (ratio !== displayed) return;
      const current = read(stage, true);
      const ruler = line.getBoundingClientRect();
      const frame = stage.layer.getBoundingClientRect();
      const x = ruler.left - frame.left;
      const y = ruler.bottom - frame.top;
      const anchor = current?.points.toSorted(
        (a, b) => Math.hypot(a.x - x, a.y - y) - Math.hypot(b.x - x, b.y - y),
      )[0];
      if (!current || !anchor) return;
      const seen = seenRulers.get(stage.svg) ?? new Set<number>();
      seen.add(id);
      seenRulers.set(stage.svg, seen);
      const value = ratio.replace(/x$/u, '×');
      reading(stage, current, anchor, { type: 'stud-ruler', ratio: value }, [], [], {
        values: {
          ratio: `${formatPerfRatio(Math.max(...rawY) / Math.min(...rawY)).slice(0, -1)}×`,
        },
        operands: { ruler: id, y: rawY, xScreen: ruler.left, stockLabel: displayed },
      });
    }, 420);
  };

  const watchStockReadingControls = (target: Element, stage: Stage | null | undefined) => {
    if (stage && target.closest('.perf-ruler-hit')) watchStockRuler(stage);

    if (target.closest('[data-testid="inference-chart-view-btn"]:not([aria-pressed="true"])')) {
      // The capture-phase click runs before stock Chart removes the results table.
      // Ignore other tables embedded in the figure, including pricing.
      const table = target
        .closest('[data-testid="chart-figure"]')
        ?.querySelector('[data-testid="inference-results-table"]');
      const rows = table
        ? [...table.querySelectorAll('tbody > tr')].map((row) => row.textContent?.trim() ?? '')
        : [];
      if (rows?.length)
        afterControl((current, survey) => {
          const anchor = leaderPoint(survey);
          if (!anchor) return;
          const keys = survey.points.map(({ key }) => key);
          reading(
            current,
            survey,
            anchor,
            {
              type: 'starting-grid',
              rows: formatNumber(rows.length),
              points: formatNumber(survey.points.length),
            },
            [],
            [],
            {
              values: {
                rows: formatNumber(rows.reduce((total) => total + 1, 0)),
                points: formatNumber(new Set(keys).size),
              },
              operands: { tableRows: rows, plottedKeys: keys },
            },
          );
        });
    }

    const button = target.closest<HTMLElement>(
      '[data-testid="quick-filter-best-per-sku"], [data-testid^="quick-filter-vendor-"][aria-pressed]',
    );
    if (button) {
      const current = activeStage();
      const before = current && read(current, true);
      if (!before?.points.length) return;
      const isSku = button.dataset.testid === 'quick-filter-best-per-sku';
      if (button.getAttribute(isSku ? 'aria-checked' : 'aria-pressed') !== 'false') return;
      const vendor = button.textContent?.trim() ?? '';
      afterControl((active, survey) => {
        const anchor = leaderPoint(survey);
        if (!anchor) return;
        const keys = survey.points.map(({ key }) => key);
        if (isSku) {
          const plottedHardware = survey.points
            .filter(({ hardware }) => hardware)
            .map(({ datum, hardware }) => ({
              hw: text(field(datum, 'hw')) as Parameters<typeof baseSku>[0]['hw'],
              hwKey: hardware as Parameters<typeof baseSku>[0]['hwKey'],
            }));
          const count = new Set(plottedHardware.map(baseSku)).size;
          if (!count || keys.length >= before.points.length) return;
          reading(
            active,
            survey,
            anchor,
            {
              type: 'sku-shelf',
              count: formatNumber(count),
              points: formatNumber(keys.length),
            },
            [],
            [],
            {
              values: {
                count: formatNumber(count),
                points: formatNumber(new Set(keys).size),
              },
              operands: { hardware: plottedHardware, plottedKeys: keys },
            },
          );
        } else {
          const beforeKeys = before.points.map(({ key }) => key);
          if (beforeKeys.length === keys.length && keys.every((key) => beforeKeys.includes(key)))
            return;
          reading(
            active,
            survey,
            anchor,
            {
              type: 'newsroom-filter',
              vendor,
              before: formatNumber(before.points.length),
              after: formatNumber(survey.points.length),
            },
            [],
            [],
            {
              values: {
                before: formatNumber(new Set(beforeKeys).size),
                after: formatNumber(new Set(keys).size),
              },
              operands: { vendor, before: beforeKeys, after: keys },
            },
          );
        }
      }, '[data-testid="quick-filters-dialog"]');
    }

    const option = target.closest<HTMLElement>('[data-slot="select-item"][data-value^="y_"]');
    if (!option) return;
    const current = activeStage();
    const before = current && read(current, true);
    if (!current || !before?.points.length) return;
    const wanted = option.dataset.value;
    const costChoice = option.matches(
      '[data-testid^="cost-tier-"]:not([data-testid^="cost-tier-locked-"])',
    );
    const selector = costChoice
      ? '[data-testid="cost-tier-selector"]'
      : '[data-testid="yaxis-metric-selector"]';
    const was = selectedMetricKey(selector);
    const beforeMetric = chartYMetric(current.svg, `y_${was}`);
    const old = metricLeader(before, was);
    if (!wanted || `y_${was}` === wanted) return;
    afterControl((active, survey) => {
      const now = selectedMetricKey(selector);
      if (`y_${now}` !== wanted || was === now) return;
      if (!costChoice) newLeader(active, survey);
      const previousPoints = new Map(before.points.map((point) => [point.key, point]));
      const next = metricLeader(
        costChoice
          ? {
              ...survey,
              points: survey.points.filter(({ key }) =>
                Number.isFinite(previousPoints.get(key)?.value),
              ),
            }
          : survey,
        now,
      );
      if (!next) return;
      const currentMetric = chartYMetric(active.svg, wanted);
      if (costChoice) {
        const wasTier = metricCostTier(was);
        const nowTier = metricCostTier(now);
        const previous = previousPoints.get(next.key);
        if (!wasTier || !nowTier || !previous) return;
        reading(
          active,
          survey,
          next,
          {
            type: 'cloud-cost-tier',
            beforeTier: costTierOptionLabel(wasTier, readingLocale()),
            afterTier: costTierOptionLabel(nowTier, readingLocale()),
            series: seriesName(next.series),
            before: withUnit(beforeMetric.format(previous.value), beforeMetric.unit),
            after: withUnit(currentMetric.format(next.value), currentMetric.unit),
          },
          [],
          [],
          {
            values: {
              before: formatHoverValue(previous.value, `y_${was}`),
              after: formatHoverValue(next.value, wanted),
            },
            operands: {
              point: next.key,
              beforeMetric: was,
              afterMetric: now,
              before: previous.value,
              after: next.value,
            },
          },
        );
      } else if (old && old.series !== next.series) {
        reading(
          active,
          survey,
          next,
          {
            type: 'cop-leader-flip',
            face: costMetricFamily(now) ? 'bad' : 'good',
            beforeSeries: seriesName(old.series),
            afterSeries: seriesName(next.series),
            value: withUnit(currentMetric.format(next.value), currentMetric.unit),
          },
          [],
          [],
          {
            values: { value: formatHoverValue(next.value, wanted) },
            operands: {
              before: { key: old.key, value: old.value, metric: was },
              after: { key: next.key, value: next.value, metric: now },
            },
          },
        );
      }
    });
  };

  const watchArrival = (
    stage: Stage,
    prior: NonNullable<Stage['legendWatch']>,
    fromSoloSelection = false,
  ) => {
    if (prior.arrivalScheduled) return;
    prior.arrivalScheduled = true;
    const { id } = prior;
    const selector = `#${CSS.escape(id)}`;
    const start = performance.now();
    const request = stage.legendReadingRequest;
    const show = (active: Stage, current: Survey) => {
      if (request !== stage.legendReadingRequest) return;
      const restored =
        active.svg
          .closest("[data-testid='chart-figure'], figure")
          ?.querySelector<HTMLInputElement>(selector) ??
        document.querySelector<HTMLInputElement>(selector);
      if (!restored?.checked) return;
      const solo =
        fromSoloSelection &&
        restored
          .closest('[data-testid="chart-legend"]')
          ?.querySelectorAll('input:checked[id^="checkbox-"]').length === 1;
      // Legend hover can dim a newly enabled series without hiding it from the plot.
      const painted = read(active, true) ?? current;
      const added = painted.points.filter(
        ({ hardware, key }) =>
          (solo || !prior.pointsBefore.has(key)) &&
          Boolean(hardware) &&
          (id === `checkbox-${hardware}` || id.endsWith(`-${hardware}`)),
      );
      const anchor = added
        .filter(({ value }) => Number.isFinite(value))
        .sort((a, b) => a.x - b.x || a.y - b.y)[0];
      if (!anchor) {
        if (performance.now() - start < 5500) settledReading(active, show, 150);
        return;
      }
      const metric = chartYMetric(active.svg);
      reading(
        active,
        current,
        anchor,
        {
          type: 'duplo-arrival',
          series: pointMetric(active, anchor).series,
          count: formatNumber(added.length),
          value: [metric.format(anchor.value), metric.unit].filter(Boolean).join(' '),
        },
        [],
        added,
      );
    };
    settledReading(stage, show, 3900);
  };

  const onLegendChange = (event: Event) => {
    const checkbox = event.target;
    if (
      !(checkbox instanceof HTMLInputElement) ||
      !checkbox.checked ||
      !checkbox.matches('[data-testid="chart-legend"] input[id^="checkbox-"]')
    )
      return;
    const chart = checkbox.closest("[data-testid='chart-figure'], figure");
    const stage = [...stages.values()].find((entry) => chart?.contains(entry.svg));
    const prior = stage?.legendWatch;
    if (stage && prior?.id === checkbox.id && performance.now() <= prior.after) {
      watchArrival(stage, prior);
    }
  };

  const closestSeries = (stage: Stage, survey: Survey) => {
    // Compare actual runs from different series at the nearest x, then the closest y.
    // When no two runs share x, name both coordinates rather than inventing an intersection.
    const plotted = read(stage, true) ?? survey;
    const runs = plotted.points
      .map((point) => ({ point, x: Number(field(point.datum, 'x')) }))
      .filter(({ point, x }) => Number.isFinite(x) && Number.isFinite(point.value))
      .sort((a, b) => a.x - b.x || a.point.key.localeCompare(b.point.key));
    let closest:
      | { first: Pt; second: Pt; x: number; secondX: number; dx: number; gap: number }
      | undefined;
    for (const [i, a] of runs.entries()) {
      for (let j = i + 1; j < runs.length; j++) {
        const b = runs[j];
        const dx = b.x - a.x;
        if (closest && dx > closest.dx) break;
        if (a.point.series === b.point.series) continue;
        const gap = Math.abs(a.point.value - b.point.value);
        if (!closest || dx < closest.dx || gap < closest.gap)
          closest = { first: a.point, second: b.point, x: a.x, secondX: b.x, dx, gap };
      }
    }
    if (!closest) return;
    const { first, second, gap, x, secondX } = closest;
    const metric = chartYMetric(stage.svg);
    const xAxis = stage.svg.querySelector('.x-axis-label')?.textContent ?? '';
    const xUnit = /[（(](?<unit>[^（）()]*)[）)]\s*$/u.exec(xAxis)?.groups?.unit ?? '';
    reading(
      stage,
      plotted,
      first,
      {
        type: 'closest-series',
        first: pointMetric(stage, first).series,
        second: pointMetric(stage, second).series,
        gap: [metric.format(gap), metric.unit].filter(Boolean).join(' '),
        x: [
          x === secondX
            ? formatHoverValue(x)
            : `${formatHoverValue(x)} / ${formatHoverValue(secondX)}`,
          xUnit,
        ]
          .filter(Boolean)
          .join(' '),
        unit: metric.unit,
        xUnit,
      },
      [second],
    );
  };

  const instructionSteps = (stage: Stage, survey: Survey) => {
    // Hover may dim other series without removing them from the plot.
    const plotted = read(stage, true) ?? survey;
    const leading = metricLeader(plotted, selectedMetricKey()) ?? leaderPoint(plotted);
    const ordered = plotted.points
      .filter(
        ({ series, label }) =>
          series === leading?.series && label && Number.isFinite(Number(label)),
      )
      .sort((a, b) => Number(a.label) - Number(b.label));
    // A step belongs to a concurrency, not to another duplicate marker at that concurrency.
    const steps = [...new Map(ordered.map((point) => [point.label, point])).values()];
    const first = steps[0];
    const last = steps.at(-1);
    if (!first || !last || steps.length < 2) return;
    reading(
      stage,
      plotted,
      first,
      {
        type: 'instruction-steps',
        series: pointMetric(stage, first).series,
        count: formatNumber(steps.length),
        from: first.label,
        to: last.label,
      },
      steps.slice(1),
    );
  };

  const oldestRun = (stage: Stage, survey: Survey) => {
    const anchor = runDateEdge(survey.points, false);
    if (!anchor) return;
    reading(stage, survey, anchor, {
      type: 'classic-space',
      series: pointMetric(stage, anchor).series,
      date: anchor.actualDate.slice(0, 10),
    });
  };

  const trench = (stage: Stage, survey: Survey) => {
    const metric = chartYMetric(stage.svg);
    if (!metric.name) return;
    const plotted = read(stage, true) ?? survey;
    const runs = Map.groupBy(plotted.points, ({ series }) => series);
    let drop: { high: Pt; low: Pt; slope: number } | null = null;
    for (const points of runs.values()) {
      points.sort((a, b) => Number(a.label) - Number(b.label));
      for (let i = 1; i < points.length; i++) {
        const a = points[i - 1];
        const b = points[i];
        const dx = Math.abs(Number(a.label) - Number(b.label));
        const slope = Math.abs(a.value - b.value) / dx;
        if (!dx || !Number.isFinite(slope) || slope <= (drop?.slope ?? 0)) continue;
        drop = a.value > b.value ? { high: a, low: b, slope } : { high: b, low: a, slope };
      }
    }
    if (drop)
      reading(
        stage,
        plotted,
        drop.low,
        {
          type: 'trench-run',
          series: seriesName(drop.low.series),
          from: drop.high.label,
          to: drop.low.label,
          metric: metric.name,
          rate: [metric.axisFormat(drop.slope), metric.unit].filter(Boolean).join(' '),
        },
        [],
        [drop.high, drop.low],
      );
  };

  const spaceshipSlope = (stage: Stage, survey: Survey) => {
    const metric = chartYMetric(stage.svg);
    if (!metric.name) return;
    const plotted = read(stage, true) ?? survey;
    let secant: { start: Pt; end: Pt; slope: number; span: number } | undefined;
    for (const run of Map.groupBy(plotted.points, ({ series }) => series).values()) {
      const ordered = run
        .filter(
          ({ value, label }) => Number.isFinite(value) && label && Number.isFinite(Number(label)),
        )
        .sort((a, b) => Number(a.label) - Number(b.label));
      const start = ordered[0];
      const end = ordered.at(-1);
      if (!start || !end) continue;
      const span = Number(end.label) - Number(start.label);
      if (span <= (secant?.span ?? 0)) continue;
      secant = { start, end, span, slope: (end.value - start.value) / span };
    }
    if (secant) {
      reading(
        stage,
        plotted,
        secant.end,
        {
          type: 'spaceship-slope',
          series: pointMetric(stage, secant.end).series,
          from: secant.start.label,
          to: secant.end.label,
          metric: metric.name,
          rate: [metric.axisFormat(secant.slope), metric.unit].filter(Boolean).join(' '),
        },
        [],
        [secant.start, secant.end],
      );
    }
  };

  const sortingTray = (stage: Stage, survey: Survey) => {
    const metric = chartYMetric(stage.svg);
    if (!metric.name) return;
    // Hover dims points without removing them from the plot. The caption counts
    // plotted points and must not report only the hovered series on touch.
    const plotted = read(stage, true) ?? survey;
    const sorted = plotted.points
      .filter(({ value }) => Number.isFinite(value))
      .toSorted((a, b) => a.value - b.value || a.key.localeCompare(b.key));
    const smallest = sorted[0];
    if (!smallest) return;
    reading(stage, plotted, smallest, {
      type: 'sorting-tray',
      series: pointMetric(stage, smallest).series,
      metric: metric.name,
      value: [metric.format(smallest.value), metric.unit].filter(Boolean).join(' '),
      count: formatNumber(sorted.length),
    });
  };

  const newLeader = (stage: Stage, survey: Survey) => {
    if (document.hidden) return;
    const point = leaderPoint(survey);
    if (!point || !Number.isFinite(point.value)) return;
    stage.host
      .closest('figure')
      ?.querySelectorAll('.lego-chart-oracle')
      .forEach((previous) => previous.remove());
    const lifetime = 10800;
    const fitGrace = window.innerWidth < 640 ? 5000 : 0;
    const visitor = guest(
      stage,
      survey,
      'oracle',
      point.x,
      point.y,
      51,
      57,
      [],
      'vitruvius.webp',
      lifetime + fitGrace,
    );
    const event = { type: 'oracle', ...pointMetric(stage, point) } as const;
    if (visitor) {
      moviePlate(stage, survey, visitor, point, event, point.key);
      expireMovie(stage, event, visitor, lifetime, fitGrace);
    }
    callbacks.onEvent(event);
  };

  const separateLast = (stage: Stage, survey: Survey) => {
    const bestBySeries = new Map<string, Pt>();
    for (const point of survey.points) {
      const top = bestBySeries.get(point.series);
      if (Number.isFinite(point.value) && (!top || point.y < top.y)) {
        bestBySeries.set(point.series, point);
      }
    }
    const last = [...bestBySeries.values()].sort((a, b) => b.y - a.y)[0];
    if (!last || !Number.isFinite(last.value)) return;
    const separator = document.createElement('span');
    separator.className = 'lego-movie-prop lego-movie-separator';
    separator.dataset.chartCast = 'separator-run';
    separator.dataset.point = last.key;
    separator.append(movieFigure('separator'));
    const { plot } = survey;
    place(separator, {
      left: Math.max(plot.left, Math.min(last.x - 15, plot.right - 42)),
      top: Math.max(plot.top, Math.min(last.y + 3, plot.bottom - 33)),
      width: 42,
      height: 33,
    });
    stage.layer.querySelector('.lego-movie-separator')?.remove();
    stage.layer.append(separator);
    const metric = pointMetric(stage, last);
    const event = {
      type: 'separator-run',
      ...metric,
      series: `${metric.series} ${last.precision.toUpperCase()}`.trim(),
    } as const;
    moviePlate(stage, survey, separator, last, event, last.key, window.innerWidth < 640);
    expireMovie(stage, event, separator, 8200);
  };

  const presentH100 = (stage: Stage, survey: Survey) => {
    if (!h100Solo(survey)) {
      if (survey.points.length > 0) stage.h100Presented = false;
      return;
    }
    if (stage.h100Presented || document.hidden) return;
    if (stage.legendWatch?.h100 && performance.now() < stage.legendWatch.after) return;
    const legend = stage.svg.closest('figure')?.querySelector('[data-testid="chart-legend"]');
    const checks = [
      ...(legend?.querySelectorAll<HTMLInputElement>('input[id^="checkbox-"]') ?? []),
    ];
    const selected = checks.filter((checkbox) => checkbox.checked);
    const solo =
      checks.length > 1 && selected.length === 1 && /(?:^|-)h100(?:$|[^0-9])/i.test(selected[0].id);
    if (!stage.legendWatch?.h100 && !solo) return;
    stage.h100Presented = true;
    if (stage.legendWatch?.h100) stage.legendWatch = null;
    // On wide charts the leader should get the first available rail slot.
    // Keep the separator first on phones, where its plot placement is queued.
    if (survey.plot.right - survey.plot.left >= 400) {
      newLeader(stage, survey);
      separateLast(stage, survey);
      return;
    }
    separateLast(stage, survey);
    newLeader(stage, survey);
  };

  const rainbowBridge = (stage: Stage, survey: Survey) => {
    const { plot, lines } = survey;
    const frame = stage.layer.getBoundingClientRect();
    // The painted rooflines are monotone cubic curves. The sampled polylines
    // suggest a bracket; refine against the live SVG rather than its chord.
    const curve = (line: Line) => {
      const path = line.node;
      const matrix = path?.getScreenCTM();
      const length = path?.getAttribute('d') ? path.getTotalLength() : 0;
      if (!path || !matrix || length <= 0) return null;
      const at = (s: number) => {
        const point = path.getPointAtLength(s);
        return {
          x: matrix.a * point.x + matrix.c * point.y + matrix.e - frame.left,
          y: matrix.b * point.x + matrix.d * point.y + matrix.f - frame.top,
        };
      };
      const forward = at(0).x <= at(length).x;
      return (x: number) => {
        let lo = 0;
        let hi = length;
        for (let i = 0; i < 19; i++) {
          const mid = (lo + hi) / 2;
          if (at(mid).x < x === forward) lo = mid;
          else hi = mid;
        }
        return at((lo + hi) / 2).y;
      };
    };
    for (let i = 0; i < lines.length; i++) {
      const first = lines[i];
      for (const second of lines.slice(i + 1)) {
        const xs = [...new Set([...first.path, ...second.path].map(({ x }) => x))]
          .filter((x) => x >= plot.left && x <= plot.right)
          .sort((a, b) => a - b);
        let previous: { x: number; gap: number } | null = null;
        for (const x of xs) {
          const a = lineAt(first, x);
          const b = lineAt(second, x);
          if (a === null || b === null) {
            previous = null;
            continue;
          }
          const gap = a - b;
          if (previous && previous.gap * gap < 0) {
            const firstY = curve(first);
            const secondY = curve(second);
            if (!firstY || !secondY) continue;
            let lo = previous.x;
            let hi = x;
            const leftGap = firstY(lo) - secondY(lo);
            if (leftGap * (firstY(hi) - secondY(hi)) >= 0) continue;
            for (let step = 0; step < 16; step++) {
              const mid = (lo + hi) / 2;
              if ((firstY(mid) - secondY(mid)) * leftGap > 0) lo = mid;
              else hi = mid;
            }
            const at = (lo + hi) / 2;
            const y = firstY(at);
            if (
              y < plot.top + 27 ||
              y > plot.bottom - 3 ||
              at < plot.left + 28 ||
              at > plot.right - 28
            )
              continue;
            const bridge = document.createElement('i');
            bridge.className = 'lego-movie-prop lego-movie-bridge';
            bridge.dataset.chartCast = 'cloud-cuckoo-bridge';
            bridge.dataset.anchorX = String(at);
            bridge.dataset.anchorY = String(y);
            bridge.dataset.series = `${first.series}|${second.series}`;
            bridge.append(movieFigure('unikitty'));
            const box = {
              left: at - 28,
              top: y - 27,
              width: 56,
              height: 30,
            };
            place(bridge, box);
            stage.layer.querySelector('.lego-movie-bridge')?.remove();
            stage.layer.append(bridge);
            const name = (line: Line) => {
              const point = survey.points.find(({ series }) => series === line.series);
              return point
                ? `${pointMetric(stage, point).series} ${point.precision.toUpperCase()}`.trim()
                : seriesName(line.series);
            };
            const event = {
              type: 'bridge',
              first: name(first),
              second: name(second),
            } as const;
            moviePlate(stage, survey, bridge, { x: at, y }, event);
            callbacks.onEvent(event);
            expireMovie(stage, event, bridge, 5700);
            return;
          }
          if (gap !== 0) previous = { x, gap };
        }
      }
    }
  };

  const managers = (stage: Stage, before: Set<string>) => {
    if (document.hidden || !stage.svg.isConnected) return;
    const scope = stage.svg.closest('figure');
    if (scope?.querySelector(OPTIMAL_SWITCH)?.getAttribute('aria-checked') !== 'false') return;
    const survey = read(stage);
    if (!survey) return;
    const returned = survey.points.filter((point) => !before.has(point.key));
    const tiles: Box[] = [];
    const crew = returned.length > 0 ? returned.slice(0, 3) : survey.points.slice(0, 1);
    for (const point of crew) {
      guest(stage, survey, 'manager', point.x, point.y, 32, 24, tiles);
    }
    callbacks.onEvent({
      type: 'managers',
      count: returned.length,
      total: survey.points.length,
    });
  };

  // ------------------------------------------------------------ the Technic gearbox
  /** The labels of the y-axis, bottom to top, without the blank minor ticks. */
  const yTicks = (stage: Stage): string[] =>
    [...stage.svg.querySelectorAll('.y-axis .tick text')]
      .map((tick) => tick.textContent?.trim() ?? '')
      .filter(Boolean);

  // "Log Scale" switched on: a 24-tooth and an 8-tooth Technic gear drop in at the top of the
  // plot beside the y-axis and turn three to one while the axis is redrawn; switched off they
  // turn the other way. The gearbox is a guest: it takes a place that is clear of every marker,
  // label and resting figure, or stays away when there is none, and leaves when it is done.
  const gearbox = (stage: Stage, survey: Survey, log: boolean) => {
    const ticks = yTicks(stage);
    const low = ticks[0] ?? '';
    const high = ticks.at(-1) ?? '';
    callbacks.onEvent({ type: 'gear', log, low, high });
    const span = Math.log10(tickValue(high) / tickValue(low));
    stage.gear?.element.remove();
    stage.gear = null;
    const { plot } = survey;
    const wide = plot.right - plot.left >= 560;
    const height = wide ? 46 : 32;
    const width = Math.round(height * 1.3);
    let seat: Box | null = null;
    for (let left = plot.left + 10; left + width < plot.right - 10 && !seat; left += 24) {
      const box = { left, top: plot.top + 8, width, height };
      const room = {
        left: left - 6,
        top: plot.top + 2,
        width: width + 12,
        height: height + 14,
      };
      if (isFree(stage, survey, room, 'separator')) seat = box;
    }
    const { left, top } = plot;
    const cop = guest(
      stage,
      survey,
      'cop',
      left + 108,
      top + 105,
      log ? 37 : 45,
      52,
      seat ? [seat] : [],
      log ? 'badcop.webp' : 'good-cop-head.webp',
    );
    if (cop) cop.dataset.face = log ? 'bad' : 'good';
    callbacks.onEvent({
      type: 'cop',
      log,
      low,
      high,
      decades: log && Number.isFinite(span) ? String(Math.round(span * 100) / 100) : '',
    });
    // On phones the gearbox, cop and trench share one caption slot. Present the
    // data reading last so the other two lines wait behind it instead of masking it.
    if (log) trench(stage, survey);
    if (!seat) return;
    const element = document.createElement('span');
    element.className = 'lego-cast-gearbox';
    element.dataset.chartCast = 'gearbox';
    element.setAttribute('aria-hidden', 'true');
    const large = document.createElement('i');
    const small = document.createElement('i');
    element.append(large, small);
    place(element, seat);
    stage.layer.append(element);
    const gear = { element, seat };
    stage.gear = gear;
    const still = prefersReducedMotion();
    // The small gear starts half a tooth round so that tooth meets gap.
    small.style.transform = 'rotate(22.5deg)';
    if (!still) {
      const turn = log ? 1 : -1;
      const timing = {
        duration: 1500,
        delay: 220,
        easing: 'ease-in-out',
        fill: 'both',
      } as const;
      large.animate(
        [{ transform: 'rotate(0deg)' }, { transform: `rotate(${turn * 120}deg)` }],
        timing,
      );
      small.animate(
        [{ transform: 'rotate(22.5deg)' }, { transform: `rotate(${22.5 - turn * 360}deg)` }],
        timing,
      );
    }
    later(() => {
      element.dataset.leaving = 'true';
      later(() => {
        element.remove();
        if (stage.gear === gear) stage.gear = null;
      }, 260);
    }, 2700);
  };

  /** Has the axis been redrawn since "Log Scale" was pressed? */
  const watchGear = (stage: Stage, survey: Survey) => {
    const ticks = yTicks(stage).join('|');
    const before = stage.ticks;
    stage.ticks = ticks;
    if (stage.gearWatch === 0) return;
    if (ticks !== before && before !== '') {
      stage.gearWatch = 0;
      const scope = stage.svg.closest("[data-testid='chart-figure'], figure, section");
      const control = (scope ?? document).querySelector("[role='switch'][id$='log-scale']");
      gearbox(stage, survey, control?.getAttribute('aria-checked') === 'true');
    } else if (performance.now() > stage.gearWatch) stage.gearWatch = 0;
    else later(() => schedule(stage, 60), 140);
  };

  /** Master Builder vision: every part in view gets its number. */
  const vision = (stage: Stage) => {
    const survey = stage.survey;
    if (!survey || survey.points.length === 0) return;
    stage.layer.querySelector('.lego-cast-vision')?.remove();
    const group = document.createElement('span');
    group.className = 'lego-cast-vision';
    const shown = survey.points.slice(0, 40);
    const taken: Box[] = [];
    const booklet = stage.layer.querySelector<HTMLElement>('.lego-cast-booklet');
    const occupied: Box[] = [];
    if (booklet && !booklet.hidden) {
      const box = booklet.getBoundingClientRect();
      const frame = stage.layer.getBoundingClientRect();
      occupied.push({
        left: box.left - frame.left - 4,
        top: box.top - frame.top - 4,
        width: box.width + 8,
        height: box.height + 8,
      });
    }
    stage.visionBoxes = taken;
    let dock: HTMLSpanElement | undefined;
    stage.layer.append(group);
    for (const [index, point] of shown.entries()) {
      const tag = document.createElement('i');
      const digits = point.id.replaceAll(/\D/gu, '').slice(-5);
      tag.textContent = digits || String(3001 + index);
      group.append(tag);
      const seat = freeTile(
        stage,
        survey,
        point.x,
        point.y,
        tag.offsetWidth + 2,
        tag.offsetHeight + 2,
        occupied,
      );
      if (seat) {
        taken.push(seat);
        occupied.push(seat);
        tag.style.translate = `${seat.left}px ${seat.top}px`;
      } else {
        if (!dock) {
          dock = document.createElement('span');
          dock.className = 'lego-cast-vision lego-vision-dock';
          stage.host.closest('figure')?.querySelector('.lego-chart-deck')?.append(dock);
        }
        dock.append(tag);
      }
    }
    stage.figures.get('wyldstyle')?.classList.add('lego-cast-seeing');
    later(() => {
      if (stage.visionBoxes === taken) stage.visionBoxes = [];
      group.remove();
      dock?.remove();
      stage.figures.get('wyldstyle')?.classList.remove('lego-cast-seeing');
    }, 2600);
    callbacks.onEvent({ type: 'zoom', parts: survey.points.length });
    const highest = leaderPoint(survey);
    const retained = survey.points
      .filter((point) => point.series === highest?.series && Boolean(point.label))
      .toSorted((a, b) => a.x - b.x);
    const first = retained[0];
    const last = retained.at(-1);
    if (first && last && first.key !== last.key) {
      for (const point of [first, last]) {
        const bracket = document.createElement('i');
        bracket.className = 'lego-cast-bracket';
        bracket.style.transform = `translate3d(${Math.round(point.x - 13)}px, ${Math.round(point.y - 13)}px, 0)`;
        stage.layer.append(bracket);
        later(() => bracket.remove(), 850);
      }
      callbacks.onEvent({
        type: 'compare',
        series: seriesName(first.series),
        left: first.label,
        right: last.label,
      });
    }
  };

  /** Reset: Unikitty loses it and the chart comes down in bricks. */
  const rage = (stage: Stage) => {
    const survey = stage.survey;
    if (!survey) return;
    setPin(stage, null);
    couchAfterResetUntil = performance.now() + 20_000;
    stage.lastStockPin = null;
    stage.pinHistory.clear();
    stage.zoomRequest += 1;
    retireViewReadings(stage);
    const kitty = stage.figures.get('unikitty');
    const image = kitty?.querySelector('img');
    if (kitty && image) {
      image.src = `${IMG}angrykitty.webp`;
      kitty.classList.add('lego-cast-angry');
      later(() => {
        image.src = `${IMG}${ART.unikitty.file}`;
        kitty.classList.remove('lego-cast-angry');
      }, 2600);
    }
    const restored = () => {
      const active = stage.svg.isConnected
        ? stage
        : [...stages.values()].find((entry) => entry.svg.isConnected && entry.hadPoints);
      const current = active ? read(active) : null;
      if (!active || !current) return;
      synchronizeView(active, current);
      callbacks.onEvent({
        type: 'reset',
        pieces: current.points.length,
        svg: active.svg,
      });
      haul(active, current);
    };
    later(restored, 200);
    settledReading(
      stage,
      (active, current) => {
        if (!active.plates.has('metalbeard-haul')) haul(active, current);
      },
      1000,
    );
    later(() => {
      const active = stage.svg.isConnected
        ? stage
        : [...stages.values()].find((entry) => entry.svg.isConnected && entry.hadPoints);
      const current = active ? read(active) : null;
      if (!active || !current) return;
      const { left, top } = current.plot;
      guest(active, current, 'angrykitty', left + 150, top + 130, 55, 56, [], 'angrykitty.webp');
    }, 420);
    later(() => {
      const current = stage.svg.isConnected ? read(stage) : null;
      if (current) rainbowBridge(stage, current);
    }, 1250);
    if (prefersReducedMotion()) return;
    const fall = document.createElement('span');
    fall.className = 'lego-cast-fall';
    const { plot } = survey;
    survey.points.slice(0, 70).forEach((point, index) => {
      const brick = document.createElement('i');
      brick.style.setProperty('--lego-cast-color', point.color);
      const rest = `translate3d(${Math.round(point.x - 6 + ((index * 13) % 20) - 10)}px, ${Math.round(plot.bottom - 8 - (index % 3) * 5)}px, 0) rotate(${((index * 61) % 120) - 60}deg)`;
      brick.style.transform = rest;
      brick.animate(
        [
          {
            transform: `translate3d(${Math.round(point.x - 6)}px, ${Math.round(point.y - 4)}px, 0)`,
          },
          { transform: rest },
        ],
        {
          duration: 520 + ((index * 29) % 240),
          delay: (index * 17) % 260,
          easing: 'cubic-bezier(0.5, 0, 0.9, 0.6)',
          fill: 'backwards',
        },
      );
      fall.append(brick);
    });
    stage.layer.append(fall);
    stage.layer.classList.add('lego-cast-quake');
    later(() => {
      fall.remove();
      stage.layer.classList.remove('lego-cast-quake');
    }, 1250);
  };

  /** Ghost Vitruvius hangs over a chart that a filter emptied. */
  const ghost = (stage: Stage, on: boolean) => {
    if (stage.ghost === on) return;
    stage.ghost = on;
    stage.layer.classList.toggle('lego-cast-empty', on);
    if (!on) {
      stage.floor?.remove();
      stage.floor = null;
      stage.layer.style.removeProperty('clip-path');
      for (const name of RESTING) stage.seats.delete(name);
      dismiss(stage, 'vitruvius');
      return;
    }
    const survey = stage.survey ?? read(stage);
    if (!survey) return;
    stage.walking?.cancel();
    stage.walking = null;
    stage.walkingCorridor = [];
    for (const { animation } of stage.loops.values()) animation.cancel();
    stage.loops.clear();
    stage.seats.clear();
    for (const kind of stage.plates.keys()) clearPlate(stage, kind);
    stage.layer
      .querySelectorAll('.lego-movie-prop, .lego-cast-vision')
      .forEach((element) => element.remove());
    const floor = document.createElement('span');
    floor.className = 'lego-empty-floor';
    const sign = document.createElement('b');
    sign.className = 'lego-empty-sign';
    sign.textContent = callbacks.emptyLabel();
    floor.append(sign);
    stage.layer.prepend(floor);
    stage.floor = floor;
    const element = figure(stage, 'vitruvius');
    const { width, height } = sizeOf(stage, 'vitruvius');
    const { plot } = survey;
    place(element, {
      left: plot.left + (plot.right - plot.left) * 0.14,
      top: plot.top + 26,
      width,
      height,
    });
    element.style.setProperty('--lego-cast-string', `${Math.round(26 + 8)}px`);
  };

  // The keys/values identify the reading, not its animated pixel coordinates or hover state.
  const readingViewKey = (stage: Stage, survey: Survey) =>
    JSON.stringify([
      chartModel(),
      subjectOf(stage.svg),
      yTicks(stage),
      survey.plottedValues.sort(),
    ]);
  const retireViewReadings = (stage: Stage) => {
    callbacks.onEvent({ type: 'view-changed' });
    for (const [kind, plate] of stage.plates) {
      if (kind === 'kragle') continue;
      clearPlate(stage, kind);
      if (plate.prop.classList.contains('lego-movie-prop')) plate.prop.remove();
    }
    stage.layer
      .querySelectorAll('.lego-cast-vision, .lego-cast-bracket')
      .forEach((element) => element.remove());
    stage.host.closest('figure')?.querySelector('.lego-vision-dock')?.remove();
    stage.visionBoxes = [];
  };
  const synchronizeView = (
    stage: Stage,
    survey: Survey,
    viewKey = readingViewKey(stage, survey),
  ) => {
    if (stage.viewKey && stage.viewKey !== viewKey) {
      retireViewReadings(stage);
      // The date may be identical on both views even though the newest datum moved.
      // Leave an unpainted interval between its old seat and a new settled view.
      stage.newestReadyAt = performance.now() + 420;
      later(() => {
        if (stage.svg.isConnected && performance.now() >= stage.newestReadyAt) schedule(stage);
      }, 450);
    }
    stage.viewKey = viewKey;
  };

  // ------------------------------------------------------------ looking
  const look = (stage: Stage) => {
    stage.timer = undefined;
    if (disposed || !stage.svg.isConnected) return;
    stage.lastSurvey = performance.now();
    const survey = read(stage);
    stage.survey = survey;
    if (!survey) return;
    synchronizeView(stage, survey);
    const scatter = stage.svg.querySelector(CANVAS_POINT_LAYER_SELECTOR) !== null;
    if (scatter && !survey.hasVisibleMarker && (stage.series.size > 0 || stage.hadPoints))
      ghost(stage, true);
    else if (survey.hasVisibleMarker) ghost(stage, false);
    if (survey.points.length > 0) stage.hadPoints = true;
    diffSeries(stage, survey);
    if (stage.pinKey && !survey.points.some((point) => point.key === stage.pinKey)) {
      setPin(stage, null);
    }
    seatAll(stage, survey);
    presentH100(stage, survey);
    const legend = stage.legendWatch;
    if (legend) {
      const now = performance.now();
      const changed = lineup(survey) !== legend.lineup;
      if (now > legend.until) stage.legendWatch = null;
      else if (
        now > legend.after &&
        survey.points.length > 0 &&
        (legend.h100 && !legend.hidesSeries && !legend.restoresSeries ? h100Solo(survey) : changed)
      ) {
        stage.legendWatch = null;
        if (
          legend.fromLabel &&
          !legend.hidesSeries &&
          !legend.restoresSeries &&
          new Set(survey.points.map((point) => point.hardware)).size === 1
        ) {
          separateLast(stage, read(stage, true) ?? survey);
        }
        if (
          legend.leader &&
          !survey.points.some((point) => point.series === legend.leader?.series)
        ) {
          newLeader(stage, survey);
        } else if (survey.lines.length > 1) {
          rainbowBridge(stage, survey);
        }
      }
    }
    showBooklet(stage, survey);
    watchGear(stage, survey);
    hover(stage, survey);
    glue(stage, survey);
    shy();
    tilePlates(stage, survey);
  };

  const schedule = (stage: Stage, wait = 60) => {
    if (stage.timer !== undefined) return;
    const since = performance.now() - stage.lastSurvey;
    stage.timer = window.setTimeout(() => look(stage), since > 240 ? wait : Math.max(wait, 120));
  };

  const adopt = (svg: SVGSVGElement): Stage | null => {
    const known = stages.get(svg);
    if (known) return known;
    const host = svg.parentElement;
    if (!host || svg.closest(".lego-scene, [data-lego-game], [id$='-export']")) return null;
    const layer = document.createElement('div');
    layer.className = `${LAYER_CLASS} no-export`;
    layer.setAttribute('aria-hidden', 'true');
    const captionLayer = document.createElement('div');
    captionLayer.className = 'lego-chart-captions no-export';
    captionLayer.setAttribute('aria-hidden', 'true');
    host.append(layer, captionLayer);
    const stage: Stage = {
      svg,
      host,
      layer,
      captionLayer,
      figures: new Map(),
      seats: new Map(),
      survey: null,
      series: new Map(),
      piles: new Map(),
      studs: null,
      studsOf: '',
      hoverKey: null,
      tapKey: null,
      pinKey: null,
      lastStockPin: null,
      pinHistory: new Set(),
      crossedPin: null,
      grabbing: false,
      glue: null,
      plates: new Map(),
      floor: null,
      hadPoints: false,
      loops: new Map(),
      ghost: false,
      busyUntil: 0,
      walking: null,
      walkingCorridor: [],
      subject: subjectOf(svg),
      model: '',
      modelLabel: '',
      heading: '',
      bookletReadyAt: 0,
      newestReadyAt: 0,
      visionBoxes: [],
      timer: undefined,
      lastSurvey: 0,
      viewKey: '',
      zoomRequest: 0,
      legendReadingRequest: 0,
      loose: [],
      ticks: '',
      gearWatch: 0,
      h100Presented: false,
      legendWatch: null,
      gear: null,
    };
    stages.set(svg, stage);
    return stage;
  };

  /** Ghost Vitruvius on an empty state that has no chart under it. */
  const solos: {
    layer: HTMLElement;
    host: HTMLElement;
    position: string | null;
  }[] = [];
  const soloGhost = (element: Element) => {
    if (!(element instanceof HTMLElement) || element.querySelector('.lego-cast')) return;
    const box = element.getBoundingClientRect();
    if (box.width < 200 || box.height < 110) return;
    const position =
      getComputedStyle(element).position === 'static' ? element.style.position : null;
    if (position !== null) element.style.position = 'relative';
    const layer = document.createElement('div');
    layer.className = 'lego-cast lego-cast-solo no-export';
    layer.setAttribute('aria-hidden', 'true');
    const height = Math.round((box.width >= 560 ? 58 : 40) * ART.vitruvius.scale);
    const width = Math.round(height * ART.vitruvius.ratio);
    const figureElement = document.createElement('span');
    figureElement.className = 'lego-cast-figure lego-cast-vitruvius';
    figureElement.dataset.chartCast = 'vitruvius';
    const image = document.createElement('img');
    image.src = `${IMG}${ART.vitruvius.file}`;
    image.alt = '';
    image.decoding = 'async';
    image.draggable = false;
    figureElement.append(image);
    figureElement.style.width = `${width}px`;
    figureElement.style.height = `${height}px`;
    figureElement.style.transform = `translate3d(${Math.round(Math.max(8, box.width * 0.08))}px, 38px, 0)`;
    layer.append(figureElement);
    element.append(layer);
    solos.push({ layer, host: element, position });
  };

  const release = (stage: Stage) => {
    stage.walking?.cancel();
    for (const { animation } of stage.loops.values()) animation.cancel();
    window.clearTimeout(stage.timer);
    if (!disposed && stage.hadPoints) callbacks.onEvent({ type: 'view-changed' });
    if (stage.pinKey) callbacks.dockPlate('cast-couch', null);
    for (const kind of stage.plates.keys()) clearPlate(stage, kind);
    stage.layer.remove();
    stage.captionLayer.remove();
    stages.delete(stage.svg);
  };

  const scan = () => {
    if (disposed) return;
    for (const stage of stages.values()) if (!stage.svg.isConnected) release(stage);
    for (const svg of document.querySelectorAll<SVGSVGElement>(CHART_SVG)) {
      const stage = adopt(svg);
      if (stage) schedule(stage, 30);
    }
  };

  // ------------------------------------------------------------ the pointer
  /** The existing gearbox is shy; the cast never steps off its bricks for the pointer. */
  const shy = () => {
    for (const stage of stages.values()) {
      const frame = pointer ? stage.layer.getBoundingClientRect() : null;
      const grip = stage.survey?.grip;
      const grabbing = Boolean(
        pointer &&
        frame &&
        grip &&
        Math.hypot(pointer.x - frame.left - grip.x, pointer.y - frame.top - grip.y) < 26,
      );
      if (grabbing !== stage.grabbing) {
        stage.grabbing = grabbing;
        if (grabbing && grip && !stage.hoverKey) {
          const hand = figure(stage, 'hand');
          hand.classList.remove('lego-cast-stuck', 'lego-cast-leaving');
          placeHand(stage, grip);
        } else if (!stage.hoverKey) {
          const hand = stage.figures.get('hand');
          hand?.classList.add('lego-cast-leaving');
          later(() => {
            if (!stage.hoverKey && !stage.grabbing) dismiss(stage, 'hand');
          }, 260);
        }
        if (stage.survey) tilePlates(stage, stage.survey);
      }
      if (stage.gear) {
        const { element, seat } = stage.gear;
        let near = false;
        if (pointer && frame) {
          const x = pointer.x - frame.left;
          const y = pointer.y - frame.top;
          const dx = Math.max(seat.left - x, 0, x - seat.left - seat.width);
          const dy = Math.max(seat.top - y, 0, y - seat.top - seat.height);
          near = Math.hypot(dx, dy) < SHY_DISTANCE;
        }
        element.classList.toggle('lego-cast-shy', near);
      }
    }
  };

  const collect = () => {
    if (!pointer) return;
    for (const stage of stages.values()) {
      if (stage.loose.length === 0) continue;
      const frame = stage.layer.getBoundingClientRect();
      for (const stud of stage.loose) {
        const x = frame.left + Number(stud.dataset.x);
        const y = frame.top + Number(stud.dataset.y);
        if (Math.hypot(pointer.x - x, pointer.y - y) > 26) continue;
        stud.remove();
        stage.loose = stage.loose.filter((entry) => entry !== stud);
        callbacks.onEvent({ type: 'collect', x, y });
      }
    }
  };

  const stageAt = (target: EventTarget | null): Stage | null => {
    if (!(target instanceof Element)) return null;
    const svg = target.closest<SVGSVGElement>(CHART_SVG);
    if (svg) return stages.get(svg) ?? null;
    for (const stage of stages.values()) if (stage.host.contains(target)) return stage;
    return null;
  };

  const footBrick = (stage: Stage, x: number, y: number, before?: { x: number; y: number }) => {
    const now = performance.now();
    const plot = stage.survey?.plot;
    if (!plot || now - lastFoot < 5000) return;
    const frame = stage.layer.getBoundingClientRect();
    const left = frame.left + plot.left;
    const right = frame.left + plot.right;
    const floor = frame.top + plot.bottom;
    if (x < left || x > right || y < floor - (before ? 0 : 9) || y > floor + (before ? 60 : 32))
      return;
    if (
      before &&
      (before.x < left || before.x > right || before.y < frame.top + plot.top || before.y > floor)
    ) {
      return;
    }
    lastFoot = now;
    const brick = document.createElement('i');
    brick.className = 'lego-cast-footbrick';
    brick.style.transform = `translate3d(${Math.round(x - frame.left - 9)}px, ${Math.round(plot.bottom + 4)}px, 0)`;
    stage.layer.append(brick);
    later(() => brick.remove(), 2400);
    callbacks.onEvent({ type: 'foot', x, y: floor });
  };

  let trailing = false;
  const stepOnPin = (stage: Stage, from: Anchor, to: Anchor) => {
    if (!stage.pinKey || stage.crossedPin === stage.pinKey) return;
    const survey = stage.survey;
    const point = survey?.points.find(({ key }) => key === stage.pinKey);
    if (!point || !survey || !Number.isFinite(point.value)) return;
    const frame = stage.layer.getBoundingClientRect();
    const x = frame.left + point.x;
    const y = frame.top + point.y;
    const dx = to.x - from.x;
    const dy = to.y - from.y;
    const progress = Math.max(
      0,
      Math.min(1, ((x - from.x) * dx + (y - from.y) * dy) / (dx * dx + dy * dy || 1)),
    );
    if (Math.hypot(x - from.x - dx * progress, y - from.y - dy * progress) > 10) return;
    stage.crossedPin = point.key;
    const metric = chartYMetric(stage.svg);
    reading(stage, survey, point, {
      type: 'barefoot-brick',
      series: pointMetric(stage, point).series,
      metric: metric.name,
      value: [metric.format(point.value), metric.unit].filter(Boolean).join(' '),
    });
  };

  const onMove = (event: PointerEvent) => {
    const before = pointer;
    const here = { x: event.clientX, y: event.clientY };
    pointer = here;
    const now = performance.now();
    if (before) {
      const stage = stageAt(event.target);
      if (stage && event.pointerType === 'touch') {
        const pin = stage.pinKey;
        if (pin && stage.crossedPin !== pin)
          later(() => {
            if (stage.pinKey === pin && stage.svg.isConnected) stepOnPin(stage, before, here);
          }, 32);
      } else if (stage) stepOnPin(stage, before, here);
    }
    // Out through the floor of the plot: there was a brick on it.
    if (before && now - lastFoot > 5000) {
      for (const stage of stages.values()) footBrick(stage, pointer.x, pointer.y, before);
    }
    if (now - lastMove < 70) {
      // The last move of a quick sweep still counts once the pointer has come to rest.
      if (!trailing) {
        trailing = true;
        later(() => {
          trailing = false;
          lastMove = performance.now();
          shy();
          collect();
        }, 90);
      }
      return;
    }
    lastMove = now;
    shy();
    collect();
  };

  const onLeave = () => {
    pointer = null;
    shy();
  };
  const onDown = (event: PointerEvent) => {
    if (event.pointerType !== 'touch' || !(event.target instanceof Element)) return;
    const stage = stageAt(event.target);
    if (!stage) return;
    const here = { x: event.clientX, y: event.clientY };
    if (event.target.closest(`.${POINT_HIT_AREA_CLASS}, button, a, input, [role="dialog"]`)) return;
    const before = pointer ?? here;
    later(() => {
      if (!stage.svg.isConnected) return;
      pointer = here;
      stepOnPin(stage, before, here);
      collect();
      footBrick(stage, here.x, here.y);
    }, 48);
  };

  const onClick = (event: MouseEvent) => {
    const stage = stageAt(event.target);
    const target = event.target instanceof Element ? event.target : null;
    const readingControl = target?.closest(STOCK_READING_CONTROL);
    if (readingControl) watchStockReadingControls(readingControl, stage);
    const exportButton = target?.closest<HTMLButtonElement>('[data-testid="export-button"]');
    if (exportButton) {
      const chart = exportButton.closest('[data-testid="chart-figure"], figure');
      exportStage = [...stages.values()].find((entry) => chart?.contains(entry.svg)) ?? null;
      exportControl = exportButton;
      if (exportStage) {
        schedule(exportStage, 65);
        if (window.innerWidth < 640) followExportMenu(exportStage);
      }
    }
    if (
      exportStage &&
      target?.closest('[data-testid="export-png-button"]:not([aria-disabled="true"])')
    ) {
      const origin = exportStage;
      const control = exportControl;
      origin.newestExportUntil = performance.now() + 12_000;
      exportStage = null;
      exportControl = null;
      const request = ++exportRequest;
      const timeout = performance.now() + 8000;
      const waitForStockExport = () => {
        if (request !== exportRequest) return;
        // Export temporarily expands and restores the stock legend, which can rebuild
        // the canvas. Do not give the artwork a seat in that intermediate layout.
        if (control?.isConnected && control.disabled) {
          if (performance.now() < timeout) later(waitForStockExport, 125);
          return;
        }
        settledReading(
          origin,
          (active, current) => {
            if (request !== exportRequest) return;
            active.newestExportUntil = performance.now() + 12_000;
            const plotted = read(active, true) ?? current;
            const anchor = leaderPoint(plotted);
            if (anchor)
              reading(active, plotted, anchor, {
                type: 'falcon-payload',
                falcon: (7541).toLocaleString('en-US'),
                points: formatNumber(plotted.points.length),
              });
            const view = active.viewKey;
            later(() => {
              if (request === exportRequest && active.svg.isConnected && active.viewKey === view)
                flight(active);
            }, 2400);
          },
          525,
        );
      };
      later(waitForStockExport, 125);
    }
    const momentControl = target?.closest<HTMLElement>(
      '#scatter-high-contrast, label[for="scatter-high-contrast"], #scatter-parallelism-labels, label[for="scatter-parallelism-labels"]',
    );
    if (momentControl && !(momentControl instanceof HTMLLabelElement)) {
      const { id } = momentControl;
      const enabledBefore = momentControl.getAttribute('aria-checked') === 'true';
      const chart = momentControl.closest('[data-testid="chart-figure"], figure');
      const mounted = [...stages.values()].filter((entry) => entry.svg.isConnected);
      const active =
        mounted.find((entry) => chart?.contains(entry.svg)) ??
        (mounted.length === 1 ? mounted[0] : undefined);
      if (active && id && !enabledBefore)
        settledReading(
          active,
          (current, survey) => {
            // These switches can rebuild the legend and the canvas together.
            const control = document.querySelector(`#${CSS.escape(id)}`);
            if (control?.getAttribute('aria-checked') !== 'true') return;
            if (id === 'scatter-high-contrast') closestSeries(current, survey);
            else instructionSteps(current, survey);
          },
          900,
        );
    }
    if (target?.closest('[data-testid="precision-multiselect"], [role="option"]')) watchPrecision();
    const costMetric = target?.closest<HTMLElement>(
      '[data-slot="select-item"]:is([data-value^="y_costh"], [data-value^="y_costr"], [data-value*="TokensPerDollar"], [data-value^="y_tokensPerDollar"])',
    )?.dataset.value;
    if (costMetric) {
      const currentStage = [...stages.values()].find((entry) => entry.svg.isConnected);
      if (currentStage)
        settledReading(
          currentStage,
          (active, current) => {
            const axis = active.svg.querySelector('.y-axis-label')?.textContent ?? '';
            const inverse = axis.includes('tok/$');
            if (!inverse && !/[(（]\$[)）]/u.test(axis)) return;
            const cost = (point: Pt) => (inverse ? 1_000_000 / point.value : point.value);
            const cheapest = current.points.reduce<Pt | null>((best, point) => {
              if (!Number.isFinite(point.value) || point.value <= 0) return best;
              return !best || cost(point) < cost(best) ? point : best;
            }, null);
            if (cheapest)
              reading(active, current, cheapest, {
                type: 'cheese-slope',
                series: seriesName(cheapest.series),
                value: cost(cheapest).toFixed(3),
              });
          },
          650,
        );
    }
    if (target?.closest(RESET_BUTTON)) {
      const scope = target.closest("[data-testid='chart-figure'], figure, section");
      const near =
        stage ??
        [...stages.values()].find((entry) => scope?.contains(entry.svg)) ??
        [...stages.values()].find((entry) => {
          const box = entry.svg.getBoundingClientRect();
          return box.bottom > 0 && box.top < window.innerHeight;
        });
      if (near) rage(near);
      return;
    }
    if (stage) {
      const plotTarget = target?.closest(CHART_SVG);
      if (plotTarget && !callbacks.separatorHeld() && chartExportSources.has(stage.svg)) {
        const { clientX: x, clientY: y } = event;
        const touch =
          (event as PointerEvent).pointerType === 'touch' ||
          matchMedia('(pointer: coarse)').matches;
        // Let the native click update and paint its details first. The stock pin is
        // authoritative; no chart survey or caption placement runs on the click stack.
        requestAnimationFrame(() =>
          later(() => {
            if (!stage.svg.isConnected) return;
            let pinned: unknown;
            chartExportSources.get(stage.svg)?.((_props, _scales, stockPin) => {
              pinned = stockPin;
            });
            const survey = stage.survey;
            const point = survey?.points.find(({ datum }) => datum === pinned);
            const previous = stage.lastStockPin;
            if (touch) {
              const here = { x, y };
              const before = pointer ?? here;
              pointer = here;
              collect();
              if (point && survey) {
                if (point.key === stage.pinKey) stepOnPin(stage, before, here);
                stage.tapKey = point.key;
                hover(stage, survey);
                later(() => {
                  if (stage.tapKey !== point.key) return;
                  stage.tapKey = null;
                  schedule(stage, 0);
                }, 850);
              } else footBrick(stage, x, y);
            }
            setPin(stage, point?.key ?? null);
            if (
              !touch &&
              event.isTrusted &&
              point &&
              previous?.view === stage.viewKey &&
              previous.key !== point.key
            ) {
              const { viewKey } = stage;
              later(() => {
                if (
                  stage.svg.isConnected &&
                  stage.viewKey === viewKey &&
                  stage.pinKey === point.key
                ) {
                  // The second stock pin was clicked on its own stud; let the other
                  // immediate pin readings take their turn before showing this one.
                  stepOnPin(stage, { x, y }, { x, y });
                }
              }, 3600);
            }
            schedule(stage, 120);
          }, 32),
        );
        return;
      }
      const survey = read(stage);
      const pointerType = (event as PointerEvent).pointerType;
      const touch =
        pointerType === 'touch' || (!pointerType && matchMedia('(pointer: coarse)').matches);
      if (touch) {
        pointer = { x: event.clientX, y: event.clientY };
        collect();
        if (target?.closest(CHART_SVG) && !target.closest(`.${POINT_HIT_AREA_CLASS}`)) {
          footBrick(stage, event.clientX, event.clientY);
        }
      }
      let hovered = survey?.points.find((point) => point.hovered) ?? null;
      const hit = target?.closest(`.${POINT_HIT_AREA_CLASS}`);
      const plotHit = hit || target?.closest(CHART_SVG);
      if (survey && plotHit && (touch || callbacks.separatorHeld())) {
        const frame = stage.layer.getBoundingClientRect();
        const x = event.clientX - frame.left;
        const y = event.clientY - frame.top;
        let best = touch ? 22 : 14;
        hovered = null;
        for (const point of survey.points) {
          const distance = Math.hypot(x - point.x, y - point.y);
          if (point.interactive && distance < best) {
            hovered = point;
            best = distance;
          }
        }
        if (hovered) {
          stage.survey = survey;
          const key = hovered.key;
          stage.tapKey = key;
          hover(stage, survey);
          later(() => {
            if (stage.tapKey !== key) return;
            stage.tapKey = null;
            schedule(stage, 0);
          }, 850);
        }
      }
      if (hovered) {
        if (plotHit && callbacks.separatorHeld()) {
          callbacks.onEvent({
            type: 'pry',
            x: event.clientX,
            y: event.clientY,
          });
          pryPoint(stage, hovered);
          if (!touch) {
            event.preventDefault();
            event.stopPropagation();
            return;
          }
        }
        setPin(stage, stage.pinKey === hovered.key ? null : hovered.key);
      } else if (stage.pinKey) {
        setPin(stage, null);
      }
      schedule(stage, 120);
      return;
    }
    if (target?.closest('[data-chart-tooltip]')) {
      for (const entry of stages.values()) recheckPin(entry);
      return;
    }
    if (target?.closest(OPTIMAL_SWITCH)) {
      const chart = target.closest('figure');
      const filteredStage = [...stages.values()].find((entry) => chart?.contains(entry.svg));
      if (
        filteredStage &&
        target.closest(OPTIMAL_SWITCH)?.getAttribute('aria-checked') === 'true'
      ) {
        const survey = read(filteredStage);
        const before = new Set(survey?.points.map((point) => point.key));
        later(() => managers(filteredStage, before), 620);
        settledReading(filteredStage, sortingTray, 3050);
      }
    }
    const legendHit = target?.closest<HTMLElement>(
      '[data-testid="chart-legend"] :is(label[for^="checkbox-"], input[id^="checkbox-"])',
    );
    if (legendHit) {
      const chart = legendHit.closest("[data-testid='chart-figure'], figure");
      const legendStage = [...stages.values()].find((entry) => chart?.contains(entry.svg));
      if (legendStage) {
        const fromLabel = legendHit instanceof HTMLLabelElement;
        const id = fromLabel ? legendHit.htmlFor : legendHit.id;
        const now = performance.now();
        const pending = legendStage.legendWatch;
        // Activation via a label also dispatches a click on the input. Only the label event
        // precedes any legend handlers, so retain its snapshot rather than starting over.
        if (!fromLabel && pending?.fromLabel && pending.id === id && now < pending.after - 650)
          return;
        const removeHit = target?.closest('[role="button"]');
        const hidesSeries = Boolean(removeHit && legendHit.contains(removeHit));
        // Preserve the last surveyed stock state without forcing layout inside the click.
        // The committed view is re-read by the settled callbacks below.
        const survey = legendStage.survey;
        const beforePoints = survey?.pointsIncludingFaded ?? [];
        // The controls can commit while a phone's canvas is scrolled off-screen. Observe
        // their stock selection independently of the cast's animation watch and the paint loop.
        const legendRoot = legendHit.closest('[data-testid="chart-legend"]');
        const selection = () =>
          [
            ...(legendRoot?.querySelectorAll<HTMLInputElement>('input[id^="checkbox-"]:checked') ??
              []),
          ]
            .map((input) => input.id)
            .join('|');
        const priorSelection = selection();
        const restoresSeries = fromLabel && !hidesSeries && !priorSelection.split('|').includes(id);
        legendStage.legendWatch = {
          leader: survey && leaderPoint(survey),
          pointsBefore: new Set(beforePoints.map(({ key }) => key)),
          lineup: survey ? lineup(survey) : '',
          until: now + 6600,
          after: now + 900,
          id,
          fromLabel,
          h100: /(?:^|-)h100(?:$|[^0-9])/i.test(id),
          hidesSeries,
          restoresSeries,
        };
        const before = legendStage.viewKey;
        const request = ++legendStage.legendReadingRequest;
        if (hidesSeries || restoresSeries) {
          const showSeparator = (active: Stage, current: Survey) => {
            if (request !== active.legendReadingRequest) return;
            const plotted = read(active, true) ?? current;
            const hasRestoredPoint = plotted.points.some(
              ({ hardware }) =>
                hardware && (id === `checkbox-${hardware}` || id.endsWith(`-${hardware}`)),
            );
            const isChecked = selection().split('|').includes(id);
            // Hover dims lines, so the cached spotlight is not proof of a stock
            // selection change. Wait for both the checkbox and the actual points.
            if (isChecked === restoresSeries && hasRestoredPoint === restoresSeries) {
              separateLast(active, plotted);
            } else if (performance.now() - now < 3500) {
              settledReading(active, showSeparator, 160);
            }
          };
          settledReading(legendStage, showSeparator, 900);
        }
        // A controlled label can commit checked state without a native change event.
        // Keep the original H100 solo delegation, but only once that real selection commits.
        if (restoresSeries) {
          watchArrival(legendStage, legendStage.legendWatch);
        } else if (
          fromLabel &&
          !hidesSeries &&
          legendStage.legendWatch.h100 &&
          priorSelection.split('|').filter(Boolean).length > 1
        ) {
          watchArrival(legendStage, legendStage.legendWatch, true);
        }
        if (survey && hidesSeries) {
          const hiddenReading = (
            active: Stage,
            current: Survey,
            kind: 'kragle-series-off' | 'missing-pants',
          ) => {
            if (request !== active.legendReadingRequest || selection().split('|').includes(id))
              return;
            const displayed = new Set(current.points.map((point) => point.key));
            const removed = beforePoints.filter(
              (point) =>
                Boolean(point.hardware) &&
                (id === `checkbox-${point.hardware}` || id.endsWith(`-${point.hardware}`)) &&
                !displayed.has(point.key),
            );
            const { plot } = visibleSurvey(active, current);
            const anchor = removed
              .filter(
                ({ x, y }) =>
                  x >= plot.left && x <= plot.right && y >= plot.top && y <= plot.bottom,
              )
              .sort((a, b) => (kind === 'missing-pants' ? b.x - a.x : a.y - b.y))[0];
            if (anchor)
              reading(
                active,
                current,
                anchor,
                {
                  type: kind,
                  series: pointMetric(active, anchor).series,
                  count: formatNumber(removed.length),
                },
                [],
                removed,
              );
          };
          settledReading(
            legendStage,
            (active, current) => hiddenReading(active, current, 'kragle-series-off'),
            1500,
          );
          settledReading(
            legendStage,
            (active, current) => hiddenReading(active, current, 'missing-pants'),
            4300,
          );
          if (legendStage.legendWatch.h100) {
            settledReading(
              legendStage,
              (active, current) => {
                if (request !== active.legendReadingRequest || selection().split('|').includes(id))
                  return;
                const painted = read(active, true) ?? current;
                const leader = leaderPoint(painted);
                if (!leader) return;
                const delegation = painted.points.filter(({ series }) => series === leader.series);
                const anchor = delegation.toSorted((a, b) => a.x - b.x || a.y - b.y)[0];
                if (!anchor) return;
                const metric = chartYMetric(active.svg);
                reading(
                  active,
                  painted,
                  anchor,
                  {
                    type: 'duplo-arrival',
                    series: pointMetric(active, anchor).series,
                    count: formatNumber(delegation.length),
                    value: [metric.format(anchor.value), metric.unit].filter(Boolean).join(' '),
                  },
                  [],
                  delegation,
                );
              },
              5900,
            );
          }
        } else if (priorSelection.split('|').filter(Boolean).length > 1) {
          // On a phone these results share a small plot. Give the solo podium
          // and the arriving delegation their turns before the solo-best plate.
          const narrowH100 = legendStage.legendWatch.h100 && window.innerWidth < 640;
          settledReading(
            legendStage,
            (active, current) => {
              if (request === active.legendReadingRequest && selection() === id)
                firstTry(active, current, id);
            },
            narrowH100 ? 8200 : 3900,
          );
        }
        const checkLegendReading = () => {
          if (request !== legendStage.legendReadingRequest || !legendStage.svg.isConnected) return;
          if (selection() !== priorSelection) {
            retireViewReadings(legendStage);
            return;
          }
          if (!fromLabel && before) {
            const current = read(legendStage);
            const key = current && readingViewKey(legendStage, current);
            if (current && key && key !== before) {
              synchronizeView(legendStage, current, key);
              return;
            }
          }
          if (performance.now() - now < 1250) later(checkLegendReading, 90);
        };
        later(checkLegendReading, 45);
        if (fromLabel) settledReading(legendStage, podium, hidesSeries ? 3200 : 1800);
        later(() => crownLeader(legendStage), 550);
        for (const delay of [650, 950, 1350, 1850, 2250, 3000, 4300, 5900]) {
          later(() => {
            if (legendStage.legendWatch) schedule(legendStage, 0);
          }, delay);
        }
      }
    }
    if (target?.closest(LOG_SWITCH)) {
      const scope = target.closest("[data-testid='chart-figure'], figure, section");
      const control = target.closest<HTMLElement>("button[id$='log-scale'][aria-checked='true']");
      for (const other of stages.values()) {
        if (scope && !scope.contains(other.svg)) continue;
        other.gearWatch = performance.now() + 1800;
        schedule(other, 160);
        if (control)
          settledReading(
            other,
            (active, current) => {
              if (control.getAttribute('aria-checked') === 'false') oldestRun(active, current);
            },
            1950,
          );
      }
      return;
    }
    for (const other of stages.values()) {
      recheckPin(other);
      schedule(other, 200);
    }
  };

  /** A pin the chart let go of (Escape, a click elsewhere) is let go of here too. */
  const verifyPin = (stage: Stage) => {
    if (!stage.pinKey) return;
    const scope = stage.svg.closest('[data-testid="chart-figure"]');
    if (
      !scope?.querySelector('[data-testid="point-details-panel"]') &&
      !document.querySelector('[data-chart-tooltip] .pinned-metrics')
    ) {
      setPin(stage, null);
    }
  };
  const recheckPin = (stage: Stage) => {
    if (!stage.pinKey) return;
    // The stock handler runs later in this event. Check after React commits, before the
    // next paint, and once more if the wrapper dismissed in a deferred update.
    requestAnimationFrame(() => {
      if (!disposed && stage.svg.isConnected) verifyPin(stage);
    });
    later(() => verifyPin(stage), 180);
  };

  /** The brick separator on a data point: the brick is pried off, tumbles and snaps back. */
  const pryPoint = (stage: Stage, point: Pt) => {
    const survey = stage.survey;
    if (!survey) return;
    stage.layer.querySelector('.lego-cast-pried')?.remove();
    const brick = document.createElement('i');
    brick.className = 'lego-cast-pried';
    brick.style.setProperty('--lego-cast-color', point.color);
    const home = `translate3d(${Math.round(point.x - 7)}px, ${Math.round(point.y - 5)}px, 0)`;
    const x = Math.max(survey.plot.left + 3, Math.min(survey.plot.right - 30, point.x + 22));
    const y = Math.max(survey.plot.top + 32, Math.min(survey.plot.bottom - 32, point.y - 44));
    const lifted = `translate3d(${Math.round(x)}px, ${Math.round(y)}px, 0) rotate(-18deg)`;
    brick.style.transform = home;
    const tool = movieFigure('separator');
    brick.append(tool);
    stage.layer.append(brick);
    if (prefersReducedMotion()) {
      brick.style.transform = lifted;
      later(() => brick.remove(), 2100);
      return;
    }
    const animation = brick.animate(
      [
        { transform: home },
        { transform: lifted, offset: 0.13 },
        { transform: lifted, offset: 0.86 },
        { transform: home },
      ],
      { duration: 2100, fill: 'both' },
    );
    animation.addEventListener('finish', () => brick.remove());
  };

  const onDouble = (event: MouseEvent) => {
    const stage = stageAt(event.target);
    if (!stage) return;
    rage(stage);
    // Stock double-click restores the framing. Report the visible secant once
    // that transition finishes, just as on wheel zoom and touch pinch.
    const request = ++stage.zoomRequest;
    later(() => {
      if (stage.zoomRequest === request) settledReading(stage, spaceshipSlope, 120);
    }, 1600);
  };

  const afterZoom = (stage: Stage | null) => {
    const now = performance.now();
    if (!stage || now - lastZoom < 3200) return;
    lastZoom = now;
    const request = ++stage.zoomRequest;
    later(() => {
      if (stage.zoomRequest !== request) return;
      stage.survey = read(stage);
      if (stage.survey) synchronizeView(stage, stage.survey);
      vision(stage);
      later(() => {
        if (stage.zoomRequest === request) settledReading(stage, spaceshipSlope, 120);
      }, 1400);
    }, 380);
  };
  const onWheel = (event: WheelEvent) => {
    if (event.shiftKey || event.ctrlKey || event.metaKey) afterZoom(stageAt(event.target));
  };

  const onTouchStart = (event: TouchEvent) => {
    const stage = event.touches.length === 2 ? stageAt(event.target) : null;
    if (stage) pinch = { stage, span: touchSpan(event.touches), moved: false };
  };
  const onTouchMove = (event: TouchEvent) => {
    if (
      pinch &&
      event.touches.length === 2 &&
      Math.abs(touchSpan(event.touches) - pinch.span) > 9
    ) {
      pinch.moved = true;
    }
  };
  const onTouchEnd = () => {
    if (pinch?.moved) afterZoom(pinch.stage);
    pinch = null;
  };

  let precisionGesture = 0;
  const watchPrecision = () => {
    const beforeLabel = precisionLabel();
    const stage = [...stages.values()].find(
      (entry) => entry.svg.isConnected && entry.survey?.points.length,
    );
    const prior = stage && read(stage);
    if (!stage || !prior) return;
    const gesture = ++precisionGesture;
    let lastReading = '';
    const checkPrecision = () => {
      if (gesture !== precisionGesture || !stage.svg.isConnected) return;
      const precision = precisionLabel();
      const current = read(stage);
      if (!precision || precision === beforeLabel || !current || lineup(current) === lineup(prior))
        return;
      const beforeHardware = new Set(prior.points.map((point) => point.hardware));
      const afterHardware = new Set(current.points.map((point) => point.hardware));
      const before = prior.points.filter((point) => afterHardware.has(point.hardware)).length;
      const after = current.points.filter((point) => beforeHardware.has(point.hardware)).length;
      if (!before || !after) return;
      // The precision control and stock canvas settle separately. Mount only after
      // two matching readings, and mark that view current before adding the plate.
      const viewKey = readingViewKey(stage, current);
      const precisionReading = JSON.stringify([precision, viewKey]);
      const stable = precisionReading === lastReading;
      lastReading = precisionReading;
      if (!stable) return;
      synchronizeView(stage, current, viewKey);
      precisionGesture++;
      const stamp = document.createElement('span');
      stamp.className = 'lego-movie-prop lego-movie-octan';
      stamp.dataset.chartCast = 'octan-stamp';
      stamp.append(movieFigure('business'));
      const { plot } = current;
      const oldKeys = new Set(prior.points.map((point) => point.key));
      const shared = current.points.filter((point) => beforeHardware.has(point.hardware));
      const anchor = shared.find((point) => !oldKeys.has(point.key)) ?? shared[0];
      const box = {
        left: Math.max(plot.left, Math.min(anchor.x - 26, plot.right - 53)),
        top: Math.max(plot.top, Math.min(anchor.y - 44, plot.bottom - 47)),
        width: 53,
        height: 47,
      };
      place(stamp, box);
      stage.layer.querySelector('.lego-movie-octan')?.remove();
      stage.layer.append(stamp);
      const event = { type: 'octan', before, after, precision } as const;
      callbacks.onEvent(event);
      moviePlate(stage, current, stamp, anchor, event, anchor.key);
      expireMovie(stage, event, stamp, 7200);
      newLeader(stage, current);
    };
    for (const delay of [540, 940, 1420, 1900, 2350, 2900, 3750, 4300])
      later(checkPrecision, delay);
  };

  const onKey = (event: KeyboardEvent) => {
    if ((event.key === 'Enter' || event.key === ' ') && event.target instanceof Element) {
      if (event.target.closest('[data-testid="precision-multiselect"], [role="option"]'))
        watchPrecision();
      const option = event.target.closest('[data-slot="select-item"][data-value^="y_"]');
      if (option && !event.repeat) watchStockReadingControls(option, null);
    }
    if (event.key !== 'Escape') return;
    for (const stage of stages.values()) recheckPin(stage);
  };

  const onHidden = () => {
    for (const stage of stages.values()) {
      stage.layer.classList.toggle('lego-cast-paused', document.hidden);
      for (const { animation } of stage.loops.values()) {
        if (document.hidden) animation.pause();
        else if (!frozen) animation.play();
      }
    }
  };

  document.addEventListener('pointermove', onMove, {
    capture: true,
    passive: true,
  });
  document.addEventListener('pointerdown', onDown, {
    capture: true,
    passive: true,
  });
  document.addEventListener('pointerleave', onLeave, { passive: true });
  document.addEventListener('click', onClick, { capture: true });
  document.addEventListener('change', onLegendChange, { capture: true });
  document.addEventListener('dblclick', onDouble, { capture: true });
  document.addEventListener('wheel', onWheel, { capture: true, passive: true });
  document.addEventListener('touchstart', onTouchStart, {
    capture: true,
    passive: true,
  });
  document.addEventListener('touchmove', onTouchMove, {
    capture: true,
    passive: true,
  });
  document.addEventListener('touchend', onTouchEnd, {
    capture: true,
    passive: true,
  });
  document.addEventListener('touchcancel', onTouchEnd, {
    capture: true,
    passive: true,
  });
  document.addEventListener('keydown', onKey, { capture: true });
  document.addEventListener('visibilitychange', onHidden);
  const resized = () => {
    for (const stage of stages.values()) schedule(stage, 120);
  };
  window.addEventListener('resize', resized, { passive: true });
  // Charts come and go with routes and tabs; a slow look catches what no paint reports.
  const patrol = window.setInterval(() => {
    if (document.hidden) return;
    scan();
    for (const stage of stages.values()) {
      if (stage.pinKey) verifyPin(stage);
      if (performance.now() - stage.lastSurvey > 1800) schedule(stage, 0);
    }
  }, 1000);
  scan();

  return {
    build: (svg, rebuilt) => {
      const stage = adopt(svg);
      if (!stage) return;
      if (prefersReducedMotion()) {
        if (rebuilt) {
          later(() => {
            stage.survey = read(stage);
            flight(stage);
          }, 560);
        }
        return;
      }
      stage.subject = subjectOf(svg);
      stage.series = new Map();
      for (const pile of stage.piles.values()) pile.remove();
      stage.piles.clear();
      // The chart draws its first frame after this call: give it a moment to have points.
      later(() => buildLine(stage, rebuilt), 60);
    },
    painted: (svg) => {
      const stage = stages.get(svg) ?? adopt(svg);
      if (stage) schedule(stage);
    },
    noticed: (svg, notices) => {
      const stage = stages.get(svg);
      if (!stage?.survey || stage.plates.size === 0) return;
      const stock = [...notices.querySelectorAll('.known-issue-annotation')].map((e) =>
        e.getBoundingClientRect(),
      );
      if (
        [...stage.plates.values()].some(({ label }) => {
          if (!label.isConnected) return false;
          const caption = label.getBoundingClientRect();
          return stock.some((notice) => overlaps(caption, notice));
        })
      ) {
        tilePlates(stage, stage.survey);
      }
    },
    emptied: (element) => {
      let hung = false;
      for (const stage of stages.values()) {
        if (stage.host.closest('figure, [data-testid="scatter-graph"]')?.contains(element)) {
          ghost(stage, true);
          hung = true;
        }
      }
      // No chart is drawn at all when a filter leaves nothing: he haunts the empty state itself.
      if (!hung) soloGhost(element);
    },
    flyover: () => {
      const stage = [...stages.values()].find((entry) => {
        const box = entry.svg.getBoundingClientRect();
        return box.bottom > 0 && box.top < window.innerHeight && entry.survey !== null;
      });
      if (stage) flight(stage, true);
    },
    freeze: (on) => {
      frozen = on;
      if (on) {
        for (const stage of stages.values()) {
          for (const animation of stage.layer.getAnimations({
            subtree: true,
          })) {
            // CSS motion is paused by the sheen's rule; Web Animations need their own pause.
            if (animation instanceof CSSAnimation || animation.playState !== 'running') continue;
            animation.pause();
            glued.add(animation);
          }
        }
      } else {
        for (const animation of glued) {
          const target = (animation.effect as KeyframeEffect | null)?.target;
          if (target?.isConnected && animation.playState === 'paused' && !document.hidden)
            animation.play();
        }
        glued.clear();
        if (!document.hidden) {
          for (const stage of stages.values()) {
            for (const { animation } of stage.loops.values()) animation.play();
          }
        }
      }
    },
    dispose: () => {
      disposed = true;
      glued.clear();
      window.clearInterval(patrol);
      for (const id of timers) window.clearTimeout(id);
      timers.clear();
      document.removeEventListener('pointermove', onMove, { capture: true });
      document.removeEventListener('pointerdown', onDown, { capture: true });
      document.removeEventListener('pointerleave', onLeave);
      document.removeEventListener('click', onClick, { capture: true });
      document.removeEventListener('change', onLegendChange, { capture: true });
      document.removeEventListener('dblclick', onDouble, { capture: true });
      document.removeEventListener('touchstart', onTouchStart, {
        capture: true,
      });
      document.removeEventListener('touchmove', onTouchMove, { capture: true });
      document.removeEventListener('touchend', onTouchEnd, { capture: true });
      document.removeEventListener('touchcancel', onTouchEnd, {
        capture: true,
      });
      document.removeEventListener('wheel', onWheel, { capture: true });
      document.removeEventListener('keydown', onKey, { capture: true });
      document.removeEventListener('visibilitychange', onHidden);
      window.removeEventListener('resize', resized);
      for (const stage of stages.values()) release(stage);
      for (const solo of solos) {
        solo.layer.remove();
        if (solo.position !== null) solo.host.style.position = solo.position;
      }
      solos.length = 0;
    },
  };
}
