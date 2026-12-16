import type { PGlite } from '@electric-sql/pglite';
import { afterAll, afterEach, beforeAll, describe, expect, it, mock, spyOn } from 'bun:test';

import {
  buildTokenLengthSketch,
  mergeTokenLengthSketches,
} from '@semianalysisai/inferencex-constants';

import { waitFor } from '../lib/test-helpers';
import type { DbClient } from '../connection.js';
import {
  CHART_SERIES_SUMMARY_VERSION,
  encodeChartSeriesSummary,
} from '../etl/chart-series-summary';
import { CHART_SERIES_VERSION, type ChartSeries } from '../etl/compute-chart-series';
import { REQUEST_TIMELINE_VERSION, type RequestTimeline } from '../etl/compute-request-timeline';
import { gunzipRequestTimeline } from '../etl/request-timeline-codec';
import { migratedPglite, pgliteDriverSql, type PgliteSql } from '../lib/test-pglite';

import {
  _resetWriteBackWarned,
  SEQUENCE_LENGTH_SKETCHES_VERSION,
  sequenceLengthSketchColumns,
  STATS_VERSION,
  writeBackChartSeries,
  writeBackRequestTimeline,
  writeBackTraceReplayJsonb,
} from './agentic-shared';
import { getResidentSequenceLengthSketches } from './resident-sequence-lengths';
import { getTraceServerMetricSource } from './trace-server-metrics';

function mockSql(reject?: Error): {
  sql: DbClient;
  calls: { text: string; values: unknown[] }[];
} {
  const calls: { text: string; values: unknown[] }[] = [];
  const sql = ((strings: TemplateStringsArray, ...values: unknown[]) => {
    calls.push({ text: strings.join('?'), values });
    return reject ? Promise.reject(reject) : Promise.resolve([]);
  }) as unknown as DbClient;
  return { sql, calls };
}

afterEach(() => {
  _resetWriteBackWarned();
  mock.restore();
});

describe('writeBackTraceReplayJsonb', () => {
  it('issues a fixed-column UPDATE binding the payload as ::jsonb + the id', () => {
    const { sql, calls } = mockSql();
    writeBackTraceReplayJsonb(sql, 'aggregate_stats', 870, { version: 12, foo: 'bar' });

    expect(calls).toHaveLength(1);
    expect(calls[0]!.text).toContain('update agentic_trace_replay set aggregate_stats');
    expect(calls[0]!.text).toContain('sequence_length_sketches_version');
    expect(calls[0]!.values).toEqual([{ version: 12, foo: 'bar' }, null, null, 870]);
  });

  it('no-ops on a null/undefined payload (never overwrites good data with a hole)', () => {
    const { sql, calls } = mockSql();
    writeBackTraceReplayJsonb(sql, 'aggregate_stats', 1, null);
    writeBackTraceReplayJsonb(sql, 'aggregate_stats', 1, undefined);
    expect(calls).toHaveLength(0);
  });

  it('swallows a rejected UPDATE (read-only replica) and warns exactly once', async () => {
    const warn = spyOn(console, 'warn').mockImplementation(() => {});
    const { sql } = mockSql(new Error('cannot execute UPDATE in a read-only transaction'));

    expect(() => writeBackTraceReplayJsonb(sql, 'aggregate_stats', 1, { v: 1 })).not.toThrow();
    expect(() => writeBackTraceReplayJsonb(sql, 'aggregate_stats', 2, { v: 1 })).not.toThrow();

    await new Promise((resolve) => {
      setTimeout(resolve, 0);
    });

    expect(warn).toHaveBeenCalledTimes(1);
    expect(warn.mock.calls[0]![0]).toContain('could not persist aggregate_stats');
  });
});

describe('writeBackChartSeries', () => {
  const series: ChartSeries = {
    version: CHART_SERIES_VERSION,
    startNs: 0,
    endNs: 2_000_000_000,
    durationS: 2,
    timeslicesCount: 2,
    kvCacheUsage: [{ t: 0, value: 0.25 }],
    prefixCacheHitRate: [],
    queueDepth: [],
    promptTokensBySource: {},
    prefillTps: [],
    decodeTps: [],
    prefixCacheHitsTps: [],
    hostKvCacheUsage: [],
    kvCacheUsageByEngine: [],
    metricSources: [],
  };

  it('stores the series with its summary in one UPDATE', () => {
    const { sql, calls } = mockSql();

    writeBackChartSeries(sql, 870, series);

    const json = JSON.stringify(series);
    expect(calls).toHaveLength(1);
    expect(calls[0]!.text).toContain('chart_series_summary_gz');
    expect(calls[0]!.values).toEqual([
      json,
      encodeChartSeriesSummary(json),
      CHART_SERIES_SUMMARY_VERSION,
      870,
    ]);
  });

  it('swallows a rejected UPDATE and warns naming chart_series', async () => {
    const warn = spyOn(console, 'warn').mockImplementation(() => {});
    const { sql } = mockSql(new Error('cannot execute UPDATE in a read-only transaction'));

    writeBackChartSeries(sql, 1, series);

    await waitFor(() => expect(warn).toHaveBeenCalledTimes(1));
    expect(warn.mock.calls[0]![0]).toContain('could not persist chart_series');
  });

  describe('through postgres.js', () => {
    let db: PGlite;
    let pg: PgliteSql;

    beforeAll(async () => {
      db = await migratedPglite();
      pg = await pgliteDriverSql(db);
      await db.exec(`
        INSERT INTO workflow_runs (id, github_run_id, run_attempt, name, status, conclusion, created_at, date)
        VALUES (1, 1, 1, 'Run Sweep', 'completed', 'success', '2026-10-01T04:19:00Z', '2026-10-01');
        INSERT INTO configs (id, model, hardware, framework, precision, spec_method, disagg,
          is_multinode, prefill_tp, decode_tp, num_prefill_gpu, num_decode_gpu)
        VALUES (1, 'dsv4', 'b200', 'vllm', 'fp4', 'none', false, false, 8, 8, 8, 8);
        -- Not gzip, so a recompute from this blob would find no series.
        INSERT INTO agentic_trace_replay (id, server_metrics_json_gz) VALUES (872, 'not gzip'::bytea);
        INSERT INTO benchmark_results (id, workflow_run_id, config_id, benchmark_type, date, conc, metrics, trace_replay_id)
        VALUES (88, 1, 1, 'agentic_traces', '2026-10-01', 1, '{}', 872);
      `);
    }, 30_000);

    afterAll(async () => {
      await pg?.end();
      await db?.close();
    });

    it('stores the series as a jsonb object whose version the source read serves', async () => {
      const source = { source: { id: 'engine-0' }, kvCacheUsage: [{ t: 0, value: 0.5 }] };
      writeBackChartSeries(pg, 872, { ...series, metricSources: [source] as never });

      const stored = await waitFor(async () => {
        const [row] = await pg`
          select jsonb_typeof(chart_series) as type, (chart_series->>'version')::int as version
          from agentic_trace_replay where id = 872
        `;
        expect(row?.type).toBe('object');
        return row;
      });
      expect(stored?.version).toBe(CHART_SERIES_VERSION);
      expect(await getTraceServerMetricSource(pg, 88, 'engine-0')).toEqual(source);
    });
  });
});

describe('writeBackTraceReplayJsonb sequence length sketches (PostgreSQL)', () => {
  const sequenceLengths = {
    isl: buildTokenLengthSketch([0, 900, 30_000]),
    osl: buildTokenLengthSketch([40, 41]),
  };

  let db: PGlite;
  let pg: PgliteSql;

  async function storedVersion(): Promise<unknown> {
    const [row] = await pg`
      select sequence_length_sketches_version from agentic_trace_replay where id = 880
    `;
    return row?.sequence_length_sketches_version;
  }

  beforeAll(async () => {
    db = await migratedPglite();
    pg = await pgliteDriverSql(db);
    const stale = sequenceLengthSketchColumns({
      version: STATS_VERSION,
      sequenceLengths: { isl: buildTokenLengthSketch([5]) },
    });
    await pg`
      insert into agentic_trace_replay (id, aggregate_stats, sequence_length_sketches, sequence_length_sketches_version)
      values (880, '{}'::jsonb, ${stale.sketches}, ${stale.version})
    `;
    await db.exec('set session_replication_role = replica');
    await pg`
      insert into benchmark_results
        (id, workflow_run_id, config_id, benchmark_type, date, isl, osl, conc, metrics, trace_replay_id)
      values (88, 1, 1, 'agentic_traces', '2026-01-01', 1, 1, 1, '{}'::jsonb, 880)
    `;
    await db.exec('set session_replication_role = origin');
  }, 30_000);

  afterAll(async () => {
    await pg?.end();
    await db?.close();
  });

  it('reads the v10 compact sidecar when the JSON only contains a version', async () => {
    const { sketches } = sequenceLengthSketchColumns({ version: STATS_VERSION, sequenceLengths });
    await pg`update agentic_trace_replay set aggregate_stats='{"version":10}',sequence_length_sketches=${sketches},sequence_length_sketches_version=1001 where id=880`;
    const result = await getResidentSequenceLengthSketches(pg, [88]);
    expect(result.coveredPoints).toBe(1);
    expect(result.isl).toEqual(mergeTokenLengthSketches([sequenceLengths.isl]));
  });

  it('rewrites the compact sketches with current stats and clears them with stale ones', async () => {
    writeBackTraceReplayJsonb(pg, 'aggregate_stats', 880, {
      version: STATS_VERSION,
      sequenceLengths,
    });
    await waitFor(async () => {
      expect(await storedVersion()).toBe(SEQUENCE_LENGTH_SKETCHES_VERSION);
    });
    await expect(getResidentSequenceLengthSketches(pg, [88])).resolves.toEqual({
      isl: mergeTokenLengthSketches([sequenceLengths.isl]),
      osl: mergeTokenLengthSketches([sequenceLengths.osl]),
      coveredPoints: 1,
      requestedPoints: 1,
    });

    writeBackTraceReplayJsonb(pg, 'aggregate_stats', 880, {
      version: 9,
      sequenceLengths,
    });
    await waitFor(async () => {
      expect(await storedVersion()).toBeNull();
    });
    await expect(getResidentSequenceLengthSketches(pg, [88])).resolves.toMatchObject({
      isl: null,
      coveredPoints: 0,
    });
  });
});

describe('writeBackRequestTimeline', () => {
  const timeline: RequestTimeline = {
    version: REQUEST_TIMELINE_VERSION,
    startNs: 1_700_000_000_000_000_000,
    endNs: 1_700_000_001_400_000_000,
    durationS: 1.4,
    requests: [
      {
        cid: 'trace-018',
        ri: 0,
        ti: 0,
        wid: '7',
        ad: 0,
        phase: 'profiling',
        credit: 0,
        start: 1_200_000,
        ack: 1_800_000,
        end: 420_000_000,
        ttftMs: 42.3,
        tpotMs: 18.1,
        isl: 18_320,
        osl: 410,
        cancelled: false,
      },
    ],
  };

  interface StoredRow {
    request_timeline_gz: Uint8Array | null;
    request_timeline_version: number | null;
    request_count: number | null;
    request_timeline: unknown;
  }

  let db: PGlite;
  let pg: PgliteSql;

  beforeAll(async () => {
    db = await migratedPglite();
    pg = await pgliteDriverSql(db);
  }, 30_000);

  afterAll(async () => {
    await pg?.end();
    await db?.close();
  });

  async function storedRow(id: number): Promise<StoredRow> {
    const [row] = (await pg`
      select request_timeline_gz, request_timeline_version, request_count, request_timeline
      from agentic_trace_replay
      where id = ${id}
    `) as unknown as StoredRow[];
    return row!;
  }

  it('replaces an older timeline with gzip and its scalars, leaving the legacy JSONB alone', async () => {
    const legacy = { version: REQUEST_TIMELINE_VERSION - 1, requests: [] };
    await pg`
      insert into agentic_trace_replay (id, request_timeline, request_timeline_version)
      values (870, ${legacy}::jsonb, ${REQUEST_TIMELINE_VERSION - 1})
    `;

    await writeBackRequestTimeline(pg, 870, timeline);

    const row = await storedRow(870);
    expect(gunzipRequestTimeline(row.request_timeline_gz!)).toEqual(timeline);
    expect(row.request_timeline_version).toBe(REQUEST_TIMELINE_VERSION);
    expect(row.request_count).toBe(1);
    expect(row.request_timeline).toEqual(legacy);
  });

  it('refuses to replace a newer stored timeline version', async () => {
    const newer = Buffer.from('gzip written by a newer extractor');
    await pg`
      insert into agentic_trace_replay (id, request_timeline_gz, request_timeline_version, request_count)
      values (871, ${newer}, ${REQUEST_TIMELINE_VERSION + 1}, 9)
    `;

    await writeBackRequestTimeline(pg, 871, timeline);

    const row = await storedRow(871);
    expect(Buffer.from(row.request_timeline_gz!).equals(newer)).toBe(true);
    expect(row.request_timeline_version).toBe(REQUEST_TIMELINE_VERSION + 1);
    expect(row.request_count).toBe(9);
  });

  it('resolves after a rejected UPDATE and warns once with the gzip column name', async () => {
    const warn = spyOn(console, 'warn').mockImplementation(() => {});
    const { sql } = mockSql(new Error('cannot execute UPDATE in a read-only transaction'));

    await expect(writeBackRequestTimeline(sql, 870, timeline)).resolves.toBeUndefined();
    await expect(writeBackRequestTimeline(sql, 871, timeline)).resolves.toBeUndefined();

    expect(warn).toHaveBeenCalledTimes(1);
    expect(warn.mock.calls[0]![0]).toContain('could not persist request_timeline_gz');
  });
});
