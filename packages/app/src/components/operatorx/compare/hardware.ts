import { HW_REGISTRY } from '@semianalysisai/inferencex-constants';
import { OPERATORX_HARDWARE_REFERENCES } from '@semianalysisai/inferencex-db/operatorx/hardware';

import { GPU_SPECS, type GpuSpec } from '@/lib/catalog/gpu-specs';
import { getModelSortIndex } from '@/lib/catalog/constants';
import { generateVendorColors } from '@/lib/charts/dynamic-colors';
import { computeToggle } from '@/lib/shared/toggle-set';
import type {
  ComparisonView,
  ComputePrecision,
} from '@semianalysisai/inferencex-db/operatorx/compare';

export function hardwareLabel(key: string): string {
  return OPERATORX_HARDWARE_REFERENCES[key]?.label ?? HW_REGISTRY[key]?.label ?? key.toUpperCase();
}

export function operatorXColors(keys: string[], theme: 'light' | 'dark'): Record<string, string> {
  return generateVendorColors(keys, theme);
}

export function sortHardware(keys: string[]): string[] {
  return [...keys].sort(
    (a, b) => getModelSortIndex(a) - getModelSortIndex(b) || a.localeCompare(b),
  );
}

/** GPUs with at least one measured case in these views, the ones charts can draw. */
export function measuredHardware(views: Pick<ComparisonView, 'measurements'>[]): string[] {
  const out = new Set<string>();
  for (const v of views)
    for (const [hw, col] of Object.entries(v.measurements))
      if (col.status.includes('ok')) out.add(hw);
  return sortHardware([...out]);
}

/**
 * Legend click, matching the inference charts: clicking a shown GPU isolates it, clicking the only
 * shown GPU restores every GPU in `all`, and clicking a hidden GPU adds it. Returns `selected`
 * unchanged when nothing would change so callers can skip the update.
 */
export function toggleHardwareSelection(
  selected: string[],
  key: string,
  all: readonly string[],
): string[] {
  // Grouped speedup excludes its baseline from the legend, not from the URL selection.
  const keys = new Set(all);
  const active = new Set(selected.filter((hw) => keys.has(hw)));
  const next = computeToggle(active, key, keys);
  if (active.size === next.size && [...active].every((hw) => next.has(hw))) return selected;
  return [...selected.filter((hw) => !keys.has(hw)), ...next];
}

/**
 * Whether a legend click on `key` restores every GPU: it is the only GPU that legend shows. Charts
 * that show a subset of the selected GPUs check their own subset, not the page selection.
 */
export function restoresAllHardware(shown: readonly string[], key: string): boolean {
  return shown.length === 1 && shown[0] === key;
}

/** Legend hide (x) button: removes `key`, keeping the last selected GPU selected. */
export function removeHardwareSelection(selected: string[], key: string): string[] {
  if (!selected.includes(key) || selected.length <= 1) return selected;
  return selected.filter((h) => h !== key);
}

function spec(key: string): GpuSpec | undefined {
  const label = HW_REGISTRY[key]?.label;
  return label ? GPU_SPECS.find((s) => s.name.startsWith(label)) : undefined;
}

/** Dense peak TFLOPS from an OperatorX reference or the GPU specs table; null when unknown. */
export function peakTflops(key: string, precision: ComputePrecision): number | null {
  const reference = OPERATORX_HARDWARE_REFERENCES[key];
  if (reference) return precision === 'other' ? null : reference.peakTflops[precision];
  const s = spec(key);
  if (!s || precision === 'other') return null;
  return s[precision] ?? null;
}

/** Reference memory bandwidth in TB/s, falling back to the GPU specs table. */
export function peakBandwidthTBs(key: string): number | null {
  const reference = OPERATORX_HARDWARE_REFERENCES[key];
  if (reference) return reference.memoryBandwidthTBs;
  const m = spec(key)?.memoryBandwidth.match(/(?<tbs>[\d.]+)\s*TB\/s/u);
  return m ? Number(m.groups?.tbs) : null;
}

/** Per-GPU unidirectional scale-up (NVLink / Infinity Fabric) bandwidth in TB/s. */
export function scaleUpTBs(key: string): number | null {
  const m = spec(key)?.scaleUpBandwidth.match(/(?<v>[\d.]+)\s*(?<unit>[GT])B\/s/u);
  if (!m?.groups) return null;
  return Number(m.groups.v) / (m.groups.unit === 'G' ? 1000 : 1);
}
