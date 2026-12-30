import { describe, it, expect, vi } from 'bun:test';
import { scaleLinear } from 'd3';

import {
  POINT_SIZE,
  HOVER_POINT_SIZE,
  STROKE_WIDTH,
  HOVER_STROKE_WIDTH,
  SHAPE_CONFIG,
  SHAPE_ORDER,
  getShapeConfig,
  getShapeKeyForPrecision,
  applyNormalState,
  applyHoverState,
  compactAxisTickFormat,
  formatLargeNumber,
  logTickFormat,
} from '@/lib/charts/chart-rendering';

function mockScale(min: number, max: number) {
  return { domain: () => [min, max] } as any;
}

function mockSelection() {
  return { attr: vi.fn().mockReturnThis() } as any;
}

describe('SHAPE_CONFIG', () => {
  it('circle config has type "circle" with radius', () => {
    expect(SHAPE_CONFIG.circle.type).toBe('circle');
    expect(SHAPE_CONFIG.circle.normal.r).toBe(POINT_SIZE);
  });

  it('square config has type "rect" with position/size attributes', () => {
    expect(SHAPE_CONFIG.square.type).toBe('rect');
    expect(SHAPE_CONFIG.square.normal).toHaveProperty('x');
    expect(SHAPE_CONFIG.square.normal).toHaveProperty('y');
    expect(SHAPE_CONFIG.square.normal).toHaveProperty('width');
    expect(SHAPE_CONFIG.square.normal).toHaveProperty('height');
  });

  it('triangle config has type "path" with an SVG path string', () => {
    expect(SHAPE_CONFIG.triangle.type).toBe('path');
    expect(SHAPE_CONFIG.triangle.normal.d).toMatch(/^M /u);
    expect(SHAPE_CONFIG.triangle.hover.d).toMatch(/^M /u);
  });

  it('diamond config has type "path" with a distinct path from triangle', () => {
    expect(SHAPE_CONFIG.diamond.type).toBe('path');
    expect(SHAPE_CONFIG.diamond.normal.d).not.toBe(SHAPE_CONFIG.triangle.normal.d);
  });

  it('hover sizes are larger than normal sizes', () => {
    expect(HOVER_POINT_SIZE).toBeGreaterThan(POINT_SIZE);
    expect(HOVER_STROKE_WIDTH).toBeGreaterThanOrEqual(STROKE_WIDTH);
    expect(SHAPE_CONFIG.circle.hover.r).toBeGreaterThan(SHAPE_CONFIG.circle.normal.r);
  });
});

describe('SHAPE_ORDER', () => {
  it('assigns circle → square → triangle → diamond in that order', () => {
    expect([...SHAPE_ORDER]).toEqual(['circle', 'square', 'triangle', 'diamond']);
  });
});

describe('getShapeKeyForPrecision', () => {
  it('first selected precision maps to circle', () => {
    expect(getShapeKeyForPrecision('fp8', ['fp8', 'fp4'])).toBe('circle');
  });

  it('second selected precision maps to square', () => {
    expect(getShapeKeyForPrecision('fp4', ['fp8', 'fp4'])).toBe('square');
  });

  it('third selected precision maps to triangle', () => {
    expect(getShapeKeyForPrecision('bf16', ['fp8', 'fp4', 'bf16'])).toBe('triangle');
  });

  it('fourth selected precision maps to diamond', () => {
    expect(getShapeKeyForPrecision('int4', ['fp8', 'fp4', 'bf16', 'int4'])).toBe('diamond');
  });

  it('precision not in selected list falls back to circle', () => {
    expect(getShapeKeyForPrecision('bf16', ['fp8', 'fp4'])).toBe('circle');
  });

  it('precision beyond the 4th slot falls back to circle', () => {
    expect(getShapeKeyForPrecision('x', ['a', 'b', 'c', 'd', 'x'])).toBe('circle');
  });

  it('empty selectedPrecisions falls back to circle', () => {
    expect(getShapeKeyForPrecision('fp4', [])).toBe('circle');
  });
});

describe('getShapeConfig', () => {
  it('returns the shape config for a given shape key', () => {
    expect(getShapeConfig('circle')).toBe(SHAPE_CONFIG.circle);
    expect(getShapeConfig('square')).toBe(SHAPE_CONFIG.square);
    expect(getShapeConfig('triangle')).toBe(SHAPE_CONFIG.triangle);
    expect(getShapeConfig('diamond')).toBe(SHAPE_CONFIG.diamond);
  });
});

describe('applyNormalState', () => {
  it('sets path attributes for triangle', () => {
    const sel = mockSelection();
    applyNormalState(sel, 'triangle');
    expect(sel.attr).toHaveBeenCalledWith('d', SHAPE_CONFIG.triangle.normal.d);
    expect(sel.attr).toHaveBeenCalledWith('stroke-width', STROKE_WIDTH);
  });

  it('sets rect attributes for square (5 attr calls)', () => {
    const sel = mockSelection();
    applyNormalState(sel, 'square');
    expect(sel.attr).toHaveBeenCalledWith('x', SHAPE_CONFIG.square.normal.x);
    expect(sel.attr).toHaveBeenCalledWith('y', SHAPE_CONFIG.square.normal.y);
    expect(sel.attr).toHaveBeenCalledWith('width', SHAPE_CONFIG.square.normal.width);
    expect(sel.attr).toHaveBeenCalledWith('height', SHAPE_CONFIG.square.normal.height);
    expect(sel.attr).toHaveBeenCalledWith('stroke-width', STROKE_WIDTH);
    expect(sel.attr).toHaveBeenCalledTimes(5);
  });

  it('sets circle attributes (2 attr calls)', () => {
    const sel = mockSelection();
    applyNormalState(sel, 'circle');
    expect(sel.attr).toHaveBeenCalledWith('r', POINT_SIZE);
    expect(sel.attr).toHaveBeenCalledWith('stroke-width', STROKE_WIDTH);
    expect(sel.attr).toHaveBeenCalledTimes(2);
  });

  it('sets diamond path', () => {
    const sel = mockSelection();
    applyNormalState(sel, 'diamond');
    expect(sel.attr).toHaveBeenCalledWith('d', SHAPE_CONFIG.diamond.normal.d);
  });
});

describe('applyHoverState', () => {
  it('sets hover path attributes for triangle', () => {
    const sel = mockSelection();
    applyHoverState(sel, 'triangle');
    expect(sel.attr).toHaveBeenCalledWith('d', SHAPE_CONFIG.triangle.hover.d);
    expect(sel.attr).toHaveBeenCalledWith('stroke-width', HOVER_STROKE_WIDTH);
  });

  it('sets hover rect attributes for square', () => {
    const sel = mockSelection();
    applyHoverState(sel, 'square');
    expect(sel.attr).toHaveBeenCalledWith('x', SHAPE_CONFIG.square.hover.x);
    expect(sel.attr).toHaveBeenCalledWith('width', SHAPE_CONFIG.square.hover.width);
    expect(sel.attr).toHaveBeenCalledWith('stroke-width', HOVER_STROKE_WIDTH);
  });

  it('sets hover circle attributes', () => {
    const sel = mockSelection();
    applyHoverState(sel, 'circle');
    expect(sel.attr).toHaveBeenCalledWith('r', HOVER_POINT_SIZE);
    expect(sel.attr).toHaveBeenCalledWith('stroke-width', HOVER_STROKE_WIDTH);
  });

  it('sets hover diamond path', () => {
    const sel = mockSelection();
    applyHoverState(sel, 'diamond');
    expect(sel.attr).toHaveBeenCalledWith('d', SHAPE_CONFIG.diamond.hover.d);
    expect(sel.attr).toHaveBeenCalledWith('stroke-width', HOVER_STROKE_WIDTH);
  });
});

describe('formatLargeNumber', () => {
  it('formats evenly divisible millions without decimal', () => {
    expect(formatLargeNumber(2_000_000)).toBe('2M');
  });

  it('formats non-evenly divisible millions with 1 decimal', () => {
    expect(formatLargeNumber(1_500_000)).toBe('1.5M');
  });

  it('formats evenly divisible thousands without decimal', () => {
    expect(formatLargeNumber(5_000)).toBe('5k');
  });

  it('formats non-evenly divisible thousands with 1 decimal', () => {
    expect(formatLargeNumber(2_500)).toBe('2.5k');
  });

  it('delegates to formatNumber for values under 1000', () => {
    expect(formatLargeNumber(999)).toBe('999');
  });

  it('delegates to formatNumber for zero', () => {
    expect(formatLargeNumber(0)).toBe('0');
  });

  it('handles negative millions', () => {
    expect(formatLargeNumber(-2_000_000)).toBe('-2M');
  });

  it('handles negative thousands', () => {
    expect(formatLargeNumber(-5_000)).toBe('-5k');
  });

  it('handles exactly 1000 (boundary)', () => {
    expect(formatLargeNumber(1000)).toBe('1k');
  });

  it('handles exactly 1_000_000 (boundary)', () => {
    expect(formatLargeNumber(1_000_000)).toBe('1M');
  });

  it('formats billions instead of four-digit millions', () => {
    expect(formatLargeNumber(1_800_000_000)).toBe('1.8B');
  });
});

describe('compactAxisTickFormat', () => {
  it('keeps one billion unit across an axis that reaches billions', () => {
    const format = compactAxisTickFormat([0, 1_750_000_000]);
    expect([0, 200_000_000, 1_000_000_000, 1_800_000_000].map(format)).toEqual([
      '0',
      '0.2B',
      '1B',
      '1.8B',
    ]);
  });

  it('falls back to the per-value formatter below a billion', () => {
    expect(compactAxisTickFormat([0, 900_000])(500_000)).toBe('500k');
  });

  it('keeps sub-cent and quarter-step ticks apart', () => {
    const ticks = scaleLinear().domain([0, 0.012]).ticks(6);
    const labels = ticks.map(compactAxisTickFormat([0, 0.012]));
    expect(new Set(labels).size).toBe(ticks.length);
    expect(labels.map(Number)).toEqual(ticks);
    expect(compactAxisTickFormat([0, 0.3])(0.125)).toBe('0.125');
  });

  it.each([
    [
      [1_861_000_000, 1_897_000_000],
      '1.860B 1.865B 1.870B 1.875B 1.880B 1.885B 1.890B 1.895B 1.900B',
    ],
    [[35_630, 35_990], '35.60k 35.65k 35.70k 35.75k 35.80k 35.85k 35.90k 35.95k 36.00k'],
    [
      [0.06204, 0.06227],
      '0.06204 0.06206 0.06208 0.06210 0.06212 0.06214 0.06216 0.06218 0.06220 0.06222 0.06224 0.06226 0.06228',
    ],
  ])('adds decimals on the narrow range %j', (domain, labels) => {
    const ticks = scaleLinear().domain(domain).nice().ticks(8);
    expect(ticks.map(compactAxisTickFormat(domain, 8)).join(' ')).toBe(labels);
  });
});

describe('logTickFormat', () => {
  it('shows all labels when logRange < 2', () => {
    const formatter = logTickFormat(mockScale(10, 50));
    expect(formatter(25)).toBe(formatLargeNumber(25));
    expect(formatter(10)).toBe(formatLargeNumber(10));
  });

  it('keeps narrow sub-cent ticks apart', () => {
    const formatter = logTickFormat(mockScale(0.003, 0.008));
    expect([0.003, 0.0035, 0.004].map(formatter).map(Number)).toEqual([0.003, 0.0035, 0.004]);
  });

  it('shows only powers of 10 when logRange >= 2', () => {
    const formatter = logTickFormat(mockScale(1, 10_000));
    expect(formatter(100)).toBe(formatLargeNumber(100));
    expect(formatter(1000)).toBe(formatLargeNumber(1000));
    expect(formatter(200)).toBe('');
    expect(formatter(500)).toBe('');
  });

  it('shows label for 1 (10^0) when zoomed out', () => {
    const formatter = logTickFormat(mockScale(1, 100_000));
    expect(formatter(1)).toBe(formatLargeNumber(1));
  });

  it('returns empty string for non-power-of-10 when zoomed out', () => {
    const formatter = logTickFormat(mockScale(1, 100_000));
    expect(formatter(50)).toBe('');
  });

  it('treats logRange of exactly 2 as zoomed out', () => {
    const formatter = logTickFormat(mockScale(1, 100));
    expect(formatter(10)).toBe(formatLargeNumber(10));
    expect(formatter(50)).toBe('');
  });
});

describe('logTickFormat — edge cases', () => {
  it('shows all labels at narrow zoom (logRange < 2) including non-powers-of-10', () => {
    const formatter = logTickFormat(mockScale(100, 500));
    expect(formatter(150)).toBe(formatLargeNumber(150));
    expect(formatter(250)).toBe(formatLargeNumber(250));
    expect(formatter(350)).toBe(formatLargeNumber(350));
  });

  it('handles logRange just below 2 (domain [1, 99])', () => {
    const formatter = logTickFormat(mockScale(1, 99));
    expect(formatter(50)).toBe(formatLargeNumber(50));
    expect(formatter(75)).toBe(formatLargeNumber(75));
  });

  it('handles very wide range (logRange > 4) showing only powers of 10', () => {
    const formatter = logTickFormat(mockScale(1, 100_000));
    expect(formatter(10)).toBe(formatLargeNumber(10));
    expect(formatter(100)).toBe(formatLargeNumber(100));
    expect(formatter(1000)).toBe(formatLargeNumber(1000));
    expect(formatter(10_000)).toBe(formatLargeNumber(10_000));
    expect(formatter(100_000)).toBe(formatLargeNumber(100_000));
    expect(formatter(5000)).toBe('');
    expect(formatter(20_000)).toBe('');
  });

  it('formats 10000 as "10k" when it is a power-of-10 tick in wide range', () => {
    const formatter = logTickFormat(mockScale(1, 1_000_000));
    expect(formatter(10_000)).toBe('10k');
  });

  it('formats 1000000 as "1M" when it is a power-of-10 tick in wide range', () => {
    const formatter = logTickFormat(mockScale(1, 10_000_000));
    expect(formatter(1_000_000)).toBe('1M');
  });

  it('shows 0.1 as a power of 10 when domain includes sub-1 values', () => {
    const formatter = logTickFormat(mockScale(0.01, 1000));
    expect(formatter(0.1)).not.toBe('');
    expect(formatter(0.5)).toBe('');
  });
});

describe('formatLargeNumber — additional edge cases', () => {
  it('keeps sub-cent prices apart', () => {
    expect([0.0021, 0.0024, 0.000_474].map(formatLargeNumber)).toEqual([
      '0.0021',
      '0.0024',
      '0.000474',
    ]);
  });

  it('formats 999 (just below 1000 boundary) as plain number', () => {
    expect(formatLargeNumber(999)).toBe('999');
  });

  it('formats 1001 (just above 1000 boundary) with decimal', () => {
    expect(formatLargeNumber(1001)).toBe('1.0k');
  });

  it('formats 999999 (just below 1M boundary) in thousands', () => {
    expect(formatLargeNumber(999_999)).toBe('1000.0k');
  });

  it('formats 1000001 (just above 1M boundary) with decimal', () => {
    expect(formatLargeNumber(1_000_001)).toBe('1.0M');
  });

  it('formats negative values just below -1000', () => {
    expect(formatLargeNumber(-1001)).toBe('-1.0k');
  });

  it('formats negative values just below -1M', () => {
    expect(formatLargeNumber(-1_500_000)).toBe('-1.5M');
  });

  it('formats small positive values without suffix', () => {
    expect(formatLargeNumber(42)).toBe('42');
    expect(formatLargeNumber(1)).toBe('1');
  });

  it('formats 10000 (exactly 10k)', () => {
    expect(formatLargeNumber(10_000)).toBe('10k');
  });

  it('formats 2500000 (2.5M)', () => {
    expect(formatLargeNumber(2_500_000)).toBe('2.5M');
  });

  it('formats small decimals via formatNumber', () => {
    expect(formatLargeNumber(0.5)).toBe('0.5');
  });
});
