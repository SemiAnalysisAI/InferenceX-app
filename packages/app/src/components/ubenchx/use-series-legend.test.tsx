// @test-environment jsdom

import { afterEach, expect, it } from 'bun:test';
import { act } from 'react';

import { useChartChoice } from '@/hooks/useChartChoice';
import { buildShareUrl } from '@/lib/routing/url-state';
import { render } from '@/test/dom';

import { useSeriesLegend } from './use-series-legend';

const keys = ['A,B', 'C/D', 'E'];
let legend: ReturnType<typeof useSeriesLegend>;
let metric: ReturnType<typeof useChartChoice<'mbu' | 'bandwidth' | 'latency'>>;

function Probe() {
  metric = useChartChoice('u_metric', ['mbu', 'bandwidth', 'latency']);
  legend = useSeriesLegend(keys, 'ubenchx-chart');
  return null;
}

afterEach(() => {
  window.history.replaceState(null, '', '/');
});

it.each([
  '/ubx/mem-bw',
  '/ubx/trainium3/hbm-bandwidth',
  '/zh/ubx/trainium3/matmul-performance',
  '/ubx/huawei/gemm',
])('restores isolated series, removal and reset after sharing %s', (path) => {
  window.history.replaceState(null, '', `${path}?other=1#chart`);
  render(<Probe />);
  act(() => legend.select('A,B'));
  expect([...legend.hidden]).toEqual(['C/D', 'E']);
  act(() => legend.remove('A,B'));
  expect([...legend.hidden]).toEqual(['C/D', 'E']);
  expect(window.location.search).toContain('other=1');
  const shared = new URL(buildShareUrl());
  expect(shared.hash).toBe('#chart');
  expect(shared.searchParams.has('other')).toBe(false);
  window.history.replaceState(null, '', shared.href);
  render(<Probe />);
  expect([...legend.hidden]).toEqual(['C/D', 'E']);
  act(() => legend.select('C/D'));
  expect([...legend.hidden]).toEqual(['E']);
  act(() => legend.remove('A,B'));
  expect([...legend.hidden]).toEqual(['A,B', 'E']);
  act(() => legend.reset());
  expect(window.location.search).toBe('');
  expect(window.location.hash).toBe('#chart');
});

it('restores a metric together with the HBM legend, including on back navigation', () => {
  window.history.replaceState(null, '', '/ubx/mem-bw?u_metric=bad');
  render(<Probe />);
  expect(metric[0]).toBe('mbu');
  act(() => {
    metric[1]('latency');
    legend.remove('A,B');
  });
  const shared = new URL(buildShareUrl());
  expect(shared.searchParams.get('u_metric')).toBe('latency');
  window.history.replaceState(null, '', `/ubx/huawei/gemm${shared.search}`);
  render(<Probe />);
  expect(legend.hidden.size).toBe(0);
  window.history.replaceState(null, '', '/zh/ubx/mem-bw');
  render(<Probe />);
  expect(metric[0]).toBe('mbu');
  window.history.replaceState(null, '', `/zh${shared.pathname}${shared.search}`);
  act(() => {
    window.dispatchEvent(new PopStateEvent('popstate'));
  });
  expect(metric[0]).toBe('latency');
  expect([...legend.hidden]).toEqual(['A,B']);
  act(() => metric[1]('mbu'));
  expect(window.location.search).not.toContain('u_metric');
  expect([...legend.hidden]).toEqual(['A,B']);
});
