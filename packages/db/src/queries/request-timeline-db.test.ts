import { createHash } from 'node:crypto';
import { gzipSync } from 'node:zlib';

import type { PGlite } from '@electric-sql/pglite';
import { afterAll, beforeAll, describe, expect, it, mock } from 'bun:test';

import { buildTokenLengthSketch } from '@semianalysisai/inferencex-constants';

import { REQUEST_TIMELINE_VERSION, type RequestTimeline } from '../etl/compute-request-timeline';
import { gunzipRequestTimeline, gzipRequestTimeline } from '../etl/request-timeline-codec';
import { migratedPglite, pgliteDriverSql, type PgliteSql } from '../lib/test-pglite';

import { getAgenticCatalog } from './agentic-catalog';
import * as agenticShared from './agentic-shared';
import { getBenchmarkSiblings } from './benchmark-siblings';
import { getDerivedAgenticMetrics } from './derived-agentic-metrics';
import { encodeRequestChartData, getRequestChartData } from './request-chart-data';
import {
  getCurrentRequestTimelineSha256s,
  getRequestTimeline,
  getServedRequestTimelineSha256s,
  getStoredRequestTimelineGz,
} from './request-timeline';
import { getResidentSequenceLengthSketches } from './resident-sequence-lengths';
import { getTraceHistograms } from './trace-histograms';

const writeBackRequestTimeline = mock(agenticShared.writeBackRequestTimeline);
mock.module('./agentic-shared', () => ({ ...agenticShared, writeBackRequestTimeline }));

function timelineFor(seed: number): RequestTimeline {
  return {
    version: REQUEST_TIMELINE_VERSION,
    startNs: 1_700_000_000_000_000_000 + seed * 1_000_000_000,
    endNs: 1_700_000_001_400_000_000 + seed * 1_000_000_000,
    durationS: 1.4,
    requests: Array.from({ length: 4 }, (_, index) => ({
      cid: `trace-${seed}-${index % 2}`,
      ri: index % 2,
      ti: Math.floor(index / 2),
      srcTrace: `weka-${seed}`,
      wid: String(index),
      ad: 0,
      phase: index === 0 ? 'warmup' : 'profiling',
      credit: index * 1_000_000,
      start: index * 1_000_000 + 250_000,
      ack: index === 3 ? null : index * 1_000_000 + 750_000,
      end: index * 1_000_000 + 40_000_000,
      ttftMs: index === 3 ? null : 40 + seed + index / 8,
      tpotMs: 18.125,
      isl: index === 2 ? null : 16_000 + seed * 100 + index,
      osl: index === 1 ? null : 300 + seed * 10 + index,
      cancelled: index === 3,
    })),
  };
}

function sequenceLengths(timeline: RequestTimeline): { isl: number[]; osl: number[] } {
  return {
    isl: timeline.requests.flatMap((request) => (request.isl === null ? [] : [request.isl])),
    osl: timeline.requests.flatMap((request) => (request.osl === null ? [] : [request.osl])),
  };
}

const legacyOnly = timelineFor(1);
const gzipOnly = timelineFor(2);
const gzipCopy = timelineFor(3);
const supersededLegacy = timelineFor(4);

let db: PGlite;
let sql: PgliteSql;

beforeAll(async () => {
  db = await migratedPglite();
  sql = await pgliteDriverSql(db);
  await db.exec(`
    INSERT INTO workflow_runs (id, github_run_id, run_attempt, name, status, conclusion, created_at, date)
    VALUES (1, 34557177019, 1, 'Run Sweep', 'completed', 'success', '2026-10-01T04:19:00Z', '2026-10-01');
    INSERT INTO configs (id, model, hardware, framework, precision, spec_method, disagg,
      is_multinode, prefill_tp, decode_tp, num_prefill_gpu, num_decode_gpu)
    VALUES (1, 'dsv4', 'b200', 'vllm', 'fp4', 'none', false, false, 8, 8, 8, 8);
  `);
  await sql`
    insert into agentic_trace_replay (id, request_timeline)
    values (11, ${legacyOnly}::jsonb)
  `;
  await sql`
    insert into agentic_trace_replay (id, request_timeline_gz, request_timeline_version, request_count)
    values (12, ${await gzipRequestTimeline(gzipOnly)}, ${REQUEST_TIMELINE_VERSION}, 4)
  `;
  await sql`
    insert into agentic_trace_replay (
      id, request_timeline, request_timeline_gz, request_timeline_version, request_count
    )
    values (
      13, ${supersededLegacy}::jsonb, ${await gzipRequestTimeline(gzipCopy)},
      ${REQUEST_TIMELINE_VERSION}, 4
    )
  `;
  const profile = gzipSync(
    JSON.stringify({
      metadata: {
        conversation_id: 'trace-018',
        turn_index: 0,
        worker_id: '7',
        benchmark_phase: 'profiling',
        credit_issued_ns: 1_000,
        request_start_ns: 1_100,
        request_end_ns: 2_000,
      },
      metrics: { input_sequence_length: { value: 128 }, output_sequence_length: { value: 16 } },
    }),
  );
  await sql`
    insert into agentic_trace_replay (id, request_timeline, profile_export_jsonl_gz)
    values (
      14,
      ${{ ...legacyOnly, version: REQUEST_TIMELINE_VERSION - 1 }}::jsonb,
      ${profile}
    )
  `;
  await db.exec(`
    INSERT INTO benchmark_results (id, workflow_run_id, config_id, benchmark_type, date, conc,
      metrics, trace_replay_id)
    VALUES (101, 1, 1, 'agentic_traces', '2026-10-01', 16, '{}', 11),
           (102, 1, 1, 'agentic_traces', '2026-10-01', 32, '{}', 12),
           (103, 1, 1, 'agentic_traces', '2026-10-01', 64, '{}', 13),
           (104, 1, 1, 'agentic_traces', '2026-10-01', 128, '{}', 14),
           (105, 1, 1, 'agentic_traces', '2026-10-01', 256, '{"server_trace_identity_mismatch":1}', 12),
           (106, 1, 1, 'agentic_traces', '2026-10-01', 512, '{"server_trace_identity_mismatch":"1"}', 14),
           (107, 1, 1, 'agentic_traces', '2026-10-01', 1, '{"mean_input_tokens":0}', 12),
           (108, 1, 1, 'agentic_traces', '2026-10-01', 2, '{"mean_output_tokens_actual":0.0}', 12),
           (109, 1, 1, 'agentic_traces', '2026-10-01', 4, '{"total_requests_completed":0}', 12),
           (110, 1, 1, 'agentic_traces', '2026-10-01', 6,
            '{"total_requests_completed":1,"mean_input_tokens":0,"mean_output_tokens_actual":0}', 14),
           (111, 1, 1, 'agentic_traces', '2026-10-01', 7, '{"total_requests_completed":1}', 12),
           (112, 1, 1, 'agentic_traces', '2026-10-01', 9,
            '{"total_requests_completed":1,"mean_input_tokens":32}', 12),
           (445010, 1, 1, 'agentic_traces', '2026-10-01', 8, '{"total_requests_completed":1}', 14);
  `);
  const stats = {
    version: agenticShared.STATS_VERSION,
    sequenceLengths: { isl: buildTokenLengthSketch([10, 20]) },
    e2elPerOsl: { p75: 1, p90: 2 },
  };
  await sql`update agentic_trace_replay set aggregate_stats = ${stats}::jsonb where id = 12`;
}, 30_000);

afterAll(async () => {
  await sql?.end();
  await db?.close();
});

describe('request timeline storage on PostgreSQL', () => {
  it('hides mismatched traces, explicit zeros and completed requests missing both means', async () => {
    await expect(getRequestTimeline(sql, 112)).resolves.toEqual(gzipOnly);
    const hidden = [105, 106, 107, 108, 109, 110, 111, 445010];
    for (const id of hidden) {
      await expect(getStoredRequestTimelineGz(sql, id)).resolves.toBeNull();
      await expect(getRequestTimeline(sql, id)).resolves.toBeNull();
      await expect(getRequestChartData(sql, id)).resolves.toBeNull();
    }
    const ids = [102, ...hidden];
    const digests = await getCurrentRequestTimelineSha256s(sql, ids);
    expect([...digests.keys()]).toEqual([102]);
    await expect(getTraceHistograms(sql, ids)).resolves.toEqual({
      102: { id: 102, ...sequenceLengths(gzipOnly) },
    });
    expect(Object.keys(await getDerivedAgenticMetrics(sql, ids))).toEqual(['102']);
    await expect(getResidentSequenceLengthSketches(sql, ids)).resolves.toMatchObject({
      coveredPoints: 1,
      requestedPoints: ids.length,
    });
    const siblings = (await getBenchmarkSiblings(sql, 102))!.siblings;
    expect(siblings.find((row) => row.id === 102)?.has_trace).toBe(true);
    for (const id of hidden) {
      expect(siblings.find((row) => row.id === id)?.has_trace).toBe(false);
    }
    await expect(getAgenticCatalog([sql])).resolves.toMatchObject([{ id: 104, points: 1 }]);
  });

  it('reads legacy JSONB, gzip-only, and gzip-over-legacy rows from the right column', async () => {
    await expect(getRequestTimeline(sql, 101)).resolves.toEqual(legacyOnly);
    await expect(getRequestTimeline(sql, 102)).resolves.toEqual(gzipOnly);
    await expect(getRequestTimeline(sql, 103)).resolves.toEqual(gzipCopy);
  });

  it('encodes identical chart tuples from the SQL projection and the gzip decode', async () => {
    await expect(getRequestChartData(sql, 101)).resolves.toEqual(
      encodeRequestChartData(legacyOnly, legacyOnly.requests),
    );
    await expect(getRequestChartData(sql, 102)).resolves.toEqual(
      encodeRequestChartData(gzipOnly, gzipOnly.requests),
    );
    await expect(getRequestChartData(sql, 103)).resolves.toEqual(
      encodeRequestChartData(gzipCopy, gzipCopy.requests),
    );
  });

  it('scans PostgreSQL JSONB text above the projection limit into the same tuples', async () => {
    await expect(getRequestChartData(sql, 101, 1)).resolves.toEqual(
      encodeRequestChartData(legacyOnly, legacyOnly.requests),
    );
  });

  it('returns the same ISL/OSL arrays from the SQL unnest and the gzip decode', async () => {
    await expect(getTraceHistograms(sql, [101, 102, 103])).resolves.toEqual({
      101: { id: 101, ...sequenceLengths(legacyOnly) },
      102: { id: 102, ...sequenceLengths(gzipOnly) },
      103: { id: 103, ...sequenceLengths(gzipCopy) },
    });
  });

  it('self-heals a stale timeline as gzip and leaves the legacy JSONB untouched', async () => {
    const result = await getRequestTimeline(sql, 104);
    expect(result?.requests).toHaveLength(1);

    expect(writeBackRequestTimeline).toHaveBeenCalledTimes(1);
    await writeBackRequestTimeline.mock.results[0]!.value;

    const [row] = (await sql`
      select request_timeline_gz, request_timeline_version, request_count,
        (request_timeline->>'version')::int as legacy_version
      from agentic_trace_replay
      where id = 14
    `) as unknown as {
      request_timeline_gz: Uint8Array;
      request_timeline_version: number;
      request_count: number;
      legacy_version: number;
    }[];
    expect(gunzipRequestTimeline(row!.request_timeline_gz)).toEqual(result);
    expect(row!.request_timeline_version).toBe(REQUEST_TIMELINE_VERSION);
    expect(row!.request_count).toBe(1);
    expect(row!.legacy_version).toBe(REQUEST_TIMELINE_VERSION - 1);
    await expect(getRequestTimeline(sql, 104)).resolves.toEqual(result);
    expect(writeBackRequestTimeline).toHaveBeenCalledTimes(1);
  });
});

describe('stored gzip timeline streaming', () => {
  it('returns the exact complete document in bounded slices without decoding', async () => {
    const stored = await getStoredRequestTimelineGz(sql, 102, 23);
    expect(stored).not.toBeNull();
    const bytes: Buffer[] = [];
    for await (const chunk of stored!.chunks) {
      expect(chunk.length).toBeLessThanOrEqual(23);
      bytes.push(chunk);
    }
    expect(bytes.length).toBeGreaterThan(1);
    const gz = Buffer.concat(bytes);
    expect(gunzipRequestTimeline(gz)).toEqual(gzipOnly);
    expect(stored!.byteLength).toBe(gz.length);
    expect(stored!.sha256).toBe(createHash('sha256').update(gz).digest('hex'));
  });

  it('leaves legacy and missing points to the existing fallback', async () => {
    expect(await getStoredRequestTimelineGz(sql, 101)).toBeNull();
    expect(await getStoredRequestTimelineGz(sql, 999999)).toBeNull();
  });

  it('rejects a disappearing row instead of completing a truncated response', async () => {
    const chunks = (await getStoredRequestTimelineGz(sql, 102, 23))!.chunks;
    const first = await chunks.next();
    expect(first.value).toHaveLength(23);
    const [row] = await sql`select request_timeline_gz from agentic_trace_replay where id = 12`;
    await sql`update agentic_trace_replay set request_timeline_gz = null where id = 12`;
    try {
      const drain = async (): Promise<void> => {
        for await (const chunk of chunks) expect(chunk).toHaveLength(23);
      };
      await expect(drain()).rejects.toThrow('Stored value changed');
    } finally {
      await sql`update agentic_trace_replay set request_timeline_gz = ${row.request_timeline_gz} where id = 12`;
    }
  });
});

const sha256 = (bytes: Buffer): string => createHash('sha256').update(bytes).digest('hex');
const digestOf = async (traceReplayId: number): Promise<string | null> => {
  const [row] = await sql`
    select encode(request_timeline_sha256, 'hex') as sha256
    from agentic_trace_replay where id = ${traceReplayId}
  `;
  return typeof row?.sha256 === 'string' ? row.sha256 : null;
};

describe('request timeline digests', () => {
  it('keeps the digest of every write to the gzip column, whatever the writer sets', async () => {
    const [row] = await sql`select request_timeline_gz from agentic_trace_replay where id = 12`;
    const original = Buffer.from(row!.request_timeline_gz as Uint8Array);
    expect(await digestOf(12)).toBe(sha256(original));
    const rewritten = await gzipRequestTimeline(timelineFor(9));
    try {
      await sql`
        update agentic_trace_replay
        set request_timeline_gz = ${rewritten}, request_timeline_sha256 = ${Buffer.alloc(32)}
        where id = 12
      `;
      expect(await digestOf(12)).toBe(sha256(rewritten));
      await sql`update agentic_trace_replay set request_timeline_sha256 = null where id = 12`;
      expect(await digestOf(12)).toBe(sha256(rewritten));
      await sql`update agentic_trace_replay set request_timeline_gz = null where id = 12`;
      expect(await digestOf(12)).toBeNull();
    } finally {
      await sql`update agentic_trace_replay set request_timeline_gz = ${original} where id = 12`;
    }
    expect(await digestOf(12)).toBe(sha256(original));
    expect(await digestOf(11)).toBeNull();
  });

  it('reports a digest only for points whose stored timeline is current', async () => {
    const digests = await getCurrentRequestTimelineSha256s(sql, [101, 102, 103, 104, 999999]);
    expect([...digests.keys()].toSorted()).toEqual([101, 102, 103, 104]);
    expect(digests.get(101)).toBeNull();
    expect(digests.get(102)).toBe(await digestOf(12));
    expect(digests.get(103)).toBe(await digestOf(13));
    expect(digests.get(104)).toBe(await digestOf(14));
    await sql`update agentic_trace_replay set request_timeline_version = ${REQUEST_TIMELINE_VERSION - 1} where id = 13`;
    try {
      const stale = await getCurrentRequestTimelineSha256s(sql, [103]);
      expect(stale.get(103)).toBeNull();
      const served = await getServedRequestTimelineSha256s(sql);
      expect(new Set(served)).toEqual(new Set([await digestOf(12), await digestOf(14)]));
    } finally {
      await sql`update agentic_trace_replay set request_timeline_version = ${REQUEST_TIMELINE_VERSION} where id = 13`;
    }
  });
});
