// @test-environment jsdom
import { act } from 'react';
import { describe, expect, it, mock, vi } from 'bun:test';

import type { PerfRulerStore } from '@/components/inference/perf-ruler-store';
import { parsePerfRulers } from '@/lib/d3-chart/layers/perf-ruler';

import {
  baseInferenceState,
  dispatchAtPoint,
  inferenceState,
  legendState,
  mountChart,
  scatterPoints,
} from './ScatterGraph.test-harness';

const margins = { ...(await import('@/lib/d3-chart/dynamic-margins')) };
mock.module('@/lib/d3-chart/dynamic-margins', () => ({
  ...margins,
  measureTextWidth: (text: string, font: string) =>
    text.length * Number.parseFloat(font.split(' ')[1]) * 0.58,
}));

const perfRulerStore: { current: PerfRulerStore | undefined } = { current: undefined };
const actualStore = { ...(await import('@/components/inference/perf-ruler-store')) };
mock.module('@/components/inference/perf-ruler-store', () => ({
  ...actualStore,
  usePerfRulerStore: () => perfRulerStore.current,
}));

// A shared link's ruler between the two harness curves, as a news chart carries.
function linkedRulers(): PerfRulerStore {
  return {
    chartId: 'chart-test',
    state: parsePerfRulers(''),
    setState: vi.fn(),
    pending: parsePerfRulers('50|roofline-h100_fp8|roofline-b200_fp8').rulers,
    commitPending: vi.fn(),
    discardPending: vi.fn(),
    maxX: [],
  };
}

const details = () => document.querySelector('[data-slot="chart-details-frame"]');
const perfRulerSwitch = () =>
  (legendState.current!.switches as { id: string; onCheckedChange: (c: boolean) => void }[]).find(
    (entry) => entry.id === 'scatter-perf-ruler',
  )!;

describe('ScatterGraph point clicks', () => {
  it('opens point details on a chart that loads rulers from its link', () => {
    perfRulerStore.current = linkedRulers();
    inferenceState.current = baseInferenceState();
    const { container, unmount } = mountChart();
    const [target] = scatterPoints(container, 'b200');

    dispatchAtPoint(container, 'click', target);

    expect(details()).not.toBeNull();
    expect(container.querySelector('.perf-ruler-hit')).toBeNull();
    unmount();
    perfRulerStore.current = undefined;
  });

  it('opens point details with Neon on and leaves the glow selection alone', () => {
    const toggleNeonKey = vi.fn();
    inferenceState.current = {
      ...baseInferenceState(),
      neonEnabled: true,
      neonKeys: ['b200'],
      toggleNeonKey,
    };
    const { container, unmount } = mountChart();
    const [target] = scatterPoints(container, 'b200');

    dispatchAtPoint(container, 'click', target);

    expect(details()).not.toBeNull();
    expect(toggleNeonKey).not.toHaveBeenCalled();
    expect(container.querySelector('.neon-hit')).toBeNull();
    unmount();
  });

  it('hands point clicks to the ruler once measuring is turned on', () => {
    inferenceState.current = baseInferenceState();
    const { container, unmount } = mountChart();
    const [target] = scatterPoints(container, 'b200');

    act(() => perfRulerSwitch().onCheckedChange(true));
    dispatchAtPoint(container, 'click', target);

    expect(container.querySelectorAll('.perf-ruler-hit').length).toBeGreaterThan(0);
    expect(details()).toBeNull();
    unmount();
  });
});
