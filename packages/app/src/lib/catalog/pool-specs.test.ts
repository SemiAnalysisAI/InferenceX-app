import { describe, expect, it } from 'bun:test';

import type { BenchmarkRow } from '@/lib/api/api';
import { getGpuSpecs, type GpuSpecs } from '@/lib/catalog/constants';
import {
  benchmarkRowPoolHardware,
  chipLabel,
  groupRating,
  mixedChipsLabel,
  mixedPoolHardware,
  mixedPoolLabel,
  mixedPoolRatings,
  poolGpuSpecs,
  type PoolHardware,
} from '@/lib/catalog/pool-specs';

const PREFILL: GpuSpecs = { tdp: 1000, power: 1.7, costh: 1.5, costr: 3.5 };
const DECODE: GpuSpecs = { tdp: 1250, power: 1.3, costh: 3, costr: 6 };

/** 192 prefill chips on one chip type, 128 decode chips on another. */
function mixedRow(overrides: Partial<PoolHardware> = {}): PoolHardware {
  return {
    hw: 'sn50',
    disagg: true,
    num_prefill_gpu: 192,
    num_decode_gpu: 128,
    prefill_num_workers: 12,
    decode_num_workers: 1,
    prefill_hw: 'b200',
    decode_hw: 'sn50',
    ...overrides,
  };
}

describe('mixedPoolHardware', () => {
  it('returns both pools for a split row on two chip types', () => {
    expect(mixedPoolHardware(mixedRow())).toEqual({
      prefillHw: 'b200',
      decodeHw: 'sn50',
      prefillChips: 192,
      decodeChips: 128,
    });
  });

  it('is null without both chip keys, with one chip type, or without a pool split', () => {
    expect(mixedPoolHardware(mixedRow({ prefill_hw: undefined }))).toBeNull();
    expect(mixedPoolHardware(mixedRow({ decode_hw: undefined }))).toBeNull();
    expect(mixedPoolHardware(mixedRow({ prefill_hw: 'sn50' }))).toBeNull();
    expect(mixedPoolHardware(mixedRow({ disagg: false }))).toBeNull();
    expect(mixedPoolHardware(mixedRow({ num_decode_gpu: 0 }))).toBeNull();
  });
});

describe('mixedPoolHardware with equal-sized pools', () => {
  // Eight chips in each pool and no worker counts: the legacy mirrored shape, except
  // that the two pools are named as different chips.
  const equal = mixedRow({
    num_prefill_gpu: 8,
    num_decode_gpu: 8,
    prefill_num_workers: 0,
    decode_num_workers: 0,
  });

  it('treats two different chips as two pools', () => {
    expect(mixedPoolHardware(equal)).toEqual({
      prefillHw: 'b200',
      decodeHw: 'sn50',
      prefillChips: 8,
      decodeChips: 8,
    });
    expect(mixedPoolHardware({ ...equal, prefill_num_workers: undefined })).not.toBeNull();
  });

  it('prices the pools apart and the total at their average', () => {
    const b200 = getGpuSpecs('b200');
    const sn50 = getGpuSpecs('sn50');
    const pools = poolGpuSpecs(equal, sn50);
    expect(pools.input.costh).toBe(b200.costh);
    expect(pools.output.costh).toBe(sn50.costh);
    expect(pools.total.costh).toBeCloseTo((b200.costh + sn50.costh) / 2, 10);
    expect(pools.total.tdp).toBeCloseTo((b200.tdp! + sn50.tdp!) / 2, 10);
  });

  it('leaves the same shape on one chip type unsplit', () => {
    expect(mixedPoolHardware({ ...equal, prefill_hw: undefined, decode_hw: undefined })).toBeNull();
  });
});

describe('poolGpuSpecs', () => {
  it('returns the caller specs untouched for a row on one chip type', () => {
    const specs = getGpuSpecs('b200');
    for (const row of [
      {},
      { hw: 'b200', disagg: false },
      mixedRow({ hw: 'b200', prefill_hw: undefined, decode_hw: undefined }),
      mixedRow({ prefill_hw: 'b200', decode_hw: 'b200', hw: 'b200' }),
    ]) {
      const pools = poolGpuSpecs(row, specs);
      expect(pools.total).toBe(specs);
      expect(pools.input).toBe(specs);
      expect(pools.output).toBe(specs);
    }
  });

  it('prices input by the prefill chip, output by the decode chip and the total by their chip-weighted average', () => {
    const prefill = getGpuSpecs('b200');
    const decode = getGpuSpecs('h100');
    const pools = poolGpuSpecs(mixedRow({ hw: 'h100', decode_hw: 'h100' }), decode);

    expect(pools.input).toEqual(prefill);
    expect(pools.output).toEqual(decode);
    expect(pools.total.costh).toBeCloseTo((prefill.costh * 192 + decode.costh * 128) / 320, 10);
    expect(pools.total.costr).toBeCloseTo((prefill.costr * 192 + decode.costr * 128) / 320, 10);
    expect(pools.total.power).toBeCloseTo((prefill.power * 192 + decode.power * 128) / 320, 10);
    expect(pools.total.tdp).toBeCloseTo((prefill.tdp! * 192 + decode.tdp! * 128) / 320, 10);
  });

  it('uses the average for all three once the rates are per deployment chip', () => {
    const pools = poolGpuSpecs(
      mixedRow({ hw: 'h100', decode_hw: 'h100', chip_basis: 'total' }),
      getGpuSpecs('h100'),
    );
    expect(pools.input).toBe(pools.total);
    expect(pools.output).toBe(pools.total);
    expect(pools.total.costh).toBeCloseTo(
      (getGpuSpecs('b200').costh * 192 + getGpuSpecs('h100').costh * 128) / 320,
      10,
    );
  });

  it("keeps the caller's rates for the pool on the row's own chip", () => {
    const repriced = { ...DECODE, costh: 9 };
    const pools = poolGpuSpecs(mixedRow(), repriced);
    expect(pools.output.costh).toBe(9);
    expect(pools.input.costh).toBe(getGpuSpecs('b200').costh);

    const prefillRow = poolGpuSpecs(mixedRow({ hw: 'b200' }), PREFILL);
    expect(prefillRow.input.costh).toBe(PREFILL.costh);
  });

  it('leaves a tier unpriced for the whole row when either chip lacks it', () => {
    // SN50 publishes no rental rate; B200 does.
    const sn50 = getGpuSpecs('sn50');
    expect(sn50.costr).toBe(0);
    const pools = poolGpuSpecs(mixedRow(), sn50);
    expect(pools.total.costr).toBe(0);
    expect(pools.input.costr).toBe(0);
    expect(pools.output.costr).toBe(0);
    expect(pools.total.costh).toBeGreaterThan(0);
    expect(pools.input.costh).toBe(getGpuSpecs('b200').costh);
    expect(pools.output.costh).toBe(sn50.costh);
  });

  it('has no TDP when either chip lacks one', () => {
    const pools = poolGpuSpecs(mixedRow(), { ...DECODE, tdp: null });
    expect(pools.total.tdp).toBeNull();
    expect(pools.input.tdp).toBeNull();
    expect(pools.output.tdp).toBeNull();
  });

  it('reads the other pool on the requested cost basis', () => {
    const external = poolGpuSpecs(mixedRow({ prefill_hw: 'tpuv7' }), DECODE, 'external');
    const internal = poolGpuSpecs(mixedRow({ prefill_hw: 'tpuv7' }), DECODE, 'internal');
    expect(external.input.costh).toBe(getGpuSpecs('tpuv7', 'external').costh);
    expect(internal.input.costh).toBe(getGpuSpecs('tpuv7', 'internal').costh);
    expect(internal.input.costh).not.toBe(external.input.costh);
  });

  it('prices the 128-socket SN50 run with B200 prefill at its own two rates', () => {
    const sn50 = getGpuSpecs('sn50');
    const b200 = getGpuSpecs('b200');
    const pools = poolGpuSpecs(mixedRow(), sn50);
    expect(pools.total.costh).toBeCloseTo((192 * b200.costh + 128 * sn50.costh) / 320, 10);
    expect(pools.total.costh).toBeLessThan(sn50.costh);
    expect(pools.total.power).toBeCloseTo((192 * b200.power + 128 * sn50.power) / 320, 10);
  });
});

describe('benchmarkRowPoolHardware', () => {
  const row = {
    hardware: 'sn50',
    disagg: true,
    num_prefill_gpu: 192,
    num_decode_gpu: 128,
    prefill_num_workers: 12,
    decode_num_workers: 1,
    metrics: { tput_per_gpu: 1, prefill_hw: 'b200', decode_hw: 'sn50' },
  } as unknown as BenchmarkRow;

  it('reads the pool chip keys from the stored metrics', () => {
    expect(benchmarkRowPoolHardware(row)).toEqual(mixedRow({ chip_basis: undefined }));
  });

  it('carries the chip basis and ignores non-string keys', () => {
    const rescaled = { ...row, chip_basis: 'total' as const, metrics: { prefill_hw: 1 } };
    const pools = benchmarkRowPoolHardware(rescaled as unknown as BenchmarkRow);
    expect(pools.chip_basis).toBe('total');
    expect(pools.prefill_hw).toBeUndefined();
    expect(pools.decode_hw).toBeUndefined();
  });
});

describe('mixedPoolRatings', () => {
  it('rates each pool by its own chip and every chip by the weighted average', () => {
    const ratings = mixedPoolRatings(mixedRow())!;
    expect(ratings.prefill).toMatchObject({ chips: 192, tdpWatts: 1000 });
    expect(ratings.decode).toMatchObject({ chips: 128, tdpWatts: 1250 });
    expect(ratings.all).toMatchObject({ chips: 320, tdpWatts: 1100 });
    expect(ratings.prefill.allInWatts).toBeCloseTo(1710, 6);
    expect(ratings.decode.allInWatts).toBeCloseTo(1330, 6);
    expect(ratings.all.allInWatts).toBeCloseTo(1558, 6);
    // Whole pools: 192 kW, 160 kW and 352 kW of TDP; 498.56 kW provisioned.
    expect(ratings.prefill.tdpWatts! * ratings.prefill.chips).toBe(192_000);
    expect(ratings.decode.tdpWatts! * ratings.decode.chips).toBe(160_000);
    expect(ratings.all.tdpWatts! * ratings.all.chips).toBe(352_000);
    expect(ratings.all.allInWatts! * ratings.all.chips).toBeCloseTo(498_560, 3);
  });

  it('keeps the physical pools on their own chips when rates are per deployment chip', () => {
    const ratings = mixedPoolRatings(mixedRow({ chip_basis: 'total' }))!;
    expect(ratings.prefill.tdpWatts).toBe(1000);
    expect(ratings.decode.tdpWatts).toBe(1250);
    expect(ratings.all.tdpWatts).toBe(1100);
  });

  it('is null for a row on one chip type', () => {
    expect(mixedPoolRatings(mixedRow({ prefill_hw: undefined, decode_hw: undefined }))).toBeNull();
    expect(mixedPoolRatings({ hw: 'b200' })).toBeNull();
  });

  it('leaves a figure unknown when a chip is not in the registry', () => {
    const ratings = mixedPoolRatings(mixedRow({ prefill_hw: 'not-a-chip' }))!;
    expect(ratings.prefill).toEqual({ chips: 192, tdpWatts: null, allInWatts: null });
    expect(ratings.all).toEqual({ chips: 320, tdpWatts: null, allInWatts: null });
    expect(ratings.decode.tdpWatts).toBe(1250);
  });
});

const keyedMixedRow = (overrides: Partial<PoolHardware> = {}) => ({
  ...mixedRow(overrides),
  hwKey: 'sn50_vllm',
});

describe('groupRating', () => {
  it('reads the registry for the first row when no row mixes chips', () => {
    const b200 = getGpuSpecs('b200');
    expect(groupRating([{ hwKey: 'b200_sglang' }, { hwKey: 'b200_sglang' }])).toEqual({
      tdpWatts: b200.tdp,
      allInWatts: b200.power * 1000,
    });
    expect(groupRating([])).toEqual({ tdpWatts: null, allInWatts: null });
  });

  it('uses the deployment average when every row has the same chip mix', () => {
    const rating = groupRating([
      keyedMixedRow(),
      keyedMixedRow({ num_prefill_gpu: 96, num_decode_gpu: 64 }),
      keyedMixedRow({ num_prefill_gpu: 3, num_decode_gpu: 2 }),
    ]);
    expect(rating.tdpWatts).toBeCloseTo(1100, 9);
    expect(rating.allInWatts).toBeCloseTo(1558, 6);
  });

  it('has no rating when the rows mix chips in different proportions', () => {
    expect(groupRating([keyedMixedRow(), keyedMixedRow({ num_prefill_gpu: 64 })])).toEqual({
      tdpWatts: null,
      allInWatts: null,
    });
    // A row on SN50 alone beside a mixed one: 1250 W and 1100 W do not agree either.
    expect(groupRating([keyedMixedRow(), { hwKey: 'sn50_vllm' }])).toEqual({
      tdpWatts: null,
      allInWatts: null,
    });
  });
});

describe('mixed pool labels', () => {
  const words = { prefill: 'prefill', decode: 'decode' };

  it('names each pool by its registry label', () => {
    expect(mixedPoolLabel(mixedRow(), words)).toBe('192 × B200 prefill + 128 × SN50 decode');
    expect(mixedPoolLabel(mixedRow(), { prefill: '预填充', decode: '解码' })).toBe(
      '192 × B200 预填充 + 128 × SN50 解码',
    );
    expect(mixedChipsLabel(mixedRow())).toBe('B200 + SN50');
    expect(chipLabel('b200_sglang')).toBe('B200');
    expect(chipLabel('not-a-chip')).toBe('NOT');
  });

  it('is null for a row on one chip type', () => {
    expect(mixedPoolLabel({ hw: 'b200' }, words)).toBeNull();
    expect(mixedChipsLabel({ hw: 'b200' })).toBeNull();
  });
});
