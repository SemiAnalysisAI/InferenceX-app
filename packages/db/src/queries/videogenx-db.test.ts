import fs from 'node:fs';

import { PGlite } from '@electric-sql/pglite';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'bun:test';

import { pgliteDriverSql, type PgliteSql } from '../lib/test-pglite';
import { insertVideoPublication, type VideoPublicationArtifact } from './videogenx';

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

const artifact = (artifactId: number, mergeRunId = '900'): VideoPublicationArtifact => ({
  sourceRunId: '100',
  artifactId,
  artifactName: `h3-results-100-1-c${artifactId}`,
  mergeRunId,
  selectionArtifactId: '901',
  manifestSha256: 'a'.repeat(64),
  sha256sumsSha256: 'b'.repeat(64),
  mediaUrls: { 'clip.mp4': `https://media.test/${artifactId}.mp4` },
  history: { id: `100.${artifactId}`, error: 'stderr: \u0000' },
  historyProjection: 10,
  // Text Blob stores as is but jsonb rejects: a NUL character and a lone surrogate.
  index: { storageVersion: 1, artifact: { id: artifactId }, log: 'a\u0000b\uD800' },
  approval: { version: 2, artifactId, mergeRunId },
  quality: null,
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

    const quality = { version: 1, pairs: [] };
    await insertVideoPublication(sql, [{ ...artifact(1), quality }, artifact(2)]);
    await insertVideoPublication(sql, [{ ...artifact(1), quality: { version: 1, pairs: [1] } }]);
    const { rows } = await documents();
    expect(rows.filter((row) => row.kind === 'quality')).toEqual([
      { artifact_id: 1, kind: 'quality', type: 'object', doc: quality },
    ]);
    expect(rows.length).toBe(first.rows.length + 1);
    const summaries = await db.query('SELECT 1 FROM vgx_artifacts');
    expect(summaries.rows.length).toBe(2);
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
});
