import { describe, expect, it } from 'bun:test';

import type { InferenceData } from '@/components/inference/types';

import { buildGpuTypeRatingRows, gpuTypeOf, ratingShare, unratedGpuTypes } from './rating-share';

const point = (hwKey: string, avg: number, p90: number) =>
  ({ hwKey, measuredAvgPower: { y: avg }, measuredP90Power: { y: p90 } }) as InferenceData;

describe('ratingShare', () => {
  it('reads the lowest, median and highest average and the highest P90 as % of TDP', () => {
    const share = ratingShare(
      [point('h100', 280, 500), point('h100', 420, 600), point('h100', 350, 650)],
      700,
    );
    expect(share).toEqual({
      points: 3,
      minPercent: 40,
      medianPercent: 50,
      maxPercent: 60,
      maxP90Percent: (650 / 700) * 100,
    });
  });
});

describe('buildGpuTypeRatingRows', () => {
  it('pools every model per GPU type, NVIDIA oldest first, then AMD', () => {
    const rows = buildGpuTypeRatingRows([
      {
        model: 'A',
        points: [
          point('mi355x_sglang', 700, 1100),
          point('b200-trt', 500, 800),
          point('h100', 350, 600),
        ],
      },
      { model: 'B', points: [point('b200_sglang', 700, 900), point('gb300', 700, 1200)] },
    ]);
    expect(rows.map((row) => row.label)).toEqual(['H100', 'B200', 'GB300 NVL72', 'MI355X']);
    const b200 = rows.find((row) => row.gpu === 'b200')!;
    expect(b200.models).toEqual([
      { model: 'A', points: 1 },
      { model: 'B', points: 1 },
    ]);
    expect(b200.rating).toMatchObject({
      points: 2,
      minPercent: 50,
      medianPercent: 60,
      maxPercent: 70,
      maxP90Percent: 90,
    });
  });

  it('leaves out an unsettled rating and points without measured power', () => {
    const rows = buildGpuTypeRatingRows([
      {
        model: 'A',
        points: [
          point('vr200', 900, 1200),
          point('h200', 350, 500),
          { hwKey: 'h200' } as InferenceData,
          point('h200', 0, 500),
        ],
      },
    ]);
    expect(rows.map((row) => [row.gpu, row.rating.points])).toEqual([['h200', 1]]);
  });

  it('keys a hardware line by its base GPU', () => {
    expect(gpuTypeOf('gb200_dynamo-sglang')).toBe('gb200');
  });
});

describe('buildGpuTypeRatingRows with mixed-hardware rows', () => {
  it('leaves out a row whose pools run on two chip types', () => {
    const mixed = {
      ...point('h100_vllm', 630, 700),
      disagg: true,
      num_prefill_gpu: 192,
      num_decode_gpu: 128,
      prefill_hw: 'b200',
      decode_hw: 'h100',
    } as InferenceData;
    const rows = buildGpuTypeRatingRows([
      { model: 'A', points: [mixed, point('h100_vllm', 350, 560)] },
    ]);
    expect(rows).toHaveLength(1);
    expect(rows[0]).toMatchObject({
      gpu: 'h100',
      tdpWatts: 700,
      models: [{ model: 'A', points: 1 }],
      rating: { points: 1, maxPercent: 50, maxP90Percent: 80 },
    });
  });

  it('leaves out equal-sized pools on two chip types that record no worker counts', () => {
    const mixed = {
      ...point('h100_vllm', 630, 700),
      disagg: true,
      num_prefill_gpu: 8,
      num_decode_gpu: 8,
      prefill_hw: 'b200',
      decode_hw: 'h100',
    } as InferenceData;
    expect(buildGpuTypeRatingRows([{ model: 'A', points: [mixed] }])).toEqual([]);
  });
});

describe('chips whose TDP is only a modeling assumption', () => {
  const sn50 = [{ model: 'A', points: [point('sn50_vllm', 625, 1000), point('h100', 350, 560)] }];

  it('get no rating row: an assumed figure is not a rating to measure against', () => {
    expect(buildGpuTypeRatingRows(sn50).map((row) => row.gpu)).toEqual(['h100']);
  });

  it('are named as unrated once they have measured points', () => {
    expect(unratedGpuTypes(sn50)).toEqual(['sn50']);
    expect(unratedGpuTypes([{ points: [point('h100', 350, 560)] }])).toEqual([]);
  });
});
