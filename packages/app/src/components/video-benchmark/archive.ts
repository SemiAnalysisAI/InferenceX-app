import { videoArtifactIdentity } from './artifact-identity';
import { at, safePath, sha256, text, type Json } from './bundle';

export interface CIArtifact {
  id: number;
  name: string;
  expired: boolean;
  size_in_bytes: number;
  digest?: string;
  workflow_run?: { id: number; head_sha: string };
  stored?: boolean;
  indexUrl?: string;
}
export interface CIRun {
  id: number;
  name: string;
  run_attempt: number;
  head_sha: string;
  created_at: string;
  status: string;
  conclusion: string | null;
  html_url: string;
}

/** The one result bundle of a GitHub artifact ZIP, bound to the artifact's digest and identity. */
export async function archiveSource(blob: Blob, artifact: CIArtifact) {
  if (artifact.digest !== `sha256:${await sha256(blob)}`)
    throw new Error('GitHub artifact digest mismatch');
  const { unzipSync } = await import('fflate');
  let total = 0;
  const names = new Set<string>();
  const files = unzipSync(new Uint8Array(await blob.arrayBuffer()), {
    filter(file) {
      if (file.name.endsWith('/')) return false;
      safePath(file.name);
      if (names.has(file.name)) throw new Error('Duplicate archive path');
      names.add(file.name);
      total += file.originalSize;
      if (names.size > 4000 || file.originalSize > 512 * 1024 ** 2 || total > 1024 ** 3)
        throw new Error('Expanded archive exceeds browser memory limit');
      return true;
    },
  });
  const read = (path: string) => {
    const bytes = files[safePath(path)];
    if (!bytes) throw new Error(`Missing artifact file: ${path}`);
    return new Blob([new Uint8Array(bytes).buffer]);
  };
  const manifest: Json = JSON.parse(await read('manifest.json').text());
  verifyManifestIdentity(manifest, artifact);
  return { id: text(at(manifest, 'run_id')), read: (path: string) => Promise.resolve(read(path)) };
}

/** Binds a root manifest to the GitHub artifact name, run attempt and workflow revision. */
export function verifyManifestIdentity(manifest: Json, artifact: CIArtifact) {
  const identity = videoArtifactIdentity(artifact.name);
  if (
    !identity ||
    at(manifest, 'run_id') !== identity.run ||
    at(manifest, 'run_attempt') !== identity.attempt ||
    ((identity.configuration || at(manifest, 'artifact_name') !== null) &&
      at(manifest, 'artifact_name') !== artifact.name) ||
    (artifact.workflow_run !== undefined &&
      (String(artifact.workflow_run.id) !== identity.run ||
        ((identity.configuration || at(manifest, 'ci', 'head_sha') !== null) &&
          // A dispatched run tests ci.head_sha on the workflow at ci.workflow_sha, which GitHub reports.
          ![at(manifest, 'ci', 'head_sha'), at(manifest, 'ci', 'workflow_sha')].includes(
            artifact.workflow_run.head_sha,
          ))))
  )
    throw new Error('Manifest and GitHub artifact identify different runs');
}
