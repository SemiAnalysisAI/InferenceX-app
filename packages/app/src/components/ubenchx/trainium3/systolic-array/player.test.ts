import { describe, expect, it } from 'bun:test';

import {
  INITIAL_PLAYER,
  lastSystolicStep,
  playerReducer,
  SYSTOLIC_PLAY_INTERVAL_MS,
  type PlayerAction,
  type PlayerState,
} from './player';

const run = (state: PlayerState, ...actions: PlayerAction[]) =>
  actions.reduce((current, action) => playerReducer(current, action), state);

const go = (to: number): PlayerAction => ({ type: 'go', to });

describe('systolic array player', () => {
  it('starts on the empty array of the N = 5 model, paused, with nothing isolated', () => {
    expect(INITIAL_PLAYER).toEqual({
      n: 5,
      step: 0,
      direction: 0,
      tick: 0,
      playing: false,
      selection: null,
    });
    expect(SYSTOLIC_PLAY_INTERVAL_MS).toBe(1700);
  });

  it('knows the last frame of each model', () => {
    expect(lastSystolicStep(3)).toBe(10);
    expect(lastSystolicStep(5)).toBe(12);
    expect(lastSystolicStep(8)).toBe(15);
  });

  it('draws a transition only for a move of exactly one step', () => {
    const forward = run(INITIAL_PLAYER, go(1));
    expect(forward).toMatchObject({ step: 1, direction: 1, tick: 1 });
    const jump = run(forward, go(8));
    expect(jump).toMatchObject({ step: 8, direction: 0, tick: 2 });
    const back = run(jump, go(7));
    expect(back).toMatchObject({ step: 7, direction: -1, tick: 3 });
    // A jump that happens to land one step away still animates, as a single step would.
    expect(run(back, go(8))).toMatchObject({ step: 8, direction: 1 });
  });

  it('clamps to the schedule and still counts the move', () => {
    expect(run(INITIAL_PLAYER, go(-1))).toMatchObject({ step: 0, direction: 0, tick: 1 });
    expect(run(INITIAL_PLAYER, go(99))).toMatchObject({ step: 12, direction: 0 });
    const end = run(INITIAL_PLAYER, go(12));
    expect(run(end, go(13))).toMatchObject({ step: 12, direction: 0, tick: 2 });
    expect(run(INITIAL_PLAYER, go(3.9))).toMatchObject({ step: 3 });
  });

  it('plays one step per tick and stops on the last frame', () => {
    let state = run(INITIAL_PLAYER, { type: 'toggle-play' });
    expect(state).toMatchObject({ step: 0, playing: true, tick: 0 });
    for (let step = 1; step <= 11; step++) {
      state = run(state, { type: 'advance' });
      expect(state).toMatchObject({ step, direction: 1, playing: true });
    }
    state = run(state, { type: 'advance' });
    expect(state).toMatchObject({ step: 12, direction: 1, playing: false });
    // The timer may fire once more before it is cleared.
    expect(run(state, { type: 'advance' })).toBe(state);
  });

  it('ignores the timer while paused, and pauses on a second press', () => {
    expect(run(INITIAL_PLAYER, { type: 'advance' })).toBe(INITIAL_PLAYER);
    const playing = run(INITIAL_PLAYER, go(4), { type: 'toggle-play' });
    const paused = run(playing, { type: 'toggle-play' });
    expect(paused).toMatchObject({ step: 4, playing: false });
    expect(run(paused, { type: 'advance' })).toBe(paused);
  });

  it('restarts from the empty array when Play is pressed on the last frame', () => {
    const end = run(INITIAL_PLAYER, go(12));
    expect(run(end, { type: 'toggle-play' })).toMatchObject({
      step: 0,
      direction: 0,
      playing: true,
      tick: 2,
    });
  });

  it('keeps playing through manual steps, until one reaches the last frame', () => {
    const playing = run(INITIAL_PLAYER, { type: 'toggle-play' }, go(1), go(5), go(4));
    expect(playing).toMatchObject({ step: 4, playing: true });
    expect(run(playing, go(12))).toMatchObject({ step: 12, playing: false });
  });

  it('isolates an output, toggles it off, and does not replay the transition', () => {
    const stepped = run(INITIAL_PLAYER, go(1));
    const picked = run(stepped, { type: 'pick', cell: { i: 1, j: 2 } });
    expect(picked.selection).toEqual({ i: 1, j: 2 });
    expect(picked).toMatchObject({ step: 1, direction: 1, tick: 1 });
    expect(run(picked, { type: 'pick', cell: { i: 2, j: 2 } }).selection).toEqual({ i: 2, j: 2 });
    expect(run(picked, { type: 'pick', cell: { i: 1, j: 2 } }).selection).toBeNull();
    expect(run(picked, { type: 'pick', cell: null }).selection).toBeNull();
    // Stepping keeps the isolated output.
    expect(run(picked, go(2)).selection).toEqual({ i: 1, j: 2 });
  });

  it('starts over when N changes, and leaves the state alone when it does not', () => {
    const busy = run(
      INITIAL_PLAYER,
      go(8),
      { type: 'pick', cell: { i: 3, j: 4 } },
      {
        type: 'toggle-play',
      },
    );
    expect(run(busy, { type: 'columns', n: 5 })).toBe(busy);
    const wider = run(busy, { type: 'columns', n: 8 });
    expect(wider).toEqual({
      n: 8,
      step: 0,
      direction: 0,
      tick: busy.tick + 1,
      playing: false,
      selection: null,
    });
    expect(run(wider, go(99))).toMatchObject({ step: 15 });
    expect(run(wider, { type: 'columns', n: 3 }, go(99))).toMatchObject({ n: 3, step: 10 });
  });
});
