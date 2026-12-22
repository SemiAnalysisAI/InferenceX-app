import {
  SYSTOLIC_ARRAY_DEFAULT_COLUMNS,
  SYSTOLIC_ARRAY_MODELS,
  type SystolicColumns,
} from './result';

export interface SystolicSelection {
  i: number;
  j: number;
}

export interface PlayerState {
  /** Moving columns of the model being shown. */
  n: SystolicColumns;
  /** Index into the model's schedule. */
  step: number;
  /** 1 after one step forward, -1 after one step back, 0 after a jump: which transition to draw. */
  direction: -1 | 0 | 1;
  /** Counts the moves, so the drawing can replay its transition on every one. */
  tick: number;
  playing: boolean;
  /** The output isolated by the reader, if any. */
  selection: SystolicSelection | null;
}

export type PlayerAction =
  | { type: 'go'; to: number }
  /** The play timer: one step forward, stopping at the last frame. */
  | { type: 'advance' }
  | { type: 'toggle-play' }
  /** Isolates an output; picking the isolated one again, or null, shows everything. */
  | { type: 'pick'; cell: SystolicSelection | null }
  | { type: 'columns'; n: SystolicColumns };

/** Milliseconds a frame stays on screen while playing. */
export const SYSTOLIC_PLAY_INTERVAL_MS = 1700;

export const INITIAL_PLAYER: PlayerState = {
  n: SYSTOLIC_ARRAY_DEFAULT_COLUMNS,
  step: 0,
  direction: 0,
  tick: 0,
  playing: false,
  selection: null,
};

export const lastSystolicStep = (n: SystolicColumns) =>
  SYSTOLIC_ARRAY_MODELS[n].schedule.length - 1;

function go(state: PlayerState, to: number): PlayerState {
  const last = lastSystolicStep(state.n);
  const step = Math.max(0, Math.min(last, Math.trunc(to)));
  let direction: PlayerState['direction'] = 0;
  if (step === state.step + 1) direction = 1;
  else if (step === state.step - 1) direction = -1;
  return {
    ...state,
    step,
    direction,
    tick: state.tick + 1,
    // Playing ends on the last frame, however it was reached.
    playing: state.playing && step < last,
  };
}

export function playerReducer(state: PlayerState, action: PlayerAction): PlayerState {
  switch (action.type) {
    case 'go': {
      return go(state, action.to);
    }
    case 'advance': {
      return state.playing ? go(state, state.step + 1) : state;
    }
    case 'toggle-play': {
      if (state.playing) return { ...state, playing: false };
      // From the last frame, playing starts over with the empty array.
      if (state.step === lastSystolicStep(state.n)) return { ...go(state, 0), playing: true };
      return { ...state, playing: true };
    }
    case 'pick': {
      const { cell } = action;
      const same = cell !== null && state.selection?.i === cell.i && state.selection.j === cell.j;
      return { ...state, selection: same ? null : cell };
    }
    case 'columns': {
      if (action.n === state.n) return state;
      return { ...INITIAL_PLAYER, n: action.n, tick: state.tick + 1 };
    }
    default: {
      return state;
    }
  }
}
