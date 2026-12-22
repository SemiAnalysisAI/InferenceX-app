import { describe, expect, it } from 'bun:test';

import fixture from '../../../cypress/fixtures/api/video-history.json';
import type { VideoHistoryPage } from '@/components/video-benchmark/history';
import type { VideoPoint } from '@/components/video-benchmark/metrics';
import { videoPoints } from '@/components/video-benchmark/points';
import type { ResultsEvidence } from '@/components/video-benchmark/results-evidence';

import { powerXVideoHref } from './video-powerx-href';
import {
  videoGpuBreakdown,
  videoHeadroomRows,
  videoPowerXAvailability,
  videoPowerXCells,
  videoPowerDeployments,
  videoPowerXData,
  videoPowerXView,
} from './video-powerx';

const eligible = videoPoints([fixture as unknown as VideoHistoryPage]).find(
  (p) => p.hardwareKey === 'h200' && p.concurrency === 1 && p.scheduled === 20,
)!;
const model = eligible.model;

/** One deployment as History records it: avg and peak are aggregate watts over `gpus` boards. */
const deployment = (
  name: string,
  hardwareKey: string,
  p50: number,
  power: { gpus?: number; avgPowerW?: number; peakPowerW?: number; energyKj?: number } = {},
  results: Partial<ResultsEvidence> = {},
): VideoPoint => {
  const { gpus = 4, avgPowerW = 2000, peakPowerW = 2400, energyKj = 400 } = power;
  return {
    ...eligible,
    id: `${name}:c1`,
    runId: '100',
    hardwareKey,
    participating: gpus,
    allocated: gpus,
    p50,
    p90: p50 + 1,
    avgPowerW,
    energyKj,
    enforcedLimitW: 2800,
    results: {
      ...(eligible.results as ResultsEvidence),
      engine: 'sglang',
      precision: 'bf16',
      powerValid: true,
      powerSamples: 120,
      peakPowerW,
      ...results,
    },
  };
};

const selection = { model, workload: null, precisions: [] };
const cellsOf = (points: VideoPoint[]) => videoPowerXCells(points, selection).cells;
const rowsOf = (points: VideoPoint[]) => videoPowerXData(cellsOf(points), 'p50').points;

describe('videoPowerXCells', () => {
  it("opens a model's own workload when the pick belongs to another model", () => {
    const wan = 'Wan-AI/Wan2.2-T2V-A14B-Diffusers';
    const key = JSON.parse(eligible.workloadKey!) as { plan: { model_id: string } };
    const wanKey = JSON.stringify({ ...key, plan: { ...key.plan, model_id: wan } });
    const points = [
      deployment('h3-h200', 'h200', 60),
      { ...deployment('wan-h200', 'h200', 90), model: wan, workloadKey: wanKey },
    ];
    // A Wan workload pick, kept after switching the model to MiniMax-H3.
    const wanWorkload = videoPowerXCells(points, { ...selection, model: wan }).workload;
    const { cells, workload } = videoPowerXCells(points, { ...selection, workload: wanWorkload });
    expect(videoPowerXData(cells, 'p50').points.map((row) => row.hwKey)).toEqual(['h200_sglang']);
    expect(workload).toBe(videoPowerXCells(points, selection).workload);
  });
});

const late = (gpus: number, observedAt: string): VideoPoint => ({
  ...deployment(`h200-${gpus}`, 'h200', 240 / gpus, { gpus }),
  observedAt,
});

describe('videoPowerXData', () => {
  it('reads kJ per clip, W per participating GPU, % of TDP and the modeled boundaries', () => {
    const cells = cellsOf([deployment('h200', 'h200', 60)]);
    const [row] = rowsOf([deployment('h200', 'h200', 60)]);
    expect(row.x).toBe(60);
    expect(videoPowerXData(cells, 'gpus').points[0].x).toBe(4);
    expect(videoPowerXData(cells, 'videosPerGpuHour').points[0].x).toBeCloseTo(5.9732, 4);
    expect(row.tp).toBe(4);
    expect(row.measuredKjPerClip?.y).toBe(400);
    expect(row.measuredAvgPower?.y).toBe(500);
    // H200 TDP is 700 W.
    expect(row.measuredPowerPercentTdp?.y).toBeCloseTo((500 / 700) * 100, 6);
    expect(row.video).toMatchObject({
      key: '100:h200:c1',
      powerValid: true,
      powerSamples: 120,
      peakWattsPerGpu: 600,
      tdpWatts: 700,
    });
    // fixed-seq-len, CPU modeled, scale-out off; facility is IT times the H200 PUE of 1.3.
    expect(row.itModeledWatts?.y).toBeCloseTo(782.27, 2);
    expect(row.itModeledKjPerClip?.y).toBeCloseTo((400 * row.itModeledWatts!.y) / 500, 6);
    expect(row.utilityModeledKjPerClip?.y).toBeCloseTo(row.itModeledKjPerClip!.y * 1.3, 6);
  });

  it('dates every row of one workflow run by its first day, so one run draws one line', () => {
    const rows = rowsOf([late(2, '2026-12-02T00:40:00Z'), late(4, '2026-12-01T23:10:00Z')]);
    expect(rows.map((point) => point.date)).toEqual(['2026-12-01', '2026-12-01']);
  });
});

describe('videoHeadroomRows', () => {
  it('reads headroom and sizing from the observed peak in place of P90, if one was recorded', () => {
    const [row, noPeak] = videoHeadroomRows(
      rowsOf([
        deployment('h200', 'h200', 60),
        deployment('h200-8', 'h200', 30, { gpus: 8 }, { peakPowerW: null }),
      ]),
    );
    expect(row).toMatchObject({ hwKey: 'h200_sglang', gpus: 4, avgWatts: 500, peakWatts: 600 });
    expect(row.peakPercentTdp).toBeCloseTo((600 / 700) * 100, 6);
    expect(row.headroomPercent).toBeCloseTo(100 - (600 / 700) * 100, 6);
    // Sized like a token row at P90: 700 W rated vs 600 W peak plus the 10% margin.
    expect(row.sizingGainPercent).toBeCloseTo(6.0606, 3);
    expect(noPeak).toMatchObject({
      gpus: 8,
      peakWatts: null,
      headroomPercent: null,
      sizingGainPercent: null,
    });
  });
});

const chips = (energyJ: number | null) => [
  { index: 1, uuid: 'a', role: 'dit', energyJ: 300_000 },
  { index: 2, uuid: 'b', role: 'vae', energyJ },
];

describe('videoGpuBreakdown', () => {
  it('splits measured energy per valid clip by GPU, shares summing to 100', () => {
    const rows = videoGpuBreakdown(chips(100_000), 20);
    expect(rows.map((row) => row.kjPerClip)).toEqual([15, 5]);
    expect(rows.map((row) => row.sharePercent)).toEqual([75, 25]);
  });

  it('draws nothing when any GPU lacks its energy', () => {
    expect(videoGpuBreakdown(chips(null), 20)).toEqual([]);
  });
});

describe('videoPowerXView', () => {
  it('returns the rows the chart draws, with the unavailable boundaries named', () => {
    const points = [
      deployment('b200', 'b200', 30),
      deployment('h200', 'h200', 60, {}, { powerValid: false }),
    ];
    const view = videoPowerXView(points, { ...selection, x: 'gpus' });
    const chart = videoPowerXData(cellsOf(points), 'gpus').points;
    expect(view.rows.map((r) => [r.hwKey, r.x, r.kjPerClip, r.wattsPerGpu, r.percentTdp])).toEqual(
      chart.map((r) => [
        r.hwKey,
        r.x,
        r.measuredKjPerClip?.y ?? null,
        r.measuredAvgPower?.y ?? null,
        r.measuredPowerPercentTdp?.y ?? null,
      ]),
    );
    expect(view.rows.find((row) => row.hwKey === 'h200_sglang')).toMatchObject({
      powerValid: false,
      kjPerClip: null,
    });
    const invalid = chart.find((row) => row.hwKey === 'h200_sglang')!;
    expect(invalid.video?.peakWattsPerGpu).toBeNull();
    expect(Object.keys(invalid).filter((key) => /measured|Modeled|Provisioned/.test(key))).toEqual(
      [],
    );
    expect(view.headroom.map((row) => row.hwKey)).toEqual(['b200_sglang']);
    expect(Object.keys(view.unavailable).toSorted()).toEqual(['p90', 'tokenUnits']);
  });
});

describe('videoPowerXAvailability', () => {
  it('offers each video model under the video scenario with its precisions', () => {
    const points = [
      deployment('b200', 'b200', 30),
      deployment('b200-fp8', 'b200', 20, {}, { precision: 'fp8' }),
    ];
    expect(videoPowerXAvailability(points)).toEqual([
      { model, sequence: 'video-clip', precisions: ['fp8', 'bf16'] },
    ]);
  });
});

describe('powerXVideoHref', () => {
  it('opens Over Time on the deployment, in the reader locale', () => {
    const [cell] = cellsOf([deployment('h200', 'h200', 60)]);
    const href = powerXVideoHref(cell, 'minimax-h3', 'zh');
    const url = new URL(href, 'https://x.test');
    expect(url.pathname).toBe('/zh/pwx');
    expect(Object.fromEntries(url.searchParams)).toEqual({
      g_model: model,
      i_seq: 'video-clip',
      i_vwork: 'minimax-h3',
      i_prec: 'bf16',
      i_metric: 'y_measuredPowerTimeline',
      i_vpoint: '100:h200:c1',
    });
  });
});

const deploymentRows = (...specs: [string, number, boolean?][]) =>
  rowsOf(
    specs.map(([hw, gpus, valid = true]) =>
      deployment(`${hw}-${gpus}`, hw, 240 / gpus, { gpus }, { powerValid: valid }),
    ),
  );

describe('videoPowerDeployments', () => {
  it('offers only measured deployments, GPU by GPU, and opens on the most shared GPU count', () => {
    const rows = deploymentRows(
      ['h200', 8],
      ['h200', 2],
      ['h100', 4],
      ['h200', 4],
      ['h100', 8, false],
    );
    const { deployments, preferred } = videoPowerDeployments(rows);
    expect(deployments.map((point) => [point.hwKey.split('_')[0], point.tp])).toEqual([
      ['h200', 2],
      ['h200', 4],
      ['h200', 8],
      ['h100', 4],
    ]);
    // 4 GPUs is the one count both GPUs ran; it opens on the first GPU in legend order.
    expect(preferred).toBe(deployments[1]);
    expect(videoHeadroomRows(rows).map((row) => row.key)).toEqual(
      deployments.map((point) => point.video!.key),
    );
  });
});
