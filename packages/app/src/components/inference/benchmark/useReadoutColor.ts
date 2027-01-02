import { useThemeColors } from '@/hooks/useThemeColors';
import { overlayRunColor } from '@/lib/charts/overlay-run-style';
import type { Reading } from './benchmark-data';

export interface ComparisonColors {
  activeKeys?: string[];
  highContrastKeys?: string[];
}

/** The chart's legend, estimates and measured runs share one hardware key. */
export function useReadoutColor({ activeKeys, highContrastKeys }: ComparisonColors) {
  const { resolveColor } = useThemeColors({
    workspacePalette: true,
    highContrast: Boolean(highContrastKeys),
    hcKeys: highContrastKeys,
    activeKeys,
  });
  return (row: Reading) =>
    row.runIndex === null ? resolveColor(row.hwKey) : overlayRunColor(row.runIndex);
}
