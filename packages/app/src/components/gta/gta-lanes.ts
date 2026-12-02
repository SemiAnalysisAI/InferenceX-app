import { plotBounds } from '@/lib/d3-chart/plot-bounds';

/**
 * Where the viewport HUD may stand. The feed, the subtitled lines and the district name each
 * ask for a box of their own size and get the first spot, in their order of preference, that
 * holds no control, no legend text, no chart and no banner money. Where no spot is
 * wholly clear, the one that covers least wins (any control outweighs any heading).
 *
 * Asked when an entry arrives and when the page under a shown entry has changed; never per
 * frame.
 */

/**
 * What a HUD entry never rests on (the dock's cards included: their text is read, and only
 * the lane under them is the HUD's). A chart tooltip comes and goes with the pointer: an entry
 * under one steps aside for it (see the HUD), and keeps its spot.
 */
const HARD =
  "button, select, input, textarea, a[href], summary, label, [role='combobox'], [role='tab'], [role='switch'], [role='slider'], [role='button'], [role='checkbox'], .sidebar-legend :is(li, p, span:not(:empty)), [data-testid='d3-chart-svg'], [data-testid='gta-banner-cash'], [data-testid='chart-instructions']:not([data-dismissed]), figure figcaption, main :is(h1, h2, h3), .gta-dock-card";
const LEGEND = ".sidebar-legend, [data-testid='chart-legend']";
/** What it rather would not rest on: headings, chart titles, paragraphs and tables. */
const SOFT = 'figure figcaption, h1, h2, h3, p, .gta-dock';
const TABLES = 'table';

export type LaneStart = 'top' | 'bottom';
export interface LaneSpot {
  x: number;
  y: number;
  /** Covered area of the spot, in px²; zero when it is clear. */
  cost: number;
}
export interface LaneAsk {
  w: number;
  h: number;
  /** Left edges to try, in order. */
  xs: number[];
  /** Where each column starts its search: under the site header or at the viewport bottom. */
  from: LaneStart[];
  /** HUD nodes that do not count as obstacles (the asker itself and the HUD layer). */
  skip?: string;
  /** Other HUD boxes already on screen. */
  avoid?: DOMRect[];
  /** Boxes it rests on only when every other place is worse by far (a chart's captions, meter
   * and axis titles): a hundred times the weight of `avoid`. */
  keep?: DOMRect[];
  /** Where the entry already shows: it stays there while that is as clear as anywhere else,
   * so a shown entry does not move when something beside it changes. */
  stay?: { x: number; y: number };
  /** What resting at `stay` cost when the entry was seated there: while it costs no more, the
   * entry keeps that spot even if a clearer one has opened, so it never moves under the reader
   * for something that left. */
  stayCost?: number;
}

interface Box {
  l: number;
  t: number;
  r: number;
  b: number;
  w: number;
}

function boxes(selector: string, skip: string, vh: number): Box[] {
  const out: Box[] = [];
  for (const node of document.querySelectorAll<HTMLElement>(selector)) {
    if (node.closest(skip)) continue;
    // The whole chart svg counts, the strip above the plot too: the zoom hint lives there.
    const rect = node.getBoundingClientRect();
    // A legend row scrolled out of its panel is not on screen.
    const panel = node.parentElement?.closest(LEGEND)?.getBoundingClientRect();
    const l = Math.max(rect.left, panel?.left ?? -Infinity);
    const t = Math.max(rect.top, panel?.top ?? -Infinity);
    const r = Math.min(rect.right, panel?.right ?? Infinity);
    const b = Math.min(rect.bottom, panel?.bottom ?? Infinity);
    if (r - l < 3 || b - t < 3 || b <= 0 || t >= vh) continue;
    out.push({ l, t, r, b, w: 1000 });
  }
  return out;
}

/** Bottom of the sticky site header while it is on screen, else the top of the viewport. */
export function headerBottom(): number {
  const header = document.querySelector('header')?.getBoundingClientRect();
  return header && header.top <= 0 && header.bottom > 0 && header.bottom < 160
    ? Math.round(header.bottom)
    : 0;
}

export function findLane(ask: LaneAsk): LaneSpot {
  const vh = window.innerHeight;
  const rem = Number.parseFloat(getComputedStyle(document.documentElement).fontSize) || 16;
  const skip = ask.skip ?? '.gta-vp, .gta-wheel-layer';
  const hard = boxes(HARD, skip, vh);
  // Text a heading or a paragraph holds: worth avoiding, far less than a control.
  const soft = [
    ...boxes(SOFT, skip, vh).map((box) => ({ ...box, w: 1 })),
    ...boxes(TABLES, skip, vh).map((box) => ({ ...box, w: 3 })),
  ];
  const others = (ask.avoid ?? []).map((rect) => ({
    l: rect.left,
    t: rect.top,
    r: rect.right,
    b: rect.bottom,
    w: 1000,
  }));
  const kept = (ask.keep ?? []).map((rect) => ({
    l: rect.left,
    t: rect.top,
    r: rect.right,
    b: rect.bottom,
    w: 100000,
  }));
  const all = [...hard, ...others, ...kept, ...soft];
  const cost = (x: number, y: number) => {
    let sum = 0;
    for (const box of all) {
      const w = Math.min(box.r, x + ask.w) - Math.max(box.l, x);
      const h = Math.min(box.b, y + ask.h) - Math.max(box.t, y);
      if (w > 0 && h > 0) sum += w * h * box.w;
    }
    return sum;
  };
  const top = headerBottom() + 0.25 * rem;
  const bottom = vh - 0.25 * rem - ask.h;
  let stayed: number | null = null;
  if (ask.stay && ask.stay.y >= top - 0.5 && ask.stay.y <= bottom + 0.5) {
    stayed = cost(ask.stay.x, ask.stay.y);
    if (stayed === 0) return { x: ask.stay.x, y: ask.stay.y, cost: 0 };
    if (ask.stayCost !== undefined && stayed <= ask.stayCost)
      return { x: ask.stay.x, y: ask.stay.y, cost: stayed };
  }
  let best: LaneSpot | null = null;
  for (const [index, x] of ask.xs.entries()) {
    const from = ask.from[index] ?? ask.from[0];
    const steps = Math.max(1, Math.floor((bottom - top) / 8));
    for (let step = 0; step <= steps; step++) {
      const y = from === 'top' ? top + step * 8 : bottom - step * 8;
      if (y < top - 0.5 || y > bottom + 0.5) continue;
      const spent = cost(x, y);
      if (spent === 0) return { x, y, cost: 0 };
      // Away from the start costs a little, so a near miss stays near its corner.
      const weighed = spent + step;
      if (!best || weighed < best.cost) best = { x, y, cost: weighed };
    }
  }
  if (ask.stay && stayed !== null && (!best || stayed <= best.cost))
    return { x: ask.stay.x, y: ask.stay.y, cost: stayed };
  return best ?? { x: ask.xs[0], y: ask.from[0] === 'top' ? top : bottom, cost: 0 };
}

/** Whether a shown HUD box now rests on something it must not. */
export function laneBlocked(box: DOMRect, skip = '.gta-vp, .gta-wheel-layer'): boolean {
  const vh = window.innerHeight;
  return boxes(HARD, skip, vh).some(
    (rect) => rect.l < box.right && rect.r > box.left && rect.t < box.bottom && rect.b > box.top,
  );
}

/**
 * The chart whose plot is on screen (at least 60% of it, under the header) and has the chart
 * cast on it: the Buzzard's crossing at three stars is flown inside that plot instead of across
 * the viewport, so it never passes over the chart's toolbar, header or legend.
 */
export function crossingChart(): SVGSVGElement | null {
  const vh = window.innerHeight;
  const head = headerBottom();
  for (const svg of document.querySelectorAll<SVGSVGElement>("svg[data-testid='d3-chart-svg']")) {
    if (svg.closest("[id$='-export']")) continue;
    if (!svg.parentElement?.querySelector(':scope > .gta-cast:not([data-empty])')) continue;
    const plot = plotBounds(svg);
    if (!plot) continue;
    const h = plot.bottom - plot.top;
    const seen = Math.min(plot.bottom, vh) - Math.max(plot.top, head);
    if (plot.right - plot.left > 160 && h > 120 && seen >= h * 0.6) return svg;
  }
  return null;
}
