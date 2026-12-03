import type { PowerXView } from '@/components/inference/powerx/powerx-views';
import { localePath, type Locale } from '@/lib/i18n/i18n';
import { getDashboardRoute } from '@/lib/routing/dashboard-routes';

/** A PowerX stop the tutorial's views guide links to: the four tabs, plus % of TDP on Power Draw. */
export type PowerXGuideStop = PowerXView | 'tdp';

/** The four tabs in dashboard order (`POWERX_VIEWS`, which pulls the metric registry into the route). */
export const GUIDE_VIEWS = ['energy', 'power', 'breakdown', 'time'] as const satisfies PowerXView[];

/**
 * The URL state each stop opens on: what the tab's `selectPowerXView` (or the Show As toggle)
 * picks from a fresh dashboard. Inlined to keep the dashboard's metric registry out of the
 * tutorial bundle; `views-guide.test.ts` holds it to those functions.
 */
export const GUIDE_SELECTIONS = {
  energy: { metric: 'y_measuredJPerTotalToken', compare: 'none' },
  power: { metric: 'y_measuredAvgPower', compare: 'none' },
  breakdown: { metric: 'y_measuredAvgPower', compare: 'breakdown' },
  time: { metric: 'y_measuredPowerTimeline', compare: 'none' },
  tdp: { metric: 'y_measuredPowerPercentTdp', compare: 'none' },
} as const satisfies Record<PowerXGuideStop, { metric: string; compare: 'none' | 'breakdown' }>;

/** `/pwx` (or `/zh/pwx`) opened on the stop, with only the params the view needs. */
export function guideHref(stop: PowerXGuideStop, locale: Locale): string {
  const { metric, compare } = GUIDE_SELECTIONS[stop];
  const params = new URLSearchParams({ i_metric: metric });
  if (compare !== 'none') params.set('i_pcompare', compare);
  return `${localePath(getDashboardRoute('powerx').path, locale)}?${params.toString()}`;
}
