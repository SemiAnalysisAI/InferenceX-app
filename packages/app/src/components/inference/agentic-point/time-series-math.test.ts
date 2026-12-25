import { describe, expect, it } from 'bun:test';

import {
  buildThroughputChartSeries,
  cumulativeAverage,
  cumulativeDifferenceMonotonic,
  cumulativeUniqueInputTokens,
  interpAt,
  maxTimeSeriesValue,
  rollingAverage,
  rollingRatioFromComponents,
  rollingRatioOfSums,
  toggleThroughputSeries,
} from './time-series-math';

describe('maxTimeSeriesValue', () => {
  it('finds the maximum across more samples than browsers accept as function arguments', () => {
    const series = [
      {
        name: 'P90 interactivity',
        color: '#3b82f6',
        data: Array.from({ length: 40_000 }, (_, index) => ({ t: index, value: index })),
      },
      {
        name: 'Cumulative P90 interactivity',
        color: '#10b981',
        data: Array.from({ length: 40_000 }, (_, index) => ({
          t: index,
          value: 80_000 - index,
        })),
      },
    ];

    expect(maxTimeSeriesValue(series, 1e-9)).toBe(80_000);
  });

  it('keeps the supplied floor for empty and negative-only series', () => {
    expect(maxTimeSeriesValue([], 1e-9)).toBe(1e-9);
    expect(
      maxTimeSeriesValue(
        [{ name: 'Negative', color: '#000000', data: [{ t: 0, value: -1 }] }],
        1e-9,
      ),
    ).toBe(1e-9);
  });
});

describe('rollingAverage', () => {
  it('averages a centered window clipped at the edges', () => {
    const data = [1, 2, 3, 4].map((value, i) => ({ t: i, value }));
    expect(rollingAverage(data, 3).map((p) => p.value)).toEqual([1.5, 2, 3, 3.5]);
  });

  it('passes through window sizes of 1 or less', () => {
    const data = [{ t: 0, value: 5 }];
    expect(rollingAverage(data, 1)).toBe(data);
  });
});

describe('rollingRatioOfSums', () => {
  it('weights cache-hit ratios by token volume instead of averaging interval ratios', () => {
    const result = rollingRatioOfSums(
      [
        { t: 0, value: 0 },
        { t: 1, value: 100 },
        { t: 2, value: 0 },
      ],
      [
        { t: 0, value: 100 },
        { t: 1, value: 0 },
        { t: 2, value: 100 },
      ],
      3,
    );

    expect(result[1]).toEqual({ t: 1, value: 0.5 });
    expect(result.every((point) => point.value <= 1)).toBe(true);
  });

  it('treats a missing numerator tick as zero and bounds residual timing skew', () => {
    const result = rollingRatioOfSums(
      [
        { t: 1, value: 50 },
        { t: 3, value: 110 },
      ],
      [
        { t: 0, value: 100 },
        { t: 1, value: 100 },
        { t: 2, value: 100 },
        { t: 3, value: 100 },
      ],
      1,
    );

    expect(result).toEqual([
      { t: 0, value: 0 },
      { t: 1, value: 0.5 },
      { t: 2, value: 0 },
      { t: 3, value: 1 },
    ]);
  });

  it('handles six-figure series in linear time', () => {
    const denominator = Array.from({ length: 100_000 }, (_, t) => ({ t, value: 100 }));
    const numerator = denominator.map(({ t }) => ({ t, value: 80 }));
    const result = rollingRatioOfSums(numerator, denominator, 50);

    expect(result).toHaveLength(denominator.length);
    expect(result.at(-1)?.value).toBeCloseTo(0.8, 12);
  });
});

describe('rollingRatioFromComponents', () => {
  it('preserves the stored query denominator when hits exceed prompt throughput', () => {
    const result = rollingRatioFromComponents(
      [
        { t: 0, value: 0.5 },
        { t: 1, value: 0.5 },
      ],
      [
        { t: 0, value: 200 },
        { t: 1, value: 200 },
      ],
      [
        { t: 0, value: 100 },
        { t: 1, value: 100 },
      ],
      2,
    );

    expect(result.map((point) => point.value)).toEqual([0.5, 0.5]);
  });

  it('uses prompt throughput only to weight a zero-hit interval', () => {
    const result = rollingRatioFromComponents(
      [
        { t: 0, value: 0 },
        { t: 1, value: 0.5 },
      ],
      [
        { t: 0, value: 0 },
        { t: 1, value: 50 },
      ],
      [
        { t: 0, value: 100 },
        { t: 1, value: 100 },
      ],
      2,
    );

    expect(result).toEqual([
      { t: 0, value: 0.25 },
      { t: 1, value: 0.5 },
    ]);
  });

  it('retains hit-only ticks omitted from the stored ratio timeline', () => {
    const result = rollingRatioFromComponents(
      [{ t: 1, value: 0 }],
      [
        { t: 0, value: 100 },
        { t: 1, value: 0 },
      ],
      [{ t: 1, value: 100 }],
      3,
    );

    expect(result).toEqual([
      { t: 0, value: 1 },
      { t: 1, value: 1 },
    ]);
  });
});

describe('cumulativeAverage', () => {
  it('hides the startup interval without removing it from later averages', () => {
    const result = cumulativeAverage(
      [
        { t: 0, value: 300 },
        { t: 30, value: 0 },
        { t: 60, value: 0 },
        { t: 90, value: 100 },
      ],
      60,
    );

    expect(result).toEqual([
      { t: 60, value: 100 },
      { t: 90, value: 100 },
    ]);
  });

  it('preserves the original behavior when no burn-in is requested', () => {
    expect(
      cumulativeAverage([
        { t: 0, value: 10 },
        { t: 1, value: 20 },
      ]),
    ).toEqual([
      { t: 0, value: 10 },
      { t: 1, value: 15 },
    ]);
  });
});

describe('toggleThroughputSeries', () => {
  it('allows either series to be hidden when both are selected', () => {
    expect([...toggleThroughputSeries(new Set(['input', 'decode']), 'input')]).toEqual(['decode']);
    expect([...toggleThroughputSeries(new Set(['input', 'decode']), 'decode')]).toEqual(['input']);
  });

  it('does not allow the final visible series to be hidden', () => {
    const selected = new Set<'input' | 'decode'>(['decode']);
    expect(toggleThroughputSeries(selected, 'decode')).toBe(selected);
  });

  it('allows the hidden series to be restored', () => {
    expect([...toggleThroughputSeries(new Set(['decode']), 'input')]).toEqual(['decode', 'input']);
  });

  it('only includes the total running average when both series are visible', () => {
    const input = [{ t: 0, value: 10 }];
    const decode = [{ t: 0, value: 20 }];

    expect(
      buildThroughputChartSeries(input, decode, new Set(['input', 'decode'])).map(
        ({ name }) => name,
      ),
    ).toEqual(['Input (avg n=50)', 'Decode (avg n=50)', 'Total running avg (60s burn-in)']);
    expect(
      buildThroughputChartSeries(input, decode, new Set(['input'])).map(({ name }) => name),
    ).toEqual(['Input (avg n=50)']);
    expect(
      buildThroughputChartSeries(input, decode, new Set(['decode'])).map(({ name }) => name),
    ).toEqual(['Decode (avg n=50)']);
  });
});

it('combines throughput only at timestamps observed on both roles', () => {
  const series = buildThroughputChartSeries(
    [
      { t: 0.1 + 0.2, value: 10 },
      { t: 1, value: 500 },
      { t: 61, value: 20 },
    ],
    [
      { t: 0.3, value: 1 },
      { t: 61, value: 3 },
    ],
    new Set(['input', 'decode']),
  );
  expect(series[2]?.data).toEqual([{ t: 61, value: 17 }]);
});

describe('cumulativeUniqueInputTokens', () => {
  it('cumulates only the freshly-computed buckets, ignoring cache tiers', () => {
    const out = cumulativeUniqueInputTokens({
      local_compute: [
        { t: 0, value: 100 },
        { t: 1, value: 50 },
      ],
      local_cache_hit: [
        { t: 0, value: 900 },
        { t: 1, value: 950 },
      ],
      external_kv_transfer: [
        { t: 0, value: 5000 },
        { t: 1, value: 6000 },
      ],
    });
    expect(out).toEqual([
      { t: 0, value: 100 },
      { t: 1, value: 150 },
    ]);
  });

  it('recognizes the sglang compute/cache labels the builder emits', () => {
    const out = cumulativeUniqueInputTokens({
      'compute (miss)': [
        { t: 0, value: 10 },
        { t: 2, value: 20 },
      ],
      'cache hit (HBM)': [{ t: 0, value: 999 }],
      'cache hit (CPU offload)': [{ t: 2, value: 999 }],
    });
    expect(out).toEqual([
      { t: 0, value: 10 },
      { t: 2, value: 30 },
    ]);
  });

  it('sums multiple non-cache buckets at the same timestamp', () => {
    const out = cumulativeUniqueInputTokens({
      local_compute: [{ t: 0, value: 100 }],
      miss: [{ t: 0, value: 25 }],
    });
    expect(out).toEqual([{ t: 0, value: 125 }]);
  });

  it('is monotonic non-decreasing (no clamp needed — values are rates ≥ 0)', () => {
    const out = cumulativeUniqueInputTokens({
      local_compute: [
        { t: 0, value: 300 },
        { t: 1, value: 0 },
        { t: 2, value: 10 },
      ],
    });
    expect(out.map((p) => p.value)).toEqual([300, 300, 310]);
  });

  it('returns [] when there is no breakdown so the caller can fall back', () => {
    expect(cumulativeUniqueInputTokens(undefined)).toEqual([]);
    expect(cumulativeUniqueInputTokens({})).toEqual([]);
  });

  it('returns [] when every bucket is a cache tier (no computed signal)', () => {
    expect(
      cumulativeUniqueInputTokens({
        local_cache_hit: [{ t: 0, value: 100 }],
        'cache hit': [{ t: 0, value: 100 }],
      }),
    ).toEqual([]);
  });
});

describe('cumulativeDifferenceMonotonic', () => {
  it('unions timestamps and clamps the difference to its running max', () => {
    expect(
      cumulativeDifferenceMonotonic(
        [
          { t: 0, value: 10 },
          { t: 1, value: 10 },
        ],
        [
          { t: 0, value: 5 },
          { t: 2, value: 20 },
        ],
      ),
    ).toEqual([
      { t: 0, value: 5 },
      { t: 1, value: 15 },
      { t: 2, value: 15 },
    ]);
  });
});

describe('interpAt', () => {
  it('linearly interpolates between samples and clamps outside the range', () => {
    const data = [
      { t: 0, value: 0 },
      { t: 10, value: 100 },
    ];
    expect(interpAt(data, 5)).toBe(50);
    expect(interpAt(data, -1)).toBe(0);
    expect(interpAt(data, 11)).toBe(100);
    expect(interpAt([], 5)).toBeNull();
  });
});
