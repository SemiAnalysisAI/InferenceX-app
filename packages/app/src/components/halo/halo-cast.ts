import {
  canvasPointLayerOf,
  CANVAS_UNDERLAY_ATTRIBUTE,
} from '@/lib/d3-chart/layers/canvas-point-registry';
import { getHardwareConfig } from '@/lib/catalog/constants';
import { getDisplayLabel } from '@/lib/shared/utils';
import { HALO_ART, haloPainted, playHaloClip, stopHaloClip } from './halo-archive';
import { cueHaloScore, haloEffectsEnabled, haloGesture, HALO_DUCK } from './halo-music';
import { HALO_CHANGE } from './halo-state';
import { frontierPaths, liveCharts } from './halo-visor';

interface XY {
  x: number;
  y: number;
}
interface Contact extends XY {
  name: string;
  shape?: string;
  date?: string;
  interactive?: boolean;
  perGpu?: number;
  barLength?: number;
  /** Plotted y value: the number the stock tooltip and pinned panel print. */
  value?: number;
  datum?: Record<string, unknown>;
}
interface Frontier {
  points: XY[];
  name: string;
  rank: number;
}
interface Bounds extends XY {
  w: number;
  h: number;
}
type Role = 'master-chief' | 'arbiter' | 'grunt' | 'craig' | 'rat' | 'cortana';
type Spot = Bounds;
const svgNs = 'http://www.w3.org/2000/svg';
const cast = {
  'master-chief': 'chief-guard',
  arbiter: 'arbiter-chart',
  grunt: 'unggoy-chart',
  craig: 'craig-chart',
  rat: 'rat-chart',
  cortana: 'cortana-echo',
} satisfies Record<Role, string>;
const relevant = `${liveCharts}, .canvas-point-layer, .point-label-layer, .point-label-anchor, .parallelism-label, .zoom-group, .bar, .ll-bg, ${frontierPaths}`;
const emptyCharts = '[data-testid="scatter-empty-state"], [data-testid="chart-empty-state"]';
const within = (p: XY, r: Bounds) => p.x >= 0 && p.y >= 0 && p.x <= r.w && p.y <= r.h;
const dist = (a: XY, b: XY) => Math.hypot(a.x - b.x, a.y - b.y);
const clamp = (v: number, min: number, max: number) => Math.max(min, Math.min(v, max));
// Whether a keyframe animation (not the step-aside fade itself) is setting its node's opacity.
const setsOpacity = (animation: Animation) =>
  !(animation instanceof CSSTransition) &&
  animation.effect instanceof KeyframeEffect &&
  animation.effect.getKeyframes().some((key) => 'opacity' in key);

// Fan readout helpers.
// Seconds print as the stock tooltip prints them (formatHoverValue in tooltipUtils.ts): 0.48,
// 4.25, 12.3, 118.
const seconds = (v: number) => {
  const abs = Math.abs(v);
  let short = String(v);
  if (Number.isFinite(v)) {
    if (abs >= 100) short = v.toFixed(0);
    else if (abs >= 10) short = v.toFixed(1);
    else short = String(Number.parseFloat(v.toFixed(2)));
  }
  return `${short} s`;
};
// Percentages print as the stock tooltip prints them (formatPct in tooltipUtils.ts): one decimal.
const percent1 = (v: number) => `${v.toFixed(1)}%`;
const scenario = (key: string) =>
  key
    .split('/')
    .map((n) => (Number(n) % 1024 === 0 ? `${Number(n) / 1024}K` : n))
    .join(' / ');
const hwFamily = (key: unknown) => String(key ?? '').split('_')[0];
const metered = (q?: Contact) =>
  Number(q?.datum?.avg_power_w) > 0 && Number(q?.datum?.joules_per_total_token) > 0;

// The stock chart keeps colliding line labels in the DOM at opacity 0; only drawn ones count.
function shown(node: Element) {
  for (let n: Element | null = node; n && !(n instanceof SVGSVGElement); n = n.parentElement) {
    const style = getComputedStyle(n);
    if (style.display === 'none' || style.visibility === 'hidden' || Number(style.opacity) < 0.1)
      return false;
  }
  return true;
}

function picture(file: string, className = '') {
  const el = new Image();
  el.src = `${HALO_ART}${file}.webp`;
  el.alt = '';
  el.decoding = 'async';
  el.draggable = false;
  el.className = className;
  // Not in the document yet when its file arrives, so the picture marks itself.
  el.addEventListener('load', () => haloPainted(el), { once: true });
  return el;
}

function plotBox(svg: SVGSVGElement): Bounds | null {
  const zoom = svg.querySelector<SVGGElement>('.zoom-group');
  const clipId = zoom?.getAttribute('clip-path')?.match(/#(?<id>[^)]*)/)?.groups?.id;
  const clip = clipId ? svg.querySelector<SVGRectElement>(`#${CSS.escape(clipId)} > rect`) : null;
  const root = svg.querySelector<SVGGElement>('.chart-root');
  const matrix = (zoom ?? root)?.getScreenCTM();
  if (!matrix) return null;
  const borderTop = root?.querySelector<SVGLineElement>('.border-top');
  const borderRight = root?.querySelector<SVGLineElement>('.border-right');
  const w = (clip?.width.baseVal.value ?? borderTop?.x2.baseVal.value ?? 0) * matrix.a;
  const h = (clip?.height.baseVal.value ?? borderRight?.y2.baseVal.value ?? 0) * matrix.d;
  if (w < 155 || h < 110) return null;
  return { x: matrix.e, y: matrix.f, w, h };
}

function nameOf(value: unknown) {
  const row = value as Record<string, unknown> | null | undefined;
  if (typeof row?.hwKey === 'string') {
    const config = getHardwareConfig(row.hwKey, typeof row.model === 'string' ? row.model : '');
    if (config) return getDisplayLabel(config);
    return row.hwKey.replaceAll('_', ' ').toUpperCase();
  }
  const name =
    row?.hardware ?? row?.hardwareName ?? row?.gpu ?? row?.gpuModel ?? row?.label ?? row?.name;
  return typeof name === 'string' ? name.replaceAll('_', ' ') : '';
}

const shownText = (selector: string) =>
  document.querySelector<HTMLElement>(selector)?.textContent?.trim() ?? '';
const chipOfInput = (input: HTMLInputElement) => (input.dataset.testid ?? '').slice(11);
const dollars = (rate: number) => `$${rate.toFixed(2)}`;
const lowerTitle = /latency|TTFT|time to|cost per|joules? per|功耗|延迟|首词元|每词元成本/i;
function lowerIsBetter(svg: SVGSVGElement) {
  return lowerTitle.test(svg.querySelector('.y-axis-label')?.textContent ?? '');
}

// The drawn part of a series: sampled every few pixels so a zoomed-in line keeps its true shape,
// cut to the longest stretch inside the plot, then spaced evenly along its length.
function visibleRun(path: SVGPathElement, length: number, matrix: DOMMatrix, b: Bounds) {
  const steps = Math.round(clamp(length / 3, 27, 1200));
  let run: XY[] = [];
  let longest: XY[] = [];
  for (let i = 0; i <= steps; i++) {
    const p = path.getPointAtLength((length * i) / steps).matrixTransform(matrix);
    const local = { x: p.x - b.x, y: p.y - b.y };
    if (within(local, b)) run.push(local);
    else run = [];
    if (run.length > longest.length) longest = run;
  }
  if (longest.length < 3) return longest;
  const along = [0];
  for (let i = 1; i < longest.length; i++)
    along.push(along[i - 1]! + dist(longest[i - 1]!, longest[i]!));
  const total = along.at(-1)!;
  if (total < 6) return [];
  const count = Math.round(clamp(total / 6, 12, 80));
  const out: XY[] = [];
  let j = 0;
  for (let k = 0; k <= count; k++) {
    const at = (total * k) / count;
    while (j < along.length - 2 && along[j + 1]! < at) j++;
    const a = longest[j]!;
    const c = longest[j + 1]!;
    const span = along[j + 1]! - along[j]! || 1;
    const t = clamp((at - along[j]!) / span, 0, 1);
    out.push({ x: a.x + (c.x - a.x) * t, y: a.y + (c.y - a.y) * t });
  }
  return out;
}

function routes(svg: SVGSVGElement, b: Bounds, contacts: Contact[]) {
  const curves: Frontier[] = [];
  const smallerIsBetter = lowerIsBetter(svg);
  for (const path of svg.querySelectorAll<SVGPathElement>(frontierPaths)) {
    const style = getComputedStyle(path);
    if (
      style.display === 'none' ||
      Number(style.opacity) < 0.15 ||
      (style.visibility !== 'visible' && !path.hasAttribute(CANVAS_UNDERLAY_ATTRIBUTE))
    )
      continue;
    const matrix = path.getScreenCTM();
    if (!matrix) continue;
    let length: number;
    let points: XY[];
    try {
      // An empty or degenerate path (a zoom window with no points) has nothing to walk.
      length = path.getTotalLength();
      if (!Number.isFinite(length) || length < 14) continue;
      points = visibleRun(path, length, matrix, b);
    } catch {
      continue;
    }
    if (points.length < 3) continue;
    // Use the best visible value, not the series with the longest horizontal reach.
    const grade = (p: XY) => (smallerIsBetter ? -p.y : p.y);
    const peak = points.reduce((best, p) => (grade(p) < grade(best) ? p : best));
    const data = (path as SVGPathElement & { __data__?: { points?: unknown[] } }).__data__;
    const identity = nameOf(data?.points?.[0]);
    const contact = contacts.reduce<Contact | undefined>(
      (best, p) => (!best || dist(peak, p) < dist(peak, best) ? p : best),
      undefined,
    );
    const label = path.dataset.label || identity || contact?.name || '';
    if (label && curves.some((curve) => curve.name === label)) continue;
    curves.push({ points, name: label, rank: grade(peak) });
  }
  return curves.sort((a, c) => a.rank - c.rank);
}

/** Half the painted extent of a stock marker, by shape (see SHAPE_CONFIG). */
const markerReach = (shape: string) => (shape === 'triangle' || shape === 'diamond' ? 5 : 3.5);
/** Shown runs centred outside the plot window whose marker still paints inside it. */
function edgeRuns(svg: SVGSVGElement) {
  const b = plotBox(svg);
  const snapshot = b && canvasPointLayerOf(svg)?.snapshot();
  if (!b || !snapshot) return 0;
  return snapshot.filter((p) => {
    if (!(p.opacity > 0.5) || p.interactive === false) return false;
    const at = { x: p.clientX - b.x, y: p.clientY - b.y };
    if (within(at, b)) return false;
    const reach = markerReach(p.shape);
    return at.x > -reach && at.y > -reach && at.x < b.w + reach && at.y < b.h + reach;
  }).length;
}
function readContacts(svg: SVGSVGElement, b: Bounds, floor = 0.5): Contact[] {
  const snapshot = canvasPointLayerOf(svg)?.snapshot();
  if (snapshot?.length)
    return snapshot
      .filter((p) => p.opacity > floor)
      .map((p) => ({
        x: p.clientX - b.x,
        y: p.clientY - b.y,
        name: nameOf(p.datum) || p.label || '',
        shape: p.shape,
        interactive: p.interactive,
        date: String((p.datum as { date?: unknown }).date ?? ''),
        perGpu: Number(
          (p.datum as { tpPerGpu?: { y?: number } }).tpPerGpu?.y ??
            (p.datum as { tput_per_gpu?: number }).tput_per_gpu,
        ),
        value: Number((p.datum as { y?: unknown }).y),
        datum: p.datum as unknown as Record<string, unknown>,
      }))
      .filter((p) => within(p, b));
  const bars = [...svg.querySelectorAll<SVGRectElement>('rect.bar')];
  const horizontalBars = bars.length > 1 && bars.every((bar) => bar.x.baseVal.value === 0);
  return [...svg.querySelectorAll<SVGGraphicsElement>('.dot-group > .visible-shape, rect.bar')]
    .flatMap((node) => {
      const rect = node.getBoundingClientRect();
      if (!rect.width || !rect.height || Number(getComputedStyle(node).opacity) <= floor) return [];
      const bar = node.matches('rect.bar');
      const datum = (node as SVGGraphicsElement & { __data__?: Record<string, unknown> }).__data__;
      return [
        {
          value: Number(datum?.y),
          datum,
          x: rect.left + rect.width * (bar && horizontalBars ? 1 : 0.5) - b.x,
          y: rect.top + (bar && !horizontalBars ? 0 : rect.height / 2) - b.y,
          name:
            nameOf((node as SVGGraphicsElement & { __data__?: unknown }).__data__) ||
            (node.getAttribute('aria-label') ?? node.querySelector('title')?.textContent ?? ''),
          shape: node.dataset.shapeKey,
          barLength: bar ? (horizontalBars ? rect.width : rect.height) : undefined,
        },
      ];
    })
    .filter((p) => within(p, b));
}

function spot(
  anchor: XY,
  b: Bounds,
  dimensions: { w: number; h: number },
  avoid: XY[],
  labels: Bounds[],
  placed: Spot[],
  below = false,
): Spot {
  const { w, h } = dimensions;
  let best = { x: 0, y: 0, w, h };
  let penalty = Infinity;
  const offsets = [-0.5, 0.22, -1.22, 0.88, -1.88, 1.54, -2.54, 2.2, -3.2];
  for (const step of [0, 12, 26, 44, 65, 100, 145]) {
    for (const delta of offsets) {
      for (const lower of below ? [true, false] : [false, true]) {
        const x = clamp(anchor.x + delta * w, 4, b.w - w - 4);
        const y = clamp(anchor.y + (lower ? 9 + step : -h - 8 - step), 3, b.h - h - 3);
        const collision = avoid.some(
          (p) => p.x > x - 3 && p.x < x + w + 3 && p.y > y - 3 && p.y < y + h + 3,
        );
        const labelCollision = labels.some(
          (q) => q.x + q.w > x && q.x < x + w && q.y + q.h > y && q.y < y + h,
        );
        const actorCollision = placed.some(
          (q) => q.x + q.w + 4 > x && q.x - 4 < x + w && q.y + q.h + 4 > y && q.y - 4 < y + h,
        );
        const score =
          dist(anchor, { x: x + w / 2, y: y + (lower ? 0 : h) }) +
          Number(collision) * 2_000 +
          Number(labelCollision) * 4_000 +
          Number(actorCollision) * 1_000;
        if (score < penalty) {
          penalty = score;
          best = { x, y, w, h };
        }
      }
    }
    if (penalty < 45) break;
  }
  // Crowded corner (all labels on, a phone plot): search the whole plot for the nearest clear seat.
  if (penalty >= 1_000) {
    for (let y = 3; y <= b.h - h - 3; y += 12) {
      for (let x = 4; x <= b.w - w - 4; x += 12) {
        if (
          avoid.some((p) => p.x > x - 3 && p.x < x + w + 3 && p.y > y - 3 && p.y < y + h + 3) ||
          labels.some(
            (q) => q.x + q.w + 2 > x && q.x - 2 < x + w && q.y + q.h + 2 > y && q.y - 2 < y + h,
          ) ||
          placed.some(
            (q) => q.x + q.w + 4 > x && q.x - 4 < x + w && q.y + q.h + 4 > y && q.y - 4 < y + h,
          )
        )
          continue;
        const score = 1_000 + dist(anchor, { x: x + w / 2, y: y + h / 2 });
        if (score < penalty) {
          penalty = score;
          best = { x, y, w, h };
        }
      }
    }
  }
  return best;
}

const overlaps = (a: Bounds, q: Bounds, pad = 0) =>
  q.x + q.w + pad > a.x && q.x - pad < a.x + a.w && q.y + q.h + pad > a.y && q.y - pad < a.y + a.h;

interface Box {
  x: number;
  y: number;
  w: number;
  h: number;
}
/** Overlap area of two boxes, in px². */
// Fractions centre a part on that axis; whole numbers are offsets in px.
const partAt = (v: number, span: number, size: number) => (v > 0 && v < 1 ? (span - size) * v : v);
const area = (a: Box, q: Box) =>
  Math.max(0, Math.min(a.x + a.w, q.x + q.w) - Math.max(a.x, q.x)) *
  Math.max(0, Math.min(a.y + a.h, q.y + q.h) - Math.max(a.y, q.y));
/** A sprite's layout size, untouched by any running transform. */
const spriteSize = (el: HTMLElement) => ({
  w: el.offsetWidth || parseFloat(el.style.width) || 30,
  h: el.offsetHeight || parseFloat(el.style.height) || 36,
});
/** A medal's box grown by its pop's 1.18 overshoot (with a little margin), about its centre. */
const popBox = (b: Box): Box => ({
  x: b.x - b.w * 0.1,
  y: b.y - b.h * 0.1,
  w: b.w * 1.2,
  h: b.h * 1.2,
});

interface Mover {
  route: XY[];
  duration: number;
  run: Animation;
  w: number;
  h: number;
  /** Anchor of the element box relative to the route point, as fractions of its size. */
  ax: number;
  ay: number;
}
const movers = new WeakMap<Element, Mover>();
/** Echo 419 sits down at this scale beside the walking crew. */
const ECHO_REST = 0.62;

function moverBox(el: Element): Spot | undefined {
  const mover = movers.get(el);
  const time = Number(mover?.run.currentTime ?? 0);
  if (!mover || mover.route.length === 0) return undefined;
  const progress = clamp(time / mover.duration, 0, 1) * (mover.route.length - 1);
  const i = Math.floor(progress);
  const a = mover.route[i]!;
  const c = mover.route[Math.min(i + 1, mover.route.length - 1)]!;
  const x = a.x + (c.x - a.x) * (progress - i);
  const y = a.y + (c.y - a.y) * (progress - i);
  return {
    x: x - mover.w * mover.ax,
    y: y - mover.h * mover.ay,
    w: mover.w,
    h: mover.h,
  };
}

function axisSignature(svg: SVGSVGElement) {
  return [...svg.querySelectorAll('.tick text')].map((t) => t.textContent).join('|');
}

/** Layer-space box of a placed caption or medal (recorded when it was placed, at full scale). */
function placedBox(n: HTMLElement) {
  const b = n.dataset.haloBox?.split(',').map(Number);
  return b?.length === 4 ? { x: b[0]!, y: b[1]!, w: b[2]!, h: b[3]! } : undefined;
}

function clash(
  p: { x: number; y: number; w: number; h: number },
  q: { x: number; y: number; w: number; h: number },
) {
  return p.x < q.x + q.w + 4 && q.x < p.x + p.w + 4 && p.y < q.y + q.h + 4 && q.y < p.y + p.h + 4;
}

function stroke(points: XY[], className: string) {
  const map = document.createElementNS(svgNs, 'path');
  map.setAttribute(
    'd',
    points.map(({ x, y }, i) => `${i ? 'L' : 'M'}${x.toFixed(1)} ${y.toFixed(1)}`).join(' '),
  );
  map.setAttribute('class', className);
  return map;
}

function plotConfiguration() {
  const route = location.pathname.match(
    /\/infx\/(?<family>inference|historical)(?:\/(?<slug>[^/]+))?\/?$/,
  )?.groups;
  const params = new URLSearchParams(location.search);
  return {
    family: route?.family ?? location.pathname,
    signature: [
      params.get('g_model') ?? route?.slug ?? params.get('model'),
      params.get('i_xmetric'),
      params.get('i_metric'),
      params.get('g_metric'),
    ].join('|'),
  };
}

function legendBoxes(svg: SVGSVGElement) {
  const sel = '[data-slot="chart-legend-wrapper"] input[type="checkbox"][id^="checkbox-"]';
  for (let n: Element | null = svg.parentElement; n && n !== document.body; n = n.parentElement)
    if (n.querySelector(sel)) return [...n.querySelectorAll<HTMLInputElement>(sel)];
  return [];
}

function legendOn(svg: SVGSVGElement) {
  const boxes = legendBoxes(svg);
  return boxes.length > 0 ? boxes.filter((b) => b.checked).length : undefined;
}
function legendName(svg: SVGSVGElement) {
  const box = legendBoxes(svg).find((b) => b.checked);
  return box?.labels?.[0]?.getAttribute('title') ?? undefined;
}

const axesOf = (svg: SVGSVGElement) =>
  [
    svg.querySelector('.x-axis-label')?.textContent ?? '',
    svg.querySelector('.y-axis-label')?.textContent ?? '',
  ] as const;
const slotOf = (svg: SVGSVGElement) => [...document.querySelectorAll(liveCharts)].indexOf(svg);

/** Whether a screen box would lie over a stock control, a table or a chart. */
function overStock(r: Box, self: Element) {
  for (const n of document.querySelectorAll(
    `button, a[href], select, input, textarea, table, [role="combobox"], [role="switch"], [role="tab"], [role="radio"], [role="checkbox"], [role="slider"], [role="grid"], [role="listbox"], [role="dialog"], ${liveCharts}`,
  )) {
    if (self.contains(n)) continue;
    const q = n.getBoundingClientRect();
    if (
      q.width > 0 &&
      q.height > 0 &&
      q.left < r.x + r.w &&
      q.right > r.x &&
      q.top < r.y + r.h &&
      q.bottom > r.y
    )
      return true;
  }
  return false;
}

/** The model the page's selector shows. */
function modelOf() {
  return document.querySelector('[data-testid="model-selector"]')?.textContent?.trim() ?? '';
}

/** Runs once the frame now being prepared has been painted. */
function afterPaint(run: () => void) {
  requestAnimationFrame(() => window.setTimeout(run, 0));
}
/** Takes a node off the page and ends its own animations (their listeners tidy up after it). */
function retire(node: Element) {
  const running = node.getAnimations();
  node.remove();
  for (const animation of running) animation.cancel();
}
/** A ratio as the captions print it: 2.31, 14.2, 118. */
const times = (v: number) => (v >= 100 ? v.toFixed(0) : v >= 10 ? v.toFixed(1) : v.toFixed(2));
/** Room for a reading card: under the sticky header and wholly on screen. */
const fits = (top: number, room: number) => top >= 64 && top + room <= innerHeight - 4;
/** The precision a run was measured at, as the stock menu names it. */
const precisionOf = (p: Contact) => String(p.datum?.precision ?? '');
const precisionTag = (list: string[]) => list.map((q) => q.toUpperCase()).join(' + ');

export function mountHaloCast(zh: boolean) {
  const copy = (en: string, cn: string) => (zh ? cn : en);
  /**
   * Chinese lines: a word (最佳, 并发) is never split across two lines. Each all-Han word of
   * two or more characters is set in its own no-wrap span; the text itself is unchanged.
   */
  let words: Intl.Segmenter | undefined;
  const han = /^\p{Script=Han}{2,}$/u;
  function unsplit(text: string): string | DocumentFragment {
    if (!zh || typeof Intl.Segmenter !== 'function') return text;
    words ??= new Intl.Segmenter('zh', { granularity: 'word' });
    const out = document.createDocumentFragment();
    let run = '';
    for (const { segment } of words.segment(text)) {
      if (!han.test(segment)) {
        run += segment;
        continue;
      }
      if (run) out.append(run);
      run = '';
      const word = document.createElement('span');
      word.className = 'halo-word';
      word.textContent = segment;
      out.append(word);
    }
    if (run) out.append(run);
    return out;
  }
  const reduced = matchMedia('(prefers-reduced-motion: reduce)');
  const contrast = matchMedia('(forced-colors: active)');
  const mobile = matchMedia('(max-width: 640px)');
  const channel = { current: null as HTMLAudioElement | null };
  let gameOpen = false;
  let lastVoice = 0;
  /** Set while a piece is shown by scrolling it into view: no clip, no cue. */
  let hushed = false;
  let drawnAtLegendClick: { at: number; keys: Set<string> } | undefined;
  let scene: HTMLElement | undefined;
  let frame = 0;
  let idle = 0;
  let resizeTimer = 0;
  let verificationTimer = 0;
  let driveQueued = false;
  let cursor: XY | undefined;
  /** Axis titles last seen, by chart position (a chart remounted on a mode change keeps it). */
  const axesSeen = new Map<number, readonly [string, string]>();
  const stages = new Map<
    SVGSVGElement,
    {
      box: Bounds;
      layer: HTMLDivElement;
      art: SVGSVGElement;
      status: HTMLElement;
      actors: Map<Role, HTMLImageElement>;
      animations: Set<Animation>;
      paths: Frontier[];
      contacts: Contact[];
      labels: Bounds[];
      revision: string;
      winner: string;
      commsUntil: number;
      commsTimer?: number;
      /** When the line the strip shows, and the one waiting behind it, were made. */
      commsAt?: number;
      queuedAt?: number;
      /** The plot's revision and the time when the strip went to its line between readings. */
      standRevision?: string;
      standAt?: number;
      // Screen readers hear the visitor's own comms lines; patrol chatter stays silent.
      live: HTMLElement;
      marker?: HTMLElement;
      lock?: Contact;
      burst?: Animation;
      /** Plot origin in page coordinates, so hover never reads layout. */
      origin: XY;
      spots: Map<Element, Spot>;
      leader?: Contact;
      tracker?: HTMLElement;
      shield?: HTMLElement;
      lastPin?: { at: number; point: Contact };
      /** Unit printed after the y-axis title, e.g. tok/$; the tooltip shows the same unit. */
      unit: string;
      /** Scenario (ISL/OSL) the markers were drawn for, and that scenario's leader. */
      sequence?: string;
      carrier?: Contact;
      yTitle?: string;
      logScale?: boolean;
      /** Continuous walks along the plotted series; never counted as a set piece. */
      patrols: Set<Animation>;
      patrolling: Set<Element>;
      hog?: HTMLElement;
      /** Kig-Yar sniper perched on the plot while a plotted run's P90 TTFT is over 5x its median. */
      jackal?: HTMLImageElement;
      jackalKey?: string;
      /** Hunter pair standing on two series whose best values are within 3%. */
      hunters?: HTMLImageElement[];
      hunterKey?: string;
      /** Where each Hunter stands (its own series), and the bond tether drawn between them. */
      hunterStand?: XY[];
      hunterBond?: SVGPathElement;
      /** Zoomed into a window with no measured points: the squad has regrouped on the x-axis. */
      regrouped?: boolean;
      squadTimer?: number;
      /** Squad reports queued and not yet made, and the squads as last seated (what a report reads). */
      squadOwed?: { hunter: boolean; jackal: boolean };
      squadNow?: { pair?: Contact[]; gap: number; tail?: Contact };
      /** Last seen state of the stock Optimal Only switch. */
      optimal?: boolean;
      /** Halo multi-kill chain: distinct pins, each inside four seconds of the one before. */
      streak?: { at: number; points: Contact[] };
      seriesCount?: number;
      /** Distinct points pinned on this plot, for the spree medals. */
      spree?: Contact[];
      /** Standings strip in the band a tall legend leaves under the x-axis title. */
      board?: HTMLElement;
      boardKey?: string;
    }
  >();
  // Values print in the stock tooltip's short form (formatHoverValue in tooltipUtils.ts):
  // 5.29M, 154.6K, 650, 65.6, 1.84, with the live axis unit appended by valueOf.
  const reading4 = {
    format(value: number) {
      if (!Number.isFinite(value)) return String(value);
      const abs = Math.abs(value);
      if (abs >= 1e9) return `${(value / 1e9).toFixed(2)}B`;
      if (abs >= 1e6) return `${(value / 1e6).toFixed(2)}M`;
      if (abs >= 1e4) return `${(value / 1e3).toFixed(1)}K`;
      if (abs >= 100) return value.toFixed(0);
      if (abs >= 10) return value.toFixed(1);
      return String(Number.parseFloat(value.toFixed(2)));
    },
  };
  const valueOf = (s: { unit: string }, p?: Contact) =>
    p?.value !== undefined && Number.isFinite(p.value)
      ? `${reading4.format(p.value)}${s.unit ? ` ${s.unit}` : ''}`
      : '';
  type Stage = typeof stages extends Map<SVGSVGElement, infer T> ? T : never;
  const animations = new Set<Animation>();

  /** Until when a visitor's own line (not chatter or a seat-time reading) keeps the channel. */
  const visitorLineUntil = new WeakMap<Stage, number>();
  /** `quiet`: shown like any line but not mirrored to the live region (seat-time readings). */
  function comms(stage: Stage, line: string, hold = 0, ambient = false, quiet = false): boolean {
    const now = performance.now();
    // Idle patrol chatter and seat-time readings never displace a visitor's own line, held,
    // waiting or just shown (Craig's watch line, which follows the overshield reading on a pin).
    if (
      (ambient || quiet) &&
      (now < stage.commsUntil || stage.commsTimer || now < (visitorLineUntil.get(stage) ?? 0))
    )
      return false;
    window.clearTimeout(stage.commsTimer);
    stage.commsTimer = undefined;
    if (hold) stage.commsUntil = now + hold;
    else if (now < stage.commsUntil) {
      // A line that arrives while another holds (Craig's watch after a phone tap) follows it.
      stage.queuedAt = now;
      stage.commsTimer = window.setTimeout(
        () => {
          stage.commsTimer = undefined;
          if (stage.status.isConnected && !document.hidden) comms(stage, line, 0, false, quiet);
        },
        stage.commsUntil - now + 40,
      );
      return false;
    }
    stage.status.replaceChildren(unsplit(line));
    stage.status.dataset.haloValue = line;
    delete stage.status.dataset.haloReading;
    delete stage.status.dataset.haloStale;
    delete stage.status.dataset.haloStanding;
    stage.commsAt = now;
    cited.set(stage.status, citesOf(stage, line));
    if (!ambient && !quiet) {
      visitorLineUntil.set(stage, now + Math.max(hold, 5000));
      if (stage.live.textContent !== line) stage.live.textContent = line;
    }
    return true;
  }

  /** The caption guard's timer while it is between looks (see castMoving). */
  let guardWait = 0;
  function track(animation: Animation, stage?: Stage) {
    animations.add(animation);
    stage?.animations.add(animation);
    // A sprite already standing aside keeps standing aside through a fade that starts on it.
    const target = animation.effect instanceof KeyframeEffect ? animation.effect.target : null;
    if (
      target instanceof HTMLElement &&
      target.dataset.stepAside !== undefined &&
      setsOpacity(animation)
    )
      target.dataset.stepAside = 'held';
    if (document.hidden) animation.pause();
    // A move that starts while the caption guard is between looks is followed from its start.
    else wakeGuard();
    const cleanup = () => {
      animations.delete(animation);
      stage?.animations.delete(animation);
    };
    animation.addEventListener('finish', cleanup, { once: true });
    animation.addEventListener('cancel', cleanup, { once: true });
    return animation;
  }

  /**
   * Every reading is bound to the state it was computed for. `born` is when each one was made
   * and `stateAt` when the visitor last used a stock control or moved the plot's window. When
   * that changes the controls' state, everything made before it leaves in the same frame: the
   * captions, set pieces, effects and medals on the plot, the phone reading card, the relay
   * line, a reading still waiting for the plot, and the comms line. What the change itself
   * brings up is made after it, and stays.
   */
  const born = new WeakMap<object, number>();
  /** The plotted values and series names a line prints, checked again whenever the plot is re-read. */
  const cited = new WeakMap<object, string[]>();
  let stateAt = 0;
  let validSince = 0;
  let controls = new Map<string, string>();
  const controlKinds =
    '[role="switch"], [role="tab"], [role="radio"], [role="combobox"], [aria-pressed], input, select';
  function readControls() {
    const out = new Map<string, string>();
    let n = 0;
    for (const node of document.querySelectorAll<HTMLElement>(
      `main :is(${controlKinds}), [role="dialog"] :is(${controlKinds})`,
    )) {
      n += 1;
      if (node.closest('.halo-cast-host')) continue;
      const key = node.id || node.dataset.testid || node.getAttribute('aria-label') || `#${n}`;
      out.set(
        key,
        node instanceof HTMLInputElement
          ? node.type === 'checkbox' || node.type === 'radio'
            ? String(node.checked)
            : node.value
          : node instanceof HTMLSelectElement
            ? node.value
            : node.getAttribute('role') === 'combobox'
              ? (node.textContent ?? '')
              : (node.getAttribute('aria-checked') ??
                node.getAttribute('aria-selected') ??
                node.getAttribute('aria-pressed') ??
                ''),
      );
    }
    out.set(
      'legend',
      String(Boolean(document.querySelector('[data-testid="legend-close-button"]'))),
    );
    // The run date shows in a button, not a form control.
    out.set(
      'run-date',
      document.querySelector('main [data-slot="date-field"] [id$="-value"]')?.textContent ?? '',
    );
    return out;
  }
  /** A timer for something a control brought about: dropped if the state has changed since. */
  function later(run: () => void, ms: number) {
    const made = performance.now();
    return window.setTimeout(() => {
      if (made >= validSince) run();
    }, ms);
  }
  const momentNodes =
    '.halo-cast-caption, .halo-piece, .halo-fx, .halo-double-kill, .halo-hammer-wave, .halo-jackal-hit, .halo-grunt-party';
  const momentArt = '.halo-fx-beam, .halo-fx-glassing, .halo-fx-lunge, .halo-fx-tentacle';
  const standWait = 1200;
  /** The comms strip between readings: a line that prints nothing from the plot. */
  function standBy(s: Stage) {
    window.clearTimeout(s.commsTimer);
    s.commsTimer = undefined;
    s.commsUntil = 0;
    visitorLineUntil.delete(s);
    comms(
      s,
      copy(
        'CORTANA · Settings changed. Reading the plot again.',
        '科塔娜 · 设置已更改。正在重新读取图表。',
      ),
      0,
      false,
      true,
    );
    s.status.dataset.haloStanding = '';
    s.live.textContent = '';
    s.standRevision = s.revision;
    s.standAt = performance.now();
    window.setTimeout(schedule, standWait + 30);
  }
  function retireBefore(before: number, only?: Stage) {
    const old = (node: object) => (born.get(node) ?? 0) < before;
    for (const s of stages.values()) {
      if (only && s !== only) continue;
      for (const node of s.layer.querySelectorAll<HTMLElement>(momentNodes)) {
        const key = node.dataset.haloCaption;
        if (!old(node) || (key !== undefined && (seatCaptions.has(key) || key === 'empty')))
          continue;
        if (key !== undefined) s.art.querySelector(`[data-halo-leader="${key}"]`)?.remove();
        retire(node);
      }
      for (const node of s.art.querySelectorAll(momentArt)) if (old(node)) node.remove();
      if (s.commsTimer && (s.queuedAt ?? 0) < before) {
        window.clearTimeout(s.commsTimer);
        s.commsTimer = undefined;
      }
      if (!s.status.dataset.haloStale && (s.commsAt ?? 0) < before) standBy(s);
      // Pins were counted on the plot as it was.
      if ((s.lastPin?.at ?? before) < before) {
        s.spree = [];
        s.streak = undefined;
        s.lastPin = undefined;
      }
    }
    for (const node of document.querySelectorAll('.halo-legend-reading, .halo-reading-relay'))
      if (old(node)) retire(node);
    if (heldReading && heldReading.at < before) heldReading = undefined;
    if (waiting && waiting.made < before) waiting = undefined;
    if (scene?.querySelector('small') && old(scene)) {
      retire(scene);
      scene = undefined;
    }
  }
  /** The controls' state against the last look; a change retires what was made before it. */
  function checkState() {
    const now = readControls();
    let changed = false;
    for (const [key, value] of now) {
      const had = controls.get(key);
      if (had !== undefined && had !== value) {
        changed = true;
        break;
      }
    }
    controls = now;
    if (!changed) return;
    validSince = stateAt;
    retireBefore(stateAt);
    schedule();
  }
  let stateFrame = 0;
  /** The visitor used a stock control outside the plot: its effect is looked for from now on. */
  function activation(event: Event) {
    const target = event.target;
    if (target instanceof Element && target.closest('.halo-cast-host, header, footer')) return;
    if (
      event.type === 'keydown' &&
      !(
        target instanceof Element &&
        target.closest(
          `${controlKinds}, [role="option"], [role="menuitem"], [role="listbox"], button`,
        )
      )
    )
      return;
    controls = readControls();
    stateAt = performance.now();
    cancelAnimationFrame(stateFrame);
    stateFrame = requestAnimationFrame(checkState);
    turnWatch();
  }
  /** A change that lands after its activation (a selection the page applies a moment later). */
  const stateWatch = new MutationObserver((records) => {
    if (performance.now() - stateAt > 4000) return;
    if (
      records.every((r) => {
        const el = r.target instanceof Element ? r.target : r.target.parentElement;
        return !el || el.closest('.halo-cast-host, svg') !== null;
      })
    )
      return;
    checkState();
  });
  /** Values and series a line prints that are on the plot now. */
  function citesOf(s: Stage, text: string) {
    if (!/\d/.test(text)) return [];
    const out = new Set<string>();
    const whole = (token: string) => {
      const at = text.indexOf(token);
      return at !== -1 && !(at > 0 && /[\w.]/.test(text[at - 1]!));
    };
    for (const p of drawnRuns(s)) {
      const value = valueOf(s, p);
      if (value && whole(value)) out.add(value);
      if (p.name && whole(p.name)) out.add(p.name);
    }
    return [...out];
  }
  /** The plot has been re-read: a line citing a value or series no longer drawn is retired. */
  function recheck(s: Stage) {
    const bound: [Element, string[]][] = [];
    const add = (node: Element | null | undefined) => {
      const list = node && cited.get(node);
      if (node && list && list.length > 0) bound.push([node, list]);
    };
    for (const node of s.layer.querySelectorAll<HTMLElement>('.halo-cast-caption')) {
      if (node.dataset.haloCaption !== 'empty') add(node);
    }
    document.querySelectorAll('.halo-legend-reading, .halo-reading-relay').forEach(add);
    if (!s.status.dataset.haloStale) add(s.status);
    if (bound.length === 0 && !heldReading) return;
    const have = new Set<string>();
    for (const p of drawnRuns(s)) {
      have.add(valueOf(s, p));
      have.add(p.name);
    }
    if (have.size === 0) return;
    const gone = (list: string[]) => list.some((token) => !have.has(token));
    if (heldReading && gone(heldReading.cites)) heldReading = undefined;
    let moment = false;
    for (const [node, list] of bound) {
      if (!gone(list)) continue;
      if (node === s.status) standBy(s);
      else if (node instanceof HTMLElement && node.matches('.halo-cast-caption')) {
        // A squad's caption leaves alone: the squad still stands, and reports again once re-seated.
        const key = node.dataset.haloCaption ?? '';
        if (seatCaptions.has(key)) dropCaption(s, key, node);
        else moment = true;
      } else retire(node);
    }
    // A caption leaves with the piece, effects and medal of its moment.
    if (moment) {
      const strip = s.commsAt;
      s.commsAt = Infinity;
      retireBefore(performance.now(), s);
      s.commsAt = strip;
    }
  }

  function speak(clip: Parameters<typeof playHaloClip>[0]) {
    if (hushed || gameOpen || document.hidden || !haloGesture() || !haloEffectsEnabled()) return;
    const now = performance.now();
    if (now - lastVoice < 600) return;
    lastVoice = now;
    playHaloClip(clip, channel);
  }
  /**
   * A set piece's recorded line: it lets a crew line that has just started finish, then plays
   * if its piece still stands. Another crew line may start while it waits, so it waits again
   * (three times at most). A piece that came up on a scroll, not an activation, stays silent.
   */
  function pieceLine(s: Stage, key: string, clip: Parameters<typeof playHaloClip>[0], tries = 3) {
    if (hushed) return;
    const wait = Math.max(0, 1500 - (performance.now() - lastVoice));
    if (wait === 0) {
      speak(clip);
      return;
    }
    if (tries <= 0) return;
    window.setTimeout(() => {
      if (s.layer.isConnected && s.layer.querySelector(`[data-halo-piece="${key}"]`))
        pieceLine(s, key, clip, tries - 1);
    }, wait + 8);
  }

  /** The same for a reading printed at the control that was tapped: its card must still show. */
  function readingLine(kind: string, clip: Parameters<typeof playHaloClip>[0], tries = 3) {
    if (hushed) return;
    const wait = Math.max(0, 1500 - (performance.now() - lastVoice));
    if (wait === 0) {
      speak(clip);
      return;
    }
    if (tries <= 0) return;
    window.setTimeout(() => {
      if (document.querySelector(`.halo-legend-reading[data-halo-reading="${kind}"]`))
        readingLine(kind, clip, tries - 1);
    }, wait + 8);
  }

  function pageMoment(kind: 'entry' | 'export' | 'reset' | 'survive', payload = '') {
    if (document.hidden || contrast.matches) return;
    scene?.remove();
    const node = document.createElement('div');
    node.className = 'halo-cast-page no-export';
    node.dataset.haloMoment = kind;
    node.setAttribute('aria-hidden', 'true');
    const label = document.createElement('b');
    label.textContent =
      kind === 'entry'
        ? copy('UNSC · INSTALLATION 04', 'UNSC · 04 号设施')
        : kind === 'export'
          ? copy('CAIRO STATION · RETURN TO SENDER', '开罗空间站 · 原物奉还')
          : kind === 'reset'
            ? copy('RING REACQUIRED · NAVIGATION RESET', '重新捕获环带 · 导航已重置')
            : copy('CURRENT OBJECTIVE: SURVIVE', '当前目标：生存');
    const file =
      kind === 'survive' ? 'noble-six' : kind === 'reset' ? 'pelican-skiff' : 'spartan-117';
    node.append(picture(file), label);
    if (kind === 'export') {
      const bomb = document.createElement('i');
      bomb.className = 'halo-cairo-bomb';
      node.append(bomb);
    }
    if (payload) {
      const detail = document.createElement('small');
      detail.textContent = payload;
      label.append(detail);
    }
    if (kind === 'entry' && /\/infx\/|\/ubench/i.test(location.pathname))
      node.dataset.haloApproach = 'chart';
    // Placed first in <body>: if focus is dropped while this scene is up (an export menu closing),
    // the browser's Tab starting point then falls before the header instead of past the page end.
    document.body.prepend(node);
    born.set(node, performance.now());
    scene = node;
    const cue = track(
      node.animate(
        [{ opacity: 0 }, { opacity: 1, offset: 0.2 }, { opacity: 1, offset: 0.72 }, { opacity: 0 }],
        { duration: reduced.matches ? 2400 : 3600, easing: 'ease-out' },
      ),
    );
    cue.addEventListener('finish', () => {
      node.remove();
      if (scene === node) scene = undefined;
    });
  }

  /** Where Echo 419 sets down on the leading series: a stretch clear of drawn labels and markers. */
  function echoPad(stage: Stage, w: number, h: number) {
    const route = [...(stage.paths[0]?.points ?? [])].sort((a, b) => a.x - b.x);
    if (route.length < 3) return { route, at: route.length - 1 };
    const scale = ECHO_REST;
    let at = Math.round((route.length - 1) * 0.85);
    let best = Infinity;
    for (let i = Math.round((route.length - 1) * 0.55); i < route.length; i++) {
      const p = route[i]!;
      const box = {
        x: p.x - (w * scale) / 2,
        y: p.y - h * scale * 0.84,
        w: w * scale,
        h: h * scale,
      };
      if (box.x < 2 || box.x + box.w > stage.box.w - 2 || box.y < 2) continue;
      let cost = Math.abs(i / (route.length - 1) - 0.85) * 40;
      for (const r of stage.labels) if (overlaps(box, r, 3)) cost += 1_000;
      for (const q of stage.contacts)
        if (q.x > box.x && q.x < box.x + box.w && q.y > box.y && q.y < box.y + box.h) cost += 60;
      for (const spotted of stage.spots.values()) if (overlaps(box, spotted)) cost += 200;
      if (cost < best) {
        best = cost;
        at = i;
      }
    }
    return { route, at };
  }
  const echoRest = (p: XY) =>
    `translate(${p.x}px,${p.y}px) translate(-50%,-84%) scale(${ECHO_REST})`;
  /** Echo 419 stays on the chart once landed; a new plot sets it down again on the new lead line. */
  function settleEcho(stage: Stage) {
    let bird = stage.layer.querySelector<HTMLImageElement>('.halo-echo-419');
    if (!bird && reduced.matches && stage.paths[0]) {
      bird = picture('pelican-skiff', 'halo-echo-419');
      bird.dataset.chartCast = 'echo-419';
      stage.layer.append(bird);
    }
    if (!bird || (bird.dataset.haloResting !== '1' && !reduced.matches)) return;
    // Layout size, untouched by the landing scale.
    const width = bird.offsetWidth;
    const height = bird.offsetHeight;
    if (!width || !height) return;
    const { route, at } = echoPad(stage, width, height);
    const p = route[at];
    if (!p) return;
    bird.dataset.haloResting = '1';
    bird.dataset.haloStand = stage.paths[0]?.name || 'line';
    bird.style.transform = echoRest(p);
    movers.delete(bird);
    stage.spots.set(bird, {
      x: p.x - width * ECHO_REST * 0.5,
      y: p.y - height * ECHO_REST * 0.84,
      w: width * ECHO_REST,
      h: height * ECHO_REST,
    });
  }

  function fly(stage: Stage, ambient = false) {
    const points = stage.paths[0]?.points;
    if (
      !points?.length ||
      gameOpen ||
      document.hidden ||
      reduced.matches ||
      stage.animations.size >= 2
    )
      return;
    let bird = stage.layer.querySelector<HTMLImageElement>('.halo-echo-419');
    if (bird && bird.dataset.haloResting !== '1') return;
    if (!bird) {
      bird = picture('pelican-skiff', 'halo-echo-419');
      bird.dataset.chartCast = 'echo-419';
      stage.layer.append(bird);
    }
    const resting = bird.dataset.haloResting === '1';
    delete bird.dataset.haloResting;
    stage.spots.delete(bird);
    const w = bird.offsetWidth;
    const h = bird.offsetHeight;
    const { route: line, at } = echoPad(stage, w, h);
    // Lifts off (or comes in from the left edge), flies the lead curve, and sets down on it.
    // A landed bird lifts off its pad, loops back along the curve and sets down on the pad again.
    const start = resting ? Math.round(at * 0.3) : 0;
    const leg = line.slice(start, at + 1);
    const route = resting ? [...leg.toReversed(), ...leg.slice(1)] : leg;
    if (route.length < 2) return;
    const frames = route.map((p, i) => {
      const next = route[Math.min(i + 1, route.length - 1)]!;
      const face = next.x < p.x - 0.5 ? -1 : 1;
      const bank =
        i === route.length - 1
          ? 0
          : Math.max(
              -21,
              Math.min(
                21,
                (Math.atan2((next.y - p.y) * face, Math.max(1, Math.abs(next.x - p.x))) * 180) /
                  Math.PI,
              ),
            );
      return {
        transform: `translate(${p.x}px,${p.y}px) translate(-50%,-84%) rotate(${bank * face}deg) scale(${face}, 1)`,
        opacity: i === 0 && !resting ? 0 : 1,
      };
    });
    if (resting) frames[0] = { transform: echoRest(route[0]!), opacity: 1 };
    frames[frames.length - 1] = {
      transform: echoRest(route.at(-1)!),
      opacity: 1,
    };
    const flyBy = track(bird.animate(frames, { duration: 3450, easing: 'ease-in-out' }), stage);
    movers.set(bird, {
      route,
      duration: 3450,
      run: flyBy,
      w,
      h,
      ax: 0.5,
      ay: 0.84,
    });
    const land = () => {
      if (!bird.isConnected) return;
      bird.dataset.haloResting = '1';
      settleEcho(stage);
    };
    flyBy.addEventListener('finish', land, { once: true });
    flyBy.addEventListener('cancel', land, { once: true });
    comms(
      stage,
      stage.winner
        ? copy(
            `CORTANA · Lead contact: ${stage.winner}. Echo 419, set us down.`,
            `科塔娜 · 领先目标：${stage.winner}。回声 419，请着陆。`,
          )
        : copy(
            'CORTANA · Frontier acquired. Echo 419, set us down.',
            '科塔娜 · 已捕获前沿。回声 419，请着陆。',
          ),
      0,
      ambient,
    );
    speak('cortana-map');
  }

  function markPath(stage: Stage, mode = 'lock') {
    const curves = mode === 'lock' ? stage.paths.slice(0, 4) : stage.paths.slice(0, 1);
    stage.art.querySelectorAll('.halo-live-lock').forEach((n) => n.remove());
    for (const { points } of curves) {
      stage.art.append(stroke(points, 'halo-live-lock'));
    }
  }

  function warthog(stage: Stage, chase = false) {
    if (reduced.matches || document.hidden || stage.animations.size >= 2) return;
    // Never drives under a live medal.
    if (stage.layer.querySelector('.halo-double-kill')) return;
    const hog = picture('m12-halo3', 'halo-chart-warthog');
    stage.layer.append(hog);
    const route =
      chase && stage.paths[0]
        ? stage.paths[0].points
        : Array.from({ length: 19 }, (_, i) => ({
            x: -45 + ((stage.box.w + 95) * i) / 18,
            y: stage.box.h - 7,
          }));
    const { width, height } = hog.getBoundingClientRect();
    const run = track(
      hog.animate(
        // Passing art: fully opaque the whole way; it clears any label within about a second.
        route.map(({ x, y }) => ({
          transform: `translate(${x}px,${y}px) translate(-50%,-95%)`,
          opacity: 1,
        })),
        { duration: 2600, easing: 'cubic-bezier(.2,.6,.55,1)' },
      ),
      stage,
    );
    movers.set(hog, {
      route,
      duration: 2600,
      run,
      w: width,
      h: height,
      ax: 0.5,
      ay: 0.95,
    });
    run.addEventListener('finish', () => hog.remove(), { once: true });
    run.addEventListener('cancel', () => hog.remove(), { once: true });
  }

  // The resting cast lives on the plotted series: walking, climbing, hopping between lines, and the
  // Warthog driving one of them, round the clock. Reduced motion keeps everyone standing on a line.
  function walkLines(
    s: Stage,
    lineOf: Partial<Record<Role, [Frontier | undefined, number]>>,
    minor: boolean,
  ) {
    s.patrols.forEach((a) => a.cancel());
    s.patrols.clear();
    s.patrolling.clear();
    const lines = s.paths.filter((p) => p.points.length >= 3);
    if (!s.hog && lines.length > 0) {
      s.hog = picture('m12-halo3', 'halo-chart-warthog halo-line-hog');
      s.hog.dataset.chartCast = 'warthog';
      s.layer.append(s.hog);
    }
    const nearestOn = (line: Frontier, p: XY) =>
      line.points.reduce((best, q) => (dist(q, p) < dist(best, p) ? q : best));
    const leg = (line: Frontier, from: number, to: number) => {
      const n = line.points.length - 1;
      return line.points.slice(Math.round(n * from), Math.round(n * to) + 1);
    };
    const routeFor = (id: Role, line: Frontier): XY[][] => {
      const other = lines.find((l) => l !== line);
      if (id === 'master-chief') return [leg(line, 0.05, 0.62)];
      if (id === 'arbiter' && other) {
        // Walks the rival series, then jumps onto the leader's line for a face-off and back.
        const own = leg(line, 0.25, 0.85);
        const meet = nearestOn(other, own[0]!);
        return [own.toReversed(), [meet, meet]];
      }
      if (id === 'grunt' && other) {
        // Grunts run: the whole last line, a panicked hop to its neighbour, a few steps, back.
        const own = leg(line, 0, 1);
        const end = own.at(-1)!;
        const there = nearestOn(other, end);
        const i = other.points.indexOf(there);
        return [
          own,
          other.points
            .slice(Math.max(0, i - Math.ceil(other.points.length / 9)), i + 1)
            .toReversed(),
        ];
      }
      return [leg(line, 0.1, 0.9)];
    };
    const run = (el: HTMLElement, legs: XY[][], speed: number, rest: number, lift = 1) => {
      const { width: w, height: h } = el.getBoundingClientRect();
      if (!w || !h) return;
      // One loop: legs out (hopping in an arc between them), a rest, then the same way back facing home.
      const out: { p: XY; hop?: boolean }[] = [];
      for (const [k, part] of legs.entries())
        for (const [j, p] of part.entries()) out.push({ p, hop: k > 0 && j === 0 });
      if (out.length < 2) return;
      const path = [
        ...out,
        ...out.toReversed().map(({ p }, i, all) => ({
          p,
          hop: out[all.length - 1 - i + 1]?.hop,
        })),
      ];
      const steps: { p: XY; face: number; at: number }[] = [];
      let length = 0;
      path.forEach(({ p, hop }, i) => {
        const prev = path[i - 1]?.p;
        const span = prev ? dist(prev, p) : 0;
        const back = i >= out.length;
        if (hop && prev) {
          const mid = { x: (prev.x + p.x) / 2, y: Math.min(prev.y, p.y) - 34 };
          length += span / 2 + 20;
          steps.push({ p: mid, face: back ? -1 : 1, at: length });
          length += span / 2 + 20;
        } else length += span;
        steps.push({ p, face: back ? -1 : 1, at: length });
        if (i === out.length - 1 || i === path.length - 1) {
          length += rest * speed;
          steps.push({ p, face: back ? -1 : 1, at: length });
        }
      });
      if (length <= 0) return;
      const anim = el.animate(
        steps.map(({ p, face, at }) => ({
          offset: at / length,
          transform: `translate(${p.x - w / 2}px,${p.y - h * lift + 2}px) scaleX(${face})`,
        })),
        {
          duration: (length / speed) * 1000,
          iterations: Infinity,
          easing: 'linear',
        },
      );
      s.patrols.add(anim);
      s.patrolling.add(el);
      // Started while a medal or a timed caption holds the crew: it waits with the rest.
      if (s.layer.querySelector('.halo-double-kill, .halo-cast-caption[data-halo-timed]'))
        anim.pause();
    };
    if (reduced.matches) {
      const line = lines[2] ?? lines[0];
      const p = line ? line.points[Math.floor(line.points.length * 0.45)] : undefined;
      const hog = s.hog?.getBoundingClientRect();
      if (s.hog && p && hog)
        s.hog.style.transform = `translate(${p.x - hog.width / 2}px,${p.y - hog.height * 0.95}px)`;
      return;
    }
    const pace = minor ? 0.75 : 1;
    for (const [id, [line]] of Object.entries(lineOf) as [Role, [Frontier | undefined, number]][]) {
      const el = s.actors.get(id);
      if (!el || !line) continue;
      const speed = (id === 'grunt' ? 46 : id === 'arbiter' ? 30 : 24) * pace;
      run(el, routeFor(id, line), speed, id === 'arbiter' ? 2.4 : 1.6);
    }
    const road = lines[2] ?? lines.at(-1);
    if (s.hog && road) run(s.hog, [road.points], 88 * pace, 2.2, 0.95);
  }

  /**
   * Empty-window staging: no riders hang in an empty grid. Walks stop, the data squads (Hunters,
   * Jackal) stand down, and the crew lines up on the x-axis under a "No contacts" caption.
   */
  function regroup(s: Stage, b: Bounds) {
    if (s.regrouped) return;
    s.regrouped = true;
    missWatch();
    s.box = b;
    s.layer.dataset.haloRegroup = 'true';
    s.patrols.forEach((a) => a.cancel());
    s.patrols.clear();
    s.patrolling.clear();
    s.animations.forEach((a) => a.cancel());
    s.hunters?.forEach((h) => {
      s.spots.delete(h);
      h.remove();
    });
    s.hunters = undefined;
    s.hunterKey = undefined;
    s.hunterStand = undefined;
    s.hunterBond?.remove();
    s.hunterBond = undefined;
    if (s.jackal) s.spots.delete(s.jackal);
    s.jackal?.remove();
    s.jackal = undefined;
    s.jackalKey = undefined;
    window.clearTimeout(s.squadTimer);
    s.squadOwed = undefined;
    s.squadNow = undefined;
    for (const key of ['hunter', 'jackal', 'kill']) dropCaption(s, key);
    const stand = (el: HTMLElement, at: number, h: number, w: number) => {
      Object.assign(el.style, { transform: `translate(${at}px,${b.h - h}px)` });
      s.spots.set(el, { x: at, y: b.h - h, w, h });
    };
    // The Warthog parks at the right end of the line, clear of the squad; the squad shares the
    // rest of the axis, shoulder to shoulder when a phone plot is narrower than the line-up.
    const hog = s.hog?.isConnected ? s.hog : undefined;
    const hogSize = hog && spriteSize(hog);
    const room = hogSize ? Math.max(0, b.w - hogSize.w - 8) : b.w;
    if (hog && hogSize) stand(hog, Math.max(0, b.w - hogSize.w), hogSize.h, hogSize.w);
    const crew = [...s.actors.values()].filter((el) => el.isConnected);
    const sizes = crew.map(spriteSize);
    const natural = sizes.reduce((sum, z) => sum + z.w + 8, 8) - 8;
    const squeeze =
      crew.length > 1 && natural > room
        ? (room - 8 - sizes.reduce((sum, z) => sum + z.w, 0)) / (crew.length - 1)
        : 8;
    let x = 8;
    let tallest = hogSize?.h ?? 0;
    crew.forEach((el, i) => {
      const { w, h } = sizes[i]!;
      const at = clamp(x, 0, Math.max(0, room - w));
      stand(el, at, h, w);
      x += w + squeeze;
      tallest = Math.max(tallest, h);
    });
    // Above the line-up, so the caption never stands in front of the squad it reports on.
    caption(
      s,
      { x: 8, y: Math.max(0, b.h - tallest - 6) },
      copy(
        'No contacts · this zoom window holds no measured points. Reset zoom to redeploy.',
        '无目标 · 当前缩放窗口内没有测量点。重置缩放即可重新部署。',
      ),
      Infinity,
      'empty',
    );
  }

  function unseat(svg: SVGSVGElement, stage: Stage) {
    stage.animations.forEach((a) => a.cancel());
    stage.patrols.forEach((a) => a.cancel());
    stage.burst?.cancel();
    stage.layer.parentElement?.classList.remove('halo-cast-host');
    stage.layer.remove();
    window.clearTimeout(stage.commsTimer);
    window.clearTimeout(stage.squadTimer);
    stripSize.unobserve(stage.status);
    stage.status.remove();
    stage.live.remove();
    stage.board?.remove();
    observerSize.unobserve(svg);
    stages.delete(svg);
  }

  /** First frame with data again: the Rat's miss from the empty window is stale now. */
  function clearMiss(s: Stage, n: number) {
    s.layer
      .querySelectorAll('.halo-rat-cache[data-halo-cache="miss"]')
      .forEach((node) => node.remove());
    const rat = s.actors.get('rat');
    if (rat?.dataset.haloCache === 'miss') delete rat.dataset.haloCache;
    if (s.status.dataset.haloStale) {
      window.clearTimeout(s.commsTimer);
      s.commsTimer = undefined;
      s.commsUntil = 0;
      visitorLineUntil.delete(s);
      comms(
        s,
        copy(
          `CROW’S NEST RAT · Contacts back. ${n} in view.`,
          `鸦巢老鼠 · 目标已恢复。视野内 ${n} 个目标。`,
        ),
        0,
        false,
        true,
      );
    }
  }

  /** Reset asked for from an empty window: the miss line is out of date from that click on. */
  function leaveMiss(s: Stage) {
    if (s.status.dataset.haloStale !== 'miss') return;
    s.layer
      .querySelectorAll('.halo-rat-cache[data-halo-cache="miss"]')
      .forEach((node) => node.remove());
    const rat = s.actors.get('rat');
    if (rat?.dataset.haloCache === 'miss') delete rat.dataset.haloCache;
    window.clearTimeout(s.commsTimer);
    s.commsTimer = undefined;
    s.commsUntil = 0;
    visitorLineUntil.delete(s);
    comms(
      s,
      copy('CROW’S NEST RAT · Window reset. Recounting.', '鸦巢老鼠 · 窗口已重置。正在重新清点。'),
      0,
      false,
      true,
    );
    s.status.dataset.haloStale = 'reset';
  }

  function seat(svg: SVGSVGElement) {
    const b = plotBox(svg);
    const host = svg.parentElement;
    if (!b || !host || svg.closest('[id$="-export"]')) return;
    const contacts = readContacts(svg, b);
    const paths = routes(svg, b, contacts);
    let entry = stages.get(svg);
    if (contacts.length === 0 && paths.length === 0) {
      // Zoomed into an empty sector: the crew holds position and the Rat reports the miss.
      const emptyView = Boolean(
        entry && svg.querySelector('.zoom-group') && !host.querySelector(emptyCharts),
      );
      if (entry && emptyView) {
        entry.contacts = [];
        entry.paths = [];
        entry.lock = undefined;
        // Nothing in the window ranks: the standings leave with the last point.
        entry.board?.remove();
        entry.board = undefined;
        entry.boardKey = undefined;
        regroup(entry, b);
        return;
      }
      if (entry) unseat(svg, entry);
      return;
    }
    if (!entry) {
      host.classList.add('halo-cast-host');
      const layer = document.createElement('div');
      layer.className = 'halo-cast-layer no-export';
      layer.setAttribute('aria-hidden', 'true');
      const art = document.createElementNS(svgNs, 'svg');
      art.classList.add('halo-cast-art');
      const status = document.createElement('span');
      status.className = 'halo-chart-comms no-export';
      status.setAttribute('aria-hidden', 'true');
      const live = document.createElement('span');
      live.className = 'sr-only halo-comms-live no-export';
      live.setAttribute('role', 'status');
      live.setAttribute('aria-live', 'polite');
      layer.append(art);
      host.append(layer, status, live);
      void picture('m12-halo3')
        .decode()
        .catch(() => {});
      entry = {
        layer,
        box: b,
        art,
        status,
        live,
        actors: new Map(),
        animations: new Set(),
        paths,
        contacts,
        labels: [],
        revision: '',
        winner: '',
        commsUntil: 0,
        origin: { x: 0, y: 0 },
        spots: new Map(),
        unit: '',
        patrols: new Set(),
        patrolling: new Set(),
      };
      stages.set(svg, entry);
      arrivals.observe(layer, { childList: true });
      arrivals.observe(art, { childList: true });
      stripSize.observe(status);
      // The first stage at a chart position is its baseline for the axis readouts.
      const seenAt = slotOf(svg);
      const first = axesOf(svg);
      if (!axesSeen.has(seenAt) && first[0] && first[1]) axesSeen.set(seenAt, first);
      observerSize.observe(svg);
    }
    const s = entry;
    if (s.regrouped) {
      // Back from the empty window (reset or pan): the squad returns to the lines.
      s.regrouped = false;
      delete s.layer.dataset.haloRegroup;
      dropCaption(s, 'empty');
      s.revision = '';
      clearMiss(s, contacts.length);
    }
    const hostBox = host.getBoundingClientRect();
    const localX = b.x - hostBox.left - host.clientLeft;
    const localY = b.y - hostBox.top - host.clientTop;
    Object.assign(s.layer.style, {
      left: `${localX}px`,
      top: `${localY}px`,
      width: `${b.w}px`,
      height: `${b.h}px`,
    });
    s.origin = { x: b.x + scrollX, y: b.y + scrollY };
    Object.assign(s.status.style, {
      left: `${localX}px`,
      top: `${localY + 3}px`,
      maxWidth: `${Math.round(b.w * (mobile.matches ? 0.99 : 0.52))}px`,
    });
    seatStrip(s);
    s.box = b;
    const ranked = contacts
      .filter((p) => p.interactive !== false)
      .sort((a, c) =>
        a.barLength !== undefined && c.barLength !== undefined
          ? c.barLength - a.barLength
          : a.y - c.y,
      );
    const first = ranked[0] ?? paths[0]?.points[0];
    s.leader = lowerIsBetter(svg) && ranked[0]?.barLength === undefined ? ranked.at(-1) : ranked[0];
    const last = ranked.at(-1) ?? paths.at(-1)?.points.at(-1);
    const worstFirst = lowerIsBetter(svg) ? ranked : ranked.toReversed();
    const lastDistinct = worstFirst.find((p) => last && dist(last, p) > 16) ?? last;
    const newest =
      contacts.reduce<Contact | undefined>(
        (latest, p) => (p.date && (!latest?.date || p.date > latest.date) ? p : latest),
        undefined,
      ) ??
      contacts.at(-1) ??
      first;
    if (!first || !last || !lastDistinct || !newest) return;
    const near = (line: Frontier | undefined, ratio: number, fallback: XY) =>
      line?.points[Math.floor((line.points.length - 1) * ratio)] ?? fallback;
    // A series switched off in the legend loses its points at once and its line over a fade:
    // the lead is the first line that still has a point of its own on the plot.
    const drawn = new Set(ranked.map((p) => p.name));
    const winner =
      paths.find((line) => drawn.has(line.name))?.name || paths[0]?.name || ranked[0]?.name || '';
    const labels = [
      ...[
        ...svg.querySelectorAll(
          '.ll-bg, .line-label, .known-issue-annotation, .bar-label, .score-label-group, .value-label, .overlay-label, .point-label-anchor, .parallelism-label',
        ),
      ].filter(shown),
      // The theme's notice card stands on the plot in place of the chart's own callout.
      ...host.querySelectorAll('.halo-chart-notice'),
    ]
      .map((n) => {
        const r = n.getBoundingClientRect();
        return { x: r.left - b.x, y: r.top - b.y, w: r.width, h: r.height };
      })
      .filter((r) => r.w > 0);
    const revision = JSON.stringify([
      Math.round(b.w),
      Math.round(b.h),
      paths.map(({ points }) =>
        [points[0], points[Math.floor(points.length / 2)], points.at(-1)].map(
          (p) => p && [Math.round(p.x), Math.round(p.y)],
        ),
      ),
      contacts.length,
      Math.round(first.x),
      Math.round(first.y),
      Math.round(last.x),
      Math.round(last.y),
      winner,
      labels.map(({ x, y, w, h }) => [x, y, w, h].map(Math.round)),
    ]);
    s.paths = paths;
    s.contacts = contacts;
    s.labels = labels;
    s.unit =
      /[(（](?<unit>[^()（）]+)[)）]\s*$/.exec(
        svg.querySelector('.y-axis-label')?.textContent ?? '',
      )?.groups?.unit ?? '';
    standings(svg, s, host);
    if (performance.now() - stateAt < 4000) checkState();
    recheck(s);
    if (revision === s.revision) {
      standingLine(s);
      return;
    }
    const before = s.revision;
    const swap = Boolean(s.winner && winner && s.winner !== winner);
    s.revision = revision;
    s.winner = winner;
    const minor = mobile.matches;
    s.art.setAttribute('viewBox', `0 0 ${b.w} ${b.h}`);
    s.art.querySelector('.halo-axis-ring')?.remove();
    s.art.prepend(
      stroke(
        [
          { x: 7, y: b.h - 2 },
          { x: 3, y: b.h * 0.78 },
          { x: 1, y: b.h * 0.56 },
          { x: 2, y: b.h * 0.36 },
          { x: 5, y: b.h * 0.17 },
          { x: 13, y: 2 },
        ],
        'halo-axis-ring',
      ),
    );
    // Chief walks the leading series, the Arbiter the rival's, the Grunt the last one: feet on the line.
    const lineOf: Partial<Record<Role, [Frontier | undefined, number]>> = {
      'master-chief': [paths[0], 0.3],
      arbiter: [paths[1] ?? paths[0], paths[1] ? 0.5 : 0.8],
      grunt: [paths.length > 2 ? paths.at(-1) : (paths[1] ?? paths[0]), 0.7],
    };
    const jobs: [Role, XY, number, number, boolean?][] = [
      ['master-chief', near(paths[0], 0.18, first), 62, 90],
      ['arbiter', near(paths[1], 0.54, ranked[1] ?? { x: b.w * 0.74, y: first.y }), 72, 84],
      ['grunt', last, 57, 55],
      ['craig', lastDistinct, 58, 47, true],
      ['rat', { x: newest.x, y: b.h - 8 }, 46, 44],
      ['cortana', near(paths[0], 0.76, { x: first.x, y: first.y }), 45, 66, true],
    ];
    const placed: Spot[] = [];
    const moving = !reduced.matches && swap && s.animations.size <= 1;
    for (const [id, anchor, ww, hh, below] of jobs) {
      const ratio = minor ? 0.73 : 1;
      const size = { w: ww * ratio, h: hh * ratio };
      const [line, along] = lineOf[id] ?? [];
      // A foot on the line clear of the comms strip (it hangs above the plot top and wraps
      // upward, so on a phone a long line can reach a sprite standing near the top).
      const strip =
        s.status.isConnected && s.status.textContent
          ? inLayer(s, s.status.getBoundingClientRect())
          : undefined;
      const clearOfStrip = (f: XY) =>
        !strip || !clash({ x: f.x - size.w / 2, y: f.y - size.h + 2, ...size }, strip);
      const feet = line
        ? [along ?? 0.5, 0.3, 0.7, 0.15, 0.85].map((t) => near(line, t, anchor))
        : [];
      const foot = feet.find((f) => f && clearOfStrip(f)) ?? feet[0];
      // On the data: walkers stand on their line, the rest sit right at their contact.
      const target = foot
        ? { x: foot.x - size.w / 2, y: foot.y - size.h + 2, ...size }
        : spot(anchor, b, size, [], [], placed, below);
      placed.push(target);
      let actor = s.actors.get(id);
      if (!actor) {
        actor = picture(cast[id], `halo-cast-actor halo-cast-${id}`);
        actor.dataset.chartCast = id;
        s.actors.set(id, actor);
        s.layer.append(actor);
      }
      if (line) actor.dataset.haloStand = line.name || 'line';
      else delete actor.dataset.haloStand;
      s.spots.set(actor, target);
      const previous = actor.style.transform;
      const next = `translate(${target.x}px,${target.y}px)`;
      Object.assign(actor.style, {
        width: `${target.w}px`,
        height: `${target.h}px`,
        transform: next,
      });
      if (moving && previous && previous !== next && (id === 'master-chief' || id === 'arbiter'))
        track(
          actor.animate([{ transform: previous }, { transform: next }], {
            duration: 710,
            easing: 'ease-out',
          }),
          s,
        );
    }
    markPath(s);
    walkLines(s, lineOf, minor);
    settleEcho(s);
    squads(svg, s);
    if (!before || swap) {
      const rival = paths[1]?.name;
      const outputFor = (name: string) =>
        ranked.reduce(
          (best, p) => (p.name === name && p.perGpu && p.perGpu > best ? p.perGpu : best),
          0,
        );
      const chiefOutput = outputFor(winner);
      const arbiterOutput = rival ? outputFor(rival) : 0;
      const reading = reading4;
      const disputed =
        chiefOutput && arbiterOutput
          ? copy(
              `CHIEF ${reading.format(chiefOutput)} / ARBITER ${reading.format(arbiterOutput)} tok/s/chip`,
              `士官长 ${reading.format(chiefOutput)} / 神风烈士 ${reading.format(arbiterOutput)} tok/s/chip`,
            )
          : '';
      comms(
        s,
        winner
          ? swap
            ? disputed ||
              copy(
                `CHIEF / ARBITER · ${winner} takes point. Check the denominator.`,
                `士官长 / 神风烈士 · ${winner} 领航。请确认分母。`,
              )
            : copy(`CORTANA · Lead contact: ${winner}`, `科塔娜 · 领先目标：${winner}`)
          : copy('CORTANA · Cartographer online', '科塔娜 · 制图师已上线'),
      );
    }
    if (swap) {
      speak('wort-wort-wort');
      if (!moving) fly(s);
    }
    standingLine(s);
    readings(svg, s);
  }
  /** After a change of state the strip names the lead series of the plot as it is now drawn. */
  function standingLine(s: Stage) {
    if (s.status.dataset.haloStanding === undefined) return;
    // The plot as it was before the change is not read back: the line waits for the plot to be
    // drawn again, or for long enough to know the change left it as it was.
    if (s.revision === s.standRevision && performance.now() - (s.standAt ?? 0) < standWait) return;
    comms(
      s,
      s.winner
        ? copy(`CORTANA · Lead contact: ${s.winner}`, `科塔娜 · 领先目标：${s.winner}`)
        : copy('CORTANA · Cartographer online', '科塔娜 · 制图师已上线'),
      0,
      false,
      true,
    );
  }

  // Fan readouts: each reads the plotted rows and speaks once, when its own setting changes.
  function readings(svg: SVGSVGElement, s: Stage) {
    const title = svg.querySelector('.y-axis-label')?.textContent ?? '';
    const sequences = new Set(
      s.contacts.map((p) =>
        Number(p.datum?.isl) > 0 && Number(p.datum?.osl) > 0
          ? `${p.datum?.isl}/${p.datum?.osl}`
          : '',
      ),
    );
    const sequence = sequences.size === 1 ? [...sequences][0] : '';
    // The legend's own Log Scale switch; while the legend is closed the last reading holds.
    const toggle = document.querySelector<HTMLElement>('#scatter-log-scale, #gpu-log-scale');
    const logScale = toggle
      ? toggle.getAttribute('aria-checked') === 'true' || toggle.dataset.state === 'checked'
      : (s.logScale ?? false);
    const previous = {
      sequence: s.sequence,
      carrier: s.carrier,
      title: s.yTitle,
      log: s.logScale,
    };
    if (sequence) {
      s.sequence = sequence;
      s.carrier = s.leader?.datum ? s.leader : s.carrier;
    }
    s.yTitle = title;
    s.logScale = logScale;
    if (gameOpen) return;
    if (optimalTurnedOn(svg, s)) return;
    // A metric change does not always reach the address bar, so the drive also follows the axis title.
    if (previous.title !== undefined && title && title !== previous.title) {
      driveQueued = !reduced.matches;
      flushDrive();
    }
    if (sequence && previous.sequence && previous.carrier && sequence !== previous.sequence) {
      flood(s, previous.carrier, previous.sequence, sequence);
    } else if (
      title &&
      previous.title !== undefined &&
      title !== previous.title &&
      powerTitle.test(title)
    ) {
      highCharity(svg, s);
    } else if (logScale && previous.log !== undefined && !previous.log) {
      spartanLaser(s);
    } else if (!logScale && previous.log) {
      glassing(s);
    } else {
      notePrecision(svg, s);
    }
  }
  const powerTitle = /\bMW\b|joule|\bJ\/|watt|\bpower\b|兆瓦|焦耳|功率|功耗/i;
  // The last stock control the visitor used; open list popups are skipped so the trigger counts.
  let lastControl: Element | undefined;
  const precisionSeen = new Map<number, string>();
  let precisionTimer = 0;
  // Precisions on the plot (the stock precision selector's choice, as the drawn runs carry it).
  const precisionsOf = (runs: Contact[]) =>
    [
      ...new Set(
        runs
          .filter((p) => p.interactive !== false && p.datum?.precision)
          .map((p) => String(p.datum?.precision)),
      ),
    ]
      .toSorted()
      .join('+');
  /** The precision selection changed: once the new runs have settled, Johnson reads them. */
  function notePrecision(svg: SVGSVGElement, s: Stage) {
    const slot = slotOf(svg);
    const now = precisionsOf(readContacts(svg, s.box, 0.05));
    const had = precisionSeen.get(slot);
    if (!now || now === had) return;
    if (
      had === undefined ||
      !lastControl?.closest('[data-testid="precision-multiselect"], #precision-select')
    ) {
      precisionSeen.set(slot, now);
      return;
    }
    window.clearTimeout(precisionTimer);
    precisionTimer = later(() => {
      const live = svg.isConnected ? s : liveStage();
      if (!live || gameOpen) return;
      const settled = precisionsOf(drawnRuns(live));
      if (!settled || settled === had) return;
      precisionSeen.set(slot, settled);
      johnson(live, had.split('+'), settled.split('+'));
    }, 900);
  }
  // Optimal Only switched back on: the Brute Chieftain brings the hammer down on the knee.
  function optimalTurnedOn(svg: SVGSVGElement, s: Stage) {
    const optimalSwitch = document.querySelector<HTMLElement>(
      '#scatter-hide-non-optimal, #gpu-hide-non-optimal',
    );
    const optimal = optimalSwitch
      ? optimalSwitch.getAttribute('aria-checked') === 'true' ||
        optimalSwitch.dataset.state === 'checked'
      : s.optimal;
    const optimalBefore = s.optimal;
    s.optimal = optimal;
    if (gameOpen || !optimal || optimalBefore !== false) return false;
    gravityHammer(svg, s);
    return true;
  }
  function noteSwitch(event: Event) {
    const target = event.target;
    if (!(target instanceof Element)) return;
    if (target.closest('[data-slot="chart-legend-wrapper"]')) {
      // The series drawn before this legend click takes effect: the drop pod is for one that was not.
      const stageNow = liveStage();
      drawnAtLegendClick = stageNow
        ? {
            at: performance.now(),
            keys: new Set(drawnRuns(stageNow).map((p) => keyOf(p))),
          }
        : undefined;
    }
    const labels = target.closest<HTMLElement>(
      '#scatter-parallelism-labels, #gpu-parallelism-labels',
    );
    if (labels && labels.getAttribute('aria-checked') !== 'true') {
      // Parallelism Labels switched on: the IWHBYD skull marks the highest concurrency plotted.
      later(() => {
        if (labels.isConnected && labels.getAttribute('aria-checked') !== 'true') return;
        schedule();
        later(() => {
          const s = liveStage();
          if (s && !gameOpen) skull(s);
        }, 300);
      }, 700);
      return;
    }
    if (labels) {
      // Parallelism Labels switched off: the Grunt Birthday Party skull pops them.
      later(() => {
        if (labels.isConnected && labels.getAttribute('aria-checked') !== 'false') return;
        schedule();
        later(() => {
          const s = liveStage();
          if (s && !gameOpen) birthdaySkull(s);
        }, 300);
      }, 700);
      return;
    }
    if (target.closest(latestControl)) {
      latestAt = performance.now();
      return;
    }
    const gradient = target.closest<HTMLElement>('#scatter-gradient-labels, #gpu-gradient-labels');
    if (gradient && gradient.getAttribute('aria-checked') !== 'true') {
      // Gradient Labels switched on: the needler empties into the fullest eighth of the x range.
      later(() => {
        if (gradient.isConnected && gradient.getAttribute('aria-checked') !== 'true') return;
        schedule();
        later(() => {
          const s = liveStage();
          if (s && !gameOpen) needler(s);
        }, 300);
      }, 700);
      return;
    }
    const optimalSwitch = target.closest('#scatter-hide-non-optimal, #gpu-hide-non-optimal');
    if (!optimalSwitch) return;
    // Switching off: the count drawn now is what the Gravemind compares the full plot with.
    const stageNow = liveStage();
    const before =
      stageNow && optimalSwitch.getAttribute('aria-checked') === 'true'
        ? drawnRuns(stageNow)
            .filter((p) => p.value! > 0)
            .map(runId)
        : undefined;
    later(() => {
      for (const [svg, s] of stages) if (svg.isConnected) optimalTurnedOn(svg, s);
      if (before === undefined) return;
      later(() => {
        const now = document.querySelector('#scatter-hide-non-optimal, #gpu-hide-non-optimal');
        if (now?.getAttribute('aria-checked') !== 'false') return;
        schedule();
        later(() => {
          const live = liveStage();
          if (live && !gameOpen) gravemind(live, before);
        }, 300);
      }, 400);
    }, 700);
  }
  function noteControl(event: Event) {
    const target = event.target;
    if (
      !(target instanceof Element) ||
      target.closest('[role=listbox], [role=menu], .halo-cast-layer')
    )
      return;
    const control = target.closest(
      'button, select, input, [role=combobox], [role=switch], [role=tab], [role=radio], [role=checkbox], a[href]',
    );
    if (control) lastControl = control;
  }
  /** A phone reading whose comms strip is out of view: it shows there once the plot is back. */
  let heldReading:
    | {
        s: Stage;
        line: string;
        icon: string;
        kind: string;
        until: number;
        at: number;
        cites: string[];
      }
    | undefined;
  /** The comms strip's seat (the plot's top edge) is on screen. */
  const stripInView = (s: Stage) => {
    const top = s.origin.y - scrollY;
    return top >= 64 && top <= innerHeight - 56;
  };
  function checkHeldReading() {
    const h = heldReading;
    if (!h) return;
    // A remounted chart has a new stage; the line goes to that one.
    const s = h.s.layer.isConnected ? h.s : liveStage();
    if (performance.now() > h.until || !s || gameOpen) {
      heldReading = undefined;
      return;
    }
    if (!stripInView(s)) return;
    heldReading = undefined;
    announce(s, h.line, h.icon, h.kind);
  }
  /**
   * Phones: the settings sit under the plot, next to the theme's own legend plate and marker
   * key. A reading whose comms strip is off screen prints over those two, or on one of the
   * theme's own comms lines beside the settings (and nothing else), for as long as the strip
   * would hold it, so it shows where the visitor is.
   */
  function plateReading(
    s: Stage,
    line: string,
    icon: string,
    kind: string,
    hold = 6200,
    prefer = '',
  ) {
    document.querySelector('.halo-legend-reading')?.remove();
    if (gameOpen) return false;
    const card = document.createElement('div');
    card.className = 'halo-legend-reading no-export';
    card.dataset.haloReading = kind;
    card.dataset.haloValue = line;
    born.set(card, performance.now());
    cited.set(card, citesOf(s, line));
    card.setAttribute('aria-hidden', 'true');
    card.append(picture(icon, 'halo-comms-icon'), unsplit(line));
    const panel = svgOf(s)
      ?.closest('[data-slot="card"], figure')
      ?.querySelector<HTMLElement>('[data-testid="chart-legend"]');
    const plate = panel?.querySelector<HTMLElement>(':scope > .halo-legend-plate');
    const key = panel?.querySelector<HTMLElement>(':scope > .halo-shape-key');
    const sized = () => {
      card.style.fontSize = '';
      // A long line steps its type down.
      const sizes = [12, 11, 10.5, 10];
      while (card.scrollHeight > card.clientHeight && sizes.length > 0)
        card.style.fontSize = `${sizes.shift()}px`;
      return card.scrollHeight <= card.clientHeight;
    };
    // The line beside the setting that fired the reading comes first, then the legend plate,
    // then the line in the fold-away settings above the plot.
    const place = () => {
      const strips = [...document.querySelectorAll<HTMLElement>('.halo-console-comms')].filter(
        (node) =>
          node.offsetHeight > 0 && fits(node.getBoundingClientRect().top, node.offsetHeight),
      );
      const near = prefer ? strips.find((node) => node.dataset.haloSeat === prefer) : undefined;
      const lines = near ? [near] : strips;
      if (!near && panel && plate && key && plate.offsetHeight > 0) {
        const room = key.offsetTop + key.offsetHeight - plate.offsetTop;
        if (fits(plate.getBoundingClientRect().top, room)) {
          Object.assign(card.style, {
            left: `${plate.offsetLeft}px`,
            top: `${plate.offsetTop}px`,
            width: `${plate.offsetWidth}px`,
            height: `${room}px`,
          });
          panel.append(card);
          if (sized()) return true;
        }
      }
      for (const strip of lines) {
        Object.assign(card.style, {
          left: '0',
          top: '0',
          width: '100%',
          height: `${strip.offsetHeight}px`,
        });
        strip.append(card);
        if (sized()) return true;
      }
      return false;
    };
    // One that fits nowhere on screen waits for the plot instead.
    if (!place()) {
      card.remove();
      return false;
    }
    // The page can move under the reading (the menu closing, a scroll): it follows to whichever
    // of its seats is on screen.
    let queued = 0;
    const follow = () => {
      if (queued) return;
      queued = requestAnimationFrame(() => {
        queued = 0;
        const seated = card.parentElement;
        if (!seated) return;
        const box = card.getBoundingClientRect();
        if (fits(box.top, box.height)) return;
        const held = card.style.cssText;
        if (place()) return;
        card.style.cssText = held;
        seated.append(card);
      });
    };
    addEventListener('scroll', follow, { passive: true });
    const done = () => {
      removeEventListener('scroll', follow);
      cancelAnimationFrame(queued);
      card.remove();
    };
    if (s.live.textContent !== line) s.live.textContent = line;
    const fade = track(
      card.animate(
        [
          { opacity: 0 },
          { opacity: 1, offset: 0.04 },
          { opacity: 1, offset: 0.94 },
          { opacity: 0 },
        ],
        { duration: hold },
      ),
    );
    fade.addEventListener('finish', done, { once: true });
    fade.addEventListener('cancel', done, { once: true });
    return true;
  }
  function announce(s: Stage, line: string, icon: string, kind: string) {
    // Phones: the reading shows in the comms strip above the plot and nowhere else. The setting
    // that fired it sits below the plot there, so the line waits until the plot is back in view.
    if (mobile.matches && !stripInView(s)) {
      heldReading = {
        s,
        line,
        icon,
        kind,
        until: performance.now() + 45_000,
        at: performance.now(),
        cites: citesOf(s, line),
      };
      plateReading(s, line, icon, kind, 6200, kind === 'flood' ? 'scenario' : '');
      return;
    }
    heldReading = undefined;
    document.querySelector('.halo-legend-reading')?.remove();
    comms(s, line, 6200);
    const mark = picture(icon, 'halo-comms-icon');
    s.status.prepend(mark);
    s.status.dataset.haloReading = kind;
    // The setting that fired this often sits below the plot; if the comms line is out of
    // view, the same line also shows at the foot of the screen for as long as it holds.
    const box = s.status.getBoundingClientRect();
    if (!mobile.matches && (box.bottom < 64 || box.top > innerHeight - 8)) {
      document.querySelector('.halo-reading-relay')?.remove();
      const relay = document.createElement('div');
      relay.className = 'halo-reading-relay no-export';
      relay.dataset.haloReading = kind;
      relay.dataset.haloValue = line;
      born.set(relay, performance.now());
      cited.set(relay, citesOf(s, line));
      relay.setAttribute('aria-hidden', 'true');
      relay.append(picture(icon, 'halo-comms-icon'), unsplit(line));
      document.body.append(relay);
      // Seat it beside the control the visitor just used (the scenario or metric selector),
      // on the side away from it, so the reading appears where they are looking; else at the
      // screen foot. It only takes a spot that covers no control, table or chart; with none
      // free it is not shown, and the comms line carries the reading alone.
      const control = lastControl?.isConnected ? lastControl.getBoundingClientRect() : undefined;
      const r = relay.getBoundingClientRect();
      const spots: XY[] = [];
      if (control && control.bottom > 0 && control.top < innerHeight && control.width > 0) {
        const left = clamp(control.left, 12, Math.max(12, innerWidth - r.width - 12));
        spots.push({ x: left, y: control.top - r.height - 8 }, { x: left, y: control.bottom + 8 });
      }
      const foot = innerHeight - r.height - 14;
      spots.push(
        { x: (innerWidth - r.width) / 2, y: foot },
        { x: 12, y: foot },
        { x: innerWidth - r.width - 12, y: foot },
      );
      const free = spots.find(
        (q) =>
          q.y >= 64 &&
          q.y + r.height <= innerHeight - 4 &&
          !overStock({ x: q.x, y: q.y, w: r.width, h: r.height }, relay),
      );
      if (free) {
        relay.dataset.haloAnchored = 'control';
        Object.assign(relay.style, {
          left: `${Math.round(free.x + scrollX)}px`,
          top: `${Math.round(free.y + scrollY)}px`,
        });
      } else relay.remove();
      const hold = track(
        relay.animate(
          [
            { opacity: 0 },
            { opacity: 1, offset: 0.04 },
            { opacity: 1, offset: 0.94 },
            { opacity: 0 },
          ],
          { duration: 6200 },
        ),
      );
      hold.addEventListener('finish', () => relay.remove(), { once: true });
      hold.addEventListener('cancel', () => relay.remove(), { once: true });
    }
    if (!reduced.matches)
      track(
        s.status.animate(
          [{ boxShadow: '0 0 0 0 #7ad7ebcc' }, { boxShadow: '0 0 0 6px #7ad7eb00' }],
          { duration: 900, easing: 'ease-out' },
        ),
        s,
      );
  }
  /** 343 Guilty Spark reads the pinned run's TTFT spread: median against P90. */
  function sparkClause(p: Contact) {
    const median = Number(p.datum?.median_ttft);
    const p90 = Number(p.datum?.p90_ttft);
    if (!(median > 0 && p90 > median)) return '';
    const spread = ((p90 / median - 1) * 100).toFixed(1);
    return copy(
      `343 GUILTY SPARK · TTFT median ${seconds(median)}, P90 ${seconds(p90)} (+${spread}%). % of the median.`,
      `343 罪恶火花 · TTFT 中位数 ${seconds(median)}，P90 ${seconds(p90)}（+${spread}%）。以中位数为基准。`,
    );
  }
  function flood(s: Stage, carrier: Contact, from: string, to: string, rerun = false) {
    const d = carrier.datum ?? {};
    // Same series if it is plotted at the new scenario, else the same chip and precision;
    // the same concurrency if it ran, else the nearest one.
    const timed = s.contacts.filter((p) => p.datum && Number(p.datum.median_ttft) > 0);
    const same = timed.filter(
      (p) =>
        p.datum?.hwKey === d.hwKey &&
        p.datum?.framework === d.framework &&
        p.datum?.precision === d.precision,
    );
    const kin =
      same.length > 0
        ? same
        : timed.filter(
            (p) =>
              hwFamily(p.datum?.hwKey) === hwFamily(d.hwKey) && p.datum?.precision === d.precision,
          );
    const conc = Number(d.conc);
    const twin = kin.reduce<Contact | undefined>(
      (best, p) =>
        !best || Math.abs(Number(p.datum?.conc) - conc) < Math.abs(Number(best.datum?.conc) - conc)
          ? p
          : best,
      undefined,
    );
    const before = Number(d.median_ttft);
    const after = Number(twin?.datum?.median_ttft);
    const twinConc = Number(twin?.datum?.conc);
    const matched = twin && before > 0 && after > 0 ? twin : undefined;
    const name = carrier.name || String(d.hwKey ?? '');
    const ratio = (after / before).toFixed(2);
    const line =
      !twin || !(before > 0 && after > 0)
        ? copy(
            `FLOOD WARNING · No plotted ${hwFamily(d.hwKey).toUpperCase()} run to compare with ${name} on ${scenario(to)}.`,
            `洪魔警报 · ${scenario(to)} 下图上没有可与 ${name} 对比的 ${hwFamily(d.hwKey).toUpperCase()} 运行。`,
          )
        : same.length > 0
          ? copy(
              `FLOOD WARNING · ${name}, conc ${conc}${twinConc === conc ? '' : ` (nearest: ${twinConc})`}: TTFT ${seconds(before)} at ${scenario(from)}, ${seconds(after)} at ${scenario(to)} (${ratio}x).`,
              `洪魔警报 · ${name}，并发 ${conc}${twinConc === conc ? '' : `（最接近：${twinConc}）`}：TTFT ${scenario(from)} 为 ${seconds(before)}，${scenario(to)} 为 ${seconds(after)}（${ratio} 倍）。`,
            )
          : copy(
              `FLOOD WARNING · ${name} is not plotted at ${scenario(to)}. ${twin.name}, conc ${twinConc}: TTFT ${seconds(after)} vs ${seconds(before)} at ${scenario(from)}, conc ${conc} (${ratio}x).`,
              `洪魔警报 · ${scenario(to)} 下未绘制 ${name}。${twin.name}，并发 ${twinConc}：TTFT ${seconds(after)}，${scenario(from)} 并发 ${conc} 时为 ${seconds(before)}（${ratio} 倍）。`,
            );
    if (!matched) {
      announce(s, line, 'flood-containment', 'flood');
      return;
    }
    // A phone has the scenario menu under the legend: with the comms strip off screen the
    // warning prints on the theme's line right above that menu. The Flood form stands on the plot, so with
    // the run it is about scrolled away it waits until that run is back on screen.
    const here = mobile.matches && !rerun && !stripInView(s);
    // The tap on the scenario is the activation: the Flood's clip goes with the reading printed
    // at that control. The form that comes up later, on a scroll back to the plot, stays silent.
    const said = here && plateReading(s, line, 'flood-containment', 'flood', 6200, 'scenario');
    if (said) readingLine('flood', 'infected');
    if (!onScreen(s, matched, () => flood(s, carrier, from, to, true))) return;
    if (!here) document.querySelector('.halo-legend-reading')?.remove();
    // A combat form comes up beside the run the warning compares against.
    const right = matched.x > s.box.w / 2;
    piece(s, 'flood', 'flood-form', matched, 70, 76, {
      ax: right ? 1.12 : -0.12,
      ay: 0.72,
      from: { x: matched.x, y: s.box.h + 60 },
      face: right ? 1 : -1,
      travel: 800,
    });
    const strip = s.status.getBoundingClientRect();
    if (strip.bottom < 64 || strip.top > innerHeight - 8) {
      // Comms line out of view: the whole warning is printed beside the Flood form instead.
      comms(
        s,
        copy(
          `FLOOD WARNING · ${scenario(from)} to ${scenario(to)}: the reading is beside the Flood form on the plot.`,
          `洪魔警报 · ${scenario(from)} 切换到 ${scenario(to)}：读数在图上的洪魔旁。`,
        ),
        6200,
      );
      s.status.prepend(picture('flood-containment', 'halo-comms-icon'));
      s.status.dataset.haloReading = 'flood-note';
      s.live.textContent = line;
      const card = caption(s, matched, line, 9000, 'flood');
      if (card) card.dataset.haloReading = 'flood';
    } else {
      announce(s, line, 'flood-containment', 'flood');
      const moved = Number.isFinite(carrier.value) && Number.isFinite(matched.value);
      caption(
        s,
        matched,
        moved
          ? copy(
              `THE FLOOD · ${matched.name} · ${valueOf(s, carrier)} at ${scenario(from)} → ${valueOf(s, matched)} at ${scenario(to)}`,
              `洪魔 · ${matched.name} · ${scenario(from)} 为 ${valueOf(s, carrier)} → ${scenario(to)} 为 ${valueOf(s, matched)}`,
            )
          : copy(
              `THE FLOOD · ${matched.name} · conc ${twinConc} at ${scenario(to)}`,
              `洪魔 · ${matched.name} · ${scenario(to)} 并发 ${twinConc}`,
            ),
        9000,
        'flood',
      );
    }
    if (!said) pieceLine(s, 'flood', 'infected');
  }
  function highCharity(svg: SVGSVGElement, s: Stage) {
    const p = s.leader;
    const name = p?.name || '';
    if (!p || !name) return;
    const read = (q: Contact) => {
      const watts = Math.round(Number(q.datum?.avg_power_w));
      const perJoule = reading4.format(1 / Number(q.datum?.joules_per_total_token));
      return copy(
        `${q.name} draws ${watts} W per chip, ${perJoule} tok/J.`,
        `${q.name} 每芯片功耗 ${watts} W，${perJoule} tok/J。`,
      );
    };
    // The leader first; if it carries no measured power, the best-ranked run that does.
    const bestFirst = lowerIsBetter(svg)
      ? s.contacts.toSorted((a, c) => c.y - a.y)
      : s.contacts.toSorted((a, c) => a.y - c.y);
    const metered2 = bestFirst.find(metered);
    const line = metered(p)
      ? `${copy('HIGH CHARITY · ', '至高慈悲城 · ')}${read(p)}`
      : metered2
        ? copy(
            `HIGH CHARITY · ${name} has no measured power. Best metered run: ${read(metered2)}`,
            `至高慈悲城 · ${name} 没有实测功耗。实测最佳：${read(metered2)}`,
          )
        : copy(
            `HIGH CHARITY · No plotted run carries a measured power reading.`,
            `至高慈悲城 · 图上没有带实测功耗读数的运行。`,
          );
    announce(s, line, 'high-charity', 'charity');
  }
  function spartanLaser(s: Stage) {
    const values = s.contacts.map((p) => p.value ?? NaN).filter((v) => v > 0);
    if (values.length < 2) return;
    const low = Math.min(...values);
    const high = Math.max(...values);
    const decades = Math.log10(high / low).toFixed(1);
    const unit = s.unit ? ` ${s.unit}` : '';
    announce(
      s,
      copy(
        `SPARTAN LASER · Log scale: points run ${reading4.format(low)} to ${reading4.format(high)}${unit}, ${decades} decades.`,
        `斯巴达激光 · 对数刻度：数据点从 ${reading4.format(low)} 到 ${reading4.format(high)}${unit}，跨 ${decades} 个数量级。`,
      ),
      'spartan-117',
      'laser',
    );
  }

  // Series on the plot, each with its best plotted value (the number its tooltip prints).
  /** Standings: where the legend column is taller than the plot, the band under the x-axis
      title lists the leading series by their best plotted value (one 22 px row per series the
      band has room for, four at most), printed as the stock tooltip prints it. Sits beside the
      plot, takes no pointer, and is left out of the export. */
  function standings(svg: SVGSVGElement, s: Stage, host: HTMLElement) {
    const column = host.parentElement;
    if (!column) return;
    const bounds = column.getBoundingClientRect();
    const hint = column.querySelector(':scope > [data-testid="chart-instructions"]');
    const floor = (hint ?? host).getBoundingClientRect().bottom;
    // Runs the legend's hover highlight has dimmed are still on the plot, so they still rank.
    const best = seriesBest(svg, s, readContacts(svg, s.box, 0.05));
    const rows = Math.min(4, Math.floor((bounds.bottom - floor) / 22), best.length);
    if (rows < 1) {
      s.board?.remove();
      s.board = undefined;
      s.boardKey = undefined;
      return;
    }
    const smaller = lowerIsBetter(svg);
    const top = best[0]!.value!;
    const lines = best.slice(0, rows).map((p, i) => ({
      place: zh ? `第 ${i + 1}` : ['1ST', '2ND', '3RD', '4TH'][i]!,
      name: p.name,
      share: Math.round((smaller ? top / p.value! : p.value! / top) * 100),
      value: valueOf(s, p),
    }));
    s.board ??= document.createElement('div');
    const board = s.board;
    if (!board.isConnected) {
      board.className = 'halo-standings no-export';
      board.setAttribute('aria-hidden', 'true');
      column.append(board);
    }
    Object.assign(board.style, {
      left: `${Math.round(s.box.x - bounds.left)}px`,
      top: `${Math.round(floor - bounds.top)}px`,
      width: `${Math.round(s.box.w)}px`,
      height: `${Math.floor(bounds.bottom - floor)}px`,
    });
    const key = JSON.stringify(lines);
    if (key === s.boardKey) return;
    s.boardKey = key;
    board.replaceChildren(
      ...lines.map(({ place, name, share, value }) => {
        const row = document.createElement('span');
        row.dataset.haloValue = `${place} ${name} ${value}`;
        const rank = document.createElement('b');
        rank.textContent = place;
        rank.dataset.haloValue = place;
        const series = document.createElement('span');
        series.textContent = name;
        const bar = document.createElement('i');
        bar.style.setProperty('--halo-share', `${share}%`);
        const reading = document.createElement('span');
        reading.textContent = value;
        reading.dataset.haloValue = value;
        row.append(rank, series, bar, reading);
        return row;
      }),
    );
  }
  function seriesBest(svg: SVGSVGElement, s: Stage, runs: Contact[] = s.contacts) {
    const smaller = lowerIsBetter(svg);
    const best = new Map<string, Contact>();
    for (const p of runs) {
      if (!p.name || p.interactive === false || !(Number.isFinite(p.value) && p.value! > 0))
        continue;
      const held = best.get(p.name);
      if (!held || (smaller ? p.value! < held.value! : p.value! > held.value!)) best.set(p.name, p);
    }
    return [...best.values()].sort((a, c) => (smaller ? a.value! - c.value! : c.value! - a.value!));
  }
  const tailOf = (p: Contact) => {
    const median = Number(p.datum?.median_ttft);
    const p90 = Number(p.datum?.p90_ttft);
    return median > 0 && p90 > 0 ? p90 / median : 0;
  };
  const jackalLine = (p: Contact) =>
    copy(
      `JACKAL SNIPER · ${p.name}, conc ${p.datum?.conc}: P90 TTFT ${seconds(Number(p.datum?.p90_ttft))} is ${tailOf(p).toFixed(1)}x its median ${seconds(Number(p.datum?.median_ttft))}. Tail latency, one shot.`,
      `豺狼狙击手 · ${p.name}，并发 ${p.datum?.conc}：P90 TTFT ${seconds(Number(p.datum?.p90_ttft))}，是中位数 ${seconds(Number(p.datum?.median_ttft))} 的 ${tailOf(p).toFixed(1)} 倍。长尾延迟，一枪命中。`,
    );
  /** Squads that stand on the plot while the data calls for them: the Jackal and the Hunter pair. */
  function squads(svg: SVGSVGElement, s: Stage) {
    if (contrast.matches) return;
    const minor = mobile.matches;
    const placedNow = [...s.spots.values()];
    // Jackal sniper: perched at the top edge while the worst tail on the plot is over 5x.
    const tail = s.contacts
      .filter((p) => p.interactive !== false && tailOf(p) > 5)
      .reduce<Contact | undefined>((w, p) => (!w || tailOf(p) > tailOf(w) ? p : w), undefined);
    if (tail) {
      if (!s.jackal) {
        s.jackal = picture('jackal-sniper', 'halo-cast-actor halo-cast-jackal');
        s.jackal.dataset.chartCast = 'jackal';
        s.layer.append(s.jackal);
      }
      const size = minor ? { w: 30, h: 36 } : { w: 42, h: 50 };
      const perch = spot(
        { x: s.box.w - size.w, y: size.h + 10 },
        s.box,
        size,
        s.contacts,
        s.labels,
        placedNow,
      );
      placedNow.push(perch);
      s.spots.set(s.jackal, perch);
      Object.assign(s.jackal.style, {
        width: `${perch.w}px`,
        height: `${perch.h}px`,
        transform: `translate(${perch.x}px,${perch.y}px)`,
      });
      s.jackal.dataset.haloTarget = `${tail.name} · conc ${tail.datum?.conc}`;
    } else {
      if (s.jackal) s.spots.delete(s.jackal);
      s.jackal?.remove();
      s.jackal = undefined;
      dropCaption(s, 'jackal');
    }
    // Hunter pair: the highest-ranked two neighbouring series whose best values sit within 3%.
    const bests = seriesBest(svg, s);
    // Slayer: legend changes leave one series switched on.
    const before = s.seriesCount;
    const on = legendOn(svg);
    if (on !== undefined) s.seriesCount = on;
    if (on === 1 && before !== undefined && before > 1 && !gameOpen)
      later(() => s.layer.isConnected && slayer(svg, s), 700);
    const gapOf = (p: Contact, q: Contact) =>
      Math.abs(p.value! - q.value!) / Math.max(p.value!, q.value!);
    const k = bests.findIndex((p, i) => i > 0 && gapOf(bests[i - 1]!, p) <= 0.03);
    const a = k > 0 ? bests[k - 1] : undefined;
    const c = k > 0 ? bests[k] : undefined;
    const gap = a && c ? gapOf(a, c) : 1;
    const pair = a && c ? [a, c] : undefined;
    if (pair) {
      s.hunters ??= [0, 1].map((i) => {
        const hunter = picture('hunter-chart', `halo-cast-actor halo-cast-hunter`);
        hunter.dataset.chartCast = i ? 'hunter-b' : 'hunter-a';
        s.layer.append(hunter);
        return hunter;
      });
      const size = minor ? { w: 32, h: 36 } : { w: 46, h: 51 };
      // Each Hunter stands on its own series. When the two best points sit too close for two
      // sprites, the second (then the first) walks along its own line to the nearest point that
      // stands clear of its brother, so the pair always reads as two figures.
      const apart = (p: XY, q: XY) =>
        Math.abs(p.x - q.x) >= size.w + 14 || Math.abs(p.y - q.y) >= size.h + 8;
      const away = (p: XY, q: XY) => Math.hypot(p.x - q.x, p.y - q.y);
      const own = (name: string) =>
        s.contacts.filter(
          (q) =>
            q.name === name &&
            q.interactive !== false &&
            q.x >= 0 &&
            q.x <= s.box.w &&
            q.y >= size.h * 0.5 &&
            q.y <= s.box.h,
        );
      const clear = (fixed: XY, name: string, best: XY) =>
        own(name)
          .filter((q) => apart(q, fixed))
          .sort((p, q) => away(p, best) - away(q, best))[0];
      // A resting Hunter never stands in front of another marker: the middle of its sprite
      // (where the body is) must hold no contact.
      const covers = (at: XY) => {
        const l = at.x - size.w / 4;
        const r = at.x + size.w / 4;
        const t = at.y - size.h + 2 + size.h * 0.25;
        const btm = at.y - size.h + 2 + size.h * 0.75;
        return s.contacts.some((q) => q.x > l && q.x < r && q.y > t && q.y < btm);
      };
      // Places a Hunter may stand: its own points, then anywhere along its own drawn line.
      const ground = (name: string, best: XY) =>
        [
          best,
          ...own(name),
          ...s.paths
            .filter((l) => l.name === name)
            .flatMap((l) => l.points)
            .filter((q) => q.y >= size.h * 0.5 && q.x >= 0 && q.x <= s.box.w),
        ].filter((q) => !covers(q));
      // The closest pair of clear stands, one on each series, far enough apart to read as two.
      let best: { p: XY; q: XY; cost: number } | undefined;
      for (const p of ground(a!.name, a!))
        for (const q of ground(c!.name, c!)) {
          if (!apart(p, q)) continue;
          const cost = away(p, a!) + away(q, c!);
          if (!best || cost < best.cost) best = { p, q, cost };
        }
      let stand: XY[] = [a!, c!];
      if (best) stand = [best.p, best.q];
      else if (!apart(a!, c!)) {
        const moved = clear(a!, c!.name, c!);
        const movedFirst = moved ? undefined : clear(c!, a!.name, a!);
        if (moved) stand = [a!, moved];
        else if (movedFirst) stand = [movedFirst, c!];
        else {
          // Neither line has a clear point (one-point series): stand shoulder to shoulder.
          const mid = (a!.x + c!.x) / 2;
          const half = (size.w + 14) / 2;
          const left = a!.x <= c!.x;
          stand = [
            { x: mid + (left ? -half : half), y: a!.y },
            { x: mid + (left ? half : -half), y: c!.y },
          ];
        }
      }
      s.hunterStand = stand;
      const feet: XY[] = [];
      pair.forEach((p, i) => {
        const hunter = s.hunters![i]!;
        const at = stand[i]!;
        const x = clamp(at.x - size.w / 2, 0, s.box.w - size.w);
        const y = clamp(at.y - size.h + 2, 0, s.box.h - size.h);
        s.spots.set(hunter, { x, y, ...size });
        feet.push({ x: x + size.w / 2, y: y + size.h * 0.55 });
        hunter.dataset.haloStand = p.name;
        // Bond brothers face each other across the gap.
        const other = stand[i ? 0 : 1]!;
        const face = other.x >= at.x ? 1 : -1;
        Object.assign(hunter.style, {
          width: `${size.w}px`,
          height: `${size.h}px`,
          transform: `translate(${x}px,${y}px) scaleX(${face})`,
        });
      });
      // The bond: a tether between the two brothers.
      s.hunterBond?.remove();
      s.hunterBond = stroke(feet, 'halo-hunter-bond');
      s.hunterBond.dataset.haloBond = 'hunter';
      s.art.append(s.hunterBond);
    } else {
      s.hunters?.forEach((h) => {
        s.spots.delete(h);
        h.remove();
      });
      s.hunters = undefined;
      s.hunterStand = undefined;
      s.hunterBond?.remove();
      s.hunterBond = undefined;
      dropCaption(s, 'hunter');
    }
    const jackalKey = tail
      ? `${tail.name}|${tail.datum?.conc}|${tail.datum?.isl}/${tail.datum?.osl}|${tail.datum?.p90_ttft}|${tail.datum?.median_ttft}`
      : '';
    const hunterKey = pair ? pair.map((p) => `${p.name}|${p.value}`).join('&') : '';
    // A squad's caption prints the readings it was seated on and leaves with them.
    if (jackalKey !== s.jackalKey) dropCaption(s, 'jackal');
    if (hunterKey !== s.hunterKey) dropCaption(s, 'hunter');
    const fresh = {
      jackal: Boolean(jackalKey) && jackalKey !== s.jackalKey,
      hunter: Boolean(hunterKey) && hunterKey !== s.hunterKey,
    };
    const changed = jackalKey !== s.jackalKey || hunterKey !== s.hunterKey;
    s.jackalKey = jackalKey;
    s.hunterKey = hunterKey;
    s.squadNow = { pair, gap, tail };
    // The same squads on the same readings: a report already queued stands as it is.
    if (!changed) return;
    // A report is made about the squads as they stand when it is made, never about a squad that
    // has left the plot since it was queued; one still owed to a squad that stays is kept.
    const owed = {
      hunter: fresh.hunter || Boolean(hunterKey && s.squadOwed?.hunter),
      jackal: fresh.jackal || Boolean(jackalKey && s.squadOwed?.jackal),
    };
    window.clearTimeout(s.squadTimer);
    s.squadTimer = undefined;
    s.squadOwed = owed.hunter || owed.jackal ? owed : undefined;
    if (!s.squadOwed) return;
    // After the crew's own lines: the Hunters report first, then the Jackal takes the shot.
    s.squadTimer = window.setTimeout(() => {
      s.squadTimer = undefined;
      const due = s.squadOwed;
      const now = s.squadNow;
      s.squadOwed = undefined;
      if (!due || !now || !s.layer.isConnected || gameOpen || document.hidden) return;
      const brothers = due.hunter ? now.pair : undefined;
      if (brothers) hunterLine(s, brothers[0]!, brothers[1]!, now.gap);
      if (!due.jackal || !now.tail) return;
      if (!brothers) {
        jackalShot(s, now.tail);
        return;
      }
      s.squadOwed = { hunter: false, jackal: true };
      s.squadTimer = window.setTimeout(() => {
        s.squadTimer = undefined;
        const target = s.squadOwed?.jackal ? s.squadNow?.tail : undefined;
        s.squadOwed = undefined;
        if (target) jackalShot(s, target);
      }, 4600);
    }, 5200);
  }
  function hunterLine(s: Stage, a: Contact, c: Contact, gap: number) {
    const pct = (gap * 100).toFixed(1);
    // A held or waiting line (a pin, the Brute's hammer) keeps the channel; the pair still stands.
    const onAir = comms(
      s,
      copy(
        `HUNTER PAIR · ${a.name} ${valueOf(s, a)} and ${c.name} ${valueOf(s, c)}: ${pct}% apart (% of the higher value). Bond brothers.`,
        `猎人双子 · ${a.name} ${valueOf(s, a)} 与 ${c.name} ${valueOf(s, c)}：相差 ${pct}%（以较高值为基准）。连结兄弟。`,
      ),
      4200,
      false,
      true,
    );
    if (!onAir) return;
    const [sa, sc] = s.hunterStand ?? [a, c];
    caption(
      s,
      { x: (sa!.x + sc!.x) / 2, y: Math.min(sa!.y, sc!.y) - 30 },
      copy(
        `${a.name} ${valueOf(s, a)} / ${c.name} ${valueOf(s, c)} · ${pct}% apart (% of the higher value)`,
        `${a.name} ${valueOf(s, a)} / ${c.name} ${valueOf(s, c)} · 相差 ${pct}%（以较高值为基准）`,
      ),
      4200,
      'hunter',
    );
    s.status.prepend(picture('hunter-chart', 'halo-comms-icon'));
    s.status.dataset.haloReading = 'hunter';
    if (reduced.matches) return;
    for (const hunter of s.hunters ?? [])
      track(
        hunter.animate(
          [{ filter: 'none' }, { filter: 'drop-shadow(0 0 7px #ffb347)' }, { filter: 'none' }],
          { duration: 1400, iterations: 2 },
        ),
        s,
      );
  }
  function jackalShot(s: Stage, p: Contact) {
    if (!s.layer.isConnected) return;
    // Seat-time reading, like the patrol: shown, not announced (a pinned run's Jackal line is).
    const onAir = comms(s, jackalLine(p), 4800, false, true);
    caption(
      s,
      p,
      copy(
        `${p.name}, conc ${p.datum?.conc} · P90 ${seconds(Number(p.datum?.p90_ttft))} = ${tailOf(p).toFixed(1)}x median`,
        `${p.name}，并发 ${p.datum?.conc} · P90 ${seconds(Number(p.datum?.p90_ttft))} = 中位数 ${tailOf(p).toFixed(1)} 倍`,
      ),
      4800,
      'jackal',
    );
    if (onAir) {
      s.status.prepend(picture('jackal-sniper', 'halo-comms-icon'));
      s.status.dataset.haloReading = 'jackal';
    }
    const perch = s.jackal ? s.spots.get(s.jackal) : undefined;
    const from = perch
      ? { x: perch.x + perch.w * 0.15, y: perch.y + perch.h * 0.32 }
      : { x: s.box.w, y: 0 };
    const beam = stroke([from, { x: p.x, y: p.y }], 'halo-jackal-beam');
    s.art.append(beam);
    const ring = document.createElement('i');
    ring.className = 'halo-jackal-hit';
    ring.style.transform = `translate(${p.x}px,${p.y}px)`;
    s.layer.append(ring);
    const shot = track(
      beam.animate(
        [{ opacity: 0 }, { opacity: 1, offset: 0.1 }, { opacity: 1, offset: 0.7 }, { opacity: 0 }],
        {
          duration: 1800,
        },
      ),
      s,
    );
    const hit = track(
      ring.animate(
        [
          { opacity: 0 },
          { opacity: 1, offset: 0.15 },
          { opacity: 1, offset: 0.75 },
          { opacity: 0 },
        ],
        {
          duration: 1800,
        },
      ),
      s,
    );
    const clear = () => {
      beam.remove();
      ring.remove();
    };
    shot.addEventListener('finish', clear, { once: true });
    shot.addEventListener('cancel', clear, { once: true });
    hit.addEventListener('cancel', clear, { once: true });
  }
  /** The knee of the leading series: the point farthest from the chord of its normalised curve. */
  function knee(points: XY[]) {
    if (points.length < 3) return undefined;
    const xs = points.map((p) => p.x);
    const ys = points.map((p) => p.y);
    const [x0, x1, y0, y1] = [Math.min(...xs), Math.max(...xs), Math.min(...ys), Math.max(...ys)];
    const n = (p: XY) => ({
      x: (p.x - x0) / (x1 - x0 || 1),
      y: (p.y - y0) / (y1 - y0 || 1),
    });
    const a = n(points[0]!);
    const c = n(points.at(-1)!);
    const len = Math.hypot(c.x - a.x, c.y - a.y) || 1;
    let best = points[0]!;
    let far = -1;
    for (const p of points) {
      const q = n(p);
      const d = Math.abs((c.x - a.x) * (a.y - q.y) - (a.x - q.x) * (c.y - a.y)) / len;
      if (d > far) {
        far = d;
        best = p;
      }
    }
    return best;
  }
  function gravityHammer(svg: SVGSVGElement, s: Stage, rerun = false) {
    const line = s.paths[0];
    const bend = line && knee(line.points);
    if (!bend) return;
    const onLine = s.contacts.filter((p) => !line.name || p.name === line.name);
    const p = (onLine.length > 0 ? onLine : s.contacts).reduce<Contact | undefined>(
      (best, q) => (!best || dist(q, bend) < dist(best, bend) ? q : best),
      undefined,
    );
    const at = p ?? { ...bend, name: line.name };
    const xTitle = svg.querySelector('.x-axis-label')?.textContent ?? '';
    const xUnit = /[(（](?<unit>[^()（）]+)[)）]\s*$/.exec(xTitle)?.groups?.unit ?? '';
    const xValue = Number(p?.datum?.x);
    const xText =
      Number.isFinite(xValue) && xValue > 0
        ? `${reading4.format(xValue)}${xUnit ? ` ${xUnit}` : ''}`
        : '';
    const yText = valueOf(s, p);
    const name = at.name || line.name;
    const told =
      xText && yText
        ? copy(
            `BRUTE CHIEFTAIN · Optimal Only. Hammer down on the knee of ${name}, conc ${p?.datum?.conc}: ${xText}, ${yText}.`,
            `野兽酋长 · 仅显示最优。重锤砸向 ${name} 的拐点，并发 ${p?.datum?.conc}：${xText}，${yText}。`,
          )
        : copy(
            `BRUTE CHIEFTAIN · Optimal Only. Hammer down on the knee of ${name}.`,
            `野兽酋长 · 仅显示最优。重锤砸向 ${name} 的拐点。`,
          );
    // A phone has the switch under the legend. With the comms strip off screen the reading
    // prints on the legend plate beside the switch; with the knee off screen too, the hammer
    // waits until the plot is scrolled back in, as the set pieces do.
    const here = mobile.matches && !rerun && !stripInView(s);
    if (here) plateReading(s, told, 'brute-hammer', 'brute', 5200);
    if (!onScreen(s, at, () => gravityHammer(svg, s, true))) return;
    if (!here) document.querySelector('.halo-legend-reading')?.remove();
    comms(s, told, 5200);
    caption(
      s,
      at,
      xText && yText
        ? copy(
            `Knee · conc ${p?.datum?.conc} · ${xText}, ${yText}`,
            `拐点 · 并发 ${p?.datum?.conc} · ${xText}，${yText}`,
          )
        : copy(`Knee of ${name}`, `${name} 的拐点`),
      3600,
      'brute',
    );
    s.status.prepend(picture('brute-hammer', 'halo-comms-icon'));
    s.status.dataset.haloReading = 'brute';
    s.layer.querySelector('.halo-cast-brute')?.remove();
    const brute = picture('brute-hammer', 'halo-cast-actor halo-cast-brute');
    brute.dataset.chartCast = 'brute';
    const size = mobile.matches ? { w: 34, h: 64 } : { w: 46, h: 86 };
    Object.assign(brute.style, { width: `${size.w}px`, height: `${size.h}px` });
    s.layer.append(brute);
    const wave = document.createElement('i');
    wave.className = 'halo-hammer-wave';
    wave.style.transform = `translate(${at.x}px,${at.y}px)`;
    s.layer.append(wave);
    const land = `translate(${at.x - size.w * 0.7}px,${at.y - size.h + 2}px)`;
    const run = track(
      brute.animate(
        reduced.matches
          ? [
              { transform: land, opacity: 1 },
              { transform: land, opacity: 1, offset: 0.85 },
              { transform: land, opacity: 0 },
            ]
          : [
              {
                transform: `translate(${-size.w}px,${at.y - size.h - 60}px)`,
                opacity: 0,
              },
              {
                transform: `translate(${(at.x - size.w) / 2}px,${at.y - size.h - 70}px)`,
                opacity: 1,
                offset: 0.14,
              },
              { transform: land, opacity: 1, offset: 0.26 },
              { transform: land, opacity: 1, offset: 0.86 },
              { transform: land, opacity: 0 },
            ],
        { duration: 3600, easing: 'ease-out' },
      ),
      s,
    );
    const slam = track(
      wave.animate(
        reduced.matches
          ? [{ opacity: 0.9 }, { opacity: 0.9, offset: 0.8 }, { opacity: 0 }]
          : [
              { opacity: 0, scale: 0.2 },
              { opacity: 0, scale: 0.2, offset: 0.25 },
              { opacity: 1, scale: 0.6, offset: 0.3 },
              { opacity: 0, scale: 2.6, offset: 0.62 },
              { opacity: 0, scale: 2.6 },
            ],
        { duration: 3600 },
      ),
      s,
    );
    const clear = () => {
      brute.remove();
      wave.remove();
      dropCaption(s, 'brute');
    };
    run.addEventListener('finish', clear, { once: true });
    run.addEventListener('cancel', clear, { once: true });
    slam.addEventListener('cancel', clear, { once: true });
  }

  function refresh() {
    frame = 0;
    for (const [svg, stage] of stages) {
      if (svg.isConnected && !contrast.matches) continue;
      unseat(svg, stage);
    }
    if (contrast.matches || document.hidden) return;
    document.querySelectorAll<SVGSVGElement>(liveCharts).forEach(seat);
  }
  function schedule() {
    if (!frame) frame = requestAnimationFrame(refresh);
  }
  /** The stage in view, else the first live one (a phone's controls sheet scrolls it away). */
  function liveStage() {
    return current() ?? [...stages.entries()].find(([svg]) => svg.isConnected)?.[1];
  }
  function current() {
    return [...stages.entries()].find(([svg, s]) => {
      const rect = s.layer.getBoundingClientRect();
      return svg.isConnected && rect.bottom > 0 && rect.top < innerHeight;
    })?.[1];
  }
  function flushDrive() {
    if (!driveQueued || gameOpen || document.hidden || reduced.matches) return;
    const s = current();
    if (!s || s.animations.size >= 2 || s.layer.getBoundingClientRect().bottom > innerHeight - 20)
      return;
    driveQueued = false;
    warthog(s);
    fly(s);
  }
  function resolve(event: PointerEvent | MouseEvent | WheelEvent) {
    const target = event.target;
    if (!(target instanceof Element)) return undefined;
    // The canvas point surface and tooltip shell sit beside the SVG inside the same host.
    const svg =
      target.closest<SVGSVGElement>(liveCharts) ??
      target.closest('.halo-cast-host')?.querySelector<SVGSVGElement>(`:scope > ${liveCharts}`);
    return svg ? stages.get(svg) : undefined;
  }
  let scroll = { x: scrollX, y: scrollY };
  const local = (s: Stage, event: { clientX: number; clientY: number }) => ({
    x: event.clientX + scroll.x - s.origin.x,
    y: event.clientY + scroll.y - s.origin.y,
  });
  function nearContact(s: Stage, event: MouseEvent | PointerEvent) {
    const at = local(s, event);
    return s.contacts.reduce<Contact | undefined>(
      (best, p) =>
        p.interactive !== false && dist(p, at) <= 12 && (!best || dist(p, at) < dist(best, at))
          ? p
          : best,
      undefined,
    );
  }
  // Halo motion tracker: the locked contact at the centre, real neighbouring markers as blips.
  function motionTracker(s: Stage, p?: Contact) {
    s.tracker?.remove();
    s.tracker = undefined;
    if (!p || contrast.matches) return;
    const size = mobile.matches ? 74 : 92;
    const reach = mobile.matches ? 70 : 110;
    const nearby = s.contacts.filter((q) => q !== p && dist(q, p) <= reach);
    const b = s.box;
    const w = size;
    const h = size + 14;
    // Seat the disc where it covers no drawn line label, no marker and the comms line; corners first.
    const status = s.status.getBoundingClientRect();
    const layer = s.layer.getBoundingClientRect();
    const commsBox: Bounds = {
      x: status.left - layer.left,
      y: status.top - layer.top,
      w: status.width,
      h: status.height,
    };
    const corners = [
      { x: 0, y: 0 },
      { x: b.w, y: 0 },
      { x: 0, y: b.h },
      { x: b.w, y: b.h },
    ];
    // Captions and medals already showing: the disc is seated clear of them.
    const shownCaptions = [
      ...s.layer.querySelectorAll<HTMLElement>('.halo-cast-caption, .halo-double-kill'),
    ]
      .map((n) => inLayer(s, n.getBoundingClientRect()))
      .filter((c) => c.w > 2 && c.h > 2);
    const actors = [...s.spots.values()];
    // What a seat costs, or any figure at or over `limit` once it is known not to beat it. The
    // pull to the nearest corner is worked first and nothing else can lower it, so most seats
    // are dropped on it alone; the sums run in the same order as ever, so the seat chosen is
    // the same one. (Every seat priced in full on each new contact held a hover frame.)
    const centre = { x: 0, y: 0 };
    const cost = (q: Spot, limit: number) => {
      centre.x = q.x + q.w / 2;
      centre.y = q.y + q.h / 2;
      let near = Infinity;
      for (const k of corners) near = Math.min(near, dist(k, centre));
      const pull = near * 0.5;
      if (pull >= limit) return pull;
      let c = 0;
      for (const r of s.labels) {
        const ow = Math.min(q.x + q.w, r.x + r.w + 4) - Math.max(q.x, r.x - 4);
        const oh = Math.min(q.y + q.h, r.y + r.h + 4) - Math.max(q.y, r.y - 4);
        if (ow > 0 && oh > 0) c += 10_000 + ow * oh * 10;
      }
      if (c + pull >= limit) return c + pull;
      for (const m of s.contacts)
        if (m.x > q.x - 7 && m.x < q.x + q.w + 7 && m.y > q.y - 7 && m.y < q.y + q.h + 7)
          c += 4_000;
      if (c + pull >= limit) return c + pull;
      if (commsBox.w && overlaps(q, commsBox, 3)) c += 2_000;
      for (const held of shownCaptions) if (overlaps(q, held, 4)) c += 6_000;
      for (const actor of actors) if (overlaps(q, actor)) c += 300;
      return c + pull;
    };
    let box: Spot = { x: b.w - w - 6, y: 6, w, h };
    let best = Infinity;
    const trial = { x: 0, y: 0, w, h };
    for (let y = 4; y <= b.h - h - 4; y += 8) {
      for (let x = 4; x <= b.w - w - 4; x += 8) {
        trial.x = x;
        trial.y = y;
        const c = cost(trial, best);
        if (c < best) {
          best = c;
          box = { x, y, w, h };
        }
      }
    }
    const node = document.createElement('div');
    node.className = 'halo-motion-tracker';
    node.dataset.haloContacts = String(nearby.length);
    node.style.transform = `translate(${box.x}px,${box.y}px)`;
    node.style.width = `${size}px`;
    const face = () => {
      const svg = document.createElementNS(svgNs, 'svg');
      svg.setAttribute('viewBox', '0 0 100 100');
      return svg;
    };
    const base = face();
    const ring = document.createElementNS(svgNs, 'circle');
    ring.setAttribute('class', 'halo-tracker-ring');
    ring.setAttribute('cx', '50');
    ring.setAttribute('cy', '50');
    ring.setAttribute('r', '47');
    base.append(ring);
    const sweep = face();
    sweep.setAttribute('class', 'halo-tracker-sweep');
    const wedge = document.createElementNS(svgNs, 'path');
    wedge.setAttribute('d', 'M50 50L50 3A47 47 0 0 1 90.7 26.5Z');
    sweep.append(wedge);
    const disc = face();
    for (const q of nearby) {
      const blip = document.createElementNS(svgNs, 'circle');
      blip.setAttribute(
        'class',
        q.name && q.name === p.name ? 'halo-tracker-ally' : 'halo-tracker-foe',
      );
      blip.setAttribute('cx', (50 + ((q.x - p.x) / reach) * 44).toFixed(1));
      blip.setAttribute('cy', (50 + ((q.y - p.y) / reach) * 44).toFixed(1));
      blip.setAttribute('r', '4.2');
      disc.append(blip);
    }
    const self = document.createElementNS(svgNs, 'path');
    self.setAttribute('class', 'halo-tracker-self');
    self.setAttribute('d', 'M50 43L55 55L50 52L45 55Z');
    disc.append(self);
    const count = document.createElement('b');
    count.textContent = copy(`${nearby.length} CONTACTS`, `${nearby.length} 个目标`);
    node.append(base, sweep, disc, count);
    s.layer.append(node);
    s.tracker = node;
  }
  // Overshield: the top real marker on the chart gets the Combat Evolved shield shimmer.
  function overshield(s: Stage, p?: Contact) {
    const leader = s.leader;
    const on = Boolean(
      p && leader && p.name === leader.name && p.shape === leader.shape && dist(p, leader) < 2,
    );
    if (!on) {
      s.shield?.remove();
      s.shield = undefined;
      return;
    }
    if (s.shield || !p) return;
    const ring = document.createElement('i');
    ring.className = 'halo-overshield';
    ring.style.transform = `translate(${p.x}px,${p.y}px)`;
    s.layer.append(ring);
    s.shield = ring;
    speak('shield-recharge');
    comms(s, shieldLine(s, p), 2600);
  }
  function shieldLine(s: Stage, p: Contact) {
    const value = valueOf(s, p);
    return p.name
      ? value
        ? copy(
            `OVERSHIELD · ${p.name} holds the top of the chart at ${value}.`,
            `超级护盾 · ${p.name} 以 ${value} 位居图表之巅。`,
          )
        : copy(
            `OVERSHIELD · ${p.name} holds the top of the chart.`,
            `超级护盾 · ${p.name} 位居图表之巅。`,
          )
      : copy('OVERSHIELD · Top contact shielded.', '超级护盾 · 顶端目标已护盾。');
  }
  function plasma(s: Stage, p?: Contact) {
    if (
      p === s.lock ||
      (p && s.lock && p.name === s.lock.name && p.shape === s.lock.shape && dist(p, s.lock) < 2)
    )
      return;
    const previous = s.marker;
    if (previous) {
      s.burst?.cancel();
      if (reduced.matches) previous.remove();
      else {
        previous.dataset.plasma = 'burst';
        const burst = track(
          previous.animate(
            [
              { scale: 1, opacity: 1 },
              { scale: 1.6, opacity: 0 },
            ],
            { duration: 610, easing: 'ease-out' },
          ),
        );
        s.burst = burst;
        const clear = () => {
          if (s.burst === burst) s.burst = undefined;
          previous.remove();
        };
        burst.addEventListener('finish', clear, { once: true });
        burst.addEventListener('cancel', clear, { once: true });
      }
    }
    s.lock = p;
    s.marker = undefined;
    motionTracker(s, p);
    overshield(s, p);
    if (!p) return;
    const bead = document.createElement('i');
    bead.className = 'halo-plasma-stick';
    bead.dataset.haloPrecision = p.shape ?? 'circle';
    // Seated up-right of the marker it sticks to, clear of the marker itself.
    bead.style.transform = `translate(${p.x + 17}px,${p.y - 17}px)`;
    s.layer.append(bead);
    s.marker = bead;
    comms(s, craigLine(p));
  }
  const craigLine = (p: Contact) =>
    p.name
      ? copy(`CRAIG · Watching ${p.name}. No reaction.`, `克雷格 · 正看着 ${p.name}。面不改色。`)
      : copy('CRAIG · Target in sight. No reaction.', '克雷格 · 已发现目标。面不改色。');
  function stepAside(s: Stage, at: XY | undefined) {
    for (const actor of s.layer.querySelectorAll<HTMLElement>(
      '.halo-cast-actor, .halo-echo-419, .halo-chart-warthog',
    )) {
      const live = s.patrolling.has(actor) ? actor.getBoundingClientRect() : undefined;
      const r = live
        ? {
            x: live.left - s.box.x,
            y: live.top - s.box.y,
            w: live.width,
            h: live.height,
          }
        : movers.has(actor)
          ? moverBox(actor)
          : s.spots.get(actor);
      const near = Boolean(
        at &&
        r &&
        at.x >= r.x - 50 &&
        at.x <= r.x + r.w + 50 &&
        at.y >= r.y - 50 &&
        at.y <= r.y + r.h + 50,
      );
      if (!near) delete actor.dataset.stepAside;
      else if (actor.dataset.stepAside === undefined)
        // "held" outranks a keyframe animation that is setting the sprite's opacity. A sprite
        // with none takes the plain rule, whose 100 ms fade the compositor runs by itself: a
        // fade under an !important value is stepped on the page's own thread instead, which
        // kept that thread drawing a frame every refresh through the fade.
        actor.dataset.stepAside = actor.getAnimations().some((animation) => setsOpacity(animation))
          ? 'held'
          : '';
    }
  }
  let hoverFrame = 0;
  function pointer(event: PointerEvent) {
    cursor = { x: event.clientX, y: event.clientY };
    if (hoverFrame) cancelAnimationFrame(hoverFrame);
    hoverFrame = requestAnimationFrame(() => {
      hoverFrame = 0;
      if (!cursor) return;
      const focused = resolve(event);
      for (const s of stages.values()) {
        stepAside(s, local(s, { clientX: cursor.x, clientY: cursor.y }));
        plasma(s, s === focused ? nearContact(s, event) : undefined);
      }
    });
  }
  // Phone path: a tap on a marker sticks the plasma, opens the tracker and checks the overshield.
  function tap(event: PointerEvent) {
    if (event.pointerType === 'mouse' || !event.isTrusted) return;
    const focused = resolve(event);
    // Where the finger came down is read now; what the cast does about it waits until the frame
    // this tap leads to (a stock panel, a stock menu) has been painted.
    const marks = [...stages.values()].map((s) => ({
      s,
      p: s === focused ? nearContact(s, event) : undefined,
      at: s === focused ? local(s, event) : undefined,
    }));
    afterPaint(() => {
      for (const { s, p, at } of marks) {
        if (!s.layer.isConnected) continue;
        if (s === focused || s.lock) plasma(s, p);
        stepAside(s, at);
      }
    });
    if (focused) {
      const svg = [...stages].find(([, v]) => v === focused)?.[0];
      if (svg && event.isPrimary === false) zoomGesture(svg);
    }
  }
  function leave(event: PointerEvent) {
    if (event.relatedTarget || event.pointerType !== 'mouse') return;
    stages.forEach((s) => {
      plasma(s);
      s.layer.querySelectorAll<HTMLElement>('[data-step-aside]').forEach((actor) => {
        delete actor.dataset.stepAside;
      });
    });
  }
  function birthday(s: Stage, p: Contact) {
    speak('grunt-birthday');
    // A pin on the shielded leader keeps the Overshield reading; the party is added to it.
    const value = valueOf(s, p);
    const spark = sparkClause(p);
    comms(
      s,
      (s.shield && s.lock && dist(s.lock, p) < 2
        ? `${shieldLine(s, p)} ${copy('GRUNT BIRTHDAY PARTY!', '野猪兽生日派对！')}`
        : p.name && value
          ? copy(
              `GRUNT BIRTHDAY PARTY · ${p.name} pinned at ${value}!`,
              `野猪兽生日派对 · 已固定 ${p.name}：${value}！`,
            )
          : copy('GRUNT BIRTHDAY PARTY · Contact pinned!', '野猪兽生日派对 · 已固定目标！')) +
        (spark ? ` ${spark}` : ''),
      spark ? 5200 : 3600,
    );
    if (spark) {
      s.status.prepend(picture('guilty-spark', 'halo-comms-icon'));
      s.status.dataset.haloReading = 'spark';
    }
    confetti(s, p);
  }
  function doubleKill(s: Stage, first: Contact, second: Contact) {
    speak('double-kill');
    const ratio =
      first.perGpu && second.perGpu && Number.isFinite(first.perGpu / second.perGpu)
        ? Math.max(first.perGpu, second.perGpu) / Math.min(first.perGpu, second.perGpu)
        : 0;
    const names = first.name && second.name ? `${second.name} / ${first.name}` : '';
    comms(
      s,
      ratio && names
        ? copy(
            `DOUBLE KILL · ${names}: ${ratio.toFixed(2)}× tok/s/chip apart`,
            `双杀 · ${names}：tok/s/chip 相差 ${ratio.toFixed(2)} 倍`,
          )
        : names
          ? copy(`DOUBLE KILL · ${names}`, `双杀 · ${names}`)
          : copy('DOUBLE KILL', '双杀'),
      4200,
    );
    taunt(s, first, second);
    const badge = document.createElement('span');
    badge.className = 'halo-double-kill';
    // `translate`, not `transform`: the pop animates `scale`, which applies before `transform`
    // and would scale the position too, flinging the medal across captions mid-pop.
    badge.style.translate = `${clamp(second.x, 34, s.box.w - 34)}px ${clamp(second.y, 52, s.box.h)}px`;
    const art = picture('double-kill-medal');
    art.dataset.haloSize = mobile.matches ? '48x48' : '64x64';
    badge.dataset.haloArt = 'double-kill-medal';
    const label = document.createElement('b');
    label.textContent = copy('DOUBLE KILL', '双杀');
    badge.append(art, label);
    // The two pins it is about, so the ratio can be recomputed from the plotted rows.
    badge.dataset.haloPins = [first, second]
      .map((p) => `${Math.round(p.x)},${Math.round(p.y)}`)
      .join(';');
    badge.dataset.haloRatio = ratio ? ratio.toFixed(2) : '';
    // One medal at a time: the newest replaces any still popping.
    s.layer.querySelectorAll('.halo-double-kill').forEach((n) => n.remove());
    s.layer.append(badge);
    holdPatrols(s, badge);
    claimMedalBox(s, badge);
    const pop = track(
      badge.animate(
        reduced.matches
          ? [{ opacity: 1 }, { opacity: 1, offset: 0.8 }, { opacity: 0 }]
          : [
              { opacity: 0, scale: 0.4 },
              { opacity: 1, scale: 1.18, offset: 0.12 },
              { opacity: 1, scale: 1, offset: 0.22 },
              { opacity: 1, scale: 1, offset: 0.82 },
              { opacity: 0, scale: 1 },
            ],
        { duration: 2200, easing: 'ease-out' },
      ),
      s,
    );
    pop.addEventListener('finish', () => badge.remove(), { once: true });
    pop.addEventListener('cancel', () => badge.remove(), { once: true });
  }
  const medals = [
    ['triple-kill-medal', 'TRIPLE KILL', '三杀'],
    ['overkill-medal', 'OVERKILL', '超杀'],
    ['killtacular-medal', 'KILLTACULAR', '杀戮狂欢'],
  ] as const;
  /** The announcer past Double Kill: Triple Kill, Overkill, then Killtacular for every pin after. */
  function multiKill(s: Stage, chain: Contact[]) {
    const [file, en, cn] = medals[Math.min(chain.length - 3, medals.length - 1)]!;
    const values = chain.map((p) => p.value ?? NaN).filter((v) => Number.isFinite(v) && v > 0);
    const low = values.length > 0 ? Math.min(...values) : 0;
    const high = values.length > 0 ? Math.max(...values) : 0;
    const unit = s.unit ? ` ${s.unit}` : '';
    const names = new Set(chain.map((p) => p.name).filter(Boolean)).size;
    comms(
      s,
      low && high
        ? copy(
            `${en} · ${chain.length} pins on ${names} series, ${reading4.format(low)} to ${reading4.format(high)}${unit}.`,
            `${cn} · 连续固定 ${chain.length} 个点，覆盖 ${names} 个系列，${reading4.format(low)} 到 ${reading4.format(high)}${unit}。`,
          )
        : copy(`${en} · ${chain.length} pins.`, `${cn} · 连续固定 ${chain.length} 个点。`),
      4200,
    );
    medal(s, chain.at(-1)!, file, en, cn);
    if (low && high)
      caption(
        s,
        { x: chain.at(-1)!.x + 24, y: chain.at(-1)!.y + 40 },
        copy(
          `${chain.length} pins · ${reading4.format(low)} to ${reading4.format(high)}${unit}`,
          `${chain.length} 个点 · ${reading4.format(low)} 到 ${reading4.format(high)}${unit}`,
        ),
        2600,
        'kill',
      );
    if (mobile.matches) pairKill(s);
  }
  /**
   * Phone plots are too crowded for the medal and the kill reading to find spots one by one:
   * seat them as one stack (medal on top, reading under it), so they never cover each other.
   */
  function pairKill(s: Stage, key = 'kill') {
    const badge = s.layer.querySelector<HTMLElement>('.halo-double-kill[data-halo-medal]');
    const cap = s.layer.querySelector<HTMLElement>(`[data-halo-caption="${key}"]`);
    const mb = badge && placedBox(badge);
    const cb = cap && placedBox(cap);
    if (!badge || !cap || !mb || !cb) return;
    // Seated one by one and both clear: keep them where they are.
    const alone = obstacles(s, cap);
    if (!alone.hard.some((o) => clash(cb, o))) return;
    const g = popBox(mb);
    let cw = cb.w;
    let ch = cb.h;
    const { hard, soft } = obstacles(s, badge, cap);
    interface Stack {
      cost: number;
      mx: number;
      my: number;
      cx: number;
      cy: number;
    }
    const stack = (): Stack | undefined => {
      // Medal over the reading, reading over the medal, or side by side; the cheapest wins.
      const layouts = [
        {
          w: Math.max(g.w, cw),
          h: g.h + 4 + ch,
          m: [0.5, 0],
          c: [0.5, g.h + 4],
        },
        {
          w: Math.max(g.w, cw),
          h: g.h + 4 + ch,
          m: [0.5, ch + 4],
          c: [0.5, 0],
        },
        {
          w: g.w + 4 + cw,
          h: Math.max(g.h, ch),
          m: [0, 0.5],
          c: [g.w + 4, 0.5],
        },
        {
          w: g.w + 4 + cw,
          h: Math.max(g.h, ch),
          m: [cw + 4, 0.5],
          c: [0, 0.5],
        },
      ] as const;
      let found: Stack | undefined;
      for (const l of layouts) {
        // A stack wider or taller than the plot would run out of it: not a layout.
        if (l.w > s.box.w || l.h > s.box.h) continue;
        const maxX = Math.max(0, s.box.w - l.w);
        const maxY = Math.max(0, s.box.h - l.h);
        const start = {
          x: clamp(g.x + g.w / 2 - l.w / 2, 0, maxX),
          y: clamp(g.y, 0, maxY),
          w: l.w,
          h: l.h,
        };
        const pick = bestSpot(s, [start], badge, cap);
        const mx = pick.x + partAt(l.m[0], l.w, g.w);
        const my = pick.y + partAt(l.m[1], l.h, g.h);
        const cx = pick.x + partAt(l.c[0], l.w, cw);
        const cy = pick.y + partAt(l.c[1], l.h, ch);
        const parts = [
          { x: mx, y: my, w: g.w, h: g.h },
          { x: cx, y: cy, w: cw, h: ch },
        ];
        const cost = parts.reduce(
          (sum, b) =>
            sum +
            (hard.some((o) => clash(b, o)) ? 1e9 : 0) +
            soft.reduce((acc, o) => acc + area(b, o), 0),
          0,
        );
        if (!found || cost < found.cost) found = { cost, mx, my, cx, cy };
      }
      return found;
    };
    let best = stack();
    if (!best && cap.style.maxInlineSize) {
      // The reading was re-wrapped wide to find a band by itself; stacked, it takes its usual wrap.
      cap.style.maxInlineSize = '';
      cw = cap.offsetWidth;
      ch = cap.offsetHeight;
      best = stack();
    }
    if (!best) return;
    const [tx, ty] = (badge.style.translate || '0px 0px')
      .split(' ')
      .map((v) => parseFloat(v) || 0) as [number, number];
    badge.style.translate = `${tx + best.mx - g.x}px ${ty + best.my - g.y}px`;
    badge.dataset.haloBox = [best.mx + (g.w - mb.w) / 2, best.my + (g.h - mb.h) / 2, mb.w, mb.h]
      .map(Math.round)
      .join(',');
    cap.style.transform = `translate(${Math.round(best.cx)}px,${Math.round(best.cy)}px)`;
    cap.dataset.haloBox = [best.cx, best.cy, cw, ch].map(Math.round).join(',');
    s.art.querySelector(`[data-halo-leader="${key}"]`)?.remove();
    // Keep the leader back to the pinned group when it can run clear of the medal.
    const [ax, ay] = (cap.dataset.haloAt ?? '').split(',').map(Number) as [number, number];
    delete cap.dataset.haloLeaderBlocked;
    if (!Number.isFinite(ax) || !Number.isFinite(ay)) return;
    const nearY = best.cy > ay ? best.cy : best.cy + ch;
    if (Math.abs(nearY - ay) <= 26) return;
    const from = { x: ax, y: ay };
    const to = { x: clamp(ax, best.cx + 6, best.cx + cw - 6), y: nearY };
    const medalAt = { x: best.mx - 2, y: best.my - 2, w: g.w + 4, h: g.h + 4 };
    const crosses = Array.from({ length: 33 }, (_, k) => k / 32).some((t) =>
      clash(
        {
          x: from.x + (to.x - from.x) * t,
          y: from.y + (to.y - from.y) * t,
          w: 1,
          h: 1,
        },
        medalAt,
      ),
    );
    if (crosses) {
      cap.dataset.haloLeaderBlocked = 'medal';
      return;
    }
    const leader = stroke([from, to], 'halo-caption-leader');
    leader.dataset.haloLeader = key;
    s.art.append(leader);
  }
  /** A short caption with the moment's real numbers, on the plot beside the point it is about. */
  /** Seat-time captions, re-placed on every re-seat: they never evict a moment's own caption. */
  const seatCaptions = new Set(['hunter', 'jackal']);
  function caption(s: Stage, at: XY, text: string, hold: number, key: string) {
    const others = [...s.layer.querySelectorAll<HTMLElement>('[data-halo-caption]')].filter(
      (n) => n.dataset.haloCaption !== key,
    );
    if (
      seatCaptions.has(key) &&
      others.some((n) => !seatCaptions.has(n.dataset.haloCaption ?? ''))
    ) {
      dropCaption(s, key);
      return;
    }
    // A new moment: marks and beams left on the plot by an earlier one leave with its caption.
    // What this moment has just drawn was added in this same task and is not yet stamped.
    if (!seatCaptions.has(key) && !s.layer.querySelector(`[data-halo-caption="${key}"]`)) {
      for (const fx of s.layer.querySelectorAll('.halo-fx')) if (born.has(fx)) retire(fx);
      for (const fx of s.art.querySelectorAll(momentArt)) if (born.has(fx)) fx.remove();
    }
    // One caption at a time: the newest moment's caption replaces any still showing.
    dropCaption(s, key);
    for (const other of others) dropCaption(s, other.dataset.haloCaption ?? '', other);
    // A set piece leaves with its caption: the new moment's own piece is the only one kept.
    if (!seatCaptions.has(key))
      for (const old of s.layer.querySelectorAll<HTMLElement>('.halo-piece'))
        if (old.dataset.haloPiece !== key) old.remove();
    const node = document.createElement('span');
    node.className = 'halo-cast-caption';
    node.dataset.haloCaption = key;
    node.dataset.haloAt = `${Math.round(at.x)},${Math.round(at.y)}`;
    node.dataset.haloValue = text;
    node.replaceChildren(unsplit(text));
    born.set(node, performance.now());
    cited.set(node, citesOf(s, text));
    s.layer.append(node);
    if (Number.isFinite(hold)) {
      // The walking crew holds still while a timed caption shows, so nobody walks under it.
      node.dataset.haloTimed = '';
      holdPatrols(s, node);
    }
    settleCaption(s, node);
    watchCaptions();
    if (!Number.isFinite(hold)) {
      // Held for as long as its state lasts; the state's exit removes it.
      node.animate([{ opacity: 0 }, { opacity: 1 }], {
        duration: 300,
        fill: 'forwards',
      });
      return node;
    }
    const fade = track(
      node.animate(
        [{ opacity: 0 }, { opacity: 1, offset: 0.06 }, { opacity: 1, offset: 0.9 }, { opacity: 0 }],
        {
          duration: hold,
        },
      ),
      s,
    );
    fade.addEventListener('finish', () => dropCaption(s, key, node), {
      once: true,
    });
    fade.addEventListener('cancel', () => dropCaption(s, key, node), {
      once: true,
    });
    return node;
  }
  /**
   * While a caption shows, nothing in the cast stands or walks under it: each frame, a sprite
   * whose own spot meets a caption is moved (never hidden or resized) just clear of it, and
   * steps back once the caption has gone or it has walked on. A caption the comms strip has
   * grown into (its line wraps longer) is re-seated, leader line and all.
   */
  const stepped = new Map<HTMLElement, XY>();
  let guard = 0;
  function wakeGuard() {
    if (guardWait) watchCaptions();
  }
  function watchCaptions() {
    // At once, so a caption is never on screen for a frame with a sprite under it.
    cancelAnimationFrame(guard);
    window.clearTimeout(guardWait);
    guardFrame();
  }
  /**
   * Is anything in the cast in motion? The guard follows it frame by frame only then. While a
   * caption shows over a cast that stands still it looks again a few times a second instead, so
   * the page is not kept drawing frames: a stock panel opened meanwhile is painted as soon as
   * it would be without the theme, not at the next frame the guard had already asked for.
   */
  const moves = new WeakMap<Animation, boolean>();
  const guarded = '[data-chart-cast], .halo-piece, .halo-motion-tracker';
  const geometry =
    /^(?:transform|translate|scale|left|top|right|bottom|inset|offset[A-Z]|width|height)/;
  function castMoving() {
    for (const s of stages.values()) {
      if (!s.layer.isConnected) continue;
      for (const animation of s.layer.getAnimations({ subtree: true })) {
        if (animation.playState !== 'running') continue;
        let known = moves.get(animation);
        if (known === undefined) {
          // Only an animation that carries a sprite somewhere counts: fades, glows and the
          // tracker's sweep leave every box where it is.
          const fx = animation.effect as KeyframeEffect | null;
          const target = fx?.target;
          known = Boolean(
            fx &&
            target &&
            !target.closest('.halo-cast-caption, .halo-tracker-sweep') &&
            (target.closest(guarded) || target.querySelector(guarded)) &&
            fx.getKeyframes().some((kf) => Object.keys(kf).some((k) => geometry.test(k))),
          );
          moves.set(animation, known);
        }
        if (known) return true;
      }
    }
    return false;
  }
  /** A sprite that joins the plot while a caption shows is checked before it is first painted. */
  const arrivals = new MutationObserver((records) => {
    const now = performance.now();
    for (const r of records) for (const n of r.addedNodes) if (!born.has(n)) born.set(n, now);
    const joined = records.some((r) =>
      [...r.addedNodes].some(
        (n) => n instanceof HTMLElement && n.matches('[data-chart-cast], .halo-piece'),
      ),
    );
    if (joined) watchCaptions();
  });
  /**
   * A comms line that wraps upward stops at the notice rail above the plot, so the rail's link
   * and dismiss button stay uncovered: the extra lines go down into the plot instead.
   */
  function seatStrip(s: Stage) {
    const node = s.status;
    if (!node.isConnected) return;
    node.style.translate = '';
    const r = node.getBoundingClientRect();
    if (!r.height) return;
    let floor = r.top;
    for (const rail of document.querySelectorAll('.halo-chart-notice')) {
      const q = rail.getBoundingClientRect();
      if (q.height && q.bottom > r.top && q.top < r.bottom && q.right > r.left && q.left < r.right)
        floor = Math.max(floor, q.bottom + 2);
    }
    if (floor > r.top + 0.5) node.style.translate = `0 ${Math.round(floor - r.top)}px`;
  }
  const stripSize = new ResizeObserver((entries) => {
    for (const entry of entries)
      for (const s of stages.values()) if (s.status === entry.target) seatStrip(s);
    // A strip that grew may now reach a caption.
    if (guardWait) watchCaptions();
  });
  function guardFrame() {
    guard = 0;
    guardWait = 0;
    let any = false;
    for (const s of stages.values()) {
      if (!s.layer.isConnected) continue;
      const caps = [...s.layer.querySelectorAll<HTMLElement>('.halo-cast-caption')];
      if (caps.length > 0 && s.status.isConnected && s.status.textContent) {
        const strip = inLayer(s, s.status.getBoundingClientRect());
        for (const cap of caps) {
          const b = placedBox(cap);
          if (b && overlaps(b, strip, 1)) settleCaption(s, cap);
        }
      }
      const boxes = caps
        .map((n) => inLayer(s, n.getBoundingClientRect()))
        .filter((b) => b.w > 2 && b.h > 2);
      // A set piece that stands on its point for its whole stay: the crew gives it its ground.
      const grounds = [...s.layer.querySelectorAll<HTMLElement>('.halo-piece[data-halo-ground]')]
        .map(placedBox)
        .filter((m): m is Box => m !== undefined);
      if (boxes.length > 0 || grounds.length > 0) any = true;
      // Medals stay where they were seated: a sprite stepping clear of a caption does not stop
      // on one.
      const seated = [...s.layer.querySelectorAll<HTMLElement>('.halo-double-kill')]
        .map(placedBox)
        .filter((m): m is Box => m !== undefined);
      for (const el of s.layer.querySelectorAll<HTMLElement>(
        '[data-chart-cast], .halo-piece, .halo-motion-tracker',
      )) {
        const had = stepped.get(el);
        const blocks =
          grounds.length > 0 && el.dataset.chartCast !== undefined ? [...boxes, ...grounds] : boxes;
        if (blocks.length === 0) {
          if (had) el.style.translate = '';
          stepped.delete(el);
          continue;
        }
        const r = wholeBox(s, el);
        if (r.w <= 2 || r.h <= 2) continue;
        const own = {
          x: r.x - (had?.x ?? 0),
          y: r.y - (had?.y ?? 0),
          w: r.w,
          h: r.h,
        };
        const move = clearOf(s, own, blocks, had, seated);
        if (move.x === (had?.x ?? 0) && move.y === (had?.y ?? 0)) continue;
        if (move.x === 0 && move.y === 0) {
          el.style.translate = '';
          stepped.delete(el);
        } else {
          el.style.translate = `${move.x}px ${move.y}px`;
          stepped.set(el, move);
        }
      }
    }
    for (const el of stepped.keys()) if (!el.isConnected) stepped.delete(el);
    if (!any) return;
    if (castMoving()) guard = requestAnimationFrame(guardFrame);
    else guardWait = window.setTimeout(guardFrame, 200);
  }
  /** The shortest whole-pixel move that takes a sprite's box clear of every caption box. */
  function clearOf(s: Stage, own: Box, boxes: Box[], had?: XY, seated: Box[] = []): XY {
    const at = (m: XY) => ({
      x: own.x + m.x,
      y: own.y + m.y,
      w: own.w,
      h: own.h,
    });
    const meets = (b: Box) => boxes.some((c) => overlaps(b, c, 1));
    if (!meets(own)) return { x: 0, y: 0 };
    const steps: XY[] = [];
    for (const c of boxes)
      steps.push(
        { x: Math.floor(c.x - 3 - (own.x + own.w)), y: 0 },
        { x: Math.ceil(c.x + c.w + 3 - own.x), y: 0 },
        { x: 0, y: Math.floor(c.y - 3 - (own.y + own.h)) },
        { x: 0, y: Math.ceil(c.y + c.h + 3 - own.y) },
      );
    // The same steps taken on past a medal, or along the caption's edge to one side of it.
    const first = steps.length;
    for (let i = 0; i < first; i++) {
      const m = steps[i]!;
      for (const c of seated) {
        if (!overlaps(at(m), c, 1)) continue;
        const left = Math.floor(c.x - 3 - (own.x + own.w));
        const right = Math.ceil(c.x + c.w + 3 - own.x);
        const up = Math.floor(c.y - 3 - (own.y + own.h));
        const down = Math.ceil(c.y + c.h + 3 - own.y);
        if (m.y === 0) steps.push({ x: m.x < 0 ? left : right, y: 0 });
        else
          steps.push({ x: 0, y: m.y < 0 ? up : down }, { x: left, y: m.y }, { x: right, y: m.y });
      }
    }
    const inside = (b: Box) => b.x >= 0 && b.y >= 0 && b.x + b.w <= s.box.w && b.y + b.h <= s.box.h;
    const far = (m: XY) => Math.abs(m.x) + Math.abs(m.y);
    const clear = steps.filter((m) => !meets(at(m)));
    const off = clear.filter((m) => !seated.some((c) => overlaps(at(m), c, 1)));
    const free = off.length > 0 ? off : clear;
    const kept = free.filter((m) => inside(at(m)));
    const pool = kept.length > 0 ? kept : free;
    if (pool.length === 0) return had ?? { x: 0, y: 0 };
    const nearest = pool.reduce((a, c) => (far(c) < far(a) ? c : a));
    // The way it already stepped is kept while that still works, so it does not hop sides.
    const same =
      had &&
      pool.find((m) => Math.sign(m.x) === Math.sign(had.x) && Math.sign(m.y) === Math.sign(had.y));
    return same && far(same) <= far(nearest) + 24 ? same : nearest;
  }
  function dropCaption(s: Stage, key: string, only?: HTMLElement) {
    const node = s.layer.querySelector<HTMLElement>(`[data-halo-caption="${key}"]`);
    if (!node || (only && node !== only)) return;
    node.remove();
    s.art.querySelector(`[data-halo-leader="${key}"]`)?.remove();
  }
  /** A rect of the page, in the stage layer's own coordinates. */
  function inLayer(s: Stage, r: DOMRect): Box {
    const base = s.layer.getBoundingClientRect();
    return {
      x: r.left - base.left,
      y: r.top - base.top,
      w: r.width,
      h: r.height,
    };
  }
  /** A sprite's box in the layer; the motion tracker's takes in its count label, wider than the disc. */
  function wholeBox(s: Stage, el: HTMLElement): Box {
    const box = inLayer(s, el.getBoundingClientRect());
    const tag = el.classList.contains('halo-motion-tracker') ? el.querySelector('b') : null;
    if (!tag) return box;
    const t = inLayer(s, tag.getBoundingClientRect());
    const x = Math.min(box.x, t.x);
    const y = Math.min(box.y, t.y);
    return {
      x,
      y,
      w: Math.max(box.x + box.w, t.x + t.w) - x,
      h: Math.max(box.y + box.h, t.y + t.h) - y,
    };
  }
  /**
   * What a caption or medal must keep clear of. Hard: every other caption, every medal and the
   * comms strip (held at its full width and two lines, since its line changes while they show).
   * Soft: the cast where they stand now, so a moment never lands on its own sprite or another.
   */
  function obstacles(s: Stage, node: HTMLElement, partner?: HTMLElement) {
    const hard = [
      ...s.layer.querySelectorAll<HTMLElement>(
        '.halo-cast-caption, .halo-double-kill, .halo-piece',
      ),
    ]
      .filter((n) => n !== node && n !== partner)
      .map(placedBox)
      .filter((b): b is Box => b !== undefined);
    if (s.status.isConnected && s.status.textContent) {
      const c = inLayer(s, s.status.getBoundingClientRect());
      const cap = parseFloat(s.status.style.maxWidth) || c.w;
      // Two lines held on desktop, three on a phone, where the narrow strip wraps more.
      hard.push({
        x: c.x,
        y: c.y,
        w: Math.max(c.w, cap),
        h: Math.max(c.h, mobile.matches ? 54 : 36),
      });
    }
    // Captions, medals, set pieces and the comms strip: nothing is ever seated over these.
    const fixed = [...hard];
    const crew = [
      ...s.layer.querySelectorAll<HTMLElement>('[data-chart-cast], .halo-motion-tracker'),
    ]
      .filter((n) => n.isConnected && n.getClientRects().length > 0)
      .map((el) => {
        // Where it stands by itself, without any step the caption guard has it take.
        const box = wholeBox(s, el);
        const off = stepped.get(el);
        return {
          el,
          box: off ? { ...box, x: box.x - off.x, y: box.y - off.y } : box,
        };
      })
      .filter(({ box }) => box.w > 2 && box.h > 2);
    const soft = crew.map(({ box }) => box);
    // One that has stepped clear of a caption is kept clear of where it stands now as well.
    for (const { el } of crew) if (stepped.has(el)) hard.push(wholeBox(s, el));
    // A caption or medal never covers a crew member where it stands: those boxes are hard too
    // (still counted as soft, so on a crowded phone plot the least-covered spot wins).
    hard.push(...soft);
    // Where the cast is heading too: each actor's rest spot and the end of any walk under way,
    // so a moment is not seated on a spot a sprite is about to stop on.
    for (const [actor, rest] of s.spots)
      if (actor !== node && actor.isConnected)
        soft.push({ x: rest.x, y: rest.y, w: rest.w, h: rest.h });
    for (const actor of s.layer.querySelectorAll('[data-chart-cast]')) {
      const mover = movers.get(actor);
      const end = mover?.route.at(-1);
      if (mover && end)
        soft.push({
          x: end.x - mover.w * mover.ax,
          y: end.y - mover.h * mover.ay,
          w: mover.w,
          h: mover.h,
        });
    }
    // The pinned run's own ring: a caption or medal stays off it whenever another spot is free.
    const ring = svgOf(s)?.querySelector('.pin-ring');
    const pinned = ring && inLayer(s, ring.getBoundingClientRect());
    if (pinned && pinned.w > 0 && pinned.h > 0) soft.push(pinned, pinned, pinned);
    return { hard, soft, fixed, crew };
  }
  /**
   * Lowest-cost spot: no hard clash first, then the least cast covered, then the earliest try.
   * Behind the preferred tries, a fine scan of the whole plot (nearest first) finds the narrow
   * clear bands a phone plot leaves between medals, captions and the comms strip.
   */
  /** Whether the last spot picked still touches something it must keep clear of. */
  let spotBlocked = false;
  function bestSpot(s: Stage, preferred: Box[], node: HTMLElement, partner?: HTMLElement) {
    const { hard, soft, fixed } = obstacles(s, node, partner);
    // A medal that stays off the stock labels drawn in the plot whenever a seat without one is
    // free: a label under it counts three times what the same area of cast does.
    if (node.dataset.haloOffLabels !== undefined)
      for (const label of s.labels) soft.push(label, label, label);
    const first = preferred[0]!;
    const scan: Box[] = [];
    const maxX = Math.max(0, s.box.w - first.w);
    const maxY = Math.max(0, s.box.h - first.h);
    for (let y = 0; y <= maxY; y += 6)
      for (let x = 0; x <= maxX; x += 12) scan.push({ x, y, w: first.w, h: first.h });
    scan.push({ x: maxX, y: maxY, w: first.w, h: first.h });
    const away = (t: Box) => Math.hypot(t.x - first.x, t.y - first.y);
    scan.sort((p, q) => away(p) - away(q));
    const tries = [...preferred, ...scan];
    let pick = tries[0]!;
    let best = Infinity;
    tries.forEach((t, i) => {
      const blocked = hard.some((o) => clash(t, o)) ? 1e9 : 0;
      const covered = soft.reduce((sum, o) => sum + area(t, o), 0);
      // With no spot clear of everything, the least covered wins: a caption, a medal, a set
      // piece or the comms strip under it counts three times what the same area of cast does.
      const over = blocked ? fixed.reduce((sum, o) => sum + area(t, o), 0) : 0;
      const cost = blocked + (covered + over * 3) * 10 + i;
      if (cost < best) {
        best = cost;
        pick = t;
      }
    });
    spotBlocked = best >= 1e9;
    return pick;
  }
  /**
   * Collision pass: a caption sits right of its point, else left, just above it. If that would
   * cover another caption, a medal, the comms strip or a standing sprite it flips below, then
   * stacks away from the point with a leader line back to it.
   */
  function settleCaption(s: Stage, node: HTMLElement) {
    const key = node.dataset.haloCaption ?? '';
    const [ax, ay] = (node.dataset.haloAt ?? '0,0').split(',').map(Number) as [number, number];
    const triesFor = (w: number, h: number) => {
      const maxX = Math.max(0, s.box.w - w);
      const maxY = Math.max(0, s.box.h - h);
      const right = ax + 14 + w <= s.box.w;
      const sides = [right ? ax + 14 : ax - 14 - w, right ? ax - 14 - w : ax + 14, ax - w / 2].map(
        (x) => clamp(x, 0, maxX),
      );
      const above = ay - h - 10;
      const below = ay + 12;
      const tries: Box[] = [];
      for (const y of [above, below]) for (const x of sides) tries.push({ x, y, w, h });
      for (let k = 1; k <= 10; k++)
        for (const [base, dir] of [
          [above, -1],
          [below, 1],
        ] as const)
          for (const x of sides) tries.push({ x, y: base + dir * k * (h + 6), w, h });
      return tries.map((t) => ({ ...t, y: clamp(t.y, 0, maxY) }));
    };
    node.style.maxInlineSize = '';
    let w = node.offsetWidth;
    let h = node.offsetHeight;
    let pick = bestSpot(s, triesFor(w, h), node);
    if (spotBlocked) {
      // No clear spot at its usual width: the same text re-wrapped wider, then narrower, fits
      // bands the usual shape cannot (type size and wording unchanged).
      const usual = { w, h };
      let fitted = false;
      for (const span of ['100%', '54%', '40%']) {
        node.style.maxInlineSize = span;
        w = node.offsetWidth;
        h = node.offsetHeight;
        if (h > s.box.h) continue;
        pick = bestSpot(s, triesFor(w, h), node);
        if (!spotBlocked) {
          fitted = true;
          break;
        }
      }
      if (!fitted) {
        node.style.maxInlineSize = '';
        ({ w, h } = usual);
        pick = makeRoom(s, node, triesFor(w, h));
      }
    }
    node.style.transform = `translate(${Math.round(pick.x)}px,${Math.round(pick.y)}px)`;
    node.dataset.haloBox = [pick.x, pick.y, w, h].map(Math.round).join(',');
    // Leader line back to the point when the caption had to move off its first spots.
    s.art.querySelector(`[data-halo-leader="${key}"]`)?.remove();
    const nearY = pick.y > ay ? pick.y : pick.y + h;
    if (Math.abs(nearY - ay) > 26) {
      const edgeX = clamp(ax, pick.x + 6, pick.x + w - 6);
      const leader = stroke(
        [
          { x: ax, y: ay },
          { x: edgeX, y: nearY },
        ],
        'halo-caption-leader',
      );
      leader.dataset.haloLeader = key;
      s.art.append(leader);
    }
  }
  /**
   * A plot too full for any clear spot: the caption takes the spot that touches no caption, medal,
   * set piece or comms line and the least crew; the crew it would touch are stepped clear of it
   * by the caption guard for as long as it shows.
   */
  function makeRoom(s: Stage, node: HTMLElement, preferred: Box[]) {
    const { fixed, crew } = obstacles(s, node);
    const first = preferred[0]!;
    const tries = [...preferred];
    const maxX = Math.max(0, s.box.w - first.w);
    const maxY = Math.max(0, s.box.h - first.h);
    for (let y = 0; y <= maxY; y += 6)
      for (let x = 0; x <= maxX; x += 12) tries.push({ x, y, w: first.w, h: first.h });
    tries.push({ x: maxX, y: maxY, w: first.w, h: first.h });
    let pick = first;
    let best = Infinity;
    for (const t of tries) {
      const cost =
        (fixed.some((o) => clash(t, o)) ? 1e9 : 0) +
        crew.reduce((sum, { box }) => sum + (clash(t, box) ? 400 + area(t, box) : 0), 0) +
        Math.hypot(t.x - first.x, t.y - first.y) * 0.5;
      if (cost < best) {
        best = cost;
        pick = t;
      }
    }
    return pick;
  }
  /** A medal's full box (node plus its nowrap label) at its current spot, at full scale. */
  function medalBox(s: Stage, node: HTMLElement): Box {
    const base = s.layer.getBoundingClientRect();
    const parts = [node, ...node.children].map((n) => n.getBoundingClientRect());
    const x0 = Math.min(...parts.map((r) => r.left)) - base.left;
    const y0 = Math.min(...parts.map((r) => r.top)) - base.top;
    const x1 = Math.max(...parts.map((r) => r.right)) - base.left;
    const y1 = Math.max(...parts.map((r) => r.bottom)) - base.top;
    return { x: x0, y: y0, w: x1 - x0, h: y1 - y0 };
  }
  /**
   * Seats a new medal (before its pop starts, so at full scale) on the point if that is clear,
   * else stacked above, beside or below it, never over another medal, a caption or the comms
   * strip and as clear of the cast as the plot allows. Records its box, grown by the pop's 1.18
   * overshoot, so captions keep clear of it, and moves any caption it now covers.
   */
  /**
   * While a medal shows, the patrolling crew and the line Warthog hold still, so nothing drives
   * or walks under it; they carry on from where they stood once the last medal has gone.
   */
  function holdPatrols(s: Stage, node: HTMLElement) {
    s.patrols.forEach((a) => a.playState === 'running' && a.pause());
    const resume = () => {
      if (s.layer.querySelector('.halo-double-kill, .halo-cast-caption[data-halo-timed]')) return;
      s.patrols.forEach((a) => a.playState === 'paused' && a.play());
    };
    const gone = new MutationObserver(() => {
      if (node.isConnected) return;
      gone.disconnect();
      resume();
    });
    gone.observe(s.layer, { childList: true });
  }
  function claimMedalBox(s: Stage, node: HTMLElement) {
    const [tx, ty] = (node.style.translate || '0px 0px')
      .split(' ')
      .map((v) => parseFloat(v) || 0) as [number, number];
    const raw = medalBox(s, node);
    const g = popBox(raw);
    const stepX = g.w + 4;
    const stepY = g.h + 4;
    const offsets: [number, number][] = [[0, 0]];
    for (let k = 1; k <= 4; k++)
      offsets.push([0, -k * stepY], [k * stepX, 0], [-k * stepX, 0], [0, k * stepY]);
    offsets.push([stepX, -stepY], [-stepX, -stepY], [stepX, stepY], [-stepX, stepY]);
    const tries = offsets.map(([dx, dy]) => {
      const x = clamp(g.x + dx, 0, Math.max(0, s.box.w - g.w));
      const y = clamp(g.y + dy, 0, Math.max(0, s.box.h - g.h));
      return { x, y, w: g.w, h: g.h };
    });
    const pick = bestSpot(s, tries, node);
    node.style.translate = `${tx + pick.x - g.x}px ${ty + pick.y - g.y}px`;
    node.dataset.haloBox = [pick.x, pick.y, pick.w, pick.h].map(Math.round).join(',');
    const own = placedBox(node)!;
    for (const cap of s.layer.querySelectorAll<HTMLElement>('.halo-cast-caption')) {
      const b = placedBox(cap);
      if (b && clash(b, own)) settleCaption(s, cap);
    }
  }
  /** A medal on a point. `en` names it in every language (data-halo-medal-id); the label is localised. */
  function medal(
    s: Stage,
    at: XY,
    file: string | undefined,
    en: string,
    cn: string,
    hold = 2600,
    offLabels = false,
  ) {
    const text = copy(en, cn);
    const node = document.createElement('span');
    node.className = 'halo-double-kill';
    node.dataset.haloMedal = text;
    node.dataset.haloMedalId = en.toLowerCase().replaceAll(/[^a-z0-9]+/g, '-');
    node.style.translate = `${clamp(at.x, 34, s.box.w - 34)}px ${clamp(at.y, file ? (mobile.matches ? 56 : 72) : 52, s.box.h)}px`;
    const label = document.createElement('b');
    label.textContent = text;
    if (file) {
      // Medals with art: 64px across on desktop, 48px on a phone, still standing on their point.
      const px = mobile.matches ? 48 : 64;
      const art = picture(file);
      art.dataset.haloSize = `${px}x${px}`;
      node.dataset.haloArt = file;
      node.append(art);
    }
    node.append(label);
    s.layer.querySelectorAll('.halo-double-kill').forEach((n) => n.remove());
    s.layer.append(node);
    if (offLabels) node.dataset.haloOffLabels = '';
    holdPatrols(s, node);
    claimMedalBox(s, node);
    const pop = track(
      node.animate(
        reduced.matches
          ? [{ opacity: 1 }, { opacity: 1, offset: 0.8 }, { opacity: 0 }]
          : [
              { opacity: 0, scale: 0.4 },
              { opacity: 1, scale: 1.18, offset: 0.12 },
              { opacity: 1, scale: 1, offset: 0.22 },
              { opacity: 1, scale: 1, offset: 0.82 },
              { opacity: 0, scale: 1 },
            ],
        { duration: hold, easing: 'ease-out' },
      ),
      s,
    );
    pop.addEventListener('finish', () => node.remove(), { once: true });
    pop.addEventListener('cancel', () => node.remove(), { once: true });
  }
  // Data readouts: original effects (glows, beams, shards, a landing ring) painted on the plot
  // at the points a number is about, each with a caption that prints that number. They are named
  // for what they show, carry no franchise art, take no pointer and do not move once painted.
  let cueContext: AudioContext | undefined;
  /** A short synthesized two-tone blip; only after a visitor's own input, never on scroll. */
  function readoutCue(pitch: number) {
    if (hushed || gameOpen || document.hidden || !haloGesture() || !haloEffectsEnabled()) return;
    const now = performance.now();
    if (now - lastVoice < 600) return;
    lastVoice = now;
    try {
      cueContext ??= new AudioContext();
      const t = cueContext.currentTime;
      const gain = cueContext.createGain();
      gain.gain.setValueAtTime(0.0001, t);
      gain.gain.exponentialRampToValueAtTime(0.08, t + 0.02);
      gain.gain.exponentialRampToValueAtTime(0.0001, t + 0.32);
      gain.connect(cueContext.destination);
      for (const [i, f] of [pitch, pitch * 1.5].entries()) {
        const osc = cueContext.createOscillator();
        osc.type = 'triangle';
        osc.frequency.setValueAtTime(f, t + i * 0.09);
        osc.connect(gain);
        osc.start(t + i * 0.09);
        osc.stop(t + 0.34);
      }
    } catch {
      // No audio device: the readout still shows.
    }
  }
  const shownContacts = (s: Stage) =>
    s.contacts.filter((p) => p.interactive !== false && p.datum && Number.isFinite(p.value));
  const keyOf = (p: Contact) => String(p.datum?.hwKey ?? '');
  /** One run, the same before and after a redraw: its series, concurrency and plotted value. */
  const runId = (p: Contact) => `${keyOf(p)}|${p.datum?.conc}|${p.value}|${p.name}`;
  /**
   * Every run drawn on the plot now, including the ones the legend's hover highlight has dimmed
   * (a hidden series is not drawn at all): what a count of "runs on the plot" has to cover.
   */
  function drawnRuns(s: Stage) {
    const svg = svgOf(s);
    const b = svg && plotBox(svg);
    if (!svg || !b) return shownContacts(s);
    return readContacts(svg, b, 0.05).filter(
      (p) => p.interactive !== false && p.datum && Number.isFinite(p.value),
    );
  }
  /** One painted effect at a layer point; kept fully opaque for most of its hold. */
  /** The size a readout's form is drawn at: 64px across on desktop, 48px on a phone. */
  const formSize = () => (mobile.matches ? 48 : 64);
  function effect(s: Stage, kind: string, at: XY, size: number, hold = 9000, extra = '') {
    const node = document.createElement('i');
    node.className = `halo-fx halo-fx-${kind} ${extra}`.trim();
    node.dataset.haloFx = kind;
    node.dataset.haloSize = `${size}x${size}`;
    node.setAttribute('aria-hidden', 'true');
    Object.assign(node.style, {
      width: `${size}px`,
      height: `${size}px`,
      translate: `${Math.round(at.x - size / 2)}px ${Math.round(at.y - size / 2)}px`,
    });
    s.layer.append(node);
    const fade = track(
      node.animate(
        [
          { opacity: 0 },
          { opacity: 1, offset: 0.06 },
          { opacity: 1, offset: 0.88 },
          { opacity: 0 },
        ],
        { duration: hold, fill: 'forwards' },
      ),
      s,
    );
    const clear = () => node.remove();
    fade.addEventListener('finish', clear, { once: true });
    fade.addEventListener('cancel', clear, { once: true });
    return node;
  }
  /** A straight beam between two layer points, drawn in the stage's art svg. */
  function readoutBeam(s: Stage, a: XY, b: XY, hold = 9000) {
    const line = document.createElementNS('http://www.w3.org/2000/svg', 'line');
    line.setAttribute('class', 'halo-fx-beam');
    for (const [k, v] of [
      ['x1', a.x],
      ['y1', a.y],
      ['x2', b.x],
      ['y2', b.y],
    ] as const)
      line.setAttribute(k, String(Math.round(v)));
    s.art.append(line);
    window.setTimeout(() => line.remove(), hold);
  }
  /** Rival gap: the first pin of a streak lights the nearest point of another series. */
  function rivalGap(s: Stage, pin: Contact) {
    const own = keyOf(pin);
    const rival = shownContacts(s)
      .filter((p) => keyOf(p) && keyOf(p) !== own)
      .reduce<Contact | undefined>(
        (best, p) => (!best || dist(p, pin) < dist(best, pin) ? p : best),
        undefined,
      );
    if (!rival || !(pin.value! > 0) || !(rival.value! > 0)) return;
    const gap = (Math.abs(pin.value! - rival.value!) / Math.max(pin.value!, rival.value!)) * 100;
    readoutBeam(s, pin, rival);
    const node = effect(s, 'rival', rival, formSize());
    node.dataset.haloFrom = `${Math.round(pin.x)},${Math.round(pin.y)}`;
    node.dataset.haloAt = `${Math.round(rival.x)},${Math.round(rival.y)}`;
    // The Elite lunges from the pinned run to the rival, energy sword first.
    const fromLeft = pin.x <= rival.x;
    piece(s, 'rival', 'elite-sword', rival, 68, 88, {
      ax: fromLeft ? 1.14 : -0.14,
      ay: 0.66,
      from: pin,
      face: fromLeft ? -1 : 1,
      travel: 420,
    });
    caption(
      s,
      { x: rival.x + 20, y: rival.y + 30 },
      copy(
        `Nearest rival · ${rival.name} ${valueOf(s, rival)} · gap ${percent1(gap)} (% of the higher value)`,
        `最近对手 · ${rival.name} ${valueOf(s, rival)} · 差距 ${percent1(gap)}（以较高值为基准）`,
      ),
      9000,
      'rival',
    );
    readoutCue(660);
  }
  /** Dense window: after a series points table closes, 4+ of its points in view are lit. */
  function denseWindow(s: Stage, hwKey: string) {
    const mine = shownContacts(s).filter((p) => keyOf(p) === hwKey);
    if (mine.length < 4) return;
    const top = mine.reduce((best, p) => (p.y < best.y ? p : best));
    // The series' top point carries the full-size shard, the rest of its points small ones.
    effect(s, 'shard', top, formSize());
    for (const p of mine) if (p !== top) effect(s, 'shard', p, 24);
    caption(
      s,
      { x: top.x + 20, y: top.y + 30 },
      copy(
        `${mine.length} points of ${top.name} in view`,
        `视图中 ${top.name} 有 ${mine.length} 个点`,
      ),
      9000,
      'dense',
    );
    readoutCue(880);
  }
  /** Largest drop: a new y metric marks the steepest fall between x-adjacent points of a series. */
  function largestDrop(s: Stage) {
    const by = new Map<string, Contact[]>();
    for (const p of shownContacts(s))
      if (keyOf(p) && Number.isFinite(Number(p.datum?.x)))
        by.set(keyOf(p), [...(by.get(keyOf(p)) ?? []), p]);
    let pick: [Contact, Contact, number] | undefined;
    for (const run of by.values()) {
      const line = run.toSorted((a, c) => Number(a.datum?.x) - Number(c.datum?.x));
      for (let i = 1; i < line.length; i++) {
        const a = line[i - 1]!.value!;
        const b = line[i]!.value!;
        const drop = a > 0 && b < a ? ((a - b) / a) * 100 : 0;
        if (drop > 0 && (!pick || drop > pick[2])) pick = [line[i - 1]!, line[i]!, drop];
      }
    }
    if (!pick) return;
    const [from, to, drop] = pick;
    readoutBeam(s, from, to);
    const node = effect(s, 'drop', to, formSize());
    node.dataset.haloAt = `${Math.round(to.x)},${Math.round(to.y)}`;
    caption(
      s,
      { x: to.x + 22, y: to.y + 30 },
      copy(
        `Largest drop · ${to.name} · ${percent1(drop)} (conc ${from.datum?.conc} → ${to.datum?.conc}; % of the value before)`,
        `最大降幅 · ${to.name} · ${percent1(drop)}（并发 ${from.datum?.conc} → ${to.datum?.conc}；以降前的值为基准）`,
      ),
      9000,
      'drop',
    );
    readoutCue(440);
  }
  /** Densest bin: a new x metric splits the shown x range in 8 and marks the fullest bin. */
  function densestBin(s: Stage) {
    const inView = shownContacts(s).filter((p) => Number.isFinite(Number(p.datum?.x)));
    if (inView.length < 2) return;
    const xs = inView.map((p) => Number(p.datum?.x));
    const lo = Math.min(...xs);
    const hi = Math.max(...xs);
    if (!(hi > lo)) return;
    const counts = Array.from({ length: 8 }, () => 0);
    for (const x of xs) counts[Math.min(7, Math.floor(((x - lo) / (hi - lo)) * 8))]! += 1;
    const bin = counts.indexOf(Math.max(...counts));
    const inBin = inView.filter(
      (p) => Math.min(7, Math.floor(((Number(p.datum?.x) - lo) / (hi - lo)) * 8)) === bin,
    );
    const cx = inBin.reduce((sum, p) => sum + p.x, 0) / inBin.length;
    const node = effect(s, 'bin', { x: cx, y: s.box.h - formSize() / 2 }, formSize());
    node.dataset.haloBin = String(bin);
    caption(
      s,
      { x: cx + 20, y: s.box.h - 40 },
      copy(
        `Densest x bin · ${counts[bin]} of ${inView.length} points`,
        `最密集的 x 区间 · ${inView.length} 个点中有 ${counts[bin]} 个`,
      ),
      9000,
      'bin',
    );
    readoutCue(520);
  }
  /** Series switched off: a sweep along where its points were, and how many series are left. */
  function seriesOff(s: Stage, hwKey: string, label: string, before: Contact[]) {
    const gone = before.filter((p) => keyOf(p) === hwKey);
    // Series still shown: the legend rows that still offer their own hide control.
    const svg = [...stages].find(([, v]) => v === s)?.[0];
    let host: Element | null | undefined = svg?.parentElement;
    while (
      host &&
      host !== document.body &&
      !host.querySelector('[data-slot="chart-legend-wrapper"]')
    )
      host = host.parentElement;
    const left = (host ?? document)
      .querySelector('[data-slot="chart-legend-wrapper"]')
      ?.querySelectorAll(
        '[role="button"][aria-label^="Hide "], [role="button"][aria-label^="隐藏"]',
      ).length;
    if (left === undefined) return;
    if (gone.length === 0) return;
    const line = gone.toSorted((a, c) => a.x - c.x);
    for (let i = 1; i < line.length; i++) readoutBeam(s, line[i - 1]!, line[i]!);
    effect(s, 'sweep', line.at(-1)!, formSize());
    caption(
      s,
      { x: line.at(-1)!.x + 20, y: line.at(-1)!.y + 30 },
      copy(`${label} off · ${left} series still shown`, `已隐藏 ${label} · 仍显示 ${left} 个系列`),
      9000,
      'off',
    );
    readoutCue(330);
  }
  /** Newest run: when the plotted dates change, a ring lands on the newest-dated point. */
  const newestSeen = new WeakMap<Stage, string>();
  function newestRun(s: Stage, asked = false, quiet = false) {
    const dated = shownContacts(s).filter((p) => /^\d{4}-\d{2}-\d{2}/.test(p.date ?? ''));
    if (dated.length === 0) return;
    const newest = dated.reduce((best, p) => (p.date! > best.date! ? p : best));
    const date = newest.date!.slice(0, 10);
    const before = newestSeen.get(s);
    newestSeen.set(s, date);
    if (quiet || (!asked && (before === undefined || before === date))) return;
    for (const ring of s.layer.querySelectorAll('.halo-fx-landing')) retire(ring);
    const node = effect(s, 'landing', newest, formSize());
    node.dataset.haloDate = date;
    caption(
      s,
      { x: newest.x + 22, y: newest.y + 30 },
      copy(`Newest run · ${date} · ${newest.name}`, `最新运行 · ${date} · ${newest.name}`),
      9000,
      'landing',
    );
    readoutCue(990);
  }
  /** Slayer: the legend narrowed to a single series; the announcer names the one left standing. */
  function slayer(svg: SVGSVGElement, s: Stage) {
    const left = seriesBest(svg, s);
    const name = svg.isConnected ? legendName(svg) : undefined;
    const p = left.find((q) => q.name === name) ?? (left.length === 1 ? left[0] : undefined);
    if (!p || legendOn(svg) !== 1) return;
    comms(
      s,
      copy(
        `SLAYER · ${p.name} is the last series standing, best ${valueOf(s, p)}.`,
        `杀戮 · ${p.name} 是最后存活的系列，最佳 ${valueOf(s, p)}。`,
      ),
      4200,
    );
    s.status.dataset.haloReading = 'slayer';
    medal(s, p, 'slayer-gametype', 'SLAYER', '杀戮', 4200);
    // The same legend change can also hand the lead to another series; the announcer's call is
    // the one for this action, so it is not held back by the crew line that swap started.
    lastVoice = 0;
    speak('slayer');
    caption(
      s,
      { x: p.x + 24, y: p.y + 40 },
      copy(`${p.name} · best ${valueOf(s, p)}`, `${p.name} · 最佳 ${valueOf(s, p)}`),
      4200,
      'slayer',
    );
  }
  // Set pieces: sourced renders that go to the plotted point a number is about, do what they
  // are known for there, and leave with the caption that prints that number.
  const svgOf = (s: Stage) => [...stages].find(([, v]) => v === s)?.[0];
  const better = (smaller: boolean, a: Contact, c: Contact) =>
    smaller ? a.value! < c.value! : a.value! > c.value!;
  /** A set piece waiting for the visitor to scroll its point into view (newest only). */
  let waiting: { s: Stage; at: XY; run: () => void; until: number; made: number } | undefined;
  /** True if the layer point is on screen now; if not, `rerun` runs once it has scrolled in. */
  function onScreen(s: Stage, at: XY, rerun: () => void) {
    const y = s.origin.y + at.y - scrollY;
    const x = s.origin.x + at.x - scrollX;
    if (y > 72 && y < innerHeight - 24 && x > 0 && x < innerWidth) return true;
    waiting = {
      s,
      at,
      run: rerun,
      until: performance.now() + 30_000,
      made: performance.now(),
    };
    return false;
  }
  function checkWaiting() {
    const w = waiting;
    if (!w) return;
    if (performance.now() > w.until || !w.s.layer.isConnected || gameOpen) {
      waiting = undefined;
      return;
    }
    const y = w.s.origin.y + w.at.y - scrollY;
    if (!(y > 72 && y < innerHeight - 24)) return;
    waiting = undefined;
    // Reached by scrolling, not by an activation: the piece shows, the clip stays silent.
    hushed = true;
    try {
      w.run();
    } finally {
      hushed = false;
    }
  }
  /** One sourced render seated at a layer point; `from` is where it comes in from. */
  function piece(
    s: Stage,
    key: string,
    file: string,
    at: XY,
    w0: number,
    h0: number,
    o: {
      ax?: number;
      ay?: number;
      from?: XY;
      hold?: number;
      face?: 1 | -1;
      travel?: number;
      /** Phone scale (0.76 unless the piece is a large one). */
      phone?: number;
      /** Layer points the piece drives through on its way in, ending at `at`. */
      route?: XY[];
      /** A second render of the same moment: the first one stays. */
      keep?: boolean;
      /** Stands on its point for its whole stay: the crew steps clear of it (see guardFrame). */
      ground?: boolean;
    } = {},
  ) {
    const k = mobile.matches ? (o.phone ?? 0.76) : 1;
    const w = Math.max(30, Math.round(w0 * k));
    const h = Math.max(30, Math.round(h0 * k));
    const ax = o.ax ?? 0.5;
    const ay = o.ay ?? 0.5;
    const maxX = Math.max(0, s.box.w - w);
    const maxY = Math.max(0, s.box.h - h);
    const x = Math.round(clamp(at.x - w * ax, 0, maxX));
    const y = Math.round(clamp(at.y - h * ay, 0, maxY));
    if (!o.keep) s.layer.querySelectorAll(`[data-halo-piece="${key}"]`).forEach((n) => n.remove());
    const node = picture(file, `halo-piece halo-piece-${key}`);
    node.dataset.haloPiece = key;
    node.dataset.haloAt = `${Math.round(at.x)},${Math.round(at.y)}`;
    node.dataset.haloBox = [x, y, w, h].join(',');
    node.dataset.haloSize = `${w}x${h}`;
    if (o.ground) node.dataset.haloGround = '';
    Object.assign(node.style, {
      width: `${w}px`,
      height: `${h}px`,
      left: `${x}px`,
      top: `${y}px`,
    });
    const face = o.face ?? 1;
    if (face === -1) node.style.scale = '-1 1';
    s.layer.append(node);
    const fade = track(
      node.animate(
        [{ opacity: 0 }, { opacity: 1, offset: 0.03 }, { opacity: 1, offset: 0.9 }, { opacity: 0 }],
        { duration: o.hold ?? 9000, fill: 'forwards' },
      ),
      s,
    );
    const clear = () => node.remove();
    fade.addEventListener('finish', clear, { once: true });
    fade.addEventListener('cancel', clear, { once: true });
    if (o.route && o.route.length > 1 && !reduced.matches) {
      // Driven in along the plotted line: one keyframe per vertex, paced by distance.
      const stops = [...o.route, at];
      const lengths = stops.map((q, i) => (i ? dist(q, stops[i - 1]!) : 0));
      const total = lengths.reduce((a, c) => a + c, 0) || 1;
      let run = 0;
      track(
        node.animate(
          stops.map((q, i) => {
            run += lengths[i]!;
            const dx = clamp(q.x - w * ax, 0, maxX) - x;
            const dy = clamp(q.y - h * ay, 0, maxY) - y;
            return {
              transform: `translate(${dx * face}px,${dy}px)`,
              offset: run / total,
            };
          }),
          { duration: o.travel ?? 700, easing: 'ease-in-out' },
        ),
        s,
      );
    } else if (o.from && !reduced.matches) {
      const dx = clamp(o.from.x - w * ax, 0, maxX) - x;
      const dy = clamp(o.from.y - h * ay, 0, maxY) - y;
      track(
        node.animate(
          [{ transform: `translate(${dx * face}px,${dy}px)` }, { transform: 'translate(0,0)' }],
          { duration: o.travel ?? 700, easing: 'cubic-bezier(0.2,0.8,0.2,1)' },
        ),
        s,
      );
    }
    return node;
  }
  /** Scorpion: a new model is on the plot; the tank rolls its best series to the best point. */
  function scorpion(s: Stage) {
    const svg = svgOf(s);
    const ranked = svg ? seriesBest(svg, s, drawnRuns(s)).filter((p) => p.datum) : [];
    const lead = ranked[0];
    if (!lead) return;
    if (!onScreen(s, lead, () => scorpion(s))) return;
    const second = ranked[1];
    const road = s.paths.find((p) => p.name === lead.name) ?? s.paths[0];
    const ends = road && road.points.length > 1 ? [road.points[0]!, road.points.at(-1)!] : [];
    const start = ends.reduce<XY>((a, c) => (dist(c, lead) > dist(a, lead) ? c : a), {
      x: lead.x > s.box.w / 2 ? 0 : s.box.w,
      y: lead.y,
    });
    // The drive: the series' own line, from its far end to the vertex nearest the best point.
    const line = road && road.points.length > 1 ? [...road.points] : [start];
    if (dist(line[0]!, lead) < dist(line.at(-1)!, lead)) line.reverse();
    const stop = line.reduce((b, q, i) => (dist(q, lead) < dist(line[b]!, lead) ? i : b), 0);
    const route = line.slice(0, stop + 1);
    const step = Math.max(1, Math.ceil(route.length / 24));
    const travel = 1700;
    const tank = piece(s, 'tank', 'scorpion', lead, 150, 69, {
      ay: 0.94,
      from: start,
      route: route.filter((_, i) => i % step === 0),
      face: start.x <= lead.x ? 1 : -1,
      travel,
    });
    tank.dataset.haloRoad = road?.name ?? '';
    comms(
      s,
      copy(
        `TANK BEATS EVERYTHING · ${modelOf()} is on the plot.`,
        `坦克碾压一切 · ${modelOf()} 已上图。`,
      ),
      4200,
    );
    s.status.dataset.haloReading = 'tank';
    const margin =
      second && second.value! > 0
        ? (Math.abs(lead.value! - second.value!) / second.value!) * 100
        : 0;
    if (second) {
      // The main gun answers the runner-up's best point.
      later(
        () => {
          if (!tank.isConnected) return;
          readoutBeam(s, { x: lead.x, y: lead.y - 18 }, second, 1400);
          effect(s, 'blast', second, 30, 1800);
        },
        reduced.matches ? 0 : travel + 100,
      );
    }
    caption(
      s,
      lead,
      second
        ? copy(
            `SCORPION · ${lead.name} ${valueOf(s, lead)} · ${percent1(margin)} clear of ${second.name} ${valueOf(s, second)} (% of the runner-up's value)`,
            `天蝎坦克 · ${lead.name} ${valueOf(s, lead)} · 领先 ${second.name}（${valueOf(s, second)}）${percent1(margin)}（以第二名的值为基准）`,
          )
        : copy(
            `SCORPION · ${lead.name} ${valueOf(s, lead)} · the only series on the plot`,
            `天蝎坦克 · ${lead.name} ${valueOf(s, lead)} · 图上唯一的系列`,
          ),
      9000,
      'tank',
    );
    pieceLine(s, 'tank', 'announcer-scorpion');
  }
  /** Killing Spree at five distinct pins, Running Riot at ten: the Halo 3 spree medals. */
  const sprees = [
    [5, 'killing-spree', 'KILLING SPREE', '连杀'],
    [10, 'running-riot', 'RUNNING RIOT', '暴走'],
  ] as const;
  let spreeTimer = 0;
  function queueSpree(s: Stage, tier: (typeof sprees)[number]) {
    window.clearTimeout(spreeTimer);
    const began = performance.now();
    const go = () => {
      if (gameOpen || !s.layer.isConnected) return;
      // The kill medal of the same pin plays out first.
      if (s.layer.querySelector('.halo-double-kill') && performance.now() - began < 9000) {
        spreeTimer = later(go, 250);
        return;
      }
      spreeMedal(s, tier);
    };
    spreeTimer = later(go, 900);
  }
  function spreeMedal(s: Stage, [count, file, en, cn]: (typeof sprees)[number]) {
    const pins = s.spree ?? [];
    const svg = svgOf(s);
    const at = pins.at(-1);
    if (!svg || !at || pins.length < count) return;
    const smaller = lowerIsBetter(svg);
    const valued = pins.filter((p) => Number.isFinite(p.value) && p.value! > 0);
    const best = valued.reduce<Contact | undefined>(
      (a, c) => (!a || better(smaller, c, a) ? c : a),
      undefined,
    );
    comms(
      s,
      copy(
        `${en} · ${pins.length} runs pinned on this plot.`,
        `${cn} · 本图已固定 ${pins.length} 个运行。`,
      ),
      4200,
    );
    s.status.dataset.haloReading = 'spree';
    // The medal stays as long as its comms line.
    medal(s, at, `${file}-medal`, en, cn, 4200, true);
    const badge = s.layer.querySelector<HTMLElement>('.halo-double-kill[data-halo-medal]');
    if (badge) {
      badge.dataset.haloSpree = String(count);
      badge.dataset.haloPins = pins.map((p) => `${Math.round(p.x)},${Math.round(p.y)}`).join(';');
    }
    if (best)
      caption(
        s,
        { x: at.x + 24, y: at.y + 40 },
        copy(
          `${pins.length} pins · best ${best.name} ${valueOf(s, best)}`,
          `${pins.length} 个点 · 最佳 ${best.name} ${valueOf(s, best)}`,
        ),
        2600,
        'spree',
      );
    if (mobile.matches) pairKill(s, 'spree');
    speak(file);
  }
  /** The crouch taunt: on a Double Kill, the Spartan stands over the weaker of the two pins. */
  function taunt(s: Stage, first: Contact, second: Contact) {
    const svg = svgOf(s);
    if (!svg || !(first.value! > 0) || !(second.value! > 0) || first.value === second.value) return;
    const [winner, loser] = better(lowerIsBetter(svg), first, second)
      ? [first, second]
      : [second, first];
    const behind = (Math.abs(winner.value! - loser.value!) / winner.value!) * 100;
    const node = piece(s, 'taunt', 'teabag', loser, 68, 68, {
      ay: 1.1,
      hold: 5200,
    });
    node.dataset.haloPins = [winner, loser]
      .map((p) => `${Math.round(p.x)},${Math.round(p.y)}`)
      .join(';');
    if (!reduced.matches)
      track(
        node.animate(
          { objectPosition: ['0% 0', '100% 0'] },
          {
            duration: 340,
            iterations: 14,
            direction: 'alternate',
            easing: 'steps(2, jump-none)',
          },
        ),
        s,
      );
    caption(
      s,
      loser,
      copy(
        `${loser.name} ${valueOf(s, loser)} · ${percent1(behind)} behind ${winner.name} ${valueOf(s, winner)} (% of the leading value)`,
        `${loser.name} ${valueOf(s, loser)} · 落后 ${winner.name}（${valueOf(s, winner)}）${percent1(behind)}（以领先值为基准）`,
      ),
      5200,
      'taunt',
    );
  }
  /** Banshee: after a zoom, it swoops to the best point left in the window. */
  function banshee(s: Stage, voiced: boolean) {
    const svg = svgOf(s);
    const inView = drawnRuns(s);
    const best = svg ? seriesBest(svg, s, inView)[0] : undefined;
    if (!best) return;
    const series = new Set(inView.map(keyOf).filter(Boolean)).size;
    const fromRight = best.x < s.box.w / 2;
    piece(s, 'banshee', 'banshee', best, 76, 72, {
      ay: 1.08,
      from: { x: fromRight ? s.box.w : 0, y: Math.max(0, best.y - 140) },
      face: fromRight ? 1 : -1,
      travel: 950,
    });
    caption(
      s,
      best,
      copy(
        `BANSHEE FLY-BY · best in view ${best.name} ${valueOf(s, best)} · ${series} series in view`,
        `妖姬掠过 · 视野内最佳 ${best.name} ${valueOf(s, best)} · 视野内 ${series} 个系列`,
      ),
      9000,
      'banshee',
    );
    if (voiced) pieceLine(s, 'banshee', 'take-my-banshee');
  }
  /** The ring fires when the legend filter is reset: every series is back on the plot. */
  function ringFire(s: Stage) {
    const svg = svgOf(s);
    const drawn = drawnRuns(s);
    const best = svg ? seriesBest(svg, s, drawn)[0] : undefined;
    if (!best) return;
    if (!onScreen(s, best, () => ringFire(s))) return;
    const points = drawn.length;
    const series = new Set(drawn.map(keyOf).filter(Boolean)).size;
    piece(s, 'ring', 'halo-ring', best, 164, 189, { phone: 0.62 });
    // The firing pulse: one ring of light from the best point out past every edge of the plot.
    if (!reduced.matches) {
      const reach = Math.hypot(s.box.w, s.box.h);
      const pulse = effect(s, 'pulse', best, 60, 1900);
      pulse.style.setProperty('--halo-pulse-reach', String(Math.ceil((2 * reach) / 60) + 1));
    }
    comms(
      s,
      copy(
        '343 GUILTY SPARK · “The installation is ready to fire.” Legend filter reset.',
        '343 罪恶火花 · “装置已准备发射。”图例筛选已重置。',
      ),
      4200,
    );
    s.status.dataset.haloReading = 'ring';
    caption(
      s,
      best,
      copy(
        `HALO FIRED · filter reset: ${series} series, ${points} points on the plot · best ${best.name} ${valueOf(s, best)}`,
        `光环已发射 · 筛选已重置：图上 ${series} 个系列、${points} 个点 · 最佳 ${best.name} ${valueOf(s, best)}`,
      ),
      9000,
      'ring',
    );
    pieceLine(s, 'ring', 'ready-to-fire');
  }
  /** ODST drop pod: a series switched back on lands on its own best point. */
  function dropPod(s: Stage, hwKey: string, label: string) {
    const svg = svgOf(s);
    if (!svg) return;
    const smaller = lowerIsBetter(svg);
    const drawn = drawnRuns(s);
    const mine = drawn.filter((p) => keyOf(p) === hwKey && p.value! > 0);
    if (mine.length === 0) return;
    const best = mine.reduce((a, c) => (better(smaller, c, a) ? c : a));
    if (!onScreen(s, best, () => dropPod(s, hwKey, label))) return;
    const ranked = seriesBest(svg, s, drawn);
    const rank = ranked.findIndex((p) => keyOf(p) === hwKey) + 1;
    piece(s, 'pod', 'drop-pod', best, 66, 116, {
      ay: 1,
      from: { x: best.x, y: 0 },
      travel: 520,
    });
    if (!reduced.matches) effect(s, 'impact', best, 44, 1500);
    comms(
      s,
      copy(
        'HELLJUMPERS · Reinforcements inbound. Feet first into the plot.',
        '地狱伞兵 · 增援已到。脚先着地，空降图表。',
      ),
      4200,
    );
    s.status.dataset.haloReading = 'pod';
    caption(
      s,
      best,
      rank > 0
        ? copy(
            `ODST DROP · ${label} back on the plot · best ${valueOf(s, best)} · rank ${rank} of ${ranked.length}`,
            `ODST 空降 · ${label} 重回图表 · 最佳 ${valueOf(s, best)} · 第 ${rank} 名，共 ${ranked.length} 个系列`,
          )
        : copy(
            `ODST DROP · ${label} back on the plot · best ${valueOf(s, best)}`,
            `ODST 空降 · ${label} 重回图表 · 最佳 ${valueOf(s, best)}`,
          ),
      9000,
      'pod',
    );
    pieceLine(s, 'pod', 'reinforcements');
  }
  /** Gravemind: Optimal Only switched off; the runs off the frontier rise again. */
  function gravemind(s: Stage, before: string[]) {
    const svg = svgOf(s);
    const all = drawnRuns(s).filter((p) => p.value! > 0);
    const back = all.length - before.length;
    if (!svg || back <= 0) return;
    const smaller = lowerIsBetter(svg);
    const weakest = all.reduce((a, c) => (better(smaller, a, c) ? c : a));
    if (!onScreen(s, weakest, () => gravemind(s, before))) return;
    // The runs that were not drawn while Optimal Only was on: each one gets a tentacle.
    const seen = new Map<string, number>();
    for (const id of before) seen.set(id, (seen.get(id) ?? 0) + 1);
    const risen = all.filter((p) => {
      const left = seen.get(runId(p)) ?? 0;
      if (left > 0) seen.set(runId(p), left - 1);
      return left === 0;
    });
    const reached = risen
      .toSorted((a, c) => dist(a, weakest) - dist(c, weakest))
      .slice(0, Math.min(back, 8));
    // Seat: near the foot of the plot and near the runs that came back, but clear of each of
    // them, so every tentacle has a visible reach to its run.
    const scale = mobile.matches ? 0.66 : 1;
    const gw = Math.round(172 * scale);
    const gh = Math.round(122 * scale);
    const reach = mobile.matches ? 26 : 40;
    const centre = {
      x: reached.reduce((a, c) => a + c.x, 0) / (reached.length || 1),
      y: reached.reduce((a, c) => a + c.y, 0) / (reached.length || 1),
    };
    let seatAt = { x: weakest.x, y: s.box.h - gh / 2 };
    let least = Infinity;
    for (let lift = 0; lift <= s.box.h - gh; lift += gh / 3) {
      for (let x = gw / 2; x <= s.box.w - gw / 2; x += 12) {
        const c = { x, y: s.box.h - gh / 2 - lift };
        const gap = (p: XY) =>
          Math.hypot(
            Math.max(0, Math.abs(p.x - c.x) - gw / 2),
            Math.max(0, Math.abs(p.y - c.y) - gh / 2),
          );
        const cost =
          reached.reduce((a, p) => a + Math.max(0, reach - gap(p)) * 40, 0) +
          all.filter((p) => gap(p) === 0).length * 14 +
          dist(c, centre) +
          lift * 0.8;
        if (cost < least) {
          least = cost;
          seatAt = c;
        }
      }
    }
    const node = piece(s, 'gravemind', 'gravemind', seatAt, 172, 122, {
      from: { x: seatAt.x, y: s.box.h + 80 },
      travel: 1100,
      phone: 0.66,
    });
    const heart = { x: seatAt.x, y: seatAt.y - gh * 0.05 };
    node.dataset.haloPins = reached.map((p) => `${Math.round(p.x)},${Math.round(p.y)}`).join(';');
    const arms = reached.map((p, i) => {
      const arm = document.createElementNS(svgNs, 'path');
      const bend = (i % 2 ? -1 : 1) * Math.min(46, dist(p, heart) * 0.28);
      const mx = (heart.x + p.x) / 2 + ((p.y - heart.y) / (dist(p, heart) || 1)) * bend;
      const my = (heart.y + p.y) / 2 - ((p.x - heart.x) / (dist(p, heart) || 1)) * bend;
      arm.setAttribute('class', 'halo-fx-tentacle');
      arm.setAttribute('pathLength', '1');
      arm.setAttribute(
        'd',
        `M${heart.x.toFixed(1)} ${heart.y.toFixed(1)} Q${mx.toFixed(1)} ${my.toFixed(1)} ${p.x.toFixed(1)} ${p.y.toFixed(1)}`,
      );
      s.art.append(arm);
      effect(s, 'grasp', p, 18, 9000);
      return arm;
    });
    // The tentacles leave with the Gravemind (its hold, a newer caption or a redraw).
    const gone = new MutationObserver(() => {
      if (node.isConnected) return;
      gone.disconnect();
      for (const arm of arms) arm.remove();
      for (const fx of s.layer.querySelectorAll('.halo-fx-grasp')) fx.remove();
    });
    gone.observe(s.layer, { childList: true });
    comms(
      s,
      copy(
        'GRAVEMIND · “I am a monument to all your sins.” Optimal Only is off.',
        '尸脑兽 · “我是你们一切罪孽的丰碑。”“仅最优”已关闭。',
      ),
      4200,
    );
    s.status.dataset.haloReading = 'gravemind';
    caption(
      s,
      weakest,
      copy(
        `GRAVEMIND · ${back === 1 ? '1 run off the frontier rises' : `${back} runs off the frontier rise`} again, ${all.length} on the plot · weakest ${weakest.name} ${valueOf(s, weakest)}`,
        `尸脑兽 · ${back} 个非最优运行再度现身，图上共 ${all.length} 个 · 最弱 ${weakest.name} ${valueOf(s, weakest)}`,
      ),
      9000,
      'gravemind',
    );
    pieceLine(s, 'gravemind', 'rise-again');
  }
  /** IWHBYD skull: Parallelism Labels switched on; it marks the highest concurrency plotted. */
  function skull(s: Stage) {
    const svg = svgOf(s);
    const runs = drawnRuns(s).filter((p) => Number(p.datum?.conc) > 0 && p.value! > 0);
    if (!svg || runs.length === 0) return;
    const smaller = lowerIsBetter(svg);
    const top = runs.reduce((a, c) => {
      const d = Number(c.datum?.conc) - Number(a.datum?.conc);
      return d > 0 || (d === 0 && better(smaller, c, a)) ? c : a;
    });
    if (!onScreen(s, top, () => skull(s))) return;
    piece(s, 'skull', 'iwhbyd-skull', top, 66, 84, { ay: 1.12 });
    comms(
      s,
      copy(
        'SGT. JOHNSON · “Oh, I know what the ladies like.” Parallelism labels are on.',
        '约翰逊中士 · “哦，我知道女士们喜欢什么。”并行度标签已开启。',
      ),
      4200,
    );
    s.status.dataset.haloReading = 'skull';
    caption(
      s,
      top,
      copy(
        `IWHBYD SKULL · labels on: highest concurrency plotted is ${top.datum?.conc} · ${top.name} ${valueOf(s, top)}`,
        `IWHBYD 骷髅 · 标签已开：图上最高并发为 ${top.datum?.conc} · ${top.name} ${valueOf(s, top)}`,
      ),
      9000,
      'skull',
    );
    pieceLine(s, 'skull', 'ladies-like');
  }
  /** The fx and beams a set piece brought leave with it (its hold, a newer caption, a redraw). */
  function leaveWith(s: Stage, node: HTMLElement, extras: Element[]) {
    const gone = new MutationObserver(() => {
      if (node.isConnected) return;
      gone.disconnect();
      for (const extra of extras) extra.remove();
    });
    gone.observe(s.layer, { childList: true });
  }
  const pinsOf = (runs: XY[]) => runs.map((p) => `${Math.round(p.x)},${Math.round(p.y)}`).join(';');
  /** Mister Chief: back from the table view, the doodle stands on the lowest value plotted. */
  function misterChief(s: Stage) {
    const runs = drawnRuns(s).filter((p) => p.value! > 0);
    if (runs.length < 2) return;
    const low = runs.reduce((a, c) => (c.value! < a.value! ? c : a));
    const high = runs.reduce((a, c) => (c.value! > a.value! ? c : a));
    if (!onScreen(s, low, () => misterChief(s))) return;
    const node = piece(s, 'doodle', 'mister-chief', low, 74, 72, {
      ay: 1.06,
      from: { x: low.x, y: s.box.h + 60 },
      travel: 620,
      ground: true,
    });
    node.dataset.haloPins = pinsOf([low]);
    comms(
      s,
      copy(
        "MISTER CHIEF · Table closed, chart open. Somebody has to stand at the bottom. SGT. STACKER · “Oh, Pete's sakes, Chief!”",
        "士官长先生 · 表格已关，图表已开。总得有人站在最底下。斯塔克中士 · “Oh, Pete's sakes, Chief!”（看在老天的份上，士官长！）",
      ),
      4200,
    );
    s.status.dataset.haloReading = 'doodle';
    caption(
      s,
      low,
      copy(
        `MISTER CHIEF · chart view: lowest of ${runs.length} runs is ${low.name} ${valueOf(s, low)} · the top run is ${times(high.value! / low.value!)}× that at ${valueOf(s, high)}`,
        `士官长先生 · 图表视图：${runs.length} 个运行中最低为 ${low.name} ${valueOf(s, low)} · 最高运行是它的 ${times(high.value! / low.value!)} 倍，为 ${valueOf(s, high)}`,
      ),
      9000,
      'doodle',
    );
    pieceLine(s, 'doodle', 'petes-sakes');
  }
  /** Glassing: Log Scale switched off; the carrier burns the runs under a tenth of the top. */
  function glassing(s: Stage) {
    const runs = drawnRuns(s).filter((p) => p.value! > 0);
    if (runs.length < 2) return;
    const high = runs.reduce((a, c) => (c.value! > a.value! ? c : a));
    const under = runs.filter((p) => p.value! < high.value! / 10);
    if (under.length === 0) return;
    const low = under.reduce((a, c) => (c.value! < a.value! ? c : a));
    // A log-scale reading still waiting for the strip is out of date now.
    if (heldReading?.kind === 'laser') heldReading = undefined;
    if (!onScreen(s, low, () => glassing(s))) return;
    const k = mobile.matches ? 0.76 : 1;
    const h = Math.round(65 * k);
    // The carrier holds station above the burnt runs, clear of them, its beam on the lowest.
    const top = Math.min(...under.map((p) => p.y));
    const at = { x: low.x, y: Math.max(h / 2, top - h * 1.6) };
    const node = piece(s, 'carrier', 'assault-carrier', at, 228, 65, {
      from: { x: low.x < s.box.w / 2 ? s.box.w : 0, y: at.y },
      travel: 1100,
      face: low.x < s.box.w / 2 ? 1 : -1,
    });
    node.dataset.haloPins = pinsOf(under);
    const [bx, by, bw, bh] = node.dataset.haloBox!.split(',').map(Number) as [
      number,
      number,
      number,
      number,
    ];
    const beam = document.createElementNS(svgNs, 'line');
    beam.setAttribute('class', 'halo-fx-glassing');
    for (const [key, v] of [
      ['x1', bx + bw / 2],
      ['y1', by + bh * 0.8],
      ['x2', low.x],
      ['y2', low.y],
    ] as const)
      beam.setAttribute(key, v.toFixed(1));
    s.art.append(beam);
    const burns = under.slice(0, 16).map((p) => effect(s, 'glass', p, 20, 9000));
    leaveWith(s, node, [beam, ...burns]);
    comms(
      s,
      copy(
        "COVENANT ASSAULT CARRIER · Log scale is off. Everything under a tenth of the top is glass. MARINE · “I don't know who glassed Reach, but it sure wasn't you little girl scouts!”",
        "星盟突击航母 · 对数刻度已关闭。不到最高值十分之一的，一律玻璃化。陆战队员 · “I don't know who glassed Reach, but it sure wasn't you little girl scouts!”（不知道是谁把致远星玻璃化的，反正不是你们这帮小童子军！）",
      ),
      4200,
    );
    s.status.dataset.haloReading = 'carrier';
    caption(
      s,
      low,
      copy(
        `GLASSING · linear scale: ${under.length} of ${runs.length} runs sit under a tenth of the top value ${valueOf(s, high)} · lowest ${low.name} ${valueOf(s, low)}`,
        `玻璃化 · 线性刻度：${runs.length} 个运行中有 ${under.length} 个低于最高值 ${valueOf(s, high)} 的十分之一 · 最低 ${low.name} ${valueOf(s, low)}`,
      ),
      9000,
      'carrier',
    );
    pieceLine(s, 'carrier', 'glassed-reach');
  }
  /** Sgt. Johnson: the precision selection changed; he stands by the best run of the change. */
  function johnson(s: Stage, had: string[], now: string[]) {
    const svg = svgOf(s);
    if (!svg) return;
    const smaller = lowerIsBetter(svg);
    const runs = drawnRuns(s).filter((p) => p.value! > 0 && precisionOf(p));
    const top = (list: Contact[]) =>
      list.length > 0 ? list.reduce((a, c) => (better(smaller, c, a) ? c : a)) : undefined;
    const added = now.filter((q) => !had.includes(q));
    const removed = had.filter((q) => !now.includes(q));
    const mine = added.length > 0 ? runs.filter((p) => added.includes(precisionOf(p))) : runs;
    const rest = added.length > 0 ? runs.filter((p) => !added.includes(precisionOf(p))) : [];
    const best = top(mine);
    const other = top(rest);
    if (!best) return;
    if (!onScreen(s, best, () => johnson(s, had, now))) return;
    const node = piece(s, 'johnson', 'johnson-h2a', best, 72, 72, {
      ax: best.x > s.box.w / 2 ? 1.25 : -0.25,
      ay: 0.5,
      hold: 10_500,
    });
    node.dataset.haloPins = pinsOf(other ? [best, other] : [best]);
    comms(
      s,
      copy(
        `SGT. JOHNSON · “When I joined the Corps, we didn't have any fancy-schmancy tanks. We had sticks!” Precision is now ${precisionTag(now)}.`,
        `约翰逊中士 · “我入伍那会儿，可没有什么花里胡哨的坦克。我们只有棍子！”当前精度：${precisionTag(now)}。`,
      ),
      5200,
    );
    s.status.dataset.haloReading = 'johnson';
    const lead =
      added.length > 0
        ? copy(
            `SGT. JOHNSON · ${precisionTag(added)} on the plot: ${mine.length} runs · best ${best.name} ${valueOf(s, best)}`,
            `约翰逊中士 · ${precisionTag(added)} 已上图：${mine.length} 个运行 · 最佳 ${best.name} ${valueOf(s, best)}`,
          )
        : copy(
            `SGT. JOHNSON · ${precisionTag(removed)} off the plot: ${mine.length} ${precisionTag(now)} runs left · best ${best.name} ${valueOf(s, best)}`,
            `约翰逊中士 · ${precisionTag(removed)} 已下图：剩余 ${mine.length} 个 ${precisionTag(now)} 运行 · 最佳 ${best.name} ${valueOf(s, best)}`,
          );
    caption(
      s,
      best,
      other
        ? lead +
            copy(
              ` · ${times(best.value! / other.value!)}× the best ${precisionTag([precisionOf(other)])} run ${valueOf(s, other)}`,
              ` · 是最佳 ${precisionTag([precisionOf(other)])} 运行 ${valueOf(s, other)} 的 ${times(best.value! / other.value!)} 倍`,
            )
        : lead,
      10_500,
      'johnson',
    );
    pieceLine(s, 'johnson', 'sticks');
  }
  /** Blood Gulch: the legend closed; a base stands on the top series and on the bottom one. */
  function bloodGulch(s: Stage) {
    const svg = svgOf(s);
    const ranked = svg ? seriesBest(svg, s, drawnRuns(s)) : [];
    const red = ranked[0];
    const blue = ranked.at(-1);
    if (!red || !blue || ranked.length < 2) return;
    if (!onScreen(s, red, () => bloodGulch(s))) return;
    const side = (p: Contact) => (p.x > s.box.w / 2 ? 1.12 : -0.12);
    const a = piece(s, 'gulch', 'red-base', red, 120, 68, {
      ax: side(red),
      ay: 0.5,
    });
    const b = piece(s, 'gulch', 'blue-base', blue, 120, 68, {
      ax: side(blue),
      ay: 0.5,
      keep: true,
    });
    a.dataset.haloSide = 'red';
    b.dataset.haloSide = 'blue';
    a.dataset.haloPins = pinsOf([red, blue]);
    const flags = [effect(s, 'flag-red', red, 22, 9000), effect(s, 'flag-blue', blue, 22, 9000)];
    leaveWith(s, a, [...flags, b]);
    const hi = Math.max(red.value!, blue.value!);
    const lo = Math.min(red.value!, blue.value!);
    comms(
      s,
      copy(
        'ANNOUNCER · “Capture the Flag.” Legend closed: a base on the top series, a base on the bottom one.',
        '播报员 · “夺旗。”图例已关闭：最高系列与最低系列各立一座基地。',
      ),
      4200,
    );
    s.status.dataset.haloReading = 'gulch';
    caption(
      s,
      red,
      copy(
        `BLOOD GULCH · ${ranked.length} series: red base ${red.name} ${valueOf(s, red)} · blue base ${blue.name} ${valueOf(s, blue)} · ${times(hi / lo)}× apart`,
        `血谷 · ${ranked.length} 个系列：红方基地 ${red.name} ${valueOf(s, red)} · 蓝方基地 ${blue.name} ${valueOf(s, blue)} · 相差 ${times(hi / lo)} 倍`,
      ),
      9000,
      'gulch',
    );
    pieceLine(s, 'gulch', 'capture-the-flag');
  }
  /** Energy Sword: a quick filter applied; the lunge joins the two closest series bests left. */
  function swordLunge(s: Stage, label: string) {
    const svg = svgOf(s);
    const ranked = svg ? seriesBest(svg, s, drawnRuns(s)) : [];
    if (ranked.length < 2) return;
    let pick: [Contact, Contact, number] | undefined;
    for (let i = 1; i < ranked.length; i++) {
      const a = ranked[i - 1]!;
      const c = ranked[i]!;
      const gap = (Math.abs(a.value! - c.value!) / Math.max(a.value!, c.value!)) * 100;
      if (!pick || gap < pick[2]) pick = [a, c, gap];
    }
    if (!pick) return;
    const [ahead, behind, gap] = pick;
    if (!onScreen(s, ahead, () => swordLunge(s, label))) return;
    const node = piece(s, 'sword', 'energy-sword-h3', ahead, 128, 65, {
      ax: behind.x <= ahead.x ? 0.98 : 0.02,
      ay: 0.5,
      face: behind.x <= ahead.x ? -1 : 1,
      from: behind,
      travel: 420,
    });
    node.dataset.haloPins = pinsOf([ahead, behind]);
    const trail = document.createElementNS(svgNs, 'line');
    trail.setAttribute('class', 'halo-fx-lunge');
    for (const [key, v] of [
      ['x1', behind.x],
      ['y1', behind.y],
      ['x2', ahead.x],
      ['y2', ahead.y],
    ] as const)
      trail.setAttribute(key, v.toFixed(1));
    s.art.append(trail);
    leaveWith(s, node, [trail, effect(s, 'parry', behind, 22, 9000)]);
    comms(
      s,
      copy(
        `ARBITER · “Unworthy of my blades.” Quick filter: ${label}.`,
        `神风烈士 · “不配死于我的刀下。”快速筛选：${label}。`,
      ),
      4200,
    );
    s.status.dataset.haloReading = 'sword';
    caption(
      s,
      ahead,
      copy(
        `ENERGY SWORD · ${ranked.length} series left: closest pair ${ahead.name} ${valueOf(s, ahead)} over ${behind.name} ${valueOf(s, behind)} · ${percent1(gap)} apart (% of the higher value)`,
        `能量剑 · 剩余 ${ranked.length} 个系列：最接近的一对 ${ahead.name} ${valueOf(s, ahead)} 领先 ${behind.name} ${valueOf(s, behind)} · 相差 ${percent1(gap)}（以较高值为基准）`,
      ),
      9000,
      'sword',
    );
    pieceLine(s, 'sword', 'unworthy');
  }
  /** Needler: Gradient Labels switched on; a needle in each run of the fullest eighth of x. */
  function needler(s: Stage) {
    const svg = svgOf(s);
    const runs = drawnRuns(s).filter((p) => p.value! > 0 && Number.isFinite(Number(p.datum?.x)));
    if (!svg || runs.length < 2) return;
    const xs = runs.map((p) => Number(p.datum?.x));
    const lo = Math.min(...xs);
    const hi = Math.max(...xs);
    if (!(hi > lo)) return;
    const binOf = (p: Contact) =>
      Math.min(7, Math.floor(((Number(p.datum?.x) - lo) / (hi - lo)) * 8));
    const counts = Array.from({ length: 8 }, () => 0);
    for (const p of runs) counts[binOf(p)]! += 1;
    const bin = counts.indexOf(Math.max(...counts));
    const hit = runs.filter((p) => binOf(p) === bin);
    const smaller = lowerIsBetter(svg);
    const best = hit.reduce((a, c) => (better(smaller, c, a) ? c : a));
    if (!onScreen(s, best, () => needler(s))) return;
    const combine = hit.length >= 7;
    const left = Math.min(...hit.map((p) => p.x));
    const right = Math.max(...hit.map((p) => p.x));
    const mid = hit.reduce((a, c) => a + c.y, 0) / hit.length;
    // The needler fires from beside the bin: the side with more room and the bin's mid height
    // first, then the seat nearest to that with no stock label (series, parallelism or gradient)
    // under it and the least of the crew.
    const roomLeft = left > s.box.w - right;
    const k = mobile.matches ? 0.76 : 1;
    const gw = Math.max(30, Math.round(68 * k));
    const gh = Math.max(30, Math.round(64 * k));
    let seatCost = Infinity;
    let fromLeft = roomLeft;
    let at = { x: roomLeft ? left - 34 * k - 26 : right + 34 * k + 26, y: mid };
    for (const side of [roomLeft, !roomLeft])
      for (let j = 0; j <= 16; j++) {
        const dy = (j % 2 ? -1 : 1) * Math.ceil(j / 2) * 20;
        const cx = side ? left - 34 * k - 26 : right + 34 * k + 26;
        const cy = mid + dy;
        if (cy < gh / 2 || cy > s.box.h - gh / 2) continue;
        const box = {
          x: clamp(cx - gw / 2, 0, Math.max(0, s.box.w - gw)),
          y: cy - gh / 2,
          w: gw,
          h: gh,
        };
        // Pushed back over its own bin by the plot's edge: not a seat beside it.
        const onBin = box.x < right + 8 && box.x + gw > left - 8 ? 1e6 : 0;
        const labels = s.labels.reduce((sum, o) => sum + area(box, o), 0);
        const crew = [...s.spots.values()].reduce((sum, o) => sum + area(box, o), 0);
        const cost = onBin + labels * 4 + crew + Math.abs(dy) * 2 + (side === roomLeft ? 0 : 60);
        if (cost < seatCost) {
          seatCost = cost;
          fromLeft = side;
          at = { x: cx, y: cy };
        }
      }
    const node = piece(s, 'needler', 'needler-h3', at, 68, 64, {
      face: fromLeft ? -1 : 1,
    });
    node.dataset.haloPins = pinsOf(hit);
    node.dataset.haloBin = String(bin);
    const size = mobile.matches ? 34 : 44;
    const needles = hit.slice(0, 14).map((p, i) => {
      const needle = picture('needler-shard', 'halo-fx halo-fx-needle');
      const turn = Math.atan2(p.y - at.y, p.x - at.x) * (180 / Math.PI) + ((i % 3) - 1) * 9;
      Object.assign(needle.style, {
        width: `${size}px`,
        translate: `${Math.round(p.x - size)}px ${Math.round(p.y - 3)}px`,
        rotate: `${turn.toFixed(1)}deg`,
        animationDelay: `${i * 70}ms`,
      });
      s.layer.append(needle);
      return needle;
    });
    const extras: Element[] = [...needles];
    if (combine) {
      const burst = effect(s, 'supercombine', best, mobile.matches ? 56 : 76, 2800);
      burst.style.animationDelay = `${Math.min(hit.length, 14) * 70 + 120}ms`;
      extras.push(burst);
      later(
        () => {
          if (node.isConnected) medal(s, best, 'supercombine-medal', 'SUPERCOMBINE', '超级爆炸');
        },
        Math.min(hit.length, 14) * 70 + 200,
      );
    }
    leaveWith(s, node, extras);
    comms(
      s,
      copy(
        'NEEDLER · Gradient labels are on. Seven needles in one target and they go off together. SGT. STACKER · “Eat needles!”',
        '针刺枪 · 渐变标签已开启。同一目标中七针，便会一齐引爆。斯塔克中士 · “Eat needles!”（吃针吧！）',
      ),
      4200,
    );
    s.status.dataset.haloReading = 'needler';
    caption(
      s,
      best,
      copy(
        `NEEDLER · ${hit.length} of ${runs.length} runs in the fullest eighth of the x range · ${combine ? 'supercombine on' : 'under 7, no supercombine · best is'} ${best.name} ${valueOf(s, best)}`,
        `针刺枪 · ${runs.length} 个运行中有 ${hit.length} 个落在 x 轴最密的八分之一 · ${combine ? '超级爆炸命中' : '不足 7 针，未引爆 · 最佳为'} ${best.name} ${valueOf(s, best)}`,
      ),
      9000,
      'needler',
    );
    pieceLine(s, 'needler', 'eat-needles');
  }
  /** The confetti of a Grunt Birthday Party headshot, popped at a layer point. */
  function confetti(s: Stage, p: XY) {
    const pop = document.createElement('span');
    pop.className = 'halo-grunt-party';
    pop.style.transform = `translate(${p.x}px,${p.y}px)`;
    for (let i = 0; i < 13; i++) {
      const bit = document.createElement('i');
      bit.style.setProperty('--party-x', `${Math.cos(i * 2.4) * (32 + (i % 5) * 11)}px`);
      bit.style.setProperty('--party-y', `${Math.sin(i * 2.4) * (32 + (i % 4) * 12)}px`);
      pop.append(bit);
    }
    s.layer.append(pop);
    const fade = track(
      pop.animate([{ opacity: 1 }, { opacity: 1, offset: 0.62 }, { opacity: 0 }], {
        duration: 1500,
      }),
      s,
    );
    fade.addEventListener('finish', () => pop.remove(), { once: true });
    fade.addEventListener('cancel', () => pop.remove(), { once: true });
  }
  // Stock controls the next moments follow, found by structure so the page's language does not
  // matter: the Service Statistic selector, the Cost Tier selector, the $/chip/hr inputs under it
  // and the Latest button beside the Run date label.
  const statisticControl =
    '#fixed-sequence-statistic-select, [data-testid="fixed-sequence-statistic-selector"]';
  const tierControl = '[data-testid="cost-tier-selector"]';
  const costControl = 'input[data-testid^="cost-input-"]';
  const latestControl = '[data-slot="date-field"] label[data-slot="label"] + button';
  /** The $/chip/hr the stock inputs show now, by chip. */
  function chipRates() {
    const out = new Map<string, number>();
    for (const input of document.querySelectorAll<HTMLInputElement>(costControl)) {
      const rate = Number(input.value);
      const key = chipOfInput(input);
      if (key && !out.has(key) && Number.isFinite(rate) && rate > 0) out.set(key, rate);
    }
    return out;
  }
  const ratesText = () => [...chipRates()].map(([key, rate]) => `${key}=${rate}`).join('|');
  /** The x-axis title split into its name and unit, and the x value a run is plotted at. */
  function xAxisOf(s: Stage) {
    const title = svgOf(s)?.querySelector('.x-axis-label')?.textContent?.trim() ?? '';
    const unit = /[(（](?<unit>[^()（）]+)[)）]\s*$/.exec(title)?.groups?.unit ?? '';
    const name = title.replace(/\s*[(（][^()（）]+[)）]\s*$/, '');
    const text = (p: Contact) => {
      const x = Number(p.datum?.x);
      return Number.isFinite(x) ? `${reading4.format(x)}${unit ? ` ${unit}` : ''}` : '';
    };
    return { name, unit, text, smaller: lowerTitle.test(title) };
  }
  const xOf = (p: Contact) => Number(p.datum?.x);
  /** The far end of a series' drawn line from a point on it, else the plot's far side. */
  function farEnd(s: Stage, at: Contact) {
    const road = s.paths.find((line) => line.name === at.name);
    const ends = road && road.points.length > 1 ? [road.points[0]!, road.points.at(-1)!] : [];
    const start = ends.reduce<XY>((a, c) => (dist(c, at) > dist(a, at) ? c : a), {
      x: at.x > s.box.w / 2 ? 0 : s.box.w,
      y: at.y,
    });
    const line = road && road.points.length > 1 ? [...road.points] : [start];
    if (dist(line[0]!, at) < dist(line.at(-1)!, at)) line.reverse();
    const stop = line.reduce((b, q, i) => (dist(q, at) < dist(line[b]!, at) ? i : b), 0);
    const route = line.slice(0, stop + 1);
    const step = Math.max(1, Math.ceil(route.length / 24));
    return { start, route: route.filter((_, i) => i % step === 0) };
  }
  /**
   * Kelly-087: the Service Statistic changed; the fastest Spartan runs from the slowest run
   * plotted to the fastest one on the x axis as it is now drawn.
   */
  function kelly(s: Stage) {
    const axis = xAxisOf(s);
    const runs = drawnRuns(s).filter((p) => Number.isFinite(xOf(p)) && xOf(p) > 0 && p.value! > 0);
    if (runs.length < 2 || !axis.name) return;
    const quicker = (a: Contact, c: Contact) => (axis.smaller ? xOf(a) < xOf(c) : xOf(a) > xOf(c));
    const fast = runs.reduce((a, c) => (quicker(c, a) ? c : a));
    const slow = runs.reduce((a, c) => (quicker(a, c) ? c : a));
    if (!onScreen(s, fast, () => kelly(s))) return;
    const node = piece(s, 'kelly', 'kelly-087', fast, 50, 96, {
      ay: 1.02,
      from: slow,
      travel: 460,
      face: slow.x <= fast.x ? 1 : -1,
      ground: true,
    });
    node.dataset.haloPins = pinsOf([fast, slow]);
    if (!reduced.matches) readoutBeam(s, slow, fast, 1300);
    const statistic = shownText(statisticControl);
    comms(
      s,
      copy(
        `KELLY-087 · Service statistic is now ${statistic}. SERGEANT · “Hey, Luke Duke — slow it down!”`,
        `凯莉-087 · 服务指标统计量现为${statistic}。军士 · “Hey, Luke Duke — slow it down!”（嘿，慢一点！）`,
      ),
      4200,
    );
    s.status.dataset.haloReading = 'kelly';
    const ratio = axis.smaller ? xOf(slow) / xOf(fast) : xOf(fast) / xOf(slow);
    caption(
      s,
      fast,
      copy(
        `KELLY-087 · ${axis.name}: fastest of ${runs.length} runs is ${fast.name} at ${axis.text(fast)}, ${valueOf(s, fast)} · ${times(ratio)}× the slowest (${slow.name} at ${axis.text(slow)})`,
        `凯莉-087 · ${axis.name}：${runs.length} 个运行中最快的是 ${fast.name}，${axis.text(fast)}，${valueOf(s, fast)} · 是最慢者（${slow.name}，${axis.text(slow)}）的 ${times(ratio)} 倍`,
      ),
      9000,
      'kelly',
    );
    pieceLine(s, 'kelly', 'slow-it-down');
  }
  /** The top run of a chip among the drawn runs, and that chip's place among the chips drawn. */
  function chipTop(s: Stage, key: string) {
    const svg = svgOf(s);
    if (!svg) return undefined;
    const smaller = lowerIsBetter(svg);
    const tops = new Map<string, Contact>();
    for (const p of drawnRuns(s)) {
      if (!(p.value! > 0)) continue;
      const k = hwFamily(p.datum?.hwKey);
      const held = tops.get(k);
      if (!held || better(smaller, p, held)) tops.set(k, p);
    }
    const top = tops.get(key);
    if (!top) return undefined;
    const ahead = [...tops.values()].filter((p) => better(smaller, p, top)).length;
    return { top, rank: ahead + 1, chips: tops.size };
  }
  /**
   * Mongoose: the Cost Tier changed. The light two-seater parks on the top run of the chip with
   * the lowest $/chip/hr the stock inputs now show, among the chips with a run on the plot.
   */
  function mongoose(s: Stage) {
    const drawn = new Set(drawnRuns(s).map((p) => hwFamily(p.datum?.hwKey)));
    const rates = [...chipRates()].filter(([key]) => drawn.has(key));
    if (rates.length === 0) return;
    const [key, rate] = rates.reduce((a, c) => (c[1] < a[1] ? c : a));
    const place = chipTop(s, key);
    if (!place) return;
    const { top } = place;
    if (!onScreen(s, top, () => mongoose(s))) return;
    const { start, route } = farEnd(s, top);
    const node = piece(s, 'mongoose', 'mongoose', top, 108, 68, {
      ay: 0.92,
      from: start,
      route,
      face: start.x <= top.x ? -1 : 1,
      travel: 1100,
      ground: true,
    });
    node.dataset.haloPins = pinsOf([top]);
    node.dataset.haloChip = key;
    const tier = shownText(tierControl);
    comms(
      s,
      copy(
        `MONGOOSE · Cost tier is now ${tier}. SERGEANT · “No problem, Chief — you drive.”`,
        `猫鼬 · 成本层级现为${tier}。军士 · “No problem, Chief — you drive.”（没问题，士官长，你来开。）`,
      ),
      4200,
    );
    s.status.dataset.haloReading = 'mongoose';
    caption(
      s,
      top,
      copy(
        `MONGOOSE · lowest rate on the plot is ${key.toUpperCase()} at ${dollars(rate)}/chip/hr · its top run ${top.name} ${valueOf(s, top)} · chip ${place.rank} of ${place.chips} by top run`,
        `猫鼬 · 图上费率最低的是 ${key.toUpperCase()}，${dollars(rate)}/芯片/小时 · 其最佳运行 ${top.name} ${valueOf(s, top)} · 按最佳运行在 ${place.chips} 款芯片中排第 ${place.rank}`,
      ),
      9000,
      'mongoose',
    );
    pieceLine(s, 'mongoose', 'you-drive');
  }
  /**
   * Cortana: a $/chip/hr was typed into a stock cost input. She stands on that chip's top run
   * and reads it at the typed rate.
   */
  function cortanaCost(s: Stage, key: string) {
    const rate = chipRates().get(key);
    const place = chipTop(s, key);
    if (!rate || !place) return;
    const { top } = place;
    if (!onScreen(s, top, () => cortanaCost(s, key))) return;
    const node = piece(s, 'cortana', 'cortana-scan', top, 64, 82, {
      ay: 1.04,
      from: { x: top.x, y: top.y - 46 },
      travel: 520,
      ground: true,
    });
    node.dataset.haloPins = pinsOf([top]);
    node.dataset.haloChip = key;
    comms(
      s,
      copy(
        "CORTANA · “Working on it. I'd like to see you crack a 128,000-bit modulating encryption key.” Custom cost applied.",
        "科塔娜 · “Working on it. I'd like to see you crack a 128,000-bit modulating encryption key.”（正在处理。换你来破解十二万八千位的调制加密密钥试试。）已应用自定义成本。",
      ),
      4200,
    );
    s.status.dataset.haloReading = 'cortana';
    caption(
      s,
      top,
      copy(
        `CORTANA · ${key.toUpperCase()} at ${dollars(rate)}/chip/hr: its top run ${top.name} ${valueOf(s, top)} · chip ${place.rank} of ${place.chips} by top run`,
        `科塔娜 · ${key.toUpperCase()} 按 ${dollars(rate)}/芯片/小时：其最佳运行 ${top.name} ${valueOf(s, top)} · 按最佳运行在 ${place.chips} 款芯片中排第 ${place.rank}`,
      ),
      9000,
      'cortana',
    );
    pieceLine(s, 'cortana', 'encryption-key');
  }
  /**
   * Grunt Birthday Party skull: Parallelism Labels switched off. The skull marks the lowest
   * concurrency plotted and the runs that carried a label pop.
   */
  function birthdaySkull(s: Stage) {
    const svg = svgOf(s);
    const runs = drawnRuns(s).filter((p) => Number(p.datum?.conc) > 0 && p.value! > 0);
    if (!svg || runs.length === 0) return;
    const smaller = lowerIsBetter(svg);
    const low = runs.reduce((a, c) => {
      const d = Number(c.datum?.conc) - Number(a.datum?.conc);
      return d < 0 || (d === 0 && better(smaller, c, a)) ? c : a;
    });
    if (!onScreen(s, low, () => birthdaySkull(s))) return;
    const node = piece(s, 'birthday', 'grunt-birthday-skull', low, 66, 84, { ay: 1.12 });
    node.dataset.haloPins = pinsOf([low]);
    if (!reduced.matches) {
      const step = Math.max(1, Math.ceil(runs.length / 10));
      runs.filter((_, i) => i % step === 0).forEach((p) => confetti(s, p));
      confetti(s, low);
    }
    comms(
      s,
      copy(
        'GRUNT BIRTHDAY PARTY · Parallelism labels are off. Every label pops.',
        '野猪兽生日派对 · 并行度标签已关闭。每个标签都炸成彩纸。',
      ),
      4200,
    );
    s.status.dataset.haloReading = 'birthday';
    caption(
      s,
      low,
      copy(
        `GRUNT BIRTHDAY PARTY SKULL · labels off on ${runs.length} runs: lowest concurrency plotted is ${low.datum?.conc} · ${low.name} ${valueOf(s, low)}`,
        `野猪兽生日派对骷髅 · ${runs.length} 个运行的标签已关：图上最低并发为 ${low.datum?.conc} · ${low.name} ${valueOf(s, low)}`,
      ),
      9000,
      'birthday',
    );
    pieceLine(s, 'birthday', 'grunt-birthday');
  }
  /**
   * Warthog run: Latest was clicked. The Warthog drives the leading series' line end to end and
   * stops on its last run; the reading is that line's span on both axes.
   */
  function warthogRun(s: Stage) {
    const svg = svgOf(s);
    const drawn = drawnRuns(s).filter((p) => Number.isFinite(xOf(p)) && p.value! > 0);
    const lead = svg ? seriesBest(svg, s, drawn)[0] : undefined;
    if (!lead) return;
    const line = drawn.filter((p) => p.name === lead.name).toSorted((a, c) => xOf(a) - xOf(c));
    if (line.length < 2) return;
    const first = line[0]!;
    const last = line.at(-1)!;
    if (!onScreen(s, last, () => warthogRun(s))) return;
    const road = s.paths.find((path) => path.name === lead.name);
    const points = road && road.points.length > 1 ? [...road.points] : [first, last];
    if (dist(points[0]!, last) < dist(points.at(-1)!, last)) points.reverse();
    const step = Math.max(1, Math.ceil(points.length / 24));
    const node = piece(s, 'hogrun', 'm12-halo3', last, 118, 84, {
      ay: 0.95,
      from: first,
      route: points.filter((_, i) => i % step === 0),
      face: first.x <= last.x ? 1 : -1,
      travel: 2200,
      ground: true,
    });
    node.dataset.haloPins = pinsOf([first, last]);
    node.dataset.haloRoad = lead.name;
    const axis = xAxisOf(s);
    const date = String(last.date ?? lead.date ?? '').slice(0, 10);
    comms(
      s,
      copy(
        `WARTHOG RUN · Latest run${date ? ` ${date}` : ''} is on the plot. MARINE · “Come on, floor it!”`,
        `疣猪号冲刺 · 最新运行${date ? ` ${date} ` : ''}已上图。陆战队员 · “Come on, floor it!”（快，油门踩到底！）`,
      ),
      4200,
    );
    s.status.dataset.haloReading = 'hogrun';
    caption(
      s,
      last,
      copy(
        `WARTHOG RUN · ${lead.name}: ${line.length} runs from ${axis.text(first)} (${valueOf(s, first)}) to ${axis.text(last)} (${valueOf(s, last)}) · best ${valueOf(s, lead)}`,
        `疣猪号冲刺 · ${lead.name}：${line.length} 个运行，从 ${axis.text(first)}（${valueOf(s, first)}）到 ${axis.text(last)}（${valueOf(s, last)}）· 最佳 ${valueOf(s, lead)}`,
      ),
      9000,
      'hogrun',
    );
    pieceLine(s, 'hogrun', 'floor-it');
  }
  const filtersApplied = new Set<string>();
  let filterWatch = false;
  function click(event: MouseEvent) {
    if (!event.isTrusted || gameOpen) return;
    const target = event.target;
    if (!(target instanceof Element)) return;
    const button = target.closest('[data-testid],button');
    const reset =
      button?.matches('[data-testid="zoom-reset-button"]') ||
      /reset (?:zoom|view|chart)|重置(?:缩放|视图)/i.test(button?.getAttribute('aria-label') ?? '');
    if (reset) {
      const s = current();
      pageMoment('reset', s?.winner);
      if (s) {
        leaveMiss(s);
        markPath(s);
        // The Rat recounts the markers once the axes have actually returned.
        const svg = [...stages].find(([, v]) => v === s)?.[0];
        if (svg) zoomGesture(svg, 'reset');
      }
      return;
    }
    // A date or run control: once the plot has re-read, a ring lands on the newest-dated point.
    const control =
      `${button?.getAttribute('aria-label') ?? ''} ${button?.textContent ?? ''}`.trim();
    if (
      button &&
      /^(?:Latest|Previous available date|Next available date|Previous run|Next run|最新|上一个可用日期|下一个可用日期|上一次运行|下一次运行)(?:\s|$)/.test(
        control,
      )
    ) {
      // Latest has its own moment (the Warthog run) once the plot has re-read.
      if (/^(?:Latest|最新)$/.test(control)) return;
      later(() => {
        schedule();
        later(() => {
          const s = liveStage();
          if (s && !gameOpen) newestRun(s, true);
        }, 400);
      }, 1800);
      return;
    }
    // Back to the chart from the table view: the plot is mounted again.
    if (
      button?.matches('[data-testid$="-chart-view-btn"]') &&
      button.getAttribute('aria-selected') === 'false'
    ) {
      later(() => {
        schedule();
        later(() => {
          const s = liveStage();
          if (s && !gameOpen) misterChief(s);
        }, 500);
      }, 1100);
      return;
    }
    // The legend's own close control: the plot stands alone, with a base at each end of it.
    if (button?.matches('[data-testid="legend-close-button"]')) {
      later(() => {
        schedule();
        later(() => {
          const s = liveStage();
          if (s && !gameOpen) bloodGulch(s);
        }, 400);
      }, 900);
      return;
    }
    // A quick-filter chip switched on: once its dialog has closed, the sword finds the closest pair.
    const chipButton = button?.closest<HTMLElement>(
      '[data-testid="quick-filters-dialog"] [data-testid^="quick-filter-"][aria-pressed]',
    );
    if (chipButton) {
      const label = chipButton.textContent?.trim() ?? '';
      if (chipButton.getAttribute('aria-pressed') === 'false') filtersApplied.add(label);
      else filtersApplied.delete(label);
      if (!filterWatch) {
        const began = performance.now();
        const wait = () => {
          if (performance.now() - began > 60_000) {
            filterWatch = false;
            filtersApplied.clear();
            return;
          }
          if (document.querySelector('[data-testid="quick-filters-dialog"]')) {
            window.setTimeout(wait, 300);
            return;
          }
          filterWatch = false;
          const applied = [...filtersApplied].join(' + ');
          filtersApplied.clear();
          if (!applied) return;
          schedule();
          later(() => {
            const s = liveStage();
            if (s && !gameOpen) swordLunge(s, applied);
          }, 500);
        };
        filterWatch = true;
        window.setTimeout(wait, 300);
      }
      return;
    }
    // The legend's Reset filter: every series is back, and the ring fires over the best point.
    if (button?.matches('[data-testid$="-reset-filter"]')) {
      later(() => {
        schedule();
        later(() => {
          const s = liveStage();
          if (s && !gameOpen) ringFire(s);
        }, 300);
      }, 900);
      return;
    }
    // A series' points table: once it closes, its points in view are lit when seven or more.
    const table = button?.closest<HTMLElement>('[data-testid^="legend-points-"]');
    if (table && table.tagName === 'BUTTON') {
      const hwKey = (table.dataset.testid ?? '').slice('legend-points-'.length);
      const began = performance.now();
      const wait = () => {
        if (performance.now() - began > 60_000) return;
        if (document.querySelector('[data-testid="legend-points-dialog"]')) {
          window.setTimeout(wait, 300);
          return;
        }
        if (performance.now() - began < 600) {
          window.setTimeout(wait, 300);
          return;
        }
        schedule();
        later(() => {
          const s = liveStage();
          if (s && !gameOpen) denseWindow(s, hwKey);
        }, 400);
      };
      window.setTimeout(wait, 300);
      return;
    }
    // The legend's own hide/show control on a series row.
    const eye = target.closest<HTMLElement>(
      '[data-slot="chart-legend-wrapper"] [role="button"][aria-label]',
    );
    const row = eye
      ?.closest(String.raw`.group\/row`)
      ?.querySelector<HTMLInputElement>('input[id^="checkbox-"]');
    if (eye && row) {
      const hide = /^(?:Hide|隐藏)/.test(eye.getAttribute('aria-label') ?? '');
      const hwKey = row.id.slice('checkbox-'.length);
      const label = row.labels?.item(0)?.getAttribute('title') ?? hwKey;
      const before = liveStage();
      const was = before ? shownContacts(before) : [];
      later(() => {
        schedule();
        later(() => {
          const s = liveStage();
          if (!s || gameOpen) return;
          if (hide) seriesOff(s, hwKey, label, was);
        }, 300);
      }, 900);
      return;
    }
    const svg = target.closest<SVGSVGElement>(liveCharts);
    const s = svg && stages.get(svg);
    const point = s && nearContact(s, event);
    if (!svg || !s || !point) return;
    const previous = svg.querySelector('.pin-ring');
    const transform = previous?.getAttribute('transform');
    const began = performance.now();
    const confirm = () => {
      if (!svg.isConnected || gameOpen) return;
      const ring = svg.querySelector('.pin-ring');
      if (ring && (ring !== previous || ring.getAttribute('transform') !== transform)) {
        // The stock panel for this pin is in the frame being drawn now. Everything the theme
        // adds for a pin waits until that frame and the one that presents it have been painted.
        requestAnimationFrame(() => window.setTimeout(pinned, 0));
      } else if (performance.now() - began < 325) {
        requestAnimationFrame(confirm);
      }
    };
    const pinned = () => {
      if (!svg.isConnected || gameOpen) return;
      birthday(s, point);
      // Craig's stare follows the pin caption, so a phone tap keeps it too.
      comms(s, craigLine(point));
      const now = performance.now();
      const last = s.lastPin;
      s.lastPin = { at: now, point };
      // Halo's multi-kill window: each distinct pin inside four seconds of the one before.
      const chained = Boolean(last && now - last.at <= 4000 && dist(last.point, point) > 2);
      s.streak =
        chained && s.streak
          ? { at: now, points: [...s.streak.points, point] }
          : { at: now, points: [point] };
      const chain = s.streak.points;
      s.spree ??= [];
      const pins = s.spree;
      const fresh = !pins.some((q) => dist(q, point) <= 2);
      if (fresh) pins.push(point);
      const tier = fresh ? sprees.find(([count]) => count === pins.length) : undefined;
      if (tier) queueSpree(s, tier);
      if (chained && last) {
        later(() => {
          if (!svg.isConnected || gameOpen) return;
          if (chain.length === 2) doubleKill(s, last.point, point);
          else multiKill(s, chain);
        }, 700);
      } else {
        later(() => {
          if (svg.isConnected && !gameOpen && s.streak?.points.length === 1 && !tier)
            rivalGap(s, point);
        }, 700);
      }
      // The Jackal claims a pinned run whose P90 TTFT is over 5x its median.
      if (tailOf(point) > 5) comms(s, jackalLine(point));
    };
    requestAnimationFrame(confirm);
  }
  function resetZoom(event: MouseEvent) {
    if (!(event.target instanceof Element) || !event.isTrusted) return;
    const s = resolve(event);
    if (!s) return;
    pageMoment('reset', s.winner);
    leaveMiss(s);
    markPath(s);
    const svg = [...stages].find(([, v]) => v === s)?.[0];
    if (svg) zoomGesture(svg, 'reset');
  }
  function legend(event: Event) {
    const input = event.target;
    if (
      !event.isTrusted ||
      !(input instanceof HTMLInputElement) ||
      !input.matches('input[type="checkbox"][id^="checkbox-"]') ||
      !input.closest('[data-slot="chart-legend-wrapper"]') ||
      input.getAttribute('aria-disabled') === 'true'
    )
      return;
    // A series switched back on: once it is drawn again, the drop pod lands on its best point.
    const hwKey = input.id.slice('checkbox-'.length);
    const noted = drawnAtLegendClick;
    const hadPoints =
      !noted || performance.now() - noted.at > 1000 || noted.keys.has(hwKey) || !input.checked;
    if (!hadPoints)
      later(() => {
        schedule();
        later(() => {
          const s = liveStage();
          const name = input.labels?.item(0)?.textContent?.trim() || hwKey;
          if (s && !gameOpen) dropPod(s, hwKey, name);
        }, 300);
      }, 900);
    queueMicrotask(() => {
      schedule();
      const s = current();
      const label = input.labels?.item(0)?.textContent?.trim();
      if (!s) return;
      comms(
        s,
        label
          ? copy(
              `ARBITER · ${label}: the alliance has changed.`,
              `神风烈士 · ${label}：盟友已改变。`,
            )
          : copy('ARBITER · The alliance has changed.', '神风烈士 · 盟友已改变。'),
        2400,
      );
    });
  }
  let zoomCheck = 0;
  let zoomStart:
    | {
        svg: SVGSVGElement;
        axes: string;
        last?: string;
        reset?: boolean;
        touch?: boolean;
      }
    | undefined;
  function ratZoom(svg: SVGSVGElement) {
    const stage = stages.get(svg);
    if (!stage) return;
    refresh();
    const miss = stage.contacts.length === 0;
    // Runs whose centre lies just outside the window while part of the marker is still painted
    // inside it are named apart from the runs counted in the window.
    const cut = edgeRuns(svg);
    const more = cut
      ? copy(` ${cut} more cut by the plot edge.`, `另有 ${cut} 个被图框边缘截断。`)
      : '';
    comms(
      stage,
      miss
        ? copy(
            `CROW’S NEST RAT · Cache miss. Nothing in this sector.${more}`,
            `鸦巢老鼠 · 缓存未命中。此区域空无一物。${more}`,
          )
        : copy(
            `CROW’S NEST RAT · Prefix cache rescaled. ${stage.contacts.length} contacts in view.${more}`,
            `鸦巢老鼠 · 前缀缓存已重新缩放。视野内 ${stage.contacts.length} 个目标。${more}`,
          ),
      3600,
    );
    if (miss) {
      stage.status.dataset.haloStale = 'miss';
      missWatch();
    }
    const rat = stage.actors.get('rat');
    const at = rat && stage.spots.get(rat);
    if (!rat || !at) return;
    rat.dataset.haloCache = miss ? 'miss' : 'hit';
    const tag = document.createElement('b');
    tag.className = 'halo-rat-cache';
    tag.dataset.haloCache = miss ? 'miss' : 'hit';
    tag.textContent = miss ? copy('CACHE MISS', '缓存未命中') : copy('CACHE HIT', '缓存命中');
    stage.layer.append(tag);
    // Keep the whole tag inside the plot clip: centred over the Rat, nudged in at the edges.
    const tw = tag.offsetWidth;
    const th = tag.offsetHeight;
    const tx = clamp(at.x + at.w / 2, tw / 2 + 3, stage.box.w - tw / 2 - 3);
    const ty = clamp(at.y - 20, 2, stage.box.h - th - 2);
    tag.style.top = '0';
    tag.style.transform = `translate(${tx}px,${ty}px)`;
    const hop = reduced.matches
      ? undefined
      : track(
          rat.animate(
            [
              { translate: '0 0', scale: 1 },
              { translate: '0 -22px', scale: 1.28, offset: 0.35 },
              { translate: '0 0', scale: 1, offset: 0.7 },
              { translate: '0 -8px', scale: 1.08, offset: 0.85 },
              { translate: '0 0', scale: 1 },
            ],
            { duration: 900, easing: 'ease-out' },
          ),
          stage,
        );
    const fade = track(
      tag.animate([{ opacity: 1 }, { opacity: 1, offset: 0.75 }, { opacity: 0 }], {
        duration: 2400,
      }),
      stage,
    );
    const clear = () => {
      tag.remove();
      if (!hop || hop.playState !== 'running') delete rat.dataset.haloCache;
    };
    fade.addEventListener('finish', clear, { once: true });
    fade.addEventListener('cancel', clear, { once: true });
  }
  // Any real zoom gesture (modifier wheel, pinch) is confirmed by the axes actually rescaling.
  function zoomGesture(svg: SVGSVGElement, how: 'wheel' | 'touch' | 'reset' = 'wheel') {
    // A caption names the spot of a point; once the axes move it would point at the wrong place,
    // and so would its piece, the reading card and the comms line. The empty-window caption is
    // about the window, not a point, so it stays.
    stateAt = performance.now();
    validSince = stateAt;
    retireBefore(stateAt);
    if (zoomStart?.svg !== svg) zoomStart = { svg, axes: axisSignature(svg) };
    if (how === 'reset') zoomStart.reset = true;
    if (how === 'touch') zoomStart.touch = true;
    window.clearTimeout(zoomCheck);
    // The Rat recounts only once the axes have stopped moving (a reset or pinch eases over
    // several frames), so it never reports a miss or a count from a window in transit.
    const check = () => {
      const start = zoomStart;
      if (!start?.svg.isConnected || gameOpen) {
        zoomStart = undefined;
        return;
      }
      const now = axisSignature(start.svg);
      if (now !== start.last) {
        start.last = now;
        zoomCheck = window.setTimeout(check, 160);
        return;
      }
      zoomStart = undefined;
      if (now === start.axes) return;
      ratZoom(start.svg);
      const stage = stages.get(start.svg);
      if (!stage) return;
      // Pins were counted at the old axes.
      stage.spree = [];
      // A zoom that leaves runs in the window brings the Banshee to the best of them; its line
      // plays only after a wheel zoom (a pinch is a touch drag, which never starts sound).
      if (!start.reset && stage.contacts.length > 0) banshee(stage, !start.touch);
    };
    zoomCheck = window.setTimeout(check, 360);
  }
  function zoom(event: WheelEvent) {
    if (!event.isTrusted) return;
    const stage = resolve(event);
    const svg = stage && [...stages].find(([, v]) => v === stage)?.[0];
    if (svg) zoomGesture(svg);
  }
  function touchZoom(event: TouchEvent) {
    if (!event.isTrusted || event.touches.length < 2 || !(event.target instanceof Element)) return;
    const host = event.target.closest('.halo-cast-host');
    const svg = host?.querySelector<SVGSVGElement>(`:scope > ${liveCharts}`);
    if (svg && stages.has(svg)) zoomGesture(svg, 'touch');
  }
  function trace(event: Event) {
    if (!(event as CustomEvent<boolean>).detail) return;
    const s = current();
    if (s) {
      markPath(s);
      fly(s);
    }
  }
  function exported() {
    if (!document.querySelector('[id$="-export"] .halo-export-stamp')) return;
    const s = current();
    pageMoment('export', s?.winner);
    cueHaloScore('finish');
    speak('cortana-cairo');
    if (s) warthog(s, true);
  }
  function preference() {
    if (!haloEffectsEnabled()) stopHaloClip(channel);
  }
  function playing(event: Event) {
    gameOpen = Boolean((event as CustomEvent<boolean>).detail);
    if (gameOpen) stopHaloClip(channel);
  }
  function onScroll() {
    scroll = { x: scrollX, y: scrollY };
    flushDrive();
    checkWaiting();
    checkHeldReading();
  }
  function visibility() {
    document.documentElement.toggleAttribute('data-halo-cast-suspended', document.hidden);
    window.clearInterval(idle);
    if (!document.hidden) idle = window.setInterval(patrol, 2800);
    for (const a of animations) {
      if (document.hidden) a.pause();
      else if (a.playState === 'paused') a.play();
    }
    if (document.hidden) stopHaloClip(channel);
    else schedule();
  }
  let configuration = plotConfiguration();
  let empty = false;
  let model = modelOf();
  /** Once the stage has re-read the plot at its new axes, so the numbers are the new metric's. */
  function afterReread(svg: SVGSVGElement, s: Stage, run: (s: Stage) => void) {
    later(() => {
      if (gameOpen) return;
      // A remounted chart has a new stage; read that one.
      schedule();
      const target = svg.isConnected ? s : liveStage();
      if (target) run(target);
    }, 900);
  }
  let statisticShown = shownText(statisticControl);
  let tierShown = shownText(tierControl);
  let ratesShown = ratesText();
  let latestAt = 0;
  /** Which of the Service Statistic, Cost Tier, cost inputs and Latest changed since the last look. */
  function stockTurn() {
    const statisticNow = shownText(statisticControl);
    const tierNow = shownText(tierControl);
    const ratesNow = ratesText();
    const had = new Map(ratesShown.split('|').map((pair) => pair.split('=') as [string, string]));
    const focused = document.activeElement;
    // Typed: the focused cost input's own rate is not the one last seen.
    const typedKey =
      focused instanceof HTMLInputElement && focused.matches(costControl)
        ? chipOfInput(focused)
        : '';
    const typed =
      typedKey && ratesShown && ratesNow !== ratesShown && had.get(typedKey) !== undefined
        ? String(chipRates().get(typedKey) ?? '') === had.get(typedKey)
          ? ''
          : typedKey
        : '';
    const out = {
      statistic: Boolean(statisticShown && statisticNow && statisticNow !== statisticShown),
      tier: Boolean(tierShown && tierNow && tierNow !== tierShown),
      typed,
      latest: latestAt > 0 && performance.now() - latestAt < 6000,
    };
    if (statisticNow) statisticShown = statisticNow;
    if (tierNow) tierShown = tierNow;
    if (ratesNow) ratesShown = ratesNow;
    latestAt = 0;
    return out;
  }
  /** Another model's runs: the Scorpion rolls in, after a shipped readout if one shows first. */
  function rollScorpion(live: Stage) {
    live.spree = [];
    const began = performance.now();
    const roll = () => {
      if (gameOpen || !live.layer.isConnected) return;
      if (
        live.layer.querySelector(
          '[data-halo-caption="landing"], [data-halo-caption="bin"], [data-halo-caption="drop"]',
        ) &&
        performance.now() - began < 12_000
      ) {
        later(roll, 300);
        return;
      }
      scorpion(live);
    };
    later(roll, 60);
  }
  function inspectPlotChange() {
    window.clearTimeout(verificationTimer);
    verificationTimer = window.setTimeout(() => {
      schedule();
      const next = plotConfiguration();
      if (next.family !== configuration.family) driveQueued = false;
      else if (next.signature !== configuration.signature) {
        driveQueued = !reduced.matches;
        flushDrive();
      }
      configuration = next;
      const modelNow = modelOf();
      const newModel = Boolean(model && modelNow && model !== modelNow);
      if (modelNow) model = modelNow;
      const turned = stockTurn();
      for (const [svg, s] of stages) {
        if (!svg.isConnected || gameOpen) continue;
        const axes = axesOf(svg);
        const slot = slotOf(svg);
        const was = axesSeen.get(slot);
        axesSeen.set(slot, axes);
        if (newModel) afterReread(svg, s, rollScorpion);
        if (was && axes[1] && was[1] !== axes[1]) afterReread(svg, s, largestDrop);
        else if (turned.statistic) afterReread(svg, s, kelly);
        else if (was && axes[0] && was[0] !== axes[0]) afterReread(svg, s, densestBin);
        else if (turned.typed) afterReread(svg, s, (live) => cortanaCost(live, turned.typed));
        else if (turned.tier) afterReread(svg, s, mongoose);
        else if (turned.latest) {
          newestRun(s, false, true);
          afterReread(svg, s, warthogRun);
        } else newestRun(s);
      }
      const isEmpty = [...document.querySelectorAll(emptyCharts)].some(
        (node) => !node.closest('[id$="-export"]') && node.getBoundingClientRect().width > 0,
      );
      if (isEmpty && !empty) pageMoment('survive');
      empty = isEmpty;
    }, 450);
  }
  /** Measured points drawn inside the plot: canvas points, else the hit-area dots. */
  function pointsBack(svg: SVGSVGElement, b: Bounds) {
    const canvas = (canvasPointLayerOf(svg)?.snapshot() ?? []).filter((p) =>
      within({ x: p.clientX - b.x, y: p.clientY - b.y }, b),
    ).length;
    if (canvas) return canvas;
    let n = 0;
    for (const hit of svg.querySelectorAll<SVGPathElement>('path.dot-hit-area')) {
      const m = hit.getScreenCTM();
      if (!m) continue;
      for (const k of (hit.getAttribute('d') ?? '').matchAll(
        /M\s*(?<x>-?[\d.]+)[ ,](?<y>-?[\d.]+)\s*a\s*(?<r>-?[\d.]+)/g,
      )) {
        const x = (Number(k.groups?.x) + Number(k.groups?.r)) * m.a + m.e - b.x;
        const y = Number(k.groups?.y) * m.d + m.f - b.y;
        if (within({ x, y }, b)) n++;
      }
    }
    return n;
  }
  /**
   * Back from an empty window: re-seat in the update that restored the data, so no frame carries
   * the Rat's stale cache miss next to the returned points. True while a miss is still standing.
   */
  const missSeen = new WeakMap<Stage, number>();
  function missCheck() {
    let standing = false;
    for (const [svg, stage] of stages) {
      if (!svg.isConnected || (!stage.regrouped && !stage.status.dataset.haloStale)) continue;
      const b = plotBox(svg);
      const back = b ? pointsBack(svg, b) : 0;
      if (back && back !== missSeen.get(stage)) {
        missSeen.set(stage, back);
        if (stage.regrouped) seat(svg);
        if (stage.regrouped || stage.status.dataset.haloStale) clearMiss(stage, back);
      } else if (!back) missSeen.delete(stage);
      if (stage.regrouped || stage.status.dataset.haloStale) standing = true;
    }
    return standing;
  }
  // The points are drawn on a canvas, which no observer reports. While a miss stands, look
  // before every paint: in the frame callback (a draw made since the last frame) and again once
  // every frame callback has run (a draw made in this frame), which is when a size observer runs.
  const missProbe = document.createElement('i');
  missProbe.setAttribute('aria-hidden', 'true');
  missProbe.style.cssText =
    'position:fixed;inset:0 auto auto 0;inline-size:0;block-size:0;visibility:hidden;pointer-events:none';
  const missAfter = new ResizeObserver(() => {
    missCheck();
    // A redraw that follows a control the visitor used is answered before its frame is painted,
    // so no reading shows a frame behind the plot. Points drawn on the canvas change without a
    // DOM record, so what is drawn is compared here, after the frame's own drawing.
    if (performance.now() - stateAt > 4000) return;
    const drawn = drawnSignature();
    if (frame || drawn !== turnSeen) {
      turnSeen = drawn;
      cancelAnimationFrame(frame);
      refresh();
    }
  });
  let turnSeen = '';
  function drawnSignature() {
    let out = '';
    for (const svg of stages.keys()) {
      if (!svg.isConnected) continue;
      let n = 0;
      let sum = 0;
      for (const p of canvasPointLayerOf(svg)?.snapshot() ?? []) {
        if (!(p.opacity > 0.05)) continue;
        n += 1;
        sum += Number((p.datum as { y?: unknown }).y) || 0;
      }
      out += `${n}:${sum};`;
    }
    return out;
  }
  /** For a moment after a control is used, every frame is looked at once its drawing is done. */
  let turnFrame = 0;
  function turnWatch() {
    turnSeen = drawnSignature();
    if (turnFrame) return;
    const tick = () => {
      turnFrame = 0;
      if (performance.now() - stateAt > 2500) return;
      if (!missProbe.isConnected) document.body.append(missProbe);
      missProbe.style.inlineSize = missProbe.style.inlineSize === '1px' ? '0' : '1px';
      turnFrame = requestAnimationFrame(tick);
    };
    turnFrame = requestAnimationFrame(tick);
  }
  missAfter.observe(missProbe);
  let missFrame = 0;
  function missWatch() {
    if (missFrame) return;
    const tick = () => {
      missFrame = 0;
      if (!missCheck()) {
        missProbe.remove();
        return;
      }
      if (!missProbe.isConnected) document.body.append(missProbe);
      missProbe.style.inlineSize = missProbe.style.inlineSize === '1px' ? '0' : '1px';
      missFrame = requestAnimationFrame(tick);
    };
    missFrame = requestAnimationFrame(tick);
  }
  const observer = new MutationObserver((records) => {
    missCheck();
    if (
      !records.some((record) => {
        if (
          !(record.target instanceof Element) ||
          record.target.closest('.halo-cast-layer, [id$="-export"]')
        )
          return false;
        if (record.type === 'attributes') return record.target.matches(relevant);
        return [...record.addedNodes, ...record.removedNodes].some(
          (n) =>
            n instanceof Element &&
            (n.matches(`${relevant}, ${emptyCharts}`) ||
              n.querySelector(`${relevant}, ${emptyCharts}`)),
        );
      })
    )
      return;
    schedule();
    if (performance.now() - stateAt < 4000) {
      if (!missProbe.isConnected) document.body.append(missProbe);
      missProbe.style.inlineSize = missProbe.style.inlineSize === '1px' ? '0' : '1px';
    }
    inspectPlotChange();
  });
  const observerSize = new ResizeObserver(() => {
    window.clearTimeout(resizeTimer);
    resizeTimer = window.setTimeout(schedule, 100);
  });
  observer.observe(document.body, {
    childList: true,
    subtree: true,
    attributes: true,
    attributeFilter: [
      'd',
      'transform',
      'style',
      'x',
      'y',
      'width',
      'height',
      'data-points-joined',
      CANVAS_UNDERLAY_ATTRIBUTE,
    ],
  });
  contrast.addEventListener('change', schedule);
  mobile.addEventListener('change', schedule);
  for (const type of ['pointerup', 'click', 'change', 'input', 'keydown'])
    document.addEventListener(type, activation, {
      capture: true,
      passive: true,
    });
  window.addEventListener('popstate', activation);
  stateWatch.observe(document.body, {
    subtree: true,
    childList: true,
    characterData: true,
    attributes: true,
    attributeFilter: ['aria-checked', 'aria-selected', 'aria-pressed'],
  });
  controls = readControls();
  document.addEventListener('pointermove', pointer, { passive: true });
  document.addEventListener('pointerout', leave, { passive: true });
  document.addEventListener('pointerdown', tap, { passive: true });
  document.addEventListener('pointerdown', noteControl, {
    capture: true,
    passive: true,
  });
  document.addEventListener('focusin', noteControl, true);
  document.addEventListener('click', noteSwitch, {
    capture: true,
    passive: true,
  });
  document.addEventListener('touchstart', touchZoom, {
    capture: true,
    passive: true,
  });
  document.addEventListener('touchmove', touchZoom, {
    capture: true,
    passive: true,
  });
  document.addEventListener('click', click, true);
  document.addEventListener('dblclick', resetZoom, true);
  document.addEventListener('change', legend, true);
  window.addEventListener('wheel', zoom, { capture: true, passive: true });
  document.addEventListener('scroll', onScroll, {
    capture: true,
    passive: true,
  });
  document.addEventListener('visibilitychange', visibility);
  window.addEventListener('halo-cartographer-trace', trace);
  window.addEventListener('inferencex:action', exported);
  window.addEventListener(HALO_CHANGE, preference);
  window.addEventListener(HALO_DUCK, playing);
  if (haloGesture() && document.activeElement?.closest('[data-testid="theme-toggle"]')) {
    pageMoment('entry');
  }
  let lastPatrol = 0;
  let earlyPatrol = 0;
  function patrol() {
    flushDrive();
    const s = current();
    if (!s || s.paths.length === 0 || document.hidden) return;
    if (!lastPatrol || performance.now() - lastPatrol > 19_000) {
      lastPatrol = performance.now();
      fly(s, true);
      // A flight the stage was too busy for does not spend the patrol: Echo 419 tries again on
      // the next tick, so the bird is on the chart with the rest of the cast.
      if (!s.layer.querySelector('.halo-echo-419')) lastPatrol = 0;
    }
  }
  if (!document.hidden) {
    idle = window.setInterval(patrol, 2800);
    // One early tick, so Echo 419 comes in with the crew rather than a patrol later.
    earlyPatrol = window.setTimeout(patrol, 1200);
  }
  schedule();
  inspectPlotChange();
  return () => {
    document.querySelector('.halo-reading-relay')?.remove();
    observer.disconnect();
    observerSize.disconnect();
    contrast.removeEventListener('change', schedule);
    mobile.removeEventListener('change', schedule);
    for (const type of ['pointerup', 'click', 'change', 'input', 'keydown'])
      document.removeEventListener(type, activation, true);
    window.removeEventListener('popstate', activation);
    stateWatch.disconnect();
    cancelAnimationFrame(stateFrame);
    document.removeEventListener('pointermove', pointer);
    document.removeEventListener('pointerout', leave);
    document.removeEventListener('pointerdown', tap);
    document.removeEventListener('pointerdown', noteControl, true);
    document.removeEventListener('focusin', noteControl, true);
    document.removeEventListener('click', noteSwitch, true);
    document.removeEventListener('touchstart', touchZoom, true);
    document.removeEventListener('touchmove', touchZoom, true);
    document.removeEventListener('click', click, true);
    document.removeEventListener('dblclick', resetZoom, true);
    document.removeEventListener('change', legend, true);
    window.removeEventListener('wheel', zoom, true);
    document.removeEventListener('scroll', onScroll, true);
    document.removeEventListener('visibilitychange', visibility);
    window.removeEventListener('halo-cartographer-trace', trace);
    window.removeEventListener('inferencex:action', exported);
    window.removeEventListener(HALO_CHANGE, preference);
    window.removeEventListener(HALO_DUCK, playing);
    window.clearTimeout(resizeTimer);
    window.clearTimeout(verificationTimer);
    window.clearTimeout(earlyPatrol);
    window.clearInterval(idle);
    cancelAnimationFrame(frame);
    cancelAnimationFrame(hoverFrame);
    window.clearTimeout(zoomCheck);
    window.clearTimeout(spreeTimer);
    cancelAnimationFrame(guard);
    window.clearTimeout(guardWait);
    cancelAnimationFrame(missFrame);
    missAfter.disconnect();
    missProbe.remove();
    cancelAnimationFrame(turnFrame);
    arrivals.disconnect();
    stripSize.disconnect();
    for (const el of stepped.keys()) el.style.translate = '';
    stepped.clear();
    stopHaloClip(channel);
    animations.forEach((a) => a.cancel());
    scene?.remove();
    delete document.documentElement.dataset.haloCastSuspended;
    stages.forEach((stage) => {
      stage.layer.parentElement?.classList.remove('halo-cast-host');
      stage.layer.remove();
      window.clearTimeout(stage.commsTimer);
      window.clearTimeout(stage.squadTimer);
      stage.status.remove();
      stage.live.remove();
      stage.board?.remove();
    });
    document.querySelector('.halo-legend-reading')?.remove();
  };
}
