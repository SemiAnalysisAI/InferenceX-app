'use client';

import {
  useCallback,
  useEffect,
  useLayoutEffect,
  useRef,
  useState,
  useSyncExternalStore,
  type CSSProperties,
} from 'react';
import { createPortal } from 'react-dom';

import { CANVAS_POINT_LAYER_SELECTOR } from '@/lib/d3-chart/layers/canvas-point-registry';
import type { CanvasPointLayerElement } from '@/lib/d3-chart/layers/canvas-points';
import { plotBounds } from '@/lib/d3-chart/plot-bounds';
import { getHardwareConfig } from '@/lib/catalog/constants';
import { getDisplayLabel } from '@/lib/shared/utils';
import {
  METRIC_REGISTRY,
  resolveMetricConfigKey,
  type MetricDefinition,
  type MetricKey,
} from '@/components/inference/metric-registry';
import { formatHoverValue } from '@/components/inference/utils/tooltipUtils';
import { hasUserGesture, playSnap } from './lego-audio';
import { surveyLanes, type Spot, type Strip } from './lego-lanes';
import type { LegoRuntime } from './lego-runtime';
import {
  getLegoState,
  getServerLegoState,
  onLegoEffect,
  onStudAward,
  prefersReducedMotion,
  subscribeLego,
  type CameoId,
  type CrewId,
  type StudAward,
} from './lego-store';
import { fill, type LegoStrings } from './lego-strings';

const IMG = '/decorative/lego/img/';

interface CrewSpec {
  id: CrewId;
  file: string;
  /** Natural size of the cutout, used to reserve its box. */
  width: number;
  height: number;
  mode: 'walk' | 'float';
  speed: number;
  start: number;
}

/** The construction-worker slot is filled by a different figure on each visit. */
const WORKERS = ['builder.webp', 'foreman.webp', 'gail.webp'] as const;

/** Narrowest a minifigure button may be, in CSS px. */
const MIN_TAP = 30;
/** How often the crew loop looks for a stage again while nobody is on one. */
const CREW_REST_MS = 600;

const CREW: readonly CrewSpec[] = [
  {
    id: 'emmet',
    file: 'emmet.webp',
    width: 104,
    height: 176,
    mode: 'walk',
    speed: 26,
    start: 0.2,
  },
  {
    id: 'builder',
    file: 'builder.webp',
    width: 104,
    height: 176,
    mode: 'walk',
    speed: 17,
    start: 0.62,
  },
  {
    id: 'wyldstyle',
    file: 'wyldstyle.webp',
    width: 104,
    height: 176,
    mode: 'walk',
    speed: 21,
    start: 0.9,
  },
  {
    id: 'unikitty',
    file: 'unikitty.webp',
    width: 104,
    height: 176,
    mode: 'walk',
    speed: 13,
    start: 0.42,
  },
  {
    id: 'benny',
    file: 'benny.webp',
    width: 104,
    height: 176,
    mode: 'float',
    speed: 9,
    start: 0.78,
  },
];

interface Stage {
  left: number;
  right: number;
  y: number;
  kind: 'chart' | 'card' | 'banner' | 'footer' | 'none';
  /** Element the stretch was measured on, and where it was then; lets a scroll move the stage. */
  anchor: Element | null;
  anchorLeft: number;
  anchorTop: number;
}

const NO_STAGE: Stage = {
  left: 0,
  right: 0,
  y: 0,
  kind: 'none',
  anchor: null,
  anchorLeft: 0,
  anchorTop: 0,
};

const INTERACTIVE =
  "a, button, input, select, textarea, label, summary, [role='tab'], [role='button'], [role='switch'], [role='combobox'], [role='slider'], [tabindex]:not([tabindex='-1'])";
const CHART_SVG = 'svg[data-testid="d3-chart-svg"]';
const RAIL_CHART = '[data-testid="chart-figure"]';
const FRONT_PLATES = new Set([
  'cast-pin',
  'cast-series',
  'cast-gear',
  'cast-zoom',
  'cast-reset',
  'cast-crown',
  'cast-compare',
  'cast-booklet',
  'cast-cop',
  'cast-oracle',
  'cast-bridge',
  'cast-octan',
  'cast-couch',
  'cast-helmet',
  'cast-managers',
  'cast-foot',
  'separator',
  'city',
  'yoda',
  'sus',
  'kragle',
  'line-black',
]);
const CHART_READING =
  /^(?:cast-(?:pin|zoom|compare|crown|booklet|reset|gear|cop|oracle|bridge|octan(?:-count)?|couch|helmet(?:-landing)?|parts|newest|separator-run|managers|series(?:-off|-on)?|metalbeard-haul|trench-run|cheese-slope|trophy-podium|city-race|stud-price-tag|technic-ratio|batman-first-try|kragle-series-off|awesome-leader|spaceship-slope|taco-countdown|duplo-arrival|head-swap|barefoot-brick|sorting-tray|stud-stack|the-special|missing-pants|closest-series|ideas-supporters|six-bricks|classic-space|instruction-steps|lloyd-spinjitzu|falcon-payload|stud-ruler|cop-leader-flip|newsroom-filter|starting-grid|sku-shelf|cloud-cost-tier)|line-couch|city-reading|konami|sus|yoda)$/u;
const FEATURED_RAIL_READING =
  /^(?:cast-|line-(?:couch|business)$|city-reading$|konami$|kragle$|sus$|yoda$|legend$|chain$|foot-count$)/u;
const LONG_RAIL_READING = new Set([
  'cast-couch',
  'line-couch',
  'cast-cop',
  'cast-helmet',
  'cast-oracle',
  'cast-barefoot-brick',
  'cast-separator-run',
]);
// These captions report a completed action rather than describing the current plot.
const ACTION_RAIL_READING = new Set(['cast-reset', 'cast-series']);
const INDEPENDENT_RAIL_LINES = new Set(['cast-foot', 'cast-foot-2', 'line-pants', 'batman-3']);
const dockedDatumMoment = (topic?: string) =>
  topic === 'cast-helmet-landing' ? 'helmet' : topic === 'cast-octan-count' ? 'octan' : undefined;
/** Text that ignores the pointer, so hit testing cannot see it. */
const QUIET_TEXT = "[data-testid='chart-instructions']:not([data-dismissed])";
const SAMPLE_STEP = 14;
/** Anything that opens over the page; the crew and the ship step aside for it. */
const OVERLAYS =
  "[data-testid='mobile-menu'], [role='dialog'], [role='menu'], [role='listbox'], [data-radix-popper-content-wrapper], [data-slot='popover-content'], [data-slot='select-content'], [data-slot='dropdown-menu-content']";

interface Box {
  left: number;
  right: number;
  top: number;
  bottom: number;
}

const inBox = (box: Box, x: number, y: number, pad: number) =>
  x >= box.left - pad && x <= box.right + pad && y >= box.top - pad && y <= box.bottom + pad;

/** True when the element's own text (not a child's) is drawn at this point. */
function hasTextAt(element: Element, x: number, y: number): boolean {
  for (const node of element.childNodes) {
    if (node.nodeType !== Node.TEXT_NODE || !node.nodeValue?.trim()) continue;
    const range = document.createRange();
    range.selectNodeContents(node);
    for (const box of range.getClientRects()) if (inBox(box, x, y, 6)) return true;
  }
  return false;
}

/** True when a figure standing at this point would cover a control, text or a picture. */
function isTaken(x: number, y: number, quiet: readonly Box[]): boolean {
  for (const box of quiet) if (inBox(box, x, y, 6)) return true;
  let element = document.elementFromPoint(x, y);
  if (element?.closest('.lego-scene')) {
    element =
      document.elementsFromPoint(x, y).find((candidate) => !candidate.closest('.lego-scene')) ??
      null;
  }
  if (!element) return false;
  if (element.closest(INTERACTIVE)) return true;
  if (element instanceof SVGElement) {
    // Chart plots are fine to stand on; chart text and icons are not.
    return element.closest('text') !== null || element.closest(CHART_SVG) === null;
  }
  if (element instanceof HTMLImageElement || element instanceof HTMLCanvasElement) {
    // The chart's own point canvas and the box art are scenery.
    return !element.matches('.canvas-point-surface, .lego-box-art');
  }
  return hasTextAt(element, x, y);
}

/** Longest stretch of the line at `y` where a figure of this height covers nothing. */
function freeRun(
  from: number,
  to: number,
  y: number,
  spriteHeight: number,
  quiet: readonly Box[],
): [number, number] | null {
  let best: [number, number] | null = null;
  let start: number | null = null;
  const close = (end: number) => {
    if (start !== null && (!best || end - start > best[1] - best[0])) best = [start, end];
    start = null;
  };
  // Feet, chest, head, and the height Benny hovers at.
  const takenAt = (at: number) =>
    [0.12, 0.5, 0.92, 1.35].some((part) => isTaken(at, y - spriteHeight * part, quiet));
  let x = from;
  for (; x <= to; x += SAMPLE_STEP) {
    const taken = takenAt(x);
    if (taken) close(x - SAMPLE_STEP);
    else if (start === null) start = x;
  }
  close(x - SAMPLE_STEP);
  return best;
}

function findStage(spriteHeight: number, small: boolean, still = false): Stage {
  const headerBottom = document.querySelector('header')?.getBoundingClientRect().bottom ?? 56;
  const minTop = Math.max(headerBottom, 0) + spriteHeight * 1.5 + 4;
  const maxTop = window.innerHeight - 24;
  const minRun = small ? 84 : 132;
  // Half a figure of room at each end of the stretch.
  const inset = spriteHeight * 0.36;
  const quiet: Box[] = [];
  document.querySelectorAll(QUIET_TEXT).forEach((element) => {
    const range = document.createRange();
    range.selectNodeContents(element);
    for (const box of range.getClientRects()) quiet.push(box);
  });
  const rail = document.querySelector('.lego-caption-rail');
  if (rail) quiet.push(rail.getBoundingClientRect());
  const settle = (
    anchor: Element,
    from: number,
    to: number,
    y: number,
    kind: Stage['kind'],
  ): Stage | null => {
    const run = freeRun(from, to, y, spriteHeight, quiet);
    if (!run || run[1] - run[0] - inset * 2 < minRun) return null;
    const box = anchor.getBoundingClientRect();
    return {
      left: run[0] + inset,
      right: run[1] - inset,
      y,
      kind,
      anchor,
      anchorLeft: box.left,
      anchorTop: box.top,
    };
  };
  // A plot in view: the crew walks its bottom edge, feet on the x-axis line, and keeps
  // walking (see the step loop). With reduced motion nobody travels, so the plot is left to
  // the resting cast and the crew stands where it would stand without a chart.
  if (!still) {
    for (const svg of document.querySelectorAll(CHART_SVG)) {
      const bounds = plotBounds(svg);
      if (!bounds || bounds.bottom < minTop || bounds.bottom > window.innerHeight - 2) continue;
      if (bounds.right - bounds.left < 160) continue;
      const box = svg.getBoundingClientRect();
      return {
        left: bounds.left + 4,
        right: bounds.right - 4,
        y: svg.parentElement?.querySelector('.lego-cast-empty')
          ? bounds.bottom - (bounds.bottom - bounds.top) * 0.44
          : bounds.bottom,
        kind: 'chart',
        anchor: svg,
        anchorLeft: box.left,
        anchorTop: box.top,
      };
    }
  }
  const cards = document.querySelectorAll<HTMLElement>("main [data-slot='card']");
  for (let index = 0, tried = 0; index < cards.length && tried < 4; index++) {
    const box = cards[index].getBoundingClientRect();
    if (box.width < 220 || box.top < minTop || box.top > maxTop) continue;
    tried++;
    // Stand on the studs, not behind them.
    const stage = settle(cards[index], box.left + 26, box.right - 26, box.top - 8, 'card');
    if (stage) return stage;
  }
  // No chart or free card edge in view: the floor of the box art, then the footer course.
  const banner = document.querySelector('.lego-box');
  if (banner) {
    const box = banner.getBoundingClientRect();
    const y = box.bottom - 7;
    if (y >= minTop && y <= maxTop) {
      const stage = settle(banner, box.left + 14, box.right - 14, y, 'banner');
      if (stage) return stage;
    }
  }
  const footer = document.querySelector("footer[data-testid='footer']");
  if (footer) {
    const box = footer.getBoundingClientRect();
    if (box.top >= minTop && box.top <= maxTop) {
      const stage = settle(footer, box.left + 14, box.right - 14, box.top + 1, 'footer');
      if (stage) return stage;
    }
  }
  return NO_STAGE;
}

/** Follow the anchor between measurements so the crew stays put while the page scrolls. */
function followAnchor(stage: Stage): Stage {
  if (!stage.anchor) return stage;
  if (!stage.anchor.isConnected) return NO_STAGE;
  const box = stage.anchor.getBoundingClientRect();
  const dx = box.left - stage.anchorLeft;
  const dy = box.top - stage.anchorTop;
  if (dx === 0 && dy === 0) return stage;
  return {
    ...stage,
    left: stage.left + dx,
    right: stage.right + dx,
    y: stage.y + dy,
    anchorLeft: box.left,
    anchorTop: box.top,
  };
}

/** Captions on screen at once. */
const MAX_CAPTIONS = 3;
const SINGLE_CAPTION = '(width < 1024px)';

interface Toast {
  id: number;
  text: string;
  tone: 'shout' | 'note';
  topic?: string;
  ms?: number;
  next?: boolean;
}

/** Split only a plate that really wraps past the rail, using its rendered font and width. */
function platePages(text: string, plate: HTMLElement, rail: HTMLElement): string[] {
  const style = getComputedStyle(plate);
  const probe = document.createElement('span');
  Object.assign(probe.style, {
    position: 'absolute',
    inset: '0 auto auto 0',
    visibility: 'hidden',
    width: `${plate.clientWidth - parseFloat(style.paddingLeft) - parseFloat(style.paddingRight)}px`,
  });
  plate.append(probe);
  const compact = window.matchMedia(SINGLE_CAPTION).matches;
  // The phone rail has no neighboring plates. Its centered shout may use the
  // narrow space on either side of the backplate without resizing the chart.
  const reserve = compact ? (plate.dataset.tone === 'shout' ? -10 : 8) : 0;
  const room =
    rail.clientHeight -
    parseFloat(style.paddingTop) -
    parseFloat(style.paddingBottom) -
    parseFloat(style.borderTopWidth) -
    parseFloat(style.borderBottomWidth) -
    reserve;
  const fits = (value: string) => {
    probe.textContent = value;
    return probe.offsetHeight <= room;
  };
  const pages: string[] = [];
  let left = text;
  while (left && !fits(left)) {
    const chars = [...left];
    let lo = 1;
    let hi = chars.length;
    while (lo < hi) {
      const mid = Math.ceil((lo + hi) / 2);
      if (fits(chars.slice(0, mid).join(''))) lo = mid;
      else hi = mid - 1;
    }
    let part = chars.slice(0, lo).join('');
    // Keep words together when there is a space towards the end of the plate.
    const space = part.lastIndexOf(' ');
    if (space >= part.length * 0.7 && chars[lo] && /\S/u.test(chars[lo])) {
      part = part.slice(0, space);
    }
    pages.push(part.trim());
    left = left.slice(part.length).trimStart();
  }
  if (left) pages.push(left);
  probe.remove();
  return pages;
}

function RailToast({ entry, done }: { entry: Toast; done: (id: number) => void }) {
  const plate = useRef<HTMLParagraphElement>(null);
  const [pages, setPages] = useState([entry.text]);
  const [page, setPage] = useState(0);
  useLayoutEffect(() => {
    const element = plate.current;
    const rail = element?.closest<HTMLElement>('.lego-caption-rail');
    if (!element || !rail) return;
    let fitKey = '';
    const measure = (force = false) => {
      if (!element.clientWidth) return;
      const key = `${element.clientWidth}:${rail.clientHeight}:${getComputedStyle(element).fontSize}`;
      if (!force && key === fitKey) return;
      fitKey = key;
      const next = platePages(entry.text, element, rail);
      setPages((previous) => {
        // A bridge caption can briefly have a wider seat as a neighboring
        // plate ends. Don't interrupt a paged sentence just to show it in one.
        if (entry.topic === 'cast-bridge' && previous.length > 1 && next.length === 1)
          return previous;
        if (next.length === previous.length && next.every((chunk, i) => chunk === previous[i])) {
          return previous;
        }
        return next;
      });
    };
    const observer = new ResizeObserver(() => measure());
    const fonts = () => measure(true);
    observer.observe(element);
    document.fonts.addEventListener('loadingdone', fonts);
    measure();
    return () => {
      observer.disconnect();
      document.fonts.removeEventListener('loadingdone', fonts);
    };
  }, [entry.text, entry.topic]);
  useLayoutEffect(() => setPage(0), [pages]);
  useEffect(() => {
    let remaining = Math.max(entry.ms ?? 0, 9000);
    let start = 0;
    let timer = 0;
    const sync = () => {
      if (document.hidden) {
        if (timer) {
          window.clearTimeout(timer);
          remaining -= performance.now() - start;
          timer = 0;
        }
      } else if (!timer) {
        start = performance.now();
        timer = window.setTimeout(
          () => {
            if (page + 1 === pages.length) done(entry.id);
            else setPage(page + 1);
          },
          Math.max(0, remaining),
        );
      }
    };
    document.addEventListener('visibilitychange', sync);
    sync();
    return () => {
      window.clearTimeout(timer);
      document.removeEventListener('visibilitychange', sync);
    };
  }, [done, entry.id, entry.ms, page, pages]);
  return (
    <p
      ref={plate}
      className="lego-toast"
      data-tone={entry.tone}
      data-page={page}
      data-lego-caption-id={entry.id}
      data-lego-topic={entry.topic}
      data-lego-moment={dockedDatumMoment(entry.topic)}
    >
      {entry.topic === 'batman-3' && (
        <img
          className="lego-rail-batman"
          src={`${IMG}batman.webp`}
          alt=""
          width={30}
          height={36}
          decoding="async"
          draggable={false}
        />
      )}
      {pages.length > 1 ? (
        <>
          <span className="sr-only">{entry.text}</span>
          <span aria-hidden="true">{pages[page] ?? pages[0]}</span>
        </>
      ) : (
        entry.text
      )}
    </p>
  );
}

/** Cutouts shown by a cameo, with their natural size. */
const CAMEO_ART: Record<CameoId, { file: string; width: number; height: number }> = {
  business: { file: 'business.webp', width: 104, height: 176 },
  glue: { file: 'kragle.webp', width: 320, height: 178 },
  badcop: { file: 'badcop.webp', width: 108, height: 176 },
  vitruvius: { file: 'vitruvius.webp', width: 156, height: 176 },
  yoda: { file: 'yoda.webp', width: 137, height: 176 },
  batman: { file: 'batman.webp', width: 147, height: 176 },
  sus: { file: 'piece-26047.webp', width: 180, height: 125 },
};

const DOCK_ART = {
  spaceship: { file: 'spaceship.webp', width: 439, height: 300 },
  helicopter: { file: 'rescue-helicopter.webp', width: 420, height: 269 },
} as const;
type DockArt = keyof typeof DOCK_ART;

// ---------------------------------------------------------------- helicopter rescue
// "A man has fallen into the river in LEGO City!" The rescue helicopter of set 7903 flies to
// a low data point of a chart on screen. It hovers above the chart, clear of its title and
// controls, and lowers a straight lifeline with a life ring that stops just above the point.
// The point is the lowest one that can be reached without the line or the ring touching any
// other point, series line, series label, axis, title or control (reachPoint). Where no point
// can be reached that way the helicopter hovers and nothing enters the plot. Nothing here takes
// pointer events and everything is gone after eight seconds.

const HELI_RATIO = DOCK_ART.helicopter.height / DOCK_ART.helicopter.width;
/** Where the lifeline leaves the helicopter, as a fraction of the cutout. */
const WINCH = { x: 0.52, y: 0.78 };
/** Life ring: its size, and the gap it keeps above the marker it is lowered to. */
const RING = 18;
const RING_GAP = 12;
const RESCUE_MS = 8200;
/** How far the plot may drift, in pixels, before a rescue in progress is called off. */
const RESCUE_SLACK = 96;
const CONTROLS = "button, a[href], [role='tab'], [role='switch'], input, select";

interface RescuePoint {
  x: number;
  y: number;
  datum: unknown;
  color: string;
}

interface RescueTarget {
  /** Visible data points, lowest first, in viewport pixels. */
  points: RescuePoint[];
  plotLeft: number;
  plotRight: number;
  plotTop: number;
  plotBottom: number;
  /** The chart the points belong to: the rescue follows it if the page shifts a little. */
  plot: SVGSVGElement;
  layer: CanvasPointLayerElement;
}

function findRescueTarget(): RescueTarget | null {
  const header = document.querySelector('header')?.getBoundingClientRect().bottom ?? 0;
  for (const layer of document.querySelectorAll<CanvasPointLayerElement>(
    CANVAS_POINT_LAYER_SELECTOR,
  )) {
    const svg = layer.ownerSVGElement;
    const bounds = svg ? plotBounds(svg) : null;
    const points = typeof layer.scatterPoints === 'function' ? layer.scatterPoints() : null;
    if (!svg || !bounds || !points) continue;
    // The top of the plot has to be on screen with some of the plot under it.
    if (bounds.top < header + 2 || bounds.top > window.innerHeight - 110) continue;
    const floor = Math.min(bounds.bottom, window.innerHeight - 20);
    const seen: RescuePoint[] = [];
    for (const point of points) {
      if (point.opacity < 0.5 || point.faded) continue;
      if (point.clientX < bounds.left || point.clientX > bounds.right) continue;
      if (point.clientY < bounds.top || point.clientY > bounds.bottom) continue;
      seen.push({
        x: point.clientX,
        y: point.clientY,
        datum: point.datum,
        color: point.color,
      });
    }
    if (seen.length > 0) {
      seen.sort((one, other) => other.y - one.y);
      if (seen[0].y > floor) continue;
      return {
        points: seen,
        plotLeft: bounds.left,
        plotRight: bounds.right,
        plotTop: bounds.top,
        plotBottom: bounds.bottom,
        plot: svg,
        layer,
      };
    }
  }
  return null;
}

const RESCUE_CAPTIONS =
  '.lego-caption-rail, .lego-toast, .lego-plot-plate, .lego-movie-caption, .lego-bubble, .lego-empty-sign';
const pathRect = (left: number, top: number, right: number, bottom: number) =>
  `M${left} ${top}H${right}V${bottom}H${left}Z`;

/** Clip the rescue film, never the readings. Merge intervals so overlapping plates cannot
 * punch a hole back into the protected area under the even-odd fill rule. */
function rescueClip(): string {
  const vw = window.innerWidth;
  const vh = window.innerHeight;
  const boxes = [...document.querySelectorAll(RESCUE_CAPTIONS)]
    .map((element) => element.getBoundingClientRect())
    .filter(
      ({ width, height, top, bottom, left, right }) =>
        width > 0 && height > 0 && bottom > 0 && top < vh && right > 0 && left < vw,
    )
    .map(({ top, right, bottom, left }) => ({
      top: Math.max(0, Math.floor(top) - 3),
      right: Math.min(vw, Math.ceil(right) + 3),
      bottom: Math.min(vh, Math.ceil(bottom) + 3),
      left: Math.max(0, Math.floor(left) - 3),
    }));
  const edges = [...new Set(boxes.flatMap(({ top, bottom }) => [top, bottom]))].sort(
    (a, b) => a - b,
  );
  let path = pathRect(0, 0, vw, vh);
  for (let i = 0; i < edges.length - 1; i++) {
    const top = edges[i];
    const bottom = edges[i + 1];
    const row = boxes
      .filter((box) => box.top <= top && box.bottom >= bottom)
      .sort((a, b) => a.left - b.left);
    let end = -1;
    let start = 0;
    for (const { left, right } of row) {
      if (left > end) {
        if (end >= 0) path += pathRect(start, top, end, bottom);
        start = left;
      }
      end = Math.max(end, right);
    }
    if (end >= 0) path += pathRect(start, top, end, bottom);
  }
  return `path(evenodd, "${path}")`;
}

/** Top edge of the first scatter plot on the page, in viewport coordinates, on screen or not. */
function findPlotTop(): number | null {
  for (const layer of document.querySelectorAll<CanvasPointLayerElement>(
    CANVAS_POINT_LAYER_SELECTOR,
  )) {
    const bounds = layer.ownerSVGElement ? plotBounds(layer.ownerSVGElement) : null;
    if (bounds && typeof layer.scatterPoints === 'function') return bounds.top;
  }
  return null;
}

/** Controls and lines of text between the header and the plot: the helicopter covers neither. */
function hoverObstacles(bandTop: number, bandBottom: number): DOMRect[] {
  const inBand = (box: DOMRect) =>
    box.width > 0 && box.height > 0 && box.bottom > bandTop && box.top < bandBottom;
  const boxes: DOMRect[] = [];
  for (const control of document.querySelectorAll(CONTROLS)) {
    // The walking crew keeps moving and is the theme's own decoration, not a site control.
    if (control.closest('.lego-scene')) continue;
    const box = control.getBoundingClientRect();
    if (inBand(box)) boxes.push(box);
  }
  const walker = document.createTreeWalker(
    document.querySelector('main') ?? document.body,
    NodeFilter.SHOW_ELEMENT | NodeFilter.SHOW_TEXT,
    {
      acceptNode(node) {
        if (node.nodeType === Node.TEXT_NODE)
          return node.nodeValue?.trim() ? NodeFilter.FILTER_ACCEPT : NodeFilter.FILTER_REJECT;
        const box = (node as Element).getBoundingClientRect();
        // No box of its own (display: contents): its children may still be in the band.
        if (box.width === 0 && box.height === 0) return NodeFilter.FILTER_SKIP;
        return inBand(box) ? NodeFilter.FILTER_SKIP : NodeFilter.FILTER_REJECT;
      },
    },
  );
  const range = document.createRange();
  while (walker.nextNode()) {
    range.selectNodeContents(walker.currentNode);
    for (const box of range.getClientRects()) if (inBand(box)) boxes.push(box);
  }
  return boxes;
}

const INK_CELL = 2;
/** Parts of the page a caption must not sit on while the page is falling apart. */
const PAGE_PARTS =
  "header, footer, [data-slot='card'], [data-slot='control-panel'], [role='dialog'], [data-testid='lego-theme-banner'], a, button, h1, h2, h3, p, table, svg, img";

function shown(element: Element): boolean {
  const style = getComputedStyle(element);
  return style.display !== 'none' && style.visibility !== 'hidden' && style.opacity !== '0';
}

/**
 * Everything the lifeline and the life ring must stay clear of, as a grid over the viewport:
 * the text and controls above the plot, and inside it every marker, series line, series label,
 * tick label and axis title.
 */
function readInk(target: RescueTarget, above: readonly DOMRect[]): (box: Box) => boolean {
  const cols = Math.ceil(window.innerWidth / INK_CELL);
  const rows = Math.ceil(window.innerHeight / INK_CELL);
  const cells = new Uint8Array(cols * rows);
  const mark = (box: Box, pad: number) => {
    const c0 = Math.max(0, Math.floor((box.left - pad) / INK_CELL));
    const c1 = Math.min(cols - 1, Math.floor((box.right + pad) / INK_CELL));
    const r0 = Math.max(0, Math.floor((box.top - pad) / INK_CELL));
    const r1 = Math.min(rows - 1, Math.floor((box.bottom + pad) / INK_CELL));
    for (let row = r0; row <= r1; row++) cells.fill(1, row * cols + c0, row * cols + c1 + 1);
  };
  for (const box of above) mark(box, 5);
  for (const path of target.plot.querySelectorAll<SVGPathElement>(
    'g.zoom-group path:not(.dot-hit-area)',
  )) {
    const matrix = path.getScreenCTM();
    const parent = path.parentElement;
    if (!matrix || !shown(path) || (parent && !shown(parent))) continue;
    const length = path.getTotalLength();
    for (let at = 0; at <= length; at += 2) {
      const point = path.getPointAtLength(at);
      const x = matrix.a * point.x + matrix.c * point.y + matrix.e;
      const y = matrix.b * point.x + matrix.d * point.y + matrix.f;
      mark({ left: x, right: x, top: y, bottom: y }, 4);
    }
  }
  for (const label of target.plot.querySelectorAll('g.line-label, text, g.zoom-group line')) {
    if (label.closest('.ruler-group') || !shown(label)) continue;
    const box = label.getBoundingClientRect();
    if (box.width > 0 || box.height > 0) mark(box, 4);
  }
  const all = typeof target.layer.scatterPoints === 'function' ? target.layer.scatterPoints() : [];
  for (const point of all) {
    if (point.opacity < 0.02) continue;
    // A marker is a brick about sixteen pixels wide.
    mark(
      {
        left: point.clientX,
        right: point.clientX,
        top: point.clientY,
        bottom: point.clientY,
      },
      10,
    );
  }
  return (box) => {
    const c0 = Math.max(0, Math.floor(box.left / INK_CELL));
    const c1 = Math.min(cols - 1, Math.floor(box.right / INK_CELL));
    const r0 = Math.max(0, Math.floor(box.top / INK_CELL));
    const r1 = Math.min(rows - 1, Math.floor(box.bottom / INK_CELL));
    for (let row = r0; row <= r1; row++) {
      for (let col = c0; col <= c1; col++) if (cells[row * cols + col]) return true;
    }
    return false;
  };
}

interface Reach {
  /** The point being rescued. */
  x: number;
  y: number;
  /** Top-left corner of the hovering helicopter, or null when it has no free spot. */
  craft: Spot | null;
  /** Whether the lifeline can run from the winch to the ring without touching anything. */
  line: boolean;
}

function ringTopOf(point: { y: number }): number {
  return point.y - RING_GAP - RING;
}

/**
 * Who gets rescued, and from where. The life ring goes just over the lowest marker that has
 * clear space above it. The helicopter hovers on a free spot over the chart card, and the
 * lifeline is drawn only if it can run straight from the winch to the ring without touching
 * text, a control, another marker, a series line or a label, entering the plot through its top
 * edge: plumb onto a point in the lower half of the plot if one allows it, otherwise at a slant
 * onto a low point that does. Null when no marker has room for the ring.
 */
function reachPoint(target: RescueTarget, width: number, height: number): Reach | null {
  const ceiling = (document.querySelector('header')?.getBoundingClientRect().bottom ?? 0) + 2;
  const above = hoverObstacles(ceiling, target.plotTop);
  const inked = readInk(target, above);
  const base = target.plotTop - 8 - height;
  // Over the studs of the chart card's top edge, not down beside its title and toolbar.
  const cardTop = target.plot.closest("[data-slot='card']")?.getBoundingClientRect().top;
  const perch = cardTop === undefined ? base : Math.min(base, cardTop + 12 - height);
  const covers = (box: Box) =>
    above.some(
      (other) =>
        other.right > box.left - 4 &&
        other.left < box.right + 4 &&
        other.bottom > box.top - 4 &&
        other.top < box.bottom + 4,
    );
  const lineClear = (fromX: number, fromY: number, toX: number, toY: number) => {
    const steps = Math.max(1, Math.ceil(Math.hypot(toX - fromX, toY - fromY) / 3));
    for (let step = 0; step <= steps; step++) {
      const x = fromX + ((toX - fromX) * step) / steps;
      const y = fromY + ((toY - fromY) * step) / steps;
      if (inked({ left: x - 2, right: x + 2, top: y - 1, bottom: y + 1 })) return false;
    }
    return true;
  };
  const open = target.points.slice(0, 1).filter((point) => {
    const ringTop = ringTopOf(point);
    return (
      ringTop > target.plotTop + 8 &&
      point.x - RING / 2 > target.plotLeft + 3 &&
      point.x + RING / 2 < target.plotRight - 3 &&
      !inked({
        left: point.x - RING / 2 - 2,
        right: point.x + RING / 2 + 2,
        top: ringTop - 2,
        bottom: ringTop + RING,
      })
    );
  });
  const hoverFor = (point: { x: number; y: number }, shift: number): Spot | null => {
    const left = point.x + shift - width * WINCH.x;
    if (left < 4 || left + width > window.innerWidth - 4) return null;
    for (let top = perch; top >= ceiling; top -= 6) {
      if (covers({ left, right: left + width, top, bottom: top + height })) continue;
      const fromX = point.x + shift;
      const fromY = top + height + 2;
      const toY = ringTopOf(point);
      // The line comes into the plot through its top edge, never along or across a side.
      const entry = fromX + ((point.x - fromX) * (target.plotTop - fromY)) / (toY - fromY);
      if (entry < target.plotLeft + 6 || entry > target.plotRight - 6) return null;
      // Out from under the skids, then all the way to the ring.
      return lineClear(fromX, fromY, point.x, toY) ? { left, top } : null;
    }
    return null;
  };
  const middle = (target.plotTop + target.plotBottom) / 2;
  for (const point of open) {
    if (point.y < middle) break;
    const craft = hoverFor(point, 0);
    if (craft) return { ...point, craft, line: true };
  }
  const low = target.plotTop + (target.plotBottom - target.plotTop) * 0.4;
  for (const point of open) {
    if (point.y < low) break;
    for (let aside = 20; aside <= 320; aside += 20) {
      for (const shift of [-aside, aside]) {
        const craft = hoverFor(point, shift);
        if (craft) return { ...point, craft, line: true };
      }
    }
  }
  const [first] = open;
  return first
    ? {
        ...first,
        craft: findHover(target, first.x, width, height),
        line: false,
      }
    : null;
}

/** A free spot for the helicopter above the plot, as near as it gets to being over `x`. */
function findHover(target: RescueTarget, x: number, width: number, height: number): Spot | null {
  const ceiling = (document.querySelector('header')?.getBoundingClientRect().bottom ?? 0) + 2;
  const base = target.plotTop - 8 - height;
  const min = Math.max(4, target.plotLeft - 8);
  const max = Math.max(min, Math.min(window.innerWidth - width - 4, target.plotRight - width + 8));
  const ideal = Math.min(max, Math.max(min, x - width * WINCH.x));
  const boxes = hoverObstacles(ceiling, target.plotTop);
  let best: Spot | null = null;
  let bestCost = Infinity;
  for (let top = base; top >= ceiling; top -= 4) {
    const climb = (base - top) * 0.8;
    if (climb >= bestCost) break;
    const row = boxes.filter((box) => box.bottom > top - 4 && box.top < top + height + 4);
    const free = (left: number) =>
      left >= min &&
      left <= max &&
      row.every((box) => box.right < left - 4 || box.left > left + width + 4);
    for (let drift = 0; drift <= max - min && climb + drift < bestCost; drift += 6) {
      const left = [ideal - drift, ideal + drift].find(free);
      if (left === undefined) continue;
      best = { left, top };
      bestCost = climb + drift;
      break;
    }
  }
  return best;
}

/** The theme's own figures on screen: a caption does not sit on them either. */
const OWN_SCENERY =
  '.lego-putdown, .lego-sleeper, .lego-rescue, .lego-rescue-ring, .lego-spaceship, .lego-bubble';
/** Widths a caption is tried at: its normal measure, then wider (fewer lines), then narrower. */
const CAPTION_WIDTHS = [620, 900, 1240, 440, 320, 240];

interface Bubble {
  who: CrewId;
  text: string;
  nonce: number;
}

const RAIN = Array.from({ length: 34 }, (_, index) => ({
  delay: ((index * 53) % 100) / 60,
  duration: 1.6 + ((index * 29) % 100) / 90,
  tier: (['gold', 'silver', 'blue', 'gold', 'purple', 'silver'] as const)[index % 6],
}));

export function LegoScene({ strings, runtime }: { strings: LegoStrings; runtime: LegoRuntime }) {
  const t = strings.scene;
  const stringsRef = useRef(strings);
  useEffect(() => {
    stringsRef.current = strings;
  }, [strings]);
  const layerRef = useRef<HTMLDivElement>(null);
  const crewRefs = useRef(new Map<CrewId, HTMLButtonElement>());
  const bubbleRef = useRef<HTMLDivElement>(null);
  const bubbleState = useRef<Bubble | null>(null);
  const spoken = useRef(new Set<CrewId>());
  const [bubble, setBubble] = useState<Bubble | null>(null);
  const [toasts, setToasts] = useState<Toast[]>([]);
  const [waitingCaptions, setWaitingCaptions] = useState(0);
  const [ship, setShip] = useState(0);
  /** The ship parked beside the toast: no free lane to fly in, or motion is reduced. */
  const [docked, setDocked] = useState<{ nonce: number; art: DockArt } | null>(null);
  const shipRef = useRef<HTMLImageElement>(null);
  const toastsRef = useRef<HTMLDivElement>(null);
  const [captionRail, setCaptionRail] = useState<HTMLElement | null>(null);
  const railRef = useRef<HTMLElement | null>(null);
  const refreshCaptions = useRef<(() => void) | null>(null);
  const finishCaption = useRef<((id: number) => void) | null>(null);
  const finishRailCaption = useCallback((id: number) => finishCaption.current?.(id), []);
  const [railPieces, setRailPieces] = useState(0);
  const figureRef = useRef<HTMLImageElement>(null);
  /** Nonce of the ship that flies in on its own when the theme is switched on. */
  const arrival = useRef(0);
  /** A stud shower, and the free strips of the page it falls down. */
  const [rain, setRain] = useState<{ nonce: number; strips: Strip[] } | null>(null);
  const [footer, setFooter] = useState<Element | null>(null);
  const [ouch, setOuch] = useState(0);
  const [waking, setWaking] = useState(false);
  const [cameo, setCameo] = useState<{ who: CameoId; nonce: number } | null>(null);
  const [worker, setWorker] = useState<string>(WORKERS[0]);
  const sleeping = useSyncExternalStore(
    subscribeLego,
    () => getLegoState().sleeping,
    () => getServerLegoState().sleeping,
  );
  const separator = useSyncExternalStore(
    subscribeLego,
    () => getLegoState().separator,
    () => getServerLegoState().separator,
  );
  bubbleState.current = bubble;

  useLayoutEffect(() => {
    const rail = document.createElement('div');
    rail.className = 'lego-caption-rail no-export';
    let frame = 0;
    let railFrame = 0;
    const placeRail = () => {
      railFrame = 0;
      const chart = rail.parentElement;
      if (!chart) return;
      const roof = document.querySelector('header')?.getBoundingClientRect().bottom ?? 0;
      const top = chart.getBoundingClientRect().top;
      let shift = '';
      if (top < roof) {
        const plotTop = chart.querySelector(CHART_SVG)?.getBoundingClientRect().top ?? top;
        // Keep the rail readable at the plot entrance, but never float it over
        // another theme caption or over a plot gesture target.
        if (plotTop >= roof + rail.offsetHeight + 4) shift = `0 ${Math.ceil(roof - top)}px`;
      }
      if (rail.style.translate !== shift) rail.style.translate = shift;
    };
    const followRail = () => {
      if (!railFrame) railFrame = requestAnimationFrame(placeRail);
    };
    const mount = () => {
      frame = 0;
      const chart = document.querySelector(`main ${RAIL_CHART}`);
      if (chart?.parentElement) {
        if (rail.parentElement !== chart) chart.append(rail);
        followRail();
        if (railRef.current !== rail) {
          railRef.current = rail;
          setCaptionRail(rail);
          refreshCaptions.current?.();
        }
      } else {
        rail.remove();
        if (railRef.current) {
          railRef.current = null;
          setCaptionRail(null);
          refreshCaptions.current?.();
        }
      }
    };
    mount();
    window.addEventListener('scroll', followRail, { passive: true });
    window.addEventListener('resize', followRail, { passive: true });
    const observer = new MutationObserver((records) => {
      if (
        !frame &&
        (!rail.isConnected ||
          records.some((record) =>
            [...record.addedNodes].some(
              (node) =>
                node instanceof Element &&
                (node.matches(`${RAIL_CHART}, ${CHART_SVG}`) ||
                  node.querySelector(`${RAIL_CHART}, ${CHART_SVG}`)),
            ),
          ))
      ) {
        frame = requestAnimationFrame(mount);
      }
    });
    observer.observe(document.querySelector('main') ?? document.body, {
      childList: true,
      subtree: true,
    });
    return () => {
      window.removeEventListener('scroll', followRail);
      window.removeEventListener('resize', followRail);
      cancelAnimationFrame(railFrame);
      observer.disconnect();
      cancelAnimationFrame(frame);
      rail.remove();
    };
  }, []);

  useEffect(() => {
    const chart = captionRail?.closest(RAIL_CHART) ?? captionRail?.nextElementSibling;
    if (!chart) return;
    let frame = 0;
    const read = () => {
      frame = 0;
      const svg = chart.querySelector<SVGSVGElement>('[data-testid="d3-chart-svg"]');
      setRailPieces(Number(svg?.dataset.legoPieces ?? 0));
    };
    const watcher = new MutationObserver(() => {
      if (!frame) frame = requestAnimationFrame(read);
    });
    watcher.observe(chart, {
      attributes: true,
      attributeFilter: ['data-lego-pieces'],
      childList: true,
      subtree: true,
    });
    read();
    return () => {
      watcher.disconnect();
      cancelAnimationFrame(frame);
    };
  }, [captionRail]);

  // Crew: walk a free stretch of the chart bottom edge, a card top, the box art floor or the footer.
  useEffect(() => {
    const still = prefersReducedMotion();
    const walkers = CREW.map((spec) => ({
      spec,
      at: spec.start,
      dir: spec.start > 0.5 ? -1 : 1,
      pauseUntil: 0,
      phase: Math.random() * 6,
    }));
    let stage: Stage | null = null;
    // On a plot edge: who is walking it now (three at most, two on a phone), who is next,
    // where the pointer is and where the chart's tooltip sits.
    let edge: number[] = [];
    let nextUp = 0;
    let pointerX = -999;
    let pointerY = -999;
    let tips: DOMRect[] = [];
    /** Line labels near the plot floor, measured from the chart's corner. */
    let lowLabels: Box[] = [];
    let asideTimer = 0;
    const onPointer = (event: PointerEvent) => {
      pointerX = event.clientX;
      pointerY = event.clientY;
      // A caption within 50 px of the pointer goes see-through, so the control or the number
      // under it can be read and used. After a tap it comes back by itself.
      const lines = toastsRef.current?.closest('.lego-caption-rail')
        ? []
        : (toastsRef.current?.querySelectorAll<HTMLElement>('.lego-toast') ?? []);
      let aside = false;
      for (const line of lines) {
        const box = line.getBoundingClientRect();
        const dx = Math.max(box.left - pointerX, 0, pointerX - box.right);
        const dy = Math.max(box.top - pointerY, 0, pointerY - box.bottom);
        const near = Math.hypot(dx, dy) < 50;
        line.toggleAttribute('data-aside', near);
        aside ||= near;
      }
      window.clearTimeout(asideTimer);
      if (aside && event.pointerType === 'touch') {
        asideTimer = window.setTimeout(() => {
          for (const line of lines) delete line.dataset.aside;
        }, 2600);
      }
    };
    window.addEventListener('pointermove', onPointer, { passive: true });
    window.addEventListener('pointerdown', onPointer, { passive: true });
    let dirty = true;
    let lastStage = -Infinity;
    let lastCover = -Infinity;
    let emptyPlot = false;
    let last = performance.now();
    let frame = 0;
    // With every walker off stage the loop rests on a slow timer. Scrolling or resizing wakes it.
    let resting: number | undefined;
    const wake = () => {
      if (resting === undefined) return;
      window.clearTimeout(resting);
      resting = undefined;
      last = performance.now();
      frame = requestAnimationFrame(step);
    };
    const rest = () => {
      cancelAnimationFrame(frame);
      window.clearTimeout(resting);
      resting = window.setTimeout(wake, CREW_REST_MS);
    };
    const markDirty = () => {
      dirty = true;
      wake();
    };
    window.addEventListener('scroll', markDirty, {
      passive: true,
      capture: true,
    });
    window.addEventListener('resize', markDirty, { passive: true });

    const step = (now: number) => {
      frame = requestAnimationFrame(step);
      const layer = layerRef.current;
      if (!layer || document.hidden) {
        last = now;
        return;
      }
      const dt = Math.min(0.05, (now - last) / 1000);
      last = now;
      const small = window.innerWidth < 640;
      const spriteHeight = small ? 34 : 46;
      if (now - lastCover > 180) {
        lastCover = now;
        const empty = document.querySelector('.lego-cast-empty') !== null;
        if (empty !== emptyPlot) {
          emptyPlot = empty;
          dirty = true;
        }
        let covered = false;
        for (const overlay of document.querySelectorAll(OVERLAYS)) {
          // Some overlays stay in the document while closed; only a rendered one counts.
          if (!overlay.closest('.lego-scene') && overlay.getClientRects().length > 0) {
            covered = true;
            break;
          }
        }
        // The corner towers step aside while the footer course is on screen.
        const footerEl = document.querySelector("footer[data-testid='footer']");
        const grounded =
          footerEl !== null && footerEl.getBoundingClientRect().top < window.innerHeight - 8;
        if (grounded !== (layer.dataset.grounded === 'true')) {
          layer.dataset.grounded = grounded ? 'true' : 'false';
        }
        if (covered !== (layer.dataset.covered === 'true')) {
          layer.dataset.covered = covered ? 'true' : 'false';
        }
        tips = [...document.querySelectorAll('[data-chart-tooltip]')]
          .map((tip) => tip.getBoundingClientRect())
          .filter((rect) => rect.width > 0 && rect.height > 0);
      }
      // Measuring is the costly part: do it on a timer, and only track the anchor on scroll.
      if (now - lastStage > (dirty ? 220 : 1100) || !stage) {
        stage = findStage(spriteHeight, small, still);
        lastStage = now;
        dirty = false;
        layer.dataset.stage = stage.kind;
        lowLabels = [];
        if (stage.kind === 'chart' && stage.anchor) {
          const corner = stage.anchor.getBoundingClientRect();
          const roofLine = stage.y - spriteHeight * 1.6;
          for (const label of stage.anchor.querySelectorAll('.ll-bg')) {
            const rect = label.getBoundingClientRect();
            if (rect.width < 4 || rect.bottom < roofLine) continue;
            lowLabels.push({
              left: rect.left - corner.left,
              right: rect.right - corner.left,
              top: rect.top - corner.top,
              bottom: rect.bottom - corner.top,
            });
          }
        }
      } else if (dirty) {
        stage = followAnchor(stage);
      }
      const headerBottom = small ? 56 : 64;
      const offstage =
        stage.kind === 'none' ||
        stage.y - spriteHeight * 1.5 < headerBottom ||
        stage.y > window.innerHeight;
      const span = Math.max(40, stage.right - stage.left);
      if (stage.kind === 'chart' && !offstage && small) {
        const lane = span / walkers.length;
        walkers.forEach((walker, index) => {
          const element = crewRefs.current.get(walker.spec.id);
          if (!element) return;
          const width = Math.max(MIN_TAP, (spriteHeight * walker.spec.width) / walker.spec.height);
          const reach = Math.max(1, lane - width);
          const next = walker.at + (walker.dir * walker.spec.speed * dt) / reach;
          if (next > 1 || next < 0) walker.dir *= -1;
          walker.at = next > 1 ? Math.max(0, 2 - next) : Math.min(1, Math.abs(next));
          const x = stage!.left + index * lane + walker.at * reach;
          const y =
            stage!.y -
            spriteHeight -
            (walker.spec.mode === 'float'
              ? spriteHeight * 0.45 - Math.sin(now / 520 + walker.phase) * 4
              : 0);
          element.hidden = false;
          element.style.transform = `translate3d(${x.toFixed(1)}px, ${y.toFixed(1)}px, 0)`;
          element.style.height = `${spriteHeight}px`;
          element.style.width = `${width.toFixed(1)}px`;
          element.style.opacity = '1';
          element.dataset.dir = walker.dir > 0 ? 'right' : 'left';
          element.dataset.moving = walker.spec.mode === 'walk' ? 'true' : 'false';
          element.dataset.chartCast = `crew-${walker.spec.id}`;
        });
        return;
      }
      if (stage.kind === 'chart' && !offstage) {
        // The plot edge: the crew crosses the whole width without stopping, so nobody ever
        // rests on a marker or a line label. Whoever walks off the end is replaced by the
        // next one in line, so all five take their turn.
        const most = Math.min(small ? 2 : 3, Math.max(1, Math.floor(span / 110)));
        if (edge.length === 0) {
          edge = walkers.slice(0, most).map((_, index) => index);
          nextUp = most % walkers.length;
        }
        while (edge.length > most) edge.pop();
        walkers.forEach((walker, index) => {
          const element = crewRefs.current.get(walker.spec.id);
          if (!element) return;
          const slot = edge.indexOf(index);
          element.hidden = slot === -1;
          if (slot === -1) {
            delete element.dataset.chartCast;
            return;
          }
          const spriteWidth = (spriteHeight * walker.spec.width) / walker.spec.height;
          const hitWidth = Math.max(spriteWidth, MIN_TAP);
          const reach = Math.max(1, span - hitWidth);
          walker.at += (walker.dir * walker.spec.speed * dt) / reach;
          if (walker.at > 1 || walker.at < 0) {
            // Off the end: the next in line comes on from the far side, walking the same way.
            while (edge.includes(nextUp)) nextUp = (nextUp + 1) % walkers.length;
            const incoming = walkers[nextUp];
            incoming.dir = walker.dir;
            incoming.at = walker.dir > 0 ? 0 : 1;
            walker.at = walker.spec.start;
            edge[slot] = nextUp;
            nextUp = (nextUp + 1) % walkers.length;
            element.hidden = true;
            delete element.dataset.chartCast;
            return;
          }
          const x = stage!.left + walker.at * reach;
          let y = stage!.y - spriteHeight;
          if (walker.spec.mode === 'float') {
            y -= spriteHeight * 0.45 - Math.sin(now / 520 + walker.phase) * 4;
          }
          const midX = x + hitWidth / 2;
          const midY = y + spriteHeight / 2;
          // Fades in and out at the ends, steps aside for the pointer and for the tooltip.
          let seen = Math.min(1, (Math.min(walker.at, 1 - walker.at) * reach) / 26);
          if (Math.hypot(pointerX - midX, pointerY - midY) < 60) seen = Math.min(seen, 0.1);
          // Passing a line label the walker goes see-through, so the label stays readable.
          const ax = x - stage!.anchorLeft;
          const ay = y - stage!.anchorTop;
          for (const label of lowLabels) {
            if (
              label.left < ax + hitWidth - 4 &&
              label.right > ax + 4 &&
              label.top < ay + spriteHeight &&
              label.bottom > ay + 4
            ) {
              seen = Math.min(seen, 0.3);
            }
          }
          for (const tip of tips) {
            if (
              tip.left < x + hitWidth + 6 &&
              tip.right > x - 6 &&
              tip.top < y + spriteHeight + 6 &&
              tip.bottom > y - 6
            ) {
              seen = 0;
            }
          }
          element.style.transform = `translate3d(${x.toFixed(1)}px, ${y.toFixed(1)}px, 0)`;
          element.style.height = `${spriteHeight}px`;
          element.style.width = `${hitWidth.toFixed(1)}px`;
          element.style.opacity = seen.toFixed(2);
          element.dataset.dir = walker.dir > 0 ? 'right' : 'left';
          element.dataset.moving = walker.spec.mode === 'walk' ? 'true' : 'false';
          element.dataset.chartCast = `crew-${walker.spec.id}`;
          if (bubbleState.current?.who === walker.spec.id && bubbleRef.current) {
            const bubbleWidth = bubbleRef.current.offsetWidth;
            const bx = Math.min(
              window.innerWidth - bubbleWidth - 8,
              Math.max(8, x + spriteWidth / 2 - bubbleWidth / 2),
            );
            bubbleRef.current.style.transform = `translate3d(${bx.toFixed(1)}px, ${(y - bubbleRef.current.offsetHeight - 10).toFixed(1)}px, 0)`;
          }
        });
        return;
      }
      if (
        edge.length > 0 ||
        [...crewRefs.current.values()].some((element) => element.dataset.chartCast)
      ) {
        edge = [];
        for (const element of crewRefs.current.values()) {
          element.style.opacity = '';
          delete element.dataset.chartCast;
        }
      }
      // Fewer figures where there is little room, and each keeps to its own stretch of the
      // stage so two figures never stand on top of each other.
      const room = Math.max(1, Math.min(small ? 2 : walkers.length, Math.floor(span / 96)));
      const lane = span / room;
      walkers.forEach((walker, index) => {
        const element = crewRefs.current.get(walker.spec.id);
        if (!element) return;
        const hidden = offstage || index >= room;
        element.hidden = hidden;
        if (hidden) return;
        const talking = bubbleState.current?.who === walker.spec.id;
        const moving = !still && !talking && now > walker.pauseUntil;
        if (moving) {
          walker.at += (walker.dir * walker.spec.speed * dt) / lane;
          if (walker.at > 1) {
            walker.at = 1;
            walker.dir = -1;
          } else if (walker.at < 0) {
            walker.at = 0;
            walker.dir = 1;
          }
          if (Math.random() < dt * 0.12) walker.pauseUntil = now + 1200 + Math.random() * 2600;
        }
        const spriteWidth = (spriteHeight * walker.spec.width) / walker.spec.height;
        // The button is never narrower than a comfortable tap; the figure is centred in it.
        const hitWidth = Math.max(spriteWidth, MIN_TAP);
        const reach = Math.max(0, lane - hitWidth - 6);
        const x =
          stage!.left + index * lane + (lane - reach) / 2 + walker.at * reach - hitWidth / 2;
        let y = stage!.y - spriteHeight;
        if (walker.spec.mode === 'float') {
          y -= spriteHeight * 0.45;
          if (!still) y += Math.sin(now / 520 + walker.phase) * 4;
        }
        element.style.transform = `translate3d(${x.toFixed(1)}px, ${y.toFixed(1)}px, 0)`;
        element.style.height = `${spriteHeight}px`;
        element.style.width = `${hitWidth.toFixed(1)}px`;
        element.dataset.dir = walker.dir > 0 ? 'right' : 'left';
        element.dataset.moving = moving && walker.spec.mode === 'walk' ? 'true' : 'false';
        if (talking && bubbleRef.current) {
          const bubbleWidth = bubbleRef.current.offsetWidth;
          const bx = Math.min(
            window.innerWidth - bubbleWidth - 8,
            Math.max(8, x + spriteWidth / 2 - bubbleWidth / 2),
          );
          bubbleRef.current.style.transform = `translate3d(${bx.toFixed(1)}px, ${(y - bubbleRef.current.offsetHeight - 10).toFixed(1)}px, 0)`;
        }
      });
      if (offstage) rest();
    };
    frame = requestAnimationFrame(step);
    return () => {
      cancelAnimationFrame(frame);
      window.clearTimeout(resting);
      window.removeEventListener('scroll', markDirty, { capture: true });
      window.removeEventListener('resize', markDirty);
      window.removeEventListener('pointermove', onPointer);
      window.removeEventListener('pointerdown', onPointer);
      window.clearTimeout(asideTimer);
    };
  }, []);

  // Effects sent by the runtime: toasts, the spaceship, stud rain, crew reactions.
  useEffect(() => {
    const timers = new Set<number>();
    const later = (fn: () => void, ms: number) => {
      const id = window.setTimeout(() => {
        timers.delete(id);
        fn();
      }, ms);
      timers.add(id);
      return id;
    };
    let nextId = 1;
    let stopRescue: (() => void) | null = null;
    const crewFlag = (name: 'hop' | 'busy', ms: number) => {
      const layer = layerRef.current;
      if (!layer) return;
      layer.dataset[name] = 'true';
      later(() => delete layer.dataset[name], ms);
    };
    const burst = (x: number, y: number) => {
      const layer = layerRef.current;
      if (!layer || prefersReducedMotion()) return;
      for (let index = 0; index < 12; index++) {
        const stud = document.createElement('span');
        stud.className = 'lego-fly-stud';
        stud.dataset.tier = (['gold', 'silver', 'blue', 'purple'] as const)[index % 4];
        layer.append(stud);
        const angle = (index / 12) * Math.PI * 2;
        const reach = 70 + Math.random() * 60;
        const animation = stud.animate(
          [
            { transform: `translate(${x}px, ${y}px) scale(0.6)`, opacity: 1 },
            {
              transform: `translate(${x + Math.cos(angle) * reach}px, ${y + Math.sin(angle) * reach + 40}px) scale(1.1)`,
              opacity: 0,
            },
          ],
          { duration: 800, easing: 'cubic-bezier(0.2, 0.7, 0.4, 1)' },
        );
        animation.addEventListener('finish', () => stud.remove());
        animation.addEventListener('cancel', () => stud.remove());
      }
    };
    // Loose bricks tumble to the bottom of an emptied chart and lie there for a moment.
    const rubble = (
      left: number,
      top: number,
      width: number,
      height: number,
      holeLeft = left,
      holeRight = left,
    ) => {
      const layer = layerRef.current;
      if (!layer || width < 60 || height < 60) return;
      const still = prefersReducedMotion();
      const colors = ['red', 'yellow', 'blue', 'green', 'white', 'orange'] as const;
      for (let index = 0; index < 16; index++) {
        const brick = document.createElement('span');
        brick.className = 'lego-rubble';
        brick.dataset.color = colors[index % colors.length];
        brick.dataset.size = index % 3 === 0 ? 'small' : 'wide';
        layer.append(brick);
        // Either side of the stock message, never across it.
        const lane = (index * 0.618) % 1;
        const west = holeLeft - 34 - (left + 12);
        const east = left + width - 40 - (holeRight + 12);
        if (west < 40 && east < 40) {
          brick.remove();
          continue;
        }
        const onWest = east < 40 || (west >= 40 && index % 2 === 0);
        const x = onWest ? left + 12 + west * lane : holeRight + 12 + east * lane;
        // Resting on the bottom edge, under any button the empty state offers.
        const floor = top + height - 13 - (index % 3);
        const from = top + height * (0.15 + 0.4 * ((index * 0.37) % 1));
        // Lying nearly flat, so a tilted brick does not reach up into that button.
        const turn = ((index * 67) % 28) - 14;
        const landed = `translate(${x.toFixed(1)}px, ${floor.toFixed(1)}px) rotate(${turn}deg)`;
        const frames: Keyframe[] = still
          ? [
              { transform: landed, opacity: 1, offset: 0 },
              { transform: landed, opacity: 1, offset: 0.9 },
              { transform: landed, opacity: 0, offset: 1 },
            ]
          : [
              {
                transform: `translate(${x.toFixed(1)}px, ${from.toFixed(1)}px) rotate(0deg)`,
                opacity: 1,
                offset: 0,
                // Gravity: slow off the mark, fast at the floor.
                easing: 'cubic-bezier(0.5, 0, 0.9, 0.6)',
              },
              {
                transform: landed,
                opacity: 1,
                offset: 0.26,
                easing: 'ease-out',
              },
              {
                transform: `translate(${x.toFixed(1)}px, ${(floor - 9).toFixed(1)}px) rotate(${turn + 8}deg)`,
                opacity: 1,
                offset: 0.37,
                easing: 'ease-in',
              },
              { transform: landed, opacity: 1, offset: 0.44 },
              { transform: landed, opacity: 1, offset: 0.9 },
              { transform: landed, opacity: 0, offset: 1 },
            ];
        const animation = brick.animate(frames, {
          duration: 3000,
          delay: still ? 0 : index * 28,
          easing: 'linear',
          fill: 'both',
        });
        animation.addEventListener('finish', () => brick.remove());
        animation.addEventListener('cancel', () => brick.remove());
      }
    };
    // A new chart result takes the front position. Displaced plates stay in the build
    // stack and get a full reading turn; resizing also puts unfinished plates back.
    const narrowRail = window.matchMedia(SINGLE_CAPTION);
    const queue: Toast[] = [];
    let stack: (Toast & { since: number })[] = [];
    const lives = new Map<number, number>();
    let evicting = 0;
    let railTurn = 0;
    let railTurnAt = 0;
    let featuredTopic: string | null = null;
    const eligible = (entry: Toast) =>
      !featuredTopic ||
      LONG_RAIL_READING.has(entry.topic ?? '') ||
      INDEPENDENT_RAIL_LINES.has(entry.topic ?? '') ||
      entry.topic === 'cast-reset' ||
      !FEATURED_RAIL_READING.test(entry.topic ?? '') ||
      entry.topic === featuredTopic ||
      // The landing is the later result of a metric switch and has a short
      // on-chart lifetime. A new metric photo must not block its phone caption.
      (narrowRail.matches && entry.topic === 'cast-helmet-landing');
    const cancelLife = (id: number) => {
      const timer = lives.get(id);
      if (timer !== undefined) {
        window.clearTimeout(timer);
        timers.delete(timer);
        lives.delete(id);
      }
    };
    const drop = (id: number) => {
      cancelLife(id);
      stack = stack.filter((entry) => entry.id !== id);
    };
    const readingTurn = (entry: Toast) => {
      const currentTopic = entry.topic ?? '';
      if (currentTopic === 'batman-3') return 15000;
      if (currentTopic === 'cast-foot') return 8800;
      if (currentTopic === 'cast-pin' && entry.text !== stringsRef.current.cast.pin) return 5200;
      if (LONG_RAIL_READING.has(currentTopic)) return 3800;
      if (currentTopic === 'cast-reset') return 5400;
      if (currentTopic === 'cast-series') {
        // A scale change also emits a brick-count change. Let that receipt read
        // without holding up the scale reading the visitor actually requested.
        const gearNext = [...stack, ...queue].some(
          ({ topic }) => topic === 'cast-gear' || topic === 'cast-cop',
        );
        return gearNext ? 2600 : 5000;
      }
      if (currentTopic === 'cast-bridge') return narrowRail.matches ? 2600 : 5000;
      if (currentTopic === 'line-batman') {
        const resetNext = [...stack, ...queue].some(({ topic }) => topic === 'cast-reset');
        return resetNext ? 2600 : entry.ms === 5200 ? 5200 : 2600;
      }
      if (currentTopic === 'line-spaceship') return 2800;
      if (
        currentTopic === 'cast-gear' &&
        entry.text.startsWith(stringsRef.current.cast.gearOut.split('{')[0])
      )
        return 5000;
      return 2600;
    };
    const remainingTurn = (entry: Toast & { since: number }) =>
      readingTurn(entry) - (performance.now() - entry.since);
    const revisitRail = (ms: number) => {
      const at = performance.now() + ms;
      if (railTurn && railTurnAt <= at) return;
      if (railTurn) {
        window.clearTimeout(railTurn);
        timers.delete(railTurn);
      }
      railTurnAt = at;
      railTurn = later(() => {
        railTurn = 0;
        pump();
      }, Math.ceil(ms));
    };
    const eligibleForRail = (entry: Toast) =>
      eligible(entry) &&
      (entry.topic !== 'cast-pin' || !stack.some(({ topic }) => topic === 'cast-pin'));
    const pump = () => {
      const rail = railRef.current;
      const capacity = rail && narrowRail.matches ? 1 : MAX_CAPTIONS;
      if (rail && queue.some(({ topic }) => topic === 'cast-pin')) {
        const current = stack.find(({ topic }) => topic === 'cast-pin');
        if (current) {
          const remaining = remainingTurn(current);
          if (remaining > 0) revisitRail(remaining);
          else drop(current.id);
        }
      }
      if (rail && featuredTopic) {
        const paused = stack.filter((entry) => {
          if (eligible(entry)) return false;
          const remaining = remainingTurn(entry);
          if (remaining > 0) revisitRail(remaining);
          return remaining <= 0;
        });
        for (const entry of paused) drop(entry.id);
        queue.unshift(...paused);
      }
      if (rail && evicting) {
        window.clearTimeout(evicting);
        timers.delete(evicting);
        evicting = 0;
      }
      if (stack.length > capacity) {
        const paused = stack.splice(capacity);
        queue.unshift(...paused);
        for (const entry of paused) cancelLife(entry.id);
      }
      if (rail && stack.length >= capacity) {
        const reset = queue.findIndex((entry) => entry.topic === 'cast-reset');
        const long = queue.findIndex(
          (entry) => eligible(entry) && LONG_RAIL_READING.has(entry.topic ?? ''),
        );
        const next =
          [reset, long].find((index) => index !== -1) ??
          queue.findIndex((entry) => entry.next && eligibleForRail(entry));
        const oldest = stack.find((entry) => remainingTurn(entry) <= 0);
        if (next >= 0 && oldest) {
          const finishedTurn = readingTurn(oldest) >= 3800;
          const [reading] = queue.splice(next, 1);
          drop(oldest.id);
          if (reading) stack.push({ ...reading, next: false, since: performance.now() });
          if (!finishedTurn) queue.push({ ...oldest, next: false });
        } else if (next >= 0 && stack.length > 0) {
          revisitRail(Math.min(...stack.map(remainingTurn)));
        }
      }
      while (queue.length > 0 && stack.length < capacity) {
        const index = rail ? queue.findIndex(eligibleForRail) : 0;
        if (index < 0) break;
        const [next] = queue.splice(index, 1);
        if (!next) break;
        stack = [...stack, { ...next, next: false, since: performance.now() }];
      }
      for (const entry of stack) {
        if (rail) {
          cancelLife(entry.id);
          continue;
        }
        if (lives.has(entry.id)) continue;
        lives.set(
          entry.id,
          later(
            () => {
              drop(entry.id);
              pump();
            },
            Math.max(entry.ms ?? 0, 9000),
          ),
        );
      }
      if (rail) {
        const active = new Set(stack.map(({ id }) => String(id)));
        // The cast can install its next prop in this frame, before React commits the
        // rail update. Keep a retired reading from appearing beside that new prop.
        for (const plate of rail.querySelectorAll<HTMLElement>('[data-lego-caption-id]')) {
          plate.toggleAttribute(
            'data-lego-caption-retiring',
            !active.has(plate.dataset.legoCaptionId ?? ''),
          );
        }
      }
      setToasts([...stack]);
      setWaitingCaptions(rail ? queue.length : 0);
      if (!rail && queue.length > 0 && !evicting && stack.length > 0) {
        const oldest = stack[0];
        evicting = later(
          () => {
            evicting = 0;
            drop(oldest.id);
            pump();
          },
          Math.max(0, 1800 - (performance.now() - oldest.since)),
        );
      }
    };
    refreshCaptions.current = pump;
    finishCaption.current = (id) => {
      drop(id);
      pump();
    };
    narrowRail.addEventListener('change', pump);
    /** News about the same thing replaces the line already up (separator up, then down). */
    const retire = (topic: string | undefined) => {
      if (!topic) return;
      for (let i = queue.length - 1; i >= 0; i--) if (queue[i].topic === topic) queue.splice(i, 1);
      for (const entry of stack) if (entry.topic === topic) drop(entry.id);
    };
    // A rushed line (True Builder) goes to the front of the ones still waiting.
    const rush = (entry: Toast) => {
      queue.unshift(entry);
      pump();
    };
    const front = (entry: Toast) => {
      if (railRef.current && !eligible(entry)) {
        queue.push(entry);
        pump();
        return;
      }
      const capacity = narrowRail.matches ? 1 : MAX_CAPTIONS;
      const active = stack[0];
      // Give the plate that is already up a full first turn before swapping it.
      if (stack.length >= capacity && active && remainingTurn(active) > 0) {
        if (LONG_RAIL_READING.has(entry.topic ?? '')) queue.push({ ...entry, next: true });
        else queue.unshift({ ...entry, next: true });
        pump();
        return;
      }
      // A late crown from the same legend change gets the next reading turn.
      if (capacity === 1 && stack[0]?.topic === 'cast-oracle' && entry.topic === 'cast-crown') {
        rush(entry);
        return;
      }
      if (stack.length >= capacity) {
        const oldest = stack[0];
        drop(oldest.id);
        queue.unshift(oldest);
      }
      stack.push({ ...entry, since: performance.now() });
      pump();
    };
    const hurry = () => pump();
    const say = (text: string, ms?: number) => {
      queue.push({ id: nextId++, text, tone: 'note', ms });
      hurry();
    };
    const dock = (nonce: number, art: DockArt, ms: number) => {
      setDocked({ nonce, art });
      later(() => setDocked((current) => (current?.nonce === nonce ? null : current)), ms);
    };
    // The LEGO City rescue: see findRescueTarget for where the helicopter may hover.
    const rescue = (seek = false) => {
      const layer = layerRef.current;
      if (!layer) return;
      stopRescue?.();
      const lines = stringsRef.current.scene;
      const width = window.innerWidth < 640 ? 92 : 136;
      const height = width * HELI_RATIO;
      const target = findRescueTarget();
      const headerBottom = document.querySelector('header')?.getBoundingClientRect().bottom ?? 0;
      const rail = railRef.current?.getBoundingClientRect();
      const railInView = rail && rail.top >= headerBottom && rail.bottom < window.innerHeight;
      if (seek && (!target || !railInView)) {
        // Started from the set instructions, which open at the top of the page: on a phone no
        // chart can be on screen then, so the page moves to the first one and tries once more.
        const plot = findPlotTop();
        if (plot !== null) {
          const scrollDelta = rail
            ? rail.top - headerBottom - 24
            : plot - (headerBottom + (width < 136 ? 22 : height + 130));
          window.scrollTo({
            top: Math.max(0, window.scrollY + scrollDelta),
            behavior: 'instant',
          });
          later(() => rescue(), 320);
          return;
        }
      }
      if (!target) {
        say(lines.cityNoChart, 3600);
        dock(nextId++, 'helicopter', 3600);
        return;
      }
      const rescued = target.points[0].datum as
        | { hwKey?: unknown; precision?: unknown; conc?: unknown; y?: unknown }
        | undefined;
      const metricKey = resolveMetricConfigKey(
        document.querySelector<HTMLElement>('[data-testid="yaxis-metric-selector"][data-value]')
          ?.dataset.value ?? new URLSearchParams(window.location.search).get('i_metric'),
      );
      const metric: MetricDefinition | undefined = METRIC_REGISTRY[metricKey.slice(2) as MetricKey];
      const text =
        typeof rescued?.hwKey === 'string' &&
        typeof rescued.conc === 'number' &&
        typeof rescued.y === 'number' &&
        metric
          ? fill(stringsRef.current.discoveryCopy.cityFall, {
              hw: `${getDisplayLabel(getHardwareConfig(rescued.hwKey))} ${String(rescued.precision ?? '').toUpperCase()}`.trim(),
              conc: rescued.conc,
              metric: document.documentElement.lang.startsWith('zh')
                ? metric.titleZh
                : metric.title,
              value: formatHoverValue(rescued.y, metricKey),
            })
          : lines.cityRescue;
      // Let the film's opening plate land before putting the rescued point's numbers up.
      retire('city-reading');
      const readingTimer = later(() => {
        const result = {
          id: nextId++,
          text,
          tone: 'note' as const,
          ms: 6000,
          topic: 'city-reading',
        };
        if (railRef.current) front(result);
        else {
          queue.push(result);
          hurry();
        }
      }, 1500);
      say(lines.cityOutro, 2600);
      const still = prefersReducedMotion();
      const duration = still ? 5200 : RESCUE_MS;
      const lowest = target.points[0];
      const planned = reachPoint(target, width, height);
      const hover = planned?.line ? planned.craft : null;
      const craftSpot = hover ?? {
        left: Math.max(8, Math.min(window.innerWidth - width - 8, lowest.x - width * WINCH.x)),
        top: Math.max(
          (document.querySelector('header')?.getBoundingClientRect().bottom ?? 0) + 10,
          Math.min(lowest.y - height - 58, target.plotTop + 32),
        ),
      };
      const reach = { ...lowest, craft: craftSpot, line: true };
      const film = document.createElement('div');
      film.className = 'lego-rescue-film';
      layer.append(film);
      let maskFrame = 0;
      let previousClip = '';
      const protect = () => {
        const clip = rescueClip();
        if (clip !== previousClip) {
          film.style.clipPath = clip;
          previousClip = clip;
        }
        maskFrame = requestAnimationFrame(protect);
      };
      protect();
      const animations: Animation[] = [];
      let ring: HTMLElement | null = null;
      let craft: HTMLElement | null = null;
      let line: HTMLElement | null = null;
      let load: HTMLElement | null = null;
      let turned = '';
      // The point being rescued is always the lowest one on show, marked with a pulsing ring
      // that takes no pointer input, whether or not the lifeline can reach it.
      const mark = document.createElement('span');
      mark.className = 'lego-rescue-mark';
      mark.style.left = `${(lowest.x - 17).toFixed(1)}px`;
      mark.style.top = `${(lowest.y - 17).toFixed(1)}px`;
      film.append(mark);
      if (reach) {
        ring = document.createElement('span');
        ring.className = 'lego-rescue-ring';
        ring.style.left = `${(reach.x - RING / 2).toFixed(1)}px`;
        ring.style.top = `${(reach.y - RING_GAP - RING).toFixed(1)}px`;
        film.append(ring);
      }
      // No free spot above this plot: the helicopter waits by the caption.
      if (reach.craft === null) dock(nextId++, 'helicopter', duration - 600);
      else {
        const { left, top } = reach.craft;
        const at = `translate(${left.toFixed(1)}px, ${top.toFixed(1)}px)`;
        craft = document.createElement('span');
        craft.className = 'lego-rescue';
        craft.style.width = `${width}px`;
        craft.style.height = `${height.toFixed(1)}px`;
        const art = document.createElement('img');
        art.src = `${IMG}${DOCK_ART.helicopter.file}`;
        art.alt = lines.helicopter;
        art.width = DOCK_ART.helicopter.width;
        art.height = DOCK_ART.helicopter.height;
        art.decoding = 'async';
        art.draggable = false;
        if (reach?.line) {
          const winchX = left + width * WINCH.x;
          const winchY = top + height * WINCH.y;
          const dx = reach.x - winchX;
          const dy = reach.y - winchY;
          turned = `rotate(${((-Math.atan2(dx, dy) * 180) / Math.PI).toFixed(2)}deg)`;
          line = document.createElement('span');
          line.className = 'lego-rescue-line';
          line.style.left = `${(width * WINCH.x - 1).toFixed(1)}px`;
          line.style.top = `${(height * WINCH.y).toFixed(1)}px`;
          line.style.height = `${Math.hypot(dx, dy).toFixed(1)}px`;
          craft.append(line);
          load = document.createElement('i');
          load.className = 'lego-cast-pried lego-rescue-load';
          load.style.setProperty('--lego-cast-color', reach.color);
          load.style.left = `${reach.x - 7}px`;
          load.style.top = `${reach.y - 5}px`;
          const raisedX = (winchX - reach.x) * 0.4;
          const raisedY = (winchY - reach.y) * 0.4;
          const raised = `translate(${raisedX}px, ${raisedY}px)`;
          film.append(load);
          animations.push(
            load.animate(
              still
                ? [
                    { opacity: 1, transform: raised },
                    { opacity: 1, transform: raised },
                  ]
                : [
                    { opacity: 0, transform: 'none', offset: 0 },
                    { opacity: 0, transform: 'none', offset: 0.635 },
                    { opacity: 1, transform: 'none', offset: 0.66 },
                    { opacity: 1, transform: raised, offset: 0.73 },
                    { opacity: 1, transform: raised, offset: 0.86 },
                    { opacity: 0, transform: raised, offset: 0.89 },
                    { opacity: 0, transform: raised, offset: 1 },
                  ],
              { duration, fill: 'both' },
            ),
          );
        }
        craft.append(art);
        // Giant hands snap the helicopter together, then let it go.
        for (const side of ['left', 'right'] as const) {
          const hand = document.createElement('img');
          hand.className = 'lego-rescue-hand';
          hand.dataset.side = side;
          hand.src = `${IMG}hand.webp`;
          hand.alt = '';
          hand.width = 220;
          hand.height = 195;
          hand.decoding = 'async';
          hand.draggable = false;
          craft.append(hand);
        }
        film.append(craft);
        if (still) {
          animations.push(
            craft.animate(
              [
                { transform: at, opacity: 0, offset: 0 },
                { transform: at, opacity: 1, offset: 0.06 },
                { transform: at, opacity: 1, offset: 0.92 },
                { transform: at, opacity: 0, offset: 1 },
              ],
              { duration, fill: 'both' },
            ),
          );
          if (line) {
            animations.push(
              line.animate(
                [{ transform: `${turned} scaleY(0.6)` }, { transform: `${turned} scaleY(0.6)` }],
                {
                  duration,
                  fill: 'both',
                },
              ),
            );
          }
        } else {
          const from = `translate(${-width - 30}px, ${(top - 46).toFixed(1)}px) rotate(7deg)`;
          const away = `translate(${window.innerWidth + 30}px, ${(top - 90).toFixed(1)}px) rotate(9deg)`;
          animations.push(
            // In on "Start the new rescue helicopter", away once the rescue is made.
            craft.animate(
              [
                { transform: from, offset: 0 },
                {
                  transform: from,
                  offset: 0.4,
                  easing: 'cubic-bezier(0.2, 0.7, 0.3, 1)',
                },
                { transform: `${at} rotate(0deg)`, offset: 0.57 },
                {
                  transform: `${at} rotate(0deg)`,
                  offset: 0.86,
                  easing: 'ease-in',
                },
                { transform: away, offset: 1 },
              ],
              { duration, fill: 'both' },
            ),
          );
          if (line) {
            animations.push(
              line.animate(
                [
                  { transform: `${turned} scaleY(0)`, offset: 0 },
                  {
                    transform: `${turned} scaleY(0)`,
                    offset: 0.57,
                    easing: 'ease-out',
                  },
                  { transform: `${turned} scaleY(1)`, offset: 0.66 },
                  { transform: `${turned} scaleY(0.6)`, offset: 0.73 },
                  { transform: `${turned} scaleY(0.6)`, offset: 0.86 },
                  {
                    transform: `${turned} scaleY(0)`,
                    offset: 0.89,
                    easing: 'ease-in',
                  },
                  { transform: `${turned} scaleY(0)`, offset: 1 },
                ],
                { duration, fill: 'both' },
              ),
            );
          }
        }
      }
      if (ring) {
        // The life ring arrives with the end of the line, bobs on "HEY!" and leaves with it.
        animations.push(
          ring.animate(
            still
              ? [
                  { opacity: 0, offset: 0 },
                  { opacity: 1, offset: 0.06 },
                  { opacity: 1, offset: 0.92 },
                  { opacity: 0, offset: 1 },
                ]
              : [
                  { transform: 'scale(0.3)', opacity: 0, offset: 0 },
                  { transform: 'scale(0.3)', opacity: 0, offset: 0.64 },
                  { transform: 'scale(1)', opacity: 1, offset: 0.66 },
                  { transform: 'scale(1.25)', opacity: 1, offset: 0.7 },
                  { transform: 'scale(1)', opacity: 1, offset: 0.74 },
                  { transform: 'scale(1)', opacity: 1, offset: 0.81 },
                  { transform: 'scale(0.3)', opacity: 0, offset: 0.83 },
                  { transform: 'scale(0.3)', opacity: 0, offset: 1 },
                ],
            { duration, fill: 'both' },
          ),
        );
      }
      let timer = 0;
      // The ring belongs to one point. A small nudge of the page (a late layout shift, a thumb
      // resting on the screen) carries the rescue along; a real scroll or a resize calls it off.
      const home = target.plot.getBoundingClientRect();
      const roof = document.querySelector('header')?.getBoundingClientRect().bottom ?? 0;
      const done = () => {
        if (stopRescue !== done) return;
        stopRescue = null;
        window.removeEventListener('scroll', follow, true);
        window.removeEventListener('resize', follow);
        window.clearTimeout(timer);
        timers.delete(timer);
        window.clearTimeout(readingTimer);
        timers.delete(readingTimer);
        cancelAnimationFrame(maskFrame);
        for (const animation of animations) animation.cancel();
        film.remove();
      };
      const follow = () => {
        const now = target.plot.getBoundingClientRect();
        const dy = now.top - home.top;
        const moved =
          !target.plot.isConnected ||
          Math.abs(now.left - home.left) > 1 ||
          Math.abs(now.width - home.width) > 1 ||
          Math.abs(dy) > RESCUE_SLACK ||
          reach.craft.top + dy < roof;
        if (moved) {
          done();
          return;
        }
        const shift = `0 ${dy.toFixed(1)}px`;
        if (ring) ring.style.translate = shift;
        if (craft) craft.style.translate = shift;
        if (load) load.style.translate = shift;
        mark.style.translate = shift;
      };
      window.addEventListener('scroll', follow, {
        capture: true,
        passive: true,
      });
      window.addEventListener('resize', follow);
      stopRescue = done;
      timer = later(done, duration);
    };
    const offEffect = onLegoEffect((effect) => {
      if (effect.type === 'chart-view-changed') {
        for (let i = queue.length - 1; i >= 0; i--) {
          const topic = queue[i].topic ?? '';
          if (CHART_READING.test(topic) && !ACTION_RAIL_READING.has(topic)) queue.splice(i, 1);
        }
        for (const entry of stack) {
          const topic = entry.topic ?? '';
          if (CHART_READING.test(topic) && !ACTION_RAIL_READING.has(topic)) drop(entry.id);
        }
        stopRescue?.();
        pump();
      } else if (effect.type === 'chart-moment-front') {
        featuredTopic = effect.topic;
        pump();
      } else if (effect.type === 'chart-plate') {
        if (effect.topic === 'cast-couch' && effect.text !== null) {
          if (
            [...stack, ...queue].some(
              ({ topic, text }) => topic === effect.topic && text === effect.text,
            )
          ) {
            return;
          }
          front({ id: nextId++, text: effect.text, tone: 'note', topic: effect.topic, ms: 9000 });
          return;
        }
        retire(effect.topic);
        if (effect.text === null) pump();
        else {
          const reading = {
            id: nextId++,
            text: effect.text,
            tone: 'note' as const,
            topic: effect.topic,
            ms: 9000,
          };
          if (effect.queued) {
            queue.push(reading);
            pump();
          } else front(reading);
        }
      } else if (effect.type === 'toast') {
        const topic = effect.topic;
        if (!railRef.current) retire(topic);
        else if (topic === 'cast-pin') {
          for (let i = queue.length - 1; i >= 0; i--)
            if (queue[i].topic === topic) queue.splice(i, 1);
          // Avoid an unreadable flash as the stock pin changes. Keep completed
          // unglue/stuck lines for their turn, but never bring a replaced one back.
          const current = stack.find((entry) => entry.topic === topic);
          if (current && current.text === effect.text) return;
          if (current && remainingTurn(current) <= 0) drop(current.id);
        }
        const entry = {
          id: nextId++,
          text: effect.text,
          tone: effect.tone ?? 'note',
          topic,
          ms: effect.ms,
        };
        if (effect.rush && !railRef.current) {
          rush(entry);
          return;
        }
        if (
          railRef.current &&
          topic === 'cast-pin' &&
          stack.some((reading) => reading.topic === topic)
        ) {
          queue.unshift({ ...entry, next: true });
          pump();
          return;
        }
        if (railRef.current && (effect.rush || (topic && FRONT_PLATES.has(topic)))) {
          front(entry);
          return;
        }
        queue.push(entry);
        // Never let a backlog build up: keep the newest few. Four, so the three True Builder
        // lines survive the "secret found" note of the brick that filled the meter.
        if (!railRef.current && queue.length > 4) queue.splice(0, queue.length - 4);
        hurry();
      } else if (effect.type === 'wake-sleeper') {
        setWaking(true);
        later(() => setWaking(false), 1800);
      } else if (effect.type === 'spaceship') {
        const nonce = nextId++;
        if (prefersReducedMotion()) {
          dock(nonce, 'spaceship', 3200);
        } else setShip(nonce);
      } else if (effect.type === 'rescue') rescue(effect.seek);
      else if (effect.type === 'stud-rain') {
        if (prefersReducedMotion()) return;
        // Studs fall across the whole window, from under the header to the bottom edge. They
        // take no pointer input.
        const roof = document.querySelector('header')?.getBoundingClientRect().bottom ?? 0;
        const columns = Math.max(8, Math.round(window.innerWidth / 56));
        const strips: Strip[] = Array.from({ length: columns }, (_, index) => ({
          left: ((index + 0.5) * window.innerWidth) / columns - 9,
          top: Math.max(0, roof),
          bottom: window.innerHeight,
        }));
        const nonce = nextId++;
        setRain({ nonce, strips });
        later(() => setRain((current) => (current?.nonce === nonce ? null : current)), 3600);
      } else if (effect.type === 'cameo') {
        const nonce = nextId++;
        setCameo({ who: effect.who, nonce });
        later(() => setCameo((current) => (current?.nonce === nonce ? null : current)), 3800);
      } else if (effect.type === 'crew-hop') crewFlag('hop', 700);
      else if (effect.type === 'crew-busy') crewFlag('busy', effect.ms);
      else if (effect.type === 'burst') burst(effect.x, effect.y);
      else if (effect.type === 'rubble') {
        rubble(
          effect.left,
          effect.top,
          effect.width,
          effect.height,
          effect.holeLeft,
          effect.holeRight,
        );
      }
    });

    // A collected stud flies from where it was earned to the counter.
    let flying = 0;
    const fly = (award: StudAward) => {
      const layer = layerRef.current;
      if (!layer || award.x === undefined || award.y === undefined) {
        return;
      }
      if (flying >= 14) return;
      const counters = [...document.querySelectorAll<HTMLElement>('[data-lego-stud-counter]')];
      const target = counters
        .map((element) => element.getBoundingClientRect())
        .find((box) => box.width > 0 && box.bottom > 0 && box.top < window.innerHeight);
      if (!target) {
        const receipt = document.createElement('output');
        receipt.className = 'lego-stud-receipt';
        receipt.textContent = `+${award.amount.toLocaleString(document.documentElement.lang || 'en')}`;
        receipt.style.left = `${Math.min(window.innerWidth - 70, Math.max(8, award.x - 20))}px`;
        const roof = document.querySelector('header')?.getBoundingClientRect().bottom ?? 0;
        receipt.style.top = `${Math.max(roof + 6, Math.min(window.innerHeight - 36, award.y - 34))}px`;
        layer.querySelector('.lego-stud-receipt')?.remove();
        layer.append(receipt);
        later(() => receipt.remove(), 2000);
      }
      if (prefersReducedMotion()) return;
      const tx = target ? target.left + 10 : window.innerWidth - 60;
      const ty = target ? target.top + target.height / 2 - 7 : 20;
      const stud = document.createElement('span');
      stud.className = 'lego-fly-stud';
      stud.dataset.tier = award.tier;
      if (award.tier !== 'silver') {
        stud.dataset.label = `+${award.amount.toLocaleString('en-US')}`;
      }
      layer.append(stud);
      flying += 1;
      const midX = (award.x + tx) / 2;
      const midY = Math.min(award.y, ty) - 60;
      const animation = stud.animate(
        [
          {
            transform: `translate(${award.x - 7}px, ${award.y - 7}px) scale(0.4)`,
            opacity: 0,
          },
          {
            transform: `translate(${award.x - 7}px, ${award.y - 26}px) scale(1.25)`,
            opacity: 1,
            offset: 0.18,
          },
          {
            transform: `translate(${midX}px, ${midY}px) scale(1.1)`,
            opacity: 1,
            offset: 0.6,
          },
          { transform: `translate(${tx}px, ${ty}px) scale(0.6)`, opacity: 0.2 },
        ],
        {
          duration: award.tier === 'silver' ? 620 : 900,
          easing: 'ease-in-out',
        },
      );
      const done = () => {
        stud.remove();
        flying = Math.max(0, flying - 1);
      };
      animation.addEventListener('finish', done);
      animation.addEventListener('cancel', done);
    };
    const offAward = onStudAward(fly);

    // Benny arrives by spaceship when the theme is switched on, if there is a free lane to
    // fly in. Nobody asked for this one, so it never parks over the page.
    if (hasUserGesture() && !prefersReducedMotion())
      later(() => {
        const nonce = nextId++;
        arrival.current = nonce;
        setShip(nonce);
      }, 900);

    return () => {
      refreshCaptions.current = null;
      finishCaption.current = null;
      narrowRail.removeEventListener('change', pump);
      offEffect();
      offAward();
      for (const id of timers) window.clearTimeout(id);
      stopRescue?.();
      layerRef.current
        ?.querySelectorAll('.lego-fly-stud, .lego-stud-receipt, .lego-rubble, .lego-rescue-film')
        .forEach((stud) => stud.remove());
    };
  }, []);

  // The spaceship flies the full width of the page. On the landing page a ship that was asked
  // for is the one on the box lifting off; with reduced motion it is parked beside the caption.
  useEffect(() => {
    const img = shipRef.current;
    if (!ship || !img) return;
    const nonce = ship;
    const finish = () => setShip((current) => (current === nonce ? 0 : current));
    const headerBottom = document.querySelector('header')?.getBoundingClientRect().bottom ?? 56;
    const vw = window.innerWidth;
    const vh = window.innerHeight;
    const at = (x: number, y: number, turn: number, scale = 1) =>
      `translate3d(${x.toFixed(1)}px, ${y.toFixed(1)}px, 0) rotate(${turn}deg) scale(${scale})`;
    // The landing-page box already shows the ship, with the crew standing beside it. A second
    // ship flying across them would cover their faces, so the uninvited arrival is skipped
    // there, and a ship that was asked for is the one on the box lifting off and settling.
    const artShip = document.querySelector<HTMLElement>('.lego-box .lego-box-art-ship');
    const art = artShip?.getBoundingClientRect();
    if (
      arrival.current !== nonce &&
      artShip &&
      art &&
      art.width > 0 &&
      art.bottom > headerBottom + 40 &&
      art.top < vh
    ) {
      img.style.display = 'none';
      const hop = artShip.animate(
        [
          { transform: 'translate3d(0, 0, 0) rotate(0deg)', offset: 0 },
          {
            transform: 'translate3d(-10px, -22px, 0) rotate(-7deg)',
            offset: 0.3,
          },
          { transform: 'translate3d(6px, -30px, 0) rotate(4deg)', offset: 0.6 },
          { transform: 'translate3d(0, 0, 0) rotate(0deg)', offset: 1 },
        ],
        { duration: 1800, easing: 'ease-in-out' },
      );
      hop.addEventListener('finish', finish);
      return () => {
        hop.removeEventListener('finish', finish);
        hop.cancel();
      };
    }
    // Benny crosses the whole page on a wavy path, nose first, over everything and touching
    // nothing: the picture takes no pointer input.
    const height = vw < 640 ? 58 : 96;
    const width = (height * 439) / 300;
    const top = Math.max(headerBottom + 8, vh * 0.2);
    const wave = Math.min(90, vh * 0.12);
    const steps = 8;
    const frames: Keyframe[] = Array.from({ length: steps + 1 }, (_, index) => {
      const part = index / steps;
      const x = -width - 20 + (vw + width * 2 + 40) * part;
      const y = top + vh * 0.22 * part + Math.sin(part * Math.PI * 3) * wave;
      const turn = Math.cos(part * Math.PI * 3) * 14;
      return { transform: at(x, y, turn), offset: part };
    });
    const duration = vw < 640 ? 2600 : 3400;
    img.style.height = `${height.toFixed(1)}px`;
    img.style.display = '';
    const animation = img.animate(frames, {
      duration,
      easing: 'linear',
      fill: 'forwards',
    });
    animation.addEventListener('finish', finish);
    return () => {
      animation.removeEventListener('finish', finish);
      animation.cancel();
    };
  }, [ship]);

  // Captions, the parked craft and cameo figures go where the page is empty (see lego-lanes).
  // A caption is tried at its normal size, then wider and lower, then in small type; a cameo
  // stands as a whole figure where there is room and is a portrait beside the caption where
  // there is not. With no free rectangle at all the caption is not drawn; it stays in the live
  // region for screen readers. The lane is checked again when the page scrolls or resizes.
  useLayoutEffect(() => {
    const layer = layerRef.current;
    const box = toastsRef.current;
    if (!layer || !box) return;
    if (captionRail) {
      box.dataset.flow = 'rail';
      box.dataset.size = 'normal';
      box.dataset.lane = 'rail';
    }
    if ((!captionRail && toasts.length === 0 && !docked && !cameo) || (captionRail && !cameo)) {
      if (!captionRail) box.dataset.lane = 'none';
      delete layer.dataset.cameo;
      return;
    }
    let caption: (Spot & { width: number; height: number }) | null = null;
    let figureAt: Spot | null = null;
    // While the page is in pieces every card is moving, so a measured lane is stale within a
    // frame. The caption waits under the header instead and is shown only on frames where
    // nothing of the page lies under it.
    const inPieces = () => {
      const fx = document.documentElement.dataset.legoFx;
      return fx === 'collapse' || fx === 'rebuild';
    };
    const placeInPieces = () => {
      layer.dataset.cameo = 'portrait';
      const vw = window.innerWidth;
      const roof = document.querySelector('header')?.getBoundingClientRect().bottom ?? 0;
      box.dataset.size = 'small';
      box.style.maxWidth = `${Math.min(440, vw - 12)}px`;
      const width = box.offsetWidth;
      const height = box.offsetHeight + 6;
      const left = Math.round((vw - width) / 2);
      const top = Math.round(Math.max(0, roof) + 12);
      box.style.left = `${left}px`;
      box.style.top = `${top}px`;
      caption = null;
      let clear = width > 0;
      for (let row = 0; clear && row < 3; row++) {
        for (let col = 0; clear && col < 7; col++) {
          // Wrappers that only lay out the page may show through; a card, a control, a
          // heading or a plot anywhere under the point may not.
          const covered = document
            .elementsFromPoint(
              left - 6 + ((width + 12) * col) / 6,
              top - 6 + ((height + 12) * row) / 2,
            )
            .some((el) => el.closest('.lego-scene') === null && el.closest(PAGE_PARTS) !== null);
          if (covered) clear = false;
        }
      }
      box.dataset.lane = clear ? 'open' : 'none';
    };
    const place = () => {
      if (inPieces()) {
        if (captionRail) {
          layer.dataset.cameo = 'portrait';
          box.dataset.cameo = 'portrait';
          return;
        }
        placeInPieces();
        return;
      }
      const lanes = surveyLanes();
      const vw = window.innerWidth;
      const vh = window.innerHeight;
      if (captionRail) lanes.block(captionRail.getBoundingClientRect(), 4);
      for (const own of layer.querySelectorAll(OWN_SCENERY)) {
        const rect = own.getBoundingClientRect();
        if (rect.width > 0 && rect.height > 0) lanes.block(rect, 6);
      }
      const figure = figureRef.current;
      if (figure) {
        const h = figure.offsetHeight;
        // LEGO Yoda ends flat on his back, so he needs a box as wide as he is tall.
        const w =
          figure.dataset.who === 'yoda' ? Math.max(figure.offsetWidth, h) : figure.offsetWidth;
        const boxAt = (spot: Spot) => ({
          left: spot.left,
          top: spot.top,
          right: spot.left + w,
          bottom: spot.top + h,
        });
        if (!figureAt || !lanes.isFree(boxAt(figureAt), captionRail !== null)) {
          figureAt =
            w > 0
              ? lanes.find(w, h, { x: vw - w / 2 - 24, y: vh - h / 2 - 4 }, captionRail !== null)
              : null;
        }
        if (!figureAt && w > 0 && !captionRail) {
          figureAt = { left: vw - w - 24, top: vh - h - 4 };
        }
        if (figureAt) {
          figure.style.left = `${figureAt.left + (w - figure.offsetWidth) / 2}px`;
          figure.style.top = `${figureAt.top}px`;
          layer.dataset.cameo = 'figure';
          lanes.block(boxAt(figureAt), 10);
        } else layer.dataset.cameo = 'portrait';
      } else delete layer.dataset.cameo;
      if (captionRail) {
        box.dataset.cameo = layer.dataset.cameo ?? '';
        return;
      }
      if (
        caption &&
        lanes.isFree(
          {
            left: caption.left,
            top: caption.top,
            right: caption.left + caption.width,
            bottom: caption.top + caption.height,
          },
          true,
        )
      ) {
        return;
      }
      caption = null;
      const aim = { x: vw / 2, y: vh - 36 };
      // Stacked captions are tried as a column first, then side by side in one row, which
      // is low enough to fit under a plot.
      const flows: ('column' | 'row')[] =
        toasts.length > 1 && vw >= 900 ? ['column', 'row'] : ['column'];
      const measure = (flow: 'column' | 'row', size: 'normal' | 'small', limit: number) => {
        box.dataset.flow = flow;
        box.dataset.size = size;
        box.dataset.lane = 'measure';
        box.style.maxWidth = `${limit}px`;
        // The caption's hard shadow hangs five pixels under it.
        return { width: box.offsetWidth, height: box.offsetHeight + 6 };
      };
      const fit = (): typeof caption => {
        for (const inside of [false, true]) {
          for (const flow of flows) {
            for (const size of ['normal', 'small'] as const) {
              let last = 0;
              for (const max of flow === 'row' ? [1240] : CAPTION_WIDTHS) {
                const limit = Math.min(max, vw - 12);
                if (limit === last) continue;
                last = limit;
                const { width, height } = measure(flow, size, limit);
                const spot = lanes.find(width, height, aim, inside);
                if (spot) return { ...spot, width, height };
              }
            }
          }
        }
        return null;
      };
      // A caption never sits on the tooltip, the point sheet, the legend or a dialog.
      const busy = [
        ...document.querySelectorAll(
          "[data-chart-tooltip], [data-testid='chart-legend'], [data-testid='legend-toolbar'], [role='dialog']",
        ),
      ]
        .map((element) => element.getBoundingClientRect())
        .filter((rect) => rect.width > 0 && rect.height > 0);
      const clear = (left: number, top: number, width: number, height: number) =>
        busy.every(
          (rect) =>
            rect.right < left - 4 ||
            rect.left > left + width + 4 ||
            rect.bottom < top - 4 ||
            rect.top > top + height + 4,
        );
      caption = fit();
      if (caption && !clear(caption.left, caption.top, caption.width, caption.height)) {
        caption = null;
      }
      if (!caption) {
        // No empty rectangle: the lines are still shown, at the bottom centre of the window,
        // under the header, or beside a plot. Markers and line labels live inside the plots,
        // so a spot clear of every plot on screen is taken first (column, then row), then
        // one that is only clear of the tooltip and the legend.
        const roof = document.querySelector('header')?.getBoundingClientRect().bottom ?? 0;
        const plots = [...document.querySelectorAll("[data-testid='d3-chart-svg']")]
          .map((element) => element.getBoundingClientRect())
          .filter((rect) => rect.width > 0 && rect.bottom > 0 && rect.top < vh);
        const tryFlow = (flow: 'column' | 'row', strict: boolean): typeof caption => {
          const { width, height } = measure(
            flow,
            vw < 640 ? 'small' : 'normal',
            Math.min(flow === 'row' ? 1240 : 440, vw - 12),
          );
          const left = Math.round((vw - width) / 2);
          const offPlots = (y: number) =>
            plots.every((rect) => rect.bottom < y - 4 || rect.top > y + height + 4);
          const spots = [
            vh - height - 14,
            Math.max(0, roof) + 10,
            ...plots.flatMap((rect) => [rect.bottom + 8, rect.top - height - 8]),
            Math.round(vh * 0.5),
          ].filter((y) => y >= Math.max(0, roof) && y + height <= vh);
          const top = spots.find((y) => (!strict || offPlots(y)) && clear(left, y, width, height));
          return top === undefined ? null : { left, top, width, height };
        };
        for (const strict of [true, false]) {
          for (const flow of flows) {
            caption = tryFlow(flow, strict);
            if (caption) break;
          }
          if (caption) break;
        }
        if (!caption) {
          const { width, height } = measure('column', vw < 640 ? 'small' : 'normal', vw - 12);
          caption = {
            left: Math.round((vw - width) / 2),
            top: Math.max(0, roof) + 10,
            width,
            height,
          };
        }
      }
      box.style.left = `${caption.left}px`;
      box.style.top = `${caption.top}px`;
      box.dataset.lane = 'open';
    };
    place();
    let frame = 0;
    const again = () => {
      if (frame) return;
      frame = requestAnimationFrame(() => {
        frame = 0;
        place();
      });
    };
    window.addEventListener('scroll', again, { capture: true, passive: true });
    window.addEventListener('resize', again);
    const timer = window.setInterval(again, 600);
    // Frame by frame while the page falls apart and rebuilds, and once more when it is whole.
    let watch = 0;
    let wasInPieces = false;
    const watchPieces = () => {
      watch = requestAnimationFrame(watchPieces);
      const now = inPieces();
      if (now || wasInPieces) place();
      wasInPieces = now;
    };
    watch = requestAnimationFrame(watchPieces);
    return () => {
      cancelAnimationFrame(frame);
      cancelAnimationFrame(watch);
      window.clearInterval(timer);
      window.removeEventListener('scroll', again, { capture: true });
      window.removeEventListener('resize', again);
    };
  }, [toasts, docked, cameo, separator, captionRail]);

  useEffect(() => {
    setFooter(document.querySelector("footer[data-testid='footer']"));
    setWorker(WORKERS[Math.floor(Math.random() * WORKERS.length)]);
  }, []);

  useEffect(() => {
    if (!bubble) return;
    const id = window.setTimeout(() => setBubble(null), 3800);
    return () => window.clearTimeout(id);
  }, [bubble]);

  useEffect(() => {
    if (!ouch) return;
    const id = window.setTimeout(() => setOuch(0), 900);
    return () => window.clearTimeout(id);
  }, [ouch]);

  const talk = (who: CrewId, event: { clientX: number; clientY: number }) => {
    const lines = strings.quips[who];
    const previous = bubbleState.current?.who === who ? bubbleState.current.text : null;
    const options = lines.filter((line) => line !== previous);
    // Emmet and Wyldstyle open with their line from the film and the company motto (the last
    // entry of each list); after that the lines come up at random.
    const opener = (who === 'emmet' || who === 'wyldstyle') && !spoken.current.has(who);
    spoken.current.add(who);
    const text =
      (opener ? lines.at(-1) : options[Math.floor(Math.random() * options.length)]) ?? lines[0];
    setBubble({ who, text, nonce: Date.now() });
    runtime.egg('minifig', { x: event.clientX, y: event.clientY });
  };

  const cameoChart = captionRail?.closest(RAIL_CHART) ?? captionRail?.nextElementSibling;
  const cameoDeck = cameoChart?.querySelector('.lego-chart-deck');
  const fullCameo = cameo && (
    <img
      key={cameo.nonce}
      ref={cameoDeck ? undefined : figureRef}
      className="lego-cameo"
      data-who={cameo.who}
      src={`${IMG}${CAMEO_ART[cameo.who].file}`}
      alt=""
      width={CAMEO_ART[cameo.who].width}
      height={CAMEO_ART[cameo.who].height}
      decoding="async"
      draggable={false}
    />
  );
  const captions = (
    <div ref={toastsRef} className="lego-toasts" data-lane="none" role="status" aria-live="polite">
      {cameo && (
        <span key={`portrait-${cameo.nonce}`} className="lego-portrait" data-who={cameo.who}>
          <img
            src={`${IMG}${CAMEO_ART[cameo.who].file}`}
            alt={t[cameo.who]}
            width={CAMEO_ART[cameo.who].width}
            height={CAMEO_ART[cameo.who].height}
            decoding="async"
            draggable={false}
          />
        </span>
      )}
      {docked && (
        <img
          key={`docked-${docked.nonce}`}
          className="lego-ship-docked"
          src={`${IMG}${DOCK_ART[docked.art].file}`}
          alt={t[docked.art]}
          width={DOCK_ART[docked.art].width}
          height={DOCK_ART[docked.art].height}
          decoding="async"
          draggable={false}
        />
      )}
      {toasts.length > 0 && (
        <div
          className="lego-toast-stack"
          data-count={toasts.length}
          data-waiting={waitingCaptions}
          data-shout={toasts.some((entry) => entry.tone === 'shout') || undefined}
          data-helmet={toasts.some((entry) => entry.topic === 'cast-helmet') || undefined}
        >
          {toasts.map((entry) =>
            captionRail ? (
              <RailToast key={entry.id} entry={entry} done={finishRailCaption} />
            ) : (
              <p key={entry.id} className="lego-toast" data-tone={entry.tone}>
                {entry.text}
              </p>
            ),
          )}
        </div>
      )}
      {captionRail && toasts.length === 0 && (
        <p className="lego-rail-pieces" aria-live="off">
          <span aria-hidden="true" />
          {fill(strings.banner.pieces, { n: railPieces })}
        </p>
      )}
    </div>
  );

  return (
    <>
      <div ref={layerRef} className="lego-scene no-export" data-testid="lego-scene">
        <span className="lego-tower" data-side="left" aria-hidden="true" />
        <span className="lego-tower" data-side="right" aria-hidden="true" />
        <div className="lego-crew">
          {CREW.map((spec) => (
            <button
              key={spec.id}
              type="button"
              className="lego-minifig"
              data-who={spec.id}
              data-mode={spec.mode}
              aria-label={t[spec.id]}
              title={t[spec.id]}
              hidden
              ref={(element) => {
                if (element) crewRefs.current.set(spec.id, element);
                else crewRefs.current.delete(spec.id);
              }}
              onClick={(event) => talk(spec.id, event)}
            >
              <img
                src={`${IMG}${spec.id === 'builder' ? worker : spec.file}`}
                alt=""
                width={spec.width}
                height={spec.height}
                loading="lazy"
                decoding="async"
                draggable={false}
              />
            </button>
          ))}
        </div>
        {bubble && (
          <div ref={bubbleRef} key={bubble.nonce} className="lego-bubble" role="status">
            {bubble.text}
          </div>
        )}
        {ship > 0 && (
          <img
            key={`ship-${ship}`}
            ref={shipRef}
            className="lego-spaceship"
            src={`${IMG}spaceship.webp`}
            alt={t.spaceship}
            width={439}
            height={300}
            decoding="async"
            draggable={false}
          />
        )}
        {rain && (
          <div key={`rain-${rain.nonce}`} className="lego-rain" aria-hidden="true">
            {RAIN.slice(0, Math.min(RAIN.length, rain.strips.length * 6)).map((drop, index) => (
              <span
                key={index}
                className="lego-rain-stud"
                data-tier={drop.tier}
                style={
                  {
                    '--lego-x': `${rain.strips[index % rain.strips.length].left + 2}px`,
                    '--lego-top': `${rain.strips[index % rain.strips.length].top}px`,
                    '--lego-fall': `${
                      rain.strips[index % rain.strips.length].bottom -
                      rain.strips[index % rain.strips.length].top -
                      18
                    }px`,
                    '--lego-delay': `${drop.delay}s`,
                    '--lego-duration': `${drop.duration}s`,
                  } as CSSProperties
                }
              />
            ))}
          </div>
        )}
        {!cameoDeck && fullCameo}
        <img
          className="lego-night-pilot"
          src={`${IMG}spaceman.webp`}
          alt=""
          aria-hidden="true"
          width={32}
          height={53}
          draggable={false}
        />
        {waking && !sleeping && (
          <span className="lego-wake-pilot" aria-hidden="true">
            <img src={`${IMG}spaceman.webp`} alt="" width={38} height={64} draggable={false} />
          </span>
        )}
        {sleeping && (
          <button
            type="button"
            className="lego-sleeper"
            aria-label={t.sleeper}
            title={t.sleeper}
            onClick={() => playSnap()}
          >
            <img
              src={`${IMG}spaceman.webp`}
              alt=""
              width={104}
              height={176}
              decoding="async"
              draggable={false}
            />
            <span className="lego-zzz" aria-hidden="true">
              {t.zzz}
            </span>
          </button>
        )}
        {separator && (
          <button
            type="button"
            className="lego-putdown"
            data-lego-tool="putdown"
            data-testid="lego-putdown"
            onClick={() => runtime.toggleSeparator()}
          >
            <img
              src={`${IMG}separator.webp`}
              alt=""
              width={141}
              height={120}
              decoding="async"
              draggable={false}
            />
            <span>{strings.banner.separatorOff}</span>
          </button>
        )}
        {!captionRail && captions}
      </div>
      {captionRail && createPortal(captions, captionRail)}
      {cameoDeck &&
        fullCameo &&
        createPortal(<div className="lego-cameo-dock">{fullCameo}</div>, cameoDeck)}
      {footer &&
        createPortal(
          <button
            type="button"
            className="lego-foot-brick no-export"
            data-testid="lego-foot-brick"
            data-ouch={ouch ? 'true' : undefined}
            aria-label={t.footBrick}
            title={t.footBrick}
            onClick={(event) => {
              setOuch(Date.now());
              runtime.egg('footbrick', { x: event.clientX, y: event.clientY });
            }}
          />,
          footer,
        )}
    </>
  );
}
