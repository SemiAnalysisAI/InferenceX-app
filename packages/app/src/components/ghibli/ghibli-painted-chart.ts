import type { CanvasPointLayerElement } from '@/lib/d3-chart/layers/canvas-points';
import type { PlotBounds } from '@/lib/d3-chart/plot-bounds';
import { asset, readGhibliFilm } from './ghibli-prefs';
import { selectedRun } from './ghibli-selected-runs';

const ns = 'http://www.w3.org/2000/svg';
const quiver = (length: number, vertical: boolean) =>
  Array.from({ length: Math.max(2, Math.ceil(length / 24)) }, (_, i) => {
    const s = length / Math.max(2, Math.ceil(length / 24)),
      v = Math.sin(i * 1.9) * 0.92;
    return vertical ? `q${v},${s * 0.45} 0,${s}` : `q${s * 0.47},${v} ${s},0`;
  }).join(' ');
function node<K extends keyof SVGElementTagNameMap>(
  tag: K,
  attrs: Record<string, string | number>,
) {
  const n = document.createElementNS(ns, tag);
  for (const [k, v] of Object.entries(attrs)) n.setAttribute(k, String(v));
  return n;
}
/** Twin transparent sheets, outside the stock SVG: pigments below, ink registration above. */
export class PaintedChart {
  private readonly stamps = new Map<string, string>();
  private sheet: SVGSVGElement | null = null;
  private ink: SVGSVGElement | null = null;
  private accents: SVGGElement | null = null;
  private sig = '';
  private at = 0;
  clear() {
    this.sheet?.remove();
    this.ink?.remove();
    this.accents?.remove();
    this.sheet = null;
    this.ink = null;
    this.sig = '';
  }
  place(svg: SVGSVGElement | null, box: PlotBounds | null, pigmentOnly = false) {
    if (!svg || !box) {
      this.clear();
      return;
    }
    if (performance.now() - this.at < 230) return;
    this.at = performance.now();
    const rect = svg.getBoundingClientRect(),
      left = box.left - rect.left,
      top = box.top - rect.top,
      right = box.right - rect.left,
      bottom = box.bottom - rect.top;
    const pts = (
      svg.querySelector<CanvasPointLayerElement>('.canvas-point-layer')?.scatterPoints?.() ?? []
    )
      .filter((p) => selectedRun(p, box))
      .map((p) => {
        const d = p.datum as { hwKey?: string; precision?: string; vendor?: string };
        return {
          x: Math.round((p.clientX - rect.left) * 10) / 10,
          y: Math.round((p.clientY - rect.top) * 10) / 10,
          key: d.hwKey ?? '',
          precision: d.precision ?? '',
          vendor: d.vendor ?? '',
          color: p.color,
        };
      });
    if (pts.length === 0) {
      this.clear();
      return;
    }
    const film = readGhibliFilm(),
      zoom = (svg as SVGSVGElement & { __zoom?: { x: number; y: number; k: number } }).__zoom;
    const sig = JSON.stringify([
      pigmentOnly,
      film,
      zoom?.k,
      zoom?.x,
      zoom?.y,
      rect.width,
      rect.height,
      left,
      top,
      right,
      bottom,
      pts,
    ]);
    if (
      this.sig === sig &&
      this.accents?.parentNode === svg &&
      (pigmentOnly || this.sheet?.parentElement === svg.parentElement)
    )
      return;
    this.clear();
    this.sig = sig;
    const holder = svg.parentElement;
    if (!holder) return;
    // Stock export can scroll the live chart offscreen immediately before it is
    // cloned. Keep its faceless swatches current without mounting screen art.
    const marks = node('g', {
      'data-pigment-points': film,
      'aria-hidden': 'true',
      'pointer-events': 'none',
    });
    for (const p of pts)
      marks.append(
        node('ellipse', {
          cx: p.x,
          cy: p.y,
          rx: film === 'ponyo' ? 4.8 : 4,
          ry: film === 'howl' ? 4.7 : 3.6,
          transform: `rotate(${film === 'mononoke' ? -14 : 7} ${p.x} ${p.y})`,
          fill: p.color,
          stroke: '#f8efda',
          'stroke-width': 0.75,
        }),
      );
    svg.append(marks);
    this.accents = marks;
    if (pigmentOnly) return;
    const layer = (name: string) =>
      node('svg', {
        class: `ghibli-chart-paper ghibli-chart-${name} no-export`,
        'aria-hidden': 'true',
        focusable: 'false',
        width: rect.width,
        height: rect.height,
        viewBox: `0 0 ${rect.width} ${rect.height}`,
      });
    const wash = layer('wash'),
      ink = layer('ink');
    svg.before(wash);
    svg.after(ink);
    this.sheet = wash;
    this.ink = ink;
    const buckets = Map.groupBy(pts, (p) => `${p.key}/${p.precision}`);
    let id = 0;
    const defs = node('defs', {});
    wash.append(defs);
    const cloudWindow = node('svg', {
      x: left,
      y: top,
      width: right - left,
      height: bottom - top,
      overflow: 'hidden',
      'data-cloud-bank': film,
    });
    const driftX = Math.max(-42, Math.min(42, (zoom?.x ?? 0) * 0.075)),
      driftY = Math.max(-18, Math.min(18, (zoom?.y ?? 0) * 0.045));
    cloudWindow.append(
      node('image', {
        href: asset('stills/clouds-far.webp'),
        x: -55 + driftX,
        y: -27 + driftY,
        width: right - left + 110,
        height: (bottom - top) * 0.66 + 42,
        preserveAspectRatio: 'xMidYMin slice',
        opacity: 0.17,
        'data-parallax': `${driftX.toFixed(1)},${driftY.toFixed(1)}`,
      }),
    );
    wash.append(cloudWindow);
    for (const group of buckets.values()) {
      const ordered = group.toSorted((a, b) => a.x - b.x),
        a = ordered[0],
        z = ordered.at(-1) ?? a,
        gradient = node('linearGradient', {
          id: `ghibli-pigment-${id}`,
          x1: '0%',
          y1: '0%',
          x2: '0%',
          y2: '100%',
        });
      gradient.append(
        node('stop', { offset: '0%', 'stop-color': a.color, 'stop-opacity': 0.26 }),
        node('stop', { offset: '75%', 'stop-color': a.color, 'stop-opacity': 0.065 }),
        node('stop', { offset: '100%', 'stop-color': a.color, 'stop-opacity': 0.013 }),
      );
      defs.append(gradient);
      const d = `M${ordered.map((p) => `${p.x} ${p.y}`).join(' L')}`;
      for (const [width, alpha] of [
        [7, 0.035],
        [3.5, 0.07],
      ]) {
        wash.append(
          node('path', {
            d,
            fill: 'none',
            stroke: a.color,
            'stroke-width': width,
            'stroke-linejoin': 'round',
            'stroke-linecap': 'round',
            opacity: alpha,
            'data-bleed': a.key,
          }),
        );
      }
      wash.append(
        node('path', {
          d: `${d} L${z.x} ${bottom} L${a.x} ${bottom} Z`,
          fill: `url(#ghibli-pigment-${id})`,
          'data-series': a.key,
          'data-stock-color': a.color,
        }),
      );
      id++;
    }
    const width = right - left,
      height = bottom - top;
    ink.append(
      node('path', {
        d: `M${left - 0.8} ${top} ${quiver(height, true)} ${quiver(width, false)}`,
        fill: 'none',
        stroke: '#584c38',
        'stroke-width': 0.9,
        opacity: 0.76,
        'data-ink-axis': 'graphite',
      }),
    );
    ink.append(
      node('path', {
        d: `M${left - 1.5} ${top} q1.1 ${height * 0.24} .2 ${height * 0.48} t.6 ${height * 0.52} q${width * 0.24} -1.1 ${width * 0.49} -.3 t${width * 0.51} -.45`,
        fill: 'none',
        stroke: '#514d34',
        'stroke-width': 1.35,
        'stroke-linecap': 'round',
        opacity: 0.85,
      }),
    );
    for (const p of pts) {
      const kodama = film === 'mononoke',
        kind = {
          spirited: 'soot',
          mononoke: 'kodama',
          ponyo: 'sister',
          heron: 'warawara',
          howl: 'ember',
        }[film];
      const stripe = /mi[0-9]|amd|trainium|tpu/i.test(`${p.vendor} ${p.key}`);
      const stampKey = JSON.stringify([kind, p.color, stripe]);
      const placeStamp = (href: string) => {
        ink.append(
          node('image', {
            href,
            x: p.x - 8,
            y: p.y - 8,
            width: 16,
            height: 16,
            'data-marker': kind,
            'data-series': p.key,
            'data-stock-color': p.color,
          }),
        );
      };
      const cached = this.stamps.get(stampKey);
      if (cached) {
        placeStamp(cached);
        continue;
      }
      // An SVG stamp is still a vector at every zoom. The stock plot's
      // layout no longer walks five face primitives per point on every reset.
      const g = node('svg', { viewBox: '-8 -8 16 16', width: 16, height: 16 });
      if (kodama) {
        g.append(
          node('path', {
            d: 'M-4.3 -1 Q-5.5 -5 -2.2 -5.1 Q-.7 -6.6 1 -4.5 Q5 -4.2 4.1 -1 Q4.2 2.7 1.1 3.5 Q-3.2 3.9 -4.3 -1Z',
            fill: p.color,
            stroke: '#f9efd9',
            'stroke-width': 0.7,
          }),
        );
      } else if (kind === 'soot') {
        g.append(
          node('path', {
            d: 'M0 -4.8 L1.5 -3.5 3.6 -4.1 3.5 -2.3 5 -.9 3.8 .1 4.4 2.4 2.4 2.6 1.4 4.6 -.5 3.7 -2.1 4.6 -2.9 2.6 -4.7 2.2 -3.9 .5 -5 -1.2 -3.5 -2.2 -3.8 -4.1 -1.8 -3.4Z',
            fill: p.color,
            stroke: '#453c2e',
            'stroke-width': 0.65,
          }),
        );
      } else {
        const contour =
          kind === 'ember'
            ? 'M-4 2Q-6 -1 -2 -5Q-2 -2 0 -3Q2 -5 2 -7Q7 -1 4 3Q0 6 -4 2Z'
            : kind === 'sister'
              ? 'M-4 -1Q-2 -5 2 -3Q5 -3 4 1Q1 5 -3 2L-6 4L-5 0L-6 -3Z'
              : 'M-4 2Q-6 -1 -3 -4Q-1 -6 0 -5Q4 -5 5 0Q6 4 2 4L1 5L0 4L-2 5Z';
        g.append(
          node('path', { d: contour, fill: p.color, stroke: '#f6edda', 'stroke-width': 0.7 }),
        );
      }
      for (const x of [-1.6, 1.35]) {
        g.append(
          node('ellipse', { cx: x, cy: -0.55, rx: 1.25, ry: 1.65, fill: '#fff4da' }),
          node('circle', { cx: x + 0.15, cy: -0.44, r: 0.62, fill: '#302e23' }),
        );
      }
      if (stripe)
        g.append(
          node('path', {
            d: 'M-3.8 1.7l1.2 .2',
            fill: 'none',
            stroke: '#fff2c9',
            'stroke-width': 0.8,
          }),
        );
      const href = `data:image/svg+xml,${encodeURIComponent(new XMLSerializer().serializeToString(g))}`;
      this.stamps.set(stampKey, href);
      placeStamp(href);
    }
  }
}
