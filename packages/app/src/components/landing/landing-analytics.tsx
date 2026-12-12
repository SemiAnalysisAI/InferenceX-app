'use client';

import { IntentPrefetchLink } from '@/components/ui/intent-prefetch-link';
import { useRouter } from 'next/navigation';
import { useEffect } from 'react';

import { track, trackOncePerPageview } from '@/lib/analytics/analytics';
import { placementFor } from '@/lib/analytics/placement';
import { navigateInApp, navigateWithUrlState } from '@/lib/routing/client-navigation';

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
  /** Client navigation that carries the href's dashboard URL state, such as comparison dates. */
  urlState?: boolean;
}

export function LandingTrackedLink({
  href,
  analyticsEvent,
  appNavigation = false,
  urlState = false,
  onClick,
  ...props
}: LandingTrackedLinkProps) {
  const router = useRouter();

  return (
    <IntentPrefetchLink
      {...props}
      href={href}
      onClick={(event) => {
        onClick?.(event);
        if (event.defaultPrevented) return;
        track(analyticsEvent, { placement: placementFor(event.currentTarget) });
        if (urlState) navigateWithUrlState(event, router, href);
        else if (appNavigation) navigateInApp(event, router, href);
      }}
    />
  );
}
