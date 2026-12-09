import { describe, expect, it } from 'bun:test';

import { classifyAmmo, stockHwLabel } from './sector-map';

describe('classifyAmmo', () => {
  it('puts each labelled precision in its rack', () => {
    expect(classifyAmmo('nvfp4')).toBe('cell');
    expect(classifyAmmo('mxfp8')).toBe('rkt');
    expect(classifyAmmo('bf16')).toBe('shel');
    expect(classifyAmmo('int4')).toBe('bull');
  });

  it('leaves precisions without a rack out instead of counting them as INT4', () => {
    expect(classifyAmmo('int8')).toBeNull();
    expect(classifyAmmo('fp6')).toBeNull();
    expect(classifyAmmo('')).toBeNull();
  });
});

describe('stockHwLabel', () => {
  it('names a hardware key the way the stock legend does, framework included', () => {
    expect(stockHwLabel('gb300_dynamo-sglang')).toBe('GB300 NVL72 (Dynamo SGLang)');
    expect(stockHwLabel('b300_trt')).toBe('B300 (TRTLLM)');
  });
});
