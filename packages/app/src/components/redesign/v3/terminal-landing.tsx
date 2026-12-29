import { ArrowRight, ArrowUpRight, Terminal } from 'lucide-react';
import Link from 'next/link';

import { LandingPageAnalytics } from '@/components/landing/landing-analytics';
import { IntentPrefetchLink } from '@/components/ui/intent-prefetch-link';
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

export function TerminalLanding({ locale }: { locale: Locale }) {
  const t = REDESIGN_COPY[locale];
  const recentNews = getRecentNews(7);
  const dashboardHref = localePath(
    `${getDashboardRoute('inference').path}/${DEFAULT_INFERENCE_MODEL_SLUG}`,
    locale,
  );
  const calcHref = localePath(getDashboardRoute('profit-estimator').path, locale);

  return (
    <main className="relative">
      <LandingPageAnalytics />
      <div className="container mx-auto flex flex-col gap-4 px-4 lg:px-6">
        {/* Top KPI Telemetry Strip */}
        <section aria-label="Key telemetry" className="grid grid-cols-2 gap-2.5 sm:grid-cols-4">
          <div className="rounded-md border border-border/60 bg-card px-3.5 py-2.5">
            <div className="font-mono text-2xs uppercase text-muted-foreground">{t.chipsLabel}</div>
            <div className="mt-0.5 font-mono text-2xl font-bold text-foreground tabular-nums">
              {formatFactNumber(REDESIGN_FACTS.chips, locale)}
            </div>
          </div>
          <div className="rounded-md border border-border/60 bg-card px-3.5 py-2.5">
            <div className="font-mono text-2xs uppercase text-muted-foreground">
              {t.modelsLabel}
            </div>
            <div className="mt-0.5 font-mono text-2xl font-bold text-foreground tabular-nums">
              {formatFactNumber(REDESIGN_FACTS.models, locale)}
            </div>
          </div>
          <div className="rounded-md border border-border/60 bg-card px-3.5 py-2.5">
            <div className="font-mono text-2xs uppercase text-muted-foreground">
              {t.weeklyLabel}
            </div>
            <div className="mt-0.5 font-mono text-2xl font-bold text-emerald-600 tabular-nums dark:text-emerald-400">
              {formatFactNumber(REDESIGN_FACTS.weeklyDatapoints, locale)}+
            </div>
          </div>
          <div className="flex flex-col justify-between rounded-md border border-border/60 bg-card px-3.5 py-2.5">
            <div className="font-mono text-2xs uppercase text-muted-foreground">
              {locale === 'zh' ? '数据源' : 'TELEMETRY SOURCE'}
            </div>
            <div className="mt-0.5 flex items-center gap-1.5 font-mono text-xs font-semibold text-foreground">
              <span className="inline-block size-2 rounded-full bg-emerald-500" aria-hidden />
              <span>SemiAnalysis CI/CD</span>
            </div>
          </div>
        </section>

        {/* Main Cockpit Grid */}
        <div className="grid gap-4 lg:grid-cols-12">
          {/* Left Primary Telemetry Pane */}
          <div className="flex flex-col gap-4 lg:col-span-8">
            <section
              data-testid="v3-hero"
              className="relative isolate overflow-hidden rounded-md border border-border/60 bg-[#0a0d11] text-white"
            >
              <img
                src="/brand/social/inference.jpg"
                alt=""
                width={1200}
                height={630}
                className="absolute inset-0 -z-10 h-full w-full object-cover object-right opacity-50 sm:opacity-85"
              />
              <div className="flex flex-col gap-4 bg-gradient-to-r from-[#0a0d11] via-[#0a0d11]/92 to-[#0a0d11]/30 p-5 sm:p-6">
                <div className="flex items-center gap-2 font-mono text-2xs tracking-wider uppercase text-emerald-400">
                  <Terminal className="size-3.5" aria-hidden />
                  <span>{t.statusTag}</span>
                </div>
                <h1 className="max-w-xl text-2xl leading-tight font-bold tracking-tight text-white sm:text-3xl">
                  {t.headline}
                </h1>
                <p className="max-w-xl text-sm leading-6 text-white/75">{t.subhead}</p>
                <div className="flex flex-wrap items-center gap-2 pt-1">
                  <IntentPrefetchLink
                    href={dashboardHref}
                    className="inline-flex h-9 items-center gap-1.5 rounded bg-emerald-400 px-3.5 font-mono text-xs font-bold text-slate-950 transition-colors hover:bg-emerald-300"
                  >
                    <span>{t.openDashboard}</span>
                    <ArrowRight className="size-3.5" aria-hidden />
                  </IntentPrefetchLink>
                  <IntentPrefetchLink
                    href={calcHref}
                    className="inline-flex h-9 items-center gap-1.5 rounded border border-white/25 bg-white/5 px-3.5 font-mono text-xs font-semibold text-white transition-colors hover:bg-white/15"
                  >
                    <span>{t.revenueCalculator}</span>
                  </IntentPrefetchLink>
                  <a
                    href={REPO_URL}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="inline-flex h-9 items-center gap-1 rounded border border-white/15 px-3 font-mono text-xs text-white/80 hover:border-white/40 hover:text-white"
                  >
                    <span>{t.githubRepo}</span>
                    <ArrowUpRight className="size-3.5" aria-hidden />
                  </a>
                </div>
              </div>
            </section>

            {/* Dense Accelerator Matrix Ledger */}
            <section className="overflow-hidden rounded-md border border-border/60 bg-card">
              <div className="flex items-center justify-between border-b border-border/50 bg-muted/20 px-4 py-2.5">
                <h2 className="font-mono text-xs font-bold tracking-wider uppercase text-foreground">
                  {t.featuredHardware}
                </h2>
                <Link
                  href={localePath('/hardware', locale)}
                  className="font-mono text-2xs font-semibold text-brand hover:underline"
                >
                  {t.viewResults} &rarr;
                </Link>
              </div>
              <div className="divide-y divide-border/40">
                {REDESIGN_HARDWARE_RESULTS.map((item, idx) => (
                  <IntentPrefetchLink
                    key={item.id}
                    href={localePath(item.href, locale)}
                    className="group grid grid-cols-[1.75rem_minmax(0,1fr)_auto] items-center gap-3 px-4 py-2.5 transition-colors hover:bg-accent/70 sm:grid-cols-[1.75rem_12.5rem_minmax(0,1fr)_auto]"
                  >
                    <span className="font-mono text-2xs text-muted-foreground tabular-nums">
                      0{idx + 1}
                    </span>
                    <span className="flex min-w-0 items-center gap-2">
                      <span className="flex size-5 shrink-0 items-center justify-center rounded bg-white p-0.5">
                        <img
                          src={VENDOR_LOGO_SRC[item.vendor] ?? '/logos/nvidia-color.svg'}
                          alt=""
                          className="max-h-full w-auto"
                        />
                      </span>
                      <span className="truncate text-sm font-semibold text-foreground group-hover:text-brand">
                        {locale === 'zh' ? item.titleZh : item.title}
                      </span>
                    </span>
                    <span className="hidden truncate font-mono text-xs text-muted-foreground sm:block">
                      {locale === 'zh' ? item.subtitleZh : item.subtitle}
                    </span>
                    <span className="flex items-center gap-2">
                      {'isNew' in item && item.isNew && (
                        <span className="rounded bg-emerald-500/15 px-1.5 py-0.5 font-mono text-3xs font-bold uppercase text-emerald-600 dark:text-emerald-400">
                          {t.newBadge}
                        </span>
                      )}
                      <ArrowRight
                        className="size-3.5 text-muted-foreground group-hover:text-brand"
                        aria-hidden
                      />
                    </span>
                  </IntentPrefetchLink>
                ))}
              </div>
            </section>

            {/* Suite Launcher Grid */}
            <section className="grid gap-2.5 sm:grid-cols-2 md:grid-cols-3">
              {PLATFORM_SUITES.map((suite, idx) => (
                <IntentPrefetchLink
                  key={suite.id}
                  href={localePath(suite.href, locale)}
                  className="group flex flex-col justify-between gap-2 rounded-md border border-border/60 bg-card p-3.5 transition-colors hover:border-emerald-500/60"
                >
                  <div className="flex items-center justify-between font-mono text-2xs text-muted-foreground">
                    <span>MOD-0{idx + 1}</span>
                    <span className="text-emerald-600 dark:text-emerald-400">
                      {suite.tag[locale]}
                    </span>
                  </div>
                  <div className="flex items-center justify-between gap-2">
                    <h3 className="text-sm font-semibold text-foreground group-hover:text-brand">
                      {suite.title[locale]}
                    </h3>
                    <ArrowRight
                      className="size-3.5 shrink-0 text-muted-foreground group-hover:text-brand"
                      aria-hidden
                    />
                  </div>
                  <p className="line-clamp-2 text-xs leading-5 text-muted-foreground">
                    {suite.description[locale]}
                  </p>
                </IntentPrefetchLink>
              ))}
            </section>
          </div>

          {/* Right Telemetry Rail */}
          <aside className="flex flex-col gap-4 lg:col-span-4">
            <section className="overflow-hidden rounded-md border border-border/60 bg-card">
              <div className="flex items-center justify-between border-b border-border/50 bg-muted/20 px-4 py-2.5">
                <h2 className="font-mono text-xs font-bold tracking-wider uppercase text-foreground">
                  {t.latestNews}
                </h2>
                <Link
                  href={localePath('/news', locale)}
                  className="font-mono text-2xs font-semibold text-brand hover:underline"
                >
                  {t.allNews}
                </Link>
              </div>
              <ol className="divide-y divide-border/40">
                {recentNews.map((entry) => (
                  <li key={entry.id}>
                    <Link
                      href={localePath(`/news/${entry.id}`, locale)}
                      className="group flex flex-col gap-1 px-4 py-2.5 transition-colors hover:bg-accent/60"
                    >
                      <span className="font-mono text-2xs text-emerald-600 tabular-nums dark:text-emerald-400">
                        {entry.date}
                      </span>
                      <span className="text-xs leading-5 font-medium text-foreground group-hover:text-brand">
                        {entry[locale].title}
                      </span>
                    </Link>
                  </li>
                ))}
              </ol>
            </section>

            <section className="flex flex-col gap-3 rounded-md border border-border/60 bg-card p-4">
              <div className="font-mono text-2xs font-bold tracking-wider uppercase text-muted-foreground">
                {t.endorsementsHeading}
              </div>
              <EndorserAvatarCluster ringClass="ring-card" />
              <p className="text-xs leading-5 text-muted-foreground">{t.endorsedLine}</p>
              <Link
                href={localePath('/quotes', locale)}
                className="inline-flex w-fit items-center gap-1 font-mono text-xs font-semibold text-brand hover:underline"
              >
                <span>{t.allQuotes}</span>
                <ArrowRight className="size-3" aria-hidden />
              </Link>
            </section>
          </aside>
        </div>
      </div>
    </main>
  );
}
