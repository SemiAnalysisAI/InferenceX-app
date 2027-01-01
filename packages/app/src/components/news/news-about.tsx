import { GITHUB_OWNER, GITHUB_REPO, GPU_KEYS } from '@semianalysisai/inferencex-constants';
import { ArrowUpRight } from 'lucide-react';
import Link from 'next/link';

import { GENERATED_FAQ_DATA } from '@/components/about/faq-shared';
import { Heading } from '@/components/ui/heading';
import { READING_LINK_CLASS, READING_TEXT_CLASS } from '@/components/ui/reading-layout';
import { Stat } from '@/components/ui/stat';
import { localePath, type Locale } from '@/lib/i18n/i18n';
import { AGENTX_ROUTE } from '@/lib/routing/dashboard-routes';
import { cn } from '@/lib/shared/utils';
import { NewsAboutStars } from './news-about-stars';

const REPO_URL = `https://github.com/${GITHUB_OWNER}/${GITHUB_REPO}`;
/** Floor of the total on the submissions page. */
const PUBLISHED_DATAPOINTS = 88_000;

/** Counts come from the registries the dashboard and About FAQ already render. */
export const NEWS_ABOUT_FACTS = {
  chips: GPU_KEYS.size,
  models: GENERATED_FAQ_DATA.modelNames.length,
};

/** Companies whose compute capacity planning teams endorse InferenceX, in the order the copy names them. */
export const NEWS_ABOUT_ENDORSERS = [
  { name: 'OpenAI', logo: 'openai.svg' },
  { name: 'Microsoft', logo: 'microsoft.svg' },
  { name: 'Oracle', logo: 'oracle.svg' },
  { name: 'Meta', logo: 'meta-color.svg' },
  { name: 'Amazon', logo: 'amazon.svg' },
] as const;

const copy = {
  en: {
    title: 'About InferenceX',
    intro:
      'InferenceX compares accelerator systems across the full speed curve and normalizes results by power and total cost of ownership (TCO).',
    chips: 'Accelerators tested',
    models: 'Models benchmarked',
    datapoints: 'Data points published',
    endorsed:
      'Endorsed by compute capacity planning teams at OpenAI, Microsoft, Oracle, Meta, Amazon and more.',
    methodology: 'AgentX methodology',
  },
  zh: {
    title: '关于 InferenceX',
    intro:
      'InferenceX 对比加速器系统在整个速度区间内的表现，并按功耗和总拥有成本（TCO）进行归一化。',
    chips: '已测加速器',
    models: '已测模型',
    datapoints: '已发布数据点',
    endorsed: '获得 OpenAI、Microsoft、Oracle、Meta、Amazon 等公司算力容量规划团队的认可。',
    methodology: 'AgentX 测试方法',
  },
};

const fmt = (value: number, locale: Locale) =>
  value.toLocaleString(locale === 'zh' ? 'zh-CN' : 'en-US');

/** The benchmark's scope and sources, below the result. */
export function NewsAbout({ locale }: { locale: Locale }) {
  const t = copy[locale];
  const stats = [
    [fmt(NEWS_ABOUT_FACTS.chips, locale), t.chips],
    [fmt(NEWS_ABOUT_FACTS.models, locale), t.models],
    [`${fmt(PUBLISHED_DATAPOINTS, locale)}+`, t.datapoints],
  ];
  return (
    <section
      className="mt-2 grid gap-x-12 gap-y-4 border-t border-border pt-6 lg:grid-cols-[minmax(0,1fr)_20rem] lg:pt-8"
      data-testid="news-about"
    >
      <div className="space-y-2">
        <Heading as="h2" level="section" className="font-semibold">
          {t.title}
        </Heading>
        <p className={READING_TEXT_CLASS}>{t.intro}</p>
      </div>
      <dl className="divide-y divide-border lg:row-span-2 lg:self-start">
        {stats.map(([value, label]) => (
          <Stat
            key={label}
            label={label}
            value={value}
            className="flex items-baseline justify-between gap-2 py-2 [&>dt]:text-sm"
            valueClassName="mt-0"
          />
        ))}
      </dl>
      <div className="flex flex-wrap items-center gap-x-6 text-sm">
        <Link
          href={localePath(`${AGENTX_ROUTE.path}/methodology`, locale)}
          data-news-event="news_methodology_clicked"
          className={cn(READING_LINK_CLASS, 'inline-flex min-h-11 items-center')}
        >
          {t.methodology}
        </Link>
        <a
          href={REPO_URL}
          className="inline-flex min-h-11 items-center gap-2 text-brand hover:underline"
        >
          GitHub <NewsAboutStars locale={locale} />
          <ArrowUpRight aria-hidden className="size-4" />
        </a>
      </div>
      <div
        className="flex flex-col gap-3 sm:flex-row sm:items-center sm:gap-6 lg:col-span-full"
        data-testid="news-about-endorsers"
      >
        <ul className="flex shrink-0 gap-3" aria-hidden>
          {NEWS_ABOUT_ENDORSERS.map((company) => (
            <li key={company.name} className="size-5">
              <img src={`/logos/${company.logo}`} alt="" className="size-full object-contain" />
            </li>
          ))}
        </ul>
        <p className="text-sm leading-6 text-muted-foreground">{t.endorsed}</p>
      </div>
    </section>
  );
}
