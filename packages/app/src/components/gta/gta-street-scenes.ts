import { costMetricFamily, isMetricKey } from '@/components/inference/metric-registry';
import { CANVAS_POINT_LAYER_SELECTOR } from '@/lib/d3-chart/layers/canvas-point-registry';
import type { CanvasPointLayerElement } from '@/lib/d3-chart/layers/canvas-points';
import { plotBounds } from '@/lib/d3-chart/plot-bounds';
import { visiblePoints } from './gta-frontier';
import { prefersReducedMotion } from './gta-store';
import {
  artWidth,
  pointKey,
  readStreetScene,
  type Scene,
  type SceneRead,
} from './gta-street-scenes.data';
import './gta-street-scenes.css';

const CHART = 'svg[data-testid="d3-chart-svg"]';
const DATE = '[data-slot="date-field"] button[id$="-trigger"]';
const METRIC = '[data-testid="yaxis-metric-selector"]';
const LOG = '#scatter-log-scale, [data-testid="scatter-log-scale"]';
const GRADIENT = '#scatter-gradient-labels, [data-testid="scatter-gradient-labels"]';
const BEST = '[data-testid="quick-filter-best-per-sku"]';
const EXPORT = '[data-testid="export-button"]';
const OPEN_MENU = "[data-slot='popover-content'], [role='menu'], [role='listbox']";
const QUICK_OPTION =
  '[data-testid="quick-filters-dialog"] button[aria-pressed][data-testid^="quick-filter-"]';
/** Vendor and framework quick filters bring Tracey's and Amanda's boards (gta-cast), not a scene. */
const CAST_QUICK =
  '[data-testid^="quick-filter-vendor-"], [data-testid^="quick-filter-framework-"]';
const QUICK_DIALOG = '[data-testid="quick-filters-dialog"]';
const OWN_TITLE =
  '.gta-cast-wasted, .gta-cast-tag, .gta-cast-rampage, .gta-cast-wanted, .gta-cast-radar, .gta-title-card, .gta-cast-covers, .gta-cast [data-chart-cast], [data-slot="popover-content"]:has([data-testid="export-png-button"])';
const PAGE_SCENE =
  'html[data-gta-fx="switch"], .gta-vp:is([data-overlay="wasted"], [data-overlay="busted"]), .gta-cutscene';
const TITLE_CARD = '.gta-title-card';
const CAST_CAPTION = '.gta-cast-tag';
const CAST_SPRITE = '.gta-cast [data-chart-cast]:not(.gta-cast-tag)';
const LOAD_LIMIT = 12000;
type Bounds = NonNullable<ReturnType<typeof plotBounds>>;

function shown(node: Element) {
  const rect = node.getBoundingClientRect();
  const style = getComputedStyle(node);
  return (
    rect.width > 0 &&
    rect.height > 0 &&
    style.visibility !== 'hidden' &&
    Number(style.opacity) > 0.1
  );
}

function livePlot() {
  const svg = [...document.querySelectorAll<SVGSVGElement>(CHART)].find(
    (node) => !node.closest('[id$="-export"], [role="dialog"]') && shown(node),
  );
  const bounds = svg && plotBounds(svg);
  return svg && bounds ? { svg, bounds, points: visiblePoints(svg) } : null;
}

/** Every drawn point and where it sits in the plot: a filter, scale, zoom or data change alters it. */
function plotSignature(svg: SVGSVGElement) {
  const layer = svg.querySelector<CanvasPointLayerElement>(CANVAS_POINT_LAYER_SELECTOR);
  return (layer?.scatterPoints?.() ?? [])
    .filter((point) => point.opacity > 0.05)
    .map((point) => `${point.key}@${Math.round(point.x)},${Math.round(point.y)}`)
    .join('|');
}

function plottedRuns(signature: string) {
  return signature
    .split('|')
    .map((point) => point.slice(0, point.lastIndexOf('@')))
    .join('|');
}

function sameRuns(a: string, b: string) {
  return plottedRuns(a) === plottedRuns(b);
}

function pressed(target: Element) {
  return (
    target.getAttribute('aria-checked') === 'true' ||
    target.getAttribute('aria-expanded') === 'true' ||
    target.getAttribute('aria-pressed') === 'true' ||
    (target instanceof HTMLInputElement && target.checked)
  );
}

function readDate() {
  return document.querySelector(DATE)?.textContent?.trim() ?? '';
}

function intersects(a: DOMRect, b: DOMRect, pad = 5) {
  return (
    a.left < b.right + pad &&
    a.right > b.left - pad &&
    a.top < b.bottom + pad &&
    a.bottom > b.top - pad
  );
}

const fit = (value: number, size: number, max: number) =>
  Math.max(2, Math.min(max - size - 2, value));

function paint(
  scene: Scene,
  read: SceneRead,
  svg: SVGSVGElement,
  bounds: Bounds,
  onLeave: () => void,
  holds: () => boolean,
) {
  const small = bounds.right - bounds.left < 480;
  const artHeight = small ? 96 : 132;
  const artPixels = Math.round((artHeight * artWidth[scene]) / 168);
  const home = { x: window.scrollX, y: window.scrollY };
  const root = document.createElement('div');
  root.className = 'gta-street-scene no-export';
  root.dataset.gtaStreetScene = scene;
  root.setAttribute('aria-hidden', 'true');
  const img = document.createElement('img');
  img.src = `/decorative/gta/art/cast-${scene}.webp`;
  img.alt = '';
  img.draggable = false;
  img.width = artPixels;
  img.height = artHeight;
  const caption = document.createElement('p');
  caption.className = 'gta-street-caption';
  const title = document.createElement('b');
  title.textContent = read.lines[0];
  caption.append(title, document.createTextNode(read.lines[1]));
  const leash = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
  const wire = document.createElementNS('http://www.w3.org/2000/svg', 'path');
  leash.append(wire);
  root.append(leash, img, caption);
  // Outside every chart/export container; the export clone cannot see these nodes.
  document.body.append(root);
  root.style.left = `${bounds.left + home.x}px`;
  root.style.top = `${bounds.top + home.y}px`;
  const w = bounds.right - bounds.left;
  const h = bounds.bottom - bounds.top;
  root.style.width = `${w}px`;
  root.style.height = `${h}px`;
  // On phones, leave room for the open download menu or the cast crossing
  // Simeon's lot. The narrower lot caption can stay inside the plot.
  const narrowSeat = scene === 'tracey' || scene === 'simeon';
  const captionWidth = small ? (narrowSeat ? 135 : 175) : 252;
  caption.style.maxWidth = `${Math.min(captionWidth, w - 12)}px`;
  const at = (point: { x: number; y: number }) => ({
    x: fit(point.x - bounds.left - artPixels / 2, artPixels, w),
    y: fit(point.y - bounds.top - artHeight + 5, artHeight, h),
  });
  const end = at(read.anchor);
  img.style.left = `${end.x}px`;
  img.style.top = `${end.y}px`;
  const route = read.route?.map(at) ?? [];
  const moving = route.length > 1 && !prefersReducedMotion();
  const travelMs = moving ? 2400 : 0;
  const animation = moving
    ? img.animate(
        route.map((p) => ({ transform: `translate(${p.x - end.x}px, ${p.y - end.y}px)` })),
        { duration: travelMs, easing: 'linear' },
      )
    : null;

  let frame = 0;
  let previous = '';
  let shownSince = 0;
  // Leaves on time even if no seat ever frees up.
  let stop = window.setTimeout(onLeave, travelMs + 4200);
  function placeCaption() {
    if (!root.isConnected) return;
    if (!svg.isConnected) {
      onLeave();
      return;
    }
    const chartBox = root.getBoundingClientRect();
    const width = caption.offsetWidth;
    const height = caption.offsetHeight;
    const art = img.getBoundingClientRect();
    const hard: DOMRect[] = [art];
    const soft: DOMRect[] = [];
    for (const node of document.querySelectorAll(OWN_TITLE)) {
      if (!shown(node)) continue;
      const box = node.getBoundingClientRect();
      // A plot-sized cast wrapper is not an obstacle; the sprites inside it are.
      if (!intersects(box, chartBox, 0) || box.width * box.height >= 0.5 * w * h) continue;
      (node.matches(CAST_SPRITE) ? soft : hard).push(box);
    }
    // An open menu over the plot (the export menu on a phone) covers whatever is under it.
    for (const node of document.querySelectorAll(OPEN_MENU)) {
      const box = node.getBoundingClientRect();
      if (shown(node) && intersects(box, chartBox, 0)) hard.push(box);
    }
    let blocked = [...hard, ...soft];
    const candidate = (x: number, y: number) => {
      const a = fit(x, width, w);
      const b = fit(y, height, h);
      const box = new DOMRect(chartBox.left + a, chartBox.top + b, width, height);
      return blocked.some((obstacle) => intersects(box, obstacle, 11)) ? undefined : [a, b];
    };
    const old = previous ? previous.split(',').map(Number) : [];
    const options = [
      [end.x + img.width + 9, end.y + 10],
      [end.x - width - 9, end.y + 10],
      [end.x + img.width / 2 - width / 2, end.y + img.height + 8],
      [end.x + img.width / 2 - width / 2, end.y - height - 8],
    ];
    let seat = previous ? candidate(old[0], old[1]) : undefined;
    for (const [x, y] of options) {
      if (seat) break;
      seat = candidate(x, y);
    }
    // The callout always sits inside the plot. When the plot is busy, take the nearest free
    // seat; failing that, it may lie over a cast figure, never over a title or another caption.
    for (const set of [blocked, hard]) {
      if (seat) break;
      blocked = set;
      let distance = Infinity;
      for (let y = 6; y < h; y += 16) {
        for (let x = 2; x < w; x += 18) {
          const next = candidate(x, y);
          if (!next) continue;
          const d = Math.hypot(
            next[0] + width / 2 - end.x - img.width / 2,
            next[1] + height / 2 - end.y - img.height / 2,
          );
          if (d >= distance) continue;
          distance = d;
          seat = next;
        }
      }
    }
    if (!seat) {
      // No seat: the whole scene waits, so the figure never stands without its callout.
      delete root.dataset.captionReady;
      root.style.visibility = 'hidden';
      return;
    }
    root.style.visibility = '';
    const [x, y] = seat;
    if (previous !== String(seat)) {
      caption.style.left = `${x}px`;
      caption.style.top = `${y}px`;
      wire.setAttribute(
        'd',
        `M${read.anchor.x - bounds.left},${read.anchor.y - bounds.top}L${x + width / 2},${y + height / 2}`,
      );
      previous = String(seat);
    }
    if (!root.dataset.captionReady) root.dataset.captionReady = 'true';
    // The callout's stay counts from when it first shows.
    if (!shownSince) {
      shownSince = performance.now();
      window.clearTimeout(stop);
      stop = window.setTimeout(onLeave, 4200);
    }
  }
  // Keep the callout off the moving bike. Set it once the bike parks, or immediately on a still scene.
  if (!moving) placeCaption();
  const placeFrame = () => {
    if (!root.isConnected) return;
    // A data-bound callout leaves with the state it read.
    if (!holds()) {
      onLeave();
      return;
    }
    frame = window.requestAnimationFrame(placeFrame);
    if (!moving || animation?.playState === 'finished') placeCaption();
  };
  frame = window.requestAnimationFrame(placeFrame);

  return () => {
    window.clearTimeout(stop);
    window.cancelAnimationFrame(frame);
    animation?.cancel();
    root.remove();
  };
}

/**
 * The cost metric an option in the y-metric list picks, when the pick changes the metric. Such a
 * pick brings Amanda's scene here, so the cast leaves its own metric board out for it.
 */
export function costMetricPick(target: Element): string | null {
  const picker = document.querySelector<HTMLElement>(METRIC);
  const listboxId = picker?.getAttribute('aria-controls');
  const option = target.closest<HTMLElement>('button[data-select-option][data-value]');
  const value = option?.dataset.value;
  const key = value?.replace(/^y_/u, '');
  const family = key && isMetricKey(key) ? costMetricFamily(key) : null;
  return value &&
    family?.startsWith('cost') &&
    value !== picker?.dataset.value &&
    listboxId &&
    document.querySelector(`#${CSS.escape(listboxId)}`)?.contains(option ?? null)
    ? value
    : null;
}

/** Only stock, user-initiated actions queue scenes. A theme mount, hydration or resize does not. */
export function mountGtaStreetScenes(locale: string) {
  let pending: number | undefined;
  let clear: (() => void) | undefined;
  let lastScroll = -Infinity;
  const onScroll = () => {
    lastScroll = performance.now();
  };
  // The last thing the visitor did to the page (a tap, click, key or wheel).
  let lastInput = -Infinity;
  const onInput = () => {
    lastInput = performance.now();
  };
  const end = () => {
    if (clear) clear();
    clear = undefined;
    delete document.body.dataset.gtaStreetHold;
  };
  const cancel = () => {
    window.clearInterval(pending);
    pending = undefined;
    delete document.body.dataset.gtaStreetHold;
  };
  const onAction = (event: MouseEvent | KeyboardEvent) => {
    if (!(event.target instanceof Element)) return;
    const target = event.target;
    const metric = costMetricPick(target);
    if (event instanceof KeyboardEvent && (!metric || !['Enter', ' '].includes(event.key))) return;
    const log = target.closest(LOG);
    const gradient = target.closest(GRADIENT);
    const best = target.closest(BEST);
    const exportMenu = target.closest(EXPORT);
    const filter = target.closest(CAST_QUICK) ? null : target.closest(QUICK_OPTION);
    const previous = target.closest(
      'button[aria-label="Previous available date"], button[aria-label="上一个可用日期"]',
    );
    const scene: Scene | undefined = metric
      ? 'amanda'
      : previous
        ? 'simeon'
        : log && !pressed(log)
          ? 'friedlander'
          : best && !pressed(best)
            ? 'norton'
            : gradient && !pressed(gradient)
              ? 'wade'
              : exportMenu && !pressed(exportMenu)
                ? 'tracey'
                : filter && !best && !pressed(filter)
                  ? 'franklin-bike'
                  : undefined;
    if (!scene) return;
    const before = livePlot();
    if (!before || before.points.length === 0) return;
    cancel();
    end();
    // The scene holds the plot from the click: a cast caption the same click raises waits for it.
    document.body.dataset.gtaStreetHold = scene;
    const date = readDate();
    const started = performance.now();
    const original = before.points.map(pointKey).join('|');
    let fingerprint = '';
    let changed = started;
    let lastPageScene = -Infinity;
    let waited = 0;
    let lastTick: number | undefined;
    pending = window.setInterval(() => {
      const now = performance.now();
      // One caption on the chart at a time: the scene waits, whole, while a cast caption is up,
      // and that wait does not count against the load limit.
      if ([...document.querySelectorAll(CAST_CAPTION)].some(shown)) {
        waited += now - (lastTick ?? now);
        lastTick = now;
        lastPageScene = now;
        return;
      }
      lastTick = now;
      if (now - started - waited > LOAD_LIMIT) return cancel();
      if (document.querySelector(QUICK_DIALOG)) return;
      const live = livePlot();
      if (!live || live.points.length === 0) return;
      if (
        scene === 'amanda' &&
        document.querySelector<HTMLElement>(METRIC)?.dataset.value !== metric
      )
        return;
      if (scene === 'simeon' && readDate() === date) return;
      if (scene === 'friedlander' && !pressed(log!)) return;
      if (scene === 'wade' && !pressed(gradient!)) return;
      if (scene === 'tracey' && (!exportMenu || !pressed(exportMenu))) return;
      const next = live.points.map(pointKey).join('|');
      if ((scene === 'simeon' || scene === 'amanda' || scene === 'norton') && next === original)
        return;
      if (next !== fingerprint) {
        fingerprint = next;
        changed = now;
      }
      // Metric/date/filter changes can also wake the shipped leader-change transition.
      // Its title starts after the switch wash; wait through the handoff and any point redraw.
      // A title card over the plot holds it too; one elsewhere on the page does not.
      const plotBox = new DOMRect(
        live.bounds.left,
        live.bounds.top,
        live.bounds.right - live.bounds.left,
        live.bounds.bottom - live.bounds.top,
      );
      if (
        [...document.querySelectorAll(PAGE_SCENE)].some(shown) ||
        [...document.querySelectorAll(TITLE_CARD)].some(
          (node) => shown(node) && intersects(node.getBoundingClientRect(), plotBox, 8),
        )
      )
        lastPageScene = now;
      if (now - changed < 840 || now - lastPageScene < 420 || now - lastScroll < 700) return;
      const { bounds, svg, points } = live;
      // Off screen, the scene waits for the chart to come back into view; that wait does not
      // count against the load limit either (up to a minute).
      if (bounds.top > window.innerHeight - 80 || bounds.bottom < 80) {
        waited += 140;
        if (now - started > 60000) cancel();
        return;
      }
      const earlier = before.points.map((p) => ({
        ...p,
        x: p.x + bounds.left - before.bounds.left,
        y: p.y + bounds.top - before.bounds.top,
      }));
      const read = readStreetScene(
        scene,
        svg,
        points,
        earlier,
        { x: bounds.left + 8, y: bounds.bottom - 5 },
        readDate(),
        locale === 'zh',
      );
      if (!read) return;
      window.clearInterval(pending);
      pending = undefined;
      const paintedAt = now;
      const paintedDate = readDate();
      let signature = plotSignature(svg);
      // A control switched off ends its scene. One that is not on the page (the quick filters
      // closed, the phone's controls folded) says nothing; the plotted points still do.
      const off = (control: Element | null, selector: string) => {
        const node = control?.isConnected ? control : document.querySelector(selector);
        return node !== null && !pressed(node);
      };
      const holds = () => {
        if (!svg.isConnected) return false;
        if (scene === 'friedlander' && off(log, LOG)) return false;
        if (scene === 'wade' && off(gradient, GRADIENT)) return false;
        if (scene === 'norton' && off(best, BEST)) return false;
        if (scene === 'simeon' && readDate() !== paintedDate) return false;
        if (
          scene === 'amanda' &&
          document.querySelector<HTMLElement>(METRIC)?.dataset.value !== metric
        )
          return false;
        const drawn = plotSignature(svg);
        if (drawn === signature) return true;
        // Points still easing into place when the scene starts are its own state, and so are the
        // same runs settling later on a busy page with nothing done to it since. A change after an
        // input (zoom, filter, legend) or a different set of runs ends the scene.
        if (
          performance.now() - paintedAt < 400 ||
          (lastInput < paintedAt && sameRuns(drawn, signature))
        ) {
          signature = drawn;
          return true;
        }
        return false;
      };
      clear = paint(scene, read, svg, bounds, end, holds);
    }, 140);
  };
  document.addEventListener('click', onAction, { capture: true, passive: true });
  document.addEventListener('keydown', onAction, { capture: true, passive: true });
  for (const type of ['pointerdown', 'keydown', 'wheel', 'touchstart'] as const)
    window.addEventListener(type, onInput, { capture: true, passive: true });
  window.addEventListener('scroll', onScroll, { passive: true });
  window.addEventListener('resize', end, { passive: true });
  return () => {
    document.removeEventListener('click', onAction, true);
    document.removeEventListener('keydown', onAction, true);
    window.removeEventListener('scroll', onScroll);
    window.removeEventListener('resize', end);
    for (const type of ['pointerdown', 'keydown', 'wheel', 'touchstart'] as const)
      window.removeEventListener(type, onInput, true);
    cancel();
    end();
  };
}
