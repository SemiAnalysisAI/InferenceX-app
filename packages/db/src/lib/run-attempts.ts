import { execFileSync } from 'node:child_process';
import type { ArtifactMeta } from './github-artifacts.js';

const BMK = 'bmk_agentic_';
const SIBLING = /^(?:agentic|multinode_server_logs|server_logs|gpu_metrics|power_audit)_/u;

// GitHub lists uploads for the entire run. The trailing runner slot isn't a
// workflow attempt. Fetch attempt boundaries AFTER listing so an intervening
// rerun cannot contribute uploads beyond the last boundary we know about.
export function selectRunAttempt(
  repo: string,
  runId: string,
  artifacts: ArtifactMeta[],
  current: number,
  requested?: string,
) {
  const attempt = requested ? Number(requested) : current;
  if (
    !Number.isSafeInteger(current) ||
    current < 1 ||
    !Number.isSafeInteger(attempt) ||
    attempt < 1 ||
    attempt > current ||
    (requested && !/^\d+$/u.test(requested))
  ) {
    throw new Error(`Invalid attempt ${requested} for run ${runId} (latest: ${current})`);
  }
  const agentx = artifacts.some((a) => a.name.startsWith(BMK));
  // `current` was read after listing, so every listed upload belongs to an attempt through it.
  if (!agentx && attempt === current) return { attempt, artifacts };
  const starts: number[] = [];
  for (let n = 2; n <= Math.min(current, attempt + 1); n++) {
    const meta = JSON.parse(
      execFileSync('gh', ['api', `repos/${repo}/actions/runs/${runId}/attempts/${n}`], {
        encoding: 'utf8',
      }),
    );
    const start = Date.parse(meta.run_started_at);
    if (meta.run_attempt !== n || !Number.isFinite(start) || start <= (starts.at(-1) ?? 0)) {
      throw new Error(`Invalid attempt boundary for run ${runId} attempt ${n}`);
    }
    starts.push(start);
  }
  const uploadAttempt = (a: ArtifactMeta) => {
    const created = Date.parse(a.created_at);
    if (!Number.isFinite(created)) throw new TypeError(`Invalid upload time for ${a.name}`);
    return starts.findLastIndex((start) => created >= start) + 2;
  };
  const eligible = artifacts.filter((a) => !a.expired && uploadAttempt(a) <= attempt);
  if (!agentx) return { attempt, artifacts: eligible };
  const benchmarkAttempts = new Map<string, number>();
  for (const a of eligible) {
    if (!a.name.startsWith(BMK)) continue;
    const suffix = a.name.slice(BMK.length);
    benchmarkAttempts.set(suffix, Math.max(benchmarkAttempts.get(suffix) ?? 0, uploadAttempt(a)));
  }
  if (benchmarkAttempts.size === 0)
    throw new Error(`No retained AgentX benchmark for run ${runId} through attempt ${attempt}`);
  // Retain jobs not rerun, but never fill a missing sibling with a different
  // attempt's upload, even when the exact name and runner slot were reused.
  return {
    attempt,
    artifacts: eligible.filter((a) => {
      const suffix = a.name.replace(SIBLING, '');
      if (suffix === a.name) return true;
      const owner = benchmarkAttempts.get(suffix);
      return owner === undefined || uploadAttempt(a) === owner;
    }),
  };
}
