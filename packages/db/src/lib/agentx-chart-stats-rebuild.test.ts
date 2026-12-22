import { gzipSync } from 'node:zlib';
import type { PGlite } from '@electric-sql/pglite';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'bun:test';

import {
  CHART_SERIES_SUMMARY_VERSION,
  encodeChartSeriesSummary,
} from '../etl/chart-series-summary';
import { CHART_SERIES_VERSION } from '../etl/compute-chart-series';
import { computeTraceDerivedPayloads } from '../etl/compute-trace-derived';
import {
  SEQUENCE_LENGTH_SKETCHES_VERSION,
  sequenceLengthSketchColumns,
} from '../queries/agentic-shared';
import { prepareChartStatsRebuild } from './agentx-chart-stats-rebuild';
import { migratedPglite, pgliteDriverSql, type PgliteSql } from './test-pglite';
import { writeTraceProfileChunks } from './trace-profile-storage';

let db: PGlite;
let sql: PgliteSql;
const context = {
  id: 7,
  framework: 'vllm',
  disagg: false,
  evidenceChanged: false,
  metrics: { total_requests_completed: 1, mean_input_tokens: 100, mean_output_tokens_actual: 20 },
};
const profile = gzipSync(
  JSON.stringify({
    metadata: { benchmark_phase: 'profiling' },
    metrics: {
      input_sequence_length: 100,
      output_sequence_length: 20,
      request_latency: 1000,
      time_to_first_token: 100,
    },
  }),
);
function metric(values: Record<string, number>, start = 1e9) {
  return {
    series: [
      {
        endpoint_url: 'worker.test:8000',
        timeslices: [{ start_ns: start, end_ns: start + 1e9, ...values }],
      },
    ],
  };
}
const server = gzipSync(
  JSON.stringify({
    warmup_metrics: { 'vllm:kv_cache_usage_perc': metric({ avg: 0.1 }, 0) },
    metrics: {
      'vllm:kv_cache_usage_perc': metric({ avg: 0.7 }),
      'vllm:prompt_tokens': metric({ rate: 100, total: 100 }),
      'vllm:generation_tokens': metric({ rate: 20, total: 20 }),
      'vllm:prefix_cache_queries': metric({ rate: 100, total: 100 }),
      'vllm:prefix_cache_hits': metric({ rate: 30, total: 30 }),
    },
  }),
);
beforeAll(async () => {
  db = await migratedPglite();
  sql = await pgliteDriverSql(db);
}, 30000);
afterAll(async () => {
  await sql?.end();
  await db?.close();
});
beforeEach(async () => {
  await sql`delete from agentic_trace_replay where id=1`;
  await sql`insert into agentic_trace_replay (id,profile_export_jsonl_gz,server_metrics_json_gz,chart_series,aggregate_stats)
    values (1,${profile},${server},'{"version":24}','{"version":10,"serverChartWindow":{"kvCacheUtil":true},"trtCachePairVerified":true}')`;
});
const plan = (point = context) =>
  sql.begin('read only', (tx) => prepareChartStatsRebuild(tx, 1, point));
describe('AgentX chart and stats dry-run', () => {
  it.each([false, true])(
    'reproduces ingest and its sidecars without writing (chunked: %s)',
    async (chunked) => {
      if (chunked) {
        await sql`update agentic_trace_replay set profile_export_jsonl_gz=null where id=1`;
        await writeTraceProfileChunks(sql, 1, profile);
      }
      const result = await plan();
      if ('skip' in result) throw new Error(result.skip);
      const expected = await computeTraceDerivedPayloads(profile, server, {
        framework: 'vllm',
        disagg: false,
        requireAggregateRoles: true,
        clientPromptTokens: 100,
        clientGenerationTokens: 20,
      });
      expect(JSON.parse(result.json)).toEqual(expected.chartSeries);
      expect(JSON.parse(result.json).version).toBe(CHART_SERIES_VERSION);
      expect(result.patch).toEqual(expected.aggregateStats);
      expect(result.patch).toMatchObject({
        version: 11,
        kvCacheUtil: { mean: 0.7, n: 1 },
        isl: { n: 1 },
        osl: { n: 1 },
      });
      expect(result.summary).toEqual(encodeChartSeriesSummary(result.json));
      expect(result.sketches).toEqual(
        sequenceLengthSketchColumns(expected.aggregateStats).sketches,
      );
      expect(result.sketchVersion).toBe(1101);
      expect(result.clear).toEqual([
        'serverChartWindow',
        'chartPrefixCacheHitRate',
        'serverPrefixScope',
        'trtCachePairVerified',
      ]);
      const [row] =
        await sql`select chart_series,aggregate_stats from agentic_trace_replay where id=1`;
      expect(row?.chart_series.version).toBe(24);
      expect(row?.aggregate_stats.version).toBe(10);
    },
  );
  it('skips current bundles before decoding, unless evidence changed', async () => {
    await sql`update agentic_trace_replay set chart_series=jsonb_build_object('version', ${CHART_SERIES_VERSION}::int), aggregate_stats='{"version":11}',
      chart_series_summary_version=${CHART_SERIES_SUMMARY_VERSION},chart_series_summary_gz=${server},
      sequence_length_sketches_version=${SEQUENCE_LENGTH_SKETCHES_VERSION},sequence_length_sketches=${profile},
      server_metrics_json_gz=null where id=1`;
    expect(await plan()).toEqual({ skip: 'unchanged' });
    expect(await plan({ ...context, evidenceChanged: true })).toEqual({ skip: 'missing_raw' });
    await sql`update agentic_trace_replay set server_metrics_json_gz=${server} where id=1`;
    expect(await plan({ ...context, evidenceChanged: true })).toHaveProperty('json');
  });
  it('holds newer sidecar versions even without their bytes and skips warmup-only data', async () => {
    await sql`update agentic_trace_replay set chart_series_summary_version=${(CHART_SERIES_VERSION + 1) * 100 + 1} where id=1`;
    expect(await plan()).toEqual({ skip: 'newer' });
    const warmup = gzipSync(
      JSON.stringify({ warmup_metrics: { 'vllm:kv_cache_usage_perc': metric({ avg: 0.1 }, 0) } }),
    );
    await sql`update agentic_trace_replay set chart_series_summary_version=null,server_metrics_json_gz=${warmup} where id=1`;
    expect(await plan()).toEqual({ skip: 'no_samples' });
  });
  it('does not overwrite newer data or drop a measured gauge', async () => {
    await sql`update agentic_trace_replay set chart_series=jsonb_build_object('version', ${CHART_SERIES_VERSION + 1}::int) where id=1`;
    expect(await plan()).toEqual({ skip: 'newer' });
    await sql`update agentic_trace_replay set chart_series='{"version":24,"queueDepth":[{"running":2}]}' where id=1`;
    expect(await plan()).toEqual({ skip: 'would_drop_queue' });
  });
  it('removes a stale invalid cache interval, preserving measured throughput and KV', async () => {
    const metrics = {
      'sglang:prompt_tokens': metric({ rate: 100 }),
      'sglang:generation_tokens': metric({ rate: 20 }),
      'sglang:token_usage': metric({ avg: 0.6 }),
      'sglang:cached_tokens': {
        series: metric({ rate: 101 }).series.map((s) => ({
          ...s,
          labels: { cache_source: 'device' },
        })),
      },
    };
    await sql`update agentic_trace_replay set chart_series='{"version":24,"prefixCacheHitsTps":[{}],"prefixCacheHitRate":[{}]}',
      aggregate_stats='{"version":10,"prefixCacheHitRate":{"mean":0.9}}',server_metrics_json_gz=${gzipSync(JSON.stringify({ metrics }))} where id=1`;
    const result = await plan({ ...context, framework: 'sglang' });
    if ('skip' in result) throw new Error(result.skip);
    expect(JSON.parse(result.json)).toMatchObject({
      prefixCacheHitsTps: [],
      prefixCacheHitRate: [],
      prefillTps: [{ t: 0, value: 100 }],
      decodeTps: [{ t: 0, value: 20 }],
    });
    expect(result.patch).toMatchObject({ prefixCacheHitRate: null, kvCacheUtil: { mean: 0.6 } });
    await sql`update agentic_trace_replay set server_metrics_json_gz=${gzipSync(JSON.stringify({ metrics: { ...metrics, 'sglang:cached_tokens': undefined } }))} where id=1`;
    expect(await plan({ ...context, framework: 'sglang' })).toEqual({ skip: 'would_drop_hits' });
  });
  it('rejects incomplete inputs and reports contradictory request counts before decoding server data', async () => {
    await sql`update agentic_trace_replay set server_metrics_json_gz=${Buffer.from('corrupt')} where id=1`;
    expect(
      await plan({ ...context, metrics: { ...context.metrics, total_requests_completed: 2 } }),
    ).toEqual({ skip: 'identity_mismatch' });
    await expect(plan()).rejects.toThrow();
    await sql`update agentic_trace_replay set profile_export_jsonl_gz=null where id=1`;
    expect(await plan()).toEqual({ skip: 'missing_raw' });
  });
});
