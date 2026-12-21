// @test-environment jsdom
import { afterEach, beforeEach, describe, expect, it, mock, vi } from 'bun:test';

import { waitFor } from '@/test/helpers';

const toPng = vi.fn();
mock.module('@jpinsonneau/html-to-image', () => ({ toPng, getFontEmbedCSS: undefined }));

import { exportChartImage } from './chart-image-export';

let originalFonts: PropertyDescriptor | undefined;

beforeEach(() => {
  originalFonts = Object.getOwnPropertyDescriptor(document, 'fonts');
  Object.defineProperty(document, 'fonts', {
    configurable: true,
    value: { ready: Promise.resolve() },
  });
  vi.spyOn(window, 'alert').mockImplementation(() => {});
  vi.spyOn(console, 'error').mockImplementation(() => {});
});

afterEach(() => {
  document.body.replaceChildren();
  if (originalFonts) Object.defineProperty(document, 'fonts', originalFonts);
  else Reflect.deleteProperty(document, 'fonts');
  vi.restoreAllMocks();
  toPng.mockReset();
});

function mountChart(label: string) {
  const host = document.createElement('section');
  const chart = document.createElement('div');
  chart.id = 'latency-chart';
  chart.textContent = label;
  const exportContainer = document.createElement('div');
  exportContainer.id = 'latency-chart-export';
  host.append(chart, exportContainer);
  document.body.append(host);
  return { host, exportContainer };
}

describe('exportChartImage', () => {
  it('an export that finishes after its chart remounted leaves the new chart export alone', async () => {
    const firstCapture = Promise.withResolvers<string>();
    const captured: { children: number; text: string }[] = [];
    toPng.mockImplementation((element: HTMLElement) => {
      captured.push({ children: element.childElementCount, text: element.textContent ?? '' });
      return captured.length === 1 ? firstCapture.promise : Promise.reject(new Error('stop'));
    });

    const first = mountChart('first');
    const firstExport = exportChartImage({ chartId: 'latency-chart' }, 'auto', 'failed');
    await waitFor(() => expect(toPng).toHaveBeenCalledTimes(1));

    first.host.remove();
    const second = mountChart('second');
    const secondExport = exportChartImage({ chartId: 'latency-chart' }, 'auto', 'failed');
    expect(second.exportContainer.childElementCount).toBe(1);

    firstCapture.reject(new Error('first capture done'));
    await Promise.all([firstExport, secondExport]);

    expect(captured).toHaveLength(2);
    expect(captured[0]!.text).toBe('first');
    expect(captured[1]).toEqual({ children: 1, text: 'second' });
    expect(second.exportContainer.childElementCount).toBe(0);
  });
});
