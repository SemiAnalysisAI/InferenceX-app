import { at, number, rows, safePath, text } from './bundle';
import { fileCheckReportForSlot, type FileCheckReport } from './file-checks';
import type { VideoPoint } from './metrics';
import type { ServingCell } from './serving';
import {
  storedCell,
  type StoredArtifact,
  type StoredCell,
  type StoredMedia,
  type StoredSource,
} from './stored';

/** One measurement request of a serving cell, with its case identity and retained media path. */
export interface CaseRecord {
  slotId: string;
  caseId: string | null;
  prompt: string | null;
  seed: number | null;
  status: string;
  /** Technical validity of the decoded media; null when not recorded. */
  valid: boolean | null;
  /** Submit-to-downloaded-media seconds for this request. */
  seconds: number | null;
  /** How the attempt ended, as recorded (`completed`, `timed_out`, `invalid_media`, …). */
  outcome?: string;
  /** Seconds the whole attempt took, which a request that produced no media still records. */
  attemptSeconds?: number;
  /** Bundle-relative media path (`gpu/c1/baseline/artifacts/….mp4`); null without a safe path. */
  mediaPath: string | null;
}

/**
 * Measurement-phase records of a cell. A record's own `case_id`/`prompt`/`seed`
 * win; older records without them fall back to the plan case their slot id
 * names (`measurement-r001-c003` → third plan case).
 */
export function caseRecords(cell: Pick<ServingCell, 'run' | 'runPath'>): CaseRecord[] {
  const cases = rows(at(cell.run, 'plan', 'cases'));
  const directory = cell.runPath.slice(0, cell.runPath.lastIndexOf('/') + 1);
  return rows(at(cell.run, 'records'))
    .filter((record) => at(record, 'phase') === 'measurement')
    .map((record): CaseRecord => {
      const slotId = text(at(record, 'slot_id'));
      const index = /-c(?<n>\d+)$/u.exec(slotId)?.groups?.n;
      const planCase = index === undefined ? null : (cases[Number(index) - 1] ?? null);
      const seconds = number(at(record, 'submit_to_media_seconds'));
      const outcome =
        text(at(record, 'outcome')) ||
        text(at(record, 'failure_classification')) ||
        text(at(record, 'error_type'));
      const attempt = number(at(record, 'latency_seconds'));
      const valid = at(record, 'media', 'valid');
      let mediaPath: string | null = null;
      try {
        const relative = text(at(record, 'artifact_path'));
        if (relative) mediaPath = safePath(`${directory}${safePath(relative)}`);
      } catch {
        // Unsafe manifest paths never become media URLs.
      }
      return {
        slotId,
        caseId: text(at(record, 'case_id')) || text(at(planCase, 'case_id')) || null,
        prompt: text(at(record, 'prompt')) || text(at(planCase, 'prompt')) || null,
        seed: number(at(record, 'seed')) ?? number(at(planCase, 'seed')),
        status: text(at(record, 'status')),
        valid: typeof valid === 'boolean' ? valid : null,
        seconds: seconds !== null && seconds > 0 ? seconds : null,
        ...(outcome ? { outcome } : {}),
        ...(attempt !== null && attempt > 0 ? { attemptSeconds: attempt } : {}),
        mediaPath,
      };
    });
}

/** Case records of one dashboard point plus the published media of each path. */
export interface CompareSide {
  records: CaseRecord[];
  media: Map<string, StoredMedia>;
  fileChecks?: ReadonlyMap<string, FileCheckReport>;
}

/**
 * The cell's records inside one observation source, with the cell and bundle they were read from;
 * null when the source lacks the cell. Contract violations throw, as in the run views.
 */
function sourceSide(source: StoredSource, cellId: string): (CompareSide & StoredCell) | null {
  const found = storedCell(source, cellId);
  if (!found) return null;
  const records = caseRecords(found.cell);
  const media = new Map(source.assets);
  const fileChecks = new Map<string, FileCheckReport>();
  for (const record of records) {
    if (
      record.valid &&
      record.status === 'succeeded' &&
      record.mediaPath &&
      media.has(record.mediaPath)
    )
      fileChecks.set(record.slotId, fileCheckReportForSlot(found.cell.run, record.slotId));
  }
  return { ...found, records, media, fileChecks };
}

/**
 * Resolve a dashboard point inside its stored artifact (`format=published`): the
 * observation source whose manifest SHA the point id names, else the first
 * source that publishes the point's cell. A malformed source is skipped so a
 * readable sibling still resolves (as `videoHistoryEntry` isolates sources);
 * its error is rethrown only when no source publishes the cell, so an
 * unreadable artifact is never reported as one without the cell. Nothing is
 * synthesised for a missing cell.
 */
export function compareSide(saved: StoredArtifact, point: VideoPoint): CompareSide & StoredCell {
  if (
    saved.storageVersion !== 1 ||
    saved.runId !== point.runId ||
    saved.artifact.id !== point.artifactId
  )
    throw new Error('Stored artifact identity mismatch');
  const wanted = point.id.split(':')[0];
  const cellId = point.cell ?? `c${point.concurrency ?? 1}`;
  let fallback: ReturnType<typeof sourceSide> = null;
  let sourceError: Error | null = null;
  for (const source of saved.sources) {
    if (source.kind) continue;
    let found: ReturnType<typeof sourceSide>;
    try {
      found = sourceSide(source, cellId);
    } catch (error) {
      sourceError ??= error instanceof Error ? error : new Error(String(error));
      continue;
    }
    if (found === null) continue;
    if (found.bundle.manifestSha256 === wanted) return found;
    fallback ??= found;
  }
  if (fallback !== null) return fallback;
  if (sourceError !== null) throw sourceError;
  throw new Error(`Published artifact has no ${cellId} cell`);
}
