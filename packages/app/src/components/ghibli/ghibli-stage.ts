import { track } from '@/lib/analytics/analytics';
import { plotBounds, type PlotBounds } from '@/lib/d3-chart/plot-bounds';
import type { CanvasPointLayerElement } from '@/lib/d3-chart/layers/canvas-points';
import type { GhibliAudio, GhibliSting } from './ghibli-audio';
import { asset, type GhibliFilm } from './ghibli-prefs';
import { coversContent, SafeMap, type Box } from './ghibli-lanes';
import { selectedRun } from './ghibli-selected-runs';
import {
  STAMPS,
  STAMP_STILLS,
  hearLine,
  onPassport,
  punchTicket,
  readPassport,
  readLines,
  readTicket,
  stampPassport,
  type Stamp,
} from './ghibli-passport';
import { paintedPointCount } from './ghibli-charts';
import { GhibliCast } from './ghibli-cast';
import { flightReading, runStories, PorcoDock, type FlightReading } from './ghibli-run-stories';
import type { AggDataEntry } from '@/components/inference/types';
import type { GhibliEgg, GhibliQuote, GhibliStrings } from './ghibli-strings';
import { FilmReadings, screenings, type Screening } from './ghibli-film-readings';
import { PictureJourneys } from './ghibli-picture-journeys';
import { motif } from './ghibli-film-itineraries';
import { featuredSeat } from './ghibli-feature-seat';
import { PaintedChart } from './ghibli-painted-chart';

const CHART_SVG = 'svg[data-testid="d3-chart-svg"]';
const CARD = '[data-slot="card"]';
const POINTS = '.canvas-point-layer, .dot-group';
const EXPORT_BUTTON = '[data-testid="export-button"]';
const TAB_TRIGGER = '[data-testid^="tab-trigger-"], [data-testid^="mobile-tab-"], [role="tab"]';
const ACTIVE_TAB = '[data-tab-active="true"]';
const FOOTER = 'footer[data-testid="footer"]';
const LEGEND = '[data-testid="chart-legend"]';
const LEGEND_BOX = 'input.peer[type="checkbox"]';
/** The inference scatter's Pareto frontier. Hidden frontiers keep the element at opacity 0. */
const FRONTIER = 'path.roofline-path';
const LAST_VISIT_KEY = 'ghibli-last-visit';
const TRAIN_SEEN_KEY = 'ghibli-train-seen';
const RETURN_AFTER_MS = 4 * 60 * 60 * 1000;
/** Every line and note is gone within 6 s. */
const QUOTE_MS = 9000;
const HEADER_HEIGHT = 56;
const CHORUS_HEIGHT = 52;
const OFFER_WIDTH = 86;
const OFFER_HEIGHT = 76;
/** How long a line waits for a clear spot before it is dropped. */
const TOAST_WAIT_MS = 120_000;
/** A line stays until another replaces it, it is dismissed (Escape) or the page changes. */
const LINE_STAYS_MS = 10 * 60_000;
/** What a toast may never cover: charts, their legends and tables, and every control. */
const PROTECTED = [
  'svg[data-testid="d3-chart-svg"]',
  'canvas',
  'table',
  'th',
  'td',
  'button',
  'a[href]',
  'input',
  'select',
  'textarea',
  'label',
  '[role="combobox"]',
  '[role="tab"]',
  '[role="switch"]',
  '[role="slider"]',
].join(', ');
const IDLE_MS = 45_000;
/** A film line shows at most once in this long. */
const LINE_GAP_MS = 20_000;
const EXPORT_CONTAINER = '[id$="-export"]';
/** Chart controls a flight never crosses when it has a choice. */
const FLIGHT_KEEP_CLEAR =
  '[data-slot="card-title"], h1,h2,h3,h4, [data-testid="chart-legend"], [data-testid="point-details-panel"], [data-testid="export-button"], [role="tablist"], [data-slot="toggle-group"], .x-axis-label, .y-axis-label';
/** Page controls a flight keeps its band clear of. */
const FLIGHT_CLEAR =
  'button, a[href], input, select, [role="button"], [role="switch"], [role="combobox"], [role="tab"], [data-testid="chart-legend"] label';
const TOOLTIP = '[data-chart-tooltip]';

/** Fills {name} slots in a line. */
function fill(template: string, values: Record<string, string | number>): string {
  return template.replaceAll(/\{(?<name>\w+)\}/g, (match, name: string) =>
    name in values ? String(values[name]) : match,
  );
}

/** The highest tick label on a chart's y axis: a real number on the page. */
function topTick(svg: SVGSVGElement): string {
  const bounds = plotBounds(svg);
  const ticks = [...svg.querySelectorAll<SVGTextElement>('.y-axis .tick text')]
    .filter((t) => {
      const m = t.getScreenCTM();
      return (
        m && bounds && m.f >= bounds.top - 1 && m.f <= bounds.bottom + 1 && t.textContent?.trim()
      );
    })
    .sort((a, b) => a.getScreenCTM()!.f - b.getScreenCTM()!.f);
  return ticks[0]?.textContent?.trim() ?? '';
}
const MAX_CHARTS = 4;
const MAX_CARDS = 4;
const KONAMI = [
  'ArrowUp',
  'ArrowUp',
  'ArrowDown',
  'ArrowDown',
  'ArrowLeft',
  'ArrowRight',
  'ArrowLeft',
  'ArrowRight',
  'b',
  'a',
];
const WORDS = [
  'totoro',
  'calcifer',
  'ponyo',
  'haku',
  'heron',
  'ham',
  'pig',
  'howl',
  'sen',
  'bacon',
  'balse',
  'anime',
] as const;
type Word = (typeof WORDS)[number];

interface Soot {
  el: HTMLImageElement;
  x: number;
  speed: number;
  dir: 1 | -1;
  flee: number;
  width: number;
  height: number;
}

interface ChartEntry {
  svg: SVGSVGElement;
  soots: Soot[];
  bounds: PlotBounds | null;
  /** The card around the chart: soot sprites walk along its top edge, outside the plot. */
  ledge: DOMRect | null;
  /** The x-axis title and the y-axis title: the soots walk round the one, short of the other. */
  xTitle: DOMRect | null;
  yTitle: DOMRect | null;
  svgBox: DOMRect | null;
  surfed: boolean;
}

interface KodamaEntry {
  card: Element;
  button: HTMLButtonElement;
  second: HTMLImageElement;
  clicks: number;
  lastClick: number;
  rect: DOMRect | null;
}

interface Rider {
  chart: ChartEntry;
  el: HTMLElement;
  start: number;
  duration: number;
  path: SVGPathElement;
  length: number;
  lastX: number;
  fade: number;
  labels: SVGGraphicsElement[];
  samples: DOMPoint[];
  matrix: DOMMatrix | null;
  labelBoxes: DOMRect[];
  width: number;
  height: number;
  /** Where she last rode in clear view: the ham ramen appears there when she arrives. */
}

/** Three frames of the selected film for the chart card's header, like a strip of film. */
const CARD_FRAMES: Record<GhibliFilm, string[]> = {
  spirited: ['banner-spirited', 'still-chihiro016', 'still-chihiro043'],
  heron: ['banner-heron', 'still-kimitachi044', 'still-chihiro042'],
  howl: ['banner-howl', 'still-howl048', 'still-howl023'],
  mononoke: ['banner-mononoke', 'still-mononoke025', 'still-mononoke010'],
  ponyo: ['banner-ponyo', 'still-ponyo035', 'still-ponyo005'],
};
/** Film-strip frame sizes, largest first; the strip uses the largest that fits the header gap. */
const FRAME_SIZES: readonly (readonly [number, number])[] = [
  [112, 63],
  [96, 54],
  [80, 45],
];

const random = (min: number, max: number) => min + Math.random() * (max - min);
const pick = <T>(items: readonly T[]): T => items[Math.floor(Math.random() * items.length)];

function isEditable(target: EventTarget | null): boolean {
  if (!(target instanceof HTMLElement)) return false;
  return (
    target.isContentEditable ||
    target.matches('input, textarea, select, [role="combobox"], [role="textbox"]')
  );
}

function sprite(name: string, className: string): HTMLImageElement {
  const img = document.createElement('img');
  img.src = asset(`sprites/${name}.webp`);
  img.alt = '';
  img.draggable = false;
  img.decoding = 'async';
  img.className = className;
  img.setAttribute('aria-hidden', 'true');
  return img;
}

function still(name: string, className: string): HTMLImageElement {
  const img = document.createElement('img');
  img.src = asset(`stills/${name}.webp`);
  img.alt = '';
  img.width = 800;
  img.height = 432;
  img.draggable = false;
  img.decoding = 'async';
  img.className = className;
  img.setAttribute('aria-hidden', 'true');
  return img;
}

/**
 * The longest visible frontier in a chart, for Ponyo to run along. The chart paints its SVG
 * curves onto a canvas underlay and hides the SVG copy, so `visibility: hidden` alone does not
 * mean the curve is off.
 */
/** Series and point labels on a chart; Ponyo stays off them. */
const SERIES_LABELS = '.line-label .ll-bg, .point-label, .parallelism-label';

function visibleFrontier(svg: SVGSVGElement): SVGPathElement | null {
  let best: SVGPathElement | null = null;
  let bestLength = 80;
  for (const path of svg.querySelectorAll<SVGPathElement>(FRONTIER)) {
    if (path.dataset.curveKind === 'roofline') continue;
    const style = getComputedStyle(path);
    const painted = Object.hasOwn(path.dataset, 'canvasUnderlay') || style.visibility !== 'hidden';
    if (style.display === 'none' || !painted || Number(style.opacity) < 0.2) continue;
    try {
      const length = path.getTotalLength();
      if (length > bestLength) {
        best = path;
        bestLength = length;
      }
    } catch {}
  }
  return best;
}

function div(className: string, parent?: HTMLElement): HTMLDivElement {
  const el = document.createElement('div');
  el.className = className;
  parent?.append(el);
  return el;
}

/**
 * Imperative character layer. Everything it creates lives inside `layer` (or one injected
 * footer strip) and is removed by `destroy()`, together with every timer, observer and listener.
 */
/** An open dialog covers the page; the theme shows nothing over it. */
function modalOpen(): boolean {
  return document.querySelector('[role="dialog"][data-state="open"], dialog[open]') !== null;
}

/** The screen box of one svg text element, or null when it is not drawn. */
function textBox(svg: SVGSVGElement, selector: string): DOMRect | null {
  const el = svg.querySelector(selector);
  if (!el) return null;
  const rect = el.getBoundingClientRect();
  return rect.width > 0 ? rect : null;
}

export class GhibliStage {
  private readonly layer: HTMLElement;
  private readonly lanes: HTMLElement;
  private readonly flights = new Map<
    HTMLElement,
    { width: number; height: number; from: number; to: number; want: number }
  >();
  private previousFare: {
    model: string | null | undefined;
    rate: string;
    name: string;
    tokens: number | null;
    reading: FlightReading | null;
  } | null = null;
  private hearthEmpty = false;
  private boarding: FlightReading | null = null;
  private dock: PorcoDock | null = null;
  private strings: GhibliStrings;
  private film: GhibliFilm;
  private readonly audio: GhibliAudio;
  private readonly reduced: boolean;
  private readonly charts = new Map<SVGSVGElement, ChartEntry>();
  private readonly kodama = new Map<Element, KodamaEntry>();
  private readonly riders = new Set<Rider>();
  private readonly timers = new Set<number>();
  private readonly animations = new Set<Animation>();
  private readonly observer: MutationObserver;
  private frame: number | undefined;
  private scanTimer: number | undefined;
  private lastTick = 0;
  private lastMeasure = 0;
  private map: SafeMap | null = null;
  private mapAt = 0;
  private dirty = true;
  private pointer: { x: number; y: number } | null = null;
  private lastInput = performance.now();
  private gathered: HTMLImageElement[] | null = null;
  private keys: string[] = [];
  private typed = '';
  private footerSea: HTMLDivElement | null = null;
  private castle: HTMLDivElement | null = null;
  private cardStrip: HTMLDivElement;
  private readonly horizon: HTMLElement;
  private precision = '';
  private hoverTimer = 0;
  private pointStory: { conc: number; max: boolean; nearFrontier: boolean | null } | null = null;
  private stripKey = '';
  private stripAt = 0;
  private lastToastAt = -Infinity;
  private offer: {
    root: HTMLDivElement;
    button: HTMLElement;
    gold: HTMLButtonElement;
    hideAt: number;
    dx: number;
    dy: number;
  } | null = null;
  private toast: HTMLDivElement;
  private toastTimer: number | undefined;
  private toastScrollTimer: number | undefined;
  private toastPending: { ms: number; until: number } | null = null;
  private kodamaVariant = 0;
  private destroyed = false;
  private scenePath = '';
  private legendClicks: number[] = [];
  private footerObserver: IntersectionObserver | null = null;
  private seaObserver: IntersectionObserver | null = null;
  private lastDraw = 0;
  private observedFooter: Element | null = null;
  private trainCard: HTMLDivElement | null = null;
  private ponyoCited = false;
  private readonly lineAt = new Map<string, number>();
  private lastModel: string | null | undefined;
  private notFoundSeen = false;
  private exportAt = -Infinity;
  private zoomSignature = '';
  private zoomResetAt = -Infinity;
  private filterPaintUntil = -Infinity;
  private resetScrollPending = false;
  private boardingReadingUntil = 0;
  private readonly screenings: FilmReadings;
  private readonly journeys: PictureJourneys;
  private readonly paintedChart = new PaintedChart();
  private pinQuoteKey = '';
  private pinQuoteLive = false;
  private pinPaintPending = false;
  private readonly exportObserver: MutationObserver;
  private readonly watchedExports = new WeakSet<Element>();

  private readonly offPassport: () => void;
  private readonly cast: GhibliCast;

  constructor(
    layer: HTMLElement,
    options: { strings: GhibliStrings; film: GhibliFilm; audio: GhibliAudio; reduced: boolean },
  ) {
    this.layer = layer;
    this.horizon = div(
      'ghibli-horizon no-export',
      document.querySelector<HTMLElement>('header[data-testid="header"]') ?? layer,
    );
    this.lanes = div('ghibli-travel-lanes', layer);
    this.screenings = new FilmReadings(layer, this.horizon);
    this.journeys = new PictureJourneys(
      layer,
      (k) => options.audio.itinerary(motif[k]),
      () => {
        this.screenings.clear();
        if (this.layer.querySelector('.ghibli-ponyo-ham')) {
          this.layer.querySelectorAll('.ghibli-ponyo-ham').forEach((el) => el.remove());
          this.later(() => this.platformRamen(), 800);
        }
        if (this.toast?.classList.contains('is-visible')) {
          this.toast.classList.remove('is-visible');
          this.toastPending = { ms: QUOTE_MS, until: performance.now() + 65000 };
          this.later(() => this.tryToast(), 650);
        }
      },
    );
    this.strings = options.strings;
    this.film = options.film;
    this.audio = options.audio;
    this.reduced = options.reduced;

    this.exportObserver = new MutationObserver((records) => {
      for (const record of records) {
        for (const node of record.addedNodes) {
          if (node instanceof HTMLElement) this.sealExport(node);
        }
      }
    });
    this.toast = div('ghibli-toast', layer);
    this.toast.setAttribute('role', 'status');
    this.toast.setAttribute('aria-live', 'polite');

    this.cardStrip = div('ghibli-card-strip no-export', layer);
    this.cardStrip.hidden = true;
    this.cardStrip.style.transformOrigin = 'right center';
    this.fillStrip();
    this.offPassport = onPassport(() => {
      this.fillStrip();
      // Stamps and ticket punches change the banner even when the chart DOM stays still.
      this.scheduleScan();
    });

    this.buildCastle();
    this.buildFilmResidents();
    const railKeeper = this.makeKodama(this.horizon);
    this.horizon.append(railKeeper.button);
    railKeeper.second.remove();
    railKeeper.button.hidden = false;
    railKeeper.button.classList.add('ghibli-rail-keeper');
    railKeeper.button.tabIndex = 0;
    this.cast = new GhibliCast(layer, {
      audio: this.audio,
      reduced: this.reduced,
      notes: {
        say: (text) => this.showNote(text),
        pinNote: (point) => fill(this.strings.ensemble.pin, { point }),
        get leaderNote() {
          return stageStrings().ensemble.leader;
        },
        get swallowNote() {
          return stageStrings().ensemble.swallow;
        },
        get returnNote() {
          return stageStrings().ensemble.giveBack;
        },
        catbusNote: (model) => fill(this.strings.ensemble.catbus, { model }),
        get emptyNote() {
          return stageStrings().ensemble.empty;
        },
      },
    });
    const stageStrings = () => this.strings;
    // No chart in view after a moment (home, or a chart route scrolled to the top): the
    // page-wide entrance. A chart already in view had its own landing and this is a no-op.
    this.later(() => this.cast.enterPage(), 1800);

    this.observer = new MutationObserver((records) => {
      if (performance.now() - this.zoomResetAt < 1400) {
        this.scheduleScan();
        return;
      }
      // Retire stale text immediately, but never lay out the film receipt or
      // measure chart geometry in the stock panel's pre-paint microtask.
      if (
        records.some((r) => {
          const e = r.target instanceof Element ? r.target : r.target.parentElement;
          if (e?.closest('.ghibli-pin-card,.ghibli-story-captions,.ghibli-scene,.ghibli-horizon'))
            return false;
          return (
            e?.closest('[data-testid="point-details-panel"]') ||
            [...r.addedNodes, ...r.removedNodes].some(
              (n) =>
                n instanceof Element &&
                (n.matches('[data-testid="point-details-panel"]') ||
                  n.querySelector('[data-testid="point-details-panel"]')),
            )
          );
        })
      )
        this.afterPanelPaint();
      if (
        records.some(
          ({ target }) =>
            target instanceof Element &&
            !this.layer.contains(target) &&
            !target.closest('[data-chart-tooltip],.ghibli-theme-banner,.ghibli-pin-card'),
        )
      )
        this.scheduleScan();
    });
    this.observer.observe(document.body, { childList: true, subtree: true, characterData: true });
    document.addEventListener('pointerdown', this.beforeChartControl, true);

    window.addEventListener('scroll', this.markDirty, { capture: true, passive: true });
    window.addEventListener('scroll', this.onToastScroll, { capture: true, passive: true });
    window.addEventListener('resize', this.markDirty, { passive: true });
    window.addEventListener('pointermove', this.onPointerMove, { passive: true });
    window.addEventListener('keydown', this.onKeyDown);
    window.addEventListener('wheel', this.onWheel, { passive: true });
    document.addEventListener('dblclick', this.onWheel, true);
    window.addEventListener('inferencex:action', this.onAction);
    window.addEventListener('wheel', this.onInput, { passive: true });
    window.addEventListener('touchstart', this.onInput, { passive: true });
    document.addEventListener('pointerover', this.onPointerOver);
    document.addEventListener('focusin', this.onFocusIn);
    document.addEventListener('click', this.onClick, true);
    document.addEventListener('visibilitychange', this.onVisibility);
    this.audio.onMusicStart = () => this.later(() => this.lofi(), 2500);

    this.scan();
    this.startLoops();
    this.requestFrame();
    this.welcomeBack();
  }

  /** Zeniba's line when someone comes back after a few hours: a prefix-cache hit. */
  private welcomeBack(): void {
    let last: number;
    try {
      last = Number(localStorage.getItem(LAST_VISIT_KEY)) || 0;
      localStorage.setItem(LAST_VISIT_KEY, String(Date.now()));
    } catch {
      return;
    }
    if (last > 0 && Date.now() - last > RETURN_AFTER_MS)
      this.later(() => this.cite('zeniba'), 3500);
  }

  setStrings(strings: GhibliStrings): void {
    this.strings = strings;
    for (const entry of this.kodama.values()) {
      entry.button.setAttribute('aria-label', strings.kodama);
    }
    this.offer?.gold.setAttribute('aria-label', strings.gold);
  }

  setFilm(film: GhibliFilm): void {
    this.film = film;
    this.fillStrip();
  }

  /** The film's own frames, led by the stills of the latest passport stamps. */
  private fillStrip(): void {
    this.cardStrip.hidden = true;
    const stamped = readPassport()
      .toReversed()
      .slice(0, 3)
      .map((id) => STAMP_STILLS[id]);
    const names = [...new Set([...stamped, ...CARD_FRAMES[this.film]])].slice(0, 4);
    this.cardStrip.replaceChildren(
      ...names.map((name, index) => {
        const frame = still(name, 'ghibli-card-frame');
        if (index < stamped.length) frame.dataset.stamp = 'true';
        return frame;
      }),
    );
    this.cardStrip.dataset.full = readPassport().length === STAMPS.length ? 'true' : '';
    this.stripKey = '';
    this.placeStrip();
  }

  /** Stamps the passport; the banner and the film strip pick the new stamp up. */
  private stamp(id: Stamp): void {
    if (!stampPassport(id)) return;
    track('ghibli_passport_stamped', { stamp: id, count: readPassport().length });
  }

  /**
   * The gap in the first visible chart card's header, between the title and the toolbar and
   * above the plot. The film strip lives there, and a line docks there when nothing else is free.
   */
  private headerDock(): DOMRect | null {
    const viewportHeight = window.innerHeight;
    for (const entry of this.charts.values()) {
      if (!entry.svg.isConnected) continue;
      const cardEl = entry.svg.closest(CARD);
      if (!cardEl) continue;
      // Measured now, not from the last frame: a route change or a late chart moves the card.
      const card = cardEl.getBoundingClientRect();
      if (card.width < 640) continue;
      if (card.top < HEADER_HEIGHT + 4 || card.top + 90 > viewportHeight) continue;
      const plotTop = entry.svg.getBoundingClientRect().top;
      let toolbar = card.right - 24;
      for (const button of cardEl.querySelectorAll('button')) {
        const rect = button.getBoundingClientRect();
        if (rect.width > 0 && rect.bottom < plotTop && rect.left > card.left + card.width * 0.4) {
          toolbar = Math.min(toolbar, rect.left);
        }
      }
      let title = card.left + 24;
      for (const text of cardEl.querySelectorAll('h1, h2, h3, h4, p, img, svg')) {
        if (text === entry.svg || entry.svg.contains(text)) continue;
        const rect = text.getBoundingClientRect();
        if (rect.width === 0 || rect.top >= plotTop || rect.right >= toolbar) continue;
        if (rect.bottom < card.top) continue;
        title = Math.max(title, rect.right);
      }
      const left = title + 24;
      const right = toolbar - 20;
      const top = card.top + 6;
      const bottom = plotTop - 4;
      if (right - left >= 280 && bottom - top >= 44) {
        const dock = new DOMRect(left, top, right - left, bottom - top);
        const hits = this.protectedRects().some(
          (r) =>
            r.left < dock.right &&
            r.right > dock.left &&
            r.top < dock.bottom &&
            r.bottom > dock.top,
        );
        if (!hits && !this.overProtected(dock)) return dock;
      }
    }
    return null;
  }

  /** The film strip: right-aligned in the header dock, dropping frames to fit, or hidden. */
  private placeStrip(): void {
    const now = performance.now();
    const docked =
      this.toast.classList.contains('is-docked') && this.toast.classList.contains('is-visible');
    const dock = docked ? null : this.headerDock();
    if (!dock) {
      this.cardStrip.hidden = true;
      this.stripKey = '';
      return;
    }
    const key = `${dock.left}|${dock.top}|${dock.width}|${dock.height}|${this.film}`;
    if (key === this.stripKey && now - this.stripAt < 2000) return;
    this.stripKey = key;
    this.stripAt = now;
    const frames = [...this.cardStrip.children] as HTMLElement[];
    // The largest frames that fit the gap, with as many frames as fit beside each other.
    for (const [frameWidth, frameHeight] of FRAME_SIZES) {
      const height = frameHeight + 8;
      if (dock.height < height) continue;
      const top = dock.top + (dock.height - height) / 2;
      for (let count = frames.length; count >= Math.min(2, frames.length); count -= 1) {
        const width = count * (frameWidth + 6) + 6;
        const left = dock.right - width;
        if (left < dock.left) continue;
        const box = { left, top, width, height };
        if (this.overProtected(box)) continue;
        frames.forEach((frame, index) => {
          frame.hidden = index >= count;
          frame.style.width = `${frameWidth}px`;
          frame.style.height = `${frameHeight}px`;
        });
        this.cardStrip.style.transform = `translate3d(${left}px, ${top}px, 0) rotate(-1deg)`;
        this.cardStrip.hidden = false;
        return;
      }
    }
    this.cardStrip.hidden = true;
  }

  /** A small greeting when a film chip is chosen. */
  private lastFilmChip: GhibliFilm | null = null;
  greet(film: GhibliFilm): void {
    this.film = film;
    const primary = {
      spirited: 'kamaji',
      howl: 'doorway',
      mononoke: 'sanmask',
      heron: 'herontower',
      ponyo: 'wavecrest',
    } as const;
    const second = {
      spirited: 'goldoffer',
      howl: 'cookfire',
      mononoke: 'forestwalk',
      heron: 'herontower',
      ponyo: 'wavecrest',
    } as const;
    const repeat = this.lastFilmChip === film;
    this.lastFilmChip = repeat ? null : film;
    this.projectReading(repeat ? second[film] : primary[film]);
    this.audio.play('chime', { volume: 0.3, rate: random(0.96, 1.06) });
    if (!this.reduced)
      document
        .querySelector('.ghibli-totoro-nod')
        ?.animate(
          [
            { transform: 'rotate(0)' },
            { transform: 'rotate(16deg) translateY(3px)' },
            { transform: 'rotate(-6deg)' },
            { transform: 'rotate(0)' },
          ],
          { duration: 850, iterations: 2 },
        );
    if (film === 'spirited') {
      this.noFacePeek();
      this.cite('sen', 'still-chihiro016');
    }
    if (film === 'heron') {
      this.warawaraRise();
      this.heronFlight(true);
      this.cite('guide');
    }
    if (film === 'howl') {
      this.audio.play('crackle', { volume: 0.3, gap: 1500 });
      this.turnipHop();
      this.cite('bacon', 'still-howl016', 'theme-merry-go-round');
    }
    if (film === 'mononoke') {
      this.kodamaChorus(this.horizon);
      this.footprints();
      this.cite('gosa', 'portrait-gosa', 'theme-kodama');
    }
    if (film === 'ponyo') {
      const first = [...this.charts.values()].find(
        (entry) => entry.bounds && visibleFrontier(entry.svg),
      );
      if (first && !this.reduced) {
        this.ponyoCited = false;
        this.surf(first);
      } else {
        this.ponyoRise();
        this.cite('ponyo', undefined, 'theme-ponyo');
      }
    }
  }

  // ---- timers -------------------------------------------------------------------------

  private later(callback: () => void, ms: number): void {
    const id = window.setTimeout(() => {
      this.timers.delete(id);
      if (!this.destroyed) callback();
    }, ms);
    this.timers.add(id);
  }

  private loop(delay: () => [number, number], callback: () => void): void {
    const [min, max] = delay();
    this.later(
      () => {
        if (document.visibilityState === 'visible') callback();
        this.loop(delay, callback);
      },
      random(min, max),
    );
  }

  private startLoops(): void {
    if (this.reduced) return;
    // The heron flies over every film: first at 14 s, then every 70-120 s (28-45 s on its own film).
    this.later(() => this.heronFlight(false), 14_000);
    this.loop(
      () => (this.film === 'heron' ? [28_000, 45_000] : [70_000, 120_000]),
      () => this.heronFlight(this.film === 'heron'),
    );
    this.loop(
      () => [80_000, 140_000],
      () => {
        if (this.film === 'spirited') this.hakuFlight();
      },
    );
    this.loop(
      () => [45_000, 80_000],
      () => {
        if (this.film === 'spirited') this.noFacePeek();
      },
    );
    this.loop(
      () => [18_000, 32_000],
      () => {
        if (this.film === 'heron') this.warawaraRise();
      },
    );
    this.loop(
      () => [40_000, 70_000],
      () => {
        if (this.film === 'howl') this.turnipHop();
      },
    );
    this.loop(
      () => [35_000, 60_000],
      () => {
        if (this.film === 'mononoke') this.footprints();
      },
    );
  }

  private animate(
    el: Element,
    keyframes: Keyframe[],
    options: KeyframeAnimationOptions,
    onFinish?: () => void,
  ): void {
    if (typeof el.animate !== 'function') {
      onFinish?.();
      return;
    }
    const animation = el.animate(keyframes, options);
    this.animations.add(animation);
    animation.addEventListener('finish', () => {
      this.animations.delete(animation);
      if (!this.destroyed) onFinish?.();
    });
  }

  // ---- static residents ---------------------------------------------------------------

  /** The castle walks along the painted horizon, behind the cards, so it never covers text. */
  private buildCastle(): void {
    const walk = div('ghibli-castle-walk', this.horizon);
    const bob = div('ghibli-castle-bob', walk);
    bob.append(sprite('castle-walk', 'ghibli-castle-img'));
    this.castle = walk;
  }

  /**
   * Behind a card the castle can't be seen, so it stands still there (no frames are spent on
   * it) and walks on as soon as any part of it is over open sky again.
   */
  private restCastle(): void {
    const castle = this.castle;
    if (!castle) return;
    castle.classList.toggle('is-resting', document.hidden);
  }

  private buildFilmResidents(): void {
    const san = div('ghibli-resident ghibli-san ghibli-only-mononoke', this.horizon);
    san.append(sprite('san-wolf', ''));
    const peek = div('ghibli-resident ghibli-noface-stand ghibli-only-spirited', this.horizon);
    peek.append(sprite('noface-peek', ''));
  }

  private ensureFooterSea(): void {
    const footer = document.querySelector<HTMLElement>(FOOTER);
    if (!footer) return;
    this.watchFooter(footer);
    if (this.footerSea?.isConnected && this.footerSea.parentElement === footer) return;
    this.footerSea?.remove();
    const sea = div('ghibli-footer-sea no-export');
    sea.setAttribute('aria-hidden', 'true');
    div('ghibli-wave ghibli-wave-back', sea);
    div('ghibli-wave ghibli-wave-mid', sea);
    div('ghibli-wave ghibli-wave-front', sea);
    const jellies: [string, string][] = [
      ['jellyfish', 'ghibli-jelly ghibli-jelly-a'],
      ['jellyfish', 'ghibli-jelly ghibli-jelly-b'],
      ['jellyfish', 'ghibli-jelly ghibli-jelly-c ghibli-only-ponyo'],
      ['ponyo-jelly', 'ghibli-jelly ghibli-ponyo-bubble ghibli-only-ponyo'],
    ];
    for (const [name, className] of jellies) sea.append(sprite(name, className));
    // The film's last card, in the corner of the sea.
    const end = div('ghibli-owari', sea);
    end.textContent = 'おわり';
    footer.prepend(sea);
    this.footerSea = sea;
    // Off screen the sea stands still; it rolls again as soon as it scrolls into view.
    this.seaObserver?.disconnect();
    sea.classList.add('is-offscreen');
    if (typeof IntersectionObserver === 'undefined') sea.classList.remove('is-offscreen');
    else {
      this.seaObserver = new IntersectionObserver((entries) => {
        for (const entry of entries) sea.classList.toggle('is-offscreen', !entry.isIntersecting);
      });
      this.seaObserver.observe(sea);
    }
  }

  /** No-Face on the sea railway, the first time the footer comes into view in a session. */
  private watchFooter(footer: HTMLElement): void {
    if (this.observedFooter === footer || typeof IntersectionObserver === 'undefined') return;
    this.footerObserver?.disconnect();
    this.observedFooter = footer;
    this.footerObserver = new IntersectionObserver(
      (entries) => {
        if (!entries.some((entry) => entry.isIntersecting)) return;
        this.footerObserver?.disconnect();
        this.trainMoment();
      },
      { threshold: 0.25 },
    );
    this.footerObserver.observe(footer);
  }

  private trainMoment(): void {
    let seen = false;
    try {
      seen = sessionStorage.getItem(TRAIN_SEEN_KEY) === '1';
      sessionStorage.setItem(TRAIN_SEEN_KEY, '1');
    } catch {}
    const footer = document.querySelector<HTMLElement>(FOOTER);
    if (!footer || this.trainCard?.isConnected) return;
    const card = div('ghibli-train-card no-export');
    card.setAttribute('aria-hidden', 'true');
    card.append(still('still-chihiro042', ''));
    footer.append(card);
    this.trainCard = card;
    if (!seen) this.cite('oneway', undefined, 'theme-sixth-station');
  }

  // ---- scanning -----------------------------------------------------------------------

  private scheduleScan(): void {
    if (this.scanTimer !== undefined) return;
    this.scanTimer = window.setTimeout(
      () => {
        this.scanTimer = undefined;
        if (!this.destroyed) this.scan();
      },
      Math.max(250, Math.max(this.zoomResetAt + 1400, this.filterPaintUntil) - performance.now()),
    );
  }

  private scan(): void {
    if (performance.now() < Math.max(this.zoomResetAt + 1400, this.filterPaintUntil)) {
      this.scheduleScan();
      return;
    }
    this.dirty = true;
    // A new page ends the scene: the line from the last page goes with it.
    if (location.pathname !== this.scenePath) {
      if (this.scenePath !== '') this.toast.classList.remove('is-visible');
      this.scenePath = location.pathname;
    }
    this.ensureFooterSea();
    this.doorDial();
    this.scanVisitEvents();
    // A route change or a re-render can bring content under a showing token.
    this.recheckToast();

    const allCharts = [...document.querySelectorAll<SVGSVGElement>(CHART_SVG)];
    const frames = new Set(allCharts.map((s) => s.closest<HTMLElement>(CARD)));
    for (const card of document.querySelectorAll<HTMLElement>('[data-ghibli-film-frame]')) {
      if (!frames.has(card)) delete card.dataset.ghibliFilmFrame;
    }
    for (const card of frames) {
      if (card && card.dataset.ghibliFilmFrame === undefined) card.dataset.ghibliFilmFrame = '';
    }
    const svgs = allCharts.slice(0, MAX_CHARTS);
    for (const [svg, entry] of this.charts) {
      if (!svg.isConnected || !svgs.includes(svg)) {
        for (const soot of entry.soots) soot.el.remove();
        for (const rider of this.riders) {
          if (rider.chart === entry) {
            rider.el.remove();
            this.riders.delete(rider);
          }
        }
        this.charts.delete(svg);
      }
    }
    for (const svg of svgs) {
      let entry = this.charts.get(svg);
      if (!entry) {
        entry = {
          svg,
          soots: this.makeSoots(),
          bounds: null,
          ledge: null,
          xTitle: null,
          yTitle: null,
          svgBox: null,
          surfed: false,
        };
        this.charts.set(svg, entry);
      }
      if (!entry.surfed && svg.querySelector(POINTS)) {
        entry.surfed = true;
        this.waitForFrontier(entry, 0);
      }
    }

    const chartCards = svgs
      .map((svg) => svg.closest(CARD))
      .filter((card): card is Element => card !== null);
    const cards = [...new Set(chartCards)];
    if (cards.length < MAX_CARDS) {
      for (const card of document.querySelectorAll(CARD)) {
        if (cards.length >= MAX_CARDS) break;
        if (!cards.includes(card) && card.getBoundingClientRect().width >= 260) cards.push(card);
      }
    }
    for (const [card, entry] of this.kodama) {
      if (!card.isConnected || !cards.includes(card)) {
        entry.button.remove();
        entry.second.remove();
        this.kodama.delete(card);
      }
    }
    for (const card of cards) {
      if (!this.kodama.has(card)) this.kodama.set(card, this.makeKodama(card));
    }
  }

  /** Frontiers fade in after the points, so look a few times before giving up. */
  private waitForFrontier(entry: ChartEntry, tries: number): void {
    this.later(() => {
      if (!entry.svg.isConnected) return;
      if (visibleFrontier(entry.svg) && entry.bounds) this.surf(entry);
      else if (tries < 6) this.waitForFrontier(entry, tries + 1);
      // No frontier on this chart: Ponyo runs the plot floor instead.
      else {
        this.cast.ponyoRun();
        this.later(() => {
          if (!entry.svg.isConnected || !entry.bounds) return;
          this.platformRamen();
          this.ponyoArrived();
        }, 2500);
      }
    }, 1200);
  }

  private makeSoots(): Soot[] {
    const names = ['soot-konpeito', 'soot-3', 'soot-2', 'soot-3'];
    return names.map((name, index) => {
      const el = sprite(name, 'ghibli-soot');
      if (index === 0) el.dataset.chartCast = 'soot';
      el.hidden = true;
      this.layer.append(el);
      const height = name === 'soot-2' ? 32 : 28;
      el.style.height = `${height}px`;
      return {
        el,
        x: 0.12 + index * 0.24 + random(-0.05, 0.05),
        speed: random(14, 26),
        dir: Math.random() < 0.5 ? -1 : 1,
        flee: 0,
        width: name === 'soot-konpeito' ? 35 : name === 'soot-2' ? 16 : 22,
        height,
      };
    });
  }

  private makeKodama(card: Element): KodamaEntry {
    const variant = ['kodama-1', 'kodama-2', 'kodama-3'][this.kodamaVariant % 3];
    this.kodamaVariant += 1;
    const button = document.createElement('button');
    button.type = 'button';
    button.className = 'ghibli-kodama';
    // One keyboard stop at the rail; card-side siblings retain their pointer interactions.
    button.tabIndex = -1;
    button.hidden = true;
    button.setAttribute('aria-label', this.strings.kodama);
    button.append(sprite(variant, ''));
    const second = sprite(variant === 'kodama-1' ? 'kodama-3' : 'kodama-1', 'ghibli-kodama-buddy');
    second.hidden = true;
    const entry: KodamaEntry = { card, button, second, clicks: 0, lastClick: 0, rect: null };
    const rattle = () => this.rattle(entry);
    button.addEventListener('pointerenter', rattle);
    button.addEventListener('focus', rattle);
    button.addEventListener('click', () => this.kodamaClick(entry));
    this.layer.append(button, second);
    return entry;
  }

  private rattle(entry: KodamaEntry): void {
    entry.button.classList.remove('is-rattling');
    void entry.button.offsetWidth;
    entry.button.classList.add('is-rattling');
    this.audio.play('kodama-rattle', { volume: 0.35, rate: random(0.92, 1.15) });
  }

  private kodamaClick(entry: KodamaEntry): void {
    const now = performance.now();
    entry.clicks = now - entry.lastClick < 1600 ? entry.clicks + 1 : 1;
    entry.lastClick = now;
    this.rattle(entry);
    if (entry.clicks >= 3) {
      entry.clicks = 0;
      this.kodamaChorus(entry.card);
    }
  }

  // ---- frame loop ---------------------------------------------------------------------

  private requestFrame(): void {
    if (this.frame === undefined && !this.destroyed) {
      this.frame = requestAnimationFrame(this.tick);
    }
  }

  private readonly markDirty = (event: Event) => {
    this.dirty = true;
    if (performance.now() - this.zoomResetAt < 1400) {
      this.resetScrollPending = true;
      this.requestFrame();
    } else if (event.target === document || event.target === window) {
      // The stage is fixed to the viewport while its measured run scrolls.
      // Re-seat an open plate in this scroll turn rather than leave the old
      // drawing over an axis passenger until the next polling turn.
      this.resetScrollPending = true;
      this.requestFrame();
    }
    this.onInput();
  };

  private readonly tick = (time: number) => {
    this.frame = undefined;
    if (this.destroyed) return;
    // The stock chart owns the reset animation and the first pin. A stationary
    // page doesn't need a second geometry sweep for its decorative overlays.
    if (time - this.zoomResetAt < 1400) {
      if (this.resetScrollPending) this.journeys.repositionWithPlot();
      this.resetScrollPending = false;
      return;
    }
    if (time >= this.filterPaintUntil && this.resetScrollPending) {
      this.resetScrollPending = false;
      this.journeys.repositionWithPlot();
    }
    // The soots and riders move on twos, as hand-drawn animation does (24 drawings a second):
    // the frames in between change nothing, so the page has nothing to repaint.
    if (!this.dirty && time - this.lastDraw < 40) {
      if (document.visibilityState === 'visible') this.requestFrame();
      return;
    }
    this.lastDraw = time;
    const zoomSvg = this.charts.keys().next().value;
    if (zoomSvg) this.syncZoom(zoomSvg);
    else if (this.zoomSignature) {
      this.zoomSignature = '';
      this.horizon.querySelector('.ghibli-zoom-reading')?.remove();
    }
    const dt = Math.min(0.05, (time - (this.lastTick || time)) / 1000);
    this.lastTick = time;
    if (time >= this.filterPaintUntil && (this.dirty || time - this.lastMeasure > 500))
      this.measure(time);

    const viewportHeight = window.innerHeight;
    for (const entry of this.charts.values()) this.drawSoots(entry, dt, viewportHeight);
    this.drawRiders(time);
    this.cast.parade.draw(time);
    featuredSeat.onArrival?.();
    this.drawOffer(time);

    if (!this.gathered && time - this.lastInput > IDLE_MS) this.gather();

    if (document.visibilityState === 'visible') this.requestFrame();
  };

  private measure(time: number): void {
    const pocket = this.horizon.querySelector('.ghibli-hover-pocket');
    if (
      pocket &&
      ![...document.querySelectorAll(TOOLTIP)].some(
        (el) =>
          el.checkVisibility({ opacityProperty: true, visibilityProperty: true }) &&
          el.textContent?.trim(),
      )
    )
      pocket.remove();
    for (const rider of this.riders) {
      rider.matrix = rider.path.getScreenCTM();
      rider.labelBoxes = rider.labels
        .filter((label) =>
          label.checkVisibility({ opacityProperty: true, visibilityProperty: true }),
        )
        .map((label) => label.getBoundingClientRect());
      rider.width = rider.el.offsetWidth || 60;
      rider.height = rider.el.offsetHeight || 54;
    }
    if (this.dirty || this.lanes.childElementCount > 0 || this.gathered) this.routeTravellers();
    this.dirty = false;
    this.lastMeasure = time;
    const viewportHeight = window.innerHeight;
    const small = window.innerWidth < 640;
    for (const entry of this.charts.values()) {
      entry.bounds = entry.svg.isConnected ? plotBounds(entry.svg) : null;
      const card = entry.svg.isConnected ? entry.svg.closest(CARD) : null;
      entry.ledge = card ? card.getBoundingClientRect() : null;
      entry.xTitle = textBox(entry.svg, '.x-axis-label');
      entry.yTitle = textBox(entry.svg, '.y-axis-label');
      entry.svgBox = entry.svg.isConnected ? entry.svg.getBoundingClientRect() : null;
    }
    for (const entry of this.kodama.values()) {
      const rect = entry.card.isConnected ? entry.card.getBoundingClientRect() : null;
      entry.rect = rect;
      const height = small ? 44 : 46;
      const visible =
        rect !== null &&
        rect.width > 0 &&
        rect.top - height > HEADER_HEIGHT - 6 &&
        rect.top < viewportHeight;
      entry.button.hidden = !visible;
      entry.second.hidden = !visible || this.film !== 'mononoke' || small;
      if (!visible || !rect) continue;
      // Perch on the card's top edge where nothing sits behind it: a table control, a chip or a
      // tab beside the card would otherwise be covered. No clear spot: the kodama stays away.
      const y = rect.top - height * 0.86;
      const width = 44;
      const spots = small
        ? [rect.right - 52, rect.right - 96, rect.left + 24]
        : [rect.right - 132, rect.right - 220, rect.right - 320, rect.left + 160, rect.left + 28];
      const x = spots.find(
        (spot) => !this.overProtected(new DOMRect(spot - 4, y - 4, width + 8, height * 0.86 + 2)),
      );
      if (x === undefined) {
        entry.button.hidden = true;
        entry.second.hidden = true;
        continue;
      }
      entry.button.style.transform = `translate3d(${x}px, ${y}px, 0)`;
      const buddy = new DOMRect(rect.left + 24, rect.top - 38 * 0.86 - 4, 36, 38 * 0.86 + 2);
      if (!entry.second.hidden && this.overProtected(buddy)) entry.second.hidden = true;
      entry.second.style.transform = `translate3d(${rect.left + 28}px, ${rect.top - 38 * 0.86}px, 0)`;
    }
    this.placeStrip();
    this.restCastle();
    const first = [...this.charts.values()].find((entry) => {
      const b = entry.bounds;
      return b !== null && b.bottom > HEADER_HEIGHT && b.top < viewportHeight && b.right > b.left;
    });
    this.cast.measure(first?.svg ?? null, first?.bounds ?? null, this.lastModel ?? null);
    this.dock?.place(first?.svg ?? null, first?.bounds ?? null);
    this.screenings.place(first?.svg ?? null);
    const paper =
      first ??
      [...this.charts.values()].find(
        (entry) => entry.svg.isConnected && entry.svg.getBoundingClientRect().width > 0,
      );
    this.paintedChart.place(paper?.svg ?? null, paper ? plotBounds(paper.svg) : null, !first);
  }

  /** Hit-tests a grid of points; the sprite layer ignores the pointer, so it is not hit. */
  private overProtected(rect: { left: number; top: number; width: number; height: number }) {
    return coversContent(rect, this.layer);
  }

  /** The viewport's free cells, cached briefly: several placements often happen together. */
  private safeMap(): SafeMap {
    const now = performance.now();
    if (!this.map || now - this.mapAt > 300) {
      const art = this.layer.querySelectorAll(
        '.ghibli-card-strip:not([hidden]), .ghibli-kodama:not([hidden]), .ghibli-resident:not(.is-tucked)',
      );
      this.map = new SafeMap(this.layer, HEADER_HEIGHT, [...art]);
      this.mapAt = now;
    }
    return this.map;
  }

  /**
   * Places a peek or a pop-up on free cells near `prefer`, fading in where it lands; returns
   * false (and removes it) when no free box exists.
   */
  private placeStatic(el: HTMLElement, width: number, aspect: number, prefer: Box): boolean {
    // Full size, every time: a free spot near `prefer` if there is one, else `prefer` itself.
    const map = this.safeMap();
    const h = Math.round(width * aspect) + 8;
    const spot = map.box(width, h, { x: prefer.x - width / 2, y: prefer.y - h }) ?? {
      x: Math.max(0, Math.min(window.innerWidth - width, prefer.x - width / 2)),
      y: Math.max(HEADER_HEIGHT, Math.min(window.innerHeight - h, prefer.y - h)),
    };
    Object.assign(el.style, {
      left: `${spot.x}px`,
      top: `${spot.y}px`,
      right: 'auto',
      bottom: 'auto',
      width: `${width}px`,
      translate: 'none',
      animation: 'ghibli-fade-in 0.6s ease-out both',
    });
    return true;
  }

  private drawSoots(entry: ChartEntry, dt: number, viewportHeight: number): void {
    // They walk the x axis, under the tick labels, where no marker or line label sits, and
    // keep to either side of the axis title so it stays readable.
    const plot = entry.bounds;
    const bounds = plot && {
      left: plot.left + 8,
      right: plot.right - 8,
      bottom: plot.bottom + (window.innerWidth < 640 ? 40 : 46),
    };
    const visible =
      bounds !== null &&
      bounds.bottom > HEADER_HEIGHT + 30 &&
      bounds.bottom < viewportHeight - 4 &&
      bounds.right - bounds.left > 120;
    const lanes = bounds ? this.sootLanes(entry, bounds) : [];
    for (const [index, soot] of entry.soots.entries()) {
      if (!visible || !bounds || this.gathered || lanes.length === 0) {
        soot.el.hidden = true;
        continue;
      }
      soot.el.hidden = false;
      // Alternate sides of the title; a lane too short for this soot hands it to the other.
      let lane = lanes[index % lanes.length];
      if (lane.right - lane.left < soot.width + 4) lane = lanes[(index + 1) % lanes.length];
      const half = soot.width / 2;
      const left = lane.left + half;
      const width = Math.max(1, lane.right - half - left);
      let px = left + soot.x * width;
      const py = bounds.bottom - soot.height + 3;
      if (!this.reduced) {
        const pointer = this.pointer;
        if (pointer) {
          const dx = px - pointer.x;
          const dy = py + soot.height / 2 - pointer.y;
          if (dx * dx + dy * dy < 85 * 85) {
            soot.dir = dx >= 0 ? 1 : -1;
            if (soot.flee <= 0) {
              soot.el.classList.add('is-hopping');
              this.audio.play('soot-rustle', { volume: 0.22, rate: random(1.05, 1.3) });
            }
            soot.flee = 0.6;
          }
        }
        const speed = soot.flee > 0 ? 260 : soot.speed;
        soot.flee = Math.max(0, soot.flee - dt);
        if (soot.flee === 0) soot.el.classList.remove('is-hopping');
        if (soot.flee === 0 && Math.random() < dt * 0.25) soot.dir = soot.dir === 1 ? -1 : 1;
        soot.x += (soot.dir * speed * dt) / width;
        if (soot.x < 0.02) {
          soot.x = 0.02;
          soot.dir = 1;
        } else if (soot.x > 0.98) {
          soot.x = 0.98;
          soot.dir = -1;
        }
        px = left + soot.x * width;
      }
      const flip = soot.dir === -1 ? -1 : 1;
      soot.el.style.transform = `translate3d(${px - half}px, ${py}px, 0) scaleX(${flip})`;
    }
  }

  /**
   * The stretches of the soot path that stay clear of the x-axis title, from its real box.
   * Where a stretch is too short to walk (narrow phones), it runs on past the plot edge under
   * the tick labels, but stops short of the y-axis title and the edge of the chart.
   */
  private sootLanes(
    entry: ChartEntry,
    bounds: { left: number; right: number; bottom: number },
  ): { left: number; right: number }[] {
    const title = entry.xTitle;
    const top = bounds.bottom - 30;
    if (!title || title.width === 0 || title.bottom < top || title.top > bounds.bottom + 3)
      return [{ left: bounds.left, right: bounds.right }];
    const svg = entry.svgBox;
    if (!svg) return [{ left: bounds.left, right: bounds.right }];
    const gap = 6;
    const outerLeft = Math.max(svg.left + 4, (entry.yTitle?.right ?? svg.left) + gap);
    const outerRight = Math.min(svg.right - 4, window.innerWidth - 4);
    const lanes: { left: number; right: number }[] = [];
    const leftEnd = title.left - gap;
    if (leftEnd > outerLeft + 20) {
      const start = leftEnd - bounds.left >= 60 ? bounds.left : outerLeft;
      lanes.push({ left: start, right: leftEnd });
    }
    const rightStart = title.right + gap;
    if (outerRight > rightStart + 20) {
      const end = bounds.right - rightStart >= 60 ? bounds.right : outerRight;
      lanes.push({ left: rightStart, right: end });
    }
    return lanes;
  }

  /**
   * Ponyo runs along the real frontier line. She stands on top of it, on the empty side of the
   * envelope, so the line and the points under it stay visible.
   */
  private drawRiders(time: number): void {
    for (const rider of this.riders) {
      const bounds = rider.chart.bounds;
      const progress = (time - rider.start) / rider.duration;
      const matrix = rider.path.isConnected ? rider.matrix : null;
      if (progress >= 1 || !bounds || !matrix) {
        rider.el.remove();
        this.riders.delete(rider);
        if (progress >= 1) {
          this.hamReveal(rider);
          this.ponyoArrived();
        }
        continue;
      }
      const eased = progress < 0.5 ? 2 * progress * progress : 1 - (-2 * progress + 2) ** 2 / 2;
      const at = eased * rider.length;
      const toScreen = (length: number) => {
        const index = Math.max(0, Math.min(96, (length / rider.length) * 96));
        const a = rider.samples[Math.floor(index)],
          b = rider.samples[Math.ceil(index)],
          f = index % 1;
        return new DOMPoint(a.x + (b.x - a.x) * f, a.y + (b.y - a.y) * f).matrixTransform(matrix);
      };
      let point = toScreen(at);
      const { height, width } = rider;
      const feature = featuredSeat.rider?.getBoundingClientRect();
      if (feature) {
        const collision = (p: DOMPoint) =>
          Math.max(
            0,
            Math.min(p.x + width / 2 + 5, feature.right) -
              Math.max(p.x - width / 2 - 5, feature.left),
          ) *
          Math.max(
            0,
            Math.min(p.y + height * 0.19 + 5, feature.bottom) -
              Math.max(p.y - height * 0.81 - 5, feature.top),
          );
        if (collision(point)) {
          let score = Infinity;
          const desired = point;
          for (const sample of rider.samples) {
            const p = sample.matrixTransform(matrix);
            if (
              p.x - width / 2 < bounds.left ||
              p.x + width / 2 > bounds.right ||
              p.y - height * 0.81 < bounds.top ||
              p.y + height * 0.19 > bounds.bottom
            )
              continue;
            const cost = collision(p) * 1e4 + Math.hypot(p.x - desired.x, p.y - desired.y);
            if (cost < score) {
              score = cost;
              point = p;
            }
          }
        }
      }
      const cx = point.x;
      const cy = point.y - height * 0.31;
      const flip = point.x < rider.lastX - 0.5 ? -1 : 1;
      rider.lastX = point.x;
      const inside =
        cx - width / 2 >= bounds.left - 4 &&
        cx + width / 2 <= bounds.right + 4 &&
        cy - height / 2 >= bounds.top - 8 &&
        cy - height / 2 > HEADER_HEIGHT;
      const target = inside ? Math.min(1, progress * 8, (1 - progress) * 6) : 0;
      // Ease toward the target so she ducks behind a series label instead of blinking.
      rider.fade += (target - rider.fade) * 0.35;
      rider.el.style.opacity = String(rider.fade);
      rider.el.style.transform = `translate3d(${cx - width / 2}px, ${cy - height / 2}px, 0) scaleX(${flip})`;
    }
  }

  /**
   * Ponyo's ham ramen, on the open side of the frontier where she last rode in view: a framed
   * still from the film, clear of the line, every series label and the plot's edges.
   */
  private platformRamen(): void {
    if (this.layer.dataset.ghibliJourney) {
      this.later(() => this.platformRamen(), 1000);
      return;
    }
    this.layer.querySelector('.ghibli-ponyo-ham.is-platform')?.remove();
    const ham = div('ghibli-ponyo-ham is-platform', this.layer);
    const svg = document.querySelector<SVGSVGElement>(CHART_SVG);
    const plot = svg && plotBounds(svg);
    const header = this.horizon.getBoundingClientRect();
    ham.style.left = `${Math.max(8, (plot?.right ?? innerWidth) - 116)}px`;
    // Seat the still off the plot, on its own opaque board below the stock axis.
    // If that area is offscreen, use the rail below the header instead.
    const below = (plot?.bottom ?? innerHeight) + 44;
    ham.style.top = `${below + 76 <= innerHeight ? below : Math.max(0, header.bottom - 78)}px`;
    const tag = document.createElement('span');
    tag.textContent = this.strings.hamTag;
    ham.append(still('still-ponyo035', ''), tag);
    this.later(() => ham.remove(), 6000);
  }

  private hamReveal(rider: Rider): void {
    const bounds = rider.chart.bounds;
    const matrix = rider.path.isConnected ? rider.path.getScreenCTM() : null;
    if (!bounds || !matrix) return;
    if (bounds.right - bounds.left < 560 || this.layer.dataset.ghibliJourney) {
      this.platformRamen();
      return;
    }
    const width = 108;
    const height = 76;
    const labels = rider.labels
      .filter((label) => label.checkVisibility({ opacityProperty: true, visibilityProperty: true }))
      .map((label) => label.getBoundingClientRect());
    const toScreen = (length: number) => {
      const local = rider.path.getPointAtLength(Math.max(0, Math.min(rider.length, length)));
      return new DOMPoint(local.x, local.y).matrixTransform(matrix);
    };
    // Any point, line or label of any series under the box rules the spot out.
    const coversData = (box: { left: number; top: number; right: number; bottom: number }) => {
      for (let i = 0; i <= 12; i += 1) {
        for (let j = 0; j <= 8; j += 1) {
          const hit = document.elementFromPoint(
            box.left - 6 + ((box.right - box.left + 12) * i) / 12,
            box.top - 6 + ((box.bottom - box.top + 12) * j) / 8,
          );
          if (!hit || this.layer.contains(hit)) continue;
          if (hit.matches('circle, text, use, foreignObject *, path:not([class*="grid"])'))
            return true;
        }
      }
      return false;
    };
    // From where she stopped, back along the frontier: the first open spot beside the line.
    for (let back = 0; back <= rider.length * 0.6; back += 24) {
      const at = rider.length - back;
      const point = toScreen(at);
      const ahead = toScreen(at + 6);
      const behind = toScreen(at - 6);
      const tx = ahead.x - behind.x;
      const ty = ahead.y - behind.y;
      const span = Math.hypot(tx, ty) || 1;
      let nx = ty / span;
      let ny = -tx / span;
      if (nx - ny < 0) {
        nx = -nx;
        ny = -ny;
      }
      const reach = (width / 2) * Math.abs(nx) + (height / 2) * Math.abs(ny) + 10;
      for (let push = 0; push <= 160; push += 16) {
        const cx = point.x + nx * (reach + push);
        const cy = point.y + ny * (reach + push);
        const box = {
          left: cx - width / 2,
          top: cy - height / 2,
          right: cx + width / 2,
          bottom: cy + height / 2,
        };
        if (box.left < bounds.left + 4 || box.right > bounds.right - 4) continue;
        if (box.top < bounds.top + 4 || box.bottom > bounds.bottom - 4 || box.top < HEADER_HEIGHT)
          continue;
        const hit = labels.some(
          (r) =>
            r.left < box.right && r.right > box.left && r.top < box.bottom && r.bottom > box.top,
        );
        if (hit || coversData(box)) continue;
        const el = div('ghibli-ponyo-ham', this.layer);
        el.append(still('still-ponyo035', ''));
        const tag = document.createElement('span');
        tag.textContent = this.strings.hamTag;
        el.append(tag);
        el.style.transform = `translate3d(${box.left}px, ${box.top}px, 0)`;
        this.later(() => el.remove(), 5200);
        this.audio.play('chime', { volume: 0.3, rate: 1.2, gap: 500 });
        return;
      }
    }
  }

  private ponyoArrived(): void {
    this.stamp('ponyo');
    if (this.ponyoCited) return;
    this.ponyoCited = true;
    // Another line is showing or waiting: it keeps the token.
    if (this.toastPending || this.toast.classList.contains('is-visible')) return;
    // At the frontier's end: the ham ramen scene.
    this.cite('ponyo', 'still-ponyo035');
  }

  // ---- characters ---------------------------------------------------------------------

  private surf(entry: ChartEntry): void {
    if (this.reduced || !entry.bounds || !entry.svg.isConnected) return;
    const path = visibleFrontier(entry.svg);
    if (!path) return;
    for (const rider of this.riders) if (rider.chart === entry) return;
    const el = div('ghibli-ponyo-surf');
    el.style.opacity = '0';
    el.append(sprite('ponyo-wave', ''));
    this.layer.append(el);
    const length = path.getTotalLength();
    this.riders.add({
      chart: entry,
      el,
      start: performance.now(),
      duration: Math.max(5200, Math.min(8000, length * 9)),
      path,
      length,
      lastX: -Infinity,
      fade: 0,
      labels: [...entry.svg.querySelectorAll<SVGGraphicsElement>(SERIES_LABELS)],
      samples: Array.from({ length: 97 }, (_, i) => path.getPointAtLength((length * i) / 96)),
      matrix: path.getScreenCTM(),
      labelBoxes: [...entry.svg.querySelectorAll(SERIES_LABELS)].map((label) =>
        label.getBoundingClientRect(),
      ),
      width: el.offsetWidth || 60,
      height: el.offsetHeight || 54,
    });
    if (this.film === 'ponyo') this.audio.sting('theme-ponyo');
    else this.audio.play('wave', { volume: 0.28 });
    this.requestFrame();
  }

  /**
   * Flies a sprite along the widest free horizontal lane on screen, fading in and out inside
   * it. It shrinks to fit a narrower lane, and stays home if no lane is clear.
   */
  private flyAcross(
    name: string,
    className: string,
    width: number,
    aspect: number,
    direction: 'left' | 'right',
    prefer: 'top' | 'bottom' = 'top',
  ): boolean {
    // Full width and full size: a flight crosses the whole page.
    const el = div(`ghibli-flight ${className}`, this.lanes);
    el.style.width = `${width}px`;
    el.append(sprite(name, ''));
    if (className === 'ghibli-heron' || className === 'ghibli-parakeets') {
      this.horizon.append(el);
      this.animate(
        el,
        [
          { transform: `translate3d(calc(100vw + 40px), 1px, 0)` },
          {
            transform: `translate3d(46vw, ${Math.max(0, 132 - width * aspect)}px, 0)`,
            offset: 0.48,
          },
          { transform: `translate3d(-${width + 60}px, 2px, 0)` },
        ],
        { duration: random(14_000, 17_000), easing: 'linear' },
        () => el.remove(),
      );
      return true;
    }
    const vw = window.innerWidth;
    const want =
      window.innerHeight * (prefer === 'top' ? random(0.12, 0.3) : random(0.55, 0.7)) -
      (width * aspect) / 2;
    const from = direction === 'left' ? vw + 40 : -width - 40;
    const to = direction === 'left' ? -width - 60 : vw + 60;
    const trip = { width, height: width * aspect, from, to, want };
    this.flights.set(el, trip);
    this.animate(
      el,
      this.flightFrames(trip, this.travelObstacles()),
      { duration: random(14_000, 17_000), easing: 'linear' },
      () => {
        this.flights.delete(el);
        el.remove();
      },
    );
    return true;
  }

  /**
   * The flight's height on screen: the band it sweeps (its arc included) crosses as few page
   * controls as it can, read from their real boxes, staying near `want` among equals.
   */
  private travelObstacles(): (DOMRect & { foreground: boolean })[] {
    return [
      ...document.querySelectorAll(
        `${FLIGHT_KEEP_CLEAR}, ${FLIGHT_CLEAR}, ${TOOLTIP}, ${SERIES_LABELS}`,
      ),
    ]
      .filter((el) => !this.layer.contains(el))
      .map((el) =>
        Object.assign(el.getBoundingClientRect(), {
          foreground: el.matches(`${FLIGHT_KEEP_CLEAR}, ${TOOLTIP}`),
        }),
      )
      .filter((r) => r.width && r.height && r.bottom > 0 && r.top < window.innerHeight);
  }

  private flightFrames(
    trip: { width: number; height: number; from: number; to: number; want: number },
    rects: (DOMRect & { foreground: boolean })[],
  ): Keyframe[] {
    const vh = window.innerHeight;
    let last = trip.want;
    return Array.from({ length: 25 }, (_, i) => {
      const x = trip.from + ((trip.to - trip.from) * i) / 24;
      const step = Math.abs(trip.to - trip.from) / 24;
      const local = rects.filter((r) => r.left < x + trip.width + step && r.right > x - step);
      const want = trip.want - 40 * Math.sin((i * Math.PI) / 24);
      let best = last,
        cost = Infinity;
      for (let y = HEADER_HEIGHT + 4; y <= vh - trip.height; y += 8) {
        const overlap = local.reduce(
          (sum, r) =>
            sum +
            (r.foreground ? 1_000_000 : 1) *
              Math.max(0, Math.min(y + trip.height + 8, r.bottom) - Math.max(y - 8, r.top)),
          0,
        );
        const score = overlap * 1000 + Math.abs(y - want) + Math.abs(y - last) * 2;
        if (score < cost) {
          cost = score;
          best = y;
        }
      }
      last = best;
      return { transform: `translate3d(${x}px, ${best}px, 0)` };
    });
  }

  private routeTravellers(): void {
    if (this.flights.size === 0 && !this.gathered && !this.lanes.childElementCount) return;
    const rects = this.travelObstacles();
    for (const [el, trip] of this.flights) {
      const effect = el.getAnimations()[0]?.effect;
      if (effect instanceof KeyframeEffect) effect.setKeyframes(this.flightFrames(trip, rects));
    }
    // The legend and the details are foreground paper. Even a scroll mid-flight cannot
    // put the dragon on their lettering. Build disjoint clear bands, not overlapping holes.
    const w = window.innerWidth,
      h = window.innerHeight;
    const paper = [
      ...document.querySelectorAll(
        `${FLIGHT_KEEP_CLEAR}, ${FLIGHT_CLEAR}, ${SERIES_LABELS}, .tick text, ${TOOLTIP}`,
      ),
    ]
      .map((el) => el.getBoundingClientRect())
      .filter((r) => r.width && r.height && r.bottom > 0 && r.top < h);
    const edges = [
      ...new Set([
        0,
        h,
        ...paper.flatMap((r) => [Math.max(0, r.top - 3), Math.min(h, r.bottom + 3)]),
      ]),
    ].sort((a, b) => a - b);
    let path = '';
    for (let i = 1; i < edges.length; i++) {
      const a = edges[i - 1],
        b = edges[i];
      let x = 0;
      for (const r of paper
        .filter((box) => box.top - 3 < b && box.bottom + 3 > a)
        .sort((left, right) => left.left - right.left)) {
        const end = Math.max(0, r.left - 3);
        if (end > x) path += `M${x} ${a}H${end}V${b}H${x}Z`;
        x = Math.max(x, r.right + 3);
      }
      if (w > x) path += `M${x} ${a}H${w}V${b}H${x}Z`;
    }
    this.lanes.style.clipPath = `path('${path || 'M0 0Z'}')`;
    if (this.gathered) {
      const entry = [...this.charts.values()].find(
        (e) => e.bounds && e.bounds.bottom > HEADER_HEIGHT + 40 && e.bounds.bottom < h,
      );
      const floor = entry?.bounds;
      const occupied =
        entry?.svg
          .querySelector<CanvasPointLayerElement>('.canvas-point-layer')
          ?.scatterPoints?.() ?? [];
      let best = Infinity,
        bx = w / 2,
        by = h - 50;
      for (
        let y = floor ? floor.bottom - 39 : h - 54;
        y >= (floor ? floor.bottom - 39 : HEADER_HEIGHT);
        y -= 16
      )
        for (let x = (floor?.left ?? 0) + 92; x < (floor?.right ?? w) - 92; x += 8) {
          const hit = rects.reduce(
            (s, r) =>
              s +
              Math.max(0, Math.min(x + 92, r.right) - Math.max(x - 92, r.left)) *
                Math.max(0, Math.min(y + 42, r.bottom) - Math.max(y, r.top)),
            0,
          );
          const count = occupied.filter(
            (p) =>
              p.opacity > 0.5 &&
              p.clientY >= y - 8 &&
              p.clientY <= y + 43 &&
              Math.abs(p.clientX - x) < 99,
          ).length;
          const score =
            count * 1e8 +
            hit * 1000 +
            (h - y) * 2 +
            Math.abs(x - (floor ? (floor.left + floor.right) / 2 : w / 2));
          if (score < best) {
            best = score;
            bx = x;
            by = y;
          }
        }
      for (const soot of this.gathered) {
        soot.style.left = `${bx}px`;
        soot.style.top = `${by + 10}px`;
        soot.style.bottom = 'auto';
      }
    }
  }

  private heronFlight(withParakeets: boolean): void {
    if (this.reduced) return;
    if (!this.flyAcross('heron-wings', 'ghibli-heron', 170, 0.589, 'left')) return;
    this.audio.play('wingflap', { volume: 0.22 });
    if (withParakeets) {
      this.later(() => {
        this.map = null;
        if (this.flyAcross('parakeets', 'ghibli-parakeets', 230, 0.544, 'left')) {
          this.audio.play('parakeet', { volume: 0.18 });
        }
      }, 2600);
    }
  }

  private hakuFlight(): void {
    if (this.reduced) return;
    if (this.flyAcross('haku', 'ghibli-haku', 300, 0.592, 'left')) {
      this.audio.play('wind', { volume: 0.2 });
    }
  }

  private noFacePeek(): void {
    const stand = this.horizon.querySelector<HTMLElement>('.ghibli-noface-stand');
    if (!stand) return;
    stand.classList.add('is-visible');
    this.later(() => stand.classList.remove('is-visible'), 11_000);
  }

  private warawaraRise(): void {
    // Full height: they drift up from the bottom of the screen to the top.
    if (this.reduced) return;
    const width = window.innerWidth;
    for (let index = 0; index < 3; index += 1) {
      const el = div('ghibli-warawara', this.layer);
      el.append(sprite(index === 1 ? 'warawara-2' : 'warawara-1', ''));
      const x = random(0.08, 0.92) * width;
      const height = window.innerHeight;
      this.animate(
        el,
        [
          { transform: `translate3d(${x}px, ${height + 20}px, 0)`, opacity: 1 },
          {
            transform: `translate3d(${x + 30}px, ${height * 0.6}px, 0)`,
            opacity: 0.95,
            offset: 0.3,
          },
          {
            transform: `translate3d(${x - 20}px, ${height * 0.25}px, 0)`,
            opacity: 0.85,
            offset: 0.7,
          },
          { transform: `translate3d(${x + 10}px, ${-80}px, 0)`, opacity: 0 },
        ],
        {
          duration: random(13_000, 17_000),
          delay: index * 1200,
          easing: 'ease-in-out',
          fill: 'backwards',
        },
        () => el.remove(),
      );
    }
  }

  private turnipHop(): void {
    // Turnip Head hops the whole width of the screen along the bottom.
    if (this.reduced) return;
    const el = div('ghibli-turnip', this.horizon);
    const hop = div('ghibli-turnip-hop', el);
    hop.append(sprite('turnip', ''));
    const width = window.innerWidth;
    this.animate(
      el,
      [
        { transform: 'translate3d(-90px, 0, 0)' },
        { transform: `translate3d(${width + 20}px, 0, 0)` },
      ],
      { duration: 16_000, easing: 'linear' },
      () => el.remove(),
    );
  }

  private footprints(): void {
    const width = window.innerWidth;
    const count = Math.max(6, Math.min(12, Math.floor(width / 120)));
    const start = random(0.04, 0.2) * width;
    const step = (width * 0.7) / count;
    for (let index = 0; index < count; index += 1) {
      this.later(
        () => {
          const x = start + index * step;
          const print = div(`ghibli-footprint${index % 2 ? ' is-right' : ''}`, this.horizon);
          print.style.left = `${x}px`;
          const flower = div(`ghibli-flower ghibli-flower-${index % 3}`, print);
          flower.setAttribute('aria-hidden', 'true');
          this.later(() => print.remove(), 9000);
        },
        this.reduced ? 0 : index * 420,
      );
    }
  }

  private ponyoRise(): void {
    const el = div('ghibli-egg-ponyo', this.layer);
    el.append(sprite('ponyo-jelly', ''));
    this.placeStatic(el, 220, 0.519, { x: window.innerWidth / 2, y: window.innerHeight - 20 });
    this.later(() => el.remove(), 8200);
    this.audio.play('wave', { volume: 0.3, gap: 1000 });
  }

  private kodamaChorus(_card: Element): void {
    // The whole row, across the full width of the screen at the bottom.
    const span = window.innerWidth;
    const count = span < 640 ? 6 : 11;
    const top = 134 - CHORUS_HEIGHT - 4;
    const chorus = div('ghibli-chorus', this.horizon);
    chorus.append(still('portrait-ashitaka', 'ghibli-chorus-speaker'));
    for (let index = 0; index < count; index += 1) {
      const x = ((index + 0.5) / count) * span;
      const kodama = sprite(pick(['kodama-1', 'kodama-2', 'kodama-3']), 'ghibli-chorus-kodama');
      kodama.style.left = `${x}px`;
      kodama.style.top = `${top}px`;
      kodama.style.animationDelay = `${index * 90}ms, ${600 + index * 90}ms`;
      chorus.append(kodama);
    }
    for (let index = 0; index < 3; index += 1) {
      this.later(
        () =>
          this.audio.play('kodama-rattle', { volume: 0.3, rate: 0.85 + index * 0.15, gap: 250 }),
        index * 380,
      );
    }
    this.footprints();
    this.later(() => chorus.remove(), 6500);
    this.cite('live', 'still-mononoke025', 'theme-kodama');
    this.stamp('kodama');
  }

  private gather(): void {
    // The pile sits at the bottom centre of the screen, whatever is behind it.
    const pile: HTMLImageElement[] = [];
    const names = [
      'soot-3',
      'soot-konpeito',
      'soot-2',
      'soot-3',
      'soot-konpeito',
      'soot-3',
      'soot-2',
    ];
    names.forEach((name, index) => {
      const el = sprite(name, 'ghibli-soot-pile');
      el.style.setProperty('--ghibli-pile-x', `${(index - names.length / 2) * 24}px`);
      el.style.setProperty('--ghibli-pile-y', `${index % 2 ? -10 : 0}px`);
      el.style.animationDelay = `${index * 160}ms`;
      this.lanes.append(el);
      pile.push(el);
    });
    this.gathered = pile;
    this.routeTravellers();
    this.cite('gosa', 'portrait-gosa');
  }

  private scatter(): void {
    const pile = this.gathered;
    if (!pile) return;
    this.gathered = null;
    this.audio.play('soot-rustle', { volume: 0.25, gap: 300 });
    for (const el of pile) {
      el.classList.add('is-scattering');
      el.style.setProperty('--ghibli-run', `${random(-60, 60)}vw`);
      this.later(() => el.remove(), 900);
    }
  }

  // ---- No-Face and the export button ------------------------------------------------

  private showOffer(button: HTMLElement): void {
    if (this.offer && this.offer.button === button) {
      this.offer.hideAt = performance.now() + 6000;
      return;
    }
    this.offer?.root.remove();
    const root = div('ghibli-offer');
    root.append(sprite('noface-offer', 'ghibli-offer-noface'));
    const gold = document.createElement('button');
    gold.type = 'button';
    gold.className = 'ghibli-gold';
    gold.setAttribute('aria-label', this.strings.gold);
    gold.addEventListener('click', () => this.takeGold());
    root.append(gold);
    // No-Face stands where he covers no chart or control: above the button, else to its left.
    const rect = button.getBoundingClientRect();
    const blocked = this.protectedRects();
    const candidates: [number, number][] = [
      [rect.width / 2 - OFFER_WIDTH / 2, -OFFER_HEIGHT - 4],
      ...Array.from({ length: 14 }, (_, k): [number, number] => [
        -OFFER_WIDTH - 4 - k * 24,
        rect.height - OFFER_HEIGHT,
      ]),
      [rect.width / 2 - OFFER_WIDTH / 2, rect.height + 4],
    ];
    const spot = candidates.find(([dx, dy]) => {
      const box = {
        left: rect.left + dx,
        right: rect.left + dx + OFFER_WIDTH,
        top: rect.top + dy,
        bottom: rect.top + dy + OFFER_HEIGHT,
      };
      if (box.left < 0 || box.right > window.innerWidth || box.top < HEADER_HEIGHT) return false;
      if (box.bottom > window.innerHeight) return false;
      return !blocked.some(
        (r) => r.left < box.right && r.right > box.left && r.top < box.bottom && r.bottom > box.top,
      );
    });
    // No clear spot: he stands above the button anyway.
    const [dx, dy] = spot ?? [0, 0];
    this.horizon.append(root);
    this.offer = { root, button, gold, hideAt: performance.now() + 6000, dx, dy };
    this.requestFrame();
  }

  private drawOffer(time: number): void {
    const offer = this.offer;
    if (!offer) return;
    const hovered = offer.root.matches(':hover') || offer.root.contains(document.activeElement);
    if (hovered) offer.hideAt = Math.max(offer.hideAt, time + 1500);
    const rect = offer.button.isConnected ? offer.button.getBoundingClientRect() : null;
    if (!rect || rect.width === 0 || time > offer.hideAt) {
      offer.root.remove();
      this.offer = null;
      return;
    }
    offer.root.style.transform = `translate3d(${Math.max(0, Math.min(window.innerWidth - OFFER_WIDTH - 55, rect.left + offer.dx))}px, 35px, 0)`;
  }

  private takeGold(): void {
    const offer = this.offer;
    if (!offer) return;
    this.audio.play('coin', { volume: 0.4 });
    const rect = offer.gold.getBoundingClientRect();
    for (let index = 0; index < 9; index += 1) {
      const nugget = div('ghibli-nugget', this.layer);
      nugget.style.left = `${rect.left + rect.width / 2}px`;
      nugget.style.top = `${rect.top}px`;
      nugget.style.setProperty('--ghibli-dx', `${random(-90, 90)}px`);
      nugget.style.animationDelay = `${index * 45}ms`;
      this.later(() => nugget.remove(), 1600);
    }
    if (offer.root.contains(document.activeElement)) offer.button.focus();
    offer.root.remove();
    this.offer = null;
    this.say('gold');
    this.audio.sting('theme-noface');
  }

  // ---- eggs -----------------------------------------------------------------------------

  /** A short line; with `frame`, an official still from the scene the joke points at. */
  private say(egg: GhibliEgg, frame?: string): void {
    if (frame) {
      const picture = div('ghibli-toast-frame');
      picture.append(still(frame, ''));
      if (egg === 'balse') {
        picture.classList.add('ghibli-two-speakers');
        picture.append(sprite('soot-konpeito', ''));
      }
      const body = div('ghibli-toast-body');
      const line = document.createElement('span');
      line.className = 'ghibli-toast-line';
      line.textContent = this.strings.eggs[egg];
      body.append(line);
      this.toast.replaceChildren(picture, body);
      this.toast.classList.add('is-quote');
      this.showToast(QUOTE_MS);
      return;
    }
    this.toast.textContent = this.strings.eggs[egg];
    this.toast.classList.remove('is-quote');
    this.showToast(5200);
  }

  /**
   * Shows the token only where it covers no chart, axis or control. If the screen has no such
   * spot right now it waits for a scroll that opens one, and gives up after a while.
   */
  private showToast(ms: number): void {
    this.pinQuoteLive = false;
    delete this.toast.dataset.pinFacts;
    if (this.toastTimer !== undefined) window.clearTimeout(this.toastTimer);
    this.toast.classList.remove('is-visible');
    this.toastPending = { ms, until: performance.now() + TOAST_WAIT_MS };
    // Let the click that triggered it re-render the page first, then look for a clear spot.
    this.later(() => this.tryToast(), 350);
  }

  private tryToast(): void {
    const pending = this.toastPending;
    if (!pending) return;
    const quiet = 1400 - (performance.now() - this.zoomResetAt);
    if (quiet > 0) {
      pending.until = Math.max(pending.until, performance.now() + quiet + 1800);
      this.later(() => this.tryToast(), quiet + 20);
      return;
    }
    if (document.querySelector('.ghibli-picture-journey')) {
      pending.until = Math.max(pending.until, performance.now() + 1800);
      this.later(() => this.tryToast(), 650);
      return;
    }
    // A dialog's backdrop hides the page from the hit test: nothing is placed over it.
    if (modalOpen() || performance.now() > pending.until) {
      this.toastPending = null;
      return;
    }
    // Full token first; if nothing is clear, the compact token (speaker and line only), then
    // the slim token in the chart card's header.
    this.toast.classList.remove('is-compact', 'is-docked');
    this.toast.style.maxWidth = '';
    if (this.toast.parentElement !== this.layer) this.layer.append(this.toast);
    let spot = this.freeSpot(false);
    if (!spot && this.toast.classList.contains('is-quote')) {
      this.toast.classList.add('is-compact');
      spot = this.freeSpot(true);
      if (!spot) this.toast.classList.remove('is-compact');
    }
    spot ??= this.dockSpot();
    if (!spot) {
      this.horizon.append(this.toast);
      this.toast.style.maxWidth = `${Math.min(Object.hasOwn(this.toast.dataset, 'pinFacts') && innerWidth >= 768 ? 740 : 470, this.horizon.clientWidth - (window.innerWidth < 640 ? 60 : 20))}px`;
      spot = { x: 6, y: 4 };
    }
    this.toastPending = null;
    this.toast.style.left = `${spot.x}px`;
    this.toast.style.top = `${spot.y}px`;
    this.toast.classList.add('is-visible');
    this.lastToastAt = performance.now();
    // The line stays until the next one replaces it, Escape dismisses it or the page changes.
    const stays = Math.max(pending.ms, LINE_STAYS_MS);
    this.toastTimer = window.setTimeout(() => this.toast.classList.remove('is-visible'), stays);
    this.watchToast(performance.now() + stays);
  }

  /**
   * Charts and tables re-render after a click, so content can grow under a token that was clear
   * when placed. Check about once a second while it shows; move it or put it away.
   */
  private watchToast(hideAt: number): void {
    this.later(() => {
      if (!this.toast.classList.contains('is-visible') || performance.now() > hideAt) return;
      if (this.recheckToast()) this.watchToast(hideAt);
    }, 900);
  }

  /** Moves a showing token off anything that came up under it, or puts it away at once. */
  private recheckToast(): boolean {
    if (this.toast.parentElement === this.horizon) return true;
    if (!this.toast.classList.contains('is-visible') || !this.toastCovers()) return true;
    const spot = this.toast.classList.contains('is-docked')
      ? this.dockSpot()
      : this.freeSpot(this.toast.classList.contains('is-compact'));
    if (!spot) {
      this.toast.classList.remove('is-visible');
      this.toast.classList.add('is-gone');
      this.later(() => this.toast.classList.remove('is-gone'), 400);
      return false;
    }
    this.toast.style.left = `${spot.x}px`;
    this.toast.style.top = `${spot.y}px`;
    return true;
  }

  private toastCovers(): boolean {
    const box = this.toast.getBoundingClientRect();
    if (box.width === 0) return false;
    if (this.overProtected(box)) return true;
    return this.protectedRects().some(
      (r) => r.left < box.right && r.right > box.left && r.top < box.bottom && r.bottom > box.top,
    );
  }

  private protectedRects(): DOMRect[] {
    const rects: DOMRect[] = [];
    for (const el of document.querySelectorAll(PROTECTED)) {
      if (this.layer.contains(el)) continue;
      const rect = el.getBoundingClientRect();
      if (rect.width <= 0 || rect.height <= 0) continue;
      if (rect.bottom < 0 || rect.top > window.innerHeight) continue;
      rects.push(rect);
    }
    return rects;
  }

  /**
   * A spot that covers no text, art or control. The theme banner's painted side comes first,
   * then the free cell nearest the lower right corner; `anywhere` also allows the upper half.
   */
  private freeSpot(anywhere: boolean): { x: number; y: number } | null {
    // Measure at the origin: an absolutely placed box near the right edge shrinks to fit.
    this.toast.style.left = '0px';
    this.toast.style.top = '0px';
    const width = this.toast.offsetWidth;
    const height = this.toast.offsetHeight;
    if (!width || !height) return null;
    this.map = null;
    const map = this.safeMap();
    const pad = 8;
    const banner = document.querySelector('[data-testid="ghibli-theme-banner"]');
    const art = banner?.getBoundingClientRect();
    if (art && art.width > 0 && art.bottom > HEADER_HEIGHT + height) {
      const spot = map.box(
        width + pad * 2,
        height + pad * 2,
        { x: art.right - width - 24, y: art.bottom - height - 24 },
        art,
      );
      if (spot) return { x: spot.x + pad, y: spot.y + pad };
    }
    const corner = { x: window.innerWidth - width - 16, y: window.innerHeight - height - 24 };
    const spot = map.box(width + pad * 2, height + pad * 2, corner);
    if (spot && (anywhere || spot.y >= window.innerHeight * 0.35)) {
      return { x: spot.x + pad, y: spot.y + pad };
    }
    return null;
  }

  /** The chart card's header gap, for a slim one-row token. */
  private dockSpot(): { x: number; y: number } | null {
    const dock = this.headerDock();
    if (!dock) return null;
    this.toast.classList.add('is-docked');
    this.toast.style.left = '0px';
    this.toast.style.top = '0px';
    this.toast.style.maxWidth = `${Math.min(560, dock.width)}px`;
    const width = this.toast.offsetWidth;
    const height = this.toast.offsetHeight;
    if (!width || height > dock.height) {
      this.toast.classList.remove('is-docked');
      this.toast.style.maxWidth = '';
      return null;
    }
    const x = dock.right - width;
    const y = dock.top + (dock.height - height) / 2;
    if (this.overProtected({ left: x, top: y, width, height })) {
      this.toast.classList.remove('is-docked');
      this.toast.style.maxWidth = '';
      return null;
    }
    this.cardStrip.hidden = true;
    return { x, y };
  }

  /** Scrolling moves content under the token: wait for a free spot, or step aside. */
  private readonly onToastScroll = () => {
    if (this.toastScrollTimer !== undefined) return;
    this.toastScrollTimer = window.setTimeout(() => {
      this.toastScrollTimer = undefined;
      if (this.toastPending) {
        this.tryToast();
        return;
      }
      if (this.toast.classList.contains('is-visible') && this.toastCovers()) {
        this.toast.classList.remove('is-visible');
      }
    }, 200);
  };

  /**
   * A film line on a bath token: who said it, the line as spoken, and what it means for the
   * benchmark. An optional still from the same scene sits on the token like a film frame.
   */
  private cite(
    key: GhibliQuote,
    frame?: string,
    sting?: GhibliSting,
    values: Record<string, string | number> = {},
  ): void {
    const now = performance.now();
    if (now - (this.lineAt.get(key) ?? -Infinity) < LINE_GAP_MS) return;
    this.lineAt.set(key, now);
    hearLine(key);
    const quote = this.strings.quotes[key];
    const parts: HTMLElement[] = [];
    if (frame) {
      const picture = div('ghibli-toast-frame');
      picture.append(still(frame, ''));
      if (key === 'sen') {
        picture.classList.add('ghibli-two-speakers');
        picture.append(still('portrait-chihiro', 'ghibli-sen-portrait'));
      }
      if (key === 'live') {
        picture.classList.add('ghibli-two-speakers');
        picture.append(still('portrait-ashitaka', ''));
      }
      parts.push(picture);
    }
    const body = div('ghibli-toast-body');
    const who = document.createElement('span');
    who.className = 'ghibli-toast-who';
    who.textContent = quote.who;
    const line = document.createElement('q');
    line.className = 'ghibli-toast-line';
    line.textContent = quote.line;
    const note = document.createElement('span');
    note.className = 'ghibli-toast-note';
    note.textContent = fill(quote.note, {
      model: '',
      point: '',
      n: paintedPointCount(),
      ...values,
    });
    body.append(who, line, note);
    parts.push(body);
    this.toast.replaceChildren(...parts);
    this.toast.classList.remove('is-meme');
    this.toast.classList.add('is-quote');
    this.showToast(QUOTE_MS);
    if (sting) this.audio.sting(sting);
    track('ghibli_quote_shown', { quote: key });
  }

  // ---- legend -----------------------------------------------------------------------------

  /** Many legend toggles in a row is the pig pen; a chart left with nothing is Howl's tantrum. */
  private legendClick(legend: Element): void {
    const now = performance.now();
    const recent = this.legendClicks.filter((at) => now - at < 10_000);
    // A label click also fires a click on its checkbox; count the pair once.
    if (recent.length > 0 && now - (recent.at(-1) ?? 0) < 80) return;
    recent.push(now);
    this.legendClicks = recent;
    this.later(() => {
      const boxes = [...legend.querySelectorAll<HTMLInputElement>(LEGEND_BOX)];
      this.cast.legend(boxes.length > 0 && boxes.every((box) => !box.checked));
    }, 450);
    if (recent.length >= 6) {
      this.legendClicks = [];
      this.cite('pigs', 'still-chihiro006');
      return;
    }
    this.later(() => {
      if (!legend.isConnected) return;
      const boxes = [...legend.querySelectorAll<HTMLInputElement>(LEGEND_BOX)];
      if (boxes.length > 0 && boxes.every((box) => !box.checked)) {
        this.cite('howl', 'still-howl023');
      }
    }, 400);
  }

  /** Laputa's word, typed by a whole country at once. The soot sprites bolt; nothing breaks. */
  private balse(): void {
    if (this.gathered) this.scatter();
    if (!this.reduced) {
      for (const entry of this.charts.values()) {
        for (const soot of entry.soots) {
          soot.dir = Math.random() < 0.5 ? -1 : 1;
          soot.flee = 0.9;
        }
      }
    }
    this.audio.play('soot-rustle', { volume: 0.3, gap: 300 });
    this.say('balse', 'still-laputa024');
    this.stamp('balse');
  }

  /** Once per session, when the loop starts: the Lofi Girl nod, after any greeting has gone. */
  private lofi(attempt = 0): void {
    if (document.querySelector('.ghibli-picture-journey')) {
      this.later(() => this.lofi(attempt), 1800);
      return;
    }
    try {
      if (sessionStorage.getItem('ghibli-once-lofi') === '1') return;
    } catch {}
    // It waits for any line that is showing, or was asked for, to finish first.
    const busy =
      this.toastPending !== null ||
      this.toast.classList.contains('is-visible') ||
      performance.now() - this.lastToastAt < 8000;
    if (busy && attempt < 6) {
      this.later(() => this.lofi(attempt + 1), 4000);
      return;
    }
    this.once('lofi', () => this.say('lofi', 'still-mimi037'));
    this.stamp('lofi');
  }

  /** Runs `callback` once per session for `key`. */
  private once(key: string, callback: () => void): void {
    const storageKey = `ghibli-once-${key}`;
    try {
      if (sessionStorage.getItem(storageKey) === '1') return;
      sessionStorage.setItem(storageKey, '1');
    } catch {}
    callback();
  }

  private heronManPeek(): void {
    const el = div('ghibli-heron-man', this.layer);
    el.append(sprite('heron-man', ''));
    if (!this.placeStatic(el, 150, 0.905, { x: window.innerWidth, y: window.innerHeight * 0.8 }))
      return;
    this.later(() => el.remove(), 8000);
  }

  private summonCastle(): void {
    this.audio.play('wind', { volume: 0.3, gap: 1000 });
    this.say('konami');
    this.stamp('castle');
    const el = div('ghibli-egg-castle', this.lanes);
    el.append(sprite('castle-fly', ''));
    if (this.reduced) {
      this.placeStatic(el, 250, 1.169, { x: window.innerWidth * 0.7, y: window.innerHeight * 0.6 });
      this.later(() => el.remove(), 5000);
      return;
    }
    const width = window.innerWidth;
    const height = window.innerHeight;
    const sky = this.horizon.getBoundingClientRect();
    const start = Math.max(sky.top, 0);
    this.animate(
      el,
      [
        { transform: `translate3d(-280px, ${height * 0.55}px, 0) scale(0.8)` },
        {
          transform: `translate3d(-100px, ${start}px, 0) scale(1)`,
          offset: 0.18,
        },
        { transform: `translate3d(${width * 0.67}px, ${start - 20}px, 0) scale(1)`, offset: 0.74 },
        { transform: `translate3d(${width + 60}px, ${start + 30}px, 0) scale(0.9)` },
      ],
      { duration: 13_000, easing: 'ease-in-out' },
      () => el.remove(),
    );
  }

  private word(word: Word): void {
    const cue = {
      pig: 'soot-rustle',
      howl: 'wind',
      sen: 'coin',
      bacon: 'crackle',
      anime: 'parakeet',
    } as const;
    if (word in cue) this.audio.play(cue[word as keyof typeof cue], { volume: 0.34, gap: 0 });
    if (word === 'totoro') {
      const el = div('ghibli-egg-totoro', this.layer);
      el.append(sprite('totoro-nod', ''));
      this.placeStatic(el, 170, 1.114, { x: window.innerWidth * 0.88, y: window.innerHeight });
      this.audio.play('wind', { volume: 0.25, gap: 1000 });
      this.later(() => el.remove(), 7000);
    } else if (word === 'calcifer') {
      const el = div('ghibli-egg-calcifer', this.layer);
      el.append(sprite('calcifer', ''));
      this.placeStatic(el, 230, 0.4, { x: window.innerWidth / 2, y: window.innerHeight - 24 });
      this.audio.play('crackle', { volume: 0.4, gap: 500 });
      this.later(() => el.remove(), 4600);
      this.cite('calcifer', 'still-howl016');
      return;
    } else if (word === 'ham') {
      this.audio.play('chime', { volume: 0.3, rate: 1.2, gap: 500 });
      this.cite('ham', 'still-ponyo035');
      return;
    } else if (word === 'pig') {
      this.cite('pigs', 'still-chihiro006');
      return;
    } else if (word === 'howl') {
      this.cite('howl', 'still-howl023');
      return;
    } else if (word === 'sen') {
      this.cite('sen', 'still-chihiro016');
      return;
    } else if (word === 'bacon') {
      this.cite('bacon', 'still-howl016');
      return;
    } else if (word === 'balse') {
      this.balse();
      return;
    } else if (word === 'anime') {
      this.say('anime', 'still-ponyo005');
      return;
    } else if (word === 'ponyo') {
      this.ponyoRise();
    } else if (word === 'haku') {
      if (this.reduced) {
        const el = div('ghibli-egg-static', this.layer);
        el.append(sprite('haku', ''));
        this.placeStatic(el, 260, 0.592, { x: window.innerWidth / 2, y: window.innerHeight * 0.6 });
        this.later(() => el.remove(), 4000);
      } else this.hakuFlight();
      this.cite('haku');
      this.stamp('haku');
      return;
    } else {
      if (this.reduced) {
        const el = div('ghibli-egg-static', this.layer);
        el.append(sprite('heron-head', ''));
        this.placeStatic(el, 260, 0.57, { x: window.innerWidth / 2, y: window.innerHeight * 0.6 });
        this.later(() => el.remove(), 4000);
      } else this.heronFlight(true);
      this.audio.play('wingflap', { volume: 0.25, gap: 1000 });
      this.heronManPeek();
      this.cite('kiriko');
      this.stamp('heron');
      return;
    }
    this.say(word);
  }

  // ---- Lines bound to events, two memes, the Sea Railway ticket ----------------

  /** Events found by looking at the page: the 404, a model picked, the empty state. */
  private scanVisitEvents(): void {
    const notFound = [...document.querySelectorAll('p')].find(
      (p) => p.textContent?.trim() === '404' && p.nextElementSibling?.tagName === 'H1',
    );
    if (notFound && !this.notFoundSeen) {
      this.notFoundSeen = true;
      const station = div('ghibli-station-line no-export');
      const quote = this.strings.quotes.haku;
      const line = document.createElement('span');
      line.textContent = `${quote.line} · ${quote.who.split(' · ')[0]}`;
      station.append(sprite('haku', 'ghibli-speaker'), still('haku-station', ''), line);
      notFound.nextElementSibling?.parentElement?.append(station);
      this.later(() => {
        if (punchTicket(3)) {
          this.showNote(this.strings.railway.ticket3, 'still-chihiro043');
          this.later(() => this.cite('haku', 'haku-station'), QUOTE_MS + 400);
        } else this.cite('haku', 'haku-station');
      }, 900);
    } else if (!notFound) this.notFoundSeen = false;

    // ?ghibli_hold=loading keeps the painted loading state on screen for a capture: the chart
    // stays mounted underneath, hidden, and comes back when the flag is gone.
    const hold = new URLSearchParams(location.search).get('ghibli_hold') === 'loading';
    const root = document.documentElement;
    if (hold) {
      root.dataset.ghibliHold = 'loading';
      const svg = document.querySelector(CHART_SVG);
      const card = svg?.closest(CARD);
      if (card && !card.querySelector('.ghibli-hold-skeleton')) {
        const skeleton = div('ghibli-hold-skeleton h-[600px] w-full');
        skeleton.dataset.slot = 'skeleton';
        skeleton.setAttribute('aria-hidden', 'true');
        const caption = document.createElement('p');
        caption.className = 'ghibli-hold-caption';
        caption.textContent = this.strings.railway.loading;
        caption.prepend(sprite('soot-konpeito', 'ghibli-loading-carrier'));
        skeleton.append(caption);
        svg?.parentElement?.before(skeleton);
      }
    } else if (root.dataset.ghibliHold) {
      delete root.dataset.ghibliHold;
      for (const el of document.querySelectorAll('.ghibli-hold-skeleton')) el.remove();
    }

    // The model picker's own label: the URL can carry the model in the path or the query.
    const model = document.querySelector(CHART_SVG)
      ? document.querySelector('[data-testid="model-selector"]')?.textContent?.trim() ||
        new URLSearchParams(location.search).get('g_model')
      : null;
    if (this.lastModel && model && model !== this.lastModel) {
      this.layer.querySelector('.ghibli-carrier-ticket')?.remove();
      this.cast.model(model.slice(0, 40));
      this.later(
        () => this.cite('job', 'still-chihiro006', undefined, { model: model.slice(0, 40) }),
        1400,
      );
    }
    if (model || this.lastModel === undefined) this.lastModel = model;

    for (const empty of document.querySelectorAll<HTMLElement>(
      '[data-testid="scatter-empty-state"]',
    )) {
      if (empty.querySelector('.ghibli-empty-art')) continue;
      const art = div('ghibli-empty-art');
      art.setAttribute('aria-hidden', 'true');
      art.append(sprite('calcifer', 'ghibli-ember'));
      this.hearthEmpty = true;
      this.cast.hearth(false);
      art.append(sprite('soot-3', ''), sprite('soot-2', ''), sprite('soot-konpeito', ''));
      const note = document.createElement('p');
      note.className = 'ghibli-empty-note';
      note.textContent = this.strings.railway.emptyNote;
      empty.append(art, note);
    }
    if (
      this.hearthEmpty &&
      !document.querySelector('[data-testid="scatter-empty-state"]') &&
      document.querySelector(CHART_SVG)
    ) {
      this.hearthEmpty = false;
      this.cast.hearth(true);
    }
    this.pinCard();

    for (const container of document.querySelectorAll(EXPORT_CONTAINER)) {
      if (this.watchedExports.has(container)) continue;
      this.watchedExports.add(container);
      this.exportObserver.observe(container, { childList: true });
    }

    // The ticket and the lines heard sit beside the passport stamps in the banner.
    // A page without the banner keeps them in the footer.
    const footer =
      document.querySelector<HTMLElement>('[data-testid="ghibli-theme-banner"] .ghibli-passport')
        ?.parentElement ?? document.querySelector<HTMLElement>(FOOTER);
    const step = readTicket();
    const punch = document.querySelector('.ghibli-train-punch');
    const heard = readLines().length;
    const want = `${step === 1 ? 'punch' : step === 2 ? 'ride' : 'clue'}-${heard}`;
    if (punch && ((punch as HTMLElement).dataset.step !== want || punch.parentElement !== footer))
      punch.remove();
    if (footer && !document.querySelector('.ghibli-train-punch')) {
      const kind = want.split('-')[0];
      const el =
        kind === 'punch'
          ? document.createElement('button')
          : kind === 'ride'
            ? document.createElement('a')
            : document.createElement('p');
      if (el instanceof HTMLButtonElement) el.type = 'button';
      else if (el instanceof HTMLAnchorElement) el.href = this.strings.railway.swampHref;
      el.className = 'ghibli-train-punch ghibli-ticket no-export';
      el.dataset.testid = 'ghibli-train-punch';
      el.dataset.step = want;
      const railway = this.strings.railway;
      const label = kind === 'punch' ? railway.punch : kind === 'ride' ? railway.ride : '';
      const hint = step === 0 ? railway.ticketHint : step >= 3 ? railway.ticket3 : '';
      el.textContent = [
        fill(railway.ticket, { n: step }),
        label || hint,
        fill(railway.linesHeard, { n: heard }),
      ]
        .filter(Boolean)
        .join(' · ');
      footer.append(el);
    }
  }

  /** The PNG export: a seal row under the chart, in the clone only, clear of the data. */
  private sealExport(clone: HTMLElement): void {
    if (clone.querySelector('.ghibli-export-seal')) return;
    for (const art of clone.querySelectorAll('.ghibli-night-set,.ghibli-run-tokens')) art.remove();
    const n = paintedPointCount();
    const seal = div('ghibli-export-seal');
    const mark = document.createElement('b');
    mark.textContent = '油屋';
    const text = document.createElement('span');
    text.textContent = fill(this.strings.railway.exportSeal, { n });
    seal.append(text, mark);
    clone.append(seal);
    if (document.documentElement.dataset.ghibliLantern === 'true') {
      clone.style.backgroundColor = '#eee1ce';
      for (const label of clone.querySelectorAll<SVGTextElement>(
        '.tick text,.x-axis-label,.y-axis-label',
      )) {
        label.style.fill = '#303348';
      }
    }
  }

  /** The door changes destination with the actual selection; its window counts on-plot dots. */
  private doorDial(): void {
    const control = document.querySelector<HTMLElement>('[data-testid="precision-multiselect"]');
    const label = control?.textContent?.trim().replaceAll(/(?<=\d)(?=[A-Z])/g, ' / ');
    if (!label) {
      this.horizon.querySelector('.ghibli-precision-dial')?.remove();
      this.precision = '';
      return;
    }
    let dial = this.horizon.querySelector<HTMLElement>('.ghibli-precision-dial');
    if (!this.precision) {
      this.precision = label;
      return;
    }
    const changed = this.precision !== label;
    if (!changed && !dial) return;
    this.precision = label;
    const svg = document.querySelector<SVGSVGElement>(CHART_SVG);
    const b = svg && plotBounds(svg);
    const points =
      svg?.querySelector<CanvasPointLayerElement>('.canvas-point-layer')?.scatterPoints?.() ?? [];
    const count = b ? points.filter((p) => selectedRun(p, b, 0)).length : 0;
    const zh = document.documentElement.lang.startsWith('zh');
    const line = zh
      ? `哈尔的门 · ${label} · ${count} 个点`
      : `Howl’s door · ${label} · ${count} points`;
    if (!dial) {
      dial = div('ghibli-precision-dial', this.horizon);
      dial.append(
        document.createElement('i'),
        still('portrait-howl', 'ghibli-speaker'),
        document.createElement('span'),
      );
    }
    if (dial.lastElementChild?.textContent !== line) {
      dial.lastElementChild!.textContent = line;
      (dial.firstElementChild as HTMLElement).style.transform =
        `rotate(${[...label].reduce((n, c) => n + (c.codePointAt(0) ?? 0), 0) % 360}deg)`;
    }
    if (changed) this.audio.play('wind', { volume: 0.24, gap: 600 });
  }

  /** A pin (or a mouse tooltip) prints the run's chip tower and its bundle of acorns. */
  private runTokens(host: HTMLElement, text: string, rate = ''): void {
    const chips = Number(
      /(?<chips>[\d,]+)\s*(?:chips?\b|芯片)/i.exec(text)?.groups?.chips?.replaceAll(',', ''),
    );
    const conc = Number(
      /(?:conc(?:urrency)?|并发(?:数)?)\s*[:：]?\s*(?<conc>[\d,]+)/i
        .exec(text)
        ?.groups?.conc?.replaceAll(',', ''),
    );
    if (!(chips > 0 || conc > 0)) return;
    if (host.matches(TOOLTIP)) {
      host =
        this.horizon.querySelector<HTMLElement>('.ghibli-hover-pocket') ??
        div('ghibli-hover-pocket', this.horizon);
    }
    const story = rate && this.pointStory?.conc === conc ? this.pointStory : null;
    const key = `${chips}:${conc}:${rate}:${story?.max}:${story?.nearFrontier}`;
    let tokens = host.querySelector<HTMLElement>('.ghibli-run-tokens');
    if (tokens?.dataset.run === key) return;
    if (!tokens) {
      tokens = div('ghibli-run-tokens no-export', host);
    }
    tokens.dataset.run = key;
    tokens.classList.toggle('is-tallest', story?.max === true);
    tokens.classList.toggle('is-wobbling', story?.nearFrontier === false);
    tokens.replaceChildren();
    const zh = document.documentElement.lang.startsWith('zh');
    if (chips > 0) {
      const row = document.createElement('span'),
        tower = document.createElement('b');
      tower.className = 'ghibli-stones';
      for (let i = 0; i < Math.min(13, chips); i++) tower.append(document.createElement('i'));
      row.append(sprite('heron-man', ''), tower, zh ? `${chips} 枚芯片石` : `${chips} chip stones`);
      tokens.append(row);
    }
    if (conc > 0) {
      const row = document.createElement('span'),
        n = Math.floor(Math.log2(conc));
      row.append(sprite('totoro-nod', ''));
      for (let i = 0; i < n; i++) {
        const acorn = document.createElement('i');
        acorn.className = 'ghibli-acorn';
        row.append(acorn);
      }
      row.append(zh ? `并发 ${conc} · ${n} 颗橡果` : `conc ${conc} · ${n} acorns`);
      tokens.append(row);
    }
    if (rate) {
      const receipt = document.createElement('span');
      receipt.className = 'ghibli-receipt';
      receipt.append(zh ? `油屋浴牌 · ${rate} tok/s/user` : `Bath token · ${rate} tok/s/user`);
      tokens.append(receipt);
    }
  }

  /** The export finished: Kiriko's line, and the generator meme with the real point count. */
  private readonly onAction = () => {
    this.cast.exported();
    if (performance.now() - this.exportAt > 60_000) return;
    this.exportAt = -Infinity;
    const n = paintedPointCount();
    this.cite('kiriko', 'still-kimitachi044', undefined, { n });
    this.later(
      () => this.showNote(fill(this.strings.railway.aiMeme, { n }), 'still-ponyo005'),
      QUOTE_MS + 400,
    );
  };

  /** The conductor punches the actual interactivity fare, never an interpolated value. */
  private afterPanelPaint(): void {
    const panel = document.querySelector<HTMLElement>('[data-testid="point-details-panel"]');
    const facts = panel?.querySelector('[data-pinned-config]')?.textContent ?? '';
    if (!panel || this.toast.dataset.pinFacts !== facts) this.retirePinQuote();
    const old = panel?.querySelector<HTMLElement>('.ghibli-pin-card');
    if (old && old.dataset.facts !== facts) {
      old.remove();
      panel?.querySelector('.ghibli-story-captions')?.remove();
    }
    if (!panel) {
      this.pinQuoteKey = '';
      return;
    }
    if (this.pinPaintPending) return;
    this.pinPaintPending = true;
    requestAnimationFrame(() =>
      this.later(() => {
        this.pinPaintPending = false;
        this.pinCard();
      }, 0),
    );
  }

  private pinCard(): void {
    if (this.pinPaintPending) return;
    const panel = document.querySelector<HTMLElement>('[data-testid="point-details-panel"]');
    const header = panel?.firstElementChild;
    const title = header?.querySelector('p.text-sm')?.textContent?.trim();
    if (!panel || !header || !title) {
      this.pinQuoteKey = '';
      this.retirePinQuote();
      return;
    }
    const metrics = [...panel.querySelectorAll('.pinned-metric-label')];
    const metric = metrics.find((el) => /tok\/s\/user/i.test(el.textContent ?? ''));
    const rate =
      metric?.parentElement?.querySelector('.pinned-metric-value')?.textContent?.trim() ?? '';
    const tokenText = metrics
      .find((el) => /tok\/\$/i.test(el.textContent ?? ''))
      ?.parentElement?.querySelector('.pinned-exact')
      ?.textContent?.replaceAll(',', '')
      .trim();
    const tokens = tokenText && Number.isFinite(Number(tokenText)) ? Number(tokenText) : null;
    const facts = panel.querySelector('[data-pinned-config]')?.textContent ?? '';
    const reading = this.boarding;
    const identity = `${title}:${facts}:${rate}:${tokens}:${reading?.run ?? ''}:${this.lastModel ?? ''}:${this.strings.quotes.ashitaka.line}`;
    let card = header.querySelector<HTMLElement>('.ghibli-pin-card');
    if (card?.dataset.fare === identity) return;
    if (!card) {
      card = div('ghibli-pin-card no-export');
      header.append(card);
    }
    card.dataset.facts = facts;
    card.dataset.fare = identity;
    const quote = this.strings.quotes.ashitaka;
    const line = document.createElement('span');
    line.textContent = `${quote.line} · ${quote.who.split(' · ')[0]}`;
    card.replaceChildren(still('portrait-ashitaka', 'ghibli-speaker'), line);
    this.runTokens(card, facts || panel.textContent || '', rate);
    const prev = this.previousFare;
    this.dock ??= new PorcoDock(this.layer);
    this.dock.compare(reading, prev?.model === this.lastModel ? (prev?.reading ?? null) : null, [
      tokens,
      prev?.tokens ?? null,
    ]);
    let stories = panel.querySelector<HTMLElement>('.ghibli-story-captions');
    if (!stories) {
      stories = div('ghibli-story-captions no-export');
      panel.querySelector('.overflow-y-auto')?.append(stories);
    }
    stories.replaceChildren();
    if (reading)
      runStories(stories, reading, prev?.model === this.lastModel ? (prev?.reading ?? null) : null);
    if (reading?.median && reading.tail) this.audio.workshopDuet(reading.median, reading.tail);
    if (
      rate &&
      prev &&
      prev.model === this.lastModel &&
      (prev.name !== title || prev.rate !== rate || prev.tokens !== tokens)
    ) {
      const fare = document.createElement('span');
      fare.className = 'ghibli-pin-fare';
      fare.textContent = fill(this.strings.ensemble.fare, { a: prev.rate, b: rate });
      fare.prepend(still('portrait-chihiro', 'ghibli-speaker'));
      card.append(fare);
      this.audio.play('chime', { volume: 0.2, gap: 400 });
      if (tokens !== null && prev.tokens !== null && tokens !== prev.tokens) {
        const flame = sprite('calcifer', 'ghibli-fare-flame');
        const delta = tokens - prev.tokens;
        const unit = new Intl.NumberFormat(document.documentElement.lang || 'en', {
          maximumFractionDigits: 0,
          signDisplay: 'always',
        }).format(delta);
        const caption = document.createElement('span');
        caption.className = 'ghibli-hearth-fare';
        caption.append(flame, `${unit} tok/$`);
        flame.style.height = `${20 + Math.min(16, (16 * Math.abs(delta)) / Math.max(1, prev.tokens))}px`;
        card.append(caption);
        const gold = document.createElement('span');
        gold.className = 'ghibli-gold-quote';
        gold.dataset.story = 'gold';
        const zh = document.documentElement.lang.startsWith('zh');
        const best = tokens > prev.tokens ? title : prev.name;
        gold.append(
          sprite('noface-offer', ''),
          zh
            ? `无脸男献金给 ${best}：每美元 ${new Intl.NumberFormat('zh').format(Math.max(tokens, prev.tokens))} 个词元`
            : `No-Face offers gold to ${best}: ${new Intl.NumberFormat('en').format(Math.max(tokens, prev.tokens))} tok/$`,
        );
        stories.append(gold);
        this.audio.play('crackle', { volume: 0.22, gap: 550 });
      }
    }
    if (rate) this.previousFare = { model: this.lastModel, name: title, rate, tokens, reading };
    const quoteKey = `${title}:${facts}:${rate}`;
    if (quoteKey !== this.pinQuoteKey) {
      this.retirePinQuote();
      this.pinQuoteKey = quoteKey;
      this.lineAt.delete('ashitaka');
      this.pinned();
      this.toast.dataset.pinFacts = facts;
      const body = this.toast.querySelector('.ghibli-toast-body');
      if (body) {
        const wait = document.createElement('span');
        wait.className = 'ghibli-toast-note';
        wait.textContent = fill(this.strings.ensemble.pin, { point: title });
        body.append(wait);
      }
      this.pinQuoteLive = true;
      this.tryToast();
    }
  }

  private retirePinQuote(): void {
    if (!this.pinQuoteLive) return;
    this.pinQuoteLive = false;
    this.toastPending = null;
    this.toast.classList.remove('is-visible');
    this.toast.replaceChildren();
    delete this.toast.dataset.pinFacts;
    window.clearTimeout(this.toastTimer);
  }

  /** A point was pinned: Ashitaka's line names it. */
  private pinned(): void {
    const panel = document.querySelector<HTMLElement>('[data-testid="point-details-panel"] p');
    const named = panel?.textContent?.replaceAll(/\s+/g, ' ').trim();
    if (named) {
      this.cast.pin(named.slice(0, 60));
      this.cite('ashitaka', 'portrait-ashitaka', undefined, { point: named.slice(0, 60) });
      return;
    }
    const tip = [...document.querySelectorAll<HTMLElement>(TOOLTIP)].find((el) => {
      const rect = el.getBoundingClientRect();
      return rect.width > 0 && getComputedStyle(el).visibility !== 'hidden' && el.textContent;
    });
    if (!tip) return;
    const text = [...tip.querySelectorAll('div, span, strong, b, p')]
      .map((el) => (el.children.length === 0 ? el.textContent : ''))
      .join('\n')
      .split('\n')
      .map((line) => line.trim());
    const point = text.find((line) => line && !/click|dismiss|点击/i.test(line)) ?? '';
    if (!point) return;
    this.cast.pin(point.slice(0, 60));
    this.cite('ashitaka', 'still-mononoke010', undefined, { point: point.slice(0, 60) });
  }

  /** Zooming a chart starts the No-Face chase, labelled with the axis the zoom left on top. */
  private readonly onWheel = (event: WheelEvent | MouseEvent) => {
    if (event.type === 'wheel' && !event.shiftKey && !event.ctrlKey && !event.metaKey) return;
    const target = event.target instanceof Element ? event.target : null;
    const svg = target?.closest<SVGSVGElement>(CHART_SVG);
    if (!svg) return;
    this.retireChartReadings();
    // A double-click boards the train even when stock resets an already-unzoomed chart.
    // Only syncZoom may publish a reading; the ticket is an independent gesture reward.
    if (event.type !== 'wheel') {
      const scale = (svg as SVGSVGElement & { __zoom?: { k: number } }).__zoom?.k ?? 1;
      this.boardingReadingUntil = Math.abs(scale - 1) < 0.0001 ? performance.now() + 5500 : 0;
      this.cast.hakuFlight();
    }
    if (punchTicket(1))
      this.later(() => this.showNote(this.strings.railway.ticket1), QUOTE_MS + 400);
    this.dirty = true;
  };

  private syncZoom(svg: SVGSVGElement): void {
    if (performance.now() - this.zoomResetAt < 450) return;
    const k = (svg as SVGSVGElement & { __zoom?: { k: number } }).__zoom?.k ?? 1;
    if (Math.abs(k - 1) < 0.0001 && performance.now() >= this.boardingReadingUntil) {
      this.horizon.querySelector('.ghibli-zoom-reading')?.remove();
      this.zoomSignature = '';
      return;
    }
    const top = topTick(svg),
      scale = k.toFixed(1),
      key = `${scale}/${top}`;
    if (!top || key === this.zoomSignature) return;
    this.zoomSignature = key;
    this.chase(scale, top);
  }
  private chase(scale: string, top: string): void {
    const card = div('ghibli-meme-chase');
    const faceless = document.createElement('figure');
    faceless.append(sprite('noface-offer', ''));
    const label1 = document.createElement('figcaption');
    label1.textContent = `${this.strings.railway.noFace}: ${scale ? `${Number(scale).toFixed(1)}×` : 'zoom'}`;
    faceless.append(label1);
    const girl = document.createElement('figure');
    girl.append(still('portrait-chihiro', ''));
    const label2 = document.createElement('figcaption');
    label2.textContent = `${this.strings.railway.chihiro}: ${top}`;
    girl.append(label2);
    card.append(faceless, girl);
    // Built like a film line, so it can fall back to the compact or docked token.
    const frame = div('ghibli-toast-frame is-meme-frame');
    frame.append(card);
    const who = document.createElement('span');
    who.className = 'ghibli-toast-who';
    who.textContent = this.strings.railway.chaseWho;
    const line = document.createElement('span');
    line.className = 'ghibli-toast-line';
    line.textContent = fill(this.strings.railway.noFaceMeme, {
      zoom: scale ? `${Number(scale).toFixed(1)}×` : '1.0×',
      top,
    });
    const body = div('ghibli-toast-body');
    body.append(who, line);
    let reading = this.horizon.querySelector<HTMLElement>('.ghibli-zoom-reading');
    if (!reading) reading = div('ghibli-zoom-reading no-export', this.horizon);
    reading.replaceChildren(frame, body);
    // The dragon is also the train conductor. This portrait stays on the ticket
    // when a double-click boards at 1× without a frontier available for flight.
    reading.append(sprite('haku', 'ghibli-ticket-conductor'));
    this.audio.play('chime', { volume: 0.25, rate: 0.9, gap: 500 });
    track('ghibli_meme_shown', { meme: 'no_face_chase' });
    if (punchTicket(1))
      this.later(() => this.showNote(this.strings.railway.ticket1), QUOTE_MS + 400);
  }

  private punchTrain(): void {
    if (!punchTicket(2)) return;
    document.querySelector('.ghibli-train-punch')?.remove();
    this.scanVisitEvents();
    this.showNote(this.strings.railway.ticket2, 'still-chihiro042');
  }

  /** A plain note on the token, with an optional still. */
  private showNote(text: string, frame?: string): void {
    const parts: HTMLElement[] = [];
    if (frame) {
      const picture = div('ghibli-toast-frame');
      picture.append(still(frame, ''));
      parts.push(picture);
    }
    const body = div('ghibli-toast-body');
    const note = document.createElement('span');
    note.className = 'ghibli-toast-note';
    note.textContent = text;
    body.append(note);
    parts.push(body);
    this.toast.replaceChildren(...parts);
    this.toast.classList.remove('is-quote', 'is-meme');
    this.showToast(QUOTE_MS);
  }

  // ---- input ----------------------------------------------------------------------------

  private readonly onInput = () => {
    this.lastInput = performance.now();
    if (this.gathered) this.scatter();
  };

  private readonly onPointerMove = (event: PointerEvent) => {
    this.screenings.hover(event.clientX, event.clientY);
    if (event.target instanceof Element && event.target.closest(CHART_SVG) && !this.hoverTimer) {
      this.hoverTimer = window.setTimeout(() => {
        this.hoverTimer = 0;
        const tip = [...document.querySelectorAll<HTMLElement>(TOOLTIP)].find(
          (e) => e.offsetWidth && getComputedStyle(e).visibility !== 'hidden',
        );
        if (tip) this.runTokens(tip, tip.textContent ?? '');
      }, 100);
    }
    this.pointer = { x: event.clientX, y: event.clientY };
    this.onInput();
    this.cast.pointer(event.clientX, event.clientY);
  };

  private readonly onKeyDown = (event: KeyboardEvent) => {
    this.onInput();
    if (event.key === 'Escape' && this.toast.classList.contains('is-visible'))
      this.toast.classList.remove('is-visible');
    if (event.metaKey || event.ctrlKey || event.altKey) return;
    const key = event.key.length === 1 ? event.key.toLowerCase() : event.key;
    this.keys = [...this.keys, key].slice(-KONAMI.length);
    if (this.keys.length === KONAMI.length && this.keys.every((value, i) => value === KONAMI[i])) {
      this.keys = [];
      this.summonCastle();
      return;
    }
    if (isEditable(event.target) || key.length !== 1) return;
    this.typed = (this.typed + key).slice(-12);
    const projection = this.typed.endsWith('blocktower')
      ? 'herontower'
      : screenings.find((k) => this.typed.endsWith(k));
    if (projection) {
      this.projectReading(projection as Screening);
      this.typed = '';
      return;
    }
    const match = WORDS.find((word) => this.typed.endsWith(word));
    if (match) {
      this.typed = '';
      this.word(match);
    }
  };

  private projectReading(projection: Screening): void {
    this.journeys.clear();
    this.screenings.open(projection);
    const cue = {
      kamaji: 'soot-rustle',
      doorway: 'chime',
      sanmask: 'kodama-rattle',
      herontower: 'wingflap',
      wavecrest: 'wave',
      goldoffer: 'coin',
      forestwalk: 'wind',
      cookfire: 'crackle',
    } as const;
    this.audio.play(cue[projection], { volume: 0.34, gap: 0, rate: 1.03 });
    this.dirty = true;
  }

  private readonly onPointerOver = (event: PointerEvent) => {
    const target = event.target instanceof Element ? event.target : null;
    if (!target) return;
    const exportButton = target.closest<HTMLElement>(EXPORT_BUTTON);
    if (exportButton) this.showOffer(exportButton);
    if (target.closest(ACTIVE_TAB)) this.audio.play('crackle', { volume: 0.22 });
  };

  private readonly onFocusIn = (event: FocusEvent) => {
    const target = event.target instanceof Element ? event.target : null;
    const exportButton = target?.closest<HTMLElement>(EXPORT_BUTTON);
    if (exportButton) this.showOffer(exportButton);
  };

  private retireChartReadings(afterStockPaint = false) {
    this.journeys.clear(afterStockPaint);
    this.screenings.clear();
    this.dock?.compare(null, null, [null, null]);
    this.pinQuoteKey = '';
    this.retirePinQuote();
    this.zoomSignature = '';
    this.boardingReadingUntil = 0;
    this.horizon.querySelector('.ghibli-zoom-reading')?.remove();
    document
      .querySelectorAll(
        '.ghibli-carrier-ticket,.ghibli-pin-card,.ghibli-story-captions,.ghibli-story-map',
      )
      .forEach((el) => el.remove());
  }
  private readonly beforeChartControl = (event: MouseEvent) => {
    const target = event.target instanceof Element ? event.target : null;
    if (
      target?.closest(
        'button[data-testid^=quick-filter-],[data-testid^=remove-filter-],[data-testid=clear-active-quick-filters]',
      )
    )
      this.filterPaintUntil = performance.now() + 250;
    const control = target?.closest<HTMLElement>(
      '[data-testid=scatter-reset-filter],[data-testid=zoom-reset-button]',
    );
    const reset = Boolean(control);
    if (reset) {
      if (control?.dataset.testid === 'zoom-reset-button') this.journeys.rememberBridgeDeparture();
      this.zoomResetAt = performance.now();
      this.later(() => this.requestFrame(), 1410);
    }
    if (
      target?.closest(
        '[data-testid=inference-run-context] button,[data-testid=inference-chart-configuration] button,[data-testid=replay-scrubber],[data-testid^=remove-filter-],[data-testid=clear-active-quick-filters]',
      )
    )
      this.retireChartReadings(reset);
    else if (
      target?.closest(
        '[data-testid=scatter-reset-filter],[data-testid=zoom-reset-button],[data-testid=model-selector],[data-testid=yaxis-metric-selector],[data-testid=xaxis-metric-selector],[data-testid=scale-type-selector],[data-testid=precision-multiselect],[data-testid=gpu-multiselect],[data-testid=scenario-selector],[data-testid=token-revenue-price-source],[data-testid^=quick-filter-] button,[data-testid=chart-legend] label,#date-picker,[data-day]',
      )
    )
      this.retireChartReadings(reset);
  };
  private readonly onClick = (event: MouseEvent) => {
    if (event.detail === 0) this.beforeChartControl(event);
    if (event.detail && event.target instanceof Element && event.target.closest(CHART_SVG))
      this.screenings.hover(event.clientX, event.clientY);
    if (event.target instanceof Element) this.journeys.control(event.target);
    const target = event.target instanceof Element ? event.target : null;
    if (target?.closest('[data-testid="zoom-reset-button"]')) {
      this.zoomResetAt = performance.now();
      this.later(() => this.requestFrame(), 1410);
      this.boardingReadingUntil = 0;
      this.zoomSignature = '';
      this.horizon.querySelector('.ghibli-zoom-reading')?.remove();
    }
    if (target?.closest(TAB_TRIGGER)) {
      this.audio.play('chime', { volume: 0.28, rate: random(0.94, 1.08) });
    }
    // After the Submissions page has drawn, so the line lands on that page, not the last one.
    if (target?.closest('[data-testid$="submissions"]'))
      this.once('job', () => this.later(() => this.cite('job'), 1600));
    const lantern = target?.closest('[data-testid="ghibli-lantern-toggle"]');
    if (lantern) {
      this.later(() => {
        if (lantern.getAttribute('aria-pressed') === 'true') this.cite('heart', 'portrait-sophie');
      }, 120);
    }
    const legend = target?.closest(LEGEND);
    if (legend && target?.closest('label, input, button')) {
      this.legendClick(legend);
      const row = target?.closest('label') ?? target?.closest('li');
      if (row && !target?.closest('input')) this.cast.seriesToggle(row);
    }
    const exportButton = target?.closest<HTMLElement>(EXPORT_BUTTON);
    if (exportButton) {
      this.exportAt = performance.now();
      this.showOffer(exportButton);
    }
    const chart = target?.closest<SVGSVGElement>(CHART_SVG);
    // A stock zoom may redraw the hit path between the two clicks. Listen to the
    // second click as well as dblclick; onWheel deduplicates the same gesture.
    if (chart && event.detail === 2) this.onWheel(event);
    if (chart) {
      // Let the stock click handler commit and paint its panel before reading
      // the canvas, measuring the roofline or composing a boarding story. A
      // phone pin can scroll to its panel during that paint: retain the page
      // position of the tapped run, not its obsolete viewport position.
      const px = event.pageX,
        py = event.pageY;
      requestAnimationFrame(() =>
        this.later(
          () => this.readPin(chart, px - window.scrollX, py - window.scrollY),
          performance.now() - this.zoomResetAt < 1400 ? 160 : 0,
        ),
      );
    }
    if (target?.closest('button.ghibli-train-punch')) this.punchTrain();
  };

  private readPin(chart: SVGSVGElement, x: number, y: number): void {
    if (!chart.isConnected) return;
    const points =
      chart
        .querySelector<CanvasPointLayerElement>('.canvas-point-layer')
        ?.scatterPoints?.()
        .filter((p) => selectedRun(p)) ?? [];
    const b = plotBounds(chart);
    const valid = points.filter(
      (p) =>
        b &&
        p.clientX >= b.left &&
        p.clientX <= b.right &&
        p.clientY >= b.top &&
        p.clientY <= b.bottom,
    );
    const nearest = valid.reduce<(typeof valid)[number] | null>(
      (best, p) =>
        !best ||
        Math.hypot(x - p.clientX, y - p.clientY) < Math.hypot(x - best.clientX, y - best.clientY)
          ? p
          : best,
      null,
    );
    this.pointStory = null;
    this.boarding = null;
    if (nearest && Math.hypot(x - nearest.clientX, y - nearest.clientY) < 22) {
      const d = nearest.datum as Partial<AggDataEntry>;
      this.screenings.rememberPin(nearest.datum as Parameters<FilmReadings['rememberPin']>[0]);
      this.journeys.pin(nearest.datum as Parameters<PictureJourneys['pin']>[0]);
      this.boarding = flightReading(d);
      const group = valid.filter((p) => {
        const item = p.datum as typeof d;
        return item.hwKey === d.hwKey && item.precision === d.precision;
      });
      let near: boolean | null = null;
      for (const line of chart.querySelectorAll<SVGPathElement>('path.roofline-path')) {
        if (line.dataset.curveKind === 'roofline' || Number(getComputedStyle(line).opacity) < 0.2)
          continue;
        const m = line.getScreenCTM();
        if (!m) continue;
        const len = line.getTotalLength();
        if (!len) continue;
        near ??= false;
        for (let i = 0; i <= 80; i++) {
          const p = line.getPointAtLength((len * i) / 80).matrixTransform(m);
          if (Math.hypot(p.x - nearest.clientX, p.y - nearest.clientY) < 8) {
            near = true;
            break;
          }
        }
        if (near) break;
      }
      if (typeof d.conc === 'number')
        this.pointStory = {
          conc: d.conc,
          max: group.every((p) => Number((p.datum as typeof d).conc) <= d.conc!),
          nearFrontier: near,
        };
    }
  }

  private readonly onVisibility = () => {
    if (document.visibilityState === 'visible') {
      this.lastTick = 0;
      this.dirty = true;
      this.requestFrame();
    }
  };

  destroy(): void {
    this.paintedChart.clear();
    this.journeys.clear();
    this.screenings.clear();
    clearTimeout(this.hoverTimer);
    this.seaObserver?.disconnect();
    this.seaObserver = null;
    this.destroyed = true;
    this.cast.destroy();
    this.offPassport();
    this.observer.disconnect();
    document.removeEventListener('pointerdown', this.beforeChartControl, true);
    this.footerObserver?.disconnect();
    this.footerObserver = null;
    this.trainCard?.remove();
    this.trainCard = null;
    window.removeEventListener('scroll', this.markDirty, { capture: true });
    window.removeEventListener('scroll', this.onToastScroll, { capture: true });
    window.removeEventListener('resize', this.markDirty);
    window.removeEventListener('pointermove', this.onPointerMove);
    window.removeEventListener('keydown', this.onKeyDown);
    window.removeEventListener('wheel', this.onWheel);
    document.removeEventListener('dblclick', this.onWheel, true);
    window.removeEventListener('inferencex:action', this.onAction);
    this.exportObserver.disconnect();
    for (const el of document.querySelectorAll(
      '.ghibli-empty-art, .ghibli-empty-note, .ghibli-train-punch, .ghibli-wash-in, .ghibli-pin-card, .ghibli-station-line',
    ))
      el.remove();
    window.removeEventListener('wheel', this.onInput);
    for (const card of document.querySelectorAll<HTMLElement>('[data-ghibli-film-frame]'))
      delete card.dataset.ghibliFilmFrame;
    window.removeEventListener('touchstart', this.onInput);
    document.removeEventListener('pointerover', this.onPointerOver);
    document.removeEventListener('focusin', this.onFocusIn);
    document.removeEventListener('click', this.onClick, true);
    document.removeEventListener('visibilitychange', this.onVisibility);
    this.audio.onMusicStart = null;
    if (this.frame !== undefined) cancelAnimationFrame(this.frame);
    if (this.scanTimer !== undefined) window.clearTimeout(this.scanTimer);
    if (this.toastTimer !== undefined) window.clearTimeout(this.toastTimer);
    if (this.toastScrollTimer !== undefined) window.clearTimeout(this.toastScrollTimer);
    for (const id of this.timers) window.clearTimeout(id);
    this.timers.clear();
    for (const animation of this.animations) animation.cancel();
    this.animations.clear();
    this.footerSea?.remove();
    this.footerSea = null;
    this.castle?.remove();
    this.horizon.remove();
    this.castle = null;
    this.charts.clear();
    this.kodama.clear();
    this.riders.clear();
    this.offer = null;
    this.layer.replaceChildren();
  }
}
