// @test-environment jsdom
import { expect, it, mock } from 'bun:test';

import type { ChartDefinition } from '@/components/inference/types';
import { stubMatchMedia } from '@/test/match-media-stub';

import {
  HARDWARE_CONFIG,
  baseInferenceState,
  inferenceState,
  mountChart,
  point,
  scatterPoints,
} from './ScatterGraph.test-harness';

const actual = { ...(await import('@/lib/d3-chart/dynamic-margins')) };
mock.module('@/lib/d3-chart/dynamic-margins', () => ({
  ...actual,
  measureTextWidth: (text: string, font: string) =>
    text.length * Number.parseFloat(font.split(' ')[1]) * 0.58,
}));

const RUBIN = 'vr200_dynamo-trt';
// The 30 s point is off the frontier and nearest to the notice in the top right corner.
const LATENCY_POINTS = [
  point(RUBIN, 'fp4', 7, 8, 8),
  point(RUBIN, 'fp4', 13, 112, 8),
  point(RUBIN, 'fp4', 17, 149, 8),
  point(RUBIN, 'fp4', 30, 130, 8),
  point('h100', 'fp4', 10, 3, 8),
  point('h100', 'fp4', 80, 20, 8),
];

it.each([
  ['a frontier point while optimal only is on', true, 17],
  ['the nearest point otherwise', false, 30],
])('points a preview notice at %s', (_name, hideNonOptimal, x) => {
  stubMatchMedia();
  inferenceState.current = {
    ...baseInferenceState(),
    activeHwTypes: new Set([RUBIN, 'h100']),
    hwTypesWithData: new Set([RUBIN, 'h100']),
    hardwareConfig: {
      ...HARDWARE_CONFIG,
      [RUBIN]: { name: RUBIN, label: 'Vera Rubin NVL72', gpu: 'VR200' },
    },
    selectedPrecisions: ['fp4'],
    hideNonOptimal,
  };
  const { container, unmount } = mountChart({
    data: LATENCY_POINTS,
    chartDefinition: { chartType: 'e2e', y_roofline: 'upper_right' } as unknown as ChartDefinition,
  });

  const target = scatterPoints(container).find(({ datum }) => (datum as { x: number }).x === x)!;
  expect(target.opacity).toBeGreaterThan(0);
  const [endX, endY] = container
    .querySelector('.known-issue-arrow')!
    .getAttribute('d')!
    .split(' ')
    .slice(-2)
    .map(Number);
  expect(Math.hypot(endX - target.x, endY - target.y)).toBeCloseTo(9, 5);
  unmount();
});
