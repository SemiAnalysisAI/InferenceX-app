import { describe, it, expect, vi, beforeEach, afterEach } from 'bun:test';
import {
  advanceTimersByTime,
  stubGlobal,
  unstubAllGlobals,
  useFakeTimers,
  useRealTimers,
} from '@/test/helpers';

import {
  CLIENT_PATHNAME_CHANGE_EVENT,
  isPageviewPathnameChange,
  navigateInApp,
  replaceClientPathname,
  replaceRouterPathname,
  stayOnPage,
} from '@/lib/routing/client-navigation';

import type { MouseEvent } from 'react';

function makeEvent(overrides: Partial<MouseEvent<HTMLAnchorElement>> = {}) {
  const preventDefault = vi.fn();
  return {
    event: {
      defaultPrevented: false,
      button: 0,
      metaKey: false,
      ctrlKey: false,
      shiftKey: false,
      altKey: false,
      currentTarget: { target: '' } as HTMLAnchorElement,
      preventDefault,
      ...overrides,
    } as unknown as MouseEvent<HTMLAnchorElement>,
    preventDefault,
  };
}

const BROWSER_CLICKS: [string, Partial<MouseEvent<HTMLAnchorElement>>][] = [
  ['defaultPrevented', { defaultPrevented: true }],
  ['non-primary button', { button: 1 }],
  ['metaKey', { metaKey: true }],
  ['ctrlKey', { ctrlKey: true }],
  ['shiftKey', { shiftKey: true }],
  ['altKey', { altKey: true }],
  ['anchor target', { currentTarget: { target: '_blank' } as HTMLAnchorElement }],
];

describe('navigateInApp', () => {
  beforeEach(() => {
    useFakeTimers();
    stubGlobal('window', {
      location: { pathname: '/', origin: 'https://example.com' },
      setTimeout: setTimeout.bind(globalThis),
    });
  });

  afterEach(() => {
    useRealTimers();
    unstubAllGlobals();
  });

  it('pushes the route exactly once — no timer-based re-push', () => {
    const router = { push: vi.fn() };
    const { event, preventDefault } = makeEvent();

    navigateInApp(event, router, '/infx/inference/kimi-k3');
    expect(preventDefault).toHaveBeenCalledTimes(1);
    expect(router.push).toHaveBeenCalledTimes(1);
    expect(router.push).toHaveBeenCalledWith('/infx/inference/kimi-k3');

    advanceTimersByTime(5000);
    expect(router.push).toHaveBeenCalledTimes(1);
  });

  it.each(BROWSER_CLICKS)('leaves %s clicks to the browser', (_label, overrides) => {
    const router = { push: vi.fn() };
    const { event, preventDefault } = makeEvent(overrides);

    navigateInApp(event, router, '/infx/inference/kimi-k3');
    advanceTimersByTime(5000);

    expect(preventDefault).not.toHaveBeenCalled();
    expect(router.push).not.toHaveBeenCalled();
  });
});

describe('address rewrites', () => {
  let pathnameEvents: Event[];
  const assign = vi.fn();

  beforeEach(() => {
    pathnameEvents = [];
    assign.mockClear();
    const location = {
      pathname: '/profit/dsr1',
      search: '',
      hash: '',
      origin: 'https://example.com',
      assign,
    };
    const replaceState = (_state: unknown, _title: string, href: string) => {
      const url = new URL(href, location.origin);
      location.pathname = url.pathname;
      location.search = url.search;
    };
    stubGlobal('History', { prototype: { replaceState } });
    stubGlobal('window', {
      location,
      history: { state: null, replaceState },
      dispatchEvent: (event: Event) => {
        if (event.type === CLIENT_PATHNAME_CHANGE_EVENT) pathnameEvents.push(event);
        return true;
      },
    });
  });

  afterEach(() => {
    unstubAllGlobals();
  });

  it('does not mark filter-driven path rewrites as pageviews', () => {
    replaceClientPathname('/profit/dsr1/h100');
    expect(pathnameEvents).toHaveLength(1);
    expect(pathnameEvents.filter(isPageviewPathnameChange)).toHaveLength(0);
  });

  it('marks a model switch as exactly one pageview', () => {
    replaceClientPathname('/infx/inference/kimi-k3', [], { pageview: true });
    expect(pathnameEvents.filter(isPageviewPathnameChange)).toHaveLength(1);
  });

  it('marks router model switches as a pageview only when requested', () => {
    replaceRouterPathname('/infx/inference/kimi-k3', [], { pageview: true });
    replaceRouterPathname('/infx/inference/kimi-k3/b200');
    expect(pathnameEvents).toHaveLength(2);
    expect(pathnameEvents.filter(isPageviewPathnameChange)).toHaveLength(1);
  });

  it('opens a page again once the address has moved on, and stays on it otherwise', () => {
    const page = '/infx/inference/deepseek-v41-flash';
    replaceRouterPathname(page);
    const shown = makeEvent();
    expect(stayOnPage(shown.event, page, page)).toBe(true);
    expect(shown.preventDefault).toHaveBeenCalledTimes(1);
    expect(assign).not.toHaveBeenCalled();

    replaceRouterPathname('/infx/inference/kimi-k3');
    const left = makeEvent();
    expect(stayOnPage(left.event, page, page)).toBe(false);
    expect(left.preventDefault).toHaveBeenCalledTimes(1);
    expect(assign.mock.calls).toEqual([[page]]);
  });

  it.each(BROWSER_CLICKS)('leaves %s clicks on the shown page to the browser', (_, overrides) => {
    const { event, preventDefault } = makeEvent(overrides);
    expect(stayOnPage(event, '/profit/dsr1', '/profit/dsr1')).toBe(false);
    expect(preventDefault).not.toHaveBeenCalled();
  });
});
