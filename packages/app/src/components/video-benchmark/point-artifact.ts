import { ApiRequestError } from '@/lib/api/api-request-error';
import { clipSide, type ArtifactClips } from './artifact-clips';
import type { VideoPoint } from './metrics';
import { publishedResultsSide, type ResultsClipSide } from './results-clips';
import type { StoredArtifact } from './stored';
import { scansBySlot, type FrameScans, type PointScans } from './visual-checks';

type ArtifactPoint = Pick<VideoPoint, 'runId' | 'artifactId' | 'preview'>;

/** Null when the artifact is not published, as for every preview point; throws when a read fails. */
async function read<T>(
  point: ArtifactPoint,
  format: 'published' | 'clips' | 'scans' | 'live',
  signal: AbortSignal,
): Promise<T | null> {
  if (point.preview) return null;
  const response = await fetch(
    `/api/video-runs?run=${encodeURIComponent(point.runId)}&artifact=${encodeURIComponent(String(point.artifactId))}&format=${format}`,
    { signal },
  );
  if (response.status === 204) return null;
  if (!response.ok)
    throw new ApiRequestError('Published artifact read failed', response.status, '/api/video-runs');
  return (await response.json()) as T;
}

/** An unstored named run has documents without media. */
const readLive = (
  point: ArtifactPoint,
  unofficialRun: string | null | undefined,
  signal: AbortSignal,
) => (point.runId === unofficialRun ? read<StoredArtifact>(point, 'live', signal) : null);

/** The stored documents of a point's artifact, or the live read of an unstored named run. */
export const readPointArtifact = async (
  point: ArtifactPoint,
  unofficialRun: string | null | undefined,
  signal: AbortSignal,
): Promise<StoredArtifact | null> =>
  (await read<StoredArtifact>(point, 'published', signal)) ??
  (await readLive(point, unofficialRun, signal));

/** The clips of a point, or those of an unstored named run built from its live read. */
export async function readPointSide(
  point: VideoPoint,
  unofficialRun: string | null | undefined,
  signal: AbortSignal,
): Promise<ResultsClipSide | null> {
  const clips = await read<ArtifactClips>(point, 'clips', signal);
  if (clips) return clipSide(clips, point);
  const live = await readLive(point, unofficialRun, signal);
  return live && publishedResultsSide(live, point);
}

/** The frame scans of a point's clips, by slot. */
export async function readPointScans(point: VideoPoint, signal: AbortSignal): Promise<PointScans> {
  return scansBySlot(await read<FrameScans>(point, 'scans', signal), point.id);
}
