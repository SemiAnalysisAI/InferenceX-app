import { gzipSync } from 'node:zlib';

import { describe, expect, it } from 'bun:test';

import { migratedPglite, pgliteDriverSql } from '../lib/test-pglite';
import {
  ATOM_KV_BLOCKS_METRIC,
  CAPACITY_SCAN_CHUNK_CHARS,
  CAPACITY_SCAN_OVERLAP_CHARS,
  atomKvCacheBlocksFromMetricPhases,
  atomKvCachePoolTokensFromServerLog,
  collectAtomCapacityLines,
  updateAtomKvCachePoolTokens,
  updateAtomKvCachePoolTokensFromStoredTraces,
} from './atom-kv-capacity';
import { computeTraceDerivedPayloads } from './compute-trace-derived';

const metric = (...values: number[]) => ({
  [ATOM_KV_BLOCKS_METRIC]: {
    series: [{ timeslices: values.map((avg) => ({ avg, start_ns: 0, end_ns: 1e9 })) }],
  },
});
const capacity = (blocks: number, blockSize: number, dcp = '') =>
  `[atom 11:27:22] Concurrent capacity vs context length (max_model_len=1048576, block_size=${blockSize}, max_slots=192, pool_blocks=${blocks}${dcp}):`;

describe('ATOM KV capacity', () => {
  it('uses the selected TP pool, not the sum/minimum/first startup estimate (GLM #440062)', () => {
    const log = [capacity(150079, 16), capacity(150190, 16), capacity(150522, 16)].join('\n');
    expect(atomKvCachePoolTokensFromServerLog(log, 150522)).toBe(2_408_352);
  });

  it('uses the already-summed DP count and resolved block size (DeepSeek #440703)', () => {
    const log = [
      "Engine kwargs: {'kv_cache_block_size': 16}",
      capacity(60372, 256),
      capacity(60393, 256),
    ].join('\n');
    expect(atomKvCachePoolTokensFromServerLog(log, 482735)).toBe(123_580_160);
  });

  it('accounts for sharded DCP tokens once (Kimi #440462)', () => {
    const log = [
      capacity(8687, 128, ', dcp=8 (blk/req is per-rank)'),
      capacity(8414, 128, ', dcp=8 (blk/req is per-rank)'),
    ].join('\n');
    expect(atomKvCachePoolTokensFromServerLog(log, 8414)).toBe(8_615_936);
  });

  it('does not cap the pool by context length or max slots', () => {
    expect(atomKvCachePoolTokensFromServerLog(capacity(60372, 256), 60372)).toBe(15_455_232);
  });

  it('does not multiply repeated startup lines, endpoints, or phases', () => {
    const phase = metric(482735, 482735);
    phase[ATOM_KV_BLOCKS_METRIC].series.push(...metric(482735)[ATOM_KV_BLOCKS_METRIC].series);
    const blocks = atomKvCacheBlocksFromMetricPhases(phase, metric(0, 482735));
    expect(blocks).toBe(482735);
    expect(
      atomKvCachePoolTokensFromServerLog(
        [capacity(60372, 256), capacity(60372, 256)].join('\n'),
        blocks!,
      ),
    ).toBe(123_580_160);
  });

  it('rejects missing, fractional, changing or invalid allocated block counts', () => {
    expect(atomKvCacheBlocksFromMetricPhases({}, {})).toBeNull();
    expect(atomKvCacheBlocksFromMetricPhases(metric(0), {})).toBeNull();
    for (const values of [[10, 11], [-1], [0.5], [Infinity], [NaN]]) {
      expect(atomKvCacheBlocksFromMetricPhases(metric(...values), {})).toBeNull();
    }
  });

  it('leaves ambiguous or unsupported startup logs unset', () => {
    for (const log of [
      '',
      'pool_blocks=100',
      capacity(100, 0),
      capacity(100, 16, ', dcp=0'),
      `${capacity(100, 16)}\n${capacity(100, 256)}`,
      `${capacity(100, 16)}\n${capacity(100, 16, ', dcp=8')}`,
    ]) {
      expect(atomKvCachePoolTokensFromServerLog(log, 100)).toBeNull();
    }
    expect(
      atomKvCachePoolTokensFromServerLog(capacity(100, 16), Number.MAX_SAFE_INTEGER),
    ).toBeNull();
    expect(atomKvCachePoolTokensFromServerLog(capacity(100, 16), 0)).toBeNull();
  });

  it('extracts capacity on the shared streaming ingestion path', async () => {
    const blob = gzipSync(
      JSON.stringify({ metrics: metric(482735), warmup_metrics: metric(0, 482735) }),
    );
    const derived = await computeTraceDerivedPayloads(
      null,
      blob,
      { framework: 'atom' },
      { maxInMemoryBytes: 1 },
    );
    expect(derived.atomKvCacheBlocks).toBe(482735);
  });

  it('updates only the capacity key for scoped ATOM rows, preserving benchmark metrics', async () => {
    const calls: { text: string; values: unknown[] }[] = [];
    const execute = (strings: TemplateStringsArray, ...values: unknown[]) => {
      const text = strings.join('?');
      calls.push({ text, values });
      if (text.includes('select br.id'))
        return Promise.resolve([{ id: 440703, server_log_id: 77 }]);
      if (text.includes('with chunk')) {
        return Promise.resolve([{ has_more: false, line: capacity(60372, 256) }]);
      }
      return Promise.resolve(Object.assign([], { count: 1 }));
    };
    const sql = execute as unknown as Parameters<typeof updateAtomKvCachePoolTokens>[0];
    expect(await updateAtomKvCachePoolTokens(sql, [440703], 482735)).toBe(1);
    expect(calls).toHaveLength(3);
    expect(calls[0].text).toContain("c.framework = 'atom' and not c.disagg");
    expect(calls[0].text).toContain('br.server_log_id is not null');
    expect(calls[0].values).toContainEqual([440703]);
    expect(calls[1].text).toContain('regexp_matches');
    expect(calls[1].text).not.toMatch(/regexp_matches\(\s*sl\.server_log/u);
    expect(calls[1].values).toContain(77);
    expect(calls[2].text).toContain("jsonb_set(metrics, '{kv_cache_pool_tokens}'");
    expect(calls[2].text).toContain('is distinct from');
    expect(calls[2].values).toEqual([123580160, 440703, 123580160]);
    expect(await updateAtomKvCachePoolTokens(sql, [440703], null)).toBe(0);
    expect(calls).toHaveLength(3);
  });

  it('scans oversized server logs in bounded chunks instead of one regex buffer', async () => {
    const chunkCalls: { offset: number; width: number; probe: number }[] = [];
    const chunks = [
      { has_more: true, lines: [capacity(60372, 256)] },
      { has_more: true, lines: [] },
      { has_more: false, lines: [capacity(60372, 256), capacity(60393, 256)] },
    ];
    const execute = (strings: TemplateStringsArray, ...values: unknown[]) => {
      const text = strings.join('?');
      if (!text.includes('with chunk')) throw new Error(`unexpected query: ${text}`);
      const [offset, width, probe] = values as number[];
      chunkCalls.push({ offset, width, probe });
      const chunk = chunks[chunkCalls.length - 1];
      const rows = chunk.lines.map((line) => ({ has_more: chunk.has_more, line }));
      return Promise.resolve(rows.length > 0 ? rows : [{ has_more: chunk.has_more, line: null }]);
    };
    const sql = execute as unknown as Parameters<typeof collectAtomCapacityLines>[0];
    const lines = await collectAtomCapacityLines(sql, 77);
    expect(lines).toEqual([capacity(60372, 256), capacity(60393, 256)]);
    expect(chunkCalls).toEqual(
      [0, 1, 2].map((index) => ({
        offset: index * CAPACITY_SCAN_CHUNK_CHARS + 1,
        width: CAPACITY_SCAN_CHUNK_CHARS + CAPACITY_SCAN_OVERLAP_CHARS,
        probe: (index + 1) * CAPACITY_SCAN_CHUNK_CHARS + 1,
      })),
    );
    expect(CAPACITY_SCAN_CHUNK_CHARS + CAPACITY_SCAN_OVERLAP_CHARS).toBeLessThan(
      (1024 * 1024 * 1024) / 4,
    );
    expect(atomKvCachePoolTokensFromServerLog(lines.join('\n'), 482735)).toBe(123_580_160);
  });
});

describe('updateAtomKvCachePoolTokensFromStoredTraces (PostgreSQL)', () => {
  it('derives capacity from the stored trace once the server log is linked', async () => {
    const db = await migratedPglite();
    const sql = await pgliteDriverSql(db);
    try {
      await db.exec(`
        INSERT INTO workflow_runs (id, github_run_id, run_attempt, name, status, conclusion, created_at, date)
        VALUES (1, 29181694248, 1, 'Run Sweep', 'completed', 'success', '2026-10-01T04:19:00Z', '2026-10-01');
        INSERT INTO configs (id, model, hardware, framework, precision, spec_method, disagg,
          is_multinode, prefill_tp, decode_tp, num_prefill_gpu, num_decode_gpu)
        VALUES (1, 'dsv4', 'mi355x', 'atom', 'fp4', 'none', false, false, 8, 8, 8, 8),
               (2, 'dsv4', 'mi355x', 'sglang', 'fp4', 'none', false, false, 8, 8, 8, 8);
      `);
      await db.query('INSERT INTO server_logs (id, server_log) VALUES (7, $1)', [
        `${capacity(60372, 256)}\n`,
      ]);
      await db.query(
        'INSERT INTO agentic_trace_replay (id, server_metrics_json_gz) VALUES (9, $1)',
        [gzipSync(JSON.stringify({ metrics: metric(60372) }))],
      );
      await db.exec(`
        INSERT INTO benchmark_results (id, workflow_run_id, config_id, benchmark_type, date, conc,
          metrics, server_log_id, trace_replay_id)
        VALUES (61, 1, 1, 'agentic_traces', '2026-10-01', 16, '{"tput_per_gpu": 100}', 7, 9),
               (62, 1, 1, 'agentic_traces', '2026-10-01', 32, '{}', null, 9),
               (63, 1, 2, 'agentic_traces', '2026-10-01', 64, '{}', 7, 9);
      `);

      expect(await updateAtomKvCachePoolTokensFromStoredTraces(sql, [61, 62, 63])).toBe(1);
      const stored = await db.query<{ id: number; metrics: unknown }>(
        'SELECT id::int, metrics FROM benchmark_results ORDER BY id',
      );
      expect(stored.rows).toEqual([
        { id: 61, metrics: { tput_per_gpu: 100, kv_cache_pool_tokens: 15_455_232 } },
        { id: 62, metrics: {} },
        { id: 63, metrics: {} },
      ]);
    } finally {
      await sql.end();
      await db.close();
    }
  }, 30_000);
});
