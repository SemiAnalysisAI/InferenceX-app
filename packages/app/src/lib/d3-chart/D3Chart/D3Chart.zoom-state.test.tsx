// @test-environment jsdom
import { act, createElement, createRef } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import * as d3 from 'd3';
import { afterEach, beforeEach, expect, it, vi, mock } from 'bun:test';
import { settle, stubGlobal, unstubAllGlobals } from '@/test/helpers';

import { isChartZoomed } from '../zoom-state';
import { D3Chart } from './D3Chart';
import type { CustomLayerConfig, D3ChartHandle, D3ChartProps } from './types';

const actual = { ...(await import('@/lib/d3-chart/dynamic-margins')) };
mock.module('@/lib/d3-chart/dynamic-margins', () => ({
  ...actual,
  measureTextWidth: (text: string, font: string) =>
    text.length * Number.parseFloat(font.split(' ')[1]) * 0.58,
}));

declare global {
  var IS_REACT_ACT_ENVIRONMENT: boolean;
}
globalThis.IS_REACT_ACT_ENVIRONMENT = true;

interface Datum {
  key: string;
  x: number;
  y: number;
}

const DATA: Datum[] = [
  { key: 'a', x: 1, y: 10 },
  { key: 'b', x: 2, y: 40 },
  { key: 'c', x: 3, y: 25 },
];

let frames: FrameRequestCallback[] = [];
let container: HTMLDivElement;
let root: Root;

function flushFrames() {
  act(() => {
    while (frames.length > 0) {
      const pending = frames;
      frames = [];
      for (const frame of pending) frame(0);
    }
  });
}

beforeEach(() => {
  frames = [];
  stubGlobal(
    'ResizeObserver',
    class {
      observe() {}
      unobserve() {}
      disconnect() {}
    },
  );
  stubGlobal('requestAnimationFrame', (frame: FrameRequestCallback) => frames.push(frame));
  stubGlobal('cancelAnimationFrame', () => {});
  vi.spyOn(HTMLElement.prototype, 'getBoundingClientRect').mockReturnValue(
    DOMRect.fromRect({ width: 800, height: 400 }),
  );
  container = document.createElement('div');
  document.body.append(container);
  root = createRoot(container);
});

afterEach(() => {
  act(() => root.unmount());
  container.remove();
  vi.restoreAllMocks();
  unstubAllGlobals();
});

/** A label layer whose every draw writes the label visibility it was built with. */
function labelLayer(visible: 'on' | 'off'): CustomLayerConfig {
  const paint = (group: d3.Selection<SVGGElement, unknown, null, undefined>) => {
    group.attr('data-labels', visible);
  };
  return {
    type: 'custom',
    key: 'labels',
    displayIdentity: visible,
    render: paint,
    onDisplayUpdate: paint,
    onZoom: paint,
  };
}

function props(
  resetEventName: string,
  metricIdentity = 'metric',
  labels: 'on' | 'off' = 'on',
): D3ChartProps<Datum> {
  return {
    chartId: 'zoom-state',
    data: DATA,
    height: 400,
    xScale: { type: 'linear', domain: [0, 5] },
    yScale: { type: 'linear', domain: [0, 50] },
    layers: [labelLayer(labels)],
    dataIdentity: 'same-points',
    metricIdentity,
    zoom: { enabled: true, axes: 'both', resetEventName },
  };
}

function draw(next: D3ChartProps<Datum>) {
  act(() => root.render(createElement(D3Chart<Datum>, next)));
  flushFrames();
}

function wheelIn() {
  const svg = container.querySelector('svg')!;
  act(() => {
    svg.dispatchEvent(
      new WheelEvent('wheel', {
        deltaY: -300,
        shiftKey: true,
        clientX: 200,
        clientY: 100,
        bubbles: true,
      }),
    );
  });
}

async function zoomIn() {
  wheelIn();
  flushFrames();
  await settle();
}

it('keeps programmatic zoom on the same axes and reset state as a gesture', async () => {
  const ref = createRef<D3ChartHandle>();
  const event = 'focus_point_reset';
  act(() => root.render(createElement(D3Chart<Datum>, { ...props(event, 'interactivity'), ref })));
  flushFrames();
  await settle();
  const scales = ref.current!.getScales();
  const transform = d3.zoomIdentity.translate(-100, -60).scale(3);
  act(() => ref.current!.zoomTo!(transform));
  expect(d3.zoomTransform(ref.current!.getSvgElement()!)).toEqual(transform);
  expect(isChartZoomed(event)).toBe(true);
  expect(ref.current!.getScales()?.xScale.domain()).toEqual(scales!.xScale.domain());
  act(() => ref.current!.zoomTo!(d3.zoomIdentity));
  expect(isChartZoomed(event)).toBe(false);
});

const drawnLabels = () =>
  container.querySelector<SVGGElement>('.zoom-group')?.dataset.labels ?? null;

it('keeps Reset zoom enabled when a zoomed chart switches to a new reset event name', async () => {
  draw(props('zoom_state_reset_a', 'interactivity'));
  await zoomIn();
  const svg = container.querySelector('svg')!;
  expect(d3.zoomTransform(svg).k).toBeGreaterThan(1);
  expect(isChartZoomed('zoom_state_reset_a')).toBe(true);

  // Same drawn points with a new metric and name, as an x-axis switch gives.
  draw(props('zoom_state_reset_b', 'e2e'));
  await settle();

  expect(d3.zoomTransform(svg).k).toBeGreaterThan(1);
  expect(isChartZoomed('zoom_state_reset_a')).toBe(false);
  expect(isChartZoomed('zoom_state_reset_b')).toBe(true);
});

it('does not mark a name zoomed from a reset transition that outlives its chart', async () => {
  const name = 'zoom_state_reset_unmounted';
  draw(props(name));
  await zoomIn();
  expect(isChartZoomed(name)).toBe(true);

  act(() => {
    window.dispatchEvent(new CustomEvent(name));
  });
  // Starts the reset transition.
  d3.timerFlush();
  act(() => root.render(null));

  await settle(5);
  // An intermediate tick of the transition, if it is still running.
  d3.timerFlush();
  expect(isChartZoomed(name)).toBe(false);
});

it('redraws zoom decorations from the display config current when the frame runs', async () => {
  draw(props('zoom_state_labels'));
  expect(drawnLabels()).toBe('on');

  wheelIn();
  expect(frames.length).toBeGreaterThan(0);

  // A label toggle commits before the zoom frame runs.
  act(() =>
    root.render(createElement(D3Chart<Datum>, props('zoom_state_labels', 'metric', 'off'))),
  );
  expect(drawnLabels()).toBe('off');

  flushFrames();
  await settle();
  expect(drawnLabels()).toBe('off');
});
