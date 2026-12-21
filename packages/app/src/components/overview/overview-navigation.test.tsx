// @test-environment jsdom

import React, { act, startTransition, useEffect, useLayoutEffect } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it, vi, mock } from 'bun:test';
import { settle, stubGlobal, unstubAllGlobals } from '@/test/helpers';

import { CLIENT_SEARCH_CHANGE_EVENT } from '@/lib/routing/client-navigation';
import type { OverviewPageData, OverviewTier } from '@/lib/overview/overview-data';

const routerStub = { push: vi.fn(), replace: vi.fn() };

mock.module('next/navigation', () => ({
  useRouter: () => routerStub,
}));

import {
  OverviewNavigationProvider,
  useOverviewData,
  useOverviewNavigationError,
  useOverviewNavigation,
  useOverviewReference,
} from './overview-navigation';

declare global {
  var IS_REACT_ACT_ENVIRONMENT: boolean;
}

globalThis.IS_REACT_ACT_ENVIRONMENT = true;

let container: HTMLDivElement;
let root: Root;
let selectTier: (() => void) | undefined;
let selectEngine: (() => void) | undefined;
let selectReference: (() => void) | undefined;
let selectRowScope: (() => void) | undefined;
let selectHardwareRowScope: (() => void) | undefined;
let prefetchTier: (() => void) | undefined;

function pageData(tier: OverviewTier): OverviewPageData {
  return {
    models: [],
    tier,
    engineScope: 'community',
    comparisonMode: 'hardware',
    referenceHardware: 'b200',
    modelScope: 'default',
    rowScope: 'all',
    hardwareRowScope: 'all',
    unchangedRowCount: 0,
    emptyRowCount: 0,
    historicalWindow: null,
  };
}

function Probe() {
  const navigation = useOverviewNavigation();
  const navigationError = useOverviewNavigationError();
  const data = useOverviewData();
  const reference = useOverviewReference();
  selectTier = () => navigation.push('/overview?tier=75', ['tier']);
  selectEngine = () => navigation.push('/overview?engine=all', ['engine']);
  selectReference = () => navigation.push('/overview?ref=b300', ['ref']);
  selectRowScope = () => navigation.push('/overview?compare=30d&rows=changed', ['rows']);
  selectHardwareRowScope = () => navigation.push('/overview?hwrows=priced', ['hwrows']);
  prefetchTier = () => navigation.prefetch('/overview?tier=75', ['tier']);
  return (
    <>
      <output data-testid="tier">{data.tier}</output>
      <output data-testid="reference">{reference}</output>
      <output data-testid="pending">{navigation.isPending ? 'pending' : 'settled'}</output>
      <output data-testid="error">{navigationError ? 'error' : 'ok'}</output>
    </>
  );
}

function renderProvider(data: OverviewPageData, href: string) {
  act(() => {
    root.render(
      <OverviewNavigationProvider initialData={data} initialHref={href}>
        <Probe />
      </OverviewNavigationProvider>,
    );
  });
}

function readProbe(testId: string): string | undefined {
  return container.querySelector(`[data-testid="${testId}"]`)?.textContent ?? undefined;
}

function deferredFetch() {
  const settlers: { resolve: (response: Response) => void; reject: (error: Error) => void }[] = [];
  const stub = vi.fn(
    () =>
      new Promise<Response>((resolve, reject) => {
        settlers.push({ resolve, reject });
      }),
  );
  stubGlobal('fetch', stub);
  return { stub, settlers };
}

beforeEach(() => {
  routerStub.push.mockClear();
  routerStub.replace.mockClear();
  window.history.replaceState({}, '', '/overview');
  container = document.createElement('div');
  document.body.append(container);
  root = createRoot(container);
});

afterEach(() => {
  act(() => root.unmount());
  container.remove();
  selectTier = undefined;
  selectEngine = undefined;
  selectReference = undefined;
  selectRowScope = undefined;
  selectHardwareRowScope = undefined;
  prefetchTier = undefined;
  unstubAllGlobals();
});

/**
 * A router navigation to `href` commits in a transition outside act(). Next pushes the URL in the
 * commit and `onCommit` runs there too, before React runs the departing provider's passive
 * cleanups in a later task. Resolves from the next page's passive effect, after those cleanups.
 */
function leaveFor(href: string, onCommit: () => void): Promise<void> {
  const { promise, resolve } = Promise.withResolvers<void>();
  function NextPage() {
    useLayoutEffect(() => {
      History.prototype.pushState.call(window.history, {}, '', href);
      onCommit();
    }, []);
    useEffect(() => resolve(), []);
    return null;
  }
  globalThis.IS_REACT_ACT_ENVIRONMENT = false;
  startTransition(() => root.render(<NextPage />));
  return promise.finally(() => {
    globalThis.IS_REACT_ACT_ENVIRONMENT = true;
  });
}

describe('OverviewNavigationProvider', () => {
  it('ignores an older selector response after fresh server props arrive', async () => {
    const { settlers } = deferredFetch();

    renderProvider(pageData(50), '/overview');
    act(() => selectTier?.());

    expect(fetch).toHaveBeenCalledWith('/api/v1/overview?tier=75', {
      headers: { Accept: 'application/json' },
    });

    window.history.replaceState({}, '', '/overview?tier=100');
    renderProvider(pageData(100), '/overview?tier=100');
    expect(readProbe('tier')).toBe('100');

    act(() => settlers[0]?.resolve(Response.json(pageData(75))));
    await settle();

    expect(readProbe('tier')).toBe('100');
  });

  it('leaves the next page entry alone when a selector response lands before the cleanups run', async () => {
    const { settlers } = deferredFetch();
    renderProvider(pageData(50), '/overview');
    act(() => selectTier?.());
    expect(window.location.search).toBe('?tier=75');

    await leaveFor('/inference?g_model=x', () => settlers[0]?.resolve(Response.json(pageData(75))));

    expect(window.location.pathname + window.location.search).toBe('/inference?g_model=x');
  });

  it('leaves the other locale entry alone when a selector response lands after a language switch', async () => {
    const { settlers } = deferredFetch();
    renderProvider(pageData(50), '/overview');
    act(() => selectTier?.());

    await leaveFor('/zh/overview', () => settlers[0]?.resolve(Response.json(pageData(75))));

    expect(window.location.pathname + window.location.search).toBe('/zh/overview');
  });

  it('does not write history or route after the provider unmounts', async () => {
    const { settlers } = deferredFetch();
    const replaceState = vi.spyOn(History.prototype, 'replaceState');

    renderProvider(pageData(50), '/overview');
    act(() => selectTier?.());
    replaceState.mockClear();

    act(() => root.unmount());

    act(() => settlers[0]?.reject(new Error('network down')));
    await settle();

    expect(routerStub.push).not.toHaveBeenCalled();
    expect(routerStub.replace).not.toHaveBeenCalled();
    expect(replaceState).not.toHaveBeenCalled();
    replaceState.mockRestore();
  });

  it('keeps a failed selector entry without falling back to router navigation', async () => {
    const { settlers } = deferredFetch();
    const searchEvents: string[] = [];
    const onSearchChange = (event: Event) => {
      if (event instanceof CustomEvent && typeof event.detail === 'string') {
        searchEvents.push(event.detail);
      }
    };
    window.addEventListener(CLIENT_SEARCH_CHANGE_EVENT, onSearchChange);

    renderProvider(pageData(50), '/overview');
    act(() => selectTier?.());

    act(() => settlers[0]?.reject(new Error('network down')));
    await settle();

    window.removeEventListener(CLIENT_SEARCH_CHANGE_EVENT, onSearchChange);

    expect(routerStub.replace).not.toHaveBeenCalled();
    expect(routerStub.push).not.toHaveBeenCalled();
    expect(window.location.search).toBe('?tier=75');
    expect(searchEvents).toEqual(['?tier=75']);
    expect(readProbe('tier')).toBe('50');
    expect(readProbe('pending')).toBe('settled');
    expect(readProbe('error')).toBe('error');
  });

  it('pushes one history entry when the same selection repeats while pending', () => {
    deferredFetch();

    renderProvider(pageData(50), '/overview');
    const before = window.history.length;
    act(() => selectTier?.());
    act(() => selectTier?.());

    expect(window.history.length - before).toBe(1);
    expect(window.location.search).toBe('?tier=75');
    expect(fetch).toHaveBeenCalledTimes(1);
  });

  it('retains the last data and history when a popstate request fails, then clears the error', async () => {
    renderProvider(pageData(50), '/overview');

    const { settlers } = deferredFetch();
    window.history.pushState({}, '', '/overview?tier=75');
    const reload = vi.fn();
    stubGlobal('location', {
      ...window.location,
      pathname: '/overview',
      search: '?tier=75',
      hash: '',
      origin: 'http://localhost',
      reload,
    });
    const replaceState = vi.spyOn(History.prototype, 'replaceState');
    const pushState = vi.spyOn(History.prototype, 'pushState');
    replaceState.mockClear();
    pushState.mockClear();
    const historyLength = window.history.length;

    act(() => window.dispatchEvent(new PopStateEvent('popstate')));
    await settle();
    act(() => settlers[0]?.reject(new Error('network down')));
    await settle();

    expect(reload).not.toHaveBeenCalled();
    expect(routerStub.push).not.toHaveBeenCalled();
    expect(routerStub.replace).not.toHaveBeenCalled();
    expect(pushState).not.toHaveBeenCalled();
    expect(replaceState).not.toHaveBeenCalled();
    expect(window.history.length).toBe(historyLength);
    expect(window.location.search).toBe('?tier=75');
    expect(readProbe('tier')).toBe('50');
    expect(readProbe('pending')).toBe('settled');
    expect(readProbe('error')).toBe('error');

    window.history.replaceState({}, '', '/overview?tier=100');
    act(() => window.dispatchEvent(new PopStateEvent('popstate')));
    await settle();

    expect(readProbe('pending')).toBe('pending');
    expect(readProbe('error')).toBe('ok');

    act(() => settlers[1]?.resolve(Response.json(pageData(100))));
    await settle();

    expect(readProbe('tier')).toBe('100');
    expect(readProbe('error')).toBe('ok');
    replaceState.mockRestore();
    pushState.mockRestore();
  });

  it('fetches on a cache-miss popstate and ignores non-overview routes', async () => {
    renderProvider(pageData(50), '/overview');
    const { stub, settlers } = deferredFetch();

    window.history.replaceState({}, '', '/overview?tier=75');
    act(() => window.dispatchEvent(new PopStateEvent('popstate')));
    await settle();
    act(() => settlers[0]?.resolve(Response.json(pageData(75))));
    await settle();

    expect(stub).toHaveBeenCalledWith('/api/v1/overview?tier=75', {
      headers: { Accept: 'application/json' },
    });
    expect(readProbe('tier')).toBe('75');

    stub.mockClear();
    window.history.replaceState({}, '', '/infx/inference');
    act(() => {
      window.dispatchEvent(new PopStateEvent('popstate'));
    });
    expect(stub).not.toHaveBeenCalled();
  });

  it('commits a /zh/overview popstate', async () => {
    renderProvider(pageData(50), '/zh/overview');
    const { stub, settlers } = deferredFetch();

    window.history.replaceState({}, '', '/zh/overview?tier=75');
    act(() => window.dispatchEvent(new PopStateEvent('popstate')));
    await settle();
    act(() => settlers[0]?.resolve(Response.json(pageData(75))));
    await settle();

    expect(stub).toHaveBeenCalledWith('/api/v1/overview?tier=75', {
      headers: { Accept: 'application/json' },
    });
    expect(readProbe('tier')).toBe('75');
  });

  it('coalesces repeated prefetches of one href', () => {
    deferredFetch();

    renderProvider(pageData(50), '/overview');
    act(() => prefetchTier?.());
    act(() => prefetchTier?.());
    act(() => selectTier?.());

    expect(fetch).toHaveBeenCalledTimes(1);
  });

  it('refetches after a failed prefetch', async () => {
    const stub = vi
      .fn()
      .mockRejectedValueOnce(new Error('network down'))
      .mockResolvedValueOnce(Response.json(pageData(75)));
    stubGlobal('fetch', stub);

    renderProvider(pageData(50), '/overview');
    act(() => prefetchTier?.());
    await settle();
    act(() => selectTier?.());
    await settle();

    expect(stub).toHaveBeenCalledTimes(2);
    expect(readProbe('tier')).toBe('75');
  });

  it('lets the last of two overlapping selections win', async () => {
    const { settlers } = deferredFetch();

    renderProvider(pageData(50), '/overview');
    act(() => selectTier?.());
    act(() => selectEngine?.());

    act(() => settlers[1]?.resolve(Response.json({ ...pageData(50), engineScope: 'all' })));
    await settle();
    act(() => settlers[0]?.resolve(Response.json(pageData(75))));
    await settle();

    expect(readProbe('tier')).toBe('50');
    expect(window.location.search).toBe('?tier=75&engine=all');
  });

  it('reports a pending window that closes when the response lands', async () => {
    const { settlers } = deferredFetch();

    renderProvider(pageData(50), '/overview');
    expect(readProbe('pending')).toBe('settled');

    act(() => selectTier?.());
    expect(readProbe('pending')).toBe('pending');

    act(() => settlers[0]?.resolve(Response.json(pageData(75))));
    await settle();

    expect(readProbe('pending')).toBe('settled');
    expect(readProbe('tier')).toBe('75');
  });

  it('keys the cache by canonical data identity', async () => {
    const stub = vi.fn().mockResolvedValue(Response.json(pageData(50)));
    stubGlobal('fetch', stub);

    window.history.replaceState({}, '', '/overview?tier=50&utm_source=x');
    renderProvider(pageData(50), '/overview?tier=50');

    act(() => selectReference?.());
    await settle();

    expect(stub).not.toHaveBeenCalled();
    expect(readProbe('reference')).toBe('b300');
  });

  it('does not report a load for a reference-only change', async () => {
    const { stub } = deferredFetch();

    renderProvider(pageData(50), '/overview');
    act(() => selectReference?.());
    // The reference comes from the cached page, whose promise still resolves asynchronously.
    await settle();

    expect(stub).not.toHaveBeenCalled();
    expect(readProbe('reference')).toBe('b300');
    expect(readProbe('pending')).toBe('settled');
  });

  it('keeps a reference chosen while a failing selection was in flight', async () => {
    const { settlers } = deferredFetch();

    renderProvider(pageData(50), '/overview');
    act(() => selectTier?.());
    act(() => selectReference?.());

    act(() => settlers[0]?.reject(new Error('network down')));
    await settle();

    expect(settlers).toHaveLength(1);
    expect(routerStub.replace).not.toHaveBeenCalled();
    expect(readProbe('tier')).toBe('50');
    expect(readProbe('reference')).toBe('b300');
  });

  it('loads full history rows before applying UI visibility and row scope', () => {
    deferredFetch();

    window.history.replaceState({}, '', '/overview?compare=30d');
    renderProvider(pageData(50), '/overview?compare=30d');
    act(() => selectRowScope?.());

    expect(fetch).toHaveBeenCalledWith('/api/v1/overview', {
      headers: { Accept: 'application/json' },
    });
    expect(readProbe('pending')).toBe('pending');
  });

  it('loads full hardware rows before applying UI visibility and row scope', () => {
    deferredFetch();

    renderProvider(pageData(50), '/overview');
    act(() => selectHardwareRowScope?.());

    expect(fetch).toHaveBeenCalledWith('/api/v1/overview', {
      headers: { Accept: 'application/json' },
    });
    expect(readProbe('pending')).toBe('pending');
  });

  it('preserves unknown params and the fragment on the first selection', () => {
    deferredFetch();

    window.history.replaceState({}, '', '/overview?utm_source=x#frag');
    renderProvider(pageData(50), '/overview');
    act(() => selectTier?.());

    expect(`${window.location.search}${window.location.hash}`).toBe('?tier=75&utm_source=x#frag');
    expect(fetch).toHaveBeenCalledWith('/api/v1/overview?tier=75', {
      headers: { Accept: 'application/json' },
    });
  });

  it('loads the controls a shared URL asks for when the default page mounts', async () => {
    const { stub, settlers } = deferredFetch();
    const pushState = vi.spyOn(History.prototype, 'pushState');

    window.history.replaceState({}, '', '/overview?tier=75&utm_source=x');
    renderProvider(pageData(50), '/overview');

    expect(stub).toHaveBeenCalledWith('/api/v1/overview?tier=75', {
      headers: { Accept: 'application/json' },
    });
    expect(readProbe('tier')).toBe('50');
    expect(readProbe('pending')).toBe('pending');

    act(() => settlers[0]?.resolve(Response.json(pageData(75))));
    await settle();

    expect(readProbe('tier')).toBe('75');
    expect(readProbe('pending')).toBe('settled');
    expect(window.location.search).toBe('?tier=75&utm_source=x');
    expect(pushState).not.toHaveBeenCalled();
    pushState.mockRestore();
  });

  it('does not refetch when the URL already matches the prerendered controls', () => {
    const { stub } = deferredFetch();

    window.history.replaceState({}, '', '/overview?tier=100&ref=b300');
    renderProvider({ ...pageData(100), comparisonMode: '30d' }, '/overview');

    expect(stub).not.toHaveBeenCalled();
    expect(readProbe('reference')).toBe('b300');
  });
});
