import { describe, expect, it } from 'bun:test';

import type { AggDataEntry } from '@/components/inference/types';
import { getGpuSpecs } from '@/lib/catalog/constants';
import { buildDerivedChartFields } from '@/lib/charts/chart-utils';

const rates = { tput_per_gpu: 900, output_tput_per_gpu: 60, input_tput_per_gpu: 1400 };

function entry(overrides: Partial<AggDataEntry>): AggDataEntry {
  return {
    hwKey: 'h100',
    model: 'test-model',
    precision: 'fp4',
    conc: 64,
    ...rates,
    ...overrides,
  } as AggDataEntry;
}

describe('rows whose prefill and decode pools run on different chips', () => {
  const pools = {
    hw: 'h100',
    disagg: true,
    num_prefill_gpu: 192,
    num_decode_gpu: 128,
    prefill_num_workers: 12,
    decode_num_workers: 1,
  };
  const sameChip = buildDerivedChartFields(entry(pools), 'h100');
  const mixed = buildDerivedChartFields(
    entry({ ...pools, prefill_hw: 'b200', decode_hw: 'h100' }),
    'h100',
  );
  const h100 = getGpuSpecs('h100');
  const b200 = getGpuSpecs('b200');

  it('prices output tokens at the decode chip, exactly as before', () => {
    expect(mixed.costhOutput).toEqual(sameChip.costhOutput);
    expect(mixed.costrOutput).toEqual(sameChip.costrOutput);
    expect(mixed.outputTokensPerDollarH).toEqual(sameChip.outputTokensPerDollarH);
    expect(mixed.outputTputPerMw).toEqual(sameChip.outputTputPerMw);
    expect(mixed.jOutput).toEqual(sameChip.jOutput);
  });

  it('prices input tokens at the prefill chip', () => {
    expect(mixed.costhi.y).toBeCloseTo((sameChip.costhi.y * b200.costh) / h100.costh, 10);
    expect(mixed.costri.y).toBeCloseTo((sameChip.costri.y * b200.costr) / h100.costr, 10);
    expect(mixed.inputTokensPerDollarH!.y).toBeCloseTo((1400 * 3600) / b200.costh, 6);
    expect(mixed.inputTputPerMw!.y).toBeCloseTo((1400 * 1000) / b200.power, 6);
    expect(mixed.jInput!.y).toBeCloseTo((b200.power * 1000) / 1400, 10);
  });

  it('prices total tokens at the chip-weighted average of the two', () => {
    const costh = (192 * b200.costh + 128 * h100.costh) / 320;
    const power = (192 * b200.power + 128 * h100.power) / 320;
    expect(mixed.costh.y).toBeCloseTo(costh / ((900 * 3600) / 1_000_000), 10);
    expect(mixed.tokensPerDollarH!.y).toBeCloseTo((900 * 3600) / costh, 6);
    expect(mixed.tpPerMw.y).toBeCloseTo((900 * 1000) / power, 6);
    expect(mixed.jTotal!.y).toBeCloseTo((power * 1000) / 900, 10);
  });

  it('uses the average for input and output once rates are per deployment chip', () => {
    const total = buildDerivedChartFields(
      entry({ ...pools, prefill_hw: 'b200', decode_hw: 'h100', chip_basis: 'total' }),
      'h100',
    );
    const costh = (192 * b200.costh + 128 * h100.costh) / 320;
    expect(total.costhi.y).toBeCloseTo(costh / ((1400 * 3600) / 1_000_000), 10);
    expect(total.costhOutput!.y).toBeCloseTo(costh / ((60 * 3600) / 1_000_000), 10);
  });

  it('leaves rental metrics off when one chip has no rental rate', () => {
    const sn50 = buildDerivedChartFields(
      entry({ ...pools, hw: 'sn50', prefill_hw: 'b200', decode_hw: 'sn50' }),
      'sn50',
    );
    expect(sn50.costr).toBeUndefined();
    expect(sn50.costri).toBeUndefined();
    expect(sn50.costrOutput).toBeUndefined();
    expect(sn50.costh.y).toBeGreaterThan(0);
  });

  it('changes nothing for a row that names one chip type for both pools', () => {
    const named = buildDerivedChartFields(
      entry({ ...pools, prefill_hw: 'h100', decode_hw: 'h100' }),
      'h100',
    );
    expect(named).toEqual(sameChip);
  });
});

describe('equal-sized pools on different chips with no worker counts', () => {
  const equal = {
    hw: 'sn50',
    disagg: true,
    num_prefill_gpu: 8,
    num_decode_gpu: 8,
    prefill_num_workers: 0,
    decode_num_workers: 0,
    prefill_hw: 'b200',
    decode_hw: 'sn50',
  };
  const b200 = getGpuSpecs('b200');
  const sn50 = getGpuSpecs('sn50');

  it('prices input at the prefill chip and the total at the average of the two', () => {
    const fields = buildDerivedChartFields(entry(equal), 'sn50');
    expect(fields.costhi.y).toBeCloseTo(b200.costh / ((1400 * 3600) / 1_000_000), 10);
    expect(fields.costhOutput!.y).toBeCloseTo(sn50.costh / ((60 * 3600) / 1_000_000), 10);
    expect(fields.costh.y).toBeCloseTo(
      (b200.costh + sn50.costh) / 2 / ((900 * 3600) / 1_000_000),
      10,
    );
  });

  it('prices the same counts on one chip type as before', () => {
    const single = { ...equal, prefill_hw: undefined, decode_hw: undefined };
    const fields = buildDerivedChartFields(entry(single), 'sn50');
    expect(fields.costhi.y).toBeCloseTo(sn50.costh / ((1400 * 3600) / 1_000_000), 10);
    expect(fields.costh.y).toBeCloseTo(sn50.costh / ((900 * 3600) / 1_000_000), 10);
  });
});

describe('input cost with no input throughput', () => {
  it('leaves cost per input token off instead of reporting $0', () => {
    const fields = buildDerivedChartFields(entry({ hw: 'h100', input_tput_per_gpu: 0 }), 'h100');
    expect(fields.costhi).toBeUndefined();
    expect(fields.costri).toBeUndefined();
    expect(fields.costh.y).toBeGreaterThan(0);
    expect(fields.costhOutput!.y).toBeGreaterThan(0);
  });
});
