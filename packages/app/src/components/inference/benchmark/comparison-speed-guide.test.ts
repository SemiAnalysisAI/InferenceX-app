// @test-environment jsdom
import { expect, it } from 'bun:test';
import * as d3 from 'd3';
import type { RenderContext, ZoomContext } from '@/lib/d3-chart/D3Chart/types';
import { pillObstacles } from '../ui/line-label-layer';
import { comparisonSpeedGuide } from './comparison-speed-guide';

const plot = () => d3.select(document.createElementNS('http://www.w3.org/2000/svg', 'g'));
const bounds = [0, 300];
const xScale = d3.scaleLinear([0, 1000], bounds);
const svg = d3.select(document.createElementNS('http://www.w3.org/2000/svg', 'svg'));
const ctx = { width: 300, height: 200, xScale, layout: { svg } } as RenderContext;

it('aligns the guide with the selected speed, including after zoom, without obscuring the actual data', () => {
  const group = plot();
  group.append('path');
  const layer = comparisonSpeedGuide(400);
  const cursor = () => group.select('g.comparison-guide');
  layer.render!(group, ctx);
  expect(group.node()!.firstElementChild).toBe(cursor().node());
  expect(cursor().attr('pointer-events')).toBe('none');
  expect(cursor().attr('transform')).toBe('translate(120,0)');
  expect(cursor().select('line').attr('y2')).toBe('200');
  expect(cursor().select('text').text()).toBe('400');
  const zoom = (a: number, b: number) =>
    layer.onZoom!(group, { ...ctx, newXScale: d3.scaleLinear([a, b], bounds) } as ZoomContext);
  zoom(100, 500);
  expect(cursor().attr('transform')).toBe('translate(225,0)');
  zoom(410, 810);
  expect(cursor().empty()).toBe(true);
  zoom(200, 600);
  expect(cursor().attr('transform')).toBe('translate(150,0)');
  expect(group.selectAll('g.comparison-guide').size()).toBe(1);
});

it('clears stale speeds without removing any measurements when leaving comparison mode', () => {
  const group = plot();
  group.append('circle');
  comparisonSpeedGuide(300).render!(group, ctx);
  comparisonSpeedGuide(400).onDisplayUpdate!(group, ctx);
  expect(group.selectAll('text').size()).toBe(1);
  expect(group.select('text').text()).toBe('400');
  comparisonSpeedGuide().onDisplayUpdate!(group, ctx);
  expect(group.select('g.comparison-guide').empty()).toBe(true);
  expect(group.selectAll('circle').size()).toBe(1);
});

it('keeps hardware labels clear of the speed text through zoom, edge clamping and pan', () => {
  const group = plot();
  const layer = comparisonSpeedGuide(400);
  const obstacles = () => pillObstacles(group, '.parallelism-label');
  layer.render!(group, ctx);
  expect(obstacles()).toEqual([{ left: 102, right: 138, top: 6, bottom: 26 }]);
  const zoom = (a: number, b: number) =>
    layer.onZoom!(group, { ...ctx, newXScale: d3.scaleLinear([a, b], bounds) } as ZoomContext);
  zoom(400, 800);
  expect(obstacles()).toEqual([{ left: 0, right: 36, top: 36, bottom: 56 }]);
  zoom(0, 400);
  expect(obstacles()).toEqual([{ left: 264, right: 300, top: 36, bottom: 56 }]);
  zoom(410, 810);
  expect(obstacles()).toEqual([]);
});

it('places a replacement speed in the current zoom window without rescaling exports twice', () => {
  const group = plot();
  const source = svg.clone().property('__zoom', d3.zoomIdentity.scale(2));
  const current = { ...ctx, layout: { ...ctx.layout, svg: source } };
  const layer = comparisonSpeedGuide(400);
  layer.onDisplayUpdate!(group, current);
  expect(group.select('g.comparison-guide').attr('transform')).toBe('translate(240,0)');
  layer.render!(group, {
    ...current,
    renderedXScale: d3.scaleLinear([0, 500], bounds),
    surface: 'export',
  });
  expect(group.select('g.comparison-guide').attr('transform')).toBe('translate(240,0)');
  expect(group.select('g.comparison-guide').classed('no-export')).toBe(false);
  expect(group.selectAll('g.comparison-guide circle').empty()).toBe(true);
});
