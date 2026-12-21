import { GITHUB_OWNER, GITHUB_REPO } from '@semianalysisai/inferencex-constants';

import { NEWS_ABOUT_FACTS } from '@/components/news/news-about';
import {
  NEWS_ABOUT_COPY,
  NEWS_ABOUT_ENDORSERS,
  WEEKLY_DATAPOINTS,
} from '@/components/news/news-about-copy';
import { NEWS_LABELS } from '@/components/news/news-dialog-footer';
import { formatBlogDate } from '@/lib/blog/blog';
import { agentxDashboardHref, FEATURED_AGENTX_MODELS } from '@/lib/compare/compare-agentx';
import { localePath, type Locale } from '@/lib/i18n/i18n';
import { getAllNews, NEWS_TAGS } from '@/lib/news/news';
import { AGENTX_ROUTE, getDashboardRoute } from '@/lib/routing/dashboard-routes';

/** Strings the redesign adds. Everything else reuses copy the site already ships. */
const EXTRA = {
  en: {
    news: 'updates published',
    calculator: 'Token Revenue Calculator',
    dashboard: 'Dashboard',
    latest: 'Latest update',
    results: 'Latest Results',
  },
  zh: {
    news: '条已发布动态',
    calculator: 'Token 收入计算器',
    dashboard: '仪表板',
    latest: '最近更新',
    results: '最新结果',
  },
} as const;

export interface RedesignNewsItem {
  id: string;
  href: string;
  title: string;
  tag: string;
  date: string;
  dateLabel: string;
}

export interface RedesignLocaleContent {
  copy: (typeof NEWS_ABOUT_COPY)[Locale] &
    (typeof EXTRA)[Locale] & { newsTitle: string; allNews: string };
  links: { calculator: string; dashboard: string; methodology: string; news: string };
  news: RedesignNewsItem[];
}

export interface RedesignContent {
  facts: { chips: number; models: number; weekly: number; news: number };
  endorsers: readonly { name: string; logo: string }[];
  repoUrl: string;
  en: RedesignLocaleContent;
  zh: RedesignLocaleContent;
}

function localeContent(locale: Locale): RedesignLocaleContent {
  const news = getAllNews();
  return {
    copy: {
      ...NEWS_ABOUT_COPY[locale],
      ...EXTRA[locale],
      newsTitle: NEWS_LABELS[locale].title,
      allNews: NEWS_LABELS[locale].all,
    },
    links: {
      calculator: localePath(getDashboardRoute('profit-estimator-per-gigawatt').path, locale),
      dashboard: agentxDashboardHref(locale, FEATURED_AGENTX_MODELS[0]),
      methodology: localePath(`${AGENTX_ROUTE.path}/methodology`, locale),
      news: localePath('/news', locale),
    },
    news: news.slice(0, 4).map((entry) => ({
      id: entry.id,
      href: localePath(`/news/${entry.id}`, locale),
      title: entry[locale].title,
      tag: NEWS_TAGS[entry.tag][locale],
      date: entry.date,
      dateLabel: formatBlogDate(entry.date, locale),
    })),
  };
}

let cached: RedesignContent | null = null;

/** Server-side facts and copy for the redesign variants, computed from the same registries the site renders. */
export function getRedesignContent(): RedesignContent {
  cached ??= {
    facts: {
      ...NEWS_ABOUT_FACTS,
      weekly: WEEKLY_DATAPOINTS,
      news: getAllNews().length,
    },
    endorsers: NEWS_ABOUT_ENDORSERS,
    repoUrl: `https://github.com/${GITHUB_OWNER}/${GITHUB_REPO}`,
    en: localeContent('en'),
    zh: localeContent('zh'),
  };
  return cached;
}
