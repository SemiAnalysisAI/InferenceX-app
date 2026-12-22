'use client';

import { useEffect, useLayoutEffect, useRef, useState, type CSSProperties } from 'react';
import { createPortal } from 'react-dom';

import { crossingChart, findLane, headerBottom, laneBlocked } from './gta-lanes';
import { onGtaEffect, prefersReducedMotion, type GtaArt, type LineId } from './gta-store';
import { QUOTES, type GtaStrings } from './gta-strings';

interface FeedItem {
  id: number;
  title: string;
  body: string;
  tone: 'cash' | 'wanted' | 'info';
  art?: GtaArt;
}

type OverlayKind = 'passed' | 'busted' | 'wasted';

const FEED_MS = 5000;
const OVERLAY_MS = 4200;
const ENTRANCE_MS = 4800;
const SWITCH_MS = 1500;
const ZONE_MS = 4600;
const CHOPPER_MS = 6500;
const SCENE_MS = 8000;
/** Big Smoke's order is two recordings long: the order as spoken, then the benchmark remix. */
const ORDER_SCENE_MS = 16_000;
const ORDER_REMIX_AT_MS = 7800;
const MAX_FEED = 2;
const ART_BASE = '/decorative/gta/art/';

/** The scene shown beside the district name; districts without their own use the map. */
const ZONE_ART: Record<string, string> = {
  home: 'zone-grove',
  inference: 'zone-downtown',
  rankings: 'zone-downtown',
  quality: 'zone-vinewood',
  about: 'zone-vinewood',
  overview: 'zone-sandy',
  glossary: 'zone-pier',
  notFound: 'zone-alley',
};

const PHONE_PX = 640;

/** The theme's dock under the chart that is wholly on screen, if one is: its room is kept
 * from the first paint, so a title, a line or the feed seated there covers no chart text. */
function openDock(): { node: HTMLElement; rect: DOMRect; lane: DOMRect } | null {
  const vh = window.innerHeight;
  const top = headerBottom();
  for (const node of document.querySelectorAll<HTMLElement>('.gta-dock')) {
    const rect = node.getBoundingClientRect();
    if (rect.width < 200 || rect.height < 60) continue;
    // A dock the visitor is using (a meter dragged, a photo tapped) keeps its own content.
    if (node.dataset.busy !== undefined) continue;
    if (rect.top < top - 0.5 || rect.bottom > vh + 0.5) continue;
    // The lane under the cards: the dock's bottom padding, kept empty for the HUD.
    const pad = Number.parseFloat(getComputedStyle(node).paddingBottom) || 0;
    const lane = new DOMRect(rect.left, rect.bottom - pad, rect.width, pad);
    return { node, rect, lane };
  }
  return null;
}

/** Seats a viewport entry at (x, y) by translation from the viewport's corner, so a later
 * move to a clearer spot is drawn as a transform and never shifts the page's layout. */
function seat(node: HTMLElement, x: number, y: number, left = true) {
  if (left) node.style.left = '0px';
  node.style.top = '0px';
  node.style.translate = `${Math.round(x)}px ${Math.round(y)}px`;
}

/** Puts the title, the line, the feed and the district name each on a clear spot of the
 * viewport: in the dock under the chart when it is on screen, else where no control, label,
 * marker, heading or hint is under them. */
/** The stock pinned point panel and, unless only that is asked, the chart tooltip. */
function tipRects(pinnedOnly = false): DOMRect[] {
  return [
    ...document.querySelectorAll<HTMLElement>(
      pinnedOnly
        ? ".inferencex-pinned-tooltip, [data-testid='point-details-panel']"
        : "[data-chart-tooltip], .inferencex-pinned-tooltip, [data-testid='point-details-panel']",
    ),
  ]
    .filter((node) => {
      const style = getComputedStyle(node);
      return style.visibility !== 'hidden' && Number(style.opacity) > 0.1;
    })
    .map((node) => node.getBoundingClientRect())
    .filter(
      (rect) =>
        rect.width > 4 && rect.height > 4 && rect.bottom > 0 && rect.top < window.innerHeight,
    );
}

/** The chart's captions, wanted meter and axis titles on screen: a title card keeps off them. */
function chartMarks(): DOMRect[] {
  return [
    ...document.querySelectorAll(
      '.gta-cast-tag:not([data-leaving]), .gta-cast-stars, .gta-cast-radar, svg[data-testid="d3-chart-svg"] :is(.x-axis-label, .y-axis-label)',
    ),
  ]
    .filter((node) => getComputedStyle(node).display !== 'none')
    .map((node) => node.getBoundingClientRect())
    .filter(
      (rect) =>
        rect.width > 1 && rect.height > 1 && rect.bottom > 0 && rect.top < window.innerHeight,
    );
}

/** The charts' own action rows (Chart / Table / Download) on screen. */
function actionRows(): DOMRect[] {
  return [...document.querySelectorAll("[data-slot='chart-actions']")]
    .map((node) => node.getBoundingClientRect())
    .filter(
      (rect) =>
        rect.width > 4 && rect.height > 4 && rect.bottom > 0 && rect.top < window.innerHeight,
    );
}

/**
 * The viewport Buzzard's height and the reach of its searchlight: clear of every chart action
 * row, with the light stopping short of the next row below it.
 */
function chopperLane(): { top: number; beam: number } {
  const vh = window.innerHeight;
  const rem = Number.parseFloat(getComputedStyle(document.documentElement).fontSize) || 16;
  const h = 8.5 * rem * 0.4;
  const rows = actionRows().toSorted((a, b) => a.top - b.top);
  const head = headerBottom();
  const clear = (y: number) => !rows.some((row) => row.bottom > y - 4 && row.top < y + h + 4);
  let top = Math.max(head + 4, vh * 0.18);
  for (const row of rows) if (!clear(top) && row.bottom > top - 4) top = row.bottom + 8;
  if (top + h > vh - 8 || !clear(top)) top = Math.max(0, head - h - 4);
  const from = top + h * 0.78;
  const next = rows.find((row) => row.top >= from);
  const beam = Math.max(0, Math.min(vh, next ? next.top - 4 : vh) - from);
  return { top, beam };
}

function overlapsAny(box: DOMRect, rects: DOMRect[]): boolean {
  return rects.some(
    (rect) =>
      rect.left < box.right &&
      rect.right > box.left &&
      rect.top < box.bottom &&
      rect.bottom > box.top,
  );
}

function placeHud(root: HTMLElement) {
  const vw = window.innerWidth;
  const rem = Number.parseFloat(getComputedStyle(document.documentElement).fontSize) || 16;
  const phone = vw < PHONE_PX;
  // What is shown of the stock tooltip or pinned panel counts as taken: no entry rests on it.
  const taken: DOMRect[] = tipRects(true);
  const tipCount = taken.length;
  for (const node of document.querySelectorAll<HTMLElement>('.gta-dock[data-hud]'))
    delete node.dataset.hud;
  const dock = openDock();
  // Room left in the dock, from its left edge: each seated entry takes a column of it.
  let dockFrom = dock ? dock.rect.left + (phone ? 0 : rem) : 0;
  const dockSeat = (node: HTMLElement, full: boolean): boolean => {
    if (!dock) return false;
    const w = node.offsetWidth;
    const h = node.offsetHeight;
    // Seated in the dock's own lane, under its cards: none of the dock's text is covered.
    const rect = dock.lane;
    if (w === 0 || h === 0 || h > rect.height + 0.5) return false;
    let x = full ? (phone ? 0 : (vw - w) / 2) : dockFrom;
    // A second entry takes the dock's right-hand end, when the two fit side by side.
    if (!full && taken.length > tipCount) x = rect.right - (phone ? 0 : rem) - w;
    if (!full && (x < dockFrom - 0.5 || x + w > rect.right + 0.5)) return false;
    const y = rect.top + Math.max(0, (rect.height - h) / 2);
    const box = new DOMRect(x, y, w, h);
    if (
      [...taken, ...chartMarks()].some(
        (other) =>
          other.left < box.right &&
          other.right > box.left &&
          other.top < box.bottom &&
          other.bottom > box.top,
      )
    )
      return false;
    seat(node, x, y);
    node.dataset.seat = 'dock';
    delete node.dataset.crowd;
    dock.node.dataset.hud = 'on';
    dockFrom = x + w + rem;
    taken.push(box);
    return true;
  };
  const put = (node: HTMLElement, xs: number[], from: ('top' | 'bottom')[]) => {
    const w = node.offsetWidth;
    const h = node.offsetHeight;
    if (w === 0 || h === 0) return;
    const spot = findLane({ w, h, xs, from, avoid: taken });
    seat(node, spot.x, spot.y);
    delete node.dataset.seat;
    crowd(node, spot.cost);
    taken.push(new DOMRect(spot.x, spot.y, w, h));
  };
  // The title: a band across the screen, seated in the dock, else on the first stretch of
  // the viewport with nothing under it that it must not cover.
  const card = root.querySelector<HTMLElement>('.gta-title-card');
  // Where this card already shows (x, y, and whether it spans the chart's column): a shown card
  // keeps its spot while that is as clear as any other, so it does not move under the reader.
  const held = card?.dataset.lane?.split(',').map(Number);
  const heldAt = held && held.length === 3 ? { x: held[0], y: held[1] } : undefined;
  const heldSpan = held?.[2] === 1;
  const heldCost = card?.dataset.laneCost ? Number(card.dataset.laneCost) : undefined;
  if (card) {
    card.style.removeProperty('left');
    card.style.removeProperty('right');
    delete card.dataset.span;
  }
  if (card && !dockSeat(card, true)) {
    // The dock's cards hold text the visitor reads: the band does not rest on them.
    const docks = [...document.querySelectorAll<HTMLElement>('.gta-dock')]
      .map((node) => node.getBoundingClientRect())
      .filter((rect) => rect.width > 0 && rect.bottom > 0 && rect.top < window.innerHeight);
    // Nor on the stock pinned point panel: its figures stay in view under a title.
    docks.push(...tipRects(true));
    // Least of all on the chart's captions, its wanted meter or its axis titles: on a phone,
    // where no band is clear, it rests on the plot itself rather than on one of those.
    const marks = chartMarks();
    // Nor on a chart's own Chart / Table / Download row: its buttons stay in sight.
    marks.push(...actionRows());
    // Nor on the five-star pursuit's cars on the plot: the getaway stays in sight to the end.
    // A car on its way off still counts until it has gone, so the card never moves onto it.
    for (const node of document.querySelectorAll('.gta-cast [data-pursuit]')) {
      const rect = node.getBoundingClientRect();
      if (rect.width > 0 && rect.bottom > 0 && rect.top < window.innerHeight) marks.push(rect);
    }
    // Nor on the stock unofficial-deployment notice, which stays readable.
    for (const node of document.querySelectorAll('[data-testid="unofficial-domain-notice"]')) {
      const rect = node.getBoundingClientRect();
      if (rect.height > 0 && rect.bottom > 0 && rect.top < window.innerHeight) docks.push(rect);
    }
    let spot = findLane({
      w: card.offsetWidth,
      h: card.offsetHeight,
      xs: [0, 0],
      from: ['top', 'bottom'],
      avoid: docks,
      keep: marks,
      stay: heldAt && !heldSpan ? heldAt : undefined,
      stayCost: heldAt && !heldSpan ? heldCost : undefined,
    });
    let x = 0;
    let w = card.offsetWidth;
    // No clear band across the screen: across the chart's own column instead, the same size
    // type, so the legend and its switches beside the chart stay clear.
    const chart = [...document.querySelectorAll<SVGSVGElement>('svg[data-testid="d3-chart-svg"]')]
      .map((svg) => svg.getBoundingClientRect())
      .find((rect) => rect.width > 320 && rect.bottom > 0 && rect.top < window.innerHeight);
    // Right of the chart's own y-axis title, so the band never sits on it.
    const yTitle = document
      .querySelector('svg[data-testid="d3-chart-svg"] .y-axis-label')
      ?.getBoundingClientRect();
    const spanLeft = chart
      ? Math.max(chart.left, yTitle && yTitle.width > 1 ? yTitle.right + 4 : 0)
      : 0;
    const spanRight = chart && chart.right < vw - 4 * rem ? chart.right : vw;
    if ((spot.cost > 0 || heldSpan) && chart && !phone && (spanLeft > 0 || spanRight < vw)) {
      card.style.left = '0px';
      card.style.right = `${Math.round(vw - (spanRight - spanLeft))}px`;
      const narrow = findLane({
        w: spanRight - spanLeft,
        h: card.offsetHeight,
        xs: [spanLeft, spanLeft],
        from: ['top', 'bottom'],
        avoid: docks,
        keep: marks,
        stay: heldAt && heldSpan && heldAt.x === spanLeft ? heldAt : undefined,
        stayCost: heldAt && heldSpan && heldAt.x === spanLeft ? heldCost : undefined,
      });
      if (narrow.cost < spot.cost || (heldSpan && narrow.cost <= spot.cost)) {
        spot = narrow;
        x = spanLeft;
        w = spanRight - spanLeft;
        card.dataset.span = 'chart';
      } else {
        card.style.removeProperty('left');
        card.style.removeProperty('right');
      }
    }
    seat(card, x, spot.y, false);
    delete card.dataset.seat;
    card.dataset.lane = `${x},${spot.y},${card.dataset.span ? 1 : 0}`;
    card.dataset.laneCost = String(spot.cost);
    taken.push(new DOMRect(x, spot.y, w, card.offsetHeight));
  } else if (card) {
    delete card.dataset.lane;
    delete card.dataset.laneCost;
  }
  // The subtitled line: a letterbox bar across a phone, bottom centre elsewhere, as in the
  // games; in the dock when it is on screen.
  const scene = root.querySelector<HTMLElement>('.gta-cutscene');
  if (scene && !dockSeat(scene, phone)) {
    const x = phone ? 0 : (vw - scene.offsetWidth) / 2;
    const chart = document.querySelector('[data-testid="d3-chart-svg"]')?.getBoundingClientRect();
    const left = chart ? Math.max(rem, chart.left + 2 * rem) : x;
    const w = scene.offsetWidth;
    const h = scene.offsetHeight;
    const spot =
      w > 0 && h > 0
        ? findLane({
            w,
            h,
            xs: phone ? [x, x] : [x, x, left],
            from: phone ? ['bottom', 'top'] : ['bottom', 'top', 'top'],
            avoid: taken,
          })
        : null;
    if (spot && spot.cost === 0) {
      seat(scene, spot.x, spot.y);
      delete scene.dataset.bar;
    } else if (spot) {
      // No clear stretch on screen: the line still plays, as a solid subtitle bar at the
      // bottom of the screen on a desktop, covering what is under it for its few seconds, never text
      // printed over text.
      const low = window.innerHeight - h - (phone ? 0 : rem);
      // On a phone, and wherever the pinned point panel is at the bottom, under the header.
      const head = document.querySelector('header')?.getBoundingClientRect().bottom ?? 0;
      const high = Math.max(0, head) + (phone ? 0 : rem);
      const under = new DOMRect(x, low, w, h);
      seat(scene, x, phone || overlapsAny(under, tipRects(true)) ? high : low);
      scene.dataset.bar = '';
    }
    delete scene.dataset.seat;
    delete scene.dataset.crowd;
    if (spot) taken.push(scene.getBoundingClientRect());
  }
  // The notification feed: in the dock beside the line, else top left, as in the games, else
  // down the left side, then the right side. Two entries that do not fit one above the other
  // stand side by side, as a strip under the header, where that is clear.
  const feed = root.querySelector<HTMLElement>('.gta-feed');
  if (feed) {
    delete feed.dataset.flow;
    if (!dockSeat(feed, false)) {
      const ask = () => {
        const right = vw - rem - feed.offsetWidth;
        const strip: number[] = [];
        for (let x = rem; x < right; x += rem) strip.push(x);
        return findLane({
          w: feed.offsetWidth,
          h: feed.offsetHeight,
          xs: phone ? [rem, rem] : [rem, rem, right, right, ...strip],
          from: phone
            ? ['top', 'bottom']
            : ['top', 'bottom', 'top', 'bottom', ...strip.map(() => 'top' as const)],
          avoid: taken,
        });
      };
      let spot = ask();
      if (spot.cost > 0 && !phone && feed.children.length > 1) {
        feed.dataset.flow = 'row';
        const row = ask();
        if (row.cost < spot.cost) spot = row;
        else delete feed.dataset.flow;
      }
      seat(feed, spot.x, spot.y);
      delete feed.dataset.seat;
      crowd(feed, spot.cost);
      taken.push(new DOMRect(spot.x, spot.y, feed.offsetWidth, feed.offsetHeight));
    }
  }
  // The district name: bottom right where nothing is under it, else bottom left.
  const zone = root.querySelector<HTMLElement>('.gta-vp-zone');
  if (zone) {
    put(zone, [vw - 1.25 * rem - zone.offsetWidth, 1.25 * rem], ['bottom', 'bottom']);
  }
}

/** An entry with no clear spot on screen waits (faded, as under the tooltip) rather than
 * print over the page's text; it is placed again each check and shows once a spot clears. */
function crowd(node: HTMLElement, cost: number) {
  const box = node.getBoundingClientRect();
  if (cost > 0 && (laneBlocked(box) || overlapsAny(box, tipRects(true)))) node.dataset.crowd = '';
  else delete node.dataset.crowd;
}

/** Whether an entry seated in the dock has lost it: the page scrolled under it. */
function dockMoved(node: HTMLElement): boolean {
  if (node.dataset.seat !== 'dock') return false;
  const dock = openDock();
  if (!dock) return true;
  const box = node.getBoundingClientRect();
  return box.top < dock.rect.top - 1 || box.bottom > dock.rect.bottom + 1;
}

/**
 * Screen furniture of the site theme. The district plate (with its scene) sits in the banner's
 * bottom bar. Everything else is back in the viewport, where the games put it: the "Mission
 * passed!", "Wasted" and "Busted" titles across the middle of the screen, the notification
 * feed bottom left, the subtitled lines bottom centre, the district name bottom right on
 * arrival, the Buzzard crossing with its searchlight, the character-switch figure and the
 * theme-switch entrance. The viewport layer takes no pointer input, and a feed entry, a line
 * or the district name fades out while it would sit on the chart tooltip, on the legend or
 * within reach of the pointer.
 */
export function GtaSiteHud({
  strings,
  slot,
}: {
  strings: GtaStrings;
  /** The element in the banner's bottom bar the lane is drawn into; nothing shows without it. */
  slot: HTMLElement | null;
}) {
  const [feed, setFeed] = useState<FeedItem[]>([]);
  const [overlay, setOverlay] = useState<{
    id: number;
    kind: OverlayKind;
    sub?: string;
    respect?: string;
  } | null>(null);
  const [chopper, setChopper] = useState(0);
  const [chopperAt, setChopperAt] = useState<{ top: number; beam: number } | null>(null);
  const [scene, setScene] = useState<{ id: number; line: LineId; part: 0 | 1 } | null>(null);
  const [zone, setZone] = useState<{ id: number; name: string; zone: string } | null>(null);
  const [arrived, setArrived] = useState(0);
  const [entrance, setEntrance] = useState<{ id: number; kind: 'cj' | 'buzzard' } | null>(null);
  const [switched, setSwitched] = useState<{ id: number; who: string } | null>(null);
  const layer = useRef<HTMLDivElement>(null);
  const nextId = useRef(1);
  const feedTimers = useRef(new Map<number, number>());
  const [phone, setPhone] = useState(false);

  useEffect(() => {
    const query = window.matchMedia(`(max-width: ${PHONE_PX - 1}px)`);
    const update = () => setPhone(query.matches);
    update();
    query.addEventListener('change', update);
    const timers = feedTimers.current;
    return () => {
      query.removeEventListener('change', update);
      for (const timer of timers.values()) window.clearTimeout(timer);
      timers.clear();
    };
  }, []);

  useEffect(() => {
    const timers = new Set<number>();
    const later = (callback: () => void, ms: number) => {
      const id = window.setTimeout(() => {
        timers.delete(id);
        callback();
      }, ms);
      timers.add(id);
    };
    const off = onGtaEffect((effect) => {
      const id = nextId.current++;
      // With reduced motion nothing leaves on a timer: an entry stays until the next one
      // replaces it, so the page holds still between the visitor's own actions.
      const hold = prefersReducedMotion();
      if (effect.type === 'feed') {
        const item: FeedItem = {
          id,
          title: effect.title,
          body: effect.body,
          tone: effect.tone ?? 'info',
          art: effect.art,
        };
        if (hold) {
          setOverlay(null);
          setFeed([item]);
          return;
        }
        // Each entry's own time starts once it is on screen (see the feed clock below).
        setFeed((current) => [...current.slice(-(MAX_FEED - 1)), item]);
      } else if (effect.type === 'overlay') {
        // A title across the middle of the screen always leaves again, reduced motion or not.
        setOverlay({ id, kind: effect.kind, sub: effect.sub, respect: effect.respect });
        if (hold) setScene(null);
        later(() => setOverlay((current) => (current?.id === id ? null : current)), OVERLAY_MS);
      } else if (effect.type === 'scene') {
        setScene({ id, line: effect.line, part: 0 });
        if (effect.line === 'order') {
          later(
            () => setScene((current) => (current?.id === id ? { ...current, part: 1 } : current)),
            ORDER_REMIX_AT_MS,
          );
        }
        if (hold) {
          setOverlay(null);
          return;
        }
        later(
          () => setScene((current) => (current?.id === id ? null : current)),
          effect.line === 'order' ? ORDER_SCENE_MS : SCENE_MS,
        );
      } else if (effect.type === 'zone') {
        setZone({ id, name: effect.name, zone: effect.id ?? 'other' });
        setArrived(id);
        later(() => setArrived((current) => (current === id ? 0 : current)), ZONE_MS);
      } else if (effect.type === 'entrance') {
        if (hold) return;
        setEntrance({ id, kind: effect.kind });
        later(() => setEntrance((current) => (current?.id === id ? null : current)), ENTRANCE_MS);
      } else if (effect.type === 'switch') {
        if (hold) return;
        setSwitched({ id, who: effect.who });
        later(() => setSwitched((current) => (current?.id === id ? null : current)), SWITCH_MS);
      } else if (effect.type === 'chopper') {
        // With a chart's plot on screen the chart cast flies the crossing inside that plot.
        if (hold || crossingChart()) return;
        setChopperAt(chopperLane());
        setChopper(id);
        later(() => setChopper((current) => (current === id ? 0 : current)), CHOPPER_MS);
      }
    });
    return () => {
      off();
      for (const id of timers) window.clearTimeout(id);
    };
  }, []);

  // Step aside: an entry whose spot has been taken by a control, a legend, a chart or the pinned
  // point panel (the page scrolled, a menu opened) is moved to a clear one; one that would sit
  // on the passing chart tooltip waits under it, and one within about 50 px of the pointer fades. Checked four times a
  // second, never per frame.
  useEffect(() => {
    let pointer: { x: number; y: number } | null = null;
    let movedAt = 0;
    // An entry fades for a pointer that comes to it, not for one that was already resting
    // there when it came up (the button that played it, say).
    const seen = new WeakMap<HTMLElement, number>();
    const onMove = (event: PointerEvent) => {
      pointer = { x: event.clientX, y: event.clientY };
      movedAt = performance.now();
    };
    const check = () => {
      const root = layer.current;
      if (!root || document.hidden) return;
      const shown = [
        ...root.querySelectorAll<HTMLElement>(
          '.gta-feed, .gta-cutscene, .gta-vp-zone, .gta-title-card',
        ),
      ];
      if (shown.length === 0) return;
      if (
        shown.some(
          (node) =>
            dockMoved(node) ||
            (node.dataset.seat !== 'dock' &&
              node.dataset.bar === undefined &&
              laneBlocked(node.getBoundingClientRect())),
        )
      )
        placeHud(root);
      // An entry the pinned point panel has come over moves to a clear spot first (the panel
      // stays); one under the passing tooltip, or with no clear spot left, waits under it.
      const pinned = tipRects(true);
      if (
        shown.some(
          (node) =>
            node.dataset.crowd !== undefined || overlapsAny(node.getBoundingClientRect(), pinned),
        )
      )
        placeHud(root);
      const tips = tipRects();
      for (const node of shown) {
        const box = node.getBoundingClientRect();
        const covered = overlapsAny(box, tips);
        if (!seen.has(node)) seen.set(node, performance.now());
        const near =
          pointer !== null &&
          movedAt > (seen.get(node) ?? 0) &&
          pointer.x > box.left - 50 &&
          pointer.x < box.right + 50 &&
          pointer.y > box.top - 50 &&
          pointer.y < box.bottom + 50;
        const aside =
          covered || node.dataset.crowd !== undefined ? 'hidden' : near ? 'near' : undefined;
        if (aside) node.dataset.aside = aside;
        else delete node.dataset.aside;
      }
    };
    window.addEventListener('pointermove', onMove, { passive: true });
    const interval = window.setInterval(check, 250);
    return () => {
      window.removeEventListener('pointermove', onMove);
      window.clearInterval(interval);
    };
  }, []);

  const overlayText: Record<OverlayKind, { main: string; sub: string }> = {
    passed: { main: strings.overlay.passed, sub: strings.overlay.passedSub },
    busted: { main: strings.overlay.busted, sub: strings.overlay.bustedSub },
    wasted: { main: strings.overlay.wasted, sub: strings.overlay.wastedSub },
  };
  const line = scene ? { ...QUOTES[scene.line], ...strings.lines[scene.line] } : null;
  // One voice at a time: a title, else a line. The feed keeps its own corner.
  const busy = overlay ? 'title' : scene && line ? 'line' : feed.length > 0 ? 'feed' : 'idle';
  const sceneId = !overlay && scene ? scene.id : 0;
  // On a phone the line's letterbox bar and the feed share the strip under the header, so the
  // feed waits while a line is up and shows, for its full time, once the bar has gone.
  const held = phone && sceneId !== 0;
  const shown = held ? [] : feed;
  const newest = feed.at(-1)?.id;
  // Each change of the list of shown entries mounts them afresh, so an entry that stays never
  // slides within the stack when another arrives or leaves (it is drawn once at its new place);
  // only an entry not seen before plays its arrival.
  const seen = useRef({ key: '', gen: 0, ids: new Set<number>() });
  const listKey = shown.map((item) => item.id).join('.');
  if (seen.current.key !== listKey) seen.current.gen += 1;
  seen.current.key = listKey;
  const gen = seen.current.gen;
  const seenBefore = new Set(seen.current.ids);
  useEffect(() => {
    for (const item of shown) seen.current.ids.add(item.id);
  });
  useEffect(() => {
    const timers = feedTimers.current;
    if (held || prefersReducedMotion()) {
      for (const timer of timers.values()) window.clearTimeout(timer);
      timers.clear();
      return;
    }
    for (const [id, timer] of timers) {
      if (feed.some((entry) => entry.id === id)) continue;
      window.clearTimeout(timer);
      timers.delete(id);
    }
    for (const item of feed) {
      if (timers.has(item.id)) continue;
      timers.set(
        item.id,
        window.setTimeout(() => {
          timers.delete(item.id);
          setFeed((current) => current.filter((entry) => entry.id !== item.id));
        }, FEED_MS),
      );
    }
  }, [feed, held]);
  // Every entry takes its spot before it is painted: the line first, then the feed clear of
  // it, then the district name clear of both.
  const zoneId = zone && arrived === zone.id ? zone.id : 0;
  const overlayId = overlay?.id ?? 0;
  useLayoutEffect(() => {
    if (layer.current) placeHud(layer.current);
  }, [newest, shown.length, sceneId, zoneId, overlayId]);
  const buzzard = (
    <svg viewBox="0 0 120 48" width="100" height="40">
      <path className="gta-buzzard-rotor" d="M8 6h92" />
      <path d="M54 6v8" />
      <path
        className="gta-buzzard-body"
        d="M30 14h40c12 0 20 8 20 16 0 6-6 10-14 10H44c-10 0-18-6-18-14 0-6 2-12 4-12z"
      />
      <path className="gta-buzzard-body" d="M30 20 4 16v6l24 6z" />
      <path d="M2 10v18M40 44h44M48 40v4M76 40v4" />
      <path className="gta-buzzard-glass" d="M68 18c8 0 14 5 15 11H62V18z" />
    </svg>
  );

  if (!slot) return null;
  return (
    <>
      {createPortal(
        <div className="gta-site-hud no-export" data-testid="gta-site-hud" data-busy="idle">
          <div className="gta-lane">
            <div className="gta-lane-bar">
              {zone && (
                <p className="gta-zone" data-testid="gta-zone" data-zone={zone.zone} key={zone.id}>
                  {/* eslint-disable-next-line @next/next/no-img-element -- small local decorative art */}
                  <img
                    className="gta-zone-art"
                    src={`${ART_BASE}${ZONE_ART[zone.zone] ?? 'zone-map'}.webp`}
                    alt=""
                    width={110}
                    height={48}
                    decoding="async"
                  />
                  <span className="gta-zone-name">{zone.name}</span>
                </p>
              )}
            </div>
          </div>
        </div>,
        slot,
      )}
      {createPortal(
        <div
          className="gta-vp no-export"
          data-testid="gta-viewport-hud"
          data-busy={busy}
          data-overlay={overlay?.kind}
          ref={layer}
        >
          <div className="gta-vp-drain" aria-hidden="true" />
          {zone && arrived === zone.id && (
            <p className="gta-vp-zone" aria-hidden="true" key={zone.id}>
              {zone.name}
            </p>
          )}
          <div className="gta-vp-live" role="status" aria-live="polite">
            {overlay && (
              <div
                className="gta-title-card"
                data-testid="gta-title-card"
                data-kind={overlay.kind}
                key={overlay.id}
              >
                <p className="gta-title-card-main">{overlayText[overlay.kind].main}</p>
                {overlay.kind === 'passed' && (
                  <p className="gta-title-card-respect">
                    {overlay.respect
                      ? // The gain carries its own sign: "Respect +116.4% …", not "Respect + +116.4%".
                        `${strings.overlay.respect}${overlay.respect.replace(/^\+/, '')}`
                      : strings.overlay.respect}
                  </p>
                )}
                <p className="gta-title-card-sub">{overlay.sub ?? overlayText[overlay.kind].sub}</p>
              </div>
            )}
            {!overlay && scene && line && (
              <div
                className="gta-cutscene"
                data-testid="gta-cutscene"
                data-line={scene.line}
                data-art={line.art ? 'true' : 'false'}
                key={scene.id}
              >
                {line.art && (
                  // eslint-disable-next-line @next/next/no-img-element -- small local decorative art
                  <img
                    className="gta-cut-art"
                    src={`${ART_BASE}${line.art}.webp`}
                    alt=""
                    width={104}
                    height={78}
                    decoding="async"
                  />
                )}
                <div className="gta-cut-text">
                  {(scene.line !== 'order' || scene.part === 0) && (
                    <>
                      <p className="gta-cut-quote">
                        <span className="gta-cut-speaker">{line.speaker}</span>{' '}
                        <span lang="en">{line.quote}</span>
                      </p>
                      {line.gloss && <p className="gta-cut-gloss">{line.gloss}</p>}
                    </>
                  )}
                  {scene.line === 'order' && scene.part === 1 && (
                    <p className="gta-cut-quote">
                      <span className="gta-cut-speaker">{line.speaker}</span>
                    </p>
                  )}
                  {(scene.line !== 'order' || scene.part === 1) && (
                    <p className="gta-cut-remix">{line.remix}</p>
                  )}
                </div>
              </div>
            )}
            {shown.length > 0 && (
              <div className="gta-feed" data-at="lane">
                {shown.map((item) => (
                  <div
                    key={`${item.id}.${gen}`}
                    className="gta-feed-item"
                    data-stay={seenBefore.has(item.id) ? '' : undefined}
                    data-tone={item.tone}
                    data-art={item.art ? 'true' : undefined}
                  >
                    {item.art ? (
                      // eslint-disable-next-line @next/next/no-img-element -- small local decorative art
                      <img
                        className="gta-feed-face"
                        src={`${ART_BASE}${item.art}.webp`}
                        alt=""
                        width={36}
                        height={36}
                        decoding="async"
                      />
                    ) : (
                      <span className="gta-feed-icon" aria-hidden="true" />
                    )}
                    <p className="gta-feed-title">{item.title}</p>
                    <p className="gta-feed-body">{item.body}</p>
                  </div>
                ))}
              </div>
            )}
          </div>
          {chopper > 0 && (
            <div
              className="gta-buzzard"
              key={chopper}
              aria-hidden="true"
              style={
                chopperAt
                  ? ({
                      '--gta-vp-top': `${chopperAt.top.toFixed(0)}px`,
                      '--gta-vp-beam': `${chopperAt.beam.toFixed(0)}px`,
                    } as CSSProperties)
                  : undefined
              }
            >
              {buzzard}
            </div>
          )}
          {switched && (
            // eslint-disable-next-line @next/next/no-img-element -- small local decorative art
            <img
              className="gta-vp-switch"
              key={switched.id}
              src={`${ART_BASE}${switched.who}.webp`}
              alt=""
              width={280}
              height={360}
              decoding="async"
            />
          )}
          {entrance && (
            <div
              className="gta-entrance"
              data-testid="gta-entrance"
              data-kind={entrance.kind}
              key={entrance.id}
              aria-hidden="true"
            >
              {entrance.kind === 'cj' ? (
                // eslint-disable-next-line @next/next/no-img-element -- small local decorative art
                <img src={`${ART_BASE}cj-alley.webp`} alt="" width={960} height={428} />
              ) : (
                <>
                  <div className="gta-buzzard">{buzzard}</div>
                  <p className="gta-entrance-stars">
                    {Array.from({ length: 5 }, (_, index) => (
                      <i key={index} style={{ animationDelay: `${index * 180}ms` }} />
                    ))}
                  </p>
                </>
              )}
            </div>
          )}
        </div>,
        document.body,
      )}
    </>
  );
}
