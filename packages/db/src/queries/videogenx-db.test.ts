import fs from 'node:fs';

import { PGlite } from '@electric-sql/pglite';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'bun:test';

import { pgliteDriverSql, type PgliteSql } from '../lib/test-pglite';
import {
  insertVideoPublication,
  videoHistoryRows,
  videoIndexDocuments,
  videoPublishedDocuments,
  type VideoPublicationArtifact,
} from './videogenx';

const MIGRATIONS = new URL('../../migrations-videogenx/', import.meta.url);

let db: PGlite;
let sql: PgliteSql;

beforeAll(async () => {
  db = await PGlite.create();
  for (const name of fs.readdirSync(MIGRATIONS).toSorted())
    await db.exec(fs.readFileSync(new URL(name, MIGRATIONS), 'utf8'));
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
  selectionArtifactId: '901',
  manifestSha256: 'a'.repeat(64),
  sha256sumsSha256: 'b'.repeat(64),
  mediaUrls: { 'clip.mp4': `https://media.test/${artifactId}.mp4` },
  history: { id: `100.${artifactId}`, error: JSONB_REJECTED_TEXT },
  historyProjection: 10,
  index: { storageVersion: 1, artifact: { id: artifactId }, log: JSONB_REJECTED_TEXT },
  approval: { version: 2, artifactId, mergeRunId },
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
    expect(first.rows[1].doc).toEqual(publication[0].index);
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

    const quality = { version: 1, pairs: [] };
    await insertVideoPublication(sql, [{ ...artifact(1), quality }, artifact(2)]);
    await insertVideoPublication(sql, [{ ...artifact(1), quality: { version: 1, pairs: [1] } }]);
    const { rows } = await documents();
    expect(rows.filter((row) => row.kind === 'quality')).toEqual([
      { artifact_id: 1, kind: 'quality', type: 'object', doc: quality },
    ]);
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

  it('reads History newest first with ISO times, and an artifact with its quality', async () => {
    await insertVideoPublication(sql, [artifact(1), { ...artifact(2), quality: { version: 1 } }]);
    await insertVideoPublication(sql, [{ ...artifact(3), sourceRunId: '101' }]);
    const rows = await videoHistoryRows(sql);
    expect(rows.map((row) => row.history)).toEqual([3, 2, 1].map((id) => artifact(id).history));
    const stored = await db.query<{ published_at: Date }>(
      'SELECT published_at FROM vgx_artifacts WHERE artifact_id = 3',
    );
    expect(rows[0].publishedAt).toBe(stored.rows[0].published_at.toISOString());

    const indexes = await videoIndexDocuments(sql, [rows[0].id, rows[2].id]);
    expect(indexes.get(rows[0].id)).toEqual(artifact(3).index);
    expect(indexes.size).toBe(2);
    expect(await videoPublishedDocuments(sql, '100', '2')).toEqual({
      index: artifact(2).index,
      quality: { version: 1 },
    });
    expect(await videoPublishedDocuments(sql, '101', '2')).toBeNull();
  });
});
