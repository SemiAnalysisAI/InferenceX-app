/**
 * The five checks the offline validator re-runs from the raw samples before a point is
 * Validated. Reason codes mirror InferenceX's `inferencex-e2e/infx/results/power/` at the
 * power-model pin. The thresholds come from that pin's `thresholds.json`, which
 * `scripts/generate-power-model-parity.py` copies into `power-validity-thresholds.json`.
 */

import thresholds from '@/lib/power/power-validity-thresholds.json';

export const MAX_SAMPLE_GAP_SECONDS = thresholds.max_sample_gap_seconds;
export const CLOCK_TOLERANCE_SECONDS = thresholds.clock_tolerance_seconds;
export const CLOCK_TOLERANCE_FRACTION = thresholds.clock_tolerance_fraction;

export const VALIDITY_CHECKS = [
  { id: 'devices', reason: 'expected_device_missing' },
  { id: 'gap', reason: 'sample_gap_exceeded' },
  { id: 'clock', reason: 'measurement_window_clock_mismatch' },
  { id: 'producer', reason: 'producer_commit_mismatch' },
  { id: 'tokens', reason: 'invalid_output_token_count' },
] as const;
export type ValidityCheckId = (typeof VALIDITY_CHECKS)[number]['id'];
