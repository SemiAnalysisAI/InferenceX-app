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

/** Check the whole list before the first write. An empty input preserves whole-run publication. */
export function publicationArtifactIds(
  input: string | undefined,
  available: string[],
): Set<string> {
  const all = new Set(available);
  if (!input) return all;
  const requested = new Set(input.split(',').map((id) => id.trim()));
  for (const id of requested) {
    if (!/^[1-9]\d*$/u.test(id) || !all.has(id))
      throw new Error(`Invalid or unavailable source artifact ID: ${id}`);
  }
  return requested;
}

/**
 * Publishes the H3 artifacts of one source run, and fails unless something was published. A merge
 * publication also fails when any artifact its selection names was not published by this call.
 */
export async function publishVideoResults({
  get,
  post,
  runId,
  artifactIds,
  merge,
  onStored,
}: {
  get: (query: string) => Promise<Json>;
  /** Answers null when the App holds no approval for the artifact and the merge run gives none. */
  post: (body: VideoPublicationRequest) => Promise<Json>;
  runId: string;
  /** Optional source artifact IDs for a manual quality backfill in a mixed run. */
  artifactIds?: string;
  merge: VideoPublicationMerge;
  /** `quality` counts the attached reference pairs; null when no trusted quality exists yet. */
  onStored: (
    run: string,
    artifact: string,
    sources: number,
    quality: number | 'failed' | null,
  ) => void;
}) {
  if (artifactIds && (merge.mergeRunId !== null || !/^[1-9]\d*$/u.test(runId)))
    throw new Error('Source artifact IDs require a manual dispatch with a source run ID');
  const data = await get(`?run=${runId}`);
  if (!Array.isArray(at(data, 'artifacts'))) throw new TypeError('Invalid video artifact catalog');
  const available = rows(at(data, 'artifacts'))
    .filter((artifact) => at(artifact, 'expired') !== true)
    .map((artifact) => String(at(artifact, 'id')));
  const ids = publicationArtifactIds(artifactIds, available);
  if (ids.size === 0) throw new Error('No H3 artifact in the selected source run');
  const failures: unknown[] = [];
  const published = new Set<string>();
  const selected = new Set(artifactIds ? ids : []);
  for (const artifactId of ids) {
    try {
      const receipt = await post({ runId, artifactId, ...merge });
      if (receipt === null) continue;
      if (merge.mergeRunId !== null)
        for (const id of selectedArtifactIds(receipt)) selected.add(id);
      const quality = at(receipt, 'quality');
      const pairs = quality === 'failed' ? 'failed' : number(quality);
      onStored(runId, artifactId, rows(at(receipt, 'sources')).length, pairs);
      if (artifactIds && (typeof pairs !== 'number' || pairs <= 0))
        throw new Error(`No reference pairs attached to artifact ${artifactId}`);
      published.add(artifactId);
    } catch (error) {
      failures.push(error);
    }
  }
  if (failures.length > 0)
    throw new AggregateError(failures, `${failures.length} video publications failed`);
  if (published.size === 0) throw new Error('The App published no H3 artifact of the source run');
  const unpublished = [...selected].filter((id) => !published.has(id));
  if (unpublished.length > 0)
    throw new Error(`The App did not publish selected H3 artifact ${unpublished.join(', ')}`);
}
