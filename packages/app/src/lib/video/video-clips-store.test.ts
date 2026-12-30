import { afterEach, beforeEach, describe, expect, it, vi, mock } from 'bun:test';
import { mocked, stubEnv, unstubAllEnvs } from '@/test/helpers';
import { BlobNotFoundError, head, list, put, type HeadBlobResult } from '@vercel/blob';
import { referenceQualityFixture } from '@/components/video-benchmark/reference-quality.fixture';
import { verifiedQuality } from '@/components/video-benchmark/reference-quality';
import {
  backfillClips,
  recordClips,
  storedClips,
  VIDEO_CLIPS_PROJECTION,
} from './video-clips-store';
import { derivedReceiptPath, indexPath, qualityPath } from './video-storage';
import { RENDITION_PROFILE } from './video-renditions';

const actual = { ...(await import('@vercel/blob')) };
mock.module('@vercel/blob', () => ({ ...actual, list: vi.fn(), head: vi.fn(), put: vi.fn() }));

const blobs = new Map<string, string>();
/** Blob listings wait here while set, so a second writer can finish first. */
let listing: Promise<void> | null = null;
let suffix = 0;
const meta = (pathname: string): HeadBlobResult => ({
  pathname,
  url: `https://blob.test/${pathname}`,
  downloadUrl: `https://blob.test/${pathname}?download=1`,
  size: blobs.get(pathname)!.length,
  uploadedAt: new Date(0),
  etag: 'synthetic',
  contentType: 'application/json',
  contentDisposition: 'inline',
  cacheControl: 'public',
});
const files = () => [...blobs.keys()].filter((path) => path.includes('/clips/'));

const SOURCE = 'e11'.padEnd(64, '0');
/** A stored artifact with one playable clip, whose original has the SHA256 `SOURCE`. */
function publish(runId: number) {
  const f = referenceQualityFixture(4, String(runId), runId + 1000);
  const path = f.attachment.pairs[0].candidate.media_path;
  const url = `https://blob.test/h3-video-media/v1/objects/${SOURCE}/clip.mp4`;
  f.stored.sources[0].assets = [[path, { url, downloadUrl: url }]];
  const { artifact } = f.stored;
  blobs.set(indexPath(f.stored.runId, artifact), JSON.stringify(f.stored));
  return { ...f, index: { runId: f.stored.runId, artifact } };
}
type Published = ReturnType<typeof publish>;
const score = ({ stored, attachment, descriptor }: Published) =>
  blobs.set(
    qualityPath(stored.runId, stored.artifact, 'h3-quality'),
    JSON.stringify({
      version: 1,
      runId: stored.runId,
      artifactId: stored.artifact.id,
      source: { artifactId: 1, name: 'h3-quality-1-1', workflowRunId: 1 },
      ...verifiedQuality(attachment, descriptor, stored, '9'.repeat(64)),
    }),
  );
const encode = (output: string) =>
  blobs.set(derivedReceiptPath(RENDITION_PROFILE, SOURCE, output.repeat(64)), '{}');
/** The PSNR and the web rendition of the one clip a reader gets. */
async function read({ stored: { runId, artifact } }: Published) {
  const clips = await storedClips(runId, String(artifact.id));
  const [side] = Object.values(clips?.sides ?? {});
  return side && [side.quality[0]?.[1].psnrDb, side.media[0][1].previewUrl?.split('/').at(-2)];
}

beforeEach(() => {
  stubEnv('BLOB_READ_WRITE_TOKEN', 'synthetic-test-token');
  blobs.clear();
  listing = null;
  mocked(list).mockImplementation(async (options) => {
    const held = listing;
    if (options?.prefix?.includes('/renditions/')) await held;
    return {
      blobs: [...blobs.keys()].filter((path) => path.startsWith(options!.prefix!)).map(meta),
      hasMore: false,
    };
  });
  mocked(head).mockImplementation((pathname) =>
    blobs.has(pathname) ? Promise.resolve(meta(pathname)) : Promise.reject(new BlobNotFoundError()),
  );
  mocked(put).mockImplementation((pathname, body) => {
    const path = pathname.replace(/\.json$/u, `-${suffix++}.json`);
    blobs.set(path, String(body));
    return Promise.resolve(meta(path));
  });
  vi.spyOn(globalThis, 'fetch').mockImplementation((url) => {
    const body = blobs.get(String(url).replace('https://blob.test/', ''));
    return Promise.resolve(new Response(body ?? 'missing', { status: body ? 200 : 404 }));
  });
});
afterEach(() => {
  unstubAllEnvs();
  vi.restoreAllMocks();
});

describe('stored clips of a published artifact', () => {
  it('are written again when quality or web media arrive, and not when nothing changed', async () => {
    const saved = publish(1);
    expect(await read(saved)).toBeUndefined();
    vi.spyOn(Date, 'now').mockReturnValue(1000);
    expect(await recordClips([saved.index])).toEqual([]);
    expect(await read(saved)).toEqual([undefined, undefined]);
    expect(await recordClips([saved.index])).toEqual([]);
    expect(files()).toHaveLength(1);
    mocked(Date.now).mockReturnValue(2000);
    score(saved);
    await recordClips([saved.index]);
    expect(await read(saved)).toEqual([25, undefined]);
    mocked(Date.now).mockReturnValue(3000);
    encode('f');
    await recordClips([saved.index]);
    expect(await read(saved)).toEqual([25, 'f'.repeat(64)]);
  });

  it('keep what a newer writer stored while a slower one was still reading', async () => {
    const saved = publish(1);
    const gate = Promise.withResolvers<void>();
    listing = gate.promise;
    vi.spyOn(Date, 'now').mockReturnValue(1000);
    const slow = recordClips([saved.index]);
    listing = null;
    mocked(Date.now).mockReturnValue(2000);
    score(saved);
    encode('f');
    await recordClips([saved.index]);
    // The slower writer still sees no web media.
    blobs.delete(derivedReceiptPath(RENDITION_PROFILE, SOURCE, 'f'.repeat(64)));
    gate.resolve();
    await slow;
    expect(files()).toHaveLength(2);
    expect(await read(saved)).toEqual([25, 'f'.repeat(64)]);
  });

  it('keep their scores when the stored quality cannot be read', async () => {
    const saved = publish(1);
    vi.spyOn(Date, 'now').mockReturnValue(1000);
    score(saved);
    await recordClips([saved.index]);
    mocked(Date.now).mockReturnValue(2000);
    blobs.set(qualityPath(saved.stored.runId, saved.stored.artifact, 'h3-quality'), 'not json');
    expect(await recordClips([saved.index])).toEqual([
      'run 1 artifact 1001: Published artifact unavailable',
    ]);
    expect(await read(saved)).toEqual([25, undefined]);
  });

  it('are backfilled for artifacts without a file, past one that cannot be read', async () => {
    vi.spyOn(console, 'warn').mockImplementation(() => {});
    const [held, missing, broken] = [publish(1), publish(2), publish(3)];
    await recordClips([held.index]);
    // A file of another projection does not count.
    blobs.set(
      `h3-video-media/v1/clips/v${VIDEO_CLIPS_PROJECTION + 1}/2/1002/9999999999999-0.json`,
      '{}',
    );
    blobs.set(indexPath(broken.stored.runId, broken.stored.artifact), 'not json');
    mocked(put).mockClear();
    expect(await backfillClips()).toEqual({ artifacts: 3, built: 1, failed: 1 });
    expect(mocked(put).mock.calls.map(([path]) => path.split('/').slice(4, 6))).toEqual([
      ['2', '1002'],
    ]);
    expect(await read(missing)).toEqual([undefined, undefined]);
    expect(await backfillClips()).toEqual({ artifacts: 3, built: 0, failed: 1 });
  });
});
