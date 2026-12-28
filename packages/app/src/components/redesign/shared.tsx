'use client';

import { ArrowRight, ArrowUpRight } from 'lucide-react';
import Link from 'next/link';

import { NewsAboutStars } from '@/components/news/news-about-stars';
import { track } from '@/lib/analytics/analytics';
import type { Locale } from '@/lib/i18n/i18n';
import { useLocale } from '@/lib/i18n/use-locale';
import type { RedesignContent, RedesignLocaleContent } from '@/lib/redesign/site-content';
import { cn } from '@/lib/shared/utils';

export interface VariantProps {
  content: RedesignContent;
}

export interface ResolvedContent extends RedesignLocaleContent {
  locale: Locale;
  facts: RedesignContent['facts'];
  endorsers: RedesignContent['endorsers'];
  repoUrl: string;
  fmt: (value: number) => string;
  stats: { key: string; value: string; label: string }[];
}

export function useResolvedContent(content: RedesignContent): ResolvedContent {
  const locale = useLocale();
  const local = content[locale];
  const fmt = (value: number) => value.toLocaleString(locale === 'zh' ? 'zh-CN' : 'en-US');
  return {
    ...local,
    locale,
    facts: content.facts,
    endorsers: content.endorsers,
    repoUrl: content.repoUrl,
    fmt,
    stats: [
      { key: 'chips', value: fmt(content.facts.chips), label: local.copy.chips },
      { key: 'models', value: fmt(content.facts.models), label: local.copy.models },
      { key: 'weekly', value: `${fmt(content.facts.weekly)}+`, label: local.copy.weekly },
      { key: 'news', value: fmt(content.facts.news), label: local.copy.news },
    ],
  };
}

export function EndorserCircles({
  endorsers,
  className,
  itemClassName,
}: {
  endorsers: ResolvedContent['endorsers'];
  className?: string;
  itemClassName?: string;
}) {
  return (
    <ul className={cn('flex shrink-0 -space-x-1.5', className)} aria-hidden>
      {endorsers.map((company) => (
        <li
          key={company.name}
          className={cn(
            'flex size-8 items-center justify-center rounded-full bg-white p-1.5 ring-2 ring-[#0b1014]',
            itemClassName,
          )}
        >
          <img src={`/logos/${company.logo}`} alt="" className="max-h-full w-auto" />
        </li>
      ))}
    </ul>
  );
}

export function EndorserLogos({
  endorsers,
  className,
}: {
  endorsers: ResolvedContent['endorsers'];
  className?: string;
}) {
  return (
    <ul className={cn('flex flex-wrap items-center gap-x-6 gap-y-3', className)}>
      {endorsers.map((company) => (
        <li key={company.name} className="flex items-center gap-2">
          <img src={`/logos/${company.logo}`} alt="" className="h-5 w-auto" />
          <span className="text-sm font-medium">{company.name}</span>
        </li>
      ))}
    </ul>
  );
}

/** The calculator and dashboard links from the landing hero, with the same destinations. */
export function HeroLinks({
  c,
  primaryClassName,
  secondaryClassName,
  className,
  arrows = true,
}: {
  c: ResolvedContent;
  primaryClassName: string;
  secondaryClassName: string;
  className?: string;
  arrows?: boolean;
}) {
  return (
    <div className={cn('flex flex-wrap gap-3', className)}>
      <Link
        href={c.links.calculator}
        className={primaryClassName}
        onClick={() => track('redesign_hero_calculator_clicked', { placement: 'redesign_hero' })}
      >
        {c.copy.calculator}
        {arrows && <ArrowRight aria-hidden className="size-4" />}
      </Link>
      <Link
        href={c.links.dashboard}
        className={secondaryClassName}
        onClick={() => track('redesign_hero_dashboard_clicked', { placement: 'redesign_hero' })}
      >
        {c.copy.dashboard}
        {arrows && <ArrowRight aria-hidden className="size-4" />}
      </Link>
    </div>
  );
}

export function MethodologyLinks({
  c,
  primaryClassName,
  secondaryClassName,
  className,
}: {
  c: ResolvedContent;
  primaryClassName: string;
  secondaryClassName: string;
  className?: string;
}) {
  return (
    <div className={cn('flex flex-wrap gap-2', className)}>
      <Link href={c.links.methodology} className={primaryClassName}>
        {c.copy.methodology}
      </Link>
      <a href={c.repoUrl} className={secondaryClassName}>
        GitHub <NewsAboutStars locale={c.locale} />
        <ArrowUpRight aria-hidden className="size-4" />
      </a>
    </div>
  );
}
