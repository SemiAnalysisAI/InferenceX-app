import { expect, it } from 'bun:test';
import * as d3 from 'd3';

import { formatTick, logTicks, measuredTicks } from './chart-layout';

it('thins measured labels on phones and recalculates visible endpoints on zoom', () => {
  const values = Array.from({ length: 10 }, (_, i) => 2 ** i);
  const ticks = measuredTicks(values, String);
  const x = d3.scaleLog().domain([1, 512]).range([8, 172]);
  const phone = ticks(x);
  expect(phone.length).toBeLessThan(10);
  expect(phone[0]).toBe(1);
  expect(phone.at(-1)).toBe(512);
  expect(ticks(x.domain([64, 256]))).toEqual([64, 128, 256]);
  expect(ticks(x.domain([1, 512]).range([8, 900]))).toEqual(values);
});

it.each([
  [0.1, 100],
  [6.67, 9.6],
  [125.2, 126.4],
  [1550, 1650],
  [2.8, 3.4],
])('keeps log ticks spaced and unique at %s–%s', (min, max) => {
  const scale = d3.scaleLog().domain([min, max]).range([470, 0]);
  const ticks = logTicks(scale);
  expect(ticks.length).toBeGreaterThanOrEqual(2);
  expect(new Set(ticks.map(formatTick)).size).toBe(ticks.length);
  for (let i = 1; i < ticks.length; i++)
    expect(scale(ticks[i - 1]) - scale(ticks[i])).toBeGreaterThanOrEqual(28);
  expect(formatTick(1550)).toBe('1.55k');
});
