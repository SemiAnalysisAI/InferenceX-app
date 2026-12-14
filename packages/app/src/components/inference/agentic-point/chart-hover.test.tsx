// @test-environment jsdom
import { afterEach, beforeEach, describe, expect, it } from 'bun:test';
import { act, type ComponentProps } from 'react';
import { createRoot, type Root } from 'react-dom/client';

import { ChartHover } from './chart-hover';

Object.defineProperty(globalThis, 'IS_REACT_ACT_ENVIRONMENT', { value: true, writable: true });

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

function renderChart(props: Partial<ComponentProps<typeof ChartHover>>) {
  act(() => {
    root.render(
      <ChartHover
        width={120}
        height={60}
        pad={{ left: 10, right: 10, top: 0, bottom: 0 }}
        ariaLabel="Request latency"
        keyboardSteps={4}
        resolve={(fraction) => ({
          title: `Time ${fraction * 100} s`,
          items: [
            { label: 'Median', value: '5 ms', color: 'blue' },
            { label: 'Peak', value: '9 ms', color: 'red' },
          ],
        })}
        {...props}
      >
        <g />
      </ChartHover>,
    );
  });
  const slider = container.querySelector<SVGRectElement>('[role="slider"]')!;
  act(() => slider.focus());
  return slider;
}

function press(slider: SVGRectElement, key: string) {
  act(() => {
    slider.dispatchEvent(new KeyboardEvent('keydown', { key, bubbles: true, cancelable: true }));
  });
}

const samples = { keyboardFractions: [0, 0.01, 0.8, 1] };
const tooltip = () => container.querySelector('[role="tooltip"]');

describe('ChartHover', () => {
  it('keeps keyboard announcements when visual tooltips are off', () => {
    const slider = renderChart({ ...samples, showTooltips: false });
    press(slider, 'ArrowRight');
    expect(tooltip()).toBeNull();
    expect(slider.hasAttribute('aria-describedby')).toBe(false);
    expect(slider.getAttribute('aria-valuetext')).toContain('Time 1 s');
    expect(slider.getAttribute('aria-valuetext')).toContain('Median: 5 ms');
  });

  it('navigates irregular samples and announces the title and each metric', () => {
    const slider = renderChart(samples);
    expect(slider.getAttribute('aria-label')).toBe('Request latency');
    expect(tooltip()?.textContent).toContain('Time 0 s');
    press(slider, 'ArrowRight');
    expect(tooltip()?.textContent).toContain('Time 1 s');
    const text = slider.getAttribute('aria-valuetext');
    for (const part of ['Time 1 s', 'Median', '5 ms', 'Peak', '9 ms']) {
      expect(text).toContain(part);
    }
    press(slider, 'End');
    expect(tooltip()?.textContent).toContain('Time 100 s');
    press(slider, 'ArrowLeft');
    expect(tooltip()?.textContent).toContain('Time 80 s');
    press(slider, 'Home');
    expect(tooltip()?.textContent).toContain('Time 0 s');
  });

  it('dismisses the tooltip without moving focus or resetting the sample', () => {
    const slider = renderChart(samples);
    press(slider, 'ArrowRight');
    expect(slider.getAttribute('aria-describedby')).toBe(tooltip()?.id);
    press(slider, 'Escape');
    expect(tooltip()).toBeNull();
    expect(slider.hasAttribute('aria-describedby')).toBe(false);
    expect(document.activeElement).toBe(slider);
    press(slider, 'ArrowRight');
    expect(tooltip()?.textContent).toContain('Time 80 s');
  });

  it('resolves the exact pointer position but resumes keys from the nearest sample', () => {
    const slider = renderChart(samples);
    slider.ownerSVGElement!.getBoundingClientRect = () => new DOMRect(0, 0, 120, 60);
    act(() => {
      slider.dispatchEvent(
        new MouseEvent('mousemove', { bubbles: true, clientX: 30, clientY: 20 }),
      );
    });
    // 20% falls in uniform bin one but is closest to the second sample (1%).
    expect(tooltip()?.textContent).toContain('Time 20 s');
    expect(slider.getAttribute('aria-valuenow')).toBe('2');
    press(slider, 'ArrowRight');
    expect(tooltip()?.textContent).toContain('Time 80 s');
  });

  it('keeps the click position through focus and only clears pointer tooltips on leave', () => {
    const slider = renderChart(samples);
    slider.ownerSVGElement!.getBoundingClientRect = () => new DOMRect(0, 0, 120, 60);
    act(() => slider.blur());
    act(() => {
      slider.dispatchEvent(new MouseEvent('mousedown', { bubbles: true, clientX: 30 }));
      slider.focus();
    });
    expect(tooltip()?.textContent).toContain('Time 20 s');
    const leave = () => {
      act(() => {
        slider.dispatchEvent(new MouseEvent('mouseout', { bubbles: true }));
      });
    };
    leave();
    expect(tooltip()).toBeNull();
    expect(document.activeElement).toBe(slider);
    press(slider, 'ArrowRight');
    leave();
    expect(tooltip()?.textContent).toContain('Time 80 s');
  });

  it('keeps uniform dataset bin centers and honors the custom announcement', () => {
    const slider = renderChart({
      formatAriaValueText: (items) => `Latency: ${items[0].value}`,
    });
    expect(tooltip()?.textContent).toContain('Time 12.5 s');
    press(slider, 'ArrowRight');
    expect(tooltip()?.textContent).toContain('Time 37.5 s');
    expect(slider.getAttribute('aria-valuetext')).toBe('Latency: 5 ms');
  });
});
