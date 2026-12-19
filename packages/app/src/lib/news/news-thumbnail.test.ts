import { describe, expect, it } from 'bun:test';

import {
  compactNumber,
  legendLabel,
  legendRows,
  splitSystemLabel,
  titleMultiplier,
} from './news-thumbnail';

describe('news thumbnail helpers', () => {
  it('reads multipliers from titles but not chip names', () => {
    expect(titleMultiplier('58x Throughput vs. GB300 NVL72')).toBe('58×');
    expect(titleMultiplier('vLLM: 5x Agentic Throughput')).toBe('5×');
    expect(titleMultiplier('Up to 2.3× faster')).toBe('2.3×');
    expect(titleMultiplier('MI355X results for Kimi')).toBeNull();
    expect(titleMultiplier('Trainium3 on TPU7x')).toBeNull();
  });

  it('drops the hardware name from legend labels when the left panel shows it', () => {
    expect(splitSystemLabel('Vera Rubin NVL72 (SMG TokenSpeed)')).toEqual({
      hardware: 'Vera Rubin NVL72',
      framework: 'SMG TokenSpeed',
    });
    expect(legendLabel('Vera Rubin NVL72 (SMG TokenSpeed)', 'Vera Rubin NVL72')).toBe(
      'SMG TokenSpeed',
    );
    expect(legendLabel('GB300 NVL72 (TokenSpeed)', 'Vera Rubin NVL72')).toBe(
      'GB300 NVL72 (TokenSpeed)',
    );
    expect(legendLabel('Teacup', 'Teacup')).toBe('Teacup');
  });

  it('keeps neighbouring axis ticks distinct', () => {
    expect(compactNumber(0, 1e8)).toBe('0');
    expect(compactNumber(2e8, 1e8)).toBe('200M');
    expect(compactNumber(1250, 10)).toBe('1.25K');
    expect(compactNumber(1300, 50)).toBe('1.3K');
    expect(compactNumber(20, 5)).toBe('20');
  });

  it('wraps long legends onto more rows', () => {
    expect(legendRows(['Dynamo TRTLLM', 'TRTLLM'], 676)).toBe(1);
    expect(
      legendRows(
        ['SMG TokenSpeed', 'GB300 NVL72 (TokenSpeed)', 'B300 (TokenSpeed)', 'MI355X (SGLang)'],
        676,
      ),
    ).toBeGreaterThan(1);
  });
});
