import { HW_REGISTRY } from '@semianalysisai/inferencex-constants';

export type GpuVendor = 'nvidia' | 'amd' | 'other';

/**
 * The accelerator vendor from the hardware registry, else the hardware key (`mi355x`) or a ROCm
 * image. TPUs, Trainium, and other accelerators are `other`.
 */
export function gpuVendor(hardware: string | null | undefined, image: string | null): GpuVendor {
  const base = (hardware ?? '').toLowerCase().split(/[-_]/u)[0] ?? '';
  const registered = HW_REGISTRY[base]?.vendor ?? HW_REGISTRY[hardware ?? '']?.vendor;
  if (registered === 'NVIDIA') return 'nvidia';
  if (registered === 'AMD') return 'amd';
  if (registered) return 'other';
  if (/^mi\d/iu.test(base) || /rocm/iu.test(image ?? '')) return 'amd';
  if (/^(?:tpu|trn|inf\d|gaudi|ascend)/iu.test(base)) return 'other';
  return 'nvidia';
}

/** Reproduce guidance covers NVIDIA and AMD GPUs only; other accelerators get no reproduce option. */
export function canReproduce(point: { hw?: string | null; image?: string | null }): boolean {
  return gpuVendor(point.hw ?? null, point.image ?? null) !== 'other';
}
