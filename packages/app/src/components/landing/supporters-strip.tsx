'use client';

import Link from 'next/link';
import type { ReactNode } from 'react';

import { SupportersLink } from '@/components/quotes/supporters-link';
import type { Locale } from '@/lib/i18n/i18n';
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
  locale: Locale;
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

export function SupportersStrip({ children, locale }: SupportersStripProps) {
  return (
    <div className="flex min-w-0 items-center gap-2 sm:gap-4" data-testid="supporters-more-row">
      <SupportersLink
        locale={locale}
        onClick={(event) =>
          track('quote_carousel_see_more_clicked', {
            placement: placementFor(event.currentTarget),
          })
        }
      />
      {children}
    </div>
  );
}
