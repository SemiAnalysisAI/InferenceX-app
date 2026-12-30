import { describe, expect, it } from 'bun:test';

import {
  hiddenLayoutLabel,
  hidesDeployment,
  hidesParallelism,
  hidesServingImage,
} from './serving-image';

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

  it('hides every MiniMax M4 layout, whatever the engine or chip count', () => {
    for (const model of ['minimaxm4', 'MiniMax-M4'])
      for (const framework of ['sglang', 'dynamo-vllm'])
        expect(hidesParallelism({ ...agg, model, framework, decode_tp: 1 }, 1)).toBe(true);
  });
});

describe('hiddenLayoutLabel', () => {
  it('names a hidden layout by its chip count', () => {
    expect(hiddenLayoutLabel({ framework: 'gpt-ada' }, 56)).toBe('AGIP56');
  });

  it('shows no chip count for a hidden deployment', () => {
    expect(hiddenLayoutLabel({ model: 'MiniMax-M4', framework: 'sglang' }, 1)).toBe('—');
  });
});

describe('hidesDeployment', () => {
  it('hides MiniMax M4 by DB key or display name', () => {
    expect(hidesDeployment({ model: 'minimaxm4' })).toBe(true);
    expect(hidesDeployment({ model: 'MiniMax-M4' })).toBe(true);
  });

  it('shows every other model', () => {
    for (const model of ['minimaxm3', 'MiniMax-M3', 'dsr1', '', null, undefined])
      expect(hidesDeployment({ model })).toBe(false);
  });
});
