// @test-environment jsdom

import { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it, mock, vi } from 'bun:test';
import { stubGlobal, unstubAllGlobals, waitFor } from '@/test/helpers';
import { SessionProvider, type SessionData } from '@/lib/agentic-workload-explorer/session-context';

mock.module('@/lib/analytics/analytics', () => ({ track: vi.fn() }));

import RadixTreePage from '@/components/agentic-workload-explorer/views/session-radix-tree-view';

function request(id: string, timestamp: string, hashIds: string[]) {
  return {
    id,
    timestamp,
    method: 'POST',
    endpoint: '/v1/messages',
    model: 'm',
    requestBody: null,
    responseBody: null,
    responseStatusCode: 200,
    inputTokens: 1,
    outputTokens: 1,
    cacheWriteTokens: 0,
    cacheReadInputTokens: 0,
    durationMs: 1,
    ttftMs: null,
    tpotMs: null,
    isStreaming: false,
    isFastMode: null,
    hashIds,
    hashTokenCount: null,
    privacyMode: 'anon' as const,
    subagentLabel: null,
    costUsd: null,
    requestHeaders: null,
    error: null,
    metadata: null,
  };
}

const value = {
  session: { privacyMode: 'anon' },
  requests: [
    request('r1', '2026-01-01T00:00:00Z', ['a', 'b']),
    request('r2', '2026-01-01T00:00:01Z', ['a', 'c']),
    request('r3', '2026-01-01T00:00:02Z', ['d']),
  ],
  total: 3,
  loadUntil: async () => {},
  reversed: false,
  setReversed: () => {},
} as unknown as SessionData;

let container: HTMLDivElement;
let root: Root;
let frames: FrameRequestCallback[];
let resizeCallbacks: ResizeObserverCallback[];

function press(label: string) {
  const target = [...container.querySelectorAll('button')].find(
    (b) => b.textContent?.trim() === label,
  );
  if (!target) throw new Error(`no ${label} button`);
  act(() => target.click());
}

function flushFrames() {
  act(() => {
    const due = frames;
    frames = [];
    for (const f of due) f(0);
  });
}

function drawFrame() {
  for (const f of frames.splice(0)) f(0);
  // A browser reports the first size of a newly observed element in the same frame.
  resizeCallbacks.at(-1)!([], {} as ResizeObserver);
}

const nodeOpacities = () =>
  [...container.querySelectorAll('svg g.tree-node')].map((n) => n.getAttribute('opacity'));

beforeEach(() => {
  frames = [];
  resizeCallbacks = [];
  stubGlobal('IS_REACT_ACT_ENVIRONMENT', true);
  stubGlobal('requestAnimationFrame', (f: FrameRequestCallback) => frames.push(f));
  stubGlobal('cancelAnimationFrame', (id: number) => {
    frames[id - 1] = () => {};
  });
  stubGlobal(
    'ResizeObserver',
    class {
      constructor(callback: ResizeObserverCallback) {
        resizeCallbacks.push(callback);
      }
      observe() {}
      disconnect() {}
    },
  );
  container = document.createElement('div');
  document.body.append(container);
  root = createRoot(container);
  act(() =>
    root.render(
      <SessionProvider value={value}>
        <RadixTreePage />
      </SessionProvider>,
    ),
  );
});

afterEach(() => {
  act(() => root.unmount());
  container.remove();
  unstubAllGlobals();
});

// At replay position 0 no block has been reached, so every node is dimmed.
describe('RadixTreePage replay graph', () => {
  it('dims unreached nodes when the graph is first drawn during replay', () => {
    press('Replay');
    press('Graph');
    flushFrames();

    expect(nodeOpacities().length).toBeGreaterThan(1);
    expect(nodeOpacities().every((o) => o === '0.08')).toBe(true);
  });

  it('keeps unreached nodes dimmed when Compact redraws the graph during replay', () => {
    press('Graph');
    flushFrames();
    press('Replay');
    press('Compact');
    flushFrames();

    expect(nodeOpacities().length).toBeGreaterThan(1);
    expect(nodeOpacities().every((o) => o === '0.08')).toBe(true);
  });

  it('keeps unreached nodes dimmed when the redraw frame runs before React renders again', async () => {
    press('Graph');
    act(drawFrame);
    press('Replay');
    const before = container.querySelector('svg g.tree-node');

    stubGlobal('IS_REACT_ACT_ENVIRONMENT', false);
    [...container.querySelectorAll('button')]
      .find((b) => b.textContent?.trim() === 'Compact')!
      .click();
    await Promise.resolve();
    drawFrame();

    expect(before!.isConnected).toBe(false);
    await waitFor(() => expect(nodeOpacities().every((o) => o === '0.08')).toBe(true));
    stubGlobal('IS_REACT_ACT_ENVIRONMENT', true);
  });

  it('keeps unreached nodes dimmed when a resize redraws the graph during replay', () => {
    press('Graph');
    flushFrames();
    press('Replay');
    act(() => resizeCallbacks.at(-1)!([], {} as ResizeObserver));

    expect(nodeOpacities().length).toBeGreaterThan(1);
    expect(nodeOpacities().every((o) => o === '0.08')).toBe(true);
  });
});
