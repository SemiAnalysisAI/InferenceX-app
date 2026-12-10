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

const NEWS_ENTRIES: readonly NewsEntry[] = [
  {
    id: 'trainium3-glm-5-2-agentx',
    date: '2026-11-25',
    href: '/infx/inference/glm-5-3',
    en: {
      title: 'Trainium3 GLM 5.2 AgentX results are on the public dashboard',
      summary:
        'Amazon Trainium3 PDS GLM 5.2 AgentX results are now on the public dashboard as an InferenceX Official Preview, next to every other accelerator benchmarked on GLM 5.2.',
    },
    zh: {
      title: 'Trainium3 GLM 5.2 AgentX 结果已上线公开仪表板',
      summary:
        'Amazon Trainium3 PDS 的 GLM 5.2 AgentX 结果现已作为 InferenceX 官方预览发布在公开仪表板上，可与其他所有跑过 GLM 5.2 的加速器直接对比。',
    },
  },
];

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
