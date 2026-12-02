/**
 * The chart cast: Minecraft mobs that live on the plot and read the data. The chart is The End.
 *
 * - Ender Dragon: the highest points stand on obsidian pillars with End crystals (behind the
 *   data); the dragon perches on the highest point, circles that point now and
 *   then, and swoops along the leading line trailing dragon's breath on a model change. A boss
 *   bar on the card's top edge is the leader's value as a share of the y-axis height. Hovering a
 *   pillar's point beams its crystal to the dragon; clicking it pops the crystal.
 * - Steve walks the leading line, Alex the second: they stand on the line between markers and
 *   step block by block. A hovered point near them is mined (pickaxe swing); a click places a
 *   block beside it.
 * - Creeper: hops between stock markers, stalks the pinned or hovered point, and blows a crater.
 * - Enderman: carries the colour of a real marker and teleports to a hovered or pinned point.
 * - Ambient: a pig, sheep or chicken grazes on the x-axis between ticks (zombie at night, in the
 *   dark palette); a villager trades from a plotted marker when the y metric is a cost one.
 *
 * Every element is pointer-events: none and carries data-chart-cast. Positions are read from the
 * chart's own point layer (scatterPoints), rendered SVG paths and axis domains;
 * travel is transform and opacity only, in block steps. Reduced motion keeps the still poses.
 * The returned cleanup removes every node, listener and timer.
 */
import type { InferenceData } from '@/components/inference/types';
import { scatterSeriesKey } from '@/components/inference/utils/point-identity';
import { formatHoverValue } from '@/components/inference/utils/tooltipUtils';
import { getHardwareConfig } from '@/lib/catalog/constants';
import {
  POINT_HIT_AREA_CLASS,
  POINTS_JOINED_ATTRIBUTE,
} from '@/lib/d3-chart/layers/canvas-point-registry';
import type { CanvasPointLayerElement } from '@/lib/d3-chart/layers/canvas-points';
import { formatPerfRatio } from '@/lib/d3-chart/layers/perf-ruler';
import { isChartZoomed } from '@/lib/d3-chart/zoom-state';
import { getDisplayLabel } from '@/lib/shared/utils';
import {
  captureLeaderArtContext,
  clearChartArtProof,
  clearLeaderArtProof,
  markPaintedArt,
  markPropArt,
  type PaintLifetime,
} from './minecraft-art-paint';
import { afterFrame, watchFlightLabels } from './minecraft-flight-labels';

const CANVAS_POINT_LAYER_SELECTOR = '.canvas-point-layer';

const CAST = '/decorative/minecraft/cast/';
const IP = '/decorative/minecraft/ip/';
const SVG_NS = 'http://www.w3.org/2000/svg';
const CHART_SELECTOR = "main [data-testid='d3-chart-svg']";
const TOOLTIP_SELECTOR = '[data-chart-tooltip]';
const TRACK_SELECTOR = '.roofline-path, .overlay-roofline-path';
const LAYOUT_CHANGES = `${TRACK_SELECTOR}, .canvas-point-layer, .x-axis .domain, .y-axis .domain, .known-issue-annotation`;
/** One block of the grid everything snaps to, in CSS pixels. */
const BLOCK = 8;
const SHY_PX = 50;
const MAX_MOVING = 3;
/** The page fly-over's animated sprite, already loaded with the theme: the dragon in flight. */
const DRAGON_FLY = '/decorative/minecraft/ender-dragon.gif';
const CREEPER_WAIT_MS = 3000;
const POINT_DETAILS_SELECTOR = "[data-testid='point-details-panel']";
export const CHART_SELECTION = [
  "[data-testid='model-selector']",
  "[data-testid='scenario-selector']",
  "[data-testid='precision-multiselect']",
  "[data-testid='x-axis-mode-selector']",
  "[data-testid='xaxis-metric-selector']",
  "[data-testid='yaxis-metric-selector']",
  "[data-testid='inference-run-context']",
  '#date-picker',
  "[data-testid='gpu-multiselect']",
].join(', ');
const encounterArt: Record<string, string> = {
  'water-bucket-clutch': `${IP}steve.webp`,
  'water-bucket': `${IP}water-bucket.webp`,
  'chicken-jockey': `${IP}chicken-jockey.webp`,
  'allay-gift': `${IP}diamond.webp`,
  'zombie-siege': `${CAST}zombie.webp`,
  'diamonds-advancement': `${IP}diamond-pickaxe.webp`,
  'pearl-throw': `${IP}ender-pearl.webp`,
  'removed-herobrine': `${IP}herobrine.webp`,
  'totem-revival': `${IP}totem.webp`,
  'villager-offer': `${IP}villager.webp`,
  'boat-clutch': `${CAST}oak-boat.webp`,
  'boat-steve': `${IP}steve.webp`,
  'legend-theft': `${IP}enderman.webp`,
  'sheep-dye': `${CAST}sheep.webp`,
  'villager-census': `${IP}villager.webp`,
  'creeper-reset': `${IP}creeper.webp`,
  'ghast-volley': `${CAST}ghast.webp`,
  'sniffer-archive': `${CAST}sniffer.webp`,
  'villager-market': `${IP}villager.webp`,
  'enderman-swap': `${IP}enderman.webp`,
  'bee-pollination': `${CAST}pollen-bee.webp`,
  'phantom-swoop': `${CAST}phantom.webp`,
  'fox-bargain': `${CAST}fox.webp`,
  'slime-frontier': `${CAST}slime.webp`,
};

type Name =
  | 'ender dragon'
  | 'steve'
  | 'alex'
  | 'creeper'
  | 'enderman'
  | 'villager'
  | 'pig'
  | 'sheep'
  | 'chicken'
  | 'zombie'
  | 'skeleton';

const ART: Record<Name, { src: string; ratio: number; scale?: number }> = {
  // The dragon is the star: 138 px wide at 1440, 88 at 390 (the brief's size exception).
  'ender dragon': {
    src: `${CAST}ender-dragon-perch.webp`,
    ratio: 296 / 229,
    scale: 1.9,
  },
  steve: { src: `${IP}steve.webp`, ratio: 115 / 240 },
  alex: { src: `${IP}alex.webp`, ratio: 115 / 240 },
  creeper: { src: `${IP}creeper.webp`, ratio: 118 / 240 },
  enderman: { src: `${IP}enderman.webp`, ratio: 228 / 240, scale: 1.2 },
  villager: { src: `${IP}villager.webp`, ratio: 121 / 240 },
  pig: { src: `${CAST}pig.webp`, ratio: 104 / 96, scale: 0.6 },
  sheep: { src: `${CAST}sheep.webp`, ratio: 82 / 96, scale: 0.65 },
  chicken: { src: `${CAST}chicken.webp`, ratio: 80 / 96, scale: 0.5 },
  zombie: { src: `${CAST}zombie.webp`, ratio: 86 / 144 },
  skeleton: { src: `${CAST}skeleton.webp`, ratio: 65 / 144 },
};

export interface ChartCastHooks {
  /** Plays through the theme's sound set (gesture gate and mute live there). */
  play: (file: string, volume: number) => void;
  playPlacement?: (file: string, volume: number) => void;
  locale: () => 'en' | 'zh';
  /** The creeper blew a crater; `hit` is how many markers sit within the blast. */
  onBlast?: (hit: number) => void;
  castBlastCaption?: () => boolean;
  onReset?: () => void;
  onScene?: (id: 'risingLeader' | 'freeTheEnd' | 'beaconLit', text?: string) => void;
}

interface Pt {
  x: number;
  y: number;
  color: string;
  opacity: number;
  key: string;
  hw: string;
  series: string;
  date: string;
  value: number | undefined;
  measuredX: number | undefined;
  p99: number | undefined;
  ttft: number | undefined;
  e2e: number | undefined;
  power: number | undefined;
  chips: number | undefined;
  concurrency: number | undefined;
  hostedCost: number | undefined;
}
const measured = (q: Pt): q is Pt & { value: number } => Number.isFinite(q.value);

interface XY {
  x: number;
  y: number;
}
const screenDistance = (a: XY, b: XY) => Math.hypot(a.x - b.x, a.y - b.y);

interface Rect {
  l: number;
  t: number;
  r: number;
  b: number;
}
const pendingNames = {
  warden: { en: 'Warden woke', zh: '监守者苏醒了' },
  ghast: { en: 'Ghast appeared', zh: '恶魂出现了' },
  anvil: { en: 'Anvil ready', zh: '铁砧就绪了' },
  'elder-guardian': { en: 'Elder Guardian appeared', zh: '远古守卫者出现了' },
  piglin: { en: 'Piglin wants to trade', zh: '猪灵想要交易' },
  blaze: { en: 'Blaze appeared', zh: '烈焰人出现了' },
  sniffer: { en: 'Sniffer found a run', zh: '嗅探兽找到了记录' },
  'water-bucket-clutch': {
    en: 'Steve used a water bucket',
    zh: '史蒂夫用水桶落地',
  },
  'chicken-jockey': { en: 'Chicken Jockey appeared', zh: '鸡骑士出现了' },
  'wandering-trader': { en: 'Wandering Trader arrived', zh: '流浪商人到了' },
  allay: { en: 'Allay has a delivery', zh: '悦灵送来读数' },
  'charged-creeper': { en: 'Charged Creeper appeared', zh: '闪电苦力怕出现了' },
  'pollen-bee': { en: 'Bee found pollen', zh: '蜜蜂采到花粉了' },
  'axolotl-bucket': { en: 'Axolotl in a bucket', zh: '桶里有美西螈' },
  'flying-pig': { en: 'When Pigs Fly', zh: '当猪飞的时候' },
  jukebox: { en: 'Jukebox changed disc', zh: '唱片机换了唱片' },
  'taking-inventory': { en: 'Taking Inventory', zh: '打开物品栏' },
  'zombie-siege': { en: 'Zombie siege', zh: '僵尸围城' },
  'diamonds-advancement': { en: 'Diamonds!', zh: '钻石！' },
  'pearl-throw': { en: 'Ender pearl thrown', zh: '末影珍珠已掷出' },
  'removed-herobrine': { en: 'Removed Herobrine', zh: '已移除 Herobrine' },
  'totem-revival': { en: 'Totem of Undying', zh: '不死图腾' },
  'villager-offer': { en: 'Villager has an offer', zh: '村民想要交易' },
  shulker: { en: 'Shulker used Levitation', zh: '潜影贝施加了漂浮' },
  'dragon-breath': {
    en: 'Ender Dragon used Dragon’s Breath',
    zh: '末影龙喷出了龙息',
  },
  'frontier-wolf': { en: 'Wolf found the frontier', zh: '狼找到了帕累托前沿' },
  'ruler-shears': { en: 'Shears snipped a ruler', zh: '剪刀剪断了标尺' },
  'ghast-volley': { en: 'Ghast sent a fireball', zh: '恶魂发射了火球' },
  'strider-lava': {
    en: 'Strider found the low-cost path',
    zh: '炽足兽找到了最低成本路线',
  },
  'sniffer-archive': {
    en: 'Sniffer found an older run',
    zh: '嗅探兽找到了更早的记录',
  },
  'armadillo-roll': {
    en: 'Armadillo found the flattest segment',
    zh: '犰狳找到了最平缓的线段',
  },
};
type SwitchEncounter = keyof typeof pendingNames;
const chartLineMoments = [
  'ghast-volley',
  'strider-lava',
  'sniffer-archive',
  'armadillo-roll',
] as const;
type ChartLineMoment = (typeof chartLineMoments)[number];
const lineStudies = [
  'villager-market',
  'enderman-swap',
  'bee-pollination',
  'phantom-swoop',
  'fox-bargain',
  'slime-frontier',
] as const;
type LineStudy = (typeof lineStudies)[number];
const isChartLineMoment = (id: string) =>
  chartLineMoments.some((moment) => id === moment) || lineStudies.some((moment) => id === moment);
const plotEncores = [
  'boat-clutch',
  'legend-theft',
  'nether-gate',
  'sheep-dye',
  'villager-census',
  'creeper-reset',
] as const;
type PlotEncore = (typeof plotEncores)[number];
const isPlotEncore = (id: string) => plotEncores.some((encore) => encore === id);
type GuardedPlotMoment =
  | PlotEncore
  | ChartLineMoment
  | LineStudy
  | 'frontier-wolf'
  | 'ruler-shears';
const isGuardedPlotMoment = (id: string) =>
  id === 'frontier-wolf' || id === 'ruler-shears' || isPlotEncore(id) || isChartLineMoment(id);
type StockMoment =
  | 'taking-inventory'
  | 'zombie-siege'
  | 'diamonds-advancement'
  | 'pearl-throw'
  | 'removed-herobrine'
  | 'totem-revival'
  | 'villager-offer'
  | 'shulker'
  | 'dragon-breath';
interface Actor {
  name: Name;
  el: HTMLDivElement;
  img: HTMLImageElement;
  w: number;
  h: number;
  /** Card-relative top-left. */
  x: number;
  y: number;
  moving: number;
  motion?: Animation;
}

interface DragonProofHover {
  pending: () => boolean;
  start: (until: number) => void;
  end: () => void;
}

const T = {
  boss: { en: 'Ender Dragon', zh: '末影龙' },
  crystals: { en: 'Crystals: ', zh: '水晶：' },
  hrmm: { en: 'Hrmm', zh: '嗯哼（Hrmm）' },
  trade: {
    en: (chip: string, price: string) => `1 emerald = $${price}/chip/hr · ${chip}`,
    zh: (hardware: string, price: string) => `1 颗绿宝石 = 每芯片每小时 $${price} · ${hardware}`,
  },
  redstone: { en: 'Redstone', zh: '红石信号' },
  elytra: {
    en: (series: string, n: number) =>
      `Elytra · ${series} · ${n} ${n === 1 ? 'rocket' : 'rockets'}`,
    zh: (series: string, n: number) => `鞘翅 · ${series} · ${n} 枚烟花火箭`,
  },
  breath: {
    en: (n: number) => `Dragon’s breath · ${n} non-optimal ${n === 1 ? 'point' : 'points'}`,
    zh: (n: number) => `龙息 · ${n} 个非最优点`,
  },
  perch: { en: 'New perch', zh: '新的落脚点' },
  egg: { en: 'Dragon Egg', zh: '龙蛋' },
};

function reduced() {
  return window.matchMedia('(prefers-reduced-motion: reduce)').matches;
}
const snap = (v: number) => Math.round(v / BLOCK) * BLOCK;
const positive = (value?: number) =>
  typeof value === 'number' && Number.isFinite(value) && value > 0;
const seconds = new Intl.NumberFormat('en-US', {
  minimumFractionDigits: 2,
  maximumFractionDigits: 2,
});
const dollars = new Intl.NumberFormat('en-US', {
  style: 'currency',
  currency: 'USD',
  minimumFractionDigits: 2,
  maximumFractionDigits: 3,
});
const slopeFormat = new Intl.NumberFormat('en-US', {
  maximumFractionDigits: 0,
  useGrouping: true,
});

function encounterPlate(
  title: string,
  rows: [string, string, string, string?][],
  shortTitle = title.split(' · ')[0],
) {
  const caption = document.createElement('div');
  caption.className = 'mc-encounter-plate';
  const heading = document.createElement('div');
  heading.className = 'mc-encounter-title';
  const titleText = document.createElement('span');
  titleText.className = 'mc-encounter-full-title';
  titleText.textContent = title;
  heading.append(titleText);
  heading.dataset.shortTitle = shortTitle;
  const units = new Set(rows.map((row) => row[2]));
  if (units.size === 1) caption.dataset.sharedUnit = [...units][0];
  caption.append(heading);
  for (const [run, value, unit, shortRun] of rows) {
    const row = document.createElement('div');
    row.className = 'mc-encounter-row';
    const runName = document.createElement('span');
    runName.className = 'mc-encounter-run';
    runName.textContent = run;
    const reading = document.createElement('span');
    reading.className = 'mc-encounter-reading';
    if (shortRun) reading.dataset.shortRun = shortRun;
    const number = document.createElement('span');
    number.className = 'mc-encounter-value';
    number.textContent = value;
    number.dataset.mcValue = value;
    const suffix = document.createElement('span');
    suffix.className = 'mc-encounter-unit';
    suffix.textContent = ` ${unit}`;
    reading.append(number, suffix);
    row.append(runName, reading);
    caption.append(row);
  }
  return caption;
}

function inPlot(q: XY, plot: Rect) {
  return q.x >= plot.l - 1 && q.x <= plot.r + 1 && q.y >= plot.t - 1 && q.y <= plot.b + 1;
}

export function plotRect(svg: SVGSVGElement): Rect | null {
  const x = svg.querySelector('.x-axis .domain')?.getBoundingClientRect();
  const y = svg.querySelector('.y-axis .domain')?.getBoundingClientRect();
  if (x && y && x.width > 40 && y.height > 40)
    return { l: x.left, r: x.right, t: y.top, b: y.bottom };
  const s = svg.getBoundingClientRect();
  if (s.width < 80 || s.height < 60) return null;
  return { l: s.left + 50, r: s.right - 10, t: s.top + 10, b: s.bottom - 40 };
}

function phonePlotCeiling() {
  if (innerWidth >= 640) return 0;
  return Math.max(
    0,
    document.querySelector('.vt-site-header')?.getBoundingClientRect().bottom ?? 0,
  );
}

function visiblePlotFraction(p: Rect) {
  return (
    (Math.max(0, Math.min(innerWidth, p.r) - Math.max(0, p.l)) *
      Math.max(0, Math.min(innerHeight, p.b) - Math.max(phonePlotCeiling(), p.t))) /
    ((p.r - p.l) * (p.b - p.t))
  );
}

function readPoints(svg: SVGSVGElement, includeDimmed = false): Pt[] {
  const layer = svg.querySelector<CanvasPointLayerElement>(CANVAS_POINT_LAYER_SELECTOR);
  const list = layer?.scatterPoints?.() ?? [];
  return list
    .filter((p) => p.opacity > (includeDimmed ? 0 : 0.5))
    .map((p) => {
      const d = p.datum as Partial<InferenceData>;
      const hw = String(d?.hwKey ?? p.attrs['data-hw-key'] ?? '');
      return {
        x: p.clientX,
        y: p.clientY,
        color: p.color,
        opacity: p.opacity,
        key: p.key,
        hw,
        series: d?.precision
          ? scatterSeriesKey({
              hwKey: hw,
              precision: d.precision,
              powerVariant: d.powerVariant,
            })
          : hw || p.color,
        date: d?.date ?? '',
        value: d?.y,
        measuredX: d?.x,
        p99: d?.p99_ttft,
        ttft: d?.median_ttft,
        e2e: d?.median_e2el,
        power: d?.avg_power_w,
        chips: d?.physicalChips ?? d?.tp,
        concurrency: d?.conc,
        hostedCost: d?.costh?.y,
      };
    });
}

/** Invert the rendered D3 axis in its own user space, before stock clears the ruler. */
function rulerEndpoints(svg: SVGSVGElement, line: SVGLineElement, lineMatrix: DOMMatrix) {
  const axis = svg.querySelector<SVGGElement>('.y-axis') as
    | (SVGGElement & { __axis?: (value: number) => number })
    | null;
  const project = axis?.__axis;
  const axisMatrix = axis?.getScreenCTM();
  if (!project || !axisMatrix) return null;
  const ticks = [...axis!.querySelectorAll<SVGGElement & { __data__?: unknown }>('.tick')]
    .map((tick) => tick.__data__)
    .filter((value): value is number => typeof value === 'number' && Number.isFinite(value));
  const positiveTicks = ticks.filter((value) => value > 0);
  if (positiveTicks.length === 0) return null;
  const lineToAxis = axisMatrix.inverse().multiply(lineMatrix);
  const x = line.x1.baseVal.value;
  const first = new DOMPoint(x, line.y1.baseVal.value).matrixTransform(lineToAxis).y;
  const second = new DOMPoint(x, line.y2.baseVal.value).matrixTransform(lineToAxis).y;
  const invert = (y: number) => {
    const logarithmic = !Number.isFinite(project(0));
    let lo = logarithmic ? Math.min(...positiveTicks) : 0;
    let hi = Math.max(...positiveTicks) * 2;
    const direction = Math.sign(project(hi) - project(lo));
    const d = (raw: number) => direction * (project(raw) - y);
    if (logarithmic) {
      for (let i = 0; i < 64 && d(lo) > 0; i++) lo /= 2;
    }
    for (let i = 0; d(hi) < 0 && i < 64; i++) hi *= 2;
    if (!direction || !(d(lo) <= 0 && d(hi) >= 0)) return NaN;
    for (let i = 0; i < 64; i++) {
      const mid = lo + (hi - lo) / 2;
      if (d(mid) < 0) lo = mid;
      else hi = mid;
    }
    return lo + (hi - lo) / 2;
  };
  const endpoints = [invert(first), invert(second)];
  if (!endpoints.every((value) => Number.isFinite(value) && value > 0)) return null;
  return endpoints;
}

function pointLayout(points: Pt[], plot: Rect) {
  return points
    .map((q) => `${q.key}:${Math.round((q.x - plot.l) * 4)},${Math.round((q.y - plot.t) * 4)}`)
    .join(';');
}

/** Stock selection text; opening a menu or moving the pointer does not change it. */
export function chartSelectionContext() {
  return JSON.stringify([
    location.pathname,
    ...[...document.querySelectorAll(CHART_SELECTION)].map((node) => node.textContent?.trim()),
  ]);
}

function paintedGuides(svg: SVGSVGElement) {
  // scatterPoints exposes target coordinates. Read the live SVG guides too:
  // D3 animates their paths alongside the canvas points.
  const paths = [...svg.querySelectorAll(TRACK_SELECTOR)].map((p) => p.getAttribute('d'));
  const ticks = [...svg.querySelectorAll('.y-axis .tick')].map((p) => p.getAttribute('transform'));
  return `${paths.join(';')}|${ticks.join(';')}`;
}

/** Observe an attached, painted layout through consecutive frames, not elapsed time alone. */
export function afterPaintSettles(
  read: () => { svg: SVGSVGElement; layout: string } | undefined,
  ready: (svg: SVGSVGElement) => void,
) {
  const deadline = performance.now() + 6000;
  let frame = 0;
  let previous: ReturnType<typeof read>;
  let stableSince = 0;
  let frames = 0;
  const observe = (now: number) => {
    if (now > deadline) return;
    const sample = read();
    if (sample && sample.svg === previous?.svg && sample.layout === previous.layout) {
      if (++frames >= 3 && now - stableSince >= 100) {
        ready(sample.svg);
        return;
      }
    } else {
      stableSince = now;
      frames = 0;
    }
    previous = sample;
    frame = requestAnimationFrame(observe);
  };
  frame = requestAnimationFrame(observe);
  return () => cancelAnimationFrame(frame);
}

export function modelChartLayout(svg: SVGSVGElement) {
  const plot = plotRect(svg);
  if (!plot) return;
  const points = readPoints(svg).filter((q) => measured(q) && inPlot(q, plot));
  if (points.length === 0) return;
  return {
    rows: points.map((q) => `${q.key}:${q.measuredX}:${q.value}`).join(';'),
    layout: `${pointLayout(points, plot)}|${paintedGuides(svg)}`,
  };
}

export interface ChartCast {
  (): void;
  swoop: () => void;
  rebuild: () => void;
  resetZoom: (svg: SVGSVGElement) => void;
  enderTake: (color: string) => void;
  changeDisc: (svg: SVGSVGElement, model: string) => void;
  checkCaptionSelection: () => void;
  captureReading: (svg: SVGSVGElement) => (() => boolean) | undefined;
}

interface CueChannel {
  clear?: () => void;
  held?: string;
  retiredForExport?: boolean;
  waiting?: { owner: Stage; id: string; show: () => void }[];
}

function advanceCueChannel(channel: CueChannel) {
  if (!channel.waiting) return;
  channel.waiting = channel.waiting.filter(
    ({ owner }) => owner.svg.isConnected && owner.card.isConnected,
  );
  while (channel.waiting.length > 0 && !channel.clear) channel.waiting.shift()?.show();
}

const PERCH_FLIGHT_MS = 1050;
const PERCH_PROOF_HOVER_MS = 1500;
const PERCH_CAPTION_MS = 1800;
const END_DEFEAT_MS = 2500;
const isBossCaption = (id: string) => id === 'wither' || id === 'egg';

export function mountChartCast(input: ChartCastHooks): ChartCast {
  // One voice for the whole cast: a new sound inside 700 ms of the last one is dropped.
  let lastSound = 0;
  const hooks: ChartCastHooks = {
    ...input,
    play: (file, volume) => {
      const now = performance.now();
      if (now - lastSound < 700) return;
      lastSound = now;
      input.play(file, volume);
    },
  };
  const stages = new Map<SVGSVGElement, Stage>();
  const cueChannel: CueChannel = {};
  let disposed = false;
  let playingCat = false;

  const scan = () => {
    if (disposed || document.hidden) return;
    const svgs = [...document.querySelectorAll<SVGSVGElement>(CHART_SELECTOR)].filter(
      (svg) => !svg.closest("[id$='-export']"),
    );
    for (const [svg, stage] of stages)
      if (!svg.isConnected || !svgs.includes(svg)) {
        stage.dispose();
        stages.delete(svg);
      }
    svgs.forEach((svg, index) => {
      let stage = stages.get(svg);
      if (!stage) {
        const card = svg.closest<HTMLElement>("[data-slot='card']");
        if (!card) return;
        stage = new Stage(svg, card, index === 0, hooks, cueChannel);
        stages.set(svg, stage);
      }
      stage.tick();
    });
  };
  let interval: number | undefined;
  const first = window.setTimeout(scan, 300);
  const onVisible = () => {
    window.clearInterval(interval);
    if (!document.hidden) {
      scan();
      interval = window.setInterval(scan, 1000);
    }
  };
  if (!document.hidden) interval = window.setInterval(scan, 1000);
  document.addEventListener('visibilitychange', onVisible);

  const api = () => {
    for (const stage of stages.values()) if (stage.main) return stage;
    return null;
  };
  const onChartOption = (event: MouseEvent | KeyboardEvent) => {
    if (event instanceof KeyboardEvent && event.key !== 'Enter' && event.key !== ' ') return;
    const target = event.target;
    if (!(target instanceof Element)) return;
    const quick = target.closest<HTMLButtonElement>(
      "[data-testid='quick-filters-dialog'] button[data-testid^='quick-filter-'][aria-pressed]",
    );
    if (quick && event.type === 'click' && !quick.disabled) {
      api()?.watchLineMoment(
        'sniffer-archive',
        () => !document.querySelector("[data-testid='quick-filters-dialog']"),
      );
      return;
    }
    const option = target.closest<HTMLElement>('[data-value]');
    if (!option?.dataset.value || !option.closest('[role="listbox"], [role="grid"]')) return;
    const value = option.dataset.value;
    const xAxis = option.dataset.testid?.startsWith('x-axis-mode-');
    const axis = xAxis ? 'x-axis-mode-selector' : 'yaxis-metric-selector';
    if (!xAxis && !value.startsWith('y_cost')) return;
    const trigger = document.querySelector<HTMLElement>(
      `[data-testid='${axis}'][aria-expanded='true']`,
    );
    const menu = trigger?.getAttribute('aria-controls');
    if (
      !trigger ||
      !menu ||
      !document.querySelector(`#${CSS.escape(menu)}`)?.contains(option) ||
      trigger.dataset.value === value
    )
      return;
    const stage = api();
    const ready = () =>
      trigger.isConnected &&
      trigger.dataset.value === value &&
      trigger.getAttribute('aria-expanded') !== 'true';
    const follow =
      xAxis && value === 'e2e'
        ? 'phantom-swoop'
        : value === 'y_costhOutput'
          ? 'villager-market'
          : value === 'y_costhi'
            ? 'fox-bargain'
            : undefined;
    stage?.watchLineMoment(xAxis ? 'armadillo-roll' : 'strider-lava', ready, follow);
  };
  document.addEventListener('click', onChartOption, true);
  document.addEventListener('keydown', onChartOption, true);
  return Object.assign(
    () => {
      disposed = true;
      window.clearInterval(interval);
      window.clearTimeout(first);
      document.removeEventListener('visibilitychange', onVisible);
      document.removeEventListener('click', onChartOption, true);
      document.removeEventListener('keydown', onChartOption, true);
      for (const stage of stages.values()) stage.dispose();
      stages.clear();
    },
    {
      /** A model or metric change: the dragon swoops along the leading line. */
      swoop: () => api()?.swoop(),
      rebuild: () => api()?.rebuild(),
      resetZoom: (svg: SVGSVGElement) => stages.get(svg)?.recoverRuns('removed-herobrine'),
      /** The hover-stare egg: the Enderman takes that block. */
      enderTake: (color: string) => api()?.enderTake(color),
      changeDisc: (svg: SVGSVGElement, model: string) => {
        scan();
        const stage = stages.get(svg);
        if (!stage) return;
        playingCat = !playingCat;
        stage.changeDisc(model, playingCat ? 'cat' : 'blocks');
      },
      checkCaptionSelection: () => {
        for (const stage of stages.values()) stage.checkCaptionSelection();
        if (
          cueChannel.retiredForExport &&
          !document.querySelector("[data-testid='export-png-button']")
        ) {
          delete cueChannel.retiredForExport;
          advanceCueChannel(cueChannel);
        }
      },
      captureReading: (svg: SVGSVGElement) => stages.get(svg)?.captureReading(),
    },
  );
}

class Stage {
  layer: HTMLDivElement;
  back: SVGGElement | null = null;
  dragonLayer: SVGForeignObjectElement | null = null;
  boss: HTMLDivElement | null = null;
  bossKey = '';
  actors = new Map<Name, Actor>();
  pillars: (Pt & { crystal: HTMLImageElement; popped: boolean })[] = [];
  popped = new Set<string>();
  timers = new Set<number>();
  pinPaintFrames = new Set<number>();
  sig = '';
  plot: Rect | null = null;
  pts: Pt[] = [];
  leader: Pt[] = [];
  second: Pt[] = [];
  steveAt = 0.22;
  alexAt = 0.68;
  steveStep = 1;
  alexStep = -1;
  tracks = new WeakMap<SVGPathElement, { d: string; local: XY[]; sig: string; points: XY[] }>();
  pointsKey = '';
  creeperAt = '';
  endermanAt = '';
  ticks = 0;
  pointer: { x: number; y: number; since: number } | null = null;
  stalking = false;
  lastTeleport = 0;
  carriedUntil = 0;
  hoverCarry = '';
  miningRun = 0;
  beam: HTMLDivElement | null = null;
  lastDig = 0;
  lastHoverRead = -Infinity;
  craterAt: { x: number; y: number } | null = null;
  placing = false;
  wasZoomed = false;
  won = false;
  beacon: HTMLDivElement | null = null;
  redstone: HTMLDivElement | null = null;
  redstoneText: HTMLSpanElement | null = null;
  villagerText: HTMLSpanElement | null = null;
  previousPin = '';
  golemArmed = false;
  merchant: HTMLDivElement | null = null;
  activeCue: {
    plate: HTMLDivElement;
    point: Pt;
    dy: number;
    until: number;
    selection: string;
    plotData: string;
    cardOffset?: XY;
  } | null = null;
  cuePoints: Pt[] = [];
  followThroughUntil = 0;
  discSequence = 0;
  leaderSequence = 0;
  eggUntil = 0;
  queuedTrade: Pt | null = null;
  depthNodes = new Map<string, HTMLElement>();
  pendingEncounter: {
    id: SwitchEncounter;
    selection: string;
    cancel: () => void;
    fit: (plot: Rect) => void;
  } | null = null;
  switchSequence = 0;
  emptyTerrain: HTMLDivElement | null = null;
  tradeKey = '';
  tradePoint = '';
  tradeFrame?: () => void;
  hoverFrame?: () => void;
  tradePointer = { x: 0, y: 0 };
  egg: HTMLDivElement | null = null;
  eggKey = '';
  breathBefore: { points: Pt[]; x: number; y: number; time: number } | null = null;
  stalkingKey = '';
  zoomObserver: MutationObserver | null = null;
  geometryObserver: MutationObserver;
  geometryResize: ResizeObserver;
  geometryFrame = 0;
  perchLegend: HTMLElement | null = null;
  perchLegendBox: DOMRect | undefined;
  focusKey = '';
  earlierPin = '';
  allayDelivery = '';
  logChange = 0;
  controlPaint = new Map<string, () => void>();
  legendReadTimer = 0;
  restoredLegend: { series: string; time: number } | undefined;
  chartActivity = 0;
  pinnedBait: {
    ring: Element;
    transform: string | null;
    since: number;
  } | null = null;
  at = { x: 0, y: 0 };
  cardBounds = { left: 0, top: 0, width: 0, height: 0 };

  svg: SVGSVGElement;
  card: HTMLElement;
  main: boolean;
  hooks: ChartCastHooks;
  cueChannel: CueChannel;

  constructor(
    svg: SVGSVGElement,
    card: HTMLElement,
    main: boolean,
    hooks: ChartCastHooks,
    cueChannel: CueChannel,
  ) {
    this.svg = svg;
    this.card = card;
    this.main = main;
    this.hooks = hooks;
    this.cueChannel = cueChannel;
    card.dataset.mcCast = '';
    this.layer = document.createElement('div');
    this.layer.className = 'mc-cast-layer no-export';
    this.layer.setAttribute('aria-hidden', 'true');
    card.append(this.layer);
    card.addEventListener('pointermove', this.onMove, { passive: true });
    card.addEventListener('pointerleave', this.onLeave, { passive: true });
    svg.addEventListener('click', this.onClick, {
      passive: true,
      capture: true,
    });
    this.geometryObserver = new MutationObserver((records) => {
      if (
        records.some(({ target, addedNodes, removedNodes }) => {
          const el = target instanceof Element ? target : target.parentElement;
          if (el?.matches(LAYOUT_CHANGES)) return true;
          if (this.activeCue && el?.classList.contains(POINT_HIT_AREA_CLASS)) return true;
          const caption = this.activeCue?.plate.dataset.scene;
          if (
            (caption === 'pollen-bee' || caption === 'wandering-trader') &&
            el?.matches('.line-label, .line-label .ll-bg')
          )
            return true;
          return [...addedNodes, ...removedNodes].some(
            (node) =>
              node instanceof Element &&
              (node.matches(LAYOUT_CHANGES) || node.querySelector(LAYOUT_CHANGES)),
          );
        })
      )
        this.scheduleGeometry();
    });
    this.geometryObserver.observe(svg, {
      subtree: true,
      childList: true,
      attributes: true,
      attributeFilter: [
        'd',
        'style',
        'transform',
        'width',
        'height',
        'data-visible',
        'x',
        'y',
        POINTS_JOINED_ATTRIBUTE,
      ],
    });
    this.geometryResize = new ResizeObserver(this.scheduleGeometry);
    this.geometryResize.observe(svg);
    this.geometryResize.observe(card);
    if (main) {
      card.addEventListener('click', this.onControls, true);
      card.addEventListener('pointerover', this.onLegendHover, {
        passive: true,
      });
      card.addEventListener('pointerup', this.onLegendTouch, { passive: true });
      card.addEventListener('change', this.onLegendChange, { passive: true });
      window.addEventListener('scroll', this.onTradeScroll, {
        capture: true,
        passive: true,
      });
      this.onZoomState();
      this.zoomObserver = new MutationObserver(this.onZoomState);
      this.zoomObserver.observe(card, {
        subtree: true,
        attributes: true,
        attributeFilter: ['disabled'],
      });
    }
  }

  later(fn: () => void, ms: number) {
    if (document.hidden) return;
    const id = window.setTimeout(() => {
      this.timers.delete(id);
      fn();
    }, ms);
    this.timers.add(id);
  }

  dispose() {
    if (this.cueChannel.waiting)
      this.cueChannel.waiting = this.cueChannel.waiting.filter((cue) => cue.owner !== this);
    this.pendingEncounter?.cancel();
    for (const timer of this.encoreTimers.values()) window.clearTimeout(timer);
    this.encoreTimers.clear();
    for (const cancel of this.controlPaint.values()) cancel();
    this.controlPaint.clear();
    this.zoomObserver?.disconnect();
    this.geometryObserver.disconnect();
    this.geometryResize.disconnect();
    window.cancelAnimationFrame(this.geometryFrame);
    this.tradeFrame?.();
    this.hoverFrame?.();
    for (const a of this.actors.values()) a.motion?.cancel();
    this.card.removeEventListener('pointermove', this.onMove);
    this.card.removeEventListener('pointerleave', this.onLeave);
    this.card.removeEventListener('click', this.onControls, true);
    this.card.removeEventListener('pointerover', this.onLegendHover);
    this.card.removeEventListener('pointerup', this.onLegendTouch);
    this.card.removeEventListener('change', this.onLegendChange);
    window.clearTimeout(this.legendReadTimer);
    if (this.main) window.removeEventListener('scroll', this.onTradeScroll, true);
    this.svg.removeEventListener('click', this.onClick, true);
    for (const id of this.timers) window.clearTimeout(id);
    this.timers.clear();
    for (const frame of this.pinPaintFrames) cancelAnimationFrame(frame);
    this.pinPaintFrames.clear();
    if (this.activeCue) this.retireCue(this.activeCue.plate);
    this.redstoneText?.remove();
    this.villagerText?.remove();
    this.layer.remove();
    this.back?.remove();
    this.dragonLayer?.remove();
    this.boss?.remove();
    delete this.card.dataset.mcCast;
  }

  get small() {
    return (this.plot ? this.plot.r - this.plot.l : 0) < 500;
  }
  get unit() {
    return this.small ? 36 : 56;
  }
  cardRect() {
    return this.card.getBoundingClientRect();
  }
  encounterPlot() {
    const p = this.plot!;
    if (innerWidth >= 640) return p;
    const t = Math.max(p.t, phonePlotCeiling());
    const b = Math.min(p.b, innerHeight);
    return t < b ? { ...p, t, b } : p;
  }

  fitPhoneNotices() {
    if (innerWidth >= 640) return;
    const svgBounds = this.svg.getBoundingClientRect();
    for (const note of this.svg.querySelectorAll<SVGAElement>('a.known-issue-annotation')) {
      const box = note.querySelector('rect');
      const [title, detail] = note.querySelectorAll('text');
      const matrix = note.getScreenCTM();
      if (!box || !title || !detail || !matrix) continue;
      const dismiss = note.nextElementSibling;
      const dismissButton = dismiss?.matches('.known-issue-dismiss')
        ? (dismiss as SVGElement)
        : null;
      const start = Number(box.getAttribute('x'));
      const end = start + Number(box.getAttribute('width'));
      const inset = Number(detail.getAttribute('x')) - start;
      const titleInset = Number(title.getAttribute('x')) - start;
      const width =
        Math.ceil(
          Math.max(
            titleInset + title.getComputedTextLength() + (dismissButton ? 16 : 0),
            inset + detail.getComputedTextLength(),
          ),
        ) + inset;
      const left = (svgBounds.left - matrix.e) / matrix.a;
      const right = Math.min(end, (svgBounds.right - matrix.e) / matrix.a - 2);
      const x = Math.max(left - inset + 2, right - width);
      const properties = {
        '--mc-note-x': `${x}px`,
        '--mc-note-width': `${width}px`,
        '--mc-note-shift': `${x - start}px`,
      };
      for (const [name, value] of Object.entries(properties))
        if (note.style.getPropertyValue(name) !== value) note.style.setProperty(name, value);
      if (dismissButton) {
        const shift = `${Math.min(right, x + width) - end}px`;
        if (dismissButton.style.getPropertyValue('--mc-dismiss-shift') !== shift)
          dismissButton.style.setProperty('--mc-dismiss-shift', shift);
      }
    }
  }

  // ------------------------------------------------------------ anchoring
  onZoomState = () => {
    const zoomed =
      isChartZoomed('interactivity_zoom_reset_chart-0') ||
      isChartZoomed('latency_zoom_reset_chart-0');
    const reset = this.wasZoomed && !zoomed;
    const changed = zoomed !== this.wasZoomed;
    this.wasZoomed = zoomed;
    if (changed) {
      clearChartArtProof();
      this.scheduleGeometry();
    }
    if (reset && !document.hidden && this.card.isConnected) {
      this.rebuild();
      this.hooks.onReset?.();
    }
  };

  /** Ignore hover, pixel motion and scrolling; only data or the stock view matters. */
  cuePlotData() {
    const controls = ['scatter-log-scale', 'scatter-hide-non-optimal', 'scatter-high-contrast'].map(
      (id) => this.card.querySelector(`[data-testid='${id}']`)?.getAttribute('aria-checked'),
    );
    const axes = ['x', 'y'].map((axis) => {
      const group = this.svg.querySelector(`.${axis}-axis`) as
        | (SVGGElement & { __axis?: (value: number) => number })
        | null;
      const project = this.wasZoomed ? group?.__axis : undefined;
      return [
        this.svg.querySelector(`.${axis}-axis-label`)?.textContent,
        ...(project ? [project(1), project(2)] : []),
      ];
    });
    return JSON.stringify([
      controls,
      axes,
      this.wasZoomed,
      [...document.querySelectorAll<HTMLElement>("[data-testid^='remove-filter-']")].map(
        (filter) => filter.dataset.testid,
      ),
      this.cuePoints.map(
        ({ key, value, measuredX, date, color, p99, ttft, e2e, power, hostedCost }) => [
          key,
          value,
          measuredX,
          date,
          color,
          p99,
          ttft,
          e2e,
          power,
          hostedCost,
        ],
      ),
    ]);
  }

  retireReading(plate: HTMLDivElement, advance = true) {
    const id = plate.dataset.scene;
    if (id) {
      this.depthNodes.get(id)?.remove();
      this.depthNodes.delete(id);
    }
    this.retireCue(plate, advance);
  }

  checkCaptionSelection() {
    const cue = this.activeCue;
    const pending = this.pendingEncounter;
    if (!cue && !pending) return;
    if (cue && this.exportMenuOpen()) {
      // The portal takes the foreground; the art keeps its original hold.
      this.cueChannel.retiredForExport = true;
      this.retireCue(cue.plate, false);
      return;
    }
    const selection = this.svg.isConnected ? chartSelectionContext() : undefined;
    if (pending && pending.selection !== selection) pending.cancel();
    if (cue && cue.selection !== selection) this.retireReading(cue.plate);
  }

  exportMenuOpen() {
    return document.querySelector("[data-testid='export-png-button']") !== null;
  }

  captureReading() {
    const selection = chartSelectionContext();
    const plotData = this.cuePlotData();
    return () =>
      this.svg.isConnected &&
      selection === chartSelectionContext() &&
      plotData === this.cuePlotData();
  }

  syncGeometry() {
    const plot = plotRect(this.svg);
    if (!plot) return false;
    this.fitPhoneNotices();
    const prevPeak = this.peak();
    const oldDragon = this.actors.get('ender dragon');
    const previousPerch = oldDragon && { x: oldDragon.x, y: oldDragon.y };
    // Legend hover dims points to 15%, but they still belong to the same reading.
    // Keep the original cast's high-opacity anchors separate from caption validity.
    this.cuePoints = readPoints(this.svg, true).filter((q) => inPlot(q, plot));
    const pts = this.cuePoints.filter((q) => q.opacity > 0.5);
    const top = pts.reduce<Pt | null>((a, p) => (!a || p.y < a.y ? p : a), null);
    const leaderChanged =
      this.main && top && prevPeak && top.series !== prevPeak.series && !this.wasZoomed;
    if (leaderChanged) clearLeaderArtProof();
    const c = this.cardRect();
    // Keep synchronous layout reads together. Actor and pillar writes later
    // in this update all use the same measured padding box.
    this.cardBounds = {
      left: this.card.clientLeft,
      top: this.card.clientTop,
      width: this.card.clientWidth,
      height: this.card.clientHeight,
    };
    const sig = [
      Math.round(plot.l - c.left),
      Math.round(plot.t - c.top),
      Math.round(plot.r - plot.l),
      Math.round(plot.b - plot.t),
      pts.length,
      top ? Math.round(top.x - c.left) : 0,
      top ? Math.round(top.y - c.top) : 0,
      top?.key ?? '',
      this.wasZoomed,
      document.documentElement.classList.contains('dark') ? 'd' : 'l',
    ].join(',');
    // Refresh client coordinates after scroll. Animation coordinates are card-relative.
    const shiftX = c.left - this.at.x;
    const shiftY = c.top - this.at.y;
    this.at = { x: c.left, y: c.top };
    for (const q of this.pillars) {
      q.x += shiftX;
      q.y += shiftY;
    }
    this.plot = plot;
    this.pendingEncounter?.fit(plot);
    this.pts = pts;
    const legend =
      this.main && innerWidth >= 768
        ? this.card.querySelector<HTMLElement>('.legend-container')
        : null;
    if (legend !== this.perchLegend) {
      if (this.perchLegend) this.geometryResize.unobserve(this.perchLegend);
      if (legend) this.geometryResize.observe(legend);
      this.perchLegend = legend;
    }
    const oldLegend = this.perchLegendBox;
    const legendBox = legend?.getBoundingClientRect();
    this.perchLegendBox = legendBox?.width && legendBox.height ? legendBox : undefined;
    this.checkCaptionSelection();
    if (this.activeCue && this.activeCue.plotData !== this.cuePlotData())
      this.retireReading(this.activeCue.plate);
    if (this.beacon || this.redstone) {
      const ring = this.svg.querySelector<SVGGElement>('.pin-ring')?.getScreenCTM();
      if (!ring || !pts.some((pt) => pt.key === this.focusKey)) {
        this.beacon?.remove();
        this.beacon = null;
        this.clearRedstone();
      }
    }
    const pointsKey = pts
      .map((q) => `${q.key}:${Math.round(q.x - c.left)},${Math.round(q.y - c.top)}`)
      .join(';');
    if (this.main && this.wasZoomed && !top) {
      if (sig !== this.sig || !this.emptyTerrain) this.stageEmptyTerrain(plot);
      this.sig = sig;
      this.pointsKey = pointsKey;
      return true;
    }
    if (this.emptyTerrain) {
      this.emptyTerrain.remove();
      this.emptyTerrain = null;
      const dragon = this.actors.get('ender dragon');
      if (dragon && this.dragonLayer) this.dragonLayer.append(dragon.el);
    }
    this.series();
    if (sig !== this.sig) {
      this.sig = sig;
      this.anchor();
      this.pointsKey = pointsKey;
    } else if (pointsKey !== this.pointsKey) {
      this.pointsKey = pointsKey;
      this.anchorCast();
      this.anchorVillager();
    } else if (
      top &&
      oldDragon &&
      (oldLegend?.left !== (legendBox ? legendBox.left - shiftX : undefined) ||
        oldLegend?.top !== (legendBox ? legendBox.top - shiftY : undefined) ||
        oldLegend?.width !== legendBox?.width ||
        oldLegend?.height !== legendBox?.height)
    ) {
      this.perchDragon(top);
    }
    if (this.egg) this.restEgg();
    const v = this.actors.get('villager');
    if (v) this.positionVillagerText(v);
    if (this.redstone) {
      const pinned = pts.find((pt) => pt.key === this.focusKey);
      if (pinned) this.powerRedstone(pinned);
    }
    if (this.activeCue) {
      const { plate, point, dy, cardOffset } = this.activeCue;
      if (cardOffset) {
        // These phone readings are plot snapshots. Follow page scrolling,
        // but never place their plates again against a moving cast.
        if (shiftX) plate.style.left = `${this.at.x + cardOffset.x}px`;
        if (shiftY) plate.style.top = `${this.at.y + cardOffset.y}px`;
      } else {
        const live = pts.find((q) => q.key === point.key);
        const current = live ?? {
          ...point,
          x: point.x + shiftX,
          y: point.y + shiftY,
        };
        this.activeCue.point = current;
        this.positionCue(plate, current, dy);
      }
    }
    if (leaderChanged && previousPerch) {
      const sequence = ++this.leaderSequence;
      const current = this.captureReading();
      const lap = this.elytraLap(top);
      const flight = lap?.duration ?? 0;
      this.followThroughUntil =
        performance.now() + (flight || (reduced() ? 0 : PERCH_FLIGHT_MS)) + PERCH_CAPTION_MS;
      if (lap) {
        this.later(() => {
          if (this.leaderSequence === sequence && current())
            this.perchSwap(previousPerch, top, sequence, current, lap.plate);
        }, flight - PERCH_FLIGHT_MS);
      } else this.perchSwap(previousPerch, top, sequence, current);
    }
    this.dragonBreath();
    return true;
  }

  scheduleGeometry = () => {
    if (this.geometryFrame || document.hidden) return;
    this.geometryFrame = window.requestAnimationFrame(() => {
      this.geometryFrame = 0;
      if (this.card.isConnected) this.syncGeometry();
    });
  };

  onTradeScroll = () => {
    if (this.activeCue || this.villagerText || this.redstoneText) this.scheduleGeometry();
  };

  stageEmptyTerrain(plot: Rect) {
    const terrain = this.emptyTerrain ?? document.createElement('div');
    if (!this.emptyTerrain) {
      terrain.className = 'mc-empty-terrain no-export';
      terrain.dataset.mcEmptyZoom = '';
      const sign = document.createElement('span');
      sign.textContent =
        this.hooks.locale() === 'zh' ? '这里没有测量点' : 'No measured points here';
      terrain.append(sign);
      this.layer.prepend(terrain);
      this.emptyTerrain = terrain;
      if (this.activeCue) this.retireCue(this.activeCue.plate);
      this.activeCue = null;
      this.merchant = null;
      this.tradePoint = '';
      this.beam?.remove();
      this.beam = null;
      this.villagerText?.remove();
      this.villagerText = null;
      this.clearRedstone();
      if (this.boss) this.boss.hidden = true;
      if (this.back) this.back.style.display = 'none';
      for (const q of this.pillars) q.crystal.hidden = true;
      if (this.egg) this.egg.hidden = true;
    }
    terrain.style.left = `${Math.round(plot.l - this.at.x)}px`;
    terrain.style.top = `${Math.round(plot.b - this.at.y - 14)}px`;
    const width = plot.r - plot.l;
    terrain.style.width = `${Math.round(width)}px`;
    const names: Name[] = ['ender dragon', 'steve', 'alex', 'villager', 'creeper', 'enderman'];
    const cast = names
      .filter((n) => n !== 'villager' || /\\$|cost|tco|price|成本|美元/i.test(this.axisLabel()))
      .map((n) => this.actor(n));
    const gap = (width - cast.reduce((total, a) => total + a.w, 0)) / (cast.length + 1);
    let left = plot.l + Math.max(0, gap);
    for (const a of cast) {
      a.motion?.cancel();
      if (a.name === 'ender dragon') {
        if (a.el.parentNode !== this.layer) this.layer.append(a.el);
        this.fly(a, false);
      }
      this.place(a, left, plot.b - 14 - a.h);
      left += a.w + gap;
    }
    terrain.style.setProperty('--mc-stage-height', `${Math.max(...cast.map((a) => a.h)) + 23}px`);
  }

  tick() {
    this.ticks++;
    if (this.main) this.onZoomState();
    if (!this.syncGeometry()) return;
    if (reduced() || this.emptyTerrain) return;
    if (this.ticks % 2 === 0) this.walk('steve');
    else this.walk('alex');
    if (this.main && this.ticks % 10 === 4) this.circle();
    this.stalk();
    if (this.main && !this.stalking && this.ticks % 4 === 3) this.roostCreeper(true);
    if (this.main && this.ticks % 6 === 5) this.teleport(false);
  }

  actor(name: Name): Actor {
    let a = this.actors.get(name);
    const art = ART[name];
    const h = Math.max(
      Math.ceil(Math.max(24, 24 / art.ratio)),
      Math.round(this.unit * (art.scale ?? 1)),
    );
    const w = Math.round(h * art.ratio);
    if (!a) {
      const el = document.createElement('div');
      el.className = `mc-cast mc-cast-${name.replace(/ /, '-')}`;
      el.dataset.chartCast = name;
      const img = document.createElement('img');
      img.src = art.src;
      img.alt = '';
      img.draggable = false;
      el.append(img);
      if (name === 'ender dragon' && this.dragonLayer) this.dragonLayer.append(el);
      else this.layer.append(el);
      a = { name, el, img, w, h, x: 0, y: 0, moving: 0 };
      this.actors.set(name, a);
      if (name === 'ender dragon' && this.main)
        this.markCastArt(a, 'dragon-perch', () => !el.dataset.fly);
    }
    a.w = w;
    a.h = h;
    a.el.style.width = `${w}px`;
    a.el.style.height = `${h}px`;
    return a;
  }

  drop(name: Name) {
    this.actors.get(name)?.el.remove();
    this.actors.delete(name);
    if (name === 'villager') {
      this.villagerText?.remove();
      this.villagerText = null;
    }
  }

  /** Put an actor at client (x, y) top-left. Stepping is in time, not off the line. */
  place(a: Actor, x: number, y: number, ms = 0) {
    a.x = Math.round(x - this.at.x - this.cardBounds.left);
    a.y = Math.round(y - this.at.y - this.cardBounds.top);
    const cue = this.activeCue;
    if (
      cue?.plate.dataset.scene === 'ruler-shears' &&
      (a.name === 'creeper' || a.name === 'enderman')
    ) {
      // a.x/y now contain the destination, but the box still reports the old
      // pose. Seat the plate clear of their path before the cast starts moving.
      this.positionCue(cue.plate, cue.point, cue.dy);
    }
    const steps = Math.max(1, Math.round(ms / 120));
    a.el.style.transition =
      ms > 0 && !reduced() ? `transform ${ms}ms steps(${steps}, jump-end)` : 'none';
    a.el.style.transform = `translate(${a.x}px, ${a.y}px)`;
    if (a.name === 'villager') this.positionVillagerText(a);
    if (ms > 0) {
      a.moving++;
      this.later(() => a.moving--, ms);
    }
  }
  moving() {
    let n = 0;
    for (const a of this.actors.values()) if (a.moving > 0) n++;
    return n;
  }

  /** Stick the actor's feet to the actual plotted patch of terrain. */
  land(a: Actor, q: XY, ms = 0) {
    this.place(a, q.x - a.w / 2, q.y - a.h, ms);
  }

  series() {
    const by = new Map<string, Pt[]>();
    for (const p of this.pts) {
      const key = p.series;
      const list = by.get(key) ?? [];
      list.push(p);
      by.set(key, list);
    }
    const ranked = [...by.values()]
      .filter((l) => l.length >= 2)
      .map((l) => l.sort((a, b) => a.x - b.x))
      .sort((a, b) => Math.min(...a.map((p) => p.y)) - Math.min(...b.map((p) => p.y)));
    this.leader = ranked[0] ?? [];
    this.second = ranked[1] ?? [];
  }

  anchor() {
    const p = this.plot!;
    const dark = document.documentElement.classList.contains('dark');
    const hasPoints = this.pts.length > 0;
    const sorted = [...this.pts].sort((a, b) => a.y - b.y);
    const tracks = this.walkTracks();
    const ticks = [...this.svg.querySelectorAll('.x-axis .tick')]
      .map((t) => t.getBoundingClientRect().left)
      .sort((a, b) => a - b);

    if (this.main && hasPoints) {
      this.drawPillars(sorted);
      this.drawBoss(sorted[0]);
    }
    this.anchorCast(sorted[0], tracks);
    // Ambient: grazing on the x-axis between ticks; zombies at night.
    const kinds: Name[] = dark ? ['zombie', 'skeleton'] : ['pig', 'sheep', 'chicken'];
    for (const k of ['pig', 'sheep', 'chicken', 'zombie', 'skeleton'] as Name[]) this.drop(k);
    this.anchorVillager();
    if (this.actors.size < 6) {
      const k =
        kinds[
          Math.abs(hash(this.svg.querySelector('.y-axis-label')?.textContent ?? '')) % kinds.length
        ];
      const m = this.actor(k);
      const mids: [number, number][] = [];
      for (let i = 1; i < ticks.length; i++)
        mids.push([(ticks[i - 1] + ticks[i]) / 2 - m.w / 2, p.b - m.h]);
      mids.push([p.l + (p.r - p.l) * 0.4, p.b - m.h]);
      this.place(m, ...mids[Math.min(1, mids.length - 1)]);
    }
  }

  anchorVillager() {
    if (!this.main || this.emptyTerrain) return;
    const cost = /\$|cost|tco|price|成本|美元/i.test(this.axisLabel());
    if (!cost) {
      this.drop('villager');
      return;
    }
    if (this.pts.length === 0) return;
    const plot = this.plot!;
    const x = plot.l + (plot.r - plot.l) * 0.34;
    const y = plot.t + (plot.b - plot.t) * 0.58;
    const open = this.pts.filter((p) => ![this.endermanAt, this.creeperAt].includes(p.key));
    const points = open.length > 0 ? open : this.pts;
    const trade = this.merchant?.isConnected && this.pts.find((p) => p.key === this.tradePoint);
    const q =
      trade ||
      points.reduce((a, b) =>
        Math.hypot(a.x - x, a.y - y) < Math.hypot(b.x - x, b.y - y) ? a : b,
      );
    const v = this.actor('villager');
    this.land(v, q);
  }

  makeChartLabel(kind: string) {
    const el = document.createElement('span');
    el.className = `mc-chart-label no-export ${kind}`;
    el.setAttribute('aria-hidden', 'true');
    document.body.append(el);
    return el;
  }

  positionVillagerText(v: Actor) {
    if (this.emptyTerrain) return;
    this.villagerText ??= this.makeChartLabel('mc-villager-text');
    const label = T.hrmm[this.hooks.locale()];
    if (this.villagerText.textContent !== label) this.villagerText.textContent = label;
    this.villagerText.style.left = `${Math.round(this.at.x + this.cardBounds.left + v.x)}px`;
    this.villagerText.style.top = `${Math.round(this.at.y + this.cardBounds.top + v.y)}px`;
  }

  axisLabel() {
    return this.svg.querySelector('.y-axis-label')?.textContent ?? '';
  }

  peak() {
    return this.pts.reduce<Pt | undefined>((a, q) => (!a || q.y < a.y ? q : a), undefined);
  }

  walkTracks() {
    const steve = this.track(this.leader);
    const alex = this.main ? (this.second.length > 0 ? this.track(this.second) : steve) : undefined;
    return { steve, alex };
  }

  anchorCast(peak = this.peak(), tracks = this.walkTracks()) {
    for (const name of ['steve', 'alex'] as const) this.actors.get(name)?.motion?.cancel();
    this.walk('steve', true, 0, tracks.steve);
    if (!this.main) return;
    this.walk('alex', true, 0, tracks.alex);
    if (peak) this.perchDragon(peak);
    this.roostEnderman();
    if (this.stalking) {
      const target = this.pts.find((q) => q.key === this.stalkingKey);
      const creeper = this.actors.get('creeper');
      if (creeper && target) this.land(creeper, target);
      else this.roostCreeper(false);
    } else this.roostCreeper(false);
  }

  // ------------------------------------------------------------ the dragon and The End
  drawPillars(sorted: Pt[]) {
    const host = this.svg.querySelector(':scope > g') ?? this.svg;
    const inv = (host as SVGGraphicsElement).getScreenCTM?.()?.inverse();
    if (!inv) return;
    const toLocal = (x: number, y: number) => new DOMPoint(x, y).matrixTransform(inv);
    this.back?.remove();
    for (const q of this.pillars) q.crystal.remove();
    this.pillars = [];
    const p = this.plot!;
    const top: Pt[] = [];
    for (const q of sorted) {
      if (top.length >= 3) break;
      if (top.every((t) => Math.abs(t.x - q.x) > 28)) top.push(q);
    }
    const g = document.createElementNS(SVG_NS, 'g');
    g.setAttribute('class', 'mc-cast-back no-export');
    g.setAttribute('aria-hidden', 'true');
    g.setAttribute('pointer-events', 'none');
    if (host.firstChild) host.firstChild.before(g);
    else host.append(g);
    const c = this.at;
    if (!this.dragonLayer) {
      this.dragonLayer = document.createElementNS(SVG_NS, 'foreignObject');
      this.dragonLayer.setAttribute('class', 'mc-dragon-layer no-export');
      this.dragonLayer.setAttribute('aria-hidden', 'true');
    }
    // SVG paint order: grid, dragon, then the clipped plot containing points and labels.
    const grid = host.querySelector(':scope > .grid');
    if (grid) grid.after(this.dragonLayer);
    else g.after(this.dragonLayer);
    const bounds = this.cardBounds;
    const corner = toLocal(c.x + bounds.left, c.y + bounds.top);
    this.dragonLayer.setAttribute('x', String(corner.x));
    this.dragonLayer.setAttribute('y', String(corner.y));
    this.dragonLayer.setAttribute('width', String(bounds.width));
    this.dragonLayer.setAttribute('height', String(bounds.height));
    const w = this.small ? 8 : 12;
    // Obsidian, block by block: the site's own 16 px tile drawn at 8 px.
    const id = `mc-obsidian-${Math.random().toString(36).slice(2, 8)}`;
    const defs = document.createElementNS(SVG_NS, 'defs');
    const pattern = document.createElementNS(SVG_NS, 'pattern');
    pattern.id = id;
    pattern.setAttribute('patternUnits', 'userSpaceOnUse');
    pattern.setAttribute('width', '8');
    pattern.setAttribute('height', '8');
    const tile = document.createElementNS(SVG_NS, 'image');
    tile.setAttribute('href', '/decorative/minecraft/site/obsidian.png');
    tile.setAttribute('width', '8');
    tile.setAttribute('height', '8');
    tile.setAttribute('style', 'image-rendering: pixelated');
    pattern.append(tile);
    defs.append(pattern);
    g.append(defs);
    for (const q of top) {
      const a = toLocal(q.x - w / 2, q.y + 7);
      const b = toLocal(q.x + w / 2, p.b);
      const rect = document.createElementNS(SVG_NS, 'rect');
      rect.setAttribute('class', 'mc-pillar');
      rect.setAttribute('fill', `url(#${id})`);
      rect.setAttribute('x', String(a.x));
      rect.setAttribute('y', String(a.y));
      rect.setAttribute('width', String(Math.max(1, b.x - a.x)));
      rect.setAttribute('height', String(Math.max(0, b.y - a.y)));
      g.append(rect);
      // The crystal floats beside the top of the pillar, never on the point.
      const crystal = document.createElement('img');
      crystal.className = 'mc-crystal';
      crystal.src = `${CAST}end-crystal.webp`;
      crystal.alt = '';
      crystal.dataset.mcPointKey = q.key;
      const ch = this.small ? 26 : 34;
      crystal.style.height = `${ch}px`;
      crystal.style.transform = `translate(${snap(q.x - c.x - ch * 0.6 - 10)}px, ${snap(q.y - c.y - ch - 6)}px)`;
      this.layer.append(crystal);
      const popped = this.popped.has(q.key);
      if (popped) crystal.dataset.popped = 'true';
      this.pillars.push({ ...q, crystal, popped });
    }
    this.back = g;
  }

  perchDragon(peak: Pt) {
    const d = this.actor('ender dragon');
    const x = peak.x - d.w * 0.5;
    const y = peak.y - d.h * 0.79;
    const legend = this.perchLegendBox;
    // The rest pose follows the leader until that pose would cover the
    // legend. Allow room for the wing shadow as well as the sprite itself.
    if (
      legend &&
      x + d.w + 12 > legend.left &&
      x - 12 < legend.right &&
      y + d.h + 8 > legend.top &&
      y - 8 < legend.bottom
    ) {
      const p = this.plot!;
      const candidates = [
        { x: legend.left - d.w - 12, y },
        { x: legend.right + 12, y },
        { x, y: legend.top - d.h - 8 },
        { x, y: legend.bottom + 8 },
      ].filter((q) => q.x >= p.l && q.x + d.w <= p.r && q.y >= this.at.y && q.y + d.h <= p.b);
      candidates.sort((a, b) => Math.hypot(a.x - x, a.y - y) - Math.hypot(b.x - x, b.y - y));
      const clear = candidates[0] ?? { x: legend.left - d.w - 12, y };
      this.place(d, clear.x, clear.y);
    } else this.place(d, x, y);
    if (!d.el.dataset.fly) d.el.dataset.perch = 'true';
  }

  perchSwap(old: XY, top: Pt, sequence: number, current: () => boolean, plate?: HTMLDivElement) {
    const d = this.actors.get('ender dragon');
    if (!d) return;
    const reading = this.measuredAxisReading(top.value);
    const landed = () => {
      if (this.leaderSequence !== sequence) return;
      d.el.dataset.perchSwap = '';
      if (!current()) {
        delete d.el.dataset.perchSwap;
        return;
      }
      this.cue(
        'perch',
        `${T.perch[this.hooks.locale()]} · ${this.seriesName(top)}${reading ? ` · ${reading}` : ''}`,
        top,
        32,
        PERCH_CAPTION_MS,
      );
      this.later(() => delete d.el.dataset.perchSwap, PERCH_CAPTION_MS);
    };
    if (reduced()) return landed();
    const from = d.el.getBoundingClientRect();
    const layer = this.cardRect();
    const initial = d.el.dataset.fly ? { x: from.left - layer.left, y: from.top - layer.top } : old;
    const safePlot = innerWidth < 640 ? this.encounterPlot() : undefined;
    const flightPosition = (x: number, y: number) => {
      if (safePlot) {
        // Keep a visible band of the wing in the safe plot throughout the arc.
        // The stationary pose is still positioned by perchDragon.
        const p = safePlot;
        const band = 32;
        x = Math.max(p.l - layer.left - d.w + band, Math.min(p.r - layer.left - band, x));
        y = Math.max(p.t - layer.top - d.h + band, Math.min(p.b - layer.top - band, y));
      }
      return { x, y };
    };
    const flightFrame = ({ x, y }: XY) => ({ transform: `translate(${x}px, ${y}px)` });
    const end = flightPosition(d.x, d.y);
    const artContext = captureLeaderArtContext();
    let earned = false;
    const hover: DragonProofHover | undefined = plate && {
      pending: () =>
        !earned &&
        this.activeCue?.plate === plate &&
        this.leaderSequence === sequence &&
        artContext() &&
        current() &&
        this.safeDragonHover(d, end),
      start: (until) => {
        if (this.activeCue?.plate === plate)
          this.activeCue.until = Math.max(this.activeCue.until, until);
      },
      end: () => {
        if (this.activeCue?.plate === plate && (!earned || !artContext() || !current()))
          this.retireCue(plate);
      },
    };
    this.dragonFlight(
      d,
      [
        flightFrame(flightPosition(initial.x, initial.y)),
        flightFrame(flightPosition((initial.x + d.x) / 2, Math.min(initial.y, d.y) - 24)),
        flightFrame(end),
      ],
      PERCH_FLIGHT_MS,
      12,
      landed,
      plate && {
        caption: () => plate.isConnected,
        onEarned: (until) => {
          earned = true;
          const cue = this.activeCue;
          if (cue?.plate !== plate || this.leaderSequence !== sequence || !current()) return;
          cue.until = Math.max(cue.until, until);
          this.later(() => this.expireCue(plate), Math.ceil(cue.until - performance.now()));
        },
      },
      hover,
    );
  }

  safeDragonHover(d: Actor, position: XY) {
    if (document.hidden || !d.img.isConnected) return false;
    const card = this.cardRect();
    const p = plotRect(this.svg);
    if (!p) return false;
    const left = card.left + position.x;
    const top = card.top + position.y;
    const right = left + d.w;
    const bottom = top + d.h;
    const ceiling = document.querySelector('.vt-site-header')?.getBoundingClientRect().bottom ?? 0;
    if (
      left < card.left ||
      right > card.right ||
      top < Math.max(card.top, ceiling) ||
      bottom > card.bottom
    )
      return false;
    const band = innerWidth < 640 ? 32 : 24;
    if (
      Math.min(right, p.r, innerWidth) - Math.max(left, p.l, 0) < band ||
      Math.min(bottom, p.b, innerHeight) - Math.max(top, p.t, 0) < band
    )
      return false;
    return ![
      ...this.card.querySelectorAll<HTMLElement>(
        "[data-slot='tabs-list'], [data-testid='export-button'], label[for^='scatter-'], [data-testid='legend-advanced-toggle']",
      ),
    ].some((node) => {
      const r = node.getBoundingClientRect();
      return (
        r.width > 0 &&
        r.height > 0 &&
        left < r.right &&
        right > r.left &&
        top < r.bottom &&
        bottom > r.top
      );
    });
  }

  onControls = (event: MouseEvent) => {
    const target = event.target;
    if (!(target instanceof Element)) return;
    this.chartActivity = performance.now();
    const panel = target.closest<HTMLElement>(POINT_DETAILS_SELECTOR);
    if (panel && !target.closest('button, a, input, select')) this.summonAllay(panel);
    // Plot pins also bubble through the card. Only a stock control can start one
    // of these encounters; leave point and tooltip clicks to their own handlers.
    const action = target.closest<HTMLElement>(
      "[data-testid^='scatter-'], [data-testid='legend-advanced-toggle'], [data-testid$='-pareto-frontier'], [data-testid='legend-close-button'], .legend-container label[for^='checkbox-'] [role='button']",
    );
    if (!action) return;
    if (action.dataset.testid === 'legend-close-button') {
      this.plotEncore('villager-census', () => this.showEncore('villager-census'), 320);
      return;
    }
    const swatch = action.closest<HTMLLabelElement>("label[for^='checkbox-']");
    if (swatch) {
      const hw = swatch.htmlFor.slice('checkbox-'.length);
      const before = this.plotSnapshot(hw);
      if (before.size > 0)
        this.plotEncore('legend-theft', () => this.showEncore('legend-theft', before), 1400);
      return;
    }
    const frontier = target.closest<HTMLElement>(
      "[data-testid$='-pareto-frontier'][aria-checked='false']",
    );
    const frontierId = frontier?.dataset.testid;
    if (frontierId)
      this.afterControlPaint(
        frontierId,
        true,
        () => this.svg.querySelector('.global-pareto-frontier')?.getAttribute('d') || undefined,
        () => {
          this.revealOnPlot('frontier-wolf', () => this.summonFrontierWolf());
          this.plotEncore('slime-frontier', () => this.showStudy('slime-frontier'), 4350);
        },
      );
    if (target.closest("[data-testid='scatter-clear-perf-rulers']")) this.captureRulerSnip();
    for (const [selector, id] of [
      ["[data-testid='legend-advanced-toggle'][aria-expanded='false']", 'taking-inventory'],
      ["[data-testid='scatter-framework-label'][aria-checked='true']", 'zombie-siege'],
      ["[data-testid='scatter-offloading-label'][aria-checked='false']", 'diamonds-advancement'],
      ["[data-testid='scatter-perf-ruler'][aria-checked='false']", 'pearl-throw'],
      ["[data-testid='scatter-perf-ruler'][aria-checked='true']", 'villager-offer'],
      ["[data-testid='scatter-parallelism-labels'][aria-checked='true']", 'shulker'],
      ["[data-testid='scatter-parallelism-labels'][aria-checked='false']", 'dragon-breath'],
    ] as const) {
      if (id === 'villager-offer' && !this.earlierPin) continue;
      if (target.closest(selector)) this.revealOnPlot(id, () => this.summonStockMoment(id), 350);
    }
    if (target.closest("[data-testid='scatter-reset-filter']")) this.recoverRuns('totem-revival');
    const contrast = target.closest("[data-testid='scatter-high-contrast']");
    if (contrast) {
      const before = this.plotSnapshot();
      this.plotEncore('sheep-dye', () => this.showEncore('sheep-dye', before), 1100);
      this.golemArmed = contrast.getAttribute('aria-checked') === 'true';
      if (this.golemArmed && this.pendingEncounter?.id === 'elder-guardian')
        this.pendingEncounter.cancel();
    }
    for (const [control, checked, encounter] of [
      ['scatter-concurrency-labels', 'false', 'blaze'],
      ['scatter-point-labels', 'false', 'sniffer'],
      ['scatter-point-labels', 'true', 'piglin'],
      ['scatter-high-contrast', 'false', 'elder-guardian'],
    ] as const) {
      if (!target.closest(`[data-testid='${control}'][aria-checked='${checked}']`)) continue;
      if (
        window.innerWidth < 640 &&
        ((encounter === 'piglin' && !/tok\s*\/\s*\$/i.test(this.axisLabel())) ||
          (encounter === 'blaze' && !this.pts.some((q) => positive(q.power))) ||
          (encounter === 'elder-guardian' && !this.pts.some((q) => positive(q.e2e))) ||
          (encounter === 'sniffer' && !this.pts.some((q) => /^\d{4}-\d{2}-\d{2}/.test(q.date))))
      )
        continue;
      this.revealOnPlot(
        encounter,
        () => {
          this.syncGeometry();
          this.stockEncounter(encounter);
        },
        320,
      );
    }
    const logScale = target.closest("[data-testid='scatter-log-scale']");
    if (logScale) this.afterLogScale(logScale.getAttribute('aria-checked') === 'false');
    if (target.closest("[data-testid='scatter-framework-label'][aria-checked='false']"))
      this.revealOnPlot('chicken-jockey', () => this.summonJockey(), 320);
    for (const [selector, id] of [
      ["[data-testid='scatter-line-labels'][aria-checked='false']", 'pollen-bee'],
      ["[data-testid='scatter-concurrency-labels'][aria-checked='true']", 'charged-creeper'],
    ] as const) {
      if (target.closest(selector)) this.revealOnPlot(id, () => this.summonFieldMob(id), 420);
    }
    for (const [control, ghastChecked] of [
      ['scatter-line-labels', false],
      ['scatter-gradient-labels', true],
    ] as const) {
      const toggle = target.closest(`[data-testid='${control}']`);
      if (!toggle) continue;
      this.controlPaint.get(control)?.();
      const checked = toggle.getAttribute('aria-checked') === 'false';
      if (checked === ghastChecked || control === 'scatter-gradient-labels')
        this.afterControlPaint(
          control,
          checked,
          (plot, points) => {
            if (points.some((q) => measured(q) && inPlot(q, plot)))
              return pointLayout(points, plot);
          },
          () => {
            if (checked === ghastChecked)
              this.revealOnPlot('ghast', () => {
                this.syncGeometry();
                this.summonGhast();
              });
            else this.revealOnPlot('axolotl-bucket', () => this.summonFieldMob('axolotl-bucket'));
          },
        );
    }
    const sw = target.closest("[data-testid='scatter-hide-non-optimal']");
    if (sw?.getAttribute('aria-checked') === 'false') {
      const c = this.cardRect();
      this.breathBefore = {
        points: readPoints(this.svg),
        x: c.left + this.card.clientLeft,
        y: c.top + this.card.clientTop,
        time: performance.now(),
      };
    } else if (sw) {
      if (this.pendingEncounter?.id === 'anvil') this.pendingEncounter.cancel();
      this.revealOnPlot('wandering-trader', () => this.summonTrader(), 420);
    }
  };

  afterControlPaint(
    control: string,
    checked: boolean,
    layout: (plot: Rect, points: Pt[]) => string | undefined,
    ready: () => void,
  ) {
    this.controlPaint.get(control)?.();
    const selector = `[data-testid='${control}'][aria-checked='${checked}']`;
    const path = location.pathname;
    const cancel = afterPaintSettles(
      () => {
        if (
          !this.svg.isConnected ||
          location.pathname !== path ||
          !this.card.querySelector(selector)
        )
          return;
        const plot = plotRect(this.svg);
        const sample = plot && layout(plot, readPoints(this.svg));
        if (sample)
          return {
            svg: this.svg,
            layout: `${sample}|${paintedGuides(this.svg)}`,
          };
      },
      () => {
        this.controlPaint.delete(control);
        ready();
      },
    );
    this.controlPaint.set(control, cancel);
  }

  afterLogScale(toLog: boolean) {
    const control = 'scatter-log-scale';
    const op = ++this.logChange;
    if (
      this.pendingEncounter &&
      /^(?:warden|water-bucket-clutch|flying-pig)$/.test(this.pendingEncounter.id)
    )
      this.pendingEncounter.cancel();
    this.controlPaint.get(control)?.();
    const plot = plotRect(this.svg);
    if (!plot) return;
    const points = readPoints(this.svg);
    const previous = new Map(points.map((q) => [q.key, q.y - plot.t]));
    const leader = points
      .filter((q) => measured(q) && inPlot(q, plot))
      .sort((a, b) => a.y - b.y)[0];
    const before = pointLayout(points, plot);
    const current = () => op === this.logChange && this.svg.isConnected;
    const pig = () => {
      if (!toLog && current()) {
        this.revealOnPlot('flying-pig', () => this.summonFieldMob('flying-pig', previous));
        this.plotEncore(
          'boat-clutch',
          () => {
            if (current()) this.showEncore('boat-clutch', undefined, undefined, previous);
          },
          4280,
        );
      }
    };
    const landing = () => {
      if (!current()) return;
      this.syncGeometry();
      const p = this.plot;
      const after = this.pts.find((q) => q.key === leader?.key);
      if (!leader || !p || !after || after.y - p.t - previous.get(leader.key)! < 2) return pig();
      this.revealOnPlot('water-bucket-clutch', () => {
        if (!current()) return;
        this.summonWaterBucket(leader.key, previous.get(leader.key)!);
        if (!toLog) this.later(pig, this.depthNodes.has('water-bucket-clutch') ? 4260 : 0);
      });
    };
    this.afterControlPaint(
      control,
      toLog,
      (p, live) => {
        if (!live.some((q) => previous.has(q.key))) return;
        const layout = pointLayout(live, p);
        // Check displacement against the pre-click chart, not a frame that predates the tween.
        if (toLog || layout !== before) return layout;
      },
      () => {
        if (!toLog) return landing();
        this.revealOnPlot('warden', () => {
          if (!current()) return;
          this.syncGeometry();
          this.summonWarden();
          this.later(landing, this.depthNodes.has('warden') ? 4260 : 0);
        });
      },
    );
  }

  recoverRuns(id: 'removed-herobrine' | 'totem-revival') {
    if (!this.main) return;
    const plot = plotRect(this.svg);
    if (!plot) return;
    const before = new Set(
      readPoints(this.svg, id === 'totem-revival')
        .filter((q) => inPlot(q, plot))
        .map((q) => q.key),
    );
    // Stock reset zoom animates to its final extents over 750 ms. Observe
    // restored keys after the flight back, never halfway through its tween.
    this.revealOnPlot(
      id,
      () => this.summonStockMoment(id, before),
      id === 'removed-herobrine' ? 850 : 420,
    );
    if (id === 'totem-revival')
      this.plotEncore('creeper-reset', () => this.showEncore('creeper-reset', before), 4780);
  }

  plotSnapshot(hw?: string) {
    const plot = plotRect(this.svg);
    return new Map(
      plot
        ? readPoints(this.svg, true)
            .filter((q) => inPlot(q, plot) && (!hw || q.hw === hw))
            .map((q) => [q.key, q])
        : [],
    );
  }

  legendRun(event: PointerEvent) {
    const target = event.target;
    if (!(target instanceof Element) || target.closest('[role="button"]')) return;
    const label = target.closest<HTMLLabelElement>('.legend-container label[for^="checkbox-"]');
    if (!label || !(label.control instanceof HTMLInputElement) || label.dataset.blocked) return;
    const input = label.control;
    return { label, input, series: input.id };
  }

  onLegendHover = (event: PointerEvent) => {
    if (event.pointerType !== 'mouse' || innerWidth < 640) return;
    const row = this.legendRun(event);
    if (
      !row?.input.checked ||
      (event.relatedTarget instanceof Node && row.label.contains(event.relatedTarget))
    )
      return;
    window.clearTimeout(this.legendReadTimer);
    this.legendReadTimer = window.setTimeout(() => {
      if (row.label.matches(':hover') && row.input.checked)
        this.plotEncore('ghast-volley', () => this.showLineMoment('ghast-volley', row.series), 0);
    }, 650);
  };

  onLegendTouch = (event: PointerEvent) => {
    if (event.pointerType !== 'touch' && innerWidth >= 640) return;
    const row = this.legendRun(event);
    if (!row) return;
    // Stock owns the tap. If it hides the series, wait for the tap that shows it again.
    this.later(() => {
      if (row.input.checked)
        this.plotEncore('ghast-volley', () => this.showLineMoment('ghast-volley', row.series), 160);
    }, 250);
  };

  onLegendChange = (event: Event) => {
    const input = event.target;
    if (
      input instanceof HTMLInputElement &&
      input.matches('.legend-container input[type="checkbox"][id^="checkbox-"]')
    )
      clearChartArtProof();
    if (
      !(input instanceof HTMLInputElement) ||
      !input.checked ||
      !input.matches('.legend-container input[type="checkbox"][id^="checkbox-"]')
    )
      return;
    const previous = this.restoredLegend;
    const now = performance.now();
    this.restoredLegend = { series: input.id, time: now };
    if (previous && previous.series !== input.id && now - previous.time < 12000)
      this.plotEncore(
        'enderman-swap',
        () => this.showStudy('enderman-swap', [previous.series, input.id]),
        4250,
      );
  };

  watchLineMoment(id: ChartLineMoment, controlReady: () => boolean, follow?: LineStudy) {
    const before = modelChartLayout(this.svg)?.rows;
    this.controlPaint.get(id)?.();
    const cancel = afterPaintSettles(
      () => {
        if (!this.svg.isConnected || !controlReady()) return;
        const current = modelChartLayout(this.svg);
        if (current && current.rows !== before) return { svg: this.svg, layout: current.layout };
      },
      () => {
        this.controlPaint.delete(id);
        this.plotEncore(id, () => this.showLineMoment(id), 0);
        if (follow) {
          const armed = performance.now();
          const delay = follow === 'phantom-swoop' ? 9500 : 4300;
          this.plotEncore(
            follow,
            () => {
              if (follow !== 'phantom-swoop' || this.chartActivity <= armed) this.showStudy(follow);
            },
            delay,
          );
        }
      },
    );
    this.controlPaint.set(id, cancel);
  }

  /** Clip a rendered series to the two measured points, preserving the curve between them. */
  encounterSegment(series: Pt[], from: Pt, to: Pt) {
    const actual = this.track(series);
    if (actual === series) return [];
    const nearest = (point: Pt) =>
      actual.reduce(
        (best, sample, index) =>
          screenDistance(sample, point) < screenDistance(actual[best], point) ? index : best,
        0,
      );
    const a = nearest(from);
    const b = nearest(to);
    if (a === b || screenDistance(actual[a], from) > 6 || screenDistance(actual[b], to) > 6)
      return [];
    const segment = actual.slice(Math.min(a, b), Math.max(a, b) + 1);
    if (a > b) segment.reverse();
    const stride = Math.max(1, Math.floor(segment.length / 20));
    return segment.filter((_, i) => i % stride === 0 || i === segment.length - 1);
  }

  /** Every endpoint comes from the current painted chart; these scenes never change its filters. */
  showStudy(id: LineStudy, selected?: readonly [string, string]) {
    if (this.exportMenuOpen()) return;
    const points = [...this.plotSnapshot().values()].filter(measured);
    const plot = this.plot;
    if (!plot || points.length === 0) return;
    const unit = this.measuredAxisUnit();
    const zh = this.hooks.locale() === 'zh';
    type Reading = (typeof points)[number];
    const byValue = (a: Reading, b: Reading) => a.value - b.value || a.key.localeCompare(b.key);
    const series = new Map<string, typeof points>();
    for (const point of points) {
      if (!Number.isFinite(point.measuredX)) continue;
      const key = `${point.series}:${point.date}`;
      const group = series.get(key);
      if (group) group.push(point);
      else series.set(key, [point]);
    }
    const lineAt = (point: Pt) => series.get(`${point.series}:${point.date}`) ?? [];
    const nearestNeighbor = (point: Pt) =>
      lineAt(point)
        .filter((q) => q.key !== point.key && screenDistance(point, q) >= 6)
        .sort((a, b) => screenDistance(a, point) - screenDistance(b, point) || byValue(a, b))[0];
    let from: Reading | undefined;
    let to: Reading | undefined;
    let path: XY[] | undefined;
    let title: string;
    let sound: string;
    let marker: string | undefined;
    let size: [number, number];
    let reading: [string, string, string] | undefined;
    if (id === 'enderman-swap') {
      const byLegend = (identity: string) =>
        points
          .filter((p) => identity.endsWith(`-${p.series}`) || identity.endsWith(`-${p.hw}`))
          .sort((a, b) => byValue(b, a))[0];
      if (!selected) return;
      from = byLegend(selected[0]);
      to = byLegend(selected[1]);
      if (!from || !to || from.series === to.series) return;
      title = zh ? '末影人 · 交换两条曲线的峰值' : 'Enderman · Two restored series peaks';
      sound = `${IP}audio/enderman-teleport.mp3`;
      size = [51, 77];
    } else if (id === 'bee-pollination') {
      if (!selected) return;
      from = points.find((p) => p.key === selected[0]);
      to = points.find((p) => p.key === selected[1]);
      if (!from || !to || from.series !== to.series || from.date !== to.date) return;
      path = this.encounterSegment(lineAt(from), from, to);
      if (path.length < 2) return;
      title = zh ? '蜜蜂 · 沿曲线给两个固定点授粉' : 'Bee · Pollinating between pins';
      sound = `${CAST}pollen-bee.mp3`;
      size = [63, 58];
    } else if (id === 'phantom-swoop') {
      const pairs = [...series.values()].flatMap((line) => {
        line.sort((a, b) => a.measuredX! - b.measuredX! || byValue(a, b));
        return line.slice(1).map((right, i) => ({
          left: line[i],
          right,
          delta: right.measuredX! - line[i].measuredX!,
        }));
      });
      const longest = pairs.sort((a, b) => b.delta - a.delta)[0];
      if (!longest?.delta) return;
      ({ left: from, right: to } = longest);
      title = zh ? '幻翼 · 最大相邻延迟跨度' : 'Phantom · Largest neighboring latency gap';
      sound = `${CAST}phantom.mp3`;
      size = [86, 59];
      const xLabel = this.svg.querySelector('.x-axis-label')?.textContent?.trim() ?? '';
      const xUnit = xLabel.match(/[（(](?<unit>[^()（）]+)[）)]\s*$/u)?.groups?.unit ?? '';
      reading = [zh ? '延迟差' : 'E2E latency gap', formatHoverValue(longest.delta), xUnit];
    } else if (id === 'slime-frontier') {
      const guide = this.svg.querySelector<SVGPathElement>('.global-pareto-frontier');
      const matrix = guide?.getScreenCTM();
      if (!guide || !matrix || !guide.getAttribute('d')) return;
      const length = guide.getTotalLength();
      path = Array.from({ length: 25 }, (_, i) =>
        guide.getPointAtLength((i * length) / 24).matrixTransform(matrix),
      );
      const endpoint = (position: XY) =>
        points.filter((q) => screenDistance(q, position) <= 3).sort(byValue)[0];
      from = endpoint(path[0]);
      to = endpoint(path.at(-1)!);
      if (!from || !to || from.key === to.key) return;
      title = zh ? '史莱姆 · 弹过帕累托前沿' : 'Slime · Bouncing along the Pareto frontier';
      sound = `${CAST}slime.mp3`;
      size = [62, 65];
    } else {
      const quotes = points.filter((q) => q.value > 0).sort(byValue);
      to = quotes[0];
      if (!to) return;
      from = nearestNeighbor(to);
      if (id === 'villager-market') {
        from ??= quotes[1];
        if (!from) return;
        title = zh
          ? '村民 · 比较最低输出成本'
          : 'Villager · Trading down to the lowest output cost';
        sound = `${IP}audio/villager-hmm.mp3`;
        size = [52, 73];
        marker = 'emerald';
        reading = [
          zh ? '节省' : 'Savings',
          this.measuredAxisValue(from.value - to.value, unit),
          unit,
        ];
      } else {
        title = zh ? '狐狸 · 叼来最低输入成本报价' : 'Fox · Carrying the cheapest input quote';
        sound = `${CAST}fox.mp3`;
        size = [80, 58];
        marker = 'emerald';
      }
    }
    if (!to) return;
    const read = (point: Reading): [string, string, string] => [
      this.runName(point),
      this.measuredAxisValue(point.value, unit),
      unit,
    ];
    const rows = from ? [read(from), read(to)] : [read(to)];
    if (reading) rows.push(reading);
    const scale = this.small ? 0.78 : 1;
    const scene = this.depthScene(
      id,
      to,
      encounterPlate(title, rows),
      to.value,
      Math.round(size[0] * scale),
      Math.round(size[1] * scale),
    );
    if (!scene) return;
    if (from) {
      scene.scene.dataset.fromKey = from.key;
      this.depthHalo(scene.scene, from, 'revival');
      path ??= this.encounterSegment(lineAt(from), from, to);
      if (path.length > 1) this.travelOnPlot(scene.sprite, path, 1550);
      else if (id === 'enderman-swap') {
        this.depthBeam(scene.scene, from, to, 'pearl');
        this.travelOnPlot(scene.sprite, [from, to], 760);
      } else if (id === 'villager-market') this.depthBeam(scene.scene, from, to, 'pearl');
    }
    if (marker)
      this.depthMarker(
        scene.scene,
        {
          x: Math.min(plot.r - 14, Math.max(plot.l + 14, to.x + 24)),
          y: Math.min(plot.b - 14, Math.max(plot.t + 14, to.y - 12)),
        },
        marker,
        26,
      );
    this.depthHalo(scene.scene, to, 'revival');
    this.positionEncounterCue(id, to, true);
    (this.hooks.playPlacement ?? this.hooks.play)(sound, 0.32);
  }

  showLineMoment(id: ChartLineMoment, legend?: string) {
    if (this.exportMenuOpen()) return;
    const points = [...this.plotSnapshot().values()].filter(measured);
    const zh = this.hooks.locale() === 'zh';
    const unit = this.measuredAxisUnit();
    const size = (w: number, h: number) =>
      [Math.round(w * (this.small ? 0.78 : 1)), Math.round(h * (this.small ? 0.78 : 1))] as const;
    const reading = (point: Pt & { value: number }): [string, string, string] => [
      this.runName(point),
      this.measuredAxisValue(point.value, unit),
      unit,
    ];
    const play = this.hooks.playPlacement ?? this.hooks.play;
    if (id === 'sniffer-archive') {
      const oldest = points
        .filter((q) => /^\d{4}-\d{2}-\d{2}/.test(q.date) && Number.isFinite(Date.parse(q.date)))
        .sort((a, b) => a.date.localeCompare(b.date) || a.key.localeCompare(b.key))[0];
      if (!oldest) return;
      const title = zh ? '嗅探兽 · 筛选记录挖掘' : 'Sniffer · Filtered fossil';
      const scene = this.depthScene(
        id,
        oldest,
        encounterPlate(title, [
          [zh ? '最早的保留记录' : 'Oldest retained run', oldest.date.slice(0, 10), ''],
          reading(oldest),
        ]),
        Date.parse(oldest.date),
        ...size(88, 80),
      );
      if (!scene) return;
      this.depthHalo(scene.scene, oldest, 'revival');
      if (!reduced())
        scene.sprite.animate(
          [
            { rotate: '0deg' },
            { rotate: '12deg' },
            { rotate: '4deg' },
            { rotate: '12deg' },
            { rotate: '0deg' },
          ],
          { duration: 780, easing: 'steps(8)' },
        );
      this.positionEncounterCue(id, oldest, true);
      play(`${CAST}sniffer.mp3`, 0.32);
      return;
    }
    const lines = new Map<string, typeof points>();
    for (const q of points) {
      if (!Number.isFinite(q.measuredX)) continue;
      if (legend && !legend.endsWith(`-${q.series}`) && !legend.endsWith(`-${q.hw}`)) continue;
      const key = `${q.series}:${q.date}`;
      const line = lines.get(key);
      if (line) line.push(q);
      else lines.set(key, [q]);
    }
    const pairs = [...lines.values()].flatMap((line) => {
      line.sort((a, b) => a.measuredX! - b.measuredX! || a.key.localeCompare(b.key));
      return line.slice(1).flatMap((right, i) => {
        const left = line[i];
        const dx = right.measuredX! - left.measuredX!;
        return dx > 0 ? [{ line, left, right, slope: (right.value - left.value) / dx }] : [];
      });
    });
    if (id === 'strider-lava') {
      const lowest = points
        .filter((q) => q.value > 0)
        .sort((a, b) => a.value - b.value || a.key.localeCompare(b.key))[0];
      if (!lowest) return;
      const title = zh ? '炽足兽 · 最低成本路线' : 'Strider · Lowest-cost crossing';
      const cost: [string, string, string] = [
        this.runName(lowest),
        this.measuredAxisValue(lowest.value, unit),
        zh ? '$/百万 token' : '$/M tok',
      ];
      const scene = this.depthScene(
        id,
        lowest,
        encounterPlate(title, [cost]),
        lowest.value,
        ...size(50, 66),
      );
      if (!scene) return;
      const pair = pairs.find(
        ({ left, right }) => left.key === lowest.key || right.key === lowest.key,
      );
      if (pair) {
        const from = pair.left.key === lowest.key ? pair.right : pair.left;
        const path = this.encounterSegment(pair.line, from, lowest);
        if (path.length > 1) this.travelOnPlot(scene.sprite, path, 1550);
      }
      this.depthHalo(scene.scene, lowest, 'revival');
      this.positionEncounterCue(id, lowest, true);
      play(`${CAST}strider-lava.mp3`, 0.31);
      return;
    }
    const ordered =
      id === 'armadillo-roll'
        ? pairs.sort((a, b) => Math.abs(a.slope) - Math.abs(b.slope))
        : pairs.sort((a, b) => screenDistance(b.left, b.right) - screenDistance(a.left, a.right));
    for (const { line, left, right, slope } of ordered) {
      const path = this.encounterSegment(line, left, right);
      if (path.length < 2) continue;
      if (id === 'armadillo-roll') {
        const title = zh ? '犰狳 · 滚过最平缓的线段' : 'Armadillo · Flattest segment';
        const axis = this.svg.querySelector('.x-axis-label')?.textContent?.trim() ?? '';
        const xUnit = axis.match(/[（(](?<unit>[^()（）]+)[）)]\s*$/u)?.groups?.unit ?? 'Δx';
        const scene = this.depthScene(
          id,
          right,
          encounterPlate(title, [
            reading(right),
            [
              zh ? '斜率' : 'Slope',
              formatHoverValue(slope),
              `${unit} ${zh ? '每' : 'per'} ${xUnit}`,
            ],
          ]),
          slope,
          ...size(59, 58),
        );
        if (!scene) return;
        scene.scene.dataset.secondKey = left.key;
        this.travelOnPlot(scene.sprite, path, 1250);
        const rest = (source: string) => {
          scene.sprite.src = source;
          this.markDepthPaint(scene.sprite, id);
        };
        if (reduced()) {
          rest(`${CAST}armadillo-rest.webp`);
        } else {
          const standing = new Image();
          standing.src = `${CAST}armadillo-rest.webp`;
          scene.sprite.animate([{ rotate: '0deg' }, { rotate: '720deg' }], {
            duration: 1250,
            easing: 'steps(12)',
          });
          this.later(() => {
            if (scene.sprite.isConnected && standing.complete && standing.naturalWidth)
              rest(standing.src);
          }, 1250);
        }
        this.depthHalo(scene.scene, right, 'revival');
        this.positionEncounterCue(id, right, true);
        play(`${CAST}armadillo-roll.mp3`, 0.31);
      } else {
        const title = zh ? '恶魂 · 火球原路反弹' : 'Ghast · Fireball returned';
        const scene = this.depthScene(
          id,
          left,
          encounterPlate(title, [reading(right)]),
          right.value,
          ...size(63, 70),
        );
        if (!scene) return;
        scene.scene.dataset.secondKey = right.key;
        this.depthHalo(scene.scene, right, 'revival');
        const start = path[0];
        const ball = this.depthMarker(scene.scene, start, 'fireball', 26);
        if (!reduced()) {
          const flight = [...path, ...path.slice(0, -1).toReversed()];
          const offsets = flight.map(({ x, y }) => ({
            translate: `${x - start.x}px ${y - start.y}px`,
          }));
          this.reserveDepthTravel(ball, right.x - left.x, right.y - left.y);
          ball.animate(offsets, { duration: 1800, easing: 'steps(32)' });
        }
        this.positionEncounterCue(id, left, true);
        play(`${CAST}ghast.mp3`, 0.33);
      }
      return;
    }
  }

  encoreTimers = new Map<GuardedPlotMoment, number>();

  /** Follow the stock response without replacing its phone prompt or cutting its plate short. */
  plotEncore(id: GuardedPlotMoment, reveal: () => void, delay: number) {
    if (!this.main && isPlotEncore(id)) return;
    const selection = chartSelectionContext();
    const deadline = performance.now() + 30_000;
    const wake = () => {
      this.encoreTimers.delete(id);
      if (
        !this.svg.isConnected ||
        selection !== chartSelectionContext() ||
        performance.now() >= deadline
      )
        return;
      const retry = () => this.encoreTimers.set(id, window.setTimeout(wake, 180));
      const ownsCue = this.activeCue?.plate.dataset.scene === id && this.cueChannel.held === id;
      if (document.hidden || this.pendingEncounter || (!ownsCue && this.cueChannel.clear))
        return retry();
      if (innerWidth < 640 || isChartLineMoment(id)) {
        const p = plotRect(this.svg);
        const viewport = window.visualViewport;
        const left = viewport?.offsetLeft ?? 0;
        const viewTop = viewport?.offsetTop ?? 0;
        const top = isChartLineMoment(id) ? Math.max(viewTop, phonePlotCeiling()) : viewTop;
        const right = left + (viewport?.width ?? innerWidth);
        const bottom = viewTop + (viewport?.height ?? innerHeight);
        const visible =
          p &&
          Math.max(0, Math.min(p.b, bottom) - Math.max(top, p.t)) *
            Math.max(0, Math.min(p.r, right) - Math.max(left, p.l)) >=
            (p.r - p.l) * (p.b - p.t) * 0.5;
        if (!visible) return retry();
      }
      if (this.syncGeometry()) reveal();
    };
    window.clearTimeout(this.encoreTimers.get(id));
    this.encoreTimers.set(id, window.setTimeout(wake, delay));
  }

  showEncore(
    id: PlotEncore,
    before?: Map<string, Pt> | Set<string>,
    model?: string,
    previousHeight?: ReadonlyMap<string, number>,
  ) {
    const p = this.plot;
    if (!p) return;
    const points = [...this.plotSnapshot().values()].sort((a, b) => a.y - b.y);
    const top = points.find(measured);
    if (!top) return;
    const zh = this.hooks.locale() === 'zh';
    const unit = this.measuredAxisUnit();
    const restored = () => points.filter((q) => !before?.has(q.key));
    const count = (n: number) => new Intl.NumberFormat(zh ? 'zh-CN' : 'en-US').format(n);
    let anchor: Pt = top;
    let value: number;
    let title: string;
    let row: [string, string, string, string];
    let reading: [string, string, string] | undefined;
    let chartDrop: [string, string, string, string] | undefined;
    let sound: string;
    let size: [number, number];
    if (id === 'boat-clutch') {
      const fall = points
        .filter((q) => measured(q) && previousHeight?.has(q.key))
        .map((q) => ({ q, drop: q.y - p.t - previousHeight!.get(q.key)! }))
        .sort((a, b) => b.drop - a.drop)[0];
      if (!fall || fall.drop < 2) return;
      anchor = fall.q;
      value = Math.round(fall.drop);
      title = zh ? '史蒂夫 · 落地船救援' : 'Steve · Boat Clutch';
      row = [zh ? '图中落差' : 'Plot drop', count(value), 'px', zh ? '落差' : 'Drop'];
      if (measured(anchor)) {
        reading = [this.runName(anchor), this.measuredAxisValue(anchor.value, unit), unit];
        // The destination chart is linear. Project the old pixel height
        // into that chart using the two furthest-apart measured y positions.
        // This measures the movement on the new axis, not a change in the run.
        const samples = points.filter((q) => measured(q) && inPlot(q, p));
        const high = samples[0];
        const low = samples.at(-1);
        if (high && low && measured(high) && measured(low) && low.y > high.y) {
          const drop = (fall.drop * Math.abs(high.value - low.value)) / (low.y - high.y);
          chartDrop = [
            zh ? '按线性轴换算' : 'Drop on linear scale',
            this.measuredAxisValue(drop, unit),
            unit,
            zh ? '线性落差' : 'Axis drop',
          ];
        }
      }
      size = [62, 49];
      sound = `${CAST}boat-splash.mp3`;
    } else if (id === 'creeper-reset') {
      const runs = restored();
      if (runs.length === 0) return;
      anchor = runs[0];
      value = runs.length;
      title = zh ? '苦力怕 · 哎呀！' : 'Creeper · Aw Man!';
      row = [
        zh ? '恢复的记录' : 'Runs restored',
        count(value),
        zh ? '条' : '',
        zh ? '恢复' : 'Restored',
      ];
      size = [32, 64];
      sound = '/decorative/minecraft/game/sounds/mob-creeper-say1.mp3';
    } else if (id === 'legend-theft') {
      if (!(before instanceof Map)) return;
      const keys = new Set(points.map((q) => q.key));
      const removed = [...before.values()].filter((q) => !keys.has(q.key));
      if (removed.length === 0) return;
      anchor = removed.find((q) => measured(q)) ?? removed[0];
      value = removed.length;
      title = zh ? '末影人 · 拿走图例方块' : 'Enderman · Stolen Swatch';
      row = [
        zh ? '隐藏的记录' : 'Runs hidden',
        count(value),
        zh ? '条' : '',
        zh ? '隐藏' : 'Hidden',
      ];
      size = [54, 57];
      sound = `${IP}audio/enderman-teleport.mp3`;
    } else if (id === 'sheep-dye') {
      if (!(before instanceof Map)) return;
      const changed = points.filter(
        (q) => before.has(q.key) && before.get(q.key)?.color !== q.color,
      );
      if (changed.length === 0) return;
      anchor = changed[0];
      value = changed.length;
      title = zh ? '绵羊 · 换上新颜色' : 'Sheep · Fresh Dye';
      row = [
        zh ? '换色的记录' : 'Runs recolored',
        count(value),
        zh ? '条' : '',
        zh ? '换色' : 'Dyed',
      ];
      size = [47, 55];
      sound = '/decorative/minecraft/game/sounds/mob-sheep-say1.mp3';
    } else if (id === 'villager-census') {
      value = points.length;
      title = zh ? '村民 · 嗯哼！' : 'Villager · Hrmm!';
      row = [
        zh ? '图中的记录' : 'Runs in plot',
        count(value),
        zh ? '条' : '',
        zh ? '记录' : 'Runs',
      ];
      size = [33, 64];
      sound = `${IP}audio/villager-hmm.mp3`;
    } else {
      value = top.value;
      title = zh ? '下界传送门' : 'Nether Portal';
      const name = model ?? this.runName(top);
      const shortName = name.replace(/^DeepSeek /, '').replace(/\s+\(.*$/, '');
      row = [name, this.measuredAxisValue(value, unit), unit, shortName];
      size = [53, 66];
      sound = `${IP}audio/portal.mp3`;
    }
    // An unrelated moment cannot cut this reading short. Its own next update can.
    const scene = this.depthScene(
      id,
      anchor,
      encounterPlate(
        title,
        chartDrop && reading ? [row, reading, chartDrop] : reading ? [row, reading] : [row],
      ),
      value,
      ...size,
      2400,
    );
    if (!scene) return;
    if (id === 'boat-clutch') {
      if (measured(anchor)) scene.scene.dataset.linearReading = String(anchor.value);
      const x = this.at.x + scene.sprite.offsetLeft + size[0] / 2;
      const y = this.at.y + scene.sprite.offsetTop;
      this.depthMarker(
        scene.scene,
        { x, y: Math.max(this.encounterPlot().t + 21, y) },
        'boat-steve',
        38,
      );
      if (!reduced()) {
        const from = Math.max(-49, this.encounterPlot().t + 3 - y);
        scene.sprite.animate([{ translate: `0 ${from}px` }, { translate: '0 0' }], {
          duration: 380,
          easing: 'steps(7)',
        });
        this.reserveDepthTravel(scene.sprite, 0, from);
      }
    } else if (id === 'legend-theft' || id === 'sheep-dye') {
      scene.sprite.style.setProperty('--mc-encore-color', anchor.color);
      const block = document.createElement('i');
      block.className = `mc-encore-swatch mc-encore-swatch-${id}`;
      const x = scene.sprite.offsetLeft + size[0] * (id === 'legend-theft' ? 0.62 : 0.42);
      const y = scene.sprite.offsetTop + size[1] * (id === 'legend-theft' ? 0.65 : 0.48);
      block.style.cssText = `left:${x}px;top:${y}px;--mc-encore-color:${anchor.color}`;
      scene.scene.append(block);
    }
    this.positionEncounterCue(id, anchor, true);
    (this.hooks.playPlacement ?? this.hooks.play)(sound, 0.28);
  }

  revealOnPlot(
    id: SwitchEncounter,
    reveal: () => void,
    delay = 0,
    deadline = performance.now() + 30_000,
  ) {
    const selection = chartSelectionContext();
    const valid = () => this.svg.isConnected && selection === chartSelectionContext();
    if (window.innerWidth >= 640 || typeof IntersectionObserver === 'undefined') {
      const show = () => {
        if (valid()) reveal();
      };
      if (delay) this.later(show, delay);
      else show();
      return;
    }
    const plot = plotRect(this.svg);
    if (!plot) return;
    this.pendingEncounter?.cancel();
    const sequence = ++this.switchSequence;
    const show = () => {
      if (
        this.card.isConnected &&
        !document.hidden &&
        performance.now() < deadline &&
        valid() &&
        this.switchSequence === sequence
      ) {
        this.syncGeometry();
        reveal();
      }
    };

    // The observer targets exactly the plot, not the taller chart card or its legend.
    const hold = (initial: Rect, remaining: number) => {
      const sensor = document.createElement('div');
      const toast = document.createElement('div');
      toast.className = 'mc-pending-encounter no-export';
      toast.dataset.scene = id;
      toast.setAttribute('role', 'status');
      const icon = document.createElement('span');
      icon.className = 'mc-pending-icon';
      const image = document.createElement('img');
      image.src = encounterArt[id] ?? `${CAST}${id}.webp`;
      image.alt = '';
      icon.append(image);
      const zh = this.hooks.locale() === 'zh';
      const text = document.createElement('span');
      text.textContent = zh
        ? `图表：${pendingNames[id].zh} ↑`
        : `${pendingNames[id].en} on the chart ↑`;
      toast.append(icon, text);
      this.layer.append(sensor);
      document.body.append(toast);
      const fit = (p: Rect) => {
        const r = this.layer.getBoundingClientRect();
        const layout = `left:${p.l - r.left}px;top:${p.t - r.top}px;width:${p.r - p.l}px;height:${p.b - p.t}px`;
        if (sensor.dataset.layout !== layout) {
          sensor.dataset.layout = layout;
          sensor.style.cssText = layout;
        }
      };
      let ratio = 0;
      const readyAt = performance.now() + remaining;
      const wake = () => {
        if (performance.now() >= deadline || !valid()) return cancel();
        if (ratio < 0.5 || performance.now() < readyAt || document.hidden) return;
        const current = plotRect(this.svg);
        if (!current || visiblePlotFraction(current) < 0.5) return;
        cancel();
        show();
      };
      const observer = new IntersectionObserver(
        ([entry]) => {
          ratio = entry.intersectionRatio;
          wake();
        },
        {
          threshold: 0.5,
          rootMargin: `-${Math.ceil(phonePlotCeiling())}px 0px 0px 0px`,
        },
      );
      const expiry = window.setTimeout(() => cancel(), Math.max(0, deadline - performance.now()));
      const ready = remaining > 0 ? window.setTimeout(wake, remaining + 1) : 0;
      const cancel = () => {
        observer.disconnect();
        window.clearTimeout(expiry);
        window.clearTimeout(ready);
        document.removeEventListener('visibilitychange', wake);
        sensor.remove();
        toast.remove();
        if (this.pendingEncounter?.cancel === cancel) this.pendingEncounter = null;
      };
      this.pendingEncounter = { id, selection, cancel, fit };
      fit(initial);
      document.addEventListener('visibilitychange', wake);
      observer.observe(sensor);
    };
    if (visiblePlotFraction(plot) < 0.5) hold(plot, delay);
    else if (delay)
      this.later(() => {
        if (this.switchSequence !== sequence || !valid()) return;
        const current = plotRect(this.svg);
        if (current && visiblePlotFraction(current) < 0.5) hold(current, 0);
        else show();
      }, delay);
    else show();
  }

  dragonBreath() {
    const before = this.breathBefore;
    if (!before) return;
    if (performance.now() - before.time > 2400) {
      this.breathBefore = null;
      return;
    }
    const sw = this.card.querySelector("[data-testid='scatter-hide-non-optimal']");
    if (sw?.getAttribute('aria-checked') !== 'true' || this.pts.length === 0) return;
    const keys = new Set(this.pts.map((q) => q.key));
    const p = this.plot!;
    const c = this.at;
    const points = before.points
      .map((q) => ({
        ...q,
        x: q.x + c.x + this.card.clientLeft - before.x,
        y: q.y + c.y + this.card.clientTop - before.y,
      }))
      .filter((q) => !keys.has(q.key) && inPlot(q, p));
    if (points.length === 0) return;
    this.breathBefore = null;
    const cloud = document.createElement('div');
    cloud.className = 'mc-optimal-breath';
    cloud.dataset.points = String(points.length);
    for (const q of points) {
      const puff = document.createElement('i');
      puff.style.translate = `${Math.round(q.x - c.x - 8)}px ${Math.round(q.y - c.y - 8)}px`;
      cloud.append(puff);
    }
    this.layer.append(cloud);
    // Swoop down to the first and last vanished patches, then resume the current perch.
    const start = points[0];
    this.cue('breath', T.breath[this.hooks.locale()](points.length), start, -36);
    if (/tok\s*\/\s*\$/i.test(this.axisLabel())) {
      const worst = points
        .filter((q) => q.value !== undefined && q.value > 0)
        .sort((a, b) => a.value! - b.value!)[0];
      if (worst) {
        const x = worst.x - c.x;
        const y = worst.y - c.y;
        if (window.innerWidth >= 640) this.later(() => this.dropAnvil(worst), 4200);
        else
          this.revealOnPlot(
            'anvil',
            () => this.dropAnvil({ ...worst, x: x + this.at.x, y: y + this.at.y }),
            4200,
          );
      }
    }
    const dragon = this.actors.get('ender dragon');
    if (dragon) {
      dragon.el.dataset.breathing = '';
      if (!reduced()) {
        const rest = { transform: `translate(${dragon.x}px, ${dragon.y}px)` };
        const passes = [start, points.at(-1)!].map((q) => ({
          transform: `translate(${q.x - c.x - dragon.w / 2}px, ${q.y - c.y - dragon.h}px)`,
        }));
        this.dragonFlight(dragon, [rest, ...passes, rest], 1550, 18);
      }
      this.later(() => delete dragon.el.dataset.breathing, 3000);
    }
    this.later(() => cloud.remove(), 3000);
    this.hooks.play('/decorative/minecraft/ender-dragon.mp3', 0.24);
  }

  seriesName(point: Pt) {
    return (
      [...this.svg.querySelectorAll<SVGElement>('.line-label[data-hw-key]')]
        .find((el) => el.dataset.hwKey === point.hw && el.dataset.visible === '1')
        ?.querySelector('.ll-text')
        ?.textContent?.trim() ||
      this.card
        .querySelector<HTMLLabelElement>(`label[for="${CSS.escape(`checkbox-${point.hw}`)}"]`)
        ?.textContent?.trim() ||
      getDisplayLabel(getHardwareConfig(point.hw))
    );
  }

  retireCue(cue: HTMLDivElement, advance = true) {
    cue.remove();
    const active = this.activeCue?.plate === cue;
    if (active) {
      this.activeCue = null;
      delete this.cueChannel.clear;
      delete this.cueChannel.held;
    }
    if (this.merchant === cue) {
      this.merchant = null;
      this.tradePoint = '';
      if (!this.emptyTerrain) this.anchorVillager();
    }
    if (active && advance && !this.cueChannel.retiredForExport) advanceCueChannel(this.cueChannel);
  }

  expireCue(plate: HTMLDivElement) {
    const cue = this.activeCue;
    if (cue?.plate !== plate || performance.now() < cue.until) return;
    this.retireCue(plate);
    if (
      plate.dataset.scene === 'perch' &&
      !this.cueChannel.clear &&
      this.queuedTrade &&
      !this.eggUntil
    ) {
      const next = this.queuedTrade;
      this.queuedTrade = null;
      this.showTrade(next);
    }
  }

  positionEncounterCue(id: string, point: XY, clearLineLabels?: boolean) {
    if (this.activeCue?.plate.dataset.scene === id)
      this.positionCue(this.activeCue.plate, point, 23, clearLineLabels);
  }

  runName(point: Pt) {
    const hw = getHardwareConfig(point.hw.split('_')[0]).label;
    return typeof point.concurrency === 'number'
      ? `${hw} ${this.hooks.locale() === 'zh' ? '并发' : 'conc'} ${point.concurrency}`
      : hw;
  }

  /**
   * New scenes use the same card-local decorative layer and fixed caption channel as the old ones.
   * The viewport clamp affects only where the art fits; CSS anchors and measured values retain
   * the exact point keys from the stock point layer.
   */
  depthScene(
    id: string,
    anchor: Pt,
    caption: HTMLElement,
    value: number,
    w: number,
    h: number,
    hold = 4200,
  ) {
    if (!this.plot || !this.card.isConnected) return null;
    this.depthNodes.get(id)?.remove();
    const scene = document.createElement('div');
    scene.className = 'mc-depth-scene no-export';
    scene.dataset.mcDepth = id;
    scene.dataset.measured = String(value);
    scene.dataset.pointKey = anchor.key;
    const sprite = document.createElement('img');
    if (isChartLineMoment(id)) {
      sprite.addEventListener('load', () => {
        if (sprite.naturalWidth && sprite.naturalHeight) sprite.dataset.spriteReady = '';
      });
    }
    sprite.src = encounterArt[id] ?? `${CAST}${id}.webp`;
    sprite.alt = '';
    sprite.className = 'mc-depth-sprite';
    const p = this.encounterPlot();
    const x = Math.max(p.l + 3, Math.min(p.r - w - 3, anchor.x - w / 2));
    const targetY = id === 'wither' ? p.t + (p.b - p.t) * 0.43 - h / 2 : anchor.y - h - 6;
    const y = Math.max(p.t + 3, Math.min(p.b - h - 3, targetY));
    sprite.style.cssText = `left:${x - this.at.x}px;top:${y - this.at.y}px;width:${w}px;height:${h}px`;
    scene.append(sprite);
    this.layer.append(scene);
    this.depthNodes.set(id, scene);
    this.cue(id, caption, anchor, 23, hold);
    this.markDepthPaint(sprite, id);
    this.later(() => {
      scene.remove();
      if (this.depthNodes.get(id) === scene) this.depthNodes.delete(id);
    }, hold);
    return { scene, sprite };
  }

  markDepthPaint(sprite: HTMLImageElement, id: string) {
    const plate = this.activeCue?.plate;
    markPaintedArt(
      sprite,
      id,
      () => (this.plot ? this.encounterPlot() : null),
      undefined,
      undefined,
      {
        chart: true,
        caption: plate?.dataset.scene === id ? () => plate.isConnected : undefined,
      },
    );
  }

  markCastArt(actor: Actor, id: string, current?: () => boolean, lifetime?: PaintLifetime) {
    const plate = id === 'villager-trade' ? this.merchant : undefined;
    markPaintedArt(actor.img, id, () => (this.plot ? this.encounterPlot() : null), 5000, current, {
      chart: true,
      caption:
        id === 'creeper-fuse'
          ? () => Boolean(current?.() || this.hooks.castBlastCaption?.())
          : plate
            ? () => plate.isConnected
            : undefined,
      ...lifetime,
    });
  }

  depthMarker(scene: HTMLElement, q: XY, name: string, size: number, offset = 0) {
    const img = document.createElement('img');
    img.className = 'mc-depth-marker';
    img.alt = '';
    img.src = encounterArt[name] ?? `${CAST}${name}.webp`;
    const x = q.x - this.at.x - size / 2;
    let y = q.y - this.at.y - size / 2 + offset;
    if (this.small && scene.dataset.mcDepth === 'wither') {
      const labels = [this.redstoneText, this.villagerText].flatMap((label) =>
        label ? [label.getBoundingClientRect()] : [],
      );
      for (let i = 0; i < 2; i++) {
        for (const r of labels) {
          if (
            x + this.at.x < r.right + 4 &&
            x + this.at.x + size > r.left - 4 &&
            y + this.at.y < r.bottom + 4 &&
            y + this.at.y + size > r.top - 4
          )
            y = r.top - this.at.y - size - 4;
        }
      }
    }
    img.style.cssText = `left:${x}px;top:${y}px;width:${size}px;height:${size}px`;
    scene.append(img);
    return img;
  }

  summonWither(point: Pt) {
    const top = this.pts
      .filter((q) => q.p99 !== undefined && Number.isFinite(q.p99) && q.p99 > 0)
      .sort((a, b) => b.p99! - a.p99!)
      .slice(0, 3);
    if (top.length !== 3 || top[0].key !== point.key) return false;
    const zh = this.hooks.locale() === 'zh';
    const summon = this.depthScene(
      'wither',
      point,
      encounterPlate(
        zh ? '凋灵 · 最高 P99 首字延迟' : 'Wither · top three P99 TTFT',
        top.map((q) => [this.runName(q), seconds.format(q.p99!), zh ? '秒' : 's']),
      ),
      top[0].p99!,
      this.small ? 62 : 84,
      this.small ? 72 : 98,
    );
    if (!summon) return false;
    summon.scene.dataset.pointKeys = JSON.stringify(top.map((q) => q.key));
    for (const q of top) this.depthMarker(summon.scene, q, 'wither-skull', 26, 4);
    for (const [dx, dy] of [
      [-18, 0],
      [0, 0],
      [18, 0],
      [0, 18],
    ])
      this.depthMarker(summon.scene, { x: point.x + dx, y: point.y + dy }, 'soul-sand', 18, 22);
    const bar = document.createElement('div');
    bar.className = 'mc-wither-bar';
    bar.textContent = zh ? '凋灵' : 'Wither';
    bar.style.setProperty('--mc-wither-share', String(top[2].p99! / top[0].p99!));
    summon.scene.append(bar);
    this.positionEncounterCue('wither', point);
    this.hooks.play(`${CAST}wither.mp3`, 0.3);
    return true;
  }

  stockEncounter(
    id: 'iron-golem' | 'elder-guardian' | 'piglin' | 'blaze' | 'skeleton-volley' | 'sniffer',
    pin?: Pt,
    previous?: Pt,
  ) {
    const zh = this.hooks.locale() === 'zh';
    const axis = this.axisLabel().trim();
    const unit = axis.match(/[（(](?<unit>[^()（）]+)[）)]\s*$/u)?.groups?.unit ?? axis;
    const hasValue = (q: Pt) => Number.isFinite(q.value);
    const values = this.pts.filter(hasValue);
    const axisReading = (value: number) =>
      formatHoverValue(value, unit === 'W' ? 'y_measuredAvgPower' : undefined);
    let anchor: Pt | undefined;
    let other: Pt | undefined;
    let amount: number;
    let title: string;
    let rows: [string, string, string][];
    let width: number;
    let height: number;
    switch (id) {
      case 'iron-golem': {
        const [lead] = [...values].sort((a, b) => b.value! - a.value!);
        if (!lead || !pin || !hasValue(pin) || !unit) return;
        anchor = lead;
        other = pin;
        amount = lead.value! - other.value!;
        title = zh ? '铁傀儡 · 守护领先点' : 'Iron Golem · guarding the leader';
        rows = [
          [this.runName(lead), axisReading(lead.value!), unit],
          [`${zh ? '与其差值' : 'Gap to'} ${this.runName(other)}`, axisReading(amount), unit],
        ];
        [width, height] = [49, 92];
        break;
      }
      case 'elder-guardian': {
        const [worst] = this.pts.filter((q) => positive(q.e2e)).sort((a, b) => b.e2e! - a.e2e!);
        if (!worst || (pin && pin.key !== worst.key)) return;
        anchor = worst;
        amount = worst.e2e!;
        title = zh ? '远古守卫者 · 挖掘疲劳' : 'Elder Guardian · Mining Fatigue';
        rows = [
          [
            this.runName(worst),
            formatHoverValue(amount),
            zh ? '秒 · 端到端延迟中位数' : 's median E2E',
          ],
        ];
        [width, height] = [116, 76];
        break;
      }
      case 'piglin': {
        if (!/tok\s*\/\s*\$/i.test(unit)) return;
        const [cheap] = values.filter((q) => positive(q.value)).sort((a, b) => b.value! - a.value!);
        if (!cheap) return;
        anchor = cheap;
        amount = 1_000_000 / cheap.value!;
        title = zh ? '猪灵 · 最便宜的一笔交易' : 'Piglin · the cheapest barter';
        rows = [[this.runName(cheap), dollars.format(amount), zh ? '/ 百万 Token' : '/ M tokens']];
        [width, height] = [58, 82];
        break;
      }
      case 'blaze': {
        const [hot] = this.pts.filter((q) => positive(q.power)).sort((a, b) => b.power! - a.power!);
        if (!hot) return;
        anchor = hot;
        amount = hot.power!;
        title = zh ? '烈焰人 · 最高实测平均功率' : 'Blaze · highest measured average power';
        rows = [[this.runName(hot), formatHoverValue(amount, 'y_measuredAvgPower'), 'W']];
        [width, height] = [43, 94];
        break;
      }
      case 'skeleton-volley': {
        if (!pin || !previous || pin.key === previous.key || previous.series !== pin.series) return;
        if (!hasValue(pin) || !hasValue(previous) || !previous.value || !unit) return;
        anchor = pin;
        other = previous;
        amount = pin.value! - previous.value;
        title = zh ? '骷髅 · 两次固定点之间的箭雨' : 'Skeleton · volley between pins';
        rows = [
          [
            `${this.runName(previous)} → ${this.runName(pin)}`,
            `Δ ${amount > 0 ? '+' : ''}${axisReading(amount)}`,
            unit,
          ],
          [
            zh ? '相对变化' : 'Relative change',
            ((100 * amount) / Math.abs(previous.value)).toFixed(1),
            '%',
          ],
        ];
        [width, height] = [50, 88];
        break;
      }
      case 'sniffer': {
        const [oldest] = this.pts
          .filter((q) => /^\d{4}-\d{2}-\d{2}/.test(q.date) && Number.isFinite(Date.parse(q.date)))
          .sort((a, b) => Date.parse(a.date) - Date.parse(b.date));
        if (!oldest) return;
        anchor = oldest;
        amount = Date.parse(oldest.date);
        title = zh ? '嗅探兽 · 挖出最早记录' : 'Sniffer · dug up the oldest run';
        rows = [[this.runName(oldest), oldest.date.slice(0, 10), '']];
        [width, height] = [94, 87];
        break;
      }
    }
    const small = this.small ? 0.76 : 1;
    const reveal = this.depthScene(
      id,
      anchor,
      encounterPlate(title, rows),
      amount,
      Math.round(width * small),
      Math.round(height * small),
    );
    if (!reveal) return;
    if (other) reveal.scene.dataset.secondKey = other.key;
    const spriteCenter = () => {
      const box = reveal.sprite.getBoundingClientRect();
      return { x: box.left + box.width / 2, y: box.top + box.height / 2 };
    };
    if (id === 'iron-golem' && other) {
      const from = spriteCenter();
      const flower = this.depthMarker(reveal.scene, other, 'poppy', 26, -12);
      if (!reduced()) {
        const dx = from.x - other.x;
        const dy = from.y - other.y + 12;
        this.reserveDepthTravel(flower, dx, dy);
        flower.animate([{ translate: `${dx}px ${dy}px` }, { translate: '0 0' }], {
          duration: 650,
          easing: 'steps(6, jump-end)',
        });
      }
    } else if (id === 'piglin') {
      const from = spriteCenter();
      const gold = this.depthMarker(reveal.scene, from, 'gold-ingot', 28, 10);
      if (!reduced())
        gold.animate([{ translate: '12px 18px' }, { translate: '0 0' }], {
          duration: 490,
          easing: 'steps(5, jump-end)',
        });
    } else if (id === 'blaze') {
      const from = spriteCenter();
      for (let i = 0; i < 3; i++) {
        const phase = (i * Math.PI * 2) / 3;
        const path = Array.from({ length: 13 }, (_, n) => {
          const angle = phase + (n * Math.PI) / 6;
          return {
            translate: `${Math.round(25 * Math.cos(angle))}px ${Math.round(12 * Math.sin(angle))}px`,
          };
        });
        const rod = this.depthMarker(reveal.scene, from, 'blaze-rod', 24, 12);
        rod.style.translate = path[0].translate;
        if (!reduced())
          rod.animate(path, {
            duration: 1050,
            iterations: 4,
            easing: 'steps(2, jump-end)',
          });
      }
    } else if (id === 'skeleton-volley' && other) {
      for (const progress of [0.3, 0.53, 0.76]) {
        const arrow = this.depthMarker(
          reveal.scene,
          {
            x: other.x + (anchor.x - other.x) * progress,
            y: other.y + (anchor.y - other.y) * progress,
          },
          'arrow',
          29,
        );
        arrow.style.rotate = `${Math.atan2(anchor.y - other.y, anchor.x - other.x) + Math.PI / 6}rad`;
        if (!reduced()) {
          const dx = (other.x - anchor.x) * progress;
          const dy = (other.y - anchor.y) * progress;
          this.reserveDepthTravel(arrow, dx, dy);
          arrow.animate([{ translate: `${dx}px ${dy}px` }, { translate: '0 0' }], {
            duration: 410,
            delay: Math.round(progress * 160),
            easing: 'steps(5, jump-end)',
          });
        }
      }
    } else if ((id === 'elder-guardian' || id === 'sniffer') && !reduced()) {
      reveal.sprite.animate(
        id === 'elder-guardian'
          ? [
              { opacity: 0.4, scale: '0.82' },
              { opacity: 1, scale: '1' },
            ]
          : [
              { translate: '0 -8px' },
              { translate: '0 0' },
              { translate: '0 -8px' },
              { translate: '0 0' },
            ],
        {
          duration: id === 'elder-guardian' ? 200 : 560,
          easing: 'steps(4, jump-end)',
        },
      );
    }
    this.positionEncounterCue(id, anchor);
    // These are deliberate control/pin interactions, not ambient vocalizations.
    // Keep the gesture/mute gate but don't lose the cue to a recent stock pin effect.
    (this.hooks.playPlacement ?? this.hooks.play)(
      `${CAST}${id}.mp3`,
      id === 'elder-guardian' ? 0.3 : 0.33,
    );
  }

  measuredAxisUnit() {
    const axis = this.axisLabel().trim();
    return axis.match(/[（(](?<unit>[^()（）]+)[）)]\s*$/u)?.groups?.unit ?? axis;
  }

  measuredAxisValue(value: number, unit: string) {
    return formatHoverValue(value, unit === 'W' ? 'y_measuredAvgPower' : undefined);
  }

  measuredAxisReading(value: number | undefined) {
    if (value === undefined || !Number.isFinite(value)) return '';
    const unit = this.measuredAxisUnit();
    return `${this.measuredAxisValue(value, unit)}${unit ? ` ${unit}` : ''}`;
  }

  summonFrontierWolf() {
    if (this.cueChannel.held && this.cueChannel.held !== 'frontier-wolf') {
      this.plotEncore('frontier-wolf', () => this.summonFrontierWolf(), 40);
      return;
    }
    if (!this.syncGeometry() || !this.plot) return;
    const plot = this.plot;
    const points = this.pts.filter(measured).filter((q) => inPlot(q, plot));
    const frontier = new Map<string, Pt & { value: number }>();
    for (const ring of this.svg.querySelectorAll('.global-pareto-highlight circle')) {
      const { x, y, width, height } = ring.getBoundingClientRect();
      const center = { x: x + width / 2, y: y + height / 2 };
      const point = points
        .filter((q) => screenDistance(q, center) <= 2)
        .sort((a, b) => screenDistance(a, center) - screenDistance(b, center))[0];
      if (point) frontier.set(point.key, point);
    }
    const trail = [...frontier.values()].sort((a, b) => a.x - b.x);
    const anchor = trail.at(-1);
    if (!anchor) return;
    const previous = trail.at(-2);
    const zh = this.hooks.locale() === 'zh';
    const unit = this.measuredAxisUnit();
    const label = this.runName(anchor);
    const width = 52;
    const height = 50;
    const scene = this.depthScene(
      'frontier-wolf',
      anchor,
      encounterPlate(zh ? '狼 · 追踪帕累托前沿' : 'Wolf · Tracking the Pareto frontier', [
        [label, this.measuredAxisValue(anchor.value, unit), unit, label],
      ]),
      anchor.value,
      width,
      height,
    );
    if (!scene) return;
    scene.scene.dataset.hitKeys = JSON.stringify(trail.map((q) => q.key));
    const start = previous
      ? {
          x: anchor.x + (previous.x - anchor.x) * 0.35,
          y: anchor.y + (previous.y - anchor.y) * 0.35,
        }
      : { x: anchor.x - 16, y: anchor.y + 12 };
    const enderman = this.endermanAt === anchor.key && this.actors.get('enderman');
    let landing: XY = anchor;
    if (enderman) {
      const rest = enderman.el.getBoundingClientRect();
      const clear = this.encounterPlot();
      const left = rest.left - width / 2 - 8;
      const right = rest.right + width / 2 + 8;
      if (left - width / 2 >= clear.l + 3) landing = { x: left, y: anchor.y };
      else if (right + width / 2 <= clear.r - 3) landing = { x: right, y: anchor.y };
      else if (rest.top - height - 8 >= clear.t + 3) landing = { x: anchor.x, y: rest.top - 2 };
      else landing = { x: anchor.x, y: rest.bottom + height + 14 };
    }
    this.travelOnPlot(scene.sprite, [start, landing], 750);
    this.depthHalo(scene.scene, anchor, 'ghost');
    this.positionEncounterCue('frontier-wolf', anchor, true);
    (this.hooks.playPlacement ?? this.hooks.play)(`${CAST}frontier-wolf.mp3`, 0.32);
  }

  captureRulerSnip() {
    if (!this.syncGeometry() || !this.plot) return;
    const plot = this.plot;
    const rulers = [...this.svg.querySelectorAll('.perf-ruler')];
    const last = rulers.at(-1);
    const line = last?.querySelector<SVGLineElement>('.pr-line');
    const matrix = line?.getScreenCTM();
    if (!line || !matrix) return;
    const endpoints = rulerEndpoints(this.svg, line, matrix);
    if (!endpoints) return;
    const amount = Math.max(...endpoints) / Math.min(...endpoints);
    const ratio = formatPerfRatio(amount);
    if (!ratio) return;
    const snip = new DOMPoint(
      line.x1.baseVal.value,
      (line.y1.baseVal.value + line.y2.baseVal.value) / 2,
    ).matrixTransform(matrix);
    const live = this.pts
      .filter((q) => measured(q) && inPlot(q, plot))
      .sort((a, b) => screenDistance(a, snip) - screenDistance(b, snip))[0];
    if (!live || !inPlot(snip, plot)) return;
    const relative = { x: snip.x - this.at.x, y: snip.y - this.at.y };
    this.revealOnPlot(
      'ruler-shears',
      function cutRulers(this: Stage) {
        if (this.cueChannel.held && this.cueChannel.held !== 'ruler-shears') {
          this.plotEncore('ruler-shears', cutRulers.bind(this), 40);
          return;
        }
        if (this.svg.querySelector('.perf-ruler')) return;
        const cut = { x: this.at.x + relative.x, y: this.at.y + relative.y };
        const anchor = { ...live, ...cut };
        const zh = this.hooks.locale() === 'zh';
        const scene = this.depthScene(
          'ruler-shears',
          anchor,
          encounterPlate(zh ? '剪刀 · 剪断性能标尺' : 'Shears · Performance Ruler snip', [
            [zh ? '上次比值' : 'Last ratio', ratio, ''],
            [
              zh ? '已清除的标尺' : 'Rulers cleared',
              rulers.length.toLocaleString(zh ? 'zh' : 'en-US'),
              zh ? '把标尺' : rulers.length === 1 ? 'ruler' : 'rulers',
            ],
          ]),
          amount,
          46,
          46,
        );
        if (!scene) return;
        scene.scene.dataset.rulerRatio = ratio;
        scene.scene.dataset.rulerEndpoints = JSON.stringify(endpoints);
        scene.scene.dataset.rulerCount = String(rulers.length);
        this.travelOnPlot(scene.sprite, [{ x: cut.x + 19, y: cut.y - 10 }, cut], 340);
        this.depthHalo(scene.scene, cut, 'revival');
        this.positionEncounterCue('ruler-shears', anchor, true);
        (this.hooks.playPlacement ?? this.hooks.play)(`${CAST}ruler-shears.mp3`, 0.29);
      }.bind(this),
      300,
    );
  }

  summonStockMoment(id: StockMoment, before?: Set<string>) {
    if (!this.syncGeometry() || !this.plot) return;
    const plot = this.plot;
    // Stock legend hover dims selected points to .15; filtered runs are zero.
    // A restoration counts selected keys, not just the current hover emphasis.
    const points = (
      id === 'totem-revival' ? readPoints(this.svg, true).filter((q) => inPlot(q, plot)) : this.pts
    ).filter(measured);
    const leader = [...points].sort((a, b) => a.y - b.y)[0];
    if (!leader) return;
    const zh = this.hooks.locale() === 'zh';
    const countText = (count: number) =>
      count.toLocaleString(zh ? 'zh' : 'en-US', {
        maximumFractionDigits: 0,
      });
    const play = this.hooks.playPlacement ?? this.hooks.play;
    const unit = this.measuredAxisUnit();
    const reading = (point: Pt & { value: number }): [string, string, string] => [
      this.runName(point),
      this.measuredAxisValue(point.value, unit),
      unit,
    ];
    if (id === 'taking-inventory') {
      const count = points.length;
      const series = new Set(points.map((q) => q.series)).size;
      const scene = this.depthScene(
        id,
        leader,
        encounterPlate(zh ? '打开物品栏 · 成就达成' : 'Taking Inventory · Achievement get!', [
          [
            zh ? '可见记录' : 'Visible runs',
            countText(count),
            zh ? '条' : count === 1 ? 'run' : 'runs',
          ],
          [zh ? '可见系列' : 'Visible series', countText(series), zh ? '组' : 'series'],
        ]),
        count,
        61,
        60,
      );
      if (!scene) return;
      scene.scene.dataset.seriesCount = String(series);
      this.depthMarker(scene.scene, { x: leader.x, y: leader.y }, 'allay-gift', 28);
      play(`${CAST}taking-inventory.mp3`, 0.36);
    } else if (id === 'zombie-siege') {
      const point = [...points]
        .filter((q) => positive(q.concurrency))
        .sort((a, b) => b.concurrency! - a.concurrency! || a.y - b.y)[0];
      if (!point) return;
      const count = point.concurrency!;
      const scene = this.depthScene(
        id,
        point,
        encounterPlate(zh ? '僵尸围城 · 最高并发' : 'Zombie Siege · Highest concurrency', [
          [getHardwareConfig(point.hw.split('_')[0]).label, `${zh ? '并发' : 'conc'} ${count}`, ''],
        ]),
        count,
        42,
        70,
      );
      if (!scene) return;
      for (const shift of [-45, 45]) {
        const x = Math.min(plot.r - 20, Math.max(plot.l + 20, point.x + shift));
        const y = Math.min(plot.b - 20, Math.max(plot.t + 20, point.y - 17));
        const zombie = this.depthMarker(scene.scene, { x, y }, 'zombie', 40);
        if (!reduced())
          zombie.animate([{ translate: `${Math.sign(shift) * 9}px 0` }, { translate: '0 0' }], {
            duration: 600,
            easing: 'steps(5)',
          });
      }
      play(`${CAST}zombie-siege.mp3`, 0.31);
    } else if (id === 'diamonds-advancement') {
      const point = [...points]
        .filter((q) => positive(q.hostedCost))
        .sort((a, b) => a.hostedCost! - b.hostedCost! || a.y - b.y)[0];
      if (!point) return;
      const cost = point.hostedCost!;
      const scene = this.depthScene(
        id,
        point,
        encounterPlate(
          zh
            ? '钻石！· 每百万总 Token 最低托管成本'
            : 'Diamonds! · Lowest hosted cost per million total tokens',
          [[this.runName(point), `$${formatHoverValue(cost, 'y_costh')}/M tok`, '']],
        ),
        cost,
        62,
        62,
      );
      if (!scene) return;
      const gem = {
        x: Math.min(plot.r - 19, Math.max(plot.l + 19, point.x + 34)),
        y: Math.min(plot.b - 19, Math.max(plot.t + 19, point.y)),
      };
      this.depthMarker(scene.scene, gem, 'allay-gift', 36);
      if (!reduced())
        scene.sprite.animate([{ rotate: '-24deg' }, { rotate: '12deg' }, { rotate: '0deg' }], {
          duration: 500,
          easing: 'steps(6)',
        });
      play(`${IP}audio/challenge-complete.mp3`, 0.31);
    } else if (id === 'pearl-throw') {
      const from =
        points.find((q) => q.key === this.focusKey && q.key !== leader.key) ??
        points.filter((q) => q.key !== leader.key).sort((a, b) => b.y - a.y)[0];
      if (!from) return;
      const gap = leader.value - from.value;
      const scene = this.depthScene(
        id,
        leader,
        encounterPlate(zh ? '末影珍珠 · 掷向前沿' : 'Ender Pearl · Throw to the frontier', [
          [...reading(from), zh ? '起点' : 'From'],
          [...reading(leader), zh ? '前沿' : 'Lead'],
          [zh ? '读数差' : 'Gap', this.measuredAxisValue(gap, unit), unit, zh ? '差距' : 'Gap'],
        ]),
        gap,
        54,
        54,
      );
      if (!scene) return;
      scene.scene.dataset.fromKey = from.key;
      this.depthBeam(scene.scene, from, leader, 'pearl');
      if (!reduced())
        scene.sprite.animate([{ filter: 'brightness(1.7)' }, { filter: 'brightness(1)' }], {
          duration: 620,
          easing: 'steps(8)',
        });
      play(`${IP}audio/enderman-teleport.mp3`, 0.35);
    } else if (id === 'removed-herobrine' || id === 'totem-revival') {
      if (!before) return;
      const revived = points.filter((q) => !before.has(q.key));
      const anchor = revived.sort((a, b) => a.y - b.y)[0];
      if (!anchor) return;
      const ghost = id === 'removed-herobrine';
      if (!ghost && this.cueChannel.held && this.cueChannel.held !== id) {
        this.cueChannel.waiting ??= [];
        const waiting = this.cueChannel.waiting;
        const prior = waiting.findIndex((entry) => entry.owner === this && entry.id === id);
        if (prior !== -1) waiting.splice(prior, 1);
        const selection = chartSelectionContext();
        const plotData = this.cuePlotData();
        waiting.unshift({
          owner: this,
          id,
          show: () => {
            if (selection === chartSelectionContext() && plotData === this.cuePlotData())
              this.summonStockMoment(id, before);
          },
        });
        return;
      }
      const scene = this.depthScene(
        id,
        anchor,
        encounterPlate(
          ghost
            ? zh
              ? '已移除 Herobrine'
              : 'Removed Herobrine'
            : zh
              ? '不死图腾'
              : 'Totem of Undying',
          [
            [
              zh ? '恢复的记录' : 'Runs restored',
              countText(revived.length),
              zh ? '条' : revived.length === 1 ? 'run' : 'runs',
            ],
          ],
        ),
        revived.length,
        ghost ? 42 : 54,
        ghost ? 70 : 59,
        ghost ? 2800 : 4200,
      );
      if (!scene) return;
      scene.scene.dataset.beforeCount = String(before.size);
      for (const q of revived) this.depthHalo(scene.scene, q, ghost ? 'ghost' : 'revival');
      if (!ghost && innerWidth < 640) this.clearTotemNotice(scene.sprite);
      play(ghost ? `${IP}audio/cave.mp3` : `${CAST}totem-revival.mp3`, 0.33);
    } else if (id === 'villager-offer') {
      const earlier = points.find((q) => q.key === this.earlierPin && q.value > 0);
      const later = points.find((q) => q.key === this.previousPin && q.value > 0);
      if (!earlier || !later || earlier.key === later.key) return;
      const quote = later.value / earlier.value;
      const scene = this.depthScene(
        id,
        later,
        encounterPlate(
          zh ? '村民交易 · 嗯哼！' : 'Villager Offer · Hrmm!',
          [
            reading(earlier),
            reading(later),
            [
              zh ? '后者 ÷ 前者' : 'Second ÷ first',
              formatHoverValue(quote),
              zh ? '绿宝石' : 'emeralds',
            ],
          ],
          zh ? '交易' : 'Trade',
        ),
        quote,
        47,
        68,
      );
      if (!scene) return;
      scene.scene.dataset.fromKey = earlier.key;
      this.depthBeam(scene.scene, earlier, later, 'pearl');
      this.depthMarker(
        scene.scene,
        {
          x: Math.min(plot.r - 17, Math.max(plot.l + 17, later.x + 26)),
          y: Math.min(plot.b - 17, Math.max(plot.t + 17, later.y - 12)),
        },
        'emerald',
        33,
      );
      play(`${IP}audio/villager-hmm.mp3`, 0.38);
    } else if (id === 'shulker') {
      const anchor = [...points]
        .filter((q) => positive(q.chips))
        .sort((a, b) => b.chips! - a.chips! || a.y - b.y)[0];
      if (!anchor) return;
      const scene = this.depthScene(
        id,
        anchor,
        encounterPlate(zh ? '潜影贝 · 漂浮' : 'Shulker · Levitation', [
          [
            this.runName(anchor),
            countText(anchor.chips!),
            zh ? '芯片' : anchor.chips === 1 ? 'chip' : 'chips',
          ],
        ]),
        anchor.chips!,
        64,
        64,
      );
      if (!scene) return;
      const resting = { x: anchor.x, y: Math.min(plot.b - 4, anchor.y + 35) };
      this.travelOnPlot(scene.sprite, [resting, anchor], 790);
      this.depthHalo(scene.scene, anchor, 'ghost');
      play(`${CAST}shulker.mp3`, 0.38);
    } else {
      // Compare against the actual displayed leader. Lower-is-better axes use
      // the same relative distance test without reversing the text or units.
      const best = this.peak();
      const anchor = points.find((q) => q.key === best?.key && q.value > 0);
      if (!anchor) return;
      const close = points.filter((q) => Math.abs(q.value - anchor.value) <= anchor.value * 0.1);
      const scene = this.depthScene(
        id,
        anchor,
        encounterPlate(
          zh ? '末影龙 · 龙息' : 'Ender Dragon · Dragon’s Breath',
          [
            [
              zh ? '距榜首 10% 以内' : 'Within 10% of the leader',
              countText(close.length),
              zh ? '条' : close.length === 1 ? 'run' : 'runs',
              '≤10%',
            ],
          ],
          zh ? '末影龙息' : 'Dragon’s Breath',
        ),
        close.length,
        46,
        55,
      );
      if (!scene) return;
      scene.scene.dataset.hitKeys = JSON.stringify(close.map((q) => q.key));
      const dragon = this.actors.get('ender dragon')?.el.getBoundingClientRect();
      const mouth = {
        x: Math.min(
          plot.r - 4,
          Math.max(plot.l + 4, dragon ? dragon.left + dragon.width * 0.69 : anchor.x),
        ),
        y: Math.min(
          plot.b - 4,
          Math.max(plot.t + 4, dragon ? dragon.top + dragon.height * 0.59 : anchor.y - 25),
        ),
      };
      for (const q of close) {
        this.depthHalo(scene.scene, q, 'breath');
        this.depthBeam(scene.scene, mouth, q, 'breath');
      }
      play(`${CAST}dragon-breath.mp3`, 0.4);
    }
    if (this.activeCue) this.positionEncounterCue(id, this.activeCue.point, true);
  }

  depthHalo(scene: HTMLElement, point: XY, style: 'ghost' | 'revival' | 'breath') {
    const halo = document.createElement('i');
    halo.className = `mc-depth-halo mc-depth-halo-${style}`;
    halo.style.cssText = `left:${point.x - this.at.x}px;top:${point.y - this.at.y}px`;
    scene.append(halo);
  }

  summonFieldMob(
    id: 'charged-creeper' | 'pollen-bee' | 'axolotl-bucket' | 'flying-pig',
    previous?: Map<string, number>,
  ) {
    if (!this.syncGeometry() || !this.plot) return;
    const p = this.plot;
    const zh = this.hooks.locale() === 'zh';
    const unit = this.measuredAxisUnit();
    const points = this.pts.filter(measured);
    const reading = (q: Pt & { value: number }): [string, string, string] => [
      this.runName(q),
      this.measuredAxisValue(q.value, unit),
      unit,
    ];
    const play = this.hooks.playPlacement ?? this.hooks.play;
    if (id === 'charged-creeper') {
      const series = new Map<string, typeof points>();
      for (const q of points) {
        if (q.measuredX === undefined || !Number.isFinite(q.measuredX)) continue;
        const group = series.get(q.series) ?? [];
        group.push(q);
        series.set(q.series, group);
      }
      let biggest:
        | {
            left: (typeof points)[number];
            right: (typeof points)[number];
            gap: number;
          }
        | undefined;
      for (const group of series.values()) {
        group.sort((a, b) => a.measuredX! - b.measuredX! || a.key.localeCompare(b.key));
        for (let i = 1; i < group.length; i++) {
          const left = group[i - 1],
            right = group[i];
          const gap = Math.abs(right.value - left.value);
          if (!biggest || gap > biggest.gap) biggest = { left, right, gap };
        }
      }
      if (!biggest || biggest.gap === 0) return;
      const { left, right, gap } = biggest;
      const scene = this.depthScene(
        id,
        right,
        encounterPlate(
          zh ? '闪电苦力怕 · 同系列相邻最大差值' : 'Charged Creeper · largest adjacent gap',
          [
            reading(left),
            reading(right),
            [zh ? '差值' : 'Gap', this.measuredAxisValue(gap, unit), unit],
          ],
        ),
        gap,
        55,
        91,
      );
      if (!scene) return;
      scene.scene.dataset.fromKey = left.key;
      this.depthBeam(scene.scene, left, right, 'lightning');
      scene.sprite.animate([{ filter: 'brightness(1.8)' }, { filter: 'brightness(1)' }], {
        duration: reduced() ? 1 : 550,
      });
      play(`${CAST}${id}.mp3`, 0.46);
    } else if (id === 'pollen-bee') {
      const frontier = this.leader.filter(measured);
      const first = frontier[0],
        last = frontier.at(-1);
      if (!first || !last || first.key === last.key) return;
      const change = last.value - first.value;
      const swarm = this.depthScene(
        id,
        last,
        encounterPlate(zh ? '采粉蜜蜂 · 领先曲线' : 'Pollen Bee · Frontier', [
          reading(first),
          reading(last),
          [zh ? '前沿变化' : 'Frontier change', this.measuredAxisValue(change, unit), unit],
        ]),
        change,
        74,
        63,
      );
      if (!swarm) return;
      swarm.scene.dataset.fromKey = first.key;
      const flight = this.travelOnPlot(swarm.sprite, frontier, 1800);
      if (flight && flight.offsets.length > 1) {
        const { offsets, resting } = flight;
        swarm.sprite.dataset.travelSections = JSON.stringify(
          offsets.slice(1).flatMap((b, i) => {
            const a = offsets[i];
            return Array.from({ length: 5 }, (_, step) => {
              const range = (start: number, end: number, rest: number) => {
                const from = start + ((end - start) * step) / 5 - rest;
                const to = start + ((end - start) * (step + 1)) / 5 - rest;
                return [Math.min(from, to), Math.max(from, to)];
              };
              const [l, r] = range(a.x, b.x, resting.x);
              const [t, bottom] = range(a.y, b.y, resting.y);
              return [l, t, r, bottom];
            });
          }),
        );
      }
      for (let i = 0; i < 6; i++) {
        const q = frontier[Math.floor((i * (frontier.length - 1)) / 6)];
        const pollen = document.createElement('span');
        pollen.className = 'mc-pollen';
        pollen.style.cssText = `left:${q.x - this.at.x}px;top:${Math.max(p.t + 8, q.y - 18) - this.at.y}px;animation-delay:${i * 190}ms`;
        swarm.scene.append(pollen);
      }
      this.positionEncounterCue(id, last, true);
      play(`${CAST}${id}.mp3`, 0.36);
    } else if (id === 'axolotl-bucket') {
      const low = points.reduce<(typeof points)[number] | undefined>(
        (a, q) => (!a || q.value < a.value ? q : a),
        undefined,
      );
      if (!low) return;
      const scene = this.depthScene(
        id,
        low,
        encounterPlate(zh ? '美西螈桶 · 最低可见读数' : 'Axolotl Bucket · lowest visible reading', [
          reading(low),
        ]),
        low.value,
        56,
        56,
      );
      if (!scene) return;
      const swimmer = this.depthMarker(
        scene.scene,
        {
          x: this.at.x + scene.sprite.offsetLeft + 45,
          y: this.at.y + scene.sprite.offsetTop + 11,
        },
        'axolotl',
        59,
      );
      if (!reduced())
        swimmer.animate(
          [{ translate: '-13px 11px' }, { translate: '0 0' }, { translate: '6px 3px' }],
          { duration: 1150, easing: 'steps(12, end)' },
        );
      this.positionEncounterCue(id, low);
      play(`${CAST}${id}.mp3`, 0.47);
    } else {
      if (!previous) return;
      const rise = (q: Pt) => (previous.get(q.key) ?? q.y - p.t) - (q.y - p.t);
      const point = points.sort((a, b) => rise(b) - rise(a))[0];
      if (!point || rise(point) < 2) return;
      const scene = this.depthScene(
        id,
        point,
        encounterPlate(zh ? '进度达成 · 当猪飞的时候' : 'Advancement · When Pigs Fly', [
          reading(point),
          [zh ? '坐标轴' : 'Axis', zh ? '对数 → 线性' : 'Log → Linear', ''],
        ]),
        point.value,
        75,
        64,
      );
      if (!scene) return;
      this.travelOnPlot(
        scene.sprite,
        [{ x: point.x, y: p.t + previous.get(point.key)! }, point],
        850,
      );
      this.positionEncounterCue(id, point);
      play(`${CAST}${id}.mp3`, 0.48);
    }
  }

  changeDisc(model: string, disc: 'cat' | 'blocks') {
    const sequence = ++this.discSequence;
    const deadline = performance.now() + 30_000;
    const reveal = () => {
      if (sequence !== this.discSequence || performance.now() >= deadline || !this.syncGeometry())
        return;
      // Preserve the existing Elytra and dragon landing captions. Either can
      // be posted by the settled destination's first real leader swap.
      const oldCue = this.activeCue;
      const oldCueUntil =
        oldCue && ['elytra', 'perch', 'totem-revival'].includes(oldCue.plate.dataset.scene ?? '')
          ? oldCue.until
          : 0;
      const followThrough = Math.max(this.followThroughUntil, oldCueUntil) - performance.now();
      if (followThrough > 0) {
        this.revealOnPlot('jukebox', reveal, Math.ceil(followThrough), deadline);
        return;
      }
      const top = this.peak();
      if (!top || !Number.isFinite(top.value)) return;
      const zh = this.hooks.locale() === 'zh';
      const unit = this.measuredAxisUnit();
      const title = `${zh ? '唱片机' : 'Jukebox'} · ${disc}`;
      const scene = this.depthScene(
        'jukebox',
        top,
        encounterPlate(title, [[model, this.measuredAxisValue(top.value!, unit), unit]], title),
        top.value!,
        61,
        61,
      );
      if (!scene) return;
      const record = this.depthMarker(
        scene.scene,
        {
          x: this.at.x + scene.sprite.offsetLeft + 30,
          y: this.at.y + scene.sprite.offsetTop + 17,
        },
        `disc-${disc}`,
        47,
      );
      scene.scene.dataset.disc = disc;
      if (!reduced())
        record.animate(
          [
            { translate: '0 -25px', rotate: '-30deg' },
            { translate: '0 0', rotate: '35deg' },
          ],
          { duration: 760, easing: 'steps(11, end)' },
        );
      this.reserveDepthTravel(record, 0, -25);
      this.positionEncounterCue('jukebox', top);
      (this.hooks.playPlacement ?? this.hooks.play)(`${CAST}disc-${disc}.mp3`, 0.36);
      this.plotEncore(
        'nether-gate',
        () => {
          if (sequence === this.discSequence) this.showEncore('nether-gate', undefined, model);
        },
        4220,
      );
    };
    this.revealOnPlot('jukebox', reveal, 1000, deadline);
  }

  /** Follow the painted chart without taking input from it, or crossing a plate. */
  travelOnPlot(sprite: HTMLImageElement, path: XY[], duration: number) {
    const p = this.encounterPlot();
    const { x, y } = this.at;
    const offsets = (reduced() ? path.slice(-1) : path).map((q) => ({
      x:
        Math.max(p.l + 3, Math.min(p.r - sprite.offsetWidth - 3, q.x - sprite.offsetWidth / 2)) - x,
      y:
        Math.max(p.t + 3, Math.min(p.b - sprite.offsetHeight - 3, q.y - sprite.offsetHeight - 6)) -
        y,
    }));
    const resting = offsets.at(-1);
    if (!resting) return null;
    sprite.style.left = `${resting.x}px`;
    sprite.style.top = `${resting.y}px`;
    sprite.dataset.travelBounds = JSON.stringify([
      Math.min(...offsets.map((q) => q.x)) - resting.x,
      Math.min(...offsets.map((q) => q.y)) - resting.y,
      Math.max(...offsets.map((q) => q.x)) - resting.x,
      Math.max(...offsets.map((q) => q.y)) - resting.y,
    ]);
    if (offsets.length > 1) {
      const motion = sprite.animate(
        offsets.map((q) => ({
          translate: `${q.x - resting.x}px ${q.y - resting.y}px`,
        })),
        { easing: 'steps(18, jump-end)', duration },
      );
      motion.addEventListener(
        'finish',
        () => {
          delete sprite.dataset.travelBounds;
          delete sprite.dataset.travelSections;
        },
        { once: true },
      );
    }
    return { offsets, resting };
  }

  summonWaterBucket(key: string, before: number) {
    this.syncGeometry();
    const p = this.plot;
    const landing = this.pts.find((q) => q.key === key);
    if (!p || !landing) return;
    const after = landing.y - p.t;
    const fall = after - before;
    if (fall < 2) return;
    const zh = this.hooks.locale() === 'zh';
    const dx = landing.x > (p.l + p.r) / 2 ? -29 : 29;
    const landed = { ...landing, x: landing.x + dx };
    const unit = this.measuredAxisUnit();
    const runner = this.pts
      .filter((point) => point.key !== key && positive(point.value) && inPlot(point, p))
      .sort((a, b) => a.y - b.y)[0];
    const ratio = runner ? landing.value! / runner.value! : undefined;
    const drop = this.depthScene(
      'water-bucket-clutch',
      landing,
      encounterPlate(zh ? '水桶救援 · 史蒂夫落地' : 'MLG water bucket · Steve lands', [
        [this.runName(landing), this.measuredAxisValue(landing.value!, unit), unit],
        ...(runner && ratio !== undefined
          ? [
              [
                `${zh ? '相对于次名' : 'vs runner-up'} · ${this.runName(runner)}`,
                formatHoverValue(ratio),
                '×',
              ] as [string, string, string],
            ]
          : []),
      ]),
      fall,
      this.small ? 37 : 46,
      this.small ? 76 : 96,
    );
    if (!drop) return;
    drop.scene.dataset.before = String(before);
    drop.scene.dataset.after = String(after);
    if (runner) drop.scene.dataset.runnerKey = runner.key;
    const size = this.small ? 36 : 44;
    const path = this.travelOnPlot(drop.sprite, [{ x: landed.x, y: p.t + before }, landed], 620);
    if (!path) return;
    const foot = {
      x: this.at.x + path.resting.x + drop.sprite.offsetWidth / 2,
      y: Math.min(p.b - size / 2, this.at.y + path.resting.y + drop.sprite.offsetHeight),
    };
    const water = this.depthMarker(drop.scene, foot, 'water-block', size);
    water.classList.add('mc-water-landing', 'mc-water-block');
    const bucket = this.depthMarker(
      drop.scene,
      {
        x: Math.max(p.l + size / 2, Math.min(p.r - size / 2, foot.x + Math.sign(dx) * size)),
        y: Math.max(p.t + size / 2, foot.y - size * 0.6),
      },
      'water-bucket',
      size,
    );
    bucket.classList.add('mc-water-landing', 'mc-water-bucket');
    const sound = this.hooks.playPlacement ?? this.hooks.play;
    this.later(
      () => {
        if (!drop.scene.isConnected) return;
        bucket.dataset.landed = '';
        water.dataset.landed = '';
        if (!reduced()) {
          const splash = this.depthMarker(drop.scene, foot, 'water-splash', size + 10);
          splash.classList.add('mc-water-splash');
          splash
            .animate(
              [
                { transform: 'translateY(0) scale(1)', opacity: 0.95 },
                { transform: 'translateY(-24px) scale(1.55,.65)', opacity: 0 },
              ],
              { duration: 810, easing: 'steps(7, end)', fill: 'forwards' },
            )
            .finished.then(
              () => splash.remove(),
              () => splash.remove(),
            );
        }
        sound(`${IP}audio/bucket-empty.mp3`, 0.48);
      },
      reduced() ? 0 : 620,
    );
    this.positionEncounterCue('water-bucket-clutch', landing);
  }

  summonJockey() {
    this.syncGeometry();
    const p = this.plot;
    const ranked = this.pts.filter((q) => positive(q.ttft)).sort((a, b) => a.ttft! - b.ttft!);
    const fastest = ranked[0];
    if (!p || !fastest) return;
    const race = this.pts
      .filter((q) => q.series === fastest.series && q.date === fastest.date)
      .sort((a, b) => a.x - b.x);
    if (race.length < 2) return;
    const zh = this.hooks.locale() === 'zh';
    const dash = this.depthScene(
      'chicken-jockey',
      fastest,
      encounterPlate(zh ? '鸡骑士 · 最快首字延迟' : 'Chicken Jockey · fastest median TTFT', [
        [this.runName(fastest), formatHoverValue(fastest.ttft!), zh ? '秒' : 's'],
      ]),
      fastest.ttft!,
      this.small ? 48 : 63,
      this.small ? 96 : 126,
    );
    if (!dash) return;
    const index = race.findIndex((q) => q.key === fastest.key);
    const approach =
      index >= race.length / 2 ? race.slice(0, index + 1) : race.slice(index).toReversed();
    const drawn = this.track(race);
    const nearest = (pt: Pt) =>
      drawn.reduce(
        (best, q, i) => (screenDistance(q, pt) < screenDistance(drawn[best], pt) ? i : best),
        0,
      );
    const first = nearest(approach[0]);
    const last = nearest(fastest);
    const segment =
      first <= last ? drawn.slice(first, last + 1) : drawn.slice(last, first + 1).toReversed();
    this.travelOnPlot(dash.sprite, segment.length >= 2 ? segment : approach, 1500);
    dash.scene.dataset.pointKeys = JSON.stringify(approach.map((q) => q.key));
    (this.hooks.playPlacement ?? this.hooks.play)(`${IP}audio/chicken.mp3`, 0.48);
    this.positionEncounterCue('chicken-jockey', fastest);
  }

  summonTrader() {
    this.syncGeometry();
    const p = this.plot;
    const [, runnerUp] = this.pts.filter((q) => Number.isFinite(q.value)).sort((a, b) => a.y - b.y);
    if (!p || !runnerUp) return;
    const zh = this.hooks.locale() === 'zh';
    const unit = this.measuredAxisUnit();
    const llamaSize = this.small ? 43 : 58;
    const end = p.l + (p.r - p.l) * 0.73;
    const start = Math.min(end, p.l + llamaSize * 2.3);
    const axis = p.b - 3;
    const walk = this.depthScene(
      'wandering-trader',
      runnerUp,
      encounterPlate(zh ? '流浪商人 · 第二名交易' : 'Wandering Trader · runner-up offer', [
        [this.runName(runnerUp), this.measuredAxisValue(runnerUp.value!, unit), unit],
      ]),
      runnerUp.value!,
      this.small ? 40 : 51,
      this.small ? 79 : 101,
    );
    if (!walk) return;
    this.travelOnPlot(
      walk.sprite,
      [
        { x: start, y: axis },
        { x: end, y: axis },
      ],
      1700,
    );
    for (const [i, name] of ['trader-llama', 'trader-llama-brown'].entries()) {
      const size = llamaSize;
      const lead = size * (i + 1) * 0.88;
      const x = Math.max(p.l + size / 2, end - lead);
      const llama = this.depthMarker(walk.scene, { x, y: p.b - size / 2 - 8 }, name, size);
      const dx = Math.max(p.l + size / 2, start - lead) - x;
      if (!reduced()) {
        this.reserveDepthTravel(llama, dx, 0);
        llama.animate([{ translate: `${dx}px 0` }, { translate: '0 0' }], {
          duration: 1700,
          easing: 'steps(18, jump-end)',
        });
      }
    }
    (this.hooks.playPlacement ?? this.hooks.play)(`${CAST}wandering-trader.mp3`, 0.36);
    this.positionEncounterCue('wandering-trader', runnerUp, true);
  }

  summonAllay(panel: HTMLElement, held = false) {
    if (!held && window.innerWidth < 640 && this.plot && visiblePlotFraction(this.plot) < 0.5) {
      this.revealOnPlot('allay', () => this.summonAllay(panel, true));
      return;
    }
    const ring = this.svg.querySelector<SVGGElement>('.pin-ring')?.getScreenCTM();
    if (!ring || !this.focusKey || this.allayDelivery === this.focusKey) return;
    this.syncGeometry();
    const point = this.pts.find((q) => q.key === this.focusKey);
    if (
      !point ||
      !this.plot ||
      !Number.isFinite(point.value) ||
      Math.hypot(ring.e - point.x, ring.f - point.y) > 4
    )
      return;
    const p = this.plot;
    const zh = this.hooks.locale() === 'zh';
    const unit = this.measuredAxisUnit();
    const deliver = this.depthScene(
      'allay',
      point,
      encounterPlate(zh ? '悦灵 · 送来固定点读数' : 'Allay · pinned reading delivered', [
        [this.runName(point), this.measuredAxisValue(point.value!, unit), unit],
      ]),
      point.value!,
      this.small ? 54 : 69,
      this.small ? 58 : 74,
    );
    if (!deliver) return;
    const box = panel.getBoundingClientRect();
    const edge = {
      x: Math.min(p.r - 38, Math.max(p.l + 38, box.left)),
      y: box.top > p.b ? p.b - 8 : Math.min(p.b - 8, Math.max(p.t + 95, box.top + 85)),
    };
    const path = this.travelOnPlot(deliver.sprite, [point, edge], 1200);
    if (path) {
      const gift = this.depthMarker(
        deliver.scene,
        {
          x: this.at.x + path.resting.x + deliver.sprite.offsetWidth * 0.57,
          y: this.at.y + path.resting.y + deliver.sprite.offsetHeight * 0.72,
        },
        'allay-gift',
        24,
      );
      if (path.offsets.length > 1) {
        const start = path.offsets[0];
        const dx = start.x - path.resting.x;
        const dy = start.y - path.resting.y;
        this.reserveDepthTravel(gift, dx, dy);
        gift.animate([{ translate: `${dx}px ${dy}px` }, { translate: '0 0' }], {
          easing: 'steps(18, jump-end)',
          duration: 1200,
        });
        for (let i = 0; i < 7; i++) {
          const u = i / 7;
          const note = this.depthMarker(
            deliver.scene,
            {
              x: this.at.x + path.resting.x + deliver.sprite.offsetWidth / 2 + dx * (1 - u),
              y: this.at.y + path.resting.y + deliver.sprite.offsetHeight / 2 + dy * (1 - u),
            },
            'allay-note',
            15,
          );
          this.reserveDepthTravel(note, 0, -18);
          note
            .animate(
              [
                { translate: '0 0', opacity: 0 },
                { opacity: 1, offset: 0.14 },
                { translate: '0 -18px', opacity: 0 },
              ],
              {
                delay: i * 125,
                duration: 1760,
                easing: 'steps(8, end)',
                fill: 'both',
              },
            )
            .finished.then(
              () => note.remove(),
              () => note.remove(),
            );
        }
      }
    }
    this.allayDelivery = point.key;
    (this.hooks.playPlacement ?? this.hooks.play)(`${CAST}allay.mp3`, 0.46);
    this.positionEncounterCue('allay', point);
  }

  summonWarden() {
    if (!this.card.querySelector("[data-testid='scatter-log-scale'][aria-checked='true']")) return;
    const sorted = this.pts
      .filter((q) => q.ttft !== undefined && Number.isFinite(q.ttft) && q.ttft > 0)
      .sort((a, b) => b.ttft! - a.ttft!);
    if (sorted.length < 2) return;
    const [high, next] = sorted;
    const gap = high.ttft! - next.ttft!;
    const zh = this.hooks.locale() === 'zh';
    const unit = zh ? '秒' : 's';
    const reveal = this.depthScene(
      'warden',
      high,
      encounterPlate(zh ? '监守者 · 最高中位首字延迟' : 'Warden · highest median TTFT', [
        [this.runName(high), seconds.format(high.ttft!), unit],
        [`${zh ? '领先于' : 'Gap to'} ${this.runName(next)}`, seconds.format(gap), unit],
      ]),
      high.ttft!,
      this.small ? 43 : 56,
      this.small ? 78 : 102,
    );
    if (!reveal) return;
    reveal.scene.dataset.gap = String(gap);
    reveal.scene.dataset.secondKey = next.key;
    this.depthBeam(reveal.scene, high, next, 'warden');
    this.hooks.play(`${CAST}warden.mp3`, 0.38);
  }

  summonGhast() {
    let steepest: { left: Pt; right: Pt; slope: number } | undefined;
    const byLine = new Map<string, Pt[]>();
    for (const q of this.pts) {
      if (!Number.isFinite(q.value) || !Number.isFinite(q.measuredX)) continue;
      const key = `${q.series}:${q.date}`;
      if (!byLine.has(key)) byLine.set(key, []);
      byLine.get(key)!.push(q);
    }
    const prefer = this.svg.querySelectorAll(TRACK_SELECTOR).length > 0;
    if (!prefer) return;
    for (const points of byLine.values()) {
      const line = points.sort((a, b) => a.measuredX! - b.measuredX!);
      for (let i = 1; i < line.length; i++) {
        const left = line[i - 1];
        const right = line[i];
        const dx = right.measuredX! - left.measuredX!;
        if (dx <= 0) continue;
        const slope = (right.value! - left.value!) / dx;
        if (slope < 0 && (!steepest || slope < steepest.slope)) steepest = { left, right, slope };
      }
    }
    if (!steepest) return;
    const { left, right, slope } = steepest;
    const zh = this.hooks.locale() === 'zh';
    const axisUnit = (axis: 'x' | 'y') => {
      const label = this.svg.querySelector(`.${axis}-axis-label`)?.textContent?.trim() ?? '';
      return label.match(/[（(](?<unit>[^()（）]+)[）)]\s*$/u)?.groups?.unit ?? label;
    };
    const units = `${axisUnit('y')} ${zh ? '每' : 'per'} ${axisUnit('x')}`;
    const reveal = this.depthScene(
      'ghast',
      left,
      encounterPlate(zh ? '见鬼去吧 · 恶魂最陡斜率' : 'Return to Sender · Ghast’s steepest slope', [
        [
          `${this.runName(left)} → ${this.runName(right)}`,
          slopeFormat.format(slope).replace(/-/, '−'),
          units,
        ],
      ]),
      slope,
      this.small ? 54 : 69,
      this.small ? 62 : 79,
    );
    if (!reveal) return;
    reveal.scene.dataset.secondKey = right.key;
    this.depthBeam(reveal.scene, left, right, 'ghast');
    const fireball = this.depthMarker(reveal.scene, left, 'fireball', 28);
    if (!reduced()) {
      const dx = right.x - left.x;
      const dy = right.y - left.y;
      this.reserveDepthTravel(fireball, dx, dy);
      const offset = `translate(${dx}px,${dy}px)`;
      fireball.animate([{ transform: 'none' }, { transform: offset }, { transform: 'none' }], {
        duration: 1800,
        easing: 'steps(16, jump-end)',
        iterations: 2,
      });
    }
    this.positionEncounterCue('ghast', left);
    this.hooks.play(`${CAST}ghast.mp3`, 0.38);
  }

  dropAnvil(point: Pt) {
    if (
      this.card.querySelector("[data-testid='scatter-hide-non-optimal'][aria-checked='true']") ===
      null
    )
      return;
    const price = 1_000_000 / point.value!;
    const zh = this.hooks.locale() === 'zh';
    const reveal = this.depthScene(
      'anvil',
      point,
      encounterPlate(zh ? '太贵了！· 筛除点最高成本' : 'Too Expensive! · highest filtered cost', [
        [this.runName(point), dollars.format(price), zh ? '/ 百万 Token' : '/ M tokens'],
      ]),
      price,
      this.small ? 44 : 58,
      this.small ? 54 : 71,
    );
    if (!reveal) return;
    if (!reduced())
      reveal.sprite.animate([{ translate: '0 -45px' }, { translate: '0 0' }], {
        duration: 350,
        easing: 'steps(5, jump-end)',
      });
    this.later(() => this.hooks.play(`${CAST}anvil.mp3`, 0.45), 350);
  }

  depthBeam(scene: HTMLElement, start: XY, end: XY, kind: string) {
    const x = end.x - start.x;
    const y = end.y - start.y;
    const beam = document.createElement('span');
    beam.className = `mc-depth-beam mc-depth-beam-${kind}`;
    beam.style.cssText = `left:${start.x - this.at.x}px;top:${start.y - this.at.y}px;width:${Math.hypot(x, y)}px;rotate:${Math.atan2(y, x)}rad`;
    scene.append(beam);
  }

  reserveDepthTravel(el: HTMLElement, x: number, y: number) {
    el.dataset.sweepX = String(x);
    el.dataset.sweepY = String(y);
  }

  clearTotemNotice(sprite: HTMLImageElement) {
    const notices = this.svg.querySelectorAll('a.known-issue-annotation, .known-issue-dismiss');
    const boxes = [...notices].map((notice) => notice.getBoundingClientRect());
    const art = sprite.getBoundingClientRect();
    const overlaps = (x: number, y: number, b: DOMRect) =>
      x < b.right + 3 &&
      x + art.width + 3 > b.left &&
      y < b.bottom + 3 &&
      y + art.height + 3 > b.top;
    if (!boxes.some((box) => overlaps(art.left, art.top, box))) return;
    const plate = this.activeCue?.plate.getBoundingClientRect();
    const bounds = this.encounterPlot();
    const clampX = (x: number) => Math.max(bounds.l + 3, Math.min(bounds.r - art.width - 3, x));
    const clampY = (y: number) => Math.max(bounds.t + 3, Math.min(bounds.b - art.height - 3, y));
    const xs = [art.left, bounds.l + 3, bounds.r - art.width - 3];
    const ys = [art.top, bounds.t + 3, bounds.b - art.height - 3];
    for (const box of [...boxes, ...(plate ? [plate] : [])]) {
      xs.push(clampX(box.left - art.width - 3), clampX(box.right + 3));
      ys.push(clampY(box.top - art.height - 3), clampY(box.bottom + 3));
    }
    const candidates = xs.flatMap((x) => ys.map((y) => ({ x, y })));
    const clear = candidates.filter(({ x, y }) => !boxes.some((box) => overlaps(x, y, box)));
    const score = ({ x, y }: XY) =>
      (plate && overlaps(x, y, plate) ? 10_000 : 0) + Math.hypot(x - art.left, y - art.top);
    const position = clear.sort((a, b) => score(a) - score(b))[0];
    if (!position) return;
    sprite.dataset.cueLeft = sprite.style.left;
    sprite.dataset.cueTop = sprite.style.top;
    sprite.style.left = `${position.x - this.at.x}px`;
    sprite.style.top = `${position.y - this.at.y}px`;
  }

  cue(
    id: string,
    text: string | HTMLElement,
    point: Pt,
    dy: number,
    duration = 4200,
    holdScene = false,
  ) {
    const cue = document.createElement('div');
    cue.className = `mc-chart-cue mc-cue-foreground no-export${id === 'trade' ? ' mc-trade-foreground' : ''}`;
    cue.dataset.scene = id;
    cue.append(text);
    cue.setAttribute('aria-hidden', 'true');
    const selection = chartSelectionContext();
    const plotData = this.cuePlotData();
    const show = (
      hold = holdScene ||
        ['jukebox', 'totem-revival'].includes(id) ||
        isBossCaption(id) ||
        isGuardedPlotMoment(id) ||
        this.cueChannel.held === id,
      deferred = false,
    ) => {
      if (
        !this.svg.isConnected ||
        this.exportMenuOpen() ||
        (deferred && (selection !== chartSelectionContext() || plotData !== this.cuePlotData()))
      )
        return;
      this.cueChannel.clear?.();
      document.body.append(cue);
      this.activeCue = {
        plate: cue,
        point,
        dy,
        until: performance.now() + duration,
        selection,
        plotData,
      };
      this.cueChannel.clear = () => this.retireCue(cue, false);
      if (hold) this.cueChannel.held = id;
      this.positionCue(cue, point, dy);
      if (id === 'totem-revival' && innerWidth < 640) {
        this.activeCue.cardOffset = {
          x: parseFloat(cue.style.left) - this.at.x,
          y: parseFloat(cue.style.top) - this.at.y,
        };
      }
      const deadline = this.activeCue.until;
      this.later(() => this.expireCue(cue), Math.ceil(deadline - performance.now()));
    };
    // Keep one plate visible. A newer caption from the same scene can replace
    // its own cue; a pointer-hover trade cannot clip an active boss reading.
    if (
      this.cueChannel.held &&
      this.cueChannel.held !== id &&
      (id !== 'jukebox' ||
        this.cueChannel.held === 'elytra' ||
        this.cueChannel.held === 'totem-revival' ||
        isBossCaption(this.cueChannel.held) ||
        isGuardedPlotMoment(this.cueChannel.held))
    ) {
      this.cueChannel.waiting ??= [];
      const waiting = this.cueChannel.waiting;
      const prior = waiting.findIndex((entry) => entry.owner === this && entry.id === id);
      if (prior !== -1) waiting.splice(prior, 1);
      waiting.push({ owner: this, id, show: () => show(true, true) });
    } else show();
    return cue;
  }

  positionCue(
    cue: HTMLElement,
    point: XY,
    dy: number,
    clearLineLabels = cue.dataset.scene === 'wandering-trader' ||
      cue.dataset.scene === 'pollen-bee' ||
      (cue.dataset.scene === 'boat-clutch' && innerWidth < 640),
  ) {
    const phoneBreath = cue.dataset.scene === 'dragon-breath' && this.small;
    const phoneTotem = cue.dataset.scene === 'totem-revival' && innerWidth < 640;
    const phoneBoat = cue.dataset.scene === 'boat-clutch' && innerWidth < 640;
    const phoneEncounter = innerWidth < 640 && this.depthNodes.has(cue.dataset.scene ?? '');
    const p = phoneEncounter ? this.encounterPlot() : this.plot!;
    const { x, y } = this.at;
    const villagerOffer = cue.dataset.scene === 'villager-offer';
    const landBeside = cue.dataset.scene === 'pearl-throw' && !this.small;
    const contained =
      phoneBreath ||
      phoneTotem ||
      villagerOffer ||
      isPlotEncore(cue.dataset.scene ?? '') ||
      isChartLineMoment(cue.dataset.scene ?? '') ||
      cue.dataset.scene === 'frontier-wolf' ||
      cue.dataset.scene === 'ruler-shears';
    const withinPlot = landBeside || contained;
    cue.style.maxWidth = `${contained ? p.r - p.l - 8 : this.card.clientWidth - 20}px`;
    const w = cue.offsetWidth;
    const h = cue.offsetHeight;
    const minLeft = withinPlot ? Math.max(10, p.l - x + 4) : 10;
    const plotLimit = (withinPlot ? p.r - x - 4 : this.card.clientWidth - 10) - w;
    const flipped = villagerOffer && point.x - x + 43 > plotLimit;
    const offer = flipped
      ? this.depthNodes.get('villager-offer')?.querySelector<HTMLElement>('.mc-depth-sprite')
      : null;
    const besideActor = offer ? offer.offsetLeft - w - 4 : point.x - x - w - 4;
    // A plate that flips may move vertically to clear other art, but must not
    // drift back across the actor while looking for that position.
    const maxLeft = Math.max(
      minLeft,
      flipped ? (besideActor >= minLeft ? besideActor : point.x - x - w) : plotLimit,
    );
    const clampLeft = (v: number) => Math.max(minLeft, Math.min(maxLeft, v));
    const rightAligned = cue.dataset.scene === 'pollen-bee' && this.small;
    const beside = point.x - x + 43 <= plotLimit ? point.x - x + 43 : point.x - x - w - 43;
    const preferred = rightAligned
      ? maxLeft
      : clampLeft(landBeside || villagerOffer ? beside : point.x - x + 9);
    const min = Math.max(4, p.t - y + 4);
    const max = Math.max(min, p.b - y - h - 4);
    const clamp = (v: number) => Math.max(min, Math.min(max, v));
    const overlay = this.layer.getBoundingClientRect();
    const speaker = this.actors.get('villager')?.el;
    const standing =
      cue.dataset.scene === 'ruler-shears'
        ? [this.actors.get('enderman'), this.actors.get('creeper')].flatMap((actor) => {
            if (!actor?.el.isConnected) return [];
            const rect = actor.el.getBoundingClientRect();
            const currentX = rect.left - overlay.left;
            const currentY = rect.top - overlay.top;
            const rise = actor.name === 'creeper' ? 18 : 0;
            return [
              {
                l: Math.min(actor.x, currentX),
                r: Math.max(actor.x + actor.w, currentX + rect.width),
                t: Math.min(actor.y, currentY) - rise,
                b: Math.max(actor.y + actor.h, currentY + rect.height),
              },
            ];
          })
        : [];
    // Accuracy notes are stock UI, not plot labels. Keep their hit targets
    // and all of their visible text outside the decorative plate.
    const stockNotices = [
      ...this.svg.querySelectorAll<SVGElement>('.known-issue-annotation, .known-issue-dismiss'),
    ];
    const art = [...this.depthNodes.values()].flatMap((scene) =>
      scene.isConnected
        ? [...scene.querySelectorAll<HTMLElement>('.mc-depth-sprite, .mc-depth-marker')]
        : [],
    );
    const obstaclesAtRest = [
      ...(this.redstoneText ? [this.redstoneText] : []),
      ...(this.villagerText ? [this.villagerText] : []),
      ...(speaker ? [speaker] : []),
      ...stockNotices,
      ...art,
      ...(clearLineLabels
        ? [...this.svg.querySelectorAll<SVGRectElement>(".line-label[data-visible='1'] .ll-bg")]
        : []),
    ]
      .filter((el) => el !== cue)
      .flatMap((el) => {
        const kind = el.parentElement?.dataset.mcDepth;
        if (el instanceof HTMLElement && el.classList.contains('mc-depth-sprite')) {
          // Reserve the full-size actor throughout its entrance; keep the plate
          // off the whole drop or dig, not just the current animation frame.
          const rise = kind === 'anvil' ? 45 : kind === 'sniffer' ? 8 : 0;
          const intervals: number[][] = el.dataset.travelSections
            ? JSON.parse(el.dataset.travelSections)
            : [el.dataset.travelBounds ? JSON.parse(el.dataset.travelBounds) : [0, 0, 0, 0]];
          // The phone Totem moves around the notice without relocating its existing plate.
          const left = el.dataset.cueLeft
            ? Math.round(parseFloat(el.dataset.cueLeft))
            : el.offsetLeft;
          const top = el.dataset.cueTop ? Math.round(parseFloat(el.dataset.cueTop)) : el.offsetTop;
          return intervals.map(([l, t, r, b]) => ({
            l: left + l,
            r: left + el.offsetWidth + r,
            t: top - rise + t,
            b: top + el.offsetHeight + 2 + b,
          }));
        }
        if (el instanceof HTMLElement && el.classList.contains('mc-depth-marker')) {
          const margin =
            kind === 'blaze' ? 27 : kind === 'piglin' ? 18 : kind === 'skeleton-volley' ? 10 : 4;
          const sx = Number(el.dataset.sweepX ?? 0);
          const sy = Number(el.dataset.sweepY ?? 0);
          return {
            l: el.offsetLeft - margin + Math.min(0, sx),
            r: el.offsetLeft + el.offsetWidth + margin + Math.max(0, sx),
            t: el.offsetTop - margin + Math.min(0, sy),
            b: el.offsetTop + el.offsetHeight + margin + Math.max(0, sy),
          };
        }
        const r = el.getBoundingClientRect();
        if (!r.width || !r.height) return [];
        return {
          l: r.left - overlay.left,
          r: r.right - overlay.left,
          t: r.top - overlay.top - (el === speaker ? 15 : 0),
          b: r.bottom - overlay.top,
        };
      });
    const nearby = [...obstaclesAtRest, ...standing];
    const initial = clamp(point.y - y + (landBeside ? -h / 2 : dy));
    let left = preferred;
    let top = initial;
    let distance = Infinity;
    for (const l of new Set([
      preferred,
      minLeft,
      maxLeft,
      ...nearby.flatMap((r) => [clampLeft(r.l - w - 4), clampLeft(r.r + 4)]),
    ])) {
      const obstacles = nearby.filter((r) => r.l < l + w + 4 && r.r + 4 > l);
      for (const t of [
        initial,
        ...obstacles.flatMap((r) => [clamp(r.t - h - 4), clamp(r.b + 4)]),
      ]) {
        const d = Math.hypot(l - preferred, t - initial);
        if (d < distance && obstacles.every((r) => t + h + 4 <= r.t || t >= r.b + 4)) {
          left = l;
          top = t;
          distance = d;
        }
      }
    }
    if (distance === Infinity && clearLineLabels) {
      // A wide localized plate can run out of positions if it must avoid
      // every stock label as well as the moving cast. Put art clearance first.
      this.positionCue(cue, point, dy, false);
      return;
    }
    cue.style.left = `${Math.round(left + overlay.left)}px`;
    cue.style.top = `${Math.round(top + overlay.top)}px`;
    // The Boat's final placement includes its reserved drop path. Keep
    // that placement through the hold even when the surrounding cast moves.
    if (phoneBoat && this.activeCue?.plate === cue) {
      this.activeCue.cardOffset = {
        x: parseFloat(cue.style.left) - x,
        y: parseFloat(cue.style.top) - y,
      };
    }
  }

  elytraLap(top: Pt) {
    const line = this.pts
      .filter((q) => q.series === top.series && q.date === top.date)
      .sort((a, b) => a.x - b.x);
    if (line.length < 2) return;
    const s = this.actors.get('steve');
    if (!s) return;
    const track = this.track(line);
    const label = T.elytra[this.hooks.locale()](this.seriesName(top), line.length);
    const c = this.at;
    const duration = 2800;
    const x0 = line[0].x;
    const delta = Math.max(1, line.at(-1)!.x - x0);
    for (const [index, q] of line.entries()) {
      const fraction = (q.x - x0) / delta;
      this.later(
        () => {
          const rocket = document.createElement('span');
          rocket.className = 'mc-elytra-rocket';
          rocket.dataset.rocket = String(index + 1);
          rocket.style.left = `${Math.round(q.x - c.x)}px`;
          rocket.style.top = `${Math.round(q.y - c.y - s.h / 2)}px`;
          this.layer.append(rocket);
          this.later(() => rocket.remove(), 1100);
        },
        reduced() ? 0 : Math.round(fraction * (duration - 350)),
      );
    }
    if (reduced()) {
      this.cue('elytra', label, line[0], -36, 1400);
      return;
    }
    this.placing = false;
    s.motion?.cancel();
    s.el.dataset.elytra = '';
    const plate = this.cue('elytra', label, line[0], -36, duration + 200, true);
    s.el.dataset.face = 'right';
    this.land(s, track.at(-1)!);
    this.steveAt = 1;
    const n = Math.min(40, Math.max(2, track.length));
    this.animate(
      s,
      Array.from({ length: n }, (_, i) => {
        const q = track[Math.round((i * (track.length - 1)) / (n - 1))];
        return {
          transform: `translate(${q.x - c.x - s.w / 2}px, ${q.y - c.y - s.h}px)`,
        };
      }),
      duration,
      36,
      () => {
        delete s.el.dataset.elytra;
      },
    );
    const motion = s.motion;
    motion?.addEventListener(
      'cancel',
      () => {
        if (s.motion === motion || !s.motion) delete s.el.dataset.elytra;
        this.retireCue(plate);
      },
      { once: true },
    );
    return { duration, plate };
  }
  drawBoss(peak: Pt) {
    const p = this.plot!;
    const share = Math.max(0, Math.min(1, (p.b - peak.y) / Math.max(1, p.b - p.t)));
    if (!this.boss) {
      this.boss = document.createElement('div');
      this.boss.className = 'mc-boss-bar no-export';
      this.boss.setAttribute('aria-hidden', 'true');
      this.boss.innerHTML = '<span></span><i><b></b></i><small class="mc-crystals-left"></small>';
      this.svg.before(this.boss);
    }
    this.boss.style.width = `${this.cardBounds.width * (this.small ? 0.46 : 0.4)}px`;
    this.boss.querySelector('span')!.textContent = T.boss[this.hooks.locale()];
    (this.boss.querySelector('b') as HTMLElement).style.transform = `scaleX(${share.toFixed(3)})`;
    this.boss.dataset.share = share.toFixed(3);
    this.boss.hidden = false;
    const unit = this.measuredAxisUnit();
    const formattedPeak =
      peak.value !== undefined && Number.isFinite(peak.value)
        ? this.measuredAxisValue(peak.value, unit)
        : '';
    this.boss.dataset.peak = formattedPeak;
    this.boss.dataset.unit = unit;
    this.crystalCount();
    // A new leader: the bar flashes white, as the game's does when the dragon is hit.
    const key = peak.hw ? `${peak.hw}:${peak.color}` : peak.color;
    if (this.bossKey && key !== this.bossKey && !this.wasZoomed) {
      this.boss.dataset.flash = 'true';
      this.later(() => delete this.boss?.dataset.flash, 1200);
      const d = this.actors.get('ender dragon');
      if (d) {
        d.el.dataset.roar = '';
        this.later(() => delete d.el.dataset.roar, 1400);
      }
      if (peak.hw && formattedPeak)
        this.hooks.onScene?.(
          'risingLeader',
          `${this.seriesName(peak)} · ${formattedPeak}${unit ? ` ${unit}` : ''}`,
        );
      this.hooks.play('/decorative/minecraft/ender-dragon.mp3', 0.28);
    }
    this.bossKey = key;
  }

  circle() {
    const d = this.actors.get('ender dragon');
    const peak = this.peak();
    if (!d || !peak || d.moving || this.moving() >= MAX_MOVING || reduced()) return;
    const rx = Math.min(this.small ? 37 : 76, d.x, this.card.clientWidth - d.x - d.w);
    const ry = this.small ? 31 : 51;
    const frames: Keyframe[] = [{ transform: `translate(${d.x}px, ${d.y}px)` }];
    for (let i = 0; i <= 16; i++) {
      const t = (i / 16) * Math.PI * 2;
      frames.push({
        transform: `translate(${Math.round(d.x + Math.sin(t) * Math.max(0, rx))}px, ${Math.round(d.y + Math.cos(t) * ry)}px)`,
      });
    }
    frames.push({ transform: `translate(${d.x}px, ${d.y}px)` });
    this.dragonFlight(d, frames, 5200, 32);
  }

  dragonFlight(
    d: Actor,
    frames: Keyframe[],
    duration: number,
    steps: number,
    landed?: () => void,
    lifetime?: PaintLifetime,
    hover?: DragonProofHover,
  ) {
    this.fly(d, true, lifetime);
    const end = () => {
      this.fly(d, false);
      landed?.();
    };
    this.animate(d, frames, duration, steps, () => {
      if (!hover?.pending()) return end();
      // Preserve the exact travel. On a missed frame the same decoded GIF
      // keeps flapping at the safe end keyframe while its paint check resumes.
      const last = frames.at(-1)!;
      hover.start(performance.now() + PERCH_PROOF_HOVER_MS);
      d.el.dataset.proofHover = '';
      this.animate(d, [last, last], PERCH_PROOF_HOVER_MS, 1, () => {
        delete d.el.dataset.proofHover;
        hover.end();
        end();
      });
      const motion = d.motion;
      if (!motion) return;
      motion.addEventListener('cancel', () => delete d.el.dataset.proofHover, { once: true });
      const observe = () => {
        if (d.motion !== motion) return;
        if (hover.pending()) requestAnimationFrame(observe);
        else motion.finish();
      };
      requestAnimationFrame(observe);
      this.watchDragonMotion(d);
    });
    this.watchDragonMotion(d);
  }

  watchDragonMotion(d: Actor) {
    const motion = d.motion;
    if (motion && window.innerWidth < 640) {
      const stop = watchFlightLabels(() =>
        d.motion === motion && d.img.isConnected ? [d.img] : null,
      );
      const retire = () => {
        stop();
        if (!d.motion) delete d.img.dataset.mcYieldLabels;
      };
      motion.addEventListener('finish', retire, { once: true });
      motion.addEventListener('cancel', retire, { once: true });
    }
  }

  animate(a: Actor, frames: Keyframe[], duration: number, steps: number, finish?: () => void) {
    a.motion?.cancel();
    a.moving++;
    const motion = a.el.animate(frames, {
      duration,
      easing: `steps(${steps}, jump-end)`,
    });
    a.motion = motion;
    const done = (event: Event) => {
      a.moving--;
      if (a.motion !== motion) return;
      a.motion = undefined;
      if (event.type === 'finish') finish?.();
    };
    motion.addEventListener('finish', done, { once: true });
    motion.addEventListener('cancel', done, { once: true });
  }

  swoop() {
    const d = this.actors.get('ender dragon');
    if (!d || reduced() || this.leader.length < 2) return;
    const c = this.cardRect();
    const path = this.leader.map((q) => [
      snap(q.x - c.left - d.w / 2),
      snap(q.y - c.top - d.h - 6),
    ]);
    const frames: Keyframe[] = [{ transform: `translate(${d.x}px, ${d.y}px)` }];
    for (const [x, y] of path) frames.push({ transform: `translate(${x}px, ${y}px) scaleX(-1)` });
    frames.push({ transform: `translate(${d.x}px, ${d.y}px)` });
    this.dragonFlight(d, frames, 2600, 24);
    this.hooks.play('/decorative/minecraft/ender-dragon.mp3', 0.2);
    // Dragon's breath: purple clouds left along the line, fading block by block.
    this.leader.forEach((q, i) => {
      this.later(
        () => {
          const puff = document.createElement('span');
          puff.className = 'mc-breath';
          puff.style.transform = `translate(${snap(q.x - c.left - 8)}px, ${snap(q.y - c.top - 22)}px)`;
          this.layer.append(puff);
          this.later(() => puff.remove(), 1800);
        },
        (2600 * (i + 1)) / (this.leader.length + 2),
      );
    });
  }

  /** In flight the dragon flaps (the animated sprite); at rest it sits in the perched pose. */
  fly(d: Actor, on: boolean, lifetime?: PaintLifetime) {
    d.img.src = on ? DRAGON_FLY : ART['ender dragon'].src;
    if (on) {
      delete d.el.dataset.perch;
      d.el.dataset.fly = 'true';
    } else {
      delete d.el.dataset.fly;
      d.el.dataset.perch = 'true';
    }
    this.markCastArt(
      d,
      on ? 'dragon-flight' : 'dragon-perch',
      () => Boolean(d.el.dataset.fly) === on,
      lifetime,
    );
  }

  // ------------------------------------------------------------ Steve and Alex
  track(line: Pt[]) {
    const point = line[0];
    if (!point) return line;
    const key = `roofline-${point.series}`;
    const dated = `${key}__${encodeURIComponent(point.date)}`;
    const paths = [...this.svg.querySelectorAll<SVGPathElement>(TRACK_SELECTOR)].filter(
      (el) => el.style.opacity !== '0' && el.style.display !== 'none',
    );
    const path =
      paths.find((el) => el.classList.contains(dated)) ??
      paths.find((el) => el.classList.contains(key));
    if (!path) return line;
    const matrix = path.getScreenCTM();
    const d = path.getAttribute('d');
    if (!matrix || !d) return line;
    // Sample the actual curved stroke, not the straight chords between scatter markers.
    // Store card-relative samples so page scrolling does not invalidate the path cache.
    const p = this.plot!;
    const { x, y } = this.at;
    const sig = [
      d,
      matrix.a,
      matrix.b,
      matrix.c,
      matrix.d,
      Math.round(matrix.e - x),
      Math.round(matrix.f - y),
      Math.round(p.l - x),
      Math.round(p.r - x),
      Math.round(p.t - y),
      Math.round(p.b - y),
    ].join(',');
    let cached = this.tracks.get(path);
    if (cached?.sig !== sig) {
      // A CTM/clip change reprojects the same local curve. Avoid re-running hundreds of
      // synchronous SVG geometry calls while the stock plot is scrolling or zooming.
      let local = cached?.d === d ? cached.local : undefined;
      if (!local) {
        const length = path.getTotalLength();
        const samples = Math.max(1, Math.min(512, Math.ceil(length / 3)));
        local = Array.from({ length: samples + 1 }, (_, i) =>
          path.getPointAtLength((length * i) / samples),
        );
      }
      let longest: XY[] = [];
      let run: XY[] = [];
      const { a, b, c, d: m, e, f } = matrix;
      for (const sample of local) {
        const sx = sample.x * a + sample.y * c + e;
        const sy = sample.x * b + sample.y * m + f;
        if (inPlot({ x: sx, y: sy }, p)) {
          run.push({ x: sx - x, y: sy - y });
        } else {
          if (run.length > longest.length) longest = run;
          run = [];
        }
      }
      cached = {
        d,
        local,
        sig,
        points: run.length > longest.length ? run : longest,
      };
      this.tracks.set(path, cached);
    }
    return cached.points.length > 0 ? cached.points.map((q) => ({ x: q.x + x, y: q.y + y })) : line;
  }

  walk(name: 'steve' | 'alex', anchor = false, returnMs = 0, path?: XY[]) {
    if (name === 'steve' && this.placing) return;
    if (name === 'alex' && !this.main) return;
    const actor = this.actors.get(name);
    if (!anchor && (actor?.moving || this.moving() >= MAX_MOVING)) return;
    const line = name === 'alex' && this.second.length > 0 ? this.second : this.leader;
    const track = path ?? this.track(line);
    const a = this.actor(name);
    const p = this.plot!;
    if (track.length < 2) {
      const q = this.pts[name === 'steve' ? 0 : this.pts.length - 1];
      this.land(a, q ?? { x: p.l + (name === 'steve' ? BLOCK * 3 : BLOCK * 7), y: p.b });
      return;
    }
    const n = track.length - 1;
    const at = name === 'steve' ? this.steveAt : this.alexAt;
    const start = Math.round(at * n);
    if (anchor) {
      this.land(a, track[start], returnMs);
      return;
    }
    const sign = name === 'steve' ? this.steveStep : this.alexStep;
    const step = this.small ? 0.14 : 0.09;
    const direction = at + sign * step < 0 || at + sign * step > 1 ? -sign : sign;
    const end = Math.max(0, Math.min(n, Math.round((at + direction * step) * n)));
    a.el.dataset.face = track[end].x >= track[start].x ? 'right' : 'left';
    const frames: Keyframe[] = [];
    const steps = Math.min(24, Math.max(1, Math.abs(end - start)));
    for (let i = 0; i <= steps; i++) {
      const q = track[Math.round(start + ((end - start) * i) / steps)];
      const x = q.x - this.at.x - this.cardBounds.left - a.w / 2;
      const y = q.y - this.at.y - this.cardBounds.top - a.h;
      frames.push({
        transform: `translate(${Math.round(x)}px, ${Math.round(y)}px)`,
      });
    }
    this.land(a, track[end]);
    const mine = name === 'steve' && this.ticks % 4 === 0;
    this.animate(a, frames, 1180, steps, () => {
      if (mine && !this.placing) {
        a.el.dataset.mining = '';
        this.later(() => {
          if (!this.placing) delete a.el.dataset.mining;
        }, 640);
      }
    });
    if (name === 'steve') {
      this.steveAt = end / n;
      this.steveStep = direction;
    } else {
      this.alexAt = end / n;
      this.alexStep = direction;
    }
  }

  // ------------------------------------------------------------ Enderman
  roostEnderman(point?: Pt) {
    const e = this.actor('enderman');
    const p = this.plot!;
    const q =
      point ??
      this.pts.find((pt) => pt.key === this.endermanAt) ??
      this.second.at(-1) ??
      this.pts.at(-1);
    if (q && performance.now() < this.carriedUntil) this.stagePointActor(e, q, 0);
    else this.land(e, q ?? { x: p.r - e.w, y: p.b });
    this.endermanAt = q?.key ?? '';
    this.hold(q?.color);
  }

  hold(color?: string) {
    const e = this.actors.get('enderman');
    if (!e) return;
    let block = e.el.querySelector<HTMLElement>('.mc-held');
    if (!block) {
      block = document.createElement('i');
      block.className = 'mc-held';
      e.el.append(block);
    }
    if (color) block.style.backgroundColor = color;
  }

  enderTake(color: string) {
    this.teleport();
    this.hold(color);
  }

  teleport(reaction = true, target?: Pt) {
    const e = this.actors.get('enderman');
    if (!e || this.pts.length === 0 || this.emptyTerrain) return;
    const now = performance.now();
    if (!target && (now < this.carriedUntil || now - this.lastTeleport < 1500)) return;
    this.lastTeleport = now;
    const pointer = this.pointer;
    const current = this.pts.find((q) => q.key === this.endermanAt);
    const viable = this.pts.filter(
      (q) =>
        q.key !== this.endermanAt &&
        q.key !== this.creeperAt &&
        (!current || q.hw !== current.hw) &&
        (!pointer || Math.hypot(q.x - pointer.x, q.y - pointer.y) > 62),
    );
    const next =
      target ?? viable[(this.ticks * 7) % viable.length] ?? this.pts.find((q) => q !== current);
    if (!next) return;
    this.particles(e.x + e.w / 2, e.y + e.h / 2);
    if (target) {
      this.carriedUntil = now + 2100;
      e.el.dataset.carryingPoint = target.key;
      this.later(() => {
        if (performance.now() >= this.carriedUntil - 10) delete e.el.dataset.carryingPoint;
      }, 2110);
    }
    this.roostEnderman(next);
    if (reaction || target)
      this.markCastArt(
        e,
        target ? 'enderman-carry' : 'enderman-teleport',
        () =>
          this.endermanAt === next.key && (!target || e.el.dataset.carryingPoint === target.key),
      );
    this.particles(e.x + e.w / 2, e.y + e.h / 2);
    if (reaction)
      (this.hooks.playPlacement ?? this.hooks.play)(`${IP}audio/enderman-teleport.mp3`, 0.4);
  }

  /** Choose the nearest in-plot pedestal clear of the tooltip, cast and live caption. */
  stagePointActor(actor: Actor, q: Pt, duration: number) {
    const p = this.plot!;
    const displacement = actor.name === 'steve' ? actor.w + 12 : actor.w / 2 + 5;
    const gap = 6;
    const obstacles = [
      ...[...this.actors.values()].filter((a) => a !== actor).map((a) => a.el),
      ...document.querySelectorAll<HTMLElement>(TOOLTIP_SELECTOR),
      ...(this.activeCue ? [this.activeCue.plate] : []),
    ]
      .filter((el) => el.getClientRects().length > 0 && Number(getComputedStyle(el).opacity) > 0.1)
      .map((el) => el.getBoundingClientRect());
    const candidates = [-1, 1, -2, 2, -3, 3].flatMap((dir) =>
      [-10, 20, -45, 49].map((rise) => ({
        x: Math.max(
          p.l + gap,
          Math.min(p.r - actor.w - gap, q.x + dir * displacement - actor.w / 2),
        ),
        y: Math.max(p.t + gap, Math.min(p.b - actor.h - gap, q.y - actor.h + rise)),
      })),
    );
    const score = ({ x, y }: XY) =>
      obstacles.reduce(
        (n, r) =>
          n +
          Math.max(0, Math.min(x + actor.w + 8, r.right) - Math.max(x - 8, r.left)) *
            Math.max(0, Math.min(y + actor.h + 5, r.bottom) - Math.max(y - 5, r.top)),
        0,
      ) *
        1000 +
      Math.hypot(x + actor.w / 2 - q.x, y + actor.h - q.y);
    candidates.sort((a, b) => score(a) - score(b));
    this.place(actor, candidates[0].x, candidates[0].y, duration);
  }

  particles(x: number, y: number) {
    if (reduced()) return;
    for (let i = 0; i < 6; i++) {
      const s = document.createElement('span');
      s.className = 'mc-ender-particle';
      s.style.transform = `translate(${snap(x + (i - 3) * 6)}px, ${snap(y + ((i * 5) % 18) - 9)}px)`;
      this.layer.append(s);
      this.later(() => s.remove(), 1150);
    }
  }

  // ------------------------------------------------------------ pointer
  onMove = (event: PointerEvent) => {
    this.chartActivity = performance.now();
    if (!this.plot) return;
    const x = event.clientX;
    const y = event.clientY;
    if (
      this.actors.has('villager') &&
      event.pointerType !== 'touch' &&
      event.target instanceof Element &&
      event.target.closest('.dot-hit-area, .dot-group, .unofficial-overlay-pt')
    ) {
      this.tradePointer = { x, y };
      if (!this.tradeFrame) {
        this.tradeFrame = afterFrame(() => {
          this.tradeFrame = undefined;
          const c = this.cardRect();
          const q = this.nearestPoint(
            this.tradePointer.x - c.left + this.at.x,
            this.tradePointer.y - c.top + this.at.y,
            12,
          );
          if (q) this.showTrade(q);
        });
      }
    }
    const prev = this.pointer;
    if (!prev || Math.hypot(prev.x - x, prev.y - y) > 6)
      this.pointer = { x, y, since: performance.now() };
    const now = performance.now();
    if (now - this.lastHoverRead < 125 || this.hoverFrame) return;
    this.lastHoverRead = now;
    this.hoverFrame = afterFrame(() => {
      this.hoverFrame = undefined;
      const pointer = this.pointer;
      if (pointer) this.readHover(pointer.x, pointer.y);
    });
  };

  readHover(x: number, y: number) {
    const c = this.cardRect();
    const lx = x - c.left;
    const ly = y - c.top;
    // There can be several tooltips on a page (one per chart, some hidden); use the shown one.
    const tip = [...document.querySelectorAll<HTMLElement>(TOOLTIP_SELECTOR)].find((t) => {
      const cs = getComputedStyle(t);
      return (
        t.getClientRects().length > 0 && cs.visibility !== 'hidden' && Number(cs.opacity) > 0.05
      );
    });
    const tipShown = Boolean(tip);
    const e = this.actors.get('enderman');
    if (e && !this.stalking) {
      const dx = Math.max(e.x - lx, 0, lx - (e.x + e.w));
      const dy = Math.max(e.y - ly, 0, ly - (e.y + e.h));
      if (Math.hypot(dx, dy) < SHY_PX) this.teleport();
    }

    this.hoverJobs(x, y, tipShown, c);
  }

  onLeave = () => {
    this.pointer = null;
    this.hoverCarry = '';
    this.beam?.remove();
    this.beam = null;
    if (this.merchant) this.retireCue(this.merchant);
    this.tradeKey = '';
    this.tradePoint = '';
    if (this.plot) this.anchorVillager();
    this.tradeFrame?.();
    this.tradeFrame = undefined;
    this.hoverFrame?.();
    this.hoverFrame = undefined;
    for (const n of ['steve', 'alex'] as const) {
      const el = this.actors.get(n)?.el;
      if (el && !el.dataset.minePoint) delete el.dataset.mining;
    }
  };

  nearestPoint(x: number, y: number, within: number) {
    let best: Pt | null = null;
    let dist = within * within;
    for (const q of this.pts) {
      const dx = q.x - x;
      const dy = q.y - y;
      const d = dx * dx + dy * dy;
      if (d < dist) {
        dist = d;
        best = q;
      }
    }
    return best;
  }

  hoverJobs(x: number, y: number, tipShown: boolean, c: DOMRect) {
    const q = this.nearestPoint(x - c.left + this.at.x, y - c.top + this.at.y, tipShown ? 17 : 9);
    if (this.main && q && q.key !== this.hoverCarry && this.pointer) {
      this.hoverCarry = q.key;
      this.teleport(true, q);
    } else if (!q) this.hoverCarry = '';
    // Crystal beam: hovering a pillar's point links its crystal to the dragon.
    const pillar = q ? this.pillars.find((pl) => !pl.popped && pl.key === q.key) : null;
    if (pillar && this.main) this.drawBeam(pillar);
    else {
      this.beam?.remove();
      this.beam = null;
    }
    // Steve or Alex mines a hovered point near them.
    for (const name of ['steve', 'alex'] as const) {
      const a = this.actors.get(name);
      if (!a || a.el.dataset.minePoint) continue;
      const near =
        q && Math.hypot(q.x - c.left - (a.x + a.w / 2), q.y - c.top - (a.y + a.h / 2)) < 160;
      a.el.toggleAttribute('data-mining', Boolean(near));
      if (near && q) {
        a.el.dataset.face = q.x - c.left > a.x + a.w / 2 ? 'right' : 'left';
        const now = performance.now();
        if (now - this.lastDig > 900) {
          this.lastDig = now;
          this.hooks.play(`dig-stone${1 + Math.floor(Math.random() * 4)}.mp3`, 0.35);
        }
      }
    }
  }

  showTrade(q: Pt) {
    if (
      performance.now() < this.eggUntil ||
      ['elytra', 'perch'].includes(this.activeCue?.plate.dataset.scene ?? '')
    ) {
      this.queuedTrade = q;
      return;
    }
    const v = this.actors.get('villager');
    if (!v || !q.hw) return;
    const base = q.hw.split('_')[0];
    const table = this.card.querySelector<HTMLTableElement>(
      "[data-testid='inference-tco-badges'] table",
    );
    const input = table?.querySelector<HTMLInputElement>(
      `[data-testid="cost-input-${CSS.escape(base)}"]`,
    );
    const cell = input?.closest('td');
    const column = cell?.cellIndex;
    const chip =
      column === undefined ? undefined : table?.tHead?.rows[0]?.cells[column]?.textContent?.trim();
    if (!input || !chip || !input.value || !Number.isFinite(input.valueAsNumber)) return;
    const key = `${q.series}:${input.value}`;
    if (this.tradePoint === q.key && this.merchant?.isConnected && this.tradeKey === key) {
      return;
    }
    const changedOffer = key !== this.tradeKey || !this.merchant?.isConnected;
    if (this.merchant) this.retireCue(this.merchant);
    v.el.dataset.face = q.x - this.at.x > v.x + v.w / 2 ? 'right' : 'left';
    this.land(v, q);
    this.merchant = this.cue(
      'trade',
      T.trade[this.hooks.locale()](this.seriesName(q), input.value),
      q,
      20,
    );
    if (changedOffer) this.markCastArt(v, 'villager-trade', () => this.tradePoint === q.key);
    this.tradeKey = key;
    this.tradePoint = q.key;
    if (changedOffer)
      (this.hooks.playPlacement ?? this.hooks.play)(`${IP}audio/villager-hmm.mp3`, 0.45);
  }

  drawBeam(pillar: { crystal: HTMLImageElement }) {
    const d = this.actors.get('ender dragon');
    if (!d) return;
    const c = this.cardRect();
    const cr = pillar.crystal.getBoundingClientRect();
    const x0 = cr.left + cr.width / 2 - c.left;
    const y0 = cr.top + cr.height / 2 - c.top;
    const dr = d.el.getBoundingClientRect();
    const x1 = dr.left + dr.width / 2 - c.left;
    const y1 = dr.top + dr.height / 2 - c.top;
    if (!this.beam) {
      this.beam = document.createElement('div');
      this.beam.className = 'mc-crystal-beam';
      this.layer.append(this.beam);
    }
    const len = Math.hypot(x1 - x0, y1 - y0);
    this.beam.style.width = `${len}px`;
    this.beam.style.transform = `translate(${x0}px, ${y0}px) rotate(${Math.atan2(y1 - y0, x1 - x0)}rad)`;
  }

  onClick = (event: MouseEvent) => {
    if (!this.plot || !(event.target instanceof Element)) return;
    if (!event.target.closest('.dot-hit-area, .dot-group, .unofficial-overlay-pt')) return;
    const before = this.svg.querySelector('.pin-ring')?.getAttribute('transform');
    const touch = 'pointerType' in event && event.pointerType === 'touch';
    // The stock handler stops bubbling. Observe its new ring after dispatch; a ruler gesture,
    // background click or unpin does not place a block. The ring provides the snapped data point.
    const nextFrame = (draw: () => void) => {
      const frame = requestAnimationFrame(() => {
        this.pinPaintFrames.delete(frame);
        draw();
      });
      this.pinPaintFrames.add(frame);
    };
    nextFrame(() => {
      const ring = this.svg.querySelector<SVGGElement>('.pin-ring');
      const transform = ring?.getAttribute('transform');
      if (!ring || transform === before) return;
      // Give the new stock panel one paint before measuring its ring or
      // building redstone, particles, sound, or other theme-only effects.
      nextFrame(() => {
        if (!ring.isConnected || ring.getAttribute('transform') !== transform) return;
        const matrix = ring.getScreenCTM();
        if (!matrix) return;
        this.pinnedBait = {
          ring,
          transform: transform ?? null,
          since: performance.now(),
        };
        this.onPin({ x: matrix.e, y: matrix.f }, touch);
        if (touch) {
          this.pointer = { x: matrix.e, y: matrix.f, since: performance.now() };
        }
      });
    });
  };

  crystalCount() {
    if (!this.boss) return;
    const left = this.pillars.filter((pl) => !pl.popped).length;
    this.boss.dataset.crystals = String(left);
    this.boss.querySelector('.mc-crystals-left')!.textContent =
      `${T.crystals[this.hooks.locale()]}${left}`;
  }

  onPin(q: { x: number; y: number }, touch: boolean) {
    const c = this.cardRect();
    const dx = c.left - this.at.x;
    const dy = c.top - this.at.y;
    // Pinning a pillar's point pops its crystal.
    const pillar = this.pillars.find(
      (pl) => !pl.popped && Math.hypot(pl.x + dx - q.x, pl.y + dy - q.y) < 4,
    );
    const actual = this.nearestPoint(q.x - dx, q.y - dy, 4);
    const blockSound = this.hooks.playPlacement ?? this.hooks.play;
    if (actual) {
      this.allayDelivery = '';
      this.focusKey = actual.key;
      this.pinBeacon(actual);
      this.powerRedstone(actual, true);
    }
    if (pillar) {
      pillar.popped = true;
      this.popped.add(pillar.key);
      pillar.crystal.dataset.popped = 'true';
      this.drawBeam(pillar);
      const beam = this.beam;
      this.later(() => {
        beam?.remove();
        if (this.beam === beam) this.beam = null;
      }, 850);
      blockSound('random-glass1.mp3', 0.45);
      this.particles(q.x - c.left - 15, q.y - c.top - 14);
      this.crystalCount();
      if (!this.won && this.pillars.length === 3 && this.pillars.every((pl) => pl.popped)) {
        this.won = true;
        this.freeEnd();
      }
    }
    if (actual && (touch || this.won)) this.showTrade(actual);
    if (actual) this.teleport(true, actual);
    if (actual && this.main) {
      const previous = this.pts.find((p) => p.key === this.previousPin);
      if (previous && previous.key !== actual.key) this.earlierPin = previous.key;
      this.previousPin = actual.key;
      if (
        previous?.series === actual.series &&
        previous.date === actual.date &&
        previous.key !== actual.key
      )
        this.plotEncore(
          'bee-pollination',
          () => this.showStudy('bee-pollination', [previous.key, actual.key]),
          4400,
        );
      if (!pillar && !this.summonWither(actual)) {
        if (this.golemArmed) {
          this.golemArmed = false;
          this.stockEncounter('iron-golem', actual);
        } else if (previous?.series === actual.series && previous.key !== actual.key)
          this.stockEncounter('skeleton-volley', actual, previous);
        else this.stockEncounter('elder-guardian', actual);
      }
    }
    const p = plotRect(this.svg);
    if (!p) return;
    const s = this.actor('steve');
    const bx = Math.max(p.l + 5, Math.min(p.r - 29, q.x + (q.x < (p.l + p.r) / 2 ? 15 : -39)));
    const by = Math.max(p.t + 4, Math.min(p.b - 29, q.y - 20));
    const block = document.createElement('span');
    block.className = 'mc-placed';
    block.style.transform = `translate(${snap(bx - c.left)}px, ${snap(by - c.top)}px)`;
    this.layer.append(block);
    markPropArt(
      block,
      'placed-stone',
      '/decorative/minecraft/site/stone.png',
      () => (this.plot ? this.encounterPlot() : null),
      undefined,
      undefined,
      { chart: true },
    );
    if (actual && !Object.hasOwn(s.el.dataset, 'elytra')) {
      const run = ++this.miningRun;
      s.motion?.cancel();
      this.placing = true;
      s.el.dataset.minePoint = actual.key;
      delete s.el.dataset.mining;
      this.stagePointActor(s, actual, reduced() ? 0 : 360);
      s.el.dataset.face = actual.x > this.at.x + s.x + s.w / 2 ? 'right' : 'left';
      this.later(
        () => {
          if (run !== this.miningRun || !this.placing) return;
          s.el.dataset.mining = '';
          this.markCastArt(
            s,
            'steve-mining',
            () => s.el.dataset.minePoint === actual.key && Object.hasOwn(s.el.dataset, 'mining'),
          );
          blockSound('dig-stone1.mp3', 0.35);
          this.later(() => {
            if (run !== this.miningRun) return;
            this.placing = false;
            delete s.el.dataset.minePoint;
            delete s.el.dataset.mining;
            this.walk('steve', true, 360);
          }, 1500);
        },
        reduced() ? 0 : 360,
      );
    }
    this.later(
      () => (this.hooks.playPlacement ?? this.hooks.play)('step-stone1.mp3', 0.4),
      pillar ? 300 : 0,
    );
    this.later(() => block.remove(), 4000);
  }

  pinBeacon(point: Pt) {
    this.beacon?.remove();
    this.beacon = null;
    if (!point.chips || !this.boss) return;
    const lamp = document.createElement('div');
    lamp.className = 'mc-pin-beacon';
    lamp.style.setProperty('--mc-beacon-color', point.color);
    const tiers = point.chips >= 72 ? 4 : point.chips >= 48 ? 3 : point.chips >= 24 ? 2 : 1;
    for (let i = 0; i < tiers; i++) lamp.append(document.createElement('i'));
    const label = document.createElement('span');
    label.textContent =
      this.hooks.locale() === 'zh' ? `${point.chips} 芯片` : `${point.chips} chips`;
    lamp.append(label);
    this.boss.append(lamp);
    this.beacon = lamp;
    this.focusKey = point.key;
    this.hooks.onScene?.('beaconLit', label.textContent);
    this.hooks.play('random-orb.mp3', 0.35);
  }

  powerRedstone(point: Pt, click = false) {
    const peak = this.peak();
    const p = this.plot;
    if (!p || !/tok\/\$/i.test(this.axisLabel()) || point.value === undefined || !peak?.value) {
      this.clearRedstone();
      return;
    }
    const signal = Math.max(0, Math.min(15, Math.floor((15 * point.value) / peak.value + 1e-8)));
    const dust = this.redstone ?? document.createElement('div');
    dust.className = 'mc-redstone';
    if (!this.redstone) {
      dust.append(document.createElement('i'));
      this.layer.append(dust);
      this.redstone = dust;
    }
    const label = `${T.redstone[this.hooks.locale()]} ${signal}/15`;
    this.redstoneText ??= this.makeChartLabel('mc-redstone-text');
    const meter = this.redstoneText;
    if (meter.textContent !== label) meter.textContent = label;
    dust.dataset.signal = String(signal);
    dust.style.left = `${Math.round(p.l - this.at.x)}px`;
    dust.style.top = `${Math.round(point.y - this.at.y)}px`;
    dust.style.width = `${Math.max(1, Math.round(point.x - p.l))}px`;
    const r = dust.getBoundingClientRect();
    meter.style.left = `${Math.round(r.left + 10)}px`;
    meter.style.top = `${Math.round(r.top + 4)}px`;
    if (click) {
      const offerPoint = this.pts.find((q) => q.key === this.tradePoint);
      if (offerPoint && this.merchant?.isConnected) this.positionCue(this.merchant, offerPoint, 20);
      (this.hooks.playPlacement ?? this.hooks.play)('/minecraft-click.mp3', 0.27);
    }
  }

  clearRedstone() {
    this.redstone?.remove();
    this.redstone = null;
    this.redstoneText?.remove();
    this.redstoneText = null;
  }

  restEgg() {
    const egg = this.egg;
    if (!egg) return;
    const point = this.pts.find((q) => q.key === this.eggKey) ?? this.peak();
    if (!point) {
      egg.hidden = true;
      return;
    }
    egg.hidden = false;
    this.eggKey = point.key;
    egg.style.left = `${Math.round(point.x - this.at.x)}px`;
    egg.style.top = `${Math.round(point.y - this.at.y)}px`;
    egg.dataset.value = String(point.value ?? '');
  }

  freeEnd() {
    const dragon = this.actors.get('ender dragon');
    if (!dragon) return;
    dragon.el.dataset.defeated = 'true';
    if (this.boss) this.boss.dataset.defeated = '';
    this.hooks.onScene?.('freeTheEnd');
    const peak = this.peak();
    if (peak) {
      const egg = document.createElement('div');
      egg.className = 'mc-dragon-egg';
      this.layer.append(egg);
      this.egg = egg;
      this.eggKey = peak.key;
      this.restEgg();
      const reading = this.measuredAxisReading(peak.value);
      // The egg's readout stays up for the full defeat pose, before the queued
      // Villager trade. The crystals, XP and sounds keep their own timing.
      this.eggUntil = performance.now() + END_DEFEAT_MS;
      const plate = this.cue(
        'egg',
        `${T.egg[this.hooks.locale()]}${reading ? ` · ${reading}` : ''}`,
        peak,
        6,
        END_DEFEAT_MS,
      );
      markPropArt(
        egg,
        'dragon-egg',
        null,
        () => (this.plot ? this.encounterPlot() : null),
        undefined,
        undefined,
        { chart: true, caption: () => plate.isConnected },
      );
      this.later(() => {
        this.retireCue(plate);
        this.eggUntil = 0;
        const next = this.queuedTrade;
        this.queuedTrade = null;
        if (next) this.showTrade(next);
      }, END_DEFEAT_MS);
    }
    (this.hooks.playPlacement ?? this.hooks.play)('/decorative/minecraft/ender-dragon.mp3', 0.45);
    const c = this.cardRect();
    for (const point of this.pillars) {
      for (let index = 0; index < 3; index++) {
        const orb = document.createElement('span');
        orb.className = 'mc-end-xp';
        orb.style.left = `${dragon.x + dragon.w / 2}px`;
        orb.style.top = `${dragon.y + dragon.h / 2}px`;
        const x = point.x - c.left - dragon.x - dragon.w / 2;
        const y = point.y - c.top - dragon.y - dragon.h / 2;
        this.layer.append(orb);
        if (!reduced())
          orb.animate(
            [
              { transform: 'translate(0,0)', opacity: 1 },
              {
                transform: `translate(${x / 2 + index * 9 - 9}px, ${y / 2 - 38}px)`,
                opacity: 1,
              },
              { transform: `translate(${x}px, ${y}px)`, opacity: 0 },
            ],
            { duration: 760 + index * 100, fill: 'both' },
          );
        this.later(() => orb.remove(), 1120);
      }
    }
    this.later(() => this.hooks.play('random-orb.mp3', 0.4), 850);
    this.later(() => {
      delete dragon.el.dataset.defeated;
      delete this.boss?.dataset.defeated;
    }, END_DEFEAT_MS);
  }

  // ------------------------------------------------------------ Creeper
  roostCreeper(hop: boolean) {
    if (this.emptyTerrain) return;
    const cr = this.actor('creeper');
    const p = this.plot!;
    const old = this.pts.find((q) => q.key === this.creeperAt);
    const available = this.pts.filter(
      (q) => q.key !== this.endermanAt && (!old || Math.hypot(q.x - old.x, q.y - old.y) > 18),
    );
    const offRoute = available.filter(
      (q) => q.series !== this.leader[0]?.series && q.series !== this.second[0]?.series,
    );
    const middle = offRoute.filter(
      (q) => q.x > p.l + (p.r - p.l) * 0.31 && q.y < p.t + (p.b - p.t) * 0.91,
    );
    const homeOptions = middle.length >= 2 ? middle : offRoute.length >= 2 ? offRoute : available;
    const unobstructed = homeOptions.filter((q) =>
      [...this.actors.values()].every(
        (a) =>
          a === cr ||
          Math.abs(q.x - this.at.x - a.x - a.w / 2) > (a.w + cr.w) / 2 ||
          Math.abs(q.y - this.at.y - a.y - a.h) > cr.h,
      ),
    );
    const options = unobstructed.length > 0 ? unobstructed : homeOptions;
    const q = (!hop && old) || options[(Math.floor(this.ticks / 4) + 2) % options.length] || old;
    const home = q || this.pts[0] || { x: p.r - cr.w, y: p.b };
    this.creeperAt = q ? q.key : (this.pts[0]?.key ?? '');
    const start = { x: cr.x, y: cr.y };
    this.land(cr, home);
    if (hop && (start.x !== cr.x || start.y !== cr.y)) {
      this.animate(
        cr,
        [
          { transform: `translate(${start.x}px, ${start.y}px)` },
          {
            transform: `translate(${(start.x + cr.x) / 2}px, ${(start.y + cr.y) / 2 - 18}px)`,
          },
          { transform: `translate(${cr.x}px, ${cr.y}px)` },
        ],
        540,
        6,
      );
    }
  }

  stalk() {
    const cr = this.actors.get('creeper');
    const p = this.plot;
    const ring = this.svg.querySelector<SVGGElement>('.pin-ring');
    const transform = ring?.getAttribute('transform') ?? null;
    if (!ring) this.pinnedBait = null;
    else if (ring !== this.pinnedBait?.ring || transform !== this.pinnedBait.transform)
      this.pinnedBait = { ring, transform, since: performance.now() };
    const pin = this.pinnedBait && ring?.getScreenCTM();
    const ptr =
      pin && this.pinnedBait ? { x: pin.e, y: pin.f, since: this.pinnedBait.since } : this.pointer;
    if (!cr || !p || !ptr || this.stalking) return;
    if (ptr.x < p.l || ptr.x > p.r || ptr.y < p.t || ptr.y > p.b) return;
    if (performance.now() - ptr.since < CREEPER_WAIT_MS) return;
    const target = pin ? ptr : (this.nearestPoint(ptr.x, ptr.y, Infinity) ?? ptr);
    this.stalking = true;
    this.stalkingKey = this.nearestPoint(target.x, target.y, 6)?.key ?? '';
    const ms = Math.min(2400, 300 + Math.abs(target.x - (cr.x + this.at.x + cr.w / 2)) * 4);
    cr.motion?.cancel();
    this.land(cr, target, ms);
    this.later(() => {
      cr.el.style.transition = 'none';
      cr.el.dataset.swell = 'true';
      this.markCastArt(cr, 'creeper-fuse', () => Object.hasOwn(cr.el.dataset, 'swell'));
      this.hooks.play('random-fuse.mp3', 0.5);
    }, ms);
    this.later(() => {
      delete cr.el.dataset.swell;
      cr.el.style.opacity = '0';
      this.hooks.play(`random-explode${1 + Math.floor(Math.random() * 4)}.mp3`, 0.45);
      const bx = cr.x + cr.w / 2;
      const crater = document.createElement('span');
      crater.className = 'mc-crater';
      const by = cr.y + cr.h;
      this.craterAt = { x: snap(bx - 24), y: snap(by - 12) };
      crater.style.transform = `translate(${this.craterAt.x}px, ${this.craterAt.y}px)`;
      this.layer.append(crater);
      const hit = this.pts.filter(
        (q) => Math.hypot(q.x - this.at.x - bx, q.y - this.at.y - by) < 90,
      ).length;
      this.hooks.onBlast?.(hit);
      // The crater refills block by block; the creeper respawns on the series.
      this.later(() => (crater.dataset.refill = 'true'), 1200);
      this.later(() => {
        crater.remove();
        cr.el.style.opacity = '';
        this.roostCreeper(false);
        this.stalking = false;
        this.stalkingKey = '';
        if (this.pointer) this.pointer.since = performance.now() + 20000;
        if (this.pinnedBait) this.pinnedBait.since = performance.now() + 20000;
      }, 3200);
    }, ms + 1500);
  }

  rebuild() {
    if (!this.craterAt) return;
    const { x, y } = this.craterAt;
    this.craterAt = null;
    for (let i = 0; i < 3; i++)
      this.later(
        () => {
          const tile = document.createElement('span');
          tile.className = 'mc-placed';
          tile.style.transform = `translate(${x + i * 16}px, ${y - 8}px)`;
          this.layer.append(tile);
          (this.hooks.playPlacement ?? this.hooks.play)(`step-stone${i + 1}.mp3`, 0.4);
          this.later(() => tile.remove(), 1600);
        },
        reduced() ? 0 : i * 240,
      );
  }
}

function hash(s: string) {
  let h = 0;
  for (let i = 0; i < s.length; i++)
    h = Math.trunc((h * 31 + (s.codePointAt(i) ?? 0)) % 2_147_483_647);
  return h;
}
