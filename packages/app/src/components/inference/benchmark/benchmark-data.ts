import { group as groupBy } from 'd3';
import {
  bracket,
  coversWholeSpeed,
  DEFAULT_SPEED,
  readingsAt,
  compareAt,
  type Pair,
} from './benchmark-scale';
import type { InferenceData } from '@/components/inference/types';
import { overlaySource } from './overlay-ranking';
import { scatterSeriesKey } from '@/components/inference/utils/point-identity';
import { comparisonEntryDate } from '@/components/inference/utils/comparisonEntry';
import { chartFrontier } from '@/components/inference/utils/powerCurves';
import { systemGpu } from '@/components/inference/utils/system-readings';
import { isPreviewResult } from '@/lib/benchmarks/preview-results';
import { getInferenceHardwareConfig } from '@/lib/benchmarks/inference-labels';
import { overlayRunIndex } from '@/lib/charts/overlay-run-style';

export {
  speedRanges,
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

/** Exact readings use just one run. Between runs the monotone interpolator
 * also uses the previous and following samples for the two endpoint slopes. */
export function samplingAt(row: Reading, speed: number) {
  const points = bracket(row.points, speed);
  const previews = row.runIndex === null ? points.filter(isPreviewResult) : [];
  const exact = points.some((point) => point.x === speed);
  let preview = previews.length > 0;
  if (!exact && !preview && row.runIndex === null && row.preview && points.length === 2) {
    const first = row.points.indexOf(points[0]);
    preview = [row.points[first - 1], row.points[first + 2]].some(
      (point) => point && isPreviewResult(point),
    );
  }
  return { row, points, previews, exact, preview };
}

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

export function bounds(curves: readonly Curve[]) {
  const supported = curves.filter(coversWholeSpeed);
  if (supported.length === 0) return null;
  return {
    min: Math.max(1, Math.ceil(Math.min(...supported.map((c) => c.points[0].x)))),
    max: Math.floor(Math.max(...supported.map((c) => c.points.at(-1)!.x))),
  };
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
