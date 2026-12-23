// @test-environment jsdom

// Out-of-order list responses against the real SessionsPage and useInfiniteList.
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { act, type AnchorHTMLAttributes, type ReactNode } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it, mock, vi } from 'bun:test';
import {
  advanceTimersByTime,
  stubGlobal,
  unstubAllGlobals,
  useFakeTimers,
  useRealTimers,
} from '@/test/helpers';
import type { Session } from '@/lib/agentic-workload-explorer/api-types';

let currentParams = new URLSearchParams();

mock.module('next/link', () => ({
  default: ({
    href,
    children,
    prefetch: _prefetch,
    ...props
  }: { href: string; children: ReactNode; prefetch?: boolean | null } & Omit<
    AnchorHTMLAttributes<HTMLAnchorElement>,
    'href'
  >) => (
    <a href={href} {...props}>
      {children}
    </a>
  ),
}));

mock.module('next/navigation', () => ({
  usePathname: () => '/infx/agentic-workload-explorer/sessions',
  useRouter: () => ({ replace: () => {} }),
  useSearchParams: () => currentParams,
}));

import SessionsPage from '@/components/agentic-workload-explorer/views/sessions-view';

class ControlledIntersectionObserver implements IntersectionObserver {
  static instances: ControlledIntersectionObserver[] = [];
  /** The end of the list stays on screen, which a browser reports on every observe. */
  static inView = false;
  readonly root = null;
  readonly rootMargin: string;
  readonly scrollMargin = '0px';
  readonly thresholds = [0];
  target: Element | null = null;
  private readonly callback: IntersectionObserverCallback;
  constructor(callback: IntersectionObserverCallback, options?: IntersectionObserverInit) {
    this.callback = callback;
    this.rootMargin = options?.rootMargin ?? '0px';
    ControlledIntersectionObserver.instances.push(this);
  }
  observe(target: Element) {
    this.target = target;
    if (!ControlledIntersectionObserver.inView) return;
    queueMicrotask(() => {
      if (this.target) this.intersect();
    });
  }
  unobserve() {
    this.target = null;
  }
  disconnect() {
    this.target = null;
  }
  takeRecords(): IntersectionObserverEntry[] {
    return [];
  }
  intersect() {
    if (!this.target) throw new Error('disconnected');
    const target = this.target;
    this.callback(
      [
        {
          boundingClientRect: target.getBoundingClientRect(),
          intersectionRatio: 1,
          intersectionRect: target.getBoundingClientRect(),
          isIntersecting: true,
          rootBounds: null,
          target,
          time: 0,
        },
      ],
      this,
    );
  }
}

function makeSession(id: string): Session {
  return {
    id,
    clientId: 'client-1',
    startedAt: '2026-07-06T10:00:00.000Z',
    lastActiveAt: '2026-07-06T10:01:00.000Z',
    metadata: null,
    clientApiKeyHash: 'client-key-hash',
    requestCount: 21,
    totalInput: 300,
    totalCacheRead: 100,
    totalCacheWrite: 100,
    totalOutput: 50,
    totalCost: 0.01,
    privacyMode: 'anon',
  };
}

interface Pending {
  url: URL;
  resolve: (sessions: Session[], stats?: { total: number }) => void;
  fail: () => void;
  refuse: () => void;
}

let pending: Pending[];
let container: HTMLDivElement;
let root: Root;

beforeEach(() => {
  currentParams = new URLSearchParams();
  ControlledIntersectionObserver.instances = [];
  ControlledIntersectionObserver.inView = false;
  pending = [];
  stubGlobal('IntersectionObserver', ControlledIntersectionObserver);
  stubGlobal('IS_REACT_ACT_ENVIRONMENT', true);
  stubGlobal(
    'fetch',
    vi.fn((input: string | URL | Request) => {
      const url = new URL(String(input), 'http://x');
      return new Promise<Response>((resolve, reject) => {
        pending.push({
          url,
          fail: () => reject(new TypeError('Failed to fetch')),
          refuse: () =>
            resolve({
              ok: false,
              status: 500,
              json: () => Promise.resolve({ error: 'Internal server error' }),
            } as Response),
          resolve(sessions, stats) {
            resolve({
              ok: true,
              status: 200,
              json: () =>
                Promise.resolve({
                  sessions,
                  stats: { total: sessions.length, ...stats, last48h: 0, last7d: 0 },
                }),
            } as Response);
          },
        });
      });
    }),
  );
  container = document.createElement('div');
  document.body.append(container);
  root = createRoot(container);
});

afterEach(() => {
  useRealTimers();
  act(() => root.unmount());
  container.remove();
  unstubAllGlobals();
});

async function settle(action: () => void) {
  await act(async () => {
    action();
    for (let i = 0; i < 6; i++) await Promise.resolve();
  });
}

function render() {
  root.render(
    <QueryClientProvider client={new QueryClient()}>
      <SessionsPage />
    </QueryClientProvider>,
  );
}

// 50 rows, the page size, so hasMore stays true.
function rows(tag: string, from: number): Session[] {
  return Array.from({ length: 50 }, (_, i) => makeSession(`${tag}-${from + i}`));
}

function shownIds(): string[] {
  return [...container.querySelectorAll('span[title]')]
    .map((el) => el.getAttribute('title') ?? '')
    .filter((t) => /^(?:all|claude)-\d+$/u.test(t));
}

function scrollToBottom() {
  ControlledIntersectionObserver.instances.find((o) => o.target)?.intersect();
}

function retry() {
  const button = [...container.querySelectorAll('button')].find((b) => b.textContent === 'Retry');
  button!.dispatchEvent(new MouseEvent('click', { bubbles: true, cancelable: true }));
}

describe('SessionsPage failed responses', () => {
  beforeEach(() => {
    vi.spyOn(console, 'error').mockImplementation(() => {});
  });

  it('offers a retry when the first list fails', async () => {
    await settle(render);
    await settle(() => pending[0].refuse());
    expect(container.textContent).toContain('Failed to load sessions');
    expect(container.textContent).not.toContain('No sessions match these filters');

    await settle(retry);
    await settle(() => pending[1].resolve(rows('all', 0)));
    expect(shownIds()).toHaveLength(50);
    expect(container.textContent).not.toContain('Failed to load sessions');
  });

  it('does not leave the old rows under a new filter that failed', async () => {
    await settle(render);
    await settle(() => pending[0].resolve(rows('all', 0), { total: 999 }));
    currentParams = new URLSearchParams('harness=claude-code');
    await settle(render);
    await settle(() => pending[1].refuse());

    expect(shownIds()).toEqual([]);
    expect(container.textContent).not.toContain('999');
    expect(container.textContent).toContain('Failed to load sessions');
  });
});

describe('SessionsPage out-of-order responses', () => {
  it('keeps the current query list when an older query answers last', async () => {
    await settle(render);
    expect(pending).toHaveLength(1);
    // The filter changes, router.replace lands a new harness param.
    currentParams = new URLSearchParams('harness=claude-code');
    await settle(render);
    expect(pending).toHaveLength(2);
    expect(pending[1].url.searchParams.get('harness')).toBe('claude-code');
    // the new query answers first.
    await settle(() => pending[1].resolve(rows('claude', 0), { total: 7 }));
    expect(shownIds()[0]).toBe('claude-0');
    // the old query answers last.
    await settle(() => pending[0].resolve(rows('all', 0), { total: 999 }));
    const ids = shownIds();
    expect(ids.every((id) => id.startsWith('claude-'))).toBe(true);
  });

  it('drops a load more for the previous query', async () => {
    await settle(render);
    await settle(() => pending[0].resolve(rows('all', 0)));
    // Load more under the first query at offset 50.
    const observer = ControlledIntersectionObserver.instances.find((o) => o.target);
    expect(observer).toBeDefined();
    await settle(() => observer!.intersect());
    expect(pending).toHaveLength(2);
    expect(pending[1].url.searchParams.get('offset')).toBe('50');
    // The filter changes.
    currentParams = new URLSearchParams('harness=claude-code');
    await settle(render);
    expect(pending).toHaveLength(3);
    // The new query's reset answers, then the old loadMore.
    await settle(() => pending[2].resolve(rows('claude', 0)));
    await settle(() => pending[1].resolve(rows('all', 50)));
    const ids = shownIds();
    expect(ids.every((id) => id.startsWith('claude-'))).toBe(true);
  });

  it('asks for a failed page again only after a pause', async () => {
    useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] });
    ControlledIntersectionObserver.inView = true;
    await settle(render);
    await settle(() => pending[0].resolve(rows('all', 0)));
    for (let i = 1; i < pending.length && i < 20; i++) await settle(pending[i].fail);
    expect(pending).toHaveLength(2);

    await settle(() => advanceTimersByTime(2000));
    expect(pending).toHaveLength(3);
    await settle(() => pending[2].resolve(rows('all', 50).slice(0, 10)));
    expect(shownIds()).toHaveLength(60);
  });

  it('pages the new query without a gap after a filter change', async () => {
    await settle(render);
    await settle(() => pending[0].resolve(rows('all', 0)));
    // Two pages of the old query are shown, so apiOffset is 100.
    const first = ControlledIntersectionObserver.instances.find((o) => o.target);
    await settle(() => first!.intersect());
    await settle(() => pending[1].resolve(rows('all', 50)));
    expect(shownIds()).toHaveLength(100);
    // The filter changes; its reset is in flight.
    currentParams = new URLSearchParams('harness=claude-code');
    await settle(render);
    expect(pending).toHaveLength(3);
    // The reader is still at the bottom while the reset is in flight, then after it lands.
    const answerPage = async (request: Pending) => {
      await settle(() =>
        request.resolve(rows('claude', Number(request.url.searchParams.get('offset')))),
      );
    };
    await settle(scrollToBottom);
    const earlyMore = pending.slice(3);
    await answerPage(pending[2]);
    for (const request of earlyMore) await answerPage(request);
    await settle(scrollToBottom);
    for (const request of pending.slice(3 + earlyMore.length)) await answerPage(request);
    const ids = shownIds();
    expect(ids.length).toBeGreaterThan(50);
    expect(ids.map((id) => Number(id.split('-')[1]))).toEqual(
      Array.from({ length: ids.length }, (_, i) => i),
    );
  });
});
