import { describe, expect, it } from 'bun:test';

import { newsDelta } from './site-content';

describe('newsDelta', () => {
  it('reads the stated multiplier', () => {
    expect(newsDelta('SGLang v1.0 increases GLM-5.3 Flash FP4 on B200 perf by up to 1.5x')).toBe(
      '1.5x',
    );
    expect(newsDelta('DeepSeek V4.1 Flash: single-node TPU7x SGLang 2.2x to 3.8x better')).toBe(
      '2.2x-3.8x',
    );
  });

  it('ignores chip names that end in x', () => {
    expect(newsDelta('GLM-5.3 on MI355X TokenSpeed: 2.4x peak throughput per GPU')).toBe('2.4x');
    expect(newsDelta('TokenSpeed MI355X FP4 leads from 7.5 to 15.5 s')).toBeNull();
  });
});
