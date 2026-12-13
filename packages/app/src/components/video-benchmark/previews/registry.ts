/**
 * Reviewed vendor previews. `scripts/build-video-preview.ts` writes a snapshot next to this file
 * but never edits it: a reviewer adds the entry, and only `approved: true` entries reach /vgx.
 * See docs/videogenx-previews.md.
 */

import type { PreviewRun, PreviewSnapshot } from '../vendor-preview';
import ascend950pr from '../preview-ascend950pr.json';

export interface PreviewEntry {
  /** Stable id; the dashboard labels its points `preview-<id>`. */
  id: string;
  hardwareKey: string;
  /** Orders submissions of one deployment; the newest one shows. */
  submittedAt: string;
  /** Set by a reviewer once an owner approves display. The importer never sets it. */
  approved: boolean;
  workload: string;
  workloadKey: string;
  runs: PreviewRun[];
}

/** A snapshot written by the importer, as a registry entry. */
export const fromSnapshot = (snapshot: PreviewSnapshot, approved: boolean): PreviewEntry => ({
  id: snapshot.id,
  hardwareKey: snapshot.hardwareKey,
  submittedAt: snapshot.submittedAt,
  approved,
  workload: snapshot.workload,
  workloadKey: snapshot.workloadKey,
  runs: snapshot.runs,
});

export const PREVIEWS: PreviewEntry[] = [
  {
    // Huawei's vendor-run 950PR results. The snapshot predates the manifest format and is kept
    // byte-for-byte, so its id stays the original `ascend950pr` run label.
    id: 'ascend950pr',
    hardwareKey: 'ascend950pr',
    submittedAt: '2026-12-08T00:00:00Z',
    approved: true,
    ...(ascend950pr as Pick<PreviewEntry, 'workload' | 'workloadKey' | 'runs'>),
  },
  // New submissions: `fromSnapshot(snapshot as PreviewSnapshot, false)` with
  // `import snapshot from './<id>.json'`, flipped to true after owner approval.
];
