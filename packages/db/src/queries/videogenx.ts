import type { Sql } from '../etl/db-utils';

export interface VideoPublicationArtifact {
  sourceRunId: string;
  artifactId: number;
  artifactName: string;
  mergeRunId: string;
  selectionArtifactId: string;
  manifestSha256: string;
  sha256sumsSha256: string;
  mediaUrls: Record<string, string>;
  history: unknown;
  historyProjection: number;
  index: unknown;
  approval: unknown;
  quality: unknown;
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
          (source_run_id, artifact_id, artifact_name, merge_run_id, selection_artifact_id,
           manifest_sha256, sha256sums_sha256, media_urls, history, history_projection,
           published_at)
        VALUES
          (${artifact.sourceRunId}, ${artifact.artifactId}, ${artifact.artifactName},
           ${artifact.mergeRunId}, ${artifact.selectionArtifactId}, ${artifact.manifestSha256},
           ${artifact.sha256sumsSha256}, ${json(artifact.mediaUrls)}::text::json,
           ${json(artifact.history)}::text::json, ${artifact.historyProjection},
           ${artifact.publishedAt})
        ON CONFLICT (source_run_id, artifact_id) DO NOTHING
        RETURNING id
      `;
      let id = inserted?.id;
      if (id) {
        await tx`
          INSERT INTO vgx_documents (artifact, kind, doc) VALUES
            (${id}, 'index', ${json(artifact.index)}::text::json),
            (${id}, 'approval', ${json(artifact.approval)}::text::json)
        `;
      } else {
        const [stored] = await tx<{ id: string; same: boolean }[]>`
          SELECT a.id, d.doc::text = ${json(artifact.approval)} AS same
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
          VALUES (${id}, 'quality', ${json(artifact.quality)}::text::json)
          ON CONFLICT DO NOTHING
        `;
    }
  });
}
