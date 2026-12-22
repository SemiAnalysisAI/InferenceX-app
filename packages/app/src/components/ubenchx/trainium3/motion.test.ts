import { describe, expect, test } from 'bun:test';

import { trainium3MotionFrame, trainium3MotionStart, trainium3MotionValueAt } from './motion';

const before = [
  { x: 0, y: 10, bandTo: 20 },
  { x: 2, y: 30, bandTo: 40 },
  { x: 4, y: 50, bandTo: 50 },
];

describe('trainium3MotionValueAt', () => {
  test('gives a point its own value', () => {
    expect(trainium3MotionValueAt(before, 0)).toEqual({ y: 10, bandTo: 20 });
    expect(trainium3MotionValueAt(before, 2)).toEqual({ y: 30, bandTo: 40 });
    expect(trainium3MotionValueAt(before, 4)).toEqual({ y: 50, bandTo: 50 });
  });

  test('interpolates between the two points around x', () => {
    expect(trainium3MotionValueAt(before, 1)).toEqual({ y: 20, bandTo: 30 });
    expect(trainium3MotionValueAt(before, 3.5)).toEqual({ y: 45, bandTo: 47.5 });
  });

  test('holds the end values outside the series', () => {
    expect(trainium3MotionValueAt(before, -5)).toEqual({ y: 10, bandTo: 20 });
    expect(trainium3MotionValueAt(before, 9)).toEqual({ y: 50, bandTo: 50 });
  });

  test('takes the line as the band’s edge where a point has no band', () => {
    expect(
      trainium3MotionValueAt(
        [
          { x: 0, y: 1 },
          { x: 1, y: 3 },
        ],
        0.5,
      ),
    ).toEqual({ y: 2, bandTo: 2 });
  });

  test('finds the interval in a long series', () => {
    const long = Array.from({ length: 335 }, (_, index) => ({ x: index * 0.5, y: index }));
    expect(trainium3MotionValueAt(long, 100.25).y).toBeCloseTo(200.5, 12);
    expect(trainium3MotionValueAt(long, 0.01).y).toBeCloseTo(0.02, 12);
    expect(trainium3MotionValueAt(long, 166.99).y).toBeCloseTo(333.98, 12);
  });

  test('takes the later of two points at one x', () => {
    expect(
      trainium3MotionValueAt(
        [
          { x: 0, y: 1 },
          { x: 1, y: 2 },
          { x: 1, y: 8 },
          { x: 2, y: 9 },
        ],
        1.5,
      ).y,
    ).toBe(8.5);
  });

  test('refuses an empty series', () => {
    expect(() => trainium3MotionValueAt([], 1)).toThrow();
  });
});

describe('trainium3MotionStart', () => {
  test('starts every new point from the old state at its x, whatever the two lengths', () => {
    const after = [
      { x: 0.5, y: 100, bandTo: 110 },
      { x: 1, y: 100, bandTo: 110 },
      { x: 3, y: 100, bandTo: 110 },
      { x: 5, y: 100, bandTo: 110 },
      { x: 6, y: 100, bandTo: 110 },
    ];
    expect(trainium3MotionStart(before, after)).toEqual([
      { y: 15, bandTo: 25 },
      { y: 20, bandTo: 30 },
      { y: 40, bandTo: 45 },
      { y: 50, bandTo: 50 },
      { y: 50, bandTo: 50 },
    ]);
  });

  test('starts from the new state when there is no old one', () => {
    expect(trainium3MotionStart([], [{ x: 1, y: 2, bandTo: 3 }])).toEqual([{ y: 2, bandTo: 3 }]);
  });
});

describe('trainium3MotionFrame', () => {
  const after = [
    { x: 1, y: 100, bandTo: 110, seriesKey: 'a' },
    { x: 3, y: 0, bandTo: 5, seriesKey: 'a' },
  ];
  const start = trainium3MotionStart(before, after);

  test('is the old state’s values at the new x values at the start', () => {
    expect(trainium3MotionFrame(start, after, 0)).toEqual([
      { x: 1, y: 20, bandTo: 30, seriesKey: 'a' },
      { x: 3, y: 40, bandTo: 45, seriesKey: 'a' },
    ]);
  });

  test('is the new state at the end', () => {
    expect(trainium3MotionFrame(start, after, 1)).toEqual(after);
  });

  test('is in between on the way, a point moving up and another down', () => {
    expect(trainium3MotionFrame(start, after, 0.25)).toEqual([
      { x: 1, y: 40, bandTo: 50, seriesKey: 'a' },
      { x: 3, y: 30, bandTo: 35, seriesKey: 'a' },
    ]);
  });

  test('draws a point without a start value where it ends', () => {
    expect(trainium3MotionFrame([], after, 0.5)).toEqual(after);
  });
});
