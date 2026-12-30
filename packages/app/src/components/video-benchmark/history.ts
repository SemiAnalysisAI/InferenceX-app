import { at, generationDuration, type Json, number, text } from './bundle';
import type { CIArtifact } from './archive';
import { nativeHardware } from './hardware';
import { storedBundle, storedFidelityBundle, type StoredArtifact } from './stored';
import { isNativeH3, servingCells } from './serving';
import { latencyValue, tradeoffPoints } from './tradeoff';
import { resultsEvidence, type ResultsEvidence } from './results-evidence';

/** Shared bound for dashboard history reads in the browser and view API. */
export const VIDEO_HISTORY_MAX_PAGES = 5;
export const VIDEO_HISTORY_PAGE_SIZE = 10;

/** Marks a History page whose index or approval reads failed: its entries are partial. */
export const HISTORY_INCOMPLETE_HEADER = 'X-VideoGenX-Incomplete';

/** A partial History page, which every reader treats as a failed read. */
export const historyIncomplete = (response: Pick<Response, 'headers'>): boolean =>
  response.headers.get(HISTORY_INCOMPLETE_HEADER) === '1';

export interface VideoHistoryObservation {
  results?: ResultsEvidence | null;
  id: string;
  cell: string | null;
  hardware: string;
  concurrency: number | null;
  runtime: string;
  workload: string;
  /** Canonical plan and measurement semantics; absent/null on legacy or incomplete projections. */
  workloadKey?: string | null;
  model: string;
  status: string;
  valid: number | null;
  completed: number | null;
  scheduled: number | null;
  failed: number | null;
  samples: number;
  p50: number | null;
  p90: number | null;
  energyKj: number | null;
  /** GPU boards that generated the clips (distinct bound UUIDs); null when the binding is ambiguous. */
  participating: number | null;
  /** GPU boards the job reserved (Slurm AllocTRES or the retained AMD binding); null when unknown. */
  allocated: number | null;
  /** Replicas behind the endpoint (`execution.deployment.replica_count`); null before that record existed. */
  replicas: number | null;
  wallSeconds: number | null;
  /** Valid decoded output seconds per measurement wall-hour; absent in older projections. */
  videoSecondsPerHour?: number | null;
  durationSeconds: number | null;
  frameCount: number | null;
  /** Summed mean board W over the recorded generation window; null when the power phase is invalid. */
  avgPowerW: number | null;
  /** Summed recorded enforced limits of the same boards; null when a limit was not recorded. */
  enforcedLimitW: number | null;
  server: { tp: number | null; ulysses: number | null; attention: string | null } | null;
}
export interface VideoHistorySource {
  id: string;
  sha256: string | null;
  sourceSha: string;
  hardware: string;
  execution: string;
  observedAt: string | null;
  kind: 'observation' | 'fidelity';
  observations: VideoHistoryObservation[];
  fidelity: string | null;
  calibration: string | null;
  releaseQualified: boolean | null;
  /** Whether every cell's GPU power was measured and valid; null when the matrix records no verdict. */
  powerVerified?: boolean | null;
  error: string | null;
}
export interface VideoHistoryEntry {
  id: string;
  runId: string;
  artifact: CIArtifact;
  publishedAt: string | null;
  /** Explicit publisher authorization; absent on legacy stored indexes. */
  approved?: boolean;
  sources: VideoHistorySource[];
  error: string | null;
}
export interface VideoHistoryPage {
  schemaVersion: 1;
  entries: VideoHistoryEntry[];
  /** Count before withdrawals on the last page, used to report how many pages were read. */
  sourceEntryCount?: number;
  nextPage: number | null;
}

/** A read-only projection of published H3 artifacts, not a new benchmark result contract. */
/** Cluster the first sealed per-cell aggregate of a native bundle names; '' when none is sealed. */
function sealedCluster(documents: ReadonlyMap<string, Json>): string {
  for (const [path, document] of documents)
    if (/^gpu\/c\d+\/aggregate\.json$/u.test(path)) return text(at(document, 'cluster'));
  return '';
}

export function videoHistoryEntry(
  saved: StoredArtifact,
  publishedAt: string | null,
): VideoHistoryEntry {
  const sources = saved.sources.map((source): VideoHistorySource => {
    const result: VideoHistorySource = {
      id: source.id,
      sha256: null,
      sourceSha: '',
      hardware: '',
      execution: '',
      observedAt: null,
      kind: source.kind === 'fidelity' ? 'fidelity' : 'observation',
      observations: [],
      fidelity: null,
      calibration: null,
      releaseQualified: null,
      powerVerified: null,
      error: null,
    };
    try {
      if (source.kind === 'fidelity') {
        const bundle = storedFidelityBundle(source);
        const comparison = bundle.comparison;
        result.sha256 = bundle.comparisonSha256;
        result.sourceSha = text(at(comparison, 'producer', 'git_commit'));
        result.fidelity = text(at(comparison, 'overall_status')) || null;
        result.calibration = text(at(comparison, 'policy', 'calibration_status')) || null;
        const qualified = at(comparison, 'release_qualified');
        result.releaseQualified = typeof qualified === 'boolean' ? qualified : null;
      } else {
        const bundle = storedBundle(source);
        result.sha256 = bundle.manifestSha256;
        result.sourceSha = text(at(bundle.manifest, 'git_commit'));
        result.observedAt = text(at(bundle.ci, 'started_at')) || null;
        result.hardware = isNativeH3(bundle.manifest)
          ? nativeHardware(bundle.ci, sealedCluster(bundle.documents))
          : text(at(bundle.ci, 'site', 'gpu_model'));
        result.execution = text(at(bundle.ci, 'phase'));
        result.fidelity = text(at(bundle.result, 'paired_fidelity', 'overall_status')) || null;
        result.calibration =
          text(at(bundle.result, 'policy', 'calibration_status')) ||
          text(at(bundle.report, 'policy', 'calibration_status')) ||
          null;
        const qualified = at(bundle.ci, 'release_qualified');
        result.releaseQualified = typeof qualified === 'boolean' ? qualified : null;
        const verified = at(bundle.documents.get('serving-smoke.json') ?? null, 'power_verified');
        result.powerVerified = typeof verified === 'boolean' ? verified : null;
        const cells = servingCells(bundle);
        result.observations = tradeoffPoints(bundle).map((point) => {
          const cell = cells.find((item) => item.id === point.cellId);
          return {
            results: cell ? resultsEvidence(bundle, cell) : null,
            id: point.id,
            cell: point.cellId ?? null,
            hardware: point.hardware || result.hardware,
            concurrency: point.concurrency,
            runtime: point.revision,
            workload: point.workloadLabel,
            workloadKey: point.completeWorkload ? point.group : null,
            model: point.model,
            status: cell ? text(at(cell.cell, 'status')) : text(at(bundle.ci, 'phase')),
            valid: point.valid,
            completed: point.completed,
            scheduled: point.scheduled ?? number(at(cell?.cell, 'completion', 'scheduled')),
            failed: point.failed ?? number(at(cell?.cell, 'completion', 'failed')),
            samples: point.samples,
            p50: latencyValue(point, 'median'),
            p90: latencyValue(point, 'p90'),
            energyKj: point.energy === null ? null : point.energy / 1000,
            participating: point.participating,
            allocated: point.allocated,
            replicas: point.replicas,
            wallSeconds: point.wall,
            videoSecondsPerHour: point.secondsRate,
            durationSeconds: generationDuration(at(point.workload, 'generation')),
            frameCount: number(at(point.workload, 'generation', 'frame_count')),
            avgPowerW: point.power,
            enforcedLimitW: point.powerLimit,
            server:
              point.server !== null && typeof point.server === 'object'
                ? {
                    tp: number(at(point.server, 'tp_size')),
                    ulysses: number(at(point.server, 'ulysses_degree')),
                    attention: text(at(point.server, 'attention_backend')) || null,
                  }
                : null,
          };
        });
      }
    } catch (error) {
      result.error = error instanceof Error ? error.message : String(error);
    }
    return result;
  });
  return {
    id: `${saved.runId}.${saved.artifact.id}`,
    runId: saved.runId,
    artifact: {
      id: saved.artifact.id,
      name: saved.artifact.name,
      expired: saved.artifact.expired,
      size_in_bytes: saved.artifact.size_in_bytes,
      digest: saved.artifact.digest,
      stored: true,
    },
    publishedAt,
    sources,
    error: sources.length === 0 ? 'Published artifact has no sources' : null,
  };
}

/** An unstored run read from its GitHub artifacts: never published, never approved. */
export function liveHistoryEntry(saved: StoredArtifact): VideoHistoryEntry {
  const entry = videoHistoryEntry(saved, null);
  return { ...entry, artifact: { ...entry.artifact, stored: false }, approved: false };
}
