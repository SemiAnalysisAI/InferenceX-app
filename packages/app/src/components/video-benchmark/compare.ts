import { at, number, rows, safePath, text } from './bundle';
import type { ServingCell } from './serving';
import type { StoredArtifact, StoredMedia, StoredSource } from './stored';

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
        mediaPath,
      };
    });
}

/** Case records of one dashboard point plus the published media of each path. */
export interface CompareSide {
  records: CaseRecord[];
  media: Map<string, StoredMedia>;
}

/** A stored artifact's observation sources sealed under one manifest SHA. */
export const manifestSources = (
  saved: Pick<StoredArtifact, 'sources'>,
  manifestSha: string,
): StoredSource[] =>
  saved.sources.filter(
    (source) =>
      !source.kind &&
      source.checksums.some(([path, sha]) => path === 'manifest.json' && sha === manifestSha),
  );
