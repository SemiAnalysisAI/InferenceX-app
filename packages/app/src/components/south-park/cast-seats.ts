import { plotBounds } from '@/lib/d3-chart/plot-bounds';
import type { CanvasPointLayerElement } from '@/lib/d3-chart/layers/canvas-points';
import { rankByBest, type YGoal } from './chart-ranks';

export const boys = ['cartman', 'stan', 'kyle', 'kenny', 'butters'] as const;
export type Boy = (typeof boys)[number];
export interface XY {
  x: number;
  y: number;
}
export type Box = XY & { w: number; h: number };
export type Dot = XY & { series: string; hw: string; color: string; date?: number };
export interface Series {
  id: string;
  color: string;
  dots: Dot[];
  trail: XY[];
  /** Screen y of its best point under the chart's goals (its top one when they are unknown). */
  peak: number;
}
/**
 * What the plot holds by data and by the legend's on/off state, read without looking at opacity: a stock legend
 * hover only dims the other series, it never switches them off, so nothing printed may depend on it.
 */
export interface Fact {
  id: string;
  /** Plotted runs of the series inside the plot window (legend on, not faded), however the hover highlight dims them. */
  runs: number;
  /** Plotted value of its best run under the chart's goals (±Infinity when the runs carry no value). */
  best: number;
  /** Screen y of its highest run (smaller is higher). */
  peak: number;
  trail: XY[];
}
export type Seat = Box & { foot: XY; series: string; color: string; rank: number };
export interface ChartPaper {
  room: Box;
  origin: XY;
  dots: Dot[];
  labels: Box[];
  dormant: Box[];
  /** Open stock notices drawn on the plot (the known-issue strip): the cutouts are seated clear of them. */
  notices: Box[];
  lines: Series[];
  fallback: XY[];
  /** Series by data (best run first under the chart's goals), or null when the chart has no scatter layer to read. */
  facts: Fact[] | null;
  /** Series that have at least one live run anywhere (legend on), or null without a scatter layer. */
  on: Set<string> | null;
  /** The direction the series are ranked in (a scatter plot whose stock goals are known); only then does a leader exist. */
  goal: YGoal | null;
  /** The model the plotted runs belong to, for the legend names of their series. */
  model?: string;
}
/** The series that leads by data (best plotted run among the legend's live series under the chart's goals), never by what a hover dims. Empty when the chart's direction is unknown. */
export const leaderOf = (paper: ChartPaper | null | undefined) =>
  paper?.goal ? (paper.facts?.[0]?.id ?? paper.lines[0]?.id ?? '') : '';
export const intersects = (a: Box, b: Box, pad = 0) =>
  a.x < b.x + b.w + pad && a.x + a.w + pad > b.x && a.y < b.y + b.h + pad && a.y + a.h + pad > b.y;
const cut = (v: number, a: number, b: number) => Math.min(b, Math.max(a, v));
const inside = (p: XY, room: Box) =>
  p.x >= -1 && p.x <= room.w + 1 && p.y >= -1 && p.y <= room.h + 1;
const desk = {
  cartman: [60, 1.08],
  stan: [64, 0.65],
  kyle: [58, 0.82],
  kenny: [54, 0.75],
  butters: [48, 0.64],
};
const phone = { cartman: 39, stan: 43, kyle: 39, kenny: 37, butters: 34 };
const lanes = { cartman: 0.26, stan: 0.48, kyle: 0.68, kenny: 0.81, butters: 0.89 };
const stamp = (n: number) => Math.round(n * 2) / 2;
function eligible(e: SVGGraphicsElement) {
  return (
    !e.closest('defs,clipPath,.sp-paper-mark') &&
    getComputedStyle(e).display !== 'none' &&
    Number(getComputedStyle(e).opacity) > 0.48
  );
}

// All positions here use the chart's own coordinate system. Call only on redraw,
// not in a character's animation or for every pointer sample. `goals` (the page's stock chart
// goals) rank the series of a scatter plot; other charts keep the top-first order and name no leader.
export function readPaper(svg: SVGSVGElement, goals: YGoal | null): ChartPaper | null {
  const rect = svg.getBoundingClientRect();
  if (rect.width < 96 || rect.height < 58) return null;
  const b = plotBounds(svg);
  const origin = { x: b?.left ?? rect.left + 3, y: b?.top ?? rect.top + 3 };
  const room = {
    x: 0,
    y: 0,
    w: b ? b.right - b.left : rect.width - 6,
    h: b ? b.bottom - b.top : rect.height - 6,
  };
  if (room.w < 74 || room.h < 49) return null;
  const local = (r: DOMRect) => ({
    x: r.left - origin.x,
    y: r.top - origin.y,
    w: r.width,
    h: r.height,
  });
  const labelNodes = [
    ...svg.querySelectorAll<SVGGraphicsElement>(
      '.ll-bg,.point-label,.bar-label,.value-label,.overlay-label,.annotation text,.tick text,foreignObject',
    ),
  ].filter(
    (e) => e.getBoundingClientRect().width > 2 && eligible(e) && !e.closest('[display="none"]'),
  );
  const labels: Box[] = [],
    dormant: Box[] = [];
  for (const el of labelNodes) {
    const r = local(el.getBoundingClientRect());
    if (!intersects(r, room, 1)) continue;
    const parent = el.closest('.line-label');
    if (parent && Number(getComputedStyle(parent).opacity) < 0.5) dormant.push(r);
    else labels.push(r);
  }
  const layer = svg.querySelector<CanvasPointLayerElement>('.canvas-point-layer');
  const goal = layer?.scatterPoints ? goals : null;
  // Screen y grows downward: a series' best point is its top one when y is maximised, its bottom one when minimised.
  const up = goal?.maximizeY ?? true;
  const ahead = (p: number, q: number) => (up ? p < q : p > q);
  const groups = new Map<string, Series>();
  const dots: Dot[] = [],
    fallback: XY[] = [];
  function group(id: string, color: string) {
    const g = groups.get(id) ?? { id, color, dots: [], trail: [], peak: up ? Infinity : -Infinity };
    groups.set(id, g);
    return g;
  }
  function add(p: Dot) {
    if (!inside(p, room)) return;
    const g = group(p.series, p.color);
    g.dots.push(p);
    if (ahead(p.y, g.peak)) g.peak = p.y;
    dots.push(p);
  }
  const facts = new Map<string, Fact>(),
    on = new Set<string>();
  let model: string | undefined;
  if (layer?.scatterPoints) {
    for (const d of layer.scatterPoints()) {
      // Facts come from the data and the legend state: a live run counts whatever a legend hover does to its opacity.
      if (d.interactive && !d.faded && d.opacity > 0) {
        const own = d.datum as { hwKey?: string; y?: number; model?: string };
        const id = own.hwKey ?? d.attrs['hw-key'] ?? d.key.split('|')[0];
        on.add(id);
        model ??= own.model;
        const q = { x: d.clientX - origin.x, y: d.clientY - origin.y };
        if (inside(q, room)) {
          const f = facts.get(id) ?? {
            id,
            runs: 0,
            best: up ? -Infinity : Infinity,
            peak: Infinity,
            trail: [],
          };
          f.runs++;
          f.peak = Math.min(f.peak, q.y);
          if (typeof own.y === 'number' && (up ? own.y > f.best : own.y < f.best)) f.best = own.y;
          f.trail.push(q);
          facts.set(id, f);
        }
      }
      if (d.opacity <= 0.49) continue;
      const raw = d.datum as { hw?: string; hwKey?: string };
      const p = {
        x: d.clientX - origin.x,
        y: d.clientY - origin.y,
        series: raw.hwKey ?? d.attrs['hw-key'] ?? d.key.split('|')[0],
        hw: raw.hw ?? d.key.split('|')[0],
        color: d.color,
      };
      if (d.faded || !d.interactive) {
        if (inside(p, room)) dots.push(p);
      } else add(p);
    }
  } else {
    for (const g of svg.querySelectorAll<SVGGElement>('.dot-group,.unofficial-overlay-pt')) {
      if (!eligible(g)) continue;
      const m = g.getScreenCTM();
      if (!m) continue;
      const color = g.querySelector('.visible-shape')?.getAttribute('fill') ?? '#536a61';
      const raw = (
        g as SVGGElement & {
          __data__?: {
            raw?: {
              hw?: string;
              hwKey?: string;
              configId?: string;
              date?: string;
              sources?: { hwKey?: string }[];
            };
            date?: Date;
            ts?: number;
          };
        }
      ).__data__;
      const hw = raw?.raw?.hwKey ?? raw?.raw?.sources?.[0]?.hwKey;
      add({
        x: m.e - origin.x,
        y: m.f - origin.y,
        color,
        series: hw ?? raw?.raw?.configId ?? color,
        hw: raw?.raw?.hw ?? hw?.split('_')[0] ?? '',
        date: raw?.ts ?? raw?.date?.valueOf(),
      });
    }
  }
  for (const path of svg.querySelectorAll<SVGPathElement>(
    'path.roofline-path,path.line-path,path.recharts-line-curve',
  )) {
    if (!eligible(path)) continue;
    const id = path.dataset.hwKey ?? path.dataset.lineKey ?? path.getAttribute('stroke') ?? 'line';
    const g = group(id, path.getAttribute('stroke') ?? '#596f62');
    const m = path.getScreenCTM();
    // A path with no data yet (or a zero-length one) has no points to stand on.
    let len: number;
    try {
      len = path.getTotalLength();
    } catch {
      len = 0;
    }
    if (!m || !Number.isFinite(len) || len < 7) continue;
    const n = Math.min(55, Math.max(6, Math.ceil(len / 15)));
    try {
      for (let i = 0; i <= n; i++) {
        const at = path.getPointAtLength((len * i) / n).matrixTransform(m);
        const p = { x: at.x - origin.x, y: at.y - origin.y };
        if (inside(p, room)) {
          g.trail.push(p);
          if (ahead(p.y, g.peak)) g.peak = p.y;
        }
      }
    } catch {
      continue;
    }
  }
  // A scatter chart zoomed past every point has no marks left: the cast then stands on the x axis
  // instead of picking up unrelated rectangles as bars.
  const scatter = svg.querySelector(
    '.canvas-point-layer,path.dot-hit-area,path.roofline-path,path.line-path',
  );
  if (!scatter && dots.length === 0 && ![...groups.values()].some((g) => g.trail.length)) {
    const horizontal = svg.querySelector('.value-label') && svg.querySelector('rect.bar');
    const bars = svg.querySelectorAll<SVGGraphicsElement>(
      horizontal
        ? 'rect.bar'
        : 'rect.bar,rect.breakdown-bar,rect.histogram-bar,[class*="recharts-bar-rectangle"] path,rect[fill],circle[fill]',
    );
    for (const e of bars) {
      if (
        !eligible(e) ||
        e.closest('.legend,.ruler-group') ||
        e.getAttribute('fill') === 'transparent'
      )
        continue;
      const r = local(e.getBoundingClientRect());
      if (r.w < 2 || r.h < 2 || r.w * r.h > room.w * room.h * 0.37) continue;
      const at = horizontal ? { x: r.x + r.w - 1, y: r.y + r.h / 2 } : { x: r.x + r.w / 2, y: r.y };
      if (!inside(at, room)) continue;
      const tick = horizontal
        ? labelNodes
            .filter((n) => n.matches('.tick text') && local(n.getBoundingClientRect()).x < r.x + 5)
            .map((node) => {
              const box = local(node.getBoundingClientRect());
              return { node, delta: Math.abs(box.y + box.h / 2 - at.y) };
            })
            .toSorted((a, c) => a.delta - c.delta)[0]?.node.textContent
        : '';
      const series = e.dataset.hwKey ?? (tick || `${Math.round(horizontal ? r.y : r.x)}`);
      add({
        ...at,
        series,
        hw: tick || '',
        color: e.getAttribute('fill') ?? '#586551',
      });
      if (horizontal) {
        const g = groups.get(series);
        if (g) {
          g.peak = -r.w;
          g.trail = [{ x: r.x + r.w * 0.25, y: at.y }, { x: r.x + r.w * 0.5, y: at.y }, at];
        }
      }
      fallback.push(at);
    }
  }
  const lines = [...groups.values()]
    .filter((g) => Number.isFinite(g.peak))
    .sort((a, c) => (up ? a.peak - c.peak : c.peak - a.peak) || a.id.localeCompare(c.id));
  for (const g of lines) if (g.trail.length === 0) g.trail = g.dots.toSorted((a, c) => a.x - c.x);
  const notices = [
    ...svg.querySelectorAll<SVGGraphicsElement>('[data-testid="known-issue-annotation"]'),
  ]
    .filter((e) => eligible(e))
    .map((e) => local(e.getBoundingClientRect()))
    .filter((r) => r.w > 2 && r.h > 2 && intersects(r, room, 0));
  return {
    room,
    origin,
    dots,
    labels,
    dormant,
    notices,
    lines,
    fallback,
    facts: layer?.scatterPoints ? rankFacts([...facts.values()], goal) : null,
    on: layer?.scatterPoints ? on : null,
    goal,
    model,
  };
}

function rankFacts(list: Fact[], goal: YGoal | null): Fact[] {
  const sorted = list.map((f) => ({ ...f, trail: f.trail.toSorted((a, c) => a.x - c.x) }));
  return goal
    ? rankByBest(sorted, goal)
    : sorted.toSorted((a, c) => a.peak - c.peak || a.id.localeCompare(c.id));
}

export interface Want {
  /** Fraction of the plot width the cutout last walked to. */
  frac: number;
  /** A line the cutout hopped to; honoured for the two boys who change lines. */
  series?: string;
}
export function arrange(
  paper: ChartPaper,
  sulk: boolean,
  want: Partial<Record<Boy, Want>> = {},
): Map<Boy, Seat> {
  const { room, lines, notices } = paper;
  const tiny = room.w < 435 || innerWidth < 600,
    smallCard = room.h < 125 || room.w < 195;
  const used: Box[] = [],
    result = new Map<Boy, Seat>();
  for (const [i, name] of boys.entries()) {
    // A short overview sparkline can host a few recognisable cutouts rather
    // than five miniatures. Full charts always get the five assigned jobs.
    if (smallCard && i >= Math.max(1, Math.min(3, Math.floor(room.w / 78)))) continue;
    const rank =
      name === 'kenny'
        ? lines.length - 1
        : name === 'butters'
          ? -1
          : sulk && name === 'cartman'
            ? 1
            : sulk && name === 'stan'
              ? 0
              : i;
    const hop = want[name]?.series;
    const g =
      lines.length > 0
        ? ((hop && (name === 'stan' || name === 'kyle') ? lines.find((l) => l.id === hop) : null) ??
          lines[Math.max(0, rank) % lines.length])
        : undefined;
    const h = Math.min(tiny || smallCard ? phone[name] : desk[name][0], room.h - 4),
      w = Math.max(24, h * desk[name][1]);
    let axis = name === 'butters' || !g;
    const near = room.w * (want[name]?.frac ?? lanes[name]);
    const pull = want[name] ? 1.1 : 0.32;
    const seats: XY[] =
      axis || !g
        ? Array.from({ length: 42 }, (_, j) => ({ x: (room.w * (j + 0.5)) / 42, y: room.h + 1 }))
        : g.trail;
    let best: { score: number; seat: Seat } | null = null;
    let clearOfNotices = notices.length > 0;
    const test = (foot: XY, dx: number, dy: number) => {
      const x = stamp(cut(foot.x - w / 2 + dx, 2, room.w - w - 2)),
        y = stamp(cut(foot.y - h - 1 + dy, 2, room.h - h - (axis ? 0 : 2)));
      const box = { x, y, w, h };
      // Cutouts may stand on markers and line labels; only each other is kept apart.
      if (used.some((v) => intersects(box, v, 2))) return;
      // An open stock notice is not stood over while any other seat on the line is free.
      if (clearOfNotices && notices.some((v) => intersects(box, v, 1))) return;
      const lead = Math.hypot(x + w / 2 - foot.x, y + h + 1 - foot.y);
      const score =
        lead * 2.4 +
        Math.abs(x + w / 2 - near) * pull +
        Math.abs(dy) * 0.12 +
        (name === 'cartman' ? Math.abs(foot.y - (g?.peak ?? foot.y)) * 0.65 : 0);
      if (!best || score < best.score)
        best = {
          score,
          seat: {
            ...box,
            foot,
            series: axis || !g ? 'x-axis' : g.id,
            color: axis || !g ? '#728d59' : g.color,
            rank: axis || !g ? 0 : rank + 1,
          },
        };
    };
    const search = () => {
      for (const f of seats)
        for (const dx of [0, -w * 0.2, w * 0.2, -w * 0.46, w * 0.46, -w * 0.65, w * 0.65])
          for (const dy of [0, -4, -9]) test(f, dx, dy);
      if (!best)
        for (const f of seats)
          for (const dx of [0, -w * 0.65, w * 0.65, -w * 1.35, w * 1.35])
            for (const dy of [-h * 0.62, -h * 1.3, h * 0.62, h * 1.2]) test(f, dx, dy);
      if (!best && !axis) {
        // A crowded or nearly empty line (deep zoom): stand on the x axis rather than float in the plot.
        axis = true;
        for (let j = 0; j < 42; j++)
          for (const dx of [0, -w * 0.65, w * 0.65])
            test({ x: (room.w * (j + 0.5)) / 42, y: room.h + 1 }, dx, 0);
      }
      if (!best) {
        const source = seats.length > 0 ? seats : [{ x: near, y: room.h + 1 }];
        for (let y = 2; y + h < room.h; y += Math.max(7, h / 3))
          for (let x = 2; x + w < room.w; x += Math.max(9, w / 2)) {
            const f = source.reduce((a, c) =>
              Math.hypot(a.x - x - w / 2, a.y - y - h) < Math.hypot(c.x - x - w / 2, c.y - y - h)
                ? a
                : c,
            );
            test(f, x + w / 2 - f.x, y + h + 1 - f.y);
          }
      }
    };
    search();
    if (!best && clearOfNotices) {
      clearOfNotices = false;
      axis = name === 'butters' || !g;
      search();
    }
    const chosen = (best as { score: number; seat: Seat } | null)?.seat;
    if (chosen) {
      result.set(name, chosen);
      used.push(chosen);
    }
  }
  return result;
}
