// @test-environment jsdom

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
import { EXPLORER_BASE_PATH } from '@/lib/agentic-workload-explorer/paths';
import { useSession } from '@/lib/agentic-workload-explorer/session-context';

let currentPath = '';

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
  useParams: () => ({ id: 'S1' }),
  usePathname: () => currentPath,
  useRouter: () => ({ push: () => {}, replace: () => {}, prefetch: () => {} }),
  useSearchParams: () => new URLSearchParams(),
}));

import SessionLayout from '@/components/agentic-workload-explorer/views/session-detail-layout';

class ControlledIntersectionObserver {
  static instances: ControlledIntersectionObserver[] = [];
  /** The end of the list stays on screen, which a browser reports on every observe. */
  static inView = false;
  target: Element | null = null;
  private readonly callback: IntersectionObserverCallback;
  constructor(callback: IntersectionObserverCallback) {
    this.callback = callback;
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
  takeRecords() {
    return [];
  }
  intersect() {
    this.callback(
      [{ isIntersecting: true, target: this.target } as unknown as IntersectionObserverEntry],
      this as unknown as IntersectionObserver,
    );
  }
}

const TOTAL = 150;
const session = {
  id: 'S1',
  clientId: 'c',
  startedAt: '2026-07-06T10:00:00.000Z',
  lastActiveAt: '2026-07-06T10:01:00.000Z',
  metadata: null,
  clientApiKeyHash: 'k',
  privacyMode: 'anon',
  minTraceVersion: 1,
  maxTraceVersion: 1,
  usage: {
    requestCount: TOTAL,
    totalInputTokens: 1,
    totalOutputTokens: 1,
    totalCacheCreation: 0,
    totalCacheRead: 0,
    totalCost: 0,
  },
};

interface Pending {
  url: URL;
  answer: () => void;
  fail: (status?: number) => void;
}
let pending: Pending[];
let container: HTMLDivElement;
let root: Root;
let shown: { id: string; hash: boolean }[] | null;
const client = new QueryClient();

beforeEach(() => {
  currentPath = `${EXPLORER_BASE_PATH}/sessions/S1/conversation`;
  ControlledIntersectionObserver.instances = [];
  ControlledIntersectionObserver.inView = false;
  pending = [];
  shown = null;
  stubGlobal('IntersectionObserver', ControlledIntersectionObserver);
  stubGlobal('IS_REACT_ACT_ENVIRONMENT', true);
  stubGlobal(
    'fetch',
    vi.fn((input: string) => {
      const url = new URL(input, 'http://x');
      const offset = Number(url.searchParams.get('offset'));
      const limit = Number(url.searchParams.get('limit'));
      const desc = url.searchParams.get('sort') === 'desc';
      const hash = url.searchParams.get('hashes') !== '0';
      const { promise, resolve } = Promise.withResolvers<Response>();
      const requests = Array.from({ length: Math.min(limit, TOTAL - offset) }, (_, k) => ({
        id: `r-${desc ? TOTAL - 1 - offset - k : offset + k}`,
        hashIds: hash ? ['h'] : null,
      }));
      pending.push({
        url,
        answer: () =>
          resolve({
            ok: true,
            status: 200,
            json: () => Promise.resolve({ session, requests, total: TOTAL, limit, offset }),
          } as Response),
        fail: (status = 500) => resolve({ ok: false, status } as Response),
      });
      return promise;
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

async function settle(action: () => void = () => {}) {
  await act(async () => {
    action();
    for (let i = 0; i < 8; i++) await Promise.resolve();
  });
}

function Probe() {
  const { requests } = useSession();
  shown = requests.map((r) => ({ id: r.id, hash: r.hashIds !== null }));
  return null;
}

function render() {
  root.render(
    <QueryClientProvider client={client}>
      <SessionLayout>
        <Probe />
      </SessionLayout>
    </QueryClientProvider>,
  );
}

function click(name: string) {
  const target = [...container.querySelectorAll('button')].find(
    (b) => b.textContent?.trim() === name,
  );
  if (!target) throw new Error(`no ${name} button`);
  target.dispatchEvent(new MouseEvent('click', { bubbles: true, cancelable: true }));
}

const sentinel = () => ControlledIntersectionObserver.instances.find((o) => o.target)!;
const ids = () => shown!.map((r) => r.id);

describe('SessionLayout', () => {
  it('says the session is missing after one 404', async () => {
    await settle(render);
    await settle(() => pending[0].fail(404));

    expect(pending).toHaveLength(1);
    expect(container.textContent).toContain('Session not found');
  });

  it('offers a retry when the session fails to load for another reason', async () => {
    await settle(render);
    for (let i = 0; i < pending.length && i < 40; i++) await settle(pending[i].fail);

    expect(container.textContent).not.toContain('Session not found');
    expect(container.textContent).toContain('Failed to load session');

    await settle(() => click('Retry'));
    await settle(() => pending.at(-1)!.answer());
    expect(ids()).toHaveLength(100);
  });

  it('keeps the list when the already selected Oldest order is pressed again', async () => {
    await settle(render);
    await settle(() => pending[0].answer());
    expect(ids()).toHaveLength(100);

    await settle(() => click('Oldest'));

    expect(pending).toHaveLength(1);
    expect(ids()).toHaveLength(100);
    expect(container.textContent).toContain('100 / 150');
  });

  it('shows the list oldest first when Oldest is pressed after a hash reload of a reversed list', async () => {
    await settle(render);
    await settle(() => pending[0].answer());
    await settle(() => sentinel().intersect());
    await settle(() => pending[1].answer());
    expect(ids()).toHaveLength(TOTAL);
    // Everything is loaded, so Newest reverses on the client.
    await settle(() => click('Newest'));
    expect(pending).toHaveLength(2);
    // A hash tab reloads the first page oldest first.
    currentPath = `${EXPLORER_BASE_PATH}/sessions/S1/raw`;
    await settle(render);
    await settle(() => pending[2].answer());

    await settle(() => click('Oldest'));

    expect(container.textContent).toContain('100 / 150');
    expect(ids()).toEqual(Array.from({ length: 100 }, (_, k) => `r-${k}`));
  });

  it('drops a page requested oldest first that lands after Newest is picked', async () => {
    await settle(render);
    await settle(() => pending[0].answer());
    await settle(() => sentinel().intersect());
    expect(pending[1].url.searchParams.get('offset')).toBe('100');
    await settle(() => click('Newest'));
    expect(pending[2].url.searchParams.get('sort')).toBe('desc');

    await settle(() => pending[2].answer());
    await settle(() => pending[1].answer());

    expect(ids()).toEqual(Array.from({ length: 100 }, (_, k) => `r-${TOTAL - 1 - k}`));
    expect(container.textContent).toContain('100 / 150');
  });

  it('asks for a failed page again only after a pause, at the full page size', async () => {
    useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] });
    ControlledIntersectionObserver.inView = true;
    await settle(render);
    await settle(() => pending[0].answer());

    // The server fails at every page size the layout falls back to.
    let next = 1;
    while (next < pending.length && next < 40) {
      const { fail } = pending[next++];
      await settle(fail);
    }
    expect(next).toBeLessThan(40);
    expect(pending[next - 1].url.searchParams.get('limit')).toBe('1');

    await settle(() => advanceTimersByTime(2000));
    expect(pending[next].url.searchParams.get('offset')).toBe('100');
    expect(pending[next].url.searchParams.get('limit')).toBe('100');
    await settle(() => pending[next].answer());
    expect(ids()).toHaveLength(TOTAL);
  });

  it('drops a page without hash ids that lands after a hash tab reloads the list', async () => {
    await settle(render);
    expect(pending[0].url.searchParams.get('hashes')).toBe('0');
    await settle(() => pending[0].answer());
    await settle(() => sentinel().intersect());
    expect(pending[1].url.searchParams.get('hashes')).toBe('0');
    currentPath = `${EXPLORER_BASE_PATH}/sessions/S1/raw`;
    await settle(render);
    expect(pending[2].url.searchParams.get('hashes')).toBeNull();

    await settle(() => pending[2].answer());
    await settle(() => pending[1].answer());

    expect(shown!.every((r) => r.hash)).toBe(true);
    expect(ids()).toHaveLength(100);
  });
});
