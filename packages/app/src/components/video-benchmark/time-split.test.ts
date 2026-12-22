import { describe, expect, it } from 'bun:test';
import type { Json } from './bundle';
import { timeSplit } from './time-split';

/** A run record trimmed to what the split reads: seconds from submit to each client boundary. */
const record = (
  phase: string,
  [accepted, terminal, media]: (number | null)[],
  valid = true,
): Json => ({
  phase,
  status: valid ? 'succeeded' : 'failed',
  media: { valid },
  submit_to_accepted_seconds: accepted,
  submit_to_terminal_seconds: terminal,
  submit_to_media_seconds: media,
});
/** Wan2.2 on vLLM-Omni, 8 B200 (run 43669876970): the warmup and the first three measured clips. */
const WARMUP = {
  ...(record('warmup', [0.0085, 20.0403, 20.1206]) as object),
  // Also counts client-side validation, which a measured clip's does not.
  latency_seconds: 20.3308,
} as Json;
const MEASURED = [
  record('measurement', [0.0024, 16.9291, 16.9706]),
  record('measurement', [0.0023, 17.0029, 17.032]),
  record('measurement', [0.002, 17.0435, 17.072]),
];
const cell = (records: Json[], timeBreakdown: Json = null) => ({
  cell: { metrics: { time_breakdown: timeBreakdown } },
  run: { records },
});
/** What the block says for the vLLM-Omni run above, whose engine has no stage evidence. */
const NO_STAGES: Json = {
  engine_reported: {
    stage_median_seconds: null,
    unavailable_reason: 'no stage evidence: this engine has no log policy',
  },
};

describe('where a clip’s time goes', () => {
  it('splits the steady clip into client-measured parts that add up to its median', () => {
    const { client } = timeSplit(cell([WARMUP, ...MEASURED]));
    expect(client!.accepted).toBe(0.0023);
    expect(client!.engine).toBeCloseTo(17.0006, 6);
    expect(client!.download).toBeCloseTo(0.0291, 6);
    expect(client!.accepted + client!.engine + client!.download).toBeCloseTo(17.032, 6);
  });

  it('has no split when a valid clip lacks one of its boundaries', () => {
    const split = timeSplit(
      cell([WARMUP, ...MEASURED, record('measurement', [0.002, null, 17.1])]),
    );
    expect(split.client).toBeNull();
    // Every valid clip still has its downloaded-media time: 17.032 and 17.072 are the middle two.
    expect(split.steadySeconds).toBeCloseTo(17.052, 6);
  });

  it('has no first clip when the receipt has no warmup record', () => {
    const split = timeSplit(cell(MEASURED));
    expect(split.firstSeconds).toBeNull();
    expect(split.firstOverSteady).toBeNull();
  });

  it('keeps the recorded reason when the engine reported no stages', () => {
    const split = timeSplit(cell([WARMUP, ...MEASURED], NO_STAGES));
    expect(split.stages).toBeNull();
    expect(split.unstagedSeconds).toBeNull();
    expect(split.stagesUnavailable).toBe('no stage evidence: this engine has no log policy');
    expect(split.startupSeconds).toBeNull();
  });
});
