import { gzipSync } from 'node:zlib';

import { beforeEach, describe, expect, it, mock } from 'bun:test';

import { encodeSequenceLengthSketches } from './etl/sequence-length-sketch-codec';
import { sequenceLengthSketches } from './queries/agentic-shared';
import * as BackfillRunner from './lib/backfill-runner.js';
import * as TraceProfileStorage from './lib/trace-profile-storage';

const state = {
  sql: mock(),
  main: undefined as (() => Promise<void>) | undefined,
  profile: Buffer.alloc(0),
};

mock.module('./etl/db-utils.js', () => ({ createAdminSql: () => state.sql }));
// Bun rejects imports of exports a module mock omits, so keep the real ones alongside the stub.
mock.module('./lib/trace-profile-storage', () => ({
  ...TraceProfileStorage,
  readTraceProfileChunks: () => [state.profile],
}));
mock.module('./lib/backfill-runner.js', () => ({
  ...BackfillRunner,
  parseLimitForceFlags: () => ({ force: false, limit: null, shardCount: 1, shardIndex: 0 }),
  parseRunIdFlag: () => undefined,
  jsonbParam: (_sql: unknown, value: unknown) => value,
  runBackfillMain: (_name: string, _sql: unknown, main: () => Promise<void>) => {
    state.main = main;
  },
  runCandidateIdBackfill: (_loadIds: unknown, processRow: (id: number) => Promise<unknown>) =>
    processRow(1),
}));

describe('aggregate stats backfill', () => {
  beforeEach(async () => {
    state.sql.mockReset();
    state.profile = Buffer.alloc(0);
    await import('./backfill-aggregate-stats');
  });

  it('recomputes captured TokenSpeed KV when upgrading a version 9 row', async () => {
    const legacy = {
      version: 9,
      isl: null,
      osl: null,
      kvCacheUtil: null,
      prefixCacheHitRate: null,
      e2elPerOsl: null,
      sequenceLengths: { isl: null, osl: null },
    };
    const serverBlob = gzipSync(
      JSON.stringify({
        metrics: {
          'tokenspeed:kv_cache_usage_perc': {
            series: [
              {
                timeslices: [
                  { start_ns: 0, end_ns: 1e9, avg: 0.25 },
                  { start_ns: 1e9, end_ns: 2e9, avg: 0.75 },
                ],
              },
            ],
          },
        },
      }),
    );
    state.profile = gzipSync(
      JSON.stringify({
        metrics: { input_sequence_length: 100, output_sequence_length: 50 },
      }),
    );
    state.sql
      .mockResolvedValueOnce([{ aggregate_stats: legacy, revision: '10' }])
      .mockResolvedValueOnce([{ size: serverBlob.length }])
      .mockResolvedValueOnce([{ data: serverBlob }])
      .mockResolvedValueOnce([])
      .mockResolvedValueOnce([{ id: 1 }]);

    await state.main!();

    const update = state.sql.mock.calls.find(([strings]) =>
      strings.join('').includes('update agentic_trace_replay'),
    );
    expect(update).toBeDefined();
    expect(update![1]).toMatchObject({
      version: 11,
      isl: { mean: 100 },
      osl: { mean: 50 },
      kvCacheUtil: { mean: 0.5, n: 2 },
      prefixCacheHitRate: null,
    });
  });

  it('uses client means and P-only local hits for a server-only P/D trace', async () => {
    const blob = gzipSync(
      JSON.stringify({
        metrics: {
          'vllm:prompt_tokens': { series: [worker('prefill', 100), worker('backend', 100)] },
          'vllm:generation_tokens': { series: [worker('backend', 50)] },
          'vllm:prompt_tokens_by_source': {
            series: [
              worker('prefill', 28, 'local_cache_hit'),
              worker('backend', 90, 'local_cache_hit'),
            ],
          },
        },
      }),
    );
    for (const [mean, existing] of [
      [10, false],
      [20, false],
      [20, true],
    ] as const) {
      state.sql.mockReset();
      state.sql
        .mockResolvedValueOnce([
          {
            aggregate_stats: existing ? { prefixCacheHitRate: { mean: 0.8 } } : null,
            revision: '17',
          },
        ])
        .mockResolvedValueOnce([{ size: blob.length }])
        .mockResolvedValueOnce([{ data: blob }])
        .mockResolvedValueOnce([
          {
            framework: 'dynamo-vllm',
            disagg: true,
            metrics: {
              mean_input_tokens: mean,
              mean_output_tokens_actual: 5,
              total_requests_completed: 10,
            },
          },
        ])
        .mockResolvedValueOnce([{ id: 1 }]);
      await state.main!();
      if (existing) {
        expect(state.sql).toHaveBeenCalledTimes(4);
        continue;
      }
      const update = state.sql.mock.calls.at(-1)!;
      expect(update[0].join('')).toContain('and xmin::text =');
      expect(update).toContain('17');
      expect(update[1]).toMatchObject({
        isl: null,
        prefixCacheHitRate: mean === 10 ? { mean: 0.28 } : null,
      });
    }
  });

  it.each([
    [
      'missing stats',
      null,
      { mean_input_tokens: 100, mean_output_tokens_actual: 10, total_requests_completed: 10 },
    ],
    ['legacy stats without client means', { version: 9 }, {}],
    [
      'populated stats',
      { version: 9, prefixCacheHitRate: { mean: 0.48 } },
      { mean_input_tokens: 100, mean_output_tokens_actual: 10, total_requests_completed: 10 },
    ],
  ] as const)(
    'leaves %s retryable when the aggregate lost its router hint',
    async (_, aggregate_stats, metrics) => {
      // The third endpoint repeats the small worker. Totals are still
      // inside the client tolerance, but the source of each tick is unknown.
      const blob = gzipSync(
        JSON.stringify({
          metrics: {
            'sglang:prompt_tokens': {
              series: [worker('a', 960), worker('b', 40), worker('c', 40)],
            },
            'sglang:generation_tokens': {
              series: [worker('a', 96), worker('b', 4), worker('c', 4)],
            },
          },
        }),
      );
      state.sql
        .mockResolvedValueOnce([{ aggregate_stats, revision: '17' }])
        .mockResolvedValueOnce([{ size: blob.length }])
        .mockResolvedValueOnce([{ data: blob }])
        .mockResolvedValueOnce([{ framework: 'sglang', disagg: false, metrics }]);
      await state.main!();
      expect(state.sql).toHaveBeenCalledTimes(4);
      expect(
        state.sql.mock.calls.some(([strings]) =>
          strings.join('').includes('update agentic_trace_replay'),
        ),
      ).toBe(false);
    },
  );

  it('does not stamp a new version after an interrupted profile read', async () => {
    state.profile = gzipSync('{"metrics":{"input_sequence_length":100}}').subarray(0, -4);
    state.sql
      .mockResolvedValueOnce([{ aggregate_stats: null, revision: '17' }])
      .mockResolvedValueOnce([{ size: null }]);
    await expect(state.main!()).rejects.toThrow('profile export unreadable');
    expect(state.sql).toHaveBeenCalledTimes(2);
  });

  it('does not replace stats after a corrupt server read', async () => {
    const data = gzipSync('{');
    state.sql
      .mockResolvedValueOnce([{ aggregate_stats: null, revision: '17' }])
      .mockResolvedValueOnce([{ size: data.length }])
      .mockResolvedValueOnce([{ data }])
      .mockResolvedValueOnce([]);
    await expect(state.main!()).rejects.toThrow('server metrics unreadable');
    expect(state.sql).toHaveBeenCalledTimes(4);
  });

  it('preserves existing sketches even when the stored JSON is absent', async () => {
    state.sql
      .mockResolvedValueOnce([
        {
          aggregate_stats: null,
          revision: '17',
          sequence_length_sketches: encodeSequenceLengthSketches(sequenceLengthSketches([100], [])),
        },
      ])
      .mockResolvedValueOnce([{ size: null }]);
    await expect(state.main!()).rejects.toThrow('isl became empty');
    expect(state.sql).toHaveBeenCalledTimes(2);
  });

  it('fails unexplained cache loss even when the previous sketches are legitimately empty', async () => {
    state.sql
      .mockResolvedValueOnce([
        {
          aggregate_stats: { prefixCacheHitRate: { mean: 0.8 } },
          revision: '17',
          sequence_length_sketches: encodeSequenceLengthSketches(sequenceLengthSketches([], [])),
        },
      ])
      .mockResolvedValueOnce([{ size: null }]);
    await expect(state.main!()).rejects.toThrow('prefixCacheHitRate became empty');
    expect(state.sql).toHaveBeenCalledTimes(2);
  });
});

function worker(dynamo_component: string, rate: number, source?: string) {
  return {
    endpoint_url: dynamo_component,
    labels: { dynamo_component, source },
    timeslices: [{ start_ns: 0, end_ns: 1e9, rate }],
  };
}
