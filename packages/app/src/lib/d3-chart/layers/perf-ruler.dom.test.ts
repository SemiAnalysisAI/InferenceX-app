// @test-environment jsdom
import * as d3 from 'd3';
import { afterEach, expect, it } from 'bun:test';
import { getTimerCount, useFakeTimers, useRealTimers } from '@/test/helpers';

import { renderMaxXRulers, renderPerfRulers, type PerfRulerRenderEntry } from './perf-ruler';

afterEach(() => {
  useRealTimers();
  document.body.replaceChildren();
});

const entry: PerfRulerRenderEntry = {
  id: 1,
  geometry: { x: 10, y1: 10, y2: 50, ratio: 2, ratioLabel: '2x' },
  layout: {
    labelX: 20,
    labelY: 20,
    textAnchor: 'start',
    side: 1,
    arrowPath: 'M0,0',
    arrowHeadPath: 'M0,0',
    deleteX: 30,
    deleteY: 30,
  },
};

it('drops the delete-button hide timer of a ruler removed right after the pointer leaves', () => {
  useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] });
  const group = d3.select(document.body).append('svg').append('g');
  renderPerfRulers(group, [entry], { color: 'red' });
  const node = group.select<SVGGElement>('.perf-ruler').node()!;
  node.dispatchEvent(new MouseEvent('mouseenter'));
  node.dispatchEvent(new MouseEvent('mouseleave'));
  expect(getTimerCount()).toBe(1);

  renderPerfRulers(group, [], { color: 'red' });
  expect(node.isConnected).toBe(false);
  expect(getTimerCount()).toBe(0);
});

it('keeps a max-x ruler label inside the plot when the ruler sits on the x axis', () => {
  const group = d3.select(document.body).append('svg').append('g');
  const chartHeight = 300;
  const fontSize = 24;
  renderMaxXRulers(group, [{ x1: 100, x2: 400, y: chartHeight, ratioLabel: '1.23x' }], {
    color: 'red',
    caption: 'max interactivity',
    chartWidth: 800,
    chartHeight,
    labelFontSize: fontSize,
  });
  const label = group.select('.prh-text');
  const y = Number(label.attr('y'));
  // Above the line, so no glyph crosses the axis; centered on the ruler like the label below it.
  expect(y).toBeLessThan(chartHeight - fontSize * 0.25);
  expect(Number(label.attr('x'))).toBe(250);
  expect(group.select('.prh-caption').text()).toBe('max interactivity');
});

it('puts a max-x ruler label under the line when it fits above the axis', () => {
  const group = d3.select(document.body).append('svg').append('g');
  renderMaxXRulers(group, [{ x1: 100, x2: 400, y: 100, ratioLabel: '1.5x' }], {
    color: 'red',
    chartWidth: 800,
    chartHeight: 300,
    labelFontSize: 24,
  });
  expect(Number(group.select('.prh-text').attr('y'))).toBeGreaterThan(100);
});
