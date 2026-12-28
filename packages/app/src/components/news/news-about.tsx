import { GITHUB_OWNER, GITHUB_REPO, GPU_KEYS } from '@semianalysisai/inferencex-constants';
import { ArrowUpRight } from 'lucide-react';
import Link from 'next/link';

import { GENERATED_FAQ_DATA } from '@/components/about/faq-shared';
import { buttonVariants } from '@/components/ui/button';
import { localePath, type Locale } from '@/lib/i18n/i18n';
import { AGENTX_ROUTE } from '@/lib/routing/dashboard-routes';
import { cn } from '@/lib/shared/utils';
import {
  NEWS_ABOUT_COPY as copy,
  NEWS_ABOUT_ENDORSERS,
  WEEKLY_DATAPOINTS,
} from './news-about-copy';
import { NewsAboutStars } from './news-about-stars';

export { NEWS_ABOUT_ENDORSERS } from './news-about-copy';

const REPO_URL = `https://github.com/${GITHUB_OWNER}/${GITHUB_REPO}`;

/** Counts come from the registries the dashboard and About FAQ already render. */
export const NEWS_ABOUT_FACTS = {
  chips: GPU_KEYS.size,
  models: GENERATED_FAQ_DATA.modelNames.length,
};

const fmt = (value: number, locale: Locale) =>
  value.toLocaleString(locale === 'zh' ? 'zh-CN' : 'en-US');

/** The banner under each news chart that explains InferenceX and who relies on it. */
export function NewsAbout({ locale }: { locale: Locale }) {
  const t = copy[locale];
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
