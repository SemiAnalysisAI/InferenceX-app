import { Card } from '@/components/ui/card';
import { AgentXCompareHero } from '@/components/compare/agentx-compare-hero';
import { SupportersBar } from '@/components/quotes/supporters-bar';
import { LandingPageAnalytics } from '@/components/landing/landing-analytics';
import { CuratedViewCard } from '@/components/landing/curated-view-card';
import { LazyRecapVideo } from '@/components/landing/lazy-recap-video';
import { LandingNewsFeed, LatestNews } from '@/components/landing/latest-news';
import { NudgeEngine } from '@/components/nudges/nudge-engine';
import { FAVORITE_PRESETS } from '@/components/favorites/favorite-presets';
import { RedesignLandingHero } from '@/components/redesign/landing-hero';
import { getUiVariant } from '@/components/redesign/server';
import { analyticsPlacement } from '@/lib/analytics/placement';
import { RECAP_MODAL_ID } from '@/lib/nudges/recap-modal';
import type { Locale } from '@/lib/i18n/i18n';

const STRINGS = {
  en: {
    quickComparisons: 'Quick Comparisons',
    quickComparisonsDesc: 'Common chip inference Comparisons, preset and ready to open.',
  },
  zh: {
    quickComparisons: '快速对比',
    quickComparisonsDesc: '常用的芯片推理对比视图，已预设好，可直接打开。',
  },
} as const;

const SHOW_QUICK_COMPARISONS = false;

export async function LandingPage({ locale = 'en' }: { locale?: Locale } = {}) {
  const t = STRINGS[locale];
  const variant = await getUiVariant();

  if (variant) {
    return (
      <main className="relative redesign-landing">
        <LandingPageAnalytics />
        <NudgeEngine
          scope="landing"
          modalBodies={{ 'landing-news-modal': <LandingNewsFeed locale={locale} /> }}
        />
        <div className="container mx-auto flex flex-col gap-6 px-4 lg:px-8">
          <div {...analyticsPlacement('landing_hero')}>
            <RedesignLandingHero locale={locale} variant={variant} />
          </div>
          <LatestNews locale={locale} />
          <SupportersBar locale={locale} placement="landing_section" />
        </div>
      </main>
    );
  }

  return (
    <main className="relative">
      <LandingPageAnalytics />
      <NudgeEngine
        scope="landing"
        modalBodies={{
          [RECAP_MODAL_ID]: <LazyRecapVideo locale={locale} />,
          'landing-news-modal': <LandingNewsFeed locale={locale} />,
        }}
      />
      <div className="container mx-auto flex flex-col gap-6 px-4 lg:px-8">
        <SupportersBar locale={locale} placement="landing_section" />

        <div className="contents" {...analyticsPlacement('landing_hero')}>
          <AgentXCompareHero locale={locale} headingLevel="h1" surface="landing" />
        </div>

        <LatestNews locale={locale} />

        {SHOW_QUICK_COMPARISONS && (
          <section className="flex flex-col gap-6" {...analyticsPlacement('landing_section')}>
            <Card data-testid="landing-quick-comparisons">
              <h2 className="text-lg font-semibold">{t.quickComparisons}</h2>
              <p className="mt-2 mb-4 max-w-3xl text-sm leading-6 text-muted-foreground">
                {t.quickComparisonsDesc}
              </p>
              <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                {FAVORITE_PRESETS.filter((preset) => !preset.hidden).map((preset) => (
                  <CuratedViewCard key={preset.id} preset={preset} />
                ))}
              </div>
            </Card>
          </section>
        )}
      </div>
    </main>
  );
}
