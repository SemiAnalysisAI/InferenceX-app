import { list, put } from '@vercel/blob';
import type { CIArtifact } from '@/components/video-benchmark/archive';
import { artifactClips, type ArtifactClips } from '@/components/video-benchmark/artifact-clips';
import { listAll, storedIndexes } from './video-history-store';
import { withDerivedMedia } from './video-renditions';
import { derivedMedia, PREFIX, readPublishedArtifact } from './video-storage';

/** Bump when `artifactClips` can change, so files written by older code are ignored. */
export const VIDEO_CLIPS_PROJECTION = 1;
const CLIPS = `${PREFIX}/clips/v${VIDEO_CLIPS_PROJECTION}/`;
const BUILD_BATCH = 8;

interface PublishedIndex {
  runId: string;
  artifact: CIArtifact;
}
const clipsPrefix = (runId: string, artifactId: number | string) =>
  `${CLIPS}${runId}/${artifactId}/`;

/** The newest clips file of an artifact, or null before its first one. */
async function newestClips(runId: string, artifactId: number | string): Promise<string | null> {
  const { blobs } = await list({ prefix: clipsPrefix(runId, artifactId) });
  const [newest] = blobs.toSorted((a, b) => b.pathname.localeCompare(a.pathname));
  if (!newest) return null;
  const response = await fetch(newest.url, { signal: AbortSignal.timeout(30000) });
  if (!response.ok) throw new Error('Stored clips unavailable');
  return response.text();
}

export async function storedClips(
  runId: string,
  artifactId: string,
): Promise<ArtifactClips | null> {
  const clips = await newestClips(runId, artifactId);
  return clips === null ? null : (JSON.parse(clips) as ArtifactClips);
}

/**
 * Writes the clips of each stored artifact with its quality and web media, unless its newest file
 * already holds them. Returns what failed, by run and artifact.
 */
export async function recordClips(indexes: readonly PublishedIndex[]): Promise<string[]> {
  if (indexes.length === 0) return [];
  // Files are named by when their inputs were read, so a slower writer never replaces newer ones.
  const readAt = Date.now();
  const media = await derivedMedia();
  const failed: string[] = [];
  const write = async ({ runId, artifact }: PublishedIndex) => {
    const { saved, complete } = await readPublishedArtifact(runId, artifact);
    if (!saved || !complete) throw new Error('Published artifact unavailable');
    const clips = JSON.stringify(artifactClips(withDerivedMedia(saved, media)));
    if (clips === (await newestClips(runId, artifact.id))) return;
    await put(`${clipsPrefix(runId, artifact.id)}${readAt}.json`, clips, {
      access: 'public',
      addRandomSuffix: true,
      contentType: 'application/json',
      cacheControlMaxAge: 31536000,
    });
  };
  for (let start = 0; start < indexes.length; start += BUILD_BATCH)
    await Promise.all(
      indexes.slice(start, start + BUILD_BATCH).map((index) =>
        write(index).catch((error: unknown) => {
          failed.push(
            `run ${index.runId} artifact ${index.artifact.id}: ${error instanceof Error ? error.message : error}`,
          );
        }),
      ),
    );
  return failed;
}

/** Writes the clips of every stored artifact without a file, as after a projection change. */
export async function backfillClips() {
  const [indexes, files] = await Promise.all([storedIndexes(), listAll(CLIPS)]);
  const held = new Set(
    files.map(({ pathname }) => pathname.slice(0, pathname.lastIndexOf('/') + 1)),
  );
  const missing = indexes.filter(
    ({ runId, artifact }) => !held.has(clipsPrefix(runId, artifact.id)),
  );
  const failed = await recordClips(missing);
  for (const failure of failed) console.warn(`VideoGenX clips not stored for ${failure}`);
  return {
    artifacts: indexes.length,
    built: missing.length - failed.length,
    failed: failed.length,
  };
}
