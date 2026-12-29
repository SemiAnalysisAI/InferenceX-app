import { ArrowRight, ArrowUpRight, Sparkles } from 'lucide-react';
import Link from 'next/link';

import { LandingPageAnalytics } from '@/components/landing/landing-analytics';
import { SupportersBar } from '@/components/quotes/supporters-bar';
import { IntentPrefetchLink } from '@/components/ui/intent-prefetch-link';
import { localePath, type Locale } from '@/lib/i18n/i18n';
import { formatBlogDate } from '@/lib/blog/blog';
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

export function ObsidianLanding({ locale }: { locale: Locale }) {
  const t = REDESIGN_COPY[locale];
  const recentNews = getRecentNews(5);
  const dashboardHref = localePath(
    `${getDashboardRoute('inference').path}/${DEFAULT_INFERENCE_MODEL_SLUG}`,
    locale,
  );
  const calcHref = localePath(getDashboardRoute('profit-estimator').path, locale);

  const stats = [
    { value: formatFactNumber(REDESIGN_FACTS.chips, locale), label: t.chipsLabel },
    { value: formatFactNumber(REDESIGN_FACTS.models, locale), label: t.modelsLabel },
    {
      value: `${formatFactNumber(REDESIGN_FACTS.weeklyDatapoints, locale)}+`,
      label: t.weeklyLabel,
    },
  ];

  return (
    <main className="relative">
      <LandingPageAnalytics />
      <div className="container mx-auto flex flex-col gap-10 px-4 lg:px-8">
        {/* Cinematic Hardware Banner Hero */}
        <section
          data-testid="v1-hero"
          className="relative isolate overflow-hidden rounded-2xl border border-white/10 bg-[#0b1014] text-white shadow-2xl"
        >
          <img
            src="/brand/social/home.jpg"
            alt=""
            width={1200}
            height={630}
            className="absolute inset-0 -z-10 h-full w-full object-cover object-right opacity-55 md:opacity-95"
          />
          <div className="bg-gradient-to-r from-[#0b1014] via-[#0b1014]/92 to-[#0b1014]/25 px-6 py-8 sm:px-10 sm:py-12 lg:px-12 lg:py-14">
            <div className="flex max-w-2xl flex-col gap-6">
              <div className="inline-flex w-fit items-center gap-2 rounded-full border border-sky-400/30 bg-sky-500/10 px-3 py-1 text-xs font-medium text-sky-300">
                <Sparkles className="size-3.5" aria-hidden />
                <span>{t.eyebrow}</span>
              </div>

              <h1 className="text-3xl leading-tight font-semibold tracking-tight text-balance text-white sm:text-4xl lg:text-5xl">
                {t.headline}
              </h1>

              <p className="text-base leading-7 text-white/80 sm:text-lg">{t.subhead}</p>

              <dl className="grid grid-cols-3 gap-4 border-y border-white/15 py-4 sm:max-w-xl">
                {stats.map((stat) => (
                  <div key={stat.label} className="flex flex-col gap-0.5">
                    <dt className="text-2xl font-semibold text-white tabular-nums sm:text-3xl">
                      {stat.value}
                    </dt>
                    <dd className="text-xs text-white/70">{stat.label}</dd>
                  </div>
                ))}
              </dl>

              <div className="flex flex-col gap-3 sm:flex-row sm:items-center">
                <EndorserAvatarCluster ringClass="ring-[#0b1014]" />
                <p className="text-sm leading-6 text-white/80">{t.endorsedLine}</p>
              </div>

              <div className="flex flex-wrap items-center gap-3 pt-1">
                <IntentPrefetchLink
                  href={dashboardHref}
                  className="inline-flex h-11 items-center gap-2 rounded-lg bg-sky-400 px-5 text-sm font-semibold text-slate-950 transition-colors hover:bg-sky-300"
                >
                  <span>{t.openDashboard}</span>
                  <ArrowRight className="size-4" aria-hidden />
                </IntentPrefetchLink>
                <IntentPrefetchLink
                  href={calcHref}
                  className="inline-flex h-11 items-center gap-2 rounded-lg border border-white/25 bg-white/5 px-5 text-sm font-semibold text-white backdrop-blur-sm transition-colors hover:bg-white/15"
                >
                  <span>{t.revenueCalculator}</span>
                </IntentPrefetchLink>
                <a
                  href={REPO_URL}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex h-11 items-center gap-1.5 rounded-lg px-3 text-sm font-medium text-white/80 transition-colors hover:text-white"
                >
                  <span>{t.githubRepo}</span>
                  <ArrowUpRight className="size-4" aria-hidden />
                </a>
              </div>
            </div>
          </div>
        </section>

        {/* Visual Benchmark Suites Gallery */}
        <section className="flex flex-col gap-4">
          <div className="flex flex-col justify-between gap-2 sm:flex-row sm:items-end">
            <div>
              <h2 className="text-xl font-semibold tracking-tight text-foreground sm:text-2xl">
                {t.platformSuites}
              </h2>
              <p className="mt-1 text-sm text-muted-foreground">{t.platformSuitesDesc}</p>
            </div>
          </div>

          <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
            {PLATFORM_SUITES.map((suite) => (
              <IntentPrefetchLink
                key={suite.id}
                href={localePath(suite.href, locale)}
                className="group relative flex min-h-48 flex-col justify-end overflow-hidden rounded-xl border border-border/40 bg-[#0b1014] p-5 text-white transition-transform duration-200 hover:-translate-y-0.5 hover:border-sky-400/50"
              >
                <img
                  src={suite.image}
                  alt=""
                  className="absolute inset-0 h-full w-full object-cover object-right opacity-65 transition-transform duration-300 group-hover:scale-105"
                />
                <div className="absolute inset-0 bg-gradient-to-t from-[#0b1014] via-[#0b1014]/80 to-[#0b1014]/20" />
                <div className="relative z-10 flex flex-col gap-1.5">
                  <span className="w-fit rounded bg-sky-400/20 px-2 py-0.5 text-2xs font-semibold tracking-wider uppercase text-sky-300">
                    {suite.tag[locale]}
                  </span>
                  <h3 className="flex items-center justify-between text-lg font-semibold text-white">
                    <span>{suite.title[locale]}</span>
                    <ArrowRight
                      className="size-4 shrink-0 text-white/60 transition-transform group-hover:translate-x-1 group-hover:text-sky-300"
                      aria-hidden
                    />
                  </h3>
                  <p className="text-xs leading-5 text-white/75">{suite.description[locale]}</p>
                </div>
              </IntentPrefetchLink>
            ))}
          </div>
        </section>

        {/* Split Hardware Results + Latest News */}
        <section className="grid gap-6 lg:grid-cols-[minmax(0,1.25fr)_minmax(0,0.85fr)]">
          <div className="flex flex-col gap-4 rounded-2xl border border-border/40 bg-card p-6">
            <div>
              <h2 className="text-lg font-semibold text-foreground">{t.featuredHardware}</h2>
              <p className="mt-1 text-sm text-muted-foreground">{t.featuredHardwareDesc}</p>
            </div>
            <div className="grid gap-2.5 sm:grid-cols-2">
              {REDESIGN_HARDWARE_RESULTS.map((item) => (
                <IntentPrefetchLink
                  key={item.id}
                  href={localePath(item.href, locale)}
                  className="group flex items-start gap-3 rounded-xl border border-border/35 bg-background/60 p-3.5 transition-colors hover:border-brand/60 hover:bg-accent/60"
                >
                  <span className="mt-0.5 flex size-9 shrink-0 items-center justify-center rounded-lg bg-white p-1.5 shadow-xs">
                    <img
                      src={VENDOR_LOGO_SRC[item.vendor] ?? '/logos/nvidia-color.svg'}
                      alt=""
                      className="max-h-full w-auto"
                    />
                  </span>
                  <span className="min-w-0 flex-1">
                    <span className="flex items-center gap-2">
                      <span className="truncate text-sm font-semibold text-foreground group-hover:text-brand">
                        {locale === 'zh' ? item.titleZh : item.title}
                      </span>
                      {'isNew' in item && item.isNew && (
                        <span className="rounded bg-amber-500/20 px-1.5 py-0.5 text-3xs font-semibold text-amber-600 dark:text-amber-300">
                          {t.newBadge}
                        </span>
                      )}
                    </span>
                    <span className="mt-0.5 block text-xs text-muted-foreground">
                      {locale === 'zh' ? item.subtitleZh : item.subtitle}
                    </span>
                  </span>
                </IntentPrefetchLink>
              ))}
            </div>
          </div>

          <div className="flex flex-col gap-4 rounded-2xl border border-border/40 bg-card p-6">
            <div className="flex items-center justify-between gap-2">
              <h2 className="text-lg font-semibold text-foreground">{t.latestNews}</h2>
              <Link
                href={localePath('/news', locale)}
                className="inline-flex items-center gap-1 text-xs font-semibold text-brand hover:underline"
              >
                <span>{t.allNews}</span>
                <ArrowRight className="size-3.5" aria-hidden />
              </Link>
            </div>
            <ol className="flex flex-col divide-y divide-border/25">
              {recentNews.map((entry) => (
                <li key={entry.id} className="py-3 first:pt-0 last:pb-0">
                  <Link
                    href={localePath(`/news/${entry.id}`, locale)}
                    className="group flex flex-col gap-1"
                  >
                    <span className="text-2xs font-medium text-muted-foreground tabular-nums">
                      {formatBlogDate(entry.date, locale)}
                    </span>
                    <span className="text-sm font-medium text-foreground transition-colors group-hover:text-brand">
                      {entry[locale].title}
                    </span>
                  </Link>
                </li>
              ))}
            </ol>
          </div>
        </section>

        <SupportersBar locale={locale} placement="landing_section" />
      </div>
    </main>
  );
}
