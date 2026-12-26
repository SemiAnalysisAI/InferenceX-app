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
} from '../shared/redesign-data';

export function EditorialLanding({ locale }: { locale: Locale }) {
  const t = REDESIGN_COPY[locale];
  const recentNews = getRecentNews(6);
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
        {/* Front-Page Monograph Split */}
        <section
          data-testid="v2-hero"
          className="grid gap-8 border-b border-border/50 pb-10 lg:grid-cols-12 lg:gap-10"
        >
          <div className="flex flex-col justify-between gap-6 lg:col-span-7 lg:border-r lg:border-border/40 lg:pr-10">
            <div className="flex flex-col gap-4">
              <p className="font-mono text-xs font-medium tracking-widest uppercase text-brand">
                {t.eyebrow}
              </p>
              <h1 className="uiv-serif-display text-4xl leading-none font-normal tracking-tight text-foreground sm:text-5xl lg:text-6xl">
                {t.headline}
              </h1>
              <p className="max-w-2xl text-base leading-8 text-muted-foreground sm:text-lg">
                {t.subhead}
              </p>
            </div>

            <div className="flex flex-col gap-6">
              <dl className="grid grid-cols-3 divide-x divide-border/45 border-y border-border/45 py-4">
                <div className="pr-4">
                  <dt className="uiv-serif-display text-3xl text-foreground tabular-nums sm:text-4xl">
                    {formatFactNumber(REDESIGN_FACTS.chips, locale)}
                  </dt>
                  <dd className="mt-1 text-xs text-muted-foreground">{t.chipsLabel}</dd>
                </div>
                <div className="px-4">
                  <dt className="uiv-serif-display text-3xl text-foreground tabular-nums sm:text-4xl">
                    {formatFactNumber(REDESIGN_FACTS.models, locale)}
                  </dt>
                  <dd className="mt-1 text-xs text-muted-foreground">{t.modelsLabel}</dd>
                </div>
                <div className="pl-4">
                  <dt className="uiv-serif-display text-3xl text-foreground tabular-nums sm:text-4xl">
                    {formatFactNumber(REDESIGN_FACTS.weeklyDatapoints, locale)}+
                  </dt>
                  <dd className="mt-1 text-xs text-muted-foreground">{t.weeklyLabel}</dd>
                </div>
              </dl>

              <div className="flex flex-wrap items-center gap-3">
                <IntentPrefetchLink
                  href={dashboardHref}
                  className="inline-flex h-11 items-center gap-2 bg-foreground px-6 text-sm font-medium text-background transition-opacity hover:opacity-90"
                >
                  <span>{t.openDashboard}</span>
                  <ArrowRight className="size-4" aria-hidden />
                </IntentPrefetchLink>
                <IntentPrefetchLink
                  href={calcHref}
                  className="inline-flex h-11 items-center gap-2 border border-foreground/60 px-5 text-sm font-medium text-foreground transition-colors hover:bg-foreground/5"
                >
                  <span>{t.revenueCalculator}</span>
                </IntentPrefetchLink>
                <a
                  href={REPO_URL}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex h-11 items-center gap-1 px-2 text-sm font-medium text-muted-foreground underline underline-offset-4 hover:text-foreground"
                >
                  <span>{t.githubRepo}</span>
                  <ArrowUpRight className="size-3.5" aria-hidden />
                </a>
              </div>

              <div className="flex items-center gap-3 pt-1">
                <EndorserAvatarCluster ringClass="ring-background" />
                <p className="text-xs leading-5 text-muted-foreground">{t.endorsedLine}</p>
              </div>
            </div>
          </div>

          {/* Right Editorial Plate + Hardware Index */}
          <div className="flex flex-col gap-6 lg:col-span-5">
            <figure className="overflow-hidden border border-border/50 bg-[#0b1014]">
              <img
                src="/brand/social/home.jpg"
                alt=""
                width={1200}
                height={630}
                className="aspect-video w-full object-cover object-right"
              />
              <figcaption className="flex items-center justify-between border-t border-white/10 px-4 py-2 font-mono text-2xs text-white/70">
                <span>
                  {locale === 'zh'
                    ? '图 01 · 加速器集群实测'
                    : 'FIG. 01 — ACCELERATOR SYSTEM TELEMETRY'}
                </span>
                <span>SemiAnalysis</span>
              </figcaption>
            </figure>

            <div className="flex flex-col">
              <div className="flex items-baseline justify-between border-b border-foreground/70 pb-2">
                <h2 className="font-mono text-xs font-semibold tracking-widest uppercase text-foreground">
                  {t.featuredHardware}
                </h2>
                <Link
                  href={localePath('/hardware', locale)}
                  className="text-xs text-brand hover:underline"
                >
                  {t.viewResults}
                </Link>
              </div>
              <ol className="divide-y divide-border/40">
                {REDESIGN_HARDWARE_RESULTS.map((item, idx) => (
                  <li key={item.id}>
                    <IntentPrefetchLink
                      href={localePath(item.href, locale)}
                      className="group flex items-baseline justify-between gap-3 py-2.5 transition-colors hover:bg-card/70"
                    >
                      <span className="flex min-w-0 items-baseline gap-3">
                        <span className="font-mono text-xs text-muted-foreground tabular-nums">
                          0{idx + 1}
                        </span>
                        <span className="min-w-0">
                          <span className="block truncate text-sm font-semibold text-foreground group-hover:text-brand">
                            {locale === 'zh' ? item.titleZh : item.title}
                          </span>
                          <span className="block truncate text-xs text-muted-foreground">
                            {locale === 'zh' ? item.subtitleZh : item.subtitle}
                          </span>
                        </span>
                      </span>
                      <ArrowRight
                        className="size-3.5 shrink-0 text-muted-foreground group-hover:text-brand"
                        aria-hidden
                      />
                    </IntentPrefetchLink>
                  </li>
                ))}
              </ol>
            </div>
          </div>
        </section>

        {/* Newspaper 3-Column Latest News */}
        <section className="flex flex-col gap-5">
          <div className="flex items-baseline justify-between border-b border-foreground/70 pb-2">
            <h2 className="uiv-serif-display text-2xl font-normal text-foreground sm:text-3xl">
              {t.latestNews}
            </h2>
            <Link
              href={localePath('/news', locale)}
              className="inline-flex items-center gap-1 font-mono text-xs font-medium tracking-wider uppercase text-brand hover:underline"
            >
              <span>{t.allNews}</span>
              <ArrowRight className="size-3.5" aria-hidden />
            </Link>
          </div>

          <div className="grid gap-6 md:grid-cols-2 lg:grid-cols-3">
            {recentNews.map((entry) => (
              <article
                key={entry.id}
                className="flex flex-col justify-between gap-3 border-b border-border/40 pb-5"
              >
                <div className="flex flex-col gap-2">
                  <time className="font-mono text-2xs tracking-wider uppercase text-muted-foreground">
                    {formatBlogDate(entry.date, locale)}
                  </time>
                  <h3 className="uiv-serif-display text-xl leading-snug text-foreground">
                    <Link
                      href={localePath(`/news/${entry.id}`, locale)}
                      className="transition-colors hover:text-brand"
                    >
                      {entry[locale].title}
                    </Link>
                  </h3>
                  <p className="line-clamp-3 text-sm leading-6 text-muted-foreground">
                    {entry[locale].summary}
                  </p>
                </div>
                <Link
                  href={localePath(`/news/${entry.id}`, locale)}
                  className="inline-flex w-fit items-center gap-1 text-xs font-semibold text-foreground underline underline-offset-4 hover:text-brand"
                >
                  <span>{t.readMore}</span>
                  <ArrowRight className="size-3" aria-hidden />
                </Link>
              </article>
            ))}
          </div>
        </section>

        {/* Editorial Pull Quotes */}
        <section className="grid gap-8 border-y border-foreground/70 py-8 md:grid-cols-2 md:divide-x md:divide-border/45">
          {quotes.map((quote) => (
            <blockquote
              key={quote.name}
              className="flex flex-col justify-between gap-4 md:px-6 first:md:pl-0"
            >
              <p className="uiv-serif-display text-xl leading-relaxed text-foreground sm:text-2xl">
                &ldquo;{locale === 'zh' && quote.textZh ? quote.textZh : quote.text}&rdquo;
              </p>
              <footer className="flex items-center gap-3">
                {quote.logo && (
                  <span className="flex size-8 shrink-0 items-center justify-center rounded-full border border-border/40 bg-white p-1.5">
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

        {/* Ruled Platform Suites Directory */}
        <section className="flex flex-col gap-4">
          <h2 className="font-mono text-xs font-semibold tracking-widest uppercase text-muted-foreground">
            {t.platformSuites}
          </h2>
          <div className="grid border-t border-l border-border/45 sm:grid-cols-2 lg:grid-cols-3">
            {PLATFORM_SUITES.map((suite, idx) => (
              <IntentPrefetchLink
                key={suite.id}
                href={localePath(suite.href, locale)}
                className="group flex flex-col gap-2 border-r border-b border-border/45 bg-card/50 p-5 transition-colors hover:bg-card"
              >
                <span className="font-mono text-2xs text-muted-foreground">
                  0{idx + 1} / {suite.tag[locale]}
                </span>
                <h3 className="uiv-serif-display text-2xl text-foreground group-hover:text-brand">
                  {suite.title[locale]}
                </h3>
                <p className="text-sm leading-6 text-muted-foreground">
                  {suite.description[locale]}
                </p>
              </IntentPrefetchLink>
            ))}
          </div>
        </section>
      </div>
    </main>
  );
}
