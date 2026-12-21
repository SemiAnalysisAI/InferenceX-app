import { ArrowRight, ArrowUpRight } from 'lucide-react';
import Link from 'next/link';

import { LandingPageAnalytics } from '@/components/landing/landing-analytics';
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

export function EmeraldLanding({ locale }: { locale: Locale }) {
  const t = REDESIGN_COPY[locale];
  const recentNews = getRecentNews(5);
  const quotes = getFeaturedQuotes(2);
  const dashboardHref = localePath(
    `${getDashboardRoute('inference').path}/${DEFAULT_INFERENCE_MODEL_SLUG}`,
    locale,
  );
  const calcHref = localePath(getDashboardRoute('profit-estimator').path, locale);

  return (
    <main className="relative">
      <LandingPageAnalytics />
      <div className="container mx-auto flex flex-col gap-12 px-4 lg:px-8">
        {/* Serene Institutional Deep-Pine Centered Hero */}
        <section
          data-testid="v7-hero"
          className="relative isolate overflow-hidden rounded-3xl border border-teal-900/40 bg-[#0b211c] text-white shadow-xl"
        >
          <img
            src="/brand/social/home.jpg"
            alt=""
            width={1200}
            height={630}
            className="absolute inset-0 -z-10 h-full w-full object-cover object-center opacity-30 mix-blend-luminosity"
          />
          <div className="absolute inset-0 -z-10 bg-gradient-to-b from-[#0b211c]/80 via-[#0d2822]/90 to-[#081713]" />

          <div className="mx-auto flex max-w-4xl flex-col items-center gap-6 px-6 py-10 text-center sm:px-10 sm:py-14">
            <span className="rounded-full border border-teal-300/25 bg-teal-400/10 px-4 py-1 text-xs font-medium tracking-wider uppercase text-teal-200">
              {t.eyebrow}
            </span>

            <h1 className="uiv-serif-display text-4xl leading-tight font-normal tracking-tight text-balance text-white sm:text-5xl lg:text-6xl">
              {t.headline}
            </h1>

            <p className="max-w-2xl text-base leading-8 text-teal-50/80 sm:text-lg">{t.subhead}</p>

            <div className="flex flex-wrap items-center justify-center gap-3 pt-1">
              <IntentPrefetchLink
                href={dashboardHref}
                className="inline-flex h-11 items-center gap-2 rounded-full bg-amber-400 px-6 text-sm font-semibold text-slate-950 transition-colors hover:bg-amber-300"
              >
                <span>{t.openDashboard}</span>
                <ArrowRight className="size-4" aria-hidden />
              </IntentPrefetchLink>
              <IntentPrefetchLink
                href={calcHref}
                className="inline-flex h-11 items-center gap-2 rounded-full border border-teal-200/30 bg-white/5 px-6 text-sm font-medium text-white backdrop-blur-sm transition-colors hover:bg-white/15"
              >
                <span>{t.revenueCalculator}</span>
              </IntentPrefetchLink>
              <a
                href={REPO_URL}
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex h-11 items-center gap-1 rounded-full px-3 text-sm text-teal-200 hover:text-white"
              >
                <span>{t.githubRepo}</span>
                <ArrowUpRight className="size-4" aria-hidden />
              </a>
            </div>

            <div className="flex flex-col items-center gap-3 rounded-2xl border border-white/10 bg-white/5 px-5 py-3 sm:flex-row">
              <EndorserAvatarCluster ringClass="ring-[#0b211c]" />
              <p className="text-xs leading-5 text-teal-100/85 sm:text-left">{t.endorsedLine}</p>
            </div>
          </div>

          <dl className="grid grid-cols-3 divide-x divide-white/10 border-t border-white/10 bg-black/20">
            <div className="flex flex-col items-center px-4 py-5 text-center">
              <dt className="uiv-serif-display text-3xl text-white tabular-nums sm:text-4xl">
                {formatFactNumber(REDESIGN_FACTS.chips, locale)}
              </dt>
              <dd className="mt-1 text-xs text-teal-200/80">{t.chipsLabel}</dd>
            </div>
            <div className="flex flex-col items-center px-4 py-5 text-center">
              <dt className="uiv-serif-display text-3xl text-white tabular-nums sm:text-4xl">
                {formatFactNumber(REDESIGN_FACTS.models, locale)}
              </dt>
              <dd className="mt-1 text-xs text-teal-200/80">{t.modelsLabel}</dd>
            </div>
            <div className="flex flex-col items-center px-4 py-5 text-center">
              <dt className="uiv-serif-display text-3xl text-amber-300 tabular-nums sm:text-4xl">
                {formatFactNumber(REDESIGN_FACTS.weeklyDatapoints, locale)}+
              </dt>
              <dd className="mt-1 text-xs text-teal-200/80">{t.weeklyLabel}</dd>
            </div>
          </dl>
        </section>

        {/* Airy Hardware Spotlight Grid */}
        <section className="flex flex-col gap-5">
          <div className="flex flex-col justify-between gap-2 sm:flex-row sm:items-end">
            <div>
              <h2 className="uiv-serif-display text-3xl font-normal text-foreground">
                {t.featuredHardware}
              </h2>
              <p className="mt-1 text-sm text-muted-foreground">{t.featuredHardwareDesc}</p>
            </div>
            <Link
              href={localePath('/hardware', locale)}
              className="inline-flex items-center gap-1 text-sm font-medium text-teal-700 hover:underline dark:text-teal-400"
            >
              <span>{t.viewResults}</span>
              <ArrowRight className="size-4" aria-hidden />
            </Link>
          </div>

          <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
            {REDESIGN_HARDWARE_RESULTS.map((item) => (
              <IntentPrefetchLink
                key={item.id}
                href={localePath(item.href, locale)}
                className="group flex flex-col justify-between gap-4 rounded-2xl border border-border/35 bg-card p-5 transition-all hover:border-teal-600/50 hover:shadow-sm"
              >
                <div className="flex items-start justify-between gap-3">
                  <span className="flex size-10 items-center justify-center rounded-xl border border-border/30 bg-white p-2">
                    <img
                      src={VENDOR_LOGO_SRC[item.vendor] ?? '/logos/nvidia-color.svg'}
                      alt=""
                      className="max-h-full w-auto"
                    />
                  </span>
                  {'isNew' in item && item.isNew && (
                    <span className="rounded-full bg-teal-500/15 px-2.5 py-0.5 text-2xs font-semibold text-teal-700 dark:text-teal-300">
                      {t.newBadge}
                    </span>
                  )}
                </div>
                <div>
                  <h3 className="text-base font-semibold text-foreground group-hover:text-teal-700 dark:group-hover:text-teal-300">
                    {locale === 'zh' ? item.titleZh : item.title}
                  </h3>
                  <p className="mt-1 text-xs leading-5 text-muted-foreground">
                    {locale === 'zh' ? item.subtitleZh : item.subtitle}
                  </p>
                </div>
              </IntentPrefetchLink>
            ))}
          </div>
        </section>

        {/* Institutional Voices */}
        <section className="grid gap-5 md:grid-cols-2">
          {quotes.map((quote) => (
            <blockquote
              key={quote.name}
              className="flex flex-col justify-between gap-5 rounded-2xl border border-border/35 bg-card p-7"
            >
              <p className="uiv-serif-display text-xl leading-relaxed text-foreground">
                &ldquo;{locale === 'zh' && quote.textZh ? quote.textZh : quote.text}&rdquo;
              </p>
              <footer className="flex items-center gap-3 border-t border-border/25 pt-4">
                {quote.logo && (
                  <span className="flex size-9 shrink-0 items-center justify-center rounded-full border border-border/30 bg-white p-1.5">
                    <img src={`/logos/${quote.logo}`} alt="" className="max-h-full w-auto" />
                  </span>
                )}
                <div className="text-xs">
                  <div className="font-semibold text-foreground">{quote.name}</div>
                  <div className="text-muted-foreground">
                    {locale === 'zh' && quote.titleZh ? quote.titleZh : quote.title || quote.org}
                  </div>
                </div>
              </footer>
            </blockquote>
          ))}
        </section>

        {/* News + Research Suites Split */}
        <section className="grid gap-8 lg:grid-cols-12">
          <div className="flex flex-col gap-4 lg:col-span-7">
            <div className="flex items-baseline justify-between border-b border-border/40 pb-3">
              <h2 className="uiv-serif-display text-2xl text-foreground">{t.latestNews}</h2>
              <Link
                href={localePath('/news', locale)}
                className="inline-flex items-center gap-1 text-xs font-semibold text-teal-700 hover:underline dark:text-teal-400"
              >
                <span>{t.allNews}</span>
                <ArrowRight className="size-3.5" aria-hidden />
              </Link>
            </div>
            <ol className="flex flex-col divide-y divide-border/30">
              {recentNews.map((entry) => (
                <li key={entry.id} className="py-4 first:pt-1">
                  <Link
                    href={localePath(`/news/${entry.id}`, locale)}
                    className="group flex flex-col gap-1.5"
                  >
                    <time className="text-xs font-medium text-teal-700 tabular-nums dark:text-teal-400">
                      {formatBlogDate(entry.date, locale)}
                    </time>
                    <h3 className="text-base font-semibold text-foreground transition-colors group-hover:text-teal-700 dark:group-hover:text-teal-300">
                      {entry[locale].title}
                    </h3>
                    <p className="line-clamp-2 text-sm leading-6 text-muted-foreground">
                      {entry[locale].summary}
                    </p>
                  </Link>
                </li>
              ))}
            </ol>
          </div>

          <div className="flex flex-col gap-4 lg:col-span-5">
            <div className="border-b border-border/40 pb-3">
              <h2 className="uiv-serif-display text-2xl text-foreground">{t.platformSuites}</h2>
            </div>
            <div className="flex flex-col gap-3">
              {PLATFORM_SUITES.slice(0, 4).map((suite) => (
                <IntentPrefetchLink
                  key={suite.id}
                  href={localePath(suite.href, locale)}
                  className="group flex items-center gap-4 rounded-2xl border border-border/35 bg-card p-3.5 transition-colors hover:border-teal-600/50"
                >
                  <img
                    src={suite.image}
                    alt=""
                    className="size-16 shrink-0 rounded-xl object-cover object-right"
                  />
                  <div className="min-w-0 flex-1">
                    <div className="text-2xs font-semibold uppercase text-teal-700 dark:text-teal-400">
                      {suite.tag[locale]}
                    </div>
                    <div className="truncate text-sm font-semibold text-foreground group-hover:text-teal-700 dark:group-hover:text-teal-300">
                      {suite.title[locale]}
                    </div>
                    <p className="mt-0.5 line-clamp-1 text-xs text-muted-foreground">
                      {suite.description[locale]}
                    </p>
                  </div>
                  <ArrowRight
                    className="size-4 shrink-0 text-muted-foreground group-hover:text-teal-600"
                    aria-hidden
                  />
                </IntentPrefetchLink>
              ))}
            </div>
          </div>
        </section>
      </div>
    </main>
  );
}
