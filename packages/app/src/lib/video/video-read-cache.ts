import type { StoredArtifact } from '@/components/video-benchmark/stored';
import type { VisualClip } from '@/components/video-benchmark/visual-checks';
import { cachedQuery, videoCacheTag } from '@/lib/cache/api-cache';
import { databasePublishedArtifact, databaseVideoHistory } from './video-db-read';
import { publishedVideoHistory } from './video-history-store';
import {
  derivedMedia,
  readPublishedArtifact,
  storedArtifacts,
  videoStorageEnabled,
} from './video-storage';
import { withDerivedMedia, type DerivedMedia } from './video-renditions';

/**
 * Backstop for the publication purge. A read that started before a purge and finishes after it
 * stores a pre-publication result, which this bounds; Next serves the entry stale while it
 * refreshes, so no request waits on it.
 */
export const VIDEO_CACHE_REVALIDATE_SECONDS = 300;
/**
 * Renditions and posters are encoded after the publication purge, so their listing refreshes on
 * its own.
 */
export const RENDITION_LISTING_REVALIDATE_SECONDS = 60;
const videoReadsFromDatabase = () => process.env.VIDEOGENX_SOURCE === 'database';
/** Published History and artifacts have a source: the database under the flag, else Blob. */
export const publishedVideoReadable = () => videoReadsFromDatabase() || videoStorageEnabled();

/** A value the shared cache must not keep: an incomplete History read or absent media. */
class UnretainedError<T> extends Error {
  readonly value: T;
  constructor(value: T) {
    super('Unretained video read');
    this.name = 'UnretainedError';
    this.value = value;
  }
}

/**
 * Cache a read across requests and instances under the video tag. A value the
 * loader marks as not retainable is still returned, but the next call reads
 * storage again.
 */
function retained<T, Args extends unknown[]>(
  keyPrefix: string,
  load: (...args: Args) => Promise<{ value: T; retain: boolean }>,
): (...args: Args) => Promise<T> {
  const cached = cachedQuery(
    async (...args: Args): Promise<T> => {
      const { value, retain } = await load(...args);
      if (!retain) throw new UnretainedError(value);
      return value;
    },
    keyPrefix,
    { tag: videoCacheTag(), revalidate: VIDEO_CACHE_REVALIDATE_SECONDS },
  );
  return async (...args) => {
    try {
      return await cached(...args);
    } catch (error) {
      if (error instanceof UnretainedError) return error.value as T;
      throw error;
    }
  };
}

/**
 * The page with its completeness, so consumers can tell a degraded read from a complete one. The
 * key is versioned because the runtime cache outlives deploys and keys only on this prefix: bump
 * it whenever the cached value's shape changes.
 */
const cachedHistory = retained(
  'video:history:v4',
  async (database: boolean, page: number, pages: number) => {
    const value = await (database ? databaseVideoHistory : publishedVideoHistory)(page, pages);
    // A page past the end is empty for any number; keeping it would let requests grow the cache.
    return { value, retain: value.complete && (page === 1 || value.page.entries.length > 0) };
  },
);
export const cachedVideoHistory = (page: number, pages: number) =>
  cachedHistory(videoReadsFromDatabase(), page, pages);

const cachedStoredArtifact = retained(
  'video:artifact',
  async (database: boolean, runId: string, artifactId: string) => {
    if (database) {
      const value = await databasePublishedArtifact(runId, artifactId);
      return { value, retain: value !== null };
    }
    const saved = await storedArtifacts(runId);
    const artifact = saved.find((item) => String(item.id) === artifactId);
    if (!artifact) return { value: null as StoredArtifact | null, retain: false };
    const { saved: value, complete } = await readPublishedArtifact(runId, artifact);
    return { value, retain: value !== null && complete };
  },
);

// Entries, not the Map: the shared cache stores JSON. Each value is the derived media object of
// one original; v2 replaced the bare rendition URL, so entries cached under v1 are never read.
const cachedDerivedMediaListing = cachedQuery(
  async () => [...(await derivedMedia())],
  'video:renditions:v2',
  { tag: videoCacheTag(), revalidate: RENDITION_LISTING_REVALIDATE_SECONDS },
);

let stalledReads = 0;

type VisualRead = { status: 'available'; visual: VisualClip[] } | { status: 'unavailable' };

async function readVisual(saved: StoredArtifact): Promise<VisualRead> {
  // A timeout doesn't cancel the query. Keep other reads off the pool until it drains.
  if (stalledReads) return { status: 'unavailable' };
  const checks = import('./video-visual').then(({ withVisualChecks }) => withVisualChecks(saved));
  let timer: ReturnType<typeof setTimeout> | undefined;
  const timeout = new Promise<never>((_, reject) => {
    timer = setTimeout(() => {
      stalledReads++;
      const release = () => {
        stalledReads--;
      };
      void checks.then(release, release);
      reject(new Error('Frame scan read timed out'));
    }, 500);
  });
  try {
    const { visual } = await Promise.race([checks, timeout]);
    return { status: 'available', visual };
  } catch {
    console.warn('VideoGenX visual checks unavailable');
    return { status: 'unavailable' };
  } finally {
    clearTimeout(timer);
  }
}

export async function cachedPublishedVisual(runId: string, artifactId: string) {
  if (process.env.VGX_VISUAL_PUBLIC !== '1') return { status: 'absent' as const };
  const saved = await cachedStoredArtifact(videoReadsFromDatabase(), runId, artifactId);
  return saved ? readVisual(saved) : { status: 'absent' as const };
}

export async function cachedPublishedArtifact(runId: string, artifactId: string) {
  const [saved, media] = await Promise.all([
    cachedStoredArtifact(videoReadsFromDatabase(), runId, artifactId),
    // A missing listing only costs download size and posters; the sealed originals still play.
    cachedDerivedMediaListing().then(
      (entries) => new Map(entries),
      () => new Map<string, DerivedMedia>(),
    ),
  ]);
  if (!saved) return null;
  const published = withDerivedMedia(saved, media);
  if (process.env.VGX_VISUAL_PUBLIC !== '1') return published;
  const read = await readVisual(published);
  return read.status === 'available'
    ? { ...published, visual: read.visual }
    : { ...published, visual: [], visualUnavailable: true as const };
}
