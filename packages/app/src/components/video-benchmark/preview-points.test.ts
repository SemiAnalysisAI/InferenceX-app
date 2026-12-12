import { describe, expect, it } from 'bun:test';
import type { VideoHistoryPage } from './history';
import { qualifies } from './points';
import preview from './preview-ascend950pr.json';
import { dashboardPoints } from './preview-points';

/** One approved H200 observation of `workloadKey`. */
const history = (workloadKey: string, approved = true): VideoHistoryPage => ({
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
