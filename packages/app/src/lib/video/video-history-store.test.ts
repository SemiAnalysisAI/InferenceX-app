import { createHash } from 'node:crypto';
import { existsSync, readFileSync } from 'node:fs';
import { dirname, join, relative, resolve } from 'node:path';
import { afterEach, beforeEach, describe, expect, it, vi, mock } from 'bun:test';
import { mocked, stubEnv, unstubAllEnvs } from '@/test/helpers';
import { BlobNotFoundError, del, head, list, put, type HeadBlobResult } from '@vercel/blob';
import type { StoredArtifact } from '@/components/video-benchmark/stored';
import { VIDEO_HISTORY_MAX_PAGES } from '@/components/video-benchmark/history';
import { servingArtifact } from '../../../cypress/support/video-artifacts';
import { VIDEO_CLIPS_PROJECTION } from './video-clips-store';
import {
  publishedVideoHistory as publishedVideoHistoryRead,
  recordVideoHistory,
  VIDEO_HISTORY_PROJECTION,
} from './video-history-store';
import { approvalPath, approveVideoPublication, storedArtifacts } from './video-storage';

/** The served page; `complete` is asserted where retention matters. */
const publishedVideoHistory = async (page: number, pages = 1) => {
  const read = await publishedVideoHistoryRead(page, pages);
  return read.page;
};

// The factory cannot import the module it replaces, so the real exports are captured first.
const actual = { ...(await import('@vercel/blob')) };
mock.module('@vercel/blob', () => ({
  ...actual,
  list: vi.fn(),
  head: vi.fn(),
  put: vi.fn(),
  del: vi.fn(),
}));

const LIST_PAGE = 4;
const blobs = new Map<string, { url: string; uploadedAt: Date; body: string }>();
let clock = Date.UTC(2026, 8, 1);
let suffix = 0;
function save(pathname: string, body: string) {
  clock += 60_000;
  blobs.set(pathname, {
    url: `https://blob.test/${pathname}`,
    uploadedAt: new Date(clock),
    body,
  });
}
const indexPath = (saved: StoredArtifact) =>
  `h3-video-media/v1/runs/${saved.runId}/${saved.artifact.name}_${saved.artifact.id}.json`;
const ref = (saved: StoredArtifact) => ({
  id: saved.artifact.id,
  name: saved.artifact.name,
  expired: false,
  size_in_bytes: 0,
});
const snapshots = () => [...blobs.keys()].filter((path) => path.includes('/runs/history/'));
const newestRecords = () =>
  Object.keys(JSON.parse(blobs.get(snapshots().toSorted().at(-1)!)!.body)).toSorted();
const artifactReads = () =>
  mocked(fetch).mock.calls.filter(
    ([url]) => /\/runs\/\d+\//u.test(String(url)) && !String(url).includes('/approvals/'),
  ).length;

/** Approves as a merge run does, under the digests its selection names. */
const approve = (saved: StoredArtifact) =>
  approveVideoPublication(
    saved,
    '9',
    {
      manifestSha256: new Map(saved.sources[0].checksums).get('manifest.json')!,
      sha256sumsSha256: 'e'.repeat(64),
    },
    new AbortController().signal,
  );
/** Records a publication as the endpoint does, with the receipt it holds. */
const record = (saved: StoredArtifact) =>
  recordVideoHistory(saved, JSON.parse(blobs.get(approvalPath(saved.runId, ref(saved)))!.body));

/** Pauses the next Blob put or read whose path matches until `release`, so writers interleave. */
let holds: { match: RegExp; arrived: () => void; gate: Promise<void> }[] = [];
function hold(match: RegExp) {
  const arrived = Promise.withResolvers<void>();
  const gate = Promise.withResolvers<void>();
  holds.push({ match, arrived: arrived.resolve, gate: gate.promise });
  return { arrived: arrived.promise, release: gate.resolve };
}
async function pass(path: string) {
  const index = holds.findIndex((item) => item.match.test(path));
  if (index === -1) return;
  const [held] = holds.splice(index, 1);
  held.arrived();
  await held.gate;
}

async function publish(i: number, approved = true, hardware?: string, takes?: number) {
  const saved = servingArtifact(100 + i, 1000 + i, hardware, takes);
  save(indexPath(saved), JSON.stringify(saved));
  if (approved) await approve(saved);
  return saved;
}

/** The exact projection of every index, read with all History snapshots hidden. */
async function direct(page: number, pages = 1) {
  const hidden = snapshots().map((path) => [path, blobs.get(path)!] as const);
  for (const [path] of hidden) blobs.delete(path);
  const result = await publishedVideoHistory(page, pages);
  for (const [path, value] of hidden) blobs.set(path, value);
  return JSON.stringify(result);
}

function meta(pathname: string): HeadBlobResult {
  const { url, uploadedAt, body } = blobs.get(pathname)!;
  return {
    pathname,
    url,
    downloadUrl: `${url}?download=1`,
    size: body.length,
    uploadedAt,
    etag: 'synthetic',
    contentType: 'application/json',
    contentDisposition: 'inline',
    cacheControl: 'public',
  };
}

beforeEach(() => {
  stubEnv('BLOB_READ_WRITE_TOKEN', 'synthetic-test-token');
  blobs.clear();
  holds = [];
  mocked(list).mockImplementation((options) => {
    const all = [...blobs.keys()]
      .filter((path) => path.startsWith(options?.prefix ?? ''))
      .toSorted((a, b) => a.localeCompare(b));
    const start = Number(options?.cursor ?? 0);
    const more = start + LIST_PAGE < all.length;
    return Promise.resolve({
      blobs: all.slice(start, start + LIST_PAGE).map(meta),
      hasMore: more,
      cursor: more ? String(start + LIST_PAGE) : undefined,
    });
  });
  mocked(head).mockImplementation((pathname) =>
    blobs.has(pathname) ? Promise.resolve(meta(pathname)) : Promise.reject(new BlobNotFoundError()),
  );
  mocked(put).mockImplementation(async (pathname, body, options) => {
    await pass(pathname);
    const path = options?.addRandomSuffix
      ? pathname.replace(/\.json$/u, `-${String(suffix++).padStart(6, '0')}.json`)
      : pathname;
    if (blobs.has(path) && !options?.allowOverwrite) throw new Error('Blob already exists');
    save(path, String(body));
    const { contentType, contentDisposition, etag, url, downloadUrl } = meta(path);
    return { contentType, contentDisposition, etag, url, downloadUrl, pathname: path };
  });
  mocked(del).mockImplementation((urls) => {
    for (const url of [urls].flat()) blobs.delete(String(url).replace('https://blob.test/', ''));
    return Promise.resolve();
  });
  vi.spyOn(globalThis, 'fetch').mockImplementation(async (url) => {
    const path = String(url).replace('https://blob.test/', '');
    await pass(path);
    const value = blobs.get(path);
    return value ? new Response(value.body) : new Response('missing', { status: 404 });
  });
});
afterEach(() => {
  unstubAllEnvs();
  vi.restoreAllMocks();
});

describe('published video history', () => {
  it('marks a page with an unreadable index as incomplete so it is not retained', async () => {
    const saved = await publish(1, false);
    save(indexPath(servingArtifact(102, 1002)), 'not json');
    const { page, complete } = await publishedVideoHistoryRead(1);
    expect(page.entries.map((entry) => Boolean(entry.error))).toEqual([true, false]);
    expect(page.entries[1].runId).toBe(saved.runId);
    expect(complete).toBe(false);
  });

  it('keeps suffixed native matrix indexes discoverable and rejects a different run in the name', async () => {
    const name = `h3-results-10-2-${'a'.repeat(64)}`;
    const saved = { storageVersion: 1, runId: '10', artifact: { id: 20, name }, sources: [] };
    save(`h3-video-media/v1/runs/10/${name}_20.json`, JSON.stringify(saved));
    save(`h3-video-media/v1/runs/10/${name.replace('results-10', 'results-11')}_20.json`, '{}');
    const artifacts = await storedArtifacts('10');
    expect(artifacts.map((item) => item.name)).toEqual([name]);
    const history = await publishedVideoHistory(1);
    expect(history.entries.map((entry) => entry.artifact.name)).toEqual([name]);
    expect(put).not.toHaveBeenCalled();
  });

  it('keeps an older deployment on the dashboard when newer sources fill the first window', async () => {
    await publish(0, true, 'NVIDIA H100', 20);
    for (let i = 1; i < 50; i++) await publish(i, true, 'NVIDIA H200', 20);
    // A 12-clip rerun of the H100 deployment does not stand in for its 20-clip cell.
    await publish(50, true, 'NVIDIA H100', 12);
    const page = await publishedVideoHistory(1, VIDEO_HISTORY_MAX_PAGES);
    expect(page.nextPage).toBe(VIDEO_HISTORY_MAX_PAGES + 1);
    expect(page.entries.at(-1)?.runId).toBe('100');
  });

  it('lists every index page, orders by publication date, and reads only ten unapproved indexes', async () => {
    // An unreadable unapproved index past the window neither costs a read nor blocks retention.
    save(indexPath(servingArtifact(99, 999)), 'not json');
    for (let i = 0; i < 12; i++) await publish(i, false);
    mocked(fetch).mockClear();
    const { page, complete } = await publishedVideoHistoryRead(1);
    expect(complete).toBe(true);
    expect(page.entries.map((entry) => entry.runId)).toEqual([
      '111',
      '110',
      '109',
      '108',
      '107',
      '106',
      '105',
      '104',
      '103',
      '102',
    ]);
    expect(page.nextPage).toBe(2);
    expect(artifactReads()).toBe(10);
    expect(put).not.toHaveBeenCalled();
  });

  it('reads several pages in one call exactly as consecutive single pages', async () => {
    for (let i = 0; i < 30; i++) await publish(i, i % 3 !== 0);
    const single = await Promise.all([1, 2, 3].map((page) => publishedVideoHistory(page)));
    const joined = { entries: single.flatMap((page) => page.entries), nextPage: null };
    expect(await publishedVideoHistory(1, 5)).toEqual({ schemaVersion: 1, ...joined });
    expect(await publishedVideoHistory(1, 2)).toEqual({
      schemaVersion: 1,
      entries: [...single[0].entries, ...single[1].entries],
      nextPage: 3,
    });
    expect(await publishedVideoHistory(2, 2)).toEqual({
      schemaVersion: 1,
      entries: [...single[1].entries, ...single[2].entries],
      nextPage: null,
    });
  });
});

describe('recorded video history', () => {
  it('projects only drifted indexes directly and repairs them on the next record', async () => {
    const saved = await Promise.all([0, 1, 2, 3, 4].map((i) => publish(i, i !== 3)));
    await recordVideoHistory(null, null);
    save(indexPath(saved[2]), blobs.get(indexPath(saved[2]))!.body);
    blobs.delete(approvalPath(saved[0].runId, ref(saved[0])));
    await approve(saved[3]);
    const added = await publish(5);
    const expected = await direct(1);
    mocked(fetch).mockClear();
    expect(JSON.stringify(await publishedVideoHistory(1))).toBe(expected);
    expect(artifactReads()).toBe(4);
    expect(await record(added)).toEqual({ entries: 3, built: 1, skipped: 0 });
    expect(await recordVideoHistory(null, null)).toEqual({ entries: 6, built: 3, skipped: 0 });
    mocked(fetch).mockClear();
    expect(JSON.stringify(await publishedVideoHistory(1))).toBe(expected);
    expect(artifactReads()).toBe(0);
  });

  it('records only the published artifact, prunes deleted indexes and skips unchanged writes', async () => {
    const first = await publish(0);
    await recordVideoHistory(null, null);
    const added = await publish(1);
    const sibling = servingArtifact(Number(added.runId), added.artifact.id + 1);
    save(indexPath(sibling), JSON.stringify(sibling));
    mocked(fetch).mockClear();
    expect(await record(added)).toEqual({ entries: 2, built: 1, skipped: 0 });
    expect(artifactReads()).toBe(0);
    expect(await recordVideoHistory(null, null)).toEqual({ entries: 3, built: 1, skipped: 0 });
    const before = mocked(put).mock.calls.length;
    expect(await record(added)).toEqual({ entries: 3, built: 0, skipped: 0 });
    expect(await recordVideoHistory(null, null)).toEqual({ entries: 3, built: 0, skipped: 0 });
    expect(put).toHaveBeenCalledTimes(before);
    blobs.delete(indexPath(sibling));
    expect(await recordVideoHistory(null, null)).toEqual({ entries: 2, built: 0, skipped: 0 });
    const written = Object.keys(JSON.parse(String(mocked(put).mock.calls.at(-1)![1])));
    expect(written.toSorted()).toEqual([indexPath(added), indexPath(first)].toSorted());
  });

  it('keeps only the newest and previous snapshots and ignores other projections', async () => {
    const saved = await publish(0);
    save(
      `h3-video-media/v1/runs/history/v${VIDEO_HISTORY_PROJECTION + 1}/9999999999999.json`,
      '{}',
    );
    const expected = await direct(1);
    expect(JSON.stringify(await publishedVideoHistory(1))).toBe(expected);
    await recordVideoHistory(null, null);
    await publish(1);
    await recordVideoHistory(null, null);
    await publish(2);
    await recordVideoHistory(null, null);
    const kept = snapshots();
    expect(kept).toHaveLength(2);
    expect(kept.every((path) => path.includes(`/v${VIDEO_HISTORY_PROJECTION}/`))).toBe(true);
    mocked(fetch).mockClear();
    const history = await publishedVideoHistory(1);
    expect(history.entries.map((entry) => entry.runId)).toEqual(['102', '101', saved.runId]);
    expect(artifactReads()).toBe(0);
  });
});

describe('racing History writers', () => {
  it('keeps a publication recorded while a backfill that listed before it was still building', async () => {
    const backfilled = await publish(1);
    // The backfill lists, then is held while it reads the index it builds.
    const building = hold(new RegExp(`/runs/${backfilled.runId}/`, 'u'));
    const backfill = recordVideoHistory(null, null);
    await building.arrived;
    const published = await publish(2);
    await record(published);
    building.release();
    await backfill;
    expect(newestRecords()).toEqual([indexPath(backfilled), indexPath(published)].toSorted());
    mocked(fetch).mockClear();
    const page = await publishedVideoHistory(1);
    expect(page.entries.map((entry) => entry.runId)).toEqual([published.runId, backfilled.runId]);
    expect(artifactReads()).toBe(0);
  });

  it('records two publications whose snapshots are written at once', async () => {
    await publish(0);
    await recordVideoHistory(null, null);
    const first = await publish(1);
    const second = await publish(2);
    const firstPut = hold(/\/runs\/history\//u);
    const secondPut = hold(/\/runs\/history\//u);
    const writes = Promise.all([record(first), record(second)]);
    await Promise.all([firstPut.arrived, secondPut.arrived]);
    firstPut.release();
    secondPut.release();
    await writes;
    expect(newestRecords()).toEqual(
      [indexPath(servingArtifact(100, 1000)), indexPath(first), indexPath(second)].toSorted(),
    );
  });

  it('keeps the newer record of an index a racing writer recorded from an older listing', async () => {
    const rewritten = await publish(0);
    await recordVideoHistory(null, null);
    const published = await publish(1);
    // The publication lists, then is held at its read of the snapshot.
    const reading = hold(/\/runs\/history\//u);
    const held = record(published);
    await reading.arrived;
    // The index is uploaded again, and a backfill records both indexes from the new listing.
    save(indexPath(rewritten), blobs.get(indexPath(rewritten))!.body);
    await recordVideoHistory(null, null);
    reading.release();
    await held;
    const newest = JSON.parse(blobs.get(snapshots().toSorted().at(-1)!)!.body);
    expect(newest[indexPath(rewritten)].entry.publishedAt).toBe(
      blobs.get(indexPath(rewritten))!.uploadedAt.toISOString(),
    );
    mocked(fetch).mockClear();
    await publishedVideoHistory(1);
    expect(artifactReads()).toBe(0);
  });

  it('answers a publication whose listed snapshot another writer replaced and deleted', async () => {
    const original = await publish(0);
    await recordVideoHistory(null, null);
    const [base] = snapshots();
    const first = await publish(1);
    const second = await publish(2);
    // The second publication lists the base snapshot and is held at its read.
    const reading = hold(/\/runs\/history\//u);
    const held = record(second);
    await reading.arrived;
    await record(first);
    // A backfill lists both snapshots, writes a third and deletes the base.
    await recordVideoHistory(null, null);
    expect(blobs.has(base)).toBe(false);
    reading.release();
    await held;
    expect(newestRecords()).toEqual(
      [indexPath(original), indexPath(first), indexPath(second)].toSorted(),
    );
  });
});

const root = resolve(import.meta.dirname, '../..');
/** `files` and every source they load a value from. */
function sourcesOf(...files: string[]) {
  const seen = new Set<string>();
  // A statement that starts `import type` or `export type` is erased when its file is compiled,
  // so it loads nothing and cannot change an entry: the walk does not follow it. A statement
  // that imports any value is followed, `import { type A, b }` included.
  const visit = (file: string) => {
    if (seen.has(file)) return;
    seen.add(file);
    for (const match of readFileSync(file, 'utf8').matchAll(
      /(?<typeOnly>\b(?:import|export)\s+type\s+(?:\{[^}]*\}|\*(?:\s+as\s+[\w$]+)?|[\w$]+)\s+)?from '(?<spec>(?:\.{1,2}|@)\/[^']+)'/gu,
    )) {
      if (match.groups!.typeOnly) continue;
      const spec = match.groups!.spec;
      const base = spec.startsWith('@/') ? join(root, spec.slice(2)) : resolve(dirname(file), spec);
      const target = [`${base}.ts`, `${base}.tsx`, join(base, 'index.ts')].find(existsSync);
      if (target) visit(target);
    }
  };
  for (const file of files) visit(file);
  return seen;
}
function digestOf(files: Iterable<string>) {
  const hash = createHash('sha256');
  for (const file of [...files].toSorted())
    hash.update(relative(root, file)).update(readFileSync(file));
  return hash.digest('hex');
}

describe('projection versions', () => {
  const entrySources = sourcesOf(
    join(root, 'lib/video/video-history-store.ts'),
    // hardware.ts names native GPUs from the shared registry.
    resolve(root, '../../constants/src/gpu-keys.ts'),
  );

  // Snapshots store projected entries, and clips files are projected by many of the same sources.
  // When these change, bump VIDEO_HISTORY_PROJECTION if recorded entries could differ and
  // VIDEO_CLIPS_PROJECTION if stored clips could, then re-pin. Otherwise old files serve stale data.
  it('pins the sources that produce recorded entries', () => {
    const sources = digestOf(entrySources);
    expect({ projection: VIDEO_HISTORY_PROJECTION, sources }).toEqual({
      projection: 10,
      // Projection 9: reads stopped recomputing receipts and bind each receipt source to its stored
      // bundle, so approvals can differ from 8. Projection 10: a cell's energy and power need a
      // power document whose verdict is true, and entries no longer carry clipsGpuHour, so entries
      // recorded under 9 must be projected again.
      // Re-pinned after stored quality was keyed by the quality family of each result's workload
      // plan and, for Wan2.2, GPU generation; entries do not read quality, so they are unchanged.
      // Re-pinned after powerTrace samples gained their Unix time and per-GPU watts for the
      // telemetry view; entries keep only the sample count, so they are unchanged.
      // Re-pinned after a point gained the optional preview flag, which no recorded entry carries.
      // Re-pinned after video model and results modules gained PowerX copy; entries read neither.
      // Re-pinned after the LLM model registry gained Amazon Ergo; video entries do not read it.
      // Re-pinned after the hardware lists gained Ascend 950PR, a preview-only chip no entry names.
      // Trainium's vendor display name changed, but recorded entries do not store the vendor.
      // The native GPU token filter excludes jalapeno, so its label cannot change video entries.
      // Web previews are attached at read time and do not enter History snapshots.
      // The VR200 TDP changed, but recorded entries use hardware names, not rated watts.
      // SN50 joined the shared hardware registry; no video entry names it.
      // SN50 left the list of chips without results; recorded entries do not read that list.
      // Re-pinned after writes began merging every listed snapshot and retrying a raced write, which
      // leaves how entries are projected unchanged.
      // Re-pinned after the LLM model registry gained GLM-5.4; video entries do not read it.
      // Re-pinned after the LLM model registry gained MiniMax M4; video entries do not read it.
      // Re-pinned after storage gained the clips files' helpers; how entries are projected is
      // unchanged.
      // VR200 is new to video deployments. Existing snapshots and clips use other hardware.
      // Withdrawals apply only when reading results from the recorded entries.
      // Reference family selection affects the separate quality attachment, not History entries.
      // GB300 and RTX PRO 6000 joined the dashboard list, which only filters recorded entries.
      // GB200 and GB300 use a new quality attachment. History entries still omit quality.
      sources: '85d8ba7e041b78fd017b5886c52110d22c654cc1e544c2aa34e868073804bb94',
    });
  });

  it('pins the other sources that produce stored clips', () => {
    const clipSources = sourcesOf(join(root, 'components/video-benchmark/artifact-clips.ts'));
    const sources = digestOf([...clipSources].filter((file) => !entrySources.has(file)));
    expect({ projection: VIDEO_CLIPS_PROJECTION, sources }).toEqual({
      projection: 1,
      // Re-pinned after the view API's clip fields were added to results-clips.ts. Stored clips do
      // not contain them, so they are unchanged.
      // The writer still stores all clip sides, including those hidden from public views.
      sources: 'dfe251056c23ab3e840ca41880d554b1459fbe6b6c8c5d6236f7629a0893b271',
    });
  });
});
