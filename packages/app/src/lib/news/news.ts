import { type ModelName, type ScenarioKey, SITE_URL } from '@semianalysisai/inferencex-constants';

import { type Locale, localePath } from '@/lib/i18n/i18n';
import { getDashboardRoute } from '@/lib/routing/dashboard-routes';

import { NEWS_2025_Q4 } from './entries/2025-q4';
import { NEWS_2026_Q1 } from './entries/2026-q1';
import { NEWS_2026_Q2 } from './entries/2026-q2';
import { NEWS_2026_Q3 } from './entries/2026-q3';
import { NEWS_2026_Q4 } from './entries/2026-q4';

export interface NewsCopy {
  title: string;
  summary: string;
}

/** Two snapshots of the same systems on the inference dashboard, drawn as before and after curves. */
export interface NewsComparison {
  model: ModelName;
  /** Defaults to the agentic scenario. */
  sequence?: ScenarioKey;
  /** One precision key, or several joined with commas. */
  precision: string;
  /** Dashboard hardware keys (`<hardware>_<framework>`). */
  gpus: readonly string[];
  /** Engine graph (`g_engine`) for a model whose engines never share a graph. */
  engine?: string;
  before: string;
  after: string;
}

export const NEWS_TAGS = {
  optimization: { en: 'Optimization', zh: '性能优化' },
  'new-model': { en: 'New model', zh: '新模型' },
  'new-accelerator': { en: 'New accelerator', zh: '新加速器' },
  results: { en: 'Results', zh: '结果' },
  feature: { en: 'Feature', zh: '新功能' },
  article: { en: 'Article', zh: '文章' },
} as const;

export type NewsTag = keyof typeof NEWS_TAGS;

export interface NewsEntry {
  /**
   * Stable anchor, feed guid and notification key: `YYYY-MM-DD-<slug>` with the date the entry first
   * shipped. Never rename one after it ships, even when `date` or the copy is corrected.
   */
  id: string;
  date: string;
  tag: NewsTag;
  /** Public path of the logo shown next to the entry. */
  logo: string;
  /** Site path (`/infx/...`) or absolute URL the entry points to. */
  href?: string;
  /** Major optimization. The entry links to its before and after curves instead of `href`. */
  compare?: NewsComparison;
  en: NewsCopy;
  zh: NewsCopy;
}

const NEWS_ENTRIES: readonly NewsEntry[] = [
  ...NEWS_2025_Q4,
  ...NEWS_2026_Q1,
  ...NEWS_2026_Q2,
  ...NEWS_2026_Q3,
  ...NEWS_2026_Q4,
];

export function getAllNews(entries: readonly NewsEntry[] = NEWS_ENTRIES): NewsEntry[] {
  return entries.toSorted((a, b) => b.date.localeCompare(a.date) || a.id.localeCompare(b.id));
}

export function newsAnchorUrl(id: string, locale: Locale = 'en'): string {
  return `${SITE_URL}${localePath('/news', locale)}#${id}`;
}

export function newsComparisonHref(compare: NewsComparison): string {
  const query = new URLSearchParams({
    g_model: compare.model,
    g_rundate: compare.after,
    i_seq: compare.sequence ?? 'agentic-traces',
    i_prec: compare.precision,
    i_xmode: 'interactivity',
    i_gpus: compare.gpus.join(','),
    i_dates: `${compare.before},${compare.after}`,
  });
  if (compare.engine) query.set('g_engine', compare.engine);
  return `${getDashboardRoute('inference').path}?${query}`;
}

/** Site path or absolute URL the entry opens, if any. */
export function newsEntryHref(entry: NewsEntry): string | undefined {
  return entry.compare ? newsComparisonHref(entry.compare) : entry.href;
}

/** Where a feed item or Slack message sends the reader: the entry's target, else its anchor. */
export function newsEntryUrl(entry: NewsEntry): string {
  const href = newsEntryHref(entry);
  if (!href) return newsAnchorUrl(entry.id);
  return href.startsWith('/') ? `${SITE_URL}${href}` : href;
}
