'use client';

import { useInferenceActions, useInferenceDisplay } from '@/components/inference/InferenceContext';
import type { Locale } from '@/lib/i18n/i18n';

import { METRIC_TABS } from './rank';

/** Metric tabs above the frame, the way a leaderboard switches its column. */
export function MetricTabs({ locale }: { locale: Locale }) {
  const { selectedYAxisMetric } = useInferenceDisplay();
  const { setSelectedYAxisMetric } = useInferenceActions();
  return (
    <div data-r2="metric-tabs" role="tablist" aria-label={locale === 'zh' ? '指标' : 'Metric'}>
      {METRIC_TABS.map((tab) => {
        const active = tab.metric === selectedYAxisMetric;
        return (
          <button
            key={tab.metric}
            type="button"
            role="tab"
            data-r2="metric-tab"
            aria-selected={active}
            data-active={active || undefined}
            title={locale === 'zh' ? tab.labelZh : tab.label}
            onClick={() => setSelectedYAxisMetric(tab.metric)}
          >
            {locale === 'zh' ? tab.shortZh : tab.short}
          </button>
        );
      })}
    </div>
  );
}
