// @test-environment jsdom
import * as d3 from 'd3';
import { afterAll, beforeAll, describe, expect, it } from 'bun:test';

import type { RenderContext } from '../D3Chart/types';
import { betterCornerLayer, type BetterDirection } from './better-corner';

// jsdom has no layout, so give text the box a 7px-per-character font would.
beforeAll(() => {
  Object.defineProperty(SVGElement.prototype, 'getBBox', {
    configurable: true,
    value(this: SVGElement) {
      const width = (this.textContent ?? '').length * 7;
      const x = Number(this.getAttribute('x'));
      const left = this.getAttribute('text-anchor') === 'end' ? x - width : x;
      return { x: left, y: Number(this.getAttribute('y')) - 6, width, height: 12 };
    },
  });
});
afterAll(() => {
  delete (SVGElement.prototype as { getBBox?: unknown }).getBBox;
});

const WIDTH = 400;
const HEIGHT = 300;

function draw(
  direction: BetterDirection | null,
  xDomain: [number, number] = [0, 100],
  locale: 'en' | 'zh' = 'en',
  group = d3.select(document.body).append('svg').append('g'),
) {
  const ctx = {
    xScale: d3.scaleLinear().domain(xDomain).range([0, WIDTH]),
    yScale: d3.scaleLinear().domain([0, 100]).range([HEIGHT, 0]),
    width: WIDTH,
    height: HEIGHT,
  } as unknown as RenderContext;
  betterCornerLayer(direction, locale).render!(group, ctx);
  return group;
}

describe('betterCornerLayer', () => {
  it.each([
    [{ maximizeX: true, maximizeY: true }, 'upper_right', 'end'],
    [{ maximizeX: true, maximizeY: false }, 'lower_right', 'end'],
    [{ maximizeX: false, maximizeY: true }, 'upper_left', 'start'],
    [{ maximizeX: false, maximizeY: false }, 'lower_left', 'start'],
  ] as const)(
    'points %o into %s with the chip around its label, inside the plot',
    (direction, corner, anchor) => {
      const arrow = draw(direction).select('g.better-corner');
      expect(arrow.attr('data-corner')).toBe(corner);
      const chip = arrow.select('rect');
      const [x, y] = [Number(chip.attr('x')), Number(chip.attr('y'))];
      expect(x).toBeGreaterThan(0);
      expect(y).toBeGreaterThan(0);
      expect(x + Number(chip.attr('width'))).toBeLessThan(WIDTH);
      expect(y + Number(chip.attr('height'))).toBeLessThan(HEIGHT);
      const label = (arrow.select('text').node() as SVGGraphicsElement).getBBox();
      expect(label.x).toBeGreaterThan(x);
      expect(label.x + label.width).toBeLessThan(x + Number(chip.attr('width')));
      expect(arrow.select('text').attr('text-anchor')).toBe(anchor);
      expect(arrow.select('text').text()).toBe('Better');
    },
  );

  it('follows a reversed x domain rather than assuming larger values sit on the right', () => {
    const arrow = draw({ maximizeX: true, maximizeY: true }, [100, 0]).select('g.better-corner');
    expect(arrow.attr('data-corner')).toBe('upper_left');
  });

  it('removes the arrow when the next metric has no better direction', () => {
    const group = draw({ maximizeX: true, maximizeY: true });
    draw(null, [0, 100], 'en', group);
    expect(group.select('g.better-corner').empty()).toBe(true);
  });

  it('labels the arrow in Chinese on /zh pages', () => {
    const arrow = draw({ maximizeX: true, maximizeY: true }, [0, 100], 'zh');
    expect(arrow.select('g.better-corner text').text()).toBe('更优');
  });
});
