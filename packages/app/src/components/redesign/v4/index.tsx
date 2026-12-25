'use client';

import { ArrowUpRight } from 'lucide-react';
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
import { EndorserCircles, HeroActions, ModelLink, NewsLink, ResultLink } from '../shared/parts';
import type { UivSlotProps } from '../registry';

/** Variant 4, "Swiss": an International Style grid. White space, hairlines, numbered sections. */

const WRAP = 'container mx-auto px-4 lg:px-8';
const LINE = 'border-foreground/15';

function SectionGrid({
  index,
  title,
  aside,
  children,
}: {
  index: string;
  title: string;
  aside?: React.ReactNode;
  children: React.ReactNode;
}) {
  return (
    <section
      className={cn('grid gap-6 border-t border-foreground pt-5 lg:grid-cols-12 lg:gap-8')}
      {...analyticsPlacement('landing_section')}
    >
      <div className="flex items-start justify-between gap-4 lg:col-span-3 lg:flex-col lg:justify-start">
        <h2 className="flex gap-4 text-sm font-semibold">
          <span className="text-brand tabular-nums">{index}</span>
          {title}
        </h2>
        {aside}
      </div>
      <div className="lg:col-span-9">{children}</div>
    </section>
  );
}

export function Header() {
  const { locale, homeHref, links } = useSiteNav();
  return (
    <header
      data-testid="header"
      data-uiv-chrome
      {...analyticsPlacement('header')}
      className="sticky top-0 z-50 mb-8 border-b border-foreground bg-background"
    >
      <div className={cn(WRAP, 'grid h-16 grid-cols-12 items-center gap-4')}>
        <BrandLink
          href={homeHref}
          className="col-span-6 flex min-h-11 items-center text-xl font-bold tracking-tight lg:col-span-3"
        />
        <nav
          className="col-span-6 hidden items-center gap-7 min-[1120px]:flex"
          {...analyticsPlacement('header_desktop')}
        >
          {links.map((link) => (
            <NavItem
              key={link.href}
              link={link}
              className="relative flex h-16 items-center text-sm font-medium transition-colors"
              activeClassName="text-foreground after:absolute after:inset-x-0 after:-bottom-px after:h-1 after:bg-brand"
              inactiveClassName="text-muted-foreground hover:text-foreground"
            />
          ))}
        </nav>
        <div className="col-span-6 flex items-center justify-end min-[1120px]:col-span-3">
          <HeaderTools stars={false} />
          <MobileMenu
            links={links}
            locale={locale}
            className="min-[1120px]:hidden"
            panelClassName="rounded-none border-foreground"
            itemClassName="rounded-none"
          />
        </div>
      </div>
    </header>
  );
}

export function Landing({ locale }: UivSlotProps) {
  const data = landingData(locale, 6);
  const quote = data.quotes[0];
  return (
    <main className="relative" data-testid="uiv-landing">
      <LandingPageAnalytics />
      <div className={cn(WRAP, 'flex flex-col gap-14 lg:gap-20')}>
        <section
          className="grid gap-8 lg:grid-cols-12 lg:gap-8 lg:pt-6"
          {...analyticsPlacement('landing_hero')}
        >
          <h1 className="text-5xl leading-none font-bold tracking-heading text-balance sm:text-6xl lg:col-span-9 lg:text-8xl">
            {data.about.title}
          </h1>
          <div className="hidden lg:col-span-3 lg:block" />
          <div className="flex flex-col gap-3 lg:col-span-3">
            <EndorserCircles data={data} />
            <p className="text-sm leading-6 text-muted-foreground">{data.about.endorsed}</p>
          </div>
          <div className="flex flex-col gap-6 lg:col-span-6">
            <p className="text-xl leading-8">{data.hero.landingDescription}</p>
            <HeroActions
              data={data}
              primaryClassName="inline-flex min-h-12 items-center gap-3 bg-brand px-6 text-sm font-semibold text-white transition-colors hover:bg-foreground hover:text-background"
              secondaryClassName="inline-flex min-h-12 items-center gap-3 border border-foreground px-6 text-sm font-semibold transition-colors hover:bg-foreground hover:text-background"
              primarySuffix={<ArrowUpRight aria-hidden className="size-4" />}
              secondarySuffix={<ArrowUpRight aria-hidden className="size-4" />}
            />
          </div>
        </section>

        <dl className="grid border-t border-foreground sm:grid-cols-3">
          {data.stats.map((stat) => (
            <div
              key={stat.label}
              className={cn(
                'flex flex-col gap-2 border-b py-6 sm:border-b-0 sm:border-l sm:px-6 sm:first:border-l-0 sm:first:pl-0',
                LINE,
              )}
            >
              <dd className="text-6xl leading-none font-bold tracking-heading tabular-nums lg:text-8xl">
                {stat.value}
              </dd>
              <dt className="text-sm text-muted-foreground">{stat.label}</dt>
            </div>
          ))}
        </dl>

        <SectionGrid index="01" title={data.hero.title}>
          <ul className="grid sm:grid-cols-2">
            {data.results.map((result) => (
              <li key={result.id} className={cn('border-b sm:odd:pr-8 sm:even:pl-8', LINE)}>
                <ResultLink
                  result={result}
                  className="group flex items-start justify-between gap-4 py-5"
                >
                  <span className="flex flex-col gap-1">
                    <span className="text-2xl font-semibold tracking-tight group-hover:text-brand">
                      {result.title}
                    </span>
                    <span className="text-sm text-muted-foreground">{result.subtitle}</span>
                  </span>
                  <ArrowUpRight
                    aria-hidden
                    className="mt-1 size-5 shrink-0 text-muted-foreground transition-transform group-hover:translate-x-0.5 group-hover:-translate-y-0.5 group-hover:text-brand"
                  />
                </ResultLink>
              </li>
            ))}
          </ul>
        </SectionGrid>

        <SectionGrid index="02" title={data.hero.ledgerTitle}>
          <ul className="grid sm:grid-cols-3">
            {data.models.map((model) => (
              <li key={model.slug} className={cn('border-b sm:pr-6', LINE)}>
                <ModelLink
                  href={model.href}
                  slug={model.slug}
                  className="group flex flex-col gap-0.5 py-4"
                >
                  <span className="text-base font-semibold group-hover:text-brand">
                    {model.title}
                  </span>
                  <span className="text-xs text-muted-foreground">{model.subtitle}</span>
                </ModelLink>
              </li>
            ))}
          </ul>
        </SectionGrid>

        <SectionGrid
          index="03"
          title={data.newsLabels.title}
          aside={
            <LandingTrackedLink
              href={data.links.news}
              analyticsEvent="landing_news_all_clicked"
              className="inline-flex items-center gap-1 text-sm font-semibold text-brand hover:underline lg:mt-3"
            >
              {data.newsLabels.all}
              <ArrowUpRight aria-hidden className="size-4" />
            </LandingTrackedLink>
          }
        >
          <ol>
            {data.news.map((news) => (
              <li key={news.id} className={cn('border-b', LINE)}>
                <NewsLink
                  news={news}
                  className="group grid gap-1 py-4 sm:grid-cols-9 sm:gap-8 sm:py-5"
                >
                  <span className="text-sm text-muted-foreground tabular-nums sm:col-span-2">
                    <time dateTime={news.isoDate}>{news.shortDate}</time>
                    <span className="block">{news.tag}</span>
                  </span>
                  <span className="text-xl leading-7 font-semibold tracking-tight group-hover:text-brand sm:col-span-7">
                    {news.title}
                  </span>
                </NewsLink>
              </li>
            ))}
          </ol>
        </SectionGrid>

        {quote && (
          <SectionGrid index="04" title={data.supportersLabel}>
            <figure className="flex flex-col gap-6">
              <blockquote className="text-2xl leading-9 font-medium tracking-tight text-balance lg:text-3xl lg:leading-10">
                “{quote.text}”
              </blockquote>
              <figcaption className="flex flex-wrap items-center justify-between gap-4 text-sm">
                <span>
                  <span className="font-semibold">{quote.name}</span>
                  <span className="text-muted-foreground"> · {quote.title}</span>
                </span>
                <Link
                  href={data.links.quotes}
                  className="inline-flex min-h-11 items-center gap-1 font-semibold text-brand hover:underline"
                >
                  {data.supportersLabel}
                  <ArrowUpRight aria-hidden className="size-4" />
                </Link>
              </figcaption>
            </figure>
          </SectionGrid>
        )}
      </div>
    </main>
  );
}

export function Band({ locale }: UivSlotProps) {
  const data = landingData(locale, 0);
  return (
    <section data-testid="uiv-band" className={cn(WRAP, '-mt-2 mb-6')}>
      <dl className={cn('grid grid-cols-3 border-b', LINE)}>
        {data.stats.map((stat) => (
          <div
            key={stat.label}
            className={cn(
              'flex flex-col gap-1 border-l px-3 pb-4 first:border-l-0 first:pl-0 sm:flex-row sm:items-baseline sm:gap-3 sm:px-6',
              LINE,
            )}
          >
            <dd className="text-2xl font-bold tracking-tight tabular-nums sm:text-3xl">
              {stat.value}
            </dd>
            <dt className="text-xs text-muted-foreground sm:text-sm">{stat.label}</dt>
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
      className="mt-20 border-t border-foreground"
    >
      <div className={cn(WRAP, 'grid gap-10 py-10 lg:grid-cols-12 lg:gap-8')}>
        <div className="flex flex-col gap-4 lg:col-span-3">
          <Link
            href={locale === 'zh' ? '/zh' : '/'}
            prefetch={false}
            className="text-xl font-bold tracking-tight"
          >
            InferenceX
          </Link>
          <p className="text-sm leading-6 text-muted-foreground">{t.description}</p>
          <FooterSocial />
        </div>
        <div className="grid grid-cols-2 gap-x-8 gap-y-8 sm:grid-cols-3 lg:col-span-9 xl:grid-cols-5">
          {groups.map((group, index) => (
            <div key={group.id} className="flex min-w-0 flex-col">
              <h2 className="mb-2 flex gap-3 text-sm font-semibold">
                <span className="text-brand tabular-nums">
                  {String(index + 1).padStart(2, '0')}
                </span>
                {group.heading}
              </h2>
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
      </div>
      <div className={cn(WRAP, 'pb-8')}>
        <p className={cn('border-t pt-5 text-xs text-muted-foreground', LINE)}>
          &copy; {year} semianalysis.com. {t.rights}
        </p>
      </div>
    </footer>
  );
}
