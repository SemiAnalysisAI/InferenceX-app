#!/usr/bin/env tsx

import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { setTimeout as sleep } from 'node:timers/promises';

import { requireIngestRepo } from './cli-utils.js';
import { selectAgentxAttempt } from './lib/agentx-attempts.js';
import {
  buildArtifactPlan,
  POINT_BUNDLE,
  pointDownloadPlan,
} from './lib/ci-artifact-preparation.js';
import { downloadArtifact, listRunArtifacts, type ArtifactMeta } from './lib/github-artifacts.js';
import { describeRetryCopySelection, dropSupersededJobCopies } from './etl/retry-copies.js';

interface GithubRunMetadata {
  status?: string;
  head_sha?: string;
  html_url?: string;
  pull_requests?: { number?: number }[];
  run_attempt?: number;
}

function requiredRunId(value: string | undefined, label: string): string {
  if (!value || !/^\d+$/u.test(value)) {
    throw new Error(`${label} must be a numeric GitHub Actions run ID`);
  }
  return value;
}

function fetchRunMetadata(repo: string, runId: string): GithubRunMetadata {
  return JSON.parse(
    execFileSync('gh', ['api', `repos/${repo}/actions/runs/${runId}`], {
      encoding: 'utf8',
      maxBuffer: 10 * 1024 * 1024,
    }),
  ) as GithubRunMetadata;
}

const DOWNLOAD_CONCURRENCY = 8;

async function downloadWithRetries(
  artifact: ArtifactMeta,
  artifactsPath: string,
  pointNames: readonly string[],
  attempt = 1,
): Promise<void> {
  const artifactPath = path.join(artifactsPath, artifact.name);
  const bundled = artifact.name === POINT_BUNDLE;
  try {
    await downloadArtifact(artifact, artifactsPath, bundled ? pointNames : undefined);
  } catch (error) {
    if (!bundled) fs.rmSync(artifactPath, { recursive: true, force: true });
    if (attempt >= 3) {
      const detail = bundled && error instanceof Error ? `: ${error.message}` : '';
      throw new Error(`Failed to download artifact ${artifact.name} after 3 attempts${detail}`, {
        cause: error,
      });
    }
    console.warn(`  ${artifact.name}: attempt ${attempt}/3 failed; retrying in ${attempt}s`);
    await sleep(attempt * 1000);
    await downloadWithRetries(artifact, artifactsPath, pointNames, attempt + 1);
  }
}

async function downloadAll(
  artifacts: readonly ArtifactMeta[],
  artifactsPath: string,
  pointNames: readonly string[],
): Promise<void> {
  let next = 0;
  let failed = false;
  async function worker(): Promise<void> {
    while (!failed && next < artifacts.length) {
      const artifact = artifacts[next++];
      console.log(`Downloading artifact: ${artifact.name}`);
      try {
        await downloadWithRetries(artifact, artifactsPath, pointNames);
      } catch (error) {
        failed = true;
        throw error;
      }
    }
  }
  const workers = Math.min(DOWNLOAD_CONCURRENCY, artifacts.length);
  const results = await Promise.allSettled(Array.from({ length: workers }, worker));
  for (const result of results) {
    if (result.status === 'rejected') throw result.reason;
  }
}

function writeOutputs(values: Record<string, string | number | boolean>): void {
  const outputPath = process.env.GITHUB_OUTPUT;
  if (!outputPath) return;
  fs.appendFileSync(
    outputPath,
    `${Object.entries(values)
      .map(([key, value]) => `${key}=${String(value)}`)
      .join('\n')}\n`,
  );
}

function writeReuseMetadata(
  artifactsPath: string,
  repo: string,
  sourceRunId: string,
  mergeRunId: string,
  source: GithubRunMetadata,
  merge: GithubRunMetadata,
): void {
  const metadataDir = path.join(artifactsPath, 'reused-ingest-metadata');
  fs.mkdirSync(metadataDir, { recursive: true });
  fs.writeFileSync(
    path.join(metadataDir, 'reuse_source_run.json'),
    `${JSON.stringify(
      {
        source_run_id: sourceRunId,
        source_run_attempt: source.run_attempt ?? 1,
        source_run_url: source.html_url ?? `https://github.com/${repo}/actions/runs/${sourceRunId}`,
        source_pr_number: source.pull_requests?.[0]?.number ?? null,
        source_head_sha: source.head_sha ?? null,
        ingest_run_id: mergeRunId,
        ingest_run_attempt: merge.run_attempt ?? 1,
        ingest_run_url: merge.html_url ?? `https://github.com/${repo}/actions/runs/${mergeRunId}`,
      },
      null,
      2,
    )}\n`,
  );
}

async function main(): Promise<void> {
  const args = process.argv.slice(2).filter((arg) => arg !== '--');
  const dryRun = args.includes('--dry-run');
  const positional = args.filter((arg) => arg !== '--dry-run');
  const sourceRunId = requiredRunId(process.env.SOURCE_RUN_ID ?? positional[0], 'SOURCE_RUN_ID');
  const mergeRunId = requiredRunId(
    process.env.MERGE_RUN_ID ?? positional[1] ?? sourceRunId,
    'MERGE_RUN_ID',
  );
  const repo = requireIngestRepo();
  const artifactsPath = process.env.ARTIFACTS_PATH ?? path.resolve('artifacts');

  const uploads = listRunArtifacts(repo, sourceRunId);
  const sourceMetadata = fetchRunMetadata(repo, sourceRunId);
  const { artifacts: sourceArtifacts, attempt } = selectAgentxAttempt(
    repo,
    sourceRunId,
    uploads,
    sourceMetadata.run_attempt ?? Number.NaN,
    process.env.SOURCE_RUN_ATTEMPT ||
      (sourceRunId === mergeRunId ? process.env.MERGE_RUN_ATTEMPT : undefined),
  );
  const historical = attempt < (sourceMetadata.run_attempt ?? 1);
  if (Number.isFinite(attempt)) sourceMetadata.run_attempt = attempt;
  const mergeMetadata =
    mergeRunId === sourceRunId ? sourceMetadata : fetchRunMetadata(repo, mergeRunId);
  const mergeArtifacts =
    mergeRunId === sourceRunId ? sourceArtifacts : listRunArtifacts(repo, mergeRunId);
  const plan = buildArtifactPlan(sourceRunId, mergeRunId, sourceArtifacts, mergeArtifacts);
  const { downloads, pointNames } = pointDownloadPlan(plan.artifacts, {
    repo,
    runId: sourceRunId,
    attempt: sourceMetadata.run_attempt ?? 1,
    status: sourceMetadata.status,
    historical,
  });

  console.log(`Source run: ${sourceRunId} (attempt ${sourceMetadata.run_attempt ?? 1})`);
  console.log(`Merge run:  ${mergeRunId} (attempt ${mergeMetadata.run_attempt ?? 1})`);
  console.log(
    `Selected ${plan.artifacts.length} of ${sourceArtifacts.length} source-run artifact upload(s)${
      plan.reused ? ' plus the merge-run changelog' : ''
    }:`,
  );
  for (const artifact of downloads) {
    console.log(`  ${artifact.created_at}  ${artifact.id ?? '-'}  ${artifact.name}`);
  }
  if (pointNames.length > 0)
    console.log(`  ${pointNames.length} point directories via ${POINT_BUNDLE}`);

  writeOutputs({
    'source-run-id': sourceRunId,
    'source-run-attempt': sourceMetadata.run_attempt ?? 1,
    'merge-run-id': mergeRunId,
    'merge-run-attempt': mergeMetadata.run_attempt ?? 1,
    reused: plan.reused,
  });

  if (dryRun) {
    console.log('Dry run complete; no artifacts were downloaded.');
    return;
  }

  fs.mkdirSync(artifactsPath, { recursive: true });
  if (fs.readdirSync(artifactsPath).length > 0) {
    throw new Error(`ARTIFACTS_PATH must be empty before preparation: ${artifactsPath}`);
  }
  await downloadAll(downloads, artifactsPath, pointNames);
  for (const line of describeRetryCopySelection(
    dropSupersededJobCopies(artifactsPath, plan.artifacts, sourceRunId),
  )) {
    console.log(line);
  }
  if (plan.reused) {
    writeReuseMetadata(artifactsPath, repo, sourceRunId, mergeRunId, sourceMetadata, mergeMetadata);
  }
}

try {
  await main();
} catch (error) {
  console.error(error instanceof Error ? error.message : error);
  process.exitCode = 1;
}
