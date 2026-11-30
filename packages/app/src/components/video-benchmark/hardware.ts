import { HW_REGISTRY } from '@semianalysisai/inferencex-constants';
import { at, text, type Json } from './bundle';

/** `h` = Owning at large hyperscaler volume, `r` = Rent – 3-year commit (HW_REGISTRY costh/costr). */
export type CostTier = 'h' | 'r';

/** Every registered hardware key, in the registry's chart order. */
export const HARDWARE_KEYS: readonly string[] = Object.keys(HW_REGISTRY).toSorted(
  (a, b) => HW_REGISTRY[a].sort - HW_REGISTRY[b].sort,
);

/** The same keys as whole tokens of an artifact GPU name, longest first. */
const TOKENS = HARDWARE_KEYS.toSorted((a, b) => b.length - a.length);

/** Map a raw device name (`NVIDIA H100 80GB HBM3`, `MI355X`) to a HW_REGISTRY key. */
export function hardwareKey(name: string): string | null {
  const lower = name.toLowerCase();
  for (const key of TOKENS) {
    if (new RegExp(`(?:^|[^a-z0-9])${key}(?![a-z0-9])`, 'u').test(lower)) return key;
  }
  return null;
}

export const hardwareLabel = (key: string): string => HW_REGISTRY[key]?.label ?? key;

/**
 * Hardware a native srt-slurm bundle names. Its producer records no GPU model
 * and no device inventory, so the site record is honoured when present, then
 * the cluster the sealed per-cell aggregate identifies (`h200-dgxc` → H200),
 * then the SKU the CI runner's name carries. Nothing recognisable reads as
 * empty, never as a guess.
 */
export function nativeHardware(ci: Json, cluster = ''): string {
  const site = text(at(ci, 'site', 'gpu_model'));
  if (site) return site;
  const key = hardwareKey(cluster) ?? hardwareKey(text(at(ci, 'ci', 'runner_name')));
  return key === null ? '' : hardwareLabel(key);
}

export const hardwareSort = (key: string): number =>
  HW_REGISTRY[key]?.sort ?? Number.MAX_SAFE_INTEGER;

export function costPerGpuHour(key: string, tier: CostTier): number | null {
  const entry = HW_REGISTRY[key];
  if (!entry) return null;
  const value = tier === 'h' ? entry.costh : entry.costr;
  return value !== null && Number.isFinite(value) && value > 0 ? value : null;
}
