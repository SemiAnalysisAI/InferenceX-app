import { describe, expect, it } from 'bun:test';
import retainedHistory from '../../../cypress/fixtures/api/video-history.json';
import type { VideoHistoryPage } from './history';
import { namedRunPoints, videoPoints } from './points';
import { DEFAULT_RESULTS_STATE, resultProjection } from './results';
import { resultsChartSeries, resultsSelection } from './results-chart';
import { RESULT_CSV_COLUMNS, resultCsvRows } from './results-csv';
import type { ResultsEvidence } from './results-evidence';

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

  it('exports the median latency the chart plots, beside the client-ready P50 the run recorded', () => {
    const b200 = videoPoints([retainedHistory as unknown as VideoHistoryPage]).find(
      (point) => point.hardwareKey === 'b200' && point.concurrency === 1,
    )!;
    // The run recorded a client-ready P50 of 118 s; its measured requests have a 119 s median.
    const projection = resultProjection(
      [
        {
          ...b200,
          p50: 119,
          videoSecondsPerHour: 240,
          results: { clientP50: 118 } as ResultsEvidence,
        },
      ],
      DEFAULT_RESULTS_STATE,
    );
    const [series] = resultsChartSeries(projection.cells, resultsSelection(projection.state));
    expect(series.points.map((point) => point.x)).toEqual([119]);
    expect(resultCsvRows(projection).map((row) => [row.p50_s, row.client_p50_s])).toEqual([
      [119, 118],
    ]);
  });
});
