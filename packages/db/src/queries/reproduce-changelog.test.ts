import type { PGlite } from '@electric-sql/pglite';
import { afterAll, beforeAll, describe, expect, it } from 'bun:test';

import { migratedPglite, pgliteDriverSql, type PgliteSql } from '../lib/test-pglite';
import { getReproduceChangelog } from './reproduce';

let db: PGlite;
let sql: PgliteSql;

beforeAll(async () => {
  db = await migratedPglite();
  sql = await pgliteDriverSql(db);
  await db.exec(`
    INSERT INTO workflow_runs (id, github_run_id, run_attempt, name, created_at, date) VALUES
      (1, 40340506758, 1, 'Run Sweep', now(), '2026-10-27'),
      (2, 40340506758, 3, 'Run Sweep', now(), '2026-10-27'),
      (3, 99, 1, 'Run Sweep', now(), '2026-10-27');
    INSERT INTO changelog_entries
      (workflow_run_id, date, base_ref, head_ref, config_keys, description, pr_link) VALUES
      (1, '2026-10-27', 'a', 'b', ARRAY['minimaxm31flash-fp4-b300-vllm-agentic-dspark'], 'first attempt', 'https://github.com/SemiAnalysisAI/InferenceX/pull/4467'),
      (2, '2026-10-27', 'a', 'b', ARRAY['minimaxm31flash-fp4-b300-vllm-agentic-dspark'], 'latest attempt', 'https://github.com/SemiAnalysisAI/InferenceX/pull/4467'),
      (3, '2026-10-27', 'c', 'd', ARRAY['other'], 'other run', null);
  `);
}, 30_000);

afterAll(async () => {
  await sql?.end();
  await db?.close();
});

describe('getReproduceChangelog', () => {
  it('returns each entry of the GitHub run once, from its latest attempt', async () => {
    expect(await getReproduceChangelog(sql, 40_340_506_758)).toEqual([
      {
        pr_link: 'https://github.com/SemiAnalysisAI/InferenceX/pull/4467',
        config_keys: ['minimaxm31flash-fp4-b300-vllm-agentic-dspark'],
        description: 'latest attempt',
        base_ref: 'a',
        head_ref: 'b',
      },
    ]);
  });

  it('returns an empty list for a run without changelog entries', async () => {
    expect(await getReproduceChangelog(sql, 12_345)).toEqual([]);
  });
});
