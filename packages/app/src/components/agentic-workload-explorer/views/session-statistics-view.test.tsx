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
  usePathname: () => `${EXPLORER_BASE_PATH}/sessions/S1/statistics`,
  useRouter: () => ({ push: () => {}, replace: () => {}, prefetch: () => {} }),
  useSearchParams: () => new URLSearchParams(),
}));

// The d3 histogram does not draw in jsdom. Every entry has the same output value, so the real
// buildHistogram would also put them all in one bucket, which this button opens.
interface Entry {
  request: number;
  requestId?: string;
  value: number;
}
mock.module('@/components/agentic-workload-explorer/distribution-histogram', () => ({
  buildHistogram: (entries: Entry[]) =>
    entries.length === 0
      ? []
      : [{ min: entries[0].value, max: entries[0].value, entries: [...entries] }],
  DistributionHistogram: ({
    axisLabel,
    onBucketClick,
  }: {
    axisLabel: string;
    onBucketClick?: (i: number) => void;
  }) => (
    <button type="button" onClick={() => onBucketClick?.(0)}>
      {`bucket ${axisLabel}`}
    </button>
  ),
}));

import SessionLayout from '@/components/agentic-workload-explorer/views/session-detail-layout';
import StatisticsPage from '@/components/agentic-workload-explorer/views/session-statistics-view';

class InertIntersectionObserver {
  observe() {}
  unobserve() {}
  disconnect() {}
  takeRecords() {
    return [];
  }
}

const TOTAL = 250;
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
    timestamp: new Date(Date.UTC(2026, 6, 6, 10, 0, 0, pos * 10)).toISOString(),
    method: 'POST',
    endpoint: '/v1/messages',
    model: 'claude',
    requestBody: { messages: [{ role: 'user', content: `question ${pos}` }] },
    responseBody: null,
    responseStatusCode: 200,
    inputTokens: 1,
    outputTokens: 5,
    cacheWriteTokens: 0,
    cacheReadInputTokens: 0,
    durationMs: 10,
    ttftMs: null,
    tpotMs: null,
    isStreaming: false,
    isFastMode: null,
    hashIds: ['h'],
    hashTokenCount: null,
    privacyMode: 'anon',
    subagentLabel: null,
    costUsd: null,
    requestHeaders: null,
    error: null,
    metadata: null,
  };
}

const statsEntries = Array.from({ length: TOTAL }, (_, k) => ({
  request: k + 1,
  requestId: `r-${k}`,
  cacheRead: 0,
  cacheWrite: 0,
  output: 5,
}));

interface Pending {
  url: URL;
  answer: () => void;
}
let pending: Pending[];
// Pages at or past this offset answer 500, as the database did for pages that were too large.
let failFrom: number;
let failed: string[];
let statsDown: boolean;
let frames: Map<number, FrameRequestCallback>;
let nextFrame = 0;
let scrolls: string[];
let container: HTMLDivElement;
let root: Root;
const client = new QueryClient();

beforeEach(() => {
  pending = [];
  failFrom = Infinity;
  failed = [];
  statsDown = false;
  frames = new Map();
  scrolls = [];
  stubGlobal('IntersectionObserver', InertIntersectionObserver);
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
      if (url.pathname.endsWith('/stats')) {
        if (statsDown) {
          return Promise.resolve({
            ok: false,
            status: 500,
            json: () => Promise.resolve({ error: 'Internal server error' }),
          } as Response);
        }
        return Promise.resolve({
          ok: true,
          status: 200,
          json: () => Promise.resolve({ entries: statsEntries }),
        } as Response);
      }
      const offset = Number(url.searchParams.get('offset'));
      const limit = Number(url.searchParams.get('limit'));
      if (offset >= failFrom) {
        failed.push(`${offset}/${limit}`);
        return Promise.resolve({ ok: false, status: 500 } as Response);
      }
      const { promise, resolve } = Promise.withResolvers<Response>();
      const desc = url.searchParams.get('sort') === 'desc';
      const requests = Array.from({ length: Math.min(limit, TOTAL - offset) }, (_, k) =>
        requestRow(desc ? TOTAL - 1 - offset - k : offset + k),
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
  useRealTimers();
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
        <StatisticsPage />
      </SessionLayout>
    </QueryClientProvider>,
  );
}

function button(text: string): HTMLButtonElement {
  const found = [...container.querySelectorAll('button')].find(
    (b) => b.textContent?.trim() === text,
  );
  if (!found) throw new Error(`no ${text} button`);
  return found;
}

// A bucket entry is labelled "turn N" once its request is loaded and "req #N" before.
function entry(label: string): HTMLButtonElement {
  const found = [...container.querySelectorAll('button')].find((b) =>
    [...b.querySelectorAll('span')].some((s) => s.textContent?.trim() === label),
  );
  if (!found) throw new Error(`no ${label} entry`);
  return found;
}

function click(el: HTMLElement) {
  el.dispatchEvent(new MouseEvent('click', { bubbles: true, cancelable: true }));
}

async function openPage() {
  await settle(render);
  await settle(() => pending[0].answer());
  await settle(() => click(button('bucket Output tokens')));
}

const loaded = () => container.textContent?.match(/(?<n>\d+) \/ 250/u)?.groups?.n;

describe('StatisticsPage', () => {
  it('offers a retry when the token distributions fail to load', async () => {
    vi.spyOn(console, 'error').mockImplementation(() => {});
    statsDown = true;
    await settle(render);
    await settle(() => pending[0].answer());

    expect(container.textContent).toContain('Failed to load token distributions');
    expect(container.textContent).toContain('100 / 250');

    statsDown = false;
    await settle(() => click(button('Retry')));
    expect(button('bucket Output tokens')).toBeTruthy();
    expect(container.textContent).not.toContain('Failed to load');
  });

  it('fetches a request past the loaded rows once and lists it once', async () => {
    await openPage();

    await settle(() => click(entry('req #120')));
    await settle(() => {
      for (const p of pending.slice(1)) p.answer();
    });

    expect(pending.slice(1).map((p) => p.url.searchParams.get('offset'))).toEqual(['100']);
    expect(Number(loaded())).toBe(100 + Number(pending[1].url.searchParams.get('limit')));
  });

  it('requests a failing page once and clears the entry spinner', async () => {
    vi.spyOn(console, 'error').mockImplementation(() => {});
    failFrom = 100;
    await openPage();

    await settle(() => click(entry('req #200')));
    for (let i = 0; i < 5; i++) await settle();

    // One run of the page-size backoff, and no request after it.
    expect(failed).toEqual(['100/100', '100/50', '100/25', '100/12', '100/6', '100/3', '100/1']);
    expect(entry('req #200').disabled).toBe(false);
    expect(entry('req #200').querySelector('.animate-spin')).toBeNull();
  });

  it('stays on the last picked request when an earlier pick finishes loading', async () => {
    await openPage();
    await settle(() => click(entry('req #200')));
    expect(pending).toHaveLength(2);
    await settle(() => click(entry('turn 6')));
    await flushFrames();
    expect(scrolls).toEqual(['turn-6']);

    await settle(() => pending[1].answer());
    await flushFrames();

    expect(scrolls).toEqual(['turn-6']);
    expect(entry('turn 200').disabled).toBe(false);
  });

  it('scrolls to a row past the row limit when a frame runs before the row renders', async () => {
    stubGlobal('requestAnimationFrame', (f: FrameRequestCallback) => {
      f(0);
      return 0;
    });
    await openPage();
    expect(document.querySelector('#turn-90')).toBeNull();

    await settle(() => click(entry('turn 90')));

    expect(scrolls).toEqual(['turn-90']);
  });

  it('keeps the ring on a row for two seconds after a second jump to it', async () => {
    useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] });
    await openPage();
    await settle(() => click(entry('turn 6')));
    await flushFrames();
    await settle(() => advanceTimersByTime(1500));
    await settle(() => click(entry('turn 6')));
    await flushFrames();

    await settle(() => advanceTimersByTime(1900));
    expect(document.querySelector('#turn-6')!.classList.contains('ring-2')).toBe(true);
    await settle(() => advanceTimersByTime(100));
    expect(document.querySelector('#turn-6')!.classList.contains('ring-2')).toBe(false);
  });

  it('moves the ring to the row picked next', async () => {
    useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] });
    await openPage();
    await settle(() => click(entry('turn 6')));
    await flushFrames();
    await settle(() => click(entry('turn 7')));
    await flushFrames();

    expect(document.querySelector('#turn-6')!.classList.contains('ring-2')).toBe(false);
    expect(document.querySelector('#turn-7')!.classList.contains('ring-2')).toBe(true);
  });

  it('loads and shows the oldest request while the list is sorted newest first', async () => {
    await settle(render);
    await settle(() => pending[0].answer());
    await settle(() => click(button('Newest')));
    expect(pending[1].url.searchParams.get('sort')).toBe('desc');
    await settle(() => pending[1].answer());
    await settle(() => click(button('bucket Output tokens')));

    await settle(() => click(entry('req #1')));
    for (let i = 2; i < pending.length; i++) await settle(pending[i].answer);
    await flushFrames();

    expect(loaded()).toBe('250');
    expect(scrolls).toEqual(['turn-250']);
    expect(entry('turn 250').disabled).toBe(false);
  });
});
