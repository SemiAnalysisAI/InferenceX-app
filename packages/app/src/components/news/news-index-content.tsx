import { Heading } from '@/components/ui/heading';
import { IntentPrefetchLink } from '@/components/ui/intent-prefetch-link';
import {
  READING_LINK_CLASS,
  READING_PAGE_CLASS,
  READING_TOP_CLASS,
} from '@/components/ui/reading-layout';
import { formatBlogDate } from '@/lib/blog/blog';
import { type Locale, localePath } from '@/lib/i18n/i18n';
import { getAllNews, type NewsEntry } from '@/lib/news/news';
import { cn } from '@/lib/shared/utils';

const STRINGS = {
  en: {
    title: 'News',
    intro:
      'Important InferenceX updates: new hardware, models, and results on the dashboard. Subscribe with the',
    feed: 'news RSS feed',
    kind: { article: 'Article', 'x-post': 'Post on X' },
    open: { article: 'Read article', 'x-post': 'View on X' },
    empty: 'No news yet.',
  },
  zh: {
    title: '动态',
    intro: 'InferenceX 的重要更新：仪表板上新增的硬件、模型和结果。可通过',
    feed: '动态 RSS 订阅源',
    kind: { article: '文章', 'x-post': 'X 帖子' },
    open: { article: '阅读文章', 'x-post': '在 X 上查看' },
    empty: '暂无动态。',
  },
} as const;

function EntryLink({ entry, locale }: { entry: NewsEntry; locale: Locale }) {
  if (!entry.href) return null;
  const label = STRINGS[locale].open[entry.kind];
  return entry.href.startsWith('/') ? (
    <IntentPrefetchLink href={localePath(entry.href, locale)} className={READING_LINK_CLASS}>
      {label}
    </IntentPrefetchLink>
  ) : (
    <a href={entry.href} className={READING_LINK_CLASS} target="_blank" rel="noopener noreferrer">
      {label}
    </a>
  );
}

export function NewsIndexContent({ locale }: { locale: Locale }) {
  const t = STRINGS[locale];
  const entries = getAllNews();
  return (
    <div
      className={cn(READING_PAGE_CLASS, READING_TOP_CLASS, 'flex flex-col gap-8 lg:gap-10')}
      data-testid="news-index-page"
    >
      <header className="flex flex-col gap-3">
        <Heading as="h1" level="reading">
          {t.title}
        </Heading>
        <p className="max-w-measure text-base text-muted-foreground lg:text-lg">
          {t.intro}{' '}
          <a href="/news/feed.xml" className={READING_LINK_CLASS}>
            {t.feed}
          </a>
          {locale === 'zh' ? '订阅。' : '.'}
        </p>
      </header>
      {entries.length === 0 ? (
        <p className="text-base text-muted-foreground">{t.empty}</p>
      ) : (
        <ol className="flex max-w-measure flex-col gap-8">
          {entries.map((entry) => (
            <li key={entry.id} id={entry.id} className="flex scroll-mt-24 flex-col gap-2">
              <p className="text-sm text-muted-foreground">
                <time dateTime={entry.date}>{formatBlogDate(entry.date, locale)}</time>
                {' · '}
                {t.kind[entry.kind]}
              </p>
              <Heading as="h2" level="section">
                {entry[locale].title}
              </Heading>
              <p className="text-base text-foreground">{entry[locale].summary}</p>
              <EntryLink entry={entry} locale={locale} />
            </li>
          ))}
        </ol>
      )}
    </div>
  );
}
