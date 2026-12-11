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
  // Unregistered hardware counts as NVIDIA only when its key looks like an NVIDIA GPU.
  return /^(?:[abhl]\d|gb\d|rtx)/iu.test(base) ? 'nvidia' : 'other';
}

/** Reproduce guidance covers NVIDIA and AMD GPUs only; other accelerators get no reproduce option. */
export function canReproduce(point: {
  hw?: string | null;
  hwKey?: string | null;
  image?: string | null;
}): boolean {
  const hardware = point.hw ?? point.hwKey ?? null;
  // Without a hardware key there is nothing to rule out.
  return !hardware || gpuVendor(hardware, point.image ?? null) !== 'other';
}
