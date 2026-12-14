// @test-environment jsdom
import { act } from 'react';
import { afterEach, expect, it } from 'bun:test';
import { render } from '@/test/dom';
import { readChartSeries, useChartSeriesParam } from './useChartSeriesParam';

const keys = ['A,B', 'C/D', '一个系列', 'd', 'e', 'f'];
const page = '/ubx/mem-bw';
const scope = 'chart one';
const read = (raw: string) => [...readChartSeries(raw, keys, page, scope)];
afterEach(() => {
  window.history.replaceState(null, '', '/');
});

it('discards foreign scopes, stale names, malformed inputs and empty charts', () => {
  expect(read('broken')).toEqual([]);
  expect(read(JSON.stringify(['/elsewhere', scope, ['A,B']]))).toEqual([]);
  expect(read(JSON.stringify([page, 'other', ['A,B']]))).toEqual([]);
  expect(read(JSON.stringify([page, scope, keys]))).toEqual([]);
  expect(read(JSON.stringify([page, scope, ['removed'], 'only']))).toEqual([]);
  expect(read(JSON.stringify([page, scope, ['removed', 'C/D']]))).toEqual(['C/D']);
});

it('keeps isolated links compact, tolerates delayed data and preserves unrelated fields', () => {
  window.history.replaceState(null, '', '/zh/ubx/mem-bw?u_metric=latency#point');
  let legend: ReturnType<typeof useChartSeriesParam>;
  function Probe() {
    legend = useChartSeriesParam('u_hidden', keys, scope);
    return null;
  }
  render(<Probe />);
  act(() => legend[1](new Set(keys.slice(1))));
  const raw = new URLSearchParams(window.location.search).get('u_hidden')!;
  expect(JSON.parse(raw)).toEqual([page, scope, ['A,B'], 'only']);
  expect(readChartSeries(raw, [], page, scope).size).toBe(0);
  expect(read(raw)).toEqual(keys.slice(1));
  act(() => legend[1](new Set(keys)));
  expect(window.location.search).toBe('?u_metric=latency');
  expect(window.location.hash).toBe('#point');
});
