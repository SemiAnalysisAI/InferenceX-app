// @test-environment jsdom
import { describe, expect, it, mock } from 'bun:test';
import { act, createRef } from 'react';
import { stubGlobal } from '@/test/helpers';
import { zoomIdentity } from 'd3';
import type { D3ChartHandle } from '@/lib/d3-chart/D3Chart/types';

import {
  HARDWARE_CONFIG,
  baseInferenceState,
  baseOverlayState,
  inferenceState,
  mountChart,
  overlayState,
  point,
} from './ScatterGraph.test-harness';

const actual = { ...(await import('@/lib/d3-chart/dynamic-margins')) };
mock.module('@/lib/d3-chart/dynamic-margins', () => ({
  ...actual,
  measureTextWidth: (text: string, font: string) =>
    text.length * Number.parseFloat(font.split(' ')[1]) * 0.58,
}));

const topYTick = (container: HTMLElement) =>
  Math.max(
    ...[...container.querySelectorAll('.y-axis .tick text')].map((tick) =>
      Number(tick.textContent?.replaceAll(/[^\d.]/gu, '')),
    ),
  );

const percentTdp = [point('b200', 'fp8', 30, 96.6, 8), point('b200', 'fp8', 200, 41.7, 8)];

it('keeps the visible units when the comparison remounts with a saved zoom', () => {
  const frames: FrameRequestCallback[] = [];
  stubGlobal('requestAnimationFrame', (frame: FrameRequestCallback) => frames.push(frame));
  stubGlobal('cancelAnimationFrame', () => {});
  const chart = createRef<D3ChartHandle>();
  const data = [
    point('b200', 'fp8', 30, 3_000_000_000, 8),
    point('b200', 'fp8', 500, 180_000_000, 8),
  ];
  let restored = false;
  const props = {
    data,
    workspaceLegend: true,
    comparisonChartRef: chart,
    onComparisonReady: () => {
      const scale = chart.current?.getScales()?.yScale;
      if (!scale || restored) return;
      restored = true;
      const height = Math.max(...scale.range().map(Number));
      chart.current!.zoomTo!(zoomIdentity.translate(0, -7 * height).scale(8));
    },
  };
  const { container, rerender, unmount } = mountChart(props);
  try {
    expect(restored).toBe(true);
    act(() => {
      while (frames.length > 0) frames.shift()!(0);
    });
    props.data = [...data, point('b200', 'fp8', 400, 200_000_000, 8)];
    rerender();
    const ticks = [...container.querySelectorAll('.y-axis .tick text')].map((t) => t.textContent);
    expect(ticks).toContain('300M');
    expect(ticks.some((t) => t?.endsWith('B'))).toBe(false);
  } finally {
    unmount();
  }
});

describe('ScatterGraph % TDP y-axis', () => {
  it('stops at 100% when every point is at or below TDP', () => {
    inferenceState.current = {
      ...baseInferenceState(),
      selectedYAxisMetric: 'y_measuredPowerPercentTdp',
    };
    const { container, unmount } = mountChart({ data: percentTdp });

    expect(topYTick(container)).toBe(100);
    unmount();
  });

  it('extends past 100% when an unofficial overlay point exceeds TDP', () => {
    inferenceState.current = {
      ...baseInferenceState(),
      selectedYAxisMetric: 'y_measuredPowerPercentTdp',
    };
    overlayState.current = {
      ...baseOverlayState(),
      isUnofficialRun: true,
      activeOverlayHwTypes: new Set(['b200']),
      allOverlayHwTypes: new Set(['b200']),
    };
    const { container, unmount } = mountChart({
      data: percentTdp,
      overlayData: {
        data: [point('b200', 'fp8', 40, 104, 8)],
        hardwareConfig: { b200: { ...HARDWARE_CONFIG.b200, suffix: '' } },
        label: 'power comparison',
      },
    });

    expect(topYTick(container)).toBeGreaterThan(104);
    unmount();
  });
});
