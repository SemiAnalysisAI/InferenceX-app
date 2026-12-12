'use client';

import { useRouter } from 'next/navigation';
import type { ComponentProps } from 'react';

import { IntentPrefetchLink } from '@/components/ui/intent-prefetch-link';
import { track } from '@/lib/analytics/analytics';
import { placementFor } from '@/lib/analytics/placement';
import { navigateWithUrlState } from '@/lib/routing/client-navigation';

export function NewsEntryLink({
  href,
  analyticsEvent,
  ...props
}: Omit<ComponentProps<typeof IntentPrefetchLink>, 'href' | 'onClick'> & {
  href: string;
  analyticsEvent?: string;
}) {
  const router = useRouter();
  return (
    <IntentPrefetchLink
      {...props}
      href={href}
      onClick={(event) => {
        if (analyticsEvent) track(analyticsEvent, { placement: placementFor(event.currentTarget) });
        navigateWithUrlState(event, router, href);
      }}
    />
  );
}
