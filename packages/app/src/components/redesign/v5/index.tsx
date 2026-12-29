'use client';

import { ArrowRight, ArrowUpRight } from 'lucide-react';
import Image from 'next/image';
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

/** Variant 5, "Midnight": a centered, glowing hero under a floating pill nav, then bento tiles. */

const DISPLAY = 'font-(family-name:--font-uiv-display)';
const TILE =
  'rounded-3xl border border-border/25 bg-card/80 shadow-sm backdrop-blur transition-colors hover:border-brand/60';
const EYEBROW = 'text-xs font-semibold tracking-widest text-brand uppercase';

export function Header() {
  const { locale, homeHref, links } = useSiteNav();
  return (
    <header
      data-testid="header"
      data-uiv-chrome
      {...analyticsPlacement('header')}
      className="sticky top-0 z-50 mb-4 px-3 pt-3"
    >
      <div className="mx-auto flex h-14 max-w-6xl items-center gap-3 rounded-full border border-border/25 bg-card/75 pr-2 pl-5 shadow-lg backdrop-blur-xl">
        <BrandLink
          href={homeHref}
          className={cn(DISPLAY, 'flex min-h-11 shrink-0 items-center text-lg font-bold')}
        >
          Inference<span className="text-brand">X</span>
        </BrandLink>
        <nav
          className="mx-auto hidden items-center gap-0.5 min-[1120px]:flex"
          {...analyticsPlacement('header_desktop')}
        >
          {links.map((link) => (
            <NavItem
              key={link.href}
              link={link}
              className="rounded-full px-3.5 py-2 text-sm font-medium transition-colors"
              activeClassName="bg-foreground text-background"
              inactiveClassName="text-muted-foreground hover:bg-muted/50 hover:text-foreground"
            />
          ))}
        </nav>
        <HeaderTools className="ml-auto min-[1120px]:ml-0" />
        <MobileMenu
          links={links}
          locale={locale}
          className="min-[1120px]:hidden"
          buttonClassName="rounded-full"
          panelClassName="top-20 rounded-3xl"
          itemClassName="rounded-2xl"
        />
      </div>
    </header>
  );
}

export function Landing({ locale }: UivSlotProps) {
  const data = landingData(locale, 6);
  const [first, second, ...others] = data.results;
  return (
    <main className="relative isolate" data-testid="uiv-landing">
      <LandingPageAnalytics />
      <div className="container mx-auto flex flex-col gap-16 px-4 lg:gap-24 lg:px-8">
        <section
          className="flex flex-col items-center gap-7 pt-8 text-center lg:pt-16"
          {...analyticsPlacement('landing_hero')}
        >
          <div className="flex items-center gap-3 rounded-full border border-border/25 bg-card/70 py-1.5 pr-4 pl-2 backdrop-blur">
            <EndorserCircles data={data} ringClassName="size-7 ring-card" />
            <span className="text-left text-xs text-muted-foreground sm:text-sm">
              {data.about.endorsed}
            </span>
          </div>
          <h1
            className={cn(
              DISPLAY,
              'max-w-5xl bg-linear-to-br from-foreground via-foreground to-brand bg-clip-text text-4xl leading-tight font-bold text-balance text-transparent sm:text-6xl sm:leading-tight lg:text-7xl lg:leading-none lg:tracking-heading',
            )}
          >
            {data.about.title}
          </h1>
          <p className="max-w-3xl text-lg leading-8 text-muted-foreground">
            {data.hero.landingDescription}
          </p>
          <HeroActions
            data={data}
            className="justify-center"
            primaryClassName="inline-flex min-h-12 items-center gap-2 rounded-full bg-primary px-6 text-sm font-semibold text-primary-foreground shadow-lg shadow-primary/30 transition-transform hover:-translate-y-0.5"
            secondaryClassName="inline-flex min-h-12 items-center gap-2 rounded-full border border-border/40 bg-card/70 px-6 text-sm font-semibold backdrop-blur transition-colors hover:border-brand"
            primarySuffix={<ArrowRight aria-hidden className="size-4" />}
            secondarySuffix={<ArrowRight aria-hidden className="size-4" />}
          />
          <dl className="mt-4 grid w-full max-w-4xl gap-3 sm:grid-cols-3">
            {data.stats.map((stat) => (
              <div key={stat.label} className={cn(TILE, 'flex flex-col gap-1 px-6 py-6')}>
                <dd className={cn(DISPLAY, 'text-5xl font-bold tabular-nums')}>{stat.value}</dd>
                <dt className="text-sm text-muted-foreground">{stat.label}</dt>
              </div>
            ))}
          </dl>
        </section>

        <section className="flex flex-col gap-6" {...analyticsPlacement('landing_section')}>
          <div className="flex flex-col gap-2">
            <p className={EYEBROW}>01</p>
            <h2 className={cn(DISPLAY, 'text-3xl font-bold lg:text-4xl')}>{data.hero.title}</h2>
          </div>
          <ul className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
            {[first, second].map(
              (result, index) =>
                result && (
                  <li key={result.id} className="sm:col-span-1 lg:col-span-2">
                    <ResultLink
                      result={result}
                      className={cn(
                        TILE,
                        'dark group relative isolate flex h-full min-h-64 flex-col justify-end gap-2 overflow-hidden border-white/10 bg-[#0a0d1c] p-6 text-white',
                      )}
                    >
                      <Image
                        src={
                          index === 0 ? '/brand/social/agentx.jpg' : '/brand/social/hardware.jpg'
                        }
                        alt=""
                        fill
                        sizes="(min-width: 1024px) 50vw, 100vw"
                        className="-z-20 object-cover object-right opacity-70 transition-transform duration-500 group-hover:scale-105"
                      />
                      <span className="absolute inset-0 -z-10 bg-linear-to-t from-[#0a0d1c] via-[#0a0d1c]/70 to-transparent" />
                      <span className="flex items-center gap-3">
                        <VendorGlyph mark={result.mark} className="size-9 text-white" />
                        {result.isNew && (
                          <span className="rounded-full bg-primary px-2.5 py-0.5 text-xs font-semibold text-[#12122a]">
                            {data.hero.newModel}
                          </span>
                        )}
                      </span>
                      <span className={cn(DISPLAY, 'text-3xl font-bold')}>{result.title}</span>
                      <span className="text-sm text-white/75">{result.subtitle}</span>
                    </ResultLink>
                  </li>
                ),
            )}
            {others.map((result) => (
              <li key={result.id}>
                <ResultLink
                  result={result}
                  className={cn(TILE, 'group flex h-full flex-col gap-3 p-5')}
                >
                  <span className="flex items-center justify-between">
                    <VendorGlyph mark={result.mark} className="size-8 text-foreground" />
                    <ArrowUpRight
                      aria-hidden
                      className="size-4 text-muted-foreground group-hover:text-brand"
                    />
                  </span>
                  <span className={cn(DISPLAY, 'text-xl font-bold')}>{result.title}</span>
                  <span className="text-xs leading-5 text-muted-foreground">{result.subtitle}</span>
                </ResultLink>
              </li>
            ))}
          </ul>
          <ul className="flex flex-wrap gap-2">
            {data.models.map((model) => (
              <li key={model.slug}>
                <ModelLink
                  href={model.href}
                  slug={model.slug}
                  className="inline-flex min-h-11 items-center gap-2 rounded-full border border-border/25 bg-card/70 px-4 text-sm font-medium backdrop-blur transition-colors hover:border-brand"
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

        <section className="flex flex-col gap-6" {...analyticsPlacement('landing_section')}>
          <div className="flex items-end justify-between gap-4">
            <div className="flex flex-col gap-2">
              <p className={EYEBROW}>02</p>
              <h2 className={cn(DISPLAY, 'text-3xl font-bold lg:text-4xl')}>
                {data.newsLabels.title}
              </h2>
            </div>
            <LandingTrackedLink
              href={data.links.news}
              analyticsEvent="landing_news_all_clicked"
              className="inline-flex min-h-11 shrink-0 items-center gap-1 rounded-full border border-border/40 px-4 text-sm font-semibold transition-colors hover:border-brand"
            >
              {data.newsLabels.all}
              <ArrowRight aria-hidden className="size-4" />
            </LandingTrackedLink>
          </div>
          <ol className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
            {data.news.map((news) => (
              <li key={news.id}>
                <NewsLink news={news} className={cn(TILE, 'group flex h-full flex-col gap-4 p-5')}>
                  <span className="flex items-center gap-3">
                    <NewsMark news={news} className="rounded-xl" />
                    <span className="flex flex-col text-xs text-muted-foreground">
                      <span className="font-semibold text-brand">{news.tag}</span>
                      <time dateTime={news.isoDate}>{news.date}</time>
                    </span>
                  </span>
                  <span className={cn(DISPLAY, 'text-lg leading-6 font-bold')}>{news.title}</span>
                  <span className="line-clamp-3 text-sm leading-6 text-muted-foreground">
                    {news.summary}
                  </span>
                </NewsLink>
              </li>
            ))}
          </ol>
        </section>

        <section className="flex flex-col gap-6" {...analyticsPlacement('landing_section')}>
          <div className="flex flex-col gap-2">
            <p className={EYEBROW}>03</p>
            <h2 className={cn(DISPLAY, 'text-3xl font-bold lg:text-4xl')}>
              {data.supportersLabel}
            </h2>
          </div>
          <ul className="grid gap-3 lg:grid-cols-3">
            {data.quotes.slice(0, 3).map((quote) => (
              <li key={quote.name} className={cn(TILE, 'flex flex-col gap-5 p-6')}>
                <span className="flex size-10 items-center justify-center rounded-full bg-white p-2">
                  <img src={quote.logo} alt="" className="max-h-full w-auto filter-none!" />
                </span>
                <p className="text-base leading-7">“{quote.text}”</p>
                <p className="mt-auto text-sm">
                  <span className="font-semibold">{quote.name}</span>
                  <span className="block text-muted-foreground">{quote.title}</span>
                </p>
              </li>
            ))}
          </ul>
          <Link
            href={data.links.quotes}
            className="inline-flex min-h-11 items-center gap-1 self-start text-sm font-semibold text-brand hover:underline"
          >
            {data.supportersLabel}
            <ArrowRight aria-hidden className="size-4" />
          </Link>
        </section>
      </div>
    </main>
  );
}

export function Band({ locale }: UivSlotProps) {
  const data = landingData(locale, 0);
  return (
    <section
      data-testid="uiv-band"
      className="relative isolate container mx-auto mb-5 px-4 lg:px-8"
    >
      <div
        className={cn(
          TILE,
          'flex flex-col gap-3 px-5 py-3 hover:border-border/25 lg:flex-row lg:items-center lg:justify-between',
        )}
      >
        <div className="flex items-center gap-3">
          <EndorserCircles data={data} ringClassName="size-7 ring-card" />
          <p className="text-xs leading-5 text-muted-foreground">{data.about.endorsed}</p>
        </div>
        <dl className="flex flex-wrap gap-x-6 gap-y-1 text-sm lg:shrink-0">
          {data.stats.map((stat) => (
            <div key={stat.label} className="flex items-baseline gap-1.5">
              <dd className={cn(DISPLAY, 'text-lg font-bold text-brand tabular-nums')}>
                {stat.value}
              </dd>
              <dt className="text-xs text-muted-foreground">{stat.label}</dt>
            </div>
          ))}
        </dl>
      </div>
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
      className="mt-20 px-3 pb-3"
    >
      <div className="relative isolate container mx-auto overflow-hidden rounded-3xl border border-border/25 bg-card/80 px-6 py-10 lg:px-10">
        <div className="flex flex-col gap-6 lg:flex-row lg:items-end lg:justify-between">
          <div className="flex max-w-xl flex-col gap-3">
            <Link
              href={locale === 'zh' ? '/zh' : '/'}
              prefetch={false}
              className={cn(DISPLAY, 'text-3xl font-bold')}
            >
              Inference<span className="text-brand">X</span>
            </Link>
            <p className="text-sm leading-6 text-muted-foreground">{t.description}</p>
          </div>
          <FooterSocial />
        </div>
        <div className="mt-10 grid grid-cols-2 gap-x-8 gap-y-8 border-t border-border/25 pt-8 sm:grid-cols-3 xl:grid-cols-5">
          {groups.map((group) => (
            <div key={group.id} className="flex min-w-0 flex-col">
              <h2 className={cn(EYEBROW, 'mb-2')}>{group.heading}</h2>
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
        <p className="mt-8 text-xs text-muted-foreground">
          &copy; {year} semianalysis.com. {t.rights}
        </p>
      </div>
    </footer>
  );
}
