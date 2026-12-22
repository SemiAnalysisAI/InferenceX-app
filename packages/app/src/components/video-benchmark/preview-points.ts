import { runtimeKey } from './deployment';
import type { VideoHistoryPage } from './history';
import type { VideoPoint } from './metrics';
import { byHardware, qualifies, toPoint, videoPoints } from './points';
import { PREVIEWS, validApproval, type PreviewEntry } from './previews/registry';

/** One entry's points, labelled `preview-<id>` with no artifact behind them. */
export function previewPoints(entry: PreviewEntry): VideoPoint[] {
  const { workload, workloadKey } = entry;
  return entry.runs.map(({ observedAt, ...observation }) => ({
    ...toPoint({ ...observation, workload, workloadKey }, `preview-${entry.id}`, 0, observedAt),
    preview: true,
  }));
}

/** A cell is one hardware, runtime (engine, optimizations, precision) and chip count of a workload. */
const cellKey = (p: VideoPoint) =>
  `${p.workloadKey}:${p.hardwareKey}:${runtimeKey(p)}:${p.participating ?? 'na'}`;

/**
 * The preview points /vgx may chart beside `official`:
 * - only registry entries with a core member's approval record;
 * - only workloads that already hold an approved official point, so a preview never adds an
 *   empty legend row or a workload of its own;
 * - only points `qualifies` admits, and per cell only the newest of those;
 * - none for a cell an official run already measured, which supersedes it.
 */
export function previewsFor(official: VideoPoint[], entries: PreviewEntry[] = PREVIEWS) {
  const workloads = new Set(official.map((p) => p.workloadKey));
  const measured = new Set(official.filter(qualifies).map(cellKey));
  const seen = new Set<string>();
  return (
    entries
      .filter((entry) => validApproval(entry.approval))
      .toSorted((a, b) => Date.parse(b.submittedAt) - Date.parse(a.submittedAt))
      .flatMap(previewPoints)
      // Only a chartable point may stand for its cell, so an unqualified resubmission never hides an
      // older qualified one.
      .filter(qualifies)
      .filter((point) => {
        const key = cellKey(point);
        if (!workloads.has(point.workloadKey) || measured.has(key) || seen.has(key)) return false;
        seen.add(key);
        return true;
      })
  );
}

/**
 * What /vgx and its API chart: approved History, joined by the approved previews of its
 * workloads; `resultProjection` decides when they show. History itself stays CI publications only.
 */
export function dashboardPoints(
  pages: VideoHistoryPage[],
  entries: PreviewEntry[] = PREVIEWS,
): VideoPoint[] {
  const official = videoPoints(pages);
  const previews = previewsFor(official, entries);
  return previews.length > 0 ? [...official, ...previews].toSorted(byHardware) : official;
}
