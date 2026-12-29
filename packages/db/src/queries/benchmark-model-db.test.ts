import type { PGlite } from '@electric-sql/pglite';
import { afterAll, beforeAll, expect, it } from 'bun:test';

import type { DbClient } from '../connection';
import { migratedPglite, pgliteDriverSql } from '../lib/test-pglite';

import { getBenchmarkModel } from './benchmark-model';

let db: PGlite;
let sql: DbClient;

beforeAll(async () => {
  db = await migratedPglite();
  sql = (await pgliteDriverSql(db)) as unknown as DbClient;
  await db.exec(`
    INSERT INTO workflow_runs (id, github_run_id, run_attempt, name, status, conclusion, created_at, date)
    VALUES (1, 1, 1, 'Run Sweep', 'completed', 'success', '2026-12-20T04:19:00Z', '2026-12-20');
    INSERT INTO configs (id, model, hardware, framework, precision, spec_method, disagg,
      is_multinode, prefill_tp, decode_tp, num_prefill_gpu, num_decode_gpu)
    VALUES (1, 'minimaxm4', 'gb300', 'sglang', 'fp4', 'mtp', false, false, 8, 8, 8, 8);
    INSERT INTO benchmark_results (id, workflow_run_id, config_id, benchmark_type, date, isl, osl, conc, metrics)
    VALUES (7, 1, 1, 'single_turn', '2026-12-20', 1024, 1024, 4, '{}');
  `);
}, 60_000);

afterAll(() => db.close());

it('names the model of a stored point and null for an unknown one', async () => {
  expect(await getBenchmarkModel(sql, 7)).toBe('minimaxm4');
  expect(await getBenchmarkModel(sql, 8)).toBeNull();
});
