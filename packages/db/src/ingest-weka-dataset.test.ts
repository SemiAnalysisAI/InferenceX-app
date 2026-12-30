import { setTimeout as sleep } from 'node:timers/promises';

import type { PGlite } from '@electric-sql/pglite';
import { afterAll, beforeAll, beforeEach, expect, it } from 'bun:test';

import { backfillDatasetStats } from './backfill-dataset-stats';
import type { RawWekaConversation } from './etl/weka-structure';
import { ingestWekaDataset } from './ingest-weka-dataset';
import { migratedPglite, pgliteDriverSql, type PgliteSql } from './lib/test-pglite';
import { getDataset, listConversations } from './queries/datasets';

const TARGET = {
  dataset: 'semianalysisai/cc-traces-weka-test',
  slug: 'cc-traces-weka-test',
  label: 'Test',
  variant: 'full',
  hfUrl: 'https://huggingface.co/datasets/semianalysisai/cc-traces-weka-test',
};

let db: PGlite;
let sql: PgliteSql;

beforeAll(async () => {
  db = await migratedPglite();
  sql = await pgliteDriverSql(db);
}, 30_000);

afterAll(async () => {
  await sql?.end();
  await db?.close();
});

const conversation = (id: string, input: number): RawWekaConversation => ({
  id,
  models: ['m'],
  requests: [{ in: input, out: 1 }],
});

async function* rows(input: number): AsyncGenerator<RawWekaConversation> {
  yield conversation('c1', input);
  yield conversation('c2', input);
}

function ingest(input: number) {
  return ingestWekaDataset(sql, TARGET, rows(input));
}

async function stored() {
  const dataset = await getDataset(sql, TARGET.slug);
  const list = await listConversations(sql, TARGET.slug);
  return {
    count: dataset!.conversation_count,
    summaryTotalIn: Number((dataset!.summary as Record<string, unknown>).totalIn),
    rows: list!.items.length,
    rowsTotalIn: list!.items.reduce((sum, item) => sum + item.total_in, 0),
  };
}

function expectConsistent(seen: Awaited<ReturnType<typeof stored>>) {
  expect(seen.rows).toBe(seen.count);
  expect(seen.rowsTotalIn).toBe(seen.summaryTotalIn);
}

beforeEach(async () => {
  await db.exec('truncate datasets cascade');
  await ingest(10);
});

async function* failing(): AsyncGenerator<RawWekaConversation> {
  yield conversation('c1', 100);
  throw new Error('stream lost');
}

it('a re-ingest that fails mid-stream leaves the previous summary and conversations', async () => {
  await expect(ingestWekaDataset(sql, TARGET, failing())).rejects.toThrow('stream lost');
  const seen = await stored();
  expectConsistent(seen);
  expect(seen.summaryTotalIn).toBe(20);
});

it('a second re-ingest cannot interleave its writes with the first', async () => {
  let other: Promise<unknown> = Promise.resolve();
  // 26 rows: the first 25 are flushed before the ingest pulls the last one.
  async function* overlapped(): AsyncGenerator<RawWekaConversation> {
    for (let i = 0; i < 25; i++) yield conversation(`a${i}`, 100);
    other = ingestWekaDataset(sql, TARGET, rows(1000));
    // Real delay: the first ingest holds the only test connection, so the second cannot signal it waits.
    await Promise.race([other, sleep(50)]);
    yield conversation('a25', 100);
  }
  await ingestWekaDataset(sql, TARGET, overlapped());
  await other;
  const seen = await stored();
  expectConsistent(seen);
  expect(seen.summaryTotalIn).toBe(2000);
});

it('the stats backfill keeps the summary of an ingest that finished after it listed datasets', async () => {
  await backfillDatasetStats(sql, async () => {
    await ingest(1000);
    return true;
  });
  const seen = await stored();
  expectConsistent(seen);
  expect(seen.summaryTotalIn).toBe(2000);
});
