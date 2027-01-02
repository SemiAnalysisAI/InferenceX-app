// @test-environment jsdom
import { act, createElement } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it, vi, mock } from 'bun:test';
import { settle, stubGlobal, unstubAllGlobals } from '@/test/helpers';

import { renderChartForExport } from '../export-renderer';
import { D3Chart } from './D3Chart';
import type { D3ChartProps } from './types';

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
  { key: 'd', x: 4, y: 35 },
];

let frames: FrameRequestCallback[] = [];
let container: HTMLDivElement;
let root: Root;

/** Runs the stubbed animation frames inside act, since they set React state (the zoom hint). */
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

function draw(props: D3ChartProps<Datum>) {
  act(() => root.render(createElement(D3Chart<Datum>, props)));
  flushFrames();
}

/**
 * Zooms in with a shift+wheel. Async because the zoomed axes make the zoom hint re-measure from a
 * MutationObserver, whose callback is a microtask that must also run inside act.
 */
async function zoomIn() {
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
  flushFrames();
  await settle();
}

function recordMutations(run: () => void): MutationRecord[] {
  const observer = new MutationObserver(() => {});
  observer.observe(container, { subtree: true, attributes: true, childList: true });
  run();
  const records = observer.takeRecords();
  observer.disconnect();
  return records;
}

function barChart(color: string): D3ChartProps<Datum> {
  return {
    chartId: 'zoom-restore-bars',
    data: DATA,
    height: 400,
    xScale: { type: 'band', domain: DATA.map((d) => d.key), padding: 0.2 },
    yScale: { type: 'linear', domain: [0, 50] },
    layers: [
      {
        type: 'bar',
        data: DATA,
        config: {
          getX: (d) => d.key,
          getY: (d) => d.y,
          getColor: () => color,
          getForeground: () => 'white',
        },
      },
      {
        type: 'barLabel',
        data: DATA,
        config: {
          getX: (d) => d.key,
          getY: (d) => d.y,
          getLabel: (d) => String(d.y),
          foreground: 'black',
        },
      },
    ],
    zoom: { enabled: true, axes: 'y' },
  };
}

function lineChart(
  tooltip: D3ChartProps<Datum>['tooltip'],
  rooflineKey = 'frontier',
): D3ChartProps<Datum> {
  return {
    chartId: 'zoom-restore-lines',
    data: DATA,
    height: 400,
    xScale: { type: 'linear', domain: [0, 5] },
    yScale: { type: 'linear', domain: [0, 50] },
    layers: [
      {
        type: 'point',
        data: DATA,
        config: {
          getCx: () => 0,
          getCy: () => 0,
          getX: (d) => d.x,
          getY: (d) => d.y,
          getColor: () => 'red',
        },
      },
      { type: 'roofline', rooflines: { [rooflineKey]: DATA }, config: { getColor: () => 'blue' } },
    ],
    zoom: { enabled: true, axes: 'both' },
    tooltip,
  };
}

function logChart(metric: string, domain: [number, number]): D3ChartProps<Datum> {
  return {
    ...lineChart(undefined),
    chartId: 'zoom-restore-log',
    yScale: { type: 'log', domain },
    yAxis: { tickCount: 10 },
    dataIdentity: 'rows',
    metricIdentity: metric,
  };
}

const yTickValues = (svg: Element) =>
  [...svg.querySelectorAll('.y-axis .tick')].map(
    (tick) => (tick as { __data__?: number }).__data__,
  );

const proximityTooltip = {
  rulerType: 'vertical' as const,
  proximityHover: true,
  getDataX: (d: Datum) => d.x,
  content: (d: Datum) => d.key,
};

describe('D3Chart data phase while zoomed', () => {
  it('draws zoom-owned layers at the restored zoom so the replayed transform writes nothing', async () => {
    draw(barChart('red'));
    await zoomIn();
    const zoomedBars = [...container.querySelectorAll('.bar')].map((bar) => bar.outerHTML);

    const records = recordMutations(() => draw(barChart('red')));

    expect(
      records.filter((record) => (record.target as Element).matches('.bar, .bar-label')),
    ).toHaveLength(0);
    expect([...container.querySelectorAll('.bar')].map((bar) => bar.outerHTML)).toEqual(zoomedBars);
  });

  it('zooms point positions on both axes', async () => {
    draw(lineChart(undefined));
    const point = container.querySelector('.point')!;
    const [cx, cy] = [point.getAttribute('cx'), point.getAttribute('cy')];
    await zoomIn();
    expect(point.getAttribute('cx')).not.toBe(cx);
    expect(point.getAttribute('cy')).not.toBe(cy);
  });

  it('keeps the zoomed domains when the available width and height change independently', async () => {
    const chart = lineChart(undefined);
    const domains: number[][] = [];
    const sizes: number[][] = [];
    const props: D3ChartProps<Datum> = {
      ...chart,
      zoom: { enabled: true, axes: 'both', preserveViewOnResize: true },
      onRender: ({ width, height }) => sizes.push([width, height]),
      onExportRender: ({ xScale, yScale }) => {
        domains.push([...xScale.domain(), ...yScale.domain()].map(Number));
      },
    };
    draw(props);
    await zoomIn();
    exportedPointPosition();
    const [left, right, bottom, top] = domains[0];
    expect(right - left).toBeLessThan(5);
    expect(top - bottom).toBeLessThan(50);

    draw({ ...props, margin: { top: 12, right: 400, bottom: 75, left: 40 } });
    expect(sizes.at(-1)).toEqual([360, 313]);
    exportedPointPosition();
    draw(props);
    expect(sizes.at(-1)).toEqual(sizes[0]);
    exportedPointPosition();
    expect(domains).toHaveLength(3);
    for (const domain of domains.slice(1)) {
      domain.forEach((value, i) => expect(value).toBeCloseTo(domains[0][i], 8));
    }
  });

  it('leaves roofline geometry to its zoom handler', async () => {
    draw(lineChart(undefined, 'two words'));
    const basePath = container.querySelector('.roofline-path')!.getAttribute('d');
    await zoomIn();
    draw(lineChart(undefined, 'two words'));
    expect(container.querySelector('.roofline-path')!.getAttribute('d')).toBe(basePath);
  });
});

describe('D3Chart proximity overlay', () => {
  it('keeps one overlay and stops moving raised marks once the rulers exist', () => {
    draw(lineChart(proximityTooltip));
    draw(lineChart(proximityTooltip));
    const records = recordMutations(() => draw(lineChart(proximityTooltip)));

    expect(container.querySelectorAll('.proximity-overlay')).toHaveLength(1);
    const moved = records.flatMap((record) => [...record.addedNodes]);
    expect(moved.every((node) => (node as Element).matches('.proximity-overlay'))).toBe(true);
    expect(
      container.querySelector('.zoom-group')!.lastElementChild!.matches('.proximity-overlay'),
    ).toBe(true);
  });

  it('is only created when proximity hover is requested', () => {
    draw(lineChart({ ...proximityTooltip, proximityHover: false }));
    expect(container.querySelectorAll('.proximity-overlay')).toHaveLength(0);
  });
});

function exportedPointPosition() {
  const svg = container.querySelector('svg')!;
  const clone = svg.cloneNode(true) as SVGSVGElement;
  document.body.append(clone);
  renderChartForExport(svg, clone, 1000, 500);
  const point = clone.querySelector('.point')!;
  const position = [point.getAttribute('cx'), point.getAttribute('cy')];
  clone.remove();
  return position;
}

describe('D3Chart log axis without a zoom', () => {
  it('keeps the ticks at both ends after a metric change and in the PNG', () => {
    draw(logChart('cost', [0.002, 0.9]));
    draw(logChart('tokens per dollar', [3e7, 5e8]));
    const svg = container.querySelector('svg')!;
    const live = yTickValues(svg);
    expect([live[0], live.at(-1)]).toEqual([1e7, 1e9]);

    const clone = svg.cloneNode(true) as SVGSVGElement;
    document.body.append(clone);
    renderChartForExport(svg, clone, 1000, 500);
    const exported = yTickValues(clone);
    clone.remove();
    expect([exported[0], exported.at(-1)]).toEqual([1e7, 1e9]);
  });
});

describe('D3Chart PNG export', () => {
  it('passes the zoom of the exported axes to layers that lay out labels from scratch', async () => {
    const zooms: number[] = [];
    draw({
      ...lineChart(undefined),
      onExportRender: ({ sourceZoom, xScale, yScale }) => {
        const [left, right] = xScale.domain().map(Number);
        const [bottom, top] = yScale.domain().map(Number);
        expect(sourceZoom).toBeCloseTo(5 / (right - left));
        expect(sourceZoom).toBeCloseTo(50 / (top - bottom));
        zooms.push(sourceZoom ?? 0);
      },
    });
    exportedPointPosition();
    await zoomIn();
    exportedPointPosition();
    expect(zooms).toHaveLength(2);
    expect(zooms[0]).toBe(1);
    expect(zooms[1]).toBeGreaterThan(1);
  });

  it('draws the clone at the live zoom', async () => {
    draw(lineChart(undefined));
    const [cx, cy] = exportedPointPosition();
    await zoomIn();
    const [zoomedCx, zoomedCy] = exportedPointPosition();
    expect(zoomedCx).not.toBe(cx);
    expect(zoomedCy).not.toBe(cy);
  });
});
