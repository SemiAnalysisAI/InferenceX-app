import AdmZip from 'adm-zip';

import { benchmarkSourceRepos, GITHUB_API_BASE } from '@semianalysisai/inferencex-constants';

const GITHUB_HEADERS = {
  Accept: 'application/vnd.github.v3+json',
} as const;

export interface GithubArtifact {
  id: number;
  name: string;
  size_in_bytes: number;
  archive_download_url: string;
  /** GitHub keeps an expired artifact in the listing for a while, without its archive. */
  expired: boolean;
  /** `sha256:<hex>` of the archive, when GitHub recorded one. */
  digest?: string;
  workflow_run?: { id: number; head_sha: string };
}

export interface GithubWorkflowRun {
  id: number;
  name: string;
  head_branch: string | null;
  head_sha: string;
  created_at: string;
  html_url: string;
  conclusion: string | null;
  status: string | null;
}

export interface GithubRunInfo {
  id: number;
  name: string;
  branch: string | null;
  sha: string;
  createdAt: string;
  url: string;
  conclusion: string | null;
  status: string | null;
}

export function getGithubToken(): string | undefined {
  return process.env.GITHUB_TOKEN;
}

export function normalizeGithubRunInfo(run: GithubWorkflowRun): GithubRunInfo {
  return {
    id: run.id,
    name: run.name,
    branch: run.head_branch,
    sha: run.head_sha,
    createdAt: run.created_at,
    url: run.html_url,
    conclusion: run.conclusion,
    status: run.status,
  };
}

export function getRunDate(run: GithubWorkflowRun): string {
  return run.created_at ? run.created_at.split('T')[0] : new Date().toISOString().split('T')[0];
}

// A run id belongs to one repository for good, so remembering the owner for the life of
// the process skips repeat 404s in other source repositories. No run or artifact data is
// cached. Bounded so a long-lived instance cannot grow it without limit.
const RUN_REPOSITORY_LIMIT = 1000;
const runRepositories = new Map<string, string>();

function rememberRunRepository(runId: string, repo: string): void {
  runRepositories.delete(runId);
  runRepositories.set(runId, repo);
  if (runRepositories.size > RUN_REPOSITORY_LIMIT) {
    runRepositories.delete(runRepositories.keys().next().value!);
  }
}

/** Source repositories in lookup order, starting with the run's known owner. */
function sourceReposForRun(runId: string): string[] {
  const repos = benchmarkSourceRepos();
  const known = runRepositories.get(runId);
  return known && repos.includes(known)
    ? [known, ...repos.filter((repo) => repo !== known)]
    : repos;
}

export function resetGithubRunRepositories(): void {
  runRepositories.clear();
}

/**
 * Fetches a workflow run from the first source repository that has it. Otherwise returns the
 * first failure other than 404 (a 404 only means another repository owns the run), else the
 * last 404.
 */
export async function fetchGithubWorkflowRun(runId: string, token: string): Promise<Response> {
  let failure: Response | undefined;
  for (const repo of sourceReposForRun(runId)) {
    const response = await fetch(`${GITHUB_API_BASE}/repos/${repo}/actions/runs/${runId}`, {
      headers: {
        ...GITHUB_HEADERS,
        Authorization: `Bearer ${token}`,
      },
    });
    if (response.ok) {
      rememberRunRepository(runId, repo);
      return response;
    }
    if (!failure || failure.status === 404) failure = response;
  }
  return failure!;
}

/** A run's artifacts in one repository. */
export interface RunArtifactListing {
  artifacts: GithubArtifact[];
  /** False when a later page failed: `artifacts` then holds only the pages before it. */
  complete: boolean;
}

/**
 * Lists a run's artifacts in one repository (`owner/name`), reading every page; null when the
 * first page fails (the repository has no such run, or GitHub refused). A caller that needs
 * every artifact fails closed on an incomplete listing. Each page request gets its own
 * `timeoutMs`, and no Authorization header without a token.
 */
export async function listRepoRunArtifacts(
  repo: string,
  runId: string,
  { token, timeoutMs }: { token?: string; timeoutMs?: number } = {},
): Promise<RunArtifactListing | null> {
  const url = `${GITHUB_API_BASE}/repos/${repo}/actions/runs/${runId}/artifacts?per_page=100`;
  const artifacts: GithubArtifact[] = [];
  for (let page = 1; ; page++) {
    const response = await fetch(`${url}&page=${page}`, {
      headers: { ...GITHUB_HEADERS, ...(token ? { Authorization: `Bearer ${token}` } : {}) },
      ...(timeoutMs === undefined ? {} : { signal: AbortSignal.timeout(timeoutMs) }),
    });
    if (!response.ok) return page === 1 ? null : { artifacts, complete: false };
    const listed = ((await response.json()) as { artifacts?: GithubArtifact[] }).artifacts ?? [];
    artifacts.push(...listed);
    if (listed.length < 100) return { artifacts, complete: true };
  }
}

/**
 * Lists a run's artifacts from the first source repository whose listing succeeds, or null
 * when none does (no such run, a rate limit or a GitHub outage). A listing cut short by a
 * failed later page is returned as far as it got.
 */
export async function listGithubRunArtifacts(
  runId: string,
  token: string,
): Promise<GithubArtifact[] | null> {
  for (const repo of sourceReposForRun(runId)) {
    const listing = await listRepoRunArtifacts(repo, runId, { token });
    if (listing) {
      rememberRunRepository(runId, repo);
      return listing.artifacts;
    }
  }
  return null;
}

/** Like `listGithubRunArtifacts`, with a failed listing read as no artifacts. */
export async function fetchGithubRunArtifacts(
  runId: string,
  token: string,
): Promise<GithubArtifact[]> {
  return (await listGithubRunArtifacts(runId, token)) ?? [];
}

export function downloadGithubArtifact(url: string, token: string): Promise<Response> {
  return fetch(url, {
    headers: {
      ...GITHUB_HEADERS,
      Authorization: `Bearer ${token}`,
    },
  });
}

export function readZipEntries(
  buffer: Buffer,
  predicate: (entryName: string) => boolean,
): Map<string, string> {
  const zip = new AdmZip(buffer);
  const files = new Map<string, string>();
  for (const entry of zip.getEntries()) {
    if (entry.isDirectory || !predicate(entry.entryName)) continue;
    files.set(entry.entryName, entry.getData().toString('utf8'));
  }
  return files;
}

export function extractZipEntries<T>(
  buffer: Buffer,
  extension: string,
  parseEntry: (entryName: string, contents: string) => T[],
  onParseError?: (entryName: string, error: unknown) => void,
): T[] {
  const zip = new AdmZip(buffer);
  const rows: T[] = [];

  for (const entry of zip.getEntries()) {
    if (!entry.entryName.toLowerCase().endsWith(extension.toLowerCase())) {
      continue;
    }

    try {
      rows.push(...parseEntry(entry.entryName, entry.getData().toString('utf8')));
    } catch (error) {
      onParseError?.(entry.entryName, error);
    }
  }

  return rows;
}
