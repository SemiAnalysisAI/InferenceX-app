'use client';

import { ArrowRight, ArrowUpRight } from 'lucide-react';
import Image from 'next/image';
import Link from 'next/link';

import { LandingPageAnalytics, LandingTrackedLink } from '@/components/landing/landing-analytics';
import { NewsAboutStars } from '@/components/news/news-about-stars';
import { SupporterMarquee } from '@/components/quotes/supporter-marquee';
import { orgAnchorId } from '@/components/quotes/quotes-data';
import { SupporterLink } from '@/components/landing/supporters-strip';
import { NewBadge } from '@/components/ui/new-badge';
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

/** Variant 1, "Banner": the news banner's dark image hero carried across the whole site. */

const INK = 'bg-[#0b1014]';
const BAND_IMAGE = {
  dashboard: '/brand/social/inference.jpg',
  news: '/brand/social/research.jpg',
  about: '/brand/social/home.jpg',
} as const;

export function Header() {
  const { locale, homeHref, links } = useSiteNav();
  return (
    <header
      data-testid="header"
      data-uiv-chrome
      {...analyticsPlacement('header')}
      className={cn('dark sticky top-0 z-50 border-b border-white/10 text-white', INK)}
    >
      <div className="container mx-auto flex h-16 items-center gap-4 px-4 lg:px-8">
        <BrandLink href={homeHref} className="flex min-h-11 shrink-0 items-center gap-3">
          <span className="text-xl font-semibold tracking-tight">
            Inference<span className="text-primary">X</span>
          </span>
          <span className="hidden items-center gap-2 text-xs text-white/60 sm:flex">
            {locale === 'zh' ? '来自' : 'by'}
            <Image
              src="/brand/logo-white.png"
              alt={locale === 'zh' ? 'SemiAnalysis 标志' : 'SemiAnalysis logo'}
              width={104}
              height={31}
              className="h-auto w-24"
            />
          </span>
        </BrandLink>
        <nav
          className="ml-4 hidden items-center gap-1 min-[1120px]:flex"
          {...analyticsPlacement('header_desktop')}
        >
          {links.map((link) => (
            <NavItem
              key={link.href}
              link={link}
              className="rounded-full px-3.5 py-1.5 text-sm font-medium transition-colors"
              activeClassName="bg-white text-[#0b1014]"
              inactiveClassName="text-white/75 hover:bg-white/10 hover:text-white"
            />
          ))}
        </nav>
        <HeaderTools className="ml-auto" />
        <MobileMenu links={links} locale={locale} className="min-[1120px]:hidden" />
      </div>
    </header>
  );
}

export function Landing({ locale }: UivSlotProps) {
  const data = landingData(locale, 6);
  const [lead, ...rest] = data.news;
  const quote = data.quotes[0];
  return (
    <main className="relative -mt-px" data-testid="uiv-landing">
      <LandingPageAnalytics />
      <section
        className={cn('dark relative isolate overflow-hidden text-white', INK)}
        {...analyticsPlacement('landing_hero')}
      >
        <img
          src="/brand/social/home.jpg"
          alt=""
          width={1200}
          height={630}
          className="absolute inset-y-0 right-0 -z-10 h-full w-full object-cover object-right opacity-45 lg:w-3/4 lg:opacity-100"
        />
        <div className="absolute inset-0 -z-10 bg-gradient-to-r from-[#0b1014] via-[#0b1014]/85 to-transparent" />
        <div className="container mx-auto px-4 py-14 lg:px-8 lg:py-24">
          <div className="flex max-w-3xl flex-col gap-6">
            <h1 className="text-4xl font-semibold tracking-tight text-balance sm:text-5xl lg:text-6xl lg:tracking-heading">
              {data.about.title}
            </h1>
            <p className="max-w-2xl text-base leading-7 text-white/85 lg:text-lg lg:leading-8">
              {data.hero.landingDescription}
            </p>
            <dl className="grid max-w-2xl grid-cols-3 gap-4 border-y border-white/15 py-5">
              {data.stats.map((stat) => (
                <div key={stat.label} className="flex flex-col gap-1">
                  <dt className="order-2 text-xs leading-5 text-white/70 sm:text-sm">
                    {stat.label}
                  </dt>
                  <dd className="text-3xl font-semibold tabular-nums sm:text-4xl">{stat.value}</dd>
                </div>
              ))}
            </dl>
            <div className="flex items-center gap-3">
              <EndorserCircles data={data} ringClassName="ring-[#0b1014]" />
              <p className="max-w-md text-sm leading-6 text-white/85">{data.about.endorsed}</p>
            </div>
            <HeroActions
              data={data}
              primaryClassName="group inline-flex min-h-12 items-center justify-center gap-2 rounded-full bg-primary px-6 font-semibold text-[#0b1014] transition-colors hover:bg-primary/90 max-sm:w-full"
              secondaryClassName="group inline-flex min-h-12 items-center justify-center gap-2 rounded-full border border-white/35 px-6 font-semibold text-white transition-colors hover:bg-white/10 max-sm:w-full"
              primarySuffix={<ArrowRight aria-hidden className="size-4" />}
              secondarySuffix={<ArrowRight aria-hidden className="size-4" />}
            />
          </div>
        </div>
      </section>

      <section
        className="border-b border-border/20 bg-card"
        {...analyticsPlacement('landing_section')}
      >
        <div className="container mx-auto flex items-center gap-4 px-4 py-2 lg:px-8">
          <Link
            href={data.links.quotes}
            prefetch={false}
            className="hidden shrink-0 items-center gap-1 text-sm font-medium text-muted-foreground hover:text-foreground sm:inline-flex"
          >
            {data.supportersLabel}
            <ArrowUpRight aria-hidden className="size-3.5" />
          </Link>
          <SupporterMarquee
            renderLink={(org, label, logo, copy) => (
              <SupporterLink
                href={`${data.links.quotes}#${orgAnchorId(org)}`}
                label={label}
                copy={copy}
              >
                {logo}
              </SupporterLink>
            )}
          />
        </div>
      </section>

      <div className="container mx-auto flex flex-col gap-16 px-4 py-12 lg:px-8 lg:py-16">
        <section className="flex flex-col gap-6" {...analyticsPlacement('landing_section')}>
          <h2 className="text-2xl font-semibold tracking-tight sm:text-3xl">{data.hero.title}</h2>
          <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
            {data.results.map((result) => (
              <ResultLink
                key={result.id}
                result={result}
                className="group flex flex-col gap-5 rounded-2xl border border-border/20 bg-card p-6 shadow-sm transition-all hover:-translate-y-0.5 hover:border-brand/50 hover:shadow-lg"
              >
                <span className="flex items-center justify-between">
                  <VendorGlyph mark={result.mark} className="size-10 text-foreground" />
                  {result.isNew && <NewBadge>{data.hero.newModel}</NewBadge>}
                </span>
                <span className="flex flex-col gap-1">
                  <span className="text-xl font-semibold tracking-tight">{result.title}</span>
                  <span className="text-sm text-muted-foreground">{result.subtitle}</span>
                </span>
                <span className="mt-auto inline-flex items-center gap-1.5 text-sm font-semibold text-brand">
                  {data.hero.modelAction}
                  <ArrowRight
                    aria-hidden
                    className="size-4 transition-transform group-hover:translate-x-0.5"
                  />
                </span>
              </ResultLink>
            ))}
          </div>
        </section>

        <section className="flex flex-col gap-6" {...analyticsPlacement('landing_section')}>
          <h2 className="text-2xl font-semibold tracking-tight sm:text-3xl">
            {data.hero.ledgerTitle}
          </h2>
          <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
            {data.models.map((model) => (
              <ModelLink
                key={model.slug}
                href={model.href}
                slug={model.slug}
                className="group flex items-center gap-3 rounded-xl border border-border/20 bg-card px-4 py-3 transition-colors hover:border-brand/50"
              >
                {model.logo && (
                  <img
                    src={model.logo}
                    alt=""
                    width={32}
                    height={32}
                    loading="lazy"
                    className="size-8 shrink-0 object-contain"
                  />
                )}
                <span className="flex min-w-0 flex-col">
                  <span className="truncate font-medium">{model.title}</span>
                  <span className="truncate text-xs text-muted-foreground">{model.subtitle}</span>
                </span>
                <ArrowRight
                  aria-hidden
                  className="ml-auto size-4 shrink-0 text-muted-foreground group-hover:text-brand"
                />
              </ModelLink>
            ))}
          </div>
        </section>

        <section className="flex flex-col gap-6" {...analyticsPlacement('landing_section')}>
          <div className="flex items-end justify-between gap-4">
            <h2 className="text-2xl font-semibold tracking-tight sm:text-3xl">
              {data.newsLabels.title}
            </h2>
            <LandingTrackedLink
              href={data.links.news}
              analyticsEvent="landing_news_all_clicked"
              className="inline-flex min-h-11 items-center gap-1 text-sm font-semibold text-brand hover:underline"
            >
              {data.newsLabels.all}
              <ArrowRight aria-hidden className="size-4" />
            </LandingTrackedLink>
          </div>
          <div className="grid gap-4 lg:grid-cols-[minmax(0,1fr)_minmax(0,1fr)]">
            {lead && (
              <NewsLink
                news={lead}
                className={cn(
                  'dark group relative isolate flex min-h-80 flex-col justify-end overflow-hidden rounded-2xl p-6 text-white lg:p-8',
                  INK,
                )}
              >
                <img
                  src="/brand/social/research.jpg"
                  alt=""
                  loading="lazy"
                  className="absolute inset-0 -z-10 h-full w-full object-cover object-right opacity-70"
                />
                <span className="absolute inset-0 -z-10 bg-gradient-to-t from-[#0b1014] via-[#0b1014]/70 to-transparent" />
                <span className="mb-3 flex items-center gap-2 text-sm text-white/80">
                  <NewsMark news={lead} className="size-7 [&>img]:size-5" />
                  {lead.tag} · <time dateTime={lead.isoDate}>{lead.date}</time>
                </span>
                <span className="text-2xl font-semibold tracking-tight text-balance group-hover:underline">
                  {lead.title}
                </span>
                <span className="mt-2 line-clamp-3 text-sm leading-6 text-white/80">
                  {lead.summary}
                </span>
              </NewsLink>
            )}
            <ol className="flex flex-col divide-y divide-border/20 rounded-2xl border border-border/20 bg-card">
              {rest.map((news) => (
                <li key={news.id} className="grow">
                  <NewsLink
                    news={news}
                    className="group flex h-full items-center gap-3 px-5 py-3 transition-colors hover:bg-muted/30"
                  >
                    <NewsMark news={news} />
                    <span className="flex min-w-0 flex-col gap-0.5">
                      <span className="line-clamp-2 text-sm font-medium group-hover:text-brand">
                        {news.title}
                      </span>
                      <span className="text-xs text-muted-foreground">
                        {news.tag} · <time dateTime={news.isoDate}>{news.date}</time>
                      </span>
                    </span>
                  </NewsLink>
                </li>
              ))}
            </ol>
          </div>
        </section>

        {quote && (
          <section
            className={cn(
              'dark relative isolate overflow-hidden rounded-2xl px-6 py-10 text-white lg:px-12 lg:py-14',
              INK,
            )}
            {...analyticsPlacement('landing_section')}
          >
            <img
              src="/brand/social/agentx.jpg"
              alt=""
              loading="lazy"
              className="absolute inset-0 -z-10 h-full w-full object-cover object-right opacity-40 lg:opacity-90"
            />
            <span className="absolute inset-0 -z-10 bg-gradient-to-r from-[#0b1014] via-[#0b1014]/90 to-transparent" />
            <figure className="flex max-w-3xl flex-col gap-5">
              <span className="flex size-11 items-center justify-center rounded-full bg-white p-2">
                <img src={quote.logo} alt="" className="max-h-full w-auto filter-none!" />
              </span>
              <blockquote className="text-lg leading-8 text-white/90 lg:text-xl lg:leading-9">
                “{quote.text}”
              </blockquote>
              <figcaption className="text-sm text-white/75">
                <span className="font-semibold text-white">{quote.name}</span> · {quote.title}
              </figcaption>
              <div className="flex flex-wrap gap-3">
                <Link
                  href={data.links.methodology}
                  className="inline-flex min-h-11 items-center rounded-full bg-primary px-5 text-sm font-semibold text-[#0b1014] hover:bg-primary/90"
                >
                  {data.about.methodology}
                </Link>
                <a
                  href={data.links.repo}
                  className="inline-flex min-h-11 items-center gap-1.5 rounded-full border border-white/35 px-5 text-sm font-semibold hover:bg-white/10"
                >
                  GitHub <NewsAboutStars locale={locale} />
                  <ArrowUpRight aria-hidden className="size-4" />
                </a>
              </div>
            </figure>
          </section>
        )}
      </div>
    </main>
  );
}

export function Band({ locale, page }: UivSlotProps) {
  const data = landingData(locale, 0);
  return (
    <section
      data-testid="uiv-band"
      className={cn('dark relative isolate -mt-4 mb-4 overflow-hidden text-white', INK)}
    >
      <img
        src={BAND_IMAGE[page]}
        alt=""
        className="absolute inset-y-0 right-0 -z-10 h-full w-full object-cover object-right opacity-40 md:w-2/3 md:opacity-100"
      />
      <span className="absolute inset-0 -z-10 bg-gradient-to-r from-[#0b1014] via-[#0b1014]/90 to-transparent" />
      <div className="container mx-auto flex flex-col gap-3 px-4 py-6 lg:px-8 lg:py-8">
        <p className="max-w-2xl text-xl font-semibold tracking-tight text-balance lg:text-2xl">
          {data.about.title}
        </p>
        <div className="flex flex-wrap items-center gap-x-6 gap-y-2">
          <dl className="flex flex-wrap gap-x-6 gap-y-1 text-sm">
            {data.stats.map((stat) => (
              <div key={stat.label} className="flex items-baseline gap-1.5">
                <dt className="order-2 text-white/75">{stat.label}</dt>
                <dd className="text-lg font-semibold tabular-nums">{stat.value}</dd>
              </div>
            ))}
          </dl>
          <EndorserCircles data={data} ringClassName="ring-[#0b1014] size-7" />
        </div>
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
      className={cn('dark relative isolate mt-16 overflow-hidden text-white', INK)}
    >
      <img
        src="/brand/social/hardware.jpg"
        alt=""
        loading="lazy"
        className="absolute inset-0 -z-10 h-full w-full object-cover object-right opacity-25"
      />
      <span className="absolute inset-0 -z-10 bg-gradient-to-r from-[#0b1014] via-[#0b1014]/95 to-[#0b1014]/70" />
      <div className="container mx-auto flex flex-col gap-10 px-4 py-12 lg:px-8 lg:py-16">
        <div className="flex flex-col gap-6 lg:flex-row lg:items-end lg:justify-between">
          <div className="flex max-w-xl flex-col gap-3">
            <Link href="https://semianalysis.com/" target="_blank" prefetch={false}>
              <Image
                src="/brand/logo-white.png"
                alt={t.logoAlt}
                width={180}
                height={54}
                className="h-auto w-40"
              />
            </Link>
            <p className="text-sm leading-relaxed text-white/75">{t.description}</p>
          </div>
          <div className="flex flex-col gap-3 lg:items-end">
            <FooterSocial />
            <p className="max-w-sm text-sm leading-relaxed text-white/75 lg:text-right">{t.cta}</p>
          </div>
        </div>
        <div className="grid grid-cols-2 gap-x-6 gap-y-8 border-t border-white/15 pt-8 sm:grid-cols-3 xl:grid-cols-5">
          {groups.map((group) => (
            <div key={group.id} className="flex min-w-0 flex-col">
              <h2 className="mb-2 text-sm font-semibold text-primary">{group.heading}</h2>
              {group.links.map((link) => (
                <FooterLink key={link.id} link={link} className="text-white/75 hover:text-white" />
              ))}
            </div>
          ))}
        </div>
        <p className="border-t border-white/15 pt-6 text-xs text-white/60">
          &copy; {year} semianalysis.com. {t.rights}
        </p>
      </div>
    </footer>
  );
}
