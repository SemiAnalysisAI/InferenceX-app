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
import type {
  FrameScan,
  Observation,
  VisualClip,
} from '@/components/video-benchmark/visual-checks';
import { PREFIX, publicationReceipt, requireSelectedSource } from './video-storage';
import { VISUAL_MODEL, VISUAL_REVISION, visualQuestions } from './video-visual-judge';

export const SCAN_REVISION = 'vgx-frames-v1';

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
      const input = createHash('sha256')
        .update(
          JSON.stringify(
            scanOnly
              ? [SCAN_REVISION, mediaSha]
              : [VISUAL_REVISION, VISUAL_MODEL, mediaSha, caseId, prompt, questions],
          ),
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

// A missing measurement is not a negative finding. Never forward the raw ledger object.
function publicScan(raw: unknown): FrameScan {
  const { status, revision, checkedAt, frameCount, darkFrames, stillSpans, brightnessAlternation } =
    raw as FrameScan;
  if (
    status !== 'complete' ||
    revision !== SCAN_REVISION ||
    new Date(checkedAt).toISOString() !== checkedAt ||
    !Number.isInteger(frameCount) ||
    frameCount < 11 ||
    frameCount > 1024
  )
    throw new Error('Invalid frame scan');
  function measured(value: Observation) {
    if (value === null) return null;
    const { count, first } = value;
    if (
      !Number.isInteger(count) ||
      count < 1 ||
      count > frameCount ||
      !Number.isFinite(first) ||
      first < 0 ||
      first > 15
    )
      throw new Error('Invalid frame observation');
    return { count, first };
  }
  return {
    status,
    revision,
    checkedAt,
    frameCount,
    darkFrames: measured(darkFrames),
    stillSpans: measured(stillSpans),
    brightnessAlternation: measured(brightnessAlternation),
  };
}

export async function withVisualChecks(saved: StoredArtifact) {
  const visual: VisualClip[] = [];
  const evidence = await publishedVisual(
    getVideoGenXDb(),
    saved.runId,
    saved.artifact.id,
    SCAN_REVISION,
    false,
  );
  if (!evidence) return { ...saved, visual };
  const jobs = new Map(evidence.jobs.map((job) => [job.input, job]));
  for (const { input, cell, slot, mediaSha } of visualCandidates(
    saved,
    evidence.publication,
    evidence.approval,
    true,
  )) {
    const job = jobs.get(input);
    if (!job) continue;
    let assessment: VisualClip['assessment'];
    if (job.status === 'complete') {
      try {
        assessment = publicScan(job.result);
      } catch {
        assessment = { status: 'failed' };
      }
    } else if (job.status === 'pending' || job.status === 'failed')
      assessment = { status: job.status };
    else continue;
    visual.push({ cell, slot, mediaSha, assessment });
  }
  return { ...saved, visual };
}
