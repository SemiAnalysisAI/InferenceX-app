import { ArrowRight, ArrowUpRight } from 'lucide-react';
import Link from 'next/link';

import { LandingPageAnalytics } from '@/components/landing/landing-analytics';
import { SupportersBar } from '@/components/quotes/supporters-bar';
import { IntentPrefetchLink } from '@/components/ui/intent-prefetch-link';
import { formatBlogDate } from '@/lib/blog/blog';
import { localePath, type Locale } from '@/lib/i18n/i18n';
import { DEFAULT_INFERENCE_MODEL_SLUG, getDashboardRoute } from '@/lib/routing/dashboard-routes';

import { EndorserAvatarCluster } from '../shared/nav-items';
import {
  formatFactNumber,
  getRecentNews,
  PLATFORM_SUITES,
  REDESIGN_COPY,
  REDESIGN_FACTS,
  REDESIGN_HARDWARE_RESULTS,
  REPO_URL,
  VENDOR_LOGO_SRC,
} from '../shared/redesign-data';

export function PrismLanding({ locale }: { locale: Locale }) {
  const t = REDESIGN_COPY[locale];
  const recentNews = getRecentNews(4);
  const dashboardHref = localePath(
    `${getDashboardRoute('inference').path}/${DEFAULT_INFERENCE_MODEL_SLUG}`,
    locale,
  );
  const calcHref = localePath(getDashboardRoute('profit-estimator').path, locale);

  return (
    <main className="relative">
      <LandingPageAnalytics />

      {/* Full-Bleed Edge-to-Edge Executive Hero */}
      <section
        data-testid="v8-hero"
        className="relative isolate overflow-hidden bg-[#09090b] pb-20 pt-10 text-white sm:pb-24 sm:pt-14"
      >
        <img
          src="/brand/social/home.jpg"
          alt=""
          width={1200}
          height={630}
          className="absolute inset-0 -z-10 h-full w-full object-cover object-right opacity-45 md:opacity-80"
        />
        <div className="absolute inset-0 -z-10 bg-gradient-to-r from-[#09090b] via-[#09090b]/90 to-[#09090b]/35" />
        <div className="absolute inset-x-0 bottom-0 -z-10 h-24 bg-gradient-to-t from-[#09090b] to-transparent" />

        <div className="container mx-auto px-4 lg:px-8">
          <div className="flex max-w-3xl flex-col gap-6">
            <div className="flex flex-wrap items-center gap-2 text-xs font-semibold">
              <span className="rounded-full bg-indigo-500/20 px-3 py-1 text-indigo-300 ring-1 ring-indigo-400/30">
                {formatFactNumber(REDESIGN_FACTS.chips, locale)} {t.chipsLabel}
              </span>
              <span className="rounded-full bg-white/10 px-3 py-1 text-zinc-200 ring-1 ring-white/15">
                {formatFactNumber(REDESIGN_FACTS.models, locale)} {t.modelsLabel}
              </span>
              <span className="rounded-full bg-amber-500/20 px-3 py-1 text-amber-300 ring-1 ring-amber-400/30">
                {formatFactNumber(REDESIGN_FACTS.weeklyDatapoints, locale)}+ {t.weeklyLabel}
              </span>
            </div>

            <h1 className="uiv-grotesk text-4xl leading-none font-bold tracking-tight text-balance text-white sm:text-5xl lg:text-6xl">
              {t.headline}
            </h1>

            <p className="max-w-2xl text-base leading-7 text-zinc-300 sm:text-lg">{t.subhead}</p>

            <div className="flex flex-wrap items-center gap-3 pt-1">
              <IntentPrefetchLink
                href={dashboardHref}
                className="inline-flex h-12 items-center gap-2 rounded-xl bg-indigo-500 px-6 text-sm font-semibold text-white shadow-lg transition-colors hover:bg-indigo-400"
              >
                <span>{t.openDashboard}</span>
                <ArrowRight className="size-4" aria-hidden />
              </IntentPrefetchLink>
              <IntentPrefetchLink
                href={calcHref}
                className="inline-flex h-12 items-center gap-2 rounded-xl border border-white/25 bg-white/5 px-6 text-sm font-semibold text-white backdrop-blur-sm transition-colors hover:bg-white/15"
              >
                <span>{t.revenueCalculator}</span>
              </IntentPrefetchLink>
              <a
                href={REPO_URL}
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex h-12 items-center gap-1 px-3 text-sm font-medium text-zinc-300 hover:text-white"
              >
                <span>{t.githubRepo}</span>
                <ArrowUpRight className="size-4" aria-hidden />
              </a>
            </div>

            <div className="flex items-center gap-3 pt-2">
              <EndorserAvatarCluster ringClass="ring-[#09090b]" />
              <p className="max-w-lg text-xs leading-5 text-zinc-300">{t.endorsedLine}</p>
            </div>
          </div>
        </div>
      </section>

      {/* Overlapping Quick-Launch Accelerator Fold Bar */}
      <div className="container relative z-20 mx-auto -mt-10 flex flex-col gap-12 px-4 lg:px-8">
        <section
          aria-label={t.featuredHardware}
          className="rounded-2xl border border-border/40 bg-card p-4 shadow-xl sm:p-5"
        >
          <div className="mb-3 flex items-center justify-between px-1">
            <span className="text-xs font-semibold tracking-wider uppercase text-muted-foreground">
              {t.featuredHardware}
            </span>
            <Link
              href={localePath('/hardware', locale)}
              className="inline-flex items-center gap-1 text-xs font-semibold text-indigo-600 hover:underline dark:text-indigo-400"
            >
              <span>{t.viewResults}</span>
              <ArrowRight className="size-3.5" aria-hidden />
            </Link>
          </div>
          <div className="grid gap-2.5 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-6">
            {REDESIGN_HARDWARE_RESULTS.map((item) => (
              <IntentPrefetchLink
                key={item.id}
                href={localePath(item.href, locale)}
                className="group flex items-center gap-2.5 rounded-xl border border-border/35 bg-background/70 p-3 transition-all hover:border-indigo-500/60 hover:bg-card hover:shadow-xs"
              >
                <span className="flex size-8 shrink-0 items-center justify-center rounded-lg bg-white p-1.5 shadow-xs">
                  <img
                    src={VENDOR_LOGO_SRC[item.vendor] ?? '/logos/nvidia-color.svg'}
                    alt=""
                    className="max-h-full w-auto"
                  />
                </span>
                <span className="min-w-0 flex-1">
                  <span className="block truncate text-xs font-bold text-foreground group-hover:text-indigo-600 dark:group-hover:text-indigo-400">
                    {locale === 'zh' ? item.titleZh : item.title}
                  </span>
                  <span className="block truncate text-3xs text-muted-foreground">
                    {locale === 'zh' ? item.subtitleZh : item.subtitle}
                  </span>
                </span>
              </IntentPrefetchLink>
            ))}
          </div>
        </section>

        {/* Visual Suite Showcase */}
        <section className="flex flex-col gap-5">
          <div>
            <h2 className="uiv-grotesk text-2xl font-bold tracking-tight text-foreground sm:text-3xl">
              {t.platformSuites}
            </h2>
            <p className="mt-1 text-sm text-muted-foreground">{t.platformSuitesDesc}</p>
          </div>

          <div className="grid gap-4 md:grid-cols-2">
            {PLATFORM_SUITES.slice(0, 4).map((suite) => (
              <IntentPrefetchLink
                key={suite.id}
                href={localePath(suite.href, locale)}
                className="group relative flex min-h-56 flex-col justify-end overflow-hidden rounded-2xl border border-border/35 bg-[#09090b] p-6 text-white shadow-sm"
              >
                <img
                  src={suite.image}
                  alt=""
                  className="absolute inset-0 h-full w-full object-cover object-right opacity-70 transition-transform duration-300 group-hover:scale-105"
                />
                <div className="absolute inset-0 bg-gradient-to-t from-[#09090b] via-[#09090b]/75 to-transparent" />
                <div className="relative z-10 max-w-md">
                  <span className="inline-block rounded-md bg-indigo-500/25 px-2.5 py-0.5 text-2xs font-semibold uppercase text-indigo-300">
                    {suite.tag[locale]}
                  </span>
                  <h3 className="uiv-grotesk mt-2 flex items-center gap-2 text-xl font-bold text-white">
                    <span>{suite.title[locale]}</span>
                    <ArrowRight
                      className="size-4 text-indigo-300 transition-transform group-hover:translate-x-1"
                      aria-hidden
                    />
                  </h3>
                  <p className="mt-1 text-sm leading-6 text-zinc-300">
                    {suite.description[locale]}
                  </p>
                </div>
              </IntentPrefetchLink>
            ))}
          </div>
        </section>

        {/* Latest News Cards */}
        <section className="flex flex-col gap-4">
          <div className="flex items-center justify-between">
            <h2 className="uiv-grotesk text-2xl font-bold tracking-tight text-foreground">
              {t.latestNews}
            </h2>
            <Link
              href={localePath('/news', locale)}
              className="inline-flex items-center gap-1 text-sm font-semibold text-indigo-600 hover:underline dark:text-indigo-400"
            >
              <span>{t.allNews}</span>
              <ArrowRight className="size-4" aria-hidden />
            </Link>
          </div>
          <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
            {recentNews.map((entry) => (
              <Link
                key={entry.id}
                href={localePath(`/news/${entry.id}`, locale)}
                className="group flex flex-col justify-between gap-3 rounded-2xl border border-border/35 bg-card p-5 transition-all hover:border-indigo-500/50 hover:shadow-sm"
              >
                <div className="flex flex-col gap-2">
                  <time className="text-2xs font-semibold text-indigo-600 tabular-nums dark:text-indigo-400">
                    {formatBlogDate(entry.date, locale)}
                  </time>
                  <h3 className="text-sm leading-snug font-semibold text-foreground group-hover:text-indigo-600 dark:group-hover:text-indigo-400">
                    {entry[locale].title}
                  </h3>
                  <p className="line-clamp-2 text-xs leading-5 text-muted-foreground">
                    {entry[locale].summary}
                  </p>
                </div>
                <span className="inline-flex items-center gap-1 text-xs font-semibold text-foreground">
                  <span>{t.readMore}</span>
                  <ArrowRight
                    className="size-3.5 transition-transform group-hover:translate-x-0.5"
                    aria-hidden
                  />
                </span>
              </Link>
            ))}
          </div>
        </section>

        <SupportersBar locale={locale} placement="landing_section" />
      </div>
    </main>
  );
}
