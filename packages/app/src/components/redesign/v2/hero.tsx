'use client';

import Link from 'next/link';

import { HeroLinks, type ResolvedContent } from '../shared';

/** Data Terminal: one dense console window with the pitch on the left and the ledger of facts on the right. */
export function V2Hero({ c }: { c: ResolvedContent }) {
  return (
    <section className="rd2-hero container mx-auto px-4 lg:px-8" data-testid="rd-hero">
      <div className="rd2-window border border-[var(--rd2-line)] bg-card">
        <div className="flex items-center gap-2 border-b border-[var(--rd2-line)] px-3 py-2 text-xs text-muted-foreground">
          <span className="size-2.5 bg-[#ff5f57]" aria-hidden />
          <span className="size-2.5 bg-[#febc2e]" aria-hidden />
          <span className="size-2.5 bg-[#28c840]" aria-hidden />
          <span className="ml-2 truncate">{c.repoUrl.replace('https://', '')}</span>
        </div>
        <div className="grid lg:grid-cols-[minmax(0,1.5fr)_minmax(0,1fr)]">
          <div className="flex flex-col gap-5 p-5 lg:p-8">
            <p className="text-sm text-[var(--rd2-accent)]" aria-hidden>
              $_
            </p>
            <h1 className="text-3xl font-semibold text-balance lg:text-5xl">{c.copy.title}</h1>
            <p className="max-w-2xl text-sm leading-7 text-muted-foreground">{c.copy.intro}</p>
            <HeroLinks
              c={c}
              primaryClassName="inline-flex min-h-11 items-center gap-2 border border-[var(--rd2-accent)] bg-[var(--rd2-accent)] px-4 text-sm font-medium text-[var(--rd2-on-accent)] hover:opacity-90"
              secondaryClassName="inline-flex min-h-11 items-center gap-2 border border-[var(--rd2-line)] px-4 text-sm font-medium hover:border-[var(--rd2-accent)]"
            />
          </div>
          <div className="border-t border-[var(--rd2-line)] lg:border-t-0 lg:border-l">
            <dl className="divide-y divide-[var(--rd2-line)]">
              {c.stats.map((stat) => (
                <div key={stat.key} className="flex items-baseline justify-between gap-4 px-5 py-3">
                  <dt className="text-sm text-muted-foreground">{stat.label}</dt>
                  <dd className="text-xl font-semibold text-[var(--rd2-accent)] tabular-nums">
                    {stat.value}
                  </dd>
                </div>
              ))}
            </dl>
            <ul
              className="grid grid-cols-5 border-t border-[var(--rd2-line)]"
              aria-label={c.copy.endorsed}
            >
              {c.endorsers.map((company) => (
                <li
                  key={company.name}
                  className="flex flex-col items-center gap-1.5 border-r border-[var(--rd2-line)] px-1 py-3 last:border-r-0"
                >
                  <span className="flex size-7 items-center justify-center bg-white p-1">
                    <img src={`/logos/${company.logo}`} alt="" className="max-h-full w-auto" />
                  </span>
                  <span className="text-2xs text-muted-foreground">{company.name}</span>
                </li>
              ))}
            </ul>
          </div>
        </div>
        <ol className="border-t border-[var(--rd2-line)] text-xs">
          {c.news.slice(0, 3).map((item) => (
            <li key={item.id} className="border-b border-[var(--rd2-line)] last:border-b-0">
              <Link
                href={item.href}
                className="flex gap-3 px-3 py-2 hover:bg-[var(--rd2-accent)]/10"
              >
                <time
                  dateTime={item.date}
                  className="shrink-0 text-[var(--rd2-accent)] tabular-nums"
                >
                  {item.date}
                </time>
                <span className="shrink-0 text-muted-foreground max-sm:hidden">{item.tag}</span>
                <span className="truncate">{item.title}</span>
              </Link>
            </li>
          ))}
        </ol>
      </div>
    </section>
  );
}
