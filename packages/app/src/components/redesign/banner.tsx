'use client';

import { EndorserCircles, MethodologyLinks } from './shared';
import { useRedesignContent } from './provider';
import { useUiv } from './use-uiv';

/**
 * The news banner, restyled per variant, for pages that open without it (About, News). The
 * current design renders nothing here.
 */
export function RedesignBanner({ className }: { className?: string }) {
  const uiv = useUiv();
  const c = useRedesignContent();
  if (!uiv || !c) return null;
  return (
    <section
      className={`rd-banner relative isolate overflow-hidden ${className ?? ''}`}
      data-testid="rd-banner"
    >
      <img
        src="/brand/social/home.jpg"
        alt=""
        width={1200}
        height={630}
        className="rd-banner-image absolute inset-0 -z-10 h-full w-full object-cover object-right"
      />
      <div className="rd-banner-body flex flex-col gap-4 p-5 sm:p-7">
        <h2 className="rd-banner-title text-2xl font-semibold text-balance">{c.copy.title}</h2>
        <dl className="flex flex-wrap gap-x-6 gap-y-2 text-sm">
          {c.stats.map((stat) => (
            <div key={stat.key} className="flex items-baseline gap-1.5">
              <dt className="rd-banner-value text-xl font-semibold tabular-nums">{stat.value}</dt>
              <dd className="rd-banner-muted">{stat.label}</dd>
            </div>
          ))}
        </dl>
        <div className="flex items-center gap-3">
          <EndorserCircles endorsers={c.endorsers} itemClassName="rd-banner-ring" />
          <p className="rd-banner-muted text-sm leading-6">{c.copy.endorsed}</p>
        </div>
        <MethodologyLinks
          c={c}
          primaryClassName="rd-btn-primary inline-flex min-h-10 items-center px-4 text-sm font-medium"
          secondaryClassName="rd-btn-secondary inline-flex min-h-10 items-center gap-1.5 px-4 text-sm font-medium"
        />
      </div>
    </section>
  );
}
