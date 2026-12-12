'use client';

import type { ComponentProps, MouseEvent } from 'react';

import { IntentPrefetchLink } from '@/components/ui/intent-prefetch-link';
import { track } from '@/lib/analytics/analytics';
import { placementFor } from '@/lib/analytics/placement';

export function NewsEntryLink({
  href,
  analyticsEvent,
  fullPageLoad = false,
  ...props
}: Omit<ComponentProps<typeof IntentPrefetchLink>, 'href' | 'onClick'> & {
  href: string;
  analyticsEvent?: string;
  /** Load the page fresh so it reads only `href`'s query, not state remembered in this session. */
  fullPageLoad?: boolean;
}) {
  const onClick = (event: MouseEvent<HTMLAnchorElement>) => {
    if (analyticsEvent) track(analyticsEvent, { placement: placementFor(event.currentTarget) });
  };
  return fullPageLoad ? (
    <a {...props} href={href} onClick={onClick} />
  ) : (
    <IntentPrefetchLink {...props} href={href} onClick={onClick} />
  );
}
