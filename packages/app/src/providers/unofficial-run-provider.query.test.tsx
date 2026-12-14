// @test-environment jsdom
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { act, createElement, useState } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, describe, expect, it, vi, mock } from 'bun:test';

import { describeDataQueryFailure } from '@/lib/analytics/query-error-analytics';
import { CLIENT_SEARCH_CHANGE_EVENT } from '@/lib/routing/client-navigation';

import './unofficial-chart-data';
import * as chartLoader from './load-unofficial-chart-data';
import {
  UnofficialRunProvider,
  UnofficialRunUnavailableError,
  useUnofficialRun,
  type UnofficialRunContextType,
} from './unofficial-run-provider';

mock.module('@/components/ui/unofficial-banner', () => ({
  UnofficialBanner: () => null,
  UnofficialRunUnavailableNotice: () => null,
}));

interface PendingRequest {
  url: string;
  cache: RequestCache | undefined;
  signal: AbortSignal;
  resolve: (response: Response) => void;
}

const requests: PendingRequest[] = [];

function runInfo(id: number) {
  return {
    id,
    name: `run ${id}`,
    branch: `branch-${id}`,
    sha: String(id),
    createdAt: '2026-08-20T00:00:00Z',
    url: `https://github.com/o/r/actions/runs/${id}`,
    conclusion: 'success',
    status: 'completed',
    isNonMainBranch: true,
  };
}

let latestRunIds: number[] = [];
let dismissLatest: ((runId: string) => void) | null = null;
let clearLatest: (() => void) | null = null;
let latestContextValue: UnofficialRunContextType | null = null;
let rerenderProvider: (() => void) | null = null;

function Probe() {
  const value = useUnofficialRun();
  latestContextValue = value;
  latestRunIds = value.unofficialRunInfos.map((run) => run.id);
  dismissLatest = value.dismissRun;
  clearLatest = value.clearUnofficialRun;
  return null;
}

function ProviderHarness() {
  const [, setRevision] = useState(0);
  rerenderProvider = () => setRevision((revision) => revision + 1);
  return createElement(UnofficialRunProvider, null, createElement(Probe));
}

function installPendingFetch(): void {
  vi.spyOn(globalThis, 'fetch').mockImplementation((input, init) => {
    const { promise, resolve } = Promise.withResolvers<Response>();
    requests.push({
      url: String(input),
      cache: init?.cache,
      signal: init?.signal as AbortSignal,
      resolve,
    });
    return promise;
  });
}

function mountProvider(): Root {
  const client = new QueryClient({
    defaultOptions: { queries: { retry: false } },
  });
  const container = document.createElement('div');
  const root = createRoot(container);
  act(() => {
    root.render(createElement(QueryClientProvider, { client }, createElement(ProviderHarness)));
  });
  return root;
}

async function flush(): Promise<void> {
  await act(async () => {
    const { promise, resolve } = Promise.withResolvers<void>();
    window.setTimeout(resolve, 0);
    await promise;
  });
}

function hasRunIds(expected: number[]): boolean {
  return (
    latestRunIds.length === expected.length &&
    expected.every((runId, index) => latestRunIds[index] === runId)
  );
}

async function waitForRunIds(expected: number[]): Promise<void> {
  for (let attempt = 0; attempt < 10; attempt++) {
    if (hasRunIds(expected)) return;
    await flush();
  }
  expect(latestRunIds).toEqual(expected);
}

afterEach(() => {
  requests.length = 0;
  latestRunIds = [];
  clearLatest = null;
  dismissLatest = null;
  latestContextValue = null;
  rerenderProvider = null;
  window.history.replaceState({}, '', '/infx/inference');
  vi.restoreAllMocks();
});

describe('UnofficialRunProvider query lifecycle', () => {
  it('stops waiting after a failed chart import and retries for a replacement run', async () => {
    installPendingFetch();
    vi.spyOn(chartLoader, 'loadUnofficialChartData').mockRejectedValueOnce(
      new Error('chunk failed'),
    );
    window.history.replaceState({}, '', '/infx/cache-reuse?unofficialrun=1');
    const root = mountProvider();
    await flush();
    expect(latestContextValue?.loading).toBe(false);
    expect(latestContextValue?.isUnofficialRunRequested).toBe(false);
    expect(latestContextValue?.error).toBe('Failed to load unofficial chart data');
    act(() => {
      window.history.replaceState({}, '', '/infx/cache-reuse?unofficialrun=2');
      window.dispatchEvent(new CustomEvent(CLIENT_SEARCH_CHANGE_EVENT));
    });
    await flush();
    expect(latestContextValue?.loading).toBe(true);
    expect(latestContextValue?.error).toBeNull();
    requests.at(-1)!.resolve({
      ok: true,
      json: () => Promise.resolve({ runInfos: [runInfo(2)], benchmarks: [], evaluations: [] }),
    } as Response);
    await waitForRunIds([2]);
    expect(latestContextValue?.loading).toBe(false);
    act(() => clearLatest?.());
    await flush();
    expect(latestContextValue?.error).toBeNull();
    expect(latestContextValue?.isUnofficialRunRequested).toBe(false);
    act(() => root.unmount());
  });

  it('preserves the context value identity when provider fields are unchanged', () => {
    const root = mountProvider();
    const initialValue = latestContextValue;

    act(() => rerenderProvider?.());

    expect(latestContextValue).toBe(initialValue);
    act(() => root.unmount());
  });

  it('aborts the old key and ignores its response after a URL race', async () => {
    installPendingFetch();
    window.history.replaceState({}, '', '/infx/inference?unofficialrun=1');
    const root = mountProvider();
    await flush();
    expect(requests[0].url).toContain('runId=1');
    // The route's run-state Cache-Control decides freshness; no-store would bypass the CDN.
    expect(requests[0].cache).toBeUndefined();

    act(() => {
      window.history.pushState({}, '', '/infx/inference?unofficialruns=2');
      window.dispatchEvent(new CustomEvent(CLIENT_SEARCH_CHANGE_EVENT));
    });
    await flush();
    expect(requests[0].signal.aborted).toBe(true);
    expect(requests[1].url).toContain('runId=2');

    requests[1].resolve({
      ok: true,
      json: () => Promise.resolve({ runInfos: [runInfo(2)], benchmarks: [], evaluations: [] }),
    } as Response);
    await flush();
    requests[0].resolve({
      ok: true,
      json: () => Promise.resolve({ runInfos: [runInfo(1)], benchmarks: [], evaluations: [] }),
    } as Response);
    await flush();
    await waitForRunIds([2]);
    act(() => root.unmount());
  });

  it('dismisses one run with pushState while retaining the other run data', async () => {
    installPendingFetch();
    window.history.replaceState({}, '', '/infx/inference?unofficialruns=1,2');
    const root = mountProvider();
    await flush();
    requests[0].resolve({
      ok: true,
      json: () =>
        Promise.resolve({
          runInfos: [runInfo(1), runInfo(2)],
          benchmarks: [],
          evaluations: [],
        }),
    } as Response);
    await waitForRunIds([1, 2]);

    act(() => dismissLatest?.('1'));
    await flush();
    expect(window.location.search).toBe('?unofficialruns=2');
    expect(latestRunIds).toEqual([2]);

    act(() => clearLatest?.());
    await flush();
    expect(window.location.search).toBe('');
    expect(latestRunIds).toEqual([]);
    act(() => root.unmount());
  });

  it('reports a requested overlay from the first render, before its data loads', async () => {
    installPendingFetch();
    window.history.replaceState({}, '', '/infx/inference?unofficialrun=1');
    const root = mountProvider();
    expect(latestContextValue?.isUnofficialRun).toBe(false);
    expect(latestContextValue?.isUnofficialRunRequested).toBe(true);

    await flush();
    requests[0].resolve({
      ok: true,
      json: () => Promise.resolve({ runInfos: [runInfo(1)], benchmarks: [], evaluations: [] }),
    } as Response);
    await waitForRunIds([1]);
    expect(latestContextValue?.isUnofficialRun).toBe(true);
    expect(latestContextValue?.isUnofficialRunRequested).toBe(true);

    act(() => dismissLatest?.('1'));
    await flush();
    expect(latestContextValue?.isUnofficialRunRequested).toBe(false);
    act(() => root.unmount());
  });

  it('stops reporting a requested overlay when the run is unavailable', async () => {
    installPendingFetch();
    window.history.replaceState({}, '', '/infx/inference?unofficialrun=5');
    const root = mountProvider();
    expect(latestContextValue?.isUnofficialRunRequested).toBe(true);
    await flush();
    requests[0].resolve({
      ok: false,
      status: 410,
      json: () => Promise.resolve({ error: 'expired', code: 'ARTIFACTS_EXPIRED', runId: '5' }),
    } as Response);
    for (let attempt = 0; attempt < 10; attempt++) {
      if (latestContextValue?.unavailable) break;
      await flush();
    }
    expect(latestContextValue?.unavailable).not.toBeNull();
    expect(latestContextValue?.isUnofficialRunRequested).toBe(false);
    act(() => root.unmount());
  });

  it('does not report a requested overlay without a run id', () => {
    const root = mountProvider();
    expect(latestContextValue?.isUnofficialRunRequested).toBe(false);
    act(() => root.unmount());
  });

  it('reports an expired run as unavailable instead of a failed query', async () => {
    installPendingFetch();
    window.history.replaceState({}, '', '/infx/evaluation?unofficialRun=27968834654');
    const root = mountProvider();
    await flush();
    requests[0].resolve({
      ok: false,
      status: 410,
      json: () =>
        Promise.resolve({
          error: 'The result artifacts of run 27968834654 have expired',
          code: 'ARTIFACTS_EXPIRED',
          runId: '27968834654',
        }),
    } as Response);
    for (let attempt = 0; attempt < 10; attempt++) {
      if (latestContextValue?.unavailable) break;
      await flush();
    }

    expect(latestContextValue?.unavailable).toEqual({
      code: 'ARTIFACTS_EXPIRED',
      runId: '27968834654',
    });
    expect(
      describeDataQueryFailure(
        new UnofficialRunUnavailableError('ARTIFACTS_EXPIRED', '27968834654', ''),
        { key: ['unofficial-runs'], hash: 'h', throwsToErrorBoundary: false },
        'query',
        '/infx/evaluation',
      ),
    ).toBeNull();
    act(() => dismissLatest?.('27968834654'));
    expect(window.location.search).toBe('');
    act(() => root.unmount());
  });
});
