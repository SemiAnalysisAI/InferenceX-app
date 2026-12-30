// @test-environment jsdom
import React, { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { afterEach, beforeEach, describe, expect, it, mock, vi } from 'bun:test';

import {
  advanceTimersByTime,
  stubGlobal,
  unstubAllGlobals,
  useFakeTimers,
  useRealTimers,
  waitFor,
} from '@/test/helpers';

mock.module('@/lib/analytics/analytics', () => ({ track: vi.fn() }));
mock.module('@/lib/i18n/use-locale', () => ({ useLocale: () => 'en' }));

import EvalSamplesDrawer from './EvalSamplesDrawer';
import type { EvaluationChartData } from '@/components/evaluation/types';

declare global {
  var IS_REACT_ACT_ENVIRONMENT: boolean;
}
globalThis.IS_REACT_ACT_ENVIRONMENT = true;

const rowFor = (id: number, label: string) =>
  ({
    evalResultId: id,
    configLabel: label,
    benchmark: 'gsm8k',
    score: 0.9,
    date: '2026-12-01',
    runUrl: '',
  }) as unknown as EvaluationChartData;

const ROW_A = rowFor(101, 'config-A');
const ROW_B = rowFor(202, 'config-B');

const body = (owner: string) => ({
  samples: [1, 2].map((docId) => ({
    docId,
    prompt: `prompt from ${owner} ${docId}`,
    target: 't',
    response: 'r',
    rawResponse: 'r',
    passed: true,
    metrics: {},
  })),
  total: 2,
  passedTotal: 2,
  failedTotal: 0,
  source: 'db',
});

let container: HTMLDivElement;
let root: Root;
let client: QueryClient;
let settlers: Map<string, () => void>;

function render(row: EvaluationChartData | null) {
  act(() =>
    root.render(
      <QueryClientProvider client={client}>
        <EvalSamplesDrawer row={row} onClose={() => {}} />
      </QueryClientProvider>,
    ),
  );
}

const share = () =>
  document.querySelector<HTMLButtonElement>('[data-testid="eval-drawer-share-button"]')!;

const drawerText = () =>
  document.querySelector('[data-testid="eval-samples-drawer"]')?.textContent ?? '';

beforeEach(() => {
  window.history.replaceState(null, '', '/evaluation');
  client = new QueryClient({ defaultOptions: { queries: { staleTime: Infinity, retry: false } } });
  settlers = new Map();
  stubGlobal(
    'fetch',
    vi.fn((url: string) => {
      const id = new URL(url, 'http://localhost').searchParams.get('eval_result_id')!;
      const owner = id === '101' ? 'A' : 'B';
      const { promise, resolve } = Promise.withResolvers<Response>();
      settlers.set(owner, () =>
        resolve({ ok: true, status: 200, json: () => Promise.resolve(body(owner)) } as Response),
      );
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
  client.clear();
  unstubAllGlobals();
});

describe('EvalSamplesDrawer', () => {
  it('shows loading, not the previous row samples, while the newly opened row loads', async () => {
    render(ROW_A);
    act(() => settlers.get('A')!());
    await waitFor(() => expect(drawerText()).toContain('prompt from A 1'));

    render(null);
    render(ROW_B);
    await waitFor(() => expect(settlers.has('B')).toBe(true));
    expect(drawerText()).toContain('config-B');
    expect(drawerText()).toContain('Loading samples');
    expect(drawerText()).not.toContain('prompt from A');
    expect(drawerText()).not.toContain('prompt from B');

    act(() => settlers.get('B')!());
    await waitFor(() => expect(drawerText()).toContain('prompt from B 1'));
  });

  it('keeps the Copied label for the full time after a second copy', async () => {
    const writeText = vi.fn(() => Promise.resolve());
    Object.defineProperty(navigator, 'clipboard', { configurable: true, value: { writeText } });
    render(ROW_A);
    act(() => settlers.get('A')!());
    await waitFor(() => expect(drawerText()).toContain('prompt from A 1'));
    useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] });
    try {
      await act(async () => {
        share().click();
        await Promise.resolve();
      });
      expect(share().textContent).toContain('Copied');
      act(() => advanceTimersByTime(1500));
      await act(async () => {
        share().click();
        await Promise.resolve();
      });
      expect(writeText).toHaveBeenCalledTimes(2);
      expect(share().textContent).toContain('Copied');

      act(() => advanceTimersByTime(1900));
      expect(share().textContent).toContain('Copied');
    } finally {
      useRealTimers();
    }
  });
});
