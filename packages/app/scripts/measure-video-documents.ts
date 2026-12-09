// Measure the JSON documents a VideoGenX publication keeps in Vercel Blob: artifact indexes,
// approval receipts, quality attachments and rendition receipts, as a Markdown report. History
// snapshots are counted but never read, and media objects are not listed. Usage, with
// BLOB_READ_WRITE_TOKEN in the environment:
//   bun scripts/measure-video-documents.ts [--since 2026-12-01] > report.md
// Blob is reached only through `list`, the read functions imported below and GET on listed URLs,
// so the script has no way to write. The report names Blob pathnames only, never URLs.
import { resolve } from 'node:path';
import { pathToFileURL } from 'node:url';
import { parseArgs } from 'node:util';
import { list, type ListBlobResultBlob } from '@vercel/blob';

import type { CIArtifact } from '../src/components/video-benchmark/archive';
import { storedIndexes } from '../src/lib/video/video-history-store';
import { PREFIX, readStoredArtifact, readVideoPublication } from '../src/lib/video/video-storage';

export type DocumentKind = 'index' | 'approval' | 'quality' | 'rendition';
const KINDS: readonly DocumentKind[] = ['index', 'approval', 'quality', 'rendition'];
const FOLDERS = new Map<string, DocumentKind>([
  ['runs', 'index'],
  ['approvals', 'approval'],
  ['quality', 'quality'],
]);
const ARTIFACT = /^(?<run>[1-9]\d*)\/(?<name>[^/]+)_(?<artifact>[1-9]\d*)\.json$/u;
const OVERSIZED_BYTES = 10_000_000;

export type Classified =
  | { kind: 'history' }
  | { kind: 'other' }
  | { kind: 'rendition' }
  | { kind: Exclude<DocumentKind, 'rendition'>; key: string; runId: string; artifact: CIArtifact };

/**
 * The kind of a stored pathname, and for an artifact document its run, its artifact and the
 * `<run>/<name>_<id>` key that joins an index to its approval receipt and quality file.
 */
export function classify(pathname: string): Classified {
  if (!pathname.startsWith(`${PREFIX}/`)) return { kind: 'other' };
  const relative = pathname.slice(PREFIX.length + 1);
  if (relative.startsWith('runs/history/')) return { kind: 'history' };
  if (relative.startsWith('renditions/') && relative.endsWith('.json'))
    return { kind: 'rendition' };
  const slash = relative.indexOf('/');
  const kind = FOLDERS.get(relative.slice(0, slash));
  const match = ARTIFACT.exec(relative.slice(slash + 1))?.groups;
  if (!kind || !match) return { kind: 'other' };
  const { run, name, artifact } = match;
  return {
    kind,
    key: `${run}/${name}_${artifact}`,
    runId: run,
    artifact: { id: Number(artifact), name, expired: false, size_in_bytes: 0, stored: true },
  };
}

/** Count, total and nearest-rank min, median, p95 and max. */
export function distribution(sizes: readonly number[]) {
  const sorted = sizes.toSorted((a, b) => a - b);
  const rank = (p: number) => sorted[Math.max(0, Math.ceil(p * sorted.length) - 1)];
  return {
    count: sorted.length,
    min: sorted[0],
    median: rank(0.5),
    p95: rank(0.95),
    max: sorted.at(-1),
    total: sorted.reduce((sum, size) => sum + size, 0),
  };
}

const jsonBytes = (value: unknown) => Buffer.byteLength(JSON.stringify(value));

/**
 * The JSON byte size of each part of a document, largest first: its top-level keys, except that an
 * index's `sources` is split into each source's fields, and its `documents` and `texts` into one
 * part per bundle path, because the bundle documents are what a database row would hold.
 */
export function documentParts(document: unknown, kind: DocumentKind): [string, number][] {
  if (typeof document !== 'object' || document === null) return [];
  const parts: [string, number][] = [];
  for (const [key, value] of Object.entries(document)) {
    if (kind !== 'index' || key !== 'sources' || !Array.isArray(value)) {
      parts.push([key, jsonBytes(value)]);
      continue;
    }
    value.forEach((source: Record<string, unknown>, index) => {
      for (const [field, part] of Object.entries(source)) {
        if ((field === 'documents' || field === 'texts') && Array.isArray(part))
          for (const [path, body] of part as [string, unknown][])
            parts.push([`sources[${index}].${field}[${path}]`, jsonBytes(body)]);
        else parts.push([`sources[${index}].${field}`, jsonBytes(part)]);
      }
    });
  }
  return parts.toSorted((a, b) => b[1] - a[1]);
}

type Measured = { blob: ListBlobResultBlob } & Exclude<
  Classified,
  { kind: 'history' | 'other' }
> & {
    /** Bytes of the body as read; equals the listed size unless the body changed in between. */
    readBytes?: number;
    parts?: [string, number][];
    /** A receipt's `version`. */
    version?: unknown;
    /** For an index with a receipt: History's approval, or `error` when its read throws. */
    approved?: boolean | 'error';
  };

async function listAll(prefix: string) {
  const blobs: ListBlobResultBlob[] = [];
  let cursor: string | undefined;
  do {
    const page = await list({ prefix, cursor });
    blobs.push(...page.blobs);
    cursor = page.hasMore ? page.cursor : undefined;
  } while (cursor);
  return blobs;
}

/**
 * Read one document in full. An index with a receipt is approved the way History projects it:
 * `readStoredArtifact` checks the index's identity, then `readVideoPublication` checks the receipt.
 * A failure names the pathname only.
 */
async function read(document: Measured, receiptKeys: ReadonlySet<string | undefined>) {
  const { blob } = document;
  try {
    const response = await fetch(blob.url, { signal: AbortSignal.timeout(60_000) });
    if (!response.ok) throw new Error(`HTTP ${response.status}`);
    const body = await response.text();
    const parsed: unknown = JSON.parse(body);
    document.parts = documentParts(parsed, document.kind);
    document.readBytes = Buffer.byteLength(body);
    if (document.kind === 'approval') document.version = (parsed as { version?: unknown }).version;
  } catch (error) {
    // The cause is left off because a fetch error carries the Blob URL.
    // oxlint-disable-next-line preserve-caught-error
    throw new Error(`${blob.pathname}: ${error instanceof Error ? error.message : String(error)}`);
  }
  if (document.kind === 'index' && receiptKeys.has(document.key)) {
    const { runId, artifact } = document;
    document.approved = await readStoredArtifact(runId, { ...artifact, indexUrl: blob.url })
      .then((saved) => saved && readVideoPublication(runId, artifact, saved))
      .then(Boolean, () => 'error' as const);
  }
}

const shortPath = (pathname: string) => pathname.slice(PREFIX.length + 1);
const formatBytes = (bytes: number | undefined) =>
  bytes === undefined ? '-' : bytes.toLocaleString('en-US');
const megabytes = (bytes: number) => `${(bytes / 1_000_000).toFixed(2)} MB`;
const share = (part: number, whole: number) => `${((100 * part) / whole).toFixed(1)}%`;
const sum = (blobs: readonly ListBlobResultBlob[]) =>
  blobs.reduce((total, { size }) => total + size, 0);
const row = (cells: readonly unknown[]) => `| ${cells.join(' | ')} |`;
const keyOf = (document: Measured) => ('key' in document ? document.key : undefined);

/** History entries and approving receipts by UTC upload day, to match a count taken earlier. */
function uploadDays(entries: Measured[], approving: Measured[], since: Date) {
  const day = ({ blob }: Measured) =>
    blob.uploadedAt < since
      ? `before ${since.toISOString()}`
      : blob.uploadedAt.toISOString().slice(0, 10);
  const days = [...new Set([...entries, ...approving].map(day))].toSorted((a, b) =>
    a.startsWith('before') ? -1 : b.startsWith('before') ? 1 : a.localeCompare(b),
  );
  const on = (documents: Measured[], name: string) =>
    documents.filter((document) => day(document) === name).length;
  return [
    '',
    '| uploaded (UTC day) | History entries | approving receipts |',
    '|---|---:|---:|',
    ...days.map((name) => row([name, on(entries, name), on(approving, name)])),
  ];
}

function report(
  documents: Measured[],
  historyPaths: ReadonlySet<string>,
  snapshots: ListBlobResultBlob[],
  unknown: ListBlobResultBlob[],
  since?: Date,
) {
  const of = (kind: DocumentKind) => documents.filter((document) => document.kind === kind);
  const indexes = of('index');
  const receipts = of('approval');
  const quality = of('quality');
  const indexKeys = new Set(indexes.map(keyOf));
  const unindexed = (group: Measured[]) =>
    group.filter((document) => !indexKeys.has(keyOf(document))).length;
  const entries = indexes.filter(({ blob }) => historyPaths.has(blob.pathname));
  const approvedIndexes = entries.filter(({ approved }) => approved === true);
  const approvedKeys = new Set(approvedIndexes.map(keyOf));
  const approving = receipts.filter((document) => approvedKeys.has(keyOf(document)));
  const versions = Map.groupBy(receipts, ({ version }) => `v${String(version)}`);
  const blobs = documents.map(({ blob }) => blob);
  const fetched = documents.filter((document) => document.readBytes !== undefined);
  const mismatched = fetched.filter((document) => document.readBytes !== document.blob.size);
  const oversized = blobs.filter(({ size }) => size > OVERSIZED_BYTES);
  const largest = documents.toSorted((a, b) => b.blob.size - a.blob.size).slice(0, 10);

  // Each bundle path across every index: what a split into one row per bundle document would store.
  const byPath = new Map<string, number[]>();
  for (const { parts } of indexes)
    for (const [name, bytes] of parts ?? []) {
      const path = name.replace(/^sources\[\d+\]\./u, '');
      byPath.set(path, [...(byPath.get(path) ?? []), bytes]);
    }
  const paths = [...byPath]
    .map(([path, sizes]) => ({ path, ...distribution(sizes) }))
    .toSorted((a, b) => b.total - a.total)
    .slice(0, 15);

  const lines = [
    `Measured ${new Date().toISOString()} under prefix \`${PREFIX}/\`.`,
    '',
    '## Artifacts',
    '',
    `- Indexes: ${indexes.length}; History entries (as History lists them): ${entries.length}.`,
    `- Approval receipts: ${receipts.length}; by version: ${[...versions].map(([version, group]) => `${version} ${group.length}`).join(', ')}.`,
    `- History entries approved as History projects them: ${approvedIndexes.length}; v1 receipts among them: ${approving.filter(({ version }) => version === 1).length}; index or receipt checks that failed: ${indexes.filter(({ approved }) => approved === 'error').length}.`,
    `- Receipts without an index: ${unindexed(receipts)}. Quality files: ${quality.length}; without an index: ${unindexed(quality)}.`,
    `- History snapshots listed, not read: ${snapshots.length} (${formatBytes(sum(snapshots))} bytes). Other blobs under the listed folders: ${unknown.length}.`,
    ...(since ? uploadDays(entries, approving, since) : []),
    '',
    '## Sizes per kind (bytes, nearest rank)',
    '',
    '| kind | count | min | median | p95 | max | total |',
    '|---|---:|---:|---:|---:|---:|---:|',
    ...[
      ...KINDS.map((kind) => [kind, of(kind)] as const),
      ['approved index', approvedIndexes] as const,
    ].map(([name, group]) => {
      const stats = distribution(group.map(({ blob }) => blob.size));
      const sizes = [stats.min, stats.median, stats.p95, stats.max, stats.total];
      return row([name, stats.count, ...sizes.map(formatBytes)]);
    }),
    '',
    `Total: ${formatBytes(sum(blobs))} bytes (${megabytes(sum(blobs))}).`,
    `Read in full: ${fetched.length} documents; listed size differs from bytes read for ${mismatched.length}.`,
    '',
    `## Documents over ${megabytes(OVERSIZED_BYTES)}`,
    '',
    ...(oversized.length === 0
      ? ['None.']
      : oversized.map(
          ({ pathname, size }) => `- \`${shortPath(pathname)}\`: ${formatBytes(size)}`,
        )),
    '',
    '## The 10 largest documents and their largest parts',
    '',
    ...largest.flatMap((document) => [
      `- ${document.kind}${document.kind === 'index' && !approvedKeys.has(keyOf(document)) ? ' (not approved)' : ''} \`${shortPath(document.blob.pathname)}\`: ${formatBytes(document.blob.size)} bytes (${megabytes(document.blob.size)})`,
      ...(document.parts ?? [])
        .slice(0, 5)
        .map(
          ([name, bytes]) =>
            `  - \`${name}\`: ${formatBytes(bytes)} (${share(bytes, document.blob.size)})`,
        ),
    ]),
    '',
    '## Index parts across all indexes, by total (bytes)',
    '',
    '| part | sources | median | p95 | max | total |',
    '|---|---:|---:|---:|---:|---:|',
    ...paths.map((part) =>
      row([
        `\`${part.path}\``,
        part.count,
        ...[part.median, part.p95, part.max, part.total].map(formatBytes),
      ]),
    ),
  ];
  return `${lines.join('\n')}\n`;
}

async function main() {
  const { values } = parseArgs({ options: { since: { type: 'string' } } });
  const since = values.since ? new Date(values.since) : undefined;
  if (since && Number.isNaN(since.getTime())) throw new Error(`Invalid --since: ${values.since}`);
  if (!process.env.BLOB_READ_WRITE_TOKEN) throw new Error('BLOB_READ_WRITE_TOKEN is not set');
  const folders = ['runs/', 'approvals/', 'quality/', 'renditions/'];
  const [listings, history] = await Promise.all([
    Promise.all(folders.map((folder) => listAll(`${PREFIX}/${folder}`))),
    storedIndexes(),
  ]);
  const listed = listings.flat();
  const documents: Measured[] = [];
  const snapshots: ListBlobResultBlob[] = [];
  const unknown: ListBlobResultBlob[] = [];
  for (const blob of listed) {
    const classified = classify(blob.pathname);
    if (classified.kind === 'history') snapshots.push(blob);
    else if (classified.kind === 'other') unknown.push(blob);
    else documents.push({ blob, ...classified });
  }
  const receiptKeys = new Set(documents.filter(({ kind }) => kind === 'approval').map(keyOf));
  const toRead = documents.filter(({ kind }) => kind !== 'rendition');
  console.error(`listed ${listed.length} blobs; reading ${toRead.length} documents`);
  for (let start = 0; start < toRead.length; start += 8)
    await Promise.all(
      toRead.slice(start, start + 8).map((document) => read(document, receiptKeys)),
    );
  const historyPaths = new Set(history.map(({ pathname }) => pathname));
  process.stdout.write(report(documents, historyPaths, snapshots, unknown, since));
}

if (process.argv[1] && pathToFileURL(resolve(process.argv[1])).href === import.meta.url) {
  main().catch((error: unknown) => {
    console.error(error);
    process.exitCode = 1;
  });
}
