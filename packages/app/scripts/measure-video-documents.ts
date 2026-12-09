// Usage, with BLOB_READ_WRITE_TOKEN set:
//   bun scripts/measure-video-documents.ts [--before 2026-12-01] > report.md
import { resolve } from 'node:path';
import { pathToFileURL } from 'node:url';
import { parseArgs } from 'node:util';
import { list, type ListBlobResultBlob } from '@vercel/blob';

import { VIDEO_HISTORY_PAGE_SIZE } from '../src/components/video-benchmark/history';
import type { StoredSource } from '../src/components/video-benchmark/stored';
import { publishedVideoHistory } from '../src/lib/video/video-history-store';
import { PREFIX } from '../src/lib/video/video-storage';

export function nearestRankSizes(sizes: number[]) {
  const sorted = sizes.toSorted((a, b) => a - b);
  const rank = (p: number) => sorted[Math.max(0, Math.ceil(p * sorted.length) - 1)];
  return { min: sorted[0], median: rank(0.5), p95: rank(0.95), max: sorted.at(-1) };
}

const total = (blobs: ListBlobResultBlob[]) => blobs.reduce((sum, { size }) => sum + size, 0);
const bytes = (n: number | undefined) => n?.toLocaleString('en-US') ?? '-';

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

async function main() {
  const { before } = parseArgs({ options: { before: { type: 'string' } } }).values;
  const [runs, receipts, quality] = await Promise.all(
    ['runs', 'approvals', 'quality'].map((folder) => listAll(`${PREFIX}/${folder}/`)),
  );
  const indexes = runs.filter(({ pathname }) => !pathname.startsWith(`${PREFIX}/runs/history/`));
  const { page, complete } = await publishedVideoHistory(
    1,
    Math.ceil(indexes.length / VIDEO_HISTORY_PAGE_SIZE),
  );
  const approved = new Set(page.entries.filter((entry) => entry.approved).map(({ id }) => id));
  const approvedIndexes = indexes.filter(({ pathname }) => {
    const id = /\/runs\/(?<run>\d+)\/.+_(?<artifact>\d+)\.json$/u.exec(pathname)?.groups;
    return approved.has(`${id?.run}.${id?.artifact}`);
  });
  const kinds = {
    index: indexes,
    'approved index': approvedIndexes,
    'approval receipt': receipts,
    'quality file': quality,
  };
  const documents = [...indexes, ...receipts, ...quality];
  const lines = [
    `History entries: ${page.entries.length}, approved ${approved.size}, every read complete: ${complete}.`,
  ];
  if (before) {
    const earlier = page.entries.filter(({ publishedAt }) => (publishedAt ?? '') < before);
    lines.push(
      `Published before ${before}: ${earlier.length} entries, ${earlier.filter((entry) => entry.approved).length} approved now.`,
    );
  }
  lines.push(
    '',
    '| kind | count | min | median | p95 | max | total |',
    '|---|---:|---:|---:|---:|---:|---:|',
    ...Object.entries(kinds).map(
      ([kind, blobs]) =>
        `| ${kind} | ${blobs.length} | ${[...Object.values(nearestRankSizes(blobs.map(({ size }) => size))), total(blobs)].map(bytes).join(' | ')} |`,
    ),
    '',
    `Total: ${bytes(total(documents))} bytes. Over 10 MB: ${documents.filter(({ size }) => size > 10_000_000).length}.`,
    '',
    '## The 10 largest documents and their largest parts',
    '',
  );
  for (const blob of documents.toSorted((a, b) => b.size - a.size).slice(0, 10)) {
    const response = await fetch(blob.url);
    if (!response.ok) throw new Error(`${blob.pathname}: HTTP ${response.status}`);
    const document: Record<string, unknown> = await response.json();
    const parts = Object.entries(document)
      .flatMap(([key, value]) =>
        key === 'sources' && indexes.includes(blob)
          ? (value as StoredSource[]).flatMap(({ documents: files, texts, ...rest }) => [
              ...files,
              ...texts,
              ...Object.entries(rest),
            ])
          : [[key, value] as const],
      )
      .map(([name, value]) => [name, Buffer.byteLength(JSON.stringify(value))] as const)
      .toSorted((a, b) => b[1] - a[1]);
    lines.push(
      `- \`${blob.pathname}\`${approvedIndexes.includes(blob) ? ' (approved)' : ''}: ${bytes(blob.size)}`,
      ...parts
        .slice(0, 5)
        .map(
          ([name, size]) =>
            `  - \`${name}\`: ${bytes(size)} (${((100 * size) / blob.size).toFixed(1)}%)`,
        ),
    );
  }
  console.log(lines.join('\n'));
}

if (process.argv[1] && pathToFileURL(resolve(process.argv[1])).href === import.meta.url)
  await main();
