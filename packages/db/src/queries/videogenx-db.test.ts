import fs from 'node:fs';

import { PGlite } from '@electric-sql/pglite';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'bun:test';

import { pgliteDriverSql, pgliteFromMigrations, type PgliteSql } from '../lib/test-pglite';
import {
  insertVideoPublication,
  storedVideoArtifacts,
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
  await db.exec('TRUNCATE vgx_artifacts CASCADE');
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
  it('stores one without a selection or SHA256SUMS hash, and lists rows by run', async () => {
    const v1 = {
      ...artifact(1),
      receiptVersion: 1,
      selectionArtifactId: null,
      sha256sumsSha256: null,
    } as const;
    await insertVideoPublication(sql, [v1, { ...artifact(2), sourceRunId: '101' }]);
    const { index: _index, approval: _approval, quality: _quality, publishedAt: _at, ...row } = v1;
    expect(await storedVideoArtifacts(sql, '100')).toEqual([row]);
    const all = await storedVideoArtifacts(sql, null);
    expect(all.map((stored) => stored.sourceRunId)).toEqual(['100', '101']);
  });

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
