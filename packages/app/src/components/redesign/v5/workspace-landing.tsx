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

export function WorkspaceLanding({ locale }: { locale: Locale }) {
  const t = REDESIGN_COPY[locale];
  const recentNews = getRecentNews(5);
  const dashboardHref = localePath(
    `${getDashboardRoute('inference').path}/${DEFAULT_INFERENCE_MODEL_SLUG}`,
    locale,
  );
  const calcHref = localePath(getDashboardRoute('profit-estimator').path, locale);

  return (
    <main className="relative">
      <LandingPageAnalytics />
      <div className="container mx-auto flex flex-col gap-6 px-4 lg:px-6">
        {/* Panoramic Workspace Hero Banner */}
        <section
          data-testid="v5-hero"
          className="relative isolate overflow-hidden rounded-xl border border-border/40 bg-[#0f172a] text-white shadow-sm"
        >
          <img
            src="/brand/social/home.jpg"
            alt=""
            width={1200}
            height={630}
            className="absolute inset-0 -z-10 h-full w-full object-cover object-right opacity-55 md:opacity-90"
          />
          <div className="bg-gradient-to-r from-[#0f172a] via-[#0f172a]/92 to-[#0f172a]/30 px-6 py-7 sm:px-8 sm:py-9">
            <div className="flex max-w-2xl flex-col gap-4">
              <span className="w-fit rounded-md bg-sky-500/20 px-2.5 py-0.5 font-mono text-2xs font-semibold tracking-wider uppercase text-sky-300">
                {t.eyebrow}
              </span>
              <h1 className="text-2xl leading-tight font-bold tracking-tight text-white sm:text-4xl">
                {t.headline}
              </h1>
              <p className="text-sm leading-6 text-slate-200 sm:text-base">{t.subhead}</p>

              <div className="flex flex-wrap items-center gap-2.5 pt-1">
                <IntentPrefetchLink
                  href={dashboardHref}
                  className="inline-flex h-10 items-center gap-2 rounded-lg bg-sky-500 px-4 text-sm font-semibold text-slate-950 transition-colors hover:bg-sky-400"
                >
                  <span>{t.openDashboard}</span>
                  <ArrowRight className="size-4" aria-hidden />
                </IntentPrefetchLink>
                <IntentPrefetchLink
                  href={calcHref}
                  className="inline-flex h-10 items-center gap-2 rounded-lg border border-white/25 bg-white/10 px-4 text-sm font-semibold text-white transition-colors hover:bg-white/20"
                >
                  <span>{t.revenueCalculator}</span>
                </IntentPrefetchLink>
                <a
                  href={REPO_URL}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex h-10 items-center gap-1 px-2 text-sm text-slate-300 hover:text-white"
                >
                  <span>{t.githubRepo}</span>
                  <ArrowUpRight className="size-4" aria-hidden />
                </a>
              </div>

              <div className="flex items-center gap-3 pt-1">
                <EndorserAvatarCluster ringClass="ring-[#0f172a]" />
                <p className="text-xs leading-5 text-slate-300">{t.endorsedLine}</p>
              </div>
            </div>
          </div>
        </section>

        {/* 3 Workspace Overview Stat Cards */}
        <section className="grid gap-4 sm:grid-cols-3">
          <div className="rounded-xl border border-border/40 bg-card p-5">
            <div className="text-xs font-medium text-muted-foreground">{t.chipsLabel}</div>
            <div className="mt-1 text-3xl font-bold text-foreground tabular-nums">
              {formatFactNumber(REDESIGN_FACTS.chips, locale)}
            </div>
          </div>
          <div className="rounded-xl border border-border/40 bg-card p-5">
            <div className="text-xs font-medium text-muted-foreground">{t.modelsLabel}</div>
            <div className="mt-1 text-3xl font-bold text-foreground tabular-nums">
              {formatFactNumber(REDESIGN_FACTS.models, locale)}
            </div>
          </div>
          <div className="rounded-xl border border-border/40 bg-card p-5">
            <div className="text-xs font-medium text-muted-foreground">{t.weeklyLabel}</div>
            <div className="mt-1 text-3xl font-bold text-brand tabular-nums">
              {formatFactNumber(REDESIGN_FACTS.weeklyDatapoints, locale)}+
            </div>
          </div>
        </section>

        {/* 2-Column Workspace Panels: Hardware Results & Platform Suites */}
        <section className="grid gap-6 xl:grid-cols-2">
          <div className="rounded-xl border border-border/40 bg-card p-5">
            <div className="mb-4 flex items-center justify-between">
              <h2 className="text-base font-semibold text-foreground">{t.featuredHardware}</h2>
              <Link
                href={localePath('/hardware', locale)}
                className="text-xs font-semibold text-brand hover:underline"
              >
                {t.viewResults}
              </Link>
            </div>
            <div className="flex flex-col divide-y divide-border/30">
              {REDESIGN_HARDWARE_RESULTS.map((item) => (
                <IntentPrefetchLink
                  key={item.id}
                  href={localePath(item.href, locale)}
                  className="group flex items-center justify-between gap-3 py-3 first:pt-0 last:pb-0"
                >
                  <div className="flex min-w-0 items-center gap-3">
                    <span className="flex size-8 shrink-0 items-center justify-center rounded-lg border border-border/30 bg-white p-1.5">
                      <img
                        src={VENDOR_LOGO_SRC[item.vendor] ?? '/logos/nvidia-color.svg'}
                        alt=""
                        className="max-h-full w-auto"
                      />
                    </span>
                    <div className="min-w-0">
                      <div className="truncate text-sm font-semibold text-foreground group-hover:text-brand">
                        {locale === 'zh' ? item.titleZh : item.title}
                      </div>
                      <div className="truncate text-xs text-muted-foreground">
                        {locale === 'zh' ? item.subtitleZh : item.subtitle}
                      </div>
                    </div>
                  </div>
                  <ArrowRight
                    className="size-4 shrink-0 text-muted-foreground group-hover:text-brand"
                    aria-hidden
                  />
                </IntentPrefetchLink>
              ))}
            </div>
          </div>

          <div className="rounded-xl border border-border/40 bg-card p-5">
            <div className="mb-4 flex items-center justify-between">
              <h2 className="text-base font-semibold text-foreground">{t.platformSuites}</h2>
            </div>
            <div className="grid gap-3 sm:grid-cols-2">
              {PLATFORM_SUITES.map((suite) => (
                <IntentPrefetchLink
                  key={suite.id}
                  href={localePath(suite.href, locale)}
                  className="group flex flex-col justify-between gap-2 rounded-lg border border-border/35 bg-background/60 p-3.5 transition-colors hover:border-brand/60 hover:bg-accent/50"
                >
                  <div className="flex items-center justify-between">
                    <span className="text-2xs font-semibold uppercase text-brand">
                      {suite.tag[locale]}
                    </span>
                    <ArrowRight
                      className="size-3.5 text-muted-foreground group-hover:text-brand"
                      aria-hidden
                    />
                  </div>
                  <div className="text-sm font-semibold text-foreground">{suite.title[locale]}</div>
                  <p className="line-clamp-2 text-xs text-muted-foreground">
                    {suite.description[locale]}
                  </p>
                </IntentPrefetchLink>
              ))}
            </div>
          </div>
        </section>

        {/* Latest News Table */}
        <section className="overflow-hidden rounded-xl border border-border/40 bg-card">
          <div className="flex items-center justify-between border-b border-border/35 px-5 py-3.5">
            <h2 className="text-base font-semibold text-foreground">{t.latestNews}</h2>
            <Link
              href={localePath('/news', locale)}
              className="inline-flex items-center gap-1 text-xs font-semibold text-brand hover:underline"
            >
              <span>{t.allNews}</span>
              <ArrowRight className="size-3.5" aria-hidden />
            </Link>
          </div>
          <ol className="divide-y divide-border/30">
            {recentNews.map((entry) => (
              <li key={entry.id}>
                <Link
                  href={localePath(`/news/${entry.id}`, locale)}
                  className="group flex flex-col justify-between gap-1 px-5 py-3 transition-colors hover:bg-accent/40 sm:flex-row sm:items-center sm:gap-4"
                >
                  <span className="text-sm font-medium text-foreground group-hover:text-brand">
                    {entry[locale].title}
                  </span>
                  <span className="shrink-0 font-mono text-xs text-muted-foreground tabular-nums">
                    {formatBlogDate(entry.date, locale)}
                  </span>
                </Link>
              </li>
            ))}
          </ol>
        </section>

        <SupportersBar locale={locale} placement="landing_section" />
      </div>
    </main>
  );
}
