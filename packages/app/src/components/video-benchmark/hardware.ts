import { HW_REGISTRY } from '@semianalysisai/inferencex-constants';
import { at, text, type Json } from './bundle';

/** `h` = Owning at large hyperscaler volume, `r` = Rent – 3-year commit (HW_REGISTRY costh/costr). */
export type CostTier = 'h' | 'r';

/**
 * Whole-token spellings of the registry keys an artifact GPU name can carry, longest first:
 * the key, as in a cluster (`rtx5090-exo8`), and the label `nativeHardware` records (`RTX 5090`).
 */
const TOKENS = Object.entries(HW_REGISTRY)
  .filter(([key]) => /^(?:a|h|b|gb|mi|rtx)\d/u.test(key))
  .flatMap(([key, { label }]) =>
    [...new Set([key, label.toLowerCase()])].map((token) => ({ key, token })),
  )
  .toSorted((a, b) => b.token.length - a.token.length);

/** Map a device name, cluster or label (`NVIDIA H100 80GB HBM3`, `RTX 5090`) to a registry key. */
export function hardwareKey(name: string): string | null {
  const lower = name.toLowerCase();
  for (const { key, token } of TOKENS) {
    if (new RegExp(`(?:^|[^a-z0-9])${token}(?![a-z0-9])`, 'u').test(lower)) return key;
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
