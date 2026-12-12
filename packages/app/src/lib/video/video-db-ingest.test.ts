import { createHash } from 'node:crypto';
import { strToU8, zipSync } from 'fflate';
import { afterEach, beforeEach, describe, expect, it, mock, vi } from 'bun:test';
import { BlobNotFoundError, head, put } from '@vercel/blob';
import { mocked, stubGlobal } from '@/test/helpers';
import type { VideoHistoryEntry } from '@/components/video-benchmark/history';
import type { StoredArtifact } from '@/components/video-benchmark/stored';
import type { SelectedArtifact } from './video-provenance';

const actualBlob = { ...(await import('@vercel/blob')) };
const blobUrl = (path: string) => ({
  url: `https://store.test/${path}`,
  downloadUrl: `https://store.test/${path}?download=1`,
});
mock.module('@vercel/blob', () => ({
  ...actualBlob,
  head: vi.fn(),
  put: vi.fn((path: string) => Promise.resolve(blobUrl(path))),
}));
const actualProvenance = { ...(await import('./video-provenance')) };
mock.module('./video-provenance', () => ({
  ...actualProvenance,
  firstArtifactPage: vi.fn(),
  runArtifacts: vi.fn(() => Promise.resolve([])),
  mergeSelection: vi.fn(),
}));
mock.module('@semianalysisai/inferencex-db/queries/videogenx', () => ({
  insertVideoPublication: vi.fn(),
}));

const { ingestVideoPublication } = await import('./video-db-ingest');
const { mergeSelection } = await import('./video-provenance');
const { insertVideoPublication } = await import('@semianalysisai/inferencex-db/queries/videogenx');

const digest = (body: string | Uint8Array) => createHash('sha256').update(body).digest('hex');
const CLIP = 'Synthetic test bytes, not a playable benchmark clip';

function bundle(id: number) {
  const name = `h3-results-10-1-c${id}`;
  const files: Record<string, string> = {
    'manifest.json': JSON.stringify({
      schema_version: 1,
      run_id: '10',
      run_attempt: '1',
      artifact_name: name,
      git_commit: 'a'.repeat(40),
      ci: { repository: 'SemiAnalysisAI/InferenceX', head_sha: 'c'.repeat(40) },
    }),
    'clip.mp4': CLIP,
  };
  files.SHA256SUMS = Object.entries(files)
    .map(([path, body]) => `${digest(body)}  ${path}`)
    .join('\n');
  const zip = zipSync(
    Object.fromEntries(Object.entries(files).map(([path, body]) => [path, strToU8(body)])),
  );
  const selected: SelectedArtifact = {
    artifact: {
      id,
      name,
      expired: false,
      size_in_bytes: zip.length,
      digest: `sha256:${digest(zip)}`,
      workflow_run: { id: 10, head_sha: 'c'.repeat(40) },
    },
    manifestSha256: digest(files['manifest.json']),
    sha256sumsSha256: digest(files.SHA256SUMS),
  };
  return { selected, zip };
}

const event = { runId: '10', mergeRunId: '99', selectionArtifactId: '7' };
const SELECTED_AT = '2026-12-01T08:00:00Z';
const signal = new AbortController().signal;

function serve(bundles: ReturnType<typeof bundle>[]) {
  mocked(mergeSelection).mockResolvedValue({
    selectedAt: SELECTED_AT,
    artifacts: bundles.map(({ selected }) => selected),
  });
  stubGlobal(
    'fetch',
    vi.fn((input: string | URL) => {
      const path = String(input).replace(
        'https://api.github.com/repos/SemiAnalysisAI/InferenceX',
        '',
      );
      const zip = bundles.find(
        ({ selected }) => path === `/actions/artifacts/${selected.artifact.id}/zip`,
      );
      if (zip) return Promise.resolve(new Response(zip.zip));
      if (path.startsWith('/actions/artifacts?name=h3-quality-10-1'))
        return Promise.resolve(Response.json({ artifacts: [] }));
      if (path === '/actions/runs/10') return Promise.resolve(Response.json({ run_attempt: 1 }));
      throw new Error(`Unexpected GitHub read: ${path}`);
    }),
  );
}

beforeEach(() => {
  mocked(head).mockReset();
  mocked(put).mockClear();
  mocked(insertVideoPublication).mockClear();
});
afterEach(() => vi.restoreAllMocks());

describe('ingestVideoPublication', () => {
  it('uploads only objects Blob lacks, lists them in file order, and saves every bundle in one call', async () => {
    const clipKey = `h3-video-media/v1/objects/${digest(CLIP)}/clip.mp4`;
    mocked(head).mockImplementation((path: string) =>
      path === clipKey
        ? Promise.resolve(blobUrl(path) as never)
        : Promise.reject(new BlobNotFoundError()),
    );
    const bundles = [bundle(20), bundle(21)];
    serve(bundles);
    expect(await ingestVideoPublication({} as never, event, signal)).toBe(2);
    expect(mocked(put).mock.calls.some(([path]) => path === clipKey)).toBe(false);
    expect(insertVideoPublication).toHaveBeenCalledTimes(1);
    const [, rows] = mocked(insertVideoPublication).mock.calls[0];
    const index: StoredArtifact = JSON.parse(rows[0].index);
    expect(index.sources[0].assets.map(([path]) => path)).toEqual([
      'SHA256SUMS',
      'manifest.json',
      'clip.mp4',
    ]);
    expect(
      rows.map(({ history }) => {
        const { publishedAt, approved } = history as VideoHistoryEntry;
        return [publishedAt, approved];
      }),
    ).toEqual([
      [SELECTED_AT, true],
      [SELECTED_AT, true],
    ]);
    expect(
      rows.map(
        ({ artifactId, manifestSha256, sha256sumsSha256, mediaUrls, approval, publishedAt }) => ({
          artifactId,
          manifestSha256,
          sha256sumsSha256,
          mediaUrls,
          approval: JSON.parse(approval),
          publishedAt,
        }),
      ),
    ).toEqual(
      bundles.map(({ selected }) => ({
        artifactId: selected.artifact.id,
        manifestSha256: selected.manifestSha256,
        sha256sumsSha256: selected.sha256sumsSha256,
        mediaUrls: { 'clip.mp4': blobUrl(clipKey).url },
        approval: expect.objectContaining({
          version: 2,
          artifactId: selected.artifact.id,
          mergeRunId: '99',
          selected: {
            manifestSha256: selected.manifestSha256,
            sha256sumsSha256: selected.sha256sumsSha256,
          },
        }),
        publishedAt: SELECTED_AT,
      })),
    );
  });

  it('uploads and saves nothing when a later selected bundle differs from its selection', async () => {
    mocked(head).mockRejectedValue(new BlobNotFoundError());
    const altered = bundle(21);
    serve([
      bundle(20),
      { ...altered, selected: { ...altered.selected, sha256sumsSha256: '0'.repeat(64) } },
    ]);
    await expect(ingestVideoPublication({} as never, event, signal)).rejects.toThrow(
      'Bundle differs from the merge selection',
    );
    expect(put).not.toHaveBeenCalled();
    expect(insertVideoPublication).not.toHaveBeenCalled();
  });
});
