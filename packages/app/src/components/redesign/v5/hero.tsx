'use client';

import { ArrowRight, Cpu, Database, Layers, Newspaper } from 'lucide-react';
import Link from 'next/link';

import { EndorserCircles, HeroLinks, MethodologyLinks, type ResolvedContent } from '../shared';

const ICONS = { chips: Cpu, models: Layers, weekly: Database, news: Newspaper } as const;

/** Bento Dashboard: the hero splits into tiles, so each fact, the endorsers and the news get their own card. */
export function V5Hero({ c }: { c: ResolvedContent }) {
  return (
    <section className="rd5-hero container mx-auto px-4 lg:px-8" data-testid="rd-hero">
      <div className="grid grid-cols-[minmax(0,1fr)] gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <div className="rd5-tile relative isolate flex flex-col justify-end gap-5 overflow-hidden bg-[#0b1014] p-6 text-white sm:col-span-2 lg:row-span-2 lg:p-8">
          <img
            src="/brand/social/home.jpg"
            alt=""
            width={1200}
            height={630}
            className="absolute inset-0 -z-20 h-full w-full object-cover object-right opacity-60"
          />
          <div className="absolute inset-0 -z-10 bg-gradient-to-t from-[#0b1014] via-[#0b1014]/85 to-[#0b1014]/20" />
          <h1 className="pt-16 text-3xl font-semibold text-balance lg:text-4xl lg:tracking-heading">
            {c.copy.title}
          </h1>
          <p className="text-base leading-7 text-white/80">{c.copy.intro}</p>
          <HeroLinks
            c={c}
            primaryClassName="inline-flex min-h-11 items-center gap-2 rounded-full bg-white px-5 font-medium text-[#0b1014] hover:bg-white/90"
            secondaryClassName="inline-flex min-h-11 items-center gap-2 rounded-full bg-white/10 px-5 font-medium text-white backdrop-blur hover:bg-white/20"
          />
        </div>
        {c.stats.map((stat) => {
          const Icon = ICONS[stat.key as keyof typeof ICONS];
          return (
            <div
              key={stat.key}
              className="rd5-tile flex flex-col justify-between gap-6 bg-card p-5"
            >
              <span className="flex size-10 items-center justify-center rounded-xl bg-[var(--rd5-accent)]/12 text-[var(--rd5-accent)]">
                <Icon className="size-5" aria-hidden />
              </span>
              <div>
                <p className="text-4xl font-semibold tabular-nums lg:tracking-heading">
                  {stat.value}
                </p>
                <p className="mt-1 text-sm text-muted-foreground">{stat.label}</p>
              </div>
            </div>
          );
        })}
        <div className="rd5-tile flex flex-col justify-between gap-4 bg-card p-5 sm:col-span-2">
          <EndorserCircles
            endorsers={c.endorsers}
            className="-space-x-2"
            itemClassName="size-11 p-2 ring-card shadow-sm"
          />
          <p className="text-sm leading-6 text-muted-foreground">{c.copy.endorsed}</p>
          <MethodologyLinks
            c={c}
            primaryClassName="inline-flex min-h-10 items-center rounded-full bg-[var(--rd5-accent)] px-4 text-sm font-medium text-white hover:opacity-90"
            secondaryClassName="inline-flex min-h-10 items-center gap-1.5 rounded-full border border-border/40 px-4 text-sm font-medium hover:bg-muted/40"
          />
        </div>
        <div className="rd5-tile flex flex-col gap-1 bg-card p-5 sm:col-span-2">
          <div className="flex items-center justify-between pb-2">
            <p className="text-sm font-medium">{c.copy.newsTitle}</p>
            <Link
              href={c.links.news}
              className="inline-flex items-center gap-1 text-sm text-[var(--rd5-accent)] hover:underline"
            >
              {c.copy.allNews}
              <ArrowRight className="size-4" aria-hidden />
            </Link>
          </div>
          {c.news.slice(0, 3).map((item) => (
            <Link
              key={item.id}
              href={item.href}
              className="flex items-center justify-between gap-3 rounded-xl px-3 py-2 hover:bg-muted/40"
            >
              <span className="truncate text-sm">{item.title}</span>
              <span className="shrink-0 text-xs text-muted-foreground">{item.dateLabel}</span>
            </Link>
          ))}
        </div>
      </div>
    </section>
  );
}
