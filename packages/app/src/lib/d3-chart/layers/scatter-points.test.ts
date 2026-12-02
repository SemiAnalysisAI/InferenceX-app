// @test-environment jsdom
import * as d3 from 'd3';
import { describe, expect, it, vi } from 'bun:test';
import { stubGlobal, unstubAllGlobals } from '@/test/helpers';

import {
  applyNormalState,
  getShapeConfig,
  normalStateAttrs,
  type ShapeKey,
} from '@/lib/charts/chart-rendering';

import {
  computeTooltipPosition,
  invalidateTooltipGeometry,
  nearestPoint,
  renderScatterPoints,
  syncPointLabel,
  syncPointShape,
  updateScatterPointsForDisplay,
} from './scatter-points';

interface TestPoint {
  hwKey: string;
  precision: string;
  x: number;
  y: number;
  tp: number;
}

const POINTS: TestPoint[] = [
  { hwKey: 'h100', precision: 'fp8', x: 10, y: 100, tp: 8 },
  { hwKey: 'h100', precision: 'fp4', x: 20, y: 200, tp: 8 },
  { hwKey: 'mi300x', precision: 'fp8', x: 30, y: 300, tp: 4 },
];

function makeZoomGroup() {
  const svg = d3.create('svg:svg');
  return svg.append('g') as d3.Selection<SVGGElement, unknown, null, undefined>;
}

const xScale = d3.scaleLinear().domain([0, 100]).range([0, 800]);
const yScale = d3.scaleLinear().domain([0, 400]).range([600, 0]);

const keyFn = (d: TestPoint) => `${d.hwKey}|${d.precision}`;

describe('renderScatterPoints with getShapeKey', () => {
  it('resolves shapes through the accessor', () => {
    const group = makeZoomGroup();
    renderScatterPoints(
      group,
      POINTS,
      xScale,
      yScale,
      {
        getColor: () => '#123456',
        getShapeKey: (d) => (d.precision === 'fp8' ? 'circle' : 'square'),
      },
      keyFn,
    );

    const shapes = group.selectAll<SVGElement, TestPoint>('.visible-shape').nodes();
    expect(shapes).toHaveLength(3);
    expect(shapes.map((n) => n.tagName.toLowerCase()).toSorted()).toEqual([
      'circle',
      'circle',
      'rect',
    ]);
    const fp4Shape = group
      .selectAll<SVGGElement, TestPoint>('.dot-group')
      .filter((d) => d.precision === 'fp4')
      .select<SVGElement>('.visible-shape');
    expect(fp4Shape.attr('data-shape-key')).toBe('square');
  });

  it('swaps shape elements in place when the accessor result changes', () => {
    const group = makeZoomGroup();
    const shapeState: { fp4: ShapeKey } = { fp4: 'circle' };
    const config = {
      getColor: () => '#123456',
      getShapeKey: (d: TestPoint) => (d.precision === 'fp4' ? shapeState.fp4 : 'circle'),
    };

    renderScatterPoints(group, POINTS, xScale, yScale, config, keyFn);
    expect(
      group
        .selectAll<SVGElement, TestPoint>('.visible-shape')
        .nodes()
        .every((n) => n.tagName.toLowerCase() === 'circle'),
    ).toBe(true);

    shapeState.fp4 = 'square';
    renderScatterPoints(group, POINTS, xScale, yScale, config, keyFn);

    const dotGroups = group.selectAll<SVGGElement, TestPoint>('.dot-group');
    expect(dotGroups.size()).toBe(3);
    const fp4Shape = dotGroups
      .filter((d) => d.precision === 'fp4')
      .select<SVGElement>('.visible-shape');
    expect(fp4Shape.node()!.tagName.toLowerCase()).toBe('rect');
    expect(fp4Shape.attr('data-shape-key')).toBe('square');
  });

  it('falls back to selectedPrecisions ordering when no accessor is given', () => {
    const group = makeZoomGroup();
    renderScatterPoints(
      group,
      POINTS,
      xScale,
      yScale,
      {
        getColor: () => '#123456',
        selectedPrecisions: ['fp8', 'fp4'],
      },
      keyFn,
    );

    const byPrecision = (precision: string) =>
      group
        .selectAll<SVGGElement, TestPoint>('.dot-group')
        .filter((d) => d.precision === precision)
        .select<SVGElement>('.visible-shape')
        .attr('data-shape-key');
    expect(byPrecision('fp8')).toBe('circle');
    expect(byPrecision('fp4')).toBe('square');
  });
});

function makeDotGroup() {
  const group = makeZoomGroup();
  return group.append('g').attr('class', 'dot-group') as d3.Selection<
    SVGGElement,
    unknown,
    null,
    undefined
  >;
}

describe('syncPointShape', () => {
  it('creates the shape element when missing', () => {
    const g = makeDotGroup();
    syncPointShape(g, 'circle', '#ff0000');
    const shape = g.select<SVGElement>('.visible-shape');
    expect(shape.empty()).toBe(false);
    expect(shape.node()!.tagName.toLowerCase()).toBe('circle');
    expect(shape.attr('fill')).toBe('#ff0000');
    expect(shape.attr('data-shape-key')).toBe('circle');
  });

  it('updates fill in place when the shape type is unchanged', () => {
    const g = makeDotGroup();
    syncPointShape(g, 'circle', '#ff0000');
    const node = g.select<SVGElement>('.visible-shape').node();

    syncPointShape(g, 'circle', '#00ff00');
    const shape = g.select<SVGElement>('.visible-shape');
    expect(shape.node()).toBe(node);
    expect(shape.attr('fill')).toBe('#00ff00');
  });

  it('swaps the element when the shape type changes', () => {
    const g = makeDotGroup();
    syncPointShape(g, 'circle', '#ff0000');
    const before = g.select<SVGElement>('.visible-shape').node();

    syncPointShape(g, 'square', '#ff0000');
    const after = g.select<SVGElement>('.visible-shape');
    expect(after.node()).not.toBe(before);
    expect(after.node()!.tagName.toLowerCase()).toBe('rect');
    expect(after.attr('data-shape-key')).toBe('square');
    expect(g.selectAll('.visible-shape').size()).toBe(1);
  });
});

const rect = (width: number, height: number, left = 0, top = 0) => ({
  width,
  height,
  left,
  top,
  right: left + width,
  bottom: top + height,
  x: left,
  y: top,
  toJSON: () => ({}),
});

describe('computeTooltipPosition', () => {
  it('caches same-frame geometry and invalidates it by frame and content lifecycle', () => {
    let nextFrame: FrameRequestCallback | undefined;
    stubGlobal(
      'requestAnimationFrame',
      vi.fn((callback: FrameRequestCallback) => {
        nextFrame = callback;
        return 1;
      }),
    );

    const tooltipNode = document.createElement('div');
    const tooltipBounds = vi.fn(() => ({
      width: 100,
      height: 80,
      left: 0,
      top: 0,
      right: 100,
      bottom: 80,
      x: 0,
      y: 0,
      toJSON: () => ({}),
    }));
    Object.defineProperty(tooltipNode, 'getBoundingClientRect', { value: tooltipBounds });

    const container = document.createElement('div');
    const containerBounds = vi.fn(() => ({
      width: 800,
      height: 600,
      left: 100,
      top: 50,
      right: 900,
      bottom: 650,
      x: 100,
      y: 50,
      toJSON: () => ({}),
    }));
    const clientWidthRead = vi.fn(() => 800);
    const clientHeightRead = vi.fn(() => 600);
    Object.defineProperties(container, {
      clientWidth: { get: clientWidthRead },
      clientHeight: { get: clientHeightRead },
      getBoundingClientRect: { value: containerBounds },
    });

    const tooltip = d3.select(tooltipNode);
    computeTooltipPosition(20, 30, tooltip, container);
    tooltipNode.style.left = '120px';
    computeTooltipPosition(25, 35, tooltip, container);

    expect(containerBounds).toHaveBeenCalledTimes(1);
    expect(clientWidthRead).toHaveBeenCalledTimes(1);
    expect(clientHeightRead).toHaveBeenCalledTimes(1);
    expect(tooltipBounds).toHaveBeenCalledTimes(1);

    nextFrame!(0);
    computeTooltipPosition(30, 40, tooltip, container);
    expect(containerBounds).toHaveBeenCalledTimes(2);
    expect(tooltipBounds).toHaveBeenCalledTimes(2);

    tooltipNode.innerHTML = '<strong>updated content</strong>';
    invalidateTooltipGeometry(tooltipNode);
    computeTooltipPosition(35, 45, tooltip, container);
    expect(containerBounds).toHaveBeenCalledTimes(2);
    expect(tooltipBounds).toHaveBeenCalledTimes(3);

    tooltipNode.style.width = '200px';
    computeTooltipPosition(40, 50, tooltip, container);
    expect(tooltipBounds).toHaveBeenCalledTimes(4);
    nextFrame!(16);
    unstubAllGlobals();
  });

  it('keeps a tall pinned tooltip inside the visible viewport', () => {
    const tooltipNode = document.createElement('div');
    document.body.append(tooltipNode);
    Object.defineProperty(tooltipNode, 'getBoundingClientRect', {
      value: () => ({
        width: 300,
        height: 400,
        left: 0,
        top: 0,
        right: 300,
        bottom: 400,
        x: 0,
        y: 0,
        toJSON: () => ({}),
      }),
    });

    const container = document.createElement('div');
    Object.defineProperties(container, {
      clientWidth: { value: 800 },
      clientHeight: { value: 600 },
      getBoundingClientRect: {
        value: () => ({
          width: 800,
          height: 600,
          left: 100,
          top: 600,
          right: 900,
          bottom: 1200,
          x: 100,
          y: 600,
          toJSON: () => ({}),
        }),
      },
    });
    Object.defineProperties(document.documentElement, {
      clientWidth: { configurable: true, value: 1280 },
      clientHeight: { configurable: true, value: 720 },
    });

    expect(computeTooltipPosition(450, 100, d3.select(tooltipNode), container)).toEqual({
      left: 560,
      top: 316,
    });
  });

  it('keeps the tooltip below the sticky site header instead of underneath it', () => {
    let frame: FrameRequestCallback | undefined;
    stubGlobal(
      'requestAnimationFrame',
      vi.fn((callback: FrameRequestCallback) => {
        frame = callback;
        return 1;
      }),
    );
    const header = document.createElement('header');
    header.className = 'vt-site-header';
    Object.defineProperty(header, 'getBoundingClientRect', { value: () => rect(800, 56) });
    document.body.append(header);
    const tooltipNode = document.createElement('div');
    Object.defineProperty(tooltipNode, 'getBoundingClientRect', {
      configurable: true,
      value: () => rect(100, 300),
    });
    const container = document.createElement('div');
    Object.defineProperties(container, {
      clientWidth: { get: () => 800 },
      clientHeight: { get: () => 400 },
      getBoundingClientRect: { value: () => rect(800, 400, 0, -200) },
    });
    try {
      // The chart has scrolled 200px under the header; the tooltip would start at y=4.
      const below = computeTooltipPosition(20, 20, d3.select(tooltipNode), container);
      expect(below.top).toBe(60);
      // A tooltip taller than the space under the header keeps the plain viewport clamp.
      Object.defineProperty(tooltipNode, 'getBoundingClientRect', {
        configurable: true,
        value: () => rect(100, 760),
      });
      invalidateTooltipGeometry(tooltipNode);
      expect(computeTooltipPosition(20, 20, d3.select(tooltipNode), container).top).toBe(4);
    } finally {
      header.remove();
      frame?.(0);
      unstubAllGlobals();
    }
  });
});

function recordMutations(root: Node, run: () => void): string[] {
  const observer = new MutationObserver(() => undefined);
  observer.observe(root, { attributes: true, childList: true, characterData: true, subtree: true });
  run();
  const records = observer.takeRecords();
  observer.disconnect();
  return records.map((r) =>
    r.type === 'attributes' ? `${(r.target as Element).tagName}.${r.attributeName}` : r.type,
  );
}

function makePointGroup() {
  return makeZoomGroup().append('g').attr('class', 'dot-group').node()!;
}

const childOrder = (group: d3.Selection<SVGGElement, unknown, null, undefined>) =>
  group
    .selectAll<SVGGElement, TestPoint>('.dot-group')
    .nodes()
    .map((node) => [...node.children].map((child) => child.getAttribute('class') ?? child.tagName));

describe('syncPointLabel', () => {
  it('creates the label with its tspans', () => {
    const group = makePointGroup();
    syncPointLabel(group, 'TP8\nEP4', '#fff', false);

    const label = group.querySelector('.point-label')!;
    expect(label.getAttribute('fill')).toBe('#fff');
    expect(label.getAttribute('text-anchor')).toBe('middle');
    expect((label as SVGTextElement).style.opacity).toBe('1');
    const tspans = [...label.querySelectorAll('tspan')];
    expect(tspans.map((t) => t.textContent)).toEqual(['TP8', 'EP4']);
    expect(tspans.map((t) => t.getAttribute('dy'))).toEqual([`${-(0.8 + 1.1)}em`, '1.1em']);
  });

  it('emits no mutation records when re-synced with the same state', () => {
    const group = makePointGroup();
    syncPointLabel(group, 'TP8\nEP4', '#fff', false);

    expect(recordMutations(group, () => syncPointLabel(group, 'TP8\nEP4', '#fff', false))).toEqual(
      [],
    );
  });

  it('writes only what changed', () => {
    const group = makePointGroup();
    syncPointLabel(group, 'TP8', '#fff', false);

    expect(recordMutations(group, () => syncPointLabel(group, 'TP4', '#fff', false))).toEqual([
      'childList',
    ]);
    expect(group.querySelector('.point-label')!.textContent).toBe('TP4');
  });

  it('matches a freshly built label after its line count grows and shrinks', () => {
    const freshLabel = (text: string) => {
      const group = makePointGroup();
      syncPointLabel(group, text, '#fff', false);
      return group.querySelector('.point-label')!.outerHTML;
    };
    const group = makePointGroup();
    syncPointLabel(group, 'TP8', '#fff', false);

    for (const text of ['TP8\nEP4\nC=4', 'TP4\nEP2', 'TP2']) {
      syncPointLabel(group, text, '#fff', false);
      expect(group.querySelectorAll('.point-label')).toHaveLength(1);
      expect(group.querySelector('.point-label')!.outerHTML).toBe(freshLabel(text));
    }
  });

  it('keeps no label in the DOM while hidden', () => {
    const group = makePointGroup();
    syncPointLabel(group, 'TP8', '#fff', true);
    expect(group.querySelector('.point-label')).toBeNull();

    syncPointLabel(group, 'TP8', '#fff', false);
    syncPointLabel(group, 'TP8', '#fff', true);
    expect(group.querySelector('.point-label')).toBeNull();
  });

  it('builds a late label in the stacking slot it would have had if built with its point', () => {
    const shapes: { fp8: ShapeKey } = { fp8: 'circle' };
    const config = (hideLabels: boolean) => ({
      getColor: () => '#123456',
      getShapeKey: (d: TestPoint) => (d.precision === 'fp8' ? shapes.fp8 : 'circle'),
      getLabelText: (d: TestPoint) => `TP${d.tp}`,
      foreground: '#fff',
      hideLabels,
    });
    const eager = makeZoomGroup();
    const late = makeZoomGroup();
    renderScatterPoints(eager, POINTS, xScale, yScale, config(false), keyFn);
    renderScatterPoints(late, POINTS, xScale, yScale, config(true), keyFn);
    for (const group of [eager, late]) {
      group
        .selectAll<SVGGElement, TestPoint>('.dot-group')
        .filter((d) => d.hwKey === 'mi300x')
        .append('circle')
        .attr('class', 'offload-halo');
    }
    shapes.fp8 = 'square';
    renderScatterPoints(eager, POINTS, xScale, yScale, config(false), keyFn);
    renderScatterPoints(late, POINTS, xScale, yScale, config(true), keyFn);
    renderScatterPoints(late, POINTS, xScale, yScale, config(false), keyFn);

    expect(childOrder(late)).toEqual(childOrder(eager));
    expect(childOrder(late)[0]).toEqual(['circle', 'point-label', 'visible-shape']);
  });
});

describe('updateScatterPointsForDisplay', () => {
  const config = {
    getColor: (d: TestPoint) => (d.hwKey === 'h100' ? 'green' : 'red'),
    getOpacity: (d: TestPoint) => (d.hwKey === 'h100' ? 1 : 0.2),
    getPointerEvents: (d: TestPoint) => (d.hwKey === 'h100' ? 'auto' : 'none'),
    getLabelText: (d: TestPoint) => `TP${d.tp}`,
    foreground: '#fff',
  };

  it('emits no mutation records when the display state is unchanged', () => {
    const group = makeZoomGroup();
    renderScatterPoints(group, POINTS, xScale, yScale, config, keyFn);
    updateScatterPointsForDisplay(group, config);

    expect(
      recordMutations(group.node()!, () => updateScatterPointsForDisplay(group, config)),
    ).toEqual([]);
  });

  it('still applies a changed display state', () => {
    const group = makeZoomGroup();
    renderScatterPoints(group, POINTS, xScale, yScale, config, keyFn);
    updateScatterPointsForDisplay(group, config);

    updateScatterPointsForDisplay(group, {
      ...config,
      getOpacity: () => 0.2,
      getColor: () => 'blue',
      hideLabels: true,
    });

    const points = group.selectAll<SVGGElement, TestPoint>('.dot-group').nodes();
    expect(points.map((p) => p.style.opacity)).toEqual(['0.2', '0.2', '0.2']);
    expect(points.map((p) => p.querySelector('.visible-shape')!.getAttribute('fill'))).toEqual([
      'blue',
      'blue',
      'blue',
    ]);
    expect(points.map((p) => p.querySelector('.point-label'))).toEqual([null, null, null]);
  });
});

describe('normalStateAttrs', () => {
  it.each(['circle', 'square', 'triangle', 'diamond'] as ShapeKey[])(
    'matches what applyNormalState writes for %s',
    (shapeKey) => {
      const element = document.createElementNS(
        'http://www.w3.org/2000/svg',
        getShapeConfig(shapeKey).type,
      ) as SVGCircleElement | SVGRectElement | SVGPathElement;
      applyNormalState(d3.select(element), shapeKey);
      const written = [...element.attributes].map((a) => [a.name, a.value]);
      expect(normalStateAttrs(shapeKey)).toEqual(written);
    },
  );
});

describe('nearestPoint', () => {
  // Two points 4 px apart, the second drawn on top, and a third far away.
  const centres = [{ x: 100, y: 50 }, { x: 104, y: 50 }, null, { x: 300, y: 50 }];

  it('gives the pointer to the nearest centre, not the point drawn last', () => {
    expect(nearestPoint(centres, 100, 50)).toBe(0);
    expect(nearestPoint(centres, 103, 50)).toBe(1);
  });

  it('gives a tie to the point drawn on top, and nothing beyond the hit radius', () => {
    expect(nearestPoint(centres, 102, 50)).toBe(1);
    expect(nearestPoint(centres, 100, 63)).toBe(-1);
  });
});
