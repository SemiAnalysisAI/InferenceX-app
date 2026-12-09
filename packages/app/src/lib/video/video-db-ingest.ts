import type { Sql } from '@semianalysisai/inferencex-db/etl/db-utils';
import {
  insertVideoPublication,
  type VideoPublicationArtifact,
} from '@semianalysisai/inferencex-db/queries/videogenx';
import { videoHistoryEntry } from '@/components/video-benchmark/history';
import type { StoredArtifact } from '@/components/video-benchmark/stored';
import { VIDEO_HISTORY_PROJECTION } from './video-history-store';
import {
  firstArtifactPage,
  inferenceXGithub,
  limitedZip,
  mergeSelection,
  runArtifacts,
  type SelectedArtifact,
} from './video-provenance';
import { qualityWithStoredReferences } from './video-quality';
import {
  publicationReceipt,
  storeObjectOnce,
  uploadedIndex,
  verifySelectedBundle,
} from './video-storage';

export const indexMediaUrls = (saved: StoredArtifact) =>
  Object.fromEntries(
    saved.sources[0].assets.flatMap(([path, { url }]) =>
      path.endsWith('.mp4') ? [[path, url]] : [],
    ),
  );

/** The columns a row derives from its stored index. */
export const indexColumns = (saved: StoredArtifact, publishedAt: string) => ({
  mediaUrls: indexMediaUrls(saved),
  history: { ...videoHistoryEntry(saved, publishedAt), approved: true },
  historyProjection: VIDEO_HISTORY_PROJECTION,
});

async function downloadVerifiedBundle(selected: SelectedArtifact, signal: AbortSignal) {
  const { artifact } = selected;
  const zip = await inferenceXGithub(`/actions/artifacts/${artifact.id}/zip`, signal);
  if (!zip.ok || !zip.body)
    throw new Error(`Artifact ${artifact.id} download failed (${zip.status})`);
  return verifySelectedBundle(artifact, await new Response(limitedZip(zip)).blob(), selected);
}

export async function ingestVideoPublication(
  sql: Sql,
  {
    runId,
    mergeRunId,
    selectionArtifactId,
  }: { runId: string; mergeRunId: string; selectionArtifactId: string },
  signal: AbortSignal,
): Promise<number> {
  const catalog = await runArtifacts(runId, await firstArtifactPage(runId));
  if (!catalog) throw new Error('Cannot list CI artifacts');
  const selection = await mergeSelection(
    mergeRunId,
    selectionArtifactId,
    runId,
    catalog,
    inferenceXGithub,
    signal,
  );
  if (!selection?.artifacts.length)
    throw new Error('Merge run does not authorize publishing this run');
  const publishedAt = selection.selectedAt;
  if (!publishedAt) throw new Error('Merge selection artifact has no creation time');
  for (const selected of selection.artifacts) await downloadVerifiedBundle(selected, signal);
  const artifacts: VideoPublicationArtifact[] = [];
  for (const selected of selection.artifacts) {
    const saved = await uploadedIndex(
      runId,
      selected.artifact,
      await downloadVerifiedBundle(selected, signal),
      (path, body, contentType) =>
        storeObjectOnce(path, () => Promise.resolve(body), contentType, signal),
    );
    const quality = await qualityWithStoredReferences(saved, inferenceXGithub, signal).catch(
      (error: unknown) => {
        console.warn(`Quality of artifact ${selected.artifact.id} not attached:`, error);
        return null;
      },
    );
    artifacts.push({
      sourceRunId: runId,
      artifactId: selected.artifact.id,
      artifactName: selected.artifact.name,
      mergeRunId,
      receiptVersion: 2,
      selectionArtifactId,
      manifestSha256: selected.manifestSha256,
      sha256sumsSha256: selected.sha256sumsSha256,
      ...indexColumns(saved, publishedAt),
      // The same JSON text Blob stores for each document.
      index: JSON.stringify(saved),
      approval: JSON.stringify(publicationReceipt(saved, mergeRunId, selected)),
      quality: quality && JSON.stringify(quality),
      publishedAt,
    });
  }
  await insertVideoPublication(sql, artifacts);
  return artifacts.length;
}
