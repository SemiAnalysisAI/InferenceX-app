import { expect, it, vi, mock } from 'bun:test';
import type { VisualPublication } from '@semianalysisai/inferencex-db/queries/video-visual';
import { artifactClips } from '@/components/video-benchmark/artifact-clips';
import { at } from '@/components/video-benchmark/bundle';
import { servingArtifact } from '../../../cypress/support/video-artifacts';

const publishedVisual = vi.fn();
mock.module('@semianalysisai/inferencex-db/queries/video-visual', () => ({ publishedVisual }));
mock.module('@semianalysisai/inferencex-db/connection', () => ({ getVideoGenXDb: () => 'db' }));
const { frameScans, visualCandidates } = await import('./video-visual');
const { publicationReceipt } = await import('./video-storage');

const STORE = 'https://store.public.blob.vercel-storage.com/h3-video-media/v1/objects';
const scan = {
  status: 'complete',
  revision: 'vgx-frames-v1',
  checkedAt: '2026-12-17T00:00:00.000Z',
  frameCount: 107,
  darkFrames: { count: 1, first: 0.25 },
  stillSpans: null,
  brightnessAlternation: null,
};

it('gives each clip the scan its own original was queued under, and none it has not', async () => {
  const saved = servingArtifact();
  const [source] = saved.sources;
  const digests = new Map(source.checksums);
  const seal = 'f'.repeat(64);
  source.assets = [
    ...source.assets.map(([path]): (typeof source.assets)[number] => {
      const url = `${STORE}/${digests.get(path)}/${path.split('/').at(-1)}`;
      return [path, { url, downloadUrl: url }];
    }),
    ['SHA256SUMS', { url: `${STORE}/${seal}/SHA256SUMS`, downloadUrl: '' }],
  ];
  for (const [path, document] of source.documents) {
    const plan = at(document, path === 'manifest.json' ? 'workload_plan' : 'plan');
    if (plan) Object.assign(plan, { plan_id: 'h3-shared-release-v2' });
  }
  const publication: VisualPublication = {
    id: '1',
    runId: saved.runId,
    artifactId: saved.artifact.id,
    mergeRunId: '9',
    manifestSha256: digests.get('manifest.json')!,
    sha256sumsSha256: seal,
  };
  const receipt = publicationReceipt(saved, '9', publication);
  // The scanner queues the originals of the stored artifact; the page reads by its stored clips.
  const queued = visualCandidates(saved, publication, receipt, true).filter(
    ({ cell }) => cell === 'c1',
  );
  expect(queued).toHaveLength(4);
  const [complete, unreadable, paused] = queued;
  publishedVisual.mockResolvedValue({
    jobs: [
      { input: complete.input, status: 'complete', result: scan },
      { input: unreadable.input, status: 'complete', result: { ...scan, frameCount: 0 } },
      { input: paused.input, status: 'paused', result: null },
    ],
  });
  const scans = await frameScans(artifactClips(saved));
  const cell = `${publication.manifestSha256}:c1`;
  expect(scans[cell]).toEqual([
    [complete.slot, scan],
    [unreadable.slot, { status: 'failed', reason: 'invalid_result' }],
  ]);
  publishedVisual.mockResolvedValue(null);
  const none = await frameScans(artifactClips(saved));
  expect(none[cell]).toEqual([]);
});
