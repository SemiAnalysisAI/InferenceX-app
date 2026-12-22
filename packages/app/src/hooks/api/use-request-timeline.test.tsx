// @test-environment jsdom
import { gzipSync } from 'node:zlib';

import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { act } from 'react';
import { createRoot } from 'react-dom/client';
import { afterEach, describe, expect, it, vi } from 'bun:test';

import { GZIP_JSON_CONTENT_TYPE } from '@/lib/api/gzip-json-response';
import { stubGlobal, unstubAllGlobals, waitFor } from '@/test/helpers';

import {
  readRequestTimeline,
  type RequestRecord,
  useRequestTimeline,
} from './use-request-timeline';

const request = (index: number): RequestRecord => ({
  cid: `conversation-é-${index % 3}::sa:subagent_001`,
  ri: index % 2,
  ti: index,
  srcTrace: index % 4 === 0 ? undefined : `trace-${index % 3}`,
  wid: `worker_${index % 2}`,
  ad: 0,
  phase: index < 5 ? 'warmup' : 'profiling',
  credit: index * 10,
  start: index * 10 + 1,
  ack: null,
  end: index * 10 + 9,
  ttftMs: 1.5,
  tpotMs: null,
  isl: 100,
  osl: 1,
  cancelled: false,
});

const header = { version: 6, startNs: 1, endNs: 2, durationS: 3.5 };

function inChunks(bytes: Uint8Array, size: number): ReadableStream<Uint8Array<ArrayBuffer>> {
  let offset = 0;
  return new ReadableStream({
    pull(controller) {
      if (offset >= bytes.length) return controller.close();
      controller.enqueue(new Uint8Array(bytes.subarray(offset, offset + size)));
      offset += size;
    },
  });
}

function Timeline({ id }: { id: number }) {
  useRequestTimeline(id, true);
  return null;
}

afterEach(() => unstubAllGlobals());

describe('readRequestTimeline', () => {
  const requests = Array.from({ length: 40 }, (_, index) => request(index));

  it.each([
    ['requests last', JSON.stringify({ ...header, requests })],
    ['a field after the requests', JSON.stringify({ version: 6, requests, durationS: 3.5 })],
    ['one request', JSON.stringify({ ...header, requests: requests.slice(0, 1) })],
    ['no requests', JSON.stringify({ ...header, requests: [] })],
  ])('reads the same timeline in pieces of any size: %s', async (_name, json) => {
    const bytes = new TextEncoder().encode(json);
    for (const chunk of [1, 7, 64, bytes.length]) {
      for (const piece of [1, 200, 1000, json.length * 2]) {
        const timeline = await readRequestTimeline(new Response(inChunks(bytes, chunk)), piece);
        expect(timeline, `chunk ${chunk}, piece ${piece}`).toEqual(JSON.parse(json));
      }
    }
  });

  it('unpacks a stored gzip file', async () => {
    const json = JSON.stringify({ ...header, requests });
    const response = new Response(gzipSync(json), {
      headers: { 'Content-Type': GZIP_JSON_CONTENT_TYPE },
    });
    expect(await readRequestTimeline(response, 500)).toEqual(JSON.parse(json));
  });
});

describe('useRequestTimeline', () => {
  it('releases a timeline when the reader steps to the next result', async () => {
    stubGlobal(
      'fetch',
      vi.fn(() => Promise.resolve(Response.json({ ...header, requests: [request(0)] }))),
    );
    const client = new QueryClient({ defaultOptions: { queries: { gcTime: Infinity } } });
    const root = createRoot(document.createElement('div'));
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
    await waitFor(() => expect(loaded()).toEqual([['request-timeline', 1]]));
    open(2);
    await waitFor(() => expect(loaded()).toEqual([['request-timeline', 2]]));
    act(() => root.unmount());
  });
});
