'use client';

import type { ComponentProps, ReactNode } from 'react';

import { CompareIndexTrackedLink } from '@/components/compare/compare-index-tracked-link';
import { LandingTrackedLink } from '@/components/landing/landing-analytics';
import { cn } from '@/lib/shared/utils';

import type { LandingData, VariantMark, VariantNews, VariantResult } from './landing-data';

type ResultEvent = ComponentProps<typeof CompareIndexTrackedLink>['analyticsEvent'];

export function VendorGlyph({ mark, className }: { mark: VariantMark; className?: string }) {
  return (
    <svg
      xmlns="http://www.w3.org/2000/svg"
      viewBox={mark.viewBox}
      aria-hidden="true"
      className={cn('size-8 shrink-0', className)}
    >
      {mark.paths.map((path) => (
        <path key={path.d} d={path.d} fill={path.fill} />
      ))}
    </svg>
  );
}

/** A hardware result link that keeps the production landing analytics events. */
export function ResultLink({
  result,
  className,
  children,
}: {
  result: VariantResult;
  className?: string;
  children: ReactNode;
}) {
  return (
    <CompareIndexTrackedLink
      data-testid={`landing-${result.id}-results-link`}
      href={result.href}
      analyticsEvent={result.analyticsEvent as ResultEvent}
      analyticsTarget={result.model}
      analyticsSurface="landing"
      appNavigation
      className={className}
    >
      {children}
    </CompareIndexTrackedLink>
  );
}

export function ModelLink({
  href,
  slug,
  className,
  children,
}: {
  href: string;
  slug: string;
  className?: string;
  children: ReactNode;
}) {
  return (
    <CompareIndexTrackedLink
      data-testid={`compare-agentx-model-${slug}`}
      href={href}
      analyticsEvent="compare_agentx_model_clicked"
      analyticsTarget={slug}
      analyticsSurface="landing"
      appNavigation
      className={className}
    >
      {children}
    </CompareIndexTrackedLink>
  );
}

export function NewsLink({
  news,
  className,
  children,
}: {
  news: VariantNews;
  className?: string;
  children: ReactNode;
}) {
  return (
    <LandingTrackedLink
      href={news.href}
      analyticsEvent="landing_news_item_clicked"
      className={className}
    >
      {children}
    </LandingTrackedLink>
  );
}

/** Calculator and dashboard: the two calls to action of the production hero. */
export function HeroActions({
  data,
  primaryClassName,
  secondaryClassName,
  className,
  primarySuffix,
  secondarySuffix,
}: {
  data: LandingData;
  primaryClassName: string;
  secondaryClassName: string;
  className?: string;
  primarySuffix?: ReactNode;
  secondarySuffix?: ReactNode;
}) {
  return (
    <div className={cn('flex flex-wrap gap-3', className)}>
      <CompareIndexTrackedLink
        data-testid="compare-agentx-revenue-calculator-link"
        href={data.links.calculator}
        analyticsEvent="compare_agentx_revenue_calculator_clicked"
        analyticsSurface="landing"
        appNavigation
        className={primaryClassName}
      >
        {data.hero.revenueCalculator}
        {primarySuffix}
      </CompareIndexTrackedLink>
      <CompareIndexTrackedLink
        data-testid="compare-agentx-dashboard-link"
        href={data.links.dashboard}
        analyticsEvent="compare_agentx_dashboard_clicked"
        analyticsTarget={data.links.dashboardModel}
        analyticsSurface="landing"
        appNavigation
        className={secondaryClassName}
      >
        {data.hero.dashboard}
        {secondarySuffix}
      </CompareIndexTrackedLink>
    </div>
  );
}

/** The overlapping white endorser logo circles from the news banner. */
export function EndorserCircles({
  data,
  ringClassName,
  className,
}: {
  data: LandingData;
  ringClassName?: string;
  className?: string;
}) {
  return (
    <ul className={cn('flex shrink-0 -space-x-1.5', className)} aria-hidden>
      {data.endorsers.map((company) => (
        <li
          key={company.name}
          className={cn(
            'flex size-8 items-center justify-center rounded-full bg-white p-1.5 ring-2 ring-background',
            ringClassName,
          )}
        >
          <img src={`/logos/${company.logo}`} alt="" className="max-h-full w-auto filter-none!" />
        </li>
      ))}
    </ul>
  );
}

/** A news entry's logo on a white tile, with the engine badge when there is one. */
export function NewsMark({ news, className }: { news: VariantNews; className?: string }) {
  return (
    <span
      className={cn(
        'relative flex size-9 shrink-0 items-center justify-center rounded-md bg-white ring-1 ring-border/40',
        className,
      )}
    >
      <img
        src={news.logos.src}
        alt=""
        aria-hidden="true"
        width={24}
        height={24}
        loading="lazy"
        className="size-6 object-contain filter-none!"
      />
    </span>
  );
}
