import { describe, expect, it } from 'bun:test';
import { shapePrecisions } from './precision-key';

const point = (
  shape: 'circle' | 'square' | 'triangle' | 'diamond',
  precision: string,
  opacity = 1,
) => ({
  shape,
  opacity,
  datum: { precision },
});

describe('shapePrecisions', () => {
  it('lists only the shapes on the chart, each with its precision', () => {
    expect(
      shapePrecisions([
        point('square', 'fp4'),
        point('circle', 'fp8'),
        point('circle', 'fp8'),
        point('diamond', 'bf16', 0),
      ]),
    ).toEqual([
      { shape: 'circle', precisions: ['FP8'] },
      { shape: 'square', precisions: ['FP4'] },
    ]);
  });

  it('lists every precision that falls back to the same shape', () => {
    expect(shapePrecisions([point('circle', 'fp8'), point('circle', 'int4')])).toEqual([
      { shape: 'circle', precisions: ['FP8', 'INT4'] },
    ]);
  });

  it('is empty when no plotted point carries a precision', () => {
    expect(shapePrecisions([{ shape: 'circle', opacity: 1, datum: {} }])).toEqual([]);
  });
});
