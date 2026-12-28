import { del, list, put, type ListBlobResultBlob } from '@vercel/blob';
import { videoArtifactIdentity } from '@/components/video-benchmark/artifact-identity';
import type { CIArtifact } from '@/components/video-benchmark/archive';
import {
  VIDEO_HISTORY_PAGE_SIZE,
  videoHistoryEntry,
  type VideoHistoryEntry,
  type VideoHistoryPage,
} from '@/components/video-benchmark/history';
import { latestOlderEntries } from '@/components/video-benchmark/points';
import type { StoredArtifact } from '@/components/video-benchmark/stored';
import {
  approvalPath,
  PREFIX,
  readStoredArtifact,
  readVideoPublication,
  videoStorageEnabled,
  type VideoPublicationReceipt,
} from './video-storage';

/** Bump when projected entries can change, so snapshots written by older code are ignored. */
export const VIDEO_HISTORY_PROJECTION = 10;
const BUILD_BATCH = 8;
const WRITE_ATTEMPTS = 3;
const HISTORY = `${PREFIX}/runs/history/`;
const SNAPSHOTS = `${HISTORY}v${VIDEO_HISTORY_PROJECTION}/`;
const INDEX =
  /^h3-video-media\/v1\/runs\/(?<run>[1-9]\d*)\/(?<name>[^/]+)_(?<artifact>[1-9]\d*)\.json$/u;

interface StoredIndex {
  pathname: string;
  runId: string;
  artifact: CIArtifact;
  publishedAt: string;
}
/** A projected entry with the upload time of the receipt it was verified against. */
interface HistoryRecord {
  receiptAt: string | null;
  entry: VideoHistoryEntry;
}

export async function listAll(prefix: string) {
  const blobs: ListBlobResultBlob[] = [];
  let cursor: string | undefined;
  do {
    const page = await list({ prefix, cursor });
    blobs.push(...page.blobs);
    cursor = page.hasMore ? page.cursor : undefined;
  } while (cursor);
  return blobs;
}

async function historyState() {
  const [runs, approvals] = await Promise.all([
    listAll(`${PREFIX}/runs/`),
    listAll(`${PREFIX}/approvals/`),
  ]);
  const indexes: StoredIndex[] = [];
  const snapshots: ListBlobResultBlob[] = [];
  let latest: ListBlobResultBlob | undefined;
  for (const blob of runs) {
    if (blob.pathname.startsWith(HISTORY)) {
      snapshots.push(blob);
      if (blob.pathname.startsWith(SNAPSHOTS) && (!latest || blob.pathname > latest.pathname))
        latest = blob;
      continue;
    }
    const match = INDEX.exec(blob.pathname)?.groups;
    if (!match || videoArtifactIdentity(match.name)?.run !== match.run) continue;
    indexes.push({
      pathname: blob.pathname,
      runId: match.run,
      publishedAt: blob.uploadedAt.toISOString(),
      artifact: {
        id: Number(match.artifact),
        name: match.name,
        expired: false,
        size_in_bytes: 0,
        stored: true,
        indexUrl: blob.url,
      },
    });
  }
  indexes.sort(
    (a, b) => b.publishedAt.localeCompare(a.publishedAt) || b.artifact.id - a.artifact.id,
  );
  const receipts = new Map(
    approvals.map((blob) => [blob.pathname, blob.uploadedAt.toISOString()] as const),
  );
  return { indexes, receipts, snapshots, latest };
}

/** Every stored artifact index, newest first. */
export async function storedIndexes(): Promise<StoredIndex[]> {
  const { indexes } = await historyState();
  return indexes;
}

/** The records of `snapshot`, or null once a writer that replaced it has deleted it. */
async function readRecords(snapshot: ListBlobResultBlob | undefined) {
  if (!snapshot) return new Map<string, HistoryRecord>();
  const response = await fetch(snapshot.url, { signal: AbortSignal.timeout(30000) });
  if (response.status === 404) return null;
  if (!response.ok) throw new Error('Video history snapshot unavailable');
  const records: Record<string, HistoryRecord> = await response.json();
  return new Map(Object.entries(records));
}

/** A record stays exact while its index and approval receipt are the blobs it was built from. */
function current(
  record: HistoryRecord | undefined,
  index: StoredIndex,
  receipts: ReadonlyMap<string, string>,
): record is HistoryRecord {
  return (
    record?.entry.publishedAt === index.publishedAt &&
    record.receiptAt === (receipts.get(approvalPath(index.runId, index.artifact)) ?? null)
  );
}

/** `complete` is false when the index or its approval receipt could not be read. */
export async function projectIndex({
  runId,
  artifact,
  publishedAt,
}: StoredIndex): Promise<{ entry: VideoHistoryEntry; complete: boolean }> {
  try {
    const saved = await readStoredArtifact(runId, artifact);
    if (!saved) throw new Error('Published artifact unavailable');
    let complete = true;
    const approved = await readVideoPublication(runId, artifact, saved)
      .then((receipt) => receipt !== null)
      .catch(() => {
        complete = false;
        return false;
      });
    return { entry: { ...videoHistoryEntry(saved, publishedAt), approved }, complete };
  } catch (error) {
    return {
      entry: {
        id: `${runId}.${artifact.id}`,
        runId,
        publishedAt,
        artifact,
        approved: false,
        sources: [],
        error: error instanceof Error ? error.message : String(error),
      },
      complete: false,
    };
  }
}

export interface PublishedVideoHistory {
  page: VideoHistoryPage;
  /** False when storage is off or an index or approval read failed, so the read must not be retained. */
  complete: boolean;
}

/**
 * Read `pages` History pages from `page` with one index listing and one snapshot read. Indexes the
 * snapshot does not cover are projected from their stored artifact. A read from the first page, the
 * dashboard's, also carries each older entry that holds a deployment's latest cell, after the
 * window. This path never writes.
 */
export async function publishedVideoHistory(
  page: number,
  pages = 1,
): Promise<PublishedVideoHistory> {
  if (!videoStorageEnabled())
    return { page: { schemaVersion: 1, entries: [], nextPage: null }, complete: false };
  const { indexes, receipts, latest } = await historyState();
  const records = (await readRecords(latest).catch(() => null)) ?? new Map<string, HistoryRecord>();
  const project = (slice: StoredIndex[]) =>
    Promise.all(
      slice.map((index) => {
        const record = records.get(index.pathname);
        return current(record, index, receipts)
          ? { entry: record.entry, complete: true }
          : projectIndex(index);
      }),
    );
  const end = (page - 1 + pages) * VIDEO_HISTORY_PAGE_SIZE;
  // Only an index with an approval receipt can hold a dashboard cell.
  const [projected, older] = await Promise.all([
    project(indexes.slice((page - 1) * VIDEO_HISTORY_PAGE_SIZE, end)),
    page === 1
      ? project(
          indexes
            .slice(end)
            .filter((index) => receipts.has(approvalPath(index.runId, index.artifact))),
        )
      : [],
  ]);
  const entries = projected.map(({ entry }) => entry);
  return {
    page: {
      schemaVersion: 1,
      entries: [
        ...entries,
        ...latestOlderEntries(
          entries,
          older.map(({ entry }) => entry),
        ),
      ],
      nextPage: end < indexes.length ? page + pages : null,
    },
    complete: [...projected, ...older].every(({ complete }) => complete),
  };
}

/**
 * Write a new History snapshot. Records still bound to their index and receipt are kept. `saved` is
 * projected from the published artifact in hand under `approval`, the receipt that publication
 * returned, and `null` backfills every index without a record. Indexes that cannot be projected
 * exactly stay out of the snapshot, so reads project them directly. A write that another writer
 * raced is repeated on the changed History.
 */
export async function recordVideoHistory(
  saved: StoredArtifact | null,
  approval: VideoPublicationReceipt | null,
) {
  for (let attempt = 0; attempt < WRITE_ATTEMPTS; attempt += 1) {
    const result = await writeSnapshot(saved, approval);
    if (result) return result;
  }
  throw new Error('Video history changed during every write attempt');
}

/**
 * One snapshot write, or null when another writer changed History meanwhile. That writer deleted a
 * snapshot this one listed, or put one this one did not list whose records differ from these.
 */
async function writeSnapshot(
  saved: StoredArtifact | null,
  approval: VideoPublicationReceipt | null,
) {
  const { indexes, receipts, snapshots, latest } = await historyState();
  // Racing writers can leave the newest snapshot without an older one's records, so all are read.
  const listed = snapshots
    .filter((blob) => blob.pathname.startsWith(SNAPSHOTS))
    .toSorted((a, b) => b.pathname.localeCompare(a.pathname));
  const previous = await Promise.all(listed.map(readRecords));
  if (!previous.every((held) => held !== null)) return null;
  const records: Record<string, HistoryRecord> = {};
  const pending: StoredIndex[] = [];
  let fromNewest = 0;
  for (const index of indexes) {
    const holder = previous.find((held) => current(held.get(index.pathname), index, receipts));
    if (holder) {
      records[index.pathname] = holder.get(index.pathname)!;
      if (holder === previous[0]) fromNewest += 1;
    } else if (!saved || (saved.runId === index.runId && saved.artifact.id === index.artifact.id))
      pending.push(index);
  }
  const kept = Object.keys(records).length;
  for (let start = 0; start < pending.length; start += BUILD_BATCH) {
    await Promise.allSettled(
      pending.slice(start, start + BUILD_BATCH).map(async (index) => {
        const source = saved ?? (await readStoredArtifact(index.runId, index.artifact));
        if (!source) throw new Error('Published artifact unavailable');
        const receiptAt = receipts.get(approvalPath(index.runId, index.artifact)) ?? null;
        const receipt =
          approval ??
          (receiptAt === null
            ? null
            : await readVideoPublication(index.runId, index.artifact, source));
        if (receiptAt !== null && !receipt) throw new Error('Approval receipt unavailable');
        records[index.pathname] = {
          receiptAt,
          entry: { ...videoHistoryEntry(source, index.publishedAt), approved: receipt !== null },
        };
      }),
    );
  }
  const paths = Object.keys(records);
  const entries = paths.length;
  const result = { entries, built: entries - kept, skipped: pending.length - (entries - kept) };
  if (entries === fromNewest && fromNewest === (previous[0]?.size ?? 0)) return result;
  const written = await put(`${SNAPSHOTS}${Date.now()}.json`, JSON.stringify(records), {
    access: 'public',
    addRandomSuffix: true,
    contentType: 'application/json',
    cacheControlMaxAge: 31536000,
  });
  // Readers use the newest snapshot, so a racing writer's records and these must meet in one.
  const known = new Set(listed.map((blob) => blob.pathname));
  for (const blob of await listAll(SNAPSHOTS)) {
    if (blob.pathname === written.pathname || known.has(blob.pathname)) continue;
    const other = await readRecords(blob);
    if (
      other?.size !== entries ||
      paths.some((path) => {
        const theirs = other.get(path);
        return (
          theirs?.receiptAt !== records[path].receiptAt ||
          theirs.entry.publishedAt !== records[path].entry.publishedAt
        );
      })
    )
      return null;
  }
  // Keep the snapshot a concurrent reader may have just listed. Each one kept costs writes a read.
  const obsolete = snapshots.filter((blob) => blob !== latest).map((blob) => blob.url);
  if (obsolete.length > 0) await del(obsolete);
  return result;
}
