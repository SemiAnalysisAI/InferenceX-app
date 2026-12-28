'use client';

import Link from 'next/link';

import { EndorserCircles, HeroLinks, type ResolvedContent } from '../shared';

/** Editorial Front Page: a newspaper lead with a serif headline, a figure and a column of facts. */
export function V3Hero({ c }: { c: ResolvedContent }) {
  const [lead, ...rest] = c.news;
  return (
    <section className="rd3-hero container mx-auto px-4 lg:px-8" data-testid="rd-hero">
      <div className="grid gap-8 border-b border-foreground/80 pb-10 lg:grid-cols-12">
        <div className="flex flex-col gap-5 lg:col-span-7">
          {lead && (
            <p className="text-sm font-medium text-[var(--rd3-accent)]">
              {c.copy.latest} · {lead.dateLabel}
            </p>
          )}
          <h1 className="rd3-display text-4xl font-medium text-balance sm:text-5xl lg:text-6xl">
            {c.copy.title}
          </h1>
          <p className="rd3-serif text-xl leading-8 text-foreground/85">{c.copy.intro}</p>
          <div className="flex items-center gap-3 border-t border-foreground/20 pt-4">
            <EndorserCircles endorsers={c.endorsers} itemClassName="ring-background" />
            <p className="text-sm leading-6 text-muted-foreground">{c.copy.endorsed}</p>
          </div>
          <HeroLinks
            c={c}
            primaryClassName="inline-flex min-h-11 items-center gap-2 bg-foreground px-5 font-medium text-background hover:opacity-90"
            secondaryClassName="inline-flex min-h-11 items-center gap-2 border-b-2 border-foreground px-1 font-medium hover:text-[var(--rd3-accent)]"
          />
        </div>
        <div className="flex flex-col gap-6 lg:col-span-5 lg:border-l lg:border-foreground/20 lg:pl-8">
          <figure className="flex flex-col gap-2">
            <img
              src="/brand/social/home.jpg"
              alt=""
              width={1200}
              height={630}
              className="aspect-[16/10] w-full object-cover object-right"
            />
            <figcaption className="text-xs text-muted-foreground">
              {c.stats
                .slice(0, 3)
                .map((s) => `${s.value} ${s.label}`)
                .join(' · ')}
            </figcaption>
          </figure>
          <div className="flex flex-col divide-y divide-foreground/15 border-t-4 border-double border-foreground/60">
            <p className="py-2 text-sm font-medium">{c.copy.newsTitle}</p>
            {[lead, ...rest]
              .filter(Boolean)
              .slice(0, 3)
              .map((item) => (
                <Link key={item.id} href={item.href} className="group py-3">
                  <span className="text-xs text-muted-foreground">
                    {item.tag} · {item.dateLabel}
                  </span>
                  <span className="rd3-serif mt-1 block text-lg leading-snug group-hover:underline">
                    {item.title}
                  </span>
                </Link>
              ))}
          </div>
        </div>
      </div>
      <dl className="grid grid-cols-2 divide-foreground/20 border-b border-foreground/20 sm:grid-cols-4 sm:divide-x">
        {c.stats.map((stat) => (
          <div key={stat.key} className="flex flex-col-reverse justify-end gap-1 px-2 py-5 sm:px-6">
            <dt className="text-sm text-muted-foreground">{stat.label}</dt>
            <dd className="rd3-display text-4xl tabular-nums">{stat.value}</dd>
          </div>
        ))}
      </dl>
    </section>
  );
}
