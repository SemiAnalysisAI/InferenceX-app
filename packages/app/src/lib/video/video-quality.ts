import { readdir, readFile } from 'node:fs/promises';
import { isAbsolute, join } from 'node:path';
import { GITHUB_REPO_FULL } from '@semianalysisai/inferencex-constants';
import { videoArtifactIdentity } from '@/components/video-benchmark/artifact-identity';
import type { CIArtifact } from '@/components/video-benchmark/archive';
import { qualityFamily } from '@/components/video-benchmark/quality-family';
import { at, rows, sha256, text, type Json } from '@/components/video-benchmark/bundle';
import {
  verifiedQuality,
  verifiedQualityFiles,
  type ArtifactQuality,
  type ClipQuality,
} from '@/components/video-benchmark/reference-quality';
import type { StoredArtifact, StoredQuality } from '@/components/video-benchmark/stored';
import { artifactFiles, sharedRead, type GithubRead, type SharedRead } from './video-live-run';
import { newestFirst, trustedMainRun } from './video-provenance';
import { readStoredQuality, storeReferenceMedia, storeVideoQuality } from './video-storage';

const QUALITY_WORKFLOW = '.github/workflows/video-quality.yml';
const qualityFile = (path: string) => path === 'SHA256SUMS' || /^[\w-]+\.json$/u.test(path);

async function verifiedReference(
  descriptor: Json,
  reference: ClipQuality['reference'],
  blob: Blob,
) {
  const listed = rows(at(descriptor, 'cases')).find(
    (item) => at(item, 'case_id') === reference.case_id,
  );
  if (blob.size !== at(listed ?? null, 'bytes') || (await sha256(blob)) !== reference.media_sha256)
    throw new Error('Reference media does not match its descriptor');
  return blob;
}

/**
 * The newest unexpired artifact with this `<family>-<run>-<attempt>` name uploaded by a
 * video-quality.yml workflow_run or dispatch of a main commit of the public repository. Trust
 * comes from the uploading workflow run, never from the scorer revision inside the attachment.
 */
export async function trustedQualityArtifact(
  name: string,
  github: GithubRead,
  signal: AbortSignal,
): Promise<CIArtifact | null> {
  const listing = await github(`/actions/artifacts?name=${name}&per_page=100`, signal);
  if (!listing.ok) throw new Error('Quality artifact listing unavailable');
  const { artifacts = [] }: { artifacts?: CIArtifact[] } = await listing.json();
  for (const artifact of newestFirst(artifacts, name)) {
    if (!artifact.workflow_run?.id) continue;
    const run = await trustedMainRun(
      artifact.workflow_run.id,
      QUALITY_WORKFLOW,
      ['workflow_run', 'workflow_dispatch'],
      github,
      signal,
    );
    if (run) return artifact;
  }
  return null;
}

/** Pairs and unscored clips are judgments; an unreadable bundle is a failure to judge. */
const judged = (quality: ArtifactQuality) =>
  quality.pairs.length > 0 || quality.unscored.length > 0;

/**
 * One result artifact's verified share of a trusted quality artifact of its model's family. Its
 * own attempt comes first; a later attempt's artifact also scores earlier bundles that were not
 * rerun, which a backfill dispatched only for the run's latest attempt relies on.
 */
export async function readTrustedQuality(
  saved: StoredArtifact,
  github: GithubRead,
  signal: AbortSignal,
): Promise<{ quality: StoredQuality; descriptor: Json } | null> {
  const own = Number(videoArtifactIdentity(saved.artifact.name)?.attempt);
  const family = qualityFamily(saved);
  if (!Number.isSafeInteger(own) || own < 1 || !family) return null;
  let latest = own;
  let unreadable: Awaited<ReturnType<typeof attemptQuality>> = null;
  for (let attempt = own; attempt <= latest; attempt += 1) {
    const found = await attemptQuality(
      saved,
      `${family}-${saved.runId}-${attempt}`,
      github,
      signal,
    );
    if (found && judged(found.quality)) return found;
    unreadable ??= found;
    if (attempt === own) {
      const response = await github(`/actions/runs/${saved.runId}`, signal);
      if (!response.ok) throw new Error('Video run unavailable');
      const { run_attempt: runAttempt } = await response.json();
      if (Number.isSafeInteger(runAttempt)) latest = runAttempt;
    }
  }
  return unreadable;
}

async function attemptQuality(
  saved: StoredArtifact,
  name: string,
  github: GithubRead,
  signal: AbortSignal,
): Promise<{ quality: StoredQuality; descriptor: Json } | null> {
  const artifact = await trustedQualityArtifact(name, github, signal);
  if (!artifact) return null;
  const files = await artifactFiles(artifact, github, signal, qualityFile);
  const { attachment, descriptor, attachmentSha256 } = await verifiedQualityFiles((file) => {
    const bytes = files.get(file);
    return bytes && new Blob([new Uint8Array(bytes)]);
  });
  const quality = verifiedQuality(attachment, descriptor, saved, attachmentSha256);
  // An attachment that never mentions this artifact has nothing to attach.
  if (!judged(quality) && !quality.unreadable) return null;
  return {
    descriptor,
    quality: {
      version: 1,
      runId: saved.runId,
      artifactId: saved.artifact.id,
      source: {
        artifactId: artifact.id,
        name: artifact.name,
        workflowRunId: artifact.workflow_run!.id,
      },
      ...quality,
    },
  };
}

export async function qualityWithStoredReferences(
  saved: StoredArtifact,
  github: GithubRead,
  signal: AbortSignal,
): Promise<StoredQuality | null> {
  const found = await readTrustedQuality(saved, github, signal);
  if (!found || !judged(found.quality)) return null;
  const repository = text(at(found.descriptor, 'release', 'repository'));
  const tag = text(at(found.descriptor, 'release', 'tag'));
  if (repository !== GITHUB_REPO_FULL || !/^[\w.-]+$/u.test(tag))
    throw new Error('Reference release is not in the public InferenceX repository');
  const urls = new Map<string, string>();
  for (const { reference } of found.quality.pairs) {
    if (urls.has(reference.media_sha256)) continue;
    const url = await storeReferenceMedia(
      reference.media_sha256,
      reference.media_path,
      async () => {
        const response = await fetch(
          `https://github.com/${repository}/releases/download/${tag}/${reference.media_path}`,
          { signal },
        );
        if (!response.ok) throw new Error('Reference media unavailable');
        return verifiedReference(found.descriptor, reference, await response.blob());
      },
      signal,
    );
    urls.set(reference.media_sha256, url);
  }
  return {
    ...found.quality,
    pairs: found.quality.pairs.map((pair) => ({
      ...pair,
      reference: { ...pair.reference, url: urls.get(pair.reference.media_sha256)! },
    })),
  };
}

export async function publishVideoQuality(
  saved: StoredArtifact,
  github: GithubRead,
  signal: AbortSignal,
): Promise<StoredQuality | null> {
  const family = qualityFamily(saved);
  if (!family) return null;
  const existing = await readStoredQuality(saved.runId, saved.artifact, family);
  if (existing) return existing;
  const quality = await qualityWithStoredReferences(saved, github, signal);
  return quality && storeVideoQuality(saved.artifact, quality, signal);
}

const LIVE_QUALITY_TTL_MS = 300_000;
const LIVE_QUALITY_LIMIT = 32;
const liveQuality = new Map<
  string,
  { expires: number; shared: SharedRead<StoredQuality | null> }
>();

/**
 * Trusted quality of an unstored run for public live reads. Hits and misses are reused briefly so
 * repeated views do not spend the GitHub token; a newly uploaded artifact appears after the TTL.
 */
export function liveTrustedQuality(
  saved: StoredArtifact,
  github: GithubRead,
  signal: AbortSignal,
): Promise<StoredQuality | null> {
  const key = `${saved.runId}:${saved.artifact.id}`;
  const cached = liveQuality.get(key);
  if (cached && cached.expires > Date.now() && cached.shared.joinable())
    return cached.shared.join(signal);
  signal.throwIfAborted();
  liveQuality.delete(key);
  while (liveQuality.size >= LIVE_QUALITY_LIMIT)
    liveQuality.delete(liveQuality.keys().next().value!);
  const shared = sharedRead((read) =>
    readTrustedQuality(saved, github, read).then((found) => found?.quality ?? null),
  );
  liveQuality.set(key, { expires: Date.now() + LIVE_QUALITY_TTL_MS, shared });
  shared.read.catch(() => {
    if (liveQuality.get(key)?.shared === shared) liveQuality.delete(key);
  });
  return shared.join(signal);
}

/**
 * Development replay of a downloaded Video Quality directory and the reference release MP4s,
 * verified like publication. Private local paths stop here.
 */
export async function readLocalVideoQuality(config: Json, artifacts: StoredArtifact[]) {
  const root = text(at(config, 'path'));
  const references = text(at(config, 'references'));
  if (!isAbsolute(root) || !isAbsolute(references))
    throw new Error('Quality replay needs absolute quality and reference directories');
  const files = new Map<string, Blob>();
  for (const name of await readdir(root))
    if (qualityFile(name))
      files.set(name, new Blob([new Uint8Array(await readFile(join(root, name)))]));
  const { attachment, descriptor, attachmentSha256 } = await verifiedQualityFiles((name) =>
    files.get(name),
  );
  const qualities: ArtifactQuality[] = artifacts.map((saved) =>
    verifiedQuality(attachment, descriptor, saved, attachmentSha256),
  );
  const media = new Map<string, Blob>();
  for (const { reference } of qualities.flatMap((quality) => quality.pairs))
    if (!media.has(reference.media_sha256))
      media.set(
        reference.media_sha256,
        await verifiedReference(
          descriptor,
          reference,
          new Blob([new Uint8Array(await readFile(join(references, reference.media_path)))]),
        ),
      );
  return { qualities, media };
}
