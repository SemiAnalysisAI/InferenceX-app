import { describe, expect, it } from 'bun:test';
import type { Json } from './bundle';
import { cardMemoryGb, enginePeakMemoryMb } from './peak-memory';

/** A run record trimmed to what the reading uses. */
const record = (phase: string, peak: number | null, status = 'succeeded'): Json => ({
  phase,
  status,
  media: { valid: status === 'succeeded' },
  ...(peak === null ? {} : { provider_metrics: { inference_time_s: 16.9, peak_memory_mb: peak } }),
});
const cell = (records: Json[]) => ({ id: 'c1', run: { records } });
/** Wan2.2 on 8 B200 (run 43669876970): the warmup and the first three measured clips. */
const WAN_B200 = [
  record('warmup', 68072),
  record('measurement', 68312),
  record('measurement', 68292),
  record('measurement', 68290),
];
const none = { documents: new Map<string, Json>() };
const aggregate = (document: Json) => ({
  documents: new Map<string, Json>([['gpu/c1/aggregate.json', document]]),
});

describe('engine-reported peak memory', () => {
  it('takes the highest valid measured clip, never the warmup or a failed request', () => {
    expect(enginePeakMemoryMb(none, cell(WAN_B200))).toBe(68312);
    expect(
      enginePeakMemoryMb(
        none,
        cell([record('warmup', 99000), ...WAN_B200, record('measurement', 99000, 'failed')]),
      ),
    ).toBe(68312);
  });

  it('reads as not recorded when the engine reported none, as on MiniMax-H3', () => {
    expect(
      enginePeakMemoryMb(none, cell([record('warmup', null), record('measurement', null)])),
    ).toBeNull();
  });

  it('prefers the maximum InferenceX sealed in the cell aggregate', () => {
    expect(
      enginePeakMemoryMb(aggregate({ engine_peak_memory_mb_max: 70398 }), cell(WAN_B200)),
    ).toBe(70398);
    // An aggregate from before the field existed leaves the per-request values in charge.
    expect(enginePeakMemoryMb(aggregate({ precision: 'bf16' }), cell(WAN_B200))).toBe(68312);
  });

  it('knows a card’s memory only from the chip specs table', () => {
    expect(cardMemoryGb('b200')).toBe(180);
    expect(cardMemoryGb('h100')).toBe(80);
    // A100 is benchmarked but has no specs row, and GB200 is not B200.
    expect(cardMemoryGb('a100')).toBeNull();
    expect(cardMemoryGb('gb200')).toBe(186);
    expect(cardMemoryGb('unknown')).toBeNull();
  });
});
