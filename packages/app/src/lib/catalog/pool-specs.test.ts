import { describe, expect, it } from 'bun:test';

import type { BenchmarkRow } from '@/lib/api/api';
import { getGpuSpecs, type GpuSpecs } from '@/lib/catalog/constants';
import {
  benchmarkRowPoolHardware,
  mixedPoolHardware,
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
