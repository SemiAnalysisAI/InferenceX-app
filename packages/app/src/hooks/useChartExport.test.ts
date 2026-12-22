// @test-environment jsdom
import * as d3 from 'd3';
import { act, createElement } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it, vi, mock } from 'bun:test';
import { waitFor } from '@/test/helpers';

const exportMocks = { pathname: '/infx/inference', toPng: vi.fn() };
mock.module('next/navigation', () => ({ usePathname: () => exportMocks.pathname }));
mock.module('@jpinsonneau/html-to-image', () => ({
  toPng: exportMocks.toPng,
  getFontEmbedCSS: undefined,
}));

import { setupChartStructure } from '@/lib/d3-chart/chart-setup';
import { renderLayer } from '@/lib/d3-chart/D3Chart/layer-renderer';
import type { D3ChartProps, RenderContext } from '@/lib/d3-chart/D3Chart/types';
import { registerChartExportRenderer } from '@/lib/d3-chart/export-registry';
import { ensureCanvasPointLayer } from '@/lib/d3-chart/layers/canvas-points';
import {
  getExportCaptureDimensions,
  getExportFontFamily,
  normalizeChartSvgWidthsForExport,
} from '@/lib/export/chart-image-export';

import { useChartExport } from './useChartExport';

describe('useChartExport failure messages', () => {
  let root: Root;
  let container: HTMLDivElement;
  let chart: HTMLDivElement;
  let exportContainer: HTMLDivElement;
  let current: ReturnType<typeof useChartExport>;
  let originalFonts: PropertyDescriptor | undefined;
  let hideLegend: boolean | undefined;
  const setIsLegendExpanded = vi.fn();

  function HookProbe() {
    current = useChartExport({ chartId: 'inference-chart', hideLegend, setIsLegendExpanded });
    return null;
  }

  beforeEach(() => {
    exportMocks.pathname = '/infx/inference';
    exportMocks.toPng.mockReset();
    hideLegend = undefined;
    setIsLegendExpanded.mockReset();
    originalFonts = Object.getOwnPropertyDescriptor(document, 'fonts');
    Object.defineProperty(document, 'fonts', {
      configurable: true,
      value: { ready: Promise.resolve() },
    });
    container = document.createElement('div');
    chart = document.createElement('div');
    chart.id = 'inference-chart';
    chart.textContent = 'DeepSeek R1';
    exportContainer = document.createElement('div');
    exportContainer.id = 'inference-chart-export';
    document.body.append(container, chart, exportContainer);
    root = createRoot(container);
    act(() => root.render(createElement(HookProbe)));
  });

  afterEach(() => {
    act(() => root.unmount());
    container.remove();
    chart.remove();
    exportContainer.remove();
    if (originalFonts) Object.defineProperty(document, 'fonts', originalFonts);
    else Reflect.deleteProperty(document, 'fonts');
    vi.restoreAllMocks();
  });

  it.each([
    ['/infx/inference', 'Failed to export image. Please try again.'],
    ['/zh/infx/inference', '图片导出失败，请重试。'],
  ])('reports a PNG capture failure in the current locale on %s', async (pathname, message) => {
    exportMocks.pathname = pathname;
    act(() => root.render(createElement(HookProbe)));
    const error = new Error('PNG capture failed');
    exportMocks.toPng.mockRejectedValueOnce(error);
    const alertSpy = vi.spyOn(window, 'alert').mockImplementation(() => {});
    const errorSpy = vi.spyOn(console, 'error').mockImplementation(() => {});

    await act(async () => {
      await current.exportToImage();
    });

    expect(exportMocks.toPng).toHaveBeenCalledExactlyOnceWith(
      exportContainer,
      expect.objectContaining({ quality: 1, pixelRatio: 2 }),
    );
    expect(alertSpy).toHaveBeenCalledExactlyOnceWith(message);
    expect(errorSpy).toHaveBeenCalledExactlyOnceWith('Error exporting image:', error);
    expect(current.isExporting).toBe(false);
    expect(exportContainer.childElementCount).toBe(0);
    expect(chart.textContent).toBe('DeepSeek R1');
  });

  it('stays in the exporting state until the capture settles', async () => {
    const capture = Promise.withResolvers<string>();
    exportMocks.toPng.mockReturnValueOnce(capture.promise);
    vi.spyOn(window, 'alert').mockImplementation(() => {});
    vi.spyOn(console, 'error').mockImplementation(() => {});
    let pending = Promise.resolve();
    await act(async () => {
      pending = current.exportToImage();
      await waitFor(() => expect(exportMocks.toPng).toHaveBeenCalledOnce());
    });
    expect(current.isExporting).toBe(true);
    await act(async () => {
      capture.reject(new Error('stop after capture'));
      await pending;
    });
    expect(current.isExporting).toBe(false);
  });

  it.each([true, false])(
    'omits the legend column and keeps official/overlay labels when the sidebar is open=%s',
    async (open) => {
      chart.innerHTML = `
        <div class="flex">
          <div class="relative"><div class="relative">
            <svg data-testid="d3-chart-svg">
              <text class="line-label">B200</text>
              <text class="line-label">Unofficial MI355X</text>
            </svg>
          </div></div>
          <div data-slot="chart-legend-wrapper">
            ${open ? '<div class="legend-container">Legend hardware</div>' : '<button data-testid="legend-open-button">Show legend</button>'}
          </div>
        </div>`;
      const original = chart.innerHTML;
      hideLegend = true;
      act(() => root.render(createElement(HookProbe)));
      const captured = new Error('stop after capture assertions');
      let snapshot: HTMLElement;
      exportMocks.toPng.mockImplementationOnce((element: HTMLElement) => {
        snapshot = element.cloneNode(true) as HTMLElement;
        throw captured;
      });
      vi.spyOn(window, 'alert').mockImplementation(() => {});
      vi.spyOn(console, 'error').mockImplementation(() => {});
      await act(() => current.exportToImage());
      expect(exportMocks.toPng).toHaveBeenCalledOnce();
      expect(snapshot!.querySelector('[data-slot="chart-legend-wrapper"]')).toBeNull();
      expect(snapshot!.querySelector('.legend-container')).toBeNull();
      expect(snapshot!.querySelector('[data-testid="legend-open-button"]')).toBeNull();
      expect(
        [...snapshot!.querySelectorAll('.line-label')].map((label) => label.textContent),
      ).toEqual(['B200', 'Unofficial MI355X']);
      expect(setIsLegendExpanded).not.toHaveBeenCalled();
      expect(chart.innerHTML).toBe(original);
      expect(exportContainer.childElementCount).toBe(0);
      expect(current.isExporting).toBe(false);
    },
  );

  it('inlines Neon for PNG capture without flattening gradients or changing the live chart', async () => {
    const rules = document.createElement('style');
    rules.textContent = `[data-neon="true"] {
      color: red; stroke: red; stroke-width: 4px; filter: drop-shadow(0 0 5px red);
    }`;
    container.append(rules);
    chart.innerHTML = `<svg><g class="rooflines-layer">
      <path data-neon="true" stroke="brown"></path>
      <path data-neon="true" stroke="url(#gradient)"></path>
      <path stroke="blue"></path>
    </g></svg>`;
    const original = chart.innerHTML;
    let paths: SVGPathElement[] = [];
    exportMocks.toPng.mockImplementationOnce((element: HTMLElement) => {
      paths = [...element.querySelectorAll<SVGPathElement>('.rooflines-layer path')];
      throw new Error('stop after capture');
    });
    vi.spyOn(window, 'alert').mockImplementation(() => {});
    vi.spyOn(console, 'error').mockImplementation(() => {});
    await act(() => current.exportToImage());
    expect(paths).toHaveLength(3);
    expect(paths[0].style.stroke).toBe('rgb(255, 0, 0)');
    expect(paths[0].style.strokeWidth).toBe('4px');
    expect(paths[0].style.filter).toContain('drop-shadow');
    expect(paths[1].style.filter).toContain('drop-shadow');
    expect(paths[1].style.stroke).toBe('');
    expect(paths[1].getAttribute('stroke')).toBe('url(#gradient)');
    expect(paths[2].style.filter).toBe('');
    expect(chart.innerHTML).toBe(original);
  });

  it('includes the legend again after line labels are toggled off', async () => {
    chart.innerHTML =
      '<div data-slot="chart-legend-wrapper"><div class="legend-container">B200</div></div>';
    hideLegend = true;
    act(() => root.render(createElement(HookProbe)));
    hideLegend = false;
    act(() => root.render(createElement(HookProbe)));
    let snapshot: HTMLElement;
    exportMocks.toPng.mockImplementationOnce((element: HTMLElement) => {
      snapshot = element.cloneNode(true) as HTMLElement;
      throw new Error('stop after capture assertions');
    });
    vi.spyOn(window, 'alert').mockImplementation(() => {});
    vi.spyOn(console, 'error').mockImplementation(() => {});
    await act(() => current.exportToImage());
    expect(exportMocks.toPng).toHaveBeenCalledOnce();
    expect(snapshot!.querySelector('.legend-container')?.textContent).toBe('B200');
    expect(chart.querySelector('.legend-container')?.textContent).toBe('B200');
  });

  it('draws the points of a canvas scatter chart into the PNG', async () => {
    chart.innerHTML =
      '<div class="relative"><div class="relative"><svg data-testid="d3-chart-svg"></svg></div></div>';
    const svg = chart.querySelector<SVGSVGElement>('svg')!;
    const margin = { top: 10, right: 10, bottom: 30, left: 40 };
    const layout = setupChartStructure(svg, {
      chartId: 'canvas-export',
      containerWidth: 400,
      containerHeight: 300,
      margin,
      watermark: 'none',
    });
    const data = [
      { id: 'a', x: 1, y: 1, precision: 'fp8' },
      { id: 'b', x: 3, y: 2, precision: 'fp8' },
    ];
    const scales = {
      xScale: d3.scaleLinear().domain([0, 4]).range([0, layout.width]),
      yScale: d3.scaleLinear().domain([0, 4]).range([layout.height, 0]),
    };
    const props: D3ChartProps<(typeof data)[number]> = {
      data,
      chartId: 'canvas-export',
      margin,
      watermark: 'none',
      xScale: { type: 'linear', domain: [0, 4] },
      yScale: { type: 'linear', domain: [0, 4] },
      layers: [
        {
          type: 'scatter',
          data,
          keyFn: (d) => d.id,
          config: { getColor: () => '#f00' },
          canvas: ensureCanvasPointLayer,
        },
      ],
    };
    vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockReturnValue(null);
    renderLayer(props.layers[0], layout.zoomGroup, scales.xScale, scales.yScale, layout, {
      layout,
      ...scales,
      width: layout.width,
      height: layout.height,
      transitionDuration: 0,
      tooltipElement: document.createElement('div'),
    } as RenderContext);
    const unregister = registerChartExportRenderer(svg, (draw) => draw(props, scales));
    let snapshot: HTMLElement;
    exportMocks.toPng.mockImplementationOnce((element: HTMLElement) => {
      snapshot = element.cloneNode(true) as HTMLElement;
      throw new Error('stop after capture assertions');
    });
    vi.spyOn(window, 'alert').mockImplementation(() => {});
    vi.spyOn(console, 'error').mockImplementation(() => {});
    await act(() => current.exportToImage());
    unregister();
    expect(exportMocks.toPng).toHaveBeenCalledOnce();
    expect(svg.querySelector('.dot-group')).toBeNull();
    expect(
      [...snapshot!.querySelectorAll('svg .dot-group')].map((dot) => dot.getAttribute('transform')),
    ).toEqual(data.map((d) => `translate(${scales.xScale(d.x)},${scales.yScale(d.y)})`));
  });

  it.each([false, true])(
    'exports the whole plot with scrolling=%s without moving the live chart',
    async (scrolling) => {
      const plot =
        '<div class="flex"><div class="relative"><div class="relative"><svg data-testid="d3-chart-svg"><text>First bar</text><text>Last bar</text></svg></div></div></div>';
      chart.innerHTML = `<figcaption>Power comparison</figcaption>${scrolling ? `<div data-chart-scroll style="overflow-x: auto">${plot}</div>` : plot}`;
      const liveScroller = chart.querySelector<HTMLElement>('[data-chart-scroll]');
      if (liveScroller) liveScroller.scrollLeft = 250;
      const original = chart.innerHTML;
      let snapshot: HTMLElement;
      exportMocks.toPng.mockImplementationOnce((element: HTMLElement) => {
        snapshot = element.cloneNode(true) as HTMLElement;
        throw new Error('stop after capture');
      });
      vi.spyOn(window, 'alert').mockImplementation(() => {});
      vi.spyOn(console, 'error').mockImplementation(() => {});
      await act(() => current.exportToImage());
      expect(exportMocks.toPng).toHaveBeenCalledOnce();
      expect(snapshot!.textContent).toContain('Power comparison');
      expect(snapshot!.textContent).toContain('First bar');
      expect(snapshot!.textContent).toContain('Last bar');
      const exportedScroller = snapshot!.querySelector<HTMLElement>('[data-chart-scroll]');
      if (scrolling) {
        expect(exportedScroller?.style.overflow).toBe('visible');
        expect(exportedScroller?.scrollLeft).toBe(0);
      } else expect(exportedScroller).toBeNull();
      expect(chart.innerHTML).toBe(original);
      if (liveScroller) expect(liveScroller.scrollLeft).toBe(250);
    },
  );

  it('exports the option each dropdown shows, not its first option', async () => {
    chart.innerHTML = `
      <select data-testid="power-timeline-concurrency">
        <option value="">All</option>
        <option value="4">c4</option>
        <option value="8">c8</option>
      </select>`;
    const live = chart.querySelector('select')!;
    live.value = '4';
    let exportedValue: string | undefined;
    exportMocks.toPng.mockImplementationOnce((element: HTMLElement) => {
      exportedValue = element.querySelector('select')?.value;
      throw new Error('stop after capture');
    });
    vi.spyOn(window, 'alert').mockImplementation(() => {});
    vi.spyOn(console, 'error').mockImplementation(() => {});
    await act(() => current.exportToImage());
    expect(exportMocks.toPng).toHaveBeenCalledOnce();
    expect(exportedValue).toBe('4');
    expect(live.value).toBe('4');
  });
});

describe('getExportFontFamily', () => {
  it('uses the default sans stack for standard pages', () => {
    expect(getExportFontFamily()).toContain('var(--font-dm-sans)');
    expect(getExportFontFamily()).toContain('"Segoe UI"');
  });
});

describe('getExportCaptureDimensions', () => {
  it('includes content that overflows the export host to the right', () => {
    const element = document.createElement('div');
    Object.defineProperties(element, {
      clientWidth: { value: 980 },
      clientHeight: { value: 604 },
      scrollWidth: { value: 1168 },
      scrollHeight: { value: 604 },
    });
    element.getBoundingClientRect = () => ({ width: 980, height: 604 }) as DOMRect;

    expect(getExportCaptureDimensions(element)).toEqual({ width: 1168, height: 604 });
  });

  it('rounds fractional layout bounds up so the edge pixel is not cropped', () => {
    const element = document.createElement('div');
    Object.defineProperties(element, {
      clientWidth: { value: 1168 },
      clientHeight: { value: 604 },
      scrollWidth: { value: 1168 },
      scrollHeight: { value: 604 },
    });
    element.getBoundingClientRect = () => ({ width: 1168.25, height: 604.5 }) as DOMRect;

    expect(getExportCaptureDimensions(element)).toEqual({ width: 1169, height: 605 });
  });
});

describe('normalizeChartSvgWidthsForExport', () => {
  it('resizes only the chart SVG and leaves UI icons unchanged', () => {
    const root = document.createElement('div');
    root.innerHTML = `
      <svg data-testid="d3-chart-svg" style="width: 800px"></svg>
      <a href="#"><svg data-testid="external-link-icon" style="width: 12px"></svg></a>
      <button><svg data-testid="legend-info-icon" style="width: 14px"></svg></button>
    `;

    normalizeChartSvgWidthsForExport(root);

    expect(root.querySelector<SVGElement>('svg[data-testid="d3-chart-svg"]')?.style.width).toBe(
      '100%',
    );
    expect(
      root.querySelector<SVGElement>('svg[data-testid="external-link-icon"]')?.style.width,
    ).toBe('12px');
    expect(root.querySelector<SVGElement>('svg[data-testid="legend-info-icon"]')?.style.width).toBe(
      '14px',
    );
  });
});
