'use client';

import { ArrowRight, ArrowUpRight } from 'lucide-react';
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
  ResultLink,
  VendorGlyph,
} from '../shared/parts';
import type { UivSlotProps } from '../registry';

/** Variant 7, "Poster": heavy type, flat colour blocks, thick outlines and hard shadows. */

const DISPLAY = 'font-(family-name:--font-uiv-poster)';
const BOX = 'border-2 border-(--uiv-line) shadow-[5px_5px_0_0_var(--uiv-line)]';
const LIFT =
  'transition-transform hover:-translate-x-0.5 hover:-translate-y-0.5 hover:shadow-[7px_7px_0_0_var(--uiv-line)]';
const HEADING = cn(
  DISPLAY,
  'text-3xl leading-none font-black wrap-break-word uppercase sm:text-4xl lg:text-6xl',
);
/** Flat blocks keep black ink in both themes, so each one sets its own text colour. */
const BLOCKS = ['bg-[#f7b041]', 'bg-[#7cc4f0]', 'bg-[#ff8f6b]', 'bg-[#b8e07a]'] as const;

export function Header() {
  const { locale, homeHref, links } = useSiteNav();
  return (
    <header
      data-testid="header"
      data-uiv-chrome
      {...analyticsPlacement('header')}
      className="sticky top-0 z-50 mb-6 border-b-2 border-(--uiv-line) bg-background"
    >
      <div className="container mx-auto flex h-16 items-center gap-2 px-4 sm:gap-4 lg:px-8">
        <BrandLink
          href={homeHref}
          className={cn(
            DISPLAY,
            'flex min-h-11 shrink-0 items-center bg-[#f7b041] px-2 text-lg font-black text-[#111111] uppercase sm:px-3 sm:text-xl',
          )}
        />
        <nav
          className="hidden items-center gap-1 min-[1120px]:flex"
          {...analyticsPlacement('header_desktop')}
        >
          {links.map((link) => (
            <NavItem
              key={link.href}
              link={link}
              className={cn(
                DISPLAY,
                'border-2 px-3 py-1.5 text-sm font-extrabold uppercase transition-colors',
              )}
              activeClassName="border-(--uiv-line) bg-foreground text-background"
              inactiveClassName="border-transparent hover:border-(--uiv-line)"
            />
          ))}
        </nav>
        <HeaderTools className="ml-auto" />
        <MobileMenu
          links={links}
          locale={locale}
          className="min-[1120px]:hidden"
          buttonClassName="rounded-none border-2 border-(--uiv-line)"
          panelClassName="rounded-none border-2 border-(--uiv-line)"
          itemClassName={cn(DISPLAY, 'rounded-none font-extrabold uppercase')}
        />
      </div>
    </header>
  );
}

export function Landing({ locale }: UivSlotProps) {
  const data = landingData(locale, 5);
  const quote = data.quotes[0];
  return (
    <main className="relative overflow-x-clip" data-testid="uiv-landing">
      <LandingPageAnalytics />
      <div className="container mx-auto flex flex-col gap-12 px-4 lg:gap-16 lg:px-8">
        <section className="grid gap-5 lg:grid-cols-12" {...analyticsPlacement('landing_hero')}>
          <div
            className={cn(
              BOX,
              'flex min-w-0 flex-col justify-between gap-8 bg-[#f7b041] p-5 text-[#111111] sm:p-6 lg:col-span-8 lg:p-10',
            )}
          >
            <h1
              className={cn(
                DISPLAY,
                'text-3xl leading-none font-black text-balance wrap-break-word uppercase sm:text-6xl lg:text-7xl',
              )}
            >
              {data.about.title}
            </h1>
            <div className="flex flex-col gap-6">
              <p className="max-w-2xl text-lg leading-8 font-medium">
                {data.hero.landingDescription}
              </p>
              <HeroActions
                data={data}
                primaryClassName={cn(
                  DISPLAY,
                  'inline-flex min-h-12 items-center gap-2 border-2 border-[#111111] bg-[#111111] px-5 text-sm font-extrabold text-white uppercase shadow-[4px_4px_0_0_#ffffff] transition-transform hover:-translate-y-0.5',
                )}
                secondaryClassName={cn(
                  DISPLAY,
                  'inline-flex min-h-12 items-center gap-2 border-2 border-[#111111] bg-white px-5 text-sm font-extrabold text-[#111111] uppercase shadow-[4px_4px_0_0_#111111] transition-transform hover:-translate-y-0.5',
                )}
                primarySuffix={<ArrowRight aria-hidden className="size-4" />}
                secondarySuffix={<ArrowRight aria-hidden className="size-4" />}
              />
            </div>
          </div>
          <dl className="grid gap-5 sm:grid-cols-3 lg:col-span-4 lg:grid-cols-1">
            {data.stats.map((stat, index) => (
              <div
                key={stat.label}
                className={cn(
                  BOX,
                  'flex flex-col justify-center gap-1 p-5 text-[#111111]',
                  BLOCKS[index + 1],
                )}
              >
                <dd className={cn(DISPLAY, 'text-6xl leading-none font-black tabular-nums')}>
                  {stat.value}
                </dd>
                <dt className={cn(DISPLAY, 'text-sm font-extrabold uppercase')}>{stat.label}</dt>
              </div>
            ))}
          </dl>
        </section>

        <section
          className={cn(
            BOX,
            'flex flex-col gap-3 bg-card p-5 sm:flex-row sm:items-center sm:gap-5',
          )}
          {...analyticsPlacement('landing_section')}
        >
          <EndorserCircles
            data={data}
            className="-space-x-0 gap-2"
            ringClassName="size-11 rounded-none p-2 ring-0 border-2 border-[#111111]"
          />
          <p className="text-base leading-7 font-semibold">{data.about.endorsed}</p>
        </section>

        <section className="flex flex-col gap-6" {...analyticsPlacement('landing_section')}>
          <h2 className={HEADING}>{data.hero.title}</h2>
          <ul className="grid gap-5 sm:grid-cols-2 lg:grid-cols-3">
            {data.results.map((result) => (
              <li key={result.id}>
                <ResultLink
                  result={result}
                  className={cn(BOX, LIFT, 'flex h-full flex-col gap-4 bg-card p-5')}
                >
                  <span className="flex items-center justify-between">
                    <VendorGlyph mark={result.mark} className="size-10 text-foreground" />
                    {result.isNew && (
                      <span
                        className={cn(
                          DISPLAY,
                          'border-2 border-[#111111] bg-[#f7b041] px-2 py-0.5 text-xs font-extrabold text-[#111111] uppercase',
                        )}
                      >
                        {data.hero.newModel}
                      </span>
                    )}
                  </span>
                  <span className={cn(DISPLAY, 'text-2xl leading-tight font-black uppercase')}>
                    {result.title}
                  </span>
                  <span className="text-sm text-muted-foreground">{result.subtitle}</span>
                  <span
                    className={cn(
                      DISPLAY,
                      'mt-auto inline-flex items-center gap-1 text-sm font-extrabold uppercase',
                    )}
                  >
                    {data.hero.modelAction}
                    <ArrowRight aria-hidden className="size-4" />
                  </span>
                </ResultLink>
              </li>
            ))}
          </ul>
        </section>

        <section className="flex flex-col gap-6" {...analyticsPlacement('landing_section')}>
          <h2 className={HEADING}>{data.hero.ledgerTitle}</h2>
          <ul className="flex flex-wrap gap-3">
            {data.models.map((model) => (
              <li key={model.slug}>
                <ModelLink
                  href={model.href}
                  slug={model.slug}
                  className={cn(
                    DISPLAY,
                    'inline-flex min-h-12 items-center gap-2 border-2 border-(--uiv-line) bg-card px-4 text-base font-extrabold transition-colors hover:bg-[#f7b041] hover:text-[#111111]',
                  )}
                >
                  {model.title}
                  <ArrowUpRight aria-hidden className="size-4" />
                </ModelLink>
              </li>
            ))}
          </ul>
        </section>

        <section className="grid gap-5 lg:grid-cols-12" {...analyticsPlacement('landing_section')}>
          <div className="flex flex-col gap-6 lg:col-span-7">
            <h2 className={HEADING}>{data.newsLabels.title}</h2>
            <ol className={cn(BOX, 'divide-y-2 divide-(--uiv-line) bg-card')}>
              {data.news.map((news, index) => (
                <li key={news.id}>
                  <NewsLink
                    news={news}
                    className="group flex items-start gap-4 p-4 transition-colors hover:bg-[#f7b041] hover:text-[#111111]"
                  >
                    <span className={cn(DISPLAY, 'w-10 shrink-0 text-3xl leading-none font-black')}>
                      {String(index + 1).padStart(2, '0')}
                    </span>
                    <span className="min-w-0 grow">
                      <span className="block text-base leading-6 font-bold">{news.title}</span>
                      <span className="block text-xs font-semibold uppercase opacity-70">
                        {news.tag} · <time dateTime={news.isoDate}>{news.shortDate}</time>
                      </span>
                    </span>
                  </NewsLink>
                </li>
              ))}
            </ol>
            <LandingTrackedLink
              href={data.links.news}
              analyticsEvent="landing_news_all_clicked"
              className={cn(
                DISPLAY,
                BOX,
                LIFT,
                'inline-flex min-h-12 items-center gap-2 self-start bg-foreground px-5 text-sm font-extrabold text-background uppercase',
              )}
            >
              {data.newsLabels.all}
              <ArrowRight aria-hidden className="size-4" />
            </LandingTrackedLink>
          </div>
          {quote && (
            <figure
              className={cn(
                BOX,
                'flex flex-col justify-between gap-6 bg-[#7cc4f0] p-6 text-[#111111] lg:col-span-5 lg:p-8',
              )}
            >
              <blockquote className="text-xl leading-8 font-bold">“{quote.text}”</blockquote>
              <figcaption className="flex flex-col gap-4">
                <span className="flex items-center gap-3">
                  <span className="flex size-11 shrink-0 items-center justify-center border-2 border-[#111111] bg-white p-2">
                    <img src={quote.logo} alt="" className="max-h-full w-auto filter-none!" />
                  </span>
                  <span className="text-sm">
                    <span className={cn(DISPLAY, 'block font-extrabold uppercase')}>
                      {quote.name}
                    </span>
                    <span className="block font-medium">{quote.title}</span>
                  </span>
                </span>
                <Link
                  href={data.links.quotes}
                  className={cn(
                    DISPLAY,
                    'inline-flex min-h-11 items-center gap-1 self-start text-sm font-extrabold uppercase underline underline-offset-4',
                  )}
                >
                  {data.supportersLabel}
                  <ArrowRight aria-hidden className="size-4" />
                </Link>
              </figcaption>
            </figure>
          )}
        </section>
      </div>
    </main>
  );
}

export function Band({ locale }: UivSlotProps) {
  const data = landingData(locale, 0);
  return (
    <section data-testid="uiv-band" className="container mx-auto mb-6 px-4 lg:px-8">
      <dl className="grid grid-cols-3 border-2 border-(--uiv-line)">
        {data.stats.map((stat, index) => (
          <div
            key={stat.label}
            className={cn(
              'flex flex-col gap-0.5 border-l-2 border-[#111111] px-3 py-2 text-[#111111] first:border-l-0 sm:flex-row sm:items-baseline sm:gap-3 sm:px-5',
              BLOCKS[index],
            )}
          >
            <dd
              className={cn(DISPLAY, 'text-2xl leading-none font-black tabular-nums sm:text-3xl')}
            >
              {stat.value}
            </dd>
            <dt className={cn(DISPLAY, 'text-xs font-extrabold uppercase')}>{stat.label}</dt>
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
      className="dark mt-20 border-t-2 border-(--uiv-line) bg-[#111111] text-white"
    >
      <div className="container mx-auto flex flex-col gap-10 px-4 py-12 lg:px-8">
        <div className="flex flex-col gap-6 lg:flex-row lg:items-end lg:justify-between">
          <div className="flex max-w-2xl flex-col gap-4">
            <Link
              href={locale === 'zh' ? '/zh' : '/'}
              prefetch={false}
              className={cn(
                DISPLAY,
                'self-start text-5xl leading-none font-black text-[#f7b041] uppercase lg:text-7xl',
              )}
            >
              InferenceX
            </Link>
            <p className="text-base leading-7 text-white/80">{t.description}</p>
          </div>
          <FooterSocial />
        </div>
        <div className="grid grid-cols-2 gap-x-8 gap-y-8 border-t-2 border-white/25 pt-8 sm:grid-cols-3 xl:grid-cols-5">
          {groups.map((group) => (
            <div key={group.id} className="flex min-w-0 flex-col">
              <h2 className={cn(DISPLAY, 'mb-2 text-base font-black text-[#f7b041] uppercase')}>
                {group.heading}
              </h2>
              {group.links.map((link) => (
                <FooterLink key={link.id} link={link} className="text-white/75 hover:text-white" />
              ))}
            </div>
          ))}
        </div>
        <p className="text-xs text-white/60">
          &copy; {year} semianalysis.com. {t.rights}
        </p>
      </div>
    </footer>
  );
}
