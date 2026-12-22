// @test-environment jsdom
import { act, type ComponentProps } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, expect, it, vi, mock } from 'bun:test';
import {
  advanceTimersByTime,
  stubGlobal,
  unstubAllGlobals,
  useFakeTimers,
  useRealTimers,
} from '@/test/helpers';

import { stubMatchMedia } from '@/test/match-media-stub';

import { LEAD_OUT_MS, REPLAYS, REST_HOLD_MS } from './agentx-session-replay-model';
import { AgentXSessionReplay } from './agentx-session-replay';

const track = (() => vi.fn())();
mock.module('@/lib/analytics/analytics', () => ({ track }));
mock.module('@/components/ui/intent-prefetch-link', () => ({
  IntentPrefetchLink: (props: ComponentProps<'a'>) => <a {...props} />,
}));

declare global {
  var IS_REACT_ACT_ENVIRONMENT: boolean;
}
globalThis.IS_REACT_ACT_ENVIRONMENT = true;

let container: HTMLDivElement;
let root: Root;
/** Reports how much of the rows is on screen, as the browser's observer would. */
let showRows: (ratio: number) => void;

const figure = () => container.querySelector<HTMLElement>('figure')!;
const tabs = () => [
  ...container.querySelectorAll<HTMLButtonElement>('[data-testid=agentx-session-replay-case]'),
];
const [steady, subagents] = REPLAYS;
const show = (locale: 'en' | 'zh') =>
  act(() => root.render(<AgentXSessionReplay locale={locale} />));
const advance = (ms: number) => act(() => void advanceTimersByTime(ms));

beforeEach(() => {
  useFakeTimers();
  track.mockClear();
  stubGlobal(
    'IntersectionObserver',
    class {
      constructor(callback: (entries: Partial<IntersectionObserverEntry>[]) => void) {
        showRows = (ratio) =>
          act(() => callback([{ isIntersecting: ratio > 0, intersectionRatio: ratio }]));
      }
      observe = vi.fn();
      disconnect = vi.fn();
    },
  );
  container = document.createElement('div');
  document.body.append(container);
  root = createRoot(container);
});

afterEach(() => {
  act(() => root.unmount());
  container.remove();
  unstubAllGlobals();
  useRealTimers();
});

it('rests on the finished chart, plays once the rows show, and holds while off screen', () => {
  stubMatchMedia();
  show('en');
  showRows(0.3);
  advance(steady.duration);
  expect(figure().dataset.replay).toBe('rest');
  expect(figure().textContent).toContain('Request 20 / 20');

  showRows(1);
  expect(figure().dataset.replay).toBe('out');
  advance(LEAD_OUT_MS);
  expect(figure().textContent).toContain('Request 01 / 20');

  // Off screen it holds its place, then carries on.
  showRows(0);
  advance(steady.duration);
  expect(figure().textContent).toContain('Request 01 / 20');
  expect(figure().dataset.replayPaused).toBe('');
  showRows(0.1);
  advance(steady.duration - LEAD_OUT_MS);
  expect(figure().dataset.replay).toBe('rest');
  expect(figure().dataset.replayCase).toBe('steady');
  expect(track).not.toHaveBeenCalled();
});

it('moves on to the next case after each finished chart, wrapping after the last', () => {
  stubMatchMedia();
  show('en');
  showRows(1);
  advance(steady.duration + REST_HOLD_MS - 1);
  expect(figure().dataset.replayCase).toBe('steady');
  expect(figure().dataset.replay).toBe('rest');
  advance(1);
  expect(figure().dataset.replayCase).toBe('subagents');
  expect(figure().dataset.replay).toBe('out');
  expect(tabs().map((tab) => tab.getAttribute('aria-pressed'))).toEqual([
    'false',
    'true',
    'false',
    'false',
    'false',
  ]);
  advance(LEAD_OUT_MS);
  expect(figure().textContent).toContain('Request 01 / 20');
  for (const replay of REPLAYS.slice(1)) advance(replay.loop);
  expect(figure().dataset.replayCase).toBe('steady');
  expect(track).not.toHaveBeenCalled();
});

it('plays a case from its start when its tab or the replay button is pressed', () => {
  stubMatchMedia();
  show('en');
  showRows(1);
  advance(3_000);
  act(() => tabs()[4].click());
  expect(track).toHaveBeenCalledExactlyOnceWith('agentx_replay_case_selected', {
    case: 'compaction',
  });
  expect(figure().dataset.replayCase).toBe('compaction');
  advance(LEAD_OUT_MS);
  expect(figure().textContent).toContain('Request 01 / 20');
  expect(
    container.querySelector(`a[href$="/conversations/${REPLAYS[4].data.convId}"]`),
  ).not.toBeNull();

  advance(REPLAYS[4].duration - LEAD_OUT_MS);
  expect(figure().dataset.replay).toBe('rest');
  track.mockClear();
  act(() =>
    container
      .querySelector<HTMLButtonElement>('[data-testid=agentx-session-replay-restart]')!
      .click(),
  );
  expect(track).toHaveBeenCalledExactlyOnceWith('agentx_replay_restarted', { case: 'compaction' });
  advance(LEAD_OUT_MS);
  expect(figure().dataset.replayCase).toBe('compaction');
  expect(figure().textContent).toContain('Request 01 / 20');
});

it('is a still chart whose tabs switch cases when the reader prefers reduced motion', () => {
  stubMatchMedia({ '(prefers-reduced-motion: reduce)': true });
  show('zh');
  showRows(1);
  advance(steady.loop);
  expect(figure().dataset.replay).toBe('rest');
  expect(figure().textContent).toContain('请求 20 / 20');
  expect(container.querySelector('[data-testid=agentx-session-replay-restart]')).toBeNull();

  act(() => tabs()[1].click());
  advance(subagents.loop);
  expect(figure().dataset.replayCase).toBe('subagents');
  expect(figure().dataset.replay).toBe('rest');
  expect(container.querySelectorAll('[data-testid=agentx-session-replay-callout]')).toHaveLength(3);
});

it('shows the picked case from its rest frame when its tab is pressed while the rows are off screen', () => {
  stubMatchMedia();
  show('en');
  expect(steady.restFrame.step).toBeGreaterThanOrEqual(subagents.data.steps.length);
  showRows(0);
  act(() => tabs()[1].click());
  expect(figure().dataset.replayCase).toBe('subagents');
  expect(figure().dataset.replay).toBe(subagents.restFrame.phase);
});
