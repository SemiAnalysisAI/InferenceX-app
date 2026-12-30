// @test-environment jsdom
import * as d3 from 'd3';
import { afterEach, beforeEach, describe, expect, it } from 'bun:test';

import {
  fitPillSegments,
  parallelismLabelBoxes,
  pillTextWidth,
  pillShiftIntoBounds,
  pillWidthBudget,
  placeGradientLabels,
  rectsStrictlyOverlap,
  renderLineLabels,
  updateRenderedLineLabels,
  verticalShiftIntoBounds,
  wrapDateLabel,
  type LineLabelPlacement,
  type RectBounds,
} from './line-label-layer';

const SVG_NS = 'http://www.w3.org/2000/svg';
const PLOT = { width: 400, height: 300 };
const CLIP_ID = 'clip-test-chart';

const CHAR_WIDTH = 6;
const TEXT_HEIGHT = 12;

function renderChart(clip = true, plot = PLOT) {
  const svg = document.createElementNS(SVG_NS, 'svg');
  const defs = document.createElementNS(SVG_NS, 'defs');
  svg.append(defs);
  if (clip) {
    const clipPath = document.createElementNS(SVG_NS, 'clipPath');
    clipPath.setAttribute('id', CLIP_ID);
    const rect = document.createElementNS(SVG_NS, 'rect');
    rect.setAttribute('width', String(plot.width));
    rect.setAttribute('height', String(plot.height));
    clipPath.append(rect);
    defs.append(clipPath);
  }
  const root = document.createElementNS(SVG_NS, 'g');
  root.setAttribute('class', 'chart-root');
  svg.append(root);
  const zoomGroupEl = document.createElementNS(SVG_NS, 'g');
  zoomGroupEl.setAttribute('class', 'zoom-group');
  if (clip) zoomGroupEl.setAttribute('clip-path', `url(#${CLIP_ID})`);
  root.append(zoomGroupEl);
  return { svg, zoomGroup: d3.select(zoomGroupEl) };
}

const placement = (
  key: string,
  x: number,
  y: number,
  label = key,
  visible = true,
): LineLabelPlacement => ({
  key,
  seriesId: key,
  label,
  color: '#0f0',
  x,
  y,
  visible,
});

function pillBox(zoomGroup: d3.Selection<SVGGElement, unknown, null, undefined>, key: string) {
  const node = zoomGroup.select<SVGGElement>(`.line-label[data-line-key="${key}"]`).node()!;
  const match = /translate\((?<tx>[^,]+),(?<ty>[^)]+)\)/u.exec(
    node.getAttribute('transform') ?? '',
  );
  const tx = Number(match!.groups!.tx);
  const ty = Number(match!.groups!.ty);
  const bg = node.querySelector('.ll-bg')!;
  const x = Number(bg.getAttribute('x'));
  const y = Number(bg.getAttribute('y'));
  const width = Number(bg.getAttribute('width'));
  const height = Number(bg.getAttribute('height'));
  return { left: tx + x, top: ty + y, right: tx + x + width, bottom: ty + y + height, tx, ty };
}

const overlaps = (a: RectBounds, b: RectBounds) => rectsStrictlyOverlap(a, b);

function addParallelismChip(
  zoomGroup: d3.Selection<SVGGElement, unknown, null, undefined>,
  x: number,
  y: number,
  width = 40,
  height = 16,
) {
  const chip = zoomGroup
    .append('g')
    .attr('class', 'parallelism-label')
    .attr('transform', `translate(${x},${y})`);
  chip
    .append('rect')
    .attr('class', 'pl-bg')
    .attr('x', -width / 2)
    .attr('y', -height / 2)
    .attr('width', width)
    .attr('height', height);
  return { left: x - width / 2, right: x + width / 2, top: y - height / 2, bottom: y + height / 2 };
}

const expectInsidePlot = (box: ReturnType<typeof pillBox>) => {
  expect(box.left).toBeGreaterThanOrEqual(0);
  expect(box.top).toBeGreaterThanOrEqual(0);
  expect(box.right).toBeLessThanOrEqual(PLOT.width);
  expect(box.bottom).toBeLessThanOrEqual(PLOT.height);
};

let originalGetBBox: PropertyDescriptor | undefined;
beforeEach(() => {
  originalGetBBox = Object.getOwnPropertyDescriptor(SVGElement.prototype, 'getBBox');
  Object.defineProperty(SVGElement.prototype, 'getBBox', {
    configurable: true,
    value(this: SVGElement) {
      const x = Number(this.getAttribute('x') ?? 0);
      const width = (this.textContent ?? '').length * CHAR_WIDTH;
      return new DOMRect(x, -TEXT_HEIGHT / 2, width, TEXT_HEIGHT);
    },
  });
});
afterEach(() => {
  if (originalGetBBox) Object.defineProperty(SVGElement.prototype, 'getBBox', originalGetBBox);
  else delete (SVGElement.prototype as { getBBox?: unknown }).getBBox;
});

describe('pill bounding box primitives', () => {
  const bounds = { left: 0, top: 0, right: 400, bottom: 300 };

  it('needs no vertical shift when the rect already sits inside the plot', () => {
    expect(verticalShiftIntoBounds({ left: 0, right: 10, top: 40, bottom: 60 }, bounds)).toBe(0);
  });

  it('slides a rect that spills past the top edge back down', () => {
    expect(verticalShiftIntoBounds({ left: 0, right: 10, top: -8, bottom: 12 }, bounds)).toBe(8);
  });

  it('slides a rect that spills past the bottom edge back up', () => {
    expect(verticalShiftIntoBounds({ left: 0, right: 10, top: 290, bottom: 310 }, bounds)).toBe(
      -10,
    );
  });

  it('gives up on a rect taller than the plot', () => {
    expect(verticalShiftIntoBounds({ left: 0, right: 10, top: 0, bottom: 301 }, bounds)).toBeNull();
  });

  it('pins an oversized pill to the plot origin instead of leaving it half clipped', () => {
    expect(pillShiftIntoBounds({ left: 20, right: 520, top: 30, bottom: 50 }, bounds)).toEqual({
      x: -20,
      y: 0,
    });
  });

  it('does not count a shared edge as an overlap', () => {
    const upper = { left: 0, right: 80, top: 0, bottom: 18 };
    expect(rectsStrictlyOverlap(upper, { left: 0, right: 80, top: 18, bottom: 36 })).toBe(false);
    expect(rectsStrictlyOverlap(upper, { left: 0, right: 80, top: 17, bottom: 35 })).toBe(true);
  });
});

describe('clamped pills do not stack on their neighbours', () => {
  it('uses nearby rows when a dense cluster fills both mirrored positions', () => {
    const { zoomGroup } = renderChart();
    renderLineLabels(
      zoomGroup,
      ['a', 'b', 'c', 'd', 'e'].map((key) => placement(key, 200, 150, 'MI355X (SGLang)')),
      { seriesAttribute: 'data-hw-key' },
    );
    const boxes = ['a', 'b', 'c', 'd', 'e'].map((key) => pillBox(zoomGroup, key));
    for (const [index, box] of boxes.entries()) {
      expectInsidePlot(box);
      for (const other of boxes.slice(index + 1)) expect(overlaps(box, other)).toBe(false);
    }
  });

  it('hides lower-priority pills that still collide after every nudge', () => {
    const { zoomGroup } = renderChart();
    const keys = Array.from({ length: 80 }, (_, index) => `s${index}`);
    renderLineLabels(
      zoomGroup,
      keys.map((key) => placement(key, 200, 150, 'MI355X (SGLang)')),
      { seriesAttribute: 'data-hw-key' },
    );
    const nodes = keys.map((key) =>
      zoomGroup.select<SVGGElement>(`.line-label[data-line-key="${key}"]`).node()!,
    );
    const shown = keys.filter((_, index) => nodes[index].style.opacity !== '0');
    expect(shown.length).toBeLessThan(keys.length);
    expect(nodes[0].style.opacity).not.toBe('0');
    expect(nodes.at(-1)!.dataset.visible).toBe('0');
    const boxes = shown.map((key) => pillBox(zoomGroup, key));
    for (const [index, box] of boxes.entries()) {
      for (const other of boxes.slice(index + 1)) expect(overlaps(box, other)).toBe(false);
    }
  });

  it('keeps only the top few pills on a narrow plot and all of them on a wider one', () => {
    const labels = ['a', 'b', 'c', 'd', 'e'].map((key, index) =>
      placement(key, 20, 20 + index * 70, 'B200'),
    );
    const visibleKeys = (plot: { width: number; height: number }) => {
      const { zoomGroup } = renderChart(true, plot);
      renderLineLabels(zoomGroup, labels, { seriesAttribute: 'data-hw-key' });
      return zoomGroup
        .selectAll<SVGGElement, unknown>('.line-label')
        .nodes()
        .filter((node) => node.style.opacity !== '0')
        .map((node) => node.dataset.lineKey);
    };
    expect(visibleKeys({ width: 280, height: 400 })).toEqual(['a', 'b', 'c']);
    expect(visibleKeys({ width: 400, height: 400 })).toEqual(['a', 'b', 'c', 'd', 'e']);
  });

  it('renders larger text and measures its pill before clamping on render and zoom', () => {
    Object.defineProperty(SVGElement.prototype, 'getBBox', {
      configurable: true,
      value(this: SVGElement) {
        const fontSize = Number.parseFloat(this.getAttribute('font-size') ?? '0');
        return new DOMRect(
          0,
          -fontSize / 2,
          (this.textContent ?? '').length * fontSize * 0.6,
          fontSize,
        );
      },
    });
    const { zoomGroup } = renderChart();
    const label = placement('gpu', 395, 4, 'MI355X');
    renderLineLabels(zoomGroup, [label], { seriesAttribute: 'data-hw-key' });

    expect(zoomGroup.select('.ll-text').attr('font-size')).toBe('13px');
    expect(Number(zoomGroup.select('.ll-bg').attr('height'))).toBe(19);
    expect(Number(zoomGroup.select('.ll-bg').attr('width'))).toBeCloseTo(56.8);
    expectInsidePlot(pillBox(zoomGroup, 'gpu'));

    updateRenderedLineLabels(zoomGroup, [{ ...label, x: 398, y: 298 }]);
    expect(zoomGroup.select('.ll-text').attr('font-size')).toBe('13px');
    expectInsidePlot(pillBox(zoomGroup, 'gpu'));
  });

  it('flips a pill below its anchor when the neighbour above was slid down onto it', () => {
    const { zoomGroup } = renderChart();
    renderLineLabels(
      zoomGroup,
      [placement('top', 200, 4, 'GB200 (Dynamo)'), placement('next', 210, 30, 'B300 (vLLM)')],
      { seriesAttribute: 'data-hw-key' },
    );

    const top = pillBox(zoomGroup, 'top');
    const next = pillBox(zoomGroup, 'next');
    expect(top.top).toBe(0);
    expect(overlaps(top, next)).toBe(false);
    expect(next.tx).toBe(218);
    expect(next.top).toBeGreaterThan(30);
    expectInsidePlot(top);
    expectInsidePlot(next);
  });

  it('moves a pill to the other side of its anchor when the row above and below are taken', () => {
    const { zoomGroup } = renderChart();
    renderLineLabels(
      zoomGroup,
      [
        placement('a', 300, 4, 'GB200 (Dynamo)'),
        placement('b', 310, 30, 'B300 (vLLM)'),
        placement('c', 320, 56, 'MI355X (SGLang)'),
      ],
      { seriesAttribute: 'data-hw-key' },
    );

    const boxes = ['a', 'b', 'c'].map((key) => pillBox(zoomGroup, key));
    for (const box of boxes) expectInsidePlot(box);
    expect(overlaps(boxes[0], boxes[1])).toBe(false);
    expect(overlaps(boxes[1], boxes[2])).toBe(false);
    expect(overlaps(boxes[0], boxes[2])).toBe(false);
  });

  it('keeps pills off a parallelism chip that the clamp would slide them onto', () => {
    const { zoomGroup } = renderChart();
    const chip = addParallelismChip(zoomGroup, 240, 12);
    renderLineLabels(zoomGroup, [placement('top', 200, 4, 'GB200 (Dynamo)')], {
      seriesAttribute: 'data-hw-key',
    });

    const top = pillBox(zoomGroup, 'top');
    expect(overlaps(top, chip)).toBe(false);
    expectInsidePlot(top);
  });

  it('resolves the same stacking on the zoom path', () => {
    const { zoomGroup } = renderChart();
    renderLineLabels(
      zoomGroup,
      [placement('top', 200, 150, 'GB200 (Dynamo)'), placement('next', 210, 176, 'B300 (vLLM)')],
      { seriesAttribute: 'data-hw-key' },
    );
    updateRenderedLineLabels(zoomGroup, [
      placement('top', 200, 4, 'GB200 (Dynamo)'),
      placement('next', 210, 30, 'B300 (vLLM)'),
    ]);

    const top = pillBox(zoomGroup, 'top');
    const next = pillBox(zoomGroup, 'next');
    expect(top.top).toBe(0);
    expect(overlaps(top, next)).toBe(false);
    expectInsidePlot(top);
    expectInsidePlot(next);
  });

  it('leaves a hidden pill out of the collision pass', () => {
    const { zoomGroup } = renderChart();
    renderLineLabels(
      zoomGroup,
      [
        placement('top', 200, 4, 'GB200 (Dynamo)', false),
        placement('next', 210, 30, 'B300 (vLLM)'),
      ],
      { seriesAttribute: 'data-hw-key' },
    );

    const next = pillBox(zoomGroup, 'next');
    expect(next.tx).toBe(218);
    expect(next.ty).toBe(16);
  });

  it('draws a series-coloured leader only for a pill moved away from its anchor', () => {
    const { zoomGroup } = renderChart();
    const keys = ['a', 'b', 'c', 'd', 'e'];
    renderLineLabels(
      zoomGroup,
      keys.map((key) => placement(key, 200, 150, 'B300 (vLLM)')),
      { seriesAttribute: 'data-hw-key' },
    );

    const leader = (key: string) =>
      zoomGroup.select<SVGLineElement>(`.line-label[data-line-key="${key}"] .ll-leader`);
    for (const key of keys.slice(0, 4)) expect(leader(key).attr('display')).toBe('none');
    const moved = leader('e');
    expect(moved.attr('display')).toBeNull();
    expect(moved.attr('stroke')).toBe('#0f0');
    const box = pillBox(zoomGroup, 'e');
    expect(box.tx + Number(moved.attr('x1'))).toBe(200);
    expect(box.ty + Number(moved.attr('y1'))).toBe(150);
    const endX = box.tx + Number(moved.attr('x2'));
    const endY = box.ty + Number(moved.attr('y2'));
    expect(endX).toBeGreaterThanOrEqual(box.left);
    expect(endX).toBeLessThanOrEqual(box.right);
    expect([box.top, box.bottom]).toContain(endY);

    updateRenderedLineLabels(zoomGroup, [placement('e', 200, 150, 'B300 (vLLM)')]);
    expect(leader('e').attr('display')).toBe('none');
  });
});

describe('line-label pills stay inside the plot bounding box', () => {
  it('leaves a pill with room at its anchor offset', () => {
    const { zoomGroup } = renderChart();
    renderLineLabels(zoomGroup, [placement('mi355x', 200, 150, 'MI355X (SGLang)')], {
      seriesAttribute: 'data-hw-key',
    });

    const box = pillBox(zoomGroup, 'mi355x');
    expect(box.tx).toBe(208);
    expect(box.ty).toBe(136);
    expectInsidePlot(box);
  });

  it('slides a pill anchored on the last point of a line back from the right edge', () => {
    const { zoomGroup } = renderChart();
    renderLineLabels(zoomGroup, [placement('b300', 390, 150, 'B300 (vLLM)')], {
      seriesAttribute: 'data-hw-key',
    });

    const box = pillBox(zoomGroup, 'b300');
    expect(box.right).toBe(PLOT.width);
    expect(box.tx).toBeLessThan(398);
    expectInsidePlot(box);
  });

  it('slides a pill anchored near the top of the plot back down', () => {
    const { zoomGroup } = renderChart();
    renderLineLabels(zoomGroup, [placement('gb200', 200, 4, 'GB200 (Dynamo)')], {
      seriesAttribute: 'data-hw-key',
    });

    const box = pillBox(zoomGroup, 'gb200');
    expect(box.top).toBe(0);
    expectInsidePlot(box);
  });

  it('accounts for the vendor icon chip when sizing the pill against the edge', () => {
    const { zoomGroup } = renderChart();
    renderLineLabels(zoomGroup, [placement('b300', 390, 150, 'B300 (vLLM)')], {
      seriesAttribute: 'data-hw-key',
      iconFor: () => ({ href: 'nvidia.svg', width: 14, height: 10 }),
    });

    const box = pillBox(zoomGroup, 'b300');
    expect(box.right).toBe(PLOT.width);
    expectInsidePlot(box);
  });

  it('keeps a pill inside the plot while a zoom drags its anchor past the edge', () => {
    const { zoomGroup } = renderChart();
    renderLineLabels(zoomGroup, [placement('b300', 200, 150, 'B300 (vLLM)')], {
      seriesAttribute: 'data-hw-key',
    });
    updateRenderedLineLabels(zoomGroup, [placement('b300', 395, 310, 'B300 (vLLM)')]);

    const box = pillBox(zoomGroup, 'b300');
    expect(box.right).toBe(PLOT.width);
    expect(box.bottom).toBe(PLOT.height);
    expectInsidePlot(box);
  });

  it('uses the anchor offset unchanged when the chart clips nothing', () => {
    const { zoomGroup } = renderChart(false);
    renderLineLabels(zoomGroup, [placement('b300', 390, 150, 'B300 (vLLM)')], {
      seriesAttribute: 'data-hw-key',
    });

    const box = pillBox(zoomGroup, 'b300');
    expect(box.tx).toBe(398);
    expect(box.ty).toBe(136);
  });

  it('honours an explicit bounds override', () => {
    const { zoomGroup } = renderChart();
    renderLineLabels(zoomGroup, [placement('b300', 190, 150, 'B300 (vLLM)')], {
      seriesAttribute: 'data-hw-key',
      bounds: { left: 0, top: 0, right: 200, bottom: 300 },
    });

    expect(pillBox(zoomGroup, 'b300').right).toBe(200);
  });
});

const stripes = (top: number, bottom: number) =>
  Array.from({ length: Math.floor((bottom - top) / 10) + 1 }, (_, index) => ({
    key: `stripe-${index}`,
    points: [
      { x: 0, y: top + index * 10 },
      { x: 400, y: top + index * 10 },
    ],
  }));

const split = (y: number) => [
  {
    key: `left-${y}`,
    points: [
      { x: 0, y },
      { x: 195, y },
    ],
  },
  {
    key: `right-${y}`,
    points: [
      { x: 205, y },
      { x: 400, y },
    ],
  },
];

describe('pills keep clear of other series', () => {
  const crossing = {
    key: 'other',
    points: [
      { x: 0, y: 136 },
      { x: 400, y: 136 },
    ],
  };

  it('moves off a line that its default slot would cover', () => {
    const { zoomGroup } = renderChart();
    renderLineLabels(zoomGroup, [placement('b300', 200, 150, 'B300')], {
      seriesAttribute: 'data-hw-key',
      occluders: [crossing],
    });

    const box = pillBox(zoomGroup, 'b300');
    expect(box.ty).toBe(164);
    expect(box.top).toBeGreaterThan(136);
  });

  it('ignores its own series line', () => {
    const { zoomGroup } = renderChart();
    renderLineLabels(zoomGroup, [placement('b300', 200, 150, 'B300')], {
      seriesAttribute: 'data-hw-key',
      occluders: [{ ...crossing, key: 'b300' }],
    });

    expect(pillBox(zoomGroup, 'b300').ty).toBe(136);
  });

  it('fits a caption across its own steep curve while keeping another precision clear', () => {
    const { zoomGroup } = renderChart(true, { width: 240, height: 300 });
    const curveKey = 'b300_fp4';
    const points = [
      { x: 118, y: 298 },
      { x: 120, y: 150 },
      { x: 122, y: 2 },
    ];
    addParallelismChip(zoomGroup, 120, 150, 140);
    const caption = zoomGroup.select('.parallelism-label').datum({
      ...placement(`${curveKey}-1`, 120, 150),
      curveKey,
      precision: 'fp4',
      points: [points[1]],
    });
    placeGradientLabels(zoomGroup, Number, Number, {
      obstacles: [{ left: 113, right: 127, top: 143, bottom: 157 }],
      occluders: [
        { key: curveKey, points },
        {
          key: 'b300_fp8',
          points: [
            { x: 10, y: 292 },
            { x: 216, y: 181 },
            { x: 236, y: 180 },
          ],
        },
      ],
    });
    expect(caption.style('opacity')).toBe('1');
    // The FP8 spline passes through (180, 188) below the FP4 point.
    expect(parallelismLabelBoxes(zoomGroup.node())[0].y).toBeLessThan(150);
  });

  it('re-places on zoom with the projected lines', () => {
    const { zoomGroup } = renderChart();
    renderLineLabels(zoomGroup, [placement('b300', 200, 150, 'B300')], {
      seriesAttribute: 'data-hw-key',
    });
    updateRenderedLineLabels(zoomGroup, [placement('b300', 200, 150, 'B300')], {
      occluders: [crossing],
    });

    expect(pillBox(zoomGroup, 'b300').ty).toBe(164);
  });

  it('moves nearby with a faint leader that passes between other series', () => {
    const { zoomGroup } = renderChart();
    renderLineLabels(zoomGroup, [placement('b300', 200, 150, 'B300')], {
      seriesAttribute: 'data-hw-key',
      occluders: [...split(136), ...split(164)],
    });

    const box = pillBox(zoomGroup, 'b300');
    expect(box.bottom).toBeLessThan(136);
    const leader = zoomGroup.select<SVGLineElement>('.line-label .ll-leader');
    expect(leader.attr('display')).toBeNull();
    expect(leader.attr('stroke-width')).toBe('1');
    expect(leader.attr('stroke-opacity')).toBe('0.8');
    const length = Math.hypot(
      Number(leader.attr('x2')) - Number(leader.attr('x1')),
      Number(leader.attr('y2')) - Number(leader.attr('y1')),
    );
    expect(length).toBeLessThanOrEqual(40);
  });

  it('hides a pill instead of moving it beyond the leader cap', () => {
    const { zoomGroup } = renderChart();
    renderLineLabels(zoomGroup, [placement('b300', 200, 150, 'B300')], {
      seriesAttribute: 'data-hw-key',
      occluders: stripes(60, 240),
    });

    const node = zoomGroup.select<SVGGElement>('.line-label').node()!;
    expect(node.style.opacity).toBe('0');
    expect(node.dataset.visible).toBe('0');
  });

  it('hides a pill whose only nearby slots need a leader across another series', () => {
    const { zoomGroup } = renderChart();
    renderLineLabels(zoomGroup, [placement('b300', 200, 150, 'B300')], {
      seriesAttribute: 'data-hw-key',
      occluders: stripes(140, 160),
    });

    expect(zoomGroup.select<SVGGElement>('.line-label').node()!.style.opacity).toBe('0');
  });

  it('moves to another point on its own line when the anchor has no clear slot', () => {
    const { zoomGroup } = renderChart();
    const own = {
      key: 'b300',
      points: [
        { x: 200, y: 150 },
        { x: 200, y: 50 },
      ],
    };
    renderLineLabels(zoomGroup, [placement('b300', 200, 150, 'B300')], {
      seriesAttribute: 'data-hw-key',
      occluders: [own, ...stripes(100, 200)],
    });

    const box = pillBox(zoomGroup, 'b300');
    expect(zoomGroup.select<SVGGElement>('.line-label').node()!.style.opacity).not.toBe('0');
    expect(box.bottom).toBeLessThan(100);
    expect(box.tx).toBe(208);
    expect(box.ty).toBe(36);
  });

  it('hides a pill when every slot covers another series', () => {
    const { zoomGroup } = renderChart();
    renderLineLabels(zoomGroup, [placement('b300', 200, 150, 'B300')], {
      seriesAttribute: 'data-hw-key',
      occluders: stripes(0, 300),
    });

    const node = zoomGroup.select<SVGGElement>('.line-label').node()!;
    expect(node.style.opacity).toBe('0');
    expect(node.dataset.visible).toBe('0');
  });
});

const curves = (count: number) =>
  Array.from({ length: count }, (_, index) =>
    placement(`hw${index}`, 30 + index * 30, 150, `HW${index}`),
  );

const neighbours = (shift: number) => [
  {
    key: 'A',
    points: [
      { x: 60 - shift, y: 60 },
      { x: 260 - shift, y: 150 },
    ],
  },
  {
    key: 'B',
    points: [
      { x: 262 - shift, y: 158 },
      { x: 390 - shift, y: 290 },
    ],
  },
];

/** A curve straight down the plot. */
const wall = (x: number) => ({
  key: 'C',
  points: [
    { x, y: 0 },
    { x, y: 120 },
  ],
});

const stacked = (firstY: number) =>
  [firstY, 90, 180, 270].map((y, index) => ({
    key: 'abcd'[index],
    points: [
      { x: 20, y },
      { x: 200, y },
    ],
  }));

const firstPoints = (lines: ReturnType<typeof neighbours>) =>
  lines.map(({ key, points }) => placement(key, points[0].x, points[0].y));

/** How far a pill is from a curve of straight pieces. */
const gapTo = (box: RectBounds, points: readonly { x: number; y: number }[]) =>
  Math.min(
    ...points.slice(1).flatMap((to, index) =>
      Array.from({ length: 501 }, (_, step) => {
        const x = points[index].x + ((to.x - points[index].x) * step) / 500;
        const y = points[index].y + ((to.y - points[index].y) * step) / 500;
        return Math.hypot(
          Math.max(box.left - x, 0, x - box.right),
          Math.max(box.top - y, 0, y - box.bottom),
        );
      }),
    ),
  );

describe('labelEverySeries names every curve', () => {
  it('shows a pill for each of many crowded curves, inside the plot', () => {
    const labels = curves(10);
    const { zoomGroup } = renderChart();
    renderLineLabels(zoomGroup, labels, {
      seriesAttribute: 'data-hw-key',
      occluders: stripes(0, 300),
      labelEverySeries: true,
    });

    const nodes = zoomGroup.selectAll<SVGGElement, unknown>('.line-label').nodes();
    expect(nodes).toHaveLength(10);
    for (const node of nodes) {
      expect(node.style.opacity).not.toBe('0');
      expect(Object.hasOwn(node.dataset, 'placementHidden')).toBe(false);
    }
    for (const { key } of labels) expectInsidePlot(pillBox(zoomGroup, key));
  });

  it('keeps every pill after a zoom update', () => {
    const labels = curves(10);
    const { zoomGroup } = renderChart();
    const options = {
      seriesAttribute: 'data-hw-key',
      occluders: stripes(0, 300),
      labelEverySeries: true,
    };
    renderLineLabels(zoomGroup, labels, options);
    updateRenderedLineLabels(zoomGroup, labels, options);
    const hidden = zoomGroup
      .selectAll<SVGGElement, unknown>('.line-label')
      .nodes()
      .filter((node) => node.style.opacity === '0');
    expect(hidden).toHaveLength(0);
  });

  describe('with no room beside a short curve', () => {
    const plot = { width: 950, height: 516 };
    const lines = [
      {
        key: 'B200 (Dynamo SGLang)',
        points: [
          { x: 90, y: 507 },
          { x: 240, y: 432 },
        ],
      },
      {
        key: 'H100 (vLLM)',
        points: [
          { x: 120, y: 509 },
          { x: 156, y: 508 },
        ],
      },
      {
        key: 'MI325X (vLLM)',
        points: [
          { x: 166, y: 503 },
          { x: 575, y: 489 },
        ],
      },
    ];
    const labelsOf = (drawn: typeof lines) =>
      drawn.map(({ key, points }) => placement(key, points[1].x, points[1].y));
    const options = { seriesAttribute: 'data-hw-key', labelEverySeries: true };

    it('moves the pill away without letting it name another curve', () => {
      const { zoomGroup } = renderChart(true, plot);
      renderLineLabels(zoomGroup, labelsOf(lines), { ...options, occluders: lines });
      const gaps = lines.map(({ key, points }) => {
        const box = pillBox(zoomGroup, key);
        const others = lines.filter((line) => line.key !== key);
        return {
          key,
          own: gapTo(box, points),
          other: Math.min(...others.map((line) => gapTo(box, line.points))),
        };
      });
      const moved = gaps.filter(({ own }) => own > 25);
      expect(moved.map(({ key }) => key)).toEqual(['H100 (vLLM)']);
      expect(moved[0].other).toBeGreaterThanOrEqual(24);
    });

    it('keeps the moved pill where it is through a small zoom step', () => {
      const { zoomGroup } = renderChart(true, plot);
      renderLineLabels(zoomGroup, labelsOf(lines), { ...options, occluders: lines });
      const before = pillBox(zoomGroup, 'H100 (vLLM)');
      const zoomed = lines.map(({ key, points }) => ({
        key,
        points: points.map(({ x, y }) => ({ x: x * 1.03 - 9, y: y * 1.03 - 15 })),
      }));
      updateRenderedLineLabels(zoomGroup, labelsOf(zoomed), { ...options, occluders: zoomed });
      expect(pillBox(zoomGroup, 'H100 (vLLM)')).toEqual(before);
    });
  });

  it('keeps a pill in place when its point leaves the plot', () => {
    const options = { seriesAttribute: 'data-hw-key', labelEverySeries: true };
    const { zoomGroup } = renderChart();
    const lines = neighbours(0);
    renderLineLabels(zoomGroup, firstPoints(lines), { ...options, occluders: lines });
    const before = pillBox(zoomGroup, 'A');
    const panned = neighbours(80);
    const labels = firstPoints(panned).map((label) => ({ ...label, color: '' }));
    updateRenderedLineLabels(zoomGroup, labels, { ...options, occluders: panned });
    const after = pillBox(zoomGroup, 'A');
    expect(after).toEqual(before);
    const leader = zoomGroup.select<SVGLineElement>('.line-label[data-line-key="A"] .ll-leader');
    expect(leader.attr('display')).toBeNull();
    expect(leader.attr('stroke')).toBe('#0f0');
    expect(after.tx + Number(leader.attr('x1'))).toBe(180);
    expect(after.ty + Number(leader.attr('y1'))).toBe(150);
  });

  it('leaves a pill alone when another one needs a new spot beside it', () => {
    const options = { seriesAttribute: 'data-hw-key', labelEverySeries: true };
    const { zoomGroup } = renderChart();
    const lines = [...neighbours(0), wall(150)];
    renderLineLabels(zoomGroup, firstPoints(lines), { ...options, occluders: lines });
    const before = pillBox(zoomGroup, 'B');
    const panned = [...neighbours(80), wall(70)];
    updateRenderedLineLabels(zoomGroup, firstPoints(panned), { ...options, occluders: panned });
    const after = pillBox(zoomGroup, 'B');
    expect({ x: before.tx - after.tx, y: before.ty - after.ty }).toEqual({ x: 80, y: 0 });
    expectInsidePlot(pillBox(zoomGroup, 'A'));
  });

  it('puts a displaced pill back where it was once zoomed out again', () => {
    const options = { seriesAttribute: 'data-hw-key', labelEverySeries: true };
    const { zoomGroup } = renderChart();
    const lines = [...neighbours(0), wall(150)];
    renderLineLabels(zoomGroup, firstPoints(lines), { ...options, occluders: lines });
    const before = pillBox(zoomGroup, 'A');
    const zoomed = [...neighbours(80), wall(70)];
    const zoomIn = { ...options, occluders: zoomed, zoom: 2 };
    updateRenderedLineLabels(zoomGroup, firstPoints(zoomed), zoomIn);
    expect(pillBox(zoomGroup, 'A')).not.toEqual(before);
    const zoomOut = { ...options, occluders: lines, zoom: 1 + Number.EPSILON };
    updateRenderedLineLabels(zoomGroup, firstPoints(lines), zoomOut);
    expect(pillBox(zoomGroup, 'A')).toEqual(before);
  });

  it('leaves a pill out while zoomed in when it only has room far from its curve', () => {
    const { zoomGroup } = renderChart(true, { width: 950, height: 516 });
    const short = {
      key: 'short',
      points: [
        { x: 60, y: 255 },
        { x: 90, y: 255 },
      ],
    };
    const labels = firstPoints([short]);
    const options = {
      seriesAttribute: 'data-hw-key',
      labelEverySeries: true,
      occluders: [short, ...stripes(0, 510), ...stripes(5, 515)],
    };
    const opacity = () => zoomGroup.select<SVGGElement>('.line-label').style('opacity');
    renderLineLabels(zoomGroup, labels, options);
    const box = pillBox(zoomGroup, 'short');
    expect(gapTo(box, short.points)).toBeGreaterThan(300);
    updateRenderedLineLabels(zoomGroup, labels, { ...options, zoom: 2 });
    expect(opacity()).toBe('0');
    updateRenderedLineLabels(zoomGroup, labels, { ...options, zoom: 1 });
    expect(opacity()).toBe('1');
    expect(pillBox(zoomGroup, 'short')).toEqual(box);
  });

  it('still shows only the top few pills when another curve enters a narrow plot', () => {
    const options = { seriesAttribute: 'data-hw-key', labelEverySeries: true };
    const { zoomGroup } = renderChart(true, { width: 280, height: 400 });
    const shown = () =>
      zoomGroup
        .selectAll<SVGGElement, unknown>('.line-label')
        .nodes()
        .filter((node) => node.style.opacity !== '0')
        .map((node) => node.dataset.lineKey);
    const lines = stacked(-60);
    renderLineLabels(zoomGroup, firstPoints(lines), { ...options, occluders: lines });
    expect(shown()).toEqual(['b', 'c', 'd']);
    const panned = stacked(30);
    updateRenderedLineLabels(zoomGroup, firstPoints(panned), { ...options, occluders: panned });
    expect(shown()).toEqual(['a', 'b', 'c']);
  });

  it('leaves a curve anchored outside the plot unlabeled', () => {
    const { zoomGroup } = renderChart();
    renderLineLabels(zoomGroup, [placement('offscreen', 600, 150, 'Off')], {
      seriesAttribute: 'data-hw-key',
      occluders: stripes(0, 300),
      labelEverySeries: true,
    });
    const node = zoomGroup.select<SVGGElement>('.line-label').node()!;
    expect(node.style.opacity).toBe('0');
  });

  it('always names a flat reference line, whose pill carries its value', () => {
    const labels = [
      { ...placement('tdp', 380, 150, 'B300 · TDP 1.1 kW'), anchorEnd: true },
      placement('b300', 200, 150, 'B300'),
    ];
    const { zoomGroup } = renderChart();
    renderLineLabels(zoomGroup, labels, {
      seriesAttribute: 'data-hw-key',
      occluders: stripes(0, 300),
    });
    const opacity = (key: string) =>
      zoomGroup.select<SVGGElement>(`.line-label[data-hw-key="${key}"]`).node()!.style.opacity;
    expect(opacity('tdp')).not.toBe('0');
    expect(opacity('b300')).toBe('0');
    expectInsidePlot(pillBox(zoomGroup, 'tdp'));
  });

  it('still hides blocked pills without the option', () => {
    const labels = curves(8);
    const { zoomGroup } = renderChart();
    renderLineLabels(zoomGroup, labels, {
      seriesAttribute: 'data-hw-key',
      occluders: stripes(0, 300),
    });
    const hidden = zoomGroup
      .selectAll<SVGGElement, unknown>('.line-label')
      .nodes()
      .filter((node) => node.style.opacity === '0');
    expect(hidden).toHaveLength(labels.length);
  });
});

const measure = (text: string) => text.length * CHAR_WIDTH;

describe('phone pill width budget', () => {
  const segments = [
    { className: 'll-gpu', text: 'GB300 NVL72', weight: '700' },
    { className: 'll-engine', text: ' (Dynamo vLLM)', weight: '400' },
  ];

  it('gives narrow plots a share of their width and wide plots no cap', () => {
    expect(pillWidthBudget(240)).toBeCloseTo(108);
    expect(pillWidthBudget(800)).toBe(Infinity);
  });

  it('moves a framework that overflows the first line whole onto a second line', () => {
    const fitted = fitPillSegments(segments, 120, measure);
    expect(fitted.map((segment) => segment.text)).toEqual(['GB300 NVL72', '(Dynamo vLLM)']);
    expect(fitted.map((segment) => segment.lineBreak)).toEqual([undefined, true]);
  });

  it('breaks a framework wider than a line between words instead of cutting it', () => {
    const fitted = fitPillSegments(segments, 72, measure);
    expect(fitted.map((segment) => segment.text)).toEqual(['GB300 NVL72', '(Dynamo', 'vLLM)']);
    expect(fitted.map((segment) => segment.lineBreak)).toEqual([undefined, true, true]);
    expect(new Set(fitted.map((segment) => segment.className)).size).toBe(fitted.length);
  });

  it('keeps a rated value with its unit when the pill wraps', () => {
    const rated = [
      { className: 'll-gpu', text: 'B300', weight: '700' },
      { className: 'll-variant', text: ' · All in Provisioned 1.9\u00A0kW', weight: '400' },
    ];
    const lines = fitPillSegments(rated, 100, measure).map((segment) => segment.text.trim());
    expect(lines.at(-1)).toBe('1.9\u00A0kW');
    expect(lines).not.toContain('1.9');
  });

  it('moves the first segment that overflows whole onto the next line', () => {
    const withRun = [...segments, { className: 'll-run', text: ' · 2026-11-11 #1', weight: '400' }];
    // The vLLM wordmark is wider than its name, so the framework no longer fits after the GPU.
    const fitted = fitPillSegments(withRun, 150, measure);
    expect(fitted.map((segment) => segment.text)).toEqual([
      'GB300 NVL72',
      '(Dynamo vLLM)',
      '· 2026-11-11 #1',
    ]);
    expect(fitted.map((segment) => segment.lineBreak)).toEqual([undefined, true, true]);
  });

  it('shortens only what is left over on the third line', () => {
    const withRun = [...segments, { className: 'll-run', text: ' · 2026-11-11 #1', weight: '400' }];
    expect(fitPillSegments(withRun, 72, measure).map((segment) => segment.text)).toEqual([
      'GB300 NVL72',
      '(Dynamo',
      'vLLM)',
      ' · 2…',
    ]);
  });

  it('shortens an overlong first word on a free line and keeps the words after it', () => {
    const long = [
      { className: 'll-gpu', text: 'B300', weight: '700' },
      { className: 'll-engine', text: ' (Supercalifragilistic vLLM)', weight: '400' },
    ];
    expect(fitPillSegments(long, 60, measure).map((segment) => segment.text)).toEqual([
      'B300',
      '(Supercal…',
      'vLLM)',
    ]);
  });

  it('counts the SGLang icon when fitting a line', () => {
    const sglang = [
      { className: 'll-gpu', text: 'B300', weight: '700' },
      { className: 'll-engine', text: ' (SGLang)', weight: '400' },
    ];
    const plain = measure('B300 (SGLang)');
    // The text alone fits, but not once the icon is drawn before the name.
    expect(pillTextWidth(' (SGLang)', '400', measure)).toBeGreaterThan(measure(' (SGLang)'));
    expect(fitPillSegments(sglang, plain, measure).map((segment) => segment.text)).toEqual([
      'B300',
      '(SGLang)',
    ]);
    for (const segment of fitPillSegments(sglang, plain, measure))
      expect(pillTextWidth(segment.text, segment.weight, measure)).toBeLessThanOrEqual(plain);
  });

  it('shortens TokenSpeed with an ellipsis after its icon when both do not fit', () => {
    const tokenspeed = [
      { className: 'll-gpu', text: 'MI355X FP4', weight: '700' },
      { className: 'll-engine', text: ' (TokenSpeed)', weight: '400' },
    ];
    // Room for the name alone, but not for the icon before it.
    const room = measure('(TokenSpeed)');
    expect(pillTextWidth('(TokenSpeed)', '400', measure)).toBeGreaterThan(room);
    const fitted = fitPillSegments(tokenspeed, room, measure);
    const [, engine] = fitted.map((segment) => segment.text);
    expect(engine).toMatch(/^\(Token\w*…\)$/u);
    // The icon is counted for the shortened name too.
    expect(pillTextWidth(engine, '400', measure)).toBeGreaterThan(measure(engine));
    expect(pillTextWidth(engine, '400', measure)).toBeLessThanOrEqual(room);
  });

  it('drops the framework when not even one letter fits', () => {
    expect(fitPillSegments(segments, 20, measure).map((segment) => segment.text)).toEqual([
      'GB300 NVL72',
    ]);
  });

  it('leaves labels that fit untouched', () => {
    expect(fitPillSegments(segments, Infinity, measure)).toEqual(segments);
    expect(fitPillSegments(segments, 200, measure)).toEqual(segments);
  });
});

const labelLines = (label: string, plotWidth: number) => {
  const text = d3
    .select(document.createElementNS(SVG_NS, 'text'))
    .datum(placement('a', 0, 0, label)) as unknown as Parameters<typeof wrapDateLabel>[0];
  wrapDateLabel(text, label, plotWidth);
  const spans = [...text.node()!.querySelectorAll('tspan')];
  if (spans.length === 0) return [text.text()];
  const out: string[] = [];
  for (const span of spans) {
    if (out.length === 0 || span.hasAttribute('dy')) out.push('');
    out[out.length - 1] += span.textContent;
  }
  return out;
};

describe('wrapDateLabel', () => {
  const originalCanvas = globalThis.OffscreenCanvas;
  beforeEach(() => {
    globalThis.OffscreenCanvas = class {
      getContext() {
        return { font: '', measureText: (text: string) => ({ width: text.length * CHAR_WIDTH }) };
      }
    } as unknown as typeof OffscreenCanvas;
  });
  afterEach(() => {
    globalThis.OffscreenCanvas = originalCanvas;
  });

  it('gives the date its own line on a phone-width plot', () => {
    expect(labelLines('GB300 NVL72 (Dynamo) · 2026-10-20 #2', 240)).toEqual([
      'GB300 NVL72',
      '(Dynamo)',
      '2026-10-20 #2',
    ]);
  });

  it('keeps one line on a wide plot', () => {
    const label = 'GB300 NVL72 (Dynamo) · 2026-10-20';
    expect(labelLines(label, 900)).toEqual([label]);
  });
});
