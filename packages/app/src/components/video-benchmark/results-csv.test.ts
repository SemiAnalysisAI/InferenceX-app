import { describe, expect, it } from 'bun:test';
import retainedHistory from '../../../cypress/fixtures/api/video-history.json';
import type { VideoHistoryPage } from './history';
import type { VideoPoint } from './metrics';
import { namedRunPoints, videoPoints } from './points';
import { DEFAULT_RESULTS_STATE, resultProjection } from './results';
import { RESULT_CSV_COLUMNS, resultCsvRows } from './results-csv';

describe('VideoGenX overview CSV rows', () => {
  it('keeps exact named provenance, both GPU bases, units, and unknown values', () => {
    const history = structuredClone(retainedHistory) as unknown as VideoHistoryPage;
    for (const entry of history.entries) {
      entry.approved = false;
      for (const source of entry.sources)
        for (const point of source.observations) point.videoSecondsPerHour = 240;
    }
    const runId = history.entries.find((entry) =>
      entry.sources.some((source) => source.hardware.includes('B200')),
    )!.runId;
    const projection = resultProjection(
      videoPoints([history]),
      { ...DEFAULT_RESULTS_STATE, unofficialRun: runId, costTier: 'r' },
      namedRunPoints([history], runId),
    );
    const rows = resultCsvRows(projection);
    expect(RESULT_CSV_COLUMNS).toEqual(Object.keys(rows[0]));
    expect(rows).toHaveLength(projection.overlayCells.length);
    expect(rows).toHaveLength(1);
    const cell = projection.overlayCells[0];
    expect(rows[0]).toMatchObject({
      channel: 'named',
      approved: false,
      published_at: null,
      run_id: runId,
      artifact_id: cell.point.artifactId,
      source_manifest_sha256: cell.point.id.split(':')[0],
      point_id: cell.point.id,
      workload_key: cell.point.workloadKey,
      participating_gpus: cell.point.participating,
      allocated_gpus: cell.point.allocated,
      cost_tier: 'r',
      participating_cost_usd_per_video: cell.cost.participating?.perVideo ?? null,
      allocated_cost_usd_per_video: cell.cost.allocated?.perVideo ?? null,
      gpu_board_energy_j_per_clip: cell.joulesPerClip,
      duration_s: cell.metadata.duration,
      video_seconds_per_s: 240 / 3600,
      participating_cost_usd_per_video_s: cell.cost.participating!.perHour / 240,
      allocated_cost_usd_per_video_s: cell.cost.allocated!.perHour / 240,
    });
  });

  it('marks a preview cell, which has no source manifest', () => {
    const official = videoPoints([retainedHistory as unknown as VideoHistoryPage]).find(
      (p) => p.hardwareKey === 'h200' && p.concurrency === 1 && p.scheduled === 20,
    )!;
    const preview: VideoPoint = {
      ...official,
      id: 'vendor:c1',
      hardwareKey: 'mi355x',
      preview: true,
    };
    const rows = resultCsvRows(resultProjection([official, preview], DEFAULT_RESULTS_STATE));
    expect(rows.map((row) => [row.hardware, row.channel, row.source_manifest_sha256])).toEqual([
      ['h200', 'official', official.id.split(':')[0]],
      ['mi355x', 'preview', null],
    ]);
  });
});
