import type { PlotBounds } from '@/lib/d3-chart/plot-bounds';
import { asset } from './ghibli-prefs';
import { featuredSeat } from './ghibli-feature-seat';

interface Point {
  x: number;
  y: number;
}
// Clip each chord rather than discarding it when neither sampled endpoint is in view.
function visibleChord(a: Point, z: Point, b: PlotBounds): [Point, Point] | null {
  let lo = 0;
  let hi = 1;
  const dx = z.x - a.x,
    dy = z.y - a.y;
  for (const [p, q] of [
    [-dx, a.x - b.left],
    [dx, b.right - a.x],
    [-dy, a.y - b.top],
    [dy, b.bottom - a.y],
  ]) {
    if (p === 0 && q < 0) return null;
    if (p < 0) lo = Math.max(lo, q / p);
    if (p > 0) hi = Math.min(hi, q / p);
    if (lo > hi) return null;
  }
  return [
    { x: a.x + lo * dx, y: a.y + lo * dy },
    { x: a.x + hi * dx, y: a.y + hi * dy },
  ];
}
interface Track {
  points: Point[];
  color: string;
  frontier: boolean;
}
const parts = [
  ['catbus', 'catbus', 94, 58, 18, 0.17],
  ['kiki', '', 77, 73, 22, 0.75],
  ['san-and-moro', 'san-wolf', 91, 51, 25, 0.42],
  ['heron', 'heron-wings', 71, 58, 17, 0.89],
  ['walking-castle', 'castle-walk', 76, 84, 40, 0.55],
  ['soot-courier', 'soot-konpeito', 34, 34, 12, 0.32],
] as const;

// A broom balanced across the curve, Jiji riding pillion, red bow above the dark dress.
const delivery = `<svg viewBox="0 0 84 75" aria-hidden="true"><g stroke-linejoin="round" stroke-linecap="round">
<path d="m5 60 70-18" stroke="#512f24" stroke-width="4"/><path d="m4 61 13-10 9 5-18 10-6-1z" fill="#c59144" stroke="#80582b" stroke-width="2"/>
<path d="m24 42 4-8 3 4 4-4 1 10-4 7-9 1z" fill="#23232a"/><path d="M25 48q-11 0-6-8" fill="none" stroke="#23232a" stroke-width="3"/>
<path d="M43 44q-4 7-7 14l-5 2m17-13-3 13-6 2" fill="none" stroke="#ebae78" stroke-width="4"/><path d="m31 60 6-2m2 4 6-2" stroke="#a44136" stroke-width="4"/>
<path d="m47 30 10 5-3 7-4 8-23 2 7-8z" fill="#35364d" stroke="#272438" stroke-width="2"/>
<path d="m52 35 5 8 10-1" fill="none" stroke="#f2be91" stroke-width="4"/><path d="M52 34q-3 7-5 13" fill="none" stroke="#b96a3b" stroke-width="2"/><path d="m36 44 12 2-3 10-11-2z" fill="#b46532"/>
<path d="M47 23q0-12 12-11 13 1 10 13l-4 7-12-1z" fill="#f0bf94" stroke="#483338" stroke-width="1.6"/>
<path d="M46 27q-11-2-12 1 1-7 9-10-2-12 11-13 13-2 16 13-4 2-7-3l-2 4-4-2-2 7-4-3-1 8z" fill="#29252e"/>
<path d="m54 10-11-4 1-6 12 4 8-4 5 6-10 5z" fill="#ce3839" stroke="#823238" stroke-width="1.5"/><circle cx="64" cy="22" r="1.4" fill="#38232a"/></g></svg>`;

export class LineParade {
  private readonly nodes: HTMLElement[];
  private tracks: Track[] = [];
  private bounds: PlotBounds | null = null;
  private cache = new WeakMap<SVGPathElement, { d: string; samples: DOMPoint[] }>();
  private started = performance.now();
  private bell = -Infinity;
  private currentStop = 0;
  private stations: (Point & { color: string })[] = [];
  private positions: Point[] = [];
  private departing: Point[] = [];
  private parcel = '';
  private readonly reduced: boolean;
  constructor(layer: HTMLElement, reduced: boolean) {
    this.reduced = reduced;
    this.nodes = parts.map(([name, file, w, h]) => {
      const node = document.createElement('div');
      node.className = 'ghibli-parade-rider no-export';
      node.dataset.chartCast = name;
      node.setAttribute('aria-hidden', 'true');
      node.style.setProperty('--rider-width', `${w}px`);
      node.style.setProperty('--rider-height', `${h}px`);
      const drawing = document.createElement('span');
      drawing.className = 'ghibli-parade-drawing';
      if (file) {
        const image = new Image();
        image.alt = '';
        image.draggable = false;
        image.src = asset(`sprites/${file}.webp`);
        drawing.append(image);
      } else drawing.innerHTML = delivery;
      node.append(drawing);
      if (name === 'soot-courier') {
        const cargo = document.createElement('i');
        drawing.append(cargo);
      }
      node.hidden = true;
      layer.append(node);
      return node;
    });
  }
  signal() {
    this.bell = performance.now();
    this.currentStop++;
    this.departing = [...this.positions];
  }
  clear() {
    this.tracks = [];
    for (const n of this.nodes) n.hidden = true;
  }
  measure(svg: SVGSVGElement, b: PlotBounds, dots: (Point & { color: string })[]) {
    this.bounds = b;
    const inside = (p: Point) =>
      p.x >= b.left - 2 && p.x <= b.right + 2 && p.y >= b.top - 2 && p.y <= b.bottom + 2;
    this.stations = dots.filter(inside);
    if (this.stations.length === 0) {
      this.tracks = [];
      this.nodes.forEach((node, i) => {
        node.hidden = false;
        const width = node.offsetWidth || 44,
          height = node.offsetHeight || 44;
        node.style.transform = `translate3d(${b.left + ((i + 0.5) * (b.right - b.left)) / this.nodes.length - width / 2}px,${b.bottom - height - 70}px,0)`;
      });
      return;
    }
    const tracks: Track[] = [];
    for (const path of svg.querySelectorAll<SVGPathElement>(
      'path.roofline-path,path.overlay-roofline-path',
    )) {
      const css = getComputedStyle(path);
      if (
        css.display === 'none' ||
        (css.visibility !== 'visible' && path.dataset.canvasUnderlay === undefined) ||
        css.stroke === 'none' ||
        Number(css.strokeOpacity) <= 0 ||
        Number(css.opacity) <= 0
      )
        continue;
      const matrix = path.getScreenCTM();
      if (!matrix) continue;
      const d = path.getAttribute('d') || '';
      if (!d) continue;
      let cached = this.cache.get(path);
      if (!cached || cached.d !== d) {
        const length = path.getTotalLength();
        if (length < 1) continue;
        cached = {
          d,
          samples: Array.from({ length: 129 }, (_, i) => path.getPointAtLength((length * i) / 128)),
        };
        this.cache.set(path, cached);
      }
      let run: Point[] = [];
      const finish = () => {
        if (run.length > 1)
          tracks.push({
            points: run,
            color: css.stroke,
            frontier: ['pareto', 'power-envelope'].includes(path.dataset.curveKind ?? ''),
          });
        run = [];
      };
      let previous: Point | null = null;
      for (const local of cached.samples) {
        const p = local.matrixTransform(matrix);
        const chord = previous && visibleChord(previous, p, b);
        if (chord) {
          if (run.length === 0) run.push(chord[0]);
          run.push(chord[1]);
          if (!inside(p)) finish();
        } else if (run.length > 0) finish();
        previous = p;
      }
      finish();
    }
    const span = (t: Track) =>
      Math.hypot(t.points.at(-1)!.x - t.points[0].x, t.points.at(-1)!.y - t.points[0].y);
    tracks.sort((a, c) => span(c) - span(a));
    if (tracks.length === 0) {
      const groups = new Map<string, Point[]>();
      for (const dot of dots) {
        if (!inside(dot)) continue;
        const group = groups.get(dot.color) ?? [];
        group.push(dot);
        groups.set(dot.color, group);
      }
      for (const [color, points] of groups)
        tracks.push({ color, points: points.sort((a, c) => a.x - c.x), frontier: false });
    }
    this.tracks = tracks;
    for (const n of this.nodes) n.hidden = tracks.length === 0;
    this.draw(performance.now());
  }
  draw(now: number) {
    if (this.tracks.length === 0) return;
    const t = this.reduced ? 0 : (now - this.started) / 1000;
    const ringing = !this.reduced && now - this.bell < 1600;
    const feature = featuredSeat.rider?.isConnected
      ? featuredSeat.rider.getBoundingClientRect()
      : null;
    parts.forEach((part, i) => {
      const name = part[0],
        period = part[4],
        phase = part[5];
      const track =
        (name === 'kiki' ? this.tracks.find((s) => s.frontier) : undefined) ??
        this.tracks[(i + this.currentStop) % this.tracks.length];
      const cycle = (t / period + phase) % 2,
        progress = cycle > 1 ? 2 - cycle : cycle;
      const pos = progress * (track.points.length - 1),
        n = Math.floor(pos),
        a = track.points[n],
        b = track.points[Math.min(n + 1, track.points.length - 1)],
        f = pos - n;
      let x = a.x + (b.x - a.x) * f,
        y = a.y + (b.y - a.y) * f;
      const previous = this.departing[i],
        handoff = Math.min(1, (now - this.bell) / 850);
      if (!this.reduced && previous && handoff < 1) {
        x = previous.x + (x - previous.x) * handoff;
        y = previous.y + (y - previous.y) * handoff - 24 * Math.sin(Math.PI * handoff);
      }
      this.positions[i] = { x, y };
      const wave = Math.sin(t * (name === 'walking-castle' ? 3 : 7) + i);
      const hop = this.reduced
        ? 0
        : ringing
          ? Math.abs(wave) * 12
          : name === 'san-and-moro'
            ? Math.abs(wave) * 5
            : Math.abs(wave) * 2;
      const node = this.nodes[i];
      if (feature && feature.width > 0 && name !== 'soot-courier' && this.bounds) {
        const w = part[2],
          h = part[3],
          box = this.bounds;
        const overlap = (px: number, py: number) =>
          (Math.max(0, Math.min(px + w / 2, feature.right) - Math.max(px - w / 2, feature.left)) *
            Math.max(
              0,
              Math.min(py - hop + h * 0.14, feature.bottom) -
                Math.max(py - hop - h * 0.86, feature.top),
            )) /
          (feature.width * feature.height);
        if (overlap(x, y) > 0.015) {
          // Stay on this rider's own measured track whenever it has a clear stop.
          // Work in screen coordinates, before the drawing's facing transform.
          const options = [...track.points];
          const left = box.left + w / 2,
            right = box.right - w / 2,
            top = box.top + h * 0.86 + hop,
            bottom = box.bottom - h * 0.14 + hop;
          for (let j = 1; j < track.points.length; j++) {
            const start = track.points[j - 1],
              finish = track.points[j];
            for (const fraction of [0.2, 0.4, 0.6, 0.8])
              options.push({
                x: start.x + (finish.x - start.x) * fraction,
                y: start.y + (finish.y - start.y) * fraction,
              });
          }
          let best = Infinity,
            choice = { x, y };
          for (const p of options) {
            const outside = Math.max(0, left - p.x, p.x - right, top - p.y, p.y - bottom);
            const score =
              Math.max(0, overlap(p.x, p.y) - 0.005) * 1e6 +
              outside * 100 +
              Math.hypot(p.x - x, p.y - y);
            if (score < best) {
              best = score;
              choice = p;
            }
          }
          x = choice.x;
          y = choice.y;
        }
      }
      node.style.transform = `translate3d(${x}px,${y - hop}px,0) translate(-50%,-86%)`;
      const face = cycle > 1 ? -1 : 1;
      node.style.setProperty('--parade-face', `${face}`);
      if (name === 'soot-courier') {
        const station = this.stations.find((s) => Math.abs(s.x - x) < 9 && Math.abs(s.y - y) < 9);
        if (station?.color) this.parcel = station.color;
        node.style.setProperty('--cargo-color', this.parcel || track.color);
      }
    });
  }
  destroy() {
    for (const n of this.nodes) n.remove();
    this.tracks = [];
  }
}
