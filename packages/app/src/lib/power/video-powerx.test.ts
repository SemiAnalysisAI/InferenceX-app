import { describe, expect, it } from 'bun:test';

import fixture from '../../../cypress/fixtures/api/video-history.json';
import type { VideoHistoryPage } from '@/components/video-benchmark/history';
import type { VideoPoint } from '@/components/video-benchmark/metrics';
import { videoPoints } from '@/components/video-benchmark/points';
import { chartedCells, RESULTS_Y_METRICS } from '@/components/video-benchmark/results-chart';
import type { ResultsEvidence } from '@/components/video-benchmark/results-evidence';
import {
  buildPowerBreakdowns,
  powerBreakdownAxis,
  powerBreakdownInteractivity,
} from '@/components/inference/utils/power-breakdown';

import { powerXVideoHref } from './video-powerx-href';
import {
  videoGpuBreakdown,
  videoHeadroomRows,
  videoPowerXAvailability,
  videoPowerXCells,
  videoPowerDeployments,
  videoPowerXData,
  videoPowerXView,
  VIDEO_X_FIELDS,
} from './video-powerx';

const eligible = videoPoints([fixture as unknown as VideoHistoryPage]).find(
  (p) => p.hardwareKey === 'h200' && p.concurrency === 1 && p.scheduled === 20,
)!;
const model = eligible.model;

/** One deployment as History records it: avg and peak are aggregate watts over `gpus` boards. */
const deployment = (
  name: string,
  hardwareKey: string,
  engine: string,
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
      engine,
      precision: 'bf16',
      powerValid: true,
      powerSamples: 120,
      peakPowerW,
      ...results,
    },
  };
};

const selection = { model, workload: null, precisions: [] };

describe('videoPowerXCells', () => {
  it('keeps the one engine /vgx draws for each GPU: its BF16 winner', () => {
    const points = [
      deployment('b200-sglang', 'b200', 'sglang', 30),
      deployment('b200-vllm', 'b200', 'vllm-omni', 40),
      deployment('h200-sglang', 'h200', 'sglang', 60),
    ];
    const { projection, cells } = videoPowerXCells(points, selection);
    expect(cells).toEqual(chartedCells(projection, projection.state));
    const { points: rows } = videoPowerXData(cells, 'p50');
    expect(rows.map((row) => row.hwKey).toSorted()).toEqual(['b200_sglang', 'h200_sglang']);
  });

  it("opens a model's own workload when the pick belongs to another model", () => {
    const wan = 'Wan-AI/Wan2.2-T2V-A14B-Diffusers';
    const key = JSON.parse(eligible.workloadKey!) as { plan: { model_id: string } };
    const wanKey = JSON.stringify({ ...key, plan: { ...key.plan, model_id: wan } });
    const points = [
      deployment('h3-h200', 'h200', 'sglang', 60),
      { ...deployment('wan-h200', 'h200', 'sglang', 90), model: wan, workloadKey: wanKey },
    ];
    // A Wan workload pick, kept after switching the model to MiniMax-H3.
    const wanWorkload = videoPowerXCells(points, { ...selection, model: wan }).workload;
    const { cells, workload } = videoPowerXCells(points, { ...selection, workload: wanWorkload });
    expect(videoPowerXData(cells, 'p50').points.map((row) => row.hwKey)).toEqual(['h200_sglang']);
    expect(workload).toBe(videoPowerXCells(points, selection).workload);
  });
});

const lateDeployment = (gpus: number, observedAt: string): VideoPoint => ({
  ...deployment(`h200-${gpus}`, 'h200', 'sglang', 240 / gpus, { gpus }),
  observedAt,
});

describe('videoPowerXData', () => {
  const [row] = videoPowerXData(
    videoPowerXCells([deployment('h200', 'h200', 'sglang', 60)], selection).cells,
    'p50',
  ).points;

  it('reads kJ per clip, W per participating GPU and % of TDP from History', () => {
    expect(row.x).toBe(60);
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
      enforcedLimitWattsPerGpu: 700,
      tdpWatts: 700,
    });
  });

  it('swaps the x axis between clip time, videos per GPU-hour and GPUs', () => {
    const cells = videoPowerXCells([deployment('h200', 'h200', 'sglang', 60)], selection).cells;
    expect(videoPowerXData(cells, 'gpus').points[0].x).toBe(4);
    const perHour = RESULTS_Y_METRICS.videosPerGpuHour.value(cells[0], { basis: 'participating' });
    expect(perHour).toBeGreaterThan(0);
    expect(videoPowerXData(cells, 'videosPerGpuHour').points[0].x).toBe(perHour!);
  });

  it('dates every row of one workflow run by its first day, so one run draws one line', () => {
    const cells = videoPowerXCells(
      [lateDeployment(2, '2026-12-02T00:40:00Z'), lateDeployment(4, '2026-12-01T23:10:00Z')],
      selection,
    ).cells;
    expect(cells).toHaveLength(2);
    expect(videoPowerXData(cells, 'p50').points.map((point) => point.date)).toEqual([
      '2026-12-01',
      '2026-12-01',
    ]);
  });

  it('keeps a deployment with invalid power as a row without any measured field', () => {
    const cells = videoPowerXCells(
      [deployment('h200', 'h200', 'sglang', 60, {}, { powerValid: false })],
      selection,
    ).cells;
    const [invalid] = videoPowerXData(cells, 'p50').points;
    expect(invalid.video?.powerValid).toBe(false);
    expect(invalid.video?.peakWattsPerGpu).toBeNull();
    for (const key of [
      'measuredKjPerClip',
      'measuredAvgPower',
      'measuredPowerTimeline',
      'measuredPowerPercentTdp',
    ])
      expect(key in invalid).toBe(false);
    expect(videoHeadroomRows([invalid])).toEqual([]);
  });
});

describe('videoHeadroomRows', () => {
  it('reads GPU-only headroom and sizing from the observed peak', () => {
    const { points } = videoPowerXData(
      videoPowerXCells([deployment('h200', 'h200', 'sglang', 60)], selection).cells,
      'p50',
    );
    const [row] = videoHeadroomRows(points);
    expect(row).toMatchObject({ hwKey: 'h200_sglang', gpus: 4, avgWatts: 500, peakWatts: 600 });
    expect(row.peakPercentTdp).toBeCloseTo((600 / 700) * 100, 6);
    expect(row.headroomPercent).toBeCloseTo(100 - (600 / 700) * 100, 6);
    expect(row.sizingGainPercent).toBeCloseTo((700 / 600 - 1) * 100, 6);
  });

  it('lists every measured deployment, GPU by GPU in registry order, then by GPU count', () => {
    expect(
      videoHeadroomRows(
        deploymentRows(['h100', 8], ['h200', 8], ['h100', 2], ['h200', 1], ['h200', 4, false]),
      ).map((row) => [row.hwKey.split('_')[0], row.gpus]),
    ).toEqual([
      ['h200', 1],
      ['h200', 8],
      ['h100', 2],
      ['h100', 8],
    ]);
  });

  it('leaves headroom and sizing null without a recorded peak', () => {
    const { points } = videoPowerXData(
      videoPowerXCells(
        [deployment('h200', 'h200', 'sglang', 60, {}, { peakPowerW: null })],
        selection,
      ).cells,
      'p50',
    );
    expect(videoHeadroomRows(points)[0]).toMatchObject({
      peakWatts: null,
      headroomPercent: null,
      sizingGainPercent: null,
    });
  });
});

describe('videoGpuBreakdown', () => {
  it('splits measured energy per valid clip by GPU, shares summing to 100', () => {
    const rows = videoGpuBreakdown(
      [
        { index: 1, uuid: 'a', role: 'dit', energyJ: 300_000 },
        { index: 2, uuid: 'b', role: 'vae', energyJ: 100_000 },
      ],
      20,
    );
    expect(rows.map((row) => row.kjPerClip)).toEqual([15, 5]);
    expect(rows.map((row) => row.sharePercent)).toEqual([75, 25]);
  });

  it('draws nothing when any GPU lacks its energy', () => {
    expect(
      videoGpuBreakdown(
        [
          { index: 1, uuid: 'a', role: null, energyJ: 300_000 },
          { index: 2, uuid: 'b', role: null, energyJ: null },
        ],
        20,
      ),
    ).toEqual([]);
  });
});

describe('videoPowerXView', () => {
  it('returns the rows the chart draws, with the unavailable boundaries named', () => {
    const points = [
      deployment('b200', 'b200', 'sglang', 30),
      deployment('h200', 'h200', 'sglang', 60, {}, { powerValid: false }),
    ];
    const view = videoPowerXView(points, { ...selection, x: 'gpus' });
    const chart = videoPowerXData(videoPowerXCells(points, selection).cells, 'gpus').points;
    expect(
      view.rows.map(({ hwKey, x, kjPerClip, wattsPerGpu, percentTdp }) => ({
        hwKey,
        x,
        kjPerClip,
        wattsPerGpu,
        percentTdp,
      })),
    ).toEqual(
      chart.map((row) => ({
        hwKey: row.hwKey,
        x: row.x,
        kjPerClip: row.measuredKjPerClip?.y ?? null,
        wattsPerGpu: row.measuredAvgPower?.y ?? null,
        percentTdp: row.measuredPowerPercentTdp?.y ?? null,
      })),
    );
    expect(view.rows.find((row) => row.hwKey === 'h200_sglang')).toMatchObject({
      powerValid: false,
      kjPerClip: null,
    });
    expect(view.headroom.map((row) => row.hwKey)).toEqual(['b200_sglang']);
    expect(view.boundary).toBe('gpu');
    expect(Object.keys(view.unavailable).toSorted()).toEqual([
      'facility',
      'it',
      'p90',
      'tokenUnits',
    ]);
  });
});

describe('videoPowerXAvailability', () => {
  it('offers each video model under the video scenario with its precisions', () => {
    const points = [
      deployment('b200', 'b200', 'sglang', 30),
      deployment('b200-fp8', 'b200', 'sglang', 20, {}, { precision: 'fp8' }),
    ];
    expect(videoPowerXAvailability(points)).toEqual([
      { model, sequence: 'video-clip', precisions: ['fp8', 'bf16'] },
    ]);
  });
});

describe('powerXVideoHref', () => {
  it('opens Over Time on the deployment, in the reader locale', () => {
    const [cell] = videoPowerXCells([deployment('h200', 'h200', 'sglang', 60)], selection).cells;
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
  videoPowerXData(
    videoPowerXCells(
      specs.map(([hw, gpus, valid = true]) =>
        deployment(`${hw}-${gpus}`, hw, 'sglang', 240 / gpus, { gpus }, { powerValid: valid }),
      ),
      selection,
    ).cells,
    'p50',
  ).points;

describe('videoPowerDeployments', () => {
  it('offers only measured deployments, GPU by GPU, and opens on the most shared GPU count', () => {
    const { deployments, preferred } = videoPowerDeployments(
      deploymentRows(['h200', 8], ['h200', 2], ['h100', 4], ['h200', 4], ['h100', 8, false]),
    );
    expect(deployments.map((point) => [point.hwKey.split('_')[0], point.tp])).toEqual([
      ['h200', 2],
      ['h200', 4],
      ['h200', 8],
      ['h100', 4],
    ]);
    // 4 GPUs is the one count both GPUs ran; it opens on the first GPU in legend order.
    expect(preferred).toBe(deployments[1]);
  });

  it('has nothing to open without a measured deployment', () => {
    expect(videoPowerDeployments(deploymentRows(['h200', 8, false]))).toEqual({
      deployments: [],
      preferred: null,
    });
  });
});

describe('video Breakdown', () => {
  const points = videoPowerXData(
    videoPowerXCells(
      [
        deployment('h200-4', 'h200', 'sglang', 60, { gpus: 4 }),
        deployment('h200-8', 'h200', 'sglang', 30, { gpus: 8, avgPowerW: 4800 }),
      ],
      selection,
    ).cells,
    'p50',
  ).points;

  it('stacks measured GPU watts alone, keyed by GPU count on the X-Axis Metric', () => {
    const [series] = buildPowerBreakdowns(
      points,
      'en',
      powerBreakdownInteractivity(VIDEO_X_FIELDS.p50),
    );
    expect(
      series.points.map(({ concurrency, interactivity, totalWattsPerGpu, pue, wattsPerGpu }) => ({
        concurrency,
        interactivity,
        totalWattsPerGpu,
        pue,
        other: Object.entries(wattsPerGpu).filter(([key, watts]) => key !== 'gpu' && watts !== 0),
      })),
    ).toEqual([
      { concurrency: 8, interactivity: 30, totalWattsPerGpu: 600, pue: 1, other: [] },
      { concurrency: 4, interactivity: 60, totalWattsPerGpu: 500, pue: 1, other: [] },
    ]);
  });

  it('names points by GPU count in the axis unit, tokens unchanged', () => {
    const point = { concurrency: 8, interactivity: 30 };
    expect(powerBreakdownAxis(VIDEO_X_FIELDS.p50).at(point)).toBe('8 GPUs · 30 s');
    expect(powerBreakdownAxis(VIDEO_X_FIELDS.gpus, 'zh').at(point)).toBe('8 块 GPU');
    expect(powerBreakdownAxis(VIDEO_X_FIELDS.videosPerGpuHour, 'zh').unit).toBe(' 条/GPU 小时');
    expect(powerBreakdownAxis('p50_intvty').at({ concurrency: 16, interactivity: 45 })).toBe(
      'c16 · 45 tok/s/user',
    );
  });
});
