import { describe, expect, it } from 'bun:test';

import {
  cacheUnavailable as mirroredCacheUnavailable,
  countersUnavailable as mirroredCountersUnavailable,
} from '@semianalysisai/inferencex-db/lib/agentx-visibility';

import { cacheUnavailable, countersUnavailable, type ServerEvidence } from './server-evidence';

// The backfill guard cannot import app code, so it keeps a copy of these
// predicates. Any divergence would let a write hide figures the site shows.
const axes: Record<string, unknown[]> = {
  server_counter_status: [undefined, 'verified', 'mismatch', 'missing', 'unverified', 'other'],
  server_cache_available: [undefined, true, false, 1],
  server_cache_incomplete: [undefined, null, 0, 1],
  server_metrics_ingest_version: [undefined, null, 1],
  server_token_coverage_mismatch: [undefined, 0, 1],
  server_gpu_cache_hit_rate: [undefined, null, 0, 0.4, 1, -0.1, 1.2, Number.NaN],
  server_cpu_cache_hit_rate: [undefined, null, 0, 0.3, 0.7, 1.5],
  server_external_cache_hit_rate: [undefined, null, 0.2, 0.6, 1.1],
};

function* grid(
  keys: string[],
  point: Record<string, unknown> = {},
): Generator<Record<string, unknown>> {
  const [key, ...rest] = keys;
  if (key === undefined) {
    yield point;
    return;
  }
  for (const value of axes[key]!) {
    const next = { ...point };
    if (value !== undefined) next[key] = value;
    yield* grid(rest, next);
  }
}

describe('backfill guard mirror of server evidence predicates', () => {
  it('agrees with the app on every combination', () => {
    const outcomes = new Set<string>();
    for (const point of grid(Object.keys(axes))) {
      // The grid deliberately includes wire values outside the declared types.
      const wire = point as ServerEvidence;
      const app = [cacheUnavailable(wire), countersUnavailable(wire)];
      expect([mirroredCacheUnavailable(point), mirroredCountersUnavailable(point)]).toEqual(app);
      outcomes.add(app.join(','));
    }
    // Available, cache withheld alone, and both withheld.
    expect(outcomes.size).toBe(3);
  });
});
