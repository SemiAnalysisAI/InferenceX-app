// @test-environment jsdom
import * as d3 from 'd3';
import { beforeEach, describe, expect, it, vi, mock } from 'bun:test';

import { MOBILE_VIEWPORT_QUERY } from '@/hooks/useMediaQuery';
import { KNOWN_CONFIG_ISSUES } from '@/lib/benchmarks/known-issues';
import { stubMatchMedia } from '@/test/match-media-stub';

import {
  type AnnotationRenderOptions,
  type KnownIssueAnnotation,
  renderKnownIssueAnnotations,
  clearBoxTop,
  createKnownIssueLayer,
  noticeRoom,
  placeNotices,
} from './knownIssueAnnotations';
import type { RenderContext } from '@/lib/d3-chart/D3Chart/types';

const actual = { ...(await import('@/lib/d3-chart/dynamic-margins')) };
mock.module('@/lib/d3-chart/dynamic-margins', () => ({
  ...actual,
  measureTextWidth: (text: string, font: string) =>
    text.length * Number.parseFloat(font.split(' ')[1]) * 0.58,
}));

let g: d3.Selection<SVGGElement, unknown, null, undefined>;
let defs: d3.Selection<SVGDefsElement, unknown, null, undefined>;

const gb300Annotation: KnownIssueAnnotation = {
  issue: KNOWN_CONFIG_ISSUES[0],
  label: 'GB300 NVL72 (Dynamo TRTLLM, MTP)',
  color: 'rgb(118, 185, 0)',
  points: [
    { x: 100, y: 300 },
    { x: 200, y: 200 },
  ],
};

const mi355xAnnotation: KnownIssueAnnotation = {
  issue: KNOWN_CONFIG_ISSUES[1],
  label: 'MI355X (MoRI SGLang, MTP)',
  color: 'rgb(237, 28, 36)',
  points: [{ x: 150, y: 250 }],
};

const jalapenoPreview: KnownIssueAnnotation = {
  preview: {
    id: 'jalapeno-official-preview',
    summary: 'InferenceX Official Preview',
    detail: 'Results may change as validation and publication continue.',
  },
  label: 'Jalapeño (Teacup)',
  color: 'rgb(32, 201, 151)',
  points: [{ x: 180, y: 280 }],
};

const veraRubinPreview: KnownIssueAnnotation = {
  preview: {
    id: 'vera-rubin-official-preview',
    summary: 'InferenceX Official Preview',
    detail: 'Results may change as validation and publication continue.',
  },
  label: 'Vera Rubin (July)',
  color: 'rgb(118, 185, 0)',
  points: [{ x: 210, y: 240 }],
};

function baseOptions(overrides: Partial<AnnotationRenderOptions> = {}): AnnotationRenderOptions {
  return {
    chartId: 'chart-0',
    width: 800,
    height: 500,
    xScale: (v) => v,
    yScale: (v) => v,
    annotations: [gb300Annotation, mi355xAnnotation],
    background: '#fff',
    foreground: '#111',
    mutedForeground: '#666',
    ...overrides,
  };
}

const renderContext = (surface?: 'export') =>
  ({
    layout: {
      g,
      defs,
      zoomGroup: g,
      svg: d3.select(g.node()!.ownerSVGElement!),
      margin: { top: 0, right: 0, bottom: 0, left: 0 },
    },
    xScale: d3.scaleLinear(),
    yScale: d3.scaleLinear(),
    width: 800,
    height: 500,
    surface,
  }) as unknown as RenderContext;

const numbersOf = (node: Element, names: string[]) =>
  names.map((name) => Number(node.getAttribute(name)));

beforeEach(() => {
  stubMatchMedia();
  const svg = d3
    .select(document.body)
    .html('')
    .append('svg')
    .attr('width', 800)
    .attr('height', 500);
  defs = svg.append('defs');
  g = svg.append('g');
});

describe('renderKnownIssueAnnotations', () => {
  it('renders nothing when there are no annotations', () => {
    renderKnownIssueAnnotations(g, defs, baseOptions({ annotations: [] }));
    expect(g.select('.known-issue-annotations').empty()).toBe(true);
  });

  it('renders one linked warning box per annotation with label and issue ref', () => {
    renderKnownIssueAnnotations(g, defs, baseOptions());

    const boxes = g.selectAll('[data-testid="known-issue-annotation"]').nodes() as SVGAElement[];
    expect(boxes).toHaveLength(2);

    expect(boxes[0].getAttribute('href')).toBe('https://github.com/NVIDIA/srt-slurm/issues/51');
    expect(boxes[0].getAttribute('target')).toBe('_blank');
    expect(boxes[0].textContent).toContain('GB300 NVL72 (Dynamo TRTLLM, MTP)');
    expect(boxes[0].textContent).toContain('Accuracy issues: filed since Apr 21, 2026');
    expect(boxes[0].textContent).not.toContain('\u2014');
    expect(boxes[0].textContent).toContain('NVIDIA/srt-slurm#51');

    expect(boxes[1].getAttribute('href')).toBe(
      'https://github.com/sgl-project/sglang/issues/27194',
    );
    expect(boxes[1].textContent).toContain('MI355X (MoRI SGLang, MTP)');
  });

  it('renders an unlinked preview notice in the same on-chart annotation layer', () => {
    renderKnownIssueAnnotations(g, defs, baseOptions({ annotations: [jalapenoPreview] }));

    const notice = g.select('[data-testid="jalapeno-official-preview-notice"]');
    expect(notice.empty()).toBe(false);
    expect(notice.attr('role')).toBe('note');
    expect(notice.attr('href')).toBeNull();
    expect(notice.attr('data-preview-id')).toBe('jalapeno-official-preview');
    expect(notice.text()).toContain('Jalapeño (Teacup)');
    expect(notice.text()).toContain('InferenceX Official Preview');
    expect(notice.text()).toContain('InferenceX Official Preview: Results may change');
    expect(notice.text()).toContain('Results may change as validation and publication continue.');
    expect(notice.text()).not.toContain('\u2014');
    expect(g.selectAll('.known-issue-arrow').nodes()).toHaveLength(1);
  });

  it('assigns separate selectors to Jalapeño and Vera Rubin preview notices', () => {
    renderKnownIssueAnnotations(
      g,
      defs,
      baseOptions({ annotations: [jalapenoPreview, veraRubinPreview] }),
    );

    expect(g.select('[data-testid="jalapeno-official-preview-notice"]').empty()).toBe(false);
    const rubinNotice = g.select('[data-testid="vera-rubin-official-preview-notice"]');
    expect(rubinNotice.empty()).toBe(false);
    expect(rubinNotice.text()).toContain('Vera Rubin (July)');
    expect(rubinNotice.text()).not.toContain('\u2014');
    expect(g.selectAll('.known-issue-arrow').nodes()).toHaveLength(2);
  });

  it('stacks boxes without overlap, right-aligned inside the plot', () => {
    renderKnownIssueAnnotations(g, defs, baseOptions());

    const rects = g.selectAll('.known-issue-annotation rect').nodes() as SVGRectElement[];
    expect(rects).toHaveLength(2);
    const top0 = Number(rects[0].getAttribute('y'));
    const bottom0 = top0 + Number(rects[0].getAttribute('height'));
    const top1 = Number(rects[1].getAttribute('y'));
    expect(top1).toBeGreaterThan(bottom0);
    for (const rect of rects) {
      expect(Number(rect.getAttribute('x'))).toBeGreaterThanOrEqual(0);
      expect(Number(rect.getAttribute('x')) + Number(rect.getAttribute('width'))).toBe(800 - 10);
    }
  });

  it('shifts boxes left of a floating legend via rightInset', () => {
    renderKnownIssueAnnotations(g, defs, baseOptions({ rightInset: 120 }));

    const rects = g.selectAll('.known-issue-annotation rect').nodes() as SVGRectElement[];
    for (const rect of rects) {
      expect(Number(rect.getAttribute('x')) + Number(rect.getAttribute('width'))).toBe(
        800 - 10 - 120,
      );
    }
  });

  it('starts the stack below topInset, which keeps the Better arrow uncovered', () => {
    renderKnownIssueAnnotations(g, defs, baseOptions({ topInset: 32 }));

    const first = g.select('.known-issue-annotation rect').node() as SVGRectElement;
    expect(Number(first.getAttribute('y'))).toBe(8 + 32);
  });

  it('draws a series-colored arrow with an arrowhead marker per annotation', () => {
    renderKnownIssueAnnotations(g, defs, baseOptions());

    const arrows = g.selectAll('.known-issue-arrow').nodes() as SVGPathElement[];
    expect(arrows).toHaveLength(2);
    expect(arrows[0].getAttribute('stroke')).toBe('rgb(118, 185, 0)');
    expect(arrows[0].getAttribute('marker-end')).toBe('url(#known-issue-arrowhead-chart-0-0)');
    expect(defs.select('#known-issue-arrowhead-chart-0-1').empty()).toBe(false);
  });

  it('starts the arrow at the top edge when the point is above the box', () => {
    const annotations = [{ ...veraRubinPreview, points: [{ x: 210, y: 20 }] }];
    renderKnownIssueAnnotations(g, defs, baseOptions({ annotations, topInset: 100 }));
    const top = Number(g.select('.known-issue-annotation rect').attr('y'));
    const start = Number(g.select('.known-issue-arrow').attr('d').split(' ')[2]);
    expect(start).toBe(top - 2);
  });

  it('omits the arrow when the series is zoomed/panned out of view', () => {
    renderKnownIssueAnnotations(
      g,
      defs,
      baseOptions({ annotations: [gb300Annotation], xScale: (v) => v + 10_000 }),
    );

    expect(g.selectAll('[data-testid="known-issue-annotation"]').nodes()).toHaveLength(1);
    expect(g.selectAll('.known-issue-arrow').nodes()).toHaveLength(0);
  });

  it('re-rendering replaces the previous annotations instead of accumulating', () => {
    renderKnownIssueAnnotations(g, defs, baseOptions());
    renderKnownIssueAnnotations(g, defs, baseOptions({ annotations: [gb300Annotation] }));

    expect(g.selectAll('[data-testid="known-issue-annotation"]').nodes()).toHaveLength(1);
    expect(defs.selectAll('marker').nodes()).toHaveLength(2);
  });

  it('fires the click callback with the annotation', () => {
    const onLinkClick = vi.fn();
    renderKnownIssueAnnotations(g, defs, baseOptions({ onLinkClick }));

    const box = g.select('[data-testid="known-issue-annotation"]').node() as SVGAElement;
    box.dispatchEvent(new MouseEvent('click', { bubbles: true }));
    expect(onLinkClick).toHaveBeenCalledWith(gb300Annotation);
  });
});

describe('renderKnownIssueAnnotations dismiss control', () => {
  it('omits the close button when no dismiss handler is provided', () => {
    renderKnownIssueAnnotations(g, defs, baseOptions({ annotations: [veraRubinPreview] }));
    expect(g.select('[data-testid="chart-notice-dismiss"]').empty()).toBe(true);
  });

  it.each([
    ['screen', false, 1, 1],
    ['screen', true, 0, 0],
    ['export', false, 1, 0],
    ['export', true, 0, 0],
  ] as const)(
    'on a %s, phone %p, draws %i boxes and %i close buttons',
    (surface, phone, boxes, count) => {
      stubMatchMedia({ [MOBILE_VIEWPORT_QUERY]: phone });
      const layer = createKnownIssueLayer(() => ({
        ...baseOptions({ annotations: [veraRubinPreview] }),
        onDismiss: vi.fn(),
      }));
      layer.render?.(g, renderContext(surface === 'export' ? surface : undefined));
      expect(g.selectAll('.known-issue-annotation').size()).toBe(boxes);
      expect(g.selectAll('[data-testid="chart-notice-dismiss"]').size()).toBe(count);
    },
  );

  it('renders one close button per box, outside the issue link, and reports the annotation', () => {
    const onDismiss = vi.fn();
    const onLinkClick = vi.fn();
    renderKnownIssueAnnotations(
      g,
      defs,
      baseOptions({
        annotations: [gb300Annotation, veraRubinPreview],
        onDismiss,
        onLinkClick,
        dismissLabel: 'Dismiss notice',
      }),
    );

    const buttons = g.selectAll('[data-testid="chart-notice-dismiss"]').nodes() as SVGGElement[];
    expect(buttons).toHaveLength(2);
    for (const button of buttons) {
      expect(button.closest('a')).toBeNull();
      expect(button.getAttribute('role')).toBe('button');
      expect(button.getAttribute('aria-label')).toBe('Dismiss notice');
    }

    buttons[1].dispatchEvent(new MouseEvent('click', { bubbles: true }));
    expect(onDismiss).toHaveBeenCalledWith(veraRubinPreview);
    buttons[0].dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true }));
    expect(onDismiss).toHaveBeenCalledWith(gb300Annotation);
    expect(onLinkClick).not.toHaveBeenCalled();
  });

  it('keeps the close button inside its box', () => {
    renderKnownIssueAnnotations(
      g,
      defs,
      baseOptions({ annotations: [veraRubinPreview], onDismiss: vi.fn() }),
    );
    const rect = g.select('.known-issue-annotation rect');
    const right = Number(rect.attr('x')) + Number(rect.attr('width'));
    const hit = g.select('.known-issue-dismiss rect');
    expect(Number(hit.attr('width'))).toBe(14);
    expect(Number(hit.attr('height'))).toBe(14);
    expect(Number(hit.attr('x')) + Number(hit.attr('width'))).toBeLessThanOrEqual(right);
    expect(right).toBe(800 - 10);
  });
});

describe('clearBoxTop', () => {
  const box = { x: 100, y: 8, w: 100, h: 41 };

  it('steps below the label and point it would cover', () => {
    const label = { x: 80, y: 20, w: 60, h: 30 };
    const point = { x: 150, y: 70, w: 10, h: 10 };
    expect(clearBoxTop(box, 400, [])).toBe(8);
    expect(clearBoxTop(box, 400, [label])).toBe(56);
    expect(clearBoxTop(box, 400, [label, point])).toBe(86);
    expect(clearBoxTop(box, 400, [{ ...label, x: 0 }])).toBe(8);
  });

  it('finds nothing when no height is clear', () => {
    expect(clearBoxTop(box, 100, [{ x: 80, y: 0, w: 60, h: 90 }])).toBeNull();
  });
});

describe('placeNotices', () => {
  const column = { right: 874, top: 8, height: 516 };
  const wide = { w: 436, h: 41 };
  const narrow = { w: 309, h: 54 };
  const curve = { x: 440, y: 0, w: 4, h: 516 };
  const label = { x: 452, y: 133, w: 268, h: 27 };

  it('narrows every box when the wide ones cannot all clear the curves', () => {
    const placed = placeNotices(
      [
        [wide, wide, wide],
        [narrow, narrow, narrow],
      ],
      column,
      [[label, curve], [label]],
    );
    expect(placed.map(({ x, y, w }) => [x, y, w])).toEqual([
      [565, 8, 309],
      [565, 68, 309],
      [565, 166, 309],
    ]);
  });

  it('covers a curve rather than a label when no layout clears both', () => {
    const everywhere = { x: 600, y: 0, w: 4, h: 516 };
    const [placed] = placeNotices([[wide], [narrow]], column, [[label, everywhere], [label]]);
    expect(placed).toEqual({ ...wide, x: 438, y: 8 });
    const [below] = placeNotices([[wide], [narrow]], { ...column, top: 100 }, [
      [label, everywhere],
      [label],
    ]);
    expect(below.y).toBe(166);
  });
});

describe('noticeRoom', () => {
  const options = baseOptions({ annotations: [gb300Annotation, veraRubinPreview] });

  it('reserves the arrows and the boxes with their distance, as they are then drawn', () => {
    const ctx = renderContext();
    const { boxes, arrows } = noticeRoom(options, ctx, d3.scaleLinear(), d3.scaleLinear());
    createKnownIssueLayer(() => options).render?.(g, ctx);
    const drawn = (selector: string) => g.selectAll<SVGElement, unknown>(selector).nodes();
    expect(boxes.map(({ x, y, w, h }) => [x + 6, y + 6, w - 12, h - 12])).toEqual(
      drawn('.known-issue-annotation rect').map((rect) =>
        numbersOf(rect, ['x', 'y', 'width', 'height']),
      ),
    );
    expect(arrows.map((points) => [points[0], points.at(-1)])).toEqual(
      drawn('.known-issue-arrow').map((arrow) => {
        const d = arrow.getAttribute('d')!.split(' ');
        const [startX, startY, endX, endY] = [d[1], d[2], d[6], d[7]].map(Number);
        return [
          { x: startX, y: startY },
          { x: endX, y: endY },
        ];
      }),
    );
  });

  it('reserves nothing on a phone, which lists the notices above the chart', () => {
    stubMatchMedia({ [MOBILE_VIEWPORT_QUERY]: true });
    expect(noticeRoom(options, renderContext(), d3.scaleLinear(), d3.scaleLinear())).toEqual({
      boxes: [],
      arrows: [],
    });
  });
});

describe('renderKnownIssueAnnotations beside a busy curve', () => {
  it('puts the preview statement on its own line in a narrower box', () => {
    // Points down the whole plot leave room for 350 px on their right, not for the 525 px line.
    const points = Array.from({ length: 26 }, (_, i) => ({ x: 400, y: i * 20 }));
    renderKnownIssueAnnotations(
      g,
      defs,
      baseOptions({ annotations: [{ ...veraRubinPreview, points }] }),
    );
    const lines = g.selectAll('.known-issue-annotation text:nth-of-type(2) tspan').nodes();
    expect(lines.map((line) => (line as SVGTSpanElement).textContent)).toEqual([
      'InferenceX Official Preview',
      'Results may change as validation and publication continue.',
    ]);
    const rect = g.select('.known-issue-annotation rect');
    expect(Number(rect.attr('x'))).toBeGreaterThan(405);
    expect(Number(rect.attr('height'))).toBe(54);
  });
});

describe('renderKnownIssueAnnotations on phone-width plots', () => {
  it('keeps an official-preview box inside a narrow plot', () => {
    const width = 240;
    renderKnownIssueAnnotations(g, defs, baseOptions({ width, annotations: [veraRubinPreview] }));
    const rect = g.select('.known-issue-annotation rect');
    const x = Number(rect.attr('x'));
    const w = Number(rect.attr('width'));
    expect(x).toBeGreaterThanOrEqual(2);
    expect(x + w).toBeLessThanOrEqual(width);
    const detail = g.select('.known-issue-annotation text:nth-of-type(2)').text();
    expect(detail).not.toContain('Results may change');
  });

  it('keeps the full preview sentence when the plot is wide enough', () => {
    renderKnownIssueAnnotations(g, defs, baseOptions({ annotations: [veraRubinPreview] }));
    expect(g.select('.known-issue-annotation').text()).toContain(
      'InferenceX Official Preview: Results may change as validation and publication continue.',
    );
  });
});
