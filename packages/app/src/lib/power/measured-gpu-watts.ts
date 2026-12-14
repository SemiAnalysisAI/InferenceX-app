import type { BenchmarkRow } from '@/lib/api/api';

const positive = (n: unknown): n is number => typeof n === 'number' && Number.isFinite(n) && n > 0;

export function matchingWatts(a: number, b: number, gpus: number): boolean {
  return Math.abs(a - b) <= (gpus + 1) * 0.0005 + 1e-6;
}

export function idleGpuWatts(m: BenchmarkRow['metrics']): number | null {
  const idle = m.idle_avg_power_w;
  if (
    m.idle_power_valid !== 1 ||
    !positive(idle) ||
    !positive(m.idle_avg_total_gpu_power_w) ||
    !positive(m.avg_power_w) ||
    !positive(m.avg_total_gpu_power_w)
  ) {
    return null;
  }
  const gpus = Math.round(m.avg_total_gpu_power_w / m.avg_power_w);
  return gpus > 0 && matchingWatts(m.idle_avg_total_gpu_power_w, idle * gpus, gpus) ? idle : null;
}
