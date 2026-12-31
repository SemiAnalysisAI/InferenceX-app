import { interpolateForGPU } from '@/components/calculator/interpolation';
import type { GPUDataPoint, InterpolatedResult } from '@/components/calculator/types';
import type { SsrInterpolatedRow } from '@/lib/compare/compare-ssr';

export interface CompareTableData {
  defaultTargets: number[];
  ssrRows: SsrInterpolatedRow[];
  interactivityRange: { min: number; max: number };
}

export function emptyCompareTableData(): CompareTableData {
  return { defaultTargets: [], ssrRows: [], interactivityRange: { min: 0, max: 100 } };
}

/**
 * Cost per million tokens at two or three significant figures, shared by the prose and the table.
 * A chip without a published rate has its cost stored as 0, which is not a price.
 */
export function fmtCost(v: number): string {
  if (!(v > 0)) return 'N/A';
  if (v >= 10) return `$${v.toFixed(1)}`;
  if (v >= 0.1) return `$${v.toFixed(2)}`;
  // Cache-heavy AgentX runs cost fractions of a cent, which fixed decimals round together.
  return `$${v.toPrecision(2)}`;
}

export function fmtTput(v: number): string {
  return Math.round(v).toLocaleString('en-US');
}

function interactivityRangeOf(pts: GPUDataPoint[]): { min: number; max: number } | null {
  if (pts.length === 0) return null;
  let min = Infinity;
  let max = -Infinity;
  for (const p of pts) {
    if (p.interactivity < min) min = p.interactivity;
    if (p.interactivity > max) max = p.interactivity;
  }
  return { min, max };
}

interface InteractivityRange {
  min: number;
  max: number;
}

function overlapOf(a: InteractivityRange, b: InteractivityRange): InteractivityRange | null {
  const min = Math.max(a.min, b.min);
  const max = Math.min(a.max, b.max);
  return min < max ? { min, max } : null;
}

/** Interactivity span where both sides have measured points, or null when there is none. */
export function sharedInteractivityRange(
  pointsA: GPUDataPoint[],
  pointsB: GPUDataPoint[],
): InteractivityRange | null {
  const rangeA = interactivityRangeOf(pointsA);
  const rangeB = interactivityRangeOf(pointsB);
  return rangeA && rangeB ? overlapOf(rangeA, rangeB) : null;
}

const isChipSeries = (hwKey: string, gpu: string) => hwKey === gpu || hwKey.startsWith(`${gpu}_`);

/** The two chips of a comparison, each pooling every engine that ran on it. */
export function splitPointsByGpu(
  points: GPUDataPoint[],
  a: string,
  b: string,
): { pointsA: GPUDataPoint[]; pointsB: GPUDataPoint[] } {
  return {
    pointsA: points.filter((point) => isChipSeries(point.hwKey, a)),
    pointsB: points.filter((point) => isChipSeries(point.hwKey, b)),
  };
}

/** One chip's runs at each of two precisions. */
export function splitPointsByPrecision(
  points: GPUDataPoint[],
  gpu: string,
  precA: string,
  precB: string,
): { pointsA: GPUDataPoint[]; pointsB: GPUDataPoint[] } {
  const own = points.filter((point) => isChipSeries(point.hwKey, gpu));
  return {
    pointsA: own.filter((point) => point.precision === precA),
    pointsB: own.filter((point) => point.precision === precB),
  };
}

/** Runs with a speculative decoding method and runs without one. AgentX series keys leave the method out. */
export function splitPointsBySpecMethod(
  points: GPUDataPoint[],
  gpu: string,
  precision: string | null,
  method: string,
): { pointsA: GPUDataPoint[]; pointsB: GPUDataPoint[] } {
  const pointsA: GPUDataPoint[] = [];
  const pointsB: GPUDataPoint[] = [];
  for (const point of points) {
    const row = point.sourceRow;
    if (row?.hardware !== gpu) continue;
    if (precision !== null && row.precision !== precision) continue;
    if (row.spec_method === method) pointsA.push(point);
    else if (row.spec_method === 'none') pointsB.push(point);
  }
  return { pointsA, pointsB };
}

/**
 * One side at a target: the best of its chart lines there, or null when none of its runs was
 * that fast. One curve through the runs of every engine would sink to the weaker engine
 * wherever the better one has no run.
 */
export function resultAtTarget(points: GPUDataPoint[], target: number): InterpolatedResult | null {
  const lines = new Map<string, GPUDataPoint[]>();
  for (const point of points) {
    const key = `${point.hwKey}|${point.precision}`;
    const line = lines.get(key);
    if (line) line.push(point);
    else lines.set(key, [point]);
  }

  let best: InterpolatedResult | null = null;
  for (const line of lines.values()) {
    // Targets are whole numbers, so a run that rounds to the target reaches it.
    if (!line.some((p) => Math.round(p.interactivity) >= target)) continue;
    const result = interpolateForGPU(line, target, 'interactivity_to_throughput', 'costh');
    if (result && (!best || result.value > best.value)) {
      best = { ...result, precision: line[0].precision };
    }
  }
  return best;
}

/**
 * Default target columns, interpolated cells, and input range for the two sides of a
 * comparison. The server uses it for the default sequence and the client uses it for
 * any other sequence, so both produce the same columns from the same points.
 */
export function compareTableDataFromPoints(
  pointsA: GPUDataPoint[],
  pointsB: GPUDataPoint[],
): CompareTableData {
  const rangeA = interactivityRangeOf(pointsA) ?? interactivityRangeOf(pointsB);
  const rangeB = interactivityRangeOf(pointsB) ?? rangeA;
  if (!rangeA || !rangeB) return emptyCompareTableData();

  const shared = overlapOf(rangeA, rangeB);
  const { min, max } = shared ?? {
    min: Math.min(rangeA.min, rangeB.min),
    max: Math.max(rangeA.max, rangeB.max),
  };
  const interactivityRange = { min: Math.ceil(min), max: Math.floor(max) };

  // Sides without a shared span start at the top speed of the slower one, where both have a result.
  const slowerTop = Math.min(rangeA.max, rangeB.max);
  const targets = shared
    ? [0.25, 0.5, 0.75].map((share) => min + (max - min) * share)
    : [0, 1 / 3, 2 / 3].map((share) => slowerTop + (max - slowerTop) * share);
  const defaultTargets = [...new Set(targets.map((target) => Math.round(target)))];

  const ssrRows: SsrInterpolatedRow[] = defaultTargets.map((target) => ({
    target,
    a: resultAtTarget(pointsA, target),
    b: resultAtTarget(pointsB, target),
  }));

  return { defaultTargets, ssrRows, interactivityRange };
}

/** The chart lines behind the table's default columns. */
export function tableHwKeys({ ssrRows }: CompareTableData): string[] {
  return ssrRows.flatMap(({ a, b }) => [a, b]).flatMap((result) => (result ? [result.hwKey] : []));
}

export interface CompareTableViewInput {
  /** Table the server rendered for `ssrScenario`. */
  ssrTableData: CompareTableData;
  /** Sequence the server computed `ssrTableData` for; null when it found no data. */
  ssrScenario: string | null;
  /** Model the server computed `ssrTableData` for; undefined when it is not a known model. */
  ssrModel: string | undefined;
  /** Precisions the server computed `ssrTableData` for. */
  ssrPrecisions: readonly string[];
  /** Sequence requested by the controls, before availability resolves it. */
  selectedScenario: string;
  /** Sequence the client fetches rows for. */
  effectiveScenario: string;
  scenarioResolved: boolean;
  /** Model the controls select, which the client fetches rows for. */
  selectedModel: string;
  /** Precisions requested by the controls, before availability resolves them. */
  selectedPrecisions: readonly string[];
  /** Precisions the client fetches rows for. */
  effectivePrecisions: readonly string[];
  /** True while the controls show the latest run, which is the only run the server reads. */
  latestRun: boolean;
  /** Client rows for `effectiveScenario`, split into the two compared sides. */
  pointsA: GPUDataPoint[];
  pointsB: GPUDataPoint[];
  /** Interactivity range of all client rows, or null before any rows load. */
  clientInteractivityRange: { min: number; max: number } | null;
  loading: boolean;
  error: string | null;
}

const NO_POINTS: GPUDataPoint[] = [];

export type CompareTableView =
  | {
      status: 'table';
      /** Remounts the table, and so resets its target columns, when the data source changes. */
      key: string;
      data: CompareTableData;
      interactivityRange: { min: number; max: number };
      pointsA: GPUDataPoint[];
      pointsB: GPUDataPoint[];
    }
  | { status: 'ssr-empty' }
  | { status: 'loading' }
  | { status: 'error' }
  | { status: 'empty' };

/**
 * Precisions the table actually shows when it is pinned to one page precision: other
 * control precisions only change the chart, so they must not count as a different selection.
 */
export function pinTablePrecisions(list: string[], pinned: string | null): string[] {
  return pinned !== null && list.includes(pinned) ? [pinned] : list;
}

/**
 * Decides what the compare table shows. Server-rendered cells and the server's empty
 * state describe only the server's sequence, model, precisions, and latest run, so they
 * are used only while the controls show exactly that selection. Any other selection shows
 * the client's loading, error, empty, or table state.
 */
export function resolveCompareTableView({
  ssrTableData,
  ssrScenario,
  ssrModel,
  ssrPrecisions,
  selectedScenario,
  effectiveScenario,
  scenarioResolved,
  selectedModel,
  selectedPrecisions,
  effectivePrecisions,
  latestRun,
  pointsA,
  pointsB,
  clientInteractivityRange,
  loading,
  error,
}: CompareTableViewInput): CompareTableView {
  // Before availability resolves, the client may still be fetching the app default sequence,
  // so its rows describe neither the controls nor the server table.
  const clientScenario = scenarioResolved ? effectiveScenario : selectedScenario;
  const clientPrecisions = scenarioResolved ? effectivePrecisions : selectedPrecisions;
  // With no server sequence the server found no data for its model at all, so its empty
  // state holds for any precision of that model until the client resolves its sequence.
  const matchesSsr =
    latestRun &&
    selectedModel === ssrModel &&
    (ssrScenario === null
      ? !scenarioResolved
      : clientScenario === ssrScenario &&
        clientPrecisions.length === ssrPrecisions.length &&
        clientPrecisions.every((p) => ssrPrecisions.includes(p)));

  if (matchesSsr) {
    if (ssrTableData.defaultTargets.length === 0) return { status: 'ssr-empty' };
    return {
      status: 'table',
      key: 'ssr',
      data: ssrTableData,
      interactivityRange:
        scenarioResolved && clientInteractivityRange
          ? clientInteractivityRange
          : ssrTableData.interactivityRange,
      pointsA: scenarioResolved ? pointsA : NO_POINTS,
      pointsB: scenarioResolved ? pointsB : NO_POINTS,
    };
  }

  if (!scenarioResolved) return { status: 'loading' };
  if (pointsA.length > 0 || pointsB.length > 0) {
    const data = compareTableDataFromPoints(pointsA, pointsB);
    return {
      status: 'table',
      key: `client:${selectedModel}:${effectiveScenario}:${effectivePrecisions.join(',')}`,
      data,
      interactivityRange: data.interactivityRange,
      pointsA,
      pointsB,
    };
  }
  if (error) return { status: 'error' };
  if (loading) return { status: 'loading' };
  return { status: 'empty' };
}
