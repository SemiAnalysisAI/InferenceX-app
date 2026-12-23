import { describe, expect, it } from 'bun:test';

import { hiddenLayoutLabel, hidesParallelism, hidesServingImage } from './serving-image';

describe('hidesServingImage', () => {
  it('hides the image for GPT-Ada framework and hardware keys', () => {
    for (const key of ['gpt-ada', 'dynamo-gpt-ada', 'gb300_dynamo-gpt-ada', 'mi355x_gpt-ada'])
      expect(hidesServingImage(key)).toBe(true);
  });

  it('keeps the image for every other engine', () => {
    for (const key of ['vllm', 'dynamo-vllm', 'gb300_dynamo-vllm', 'sglang', '', null, undefined])
      expect(hidesServingImage(key)).toBe(false);
  });
});

describe('hidesParallelism', () => {
  const agg = { framework: 'gpt-ada', disagg: false, decode_tp: 16, decode_num_workers: 1 };

  it('hides a GPT-Ada layout that does not account for every chip', () => {
    expect(hidesParallelism(agg, 56)).toBe(true);
  });

  it('shows a GPT-Ada layout that accounts for every chip', () => {
    expect(hidesParallelism(agg, 16)).toBe(false);
    const disagg = {
      framework: 'dynamo-gpt-ada',
      disagg: true,
      prefill_tp: 8,
      prefill_num_workers: 3,
      decode_tp: 32,
      decode_num_workers: 1,
    };
    expect(hidesParallelism(disagg, 56)).toBe(false);
  });

  it('never hides the layout of another engine', () => {
    expect(hidesParallelism({ ...agg, framework: 'dynamo-vllm' }, 56)).toBe(false);
  });
});

describe('hiddenLayoutLabel', () => {
  it('names a hidden layout by its chip count', () => {
    expect(hiddenLayoutLabel(56)).toBe('AGIP56');
  });
});
