'use client';

import { EphemeralUrlStateContext } from '@/hooks/useUrlState';
import { GlobalFilterProvider } from '@/providers/GlobalFilterContext';
import { UnofficialRunProvider } from '@/providers/unofficial-run-provider';
import { InferenceProvider } from '@/components/inference/InferenceContext';
import InferenceChartDisplay from '@/components/inference/ui/ChartDisplay';
import { MODEL_OPTIONS } from '@/lib/catalog/data-mappings';
import type { Locale } from '@/lib/i18n/i18n';

import { LeaderboardCurator } from './curator';
import { useCuratedSeries } from './curated-store';
import { MetricTabs } from './metric-tabs';
import { ProvenanceRow } from './provenance';
import { PersonaPicks, RankStrip } from './rank-strip';
import { ResultLine } from './result-line';
import { useVariant } from './use-variant';

/** The home page opens on a live chart of real data, not on a modal or a label. */
export function HomeHero({ locale }: { locale: Locale }) {
  const variant = useVariant();
  const active = variant === '1' || variant === '2' || variant === '3';
  // The live chart is heavy, so it is only mounted for a visitor carrying a variant.
  if (!active) return null;

  return (
    <EphemeralUrlStateContext.Provider value={true}>
      <UnofficialRunProvider showBanner={false}>
        <GlobalFilterProvider initialModel={MODEL_OPTIONS[0]}>
          <InferenceProvider activeTab="inference" autoSelectAllGpus>
            <LeaderboardCurator />
            <div data-r2="hero">
              <div data-r2="hero-head">
                <div data-r2="hero-eyebrow">
                  <span data-r2="live-dot" aria-hidden />
                  <span>{locale === 'zh' ? '实时数据' : 'Live measured data'}</span>
                  <span data-r2="hero-sep" aria-hidden>
                    /
                  </span>
                  <span>{locale === 'zh' ? '前 5 个系统' : 'top 5 systems'}</span>
                </div>
                <MetricTabs locale={locale} />
                <ResultLine locale={locale} />
              </div>
              <div data-r2="hero-chart">
                <InferenceChartDisplay />
              </div>
              <ProvenanceRow locale={locale} />
              <div data-r2="hero-lower">
                <RankStrip locale={locale} />
                <PersonaPicks locale={locale} />
              </div>
            </div>
          </InferenceProvider>
        </GlobalFilterProvider>
      </UnofficialRunProvider>
    </EphemeralUrlStateContext.Provider>
  );
}

/** A one-glance count for the hero eyebrow; reads the curated store so it cannot drift. */
export function HeroSeriesCount() {
  const { drawn, total } = useCuratedSeries();
  return (
    <span data-r2="series-count">
      {drawn}/{total}
    </span>
  );
}
