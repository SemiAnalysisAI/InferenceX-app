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

import { REPLAY_DATASET } from './agentx-session-replay-cases';
import { CONTEXT_CAP, LEAD_OUT_MS, REPLAYS } from './agentx-session-replay-model';
import { AgentXSessionReplay } from './agentx-session-replay';

const track = (() => vi.fn())();
mock.module('@/lib/analytics/analytics', () => ({ track }));
mock.module('@/components/ui/intent-prefetch-link', () => ({
  IntentPrefetchLink: ({ prefetch, ...props }: ComponentProps<'a'> & { prefetch?: boolean }) => (
    <a {...props} data-prefetch={prefetch} />
  ),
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
const readouts = () =>
  [...figure().querySelectorAll('dl')].map((group) => [
    group.getAttribute('aria-label'),
    ...[...group.querySelectorAll('dd')].map((value) => value.textContent),
  ]);
const tabs = () => [
  ...container.querySelectorAll<HTMLButtonElement>('[data-testid=agentx-session-replay-case]'),
];
const [steady, subagents] = REPLAYS;
const show = (locale: 'en' | 'zh') =>
  act(() => root.render(<AgentXSessionReplay locale={locale} />));
const advance = (ms: number) => act(() => void advanceTimersByTime(ms));
const replayButton = () =>
  container.querySelector<HTMLButtonElement>('[data-testid=agentx-session-replay-restart]')!;
const openTrace = () =>
  container.querySelector<HTMLAnchorElement>('[data-testid=agentx-session-replay-open]')!;
function seek(step: number) {
  const input = container.querySelector<HTMLInputElement>('input[type="range"]')!;
  act(() => {
    Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')!.set!.call(
      input,
      String(step),
    );
    input.dispatchEvent(new Event('input', { bubbles: true }));
  });
  return input;
}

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

it('plots the same token counts in the pattern previews and the full replay, including tiny decodes', () => {
  stubMatchMedia();
  show('en');
  for (const [index, tab] of tabs().entries()) {
    const preview = tab.querySelector('svg')!;
    expect(preview.getAttribute('viewBox')).toBe(`0 0 60 ${CONTEXT_CAP}`);
    const [cached, prefilled, decoded] = preview.querySelectorAll('path');
    const first = REPLAYS[index].rows[0];
    const input = first.cached + first.fresh;
    expect(cached.getAttribute('d')).toStartWith(
      `M1.5 ${CONTEXT_CAP}V${CONTEXT_CAP - first.cached}`,
    );
    expect(prefilled.getAttribute('d')).toStartWith(
      `M1.5 ${CONTEXT_CAP - first.cached}V${CONTEXT_CAP - input}`,
    );
    expect(decoded.getAttribute('d')).toStartWith(
      `M1.5 ${CONTEXT_CAP - input}V${CONTEXT_CAP - input - first.output}`,
    );
  }
  const firstRow = container.querySelector('[data-testid=agentx-session-replay-row]')!;
  const spans = firstRow.querySelectorAll<HTMLElement>('.replay-carry, .replay-grow');
  const tokens = Array.from(spans, (span) =>
    Math.round((parseFloat(span.style.width) * CONTEXT_CAP) / 100),
  );
  expect(tokens).toEqual([59328, 3840, 140]);
  expect(spans[2].style.minWidth).toBe('');
});

it('shows the complete chart until requested, then holds a replay while off screen', () => {
  stubMatchMedia();
  show('en');
  showRows(0.3);
  advance(steady.duration);
  expect(figure().dataset.replay).toBe('rest');
  expect(figure().textContent).toContain('Request 20 / 20');
  expect(figure().textContent).toContain('Window');
  expect(figure().textContent).toContain('Tokens · Request 20');

  showRows(1);
  advance(steady.loop);
  expect(figure().dataset.replay).toBe('rest');
  act(() => replayButton().click());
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
  expect(track).toHaveBeenCalledExactlyOnceWith('agentx_replay_restarted', { case: 'steady' });
});

it('keeps the selected chart and session link after a replay, including when skipped', () => {
  stubMatchMedia();
  show('en');
  showRows(1);
  act(() => tabs()[1].click());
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
  act(() => replayButton().click());
  expect(figure().dataset.replay).toBe('rest');
  expect(figure().textContent).toContain('Request 20 / 20');
  act(() => replayButton().click());
  advance(subagents.loop * 2);
  expect(figure().dataset.replayCase).toBe('subagents');
  expect(figure().dataset.replay).toBe('rest');
  expect(
    container.querySelector(`a[href$="/conversations/${subagents.data.convId}?turn=15"]`),
  ).not.toBeNull();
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
    container.querySelector(`a[href$="/conversations/${REPLAYS[4].data.convId}?turn=60"]`),
  ).not.toBeNull();
  expect(openTrace().dataset.prefetch).toBe('false');

  advance(REPLAYS[4].duration - LEAD_OUT_MS);
  expect(figure().dataset.replay).toBe('rest');
  track.mockClear();
  act(() => replayButton().click());
  expect(track).toHaveBeenCalledExactlyOnceWith('agentx_replay_restarted', { case: 'compaction' });
  advance(LEAD_OUT_MS);
  expect(figure().dataset.replayCase).toBe('compaction');
  expect(figure().textContent).toContain('Request 01 / 20');
});

it('is a still chart whose tabs switch cases when the reader prefers reduced motion', () => {
  stubMatchMedia({ '(prefers-reduced-motion: reduce)': true });
  show('zh');
  advance(steady.loop);
  expect(figure().dataset.replay).toBe('rest');
  expect(figure().textContent).toContain('请求 20 / 20');
  expect(container.querySelector('[data-testid=agentx-session-replay-restart]')).toBeNull();

  act(() => tabs()[1].click());
  advance(subagents.loop);
  expect(figure().dataset.replayCase).toBe('subagents');
  expect(figure().dataset.replay).toBe('rest');
  expect(container.querySelectorAll('[data-testid=agentx-session-replay-callout]')).toHaveLength(3);
  const slider = seek(4);
  const stops = container.querySelectorAll('[data-testid=agentx-request-scale] line');
  expect(stops).toHaveLength(Number(slider.max));
  expect(stops[0].getAttribute('x1')).toBe('0%');
  expect([...stops].at(-1)?.getAttribute('x1')).toBe('100%');
  expect(Array.from(stops, (stop) => Number(stop.getAttribute('stroke-width')))).toEqual(
    subagents.data.steps.map((requests) => requests.length),
  );
  expect(slider.getAttribute('aria-valuetext')).toContain('请求 04–06 / 20');
  expect(openTrace().textContent).toContain('3 个 subagent · 子轮次 1');
  expect(slider.getAttribute('aria-valuetext')).toContain('3 个 subagent · 子轮次 1');
  expect(figure().textContent).toContain('请求 04–06 的 token 数');
  expect(slider.getAttribute('aria-valuetext')).toContain('104,704');
  expect(container.querySelectorAll('[data-current]')).toHaveLength(3);
  expect(figure().dataset.replay).toBe('rest');
});

it('stops playback at the selected completed request until the reader resumes', () => {
  stubMatchMedia();
  show('en');
  showRows(1);
  act(() => replayButton().click());
  advance(LEAD_OUT_MS);
  const slider = seek(2);
  expect(slider.getAttribute('aria-valuetext')).toContain('Request 02 / 20');
  expect(slider.getAttribute('aria-valuetext')).toContain('From KV cache 63,168');
  expect(slider.getAttribute('aria-valuetext')).toContain('Decoded 1,294');
  advance(steady.loop);
  expect(figure().dataset.replay).toBe('rest');
  expect(slider.value).toBe('2');
});

it('matches the main-turn labels in the five source traces while retaining replay positions', () => {
  stubMatchMedia({ '(prefers-reduced-motion: reduce)': true });
  show('en');
  // First and last main turns checked against each published conversation structure.
  const endpoints = [
    [4, 23],
    [3, 16],
    [43, 62],
    [3, 22],
    [61, 80],
  ];
  expect(tabs()).toHaveLength(endpoints.length);
  for (const [i, tab] of tabs().entries()) {
    act(() => tab.click());
    expect(openTrace().textContent).toContain(`Turn ${endpoints[i][1]}`);
    expect(figure().textContent).toContain('Request 20 / 20');
    const path = `/infx/agentx/${REPLAY_DATASET}/conversations/${REPLAYS[i].data.convId}`;
    expect(openTrace().getAttribute('href')).toBe(`${path}?turn=${endpoints[i][1] - 1}`);
    seek(1);
    expect(openTrace().textContent).toContain(`Turn ${endpoints[i][0]}`);
    expect(openTrace().getAttribute('href')).toBe(`${path}?turn=${endpoints[i][0] - 1}`);
  }
});

it('resumes the main trace numbering after the two groups of subagent requests', () => {
  stubMatchMedia({ '(prefers-reduced-motion: reduce)': true });
  show('en');
  act(() => tabs()[1].click());
  seek(3);
  expect(openTrace().textContent).toContain('Turn 5');
  seek(4);
  expect(openTrace().textContent).toContain('3 agents · Subturn 1');
  expect(openTrace().getAttribute('href')).toEndWith(`/conversations/${subagents.data.convId}`);
  seek(5);
  expect(openTrace().textContent).toContain('3 agents · Subturn 2');
  const slider = seek(6);
  expect(slider.getAttribute('aria-valuetext')).toContain('Request 10 / 20. Turn 6.');
  expect(openTrace().textContent).toContain('Turn 6');
  expect(openTrace().getAttribute('href')).toEndWith(
    `/conversations/${subagents.data.convId}?turn=5`,
  );
});

it('opens the matching turn from a Chinese replay, without renumbering the trace', () => {
  stubMatchMedia({ '(prefers-reduced-motion: reduce)': true });
  show('zh');
  seek(7);
  expect(openTrace().textContent).toContain('第 10 轮');
  expect(openTrace().getAttribute('href')).toBe(
    `/zh/infx/agentx/${REPLAY_DATASET}/conversations/${steady.data.convId}?turn=9`,
  );
});

it('distinguishes the cumulative cache window from the tokens in the selected requests', () => {
  stubMatchMedia({ '(prefers-reduced-motion: reduce)': true });
  show('en');
  expect(readouts()).toEqual([
    ['Window 01–20', '95.9%'],
    ['Tokens · Request 20', '146,304', '1,856', '116'],
  ]);
  seek(7);
  expect(readouts()[0]).toEqual(['Window 01–07', '92.4%']);
  expect(figure().textContent).not.toContain('95.9%');
  act(() => tabs()[1].click());
  seek(4);
  expect(readouts()).toEqual([
    ['Window 01–06', '62.4%'],
    ['Tokens · Requests 04–06', '0', '104,704', '1,518'],
  ]);
  seek(1);
  expect(readouts()[0][0]).toBe('Window 01');
});

it('counts newly drawn input in the window only once prefill begins', () => {
  stubMatchMedia();
  show('en');
  showRows(1);
  act(() => replayButton().click());
  advance(LEAD_OUT_MS);
  expect(figure().querySelector('dl')?.getAttribute('aria-label')).toBe('Window –');
  advance(steady.timeline[0].prefill - LEAD_OUT_MS);
  expect(figure().querySelector('dl')?.getAttribute('aria-label')).toBe('Window 01');
});

it('maps a tap on a grouped subagent row back to its chronological step and all parallel peers', () => {
  stubMatchMedia();
  show('en');
  act(() => tabs()[1].click());
  const rows = container.querySelectorAll<SVGGElement>('[data-testid=agentx-session-replay-row]');
  // Request 07 is displayed directly below request 04 on the same subagent lane.
  act(() => {
    rows[4].dispatchEvent(
      new PointerEvent('pointerup', { bubbles: true, pointerType: 'touch', button: 0 }),
    );
  });
  expect(figure().dataset.replay).toBe('rest');
  expect(figure().textContent).toContain('Request 07–09 / 20');
  expect(figure().textContent).toContain('Tokens · Requests 07–09');
  expect(container.querySelector<HTMLInputElement>('input[type=range]')?.value).toBe('5');
  expect([...rows].filter((row) => row.dataset.current !== undefined)).toEqual([
    rows[4],
    rows[6],
    rows[8],
  ]);
  expect(track).toHaveBeenCalledWith('agentx_replay_request_selected', {
    case: 'subagents',
    step: 4,
  });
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
