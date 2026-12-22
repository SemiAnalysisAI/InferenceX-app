import { describe, expect, it } from 'bun:test';

import { trainium3SeriesColor } from '../palette';
import {
  CLASS_SLOT,
  classColor,
  lowIsLight,
  luminance,
  rampColor,
  rampPosition,
  ROUTED_SLOT,
  SCENE_COLORS,
  SCENE_CORE_DOMAIN,
  textOn,
  type ScaleKey,
} from './colors';
import { HEATMAP_SIZE, heatmapCell, TOPOLOGY_EXTRAS } from './measure';
import { LINK_CLASSES, TOPOLOGY_CLASSES } from './structure';

const SCALES: ScaleKey[] = [
  'core_latency_cycles',
  'core_bandwidth_gbps',
  'chip_latency_cycles',
  'chip_bandwidth_gbps',
];

/** Contrast between a fill and the ink chosen for it. */
const ratio = (fill: string) => {
  const [light, dark] = [luminance(fill), luminance(textOn(fill))].toSorted((a, b) => b - a);
  return (light + 0.05) / (dark + 0.05);
};

describe('topology colours', () => {
  it('uses eight hues: one per drawn class and one for every class without a direct link', () => {
    const slots = LINK_CLASSES.map((name) => CLASS_SLOT[name]);
    expect(new Set([...slots, ROUTED_SLOT]).size).toBe(8);
    expect(Math.max(...slots, ROUTED_SLOT)).toBe(7);
    const colors = new Set(TOPOLOGY_CLASSES.map((name) => classColor(name)));
    expect(colors.size).toBe(8);
    // The viewport is dark in both site themes, so a class keeps the dark-surface colour.
    expect(classColor('tray')).toBe(trainium3SeriesColor(CLASS_SLOT.tray, 'dark'));
    for (const name of [
      'diagonal',
      'twohop-node',
      'twohop-rack',
      'efa-same-slot',
      'efa-other-slot',
    ] as const)
      expect(classColor(name)).toBe(trainium3SeriesColor(ROUTED_SLOT, 'dark'));
  });

  it('reads every class colour against the viewport', () => {
    const background = luminance(SCENE_COLORS.background);
    for (const name of TOPOLOGY_CLASSES) {
      const contrast = (luminance(classColor(name)) + 0.05) / (background + 0.05);
      expect(contrast).toBeGreaterThan(3);
    }
  });

  it('puts light at the good end of every scale', () => {
    expect(lowIsLight('core_latency_cycles')).toBe(true);
    expect(lowIsLight('chip_latency_cycles')).toBe(true);
    expect(lowIsLight('core_bandwidth_gbps')).toBe(false);
    expect(lowIsLight('chip_bandwidth_gbps')).toBe(false);
    // Fewer cycles are lighter; more GB/s are lighter.
    expect(rampPosition('chip_latency_cycles', 3500, [3500, 7000])).toBe(0);
    expect(rampPosition('chip_latency_cycles', 7000, [3500, 7000])).toBe(1);
    expect(rampPosition('chip_latency_cycles', 5250, [3500, 7000])).toBe(0.5);
    expect(rampPosition('chip_bandwidth_gbps', 512, [0, 512])).toBe(0);
    expect(rampPosition('chip_bandwidth_gbps', 0, [0, 512])).toBe(1);
    expect(rampPosition('chip_bandwidth_gbps', 128, [0, 512])).toBe(0.75);
  });

  it('clamps values outside the range to its ends', () => {
    expect(rampPosition('chip_latency_cycles', 37687.2, [3500, 7000])).toBe(1);
    expect(rampPosition('chip_latency_cycles', 100, [3500, 7000])).toBe(0);
    expect(rampColor('chip_latency_cycles', 37687.2, [3500, 7000])).toBe(
      rampColor('chip_latency_cycles', 7000, [3500, 7000]),
    );
  });

  it('gives each value definition its own hue, monotonic in lightness', () => {
    const ends = SCALES.map((scale) => rampColor(scale, 1, [0, 1]) + rampColor(scale, 0, [0, 1]));
    expect(new Set(ends).size).toBe(4);
    for (const scale of SCALES) {
      const steps = Array.from({ length: 11 }, (_, index) => rampColor(scale, index / 10, [0, 1]));
      for (const color of steps) expect(color).toMatch(/^#[0-9a-f]{6}$/u);
      const lightness = steps.map((color) => luminance(color));
      const sorted = lightness.toSorted((a, b) => a - b);
      expect(lightness).toEqual(lowIsLight(scale) ? sorted.toReversed() : sorted);
    }
    expect(SCENE_CORE_DOMAIN.core_latency_cycles[0]).toBeLessThan(
      SCENE_CORE_DOMAIN.core_latency_cycles[1],
    );
  });

  it('picks the ink that contrasts more with a filled heatmap cell', () => {
    expect(luminance('#ffffff')).toBeCloseTo(1, 9);
    expect(luminance('#000000')).toBe(0);
    expect(textOn('#fdebc8')).toBe('#10151c');
    expect(textOn('#0b7a63')).toBe('#ffffff');
    // Anywhere on a ramp the better ink gives at least 4.2:1 (the worst mid-tone gives 4.29).
    for (const scale of SCALES)
      for (let step = 0; step <= 20; step++)
        expect(ratio(rampColor(scale, step / 20, [0, 1]))).toBeGreaterThan(4.2);
    // Every cell that prints a number clears 4.5:1.
    for (const kind of ['chip', 'node'] as const)
      for (let row = 0; row < HEATMAP_SIZE[kind]; row++)
        for (let column = 0; column < HEATMAP_SIZE[kind]; column++) {
          const cell = heatmapCell(kind, row, column);
          if (!cell) continue;
          const fill = rampColor(
            cell.scale,
            cell.colorValue,
            TOPOLOGY_EXTRAS.heatmap_scales[cell.scale],
          );
          expect(ratio(fill)).toBeGreaterThan(4.5);
        }
  });
});
