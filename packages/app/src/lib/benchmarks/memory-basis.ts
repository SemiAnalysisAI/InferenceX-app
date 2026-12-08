import type { AggDataEntry, InferenceData } from '@/components/inference/types';
import {
  derivedMetricRequest,
  writeThroughputChartFields,
  type DerivedMetricKey,
} from '@/lib/charts/chart-utils';
import { getGpuSpecs, hardwareBaseKey, type TcoBasis } from '@/lib/catalog/constants';

export type MemoryBasis = 'provisioned' | 'by-use';

export const DEFAULT_MEMORY_BASIS: MemoryBasis = 'provisioned';

// Hyperscaler capital cost: 3Q26 bulk price x PMT(9.375% / 12, 72 months) / 730 h, as in the
// SemiAnalysis AI Cloud TCO Model ($20.31/GB DDR5 RDIMM, $0.43/GB NVMe). Power is left out.
export const DRAM_USD_PER_GB_HOUR = 0.000507;
export const NVME_USD_PER_GB_HOUR = 0.0000107;

/** Host DRAM a point is charged for when it was not measured: server processes, weight staging. */
export const SERVER_DRAM_GB_PER_GPU = 16;

/** Host DRAM the published owning TCO provisions per GPU, from the TCO model's server BoMs. */
export const PROVISIONED_HOST_DRAM_GB_PER_GPU: Readonly<Record<string, number>> = {
  h100: 256,
  h200: 256,
  mi300x: 256,
  b200: 384,
  b300: 384,
  mi325x: 384,
  mi355x: 384,
  vr200: 416,
};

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
  | 'offload_mode'
  | 'kv_offloading'
  | 'kv_offload_dram_gb'
  | 'kv_offload_nvme_gb'
  | 'host_dram_peak_gb'
  | 'local_disk_growth_gb'
  | 'physicalChips'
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
 * Host memory a point used per GPU, or null when it cannot be known.
 *
 * A run that was measured is charged the peak host DRAM its serving processes held during the
 * benchmark and, when it offloads to NVMe, the local disk it wrote. An unmeasured run is charged
 * the server floor plus its declared pools.
 */
export function hostMemoryUsePerGpu(point: MemoryUseInput): HostMemoryUse | null {
  const gpus = point.physicalChips ?? 0;
  const tiers = offloadTiers(point);
  if (gpus <= 0 || !tiers) return null;
  const nvme = tiers.has('nvme') ? (point.local_disk_growth_gb ?? point.kv_offload_nvme_gb) : 0;
  const dramPool = point.kv_offload_dram_gb ?? (tiers.has('dram') ? undefined : 0);
  const dram =
    point.host_dram_peak_gb ??
    (dramPool === undefined ? undefined : SERVER_DRAM_GB_PER_GPU * gpus + dramPool);
  if (dram === undefined || nvme === undefined) return null;
  return { dramGbPerGpu: dram / gpus, nvmeGbPerGpu: nvme / gpus };
}

/**
 * Owning $/GPU/hr priced for the host memory the point used instead of what the SKU provisions,
 * or null when either side is unknown.
 */
export function byUseOwningCost(point: MemoryUseInput & { hwKey: string }, costh: number) {
  const provisioned = PROVISIONED_HOST_DRAM_GB_PER_GPU[hardwareBaseKey(point.hwKey)];
  const use = hostMemoryUsePerGpu(point);
  if (costh <= 0 || provisioned === undefined || !use) return null;
  return (
    costh +
    (use.dramGbPerGpu - provisioned) * DRAM_USD_PER_GB_HOUR +
    use.nvmeGbPerGpu * NVME_USD_PER_GB_HOUR
  );
}

/**
 * Reprice owning-cost metrics by host memory use. Points that cannot be priced lose those
 * metrics, so cost charts leave them out rather than mixing provisioned and by-use prices.
 */
export function applyByUseMemoryCost(
  points: readonly InferenceData[],
  tcoBasis: TcoBasis,
): InferenceData[] {
  return points.map((point) => {
    const repriced: Partial<InferenceData> = { ...point };
    for (const key of OWNING_COST_KEYS) delete repriced[key];
    const specs = getGpuSpecs(point.hwKey, tcoBasis);
    const costh = byUseOwningCost(point, specs.costh);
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
