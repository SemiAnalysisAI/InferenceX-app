import type { PGlite } from '@electric-sql/pglite';
import { afterAll, beforeAll, expect, it } from 'bun:test';

import { migratedPglite, pgliteDriverSql, type PgliteSql } from '../lib/test-pglite';
import { ingestEvalRow } from './eval-ingest';
import { bulkIngestEvalSamples } from './eval-samples-ingest';
import type { EvalSampleParams } from './eval-samples-mapper';

let db: PGlite;
let sql: PgliteSql;

beforeAll(async () => {
  db = await migratedPglite();
  sql = await pgliteDriverSql(db);
  await db.exec(`INSERT INTO workflow_runs (id, github_run_id, run_attempt, name, status, conclusion, created_at, date)
    VALUES (1, 34557177019, 1, 'Run Sweep', 'completed', 'success', '2026-09-11', '2026-09-11');
    INSERT INTO configs (id, model, hardware, framework, precision, spec_method, disagg,
      prefill_tp, decode_tp, num_prefill_gpu, num_decode_gpu)
    VALUES (1, 'dsr1', 'b200', 'sglang', 'fp4', 'none', false, 8, 8, 8, 8);`);
}, 20_000);

afterAll(async () => {
  await sql?.end();
  await db?.close();
});

/** Passes statements through to `target` until the `failAt`-th, which fails like a dropped connection. */
function failingSql<T extends object>(
  target: T,
  counter: { statements: number },
  failAt: number,
): T {
  const run = (strings: TemplateStringsArray, ...values: unknown[]) => {
    counter.statements += 1;
    if (counter.statements === failAt) {
      return Promise.reject(new Error('CONNECTION_CLOSED'));
    }
    return (target as unknown as PgliteSql)(strings, ...values);
  };
  return new Proxy(target, {
    apply: (_target, _this, args: [TemplateStringsArray, ...unknown[]]) => run(...args),
    get: (inner, property) =>
      property === 'begin'
        ? (operation: (tx: object) => Promise<unknown>) =>
            (inner as unknown as PgliteSql).begin((tx) =>
              operation(failingSql(tx, counter, failAt)),
            )
        : Reflect.get(inner, property),
  });
}

it('writes samples in doc_id order so concurrent writers lock rows in one order', async () => {
  const boundDocIds: number[][] = [];
  const tx = (strings: TemplateStringsArray, ...values: unknown[]) => {
    boundDocIds.push(values[1] as number[]);
    return Promise.resolve([]);
  };
  const recording = Object.assign(tx, {
    begin: (operation: (transaction: typeof tx) => Promise<unknown>) => operation(tx),
  }) as unknown as PgliteSql;
  const samples: EvalSampleParams[] = [3, 501, 0, 2, 1].map((docId) => ({
    docId,
    prompt: `Question ${docId}`,
    target: '42',
    response: '42',
    passed: true,
    score: 1,
    metrics: {},
    data: {},
  }));

  await bulkIngestEvalSamples(recording, 1, samples);
  expect(boundDocIds).toEqual([[0, 1, 2, 3, 501]]);
});

it('stores none of an eval’s samples when the ingest dies between chunks', async () => {
  const { id } = await ingestEvalRow(
    sql,
    1,
    { task: 'gsm8k', isl: 1024, osl: 1024, conc: 8, lmEvalVersion: null, metrics: { em: 0.9 } },
    1,
    '2026-09-11',
  );
  const samples: EvalSampleParams[] = Array.from({ length: 501 }, (_, docId) => ({
    docId,
    prompt: `Question ${docId}`,
    target: '42',
    response: '42',
    passed: true,
    score: 1,
    metrics: { exact_match: 1 },
    data: {},
  }));

  await expect(
    bulkIngestEvalSamples(failingSql(sql, { statements: 0 }, 2), id, samples),
  ).rejects.toThrow('CONNECTION_CLOSED');
  const stored = await db.query<{ n: number }>(
    'SELECT count(*)::int AS n FROM eval_samples WHERE eval_result_id = $1',
    [id],
  );
  expect(stored.rows[0]!.n).toBe(0);

  expect(await bulkIngestEvalSamples(sql, id, samples)).toEqual({ newCount: 501 });
});
