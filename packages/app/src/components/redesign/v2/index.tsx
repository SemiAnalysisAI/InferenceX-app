'use client';

import { ArrowRight } from 'lucide-react';
import Link from 'next/link';

import { LandingPageAnalytics, LandingTrackedLink } from '@/components/landing/landing-analytics';
import { analyticsPlacement } from '@/lib/analytics/placement';
import { localeTag } from '@/lib/i18n/i18n';
import { cn } from '@/lib/shared/utils';

import {
  BrandLink,
  FooterLink,
  FooterSocial,
  HeaderTools,
  MobileMenu,
  NavItem,
  useSiteFooter,
  useSiteNav,
} from '../shared/chrome';
import { landingData } from '../shared/landing-data';
import {
  EndorserCircles,
  HeroActions,
  ModelLink,
  NewsLink,
  ResultLink,
  VendorGlyph,
} from '../shared/parts';
import type { UivSlotProps } from '../registry';

/** Variant 2, "Broadsheet": a newspaper front page. Serif headlines, rules, columns. */

const SERIF = 'font-(family-name:--font-uiv-serif)';
const KICKER = 'text-xs font-semibold text-brand';
const RULE = 'border-foreground';

export function Header() {
  const { locale, pathname, homeHref, links } = useSiteNav();
  const isHome = pathname === homeHref;
  const today = new Date().toLocaleDateString(localeTag(locale), {
    weekday: 'long',
    year: 'numeric',
    month: 'long',
    day: 'numeric',
  });
  return (
    <header
      data-testid="header"
      data-uiv-chrome
      {...analyticsPlacement('header')}
      className="mb-6 bg-background"
    >
      <div className="container mx-auto px-4 lg:px-8">
        <div className="flex h-12 items-center justify-between gap-3 text-xs text-muted-foreground">
          <time suppressHydrationWarning className="hidden sm:block">
            {today}
          </time>
          <BrandLink
            href={homeHref}
            className={cn(SERIF, 'text-2xl font-semibold text-foreground sm:hidden')}
          />
          <div className="flex items-center">
            <HeaderTools />
            <MobileMenu links={links} locale={locale} className="min-[1120px]:hidden" />
          </div>
        </div>
        <div
          className={cn(
            'hidden flex-col items-center border-t sm:flex',
            RULE,
            isHome ? 'gap-2 py-6' : 'py-3',
          )}
        >
          <BrandLink
            href={homeHref}
            className={cn(
              SERIF,
              'font-semibold tracking-tight text-foreground',
              isHome ? 'text-6xl lg:text-7xl' : 'text-4xl',
            )}
          />
          {isHome && (
            <p className={cn(SERIF, 'text-base text-muted-foreground italic')}>
              {locale === 'zh' ? '来自 SemiAnalysis' : 'by SemiAnalysis'}
            </p>
          )}
        </div>
        <nav
          className={cn(
            'hidden items-center justify-center gap-8 border-y-2 py-2 min-[1120px]:flex',
            RULE,
          )}
          {...analyticsPlacement('header_desktop')}
        >
          {links.map((link) => (
            <NavItem
              key={link.href}
              link={link}
              className="border-b-2 py-1 text-sm font-semibold transition-colors"
              activeClassName="border-brand text-brand"
              inactiveClassName="border-transparent text-foreground hover:text-brand"
            />
          ))}
        </nav>
        <div className={cn('border-t-2 min-[1120px]:hidden', RULE)} />
      </div>
    </header>
  );
}

export function Landing({ locale }: UivSlotProps) {
  const data = landingData(locale, 7);
  const [lead, ...rest] = data.news;
  const quote = data.quotes[0];
  return (
    <main className="relative" data-testid="uiv-landing">
      <LandingPageAnalytics />
      <div className="container mx-auto flex flex-col gap-8 px-4 lg:px-8">
        <section
          className="grid gap-8 lg:grid-cols-12 lg:gap-10"
          {...analyticsPlacement('landing_hero')}
        >
          <div className="flex flex-col gap-5 lg:col-span-8">
            <p className={KICKER}>{data.hero.title}</p>
            <h1
              className={cn(
                SERIF,
                'text-4xl leading-tight font-semibold text-balance sm:text-5xl lg:text-7xl lg:leading-none lg:tracking-heading',
              )}
            >
              {data.about.title}
            </h1>
            <p
              className={cn(
                SERIF,
                'text-lg leading-8 text-foreground first-letter:float-left first-letter:mr-2 first-letter:text-6xl first-letter:leading-none first-letter:font-semibold md:columns-2 md:gap-8',
                locale === 'zh' && 'first-letter:float-none first-letter:mr-0 first-letter:text-lg',
              )}
            >
              {data.hero.landingDescription}
            </p>
            <HeroActions
              data={data}
              primaryClassName="inline-flex min-h-11 items-center gap-2 bg-foreground px-5 text-sm font-semibold text-background transition-colors hover:bg-brand hover:text-white"
              secondaryClassName="inline-flex min-h-11 items-center gap-2 border border-foreground px-5 text-sm font-semibold text-foreground transition-colors hover:border-brand hover:text-brand"
              primarySuffix={<ArrowRight aria-hidden className="size-4" />}
              secondarySuffix={<ArrowRight aria-hidden className="size-4" />}
            />
          </div>
          <aside className={cn('flex flex-col border-t-4 lg:col-span-4', RULE)}>
            <dl className="flex flex-col divide-y divide-border/40">
              {data.stats.map((stat) => (
                <div key={stat.label} className="flex items-baseline justify-between gap-4 py-4">
                  <dt className="text-sm text-muted-foreground">{stat.label}</dt>
                  <dd className={cn(SERIF, 'text-5xl font-semibold tabular-nums')}>{stat.value}</dd>
                </div>
              ))}
            </dl>
            <div className={cn('flex flex-col gap-3 border-t py-4', RULE)}>
              <EndorserCircles data={data} />
              <p className={cn(SERIF, 'text-base leading-7 italic')}>{data.about.endorsed}</p>
            </div>
          </aside>
        </section>

        <section
          className={cn('grid gap-8 border-t-2 pt-6 lg:grid-cols-12 lg:gap-10', RULE)}
          {...analyticsPlacement('landing_section')}
        >
          {lead && (
            <article className="flex flex-col gap-3 lg:col-span-5">
              <p className={KICKER}>
                {data.newsLabels.title} · {lead.tag}
              </p>
              <NewsLink news={lead} className="group flex flex-col gap-3">
                <h2
                  className={cn(
                    SERIF,
                    'text-3xl leading-tight font-semibold text-balance group-hover:text-brand lg:text-4xl',
                  )}
                >
                  {lead.title}
                </h2>
                <p className={cn(SERIF, 'text-lg leading-8 text-muted-foreground')}>
                  {lead.summary}
                </p>
              </NewsLink>
              <time dateTime={lead.isoDate} className="text-xs text-muted-foreground">
                {lead.date}
              </time>
            </article>
          )}
          <div className="flex flex-col lg:col-span-4 lg:border-l lg:border-border/40 lg:pl-10">
            <ol className="flex flex-col divide-y divide-border/40">
              {rest.map((news) => (
                <li key={news.id} className="py-3 first:pt-0">
                  <NewsLink news={news} className="group flex flex-col gap-1">
                    <span className="text-xs text-muted-foreground">
                      {news.tag} · <time dateTime={news.isoDate}>{news.shortDate}</time>
                    </span>
                    <h3
                      className={cn(
                        SERIF,
                        'text-lg leading-snug font-semibold group-hover:text-brand',
                      )}
                    >
                      {news.title}
                    </h3>
                  </NewsLink>
                </li>
              ))}
            </ol>
            <LandingTrackedLink
              href={data.links.news}
              analyticsEvent="landing_news_all_clicked"
              className="mt-2 inline-flex min-h-11 items-center gap-1 text-sm font-semibold text-brand hover:underline"
            >
              {data.newsLabels.all}
              <ArrowRight aria-hidden className="size-4" />
            </LandingTrackedLink>
          </div>
          <div className="flex flex-col gap-3 lg:col-span-3 lg:border-l lg:border-border/40 lg:pl-10">
            <p className={KICKER}>{data.hero.title}</p>
            <ul className="flex flex-col divide-y divide-border/40">
              {data.results.map((result) => (
                <li key={result.id}>
                  <ResultLink result={result} className="group flex items-center gap-3 py-3">
                    <VendorGlyph mark={result.mark} className="size-7 text-foreground" />
                    <span className="flex min-w-0 flex-col">
                      <span className={cn(SERIF, 'text-lg font-semibold group-hover:text-brand')}>
                        {result.title}
                      </span>
                      <span className="text-xs text-muted-foreground">{result.subtitle}</span>
                    </span>
                  </ResultLink>
                </li>
              ))}
            </ul>
          </div>
        </section>

        {quote && (
          <section
            className={cn('border-y-2 py-10 lg:py-14', RULE)}
            {...analyticsPlacement('landing_section')}
          >
            <figure className="mx-auto flex max-w-4xl flex-col items-center gap-5 text-center">
              <blockquote
                className={cn(
                  SERIF,
                  'text-2xl leading-9 text-balance italic lg:text-3xl lg:leading-10',
                )}
              >
                “{quote.text}”
              </blockquote>
              <figcaption className="flex items-center gap-3 text-sm text-muted-foreground">
                <span className="flex size-8 items-center justify-center rounded-full bg-white p-1.5 ring-1 ring-border/40">
                  <img src={quote.logo} alt="" className="max-h-full w-auto filter-none!" />
                </span>
                <span>
                  <span className="font-semibold text-foreground">{quote.name}</span> ·{' '}
                  {quote.title}
                </span>
              </figcaption>
              <Link
                href={data.links.quotes}
                className="inline-flex min-h-11 items-center gap-1 text-sm font-semibold text-brand hover:underline"
              >
                {data.supportersLabel}
                <ArrowRight aria-hidden className="size-4" />
              </Link>
            </figure>
          </section>
        )}

        <section className="flex flex-col gap-4" {...analyticsPlacement('landing_section')}>
          <p className={KICKER}>{data.hero.ledgerTitle}</p>
          <ul className="grid gap-x-10 sm:grid-cols-2 lg:grid-cols-3">
            {data.models.map((model) => (
              <li key={model.slug} className="border-t border-border/40">
                <ModelLink
                  href={model.href}
                  slug={model.slug}
                  className="group flex items-baseline justify-between gap-3 py-3"
                >
                  <span className={cn(SERIF, 'text-lg font-semibold group-hover:text-brand')}>
                    {model.title}
                  </span>
                  <span className="shrink-0 text-xs text-muted-foreground">{model.subtitle}</span>
                </ModelLink>
              </li>
            ))}
          </ul>
        </section>
      </div>
    </main>
  );
}

export function Band({ locale }: UivSlotProps) {
  const data = landingData(locale, 0);
  return (
    <section data-testid="uiv-band" className="container mx-auto -mt-2 mb-5 px-4 lg:px-8">
      <dl className="flex flex-wrap items-baseline justify-center gap-x-8 gap-y-1 border-b border-border/40 pb-3">
        {data.stats.map((stat) => (
          <div key={stat.label} className="flex items-baseline gap-2">
            <dd className={cn(SERIF, 'text-2xl font-semibold tabular-nums')}>{stat.value}</dd>
            <dt className={cn(SERIF, 'text-sm text-muted-foreground italic')}>{stat.label}</dt>
          </div>
        ))}
      </dl>
    </section>
  );
}

export function Footer() {
  const { t, year, groups, locale } = useSiteFooter();
  return (
    <footer
      data-testid="footer"
      data-uiv-chrome
      {...analyticsPlacement('footer')}
      className="mt-16"
    >
      <div className="container mx-auto px-4 pb-10 lg:px-8">
        <div className={cn('flex flex-col items-center gap-3 border-t-4 py-8 text-center', RULE)}>
          <Link
            href={locale === 'zh' ? '/zh' : '/'}
            prefetch={false}
            className={cn(SERIF, 'text-5xl font-semibold tracking-tight')}
          >
            InferenceX
          </Link>
          <p className={cn(SERIF, 'max-w-2xl text-base leading-7 text-muted-foreground italic')}>
            {t.description}
          </p>
          <FooterSocial />
        </div>
        <div
          className={cn(
            'grid grid-cols-2 gap-x-8 gap-y-8 border-y py-8 sm:grid-cols-3 xl:grid-cols-5',
            RULE,
          )}
        >
          {groups.map((group) => (
            <div key={group.id} className="flex min-w-0 flex-col">
              <h2 className={cn(SERIF, 'mb-2 text-lg font-semibold')}>{group.heading}</h2>
              {group.links.map((link) => (
                <FooterLink
                  key={link.id}
                  link={link}
                  className="text-muted-foreground hover:text-brand"
                />
              ))}
            </div>
          ))}
        </div>
        <p className="pt-5 text-center text-xs text-muted-foreground">
          &copy; {year} semianalysis.com. {t.rights}
        </p>
      </div>
    </footer>
  );
}
