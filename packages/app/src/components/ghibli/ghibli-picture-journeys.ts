import type { CanvasPointLayerElement } from '@/lib/d3-chart/layers/canvas-points';
import { plotBounds } from '@/lib/d3-chart/plot-bounds';
import { asset } from './ghibli-prefs';
import { selectedRun } from './ghibli-selected-runs';
import { filmRunLabel } from './ghibli-reading-labels';
import {
  castNear,
  featureSeat,
  featuredSeat,
  separateTicket,
  guestRoutes,
} from './ghibli-feature-seat';
import { filmItinerary, itineraries, type Itinerary } from './ghibli-film-itineraries';
import type { formatHoverValue, formatNumber } from './ghibli-panel-readings';

type Reading =
  | 'destination'
  | 'umbrella'
  | 'parcel'
  | 'konpeito'
  | 'seaplane'
  | 'dial'
  | 'bridge'
  | 'crest'
  | 'wolf';
type Journey = Reading | Itinerary;
const isItinerary = (key: Journey): key is Itinerary => Object.hasOwn(itineraries, key);
const metric = (axis: string) =>
  document.querySelector<HTMLElement>(`[data-testid=${axis}axis-metric-selector]`)?.dataset.value;
interface Datum {
  x: number;
  y: number;
  hwKey: string;
  precision: string;
  conc: number;
  p99_ttft?: number;
  median_ttft?: number;
}
interface Stop {
  clientX: number;
  clientY: number;
  datum: Datum;
  color: string;
}
const frames: Record<Reading, string> = {
  destination: 'catbus-stop',
  umbrella: 'rainy-stop',
  parcel: 'parcel-flight',
  konpeito: 'candy-trail',
  seaplane: 'porco-cockpit',
  dial: 'moving-door',
  bridge: 'bridge-breath',
  crest: 'running-crest',
  wolf: 'wolf-watch',
};
const actors: Record<Reading, string> = {
  destination: 'catbus',
  umbrella: 'totoro-umbrella',
  parcel: 'kiki-airmail',
  konpeito: 'soot-konpeito',
  seaplane: 'porco-seaplane',
  dial: 'castle-walk',
  bridge: 'haku',
  crest: 'ponyo-wave',
  wolf: 'san-wolf',
};
const names: Record<Reading, [string, string]> = {
  destination: ['Catbus · last stop', '猫巴士 · 终点站'],
  umbrella: ['Totoro · under the umbrella', '龙猫 · 雨伞下'],
  parcel: ['Kiki’s Delivery Service · signed parcel', '魔女宅急便 · 差值包裹'],
  konpeito: ['Susuwatari · the candy trail', '煤球精灵 · 金平糖小径'],
  seaplane: ['Porco Rosso · the Adriatic run', '红猪 · 亚得里亚海航线'],
  dial: ['Howl · turn the door dial', '哈尔 · 转动门盘'],
  bridge: ['Haku · hold your breath', '白龙 · 屏住呼吸'],
  crest: ['Ponyo · run on the crest', '波妞 · 踏浪而行'],
  wolf: ['San and the wolf · guard the outlier', '小桑与山犬 · 守护离群点'],
};
const root = '[data-testid="d3-chart-svg"]',
  ns = 'http://www.w3.org/2000/svg';
const key = (d: Datum) => JSON.stringify([d.hwKey, d.precision, d.conc, d.x, d.y]);
const units = (s: SVGSVGElement, axis: string) =>
  /[(（](?<unit>[^()（）]*)[)）]\s*$/u.exec(
    s.querySelector(`.${axis}-axis-label`)?.textContent ?? '',
  )?.groups?.unit ??
  s.querySelector(`.${axis}-axis-label`)?.textContent ??
  '';
const clamp = (v: number, lo: number, hi: number) => Math.max(lo, Math.min(hi, v));
function tail<T>(a: T[]): T {
  return a.at(-1) ?? a[0];
}

/** Each itinerary points to the live canvas data. No content is inserted into the exported SVG. */
export class PictureJourneys {
  private pins: string[] = [];
  private kind: Journey | null = null;
  private hardware = '';
  private host: HTMLDivElement | null = null;
  private timer = 0;
  private laneFrame = 0;
  private until = 0;
  private waitingForRoom = false;
  private stamp = '';
  private chooser = false;
  private beforeReset = 0;
  private ledger = new Map<string, { label: string; n: number }>();
  private previousSeries = new Map<string, number>();
  private measuredSeries = new Map<string, number>();
  private toggles = 0;
  private highlight: (() => void) | null = null;
  private lost = { label: '', n: 0 };
  private nextFilter: 'caravan' | 'arrow' | 'ascent' | 'shells' | 'sky' | null = null;
  private precisionRuns = new Set<string>();
  private precisionSignature = '';
  private precisionSince = 0;
  private lastScaleAt = 0;
  private scaleReturn = false;
  private readonly layer: HTMLElement;
  private readonly cue: (key: Itinerary) => void;
  private readonly replacePlate: () => void;
  private formatReading?: typeof formatHoverValue;
  private formatCount?: typeof formatNumber;
  private awaitingFormatter = false;
  private readonly castOffsets = new Map<
    HTMLElement,
    { x: number; y: number; left: string; top: string }
  >();
  private cued = false;
  constructor(layer: HTMLElement, cue: (key: Itinerary) => void, replacePlate: () => void) {
    this.cue = cue;
    this.replacePlate = replacePlate;
    this.layer = layer;
  }
  private open(kind: Journey, hardware = '') {
    this.replacePlate();
    this.clear(kind === 'bridge');
    this.kind = kind;
    this.hardware = hardware;
    this.cued = false;
    this.until = performance.now() + 45000;
    this.timer = window.setTimeout(() => this.draw(), kind === 'bridge' ? 1400 : 240);
  }
  repositionWithPlot() {
    if (this.host?.isConnected || this.waitingForRoom) this.draw();
  }
  rememberBridgeDeparture() {
    const svg = document.querySelector<SVGSVGElement>(root);
    // Stock draws a hit circle for every interactive point even a radius
    // beyond the plot. An explicitly empty, already-drawn path therefore
    // has no points in the plot; don't build a snapshot just to count zero.
    const layer = svg?.querySelector<CanvasPointLayerElement>('.canvas-point-layer');
    if (layer?.querySelector('path.dot-hit-area')?.getAttribute('d') === '') {
      this.beforeReset = 0;
      return;
    }
    const box = svg && plotBounds(svg);
    this.beforeReset = box
      ? (layer?.scatterPoints?.() ?? []).filter((q) => selectedRun(q, box)).length
      : 0;
  }
  control(target: Element) {
    if (target.closest('[data-testid=quick-filter-best-per-sku]')) {
      this.open('lookout');
      return;
    }
    if (
      target.closest(
        '[data-testid=inference-run-context] [data-slot=date-field] > .grid > button:not([aria-haspopup]):not(:disabled)',
      )
    ) {
      this.open('catch');
      return;
    }
    const option = target.closest<HTMLElement>('button[data-testid^="quick-filter-"]')?.dataset
      .testid;
    const feature = {
      vendor: 'riverstep',
      framework: 'palace',
      deployment: 'boat',
      spec: 'nursery',
      power: 'antlers',
      topology: 'kitchen',
    } as const;
    const group = option?.split('-')[2];
    if (group && Object.hasOwn(feature, group)) {
      this.open(feature[group as keyof typeof feature]);
      return;
    }
    if (
      target.closest(
        '[data-testid=model-selector],[data-testid=gpu-multiselect],[data-testid=yaxis-metric-selector],[data-testid=xaxis-metric-selector],[data-testid=scale-type-selector],[data-testid=precision-multiselect],[data-testid=scenario-selector],[data-testid^=quick-filter-],#date-picker',
      )
    ) {
      this.clear();
      this.replacePlate();
      this.chooser = false;
      this.nextFilter = null;
    }
    if (target.closest('[data-testid=model-selector]')) this.nextFilter = 'caravan';
    if (target.closest('[data-testid=gpu-multiselect]')) this.nextFilter = 'arrow';
    if (target.closest('[data-testid=scenario-selector]')) this.nextFilter = 'sky';
    if (target.closest('[data-testid=yaxis-metric-selector]')) this.nextFilter = 'ascent';
    if (target.closest('[data-testid=precision-multiselect]')) {
      const src = document.querySelector<SVGSVGElement>(root);
      const b = src && plotBounds(src);
      this.precisionRuns = new Set(
        (
          src?.querySelector<CanvasPointLayerElement>('.canvas-point-layer')?.scatterPoints?.() ??
          []
        )
          .filter((q) => b && selectedRun(q, b))
          .map((q) => key(q.datum as Datum)),
      );
      this.nextFilter = 'shells';
    }
    if (
      this.nextFilter &&
      target.closest('[role=option],[role=menuitemcheckbox],[cmdk-item],[data-select-option]')
    ) {
      this.open(this.nextFilter);
      this.nextFilter = null;
      this.chooser = false;
      return;
    }
    if (
      target.closest(
        '[data-testid=precision-multiselect],[data-testid=xaxis-metric-selector],[data-testid=scale-type-selector]',
      )
    )
      this.chooser = true;
    if (this.chooser && target.closest('[role=option]')) {
      this.open('dial');
      this.chooser = false;
      return;
    }
    const node = target.closest<HTMLElement>('label,button,input,[role=switch]');
    if (!node) return;
    const id = (node as HTMLLabelElement).htmlFor || node.id;
    if (node.matches('[data-testid=point-details-close]') && this.pins.length > 0)
      this.open('scarecrow');
    else if (id === 'scatter-line-labels') this.open('railway');
    else if (id === 'scatter-framework-label') this.open('lift');
    else if (id === 'scatter-offloading-label') this.open('march');
    else if (id === 'scatter-concurrency-labels') this.open('stride');
    else if (id === 'scatter-gradient-labels') this.open('ham');
    else if (id === 'scatter-perf-ruler') this.open('banquet');
    else if (id === 'scatter-point-labels') this.open('umbrella');
    else if (id === 'scatter-hide-non-optimal') this.open('konpeito');
    else if (id === 'scatter-log-scale') {
      const now = performance.now();
      if (now - this.lastScaleAt > 180) {
        this.open(this.scaleReturn ? 'current' : 'seaplane');
        this.scaleReturn = !this.scaleReturn;
      }
      this.lastScaleAt = now;
    } else if (id.endsWith('-pareto-frontier')) this.open('crest');
    else if (id === 'scatter-high-contrast') this.open('wolf');
    else if (id === 'scatter-parallelism-labels') this.open('dial');
    else if (node.matches('[data-testid=zoom-reset-button]')) {
      this.open('bridge');
    } else if (
      node.matches('label') &&
      id.startsWith('checkbox-') &&
      node.closest('[data-testid=chart-legend]')
    ) {
      this.toggles++;
      this.previousSeries.clear();
      for (const [hw, n] of this.measuredSeries) this.previousSeries.set(hw, n);
      const snapshot = new Map<string, number>();
      const prior =
        document
          .querySelector<SVGSVGElement>(root)
          ?.querySelector<CanvasPointLayerElement>('.canvas-point-layer')
          ?.scatterPoints?.() ?? [];
      for (const p of prior) {
        if (selectedRun(p)) {
          const hw = (p.datum as Datum).hwKey;
          snapshot.set(hw, (snapshot.get(hw) ?? 0) + 1);
        }
      }
      for (const [hw, n] of snapshot) this.previousSeries.set(hw, n);
      const old = prior.filter(
        (q) => selectedRun(q) && id.endsWith(`-${(q.datum as Datum).hwKey}`),
      ).length;
      this.lost = { label: node.textContent?.trim() ?? id, n: old };
      this.open('destination', id);
    }
  }
  pin(d: Datum) {
    const k = key(d);
    if (this.pins.at(-1) === k) return;
    this.pins = [...this.pins.slice(-1), k];
    if (this.pins.length === 2) this.open('parcel');
    else this.open('invitation');
  }
  private castRelease: number | undefined;
  private readonly nearby = new Set<Element>();
  clear(afterStockPaint = false) {
    this.waitingForRoom = false;
    window.clearTimeout(this.castRelease);
    delete this.layer.dataset.ghibliJourney;
    for (const el of this.nearby) el.classList.remove('ghibli-near-feature');
    this.nearby.clear();
    if (afterStockPaint) this.castRelease = window.setTimeout(() => this.restoreCastSeats(), 650);
    else this.restoreCastSeats();
    featuredSeat.rider = null;
    featuredSeat.onArrival = null;
    window.clearTimeout(this.timer);
    cancelAnimationFrame(this.laneFrame);
    this.kind = null;
    this.host?.remove();
    this.host = null;
    this.highlight = null;
    this.stamp = '';
    this.precisionSignature = '';
    this.precisionSince = 0;
  }
  private restoreCastSeats() {
    for (const [actor, offset] of this.castOffsets) {
      actor.style.marginLeft = offset.left;
      actor.style.marginTop = offset.top;
    }
    this.castOffsets.clear();
  }
  private draw() {
    window.clearTimeout(this.timer);
    let k = this.kind;
    if (!k || performance.now() > this.until) {
      this.clear();
      return;
    }
    this.timer = window.setTimeout(() => this.draw(), 240);
    // Load the pinned panel's own formatter only on a real chart journey.
    // In particular, displayed power uses whole, grouped watts rather than
    // the compact suffixes used for prices and throughput.
    if (!this.formatReading || !this.formatCount) {
      if (!this.awaitingFormatter) {
        this.awaitingFormatter = true;
        void import('./ghibli-panel-readings').then(
          (printers) => {
            this.formatReading = printers.formatHoverValue;
            this.formatCount = printers.formatNumber;
            if (this.kind) this.draw();
          },
          () => {
            this.awaitingFormatter = false;
          },
        );
      }
      return;
    }
    const xMetric = metric('x'),
      yMetric = metric('y'),
      format = this.formatReading,
      count = this.formatCount;
    const panelNumber = (n: number, field: 'x' | 'y' | 'conc' | 'plain' | 'count' = 'y') =>
      field === 'count' || field === 'conc'
        ? count(n)
        : format(n, field === 'x' ? xMetric : field === 'y' ? yMetric : undefined);
    const signed = (v: number) => `${v < 0 ? '−' : v > 0 ? '+' : ''}${panelNumber(Math.abs(v))}`;
    const svg = document.querySelector<SVGSVGElement>(root),
      b = svg && plotBounds(svg);
    const headerEdge = Math.max(
      4,
      (document.querySelector('header[data-testid="header"]')?.getBoundingClientRect().bottom ??
        0) + 4,
    );
    // A mobile quick-filter can leave only the last few pixels of the plot
    // below the sticky header. Keep the requested journey armed: the caption
    // and its rider board together when their run comes into view.
    this.waitingForRoom =
      !b ||
      Math.min(b.right, innerWidth) - Math.max(b.left, 0) < 26 ||
      Math.min(b.bottom, innerHeight) - Math.max(b.top, headerEdge) < 26;
    if (!svg || !b || this.waitingForRoom) {
      this.highlight = null;
      featuredSeat.onArrival = null;
      this.host?.remove();
      delete this.layer.dataset.ghibliJourney;
      this.restoreCastSeats();
      this.host = null;
      this.stamp = '';
      return;
    }
    const a = (
      svg.querySelector<CanvasPointLayerElement>('.canvas-point-layer')?.scatterPoints?.() ?? []
    )
      .filter((q) => selectedRun(q, b))
      .map((q) => ({ ...q, datum: q.datum as Datum }))
      .filter((q) => Number.isFinite(q.datum.x) && Number.isFinite(q.datum.y));
    if (
      a.length === 0 ||
      document.querySelector('[data-testid=quick-filters-dialog][data-state=open]')
    ) {
      this.host?.remove();
      delete this.layer.dataset.ghibliJourney;
      this.restoreCastSeats();
      this.host = null;
      this.stamp = '';
      return;
    }
    this.measuredSeries.clear();
    for (const q of a)
      this.measuredSeries.set(q.datum.hwKey, (this.measuredSeries.get(q.datum.hwKey) ?? 0) + 1);
    const zh = document.documentElement.lang.startsWith('zh'),
      run = (p: Stop) => filmRunLabel(p.datum.hwKey, p.datum.precision, p.datum.conc, zh),
      yu = units(svg, 'y');
    let stops: Stop[], caption: string;
    const stolen =
      k === 'destination' && this.toggles > 1
        ? [...this.previousSeries].find(([hw]) => !a.some((p) => p.datum.hwKey === hw))
        : undefined;
    if (stolen) {
      const [hw, n] = stolen,
        l = [
          ...document.querySelectorAll<HTMLLabelElement>('[data-testid=chart-legend] label'),
        ].find((el) => el.htmlFor.endsWith(`-${hw}`));
      this.lost = { label: l?.textContent?.trim() || hw, n };
      this.ledger.set(l?.htmlFor || hw, this.lost);
      k = 'contract';
    }
    const ya = svg.querySelector('.y-axis-label')?.textContent?.trim() || yu;
    if (
      k === 'destination' &&
      !a.some((q) => this.hardware.endsWith(`-${q.datum.hwKey}`)) &&
      this.lost.n
    ) {
      this.ledger.set(this.hardware, this.lost);
      k = 'contract';
    }
    let tag = '',
      rain = 0,
      dial = '';
    if (isItinerary(k)) {
      const spec = filmItinerary(
        k,
        a,
        a.find((q) => key(q.datum) === this.pins.at(-1)),
        this.lost.label,
        this.lost.n,
        zh,
        ya,
        yu,
        run,
        units(svg, 'x'),
        k === 'shells'
          ? this.precisionRuns.difference(new Set(a.map((p) => key(p.datum)))).size
          : 0,
        panelNumber,
      );
      if (!spec) return;
      ({ stops, caption, tag } = spec);
    } else if (k === 'destination') {
      const line = a
        .filter((q) => this.hardware.endsWith(`-${q.datum.hwKey}`))
        .sort((x, y) => x.datum.x - y.datum.x);
      if (line.length === 0) return;
      const end = tail(line);
      stops = line;
      tag = `${run(end).split(' · ')[0]} · ${panelNumber(end.datum.y)} ${yu}`;
      caption = `${run(end)} · ${zh ? '终点' : 'terminus'} ${panelNumber(end.datum.y)} ${yu}`;
      if (this.ledger.has(this.hardware))
        caption += zh
          ? ` · 汤婆婆归还名字：${this.ledger.get(this.hardware)?.label}`
          : ` · Yubaba returns the name: ${this.ledger.get(this.hardware)?.label}`;
    } else if (k === 'umbrella') {
      const q = a
        .filter((p) => Number.isFinite(p.datum.p99_ttft) && Number.isFinite(p.datum.median_ttft))
        .sort((x, y) => Number(y.datum.p99_ttft) - Number(x.datum.p99_ttft))[0];
      if (!q) return;
      stops = [q];
      rain = Number(q.datum.p99_ttft) - Number(q.datum.median_ttft);
      caption = `${run(q)} · p99 ${panelNumber(Number(q.datum.p99_ttft), 'plain')} s − p50 ${panelNumber(Number(q.datum.median_ttft), 'plain')} s · ${zh ? '雨量' : 'rain'} ${panelNumber(rain, 'plain')} s`;
    } else if (k === 'parcel') {
      const pair = this.pins.map((id) => a.find((q) => key(q.datum) === id));
      if (!pair[0] || !pair[1]) return;
      stops = [pair[0], pair[1]];
      tag = `Δ ${signed(pair[1].datum.y - pair[0].datum.y)} ${yu}`;
      caption = `${zh ? '后一站减前一站' : 'second stop minus first'} · ${panelNumber(pair[1].datum.y)} − ${panelNumber(pair[0].datum.y)} = ${signed(pair[1].datum.y - pair[0].datum.y)} ${yu}`;
    } else if (k === 'konpeito') {
      const frontier = a
        .filter(
          (p) =>
            !a.some(
              (q) =>
                q.datum.x >= p.datum.x &&
                q.datum.y >= p.datum.y &&
                (q.datum.x > p.datum.x || q.datum.y > p.datum.y),
            ),
        )
        .sort((x, y) => x.datum.x - y.datum.x);
      if (frontier.length === 0) return;
      stops = frontier;
      caption = `${count(frontier.length)} ${zh ? '个东北向前沿实测点' : 'northeast frontier runs'} · ${zh ? '最后一颗糖' : 'last candy'} ${panelNumber(tail(frontier).datum.y)} ${yu}`;
    } else if (k === 'seaplane') {
      const line = [...a].sort((x, y) => x.datum.x - y.datum.x),
        q = tail(line);
      stops = [line[0], q];
      tag = `${panelNumber(q.datum.x, 'x')} ${units(svg, 'x')}`;
      caption = `${run(q)} · ${zh ? '最右侧的实测点' : 'rightmost measured run'} · X ${tag}`;
    } else if (k === 'bridge') {
      const q = [...a].sort((x, y) => x.datum.x - y.datum.x);
      stops = [q[0], tail(q)];
      tag = `${count(a.length)} ${zh ? '点' : 'runs'}`;
      caption = `${zh ? '过桥前' : 'before crossing'} ${count(this.beforeReset)} → ${zh ? '重置后' : 'after Reset'} ${tag} · Δ ${a.length > this.beforeReset ? '+' : ''}${count(a.length - this.beforeReset)}`;
    } else if (k === 'dial') {
      const groups = new Map<string, number>();
      for (const p of a) groups.set(p.datum.precision, (groups.get(p.datum.precision) ?? 0) + 1);
      const [mode, n] = [...groups].sort((x, y) => y[1] - x[1] || x[0].localeCompare(y[0]))[0];
      const q = a
        .filter((p) => p.datum.precision === mode)
        .sort((x, y) => y.datum.y - x.datum.y)[0];
      stops = [q];
      tag = `${mode.toUpperCase()} × ${count(n)}`;
      dial = mode;
      caption = `${tag} / ${count(a.length)} ${zh ? '个可见实测点 · 此精度的最高值' : 'visible runs · highest in this precision'} ${panelNumber(q.datum.y)} ${yu}`;
    } else if (k === 'crest') {
      const peaks = [...a].sort((x, y) => y.datum.y - x.datum.y || x.datum.x - y.datum.x),
        q = peaks[0];
      stops = [q];
      tag = `${panelNumber(q.datum.y)} ${yu}`;
      caption = `${run(q)} · ${zh ? '最高浪尖' : 'highest visible crest'} ${tag} · X ${panelNumber(q.datum.x, 'x')} ${units(svg, 'x')}`;
    } else {
      const vals = a.map((q) => q.datum.y).sort((x, y) => x - y),
        mid = (vals[Math.floor((vals.length - 1) / 2)] + vals[Math.floor(vals.length / 2)]) / 2,
        q = [...a].sort((x, y) => Math.abs(y.datum.y - mid) - Math.abs(x.datum.y - mid))[0];
      stops = [q];
      tag = `Δ ${signed(q.datum.y - mid)} ${yu}`;
      caption = `${run(q)} · ${zh ? '偏离中位数最远' : 'furthest from median'} ${panelNumber(mid)} ${yu} · ${tag}`;
    }
    if (k === 'shells') {
      const signature = JSON.stringify(a.map((p) => key(p.datum)).sort());
      if (signature !== this.precisionSignature) {
        this.precisionSignature = signature;
        this.precisionSince = performance.now();
        return;
      }
      if (performance.now() - this.precisionSince < 720) return;
    }
    const sig = JSON.stringify([
      k,
      caption,
      Math.round(b.top),
      Math.round(b.left),
      stops.map((p) => [Math.round(p.clientX), Math.round(p.clientY)]),
    ]);
    if (sig === this.stamp) {
      this.highlight?.();
      return;
    }
    this.stamp = sig;
    this.host?.remove();
    const h = document.createElement('div');
    h.className = 'ghibli-picture-journey no-export';
    h.dataset.journey = k;
    h.setAttribute('aria-hidden', 'true');
    this.layer.append(h);
    if (!this.host) this.replacePlate();
    this.host = h;
    this.layer.dataset.ghibliJourney = k;
    if (isItinerary(k) && !this.cued) {
      this.cued = true;
      this.cue(k);
    }
    const title = document.createElement('strong'),
      text = document.createElement('span'),
      label = document.createElement('div');
    label.className = 'ghibli-journey-caption';
    title.textContent = (isItinerary(k) ? itineraries[k] : names[k])[zh ? 1 : 0];
    if (zh && !isItinerary(k))
      caption += ` · ${k === 'seaplane' ? svg.querySelector('.x-axis-label')?.textContent || '' : k === 'umbrella' ? '首个词元延迟（秒）' : k === 'bridge' ? '可见实测点' : ya}`;
    text.textContent = caption;
    const frame = document.createElement('img');
    frame.src = asset(`stills/${isItinerary(k) ? itineraries[k][2] : frames[k]}.webp`);
    frame.alt = '';
    frame.className = 'ghibli-intertitle-still';
    label.append(frame, title, text);
    if ((k === 'parcel' || isItinerary(k)) && innerWidth < 640) {
      const tray = document.createElementNS(ns, 'svg');
      tray.classList.add('ghibli-parcel-tickets');
      tray.setAttribute('aria-hidden', 'true');
      label.append(tray);
    }
    h.append(label);
    const rect = svg.getBoundingClientRect();
    label.style.left = `${Math.max(4, rect.left + 3)}px`;
    label.style.maxWidth = `${Math.min(innerWidth - 8, 720, rect.width - 6)}px`;
    const captionHeight = label.getBoundingClientRect().height;
    const below = rect.bottom + 7;
    label.style.top = `${below + captionHeight <= innerHeight - 4 ? below : clamp(b.top - captionHeight - 6, headerEdge, innerHeight - captionHeight - 4)}px`;
    // Anchor the art to the data, clamping its centre just enough to keep the complete cutout visible.
    const coords = stops.map((p) => [p.clientX, p.clientY]),
      end = tail(coords),
      art = document.createElement('img');
    art.alt = '';
    art.src = asset(`sprites/${isItinerary(k) ? itineraries[k][3] : actors[k]}.webp`);
    art.className = 'ghibli-journey-cutout';
    const rider = document.createElement('div');
    rider.className = 'ghibli-journey-rider';
    rider.append(art);
    h.append(rider);
    featuredSeat.rider = rider;
    const phone = innerWidth < 640,
      aw = k === 'railway' ? (phone ? 118 : 169) : phone ? 106 : 164,
      ratio =
        k === 'railway'
          ? 3.42
          : k === 'invitation'
            ? 1.75
            : k === 'scarecrow'
              ? 1.03
              : k === 'ham' || k === 'crest'
                ? 1.33
                : k === 'destination'
                  ? 2.27
                  : k === 'seaplane'
                    ? 2.17
                    : k === 'parcel'
                      ? 1.93
                      : k === 'bridge'
                        ? 1.69
                        : k === 'wolf'
                          ? 1.95
                          : k === 'arrow' || k === 'contract'
                            ? 1.64
                            : k === 'konpeito'
                              ? 1.58
                              : 1.03,
      ah = Math.min(phone ? 108 : 160, aw / ratio);
    rider.style.width = `${aw}px`;
    rider.style.height = `${ah}px`;
    const pinTag =
      k === 'shells' ||
      k === 'destination' ||
      k === 'ham' ||
      k === 'invitation' ||
      k === 'railway' ||
      k === 'scarecrow';
    if (tag && !pinTag) {
      const ticket = document.createElement('b');
      ticket.className = 'ghibli-journey-tag';
      ticket.textContent = tag;
      rider.append(ticket);
    }
    if (k === 'umbrella') {
      const shower = document.createElement('span');
      shower.className = 'ghibli-journey-rain';
      const length = Math.min(48, 9 + 7 * Math.sqrt(Math.max(0, rain)));
      shower.style.setProperty('--drop', `${length}px`);
      shower.dataset.seconds = String(rain);
      rider.prepend(shower);
    }
    if (dial) {
      const palette: Record<string, string> = {
        fp8: '#ac4235',
        fp4: '#48774b',
        int8: '#ad791f',
        bf16: '#416b98',
      };
      const wheel = document.createElement('i');
      wheel.className = 'ghibli-journey-dial';
      wheel.style.setProperty('--dial-ink', palette[dial.toLowerCase()] ?? '#68568b');
      rider.append(wheel);
    }
    const place = (p: number[], w = aw, ht = ah) =>
      `translate(${clamp(p[0] - w / 2, b.left + 1, b.right - w - 1)}px,${clamp(p[1] - ht + 2, b.top + 1, b.bottom - ht - 1)}px)`;
    rider.style.transform = place(end);
    const near = castNear(b, h);
    const visibleBounds = {
      left: Math.max(b.left, 0),
      right: Math.min(b.right, innerWidth),
      top: Math.max(b.top, headerEdge),
      bottom: Math.min(b.bottom, innerHeight),
    };
    const reserved = [
      label,
      ...document.querySelectorAll('.ghibli-carrier-ticket,.known-issue-annotation'),
    ].map((el) => el.getBoundingClientRect());
    // Reserve room for the neighboring brush figure's next animation drawing.
    const castBox = ({ el, r }: { el: Element; r: DOMRect }) => {
      if (el.closest('.ghibli-cast-carrier')) {
        // The candy courier goes straight from the axis to the leading run and
        // back. Give that column to the courier throughout its flight.
        return new DOMRect(r.left - 4, b.top, r.width + 8, b.bottom - b.top + 10);
      }
      // The flying dragon can cross an entire resting sprite between two
      // compositor frames. Reserve its next drawing before choosing a side.
      const gap = el.closest('.ghibli-cast-haku')
        ? 52
        : el.closest('[data-chart-cast=soot-courier],[data-chart-cast=calcifer]')
          ? 32
          : 12;
      return new DOMRect(r.left - gap, r.top - gap, r.width + gap * 2, r.height + gap * 2);
    };
    const approach = () =>
      [...guestRoutes.values()]
        .flat()
        .filter(
          (r) =>
            r.right > visibleBounds.left &&
            r.left < visibleBounds.right &&
            r.bottom > visibleBounds.top &&
            r.top < visibleBounds.bottom,
        );
    const seatingBoxes = (items: typeof near) => [...items.map(castBox), ...approach()];
    const seat = (p: number[]) =>
      featureSeat(p, aw, ah, visibleBounds, seatingBoxes(near), true, reserved);
    const wheelAngle = (dy: number, dx: number) =>
      phone
        ? clamp(Math.atan2(dy, dx), (-Math.PI * 35) / 180, (Math.PI * 35) / 180)
        : Math.atan2(dy, dx);
    const railway = (p: number[], i: number) => {
      const prev = coords[Math.max(0, i - 1)],
        next = i ? p : (coords[1] ?? p);
      const theta = wheelAngle(next[1] - prev[1], next[0] - prev[0]),
        c = Math.cos(theta),
        s = Math.sin(theta);
      const hw = (Math.abs(c) * aw) / 2 + (Math.abs(s) * ah) / 2,
        hh = (Math.abs(s) * aw) / 2 + (Math.abs(c) * ah) / 2;
      const cx = clamp(p[0] + s * ah * 0.22, b.left + hw, b.right - hw),
        cy = clamp(p[1] - c * ah * 0.22, b.top + hh, b.bottom - hh);
      return `translate(${cx - aw / 2}px,${cy - ah / 2}px) rotate(${theta}rad)`;
    };
    let endSeat = seat(end);
    let trainPlatform: number[] | null = null;
    const trackHold = (target: number[] = end, cast = castNear(b, h)) => {
      const boxes = seatingBoxes(cast);
      let best = railway(end, coords.length - 1),
        bestPlatform: number[] | null = null,
        rank = Infinity,
        overlap = Infinity;
      for (let i = 1; i < coords.length; i++) {
        const start = coords[i - 1],
          dx = coords[i][0] - start[0],
          dy = coords[i][1] - start[1];
        const tangent = wheelAngle(dy, dx);
        for (const theta of [tangent]) {
          const cs = Math.cos(theta),
            sn = Math.sin(theta),
            w = Math.abs(cs) * aw + Math.abs(sn) * ah,
            ht = Math.abs(sn) * aw + Math.abs(cs) * ah;
          for (let t = 1; t >= 0; t -= 0.04)
            for (const side of phone ? [1, -1] : [1])
              for (const axle of [0, 0.22, -0.22, 0.42, -0.42]) {
                const cx = start[0] + t * dx + side * sn * ah * 0.4 + axle * aw * cs,
                  cy = start[1] + t * dy - side * cs * ah * 0.4 + axle * aw * sn,
                  x = cx - w / 2,
                  y = cy - ht / 2;
                const outside = Math.max(
                    0,
                    b.left - x,
                    b.top - y,
                    x + w - b.right,
                    y + ht - b.bottom,
                  ),
                  seatX = clamp(cx, visibleBounds.left + w / 2, visibleBounds.right - w / 2),
                  seatY = clamp(cy, visibleBounds.top + ht / 2, visibleBounds.bottom - ht / 2),
                  collision = Math.max(
                    0,
                    ...boxes.map(
                      (r) =>
                        (Math.max(
                          0,
                          Math.min(seatX + w / 2, r.right) - Math.max(seatX - w / 2, r.left),
                        ) *
                          Math.max(
                            0,
                            Math.min(seatY + ht / 2, r.bottom) - Math.max(seatY - ht / 2, r.top),
                          )) /
                        (w * ht),
                    ),
                  );
                const score =
                  outside * 140 +
                  Math.hypot(cx - seatX, cy - seatY) * 1e5 +
                  Math.max(0, collision - 0.005) * 1e6 +
                  Math.abs(tangent - theta) * 15 +
                  Math.hypot(cx - target[0], cy - target[1]);
                if (score < rank) {
                  rank = score;
                  overlap = collision;
                  bestPlatform = [seatX - aw / 2, seatY - ah / 2];
                  best = `translate(${seatX - aw / 2}px,${seatY - ah / 2}px) rotate(${theta}rad)`;
                }
              }
        }
      }
      // The platform connection can point back to the terminal, but the
      // railway carriage itself keeps the true direction of its segment.
      trainPlatform = overlap > 0.025 ? bestPlatform : null;
      return best;
    };
    rider.style.transform =
      k === 'railway' ? trackHold() : `translate(${endSeat[0]}px,${endSeat[1]}px)`;
    if (k === 'konpeito')
      for (const [i, xy] of coords.slice(0, -1).entries()) {
        const soot = rider.cloneNode(true) as HTMLDivElement;
        soot.style.width = '40px';
        soot.style.height = '28px';
        soot.dataset.candy = String(i + 1);
        soot.style.transform = place(xy, 40, 28);
        h.append(soot);
      }
    const departure = performance.now(),
      duration =
        coords.length > 1 && !matchMedia('(prefers-reduced-motion: reduce)').matches
          ? Math.min(3600, 1000 + coords.length * 220)
          : 0;
    const rail = document.createElementNS(ns, 'svg');
    rail.classList.add('ghibli-journey-rail');
    rail.style.left = `${b.left}px`;
    rail.style.top = `${b.top}px`;
    rail.setAttribute('width', String(b.right - b.left));
    rail.setAttribute('height', String(b.bottom - b.top));
    const path = document.createElementNS(ns, 'polyline');
    path.setAttribute('points', coords.map((p) => `${p[0] - b.left},${p[1] - b.top}`).join(' '));
    path.setAttribute('stroke', tail(stops).color);
    rail.append(path);
    for (const p of [coords[0], end]) {
      const pin = document.createElementNS(ns, 'circle');
      pin.setAttribute('cx', String(p[0] - b.left));
      pin.setAttribute('cy', String(p[1] - b.top));
      pin.setAttribute('r', '4');
      rail.append(pin);
    }
    h.prepend(rail);
    const tether = document.createElementNS(ns, 'line');
    tether.setAttribute('x1', String(end[0] - b.left));
    tether.setAttribute('y1', String(end[1] - b.top));
    tether.setAttribute('stroke', tail(stops).color);
    tether.setAttribute('stroke-width', '1.7');
    tether.setAttribute('stroke-dasharray', '3 2');
    rail.prepend(tether);
    if (pinTag) {
      const mark = document.createElement('b');
      mark.className = 'ghibli-journey-tag ghibli-point-fare';
      if (k === 'destination') {
        mark.style.width = 'max-content';
        mark.style.maxWidth = `${Math.min(240, b.right - b.left - 4)}px`;
        mark.style.whiteSpace = 'normal';
      }
      mark.dataset.anchor = `${end[0]},${end[1]}`;
      mark.textContent = tag;
      if (k === 'ham') {
        const ham = document.createElement('img');
        ham.alt = '';
        ham.src = asset('sprites/ham-slice.webp');
        mark.prepend(ham);
      }
      h.append(mark);
      const mr = mark.getBoundingClientRect();
      mark.style.left = `${clamp(end[0] + 8, b.left + 1, b.right - mr.width - 1)}px`;
      mark.style.top = `${clamp(end[1] + 7, b.top + 1, b.bottom - mr.height - 1)}px`;
      const ring = document.createElement('i');
      ring.className = 'ghibli-feature-pin';
      ring.style.left = `${end[0] - 6}px`;
      ring.style.top = `${end[1] - 6}px`;
      h.append(ring);
    }
    if (k === 'lift') {
      for (const p of stops) {
        const spark = document.createElement('img');
        spark.className = 'ghibli-rising-soul';
        spark.alt = '';
        spark.src = asset('sprites/warawara-2.webp');
        spark.style.left = `${clamp(p.clientX - 12, b.left, b.right - 24)}px`;
        spark.style.top = `${clamp(p.clientY - 24, b.top, b.bottom - 24)}px`;
        h.append(spark);
      }
    }
    if (k === 'shells') {
      const bowl = document.createElementNS(ns, 'svg');
      bowl.classList.add('ghibli-eggshells');
      const n = this.precisionRuns.difference(new Set(a.map((p) => key(p.datum)))).size;
      bowl.setAttribute(
        'viewBox',
        `0 0 ${Math.max(72, Math.ceil(Math.sqrt(n)) * 10)} ${Math.max(22, Math.ceil(n / Math.max(1, Math.ceil(Math.sqrt(n)))) * 8)}`,
      );
      const chips = document.createElementNS(ns, 'path');
      chips.setAttribute(
        'd',
        Array.from(
          { length: n },
          (_, i) =>
            `M${(i % Math.ceil(Math.sqrt(n))) * 10 + 1} ${Math.floor(i / Math.ceil(Math.sqrt(n))) * 8 + 1}l2 2 2-2 2 2 2-2q-3 10-8 0Z`,
        ).join(' '),
      );
      bowl.append(chips);
      rider.append(bowl);
    }
    this.highlight = () => {
      const items = castNear(b, h);
      const progress = duration ? Math.min(1, (performance.now() - departure) / duration) : 1,
        cursor = (coords.length - 1) * (0.5 - Math.cos(progress * Math.PI) / 2),
        start = coords[Math.floor(cursor)],
        finish = coords[Math.min(coords.length - 1, Math.ceil(cursor))],
        amount = cursor % 1,
        point = [
          start[0] + (finish[0] - start[0]) * amount,
          start[1] + (finish[1] - start[1]) * amount,
        ];
      if (progress < 1) {
        if (k === 'railway') rider.style.transform = trackHold(point, items);
        else {
          endSeat = featureSeat(point, aw, ah, visibleBounds, seatingBoxes(items), true, reserved);
          rider.style.transform = `translate(${endSeat[0]}px,${endSeat[1]}px)`;
        }
      }
      const rr = rider.getBoundingClientRect();
      if (k === 'destination' || k === 'shells') {
        const fare = h.querySelector<HTMLElement>('.ghibli-point-fare');
        if (fare) {
          const tr = fare.getBoundingClientRect(),
            left = clamp(rr.left + (rr.width - tr.width) / 2, b.left, b.right - tr.width),
            top = rr.bottom + tr.height + 4 <= b.bottom ? rr.bottom + 4 : rr.top - tr.height - 4;
          fare.style.left = `${left}px`;
          fare.style.top = `${clamp(top, b.top, b.bottom - tr.height)}px`;
        }
      }
      if (
        k === 'railway' &&
        progress === 1 &&
        seatingBoxes(items).some(
          (r) =>
            Math.max(0, Math.min(r.right, rr.right) - Math.max(r.left, rr.left)) *
              Math.max(0, Math.min(r.bottom, rr.bottom) - Math.max(r.top, rr.top)) >
            rr.width * rr.height * 0.025,
        )
      )
        rider.style.transform = trackHold();
      if (tether && k === 'railway') {
        tether.style.display = trainPlatform ? '' : 'none';
        if (trainPlatform) {
          tether.setAttribute('x1', String(point[0] - b.left));
          tether.setAttribute('y1', String(point[1] - b.top));
          tether.setAttribute(
            'x2',
            String(clamp(point[0], trainPlatform[0], trainPlatform[0] + aw) - b.left),
          );
          tether.setAttribute(
            'y2',
            String(clamp(point[1], trainPlatform[1], trainPlatform[1] + ah) - b.top),
          );
        }
      } else if (tether) {
        const max = Math.max(
          0,
          ...seatingBoxes(items).map(
            (r) =>
              (Math.max(0, Math.min(r.right, rr.right) - Math.max(r.left, rr.left)) *
                Math.max(0, Math.min(r.bottom, rr.bottom) - Math.max(r.top, rr.top))) /
              (aw * ah),
          ),
        );
        if (max >= 0.025 && progress === 1) {
          endSeat = featureSeat(end, aw, ah, visibleBounds, seatingBoxes(items), true, reserved);
          rider.style.transform = `translate(${endSeat[0]}px,${endSeat[1]}px)`;
        }
        tether.setAttribute('x1', String(point[0] - b.left));
        tether.setAttribute('y1', String(point[1] - b.top));
        tether.setAttribute('x2', String(clamp(point[0], endSeat[0], endSeat[0] + aw) - b.left));
        tether.setAttribute('y2', String(clamp(point[1], endSeat[1], endSeat[1] + ah) - b.top));
      }
      const current = art.getBoundingClientRect();
      for (const { el, r } of items) {
        // A resting character can move into an otherwise clear pocket between
        // animation drawings. Let it lean just far enough to share the plot,
        // retaining its original size, its animation and its full plot area.
        const actor =
          el instanceof HTMLImageElement && this.layer.contains(el) && !el.src.includes('/soot')
            ? el.closest<HTMLElement>(
                '.ghibli-cast,.ghibli-parade-rider,.ghibli-ponyo-surf,.ghibli-flight',
              )
            : null;
        if (actor) {
          // Use the unmirrored stage axes, not a local axis of the drawing
          // inside a rider facing left. Return to the measured track as soon
          // as its original footprint is clear again.
          const prev = this.castOffsets.get(actor);
          const base = new DOMRect(
            r.left - (prev?.x ?? 0),
            r.top - (prev?.y ?? 0),
            r.width,
            r.height,
          );
          // Reserve the next drawing as well: the arrival and bob animations
          // run on the compositor between our geometry observations.
          const margin = actor.classList.contains('ghibli-cast-haku') ? 52 : 16;
          if (
            base.left < current.right + margin &&
            base.right > current.left - margin &&
            base.top < current.bottom + margin &&
            base.bottom > current.top - margin
          ) {
            const choices = [
              [current.left - base.right - margin - 2, 0],
              [current.right - base.left + margin + 2, 0],
              [0, current.top - base.bottom - margin - 2],
              [0, current.bottom - base.top + margin + 2],
            ]
              .filter(
                ([x, y]) =>
                  base.left + x >= Math.min(base.left, b.left) &&
                  base.right + x <= Math.max(base.right, b.right) &&
                  base.top + y >= Math.min(base.top, b.top) &&
                  base.bottom + y <= Math.max(base.bottom, b.bottom),
              )
              .sort((first, second) => Math.hypot(...first) - Math.hypot(...second));
            const delta = choices[0];
            if (delta) {
              const offset = prev ?? {
                x: 0,
                y: 0,
                left: actor.style.marginLeft,
                top: actor.style.marginTop,
              };
              offset.x = delta[0];
              offset.y = delta[1];
              actor.style.marginLeft = `${offset.x}px`;
              actor.style.marginTop = `${offset.y}px`;
              this.castOffsets.set(actor, offset);
            }
          } else if (prev) {
            actor.style.marginLeft = prev.left;
            actor.style.marginTop = prev.top;
            this.castOffsets.delete(actor);
          }
        }
        const close =
          Math.hypot(
            Math.max(0, rr.left - r.right, r.left - rr.right),
            Math.max(0, rr.top - r.bottom, r.top - rr.bottom),
          ) < 74;
        el.classList.toggle('ghibli-near-feature', close);
        if (close) this.nearby.add(el);
        else this.nearby.delete(el);
      }
    };
    featuredSeat.onArrival = this.highlight;
    this.highlight();
    cancelAnimationFrame(this.laneFrame);
    let previous = 0,
      readableSince = 0;
    const follow = (time: number) => {
      if (!h.isConnected || h !== this.host) return;
      if (time !== previous) {
        previous = time;
        this.highlight?.();
        const c = label.getBoundingClientRect(),
          r = art.getBoundingClientRect();
        const inView =
          c.top >= 0 &&
          c.left >= 0 &&
          c.bottom <= innerHeight &&
          c.right <= innerWidth &&
          Math.min(r.right, b.right, innerWidth) - Math.max(r.left, b.left, 0) >= 24 &&
          Math.min(r.bottom, b.bottom, innerHeight) - Math.max(r.top, b.top, 0) >= 24 &&
          art.complete &&
          art.naturalWidth > 0 &&
          Number(getComputedStyle(art).opacity) >= 0.9;
        if (inView) {
          if (!readableSince) readableSince = time;
          if (time - readableSince >= 2000 && h.dataset.caption !== 'readable')
            h.dataset.caption = 'readable';
        } else {
          readableSince = 0;
          delete h.dataset.caption;
        }
      }
      this.laneFrame = requestAnimationFrame(follow);
    };
    this.laneFrame = requestAnimationFrame(follow);
    separateTicket();
  }
}
