import { SupporterMarquee } from '@/components/quotes/supporter-marquee';
import { SupportersLink } from '@/components/quotes/supporters-link';
import type { Locale } from '@/lib/i18n/i18n';

export function NewsSupporters({ locale }: { locale: Locale }) {
  const zh = locale === 'zh';
  const title = zh ? 'InferenceX 支持者' : 'InferenceX supporters';
  return (
    <section
      aria-label={title}
      data-testid="news-supporters"
      className="flex min-w-0 items-center gap-2 border-y border-border sm:gap-4"
    >
      <span data-news-event="quote_carousel_see_more_clicked" className="contents">
        <SupportersLink locale={locale} />
      </span>
      <SupporterMarquee />
    </section>
  );
}
