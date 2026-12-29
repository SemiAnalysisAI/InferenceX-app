'use client';

import {
  ArrowRight,
  Bot,
  ChevronRight,
  Cpu,
  Gauge,
  Home,
  Info,
  Newspaper,
  type LucideIcon,
} from 'lucide-react';
import Link from 'next/link';

import { LandingPageAnalytics, LandingTrackedLink } from '@/components/landing/landing-analytics';
import { analyticsPlacement } from '@/lib/analytics/placement';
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
  NewsMark,
  ResultLink,
  VendorGlyph,
} from '../shared/parts';
import type { UivSlotProps } from '../registry';

/**
 * Variant 6, "Console": an app shell. Navigation and the footer's link groups move to a fixed
 * left rail on wide screens (`redesign.css` pads the body to make room), and the landing page
 * becomes an overview of tiles.
 */

const NAV_ICONS: Record<string, LucideIcon> = {
  'nav-link-home': Home,
  'nav-link-dashboard': Gauge,
  'nav-link-ubenchx': Cpu,
  'nav-link-agentx': Bot,
  'nav-link-news': Newspaper,
  'nav-link-about': Info,
};
const TILE = 'rounded-xl border border-border/25 bg-card';
const TILE_HEAD = 'flex items-center justify-between gap-3 px-5 pt-4 pb-3';
const TILE_TITLE = 'text-sm font-semibold';

export function Header() {
  const { locale, homeHref, links } = useSiteNav();
  const { groups } = useSiteFooter();
  return (
    <>
      <aside
        data-uiv-chrome
        data-testid="uiv-rail"
        className="fixed inset-y-0 left-0 z-50 hidden w-60 flex-col border-r border-border/25 bg-card lg:flex"
      >
        <BrandLink
          href={homeHref}
          className="flex h-14 shrink-0 items-center gap-2.5 border-b border-border/25 px-5 text-base font-bold"
        >
          <span
            aria-hidden
            className="flex size-6 items-center justify-center rounded-md bg-primary text-xs font-bold text-primary-foreground"
          >
            X
          </span>
          InferenceX
        </BrandLink>
        <div className="flex grow flex-col gap-5 overflow-y-auto px-3 py-4">
          <nav className="flex flex-col gap-0.5" {...analyticsPlacement('header_desktop')}>
            {links.map((link) => {
              const Icon = NAV_ICONS[link.testId] ?? ChevronRight;
              return (
                <NavItem
                  key={link.href}
                  link={link}
                  className="flex min-h-10 items-center gap-3 rounded-lg px-3 text-sm font-medium transition-colors"
                  activeClassName="bg-brand/12 text-brand"
                  inactiveClassName="text-muted-foreground hover:bg-muted/40 hover:text-foreground"
                >
                  <Icon aria-hidden className="size-4 shrink-0" />
                  {link.label}
                </NavItem>
              );
            })}
          </nav>
          {groups.slice(0, 2).map((group) => (
            <div key={group.id} className="flex flex-col" {...analyticsPlacement('footer')}>
              <p className="px-3 pb-1 text-xs font-semibold text-muted-foreground uppercase">
                {group.heading}
              </p>
              {group.links.map((link) => (
                <FooterLink
                  key={link.id}
                  link={link}
                  className="rounded-lg px-3 text-muted-foreground hover:bg-muted/40 hover:text-foreground"
                />
              ))}
            </div>
          ))}
        </div>
      </aside>
      <header
        data-testid="header"
        data-uiv-chrome
        {...analyticsPlacement('header')}
        className="sticky top-0 z-40 mb-5 border-b border-border/25 bg-background/85 backdrop-blur"
      >
        <div className="flex h-14 items-center gap-3 px-4 lg:px-8">
          <BrandLink
            href={homeHref}
            className="flex min-h-11 items-center gap-2 text-base font-bold lg:hidden"
          >
            <span
              aria-hidden
              className="flex size-6 items-center justify-center rounded-md bg-primary text-xs font-bold text-primary-foreground"
            >
              X
            </span>
            InferenceX
          </BrandLink>
          <p className="hidden items-center gap-2 text-sm text-muted-foreground lg:flex">
            <span>InferenceX</span>
            <ChevronRight aria-hidden className="size-3.5" />
            <span className="font-semibold text-foreground">
              {links.find((link) => link.active)?.label ?? links[0]?.label}
            </span>
          </p>
          <HeaderTools className="ml-auto" />
          <MobileMenu links={links} locale={locale} className="lg:hidden" />
        </div>
      </header>
    </>
  );
}

export function Landing({ locale }: UivSlotProps) {
  const data = landingData(locale, 6);
  const quote = data.quotes[0];
  return (
    <main className="relative" data-testid="uiv-landing">
      <LandingPageAnalytics />
      <div className="flex flex-col gap-4 px-4 lg:px-8">
        <section
          className="flex flex-col gap-5 xl:flex-row xl:items-end xl:justify-between"
          {...analyticsPlacement('landing_hero')}
        >
          <div className="flex max-w-3xl flex-col gap-2">
            <h1 className="text-3xl leading-tight font-bold text-balance lg:text-4xl">
              {data.about.title}
            </h1>
            <p className="text-sm leading-6 text-muted-foreground lg:text-base lg:leading-7">
              {data.hero.landingDescription}
            </p>
          </div>
          <HeroActions
            data={data}
            className="shrink-0"
            primaryClassName="inline-flex min-h-11 items-center gap-2 rounded-lg bg-primary px-4 text-sm font-semibold text-primary-foreground transition-opacity hover:opacity-90"
            secondaryClassName="inline-flex min-h-11 items-center gap-2 rounded-lg border border-border/40 bg-card px-4 text-sm font-semibold transition-colors hover:border-brand hover:text-brand"
            primarySuffix={<ArrowRight aria-hidden className="size-4" />}
          />
        </section>

        <div className="grid gap-4 sm:grid-cols-3 xl:grid-cols-12">
          {data.stats.map((stat) => (
            <dl key={stat.label} className={cn(TILE, 'flex flex-col gap-1 p-5 xl:col-span-2')}>
              <dt className="text-xs text-muted-foreground">{stat.label}</dt>
              <dd className="text-4xl font-bold tabular-nums">{stat.value}</dd>
            </dl>
          ))}
          <div className={cn(TILE, 'flex items-center gap-4 p-5 sm:col-span-3 xl:col-span-6')}>
            <EndorserCircles data={data} ringClassName="size-10 p-2 ring-card" />
            <p className="text-sm leading-6">{data.about.endorsed}</p>
          </div>
        </div>

        <div className="grid gap-4 xl:grid-cols-12">
          <div className="flex flex-col gap-4 xl:col-span-7">
            <section className={TILE} {...analyticsPlacement('landing_section')}>
              <div className={TILE_HEAD}>
                <h2 className={TILE_TITLE}>{data.hero.title}</h2>
              </div>
              <ul className="grid gap-px border-t border-border/25 bg-border/25 sm:grid-cols-2">
                {data.results.map((result) => (
                  <li key={result.id} className="bg-card">
                    <ResultLink
                      result={result}
                      className="group flex h-full items-center gap-4 px-5 py-4 transition-colors hover:bg-muted/30"
                    >
                      <span className="flex size-11 shrink-0 items-center justify-center rounded-lg bg-muted/40">
                        <VendorGlyph mark={result.mark} className="size-6 text-foreground" />
                      </span>
                      <span className="min-w-0 grow">
                        <span className="block text-base font-semibold">{result.title}</span>
                        <span className="block text-xs text-muted-foreground">
                          {result.subtitle}
                        </span>
                      </span>
                      <ChevronRight
                        aria-hidden
                        className="size-4 shrink-0 text-muted-foreground group-hover:text-brand"
                      />
                    </ResultLink>
                  </li>
                ))}
              </ul>
              <div className={cn(TILE_HEAD, 'border-t border-border/25')}>
                <h2 className={TILE_TITLE}>{data.hero.ledgerTitle}</h2>
              </div>
              <ul className="flex flex-wrap gap-2 px-5 pb-5">
                {data.models.map((model) => (
                  <li key={model.slug}>
                    <ModelLink
                      href={model.href}
                      slug={model.slug}
                      className="inline-flex min-h-10 items-center gap-2 rounded-lg border border-border/25 px-3 text-sm font-medium transition-colors hover:border-brand hover:text-brand"
                    >
                      {model.logo && (
                        <img src={model.logo} alt="" className="size-4 shrink-0 object-contain" />
                      )}
                      {model.title}
                    </ModelLink>
                  </li>
                ))}
              </ul>
            </section>

            {quote && (
              <figure
                className={cn(TILE, 'flex grow flex-col justify-between gap-4 p-5')}
                {...analyticsPlacement('landing_section')}
              >
                <blockquote className="text-sm leading-6">“{quote.text}”</blockquote>
                <figcaption className="flex flex-wrap items-center justify-between gap-3">
                  <span className="flex items-center gap-3">
                    <span className="flex size-10 items-center justify-center rounded-full bg-white p-2 ring-1 ring-border/25">
                      <img src={quote.logo} alt="" className="max-h-full w-auto filter-none!" />
                    </span>
                    <span className="text-sm">
                      <span className="block font-semibold">{quote.name}</span>
                      <span className="block text-xs text-muted-foreground">{quote.title}</span>
                    </span>
                  </span>
                  <Link
                    href={data.links.quotes}
                    className="inline-flex min-h-11 shrink-0 items-center gap-1 text-sm font-semibold text-brand hover:underline"
                  >
                    {data.supportersLabel}
                    <ArrowRight aria-hidden className="size-4" />
                  </Link>
                </figcaption>
              </figure>
            )}
          </div>

          <section
            className={cn(TILE, 'flex flex-col xl:col-span-5')}
            {...analyticsPlacement('landing_section')}
          >
            <div className={TILE_HEAD}>
              <h2 className={TILE_TITLE}>{data.newsLabels.title}</h2>
              <LandingTrackedLink
                href={data.links.news}
                analyticsEvent="landing_news_all_clicked"
                className="inline-flex items-center gap-1 text-xs font-semibold text-brand hover:underline"
              >
                {data.newsLabels.all}
                <ArrowRight aria-hidden className="size-3.5" />
              </LandingTrackedLink>
            </div>
            <ol className="grow divide-y divide-border/25 border-t border-border/25">
              {data.news.map((news) => (
                <li key={news.id}>
                  <NewsLink
                    news={news}
                    className="flex items-start gap-3 px-5 py-3 transition-colors hover:bg-muted/30"
                  >
                    <NewsMark news={news} className="size-8" />
                    <span className="min-w-0 grow">
                      <span className="block text-sm leading-5 font-semibold">{news.title}</span>
                      <span className="block text-xs text-muted-foreground">
                        {news.tag} · <time dateTime={news.isoDate}>{news.shortDate}</time>
                      </span>
                    </span>
                  </NewsLink>
                </li>
              ))}
            </ol>
          </section>
        </div>
      </div>
    </main>
  );
}

export function Band({ locale }: UivSlotProps) {
  const data = landingData(locale, 0);
  return (
    <section data-testid="uiv-band" className="container mx-auto mb-4 px-4 lg:px-8">
      <dl className="grid grid-cols-3 gap-3">
        {data.stats.map((stat) => (
          <div
            key={stat.label}
            className={cn(TILE, 'flex flex-col px-4 py-3 sm:flex-row sm:items-baseline sm:gap-2')}
          >
            <dd className="text-xl font-bold tabular-nums">{stat.value}</dd>
            <dt className="text-xs text-muted-foreground">{stat.label}</dt>
          </div>
        ))}
      </dl>
    </section>
  );
}

export function Footer() {
  const { t, year, groups } = useSiteFooter();
  return (
    <footer
      data-testid="footer"
      data-uiv-chrome
      {...analyticsPlacement('footer')}
      className="mt-10 border-t border-border/25 bg-card"
    >
      <div className="flex flex-col gap-6 px-4 py-6 lg:px-8">
        <div className="flex flex-col gap-4 lg:flex-row lg:items-center lg:justify-between">
          <p className="max-w-3xl text-sm leading-6 text-muted-foreground">{t.description}</p>
          <FooterSocial />
        </div>
        <div className="grid grid-cols-2 gap-x-8 gap-y-6 sm:grid-cols-3 xl:grid-cols-5">
          {groups.map((group, index) => (
            <div key={group.id} className={cn('flex min-w-0 flex-col', index < 2 && 'lg:hidden')}>
              <h2 className="mb-1 text-xs font-semibold text-muted-foreground uppercase">
                {group.heading}
              </h2>
              {group.links.map((link) => (
                <FooterLink
                  key={link.id}
                  link={link}
                  className="text-muted-foreground hover:text-foreground"
                />
              ))}
            </div>
          ))}
        </div>
        <p className="text-xs text-muted-foreground">
          &copy; {year} semianalysis.com. {t.rights}
        </p>
      </div>
    </footer>
  );
}
