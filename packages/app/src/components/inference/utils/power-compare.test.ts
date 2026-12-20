import { describe, expect, it } from 'bun:test';

import type { InferenceData } from '../types';
import {
  expandPowerCompareSeries,
  isRatedWattsPoint,
  parsePowerCompare,
  powerCompareAvailable,
  powerCompareVariants,
  powerSeriesLabel,
} from './power-compare';

const ids = (metric: string, mode: 'boundaries' | 'provisioned' | 'all') =>
  powerCompareVariants(metric, mode).map((series) => series.variant.id);

describe('power comparison on J per total token', () => {
  it('draws the modeled boundaries and the rated bound on total-token fields', () => {
    expect(powerCompareVariants('y_measuredJPerTotalToken', 'boundaries')).toMatchObject([
      { variant: { kind: 'basis', id: 'it-modeled' }, field: 'itModeledJPerTotalToken' },
      { variant: { kind: 'basis', id: 'utility-modeled' }, field: 'utilityModeledJPerTotalToken' },
    ]);
    expect(
      powerCompareVariants('y_measuredJPerTotalToken', 'provisioned').map(({ field }) => field),
    ).toEqual(['utilityProvisionedJPerTotalToken']);
    expect(
      powerCompareVariants('y_utilityModeledJPerTotalToken', 'all').map(({ field }) => field),
    ).toEqual([
      'measuredJPerTotalToken',
      'gpuProvisionedJPerTotalToken',
      'utilityProvisionedJPerTotalToken',
      'itModeledJPerTotalToken',
    ]);
  });

  it('offers no role comparison, which is defined on output tokens only', () => {
    expect(powerCompareVariants('y_measuredJPerTotalToken', 'roles')).toEqual([]);
    expect(powerCompareAvailable('y_measuredJPerTotalToken', 'roles')).toBe(false);
  });
});

describe('powerCompareVariants boundaries', () => {
  it('draws GPU only, IT (no PUE) and Facility for the boundary compare', () => {
    expect(ids('y_measuredJPerOutputToken', 'boundaries')).toEqual([
      'it-modeled',
      'utility-modeled',
    ]);
    expect(ids('y_measuredAvgPower', 'boundaries')).toEqual(['it-modeled', 'utility-modeled']);
    expect(ids('y_itModeledWatts', 'boundaries')).toEqual(['gpu-measured', 'utility-modeled']);
    expect(
      powerCompareVariants('y_measuredAvgPower', 'boundaries').map((series) => series.field),
    ).toEqual(['itModeledWatts', 'utilityModeledWatts']);
    // A share link's `all` adds the rated provisioned bounds.
    expect(ids('y_measuredJPerOutputToken', 'all')).toEqual(
      expect.arrayContaining(['utility-modeled', 'gpu-provisioned', 'utility-provisioned']),
    );
  });

  it('pairs measured GPU power with the all-in provisioned bound only, for the Rated boundaries toggle', () => {
    expect(ids('y_measuredJPerOutputToken', 'provisioned')).toEqual(['utility-provisioned']);
    expect(
      powerCompareVariants('y_measuredJPerOutputToken', 'provisioned').map(
        (series) => series.field,
      ),
    ).toEqual(['utilityProvisionedJPerOutputToken']);
    // No GPU-level TDP line, no IT, no Facility.
    expect(ids('y_measuredJPerOutputToken', 'provisioned')).not.toContain('gpu-provisioned');
    expect(parsePowerCompare('provisioned')).toBe('provisioned');
  });
});

const chipPoint = (hwKey: string, y: number) => ({ hwKey, x: 50, y }) as InferenceData;
const rated = (rows: InferenceData[], metric: string, mode: 'provisioned' | 'all') =>
  expandPowerCompareSeries(rows, metric, mode)
    .filter((row) => row.powerVariant)
    .map((row) => [row.hwKey, row.powerVariant!.id, row.y]);

describe('rated reference lines on the Power draw view', () => {
  it('adds rated TDP and all-in provisioned watts over any one boundary', () => {
    for (const metric of ['y_measuredAvgPower', 'y_itModeledWatts', 'y_utilityModeledWatts']) {
      expect(ids(metric, 'provisioned')).toEqual(['gpu-provisioned', 'utility-provisioned']);
      // Constants per chip, read from the hardware registry, not row fields or metrics.
      expect(powerCompareVariants(metric, 'provisioned').map(({ field }) => field)).toEqual([
        null,
        null,
      ]);
    }
    expect(
      rated([chipPoint('b300_dynamo-sglang', 900)], 'y_itModeledWatts', 'provisioned'),
    ).toEqual([
      ['b300_dynamo-sglang', 'gpu-provisioned', 1100],
      ['b300_dynamo-sglang', 'utility-provisioned', 1900],
    ]);
  });

  it('draws all five lines on a share link with i_pcompare=all', () => {
    expect(ids('y_measuredAvgPower', 'all')).toEqual([
      'gpu-provisioned',
      'utility-provisioned',
      'it-modeled',
      'utility-modeled',
    ]);
  });

  it('draws no TDP line for a chip without a verified TDP', () => {
    expect(rated([chipPoint('trn3_vllm', 500)], 'y_measuredAvgPower', 'provisioned')).toEqual([
      ['trn3_vllm', 'utility-provisioned', 1200],
    ]);
  });

  it('marks only watts reference points as marker-free', () => {
    const tdp = { powerVariant: { kind: 'basis', id: 'gpu-provisioned' } } as const;
    const itLine = { powerVariant: { kind: 'basis', id: 'it-modeled' } } as const;
    expect(isRatedWattsPoint(tdp, 'y_measuredAvgPower')).toBe(true);
    expect(isRatedWattsPoint(itLine, 'y_measuredAvgPower')).toBe(false);
    // Rated J per token varies with throughput, so those points keep their markers.
    expect(isRatedWattsPoint(tdp, 'y_measuredJPerOutputToken')).toBe(false);
  });

  it('has no rated pair for percentiles or % of TDP', () => {
    expect(ids('y_measuredP90Power', 'provisioned')).toEqual([]);
    expect(ids('y_measuredPowerPercentTdp', 'provisioned')).toEqual([]);
  });
});

describe('power variant labels on PowerX', () => {
  const system = { kind: 'basis', id: 'utility-modeled' } as const;
  const itBasis = { kind: 'basis', id: 'it-modeled' } as const;

  it('labels table series the same way as the legend', () => {
    const point = { powerVariant: system } as Pick<InferenceData, 'powerVariant'>;
    const base = {} as Pick<InferenceData, 'powerVariant'>;
    expect(powerSeriesLabel(point, 'y_measuredAvgPower', 'boundaries', 'en', 'count')).toBe(
      'Facility',
    );
    const itPoint = { powerVariant: itBasis } as Pick<InferenceData, 'powerVariant'>;
    expect(powerSeriesLabel(itPoint, 'y_measuredAvgPower', 'boundaries', 'en', 'count')).toBe(
      'IT (no PUE)',
    );
    expect(powerSeriesLabel(itPoint, 'y_measuredAvgPower', 'boundaries', 'en')).toBe(
      'All in Measured IT (no PUE)',
    );
    expect(powerSeriesLabel(base, 'y_measuredAvgPower', 'boundaries', 'en', 'count')).toBe(
      'GPU only',
    );
    expect(powerSeriesLabel(base, 'y_measuredAvgPower', 'boundaries', 'en')).toBe(
      'GPU Level Measured',
    );
  });
});

// 192 B200 prefill chips (1000 W TDP) and 128 SN50 decode chips (1250 W TDP), keyed `sn50`.
const mixedPoint = (overrides: Partial<InferenceData> = {}) =>
  ({
    hwKey: 'sn50_vllm',
    hw: 'sn50',
    x: 50,
    y: 900,
    disagg: true,
    num_prefill_gpu: 192,
    num_decode_gpu: 128,
    prefill_hw: 'b200',
    decode_hw: 'sn50',
    ...overrides,
  }) as InferenceData;
const wattsMetric = (y: number) => ({ y, roof: false });

describe('rated references of a row whose pools run on different chips', () => {
  it('draws the deployment average, not the row key\u2019s chip', () => {
    const lines = rated([mixedPoint()], 'y_measuredAvgPower', 'provisioned');
    expect(lines.map(([, id]) => id)).toEqual(['gpu-provisioned', 'utility-provisioned']);
    expect(lines[0][2]).toBeCloseTo(1100, 9);
    expect(lines[1][2]).toBeCloseTo(1558, 6);
    // The same row on SN50 alone keeps the SN50 figures.
    const single = mixedPoint({ prefill_hw: undefined, decode_hw: undefined });
    const singleLines = rated([single], 'y_measuredAvgPower', 'provisioned');
    expect(singleLines[0][2]).toBe(1250);
    expect(singleLines[1][2]).toBeCloseTo(1330, 6);
  });

  it('reads each pool\u2019s % of TDP against that pool\u2019s chip', () => {
    // 880 W per chip over all 320 chips is 80% of the 1100 W average.
    const point = mixedPoint({
      measuredAvgPower: wattsMetric(880),
      measuredPowerPercentTdp: wattsMetric(80),
      measuredPrefillAvgPower: wattsMetric(800),
      measuredDecodeAvgPower: wattsMetric(1000),
    });
    const roles = Object.fromEntries(
      powerCompareVariants('y_measuredPowerPercentTdp', 'roles').map((series) => [
        series.variant.id,
        series.value(point)?.y,
      ]),
    );
    expect(roles.prefill).toBeCloseTo(80, 9); // 800 W of B200's 1000 W
    expect(roles.decode).toBeCloseTo(80, 9); // 1000 W of SN50's 1250 W
    // On one chip type the pool share is still the row's % scaled by the pool's watts.
    const single = { ...point, prefill_hw: undefined, decode_hw: undefined };
    const singleRoles = Object.fromEntries(
      powerCompareVariants('y_measuredPowerPercentTdp', 'roles').map((series) => [
        series.variant.id,
        series.value(single)?.y,
      ]),
    );
    expect(singleRoles.prefill).toBe((80 * 800) / 880);
    expect(singleRoles.decode).toBe((80 * 1000) / 880);
  });
});
