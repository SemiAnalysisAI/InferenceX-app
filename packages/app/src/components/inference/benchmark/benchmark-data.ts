import { group as groupBy } from 'd3';
import { DEFAULT_SPEED, readingsAt, compareAt, type Pair } from './benchmark-scale';
import type { InferenceData, OverlayData } from '@/components/inference/types';
import { bestSeriesPerSkuOnce } from '@/components/inference/utils/best-series-per-sku';
import { scatterSeriesKey } from '@/components/inference/utils/point-identity';
import { comparisonEntryDate } from '@/components/inference/utils/comparisonEntry';
import { chartFrontier } from '@/components/inference/utils/powerCurves';
import {
  applyQuickFilters,
  matchesQuickFilters,
  quickFiltersActive,
  type QuickFilters,
} from '@/components/inference/utils/quickFilters';
import { systemGpu } from '@/components/inference/utils/system-readings';
import { isPreviewResult } from '@/lib/benchmarks/preview-results';
import { getInferenceHardwareConfig } from '@/lib/benchmarks/inference-labels';
import { overlayRunIndex } from '@/lib/charts/overlay-run-style';

export {
  DEFAULT_SPEED,
  bracket,
  formatValue,
  percent,
  plotWindow,
  readingsAt,
  compareAt,
  reversalAtTick,
  type Pair,
} from './benchmark-scale';

export interface BenchmarkRows {
  officialRows: InferenceData[];
  overlayRows: InferenceData[];
}

const overlaySource = (point: InferenceData) => point.run_url || 'unofficial';

// The overlay legend has one switch per hardware key across all runs. Score
// each run separately, then keep that run's own winners even when the same
// key wins elsewhere. The union only controls which legend keys start enabled.
export function bestPerRun<T extends OverlayData>(
  overlay: T,
  precisions: readonly string[],
  filters: QuickFilters,
) {
  const rows = [...overlay.data, ...(overlay.clippedData ?? []).map(({ point }) => point)];
  const groups = groupBy(rows, overlaySource);
  // A single unfiltered run can reuse the chart's cached SKU scores. For a filtered
  // run, score the eligible points first so a hidden configuration cannot win.
  const filtered = quickFiltersActive(filters);
  if (groups.size < 2 && !filtered) return null;
  const winners = new Map<string, Set<string>>();
  const keys = new Set<string>();
  for (const [run, points] of groups) {
    const best = bestSeriesPerSkuOnce(applyQuickFilters(points, filters), 'upper_left', precisions);
    winners.set(run, best);
    for (const key of best) keys.add(key);
  }
  const keep = (point: InferenceData) => {
    if (filtered && !matchesQuickFilters(point, filters)) return false;
    const best = winners.get(overlaySource(point));
    return !best?.size || best.has(String(point.hwKey));
  };
  return {
    keys,
    overlay: {
      ...overlay,
      data: overlay.data.filter(keep),
      tableData: overlay.tableData?.filter(keep),
      clippedData: overlay.clippedData?.filter(({ point }) => keep(point)),
    },
  };
}

export interface Curve {
  source: string;
  runIndex: number | null;
  gpu: string;
  name: string;
  hwKey: string;
  framework: string;
  label: string;
  precision: string;
  date: string;
  preview: boolean;
  points: InferenceData[];
}

export type Reading = Curve & { value: number };

// The selected official snapshot may be unrelated to an uploaded run.
// A mixed overlay has no single date. Each curve retains its own date.
export function overlayDate(curves: readonly Curve[]): string {
  const dates = new Set(curves.map((curve) => comparisonEntryDate(curve.date)));
  return dates.size === 1 ? comparisonEntryDate(curves[0].date) : '';
}

export interface BenchmarkSelection {
  source: string;
  target: number | null;
  pair: Pair | null;
}

export interface Match {
  subject: Reading;
  baseline: Reading;
  change: number;
}
export type Pricing = 'own' | 'use' | 'rental' | 'chip';

export function pricingFor(metric: string, basis: string): Pricing {
  if (metric === 'y_tpPerGpu') return 'chip';
  if (metric === 'y_tokensPerDollarR') return 'rental';
  return basis === 'by-use' ? 'use' : 'own';
}

// Only the three higher-is-better metrics over P90 interactivity reach this view.
// Use the plotted frontier for each series, retaining actual run dates on stitched points.
export function benchmarkCurves(
  rows: BenchmarkRows,
  model: string,
  runIndexByUrl: Record<string, number>,
): Curve[] {
  const curves: Curve[] = [];
  function collect(source: string, runIndex: number | null, points: InferenceData[]) {
    const byCurve = groupBy(points, (point) =>
      JSON.stringify([scatterSeriesKey(point), point.curve_date ?? point.date]),
    );
    for (const bucket of byCurve.values()) {
      const frontier = chartFrontier(bucket, 'upper_left').toSorted((a, b) => a.x - b.x);
      const first = frontier[0];
      if (!first) continue;
      const { hwKey, precision } = first;
      const config = getInferenceHardwareConfig(hwKey, model, bucket);
      curves.push({
        source,
        runIndex,
        hwKey,
        precision,
        gpu: systemGpu(hwKey),
        name: config.label,
        framework: first.framework || '',
        label: config.suffix?.replaceAll(/^\(|\)$/gu, '') || first.framework || hwKey,
        date: first.curve_date ?? first.date,
        preview: runIndex === null && frontier.some(isPreviewResult),
        points: frontier,
      });
    }
  }
  collect('official', null, rows.officialRows);
  for (const [url, points] of groupBy(rows.overlayRows, overlaySource)) {
    collect(url, overlayRunIndex(url, runIndexByUrl), points);
  }
  return curves;
}

function coversWholeSpeed(curve: Curve) {
  return (
    curve.points.length > 1 && Math.max(1, Math.ceil(curve.points[0].x)) <= curve.points.at(-1)!.x
  );
}

export function bounds(curves: readonly Curve[]) {
  const supported = curves.filter(coversWholeSpeed);
  if (supported.length === 0) return null;
  return {
    min: Math.max(1, Math.ceil(Math.min(...supported.map((c) => c.points[0].x)))),
    max: Math.floor(Math.max(...supported.map((c) => c.points.at(-1)!.x))),
  };
}

/** Whole target speeds, excluding gaps. A comparison needs both systems in the same source. */
export function speedRanges(curves: readonly Curve[], pair: Pair | null) {
  if (pair && pair.subject === pair.baseline) return [];
  const eligible = curves.filter(coversWholeSpeed);
  const ranges: { min: number; max: number }[] = [];
  for (const first of eligible) {
    if (pair && first.gpu !== pair.subject) continue;
    for (const second of pair ? eligible : [first]) {
      if (pair && (second.gpu !== pair.baseline || second.source !== first.source)) continue;
      const min = Math.max(1, Math.ceil(first.points[0].x), Math.ceil(second.points[0].x));
      const max = Math.min(Math.floor(first.points.at(-1)!.x), Math.floor(second.points.at(-1)!.x));
      if (min <= max) ranges.push({ min, max });
    }
  }
  const merged: typeof ranges = [];
  for (const range of ranges.sort((a, b) => a.min - b.min)) {
    const last = merged.at(-1);
    if (last && range.min <= last.max + 1) last.max = Math.max(last.max, range.max);
    else merged.push(range);
  }
  return merged;
}

/** Use 350 where available. On a slower model choose the covered speed with the most systems. */
export function startingSpeed(curves: readonly Curve[]) {
  const eligible = curves.filter(coversWholeSpeed);
  const targets = new Set([
    DEFAULT_SPEED,
    ...eligible.map((c) => Math.max(1, Math.ceil(c.points[0].x))),
  ]);
  let speed = DEFAULT_SPEED,
    best = 0;
  for (const at of targets) {
    const coverage = new Set(
      eligible.filter((c) => at >= c.points[0].x && at <= c.points.at(-1)!.x).map((c) => c.gpu),
    ).size;
    if (at === DEFAULT_SPEED && coverage > 0) return DEFAULT_SPEED;
    if (coverage > best) {
      best = coverage;
      speed = at;
    }
  }
  return speed;
}

// The overlay provider publishes both the run URL and its numeric ID. Keep
// the tab present when a metric has no values for this run. A changed set of
// requested runs remounts the workspace, clearing its price history.
export function sourceGroups(curves: readonly Curve[], runIndexByUrl: Record<string, number>) {
  const bySource = groupBy(curves, (row) => row.source);
  const sources = new Map<string, { runIndex: number | null; curves: Curve[] }>([
    ['official', { runIndex: null, curves: bySource.get('official') ?? [] }],
  ]);
  const registered = new Map<number, string>();
  for (const [key, index] of Object.entries(runIndexByUrl)) {
    if (!registered.has(index) || !/^\d+$/u.test(key)) registered.set(index, key);
  }
  for (const [index, key] of [...registered].sort(([a], [b]) => a - b)) {
    sources.set(key, { runIndex: index, curves: [] });
  }
  for (const [source, rows] of bySource) {
    const { runIndex } = rows[0];
    if (runIndex === null) continue;
    const key = registered.get(runIndex);
    // Don't conflate two unrelated URLs that lack a registered run index.
    const id = /\/runs\/(?<runId>\d+)/u.exec(source)?.groups?.runId;
    const known = Object.hasOwn(runIndexByUrl, source) || (id && Object.hasOwn(runIndexByUrl, id));
    sources.set(known && key ? key : source, { runIndex, curves: rows });
  }
  return sources;
}

export function hasReading(curves: Curve[], pair: Pair | null, speed: number) {
  const readings = readingsAt(curves, speed);
  return pair ? compareAt(readings, pair) !== null : readings.length > 0;
}

export function systems(curves: readonly Curve[]) {
  return [...new Map(curves.map((c) => [c.gpu, c.name])).entries()];
}
