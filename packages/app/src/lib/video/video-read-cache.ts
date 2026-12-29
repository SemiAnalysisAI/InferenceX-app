import { artifactClips, type ArtifactClips } from '@/components/video-benchmark/artifact-clips';
import type { StoredArtifact } from '@/components/video-benchmark/stored';
import type { FrameScans } from '@/components/video-benchmark/visual-checks';
import { cachedQuery, videoCacheTag } from '@/lib/cache/api-cache';
import { storedClips, VIDEO_CLIPS_PROJECTION } from './video-clips-store';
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
  // v4 could let a withdrawn result displace an older deployment from the first page.
  'video:history:v5',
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

export const cachedPublishedArtifact = (runId: string, artifactId: string) =>
  cachedStoredArtifact(videoReadsFromDatabase(), runId, artifactId);

const cachedStoredClips = retained(
  `video:clips:v${VIDEO_CLIPS_PROJECTION}`,
  async (runId: string, artifactId: string) => {
    const value = await storedClips(runId, artifactId);
    return { value, retain: value !== null };
  },
);

// Entries, not the Map: the shared cache stores JSON. Each value is the derived media object of
// one original; v2 replaced the bare rendition URL, so entries cached under v1 are never read.
const cachedDerivedMediaListing = cachedQuery(
  async () => [...(await derivedMedia())],
  'video:renditions:v2',
  { tag: videoCacheTag(), revalidate: RENDITION_LISTING_REVALIDATE_SECONDS },
);

export async function cachedPublishedClips(
  runId: string,
  artifactId: string,
): Promise<ArtifactClips | null> {
  const stored = videoReadsFromDatabase() ? null : await cachedStoredClips(runId, artifactId);
  if (stored) return stored;
  // The database holds no clips, and a new projection has none until its backfill.
  const [saved, media] = await Promise.all([
    cachedPublishedArtifact(runId, artifactId),
    // A missing listing only costs download size and posters; the sealed originals still play.
    cachedDerivedMediaListing().then(
      (entries) => new Map(entries),
      () => new Map<string, DerivedMedia>(),
    ),
  ]);
  return saved && artifactClips(withDerivedMedia(saved, media));
}

const SCAN_TIMEOUT_MS = 3000;
let stalledReads = 0;

/** Read on every request, because a scan can arrive after its clips or be withdrawn. */
export async function publishedScans(
  runId: string,
  artifactId: string,
): Promise<FrameScans | null> {
  if (process.env.VGX_VISUAL_PUBLIC !== '1') return null;
  const clips = await cachedPublishedClips(runId, artifactId);
  // A timeout doesn't cancel the query. Keep other reads off the pool until it drains.
  if (!clips || stalledReads) return null;
  const scans = import('./video-visual').then(({ frameScans }) => frameScans(clips));
  let timer: ReturnType<typeof setTimeout> | undefined;
  const timeout = new Promise<never>((_, reject) => {
    timer = setTimeout(() => {
      stalledReads++;
      const release = () => {
        stalledReads--;
      };
      void scans.then(release, release);
      reject(new Error('Frame scan read timed out'));
    }, SCAN_TIMEOUT_MS);
  });
  try {
    return await Promise.race([scans, timeout]);
  } catch {
    console.warn('VideoGenX visual checks unavailable');
    return null;
  } finally {
    clearTimeout(timer);
  }
}
