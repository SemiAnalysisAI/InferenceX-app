import { createHash } from 'node:crypto';
import { isDeepStrictEqual } from 'node:util';
import { getVideoGenXDb } from '@semianalysisai/inferencex-db/connection';
import { publicFrameScan } from '@semianalysisai/inferencex-db/lib/video-frame-scan';
import {
  publishedVisual,
  type VisualPublication,
} from '@semianalysisai/inferencex-db/queries/video-visual';
import type { ArtifactClips } from '@/components/video-benchmark/artifact-clips';
import { at } from '@/components/video-benchmark/bundle';
import { caseRecords } from '@/components/video-benchmark/compare';
import { servingCells } from '@/components/video-benchmark/serving';
import { storedBundle, type StoredArtifact } from '@/components/video-benchmark/stored';
import type { FrameScans, VisualAssessment } from '@/components/video-benchmark/visual-checks';
import { objectSha256, PREFIX, publicationReceipt, requireSelectedSource } from './video-storage';
import { VISUAL_MODEL, VISUAL_REVISION, visualQuestions } from './video-visual-judge';

export const SCAN_REVISION = 'vgx-frames-v1';

const digest = (identity: unknown[]) =>
  createHash('sha256').update(JSON.stringify(identity)).digest('hex');
/** A scan is filed under the original it read. */
const scanInput = (mediaSha: string) => digest([SCAN_REVISION, mediaSha]);

export function visualCandidates(
  saved: StoredArtifact,
  pub: VisualPublication,
  approval: unknown,
  scanOnly = false,
) {
  if (
    saved.runId !== pub.runId ||
    saved.artifact.id !== pub.artifactId ||
    !isDeepStrictEqual(approval, publicationReceipt(saved, pub.mergeRunId, pub))
  )
    throw new Error('Visual check publication mismatch');
  requireSelectedSource(saved, pub);
  const source = saved.sources[0];
  const bundle = storedBundle(source);
  const plan = at(bundle.manifest, 'workload_plan', 'plan_id');
  if (
    plan !== 'h3-shared-release-v2' &&
    plan !== 'wan22-t2v-a14b-720p-shared-release-v1' &&
    !(scanOnly && plan === 'wan22-t2v-a14b-release-v1')
  )
    return [];
  const assets = new Map(source.assets);
  return servingCells(bundle).flatMap((cell) =>
    caseRecords(cell).flatMap((record) => {
      const { caseId, prompt, slotId: slot, mediaPath } = record;
      if (
        !caseId ||
        !prompt ||
        !mediaPath ||
        !Number.isSafeInteger(record.seed) ||
        !/^measurement-r\d+-c\d+$/u.test(slot) ||
        record.status !== 'succeeded' ||
        record.valid !== true
      )
        return [];
      const questions = scanOnly ? null : visualQuestions(caseId, prompt);
      if (!scanOnly && !questions) throw new Error('Visual check prompt mismatch');
      const mediaSha = bundle.checksums.get(mediaPath);
      const media = assets.get(mediaPath);
      if (!media || !mediaSha || !/^[a-f0-9]{64}$/u.test(mediaSha))
        throw new Error('Missing sealed original');
      const url = new URL(media.url);
      const name = mediaPath.split('/').at(-1)!;
      if (
        !/^https:\/\/[a-z0-9-]+\.public\.blob\.vercel-storage\.com$/u.test(url.origin) ||
        url.username ||
        url.password ||
        url.search ||
        url.hash ||
        !name.endsWith('.mp4') ||
        url.pathname !== `/${PREFIX}/objects/${mediaSha}/${name}`
      )
        throw new Error('Invalid visual check media URL');
      const input = scanOnly
        ? scanInput(mediaSha)
        : digest([VISUAL_REVISION, VISUAL_MODEL, mediaSha, caseId, prompt, questions]);
      return [
        {
          artifact: pub.id,
          input,
          mediaSha,
          url: media.url,
          cell: cell.id,
          slot,
          prompt,
          caseId,
        },
      ];
    }),
  );
}

function assessment(job: { status: string; result: unknown } | undefined): VisualAssessment | null {
  if (job?.status === 'pending' || job?.status === 'failed') return { status: job.status };
  if (job?.status !== 'complete') return null;
  return publicFrameScan(job.result, SCAN_REVISION) ?? { status: 'failed' };
}

export async function frameScans({ runId, artifactId, sides }: ArtifactClips): Promise<FrameScans> {
  const evidence = await publishedVisual(getVideoGenXDb(), runId, artifactId, SCAN_REVISION, false);
  const jobs = new Map(evidence?.jobs.map((job) => [job.input, job]));
  return Object.fromEntries(
    Object.entries(sides).map(([pointId, { records, media }]) => {
      const clips = new Map(media);
      return [
        pointId,
        records.flatMap(({ slotId, mediaPath }) => {
          const sha = objectSha256(clips.get(mediaPath ?? '')?.url ?? '');
          const scan = sha && assessment(jobs.get(scanInput(sha)));
          return scan ? [[slotId, scan] satisfies FrameScans[string][number]] : [];
        }),
      ];
    }),
  );
}
