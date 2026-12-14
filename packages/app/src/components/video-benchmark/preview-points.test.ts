import { describe, expect, it } from 'bun:test';
import { createHash } from 'node:crypto';

import type { VideoHistoryPage } from './history';
import { qualifies } from './points';
import preview from './preview-ascend950pr.json';
import { dashboardPoints, previewsFor } from './preview-points';
import { PREVIEWS, validApproval, type PreviewEntry } from './previews/registry';
import type { PreviewRun } from './vendor-preview';

/** One approved H200 observation of `workloadKey`. */
const history = (
  workloadKey: string,
  approved = true,
  observation: Partial<PreviewRun> = {},
): VideoHistoryPage => ({
  schemaVersion: 1,
  nextPage: null,
  entries: [
    {
      id: '1.1',
      runId: '1',
      artifact: { id: 1, name: 'h3-video-1-1', expired: false, size_in_bytes: 1, stored: true },
      publishedAt: '2026-12-07T00:00:00Z',
      approved,
      error: null,
      sources: [
        {
          id: '1',
          sha256: 'a',
          sourceSha: 'b',
          hardware: 'NVIDIA H200',
          execution: 'complete',
          observedAt: '2026-12-07T00:00:00Z',
          kind: 'observation',
          observations: [
            {
              ...preview.runs[0],
              id: 'official:c1',
              hardware: 'NVIDIA H200',
              workload: preview.workload,
              workloadKey,
              ...observation,
            },
          ],
          fidelity: null,
          calibration: null,
          releaseQualified: false,
          error: null,
        },
      ],
    },
  ],
});

describe('dashboardPoints', () => {
  it('adds the Ascend 950PR preview beside an approved run of its workload', () => {
    const added = dashboardPoints([history(preview.workloadKey)]).filter((p) => p.preview);
    expect(added.map((p) => [p.hardwareKey, p.participating])).toEqual([
      ['ascend950pr', 1],
      ['ascend950pr', 2],
      ['ascend950pr', 4],
      ['ascend950pr', 8],
    ]);
    expect(added.every(qualifies)).toBe(true);
  });

  it('leaves the preview out when no approved run shares its workload', () => {
    for (const pages of [[], [history('another-workload')], [history(preview.workloadKey, false)]])
      expect(dashboardPoints(pages).filter((p) => p.preview)).toEqual([]);
  });
});

const stable = (value: unknown) => createHash('sha256').update(JSON.stringify(value)).digest('hex');
const ascend = PREVIEWS.find((entry) => entry.id === 'ascend950pr')!;
const entry = (overrides: Partial<PreviewEntry>): PreviewEntry => ({ ...ascend, ...overrides });

describe('dashboardPoints regression', () => {
  it('shows the Ascend 950PR preview exactly as before the registry', () => {
    // Hash of the four preview points the pre-registry dashboardPoints returned for this history.
    const added = dashboardPoints([history(preview.workloadKey)]).filter((p) => p.preview);
    expect(stable(added)).toBe('b11fdc736aa8711546d70eea1ccd087eb34ab2aee766dd589d723658b32c1afe');
    expect(new Set(added.map((p) => p.runId))).toEqual(new Set(['preview-ascend950pr']));
  });

  it('keeps previews out of History', () => {
    const pages = [history(preview.workloadKey)];
    const before = JSON.stringify(pages);
    dashboardPoints(pages);
    expect(JSON.stringify(pages)).toBe(before);
    expect(pages[0].entries.flatMap((e) => e.sources.flatMap((s) => s.observations))).toHaveLength(
      1,
    );
  });
});

describe('previewsFor', () => {
  const official = dashboardPoints([history(preview.workloadKey)]).filter((p) => !p.preview);

  it('shows only entries with a valid approval record', () => {
    for (const approval of [
      null,
      { approvedBy: '', approvalUrl: 'https://github.com/SemiAnalysisAI/InferenceX-app/pull/1' },
      { approvedBy: 'edwingao28', approvalUrl: 'https://example.com/ok' },
      { approvedBy: 'edwingao28', approvalUrl: 'https://github.com/someone/fork/pull/1' },
    ])
      expect(previewsFor(official, [entry({ approval })])).toEqual([]);
    expect(
      previewsFor(official, [
        entry({
          approval: {
            approvedBy: 'cquil11',
            approvalUrl:
              'https://github.com/SemiAnalysisAI/InferenceX-app/pull/2145#pullrequestreview-1',
          },
        }),
      ]),
    ).toHaveLength(4);
  });

  it('ships every registry entry with a valid approval or none', () => {
    for (const item of PREVIEWS)
      expect(item.approval === null || validApproval(item.approval)).toBe(true);
  });

  it('shows the newest submission of a cell only', () => {
    const newer = entry({
      id: 'ascend950pr-rerun',
      submittedAt: '2026-12-20T00:00:00Z',
      runs: ascend.runs.slice(0, 1).map((run) => ({ ...run, p50: 400 })),
    });
    const shown = previewsFor(official, [ascend, newer]);
    expect(shown.map((p) => [p.runId, p.participating])).toEqual([
      ['preview-ascend950pr-rerun', 1],
      ['preview-ascend950pr', 2],
      ['preview-ascend950pr', 4],
      ['preview-ascend950pr', 8],
    ]);
  });

  it('keeps an older qualified submission when the newer one does not qualify', () => {
    const newer = entry({
      id: 'ascend950pr-short',
      submittedAt: '2026-12-20T00:00:00Z',
      runs: ascend.runs.slice(0, 1).map((run) => ({ ...run, scheduled: 10 })),
    });
    expect(previewsFor(official, [ascend, newer]).map((p) => [p.runId, p.participating])).toEqual([
      ['preview-ascend950pr', 1],
      ['preview-ascend950pr', 2],
      ['preview-ascend950pr', 4],
      ['preview-ascend950pr', 8],
    ]);
  });

  it('drops a preview cell once an official run measures it', () => {
    const measured = dashboardPoints(
      [
        history(preview.workloadKey, true, {
          id: 'official-950:c1',
          hardware: 'Ascend 950PR',
          participating: 2,
        }),
      ],
      [],
    );
    expect(measured.filter((p) => !p.preview).map((p) => p.hardwareKey)).toEqual(['ascend950pr']);
    expect(previewsFor(measured, [ascend]).map((p) => p.participating)).toEqual([1, 4, 8]);
  });

  it('matches each entry to its own workload', () => {
    const other = entry({ id: 'other', workloadKey: 'another-workload' });
    expect(new Set(previewsFor(official, [ascend, other]).map((p) => p.runId))).toEqual(
      new Set(['preview-ascend950pr']),
    );
    const otherOfficial = dashboardPoints([history('another-workload')], []);
    expect(new Set(previewsFor(otherOfficial, [ascend, other]).map((p) => p.runId))).toEqual(
      new Set(['preview-other']),
    );
  });
});
