import { createHash } from 'node:crypto';
import { isDeepStrictEqual } from 'node:util';
import { getVideoGenXDb } from '@semianalysisai/inferencex-db/connection';
import {
  publishedVisual,
  type VisualPublication,
} from '@semianalysisai/inferencex-db/queries/video-visual';
import { at } from '@/components/video-benchmark/bundle';
import { caseRecords } from '@/components/video-benchmark/compare';
import { servingCells } from '@/components/video-benchmark/serving';
import { storedBundle, type StoredArtifact } from '@/components/video-benchmark/stored';
import type { VisualAssessment, VisualClip } from '@/components/video-benchmark/visual-checks';
import { PREFIX, publicationReceipt, requireSelectedSource } from './video-storage';
import { VISUAL_MODEL, VISUAL_REVISION, visualQuestions } from './video-visual-judge';

export function visualCandidates(saved: StoredArtifact, pub: VisualPublication, approval: unknown) {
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
  if (plan !== 'h3-shared-release-v2' && plan !== 'wan22-t2v-a14b-720p-shared-release-v1')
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
      const questions = visualQuestions(caseId, prompt);
      if (!questions) throw new Error('Visual check prompt mismatch');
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
      const input = createHash('sha256')
        .update(
          JSON.stringify([VISUAL_REVISION, VISUAL_MODEL, mediaSha, caseId, prompt, questions]),
        )
        .digest('hex');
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

export async function withVisualChecks(saved: StoredArtifact) {
  const visual: VisualClip[] = [];
  const evidence = await publishedVisual(
    getVideoGenXDb(),
    saved.runId,
    saved.artifact.id,
    VISUAL_REVISION,
  );
  if (!evidence) return { ...saved, visual };
  const jobs = new Map(evidence.jobs.map((job) => [job.input, job]));
  for (const { input, cell, slot, mediaSha } of visualCandidates(
    saved,
    evidence.publication,
    evidence.approval,
  )) {
    const job = jobs.get(input);
    if (!job) continue;
    let assessment: VisualAssessment;
    if (job.status === 'complete') {
      const result = job.result as VisualAssessment;
      if (
        result.status !== 'complete' ||
        result.revision !== VISUAL_REVISION ||
        result.model !== VISUAL_MODEL
      )
        continue;
      assessment = result;
    } else if (job.status === 'running' || job.status === 'pending')
      assessment = { status: 'pending' };
    else if (job.status === 'paused') assessment = { status: 'paused' };
    else if (job.status === 'blocked' || job.status === 'failed') assessment = { status: 'failed' };
    else continue;
    visual.push({ cell, slot, mediaSha, assessment });
  }
  return { ...saved, visual };
}
