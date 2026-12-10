import {
  GITHUB_API_BASE,
  GITHUB_OWNER,
  GITHUB_REPO,
  GITHUB_REPO_FULL,
} from '@semianalysisai/inferencex-constants';
import { videoArtifactIdentity } from '@/components/video-benchmark/artifact-identity';
import type { CIArtifact } from '@/components/video-benchmark/archive';
import { getGithubToken } from '@/lib/github/github-artifacts';
import { at, rows, text, type Json } from '@/components/video-benchmark/bundle';
import { artifactFiles, type GithubRead } from './video-live-run';
import type { VideoPublicationSelection } from './video-storage';

const MERGE_WORKFLOW = '.github/workflows/merge-ingest.yml';
export const SELECTION = 'video-publication-selection';
const ROOT = `${GITHUB_API_BASE}/repos/${GITHUB_OWNER}/${GITHUB_REPO}`;
export const MAX_ARTIFACT_BYTES = 256 * 1024 ** 2;

export function limitedZip(response: Response) {
  let bytes = 0;
  return response.body!.pipeThrough(
    new TransformStream<Uint8Array, Uint8Array>({
      transform(chunk, controller) {
        bytes += chunk.byteLength;
        if (bytes > MAX_ARTIFACT_BYTES) throw new Error('Artifact exceeds viewer limit');
        controller.enqueue(chunk);
      },
    }),
  );
}

export function inferenceXGithub(
  path: string,
  signal = AbortSignal.timeout(30000),
  { redirect }: { redirect?: RequestRedirect } = {},
) {
  const token = getGithubToken();
  return fetch(`${ROOT}${path}`, {
    headers: {
      Accept: 'application/vnd.github+json',
      ...(token ? { Authorization: `Bearer ${token}` } : {}),
    },
    cache: 'no-store',
    redirect,
    signal,
  });
}

export const firstArtifactPage = (runId: string) =>
  inferenceXGithub(`/actions/runs/${runId}/artifacts?per_page=100`);

/** Every H3 artifact of the run across all listing pages; null when GitHub cannot list them. */
export async function runArtifacts(
  runId: string,
  response: Response,
): Promise<CIArtifact[] | null> {
  const artifacts: CIArtifact[] = [];
  const seen = new Set<number>();
  for (let artifactPage = 1; ; artifactPage++) {
    if (!response.ok) return null;
    const data: { artifacts: CIArtifact[] } = await response.json();
    for (const artifact of data.artifacts ?? []) {
      if (videoArtifactIdentity(artifact.name)?.run !== runId || seen.has(artifact.id)) continue;
      seen.add(artifact.id);
      artifacts.push(artifact);
    }
    if ((data.artifacts?.length ?? 0) < 100) return artifacts;
    response = await inferenceXGithub(
      `/actions/runs/${runId}/artifacts?per_page=100&page=${artifactPage + 1}`,
    );
  }
}

/** A `head_branch` is only a ref name; the run's commit must also be main or one of its ancestors. */
async function onMain(sha: unknown, github: GithubRead, signal: AbortSignal) {
  if (typeof sha !== 'string' || !/^[a-f0-9]{40}$/u.test(sha)) return false;
  const response = await github(`/compare/${sha}...main`, signal);
  if (response.status === 404) return false;
  if (!response.ok) throw new Error('Workflow run commit unavailable');
  const { status } = await response.json();
  return status === 'identical' || status === 'ahead';
}

/**
 * The workflow run, when `workflow` started it by one of `events` on a main commit of the public
 * repository and that repository is also its head repository. Any other run is null. Trust comes
 * from the run GitHub reports, never from what a caller or an artifact says about it.
 */
export async function trustedMainRun(
  runId: number | string,
  workflow: string,
  events: string[],
  github: GithubRead,
  signal: AbortSignal,
): Promise<{ status: string; conclusion: string | null } | null> {
  const response = await github(`/actions/runs/${runId}`, signal);
  if (!response.ok) throw new Error('Workflow run unavailable');
  const run = await response.json();
  return run.path === workflow &&
    events.includes(run.event) &&
    run.head_branch === 'main' &&
    run.repository?.private === false &&
    run.repository.full_name === GITHUB_REPO_FULL &&
    run.head_repository?.full_name === GITHUB_REPO_FULL &&
    (await onMain(run.head_sha, github, signal))
    ? run
    : null;
}

/** A listing's unexpired artifacts named `name`, newest (highest ID) first. */
export const newestFirst = (artifacts: CIArtifact[], name: string) =>
  artifacts.filter((item) => item.name === name && !item.expired).toSorted((a, b) => b.id - a.id);

/** A bundle a merge selection names, with its one artifact in the source run. */
export interface SelectedArtifact extends VideoPublicationSelection {
  artifact: CIArtifact;
}

/**
 * The bundles a Merge Ingest push to main selected from source run `runId`, or null when that
 * merge run does not authorize publishing the run. Names and digests come from
 * `selectionArtifactId`, the `video-publication-selection` artifact that dispatched this
 * publication, so a request is bound to that one selection even after a Merge Ingest rerun uploads
 * another. The artifact must belong to `mergeRunId`, and each name it lists must be exactly one
 * unexpired artifact of `catalog`. Merge Ingest dispatches publication from its own last step, so
 * a run still in progress qualifies; a failed or cancelled one does not. `selectedAt` is when that
 * artifact was created, which orders publications as they were dispatched.
 */
export async function mergeSelection(
  mergeRunId: string,
  selectionArtifactId: string,
  runId: string,
  catalog: CIArtifact[],
  github: GithubRead,
  signal: AbortSignal,
): Promise<{ selectedAt: string | null; artifacts: SelectedArtifact[] } | null> {
  const run = await trustedMainRun(mergeRunId, MERGE_WORKFLOW, ['push'], github, signal);
  if (!run || (run.status !== 'in_progress' && run.conclusion !== 'success')) return null;
  const response = await github(`/actions/artifacts/${selectionArtifactId}`, signal);
  if (response.status === 404) return null;
  if (!response.ok) throw new Error('Merge selection artifact unavailable');
  const selectionArtifact: CIArtifact & { created_at?: string | null } = await response.json();
  if (
    selectionArtifact.name !== SELECTION ||
    selectionArtifact.expired ||
    selectionArtifact.workflow_run?.id !== Number(mergeRunId)
  )
    return null;
  const files = await artifactFiles(
    selectionArtifact,
    github,
    signal,
    (path) => path === `${SELECTION}.json`,
  );
  const selection: Json = JSON.parse(new TextDecoder().decode(files.get(`${SELECTION}.json`)));
  if (at(selection, 'version') !== 1 || at(selection, 'source_run_id') !== runId) return null;
  const selected: SelectedArtifact[] = [];
  for (const entry of rows(at(selection, 'artifacts'))) {
    const matches = catalog.filter((artifact) => artifact.name === at(entry, 'name'));
    if (matches.length !== 1 || matches[0].expired) return null;
    selected.push({
      artifact: matches[0],
      manifestSha256: text(at(entry, 'manifest_sha256')),
      sha256sumsSha256: text(at(entry, 'sha256sums_sha256')),
    });
  }
  return { selectedAt: selectionArtifact.created_at ?? null, artifacts: selected };
}
