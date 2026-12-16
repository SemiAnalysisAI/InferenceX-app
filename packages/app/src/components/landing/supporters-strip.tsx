'use client';

import { ArrowRight } from 'lucide-react';
import Link from 'next/link';
import type { ReactNode } from 'react';

import { track } from '@/lib/analytics/analytics';
import { placementFor } from '@/lib/analytics/placement';

interface SupporterLinkProps {
  label: string;
  href: string;
  copy: boolean;
  children: ReactNode;
}

export interface SupportersStripProps {
  children: ReactNode;
  moreHref: string;
  moreLabel?: string;
}

export function SupporterLink({ label, href, copy, children }: SupporterLinkProps) {
  return (
    <Link
      href={href}
      tabIndex={copy ? -1 : undefined}
      prefetch={false}
      className="flex min-h-11 min-w-11 items-center justify-center rounded-sm focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-ring"
      onFocus={(event) => {
        if (event.currentTarget.matches(':focus-visible')) {
          event.currentTarget.scrollIntoView({ block: 'nearest', inline: 'center' });
        }
      }}
      onClick={(event) =>
        track('supporters_strip_org_clicked', {
          org: label,
          placement: placementFor(event.currentTarget),
        })
      }
    >
      {children}
    </Link>
  );
}

export function SupportersStrip({ children, moreHref, moreLabel }: SupportersStripProps) {
  return (
    <div className="flex flex-col gap-4">
      <div className="flex min-w-0">{children}</div>

      <div className="flex justify-end" data-testid="supporters-more-row">
        <Link
          href={moreHref}
          prefetch={false}
          className="inline-flex items-center gap-1 text-sm font-medium text-brand hover:underline"
          onClick={(event) =>
            track('quote_carousel_see_more_clicked', {
              placement: placementFor(event.currentTarget),
            })
          }
        >
          {moreLabel ?? 'All quotes and supporters'}
          <ArrowRight aria-hidden="true" className="size-4" />
        </Link>
      </div>
    </div>
  );
}
