'use client';

import Link from 'next/link';

import { EndorserCircles, HeroLinks, type ResolvedContent } from '../shared';

/** Launch Gradient: a tall centred product-launch hero with gradient type and large calls to action. */
export function V6Hero({ c }: { c: ResolvedContent }) {
  const latest = c.news[0];
  return (
    <section
      className="rd6-hero relative isolate flex items-center overflow-hidden bg-[#05060f] text-white"
      data-testid="rd-hero"
    >
      <img
        src="/brand/social/home.jpg"
        alt=""
        width={1200}
        height={630}
        className="absolute inset-0 -z-30 h-full w-full object-cover opacity-35"
      />
      <div className="rd6-glow absolute inset-0 -z-20" aria-hidden />
      <div className="absolute inset-x-0 bottom-0 -z-10 h-40 bg-gradient-to-t from-[#05060f] to-transparent" />
      <div className="container mx-auto flex flex-col items-center gap-7 px-4 py-16 text-center lg:px-8 lg:py-24">
        {latest && (
          <Link
            href={latest.href}
            className="inline-flex max-w-full items-center gap-2 rounded-full border border-white/15 bg-white/5 px-4 py-1.5 text-sm text-white/85 backdrop-blur hover:bg-white/10"
          >
            <span
              className="size-2 shrink-0 rounded-full bg-gradient-to-r from-[#7c8cff] to-[#22d3ee]"
              aria-hidden
            />
            <span className="truncate">{latest.title}</span>
          </Link>
        )}
        <h1 className="rd6-display max-w-5xl font-semibold text-balance">{c.copy.title}</h1>
        <p className="max-w-3xl text-lg leading-8 text-white/75">{c.copy.intro}</p>
        <HeroLinks
          c={c}
          className="justify-center"
          primaryClassName="rd6-cta inline-flex min-h-12 items-center gap-2 rounded-full px-7 text-base font-medium text-white"
          secondaryClassName="inline-flex min-h-12 items-center gap-2 rounded-full border border-white/20 bg-white/5 px-7 text-base font-medium text-white backdrop-blur hover:bg-white/10"
        />
        <dl className="mt-4 grid w-full max-w-4xl grid-cols-2 gap-y-6 sm:grid-cols-4 sm:divide-x sm:divide-white/10">
          {c.stats.map((stat) => (
            <div
              key={stat.key}
              className="flex flex-col-reverse items-center justify-end gap-1 px-2"
            >
              <dt className="text-sm text-white/65">{stat.label}</dt>
              <dd className="rd6-gradient-text text-4xl font-semibold tabular-nums lg:tracking-heading">
                {stat.value}
              </dd>
            </div>
          ))}
        </dl>
        <div className="mt-2 flex flex-col items-center gap-3">
          <EndorserCircles
            endorsers={c.endorsers}
            className="-space-x-2"
            itemClassName="size-11 p-2 ring-[#05060f]"
          />
          <p className="max-w-xl text-sm leading-6 text-white/75">{c.copy.endorsed}</p>
        </div>
      </div>
    </section>
  );
}
