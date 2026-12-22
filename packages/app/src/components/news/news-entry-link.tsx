'use client';

import type { ComponentProps, MouseEvent } from 'react';

import { IntentPrefetchLink } from '@/components/ui/intent-prefetch-link';
import { track } from '@/lib/analytics/analytics';
import { placementFor } from '@/lib/analytics/placement';

export function NewsEntryLink({
  href,
  analyticsEvent,
  ...props
}: Omit<ComponentProps<typeof IntentPrefetchLink>, 'href' | 'onClick'> & {
  href: string;
  analyticsEvent: string;
}) {
  const onClick = (event: MouseEvent<HTMLAnchorElement>) => {
    track(analyticsEvent, { placement: placementFor(event.currentTarget) });
  };
  return <IntentPrefetchLink {...props} href={href} onClick={onClick} />;
}
