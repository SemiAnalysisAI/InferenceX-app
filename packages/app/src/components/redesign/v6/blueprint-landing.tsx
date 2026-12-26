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

export function BlueprintLanding({ locale }: { locale: Locale }) {
  const t = REDESIGN_COPY[locale];
  const recentNews = getRecentNews(5);
  const quote = getFeaturedQuotes(1)[0];
  const dashboardHref = localePath(
    `${getDashboardRoute('inference').path}/${DEFAULT_INFERENCE_MODEL_SLUG}`,
    locale,
  );
  const calcHref = localePath(getDashboardRoute('profit-estimator').path, locale);

  return (
    <main className="relative">
      <LandingPageAnalytics />
      <div className="container mx-auto flex flex-col gap-8 px-4 lg:px-8">
        {/* Hairline Architectural Datasheet Hero */}
        <section
          data-testid="v6-hero"
          className="grid border border-foreground/75 bg-card lg:grid-cols-12"
        >
          <div className="flex flex-col justify-between gap-6 p-6 sm:p-8 lg:col-span-7 lg:border-r lg:border-foreground/75 lg:p-10">
            <div className="flex flex-col gap-4">
              <div className="flex items-center gap-3 font-mono text-2xs font-bold tracking-widest uppercase">
                <span className="shrink-0 whitespace-nowrap bg-amber-500 px-2 py-0.5 text-slate-950">
                  DOC-01
                </span>
                <span className="text-muted-foreground">{t.eyebrow}</span>
              </div>
              <h1 className="uiv-grotesk text-3xl leading-tight font-bold tracking-tight text-foreground sm:text-4xl lg:text-5xl">
                {t.headline}
              </h1>
              <p className="max-w-2xl text-sm leading-7 text-muted-foreground sm:text-base">
                {t.subhead}
              </p>
            </div>

            <div className="flex flex-col gap-5">
              <dl className="grid grid-cols-3 border border-border/70">
                <div className="border-r border-border/70 p-3.5">
                  <dt className="font-mono text-3xs uppercase text-muted-foreground">01 // SKUS</dt>
                  <dd className="uiv-grotesk mt-1 text-2xl font-bold text-foreground tabular-nums sm:text-3xl">
                    {formatFactNumber(REDESIGN_FACTS.chips, locale)}
                  </dd>
                  <dd className="text-2xs text-muted-foreground">{t.chipsLabel}</dd>
                </div>
                <div className="border-r border-border/70 p-3.5">
                  <dt className="font-mono text-3xs uppercase text-muted-foreground">
                    02 // MODELS
                  </dt>
                  <dd className="uiv-grotesk mt-1 text-2xl font-bold text-foreground tabular-nums sm:text-3xl">
                    {formatFactNumber(REDESIGN_FACTS.models, locale)}
                  </dd>
                  <dd className="text-2xs text-muted-foreground">{t.modelsLabel}</dd>
                </div>
                <div className="p-3.5">
                  <dt className="font-mono text-3xs uppercase text-muted-foreground">
                    03 // CADENCE
                  </dt>
                  <dd className="uiv-grotesk mt-1 text-2xl font-bold text-amber-600 tabular-nums sm:text-3xl dark:text-amber-400">
                    {formatFactNumber(REDESIGN_FACTS.weeklyDatapoints, locale)}+
                  </dd>
                  <dd className="text-2xs text-muted-foreground">{t.weeklyLabel}</dd>
                </div>
              </dl>

              <div className="flex flex-wrap items-center gap-2.5">
                <IntentPrefetchLink
                  href={dashboardHref}
                  className="inline-flex h-11 items-center gap-2 border border-foreground bg-foreground px-5 font-mono text-xs font-bold uppercase text-background transition-opacity hover:opacity-90"
                >
                  <span>{t.openDashboard}</span>
                  <ArrowRight className="size-4" aria-hidden />
                </IntentPrefetchLink>
                <IntentPrefetchLink
                  href={calcHref}
                  className="inline-flex h-11 items-center gap-2 border border-foreground/75 bg-transparent px-5 font-mono text-xs font-bold uppercase text-foreground transition-colors hover:bg-amber-500/15"
                >
                  <span>{t.revenueCalculator}</span>
                </IntentPrefetchLink>
                <a
                  href={REPO_URL}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex h-11 items-center gap-1 px-3 font-mono text-xs font-semibold uppercase text-muted-foreground hover:text-foreground"
                >
                  <span>{t.githubRepo}</span>
                  <ArrowUpRight className="size-3.5" aria-hidden />
                </a>
              </div>

              <div className="flex items-center gap-3 border-t border-border/50 pt-4">
                <EndorserAvatarCluster ringClass="ring-card" />
                <p className="text-xs leading-5 text-muted-foreground">{t.endorsedLine}</p>
              </div>
            </div>
          </div>

          {/* Right Technical Silicon Plate */}
          <div className="relative flex min-h-72 flex-col justify-between bg-[#0c0f14] text-white lg:col-span-5">
            <img
              src="/brand/social/hardware.jpg"
              alt=""
              width={1200}
              height={630}
              className="absolute inset-0 h-full w-full object-cover object-center opacity-85"
            />
            <div className="absolute inset-0 bg-gradient-to-t from-[#0c0f14] via-[#0c0f14]/35 to-[#0c0f14]/55" />
            <div className="relative z-10 flex items-center justify-between border-b border-white/15 px-5 py-3 font-mono text-2xs uppercase text-amber-400">
              <span>PLATE // ACCELERATOR DIE</span>
              <span>VERIFIED TELEMETRY</span>
            </div>
            <div className="relative z-10 flex flex-col gap-2 border-t border-white/15 bg-[#0c0f14]/85 px-5 py-4 backdrop-blur-xs">
              <div className="font-mono text-2xs uppercase text-white/60">{t.featuredHardware}</div>
              <div className="flex flex-wrap gap-1.5">
                {REDESIGN_HARDWARE_RESULTS.map((item) => (
                  <IntentPrefetchLink
                    key={item.id}
                    href={localePath(item.href, locale)}
                    className="border border-white/25 bg-white/5 px-2.5 py-1 font-mono text-2xs text-white transition-colors hover:border-amber-400 hover:bg-amber-400/20"
                  >
                    {locale === 'zh' ? item.titleZh : item.title}
                  </IntentPrefetchLink>
                ))}
              </div>
            </div>
          </div>
        </section>

        {/* Hairline 3x2 Benchmark Suite Spec Grid */}
        <section className="flex flex-col gap-3">
          <div className="flex items-center justify-between font-mono text-xs font-bold tracking-widest uppercase">
            <span>01 // {t.platformSuites}</span>
            <span className="text-muted-foreground">6 MODULES</span>
          </div>
          <div className="grid border-t border-l border-foreground/75 bg-card sm:grid-cols-2 lg:grid-cols-3">
            {PLATFORM_SUITES.map((suite, idx) => (
              <IntentPrefetchLink
                key={suite.id}
                href={localePath(suite.href, locale)}
                className="group flex flex-col justify-between gap-3 border-r border-b border-foreground/75 p-5 transition-colors hover:bg-amber-500/10"
              >
                <div className="flex items-center justify-between font-mono text-2xs uppercase">
                  <span className="font-bold text-amber-600 dark:text-amber-400">
                    SPEC-0{idx + 1}
                  </span>
                  <span className="text-muted-foreground">{suite.tag[locale]}</span>
                </div>
                <div>
                  <h2 className="uiv-grotesk flex items-center justify-between text-lg font-bold text-foreground">
                    <span>{suite.title[locale]}</span>
                    <ArrowRight
                      className="size-4 shrink-0 transition-transform group-hover:translate-x-1"
                      aria-hidden
                    />
                  </h2>
                  <p className="mt-1 text-xs leading-5 text-muted-foreground">
                    {suite.description[locale]}
                  </p>
                </div>
              </IntentPrefetchLink>
            ))}
          </div>
        </section>

        {/* Hairline Split: Hardware Results Spec Table + News Log */}
        <section className="grid border border-foreground/75 bg-card lg:grid-cols-12">
          <div className="flex flex-col lg:col-span-7 lg:border-r lg:border-foreground/75">
            <div className="flex items-center justify-between border-b border-foreground/75 px-5 py-3 font-mono text-xs font-bold uppercase">
              <span>02 // {t.featuredHardware}</span>
              <Link href={localePath('/hardware', locale)} className="text-brand hover:underline">
                {t.viewResults}
              </Link>
            </div>
            <div className="divide-y divide-border/50">
              {REDESIGN_HARDWARE_RESULTS.map((item) => (
                <IntentPrefetchLink
                  key={item.id}
                  href={localePath(item.href, locale)}
                  className="group flex items-center justify-between gap-3 px-5 py-3.5 transition-colors hover:bg-accent/60"
                >
                  <div className="flex min-w-0 items-center gap-3">
                    <span className="flex size-8 shrink-0 items-center justify-center border border-border/50 bg-white p-1.5">
                      <img
                        src={VENDOR_LOGO_SRC[item.vendor] ?? '/logos/nvidia-color.svg'}
                        alt=""
                        className="max-h-full w-auto"
                      />
                    </span>
                    <div className="min-w-0">
                      <div className="uiv-grotesk truncate text-sm font-bold text-foreground group-hover:text-brand">
                        {locale === 'zh' ? item.titleZh : item.title}
                      </div>
                      <div className="truncate font-mono text-2xs text-muted-foreground">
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

          <div className="flex flex-col border-t border-foreground/75 lg:col-span-5 lg:border-t-0">
            <div className="flex items-center justify-between border-b border-foreground/75 px-5 py-3 font-mono text-xs font-bold uppercase">
              <span>03 // {t.latestNews}</span>
              <Link href={localePath('/news', locale)} className="text-brand hover:underline">
                {t.allNews}
              </Link>
            </div>
            <ol className="divide-y divide-border/50">
              {recentNews.map((entry) => (
                <li key={entry.id}>
                  <Link
                    href={localePath(`/news/${entry.id}`, locale)}
                    className="group flex flex-col gap-1 px-5 py-3 transition-colors hover:bg-accent/60"
                  >
                    <span className="font-mono text-2xs text-amber-600 tabular-nums dark:text-amber-400">
                      {formatBlogDate(entry.date, locale)}
                    </span>
                    <span className="text-sm font-medium text-foreground group-hover:text-brand">
                      {entry[locale].title}
                    </span>
                  </Link>
                </li>
              ))}
            </ol>
          </div>
        </section>

        {quote && (
          <section className="flex flex-col justify-between gap-4 border border-foreground/75 bg-card p-6 sm:flex-row sm:items-center">
            <p className="max-w-4xl text-sm leading-6 text-foreground">
              &ldquo;{locale === 'zh' && quote.textZh ? quote.textZh : quote.text}&rdquo;
            </p>
            <div className="shrink-0 font-mono text-xs">
              <div className="font-bold text-foreground">{quote.name}</div>
              <div className="text-muted-foreground">
                {locale === 'zh' && quote.titleZh ? quote.titleZh : quote.title || quote.org}
              </div>
            </div>
          </section>
        )}
      </div>
    </main>
  );
}
