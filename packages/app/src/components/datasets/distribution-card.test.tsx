// @test-environment jsdom
import { describe, expect, it, vi } from 'bun:test';

import type { Distribution } from '@/hooks/api/use-datasets';
import {
  $,
  $$,
  contains,
  dispatch,
  eventually,
  focus,
  get,
  isVisible,
  press,
  render,
  setViewport,
} from '@/test/dom';

import { DistributionCard } from './distribution-card';
import { SEG } from './trace-palette';

const distribution: Distribution = {
  bins: [
    { x0: 0, x1: 100, count: 5 },
    { x0: 100, x1: 200, count: 20 },
    { x0: 200, x1: 300, count: 12 },
    { x0: 300, x1: 400, count: 3 },
  ],
  stats: { count: 40, min: 10, max: 390, mean: 180, median: 175, p75: 250, p90: 320, p95: 360 },
};

const visibleText = (text: string) => expect(isVisible(contains(text))).toBe(true);
const dashPatterns = (selector: string) =>
  $$(selector).map((line) => line.getAttribute('stroke-dasharray'));

describe('DistributionCard', () => {
  it('waits for the phone card measurement before drawing the plot', () => {
    setViewport(375, 812);
    render(<DistributionCard title="Input" unit="tokens" distribution={distribution} />);
    visibleText('p95 360');
    expect($('rect[role="slider"]')).toBeNull();
  });

  it('fits the phone plot to its card and keeps percentile labels outside the SVG', async () => {
    setViewport(375, 812);
    const rect = vi
      .spyOn(HTMLElement.prototype, 'getBoundingClientRect')
      .mockReturnValue(new DOMRect(0, 0, 308, 180));
    try {
      render(<DistributionCard title="Input" unit="tokens" distribution={distribution} />);
      const slider = get('rect[role="slider"]');
      const svg = get('svg[viewBox]');
      expect(svg.getAttribute('viewBox')).toBe('0 0 308 180');
      expect(slider.getAttribute('width')).toBe('300');
      expect($$('svg text').every((node) => node.getAttribute('font-size') === '12')).toBe(true);
      expect($$('svg[viewBox] line[stroke-dasharray]')).toHaveLength(4);
      expect(get('svg[viewBox] line[stroke-dasharray]').getAttribute('x1')).toBe('116.5');
      for (const label of ['p50 175', 'p75 250', 'p90 320', 'p95 360']) {
        visibleText(label);
        expect(svg.textContent).not.toContain(label);
      }
      focus(slider);
      press('End', slider);
      await eventually(() =>
        expect(slider.getAttribute('aria-valuetext')).toContain('300–400 tokens'),
      );
      setViewport(767.5, 900);
      expect(svg.getAttribute('viewBox')).toBe('0 0 308 180');
      expect(isVisible(slider)).toBe(true);
      setViewport(768, 900);
      expect(svg.getAttribute('viewBox')).toBe('0 0 720 240');
      expect(slider.getAttribute('width')).toBe('652');
      visibleText('p95 360');
      expect(svg.textContent).not.toContain('p95 360');
      expect(document.activeElement).toBe(slider);
      const cursor = get('line[pointer-events="none"]');
      expect(cursor.getAttribute('x1')).toBe(String(52 + 652 * 0.875));
      vi.spyOn(svg, 'getBoundingClientRect').mockReturnValue(new DOMRect(0, 0, 720, 240));
      dispatch(slider, new MouseEvent('mousemove', { bubbles: true, clientX: 215, clientY: 80 }));
      expect(cursor.getAttribute('x1')).toBe('215');
      setViewport(375, 812);
      expect(cursor.getAttribute('x1')).toBe('79');
      expect(cursor.getAttribute('x2')).toBe('79');
      expect(slider.getAttribute('aria-valuetext')).toContain('100–200 tokens');
    } finally {
      rect.mockRestore();
    }
  });

  it('renders the title, summary stats, and one bar per bin', () => {
    render(
      <DistributionCard title="Input tokens per turn" unit="tok" distribution={distribution} />,
    );
    for (const text of [
      'Input tokens per turn',
      'n=40',
      'p50 175',
      'p75 250',
      'p90 320',
      'p95 360',
    ])
      visibleText(text);
    const guides = dashPatterns('svg[viewBox] line[stroke-dasharray]');
    expect(guides).toHaveLength(4);
    expect(new Set(guides).size).toBe(4);
    expect(dashPatterns('svg[aria-hidden="true"] line[stroke-dasharray]')).toEqual(guides);
    const bins = $$<SVGRectElement>('rect[data-bin-count]');
    expect(bins.map((bin) => Number(bin.dataset.binCount))).toEqual([5, 20, 12, 3]);
    expect(Number(bins[1].getAttribute('height'))).toBe(4 * Number(bins[0].getAttribute('height')));
  });

  it('matches each token histogram to the corresponding trace segment', () => {
    render(
      <DistributionCard
        title="Output"
        unit="tokens"
        segment="output"
        distribution={distribution}
      />,
    );
    expect(get('rect[data-bin-count]').getAttribute('fill')).toBe(SEG.output);
  });

  it('shows a "No data" placeholder when no distribution is provided', () => {
    render(<DistributionCard title="Empty metric" unit="tok" />);
    visibleText('Empty metric');
    visibleText('No data');
    expect($('rect[data-bin-count]')).toBeNull();
  });

  it('keeps exact bin boundaries when adjacent values round to the same label', () => {
    render(
      <DistributionCard
        title="Input"
        unit="tokens"
        distribution={{
          ...distribution,
          bins: [{ x0: 10000, x1: 10012, count: 40 }],
        }}
      />,
    );
    const slider = get('rect[role="slider"]');
    focus(slider);
    expect(slider.getAttribute('aria-valuetext')).toContain('10,000–10,012 tokens');
  });

  it('marks the chart as log scale when scale="log"', () => {
    render(
      <DistributionCard
        title="Output tokens per turn"
        unit="tok"
        scale="log"
        distribution={distribution}
      />,
    );
    visibleText('log scale');
  });

  it('renders older v1 stats without unavailable percentile guides', () => {
    render(
      <DistributionCard
        title="Legacy metric"
        unit="tok"
        distribution={{
          bins: distribution.bins,
          stats: { count: 40, min: 10, max: 390, mean: 180, median: 175, p90: 320 },
        }}
      />,
    );
    visibleText('p50 175');
    visibleText('p90 320');
    expect(document.body.textContent).not.toContain('NaN');
  });

  it('exposes localized bin values to keyboard and screen-reader users', async () => {
    render(
      <DistributionCard title="Input tokens per turn" unit="tokens" distribution={distribution} />,
    );
    const slider = get('rect[role="slider"]');
    expect(slider.getAttribute('tabindex')).toBe('0');
    expect(slider.getAttribute('aria-label')).toBe('Input tokens per turn');
    focus(slider);
    expect(slider.getAttribute('aria-valuemin')).toBe('1');
    expect(slider.getAttribute('aria-valuemax')).toBe('4');
    expect(slider.getAttribute('aria-valuenow')).toBe('1');
    expect(slider.getAttribute('aria-valuetext')).toContain('Range: 0–100 tokens');

    await eventually(() => {
      expect(isVisible(get('[role="tooltip"]'))).toBe(true);
      expect(get('[role="tooltip"]').textContent).toContain('5Count');
    });
    press('ArrowRight', get('rect[role="slider"]'));
    await eventually(() =>
      expect(get('rect[role="slider"]').getAttribute('aria-valuenow')).toBe('2'),
    );
    expect(get('rect[role="slider"]').getAttribute('aria-valuetext')).toContain('Count: 20');
    expect(get('[role="tooltip"]').textContent).toContain('100–200 tokens');
  });

  it('renders each distribution tick only once for small bin counts', () => {
    render(
      <DistributionCard
        title="Small distribution"
        unit="tokens"
        distribution={{ bins: distribution.bins.slice(0, 2), stats: distribution.stats }}
      />,
    );
    const ticks = $$('svg text')
      .map((node) => node.textContent)
      .filter((text) => text === '0' || text === '100');
    expect(ticks).toEqual(['0', '100']);
  });
});
