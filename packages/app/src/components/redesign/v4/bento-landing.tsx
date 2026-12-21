import { ArrowRight, ArrowUpRight, Cpu, Layers, Zap } from 'lucide-react';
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
  getFeaturedQuotes,
  getRecentNews,
  PLATFORM_SUITES,
  REDESIGN_COPY,
  REDESIGN_FACTS,
  REDESIGN_HARDWARE_RESULTS,
  REPO_URL,
  VENDOR_LOGO_SRC,
} from '../shared/redesign-data';

export function BentoLanding({ locale }: { locale: Locale }) {
  const t = REDESIGN_COPY[locale];
  const recentNews = getRecentNews(4);
  const featuredQuote = getFeaturedQuotes(1)[0];
  const dashboardHref = localePath(
    `${getDashboardRoute('inference').path}/${DEFAULT_INFERENCE_MODEL_SLUG}`,
    locale,
  );
  const calcHref = localePath(getDashboardRoute('profit-estimator').path, locale);

  return (
    <main className="relative">
      <LandingPageAnalytics />
      <div className="container mx-auto flex flex-col gap-5 px-4 lg:px-8">
        {/* Top Asymmetric Bento Row */}
        <section data-testid="v4-hero" className="grid gap-4 lg:grid-cols-12">
          <div className="relative isolate flex flex-col justify-between overflow-hidden rounded-3xl border border-border/30 bg-[#0b1014] p-6 text-white shadow-lg sm:p-8 lg:col-span-8 lg:p-10">
            <img
              src="/brand/social/home.jpg"
              alt=""
              width={1200}
              height={630}
              className="absolute inset-0 -z-10 h-full w-full object-cover object-right opacity-55 sm:opacity-90"
            />
            <div className="absolute inset-0 -z-10 bg-gradient-to-r from-[#0b1014] via-[#0b1014]/90 to-[#0b1014]/25" />

            <div className="flex max-w-xl flex-col gap-4">
              <span className="inline-flex w-fit items-center rounded-full bg-blue-500/20 px-3 py-1 text-xs font-semibold text-blue-300 ring-1 ring-blue-400/30">
                {t.eyebrow}
              </span>
              <h1 className="uiv-jakarta text-3xl leading-tight font-bold tracking-tight text-white sm:text-4xl">
                {t.headline}
              </h1>
              <p className="text-sm leading-6 text-white/80 sm:text-base">{t.subhead}</p>
            </div>

            <div className="mt-8 flex flex-col gap-5">
              <div className="flex flex-wrap items-center gap-2.5">
                <IntentPrefetchLink
                  href={dashboardHref}
                  className="inline-flex h-11 items-center gap-2 rounded-full bg-blue-500 px-5 text-sm font-semibold text-white shadow-md transition-colors hover:bg-blue-400"
                >
                  <span>{t.openDashboard}</span>
                  <ArrowRight className="size-4" aria-hidden />
                </IntentPrefetchLink>
                <IntentPrefetchLink
                  href={calcHref}
                  className="inline-flex h-11 items-center gap-2 rounded-full bg-white/10 px-5 text-sm font-semibold text-white ring-1 ring-white/25 backdrop-blur-sm transition-colors hover:bg-white/20"
                >
                  <span>{t.revenueCalculator}</span>
                </IntentPrefetchLink>
                <a
                  href={REPO_URL}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex h-11 items-center gap-1 rounded-full px-3 text-sm font-medium text-white/80 hover:text-white"
                >
                  <span>{t.githubRepo}</span>
                  <ArrowUpRight className="size-4" aria-hidden />
                </a>
              </div>

              <div className="flex items-center gap-3">
                <EndorserAvatarCluster ringClass="ring-[#0b1014]" />
                <p className="max-w-md text-xs leading-5 text-white/75">{t.endorsedLine}</p>
              </div>
            </div>
          </div>

          {/* Stacked KPI Bento Column */}
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-3 lg:col-span-4 lg:grid-cols-1">
            <div className="flex items-center justify-between rounded-3xl border border-border/30 bg-card p-6 shadow-xs">
              <div>
                <div className="text-xs font-semibold text-muted-foreground">{t.chipsLabel}</div>
                <div className="uiv-jakarta mt-1 text-4xl font-bold text-foreground tabular-nums">
                  {formatFactNumber(REDESIGN_FACTS.chips, locale)}
                </div>
              </div>
              <span className="flex size-12 items-center justify-center rounded-2xl bg-blue-500/10 text-blue-600 dark:text-blue-400">
                <Cpu className="size-6" aria-hidden />
              </span>
            </div>

            <div className="flex items-center justify-between rounded-3xl border border-border/30 bg-card p-6 shadow-xs">
              <div>
                <div className="text-xs font-semibold text-muted-foreground">{t.modelsLabel}</div>
                <div className="uiv-jakarta mt-1 text-4xl font-bold text-foreground tabular-nums">
                  {formatFactNumber(REDESIGN_FACTS.models, locale)}
                </div>
              </div>
              <span className="flex size-12 items-center justify-center rounded-2xl bg-cyan-500/10 text-cyan-600 dark:text-cyan-400">
                <Layers className="size-6" aria-hidden />
              </span>
            </div>

            <div className="flex items-center justify-between rounded-3xl border border-border/30 bg-gradient-to-br from-blue-600 to-indigo-700 p-6 text-white shadow-sm">
              <div>
                <div className="text-xs font-semibold text-blue-100">{t.weeklyLabel}</div>
                <div className="uiv-jakarta mt-1 text-4xl font-bold tabular-nums">
                  {formatFactNumber(REDESIGN_FACTS.weeklyDatapoints, locale)}+
                </div>
              </div>
              <span className="flex size-12 items-center justify-center rounded-2xl bg-white/15 text-white">
                <Zap className="size-6" aria-hidden />
              </span>
            </div>
          </div>
        </section>

        {/* Row 2: Visual Suite Bento Trio */}
        <section className="grid gap-4 md:grid-cols-3">
          {PLATFORM_SUITES.slice(0, 3).map((suite) => (
            <IntentPrefetchLink
              key={suite.id}
              href={localePath(suite.href, locale)}
              className="group relative flex min-h-44 flex-col justify-end overflow-hidden rounded-3xl border border-border/30 bg-[#0b1014] p-5 text-white shadow-xs"
            >
              <img
                src={suite.image}
                alt=""
                className="absolute inset-0 h-full w-full object-cover object-right opacity-65 transition-transform duration-300 group-hover:scale-105"
              />
              <div className="absolute inset-0 bg-gradient-to-t from-[#0b1014] via-[#0b1014]/75 to-transparent" />
              <div className="relative z-10">
                <span className="text-2xs font-semibold tracking-wider uppercase text-cyan-300">
                  {suite.tag[locale]}
                </span>
                <h2 className="uiv-jakarta mt-0.5 flex items-center justify-between text-lg font-bold">
                  <span>{suite.title[locale]}</span>
                  <ArrowRight
                    className="size-4 transition-transform group-hover:translate-x-1"
                    aria-hidden
                  />
                </h2>
                <p className="mt-1 line-clamp-2 text-xs text-white/75">
                  {suite.description[locale]}
                </p>
              </div>
            </IntentPrefetchLink>
          ))}
        </section>

        {/* Row 3: Hardware Results Bento + Quote Bento */}
        <section className="grid gap-4 lg:grid-cols-12">
          <div className="rounded-3xl border border-border/30 bg-card p-6 shadow-xs lg:col-span-8">
            <div className="mb-4 flex items-center justify-between gap-2">
              <div>
                <h2 className="uiv-jakarta text-lg font-bold text-foreground">
                  {t.featuredHardware}
                </h2>
                <p className="text-xs text-muted-foreground">{t.featuredHardwareDesc}</p>
              </div>
              <Link
                href={localePath('/hardware', locale)}
                className="rounded-full bg-accent px-3 py-1 text-xs font-semibold text-foreground hover:bg-brand hover:text-white"
              >
                {t.viewResults}
              </Link>
            </div>
            <div className="grid gap-2.5 sm:grid-cols-2">
              {REDESIGN_HARDWARE_RESULTS.map((item) => (
                <IntentPrefetchLink
                  key={item.id}
                  href={localePath(item.href, locale)}
                  className="group flex items-center gap-3 rounded-2xl border border-border/25 bg-background/70 p-3.5 transition-all hover:border-brand/50 hover:bg-card hover:shadow-xs"
                >
                  <span className="flex size-10 shrink-0 items-center justify-center rounded-xl bg-white p-2 shadow-xs">
                    <img
                      src={VENDOR_LOGO_SRC[item.vendor] ?? '/logos/nvidia-color.svg'}
                      alt=""
                      className="max-h-full w-auto"
                    />
                  </span>
                  <span className="min-w-0 flex-1">
                    <span className="block truncate text-sm font-semibold text-foreground group-hover:text-brand">
                      {locale === 'zh' ? item.titleZh : item.title}
                    </span>
                    <span className="block truncate text-xs text-muted-foreground">
                      {locale === 'zh' ? item.subtitleZh : item.subtitle}
                    </span>
                  </span>
                </IntentPrefetchLink>
              ))}
            </div>
          </div>

          {featuredQuote && (
            <div className="flex flex-col justify-between gap-4 rounded-3xl border border-border/30 bg-card p-6 shadow-xs lg:col-span-4">
              <div className="flex items-center justify-between">
                <span className="rounded-full bg-blue-500/10 px-3 py-1 text-2xs font-semibold text-blue-600 dark:text-blue-400">
                  {t.endorsementsHeading}
                </span>
                {featuredQuote.logo && (
                  <span className="flex size-8 items-center justify-center rounded-full bg-white p-1.5 shadow-xs">
                    <img
                      src={`/logos/${featuredQuote.logo}`}
                      alt=""
                      className="max-h-full w-auto"
                    />
                  </span>
                )}
              </div>
              <p className="text-sm leading-6 text-foreground">
                &ldquo;
                {locale === 'zh' && featuredQuote.textZh
                  ? featuredQuote.textZh
                  : featuredQuote.text}
                &rdquo;
              </p>
              <div className="flex items-end justify-between border-t border-border/25 pt-3">
                <div className="text-xs">
                  <div className="font-semibold text-foreground">{featuredQuote.name}</div>
                  <div className="text-muted-foreground">
                    {locale === 'zh' && featuredQuote.titleZh
                      ? featuredQuote.titleZh
                      : featuredQuote.title || featuredQuote.org}
                  </div>
                </div>
                <Link
                  href={localePath('/quotes', locale)}
                  className="text-xs font-semibold text-brand hover:underline"
                >
                  {t.allQuotes}
                </Link>
              </div>
            </div>
          )}
        </section>

        {/* Row 4: News Bento Cards */}
        <section className="rounded-3xl border border-border/30 bg-card p-6 shadow-xs">
          <div className="mb-4 flex items-center justify-between">
            <h2 className="uiv-jakarta text-lg font-bold text-foreground">{t.latestNews}</h2>
            <Link
              href={localePath('/news', locale)}
              className="inline-flex items-center gap-1 text-xs font-semibold text-brand hover:underline"
            >
              <span>{t.allNews}</span>
              <ArrowRight className="size-3.5" aria-hidden />
            </Link>
          </div>
          <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
            {recentNews.map((entry) => (
              <Link
                key={entry.id}
                href={localePath(`/news/${entry.id}`, locale)}
                className="group flex flex-col justify-between gap-2 rounded-2xl border border-border/25 bg-background/60 p-4 transition-colors hover:border-brand/50 hover:bg-background"
              >
                <div className="flex flex-col gap-1.5">
                  <span className="text-2xs font-medium text-muted-foreground tabular-nums">
                    {formatBlogDate(entry.date, locale)}
                  </span>
                  <h3 className="line-clamp-3 text-sm leading-snug font-semibold text-foreground group-hover:text-brand">
                    {entry[locale].title}
                  </h3>
                </div>
                <span className="inline-flex items-center gap-1 text-xs font-medium text-brand">
                  <span>{t.readMore}</span>
                  <ArrowRight className="size-3" aria-hidden />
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
