// @test-environment jsdom
import * as d3 from 'd3';
import { describe, expect, it } from 'bun:test';

import type { RenderContext } from '../D3Chart/types';
import { betterCornerLayer, type BetterDirection } from './better-corner';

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
  ] as const)('points %o into %s with the label inside the plot', (direction, corner, anchor) => {
    const arrow = draw(direction).select('g.better-corner');
    expect(arrow.attr('data-corner')).toBe(corner);
    expect(arrow.select('text').attr('text-anchor')).toBe(anchor);
    expect(arrow.select('text').text()).toBe('Better');
  });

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
