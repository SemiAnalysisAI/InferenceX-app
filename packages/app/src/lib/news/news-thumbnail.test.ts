import { describe, expect, it } from 'bun:test';

import {
  compactNumber,
  frontierPoints,
  legendLabel,
  skuLegendLabels,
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
    expect(titleMultiplier('GLM-5.2 on TPU7x vLLM: 5x to 6x throughput')).toBe('5–6×');
    expect(titleMultiplier('vLLM: 0.9x to 1.4x tokens per dollar')).toBe('0.9–1.4×');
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

describe('frontierPoints', () => {
  const points = [
    { x: 100, y: 50 },
    { x: 150, y: 80 },
    { x: 200, y: 40 },
    { x: 250, y: 60 },
    { x: 300, y: 20 },
  ];
  it('keeps the interactivity frontier', () => {
    expect(frontierPoints(points, false)).toEqual([
      { x: 150, y: 80 },
      { x: 250, y: 60 },
      { x: 300, y: 20 },
    ]);
  });
  it('keeps the end-to-end latency frontier', () => {
    expect(frontierPoints(points, true)).toEqual([
      { x: 100, y: 50 },
      { x: 150, y: 80 },
    ]);
  });
});

describe('skuLegendLabels', () => {
  it('names each system by SKU alone', () => {
    expect(
      skuLegendLabels(['MI355X (vLLM)', 'B300 (vLLM)', 'GB300 NVL72 (Dynamo vLLM)'], 'MI355X'),
    ).toEqual(['MI355X', 'B300', 'GB300 NVL72']);
  });

  it('keeps the framework when two systems share a SKU', () => {
    expect(
      skuLegendLabels(['B200 (SGLang)', 'B200 (Dynamo SGLang)', 'H200 (SGLang)'], 'B200'),
    ).toEqual(['SGLang', 'Dynamo SGLang', 'H200']);
  });
});
