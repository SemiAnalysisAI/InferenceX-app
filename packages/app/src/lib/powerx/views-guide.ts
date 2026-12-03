import {
  POWERX_DEFAULT_METRIC,
  selectPowerXShowAs,
  selectPowerXView,
  type PowerXSelection,
  type PowerXView,
} from '@/components/inference/powerx/powerx-views';
import { localePath, type Locale } from '@/lib/i18n/i18n';
import { getDashboardRoute } from '@/lib/routing/dashboard-routes';

/** A PowerX stop the tutorial's views guide links to: the four tabs, plus % of TDP on Power Draw. */
export type PowerXGuideStop = PowerXView | 'tdp';

/** The metric + compare pair each stop opens on, from a fresh dashboard (the Energy default). */
export function guideSelection(stop: PowerXGuideStop): PowerXSelection {
  if (stop === 'tdp') return { metric: selectPowerXShowAs('tdp'), compare: 'none' };
  return selectPowerXView(stop, { metric: POWERX_DEFAULT_METRIC, compare: 'none' });
}

/** `/pwx` (or `/zh/pwx`) opened on the stop, with only the params the view needs. */
export function guideHref(stop: PowerXGuideStop, locale: Locale): string {
  const { metric, compare } = guideSelection(stop);
  const params = new URLSearchParams({ i_metric: metric });
  if (compare !== 'none') params.set('i_pcompare', compare);
  return `${localePath(getDashboardRoute('powerx').path, locale)}?${params.toString()}`;
}
