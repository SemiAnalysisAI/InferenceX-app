import { describe, expect, it } from 'bun:test';

import { hidesParallelism, hidesServingImage } from './serving-image';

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
  it('hides the layout for GPT-Ada only', () => {
    expect(hidesParallelism('dynamo-gpt-ada')).toBe(true);
    expect(hidesParallelism('gpt-ada')).toBe(true);
    expect(hidesParallelism('dynamo-vllm')).toBe(false);
  });
});
