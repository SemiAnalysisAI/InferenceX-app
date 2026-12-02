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

/** `time_breakdown` as the benchmark builds it for Wan2.2 on SGLang, 8 H100 (run 44198185716). */
const SGLANG_BLOCK: Json = {
  client_measured: {
    accepted_to_terminal_median_seconds: 28.22995850839652,
    submit_to_accepted_median_seconds: 0.005264080595225096,
    terminal_to_media_median_seconds: 0.039484557462856174,
  },
  cold_start: {
    first_request_started_at: '2026-11-17T23:53:13.331264Z',
    first_request_submit_to_media_seconds: 28.679917050059885,
    launcher_ready_at: '2026-11-17T23:51:46.989871Z',
    server_entry_started_at: '2026-11-17T23:22:44.000000Z',
    steady_submit_to_media_median_seconds: 28.2743625624571,
  },
  engine_reported: {
    source: 'pipeline stage timers in the engine log',
    stage_median_seconds: {
      DecodingStage: 0.96745,
      DenoisingStage: 27.078699999999998,
      InputValidationStage: 0,
      LatentPreparationStage: 0.0001,
      TextEncodingStage: 0.0979,
      TimestepPreparationStage: 0.0002,
    },
    unavailable_reason: null,
  },
};
/** The same block for the vLLM-Omni run above, whose engine has no stage evidence. */
const VLLM_OMNI_BLOCK: Json = {
  client_measured: {
    accepted_to_terminal_median_seconds: 17.04329379252158,
    submit_to_accepted_median_seconds: 0.002214764477685094,
    terminal_to_media_median_seconds: 0.026940583367832005,
  },
  cold_start: {
    first_request_submit_to_media_seconds: 20.120641300920397,
    launcher_ready_at: '2026-11-15T03:52:23.402237Z',
    server_entry_started_at: '2026-11-15T03:47:01.505713Z',
    steady_submit_to_media_median_seconds: 17.072063950588927,
  },
  engine_reported: {
    stage_median_seconds: null,
    unavailable_reason: 'no stage evidence: this engine has no log policy',
  },
};

describe('where a clip’s time goes', () => {
  it('compares the first clip after load with the steady median on the same boundary', () => {
    const split = timeSplit(cell([WARMUP, ...MEASURED]));
    expect(split.firstSeconds).toBe(20.1206);
    expect(split.steadySeconds).toBe(17.032);
    // 3.0886 s over 17.032 s. Against the warmup's 20.3308 s `latency_seconds` it would read 19.4%.
    expect(split.firstOverSteady).toBeCloseTo(0.1813, 4);
  });

  it('splits the steady clip into client-measured parts that add up to its median', () => {
    const { client } = timeSplit(cell([WARMUP, ...MEASURED]));
    expect(client!.accepted).toBe(0.0023);
    expect(client!.engine).toBeCloseTo(17.0006, 6);
    expect(client!.download).toBeCloseTo(0.0291, 6);
    expect(client!.accepted + client!.engine + client!.download).toBeCloseTo(17.032, 6);
  });

  it('leaves out failed requests and clips whose media is invalid', () => {
    const split = timeSplit(
      cell([WARMUP, ...MEASURED, record('measurement', [0.5, 90, 99], false)]),
    );
    expect(split.steadySeconds).toBe(17.032);
    expect(split.client!.accepted).toBe(0.0023);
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

  it('records no stage timing or server start for a receipt without the block', () => {
    const split = timeSplit(cell([WARMUP, ...MEASURED]));
    expect(split.stages).toBeNull();
    expect(split.unstagedSeconds).toBeNull();
    expect(split.stagesUnavailable).toBeNull();
    expect(split.startupSeconds).toBeNull();
  });

  it('reads the bundle’s own breakdown ahead of the records', () => {
    // The records are another run's, so every figure below can only have come from the block.
    const split = timeSplit(cell([WARMUP, ...MEASURED], SGLANG_BLOCK));
    expect(split.firstSeconds).toBe(28.679917050059885);
    expect(split.steadySeconds).toBe(28.2743625624571);
    expect(split.client).toEqual({
      accepted: 0.005264080595225096,
      engine: 28.22995850839652,
      download: 0.039484557462856174,
    });
    expect(split.stages).toEqual([
      { name: 'DenoisingStage', seconds: 27.078699999999998 },
      { name: 'DecodingStage', seconds: 0.96745 },
      { name: 'TextEncodingStage', seconds: 0.0979 },
      { name: 'TimestepPreparationStage', seconds: 0.0002 },
      { name: 'LatentPreparationStage', seconds: 0.0001 },
      { name: 'InputValidationStage', seconds: 0 },
    ]);
    // 28.2300 s waiting on the engine, 28.1444 s of it inside the six stages.
    expect(split.unstagedSeconds).toBeCloseTo(0.0856, 4);
    // 23:22:44 to 23:51:46.99.
    expect(split.startupSeconds).toBeCloseTo(1742.99, 2);
  });

  it('keeps the recorded reason when the engine reported no stages', () => {
    const split = timeSplit(cell([WARMUP, ...MEASURED], VLLM_OMNI_BLOCK));
    expect(split.stages).toBeNull();
    expect(split.unstagedSeconds).toBeNull();
    expect(split.stagesUnavailable).toBe('no stage evidence: this engine has no log policy');
    // 03:47:01.51 to 03:52:23.40.
    expect(split.startupSeconds).toBeCloseTo(321.9, 1);
  });
});
