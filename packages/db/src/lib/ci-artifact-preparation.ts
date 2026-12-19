import { execFileSync } from 'node:child_process';

import { serverLogArtifactSuffix } from '../etl/server-log-artifacts.js';
import type { ArtifactMeta } from './github-artifacts.js';

const CHANGELOG_ARTIFACT_NAME = 'changelog-metadata';
const REUSED_INGEST_BUNDLE = 'reused-ingest-artifacts';
const UNREAD_ARTIFACT_PREFIXES = ['job_event', 'al_gate', 'scheduling-facts'] as const;
export const POINT_BUNDLE = 'benchmark-points-v1';

function isPoint({ name }: ArtifactMeta): boolean {
  return (
    name.startsWith('bmk_') ||
    (name.startsWith('eval_') &&
      !name.startsWith('eval_server_logs_') &&
      name !== 'eval_results_all')
  );
}

interface SourceAttempt {
  repo: string;
  runId: string;
  attempt: number;
  status?: string | null;
  historical?: boolean;
}

// Keep the logical metadata for paired logs and retry ordering. Change only
// which archives travel over the wire, after attempt and reuse selection.
export function pointDownloadPlan(selected: readonly ArtifactMeta[], source: SourceAttempt) {
  const { repo, runId, attempt, status } = source;
  for (const { name } of selected) {
    if (!name || name === '.' || name === '..' || /[\\/\0]/u.test(name)) {
      throw new Error(`Invalid artifact name: ${name}`);
    }
  }
  const bundle = selected.find((a) => a.name === POINT_BUNDLE);
  const points = selected.filter((a) => !a.expired && isPoint(a));
  const live = !source.historical && status && status !== 'completed';
  if (!bundle || live) {
    // A failed producer is not a legacy run. Check only the requested attempt,
    // and avoid a jobs API request on the normal bundled path.
    // overwrite:true replaces the previous attempt's bundle. A pinned older
    // attempt can recover only its own retained uploads after attempt filtering.
    if (!source.historical && status === 'completed' && points.length > 0) {
      const jobs = execFileSync(
        'gh',
        [
          'api',
          `repos/${repo}/actions/runs/${runId}/attempts/${attempt}/jobs?per_page=100`,
          '--paginate',
          '--jq',
          '.jobs[].name',
        ],
        { encoding: 'utf8', maxBuffer: 10 * 1024 * 1024 },
      );
      if (jobs.split('\n').some((name) => /(?:^| \/ )bundle-points$/u.test(name))) {
        throw new Error(
          `Missing ${POINT_BUNDLE} for run ${runId} attempt ${attempt}; rerun bundle-points`,
        );
      }
    }
    return { downloads: selected.filter((a) => a !== bundle), pointNames: [] };
  }
  if (bundle.expired || points.length === 0) {
    throw new Error(
      `No retained points for ${POINT_BUNDLE} on run ${runId}; check artifact retention`,
    );
  }
  for (const point of points) {
    if (
      point.created_at > bundle.created_at ||
      (point.created_at === bundle.created_at && (point.id ?? 0) > (bundle.id ?? 0))
    ) {
      throw new Error(`Stale ${POINT_BUNDLE}: ${point.name} is newer; rerun bundle-points`);
    }
  }
  return {
    downloads: selected.filter(
      (a) =>
        !isPoint(a) && !a.name.startsWith('results_') && !a.name.startsWith('eval_results_all'),
    ),
    pointNames: points.map((a) => a.name),
  };
}

// Ingest reads server logs only beside the bmk_ artifact with the same suffix.
function isReadByIngest(artifact: ArtifactMeta, names: ReadonlySet<string>): boolean {
  if (UNREAD_ARTIFACT_PREFIXES.some((prefix) => artifact.name.startsWith(prefix))) return false;
  const suffix = serverLogArtifactSuffix(artifact.name);
  return (
    suffix === null ||
    names.has(REUSED_INGEST_BUNDLE) ||
    names.has(`bmk_agentic_${suffix}`) ||
    names.has(`bmk_${suffix}`)
  );
}

export interface ArtifactPlan {
  artifacts: ArtifactMeta[];
  reused: boolean;
}

export function buildArtifactPlan(
  sourceRunId: string,
  mergeRunId: string,
  sourceArtifacts: readonly ArtifactMeta[],
  mergeArtifacts: readonly ArtifactMeta[] = sourceArtifacts,
): ArtifactPlan {
  const reused = sourceRunId !== mergeRunId;
  const selected = new Map<string, ArtifactMeta>();
  for (const artifact of sourceArtifacts) {
    if (artifact.expired || (reused && artifact.name === CHANGELOG_ARTIFACT_NAME)) continue;
    const current = selected.get(artifact.name);
    if (
      !current ||
      artifact.created_at > current.created_at ||
      (artifact.created_at === current.created_at && (artifact.id ?? 0) > (current.id ?? 0))
    ) {
      selected.set(artifact.name, artifact);
    }
  }

  if (selected.size === 0) {
    throw new Error(`No unexpired artifacts found on source run ${sourceRunId}`);
  }

  if (reused) {
    const changelog = mergeArtifacts
      .filter((artifact) => !artifact.expired && artifact.name === CHANGELOG_ARTIFACT_NAME)
      .toSorted((left, right) => right.created_at.localeCompare(left.created_at))[0];
    if (!changelog) {
      throw new Error(`No ${CHANGELOG_ARTIFACT_NAME} artifact found on merge run ${mergeRunId}`);
    }
    selected.set(CHANGELOG_ARTIFACT_NAME, changelog);
  }

  const names = new Set(selected.keys());
  return {
    artifacts: [...selected.values()]
      .filter((artifact) => isReadByIngest(artifact, names))
      .toSorted(
        (left, right) =>
          (right.size_in_bytes ?? 0) - (left.size_in_bytes ?? 0) ||
          left.name.localeCompare(right.name),
      ),
    reused,
  };
}
