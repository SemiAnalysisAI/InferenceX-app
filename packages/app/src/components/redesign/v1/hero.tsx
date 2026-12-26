'use client';

import Link from 'next/link';

import { EndorserCircles, HeroLinks, type ResolvedContent } from '../shared';

/** Midnight Premium: a full-bleed dark image hero that grows the news banner into the page opener. */
export function V1Hero({ c }: { c: ResolvedContent }) {
  const latest = c.news[0];
  return (
    <section
      className="rd1-hero relative isolate overflow-hidden bg-[#05080d] text-white"
      data-testid="rd-hero"
    >
      <img
        src="/brand/social/home.jpg"
        alt=""
        width={1200}
        height={630}
        className="absolute inset-0 -z-20 h-full w-full object-cover object-right opacity-40 lg:opacity-90"
      />
      <div className="absolute inset-0 -z-10 bg-gradient-to-r from-[#05080d] via-[#05080d]/92 to-[#05080d]/10" />
      <div className="absolute inset-x-0 bottom-0 -z-10 h-24 bg-gradient-to-t from-[#05080d] to-transparent" />
      <div className="container mx-auto px-4 py-12 lg:px-8 lg:py-20">
        <div className="flex max-w-3xl flex-col gap-6">
          {latest && (
            <Link
              href={latest.href}
              className="inline-flex max-w-full items-center gap-2 self-start rounded-full border border-white/15 bg-white/5 py-1 pr-3 pl-1 text-sm text-white/85 backdrop-blur hover:border-white/30"
            >
              <span className="shrink-0 rounded-full bg-[#f7b041] px-2 py-0.5 text-xs font-medium whitespace-nowrap text-[#05080d]">
                {c.copy.latest}
              </span>
              <span className="truncate">{latest.title}</span>
            </Link>
          )}
          <h1 className="text-4xl font-semibold text-balance sm:text-5xl lg:text-6xl lg:tracking-heading">
            {c.copy.title}
          </h1>
          <p className="text-lg leading-8 text-white/80">{c.copy.intro}</p>
          <HeroLinks
            c={c}
            primaryClassName="inline-flex min-h-11 items-center gap-2 rounded-full bg-[#f7b041] px-6 font-medium text-[#05080d] hover:bg-[#ffc461]"
            secondaryClassName="inline-flex min-h-11 items-center gap-2 rounded-full border border-white/25 px-6 font-medium text-white hover:bg-white/10"
          />
          <dl className="grid grid-cols-2 overflow-hidden rounded-xl border border-white/10 bg-white/10 sm:grid-cols-4 [&>div]:bg-[#05080d]/75">
            {c.stats.map((stat) => (
              <div
                key={stat.key}
                className="flex flex-col-reverse justify-end gap-1 p-4 backdrop-blur"
              >
                <dt className="text-sm text-white/70">{stat.label}</dt>
                <dd className="text-2xl font-semibold tabular-nums">{stat.value}</dd>
              </div>
            ))}
          </dl>
          <div className="flex items-center gap-3">
            <EndorserCircles endorsers={c.endorsers} itemClassName="ring-[#05080d]" />
            <p className="text-sm leading-6 text-white/80">{c.copy.endorsed}</p>
          </div>
        </div>
      </div>
    </section>
  );
}
