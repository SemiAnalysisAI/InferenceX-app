import { describe, expect, it } from 'bun:test';
import type { Json } from './bundle';
import { enginePeakMemoryMb } from './peak-memory';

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
});
