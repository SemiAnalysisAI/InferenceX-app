// @test-environment jsdom
import { expect, it } from 'bun:test';

import { $, $$, click, eventually, fakeLayout, get, hover, render, unhover } from '@/test/dom';

import { GpuTelemetryPanels, type TelemetrySeries } from './GpuTelemetryPanels';

const lines = () => $$<SVGPathElement>('.line-path');
const keys = () => lines().map((line) => line.dataset.lineKey);
const chip = () => get('[data-testid="chart-legend"] label[for$="-0"]');

it('spotlights chip lines and points and only offers chips reporting the metric', async () => {
  const data = [0, 1, 2].flatMap((second) =>
    [0, 1, 2].map((index) => ({
      timestamp: `2026-09-21T00:00:0${second}Z`,
      index,
      power: index === 2 ? undefined : 500 + index * 100 + second,
      temperature: 40 + index + second,
    })),
  );
  const series: TelemetrySeries = {
    id: 1,
    artifactName: 'gpu_metrics',
    vendor: 'nvidia',
    sampleIntervalS: 1,
    sampleCount: data.length,
    gpuCount: 3,
    startedAt: data[0].timestamp,
    endedAt: data.at(-1)!.timestamp,
    sidecars: {},
    data,
  };
  fakeLayout(1280);
  render(<GpuTelemetryPanels series={series} analyticsProps={{}} analyticsPrefix="test" note="" />);
  await eventually(() => expect(keys()).toEqual(['0', '1']));
  expect($('[data-testid="chart-legend"] label[for$="-2"]')).toBeNull();
  hover(chip());
  expect(lines().map((line) => line.style.opacity)).toEqual(['', '0.15']);
  expect(
    $$<SVGCircleElement>('.point').filter((point) => point.style.opacity === '0.15'),
  ).toHaveLength(3);
  unhover(chip());
  expect(lines().every((line) => !line.style.opacity)).toBe(true);
  click(chip());
  await eventually(() => expect(keys()).toEqual(['0']));
  expect($('[data-legend-remove]')).toBeNull();
  click(chip());
  await eventually(() => expect(keys()).toEqual(['0', '1']));
  click(get('[data-legend-remove][title="Hide Chip 0"]'));
  await eventually(() => expect(keys()).toEqual(['1']));
  expect(lines()[0].style.opacity).toBe('');
});
