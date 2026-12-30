import { ticks as d3Ticks } from 'd3';

import type { TimeSeriesPoint } from '@/hooks/api/use-trace-server-metrics';

export interface ChartSeries {
  name: string;
  data: TimeSeriesPoint[];
  rawData?: TimeSeriesPoint[];
  color: string;
  strokeWidth?: number;
  strokeOpacity?: number;
  hideFromHover?: boolean;
}

export function maxTimeSeriesValue(
  series: readonly ChartSeries[],
  initialValue = Number.NEGATIVE_INFINITY,
): number {
  let maximum = initialValue;
  for (const chartSeries of series) {
    for (const point of chartSeries.data) maximum = Math.max(maximum, point.value);
  }
  return maximum;
}

export function niceAxis(
  max: number,
  { count = 4, integer = false }: { count?: number; integer?: boolean } = {},
): { top: number; ticks: number[] } {
  const span = Number.isFinite(max) && max > 0 ? max : 1;
  let values = d3Ticks(0, span, count);
  if (integer && span >= 1) values = values.filter(Number.isInteger);
  const step = values.length > 1 ? values[1]! - values[0]! : span;
  const last = values.at(-1) ?? 0;
  if (last >= span) return { top: last, ticks: values };
  return { top: last + step, ticks: [...values, last + step] };
}

export type ThroughputSeriesKey = 'input' | 'decode';

export function toggleThroughputSeries(
  selected: ReadonlySet<ThroughputSeriesKey>,
  key: ThroughputSeriesKey,
): ReadonlySet<ThroughputSeriesKey> {
  if (selected.has(key) && selected.size === 1) return selected;
  const next = new Set(selected);
  if (next.has(key)) next.delete(key);
  else next.add(key);
  return next;
}

export function interpAt(data: TimeSeriesPoint[], t: number): number | null {
  if (data.length === 0) return null;
  if (t <= data[0]!.t) return data[0]!.value;
  if (t >= data.at(-1)!.t) return data.at(-1)!.value;
  let lo = 0;
  let hi = data.length - 1;
  while (hi - lo > 1) {
    const mid = (lo + hi) >> 1;
    if (data[mid]!.t <= t) lo = mid;
    else hi = mid;
  }
  const a = data[lo]!;
  const b = data[hi]!;
  if (b.t === a.t) return a.value;
  const frac = (t - a.t) / (b.t - a.t);
  return a.value + (b.value - a.value) * frac;
}

export function rollingAverage(data: TimeSeriesPoint[], windowSize: number): TimeSeriesPoint[] {
  if (data.length === 0 || windowSize <= 1) return data;
  const half = Math.floor(windowSize / 2);
  const out: TimeSeriesPoint[] = Array.from({ length: data.length });
  for (let i = 0; i < data.length; i++) {
    const start = Math.max(0, i - half);
    const end = Math.min(data.length, i + half + 1);
    let sum = 0;
    let n = 0;
    for (let j = start; j < end; j++) {
      sum += data[j]!.value;
      n++;
    }
    out[i] = { t: data[i]!.t, value: n > 0 ? sum / n : 0 };
  }
  return out;
}

export function rollingRatioOfSums(
  numerator: TimeSeriesPoint[],
  denominator: TimeSeriesPoint[],
  windowSize: number,
  upperBound = 1,
): TimeSeriesPoint[] {
  if (denominator.length === 0 || windowSize <= 0) return [];

  const numeratorByT = new Map<number, number>();
  for (const point of numerator) {
    if (!Number.isFinite(point.t) || !Number.isFinite(point.value)) continue;
    numeratorByT.set(point.t, (numeratorByT.get(point.t) ?? 0) + Math.max(0, point.value));
  }

  const rows: { t: number; numerator: number; denominator: number }[] = [];
  for (const point of denominator) {
    if (!Number.isFinite(point.t) || !Number.isFinite(point.value)) continue;
    const previous = rows.at(-1);
    if (previous?.t === point.t) {
      previous.denominator += Math.max(0, point.value);
      continue;
    }
    rows.push({
      t: point.t,
      numerator: numeratorByT.get(point.t) ?? 0,
      denominator: Math.max(0, point.value),
    });
  }
  if (rows.length === 0) return [];

  const numeratorPrefix = new Float64Array(rows.length + 1);
  const denominatorPrefix = new Float64Array(rows.length + 1);
  for (let i = 0; i < rows.length; i++) {
    numeratorPrefix[i + 1] = numeratorPrefix[i]! + rows[i]!.numerator;
    denominatorPrefix[i + 1] = denominatorPrefix[i]! + rows[i]!.denominator;
  }

  const leftSpan = Math.floor((windowSize - 1) / 2);
  const rightSpan = windowSize - leftSpan - 1;
  const boundedUpper = Number.isFinite(upperBound) ? Math.max(0, upperBound) : Infinity;
  const out: TimeSeriesPoint[] = [];
  for (let i = 0; i < rows.length; i++) {
    const start = Math.max(0, i - leftSpan);
    const end = Math.min(rows.length, i + rightSpan + 1);
    const denominatorSum = denominatorPrefix[end]! - denominatorPrefix[start]!;
    if (denominatorSum <= 0) continue;
    const numeratorSum = numeratorPrefix[end]! - numeratorPrefix[start]!;
    out.push({
      t: rows[i]!.t,
      value: Math.min(boundedUpper, Math.max(0, numeratorSum / denominatorSum)),
    });
  }
  return out;
}

export function rollingRatioFromComponents(
  ratio: TimeSeriesPoint[],
  numerator: TimeSeriesPoint[],
  zeroRatioDenominator: TimeSeriesPoint[],
  windowSize: number,
  upperBound = 1,
): TimeSeriesPoint[] {
  const ratioByT = new Map<number, number>();
  for (const point of ratio) {
    if (!Number.isFinite(point.t) || !Number.isFinite(point.value) || point.value < 0) continue;
    ratioByT.set(point.t, point.value);
  }
  const numeratorByT = new Map<number, number>();
  for (const point of numerator) {
    if (!Number.isFinite(point.t) || !Number.isFinite(point.value)) continue;
    numeratorByT.set(point.t, (numeratorByT.get(point.t) ?? 0) + Math.max(0, point.value));
  }
  const fallbackByT = new Map(
    zeroRatioDenominator.map((point) => [point.t, Math.max(0, point.value)]),
  );
  const recoveredNumerator: TimeSeriesPoint[] = [];
  const recoveredDenominator: TimeSeriesPoint[] = [];

  const timeline: number[] = [];
  let ratioIndex = 0;
  let numeratorIndex = 0;
  while (ratioIndex < ratio.length || numeratorIndex < numerator.length) {
    while (ratioIndex < ratio.length && !Number.isFinite(ratio[ratioIndex]!.t)) ratioIndex++;
    while (numeratorIndex < numerator.length && !Number.isFinite(numerator[numeratorIndex]!.t)) {
      numeratorIndex++;
    }
    const ratioT = ratio[ratioIndex]?.t ?? Infinity;
    const numeratorT = numerator[numeratorIndex]?.t ?? Infinity;
    const t = Math.min(ratioT, numeratorT);
    if (!Number.isFinite(t)) break;
    if (timeline.at(-1) !== t) timeline.push(t);
    while (ratio[ratioIndex]?.t === t) ratioIndex++;
    while (numerator[numeratorIndex]?.t === t) numeratorIndex++;
  }

  for (const t of timeline) {
    const pointRatio = ratioByT.get(t);
    const observedNumerator = numeratorByT.get(t) ?? 0;
    if (pointRatio === undefined) {
      if (observedNumerator > 0) {
        recoveredNumerator.push({ t, value: observedNumerator });
        recoveredDenominator.push({ t, value: 0 });
      }
      continue;
    }

    const fallbackDenominator = fallbackByT.get(t) ?? 0;
    const denominator =
      pointRatio > 0 && observedNumerator > 0
        ? observedNumerator / pointRatio
        : fallbackDenominator;
    if (!Number.isFinite(denominator) || denominator <= 0) continue;

    recoveredDenominator.push({ t, value: denominator });
    recoveredNumerator.push({
      t,
      value: observedNumerator > 0 ? observedNumerator : pointRatio * denominator,
    });
  }

  return rollingRatioOfSums(recoveredNumerator, recoveredDenominator, windowSize, upperBound);
}

export function cumulativeAverage(data: TimeSeriesPoint[], burnInS = 0): TimeSeriesPoint[] {
  if (data.length === 0) return data;
  const out: TimeSeriesPoint[] = [];
  const firstT = data[0]!.t;
  let sum = 0;
  for (let i = 0; i < data.length; i++) {
    sum += data[i]!.value;
    if (data[i]!.t - firstT >= burnInS) {
      out.push({ t: data[i]!.t, value: sum / (i + 1) });
    }
  }
  return out;
}

const CACHE_SOURCE_RE = /cache|hit|transfer|reuse/iu;

export function cumulativeUniqueInputTokens(
  promptTokensBySource: Record<string, TimeSeriesPoint[]> | undefined,
): TimeSeriesPoint[] {
  if (!promptTokensBySource) return [];
  const computedByT = new Map<number, number>();
  let sawComputed = false;
  for (const [source, series] of Object.entries(promptTokensBySource)) {
    if (CACHE_SOURCE_RE.test(source)) continue;
    sawComputed = true;
    for (const p of series) computedByT.set(p.t, (computedByT.get(p.t) ?? 0) + p.value);
  }
  if (!sawComputed) return [];
  const out: TimeSeriesPoint[] = [];
  let sum = 0;
  for (const t of [...computedByT.keys()].toSorted((x, y) => x - y)) {
    sum += computedByT.get(t)!;
    out.push({ t, value: sum });
  }
  return out;
}

export function cumulativeDifferenceMonotonic(
  a: TimeSeriesPoint[],
  b: TimeSeriesPoint[],
): TimeSeriesPoint[] {
  const aByT = new Map(a.map((p) => [p.t, p.value]));
  const bByT = new Map(b.map((p) => [p.t, p.value]));
  const allT = [...new Set([...aByT.keys(), ...bByT.keys()])].toSorted((x, y) => x - y);
  const out: TimeSeriesPoint[] = Array.from({ length: allT.length });
  let cumA = 0;
  let cumB = 0;
  let runningMax = 0;
  for (let i = 0; i < allT.length; i++) {
    const t = allT[i]!;
    cumA += aByT.get(t) ?? 0;
    cumB += bByT.get(t) ?? 0;
    const diff = cumA - cumB;
    if (diff > runningMax) runningMax = diff;
    out[i] = { t, value: runningMax };
  }
  return out;
}

function sumSeries(a: TimeSeriesPoint[], b: TimeSeriesPoint[]): TimeSeriesPoint[] {
  // P and D can start at different times or miss a scrape. A missing leg is not zero.
  // Timestamps originate in nanoseconds; discard only floating-point conversion noise.
  const byTime = new Map(b.map(({ t, value }) => [Math.round(t * 1e9), value]));
  const out: TimeSeriesPoint[] = [];
  for (const { t, value } of a) {
    const other = byTime.get(Math.round(t * 1e9));
    if (other !== undefined) out.push({ t, value: value + other });
  }
  return out;
}

export function buildThroughputChartSeries(
  input: TimeSeriesPoint[],
  decode: TimeSeriesPoint[],
  selected: ReadonlySet<ThroughputSeriesKey>,
): ChartSeries[] {
  const series: ChartSeries[] = [];
  if (selected.has('input')) {
    series.push({
      name: 'Input (avg n=50)',
      data: rollingAverage(input, 50),
      color: '#3b82f6',
      strokeWidth: 1.6,
    });
  }
  if (selected.has('decode')) {
    series.push({
      name: 'Decode (avg n=50)',
      data: rollingAverage(decode, 50),
      color: '#f97316',
      strokeWidth: 1.6,
    });
  }
  if (selected.size === 2) {
    series.push({
      name: 'Total running avg (60s burn-in)',
      data: cumulativeAverage(sumSeries(input, decode), 60),
      color: '#ef4444',
      strokeWidth: 3,
    });
  }
  return series;
}

export function validSample({ t, value }: TimeSeriesPoint) {
  return Number.isFinite(t) && Number.isFinite(value);
}

/** Each prompt source's share of all prompt tokens counted so far, at every sampled time. */
export function cumulativeSourceShares(
  sourceSeries: Record<string, TimeSeriesPoint[]>,
): { tValues: number[]; shares: Record<string, (number | null)[]> } | null {
  const entries = Object.entries(sourceSeries)
    .map(([name, data]) => [name, data.filter((p) => validSample(p) && p.value >= 0)] as const)
    .filter(([, v]) => v.length > 0);
  if (entries.length === 0) return null;

  const tValues = [...new Set(entries.flatMap(([, arr]) => arr.map((p) => p.t)))].toSorted(
    (a, b) => a - b,
  );

  // ETL projects rates onto equal-duration ticks, so the common tick width
  // cancels in the share. A gap does not extend the preceding rate.
  const shares: Record<string, (number | null)[]> = {};
  const totals = tValues.map(() => 0);
  for (const [name, arr] of entries) {
    const valByT = new Map<number, number>();
    for (const { t, value } of arr) {
      valByT.set(t, (valByT.get(t) ?? 0) + value);
    }
    let acc: number | null = null;
    shares[name] = tValues.map((t, i) => {
      const value = valByT.get(t);
      if (value !== undefined) acc = (acc ?? 0) + value;
      totals[i]! += acc ?? 0;
      return acc;
    });
  }
  for (const values of Object.values(shares)) {
    for (const [i, count] of values.entries()) {
      values[i] = count !== null && totals[i]! > 0 ? count / totals[i]! : null;
    }
  }
  return { tValues, shares };
}
