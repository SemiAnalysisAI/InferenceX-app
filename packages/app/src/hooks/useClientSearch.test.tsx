// @test-environment jsdom
import { act, createElement, useInsertionEffect } from 'react';
import { createRoot } from 'react-dom/client';
import { renderToString } from 'react-dom/server';
import { afterEach, describe, expect, it, vi } from 'bun:test';

import { CLIENT_SEARCH_CHANGE_EVENT, replaceClientPathname } from '@/lib/routing/client-navigation';
import { useClientPathname } from './useClientPathname';

import { useClientRouteSearch, useClientSearch } from './useClientSearch';

afterEach(() => {
  window.history.replaceState({}, '', '/');
  vi.restoreAllMocks();
});

function SearchProbe({ id }: { id: string }) {
  const search = useClientSearch();
  return createElement('output', { id }, search);
}

function RouteProbe() {
  const pathname = useClientPathname('/infx/profit-estimator/deepseek-v4');
  const search = useClientSearch();
  const filters = useClientRouteSearch();
  return createElement('output', { 'data-filters': filters }, `${pathname}${search}`);
}

// Stands in for the Next router, which writes the new URL in an insertion effect at commit
// and dispatches no event.
function RouterHistory({ href }: { href: string }) {
  useInsertionEffect(() => {
    if (`${window.location.pathname}${window.location.search}` !== href)
      window.history.pushState(null, '', href);
  }, [href]);
  return null;
}

function KeptProbe() {
  const search = useClientSearch();
  const filters = useClientRouteSearch();
  return createElement('output', { 'data-filters': filters }, search);
}

function RoutedPage({ href }: { href: string }) {
  return createElement(
    'div',
    null,
    createElement(RouterHistory, { href }),
    createElement(KeptProbe),
  );
}

describe('useClientSearch', () => {
  it('a consumer kept across a router navigation reads the new search', () => {
    window.history.replaceState({}, '', '/infx/evaluation?unofficialruns=42');
    const container = document.createElement('div');
    const root = createRoot(container);
    act(() =>
      root.render(createElement(RoutedPage, { href: '/infx/evaluation?unofficialruns=42' })),
    );
    expect(container.textContent).toBe('?unofficialruns=42');
    act(() => root.render(createElement(RoutedPage, { href: '/infx/inference/deepseek-v4-pro' })));
    expect(window.location.search).toBe('');
    expect(container.textContent).toBe('');
    expect(container.querySelector('output')?.dataset.filters).toBe('');
    act(() => root.unmount());
  });

  it('keeps encoded route state in the live pathname, not navigation query strings', () => {
    window.history.replaceState({}, '', '/infx/profit-estimator/deepseek-v4?utm_campaign=test');
    const container = document.createElement('div');
    const root = createRoot(container);
    act(() => root.render(createElement(RouteProbe)));
    const path = '/infx/profit-estimator/deepseek-v4/precision/fp4%2Cfp8/unofficial-runs/123%2C456';
    act(() => replaceClientPathname(path));
    expect(window.location.pathname).toBe(path);
    expect(container.textContent).toBe(`${path}?utm_campaign=test`);
    const filters = new URLSearchParams(container.querySelector('output')?.dataset.filters ?? '');
    expect(filters.get('i_prec')).toBe('fp4,fp8');
    expect(filters.get('unofficialruns')).toBe('123,456');
    expect(window.location.search).toBe('?utm_campaign=test');
    act(() => root.unmount());
  });

  it('uses the empty server snapshot during hydration rendering', () => {
    window.history.replaceState({}, '', '/infx/inference?unofficialrun=123');
    expect(renderToString(createElement(SearchProbe, { id: 'server' }))).toContain(
      '<output id="server"></output>',
    );
  });

  it('shares one pair of browser listeners across subscribers', () => {
    const addEventListener = vi.spyOn(window, 'addEventListener');
    const container = document.createElement('div');
    const root = createRoot(container);
    act(() => {
      root.render(
        createElement(
          'div',
          null,
          createElement(SearchProbe, { id: 'first' }),
          createElement(SearchProbe, { id: 'second' }),
        ),
      );
    });

    expect(addEventListener.mock.calls.filter(([event]) => event === 'popstate')).toHaveLength(1);
    expect(
      addEventListener.mock.calls.filter(([event]) => event === CLIENT_SEARCH_CHANGE_EVENT),
    ).toHaveLength(1);
    act(() => root.unmount());
  });

  it('updates every subscriber for explicit search writes and back/forward events', () => {
    const container = document.createElement('div');
    const root = createRoot(container);
    act(() => {
      root.render(
        createElement(
          'div',
          null,
          createElement(SearchProbe, { id: 'first' }),
          createElement(SearchProbe, { id: 'second' }),
        ),
      );
    });

    act(() => {
      window.history.pushState({}, '', '/infx/inference?unofficialruns=1,2');
      window.dispatchEvent(new CustomEvent(CLIENT_SEARCH_CHANGE_EVENT));
    });
    expect(container.querySelector('#first')?.textContent).toBe('?unofficialruns=1,2');
    expect(container.querySelector('#second')?.textContent).toBe('?unofficialruns=1,2');

    act(() => {
      window.history.replaceState({}, '', '/infx/inference?unofficialruns=1');
      window.dispatchEvent(new PopStateEvent('popstate'));
    });
    expect(container.querySelector('#first')?.textContent).toBe('?unofficialruns=1');
    expect(container.querySelector('#second')?.textContent).toBe('?unofficialruns=1');
    act(() => root.unmount());
  });
});
