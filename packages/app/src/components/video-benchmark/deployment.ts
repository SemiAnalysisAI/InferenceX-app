import { engineSort } from './engines';
import { hardwareSort } from './hardware';
import { leadVideosPerGpuHour, type VideoPoint } from './metrics';
import { isLossy, optimizationsOf } from './optimizations';
import { precisionOf, REFERENCE_PRECISION } from './precision';

type Layout = Pick<VideoPoint, 'participating' | 'server' | 'replicas'>;
type Deployment = Pick<VideoPoint, 'participating' | 'server' | 'results'>;
type HardwareDeployment = Deployment & Pick<VideoPoint, 'hardwareKey'>;

/** "sglang", or "sol-engine+first-block-cache+sol-attn" when the run declared optimizations. */
export const servingKey = (p: Pick<VideoPoint, 'results'>): string =>
  [p.results?.engine ?? 'na', ...optimizationsOf(p)].join('+');

/**
 * The serving key, plus "@fp8" when the run served another precision than BF16. BF16 keeps the
 * bare key it had before precision was recorded, so shared Chip config links still resolve.
 */
export function runtimeKey(p: Pick<VideoPoint, 'results'>): string {
  const precision = precisionOf(p);
  return precision === REFERENCE_PRECISION ? servingKey(p) : `${servingKey(p)}@${precision}`;
}

/**
 * A deployment is the serving runtime and server layout that produced a cell:
 * which engine served with which optimizations, how many GPU boards served one
 * request and how they split the model (tensor parallel × Ulysses sequence
 * parallel). Cells that differ only in client concurrency belong to the same
 * deployment, so they share this key. Two engines, one engine with and
 * without an optimization, or one engine in two precisions are never one
 * deployment, so neither replaces the other's cell.
 */
export function deploymentKey(p: Deployment): string {
  return `${runtimeKey(p)}:${p.participating ?? 'na'}g:tp${p.server?.tp ?? 'na'}:u${p.server?.ulysses ?? 'na'}`;
}

/** One hardware deployment: the unit Chip Config compares across runs. */
export const chipConfigKey = (p: HardwareDeployment) => `${p.hardwareKey}:${deploymentKey(p)}`;

/** Deployment display order: hardware, then engine, then participating GPUs. */
export const compareDeployments = (a: HardwareDeployment, b: HardwareDeployment): number =>
  hardwareSort(a.hardwareKey ?? '') - hardwareSort(b.hardwareKey ?? '') ||
  engineSort(a.results?.engine ?? null) - engineSort(b.results?.engine ?? null) ||
  (a.participating ?? 0) - (b.participating ?? 0);

/**
 * On a batch-one server every request beyond one per replica waits in a queue:
 * latency grows with concurrency while throughput stays flat. Such a cell is
 * evidence about the same deployment, never a new point on its frontier.
 * Bundles that predate the deployment record ran one supervised endpoint, so
 * an unknown replica count reads as one.
 */
export function isQueueing(p: Pick<VideoPoint, 'concurrency' | 'replicas'>): boolean {
  return (p.concurrency ?? 1) > (p.replicas ?? 1);
}

const positive = (n: number | null | undefined): n is number =>
  typeof n === 'number' && Number.isFinite(n) && n > 0;

/**
 * What the named factors of one replica leave of its GPUs: the GPU count over TP × CFG × Ulysses.
 * 1 when they account for every board, 2 where a 2-GPU cell reads TP1 × Ulysses 1 because another
 * factor splits the rest. A point carries no CFG-parallel factor, so `cfg` comes from a reader of
 * the cell's artifact. Null when a split was not recorded, and for several replicas.
 */
export function unrecordedParallelism(p: Layout, cfg: number | null = null): number | null {
  const tp = p.server?.tp,
    ulysses = p.server?.ulysses;
  return positive(p.participating) && positive(tp) && positive(ulysses) && (p.replicas ?? 1) === 1
    ? p.participating / (tp * (cfg ?? 1) * ulysses)
    : null;
}

/**
 * "TP1 × CFG 2 × Ulysses 4"; null unless both splits were recorded. Factors that do not multiply
 * to the GPUs end in "other 2", the part `unrecordedParallelism` leaves: this caller has not read what
 * splits it, so the label says so instead of naming a factor.
 */
export function serverSplit(
  p: Layout,
  locale: 'en' | 'zh',
  cfg: number | null = null,
): string | null {
  const tp = p.server?.tp ?? null;
  const ulysses = p.server?.ulysses ?? null;
  if (tp === null || ulysses === null) return null;
  const rest = unrecordedParallelism(p, cfg);
  const other = locale === 'zh' ? '其他' : 'other';
  return [
    `TP${tp}`,
    ...(cfg === null ? [] : [`CFG ${cfg}`]),
    `Ulysses ${ulysses}`,
    // A remainder that is not a whole factor has no number to give.
    ...(rest === null || rest === 1 ? [] : [Number.isInteger(rest) ? `${other} ${rest}` : other]),
  ].join(' × ');
}

/** "4 GPU · TP2 × Ulysses 2", plus the replica count when more than one. */
export function layoutLabel(p: Layout, locale: 'en' | 'zh', cfg: number | null = null): string {
  const parts: string[] = [];
  if (p.participating !== null)
    parts.push(locale === 'zh' ? `${p.participating} 张 GPU` : `${p.participating} GPU`);
  const split = serverSplit(p, locale, cfg);
  if (split !== null) parts.push(split);
  if (p.replicas !== null && p.replicas > 1)
    parts.push(locale === 'zh' ? `${p.replicas} 个副本` : `${p.replicas} replicas`);
  return parts.length > 0 ? parts.join(' · ') : '—';
}

/** Workload and server layout; null while the workload or any layout part is unrecorded. */
function workloadLayout(p: VideoPoint): unknown[] | null {
  const layout = [p.participating, p.server?.tp, p.server?.ulysses, p.replicas ?? 1];
  if (!p.workloadKey || layout.some((n) => typeof n !== 'number' || !Number.isFinite(n) || n <= 0))
    return null;
  return [p.workloadKey, ...layout];
}

/** Run, hardware, engine, precision, workload and layout: everything but the optimizations. */
function twinKey(p: VideoPoint): string | null {
  const known = workloadLayout(p);
  return (
    known &&
    JSON.stringify([p.runId, p.hardwareKey, p.results?.engine ?? null, precisionOf(p), ...known])
  );
}

/**
 * The lossless cell a lossy cell is compared with: same run, hardware, engine, precision,
 * workload, GPU count and server layout, with no lossy optimization. A cell from another run,
 * precision, workload or layout differs in more than the optimization, so it never pairs. The same concurrency comes first, then
 * a cell whose optimizations the lossy cell also declares.
 */
export function losslessTwin<T extends VideoPoint>(
  lossy: VideoPoint,
  pool: readonly T[],
): T | null {
  const key = twinKey(lossy);
  if (key === null || !isLossy(lossy)) return null;
  const declared = optimizationsOf(lossy);
  const rank = (p: T) =>
    Number(p.concurrency !== lossy.concurrency) * 2 +
    Number(!optimizationsOf(p).every((name) => declared.includes(name)));
  let best: T | null = null;
  for (const p of pool)
    if (!isLossy(p) && twinKey(p) === key && (best === null || rank(p) < rank(best))) best = p;
  return best;
}

/**
 * The cell that stands for a hardware in cards and comparisons: its most
 * efficient deployment (highest videos per participating
 * GPU-hour), lowest P50 on ties. Precisions never rank against each other, so a
 * hardware with BF16 cells, the lossless tier, picks among those only. Queued cells
 * never lead, and lossy cells lead only when `lossy` admits them, so by default a
 * hardware with only lossy cells has no lead; one whose cells all lack the rate
 * falls back to its first such deployment cell.
 */
export function leadCell(
  cells: VideoPoint[],
  hardwareKey: string,
  { lossy = false }: { lossy?: boolean } = {},
): VideoPoint | undefined {
  const eligible = cells.filter(
    (p) => p.hardwareKey === hardwareKey && !isQueueing(p) && (lossy || !isLossy(p)),
  );
  const bf16 = eligible.filter((p) => precisionOf(p) === REFERENCE_PRECISION);
  let best: VideoPoint | undefined;
  let bestRate = Number.NEGATIVE_INFINITY;
  for (const p of bf16.length > 0 ? bf16 : eligible) {
    const rate = leadVideosPerGpuHour(p) ?? Number.NEGATIVE_INFINITY;
    const faster = rate === bestRate && (p.p50 ?? Infinity) < (best?.p50 ?? Infinity);
    if (best === undefined || rate > bestRate || faster) {
      best = p;
      bestRate = rate;
    }
  }
  return best;
}
