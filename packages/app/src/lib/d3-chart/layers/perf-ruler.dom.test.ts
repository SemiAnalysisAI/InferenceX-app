// @test-environment jsdom
import * as d3 from 'd3';
import { afterEach, expect, it } from 'bun:test';
import { getTimerCount, useFakeTimers, useRealTimers } from '@/test/helpers';

import { renderPerfRulers, type PerfRulerRenderEntry } from './perf-ruler';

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
