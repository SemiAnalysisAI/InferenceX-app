import { LandingHero } from './landing-hero';
import { SupportersBar } from '@/components/quotes/supporters-bar';
import { LandingPageAnalytics } from '@/components/landing/landing-analytics';
import { LatestNews } from '@/components/landing/latest-news';
import { analyticsPlacement } from '@/lib/analytics/placement';
import type { Locale } from '@/lib/i18n/i18n';
import styles from './landing.module.css';

export function LandingPage({ locale = 'en' }: { locale?: Locale } = {}) {
  return (
    <main className={styles.landing}>
      <LandingPageAnalytics />
      <div className="container mx-auto flex flex-col gap-6 px-4 lg:px-8">
        <div className="contents" {...analyticsPlacement('landing_hero')}>
          <LandingHero locale={locale} />
        </div>
        <SupportersBar locale={locale} placement="landing_section" />
        <LatestNews locale={locale} />
      </div>
    </main>
  );
}
