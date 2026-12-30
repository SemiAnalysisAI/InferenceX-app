// @test-environment jsdom
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { afterEach, describe, expect, it } from 'bun:test';
import { act } from 'react';

import { click, contains, eventually, get, intercept, render } from '@/test/dom';
import { advanceTimersByTime, useFakeTimers, useRealTimers } from '@/test/helpers';

import { ServerLogViewer } from './server-log-viewer';

function serve(id: number) {
  intercept('GET', `/api/v1/server-log-files?id=${id}`, { body: ['a.log', 'b.log'] });
  intercept('GET', new RegExp(`/api/v1/server-log\\?id=${id}&file=[ab]\\.log`, 'u'), ({ url }) => ({
    body: {
      id,
      fileName: url.searchParams.get('file'),
      serverLog: `text of point ${id} ${url.searchParams.get('file')}\n`,
      offset: 0,
      nextOffset: null,
    },
  }));
}

const writes: { text: string; resolve: () => void }[] = [];
Object.defineProperty(navigator, 'clipboard', {
  configurable: true,
  value: {
    writeText: (text: string) => {
      const { promise, resolve } = Promise.withResolvers<void>();
      writes.push({ text, resolve });
      return promise;
    },
  },
});

const copyButton = () => get<HTMLButtonElement>('[data-testid="copy-loaded-server-log"]');
const shownText = () => get('[data-testid="server-log-content"]').textContent ?? '';

function viewer(client: QueryClient, id: number) {
  return (
    <QueryClientProvider client={client}>
      <ServerLogViewer id={id} enabled />
    </QueryClientProvider>
  );
}

async function mount() {
  writes.length = 0;
  serve(7);
  serve(8);
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  const rendered = render(viewer(client, 7));
  await eventually(() => expect(shownText()).toContain('text of point 7 a.log'));
  return (id: number) => rendered.rerender(viewer(client, id));
}

async function settleWrite(index: number) {
  await act(async () => {
    writes[index].resolve();
    await Promise.resolve();
  });
}

afterEach(() => useRealTimers());

describe('ServerLogViewer copy', () => {
  it('does not mark a newly selected file as copied when an earlier copy settles', async () => {
    await mount();
    act(() => copyButton().click());
    expect(writes.map((write) => write.text)).toEqual(['text of point 7 a.log\n']);

    click(get('#agentic-log-file'));
    click(await eventually(() => contains('[role="option"]', 'b.log')));
    await eventually(() => expect(shownText()).toContain('text of point 7 b.log'));
    await settleWrite(0);

    expect(shownText()).toContain('text of point 7 b.log');
    expect(copyButton().textContent).toContain('Copy loaded logs');
  });

  it('does not mark the same file of another point as copied when an earlier copy settles', async () => {
    const showPoint = await mount();
    act(() => copyButton().click());

    showPoint(8);
    await eventually(() => expect(shownText()).toContain('text of point 8 a.log'));
    await settleWrite(0);

    expect(copyButton().textContent).toContain('Copy loaded logs');
  });

  it('keeps Copied for the full time after a second copy', async () => {
    await mount();
    useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] });
    act(() => copyButton().click());
    await settleWrite(0);
    act(() => advanceTimersByTime(1000));
    act(() => copyButton().click());
    await settleWrite(1);
    act(() => advanceTimersByTime(1000));
    expect(copyButton().textContent).toContain('Copied');
    act(() => advanceTimersByTime(600));
    expect(copyButton().textContent).toContain('Copy loaded logs');
  });
});
