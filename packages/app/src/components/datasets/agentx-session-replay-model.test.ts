import { describe, expect, it } from 'bun:test';

import { CASES } from './agentx-session-replay-cases';
import {
  buildReplay,
  CONTEXT_CAP,
  frameAt,
  LEAD_OUT_MS,
  REPLAYS,
  REST_HOLD_MS,
} from './agentx-session-replay-model';

const replayOf = (key: string) => REPLAYS.find((replay) => replay.key === key)!;

describe('session replay cases', () => {
  it('replays 20 requests per case, each inside the plotted context axis', () => {
    expect(REPLAYS.map((replay) => replay.key)).toEqual([
      'steady',
      'subagents',
      'prefixBreak',
      'largeInput',
      'compaction',
    ]);
    for (const replay of REPLAYS) {
      expect(replay.rows).toHaveLength(20);
      expect(replay.data.firstRequest + 19).toBeLessThanOrEqual(replay.data.totalRequests);
      for (const row of replay.rows) {
        expect(row.cached + row.fresh + row.output).toBeLessThanOrEqual(CONTEXT_CAP);
      }
    }
  });

  it('never serves more from cache than the same agent sent on its previous request', () => {
    for (const replay of REPLAYS) {
      const last = new Map<number | null, number>();
      for (const row of replay.rows) {
        const previous = last.get(row.lane);
        if (previous !== undefined) expect(row.cached).toBeLessThanOrEqual(previous);
        last.set(row.lane, row.cached + row.fresh + row.output);
      }
    }
  });

  it('puts each case callout on the request that shows its pattern', () => {
    const at = (key: string) => {
      const replay = replayOf(key);
      return replay.rows.filter((row) => row.step === replay.data.callout);
    };
    expect(at('subagents').map((row) => [row.lane, row.cached])).toEqual([
      [0, 0],
      [1, 0],
      [2, 0],
    ]);
    expect(at('prefixBreak')).toMatchObject([{ cached: 118_720, fresh: 116_864 }]);
    expect(at('largeInput')).toMatchObject([{ cached: 103_040, fresh: 82_560 }]);
    const compaction = replayOf('compaction');
    const [before] = compaction.rows.filter((row) => row.step === compaction.data.callout! - 1);
    const [after] = at('compaction');
    expect(Math.round((before.cached + before.fresh) / 1000)).toBe(252);
    expect(Math.round((after.cached + after.fresh) / 1000)).toBe(75);
  });
});

describe('replay timeline', () => {
  it('plays every note slowly and hurries through the look-alike turns between them', () => {
    for (const replay of REPLAYS) {
      const notes: number[] = [];
      for (let time = LEAD_OUT_MS; time < replay.duration; time += 10) {
        const note = replay.noteAt[frameAt(replay, time).step];
        if (note !== notes.at(-1)) notes.push(note);
      }
      expect(notes).toEqual(replay.data.notes.map((_, index) => index));
      for (const [step, timing] of replay.timeline.entries()) {
        const length = timing.end - timing.start;
        if (replay.slow[step]) expect(length).toBe(2_700);
        else expect(length).toBeLessThanOrEqual(800);
      }
      expect(replay.loop).toBe(replay.duration + REST_HOLD_MS);
      expect(frameAt(replay, 0)).toEqual({ ...replay.restFrame, phase: 'out' });
      expect(frameAt(replay, replay.duration)).toBe(replay.restFrame);
    }
  });

  it('shows each number of a slow step once its bar segment starts', () => {
    const replay = replayOf('largeInput');
    const step = replay.data.callout!;
    const [row] = replay.rows.filter((item) => item.step === step);
    const { start, prefill, decode } = replay.timeline[step];
    expect(frameAt(replay, start)).toMatchObject({ cached: row.cached, fresh: null, output: null });
    expect(frameAt(replay, prefill)).toMatchObject({ fresh: row.fresh, output: null });
    expect(frameAt(replay, decode).output).toBe(row.output);
    expect(frameAt(replay, replay.timeline[0].start).hit).toBeNull();
  });

  it("draws a subagent's next request under its first and carries each bar from its agent", () => {
    const replay = replayOf('subagents');
    expect(replay.displayRows.slice(3, 9).map((row) => row.lane)).toEqual([0, 0, 1, 1, 2, 2]);
    // Subagents start cold, and the main agent resumes 7 rows under its previous request.
    expect(replay.displayRows.slice(0, 10).map((row) => row.carry)).toEqual([
      0, 1, 1, 0, 1, 0, 1, 0, 1, 7,
    ]);
    for (const [index, row] of replay.displayRows.entries()) {
      if (row.carry) expect(index - row.carry).toBeGreaterThanOrEqual(0);
    }
  });

  it('starts a cold request from an empty bar instead of carrying one down', () => {
    const replay = buildReplay({
      ...CASES[0],
      steps: [
        [{ lane: null, cached: 0, fresh: 10, output: 1 }],
        [{ lane: null, cached: 0, fresh: 20, output: 1 }],
      ],
      notes: [0],
    });
    expect(replay.displayRows.map((row) => row.carry)).toEqual([0, 0]);
  });
});
