import { mkdtemp, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { gunzipSync, gzipSync } from 'node:zlib';

import type { PGlite } from '@electric-sql/pglite';
import type postgres from 'postgres';
import { afterAll, beforeAll, describe, expect, it } from 'bun:test';

import { migratedPglite, pgliteDriverSql, type PgliteSql } from '../lib/test-pglite';
import { PROFILE_INLINE_BYTES, readTraceProfileGz } from '../lib/trace-profile-storage';
import {
  SEQUENCE_LENGTH_SKETCHES_VERSION,
  sequenceLengthSketchColumns,
} from '../queries/agentic-shared';
import { getBenchmarkPresence } from '../queries/benchmark-presence';
import {
  REQUEST_CHART_DATA_VERSION,
  getRequestChartData,
  requestChartDataFromTimelineGz,
} from '../queries/request-chart-data';
import { CHART_SERIES_SUMMARY_VERSION } from './chart-series-summary';
import { writeChartSeriesBackfill } from '../lib/backfill-chart-series-row';
import { applyAgentxScrape } from './agentx-ingest';
import { mapBenchmarkRow } from './benchmark-mapper';
import { createSkipTracker } from './skip-tracker';
import { bulkIngestBenchmarkRows, insertServerLogFiles } from './benchmark-ingest';
import { computeChartData, computeChartDataFromMetricPhases } from './compute-chart-series';
import { encodeRequestChartColumns } from './request-chart-columns';
import {
  REQUEST_TIMELINE_VERSION,
  computeRequestTimeline,
  type RequestTimeline,
} from './compute-request-timeline';
import { gunzipRequestTimeline, gzipRequestTimeline } from './request-timeline-codec';
import {
  TRACE_REPLAY_UPLOAD_CHUNK_BYTES,
  cacheHitRatesFromPromptTokenTotals,
  findUnlinkedTraceReplayIds,
  gzipTraceReplayInput,
  persistPreparedTraceReplay,
  prepareTraceReplay,
  type PreparedTraceReplay,
  uploadTraceReplayPayloadChunks,
  writeCacheHitMetrics,
} from './trace-replay-ingest';

interface SqlCall {
  text: string;
  values: unknown[];
}

function mockTransactionSql(): { sql: postgres.TransactionSql; calls: SqlCall[] } {
  const calls: SqlCall[] = [];
  const sql = ((strings: TemplateStringsArray, ...values: unknown[]) => {
    calls.push({ text: strings.join('?'), values });
    return Promise.resolve([]);
  }) as unknown as postgres.TransactionSql;
  return { sql, calls };
}

function preparedFixture(): PreparedTraceReplay {
  return {
    profileGz: Buffer.from('profile'),
    profileSize: 70,
    serverMetricsCsv: Buffer.from('csv'),
    serverMetricsCsvSize: 30,
    serverMetricsJsonGz: Buffer.from('metrics'),
    serverMetricsJsonSize: 700,
    aggregateStatsJson: Buffer.from('{"version":1}'),
    sequenceLengthSketches: null,
    chartSeriesJson: Buffer.from('{"version":12}'),
    chartSeriesSummaryGz: Buffer.from('chart-summary'),
    requestTimelineGz: Buffer.from('timeline-gzip'),
    requestChartDataGz: Buffer.from('chart-columns'),
    chartWindows: 2,
    timelineRequests: 3,
    compressionMs: 10,
    computeMs: 20,
    cacheHitRates: null,
    fullResponseMetrics: {
      median_full_response_itl: 0.005,
      median_full_response_intvty: 200,
      median_itl: 0.005,
      median_intvty: 200,
    },
    warnings: [],
  };
}

function mockSqlWithTransaction(
  lockedRows: { id: number }[],
  capacityLog?: string,
): {
  sql: Parameters<typeof persistPreparedTraceReplay>[0];
  calls: SqlCall[];
} {
  const calls: SqlCall[] = [];
  const execute = (strings: TemplateStringsArray, ...values: unknown[]) => {
    const text = strings.join('?');
    calls.push({ text, values });
    if (text.includes('for update')) return Promise.resolve(lockedRows);
    if (text.includes('insert into agentic_trace_replay')) return Promise.resolve([{ id: 123 }]);
    if (text.includes('select br.id') && capacityLog) {
      return Promise.resolve([{ id: 41, server_log_id: 7 }]);
    }
    if (text.includes('with chunk') && capacityLog) {
      return Promise.resolve([{ has_more: false, line: capacityLog }]);
    }
    return Promise.resolve([]);
  };
  const tx = Object.assign(execute, {
    json: (value: unknown) => value,
  });
  const sql = Object.assign(execute, {
    begin: (operation: (transaction: typeof tx) => Promise<void>) => operation(tx),
  }) as unknown as Parameters<typeof persistPreparedTraceReplay>[0];
  return { sql, calls };
}

const slice = (startS: number, endS: number, total: number, withTotal = true) => ({
  start_ns: startS * 1e9,
  end_ns: endS * 1e9,
  rate: total / (endS - startS),
  ...(withTotal ? { total } : {}),
});

const series = (labels: object, timeslices: object[]) => ({ labels, timeslices });

/** Rates for warmup (first two slices) + profiling (rest) SGLang counters. */
async function rates(promptSlices: object[], deviceSlices: object[], hostSlices: object[] = []) {
  const blob = gzipSync(
    JSON.stringify({
      warmup_metrics: {
        'sglang:prompt_tokens': { series: [series({}, promptSlices.slice(0, 2))] },
        'sglang:cached_tokens': {
          series: [series({ cache_source: 'device' }, deviceSlices.slice(0, 2))],
        },
      },
      metrics: {
        'sglang:prompt_tokens': { series: [series({}, promptSlices.slice(2))] },
        'sglang:cached_tokens': {
          series: [
            series({ cache_source: 'device' }, deviceSlices.slice(2)),
            series({ cache_source: 'host' }, hostSlices),
          ],
        },
      },
    }),
  );
  const data = await computeChartData(blob, { framework: 'sglang' });
  return cacheHitRatesFromPromptTokenTotals(data!.promptTokenTotals);
}

describe('cacheHitRatesFromPromptTokenTotals sanity', () => {
  // Shape of TPU7x SGLang run 41384211546 c1: the last warmup cached_tokens slice
  // is 0.1 s long, so its tok/s is 10x its tokens. Grid-summed rates gave 274%.
  const prompts = [slice(0, 1, 1000), slice(1, 1.77, 1000), slice(2, 3, 1000), slice(3, 4, 1000)];
  const boundaryHits = [slice(0, 1, 900), slice(1, 1.1, 900), slice(2, 3, 950), slice(3, 4, 950)];

  it('never exceeds 100% when a phase-boundary slice is shorter than a tick', async () => {
    const result = await rates(prompts, boundaryHits, [slice(2, 3, 30)]);
    // Totals cover the profiling window only; warmup slices stay in the chart series.
    expect(result).toEqual({ gpu: 1900 / 2000, cpu: 30 / 2000 });
    expect(result!.gpu + result!.cpu!).toBeLessThanOrEqual(1);
  });

  it('integrates rate-only slices by their duration', async () => {
    const hits = [
      [0, 1, 900],
      [1, 1.1, 900],
      [2, 3, 950],
      [3, 4, 950],
    ] as const;
    const result = await rates(
      prompts,
      hits.map(([a, b, n]) => slice(a, b, n, false)),
    );
    expect(result?.gpu).toBeCloseTo(1900 / 2000, 12);
  });

  it('keeps every random phase-boundary split within [0, 1]', async () => {
    let seed = 7;
    const rand = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
    for (let trial = 0; trial < 25; trial++) {
      const cut = 1 + rand() * 0.99;
      const hit = Math.floor(rand() * 1000);
      const result = await rates(
        [slice(0, 1, 1000), slice(1, cut, 1000), slice(2, 3, 1000)],
        [slice(0, 1, hit), slice(1, 1 + (cut - 1) * rand(), hit), slice(2, 3, hit)],
      );
      expect(result!.gpu).toBeGreaterThanOrEqual(0);
      expect(result!.gpu).toBeLessThanOrEqual(1);
    }
  });

  it('keeps the run rate when disaggregated endpoint roles are unidentified', () => {
    const totals = { prompt: 2000, prefixCacheHits: 970, bySource: { 'cache hit (HBM)': 970 } };
    expect(cacheHitRatesFromPromptTokenTotals(totals)?.gpu).toBeCloseTo(0.485, 12);
    expect(cacheHitRatesFromPromptTokenTotals({ ...totals, rolesUnidentified: true })).toBeNull();
  });

  it('refuses rates above 100% instead of writing them', () => {
    const totals = { prompt: 100, prefixCacheHits: 0, bySource: {} };
    expect(
      cacheHitRatesFromPromptTokenTotals({ ...totals, bySource: { 'cache hit (HBM)': 101 } }),
    ).toBeNull();
    expect(
      cacheHitRatesFromPromptTokenTotals({
        ...totals,
        bySource: { 'cache hit (HBM)': 90, 'cache hit (CPU offload)': 11 },
      }),
    ).toBeNull();
    // Float error from rate x duration must not reject a genuine 100% hit rate.
    expect(
      cacheHitRatesFromPromptTokenTotals({
        ...totals,
        bySource: { 'cache hit (HBM)': 100.00000000000001 },
      })?.gpu,
    ).toBeCloseTo(1, 12);
    expect(cacheHitRatesFromPromptTokenTotals({ ...totals, prompt: 0 })).toBeNull();
    expect(cacheHitRatesFromPromptTokenTotals(null)).toBeNull();
  });
});

describe('uploadTraceReplayPayloadChunks', () => {
  it('bounds every Bind payload for the measured 90 MiB staging row', async () => {
    const measuredPayloads = [
      ['profile_export_jsonl_gz', Buffer.alloc(22_992_290)],
      ['server_metrics_json_gz', Buffer.alloc(49_891_135)],
      ['request_timeline_gz', Buffer.alloc(22_146_655)],
    ] as const;
    const { sql, calls } = mockTransactionSql();

    let expectedParts = 0;
    for (const [field, payload] of measuredPayloads) {
      const parts = await uploadTraceReplayPayloadChunks(sql, field, payload);
      const expected = Math.ceil(payload.length / TRACE_REPLAY_UPLOAD_CHUNK_BYTES);
      expect(parts).toBe(expected);
      expectedParts += expected;
    }

    expect(calls).toHaveLength(expectedParts);
    expect(calls.every((call) => call.text.includes('trace_replay_upload_parts'))).toBe(true);
    const chunks = calls.flatMap((call) => call.values.filter(Buffer.isBuffer));
    expect(chunks).toHaveLength(expectedParts);
    expect(Math.max(...chunks.map((chunk) => chunk.length))).toBe(TRACE_REPLAY_UPLOAD_CHUNK_BYTES);
    expect(chunks.reduce((total, chunk) => total + chunk.length, 0)).toBe(
      measuredPayloads.reduce((total, [, payload]) => total + payload.length, 0),
    );
  });

  it('does not issue a query for a missing payload', async () => {
    const { sql, calls } = mockTransactionSql();

    await expect(uploadTraceReplayPayloadChunks(sql, 'chart_series', null)).resolves.toBe(0);
    expect(calls).toHaveLength(0);
  });
});

describe('gzipTraceReplayInput', () => {
  it('streams a file-backed trace and preserves its uncompressed bytes', async () => {
    const dir = await mkdtemp(join(tmpdir(), 'trace-replay-stream-test-'));
    const file = join(dir, 'server_metrics_export.json');
    const raw = Buffer.alloc(2 * 1024 * 1024, 171);

    try {
      await writeFile(file, raw);
      const prepared = await gzipTraceReplayInput(file);

      expect(prepared.sourceSize).toBe(raw.length);
      expect(prepared.data).not.toBeNull();
      expect(gunzipSync(prepared.data!)).toEqual(raw);
    } finally {
      await rm(dir, { recursive: true, force: true });
    }
  }, 15_000);
});

describe('prepareTraceReplay', () => {
  it('stores the computed request timeline as gzip of its JSON text', async () => {
    const profile = Buffer.from(
      [
        {
          metadata: {
            conversation_id: 'trace-018',
            x_correlation_id: 'session-a',
            root_correlation_id: 'session-a',
            turn_index: 0,
            worker_id: '7',
            benchmark_phase: 'profiling',
            credit_issued_ns: 1_000_000_000,
            request_start_ns: 1_001_200_000,
            request_ack_ns: 1_001_800_000,
            request_end_ns: 1_420_000_000,
          },
          metrics: {
            time_to_first_token: { value: 42.3, unit: 'ms' },
            time_per_output_token: { value: 18.1, unit: 'ms' },
            input_sequence_length: { value: 18_320, unit: 'tokens' },
            output_sequence_length: { value: 410, unit: 'tokens' },
          },
        },
        {
          metadata: {
            conversation_id: 'trace-018',
            x_correlation_id: 'session-b',
            root_correlation_id: 'session-a',
            turn_index: 1,
            worker_id: '7',
            agent_depth: 1,
            benchmark_phase: 'profiling',
            credit_issued_ns: 1_500_000_000,
            request_start_ns: 1_500_400_000,
            request_end_ns: 2_400_000_000,
          },
          metrics: { input_sequence_length: { value: 19_340, unit: 'tokens' } },
        },
      ]
        .map((record) => JSON.stringify(record))
        .join('\n'),
    );

    const prepared = await prepareTraceReplay(profile, null);
    const expected = await computeRequestTimeline(gzipSync(profile));

    expect(prepared.timelineRequests).toBe(2);
    expect(prepared.requestTimelineGz).not.toBeNull();
    expect(gunzipSync(prepared.requestTimelineGz!).toString('utf8')).toBe(JSON.stringify(expected));
    expect(prepared.requestChartDataGz).toEqual(
      encodeRequestChartColumns(await requestChartDataFromTimelineGz(prepared.requestTimelineGz!)),
    );
    const { sketches } = sequenceLengthSketchColumns(
      JSON.parse(prepared.aggregateStatsJson!.toString('utf8')),
    );
    expect(sketches).not.toBeNull();
    expect(prepared.sequenceLengthSketches).toEqual(sketches);
    expect(gunzipRequestTimeline(prepared.requestTimelineGz!)).toMatchObject({
      version: REQUEST_TIMELINE_VERSION,
      requests: [
        { cid: 'trace-018', ti: 0, isl: 18_320 },
        { ti: 1, ad: 1, isl: 19_340 },
      ],
    });
  });
});

describe('persistPreparedTraceReplay', () => {
  it('derives ATOM capacity from the stored startup log during ingestion', async () => {
    const { sql, calls } = mockSqlWithTransaction(
      [{ id: 41 }],
      'Concurrent capacity vs context length (max_model_len=1048576, block_size=128, max_slots=32, pool_blocks=8687, dcp=8 (blk/req is per-rank)):',
    );
    const prepared = { ...preparedFixture(), atomKvCacheBlocks: 8414 };
    await expect(persistPreparedTraceReplay(sql, [41], prepared)).resolves.toBe(1);
    const update = calls.find((call) =>
      call.text.includes("jsonb_set(metrics, '{kv_cache_pool_tokens}'"),
    );
    expect(update?.values).toEqual([8615936, 41, 8615936]);
  });
  it('rechecks links under a row lock and avoids creating an orphan after a concurrent ingest', async () => {
    const { sql, calls } = mockSqlWithTransaction([]);

    await expect(persistPreparedTraceReplay(sql, [41], preparedFixture())).resolves.toBe(0);
    expect(calls).toHaveLength(1);
    expect(calls[0].text).toContain('for update');
    expect(calls.some((call) => call.text.includes('insert into agentic_trace_replay'))).toBe(
      false,
    );
  });

  it('uploads every payload and links exactly the rows locked by the transaction', async () => {
    const { sql, calls } = mockSqlWithTransaction([{ id: 41 }]);

    await expect(persistPreparedTraceReplay(sql, [41], preparedFixture())).resolves.toBe(1);
    const lockIndex = calls.findIndex((call) => call.text.includes('for update'));
    const blobIndex = calls.findIndex((call) =>
      call.text.includes('insert into agentic_trace_replay'),
    );
    const linkCall = calls.find((call) => call.text.includes('set trace_replay_id'));
    expect(lockIndex).toBe(0);
    expect(blobIndex).toBeGreaterThan(lockIndex);
    const uploads = calls.filter((call) =>
      call.text.includes('trace_replay_upload_parts (field, part, data)'),
    );
    expect(uploads).toHaveLength(8);
    expect(linkCall?.values.some((value) => Array.isArray(value) && value.includes(41))).toBe(true);
    const metricUpdate = calls.find((call) =>
      call.text.includes("not (metrics ? 'median_full_response_itl')"),
    );
    expect(metricUpdate?.values).toContainEqual(preparedFixture().fullResponseMetrics);
    expect(metricUpdate?.values).not.toContain(
      JSON.stringify(preparedFixture().fullResponseMetrics),
    );
  });
});

describe('persistPreparedTraceReplay (PostgreSQL)', () => {
  interface StoredTrace {
    trace_replay_id: number | null;
    request_timeline: unknown;
    request_timeline_gz: Uint8Array | null;
    request_timeline_version: number | null;
    request_chart_data_gz: Uint8Array | null;
    request_chart_data_version: number | null;
    request_count: number | null;
    profile_export_jsonl_gz: Uint8Array | null;
    profile_size: number | null;
    server_metrics_csv: Uint8Array | null;
    csv_size: number | null;
    server_metrics_json_gz: Uint8Array | null;
    metrics_size: number | null;
    aggregate_stats: unknown;
    chart_series: unknown;
    chart_series_summary_gz: Uint8Array | null;
    chart_series_summary_version: number | null;
    sequence_length_sketches: Uint8Array | null;
    sequence_length_sketches_version: number | null;
  }

  const persistedTimeline: RequestTimeline = {
    version: REQUEST_TIMELINE_VERSION,
    startNs: 1_700_000_000_000_000_000,
    endNs: 1_700_000_001_400_000_000,
    durationS: 1.4,
    requests: [0, 1, 2].map((index) => ({
      cid: 'trace-018',
      ri: 0,
      ti: index,
      wid: '7',
      ad: 0,
      phase: 'profiling',
      credit: index * 1_000_000,
      start: index * 1_000_000 + 200_000,
      ack: null,
      end: index * 1_000_000 + 420_000_000,
      ttftMs: 42.3,
      tpotMs: 18.1,
      isl: 18_320 + index,
      osl: 410,
      cancelled: false,
    })),
  };

  let db: PGlite;
  let pg: PgliteSql;

  beforeAll(async () => {
    db = await migratedPglite();
    pg = await pgliteDriverSql(db);
    await db.exec(`
      INSERT INTO workflow_runs (id, github_run_id, run_attempt, name, status, conclusion, created_at, date)
      VALUES (1, 29181694248, 1, 'Run Sweep', 'completed', 'success', '2026-10-01T04:19:00Z', '2026-10-01');
      INSERT INTO configs (id, model, hardware, framework, precision, spec_method, disagg,
        is_multinode, prefill_tp, decode_tp, num_prefill_gpu, num_decode_gpu)
      VALUES (1, 'dsv4', 'b200', 'vllm', 'fp4', 'none', false, false, 8, 8, 8, 8),
             (2, 'dsv4', 'mi355x', 'atom', 'fp4', 'none', false, false, 8, 8, 8, 8);
      INSERT INTO benchmark_results (id, workflow_run_id, config_id, benchmark_type, date, conc, metrics)
      VALUES (41, 1, 1, 'agentic_traces', '2026-10-01', 16, '{}'),
             (42, 1, 1, 'agentic_traces', '2026-10-01', 32, '{}'),
             (43, 1, 1, 'agentic_traces', '2026-10-01', 64, '{}');
    `);
  }, 30_000);

  afterAll(async () => {
    await pg?.end();
    await db?.close();
  });

  async function storedTrace(benchmarkResultId: number): Promise<StoredTrace> {
    const [row] = (await pg`
      select
        br.trace_replay_id::int as trace_replay_id,
        atr.request_timeline, atr.request_timeline_gz, atr.request_timeline_version,
        atr.request_chart_data_gz, atr.request_chart_data_version,
        atr.request_count, atr.profile_export_jsonl_gz,
        atr.profile_export_uncompressed_size::int as profile_size,
        atr.server_metrics_csv, atr.server_metrics_csv_size::int as csv_size,
        atr.server_metrics_json_gz,
        atr.server_metrics_json_uncompressed_size::int as metrics_size,
        atr.aggregate_stats, atr.chart_series,
        atr.chart_series_summary_gz, atr.chart_series_summary_version,
        atr.sequence_length_sketches, atr.sequence_length_sketches_version
      from benchmark_results br
      join agentic_trace_replay atr on atr.id = br.trace_replay_id
      where br.id = ${benchmarkResultId}
    `) as unknown as StoredTrace[];
    return row!;
  }

  it('stores the gzip timeline, its chart columns, version and request count in their own columns', async () => {
    const requestTimelineGz = await gzipRequestTimeline(persistedTimeline);
    const chartData = await requestChartDataFromTimelineGz(requestTimelineGz);
    const prepared: PreparedTraceReplay = {
      ...preparedFixture(),
      requestTimelineGz,
      requestChartDataGz: encodeRequestChartColumns(chartData),
      timelineRequests: persistedTimeline.requests.length,
      sequenceLengthSketches: Buffer.from('sketches'),
    };

    await expect(persistPreparedTraceReplay(pg, [41], prepared)).resolves.toBe(1);

    const row = await storedTrace(41);
    expect(row.trace_replay_id).not.toBeNull();
    expect(gunzipRequestTimeline(row.request_timeline_gz!)).toEqual(persistedTimeline);
    expect(row.request_timeline_version).toBe(REQUEST_TIMELINE_VERSION);
    expect(row.request_count).toBe(3);
    expect(row.request_chart_data_version).toBe(REQUEST_CHART_DATA_VERSION);
    await expect(getRequestChartData(pg, 41)).resolves.toEqual(chartData);
    expect(row.request_timeline).toBeNull();
    expect(Buffer.from(row.profile_export_jsonl_gz!).toString()).toBe('profile');
    expect(row.profile_size).toBe(70);
    expect(Buffer.from(row.server_metrics_csv!).toString()).toBe('csv');
    expect(row.csv_size).toBe(30);
    expect(Buffer.from(row.server_metrics_json_gz!).toString()).toBe('metrics');
    expect(row.metrics_size).toBe(700);
    expect(row.aggregate_stats).toEqual({ version: 1 });
    expect(row.chart_series).toEqual({ version: 12 });
    expect(Buffer.from(row.chart_series_summary_gz!).toString()).toBe('chart-summary');
    expect(row.chart_series_summary_version).toBe(CHART_SERIES_SUMMARY_VERSION);
    expect(Buffer.from(row.sequence_length_sketches!).toString()).toBe('sketches');
    expect(row.sequence_length_sketches_version).toBe(SEQUENCE_LENGTH_SKETCHES_VERSION);
  });

  it('leaves every timeline column null when no timeline was computed', async () => {
    await expect(
      persistPreparedTraceReplay(pg, [42], {
        ...preparedFixture(),
        requestTimelineGz: null,
        requestChartDataGz: null,
        timelineRequests: 0,
        chartSeriesSummaryGz: null,
      }),
    ).resolves.toBe(1);

    const row = await storedTrace(42);
    expect(row.request_timeline_gz).toBeNull();
    expect(row.request_timeline_version).toBeNull();
    expect(row.request_count).toBeNull();
    expect(row.request_chart_data_gz).toBeNull();
    expect(row.request_chart_data_version).toBeNull();
    expect(row.request_timeline).toBeNull();
    expect(row.chart_series).toEqual({ version: 12 });
    expect(row.chart_series_summary_gz).toBeNull();
    expect(row.chart_series_summary_version).toBeNull();
    expect(row.sequence_length_sketches).toBeNull();
    expect(row.sequence_length_sketches_version).toBeNull();
  });

  // The multi-megabyte PGlite round trip can exceed 5 seconds under parallel CI load.
  it('round-trips a chunked profile and exposes charts without a single oversized value', async () => {
    const profile = Buffer.alloc(PROFILE_INLINE_BYTES + 17);
    for (let i = 0; i < profile.length; i++) profile[i] = i % 251;
    const prepared = {
      ...preparedFixture(),
      profileGz: profile,
      profileSize: profile.length * 3,
      requestTimelineGz: await gzipRequestTimeline(persistedTimeline),
      timelineRequests: persistedTimeline.requests.length,
    };
    expect(await persistPreparedTraceReplay(pg, [43], prepared)).toBe(1);
    const row = await storedTrace(43);
    expect(row.profile_export_jsonl_gz).toBeNull();
    const restored = await readTraceProfileGz(pg, row.trace_replay_id!);
    expect(restored?.equals(profile)).toBe(true);
    const presence = await getBenchmarkPresence(pg);
    expect(presence.trace).toEqual([41, 3]);
    expect(gunzipRequestTimeline(row.request_timeline_gz!)).toEqual(persistedTimeline);
    expect(await persistPreparedTraceReplay(pg, [43], prepared)).toBe(0);
    const after = await storedTrace(43);
    expect(after.trace_replay_id).toBe(row.trace_replay_id);
  }, 30_000);

  const derived = { gpu: 0.5, cpu: 0.25 };
  const derivedStored = {
    server_gpu_cache_hit_rate: 0.5,
    server_cpu_cache_hit_rate: 0.25,
    server_cache_hit_rate_source: 'trace_counters',
  };
  let nextRowId = 51;
  async function ingestScrape(
    conc: number,
    csv: Buffer | null,
    disagg = false,
    legacyCpu?: number,
  ) {
    const raw = {
      infmax_model_prefix: 'dsr1',
      hw: 'b200',
      framework: 'sglang',
      precision: 'fp4',
      scenario_type: 'agentic-coding',
      disagg,
      ...(disagg && { prefill_num_workers: 1, decode_num_workers: 1, prefill_tp: 4, decode_tp: 4 }),
      conc,
      request_metrics: { tokens: { input: { total: 1000 } } },
      ...(legacyCpu !== undefined && {
        server_metrics: { cache: { cpu_cache_hit_rate: legacyCpu } },
      }),
    };
    const point = mapBenchmarkRow(raw, createSkipTracker())!;
    applyAgentxScrape(point, raw, csv);
    const result = await bulkIngestBenchmarkRows(pg, [{ ...point, configId: 1 }], 1, '2026-10-01');
    return Number(result.insertedIds[0]);
  }

  async function storedMetrics(id: number) {
    const [row] = await pg<{ metrics: Record<string, unknown> }[]>`
      select metrics from benchmark_results where id = ${id}
    `;
    return row!.metrics;
  }

  it('keeps storage-only CSV reuse external through linking and backfill', async () => {
    const csv = Buffer.from(`Endpoint,Type,Metric,total,cache_source
w,counter,sglang:prompt_tokens,1000
w,counter,sglang:cached_tokens,200,storage`);
    const json = Buffer.from(
      JSON.stringify({
        metrics: {
          'sglang:prompt_tokens': { series: [series({}, [slice(0, 1, 1000)])] },
          'sglang:cached_tokens': {
            series: [series({ cache_source: 'storage' }, [slice(0, 1, 200)])],
          },
        },
      }),
    );
    const prepared = await prepareTraceReplay(null, csv, json, { framework: 'sglang' });
    expect(prepared.cacheHitRates).toBeNull();
    const id = await ingestScrape(910, csv);
    expect(await persistPreparedTraceReplay(pg, [id], prepared)).toBe(1);
    const metrics = await storedMetrics(id);
    expect(metrics.server_gpu_cache_hit_rate).toBeUndefined();
    expect(metrics.server_cpu_cache_hit_rate).toBeUndefined();
    expect(metrics.server_external_cache_hit_rate).toBe(0.2);
    expect(metrics.server_cache_hit_rate_source).toBe('trace_counters');
    await writeCacheHitMetrics(pg, [id], derived, { newlyLinked: false });
    expect(await storedMetrics(id)).toEqual(metrics);
  });

  it('does not fill missing prefill hits from decode or a JSON-only scrape', async () => {
    const csv = Buffer.from(`Endpoint,Type,Metric,total,engine_type,cache_source
p,counter,sglang:prompt_tokens,1000,prefill
d,counter,sglang:prompt_tokens,1000,decode
d,counter,sglang:cached_tokens,900,decode,device`);
    // Older rows can omit the split flag. The CSV detects both roles,
    // while the time series in that context pools decode hits with prefill.
    const json = Buffer.from(
      JSON.stringify({
        metrics: {
          'sglang:prompt_tokens': {
            series: ['prefill', 'decode'].map((engine_type) =>
              series({ engine_type }, [slice(0, 1, 1000)]),
            ),
          },
          'sglang:cached_tokens': {
            series: [series({ engine_type: 'decode', cache_source: 'device' }, [slice(0, 1, 900)])],
          },
        },
      }),
    );
    for (const [conc, scrape] of [
      [911, csv],
      [912, null],
    ] as const) {
      const id = await ingestScrape(conc, scrape);
      const prepared = await prepareTraceReplay(null, scrape, json, { framework: 'sglang' });
      expect(prepared.cacheHitRates?.gpu).toBe(0.45);
      await persistPreparedTraceReplay(pg, [id], prepared);
      const metrics = await storedMetrics(id);
      expect(metrics.server_cache_incomplete).toBe(1);
      expect(metrics.server_gpu_cache_hit_rate).toBeUndefined();
      expect(metrics.server_cpu_cache_hit_rate).toBeUndefined();
    }
  });

  it('retains linked rates and decode capacity on raw replay until explicitly replaced or rejected', async () => {
    const csv = Buffer.from(`Endpoint,Type,Metric,total,engine_type,cache_source
p,counter,sglang:prompt_tokens,1000,prefill
p,gauge,sglang:max_total_num_tokens,2000,prefill`);
    const id = await ingestScrape(913, csv, true);
    const prepared = { ...preparedFixture(), cacheHitRates: { gpu: 0.6, cpu: 0.1 } };
    await persistPreparedTraceReplay(pg, [id], prepared);
    await pg`update benchmark_results set metrics = metrics ||
      '{"kv_cache_pool_tokens":3000,"kv_cache_pool_decode_tokens":3000}' where id = ${id}`;
    expect(await ingestScrape(913, csv, true)).toBe(id);
    expect(await persistPreparedTraceReplay(pg, [id], prepared)).toBe(0);
    expect(await storedMetrics(id)).toMatchObject({
      server_gpu_cache_hit_rate: 0.6,
      server_cpu_cache_hit_rate: 0.1,
      server_cache_hit_rate_source: 'trace_counters',
      kv_cache_pool_prefill_tokens: 2000,
      kv_cache_pool_decode_tokens: 3000,
      kv_cache_pool_tokens: 3000,
    });
    const gpu = Buffer.from(`${csv}\np,counter,sglang:cached_tokens,800,prefill,device`);
    await ingestScrape(913, gpu, true, 0.05);
    expect(await storedMetrics(id)).toMatchObject({
      server_gpu_cache_hit_rate: 0.8,
      server_cpu_cache_hit_rate: 0.1,
    });
    // The new GPU tier alone is valid, but it overlaps the retained 10% CPU share.
    const invalid = Buffer.from(gpu.toString().replace('800,prefill', '950,prefill'));
    await ingestScrape(913, invalid, true);
    await writeCacheHitMetrics(pg, [id], derived, { newlyLinked: false });
    const metrics = await storedMetrics(id);
    expect(metrics.server_cache_incomplete).toBe(1);
    expect(metrics.server_gpu_cache_hit_rate).toBeUndefined();
    expect(metrics.server_cpu_cache_hit_rate).toBeUndefined();
    expect(metrics.server_external_cache_hit_rate).toBeUndefined();
    expect(metrics.server_cache_hit_rate_source).toBeUndefined();
    await ingestScrape(913, csv, true);
    expect(await storedMetrics(id)).toMatchObject({ server_cache_incomplete: 1 });
    await ingestScrape(913, gpu, true);
    const repaired = await storedMetrics(id);
    expect(repaired.server_gpu_cache_hit_rate).toBe(0.8);
    expect(repaired.server_cache_incomplete).toBeUndefined();
  });

  it('repairs an already-linked legacy point without undoing the correction on aggregate-only retry', async () => {
    const base = {
      configId: 1,
      benchmarkType: 'agentic_traces' as const,
      isl: null,
      osl: null,
      conc: 901,
      offloadMode: 'off',
      image: null,
      recipeFingerprint: null,
    };
    const upsert = (metrics: Record<string, number>) =>
      bulkIngestBenchmarkRows(pg, [{ ...base, metrics }], 1, '2026-10-01');
    const legacy = { total_prompt_tokens: 150, server_gpu_cache_hit_rate: 0.95, tput_per_gpu: 100 };
    const inserted = await upsert(legacy);
    const id = Number(inserted.insertedIds[0]);
    await persistPreparedTraceReplay(pg, [id], {
      ...preparedFixture(),
      fullResponseMetrics: {},
      cacheHitRates: derived,
    });
    const original = await storedTrace(id);
    const corrected = {
      server_metrics_ingest_version: 1,
      total_prompt_tokens: 100,
      server_cache_incomplete: 1,
    };
    await upsert(corrected);
    await upsert(legacy);
    await writeCacheHitMetrics(pg, [id], derived, { newlyLinked: false });
    const [found] = await pg`select metrics from benchmark_results where id = ${id}`;
    expect(found!.metrics).toEqual({ ...corrected, tput_per_gpu: 100 });
    const replayed = await storedTrace(id);
    expect(replayed.trace_replay_id).toBe(original.trace_replay_id);
  });
  it.each<
    [
      string,
      Record<string, unknown>,
      PreparedTraceReplay['cacheHitRates'],
      unknown,
      Partial<PreparedTraceReplay>?,
    ]
  >([
    [
      'keeps a valid producer GPU rate',
      { server_gpu_cache_hit_rate: 0.9565 },
      derived,
      { server_gpu_cache_hit_rate: 0.9565, server_cache_hit_rate_source: 'producer' },
    ],
    [
      'keeps a valid producer GPU and CPU pair',
      { server_gpu_cache_hit_rate: 0.74518, server_cpu_cache_hit_rate: 0.22044 },
      derived,
      {
        server_gpu_cache_hit_rate: 0.74518,
        server_cpu_cache_hit_rate: 0.22044,
        server_cache_hit_rate_source: 'producer',
      },
    ],
    ['derives a missing rate', {}, derived, derivedStored],
    [
      'does not fill an incomplete prefill scrape with decode hits',
      { server_metrics_ingest_version: 1, server_cache_incomplete: 1 },
      derived,
      { server_metrics_ingest_version: 1, server_cache_incomplete: 1 },
    ],
    [
      'derives a pair summing above 1',
      { server_gpu_cache_hit_rate: 0.9, server_cpu_cache_hit_rate: 0.2 },
      derived,
      derivedStored,
    ],
    [
      'derives over a rejected pair when the trace has no CPU rate',
      { server_gpu_cache_hit_rate: 0.9, server_cpu_cache_hit_rate: 0.2 },
      { gpu: 0.95, cpu: null },
      { server_gpu_cache_hit_rate: 0.95, server_cache_hit_rate_source: 'trace_counters' },
    ],
    ['derives a rate above 1', { server_gpu_cache_hit_rate: 1.2 }, derived, derivedStored],
    ['derives a non-numeric rate', { server_gpu_cache_hit_rate: 'n/a' }, derived, derivedStored],
    // The producer sums ATOM P/D prefill and decode counters; decode counts received KV as cached.
    [
      'derives over a valid ATOM P/D producer rate',
      { server_gpu_cache_hit_rate: 0.825 },
      derived,
      derivedStored,
      { producerCacheHitRatesSumRoles: true },
    ],
    [
      'leaves an ATOM P/D producer rate unlabelled when the trace has no rate',
      { server_gpu_cache_hit_rate: 0.825 },
      null,
      { server_gpu_cache_hit_rate: 0.825 },
      { producerCacheHitRatesSumRoles: true },
    ],
  ])('%s at ingest', async (_name, producerMetrics, cacheHitRates, stored, prepared = {}) => {
    const id = nextRowId++;
    await pg`
      insert into benchmark_results (id, workflow_run_id, config_id, benchmark_type, date, conc, metrics)
      values (${id}, 1, 1, 'agentic_traces', '2026-10-01', ${id}, ${producerMetrics}::jsonb)
    `;
    await persistPreparedTraceReplay(pg, [id], {
      ...preparedFixture(),
      fullResponseMetrics: {},
      cacheHitRates,
      ...prepared,
    });
    const [row] = await pg`select metrics from benchmark_results where id = ${id}`;
    expect(row!.metrics).toEqual(stored);
  });

  const producerStored = {
    server_gpu_cache_hit_rate: 0.9565,
    server_cache_hit_rate_source: 'producer',
  };
  // Ingest rates, then the rates a later backfill derives once the parser reads the trace.
  it.each<
    [
      string,
      Record<string, number>,
      PreparedTraceReplay['cacheHitRates'],
      NonNullable<PreparedTraceReplay['cacheHitRates']>,
      unknown,
    ]
  >([
    [
      'a kept producer pair',
      { server_gpu_cache_hit_rate: 0.9565 },
      { gpu: 0, cpu: null },
      { gpu: 0, cpu: null },
      producerStored,
    ],
    [
      'a producer pair whose trace had no rate at ingest',
      { server_gpu_cache_hit_rate: 0.9565 },
      null,
      derived,
      producerStored,
    ],
    ['a derived pair', {}, derived, derived, derivedStored],
  ])(
    'keeps %s through re-ingest and the chart-series backfill',
    async (_name, producerMetrics, cacheHitRates, backfillRates, stored) => {
      const row = {
        configId: 1,
        benchmarkType: 'agentic_traces' as const,
        isl: null,
        osl: null,
        conc: nextRowId++,
        offloadMode: 'off',
        image: null,
        recipeFingerprint: null,
        metrics: { ...producerMetrics, tput_per_gpu: 100 },
      };
      const reingest = () => bulkIngestBenchmarkRows(pg, [row], 1, '2026-10-01');
      const first = await reingest();
      const id = Number(first.insertedIds[0]);
      await persistPreparedTraceReplay(pg, [id], {
        ...preparedFixture(),
        fullResponseMetrics: {},
        cacheHitRates,
      });
      const read = async () => {
        const [found] = await pg<{ metrics: unknown; trace: number }[]>`
          select metrics, trace_replay_id::int as trace from benchmark_results where id = ${id}
        `;
        return found!;
      };
      const expected = { ...(stored as object), tput_per_gpu: 100 };
      const afterIngest = await read();
      expect(afterIngest.metrics).toEqual(expected);
      await reingest();
      const afterReingest = await read();
      expect(afterReingest.metrics).toEqual(expected);
      const emptySeries = computeChartDataFromMetricPhases({}, {}).series;
      const backfilled = await writeChartSeriesBackfill(
        pg,
        afterReingest.trace,
        emptySeries,
        backfillRates,
      );
      expect(backfilled).toBe(true);
      const afterBackfill = await read();
      expect(afterBackfill.metrics).toEqual(expected);
      await reingest();
      const afterSecondReingest = await read();
      expect(afterSecondReingest.metrics).toEqual(expected);
    },
  );

  it('derives ATOM capacity when the server log is linked after the trace', async () => {
    const id = nextRowId++;
    await pg`
      insert into benchmark_results (id, workflow_run_id, config_id, benchmark_type, date, conc, metrics)
      values (${id}, 1, 2, 'agentic_traces', '2026-10-01', ${id}, '{}'::jsonb)
    `;
    const blocks = {
      'atom:kv_cache_blocks_total': {
        series: [{ timeslices: [{ avg: 60_372, start_ns: 0, end_ns: 1e9 }] }],
      },
    };
    // The first ingest's server-log task failed, so the trace links before any log.
    expect(
      await persistPreparedTraceReplay(pg, [id], {
        ...preparedFixture(),
        serverMetricsJsonGz: gzipSync(JSON.stringify({ metrics: blocks })),
        atomKvCacheBlocks: 60_372,
      }),
    ).toBe(1);

    await insertServerLogFiles(
      pg,
      [id],
      [
        {
          fileName: 'server.log',
          logText:
            '[atom 11:27:22] Concurrent capacity vs context length (max_model_len=1048576, ' +
            'block_size=256, max_slots=192, pool_blocks=60372):\n',
        },
      ],
    );

    const [row] = await pg<{ tokens: string | null }[]>`
      select metrics ->> 'kv_cache_pool_tokens' as tokens from benchmark_results where id = ${id}
    `;
    expect(row!.tokens).toBe('15455232');
    expect(await findUnlinkedTraceReplayIds(pg, [id])).toEqual([]);
  });

  it('keeps a late server-log link when the stored trace metrics cannot be read', async () => {
    const id = nextRowId++;
    await pg`
      insert into benchmark_results (id, workflow_run_id, config_id, benchmark_type, date, conc, metrics)
      values (${id}, 1, 2, 'agentic_traces', '2026-10-01', ${id}, '{}'::jsonb)
    `;
    await persistPreparedTraceReplay(pg, [id], {
      ...preparedFixture(),
      serverMetricsJsonGz: Buffer.from('not gzip'),
      atomKvCacheBlocks: 60_372,
    });

    await expect(
      insertServerLogFiles(
        pg,
        [id],
        [
          {
            fileName: 'server.log',
            logText:
              '[atom 11:27:22] Concurrent capacity vs context length (max_model_len=1048576, ' +
              'block_size=256, max_slots=192, pool_blocks=60372):\n',
          },
        ],
      ),
    ).rejects.toThrow();

    const [row] = await pg<{ linked: boolean; tokens: string | null }[]>`
      select server_log_id is not null as linked, metrics ->> 'kv_cache_pool_tokens' as tokens
      from benchmark_results where id = ${id}
    `;
    expect(row).toEqual({ linked: true, tokens: null });
  });
});

const trtllmMetric = (prefill: number, decode: number) => ({
  series: [
    {
      endpoint_url: 'prefill',
      labels: { disaggregation_mode: 'prefill' },
      timeslices: [slice(0, 1, prefill)],
    },
    {
      endpoint_url: 'decode',
      labels: { disaggregation_mode: 'decode' },
      timeslices: [slice(0, 1, decode)],
    },
  ],
});

describe('TRT-LLM prefill cache-hit ingestion', () => {
  it.each(['trtllm_prompt_tokens', 'trtllm_prompt_tokens_total'])(
    'prepares corrected row rates and chart data from %s',
    async (promptName) => {
      const cachedName = promptName.replace('prompt_tokens', 'prompt_cached_tokens');

      const metrics = Buffer.from(
        JSON.stringify({
          metrics: {
            trtllm_request_type_total: trtllmMetric(1, 1),
            [promptName]: {
              series: trtllmMetric(1000, 1000).series.map(({ labels: _labels, ...s }) => s),
            },
            [cachedName]: {
              series: trtllmMetric(970, 0).series.map(({ labels: _labels, ...s }) => s),
            },
          },
        }),
      );
      const prepared = await prepareTraceReplay(null, null, metrics, {
        framework: 'dynamo-trt',
        disagg: true,
      });
      expect(prepared.cacheHitRates).toEqual({ gpu: 0.97, cpu: null });
      const chart = JSON.parse(prepared.chartSeriesJson!.toString());
      expect(chart.prefixCacheHitRate).toEqual([{ t: 0, value: 0.97 }]);
      expect(chart.prefillTps).toEqual([{ t: 0, value: 1000 }]);
      expect(
        chart.metricSources.find((s: { source: { role: string } }) => s.source.role === 'decode')
          .promptTps,
      ).toEqual([{ t: 0, value: 1000 }]);
    },
  );
});
