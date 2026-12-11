import { describe, expect, it } from 'bun:test';

import { coincidentTrainium3Points, type CoincidentAxis } from './coincident';

const point = (seriesKey: string, x: number, y: number) => ({ seriesKey, x, y });
const keys = (points: { seriesKey: string }[]) => points.map((entry) => entry.seriesKey);

describe('coincidentTrainium3Points', () => {
  // 4 px per unit on both axes.
  const x: CoincidentAxis = { scale: 'linear', domain: [0, 100], pixels: 400 };
  const y: CoincidentAxis = { scale: 'linear', domain: [0, 100], pixels: 400 };

  it('finds the points of other series within the radius', () => {
    const hovered = point('a', 8, 50);
    const points = [
      hovered,
      point('b', 8, 50), // the same place
      point('c', 8, 50.7), // 2.8 px above
      point('d', 8, 50.8), // 3.2 px above
      point('e', 8.5, 50.5), // 2 px right and 2 px up: 2.83 px away
      point('f', 16, 50), // far along x
      point('a', 8, 50.1), // its own series
    ];
    expect(keys(coincidentTrainium3Points(hovered, points, { x, y, radius: 3 }))).toEqual([
      'b',
      'c',
      'e',
    ]);
  });

  it('keeps only the nearest point of each series, in the order of the series', () => {
    // Two runs sampled at different times: no x value is shared.
    const hovered = point('chip', 10, 97.7);
    const points = [
      point('core', 9.6, 97.7), // 1.6 px left
      point('core', 10.3, 97.7), // 1.2 px right: the nearest of this series
      hovered,
      point('other', 10.2, 97.6),
    ];
    const found = coincidentTrainium3Points(hovered, points, { x, y, radius: 3 });
    expect(found).toEqual([point('core', 10.3, 97.7), point('other', 10.2, 97.6)]);
  });

  it('measures the distance on a log axis in decades, not in values', () => {
    // One decade is 100 px, so 3 px is a factor of 10 ** 0.03 = 1.0715.
    const log: CoincidentAxis = { scale: 'log', domain: [1, 10_000], pixels: 400 };
    const hovered = point('a', 2, 1000);
    const points = [hovered, point('b', 2, 1070), point('c', 2, 1080), point('d', 2, 935)];
    expect(keys(coincidentTrainium3Points(hovered, points, { x, y: log, radius: 3 }))).toEqual([
      'b',
      'd',
    ]);
  });

  it('finds nothing on a domain without extent or with values a log axis cannot hold', () => {
    const hovered = point('a', 1, 5);
    const flat: CoincidentAxis = { scale: 'linear', domain: [5, 5], pixels: 400 };
    expect(
      coincidentTrainium3Points(hovered, [hovered, point('b', 1, 5)], { x, y: flat, radius: 3 }),
    ).toEqual([]);
    const log: CoincidentAxis = { scale: 'log', domain: [1, 100], pixels: 400 };
    expect(
      coincidentTrainium3Points(point('a', 1, 0), [point('b', 1, 0)], { x, y: log, radius: 3 }),
    ).toEqual([]);
  });
});
