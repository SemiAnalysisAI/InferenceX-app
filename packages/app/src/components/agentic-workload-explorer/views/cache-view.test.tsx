// @test-environment jsdom

// Out-of-order heatmap responses against the real CachePage.
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { act, type AnchorHTMLAttributes, type ReactNode } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it, mock, vi } from 'bun:test';
import {
  runOnlyPendingTimersAsync,
  stubGlobal,
  unstubAllGlobals,
  useFakeTimers,
  useRealTimers,
} from '@/test/helpers';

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
  usePathname: () => '/infx/agentic-workload-explorer/cache',
  useRouter: () => ({ replace: () => {}, push: () => {} }),
  useSearchParams: () => currentParams,
}));

const actualMargins = { ...(await import('@/lib/d3-chart/dynamic-margins')) };
mock.module('@/lib/d3-chart/dynamic-margins', () => ({
  ...actualMargins,
  measureTextWidth: (text: string, font: string) =>
    text.length * Number.parseFloat(font.split(' ')[1]) * 0.58,
}));

import CachePage from '@/components/agentic-workload-explorer/views/cache-view';

interface Pending {
  url: string;
  answer: (body: unknown) => void;
}
let pending: Pending[];
let container: HTMLDivElement;
let root: Root;
const client = new QueryClient();

beforeEach(() => {
  pending = [];
  currentParams = new URLSearchParams();
  stubGlobal('IS_REACT_ACT_ENVIRONMENT', true);
  useFakeTimers();
  stubGlobal(
    'fetch',
    vi.fn((input: string | URL | Request) => {
      const { promise, resolve } = Promise.withResolvers<Response>();
      pending.push({
        url: String(input),
        answer: (body) =>
          resolve({ ok: true, status: 200, json: () => Promise.resolve(body) } as Response),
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
  useRealTimers();
  unstubAllGlobals();
});

async function settle(action: () => void) {
  await act(() => {
    action();
  });
  await act(async () => {
    for (let i = 0; i < 6; i++) await Promise.resolve();
    await runOnlyPendingTimersAsync();
    for (let i = 0; i < 6; i++) await Promise.resolve();
  });
}

const mainData = {
  stats: {
    totalCacheRead: 1,
    totalCacheWrite: 1,
    totalInput: 1,
    hitRate: 50,
    cacheHitRequests: 1,
    totalRequests: 2,
  },
  daily: [],
  byModel: [],
  byClient: [],
};

const today = new Date().toISOString().slice(0, 10);
const heatmapRows = [
  { clientId: 'c1', apiKeyHash: 'hash-current', day: today, cacheRead: 5, inputTokens: 10 },
];

function render() {
  root.render(
    <QueryClientProvider client={client}>
      <CachePage />
    </QueryClientProvider>,
  );
}

const heatmapShown = () =>
  container.textContent?.includes('Cache Efficiency per Developer') ?? false;
const find = (part: string) => pending.filter((p) => p.url.includes(part));

describe('CachePage heatmap', () => {
  it('ignores a heatmap response for the previous trace version', async () => {
    await settle(render);
    const main1 = [...find('/cache?'), ...find('/cache')].find((p) => !p.url.includes('heatmap'))!;
    await settle(() => main1.answer(mainData));
    const h1 = find('/cache/heatmap');
    expect(h1).toHaveLength(1);
    // The version changes to all.
    currentParams = new URLSearchParams('version=all');
    await settle(render);
    const h = find('/cache/heatmap');
    expect(h).toHaveLength(2);
    // the "all" heatmap has no rows, so the section is hidden.
    await settle(() => h[1].answer({ data: [] }));
    // the "current" heatmap lands last.
    await settle(() => h[0].answer({ data: heatmapRows }));
    expect(heatmapShown()).toBe(false);
  });
});
