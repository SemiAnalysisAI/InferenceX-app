// @test-environment jsdom

import React, { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { PathnameContext } from 'next/dist/shared/lib/hooks-client-context.shared-runtime';
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it } from 'bun:test';

import { StackedAreaChart, TimeSeriesChart } from './time-series-chart';

declare global {
  var IS_REACT_ACT_ENVIRONMENT: boolean;
}

globalThis.IS_REACT_ACT_ENVIRONMENT = true;

// Glyphs are as wide as the font size, so a 10px "60,000,000" is 100px.
class FakeOffscreenCanvas {
  getContext() {
    return {
      font: '',
      measureText(this: { font: string }, text: string) {
        const size = Number(/(?<size>\d+)px/u.exec(this.font)?.groups?.size ?? 10);
        return { width: text.length * size };
      },
    };
  }
}

const originalCanvas = globalThis.OffscreenCanvas;
beforeAll(() => {
  globalThis.OffscreenCanvas = FakeOffscreenCanvas as unknown as typeof OffscreenCanvas;
});
afterAll(() => {
  globalThis.OffscreenCanvas = originalCanvas;
});

let container: HTMLDivElement;
let root: Root;

beforeEach(() => {
  container = document.createElement('div');
  document.body.append(container);
  root = createRoot(container);
});

afterEach(() => {
  act(() => root.unmount());
  container.remove();
});

function yTickLabels(): SVGTextElement[] {
  return [...container.querySelectorAll<SVGTextElement>('text[text-anchor="end"]')].filter((text) =>
    /^[\d,.]+$/u.test(text.textContent ?? ''),
  );
}

function press(slider: Element, key: string) {
  act(() => {
    slider.dispatchEvent(new window.KeyboardEvent('keydown', { key, bubbles: true }));
  });
}

describe('time series keyboard navigation', () => {
  it('localizes the slider and retains the exact sample when 1 / 49 * 49 rounds down', () => {
    act(() =>
      root.render(
        <PathnameContext.Provider value="/zh/infx/inference">
          <TimeSeriesChart
            durationS={49}
            yFmt={String}
            series={[
              {
                name: '吞吐量',
                color: 'red',
                data: [
                  { t: 0, value: 0 },
                  { t: 1, value: 1 },
                ],
              },
            ]}
          />
        </PathnameContext.Provider>,
      ),
    );
    const slider = container.querySelector('[role="slider"]')!;
    expect(slider.getAttribute('aria-label')).toBe('吞吐量随时间的变化');
    press(slider, 'End');
    expect(slider.getAttribute('aria-valuetext')).toContain('吞吐量: 1');
  });

  it('visits the distinct visible sample times and interpolates the other lines', async () => {
    act(() =>
      root.render(
        <TimeSeriesChart
          durationS={20}
          yAxisLabel="Tokens"
          series={[
            {
              name: 'Input',
              color: 'red',
              data: [
                { t: 2, value: 10 },
                { t: 17, value: 40 },
                { t: 21, value: 50 },
              ],
            },
            {
              name: 'Output',
              color: 'blue',
              data: [
                { t: -1, value: 0 },
                { t: 3, value: 5 },
                { t: 17, value: 8 },
              ],
            },
            { name: 'Hidden', color: 'gray', hideFromHover: true, data: [{ t: 5, value: 7 }] },
          ]}
        />,
      ),
    );
    await act(async () => {
      await import('@/components/ui/chart-legend');
    });
    const slider = container.querySelector('[role="slider"]')!;
    expect(slider.getAttribute('aria-label')).toBe('Input, Output (Tokens) over time');
    expect(slider.getAttribute('aria-valuemax')).toBe('3');
    expect(slider.getAttribute('aria-valuetext')).toContain('2s');
    press(slider, 'ArrowRight');
    const value = slider.getAttribute('aria-valuetext');
    expect(value).toContain('3s');
    expect(value).toContain('Input: 12');
    expect(value).toContain('Output: 5');
    expect(value).not.toContain('Hidden');
    expect(container.querySelector('[role="tooltip"]')?.textContent).toContain('3s');
    press(slider, 'End');
    expect(slider.getAttribute('aria-valuetext')).toContain('17s');
    act(() =>
      container.querySelector<HTMLButtonElement>('button[aria-label="Hide Output"]')!.click(),
    );
    expect(slider.getAttribute('aria-valuemax')).toBe('2');
    expect(slider.getAttribute('aria-valuetext')).not.toContain('Output');
    expect(container.querySelector('path[stroke="blue"]')).toBeNull();
    act(() => container.querySelector<HTMLInputElement>('input[id$="-Output"]')!.click());
    expect(slider.getAttribute('aria-valuemax')).toBe('3');
    expect(container.querySelector('path[stroke="blue"]')).not.toBeNull();
  });

  it('steps through irregular stacked samples and announces cumulative shares by source', () => {
    act(() =>
      root.render(
        <StackedAreaChart
          durationS={30}
          sourceSeries={{
            local_compute: [
              { t: 1, value: 3 },
              { t: 6, value: Number.NaN },
              { t: 24, value: 2 },
            ],
            local_cache_hit: [
              { t: 4, value: 1 },
              { t: 24, value: 4 },
            ],
          }}
        />,
      ),
    );
    const slider = container.querySelector('[role="slider"]')!;
    expect(slider.getAttribute('aria-label')).toContain('reported token sources');
    expect(slider.getAttribute('aria-valuemax')).toBe('3');
    press(slider, 'ArrowRight');
    const value = slider.getAttribute('aria-valuetext');
    expect(value).toContain('4s');
    expect(value).toContain('Prefill: 75.0%');
    expect(value).toContain('HBM Cache Hit: 25.0%');
    press(slider, 'End');
    expect(slider.getAttribute('aria-valuetext')).toContain('Prefill: 50.0%');
  });

  it('keeps external KV transfers distinct from CPU offload in legends and tooltips', () => {
    act(() =>
      root.render(
        <StackedAreaChart
          durationS={1}
          sourceSeries={{
            external_kv_transfer: [{ t: 0, value: 3 }],
            'cache hit (CPU offload)': [{ t: 0, value: 1 }],
          }}
        />,
      ),
    );
    const text = container.querySelector('[role="slider"]')?.getAttribute('aria-valuetext');
    expect(text).toContain('External KV transfer: 75.0%');
    expect(text).toContain('CPU offload hit: 25.0%');
    expect(container.querySelectorAll('path[fill="#22c55e"]')).toHaveLength(1);
  });

  it('treats the legacy ATOM offload bucket as external, not proven CPU residence', () => {
    act(() =>
      root.render(
        <StackedAreaChart
          durationS={1}
          atom
          sourceSeries={{ 'cache hit (CPU offload)': [{ t: 0, value: 2 }] }}
        />,
      ),
    );
    expect(container.textContent).toContain('External KV');
    expect(container.textContent).not.toContain('CPU');
    expect(container.querySelector('path[fill="#22c55e"]')).toBeNull();
  });

  it('does not call combined TRT reuse an HBM hit on the Chinese chart', () => {
    act(() =>
      root.render(
        <PathnameContext.Provider value="/zh/infx/inference">
          <StackedAreaChart
            durationS={1}
            combinedCache
            sourceSeries={{ 'cache hit (HBM)': [{ t: 0, value: 1 }] }}
          />
        </PathnameContext.Provider>,
      ),
    );
    expect(container.textContent).toContain('芯片 + CPU 综合命中');
    expect(container.textContent).not.toContain('HBM');
  });
});

describe('TimeSeriesChart Y axis', () => {
  it.each([
    ['without a title', undefined, 0],
    ['beside the rotated axis title', 'Tokens / sec', 16],
  ])('keeps eight-digit tick labels inside the chart %s', (_, yAxisLabel, titleRight) => {
    act(() =>
      root.render(
        <TimeSeriesChart
          series={[
            {
              name: 'Unique Input Tokens',
              color: '#000',
              data: [
                { t: 0, value: 0 },
                { t: 60, value: 58_000_000 },
              ],
            },
          ]}
          durationS={60}
          yAxisLabel={yAxisLabel}
        />,
      ),
    );
    const labels = yTickLabels();
    expect(labels.map((label) => label.textContent)).toContain('60,000,000');
    for (const label of labels) {
      const left = Number(label.getAttribute('x')) - (label.textContent ?? '').length * 10;
      expect(left).toBeGreaterThanOrEqual(titleRight);
    }
  });
});
