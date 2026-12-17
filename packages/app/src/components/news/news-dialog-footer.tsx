import { ArrowRight } from 'lucide-react';

import { NewsFeedPromptButton } from '@/components/news/news-feed-prompt-button';
import { analyticsPlacement } from '@/lib/analytics/placement';
import { type Locale, localePath } from '@/lib/i18n/i18n';

export const NEWS_LABELS = {
  en: { title: 'Latest News', all: 'All news' },
  zh: { title: '最新动态', all: '查看全部动态' },
} as const;

export function NewsDialogFooter({ locale }: { locale: Locale }) {
  return (
    <div
      {...analyticsPlacement('news_dialog')}
      className="flex shrink-0 flex-wrap items-center justify-between gap-x-2 px-3 py-2 sm:px-6"
    >
      <NewsFeedPromptButton locale={locale} compact />
      <a
        href={localePath('/news', locale)}
        data-testid="launch-modal-action"
        className="flex min-h-11 items-center justify-center gap-1 text-sm font-medium text-brand hover:underline md:min-h-8"
      >
        {NEWS_LABELS[locale].all}
        <ArrowRight aria-hidden="true" className="size-4" />
      </a>
    </div>
  );
}
