import { createHash } from 'node:crypto';
import { strToU8, unzipSync, zipSync } from 'fflate';
import { afterEach, beforeEach, describe, expect, it, vi, mock } from 'bun:test';
import { mocked, stubEnv, unstubAllEnvs } from '@/test/helpers';
import { BlobNotFoundError, head, put, list } from '@vercel/blob';
import {
  approveVideoPublication,
  readPublishedArtifact,
  readVideoPublication,
  readStoredArtifact,
  derivedMedia,
  storeVideoArtifact,
  storeVideoQuality,
} from './video-storage';
import { publishedVideoHistory } from './video-history-store';
import { storedBundle, storedFidelityBundle } from '@/components/video-benchmark/stored';
import { fidelityFixture } from '@/components/video-benchmark/fidelity.fixture';
import { wan22QualityFixture } from '@/components/video-benchmark/reference-quality.fixture';

const actual = { ...(await import('@vercel/blob')) };
mock.module('@vercel/blob', () => ({
  ...actual,
  list: vi.fn(),
  head: vi.fn((path: string) =>
    Promise.resolve({
      url: `https://test.public.blob.vercel-storage.com/${path}`,
      downloadUrl: `https://test.public.blob.vercel-storage.com/${path}?download=1`,
    }),
  ),
  put: vi.fn((path: string) =>
    Promise.resolve({
      url: `https://test.public.blob.vercel-storage.com/${path}`,
      downloadUrl: `https://test.public.blob.vercel-storage.com/${path}?download=1`,
    }),
  ),
}));
const artifact = { id: 20, name: 'h3-video-10-1', size_in_bytes: 100, expired: false };
/** A stored quality attachment of `artifact` from the named Video Quality artifact. */
const quality = (name: string, runId = '10', artifactId = 20) => ({
  version: 1 as const,
  runId,
  artifactId,
  source: { artifactId: 1, name, workflowRunId: 1 },
  pairs: [],
  unscored: [],
  unreadable: false,
});
const digest = (s: string) => createHash('sha256').update(s).digest('hex');
function archive(corrupt = false, extra: Record<string, string> = {}) {
  const files = {
    'manifest.json': JSON.stringify({
      schema_version: 1,
      run_id: '10',
      run_attempt: '1',
      git_commit: 'a'.repeat(40),
      ci: { repository: 'SemiAnalysisAI/InferenceX', head_sha: 'c'.repeat(40) },
    }),
    'synthetic.mp4': 'Synthetic test bytes, not a playable benchmark clip',
    ...extra,
  };
  const sums = Object.entries(files)
    .map(([path, body]) => `${digest(body)}  ${path}`)
    .join('\n');
  return new Blob([
    zipSync(
      Object.fromEntries(
        Object.entries({
          ...files,
          'synthetic.mp4': corrupt ? 'changed' : files['synthetic.mp4'],
          SHA256SUMS: sums,
        }).map(([path, body]) => [path, strToU8(body)]),
      ),
    ).buffer,
  ]);
}
/** The archive's SHA256SUMS bytes and the digest a merge selection names them by. */
async function sealOf(zip: Blob) {
  const bytes = unzipSync(new Uint8Array(await zip.arrayBuffer())).SHA256SUMS;
  return { bytes, sha256: createHash('sha256').update(bytes).digest('hex') };
}
beforeEach(() => {
  mocked(put).mockClear();
  mocked(head).mockClear();
});
afterEach(() => {
  unstubAllEnvs();
  vi.restoreAllMocks();
});
describe('persistent H3 media', () => {
  it('writes one immutable approval after the index and verifies source seal on replay', async () => {
    stubEnv('BLOB_READ_WRITE_TOKEN', 'synthetic-test-token');
    const zip = archive();
    const withDigest = {
      ...artifact,
      digest: `sha256:${createHash('sha256')
        .update(Buffer.from(await zip.arrayBuffer()))
        .digest('hex')}`,
    };
    const saved = await storeVideoArtifact('10', withDigest, zip, new AbortController().signal);
    const seal = await sealOf(zip);
    const selected = {
      manifestSha256: storedBundle(saved.sources[0]).manifestSha256,
      sha256sumsSha256: seal.sha256,
    };
    // A selected bundle is checked before the first write, so a mismatch stores nothing.
    const stored = mocked(put).mock.calls.length;
    for (const [field, message] of [
      ['manifestSha256', 'selected manifest'],
      ['sha256sumsSha256', 'selected SHA256SUMS'],
    ] as const) {
      await expect(
        storeVideoArtifact('10', withDigest, zip, new AbortController().signal, {
          ...selected,
          [field]: '0'.repeat(64),
        }),
      ).rejects.toThrow(message);
    }
    expect(mocked(put).mock.calls).toHaveLength(stored);
    const again = await storeVideoArtifact(
      '10',
      withDigest,
      zip,
      new AbortController().signal,
      selected,
    );
    expect(again.sources).toHaveLength(1);
    let receipt: unknown;
    vi.spyOn(globalThis, 'fetch').mockImplementation((url) =>
      Promise.resolve(
        String(url).endsWith('/SHA256SUMS') ? new Response(seal.bytes) : Response.json(receipt),
      ),
    );
    const writes = mocked(put).mock.calls.length;
    await expect(
      approveVideoPublication('10', withDigest, saved, '99', new AbortController().signal, {
        ...selected,
        manifestSha256: '0'.repeat(64),
      }),
    ).rejects.toThrow('selected manifest');
    await expect(
      approveVideoPublication('10', withDigest, saved, '99', new AbortController().signal, {
        ...selected,
        sha256sumsSha256: '0'.repeat(64),
      }),
    ).rejects.toThrow('selected SHA256SUMS');
    expect(mocked(put).mock.calls).toHaveLength(writes);
    const before = mocked(put).mock.calls.length;
    mocked(head).mockRejectedValueOnce(new BlobNotFoundError());
    mocked(put).mockImplementationOnce((path, body) => {
      receipt = JSON.parse(String(body));
      return Promise.resolve({
        url: `https://test.public.blob.vercel-storage.com/${path}`,
        downloadUrl: `https://test.public.blob.vercel-storage.com/${path}?download=1`,
      } as Awaited<ReturnType<typeof put>>);
    });
    const approved = await approveVideoPublication(
      '10',
      withDigest,
      saved,
      '99',
      new AbortController().signal,
      selected,
    );
    expect(approved).toMatchObject({
      version: 2,
      runId: '10',
      artifactId: 20,
      artifactName: artifact.name,
      artifactDigest: withDigest.digest,
      mergeRunId: '99',
      selected,
      sources: [{ id: '10', kind: 'observation', checkoutSha: 'a'.repeat(40) }],
    });
    expect(approved.sources[0].sha256).toBe(storedBundle(saved.sources[0]).manifestSha256);
    expect(mocked(put).mock.calls[before][0]).toBe(
      'h3-video-media/v1/approvals/10/h3-video-10-1_20.json',
    );
    expect(await readVideoPublication('10', artifact, saved)).toEqual(approved);
    await approveVideoPublication(
      '10',
      withDigest,
      saved,
      '99',
      new AbortController().signal,
      selected,
    );
    expect(mocked(put).mock.calls).toHaveLength(before + 1);
    await expect(
      approveVideoPublication(
        '10',
        withDigest,
        saved,
        '100',
        new AbortController().signal,
        selected,
      ),
    ).rejects.toThrow('different merge identity');
    // A manual republish names no merge run; it reads the recorded approval and writes nothing.
    expect(await readVideoPublication('10', withDigest, saved)).toEqual(approved);
    expect(mocked(put).mock.calls).toHaveLength(before + 1);
    mocked(list).mockResolvedValue({
      blobs: [
        {
          ...blob(10),
          pathname: 'h3-video-media/v1/runs/10/h3-video-10-1_20.json',
          url: 'https://test.public.blob.vercel-storage.com/runs/10/index',
        },
      ],
      hasMore: false,
      cursor: undefined,
    });
    mocked(fetch).mockImplementation((url) =>
      Promise.resolve(Response.json(String(url).includes('/runs/') ? saved : approved)),
    );
    const { page: history, complete } = await publishedVideoHistory(1);
    expect(history.entries[0].approved).toBe(true);
    expect(complete).toBe(true);
  });

  it('fails closed for a missing or mismatched approval without changing the stored source', async () => {
    stubEnv('BLOB_READ_WRITE_TOKEN', 'synthetic-test-token');
    const saved = await storeVideoArtifact('10', artifact, archive(), new AbortController().signal);
    mocked(head).mockRejectedValueOnce(new BlobNotFoundError());
    expect(await readVideoPublication('10', artifact, saved)).toBeNull();
    expect(saved.sources).toHaveLength(1);
    const fetcher = vi.spyOn(globalThis, 'fetch').mockResolvedValue(
      Response.json({
        version: 1,
        runId: '11',
        artifactId: artifact.id,
        artifactName: artifact.name,
        artifactDigest: null,
        mergeRunId: '99',
        sources: [],
      }),
    );
    await expect(readVideoPublication('10', artifact, saved)).rejects.toThrow('does not match');
    fetcher.mockResolvedValue(
      Response.json({
        version: 1,
        runId: '10',
        artifactId: artifact.id,
        artifactName: artifact.name,
        artifactDigest: null,
        mergeRunId: '99',
        sources: [
          { id: '10', kind: 'observation', sha256: '0'.repeat(64), checkoutSha: 'a'.repeat(40) },
        ],
      }),
    );
    await expect(readVideoPublication('10', artifact, saved)).rejects.toThrow('does not match');
    // A receipt written before merge selections (version 1) still counts when it matches.
    const sha256 = storedBundle(saved.sources[0]).manifestSha256;
    const legacy = {
      version: 1,
      runId: '10',
      artifactId: artifact.id,
      artifactName: artifact.name,
      artifactDigest: null,
      mergeRunId: '99',
      sources: [{ id: '10', kind: 'observation', sha256, checkoutSha: 'a'.repeat(40) }],
    };
    fetcher.mockImplementation(() => Promise.resolve(Response.json(legacy)));
    expect(await readVideoPublication('10', artifact, saved)).toEqual(legacy);
    // Version 2 needs both its merge run and the selection that matches the stored manifest.
    const selected = { manifestSha256: sha256, sha256sumsSha256: 'e'.repeat(64) };
    const { sources, ...identity } = legacy;
    for (const forged of [
      { ...legacy, version: 2 },
      {
        ...identity,
        version: 2,
        selected: { ...selected, manifestSha256: '0'.repeat(64) },
        sources,
      },
      { ...identity, version: 2, selected: { manifestSha256: sha256 }, sources },
    ]) {
      fetcher.mockImplementation(() => Promise.resolve(Response.json(forged)));
      await expect(readVideoPublication('10', artifact, saved)).rejects.toThrow();
    }
    // Without a merge run not even a version 2 receipt approves.
    const unmerged = { ...identity, version: 2, mergeRunId: null, selected, sources };
    fetcher.mockImplementation(() => Promise.resolve(Response.json(unmerged)));
    expect(await readVideoPublication('10', artifact, saved)).toBeNull();
    const current = { ...identity, version: 2, selected, sources };
    fetcher.mockImplementation(() => Promise.resolve(Response.json(current)));
    expect(await readVideoPublication('10', artifact, saved)).toEqual(current);
    expect(mocked(put).mock.calls.some(([path]) => path.includes('/approvals/'))).toBe(false);
  });

  it('leaves the immutable media index intact when approval upload fails', async () => {
    stubEnv('BLOB_READ_WRITE_TOKEN', 'synthetic-test-token');
    const zip = archive();
    const saved = await storeVideoArtifact('10', artifact, zip, new AbortController().signal);
    const indexWrites = mocked(put).mock.calls.filter(([path]) => path.includes('/runs/'));
    expect(indexWrites).toHaveLength(1);
    const seal = await sealOf(zip);
    vi.spyOn(globalThis, 'fetch').mockImplementation(() =>
      Promise.resolve(new Response(seal.bytes)),
    );
    mocked(head)
      .mockRejectedValueOnce(new BlobNotFoundError())
      .mockRejectedValueOnce(new BlobNotFoundError())
      .mockRejectedValueOnce(new BlobNotFoundError());
    mocked(put).mockRejectedValueOnce(new Error('Approval upload failed'));
    await expect(
      approveVideoPublication('10', artifact, saved, '99', new AbortController().signal, {
        manifestSha256: storedBundle(saved.sources[0]).manifestSha256,
        sha256sumsSha256: seal.sha256,
      }),
    ).rejects.toThrow('Approval upload failed');
    expect(saved.sources).toHaveLength(1);
    expect(mocked(put).mock.calls.filter(([path]) => path.includes('/runs/'))).toHaveLength(1);
    expect(await readVideoPublication('10', artifact, saved)).toBeNull();
  });

  it.each([false, true])(
    'publishes fidelity reusing original videos (native names: %s)',
    async (nativeOriginals) => {
      stubEnv('BLOB_READ_WRITE_TOKEN', 'synthetic-test-token');
      const fixture = await fidelityFixture({ nativeOriginals });
      vi.spyOn(globalThis, 'fetch').mockImplementation((input) => {
        const url = String(input);
        const original = fixture.originals.find((item) => url.includes(`/runs/${item.runId}/`));
        if (original) return Promise.resolve(Response.json(original));
        for (const [id, files] of fixture.originalFiles)
          if (url.endsWith(`/${id}/SHA256SUMS`))
            return Promise.resolve(new Response(files.get('SHA256SUMS')));
        throw new Error(`Unexpected synthetic URL: ${url}`);
      });
      const zip = new Blob([
        zipSync(
          Object.fromEntries(
            await Promise.all(
              [...fixture.files].map(async ([path, blob]) => [
                path,
                new Uint8Array(await blob.arrayBuffer()),
              ]),
            ),
          ),
        ).buffer,
      ]);
      const result = await storeVideoArtifact(
        fixture.runId,
        fixture.artifact,
        zip,
        new AbortController().signal,
      );
      expect(result.sources[0].kind).toBe('fidelity');
      mocked(fetch).mockResolvedValueOnce(Response.json(result));
      const saved = await readStoredArtifact(fixture.runId, fixture.artifact);
      expect(storedFidelityBundle(saved!.sources[0]).comparisonSha256).toBe(
        fixture.checksums.get('comparison.json'),
      );
      expect(result.sources[0].assets.filter(([path]) => path.endsWith('.mp4'))).toHaveLength(4);
      expect(result.sources[0].assets.find(([path]) => path.endsWith('.mp4'))?.[1].url).toContain(
        '/101/gpu/c1/baseline/artifacts/',
      );
      expect(mocked(put).mock.calls.some((call) => call[2]?.contentType === 'video/mp4')).toBe(
        false,
      );
      expect(mocked(put).mock.calls.at(-1)?.[0]).toBe(
        'h3-video-media/v1/runs/789/h3-fidelity-789-1_987.json',
      );
    },
  );

  it.each(['missing', 'digest', 'seal', 'media'])(
    'does not publish fidelity with an unaccepted original source: %s',
    async (failure) => {
      stubEnv('BLOB_READ_WRITE_TOKEN', 'synthetic-test-token');
      const fixture = await fidelityFixture();
      if (failure === 'missing') fixture.originals[0].sources = [];
      if (failure === 'digest') fixture.originals[0].artifact.digest = `sha256:${'0'.repeat(64)}`;
      if (failure === 'media')
        fixture.originals[0].sources[0].assets = fixture.originals[0].sources[0].assets.filter(
          ([path]) => !path.endsWith('.mp4'),
        );
      vi.spyOn(globalThis, 'fetch').mockImplementation((input) => {
        const url = String(input);
        const original = fixture.originals.find((item) => url.includes(`/runs/${item.runId}/`));
        if (original) return Promise.resolve(Response.json(original));
        for (const [id, files] of fixture.originalFiles)
          if (url.endsWith(`/${id}/SHA256SUMS`))
            return Promise.resolve(
              new Response(failure === 'seal' ? 'Changed source seal' : files.get('SHA256SUMS')),
            );
        throw new Error(`Unexpected synthetic URL: ${url}`);
      });
      const zip = new Blob([
        zipSync(
          Object.fromEntries(
            await Promise.all(
              [...fixture.files].map(async ([path, blob]) => [
                path,
                new Uint8Array(await blob.arrayBuffer()),
              ]),
            ),
          ),
        ).buffer,
      ]);
      await expect(
        storeVideoArtifact(fixture.runId, fixture.artifact, zip, new AbortController().signal),
      ).rejects.toThrow();
      expect(put).not.toHaveBeenCalled();
    },
  );
  it('reads the trusted listed index URL without a redundant HEAD request', async () => {
    stubEnv('BLOB_READ_WRITE_TOKEN', 'synthetic-test-token');
    const indexUrl =
      'https://test.public.blob.vercel-storage.com/h3-video-media/v1/runs/10/h3-video-10-1_20.json';
    const saved = { storageVersion: 1, runId: '10', artifact, sources: [] };
    const fetcher = vi.spyOn(globalThis, 'fetch').mockResolvedValue(Response.json(saved));
    expect(await readStoredArtifact('10', { ...artifact, indexUrl })).toEqual(saved);
    expect(head).not.toHaveBeenCalled();
    expect(fetcher).toHaveBeenCalledWith(indexUrl, { signal: expect.any(AbortSignal) });
  });

  it('serves the stored index when its quality attachment cannot be read', async () => {
    stubEnv('BLOB_READ_WRITE_TOKEN', 'synthetic-test-token');
    const indexUrl =
      'https://test.public.blob.vercel-storage.com/h3-video-media/v1/runs/10/h3-video-10-1_20.json';
    const saved = { storageVersion: 1, runId: '10', artifact, sources: [] };
    vi.spyOn(globalThis, 'fetch').mockImplementation((url) =>
      Promise.resolve(
        url === indexUrl ? Response.json(saved) : new Response('unavailable', { status: 500 }),
      ),
    );
    expect(await readPublishedArtifact('10', { ...artifact, indexUrl })).toEqual({
      saved,
      complete: false,
    });
  });
  it("stores and reads an H200 Wan2.2 artifact's wan22-hopper-quality, not its h3-quality record", async () => {
    stubEnv('BLOB_READ_WRITE_TOKEN', 'synthetic-test-token');
    const { stored: saved } = wan22QualityFixture();
    const indexUrl = `https://test.public.blob.vercel-storage.com/h3-video-media/v1/runs/123/${saved.artifact.name}_7.json`;
    const hopper = quality('wan22-hopper-quality-123-1', '123', 7);
    // An h3-quality record listing the clip as no_reference holds the shared path.
    const h3 = {
      ...quality('h3-quality-123-1', '123', 7),
      unscored: [{ candidate: { slot_id: 'measurement-r001-c001' }, reason: 'no_reference' }],
    };
    vi.spyOn(globalThis, 'fetch').mockImplementation((url) =>
      Promise.resolve(
        Response.json(
          url === indexUrl
            ? saved
            : String(url).endsWith('.wan22-hopper-quality.json')
              ? hopper
              : h3,
        ),
      ),
    );
    const stored = await storeVideoQuality(saved.artifact, hopper, new AbortController().signal);
    expect(stored.source.name).toBe('wan22-hopper-quality-123-1');
    expect(mocked(put).mock.calls.at(-1)?.[0]).toBe(
      `h3-video-media/v1/quality/123/${saved.artifact.name}_7.wan22-hopper-quality.json`,
    );
    expect(await readPublishedArtifact('123', { ...saved.artifact, indexUrl })).toEqual({
      saved: { ...saved, quality: [], unscored: [] },
      complete: true,
    });
  });
  it('publishes verified files before the index and restores metadata without media bytes', async () => {
    const result = await storeVideoArtifact(
      '10',
      artifact,
      archive(),
      new AbortController().signal,
    );
    const calls = mocked(put).mock.calls;
    expect(calls.at(-1)?.[0]).toBe('h3-video-media/v1/runs/10/h3-video-10-1_20.json');
    const video = calls.find(([path]) => path.endsWith('/synthetic.mp4'))!;
    expect(video[0]).toContain(digest('Synthetic test bytes, not a playable benchmark clip'));
    expect(video[2]).toMatchObject({
      access: 'public',
      contentType: 'video/mp4',
      allowOverwrite: false,
    });
    const source = result.sources[0];
    expect(source.assets.find(([path]) => path === 'synthetic.mp4')?.[1].downloadUrl).toContain(
      'download=1',
    );
    const bundle = storedBundle(source);
    expect(bundle.manifestSha256).toHaveLength(64);
    expect(bundle.files.has('synthetic.mp4')).toBe(false);
  });
  it('keeps serving telemetry downloadable without embedding it in the page data', async () => {
    const serving = 'gpu/c1/supervisor/baseline/telemetry.jsonl';
    const legacy = 'gpu/supervisor/baseline/telemetry.jsonl';
    const result = await storeVideoArtifact(
      '10',
      artifact,
      archive(false, { [serving]: 'synthetic serving log', [legacy]: 'synthetic legacy log' }),
      new AbortController().signal,
    );
    expect(result.sources[0].texts).toEqual([[legacy, 'synthetic legacy log']]);
    expect(result.sources[0].assets.some(([path]) => path === serving)).toBe(true);
    expect(result.sources[0].checksums).toContainEqual([serving, digest('synthetic serving log')]);
  });
  it('removes embedded serving logs from existing indexes while preserving downloads', async () => {
    stubEnv('BLOB_READ_WRITE_TOKEN', 'synthetic-test-token');
    const path = 'gpu/c2/supervisor/baseline/telemetry.jsonl';
    const assets = [
      [path, { url: 'https://media.test/raw', downloadUrl: 'https://media.test/raw?download=1' }],
    ];
    vi.spyOn(globalThis, 'fetch').mockResolvedValue(
      Response.json({
        storageVersion: 1,
        runId: '10',
        artifact,
        sources: [
          {
            id: '10',
            documents: [],
            checksums: [],
            assets,
            texts: [
              [path, 'old embedded log'],
              ['report/index.html', '<p>Report</p>'],
            ],
          },
        ],
      }),
    );
    const result = await readStoredArtifact('10', artifact);
    expect(result?.sources[0].texts).toEqual([['report/index.html', '<p>Report</p>']]);
    expect(result?.sources[0].assets).toEqual(assets);
  });
  it('reuses an immutable object regardless of SDK conflict wording', async () => {
    mocked(put).mockRejectedValueOnce(new Error('Different SDK conflict wording'));
    const result = await storeVideoArtifact(
      '10',
      artifact,
      archive(),
      new AbortController().signal,
    );
    expect(result.artifact.stored).toBe(true);
    expect(head).toHaveBeenCalledTimes(1);
  });
  it('preserves upload failures when no immutable object exists', async () => {
    mocked(put).mockRejectedValueOnce(new Error('Storage upload failed'));
    mocked(head).mockRejectedValueOnce(new Error('Object missing'));
    await expect(
      storeVideoArtifact('10', artifact, archive(), new AbortController().signal),
    ).rejects.toThrow('Storage upload failed');
    expect(mocked(put).mock.calls.some(([path]) => path.includes('/runs/'))).toBe(false);
  });
  it('does not publish unverified bytes', async () => {
    await expect(
      storeVideoArtifact('10', artifact, archive(true), new AbortController().signal),
    ).rejects.toThrow('checksum mismatch');
    expect(put).not.toHaveBeenCalled();
  });
});

const blob = (id: number) => ({
  pathname: `h3-video-media/v1/runs/${id}/h3-video-${id}-1_${id}.json`,
  url: `https://test.public.blob.vercel-storage.com/${id}`,
  downloadUrl: '',
  size: 1,
  etag: 'synthetic',
  uploadedAt: new Date(`2026-09-${String(id).padStart(2, '0')}T00:00:00Z`),
});

const uploadReceipt = (pathname: string) => ({
  ...blob(10),
  pathname,
  url: `https://store.public.blob.vercel-storage.com/${pathname}`,
});

describe('rendition receipts', () => {
  const source = 'a'.repeat(64);
  const output = 'b'.repeat(64);

  it('resolves each original hash to its rendition MP4 from listed receipt paths alone', async () => {
    stubEnv('BLOB_READ_WRITE_TOKEN', 'synthetic-test-token');
    const fetcher = vi.spyOn(globalThis, 'fetch');
    mocked(list)
      .mockResolvedValueOnce({
        blobs: [
          uploadReceipt(`h3-video-media/v1/renditions/${source}/web-h264-crf23/${output}.json`),
          // A second encode of the same original keeps the first listed receipt.
          uploadReceipt(
            `h3-video-media/v1/renditions/${source}/web-h264-crf23/${'f'.repeat(64)}.json`,
          ),
        ],
        hasMore: true,
        cursor: 'next',
      })
      .mockResolvedValueOnce({
        blobs: [
          uploadReceipt(`h3-video-media/v1/renditions/${'c'.repeat(64)}/web-vp9/${output}.json`),
          uploadReceipt(`h3-video-media/v1/renditions/${'d'.repeat(64)}/web-h264-crf23/short.json`),
        ],
        hasMore: false,
        cursor: undefined,
      });
    expect(await derivedMedia()).toEqual(
      new Map([
        [
          source,
          {
            previewUrl: `https://store.public.blob.vercel-storage.com/h3-video-media/v1/objects/${output}/web-h264-crf23.mp4`,
          },
        ],
      ]),
    );
    expect(list).toHaveBeenLastCalledWith({
      prefix: 'h3-video-media/v1/renditions/',
      cursor: 'next',
    });
    expect(fetcher).not.toHaveBeenCalled();
  });

  it('resolves a poster receipt to its JPEG as posterUrl beside the rendition', async () => {
    stubEnv('BLOB_READ_WRITE_TOKEN', 'synthetic-test-token');
    const poster = 'e'.repeat(64);
    const posterOnly = 'c'.repeat(64);
    mocked(list).mockResolvedValueOnce({
      blobs: [
        uploadReceipt(`h3-video-media/v1/renditions/${source}/poster-f0-w672-q4/${poster}.json`),
        uploadReceipt(`h3-video-media/v1/renditions/${source}/web-h264-crf23/${output}.json`),
        // A poster needs no rendition, and an unknown profile is ignored.
        uploadReceipt(
          `h3-video-media/v1/renditions/${posterOnly}/poster-f0-w672-q4/${poster}.json`,
        ),
        uploadReceipt(`h3-video-media/v1/renditions/${posterOnly}/poster-f1-w448/${output}.json`),
      ],
      hasMore: false,
      cursor: undefined,
    });
    const objects = 'https://store.public.blob.vercel-storage.com/h3-video-media/v1/objects';
    expect(await derivedMedia()).toEqual(
      new Map([
        [
          source,
          {
            posterUrl: `${objects}/${poster}/poster-f0-w672-q4.jpg`,
            previewUrl: `${objects}/${output}/web-h264-crf23.mp4`,
          },
        ],
        [posterOnly, { posterUrl: `${objects}/${poster}/poster-f0-w672-q4.jpg` }],
      ]),
    );
  });
});
