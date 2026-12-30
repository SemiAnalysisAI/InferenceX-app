import { strToU8, zipSync } from 'fflate';
import { afterEach, describe, expect, it, vi } from 'bun:test';
import { setSystemTime, stubGlobal, useRealTimers } from '@/test/helpers';
import { sha256 } from '@/components/video-benchmark/bundle';
import type { CIArtifact } from '@/components/video-benchmark/archive';
import { liveVideoArtifact, type GithubRead } from './video-live-run';

const fetchMock = vi.fn<typeof fetch>();
stubGlobal('fetch', fetchMock);
afterEach(() => {
  fetchMock.mockReset();
  useRealTimers();
});

/** The smallest native result ZIP the live reader accepts. */
async function resultZip() {
  const manifest = JSON.stringify({
    schema_version: 1,
    ci: { repository: 'SemiAnalysisAI/InferenceX' },
    run_id: '123',
    run_attempt: '1',
    git_commit: 'f'.repeat(40),
  });
  return zipSync({
    SHA256SUMS: strToU8(`${await sha256(new Blob([manifest]))}  manifest.json\n`),
    'manifest.json': strToU8(manifest),
  });
}

const resultArtifact = (id: number, zip: Uint8Array): CIArtifact => ({
  id,
  name: 'h3-results-123-1',
  expired: false,
  size_in_bytes: zip.length,
  digest: `sha256:${id}`,
  workflow_run: { id: 123, head_sha: 'f'.repeat(40) },
});

const timeout = () => new DOMException('The operation timed out.', 'TimeoutError');

function untilAborted(signal: AbortSignal) {
  const { promise, reject } = Promise.withResolvers<never>();
  signal.addEventListener('abort', () => reject(signal.reason), { once: true });
  return promise;
}

/** Artifact storage that answers byte ranges of `zip` once `opened` resolves, as fetch honors its signal. */
function storage(zip: Uint8Array, opened: Promise<void>) {
  const signals: AbortSignal[] = [];
  fetchMock.mockImplementation(async (_url, init) => {
    const signal = init!.signal!;
    signals.push(signal);
    await Promise.race([opened, untilAborted(signal)]);
    const range = /^bytes=(?<start>\d+)-(?<end>\d+)$/u.exec(
      new Headers(init!.headers).get('range') ?? '',
    )!.groups!;
    return new Response(zip.slice(Number(range.start), Number(range.end) + 1), {
      status: 206,
      headers: { 'content-range': `bytes ${range.start}-${range.end}/${zip.length}` },
    });
  });
  return signals;
}

function github() {
  return vi.fn<GithubRead>(() =>
    Promise.resolve(
      new Response(null, { status: 302, headers: { location: 'https://storage.test/zip' } }),
    ),
  );
}

/** Lets I/O and timers run until `done` holds. */
async function until(done: () => boolean) {
  while (!done()) {
    const { promise, resolve } = Promise.withResolvers<void>();
    setImmediate(resolve);
    await promise;
  }
}

describe('live artifact reads shared between viewers', () => {
  it('answers a viewer whose own deadline has not fired after an earlier viewer timed out', async () => {
    const zip = await resultZip();
    const artifact = resultArtifact(7, zip);
    const opened = Promise.withResolvers<void>();
    const signals = storage(zip, opened.promise);
    const read = github();
    const a = new AbortController();
    const b = new AbortController();
    const first = liveVideoArtifact('123', 7, [artifact], read, a.signal);
    const second = liveVideoArtifact('123', 7, [artifact], read, b.signal);
    await until(() => signals.length > 0);

    a.abort(timeout());
    await expect(first).rejects.toThrow('timed out');
    expect(signals[0].aborted).toBe(false);
    opened.resolve();
    expect(await second).toMatchObject({
      runId: '123',
      artifact: { id: 7 },
      sources: [{ id: '123', documents: [['manifest.json', { run_id: '123' }]] }],
    });
    expect(read).toHaveBeenCalledTimes(1);
  });

  it('cancels the read once every viewer gave up, and the next viewer reads again', async () => {
    const zip = await resultZip();
    const artifact = resultArtifact(8, zip);
    const signals = storage(zip, new Promise(() => {}));
    const read = github();
    const a = new AbortController();
    const b = new AbortController();
    const first = liveVideoArtifact('123', 8, [artifact], read, a.signal);
    const second = liveVideoArtifact('123', 8, [artifact], read, b.signal);
    await until(() => signals.length > 0);

    a.abort(timeout());
    await expect(first).rejects.toThrow('timed out');
    expect(signals[0].aborted).toBe(false);
    b.abort(timeout());
    await expect(second).rejects.toThrow('timed out');
    expect(signals[0].aborted).toBe(true);

    const c = new AbortController();
    const third = liveVideoArtifact('123', 8, [artifact], read, c.signal);
    await until(() => signals.length > 1);
    expect(read).toHaveBeenCalledTimes(2);
    c.abort(timeout());
    await expect(third).rejects.toThrow('timed out');
  });

  it('starts a fresh read for a viewer arriving after a stalled read outlived a viewer deadline', async () => {
    const zip = await resultZip();
    const artifact = resultArtifact(9, zip);
    const signals = storage(zip, new Promise(() => {}));
    const read = github();
    const start = Date.UTC(2026, 11, 21);
    setSystemTime(start);
    const viewers = [new AbortController(), new AbortController(), new AbortController()];
    const reads = [liveVideoArtifact('123', 9, [artifact], read, viewers[0].signal)];
    setSystemTime(start + 269_999);
    reads.push(liveVideoArtifact('123', 9, [artifact], read, viewers[1].signal));
    expect(read).toHaveBeenCalledTimes(1);
    setSystemTime(start + 270_000);
    reads.push(liveVideoArtifact('123', 9, [artifact], read, viewers[2].signal));
    expect(read).toHaveBeenCalledTimes(2);
    await until(() => signals.length === 2);
    expect(signals.map((signal) => signal.aborted)).toEqual([false, false]);
    for (const viewer of viewers) viewer.abort(timeout());
    for (const pending of reads) await expect(pending).rejects.toThrow('timed out');
  });

  it('starts no read for a viewer whose deadline already fired', () => {
    const artifact = resultArtifact(10, new Uint8Array(1));
    const read = github();
    const late = new AbortController();
    late.abort(timeout());
    expect(() => liveVideoArtifact('123', 10, [artifact], read, late.signal)).toThrow('timed out');
    expect(read).not.toHaveBeenCalled();
  });
});
