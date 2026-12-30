import type { PGlite } from '@electric-sql/pglite';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'bun:test';

import { migratedPglite, pgliteDriverSql, type PgliteSql } from '../lib/test-pglite';
import {
  type ChangelogEntry,
  hasAppendOnlyFlag,
  ingestChangelogEntries,
  parseChangelogEntries,
} from './changelog-ingest';

describe('append-only changelog metadata', () => {
  it('parses the marker and recognizes an all-append-only run', () => {
    const entries = parseChangelogEntries([
      {
        'config-keys': ['dsv4-fp4-b300-vllm-mtp'],
        description: ['Add concurrency 192'],
        'pr-link': 'https://github.com/SemiAnalysisAI/InferenceX/pull/2600',
        'append-only': true,
      },
    ]);

    expect(entries[0]).toMatchObject({ appendOnly: true, evalsOnly: false });
    expect(hasAppendOnlyFlag([{ entries }])).toBe(true);
  });

  it('rejects mixing append-only and regular entries in one run', () => {
    const entries = parseChangelogEntries([
      { 'config-keys': ['dsv4-fp4-b300-vllm-mtp'], 'append-only': true },
      { 'config-keys': ['dsv4-fp4-h200-vllm-mtp'] },
    ]);

    expect(() => hasAppendOnlyFlag([{ entries }])).toThrow(
      'append-only changelog entries cannot be mixed with regular entries',
    );
  });
});

describe('ingestChangelogEntries', () => {
  let db: PGlite;
  let sql: PgliteSql;

  beforeAll(async () => {
    db = await migratedPglite();
    sql = await pgliteDriverSql(db);
  }, 20_000);

  beforeEach(async () => {
    await db.exec(`TRUNCATE workflow_runs RESTART IDENTITY CASCADE;
      INSERT INTO workflow_runs (id, github_run_id, run_attempt, name, status, conclusion, created_at, date)
      VALUES (1, 1, 1, 'Run Sweep', 'completed', 'success', '2026-09-11', '2026-09-11');`);
  });

  afterAll(async () => {
    await sql?.end();
    await db?.close();
  });

  const ingest = (entries: ChangelogEntry[]) =>
    ingestChangelogEntries(sql, 1, '2026-09-11', 'main', 'feature-sha', entries);

  const stored = async () => {
    const { rows } = await db.query<{
      description: string;
      config_keys: string[];
      pr_link: string | null;
    }>('SELECT description, config_keys, pr_link FROM changelog_entries ORDER BY id');
    return rows;
  };

  const twoEntries = parseChangelogEntries([
    { 'config-keys': ['dsr1-fp8-h200-vllm'], description: 'Add dsr1 h200 vllm' },
    {
      'config-keys': ['gptoss-fp4-b200-sglang'],
      description: 'Bump gptoss b200 sglang image',
      'pr-link': 'https://github.com/SemiAnalysisAI/InferenceX/pull/2174',
    },
  ]);

  it('stores every entry of a file whose entries share the git refs', async () => {
    expect(await ingest(twoEntries)).toBe(2);
    expect(await stored()).toEqual([
      { description: 'Add dsr1 h200 vllm', config_keys: ['dsr1-fp8-h200-vllm'], pr_link: null },
      {
        description: 'Bump gptoss b200 sglang image',
        config_keys: ['gptoss-fp4-b200-sglang'],
        pr_link: 'https://github.com/SemiAnalysisAI/InferenceX/pull/2174',
      },
    ]);
  });

  it('replaces the stored entries when the run is ingested again', async () => {
    await ingest(twoEntries);
    const [updated] = parseChangelogEntries([
      { 'config-keys': ['dsr1-fp8-h100-vllm'], description: 'Updated benchmark description' },
    ]);

    expect(await ingest([updated])).toBe(1);
    expect(await stored()).toEqual([
      {
        description: 'Updated benchmark description',
        config_keys: ['dsr1-fp8-h100-vllm'],
        pr_link: null,
      },
    ]);
  });
});
