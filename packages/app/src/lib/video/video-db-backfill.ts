import { isDeepStrictEqual } from 'node:util';
import type { DbClient } from '@semianalysisai/inferencex-db/connection';
import type { Sql } from '@semianalysisai/inferencex-db/etl/db-utils';
import {
  insertVideoPublication,
  storedVideoArtifacts,
  storedVideoDocuments,
  type JsonText,
  type StoredVideoArtifact,
  videoHistoryRows,
  type VideoHistoryRow,
  type VideoPublicationArtifact,
} from '@semianalysisai/inferencex-db/queries/videogenx';
import type { CIArtifact } from '@/components/video-benchmark/archive';
import type { VideoHistoryEntry } from '@/components/video-benchmark/history';
import type { VideoPoint } from '@/components/video-benchmark/metrics';
import { videoPoints } from '@/components/video-benchmark/points';
import { qualityFamily } from '@/components/video-benchmark/quality-family';
import { latestResultCells } from '@/components/video-benchmark/results';
import { indexColumns, indexMediaUrls } from './video-db-ingest';
import {
  projectIndex,
  publishedVideoHistory,
  storedIndexes,
  VIDEO_HISTORY_PROJECTION,
} from './video-history-store';
import {
  firstArtifactPage,
  inferenceXGithub,
  mergeSelection,
  runArtifacts,
  SELECTION,
  type SelectedArtifact,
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

/** Approved Blob History entries, oldest first; with `runId`, only that run's indexes are read. */
async function approvedEntries(runId?: string): Promise<BlobEntry[]> {
  let entries: VideoHistoryEntry[];
  let complete: boolean;
  if (runId === undefined) {
    const history = await publishedVideoHistory(1, Infinity);
    entries = history.page.entries;
    complete = history.complete;
  } else {
    const indexes = await storedIndexes();
    const projected = await Promise.all(
      indexes.filter((index) => index.runId === runId).map(projectIndex),
    );
    entries = projected.map(({ entry }) => entry);
    complete = projected.every((item) => item.complete);
  }
  if (!complete) throw new Error('A Blob index or approval receipt could not be read');
  return entries
    .filter((entry): entry is BlobEntry => entry.approved === true && entry.publishedAt !== null)
    .toReversed();
}

async function blobDocuments({ id, runId, artifact }: BlobEntry): Promise<Documents> {
  const [index, approval] = await Promise.all(
    [indexPath, approvalPath].map((path) => storedText(path(runId, artifact))),
  );
  if (index === null || approval === null) throw new Error(`${id}: Blob lost its index or receipt`);
  // Quality is stored under the family that scores the result's workload; other plans have none.
  const family = qualityFamily(JSON.parse(index));
  const quality = family && (await storedText(qualityPath(runId, artifact, family)));
  return { index, approval, quality };
}

function receiptColumns(approval: JsonText) {
  const { version, artifactName, mergeRunId, selected, sources }: VideoPublicationReceipt =
    JSON.parse(approval);
  if (mergeRunId === null) throw new Error(`${artifactName}: the receipt names no merge run`);
  if (version === 2 && selected)
    return {
      artifactName,
      mergeRunId,
      receiptVersion: 2,
      manifestSha256: selected.manifestSha256,
      sha256sumsSha256: selected.sha256sumsSha256,
    } as const;
  const observations = sources.filter((source) => source.kind === 'observation');
  if (version === 1 && observations.length === 1)
    return {
      artifactName,
      mergeRunId,
      receiptVersion: 1,
      manifestSha256: observations[0].sha256,
      sha256sumsSha256: null,
    } as const;
  throw new Error(
    `${artifactName}: receipt version ${version} has no selection or single observation source`,
  );
}

async function catalogOf(runId: string) {
  const catalog = await runArtifacts(runId, await firstArtifactPage(runId));
  if (!catalog) throw new Error(`Cannot list the CI artifacts of run ${runId}`);
  return catalog;
}

async function mergeSelections(runId: string, mergeRunId: string) {
  const signal = AbortSignal.timeout(300_000);
  const listing = await inferenceXGithub(
    `/actions/runs/${mergeRunId}/artifacts?name=${SELECTION}&per_page=100`,
    signal,
  );
  if (!listing.ok) throw new Error(`Merge run ${mergeRunId} artifacts unavailable`);
  const { artifacts }: { artifacts: CIArtifact[] } = await listing.json();
  if (artifacts.length === 100)
    throw new Error(`Merge run ${mergeRunId} fills a listing page of selections; more may follow`);
  const catalog = await catalogOf(runId);
  const selections = new Map<string, SelectedArtifact[]>();
  for (const { id } of artifacts.toSorted((a, b) => a.id - b.id)) {
    const selection = await mergeSelection(
      mergeRunId,
      String(id),
      runId,
      catalog,
      inferenceXGithub,
      signal,
    );
    if (selection) selections.set(String(id), selection.artifacts);
  }
  return selections;
}

const namesArtifact = (
  selected: SelectedArtifact[],
  artifactId: number,
  digests: { manifestSha256: string; sha256sumsSha256: string | null },
) =>
  selected.some(
    ({ artifact, manifestSha256, sha256sumsSha256 }) =>
      artifact.id === artifactId &&
      manifestSha256 === digests.manifestSha256 &&
      sha256sumsSha256 === digests.sha256sumsSha256,
  );

function findSelection(
  selections: Map<string, SelectedArtifact[]>,
  id: string,
  artifactId: number,
  digests: Pick<SelectedArtifact, 'manifestSha256' | 'sha256sumsSha256'>,
) {
  const candidates = [...selections]
    .filter(([, selected]) => namesArtifact(selected, artifactId, digests))
    .map(([selectionId]) => selectionId);
  if (candidates.length === 0)
    throw new Error(`${id}: no merge selection names it with its receipt digests`);
  // A rerun merge run uploads one selection per attempt, and nothing stored says which dispatched.
  if (candidates.length > 1)
    throw new Error(`${id}: selections ${candidates.join(', ')} all name it with its digests`);
  return candidates[0];
}

export async function backfillVideoPublications(sql: Sql, { write }: { write: boolean }) {
  const storedRows = await storedVideoArtifacts(sql);
  const stored = new Set(storedRows.map((row) => `${row.sourceRunId}.${row.artifactId}`));
  let present = 0;
  let inserted = 0;
  for (const [runId, entries] of Map.groupBy(await approvedEntries(), (entry) => entry.runId)) {
    console.log(`run ${runId}`);
    const selections = new Map<string, Map<string, SelectedArtifact[]>>();
    const selectionsOf = async (mergeRunId: string) => {
      if (!selections.has(mergeRunId))
        selections.set(mergeRunId, await mergeSelections(runId, mergeRunId));
      return selections.get(mergeRunId)!;
    };
    const missing: VideoPublicationArtifact[] = [];
    for (const entry of entries) {
      if (stored.has(entry.id)) {
        console.log(`  present ${entry.artifact.id} ${entry.artifact.name}`);
        present++;
        continue;
      }
      const documents = await blobDocuments(entry);
      const receipt = receiptColumns(documents.approval);
      const row = {
        sourceRunId: runId,
        artifactId: entry.artifact.id,
        ...indexColumns(JSON.parse(documents.index), entry.publishedAt),
        ...documents,
        publishedAt: entry.publishedAt,
      };
      missing.push(
        receipt.receiptVersion === 1
          ? { ...row, ...receipt, selectionArtifactId: null }
          : {
              ...row,
              ...receipt,
              selectionArtifactId: findSelection(
                await selectionsOf(receipt.mergeRunId),
                entry.id,
                entry.artifact.id,
                receipt,
              ),
            },
      );
    }
    const publications = Map.groupBy(
      missing,
      (row) => `${row.receiptVersion} ${row.mergeRunId} ${row.selectionArtifactId}`,
    );
    for (const rows of publications.values()) {
      for (const row of rows)
        console.log(
          `  insert ${row.artifactId} ${row.artifactName}: receipt v${row.receiptVersion}, merge run ${row.mergeRunId}, selection ${row.selectionArtifactId ?? 'none'}, published ${row.publishedAt}`,
        );
      const count = write
        ? await insertVideoPublication(sql, rows, { skipStored: true })
        : rows.length;
      if (count < rows.length)
        console.log(`  ${rows.length - count} stored meanwhile by the ingest, left untouched`);
      inserted += count;
    }
  }
  console.log(
    `${write ? 'Inserted' : 'Would insert'} ${inserted} artifacts; ${present} already stored`,
  );
  return inserted;
}

function historyWithoutPublishedAt(history: unknown) {
  // A JSON round trip drops undefined keys, as storing the row did; structuredClone keeps them.
  // oxlint-disable-next-line prefer-structured-clone
  const { publishedAt: _at, ...rest } = JSON.parse(JSON.stringify(history));
  return rest;
}

async function artifactMismatches(
  sql: Sql,
  entry: BlobEntry,
  row: StoredVideoArtifact,
  selectionOf: (row: StoredVideoArtifact) => Promise<SelectedArtifact[] | null>,
) {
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
  if (
    row.selectionArtifactId !== null &&
    !namesArtifact((await selectionOf(row)) ?? [], row.artifactId, row)
  )
    found.push(
      `selection ${row.selectionArtifactId} of merge run ${row.mergeRunId} does not name it with its digests`,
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
  if (!isDeepStrictEqual(historyWithoutPublishedAt(row.history), historyWithoutPublishedAt(entry)))
    found.push('history differs from the Blob History entry');
  return found;
}

/** Source runs in display order, each run's consecutive rows taken as one publication. */
const publicationRuns = (order: BlobEntry[]) =>
  order.map((entry) => entry.runId).filter((run, index, all) => run !== all[index - 1]);
/** Each cell's latest point, as the page selects it from entries newest first. */
const latestCells = (order: BlobEntry[]) =>
  latestResultCells(videoPoints([{ schemaVersion: 1, entries: order, nextPage: null }]));
const pointName = (point?: VideoPoint) =>
  point ? `${point.runId}.${point.artifactId} ${point.id}` : 'none';
const runName = (run?: string) => (run ? `run ${run}` : 'none');

/**
 * What the Postgres History order changes for readers, with Blob's entries in both orders: the
 * sequence of publications and each cell's latest point. Rows of one live publication share
 * `published_at`, so their order inside it counts only where two of them hold the same cell.
 */
function historyOrderMismatches(entries: BlobEntry[], rows: VideoHistoryRow[]) {
  const byId = new Map(entries.map((entry) => [entry.id, entry]));
  const database = rows.flatMap((row) => byId.get((row.history as VideoHistoryEntry).id) ?? []);
  const shared = new Set(database.map((entry) => entry.id));
  const blob = entries.filter((entry) => shared.has(entry.id)).toReversed();
  const mismatches: string[] = [];
  const [blobRuns, databaseRuns] = [publicationRuns(blob), publicationRuns(database)];
  const longer = blobRuns.length >= databaseRuns.length ? blobRuns : databaseRuns;
  const at = longer.findIndex((_, index) => blobRuns[index] !== databaseRuns[index]);
  if (at !== -1)
    mismatches.push(
      `Publication order differs at publication ${at + 1}: Blob shows ${runName(blobRuns[at])}, Postgres ${runName(databaseRuns[at])}`,
    );
  // A newer point at the same GPU count hides one whose server layout is unknown, so which cells
  // show can depend on order too: a point only one side shows counts, paired with the other
  // side's point in the same cell when there is one.
  const [blobCells, databaseCells] = [latestCells(blob), latestCells(database)];
  const blobNames = new Set(blobCells.map(pointName));
  const databaseNames = new Set(databaseCells.map(pointName));
  const unpaired = databaseCells.filter((point) => !blobNames.has(pointName(point)));
  for (const shown of blobCells.filter((point) => !databaseNames.has(pointName(point)))) {
    const rival = unpaired.find((point) => latestResultCells([point, shown]).length === 1);
    if (rival) unpaired.splice(unpaired.indexOf(rival), 1);
    mismatches.push(
      `Latest point of a cell differs: Blob shows ${pointName(shown)}, Postgres ${pointName(rival)}`,
    );
  }
  for (const rival of unpaired)
    mismatches.push(
      `Latest point of a cell differs: Blob shows none, Postgres ${pointName(rival)}`,
    );
  return mismatches;
}

export async function videoParityMismatches(sql: Sql, runId?: string) {
  const stored = await storedVideoArtifacts(sql, runId);
  const rows = new Map(stored.map((row) => [`${row.sourceRunId}.${row.artifactId}`, row]));
  const selections = new Map<string, SelectedArtifact[] | null>();
  const selectionOf = async (row: StoredVideoArtifact) => {
    const key = `${row.sourceRunId} ${row.mergeRunId} ${row.selectionArtifactId}`;
    if (!selections.has(key)) {
      const selection = await mergeSelection(
        row.mergeRunId,
        row.selectionArtifactId!,
        row.sourceRunId,
        await catalogOf(row.sourceRunId),
        inferenceXGithub,
        AbortSignal.timeout(300_000),
      );
      selections.set(key, selection?.artifacts ?? null);
    }
    return selections.get(key)!;
  };
  const entries = await approvedEntries(runId);
  const mismatches: string[] = [];
  for (const entry of entries) {
    const row = rows.get(entry.id);
    rows.delete(entry.id);
    const found = row
      ? await artifactMismatches(sql, entry, row, selectionOf)
      : ['approved in Blob, missing in Postgres'];
    mismatches.push(...found.map((line) => `${entry.id}: ${line}`));
  }
  for (const id of rows.keys()) mismatches.push(`${id}: in Postgres, not approved in Blob`);
  if (runId === undefined)
    mismatches.push(
      ...historyOrderMismatches(entries, await videoHistoryRows(sql as unknown as DbClient)),
    );
  return mismatches;
}
