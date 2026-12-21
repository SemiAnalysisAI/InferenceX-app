'use client';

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
import { HeroActions, ModelLink, NewsLink, ResultLink, VendorGlyph } from '../shared/parts';
import type { UivSlotProps } from '../registry';

/** Variant 3, "Terminal": a dense monospace data terminal. Panels, tables, a status line. */

const PANEL = 'border border-border/50 bg-card';
const PANEL_HEAD =
  'flex items-center justify-between gap-3 border-b border-border/50 bg-muted/40 px-3 py-2 text-xs font-semibold text-muted-foreground uppercase';
const ROW = 'group flex items-center gap-3 px-3 py-2.5 transition-colors hover:bg-primary/10';

function PanelHead({ index, title, meta }: { index: string; title: string; meta?: string }) {
  return (
    <div className={PANEL_HEAD}>
      <h2 className="flex min-w-0 items-center gap-2 text-xs font-semibold">
        <span className="text-primary">{index}</span>
        <span className="truncate text-foreground">{title}</span>
      </h2>
      {meta && <span className="shrink-0 tabular-nums">{meta}</span>}
    </div>
  );
}

export function Header() {
  const { locale, homeHref, links } = useSiteNav();
  return (
    <header
      data-testid="header"
      data-uiv-chrome
      {...analyticsPlacement('header')}
      className="sticky top-0 z-50 mb-4 border-b border-border/50 bg-background"
    >
      <div className="container mx-auto flex h-12 items-center gap-3 px-4 lg:px-8">
        <BrandLink
          href={homeHref}
          className="flex min-h-11 shrink-0 items-center gap-2 text-sm font-bold"
        >
          <span aria-hidden className="size-2 bg-primary" />
          InferenceX
        </BrandLink>
        <nav
          className="ml-3 hidden items-stretch self-stretch min-[1120px]:flex"
          {...analyticsPlacement('header_desktop')}
        >
          {links.map((link, index) => (
            <NavItem
              key={link.href}
              link={link}
              className="flex items-center gap-1.5 border-l border-border/50 px-3.5 text-xs font-semibold uppercase transition-colors last:border-r"
              activeClassName="bg-primary text-primary-foreground"
              inactiveClassName="text-muted-foreground hover:bg-muted/50 hover:text-foreground"
            >
              <span aria-hidden className="tabular-nums opacity-60">
                {index + 1}
              </span>
              {link.label}
            </NavItem>
          ))}
        </nav>
        <HeaderTools className="ml-auto" />
        <MobileMenu
          links={links}
          locale={locale}
          className="min-[1120px]:hidden"
          panelClassName="rounded-none"
          itemClassName="rounded-none text-sm uppercase"
        />
      </div>
    </header>
  );
}

export function Landing({ locale }: UivSlotProps) {
  const data = landingData(locale, 10);
  return (
    <main className="relative" data-testid="uiv-landing">
      <LandingPageAnalytics />
      <div className="container mx-auto flex flex-col gap-4 px-4 lg:px-8">
        <section
          className={cn(PANEL, 'grid lg:grid-cols-12')}
          {...analyticsPlacement('landing_hero')}
        >
          <div className="flex flex-col gap-5 p-5 lg:col-span-7 lg:p-8">
            <p className="flex items-center gap-2 text-xs font-semibold text-muted-foreground uppercase">
              <span aria-hidden className="size-2 animate-pulse rounded-full bg-emerald-500" />
              {data.hero.title}
            </p>
            <h1 className="text-3xl leading-tight font-bold text-balance lg:text-5xl lg:leading-tight">
              <span aria-hidden className="text-primary">
                &gt;{' '}
              </span>
              {data.about.title}
            </h1>
            <p className="max-w-2xl text-sm leading-7 text-muted-foreground">
              {data.hero.landingDescription}
            </p>
            <HeroActions
              data={data}
              primaryClassName="inline-flex min-h-11 items-center gap-2 bg-primary px-4 text-sm font-bold text-primary-foreground transition-opacity hover:opacity-90"
              secondaryClassName="inline-flex min-h-11 items-center gap-2 border border-foreground/60 px-4 text-sm font-bold transition-colors hover:bg-foreground hover:text-background"
              primarySuffix={<span aria-hidden>-&gt;</span>}
              secondarySuffix={<span aria-hidden>-&gt;</span>}
            />
          </div>
          <dl className="grid grid-cols-3 border-t border-border/50 lg:col-span-5 lg:grid-cols-1 lg:border-t-0 lg:border-l">
            {data.stats.map((stat) => (
              <div
                key={stat.label}
                className="flex flex-col justify-center gap-1 border-l border-border/50 px-3 py-4 first:border-l-0 lg:flex-row lg:items-baseline lg:justify-between lg:gap-4 lg:border-t lg:border-l-0 lg:px-6 lg:first:border-t-0"
              >
                <dt className="order-2 text-xs text-muted-foreground lg:order-1 lg:uppercase">
                  {stat.label}
                </dt>
                <dd className="order-1 text-2xl font-bold text-primary tabular-nums lg:order-2 lg:text-5xl">
                  {stat.value}
                </dd>
              </div>
            ))}
          </dl>
        </section>

        <div className="grid gap-4 lg:grid-cols-12">
          <section
            className={cn(PANEL, 'lg:col-span-7')}
            {...analyticsPlacement('landing_section')}
          >
            <PanelHead
              index="01"
              title={data.hero.title}
              meta={String(data.results.length).padStart(2, '0')}
            />
            <ul className="divide-y divide-border/30">
              {data.results.map((result) => (
                <li key={result.id}>
                  <ResultLink result={result} className={ROW}>
                    <VendorGlyph mark={result.mark} className="size-6 text-foreground" />
                    <span className="min-w-0 grow sm:flex sm:items-baseline sm:gap-4">
                      <span className="block text-sm font-bold sm:w-52 sm:shrink-0">
                        {result.title}
                      </span>
                      <span className="block truncate text-xs text-muted-foreground">
                        {result.subtitle}
                      </span>
                    </span>
                    <span
                      aria-hidden
                      className="shrink-0 text-xs font-bold text-primary opacity-0 group-hover:opacity-100"
                    >
                      -&gt;
                    </span>
                  </ResultLink>
                </li>
              ))}
            </ul>
            <PanelHead
              index="02"
              title={data.hero.ledgerTitle}
              meta={String(data.models.length).padStart(2, '0')}
            />
            <ul className="grid divide-y divide-border/30 sm:grid-cols-2 sm:divide-y-0">
              {data.models.map((model) => (
                <li key={model.slug} className="sm:border-b sm:border-border/30 sm:odd:border-r">
                  <ModelLink href={model.href} slug={model.slug} className={ROW}>
                    {model.logo && (
                      <img src={model.logo} alt="" className="size-5 shrink-0 object-contain" />
                    )}
                    <span className="min-w-0 grow">
                      <span className="block truncate text-sm font-bold">{model.title}</span>
                      <span className="block truncate text-xs text-muted-foreground">
                        {model.subtitle}
                      </span>
                    </span>
                  </ModelLink>
                </li>
              ))}
            </ul>
          </section>

          <section
            className={cn(PANEL, 'flex flex-col lg:col-span-5')}
            {...analyticsPlacement('landing_section')}
          >
            <PanelHead index="03" title={data.newsLabels.title} />
            <ol className="grow divide-y divide-border/30">
              {data.news.map((news) => (
                <li key={news.id}>
                  <NewsLink news={news} className={cn(ROW, 'items-start')}>
                    <time
                      dateTime={news.isoDate}
                      className="w-20 shrink-0 pt-0.5 text-xs text-primary tabular-nums"
                    >
                      {news.isoDate.slice(5)}
                    </time>
                    <span className="min-w-0 grow">
                      <span className="block text-sm leading-5 font-semibold">{news.title}</span>
                      <span className="block text-xs text-muted-foreground uppercase">
                        {news.tag}
                      </span>
                    </span>
                  </NewsLink>
                </li>
              ))}
            </ol>
            <LandingTrackedLink
              href={data.links.news}
              analyticsEvent="landing_news_all_clicked"
              className="flex min-h-11 items-center justify-between border-t border-border/50 px-3 text-xs font-bold uppercase transition-colors hover:bg-primary hover:text-primary-foreground"
            >
              {data.newsLabels.all}
              <span aria-hidden>-&gt;</span>
            </LandingTrackedLink>
          </section>
        </div>

        <section className={PANEL} {...analyticsPlacement('landing_section')}>
          <PanelHead index="04" title={data.supportersLabel} />
          <ul className="grid divide-y divide-border/30 lg:grid-cols-3 lg:divide-x lg:divide-y-0">
            {data.quotes.slice(0, 3).map((quote) => (
              <li key={quote.name} className="flex flex-col gap-3 p-4">
                <p className="line-clamp-6 text-sm leading-6">“{quote.text}”</p>
                <p className="mt-auto flex items-center gap-2 text-xs text-muted-foreground">
                  <span className="flex size-6 shrink-0 items-center justify-center bg-white p-1">
                    <img src={quote.logo} alt="" className="max-h-full w-auto filter-none!" />
                  </span>
                  <span>
                    <span className="font-bold text-foreground">{quote.name}</span> · {quote.title}
                  </span>
                </p>
              </li>
            ))}
          </ul>
        </section>
      </div>
    </main>
  );
}

export function Band({ locale }: UivSlotProps) {
  const data = landingData(locale, 3);
  return (
    <section data-testid="uiv-band" className="container mx-auto mb-4 px-4 lg:px-8">
      <div className={cn(PANEL, 'flex flex-wrap items-center gap-x-6 gap-y-1 px-3 py-2 text-xs')}>
        <span className="flex items-center gap-2 font-bold uppercase">
          <span aria-hidden className="size-2 animate-pulse rounded-full bg-emerald-500" />
          {data.hero.title}
        </span>
        {data.stats.map((stat) => (
          <span key={stat.label} className="text-muted-foreground">
            <span className="font-bold text-primary tabular-nums">{stat.value}</span> {stat.label}
          </span>
        ))}
        {data.news[0] && (
          <Link
            href={data.news[0].href}
            prefetch={false}
            className="hidden min-w-0 grow truncate text-right hover:text-primary xl:block"
          >
            <span className="text-primary tabular-nums">{data.news[0].isoDate.slice(5)}</span>{' '}
            {data.news[0].title}
          </Link>
        )}
      </div>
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
      className="mt-12 border-t border-border/50 bg-card"
    >
      <div className="container mx-auto px-4 lg:px-8">
        <div className="grid grid-cols-2 border-x border-border/50 sm:grid-cols-3 xl:grid-cols-5">
          {groups.map((group, index) => (
            <div
              key={group.id}
              className="flex min-w-0 flex-col border-b border-border/50 p-4 xl:border-r xl:last:border-r-0"
            >
              <h2 className="mb-2 flex gap-2 text-xs font-bold uppercase">
                <span className="text-primary tabular-nums">
                  {String(index + 1).padStart(2, '0')}
                </span>
                {group.heading}
              </h2>
              {group.links.map((link) => (
                <FooterLink
                  key={link.id}
                  link={link}
                  className="text-xs text-muted-foreground hover:text-primary"
                />
              ))}
            </div>
          ))}
        </div>
        <div className="flex flex-col gap-4 py-5 lg:flex-row lg:items-center lg:justify-between">
          <p className="max-w-3xl text-xs leading-5 text-muted-foreground">{t.description}</p>
          <FooterSocial />
        </div>
        <p className="border-t border-border/50 py-3 text-xs text-muted-foreground">
          &copy; {year} semianalysis.com. {t.rights}
        </p>
      </div>
    </footer>
  );
}
