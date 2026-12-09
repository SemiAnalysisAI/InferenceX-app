/**
 * The chart cast: who stands on the scatter chart while nobody is pressing anything, and what
 * each of them does when the chart changes.
 *
 * - Franklin, Michael and Trevor stand on the three leading series lines (the character the
 *   visitor plays takes the leader). When the leader changes after a model or metric change they
 *   are dropped back in with the character-switch camera.
 * - Lamar stands on the trailing series and roasts it when a legend row is toggled.
 * - The Buzzard hovers in an empty corner of the plot; its searchlight follows the pointer, and
 *   at three wanted stars it leaves its corner and flies over the pointer.
 * - Chop sits on the x axis under the leader's best point and runs to the x of a hovered point.
 * - A getaway car in the series colour and a police cruiser run the hovered series line.
 * - Pinning a point draws a GPS route along the grid from the nearest axis and Franklin's car
 *   drives it. Zooming puts Michael's scope on the plot. The radar in a plot corner carries one
 *   blip per series and the pinned destination; wanted stars sit on the plot's top edge.
 *
 * On the charts without the canvas point layer (the historical lines, the uBenchX profiles, the
 * bar charts) the same cast rests against what is drawn there: on the line ends, beside the bar
 * ends, on the x axis. Where a plot is crowded (every point labelled, nine series on a phone)
 * a figure is tried smaller, then on the axis, then on a grid line, before it is left out.
 *
 * Every element is pointer-events: none. Characters carry data-chart-cast. Positions come from
 * the chart's own point layer (scatterPoints), its series paths, its ticks and plotBounds; they
 * are read on a slow scan and on chart events, never per animation frame. At rest nobody stands
 * on a marker or a line label, and anything within about 50 px of the pointer fades back.
 */
import { bestByY, readStockGoals, type StockGoals } from '@/components/effects/chart-goals';
import { formatHoverValue } from '@/components/inference/utils/tooltipUtils';
import { CANVAS_POINT_LAYER_SELECTOR } from '@/lib/d3-chart/layers/canvas-point-registry';
import type { CanvasPointLayerElement } from '@/lib/d3-chart/layers/canvas-points';
import { plotBounds } from '@/lib/d3-chart/plot-bounds';
import { axisLabelUnit } from '@/lib/d3-chart/tooltip-shell';
import { isEmbedPathname } from '@/lib/embed/embed-route';

import { GtaDock, axisTitles } from './gta-dock';
import { chartFrontier, precisionName, runName, seriesName, visiblePoints } from './gta-frontier';
import { bestPoint, heatOf, leaderGain, pct, screenSigns, type LeaderBest } from './gta-goals';
import { crossingChart, headerBottom } from './gta-lanes';
import {
  emitGtaEffect,
  getGtaState,
  onGtaEffect,
  prefersReducedMotion,
  subscribeGta,
  type GtaCharacter,
} from './gta-store';
import type { GtaStrings } from './gta-strings';
import { costMetricPick } from './gta-street-scenes';
import { readPin, type PinRead } from './gta-tow';

/** Runs after the next frame has painted: the chart's own response to an input shows first. */
function afterPaint(work: () => void) {
  window.requestAnimationFrame(() => window.setTimeout(work, 0));
}
/** The chart's own pinned point panel and tooltip. */
const PANEL = "[data-testid='point-details-panel'], .inferencex-pinned-tooltip";
/** The text the chart's own panel and tooltip show now. */
function panelText(): string {
  return [...document.querySelectorAll(PANEL)].map((node) => node.textContent).join('|');
}
/**
 * Runs `work` a frame after the chart's own panel first shows the click's new text (or, when
 * its text does not change, 400 ms on), so the theme's pin work never holds up the panel the
 * visitor clicked for, nor the work the page queues once it has painted.
 */
function afterPanel(work: () => void) {
  const before = panelText();
  const start = performance.now();
  const look = () => {
    if (panelText() !== before || performance.now() - start > 400) afterPaint(work);
    else window.requestAnimationFrame(look);
  };
  window.requestAnimationFrame(look);
}
const STREET_SCENE = '.gta-street-scene, body[data-gta-street-hold]';
const SVG_NS = 'http://www.w3.org/2000/svg';
const ART = '/decorative/gta/art/';
const CHART = "svg[data-testid='d3-chart-svg']";
const EMPTY = "[data-testid='scatter-empty-state']";
const LEGEND = ".sidebar-legend, [data-testid='chart-legend'], [data-testid*='legend']";
const EXPORT_HOLDER = "[id$='-export']";
const NEAR = 50;
/** How long Lester's board and Ron's range report stay up. */
const LESTER_MS = 4200;
const RON_MS = 5200;

type Figure = 'franklin' | 'michael' | 'trevor' | 'lamar' | 'chop';
/** Who stands beside a point for a moment: the resting cast, and Lester and Ron, who only
 * ever come for a moment. */
type Cameo = Figure | 'lester' | 'ron' | Guest;
/** Who comes for a moment when a chart control is changed. */
type Guest = 'franklin-bike' | 'simeon' | 'friedlander' | 'norton' | 'wade' | 'tracey' | 'amanda';
const RATIO: Record<Cameo, number> = {
  lester: 67 / 168,
  ron: 83 / 168,
  'franklin-bike': 139 / 168,
  simeon: 80 / 168,
  friedlander: 116 / 168,
  norton: 99 / 168,
  wade: 63 / 168,
  tracey: 96 / 168,
  amanda: 77 / 168,
  franklin: 110 / 168,
  michael: 113 / 168,
  trevor: 79 / 168,
  lamar: 124 / 168,
  chop: 87 / 96,
};
const TRIO: readonly GtaCharacter[] = ['franklin', 'michael', 'trevor'];
/** No figure is drawn narrower than 24 px: a slim one (Trevor) stands taller instead. */
const SPRITE_MIN = 24;
/** How long a control moment's figure and its board stay up. */
const MOMENT_MS = 5200;
/** A control moment's figure is this tall: on a phone's plot, and on a wider one. */
const MOMENT_SMALL = 68;
const MOMENT_TALL = 104;
const reads = (name: Cameo, height: number): number =>
  Math.max(height, Math.ceil(SPRITE_MIN / RATIO[name]));

export interface GtaCastFacts {
  /** Name of the leading series by the stock chart's goals; null when the page has none. */
  lead: string | null;
  /** Name of the trailing series; null when the page has no goals. */
  worst: string | null;
  series: number;
  points: number;
}

export interface GtaCastCallbacks {
  /** The theme's strings in the page's language, for the dock under a scatter chart. */
  strings?: () => GtaStrings;
  /** A point was pinned: the GPS route is drawn to it. */
  onPin?: (facts: GtaCastFacts, series: string, read: PinRead | null) => void;
  /** A legend row was toggled. */
  onLegend?: (facts: GtaCastFacts) => void;
  /** The leading series changed after a model or metric change. */
  onLead?: (
    facts: GtaCastFacts,
    who: GtaCharacter,
    was: string,
    /** The new leader's best y over the old one's, signed, with the y axis title, when both
     * were read on the same y axis; else null. */
    gain: { pct: string; axis: string } | null,
  ) => void;
  /** The plot was zoomed; `range` is the first and last x tick now showing. */
  onZoom?: (range: string) => void;
  /**
   * A chase started on the hovered (or, on a phone, tapped) series. `level` is the wanted
   * level the run earns, 1 to 4, from how much of the board it beats; 0 below the median.
   */
  onChase?: (heat: { level: number; pct: number; series: string }) => void;
  /** Reset was pressed. */
  onReset?: () => void;
  /** Five stars started the pursuit; `caught` settles when the getaway car stops. */
  onPursuit?: (caught: Promise<void>) => void;
  /** A set piece on the plot that has a sound of its own came up. */
  onCue?: (cue: GtaCastCue) => void;
}

/** Set pieces on the plot that the runtime gives a sound. */
export type GtaCastCue = 'lazlow' | 'lester' | 'ron' | 'lost' | 'trial' | 'call';

/** Where the leader's figure last stood, for its walk-off when the lead changes. */
interface Exit {
  x: number;
  y: number;
  w: number;
  h: number;
  who: string;
  color: string;
  series: string;
}
let lastExit: Exit | null = null;
/** When the lead last changed on any chart: its title card follows 1.5 s later. */
let leadChangedAt = -Infinity;
/** The stage now drawn on a chart: a zoom redraws the point layer and the stage with it, so a
 * moment that comes after the zoom has settled asks for the stage then. */
let liveStage: (svg: SVGSVGElement) => Stage | undefined = () => undefined;
/** When the Lost card last came up: a zoom that redraws the chart sets the stage up again. */
let lostCuedAt = -Infinity;

interface Pt {
  x: number;
  y: number;
  key: string;
  color: string;
  hovered: boolean;
  /** The datum the chart drew a scatter point from. */
  datum?: unknown;
}
interface Series {
  key: string;
  color: string;
  pts: Pt[];
  top: Pt;
  /** Screen y of the series' best point, by the stock chart's goals. */
  best?: number;
  /** The series' best point by the stock chart's goals (its highest point without them). */
  bestPt?: Pt;
  line: { x: number; y: number }[];
  /** Standing places of a bar: beside its end (or on its top), for a figure `w` wide. */
  feet?: (w: number) => { x: number; y: number }[];
}
interface Box {
  x: number;
  y: number;
  w: number;
  h: number;
}
interface Seat extends Box {
  el: HTMLElement;
}
/** A box in host pixels by its edges. */
interface Edges {
  l: number;
  t: number;
  r: number;
  b: number;
}
/** What a caption on the plot is about and how long it has left. */
/** A board's box at one of the widths its placement tries; `lines` when kept to two lines. */
interface BoardSize {
  w: number;
  h: number;
  lines?: boolean;
}

interface TagNote {
  /** The point it is about: the leader line runs back here when the caption had to move. */
  anchor: { x: number; y: number };
  /** Tops to try first, in order. */
  prefer: number[];
  /** Where its figure found room for it on arrival: tried as well. */
  room?: { x: number; y: number };
  /** The moment's own set piece: the caption never covers it. */
  own: HTMLElement[];
  ms: number;
  timer?: number;
  /** When it is due to leave, while it shows. */
  until?: number;
  /** Time left when it was queued behind a newer caption. */
  left?: number;
  queued?: boolean;
  /** A caption that finds no room by then is dropped rather than shown late. */
  expires?: number;
  leader?: HTMLElement;
}
const TAG_GAP = 4;
/** A car on a line: its path and timing, so where it will be is known ahead of the frame. */
interface Drive {
  path: readonly { x: number; y: number }[];
  ms: number;
  delay: number;
  anim: Animation | null;
  /** The cars (and spotlight) that run together stop and go together. */
  convoy: string;
  held: boolean;
}
/** How far ahead a moving car looks for a caption in its way. */
const LOOK_MS = 280;
/** Half the box a car can take at any turn about its rear axle (52 x 24 body, lights). */
const CAR_REACH = 36;
/** A car's drawn length, for spacing a convoy along a line. */
const CAR_W = 52;
const touching = (a: Edges, b: Edges, gap = TAG_GAP) =>
  a.l < b.r + gap && a.r > b.l - gap && a.t < b.b + gap && a.b > b.t - gap;

let facts: GtaCastFacts | null = null;
/** What the cast last read off the main chart, for lines that quote it. */
export function gtaCastFacts(): GtaCastFacts | null {
  return facts;
}

function isActive(): boolean {
  const root = document.documentElement;
  return (
    root.classList.contains('gta') &&
    !Object.hasOwn(root.dataset, 'inferencexEmbed') &&
    !isEmbedPathname(window.location.pathname)
  );
}

function el<K extends keyof HTMLElementTagNameMap>(tag: K, className: string) {
  const node = document.createElement(tag);
  node.className = className;
  return node;
}

function svgEl<K extends keyof SVGElementTagNameMap>(tag: K, attrs: Record<string, string>) {
  const node = document.createElementNS(SVG_NS, tag);
  for (const [name, value] of Object.entries(attrs)) node.setAttribute(name, value);
  return node;
}

/** Michael's sniper scope: a mil-dot crosshair with thick posts and a red centre dot. */
function scopeReticle(): SVGSVGElement {
  const svg = svgEl('svg', { viewBox: '-100 -100 200 200', class: 'gta-cast-scope-reticle' });
  svg.append(
    svgEl('circle', { r: '97', class: 'gta-scope-rim' }),
    svgEl('path', { d: 'M-97 0H-30M30 0H97M0 -97V-30M0 30V97', class: 'gta-scope-post' }),
    svgEl('path', { d: 'M-30 0H30M0 -30V30', class: 'gta-scope-hair' }),
    svgEl('path', {
      d: [-24, -16, -8, 8, 16, 24].map((at) => `M${at} -2.5V2.5M-2.5 ${at}H2.5`).join(''),
      class: 'gta-scope-hair',
    }),
    svgEl('circle', { r: '2.6', class: 'gta-scope-dot' }),
  );
  return svg;
}

/** A string with its {names} filled in. */
/** What a count or value was before a control's change, by the name it is said now. */
const WAS: Record<string, string> = { n0: 'n', k0: 'k', p1: 'x1', p2: 'x2' };

/**
 * A moment's words: `[...]` is said only when something in it changed (a "was" left out when
 * the count is the same), and `{n:run|runs}` takes the word for the count.
 */
function fillMoment(text: string, values: Record<string, string>): string {
  const kept = text.replaceAll(/\[(?<part>[^\]]*)\]/g, (_all, part: string) => {
    const names = [...part.matchAll(/\{(?<name>\w+)\}/g)].map((match) => match[1]);
    const same = names.every((name) => WAS[name] && values[name] === values[WAS[name]]);
    return same ? '' : part;
  });
  const worded = kept.replaceAll(
    /\{(?<name>\w+):(?<one>[^|}]*)\|(?<many>[^}]*)\}/g,
    (_all, name: string, one: string, many: string) => (values[name] === '1' ? one : many),
  );
  return fill(worded, values);
}

/** The gap between two values as printed, in the printed unit and to the printed places. */
const readPrinted = (text: string) => /^(?<num>-?\d+(?:\.(?<dec>\d+))?)(?<unit>\D*)$/u.exec(text);
function printedGap(a: string, b: string, fallback: string): string {
  const read = readPrinted;
  const one = read(a);
  const two = read(b);
  if (!one?.groups || !two?.groups || one.groups.unit !== two.groups.unit) return fallback;
  const places = Math.max(one.groups.dec?.length ?? 0, two.groups.dec?.length ?? 0);
  const gap = Math.abs(Number(two.groups.num) - Number(one.groups.num));
  return `${gap.toFixed(places)}${one.groups.unit}`;
}

function fill(text: string, values: Record<string, string>): string {
  return text.replaceAll(/\{(?<name>\w+)\}/g, (all, name: string) => values[name] ?? all);
}

const HAN = /[\u3400-\u9FFF]/u;

/**
 * A board's title and words as one line. In Chinese the title takes a full-width colon, and no
 * space is left beside full-width punctuation where a value or a joined sentence meets it.
 */
function joinBoard(title: string, body: string): string {
  if (!HAN.test(title)) return `${title}: ${body}`;
  return `${title}：${body}`
    .replaceAll(/\s+(?=[，。：；！？、）】」])/gu, '')
    .replaceAll(/(?<=[，。：；！？、（【「])\s+/gu, '')
    .replaceAll(/\s{2,}/gu, ' ')
    .trim();
}

/** A value in the stock hover readout's format. */
const hoverValue = (value: number): string => formatHoverValue(value);

/** The bare unit in an axis title's closing brackets: a board names the axis in full once and
 * gives each value this unit. */
const unit = (title: string): string =>
  /[(（](?<unit>[^()（）]+)[)）]\s*$/u.exec(title)?.groups?.unit ?? axisLabelUnit(title);

/** Series names for a board: two, then how many more. */
const seriesNames = (keys: readonly string[]): string =>
  keys.length > 2
    ? `${keys
        .slice(0, 2)
        .map((key) => seriesName(key))
        .join(', ')} +${keys.length - 2}`
    : keys.map((key) => seriesName(key)).join(', ');

/** A chart control a visitor can change, and the figure who comes when its change redraws the
 * chart. */
type Control = 'trial' | 'metric' | 'statistic' | 'precision' | 'chips' | 'vendor' | 'framework';
const CONTROL_GUEST: Record<Control, Guest> = {
  trial: 'franklin-bike',
  metric: 'simeon',
  statistic: 'friedlander',
  precision: 'wade',
  chips: 'norton',
  vendor: 'tracey',
  framework: 'amanda',
};
/** The trigger of each stock select, by the control it changes. */
const CONTROL_TRIGGERS: [string, Control][] = [
  ['#x-axis-mode-select', 'trial'],
  ['#y-axis-select', 'metric'],
  ['#fixed-sequence-statistic-select', 'statistic'],
  ['#precision-select', 'precision'],
  ["[data-testid='gpu-multiselect']", 'chips'],
];

/**
 * The tracked control an option belongs to: the one whose box holds it (the chip list draws its
 * options inside its own box), else the one whose trigger controls the open list holding it.
 * Null for any other list's option, such as the model selector's.
 */
function optionControl(option: Element): Control | null {
  for (const [selector, control] of CONTROL_TRIGGERS) if (option.closest(selector)) return control;
  const list = option.closest("[role='listbox'], [role='grid']");
  if (!list?.id) return null;
  for (const [selector, control] of CONTROL_TRIGGERS)
    for (const node of document.querySelectorAll(selector)) {
      const trigger = node.matches('[aria-controls]')
        ? node
        : node.querySelector('[aria-controls]');
      if (trigger?.getAttribute('aria-controls') === list.id) return control;
    }
  return null;
}

/**
 * What a quick filter group has picked once this click toggles `option`: the click is read in
 * the capture phase, before the button's pressed state flips. Two names, then how many more;
 * '' when the group is left with nothing picked.
 */
function quickPicks(option: HTMLElement): string {
  const buttons = [
    ...(option.closest("[role='group']")?.querySelectorAll<HTMLElement>('button[aria-pressed]') ??
      []),
  ];
  const picked = buttons
    .filter((button) => (button === option) !== (button.getAttribute('aria-pressed') === 'true'))
    .map((button) => (button.textContent ?? '').trim());
  return picked.length > 2
    ? `${picked.slice(0, 2).join(', ')} +${picked.length - 2}`
    : picked.join(', ');
}

/** What the chart draws, read from its own point layer and axis titles. */
interface ChartRead {
  pts: {
    key: string;
    x: number;
    y: number;
    cx: number;
    cy: number;
    datum: Record<string, unknown>;
  }[];
  keys: string[];
  x: string;
  y: string;
  sig: string;
}

function readChart(svg: SVGSVGElement): ChartRead {
  const pts = visiblePoints(svg).flatMap((p) => {
    const d = p.datum as Record<string, unknown> | null;
    return d && typeof d.x === 'number' && typeof d.y === 'number'
      ? [{ key: p.key, x: d.x, y: d.y, cx: p.x, cy: p.y, datum: d }]
      : [];
  });
  const keys = [...new Set(pts.map((p) => p.key))];
  const { x, y } = axisTitles(svg);
  const sig = `${x}|${y}|${pts.length}|${keys.join(',')}|${pts
    .map((p) => `${p.x.toPrecision(4)},${p.y.toPrecision(4)}`)
    .join(';')}`;
  return { pts, keys, x, y, sig };
}

/** A control change waiting for the chart to redraw: which control, what was picked and what
 * the chart drew before it. */
interface Armed {
  control: Control;
  pick: string;
  before: ChartRead;
  at: number;
  seen?: string;
}

/** How far a route drives, corner to corner. */
function routeLength(route: readonly { x: number; y: number }[]): number {
  let sum = 0;
  for (let index = 1; index < route.length; index++) {
    sum += Math.hypot(route[index].x - route[index - 1].x, route[index].y - route[index - 1].y);
  }
  return sum;
}

const CAR_BODY = 'M2 10V7l4-1 3-4h9l4 4 5 1v3z';

/** Where a car's body is at a fractional frame of its run: the 52 x 24 box about its bottom
 * middle, turned as `Stage.drive` turns it at the nearest frame. */
function carBody(points: readonly { x: number; y: number }[], f: number) {
  const index = Math.max(0, Math.min(points.length - 1, f));
  const low = Math.floor(index);
  const a = points[low] ?? { x: 0, y: 0 };
  const c = points[Math.min(points.length - 1, low + 1)] ?? a;
  const at = { x: a.x + (c.x - a.x) * (index - low), y: a.y + (c.y - a.y) * (index - low) };
  const near = Math.round(index);
  const next = points[Math.min(points.length - 1, near + 1)] ?? at;
  const prev = points[Math.max(0, near - 1)] ?? at;
  const angle = Math.atan2(next.y - prev.y, next.x - prev.x);
  const flip = Math.abs(angle) > Math.PI / 2;
  const turn = flip ? angle - Math.PI : angle;
  const cos = Math.cos(turn);
  const sin = Math.sin(turn);
  return [
    [-26, -24],
    [26, -24],
    [26, 0],
    [-26, 0],
  ].map(([x = 0, y = 0]) => {
    const across = flip ? -x : x;
    return { x: at.x + across * cos - y * sin, y: at.y + across * sin + y * cos };
  });
}

/** Two car bodies are apart when some edge of one has the other wholly to its far side (with a
 * 2 px margin). */
function carsApart(one: { x: number; y: number }[], two: { x: number; y: number }[]) {
  return [one, two].some((shape) =>
    shape.some((from, index) => {
      const to = shape[(index + 1) % shape.length] ?? from;
      const nx = to.y - from.y;
      const ny = from.x - to.x;
      const size = Math.hypot(nx, ny) || 1;
      const side = (point: { x: number; y: number }) => (point.x * nx + point.y * ny) / size;
      const a = one.map(side);
      const c = two.map(side);
      return Math.max(...a) + 2 <= Math.min(...c) || Math.max(...c) + 2 <= Math.min(...a);
    }),
  );
}

function car(className: string, cast: string | null, paint: string, lights: boolean): HTMLElement {
  const node = el('div', `gta-cast-car ${className}`);
  if (cast) node.dataset.chartCast = cast;
  // Drawn at 30 x 14 and shown at 52 x 24, so a car reads at a glance on a phone too.
  const svg = svgEl('svg', { viewBox: '0 0 30 14', width: '52', height: '24' });
  svg.append(
    svgEl('path', { d: CAR_BODY, fill: paint, stroke: '#000', 'stroke-width': '1.4' }),
    svgEl('path', { d: 'M10 3.4h3.4v2.8H7.9zM14.6 3.4h3l2.4 2.8h-5.4z', fill: '#bfe3ff' }),
    svgEl('circle', { cx: '8', cy: '11', r: '2.4', fill: '#111', stroke: '#888' }),
    svgEl('circle', { cx: '21', cy: '11', r: '2.4', fill: '#111', stroke: '#888' }),
  );
  if (lights) {
    svg.append(
      svgEl('rect', { class: 'gta-cast-red', x: '11', y: '0', width: '3.4', height: '2.2' }),
      svgEl('rect', { class: 'gta-cast-blue', x: '14.6', y: '0', width: '3.4', height: '2.2' }),
    );
  }
  node.append(svg);
  return node;
}

/** Near the pointer a figure fades to 30 percent; under the chart's tooltip it is not drawn. */
/** Attributes are written only when they change, so a still pointer costs no style work. */
function mark(node: HTMLElement, on: boolean, covered = false) {
  const want = covered ? 'hidden' : on ? 'true' : undefined;
  if (node.dataset.aside === want) return;
  if (want) node.dataset.aside = want;
  else delete node.dataset.aside;
}
function light(node: HTMLElement, on: boolean) {
  const want = on ? 'true' : 'false';
  if (node.dataset.on !== want) node.dataset.on = want;
}

const TOOLTIPS = '[data-chart-tooltip], .inferencex-pinned-tooltip';

/**
 * The leader the last chart on this page showed, kept for the tab's session, so the chart
 * drawn after a model change (a new route) can tell a new number one.
 */
const LEADER_ITEM = 'gta-leader';
/** The chart page without its model: /infx/inference for every model's inference chart. */
function chartPage() {
  return location.pathname.split('/').slice(0, 3).join('/');
}

interface KeptLeader extends LeaderBest {
  lead: string;
}

function keptLeader(): KeptLeader | null {
  try {
    const kept = JSON.parse(sessionStorage.getItem(LEADER_ITEM) ?? 'null') as {
      lead?: unknown;
      best?: unknown;
      axis?: unknown;
      yKey?: unknown;
      model?: unknown;
      path?: unknown;
      at?: number;
    } | null;
    if (
      !kept ||
      typeof kept.lead !== 'string' ||
      kept.path !== chartPage() ||
      Date.now() - (kept.at ?? 0) >= 120_000
    )
      return null;
    return {
      lead: kept.lead,
      best: typeof kept.best === 'number' ? kept.best : null,
      axis: typeof kept.axis === 'string' ? kept.axis : '',
      yKey: typeof kept.yKey === 'string' ? kept.yKey : '',
      model: typeof kept.model === 'string' ? kept.model : '',
    };
  } catch {
    return null;
  }
}

function keepLeader(lead: string, best: LeaderBest) {
  try {
    sessionStorage.setItem(
      LEADER_ITEM,
      JSON.stringify({ lead, ...best, path: chartPage(), at: Date.now() }),
    );
  } catch {
    // Storage may be off; the leader is then only compared within one chart.
  }
}

/** Labels the chart has hidden (placement or zoom) still have boxes; only shown ones count. */
const shown = (label: Element): boolean => {
  for (let node: Element | null = label, hops = 0; node && hops < 3; hops++) {
    if (node instanceof SVGElement || node instanceof HTMLElement) {
      const { opacity, display, visibility } = node.style;
      if (opacity === '0' || display === 'none' || visibility === 'hidden') return false;
    }
    node = node.parentElement;
  }
  return true;
};

class Stage {
  readonly svg: SVGSVGElement;
  readonly host: HTMLElement;
  /** The canvas point layer of a scatter chart; null on a line or bar chart drawn in SVG. */
  readonly points: CanvasPointLayerElement | null;
  private readonly callbacks: GtaCastCallbacks;
  readonly layer = el('div', 'gta-cast');
  private walks: Animation[] = [];
  private readonly figures = new Map<Figure, Seat>();
  private readonly heli = el('div', 'gta-cast-heli');
  private readonly beam = el('div', 'gta-cast-beam');
  private readonly spot = el('div', 'gta-cast-spot');
  private readonly radar = el('div', 'gta-cast-radar');
  private readonly stars = el('div', 'gta-cast-stars');
  private readonly scope = el('div', 'gta-cast-scope');
  private readonly scopeShade = el('div', 'gta-cast-scope-shade');
  private readonly scopeRange = el('span', 'gta-cast-scope-range');
  private pinching = false;
  private aim: HTMLElement | null = null;
  /** The Los Santos street map, under the data: the plot is the pause-menu map. */
  private readonly under = el('div', 'gta-cast-under');
  /** Under the chart's lines and markers, over the map: the radar, the wanted stars, the
   * searchlight, and a figure standing at a line end where the lines run too close together
   * for anyone to stand on top of them. The chart's own drawing stays on top of all of it. */
  private readonly back = el('div', 'gta-cast gta-cast-back');
  private readonly mirror = new MutationObserver(() => this.copyState());
  private dock: GtaDock | null = null;
  private readonly covers = el('div', 'gta-cast-covers');
  /** The card over a zoom window with no measured point in it. */
  private readonly lost = el('div', 'gta-cast-lost');
  private crossingNode?: HTMLElement;
  private lostWatch?: AbortController;
  /** Until when a reset is still redrawing: the crew waits on the axis without the card. */
  private lostQuiet = 0;
  private readonly route = svgEl('svg', { class: 'gta-cast-route' });
  private readonly maskId = `gta-route-mask-${Math.random().toString(36).slice(2, 9)}`;
  private heliSeat: Box | null = null;
  private radarBox: Box | null = null;
  private coversBox: Box | null = null;
  private series: Series[] = [];
  private pts: Pt[] = [];
  private pinRoast = 0;
  private pinchFrom = '';
  private labels: Box[] = [];
  /** Bars: nobody stands on one. */
  private blocks: Box[] = [];
  /** Horizontal grid lines (host y), bottom first: a floor when the lines and axis are full. */
  private floors: number[] = [];
  /** How far up a figure may reach: the plot's top edge, or the chart's on a bar chart. */
  private ceiling = 0;
  /** How far right: the plot's right edge, or the chart's beside sideways bars. */
  private reach = 0;
  private plot = { l: 0, t: 0, r: 0, b: 0 };
  private signature = '';
  private lead: string | undefined;
  private pinned: Pt | null = null;
  /** The leader's best y on this chart and the y axis it was read on. */
  private leadBest: LeaderBest = { best: null, axis: '', yKey: '', model: '' };
  /** The stock chart's goals when the stage last read its chart; null when the page has none. */
  private goals: StockGoals | null = null;
  private hoverKey: string | null = null;
  private pointer: { x: number; y: number } | null = null;
  /** The pointer as the last move reported it (viewport); turned into host pixels once a frame. */
  private client: { x: number; y: number } | null = null;
  private heliAt = '';
  private frame: number | undefined;
  private lastProbe = 0;
  private lastChase = 0;
  private lastPatrol = 0;
  private patrols = 0;
  private legendAt = -Infinity;
  private zoomTimer: number | undefined;
  private zoomFrom = '';
  private settle: number | undefined;
  private zoomAt = -9999;
  private pinnedAt: { key: string; index: number } | null = null;
  private tally: Record<string, number> = {};
  private notes: string[] = [];
  private tips: Box[] = [];
  private tipsAt = -Infinity;
  private readonly timers = new Set<number>();
  private readonly guests = new Set<HTMLElement>();
  /** Every caption on the plot, shown or waiting its turn. */
  private readonly tagNotes = new Map<HTMLElement, TagNote>();
  private readonly queue: HTMLElement[] = [];
  private queueTimer?: number;
  /** Cars driving a line now, and the extra animations (the spotlight) of each convoy. */
  private readonly drives = new Map<HTMLElement, Drive>();
  private readonly convoyExtras = new Map<string, Animation[]>();
  private convoys = 0;
  /** Settles when the five-star pursuit's getaway car has stopped; null when none is running. */
  private pursuing: Promise<unknown> | null = null;
  /** When the last of a pinned run's boards is due off the plot: the next one waits for it. */
  private cameoFree = 0;
  private guardFrame?: number;
  /** Where the Buzzard is asked to be, and where it was last sent. */
  private heliWant: { x: number; y: number } | null = null;
  private heliPos: { x: number; y: number } | null = null;
  private small = false;

  constructor(
    svg: SVGSVGElement,
    host: HTMLElement,
    points: CanvasPointLayerElement | null,
    callbacks: GtaCastCallbacks,
  ) {
    this.svg = svg;
    this.host = host;
    this.points = points;
    this.callbacks = callbacks;
    this.layer.setAttribute('aria-hidden', 'true');
    // Nothing shows until the chart has been read and everyone has a place.
    this.layer.dataset.empty = 'true';
    this.heli.dataset.chartCast = 'buzzard';
    this.heli.innerHTML =
      '<span class="gta-cast-heli-body"><svg viewBox="0 0 120 52" width="64" height="28"><path d="M54 6v8" stroke="#000" stroke-width="3"/><path d="M30 14h40c12 0 20 8 20 16 0 6-6 10-14 10H44c-10 0-18-6-18-14 0-6 2-12 4-12z" fill="#1c2430" stroke="#000" stroke-width="2.5"/><path d="M30 20 4 16v6l24 6z" fill="#1c2430" stroke="#000" stroke-width="2.5"/><path d="M2 10v18M40 46h44M48 40v6M76 40v6" stroke="#000" stroke-width="3" fill="none"/><path d="M68 18c8 0 14 5 15 11H62V18z" fill="#9fd4ff"/><circle cx="58" cy="42" r="4" fill="#fff6c8"/></svg><i class="gta-cast-rotor"></i></span>';
    // The sweep arm and the leader's dot are boxes of their own, so their turning and pulsing
    // stay off the main thread.
    this.radar.innerHTML =
      '<svg viewBox="0 0 100 100"></svg><i class="gta-cast-radar-lead"></i><i class="gta-cast-radar-arm"></i><b>N</b>';
    for (let index = 0; index < 5; index++) this.stars.append(el('i', 'gta-cast-star'));
    this.scope.append(scopeReticle(), this.scopeRange);
    this.layer.append(this.route);
    this.back.append(this.radar, this.beam, this.spot, this.stars);
    this.layer.append(this.covers, this.heli);
    this.under.setAttribute('aria-hidden', 'true');
    this.back.setAttribute('aria-hidden', 'true');
    host.prepend(this.under, this.back);
    this.copyState();
    this.mirror.observe(this.layer, { attributes: true });
    // Under a scatter chart: Downtown Cab Co., the Los Customs dyno and Snapmatic.
    if (points && callbacks.strings && host.closest("[data-testid='scatter-graph']"))
      this.dock = new GtaDock(svg, host, this.back, callbacks.strings, () =>
        host.getBoundingClientRect(),
      );
    host.append(this.layer);
    host.addEventListener('pointermove', this.onMove, { passive: true });
    host.addEventListener('pointerleave', this.onLeave, { passive: true });
    host.addEventListener('click', this.onClick, { capture: true, passive: true });
    host.addEventListener('wheel', this.onWheel, { capture: true, passive: true });
    host.addEventListener('dblclick', this.onWheel, { capture: true, passive: true });
    // On a phone the zoom is a pinch: the scope comes up when the fingers lift.
    host.addEventListener('touchstart', this.onTouch, { capture: true, passive: true });
    host.addEventListener('touchend', this.onTouch, { capture: true, passive: true });
    this.wanted();
  }

  /** The back layer wears the same state as the front one: small, wanted, empty, flags. */
  private copyState() {
    for (const name of Object.keys(this.back.dataset))
      if (!(name in this.layer.dataset)) delete this.back.dataset[name];
    Object.assign(this.back.dataset, this.layer.dataset);
  }

  private later(callback: () => void, ms: number) {
    const id = window.setTimeout(() => {
      this.timers.delete(id);
      callback();
    }, ms);
    this.timers.add(id);
  }

  private flag(name: string, ms: number, target: HTMLElement = this.layer) {
    target.dataset[name] = 'true';
    this.later(() => {
      delete target.dataset[name];
    }, ms);
  }

  // ---------------------------------------------------------------- reading the chart
  private sample(path: SVGPathElement, box: DOMRect): { x: number; y: number }[] {
    const matrix = path.getScreenCTM();
    const length = path.getTotalLength();
    if (!matrix || !(length > 8)) return [];
    const steps = Math.max(8, Math.min(90, Math.round(length / 8)));
    const samples: { x: number; y: number }[] = [];
    for (let step = 0; step <= steps; step++) {
      const at = path.getPointAtLength((length * step) / steps);
      samples.push({
        x: matrix.a * at.x + matrix.c * at.y + matrix.e - box.left,
        y: matrix.b * at.x + matrix.d * at.y + matrix.f - box.top,
      });
    }
    return samples;
  }

  private readLabels(box: DOMRect, selector: string): Box[] {
    return [...this.svg.querySelectorAll(selector)]
      .filter(shown)
      .map((label) => label.getBoundingClientRect())
      .filter((rect) => rect.width > 4)
      .map((rect) => ({
        x: rect.left - box.left,
        y: rect.top - box.top,
        w: rect.width,
        h: rect.height,
      }));
  }

  /** A line or bar chart drawn in SVG: its line paths, its markers and its bars. */
  private readPlain(bounds: { left: number; top: number; right: number; bottom: number }) {
    const box = this.host.getBoundingClientRect();
    const plot = {
      l: bounds.left - box.left,
      t: bounds.top - box.top,
      r: bounds.right - box.left,
      b: bounds.bottom - box.top,
    };
    const paths = [...this.svg.querySelectorAll<SVGPathElement>('path.line-path')].filter(shown);
    const bars = [...this.svg.querySelectorAll<SVGRectElement>('rect.bar')].filter(shown);
    const marks = this.svg.querySelectorAll<SVGGraphicsElement>(
      '.dot-group .visible-shape, circle.point',
    );
    let sum = 0;
    for (const path of paths) {
      const d = path.getAttribute('d') ?? '';
      sum += d.length * 7;
      for (let at = 0; at < d.length; at += Math.max(1, d.length >> 4))
        sum += d.codePointAt(at) ?? 0;
    }
    for (const bar of bars) {
      sum += Math.round(Number(bar.getAttribute('width')) + Number(bar.getAttribute('y')) * 3);
    }
    const first = (paths[0] ?? bars[0])?.getBoundingClientRect();
    const labelSelector =
      '.zoom-group text, .ll-bg, .pl-bg, text.value-label, text.bar-note, .known-issue-annotation';
    const labelCount = this.svg.querySelectorAll(labelSelector).length;
    const signature = `plain|${marks.length}|${paths.length}|${bars.length}|${sum}|${first ? `${Math.round(first.left - box.left)},${Math.round(first.top - box.top)},${Math.round(first.width)}` : ''}|${Math.round(plot.l)},${Math.round(plot.t)},${Math.round(plot.r)},${Math.round(plot.b)}|${getGtaState().character}|${labelCount}`;
    if (signature === this.signature) return false;
    this.signature = signature;
    this.plot = plot;
    this.small = plot.r - plot.l < 460;
    this.labels = this.readLabels(box, labelSelector);
    const inside = (x: number, y: number) =>
      x >= plot.l - 1 && x <= plot.r + 1 && y >= plot.t - 1 && y <= plot.b + 1;
    const pts: Pt[] = [];
    for (const node of marks) {
      const rect = node.getBoundingClientRect();
      if (rect.width === 0) continue;
      const x = rect.left + rect.width / 2 - box.left;
      const y = rect.top + rect.height / 2 - box.top;
      if (!inside(x, y)) continue;
      const color = node.getAttribute('fill') ?? '#888';
      pts.push({ x, y, key: color, color, hovered: false });
    }
    this.pts = pts;
    const series: Series[] = [];
    paths.forEach((path, index) => {
      const line = this.sample(path, box).filter((at) => inside(at.x, at.y));
      if (line.length < 4) return;
      const color = path.getAttribute('stroke') ?? '#888';
      // The line's end, the latest reading, is where its figure stands and what ranks it.
      const end = line.reduce((best, at) => (at.x > best.x ? at : best));
      const key = `line-${index}`;
      series.push({ key, color, pts, top: { ...end, key, color, hovered: false }, line });
    });
    const boxes = bars
      .map((bar) => {
        const rect = bar.getBoundingClientRect();
        return {
          x: rect.left - box.left,
          y: rect.top - box.top,
          w: rect.width,
          h: rect.height,
          color: bar.getAttribute('fill') ?? '#888',
        };
      })
      .filter((bar) => bar.w > 0 && bar.h > 0);
    this.blocks = boxes;
    const sideways = boxes.length > 1 && boxes.every((bar) => Math.abs(bar.x - boxes[0].x) < 1.5);
    const frame = this.svg.getBoundingClientRect();
    // Beside sideways bars the margin right of the plot, inside the chart, is standing room.
    const edge = sideways ? Math.max(plot.r, frame.right - box.left - 2) : plot.r;
    this.reach = edge;
    boxes.forEach((bar, index) => {
      const key = `bar-${index}`;
      const top = sideways
        ? { x: bar.x + bar.w, y: bar.y + bar.h / 2 }
        : { x: bar.x + bar.w / 2, y: bar.y };
      series.push({
        key,
        color: bar.color,
        pts: [],
        top: { ...top, key, color: bar.color, hovered: false },
        line: [],
        feet: (w) => {
          const feet: { x: number; y: number }[] = [];
          if (sideways) {
            // Beside the bar's end, feet on the bar's own baseline, out to the plot's edge.
            for (let x = bar.x + bar.w + 4 + w / 2; x <= edge - w / 2 - 2; x += 6) {
              feet.push({ x, y: bar.y + bar.h });
            }
          } else {
            for (const shift of [0, -0.2, 0.2]) feet.push({ x: top.x + bar.w * shift, y: bar.y });
          }
          return feet;
        },
      });
    });
    const reach = (entry: Series) => (sideways ? entry.top.x : -entry.top.y);
    this.series =
      boxes.length > 0 && paths.length === 0
        ? series.toSorted((a, c) => reach(c) - reach(a))
        : series.toSorted((a, c) => a.top.y - c.top.y);
    // On a bar chart the band above the plot, inside the chart, is standing room too.
    this.ceiling = boxes.length > 0 ? Math.min(plot.t, frame.top - box.top + 2) : plot.t;
    this.floors = this.ticks().ys.toSorted((a, c) => c - a);
    return true;
  }

  /** The plot of a chart that has no clip rectangle (the bar charts): its grid, or its axes. */
  private axesBounds() {
    const grid = this.svg.querySelector('.chart-root > .grid')?.getBoundingClientRect();
    if (grid && grid.width > 40 && grid.height > 40) {
      return { left: grid.left, top: grid.top, right: grid.right, bottom: grid.bottom };
    }
    const across = this.svg.querySelector('.x-axis path.domain')?.getBoundingClientRect();
    const up = this.svg.querySelector('.y-axis path.domain')?.getBoundingClientRect();
    if (!across || !up || across.width < 40 || up.height < 40) return null;
    return { left: across.left, top: up.top, right: across.right, bottom: up.bottom };
  }

  /**
   * The plot frame, ending where the x-axis line ends when that line is drawn shorter than the
   * frame (a chart drawn before the theme's stylesheet keeps its first axis while its frame
   * follows the later margins), so nothing of the cast runs past the visible axis.
   */
  private frameBounds() {
    const bounds = plotBounds(this.svg) ?? (this.points ? null : this.axesBounds());
    if (!bounds) return null;
    const across = this.svg.querySelector('.x-axis path.domain')?.getBoundingClientRect();
    if (
      across &&
      across.width > 40 &&
      across.right < bounds.right - 1 &&
      across.right > bounds.left + 40
    )
      return { ...bounds, right: across.right };
    return bounds;
  }

  private read(): boolean {
    const bounds = this.frameBounds();
    if (!bounds) return false;
    if (!this.points) return this.readPlain(bounds);
    const list = this.points.scatterPoints?.() ?? [];
    const box = this.host.getBoundingClientRect();
    const plot = {
      l: bounds.left - box.left,
      t: bounds.top - box.top,
      r: bounds.right - box.left,
      b: bounds.bottom - box.top,
    };
    const pts: Pt[] = [];
    let sum = 0;
    for (const point of list) {
      if (point.opacity <= 0.5) continue;
      const x = point.clientX - box.left;
      const y = point.clientY - box.top;
      if (x < plot.l - 1 || x > plot.r + 1 || y < plot.t - 1 || y > plot.b + 1) continue;
      const datum = point.datum as { hwKey?: unknown } | null;
      const key = typeof datum?.hwKey === 'string' ? datum.hwKey : point.color;
      pts.push({ x, y, key, color: point.color, hovered: point.hovered, datum: point.datum });
      sum += Math.round(x) * 3 + Math.round(y);
    }
    const labels = this.readLabels(box, '.ll-bg, .pl-bg, .known-issue-annotation');
    const signature = `${pts.length}|${sum}|${Math.round(plot.l)},${Math.round(plot.t)},${Math.round(plot.r)},${Math.round(plot.b)}|${getGtaState().character}|${labels.length},${labels.reduce((total, label) => total + Math.round(label.x) * 3 + Math.round(label.y), 0)}`;
    if (signature === this.signature) return false;
    this.signature = signature;
    this.plot = plot;
    this.pts = pts;
    this.labels = labels;
    this.small = plot.r - plot.l < 460;
    this.ceiling = plot.t;
    this.reach = plot.r;
    this.floors = this.ticks().ys.toSorted((a, c) => c - a);

    // Which way is better on y comes from the stock chart's goals for the page's controls.
    // Without them the cast is ordered by height on screen and nobody is called the leader.
    const goals = readStockGoals();
    this.goals = goals;
    const { sy } = goals ? screenSigns(goals) : { sy: 1 };
    const by = new Map<string, Pt[]>();
    for (const point of pts) {
      const group = by.get(point.key);
      if (group) group.push(point);
      else by.set(point.key, [point]);
    }
    // The chart's own series paths, sampled once per layout, so a figure stands on the line as
    // it is drawn and not on a straight guess between two markers.
    const paths = new Map<string, { x: number; y: number }[]>();
    for (const path of this.svg.querySelectorAll<SVGPathElement>('.roofline-path')) {
      if (path.closest(EXPORT_HOLDER)) continue;
      const key = [...path.classList]
        .find((name) => name.startsWith('roofline-') && name !== 'roofline-path')
        ?.slice('roofline-'.length);
      if (!key) continue;
      const samples = this.sample(path, box);
      if (samples.length > 0) paths.set(key, samples);
    }
    this.series = [...by.entries()]
      .map(([key, group]) => {
        const sorted = group.toSorted((a, b) => a.x - b.x);
        const top = sorted.reduce((best, point) => (point.y < best.y ? point : best));
        let line = paths.get(key) ?? paths.get(CSS.escape(key));
        if (!line) {
          line = [];
          for (let index = 0; index < sorted.length - 1; index++) {
            const from = sorted[index];
            const to = sorted[index + 1];
            const steps = Math.max(1, Math.round(Math.hypot(to.x - from.x, to.y - from.y) / 8));
            for (let step = 0; step < steps; step++) {
              line.push({
                x: from.x + ((to.x - from.x) * step) / steps,
                y: from.y + ((to.y - from.y) * step) / steps,
              });
            }
          }
          line.push(sorted.at(-1) ?? top);
        }
        // The best point by the stock chart's goals: the lowest cost, the highest throughput.
        const best = (goals ? bestPoint(group, goals) : undefined) ?? top;
        return { key, color: sorted[0].color, pts: sorted, top, line, best: best.y, bestPt: best };
      })
      .toSorted((a, b) => sy * ((a.best ?? a.top.y) - (b.best ?? b.top.y)));
    if (this.series.length > 0) {
      const first = this.series[0];
      const last = this.series.at(-1) ?? first;
      facts = {
        lead: goals ? seriesName(first.key, first.top.datum) : null,
        worst: goals ? seriesName(last.key, last.top.datum) : null,
        series: this.series.length,
        points: pts.length,
      };
    }
    return true;
  }

  private inPlot(box: Box, pad = 2): boolean {
    const { l, t, r, b } = this.plot;
    const top = Math.min(t, this.ceiling);
    return (
      box.x >= l + pad &&
      box.x + box.w <= Math.max(r, this.reach) - pad &&
      box.y >= top + pad &&
      box.y + box.h <= b + 1
    );
  }

  /** Markers under the middle of a box, with room for the marker's own radius. */
  private markersUnder(box: Box, inner = 0.18, pad = 8): number {
    const l = box.x + box.w * inner - pad;
    const r = box.x + box.w * (1 - inner) + pad;
    const t = box.y + box.h * inner - pad;
    const b = box.y + box.h * (1 - inner) + pad;
    let count = 0;
    for (const point of this.pts)
      if (point.x > l && point.x < r && point.y > t && point.y < b) count++;
    return count;
  }

  private touches(box: Box, others: readonly Box[], pad = 3): boolean {
    return others.some(
      (other) =>
        box.x < other.x + other.w + pad &&
        box.x + box.w + pad > other.x &&
        box.y < other.y + other.h + pad &&
        box.y + box.h + pad > other.y,
    );
  }

  private taken(): Box[] {
    const boxes: Box[] = [...this.figures.values()];
    if (this.heliSeat) boxes.push(this.heliSeat);
    if (this.radarBox) boxes.push(this.radarBox);
    return boxes;
  }

  /** The first free standing place among `feet`: on the plot, clear of markers, labels, others. */
  private seat(
    w: number,
    h: number,
    feet: readonly { x: number; y: number }[],
    aligns: readonly number[] = [0.5],
  ): Box | null {
    const taken = this.taken();
    let best: Box | null = null;
    let bestScore = Infinity;
    for (let index = 0; index < feet.length; index++) {
      const foot = feet[index];
      for (const align of aligns) {
        const box = { x: foot.x - w * align, y: foot.y - h, w, h };
        let why = '';
        // The cast lives on the data: a figure may stand on a marker or a line label.
        if (!this.inPlot(box)) why = 'plot';
        else if (this.blocks.length > 0 && this.touches(box, this.blocks, 1)) why = 'bar';
        else if (this.touches(box, taken, 4)) why = 'taken';
        if (why) {
          this.tally[why] = (this.tally[why] ?? 0) + 1;
          continue;
        }
        // The earliest candidate offered: the nearest to the series' best point.
        const score = index;
        if (score < bestScore) {
          best = box;
          bestScore = score;
        }
      }
    }
    return best;
  }

  /** A figure's box with its ground ring and rank chip, less the empty air beside its head. */
  private footprint(box: Box): Box {
    return { x: box.x, y: box.y + box.h * 0.12, w: box.w + 8, h: box.h * 0.88 + 5 };
  }

  private figure(name: Figure): Seat {
    let seat = this.figures.get(name);
    if (!seat) {
      const node = el('div', 'gta-cast-fig');
      node.dataset.chartCast = name;
      node.dataset.who = name;
      const img = document.createElement('img');
      img.src = `${ART}cast-${name}.webp`;
      img.alt = '';
      img.decoding = 'async';
      img.draggable = false;
      node.append(el('i', 'gta-cast-ring'), img);
      this.layer.append(node);
      seat = { el: node, x: 0, y: 0, w: 0, h: 0 };
      this.figures.set(name, seat);
    }
    return seat;
  }

  private put(seat: Seat, box: Box) {
    Object.assign(seat, box);
    seat.el.style.width = `${box.w}px`;
    seat.el.style.height = `${box.h}px`;
    seat.el.style.transform = `translate(${box.x.toFixed(1)}px, ${box.y.toFixed(1)}px)`;
  }

  private drop(name: Figure) {
    this.figures.get(name)?.el.remove();
    this.figures.delete(name);
  }

  private axisFeet(near: number, w: number, y = this.plot.b): { x: number; y: number }[] {
    const feet: { x: number; y: number }[] = [];
    for (let x = this.plot.l + w / 2 + 4; x < this.plot.r - w / 2 - 4; x += 12) {
      feet.push({ x, y });
    }
    return feet.toSorted((a, b) => Math.abs(a.x - near) - Math.abs(b.x - near));
  }

  /** The x axis first, then each horizontal grid line from the bottom up, nearest `near`. */
  private floorFeet(near: number, w: number): { x: number; y: number }[] {
    const rows = [this.plot.b, ...this.floors.filter((y) => y < this.plot.b - 6)];
    return rows.flatMap((y) => this.axisFeet(near, w, y));
  }

  /** Nothing drawn under `box`: no marker, no label, no bar. */
  private clear(box: Box, pad: number): boolean {
    return (
      this.markersUnder(box, 0, pad) === 0 &&
      !this.touches(box, this.labels, 4) &&
      !this.touches(box, this.blocks, 2)
    );
  }

  // ---------------------------------------------------------------- layout
  layout(force = false) {
    if (!this.read() && !force) return;
    this.dock?.refresh();
    this.fitCrossing();
    const { l, t, r, b } = this.plot;
    this.layer.dataset.small = this.small ? 'true' : 'false';
    this.layer.dataset.series = String(this.series.length);
    const roomy = r - l >= 160 && b - t >= 120;
    if (this.series.length === 0 && roomy && this.points && this.zoomed()) {
      this.stageLost(performance.now() >= this.lostQuiet);
      return;
    }
    this.lost.remove();
    delete this.layer.dataset.lost;
    this.lostWatch?.abort();
    this.lostWatch = undefined;
    if (this.series.length === 0 || !roomy) {
      this.layer.dataset.empty = 'true';
      return;
    }
    delete this.layer.dataset.empty;
    const tall = this.small ? 44 : 64;

    // The radar takes the emptiest corner first; everyone else keeps clear of it.
    const side = this.small ? 58 : 86;
    const corners: Box[] = [
      { x: r - side - 8, y: b - side - 8, w: side, h: side },
      { x: l + 8, y: b - side - 8, w: side, h: side },
      { x: l + 8, y: t + 14, w: side, h: side },
      { x: r - side - 8, y: t + 14, w: side, h: side },
    ];
    // With every corner taken (all points and their labels shown) it moves along the top edge
    // or down the right one to the first clear place.
    const step = side * 0.75;
    for (let x = r - side - 8 - step; x > l + 8; x -= step)
      corners.push({ x, y: t + 14, w: side, h: side });
    for (let y = t + 14 + step; y < b - side - 8; y += step)
      corners.push({ x: r - side - 8, y, w: side, h: side });
    let radar = corners[0];
    let fewest = Infinity;
    for (const corner of corners) {
      // The wanted stars hang under the radar (over it when the radar sits on the axis).
      const under = corner.y + side + 22 > b - 2;
      const all = { x: corner.x, y: under ? corner.y - 20 : corner.y, w: side, h: side + 20 };
      const count =
        this.markersUnder(all, 0, 4) +
        (this.touches(all, this.labels) ? 8 : 0) +
        (this.touches(all, this.blocks) ? 8 : 0);
      if (count < fewest) {
        fewest = count;
        radar = corner;
      }
    }
    const low = radar.y + side + 22 > b - 2;
    this.radarBox = { x: radar.x, y: low ? radar.y - 20 : radar.y, w: side, h: side + 20 };
    this.stars.style.transform = `translate(${radar.x}px, ${low ? radar.y - 18 : radar.y + side + 4}px)`;
    this.radar.style.width = `${side}px`;
    this.radar.style.height = `${side}px`;
    this.radar.style.transform = `translate(${radar.x}px, ${radar.y}px)`;
    this.radar.dataset.over = fewest > 0 ? 'true' : 'false';

    // Where the leader's figure stood before this read, for its walk-off if the lead changes.
    const leadSeat = this.lead
      ? [...this.figures.values()].find((seat) => seat.el.dataset.rank === '1' && seat.w > 0)
      : undefined;
    const exit: Exit | null = leadSeat
      ? {
          x: leadSeat.x,
          y: leadSeat.y,
          w: leadSeat.w,
          h: leadSeat.h,
          who: leadSeat.el.dataset.who ?? '',
          color: leadSeat.el.style.getPropertyValue('--gta-cast-series'),
          series: leadSeat.el.dataset.series ?? '',
        }
      : this.lead === undefined
        ? lastExit
        : null;
    for (const seat of this.figures.values())
      Object.assign(seat, { x: -9999, y: -9999, w: 0, h: 0 });
    this.heliSeat = null;

    this.notes = [];
    // The trio on the three leading lines; whoever the visitor plays takes the leader.
    const playing = getGtaState().character;
    const order = [playing, ...TRIO.filter((name) => name !== playing)];
    const standing = (series: Series, name: Figure, full: number): boolean => {
      const height = reads(name, full);
      const w = Math.round(height * RATIO[name]);
      // Stand on the line itself, on the series' best point when there is room for the whole
      // figure; a smaller figure is tried before giving up the line for the axis.
      const spot = series.bestPt ?? series.top;
      const lineFeet = [spot, ...series.line].toSorted(
        (a, c) => Math.hypot(a.x - spot.x, a.y - spot.y) - Math.hypot(c.x - spot.x, c.y - spot.y),
      );
      const feet = (width: number) => series.feet?.(width) ?? lineFeet;
      const lean = series.feet ? [0.5] : [0.5, 0.2, 0.8];
      // Full size, then four fifths, then the smallest the cast goes: 44 px, 32 px on a phone.
      const least = this.small ? 32 : 44;
      const sizes = [
        ...new Set([height, Math.round(height * 0.8), least].map((size) => reads(name, size))),
      ]
        .filter((size) => size >= least)
        .map((size) => ({ h: size, w: Math.round(size * RATIO[name]) }));
      this.tally = {};
      let onLine: Box | null = null;
      for (const size of sizes) {
        onLine = this.seat(size.w, size.h, feet(size.w), lean);
        if (onLine) break;
      }
      // A plain line chart's lines can end so close together that there is no standing room on
      // top of them near the end: then the figure stands at its line's end behind the lines,
      // on a spot no marker covers.
      let behind = false;
      const reach = Math.max(48, (r - l) * 0.12);
      // The line's end is its last drawn point (a plateaued curve peaks before it ends).
      const tip = series.line.reduce<{ x: number; y: number }>(
        (best, foot) => (foot.x > best.x ? foot : best),
        series.top,
      );
      const nearEnd = (box: Box | null) =>
        box !== null && Math.abs(box.x + box.w / 2 - tip.x) <= reach;
      if (!series.feet && !this.points && series.line.length > 0 && !nearEnd(onLine)) {
        const endFeet = series.line
          .filter((foot) => Math.abs(foot.x - tip.x) <= reach)
          .toSorted(
            (a, c) => Math.hypot(a.x - tip.x, a.y - tip.y) - Math.hypot(c.x - tip.x, c.y - tip.y),
          );
        // Feet on the line where there is headroom; else under it, straight below the line's
        // end, standing on its series-coloured ring. Lines may cross the figure (they are drawn
        // over it); markers never rest on it.
        // Nearest the end first: standing under the last point beats standing on the line a
        // figure's width short of it.
        for (const size of sizes) {
          const spots = endFeet.flatMap((foot) => [
            foot,
            ...[4, 16, 30, 48, 72, 100, 132].map((gap) => ({
              x: foot.x,
              y: foot.y + size.h + gap,
            })),
          ]);
          const box = this.seat(size.w, size.h, spots, [0.5, 0.8, 1, 0.2]);
          if (box) {
            onLine = box;
            behind = true;
            break;
          }
        }
      }
      this.notes.push(
        `${name} ${series.key} line${series.line.length} feet${feet(w).length} ${JSON.stringify(this.tally)} ${onLine ? 'line' : 'axis'}`,
      );
      let box = onLine;
      // No room on the line: the axis under it, then a grid line, each size in turn.
      for (const size of sizes) {
        if (box) break;
        box = this.seat(size.w, size.h, this.axisFeet(series.top.x, size.w));
      }
      for (const size of sizes) {
        if (box) break;
        box = this.seat(size.w, size.h, this.floorFeet(series.top.x, size.w));
      }
      if (!box) return false;
      const seat = this.figure(name);
      this.put(seat, box);
      seat.el.style.setProperty('--gta-cast-series', series.color);
      seat.el.dataset.series = series.key;
      seat.el.dataset.on = behind ? 'end' : onLine ? (series.feet ? 'bar' : 'line') : 'axis';
      (behind ? this.back : this.layer).append(seat.el);
      return true;
    };
    order.forEach((name, rank) => {
      const series = this.series[rank];
      const seated = series !== undefined && standing(series, name, tall);
      const seat = this.figures.get(name);
      if (seated && seat) {
        seat.el.dataset.rank = String(rank + 1);
        return;
      }
      // Fewer lines than crew: the ones without a line wait on the axis, unranked.
      const high = reads(name, tall);
      const w = Math.round(high * RATIO[name]);
      const least = reads(name, this.small ? 32 : 44);
      const narrow = Math.round(least * RATIO[name]);
      const middle = (l + r) / 2 + (rank - 1) * 70;
      const wait =
        this.seat(w, high, this.axisFeet(middle, w)) ??
        this.seat(narrow, least, this.axisFeet(middle, narrow)) ??
        this.seat(narrow, least, this.floorFeet(middle, narrow));
      if (!wait) {
        this.drop(name);
        return;
      }
      const bench = this.figure(name);
      this.put(bench, wait);
      bench.el.style.removeProperty('--gta-cast-series');
      delete bench.el.dataset.rank;
      delete bench.el.dataset.series;
      bench.el.dataset.on = 'axis';
    });
    const last = this.series.length > 3 ? this.series.at(-1) : undefined;
    if (!last || !standing(last, 'lamar', tall)) this.drop('lamar');

    // The Buzzard: an empty place along the top of the plot, right corner first.
    // 56 x 24 on a phone: the smallest the Buzzard reads at.
    const hw = this.small ? 56 : 64;
    const hh = this.small ? 24 : 28;
    const taken = this.taken();
    const hover = (): Box | null => {
      for (const dy of [14, 44, 74, 104, 134, 164]) {
        for (let x = r - hw - 10; x > l + 10; x -= 18) {
          const box = { x, y: t + dy, w: hw, h: hh };
          if (!this.clear(box, 8) || this.touches(box, taken, 6)) continue;
          return box;
        }
      }
      return null;
    };
    this.heliSeat = hover();
    if (this.heliSeat) {
      this.heli.style.width = `${hw}px`;
      this.heli.style.height = `${hh}px`;
      this.restHeli();
      delete this.heli.dataset.off;
    } else this.heli.dataset.off = 'true';

    // Chop, where there is room for a sixth: on the axis under the leader's best point.
    const chopHeight = this.small ? 32 : 40;
    const chopWidth = Math.round(chopHeight * RATIO.chop);
    const leadX = (this.series[0].bestPt ?? this.series[0].top).x;
    const chopBox =
      this.seat(chopWidth, chopHeight, this.axisFeet(leadX, chopWidth)) ??
      this.seat(chopWidth, chopHeight, this.floorFeet(leadX, chopWidth));
    if (chopBox) this.put(this.figure('chop'), chopBox);
    else this.drop('chop');
    this.walkLines();

    // The two game covers take a corner of the plot that nothing else is using.
    // At the 12rem they first had where a corner is empty that far, else smaller.
    const crossed = (corner: Box): boolean =>
      this.series.some((series) =>
        series.line.some(
          (at) =>
            at.x > corner.x - 4 &&
            at.x < corner.x + corner.w + 4 &&
            at.y > corner.y - 4 &&
            at.y < corner.y + corner.h + 4,
        ),
      );
    let spare: Box | undefined;
    for (const cw of this.small ? [] : [192, 128, 86]) {
      const ch = Math.round(cw * 0.535);
      spare = [
        { x: r - cw - 10, y: b - ch - 10, w: cw, h: ch },
        { x: r - cw - 10, y: t + 12, w: cw, h: ch },
        { x: l + 10, y: t + 12, w: cw, h: ch },
        { x: l + 10, y: b - ch - 10, w: cw, h: ch },
      ].find(
        (corner) =>
          this.clear(corner, 10) &&
          (cw === 86 || !crossed(corner)) &&
          !this.touches(corner, this.taken(), 6) &&
          !(this.heliSeat && this.touches(corner, [{ ...this.heliSeat, w: hw, h: hh }], 6)),
      );
      if (spare) break;
    }
    if (spare) {
      this.covers.style.width = `${spare.w}px`;
      this.covers.style.height = `${spare.h}px`;
      this.covers.style.transform = `translate(${spare.x}px, ${spare.y}px)`;
      delete this.covers.dataset.off;
    } else this.covers.dataset.off = 'true';
    this.coversBox = spare ?? null;
    this.under.style.left = `${l}px`;
    this.under.style.top = `${t}px`;
    this.under.style.width = `${r - l}px`;
    // While the window is being resized the chart has not yet redrawn: the map keeps inside it.
    this.under.style.maxWidth = `calc(100% - ${l}px)`;
    this.under.style.height = `${b - t}px`;

    this.drawRadar();
    // A pinned point keeps its route when the chart redraws around it.
    const kept = this.pinnedAt;
    this.pinned = null;
    this.route.replaceChildren();
    const again = kept
      ? this.series.find((series) => series.key === kept.key)?.pts[kept.index]
      : undefined;
    if (again) this.pin(again, true);
    else this.pinnedAt = null;

    // Without stock goals there is no leader to name: nobody is crowned and nothing is compared.
    const goals = this.goals;
    if (goals) {
      const lead = this.series[0].key;
      // A model change draws a fresh chart: the last leader seen on this page carries over.
      const stored = this.lead ? null : keptLeader();
      const was = this.lead ?? stored?.lead;
      const before = this.lead ? this.leadBest : stored;
      const bestY = (this.series[0].bestPt?.datum as { y?: unknown } | undefined)?.y;
      const best = typeof bestY === 'number' && Number.isFinite(bestY) ? bestY : null;
      const read: LeaderBest = {
        best,
        axis: axisTitles(this.svg).y,
        yKey: goals.yKey,
        model: location.pathname,
      };
      keepLeader(lead, read);
      this.leadBest = read;
      const changed = was !== undefined && was !== lead;
      this.lead = lead;
      const now = performance.now();
      if (
        changed &&
        now - this.legendAt > 1800 &&
        now - this.zoomAt > 2600 &&
        facts &&
        this.points
      ) {
        // A new leader after a model or metric change: the switch camera drops the trio back in.
        this.flag('switch', 1500);
        if (exit && exit.who) this.walkOff(exit);
        leadChangedAt = now;
        this.callbacks.onLead?.(facts, playing, seriesName(was), leaderGain(before, read));
      }
    }
    const leader = [...this.figures.values()].find(
      (seat) => seat.el.dataset.rank === '1' && seat.w > 0,
    );
    lastExit = leader
      ? {
          x: leader.x,
          y: leader.y,
          w: leader.w,
          h: leader.h,
          who: leader.el.dataset.who ?? '',
          color: leader.el.style.getPropertyValue('--gta-cast-series'),
          series: leader.el.dataset.series ?? '',
        }
      : lastExit;
    this.aside();
  }

  /** The chart is zoomed in: its reset button is live. */
  private zoomed(): boolean {
    const reset = this.resetButton();
    return reset !== null && !reset.disabled;
  }

  private resetButton(): HTMLButtonElement | null {
    let node: Element | null = this.host;
    for (let depth = 0; node && depth < 8; depth++, node = node.parentElement) {
      const reset = node.querySelector<HTMLButtonElement>("[data-testid='zoom-reset-button']");
      if (reset) return reset;
    }
    return null;
  }

  /** Reset or a double-click/double-tap on the map: the card goes at once, the crew returns to
   * the lines as the chart redraws. */
  private listenLost() {
    if (this.lostWatch) return;
    const watch = new AbortController();
    this.lostWatch = watch;
    const back = () => {
      watch.abort();
      this.lostWatch = undefined;
      this.lost.remove();
      delete this.layer.dataset.lost;
      this.lostQuiet = performance.now() + 1300;
      for (const ms of [120, 400, 750, 1100, 1400]) this.later(() => this.layout(true), ms);
    };
    this.resetButton()?.addEventListener('click', back, { signal: watch.signal });
    this.svg.addEventListener('dblclick', back, { signal: watch.signal });
  }

  /**
   * A zoom window with no measured point in it: no line to stand on, so the whole crew waits
   * on the x axis inside the plot, under a card that says so and how to get back.
   */
  private stageLost(card = true) {
    const { l, t, r, b } = this.plot;
    delete this.layer.dataset.empty;
    if (card) this.layer.dataset.lost = 'true';
    else delete this.layer.dataset.lost;
    for (const walk of this.walks) walk.cancel();
    this.walks = [];
    for (const seat of this.figures.values())
      Object.assign(seat, { x: -9999, y: -9999, w: 0, h: 0 });
    const crew: Figure[] = ['franklin', 'michael', 'trevor', 'lamar', 'chop'];
    const least = this.small ? 32 : 44;
    crew.forEach((name, index) => {
      const tall = name === 'chop' ? (this.small ? 32 : 40) : this.small ? 44 : 64;
      const middle = l + ((r - l) * (index + 0.5)) / crew.length;
      let box: Box | null = null;
      for (const h of [reads(name, tall), reads(name, least)]) {
        const w = Math.round(h * RATIO[name]);
        box ??= this.seat(w, h, this.axisFeet(middle, w));
      }
      if (!box) {
        this.drop(name);
        return;
      }
      const seat = this.figure(name);
      this.put(seat, box);
      seat.el.style.removeProperty('--gta-cast-series');
      delete seat.el.dataset.rank;
      delete seat.el.dataset.series;
      seat.el.dataset.on = 'axis';
      this.layer.append(seat.el);
    });
    this.covers.dataset.off = 'true';
    this.coversBox = null;
    if (!card) {
      // A reset is redrawing the chart: the crew waits on the axis, the card stays away.
      this.lost.remove();
      this.restHeli();
      this.aside();
      return;
    }
    const strings = this.callbacks.strings?.();
    if (strings) {
      const title = el('strong', 'gta-cast-lost-title');
      title.textContent = strings.street.lostTitle;
      const body = el('span', 'gta-cast-lost-body');
      body.textContent = strings.street.lostBody;
      this.lost.replaceChildren(title, body);
    }
    this.lost.dataset.chartCast = 'lost-card';
    const width = Math.min(320, r - l - 24);
    this.lost.style.width = `${width}px`;
    if (!this.lost.isConnected && performance.now() - lostCuedAt > 3000) {
      lostCuedAt = performance.now();
      this.callbacks.onCue?.('lost');
    }
    this.clearCaptions();
    this.layer.append(this.lost);
    // Over the crew's heads, centred in the plot, clear of the radar.
    const crewTop = Math.min(
      b,
      ...[...this.figures.values()].filter((seat) => seat.w > 0).map((seat) => seat.y),
    );
    const h = this.lost.offsetHeight;
    const x = l + (r - l - width) / 2;
    let y = Math.max(t + 8, Math.min(crewTop - h - 16, t + (b - t - h) / 2));
    const radar = this.radarBox;
    if (
      radar &&
      touching(
        { l: x, t: y, r: x + width, b: y + h },
        { l: radar.x, t: radar.y, r: radar.x + radar.w, b: radar.y + radar.h },
        6,
      )
    )
      y = Math.max(t + 8, radar.y + radar.h + 10);
    this.lost.style.transform = `translate(${x.toFixed(1)}px, ${y.toFixed(1)}px)`;
    this.restHeli();
    this.listenLost();
    this.aside();
  }

  /** The old leader's figure walks off its line, with the rest of the cast over the plot, and is gone. */
  private walkOff(exit: Exit) {
    const ghost = el('div', 'gta-cast-fig gta-cast-walkoff');
    ghost.dataset.who = exit.who;
    ghost.dataset.on = 'line';
    if (exit.color) ghost.style.setProperty('--gta-cast-series', exit.color);
    const img = document.createElement('img');
    img.src = `${ART}cast-${exit.who}.webp`;
    img.alt = '';
    img.decoding = 'async';
    img.draggable = false;
    ghost.append(el('i', 'gta-cast-ring'), img);
    ghost.style.width = `${exit.w}px`;
    ghost.style.height = `${exit.h}px`;
    // Off towards the nearer side of the plot.
    const { l, r } = this.plot;
    const away = exit.x + exit.w / 2 < (l + r) / 2 ? -1 : 1;
    const distance = away < 0 ? exit.x - l + exit.w : r - exit.x;
    ghost.style.setProperty(
      '--walk-from',
      `translate(${exit.x.toFixed(1)}px, ${exit.y.toFixed(1)}px)`,
    );
    ghost.style.setProperty(
      '--walk-to',
      `translate(${(exit.x + away * Math.max(80, distance)).toFixed(1)}px, ${exit.y.toFixed(1)}px)`,
    );
    ghost.dataset.away = away < 0 ? 'left' : 'right';
    // The walk starts once its picture is decoded (and the redraw that changed the lead has run), so the
    // figure is seen whole for the whole walk rather than as an empty ring for its first steps.
    const start = () => {
      if (!this.back.isConnected) return;
      this.walk(ghost, exit);
    };
    img.decode().then(
      () => this.later(start, 0),
      () => this.later(start, 0),
    );
  }

  private walk(ghost: HTMLElement, exit: Exit) {
    // On the cast layer: the back layer sits under the plot's own fill, where a figure is not seen.
    this.layer.append(ghost);
    this.later(() => ghost.remove(), 3100);
    // Wasted: the old leader goes down where it stood, the red word over its last spot.
    if (exit.series) {
      this.later(() => {
        const stamp = el('div', 'gta-cast-wasted');
        stamp.dataset.chartCast = 'wasted';
        const word = el('b', 'gta-cast-wasted-word');
        word.textContent = this.callbacks.strings?.().street.wastedWord ?? 'WASTED';
        stamp.append(word);
        stamp.style.transform = `translate(${(exit.x + exit.w / 2).toFixed(1)}px, ${(exit.y + exit.h * 0.45).toFixed(1)}px)`;
        this.guest(stamp, 2600);
        this.say(
          'wasted',
          { series: seriesName(exit.series) },
          exit.x + exit.w / 2,
          exit.y + exit.h + 6,
          'red',
          2600,
          [stamp],
        );
      }, 900);
    }
  }

  /** A short tag on the chart, in the page's language, beside what it is about. */
  private say(
    key: 'pursuit' | 'rampage' | 'spray' | 'wasted',
    values: Record<string, string | number>,
    x: number,
    y: number,
    tone: 'red' | 'blue' | 'gold',
    ms: number,
    own: HTMLElement[] = [],
  ) {
    const strings = this.callbacks.strings?.();
    if (!strings) return;
    let text = strings.street[key];
    for (const [name, value] of Object.entries(values))
      text = text.replaceAll(`{${name}}`, String(value));
    const tag = el('p', 'gta-cast-tag');
    tag.textContent = text;
    tag.dataset.tone = tone;
    tag.dataset.chartCast = `tag-${key}`;
    this.post(tag, { anchor: { x, y }, prefer: [y], own, ms });
  }

  /**
   * Five stars: the getaway car in the leader's colour runs the whole leader line with three
   * cruisers on its bumper and the Buzzard's spotlight on it, in the seconds before Busted.
   */
  private pursuit() {
    const leader = this.series[0];
    if (!leader || leader.feet || leader.line.length < 4) return;
    const { l, r } = this.plot;
    const path = leader.line.filter((at) => at.x >= l - 2 && at.x <= r + 2);
    if (path.length < 3) return;
    const ms = Math.min(2600, Math.max(1600, path.length * 20));
    // A hover chase still on the plot is gone at once: the pursuit has the line now, and its
    // getaway car sets off where the hover chase's cruiser may be standing.
    for (const node of this.layer.querySelectorAll<HTMLElement>(
      ':is(.gta-cast-cruiser, .gta-cast-getaway):not([data-pursuit])',
    )) {
      const drive = this.drives.get(node);
      if (drive) drive.anim?.pause();
      node.style.transition = 'none';
      node.dataset.leaving = 'true';
      this.later(() => {
        node.remove();
        this.guests.delete(node);
        this.drives.delete(node);
      }, 200);
    }
    const getaway = car('gta-cast-getaway', 'getaway', leader.color, false);
    getaway.dataset.pursuit = 'true';
    // Parked with the cruisers round it while the Busted card is read.
    this.guest(getaway, ms + 2400);
    const convoy = `pursuit-${++this.convoys}`;
    this.drive(getaway, path, ms, 0, convoy);
    // Busted waits for the getaway car to stop, so the title never lands on its run.
    const run = this.drives.get(getaway)?.anim;
    this.callbacks.onPursuit?.(run ? run.finished.then(() => undefined) : Promise.resolve());
    if (run) {
      const settled = run.finished.catch(() => undefined);
      this.pursuing = settled;
      void settled.then(() => {
        if (this.pursuing === settled) this.pursuing = null;
      });
    }
    // Each cruiser follows the getaway car one car length and a gap further back per place in
    // the line, and stays out of sight until it sets off.
    for (let index = 0; index < 3; index++) {
      const cruiser = car('gta-cast-cruiser', 'cruiser', '#f4f4f4', true);
      cruiser.dataset.pursuit = 'true';
      this.follow(cruiser, path, ms, (index + 1) * (CAR_W + 8), convoy, 2400);
    }
    const spot = el('div', 'gta-cast-spot');
    spot.dataset.chartCast = 'spotlight';
    this.guest(spot, ms + 900);
    const frames = path.map((at) => ({
      transform: `translate(${(at.x - 46).toFixed(1)}px, ${(at.y - 46).toFixed(1)}px)`,
    }));
    const end = frames.at(-1);
    if (end) spot.style.transform = end.transform;
    if (!prefersReducedMotion() && frames.length > 1)
      this.convoyExtras.set(convoy, [
        ...(this.convoyExtras.get(convoy) ?? []),
        spot.animate(frames, { duration: ms, delay: 120, easing: 'linear', fill: 'backwards' }),
      ]);
    this.say(
      'pursuit',
      { series: seriesName(leader.key) },
      leader.top.x,
      leader.top.y - 64,
      'blue',
      ms + 900,
      [getaway, spot],
    );
  }

  /** A series toggled off: Trevor storms the spot where its best point stood. */
  private rampage(at: { x: number; y: number }, name: string, left: number) {
    const trevor = this.figures.get('trevor');
    const h = reads('trevor', trevor && trevor.h > 0 ? trevor.h : 56);
    const w = Math.round(h * RATIO.trevor);
    const ghost = el('div', 'gta-cast-fig gta-cast-rampage');
    ghost.dataset.who = 'trevor';
    ghost.dataset.chartCast = 'rampage';
    const img = document.createElement('img');
    img.src = `${ART}cast-trevor.webp`;
    img.alt = '';
    img.decoding = 'async';
    img.draggable = false;
    ghost.append(el('i', 'gta-cast-burst'), img);
    ghost.style.width = `${w}px`;
    ghost.style.height = `${h}px`;
    const { l, r, t, b } = this.plot;
    const x = Math.max(l, Math.min(r - w, at.x - w / 2));
    const y = Math.max(t, Math.min(b - h, at.y - h));
    ghost.style.transform = `translate(${x.toFixed(1)}px, ${y.toFixed(1)}px)`;
    this.guest(ghost, 2400);
    this.say('rampage', { series: name, left }, at.x, y + h + 6, 'red', 2800, [ghost]);
  }

  /** A series toggled back on: a grey car rolls into the Pay 'n' Spray on its best point and
   * comes out in the series' own colour. */
  private spray(series: Series, more = 0) {
    if (series.feet) return;
    const { top } = series;
    const booth = el('div', 'gta-cast-spray');
    booth.dataset.chartCast = 'spray';
    const sign = el('b', 'gta-cast-spray-sign');
    sign.textContent = this.callbacks.strings?.().street.sprayShop ?? "PAY 'N' SPRAY";
    booth.append(el('i', 'gta-cast-spray-door'), sign);
    booth.style.transform = `translate(${(top.x - 28).toFixed(1)}px, ${(top.y - 34).toFixed(1)}px)`;
    this.guest(booth, 3000);
    let nearest = 0;
    let gap = Infinity;
    series.line.forEach((at, index) => {
      const distance = Math.hypot(at.x - top.x, at.y - top.y);
      if (distance < gap) {
        gap = distance;
        nearest = index;
      }
    });
    const inbound = series.line.slice(Math.max(0, nearest - 12), nearest + 1);
    const outbound = series.line.slice(nearest, nearest + 14);
    const ride = car('gta-cast-getaway', 'sprayed', '#8b9099', false);
    ride.dataset.spray = 'grey';
    this.guest(ride, 2900);
    this.drive(ride, inbound.length > 1 ? inbound : [top], 900);
    this.later(() => {
      ride.querySelector('path')?.setAttribute('fill', series.color);
      ride.dataset.spray = 'done';
      this.drive(ride, outbound.length > 1 ? outbound : [top], 1000);
    }, 1500);
    const name = seriesName(series.key);
    this.say(
      'spray',
      { series: more > 0 ? `${name} +${more}` : name },
      top.x,
      top.y + 10,
      'gold',
      3000,
      [booth],
    );
  }

  private restHeli() {
    if (!this.heliSeat) return;
    this.seatHeli({ x: this.heliSeat.x, y: this.heliSeat.y });
    if (this.heli.dataset.hunt) delete this.heli.dataset.hunt;
  }

  private drawRadar() {
    const svg = this.radar.querySelector('svg');
    if (!svg) return;
    const { l, t, r, b } = this.plot;
    const nx = (x: number) => (8 + ((x - l) / (r - l)) * 84).toFixed(1);
    const ny = (y: number) => (8 + ((y - t) / (b - t)) * 84).toFixed(1);
    const nodes: SVGElement[] = [
      svgEl('path', { class: 'gta-cast-radar-grid', d: 'M8 36H92M8 64H92M36 8V92M64 8V92' }),
    ];
    const leadDot = this.radar.querySelector<HTMLElement>('.gta-cast-radar-lead');
    this.series.forEach((series, rank) => {
      if (rank === 0 && leadDot) {
        leadDot.style.left = `${nx(series.top.x)}%`;
        leadDot.style.top = `${ny(series.top.y)}%`;
        leadDot.style.background = series.color;
        return;
      }
      nodes.push(
        svgEl('circle', {
          cx: nx(series.top.x),
          cy: ny(series.top.y),
          r: '3.6',
          fill: series.color,
          stroke: '#000',
          'stroke-width': '1.2',
        }),
      );
    });
    if (leadDot) leadDot.hidden = this.series.length === 0;
    for (const [name, seat] of this.figures) {
      if (name === 'chop' || name === 'lamar' || seat.w === 0) continue;
      nodes.push(
        svgEl('rect', {
          x: nx(seat.x + seat.w / 2 - 3),
          y: ny(seat.y + seat.h),
          width: '5',
          height: '5',
          class: `gta-cast-radar-${name}`,
        }),
      );
    }
    svg.replaceChildren(...nodes);
  }

  // ---------------------------------------------------------------- pointer
  private readonly onMove = (event: PointerEvent) => {
    this.client = { x: event.clientX, y: event.clientY };
    this.frame ??= requestAnimationFrame(this.track);
    // The chart marks its hovered point just after the pointer settles: ask once more then.
    window.clearTimeout(this.settle);
    this.settle = window.setTimeout(() => this.probe(), 220);
  };

  private readonly onLeave = () => {
    this.client = null;
    this.pointer = null;
    this.frame ??= requestAnimationFrame(this.track);
  };

  /** Where the chart's tooltip (hovered or pinned) is, read at most five times a second. */
  private tooltips(): Box[] {
    const now = performance.now();
    if (now - this.tipsAt < 200) return this.tips;
    this.tipsAt = now;
    const box = this.host.getBoundingClientRect();
    this.tips = [...document.querySelectorAll<HTMLElement>(TOOLTIPS)]
      .map((tip) => ({ tip, rect: tip.getBoundingClientRect() }))
      .filter(
        ({ tip, rect }) =>
          rect.width > 8 && rect.height > 8 && getComputedStyle(tip).visibility !== 'hidden',
      )
      .map(({ rect }) => ({
        x: rect.left - box.left,
        y: rect.top - box.top,
        w: rect.width,
        h: rect.height,
      }));
    return this.tips;
  }

  aside() {
    const pointer = this.pointer;
    const tips = this.tooltips();
    const near = (box: Box): boolean => {
      if (!pointer || box.w === 0) return false;
      const dx = Math.max(box.x - pointer.x, 0, pointer.x - box.x - box.w);
      const dy = Math.max(box.y - pointer.y, 0, pointer.y - box.y - box.h);
      return Math.hypot(dx, dy) < NEAR;
    };
    const covered = (box: Box): boolean => tips.length > 0 && this.touches(box, tips, 2);
    for (const seat of this.figures.values()) mark(seat.el, near(seat), covered(seat));
    if (this.radarBox) {
      const hidden = covered(this.radarBox);
      mark(this.radar, near(this.radarBox), hidden);
      mark(this.stars, false, hidden);
    }
    if (this.coversBox) mark(this.covers, near(this.coversBox), covered(this.coversBox));
    const hunting = this.heli.dataset.hunt === 'true';
    if (this.heliSeat && !hunting) mark(this.heli, near(this.heliSeat), covered(this.heliSeat));
  }

  private readonly track = () => {
    this.frame = undefined;
    // One read of the host's place per frame, before anything is written.
    if (this.client) {
      const box = this.host.getBoundingClientRect();
      this.pointer = { x: this.client.x - box.left, y: this.client.y - box.top };
    }
    const pointer = this.pointer;
    const { l, t, r, b } = this.plot;
    this.aside();
    const inside =
      pointer !== null && pointer.x > l && pointer.x < r && pointer.y > t && pointer.y < b;
    if (!inside || !pointer || !this.heliSeat) {
      light(this.beam, false);
      light(this.spot, false);
      if (!inside) this.restHeli();
    } else {
      // At three stars the Buzzard leaves its corner and holds above the pointer.
      const hunt = getGtaState().wanted >= 3 && !prefersReducedMotion();
      let hx = this.heliSeat.x + this.heliSeat.w / 2;
      let hy = this.heliSeat.y + this.heliSeat.h;
      if (hunt) {
        const x = Math.min(
          r - this.heliSeat.w - 4,
          Math.max(l + 4, pointer.x - this.heliSeat.w / 2),
        );
        const y = Math.max(t + 4, pointer.y - 120);
        // Above the pointer, unless a caption is there: then beside it.
        this.seatHeli({ x, y });
        const at = this.heliPos ?? { x, y };
        if (this.heli.dataset.hunt !== 'true') this.heli.dataset.hunt = 'true';
        if (this.heli.dataset.aside) delete this.heli.dataset.aside;
        hx = at.x + this.heliSeat.w / 2;
        hy = at.y + this.heliSeat.h;
      } else this.restHeli();
      const angle = (Math.atan2(pointer.y - hy, pointer.x - hx) * 180) / Math.PI - 90;
      const reach = Math.hypot(pointer.x - hx, pointer.y - hy);
      this.beam.style.transform = `translate(${hx.toFixed(1)}px, ${hy.toFixed(1)}px) rotate(${angle.toFixed(1)}deg) scaleY(${(reach / 100).toFixed(3)})`;
      this.spot.style.transform = `translate(${pointer.x.toFixed(1)}px, ${pointer.y.toFixed(1)}px)`;
      light(this.beam, true);
      light(this.spot, true);
    }
    const now = performance.now();
    if (inside && now - this.lastProbe > 140) {
      this.lastProbe = now;
      this.probe();
    }
  };

  /** Which point the chart says is hovered, asked at most seven times a second. */
  private hoveredPoint(): Pt | null {
    const box = this.host.getBoundingClientRect();
    for (const point of this.points?.scatterPoints?.() ?? []) {
      if (!point.hovered) continue;
      const datum = point.datum as { hwKey?: unknown } | null;
      return {
        x: point.clientX - box.left,
        y: point.clientY - box.top,
        key: typeof datum?.hwKey === 'string' ? datum.hwKey : point.color,
        color: point.color,
        hovered: true,
      };
    }
    return null;
  }

  /** Chop runs along the axis and sits under the hovered or tapped point: its x, read off on the axis. */
  private fetch(x: number) {
    const chop = this.figures.get('chop');
    if (!chop || chop.w <= 0) return;
    const was = { x: chop.x, y: chop.y, w: chop.w, h: chop.h };
    Object.assign(chop, { x: -9999 });
    const box =
      this.seat(was.w, was.h, this.axisFeet(x, was.w).slice(0, 14)) ??
      this.seat(
        was.w,
        was.h,
        [this.plot.b, ...this.floors.filter((y) => y < this.plot.b - 6)].flatMap((y) =>
          this.axisFeet(x, was.w, y).slice(0, 4),
        ),
      ) ??
      was;
    chop.el.dataset.run = box.x < was.x ? 'left' : 'right';
    this.put(chop, box);
    this.flag('running', 520, chop.el);
  }

  private probe() {
    const hovered = this.hoveredPoint();
    const id = hovered ? `${hovered.key}|${Math.round(hovered.x)}|${Math.round(hovered.y)}` : null;
    if (id === this.hoverKey) return;
    const sameSeries = hovered && this.hoverKey?.startsWith(`${hovered.key}|`);
    this.hoverKey = id;
    if (!hovered) return;
    this.fetch(hovered.x);
    const now = performance.now();
    if (sameSeries || now - this.lastChase < 2400) {
      // No second convoy so soon, but a run hotter than the stars shown still raises them.
      const heat = this.heat(hovered);
      if (heat.level > getGtaState().wanted) this.callbacks.onChase?.(heat);
      return;
    }
    this.lastChase = now;
    this.chase(hovered);
  }

  // ---------------------------------------------------------------- guests
  /** The people and slips of the last pinned run step off when it is unpinned or another is
   * pinned, so what is on the plot is always about the run that is pinned now. */
  private endPinStage() {
    this.cameoFree = 0;
    for (const node of this.guests) {
      if (node.dataset.pinCrew === undefined || node.dataset.leaving) continue;
      if (this.tagNotes.has(node)) {
        this.retireTag(node);
        continue;
      }
      node.dataset.leaving = 'true';
      this.later(() => {
        node.remove();
        this.guests.delete(node);
      }, 420);
    }
  }

  private guest(node: HTMLElement, ms: number) {
    this.guests.add(node);
    this.layer.append(node);
    // A set piece that lands on a caption already up moves that caption (or queues it); its
    // resting pose is known once the caller has set it, at the end of this task.
    queueMicrotask(() => this.clearFor(node));
    // A car stopped short of a caption finishes its run before it leaves (up to 8 s more).
    const leave = (waited: number) => {
      const drive = this.drives.get(node);
      if (drive?.held && waited < 8000) {
        this.later(() => leave(waited + 300), 300);
        return;
      }
      if (drive?.anim && waited > 0 && drive.anim.playState === 'running') {
        const rest = Math.max(0, drive.delay + drive.ms - this.driveTime(drive));
        if (rest > 0) {
          this.later(() => leave(waited + rest), rest);
          return;
        }
      }
      node.dataset.leaving = 'true';
      this.later(() => {
        node.remove();
        this.guests.delete(node);
        this.drives.delete(node);
      }, 420);
    };
    this.later(() => leave(0), ms);
  }

  /**
   * The resting cast walks its own series line: along the real path, stopping on each real
   * point it reaches, hopping onto another series where the two lines meet, then back. One Web
   * Animation per figure, built when the chart is read (never per frame); it stands still while
   * the tab is hidden and is not built with reduced motion.
   */
  private walkLines() {
    for (const walk of this.walks) walk.cancel();
    this.walks = [];
    if (prefersReducedMotion()) return;
    const lines = this.series.filter((series) => !series.feet && series.line.length > 3);
    let turn = 0;
    for (const seat of this.figures.values()) {
      delete seat.el.dataset.walk;
      if (seat.el.dataset.on !== 'line' || seat.w === 0) continue;
      const own = lines.find((series) => series.key === seat.el.dataset.series);
      if (!own) continue;
      const foot = { x: seat.x + seat.w / 2, y: seat.y + seat.h };
      const path = this.patrol(own, foot, lines, turn++);
      if (path.length < 2) continue;
      // Out and back: the figure faces the way it walks and stands a moment on each point.
      const loop = [...path, ...path.toReversed().slice(1)];
      const stops: { x: number; y: number; at: number; left: boolean }[] = [];
      let travelled = 0;
      loop.forEach((at, index) => {
        const prev = loop[index - 1];
        const next = loop[index + 1];
        if (prev) travelled += Math.hypot(at.x - prev.x, at.y - prev.y);
        const left = (next?.x ?? at.x) - (prev?.x ?? at.x) < 0;
        const y = at.y + (at.hop ? -18 : 0);
        stops.push({ x: at.x, y, at: travelled, left });
        if (at.hold) {
          travelled += at.hold * 28;
          stops.push({ x: at.x, y, at: travelled, left });
        }
      });
      if (travelled < 24) continue;
      const offset = (stop: { at: number }) => Math.min(1, stop.at / travelled);
      const frames: Keyframe[] = stops.map((stop) => ({
        offset: offset(stop),
        translate: `${(stop.x - foot.x).toFixed(1)}px ${(stop.y - foot.y).toFixed(1)}px`,
      }));
      const faces: Keyframe[] = stops.map((stop) => ({
        offset: offset(stop),
        scale: stop.left ? '-1 1' : '1 1',
      }));
      const timing: KeyframeAnimationOptions = {
        duration: (travelled / 28) * 1000,
        delay: turn * 700,
        iterations: Infinity,
        easing: 'linear',
      };
      this.walks.push(seat.el.animate(frames, timing));
      const img = seat.el.querySelector('img');
      if (img) this.walks.push(img.animate(faces, timing));
      seat.el.dataset.walk = 'true';
    }
    if (this.tagNotes.size > 0) {
      this.holdWalks(true);
      this.recheckTags();
    }
  }

  /** The cast was seated again (the chart redrew): a caption it now stands under moves off it,
   * or waits its turn. */
  private recheckTags() {
    const cast = this.castBoxes();
    for (const [tag, box] of this.tagBoxes()) {
      if (!cast.some((other) => touching(box, other))) continue;
      if (!this.placeTag(tag, false)) this.queueTag(tag);
    }
  }

  /** A walk from `from` along `own`, holding on real points and hopping where lines meet. */
  private patrol(
    own: Series,
    from: { x: number; y: number },
    lines: readonly Series[],
    turn: number,
  ): { x: number; y: number; hold?: number; hop?: boolean }[] {
    const nearest = (series: Series, at: { x: number; y: number }) => {
      let best = 0;
      let gap = Infinity;
      series.line.forEach((foot, index) => {
        const distance = Math.hypot(foot.x - at.x, foot.y - at.y);
        if (distance < gap) {
          gap = distance;
          best = index;
        }
      });
      return { index: best, gap };
    };
    const { l, r, t, b } = this.plot;
    const path: { x: number; y: number; hold?: number; hop?: boolean }[] = [];
    let series = own;
    let index = nearest(own, from).index;
    // Walk toward the longer side of the line first.
    let step = index > series.line.length / 2 ? -1 : 1;
    let length = 0;
    let hops = 0;
    let sinceHop = 0;
    let lastHold = -99;
    const budget = Math.min(520, (r - l) * 0.55);
    while (length < budget) {
      const at = series.line[index];
      if (!at) break;
      if (at.x < l + 6 || at.x > r - 6 || at.y < t + 30 || at.y > b + 1) break;
      const prev = path.at(-1);
      if (prev) {
        const leg = Math.hypot(at.x - prev.x, at.y - prev.y);
        length += leg;
        sinceHop += leg;
      }
      const onPoint = series.pts.some((point) => Math.hypot(point.x - at.x, point.y - at.y) < 4);
      const hold = onPoint && index - lastHold > 2 ? 1.2 : undefined;
      if (hold) lastHold = index;
      path.push({ x: at.x, y: at.y, hold });
      // Where another line passes within a few px, every other walker hops across.
      if (hops < 2 && sinceHop > 60 && (turn + hops) % 2 === 0) {
        const current = series;
        const other = lines.find(
          (line) => line !== current && line !== own && nearest(line, at).gap < 4,
        );
        if (other) {
          const meet = nearest(other, at).index;
          series = other;
          index = meet;
          hops++;
          sinceHop = 0;
          step = meet > other.line.length / 2 ? -1 : 1;
          path.push({ x: other.line[meet].x, y: other.line[meet].y, hop: true });
          continue;
        }
      }
      index += step;
    }
    return path;
  }

  /** Runs `node` along `path` (host pixels; the node's bottom centre rides the path). */
  /**
   * Sends `node` along a car's run on `path` (`ms` long, from no delay) never nearer than `gap`
   * behind it, measured along the line (the car keeps an even time per point, so it is slower
   * where points are close-set), and stops it that far short of the end, further if the car's
   * body would still touch it where the line turns. It is out of sight until it sets off, so it
   * never waits on the car's first spot.
   */
  private follow(
    node: HTMLElement,
    path: readonly { x: number; y: number }[],
    ms: number,
    gap: number,
    convoy: string,
    stay = 900,
  ) {
    const arc = [0];
    for (let index = 1; index < path.length; index++) {
      const a = path[index - 1];
      const c = path[index];
      arc.push((arc[index - 1] ?? 0) + (a && c ? Math.hypot(c.x - a.x, c.y - a.y) : 0));
    }
    const total = arc.at(-1) ?? 0;
    const along = (time: number) => {
      if (path.length < 2) return 0;
      const f = (Math.max(0, Math.min(ms, time)) / ms) * (path.length - 1);
      const index = Math.min(path.length - 2, Math.floor(f));
      const from = arc[index] ?? 0;
      return from + ((arc[index + 1] ?? from) - from) * (f - index);
    };
    const pointAt = (distance: number) => {
      let index = 1;
      while (index < path.length - 1 && (arc[index] ?? 0) < distance) index++;
      const a = path[index - 1] ?? path[0] ?? { x: 0, y: 0 };
      const c = path[index] ?? a;
      const from = arc[index - 1] ?? 0;
      const span = (arc[index] ?? from) - from;
      const k = span > 0 ? Math.max(0, Math.min(1, (distance - from) / span)) : 0;
      return { x: a.x + (c.x - a.x) * k, y: a.y + (c.y - a.y) * k };
    };
    const tick = 40;
    const routeFor = (stop: number) => {
      const out: { x: number; y: number }[] = [];
      for (let time = 0; time <= ms; time += tick) {
        const distance = Math.min(stop, along(time));
        out.push(pointAt(distance));
        if (distance >= stop) break;
      }
      if (out.length < 2) out.push(pointAt(stop));
      return out;
    };
    const lead = (time: number) =>
      carBody(path, (Math.max(0, Math.min(ms, time)) / ms) * (path.length - 1));
    // The first start time, for the nearest stop, that keeps the two bodies apart all the way.
    const fit = (stop: number) => {
      const trail = routeFor(stop);
      const run = (trail.length - 1) * tick;
      for (let wait = 160; wait < ms; wait += tick) {
        let ok = true;
        for (let time = wait; time <= Math.max(ms, wait + run) + tick && ok; time += tick / 2) {
          const f =
            (Math.max(0, Math.min(run, time - wait)) / Math.max(1, run)) * (trail.length - 1);
          ok =
            along(time) - along(time - wait) >= gap - 0.5 &&
            carsApart(lead(time), carBody(trail, f));
        }
        if (ok) return { lag: wait, route: trail };
      }
      return null;
    };
    let found: { lag: number; route: { x: number; y: number }[] } | null = null;
    for (let more = 0; more <= 64 && !found; more += 8)
      found = fit(Math.max(0, total - gap - more));
    const lag = found?.lag ?? ms;
    const route = found?.route ?? routeFor(Math.max(0, total - gap));
    const length = (route.length - 1) * tick;
    this.guest(node, lag + length + stay);
    this.drive(node, route, length, lag, convoy);
    if (!prefersReducedMotion())
      this.convoyExtras.set(convoy, [
        ...(this.convoyExtras.get(convoy) ?? []),
        node.animate([{ opacity: 0 }, { opacity: 1 }], {
          duration: 160,
          delay: lag,
          fill: 'backwards',
        }),
      ]);
  }

  private drive(
    node: HTMLElement,
    path: readonly { x: number; y: number }[],
    ms: number,
    delay = 0,
    convoy = `car-${++this.convoys}`,
  ) {
    if (path.length === 0) return;
    const frames = path.map((at, index) => {
      const next = path[Math.min(path.length - 1, index + 1)];
      const prev = path[Math.max(0, index - 1)];
      const angle = (Math.atan2(next.y - prev.y, next.x - prev.x) * 180) / Math.PI;
      const flip = Math.abs(angle) > 90;
      return {
        transform: `translate(${(at.x - 26).toFixed(1)}px, ${(at.y - 24).toFixed(1)}px) rotate(${(flip ? angle - 180 : angle).toFixed(1)}deg) scaleX(${flip ? -1 : 1})`,
      };
    });
    const end = frames.at(-1);
    if (!end) return;
    node.style.transform = end.transform;
    const moving = !prefersReducedMotion() && frames.length > 1;
    const anim = moving
      ? node.animate(frames, { duration: ms, delay, easing: 'linear', fill: 'backwards' })
      : null;
    this.drives.set(node, { path, ms, delay, anim, convoy, held: false });
    // Already behind a caption at the start of its run: it waits for its first frame; one
    // whose first frame is under a caption waits out of sight.
    const drive = this.drives.get(node);
    if (anim && drive && (this.blocked(drive) || this.startsUnder(drive))) {
      anim.pause();
      drive.held = true;
      if (this.startsUnder(drive)) node.style.visibility = 'hidden';
    }
    this.watchMovers();
  }

  /** A car that has not set off yet and whose first frame is under a showing caption. */
  private startsUnder(drive: Drive, open = this.openTags()): boolean {
    if (!drive.anim || this.driveTime(drive) > drive.delay + 1) return false;
    const start = Stage.carBox(this.carAt(drive, 0));
    return open.some(([, box]) => touching(start, box, 0));
  }

  /** Where a car is on its line at a time of its run (ms from its start, delay included). */
  private carAt(drive: Drive, time: number): { x: number; y: number } {
    const { path } = drive;
    const progress = Math.max(0, Math.min(1, (time - drive.delay) / Math.max(1, drive.ms)));
    const f = progress * (path.length - 1);
    const index = Math.min(path.length - 2, Math.floor(f));
    const a = path[Math.max(0, index)];
    const c = path[Math.min(path.length - 1, index + 1)];
    if (!a || !c) return path[0] ?? { x: 0, y: 0 };
    const k = f - Math.max(0, index);
    return { x: a.x + (c.x - a.x) * k, y: a.y + (c.y - a.y) * k };
  }

  private driveTime(drive: Drive): number {
    const time = drive.anim?.currentTime;
    if (!drive.anim || drive.anim.playState === 'finished' || typeof time !== 'number')
      return drive.delay + drive.ms;
    return time;
  }

  private static carBox(at: { x: number; y: number }): Edges {
    return {
      l: at.x - CAR_REACH,
      t: at.y - CAR_REACH,
      r: at.x + CAR_REACH,
      b: at.y + CAR_REACH,
    };
  }

  /**
   * What a caption never covers besides the cast: the wanted meter and radar, the chart's axis
   * titles and a title card (Mission Passed, Busted) showing over the chart.
   */
  private fixedBoxes(): Edges[] {
    const boxes: Edges[] = [];
    for (const node of [this.radar, this.stars])
      if (node.isConnected && node.offsetWidth > 0) boxes.push(this.hostBox(node));
    for (const text of this.svg.querySelectorAll('.x-axis-label, .y-axis-label'))
      boxes.push(this.hostBox(text));
    for (const card of document.querySelectorAll<HTMLElement>('.gta-title-card'))
      if (card.offsetWidth > 0) boxes.push(this.hostBox(card));
    return boxes.filter((box) => box.r - box.l > 1 && box.b - box.t > 1);
  }

  /** The captions showing now, as the boxes a mover keeps clear of. */
  private openTags(): [HTMLElement, Edges][] {
    return this.tagBoxes().filter(([tag]) => tag.style.display !== 'none');
  }

  /** Would this car run into a showing caption within the next moment? */
  private blocked(drive: Drive | undefined, open = this.openTags()): boolean {
    if (!drive?.anim || open.length === 0) return false;
    const now = this.driveTime(drive);
    for (const step of [LOOK_MS / 3, (LOOK_MS * 2) / 3, LOOK_MS]) {
      const ahead = Stage.carBox(this.carAt(drive, now + step));
      if (open.some(([, box]) => touching(ahead, box))) return true;
    }
    return false;
  }

  /** The boxes the moving pieces take now and, with `sweep`, along the rest of their runs. */
  private moverBoxes(sweep: boolean): Edges[] {
    const boxes: Edges[] = [];
    for (const [node, drive] of this.drives) {
      if (!node.isConnected) continue;
      const now = this.driveTime(drive);
      boxes.push(Stage.carBox(this.carAt(drive, now)));
      if (!sweep || !drive.anim || node.dataset.leaving) continue;
      const end = drive.delay + drive.ms;
      for (let time = now + 120; time < end + 120; time += 120)
        boxes.push(Stage.carBox(this.carAt(drive, Math.min(end, time))));
    }
    const heli = this.heliBox();
    if (heli) boxes.push(heli);
    return boxes;
  }

  /** The Buzzard's box where it was last sent (with room for its hover). */
  private heliBox(at = this.heliPos): Edges | null {
    const seat = this.heliSeat;
    if (!seat || !at || this.heli.dataset.off) return null;
    return { l: at.x - 3, t: at.y - 6, r: at.x + seat.w + 3, b: at.y + seat.h + 6 };
  }

  private watchMovers() {
    if (this.guardFrame === undefined && this.layer.isConnected)
      this.guardFrame = requestAnimationFrame(this.guard);
  }

  /**
   * Every frame while a caption shows and something moves: a car about to run into a caption
   * stops short of it (its whole convoy with it) and drives on when the caption has gone; a
   * caption a mover is already under is placed again off it, or waits; the Buzzard holds off
   * the captions.
   */
  private readonly guard = () => {
    this.guardFrame = undefined;
    for (const node of this.drives.keys()) if (!node.isConnected) this.drives.delete(node);
    const open = this.openTags();
    // The chart's tooltip stays on top: a car about to run under it stops short, in sight.
    const walls = this.tooltips().map((tip) => ({
      l: tip.x,
      t: tip.y,
      r: tip.x + tip.w,
      b: tip.y + tip.h,
    }));
    const stop = new Set<string>();
    const under = new Set<HTMLElement>();
    for (const [node, drive] of this.drives) {
      if (node.dataset.leaving) continue;
      if (walls.length > 0 && drive.anim) {
        const now = this.driveTime(drive);
        const inside = walls.some((wall) =>
          touching(Stage.carBox(this.carAt(drive, now)), wall, 0),
        );
        const ahead = [LOOK_MS / 3, (LOOK_MS * 2) / 3, LOOK_MS].some((step) =>
          walls.some((wall) => touching(Stage.carBox(this.carAt(drive, now + step)), wall, 0)),
        );
        if (!inside && ahead) stop.add(drive.convoy);
      }
      // Not yet set off with its first frame under a caption: it waits out of sight.
      if (this.startsUnder(drive, open)) {
        stop.add(drive.convoy);
        node.style.visibility = 'hidden';
        continue;
      }
      node.style.removeProperty('visibility');
      const here = Stage.carBox(this.carAt(drive, this.driveTime(drive)));
      const over = open.filter(([, box]) => touching(here, box, 0));
      for (const [tag] of over) under.add(tag);
      if (over.length === 0 && this.blocked(drive, open)) stop.add(drive.convoy);
    }
    const convoys = new Set([...this.drives.values()].map((drive) => drive.convoy));
    for (const convoy of convoys) {
      const hold = stop.has(convoy);
      const members = [...this.drives.values()].filter((drive) => drive.convoy === convoy);
      const anims = [
        ...members.map((drive) => drive.anim),
        ...(this.convoyExtras.get(convoy) ?? []),
      ].filter((anim): anim is Animation => anim !== null);
      if (hold) {
        for (const anim of anims) if (anim.playState === 'running') anim.pause();
        for (const drive of members) drive.held = true;
      } else if (!hold && members.some((drive) => drive.held)) {
        for (const anim of anims) if (anim.playState === 'paused') anim.play();
        for (const drive of members) drive.held = false;
      }
    }
    // A title card that came up over the chart after a caption: the caption steps off it.
    const cards = [...document.querySelectorAll<HTMLElement>('.gta-title-card')]
      .filter((card) => card.offsetWidth > 0)
      .map((card) => this.hostBox(card));
    for (const [tag, box] of open) if (cards.some((card) => touching(box, card, 0))) under.add(tag);
    for (const tag of under) if (!this.placeTag(tag, false)) this.queueTag(tag);
    for (const convoy of this.convoyExtras.keys())
      if (!convoys.has(convoy)) this.convoyExtras.delete(convoy);
    this.seatHeli();
    if (
      open.length > 0 ||
      [...this.drives.values()].some((drive) => drive.held) ||
      (walls.length > 0 &&
        [...this.drives.values()].some((drive) => drive.anim?.playState === 'running'))
    )
      this.watchMovers();
  };

  /**
   * Sends the Buzzard where it is asked to be, or to the nearest place clear of every showing
   * caption that it can reach without flying through one; if there is none it holds where it
   * is.
   */
  private seatHeli(want = this.heliWant) {
    const seat = this.heliSeat;
    if (!seat || !want) return;
    this.heliWant = want;
    const { l, t, r, b } = this.plot;
    const open = this.openTags().map(([, box]) => box);
    const clear = (at: { x: number; y: number }) => {
      const box = this.heliBox(at);
      return box !== null && !open.some((other) => touching(box, other, 6));
    };
    const from = this.heliPos ?? want;
    const reachable = (at: { x: number; y: number }) => {
      for (let k = 1; k <= 8; k++) {
        const step = {
          x: from.x + ((at.x - from.x) * k) / 8,
          y: from.y + ((at.y - from.y) * k) / 8,
        };
        if (!clear(step)) return false;
      }
      return true;
    };
    let to = want;
    let jump = false;
    if (open.length > 0 && !(clear(want) && reachable(want))) {
      const spots: { x: number; y: number; cost: number }[] = [];
      for (const dx of [0, -48, 48, -96, 96, -144, 144, -192, 192, -260, 260, -340, 340])
        for (const dy of [0, -36, 36, -72, 72, 108, 144]) {
          const x = Math.max(l + 4, Math.min(r - seat.w - 4, want.x + dx));
          const y = Math.max(t + 4, Math.min(b - seat.h - 4, want.y + dy));
          spots.push({ x, y, cost: Math.hypot(x - want.x, (y - want.y) * 1.5) });
        }
      spots.sort((a, c) => a.cost - c.cost);
      const near = spots.find((spot) => clear(spot) && reachable(spot));
      if (near) to = near;
      else if (clear(from)) to = from;
      else {
        const any = spots.find((spot) => clear(spot));
        if (any) {
          to = any;
          jump = true;
        }
      }
    }
    const at = `translate(${to.x.toFixed(1)}px, ${to.y.toFixed(1)}px)`;
    if (at === this.heliAt) return;
    this.heliAt = at;
    this.heliPos = { x: to.x, y: to.y };
    // Out from under a caption it was caught beneath: straight there, not a slow glide across.
    if (jump) this.heli.style.transition = 'none';
    this.heli.style.transform = at;
    if (jump)
      requestAnimationFrame(() => {
        this.heli.style.removeProperty('transition');
      });
  }

  /**
   * Between visits the street is not empty: every so often a getaway car and a cruiser run a
   * real series line on their own. It draws no heat; stars still come only from the visitor.
   */
  patrolCars() {
    const now = performance.now();
    if (prefersReducedMotion() || !this.points || this.series.length === 0) return;
    if (this.lastPatrol === 0) this.lastPatrol = now - 6000;
    if (now - this.lastPatrol < 11_000 || now - this.lastChase < 5000) return;
    this.lastPatrol = now;
    const lines = this.series.filter((series) => !series.feet && series.line.length > 3);
    const series = lines[this.patrols++ % Math.max(1, lines.length)];
    const point = series?.pts[(this.patrols * 7) % Math.max(1, series.pts.length)];
    if (series && point) this.chase(point, true);
  }

  /** A getaway car in the series colour and a cruiser behind it run the hovered series line. */
  private chase(hovered: Pt, quiet = false) {
    const series = this.series.find((entry) => entry.key === hovered.key);
    if (!series || series.line.length < 4) return;
    let nearest = 0;
    let gap = Infinity;
    series.line.forEach((at, index) => {
      const distance = Math.hypot(at.x - hovered.x, at.y - hovered.y);
      if (distance < gap) {
        gap = distance;
        nearest = index;
      }
    });
    // Come in from the side of the marker away from its tooltip (the tooltip takes the side
    // away from the marker's half of the plot), else from whichever end is farther, and pull
    // up short of the marker.
    const head = series.line[0];
    const tail = series.line.at(-1) ?? head;
    const tipRight = hovered.x < (this.plot.l + this.plot.r) / 2;
    const clearStart = tipRight === head.x <= tail.x;
    const room = (start: boolean) => (start ? nearest : series.line.length - 1 - nearest) >= 3;
    let run = clearStart
      ? series.line.slice(0, nearest + 1)
      : series.line.slice(nearest).toReversed();
    if (!room(clearStart)) {
      // The line ends at the marker on the clear side: the cars come in on the line's heading
      // from that side, straight on into the marker.
      const at = series.line[nearest];
      const on = series.line[clearStart ? nearest + 1 : nearest - 1] ?? at;
      const span = Math.hypot(at.x - on.x, at.y - on.y);
      const { l, t, r, b } = this.plot;
      let reach = 180;
      const from = (k: number) => ({
        x: at.x + ((at.x - on.x) / Math.max(1, span)) * k,
        y: at.y + ((at.y - on.y) / Math.max(1, span)) * k,
      });
      const inside = (p: { x: number; y: number }) =>
        p.x > l + 8 && p.x < r - 8 && p.y > t + 8 && p.y < b - 4;
      while (reach > 90 && !inside(from(reach))) reach -= 15;
      if (span > 0 && inside(from(reach)))
        run = Array.from({ length: 10 }, (_, index) => from(reach * (1 - index / 9)));
      else if (room(!clearStart))
        run = clearStart
          ? series.line.slice(nearest).toReversed()
          : series.line.slice(0, nearest + 1);
    }
    const short = (px: number) => {
      const cut = [...run];
      let trimmed = 0;
      while (cut.length > 2 && trimmed < px) {
        const a = cut.at(-1);
        const c = cut.at(-2);
        if (!a || !c) break;
        trimmed += Math.hypot(a.x - c.x, a.y - c.y);
        cut.pop();
      }
      return cut;
    };
    const ms = Math.min(2200, Math.max(900, run.length * 26));
    const convoy = `chase-${++this.convoys}`;
    const cruiser = car('gta-cast-cruiser', 'cruiser', '#f4f4f4', true);
    if (getGtaState().wanted < 3) {
      // The cruiser follows the getaway car a car length and a gap behind it.
      const getaway = car('gta-cast-getaway', 'getaway', series.color, false);
      const route = short(26);
      this.guest(getaway, ms + 3000);
      this.drive(getaway, route, ms, 0, convoy);
      this.follow(cruiser, route, ms, CAR_W + 8, convoy, 3000);
    } else {
      this.guest(cruiser, ms + 3000);
      this.drive(cruiser, short(64), ms, 160, convoy);
    }
    if (quiet) return;
    this.callbacks.onChase?.(this.heat(hovered));
  }

  /**
   * The heat a run draws is how much of the board it beats on y, by the stock chart's goals.
   * Above the median, one star, the very top four. Without goals no run is ranked: level 0.
   */
  private heat(hovered: Pt): { level: number; pct: number; series: string } {
    const series = seriesName(hovered.key, hovered.datum);
    const goals = this.goals;
    const run = (hovered.datum as { y?: unknown } | undefined)?.y;
    if (!goals || typeof run !== 'number') return { level: 0, pct: 0, series };
    const board = this.pts.flatMap((point) => {
      const y = (point.datum as { y?: unknown } | undefined)?.y;
      return typeof y === 'number' && Number.isFinite(y) ? [{ y }] : [];
    });
    return { ...heatOf({ y: run }, board, goals), series };
  }

  // ---------------------------------------------------------------- pin: the GPS route
  private readonly onClick = (event: MouseEvent) => {
    if (!this.points || !(event.target instanceof Element) || !event.target.closest(CHART)) return;
    // The chart's own panel paints first; the route, the crew and the chase follow it.
    const { clientX, clientY } = event;
    // Whatever the click does (a new pin, the same one again, or none), the last pin's crew and
    // boards start to leave with it; only the next pin's are drawn later.
    this.endPinStage();
    afterPanel(() => this.pinAt(clientX, clientY));
  };

  private pinAt(clientX: number, clientY: number) {
    if (!this.points || !this.host.isConnected) return;
    // The chart pins the point under the click; the nearest marker within reach is that point.
    const box = this.host.getBoundingClientRect();
    const x = clientX - box.left;
    const y = clientY - box.top;
    let hit: Pt | null = null;
    let reach = 22;
    for (const point of this.pts) {
      const distance = Math.hypot(point.x - x, point.y - y);
      if (distance < reach) {
        reach = distance;
        hit = point;
      }
    }
    const same =
      hit &&
      this.pinned &&
      Math.abs(hit.x - this.pinned.x) < 2 &&
      Math.abs(hit.y - this.pinned.y) < 2;
    if (!hit || same) {
      this.pinned = null;
      this.pinnedAt = null;
      this.endPinStage();
      this.route.replaceChildren();
      this.drawRadar();
      return;
    }
    this.pin(hit);
    // A tap is a phone's hover: the chase runs the tapped line too.
    const now = performance.now();
    if (now - this.lastChase >= 2400) {
      this.lastChase = now;
      this.chase(hit);
    }
  }

  private ticks(): { xs: number[]; ys: number[] } {
    const box = this.host.getBoundingClientRect();
    const xs: number[] = [];
    const ys: number[] = [];
    for (const tick of this.svg.querySelectorAll('g.tick')) {
      const rect = tick.getBoundingClientRect();
      if (rect.width === 0 && rect.height === 0) continue;
      const text = tick.querySelector('text')?.getBoundingClientRect();
      if (!text) continue;
      const cx = text.left + text.width / 2 - box.left;
      const cy = text.top + text.height / 2 - box.top;
      if (cy > this.plot.b && cx >= this.plot.l - 2 && cx <= this.plot.r + 2) xs.push(cx);
      else if (cx < this.plot.l && cy >= this.plot.t - 2 && cy <= this.plot.b + 2) ys.push(cy);
    }
    return { xs, ys };
  }

  private pin(point: Pt, quiet = false) {
    if (!quiet) this.dock?.pinned(point.key, point.color, point.datum);
    const { l, b } = this.plot;
    const { xs, ys } = this.ticks();
    // From an axis, up (or along) the grid line of a tick before the point, then one turn
    // onto the point's own row or column: a street route, not a straight ruler. Both ways in are tried, each from a street at least a quarter of the plot away where
    // there is one, and the longer drive wins: a route that reads as a route even for a
    // point close to an axis.
    const along = Math.max(18, (this.plot.r - l) / 4);
    const up = Math.max(18, (b - this.plot.t) / 4);
    const column =
      xs.filter((x) => x < point.x - along).toSorted((a, c) => c - a)[0] ??
      xs.filter((x) => x < point.x - 18).toSorted((a, c) => a - c)[0] ??
      l;
    const row =
      ys.filter((y) => y > point.y + up).toSorted((a, c) => a - c)[0] ??
      ys.filter((y) => y > point.y + 18).toSorted((a, c) => c - a)[0] ??
      b;
    const fromBelow = [
      { x: column, y: b },
      { x: column, y: point.y },
      { x: point.x - 13, y: point.y },
    ];
    const fromLeft = [
      { x: l, y: row },
      { x: point.x, y: row },
      { x: point.x, y: point.y + 13 },
    ];
    // A point in a corner gets its drive from the far side: down a column right of it from
    // the plot's top, or along a row above it from the plot's right edge.
    const { r: right, t: top } = this.plot;
    const columnRight =
      xs.filter((x) => x > point.x + along).toSorted((a, c) => a - c)[0] ??
      xs.filter((x) => x > point.x + 18).toSorted((a, c) => c - a)[0] ??
      right;
    const rowAbove =
      ys.filter((y) => y < point.y - up).toSorted((a, c) => c - a)[0] ??
      ys.filter((y) => y < point.y - 18).toSorted((a, c) => a - c)[0] ??
      top;
    const fromAbove = [
      { x: columnRight, y: top },
      { x: columnRight, y: point.y },
      { x: point.x + 13, y: point.y },
    ];
    const fromRight = [
      { x: right, y: rowAbove },
      { x: point.x, y: rowAbove },
      { x: point.x, y: point.y - 13 },
    ];
    // The usual ways in first; the far side only when they are too short to read as a drive.
    const readable = Math.min(140, Math.max(90, (right - l + b - top) / 5));
    const near = routeLength(fromBelow) >= routeLength(fromLeft) ? fromBelow : fromLeft;
    const far = routeLength(fromAbove) >= routeLength(fromRight) ? fromAbove : fromRight;
    const path =
      routeLength(near) >= readable || routeLength(near) >= routeLength(far) ? near : far;
    this.pinned = point;
    const home = this.series.find((series) => series.key === point.key);
    this.pinnedAt = home ? { key: point.key, index: home.pts.indexOf(point) } : null;
    const d = `M${path.map((at) => `${at.x.toFixed(1)} ${at.y.toFixed(1)}`).join('L')}`;
    // The route and the destination ring are drawn under a mask that leaves every series
    // label clear: the ring keeps its size and the label its words.
    const size = this.host.getBoundingClientRect();
    const mask = svgEl('mask', {
      id: this.maskId,
      maskUnits: 'userSpaceOnUse',
      x: '0',
      y: '0',
      width: size.width.toFixed(0),
      height: size.height.toFixed(0),
    });
    mask.append(
      svgEl('rect', {
        x: '0',
        y: '0',
        width: size.width.toFixed(0),
        height: size.height.toFixed(0),
        fill: '#fff',
      }),
      ...this.labels.map((label) =>
        svgEl('rect', {
          x: (label.x - 3).toFixed(1),
          y: (label.y - 3).toFixed(1),
          width: (label.w + 6).toFixed(1),
          height: (label.h + 6).toFixed(1),
          fill: '#000',
        }),
      ),
    );
    const drawn = svgEl('g', { mask: `url(#${this.maskId})` });
    drawn.append(
      svgEl('path', { d, class: 'gta-cast-route-glow' }),
      svgEl('path', { d, class: 'gta-cast-route-core' }),
      svgEl('circle', {
        cx: point.x.toFixed(1),
        cy: point.y.toFixed(1),
        r: '13',
        class: 'gta-cast-route-end',
      }),
      svgEl('path', {
        d: `M${path[0].x - 5} ${path[0].y + 1}l5 -8 5 8z`,
        class: 'gta-cast-route-start',
      }),
    );
    const defs = svgEl('defs', {});
    defs.append(mask);
    this.route.replaceChildren(defs, drawn);
    // Franklin's car drives it. Dense enough steps that the turn reads as a turn.
    const dense: { x: number; y: number }[] = [];
    for (let index = 0; index < path.length - 1; index++) {
      const from = path[index];
      const to = path[index + 1];
      const steps = Math.max(1, Math.round(Math.hypot(to.x - from.x, to.y - from.y) / 10));
      for (let step = 0; step < steps; step++) {
        dense.push({
          x: from.x + ((to.x - from.x) * step) / steps,
          y: from.y + ((to.y - from.y) * step) / steps,
        });
      }
    }
    if (!quiet) {
      const ride = car('gta-cast-ride', 'franklin-car', '#2e9d4e', false);
      this.guest(ride, 3200);
      this.drive(ride, dense, Math.min(1800, Math.max(700, dense.length * 28)));
      const franklin = this.figures.get('franklin');
      if (franklin) this.flag('act', 1400, franklin.el);
    }
    this.drawRadar();
    const svg = this.radar.querySelector('svg');
    if (svg) {
      const { t, r } = this.plot;
      const nx = (x: number) => (8 + ((x - l) / (r - l)) * 84).toFixed(1);
      const ny = (y: number) => (8 + ((y - t) / (b - t)) * 84).toFixed(1);
      svg.append(
        svgEl('path', {
          d: `M${path.map((at) => `${nx(at.x)} ${ny(at.y)}`).join('L')}`,
          class: 'gta-cast-radar-route',
        }),
      );
    }
    // A tap has no hover to follow, so Chop runs to the pinned point instead.
    if (!quiet && !window.matchMedia('(hover: hover)').matches) this.fetch(point.x);
    if (facts && !quiet) {
      const read = readPin(
        this.svg,
        point.key,
        point.datum,
        this.callbacks.strings?.().dock.runConc ?? 'conc {n}',
      );
      this.callbacks.onPin?.(facts, seriesName(point.key, point.datum), read);
      if (read) this.pinStage(point, read);
    }
  }

  /**
   * What the theme's people do on the plot at a pinned run, each beside the point its numbers
   * come from: a run another real run beats on both axes goes down Wasted where it stands,
   * Tonya's tow truck hauls it to the nearest run that beats it with the slip beside that run,
   * and Lamar turns up beside the pin with words for Franklin. A run nothing beats gets
   * Michael with Lazlow's board (p99 over median, the tail drawn over the point) and, when the
   * panel calls its power not validated, Trevor with Maude's docket under it.
   */
  private pinStage(point: Pt, read: PinRead) {
    this.endPinStage();
    const strings = this.callbacks.strings?.();
    if (!strings) return;
    const t = strings.cast;
    const tow = read.tow;
    if (tow) {
      const to = this.pts.find((other) => other.datum === tow.datum);
      this.later(() => {
        if (this.pinned !== point) return;
        const stamp = el('div', 'gta-cast-wasted');
        stamp.dataset.chartCast = 'pin-wasted';
        stamp.dataset.pinCrew = '';
        const word = el('b', 'gta-cast-wasted-word');
        word.textContent = strings.street.wastedWord;
        stamp.append(word);
        stamp.style.transform = `translate(${point.x.toFixed(1)}px, ${(point.y - 26).toFixed(1)}px)`;
        this.guest(stamp, 2200);
        if (!to) return;
        // The tow truck backs onto the pinned run and hauls it to the run that beats it.
        const truck = car('gta-cast-tow', 'tow-truck', '#f2c84b', false);
        truck.append(el('i', 'gta-cast-tow-hook'));
        truck.dataset.pinCrew = '';
        this.guest(truck, 4600);
        this.drive(truck, [point, to], 1500, 300);
        const slip = this.caption(
          'tow-slip',
          `${t.towTitle}: ${fill(t.towBody, { run: tow.run, dx: tow.dx, dy: tow.dy, x: tow.x, y: tow.y, tow: tow.run })}`,
          to,
          [to.y + 12, to.y - 70],
          'gold',
          4600,
          [truck, stamp],
        );
        // The slip comes up when the truck has arrived, its leader line with it.
        slip.style.setProperty('animation-delay', '1500ms');
        this.tagNotes.get(slip)?.leader?.style.setProperty('animation-delay', '1500ms');
      }, 500);
      // Lamar calls once the tow slip has had its time and gone, not a moment after it: there
      // is room for one caption at a time on the plot.
      this.later(() => {
        if (this.pinned !== point) return;
        const line = t.lamarPin[this.pinRoast++ % t.lamarPin.length];
        const at = this.stand('lamar', point, 3200);
        this.caption(
          'lamar-pin',
          `${t.lamar}: ${fill(line, { run: read.run, tow: tow.run })}`,
          point,
          [at.y + at.h + 6, at.y - 80],
          'blue',
          3200,
          [at.node],
        );
      }, 6000);
      return;
    }
    const lazlow = read.lazlow;
    if (lazlow)
      this.cameoLater(
        () => {
          if (this.pinned !== point) return;
          // The tail over the point: the median at the dot, the p99 that many times higher.
          const tail = el('div', 'gta-cast-tail');
          tail.dataset.chartCast = 'lazlow-tail';
          tail.dataset.pinCrew = '';
          const tall = Math.min(90, Math.max(18, 22 * Number(lazlow.ratio)));
          tail.style.height = `${tall.toFixed(0)}px`;
          tail.style.transform = `translate(${(point.x - 1).toFixed(1)}px, ${(point.y - tall).toFixed(1)}px)`;
          this.guest(tail, 3400);
          const at = this.stand('michael', point, 3400);
          this.callbacks.onCue?.('lazlow');
          this.caption(
            'lazlow-board',
            `${t.lazlowTitle}: ${fill(t.lazlowBody, { run: read.run, ...lazlow })}`,
            point,
            [at.y - 58, at.y + at.h + 6],
            'gold',
            3400,
            [tail, at.node],
          );
        },
        1400,
        3400,
      );
    const maude = read.maude;
    if (maude)
      this.cameoLater(
        () => {
          if (this.pinned !== point) return;
          const at = this.stand('trevor', point, 3200, true);
          this.caption(
            'maude-docket',
            `${t.maudeTitle}: ${fill(t.maudeBody, { run: read.run, ...maude })}`,
            point,
            [at.y + at.h + 6, at.y - 70],
            'red',
            3200,
            [at.node],
          );
        },
        4900,
        3200,
      );
    // Lester's planning board: the frontier jobs either side of a pinned run on the frontier,
    // after Lazlow's board and Maude's docket have had their turn.
    const board = this.lesterBoard(point, read);
    if (board)
      this.cameoLater(
        () => {
          if (this.pinned !== point) return;
          const text = joinBoard(t.lesterTitle, board);
          const at = this.stand(
            'lester',
            point,
            LESTER_MS,
            false,
            this.measureTag(text, 'lester-board', this.small),
          );
          this.callbacks.onCue?.('lester');
          // With no room on a phone's plot for the whole board, it keeps to two lines and the
          // whole sentence is posted to the notification feed; it is still read out in full.
          const lines = this.small && (at.room?.lines ?? !at.room);
          const tag = this.caption(
            'lester-board',
            text,
            point,
            [at.y - 70, at.y + at.h + 6],
            'gold',
            LESTER_MS,
            [at.node],
            at.room,
            lines,
          );
          if (lines) {
            tag.setAttribute('aria-label', text);
            if (tag.scrollHeight > tag.clientHeight + 1)
              emitGtaEffect({ type: 'feed', title: t.lesterTitle, body: board, tone: 'info' });
          }
        },
        lazlow ? (maude ? 8300 : 4900) : 1400,
        LESTER_MS,
      );
  }

  /** The box a caption with this text takes at the width it is first tried at. */
  private measureTag(text: string, id: string, clamp = false): BoardSize[] {
    const probe = el('p', 'gta-cast-tag');
    probe.textContent = text;
    // Dressed as the caption will be: a board's own border and padding make it larger.
    probe.dataset.chartCast = id;
    probe.dataset.tone = 'gold';
    probe.style.visibility = 'hidden';
    probe.style.animation = 'none';
    this.layer.append(probe);
    // At each width its placement tries, the widest first.
    const room = this.plot.r - this.plot.l - 8;
    const widths = [260, 200, 160, ...(this.small ? [148] : []), 130].map((width) =>
      Math.min(width, room),
    );
    const sizes: BoardSize[] = [...new Set(widths)].map((width) => {
      probe.style.maxWidth = `${width}px`;
      return { w: probe.offsetWidth, h: probe.offsetHeight };
    });
    // Last, on a phone's crowded plot: two lines, the whole sentence going to the feed.
    if (clamp) {
      probe.style.maxWidth = `${widths.at(-3) ?? widths[0]}px`;
      probe.dataset.lines = '2';
      sizes.push({ w: probe.offsetWidth, h: probe.offsetHeight, lines: true });
    }
    probe.remove();
    return sizes;
  }

  /** A pinned run's board after `ms`; while the five-star pursuit is on the plot it waits until
   * the getaway car has stopped, so no board holds the convoy up on its run. */
  private cameoLater(fn: () => void, ms: number, stay: number) {
    const pinned = this.pinned;
    const go = () => {
      const run = this.pursuing;
      if (!run) {
        // One board at a time: a later one waits for the one before it to have had its time
        // and gone, however late the chase made that one.
        let free = this.cameoFree;
        for (const [tag, note] of this.tagNotes)
          if (tag.dataset.pinCrew !== undefined && !tag.dataset.leaving && !note.queued)
            free = Math.max(free, (note.until ?? 0) + 450);
        const wait = free - performance.now();
        if (wait > 0) {
          this.later(go, wait);
          return;
        }
        fn();
        if (this.pinned === pinned) this.cameoFree = performance.now() + stay + 450;
        return;
      }
      void run.then(() => {
        if (this.layer.isConnected) this.later(go, 200);
      });
    };
    this.later(go, ms);
  }

  /** The words on Lester's board for a pinned run on the frontier, from the frontier points
   * either side of it on screen; null when the run is not on the frontier. */
  private lesterBoard(point: Pt, read: PinRead): string | null {
    const t = this.callbacks.strings?.().cast;
    const frontier = chartFrontier(this.svg);
    if (!t || !frontier || !point.datum) return null;
    const at = frontier.points.findIndex((p) => p.datum === point.datum);
    if (at === -1) return null;
    const self = point.datum as Record<string, unknown>;
    const titles = axisTitles(this.svg);
    const concWord = this.callbacks.strings?.().dock.runConc ?? 'conc {n}';
    const job = (side: string, other: (typeof frontier.points)[number] | undefined) => {
      const d = other?.datum as Record<string, unknown> | undefined;
      const [px, py, ox, oy] = [self.x, self.y, d?.x, d?.y];
      if (
        !other ||
        !d ||
        typeof px !== 'number' ||
        typeof py !== 'number' ||
        typeof ox !== 'number' ||
        typeof oy !== 'number'
      )
        return fill(t.lesterNone, { side });
      // On a phone's plot the board names the series and the axes by their units, so it fits.
      return fill(this.small ? t.lesterJobSmall : t.lesterJob, {
        side,
        job: this.small ? seriesName(other.key, d) : runName(other.key, d, concWord),
        dx: pct(px, ox),
        dy: pct(py, oy),
        x: axisLabelUnit(titles.x || 'x'),
        y: axisLabelUnit(titles.y || 'y'),
      });
    };
    return fill(this.small ? t.lesterBodySmall : t.lesterBody, {
      run: read.run,
      x: axisLabelUnit(titles.x || 'x'),
      y: axisLabelUnit(titles.y || 'y'),
      left: job(t.lesterLeft, frontier.points[at - 1]),
      right: job(t.lesterRight, frontier.points[at + 1]),
    });
  }

  /**
   * One of the cast beside a point on the plot, on the side with room and off any caption or
   * resting figure already there; where it stands. Lamar comes as an incoming call: his face in
   * a phone frame with his name over it, a pose the resting cast never has, sized to read on a
   * phone and kept wholly inside the plot.
   */
  private stand(
    who: Cameo,
    at: { x: number; y: number },
    ms: number,
    low = false,
    board?: BoardSize[],
  ) {
    const call = who === 'lamar';
    const guest = (Object.values(CONTROL_GUEST) as Cameo[]).includes(who);
    const known =
      who === 'lester' || who === 'ron' || guest ? undefined : this.figures.get(who as Figure);
    const base = reads(who, Math.round(known && known.h > 0 ? known.h : 56));
    // Lester and Ron come on alone with a board to read: tall enough to be at least 48 px across.
    // On a phone's plot Lester comes as a head-and-shoulders bust (48 x 64, the top of the same
    // cut-out), so his board fits beside him on a crowded plot.
    const bust = who === 'lester' && this.small;
    const h = call
      ? 92
      : guest
        ? this.small
          ? MOMENT_SMALL
          : MOMENT_TALL
        : bust
          ? 64
          : who === 'lester' || who === 'ron'
            ? // A pixel over the 48, so the plot's sub-pixel scale never takes him under it.
              Math.max(base, Math.ceil(49 / RATIO[who]))
            : base;
    const w = call ? 62 : bust ? 48 : Math.round(h * RATIO[who]);
    const node = el(
      'div',
      `gta-cast-fig gta-cast-rampage gta-cast-cameo${call ? ' gta-cast-call' : ''}`,
    );
    node.dataset.who = who;
    node.dataset.chartCast = `cameo-${who}`;
    node.dataset.pinCrew = '';
    if (bust) node.dataset.bust = 'true';
    const img = document.createElement('img');
    img.src = call ? `${ART}lamar-face.webp` : `${ART}cast-${who}.webp`;
    img.alt = '';
    img.decoding = 'async';
    img.draggable = false;
    if (call) {
      const name = el('b', 'gta-cast-call-name');
      name.textContent = this.callbacks.strings?.().cast.lamar ?? 'Lamar';
      node.append(el('i', 'gta-cast-call-ring'), img, name);
    } else node.append(img);
    node.style.width = `${w}px`;
    node.style.height = `${h}px`;
    const { l, r, t, b } = this.plot;
    const fit = (x: number, y: number): Edges => {
      const left = Math.max(l, Math.min(r - w, x));
      const top = Math.max(t, Math.min(b - h, y));
      return { l: left, t: top, r: left + w, b: top + h };
    };
    const up = low ? at.y + 10 : at.y - h + 8;
    const down = low ? at.y - h + 8 : at.y + 10;
    const spots = [
      fit(at.x + 14, up),
      fit(at.x - 14 - w, up),
      fit(at.x + 14, down),
      fit(at.x - 14 - w, down),
    ];
    // Further out, a step at a time, when the pinned run's own pieces (the tow truck, the
    // Wasted stamp) or a car still driving take the places beside the point.
    for (let step = 24; step <= 144; step += 24)
      for (const y of [up, down])
        spots.push(fit(at.x + 14 + step, y), fit(at.x - 14 - w - step, y));
    // A caption due to leave within half a second is not in the way: the board waits for it.
    const soon = performance.now() + 500;
    const held = [
      ...this.tagBoxes()
        .filter(([tag]) => (this.tagNotes.get(tag)?.until ?? Infinity) > soon)
        .map(([, box]) => box),
      ...this.castBoxes(),
      ...this.pieceBoxes([], true),
      ...this.moverBoxes(true),
    ];
    // A figure with a board keeps off the chart's own line labels too, where its board still
    // fits beside it; on a plot with no such place its board comes first.
    const labels = board ? this.lineLabelEdges() : [];
    let taken = [...held, ...labels];
    const clear = (box: Edges) => !taken.some((other) => touching(box, other));
    // A cut-out that brings a board stands where the board fits too (beside it above or below
    // first, else anywhere its placement would look, clear of the pinned point and its tooltip
    // target); on a crowded plot that may be at the top or the bottom edge.
    const dot = { l: at.x - 8, t: at.y - 8, r: at.x + 8, b: at.y + 8 };
    // The board also keeps off the radar, the stars, the axis titles and a title card.
    const fixed = board ? this.fixedBoxes() : [];
    const rooms = new Map<Edges, { x: number; y: number; lines?: boolean }>();
    // The whole board first; kept to two lines only where it fits nowhere whole.
    let twoLines = false;
    const roomy = (box: Edges) => {
      if (!board) return true;
      if (touching(box, dot, 0)) return false;
      return board
        .filter((size) => (size.lines ?? false) === twoLines)
        .some((size) => {
          const bw = Math.min(size.w, r - l - 8);
          const xs = [box.l, box.r - bw, at.x - bw / 2];
          for (let x = l + 4; x < r - bw; x += 12) xs.push(x);
          for (const [index, x] of xs.entries())
            xs[index] = Math.max(l + 4, Math.min(r - bw - 4, x));
          const ys = [box.t - 6 - size.h, box.b + 6];
          // Elsewhere on the plot, as the board's own placement looks, when not beside the figure.
          for (let y = t + 4; y <= b - 4 - size.h; y += 6) ys.push(y);
          return xs.some((x) =>
            ys.some((y) => {
              const room = { l: x, t: y, r: x + bw, b: y + size.h };
              const fits =
                y >= t + 4 &&
                room.b <= b - 4 &&
                clear(room) &&
                !fixed.some((other) => touching(room, other)) &&
                !touching(room, box) &&
                !touching(room, dot, 0);
              if (fits) rooms.set(box, { x, y, lines: size.lines });
              return fits;
            }),
          );
        });
    };
    if (board)
      for (const y of [t, b - h])
        for (let step = 0; step <= 144; step += 24)
          spots.push(fit(at.x + 14 + step, y), fit(at.x - 14 - w - step, y));
    // A crowded corner may leave no room near the point: a figure with a board then stands
    // wherever on the plot it and its board are clear, the nearest such place first.
    const wide: Edges[] = [];
    if (board)
      for (let y = t; y <= b - h; y += 24)
        for (let x = l; x <= r - w; x += 24) wide.push(fit(x, y));
    const near = (box: Edges) => Math.hypot(box.l - at.x, box.t - at.y);
    wide.sort((one, two) => near(one) - near(two));
    // A figure with a board stands by the pinned run: its middle within 120 px of the point. A
    // control moment's figure, taller, may stand up to twice as far where the labels crowd it.
    const close = (box: Edges) =>
      Math.hypot((box.l + box.r) / 2 - at.x, (box.t + box.b) / 2 - at.y) <= (guest ? 240 : 120);
    // `boardOver`: the figure itself still keeps off the line labels, and only its board may
    // rest on one, where nothing else leaves the board room near the point.
    const room = (lines: boolean, offLabels: boolean, boardOver = false) => {
      twoLines = lines;
      if (!offLabels) taken = held;
      const fits = (box: Edges) => {
        if (!close(box) || !clear(box)) return false;
        if (!boardOver) return roomy(box);
        taken = held;
        const ok = roomy(box);
        taken = [...held, ...labels];
        return ok;
      };
      const found = spots.find(fits) ?? wide.find(fits);
      taken = [...held, ...labels];
      return found;
    };
    // Ron reads the window from the left foot of the x axis, wherever the plot has things.
    const spot =
      (who === 'ron' ? fit(l + 2, b - h) : undefined) ??
      (board ? room(false, true) : undefined) ??
      (board && labels.length > 0 ? room(false, true, true) : undefined) ??
      (board?.some((size) => size.lines) ? room(true, true) : undefined) ??
      (board?.some((size) => size.lines) && labels.length > 0
        ? room(true, true, true)
        : undefined) ??
      (board && labels.length > 0 ? room(false, false) : undefined) ??
      (board?.some((size) => size.lines) ? room(true, true) : undefined) ??
      (board?.some((size) => size.lines) && labels.length > 0 ? room(true, false) : undefined) ??
      (board ? spots.find((box) => close(box) && clear(box)) : undefined) ??
      (board ? wide.find((box) => close(box) && clear(box)) : undefined) ??
      (board ? spots.find(close) : undefined) ??
      spots.find(clear) ??
      wide.find(clear) ??
      spots[0];
    node.style.transform = `translate(${spot.l.toFixed(1)}px, ${spot.t.toFixed(1)}px)`;
    this.guest(node, ms);
    return { x: spot.l, y: spot.t, w, h, node, room: rooms.get(spot) };
  }

  // ---------------------------------------------------------------- captions on the plot
  /** A host-pixel box of something drawn on the plot. */
  private hostBox(node: Element): Edges {
    const host = this.host.getBoundingClientRect();
    const rect = node.getBoundingClientRect();
    return {
      l: rect.left - host.left,
      t: rect.top - host.top,
      r: rect.right - host.left,
      b: rect.bottom - host.top,
    };
  }

  /** Where a guest comes to rest (a car at the end of its drive, a caption where it was put),
   * read from the translate it was given rather than from a frame of its entrance. */
  private restBox(node: HTMLElement): Edges {
    if (node.classList.contains('gta-cast-wasted') && node.firstElementChild)
      return this.hostBox(node.firstElementChild);
    const move = /translate\(\s*(?<x>-?[\d.]+)px,\s*(?<y>-?[\d.]+)px\)/u.exec(node.style.transform);
    if (!move?.groups) return this.hostBox(node);
    const x = Number(move.groups.x);
    const y = Number(move.groups.y);
    // A car turns about its centre on a slope: its box is padded for the turn and the hook.
    const pad = node.classList.contains('gta-cast-car')
      ? Math.ceil(
          (Math.hypot(node.offsetWidth, node.offsetHeight) -
            Math.min(node.offsetWidth, node.offsetHeight)) /
            2,
        ) + 9
      : 0;
    return {
      l: x - pad,
      t: y - pad,
      r: x + node.offsetWidth + pad,
      b: y + node.offsetHeight + pad,
    };
  }

  /** The resting cast where it stands now (the walks hold still while a caption is up). */
  private castBoxes(): Edges[] {
    return [...this.figures.values()]
      .filter((seat) => seat.w > 0 && seat.el.isConnected)
      .map((seat) => this.hostBox(seat.el));
  }

  /** The captions now showing, with their boxes. */
  private tagBoxes(except?: HTMLElement, leaving = false): [HTMLElement, Edges][] {
    return [...this.tagNotes]
      .filter(([tag, note]) => tag !== except && !note.queued && (leaving || !tag.dataset.leaving))
      .map(([tag]) => [tag, this.restBox(tag)]);
  }

  /** The other moments' set pieces still on the plot: those of the pinned run (and
   * Franklin's car at its point) are never covered; passing street traffic only when there is
   * room. */
  private pieceBoxes(own: readonly HTMLElement[], held: boolean): Edges[] {
    return [...this.guests]
      .filter(
        (node) =>
          !node.dataset.leaving &&
          !own.includes(node) &&
          !this.tagNotes.has(node) &&
          node.matches(
            '.gta-cast-fig, .gta-cast-car, .gta-cast-wasted, .gta-cast-tail, .gta-cast-spray',
          ) &&
          (node.dataset.pinCrew !== undefined || node.classList.contains('gta-cast-ride')) === held,
      )
      .map((node) => this.restBox(node));
  }

  /**
   * The one placement routine for every caption on the plot. Positions are tried nearest first
   * to the asked one; any that touches the moment's own set piece, a resting figure, another
   * caption or a set piece of the pinned run is rejected, and passing street traffic is kept
   * clear when there is room. When
   * only another caption is in the way, the newer one shows and the older waits its turn. A
   * caption that had to move gets a leader line back to its point. Returns false when nowhere
   * is free.
   */
  private placeTag(tag: HTMLElement, bump: boolean): boolean {
    const note = this.tagNotes.get(tag);
    if (!note) return false;
    // While the lost card or the scope holds the plot, a caption waits its turn.
    if (this.layer.dataset.lost || this.scope.dataset.on) {
      tag.style.display = 'none';
      return false;
    }
    // So does one while a street scene is on the chart: one caption at a time. It keeps its own
    // time on the plot for when the scene has gone.
    if (document.querySelector(STREET_SCENE)) {
      tag.style.display = 'none';
      if (note.queued) note.expires = Math.max(note.expires ?? 0, performance.now() + 1600);
      return false;
    }
    // One caption on the plot at a time. One on its way out holds the plot until it has gone; a
    // newer one asks the one showing to wait its turn, and a waiting one keeps waiting.
    const up = [...this.tagNotes].filter(
      ([other, n]) => other !== tag && other.isConnected && !n.queued,
    );
    // A caption already up is only being moved.
    const resident = !note.queued && note.until !== undefined && !tag.dataset.leaving;
    if (!resident && (up.some(([other]) => other.dataset.leaving) || (!bump && up.length > 0))) {
      tag.style.display = 'none';
      return false;
    }
    if (bump && !resident) for (const [other] of up) this.queueTag(other);
    tag.style.removeProperty('display');
    const { l, r, t, b } = this.plot;
    const { anchor } = note;
    // The caption's own width first; on a small plot, narrower and taller ones that fit
    // between the figures.
    const room = r - l - 8;
    const widths = [
      ...new Set(
        [260, 200, 160, ...(this.small ? [148] : []), 130].map((width) => Math.min(width, room)),
      ),
    ];
    const sizes = widths.map((width) => {
      tag.style.maxWidth = `${width}px`;
      const w = tag.offsetWidth;
      const h = tag.offsetHeight;
      const clampX = (x: number) => Math.max(l + 4, Math.min(r - w - 4, x));
      const clampY = (y: number) => Math.max(t + 4, Math.min(b - h - 4, y));
      const x0 = clampX(anchor.x - w / 2);
      const y0 = clampY(note.prefer[0] ?? anchor.y + 12);
      const xs = new Set([
        x0,
        clampX(anchor.x + 16),
        clampX(anchor.x - 16 - w),
        l + 4,
        clampX(r - w - 4),
        ...(note.room ? [clampX(note.room.x)] : []),
      ]);
      for (let step = 24; step < r - l; step += 24) {
        xs.add(clampX(x0 - step));
        xs.add(clampX(x0 + step));
      }
      const ys = new Set([
        ...note.prefer.map(clampY),
        clampY(anchor.y + 14),
        clampY(anchor.y - h - 14),
        ...(note.room ? [clampY(note.room.y)] : []),
      ]);
      for (let step = 6; step < b - t; step += 6) {
        ys.add(clampY(y0 - step));
        ys.add(clampY(y0 + step));
      }
      const preferred = new Set(note.prefer.map(clampY));
      const spots: (Edges & { cost: number })[] = [];
      for (const x of xs)
        for (const y of ys) {
          const lift = preferred.has(y) && x === x0 ? 0 : Math.hypot(x - x0, (y - y0) * 1.2);
          spots.push({ l: x, t: y, r: x + w, b: y + h, cost: lift });
        }
      spots.sort((a, c) => a.cost - c.cost);
      return { width, spots };
    });
    const own = note.own.filter((node) => node.isConnected).map((node) => this.restBox(node));
    const cast = this.castBoxes();
    // A caption on its way out still holds its place until it has gone: none is seated on it.
    const tags = this.tagBoxes(tag, true);
    const held = this.pieceBoxes(note.own, true);
    const pieces = this.pieceBoxes(note.own, false);
    let width = widths[0];
    const free = (...sets: Edges[][]) => {
      for (const size of sizes) {
        const found = size.spots.find(
          (spot) => !sets.some((set) => set.some((box) => touching(spot, box))),
        );
        if (found) {
          width = size.width;
          return found;
        }
      }
      return undefined;
    };
    // What moves: where each car will drive for the rest of its run, and the Buzzard. A car
    // that still meets a caption stops short of it; the Buzzard flies around it.
    const sweep = this.moverBoxes(true);
    const movers = this.moverBoxes(false);
    // A board its figure found room for keeps off the pinned point it reads, as that room does.
    const fixed = note.room
      ? [
          ...this.fixedBoxes(),
          { l: anchor.x - 8, t: anchor.y - 8, r: anchor.x + 8, b: anchor.y + 8 },
        ]
      : this.fixedBoxes();
    const others = tags.map(([, box]) => box);
    let spot =
      free(own, cast, held, fixed, others, pieces, sweep) ??
      free(own, cast, held, fixed, others, pieces, movers) ??
      free(own, cast, held, fixed, others, movers);
    // A caption never lands on a car or the Buzzard where they are now: with no such place it
    // waits for one.
    if (!spot && bump) {
      spot = free(own, cast, held, fixed, pieces, movers) ?? free(own, cast, held, fixed, movers);
      if (spot) for (const [other, box] of tags) if (touching(spot, box)) this.queueTag(other);
    }
    tag.style.maxWidth = `${width}px`;
    if (!spot) {
      tag.style.display = 'none';
      return false;
    }
    tag.style.transform = `translate(${spot.l.toFixed(1)}px, ${spot.t.toFixed(1)}px)`;
    // The leader line: from the caption's nearest edge back to the point it is about.
    note.leader?.remove();
    note.leader = undefined;
    if (spot.cost > 6) {
      const fromX = Math.max(spot.l, Math.min(spot.r, anchor.x));
      const fromY = Math.max(spot.t, Math.min(spot.b, anchor.y));
      const length = Math.hypot(anchor.x - fromX, anchor.y - fromY);
      if (length > 4) {
        const leader = el('i', 'gta-cast-leader');
        leader.dataset.chartCast = `leader-${tag.dataset.chartCast ?? ''}`;
        leader.dataset.tone = tag.dataset.tone ?? 'gold';
        leader.style.width = `${length.toFixed(1)}px`;
        const angle = (Math.atan2(anchor.y - fromY, anchor.x - fromX) * 180) / Math.PI;
        leader.style.transform = `translate(${fromX.toFixed(1)}px, ${fromY.toFixed(1)}px) rotate(${angle.toFixed(1)}deg)`;
        if (tag.style.animationDelay) leader.style.animationDelay = tag.style.animationDelay;
        this.layer.insertBefore(leader, tag);
        note.leader = leader;
      }
    }
    return true;
  }

  /** Puts a caption up through the placement routine and gives it its time on the plot. */
  private post(tag: HTMLElement, note: TagNote) {
    if (
      tag.dataset.pinCrew === undefined &&
      note.own.some((node) => node.dataset.pinCrew !== undefined)
    )
      tag.dataset.pinCrew = '';
    this.tagNotes.set(tag, note);
    this.guests.add(tag);
    this.layer.append(tag);
    this.holdWalks(true);
    if (this.placeTag(tag, true)) this.timeTag(tag, note.ms);
    else {
      note.queued = true;
      note.left = note.ms;
      note.expires = performance.now() + note.ms;
      // A new caption, its figure standing for it, comes back before older ones waiting.
      this.queue.unshift(tag);
      this.retryQueue();
    }
  }

  /** While a caption waits, its place is looked for again a few times a second (a figure or
   * set piece in the way may have left). */
  private retryQueue() {
    if (this.queueTimer !== undefined) return;
    this.queueTimer = window.setTimeout(() => {
      this.queueTimer = undefined;
      this.drainQueue();
      if (this.queue.length > 0) this.retryQueue();
    }, 350);
  }

  private timeTag(tag: HTMLElement, ms: number) {
    const note = this.tagNotes.get(tag);
    if (!note) return;
    this.watchMovers();
    window.clearTimeout(note.timer);
    const id = window.setTimeout(() => {
      this.timers.delete(id);
      this.retireTag(tag);
    }, ms);
    this.timers.add(id);
    note.timer = id;
    note.left = undefined;
    note.queued = false;
    note.until = performance.now() + ms;
  }

  /** An older caption steps aside for a newer one and comes back when there is room. */
  private queueTag(tag: HTMLElement) {
    const note = this.tagNotes.get(tag);
    if (!note || note.queued) return;
    window.clearTimeout(note.timer);
    const until = note.until ?? performance.now();
    note.left = Math.max(1600, until - performance.now());
    note.queued = true;
    note.expires = performance.now() + note.left + 4000;
    tag.style.display = 'none';
    note.leader?.remove();
    note.leader = undefined;
    this.queue.push(tag);
    this.retryQueue();
  }

  private retireTag(tag: HTMLElement) {
    const note = this.tagNotes.get(tag);
    tag.dataset.leaving = 'true';
    if (note?.leader) note.leader.dataset.leaving = 'true';
    this.later(() => {
      tag.remove();
      note?.leader?.remove();
      this.guests.delete(tag);
      this.tagNotes.delete(tag);
      const index = this.queue.indexOf(tag);
      if (index !== -1) this.queue.splice(index, 1);
      this.drainQueue();
      if (this.tagNotes.size === 0) this.holdWalks(false);
    }, 420);
  }

  /** The plot is taken by one card (the lost card, Michael's scope): the captions and boards up
   * leave, one thing on the plot at a time. */
  private clearCaptions() {
    for (const tag of this.tagNotes.keys()) if (!tag.dataset.leaving) this.retireTag(tag);
    this.endMoment();
  }

  /** Waiting captions come back once a place is free: a new one first, then oldest first. */
  private drainQueue() {
    // A filtered copy: placing or retiring a caption edits the queue while this walks it.
    const waiting = this.queue.filter((tag) => tag.isConnected && !tag.dataset.leaving);
    for (const tag of waiting) {
      const note = this.tagNotes.get(tag);
      if (!note) continue;
      if (!this.placeTag(tag, false)) {
        if (performance.now() > (note.expires ?? Infinity)) this.retireTag(tag);
        continue;
      }
      this.queue.splice(this.queue.indexOf(tag), 1);
      // Back from the queue: it comes up now, not after its first entrance delay.
      tag.style.animationDelay = '0ms';
      note.leader?.style.setProperty('animation-delay', '0ms');
      this.timeTag(tag, note.left ?? 1600);
    }
  }

  /** A new set piece on the plot: any caption it lands on moves off it, or waits. */
  private clearFor(node: HTMLElement) {
    if (this.tagNotes.has(node) || node.dataset.leaving || !node.isConnected) return;
    if (
      !node.matches(
        '.gta-cast-fig, .gta-cast-car, .gta-cast-wasted, .gta-cast-tail, .gta-cast-spray',
      )
    )
      return;
    const box = this.restBox(node);
    for (const [tag, rect] of this.tagBoxes()) {
      const note = this.tagNotes.get(tag);
      if (!note || note.own.includes(node) || !touching(box, rect)) continue;
      if (!this.placeTag(tag, false)) this.queueTag(tag);
    }
  }

  /** The resting cast holds still while a caption is up, so nothing walks under one. */
  private holdWalks(hold: boolean) {
    for (const walk of this.walks) {
      if (hold && walk.playState === 'running') walk.pause();
      else if (!hold && walk.playState === 'paused') walk.play();
    }
  }

  /** A caption with real numbers on the plot, beside what it is about. */
  private caption(
    id: string,
    text: string,
    anchor: { x: number; y: number },
    prefer: number[],
    tone: 'red' | 'blue' | 'gold',
    ms: number,
    own: HTMLElement[],
    room?: { x: number; y: number },
    lines = false,
  ): HTMLElement {
    const tag = el('p', 'gta-cast-tag');
    tag.textContent = text;
    if (lines) tag.dataset.lines = '2';
    tag.dataset.tone = tone;
    tag.dataset.chartCast = id;
    tag.dataset.pinCrew = '';
    this.post(tag, { anchor: { x: anchor.x, y: anchor.y }, prefer, own, ms, room });
    return tag;
  }

  // ---------------------------------------------------------------- other chart events
  private readonly onTouch = (event: TouchEvent) => {
    if (event.type === 'touchstart') {
      // The ticks as they were when the second finger came down: by the time the fingers
      // lift, the pinch has already redrawn them.
      if (event.touches.length >= 2 && !this.pinching) {
        this.pinching = true;
        if (this.zoomTimer === undefined) this.pinchFrom = this.domain();
      }
      return;
    }
    if (event.touches.length === 0 && this.pinching) {
      this.pinching = false;
      this.onWheel(this.pinchFrom);
    }
  };

  /** The axes' tick words: they change only when the domain does. */
  private domain(): string {
    return [...this.svg.querySelectorAll('g.tick text')].map((text) => text.textContent).join('|');
  }

  private readonly onWheel = (from?: unknown) => {
    // The ticks as they were before this gesture: a plain scroll of the page, or a wheel the
    // chart does not take as a zoom, leaves them as they were and the scope stays down.
    if (this.zoomTimer === undefined)
      this.zoomFrom = typeof from === 'string' ? from : this.domain();
    this.zoomAt = performance.now();
    window.clearTimeout(this.zoomTimer);
    this.zoomTimer = window.setTimeout(() => {
      this.zoomTimer = undefined;
      if (this.domain() === this.zoomFrom) return;
      this.zoomAt = performance.now();
      const labels = [...this.svg.querySelectorAll('g.tick text')]
        .map((text) => ({ rect: text.getBoundingClientRect(), text: text.textContent ?? '' }))
        .filter(({ rect, text }) => rect.width > 0 && text.trim() !== '');
      const box = this.host.getBoundingClientRect();
      const below = labels
        .filter(({ rect }) => rect.top - box.top > this.plot.b)
        .toSorted((a, c) => a.rect.left - c.rect.left);
      const range = below.length > 1 ? `${below[0].text} – ${below.at(-1)?.text ?? ''}` : '';
      // Michael's scope settles on the middle of what is now in view: a sniper reticle as wide
      // as the plot allows, the rest of the plot in the dark of the scope tube, and the x-range
      // now in view written under the crosshair. Held for 2.6 s.
      const { l, t, r, b } = this.plot;
      const size = Math.round(Math.max(120, Math.min((b - t) * 0.86, (r - l) * 0.7)));
      const cx = (l + r) / 2;
      const cy = (t + b) / 2;
      this.scope.style.width = `${size}px`;
      this.scope.style.height = `${size}px`;
      this.scope.style.margin = `${-size / 2}px 0 0 ${-size / 2}px`;
      this.scope.style.transform = `translate(${cx.toFixed(1)}px, ${cy.toFixed(1)}px)`;
      this.scopeRange.textContent = range;
      this.scopeShade.style.transform = `translate(${l.toFixed(1)}px, ${t.toFixed(1)}px)`;
      this.scopeShade.style.width = `${(r - l).toFixed(1)}px`;
      this.scopeShade.style.height = `${(b - t).toFixed(1)}px`;
      this.scopeShade.style.setProperty('--scope-r', `${size / 2}px`);
      // The zoom redraws the chart's point layer, and the cast is set up again on the new one:
      // the scope is held in a layer of its own on the chart, so it stays up for its 2.6 s.
      this.clearCaptions();
      this.aim?.remove();
      const aim = el('div', 'gta-cast gta-cast-aim');
      aim.setAttribute('aria-hidden', 'true');
      aim.append(this.scopeShade, this.scope);
      this.host.append(aim);
      this.aim = aim;
      this.scope.dataset.on = 'true';
      this.scopeShade.dataset.on = 'true';
      window.setTimeout(() => {
        aim.remove();
        delete this.scope.dataset.on;
        delete this.scopeShade.dataset.on;
        this.drainQueue();
      }, 2650);
      const michael = this.figures.get('michael');
      if (michael) this.flag('act', 1400, michael.el);
      this.callbacks.onZoom?.(range);
      this.signature = '';
      // Ron reads the window out once the scope is down, from the points in it then.
      const svg = this.svg;
      const zoomed = this.domain();
      window.setTimeout(() => liveStage(svg)?.rangeReport(zoomed), 2700);
    }, 380);
  };

  /**
   * Ron's range report: at the left foot of the x axis inside the plot, what the zoom window
   * holds, read from the points the chart draws in it: how many, the span of each axis in the
   * hover readout's format and the series spread widest on y. A reset or a double click
   * (back to the whole chart) sends him off.
   */
  rangeReport(zoomed: string) {
    const strings = this.callbacks.strings?.();
    if (!strings || !this.points || !this.layer.isConnected || this.layer.dataset.lost) return;
    // Not when the window has moved again or gone back to the whole chart since, and only while
    // a zoom window is live (the chart's reset is enabled).
    if (this.domain() !== zoomed || !this.zoomed()) return;
    // Only what lies between the axes' own ends: a run drawn past the end of the x axis, in the
    // clip's margin, has no tick to read its value against.
    const across = this.svg.querySelector('.x-axis path.domain')?.getBoundingClientRect();
    const up = this.svg.querySelector('.y-axis path.domain')?.getBoundingClientRect();
    const within = (p: { x: number; y: number }) =>
      (!across || across.width < 40 || (p.x >= across.left - 1 && p.x <= across.right + 1)) &&
      (!up || up.height < 40 || (p.y >= up.top - 1 && p.y <= up.bottom + 1));
    const pts = visiblePoints(this.svg).flatMap((p) => {
      const d = p.datum as { x?: unknown; y?: unknown } | null;
      return within(p) && typeof d?.x === 'number' && typeof d.y === 'number'
        ? [{ key: p.key, x: d.x, y: d.y }]
        : [];
    });
    if (pts.length === 0) return;
    const t = strings.cast;
    const titles = axisTitles(this.svg);
    const xs = pts.map((p) => p.x);
    const ys = pts.map((p) => p.y);
    let text = fill(pts.length === 1 ? t.ronBodyOne : t.ronBody, {
      n: String(pts.length),
      x1: formatHoverValue(Math.min(...xs)),
      x2: formatHoverValue(Math.max(...xs)),
      y1: formatHoverValue(Math.min(...ys)),
      y2: formatHoverValue(Math.max(...ys)),
      x: axisLabelUnit(titles.x || 'x'),
      y: axisLabelUnit(titles.y || 'y'),
    });
    const bySeries = new Map<string, number[]>();
    for (const p of pts) if (p.y > 0) bySeries.set(p.key, [...(bySeries.get(p.key) ?? []), p.y]);
    let wide: { key: string; z: number } | null = null;
    for (const [key, values] of bySeries) {
      if (values.length < 2) continue;
      const z = Math.max(...values) / Math.min(...values);
      if (!wide || z > wide.z) wide = { key, z };
    }
    if (wide)
      text += ` ${fill(t.ronSpread, { series: seriesName(wide.key), z: formatHoverValue(wide.z) })}`;
    const { l, b } = this.plot;
    const at = this.stand('ron', { x: l, y: b - 8 }, RON_MS);
    this.callbacks.onCue?.('ron');
    const tag = this.caption(
      'ron-report',
      joinBoard(t.ronTitle, text),
      { x: at.x + at.w / 2, y: at.y },
      [at.y - 70, at.y - 130, at.y + 10],
      'blue',
      RON_MS,
      [at.node],
    );
    const watch = new AbortController();
    const off = () => {
      watch.abort();
      for (const node of [at.node, tag]) {
        if (!node.isConnected || node.dataset.leaving) continue;
        if (this.tagNotes.has(node)) this.retireTag(node);
        else {
          node.dataset.leaving = 'true';
          this.later(() => {
            node.remove();
            this.guests.delete(node);
          }, 420);
        }
      }
    };
    this.resetButton()?.addEventListener('click', off, { signal: watch.signal });
    this.svg.addEventListener('dblclick', off, { signal: watch.signal });
    // However the window closes or moves (a pinch, a wheel, a reset by key), he goes with it on
    // the frame the ticks change, so his count never stands beside a window it does not read.
    const check = () => {
      if (!this.zoomed() || this.domain() !== zoomed) off();
    };
    const ticks = new MutationObserver(check);
    ticks.observe(this.svg, { subtree: true, childList: true, characterData: true });
    let frame = 0;
    const each = () => {
      check();
      if (!watch.signal.aborted) frame = window.requestAnimationFrame(each);
    };
    frame = window.requestAnimationFrame(each);
    watch.signal.addEventListener('abort', () => {
      ticks.disconnect();
      window.cancelAnimationFrame(frame);
    });
    this.later(() => watch.abort(), RON_MS + 500);
  }

  /** The chart's own line labels and annotations, as host-pixel boxes. */
  private lineLabelEdges(): Edges[] {
    return this.readLabels(
      this.host.getBoundingClientRect(),
      '.ll-bg, .pl-bg, .known-issue-annotation',
    ).map((box) => ({ l: box.x, t: box.y, r: box.x + box.w, b: box.y + box.h }));
  }

  /** The last control moment (and Lester's or Ron's board) leaves the plot. */
  private endMoment() {
    for (const node of this.guests) {
      const cast = node.dataset.chartCast ?? '';
      if (node.dataset.leaving) continue;
      if (
        node.dataset.moment === undefined &&
        !['cameo-lester', 'lester-board', 'cameo-ron', 'ron-report'].includes(cast)
      )
        continue;
      if (this.tagNotes.has(node)) this.retireTag(node);
      else {
        node.dataset.leaving = 'true';
        this.later(() => {
          node.remove();
          this.guests.delete(node);
        }, 420);
      }
    }
  }

  /**
   * A control moment: once the chart has redrawn after a stock control was changed, the figure
   * for that control stands beside the point the change is about, with a board read from the
   * points the chart draws now and drew before. One at a time: the last moment leaves first.
   * It is held (`momentReady`) while a title card is up, while a lead change's card is still
   * to come, while the pursuit is on the plot and while a street scene holds the plot.
   */
  momentReady(): boolean {
    const card = [...document.querySelectorAll<HTMLElement>('.gta-title-card')].some(
      (node) => node.offsetWidth > 0,
    );
    // A street scene the same click started (a quick filter, a scale or a colour toggle) has the
    // plot first: the moment comes, whole, once it has gone.
    if (document.body.dataset.gtaStreetHold || document.querySelector('.gta-street-scene'))
      return false;
    return !card && !this.pursuing && performance.now() - leadChangedAt >= 1800;
  }

  moment(armed: Armed) {
    const strings = this.callbacks.strings?.();
    if (!strings || !this.points || !this.layer.isConnected || this.layer.dataset.lost) return;
    const now = readChart(this.svg);
    const said = this.momentWords(armed, now, strings);
    if (!said) return;
    this.endMoment();
    const host = this.host.getBoundingClientRect();
    const spot = (p: ChartRead['pts'][number]) => ({ x: p.cx - host.left, y: p.cy - host.top });
    const anchor = spot(said.at);
    const text = joinBoard(said.title, said.body);
    const at = this.stand(
      CONTROL_GUEST[armed.control],
      anchor,
      MOMENT_MS,
      false,
      this.measureTag(text, `moment-${armed.control}`),
    );
    at.node.dataset.moment = armed.control;
    const own = [at.node];
    if (said.ghost) {
      // The ghost of the record to beat: Franklin's own bike, in the ghost's cyan.
      const ghost = this.stand('franklin-bike', spot(said.ghost), MOMENT_MS);
      ghost.node.dataset.chartCast = 'trial-ghost';
      ghost.node.dataset.moment = armed.control;
      ghost.node.classList.add('gta-cast-ghost');
      own.push(ghost.node);
    }
    this.callbacks.onCue?.(armed.control === 'trial' ? 'trial' : 'call');
    const tag = this.caption(
      `moment-${armed.control}`,
      text,
      anchor,
      [at.y - 70, at.y + at.h + 6, at.y - 130],
      'gold',
      MOMENT_MS,
      own,
      at.room,
    );
    tag.dataset.moment = armed.control;
    // On a phone's plot the board keeps to two lines; its whole sentence is still read out.
    if (this.small) {
      tag.dataset.lines = '2';
      tag.setAttribute('aria-label', text);
      // A board cut short at two lines leaves its whole sentence in the notification feed.
      if (tag.scrollHeight > tag.clientHeight + 1)
        emitGtaEffect({ type: 'feed', title: said.title, body: said.body, tone: 'info' });
    }
  }

  /** The words of a control moment and the points it stands at, from the chart's points now
   * and before the change; null when there is nothing to say. On a phone's plot the board keeps
   * to two lines, so it says the numbers without the axis names. */
  private momentWords(
    armed: Armed,
    now: ChartRead,
    strings: GtaStrings,
  ): {
    title: string;
    body: string;
    at: ChartRead['pts'][number];
    ghost?: ChartRead['pts'][number];
  } | null {
    const t = strings.cast;
    const small = this.small;
    const before = armed.before;
    const pts = now.pts;
    if (pts.length === 0) return null;
    const v = hoverValue;
    const ux = unit(now.x || 'x');
    const uy = unit(now.y || 'y');
    const concWord = strings.dock.runConc;
    const run = (p: ChartRead['pts'][number]) =>
      small ? seriesName(p.key, p.datum) : runName(p.key, p.datum, concWord);
    // The best run by the stock chart's goals (the cheapest on a cost chart). Without goals no
    // board names a best run, and the figure stands by the highest point on screen.
    const goals = readStockGoals();
    const best = goals ? bestByY(pts, goals) : undefined;
    const anchor = best ?? pts.reduce((a, p) => (p.cy < a.cy ? p : a));
    const withTop = (body: string, template: string) =>
      best
        ? `${body} ${fill(template, { series: seriesName(best.key, best.datum), v: v(best.y), u: uy })}`
        : body;
    const counts = {
      n: String(pts.length),
      k: String(now.keys.length),
      n0: String(before.pts.length),
      k0: String(before.keys.length),
    };
    switch (armed.control) {
      case 'trial': {
        if (!goals) return null;
        const timed = pts.filter((p) => p.x > 0);
        if (timed.length === 0) return null;
        const faster = (a: (typeof timed)[number], p: (typeof timed)[number]) =>
          (goals.maximizeX ? p.x > a.x : p.x < a.x) ? p : a;
        const fast = timed.reduce(faster);
        const rival = timed.filter((p) => p.key !== fast.key);
        if (rival.length === 0)
          return {
            title: t.trialTitle,
            body: fillMoment(small ? t.small.trialSolo : t.trialSolo, {
              run: run(fast),
              a: v(fast.x),
              u: ux,
              axis: now.x,
            }),
            at: fast,
          };
        const ghost = rival.reduce(faster);
        return {
          title: t.trialTitle,
          body: fillMoment(small ? t.small.trial : t.trialBody, {
            run: run(fast),
            a: v(fast.x),
            u: ux,
            axis: now.x,
            ghost: seriesName(ghost.key, ghost.datum),
            b: v(ghost.x),
            // The gap is what a reader gets from the two printed times.
            d: printedGap(v(fast.x), v(ghost.x), v(Math.abs(ghost.x - fast.x))),
          }),
          at: fast,
          ghost,
        };
      }
      case 'metric': {
        const body = fillMoment(small ? t.small.counts : t.simeonBody, { axis: now.y, ...counts });
        return {
          title: t.simeonTitle,
          body: withTop(body, small ? t.small.top : t.simeonTop),
          at: anchor,
        };
      }
      case 'statistic': {
        const xs = pts.map((p) => p.x);
        const was = before.pts.map((p) => p.x);
        if (was.length === 0) return null;
        const mid = pts.toSorted((a, c) => a.x - c.x)[Math.floor(pts.length / 2)];
        return {
          title: t.friedlanderTitle,
          body: fillMoment(small ? t.small.statistic : t.friedlanderBody, {
            axis: now.x,
            x1: v(Math.min(...xs)),
            x2: v(Math.max(...xs)),
            p1: v(Math.min(...was)),
            p2: v(Math.max(...was)),
            u: ux,
            ...counts,
          }),
          at: mid,
        };
      }
      case 'precision': {
        // The precision select is a multi-select: the board names every precision the chart
        // draws now, not the one option that was toggled.
        const drawn = [...new Set(pts.map((p) => precisionName(p.datum)).filter(Boolean))];
        return {
          title: t.wadeTitle,
          body: fillMoment(small ? t.small.precision : t.wadeBody, {
            pick: drawn.join(', ') || armed.pick,
            ...counts,
          }),
          at: anchor,
        };
      }
      case 'chips': {
        const added = now.keys.filter((key) => !before.keys.includes(key));
        const gone = before.keys.filter((key) => !now.keys.includes(key));
        let body = fillMoment(small ? t.small.chips : t.nortonBody, counts);
        if (!small && added.length > 0)
          body += ` ${fill(t.nortonIn, { names: seriesNames(added) })}`;
        if (!small && gone.length > 0)
          body += ` ${fill(t.nortonOut, { names: seriesNames(gone) })}`;
        const first = added.length > 0 ? pts.find((p) => p.key === added[0]) : undefined;
        return { title: t.nortonTitle, body, at: first ?? anchor };
      }
      case 'vendor':
      case 'framework': {
        const vendor = armed.control === 'vendor';
        const body = fillMoment(small ? t.small.counts : vendor ? t.traceyBody : t.amandaBody, {
          pick: armed.pick || t.pickAll,
          ...counts,
        });
        return {
          title: vendor ? t.traceyTitle : t.amandaTitle,
          body: withTop(body, small ? t.small.top : t.boardTop),
          at: anchor,
        };
      }
    }
  }

  /** A click somewhere on the page that the cast answers: legend, reset, export. */
  pageClick(target: Element) {
    if (target.closest("[data-testid='zoom-reset-button']")) {
      this.zoomAt = performance.now();
      if (getGtaState().wanted > 0) this.flag('busted', 2600);
      this.callbacks.onReset?.();
      this.signature = '';
      return;
    }
    if (target.closest("[data-testid='export-png-button']")) {
      this.flag('cheer', 2400);
      return;
    }
    if (target.closest(LEGEND) && !target.closest(CHART)) {
      // A click on a legend label also arrives as a second click on its checkbox: one toggle,
      // one roast, one star.
      if (performance.now() - this.legendAt < 700) return;
      // The lines are about to move under everyone's feet: the cast steps off at once and is
      // dropped back in on the new lines, and Lamar has his say.
      this.legendAt = performance.now();
      this.layer.dataset.shuffle = 'true';
      const before = new Map(
        this.series.map((series) => [series.key, { x: series.top.x, y: series.top.y }]),
      );
      this.later(() => {
        delete this.layer.dataset.shuffle;
        this.signature = '';
        this.layout();
        // What the toggle did to the board: a line gone brings Trevor, one back the spray.
        if (this.points) {
          const now = new Set(this.series.map((series) => series.key));
          const gone = [...before.keys()].filter((key) => !now.has(key));
          const back = this.series.filter((series) => !before.has(series.key));
          const first = gone[0];
          const at = first ? before.get(first) : undefined;
          if (first && at) {
            const name = seriesName(first);
            this.rampage(
              at,
              gone.length > 1 ? `${name} +${gone.length - 1}` : name,
              this.series.length,
            );
          } else if (back[0]) this.spray(back[0], back.length - 1);
        }
        this.flag('switch', 1100);
        const lamar = this.figures.get('lamar');
        if (lamar) this.flag('act', 2200, lamar.el);
        // Only the scatter chart names its series, so only there is there a line to say.
        if (facts && this.points) this.callbacks.onLegend?.(facts);
      }, 900);
    }
  }

  /**
   * Three stars: the Buzzard crosses this plot, left edge to right edge, in the first band under
   * the plot's top that is clear of the cast's own Buzzard, the radar, the wanted meter and the
   * captions showing. Its searchlight reaches the plot's bottom. Both are clipped to the plot.
   */
  crossing() {
    if (prefersReducedMotion()) return;
    const { l, t, r, b } = this.plot;
    const rem = Number.parseFloat(getComputedStyle(document.documentElement).fontSize) || 16;
    const w = Math.round(8.5 * rem);
    const h = Math.round(w * 0.4);
    const taken = [
      ...this.fixedBoxes(),
      ...this.moverBoxes(true),
      ...this.tagBoxes().map(([, box]) => box),
    ];
    // Within the part of the plot that is on screen, under the site header.
    const frame = this.host.getBoundingClientRect();
    const top = Math.max(t, headerBottom() - frame.top) + 8;
    const bottom = Math.min(b, window.innerHeight - frame.top) - 8;
    let lane = { y: top, cost: Infinity };
    for (let y = top; y + h <= bottom; y += 8) {
      let cost = 0;
      for (const box of taken) {
        const across = Math.min(r, box.r) - Math.max(l, box.l);
        const down = Math.min(y + h + 4, box.b) - Math.max(y - 4, box.t);
        if (across > 0 && down > 0) cost += across * down;
      }
      if (cost < lane.cost) lane = { y, cost };
      if (cost === 0) break;
    }
    this.crossingNode?.remove();
    const clip = el('div', 'gta-cast-crossing');
    clip.dataset.chartCast = 'crossing';
    clip.style.transform = `translate(${l.toFixed(1)}px, ${t.toFixed(1)}px)`;
    clip.style.width = `${(r - l).toFixed(1)}px`;
    clip.style.height = `${(b - t).toFixed(1)}px`;
    const heli = el('div', 'gta-buzzard gta-cast-buzzard');
    heli.style.setProperty('--gta-lane-y', `${(lane.y - t).toFixed(1)}px`);
    // Whole inside the plot from the first frame to the last: it fades in at the left edge and out at the right.
    heli.style.setProperty('--gta-from', '0px');
    heli.style.setProperty('--gta-to', `${Math.max(0, r - l - w).toFixed(1)}px`);
    heli.style.setProperty('--gta-beam-h', `${Math.max(0, b - lane.y - h * 0.78).toFixed(1)}px`);
    const svg = svgEl('svg', { viewBox: '0 0 120 48', width: '100', height: '40' });
    svg.append(
      svgEl('path', { class: 'gta-buzzard-rotor', d: 'M8 6h92' }),
      svgEl('path', { d: 'M54 6v8' }),
      svgEl('path', {
        class: 'gta-buzzard-body',
        d: 'M30 14h40c12 0 20 8 20 16 0 6-6 10-14 10H44c-10 0-18-6-18-14 0-6 2-12 4-12z',
      }),
      svgEl('path', { class: 'gta-buzzard-body', d: 'M30 20 4 16v6l24 6z' }),
      svgEl('path', { d: 'M2 10v18M40 44h44M48 40v4M76 40v4' }),
      svgEl('path', { class: 'gta-buzzard-glass', d: 'M68 18c8 0 14 5 15 11H62V18z' }),
    );
    heli.append(svg);
    clip.append(heli);
    this.layer.append(clip);
    this.crossingNode = clip;
    this.later(() => {
      clip.remove();
      if (this.crossingNode === clip) this.crossingNode = undefined;
    }, 6600);
  }

  /** A crossing under way keeps to the plot when the chart is laid out again under it. */
  private fitCrossing() {
    const clip = this.crossingNode;
    if (!clip?.isConnected) return;
    const { l, t, r, b } = this.plot;
    clip.style.transform = `translate(${l.toFixed(1)}px, ${t.toFixed(1)}px)`;
    clip.style.width = `${(r - l).toFixed(1)}px`;
    clip.style.height = `${(b - t).toFixed(1)}px`;
    const heli = clip.firstElementChild;
    const w = heli instanceof HTMLElement ? heli.offsetWidth : 0;
    if (heli instanceof HTMLElement)
      heli.style.setProperty('--gta-to', `${Math.max(0, r - l - w).toFixed(1)}px`);
  }

  wanted() {
    const level = getGtaState().wanted;
    const was = Number(this.layer.dataset.wanted ?? '0');
    this.layer.dataset.wanted = String(level);
    if (level >= 5 && was < 5 && this.points) this.pursuit();
    [...this.stars.children].forEach((star, index) => {
      star.toggleAttribute('data-lit', index < level);
    });
    if (level < 3) this.restHeli();
  }

  reseat() {
    this.signature = '';
    this.layout();
    this.flag('switch', 1500);
  }

  dispose() {
    this.lostWatch?.abort();
    this.host.removeEventListener('pointermove', this.onMove);
    this.host.removeEventListener('pointerleave', this.onLeave);
    this.host.removeEventListener('click', this.onClick, true);
    this.host.removeEventListener('wheel', this.onWheel, true);
    this.host.removeEventListener('dblclick', this.onWheel, true);
    this.host.removeEventListener('touchstart', this.onTouch, true);
    this.host.removeEventListener('touchend', this.onTouch, true);
    if (this.frame !== undefined) cancelAnimationFrame(this.frame);
    if (this.guardFrame !== undefined) cancelAnimationFrame(this.guardFrame);
    window.clearTimeout(this.zoomTimer);
    window.clearTimeout(this.settle);
    window.clearTimeout(this.queueTimer);
    for (const id of this.timers) window.clearTimeout(id);
    this.timers.clear();
    this.pursuing = null;
    for (const guest of this.guests) guest.remove();
    this.layer.remove();
    this.under.remove();
    this.mirror.disconnect();
    this.dock?.dispose();
    this.back.remove();
  }
}

export function mountGtaCast(callbacks: GtaCastCallbacks = {}): () => void {
  const stages = new Map<SVGSVGElement, Stage>();
  liveStage = (svg) => stages.get(svg);
  const empties = new Set<HTMLElement>();
  let disposed = false;
  let character = getGtaState().character;
  let wanted = getGtaState().wanted;

  const scan = () => {
    if (disposed || document.hidden) return;
    for (const stage of stages.values()) stage.patrolCars();
    const active = isActive();
    for (const [svg, stage] of stages) {
      if (active && svg.isConnected && stage.layer.isConnected) continue;
      stage.dispose();
      stages.delete(svg);
    }
    for (const node of empties) {
      if (active && node.isConnected) continue;
      node.remove();
      empties.delete(node);
    }
    if (!active) return;
    for (const svg of document.querySelectorAll<SVGSVGElement>(CHART)) {
      const host = svg.parentElement;
      if (!host || svg.closest(EXPORT_HOLDER)) continue;
      const points = svg.querySelector<CanvasPointLayerElement>(CANVAS_POINT_LAYER_SELECTOR);
      // A scatter chart is read through its point layer; wait for the layer to be ready.
      if (points && typeof points.scatterPoints !== 'function') continue;
      // A line or bar chart drawn in SVG is read from its paths and bars.
      if (!points && !svg.querySelector('path.line-path, rect.bar')) continue;
      let stage = stages.get(svg);
      if (stage && stage.points !== points) {
        stage.dispose();
        stages.delete(svg);
        stage = undefined;
      }
      if (!stage) {
        stage = new Stage(svg, host, points, callbacks);
        stages.set(svg, stage);
      }
      stage.layout();
      stage.aside();
    }
    if (![...stages.values()].some((stage) => stage.points)) facts = null;
    settleArmed();
    // An empty filter leaves Trevor alone on the edge of the empty card.
    for (const empty of document.querySelectorAll<HTMLElement>(EMPTY)) {
      if (empty.querySelector(':scope > .gta-cast-empty')) continue;
      const node = el('div', 'gta-cast-empty');
      node.dataset.chartCast = 'trevor';
      node.setAttribute('aria-hidden', 'true');
      const img = document.createElement('img');
      img.src = `${ART}cast-trevor.webp`;
      img.alt = '';
      img.decoding = 'async';
      node.append(img);
      empty.append(node);
      empties.add(node);
    }
  };

  const interval = window.setInterval(scan, 700);
  const first = window.setTimeout(scan, 60);
  const onResize = () => {
    for (const stage of stages.values()) stage.layout();
  };
  // A stock control's change, held until the chart has redrawn and drawn the same twice.
  let armed: Armed | null = null;
  const chartStage = () =>
    [...stages.values()].find(
      (stage) =>
        stage.points && stage.svg.isConnected && stage.svg.getBoundingClientRect().width > 0,
    );
  const arm = (target: Element) => {
    let control: Control | null = null;
    let pick = '';
    const option = target.closest<HTMLElement>("[data-select-option], [role='option']");
    const quick = target.closest<HTMLElement>(
      "[data-testid^='quick-filter-vendor-'], [data-testid^='quick-filter-framework-']",
    );
    if (option) {
      // Only an option in the open list of one of the tracked controls arms its moment: the
      // model selector's options (and any other list's) are left alone.
      const owner = optionControl(option);
      pick = (option.textContent ?? '').trim();
      // The time trial is the x axis put on a time: end-to-end latency or time to first token.
      // A new cost metric brings Amanda's street scene instead of Simeon, so one click is
      // answered once.
      control =
        (owner === 'trial' && option.dataset.value !== 'e2e' && option.dataset.value !== 'ttft') ||
        (owner === 'metric' && costMetricPick(option))
          ? null
          : owner;
    } else if (quick) {
      control = quick.dataset.testid?.startsWith('quick-filter-vendor-') ? 'vendor' : 'framework';
      pick = quickPicks(quick);
    }
    const stage = chartStage();
    if (!control || !stage) return;
    const at = performance.now();
    // A second pick in the same open list before the chart has redrawn keeps the first read.
    if (armed && armed.control === control && at - armed.at < 12000) {
      armed.at = at;
      armed.pick = pick;
      armed.seen = undefined;
      return;
    }
    armed = { control, pick, before: readChart(stage.svg), at };
  };
  const settleArmed = () => {
    if (!armed) return;
    const stage = chartStage();
    // A change that never redraws the chart is let go after 12 s; one that has redrawn it waits
    // up to 15 s more for a title card to go.
    const age = performance.now() - armed.at;
    if (!stage || age > (armed.seen ? 27000 : 12000)) {
      armed = null;
      return;
    }
    const sig = readChart(stage.svg).sig;
    if (sig === armed.before.sig) return;
    // The line labels are laid out after the points: both held still across two reads.
    const labels = [...stage.svg.querySelectorAll('.ll-bg, .pl-bg, .known-issue-annotation')]
      .map((node) => {
        const box = node.getBoundingClientRect();
        return `${Math.round(box.left)},${Math.round(box.top)},${Math.round(box.width)}`;
      })
      .join(';');
    const now = `${sig}#${labels}`;
    if (now !== armed.seen) {
      armed.seen = now;
      return;
    }
    if (!stage.momentReady()) return;
    const go = armed;
    armed = null;
    stage.moment(go);
  };
  const onClick = (event: MouseEvent) => {
    if (!(event.target instanceof Element)) return;
    arm(event.target);
    for (const stage of stages.values()) stage.pageClick(event.target);
  };
  window.addEventListener('resize', onResize, { passive: true });
  document.addEventListener('visibilitychange', scan);
  document.addEventListener('click', onClick, true);
  // Three stars with a chart's plot on screen: the Buzzard crosses that plot (the HUD leaves
  // its own crossing out, by the same test).
  const offEffects = onGtaEffect((effect) => {
    if (effect.type !== 'chopper' || disposed) return;
    const svg = crossingChart();
    if (svg) stages.get(svg)?.crossing();
  });
  const unsubscribe = subscribeGta(() => {
    const state = getGtaState();
    if (state.wanted !== wanted) {
      wanted = state.wanted;
      for (const stage of stages.values()) stage.wanted();
    }
    if (state.character !== character) {
      character = state.character;
      for (const stage of stages.values()) stage.reseat();
    }
  });

  return () => {
    disposed = true;
    window.clearInterval(interval);
    window.clearTimeout(first);
    window.removeEventListener('resize', onResize);
    document.removeEventListener('visibilitychange', scan);
    document.removeEventListener('click', onClick, true);
    unsubscribe();
    offEffects();
    for (const stage of stages.values()) stage.dispose();
    stages.clear();
    liveStage = () => undefined;
    for (const node of empties) node.remove();
    empties.clear();
    facts = null;
  };
}
