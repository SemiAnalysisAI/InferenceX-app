'use client';

import { HeroLinks, type ResolvedContent } from '../shared';

/** Swiss Grid: a strict twelve-column grid, oversized type, hairline rules and one red accent. */
export function V4Hero({ c }: { c: ResolvedContent }) {
  const latest = c.news[0];
  return (
    <section className="rd4-hero container mx-auto px-4 lg:px-8" data-testid="rd-hero">
      <div className="grid grid-cols-12 gap-x-6 border-t-2 border-foreground pt-3">
        <p className="col-span-2 text-sm font-medium tabular-nums">01</p>
        <p className="col-span-4 text-sm font-medium sm:col-span-6">InferenceX</p>
        {latest && (
          <p className="col-span-6 text-right text-sm whitespace-nowrap text-muted-foreground tabular-nums sm:col-span-4">
            {latest.dateLabel}
          </p>
        )}
        <h1 className="rd4-display col-span-12 mt-10 font-semibold text-balance lg:col-span-11">
          {c.copy.title}
        </h1>
        <p className="col-span-12 mt-8 text-lg leading-8 lg:col-span-6 lg:col-start-7">
          {c.copy.intro}
        </p>
        <div className="col-span-12 mt-8 lg:col-span-6 lg:col-start-7">
          <HeroLinks
            c={c}
            primaryClassName="inline-flex min-h-12 items-center gap-2 bg-foreground px-6 font-medium text-background hover:bg-[var(--rd4-red)] hover:text-white"
            secondaryClassName="inline-flex min-h-12 items-center gap-2 border-2 border-foreground px-6 font-medium hover:border-[var(--rd4-red)] hover:text-[var(--rd4-red)]"
          />
        </div>
      </div>
      <dl className="mt-14 grid grid-cols-2 border-t-2 border-foreground lg:grid-cols-4">
        {c.stats.map((stat, i) => (
          <div
            key={stat.key}
            className="flex flex-col-reverse gap-2 border-foreground/20 py-5 pr-4 lg:border-r lg:last:border-r-0 lg:[&:not(:first-child)]:pl-6"
          >
            <dt className="text-sm">
              <span className="mr-2 text-muted-foreground tabular-nums">0{i + 2}</span>
              {stat.label}
            </dt>
            <dd className="rd4-number font-semibold text-[var(--rd4-red)] tabular-nums">
              {stat.value}
            </dd>
          </div>
        ))}
      </dl>
      <div className="flex flex-col gap-4 border-t border-foreground/20 py-5 sm:flex-row sm:items-center sm:justify-between">
        <ul className="flex flex-wrap items-center gap-x-8 gap-y-3" aria-hidden>
          {c.endorsers.map((company) => (
            <li key={company.name}>
              <img src={`/logos/${company.logo}`} alt="" className="rd4-logo h-5 w-auto max-w-28" />
            </li>
          ))}
        </ul>
        <p className="max-w-md text-sm text-muted-foreground sm:text-right">{c.copy.endorsed}</p>
      </div>
    </section>
  );
}
