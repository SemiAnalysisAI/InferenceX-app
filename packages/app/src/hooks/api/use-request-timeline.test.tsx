// @test-environment jsdom
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { act } from 'react';
import { createRoot } from 'react-dom/client';
import { afterEach, describe, expect, it, vi } from 'bun:test';

import { timelineLanesWire } from '@/components/inference/agentic-point/timeline-test-helpers';
import { stubGlobal, unstubAllGlobals, waitFor } from '@/test/helpers';

import { useRequestTimeline } from './use-request-timeline';

const response = () =>
  Response.json(
    timelineLanesWire([
      {
        cid: 'conversation-1',
        ti: 0,
        wid: 'worker-1',
        ad: 0,
        phase: 'profiling',
        credit: 0,
        start: 1000,
        ack: null,
        end: 9000,
        ttftMs: 1.5,
        tpotMs: null,
        isl: 100,
        osl: 1,
        cancelled: false,
      },
    ]),
  );

function Timeline({ id }: { id: number }) {
  return useRequestTimeline(id, true).data?.count ?? null;
}

afterEach(() => unstubAllGlobals());

describe('useRequestTimeline', () => {
  it('releases a timeline when the reader steps to the next result', async () => {
    const fetchMock = vi.fn((_url: string) => Promise.resolve(response()));
    stubGlobal('fetch', fetchMock);
    const client = new QueryClient({ defaultOptions: { queries: { gcTime: Infinity } } });
    const container = document.createElement('div');
    const root = createRoot(container);
    const open = (id: number) =>
      act(() =>
        root.render(
          <QueryClientProvider client={client}>
            <Timeline key={id} id={id} />
          </QueryClientProvider>,
        ),
      );
    const loaded = () =>
      client
        .getQueryCache()
        .findAll()
        .filter((query) => query.state.data)
        .map((query) => query.queryKey);

    open(1);
    await waitFor(() => expect(loaded()).toEqual([['request-timeline-lanes', 1]]));
    await waitFor(() => expect(container.textContent).toBe('1'));
    open(2);
    await waitFor(() => expect(loaded()).toEqual([['request-timeline-lanes', 2]]));
    expect(fetchMock.mock.calls.map(([url]) => url)).toEqual([
      '/api/v1/request-timeline-lanes?id=1',
      '/api/v1/request-timeline-lanes?id=2',
    ]);
    act(() => root.unmount());
  });
});
