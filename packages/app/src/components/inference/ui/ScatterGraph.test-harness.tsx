import { act, createElement, useLayoutEffect, useReducer } from 'react';
import { createRoot } from 'react-dom/client';
import { afterEach, beforeEach, vi, mock } from 'bun:test';
import { mocked, stubGlobal, unstubAllGlobals } from '@/test/helpers';

import { setupChartStructure } from '@/lib/d3-chart/chart-setup';
import type { ChartDefinition, InferenceData } from '@/components/inference/types';
import type { BenchmarkPresenceSets } from '@/hooks/api/use-benchmark-presence';
import { computeToggle } from '@/hooks/useTogglableSet';
import {
  CANVAS_POINT_LAYER_SELECTOR,
  POINT_HIT_AREA_CLASS,
} from '@/lib/d3-chart/layers/canvas-point-registry';
import type { CanvasPointLayerElement } from '@/lib/d3-chart/layers/canvas-points';

// Keeps chart-setup's real behaviour and records setupChartStructure calls.
const chartSetup = { ...(await import('@/lib/d3-chart/chart-setup')) };
mock.module('@/lib/d3-chart/chart-setup', () => ({
  ...chartSetup,
  setupChartStructure: vi.fn(chartSetup.setupChartStructure),
}));
mock.module('@/lib/analytics/analytics', () => ({ track: vi.fn() }));
mock.module('next-themes', () => ({ useTheme: () => ({ resolvedTheme: 'dark' }) }));
(() => {
  globalThis.__scatterPathnameState = { value: '/infx/inference' };
})();
const actual = { ...(await import('next/navigation')) };
mock.module('next/navigation', () => ({
  ...actual,
  usePathname: () => globalThis.__scatterPathnameState.value,
}));

declare global {
  var __scatterLegendState: { current: Record<string, any> | null };
  var __scatterInferenceState: { current: Record<string, unknown> };
  var __scatterOverlayState: { current: Record<string, unknown> };
  var __scatterPresenceState: {
    current: BenchmarkPresenceSets | undefined;
    enabled: boolean | undefined;
  };
  var __scatterPathnameState: { value: string };
}
(() => {
  globalThis.__scatterLegendState = { current: null };
  globalThis.__scatterInferenceState = { current: {} };
  globalThis.__scatterOverlayState = { current: {} };
  globalThis.__scatterPresenceState = { current: undefined, enabled: undefined };
})();

// Captures the committed props, like the handlers a real click reaches.
mock.module('@/components/ui/chart-legend', () => ({
  default: (props: Record<string, any>) => {
    useLayoutEffect(() => {
      globalThis.__scatterLegendState.current = props;
    });
    return props.keyIndicators ?? null;
  },
}));
mock.module('@/components/inference/InferenceContext', () => ({
  useInferenceActions: () => globalThis.__scatterInferenceState.current,
  useInferenceData: () => globalThis.__scatterInferenceState.current,
  useInferenceDisplay: () => globalThis.__scatterInferenceState.current,
  useInferenceFilters: () => globalThis.__scatterInferenceState.current,
}));
mock.module('@/providers/unofficial-run-provider', () => ({
  useUnofficialRun: () => globalThis.__scatterOverlayState.current,
}));

export const legendState = globalThis.__scatterLegendState;
export const inferenceState = globalThis.__scatterInferenceState;
export const overlayState = globalThis.__scatterOverlayState;
export const presenceState = globalThis.__scatterPresenceState;
mock.module('@/hooks/api/use-benchmark-presence', () => ({
  useBenchmarkPresence: (enabled: boolean) => {
    globalThis.__scatterPresenceState.enabled = enabled;
    return { data: globalThis.__scatterPresenceState.current, isPending: false };
  },
}));

import ScatterGraph from './ScatterGraph';

class MockResizeObserver {
  observe() {}
  unobserve() {}
  disconnect() {}
}
const originalGetComputedTextLength = Object.getOwnPropertyDescriptor(
  SVGElement.prototype,
  'getComputedTextLength',
);
const originalGetBBox = Object.getOwnPropertyDescriptor(SVGElement.prototype, 'getBBox');

export const point = (
  hwKey: string,
  precision: string,
  x: number,
  y: number,
  tp: number,
): InferenceData =>
  ({ hwKey, precision, x, y, tp, conc: 16, framework: 'vllm' }) as unknown as InferenceData;

export const POINTS: InferenceData[] = [
  point('h100', 'fp8', 1, 1, 1),
  point('h100', 'fp8', 100, 1000, 8),
  point('h100', 'fp4', 40, 400, 4),
  point('b200', 'fp8', 50, 500, 4),
  point('b200', 'fp8', 60, 600, 8),
];

export const HARDWARE_CONFIG = {
  h100: { name: 'H100', label: 'H100', gpu: 'H100' },
  b200: { name: 'B200', label: 'B200', gpu: 'B200' },
};

const CHART_DEFINITION = {
  chartType: 'interactivity',
  y_roofline: 'lower_right',
} as unknown as ChartDefinition;
export const noop = () => {};

export function baseInferenceState() {
  return {
    activeHwTypes: new Set(['h100', 'b200']),
    blockedHwToggles: new Map(),
    hardwareConfig: HARDWARE_CONFIG,
    toggleHwType: noop,
    removeHwType: noop,
    hwTypesWithData: new Set(['h100', 'b200']),
    resolveComparisonSelection: (proposed: Set<string>) => ({
      result: proposed,
      keptGroup: null,
      droppedGroups: [],
    }),
    toggleComparisonSelection: (prev: Set<string>, item: string, allItems: Set<string>) =>
      computeToggle(prev, item, allItems),
    selectedPrecisions: ['fp8'],
    selectedYAxisMetric: 'y',
    powerCompare: 'none' as const,
    powerRole: 'all' as const,
    storedPowerRole: 'all' as const,
    powerRoleSplit: true,
    tokenRevenuePriceSource: 'normalized' as const,
    tokenRevenuePricing: {
      source: 'normalized' as const,
      inputPerMillion: 1,
      outputPerMillion: 1,
    },
    openRouterModelId: null,
    openRouterPricingLoading: false,
    openRouterPricingError: null,
    setTokenRevenuePriceSource: noop,
    quickFilters: { vendors: [], frameworks: [], deployment: [], spec: [], power: [] },
    availableQuickFilters: { vendors: [], frameworks: [], deployment: [], spec: [], power: [] },
    availableRuns: {},
    selectedRunId: '',
    hideNonOptimal: false,
    setHideNonOptimal: noop,
    hidePointLabels: false,
    setHidePointLabels: noop,
    selectAllHwTypes: noop,
    selectHwTypes: noop,
    highContrast: false,
    setHighContrast: noop,
    logScale: false,
    setLogScale: noop,
    neonAvailable: true,
    neonEnabled: false,
    neonKeys: [],
    setNeonEnabled: noop,
    toggleNeonKey: noop,
    scaleType: 'auto',
    isLegendExpanded: false,
    setIsLegendExpanded: noop,
    useAdvancedLabels: false,
    setUseAdvancedLabels: noop,
    showConcurrencyLabels: false,
    setShowConcurrencyLabels: noop,
    showGradientLabels: false,
    setShowGradientLabels: noop,
    showLineLabels: false,
    showOffloadingLabel: true,
    showFrameworkLabel: true,
    setShowOffloadingLabel: noop,
    setShowLineLabels: noop,
  };
}

export function baseOverlayState() {
  return {
    isUnofficialRun: false,
    activeOverlayHwTypes: new Set<string>(),
    allOverlayHwTypes: new Set<string>(),
    localOfficialOverride: null,
    setUnifiedOverlaySelection: noop,
    resetOverlaySelection: noop,
    runIndexByUrl: {},
    unofficialRunInfos: [],
  };
}

export function mountChart(props?: Partial<Parameters<typeof ScatterGraph>[0]>) {
  let forceUpdate: () => void = noop;
  function Harness() {
    const [version, bump] = useReducer((value: number) => value + 1, 0);
    forceUpdate = bump;
    return createElement(ScatterGraph, {
      chartId: 'chart-test',
      modelLabel: 'DeepSeek-R1-0528',
      data: POINTS,
      xLabel: 'Interactivity (tok/s/user)',
      yLabel: 'Output Throughput per GPU',
      chartDefinition: CHART_DEFINITION,
      transitionDuration: 0,
      caption: `v${version}`,
      ...props,
    });
  }

  const container = document.createElement('div');
  document.body.append(container);
  const root = createRoot(container);
  act(() => root.render(createElement(Harness)));
  return {
    container,
    rerender: () => act(() => forceUpdate()),
    unmount: () => {
      act(() => root.unmount());
      container.remove();
    },
  };
}

export const scatterPoints = (container: HTMLElement, hwKey?: string) =>
  (
    container
      .querySelector<CanvasPointLayerElement>(CANVAS_POINT_LAYER_SELECTOR)
      ?.scatterPoints?.() ?? []
  ).filter((entry) => !hwKey || entry.attrs['hw-key'] === hwKey);

export function dispatchAtPoint(
  container: HTMLElement,
  type: 'click' | 'mousemove' | 'mouseleave',
  target: { clientX: number; clientY: number },
) {
  const hitArea = container.querySelector(`.${POINT_HIT_AREA_CLASS}`)!;
  act(() => {
    hitArea.dispatchEvent(
      new MouseEvent(type, { bubbles: true, clientX: target.clientX, clientY: target.clientY }),
    );
  });
}

export const rebuildCount = () => mocked(setupChartStructure).mock.calls.length;

beforeEach(() => {
  globalThis.__scatterPathnameState.value = '/infx/inference';
  stubGlobal('ResizeObserver', MockResizeObserver);
  Object.defineProperty(SVGElement.prototype, 'getComputedTextLength', {
    configurable: true,
    value(this: SVGElement) {
      return (this.textContent?.length ?? 0) * 7;
    },
  });
  Object.defineProperty(SVGElement.prototype, 'getBBox', {
    configurable: true,
    value: () =>
      ({
        x: 0,
        y: 0,
        width: 48,
        height: 12,
        top: 0,
        right: 48,
        bottom: 12,
        left: 0,
        toJSON: () => ({}),
      }) as DOMRect,
  });
  vi.spyOn(HTMLElement.prototype, 'getBoundingClientRect').mockReturnValue({
    width: 800,
    height: 600,
    top: 0,
    left: 0,
    right: 800,
    bottom: 600,
    x: 0,
    y: 0,
    toJSON: () => ({}),
  } as DOMRect);
  inferenceState.current = baseInferenceState();
  overlayState.current = baseOverlayState();
  legendState.current = null;
  presenceState.current = undefined;
  presenceState.enabled = undefined;
  mocked(setupChartStructure).mockClear();
});

afterEach(() => {
  unstubAllGlobals();
  vi.restoreAllMocks();
  if (originalGetComputedTextLength) {
    Object.defineProperty(
      SVGElement.prototype,
      'getComputedTextLength',
      originalGetComputedTextLength,
    );
  } else {
    Reflect.deleteProperty(SVGElement.prototype, 'getComputedTextLength');
  }
  if (originalGetBBox) {
    Object.defineProperty(SVGElement.prototype, 'getBBox', originalGetBBox);
  } else {
    Reflect.deleteProperty(SVGElement.prototype, 'getBBox');
  }
});

export { ScatterGraph };
