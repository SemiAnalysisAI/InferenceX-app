/**
 * Ranking, run names and vendor faces for the Minecraft cast and chart skin, built on the shared
 * stock chart goals and catalog.
 *
 * Cast points carry client coordinates, where y grows downward. The best run on screen is the
 * topmost one only when the stock chart maximises y. On lower-is-better metrics (cost, joules per
 * token) it is the lowest one. Everything here takes the goals from `readStockGoals()` and never
 * guesses a direction from axis text.
 */
import { GPU_VENDORS } from '@semianalysisai/inferencex-constants';
import { bestByY, bestYFirst, type StockGoals } from '@/components/effects/chart-goals';
import { getHardwareConfig } from '@/lib/catalog/constants';
import { getPrecisionLabel, type Precision } from '@/lib/catalog/data-mappings';
import { getDisplayLabel } from '@/lib/shared/utils';

export type Goals = Pick<StockGoals, 'maximizeY'>;

/**
 * Placement order for scenery when the page has no stock goals. It puts the topmost run first and
 * must never back a caption that calls a run the leader, best or worst.
 */
export const TOPMOST: Goals = { maximizeY: true };

interface ScreenPoint {
  y: number;
}

// Screen y runs opposite to the data's y, so rank screen positions with the goal flipped.
const onScreen = (goals: Goals): Goals => ({ maximizeY: !goals.maximizeY });

/** Comparator over client coordinates that puts the best run first. */
export const bestOnScreenFirst = (goals: Goals) => bestYFirst(onScreen(goals));

/** The best run by client coordinates, or undefined for an empty list. */
export function bestOnScreen<T extends ScreenPoint>(points: readonly T[], goals: Goals) {
  return bestByY(points, onScreen(goals));
}

/** The worst run by client coordinates, or undefined for an empty list. */
export function worstOnScreen<T extends ScreenPoint>(points: readonly T[], goals: Goals) {
  return bestByY(points, goals);
}

/**
 * Series with at least two runs, each sorted by x, ordered so the series holding the best run
 * comes first.
 */
export function rankSeriesLines<T extends { x: number; y: number; series: string }>(
  points: readonly T[],
  goals: Goals,
): T[][] {
  const bySeries = new Map<string, T[]>();
  for (const point of points) {
    const line = bySeries.get(point.series);
    if (line) line.push(point);
    else bySeries.set(point.series, [point]);
  }
  const better = bestOnScreenFirst(goals);
  return [...bySeries.values()]
    .filter((line) => line.length >= 2)
    .map((line) => ({ line: line.sort((a, b) => a.x - b.x), best: bestOnScreen(line, goals)! }))
    .sort((a, b) => better(a.best, b.best))
    .map(({ line }) => line);
}

/**
 * How far along the plot height a run sits toward the better end, from 0 to 1. A run at the best
 * edge of the axis fills the whole bar.
 */
export function shareTowardBest(y: number, top: number, bottom: number, goals: Goals): number {
  const span = Math.max(1, bottom - top);
  const share = goals.maximizeY ? (bottom - y) / span : (y - top) / span;
  return Math.max(0, Math.min(1, share));
}

/**
 * The redstone signal, 0 to 15, of a run measured against the leader. The leader gives 15. On a
 * lower-is-better metric a run twice the leader's reading gives 7. Null when either reading
 * cannot be compared.
 */
export function redstoneSignal(value: number, best: number, goals: Goals): number | null {
  if (!Number.isFinite(value) || !Number.isFinite(best) || best <= 0 || value < 0) return null;
  if (!goals.maximizeY && value === 0) return null;
  const share = goals.maximizeY ? value / best : best / value;
  return Math.max(0, Math.min(15, Math.floor(15 * share + 1e-8)));
}

export interface RunIdentity {
  /** The stock hardware key, framework suffix included (`b200_sglang`). */
  hw: string;
  precision?: string;
  concurrency?: number;
}

/**
 * The name a plate shows for one run. It keeps everything that tells two series apart on the
 * stock chart (hardware and framework through the stock display label, then precision) and adds
 * the concurrency of the run itself.
 */
export function runLabel(run: RunIdentity, zh: boolean): string {
  const parts = [getDisplayLabel(getHardwareConfig(run.hw))];
  if (run.precision) parts.push(getPrecisionLabel(run.precision as Precision));
  if (typeof run.concurrency === 'number') parts.push(`${zh ? '并发' : 'conc'} ${run.concurrency}`);
  return parts.join(' ');
}

export type VendorFace = 'tnt' | 'creeper';
const VENDOR_FACES: Readonly<Record<string, VendorFace>> = { AMD: 'tnt', NVIDIA: 'creeper' };

/**
 * The block face a round point gets for its run's vendor, from the run's hardware key. AMD runs
 * are TNT and NVIDIA runs are creeper faces. Other vendors and unknown keys keep the ore block.
 */
export function vendorFace(hwKey: unknown): VendorFace | null {
  if (typeof hwKey !== 'string' && typeof hwKey !== 'number') return null;
  return VENDOR_FACES[GPU_VENDORS[String(hwKey).split('_')[0]] ?? ''] ?? null;
}
