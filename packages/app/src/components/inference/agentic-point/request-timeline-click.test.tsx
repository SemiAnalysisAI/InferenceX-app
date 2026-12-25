// @test-environment jsdom
import { beforeEach, describe, expect, it, vi, mock } from 'bun:test';

import type { RequestRecord } from '@semianalysisai/inferencex-db/etl/compute-request-timeline';

import { click, dispatch, get, render } from '@/test/dom';
import { RequestTimelineView } from './request-timeline';
import { timelineOf } from './timeline-test-helpers';

const push = vi.fn();
mock.module('next/navigation', () => ({
  usePathname: () => '/infx/inference/agentic/1',
  useRouter: () => ({ push }),
}));

const SECOND = 1_000_000_000;
const request = (cid: string, ti: number, start: number, end: number): RequestRecord => ({
  cid,
  ti,
  wid: 'worker-1',
  ad: 0,
  phase: 'profiling',
  credit: start * SECOND,
  start: start * SECOND,
  ack: null,
  end: end * SECOND,
  ttftMs: null,
  tpotMs: null,
  isl: null,
  osl: null,
  cancelled: false,
});
const data = timelineOf([
  ...Array.from({ length: 300 }, (_, turn) => request('short', turn, turn, turn + 1)),
  request('long', 7, 0, 1000),
]);
const PX_PER_SECOND = 908 / 1000;

const at = (type: string, second: number) =>
  new MouseEvent(type, { bubbles: true, cancelable: true, clientX: second * PX_PER_SECOND });

function press(target: Element, fromSecond: number, toSecond = fromSecond) {
  dispatch(target, at('mousedown', fromSecond));
  dispatch(target, at('mousemove', toSecond));
  dispatch(target, at('mouseup', toSecond));
  const event = at('click', toSecond);
  dispatch(target, event);
  return event;
}

beforeEach(() => {
  push.mockClear();
  sessionStorage.clear();
  render(<RequestTimelineView data={data} datasetSlug="traces" pointId={1} />);
});

describe('RequestTimelineView bar clicks', () => {
  it('opens the conversation of a bar on a click, but not at the end of a pan', () => {
    const bar = get('a[href*="/conversations/long"]');
    expect(press(bar, 400, 500).defaultPrevented).toBe(true);
    expect(push).not.toHaveBeenCalled();
    press(bar, 400, 401);
    expect(push.mock.calls).toEqual([['/infx/agentx/traces/conversations/long?turn=7']]);
  });

  it('finds the request under the pointer in a row drawn as one path', () => {
    click(get('[data-testid="timeline-mode-worker"]'));
    const row = get('[data-testid="timeline-busy-row"] path:nth-child(2)');
    press(row, 100.9);
    press(row, 450);
    expect(push.mock.calls).toEqual([
      ['/infx/agentx/traces/conversations/short?turn=100'],
      ['/infx/agentx/traces/conversations/long?turn=7'],
    ]);
    press(row, 450, 600);
    expect(push).toHaveBeenCalledTimes(2);
  });

  it('shows the request under the pointer in the tooltip', () => {
    click(get('[data-testid="timeline-mode-worker"]'));
    const row = get('[data-testid="timeline-busy-row"] path:nth-child(2)');
    dispatch(row, at('mousemove', 100.5));
    expect(get('[data-testid="request-timeline-tooltip"]').textContent).toContain('1.00s');
    dispatch(row, at('mousemove', 450));
    expect(get('[data-testid="request-timeline-tooltip"]').textContent).toContain('16.67m');
  });
});
