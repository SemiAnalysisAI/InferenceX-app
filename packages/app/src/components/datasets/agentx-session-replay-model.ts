import { CASES, type CaseData, type CaseKey } from './agentx-session-replay-cases';

export const CONTEXT_CAP = 256_000;

export interface ReplayRow {
  step: number;
  lane: number | null;
  cached: number;
  fresh: number;
  output: number;
}

export interface DisplayRow extends ReplayRow {
  /** Position in request order, before grouping by agent. */
  ordinal: number;
  /** How many rows up the same agent's previous request sits (0 for none or a cold start). */
  carry: number;
}

export interface StepTiming {
  start: number;
  prefill: number;
  decode: number;
  drawn: number;
  end: number;
}

export interface Frame {
  /** `rest` is the finished chart, `out` is that chart fading away, `play` is drawing. */
  phase: 'rest' | 'out' | 'play';
  step: number;
  /** The numbers under the chart for `step`; null until that bar segment starts moving. */
  cached: number;
  fresh: number | null;
  output: number | null;
  /** Session cache hit through the last request whose input is drawn. */
  hit: number | null;
}

export interface Replay {
  key: CaseKey;
  data: CaseData;
  rows: ReplayRow[];
  displayRows: DisplayRow[];
  /** Index into the case's notes for each step: a step without a note keeps the one before. */
  noteAt: number[];
  /** Steps that play slowly so their note can be read; the rest are quick look-alike turns. */
  slow: boolean[];
  timeline: StepTiming[];
  duration: number;
  /** One full loop: the drawing plus the finished chart's hold. */
  loop: number;
  restFrame: Frame;
}

/** The finished chart fades out for this long before a replay draws. */
export const LEAD_OUT_MS = 250;
/** The finished chart holds this long before the next case plays. */
export const REST_HOLD_MS = 4_000;

/** Carry, prefill, decode and hold time of a step that introduces a note, in ms. */
const SLOW = [400, 550, 350, 1_400];
/** Shares of a quick turn, which shortens from 800 ms to 450 ms after each slow step. */
const QUICK = [0.45, 0.33, 0.22];

export function buildReplay(data: CaseData): Replay {
  const rows = data.steps.flatMap((requests, step) =>
    requests.map(([cached, fresh, output, lane = null]) => ({ step, lane, cached, fresh, output })),
  );
  const fanOut = rows.find((row) => row.lane !== null)?.step ?? Infinity;
  // Rows in drawing order, each subagent's requests stacked under its first.
  const ordered = rows
    .map((row, index) => ({ ...row, ordinal: index + 1 }))
    .sort(
      (a, b) =>
        (a.lane === null ? a.step : fanOut) - (b.lane === null ? b.step : fanOut) ||
        (a.lane ?? 0) - (b.lane ?? 0) ||
        a.step - b.step,
    );
  const displayRows = ordered.map((row, index) => {
    const from = ordered.findLastIndex((other, at) => at < index && other.lane === row.lane);
    return { ...row, carry: from === -1 || row.cached === 0 ? 0 : index - from };
  });

  const noteAt = data.steps.map((_, step) => data.notes.findLastIndex((at) => at <= step));
  const slow = data.steps.map((_, step) => data.notes.includes(step));

  let clock = LEAD_OUT_MS;
  let sinceSlow = 0;
  const timeline = data.steps.map((_, step) => {
    let phases: number[];
    if (slow[step]) {
      phases = SLOW;
      sinceSlow = 0;
    } else {
      sinceSlow += 1;
      const turn = Math.max(450, 800 - 70 * (sinceSlow - 1));
      phases = [...QUICK.map((share) => Math.round(share * turn)), 0];
    }
    const [carry, prefill, decode, hold] = phases;
    const start = clock;
    clock += carry + prefill + decode + hold;
    return {
      start,
      prefill: start + carry,
      decode: start + carry + prefill,
      drawn: clock - hold,
      end: clock,
    };
  });

  const script = { key: data.key, data, rows, displayRows, noteAt, slow, timeline };
  const duration = clock;
  return {
    ...script,
    duration,
    loop: duration + REST_HOLD_MS,
    restFrame: { ...drawing(script, duration - 1), phase: 'rest' },
  };
}

type Script = Pick<Replay, 'rows' | 'slow' | 'timeline'>;

function drawing(replay: Script, time: number): Frame {
  const step = replay.timeline.findIndex((timing) => time < timing.end);
  const requests = replay.rows.filter((row) => row.step === step);
  const total = (key: 'cached' | 'fresh' | 'output') =>
    requests.reduce((sum, row) => sum + row[key], 0);
  // Quick turns set every number at once, or they would flicker.
  const quick = !replay.slow[step];
  const input = quick || time >= replay.timeline[step].prefill;
  return {
    phase: 'play',
    step,
    cached: total('cached'),
    fresh: input ? total('fresh') : null,
    output: quick || time >= replay.timeline[step].decode ? total('output') : null,
    hit: input || step > 0 ? sessionCacheHit(replay.rows, input ? step : step - 1) : null,
  };
}

/** What the replay shows `time` ms after it began; outside a replay, the finished chart. */
export function frameAt(replay: Replay, time: number): Frame {
  if (!(time >= 0 && time < replay.duration)) return replay.restFrame;
  return time < LEAD_OUT_MS ? { ...replay.restFrame, phase: 'out' } : drawing(replay, time);
}

/** The next moment `frameAt` changes, or null once the replay is over. */
export function nextChange(replay: Replay, time: number): number | null {
  const moments = replay.timeline.flatMap(({ start, prefill, decode }, step) =>
    replay.slow[step] ? [start, prefill, decode] : [start],
  );
  return [...moments, replay.duration].find((moment) => moment > time) ?? null;
}

export function sessionCacheHit(rows: ReplayRow[], throughStep: number): number {
  let cached = 0;
  let input = 0;
  for (const row of rows) {
    if (row.step > throughStep) continue;
    cached += row.cached;
    input += row.cached + row.fresh;
  }
  return input > 0 ? cached / input : 0;
}

export const REPLAYS = CASES.map(buildReplay);
