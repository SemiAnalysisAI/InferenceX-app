'use client';

import { usePathname } from 'next/navigation';

import { isEmbedPathname } from '@/lib/embed/embed-route';

import { EndorserCircles, MethodologyLinks } from './shared';
import { useRedesignContent } from './provider';
import { useUiv } from './use-uiv';

/** A closing call to action above the footer, styled by each variant. */
export function RedesignFooterBand() {
  const uiv = useUiv();
  const c = useRedesignContent();
  const pathname = usePathname() ?? '/';
  if (!uiv || !c || isEmbedPathname(pathname)) return null;
  return (
    <section className="rd-footer-band mt-12" data-testid="rd-footer-band">
      <div className="container mx-auto flex flex-col gap-6 px-4 py-10 lg:flex-row lg:items-center lg:justify-between lg:px-8">
        <div className="flex max-w-2xl flex-col gap-3">
          <p className="rd-footer-band-title text-2xl font-semibold text-balance">{c.copy.title}</p>
          <div className="flex items-center gap-3">
            <EndorserCircles endorsers={c.endorsers} itemClassName="rd-banner-ring" />
            <p className="rd-banner-muted text-sm leading-6">{c.copy.endorsed}</p>
          </div>
        </div>
        <MethodologyLinks
          c={c}
          className="shrink-0"
          primaryClassName="rd-btn-primary inline-flex min-h-11 items-center px-5 text-sm font-medium"
          secondaryClassName="rd-btn-secondary inline-flex min-h-11 items-center gap-1.5 px-5 text-sm font-medium"
        />
      </div>
    </section>
  );
}
