'use client';

import { IntentPrefetchLink } from '@/components/ui/intent-prefetch-link';
import { useRouter } from 'next/navigation';
import { useEffect } from 'react';

import { track, trackOncePerPageview } from '@/lib/analytics/analytics';
import { placementFor } from '@/lib/analytics/placement';

export function LandingPageAnalytics() {
  useEffect(() => {
    trackOncePerPageview('landing_page_viewed');
  }, []);

  return null;
}

interface LandingTrackedLinkProps extends Omit<
  React.ComponentProps<typeof IntentPrefetchLink>,
  'href'
> {
  href: string;
  analyticsEvent: string;
  appNavigation?: boolean;
}

export function LandingTrackedLink({
  href,
  analyticsEvent,
  appNavigation = false,
  onClick,
  ...props
}: LandingTrackedLinkProps) {
  const router = useRouter();

  return (
    <IntentPrefetchLink
      {...props}
      href={href}
      router={appNavigation ? router : undefined}
      onClick={(event) => {
        onClick?.(event);
        if (event.defaultPrevented) return;
        track(analyticsEvent, { placement: placementFor(event.currentTarget) });
      }}
    />
  );
}
