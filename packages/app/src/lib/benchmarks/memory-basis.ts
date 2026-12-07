import type { AggDataEntry, InferenceData } from '@/components/inference/types';
import {
  derivedMetricRequest,
  writeThroughputChartFields,
  type DerivedMetricKey,
} from '@/lib/charts/chart-utils';
import { getGpuSpecs, hardwareBaseKey, type TcoBasis } from '@/lib/catalog/constants';

export type MemoryBasis = 'provisioned' | 'by-use';

export const DEFAULT_MEMORY_BASIS: MemoryBasis = 'provisioned';

/** Host DRAM every point is charged for, offload or not: server processes, weights staging. */
export const SERVER_DRAM_GB_PER_GPU = 16;

export interface HostMemoryPricing {
  dramUsdPerGbHour: number;
  nvmeUsdPerGbHour: number;
  /** Host DRAM the published owning TCO provisions per GPU, by hardware base key. */
  provisionedDramGbPerGpu: Readonly<Record<string, number>>;
}

const isPositive = (value: unknown): value is number =>
  typeof value === 'number' && Number.isFinite(value) && value > 0;

/** Parse deployment pricing JSON; unset disables the by-use basis, malformed input throws. */
export function parseHostMemoryPricing(raw: string | undefined): HostMemoryPricing | null {
  if (!raw) return null;
  const value = JSON.parse(raw) as Partial<HostMemoryPricing>;
  const provisioned = value.provisionedDramGbPerGpu;
  if (
    !isPositive(value.dramUsdPerGbHour) ||
    !isPositive(value.nvmeUsdPerGbHour) ||
    typeof provisioned !== 'object' ||
    provisioned === null ||
    !Object.values(provisioned).every(isPositive)
  ) {
    throw new Error('NEXT_PUBLIC_HOST_MEMORY_PRICING is malformed');
  }
  return {
    dramUsdPerGbHour: value.dramUsdPerGbHour,
    nvmeUsdPerGbHour: value.nvmeUsdPerGbHour,
    provisionedDramGbPerGpu: provisioned,
  };
}

// Pricing inputs come from the TCO model through deployment config; the repository carries none.
export const HOST_MEMORY_PRICING = parseHostMemoryPricing(
  process.env.NEXT_PUBLIC_HOST_MEMORY_PRICING,
);

const OWNING_COST_KEYS = [
  'costh',
  'costhOutput',
  'costhi',
  'tokensPerDollarH',
  'outputTokensPerDollarH',
  'inputTokensPerDollarH',
] as const satisfies readonly DerivedMetricKey[];

const OWNING_COST_REQUEST = derivedMetricRequest(OWNING_COST_KEYS);

type MemoryUseInput = Pick<
  AggDataEntry,
  'offload_mode' | 'kv_offloading' | 'kv_offload_dram_gb' | 'kv_offload_nvme_gb' | 'physicalChips'
>;

export interface HostMemoryUse {
  dramGbPerGpu: number;
  nvmeGbPerGpu: number;
}

function offloadTiers(point: MemoryUseInput): ReadonlySet<string> | null {
  const mode = point.kv_offloading;
  if (mode === 'none') return new Set();
  if (mode === 'dram' || mode === 'nvme' || mode === 'dram-nvme') return new Set(mode.split('-'));
  if (mode === undefined && point.offload_mode === 'off') return new Set();
  return null;
}

/**
 * Host memory a point used per GPU, or null when its offload pools are unknown.
 *
 * A tier the point offloads to must declare its pool. An NVMe-only point may also declare the
 * DRAM staging buffer in front of it.
 */
export function hostMemoryUsePerGpu(point: MemoryUseInput): HostMemoryUse | null {
  const gpus = point.physicalChips ?? 0;
  const tiers = offloadTiers(point);
  if (gpus <= 0 || !tiers) return null;
  const dramPool = point.kv_offload_dram_gb ?? (tiers.has('dram') ? undefined : 0);
  const nvmePool = tiers.has('nvme') ? point.kv_offload_nvme_gb : 0;
  if (dramPool === undefined || nvmePool === undefined) return null;
  return {
    dramGbPerGpu: SERVER_DRAM_GB_PER_GPU + dramPool / gpus,
    nvmeGbPerGpu: nvmePool / gpus,
  };
}

/**
 * Owning $/GPU/hr priced for the host memory the point used instead of what the SKU provisions,
 * or null when either side is unknown.
 */
export function byUseOwningCost(
  point: MemoryUseInput & { hwKey: string },
  costh: number,
  pricing: HostMemoryPricing,
) {
  const provisioned = pricing.provisionedDramGbPerGpu[hardwareBaseKey(point.hwKey)];
  const use = hostMemoryUsePerGpu(point);
  if (costh <= 0 || provisioned === undefined || !use) return null;
  return (
    costh +
    (use.dramGbPerGpu - provisioned) * pricing.dramUsdPerGbHour +
    use.nvmeGbPerGpu * pricing.nvmeUsdPerGbHour
  );
}

/**
 * Reprice owning-cost metrics by host memory use. Points that cannot be priced lose those
 * metrics, so cost charts leave them out rather than mixing provisioned and by-use prices.
 */
export function applyByUseMemoryCost(
  points: readonly InferenceData[],
  tcoBasis: TcoBasis,
  pricing: HostMemoryPricing,
): InferenceData[] {
  return points.map((point) => {
    const repriced: Partial<InferenceData> = { ...point };
    for (const key of OWNING_COST_KEYS) delete repriced[key];
    const specs = getGpuSpecs(point.hwKey, tcoBasis);
    const costh = byUseOwningCost(point, specs.costh, pricing);
    if (costh !== null) {
      const throughput = {
        tput_per_gpu: point.tput_per_gpu ?? 0,
        output_tput_per_gpu: point.output_tput_per_gpu ?? 0,
        input_tput_per_gpu: point.input_tput_per_gpu ?? 0,
      };
      writeThroughputChartFields(repriced, throughput, OWNING_COST_REQUEST, { ...specs, costh });
    }
    return repriced as InferenceData;
  });
}
