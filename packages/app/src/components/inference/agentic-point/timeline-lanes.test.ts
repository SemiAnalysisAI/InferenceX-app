import { describe, expect, it } from 'bun:test';

import type { RequestRecord } from '@semianalysisai/inferencex-db/etl/compute-request-timeline';

import type { StagePhase } from './phase-slice';
import { timelineRequest } from './timeline-lanes';
import { timelineLanesWire, timelineOf } from './timeline-test-helpers';

const request = (startUs: number, overrides: Partial<RequestRecord> = {}): RequestRecord => ({
  cid: 'conversation',
  ri: 0,
  ti: 0,
  srcOuter: 0,
  srcInner: 0,
  wid: 'worker-a',
  ad: 0,
  phase: 'profiling',
  credit: startUs * 1000,
  start: startUs * 1000,
  ack: null,
  end: (startUs + 5) * 1000,
  ttftMs: 1.234,
  tpotMs: null,
  isl: 100,
  osl: 0,
  cancelled: false,
  ...overrides,
});

/** Every request of a phase by start, as the timeline shows it. */
function shown(records: RequestRecord[], name: StagePhase = 'profiling') {
  const timeline = timelineOf(records);
  const phase = timeline.phases[name];
  return phase.lanes
    .flatMap((lane) =>
      Array.from({ length: lane.to - lane.from }, (_, index) =>
        timelineRequest(timeline, phase, lane, lane.from + index),
      ),
    )
    .toSorted((a, b) => a.start - b.start);
}

describe('timeline lanes', () => {
  it('returns every request with the fields it was sent with', () => {
    const records = [
      request(0, { ti: 7, srcOuter: 40, srcInner: 3, credit: 0, isl: 90_000, osl: 12 }),
      request(3, { cid: 'conversation::sa:subagent_001_ab', ad: 1, wid: 'worker-b', isl: null }),
      request(4, { ri: 1, ti: 7, ttftMs: null, osl: null, cancelled: true }),
      request(9, { ti: 8, srcOuter: undefined, srcInner: undefined, credit: 6000, isl: 17 }),
      request(20, { ti: 9, wid: 'worker-b', ttftMs: 0, isl: 0 }),
      request(31, { ri: undefined, ti: 2, end: 31_000 }),
      request(40, { ti: 5, srcOuter: 12 }),
    ];
    expect(shown(records)).toEqual(
      records.map(({ ack: _ack, tpotMs: _tpotMs, ...drawn }) => drawn),
    );
  });

  it('keeps the requests of one worker and one replay together, by start', () => {
    const { lanes } = timelineOf([
      request(0),
      request(1, { ri: 1 }),
      request(2, { wid: 'worker-b' }),
      request(3),
      request(4, { ri: 1 }),
    ]).phases.profiling;
    expect(
      lanes.map(({ ri, wid, from, to, firstStart }) => [ri, wid, from, to, firstStart]),
    ).toEqual([
      [0, 'worker-a', 0, 2, 0],
      [0, 'worker-b', 2, 3, 2000],
      [1, 'worker-a', 3, 5, 1000],
    ]);
  });

  it('sends the steps of a conversation, not its full values', () => {
    const { requests } = timelineLanesWire(
      [0, 10, 20].map((start, index) => request(start, { ti: index + 4, isl: 50_000 + index })),
    );
    expect(requests.turn).toEqual([4, 1, 1]);
    expect(requests.start).toEqual([0, 10, 10]);
    expect(requests.isl).toEqual([50_001, 1, 1]);
  });

  it('shows one phase for both filters when the run has no warmup', () => {
    const { hasWarmup, phases, count } = timelineOf([request(5), request(9)]);
    expect(hasWarmup).toBe(false);
    expect(phases.warmup).toBe(phases.profiling);
    expect(phases.profiling).toMatchObject({ count: 2, originNs: 0 });
    expect(count).toBe(2);
  });

  it('splits a lane at the first profiling request and shows that phase from zero', () => {
    const boundaryUs = 323_544_655;
    const records = [
      request(boundaryUs - 1, { phase: 'warmup', isl: 1 }),
      request(boundaryUs, { isl: 2, credit: (boundaryUs - 1) * 1000 }),
      request(boundaryUs + 7, { isl: 3 }),
    ];
    expect(shown(records, 'warmup').map(({ isl, start }) => [isl, start])).toEqual([
      [1, (boundaryUs - 1) * 1000],
    ]);
    expect(shown(records).map(({ isl, credit, start, end }) => [isl, credit, start, end])).toEqual([
      [2, -1000, 0, 5000],
      [3, 7000, 7000, 12_000],
    ]);
    expect(timelineOf(records)).toMatchObject({
      count: 3,
      hasWarmup: true,
      phases: { warmup: { count: 1 }, profiling: { count: 2 } },
    });
  });

  it('shows a run that stopped during warmup in full', () => {
    const { hasWarmup, phases } = timelineOf([request(5, { phase: 'warmup' })]);
    expect(hasWarmup).toBe(true);
    expect(phases.profiling.count).toBe(1);
    expect(phases.warmup.count).toBe(1);
  });
});
