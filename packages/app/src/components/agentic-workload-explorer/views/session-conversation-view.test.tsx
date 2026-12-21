// @test-environment jsdom

import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { act, type AnchorHTMLAttributes, type ReactNode } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it, mock, vi } from 'bun:test';
import { stubGlobal, unstubAllGlobals } from '@/test/helpers';
import { EXPLORER_BASE_PATH } from '@/lib/agentic-workload-explorer/paths';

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
  usePathname: () => `${EXPLORER_BASE_PATH}/sessions/S1/conversation`,
  useRouter: () => ({ push: () => {}, replace: () => {}, prefetch: () => {} }),
  useSearchParams: () => new URLSearchParams(),
}));

import SessionLayout from '@/components/agentic-workload-explorer/views/session-detail-layout';
import ConversationPage from '@/components/agentic-workload-explorer/views/session-conversation-view';

class ControlledIntersectionObserver {
  static instances: ControlledIntersectionObserver[] = [];
  target: Element | null = null;
  private readonly callback: IntersectionObserverCallback;
  constructor(callback: IntersectionObserverCallback) {
    this.callback = callback;
    ControlledIntersectionObserver.instances.push(this);
  }
  observe(target: Element) {
    this.target = target;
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

const TOTAL = 350;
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

function requestRow(pos: number) {
  return {
    id: `r-${pos}`,
    timestamp: new Date(Date.UTC(2026, 6, 6, 10, 0, pos)).toISOString(),
    method: 'POST',
    endpoint: '/v1/messages',
    model: 'claude',
    requestBody: { messages: [{ role: 'user', content: `question ${pos}` }] },
    responseBody: null,
    responseStatusCode: 200,
    inputTokens: 1,
    outputTokens: 1,
    cacheWriteTokens: 0,
    cacheReadInputTokens: 0,
    durationMs: 10,
    ttftMs: null,
    tpotMs: null,
    isStreaming: false,
    isFastMode: null,
    hashIds: null,
    hashTokenCount: null,
    privacyMode: 'anon',
    subagentLabel: null,
    costUsd: null,
    requestHeaders: null,
    error: null,
    metadata: null,
  };
}

interface Pending {
  url: URL;
  answer: () => void;
}
let pending: Pending[];
// Pages at or past this offset answer 500, as the database did for pages that were too large.
let failFrom: number;
let failed: string[];
let frames: Map<number, FrameRequestCallback>;
let nextFrame = 0;
let scrolls: string[];
let container: HTMLDivElement;
let root: Root;
const client = new QueryClient();

beforeEach(() => {
  ControlledIntersectionObserver.instances = [];
  pending = [];
  failFrom = Infinity;
  failed = [];
  frames = new Map();
  scrolls = [];
  window.location.hash = '';
  stubGlobal('IntersectionObserver', ControlledIntersectionObserver);
  stubGlobal('IS_REACT_ACT_ENVIRONMENT', true);
  stubGlobal('requestAnimationFrame', (f: FrameRequestCallback) => {
    nextFrame += 1;
    frames.set(nextFrame, f);
    return nextFrame;
  });
  stubGlobal('cancelAnimationFrame', (id: number) => frames.delete(id));
  Element.prototype.scrollIntoView = function scrollIntoView(this: Element) {
    scrolls.push(this.id);
  };
  stubGlobal(
    'fetch',
    vi.fn((input: string) => {
      const url = new URL(input, 'http://x');
      const offset = Number(url.searchParams.get('offset'));
      const limit = Number(url.searchParams.get('limit'));
      if (offset >= failFrom) {
        failed.push(`${offset}/${limit}`);
        return Promise.resolve({ ok: false, status: 500 } as Response);
      }
      const { promise, resolve } = Promise.withResolvers<Response>();
      const requests = Array.from({ length: Math.min(limit, TOTAL - offset) }, (_, k) =>
        requestRow(offset + k),
      );
      pending.push({
        url,
        answer: () =>
          resolve({
            ok: true,
            status: 200,
            json: () => Promise.resolve({ session, requests, total: TOTAL, limit, offset }),
          } as Response),
      });
      return promise;
    }),
  );
  container = document.createElement('div');
  document.body.append(container);
  root = createRoot(container);
});

afterEach(() => {
  act(() => root.unmount());
  container.remove();
  unstubAllGlobals();
  vi.restoreAllMocks();
});

async function settle(action: () => void = () => {}) {
  await act(async () => {
    action();
    for (let i = 0; i < 8; i++) await Promise.resolve();
  });
}

async function flushFrames() {
  await settle(() => {
    const due = [...frames.values()];
    frames.clear();
    for (const f of due) f(0);
  });
}

function render() {
  root.render(
    <QueryClientProvider client={client}>
      <SessionLayout>
        <ConversationPage />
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

async function answerFrom(index: number) {
  for (let i = index; i < pending.length; i++) {
    await settle(pending[i].answer);
    await flushFrames();
  }
}

const loaded = () => container.textContent?.match(/(?<n>\d+) \/ 350/u)?.groups?.n;
const replayControls = () => container.querySelector('input[type="range"]');
const loadingAll = () => container.textContent?.includes('Loading all requests') ?? false;
const offsets = () => pending.map((p) => p.url.searchParams.get('offset'));

describe('ConversationPage', () => {
  it('shows the replay controls only once every request is loaded', async () => {
    await settle(render);
    await settle(() => pending[0].answer());

    await settle(() => click('Replay'));
    await settle(() => pending[1].answer());
    await flushFrames();
    expect(loaded()).toBe('200');
    expect(replayControls()).toBeNull();
    expect(loadingAll()).toBe(true);

    await answerFrom(2);
    expect(offsets()).toEqual(['0', '100', '200', '300']);
    expect(loaded()).toBe('350');
    expect(replayControls()).not.toBeNull();
    expect(loadingAll()).toBe(false);
  });

  it('drops the loading note on leaving replay mid-load and waits again on re-entry', async () => {
    await settle(render);
    await settle(() => pending[0].answer());
    await settle(() => click('Replay'));
    await settle(() => click('Exit Replay'));
    expect(loadingAll()).toBe(false);
    await settle(() => pending[1].answer());
    await flushFrames();
    expect(pending).toHaveLength(2);

    await settle(() => click('Replay'));
    await flushFrames();

    expect(loaded()).toBe('200');
    expect(loadingAll()).toBe(true);
    expect(replayControls()).toBeNull();
    expect(offsets().at(-1)).toBe('200');
  });

  it('leaves replay when a page fails while loading every request', async () => {
    vi.spyOn(console, 'error').mockImplementation(() => {});
    await settle(render);
    await settle(() => pending[0].answer());
    failFrom = 100;

    await settle(() => click('Replay'));
    for (let i = 0; i < 5; i++) await settle();
    await flushFrames();

    expect(failed).toEqual(['100/100', '100/50', '100/25', '100/12', '100/6', '100/3', '100/1']);
    expect(loadingAll()).toBe(false);
    expect(replayControls()).toBeNull();
    expect(container.textContent).toContain('Replay');
    expect(container.textContent).not.toContain('Exit Replay');
  });

  it('requests a failing page once while jumping to a linked request', async () => {
    vi.spyOn(console, 'error').mockImplementation(() => {});
    window.location.hash = '#req-r-200';
    await settle(render);
    await settle(() => pending[0].answer());
    failFrom = 100;

    for (let i = 0; i < 5; i++) await flushFrames();

    expect(failed).toEqual(['100/100', '100/50', '100/25', '100/12', '100/6', '100/3', '100/1']);
    expect(scrolls).toEqual([]);
  });

  it('lists each request once when replay starts while the sentinel is loading', async () => {
    await settle(render);
    await settle(() => pending[0].answer());
    const sentinel = ControlledIntersectionObserver.instances.find((o) => o.target)!;
    await settle(() => sentinel.intersect());

    await settle(() => click('Replay'));
    await answerFrom(1);

    expect(offsets()).toEqual(['0', '100', '200', '300']);
    expect(loaded()).toBe('350');
  });

  it('scrolls to the linked request once while more pages load', async () => {
    window.location.hash = '#req-r-5';
    await settle(render);
    await settle(() => pending[0].answer());
    await flushFrames();
    expect(scrolls).toEqual(['req-r-5']);

    const sentinel = ControlledIntersectionObserver.instances.find((o) => o.target)!;
    await settle(() => sentinel.intersect());
    await flushFrames();
    await answerFrom(1);

    expect(loaded()).toBe('200');
    expect(scrolls).toEqual(['req-r-5']);
  });
});
