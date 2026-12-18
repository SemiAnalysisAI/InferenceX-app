import { describe, expect, it } from 'vitest';

import {
  manualHtx301BundleDigest,
  type ManualHtx301Payload,
  prepareManualHtx301Ingest,
} from './manual-htx301-ingest';

function resultRow(overrides: Record<string, unknown> = {}): Record<string, unknown> {
  return {
    hw: 'htx301-rack01',
    conc: 1,
    image: 'local:vllm-skymizer-lpu',
    model: 'deepseek-r1',
    infmax_model_prefix: 'deepseek-r1',
    framework: 'vllm',
    precision: 'bf16',
    spec_decoding: 'none',
    disagg: false,
    recipe_fingerprint: '',
    isl: 1024,
    osl: 1024,
    is_multinode: false,
    tp: 1,
    pp: 8,
    dcp_size: 1,
    pcp_size: 1,
    ep: 1,
    dp_attention: 'false',
    tput_per_gpu: 0.778,
    output_tput_per_gpu: 0.39,
    input_tput_per_gpu: 0.388,
    prefill_pp: 8,
    decode_pp: 8,
    ...overrides,
  };
}

function payload(results = [resultRow()]): ManualHtx301Payload {
  return {
    schema_version: 1,
    started_at: '2026-12-14T04:48:54.000Z',
    source: { host: 'node-1', run_id: '044854_223965274', ring: 'ring1' },
    results,
  };
}

describe('prepareManualHtx301Ingest', () => {
  it('normalizes and maps a fixed-sequence HTX301 bundle', () => {
    const result = prepareManualHtx301Ingest(payload());

    expect(result.ok).toBe(true);
    if (!result.ok) return;
    expect(result.value.bundleId).toMatch(/^sha256:[0-9a-f]{64}$/u);
    expect(result.value.date).toBe('2026-12-14');
    expect(result.value.localRunId).toBeLessThan(0);
    expect(result.value.payload.started_at).toBe('2026-12-14T04:48:54.000Z');
    expect(result.value.rows).toHaveLength(1);
    expect(result.value.rows[0].benchmarkType).toBe('single_turn');
  });

  it('uses canonical object-key ordering for the bundle digest', () => {
    const first = payload();
    const row = resultRow();
    const reversedRow = Object.fromEntries(Object.entries(row).toReversed());
    const second: ManualHtx301Payload = {
      results: [reversedRow],
      source: { ring: 'ring1', run_id: '044854_223965274', host: 'node-1' },
      started_at: '2026-12-14T04:48:54.000Z',
      schema_version: 1,
    };

    expect(manualHtx301BundleDigest(first)).toBe(manualHtx301BundleDigest(second));
  });

  it('rejects non-HTX301, malformed, and duplicate points', () => {
    expect(prepareManualHtx301Ingest(payload([resultRow({ hw: 'h100' })]))).toEqual({
      ok: false,
      error: 'invalid_result_row',
    });
    expect(prepareManualHtx301Ingest({ ...payload(), started_at: '2026-12-14T04:48:54' })).toEqual({
      ok: false,
      error: 'invalid_started_at',
    });
    expect(prepareManualHtx301Ingest(payload([resultRow(), resultRow()]))).toEqual({
      ok: false,
      error: 'duplicate_result',
    });
  });

  it('requires a bounded, filename-safe source identity', () => {
    expect(
      prepareManualHtx301Ingest({
        ...payload(),
        source: { host: '../node-1', run_id: 'run', ring: 'ring1' },
      }),
    ).toEqual({ ok: false, error: 'invalid_source' });
  });
});
