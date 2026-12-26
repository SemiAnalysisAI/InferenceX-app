import { GITHUB_OWNER, GITHUB_REPO, GPU_KEYS } from '@semianalysisai/inferencex-constants';
import { ArrowUpRight } from 'lucide-react';
import Link from 'next/link';

import { GENERATED_FAQ_DATA } from '@/components/about/faq-shared';
import { buttonVariants } from '@/components/ui/button';
import { localePath, type Locale } from '@/lib/i18n/i18n';
import { AGENTX_ROUTE } from '@/lib/routing/dashboard-routes';
import { cn } from '@/lib/shared/utils';
import { NewsAboutStars } from './news-about-stars';

const REPO_URL = `https://github.com/${GITHUB_OWNER}/${GITHUB_REPO}`;
/** The landing page states the same weekly floor. */
const WEEKLY_DATAPOINTS = 1000;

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

/** Banner copy, reused by the redesign variants so both surfaces say the same thing. */
export const NEWS_ABOUT_COPY = {
  en: {
    title: 'The Industry Standard for Accelerator System Benchmarking',
    intro:
      'InferenceX is the open standard for accelerator system benchmarking that is universally endorsed by almost all major buyers & renters of compute globally. We compare accelerator systems through the entire speed curve while also normalizing by power & total cost of ownership (TCO).',
    chips: 'accelerators tested',
    models: 'models benchmarked',
    weekly: 'new data points each week',
    endorsed:
      'Endorsed by compute capacity planning teams at OpenAI, Microsoft, Oracle, Meta, Amazon and more.',
    methodology: 'AgentX methodology',
  },
  zh: {
    title: '加速器系统基准测试的行业标准',
    intro:
      'InferenceX 是加速器系统基准测试的开放标准，获得全球几乎所有主要算力买家和租用方的认可。我们在完整的速度曲线上比较加速器系统，并按功耗和总拥有成本（TCO）进行归一化。',
    chips: '款已测加速器',
    models: '个已测模型',
    weekly: '每周新增数据点',
    endorsed: '获得 OpenAI、Microsoft、Oracle、Meta、Amazon 等公司算力容量规划团队的认可。',
    methodology: 'AgentX 测试方法',
  },
};

const fmt = (value: number, locale: Locale) =>
  value.toLocaleString(locale === 'zh' ? 'zh-CN' : 'en-US');

/** The banner under each news chart that explains InferenceX and who relies on it. */
export function NewsAbout({ locale }: { locale: Locale }) {
  const t = NEWS_ABOUT_COPY[locale];
  const stats = [
    [fmt(NEWS_ABOUT_FACTS.chips, locale), t.chips],
    [fmt(NEWS_ABOUT_FACTS.models, locale), t.models],
    [`${fmt(WEEKLY_DATAPOINTS, locale)}+`, t.weekly],
  ];
  return (
    <section
      className="relative isolate overflow-hidden rounded-xl bg-[#0b1014] text-white sm:mt-2"
      data-testid="news-about"
    >
      <img
        src="/brand/social/home.jpg"
        alt=""
        width={1200}
        height={630}
        className="absolute inset-0 -z-10 h-full w-full object-cover object-right opacity-60 sm:opacity-100"
      />
      <div className="flex flex-col gap-4 bg-gradient-to-r from-[#0b1014] via-[#0b1014]/90 to-transparent p-5 sm:max-w-[70%] sm:p-7">
        <h2 className="text-2xl font-semibold text-balance">{t.title}</h2>
        <p className="text-base leading-7 text-white/85">{t.intro}</p>
        <dl className="flex flex-wrap gap-x-6 gap-y-2 text-sm">
          {stats.map(([value, label]) => (
            <div key={label} className="flex items-baseline gap-1.5">
              <dt className="text-xl font-semibold tabular-nums">{value}</dt>
              <dd className="text-white/75">{label}</dd>
            </div>
          ))}
        </dl>
        <div className="flex items-center gap-3" data-testid="news-about-endorsers">
          <ul className="flex shrink-0 -space-x-1.5" aria-hidden>
            {NEWS_ABOUT_ENDORSERS.map((company) => (
              <li
                key={company.name}
                className="flex size-8 items-center justify-center rounded-full bg-white p-1.5 ring-2 ring-[#0b1014]"
              >
                <img src={`/logos/${company.logo}`} alt="" className="max-h-full w-auto" />
              </li>
            ))}
          </ul>
          <p className="text-sm leading-6 text-white/85">{t.endorsed}</p>
        </div>
        <div className="flex flex-wrap gap-2">
          <Link
            href={localePath(`${AGENTX_ROUTE.path}/methodology`, locale)}
            data-news-event="news_methodology_clicked"
            className={buttonVariants({ variant: 'brand', size: 'sm' })}
          >
            {t.methodology}
          </Link>
          <a
            href={REPO_URL}
            className={cn(
              buttonVariants({ variant: 'outline', size: 'sm' }),
              'border-white/30 bg-transparent text-white hover:bg-white/10 hover:text-white',
            )}
          >
            GitHub <NewsAboutStars locale={locale} />
            <ArrowUpRight aria-hidden />
          </a>
        </div>
      </div>
    </section>
  );
}
