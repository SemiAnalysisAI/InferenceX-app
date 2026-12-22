import type { AggDataEntry } from '@/components/inference/types';
import type { CanvasPointLayerElement } from '@/lib/d3-chart/layers/canvas-points';
import type { PlotBounds } from '@/lib/d3-chart/plot-bounds';

import { formatHoverValue } from '@/components/inference/utils/tooltipUtils';
import { selectedRun } from './ghibli-selected-runs';

export type FlightReading = ReturnType<typeof flightReading>;

const finite = (v: number | undefined) =>
  typeof v === 'number' && Number.isFinite(v) && v > 0 ? v : null;
const clamp = (v: number, l: number, r: number) => Math.max(l, Math.min(v, r));
/** The pinned run's story numbers. `key` is the stock point key, unique per plotted run. */
export function flightReading(d: Partial<AggDataEntry>, key: string) {
  return {
    median: finite(d.median_ttft),
    tail: finite(d.p99_ttft),
    energy: d.power_valid === 0 ? null : finite(d.joules_per_output_token),
    workload: d.model && d.isl && d.osl ? `${d.model}/${d.isl}/${d.osl}` : null,
    run: key,
    conc: d.conc,
  };
}

// Hand-drawn miniatures: Möwe's white gull wing, the Borrower's hair clip and pin,
// the Baron on the violin workshop's shelf, and Porco's scarlet Savoia.
const drawings = {
  wind: '<path d="M2 32Q15 18 31 27Q42 21 61 10L53 25 35 35 14 37Z" fill="#fbf9eb"/><path d="m24 27 7-9 7 2 3 11-8 2-4-6" fill="#317b9f"/><circle cx="34" cy="17" r="5" fill="#efbc8d"/><path d="M29 18q-1-13 11-6l-1 5-5-2-3 5" fill="#ac5b33"/><path d="m28 33 17-3" stroke="#639caa"/>',
  ruler:
    '<path d="m4 39 51-16 3 8-51 16Z" fill="#dbc88c"/><path d="m13 37 2 4m6-7 1 3m7-6 2 4m7-7 1 3m6-6 2 4"/><path d="m23 17 9 1 4 15-16 4Z" fill="#bd3942"/><circle cx="27" cy="14" r="6" fill="#eebd8e"/><path d="M20 15q-2-9 8-9 6 0 4 7l-7-3z" fill="#69412d"/><path d="m20 8 8-4 1 3-8 4z" fill="#cf4c35"/><path d="m36 32 13-24"/><circle cx="49" cy="8" r="2" fill="#e3b94c"/>',
  violin:
    '<path d="m8 15 7-8 5 5 6-5 2 10-9 7z" fill="#c8894c"/><path d="m7 12 22 1-4-3-1-7-11 1-1 7z" fill="#e8d59b"/><path d="m12 23 13-1 7 16-24 3Z" fill="#dde0bf"/><path d="m14 24 5 3 5-4-4 9Z" fill="#536c54"/><path d="M33 34q-3-4 1-7l4-1 1-5 4-1 8-12 3 2-9 13-1 4 2 4q1 5-4 8-7 4-9-5Z" fill="#ae6636"/><path d="m33 15 24 20" stroke="#6a472d"/>',
  dock: '<path d="M3 28h45l8-11 4 3-7 18H19Z" fill="#bc3731"/><path d="M20 24q2-12 13-7l8 10" fill="#f4c99e"/><path d="M22 19q0-10 11-6l3 6-7-3-1 4z" fill="#936b39"/><path d="m24 18 4-1 3 2-2 2-4-1Z" fill="#383d38"/><path d="m26 26 20-1 5 3-21 4z" fill="#d84c36"/><path d="m9 41 43-1" stroke="#397c85"/>',
};

export class PorcoDock {
  private map: SVGSVGElement | null = null;
  private now: FlightReading | null = null;
  private prior: FlightReading | null = null;
  private fares: [number | null, number | null] = [null, null];
  private signature = '';
  private readonly layer: HTMLElement;
  constructor(layer: HTMLElement) {
    this.layer = layer;
  }
  compare(
    now: FlightReading | null,
    prior: FlightReading | null,
    fares: [number | null, number | null],
  ) {
    this.now = now;
    this.prior =
      prior?.workload && prior.workload === now?.workload && prior.run !== now.run ? prior : null;
    this.fares = fares;
    this.signature = '';
  }
  place(svg: SVGSVGElement | null, bounds: PlotBounds | null) {
    const ns = 'http://www.w3.org/2000/svg';
    const make = <K extends keyof SVGElementTagNameMap>(
      tag: K,
      attrs: Record<string, string | number> = {},
    ) => {
      const e = document.createElementNS(ns, tag);
      for (const [k, v] of Object.entries(attrs)) e.setAttribute(k, String(v));
      return e;
    };
    const points = svg
      ?.querySelector<CanvasPointLayerElement>('.canvas-point-layer')
      ?.scatterPoints?.();
    const find = (r: FlightReading | null) =>
      r && bounds && points?.find((p) => p.key === r.run && selectedRun(p, bounds, 0));
    const a = find(this.now),
      b = find(this.prior),
      now = this.now,
      prior = this.prior;
    if (!a || !now || !bounds || !document.querySelector('[data-testid="point-details-panel"]')) {
      this.map?.remove();
      this.map = null;
      this.signature = '';
      return;
    }
    const width = bounds.right - bounds.left,
      height = bounds.bottom - bounds.top;
    const xy = (p: typeof a) => [p.clientX - bounds.left, p.clientY - bounds.top];
    const [ax, ay] = xy(a),
      [bx, by] = b ? xy(b) : [ax, ay];
    const map =
      this.map ?? make('svg', { class: 'ghibli-story-map no-export', 'aria-hidden': 'true' });
    if (!this.map) {
      this.map = map;
      this.layer.append(map);
    }
    const skyBottom =
      document.querySelector('header[data-testid="header"]')?.getBoundingClientRect().bottom ?? 0;
    const cardTop = Math.max(2, Math.ceil(skyBottom - bounds.top + 4));
    const cardBottom = Math.min(Math.floor(innerHeight - bounds.top - 4), height - 2);
    // A partly scrolled phone plot can lose the space for five rows. Use
    // the chart's own SVG gutters for a two-column arrangement, without
    // placing tickets over the sticky header or outside the chart figure.
    const frame =
      cardBottom - cardTop < 260 && innerWidth < 640 ? svg?.getBoundingClientRect() : null;
    const axisRight = svg?.querySelector('.y-axis-label')?.getBoundingClientRect().right ?? 0;
    const leftEdge = frame ? Math.max(axisRight + 3, frame.left) - bounds.left : 0;
    const rightEdge = frame ? Math.min(innerWidth, frame.right) - bounds.left : width;
    const base = frame ? Math.max(height, frame.bottom - bounds.top) : height;
    map.style.transform = `translate(${bounds.left + leftEdge}px,${bounds.top}px)`;
    map.setAttribute('width', String(rightEdge - leftEdge));
    map.setAttribute('height', String(base));
    map.setAttribute('viewBox', `${leftEdge} 0 ${rightEdge - leftEdge} ${base}`);
    const zh = document.documentElement.lang.startsWith('zh');
    const tray = document.querySelector<SVGSVGElement>('[data-journey] .ghibli-parcel-tickets');
    const trayWidth = tray?.getBoundingClientRect().width ?? 0;
    const key = [
      ax,
      ay,
      bx,
      by,
      width,
      height,
      cardTop,
      cardBottom,
      leftEdge,
      rightEdge,
      String(zh),
      trayWidth,
      now.run,
      ...this.fares,
    ]
      .map((n) => (typeof n === 'number' ? Math.round(n * 10) : n))
      .join('/');
    if (key === this.signature && (!tray || tray.childElementCount > 0)) return;
    this.signature = key;
    map.replaceChildren();
    tray?.replaceChildren();
    const num = (n: number, d = 2) =>
      Number(n.toFixed(d)).toLocaleString(zh ? 'zh' : 'en', { maximumFractionDigits: d });
    const occupied: { x: number; y: number; w: number }[] = [];
    const leads = make('g');
    const titles = make('g', { 'aria-hidden': 'true' });
    map.append(leads, titles);
    const badge = (
      id: keyof typeof drawings | 'gold',
      x: number,
      y: number,
      caption: string,
      ink: string,
      delta?: number[],
    ) => {
      const w = Math.min(width - 4, Math.max(78, caption.length * 5.6 + 12)),
        h = 28;
      // Pack each full-size actor and its ticket as one object. Give the
      // selected sample a separate anchor even when five readings share it.
      const span = w + 61;
      const sites = [];
      for (let row = frame ? 0 : -5; row <= (frame ? 2 : 5); row++) {
        for (const reverse of [false, true]) {
          for (const col of frame ? [0, 1] : [0, -1, 1]) {
            const left = frame
              ? col
                ? rightEdge - span - 2
                : leftEdge + 2
              : clamp(x - (reverse ? span - 25 : 25) + col * (span + 4), 2, width - span - 2);
            const top = frame
              ? cardTop + row * 51
              : clamp(y - 24 + row * 51, cardTop, cardBottom - 48);
            const actorX = left + (reverse ? span - 50 : 0);
            // Reserve the two measured stops and their delivery route. A ticket
            // may sit nearer another run; it must not cover either pinned stop.
            const protectedStops = [
              [ax, ay],
              [bx, by],
            ];
            const coversStop = protectedStops.some(
              ([px, py]) =>
                px >= left - 10 && px <= left + span + 10 && py >= top - 10 && py <= top + 58,
            );
            let crossesFlight = 0;
            if (b && innerWidth < 640)
              for (let step = 1; step < 8; step++) {
                const f = step / 8,
                  px = ax + (bx - ax) * f,
                  py = ay + (by - ay) * f;
                if (px >= left - 5 && px <= left + span + 5 && py >= top - 5 && py <= top + 53)
                  crossesFlight++;
              }
            const overlap = occupied.reduce(
              (sum, o) =>
                sum +
                Math.max(0, Math.min(left + span + 2, o.x + o.w + 2) - Math.max(left, o.x)) *
                  Math.max(0, 50 - Math.abs(top - o.y)),
              0,
            );
            sites.push({
              left,
              top,
              actorX,
              reverse,
              score:
                Number(coversStop) * 1e12 +
                crossesFlight * 1e8 +
                overlap * 10000 +
                Math.hypot(actorX + 25 - x, top + 20 - y),
            });
          }
        }
      }
      const slot = occupied.length;
      const site = tray
        ? {
            left: slot % 2 ? trayWidth - w - 50 : 1,
            actorX: slot % 2 ? trayWidth - w - 50 : 1,
            top: Math.floor(slot / 2) * 50 + 1,
            reverse: false,
          }
        : sites.reduce((best, s) => (s.score < best.score ? s : best));
      occupied.push({ x: site.left, y: site.top, w: span });
      const spot = { x: site.left + (tray ? 49 : site.reverse ? 0 : 61), y: site.top + 10 };
      const fx = site.actorX + 2,
        fy = site.top + 2;
      const g = make('g', { 'data-plot-story': id });
      if (tray) {
        tray.append(g);
        tray.setAttribute('height', String(site.top + 50));
      } else titles.before(g);
      if (!tray)
        leads.append(
          make('path', {
            d: `M${x},${y}L${fx + 23},${fy + 18}`,
            fill: 'none',
            stroke: ink,
            'stroke-width': 1.4,
            'stroke-dasharray': '3 2',
          }),
          make('circle', { cx: x, cy: y, r: 3.5, fill: ink, stroke: '#fff8dd' }),
        );
      g.append(
        make('path', {
          d: `M${site.reverse ? spot.x + w : spot.x},${site.top + 20}H${site.reverse ? fx : fx + 46}`,
          stroke: ink,
          'stroke-width': 2.5,
        }),
      );
      const figure = make('g', {
          transform: `translate(${fx} ${fy})`,
        }),
        actor = make('g');
      actor.append(
        make('ellipse', {
          'data-halo': id,
          cx: 23,
          cy: 18,
          rx: 24,
          ry: 18.5,
          fill: '#fff8e4',
          stroke: ink,
          'stroke-width': 2,
        }),
      );
      if (id === 'gold')
        actor.append(
          make('image', {
            href: '/decorative/ghibli/sprites/noface-offer.webp',
            width: 46,
            height: 46,
          }),
          make('ellipse', { cx: 38, cy: 27, rx: 5, ry: 3, fill: '#ffcd38', stroke: '#98621f' }),
        );
      else {
        const portrait = { wind: 'nausicaa', violin: 'baron', ruler: 'arrietty', dock: 'porco' }[
          id
        ];
        const art = make('image', {
          href: `/decorative/ghibli/stills/portrait-${portrait}.webp`,
          width: 46,
          height: 46,
          'data-film-portrait': portrait,
        });
        actor.append(art);
      }
      if (id === 'wind' && now.median && now.tail) {
        const ratio = now.tail / now.median;
        for (const [i, angle] of [
          48,
          Math.max(-14, 48 - 16 * Math.log2(Math.max(1, ratio))),
        ].entries())
          actor.append(
            make('path', {
              d: `M0 0l15 -3 -1 5 -14 1z`,
              transform: `translate(${26 + i * 2} ${8 + i * 5}) rotate(${angle})`,
              fill: i ? '#c35a37' : '#427880',
              stroke: '#fff1bf',
              'stroke-width': 1,
            }),
          );
      }
      if (id === 'violin')
        for (const [i, d] of [now.median, now.tail].entries()) {
          const bow = make('path', {
            d: `M${30 + i * 4} 12l9 9`,
            stroke: i ? '#823821' : '#bd862b',
            'stroke-width': 2,
            class: 'ghibli-plot-bow',
          });
          bow.style.setProperty(
            '--bow-time',
            `${Math.max(0.18, (2 * (d ?? 1)) / (now.tail ?? 1))}s`,
          );
          actor.append(bow);
        }
      if (delta && !tray) {
        actor.style.setProperty('--trip-x', `${delta[0]}px`);
        actor.style.setProperty('--trip-y', `${delta[1]}px`);
        actor.classList.add(id === 'gold' ? 'ghibli-gold-walk' : 'ghibli-plane-flight');
      }
      figure.append(actor);
      g.append(figure);
      g.append(
        make('rect', {
          x: spot.x,
          y: spot.y,
          width: w,
          height: h,
          rx: 5,
          fill: '#fff8e4',
          stroke: ink,
        }),
      );
      const label = make('text', {
        x: spot.x + w / 2,
        y: spot.y + 23,
        'text-anchor': 'middle',
        fill: '#29392d',
        'font-size': 10,
        'font-family': 'system-ui',
      });
      label.textContent = caption;
      const title = make('text', {
        x: spot.x + w / 2,
        y: spot.y + 10,
        'text-anchor': 'middle',
        fill: ink,
        'font-size': 9,
        'font-weight': 700,
        'font-family': 'system-ui',
      });
      title.textContent = {
        wind: zh ? '风之谷' : 'NAUSICAÄ',
        violin: zh ? '地球屋' : 'THE BARON',
        ruler: zh ? '阿莉埃蒂' : 'ARRIETTY',
        dock: zh ? '波鲁克' : 'PORCO',
        gold: zh ? '无脸男' : 'NO-FACE',
      }[id];
      g.append(title, label);
      for (const e of [g.querySelector('rect'), title, label]) {
        if (!e) continue;
        const uuid = `ghibli-ticket-${id}-${e === title ? 'name' : e === label ? 'value' : 'paper'}`;
        e.id = uuid;
        if (!tray) titles.append(make('use', { href: `#${uuid}` }));
      }
    };
    if (now.median && now.tail) {
      badge(
        'wind',
        ax,
        ay,
        `${formatHoverValue(now.median)} / ${formatHoverValue(now.tail)} s`,
        '#347e7c',
      );
      badge(
        'violin',
        ax,
        ay,
        `${zh ? '运弓' : 'Duet'} ${num(now.tail / now.median, 1)}×`,
        '#946234',
      );
    }
    if (!b || !prior) return;
    if (prior.median && now.median) {
      const delta = now.median - prior.median;
      map.prepend(
        make('path', { d: `M${bx},${by}L${ax},${ay}`, stroke: '#634d32', 'stroke-width': 6 }),
        make('path', {
          d: `M${bx},${by}L${ax},${ay}`,
          stroke: '#edce84',
          'stroke-width': 4,
          'stroke-dasharray': '4 1',
        }),
      );
      badge(
        'ruler',
        (ax + bx) / 2,
        (ay + by) / 2,
        `Δ ${delta < 0 ? '−' : delta > 0 ? '+' : ''}${formatHoverValue(Math.abs(delta))} s`,
        '#ab5740',
      );
    }
    const trip = (id: 'dock' | 'gold', wins: boolean, label: string, color: string) => {
      const x = wins ? ax : bx,
        y = wins ? ay : by;
      badge(id, x, y, label, color, [(wins ? bx : ax) - x, (wins ? by : ay) - y]);
    };
    if (now.energy && prior.energy && now.energy !== prior.energy)
      trip(
        'dock',
        now.energy < prior.energy,
        `${num(Math.min(now.energy, prior.energy))} J/tok`,
        '#a13e31',
      );
    const [f, p] = this.fares;
    if (f !== null && p !== null && f !== p)
      trip('gold', f > p, `${num(Math.max(f, p) / 1e6, 2)}M tok/$`, '#987323');
  }
}

export function runStories(host: HTMLElement, now: FlightReading, prior: FlightReading | null) {
  const zh = document.documentElement.lang.startsWith('zh');
  const number = (v: number) =>
    new Intl.NumberFormat(zh ? 'zh' : 'en', { maximumSignificantDigits: 4 }).format(v);
  const add = (type: keyof typeof drawings, title: string, values: string) => {
    const row = document.createElement('div');
    row.className = 'ghibli-flight-reading';
    row.dataset.story = type;
    const icon = document.createElement('span');
    icon.setAttribute('aria-hidden', 'true');
    icon.innerHTML = `<svg viewBox="0 0 64 48" fill="none" stroke="#54483a" stroke-width="1.5" stroke-linejoin="round">${drawings[type]}</svg>`;
    const caption = document.createElement('span'),
      name = document.createElement('strong'),
      reading = document.createElement('span');
    name.textContent = title;
    reading.textContent = values;
    caption.append(name, reading);
    row.append(icon, caption);
    host.append(row);
    return caption;
  };
  if (now.median !== null && now.tail !== null) {
    const values = `P50 ${formatHoverValue(now.median)} s · P99 ${formatHoverValue(now.tail)} s`;
    const wind = add(
      'wind',
      zh ? '娜乌西卡的风之谷测风旗' : 'Nausicaä reads the Valley winds',
      values,
    );
    const bow = add(
      'violin',
      zh ? '地球屋：小提琴为等待时长运弓' : 'Whisper of the Heart: the workshop duet',
      zh
        ? `尾音运弓为中位音的 ${number(now.tail / now.median)} 倍`
        : `Tail bow: ${number(now.tail / now.median)}× the median bow`,
    );
    for (const [el, kind] of [
      [wind, 'sock'],
      [bow, 'bow'],
    ] as const) {
      const scale = document.createElement('span');
      scale.className = `ghibli-${kind}-pair`;
      scale.setAttribute('aria-hidden', 'true');
      for (const v of [now.median, now.tail]) {
        const ink = document.createElement('i');
        const fraction = v / Math.max(now.median, now.tail);
        ink.style.width = `${100 * fraction}%`;
        ink.style.setProperty('--bow-time', `${Math.max(0.12, 2 * fraction)}s`);
        scale.append(ink);
      }
      el.append(scale);
    }
  }
  if (!prior || !now.workload || prior.workload !== now.workload || prior.run === now.run) return;
  if (prior.median !== null && now.median !== null) {
    const delta = now.median - prior.median;
    const ruler = add(
      'ruler',
      zh ? '阿莉埃蒂借来的一毫秒' : 'Arrietty borrows a millisecond',
      `${formatHoverValue(prior.median)} → ${formatHoverValue(now.median)} s · Δ ${delta < 0 ? '−' : delta > 0 ? '+' : ''}${formatHoverValue(Math.abs(delta))} s`,
    );
    const tape = document.createElement('span'),
      marker = document.createElement('i');
    tape.className = 'ghibli-borrowed-ruler';
    tape.setAttribute('aria-hidden', 'true');
    const extent = Math.max(prior.median, now.median);
    marker.style.setProperty('--from', `${(prior.median / extent) * 100}%`);
    marker.style.setProperty('--to', `${(now.median / extent) * 100}%`);
    tape.append(marker);
    ruler.append(tape);
  }
  if (prior.energy !== null && now.energy !== null && prior.energy !== now.energy)
    add(
      'dock',
      zh ? '波鲁克在省油码头降落' : 'Porco lands at the thriftier dock',
      `${zh ? '并发' : 'conc'} ${prior.conc}: ${prior.energy.toFixed(2)} J/tok · ${zh ? '并发' : 'conc'} ${now.conc}: ${now.energy.toFixed(2)} J/tok · ${zh ? '降落于并发' : 'lands at conc'} ${now.energy < prior.energy ? now.conc : prior.conc}`,
    );
}
