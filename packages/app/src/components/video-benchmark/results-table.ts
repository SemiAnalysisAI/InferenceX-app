import { wholeGpus, type VideoPoint } from './metrics';

const positive = (n: number | null): n is number => n !== null && Number.isFinite(n) && n > 0;

/** GPU-seconds of work behind one valid clip. Moves to comparison.ts, which defines the same function. */
export function gpuSecondsPerClip(
  p: Pick<VideoPoint, 'valid' | 'wallSeconds' | 'participating'>,
): number | null {
  return positive(p.valid) && positive(p.wallSeconds) && wholeGpus(p.participating)
    ? (p.wallSeconds * p.participating) / p.valid
    : null;
}

/** The fastest and the slowest measured clip, in seconds; null when the cell kept no per-clip times. */
export function latencyRange(
  latencies: readonly number[] | null | undefined,
): [min: number, max: number] | null {
  return latencies && latencies.length > 0
    ? [Math.min(...latencies), Math.max(...latencies)]
    : null;
}
