import { ArrowRight } from 'lucide-react';
import Link from 'next/link';

import { localePath, type Locale } from '@/lib/i18n/i18n';
import { getAllNews, newsEntryHref, type NewsEntry } from '@/lib/news/news';

/** Numbers already stated in the headline, pulled out so the rail can be read by number. */
function deltaChips(entry: NewsEntry): string[] {
  const title = entry.en.title;
  const matches =
    title.match(/(?<![\w.])(?<delta>[+-]?\d+(?:\.\d+)?\s?(?:x|×|%|points?|pts))\b/gi) ??
    entry.zh.title.match(/(?<![\w.])(?<delta>[+-]?\d+(?:\.\d+)?\s?(?:倍|%|个百分点))/g) ??
    [];
  return [...new Set(matches.map((match) => match.replaceAll(/\s+/g, ' ')))].slice(0, 2);
}

const STRINGS = {
  en: { label: 'What changed', all: 'All updates' },
  zh: { label: '最新变化', all: '全部动态' },
} as const;

/**
 * Replaces the first-visit "Latest News" modal with one rail of real entries: date, headline and
 * the numbers the headline already states.
 */
export function WhatChanged({ locale }: { locale: Locale }) {
  const entries = getAllNews().slice(0, 9);
  if (entries.length === 0) return null;
  const t = STRINGS[locale];
  return (
    <section data-r2="ticker" aria-label={t.label}>
      <span data-r2="ticker-label">{t.label}</span>
      <ul data-r2="ticker-track">
        {entries.map((entry) => {
          const chips = deltaChips(entry);
          return (
            <li key={entry.id}>
              <Link href={localePath(`/news/${entry.id}`, locale)} prefetch={false}>
                <time dateTime={entry.date}>{entry.date.slice(5)}</time>
                <span data-r2="ticker-title">
                  {locale === 'zh' ? entry.zh.title : entry.en.title}
                </span>
                {chips.map((chip) => (
                  <b key={chip} data-r2="ticker-delta">
                    {chip}
                  </b>
                ))}
              </Link>
            </li>
          );
        })}
      </ul>
      <Link data-r2="ticker-all" href={localePath('/news', locale)} prefetch={false}>
        {t.all}
        <ArrowRight aria-hidden className="size-3.5" />
      </Link>
    </section>
  );
}

/** Dated changelog row used by the news index and the detail rail. */
export function ChangelogRow({
  entry,
  locale,
  showCompare = true,
}: {
  entry: NewsEntry;
  locale: Locale;
  showCompare?: boolean;
}) {
  const href = newsEntryHref(entry);
  const chips = deltaChips(entry);
  return (
    <li data-r2="changelog-row">
      <time data-r2="changelog-date" dateTime={entry.date}>
        {entry.date}
      </time>
      <div data-r2="changelog-body">
        <Link
          data-r2="changelog-title"
          href={localePath(`/news/${entry.id}`, locale)}
          prefetch={false}
        >
          {locale === 'zh' ? entry.zh.title : entry.en.title}
        </Link>
        <p data-r2="changelog-summary">{locale === 'zh' ? entry.zh.summary : entry.en.summary}</p>
      </div>
      <div data-r2="changelog-side">
        {chips.map((chip) => (
          <b key={chip} data-r2="ticker-delta">
            {chip}
          </b>
        ))}
        {showCompare && href ? (
          <Link data-r2="changelog-compare" href={href} prefetch={false}>
            {locale === 'zh' ? '打开这次对比' : 'Open that comparison'}{' '}
            <ArrowRight className="size-3.5" aria-hidden />
          </Link>
        ) : null}
      </div>
    </li>
  );
}
