import { at, number, rows, type Json } from '@/components/video-benchmark/bundle';

/**
 * The Merge Ingest run and the selection artifact it uploaded to dispatch this publication. The App
 * approves an artifact that selection names. Both are null for a republish, which only republishes
 * an artifact that is already approved.
 */
export type VideoPublicationMerge =
  | { mergeRunId: string; selectionArtifactId: string }
  | { mergeRunId: null; selectionArtifactId: null };

export type VideoPublicationRequest = { runId: string; artifactId: string } & VideoPublicationMerge;

/** The artifact IDs of the whole merge selection, which the App returns with every merge receipt. */
function selectedArtifactIds(receipt: Json): string[] {
  const ids = rows(at(receipt, 'selectedArtifactIds'));
  if (ids.length === 0) throw new TypeError('The App named no selected artifact for a merge run');
  return ids.map(String);
}

/**
 * Publishes the H3 artifacts of one source run, and fails unless something was published. A merge
 * publication also fails when any artifact its selection names was not published by this call.
 */
export async function publishVideoResults({
  get,
  post,
  runId,
  merge,
  onStored,
}: {
  get: (query: string) => Promise<Json>;
  /** Answers null when the App holds no approval for the artifact and the merge run gives none. */
  post: (body: VideoPublicationRequest) => Promise<Json>;
  runId: string;
  merge: VideoPublicationMerge;
  /** `quality` counts the attached reference pairs; null when no trusted quality exists yet. */
  onStored: (
    run: string,
    artifact: string,
    sources: number,
    quality: number | 'failed' | null,
  ) => void;
}) {
  const data = await get(`?run=${runId}`);
  if (!Array.isArray(at(data, 'artifacts'))) throw new TypeError('Invalid video artifact catalog');
  const seen = new Set<string>();
  const failures: unknown[] = [];
  const published = new Set<string>();
  const selected = new Set<string>();
  for (const artifact of rows(at(data, 'artifacts'))) {
    const artifactId = String(at(artifact, 'id'));
    if (seen.has(artifactId) || at(artifact, 'expired') === true) continue;
    seen.add(artifactId);
    try {
      const receipt = await post({ runId, artifactId, ...merge });
      if (receipt === null) continue;
      if (merge.mergeRunId !== null)
        for (const id of selectedArtifactIds(receipt)) selected.add(id);
      published.add(artifactId);
      onStored(
        runId,
        artifactId,
        rows(at(receipt, 'sources')).length,
        at(receipt, 'quality') === 'failed' ? 'failed' : number(at(receipt, 'quality')),
      );
    } catch (error) {
      failures.push(error);
    }
  }
  if (seen.size === 0) throw new Error('No H3 artifact in the selected source run');
  if (failures.length > 0)
    throw new AggregateError(failures, `${failures.length} video publications failed`);
  if (published.size === 0) throw new Error('The App published no H3 artifact of the source run');
  const unpublished = [...selected].filter((id) => !published.has(id));
  if (unpublished.length > 0)
    throw new Error(`The App did not publish selected H3 artifact ${unpublished.join(', ')}`);
}
