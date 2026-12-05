import type { CostTier } from './hardware';
import type { ResultsEvidence } from './results-evidence';

/** One stored serving cell (hardware × client concurrency) flattened for the dashboard. */
export interface VideoPoint {
  results?: ResultsEvidence | null;
  id: string;
  runId: string;
  artifactId: number;
  cell: string | null;
  hardwareKey: string | null;
  hardwareName: string;
  runtime: string;
  model: string;
  /** Human-readable workload summary from the projection (resolution · duration · fps · steps · model @ rev · seeds · prompt). */
  workload: string;
  /** Canonical plan and measurement semantics, independent of the display label. */
  workloadKey?: string | null;
  concurrency: number | null;
  /** Boards that generated the clip: the denominator of every per-GPU metric. */
  participating: number | null;
  /** Boards the job reserved; the surplus sat idle and is shown, not billed. */
  allocated: number | null;
  /** Model replicas behind the endpoint; null for bundles that predate the deployment record. */
  replicas: number | null;
  valid: number | null;
  completed: number | null;
  scheduled: number | null;
  failed: number | null;
  samples: number;
  p50: number | null;
  p90: number | null;
  wallSeconds: number | null;
  /** Valid decoded output seconds per measurement wall-hour; absent in older projections. */
  videoSecondsPerHour?: number | null;
  durationSeconds: number | null;
  frameCount: number | null;
  /** GPU-board kJ per valid clip over the recorded generation window; null when power is invalid. */
  energyKj: number | null;
  /** Sum of participating boards' time-weighted mean W. */
  avgPowerW: number | null;
  /** Sum of the same boards' recorded enforced limits; null when a limit was not recorded. */
  enforcedLimitW: number | null;
  server: { tp: number | null; ulysses: number | null; attention: string | null } | null;
  status: string;
  observedAt: string | null;
  /** When the artifact entered published history; orders publications with `artifactId`. */
  publishedAt?: string | null;
  /** True only when an immutable publication receipt matches the stored source. */
  approved?: boolean;
}

export const COST_TIERS: readonly CostTier[] = ['h', 'r'];

/** Same tier names the inference calculator uses for HW_REGISTRY costh/costr. */
export const TIER_LABELS: Record<CostTier, { en: string; zh: string }> = {
  h: { en: 'Owning at Large Hyperscaler Volume', zh: 'Hyperscaler 自有设备' },
  r: { en: 'Rent – 3-Year Commit', zh: '租赁 - 3 年承诺' },
};

export const finite = (n: number | null | undefined): n is number =>
  typeof n === 'number' && Number.isFinite(n);
export const positive = (n: number | null | undefined): n is number => finite(n) && n > 0;

/**
 * The only GPU count a per-GPU metric divides by: a whole, positive number of boards, either
 * those that generated the clips or those the job reserved.
 */
export const wholeGpus = (n: number | null | undefined): n is number =>
  positive(n) && Number.isSafeInteger(n);

/** An hourly rate per GPU; null, never 0, without a finite rate and a whole GPU count. */
export function perGpu(perHour: number | null, gpus: number | null | undefined): number | null {
  if (perHour === null || !wholeGpus(gpus)) return null;
  const value = perHour / gpus;
  return finite(value) ? value : null;
}

/** Valid clips per measurement wall-second; null when either count is missing. */
export const clipsPerSecond = ({ valid, wallSeconds }: Pick<VideoPoint, 'valid' | 'wallSeconds'>) =>
  positive(valid) && positive(wallSeconds) ? valid / wallSeconds : null;

/** Videos per GPU-hour of clips generated at `perSecond` on `gpus` boards. */
export const videosPerGpuHour = (perSecond: number | null, gpus: number | null | undefined) =>
  perGpu(perSecond === null ? null : perSecond * 3600, gpus);

/** Rank raw measurements by total GPU-seconds so equal work and GPU time tie on P50. */
export function leadVideosPerGpuHour({
  valid,
  wallSeconds,
  participating,
}: VideoPoint): number | null {
  if (!positive(valid) || !positive(wallSeconds) || !wholeGpus(participating)) return null;
  const rate = (valid * 3600) / (wallSeconds * participating);
  return finite(rate) ? rate : null;
}
