import type { DbClient } from '../connection';
import type { Sql } from '../etl/db-utils';

export interface VideoPublicationArtifact {
  sourceRunId: string;
  artifactId: number;
  artifactName: string;
  mergeRunId: string;
  /** Version 1 receipts predate merge selections: they name no selection and no SHA256SUMS hash. */
  receiptVersion: 1 | 2;
  selectionArtifactId: string | null;
  manifestSha256: string;
  sha256sumsSha256: string | null;
  mediaUrls: Record<string, string>;
  history: unknown;
  historyProjection: number;
  /** The JSON text of each document, stored as is. */
  index: string;
  approval: string;
  quality: string | null;
  publishedAt: string;
}

// A string bound as `text` and cast: postgres.js serializes a value bound as json itself, so a
// string bound that way would be stored as a json string.
const json = (value: unknown) => JSON.stringify(value);

export async function insertVideoPublication(
  sql: Sql,
  artifacts: VideoPublicationArtifact[],
): Promise<void> {
  await sql.begin(async (tx) => {
    for (const artifact of artifacts) {
      const [inserted] = await tx<{ id: string }[]>`
        INSERT INTO vgx_artifacts
          (source_run_id, artifact_id, artifact_name, merge_run_id, receipt_version,
           selection_artifact_id, manifest_sha256, sha256sums_sha256, media_urls, history,
           history_projection, published_at)
        VALUES
          (${artifact.sourceRunId}, ${artifact.artifactId}, ${artifact.artifactName},
           ${artifact.mergeRunId}, ${artifact.receiptVersion}, ${artifact.selectionArtifactId},
           ${artifact.manifestSha256}, ${artifact.sha256sumsSha256},
           ${json(artifact.mediaUrls)}::text::json, ${json(artifact.history)}::text::json,
           ${artifact.historyProjection}, ${artifact.publishedAt})
        ON CONFLICT (source_run_id, artifact_id) DO NOTHING
        RETURNING id
      `;
      let id = inserted?.id;
      if (id) {
        await tx`
          INSERT INTO vgx_documents (artifact, kind, doc) VALUES
            (${id}, 'index', ${artifact.index}::text::json),
            (${id}, 'approval', ${artifact.approval}::text::json)
        `;
      } else {
        const [stored] = await tx<{ id: string; same: boolean }[]>`
          SELECT a.id, d.doc::text = ${artifact.approval} AS same
          FROM vgx_artifacts a
          JOIN vgx_documents d ON d.artifact = a.id AND d.kind = 'approval'
          WHERE a.source_run_id = ${artifact.sourceRunId} AND a.artifact_id = ${artifact.artifactId}
        `;
        if (!stored.same)
          throw new Error(`Artifact ${artifact.artifactId} is stored with a different approval`);
        id = stored.id;
      }
      if (artifact.quality !== null)
        await tx`
          INSERT INTO vgx_documents (artifact, kind, doc)
          VALUES (${id}, 'quality', ${artifact.quality}::text::json)
          ON CONFLICT DO NOTHING
        `;
    }
  });
}

export type StoredVideoArtifact = Omit<
  VideoPublicationArtifact,
  'index' | 'approval' | 'quality' | 'publishedAt'
>;

/** The stored artifacts of source run `runId`, or of every run when it is null. */
export async function storedVideoArtifacts(
  sql: Sql,
  runId: string | null,
): Promise<StoredVideoArtifact[]> {
  const rows = await sql`
    SELECT source_run_id::text, artifact_id::text, artifact_name, merge_run_id::text,
      receipt_version, selection_artifact_id::text, manifest_sha256, sha256sums_sha256,
      media_urls, history, history_projection
    FROM vgx_artifacts
    WHERE ${runId}::bigint IS NULL OR source_run_id = ${runId}::bigint
    ORDER BY published_at, artifact_id
  `;
  return rows.map((row) => ({
    sourceRunId: row.source_run_id,
    artifactId: Number(row.artifact_id),
    artifactName: row.artifact_name,
    mergeRunId: row.merge_run_id,
    receiptVersion: row.receipt_version,
    selectionArtifactId: row.selection_artifact_id,
    manifestSha256: row.manifest_sha256,
    sha256sumsSha256: row.sha256sums_sha256,
    mediaUrls: row.media_urls,
    history: row.history,
    historyProjection: row.history_projection,
  }));
}

/** One stored artifact's documents as the JSON text they were written with. */
export async function storedVideoDocuments(
  sql: Sql,
  runId: string,
  artifactId: number,
): Promise<Record<'index' | 'approval' | 'quality', string | null>> {
  const rows = await sql<{ kind: string; doc: string }[]>`
    SELECT d.kind, d.doc::text AS doc
    FROM vgx_documents d JOIN vgx_artifacts a ON a.id = d.artifact
    WHERE a.source_run_id = ${runId} AND a.artifact_id = ${artifactId}
  `;
  const doc = (kind: string) => rows.find((row) => row.kind === kind)?.doc ?? null;
  return { index: doc('index'), approval: doc('approval'), quality: doc('quality') };
}

export interface VideoHistoryRow {
  id: string;
  history: unknown;
  historyProjection: number;
  publishedAt: string;
}

export async function videoHistoryRows(db: DbClient): Promise<VideoHistoryRow[]> {
  const rows = await db`
    SELECT id::text AS id, history, history_projection,
      to_char(published_at AT TIME ZONE 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS.MS"Z"') AS published
    FROM vgx_artifacts
    ORDER BY published_at DESC, artifact_id DESC
  `;
  return rows.map((row) => ({
    id: row.id as string,
    history: row.history,
    historyProjection: row.history_projection as number,
    publishedAt: row.published as string,
  }));
}

export async function videoIndexDocuments(
  db: DbClient,
  ids: string[],
): Promise<Map<string, unknown>> {
  const rows = await db`
    SELECT artifact::text AS id, doc FROM vgx_documents
    WHERE kind = 'index' AND artifact = ANY(${ids}::bigint[])
  `;
  return new Map(rows.map((row) => [row.id as string, row.doc]));
}

export async function videoPublishedDocuments(
  db: DbClient,
  runId: string,
  artifactId: string,
): Promise<{ index: unknown; quality: unknown } | null> {
  const rows = await db`
    SELECT d.kind, d.doc
    FROM vgx_documents d JOIN vgx_artifacts a ON a.id = d.artifact
    WHERE a.source_run_id = ${runId} AND a.artifact_id = ${artifactId}
      AND d.kind IN ('index', 'quality')
  `;
  const docs = new Map(rows.map((row) => [row.kind as string, row.doc]));
  return docs.has('index')
    ? { index: docs.get('index'), quality: docs.get('quality') ?? null }
    : null;
}
