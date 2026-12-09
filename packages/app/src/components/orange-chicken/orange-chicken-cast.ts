import { readStockGoals, type StockGoals } from '@/components/effects/chart-goals';
import { metricCostTier } from '@/components/inference/metric-registry';
import { chartMetric, stockUnit } from './orange-chicken-units';
/**
 * The chart cast: the Panda Express kitchen lives on the plot and reads the data.
 *
 * At rest, with nobody pressing anything (each one pointer-transparent, each with data-chart-cast):
 * - Pei Pei walks the leading frontier line (by the stock chart's goals) in both directions with
 *   her serving spoon. She owns the reset: back to the full menu she hops and re-walks the line.
 *   Steam rises from the leading dish.
 * - The wok chef cooks on a measured point. Hover a dish and he tosses every dish of that series
 *   (they hop and flip in their places). He owns hover.
 * - The fortune cookie lands on real orders. A new model or metric cracks it and its slip names the
 *   leader when the chart has goals. It owns the model / metric change.
 * - The drive-thru car waits on the x-axis. A pinned point (click) gets a paper bag handed up to it. It owns pin.
 * - The queue ("line out the door") waits on the x-axis under the densest x region: its length is
 *   the share of points in that region. A zoom re-forms the line. It owns zoom.
 * - The orange chicken pile grows with the y value of the hovered point or current plated order. An empty
 *   filter sells it out. It owns the empty state.
 * On a legend toggle the tongs come down on the series (scooped off the plate, or served back); that
 * is the legend's owner. Export is the Panda Cares bell (a page moment, see orange-chicken-moments).
 *
 * Positions come from the chart itself (scatterPoints, the axis domains, the roofline paths), read
 * again only when the chart, its legend or the page layout changes, never per frame or on a timer.
 * Reduced motion keeps the still poses on their anchors. Everything takes pointer input never.
 */
import { foodDataUri } from './orange-chicken-art';
import { serviceArt } from './orange-chicken-service-art';
import {
  bagSvg,
  carSvg,
  customersSvg,
  peiPeiSvg,
  tongsSvg,
  wokSvg,
} from './orange-chicken-cast-art';
import { playOcSfx, playWindowCue, type OcSfx } from './orange-chicken-audio';
import { calmEnabled } from './orange-chicken-store';
import { KitchenCounter, type OrderPoint } from './orange-chicken-counter';
import { ServingLine } from './orange-chicken-line';

const CHART_SVG = "[data-testid='d3-chart-svg']";
const CHART_SELECTOR = `main ${CHART_SVG}`;
/** Theme nodes the chart decorator puts inside the chart and its legend. They are never a chart change. */
const OWN_MARKS = '.oc-marker, .oc-bar-weave, .oc-defs, .oc-shape-key';
/** A chart arriving or leaving anywhere on the page (route change, lazy chart, export clone). */
const hasChart = (nodes: NodeList) =>
  [...nodes].some(
    (node) => node instanceof Element && (node.matches(CHART_SVG) || node.querySelector(CHART_SVG)),
  );

type StageHooks = ChartCastHooks & { play: typeof playOcSfx; rescan: () => void };

type Name = 'pei pei' | 'wok' | 'fortune cookie' | 'drive-thru' | 'customers' | 'orange chicken';

import { OrderBoard, type KitchenRun } from './orange-chicken-order-board';
import { TastingCounter } from './orange-chicken-tasting';
import { chitName, PlotKitchen } from './orange-chicken-plot-kitchen';
import { leadingLineIndex, leadingRun, LeaderWatch } from './orange-chicken-chart-facts';
import { stampPinnedOrder } from './orange-chicken-memes';
import { HouseSpecials } from './orange-chicken-specials';
import { DishCounter } from './orange-chicken-dish-counter';
import { seriesLesson } from './orange-chicken-fortune';
interface Pt extends OrderPoint {
  run: KitchenRun;
  x: number;
  y: number;
  color: string;
  interactive: boolean;
}
interface Rect {
  l: number;
  t: number;
  r: number;
  b: number;
}
interface Actor {
  name: Name;
  el: HTMLDivElement;
  inner: HTMLDivElement;
  w: number;
  h: number;
  /** Card-relative top-left. */
  x: number;
  y: number;
  placed: boolean;
}

export interface ChartCastHooks {
  locale: () => 'en' | 'zh';
  /** A line for the caption lane (one voice at a time). */
  say?: (en: string, zh: string) => void;
  /** The main chart's leader changed, under the same goals, to the series named. */
  leader?: (name: string) => void;
}

const TEXT = {
  fortune: [
    {
      en: '{leader} leads this order. Wok on.',
      zh: '{leader} 领跑这一单。炒锅开火。',
    },
    {
      en: 'Fortune: the best dish is {leader}. No best, only better.',
      zh: '签语：这一单最好的是 {leader}。没有最好，只有更好。',
    },
    {
      en: 'Your lucky number is {n} points on the plate.',
      zh: '你的幸运数字是盘上的 {n} 个点。',
    },
  ],
  reset: { en: 'Back to the full menu.', zh: '回到完整菜单。' },
  empty: { en: 'Sold out. Try another order.', zh: '售罄了，换一单试试。' },
  scoop: { en: 'Scooped off the plate.', zh: '已从盘中夹走。' },
  serve: { en: 'Served back.', zh: '已放回盘中。' },
  pin: { en: 'Bag for the pinned order.', zh: '为选定的订单递上纸袋。' },
};

function reduced() {
  return calmEnabled() || window.matchMedia('(prefers-reduced-motion: reduce)').matches;
}

function plotRect(svg: SVGSVGElement): Rect | null {
  const x = svg.querySelector('.x-axis .domain')?.getBoundingClientRect();
  const y = svg.querySelector('.y-axis .domain')?.getBoundingClientRect();
  if (x && y && x.width > 40 && y.height > 40)
    return { l: x.left, r: x.right, t: y.top, b: y.bottom };
  const s = svg.getBoundingClientRect();
  if (s.width < 80 || s.height < 60) return null;
  return { l: s.left + 50, r: s.right - 10, t: s.top + 10, b: s.bottom - 40 };
}

function readPoints(
  svg: SVGSVGElement,
  includeDimmed = false,
  near?: { x: number; y: number },
): Pt[] {
  const layer = svg.querySelector<
    SVGElement & {
      scatterPoints?: () => {
        key: string;
        datum?: KitchenRun;
        clientX: number;
        clientY: number;
        color: string;
        opacity: number;
        interactive: boolean;
      }[];
    }
  >('.canvas-point-layer');
  const list = layer?.scatterPoints?.() ?? [];
  return list
    .filter(
      (p) =>
        (includeDimmed ? p.opacity > 0 : p.opacity > 0.5) &&
        (!near ||
          (p.interactive &&
            Math.abs(p.clientX - near.x) < 13 &&
            Math.abs(p.clientY - near.y) < 13)),
    )
    .map((p) => ({
      x: p.clientX,
      run: p.datum ?? {},
      y: p.clientY,
      color: p.color,
      interactive: p.interactive,
      key: p.key,
      name: chitName(p.datum ?? {}),
      hw: p.datum?.hw ?? '',
      value: typeof p.datum?.y === 'number' && Number.isFinite(p.datum.y) ? p.datum.y : undefined,
      rate:
        typeof p.datum?.tput_per_gpu === 'number' && Number.isFinite(p.datum.tput_per_gpu)
          ? p.datum.tput_per_gpu
          : undefined,
    }));
}

/**
 * The leading frontier: the roofline path that reaches furthest toward the better y inside the
 * plot, sampled in client pixels. Without goals it is only a walkway, the longest drawn line.
 */
function frontier(
  svg: SVGSVGElement,
  count: number,
  plot: { l: number; t: number; r: number; b: number },
  goals: StockGoals | null,
): { x: number; y: number }[] {
  const lines: { x: number; y: number }[][] = [];
  for (const path of svg.querySelectorAll<SVGPathElement>('path.roofline-path')) {
    if (!path.getAttribute('d')?.trim()) continue;
    const box = path.getBoundingClientRect();
    if (box.width < 2 || Number(getComputedStyle(path).opacity) === 0) continue;
    const matrix = path.getScreenCTM();
    if (!matrix) continue;
    const length = path.getTotalLength();
    if (!Number.isFinite(length) || length <= 0) continue;
    const line: { x: number; y: number }[] = [];
    for (let i = 0; i <= count * 3; i++) {
      const p = path.getPointAtLength((length * i) / (count * 3));
      const q = new DOMPoint(p.x, p.y).matrixTransform(matrix);
      if (q.x > plot.l + 4 && q.x < plot.r - 4 && q.y > plot.t + 4 && q.y < plot.b - 4)
        line.push({ x: q.x, y: q.y });
    }
    if (line.length >= 3) lines.push(line);
  }
  const best = lines[leadingLineIndex(lines, goals)] ?? [];
  const every = Math.max(1, Math.floor(best.length / count));
  return best.filter((_, i) => i % every === 0).slice(0, count + 1);
}

const at = (x: number, y: number) => `translate(${Math.round(x)}px, ${Math.round(y)}px)`;

export interface ChartCast {
  (): void;
  /** The chart was exported. */
  exported: () => void;
  /** The chart showed its empty state. */
  emptied: () => void;
}

export function mountChartCast(
  hooks: ChartCastHooks & {
    play?: typeof playOcSfx;
    moment?: (name: 'bell' | 'soldout') => void;
  },
): ChartCast {
  let lastSound = 0;
  const play = (name: OcSfx, options?: { rate?: number }) => {
    const now = performance.now();
    if (now - lastSound < 600) return;
    lastSound = now;
    (hooks.play ?? playOcSfx)(name, options);
  };
  const stages = new Map<SVGSVGElement, Stage>();
  const firstStage = () =>
    [...stages.values()].find((stage) => stage.main && stage.svg.isConnected);
  const line = new ServingLine(
    hooks.locale() === 'zh',
    () => firstStage()?.kitchen,
    (wholeSelection) => {
      const stage = firstStage();
      if (!stage) return [];
      const box = plotRect(stage.svg);
      if (!box) return [];
      // A quick-filter maximum is over the selected plotted runs. A touch
      // scroll can temporarily emphasize one legend entry without filtering.
      const checked = wholeSelection
        ? new Set(
            [
              ...stage.card.querySelectorAll<HTMLInputElement>('input[id^="checkbox-"]:checked'),
            ].map((input) => input.id.slice(9)),
          )
        : undefined;
      const points = readPoints(stage.svg, wholeSelection).filter(
        (p) =>
          (checked
            ? checked.has(p.run.hwKey ?? '') || checked.has(`${p.run.date}_${p.run.hwKey}`)
            : p.interactive) &&
          p.x >= box.l - 0.5 &&
          p.x <= box.r + 0.5 &&
          p.y >= box.t - 0.5 &&
          p.y <= box.b + 0.5,
      );
      stage.kitchen.positions(points);
      return points.map((p) => p.run);
    },
    () => firstStage()?.svg.querySelector('.x-axis-label')?.textContent ?? '',
    () => {
      for (const stage of stages.values()) stage.retireReceipt();
    },
  );
  let disposed = false;

  let scanTimer = 0;
  /** Coalesces chart, legend and layout changes into one read of every chart a moment later. */
  const queueScan = () => {
    if (disposed || scanTimer) return;
    scanTimer = window.setTimeout(() => {
      scanTimer = 0;
      scan();
    }, 120);
  };
  const scan = () => {
    if (disposed || document.hidden) return;
    const svgs = [...document.querySelectorAll<SVGSVGElement>(CHART_SELECTOR)].filter(
      (svg) => !svg.closest('[id$="-export"]'),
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
        stage = new Stage(svg, card, index === 0, { ...hooks, play, rescan: queueScan });
        stages.set(svg, stage);
      }
      stage.tick();
    });
    line.refresh();
  };
  const pageObserver = new MutationObserver((records) => {
    if (records.some((r) => hasChart(r.addedNodes) || hasChart(r.removedNodes))) queueScan();
  });
  pageObserver.observe(document.body, { childList: true, subtree: true });
  // Dark mode and Calm change the poses and the walk.
  const rootObserver = new MutationObserver(() => {
    for (const stage of stages.values()) stage.sig = '';
    queueScan();
  });
  rootObserver.observe(document.documentElement, {
    attributes: true,
    attributeFilter: ['class', 'data-oc-still'],
  });
  queueScan();
  const onVisible = () => {
    for (const stage of stages.values()) {
      if (document.hidden) stage.walk?.pause();
      else stage.walk?.play();
    }
    if (!document.hidden) queueScan();
  };
  document.addEventListener('visibilitychange', onVisible);
  const onResize = () => {
    for (const stage of stages.values()) stage.sig = '';
    queueScan();
  };
  window.addEventListener('resize', onResize, { passive: true });
  let scrollFrame = 0;
  const onScroll = () => {
    if (scrollFrame) return;
    scrollFrame = requestAnimationFrame(() => {
      scrollFrame = 0;
      for (const stage of stages.values()) stage.reseatDishes();
    });
  };
  window.addEventListener('scroll', onScroll, { passive: true, capture: true });

  const main = () => {
    for (const stage of stages.values()) if (stage.main) return stage;
    return null;
  };
  return Object.assign(
    () => {
      disposed = true;
      line.dispose();
      window.clearTimeout(scanTimer);
      pageObserver.disconnect();
      rootObserver.disconnect();
      document.removeEventListener('visibilitychange', onVisible);
      window.removeEventListener('resize', onResize);
      window.removeEventListener('scroll', onScroll, true);
      cancelAnimationFrame(scrollFrame);
      for (const stage of stages.values()) stage.dispose();
      stages.clear();
    },
    {
      exported: () => {
        play('bell');
        hooks.moment?.('bell');
      },
      emptied: () => {
        main()?.soldOut();
        hooks.moment?.('soldout');
      },
    },
  );
}

class Stage {
  counter: KitchenCounter;
  lastTouch = 0;
  lastTap: { x: number; y: number; at: number } | null = null;
  previousModel = '';
  walk: Animation | null = null;
  shiftAt = 0;
  stationIndex = 0;
  private lineKeys = new Set<string>();
  private get lineOrders() {
    return this.pts.filter((point) => this.lineKeys.has(point.key));
  }
  wokUntil = 0;
  pileY?: number;
  layer: HTMLDivElement;
  actors = new Map<Name, Actor>();
  timers = new Set<number>();
  restoringWindow = false;
  private nativeResetSerial = 0;
  private pinSerial = 0;
  private legendSerial = 0;
  private pendingHover = 0;
  private yieldToNativeReset = false;
  private precisionJoin?: MutationObserver;
  private shiftTimer = 0;
  private readonly leaders = new LeaderWatch<Pt>();
  /**
   * The chart, its legend, its title and its price table are all the cast reads. D3 publishes new
   * geometry in a DOM mutation checkpoint before paint, so the sold-out stage reconciles at once.
   * Any other change waits for the next coalesced page scan.
   */
  chartObserver = new MutationObserver((records) => {
    if (!records.some((record) => this.reads(record))) return;
    if (this.actors.get('pei pei')?.el.dataset.windowSign) this.tick();
    else this.hooks.rescan();
  });
  private resized = new ResizeObserver(() => {
    this.sig = '';
    this.hooks.rescan();
  });
  private reads(record: MutationRecord) {
    const target = record.target instanceof Element ? record.target : record.target.parentElement;
    if (!target || target.closest(OWN_MARKS)) return false;
    if (this.svg.contains(target)) return true;
    return target.closest('[data-testid="chart-legend"], [data-export-table], h2, h3') !== null;
  }
  private onPriceEdit = () => this.hooks.rescan();
  sig = '';
  dataSig = '';
  posSig = '';
  retireReceipt() {
    this.pinSerial++;
    this.kitchen.retire();
    this.card.querySelectorAll('.ocx-slip').forEach((slip) => slip.remove());
    this.specials.receipt.textContent = '';
  }
  plot: Rect | null = null;
  pts: Pt[] = [];
  leaderPt: Pt | null = null;
  goals: StockGoals | null = null;
  hoverTimer = 0;
  hoverColor = '';
  board: OrderBoard;
  tasting: TastingCounter;
  kitchen: PlotKitchen;
  specials: HouseSpecials;
  dishCounter: DishCounter;
  private hoverDish = '';
  private legendLabel: Element | null = null;
  mealId = '';
  mealSeries: KitchenRun[] = [];
  mealRental = false;
  private platedKeys: string[] = [];
  private counterArt = new Map<string, HTMLImageElement>();
  mealSplit?: [number, number];
  order(hit: Pt) {
    if (hit.key !== this.mealId) this.mealSplit = undefined;
    this.mealId = hit.key;
    this.board.show(hit.run, this.mealSeries, this.mealRental, this.mealSplit);
  }
  lastToss = 0;
  slip: HTMLDivElement | null = null;
  bag: HTMLDivElement | null = null;
  private bagOwner?: MutationObserver;
  carHome: { x: number; y: number } | null = null;
  steam: HTMLDivElement | null = null;
  busy = 0;
  svg: SVGSVGElement;
  card: HTMLElement;
  main: boolean;
  hooks: StageHooks;

  constructor(svg: SVGSVGElement, card: HTMLElement, main: boolean, hooks: StageHooks) {
    this.svg = svg;
    this.card = card;
    this.main = main;
    this.hooks = hooks;
    this.counter = new KitchenCounter(svg, hooks.locale);
    this.board = new OrderBoard(hooks.locale());
    this.kitchen = new PlotKitchen(svg);
    this.specials = new HouseSpecials(
      hooks.locale() === 'zh',
      this.kitchen,
      () => void playWindowCue(false),
      () => {
        const box = plotRect(svg);
        if (!box) return [];
        const visible = readPoints(svg, true).filter(
          (p) => p.x >= box.l - 1 && p.x <= box.r + 1 && p.y >= box.t - 1 && p.y <= box.b + 1,
        );
        this.kitchen.positions(visible);
        return visible.map((p) => p.run);
      },
    );
    const row = svg.parentElement?.parentElement?.parentElement;
    (row?.contains(this.counter.el) ? row : this.counter.el).after(this.specials.el);
    this.dishCounter = new DishCounter(
      hooks.locale() === 'zh',
      svg,
      card,
      this.kitchen,
      this.specials.el,
      (sizzle) => void playWindowCue(sizzle),
    );
    this.tasting = new TastingCounter(hooks.locale(), this.kitchen);
    this.counter.el.append(this.board.el, this.board.burners);
    this.counter.el.append(this.tasting.samples, this.tasting.ticket);
    card.dataset.ocCast = '';
    this.layer = document.createElement('div');
    this.layer.className = 'ocx-layer no-export';
    this.layer.setAttribute('aria-hidden', 'true');
    card.append(this.layer);
    this.chartObserver.observe(card, {
      subtree: true,
      childList: true,
      characterData: true,
      attributes: true,
      attributeFilter: ['d', 'transform', 'cx', 'cy', 'data-points', 'data-points-joined'],
    });
    this.resized.observe(card);
    card.addEventListener('input', this.onPriceEdit, { passive: true });
    card.addEventListener('change', this.onPriceEdit, { passive: true });
    card.addEventListener('pointermove', this.onMove, { passive: true });
    card.addEventListener('pointerleave', this.onLeave, { passive: true });
    // Stock consumes the accepted point click at its target. Capture only
    // the notification; the point receipt is served after stock paints.
    card.addEventListener('click', this.onClick, { passive: true, capture: true });
    document.addEventListener('click', this.onResetControl, { passive: true, capture: true });
  }

  later(fn: () => void, ms: number) {
    const id = window.setTimeout(() => {
      this.timers.delete(id);
      fn();
    }, ms);
    this.timers.add(id);
    return id;
  }

  dispose() {
    this.bagOwner?.disconnect();
    this.pinSerial++;
    window.clearTimeout(this.pendingHover);
    this.chartObserver.disconnect();
    this.resized.disconnect();
    this.card.removeEventListener('input', this.onPriceEdit);
    this.card.removeEventListener('change', this.onPriceEdit);
    this.precisionJoin?.disconnect();
    this.card.removeEventListener('pointermove', this.onMove);
    this.card.removeEventListener('pointerleave', this.onLeave);
    this.card.removeEventListener('click', this.onClick, { capture: true });
    document.removeEventListener('click', this.onResetControl, { capture: true });
    this.counter.el.remove();
    this.specials.el.remove();
    this.counter.roadHost.remove();
    this.counter.pinRail.remove();
    this.tasting.dispose();
    this.dishCounter.dispose();
    this.kitchen.dispose();
    delete this.card.dataset.ocPickupHw;
    for (const id of this.timers) window.clearTimeout(id);
    this.timers.clear();
    window.clearTimeout(this.hoverTimer);
    this.walk?.cancel();
    this.layer.remove();
    this.counterArt.forEach((image) => image.remove());
    delete this.card.dataset.ocCast;
  }

  get unit() {
    return this.plot && this.plot.r - this.plot.l < 520 ? 38 : 58;
  }
  get lang() {
    return this.hooks.locale();
  }
  cardRect() {
    return this.layer.getBoundingClientRect();
  }

  private notes?: { x: number; y: number; rects: DOMRect[] };
  private stockNotes() {
    if (!this.notes || this.notes.x !== window.scrollX || this.notes.y !== window.scrollY) {
      const rects =
        this.svg.clientWidth > 430
          ? []
          : [...this.svg.querySelectorAll('.known-issue-annotation, .overflow-continuation-label')]
              .map((node) => node.getBoundingClientRect())
              .filter((r) => r.width && r.height);
      this.notes = { x: window.scrollX, y: window.scrollY, rects };
    }
    return this.notes.rects;
  }
  private belowStockText(x: number, y: number, width: number, height: number) {
    for (const r of this.stockNotes()) {
      if (
        r.width &&
        r.height &&
        x < r.right + 3 &&
        x + width > r.left - 3 &&
        y < r.bottom + 3 &&
        y + height > r.top - 3
      )
        y = this.plot && r.bottom + height + 3 > this.plot.b ? r.top - height - 3 : r.bottom + 3;
    }
    return y;
  }

  private placeCounterArt(id: string, src: string, x: number, y: number) {
    const p = plotRect(this.svg);
    if (!p) return;
    let image = this.counterArt.get(id);
    if (!image) {
      image = document.createElement('img');
      image.className = 'ocx-counter-art no-export';
      image.dataset.ocCounterArt = id;
      image.alt = '';
      image.src = src;
      image.draggable = false;
      this.svg.parentElement!.append(image);
      this.counterArt.set(id, image);
    }
    const c = this.svg.parentElement!.getBoundingClientRect();
    image.hidden = false;
    const left = Math.max(p.l + 1, Math.min(p.r - 33, x - 16));
    image.style.left = `${left - c.left}px`;
    image.style.top = `${this.belowStockText(left, Math.max(p.t + 1, Math.min(p.b - 33, y - 16)), 32, 32) - c.top}px`;
  }

  private plateCounterPair() {
    const points = readPoints(this.svg);
    this.platedKeys.forEach((key, index) => {
      const point = points.find((p) => p.key === key);
      const id = `entree-${index + 1}`;
      if (point && this.platedKeys.length === 2) {
        this.placeCounterArt(id, index ? serviceArt.beef : serviceArt.chicken, point.x, point.y);
      } else {
        const art = this.counterArt.get(id);
        if (art) art.hidden = true;
      }
    });
  }

  // ------------------------------------------------------------ the tick
  tick() {
    // Stock D3 is redrawing both axes. Do not measure/rebuild the decorative
    // kitchen between its animation frames; all already-mounted art stays put.
    if (this.yieldToNativeReset) return;
    this.notes = undefined;
    const plot = plotRect(this.svg);
    if (!plot) return;
    const pts = readPoints(this.svg);
    if (pts.length === 0 && !this.svg.querySelector('.canvas-point-layer')) {
      this.board.empty();
      return;
    }
    const c = this.cardRect();
    const visible = pts.filter(
      (p) => p.x >= plot.l - 1 && p.x <= plot.r + 1 && p.y >= plot.t - 1 && p.y <= plot.b + 1,
    );
    const goals = readStockGoals();
    this.goals = goals;
    const best = leadingRun(
      visible.map((p) => p.run),
      goals,
    );
    const top = visible.find((p) => p.run === best) ?? null;
    const legend = [...this.card.querySelectorAll<HTMLElement>("[data-testid^='legend-points-']")]
      .map((e) => e.dataset.testid)
      .join(',');
    const title = this.card.querySelector('figure h2, figure h3, h2, h3')?.textContent ?? '';
    const dataSig = `${title}|${legend.split(',').sort().join(',')}`;
    const sig = [
      Math.round(plot.l - c.left),
      Math.round(plot.t - c.top),
      Math.round(plot.r - plot.l),
      Math.round(plot.b - plot.t),
      pts.length,
      document.documentElement.classList.contains('dark') ? 'd' : 'l',
      reduced() ? 'still' : 'walking',
    ].join(',');
    const posSig = pts
      .map((p) => `${Math.round(p.x - c.left)},${Math.round(p.y - c.top)}`)
      .join(';');
    const first = this.dataSig === '';
    const dataChanged = !first && dataSig !== this.dataSig;
    const moved =
      !first &&
      !dataChanged &&
      posSig !== this.posSig &&
      sig.split(',').slice(0, 4).join(',') === this.sig.split(',').slice(0, 4).join(',');
    this.dataSig = dataSig;
    this.posSig = posSig;
    this.plot = plot;
    this.pts = visible;
    this.leaderPt = top;
    // Every plotted point, dimmed or zoomed out of view included, so the chart's leader does not
    // change when the visitor hovers a legend row or zooms.
    const plotted = readPoints(this.svg, true);
    const table = plotted.filter(
      (p) => p.x >= plot.l - 1 && p.x <= plot.r + 1 && p.y >= plot.t - 1 && p.y <= plot.b + 1,
    );
    this.mealSeries = table.map((p) => p.run);
    const scoped = table
      .map((p) => ({
        row: [p.key, p.run.actualDate, p.run.date, p.run.tput_per_gpu].join(':'),
        position: `${p.run.x}:${p.run.y}`,
      }))
      .sort((a, b) => (a.row > b.row ? 1 : a.row < b.row ? -1 : 0));
    this.kitchen.positions(
      table,
      [
        location.search,
        title,
        this.svg.querySelector('.x-axis-label')?.textContent,
        this.svg.querySelector('.y-axis-label')?.textContent,
        // The counter uses all checked plotted rows, including temporarily
        // dimmed series. Hover emphasis is not a new meal or a filter commit.
        ...scoped.map((p) => p.row),
      ].join('|'),
      // A price edit can reproject the very row whose new cost is on the
      // receipt. Keep that receipt only while its chart and selected rows agree.
      scoped.map((p) => p.position).join('|'),
    );
    this.board.priceSteam(this.card, this.mealSeries);
    this.tasting.pricing(this.board.prices, this.board.tier);
    const selection = (
      document.querySelector('[data-testid="precision-multiselect"]')?.textContent?.trim() ?? ''
    ).replaceAll(/(?<digit>[0-9])(?=[A-Z])/g, '$<digit> / ');
    this.tasting.precision(
      selection,
      this.mealSeries,
      this.main ? this.card.closest('main') : null,
    );
    const metric = chartMetric();
    this.mealRental = metric !== undefined && metricCostTier(metric) === 'rental';
    this.specials.update(this.mealSeries, this.mealRental);
    this.dishCounter.update(this.mealSeries);
    const active = visible.find((p) => p.key === this.mealId) ?? top ?? visible[0];
    if (active) this.order(active);
    else this.board.empty();
    const model = document.querySelector('[data-testid="model-selector"]')?.textContent ?? '';
    if (model !== this.previousModel || dataChanged) this.leaders.reset();
    if (model !== this.previousModel) {
      this.counter.box.replaceChildren();
      this.counter.clearPins();
      this.platedKeys = [];
      for (const art of this.counterArt.values()) art.hidden = true;
      delete this.card.dataset.ocPickupHw;
      this.previousModel = model;
    }
    const lead = leadingRun(
      plotted.map((p) => p.run),
      goals,
    );
    const chartLeader = plotted.find((p) => p.run === lead);
    const before = this.leaders.update(goals, chartLeader);
    if (before && chartLeader && this.main) {
      this.counter.stampLeader(
        before,
        chartLeader,
        this.svg.querySelector('.y-axis-label')?.textContent?.trim() ?? '',
        // formatHoverValue needs the y_ config key for watt and small-energy formatting.
        goals?.yKey,
      );
      this.hooks.play('stamp');
      this.hooks.leader?.(chartLeader.name);
    }
    if (sig !== this.sig || moved || dataChanged || first) {
      this.sig = sig;
      this.anchor(first || dataChanged);
      const ticket = this.counterArt.get('queue');
      if (visible.length > 0) {
        const dense = this.densest();
        this.placeCounterArt('queue', serviceArt.illustratedReceipt, dense.x, plot.t + 22);
      } else if (ticket) ticket.hidden = true;
      this.plateCounterPair();
    } else if (!reduced() && performance.now() >= this.shiftAt && visible.length > 0) {
      this.stationIndex++;
      this.serveStations();
    }
    if (dataChanged) this.onData();
    else if (moved) this.onZoom();
  }

  // ------------------------------------------------------------ placement

  size(name: Name) {
    const u = this.unit;
    const dims: Record<Name, [number, number]> = {
      'pei pei': [0.8, 1], // width/height ratio, height in units
      wok: [1.1, 0.78],
      'fortune cookie': [1, 0.78],
      'drive-thru': [1.7, 0.72],
      customers: [2.2, 0.66],
      'orange chicken': [1, 0.82],
    };
    const [ratio, hu] = dims[name];
    const h = Math.round(u * hu * (u < 50 ? 1.05 : 1));
    return { w: Math.round(h * ratio), h };
  }

  actor(name: Name): Actor {
    let a = this.actors.get(name);
    if (!a) {
      const el = document.createElement('div');
      el.className = `ocx-cast ocx-${name.replaceAll(/[^a-z]/gu, '-')}`;
      el.dataset.chartCast = name;
      const inner = document.createElement('div');
      inner.className = 'ocx-inner';
      el.append(inner);
      this.fill(name, inner);
      this.layer.append(el);
      a = { name, el, inner, w: 0, h: 0, x: 0, y: 0, placed: false };
      this.actors.set(name, a);
    }
    const { w, h } = this.size(name);
    a.w = w;
    a.h = h;
    a.el.style.width = `${w}px`;
    a.el.style.height = `${h}px`;
    return a;
  }

  fill(name: Name, inner: HTMLElement) {
    switch (name) {
      case 'pei pei': {
        inner.innerHTML = peiPeiSvg;
        break;
      }
      case 'wok': {
        inner.innerHTML = wokSvg;
        break;
      }
      case 'fortune cookie': {
        const cookie = document.createElement('img');
        cookie.className = 'ocx-cookie';
        cookie.alt = '';
        cookie.draggable = false;
        cookie.src = foodDataUri('cookie');
        inner.replaceChildren(cookie);
        break;
      }
      case 'drive-thru': {
        inner.innerHTML = carSvg;
        break;
      }
      case 'customers': {
        inner.innerHTML = customersSvg;
        break;
      }
      case 'orange chicken': {
        const chicken = foodDataUri('chicken');
        const plate = document.createElement('div');
        plate.className = 'ocx-plate';
        const pieces = Array.from({ length: 6 }, (_, i) => {
          const image = document.createElement('img');
          image.className = 'ocx-piece';
          image.style.setProperty('--k', String(i));
          image.alt = '';
          image.draggable = false;
          image.src = chicken;
          return image;
        });
        inner.replaceChildren(plate, ...pieces);
        break;
      }
    }
  }

  put(a: Actor, x: number, y: number, ms = 0) {
    const c = this.cardRect();
    const { w, h } = this.size(a.name);
    y = this.belowStockText(x, y, w, h);
    a.x = Math.round(x - c.left);
    a.y = Math.round(y - c.top);
    a.placed = true;
    if (a.name === 'drive-thru') this.carHome = { x: a.x, y: a.y };
    a.el.style.display = '';
    a.el.style.transition =
      ms > 0 && !reduced() ? `transform ${ms}ms cubic-bezier(.3,.7,.3,1)` : 'none';
    a.el.style.transform = `translate(${a.x}px, ${a.y}px)`;
  }

  hide(a: Actor) {
    a.placed = false;
    a.el.style.display = 'none';
  }

  densest() {
    const p = this.plot!;
    const bins = 10;
    const counts = Array.from({ length: bins }, () => 0);
    const span = p.r - p.l;
    let total = 0;
    for (const q of this.pts) {
      if (q.x < p.l - 1 || q.x > p.r + 1 || q.y < p.t - 1 || q.y > p.b + 1) continue;
      total++;
      const i = Math.min(bins - 1, Math.max(0, Math.floor(((q.x - p.l) / span) * bins)));
      counts[i] = (counts[i] ?? 0) + 1;
    }
    let best = 0;
    counts.forEach((n, i) => {
      if ((counts[best] ?? 0) < n) best = i;
    });
    return {
      x: p.l + ((best + 0.5) / bins) * span,
      bin: best,
      count: counts[best] ?? 0,
      total,
      share: (counts[best] ?? 0) / Math.max(1, total),
    };
  }

  /** Attach the sprite's foot to a real order. */
  perch(a: Actor, dish: Pt, ms = 0) {
    a.el.dataset.dish = dish.key;
    this.put(a, dish.x - a.w / 2, dish.y - a.h + 5, ms);
  }

  /**
   * The plot box, the points and the pile height are kept in viewport pixels from the last tick.
   * A scroll moves the chart without a tick, so shift them by the distance the plot moved. Toss,
   * tongs and the pile then measure against the same viewport as the fresh card box.
   */
  followScroll() {
    const before = this.plot;
    const now = before && plotRect(this.svg);
    if (!before || !now) return;
    const dx = now.l - before.l,
      dy = now.t - before.t;
    if (dx === 0 && dy === 0) return;
    this.plot = now;
    for (const p of this.pts) {
      p.x += dx;
      p.y += dy;
    }
    if (this.pileY !== undefined) this.pileY += dy;
  }

  reseatDishes() {
    this.followScroll();
    if (this.yieldToNativeReset || this.pts.length === 0) return;
    const points = readPoints(this.svg);
    const origin = this.cardRect();
    for (const name of ['wok', 'fortune cookie', 'orange chicken'] as const) {
      const actor = this.actors.get(name);
      if (!actor?.placed || (name === 'wok' && performance.now() < this.wokUntil)) continue;
      const dish = points.find((p) => p.key === actor.el.dataset.dish);
      if (!dish) continue;
      const x = dish.x - actor.w / 2;
      const y = dish.y - actor.h + 5;
      if (actor.x !== Math.round(x - origin.left) || actor.y !== Math.round(y - origin.top))
        this.perch(actor, dish);
    }
  }

  serveStations(initial = false) {
    const line = this.lineOrders;
    const menu = [...(line.length > 0 ? line : this.pts)].sort((a, b) => a.x - b.x || a.y - b.y);
    if (menu.length === 0) return;
    const n = menu.length;
    const dish = (fraction: number) => menu[(Math.floor(fraction * n) + this.stationIndex) % n]!;
    const wok = this.actor('wok'),
      cookie = this.actor('fortune cookie'),
      plate = this.actor('orange chicken');
    const wokDish = dish(0.2),
      fortuneDish = dish(0.86),
      plateDish = initial && this.leaderPt ? this.leaderPt : dish(0.52);
    if (performance.now() >= this.wokUntil || !wok.placed)
      this.perch(wok, wokDish, initial ? 0 : 470);
    this.perch(cookie, fortuneDish, initial ? 0 : 560);
    this.perch(plate, plateDish, initial ? 0 : 620);
    this.pileY = plateDish.y;
    this.fillData();
    this.shiftAt = performance.now() + 3700;
    // The stations move on to other measured orders while the chart stays as it is. The tick
    // reads the points again first, since the page may have scrolled since the last read.
    window.clearTimeout(this.shiftTimer);
    this.timers.delete(this.shiftTimer);
    this.shiftTimer = this.later(() => {
      if (!reduced() && !document.hidden) this.tick();
    }, 3700);
  }

  anchor(announce: boolean) {
    const p = this.plot;
    if (!p) return;
    // Use the stroke the visitor sees, after SVG zoom and metric projection.
    // A measured dot that is off every drawn line is not a frontier station.
    const strokes = [...this.svg.querySelectorAll<SVGPathElement>('path.roofline-path')]
      .filter((path) => path.getAttribute('d') && Number(getComputedStyle(path).opacity) > 0.5)
      .flatMap((path) => {
        const matrix = path.getScreenCTM();
        return matrix
          ? [{ path, box: path.getBoundingClientRect(), inverse: matrix.inverse() }]
          : [];
      });
    // Membership survives page scrolling; client coordinates do not.
    this.lineKeys = new Set(
      this.pts
        .filter((point) =>
          strokes.some(
            ({ path, box, inverse }) =>
              point.x >= box.left - 2 &&
              point.x <= box.right + 2 &&
              point.y >= box.top - 2 &&
              point.y <= box.bottom + 2 &&
              path.isPointInStroke(new DOMPoint(point.x, point.y).matrixTransform(inverse)),
          ),
        )
        .map((point) => point.key),
    );
    const pei = this.actor('pei pei');
    delete pei.el.dataset.windowSign;
    if (this.pts.length === 0) {
      const line = frontier(this.svg, 160, p, this.goals);
      // Drop the cancelled walk too, or returning to the tab would play it over an empty plot.
      this.walk?.cancel();
      this.walk = null;
      // No points, no leading dish: the steam must not hang over the empty plot.
      this.steam?.style.setProperty('display', 'none');
      const cast = ['pei pei', 'wok', 'fortune cookie', 'orange chicken'] as const;
      if (line.length === 0) {
        if (this.restoringWindow) return;
        const road = this.counter.road.getBoundingClientRect();
        pei.el.dataset.windowSign =
          this.lang === 'zh' ? '售罄：此处没有实测点' : 'Sold out: no measured points here';
        pei.el.classList.remove('ocx-stepping');
        this.put(pei, p.l + 6, p.b - pei.h);
        cast.slice(1).forEach((name, i) => {
          const actor = this.actor(name);
          delete actor.el.dataset.dish;
          this.put(
            actor,
            road.left + (road.width - actor.w) * ((i + 1) / 4),
            innerWidth <= 640
              ? road.top + road.height * 0.4 - actor.h / 2
              : road.bottom - actor.h - 4,
          );
        });
        return;
      }
      this.restoringWindow = false;
      cast.forEach((name, i) => {
        const actor = this.actor(name),
          point = line[Math.floor((line.length - 1) * ((i + 0.5) / 4))]!;
        this.put(actor, point.x - actor.w / 2, point.y - actor.h + 5);
      });
      delete this.counter.road.dataset.empty;
      return;
    }
    this.restoringWindow = false;
    const dense = this.densest(),
      road = this.counter.road.getBoundingClientRect();
    this.counter.queue(dense.count, dense.total, dense.bin);
    for (const name of ['customers', 'drive-thru'] as const) {
      const actor = this.actor(name),
        queue = name === 'customers';
      const x = Math.max(
        road.left + 3,
        Math.min(road.right - actor.w - 3, (queue ? dense.x : p.l) - actor.w / 2),
      );
      this.put(actor, x, queue ? road.top + 3 : road.bottom - actor.h - 3, actor.placed ? 450 : 0);
    }
    this.wokUntil = 0;
    this.serveStations(true);
    this.walkFrontier(announce);
    this.placeSteam();
  }

  /** Data-bound faces: the queue length and the pile height. */
  fillData(hoverY?: number) {
    const p = this.plot;
    if (!p) return;
    const dense = this.densest();
    const customers = this.actors.get('customers');
    if (customers) {
      const n = Math.max(1, Math.min(5, Math.round(dense.share * 14)));
      customers.el.dataset.queue = String(n);
      customers.el.style.setProperty('--n', String(n));
    }
    const pile = this.actors.get('orange chicken');
    if (pile) {
      const y = hoverY ?? this.pileY ?? this.leaderPt?.y ?? p.t;
      const frac = 1 - (y - p.t) / Math.max(1, p.b - p.t);
      const n = Math.max(1, Math.min(6, Math.ceil(frac * 6)));
      pile.el.dataset.pile = String(n);
      pile.el.style.setProperty('--pile', String(n));
    }
  }

  placeSteam() {
    const lead = this.leaderPt;
    // Steam marks the leading dish. A chart without goals has none.
    if (!lead || !this.plot) {
      this.steam?.style.setProperty('display', 'none');
      return;
    }
    if (!this.steam) {
      const s = document.createElement('div');
      s.className = 'ocx-steam';
      s.innerHTML =
        '<svg viewBox="0 0 30 40" aria-hidden="true"><g fill="none" stroke="#fff6e6" stroke-width="3" stroke-linecap="round" opacity=".9"><path d="M6 36Q0 28 7 20Q13 12 6 4"/><path d="M15 38Q9 29 16 21Q22 13 15 5"/><path d="M24 36Q18 28 25 20Q31 12 24 4"/></g><g fill="none" stroke="#c8321c" stroke-width="1" opacity=".35"><path d="M6 36Q0 28 7 20Q13 12 6 4"/><path d="M15 38Q9 29 16 21Q22 13 15 5"/><path d="M24 36Q18 28 25 20Q31 12 24 4"/></g></svg>';
      this.layer.append(s);
      this.steam = s;
    }
    this.steam.style.removeProperty('display');
    const c = this.cardRect();
    const w = this.unit < 50 ? 18 : 26;
    this.steam.style.width = `${w}px`;
    this.steam.style.height = `${Math.round(w * 1.3)}px`;
    this.steam.style.transform = `translate(${Math.round(lead.x - c.left - w / 2)}px, ${Math.round(lead.y - c.top - w * 1.3 - 9)}px)`;
  }

  // ------------------------------------------------------------ Pei Pei walks the frontier
  walkFrontier(announce: boolean) {
    this.walk?.cancel();
    this.walk = null;
    const a = this.actor('pei pei'),
      lead = this.leaderPt;
    if (!this.plot || this.pts.length === 0) return;
    const restRun = leadingRun(
      this.lineOrders.map((q) => q.run),
      this.goals,
    );
    this.perch(
      a,
      this.lineOrders.find((q) => q.run === restRun) ??
        lead ??
        this.lineOrders[0] ??
        [...this.pts].sort((u, v) => u.x - v.x)[0]!,
    );
    a.el.classList.toggle('ocx-stepping', !reduced());
    if (reduced()) return;
    const c = this.cardRect();
    const line = frontier(this.svg, 36, this.plot, this.goals);
    a.el.dataset.route = line.length > 1 ? 'roofline' : 'points';
    const route = line.length > 1 ? line : [...this.pts].sort((u, v) => u.x - v.x);
    if (route.length < 2) return;
    // The walk interpolates between stations, so protecting just the resting
    // endpoints can still take Pei Pei straight through a stock annotation.
    // On a narrow plot keep the route on the interior side of that notice.
    let top = -Infinity;
    let bottom = Infinity;
    const p = this.plot;
    for (const r of this.stockNotes()) {
      if (r.right < p.l || r.left > p.r) continue;
      if (r.top - p.t < p.b - r.bottom) top = Math.max(top, r.bottom + 3);
      else bottom = Math.min(bottom, r.top - a.h - 3);
    }
    const frames = route.map((q) => ({
      transform: at(q.x - c.left - a.w / 2, Math.max(top, Math.min(bottom, q.y - a.h + 5)) - c.top),
    }));
    this.walk = a.el.animate(frames, {
      duration: Math.max(4400, Math.min(11000, (this.plot.r - this.plot.l) * 14)),
      iterations: Infinity,
      direction: 'alternate',
      easing: 'linear',
    });
    if (announce) this.hooks.play('whoosh');
  }

  // ------------------------------------------------------------ events
  onData() {
    // A new model or metric: the cookie cracks, Pei Pei walks the new frontier.
    this.crack();
    if (this.main) this.hooks.play('stamp');
  }

  crack() {
    const cookie = this.actors.get('fortune cookie');
    if (!cookie?.placed) return;
    this.slip?.remove();
    const lead = this.leaderPt;
    const n = String(this.pts.length);
    // Without the chart's goals nobody leads, so only the lucky-number slip can be printed.
    const pick = lead
      ? (TEXT.fortune[Math.floor(Math.random() * 2.99)] ?? TEXT.fortune[0]!)
      : TEXT.fortune[2]!;
    const body = pick[this.lang]
      .replaceAll('{leader}', () => lead?.name ?? '')
      .replaceAll('{n}', () => n);
    const count = `${n}${this.lang === 'zh' ? ' 个点' : ' points'}`;
    const slip = document.createElement('div');
    slip.className = 'ocx-slip';
    slip.textContent = lead
      ? `${body} · ${lead.name} · ${count}. ${seriesLesson(lead.run, this.lang === 'zh')}`
      : `${body} · ${count}`;
    // The slip opens toward the plot's middle, away from the corner the cookie sits in.
    const p = this.plot!;
    const c = this.cardRect();
    const left = cookie.x + c.left + cookie.w / 2 < (p.l + p.r) / 2;
    slip.dataset.side = left ? 'right' : 'left';
    cookie.el.append(slip);
    this.slip = slip;
    this.later(() => {
      if (this.slip !== slip) return;
      this.counter.fortune.textContent = slip.textContent;
      slip.remove();
    }, 900);
    cookie.el.classList.remove('ocx-cracking');
    void cookie.el.offsetWidth;
    cookie.el.classList.add('ocx-cracking');
  }

  hoveredPoint(x: number, y: number): Pt | null {
    // A native scroll can move the chart between cast scans. Resolve this
    // pointer against the current viewport, without scheduling another scan.
    const plot = plotRect(this.svg);
    if (!plot || x < plot.l - 13 || x > plot.r + 13 || y < plot.t - 13 || y > plot.b + 13)
      return null;
    let best: Pt | null = null;
    let d = 13;
    for (const q of readPoints(this.svg, false, { x, y })) {
      if (
        !q.interactive ||
        q.x < plot.l - 1 ||
        q.x > plot.r + 1 ||
        q.y < plot.t - 1 ||
        q.y > plot.b + 1
      )
        continue;
      const m = Math.hypot(q.x - x, q.y - y);
      if (m < d) {
        d = m;
        best = q;
      }
    }
    return best;
  }

  onMove = (event: PointerEvent) => {
    window.clearTimeout(this.pendingHover);
    if (event.pointerType === 'touch' || event.buttons) return;
    this.pendingHover = window.setTimeout(() => this.hover(event), 110);
  };
  private hover(event: PointerEvent) {
    this.followScroll();
    const label =
      event.target instanceof Element
        ? (event.target.closest('[data-testid="chart-legend"] li')?.querySelector('label') ?? null)
        : null;
    if (label !== this.legendLabel) {
      this.legendLabel = label;
      if (label) this.dishCounter.legend(label);
    }
    const hit = this.hoveredPoint(event.clientX, event.clientY);
    if (!hit) {
      this.hoverDish = '';
      if (this.hoverColor) {
        window.clearTimeout(this.hoverTimer);
        this.hoverColor = '';
        this.fillData();
      }
      return;
    }
    this.fillData(hit.y);
    if (this.hoverDish !== hit.key) {
      this.hoverDish = hit.key;
      this.dishCounter.plate(hit.run);
    }
    if (hit.key !== this.mealId) this.order(hit);
    if (hit.color === this.hoverColor) return;
    this.hoverColor = hit.color;
    window.clearTimeout(this.hoverTimer);
    this.hoverTimer = window.setTimeout(() => this.toss(hit.color, hit), 220);
  }

  onLeave = () => {
    window.clearTimeout(this.pendingHover);
    this.hoverDish = '';
    this.legendLabel = null;
    this.hoverColor = '';
    window.clearTimeout(this.hoverTimer);
    this.fillData();
  };

  /** Wok toss: every dish of the hovered series hops and flips in its place. */
  toss(color: string, from: Pt, silent = false) {
    this.followScroll();
    const now = performance.now();
    if (now - this.lastToss < 1400 || document.hidden) return;
    this.lastToss = now;
    const wok = this.actors.get('wok');
    if (wok) {
      this.perch(wok, from);
      this.wokUntil = performance.now() + 2600;
    }
    wok?.el.classList.remove('ocx-tossing');
    void wok?.el.offsetWidth;
    wok?.el.classList.add('ocx-tossing');
    this.later(() => wok?.el.classList.remove('ocx-tossing'), 950);
    const heat = Math.min(1.45, 1 + Math.log2(Math.max(1, from.run.conc ?? 1)) / 28);
    if (!silent) this.hooks.play('sizzle', { rate: heat });
    const speed = from.run.median_intvty,
      amount = from.rate;
    if (speed !== undefined && amount !== undefined) {
      const fmt = (n: number) => n.toLocaleString(this.lang, { maximumFractionDigits: 1 });
      this.counter.wokSlip.textContent =
        this.lang === 'zh'
          ? `翻锅出餐 · ${from.name} · ${fmt(speed)} ${stockUnit('user', true)} · ${fmt(amount)} ${stockUnit('throughput', true)}`
          : `Wok toss · ${from.name} · ${fmt(speed)} ${stockUnit('user')} · ${fmt(amount)} ${stockUnit('throughput')}`;
    }
    if (reduced()) return;
    const c = this.cardRect();
    const same = this.pts
      .filter((q) => q.color === color)
      .sort(
        (m, n) => Math.hypot(m.x - from.x, m.y - from.y) - Math.hypot(n.x - from.x, n.y - from.y),
      )
      .slice(0, 14);
    const chicken = foodDataUri('chicken');
    same.forEach((q, i) => {
      const g = document.createElement('img');
      g.className = 'ocx-ghost';
      g.alt = '';
      g.src = chicken;
      g.style.left = `${q.x - c.left - 9}px`;
      g.style.top = `${q.y - c.top - 9}px`;
      g.style.animationDelay = `${i * 40}ms`;
      this.layer.append(g);
      this.later(() => g.remove(), 1000 + i * 40);
    });
  }

  onClick = (event: MouseEvent) => {
    const target = event.target;
    if (!(target instanceof Element)) return;
    if (event instanceof PointerEvent && event.pointerType === 'touch' && this.svg.contains(target))
      requestAnimationFrame(() => this.later(() => this.touchTap(event), 32));
    const legend = target.closest<HTMLElement>(
      "[data-testid='chart-legend'] label[for^='checkbox-']",
    );
    if (legend) {
      this.tongs(legend);
      return;
    }
    if (this.svg.contains(target) && target.closest('.canvas-point-layer')) {
      window.clearTimeout(this.pendingHover);
      const serial = ++this.pinSerial;
      // Never mutate layout in capture before the stock canvas's click handler.
      // Serve the last accepted native selection, after its panel is mounted.
      let attempts = 0;
      const serve = () => {
        if (serial !== this.pinSerial) return;
        const panel = this.card.querySelector<HTMLElement>('[data-testid="point-details-panel"]');
        const mark = this.svg.querySelector('[data-testid="chart-pin-ring"] circle');
        if (panel && mark) {
          const box = mark.getBoundingClientRect();
          const cx = box.left + box.width / 2,
            cy = box.top + box.height / 2;
          // Read the stock selection after paint, not the nearest cached point from before a filter.
          const selected = readPoints(this.svg)
            .filter((q) => q.interactive && Math.hypot(q.x - cx, q.y - cy) < 2)
            .sort((a, b) => Math.hypot(a.x - cx, a.y - cy) - Math.hypot(b.x - cx, b.y - cy))[0];
          if (selected) this.pin(selected, panel, serial);
        } else if (++attempts < 8) this.later(serve, 16);
      };
      requestAnimationFrame(() => this.later(serve, 32));
    }
  };

  onResetControl = (event: MouseEvent) => {
    if (
      this.main &&
      event.target instanceof Element &&
      event.target.closest('[data-testid="precision-multiselect"]')
    ) {
      const control = event.target.closest('[data-testid="precision-multiselect"]')!;
      const root = this.card.closest('main');
      const read = (opening: boolean) => {
        const rect = plotRect(this.svg);
        if (!root || !rect || !control.isConnected) return;
        const label = (control.textContent?.trim() ?? '').replaceAll(
          /(?<digit>[0-9])(?=[A-Z])/g,
          '$<digit> / ',
        );
        const rows = readPoints(this.svg, true)
          .filter(
            (p) => p.x >= rect.l - 1 && p.x <= rect.r + 1 && p.y >= rect.t - 1 && p.y <= rect.b + 1,
          )
          .map((p) => p.run);
        if (opening) this.tasting.rememberPrecision(root, label, rows);
        else this.tasting.precision(label, rows, root);
      };
      this.precisionJoin?.disconnect();
      read(true);
      let queued = false;
      const join = new MutationObserver(() => {
        if (queued) return;
        queued = true;
        this.later(() => {
          queued = false;
          if (this.precisionJoin === join) read(false);
        }, 0);
      });
      this.precisionJoin = join;
      join.observe(control, { subtree: true, childList: true, characterData: true });
      join.observe(this.svg, {
        subtree: true,
        attributes: true,
        attributeFilter: ['data-points-joined'],
      });
      this.later(() => join.disconnect(), 15000);
    }
    if (
      !this.main ||
      !(event.target instanceof Element) ||
      !event.target.closest(
        "[data-testid='zoom-reset-button'], [data-testid='scatter-reset-filter']",
      )
    )
      return;
    this.resetMoment(Boolean(event.target.closest("[data-testid='zoom-reset-button']")));
  };

  // Native click already excludes cancelled touches and scroll gestures.
  touchTap = (event: PointerEvent) => {
    const now = event.timeStamp,
      previous = this.lastTap;
    this.lastTouch = now;
    this.lastTap = { at: now, x: event.clientX, y: event.clientY };
    if (
      previous &&
      now - previous.at < 360 &&
      Math.hypot(event.clientX - previous.x, event.clientY - previous.y) < 20
    ) {
      this.resetMoment(true);
      this.lastTap = null;
    }
  };

  // ------------------------------------------------------------ pin: the drive-thru hands up a bag
  pin(hit: Pt, panel: HTMLElement, serial: number) {
    const courses = this.dishCounter.pin(hit.run, panel);
    this.later(() => {
      if (panel.isConnected && serial === this.pinSerial)
        stampPinnedOrder(
          chitName(hit.run),
          (hit.run.actualDate ?? hit.run.date ?? '').slice(0, 10),
          hit.run.model ?? '',
        );
    }, 650);
    const revision = this.kitchen.revision;
    this.order(hit);
    const wok = this.actors.get('wok');
    if (wok) {
      this.perch(wok, hit);
      this.wokUntil = performance.now() + 3200;
      if (performance.now() - this.lastToss >= 1400) this.toss(hit.color, hit, true);
    }
    this.later(() => {
      if (this.pinSerial !== serial || this.kitchen.revision !== revision || !panel.isConnected)
        return;
      const rows = [...this.card.querySelectorAll('[data-testid="point-details-panel"] tr')];
      if (panel) {
        const detail =
          panel.querySelector<HTMLElement>('.overflow-y-auto, .overflow-auto') ?? panel;
        this.tasting.pin(hit.run, detail, courses);
        this.tasting.markInput(this.card, hit.hw);
        this.tasting.pricing(this.board.prices, this.board.tier);
      }
      const count = (re: RegExp) => {
        const row = rows.find((r) => re.test(r.firstElementChild?.textContent?.trim() ?? ''));
        return Number(row?.children[1]?.textContent?.trim());
      };
      const pre = count(/^(?:prefill|预填充|预填)$/i),
        dec = count(/^(?:decode|解码)$/i);
      this.mealSplit = pre > 0 && dec > 0 ? [pre, dec] : undefined;
      this.order(hit);
    }, 180);
    this.card.dataset.ocPickupHw = hit.hw;
    const pair = this.counter.pin(hit);
    if (this.platedKeys.at(-1) !== hit.key) {
      this.platedKeys = [...this.platedKeys.slice(-1), hit.key];
      this.plateCounterPair();
    }
    if (pair) this.later(() => this.hooks.play('clang'), 1800);
    const car = this.actors.get('drive-thru');
    const c = this.cardRect();
    this.bag?.remove();
    this.hooks.play('whoosh');
    const bag = document.createElement('div');
    bag.className = 'ocx-bag';
    bag.innerHTML = bagSvg;
    const w = this.unit < 50 ? 28 : 32;
    bag.style.width = `${w}px`;
    bag.style.height = `${Math.round(w * 1.2)}px`;
    // The native mobile pin can scroll to its details before handoff. Never
    // clamp a fresh pointer location against the preceding tick's viewport.
    const destination = () => {
      const axis = plotRect(this.svg);
      const current = readPoints(this.svg).find((p) => p.key === hit.key) ?? hit;
      const base = this.cardRect();
      return {
        x:
          (axis ? Math.max(axis.l + 2, Math.min(axis.r - w - 2, current.x + 10)) : current.x + 10) -
          base.left,
        y:
          (axis
            ? Math.max(axis.t + 2, Math.min(axis.b - w * 1.2 - 2, current.y - w * 1.2 - 6))
            : current.y - w * 1.2 - 6) - base.top,
      };
    };
    this.layer.append(bag);
    this.bag = bag;
    this.bagOwner?.disconnect();
    this.bagOwner = new MutationObserver(() => {
      if (panel.isConnected) return;
      this.bagOwner?.disconnect();
      bag.remove();
      if (this.bag === bag) this.bag = null;
      if (car && this.carHome) {
        // carHome is card-relative, as `put` stores it; `put` itself takes viewport coordinates.
        car.el.classList.remove('ocx-driving');
        car.x = this.carHome.x;
        car.y = this.carHome.y;
        car.el.style.transition = 'none';
        car.el.style.transform = at(car.x, car.y);
      }
    });
    this.bagOwner.observe(panel.closest('[data-slot="chart-legend-wrapper"]') ?? this.card, {
      childList: true,
      subtree: true,
    });
    const travel = (endX: number, endY: number, duration: number) => {
      const base = this.cardRect();
      const start = bag.getBoundingClientRect();
      const sx = start.left - base.left,
        sy = start.top - base.top;
      const hint = this.card
        .querySelector('[data-testid="chart-instructions"]')
        ?.getBoundingClientRect();
      const poses = [at(sx, sy)];
      if (
        hint?.width &&
        Math.max(sx, endX) + start.width >= hint.left - base.left &&
        Math.min(sx, endX) <= hint.right - base.left &&
        Math.max(sy, endY) + start.height >= hint.top - base.top &&
        Math.min(sy, endY) <= hint.bottom - base.top
      ) {
        const left = hint.left - base.left - start.width - 6,
          right = hint.right - base.left + 6;
        const side =
          right + start.width <= base.width && Math.abs(right - sx) < Math.abs(left - sx)
            ? right
            : left;
        poses.push(at(side, sy), at(side, endY));
      }
      poses.push(at(endX, endY));
      bag.getAnimations().forEach((animation) => animation.cancel());
      bag.style.transform = at(endX, endY);
      if (!reduced())
        bag.animate(
          poses.map((transform) => ({ transform })),
          { duration, easing: 'ease-in-out' },
        );
    };
    this.later(() => {
      if (this.bag !== bag) return;
      const counter = this.counter.ticket.getBoundingClientRect(),
        card = this.cardRect();
      travel(counter.right - card.left - w - 6, counter.top - card.top + 2, 440);
    }, 3120);
    if (reduced() || !car?.placed || !this.plot) {
      const end = destination();
      bag.style.transform = `translate(${end.x}px, ${end.y}px)`;
      bag.style.opacity = '1';
      return;
    }
    const home = this.carHome ?? { x: car.x, y: car.y };
    // The car drives along the axis to the point's x, then lifts the bag up the lane.
    car.el.style.transition = 'transform 900ms steps(9, jump-end)';
    car.x = Math.round(hit.x - c.left - car.w / 2);
    car.el.style.transform = `translate(${car.x}px, ${car.y}px)`;
    car.el.classList.add('ocx-driving');
    bag.style.transform = `translate(${car.x + car.w / 2}px, ${car.y}px)`;
    this.later(() => {
      if (this.bag !== bag) return;
      car.el.classList.remove('ocx-driving');
      this.hooks.play('bell');
      bag.style.transition = 'opacity 300ms';
      bag.style.opacity = '1';
      const end = destination();
      travel(end.x, end.y, 700);
    }, 950);
    this.later(() => {
      if (this.bag !== bag) return;
      car.el.style.transition = 'transform 900ms steps(9, jump-end)';
      car.x = home.x;
      car.y = home.y;
      car.el.style.transform = `translate(${car.x}px, ${car.y}px)`;
    }, 3600);
    this.hooks.say?.(TEXT.pin.en, TEXT.pin.zh);
  }

  // ------------------------------------------------------------ legend: tongs and scoop
  tongs(legend: HTMLElement) {
    const serial = ++this.legendSerial;
    this.layer.querySelectorAll('.ocx-tongs, .ocx-ghost').forEach((item) => item.remove());
    const before = new Map<string, Pt[]>();
    for (const q of this.pts) {
      const list = before.get(q.color) ?? [];
      list.push(q);
      before.set(q.color, list);
    }
    this.later(() => {
      if (serial !== this.legendSerial) return;
      // Same set as `before` (this.pts), the points inside the plot, so a series zoomed out of
      // view is never taken for one the legend served back.
      const plot = plotRect(this.svg);
      if (!plot) return;
      const now = readPoints(this.svg).filter(
        (p) => p.x >= plot.l - 1 && p.x <= plot.r + 1 && p.y >= plot.t - 1 && p.y <= plot.b + 1,
      );
      const after = new Map<string, Pt[]>();
      for (const q of now) {
        const list = after.get(q.color) ?? [];
        list.push(q);
        after.set(q.color, list);
      }
      let color = '';
      let serve = false;
      for (const k of before.keys()) if (!after.has(k)) color = k;
      if (!color)
        for (const k of after.keys())
          if (!before.has(k)) {
            color = k;
            serve = true;
          }
      if (!color) return;
      const group = (serve ? after.get(color) : before.get(color)) ?? [];
      this.runTongs(group, serve, legend);
    }, 380);
  }

  runTongs(group: Pt[], serve: boolean, legend: HTMLElement) {
    this.followScroll();
    if (group.length === 0 || !this.plot) return;
    const c = this.cardRect();
    this.hooks.play('clang');
    const w = this.unit < 50 ? 26 : 38;
    const el = document.createElement('div');
    el.className = 'ocx-cast ocx-tongs';
    el.dataset.chartCast = 'tongs';
    el.style.width = `${w}px`;
    el.style.height = `${w * 2}px`;
    const holder = document.createElement('div');
    holder.className = 'ocx-inner';
    holder.innerHTML = tongsSvg;
    el.append(holder);
    const chicken = foodDataUri('chicken');
    const lr = legend.getBoundingClientRect();
    const lx = lr.left + 8 - c.left;
    const ly = lr.top + lr.height / 2 - c.top;
    // Stage the scoop together on a serving tray, not on retired data coordinates.
    const gx = this.plot.r - c.left - w * 1.65;
    const gy = this.plot.t - c.top + w * 2 + 8;
    const tray = document.createElement('div');
    tray.className = 'ocx-scoop-tray';
    el.append(tray);
    const ghosts = group.slice(0, 10).map((_, i) => {
      const g = document.createElement('img');
      g.className = 'ocx-load';
      g.alt = '';
      g.src = chicken;
      g.dataset.onTray = '';
      g.style.transitionDelay = `${i * 30}ms`;
      tray.append(g);
      return g;
    });
    this.layer.append(el);
    el.style.transform = at(gx - w / 2, gy - w * 2 + 6);
    if (reduced()) {
      this.later(() => {
        el.remove();
        for (const g of ghosts) g.remove();
      }, 1900);
      return;
    }
    const from = serve ? at(lx, ly) : at(gx - w / 2, -w * 2);
    el.style.transform = from;
    el.style.opacity = '0';
    requestAnimationFrame(() => {
      el.style.transition = 'transform 650ms cubic-bezier(.3,.7,.3,1), opacity 200ms';
      el.style.opacity = '1';
      el.style.transform = at(gx - w / 2, gy - w * 2 + 6);
    });
    this.later(() => {
      el.classList.add('ocx-squeeze');
      for (const g of ghosts) g.classList.add(serve ? 'ocx-in' : 'ocx-lift');
      this.hooks.play(serve ? 'serve' : 'pop');
      el.style.transition = 'transform 700ms cubic-bezier(.5,0,.8,.4), opacity 300ms 500ms';
      el.style.transform = serve ? at(gx - w / 2, -w * 2) : at(lx, ly - w);
      el.style.opacity = '0';
    }, 2700);
    this.later(() => {
      el.remove();
      for (const g of ghosts) g.remove();
    }, 3700);
    const t = serve ? TEXT.serve : TEXT.scoop;
    this.hooks.say?.(t.en, t.zh);
  }

  // ------------------------------------------------------------ zoom, reset, empty
  onZoom() {
    const q = this.actors.get('customers');
    if (!q?.placed) return;
    q.el.classList.remove('ocx-shuffle');
    void q.el.offsetWidth;
    q.el.classList.add('ocx-shuffle');
    this.hooks.play('tap');
  }

  resetMoment(nativeZoom = false) {
    this.pinSerial++;
    this.kitchen.retire();
    const p = this.actors.get('pei pei');
    if (!p?.placed) return;
    if (nativeZoom) {
      this.yieldToNativeReset = true;
      const serial = ++this.nativeResetSerial;
      // Native useChartZoom owns the 750ms transition. Refresh our chart
      // decorations once after it, independently of the native tick labels.
      this.later(() => {
        if (serial !== this.nativeResetSerial) return;
        this.yieldToNativeReset = false;
        this.tick();
      }, 820);
    }
    if (p.el.dataset.windowSign) {
      this.restoringWindow = true;
      this.later(() => {
        if (!this.restoringWindow) return;
        this.restoringWindow = false;
        this.sig = '';
        this.tick();
      }, 1500);
      delete p.el.dataset.windowSign;
    }
    p.el.classList.remove('ocx-hop');
    // Never force layout or dispatch a toast during capture of a stock click.
    this.later(() => p.el.classList.add('ocx-hop'), 0);
    this.later(
      () => {
        this.hooks.play('coin');
        this.hooks.say?.(TEXT.reset.en, TEXT.reset.zh);
      },
      nativeZoom ? 820 : 0,
    );
  }

  soldOut() {
    this.board.empty();
    this.retireReceipt();
    const pile = this.actors.get('orange chicken');
    if (pile?.placed) {
      pile.el.dataset.pile = '0';
      pile.el.style.setProperty('--pile', '0');
      pile.el.classList.remove('ocx-sold');
      void pile.el.offsetWidth;
      pile.el.classList.add('ocx-sold');
    }
    this.hooks.play('error');
    this.hooks.say?.(TEXT.empty.en, TEXT.empty.zh);
  }
}
