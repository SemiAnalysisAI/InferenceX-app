import { describe, expect, it } from 'bun:test';

import { stackTrainium3Labels } from './end-labels';

describe('direct labels at the ends of Trainium3 series', () => {
  it('leaves labels with room where their series ask for them', () => {
    const placed = stackTrainium3Labels(
      [
        { key: 'bf16', right: 400, y: 20 },
        { key: 'fp8', right: 400, y: 80 },
        { key: 'mxfp8', right: 400, y: 200 },
      ],
      14,
    );
    expect(Object.fromEntries(placed)).toEqual({ bf16: 20, fp8: 80, mxfp8: 200 });
  });

  it('moves labels that would overlap apart, upwards from the lowest', () => {
    // Three bands that end at nearly the same height, as at the 2.0 GHz clock.
    const placed = stackTrainium3Labels(
      [
        { key: 'bf16', right: 800, y: 151 },
        { key: 'fp8', right: 800, y: 150 },
        { key: 'mxfp4', right: 800, y: 152 },
        { key: 'mxfp8', right: 800, y: 210 },
      ],
      14,
    );
    expect(placed.get('mxfp8')).toBe(210);
    expect(placed.get('mxfp4')).toBe(152);
    expect(placed.get('bf16')).toBe(138);
    expect(placed.get('fp8')).toBe(124);
    const column = [...placed.values()].toSorted((a, b) => a - b);
    for (let index = 1; index < column.length; index++)
      expect(column[index] - column[index - 1]).toBeGreaterThanOrEqual(14);
  });

  it('stacks each column by itself: labels of another panel do not push', () => {
    const placed = stackTrainium3Labels(
      [
        { key: 'left-a', right: 400, y: 100 },
        { key: 'left-b', right: 400, y: 104 },
        { key: 'right-a', right: 800, y: 102 },
      ],
      14,
    );
    expect(placed.get('left-b')).toBe(104);
    expect(placed.get('left-a')).toBe(90);
    expect(placed.get('right-a')).toBe(102);
  });

  it('moves a column down as a whole when its highest label would leave the plot', () => {
    // Four runs that are allowed the same rate, close under the plot's upper edge at 100.
    const labels = ['a', 'b', 'c', 'd'].map((key) => ({ key, right: 400, y: 140 }));
    expect(Object.fromEntries(stackTrainium3Labels(labels, 14))).toEqual({
      a: 140,
      b: 126,
      c: 112,
      d: 98,
    });
    // The highest label's line would start at 84: the column moves down by 16.
    expect(Object.fromEntries(stackTrainium3Labels(labels, 14, 100))).toEqual({
      a: 156,
      b: 142,
      c: 128,
      d: 114,
    });
    // A column with room stays where it is, and another column is not moved with it.
    const placed = stackTrainium3Labels([...labels, { key: 'other', right: 800, y: 300 }], 14, 60);
    expect(placed.get('d')).toBe(98);
    expect(placed.get('other')).toBe(300);
  });

  it('orders labels at one height by key, so a redraw does not swap them', () => {
    const labels = [
      { key: 'b', right: 400, y: 100 },
      { key: 'a', right: 400, y: 100 },
    ];
    const placed = stackTrainium3Labels(labels, 14);
    expect(placed.get('a')).toBe(100);
    expect(placed.get('b')).toBe(86);
    expect(stackTrainium3Labels(labels.toReversed(), 14)).toEqual(placed);
  });
});
