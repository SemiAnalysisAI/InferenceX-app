import { getVideoGenXDb } from '@semianalysisai/inferencex-db/connection';
import {
  videoHistoryRows,
  videoIndexDocuments,
  videoPublishedDocuments,
  type VideoHistoryRow,
} from '@semianalysisai/inferencex-db/queries/videogenx';
import {
  VIDEO_HISTORY_PAGE_SIZE,
  videoHistoryEntry,
  type VideoHistoryEntry,
} from '@/components/video-benchmark/history';
import { latestOlderEntries } from '@/components/video-benchmark/points';
import {
  withQuality,
  type StoredArtifact,
  type StoredQuality,
} from '@/components/video-benchmark/stored';
import { VIDEO_HISTORY_PROJECTION, type PublishedVideoHistory } from './video-history-store';
import { servedIndex } from './video-storage';

// Neon caps one HTTP response at 64 MB and an index document reaches a few MB.
const INDEX_BATCH = 8;

/**
 * History from the VideoGenX database, paged like the Blob History. Every row is approved, so the
 * pages list only approved artifacts. A row projected by older code is projected again from its
 * stored index.
 */
export async function databaseVideoHistory(
  page: number,
  pages = 1,
): Promise<PublishedVideoHistory> {
  const db = getVideoGenXDb();
  const rows = await videoHistoryRows(db);
  const start = (page - 1) * VIDEO_HISTORY_PAGE_SIZE;
  const end = (page - 1 + pages) * VIDEO_HISTORY_PAGE_SIZE;
  // The first page also carries older entries that hold a deployment's latest cell.
  const read = page === 1 ? rows : rows.slice(start, end);
  const stale = read.filter((row) => row.historyProjection !== VIDEO_HISTORY_PROJECTION);
  const projected = new Map<string, unknown>();
  for (let first = 0; first < stale.length; first += INDEX_BATCH) {
    const batch = stale.slice(first, first + INDEX_BATCH);
    const indexes = await videoIndexDocuments(
      db,
      batch.map((row) => row.id),
    );
    for (const row of batch)
      projected.set(row.id, videoHistoryEntry(indexes.get(row.id) as StoredArtifact, null));
  }
  const entry = (row: VideoHistoryRow): VideoHistoryEntry => ({
    ...((projected.get(row.id) ?? row.history) as VideoHistoryEntry),
    publishedAt: row.publishedAt,
    approved: true,
  });
  const entries = rows.slice(start, end).map(entry);
  return {
    page: {
      schemaVersion: 1,
      entries: [
        ...entries,
        ...latestOlderEntries(entries, page === 1 ? rows.slice(end).map(entry) : []),
      ],
      nextPage: end < rows.length ? page + pages : null,
    },
    complete: true,
  };
}

/** The published artifact with its quality attachment, as `readPublishedArtifact` serves it. */
export async function databasePublishedArtifact(
  runId: string,
  artifactId: string,
): Promise<StoredArtifact | null> {
  const docs = await videoPublishedDocuments(getVideoGenXDb(), runId, artifactId);
  if (!docs) return null;
  const saved = servedIndex(docs.index as StoredArtifact, runId, Number(artifactId));
  return docs.quality ? withQuality(saved, docs.quality as StoredQuality) : saved;
}
