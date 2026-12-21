import {
  NEWS_ABOUT_COPY,
  NEWS_ABOUT_ENDORSERS,
  NEWS_ABOUT_FACTS,
  WEEKLY_DATAPOINTS,
} from '@/components/news/news-about';
import { formatBlogDate } from '@/lib/blog/blog';
import { hasZhSibling, isZhPathname, localePath, type Locale } from '@/lib/i18n/i18n';
import { getAllNews, NEWS_TAGS, newsEntryHref, type NewsEntry } from '@/lib/news/news';
import {
  AGENTX_ROUTE,
  DEFAULT_INFERENCE_MODEL_SLUG,
  getDashboardRoute,
} from '@/lib/routing/dashboard-routes';

/** First multiplier a headline states ("up to 1.5x", "2.2x to 3.8x"); the delta badge on changelog rows. */
export function newsDelta(title: string): string | null {
  const match =
    /(?<![\w.])(?<low>\d+(?:\.\d+)?x)(?![\w])(?:\s(?:to|-)\s(?<high>\d+(?:\.\d+)?x)(?![\w]))?/u.exec(
      title,
    );
  if (!match?.groups) return null;
  const { low, high } = match.groups;
  return high ? `${low}-${high}` : (low ?? null);
}

export interface WorkbenchNewsItem {
  id: string;
  /** The story page. */
  href: string;
  /** The exact published comparison or snapshot the story opens, when it has one. */
  evidenceHref: string | null;
  title: string;
  tag: string;
  date: string;
  dateLabel: string;
  delta: string | null;
}

export function workbenchNewsItem(entry: NewsEntry, locale: Locale): WorkbenchNewsItem {
  const evidence = newsEntryHref(entry);
  return {
    id: entry.id,
    href: localePath(`/news/${entry.id}`, locale),
    evidenceHref:
      evidence?.startsWith('/') && !isZhPathname(evidence)
        ? localePath(evidence, locale)
        : (evidence ?? null),
    title: entry[locale].title,
    tag: NEWS_TAGS[entry.tag][locale],
    date: entry.date,
    dateLabel: formatBlogDate(entry.date, locale),
    delta: newsDelta(entry.en.title),
  };
}

const NAV = {
  en: {
    compare: 'Compare',
    rank: 'Rank',
    cost: 'Cost',
    learn: 'Learn',
    home: 'Home',
    dashboard: 'Inference Dashboard',
    comparisons: 'Comparisons',
    perfPerDollar: 'Performance per Dollar',
    historical: 'Historical Trends',
    evaluation: 'Accuracy Evals',
    profit: 'Profit Estimator',
    rankings: 'GPU Rankings',
    hardware: 'Hardware Results',
    chips: 'Chip Specs & Pricing',
    calculator: 'TCO Calculator',
    fleet: 'Fleet Lifecycle',
    news: 'News',
    methods: 'AgentX Methods',
    about: 'About',
    api: 'API Reference',
  },
  zh: {
    compare: '对比',
    rank: '排行',
    cost: '成本',
    learn: '了解',
    home: '首页',
    dashboard: '推理仪表板',
    comparisons: '性能对比',
    perfPerDollar: '每美元性能',
    historical: '历史趋势',
    evaluation: '准确率评估',
    profit: '利润估算',
    rankings: 'GPU 排行榜',
    hardware: '硬件结果',
    chips: '芯片规格与价格',
    calculator: 'TCO 计算器',
    fleet: '集群生命周期',
    news: '动态',
    methods: 'AgentX 测试方法',
    about: '关于',
    api: 'API 文档',
  },
} as const;

type NavKey = keyof (typeof NAV)['en'];

const NAV_GROUPS: readonly { heading: NavKey; links: readonly [NavKey, string][] }[] = [
  {
    heading: 'compare',
    links: [
      ['dashboard', `${getDashboardRoute('inference').path}/${DEFAULT_INFERENCE_MODEL_SLUG}`],
      ['comparisons', '/compare'],
      ['perfPerDollar', '/compare-per-dollar'],
      ['historical', getDashboardRoute('historical').path],
      ['evaluation', getDashboardRoute('evaluation').path],
    ],
  },
  {
    heading: 'rank',
    links: [
      ['rankings', '/rankings'],
      ['hardware', '/hardware'],
      ['chips', '/chips'],
    ],
  },
  {
    heading: 'cost',
    links: [
      ['calculator', getDashboardRoute('calculator').path],
      ['fleet', getDashboardRoute('fleet').path],
      ['profit', getDashboardRoute('profit-estimator').path],
    ],
  },
  {
    heading: 'learn',
    links: [
      ['news', '/news'],
      ['methods', `${AGENTX_ROUTE.path}/methodology`],
      ['about', '/about'],
      ['api', '/api'],
    ],
  },
];

const linkFor = (path: string, locale: Locale) =>
  locale === 'zh' && hasZhSibling(path) ? localePath(path, locale) : path;

export interface WorkbenchNavLink {
  key: string;
  label: string;
  href: string;
}

export interface WorkbenchLocaleContent {
  banner: (typeof NEWS_ABOUT_COPY)[Locale];
  nav: { heading: string; links: WorkbenchNavLink[] }[];
  /** The four bottom-bar destinations on phones; everything else sits under More. */
  tabs: WorkbenchNavLink[];
  homeHref: string;
  newsHref: string;
  methodologyHref: string;
  ticker: WorkbenchNewsItem[];
}

export interface WorkbenchContent {
  facts: { chips: number; models: number; weekly: number; news: number };
  endorsers: readonly { name: string; logo: string }[];
  en: WorkbenchLocaleContent;
  zh: WorkbenchLocaleContent;
}

function localeContent(locale: Locale): WorkbenchLocaleContent {
  const t = NAV[locale];
  const nav = NAV_GROUPS.map((group) => ({
    heading: t[group.heading],
    links: group.links.map(([key, path]) => ({ key, label: t[key], href: linkFor(path, locale) })),
  }));
  const find = (key: NavKey) => nav.flatMap((g) => g.links).find((link) => link.key === key)!;
  return {
    banner: NEWS_ABOUT_COPY[locale],
    nav,
    tabs: [
      { key: 'home', label: t.home, href: localePath('/', locale) },
      { ...find('dashboard'), label: t.compare },
      { ...find('rankings'), label: t.rank },
      find('news'),
    ],
    homeHref: localePath('/', locale),
    newsHref: localePath('/news', locale),
    methodologyHref: linkFor(`${AGENTX_ROUTE.path}/methodology`, locale),
    ticker: getAllNews()
      .slice(0, 6)
      .map((entry) => workbenchNewsItem(entry, locale)),
  };
}

let cached: WorkbenchContent | null = null;

/** Server-side facts, nav and the latest changes for the workbench variants. */
export function getWorkbenchContent(): WorkbenchContent {
  cached ??= {
    facts: { ...NEWS_ABOUT_FACTS, weekly: WEEKLY_DATAPOINTS, news: getAllNews().length },
    endorsers: NEWS_ABOUT_ENDORSERS,
    en: localeContent('en'),
    zh: localeContent('zh'),
  };
  return cached;
}
