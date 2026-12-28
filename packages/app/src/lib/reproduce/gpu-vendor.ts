import { HW_REGISTRY } from '@semianalysisai/inferencex-constants';

import { hidesDeployment, hidesServingImage } from '@/lib/catalog/serving-image';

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

/**
 * Reproduce guidance covers NVIDIA and AMD GPUs only; other accelerators get no reproduce option.
 * GPT-Ada results and hidden deployments get none either.
 */
export function canReproduce(point: {
  model?: string | null;
  hw?: string | null;
  hwKey?: string | null;
  framework?: string | null;
  image?: string | null;
}): boolean {
  const hardware = point.hw ?? point.hwKey ?? null;
  // GPT-Ada results have no recorded launch, a base image that reads as plain vLLM and an
  // unverified layout, so there is nothing to reproduce from.
  if (hidesServingImage(point.framework) || hidesServingImage(hardware)) return false;
  // A hidden deployment publishes no launch to reproduce.
  if (hidesDeployment(point)) return false;
  // Without a hardware key there is nothing to rule out.
  return !hardware || gpuVendor(hardware, point.image ?? null) !== 'other';
}
