import { afterEach, describe, expect, it, vi, mock } from 'bun:test';
import { mocked, setSystemTime, stubGlobal, useRealTimers } from '@/test/helpers';
import { at, sha256 } from '@/components/video-benchmark/bundle';
import { qualityFamily } from '@/components/video-benchmark/quality-family';
import {
  referenceQualityFixture,
  wan22QualityFixture,
} from '@/components/video-benchmark/reference-quality.fixture';
import { artifactFiles, type GithubRead } from './video-live-run';
import {
  liveTrustedQuality,
  publishVideoQuality,
  readTrustedQuality,
  trustedQualityArtifact,
} from './video-quality';
import { readStoredQuality, storeReferenceMedia, storeVideoQuality } from './video-storage';

// The factory cannot import the module it replaces, so the real exports are captured first.
const actualLiveRun = { ...(await import('./video-live-run')) };
mock.module('./video-live-run', () => ({ ...actualLiveRun, artifactFiles: vi.fn() }));
mock.module('./video-storage', () => ({
  readStoredQuality: vi.fn(),
  storeReferenceMedia: vi.fn(),
  storeVideoQuality: vi.fn((_artifact, quality) => Promise.resolve(quality)),
}));
const fetchMock = vi.fn<typeof fetch>();
stubGlobal('fetch', fetchMock);
afterEach(() => {
  vi.clearAllMocks();
  useRealTimers();
});
const encode = (value: string) => new TextEncoder().encode(value);

const trusted = {
  path: '.github/workflows/video-quality.yml',
  event: 'workflow_run',
  head_branch: 'main',
  head_sha: 'f'.repeat(40),
  repository: { full_name: 'SemiAnalysisAI/InferenceX', private: false },
  head_repository: { full_name: 'SemiAnalysisAI/InferenceX' },
};
const qualityArtifact = (id: number, run: number, attempt = 1, family = 'h3-quality') => ({
  id,
  name: `${family}-123-${attempt}`,
  expired: false,
  size_in_bytes: 1,
  workflow_run: { id: run, head_sha: 'f'.repeat(40) },
});
function github(runs: Record<number, object>, artifacts = [qualityArtifact(20, 2)]) {
  const read = vi.fn<GithubRead>((path) => {
    const name = /^\/actions\/artifacts\?name=(?<name>[\w-]+)&per_page=100$/u.exec(path)?.groups
      ?.name;
    if (name)
      return Promise.resolve(
        Response.json({ artifacts: artifacts.filter((item) => item.name === name) }),
      );
    // Only the 'e' commit is off main.
    if (path.startsWith('/compare/'))
      return Promise.resolve(
        Response.json({ status: path.includes('e'.repeat(40)) ? 'diverged' : 'ahead' }),
      );
    return Promise.resolve(
      Response.json(runs[Number(/^\/actions\/runs\/(?<id>\d+)$/u.exec(path)?.groups?.id)]),
    );
  });
  return read;
}

describe('trusted quality artifacts', () => {
  it('prefers the newest trusted artifact over a newer untrusted one with the same name', async () => {
    const read = github({ 3: { ...trusted, head_branch: 'feature' }, 2: trusted, 1: trusted }, [
      qualityArtifact(10, 1),
      qualityArtifact(30, 3),
      qualityArtifact(20, 2),
    ]);
    expect(
      await trustedQualityArtifact('h3-quality-123-1', read, AbortSignal.timeout(1000)),
    ).toMatchObject({ id: 20 });
  });
});

/** A quality artifact's sealed files: quality.json, the descriptor it names and SHA256SUMS. */
async function sealedQuality(f: ReturnType<typeof referenceQualityFixture>) {
  const name = f.attachment.references.descriptor;
  const descriptor = JSON.stringify(f.descriptor);
  f.attachment.references.descriptor_sha256 = await sha256(new Blob([descriptor]));
  const quality = JSON.stringify(f.attachment);
  const sums = `${await sha256(new Blob([descriptor]))}  ${name}\n${await sha256(new Blob([quality]))}  quality.json\n`;
  return new Map([
    ['SHA256SUMS', encode(sums)],
    ['quality.json', encode(quality)],
    [name, encode(descriptor)],
  ]);
}

async function stage(
  referenceBytes: string,
  change: (f: ReturnType<typeof referenceQualityFixture>) => void = () => {},
  f = referenceQualityFixture(),
) {
  f.descriptor.cases[0].sha256 = await sha256(new Blob(['reference-video']));
  f.descriptor.cases[0].bytes = 'reference-video'.length;
  f.attachment.pairs[0].reference.media_sha256 = f.descriptor.cases[0].sha256;
  change(f);
  mocked(artifactFiles).mockResolvedValue(await sealedQuality(f));
  mocked(readStoredQuality).mockResolvedValue(null);
  mocked(storeReferenceMedia).mockImplementation(async (_sha, name, download) => {
    await download();
    return `https://blob.test/${name}`;
  });
  fetchMock.mockResolvedValue(new Response(referenceBytes));
  return f.stored;
}

/** The H3 fixture with its sealed manifest naming another workload plan. */
function h3Plan(planId: string) {
  const { stored } = referenceQualityFixture();
  const plan = at(
    new Map(stored.sources[0].documents).get('manifest.json') ?? null,
    'workload_plan',
  );
  if (plan && typeof plan === 'object' && !Array.isArray(plan)) plan.plan_id = planId;
  return stored;
}

describe('quality family', () => {
  it.each([
    ['h3-quality', 'an H3 native-engine release-v2 bundle', () => referenceQualityFixture().stored],
    [
      'h3-v2-release-v2-quality',
      'an H3 shared release-v2 bundle',
      () => h3Plan('h3-shared-release-v2'),
    ],
    [null, 'an H3 bundle of a plan no descriptor scores', () => h3Plan('h3-engine-compare-v1')],
    [
      'wan22-hopper-quality',
      'an H100 480p Wan2.2 bundle',
      () => wan22QualityFixture('NVIDIA H100 80GB HBM3').stored,
    ],
    [null, 'a B200 480p Wan2.2 bundle', () => wan22QualityFixture('NVIDIA B200').stored],
    [null, 'a GB200 480p Wan2.2 bundle', () => wan22QualityFixture('NVIDIA GB200').stored],
    [null, 'a Rubin 480p Wan2.2 bundle', () => wan22QualityFixture('Vera Rubin NVL72').stored],
    [
      'wan22-v2-hopper-quality',
      'an H200 720p Wan2.2 bundle',
      () => wan22QualityFixture('NVIDIA H200', 'wan22-v2').stored,
    ],
    [
      'wan22-v2-blackwell-quality',
      'a B300 720p Wan2.2 bundle',
      () => wan22QualityFixture('NVIDIA B300', 'wan22-v2').stored,
    ],
    [
      'wan22-v2-gb-quality',
      'a GB200 720p Wan2.2 bundle',
      () => wan22QualityFixture('NVIDIA GB200', 'wan22-v2').stored,
    ],
    [
      'wan22-v2-gb-quality',
      'a GB300 720p Wan2.2 bundle',
      () => wan22QualityFixture('NVIDIA GB300', 'wan22-v2').stored,
    ],
    [
      'wan22-v2-rtx6000pro-quality',
      'an RTX PRO 6000 720p Wan2.2 bundle',
      () => wan22QualityFixture('NVIDIA RTX PRO 6000 Blackwell Server Edition', 'wan22-v2').stored,
    ],
    [null, 'an RTX PRO 6000 480p Wan2.2 bundle', () => wan22QualityFixture('RTX PRO 6000').stored],
    [
      null,
      'an RTX 5090 720p Wan2.2 bundle',
      () => wan22QualityFixture('NVIDIA GeForce RTX 5090', 'wan22-v2').stored,
    ],
    [
      'wan22-v2-rubin-quality',
      'a Rubin 720p Wan2.2 bundle',
      () => wan22QualityFixture('Vera Rubin NVL72', 'wan22-v2').stored,
    ],
    [
      null,
      'an MI355X 720p Wan2.2 bundle',
      () => wan22QualityFixture('AMD Instinct MI355X', 'wan22-v2').stored,
    ],
  ])('reads %p for %s', (family, _, saved) => {
    expect(qualityFamily(saved())).toBe(family);
  });
  it('ignores a point whose GPU name maps to no hardware key', () => {
    const { stored } = wan22QualityFixture('NVIDIA H100 80GB HBM3');
    const unnamed = wan22QualityFixture('Unknown accelerator').stored.sources;
    expect(qualityFamily({ ...stored, sources: [...stored.sources, ...unnamed] })).toBe(
      'wan22-hopper-quality',
    );
  });
});

describe('quality publication', () => {
  it('stores the verified reference MP4 before the attachment, then reuses it on republish', async () => {
    const saved = await stage('reference-video');
    const stored = await publishVideoQuality(
      saved,
      github({ 2: trusted }),
      AbortSignal.timeout(1000),
    );
    expect(fetchMock).toHaveBeenCalledWith(
      'https://github.com/SemiAnalysisAI/InferenceX/releases/download/h3-v2-release-v1-references/drum-taps.mp4',
      expect.anything(),
    );
    expect(stored).toMatchObject({
      runId: '123',
      artifactId: 7,
      source: { artifactId: 20, workflowRunId: 2 },
      pairs: [{ psnrDb: 25, reference: { url: 'https://blob.test/drum-taps.mp4' } }],
      unreadable: false,
    });
    const read = github({ 2: trusted });
    mocked(readStoredQuality).mockResolvedValue(stored);
    expect(await publishVideoQuality(saved, read, AbortSignal.timeout(1000))).toBe(stored);
    expect(read).not.toHaveBeenCalled();
    expect(storeVideoQuality).toHaveBeenCalledTimes(1);
  });
  it('stores nothing for an unreadable-only share, so a later score can still attach', async () => {
    const saved = await stage('reference-video', (f) => {
      f.attachment.pairs = [];
      f.attachment.unreadable.push({ run_id: '123', artifact_id: 7, error: 'KeyError' });
    });
    const read = github({ 2: trusted, 123: { run_attempt: 1 } });
    expect(await publishVideoQuality(saved, read, AbortSignal.timeout(1000))).toBeNull();
    expect(storeVideoQuality).not.toHaveBeenCalled();
  });
  it('reads quality from a later attempt for a bundle that was not rerun', async () => {
    const saved = await stage('reference-video');
    const read = github({ 2: trusted, 123: { run_attempt: 2 } }, [qualityArtifact(20, 2, 2)]);
    expect(await readTrustedQuality(saved, read, AbortSignal.timeout(1000))).toMatchObject({
      quality: { source: { name: 'h3-quality-123-2' }, pairs: [{ psnrDb: 25 }] },
    });
  });
  it('reads and stores only wan22-hopper-quality for an H200 Wan2.2 bundle an h3-quality lists', async () => {
    // An h3-quality artifact and a stored h3-quality record both list the Wan2.2 clip as
    // no_reference.
    const candidate = {
      source_id: '123',
      manifest_sha256: 'a'.repeat(64),
      cell_id: 'c1',
      slot_id: 'measurement-r001-c001',
    };
    const h3 = referenceQualityFixture();
    h3.attachment.pairs = [];
    h3.attachment.unscored.push({
      candidate: { ...candidate, run_id: '123', artifact_id: 7 },
      reason: 'no_reference',
      fields: [],
    });
    const h3Files = await sealedQuality(h3);
    const wan22 = wan22QualityFixture();
    const saved = await stage('reference-video', () => {}, wan22);
    const wan22Files = await sealedQuality(wan22);
    mocked(artifactFiles).mockImplementation((artifact) =>
      Promise.resolve(artifact.id === 20 ? h3Files : wan22Files),
    );
    mocked(readStoredQuality).mockImplementation((_run, _artifact, family) =>
      Promise.resolve(
        family === 'h3-quality'
          ? {
              version: 1,
              runId: '123',
              artifactId: 7,
              source: { artifactId: 20, name: 'h3-quality-123-1', workflowRunId: 2 },
              pairs: [],
              unscored: [{ candidate, reason: 'no_reference', fields: [] }],
              unreadable: false,
            }
          : null,
      ),
    );
    const read = github({ 2: trusted, 3: trusted, 123: { run_attempt: 1 } }, [
      qualityArtifact(20, 2),
      qualityArtifact(30, 3, 1, 'wan22-hopper-quality'),
    ]);
    expect(await publishVideoQuality(saved, read, AbortSignal.timeout(1000))).toMatchObject({
      source: { artifactId: 30, name: 'wan22-hopper-quality-123-1' },
      unscored: [],
      pairs: [
        {
          psnrDb: 25,
          reference: {
            implementation: 'official-diffusers-t2v',
            url: 'https://blob.test/drum-taps.mp4',
          },
        },
      ],
    });
    expect(read).not.toHaveBeenCalledWith(
      expect.stringContaining('name=h3-quality'),
      expect.anything(),
    );
    expect(fetchMock).toHaveBeenCalledWith(
      'https://github.com/SemiAnalysisAI/InferenceX/releases/download/wan22-release-v1-hopper-references/drum-taps.mp4',
      expect.anything(),
    );
  });
  it('answers a live viewer after another viewer sharing its quality read timed out', async () => {
    const saved = await stage('reference-video');
    const read = github({ 2: trusted });
    const listed = Promise.withResolvers<void>();
    const gated = vi.fn<GithubRead>(async (path, signal) => {
      if (path.startsWith('/actions/artifacts?')) {
        const aborted = Promise.withResolvers<never>();
        signal.addEventListener('abort', () => aborted.reject(signal.reason), { once: true });
        await Promise.race([listed.promise, aborted.promise]);
      }
      return read(path, signal);
    });
    const a = new AbortController();
    const b = new AbortController();
    const first = liveTrustedQuality(saved, gated, a.signal);
    const second = liveTrustedQuality(saved, gated, b.signal);
    expect(gated).toHaveBeenCalledTimes(1);

    a.abort(new DOMException('The operation timed out.', 'TimeoutError'));
    await expect(first).rejects.toThrow('timed out');
    listed.resolve();
    expect(await second).toMatchObject({
      source: { name: 'h3-quality-123-1' },
      pairs: [{ psnrDb: 25 }],
    });
    expect(gated.mock.calls.filter(([path]) => path.startsWith('/actions/artifacts?'))).toEqual([
      ['/actions/artifacts?name=h3-quality-123-1&per_page=100', expect.anything()],
    ]);
  });
  it('starts a fresh live quality read once a stalled one outlived a viewer deadline', async () => {
    const saved = referenceQualityFixture(4, '124').stored;
    const stalled = vi.fn<GithubRead>((_path, signal) => {
      const { promise, reject } = Promise.withResolvers<Response>();
      signal.addEventListener('abort', () => reject(signal.reason), { once: true });
      return promise;
    });
    const start = Date.UTC(2026, 11, 21);
    setSystemTime(start);
    const viewers = [new AbortController(), new AbortController()];
    const first = liveTrustedQuality(saved, stalled, viewers[0].signal);
    setSystemTime(start + 270_000);
    const second = liveTrustedQuality(saved, stalled, viewers[1].signal);
    expect(stalled).toHaveBeenCalledTimes(2);
    for (const viewer of viewers) viewer.abort(new DOMException('Timed out', 'TimeoutError'));
    await expect(first).rejects.toThrow('Timed out');
    await expect(second).rejects.toThrow('Timed out');
  });
  it('starts no live quality read for a viewer whose deadline already fired', () => {
    const saved = referenceQualityFixture(4, '125').stored;
    const read = github({ 2: trusted });
    expect(() => liveTrustedQuality(saved, read, AbortSignal.abort())).toThrow();
    expect(read).not.toHaveBeenCalled();
  });
  it('stores nothing when the release MP4 does not match the descriptor', async () => {
    const saved = await stage('tampered-video');
    await expect(
      publishVideoQuality(saved, github({ 2: trusted }), AbortSignal.timeout(1000)),
    ).rejects.toThrow('Reference media does not match its descriptor');
    expect(storeVideoQuality).not.toHaveBeenCalled();
  });
});
