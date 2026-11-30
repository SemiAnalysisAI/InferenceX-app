import { videoArtifactIdentity } from '@/components/video-benchmark/artifact-identity';
import { head, list, put, BlobNotFoundError } from '@vercel/blob';
import { archiveSources, type CIArtifact } from '@/components/video-benchmark/archive';
import {
  at,
  loadBundle,
  number,
  ROLES,
  rows,
  sha256,
  text,
} from '@/components/video-benchmark/bundle';
import { loadFidelityBundle, type FidelityBundle } from '@/components/video-benchmark/fidelity';
import {
  storedBundle,
  storedFidelityBundle,
  withQuality,
  type StoredArtifact,
  type StoredQuality,
  type StoredSource,
} from '@/components/video-benchmark/stored';
import { servingCells } from '@/components/video-benchmark/serving';
import {
  QUALITY_ARTIFACTS,
  qualityFamily,
  type QualityArtifact,
} from '@/components/video-benchmark/quality-family';
import {
  isMediaProfile,
  MEDIA_PROFILES,
  type DerivedMedia,
  type MediaProfile,
} from './video-renditions';

export const PREFIX = 'h3-video-media/v1';
export const videoStorageEnabled = () => Boolean(process.env.BLOB_READ_WRITE_TOKEN);
const runPrefix = (runId: string) => `${PREFIX}/runs/${runId}/`;
export const approvalPath = (runId: string, artifact: CIArtifact) =>
  `${PREFIX}/approvals/${runId}/${artifact.name}_${artifact.id}.json`;
/** Stored quality is keyed by artifact and family; h3-quality has no family suffix. */
const qualityPath = (runId: string, artifact: CIArtifact, family: QualityArtifact) =>
  `${PREFIX}/quality/${runId}/${artifact.name}_${artifact.id}${family === 'h3-quality' ? '' : `.${family}`}.json`;
const renditionsPrefix = `${PREFIX}/renditions/`;
/** Content-addressed by the derived output, like every other stored object. */
export const derivedMediaPath = (profile: MediaProfile, outputSha256: string) =>
  `${PREFIX}/objects/${outputSha256}/${profile}.${MEDIA_PROFILES[profile].extension}`;
/** The output hash in the receipt path lets one listing resolve every derived media URL. */
export const derivedReceiptPath = (
  profile: MediaProfile,
  sourceSha256: string,
  outputSha256: string,
) => `${renditionsPrefix}${sourceSha256}/${profile}/${outputSha256}.json`;
const sourceSeal = (path: string) => /^sources\/[1-9]\d*\/original-SHA256SUMS$/u.test(path);
const legacyTelemetry = (path: string) =>
  /^gpu\/supervisor\/(?:baseline|candidate)\/telemetry\.jsonl$/u.test(path);

export async function storedArtifacts(runId: string): Promise<CIArtifact[]> {
  if (!videoStorageEnabled()) return [];
  const result: CIArtifact[] = [];
  let cursor: string | undefined;
  do {
    const page = await list({ prefix: runPrefix(runId), cursor });
    for (const blob of page.blobs) {
      const match = /\/(?<name>[^/]+)_(?<id>[1-9]\d*)\.json$/u.exec(blob.pathname);
      if (match?.groups && videoArtifactIdentity(match.groups.name)?.run === runId)
        result.push({
          id: Number(match.groups.id),
          name: match.groups.name,
          expired: false,
          size_in_bytes: 0,
          stored: true,
          indexUrl: blob.url,
        });
    }
    cursor = page.hasMore ? page.cursor : undefined;
  } while (cursor);
  return result;
}

async function verifyPublishedSources(bundle: FidelityBundle, signal: AbortSignal) {
  const comparison = bundle.comparison;
  const roles = new Set<string>();
  const media = new Map<string, StoredSource['assets'][number][1]>();
  for (const reference of rows(at(comparison, 'source_artifacts'))) {
    const id = number(at(reference, 'ci', 'databaseId'));
    const artifactId = number(at(reference, 'artifact', 'id'));
    const name = text(at(reference, 'artifact', 'name'));
    const identity = videoArtifactIdentity(name);
    if (
      !Number.isSafeInteger(id) ||
      !id ||
      !Number.isSafeInteger(artifactId) ||
      !artifactId ||
      identity?.run !== String(id) ||
      identity?.attempt !== String(number(at(reference, 'ci', 'runAttempt'))) ||
      name.startsWith('h3-fidelity-')
    )
      throw new Error('Invalid original fidelity artifact');
    const saved = await readStoredArtifact(String(id), {
      id: artifactId,
      name,
      expired: false,
      size_in_bytes: 0,
    });
    const source = saved?.sources.find((item) => item.id === String(id) && !item.kind);
    if (!source || saved?.artifact.digest !== at(reference, 'artifact', 'digest'))
      throw new Error('Fidelity media requires an already published original source');
    const original = storedBundle(source);
    servingCells(original);
    const revision = at(original.manifest, 'ci', 'head_sha') ?? at(original.manifest, 'git_commit');
    if (
      revision !== at(reference, 'ci', 'headSha') ||
      revision !== at(reference, 'artifact', 'workflow_run', 'head_sha') ||
      at(reference, 'artifact', 'workflow_run', 'id') !== id
    )
      throw new Error('Fidelity original source revision mismatch');
    const sealUrl = source.assets.find(([path]) => path === 'SHA256SUMS')?.[1].url;
    if (!sealUrl) throw new Error('Original source seal unavailable');
    const seal = await fetch(sealUrl, { signal });
    if (!seal.ok || (await sha256(await seal.blob())) !== at(reference, 'source_seal_sha256'))
      throw new Error('Fidelity original source seal mismatch');
    const role = ROLES.find(
      (candidateRole) =>
        at(comparison, candidateRole, 'run_bundle_sha256') ===
        original.checksums.get('gpu/c1/baseline/run.json'),
    );
    if (!role || roles.has(role))
      throw new Error('Fidelity roles do not match the original C1 runs');
    roles.add(role);
    const hashes = new Set<string>();
    for (const [path, hash] of original.checksums) {
      if (!/^gpu\/c1\/baseline\/artifacts\/[^/]+\.mp4$/u.test(path)) continue;
      const asset = source.assets.find(([assetPath]) => assetPath === path)?.[1];
      if (asset) {
        hashes.add(hash);
        media.set(hash, asset);
      }
    }
    for (const slot of rows(at(comparison, 'slots'))) {
      const hash = at(slot, role, 'sha256');
      if (text(at(slot, role, 'artifact_path')) && !hashes.has(text(hash)))
        throw new Error('Fidelity media was not published in the original C1 source');
    }
  }
  if (roles.size !== 2) throw new Error('Both original fidelity sources are required');
  return media;
}
export async function readStoredArtifact(
  runId: string,
  artifact: CIArtifact,
): Promise<StoredArtifact | null> {
  if (!videoStorageEnabled()) return null;
  try {
    let url = artifact.indexUrl;
    if (!url) {
      const meta = await head(`${runPrefix(runId)}${artifact.name}_${artifact.id}.json`);
      url = meta.url;
    }
    const response = await fetch(url, { signal: AbortSignal.timeout(30000) });
    if (!response.ok) throw new Error('Stored result unavailable');
    const result: StoredArtifact = await response.json();
    if (result.storageVersion !== 1 || result.runId !== runId || result.artifact.id !== artifact.id)
      throw new Error('Stored artifact identity mismatch');
    for (const source of result.sources)
      source.texts = source.texts.filter(
        ([path]) => path === 'report/index.html' || legacyTelemetry(path) || sourceSeal(path),
      );
    return result;
  } catch (error) {
    if (error instanceof BlobNotFoundError) return null;
    throw error;
  }
}
/** The artifact's stored attachment from this quality family, or null before one is published. */
export async function readStoredQuality(
  runId: string,
  artifact: CIArtifact,
  family: QualityArtifact,
): Promise<StoredQuality | null> {
  if (!videoStorageEnabled()) return null;
  let metadata: Awaited<ReturnType<typeof head>>;
  try {
    metadata = await head(qualityPath(runId, artifact, family));
  } catch (error) {
    if (error instanceof BlobNotFoundError) return null;
    throw error;
  }
  const response = await fetch(metadata.url, { signal: AbortSignal.timeout(30000) });
  if (!response.ok) throw new Error('Stored quality unavailable');
  const quality: StoredQuality = await response.json();
  if (quality.version !== 1 || quality.runId !== runId || quality.artifactId !== artifact.id)
    throw new Error('Stored quality identity mismatch');
  return quality;
}

/**
 * The stored index with its quality attachment, which is stored apart from the immutable index.
 * Quality is optional, so a failed quality read still returns the index, marked incomplete so
 * callers neither cache it nor hide the published media.
 */
export async function readPublishedArtifact(
  runId: string,
  artifact: CIArtifact,
): Promise<{ saved: StoredArtifact | null; complete: boolean }> {
  const [saved, shared] = await Promise.all([
    readStoredArtifact(runId, artifact),
    readStoredQuality(runId, artifact, 'h3-quality').catch(() => undefined),
  ]);
  // Only a result of another family waits for its index to pick its attachment.
  const family = saved ? qualityFamily(saved) : 'h3-quality';
  const quality =
    family === 'h3-quality'
      ? shared
      : family && (await readStoredQuality(runId, artifact, family).catch(() => undefined));
  return {
    saved: saved && quality ? withQuality(saved, quality) : saved,
    complete: quality !== undefined,
  };
}

/** First write wins; a later attachment for the same artifact reads back the stored one. */
export async function storeVideoQuality(
  artifact: CIArtifact,
  quality: StoredQuality,
  signal: AbortSignal,
): Promise<StoredQuality> {
  const family = QUALITY_ARTIFACTS.find((prefix) => quality.source.name.startsWith(`${prefix}-`));
  if (!family) throw new Error('Unknown quality artifact family');
  await immutable(
    qualityPath(quality.runId, artifact, family),
    JSON.stringify(quality),
    'application/json',
    signal,
  );
  const written = await readStoredQuality(quality.runId, artifact, family);
  if (!written) throw new Error('Stored quality readback failed');
  return written;
}

/** Content-addressed like candidate media; downloads only when the object is not stored yet. */
export async function storeReferenceMedia(
  mediaSha256: string,
  filename: string,
  download: () => Promise<Blob>,
  signal: AbortSignal,
): Promise<string> {
  const path = `${PREFIX}/objects/${mediaSha256}/${filename}`;
  try {
    const stored = await head(path);
    return stored.url;
  } catch (error) {
    if (!(error instanceof BlobNotFoundError)) throw error;
  }
  const uploaded = await immutable(path, await download(), 'video/mp4', signal);
  return uploaded.url;
}
export async function immutable(
  path: string,
  body: Blob | string,
  contentType: string,
  signal: AbortSignal,
) {
  try {
    return await put(path, body, {
      access: 'public',
      addRandomSuffix: false,
      allowOverwrite: false,
      contentType,
      cacheControlMaxAge: 31536000,
      abortSignal: signal,
    });
  } catch (error) {
    try {
      return await head(path);
    } catch {
      throw error;
    }
  }
}

interface PublicationSource {
  id: string;
  kind: 'observation' | 'fidelity';
  sha256: string;
  checkoutSha: string;
}

/** The digests a merge selection names for one bundle. */
export interface VideoPublicationSelection {
  manifestSha256: string;
  sha256sumsSha256: string;
}

/**
 * Version 2 carries the merge run and the selection it was verified against. Version 1 was
 * written before merge selections existed; nothing writes it any more.
 */
export interface VideoPublicationReceipt {
  version: 1 | 2;
  runId: string;
  artifactId: number;
  artifactName: string;
  artifactDigest: string | null;
  mergeRunId: string | null;
  selected?: VideoPublicationSelection;
  sources: PublicationSource[];
}

function publicationSources(saved: StoredArtifact): PublicationSource[] {
  if (saved.sources.length === 0) throw new Error('Video publication has no source');
  return saved.sources
    .map((source) => {
      let sha: string;
      let checkout: string;
      if (source.kind === 'fidelity') {
        const bundle = storedFidelityBundle(source);
        sha = bundle.comparisonSha256;
        checkout = text(at(bundle.comparison, 'producer', 'git_commit'));
      } else {
        const bundle = storedBundle(source);
        servingCells(bundle);
        sha = bundle.manifestSha256;
        checkout = text(at(bundle.manifest, 'git_commit'));
      }
      if (!/^[a-f0-9]{64}$/u.test(sha) || !/^[a-f0-9]{40}$/u.test(checkout))
        throw new Error('Video publication source seal is invalid');
      return {
        id: source.id,
        kind: source.kind === 'fidelity' ? ('fidelity' as const) : ('observation' as const),
        sha256: sha,
        checkoutSha: checkout,
      };
    })
    .toSorted((a, b) => a.id.localeCompare(b.id) || a.kind.localeCompare(b.kind));
}

function expectedReceipt(
  runId: string,
  artifact: CIArtifact,
  saved: StoredArtifact,
  mergeRunId: string,
  selected?: VideoPublicationSelection,
): VideoPublicationReceipt {
  if (
    saved.runId !== runId ||
    saved.artifact.id !== artifact.id ||
    saved.artifact.name !== artifact.name ||
    (artifact.digest !== undefined && saved.artifact.digest !== artifact.digest)
  )
    throw new Error('Stored video source does not match the GitHub artifact');
  const identity = {
    runId,
    artifactId: artifact.id,
    artifactName: artifact.name,
    artifactDigest: saved.artifact.digest ?? null,
    mergeRunId,
  };
  const sources = publicationSources(saved);
  if (!selected) return { version: 1, ...identity, sources };
  const { manifestSha256, sha256sumsSha256 } = selected;
  if (
    sources.length !== 1 ||
    sources[0].id !== runId ||
    sources[0].kind !== 'observation' ||
    sources[0].sha256 !== manifestSha256 ||
    !/^[a-f0-9]{64}$/u.test(String(sha256sumsSha256))
  )
    throw new Error('Stored source differs from the selected manifest');
  return { version: 2, ...identity, selected: { manifestSha256, sha256sumsSha256 }, sources };
}

export async function readVideoPublication(
  runId: string,
  artifact: CIArtifact,
  saved: StoredArtifact,
): Promise<VideoPublicationReceipt | null> {
  if (!videoStorageEnabled()) return null;
  if (
    videoArtifactIdentity(artifact.name)?.run !== runId ||
    !Number.isSafeInteger(artifact.id) ||
    artifact.id <= 0
  )
    throw new Error('Invalid video publication identity');
  let url: string;
  try {
    const metadata = await head(approvalPath(runId, artifact));
    url = metadata.url;
  } catch (error) {
    if (error instanceof BlobNotFoundError) return null;
    throw error;
  }
  const response = await fetch(url, { signal: AbortSignal.timeout(30000) });
  if (!response.ok) throw new Error('Video publication receipt unavailable');
  const receipt: VideoPublicationReceipt = await response.json();
  // A receipt approves only when it names a merge run.
  if (
    typeof receipt.mergeRunId !== 'string' ||
    !/^[1-9]\d*$/u.test(receipt.mergeRunId) ||
    !Number.isSafeInteger(Number(receipt.mergeRunId))
  )
    return null;
  const expected = expectedReceipt(
    runId,
    artifact,
    saved,
    receipt.mergeRunId,
    receipt.version === 2 ? receipt.selected : undefined,
  );
  if (JSON.stringify(receipt) !== JSON.stringify(expected))
    throw new Error('Video publication receipt does not match its stored source');
  return receipt;
}

/**
 * The only writer of an approval: a merge run approves the bundle its selection names. The stored
 * manifest and SHA256SUMS must be the selected ones before the receipt is written or reused.
 */
export async function approveVideoPublication(
  runId: string,
  artifact: CIArtifact,
  saved: StoredArtifact,
  mergeRunId: string,
  signal: AbortSignal,
  selected: VideoPublicationSelection,
): Promise<VideoPublicationReceipt> {
  const expected = expectedReceipt(runId, artifact, saved, mergeRunId, selected);
  const sealUrl = saved.sources[0].assets.find(([path]) => path === 'SHA256SUMS')?.[1].url;
  const seal = sealUrl ? await fetch(sealUrl, { signal }) : null;
  if (!seal?.ok || (await sha256(await seal.blob())) !== selected.sha256sumsSha256)
    throw new Error('Stored source differs from the selected SHA256SUMS');
  const existing = await readVideoPublication(runId, artifact, saved);
  if (existing) {
    if (JSON.stringify(existing) !== JSON.stringify(expected))
      throw new Error('Video publication already has a different merge identity');
    return existing;
  }
  await immutable(
    approvalPath(runId, artifact),
    JSON.stringify(expected),
    'application/json',
    signal,
  );
  const written = await readVideoPublication(runId, artifact, saved);
  if (!written || JSON.stringify(written) !== JSON.stringify(expected))
    throw new Error('Video publication receipt readback mismatch');
  return written;
}

export async function storeVideoArtifact(
  runId: string,
  artifact: CIArtifact,
  zip: Blob,
  signal: AbortSignal,
  selected?: VideoPublicationSelection,
): Promise<StoredArtifact> {
  const sources: StoredSource[] = [];
  const uploads = new Map<string, Promise<{ url: string; downloadUrl: string }>>();
  const archived = await archiveSources(zip, artifact);
  for (const source of archived) {
    const fidelity = 'kind' in source && source.kind === 'fidelity';
    const fidelityBundle = fidelity ? await loadFidelityBundle(source.read, source.id) : null;
    const bundle = fidelityBundle ?? (await loadBundle(source.read));
    // A merge selection names one observation bundle. Any other is refused before the first write.
    if (selected) {
      if (
        archived.length !== 1 ||
        fidelity ||
        source.id !== runId ||
        bundle.checksums.get('manifest.json') !== selected.manifestSha256
      )
        throw new Error('Bundle differs from the selected manifest');
      const seal = bundle.files.get('SHA256SUMS');
      if (!seal || (await sha256(seal)) !== selected.sha256sumsSha256)
        throw new Error('Bundle differs from the selected SHA256SUMS');
    }
    const publishedMedia = fidelityBundle
      ? await verifyPublishedSources(fidelityBundle, signal)
      : null;
    const assets: StoredSource['assets'] = [];
    const files = [...bundle.files];
    for (let start = 0; start < files.length; start += 8) {
      const batch = await Promise.allSettled(
        files.slice(start, start + 8).map(async ([path, body]) => {
          const hash = bundle.checksums.get(path) ?? (await sha256(body));
          const original = path.endsWith('.mp4') ? publishedMedia?.get(hash) : undefined;
          if (original) {
            assets.push([path, original]);
            return;
          }
          const key = `${PREFIX}/objects/${hash}/${path.split('/').at(-1)}`;
          let upload = uploads.get(key);
          if (!upload) {
            upload = immutable(
              key,
              body,
              path.endsWith('.mp4') ? 'video/mp4' : 'application/octet-stream',
              signal,
            );
            uploads.set(key, upload);
          }
          const saved = await upload;
          assets.push([path, { url: saved.url, downloadUrl: saved.downloadUrl }]);
        }),
      );
      const failed = batch.find((result) => result.status === 'rejected');
      if (failed) throw failed.reason;
    }
    const texts: StoredSource['texts'] = [];
    for (const [path, body] of bundle.files) {
      if (
        path === 'report/index.html' ||
        (fidelity && sourceSeal(path)) ||
        (!('result' in bundle && bundle.result) && legacyTelemetry(path))
      )
        texts.push([path, await body.text()]);
    }
    sources.push({
      id: source.id,
      ...(fidelity ? { kind: 'fidelity' as const } : {}),
      documents: [...bundle.documents],
      checksums: [...bundle.checksums],
      assets,
      texts,
    });
  }
  const result: StoredArtifact = {
    storageVersion: 1,
    runId,
    artifact: { ...artifact, stored: true },
    sources,
  };
  await immutable(
    `${runPrefix(runId)}${artifact.name}_${artifact.id}.json`,
    JSON.stringify(result),
    'application/json',
    signal,
  );
  return result;
}

/**
 * Map each original MP4 SHA256 to its derived media (web rendition, poster) from one listing.
 * A receipt is written only after its validated upload, so its path alone identifies the
 * object. The first listed receipt of a profile wins; unknown profiles are ignored.
 */
export async function derivedMedia(): Promise<Map<string, DerivedMedia>> {
  const media = new Map<string, DerivedMedia>();
  if (!videoStorageEnabled()) return media;
  let cursor: string | undefined;
  do {
    const batch = await list({ prefix: renditionsPrefix, cursor });
    for (const blob of batch.blobs) {
      const match =
        /^h3-video-media\/v1\/renditions\/(?<source>[a-f0-9]{64})\/(?<profile>[^/]+)\/(?<output>[a-f0-9]{64})\.json$/u.exec(
          blob.pathname,
        )?.groups;
      if (!match || !isMediaProfile(match.profile)) continue;
      const { field } = MEDIA_PROFILES[match.profile];
      const derived = media.get(match.source) ?? {};
      if (derived[field]) continue;
      derived[field] = new URL(`/${derivedMediaPath(match.profile, match.output)}`, blob.url).href;
      media.set(match.source, derived);
    }
    cursor = batch.hasMore ? batch.cursor : undefined;
  } while (cursor);
  return media;
}
