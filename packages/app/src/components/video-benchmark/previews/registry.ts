/**
 * Reviewed vendor previews. `scripts/build-video-preview.ts` writes a snapshot next to this file
 * but never edits it: a reviewer adds the entry with `approval: null`, and only an InferenceX core
 * member (@SemiAnalysisAI/core, the CODEOWNERS of this folder) may record the approval that lets it
 * reach /vgx. See docs/videogenx-previews.md.
 */

import type { PreviewRun, PreviewSnapshot } from '../vendor-preview';
import ascend950pr from '../preview-ascend950pr.json';

export interface PreviewApproval {
  approvedBy: string;
  approvalUrl: string;
}

/** An approval names a GitHub login and links a SemiAnalysisAI GitHub page. */
export const validApproval = (approval: PreviewApproval | null): approval is PreviewApproval =>
  approval !== null &&
  /^[A-Za-z0-9](?:[A-Za-z0-9-]{0,38})$/u.test(approval.approvedBy) &&
  /^https:\/\/github\.com\/SemiAnalysisAI\/[\w.-]+\/(?:pull|issues)\/\d+(?:[#?/][^\s]*)?$/u.test(
    approval.approvalUrl,
  );

export interface PreviewEntry {
  /** Stable id; the dashboard labels its points `preview-<id>`. */
  id: string;
  hardwareKey: string;
  /** Orders submissions of one deployment; the newest one shows. */
  submittedAt: string;
  /**
   * Who approved display and where, or null until then. `approvedBy` is the GitHub login of an
   * InferenceX core member; `approvalUrl` links that approval (PR review or comment). The importer
   * never sets it.
   */
  approval: PreviewApproval | null;
  workload: string;
  workloadKey: string;
  runs: PreviewRun[];
}

/** A snapshot written by the importer, as a registry entry. */
export const fromSnapshot = (
  snapshot: PreviewSnapshot,
  approval: PreviewApproval | null,
): PreviewEntry => ({
  id: snapshot.id,
  hardwareKey: snapshot.hardwareKey,
  submittedAt: snapshot.submittedAt,
  approval,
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
    // Wenyao Gao published it as an official preview in #2030.
    approval: {
      approvedBy: 'edwingao28',
      approvalUrl: 'https://github.com/SemiAnalysisAI/InferenceX-app/pull/2030',
    },
    ...(ascend950pr as Pick<PreviewEntry, 'workload' | 'workloadKey' | 'runs'>),
  },
  // New submissions: `fromSnapshot(snapshot as PreviewSnapshot, null)` with
  // `import snapshot from './<id>.json'`; a core member fills in the approval.
];
