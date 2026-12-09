import { isDeepStrictEqual } from 'node:util';
import type { Sql } from '@semianalysisai/inferencex-db/etl/db-utils';
import {
  insertVideoPublication,
  storedVideoArtifacts,
  storedVideoDocuments,
  type StoredVideoArtifact,
  type VideoPublicationArtifact,
} from '@semianalysisai/inferencex-db/queries/videogenx';
import type { CIArtifact } from '@/components/video-benchmark/archive';
import type { VideoHistoryEntry } from '@/components/video-benchmark/history';
import { indexColumns, indexMediaUrls } from './video-db-ingest';
import { publishedVideoHistory, VIDEO_HISTORY_PROJECTION } from './video-history-store';
import {
  firstArtifactPage,
  inferenceXGithub,
  mergeSelection,
  runArtifacts,
  SELECTION,
} from './video-provenance';
import {
  approvalPath,
  indexPath,
  qualityPath,
  storedText,
  type VideoPublicationReceipt,
} from './video-storage';

type BlobEntry = VideoHistoryEntry & { publishedAt: string };
type Documents = Pick<VideoPublicationArtifact, 'index' | 'approval' | 'quality'>;

/** Approved Blob History entries of source run `runId`, or of every run, oldest first. */
async function approvedEntries(runId: string | null): Promise<BlobEntry[]> {
  const { page, complete } = await publishedVideoHistory(1, Infinity);
  if (!complete) throw new Error('A Blob index or approval receipt could not be read');
  return page.entries
    .filter(
      (entry): entry is BlobEntry =>
        entry.approved === true &&
        entry.publishedAt !== null &&
        (runId === null || entry.runId === runId),
    )
    .toReversed();
}

async function blobDocuments({ id, runId, artifact }: BlobEntry): Promise<Documents> {
  const [index, approval, quality] = await Promise.all(
    [indexPath, approvalPath, qualityPath].map((path) => storedText(path(runId, artifact))),
  );
  if (index === null || approval === null) throw new Error(`${id}: Blob lost its index or receipt`);
  return { index, approval, quality };
}

/** The columns the approval receipt fixes. */
function receiptColumns(approval: string) {
  const { version, artifactName, mergeRunId, selected, sources }: VideoPublicationReceipt =
    JSON.parse(approval);
  if (mergeRunId === null) throw new Error(`${artifactName}: the receipt names no merge run`);
  if (version === 2 && selected)
    return { artifactName, mergeRunId, receiptVersion: 2, ...selected } as const;
  if (version === 1 && sources.length === 1 && sources[0].kind === 'observation')
    return {
      artifactName,
      mergeRunId,
      receiptVersion: 1,
      manifestSha256: sources[0].sha256,
      sha256sumsSha256: null,
    } as const;
  throw new Error(`${artifactName}: receipt version ${version} has no selection or observation`);
}

/**
 * The `video-publication-selection` artifact of `mergeRunId` that names every row's bundle with its
 * digests, checked as the ingest checks it. A version 2 receipt records the digests but not this id.
 */
async function selectionArtifactId(
  runId: string,
  mergeRunId: string,
  rows: VideoPublicationArtifact[],
) {
  const signal = AbortSignal.timeout(300_000);
  const listing = await inferenceXGithub(
    `/actions/runs/${mergeRunId}/artifacts?name=${SELECTION}&per_page=100`,
    signal,
  );
  if (!listing.ok) throw new Error(`Merge run ${mergeRunId} artifacts unavailable`);
  const { artifacts }: { artifacts: CIArtifact[] } = await listing.json();
  const catalog = await runArtifacts(runId, await firstArtifactPage(runId));
  if (!catalog) throw new Error(`Cannot list the CI artifacts of run ${runId}`);
  const matches: string[] = [];
  for (const { id } of artifacts) {
    const selection = await mergeSelection(
      mergeRunId,
      String(id),
      runId,
      catalog,
      inferenceXGithub,
      signal,
    );
    const names = (row: VideoPublicationArtifact) =>
      selection?.artifacts.some(
        ({ artifact, manifestSha256, sha256sumsSha256 }) =>
          artifact.id === row.artifactId &&
          manifestSha256 === row.manifestSha256 &&
          sha256sumsSha256 === row.sha256sumsSha256,
      );
    if (rows.every(names)) matches.push(String(id));
  }
  if (matches.length !== 1)
    throw new Error(`Merge run ${mergeRunId}: ${matches.length} selections name run ${runId}`);
  return matches[0];
}

/**
 * Copies each approved Blob artifact that Postgres lacks, with its documents' Blob text as is and
 * its index upload time as `published_at`, one transaction per publication. Stored artifacts,
 * including those the ingest wrote, are left untouched. Without `write` it only reads and prints.
 */
export async function backfillVideoPublications(sql: Sql, write: boolean, log = console.log) {
  const storedRows = await storedVideoArtifacts(sql, null);
  const stored = new Set(storedRows.map((row) => `${row.sourceRunId}.${row.artifactId}`));
  let present = 0;
  let inserted = 0;
  for (const [runId, entries] of Map.groupBy(await approvedEntries(null), (entry) => entry.runId)) {
    log(`run ${runId}`);
    const missing: VideoPublicationArtifact[] = [];
    for (const entry of entries) {
      if (stored.has(entry.id)) {
        log(`  present ${entry.artifact.id} ${entry.artifact.name}`);
        present++;
        continue;
      }
      const documents = await blobDocuments(entry);
      missing.push({
        sourceRunId: runId,
        artifactId: entry.artifact.id,
        ...receiptColumns(documents.approval),
        selectionArtifactId: null,
        ...indexColumns(JSON.parse(documents.index), entry.publishedAt),
        ...documents,
        publishedAt: entry.publishedAt,
      });
    }
    const publications = Map.groupBy(missing, (row) => `${row.receiptVersion} ${row.mergeRunId}`);
    for (const rows of publications.values()) {
      const { receiptVersion, mergeRunId } = rows[0];
      const selection =
        receiptVersion === 2 ? await selectionArtifactId(runId, mergeRunId, rows) : null;
      for (const row of rows) {
        row.selectionArtifactId = selection;
        log(
          `  insert ${row.artifactId} ${row.artifactName}: receipt v${receiptVersion}, merge run ` +
            `${mergeRunId}, selection ${selection ?? 'none'}, published ${row.publishedAt}`,
        );
      }
      if (write) await insertVideoPublication(sql, rows);
      inserted += rows.length;
    }
  }
  log(`${write ? 'Inserted' : 'Would insert'} ${inserted} artifacts; ${present} already stored`);
  return inserted;
}

/** History without `publishedAt`, which the ingest takes from the selection, as JSON stores it. */
function comparableHistory(history: unknown) {
  // A JSON round trip drops undefined keys, as storing the row did; structuredClone keeps them.
  // oxlint-disable-next-line prefer-structured-clone
  const { publishedAt: _at, ...rest } = JSON.parse(JSON.stringify(history));
  return rest;
}

async function artifactMismatches(sql: Sql, entry: BlobEntry, row: StoredVideoArtifact) {
  const [blob, stored] = await Promise.all([
    blobDocuments(entry),
    storedVideoDocuments(sql, row.sourceRunId, row.artifactId),
  ]);
  const found: string[] = [];
  const receipt = receiptColumns(blob.approval);
  for (const column of Object.keys(receipt) as (keyof typeof receipt)[])
    if (row[column] !== receipt[column])
      found.push(
        `${column} is ${String(row[column])}, the receipt says ${String(receipt[column])}`,
      );
  for (const kind of ['index', 'approval', 'quality'] as const) {
    const [expected, actual] = [blob[kind], stored[kind]];
    if (expected === actual) continue;
    if (expected === null || actual === null)
      found.push(`${kind} document only in ${expected === null ? 'Postgres' : 'Blob'}`);
    else
      found.push(
        `${kind} document differs${isDeepStrictEqual(JSON.parse(expected), JSON.parse(actual)) ? ' as text only' : ''}`,
      );
  }
  if (!isDeepStrictEqual(row.mediaUrls, indexMediaUrls(JSON.parse(blob.index))))
    found.push('media URLs differ from the index assets');
  if (row.historyProjection !== VIDEO_HISTORY_PROJECTION)
    found.push(`history projection ${row.historyProjection}, deployed ${VIDEO_HISTORY_PROJECTION}`);
  if (!isDeepStrictEqual(comparableHistory(row.history), comparableHistory(entry)))
    found.push('history differs from the Blob History entry');
  return found;
}

/**
 * One line per difference between the stored artifacts of run `runId` (or every run) and the
 * approved Blob artifacts: row set and receipt columns, documents, media URLs and History. Reads only.
 */
export async function videoParityMismatches(sql: Sql, runId: string | null) {
  const stored = await storedVideoArtifacts(sql, runId);
  const rows = new Map(stored.map((row) => [`${row.sourceRunId}.${row.artifactId}`, row]));
  const mismatches: string[] = [];
  for (const entry of await approvedEntries(runId)) {
    const row = rows.get(entry.id);
    rows.delete(entry.id);
    const found = row
      ? await artifactMismatches(sql, entry, row)
      : ['approved in Blob, missing in Postgres'];
    mismatches.push(...found.map((line) => `${entry.id}: ${line}`));
  }
  for (const id of rows.keys()) mismatches.push(`${id}: in Postgres, not approved in Blob`);
  return mismatches;
}
