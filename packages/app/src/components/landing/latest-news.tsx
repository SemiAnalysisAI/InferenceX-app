import { ArrowRight } from 'lucide-react';

import { LandingTrackedLink } from '@/components/landing/landing-analytics';
import { NewsRow } from '@/components/news/news-row';
import { Card } from '@/components/ui/card';
import { analyticsPlacement } from '@/lib/analytics/placement';
import { type Locale, localePath } from '@/lib/i18n/i18n';
import { getAllNews } from '@/lib/news/news';

const LANDING_ENTRIES = 5;

const STRINGS = {
  en: { title: 'Latest News', all: 'All news' },
  zh: { title: '最新动态', all: '查看全部动态' },
} as const;

export function LatestNews({ locale = 'en' }: { locale?: Locale }) {
  const entries = getAllNews().slice(0, LANDING_ENTRIES);
  if (entries.length === 0) return null;
  const t = STRINGS[locale];
  return (
    <section {...analyticsPlacement('landing_section')}>
      <Card className="overflow-hidden p-0 md:p-0" data-testid="landing-latest-news">
        <div className="flex items-center justify-between gap-4 border-b border-border/30 px-4 py-3 sm:px-6">
          <h2 className="text-lg font-semibold">{t.title}</h2>
          <LandingTrackedLink
            href={localePath('/news', locale)}
            analyticsEvent="landing_news_all_clicked"
            className="inline-flex items-center gap-1 text-sm font-medium text-brand hover:underline"
          >
            {t.all}
            <ArrowRight aria-hidden="true" className="size-4" />
          </LandingTrackedLink>
        </div>
        <ol className="divide-y divide-border/30">
          {entries.map((entry) => (
            <li key={entry.id}>
              <NewsRow
                entry={entry}
                locale={locale}
                headingAs="h3"
                analyticsEvent="landing_news_item_clicked"
                compact
              />
            </li>
          ))}
        </ol>
      </Card>
    </section>
  );
}
