import type { PGlite } from '@electric-sql/pglite';
import { afterAll, beforeAll, describe, expect, it } from 'bun:test';

import { migratedPglite, pgliteDriverSql, type PgliteSql } from '../../lib/test-pglite';
import type { KvConfig } from './index';
import { kvCorrection, scrapedPools, writeKvChanges } from './kv-correction';

const agg: KvConfig = {
  framework: 'sglang',
  disagg: false,
  prefillTp: 4,
  decodeTp: 4,
  prefillDpAttn: false,
  decodeDpAttn: false,
  prefillNumWorkers: 0,
  decodeNumWorkers: 0,
};
const disagg = { ...agg, disagg: true, prefillNumWorkers: 1, decodeNumWorkers: 1 };
const scrape = (...rows: [host: string, dp: number, tp: number, pool: number][]) =>
  scrapedPools(
    [
      'Endpoint,Type,Metric,Unit,max,dp_rank,tp_rank,Description',
      ...rows.map(
        ([host, dp, tp, pool]) =>
          `${host}:8000,gauge,sglang:max_total_num_tokens,tokens,${pool},${dp},${tp},KV pool`,
      ),
    ].join('\n'),
  );
const log = (fileName: string, text: string) => ({ fileName, text });
const pool = (tokens: number, tags = 'TP0') => `[${tags}] max_total_num_tokens=${tokens},`;
const tpCopies = [0, 1, 2, 3].map((tp) => ['a', 0, tp, 100] as [string, number, number, number]);
const dpRanks = [0, 1, 2, 3].map((dp) => ['a', dp, dp, 100] as [string, number, number, number]);

const change = (id: string, before: number, after: number) => ({
  id,
  config_id: '1',
  server_log_id: '1',
  before,
  after,
});

describe('kvCorrection', () => {
  it('counts one pool for tensor-parallel copies', () => {
    expect(kvCorrection(agg, [log('server.log', pool(100))], scrape(...tpCopies), 400)).toEqual({
      after: 100,
      cause: 'shard copies added',
    });
  });

  it('counts every DP rank when only one was stored', () => {
    const files = [log('server.log', `'attn_dp_size': 4\n${pool(100, 'DP0 TP0')}`)];
    expect(kvCorrection(agg, files, scrape(...dpRanks), 100)).toEqual({
      after: 400,
      cause: 'one DP rank counted',
    });
  });

  it('keeps only the decode pool of a disaggregated deployment', () => {
    const files = [log('x_prefill_w0.out', pool(30)), log('y_decode_w0.out', pool(100))];
    const pools = scrape(['p', 0, 0, 30], ['p', 0, 1, 30], ['d', 0, 0, 100], ['d', 0, 1, 100]);
    expect(kvCorrection(disagg, files, pools, 130)).toEqual({
      after: 100,
      cause: 'prefill pool added',
    });
    expect(kvCorrection(disagg, files, pools, 260)).toEqual({
      after: 100,
      cause: 'shard copies added',
    });
  });

  it('does not correct a mismatch the logs and scrape cannot both explain', () => {
    const files = [log('server.log', pool(100))];
    // Unknown stored value, a scrape that disagrees with the log, and no scrape.
    for (const [pools, stored] of [
      [scrape(...tpCopies), 300],
      [scrape(['a', 0, 0, 90], ['a', 0, 1, 90]), 180],
      [scrape(), 400],
    ] as const) {
      expect(kvCorrection(agg, files, pools, stored)).toEqual({ after: 100, cause: null });
    }
    expect(kvCorrection(agg, files, scrape(...tpCopies), 100)).toBeNull();
    // The second worker left no evidence, so a correct total must not be halved.
    const two = { ...agg, decodeNumWorkers: 2 };
    const oneWorker = scrape(['a', 0, 0, 100], ['a', 0, 1, 100]);
    expect(kvCorrection(two, [log('x_agg_w0.out', pool(100))], oneWorker, 200)).toEqual({
      after: 100,
      cause: null,
    });
  });
});

describe('writeKvChanges', () => {
  let db: PGlite;
  let sql: PgliteSql;
  beforeAll(async () => {
    db = await migratedPglite();
    sql = await pgliteDriverSql(db);
    await db.exec(`
      INSERT INTO workflow_runs (id, github_run_id, run_attempt, name, created_at, date)
      VALUES (1, 1, 1, 'Run Sweep', '2026-10-01T00:00:00Z', '2026-10-01');
      INSERT INTO configs (id, model, hardware, framework, precision, spec_method, disagg,
        is_multinode, prefill_tp, prefill_ep, prefill_dp_attention, prefill_num_workers,
        decode_tp, decode_ep, decode_dp_attention, decode_num_workers,
        num_prefill_gpu, num_decode_gpu)
      VALUES (1, 'glm5.2', 'mi355x', 'sglang', 'fp4', 'none', false, false, 4, 1, false, 0,
        4, 1, false, 0, 4, 4);
      INSERT INTO server_logs (id, server_log) VALUES (1, 'log');
      INSERT INTO benchmark_results
        (id, workflow_run_id, config_id, benchmark_type, date, conc, server_log_id, metrics)
      VALUES
        (1, 1, 1, 'agentic_traces', '2026-10-01', 1, 1, '{"kv_cache_pool_tokens":400,"qps":2}'),
        (2, 1, 1, 'agentic_traces', '2026-10-01', 2, 1, '{"kv_cache_pool_tokens":800}');`);
  }, 30_000);
  afterAll(async () => {
    await sql?.end();
    await db?.close();
  });
  const metrics = async () => {
    const rows = await sql`select metrics from benchmark_results order by id`;
    return rows.map((row) => row.metrics);
  };

  it('writes nothing when one row moved since the plan, otherwise only the headline', async () => {
    const original = await metrics();
    await expect(
      writeKvChanges(sql, [change('1', 400, 100), change('2', 999, 200)]),
    ).rejects.toThrow('1 row(s) changed since the plan');
    expect(await metrics()).toEqual(original);

    await writeKvChanges(sql, [change('1', 400, 100), change('2', 800, 200)]);
    expect(await metrics()).toEqual([
      { kv_cache_pool_tokens: 100, qps: 2 },
      { kv_cache_pool_tokens: 200 },
    ]);
  });
});
