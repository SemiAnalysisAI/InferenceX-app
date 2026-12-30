// @test-environment jsdom
// The real PageViewTracker, analytics module and client-navigation rewrites. Only next/navigation is
// mocked, so its hooks report what Next's router would.
import { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it, vi, mock } from 'bun:test';

import type * as Analytics from '@/lib/analytics/analytics';
import type * as NavigationTiming from '@/lib/analytics/navigation-timing';
import type * as ClientNavigation from '@/lib/routing/client-navigation';
import type * as Provider from './posthog-provider';

const router = { pathname: '/', search: new URLSearchParams() };
mock.module('next/navigation', () => ({
  usePathname: () => router.pathname,
  useSearchParams: () => router.search,
}));

// analytics keeps its pageview state at module level and bun:test has no resetModules, so each test
// loads fresh copies under a new specifier and hands them to every importer.
let generation = 0;
async function load() {
  generation += 1;
  const analytics: typeof Analytics = await import(`@/lib/analytics/analytics?r=${generation}`);
  const timing: typeof NavigationTiming = await import(
    `@/lib/analytics/navigation-timing?r=${generation}`
  );
  mock.module('@/lib/analytics/analytics', () => analytics);
  mock.module('@/lib/analytics/navigation-timing', () => timing);
  const navigation: typeof ClientNavigation = await import(
    `@/lib/routing/client-navigation?r=${generation}`
  );
  mock.module('@/lib/routing/client-navigation', () => navigation);
  const provider: typeof Provider = await import(`./posthog-provider?r=${generation}`);
  return { analytics, navigation, PostHogPageView: provider.PostHogPageView };
}

let root: Root;
const capture = vi.fn();
const pageviews = () =>
  capture.mock.calls.filter(([name]) => name === '$pageview').map(([, props]) => props.$pathname);

function openAt(href: string) {
  window.history.replaceState(null, '', href);
  router.pathname = window.location.pathname;
  router.search = new URLSearchParams(window.location.search);
}

declare global {
  var IS_REACT_ACT_ENVIRONMENT: boolean;
}
globalThis.IS_REACT_ACT_ENVIRONMENT = true;

beforeEach(() => {
  capture.mockClear();
  root = createRoot(document.createElement('div'));
});

afterEach(() => {
  act(() => root.unmount());
});

describe('pageviews across client path rewrites', () => {
  it('keeps one pageview when filters are folded into the path, and counts a model switch', async () => {
    const { analytics, navigation, PostHogPageView } = await load();
    openAt('/infx/calculator');
    analytics.registerAnalyticsClient({ capture });
    act(() => root.render(<PostHogPageView />));

    act(() =>
      navigation.replaceClientPathname('/infx/calculator/kimi-k3', [], { pageview: false }),
    );
    act(() => analytics.track('calculator_tco_basis_changed'));
    expect(pageviews()).toEqual(['/infx/calculator']);

    act(() => navigation.replaceClientPathname('/infx/calculator/dsr1', [], { pageview: true }));
    act(() => analytics.track('calculator_tco_basis_changed'));
    expect(pageviews()).toEqual(['/infx/calculator', '/infx/calculator/dsr1']);
  });

  it('does not count a router-visible rewrite marked as not a pageview', async () => {
    const { analytics, navigation, PostHogPageView } = await load();
    openAt('/infx/inference');
    analytics.registerAnalyticsClient({ capture });
    act(() => root.render(<PostHogPageView />));

    act(() => navigation.replaceRouterPathname('/infx/inference/dsr1', [], { pageview: false }));
    act(() => {
      openAt('/infx/inference/dsr1');
      root.render(<PostHogPageView />);
    });
    expect(pageviews()).toEqual(['/infx/inference']);
  });

  it('sends a once-per-pageview event once across a rewrite in the same page view', async () => {
    const { analytics, navigation, PostHogPageView } = await load();
    openAt('/infx/profit-estimator');
    analytics.registerAnalyticsClient({ capture });
    act(() => root.render(<PostHogPageView />));

    expect(analytics.trackOncePerPageview('data_query_failed', {}, 'query:["benchmarks"]')).toBe(
      true,
    );
    act(() =>
      navigation.replaceClientPathname('/infx/profit-estimator/kimi-k3', [], { pageview: false }),
    );
    expect(analytics.trackOncePerPageview('data_query_failed', {}, 'query:["benchmarks"]')).toBe(
      false,
    );
    expect(capture.mock.calls.filter(([name]) => name === 'data_query_failed')).toHaveLength(1);
  });
});
