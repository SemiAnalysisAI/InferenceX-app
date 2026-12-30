'use client';

import { useQueryClient } from '@tanstack/react-query';
import Link, { useLinkStatus } from 'next/link';
import { useCallback, useEffect, useState, useTransition, type ComponentProps } from 'react';

import { saveDataRequested, watchPointerIntent } from '@/components/ui/pointer-intent';
import { prefetchRouteData } from '@/lib/prefetch/route-data';
import { navigateInApp } from '@/lib/routing/client-navigation';

/** Next.js reports the status of a link only to components inside it. */
function LinkStatus({ onChange }: { onChange: (pending: boolean) => void }) {
  const { pending } = useLinkStatus();
  useEffect(() => onChange(pending), [pending, onChange]);
  return null;
}

/**
 * `<Link>` that prefetches once the user shows intent (mouse heading toward it, hover, focus or
 * touch) instead of when it scrolls into view. Site-wide nav links point at dynamic dashboards, so
 * viewport prefetch would download their JS and RSC payloads on every page view. Intent also warms
 * the React Query data the target page loads on mount. `prefetch={false}` disables both. Intent
 * ends when the link names another page. With Save-Data on, neither prediction nor hover counts as
 * intent. A clicked link has `data-pending` until its page is shown. With a `router`, the link
 * opens its page with `navigateInApp`. A caller that opens the page itself sets `pending`.
 */
export function IntentPrefetchLink({
  prefetch,
  router,
  pending = false,
  ref: forwardedRef,
  onClick,
  onMouseEnter,
  onFocus,
  onTouchStart,
  children,
  ...props
}: ComponentProps<typeof Link> & {
  router?: Parameters<typeof navigateInApp>[1];
  pending?: boolean;
}) {
  const [isNavigating, startNavigation] = useTransition();
  const [isLinkPending, setIsLinkPending] = useState(false);
  const isPending = pending || isNavigating || isLinkPending || undefined;
  const { href: target } = props;
  const [intentTarget, setIntentTarget] = useState<typeof target | null>(null);
  const intent = intentTarget === target;
  const [element, setElement] = useState<HTMLAnchorElement | null>(null);
  // Wrappers such as Radix `asChild` triggers pass their own ref, which must still reach the anchor.
  const ref = useCallback(
    (node: HTMLAnchorElement | null) => {
      setElement(node);
      if (typeof forwardedRef === 'function') return forwardedRef(node);
      if (forwardedRef) forwardedRef.current = node;
    },
    [forwardedRef],
  );
  const queryClient = useQueryClient();
  const enabled = prefetch !== false;
  const href = typeof target === 'string' ? target : null;
  const watch = enabled && !intent;
  useEffect(() => {
    if (!watch || !element) return;
    return watchPointerIntent(element, () => setIntentTarget(target));
  }, [watch, element, target]);
  useEffect(() => {
    if (intent && enabled && href) prefetchRouteData(queryClient, href);
  }, [intent, enabled, href, queryClient]);
  return (
    <Link
      {...props}
      ref={ref}
      data-pending={isPending}
      aria-busy={isPending}
      prefetch={prefetch !== false && intent ? (prefetch ?? null) : false}
      onClick={(event) => {
        onClick?.(event);
        if (router && href) startNavigation(() => navigateInApp(event, router, href));
      }}
      onMouseEnter={(event) => {
        if (!saveDataRequested()) setIntentTarget(target);
        onMouseEnter?.(event);
      }}
      onFocus={(event) => {
        setIntentTarget(target);
        onFocus?.(event);
      }}
      onTouchStart={(event) => {
        setIntentTarget(target);
        onTouchStart?.(event);
      }}
    >
      {children}
      <LinkStatus onChange={setIsLinkPending} />
    </Link>
  );
}
