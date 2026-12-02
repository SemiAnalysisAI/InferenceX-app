import { createHash } from 'node:crypto';
import { strToU8, zipSync } from 'fflate';
import { describe, expect, it } from 'bun:test';
import { archiveSource, type CIArtifact } from './archive';
import { loadBundle } from './bundle';
const artifact = { id: 20, name: 'h3-video-10-1', expired: false, size_in_bytes: 0 };
const hash = (value: string) => createHash('sha256').update(value).digest('hex');
function archive(files: Record<string, string>) {
  return new Blob([
    zipSync(Object.fromEntries(Object.entries(files).map(([k, v]) => [k, strToU8(v)]))).buffer,
  ]);
}
/** Opens the ZIP under the digest GitHub reports for exactly these bytes. */
async function open(blob: Blob, metadata: Omit<CIArtifact, 'digest'>) {
  const bytes = new Uint8Array(await blob.arrayBuffer());
  const digest = `sha256:${createHash('sha256').update(bytes).digest('hex')}`;
  return archiveSource(blob, { ...metadata, digest });
}
describe('CI ZIP import', () => {
  it('verifies and opens a legacy CI artifact', async () => {
    const manifest = JSON.stringify({
      schema_version: 1,
      run_id: '10',
      run_attempt: '1',
      git_commit: 'a'.repeat(40),
      ci: { repository: 'SemiAnalysisAI/InferenceX' },
    });
    const blob = archive({
      'manifest.json': manifest,
      SHA256SUMS: `${hash(manifest)}  manifest.json\n`,
    });
    const source = await open(blob, artifact);
    expect(source.id).toBe('10');
    const bundle = await loadBundle(source.read);
    expect(bundle.manifestSha256).toBe(hash(manifest));
  });
  it('binds each native matrix artifact to its sealed name, run attempt and workflow revision', async () => {
    const name = `h3-results-10-2-${'c'.repeat(64)}`;
    const manifest = JSON.stringify({
      run_id: '10',
      run_attempt: '2',
      git_commit: 'd'.repeat(40),
      artifact_name: name,
      ci: { head_sha: 'a'.repeat(40), workflow_sha: 'e'.repeat(40) },
    });
    const blob = archive({
      'manifest.json': manifest,
      SHA256SUMS: `${hash(manifest)}  manifest.json`,
    });
    const native = { ...artifact, name, workflow_run: { id: 10, head_sha: 'a'.repeat(40) } };
    expect(await open(blob, native)).toMatchObject({ id: '10' });
    const dispatched = { ...native, workflow_run: { id: 10, head_sha: 'e'.repeat(40) } };
    expect(await open(blob, dispatched)).toMatchObject({ id: '10' });
    for (const altered of [
      { ...native, name: name.replace('-2-', '-1-') },
      { ...native, name: name.replace('c'.repeat(64), 'd'.repeat(64)) },
      { ...native, workflow_run: { id: 10, head_sha: 'b'.repeat(40) } },
      { ...native, workflow_run: { id: 11, head_sha: 'a'.repeat(40) } },
    ])
      await expect(open(blob, altered)).rejects.toThrow();
  });
  it('rejects a legacy manifest attributed to another CI run', async () => {
    const manifest = JSON.stringify({ run_id: '11', run_attempt: '1' });
    await expect(
      open(
        archive({
          'manifest.json': manifest,
          SHA256SUMS: `${hash(manifest)}  manifest.json`,
        }),
        artifact,
      ),
    ).rejects.toThrow('different runs');
  });
  it('rejects corrupted GitHub archive digests', async () => {
    await expect(
      archiveSource(archive({}), { ...artifact, digest: `sha256:${'0'.repeat(64)}` }),
    ).rejects.toThrow('digest mismatch');
  });
  it('rejects unsafe paths', async () => {
    await expect(open(archive({ '../secret': 'x' }), artifact)).rejects.toThrow('Unsafe');
  });
});
