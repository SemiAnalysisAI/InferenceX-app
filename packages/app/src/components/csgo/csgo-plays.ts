/**
 * Plays the chart's own state sets off: the knife round on a visit's first chart, the buy-round banner on a
 * legend entry, Rush B when only the series nearest site B are left, the wallbang through a line label, the
 * noscope on a zoomed pin, the door stuck on a pin repeated, ACE on the scoreboard, and the blinded reset. Each
 * one is drawn from the points plotted now, with sourced Valve art, inside the visible plot, and prints only
 * numbers recomputed from the chart. Nothing here takes the pointer.
 */
import { playClip } from './csgo-audio';
import { chipOf, econOf, fanCopy, readPrices, splitFront } from './csgo-fans';
import { svgEl } from './csgo-dom';
import { callName, calm, pushKill, say } from './csgo-feed';
import { figure, grow, keep, piece, SCENE_LIFE, statTrakOf, yUnit } from './csgo-extra';
import { ACE_ICONS, BUY_ROW, DRAGON_LORE, ICON } from './csgo-icons';
import {
  caption,
  clearMoments,
  displayName,
  gpuName,
  type PlateIcon,
  retire,
  stand,
} from './csgo-moments';
import {
  axisText,
  chartState,
  frontierRead,
  groupsOf,
  lowerBetter,
  num,
  plotBox,
  pointsOf,
  type Seat,
  shownBox,
  visibleLabels,
  zh,
} from './csgo-geo';
import { siteOf } from './csgo-setpieces';
import { readScore } from './csgo-store';

const DIR = '/decorative/csgo/';
const C4_ICON = `${DIR}c4-planted.svg`;
const DOOR = `${DIR}dust2-door.webp`;
const SVG_NS = 'http://www.w3.org/2000/svg';
const KNIFE_KEY = 'csgo-knife-round';

/** What the plays need from the cast: the chart that is drawn and the layer a play paints into. */
export interface Stage {
  svg: SVGSVGElement;
  layer: HTMLElement;
  host: HTMLElement;
}

let busyUntil = 0;
let rushKey = '';
let lastPin: { key: string; x: number; y: number; at: number } | null = null;
let ecoTimer = 0;
let ecoWait = 0;
let ecoFor = '';

/** True while a knife round or a Rush B is on the chart, so the next play waits its turn. */
export function playsBusy(): boolean {
  return Date.now() < busyUntil;
}

/** A play holds the chart: the knife round and Rush B for their length, the rest so a late plate does not wipe them. */
function hold(ms: number) {
  busyUntil = Math.max(busyUntil, Date.now() + ms);
  chartState.holdUntil = Math.max(chartState.holdUntil, busyUntil);
}

export function resetPlays() {
  busyUntil = 0;
  chartState.holdUntil = 0;
  rushKey = '';
  peakSeries = 0;
  siteMemory.clear();
  lastPin = null;
  ecoFor = '';
  window.clearTimeout(ecoTimer);
  window.clearTimeout(ecoWait);
}

/** A play's own marker: every non-plate piece carries it so the newest pin clears the old play. */
function mark(node: SVGElement, testid: string) {
  node.setAttribute('class', 'csgo-play no-export');
  node.setAttribute('aria-hidden', 'true');
  node.dataset.testid = testid;
}

/** Removes a set of nodes after `ms`, whatever has happened to them since. */
function drop(nodes: (Element | null | undefined)[], ms: number) {
  window.setTimeout(() => {
    for (const node of nodes) node?.remove();
  }, ms);
}

function yWords(svg: SVGSVGElement, seat: Seat): string | null {
  const value = seat.fake ? null : num(seat.datum?.y);
  if (value === null) return null;
  const unit = yUnit(svg);
  return `${figure(value)}${unit ? ` ${unit}` : ''}`;
}

const siteMemory = new Map<string, string>();
let peakSeries = 0;

function pointKey(seat: Seat): string {
  return `${seat.hw ?? seat.name}|${seat.datum?.conc ?? ''}|${seat.datum?.x ?? ''}`;
}

function legendName(label: HTMLLabelElement): string {
  const raw = (label.getAttribute('title') || label.textContent || '')
    .replaceAll("'", '')
    .replaceAll(/\s+/g, ' ')
    .trim();
  const match = /^(?<gpu>.*?)\s*\((?<stack>[^,)]*)/.exec(raw);
  return (match ? `${match.groups?.gpu ?? ''} ${match.groups?.stack ?? ''}`.trim() : raw) || raw;
}

/** The point halfway along a left-to-right line of points, by length, or null when there is none. */
function halfway(line: Seat[]): { x: number; y: number } | null {
  const first = line[0];
  if (!first) return null;
  if (line.length === 1) return { x: first.clientX, y: first.clientY };
  const parts: number[] = [];
  let total = 0;
  for (let i = 1; i < line.length; i += 1) {
    const d = Math.hypot(
      line[i]!.clientX - line[i - 1]!.clientX,
      line[i]!.clientY - line[i - 1]!.clientY,
    );
    parts.push(d);
    total += d;
  }
  let run = total / 2;
  for (const [i, d] of parts.entries()) {
    if (run <= d || i === parts.length - 1) {
      const t = d > 0 ? Math.min(1, run / d) : 0;
      const a = line[i]!;
      const b = line[i + 1]!;
      return {
        x: a.clientX + (b.clientX - a.clientX) * t,
        y: a.clientY + (b.clientY - a.clientY) * t,
      };
    }
    run -= d;
  }
  return { x: first.clientX, y: first.clientY };
}

/** One figure of a play, standing on a point with its feet there, leaning `lean` px to a side. */
const FIGURE_SIZE = { w: 38, h: 76 };

/** The size of the lead character of a moment: tall enough to read on the plot at the desktop and phone widths. */
function hero(): { w: number; h: number } {
  return window.matchMedia('(max-width: 700px)').matches ? { w: 36, h: 72 } : { w: 50, h: 100 };
}

function operator(
  s: Stage,
  side: 'ct' | 't',
  at: { x: number; y: number },
  testid: string,
  size: { w: number; h: number } = FIGURE_SIZE,
  lean = 0,
): HTMLElement | null {
  const fig = stand(s.layer, s.host, side, at, `csgo-play ${testid}`);
  if (!fig) return null;
  fig.dataset.testid = testid;
  grow(s.host, fig, at, size, lean);
  keep(s.svg, s.host, fig);
  return fig;
}

/* ---------- knife round: the first chart of a visit ---------- */

/**
 * The two leading series meet at the middle of the frontier with knives. The side whose series holds more
 * of the frontier wins the round (the better best value breaks a tie); the plate says how many points each
 * held, counted from the points drawn now. Plays once per visit.
 */
let positionSince = 0;
const POSITION_READ_MS = 4000;

export function knifeRound(s: Stage, seats: Seat[]): boolean {
  try {
    if (sessionStorage.getItem(KNIFE_KEY)) return false;
  } catch {
    return false;
  }
  // The position call stays up for a few seconds before the knife line takes its place.
  if (document.querySelector('[data-testid="csgo-line"][data-line="position"]')) {
    positionSince ||= Date.now();
    if (Date.now() - positionSince < POSITION_READ_MS) return true;
  }
  const real = seats.filter((seat) => !seat.fake);
  const xLow = lowerBetter(axisText(s.svg, '.x-axis-label'));
  const yLow = lowerBetter(axisText(s.svg, '.y-axis-label'));
  const { front } = splitFront(real, xLow, yLow);
  if (front.length === 0) return false;
  const held = new Map<string, number>();
  for (const dot of front)
    held.set(statTrakOf(dot.seat), (held.get(statTrakOf(dot.seat)) ?? 0) + 1);
  const best = new Map<string, Seat>();
  for (const seat of real) {
    const y = num(seat.datum?.y);
    if (y === null) continue;
    const id = statTrakOf(seat);
    const now = best.get(id);
    const then = now ? num(now.datum?.y) : null;
    if (!now || then === null || (yLow ? y < then : y > then)) best.set(id, seat);
  }
  const order = [...best.entries()].toSorted((a, b) => {
    const ya = num(a[1].datum?.y) ?? 0;
    const yb = num(b[1].datum?.y) ?? 0;
    return yLow ? ya - yb : yb - ya;
  });
  if (order.length < 2) return false;
  const swapped = readScore().swapped;
  const sides = swapped ? [order[1]!, order[0]!] : [order[0]!, order[1]!];
  const [ctId, ctSeat] = sides[0]!;
  const [tId, tSeat] = sides[1]!;
  const ctHeld = held.get(ctId) ?? 0;
  const tHeld = held.get(tId) ?? 0;
  const ctWins = ctHeld > tHeld || (ctHeld === tHeld && sides[0] === order[0]);
  const win = ctWins ? ctSeat : tSeat;
  const wonHeld = ctWins ? ctHeld : tHeld;
  const lostHeld = ctWins ? tHeld : ctHeld;
  const line = front.map((dot) => dot.seat).toSorted((a, b) => a.clientX - b.clientX);
  const mid = halfway(line);
  if (!mid) return false;
  try {
    sessionStorage.setItem(KNIFE_KEY, '1');
  } catch {
    // A visit that cannot remember simply plays the round once per page.
  }
  clearMoments(s.layer);
  hold(SCENE_LIFE + 1200);
  const ct = operator(s, 'ct', mid, 'csgo-knife-ct', { w: 38, h: 76 }, -30);
  const tee = operator(s, 't', mid, 'csgo-knife-t', { w: 38, h: 76 }, 30);
  if (ct) ct.dataset.winner = ctWins ? '1' : '0';
  if (tee) tee.dataset.winner = ctWins ? '0' : '1';
  const k = ICON.knife;
  const crossed: HTMLElement[] = [];
  for (const flip of [false, true]) {
    const blade = piece(
      s.layer,
      s.host,
      s.svg,
      k.src,
      'csgo-knife',
      { x: mid.x - k.w / 2, y: mid.y - 38 - k.h / 2 },
      { w: k.w, h: k.h },
    );
    blade.classList.add('csgo-play', 'csgo-knife-blade');
    blade.dataset.flip = flip ? '1' : '0';
    crossed.push(blade);
  }
  const tied = ctHeld === tHeld;
  const name = displayName(win);
  const gpu = gpuName(win);
  const made = [ct, tee, ...crossed];
  window.setTimeout(() => {
    if (!crossed[0]?.isConnected) return;
    playClip('knife');
    say('knife');
    const tag = caption(
      s.layer,
      s.host,
      s.svg,
      mid,
      tied
        ? zh()
          ? [
              `刀战回合 · 前沿点 ${wonHeld} 对 ${lostHeld} 平 · ${name} 最优值领先`,
              `刀战回合 · ${wonHeld} 对 ${lostHeld} 平 · ${gpu} 最优值领先`,
              `刀战回合 · ${wonHeld} 对 ${lostHeld} 平`,
            ]
          : [
              `KNIFE ROUND · tied ${wonHeld} vs ${lostHeld} frontier points · ${name} has the best value`,
              `KNIFE ROUND · tied ${wonHeld} vs ${lostHeld} · ${gpu} best value`,
              `KNIFE ROUND · tied ${wonHeld} vs ${lostHeld}`,
            ]
        : zh()
          ? [
              `刀战回合 · ${name} 获胜 · 前沿点 ${wonHeld} 对 ${lostHeld}`,
              `刀战回合 · ${gpu} 获胜 · ${wonHeld} 对 ${lostHeld}`,
              `刀战回合 · ${gpu} 获胜`,
            ]
          : [
              `KNIFE ROUND · ${name} wins · ${wonHeld} vs ${lostHeld} frontier points`,
              `KNIFE ROUND · ${gpu} wins · ${wonHeld} vs ${lostHeld}`,
              `KNIFE ROUND · ${gpu} wins`,
            ],
      'csgo-knife-tag csgo-wrap',
      false,
      [ICON.knife],
    );
    tag.dataset.testid = 'csgo-knife-tag';
    tag.dataset.winner = ctWins ? 'ct' : 't';
    tag.dataset.held = String(wonHeld);
    tag.dataset.against = String(lostHeld);
    pushKill(
      zh()
        ? `${callName(win.name)} [刀战] 前沿点 ${wonHeld} 对 ${lostHeld}`
        : `${callName(win.name)} [KNIFE] ${wonHeld} vs ${lostHeld} frontier points`,
    );
    drop([tag, ...made], SCENE_LIFE);
  }, 900);
  return true;
}

/* ---------- buy-round banner on a legend entry ---------- */

/** The banner for a legend entry: the tier its $/chip/hr price puts it in, with the buy menu's icons. */
function ecoBanner(s: Stage, label: HTMLLabelElement) {
  const chip = chipOf(label.htmlFor);
  const econ = econOf(chip, readPrices());
  if (!econ) return;
  const phone = window.matchMedia('(max-width: 700px)').matches;
  const area = shownBox(s.svg);
  if (!area) return;
  clearMoments(s.layer);
  const words = fanCopy();
  const price = econ.short.split(' ')[0] ?? '';
  const perChip = zh() ? '/芯片' : '/chip';
  const perHour = perChip + words.hour;
  const name = legendName(label);
  const gpu = name.split(' ').slice(0, 2).join(' ');
  const tier = econ.name;
  const row = BUY_ROW.map((entry) => ({
    ...entry.icon,
    dim: entry.tier !== econ.tier,
  })).filter((icon) => !phone || !icon.dim);
  // The cheapest and dearest runs carry their own price on their props; the banner prints the price only
  // for a run that holds neither prop, so each price shows once.
  const owned = ecoProps(s, perHour).has(chip);
  const tag = caption(
    s.layer,
    s.host,
    s.svg,
    // On a phone the legend sits below the plot, so the banner takes the plot's lower edge, which is the part in view.
    {
      x: (area.left + area.right) / 2,
      y: phone ? Math.min(area.bottom, window.innerHeight) - 22 : area.top + 14,
    },
    owned
      ? [`${tier} · ${name}`, `${tier} · ${gpu}`, tier]
      : [
          `${tier} · ${name} · ${price}${perHour}`,
          `${tier} · ${gpu} · ${price}${perHour}`,
          `${tier} · ${price}${perHour}`,
        ],
    'csgo-eco-banner csgo-wrap',
    true,
    row,
  );
  tag.dataset.testid = 'csgo-eco-banner';
  tag.dataset.tier = econ.tier;
  tag.dataset.chip = chip;
  tag.dataset.price = String(econ.price);
  pushKill(words.buy(callName(name), tier, econ.weapon, `${price}${words.hour}`));
  playClip('buy');
  window.clearTimeout(ecoTimer);
  ecoTimer = window.setTimeout(() => clearEco(s.layer), 9000);
}

function clearEco(layer: HTMLElement) {
  for (const node of layer.querySelectorAll<HTMLElement>('.csgo-eco-banner, .csgo-eco-prop')) {
    if (node.classList.contains('csgo-eco-banner')) retire(node);
    else node.remove();
  }
}

/**
 * The cheapest run holds the pistol and the dearest run the AWP: each prop stands on its series' best
 * point and carries that chip's own $/chip/hr, as the cost table prints it.
 */
function ecoProps(s: Stage, perHour: string): Set<string> {
  const owners = new Set<string>();
  const prices = readPrices();
  const seen = new Map<string, { seat: Seat; price: number; text: string }>();
  const yLow = lowerBetter(axisText(s.svg, '.y-axis-label'));
  for (const seat of pointsOf(s.svg, true)) {
    if (seat.fake) continue;
    const chip = chipOf(seat.datum?.hw as string | undefined) || chipOf(seat.hw);
    const econ = econOf(chip, prices);
    const y = num(seat.datum?.y);
    if (!econ || y === null) continue;
    const had = seen.get(chip);
    const hadY = had ? num(had.seat.datum?.y) : null;
    if (!had || hadY === null || (yLow ? y < hadY : y > hadY))
      seen.set(chip, { seat, price: econ.price, text: econ.short.split(' ')[0] ?? '' });
  }
  const list = [...seen.values()].toSorted((a, b) => a.price - b.price);
  const cheap = list[0];
  const dear = list.at(-1);
  if (!cheap || !dear) return owners;
  const phone = window.matchMedia('(max-width: 700px)').matches;
  const h = phone ? 30 : 44;
  const picks: [typeof cheap, PlateIcon, string][] = [[cheap, ICON.usp, 'cheap']];
  if (dear !== cheap) picks.push([dear, ICON.awp, 'dear']);
  for (const [pick, icon, kind] of picks) {
    const w = Math.round((icon.w / icon.h) * h);
    const prop = piece(
      s.layer,
      s.host,
      s.svg,
      icon.src,
      `csgo-eco-${kind}`,
      { x: pick.seat.clientX - w / 2, y: pick.seat.clientY - h - 30 },
      { w, h: h + 20 },
    );
    prop.style.setProperty('--prop-h', `${h}px`);
    prop.classList.add('csgo-play', 'csgo-eco-prop');
    prop.dataset.price = pick.text;
    prop.dataset.chip = chipOf(pick.seat.datum?.hw as string | undefined) || chipOf(pick.seat.hw);
    const price = document.createElement('b');
    price.className = 'csgo-prop-price';
    price.textContent = `${pick.text}${perHour}`;
    prop.append(price);
    owners.add(prop.dataset.chip);
    // The price hangs wider than the prop: the pair stays inside the plot, clear of the tick labels.
    const plot = plotBox(s.svg);
    if (plot) {
      const a = prop.getBoundingClientRect();
      const b = price.getBoundingClientRect();
      const lo = Math.min(a.left, b.left);
      const hi = Math.max(a.right, b.right);
      const shift =
        lo < plot.left + 2 ? plot.left + 2 - lo : hi > plot.right - 2 ? plot.right - 2 - hi : 0;
      if (shift !== 0)
        prop.style.left = `${Number.parseFloat(prop.style.left) + Math.round(shift)}px`;
    }
  }
  return owners;
}

/**
 * Hovering (or focusing, or tapping) a legend entry shows the entry's buy round. The plate leaves a moment
 * after the pointer does.
 */
export function mountPlays(stageOf: () => Stage | null): () => void {
  let touched = false;
  /** Where the last legend over-event was handled, and whether the pointer has moved or pressed since. */
  let seenAt = { x: Number.NaN, y: Number.NaN, label: '' };
  let moved = true;
  const move = (event: Event) => {
    const at = event as PointerEvent;
    if (Math.round(at.clientX) !== seenAt.x || Math.round(at.clientY) !== seenAt.y) moved = true;
  };
  const press = () => {
    moved = true;
  };
  const show = (htmlFor: string, finger: boolean) => {
    const s = stageOf();
    if (!s) return;
    // A named play holds the chart: the buy plate waits its turn, so it never cancels the play it came in on.
    const wait = busyUntil - Date.now();
    if (wait > 0) {
      window.clearTimeout(ecoWait);
      ecoWait = window.setTimeout(() => show(htmlFor, finger), wait + 80);
      return;
    }
    const label = [
      ...document.querySelectorAll<HTMLLabelElement>('[data-testid="chart-legend"] label[for]'),
    ].find((node) => node.htmlFor === htmlFor);
    if (!label) return;
    ecoFor = htmlFor;
    ecoBanner(s, label);
    if (finger) {
      window.clearTimeout(ecoTimer);
      ecoTimer = window.setTimeout(() => {
        clearEco(s.layer);
        ecoFor = '';
      }, 4200);
    }
  };
  const enter = (event: Event) => {
    const target = event.target;
    if (!(target instanceof Element)) return;
    const label = target.closest('[data-testid="chart-legend"] label[for]');
    if (!(label instanceof HTMLLabelElement)) return;
    const at = event as PointerEvent;
    const x = Math.round(at.clientX ?? 0);
    const y = Math.round(at.clientY ?? 0);
    // A legend that moves under a resting pointer makes the browser report a new entry with no pointer move:
    // that is the layout moving, not the player, and it asks for no new buy plate.
    if (at.pointerType === 'mouse' && !moved && x === seenAt.x && y === seenAt.y) return;
    moved = false;
    seenAt = { x, y, label: label.htmlFor };
    if (ecoFor === label.htmlFor && document.querySelector('.csgo-eco-banner')) return;
    window.clearTimeout(ecoWait);
    // A finger is down for a moment only: its tap shows the banner at once and the banner stays a few seconds.
    const finger = at.pointerType === 'touch';
    touched = finger;
    ecoWait = window.setTimeout(() => show(label.htmlFor, finger), finger ? 0 : 120);
  };
  const leave = (event: Event) => {
    const target = event.target;
    if (!(target instanceof Element) || !target.closest('[data-testid="chart-legend"] label[for]'))
      return;
    // The finger lifting is the end of a tap, not a pointer moving away: the tap's banner keeps its own time.
    if (touched && (event as PointerEvent).pointerType === 'touch') return;
    window.clearTimeout(ecoWait);
    window.clearTimeout(ecoTimer);
    ecoTimer = window.setTimeout(() => {
      const layer = stageOf()?.layer;
      if (layer) clearEco(layer);
      ecoFor = '';
    }, 1500);
  };
  document.addEventListener('pointerover', enter, true);
  document.addEventListener('pointermove', move, true);
  document.addEventListener('pointerdown', press, true);
  document.addEventListener('focusin', enter, true);
  document.addEventListener('pointerout', leave, true);
  document.addEventListener('focusout', leave, true);
  return () => {
    document.removeEventListener('pointerover', enter, true);
    document.removeEventListener('pointermove', move, true);
    document.removeEventListener('pointerdown', press, true);
    document.removeEventListener('focusin', enter, true);
    document.removeEventListener('pointerout', leave, true);
    document.removeEventListener('focusout', leave, true);
    resetPlays();
  };
}

/* ---------- Rush B ---------- */

const MIN_RUSH_SERIES = 3;

/**
 * The fullest view seen so far is the map the sites are read from: hiding series rescales the axes, so
 * a quarter is judged from the points as they sat when every series now hidden was still drawn. It is
 * kept on every tick, planted bomb or not, so a pin followed by hiding series still finds the full view.
 */
export function rememberFullView(s: Stage, real: Seat[], groups = groupsOf(real)) {
  // A zoomed window is not the map: its points sit where the zoom put them.
  if (((s.svg as SVGSVGElement & { __zoom?: { k?: number } }).__zoom?.k ?? 1) > 1.1) return;
  if (groups.size >= peakSeries) {
    peakSeries = groups.size;
    siteMemory.clear();
    for (const seat of real)
      siteMemory.set(pointKey(seat), siteOf(s.svg, seat.clientX, seat.clientY));
  }
}

/**
 * Every series but those nearest site B is hidden: the T squad runs the visible line to B. A series is
 * nearest B when the middle of its points sits in B's quarter of the plot; the plate counts the points
 * drawn in that quarter now.
 */
export function rushB(s: Stage, seats: Seat[]): boolean {
  const real = seats.filter((seat) => !seat.fake);
  if (real.length === 0) {
    rushKey = '';
    return false;
  }
  // The series that are shown are read from every point, the window or not: a zoom hides no series.
  const every = pointsOf(s.svg, false, true).filter((seat) => !seat.fake);
  const groups = groupsOf(every.length > 0 ? every : real);
  rememberFullView(s, real, groups);
  // Two series or fewer is the clutch badge's call; the squad runs when a few series are left, all near B.
  if (groups.size >= peakSeries || groups.size < MIN_RUSH_SERIES) {
    rushKey = '';
    return false;
  }
  for (const list of groups.values()) {
    const inB = list.filter((seat) => siteMemory.get(pointKey(seat)) === 'B').length;
    if (inB * 2 < list.length) {
      rushKey = '';
      return false;
    }
  }
  const key = `${[...groups.keys()].toSorted().join('|')}|${peakSeries}`;
  if (key === rushKey) return false;
  rushKey = key;
  const atB = real.filter((seat) => siteMemory.get(pointKey(seat)) === 'B');
  if (atB.length === 0) return false;
  // The squad runs from the far end of the visible line, toward the corner B sits in.
  const area = shownBox(s.svg);
  if (!area) return false;
  const aimX = atB.reduce((sum, seat) => sum + seat.clientX, 0) / atB.length;
  const aimY = atB.reduce((sum, seat) => sum + seat.clientY, 0) / atB.length;
  const way = real
    .toSorted(
      (a, b) =>
        Math.hypot(b.clientX - aimX, b.clientY - aimY) -
        Math.hypot(a.clientX - aimX, a.clientY - aimY),
    )
    .map((seat) => ({ x: seat.clientX, y: seat.clientY }));
  if (way.length === 1)
    way.unshift({ x: (area.left + area.right) / 2, y: (area.top + area.bottom) / 2 });
  const goal = way.at(-1)!;
  clearMoments(s.layer);
  hold(SCENE_LIFE + 1000);
  const box = s.host.getBoundingClientRect();
  const runners: HTMLElement[] = [];
  const length = way.reduce(
    (sum, p, i) => (i === 0 ? 0 : sum + Math.hypot(p.x - way[i - 1]!.x, p.y - way[i - 1]!.y)),
    0,
  );
  const duration = Math.max(1100, Math.min(2600, (length / 240) * 1000));
  for (let i = 0; i < 3; i += 1) {
    const start = way[0]!;
    const fig = operator(s, 't', start, 'csgo-rush-t', { w: 34, h: 68 }, (i - 1) * 22);
    if (!fig) continue;
    fig.classList.add('csgo-rush-runner');
    fig.dataset.index = String(i);
    runners.push(fig);
    if (calm()) {
      grow(s.host, fig, goal, { w: 34, h: 68 }, (i - 1) * 22);
      keep(s.svg, s.host, fig);
      continue;
    }
    const left0 = Number.parseFloat(fig.style.left);
    const top0 = Number.parseFloat(fig.style.top);
    const frames: Keyframe[] = way.map((p, index) => {
      let along = 0;
      for (let j = 1; j <= index; j += 1)
        along += Math.hypot(way[j]!.x - way[j - 1]!.x, way[j]!.y - way[j - 1]!.y);
      return {
        offset: length > 0 ? along / length : index / Math.max(1, way.length - 1),
        transform: `translate(${Math.round(p.x - start.x)}px, ${Math.round(p.y - start.y)}px)`,
      };
    });
    fig.style.left = `${left0}px`;
    fig.style.top = `${top0}px`;
    const end = frames.at(-1)!;
    fig.style.transform = String(end.transform);
    fig.animate(frames, { duration, delay: i * 200, fill: 'backwards', easing: 'linear' });
  }
  const c4 = piece(
    s.layer,
    s.host,
    s.svg,
    C4_ICON,
    'csgo-rush-c4',
    { x: goal.x + 14, y: goal.y - 40 },
    { w: 32, h: 32 },
  );
  c4.classList.add('csgo-play');
  void box;
  window.setTimeout(() => {
    if (!c4.isConnected) return;
    // The plate prints the points drawn now, the number a count of the chart gives.
    const drawn = pointsOf(s.svg).filter((seat) => !seat.fake).length;
    const count = drawn > 0 ? drawn : atB.length;
    const tag = caption(
      s.layer,
      s.host,
      s.svg,
      goal,
      zh()
        ? [
            `冲 B · 画面 ${count} 个点 · 冲 B，别停`,
            `冲 B · ${count} 个点 · 别停`,
            `冲 B · ${count} 个点`,
          ]
        : [
            `RUSH B · ${count} ${count === 1 ? 'point' : 'points'} drawn · Rush B, don't stop`,
            `RUSH B · ${count} drawn · don't stop`,
            `RUSH B · ${count} drawn`,
          ],
      'csgo-rush-tag csgo-wrap',
    );
    tag.dataset.testid = 'csgo-rush-tag';
    tag.dataset.count = String(count);
    pushKill(
      zh()
        ? `T [冲 B] 画面 ${count} 个点`
        : `T [RUSH B] ${count} ${count === 1 ? 'point' : 'points'} drawn`,
    );
    drop([tag], SCENE_LIFE);
  }, duration + 500);
  say('rush', 'vorush');
  drop([...runners, c4], SCENE_LIFE + duration + 600);
  return true;
}

/* ---------- plays on a pin ---------- */

export interface PinRead {
  seat: Seat;
  /** Where the CT stands now, the shooter of a wallbang. */
  shooter: { x: number; y: number } | null;
  zoom: number;
  /** Pins on this series so far. */
  pins: number;
}

/**
 * The pin's own play, one at most: a wallbang when the pinned point sits behind a line label, the door stuck
 * when the same point is pinned again, a noscope when the pin is made zoomed in.
 */
export function pinPlay(s: Stage, read: PinRead): boolean {
  const { seat } = read;
  const before = lastPin;
  // Plot-relative, so a page scroll between two taps does not make the same point look like another.
  const frame = s.svg.getBoundingClientRect();
  const now = {
    key: seat.key ?? '',
    x: seat.clientX - frame.left,
    y: seat.clientY - frame.top,
    at: Date.now(),
  };
  lastPin = now;
  if (seat.fake) return false;
  const behind = visibleLabels(s.svg).find(
    (r) =>
      seat.clientX >= r.left &&
      seat.clientX <= r.right &&
      seat.clientY >= r.top &&
      seat.clientY <= r.bottom,
  );
  if (behind) return wallbang(s, read, behind);
  const again =
    before !== null &&
    Date.now() - before.at < 15000 &&
    Math.hypot(before.x - now.x, before.y - now.y) < 4;
  if (again) return doorStuck(s, read);
  if (read.zoom > 1.1) return noscope(s, read);
  return false;
}

function wallbang(s: Stage, read: PinRead, label: DOMRect): boolean {
  const { seat } = read;
  const value = yWords(s.svg, seat);
  if (value === null) return false;
  clearMoments(s.layer);
  hold(SCENE_LIFE);
  const area = shownBox(s.svg);
  const from = read.shooter ?? {
    x: (area?.left ?? seat.clientX - 120) + 14,
    y: (area?.bottom ?? seat.clientY + 80) - 16,
  };
  const box = s.host.getBoundingClientRect();
  const cx = label.left + label.width / 2;
  const cy = label.top + label.height / 2;
  const wrap = document.createElementNS(SVG_NS, 'svg');
  mark(wrap, 'csgo-wallbang-tracer');
  wrap.classList.add('csgo-wallbang-tracer');
  wrap.setAttribute('width', String(Math.round(box.width)));
  wrap.setAttribute('height', String(Math.round(box.height)));
  const x1 = Math.round(from.x - box.left);
  const y1 = Math.round(from.y - box.top);
  const x2 = Math.round(seat.clientX - box.left);
  const y2 = Math.round(seat.clientY - box.top);
  wrap.replaceChildren(
    svgEl('line', { class: 'csgo-tracer', x1, y1, x2, y2 }),
    svgEl('circle', {
      class: 'csgo-hole',
      cx: Math.round(cx - box.left),
      cy: Math.round(cy - box.top),
      r: 6,
    }),
  );
  s.layer.append(wrap);
  const mark28 = ICON.wallbang;
  const icon = piece(
    s.layer,
    s.host,
    s.svg,
    mark28.src,
    'csgo-wallbang-icon',
    { x: cx - mark28.w / 2, y: cy - mark28.h / 2 },
    { w: mark28.w, h: mark28.h },
  );
  icon.classList.add('csgo-play');
  const name = displayName(seat);
  const gpu = gpuName(seat);
  const tag = caption(
    s.layer,
    s.host,
    s.svg,
    { x: seat.clientX, y: seat.clientY },
    zh()
      ? [`穿墙 · ${name} · ${value}`, `穿墙 · ${gpu} · ${value}`, `穿墙 · ${value}`]
      : [`WALLBANG · ${name} · ${value}`, `WALLBANG · ${gpu} · ${value}`, `WALLBANG · ${value}`],
    'csgo-wallbang-tag csgo-wrap',
    true,
    [ICON.wallbang],
  );
  tag.dataset.testid = 'csgo-wallbang-tag';
  tag.dataset.value = value;
  pushKill(
    zh()
      ? `CT [穿墙] ${callName(seat.name)} ${value}`
      : `CT [WALLBANG] ${callName(seat.name)} ${value}`,
    true,
  );
  playClip('wallbang');
  say('wallbang');
  drop([wrap, icon, tag], SCENE_LIFE);
  return true;
}

function noscope(s: Stage, read: PinRead): boolean {
  const { seat } = read;
  clearMoments(s.layer);
  hold(SCENE_LIFE);
  const at = { x: seat.clientX, y: seat.clientY };
  const size = hero();
  // The scope ring is not drawn for a noscope: the shooter stands beside the pinned point with the AWP at the hip.
  s.layer.dataset.moment = 'noscope';
  const ct = operator(s, 'ct', at, 'csgo-noscope-ct', size, -Math.round(size.w * 0.9));
  const gun = frontierRead(s.svg).outright ? DRAGON_LORE : ICON.awp;
  const gw = Math.max(Math.round(size.h * 1.1), Math.ceil((26 * gun.w) / gun.h));
  const gh = Math.round((gw * gun.h) / gun.w);
  const awp = piece(
    s.layer,
    s.host,
    s.svg,
    gun.src,
    'csgo-noscope-awp',
    {
      x: at.x - Math.round(size.w * 0.9) - Math.round(gw * 0.3),
      y: at.y - Math.round(size.h * 0.55),
    },
    { w: gw, h: gh },
  );
  awp.classList.add('csgo-play');
  const k = ICON.noscope;
  const kill = Math.round(size.h * 0.4);
  const killIcon = piece(
    s.layer,
    s.host,
    s.svg,
    k.src,
    'csgo-noscope-kill',
    { x: at.x - kill / 2, y: at.y - kill / 2 },
    { w: kill, h: kill },
  );
  killIcon.classList.add('csgo-play');
  const z = read.zoom.toFixed(1);
  const name = displayName(seat);
  const gpu = gpuName(seat);
  const tag = caption(
    s.layer,
    s.host,
    s.svg,
    at,
    zh()
      ? [`无镜 · ${name} · 缩放 ${z}x`, `无镜 · ${gpu} · ${z}x`, `无镜 · ${z}x`]
      : [`NOSCOPE · ${name} · zoom ${z}x`, `NOSCOPE · ${gpu} · ${z}x`, `NOSCOPE · ${z}x`],
    'csgo-noscope-tag csgo-wrap',
    true,
  );
  tag.dataset.testid = 'csgo-noscope-tag';
  tag.dataset.zoom = z;
  pushKill(
    zh()
      ? `CT [无镜] ${callName(seat.name)} 缩放 ${z}x`
      : `CT [NOSCOPE] ${callName(seat.name)} zoom ${z}x`,
    true,
  );
  playClip('awp');
  say('noscope');
  drop([tag, ct, awp, killIcon], SCENE_LIFE);
  window.setTimeout(() => {
    if (s.layer.dataset.moment === 'noscope' && !tag.isConnected) delete s.layer.dataset.moment;
  }, SCENE_LIFE + 50);
  return true;
}

function doorStuck(s: Stage, read: PinRead): boolean {
  const { seat } = read;
  clearMoments(s.layer);
  hold(SCENE_LIFE);
  const at = { x: seat.clientX, y: seat.clientY };
  const size = hero();
  // One element: the Dust II door panel with the CT stuck in it, his legs behind the wood.
  const wide = Math.max(64, Math.round(size.w * 1.5));
  const door = piece(
    s.layer,
    s.host,
    s.svg,
    DOOR,
    'csgo-door',
    { x: at.x - wide / 2, y: at.y - size.h },
    { w: wide, h: size.h },
  );
  door.classList.add('csgo-play', 'csgo-door', 'csgo-stuck');
  door.dataset.pinned = 'point';
  const panel = door.querySelector('img');
  if (panel) panel.className = 'csgo-door-panel';
  const source = s.layer.querySelector('[data-chart-cast="ct"] img');
  if (source instanceof HTMLImageElement && source.src) {
    const body = document.createElement('img');
    body.className = 'csgo-door-ct-img';
    body.src = source.src;
    body.alt = '';
    body.draggable = false;
    door.prepend(body);
    door.dataset.testid = 'csgo-door';
  }
  const name = displayName(seat);
  const n = read.pins;
  const tag = caption(
    s.layer,
    s.host,
    s.svg,
    at,
    zh()
      ? [
          `DUST II · 卡在门里 · ${name} 已标记 ${n} 次`,
          `DUST II · 卡在门里 · 标记 ${n} 次`,
          `DUST II · 卡在门里`,
        ]
      : [
          `DUST II · STUCK IN THE DOOR · ${name} pinned ${n} times`,
          `DUST II · STUCK IN THE DOOR · pinned ${n} times`,
          `DUST II · STUCK IN THE DOOR`,
        ],
    'csgo-door-tag csgo-wrap',
    true,
  );
  tag.dataset.testid = 'csgo-door-tag';
  tag.dataset.pins = String(n);
  pushKill(
    zh()
      ? `CT [卡门] ${callName(seat.name)} 第 ${n} 次标记`
      : `CT [STUCK] ${callName(seat.name)} pinned ${n} times`,
    true,
  );
  playClip('door');
  drop([door, tag], SCENE_LIFE);
  return true;
}

/* ---------- ACE on the scoreboard ---------- */

/** The series that holds five or more frontier points, with how many, or null. */
export function aceOf(
  seats: Seat[],
  svg: SVGSVGElement,
): { seat: Seat; held: number; line: Seat[] } | null {
  const real = seats.filter((seat) => !seat.fake);
  const { front } = splitFront(
    real,
    lowerBetter(axisText(svg, '.x-axis-label')),
    lowerBetter(axisText(svg, '.y-axis-label')),
  );
  const held = new Map<string, Seat[]>();
  for (const dot of front) {
    const id = statTrakOf(dot.seat);
    held.set(id, [...(held.get(id) ?? []), dot.seat]);
  }
  let top: Seat[] = [];
  for (const list of held.values()) if (list.length > top.length) top = list;
  if (top.length < 5) return null;
  const yLow = lowerBetter(axisText(svg, '.y-axis-label'));
  const lead = top.toSorted(
    (a, b) => ((num(a.datum?.y) ?? 0) - (num(b.datum?.y) ?? 0)) * (yLow ? 1 : -1),
  )[0]!;
  return {
    seat: lead,
    held: top.length,
    line: top.toSorted((a, b) => a.clientX - b.clientX),
  };
}

/** When the scoreboard opens on a series that holds five frontier points, the ACE plate is laid on its best point. */
export function aceMoment(s: Stage, seats: Seat[]): boolean {
  const ace = aceOf(seats, s.svg);
  if (!ace) return false;
  clearMoments(s.layer);
  hold(SCENE_LIFE);
  const at = { x: ace.seat.clientX, y: ace.seat.clientY };
  const size = hero();
  const ct = operator(s, 'ct', at, 'csgo-ace-ct', size, -Math.round(size.w * 0.8));
  // Five kill icons, each on its own frontier point of the series, in the kill feed's order.
  const phone = window.matchMedia('(max-width: 700px)').matches;
  const icons: HTMLElement[] = [];
  for (const [i, point] of ace.line.slice(0, ACE_ICONS.length).entries()) {
    const icon = ACE_ICONS[i]!;
    const edge = phone ? 28 : 40;
    const killPiece = piece(
      s.layer,
      s.host,
      s.svg,
      icon.src,
      'csgo-ace-kill',
      { x: point.clientX - edge / 2, y: point.clientY - edge - 6 },
      { w: edge, h: edge },
    );
    killPiece.classList.add('csgo-play', 'csgo-ace-kill');
    killPiece.dataset.icon = icon.id ?? '';
    icons.push(killPiece);
  }
  const name = displayName(ace.seat);
  const gpu = gpuName(ace.seat);
  const tag = caption(
    s.layer,
    s.host,
    s.svg,
    at,
    zh()
      ? [
          `ACE · ${name} 占 ${ace.held} 个前沿点`,
          `ACE · ${gpu} · ${ace.held} 个前沿点`,
          `ACE · ${ace.held}`,
        ]
      : [
          `ACE · ${name} holds ${ace.held} frontier points`,
          `ACE · ${gpu} · ${ace.held} frontier points`,
          `ACE · ${ace.held}`,
        ],
    'csgo-ace-tag csgo-wrap',
    true,
  );
  tag.dataset.testid = 'csgo-ace-tag';
  tag.dataset.held = String(ace.held);
  pushKill(
    zh()
      ? `${callName(ace.seat.name)} [ACE] 前沿 ${ace.held} 点`
      : `${callName(ace.seat.name)} [ACE] ${ace.held} frontier points`,
  );
  playClip('headshot');
  say('ace');
  drop([tag, ct, ...icons], SCENE_LIFE);
  return true;
}

/* ---------- blinded: the reset ---------- */

/**
 * One rule for "in view": a plotted point counts when its centre lies inside the plotting area, the axes' own
 * extent. The count before the reset and the count after it both use it, so a point on the plot edge is counted
 * the same way each time.
 */
function inPlotCount(svg: SVGSVGElement): number {
  const xAxis = svg.querySelector('.x-axis')?.getBoundingClientRect();
  const yAxis = svg.querySelector('.y-axis')?.getBoundingClientRect();
  if (!xAxis || !yAxis || xAxis.width < 20 || yAxis.height < 20) return 0;
  // The axes' own extent is the plot: a marker counts when its centre is inside it, edges included, with no slack.
  return pointsOf(svg, false, true).filter(
    (seat) =>
      !seat.fake &&
      seat.clientX >= xAxis.left &&
      seat.clientX <= xAxis.right &&
      seat.clientY >= yAxis.top &&
      seat.clientY <= yAxis.bottom,
  ).length;
}

/** The flash a reset throws blinds the view; once the chart is back the plate counts the points that returned. */
export function blindReset(stageOf: () => Stage | null) {
  const first = stageOf();
  // The plate prints the points that came back, so the count before the reset is kept.
  const before = first ? inPlotCount(first.svg) : 0;
  window.setTimeout(() => {
    const s = stageOf();
    if (!s) return;
    const after = inPlotCount(s.svg);
    const area = shownBox(s.svg);
    if (!area) return;
    const n = after - before;
    // Nothing was hidden, or nothing came back: the reset has no blind to show.
    if (n < 1) return;
    playClip('flashpop');
    clearMoments(s.layer);
    const at = { x: (area.left + area.right) / 2, y: (area.top + area.bottom) / 2 };
    const size = hero();
    const victim = operator(s, 't', { x: at.x, y: at.y + size.h / 2 }, 'csgo-blind-t', size, 0);
    victim?.classList.add('csgo-blinded');
    const tag = caption(
      s.layer,
      s.host,
      s.svg,
      at,
      zh()
        ? [`重置 · 致盲 · ${n} 个点回到视野`, `重置 · 致盲 · ${n} 个点`, `重置 · 致盲`]
        : [
            `RESET · BLINDED · ${n} ${n === 1 ? 'point' : 'points'} back in view`,
            `RESET · BLINDED · ${n} ${n === 1 ? 'point' : 'points'}`,
            `RESET · BLINDED`,
          ],
      'csgo-blind-tag csgo-wrap',
      false,
    );
    tag.dataset.testid = 'csgo-blind-tag';
    tag.dataset.count = String(n);
    tag.dataset.before = String(before);
    tag.dataset.after = String(after);
    pushKill(
      zh()
        ? `CT [致盲] 重置 · ${n} 个点`
        : `CT [BLINDED] reset · ${n} ${n === 1 ? 'point' : 'points'}`,
    );
    hold(3600);
    drop([tag, victim], 3600);
  }, 1100);
}
