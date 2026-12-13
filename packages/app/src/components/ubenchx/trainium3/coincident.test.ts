import { describe, expect, it } from 'bun:test';

import { coincidentTrainium3Points, insideTrainium3Plot } from './coincident';

const at = (seriesKey: string, x: number, y: number, id = 0) => ({
  point: { seriesKey, id },
  x,
  y,
});
const keys = (points: { seriesKey: string }[]) => points.map((entry) => entry.seriesKey);
/** In these tests a point with an id of 10 or more is a faint dot off its series' line. */
const faint = (point: { id: number }) => point.id >= 10;

describe('coincidentTrainium3Points', () => {
  it('finds the points of other series within the radius', () => {
    const hovered = at('a', 100, 200);
    const placed = [
      hovered,
      at('b', 100, 200), // the same place
      at('c', 100, 197.2), // 2.8 px above
      at('d', 100, 196.8), // 3.2 px above
      at('e', 102, 198), // 2 px right and 2 px up: 2.83 px away
      at('f', 132, 200), // far along x
      at('a', 100, 200.4, 1), // its own series
    ];
    expect(keys(coincidentTrainium3Points(hovered, placed, 3))).toEqual(['b', 'c', 'e']);
  });

  it('keeps only the nearest point of each series, in the order of the series', () => {
    // Two runs sampled at different times: no x value is shared.
    const hovered = at('chip', 40, 30);
    const placed = [
      at('core', 38.4, 30, 1), // 1.6 px left
      at('core', 41.2, 30, 2), // 1.2 px right: the nearest of this series
      hovered,
      at('other', 40.8, 30.4, 3),
    ];
    expect(coincidentTrainium3Points(hovered, placed, 3)).toEqual([
      { seriesKey: 'core', id: 2 },
      { seriesKey: 'other', id: 3 },
    ]);
  });

  it('names a series by a faint dot only where its marker is not under the pointer', () => {
    const hovered = at('a', 100, 200, 10);
    const placed = [
      hovered,
      at('b', 100, 200, 11), // a dot at the same place...
      at('b', 100, 202.5, 1), // ...and the marker of its line, further off but in reach
      at('c', 101, 200, 12), // two dots of one series: the nearer one
      at('c', 100.5, 200, 13),
      at('d', 100, 204, 2), // a marker out of reach...
      at('d', 100, 201, 14), // ...so the dot under the pointer stands for the series
      at('a', 100, 200, 15), // a dot of its own series
    ];
    expect(coincidentTrainium3Points(hovered, placed, 3, faint)).toEqual([
      { seriesKey: 'b', id: 1 },
      { seriesKey: 'c', id: 13 },
      { seriesKey: 'd', id: 14 },
    ]);
    // Without the distinction the nearest point of each series is taken.
    expect(coincidentTrainium3Points(hovered, placed, 3)).toEqual([
      { seriesKey: 'b', id: 11 },
      { seriesKey: 'c', id: 13 },
      { seriesKey: 'd', id: 14 },
    ]);
  });

  it('follows the markers where they are drawn, so zooming apart separates them', () => {
    const hovered = at('a', 100, 200);
    expect(keys(coincidentTrainium3Points(hovered, [hovered, at('b', 101, 200)], 3))).toEqual([
      'b',
    ]);
    // The same two points after a tenfold zoom along x.
    expect(coincidentTrainium3Points(hovered, [hovered, at('b', 110, 200)], 3)).toEqual([]);
  });

  it('finds nothing for a marker without a place', () => {
    const hovered = at('a', 100, 200);
    expect(coincidentTrainium3Points(hovered, [hovered, at('b', Number.NaN, 200)], 3)).toEqual([]);
  });
});

describe('insideTrainium3Plot', () => {
  const frame = { left: 100, right: 900, top: 50, bottom: 490 };
  const margin = { left: 78, right: 20, top: 24, bottom: 62 };

  it('keeps a marker in the plot or on one of its axes', () => {
    expect(insideTrainium3Plot({ x: 400, y: 200 }, frame, margin)).toBe(true);
    expect(insideTrainium3Plot({ x: 178, y: 428 }, frame, margin)).toBe(true);
    expect(insideTrainium3Plot({ x: 880, y: 74 }, frame, margin)).toBe(true);
  });

  it('drops a marker that zoom moved past an edge of the plot', () => {
    expect(insideTrainium3Plot({ x: 176, y: 200 }, frame, margin)).toBe(false);
    expect(insideTrainium3Plot({ x: 882, y: 200 }, frame, margin)).toBe(false);
    expect(insideTrainium3Plot({ x: 400, y: 72 }, frame, margin)).toBe(false);
    expect(insideTrainium3Plot({ x: 400, y: 430 }, frame, margin)).toBe(false);
  });
});
