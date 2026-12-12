import { HW_REGISTRY } from '@semianalysisai/inferencex-constants';
import { at, text, type Json } from './bundle';

/**
 * `h` = Owning at large hyperscaler volume, `r` = Rent – 3-year commit (HW_REGISTRY costh/costr),
 * `u` = the reader's own $/GPU/hr, `e` = electricity only: measured GPU energy at the reader's $/kWh.
 */
export type CostTier = 'h' | 'r' | 'u' | 'e';

/** Registry keys and labels that can appear as a whole token in a GPU name, longest first. */
const TOKENS = Object.entries(HW_REGISTRY)
  .filter(([key]) => /^(?:a|h|b|gb|mi|rtx|ascend)\d/u.test(key))
  .flatMap(([key, { label }]) =>
    [...new Set([key, label.toLowerCase()])].map((token) => ({ key, token })),
  )
  .toSorted((a, b) => b.token.length - a.token.length);

/** Map a device name, cluster or label (`NVIDIA H100 80GB HBM3`, `RTX 5090`) to a HW_REGISTRY key. */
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

/**
 * $/GPU/hr of a tier. The reader's own rates (`u`) start from the published ownership rate, so
 * an unedited GPU is still priced. Electricity is not a GPU-hour rate.
 */
export function costPerGpuHour(
  key: string,
  tier: CostTier,
  userRates: Readonly<Record<string, number>> = {},
): number | null {
  const entry = HW_REGISTRY[key];
  if (!entry || tier === 'e') return null;
  const value =
    tier === 'r'
      ? entry.costr
      : tier === 'u' && Object.hasOwn(userRates, key)
        ? userRates[key]
        : entry.costh;
  return value !== null && Number.isFinite(value) && value > 0 ? value : null;
}
