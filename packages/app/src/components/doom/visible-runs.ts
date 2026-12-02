import type { SectorDot, XY } from './sector-map';

export type VisibleRunCandidate = SectorDot & {
  opacity?: number;
  interactive?: boolean;
  unofficial?: boolean;
};

export interface VisibleRunFilterState {
  /** Legend checkbox map (`hwKey -> checked`). Unchecked series (`false`) are strictly excluded. */
  legendState?: ReadonlyMap<string, boolean> | null;
  /** Optional active ammo/precision buckets (`cell`, `rkt`, `shel`, `bull`). */
  activeAmmoBuckets?: ReadonlySet<string> | null;
  activeAmmo?: ReadonlySet<string> | null;
  /** Optional normalized chip/config substring filter. */
  chipNeedle?: string;
}

export interface VisibleParetoSelection<T extends VisibleRunCandidate = SectorDot> {
  visibleRuns: T[];
  frontierDots: T[];
  apex: T;
  tail: T;
}

const MIN_VISIBLE_OPACITY = 0.05;

export function normalizeHwSeriesId(hw: string | undefined | null): string {
  return String(hw ?? '')
    .trim()
    .toLowerCase();
}

export function isRunDrawnAndActive(
  dot: VisibleRunCandidate | null | undefined,
  filter?: VisibleRunFilterState,
): dot is VisibleRunCandidate {
  if (!dot) return false;
  if (dot.key === 'empty') return false;
  if (dot.unofficial === true) return false;
  if (dot.interactive === false) return false;
  if (
    typeof dot.opacity === 'number' &&
    (!Number.isFinite(dot.opacity) || dot.opacity <= MIN_VISIBLE_OPACITY)
  ) {
    return false;
  }
  if (!Number.isFinite(dot.x) || !Number.isFinite(dot.y)) return false;
  if (!Number.isFinite(dot.xVal) || !Number.isFinite(dot.yVal)) return false;

  const legend = filter?.legendState;
  if (legend && legend.size > 0 && dot.hw) {
    if (legend.has(dot.hw) && legend.get(dot.hw) === false) return false;
    const normHw = normalizeHwSeriesId(dot.hw);
    for (const [k, on] of legend) {
      if (!on && normalizeHwSeriesId(k) === normHw) return false;
    }
  }

  const buckets = filter?.activeAmmoBuckets ?? filter?.activeAmmo;
  if (buckets && buckets.size > 0 && dot.ammo && !buckets.has(dot.ammo)) {
    return false;
  }

  if (filter?.chipNeedle) {
    const needle = filter.chipNeedle.replaceAll(/[^a-z0-9]/gi, '').toLowerCase();
    if (needle) {
      const hay = `${dot.hw} ${dot.hwLabel} ${dot.displayName} ${dot.shortName}`
        .replaceAll(/[^a-z0-9]/gi, '')
        .toLowerCase();
      const skuPrefix = (dot.hw.split('_')[0] ?? '').toLowerCase();
      if (!hay.includes(needle) && !(skuPrefix && needle.includes(skuPrefix))) {
        return false;
      }
    }
  }

  return true;
}

/**
 * Shared single-source selector for drawn chart runs.
 * Strictly excludes hidden (`opacity <= 0.05` or `interactive === false`) and legend-unchecked runs,
 * and returns runs in deterministic data order independent of DOM node order.
 */
export function selectVisibleRuns<T extends VisibleRunCandidate>(
  candidates: readonly T[],
  filter?: VisibleRunFilterState,
): T[] {
  const out: T[] = [];
  const seenKeys = new Set<string>();
  for (const cand of candidates) {
    if (!isRunDrawnAndActive(cand, filter)) continue;
    const dedupeKey =
      cand.key ||
      `${cand.hw}|${cand.precision}|${cand.conc}|${cand.xVal.toFixed(6)}|${cand.yVal.toFixed(6)}`;
    if (seenKeys.has(dedupeKey)) continue;
    seenKeys.add(dedupeKey);
    out.push(cand);
  }
  out.sort(
    (a, b) =>
      a.xVal - b.xVal ||
      b.yVal - a.yVal ||
      a.conc - b.conc ||
      a.hw.localeCompare(b.hw) ||
      a.key.localeCompare(b.key),
  );
  return out;
}

export function runMetricScore(dot: VisibleRunCandidate, costMetric: boolean): number {
  if (dot.yVal > 0) return dot.yVal;
  if (costMetric && dot.cost > 0) return dot.cost;
  return Math.max(0, dot.rate);
}

/**
 * Pure data-order ranking of visible runs for the active Y metric (cost: lowest positive wins;
 * throughput/efficiency: highest wins). Never uses DOM order or pixel coordinates.
 */
export function rankVisibleRuns<T extends VisibleRunCandidate>(
  candidates: readonly T[],
  costMetric: boolean,
  filter?: VisibleRunFilterState,
): T[] {
  const vis = selectVisibleRuns(candidates, filter);
  return [...vis].sort((u, v) => {
    const su = runMetricScore(u, costMetric);
    const sv = runMetricScore(v, costMetric);
    if (costMetric) {
      const uPos = su > 0;
      const vPos = sv > 0;
      if (uPos !== vPos) return uPos ? -1 : 1;
      if (Math.abs(su - sv) > 1e-12) return su - sv;
    } else if (Math.abs(sv - su) > 1e-12) {
      return sv - su;
    }
    return (
      v.xVal - u.xVal || bConcTie(u, v) || u.hw.localeCompare(v.hw) || u.key.localeCompare(v.key)
    );
  });
}

function bConcTie(u: VisibleRunCandidate, v: VisibleRunCandidate): number {
  return u.conc - v.conc;
}

export function selectVisibleLeader<T extends VisibleRunCandidate>(
  candidates: readonly T[],
  costMetric: boolean,
  filter?: VisibleRunFilterState,
): T | null {
  const ranked = rankVisibleRuns(candidates, costMetric, filter);
  return ranked[0] ?? null;
}

/**
 * Chooses the #2 runner-up purely from data values (preferring a distinct hardware series,
 * then distinct run key), never by pixel distance, so scale toggles and viewport width
 * never alter the compared pair.
 */
export function selectRunnerUpFromData<T extends VisibleRunCandidate>(
  candidates: readonly T[],
  costMetric: boolean,
  seriesKeyOf: (d: T) => string = (d) => d.hw,
  filter?: VisibleRunFilterState,
): { lead: T; runner: T } | null {
  const ranked = rankVisibleRuns(candidates, costMetric, filter);
  if (ranked.length < 2) return null;
  const lead = ranked[0]!;
  const leadSeries = seriesKeyOf(lead);
  const runner =
    ranked.find((d) => seriesKeyOf(d) !== leadSeries) ??
    ranked.find((d) => d.key !== lead.key) ??
    ranked[1]!;
  return { lead, runner };
}

/**
 * Computes the visible Pareto frontier, #1 apex run, and furthest frontier tail run
 * strictly from visible + legend-active runs (`selectVisibleRuns`). Hidden (`opacity: 0`)
 * runs are never admitted even when their projected coordinates sit near the SVG frontier path.
 */
export function computeVisibleParetoRuns<T extends VisibleRunCandidate>(
  candidates: readonly T[],
  opts: {
    costMetric: boolean;
    latencyX?: boolean;
    filter?: VisibleRunFilterState;
    paretoPolyPts?: readonly XY[] | null;
    polySnapPx?: number;
  },
): VisibleParetoSelection<T> | null {
  const visibleRuns = selectVisibleRuns(candidates, opts.filter);
  if (visibleRuns.length === 0) return null;

  const { costMetric, latencyX = false, paretoPolyPts, polySnapPx = 12 } = opts;

  // Mathematical non-dominated Pareto sweep in data space (xVal, yVal) across visibleRuns only.
  const sweepOrder = [...visibleRuns].sort((a, b) => {
    const xCmp = latencyX ? a.xVal - b.xVal : b.xVal - a.xVal;
    if (Math.abs(xCmp) > 1e-12) return xCmp;
    const su = runMetricScore(a, costMetric);
    const sv = runMetricScore(b, costMetric);
    return costMetric ? su - sv : sv - su;
  });

  const mathFrontier: T[] = [];
  let bestMetric = costMetric ? Infinity : -Infinity;
  for (const d of sweepOrder) {
    const score = runMetricScore(d, costMetric);
    if (score <= 0) continue;
    const improves = costMetric ? score < bestMetric - 1e-9 : score > bestMetric + 1e-9;
    if (improves) {
      mathFrontier.push(d);
      bestMetric = score;
    }
  }

  let frontierDots: T[] = mathFrontier.length > 0 ? [...mathFrontier] : [visibleRuns[0]!];

  // If the stock global-pareto-frontier SVG polyline is present, intersect ONLY visibleRuns (never hiddenDots),
  // and always retain mathFrontier's visible #1 apex & tail so tight 390px spacing never picks a dominated point.
  if (paretoPolyPts && paretoPolyPts.length >= 2) {
    const snapped: T[] = [];
    for (const d of visibleRuns) {
      const near = paretoPolyPts.some((p) => Math.hypot(d.x - p.x, d.y - p.y) <= polySnapPx);
      if (near && !snapped.some((m) => m.key === d.key)) {
        snapped.push(d);
      }
    }
    if (snapped.length >= 2 && mathFrontier.length >= 2) {
      // Merge mathFrontier with snapped visible points that are also non-dominated within 0.5% tolerance.
      const byKey = new Map<string, T>();
      for (const m of mathFrontier) byKey.set(m.key, m);
      for (const s of snapped) {
        const dominated = mathFrontier.some((m) => {
          if (m.key === s.key) return false;
          const xBetterOrEq = latencyX ? m.xVal <= s.xVal + 1e-9 : m.xVal >= s.xVal - 1e-9;
          const mScore = runMetricScore(m, costMetric);
          const sScore = runMetricScore(s, costMetric);
          const yStrictlyBetter = costMetric ? mScore < sScore * 0.998 : mScore > sScore * 1.002;
          return xBetterOrEq && yStrictlyBetter;
        });
        if (!dominated) byKey.set(s.key, s);
      }
      frontierDots = [...byKey.values()];
    }
  }

  frontierDots.sort((a, b) => a.xVal - b.xVal || a.x - b.x || a.key.localeCompare(b.key));

  const rankedFrontier = rankVisibleRuns(frontierDots, costMetric);
  const apex = rankedFrontier[0] ?? rankVisibleRuns(visibleRuns, costMetric)[0]!;

  // Choose tail from data X-span across frontierDots (or visibleRuns if single-point frontier) so 390 and 1440 agree.
  const tailPool = frontierDots.length >= 2 ? frontierDots : visibleRuns;
  const tail =
    [...tailPool].sort(
      (u, v) =>
        Math.abs(v.xVal - apex.xVal) - Math.abs(u.xVal - apex.xVal) ||
        Math.hypot(v.x - apex.x, v.y - apex.y) - Math.hypot(u.x - apex.x, u.y - apex.y),
    )[0] ??
    frontierDots.at(-1) ??
    apex;

  return { visibleRuns, frontierDots, apex, tail };
}
