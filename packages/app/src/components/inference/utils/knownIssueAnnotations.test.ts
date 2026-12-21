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
  createKnownIssueLayer,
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
    ['screen', 1],
    ['export', 0],
  ] as const)('draws %s notices with %i close buttons', (surface, count) => {
    stubMatchMedia({ [MOBILE_VIEWPORT_QUERY]: true });
    const layer = createKnownIssueLayer(() => ({
      ...baseOptions({ annotations: [veraRubinPreview] }),
      onDismiss: vi.fn(),
    }));
    const svg = d3.select(g.node()!.ownerSVGElement!);
    const ctx = {
      layout: { g, defs, zoomGroup: g, svg, margin: { top: 0, right: 0, bottom: 0, left: 0 } },
      xScale: d3.scaleLinear(),
      yScale: d3.scaleLinear(),
      width: 800,
      height: 500,
      surface: surface === 'export' ? surface : undefined,
    } as unknown as RenderContext;
    layer.render?.(g, ctx);
    expect(g.selectAll('[data-testid="chart-notice-dismiss"]').size()).toBe(count);
  });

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

describe('renderKnownIssueAnnotations on phone-width plots', () => {
  it('keeps the entire phone target inside each notice and clear of the legend', () => {
    stubMatchMedia({ [MOBILE_VIEWPORT_QUERY]: true });
    const onDismiss = vi.fn();
    const onLinkClick = vi.fn();
    renderKnownIssueAnnotations(
      g,
      defs,
      baseOptions({
        annotations: [mi355xAnnotation, veraRubinPreview],
        width: 240,
        rightInset: 32,
        onDismiss,
        onLinkClick,
      }),
    );
    const boxes = g.selectAll<SVGRectElement, unknown>('.known-issue-annotation rect').nodes();
    const targets = g.selectAll<SVGRectElement, unknown>('.known-issue-dismiss rect').nodes();
    expect(targets).toHaveLength(2);
    for (const [index, target] of targets.entries()) {
      const box = boxes[index];
      const right = Number(box.getAttribute('x')) + Number(box.getAttribute('width'));
      const bottom = Number(box.getAttribute('y')) + Number(box.getAttribute('height'));
      expect(right).toBeCloseTo(240 - 32 - 10);
      expect(Number(target.getAttribute('width'))).toBe(40);
      expect(Number(target.getAttribute('height'))).toBe(40);
      const x = Number(target.getAttribute('x'));
      const y = Number(target.getAttribute('y'));
      expect(x).toBeGreaterThanOrEqual(Number(box.getAttribute('x')));
      expect(y).toBeGreaterThanOrEqual(Number(box.getAttribute('y')));
      expect(x + 40).toBeLessThanOrEqual(right);
      expect(y + 40).toBeLessThanOrEqual(bottom);
    }
    expect(g.select('a text:nth-of-type(2)').text()).toBe('Accuracy issues #27194');
    expect(g.select('a title').text()).toContain('sgl-project/sglang#27194');
    targets[0].dispatchEvent(new MouseEvent('click', { bubbles: true }));
    expect(onDismiss).toHaveBeenCalledWith(mi355xAnnotation);
    expect(onLinkClick).not.toHaveBeenCalled();
  });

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

  it('collapses only the visible preview badge and keeps its warning accessible', () => {
    renderKnownIssueAnnotations(
      g,
      defs,
      baseOptions({
        annotations: [veraRubinPreview],
        compactPreview: true,
        previewLabel: 'Preview',
      }),
    );
    const notice = g.select<SVGGElement>('.known-issue-annotation');
    const texts = notice.selectAll<SVGTextElement, unknown>('text').nodes();
    expect(texts[0].textContent).toBe('Preview');
    expect(texts[1].getAttribute('visibility')).toBe('hidden');
    expect(notice.attr('aria-label')).toBe(veraRubinPreview.preview!.summary);
    expect(notice.select('title').text()).toContain('Results may change');
    expect(Number(notice.select('rect').attr('height'))).toBe(28);
  });

  it('keeps the full preview sentence when the plot is wide enough', () => {
    renderKnownIssueAnnotations(g, defs, baseOptions({ annotations: [veraRubinPreview] }));
    expect(g.select('.known-issue-annotation').text()).toContain(
      'InferenceX Official Preview: Results may change as validation and publication continue.',
    );
  });
});
