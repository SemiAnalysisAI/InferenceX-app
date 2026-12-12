import { getHardwareConfig } from '@/lib/catalog/constants';
import { METRIC_REGISTRY, type MetricKey } from '@/components/inference/metric-registry';

import { foodDataUri } from './orange-chicken-art';
import { peiPeiPlainSvg } from './orange-chicken-cast-art';
import type { KitchenRun } from './orange-chicken-order-board';
import { calmEnabled } from './orange-chicken-store';
import { serviceArt } from './orange-chicken-service-art';
import { finishEntrance } from './orange-chicken-moments';

type Beat = 'glaze' | 'family' | 'fortune' | 'samples' | 'price' | 'gap' | 'tasteoff' | 'portion';
export interface PlotOrder {
  beat: Beat;
  run: KitchenRun;
  from?: KitchenRun;
  caption: string;
  photo?: { id: string; src: string };
  window?: { id: string; items: { id: string; src: string }[]; badge: string; share?: number };
}
export const dishName = (r: KitchenRun) => {
  if (!r.hw) return '';
  const { label, suffix } = getHardwareConfig(r.hwKey || r.hw, r.model);
  return [label, suffix].filter(Boolean).join(' ');
};
export const chitName = (r: KitchenRun) => {
  if (!r.hw) return '';
  const { label, suffix } = getHardwareConfig(r.hwKey || r.hw, r.model);
  const engines = suffix?.replace(/^\((?<inner>.*)\)$/u, '$<inner>').replaceAll(', ', ' · ');
  return [label, [engines, r.precision?.toUpperCase()].filter(Boolean).join(' · ')]
    .filter(Boolean)
    .join(' ');
};
const key = (r: KitchenRun) =>
  [
    r.date,
    r.hwKey || r.hw,
    r.precision,
    r.framework,
    r.model,
    r.isl,
    r.osl,
    r.conc,
    r.tput_per_gpu,
  ].join('|');
const glyph = {
  glaze: 'chicken',
  family: 'dumpling',
  fortune: 'cookie',
  samples: 'chicken',
  price: 'cookie',
  gap: 'cookie',
  tasteoff: 'dumpling',
  portion: 'box',
} as const;
const clamp = (v: number, hi: number) => Math.max(5, Math.min(hi - 5, v));
const hits = (a: DOMRect, b: DOMRect) =>
  a.left < b.right + 3 && a.right > b.left - 3 && a.top < b.bottom + 3 && a.bottom > b.top - 3;
const candidateEdges = (lo: number, hi: number, ...values: number[]) => [
  ...new Set([lo, hi, ...values].map((v) => Math.max(lo, Math.min(hi, v)))),
];
const plate = (name: string, src: string) => {
  const image = new Image();
  image.alt = '';
  image.dataset.dish = name;
  image.src = src;
  return image;
};
/** Coordinate space is the stock SVG's parent. Nothing here owns input or contributes to layout. */
export class PlotKitchen {
  private static showing?: PlotKitchen;
  private readonly host: HTMLElement;
  private readonly root = document.createElement('div');
  private readonly actor = document.createElement('i');
  private readonly prop = document.createElement('img');
  private readonly plates = document.createElement('b');
  private readonly label = document.createElement('span');
  private readonly title = document.createElement('strong');
  private readonly line = document.createElement('span');
  private readonly dock = document.createElement('div');
  private monitor = 0;
  private coords = new Map<string, { x: number; y: number }>();
  private scope?: string;
  private projection?: string;
  private queue: number[] = [];
  private active?: PlotOrder;
  currentWindow?: (id: string) => PlotOrder | undefined;
  private servedAt = 0;
  revision = 0;
  private panel?: HTMLElement;
  private tip?: HTMLElement;
  private tipPosition = '';
  private placedScroll = 0;
  private receiptSeat?: { x: number; y: number; w: number; h: number };
  private hoverTip() {
    if (this.panel || this.active?.beat !== 'glaze' || !this.active.photo) return;
    if (!this.tip?.isConnected || !this.tip.offsetWidth)
      this.tip = [...document.querySelectorAll<HTMLElement>('[data-chart-tooltip]')].find(
        (e) => e.offsetWidth > 0 && e.getClientRects().length > 0,
      );
    if (this.tip?.offsetWidth && getComputedStyle(this.tip).visibility !== 'hidden')
      return this.tip.getBoundingClientRect();
  }
  private displaced = new Map<HTMLElement, number>();
  private readonly phone = window.matchMedia('(max-width: 640px)');
  /** The pinned panel leaving (unmounted, or hidden with its frame) ends the service.
   * A size report arrives in the frame the panel goes, so nothing polls for it. */
  private readonly gone = new ResizeObserver(() => {
    if (this.panel && (!this.panel.isConnected || this.panel.getClientRects().length === 0))
      this.retire();
  });
  /** The cast keeps walking under a served course, so the slip is checked against it
   * each frame, but only while a course is on the plot. `place()` starts this. */
  private readonly watch = () => {
    this.monitor = 0;
    if (!this.active || this.root.hidden) return;
    const tip = this.hoverTip();
    const tipPosition = tip ? `${tip.x},${tip.y},${tip.width},${tip.height}` : '';
    const scrolled = this.placedScroll !== window.scrollY;
    if (this.tipPosition !== tipPosition || scrolled) {
      this.tipPosition = tipPosition;
      this.placedScroll = window.scrollY;
      const header = document.querySelector('.vt-site-header')?.getBoundingClientRect().bottom ?? 0;
      const occupied = [this.label, ...this.plates.querySelectorAll('img')].map((node) =>
        node.getBoundingClientRect(),
      );
      if (
        (scrolled && this.phone.matches && !this.active.photo && !this.active.window) ||
        occupied.some(
          (r) =>
            r.width &&
            r.height &&
            (r.top < header ||
              r.bottom > innerHeight ||
              (tip &&
                r.left < tip.right + 4 &&
                r.right > tip.left - 4 &&
                r.top < tip.bottom + 4 &&
                r.bottom > tip.top - 4)),
        )
      )
        this.place();
    }
    this.clearPhoneSlot(this.label.getBoundingClientRect());
    this.follow();
  };
  private follow() {
    if (!this.monitor && this.active && !this.root.hidden)
      this.monitor = requestAnimationFrame(this.watch);
  }
  private clearPhoneSlot(label?: DOMRect) {
    if (!label) {
      for (const el of this.displaced.keys()) el.style.removeProperty('translate');
      this.displaced.clear();
      return;
    }
    const actors = this.host
      .closest("[data-slot='card']")
      ?.querySelectorAll<HTMLElement>('.ocx-cast, .ocx-bag, .ocx-slip, .ocx-counter-art');
    // Read every actor first, then move them: one layout per frame, not one per actor.
    const moves: [HTMLElement, number][] = [];
    for (const el of actors ?? []) {
      const r = el.getBoundingClientRect(),
        was = this.displaced.get(el) ?? 0,
        top = r.top - was;
      const over =
        r.width &&
        r.height &&
        r.left < label.right + 8 &&
        r.right > label.left - 8 &&
        top < label.bottom + 8 &&
        top + r.height > label.top - 8;
      const next = over ? Math.ceil(label.bottom + 10 - top) : 0;
      if (next !== was) moves.push([el, next]);
    }
    for (const [el, next] of moves) {
      if (next) {
        el.style.translate = `0 ${next}px`;
        this.displaced.set(el, next);
      } else {
        el.style.removeProperty('translate');
        this.displaced.delete(el);
      }
    }
  }
  constructor(svg: SVGSVGElement) {
    this.host = svg.parentElement!;
    this.root.className = 'oc-plot-kitchen no-export';
    this.root.setAttribute('aria-hidden', 'true');
    this.actor.innerHTML = peiPeiPlainSvg;
    this.prop.alt = '';
    this.label.append(this.title, this.line);
    this.plates.className = 'oc-service-plates';
    this.root.append(this.actor, this.prop, this.plates, this.label);
    this.root.hidden = true;
    this.host.append(this.root);
    this.dock.className = 'oc-caption-dock no-export';
    this.dock.hidden = true;
  }
  positions(
    points: { run: KitchenRun; x: number; y: number }[],
    scope?: string,
    projection?: string,
  ) {
    if (scope !== undefined) {
      // A metric window and the serving line each own a live recomputation.
      // Other courses, including delayed pin courses, belong only to their
      // original viewport and selected measurements.
      if (
        this.scope !== undefined &&
        this.active &&
        (scope !== this.scope ||
          (projection !== this.projection && this.active.beat !== 'price')) &&
        !this.active.window &&
        !this.photoId?.startsWith('line-')
      )
        this.retire();
      this.scope = scope;
      this.projection = projection;
    }
    const host = this.host.getBoundingClientRect();
    const activeKey = this.active && key(this.active.run);
    const previous = activeKey && this.coords.get(activeKey);
    this.coords = new Map(
      points.map((p) => [key(p.run), { x: p.x - host.left, y: p.y - host.top }]),
    );
    const next = activeKey && this.coords.get(activeKey);
    if (!previous || !next || previous.x !== next.x || previous.y !== next.y) this.place();
  }
  get serving() {
    return this.active?.beat;
  }
  get photoId() {
    return this.active?.photo?.id;
  }
  get windowId() {
    return this.active?.window?.id;
  }
  get remainingLineDwell() {
    const id = this.photoId;
    if (!id?.startsWith('line-')) return 0;
    const dwell = id === 'line-portion' ? 5200 : 2400;
    return Math.max(0, dwell - (performance.now() - this.servedAt));
  }
  /** Stock can finish joining or moving points after the control has changed.
   * Keep an already displayed metric receipt on the final measured point,
   * without restarting its timer, replacing its photo or replaying the sound. */
  updateMetricWindow(order: PlotOrder) {
    const active = this.active;
    if (
      !order.window ||
      active?.window?.id !== order.window.id ||
      (active.caption === order.caption && key(active.run) === key(order.run))
    )
      return;
    this.plates.dataset.badge = order.window.badge;
    this.plates.style.setProperty('--oc-share', `${100 * (order.window.share ?? 0)}%`);
    this.updateReceipt(order);
  }
  /** Read the actual axis when present. For a secondary measurement on a different
   * chart, use the very same localized stock registry entry that draws that axis. */
  metricTitle(metricKey: MetricKey) {
    const metric = METRIC_REGISTRY[metricKey];
    const expected = document.documentElement.lang.startsWith('zh') ? metric.labelZh : metric.label;
    return (
      [...document.querySelectorAll('.y-axis-label')]
        .find((axis) => axis.textContent?.trim() === expected)
        ?.textContent?.trim() ?? expected
    );
  }
  /** Keep the current slip, expiry and sound when native hover or filtering changes the visible data. */
  updateReceipt(order: PlotOrder) {
    if (!this.active || this.active.beat !== order.beat) return;
    if (this.active.caption === order.caption && key(this.active.run) === key(order.run)) return;
    Object.assign(this.active, order);
    this.title.textContent = dishName(order.run);
    this.line.textContent = order.caption;
    this.place();
  }
  private place() {
    const order = this.active;
    if (!order) return;
    this.placedScroll = window.scrollY;
    const p = this.coords.get(key(order.run));
    const w = this.host.clientWidth,
      h = this.host.clientHeight;
    if (!p || p.x < 0 || p.x > w || p.y < 0 || p.y > h) {
      this.root.hidden = true;
      this.dock.hidden = true;
      return;
    }
    this.root.hidden = false;
    this.follow();
    this.root.style.left = `${p.x}px`;
    this.root.style.top = `${p.y}px`;
    const width = Math.min(224, w - 14);
    this.label.style.width = `${width}px`;
    const height = this.label.offsetHeight;
    // Include both animated bounds, not just their destination: during a
    // toothpick handoff Pei Pei can be several dishes away from the new order.
    const start = order.from && this.coords.get(key(order.from));
    if (start && ['gap', 'tasteoff', 'portion'].includes(order.beat)) {
      this.root.style.setProperty(
        '--oc-match-distance',
        `${Math.hypot(start.y - p.y, start.x - p.x)}px`,
      );
      this.root.style.setProperty(
        '--oc-match-angle',
        `${Math.atan2(start.y - p.y, start.x - p.x)}rad`,
      );
    }
    const sx = start?.x ?? p.x - 18,
      sy = start?.y ?? p.y - 12;
    // Reserve the whole swept rectangle before starting the compositor animation.
    // A requestAnimationFrame following the sprite trails it by a rendered frame.
    const right = Math.max(sx, p.x) + 42,
      left = Math.min(sx, p.x) - 34 - width;
    const above = Math.min(sy, p.y) - 63 - height,
      below = Math.max(sy, p.y) + 23;
    const host = this.host.getBoundingClientRect();
    const rects = [{ l: left + width, r: right, t: above + height, b: below }];
    const plates = [...this.plates.children] as HTMLImageElement[];
    const phone = this.phone.matches;
    const xAxis = this.host.querySelector('.x-axis .domain')?.getBoundingClientRect();
    const yDomain = this.host.querySelector('.y-axis .domain')?.getBoundingClientRect();
    const header = document.querySelector('.vt-site-header');
    const headerBottom = Math.max(0, header?.getBoundingClientRect().bottom ?? 0);
    // The stock sticky navigation paints over the plot as it scrolls. Do not
    // seat either the photo or its receipt in that covered strip. A chart
    // entirely off screen still uses its own coordinates until revealed.
    const yAxis = yDomain && {
      top:
        yDomain.bottom - headerBottom >= height + 96
          ? Math.max(yDomain.top, headerBottom + 4)
          : yDomain.top,
      bottom: yDomain.bottom,
    };
    if (phone && yAxis && xAxis) {
      // Use the largest uninterrupted band of plot paper. Native notices can
      // be taller than a line in Chinese; read their final SVG geometry.
      const bands = [
        ...this.host.querySelectorAll('.known-issue-annotation, .overflow-continuation-label'),
      ]
        .map((node) => node.getBoundingClientRect())
        .filter((r) => r.width && r.height && r.right > xAxis.left && r.left < xAxis.right)
        .sort((a, b) => a.top - b.top);
      let bandTop = yAxis.top;
      let best = { top: bandTop, bottom: bandTop };
      for (const r of bands) {
        if (r.bottom <= bandTop || r.top >= yAxis.bottom) continue;
        if (r.top - 4 - bandTop > best.bottom - best.top)
          best = { top: bandTop, bottom: r.top - 4 };
        bandTop = Math.max(bandTop, r.bottom + 4);
      }
      if (yAxis.bottom - bandTop > best.bottom - best.top)
        best = { top: bandTop, bottom: yAxis.bottom };
      if (best.bottom - best.top >= height + 80) Object.assign(yAxis, best);
    }
    const hoverTip = this.hoverTip();
    if (order.window && xAxis && yAxis) {
      const edge = xAxis.left - host.left + 5,
        top = yAxis.top - host.top + 5;
      const ww = Math.min(296, xAxis.width - 10);
      this.label.style.width = `${ww}px`;
      this.label.style.left = `${edge - p.x}px`;
      this.label.style.top = `${top - p.y}px`;
      let rackY =
        order.window.id === 'door'
          ? yAxis.bottom - host.top - 85
          : top + this.label.offsetHeight + 7;
      if (order.window.id === 'door') {
        if (p.y + 16 >= rackY - this.label.offsetHeight - 6 && p.y - 16 <= rackY + 76)
          rackY = top + this.label.offsetHeight + 7;
        this.label.style.top = `${rackY - this.label.offsetHeight - 6 - p.y}px`;
      }
      const rowW = Math.min(xAxis.width - 10, Math.max(125, plates.length * 86));
      this.plates.style.setProperty('--oc-window-width', `${rowW}px`);
      this.plates.style.left = `${Math.max(edge, Math.min(xAxis.right - host.left - rowW - 5, p.x - rowW / 2)) - p.x}px`;
      this.plates.style.top = `${rackY - p.y}px`;
      if (phone && yDomain) {
        const stock = [
          ...this.host.querySelectorAll('.known-issue-annotation, .overflow-continuation-label'),
        ]
          .map((n) => n.getBoundingClientRect())
          .filter((r) => r.width && r.height);
        if (hoverTip) stock.push(hoverTip);
        const paper = this.label.getBoundingClientRect(),
          rack = this.plates.getBoundingClientRect();
        if (stock.some((r) => hits(paper, r) || hits(rack, r))) {
          const seats = (item: DOMRect, fences: DOMRect[]) => {
            const l = xAxis.left + 2,
              r = xAxis.right - item.width - 2;
            const t =
              Math.max(
                yDomain.top,
                headerBottom < yDomain.bottom - item.height - 4 ? headerBottom : yDomain.top,
              ) + 2;
            const seatBottom = yDomain.bottom - item.height - 2;
            if (r < l || seatBottom < t) return [];
            return candidateEdges(
              l,
              r,
              item.left,
              ...fences.flatMap((z) => [z.left - item.width - 4, z.right + 4]),
            )
              .flatMap((x) =>
                candidateEdges(
                  t,
                  seatBottom,
                  item.top,
                  ...fences.flatMap((z) => [z.top - item.height - 4, z.bottom + 4]),
                ).map((y) => new DOMRect(x, y, item.width, item.height)),
              )
              .filter((q) => fences.every((z) => !hits(q, z)))
              .sort(
                (a, b) =>
                  Math.hypot(a.x - item.x, a.y - item.y) - Math.hypot(b.x - item.x, b.y - item.y),
              );
          };
          for (const receipt of seats(paper, stock)) {
            const tray = seats(rack, [...stock, receipt])[0];
            if (!tray) continue;
            this.label.style.left = `${receipt.x - host.left - p.x}px`;
            this.label.style.top = `${receipt.y - host.top - p.y}px`;
            this.plates.style.left = `${tray.x - host.left - p.x}px`;
            this.plates.style.top = `${tray.y - host.top - p.y}px`;
            break;
          }
        }
      }
      this.dock.hidden = true;
      return;
    }
    this.plates.style.removeProperty('left');
    this.plates.style.removeProperty('top');
    if (plates.length > 0) {
      const x = xAxis;
      const y = yAxis;
      if (x && y)
        plates.forEach((img, n) => {
          const point = n && start ? start : p;
          const size = img.offsetWidth;
          let px = Math.max(
            x.left - host.left + 2,
            Math.min(x.right - host.left - size - 2, point.x + (n > 1 ? 7 : n ? -size : 7)),
          );
          const ih = img.offsetHeight;
          let py = Math.max(
            y.top - host.top + (phone ? height + 12 : 2),
            Math.min(y.bottom - host.top - ih - 2, point.y + (n > 1 ? 60 : n ? 5 : -ih - 1)),
          );
          if (order.beat === 'glaze' && order.photo && !this.panel) {
            const tip = hoverTip;
            if (tip) {
              const l = x.left - host.left + 2,
                r = x.right - host.left - size - 2,
                t = y.top - host.top + 2,
                bottom = y.bottom - host.top - ih - 2;
              const seats = [
                [px, py],
                [tip.left - host.left - size - 6, py],
                [tip.right - host.left + 6, py],
                [px, tip.top - host.top - ih - 6],
                [px, tip.bottom - host.top + 6],
              ]
                .map(([a, c]) => [Math.max(l, Math.min(r, a!)), Math.max(t, Math.min(bottom, c!))])
                .filter(
                  ([a, c]) =>
                    a! + host.left + size <= tip.left ||
                    a! + host.left >= tip.right ||
                    c! + host.top + ih <= tip.top ||
                    c! + host.top >= tip.bottom,
                )
                .sort(
                  (a, b) => Math.hypot(a[0]! - px, a[1]! - py) - Math.hypot(b[0]! - px, b[1]! - py),
                );
              if (seats[0]) {
                px = seats[0][0]!;
                py = seats[0][1]!;
              }
            }
          }
          if (order.beat === 'tasteoff' && !phone && n > 0) {
            const seats = rects.slice(-n);
            const clear = (a: number, b: number) =>
              seats.every((r) => a >= r.r || a + size <= r.l || b >= r.b || b + ih <= r.t);
            if (!clear(px, py)) {
              let best = Infinity;
              const desiredX = px,
                desiredY = py;
              for (let a = x.left - host.left + 2; a + size <= x.right - host.left - 2; a += 8)
                for (let b = y.top - host.top + 2; b + ih <= y.bottom - host.top - 2; b += 8) {
                  const d = (a - desiredX) ** 2 + (b - desiredY) ** 2;
                  if (d < best && clear(a, b)) {
                    best = d;
                    px = a;
                    py = b;
                  }
                }
            }
          }
          if (order.beat === 'tasteoff' && phone) {
            const total = plates.reduce((v, el) => v + el.offsetWidth, 0) + (plates.length - 1) * 6;
            px =
              (x.left + x.right - total) / 2 -
              host.left +
              plates.slice(0, n).reduce((v, el) => v + el.offsetWidth + 6, 0);
            py = Math.min(
              y.bottom - host.top - Math.max(...plates.map((el) => el.offsetHeight)) - 2,
              y.top - host.top + height + 12,
            );
          }
          img.style.left = `${px - p.x}px`;
          img.style.top = `${py - p.y}px`;
          if (n === 0 && order.beat === 'glaze' && order.photo) {
            const dx = px + size / 2 - p.x,
              dy = py + ih / 2 - p.y;
            this.root.style.setProperty('--oc-dish-leader', `${Math.hypot(dx, dy)}px`);
            this.root.style.setProperty('--oc-dish-angle', `${Math.atan2(dy, dx)}rad`);
          }
          rects.push({ l: px - 4, r: px + size + 4, t: py - 4, b: py + ih + 4 });
        });
    }
    const add = (node: Element, pad: number) => {
      if (node.matches('.ll-text')) {
        // The stock line-label solver keeps many unused label nodes in the
        // SVG at opacity zero. Their boxes are not visible obstacles.
        for (let g = node.parentElement; g && g !== this.host; g = g.parentElement)
          if (g.style.opacity === '0' && Number(getComputedStyle(g).opacity) === 0) return;
      }
      const r = node.getBoundingClientRect();
      if (r.width && r.height)
        rects.push({
          l: r.left - host.left - pad,
          r: r.right - host.left + pad,
          t: r.top - host.top - pad,
          b: r.bottom - host.top + pad,
        });
    };
    if (hoverTip && this.tip) add(this.tip, 6);
    if (header) add(header, 4);
    this.host
      .querySelectorAll(':scope > svg text, [data-testid="chart-instructions"]')
      .forEach((e) => add(e, 4));
    // Walking cast members yield to the paper in clearPhoneSlot. Their current
    // frame must not move an already seated receipt during a stock redraw.
    const fixedObstacles = rects.length;
    this.host
      .closest("[data-slot='card']")
      ?.querySelectorAll('.ocx-cast, .ocx-bag, .ocx-slip')
      .forEach((e) => add(e, 16));
    // Rectangle edges give every candidate lane, including gaps too narrow
    // for a grid search. Prefer the candidate nearest the sprite's own side.
    const xs = [
      ...new Set([
        right,
        left,
        clamp(p.x - width / 2, w - width),
        5,
        w - width - 5,
        ...rects.flatMap((r) => [r.l - width - 1, r.r + 1]),
      ]),
    ].filter((v) => v >= 5 && v + width <= w - 4);
    const ys = [
      ...new Set([
        clamp(p.y - height / 2, h - height),
        below,
        above,
        5,
        h - height - 5,
        ...rects.flatMap((r) => [r.t - height - 1, r.b + 1]),
      ]),
    ].filter((v) => v >= 4 && v + height <= h - 4);
    let x = 5,
      y = 5,
      score = Infinity;
    // A glaze receipt can sit by a neighbouring measured order. Prefer a
    // nearby seat on the chart, but never trade off text or cast clearance.
    // Unlike a native tooltip this paper is transparent to pointer input.
    const consider = (a: number, b: number, adjacent: boolean) => {
      if (a < 5 || b < 4 || a + width > w - 4 || b + height > h - 4) return;
      const distance =
        Math.abs(a + width / 2 - p.x) +
        Math.abs(b + height / 2 - p.y) * 1.2 -
        (adjacent ? w + h : 0);
      if (
        distance >= score ||
        rects.some((r) => a < r.r && a + width > r.l && b < r.b && b + height > r.t)
      )
        return;
      x = a;
      y = b;
      score = distance;
    };
    if (order.beat === 'glaze')
      for (const q of this.coords.values()) {
        if (q === p) continue;
        for (const dx of [8, width / 2, width - 8])
          for (const dy of [8, height / 2, height - 8]) consider(q.x - dx, q.y - dy, true);
      }
    for (const a of xs) for (const b of ys) consider(a, b, false);
    if (!phone && order.beat === 'tasteoff' && xAxis && yAxis) {
      let best = Infinity;
      const labels = [...this.host.querySelectorAll('.ll-text')]
        .filter((n) => {
          for (let e: Element | null = n; e && e !== this.host; e = e.parentElement)
            if (Number(getComputedStyle(e).opacity) < 0.1) return false;
          return true;
        })
        .map((e) => e.getBoundingClientRect());
      const obstacles = [...labels, ...plates.map((image) => image.getBoundingClientRect())];
      for (let b = yAxis.top - host.top + 6; b + height < yAxis.bottom - host.top - 4; b += 12)
        for (let a = xAxis.left - host.left + 5; a + width < xAxis.right - host.left - 3; a += 12) {
          if (
            obstacles.some(
              (r) =>
                a + host.left < r.right + 8 &&
                a + host.left + width > r.left - 8 &&
                b + host.top < r.bottom + 8 &&
                b + host.top + height > r.top - 8,
            )
          )
            continue;
          const d = Math.abs(a + width / 2 - p.x) + 1.4 * Math.abs(b + height / 2 - p.y);
          if (d < best) {
            best = d;
            x = a;
            y = b;
            score = d;
          }
        }
    }
    if (phone && xAxis && yAxis) {
      // Keep the paper and every digit on the chart. The narrow plot cannot
      // also avoid all native tick text: the paper is pointer-transparent.
      const l = xAxis.left - host.left + 2,
        r = xAxis.right - host.left - width - 2;
      x = Math.max(l, (l + r) / 2);
      y = yAxis.top - host.top + 2;
      score = 0;
    }
    const seat = this.receiptSeat;
    if (
      !phone &&
      seat &&
      seat.w === w &&
      seat.h === h &&
      seat.x >= 5 &&
      seat.x + width <= w - 4 &&
      seat.y >= 4 &&
      seat.y + height <= h - 4 &&
      !rects
        .slice(0, fixedObstacles)
        .some((r) => seat.x < r.r && seat.x + width > r.l && seat.y < r.b && seat.y + height > r.t)
    ) {
      x = seat.x;
      y = seat.y;
      score = 0;
    }
    // The native tooltip may appear after the slip. Seat the photo and the
    // full-width paper together in the visible plot, without moving that tooltip.
    if (hoverTip && xAxis && yAxis && plates.length === 1) {
      const image = plates[0]!;
      const iw = image.offsetWidth,
        ih = image.offsetHeight;
      const l = Math.max(0, xAxis.left) - host.left + 2;
      const r = Math.min(innerWidth, xAxis.right) - host.left - 2;
      const t = Math.max(headerBottom, yAxis.top) - host.top + 2;
      const b = Math.min(innerHeight, yAxis.bottom) - host.top - 2;
      const tl = hoverTip.left - host.left,
        tr = hoverTip.right - host.left;
      const tt = hoverTip.top - host.top,
        tb = hoverTip.bottom - host.top;
      const clear = (a: number, c: number, sw: number, sh: number) =>
        a + sw <= tl - 5 || a >= tr + 5 || c + sh <= tt - 5 || c >= tb + 5;
      const px = p.x + parseFloat(image.style.left),
        py = p.y + parseFloat(image.style.top);
      let best = Infinity;
      let choice: [number, number, number, number] | undefined;
      if (r - l >= Math.max(width, iw) && b - t >= Math.max(height, ih))
        for (const a of candidateEdges(l, r - iw, px, tl - iw - 6, tr + 6))
          for (const c of candidateEdges(t, b - ih, py, tt - ih - 6, tb + 6)) {
            if (!clear(a, c, iw, ih)) continue;
            for (const u of candidateEdges(
              l,
              r - width,
              x,
              a,
              a + iw + 6,
              a - width - 6,
              tl - width - 6,
              tr + 6,
            ))
              for (const v of candidateEdges(
                Math.min(t, Math.max(2, headerBottom + 4 - host.top)),
                b - height,
                t,
                y,
                c,
                c + ih + 6,
                c - height - 6,
                tt - height - 6,
                tb + 6,
              )) {
                if (
                  !clear(u, v, width, height) ||
                  (u < a + iw + 4 && u + width > a - 4 && v < c + ih + 4 && v + height > c - 4)
                )
                  continue;
                // Prefer grid space. If the native box divides a short plot,
                // use its visible top margin for the paper, never the photo.
                const cost =
                  (v < t ? 10000 : 0) +
                  Math.abs(a - px) +
                  Math.abs(c - py) +
                  Math.abs(u - x) +
                  Math.abs(v - y);
                if (cost >= best) continue;
                best = cost;
                choice = [a - p.x, c - p.y, u - p.x, v - p.y];
              }
          }
      if (choice) {
        const [a, c, u, v] = choice;
        image.style.left = `${a}px`;
        image.style.top = `${c}px`;
        this.label.style.left = `${u}px`;
        this.label.style.top = `${v}px`;
        if (!phone) this.receiptSeat = { x: u + p.x, y: v + p.y, w, h };
        const dx = a + iw / 2;
        const dy = c + ih / 2;
        this.root.style.setProperty('--oc-dish-leader', `${Math.hypot(dx, dy)}px`);
        this.root.style.setProperty('--oc-dish-angle', `${Math.atan2(dy, dx)}rad`);
        this.dock.hidden = true;
        return;
      }
    }
    this.dock.hidden = score !== Infinity;
    if (score === Infinity) {
      const road = this.host.parentElement?.querySelector('.ocx-road-host') ?? this.host;
      if (this.dock.previousElementSibling !== road) road.after(this.dock);
      const r = this.dock.getBoundingClientRect();
      x = clamp(p.x - width / 2, w - width);
      y = r.top - host.top + 6;
      for (const obstacle of rects.toSorted((a, b) => a.t - b.t)) {
        if (x < obstacle.r && x + width > obstacle.l && y < obstacle.b && y + height > obstacle.t)
          y = obstacle.b + 1;
      }
      this.dock.style.height = `${Math.ceil(y - (r.top - host.top) + height + 6)}px`;
    }
    this.label.style.left = `${x - p.x}px`;
    this.label.style.top = `${y - p.y}px`;
    this.receiptSeat = !phone && Number.isFinite(score) ? { x, y, w, h } : undefined;
    if (order.photo?.id === 'line-nachos' && xAxis && yAxis && plates[0]) {
      const notices = [
        ...this.host.querySelectorAll('.known-issue-annotation, .overflow-continuation-label'),
      ]
        .map((node) => node.getBoundingClientRect())
        .filter((r) => r.width > 0 && r.height > 0);
      const fences = [...notices];
      for (const label of this.host.querySelectorAll('.ll-text')) {
        if (label.checkVisibility({ opacityProperty: true, visibilityProperty: true }))
          fences.push(label.getBoundingClientRect());
      }
      if (hoverTip) fences.push(hoverTip);
      const avoid = (item: HTMLElement, keepTop: boolean) => {
        const current = item.getBoundingClientRect();
        if (!fences.some((f) => hits(current, f))) return current;
        const clearX = candidateEdges(
          xAxis.left + 2,
          xAxis.right - current.width - 2,
          current.x,
          ...fences.flatMap((f) => [f.left - current.width - 4, f.right + 4]),
        );
        const clearY = keepTop
          ? [current.y]
          : candidateEdges(
              yAxis.top + 2,
              yAxis.bottom - current.height - 2,
              current.y,
              ...fences.flatMap((f) => [f.top - current.height - 4, f.bottom + 4]),
            );
        let distance = Infinity,
          best = current;
        for (const u of clearX)
          for (const v of clearY) {
            const d = (u - current.x) ** 2 + (v - current.y) ** 2;
            if (d >= distance) continue;
            const candidate = new DOMRect(u, v, current.width, current.height);
            if (fences.some((f) => hits(candidate, f))) continue;
            distance = d;
            best = candidate;
          }
        if (best !== current) {
          item.style.left = `${best.x - host.left - p.x}px`;
          item.style.top = `${best.y - host.top - p.y}px`;
        }
        return best;
      };
      const paper = avoid(this.label, phone && notices.length === 0);
      fences.push(paper);
      const photo = avoid(plates[0], false);
      const dx = photo.x + photo.width / 2 - host.left - p.x;
      const dy = photo.y + photo.height / 2 - host.top - p.y;
      this.root.style.setProperty('--oc-dish-leader', `${Math.hypot(dx, dy)}px`);
      this.root.style.setProperty('--oc-dish-angle', `${Math.atan2(dy, dx)}rad`);
      if (!phone) this.receiptSeat = { x: paper.x - host.left, y: paper.y - host.top, w, h };
    }
    this.root.style.setProperty('--oc-pick-x', `${start ? start.x - p.x : -18}px`);
    this.root.style.setProperty('--oc-pick-y', `${start ? start.y - p.y : -12}px`);
    if (phone && order.beat === 'samples' && xAxis && yDomain) {
      // The sample has a second, animated Pei Pei beside the toothpick photo.
      // Reserve both ends of its flight, not just the photo's resting box.
      const dx = sx - p.x,
        dy = sy - p.y;
      const flight = new DOMRect(
        host.left + p.x + Math.min(dx, 0) - 24,
        host.top + p.y + Math.min(dy, 0) - 48,
        Math.abs(dx) + 54,
        Math.abs(dy) + 58,
      );
      const notices = [
        ...this.host.querySelectorAll('.known-issue-annotation, .overflow-continuation-label'),
      ].map((node) => node.getBoundingClientRect());
      let move = '';
      if (notices.some((r) => hits(flight, r))) {
        const fences = [
          ...notices,
          this.label.getBoundingClientRect(),
          ...plates.map((img) => img.getBoundingClientRect()),
        ];
        const flightXs = candidateEdges(
          xAxis.left + 1,
          xAxis.right - flight.width - 1,
          flight.x,
          ...fences.flatMap((r) => [r.left - flight.width - 4, r.right + 4]),
        );
        const flightYs = candidateEdges(
          yDomain.top + 1,
          yDomain.bottom - flight.height - 1,
          flight.y,
          ...fences.flatMap((r) => [r.top - flight.height - 4, r.bottom + 4]),
        );
        const flightSeat = flightXs
          .flatMap((a) => flightYs.map((b) => new DOMRect(a, b, flight.width, flight.height)))
          .filter((s) => fences.every((r) => !hits(s, r)))
          .sort(
            (a, b) =>
              Math.hypot(a.x - flight.x, a.y - flight.y) -
              Math.hypot(b.x - flight.x, b.y - flight.y),
          )[0];
        if (flightSeat) move = `${flightSeat.x - flight.x}px ${flightSeat.y - flight.y}px`;
      }
      this.actor.style.translate = move;
      this.prop.style.translate = move;
    }
  }
  retire() {
    this.clearPhoneSlot();
    this.revision++;
    this.queue.forEach(window.clearTimeout);
    this.queue = [];
    this.active = undefined;
    this.panel = undefined;
    this.gone.disconnect();
    this.root.hidden = true;
    this.dock.hidden = true;
  }
  serve(orders: PlotOrder[], panel?: HTMLElement, pinCourses: PlotOrder[] = []) {
    this.revision++;
    finishEntrance();
    // The pin's menu course gets a full beat before the existing three-course
    // tasting. A later visitor action cancels the outstanding service timers.
    const first = orders[0];
    const delay =
      this.active?.photo &&
      first?.beat === 'glaze' &&
      !first.photo &&
      !first.window &&
      (key(this.active.run) === key(first.run) ||
        (this.active.from && key(this.active.from) === key(first.run)))
        ? 2800
        : 0;
    if (PlotKitchen.showing !== this) PlotKitchen.showing?.retire();
    PlotKitchen.showing = this;
    this.panel = panel;
    this.gone.disconnect();
    if (panel) this.gone.observe(panel);
    this.queue.forEach(window.clearTimeout);
    this.queue = [];
    const schedule = orders.map((order, i) => ({ order, at: delay + i * 2800 }));
    pinCourses.forEach((order, i) =>
      schedule.push({ order, at: i === 0 ? 1400 : delay + 2800 * (orders.length + i - 1) }),
    );
    schedule.forEach(({ order: requested, at }) => {
      const perform = () => {
        const order =
          requested.window && this.currentWindow
            ? this.currentWindow(requested.window.id)
            : requested;
        if (!order) return;
        this.actor.style.removeProperty('translate');
        this.prop.style.removeProperty('translate');
        this.active = order;
        this.receiptSeat = undefined;
        this.servedAt = performance.now();
        this.root.dataset.scene = order.window ? 'window' : order.photo ? 'menu' : order.beat;
        this.root.dataset.window = order.window?.id ?? '';
        this.plates.dataset.badge = order.window?.badge ?? '';
        this.plates.style.setProperty('--oc-share', `${100 * (order.window?.share ?? 0)}%`);
        this.prop.src = foodDataUri(glyph[order.beat]);
        const pair =
          order.beat === 'tasteoff'
            ? [plate('orange-chicken', serviceArt.chicken), plate('beijing-beef', serviceArt.beef)]
            : order.beat === 'gap' || order.beat === 'fortune'
              ? [plate('fortune-cookie', serviceArt.cookie)]
              : order.beat === 'portion'
                ? [plate('portion-pail', foodDataUri('box'))]
                : order.beat === 'family'
                  ? [plate('family-bowls', serviceArt.family)]
                  : order.beat === 'samples'
                    ? [plate('sample-toothpick', serviceArt.sample)]
                    : order.beat === 'price'
                      ? [plate('price-ticket', serviceArt.receipt)]
                      : [plate('chef-andy', serviceArt.chef)];
        this.plates.replaceChildren(
          ...(order.window
            ? order.window.items.map((item) => plate(item.id, item.src))
            : order.photo
              ? [plate(order.photo.id, order.photo.src)]
              : pair),
          ...(order.beat === 'tasteoff'
            ? [plate('chopsticks-wrapper', '/decorative/orange-chicken/oc-chopsticks-wrapper.webp')]
            : []),
          ...(panel && order.photo
            ? [plate('panda-pin', '/decorative/orange-chicken/oc-panda-express-logo.svg')]
            : []),
        );
        this.title.textContent = dishName(order.run);
        this.line.textContent = order.caption;
        this.place();
        this.queue.push(
          window.setTimeout(() => {
            if (this.active !== order) return;
            this.active = undefined;
            this.clearPhoneSlot();
            this.root.hidden = true;
            this.dock.hidden = true;
          }, 7000),
        );
        if (!calmEnabled()) {
          this.actor.animate(
            [
              { transform: 'translate(var(--oc-pick-x),var(--oc-pick-y)) rotate(-12deg)' },
              { transform: 'translate(0,0) rotate(0deg)' },
            ],
            { duration: 600, easing: 'ease-out' },
          );
          const moves = {
            glaze: ['translate(0,-16px) rotate(-30deg)', 'translate(4px,2px) rotate(8deg)', 'none'],
            family: ['translate(-14px,6px)', 'translate(7px,-5px)', 'none'],
            fortune: ['scale(.7) rotate(-16deg)', 'scale(1.3) rotate(18deg)', 'none'],
            samples: [
              'translate(var(--oc-pick-x),var(--oc-pick-y))',
              'translate(0,-7px) rotate(-25deg)',
              'none',
            ],
            price: ['translateY(-10px) scaleY(.15)', 'translateY(3px) scaleY(1.15)', 'none'],
            gap: ['rotate(-30deg)', 'rotate(26deg) scale(1.18)', 'none'],
            tasteoff: [
              'translate(var(--oc-pick-x),var(--oc-pick-y)) rotate(-20deg)',
              'translate(0,0) rotate(16deg)',
              'none',
            ],
            portion: ['scale(.65)', 'translateY(-7px) scale(1.45)', 'none'],
          };
          this.prop.animate(
            moves[order.beat].map((transform) => ({ transform })),
            { duration: 880, easing: 'ease-out' },
          );
        }
      };
      if (at > 0) this.queue.push(window.setTimeout(perform, at));
      else perform();
    });
  }
  reveal() {
    const bounds = this.host.getBoundingClientRect();
    const header = document.querySelector('header')?.getBoundingClientRect().bottom ?? 0;
    if (bounds.bottom > Math.max(0, header) && bounds.top < innerHeight) return;
    // At touch widths the native legend sits directly below the chart. Keep
    // it below the pointer after a deliberate reveal; otherwise a compatibility
    // mouse hover can dim eight checked series before the meal has been read.
    const target = Math.max(
      header + 8,
      this.phone.matches ? innerHeight - bounds.height - 6 : (innerHeight - bounds.height) / 2,
    );
    window.scrollBy({ top: bounds.top - target, behavior: 'instant' });
    this.place();
  }
  dispose() {
    this.clearPhoneSlot();
    if (PlotKitchen.showing === this) PlotKitchen.showing = undefined;
    cancelAnimationFrame(this.monitor);
    this.active = undefined;
    this.gone.disconnect();
    this.dock.remove();
    this.queue.forEach(window.clearTimeout);
    this.root.remove();
  }
}
