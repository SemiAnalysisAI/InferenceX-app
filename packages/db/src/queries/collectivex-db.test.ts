import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { brotliDecompressSync } from 'node:zlib';

import { PGlite } from '@electric-sql/pglite';
import { afterEach, beforeAll, beforeEach, describe, expect, it } from 'bun:test';

import { type ChangelogEntry, linkRows } from '../collectivex/changelog';
import { compactDataset } from '../collectivex/compact';
import { historical } from '../collectivex/legacy-changelog-fixture';
import { buildUploadedRun, validateResults } from '../collectivex/results-upload';
import { makeRawMatrix, makeRawShard } from '../collectivex/test-fixture';
import { planUpload, storeUpload } from '../ingest-collectivex';
import { pgliteDriverSql, type PgliteSql } from '../lib/test-pglite';
import {
  collectiveXDatasetFromRow,
  deleteCollectiveXRun,
  getCollectiveXDataset,
  getCollectiveXRun,
  getCompactCollectiveXRun,
  getLatestCollectiveXRun,
  getMaxCollectiveXRunId,
  listCollectiveXChangelog,
  listCollectiveXRuns,
  upsertCollectiveXChangelogLinks,
  upsertCollectiveXRun,
} from './collectivex';

type Json = Record<string, any>;

const AMD_SHA = 'a'.repeat(40);
const NVIDIA_SHA = 'b'.repeat(40);
const FIRST_AT = new Date('2026-10-28T00:00:00Z');
const SECOND_AT = new Date('2026-10-29T00:00:00Z');

const MIGRATIONS = new URL('../../migrations-collectivex/', import.meta.url);

async function applyMigrations(db: PGlite, filter: (name: string) => boolean): Promise<void> {
  for (const name of fs.readdirSync(MIGRATIONS).toSorted()) {
    if (name.endsWith('.sql') && filter(name)) {
      await db.exec(fs.readFileSync(new URL(name, MIGRATIONS), 'utf8'));
    }
  }
}

let template: Blob;
beforeAll(async () => {
  const db = await PGlite.create();
  await applyMigrations(db, () => true);
  template = await db.dumpDataDir('none');
  await db.close();
});

function result(sku: string, vendor: 'amd' | 'nvidia', sourceSha: string): Json {
  return {
    ...makeRawShard({ sku, vendor }),
    provenance: { source_sha: sourceSha, source_dirty: false },
  };
}

// The first upload covers two AMD pools; cases.json requests every pool.
const mi300x = result('mi300x', 'amd', AMD_SHA);
const mi325x = result('mi325x', 'amd', AMD_SHA);
const h200 = result('h200-dgxc', 'nvidia', NVIDIA_SHA);
const b200 = result('b200-nscale', 'nvidia', NVIDIA_SHA);
const cases = makeRawMatrix(
  [mi300x, mi325x, h200, b200].map((doc) => ({
    caseId: doc.identity.case_id,
    sku: doc.identity.case_factors.sku,
    case: doc.identity.case_factors.case,
  })),
);

function pathOf(doc: Json): string {
  return `${doc.identity.case_factors.sku}/${doc.identity.case_id}.json`;
}

const tempDirs: string[] = [];

/** A results directory as collectivex/run.sh writes it, under the OS temp dir. */
function resultsDir(docs: Json[], matrix: Json = cases): string {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'cx-upload-'));
  tempDirs.push(dir);
  fs.writeFileSync(path.join(dir, 'cases.json'), JSON.stringify(matrix));
  for (const doc of docs) {
    fs.mkdirSync(path.join(dir, doc.identity.case_factors.sku), { recursive: true });
    fs.writeFileSync(path.join(dir, pathOf(doc)), JSON.stringify(doc));
  }
  return dir;
}

/** Plan and store one upload the way the CLI does. */
async function upload(docs: Json[], now: Date) {
  const planned = await planUpload(sql, resultsDir(docs), now);
  const stored = await storeUpload(sql, planned, []);
  return { ...planned, stored };
}

function skusOf(docs: unknown[]): string[] {
  return docs.map((doc) => (doc as Json).identity.case_factors.sku as string).toSorted();
}

/** One run built from files alone, for direct upsert tests. */
function runOf(docs: Json[], now: Date, maxStoredRunId: string | null = null) {
  const files = new Map<string, Uint8Array>([
    ['cases.json', new TextEncoder().encode(JSON.stringify(cases))],
    ...docs.map((doc): [string, Uint8Array] => [
      pathOf(doc),
      new TextEncoder().encode(JSON.stringify(doc)),
    ]),
  ]);
  return buildUploadedRun(validateResults({ files }), null, { maxStoredRunId, now });
}

let db: PGlite;
let sql: PgliteSql;

beforeEach(async () => {
  db = await PGlite.create({ loadDataDir: template });
  sql = await pgliteDriverSql(db);
});

afterEach(async () => {
  await sql?.end();
  await db?.close();
  for (const dir of tempDirs.splice(0)) fs.rmSync(dir, { recursive: true, force: true });
});

describe('CollectiveX runs from uploaded results in PostgreSQL', () => {
  it('serves a first upload holding only the mi300x and mi325x folders', async () => {
    const first = await upload([mi300x, mi325x], FIRST_AT);
    expect(first.stored).toBe('inserted');
    expect(first.plan).toMatchObject({ baseRunId: null, uploaded: 2, kept: 0 });

    const row = await getLatestCollectiveXRun(sql, 1);
    expect(row).not.toBeNull();
    expect(row?.source_branch).toBeNull();
    const dataset = collectiveXDatasetFromRow(row!);
    expect(dataset.run).toMatchObject({
      run_id: String(FIRST_AT.getTime() / 1000),
      source_sha: AMD_SHA,
      requested_cases: 4,
      measured_cases: 2,
    });
    expect(dataset.series.map((series) => series.system.sku).toSorted()).toEqual([
      'mi300x',
      'mi325x',
    ]);
    // Pools without a result file stay requested but not run, never an error.
    expect(Object.fromEntries(dataset.coverage.map((item) => [item.sku, item.outcome]))).toEqual({
      mi300x: 'success',
      mi325x: 'success',
      'h200-dgxc': 'pending',
      'b200-nscale': 'pending',
    });
  });

  it('stores an upload of another pool as a newer superset run and serves it as latest', async () => {
    const first = await upload([mi300x, mi325x], FIRST_AT);
    const second = await upload([h200, b200], SECOND_AT);
    expect(second.stored).toBe('inserted');
    expect(second.plan).toEqual({
      baseRunId: first.run.run_id,
      uploaded: 2,
      replaced: 0,
      kept: 2,
      dropped: [],
    });

    expect(Number(second.run.run_id)).toBeGreaterThan(Number(first.run.run_id));
    const latest = await getLatestCollectiveXRun(sql, 1);
    expect(latest?.run_id).toBe(second.run.run_id);
    expect(latest?.source_sha).toBe(NVIDIA_SHA);
    expect(latest?.docs).toHaveLength(4);
    expect(collectiveXDatasetFromRow(latest!).run.measured_cases).toBe(4);

    const runs = await listCollectiveXRuns(sql, 1);
    expect(runs.map((run) => run.run_id)).toEqual([second.run.run_id, first.run.run_id]);
    expect(runs.map((run) => run.measured_cases)).toEqual([4, 2]);

    const earlier = await getCollectiveXRun(sql, 1, first.run.run_id);
    expect(earlier?.docs).toHaveLength(2);
  });

  it('reads a run from its compact form without touching its documents', async () => {
    const first = await upload([mi300x, mi325x], FIRST_AT);
    const second = await upload([h200], SECOND_AT);
    const latest = collectiveXDatasetFromRow((await getLatestCollectiveXRun(sql, 1))!);
    const earlier = collectiveXDatasetFromRow((await getCollectiveXRun(sql, 1, first.run.run_id))!);
    await sql`DELETE FROM cx_run_docs`;

    const stored = brotliDecompressSync((await getCompactCollectiveXRun(sql, 1))!).toString();
    expect(JSON.parse(stored)).toEqual(compactDataset(latest));
    expect(await getCollectiveXDataset(sql, 1)).toEqual(latest);
    expect(await getCollectiveXDataset(sql, 1, second.run.run_id)).toEqual(latest);
    expect(await getCollectiveXDataset(sql, 1, first.run.run_id)).toEqual(earlier);
    expect(await getCollectiveXDataset(sql, 1, '1')).toBeNull();
    expect(await getCollectiveXDataset(sql, 2)).toBeNull();
  });

  it('assembles the latest run from its documents while its compact form is outdated', async () => {
    await upload([mi300x, mi325x], FIRST_AT);
    const second = await upload([h200], SECOND_AT);
    const latest = collectiveXDatasetFromRow((await getLatestCollectiveXRun(sql, 1))!);
    await sql`
      UPDATE cx_runs SET compact_version = compact_version - 1 WHERE run_id = ${second.run.run_id}
    `;
    expect(await getCompactCollectiveXRun(sql, 1)).toBeNull();
    expect(await getCollectiveXDataset(sql, 1)).toEqual(latest);
  });

  it('replaces the compact form together with the documents of the same run', async () => {
    const first = runOf([mi300x, mi325x], FIRST_AT);
    await upsertCollectiveXRun(sql, first.run, first.docs);
    const again = runOf([mi300x], FIRST_AT);
    await expect(upsertCollectiveXRun(sql, again.run, again.docs)).resolves.toBe('replaced');
    const row = await getLatestCollectiveXRun(sql, 1);
    expect(await getCollectiveXDataset(sql, 1)).toEqual(collectiveXDatasetFromRow(row!));
  });

  it('replaces a stored case with its re-uploaded result', async () => {
    await upload([mi300x, mi325x], FIRST_AT);
    const rerun = { ...result('mi300x', 'amd', NVIDIA_SHA), notes: ['rerun'] };
    const second = await upload([rerun], SECOND_AT);
    expect(second.plan).toMatchObject({ uploaded: 1, replaced: 1, kept: 1 });
    const latest = await getLatestCollectiveXRun(sql, 1);
    expect(latest?.docs).toHaveLength(2);
    expect(latest?.docs).toContainEqual(rerun);
    expect(latest?.docs).not.toContainEqual(mi300x);
  });

  it('runs past a clock behind the newest stored run', async () => {
    const first = await upload([mi300x], SECOND_AT);
    const second = await upload([h200], FIRST_AT);
    expect(Number(second.run.run_id)).toBe(Number(first.run.run_id) + 1);
    const latest = await getLatestCollectiveXRun(sql, 1);
    expect(latest?.run_id).toBe(second.run.run_id);
  });

  it('writes nothing when another run was stored after the upload was planned', async () => {
    const planned = await planUpload(sql, resultsDir([mi300x]), FIRST_AT);
    await upload([h200], SECOND_AT);
    await expect(
      upsertCollectiveXRun(sql, planned.run, planned.docs, {
        expectedMaxRunId: planned.maxStoredRunId,
      }),
    ).resolves.toBe('stale');
    expect(await listCollectiveXRuns(sql, 1)).toHaveLength(1);
  });

  it('does not bring back the cases of a merge base deleted after the upload was planned', async () => {
    const base = await upload([mi300x], FIRST_AT);
    const other = runOf([h200], SECOND_AT, base.run.run_id);
    await upsertCollectiveXRun(sql, { ...other.run, version: 2 }, other.docs);
    const planned = await planUpload(sql, resultsDir([mi325x]), SECOND_AT);
    expect(planned.plan.baseRunId).toBe(base.run.run_id);
    await deleteCollectiveXRun(sql, base.run.run_id);

    expect(await storeUpload(sql, planned, [])).toBe('stale');
    const latest = await getLatestCollectiveXRun(sql, 1);
    expect(skusOf(latest?.docs ?? [])).not.toContain('mi300x');
  });

  it('keeps the cases of an upload stored under the id of a deleted run', async () => {
    const early = new Date('2026-10-01T00:00:00Z');
    const base = await upload([mi300x], FIRST_AT);
    const other = runOf([h200], early, base.run.run_id);
    await upsertCollectiveXRun(sql, { ...other.run, version: 2 }, other.docs);
    const stalePlan = await planUpload(sql, resultsDir([mi325x]), early);
    await deleteCollectiveXRun(sql, other.run.run_id);
    const reused = await upload([b200], early);
    expect(reused.run.run_id).toBe(other.run.run_id);
    expect(reused.stored).toBe('inserted');

    expect(await storeUpload(sql, stalePlan, [])).toBe('stale');
    const latest = await getLatestCollectiveXRun(sql, 1);
    expect(skusOf(latest?.docs ?? [])).toContain('b200-nscale');
  });

  it('stores neither the run nor its changelog entries when linking fails', async () => {
    const base = await upload([mi300x], FIRST_AT);
    const planned = await planUpload(sql, resultsDir([mi325x]), SECOND_AT);
    const [link] = linkRows(
      [
        {
          index: 0,
          date: '2026-10-29',
          prNumber: 7,
          prLink: 'https://github.com/SemiAnalysisAI/InferenceX/pull/7',
          pools: ['mi325x'],
          selectors: {},
          description: 'new mi325x kernels',
        },
      ],
      planned.run.matrix,
      { runId: planned.run.run_id, docs: planned.docs },
      planned.latest && { runId: planned.latest.run_id, docs: planned.latest.docs },
    );
    await expect(
      storeUpload(sql, planned, [link, { ...link, entry_index: 1, description: null as never }]),
    ).rejects.toThrow();

    const latest = await getLatestCollectiveXRun(sql, 1);
    expect(latest?.run_id).toBe(base.run.run_id);
    const [{ count }] = await sql`SELECT count(*)::int AS count FROM cx_changelog_entries`;
    expect(count).toBe(0);
  });

  it('refuses a run id held by another source', async () => {
    const first = runOf([mi300x], FIRST_AT);
    await upsertCollectiveXRun(sql, first.run, first.docs);
    const clash = runOf([h200], FIRST_AT);
    await expect(upsertCollectiveXRun(sql, clash.run, clash.docs)).resolves.toBe('conflict');
    const kept = await getCollectiveXRun(sql, 1, first.run.run_id);
    expect(kept?.source_sha).toBe(AMD_SHA);
  });

  it('never serves a run with nothing measured', async () => {
    const unmeasured = result('mi300x', 'amd', AMD_SHA);
    const empty = runOf(
      [{ ...unmeasured, outcome: { status: 'invalid', reasons: ['x'] } }],
      FIRST_AT,
    );
    expect(empty.run.summary.measured_cases).toBe(0);
    await upsertCollectiveXRun(sql, empty.run, empty.docs);
    expect(await getLatestCollectiveXRun(sql, 1)).toBeNull();
    expect(await getCollectiveXRun(sql, 1, empty.run.run_id)).toBeNull();
    expect(await getCompactCollectiveXRun(sql, 1, empty.run.run_id)).toBeNull();
    expect(await listCollectiveXRuns(sql, 1)).toEqual([]);
  });

  it('stores each document once when two writes of one run overlap', async () => {
    const first = runOf([mi300x, mi325x], FIRST_AT);
    const results = await Promise.all([
      upsertCollectiveXRun(sql, first.run, first.docs),
      upsertCollectiveXRun(sql, first.run, first.docs),
      upsertCollectiveXRun(sql, first.run, first.docs),
    ]);
    expect(results.toSorted()).toEqual(['inserted', 'replaced', 'replaced']);
    const [{ count }] = await sql`SELECT count(*)::int AS count FROM cx_run_docs`;
    expect(count).toBe(2);
  });

  it('deletes one named run, and the next upload merges over the run left', async () => {
    const first = await upload([mi300x], FIRST_AT);
    const second = await upload([h200], SECOND_AT);
    await expect(deleteCollectiveXRun(sql, second.run.run_id)).resolves.toEqual({
      run_id: second.run.run_id,
      source_sha: NVIDIA_SHA,
    });
    await expect(deleteCollectiveXRun(sql, second.run.run_id)).resolves.toBeNull();
    const restored = await getLatestCollectiveXRun(sql, 1);
    expect(restored?.run_id).toBe(first.run.run_id);
    expect(await getMaxCollectiveXRunId(sql)).toBe(first.run.run_id);
    const [{ count }] = await sql`SELECT count(*)::int AS count FROM cx_run_docs`;
    expect(count).toBe(1);

    const third = await upload([b200], SECOND_AT);
    expect(third.plan.baseRunId).toBe(first.run.run_id);
    const merged = await getLatestCollectiveXRun(sql, 1);
    expect(merged?.docs).toHaveLength(2);
  });
});

describe('CollectiveX changelog links in PostgreSQL', () => {
  const entry: ChangelogEntry = {
    index: 3,
    date: '2026-10-29',
    prNumber: 4581,
    prLink: 'https://github.com/SemiAnalysisAI/InferenceX/pull/4581',
    pools: ['mi300x', 'mi325x'],
    selectors: {},
    description: 'Run the MI300X and MI325X pools on the vLLM ROCm image.',
  };

  /** The links an upload of `docs` would store, computed against what is stored now. */
  async function linksOf(docs: Json[], now: Date) {
    const planned = await planUpload(sql, resultsDir(docs), now);
    return linkRows(
      [entry],
      planned.run.matrix,
      { runId: planned.run.run_id, docs: planned.docs },
      planned.latest && { runId: planned.latest.run_id, docs: planned.latest.docs },
    );
  }

  it('reports only the re-measured case when a pool folder is uploaded again', async () => {
    const first = await upload([mi300x, mi325x], FIRST_AT);
    // jsonb returns the stored documents with their keys in another order than the files.
    const stored = (await getLatestCollectiveXRun(sql, 1))!.docs[0] as Json;
    expect(Object.keys(stored)).not.toEqual(Object.keys(mi300x));

    // The same two files, untouched: nothing changed.
    const [unchanged] = await linksOf([mi300x, mi325x], SECOND_AT);
    expect(unchanged.changes).toEqual([]);

    // One of the two re-measured: only that case is a change, with both values.
    const rerun = structuredClone(mi325x);
    rerun.measurement.rows[0].components.pair_period.percentiles_us.p50 = 640.5;
    const [link] = await linksOf([mi300x, rerun], SECOND_AT);
    expect(link.changes.map((change) => [change.sku, change.case_id])).toEqual([
      ['mi325x', mi325x.identity.case_id],
    ]);
    expect(link.changes[0].before).toMatchObject({ run_id: first.run.run_id });
    expect(link.changes[0].before?.pair_period_p50_us[0]).toEqual([1, 871]);
    expect(link.changes[0].after.pair_period_p50_us[0]).toEqual([1, 640.5]);
  });

  it('recovers the previous writer’s comparison from the linked run before model filtering', async () => {
    await upload([mi325x], FIRST_AT);
    const rerun = structuredClone(mi325x);
    rerun.measurement.rows[0].components.pair_period.percentiles_us.p50 = 640.5;
    const { run } = await upload([rerun], SECOND_AT);
    expect(historical.run_id).toBe(run.run_id);
    const [change] = historical.changes;
    expect(change).not.toHaveProperty('workload');
    await upsertCollectiveXChangelogLinks(sql, [historical]);
    const expected = { ...historical, changes: [{ ...change, workload: 'deepseek-v4-pro' }] };
    expect(await listCollectiveXChangelog(sql, 1)).toEqual([expected]);

    // Older matrices may lack the model even when the measured document records it.
    await sql`UPDATE cx_runs SET matrix = matrix #- '{requested_cases,1,case,workload}'
      WHERE run_id = ${historical.run_id}`;
    expect(await listCollectiveXChangelog(sql, 1)).toEqual([expected]);
  });

  it('resolves opaque case IDs by run and pool, leaving only unidentified and non-EP changes unscoped', async () => {
    const [change] = historical.changes;
    const shared = { ...change, case_id: 'same' };
    const changes = [
      { ...shared, sku: 'mi300x', workload: null },
      { ...shared, sku: 'mi325x' },
      { ...shared, sku: 'missing' },
      { ...shared, sku: 'kv' },
      { ...shared, sku: 'explicit', workload: 'recorded' },
    ];
    for (const [now, workload] of [
      [FIRST_AT, 'kimi-k3.1-pro'],
      [SECOND_AT, 'deepseek-v4-pro'],
    ] as const) {
      const { run } = runOf([mi325x], now);
      const matrix = {
        requested_cases: [
          { sku: 'mi300x', case: { case_id: 'same', workload: 'other' } },
          { sku: 'mi325x', case: { case_id: 'same', workload } },
          { sku: 'kv', case: { case_id: 'same', workload: 'kv-dsv4', suite: 'kv-transfer' } },
          { sku: 'explicit', case: { case_id: 'same', workload: 'matrix' } },
        ],
      };
      await upsertCollectiveXRun(sql, { ...run, matrix }, []);
      await upsertCollectiveXChangelogLinks(sql, [{ ...historical, run_id: run.run_id, changes }]);
    }
    const rows = await listCollectiveXChangelog(sql, 1);
    expect(rows.map((row) => row.changes.map((c) => c.workload ?? null))).toEqual([
      ['other', 'deepseek-v4-pro', null, null, 'recorded'],
      ['other', 'kimi-k3.1-pro', null, null, 'recorded'],
    ]);
  });

  it('serves only the entries whose run changed a case', async () => {
    const first = await upload([mi300x, mi325x], FIRST_AT);
    const rerun = structuredClone(mi325x);
    rerun.measurement.rows[0].components.pair_period.percentiles_us.p50 = 640.5;
    const [changed] = await linksOf([rerun], SECOND_AT);
    const second = await upload([rerun], SECOND_AT);
    expect(changed.changes).toHaveLength(1);
    // The first run's link to the same entry changed nothing: stored, but not served.
    const unchanged = { ...changed, run_id: first.run.run_id, changes: [] };
    await upsertCollectiveXChangelogLinks(sql, [unchanged, changed]);
    const [{ count }] = await sql`SELECT count(*)::int AS count FROM cx_changelog_entries`;
    expect(count).toBe(2);

    const served = await listCollectiveXChangelog(sql, 1);
    expect(served.map((row) => row.run_id)).toEqual([second.run.run_id]);
    expect(served[0]).toMatchObject({ pr_number: 4581, date: '2026-10-29', pools: entry.pools });
    expect(served[0].changes).toEqual(changed.changes);

    // Linking the run again with no changed case rewrites the stored row, which then drops out.
    await upsertCollectiveXChangelogLinks(sql, [{ ...changed, changes: [] }]);
    expect(await listCollectiveXChangelog(sql, 1)).toEqual([]);
  });
});

describe('migration 005', () => {
  it('drops lazy-ingest runs that would outrank uploaded runs, and forbids new ones', async () => {
    const legacyDb = await PGlite.create();
    // 008 only adds the compact columns, which every write fills.
    await applyMigrations(legacyDb, (name) => name < '005' || name >= '008');
    const legacy = await pgliteDriverSql(legacyDb);
    try {
      const first = runOf([mi300x], FIRST_AT);
      await upsertCollectiveXRun(legacy, first.run, first.docs);
      await upsertCollectiveXRun(
        legacy,
        { ...first.run, run_id: '37459990486', source_sha: NVIDIA_SHA },
        first.docs,
      );
      const before = await getLatestCollectiveXRun(legacy, 1);
      expect(before?.run_id).toBe('37459990486');

      await applyMigrations(legacyDb, (name) => name >= '005' && name < '008');
      const after = await getLatestCollectiveXRun(legacy, 1);
      expect(after?.run_id).toBe(first.run.run_id);
      const [{ count }] = await legacy`SELECT count(*)::int AS count FROM cx_run_docs`;
      expect(count).toBe(1);
      await expect(
        upsertCollectiveXRun(
          legacy,
          { ...first.run, run_id: '37459990487', source_sha: NVIDIA_SHA },
          first.docs,
        ),
      ).rejects.toThrow(/cx_runs_committed_run_id/u);
    } finally {
      await legacy.end();
      await legacyDb.close();
    }
  });
});
