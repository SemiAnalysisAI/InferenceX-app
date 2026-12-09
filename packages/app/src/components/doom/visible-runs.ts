import { bestYFirst, stockGlobalFrontier, type StockGoals } from '@/components/effects/chart-goals';
import type { SectorDot } from './sector-map';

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

/** The axis directions the stock chart uses; build them with `readStockGoals()` / `stockGoals()`. */
export type RankGoals = Pick<StockGoals, 'maximizeX' | 'maximizeY'>;

/**
 * Pure data-order ranking of visible runs, best first under the stock chart's goals (lower y wins
 * on cost, energy and power metrics). Runs without a positive y sort last. Never uses DOM order or
 * pixel coordinates.
 */
export function rankVisibleRuns<T extends VisibleRunCandidate>(
  candidates: readonly T[],
  goals: RankGoals,
  filter?: VisibleRunFilterState,
): T[] {
  const byY = bestYFirst(goals);
  return selectVisibleRuns(candidates, filter).sort((u, v) => {
    const uPos = u.yVal > 0;
    if (uPos !== v.yVal > 0) return uPos ? -1 : 1;
    return (
      byY({ y: u.yVal }, { y: v.yVal }) ||
      (goals.maximizeX ? v.xVal - u.xVal : u.xVal - v.xVal) ||
      u.conc - v.conc ||
      u.hw.localeCompare(v.hw) ||
      u.key.localeCompare(v.key)
    );
  });
}

export function selectVisibleLeader<T extends VisibleRunCandidate>(
  candidates: readonly T[],
  goals: RankGoals,
  filter?: VisibleRunFilterState,
): T | null {
  return rankVisibleRuns(candidates, goals, filter)[0] ?? null;
}

/**
 * Chooses the #2 runner-up purely from data values (preferring a distinct series, then a distinct
 * run key), never by pixel distance, so scale toggles and viewport width never alter the pair.
 */
export function selectRunnerUpFromData<T extends VisibleRunCandidate>(
  candidates: readonly T[],
  goals: RankGoals,
  seriesKeyOf: (d: T) => string = (d) => d.hw,
  filter?: VisibleRunFilterState,
): { lead: T; runner: T } | null {
  const ranked = rankVisibleRuns(candidates, goals, filter);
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
 * The stock global Pareto frontier over the visible, legend-active runs (`selectVisibleRuns`), in
 * data space, plus the best frontier run (apex) and the frontier run furthest from it along x
 * (tail). Hidden (`opacity: 0`) runs are never admitted.
 */
export function computeVisibleParetoRuns<T extends VisibleRunCandidate>(
  candidates: readonly T[],
  goals: StockGoals,
  filter?: VisibleRunFilterState,
): VisibleParetoSelection<T> | null {
  const visibleRuns = selectVisibleRuns(candidates, filter);
  if (visibleRuns.length === 0) return null;
  const frontierDots = stockGlobalFrontier(
    visibleRuns.map((dot) => ({
      x: dot.xVal,
      y: dot.yVal,
      hwKey: dot.hw,
      precision: dot.precision,
      date: dot.actualDate,
      dot,
    })),
    goals,
  ).map((p) => p.dot);
  const apex = rankVisibleRuns(frontierDots, goals)[0] ?? rankVisibleRuns(visibleRuns, goals)[0]!;
  const tailPool = frontierDots.length >= 2 ? frontierDots : visibleRuns;
  let tail = apex;
  for (const d of tailPool)
    if (Math.abs(d.xVal - apex.xVal) > Math.abs(tail.xVal - apex.xVal)) tail = d;
  return { visibleRuns, frontierDots, apex, tail };
}
