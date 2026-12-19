import { execSync, spawn } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

import AdmZip from 'adm-zip';

export interface ArtifactMeta {
  id?: number;
  name: string;
  archive_download_url: string;
  created_at: string;
  expired?: boolean;
  size_in_bytes?: number;
}

export const RUNNER_SUFFIX_RE = /_[a-zA-Z][a-zA-Z0-9.-]*_\d+$/u;

export function listRunArtifacts(repo: string, runId: string): ArtifactMeta[] {
  const json = execSync(
    `gh api "repos/${repo}/actions/runs/${runId}/artifacts?per_page=100" --paginate --jq '.artifacts[]'`,
    { encoding: 'utf8', maxBuffer: 50 * 1024 * 1024 },
  );
  const out: ArtifactMeta[] = [];
  for (const line of json.trim().split('\n')) {
    if (!line) continue;
    try {
      out.push(JSON.parse(line) as ArtifactMeta);
    } catch {}
  }
  return out;
}

export function dedupeArtifactsByLogicalName(
  artifacts: readonly ArtifactMeta[],
): Map<string, ArtifactMeta> {
  const byLogical = new Map<string, ArtifactMeta>();
  for (const a of artifacts) {
    const key = a.name.replace(RUNNER_SUFFIX_RE, '');
    const existing = byLogical.get(key);
    if (!existing || a.created_at > existing.created_at) byLogical.set(key, a);
  }
  return byLogical;
}

function isNewerArtifact(candidate: ArtifactMeta, existing: ArtifactMeta): boolean {
  return (
    candidate.created_at > existing.created_at ||
    (candidate.created_at === existing.created_at && (candidate.id ?? 0) > (existing.id ?? 0))
  );
}

export function pairWithBenchmarkSibling(
  artifacts: readonly ArtifactMeta[],
  suffixOf: (name: string) => string | null,
): { artifact: ArtifactMeta; benchmarks: ArtifactMeta }[] {
  const byName = new Map<string, ArtifactMeta>();
  for (const artifact of artifacts) {
    const existing = byName.get(artifact.name);
    if (!existing || isNewerArtifact(artifact, existing)) byName.set(artifact.name, artifact);
  }
  const byLogicalBenchmark = new Map<
    string,
    { artifact: ArtifactMeta; benchmarks: ArtifactMeta }
  >();
  for (const artifact of byName.values()) {
    const suffix = suffixOf(artifact.name);
    if (!suffix) continue;
    const benchmarks = byName.get(`bmk_agentic_${suffix}`) ?? byName.get(`bmk_${suffix}`);
    if (!benchmarks) continue;
    const logicalName = benchmarks.name.replace(RUNNER_SUFFIX_RE, '');
    const existing = byLogicalBenchmark.get(logicalName);
    if (!existing || isNewerArtifact(benchmarks, existing.benchmarks)) {
      byLogicalBenchmark.set(logicalName, { artifact, benchmarks });
    }
  }
  return [...byLogicalBenchmark.values()].toSorted((a, b) =>
    a.artifact.name.localeCompare(b.artifact.name),
  );
}

function run(command: string, args: string[], stdout: number | 'inherit'): Promise<void> {
  const { promise, resolve, reject } = Promise.withResolvers<void>();
  const child = spawn(command, args, { stdio: ['ignore', stdout, 'inherit'] });
  child.once('error', reject);
  child.once('close', (code, signal) => {
    if (code === 0) resolve();
    else reject(new Error(`${command} ${args[0]} exited with ${signal ?? code}`));
  });
  return promise;
}

// Local file header, or end-of-central-directory for an empty zip.
const ZIP_SIGNATURES = ['PK\u0003\u0004', 'PK\u0005\u0006'].map((magic) =>
  Buffer.from(magic, 'latin1'),
);

function isZipArchive(filePath: string): boolean {
  const fd = fs.openSync(filePath, 'r');
  try {
    const head = Buffer.alloc(4);
    const read = fs.readSync(fd, head, 0, head.length, 0);
    return read === head.length && ZIP_SIGNATURES.some((signature) => head.equals(signature));
  } finally {
    fs.closeSync(fd);
  }
}

// Never use extractAllTo: a retained bundle can contain jobs outside this
// selection. Stage on the destination filesystem and publish only complete jobs.
function extractSelectedPoints(zipPath: string, root: string, names: readonly string[]): void {
  const selected = new Set(names);
  const missing = new Set(names);
  const stage = fs.mkdtempSync(path.join(root, '.points-'));
  const published: string[] = [];
  try {
    for (const entry of new AdmZip(zipPath).getEntries()) {
      const parts = entry.entryName.split('/');
      if (entry.isDirectory) parts.pop();
      const kind = (entry.attr >>> 16) & 0o170000;
      if (
        parts.some((part) => !part || part === '.' || part === '..' || /[\\:\0]/u.test(part)) ||
        (kind && kind !== (entry.isDirectory ? 0o040000 : 0o100000))
      ) {
        throw new Error(`Unsafe point bundle entry: ${entry.entryName}`);
      }
      const [name, file] = parts;
      if (!selected.has(name) || entry.isDirectory) continue;
      const output = path.join(stage, ...parts);
      fs.mkdirSync(path.dirname(output), { recursive: true });
      fs.writeFileSync(output, entry.getData(), { flag: 'wx' });
      // Legacy eval filenames rely on archive time to order retries.
      fs.utimesSync(output, entry.header.time, entry.header.time);
      if (parts.length === 2 && file.endsWith('.json') && entry.header.size > 0)
        missing.delete(name);
    }
    if (missing.size > 0) {
      throw new Error(`Missing point JSON for ${[...missing].join(', ')}; rerun bundle-points`);
    }
    for (const name of selected) {
      const dest = path.join(root, name);
      if (fs.lstatSync(dest, { throwIfNoEntry: false }))
        throw new Error(`Point already exists: ${name}`);
      fs.renameSync(path.join(stage, name), dest);
      published.push(dest);
    }
  } catch (error) {
    for (const dest of published) fs.rmSync(dest, { recursive: true, force: true });
    throw error;
  } finally {
    fs.rmSync(stage, { recursive: true, force: true });
  }
}

export async function downloadArtifact(
  artifact: ArtifactMeta,
  destRoot: string,
  pointNames?: readonly string[],
): Promise<string> {
  const zipDir = fs.mkdtempSync(path.join(os.tmpdir(), 'gh-artifact-'));
  const zipPath = path.join(zipDir, 'artifact.zip');
  const destDir = path.join(destRoot, artifact.name);
  try {
    const zip = fs.openSync(zipPath, 'w');
    try {
      await run('gh', ['api', artifact.archive_download_url], zip);
    } finally {
      fs.closeSync(zip);
    }
    if (pointNames) {
      extractSelectedPoints(zipPath, destRoot, pointNames);
      return destRoot;
    }
    fs.mkdirSync(destDir, { recursive: true });
    if (isZipArchive(zipPath)) {
      await run('unzip', ['-oq', zipPath, '-d', destDir], 'inherit');
    } else {
      // Artifacts uploaded with `archive: false` are served as the raw file, not a zip.
      fs.copyFileSync(zipPath, path.join(destDir, path.basename(artifact.name)));
    }
  } finally {
    fs.rmSync(zipDir, { recursive: true, force: true });
  }
  return destDir;
}

export function fetchRunAttempt(repo: string, runId: string): number {
  const attemptStr = execSync(`gh api "repos/${repo}/actions/runs/${runId}" --jq '.run_attempt'`, {
    encoding: 'utf8',
  }).trim();
  const attempt = Number(attemptStr);
  if (!attemptStr || !Number.isSafeInteger(attempt) || attempt < 1) {
    throw new Error(
      `GitHub returned no valid run_attempt for ${repo} run ${runId}: '${attemptStr}'`,
    );
  }
  return attempt;
}

export function assertRequestedRunAttempt(input: string, currentAttempt: number): void {
  const requested = input.match(/\/attempts\/(?<attempt>\d+)/u)?.groups?.attempt;
  if (requested && Number(requested) !== currentAttempt)
    throw new Error(
      `GitHub attempt ${currentAttempt} differs from requested ${requested}; ` +
        'use retained artifacts and exact source metadata for historical-attempt ingestion',
    );
}

export interface RunMeta {
  id: number;
  name: string;
  path: string;
  run_attempt: number;
  head_sha: string;
  head_branch: string | null;
  conclusion: string | null;
  status: string | null;
  updated_at?: string | null;
  run_started_at?: string | null;
  created_at?: string | null;
}

export function fetchRunMeta(repo: string, runId: string): RunMeta {
  if (!/^[\w.-]+\/[\w.-]+$/u.test(repo)) {
    throw new Error(`Invalid repo slug: ${repo}`);
  }
  if (!/^\d+$/u.test(runId)) {
    throw new Error(`Invalid run id: ${runId}`);
  }
  const json = execSync(`gh api "repos/${repo}/actions/runs/${runId}"`, {
    encoding: 'utf8',
    maxBuffer: 10 * 1024 * 1024,
  });
  return JSON.parse(json) as RunMeta;
}
