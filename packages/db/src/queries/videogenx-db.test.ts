import fs from 'node:fs';

import { PGlite } from '@electric-sql/pglite';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'bun:test';

import { pgliteDriverSql, pgliteFromMigrations, type PgliteSql } from '../lib/test-pglite';
import {
  visualPublications,
  enrollVisual,
  claimVisual,
  failVisualMedia,
  finishScan,
  scanCoverage,
  finishVisual,
  publishedVisual,
  visualRunCoverage,
} from './video-visual';
import {
  insertVideoPublication,
  storedVideoDocuments,
  videoHistoryRows,
  videoIndexDocuments,
  videoPublishedDocuments,
  type VideoPublicationArtifact,
} from './videogenx';

const MIGRATIONS = new URL('../../migrations-videogenx/', import.meta.url);

let db: PGlite;
let sql: PgliteSql;

const migration = (name: string) => fs.readFileSync(new URL(name, MIGRATIONS), 'utf8');

beforeAll(async () => {
  db = await pgliteFromMigrations(MIGRATIONS);
  sql = await pgliteDriverSql(db);
});

afterAll(async () => {
  await sql.end();
  await db.close();
});

beforeEach(async () => {
  await db.exec('TRUNCATE vgx_visual_jobs, vgx_artifacts CASCADE');
});

const JSONB_REJECTED_TEXT = 'a\u0000b\uD800';
const SELECTED_AT = '2026-12-01T08:00:00.000Z';

const artifact = (artifactId: number, mergeRunId = '900'): VideoPublicationArtifact => ({
  sourceRunId: '100',
  artifactId,
  artifactName: `h3-results-100-1-c${artifactId}`,
  mergeRunId,
  receiptVersion: 2,
  selectionArtifactId: '901',
  manifestSha256: 'a'.repeat(64),
  sha256sumsSha256: 'b'.repeat(64),
  mediaUrls: { 'clip.mp4': `https://media.test/${artifactId}.mp4` },
  history: { id: `100.${artifactId}`, error: JSONB_REJECTED_TEXT },
  historyProjection: 10,
  index: JSON.stringify({
    storageVersion: 1,
    artifact: { id: artifactId },
    log: JSONB_REJECTED_TEXT,
  }),
  approval: JSON.stringify({ version: 2, artifactId, mergeRunId }),
  quality: null,
  publishedAt: SELECTED_AT,
});

const documents = () =>
  db.query<{ artifact_id: number; kind: string; type: string; doc: unknown }>(`
    SELECT a.artifact_id, d.kind, json_typeof(d.doc) AS type, d.doc
    FROM vgx_documents d JOIN vgx_artifacts a ON a.id = d.artifact
    ORDER BY a.artifact_id, d.kind`);

describe('insertVideoPublication', () => {
  it('stores documents as Blob holds them, and a repeat adds only a missing quality attachment', async () => {
    const publication = [artifact(1), artifact(2)];
    await insertVideoPublication(sql, publication);
    const first = await documents();
    expect(first.rows[1].doc).toEqual(JSON.parse(publication[0].index));
    expect(first.rows.map(({ kind, type }) => `${kind}:${type}`)).toEqual([
      'approval:object',
      'index:object',
      'approval:object',
      'index:object',
    ]);

    const times = await db.query<{ published_at: Date }>('SELECT published_at FROM vgx_artifacts');
    expect(times.rows.map((row) => row.published_at.toISOString())).toEqual([
      SELECTED_AT,
      SELECTED_AT,
    ]);

    const quality = '{"version": 1,  "pairs": []}';
    await insertVideoPublication(sql, [{ ...artifact(1), quality }, artifact(2)]);
    await insertVideoPublication(sql, [{ ...artifact(1), quality: '{"version":1,"pairs":[1]}' }]);
    expect(await storedVideoDocuments(sql, '100', 1)).toEqual({
      index: artifact(1).index,
      approval: artifact(1).approval,
      quality,
    });
  });

  it('writes nothing of a publication when one artifact is stored with another approval', async () => {
    await insertVideoPublication(sql, [artifact(2, '800')]);
    await expect(insertVideoPublication(sql, [artifact(1), artifact(2)])).rejects.toThrow(
      'Artifact 2 is stored with a different approval',
    );
    const { rows } = await db.query<{ artifact_id: number; merge_run_id: number }>(
      'SELECT artifact_id, merge_run_id FROM vgx_artifacts',
    );
    expect(rows).toEqual([{ artifact_id: 2, merge_run_id: 800 }]);
  });

  it('reads History in publication order, not commit order, and an artifact with its quality', async () => {
    const later = '2026-12-02T08:00:00.000Z';
    await insertVideoPublication(sql, [{ ...artifact(3), sourceRunId: '101', publishedAt: later }]);
    await insertVideoPublication(sql, [artifact(1), { ...artifact(2), quality: '{"version":1}' }]);
    const rows = await videoHistoryRows(sql);
    expect(rows.map((row) => row.history)).toEqual([3, 2, 1].map((id) => artifact(id).history));
    expect(rows.map((row) => row.publishedAt)).toEqual([later, SELECTED_AT, SELECTED_AT]);

    const indexes = await videoIndexDocuments(sql, [rows[0].id, rows[2].id]);
    expect(indexes.get(rows[0].id)).toEqual(JSON.parse(artifact(3).index));
    expect(indexes.size).toBe(2);
    expect(await videoPublishedDocuments(sql, '100', '2')).toEqual({
      index: JSON.parse(artifact(2).index),
      quality: { version: 1 },
    });
    expect(await videoPublishedDocuments(sql, '101', '2')).toBeNull();
  });
});

describe('version 1 receipts', () => {
  it('migrate onto stored version 2 rows, which keep their insert, and reject a row without a selection that names no version', async () => {
    const old = await PGlite.create();
    await old.exec(migration('001_initial_schema.sql'));
    const insert = (artifactId: number, selection: number | null, sums: string | null) =>
      old.query(
        `INSERT INTO vgx_artifacts (source_run_id, artifact_id, artifact_name, merge_run_id,
           selection_artifact_id, manifest_sha256, sha256sums_sha256, media_urls, history,
           history_projection, published_at)
         VALUES (100, $1, 'a', 900, $2, $3, $4, '{}', '{}', 10, now())`,
        [artifactId, selection, 'a'.repeat(64), sums],
      );
    await insert(1, 901, 'b'.repeat(64));
    await old.exec(migration('002_version_1_receipts.sql'));
    await insert(2, 901, 'b'.repeat(64));
    await expect(insert(3, null, null)).rejects.toThrow('vgx_artifacts_receipt_version');
    const { rows } = await old.query('SELECT artifact_id, receipt_version FROM vgx_artifacts');
    expect(rows).toEqual([
      { artifact_id: 1, receipt_version: 2 },
      { artifact_id: 2, receipt_version: 2 },
    ]);
    await old.close();
  });
});

describe('visual checks', () => {
  const a = '1'.repeat(64);
  const b = '2'.repeat(64);
  const c = '3'.repeat(64);
  const rev = 'v1';
  const scan = {
    status: 'complete',
    revision: rev,
    checkedAt: SELECTED_AT,
    frameCount: 81,
    darkFrames: { count: 1, first: 0.25 },
    stillSpans: null,
    brightnessAlternation: null,
  };
  const tick = (limit: number) => visualPublications(sql, rev, '100,101', limit);
  const read = (artifactId = 1) => publishedVisual(sql, '100', artifactId, rev, true);

  it('keeps scanning after a provider halt, with no charges or public model answers', async () => {
    await insertVideoPublication(sql, [artifact(1)]);
    const [p] = await tick(1);
    await enrollVisual(sql, p.id, 'frames', [b], null);
    expect(await claimVisual(sql, p.id, 'frames', b, 1)).toBeNull();
    await enrollVisual(sql, p.id, rev, [a], 1);
    expect(await claimVisual(sql, p.id, rev, a, 1)).toBe(1);
    await finishVisual(sql, a, 1, 'blocked', null, { reason: 'provider' });
    expect(await visualPublications(sql, 'frames', 'from:1', null)).toEqual([p]);
    const exposed = await publishedVisual(sql, '100', 1, rev, false);
    expect(exposed?.jobs).toEqual([]);
    expect(await finishScan(sql, b, { ...scan, revision: 'frames' })).toBe(true);
    expect(await scanCoverage(sql, 'frames', 'from:1')).toMatchObject({ complete: 1, pending: 0 });
    expect(await visualPublications(sql, 'frames', 'from:1', null)).toEqual([]);
  });

  it('reports approvals missed by a pinned batch and follows later backfills without opening paid work', async () => {
    const withdrawn = ['100:2'];
    await insertVideoPublication(sql, [
      artifact(1),
      artifact(2),
      { ...artifact(3), sourceRunId: '101' },
      { ...artifact(4), receiptVersion: 1, selectionArtifactId: null, sha256sumsSha256: null },
      { ...artifact(5), approval: '{"version":1}' },
      artifact(6),
    ]);
    await sql`DELETE FROM vgx_documents WHERE kind = 'index' AND artifact IN
      (SELECT id FROM vgx_artifacts WHERE artifact_id = 6)`;
    const discover = (scope: string) => visualPublications(sql, rev, scope, null, withdrawn);
    const [first] = await discover('100,101');
    await enrollVisual(sql, first.id, rev, [a], null);
    await finishScan(sql, a, scan);
    await insertVideoPublication(sql, [{ ...artifact(7), sourceRunId: '99' }]);
    expect(await scanCoverage(sql, rev, '100,101', withdrawn)).toMatchObject({
      publications: 2,
      outside_scope: 1,
      undiscovered: 1,
      complete: 1,
    });
    const bounded = await discover('from:100');
    expect(bounded.map((p) => p.artifactId)).toEqual([3]);
    const open = await discover('approved');
    expect(open.map((p) => p.artifactId).sort()).toEqual([3, 7]);
    for (const pub of open) await enrollVisual(sql, pub.id, rev, [a, b], null);
    await finishScan(sql, b, { ...scan, revision: 'old' });
    expect(await scanCoverage(sql, rev, 'approved', withdrawn)).toMatchObject({
      publications: 3,
      outside_scope: 0,
      undiscovered: 0,
      complete: 1,
      invalid: 1,
    });
    expect(await discover('approved')).toEqual([]);
    expect(() => visualPublications(sql, rev, 'approved', 5)).toThrow();
    expect(() => visualPublications(sql, rev, 'from:1', 5)).toThrow();
    expect(() => discover('')).toThrow();
  });

  it('counts only readable frame scans in total and named coverage', async () => {
    await insertVideoPublication(sql, [artifact(1)]);
    const [publication] = await visualPublications(sql, rev, 'approved', null);
    const results = [
      scan,
      { status: 'complete', revision: rev },
      { ...scan, checkedAt: 'not a date' },
      { ...scan, frameCount: 1025 },
      { ...scan, stillSpans: { count: 1, first: -1 } },
      { ...scan, brightnessAlternation: { count: 82, first: 0 } },
    ];
    const keys = results.map((_, i) => String(i).repeat(64));
    await enrollVisual(sql, publication.id, rev, keys, null);
    for (const [i, result] of results.entries()) await finishScan(sql, keys[i], result);
    const totals = await scanCoverage(sql, rev, 'approved');
    expect(totals).toMatchObject({ complete: 1, invalid: results.length - 1 });
    const [named] = await visualRunCoverage(sql, rev, null, ['100']);
    expect(named).toMatchObject({ completed: 1, enrolled: results.length });
  });

  it('keeps pending scans moving while admitting a fresh release into a full batch', async () => {
    await insertVideoPublication(sql, [artifact(1)]);
    const [prior] = await visualPublications(sql, rev, 'from:1', null);
    await enrollVisual(sql, prior.id, rev, [a], null);
    await insertVideoPublication(
      sql,
      Array.from({ length: 17 }, (_, i) => ({
        ...artifact(i + 2),
        sourceRunId: '101',
        publishedAt: `2026-12-${i + 10}`,
      })),
    );
    const batch = await visualPublications(sql, rev, 'from:1', null);
    expect(batch).toHaveLength(16);
    expect(batch[0].artifactId).toBe(18);
    expect(batch).toContainEqual(prior);
  });

  it('includes both named runs when one alone fills a batch', async () => {
    await insertVideoPublication(sql, [
      ...Array.from({ length: 16 }, (_, i) => artifact(i + 1)),
      { ...artifact(17), sourceRunId: '101' },
    ]);
    const batch = await visualPublications(sql, rev, '100,101', 2);
    expect(new Set(batch.map((p) => p.runId))).toEqual(new Set(['100', '101']));
    const coverage = await visualRunCoverage(sql, rev, null, ['100', '101', '102']);
    expect(coverage.map((row) => row.undiscovered)).toEqual([16, 1, 0]);
  });

  it('counts named-run enrollment and completion only through live v2 approval and index', async () => {
    await insertVideoPublication(sql, [artifact(1), { ...artifact(2), sourceRunId: '101' }]);
    const [first, second] = await visualPublications(sql, rev, '100,101', 5);
    const model = 'test-model';
    const result = { status: 'complete', revision: rev, model, items: [] };
    const coverage = () => visualRunCoverage(sql, rev, model, ['101', '100', '102', '101']);
    const empty = { undiscovered: 0, publications: 0, enrolled: 0, completed: 0 };
    await enrollVisual(sql, first.id, rev, [a, b], 5);
    await enrollVisual(sql, second.id, rev, [b, c], 5);
    expect(await coverage()).toEqual([
      { runId: '100', ...empty, publications: 1, enrolled: 2 },
      { runId: '101', ...empty, publications: 1, enrolled: 2 },
      { runId: '102', ...empty },
    ]);
    expect(await claimVisual(sql, first.id, rev, a, 5)).toBe(1);
    await finishVisual(sql, a, 1, 'complete', { ...result, revision: 'old' }, {});
    expect(await claimVisual(sql, second.id, rev, c, 5)).toBe(1);
    await finishVisual(sql, c, 1, 'complete', { ...result, status: 'pending' }, {});
    const incomplete = await coverage();
    expect(incomplete.map((row) => row.completed)).toEqual([0, 0, 0]);

    await sql`DELETE FROM vgx_documents WHERE artifact = ${second.id} AND kind = 'index'`;
    const missingIndex = await coverage();
    expect(missingIndex[1]).toEqual({ runId: '101', ...empty });
    await sql`INSERT INTO vgx_documents (artifact, kind, doc) VALUES (${second.id}, 'index', ${artifact(2).index}::text::json)`;
    expect(await claimVisual(sql, second.id, rev, b, 5)).toBe(1);
    await finishVisual(sql, b, 1, 'complete', result, {});
    await sql`UPDATE vgx_visual_jobs SET status = 'withdrawn' WHERE input_sha256 = ${c}`;
    expect(await enrollVisual(sql, first.id, rev, [a, b], 5)).toEqual([]);
    expect(await coverage()).toEqual([
      { runId: '100', ...empty, publications: 1, enrolled: 2, completed: 1 },
      { runId: '101', ...empty, publications: 1, enrolled: 1, completed: 1 },
      { runId: '102', ...empty },
    ]);
  });

  it('starts from the selected v2 approvals and exposes only the exact enrollment, without receipts', async () => {
    await insertVideoPublication(sql, [
      artifact(1),
      { ...artifact(2), sourceRunId: '101' },
      { ...artifact(3), sourceRunId: '99', publishedAt: '2026-12-31' },
      { ...artifact(4), receiptVersion: 1, selectionArtifactId: null, sha256sumsSha256: null },
    ]);
    const selected = await visualPublications(sql, rev, '100', 5);
    expect(selected.map((p) => p.artifactId)).toEqual([1]);
    const id = selected[0].id;
    expect(await read()).toBeNull();
    await enrollVisual(sql, id, rev, [a], 5);
    expect(await enrollVisual(sql, id, rev, [b], 5)).toEqual([]);
    expect(await claimVisual(sql, id, rev, b, 5)).toBeNull();
    expect(await claimVisual(sql, id, rev, a, 5)).toBe(1);
    const result = { items: [{ id: 'frame', verdict: 'uncertain', seconds: [] }] };
    await finishVisual(sql, a, 1, 'complete', result, { requestId: 'private-id' });
    expect(await read()).toEqual({
      publication: {
        id,
        runId: '100',
        artifactId: 1,
        mergeRunId: '900',
        manifestSha256: 'a'.repeat(64),
        sha256sumsSha256: 'b'.repeat(64),
      },
      approval: JSON.parse(artifact(1).approval),
      jobs: [{ input: a, status: 'complete', result }],
    });
    expect(await publishedVisual(sql, '101', 1, rev, true)).toBeNull();
    expect(await publishedVisual(sql, '100', 1, 'v2', true)).toBeNull();
    const [other] = await tick(5);
    expect(await enrollVisual(sql, other.id, rev, [], 5)).toEqual([]);
    expect(await tick(5)).toEqual([]);
    await sql`DELETE FROM vgx_documents WHERE artifact=${id} AND kind='approval'`;
    expect(await read()).toBeNull();
  });

  it('shares attempts across identical originals, withdrawals and revisions, even at the cap', async () => {
    await insertVideoPublication(sql, [artifact(1), artifact(2)]);
    const [first, second] = await tick(1);
    expect(await enrollVisual(sql, first.id, rev, [a, a], 1)).toEqual([a]);
    await enrollVisual(sql, second.id, rev, [a, b], 1);
    await sql`DELETE FROM vgx_documents WHERE artifact=${first.id} AND kind='approval'`;
    expect(await claimVisual(sql, first.id, rev, a, 1)).toBeNull();
    expect(await claimVisual(sql, second.id, rev, a, 1)).toBe(1);
    expect(await claimVisual(sql, second.id, rev, b, 2)).toBeNull();
    await sql`INSERT INTO vgx_documents (artifact,kind,doc) VALUES (${first.id},'approval',${artifact(1).approval}::text::json)`;
    expect(await claimVisual(sql, first.id, rev, a, 2)).toBeNull();
    expect(await claimVisual(sql, second.id, rev, b, 1)).toBeNull();
    expect((await read(2))!.jobs).toContainEqual({ input: b, status: 'paused', result: null });
    await sql`UPDATE vgx_visual_jobs SET status='withdrawn' WHERE input_sha256=${a}`;
    await finishVisual(sql, a, 1, 'complete', { late: true }, { requestId: 'withdrawn' });
    const [raw] = await sql`SELECT result,receipts FROM vgx_visual_jobs WHERE input_sha256=${a}`;
    expect(raw).toMatchObject({ result: null, receipts: [{ attempt: 1, requestId: 'withdrawn' }] });
    expect((await read())!.jobs).toEqual([]);
    expect(await enrollVisual(sql, first.id, 'v2', [c], 1)).toEqual([]);
    expect((await publishedVisual(sql, '100', 1, 'v2', true))!.jobs).toEqual([
      { input: c, status: 'paused', result: null },
    ]);
    expect(await claimVisual(sql, first.id, 'v2', c, 1)).toBeNull();
    expect(await tick(1)).toEqual([]);
    const resumed = await tick(2);
    expect(resumed.map((p) => p.id)).toEqual([second.id]);
    expect(await enrollVisual(sql, second.id, rev, [b, a], 2)).toEqual([b]);
    expect(await claimVisual(sql, second.id, rev, b, 2)).toBe(1);
    await finishVisual(sql, b, 1, 'blocked', null, { reason: 'provider' });
    expect(await claimVisual(sql, first.id, 'v2', c, 99)).toBeNull();
  });

  it('delays and limits retries, never retries unknown outcomes and charges nothing for bad media', async () => {
    await insertVideoPublication(sql, [artifact(1)]);
    const [p] = await tick(3);
    await enrollVisual(sql, p.id, rev, [a, b, c], 3);
    expect(await failVisualMedia(sql, c, true)).toBe(true);
    expect(await failVisualMedia(sql, c, true)).toBe(false);
    expect(await claimVisual(sql, p.id, rev, c, 3)).toBeNull();
    expect(await claimVisual(sql, p.id, rev, a, 3)).toBe(1);
    await finishVisual(sql, a, 1, 'pending', null, { requestId: 'first' });
    expect(await claimVisual(sql, p.id, rev, a, 3)).toBeNull();
    await sql`UPDATE vgx_visual_jobs SET updated_at=now()-interval '6 minutes' WHERE input_sha256=${a}`;
    expect(await claimVisual(sql, p.id, rev, a, 3)).toBe(2);
    await finishVisual(sql, a, 1, 'complete', { stale: true }, {});
    await finishVisual(sql, a, 2, 'pending', null, { requestId: 'second' });
    expect(await claimVisual(sql, p.id, rev, a, 3)).toBeNull();
    const [row] = await sql`SELECT receipts FROM vgx_visual_jobs WHERE input_sha256=${a}`;
    expect(row.receipts).toEqual([
      { attempt: 1, requestId: 'first' },
      { attempt: 2, requestId: 'second' },
    ]);
    expect(await claimVisual(sql, p.id, rev, b, 3)).toBe(1);
    await sql`UPDATE vgx_visual_jobs SET updated_at=now()-interval '11 minutes' WHERE input_sha256=${b}`;
    expect(await tick(4)).toEqual([]);
    await finishVisual(sql, b, 1, 'complete', { late: true }, { requestId: 'late' });
    expect(await claimVisual(sql, p.id, rev, b, 4)).toBeNull();
    const [expired] =
      await sql`SELECT status, result, receipts FROM vgx_visual_jobs WHERE input_sha256=${b}`;
    expect(expired).toMatchObject({
      status: 'blocked',
      result: null,
      receipts: [{ reason: 'expired' }, { attempt: 1, requestId: 'late' }],
    });
  });
});
