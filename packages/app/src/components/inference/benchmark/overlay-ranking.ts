import { group as groupBy } from 'd3';

import type { InferenceData, OverlayData } from '../types';
import { bestSeriesPerSku, skuColumns } from '../utils/best-series-per-sku';
import {
  applyQuickFilters,
  matchesQuickFilters,
  quickFiltersActive,
  type QuickFilters,
} from '../utils/quickFilters';

export const overlaySource = (point: InferenceData) => point.run_url || 'unofficial';

// The overlay legend has one switch per hardware key across all runs. Score
// each run separately, then keep that run's own winners even when the same
// key wins elsewhere. The union only controls which legend keys start enabled.
export function bestPerRun<T extends OverlayData>(
  overlay: T,
  precisions: readonly string[],
  filters: QuickFilters,
) {
  const rows = [...overlay.data, ...(overlay.clippedData ?? []).map(({ point }) => point)];
  const groups = groupBy(rows, overlaySource);
  // A single unfiltered run can reuse the chart's cached SKU scores. For a filtered
  // run, score the eligible points first so a hidden configuration cannot win.
  const filtered = quickFiltersActive(filters);
  if (groups.size < 2 && !filtered) return null;
  const winners = new Map<string, Set<string>>();
  const keys = new Set<string>();
  for (const [run, points] of groups) {
    const columns = skuColumns(applyQuickFilters(points, filters));
    const best = bestSeriesPerSku(columns, 'upper_left', precisions);
    winners.set(run, best);
    for (const key of best) keys.add(key);
  }
  const keep = (point: InferenceData) => {
    if (filtered && !matchesQuickFilters(point, filters)) return false;
    const best = winners.get(overlaySource(point));
    return !best?.size || best.has(String(point.hwKey));
  };
  return {
    keys,
    overlay: {
      ...overlay,
      data: overlay.data.filter(keep),
      tableData: overlay.tableData?.filter(keep),
      clippedData: overlay.clippedData?.filter(({ point }) => keep(point)),
    },
  };
}
