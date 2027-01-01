import {
  BENCHMARK_SPEED_PARAM,
  comparisonTabSearch,
} from '@/components/inference/benchmark/benchmark-entry';
import {
  inferenceModelForPathname,
  inferenceModelRouteForSelection,
} from '@/lib/routing/inference-model-slug';
import type { Model } from '@/lib/catalog/data-mappings';
import type { DashboardRouteKey } from '@/lib/routing/dashboard-routes';
import { crossTabParams, selectionTabKind } from '@/lib/routing/cross-tab-selection';
import { getInferenceNavigationModel } from '@/lib/routing/inference-navigation-state';
import { profitRoutePathname } from '@/lib/routing/profit-estimator-routes';
import {
  currentChartSearch,
  dropPreparedNavigation,
  prepareNavigationUrlParams,
} from '@/lib/routing/url-state';

/**
 * The href a tab switch between inference and the profit estimators opens, built from the live
 * selections at click time because filter changes do not update the rendered tab hrefs.
 */
export function crossTabHref(
  current: DashboardRouteKey,
  destination: DashboardRouteKey,
  destinationPath: string,
  liveSearch: string = currentChartSearch(),
): string | null {
  const from = selectionTabKind(current);
  const to = selectionTabKind(destination);
  if (!from || !to || current === destination) return null;
  let live = new URLSearchParams(liveSearch);
  const model = getInferenceNavigationModel();
  if (from === 'inference' && model && typeof window !== 'undefined') {
    live = comparisonTabSearch(window.location, model, live);
  }
  if (model) live.set('g_model', model);
  const params = crossTabParams(from, to, live);
  if (to === 'profit') return profitRoutePathname(destinationPath, params);
  const savedModel = params.get('g_model');
  if (savedModel && params.has(BENCHMARK_SPEED_PARAM)) {
    const path = inferenceModelRouteForSelection(destinationPath, savedModel as Model);
    if (path && inferenceModelForPathname(path) === savedModel) {
      params.delete('g_model');
      return `${path}?${params}`;
    }
  }
  const search = params.toString();
  return `${destinationPath}${search ? `?${search}` : ''}`;
}

/**
 * Builds the cross-tab href and tells the URL state about the switch it is for.
 */
export function prepareCrossTabNavigation(
  current: DashboardRouteKey,
  destination: DashboardRouteKey,
  destinationPath: string,
): string {
  // Another page may have rendered since the last click, without getting on screen.
  dropPreparedNavigation();
  const href = crossTabHref(current, destination, destinationPath) ?? destinationPath;
  prepareNavigationUrlParams(href);
  return href;
}
