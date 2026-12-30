import { videoArtifactIdentity } from '@/components/video-benchmark/artifact-identity';
import { head, list, put, BlobNotFoundError } from '@vercel/blob';
import { archiveSources, type CIArtifact } from '@/components/video-benchmark/archive';
import { at, loadBundle, sha256, text, type Bundle } from '@/components/video-benchmark/bundle';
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
export const indexPath = (runId: string, artifact: CIArtifact) =>
  `${runPrefix(runId)}${artifact.name}_${artifact.id}.json`;
export const approvalPath = (runId: string, artifact: CIArtifact) =>
  `${PREFIX}/approvals/${runId}/${artifact.name}_${artifact.id}.json`;
/** Stored quality is keyed by artifact and family; h3-quality has no family suffix. */
export const qualityPath = (runId: string, artifact: CIArtifact, family: QualityArtifact) =>
  `${PREFIX}/quality/${runId}/${artifact.name}_${artifact.id}${family === 'h3-quality' ? '' : `.${family}`}.json`;
/** The SHA256 a stored object's URL is addressed by. */
export const objectSha256 = (url: string) =>
  /\/objects\/(?<sha>[a-f0-9]{64})\//u.exec(url)?.groups?.sha;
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

export function servedIndex(result: StoredArtifact, runId: string, artifactId: number) {
  if (result.storageVersion !== 1 || result.runId !== runId || result.artifact.id !== artifactId)
    throw new Error('Stored artifact identity mismatch');
  for (const source of result.sources)
    source.texts = source.texts.filter(
      ([path]) => path === 'report/index.html' || legacyTelemetry(path) || sourceSeal(path),
    );
  return result;
}

export async function readStoredArtifact(
  runId: string,
  artifact: CIArtifact,
): Promise<StoredArtifact | null> {
  if (!videoStorageEnabled()) return null;
  try {
    let url = artifact.indexUrl;
    if (!url) {
      const meta = await head(indexPath(runId, artifact));
      url = meta.url;
    }
    const response = await fetch(url, { signal: AbortSignal.timeout(30000) });
    if (!response.ok) throw new Error('Stored result unavailable');
    return servedIndex(await response.json(), runId, artifact.id);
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

export async function storeObjectOnce(
  path: string,
  body: () => Promise<Blob>,
  contentType: string,
  signal: AbortSignal,
) {
  try {
    return await head(path);
  } catch (error) {
    if (!(error instanceof BlobNotFoundError)) throw error;
  }
  return immutable(path, await body(), contentType, signal);
}

/** Content-addressed like candidate media; downloads only when the object is not stored yet. */
export async function storeReferenceMedia(
  mediaSha256: string,
  filename: string,
  download: () => Promise<Blob>,
  signal: AbortSignal,
): Promise<string> {
  const stored = await storeObjectOnce(
    `${PREFIX}/objects/${mediaSha256}/${filename}`,
    download,
    'video/mp4',
    signal,
  );
  return stored.url;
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
 * written before merge selections existed. Nothing writes it any more, and reading it is the one
 * permanent compatibility path: the entries it approves are never migrated.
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

export async function storedText(path: string): Promise<string | null> {
  let url: string;
  try {
    const metadata = await head(path);
    url = metadata.url;
  } catch (error) {
    if (error instanceof BlobNotFoundError) return null;
    throw error;
  }
  const response = await fetch(url, { signal: AbortSignal.timeout(30000) });
  if (!response.ok) throw new Error(`Stored document ${path} unavailable`);
  return response.text();
}

/** Whether `source` names a stored source of the same id and kind, sealed as the receipt says. */
function sealsStoredSource(source: PublicationSource, saved: StoredArtifact) {
  const stored = saved.sources.find(
    (item) => item.id === source.id && (item.kind ?? 'observation') === source.kind,
  );
  if (!stored) return false;
  return (
    source.sha256 ===
    (source.kind === 'fidelity'
      ? storedFidelityBundle(stored).comparisonSha256
      : storedBundle(stored).manifestSha256)
  );
}

/**
 * The receipt that approves `saved`, or null without one. The index and the receipt are both
 * immutable, so a read only binds each receipt source to the stored source of the same id and kind
 * by its seal: the manifest SHA256, or a version 1 fidelity source's comparison SHA256. The
 * receipt was verified in full when it was written.
 */
export async function readVideoPublication(
  runId: string,
  artifact: CIArtifact,
  saved: StoredArtifact,
): Promise<VideoPublicationReceipt | null> {
  if (!videoStorageEnabled()) return null;
  const stored = await storedText(approvalPath(runId, artifact));
  if (stored === null) return null;
  const receipt: VideoPublicationReceipt = JSON.parse(stored);
  // A receipt approves only when it names a merge run.
  if (
    typeof receipt.mergeRunId !== 'string' ||
    !/^[1-9]\d*$/u.test(receipt.mergeRunId) ||
    !Number.isSafeInteger(Number(receipt.mergeRunId))
  )
    return null;
  if (
    (receipt.version !== 1 && receipt.version !== 2) ||
    receipt.sources.length !== saved.sources.length ||
    !receipt.sources.every((source) => sealsStoredSource(source, saved))
  )
    throw new Error('Video publication receipt does not match its stored source');
  return receipt;
}

/**
 * The one check of an already stored copy before its approval: its manifest and its SHA256SUMS, by
 * the content address it is stored under, against the merge selection, then its serving evidence.
 */
export function requireSelectedSource(saved: StoredArtifact, selected: VideoPublicationSelection) {
  const seal = `/${PREFIX}/objects/${selected.sha256sumsSha256}/SHA256SUMS`;
  if (
    saved.sources.length !== 1 ||
    storedBundle(saved.sources[0]).manifestSha256 !== selected.manifestSha256 ||
    !saved.sources[0].assets.some(([path, { url }]) => path === 'SHA256SUMS' && url.endsWith(seal))
  )
    throw new Error('Stored source differs from the merge selection');
  servingCells(storedBundle(saved.sources[0]));
}

export function publicationReceipt(
  saved: StoredArtifact,
  mergeRunId: string,
  { manifestSha256, sha256sumsSha256 }: VideoPublicationSelection,
): VideoPublicationReceipt {
  const bundle = storedBundle(saved.sources[0]);
  return {
    version: 2,
    runId: saved.runId,
    artifactId: saved.artifact.id,
    artifactName: saved.artifact.name,
    artifactDigest: saved.artifact.digest ?? null,
    mergeRunId,
    selected: { manifestSha256, sha256sumsSha256 },
    sources: [
      {
        id: saved.sources[0].id,
        kind: 'observation',
        sha256: bundle.manifestSha256,
        checkoutSha: text(at(bundle.manifest, 'git_commit')),
      },
    ],
  };
}

/**
 * The only writer of a Blob approval: a merge run approves the stored bundle that its selection
 * names. The caller has checked that bundle against the selection and validated its serving
 * evidence, in `storeVideoArtifact` or `requireSelectedSource`. The first receipt wins: a repeat
 * with the same merge run and selection reuses it, and any other stored receipt refuses the
 * approval.
 */
export async function approveVideoPublication(
  saved: StoredArtifact,
  mergeRunId: string,
  selected: VideoPublicationSelection,
  signal: AbortSignal,
): Promise<VideoPublicationReceipt> {
  const { runId, artifact } = saved;
  const receipt = publicationReceipt(saved, mergeRunId, selected);
  const body = JSON.stringify(receipt);
  const existing = await storedText(approvalPath(runId, artifact));
  if (existing === null) {
    await immutable(approvalPath(runId, artifact), body, 'application/json', signal);
    // A concurrent approval may have written first, so the stored bytes must be these.
    if ((await storedText(approvalPath(runId, artifact))) !== body)
      throw new Error('Video publication receipt readback mismatch');
  } else if (existing !== body)
    throw new Error('Video publication already has a different merge identity');
  return receipt;
}

export interface VerifiedBundle {
  id: string;
  bundle: Bundle;
}

export async function verifySelectedBundle(
  artifact: CIArtifact,
  zip: Blob,
  selected: VideoPublicationSelection,
): Promise<VerifiedBundle> {
  const sources = await archiveSources(zip, artifact);
  if (sources.length !== 1) throw new Error('A merge selection names one observation bundle');
  const [source] = sources;
  const bundle = await loadBundle(source.read);
  if (
    bundle.checksums.get('manifest.json') !== selected.manifestSha256 ||
    (await sha256(bundle.files.get('SHA256SUMS')!)) !== selected.sha256sumsSha256
  )
    throw new Error('Bundle differs from the merge selection');
  servingCells(bundle);
  return { id: source.id, bundle };
}

export async function uploadedIndex(
  runId: string,
  artifact: CIArtifact,
  { id, bundle }: VerifiedBundle,
  upload: (
    path: string,
    body: Blob,
    contentType: string,
  ) => Promise<{ url: string; downloadUrl: string }>,
): Promise<StoredArtifact> {
  const uploads = new Map<string, Promise<{ url: string; downloadUrl: string }>>();
  const assets: StoredSource['assets'] = [];
  const files = [...bundle.files];
  for (let start = 0; start < files.length; start += 8) {
    const batch = await Promise.allSettled(
      files.slice(start, start + 8).map(async ([path, body]) => {
        const hash = bundle.checksums.get(path) ?? (await sha256(body));
        const key = `${PREFIX}/objects/${hash}/${path.split('/').at(-1)}`;
        let stored = uploads.get(key);
        if (!stored) {
          stored = upload(
            key,
            body,
            path.endsWith('.mp4') ? 'video/mp4' : 'application/octet-stream',
          );
          uploads.set(key, stored);
        }
        const saved = await stored;
        const asset: StoredSource['assets'][number] = [
          path,
          { url: saved.url, downloadUrl: saved.downloadUrl },
        ];
        return asset;
      }),
    );
    for (const result of batch) {
      if (result.status === 'rejected') throw result.reason;
      assets.push(result.value);
    }
  }
  const texts: StoredSource['texts'] = [];
  for (const [path, body] of bundle.files) {
    if (path === 'report/index.html' || (!bundle.result && legacyTelemetry(path)))
      texts.push([path, await body.text()]);
  }
  return {
    storageVersion: 1,
    runId,
    artifact: { ...artifact, stored: true },
    sources: [
      {
        id,
        documents: [...bundle.documents],
        checksums: [...bundle.checksums],
        assets,
        texts,
      },
    ],
  };
}

/**
 * Stores the one observation bundle a merge selection names. The ZIP is checked against the
 * selection and its serving evidence is validated here, before the first write.
 */
export async function storeVideoArtifact(
  runId: string,
  artifact: CIArtifact,
  zip: Blob,
  signal: AbortSignal,
  selected: VideoPublicationSelection,
): Promise<StoredArtifact> {
  const result = await uploadedIndex(
    runId,
    artifact,
    await verifySelectedBundle(artifact, zip, selected),
    (path, body, contentType) => immutable(path, body, contentType, signal),
  );
  await immutable(indexPath(runId, artifact), JSON.stringify(result), 'application/json', signal);
  return result;
}

/**
 * Map each original MP4 SHA256 to its derived media (web rendition, poster) from one listing.
 * A receipt is written only after its validated upload, so its path alone identifies the
 * object. Keep the first receipt per profile. A legacy preview can serve playback until
 * backfill reaches it, but cannot mark the current profile done.
 */
export async function derivedMedia({ currentOnly = false } = {}): Promise<
  Map<string, DerivedMedia>
> {
  const media = new Map<string, DerivedMedia>();
  if (!videoStorageEnabled()) return media;
  const fallback = new Map<string, string>();
  let cursor: string | undefined;
  do {
    const batch = await list({ prefix: renditionsPrefix, cursor });
    for (const blob of batch.blobs) {
      const match =
        /^h3-video-media\/v1\/renditions\/(?<source>[a-f0-9]{64})\/(?<profile>[^/]+)\/(?<output>[a-f0-9]{64})\.json$/u.exec(
          blob.pathname,
        )?.groups;
      if (match?.profile === 'web-h264-crf23' && !currentOnly && !fallback.has(match.source)) {
        const path = `/${PREFIX}/objects/${match.output}/${match.profile}.mp4`;
        fallback.set(match.source, new URL(path, blob.url).href);
      }
      if (!match || !isMediaProfile(match.profile)) continue;
      const { field } = MEDIA_PROFILES[match.profile];
      const derived = media.get(match.source) ?? {};
      if (derived[field]) continue;
      derived[field] = new URL(`/${derivedMediaPath(match.profile, match.output)}`, blob.url).href;
      media.set(match.source, derived);
    }
    cursor = batch.hasMore ? batch.cursor : undefined;
  } while (cursor);
  for (const [source, previewUrl] of fallback)
    if (!media.get(source)?.previewUrl) media.set(source, { ...media.get(source), previewUrl });
  return media;
}
