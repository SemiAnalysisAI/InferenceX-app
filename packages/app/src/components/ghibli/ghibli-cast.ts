import type { StockGoals } from '@/components/effects/chart-goals';
import { formatHoverValue } from '@/components/inference/utils/tooltipUtils';
import { filmRunLabel, yMetricKey } from './ghibli-reading-labels';
import { bestRun, chartGoals, type GoalRun } from './ghibli-goals';
import { inFrame } from './ghibli-selected-runs';
import type { PlotBounds } from '@/lib/d3-chart/plot-bounds';
import type { CanvasPointLayerElement } from '@/lib/d3-chart/layers/canvas-points';
import type { GhibliAudio } from './ghibli-audio';
import { asset } from './ghibli-prefs';
import { LineParade } from './ghibli-line-parade';
import {
  featuredSeat,
  reservePassage,
  reserveSwarm,
  separateTicket,
  guestRoutes,
} from './ghibli-feature-seat';

/**
 * The on-chart cast: six characters rest on the plot, each placed from the chart's real
 * geometry, and a few guests cross it on chart events. Every element ignores the pointer and
 * carries `data-chart-cast`. Positions are worked out when the chart changes (render, resize,
 * scroll, zoom, filter, model, metric, legend), never per frame while nothing happens.
 */

type Resting = 'totoro' | 'ponyo' | 'calcifer' | 'kodama' | 'no-face';

interface Spot {
  x: number;
  y: number;
}

interface Placed {
  el: HTMLDivElement;
  /** Width over height of the cutout. */
  aspect: number;
  x: number;
  y: number;
  w: number;
  h: number;
  shown: boolean;
  /** Plot-relative position, so a scroll only shifts the cast. */
  rx: number;
  ry: number;
  held: boolean;
}

interface Mark {
  x: number;
  y: number;
  key: string;
  color: string;
  /** The stock datum, for charts drawn on the canvas point layer. */
  datum?: GoalRun['datum'];
}

interface Snapshot {
  /** Every mark drawn inside the plot, faded ones included, for placement. */
  visible: Spot[];
  /** The selected runs inside the plot. Legend hover fades marks but does not change these. */
  interactive: Mark[];
  labels: DOMRect[];
}

export interface CastNotes {
  say: (text: string) => void;
  pinNote: (point: string) => string;
  leaderNote: string;
  swallowNote: string;
  returnNote: string;
  catbusNote: (model: string) => string;
  emptyNote: string;
}

const SPRITES: Record<Resting, [string, number]> = {
  totoro: ['totoro-umbrella', 360 / 347],
  ponyo: ['ponyo-wave', 1],
  calcifer: ['calcifer', 1],
  kodama: ['kodama-1', 1],
  'no-face': ['noface-offer', 1],
};

const POINT_LAYER = '.canvas-point-layer';
const LABELS = '.ll-bg, .point-label, .parallelism-label, text';
const TOOLTIP = '[data-chart-tooltip]';
const LEGEND = '[data-testid="chart-legend"]';

function el(className: string, name: string, parent: HTMLElement): HTMLDivElement {
  const node = document.createElement('div');
  node.className = `ghibli-cast ${className}`;
  node.dataset.chartCast = name;
  node.setAttribute('aria-hidden', 'true');
  parent.append(node);
  return node;
}

function img(name: string, parent: HTMLElement): HTMLImageElement {
  const image = document.createElement('img');
  image.src = asset(`sprites/${name}.webp`);
  image.alt = '';
  image.draggable = false;
  image.decoding = 'async';
  parent.append(image);
  return image;
}

function overlaps(a: DOMRect, b: { left: number; top: number; right: number; bottom: number }) {
  return a.left < b.right && a.right > b.left && a.top < b.bottom && a.bottom > b.top;
}

export class GhibliCast {
  readonly parade: LineParade;
  private readonly layer: HTMLElement;
  private readonly audio: GhibliAudio;
  private readonly reduced: boolean;
  private readonly notes: CastNotes;
  private readonly cast = new Map<Resting, Placed>();
  private readonly timers = new Set<number>();
  private readonly animations = new Set<Animation>();
  private svg: SVGSVGElement | null = null;
  private bounds: PlotBounds | null = null;
  private snap: Snapshot | null = null;
  private hoverTip: DOMRect | null = null;
  private svgTop: number | null = null;
  private pending: { x: number; y: number } | null = null;
  private pointerFrame: number | undefined;
  private signature = '';
  private ticks = '';
  private metric = '';
  private count = -1;
  private leader = '';
  /** The stock chart's directions, read on each full measure. */
  private goals: StockGoals | null = null;
  private lastFull = 0;
  private hoverAt = 0;
  private trailing: number | undefined;
  private readonly headAt = new Map<string, number>();
  private heads = 0;
  private moving = 0;
  private entered = false;
  private swallowed: HTMLElement[] = [];
  private destroyed = false;
  private small = false;

  constructor(
    layer: HTMLElement,
    options: { audio: GhibliAudio; reduced: boolean; notes: CastNotes },
  ) {
    this.layer = layer;
    this.audio = options.audio;
    this.reduced = options.reduced;
    this.notes = options.notes;
    this.parade = new LineParade(layer, options.reduced);
    for (const [name, [file, aspect]] of Object.entries(SPRITES) as [Resting, [string, number]][]) {
      const node = el(`ghibli-cast-${name}`, name, layer);
      img(file, node);
      node.hidden = true;
      this.cast.set(name, {
        el: node,
        aspect,
        x: 0,
        y: 0,
        w: 0,
        h: 0,
        shown: false,
        rx: 0,
        ry: 0,
        held: false,
      });
    }
  }

  // ---- helpers ------------------------------------------------------------------------

  private later(callback: () => void, ms: number): void {
    const id = window.setTimeout(() => {
      this.timers.delete(id);
      if (!this.destroyed) callback();
    }, ms);
    this.timers.add(id);
  }

  private animate(
    node: Element,
    keyframes: Keyframe[],
    options: KeyframeAnimationOptions,
    onFinish?: () => void,
  ): void {
    if (typeof node.animate !== 'function') {
      onFinish?.();
      return;
    }
    const animation = node.animate(keyframes, options);
    this.animations.add(animation);
    animation.addEventListener('finish', () => {
      this.animations.delete(animation);
      if (!this.destroyed) onFinish?.();
    });
  }

  private size(): number {
    return this.small ? 40 : 60;
  }

  private read(svg: SVGSVGElement): Snapshot {
    const layer = svg.querySelector<CanvasPointLayerElement>(POINT_LAYER);
    const raw = layer?.scatterPoints?.() ?? [];
    const visible: Spot[] = [];
    const interactive: Snapshot['interactive'] = [];
    const b = this.bounds ?? undefined;
    for (const point of raw) {
      if (point.opacity <= 0 || !inFrame(point, b)) continue;
      visible.push({ x: point.clientX, y: point.clientY });
      if (!point.interactive) continue;
      const datum = point.datum as Partial<GoalRun['datum']>;
      interactive.push({
        x: point.clientX,
        y: point.clientY,
        key: point.key,
        color: point.color,
        datum:
          typeof datum.x === 'number' && typeof datum.y === 'number'
            ? (datum as GoalRun['datum'])
            : undefined,
      });
    }
    if (raw.length === 0) {
      // Charts without the canvas layer draw SVG dots.
      for (const dot of svg.querySelectorAll<SVGGraphicsElement>('.dot-group')) {
        const box = dot.getBoundingClientRect();
        if (box.width === 0) continue;
        const spot = { x: box.left + box.width / 2, y: box.top + box.height / 2 };
        visible.push(spot);
        interactive.push({
          ...spot,
          key: `${Math.round(spot.x)}:${Math.round(spot.y)}`,
          color: '',
        });
      }
    }
    const labels = [
      ...svg.querySelectorAll(LABELS),
      ...document.querySelectorAll('[data-testid="point-details-panel"],[data-chart-tooltip]'),
    ]
      .filter((node) => node.checkVisibility({ opacityProperty: true, visibilityProperty: true }))
      .map((label) => label.getBoundingClientRect())
      .filter((rect) => rect.width > 4);
    return { visible, interactive, labels };
  }

  /** The middle half of a box holds no marker and no line label, and no other cast member. */
  private clear(box: DOMRect, snap: Snapshot, taken: DOMRect[]): boolean {
    const inner = new DOMRect(box.left - 5, box.top - 5, box.width + 10, box.height + 10);
    if (
      snap.visible.some(
        (p) => p.x > inner.left && p.x < inner.right && p.y > inner.top && p.y < inner.bottom,
      )
    )
      return false;
    if (snap.labels.some((label) => overlaps(inner, label))) return false;
    return !taken.some((other) => overlaps(box, other));
  }

  /** The nearest clear box to `want` (its top-left), inside `area`. */
  private find(
    want: Spot,
    w: number,
    h: number,
    area: DOMRect,
    snap: Snapshot,
    taken: DOMRect[],
  ): DOMRect | null {
    const fit = (x: number, y: number) =>
      new DOMRect(
        Math.max(area.left, Math.min(area.right - w, x)),
        Math.max(area.top, Math.min(area.bottom - h, y)),
        w,
        h,
      );
    const first = fit(want.x, want.y);
    if (this.clear(first, snap, taken)) return first;
    for (let ring = 1; ring <= 8; ring += 1) {
      const step = ring * 16;
      for (let k = 0; k < 12; k += 1) {
        const angle = (k / 12) * Math.PI * 2;
        const box = fit(want.x + Math.cos(angle) * step, want.y + Math.sin(angle) * step);
        if (this.clear(box, snap, taken)) return box;
      }
    }
    // Nothing near: the clear box anywhere in the area closest to where it wanted to be.
    let best: DOMRect | null = null;
    let bestDistance = Infinity;
    for (let y = area.top; y <= area.bottom - h; y += 18) {
      for (let x = area.left; x <= area.right - w; x += 18) {
        const d = Math.hypot(x - want.x, y - want.y);
        if (d >= bestDistance) continue;
        const box = new DOMRect(x, y, w, h);
        if (this.clear(box, snap, taken)) {
          best = box;
          bestDistance = d;
        }
      }
    }
    return best;
  }

  private put(name: Resting, box: DOMRect | null, plot: PlotBounds): void {
    const item = this.cast.get(name);
    if (!item) return;
    if (!box) {
      item.el.hidden = true;
      item.shown = false;
      return;
    }
    item.x = box.left;
    item.y = box.top;
    item.w = box.width;
    item.h = box.height;
    item.rx = box.left - plot.left;
    item.ry = box.top - plot.top;
    item.shown = true;
    if (item.held) return;
    item.el.classList.remove('is-aside');
    item.el.style.translate = '';
    item.el.hidden = false;
    item.el.style.width = `${box.width}px`;
    item.el.style.height = `${box.height}px`;
    item.el.style.transform = `translate3d(${box.left}px, ${box.top}px, 0)`;
  }

  // ---- layout -------------------------------------------------------------------------

  /**
   * Called when the stage measures. A scroll shifts the cast; a changed chart (ticks, metric,
   * point count, size) places it again from the points.
   */
  measure(svg: SVGSVGElement | null, bounds: PlotBounds | null, model: string | null): void {
    if (this.destroyed) return;
    this.small = window.innerWidth < 640;
    if (!svg || !bounds || !svg.isConnected) {
      this.parade.clear();
      this.layer.querySelector('.ghibli-zero-sign')?.remove();
      for (const item of this.cast.values()) item.el.hidden = true;
      this.svg = null;
      return;
    }
    this.hoverTip = this.tooltipRect();
    const now = performance.now();
    const ticks = [...svg.querySelectorAll('.tick text')].map((t) => t.textContent).join('|');
    const metric = svg.querySelector('.y-axis-label')?.textContent ?? '';
    const width = Math.round(bounds.right - bounds.left);
    const height = Math.round(bounds.bottom - bounds.top);
    const labelCount = svg.querySelectorAll('.line-label,.parallelism-label,.point-label').length;
    const signature = `${ticks}#${metric}#${width}x${height}#${model ?? ''}#${labelCount}#${Boolean(document.querySelector('[data-testid="point-details-panel"]'))}#${document.documentElement.dataset.ghibliLantern ?? ''}`;
    const originSame = bounds.left === this.bounds?.left && bounds.top === this.bounds?.top;
    const same =
      svg === this.svg && originSame && signature === this.signature && now - this.lastFull < 2000;
    if (same && this.bounds) {
      this.onBeat();
      return;
    }
    const firstChart = this.svg !== svg;
    const ticksChanged = !firstChart && ticks !== this.ticks && metric === this.metric;
    const metricChanged = !firstChart && metric !== this.metric && this.metric !== '';
    this.svg = svg;
    this.bounds = bounds;
    this.svgTop = svg.getBoundingClientRect().top;
    this.signature = signature;
    this.ticks = ticks;
    this.metric = metric;
    this.lastFull = now;
    this.goals = chartGoals(svg);
    const snap = this.read(svg);
    this.snap = snap;
    this.parade.measure(svg, bounds, snap.interactive);
    const fire = this.cast.get('calcifer');
    if (fire?.held && fire.el.classList.contains('is-fire')) {
      const release = Number(fire.el.dataset.release);
      window.clearTimeout(release);
      this.timers.delete(release);
      fire.held = false;
      fire.el.classList.remove('is-fire');
    }
    this.nightWalker(svg, bounds, snap);
    this.onBeat();
    this.place(bounds, snap);

    const count = snap.interactive.length;
    const leader = this.leaderRun(snap)?.key ?? '';
    const receipt = this.layer.querySelector<HTMLElement>('.ghibli-carrier-ticket');
    if (
      receipt &&
      (receipt.dataset.run !== leader || receipt.dataset.metric !== metric || firstChart)
    )
      receipt.remove();
    if (!firstChart && this.count >= 0 && count !== this.count) {
      if (count === 0) this.emptied();
      else if (this.count === 0) this.refilled();
      else if (!metricChanged) this.sweep();
    }
    if (!firstChart && leader && this.leader && leader !== this.leader) this.carry();
    if (metricChanged && count > 0) this.ponyoRun();
    if (ticksChanged) this.hakuFlight();
    this.count = count;
    this.leader = leader;
    if (firstChart && !this.entered) {
      this.entered = true;
      this.entrance();
    }
  }

  /**
   * The resting cast moves on threes. Started from the same instant, all their drawings change
   * in the same frame, eight times a second, and the frames between have nothing to repaint.
   */
  private nightWalker(svg: SVGSVGElement, b: PlotBounds, snap: Snapshot): void {
    const parent = svg.parentElement;
    const old = parent?.querySelector<HTMLElement>('.ghibli-night-set');
    if (!parent || document.documentElement.dataset.ghibliLantern !== 'true') {
      old?.remove();
      return;
    }
    const points = snap.interactive.filter(
      (p) => p.x >= b.left && p.x <= b.right && p.y >= b.top && p.y <= b.bottom,
    );
    if (points.length === 0) {
      old?.remove();
      return;
    }
    const high = points.reduce((a, c) => (c.y < a.y ? c : a));
    const key = `${high.key}:${Math.round(high.y - b.top)}:${Math.round(b.right - b.left)}:${points.length}`;
    if (old?.dataset.run === key) return;
    const rect = parent.getBoundingClientRect();
    const local = (x: number, y: number) => ({ x: x - rect.left, y: y - rect.top });
    const origin = local(b.left + 2, high.y),
      end = local(b.right - 2, b.bottom);
    const group = document.createElement('div');
    group.setAttribute('class', 'ghibli-night-set no-export');
    group.setAttribute('aria-hidden', 'true');
    group.style.pointerEvents = 'none';
    group.dataset.run = key;
    const spirit = document.createElement('img');
    spirit.src = asset('stills/still-mononoke025.webp');
    spirit.alt = '';
    Object.assign(spirit.style, {
      position: 'absolute',
      left: `${origin.x}px`,
      top: `${origin.y}px`,
      width: `${Math.max(1, (end.x - origin.x) * 0.43)}px`,
      maxHeight: `${Math.max(1, end.y - origin.y)}px`,
    });
    group.append(spirit);
    const path = this.frontierPoints(svg) ?? [];
    for (let i = 0; i < Math.min(5, path.length); i++) {
      const p = path[Math.floor((i * (path.length - 1)) / 4)] ?? path[0],
        loc = local(p.x, p.y);
      const flower = document.createElement('span');
      Object.assign(flower.style, {
        position: 'absolute',
        left: `${loc.x + 3}px`,
        top: `${loc.y - 16}px`,
        fontSize: '13px',
        color: '#9e5872',
      });
      flower.textContent = '✿';
      group.append(flower);
    }
    old?.remove();
    parent.prepend(group);
    if (!old) this.audio.play('kodama-rattle', { volume: 0.23, gap: 1000 });
  }

  private onBeat(): void {
    if (this.reduced) return;
    for (const item of this.cast.values()) {
      const image = item.el.firstElementChild;
      if (!image || typeof image.getAnimations !== 'function') continue;
      for (const animation of image.getAnimations()) {
        if (animation.startTime !== 0 && animation.playState === 'running') animation.startTime = 0;
      }
    }
  }

  /** The run with the best y in the stock direction, or undefined when the direction is unknown. */
  private leaderRun(snap: Snapshot): Mark | undefined {
    if (!this.goals) return undefined;
    return bestRun(
      snap.interactive.filter((p): p is Mark & GoalRun => p.datum !== undefined),
      this.goals,
    );
  }

  private place(plot: PlotBounds, snap: Snapshot): void {
    const s = this.size();
    const placeOne = (name: Resting, want: Spot, scale = 1) => {
      const item = this.cast.get(name);
      if (!item) return;
      const h = Math.round(s * scale);
      const w = Math.round(h * item.aspect);
      const spot = new DOMRect(want.x - w / 2, want.y, w, h);
      this.put(name, spot, plot);
    };
    const points = snap.interactive.filter(
      (p) =>
        p.x >= plot.left - 2 &&
        p.x <= plot.right + 2 &&
        p.y >= plot.top - 2 &&
        p.y <= plot.bottom + 2,
    );
    if (points.length === 0) {
      const queue = [...this.cast.keys()];
      queue.forEach((name, i) =>
        placeOne(name, {
          x: plot.left + ((i + 0.5) * (plot.right - plot.left)) / queue.length,
          y: plot.bottom - s - 5,
        }),
      );
      this.cast.get('calcifer')?.el.classList.add('is-out');
      let sign = this.layer.querySelector<HTMLElement>('.ghibli-zero-sign');
      if (!sign) {
        sign = document.createElement('div');
        sign.className = 'ghibli-zero-sign no-export';
        this.layer.append(sign);
      }
      sign.textContent = document.documentElement.lang.startsWith('zh')
        ? '视野内 0 个实测点'
        : '0 measured points in view';
      sign.style.transform = `translate(${plot.left + 4}px,${plot.bottom - s - 37}px)`;
      return;
    }
    this.layer.querySelector('.ghibli-zero-sign')?.remove();
    this.cast.get('calcifer')?.el.classList.remove('is-out');
    // Totoro: above the best run when the chart's direction is known, holding his umbrella.
    // Otherwise he only takes the open sky above the topmost mark.
    const leader = this.leaderRun(snap) ?? points.reduce((a, c) => (a.y < c.y ? a : c));
    placeOne('totoro', { x: leader.x, y: leader.y - s * 1.1 }, 1.15);
    // Ponyo: at the right end of the leading series (the point furthest right).
    let right = points[0];
    for (const point of points) if (point.x > right.x) right = point;
    placeOne('ponyo', { x: right.x, y: right.y - s * 0.95 });
    // Calcifer: on the plot floor under the lowest point, keeping it warm.
    let low = points[0];
    for (const point of points) if (point.y > low.y) low = point;
    placeOne('calcifer', { x: low.x, y: low.y - s * 0.84 }, 0.95);
    // Kodama: on the y axis, at the height of the median point.
    const ys = points.toSorted((a, b) => a.y - b.y);
    const median = ys[Math.floor(ys.length / 2)];
    placeOne('kodama', { x: median.x, y: median.y - s * 0.73 }, 0.85);
    const fare = ys[Math.floor(ys.length / 4)];
    placeOne('no-face', { x: fare.x, y: fare.y - s * 0.9 });
  }

  private tooltipRect(): DOMRect | null {
    for (const tip of document.querySelectorAll<HTMLElement>(TOOLTIP)) {
      const rect = tip.getBoundingClientRect();
      const style = getComputedStyle(tip);
      if (
        rect.width > 0 &&
        style.visibility !== 'hidden' &&
        Number(style.opacity) > 0.1 &&
        tip.textContent
      )
        return rect;
    }
    return null;
  }

  // ---- pointer ------------------------------------------------------------------------

  /**
   * The resting cast steps aside near the pointer and off a tooltip; kodama heads rattle on the
   * points the pointer passes; Calcifer moves under the hovered point as its fire.
   */
  pointer(x: number, y: number): void {
    // Pointer events can outnumber frames: keep the last one and read geometry at most every
    // 60 ms, after the chart has drawn its tooltip, so the page never lays out twice in a frame.
    this.pending = { x, y };
    if (this.pointerFrame !== undefined || this.destroyed) return;
    this.pointerFrame = window.setTimeout(() => {
      requestAnimationFrame(() => {
        this.pointerFrame = undefined;
        const last = this.pending;
        this.pending = null;
        if (last) this.pointerNow(last.x, last.y);
      });
    }, 60);
  }

  private pointerNow(x: number, y: number): void {
    if (this.destroyed || !this.svg || !this.bounds) return;
    const tooltip = this.hoverTip;
    const plot = this.bounds;
    const inside = x > plot.left && x < plot.right && y > plot.top && y < plot.bottom;
    const now = performance.now();
    if (!inside) return;
    if (now - this.hoverAt < 70) {
      // The last move of a quick sweep still counts: look again once it settles.
      window.clearTimeout(this.trailing);
      this.trailing = window.setTimeout(() => this.pointerNow(x, y), 90);
      return;
    }
    this.hoverAt = now;
    const snap = this.snap;
    if (!snap) return;
    let nearest: Snapshot['interactive'][number] | null = null;
    let bestDistance = 26;
    for (const point of snap.interactive) {
      const d = Math.hypot(point.x - x, point.y - y);
      if (d < bestDistance) {
        bestDistance = d;
        nearest = point;
      }
      if (d < 22) this.kodamaHead(point);
    }
    if (nearest) this.fireUnder(nearest, tooltip);
  }

  private kodamaHead(point: { x: number; y: number; key: string }): void {
    const now = performance.now();
    if (now - (this.headAt.get(point.key) ?? -Infinity) < 1500 || this.heads >= 6) return;
    this.headAt.set(point.key, now);
    this.heads += 1;
    const size = this.small ? 30 : 32;
    const head = document.createElement('div');
    head.className = 'ghibli-cast ghibli-cast-head';
    head.setAttribute('aria-hidden', 'true');
    img(['kodama-1', 'kodama-2', 'kodama-3'][this.heads % 3], head);
    head.style.width = `${size}px`;
    head.style.height = `${size}px`;
    head.style.transform = `translate3d(${point.x - size / 2}px, ${point.y - size - 9}px, 0)`;
    this.layer.append(head);
    this.audio.play('kodama-rattle', { volume: 0.22, rate: 0.9 + Math.random() * 0.4, gap: 260 });
    this.later(() => {
      head.remove();
      this.heads -= 1;
    }, 2350);
  }

  /** Calcifer as the hovered point's fire, below it and clear of the tooltip. */
  private fireUnder(point: { x: number; y: number }, tooltip: DOMRect | null): void {
    const item = this.cast.get('calcifer');
    if (!item || !this.bounds) return;
    const h = Math.round(this.size() * 0.8);
    const plot = this.bounds;
    const area = new DOMRect(plot.left, plot.top, plot.right - plot.left, plot.bottom - plot.top);
    const pinned = document.querySelector('[data-testid="point-details-panel"]');
    const taken = [new DOMRect(point.x - 48, point.y - 48, 96, 96)];
    if (tooltip) taken.push(tooltip);
    const snap = this.snap ?? { visible: [], interactive: [], labels: [] };
    const spot = this.find(
      { x: point.x - h / 2, y: pinned ? plot.bottom - h : point.y + 52 },
      h,
      h,
      area,
      snap,
      taken,
    );
    if (!spot) return;
    const x = spot.left;
    const y = spot.top;
    item.held = true;
    item.el.hidden = false;
    item.el.classList.add('is-fire');
    item.el.classList.remove('is-aside');
    item.el.style.translate = '';
    item.el.style.width = `${h}px`;
    item.el.style.height = `${h}px`;
    item.el.style.transform = `translate3d(${x}px, ${y}px, 0)`;
    this.audio.play('crackle', { volume: 0.18, gap: 2500 });
    window.clearTimeout(Number(item.el.dataset.release));
    this.releaseFire(item, 1600);
  }

  /** Calcifer goes back to his resting spot once the point has had no tooltip for a while. */
  private releaseFire(item: Placed, wait: number): void {
    const id = window.setTimeout(() => {
      this.timers.delete(id);
      if (this.tooltipRect()) {
        this.releaseFire(item, 600);
        return;
      }
      item.held = false;
      item.el.classList.remove('is-fire');
      if (item.shown) {
        item.el.style.width = `${item.w}px`;
        item.el.style.height = `${item.h}px`;
        item.el.style.transform = `translate3d(${item.x}px, ${item.y}px, 0)`;
      } else item.el.hidden = true;
    }, wait);
    this.timers.add(id);
    item.el.dataset.release = String(id);
  }

  // ---- events -------------------------------------------------------------------------

  /** A pinned point: Totoro hops on his umbrella and says which point waits at the stop. */
  pin(point: string): void {
    this.parade.signal();
    const item = this.cast.get('totoro');
    if (!item?.shown) return;
    this.audio.play('chime', { volume: 0.3, rate: 0.8 });
    if (!this.reduced)
      this.animate(
        item.el.firstElementChild ?? item.el,
        [
          { transform: 'translateY(0) rotate(0)' },
          { transform: 'translateY(-26px) rotate(-6deg)' },
          { transform: 'translateY(0) rotate(0)' },
          { transform: 'translateY(-12px) rotate(4deg)' },
          { transform: 'translateY(0) rotate(0)' },
        ],
        { duration: 1100, easing: 'ease-in-out' },
      );
    if (point) this.notes.say(this.notes.pinNote(point));
  }

  /** The leader changed: a soot sprite carries a konpeito from the x axis to the new leader. */
  private carry(): void {
    const snap = this.snap;
    const plot = this.bounds;
    const goals = this.goals;
    const leader = snap && this.leaderRun(snap);
    if (!leader || !goals || !plot || this.moving >= 3) return;
    const node = el('ghibli-cast-carrier', 'soot-konpeito', this.layer);
    img('soot-konpeito', node);
    const h = this.small ? 26 : 34;
    node.style.height = `${h}px`;
    node.style.width = `${h * 1.6}px`;
    const from = `translate3d(${leader.x - h * 0.8}px, ${plot.bottom + 8}px, 0)`;
    const to = `translate3d(${leader.x - h * 0.8}px, ${leader.y + 10}px, 0)`;
    this.audio.play('soot-rustle', { volume: 0.3, rate: 1.15 });
    const raw = this.svg
      ?.querySelector<CanvasPointLayerElement>(POINT_LAYER)
      ?.scatterPoints?.()
      .find((p) => p.key === leader.key)?.datum as
      | { hwKey?: string; precision?: string; conc?: number; y?: number }
      | undefined;
    if (raw?.hwKey && raw.precision && typeof raw.conc === 'number' && typeof raw.y === 'number') {
      this.layer.querySelector('.ghibli-carrier-ticket')?.remove();
      const ticket = document.createElement('div');
      ticket.className = 'ghibli-carrier-ticket no-export';
      ticket.dataset.run = leader.key;
      ticket.dataset.metric = this.metric;
      img('soot-konpeito', ticket);
      const zh = document.documentElement.lang.startsWith('zh');
      const text = document.createElement('span');
      const name = document.createElement('strong');
      name.textContent = filmRunLabel(raw.hwKey, raw.precision, raw.conc, zh);
      text.append(
        name,
        document.createElement('br'),
        `${zh ? (goals.maximizeY ? '金平糖送往最高点' : '金平糖送往最低点') : goals.maximizeY ? 'Konpeito to the highest point' : 'Konpeito to the lowest point'} · ${this.metric}: ${formatHoverValue(raw.y, yMetricKey())}`,
      );
      ticket.append(text);
      // This is a plotted scene, not a header tooltip: the precision dial, pin quote
      // and the two stock-order audio controls have their own separate header region.
      ticket.style.left = `${plot.left + 4}px`;
      ticket.style.top = `${Math.max(plot.top + 4, (document.querySelector('header')?.getBoundingClientRect().bottom ?? 0) + 4)}px`;
      ticket.style.maxWidth = `${Math.min(400, plot.right - plot.left - 8)}px`;
      this.layer.append(ticket);
      separateTicket();
      this.later(() => ticket.remove(), 3700);
    }
    if (this.reduced) {
      node.style.transform = to;
      this.later(() => node.remove(), 2400);
      return;
    }
    this.moving += 1;
    this.animate(
      node,
      [
        { transform: from, opacity: 0 },
        { transform: from, opacity: 1, offset: 0.1 },
        { transform: to, opacity: 1, offset: 0.55 },
        { transform: to, opacity: 1, offset: 0.75 },
        { transform: from, opacity: 0 },
      ],
      { duration: 4200, easing: 'ease-in-out' },
      () => {
        node.remove();
        this.moving -= 1;
      },
    );
  }

  /** A filter change: Calcifer sweeps the plot as a flame, left to right. */
  private sweep(): void {
    const plot = this.bounds;
    if (!plot || this.moving >= 3) return;
    this.audio.play('crackle', { volume: 0.35, gap: 1500 });
    if (this.reduced) return;
    const node = el('ghibli-cast-sweep', 'calcifer-sweep', this.layer);
    img('calcifer-flame', node);
    const h = this.small ? 44 : 68;
    node.style.height = `${h}px`;
    node.style.width = `${h}px`;
    const y = plot.bottom - h - 4;
    reservePassage(node, h, h, [
      [plot.left - h, y, 0.8],
      [plot.left, y - 10, 1],
      [(plot.left + plot.right) / 2, plot.top + (plot.bottom - plot.top) * 0.35, 1.2],
      [plot.right - h, y, 1],
      [plot.right, y, 0.8],
    ]);
    this.moving += 1;
    this.animate(
      node,
      [
        { transform: `translate3d(${plot.left - h}px, ${y}px, 0) scale(0.8)`, opacity: 0 },
        {
          transform: `translate3d(${plot.left}px, ${y - 10}px, 0) scale(1)`,
          opacity: 1,
          offset: 0.1,
        },
        {
          transform: `translate3d(${(plot.left + plot.right) / 2}px, ${plot.top + (plot.bottom - plot.top) * 0.35}px, 0) scale(1.2)`,
          opacity: 1,
          offset: 0.5,
        },
        {
          transform: `translate3d(${plot.right - h}px, ${y}px, 0) scale(1)`,
          opacity: 1,
          offset: 0.9,
        },
        { transform: `translate3d(${plot.right}px, ${y}px, 0) scale(0.8)`, opacity: 0 },
      ],
      { duration: 2600, easing: 'ease-in-out' },
      () => {
        guestRoutes.delete(node);
        node.remove();
        this.moving -= 1;
      },
    );
  }

  /** Nothing left on the chart: Calcifer goes out; No-Face swallows the legend swatches. */
  private emptied(): void {
    this.cast.get('calcifer')?.el.classList.add('is-out');
    this.notes.say(this.notes.emptyNote);
    const boxes = [
      ...(this.svg
        ?.closest('[data-slot="card"]')
        ?.querySelectorAll<HTMLInputElement>(
          '[data-testid="chart-legend"] input[type="checkbox"]',
        ) ?? []),
    ];
    if (boxes.length > 0 && boxes.every((box) => !box.checked)) this.legend(true);
  }

  private refilled(): void {
    this.cast.get('calcifer')?.el.classList.remove('is-out');
    if (this.swallowed.length > 0) this.legend(false);
  }

  hearth(lit: boolean): void {
    const flame = this.cast.get('calcifer')?.el;
    flame?.classList.toggle('is-out', !lit);
    if (lit && flame) {
      if (!this.reduced)
        flame.firstElementChild?.animate([{ opacity: 0.22 }, { opacity: 1 }], { duration: 950 });
      this.audio.play('crackle', { volume: 0.28, gap: 900 });
    }
  }

  /**
   * A legend row was toggled. When every series is cleared No-Face swallows each swatch, one
   * after another; when one comes back he gives them all back.
   */
  legend(cleared: boolean): void {
    const allCleared = cleared || (this.svg !== null && this.read(this.svg).visible.length === 0);
    const face = this.cast.get('no-face');
    if (!face) return;
    const legend = document.querySelector(LEGEND);
    const swatches = legend
      ? [
          ...legend.querySelectorAll<HTMLElement>(
            'span.rounded-full, [data-testid="legend-line-swatch"]',
          ),
        ]
          .filter((swatch) => swatch.getBoundingClientRect().width > 0)
          .slice(0, 12)
      : [];
    this.audio.play('coin', { volume: 0.25 });
    if (!this.reduced)
      this.animate(
        face.el.firstElementChild ?? face.el,
        [{ transform: 'scale(1)' }, { transform: 'scale(1.15, 0.9)' }, { transform: 'scale(1)' }],
        { duration: 500 },
      );
    if (allCleared && this.swallowed.length === 0) {
      this.swallowed = swatches;
      this.notes.say(this.notes.swallowNote);
      swatches.forEach((swatch, index) =>
        this.later(() => this.fly(swatch, face, true), index * 120),
      );
    } else if (!allCleared && this.swallowed.length > 0) {
      const back = this.swallowed;
      this.swallowed = [];
      this.notes.say(this.notes.returnNote);
      back.forEach((swatch, index) => this.later(() => this.fly(swatch, face, false), index * 100));
    } else if (swatches.length > 0 && !allCleared) {
      // One row toggled: he takes a taste of its colour and gives it straight back.
      const row = swatches[0];
      this.fly(row, face, true);
    }
  }

  /**
   * A legend row was clicked. Series that left the plot scatter into soot sprites that scurry
   * off toward the row; series that came back are carried in by soots from the row.
   */
  seriesToggle(row: Element): void {
    this.parade.signal();
    if (this.destroyed || !this.svg) return;
    const bySeries = (snap: Snapshot) => {
      const groups = new Map<string, { x: number; y: number }[]>();
      for (const point of snap.interactive) {
        const key = this.rgb(point.color) || point.color;
        if (!key) continue;
        const list = groups.get(key) ?? [];
        list.push(point);
        groups.set(key, list);
      }
      return groups;
    };
    const before = bySeries(this.snap ?? this.read(this.svg));
    this.later(() => {
      if (this.destroyed || !this.svg || !this.bounds) return;
      const after = bySeries(this.read(this.svg));
      const gone = [...before].filter(([key]) => !after.has(key)).flatMap(([, list]) => list);
      const back = [...after].filter(([key]) => !before.has(key)).flatMap(([, list]) => list);
      const home = row.getBoundingClientRect();
      if (gone.length >= back.length && gone.length > 0) {
        this.swarm(gone, home, true);
        const face = this.cast.get('no-face');
        const swatch =
          row.querySelector<HTMLElement>('span.rounded-full,[data-testid="legend-line-swatch"]') ??
          row;
        if (face && swatch instanceof HTMLElement) {
          this.fly(swatch, face, true);
          const name = row.textContent?.trim() ?? '';
          this.notes.say(
            document.documentElement.lang.startsWith('zh')
              ? `无脸男收下了这一串煤球：${name}`
              : `No-Face takes a mouthful of soot: ${name}`,
          );
        }
      } else if (back.length > 0) this.swarm(back, home, false);
    }, 180);
  }

  private readonly colors = new Map<string, string>();

  /** Any CSS colour as the browser's rgb() string, so swatch and marker colours compare. */
  private rgb(color: string): string {
    if (!color) return '';
    const known = this.colors.get(color);
    if (known !== undefined) return known;
    const probe = document.createElement('span');
    probe.style.color = color;
    probe.hidden = true;
    this.layer.append(probe);
    const out = probe.style.color ? getComputedStyle(probe).color : '';
    probe.remove();
    this.colors.set(color, out);
    return out;
  }

  private swarm(points: { x: number; y: number }[], home: DOMRect, away: boolean): void {
    const plot = this.bounds;
    if (!plot || this.reduced || this.moving >= 3 || points.length === 0) return;
    if (this.layer.querySelector('.ghibli-cast-swarm')) return;
    this.moving += 1;
    this.audio.play('soot-rustle', { volume: 0.3, gap: 400 });
    const count = Math.min(points.length, this.small ? 10 : 18);
    const size = this.small ? 28 : 30;
    // They leave the plot at the edge nearest the legend row and never run over the legend.
    const exit = {
      x: Math.max(plot.left + size, Math.min(plot.right - size * 2, home.left + home.width / 2)),
      y: Math.max(plot.top + size, Math.min(plot.bottom - size * 2, home.top + home.height / 2)),
    };
    // Keep each sprite and its own timeline, but paint this short journey on
    // one sheet rather than committing a compositor surface for every soot.
    const sheet = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
    sheet.classList.add('ghibli-cast', 'ghibli-cast-swarm');
    sheet.setAttribute('aria-hidden', 'true');
    sheet.style.left = `${plot.left}px`;
    sheet.style.top = `${plot.top}px`;
    sheet.style.width = `${plot.right - plot.left}px`;
    sheet.style.height = `${plot.bottom - plot.top}px`;
    sheet.style.overflow = 'visible';
    this.layer.append(sheet);
    const remaining = { n: count };
    const paths: Spot[][] = [];
    const done = (node: SVGImageElement) => {
      node.remove();
      remaining.n -= 1;
      if (remaining.n === 0) {
        guestRoutes.delete(sheet);
        sheet.remove();
        this.moving -= 1;
      }
    };
    for (let i = 0; i < count; i += 1) {
      const point = points[Math.floor((i * points.length) / count)];
      const node = document.createElementNS('http://www.w3.org/2000/svg', 'image');
      node.dataset.chartCast = 'soot-swarm';
      node.setAttribute('href', asset(`sprites/${i % 2 === 0 ? 'soot-2' : 'soot-3'}.webp`));
      node.setAttribute('width', String(size));
      node.setAttribute('height', String(size));
      sheet.append(node);
      const at = { x: point.x - size / 2, y: point.y - size / 2 };
      const from = away ? at : exit;
      const to = away ? exit : at;
      const hop = -10 - Math.random() * 14;
      const mid = { x: (from.x + to.x) / 2 + (Math.random() - 0.5) * 40, y: (from.y + to.y) / 2 };
      paths.push([from, { x: from.x, y: from.y + hop / 2 }, { x: mid.x, y: mid.y + hop }, to]);
      const position = (x: number, y: number) => ({
        x: `${x - plot.left}px`,
        y: `${y - plot.top}px`,
      });
      this.animate(
        node,
        [
          { ...position(from.x, from.y), '--ghibli-soot-ink': away ? 1 : 0 },
          {
            ...position(from.x, from.y + hop / 2),
            '--ghibli-soot-ink': 1,
            offset: 0.12,
          },
          { ...position(mid.x, mid.y + hop), '--ghibli-soot-ink': 1, offset: 0.55 },
          {
            ...position(to.x, to.y),
            '--ghibli-soot-ink': away ? 0 : 1,
            offset: 0.92,
          },
          { ...position(to.x, to.y), '--ghibli-soot-ink': 0 },
        ],
        {
          duration: 3000 + Math.random() * 500,
          delay: i * 30,
          easing: 'cubic-bezier(.4,.1,.6,1)',
          fill: 'both',
        },
        () => done(node),
      );
    }
    reserveSwarm(sheet, plot, size, paths);
  }

  /** A swatch-coloured bead between a legend swatch and No-Face's mouth. */
  private fly(swatch: HTMLElement, face: Placed, into: boolean): void {
    const from = swatch.getBoundingClientRect();
    const color = getComputedStyle(swatch).backgroundColor;
    const stroke = swatch.querySelector('line')?.getAttribute('stroke');
    const bead = document.createElement('div');
    bead.className = 'ghibli-cast ghibli-cast-bead';
    bead.setAttribute('aria-hidden', 'true');
    bead.style.background =
      color && color !== 'rgba(0, 0, 0, 0)' ? color : (stroke ?? 'var(--muted-foreground)');
    this.layer.append(bead);
    if (face.el.hidden) face.el.hidden = false;
    const mouth = { x: face.x + face.w * 0.5, y: face.y + face.h * 0.45 };
    const start = { x: from.left + from.width / 2 - 6, y: from.top + from.height / 2 - 6 };
    const a = into ? start : { x: mouth.x - 6, y: mouth.y - 6 };
    const b = into ? { x: mouth.x - 6, y: mouth.y - 6 } : start;
    if (this.reduced) {
      bead.remove();
      return;
    }
    this.animate(
      bead,
      [
        { transform: `translate3d(${a.x}px, ${a.y}px, 0) scale(1)`, opacity: 1 },
        {
          transform: `translate3d(${b.x}px, ${b.y}px, 0) scale(${into ? 0.4 : 1})`,
          opacity: into ? 0 : 1,
        },
      ],
      { duration: 700, easing: 'ease-in' },
      () => bead.remove(),
    );
  }

  /** The metric changed: Ponyo runs along the new leading frontier (or the plot floor). */
  ponyoRun(): void {
    const plot = this.bounds;
    const svg = this.svg;
    const item = this.cast.get('ponyo');
    if (!plot || !svg || !item || this.reduced || this.moving >= 3) return;
    const path = this.frontierPoints(svg) ?? [
      { x: plot.left, y: plot.bottom - 4 },
      { x: plot.right, y: plot.bottom - 4 },
    ];
    this.travel(item, path, 3600, 'wave');
  }

  /** Zoom or reset: Haku flies the real frontier as a dragon. */
  hakuFlight(): void {
    const plot = this.bounds;
    const svg = this.svg;
    // One dragon at a time: a zoom is many wheel steps, each one rescales the axes.
    if (
      !plot ||
      !svg ||
      !this.snap?.visible.length ||
      this.layer.querySelector('.ghibli-cast-haku')
    )
      return;
    const path = this.frontierPoints(svg);
    this.audio.play('wind', { volume: 0.3, gap: 3000 });
    if (this.reduced) return;
    const node = el('ghibli-cast-haku', 'haku', this.layer);
    img('haku', node);
    const h = this.small ? 48 : 64;
    node.style.height = `${h}px`;
    node.style.width = `${h * 2.2}px`;
    const frames = path?.map((p) => {
      const x = Math.min(plot.right - h * 2.2, Math.max(plot.left, p.x - h * 1.1));
      const above = Math.max(plot.top, p.y - h),
        below = Math.min(plot.bottom - h, p.y);
      const cost = (y: number) =>
        (this.snap?.labels ?? []).reduce(
          (sum, r) =>
            sum +
            Math.max(0, Math.min(r.right, x + h * 2.2) - Math.max(r.left, x)) *
              Math.max(0, Math.min(r.bottom, y + h) - Math.max(r.top, y)),
          0,
        );
      // The konpeito sign is painted after the flight starts when zoom changes
      // the leader. Reserve its wrapped phone height even before it exists.
      const y = this.small
        ? Math.min(
            plot.bottom - h,
            Math.max(
              plot.top + 84,
              (this.layer.querySelector('.ghibli-carrier-ticket')?.getBoundingClientRect().bottom ??
                0) + 8,
              (document.querySelector('header[data-testid="header"]')?.getBoundingClientRect()
                .bottom ?? 0) + 88,
            ),
          )
        : cost(above) <= cost(below)
          ? above
          : below;
      return { transform: `translate3d(${x}px,${y}px,0)` };
    }) ?? [{ transform: 'translateX(100vw)' }, { transform: `translateX(-${h * 2.2}px)` }];
    if (!path) document.querySelector('.ghibli-horizon')?.append(node);
    this.moving += 1;
    // Set the first position before WAAPI's first sample. A bridge already
    // on stage must be able to see the incoming dragon before either paints.
    node.style.transform = frames[0].transform;
    this.animate(node, frames, { duration: 3400, easing: 'linear' }, () => {
      node.remove();
      this.moving -= 1;
    });
    if (path) featuredSeat.onArrival?.();
  }

  /** Screen points along the longest visible frontier, left to right, or null. */
  private frontierPoints(svg: SVGSVGElement): Spot[] | null {
    const b = this.bounds;
    if (!b) return null;
    const inside = (p: Spot) => p.x >= b.left && p.x <= b.right && p.y >= b.top && p.y <= b.bottom;
    let best: Spot[] = [];
    let span = -1;
    for (const path of svg.querySelectorAll<SVGPathElement>('path.roofline-path')) {
      if (path.dataset.curveKind === 'roofline') continue;
      const style = getComputedStyle(path);
      if (style.display === 'none' || Number(style.opacity) < 0.2) continue;
      try {
        const total = path.getTotalLength();
        const matrix = path.getScreenCTM();
        if (!matrix || !total) continue;
        let run: Spot[] = [];
        for (let i = 0; i <= 128; i++) {
          const p = path.getPointAtLength((total * i) / 128).matrixTransform(matrix);
          if (!inside(p)) {
            run = [];
            continue;
          }
          run.push(p);
          const width = Math.abs(p.x - run[0].x);
          if (run.length > 1 && width > span) {
            span = width;
            best = [...run];
          }
        }
      } catch {}
    }
    if (best.length === 0) {
      const series = new Map<string, Spot[]>();
      for (const p of this.read(svg).interactive.filter(inside)) {
        const group = series.get(p.color) ?? [];
        group.push(p);
        series.set(p.color, group);
      }
      const distance = (group: Spot[]) =>
        group.reduce(
          (nearest, p) =>
            Math.min(
              nearest,
              Math.hypot(p.x - (b.left + b.right) / 2, p.y - (b.top + b.bottom) / 2),
            ),
          Infinity,
        );
      best = [...series.values()].sort((a, c) => distance(a) - distance(c))[0] ?? [];
    }
    return best.length > 0 ? best.sort((a, c) => a.x - c.x) : null;
  }

  private travel(item: Placed, path: Spot[], duration: number, sound: 'wave' | 'wind'): void {
    item.held = true;
    item.el.hidden = false;
    item.el.classList.remove('is-aside');
    item.el.style.translate = '';
    const h = item.shown ? item.h : this.size();
    const w = Math.round(h * item.aspect);
    item.el.style.width = `${w}px`;
    item.el.style.height = `${h}px`;
    this.audio.play(sound, { volume: 0.3, gap: 3000 });
    this.moving += 1;
    const frames = path.map((p) => ({
      transform: `translate3d(${p.x - w / 2}px, ${p.y - h}px, 0)`,
    }));
    if (item.shown) frames.push({ transform: `translate3d(${item.x}px, ${item.y}px, 0)` });
    this.animate(item.el, frames, { duration, easing: 'ease-in-out' }, () => {
      this.moving -= 1;
      item.held = false;
      if (item.shown) item.el.style.transform = `translate3d(${item.x}px, ${item.y}px, 0)`;
      else item.el.hidden = true;
    });
  }

  /** A new model: the Catbus runs the whole width of the page along the x axis, sign set. */
  model(name: string): void {
    if (this.destroyed) return;
    const plot = this.bounds;
    this.notes.say(this.notes.catbusNote(name));
    this.audio.play('wind', { volume: 0.35, gap: 2000 });
    if (this.reduced) return;
    const node = el('ghibli-cast-catbus', 'catbus', this.layer);
    img('catbus', node);
    const sign = document.createElement('span');
    sign.className = 'ghibli-cast-sign';
    sign.textContent = name;
    node.append(sign);
    const h = this.small ? 48 : 72;
    const w = Math.round(h * (420 / 185));
    node.style.height = `${h}px`;
    node.style.width = `${w}px`;
    node.hidden = true;
    this.moving += 1;
    // The new model's chart draws first; then the bus takes a lane where all of it, legs and
    // sign included, is on screen for the whole run.
    this.later(() => this.catbusRun(node, w, h, plot), 650);
  }

  /** The lane: the x axis as its road, else the plot's top edge, else the window's foot. */
  private catbusLane(h: number, stale: PlotBounds | null): number {
    // Read the chart where it is now: the model picker may have scrolled it since the last
    // measure, so the stored plot box can be stale. Keep the stored insets from the svg's top.
    const svgBox = this.svg?.isConnected ? this.svg.getBoundingClientRect() : null;
    const last = this.bounds ?? stale;
    const at = this.svgTop;
    let plot: { top: number; bottom: number } | null = null;
    if (svgBox && last && at !== null)
      plot = { top: svgBox.top + last.top - at, bottom: svgBox.top + last.bottom - at };
    else if (svgBox) plot = { top: svgBox.top + 12, bottom: svgBox.bottom - 36 };
    const header = document.querySelector('header')?.getBoundingClientRect().bottom ?? 64;
    const ceiling = Math.max(0, header) + 6;
    const floor = window.innerHeight - 8;
    const fits = (y: number) => y >= ceiling && y + h <= floor;
    if (plot) {
      // The still hides the bus's legs behind a hedge; on the axis the cut edge sits on the
      // road line, so it reads as running along the axis rather than as clipped.
      const axis = plot.bottom - h + 1;
      if (fits(axis)) return axis;
      const top = plot.top + 4;
      if (fits(top)) return top;
    }
    return floor - h;
  }

  private catbusRun(node: HTMLDivElement, w: number, h: number, stale: PlotBounds | null): void {
    if (this.destroyed) return;
    const y = this.catbusLane(h, stale);
    node.hidden = false;
    const stop = this.svg?.querySelector('.x-axis .tick')?.getBoundingClientRect();
    const platform = Math.max(
      8,
      Math.min(window.innerWidth - w - 8, (stop?.left ?? window.innerWidth * 0.25) - w / 2),
    );
    this.later(() => this.audio.play('chime', { volume: 0.22 }), 1800);
    this.animate(
      node,
      [
        { transform: `translate3d(${window.innerWidth + 10}px, ${y}px, 0) scaleX(1)` },
        { transform: `translate3d(${platform}px, ${y}px, 0)`, offset: 0.42 },
        { transform: `translate3d(${platform}px, ${y}px, 0)`, offset: 0.73 },
        { transform: `translate3d(${-w - 10}px, ${y}px, 0) scaleX(1)` },
      ],
      { duration: 4200, easing: 'cubic-bezier(.3,.1,.7,.9)' },
      () => {
        node.remove();
        this.moving -= 1;
      },
    );
  }

  /** Export: the kodama chorus rises along the plot floor, then the cast settles again. */
  exported(): void {
    const plot = this.bounds;
    if (!plot) return;
    this.audio.play('kodama-rattle', { volume: 0.35 });
    const count = this.small ? 6 : 12;
    for (let i = 0; i < count; i += 1) {
      const head = document.createElement('div');
      head.className = 'ghibli-cast ghibli-cast-head';
      head.setAttribute('aria-hidden', 'true');
      img(['kodama-1', 'kodama-2', 'kodama-3'][i % 3], head);
      const size = this.small ? 22 : 30;
      head.style.width = `${size}px`;
      head.style.height = `${size}px`;
      const x = plot.left + ((i + 0.5) / count) * (plot.right - plot.left) - size / 2;
      head.style.transform = `translate3d(${x}px, ${plot.bottom + 2}px, 0)`;
      this.layer.append(head);
      if (!this.reduced)
        this.animate(
          head,
          [
            { translate: '0 0', opacity: 0 },
            { translate: `0 -${size}px`, opacity: 1, offset: 0.2 },
            { translate: `0 -${size}px`, opacity: 1, offset: 0.8 },
            { translate: '0 0', opacity: 0 },
          ],
          { duration: 3200, delay: i * 60, fill: 'both' },
        );
      this.later(() => head.remove(), 3600);
    }
  }

  // ---- entrance -----------------------------------------------------------------------

  /** No chart on this page: the page-wide entrance instead of the landing one. */
  enterPage(): void {
    if (this.entered || this.destroyed) return;
    this.entered = true;
    this.entrance(false);
  }

  /**
   * The theme arrives: on a chart route Totoro flies in on his umbrella and lands on the highest
   * point; on other pages he crosses the whole page under the umbrella.
   */
  entrance(onChart = true): void {
    const node = document.createElement('div');
    node.className = 'ghibli-cast ghibli-cast-entrance';
    node.dataset.chartCast = 'totoro-flight';
    node.setAttribute('aria-hidden', 'true');
    img('totoro-umbrella', node);
    const h = this.small ? 90 : 150;
    const w = Math.round(h * (360 / 347));
    node.style.width = `${w}px`;
    node.style.height = `${h}px`;
    const play = () => this.audio.play('wind', { volume: 0.4, gap: 1000 });
    if (this.audio.unlocked) play();
    else {
      // Sound follows the first gesture, if it comes while he is still in the air.
      const until = performance.now() + 5000;
      const once = () => {
        if (performance.now() < until) this.later(play, 60);
      };
      document.addEventListener('pointerdown', once, { once: true, capture: true });
      this.later(() => document.removeEventListener('pointerdown', once, true), 5200);
    }
    const resting = this.cast.get('totoro');
    if (this.reduced) {
      node.remove();
      return;
    }
    this.layer.append(node);
    const vw = window.innerWidth;
    const vh = window.innerHeight;
    const notice = document
      .querySelector('[data-testid="unofficial-domain-notice"]')
      ?.getBoundingClientRect();
    const flightY = (fraction: number) =>
      Math.max(
        vh * fraction,
        notice && notice.height && notice.top < vh && notice.bottom > 0
          ? notice.bottom + w * 0.12 + 8
          : 0,
      );
    if (onChart && resting?.shown) {
      resting.held = true;
      resting.el.hidden = true;
      const end = `translate3d(${resting.x}px, ${resting.y}px, 0) scale(${resting.w / w})`;
      reservePassage(node, w, h, [
        [-w, flightY(0.08), 1],
        [vw * 0.45, flightY(0.02), 1],
        [resting.x, resting.y, resting.w / w],
      ]);
      this.animate(
        node,
        [
          { transform: `translate3d(${-w}px, ${flightY(0.08)}px, 0) rotate(-8deg) scale(1)` },
          {
            transform: `translate3d(${vw * 0.45}px, ${flightY(0.02)}px, 0) rotate(4deg) scale(1)`,
            offset: 0.55,
          },
          { transform: end },
        ],
        { duration: 3200, easing: 'ease-in-out', fill: 'forwards' },
        () => {
          guestRoutes.delete(node);
          node.remove();
          resting.held = false;
          if (resting.shown) {
            resting.el.hidden = false;
            resting.el.style.transform = `translate3d(${resting.x}px, ${resting.y}px, 0)`;
            featuredSeat.onArrival?.();
          }
        },
      );
      return;
    }
    reservePassage(node, w, h, [
      [-w, flightY(0.3), 1],
      [vw * 0.35, flightY(0.06), 1],
      [vw * 0.7, flightY(0.14), 1],
      [vw + 20, flightY(0.02), 1],
    ]);
    this.animate(
      node,
      [
        { transform: `translate3d(${-w}px, ${flightY(0.3)}px, 0) rotate(-10deg)` },
        {
          transform: `translate3d(${vw * 0.35}px, ${flightY(0.06)}px, 0) rotate(2deg)`,
          offset: 0.45,
        },
        {
          transform: `translate3d(${vw * 0.7}px, ${flightY(0.14)}px, 0) rotate(-4deg)`,
          offset: 0.75,
        },
        { transform: `translate3d(${vw + 20}px, ${flightY(0.02)}px, 0) rotate(6deg)` },
      ],
      { duration: 4800, easing: 'ease-in-out' },
      () => {
        guestRoutes.delete(node);
        node.remove();
      },
    );
  }

  destroy(): void {
    guestRoutes.clear();
    this.parade.destroy();
    for (const node of document.querySelectorAll('.ghibli-night-set')) node.remove();
    this.destroyed = true;
    window.clearTimeout(this.trailing);
    window.clearTimeout(this.pointerFrame);
    for (const id of this.timers) window.clearTimeout(id);
    this.timers.clear();
    for (const animation of this.animations) animation.cancel();
    this.animations.clear();
    for (const node of this.layer.querySelectorAll('.ghibli-cast')) node.remove();
    this.cast.clear();
  }
}
