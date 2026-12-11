import { SITE_URL } from '@semianalysisai/inferencex-constants';

import { type Locale, localePath } from '@/lib/i18n/i18n';

export interface NewsCopy {
  title: string;
  summary: string;
}

export interface NewsEntry {
  /** Stable anchor and notification key. Never rename one after it ships. */
  id: string;
  date: string;
  /** Site path (`/infx/...`) or absolute URL the entry points to. */
  href?: string;
  en: NewsCopy;
  zh: NewsCopy;
}

const NEWS_ENTRIES: readonly NewsEntry[] = [];

export function getAllNews(entries: readonly NewsEntry[] = NEWS_ENTRIES): NewsEntry[] {
  return entries.toSorted((a, b) => b.date.localeCompare(a.date) || a.id.localeCompare(b.id));
}

export function newsAnchorUrl(id: string, locale: Locale = 'en'): string {
  return `${SITE_URL}${localePath('/news', locale)}#${id}`;
}

/** Where a feed item or Slack message sends the reader: the entry's target, else its anchor. */
export function newsEntryUrl(entry: NewsEntry): string {
  if (!entry.href) return newsAnchorUrl(entry.id);
  return entry.href.startsWith('/') ? `${SITE_URL}${entry.href}` : entry.href;
}
