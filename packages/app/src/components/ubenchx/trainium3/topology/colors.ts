/**
 * Colours of the topology view. The scene is a dark viewport in both site themes, so its marks
 * use the dark-surface column of the Trainium3 palette; a link class keeps one slot everywhere.
 * The two numeric colour modes use one-hue ramps, one per value definition, so values of
 * different definitions never share a scale.
 */
import { interpolateLab } from 'd3';

import { trainium3SeriesColor } from '../palette';
import { isLinkClass, type LinkClass, type TopologyClass } from './structure';

/** Fixed palette slot of each drawn link class. */
export const CLASS_SLOT: Record<LinkClass, number> = {
  seng: 5,
  r: 0,
  d2d: 1,
  tray: 3,
  'plane-node': 2,
  'plane-rack': 6,
  cable: 4,
};
/** The five classes without a direct path share one slot and a dashed stroke. */
export const ROUTED_SLOT = 7;

export function classColor(name: TopologyClass): string {
  return trainium3SeriesColor(isLinkClass(name) ? CLASS_SLOT[name] : ROUTED_SLOT, 'dark');
}

/** Surfaces and marks of the dark viewport, shared by the 3D scene and the 2D schematic. */
export const SCENE_COLORS = {
  background: '#0c1016',
  /** A tray of the 2D schematic, and a node's board of the 3D scene. */
  tray: '#151b24',
  chip: '#222b38',
  /** The plate of an SEngine, on its chip. */
  sengine: '#313d50',
  chipSelected: '#3a4a63',
  core: '#8e9bad',
  coreDim: '#56616f',
  coreHover: '#e7ecf3',
  coreSelected: '#f7b041',
  label: '#d5dbe4',
  labelMuted: '#8a94a3',
  highlight: '#ffffff',
} as const;

export type ScaleKey =
  | 'core_latency_cycles'
  | 'core_bandwidth_gbps'
  | 'chip_latency_cycles'
  | 'chip_bandwidth_gbps';

/** One hue per value definition, from light (cheap or fast) to dark (expensive or slow). */
const RAMPS: Record<ScaleKey, readonly [string, string]> = {
  core_latency_cycles: ['#fdebc8', '#9c4a08'],
  core_bandwidth_gbps: ['#fbdde8', '#b93567'],
  chip_latency_cycles: ['#dce9fb', '#1d5fc4'],
  chip_bandwidth_gbps: ['#d3f1e8', '#0b7a63'],
};

/** Latency is better when lower and bandwidth when higher; light always means better. */
const LOWER_IS_LIGHT: Record<ScaleKey, boolean> = {
  core_latency_cycles: true,
  core_bandwidth_gbps: false,
  chip_latency_cycles: true,
  chip_bandwidth_gbps: false,
};

/**
 * Colour ranges of the links inside a chip in the scene. The chip-to-chip ranges and the range
 * of the chip heatmap come from the upstream figures (`extras.heatmap_scales`); upstream has no
 * scene, so these two are this view's choice: round numbers around the four class values.
 */
export const SCENE_CORE_DOMAIN = {
  core_latency_cycles: [2000, 3500],
  core_bandwidth_gbps: [250, 450],
} as const;

const toHex = (color: string): string => {
  const channels = /^rgb\((?<red>\d+), (?<green>\d+), (?<blue>\d+)\)$/u.exec(color)?.groups;
  if (!channels) return color;
  return `#${[channels.red, channels.green, channels.blue]
    .map((part) => Number(part).toString(16).padStart(2, '0'))
    .join('')}`;
};

/** Position of a value on its ramp: 0 at the light end, 1 at the dark end, clamped. */
export function rampPosition(scale: ScaleKey, value: number, domain: readonly [number, number]) {
  const share = (value - domain[0]) / (domain[1] - domain[0]);
  const position = LOWER_IS_LIGHT[scale] ? share : 1 - share;
  return Math.max(0, Math.min(1, position));
}

/** The colour of a value on its scale, as #rrggbb. Values outside the domain take its end. */
export function rampColor(
  scale: ScaleKey,
  value: number,
  domain: readonly [number, number],
): string {
  const [light, dark] = RAMPS[scale];
  return toHex(interpolateLab(light, dark)(rampPosition(scale, value, domain)));
}

/** Whether light means a low value on this scale (latency) or a high one (bandwidth). */
export const lowIsLight = (scale: ScaleKey) => LOWER_IS_LIGHT[scale];

/** Relative luminance of #rrggbb, 0 to 1 (WCAG). */
export function luminance(hex: string): number {
  const channel = (offset: number) => {
    const value = Number.parseInt(hex.slice(offset, offset + 2), 16) / 255;
    return value <= 0.03928 ? value / 12.92 : ((value + 0.055) / 1.055) ** 2.4;
  };
  return 0.2126 * channel(1) + 0.7152 * channel(3) + 0.0722 * channel(5);
}

const INK = { dark: '#10151c', light: '#ffffff' } as const;
const contrast = (a: number, b: number) => (Math.max(a, b) + 0.05) / (Math.min(a, b) + 0.05);

/** Text colour on a filled heatmap cell: whichever of the two inks contrasts more with it. */
export function textOn(fill: string): string {
  const level = luminance(fill);
  return contrast(level, luminance(INK.dark)) >= contrast(level, luminance(INK.light))
    ? INK.dark
    : INK.light;
}
