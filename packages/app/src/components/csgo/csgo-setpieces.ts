/**
 * Set pieces that read the plotted points: bomb sites, the frontier kill-cam, the Tab scoreboard
 * and the AWP scope. All of them are pointer-transparent and live in the cast layer or in one
 * fixed panel. Nothing here writes into the chart itself.
 */
import { formatHoverValue } from '@/components/inference/utils/tooltipUtils';

import { type Kid, htmlEl, svgEl } from './csgo-dom';
import { playClip, playVoice } from './csgo-audio';
import { chipOf, econOf, readPrices } from './csgo-fans';
import { callName, calm, pushKill, say } from './csgo-feed';
import { ACE_ICONS, DRAGON_LORE_SRC, RANKS, rankFor, SKILL_CAPSULE_SRC } from './csgo-icons';
import { type Armor, armorBadge, armorLegend, armorOf } from './csgo-moments';
import {
  axisText,
  frontierRead,
  groupsOf,
  lowerBetter,
  num,
  plotBox,
  type Seat,
  zh,
} from './csgo-geo';
import { type Field, reserve, seatFor } from './csgo-seats';

export type Site = 'A' | 'B' | 'mid';

function html(node: Element | null): HTMLElement | null {
  return node instanceof HTMLElement ? node : null;
}

function mount(layer: HTMLElement, cls: string): HTMLElement {
  const found = html(layer.querySelector(`:scope > .${cls}`));
  if (found) return found;
  const node = document.createElement('div');
  node.className = cls;
  node.setAttribute('aria-hidden', 'true');
  layer.append(node);
  return node;
}

/* ---------- bomb sites ---------- */

interface SiteGeometry {
  left: number;
  right: number;
  top: number;
  bottom: number;
  bestRight: boolean;
  bestTop: boolean;
}

function geometry(svg: SVGSVGElement): SiteGeometry | null {
  const box = plotBox(svg);
  if (!box || box.right - box.left < 160 || box.bottom - box.top < 120) return null;
  return {
    ...box,
    bestRight: !lowerBetter(axisText(svg, '.x-axis-label')),
    bestTop: !lowerBetter(axisText(svg, '.y-axis-label')),
  };
}

/** A is the corner where both axes read best. B is the opposite corner. */
export function siteOf(svg: SVGSVGElement, clientX: number, clientY: number): Site {
  const geo = geometry(svg);
  if (!geo) return 'mid';
  const midX = (geo.left + geo.right) / 2;
  const midY = (geo.top + geo.bottom) / 2;
  const right = clientX > midX;
  const top = clientY < midY;
  if (right === geo.bestRight && top === geo.bestTop) return 'A';
  if (right !== geo.bestRight && top !== geo.bestTop) return 'B';
  return 'mid';
}

const chipSeat = new Map<string, { x: number; y: number }>();

export function placeSites(
  layer: HTMLElement,
  host: HTMLElement,
  svg: SVGSVGElement,
  seats: Seat[],
  planted: Site | null,
  field: Field,
) {
  void seats;
  const geo = geometry(svg);
  const holder = mount(layer, 'csgo-sites');
  if (!geo) {
    holder.replaceChildren();
    return;
  }
  const origin = host.getBoundingClientRect();
  const midX = (geo.left + geo.right) / 2;
  const midY = (geo.top + geo.bottom) / 2;
  const quarters: Record<'A' | 'B', { left: number; right: number; top: number; bottom: number }> =
    {
      A: {
        left: geo.bestRight ? midX : geo.left,
        right: geo.bestRight ? geo.right : midX,
        top: geo.bestTop ? geo.top : midY,
        bottom: geo.bestTop ? midY : geo.bottom,
      },
      B: {
        left: geo.bestRight ? geo.left : midX,
        right: geo.bestRight ? midX : geo.right,
        top: geo.bestTop ? midY : geo.top,
        bottom: geo.bestTop ? geo.bottom : midY,
      },
    };
  for (const site of ['A', 'B'] as const) {
    const q = quarters[site];
    let tint = html(holder.querySelector(`.csgo-site-tint[data-site="${site}"]`));
    let chip = html(holder.querySelector(`.csgo-site-chip[data-site="${site}"]`));
    if (!tint) {
      tint = document.createElement('i');
      tint.className = 'csgo-site-tint';
      tint.dataset.site = site;
      holder.append(tint);
    }
    if (!chip) {
      chip = document.createElement('b');
      chip.className = 'csgo-site-chip';
      chip.dataset.site = site;
      chip.textContent = site;
      holder.append(chip);
    }
    tint.style.transform = `translate(${Math.round(q.left - origin.left)}px, ${Math.round(q.top - origin.top)}px)`;
    tint.style.width = `${Math.round(q.right - q.left)}px`;
    tint.style.height = `${Math.round(q.bottom - q.top)}px`;
    const region = {
      left: q.left - origin.left + 4,
      top: q.top - origin.top + 4,
      right: q.right - origin.left - 34,
      bottom: q.bottom - origin.top - 34,
    };
    const want = {
      x: (q.left + q.right) / 2 - origin.left - 15,
      y: (q.top + q.bottom) / 2 - origin.top - 15,
    };
    const prev = chipSeat.get(site) ?? null;
    let spot = seatFor(field, 30, 30, want.x, want.y, { region, prev, stay: 400 });
    if (!spot.free)
      spot = seatFor(field, 30, 30, want.x, want.y, { inPlot: true, prev, stay: 400 });
    chipSeat.set(site, { x: spot.x, y: spot.y });
    reserve(field, { left: spot.x, top: spot.y, right: spot.x + 30, bottom: spot.y + 30 });
    chip.style.transform = `translate(${Math.round(spot.x)}px, ${Math.round(spot.y)}px)`;
    const live = planted === site ? '1' : '0';
    if (chip.dataset.planted !== live) chip.dataset.planted = live;
  }
}

/* ---------- frontier kill-cam ---------- */

let killcamUntil = 0;

export function playKillcam(
  layer: HTMLElement,
  host: HTMLElement,
  killer: Seat,
  victim: Seat,
  killerName: string,
  victimName: string,
  victimShown = true,
) {
  const origin = host.getBoundingClientRect();
  const svg = host.querySelector('[data-testid="d3-chart-svg"]');
  const plot = svg instanceof SVGSVGElement ? plotBox(svg) : null;
  // Both ends stay inside the plot. A victim that fell off the new scale is shown at the plot edge
  // it left through, so the skull is always on screen.
  const clampX = (x: number) =>
    plot ? Math.max(plot.left + 14, Math.min(plot.right - 14, x)) - origin.left : x - origin.left;
  const clampY = (y: number) =>
    plot ? Math.max(plot.top + 14, Math.min(plot.bottom - 14, y)) - origin.top : y - origin.top;
  const kx = clampX(killer.clientX);
  const ky = clampY(killer.clientY);
  const vx = clampX(victim.clientX);
  const vy = clampY(victim.clientY);
  void victimShown;
  layer.querySelector('.csgo-killcam')?.remove();
  const label = `${callName(killerName)} [AWP] ${callName(victimName)}`;
  const mx = Math.max(60, Math.min(origin.width - 60, (kx + vx) / 2));
  const my = Math.max(14, Math.min(origin.height - 14, (ky + vy) / 2 - 16));
  const cam = document.createElement('div');
  cam.className = 'csgo-killcam';
  cam.dataset.testid = 'csgo-killcam';
  cam.setAttribute('aria-hidden', 'true');
  const camSvg = svgEl(
    'svg',
    {
      width: Math.round(origin.width),
      height: Math.round(origin.height),
      viewBox: `0 0 ${Math.round(origin.width)} ${Math.round(origin.height)}`,
    },
    svgEl('line', {
      class: 'csgo-tracer',
      x1: Math.round(kx),
      y1: Math.round(ky),
      x2: Math.round(vx),
      y2: Math.round(vy),
    }),
    svgEl('circle', { class: 'csgo-muzzle', cx: Math.round(kx), cy: Math.round(ky), r: 9 }),
    svgEl(
      'g',
      {
        class: 'csgo-skull',
        transform: `translate(${Math.round(vx) - 11} ${Math.round(vy) - 12})`,
      },
      svgEl('path', {
        d: 'M11 1C5 1 1 5 1 10c0 3 1.4 5 3.4 6.4V21h13.2v-4.6C19.600 15 21 13 21 10c0-5-4-9-10-9z',
      }),
      svgEl('circle', { cx: '7.500', cy: 10, r: '2.600' }),
      svgEl('circle', { cx: '14.500', cy: 10, r: '2.600' }),
      svgEl('path', { d: 'M11 13l-1.400 3h2.800zM8 18v3M11 18v3M14 18v3' }),
    ),
  );
  cam.replaceChildren(
    camSvg,
    htmlEl(
      'span',
      {
        class: 'csgo-killcam-tag',
        style: `left:${Math.round(mx)}px;top:${Math.round(my)}px`,
      },
      label,
    ),
  );
  // One plate at a time: while a play's plate is up the kill is told in the radio log only.
  if (layer.querySelector('.csgo-moment-tag')) cam.hidden = true;
  else layer.append(cam);
  killcamUntil = Date.now() + (calm() ? 2400 : 3600);
  window.setTimeout(
    () => {
      if (Date.now() >= killcamUntil - 40) cam.remove();
    },
    calm() ? 2400 : 3600,
  );
  playVoice('awp');
  pushKill(label);
  window.setTimeout(() => say('nice', 'nice'), 900);
}

/* ---------- Tab scoreboard ---------- */

interface Row {
  name: string;
  color: string;
  best: number;
  kills: number;
  deaths: number;
  /** Dominated points within 10% of a frontier point on both axes. */
  assists: number;
  ping: number | null;
  armor: Armor | null;
  econ: Kid[];
  /** Skill group 1-18, from the share of the frontier this series holds. */
  rank: number;
}

function beats(a: number, b: number, low: boolean): boolean {
  return low ? a <= b : a >= b;
}

function strict(a: number, b: number, low: boolean): boolean {
  return low ? a < b : a > b;
}

function scoreRows(seats: Seat[], xLow: boolean, yLow: boolean): Row[] {
  const dots = seats
    .map((seat) => ({ seat, x: num(seat.datum?.x), y: num(seat.datum?.y) }))
    .filter((dot): dot is { seat: Seat; x: number; y: number } => dot.x !== null && dot.y !== null);
  const dominated = (dot: { x: number; y: number }) =>
    dots.some(
      (other) =>
        other !== dot &&
        beats(other.x, dot.x, xLow) &&
        beats(other.y, dot.y, yLow) &&
        (strict(other.x, dot.x, xLow) || strict(other.y, dot.y, yLow)),
    );
  const front = dots.filter((dot) => !dominated(dot));
  // A dominated point is an assist when a frontier point that beats it is within 10% of it on both axes.
  const near = (dot: { x: number; y: number }) =>
    front.some(
      (f) =>
        beats(f.x, dot.x, xLow) &&
        beats(f.y, dot.y, yLow) &&
        Math.abs(f.x - dot.x) <= Math.abs(f.x) * 0.1 &&
        Math.abs(f.y - dot.y) <= Math.abs(f.y) * 0.1,
    );
  const prices = readPrices();
  const groups = groupsOf(dots.map((dot) => dot.seat));
  const lookup = new Map(dots.map((dot) => [dot.seat, dot]));
  const rows: Row[] = [];
  for (const list of groups.values()) {
    let best: { x: number; y: number; seat: Seat } | null = null;
    let kills = 0;
    let deaths = 0;
    let assists = 0;
    for (const seat of list) {
      const dot = lookup.get(seat);
      if (!dot) continue;
      if (dominated(dot)) {
        deaths += 1;
        if (near(dot)) assists += 1;
      } else kills += 1;
      if (!best || (yLow ? dot.y < best.y : dot.y > best.y)) best = dot;
    }
    if (!best) continue;
    rows.push({
      name: callName(list[0]!.name),
      color: list[0]!.color,
      best: best.y,
      kills,
      deaths,
      assists,
      ping: num(best.seat.datum?.p99_ttft),
      armor: armorOf(best.seat),
      econ: buyCell(econOf(chipOf(list[0]!.hw ?? String(list[0]!.datum?.hw ?? '')), prices)),
      rank: 1,
    });
  }
  const frontTotal = rows.reduce((sum, row) => sum + row.kills, 0);
  for (const row of rows) row.rank = rankFor(row.kills, frontTotal);
  rows.sort((a, b) => (yLow ? a.best - b.best : b.best - a.best));
  return rows.slice(0, 10);
}

/** The series' skill group, cut from Valve's emblem sprite: one cell per group. */
function rankEmblem(rank: number, cn: boolean): HTMLElement {
  const name = RANKS[rank - 1]?.[cn ? 'zh' : 'en'] ?? '';
  return htmlEl('i', {
    class: 'csgo-skill',
    role: 'img',
    'data-rank': rank,
    style: `--rank:${rank - 1}`,
    'aria-label': name,
    title: name,
  });
}

/** The leader holds every frontier point: it carries the Dragon Lore. */
function dragonSkin(cn: boolean): HTMLElement {
  const label = cn ? '龙狙' : 'Dragon Lore';
  return htmlEl('img', {
    class: 'csgo-board-skin',
    'data-testid': 'csgo-board-skin',
    src: DRAGON_LORE_SRC,
    width: 64,
    height: 24,
    alt: label,
    title: label,
    draggable: 'false',
  });
}

/** The ACE row: five or more frontier points in one series, with the five kill-feed icons. */
function aceStrip(row: Row, cn: boolean): HTMLElement | null {
  if (row.kills < 5) return null;
  const icons = ACE_ICONS.map((icon) =>
    htmlEl('img', {
      src: icon.src,
      width: icon.w,
      height: icon.h,
      alt: '',
      draggable: 'false',
      'data-icon': icon.id ?? '',
    }),
  );
  return htmlEl(
    'span',
    {
      class: 'csgo-board-ace',
      role: 'cell',
      'data-testid': 'csgo-board-ace',
      'data-held': row.kills,
    },
    htmlEl('b', {}, 'ACE'),
    ...icons,
    htmlEl('small', {}, `${row.kills} ${cn ? '个前沿点' : 'frontier points'}`),
  );
}

/** The stock tooltip and point panel's own formatter, so a figure here reads as it does there. */
const compact = (value: number): string => formatHoverValue(value);

let boardTimer = 0;

export function boardOpen(): boolean {
  return document.querySelector('.csgo-board') !== null;
}

export function hideBoard() {
  window.clearTimeout(boardTimer);
  document.querySelector('.csgo-board')?.remove();
}

function buyCell(econ: ReturnType<typeof econOf>): Kid[] {
  return econ ? [htmlEl('b', {}, econ.name), htmlEl('small', {}, econ.short)] : ['-'];
}

function columnHeader(text: string, label?: string): HTMLElement {
  return htmlEl(
    'span',
    label ? { role: 'columnheader', 'aria-label': label } : { role: 'columnheader' },
    text,
  );
}

function cell(...kids: Kid[]): HTMLElement {
  return htmlEl('span', { role: 'cell' }, ...kids);
}

export function showBoard(svg: SVGSVGElement | null, seats: Seat[], autoHide: boolean) {
  hideBoard();
  const cn = zh();
  const yLabel = svg ? axisText(svg, '.y-axis-label') : '';
  const xLabel = svg ? axisText(svg, '.x-axis-label') : '';
  const rows = scoreRows(seats, lowerBetter(xLabel), lowerBetter(yLabel));
  const panel = document.createElement('div');
  panel.className = 'csgo-board';
  panel.dataset.testid = 'csgo-board';
  panel.setAttribute('role', 'region');
  panel.setAttribute('aria-label', cn ? '计分板' : 'Scoreboard');
  const capsuleText = cn ? `${rows.length} 个系列已定级` : `${rows.length} series ranked`;
  const head = htmlEl(
    'div',
    { class: 'csgo-board-head' },
    htmlEl('strong', {}, cn ? '计分板' : 'SCOREBOARD'),
    htmlEl('span', {}, yLabel || (cn ? '图表' : 'chart')),
    htmlEl(
      'span',
      { class: 'csgo-board-capsule', 'data-testid': 'csgo-board-capsule' },
      htmlEl('img', { src: SKILL_CAPSULE_SRC, width: 32, height: 26, alt: '', draggable: 'false' }),
      capsuleText,
    ),
  );
  const outright = svg !== null && rows.length > 1 && frontierRead(svg).outright;
  const cols = htmlEl(
    'div',
    { class: 'csgo-board-row csgo-board-cols', role: 'row' },
    columnHeader('#'),
    columnHeader(cn ? '系列' : 'SERIES'),
    columnHeader(cn ? '最佳' : 'BEST'),
    columnHeader('K', cn ? '前沿点' : 'frontier points'),
    columnHeader('D', cn ? '被支配点' : 'dominated points'),
    columnHeader('A', cn ? '接近前沿的点' : 'near-frontier points'),
    columnHeader(cn ? '延迟' : 'PING', cn ? 'p99 首 token 延迟' : 'p99 TTFT'),
    columnHeader(cn ? '买价' : 'BUY'),
  );
  const body =
    rows.length > 0
      ? rows.map((row, index) =>
          htmlEl(
            'div',
            { class: 'csgo-board-row', role: 'row', 'data-side': index % 2 === 0 ? 'ct' : 't' },
            cell(String(index + 1)),
            cell(
              rankEmblem(row.rank, cn),
              htmlEl('span', { class: 'csgo-board-name' }, `${row.name}${index === 0 ? ' ★' : ''}`),
              index === 0 && outright ? dragonSkin(cn) : null,
              armorBadge(row.armor),
            ),
            cell(compact(row.best)),
            cell(String(row.kills)),
            cell(String(row.deaths)),
            cell(String(row.assists)),
            cell(row.ping === null ? '-' : `${formatHoverValue(row.ping)}s`),
            cell(...row.econ),
            aceStrip(row, cn),
          ),
        )
      : [
          htmlEl(
            'div',
            { class: 'csgo-board-empty' },
            cn ? '没有可见的点。' : 'No points on the board.',
          ),
        ];
  const foot = htmlEl(
    'div',
    { class: 'csgo-board-foot' },
    `K ${cn ? '前沿点' : 'frontier points'} · D ${cn ? '被支配点' : 'dominated points'} · A ${cn ? '距前沿 10% 内的被支配点' : 'dominated points within 10% of the frontier'} · ${cn ? '延迟为 p99 TTFT' : 'ping is p99 TTFT'}`,
  );
  const armorFoot = htmlEl('div', { class: 'csgo-board-foot csgo-board-armor' }, armorLegend());
  panel.replaceChildren(
    head,
    htmlEl('div', { role: 'table', 'aria-label': cn ? '计分板' : 'Scoreboard' }, cols, ...body),
    foot,
    armorFoot,
  );
  document.body.append(panel);
  playClip('click');
  if (autoHide) boardTimer = window.setTimeout(hideBoard, 6500);
}

/* ---------- AWP scope ---------- */

let scoped = false;
let scopeBox = { left: 0, top: 0, width: 0, height: 0 };
let scopePlot = { left: 0, top: 0, right: 0, bottom: 0 };
/** Where the last pinch or wheel zoom was centred, in client pixels. Null until there was one. */
let focus: { x: number; y: number; at: number } | null = null;

export function scopeActive(): boolean {
  return scoped;
}

export function noteFocus(clientX: number, clientY: number) {
  focus = { x: clientX, y: clientY, at: Date.now() };
}

export function trackScope(clientX: number, clientY: number) {
  const node = document.querySelector('.csgo-scope');
  if (!(node instanceof HTMLElement)) return;
  // The reticle is 120 px wide: keep all of it inside the plotting area, clear of the axes.
  const half = node.dataset.level === '2' ? 80 : 62;
  const minX = Math.min(scopePlot.right - half, scopePlot.left + half);
  const maxX = Math.max(scopePlot.right - half, scopePlot.left + half);
  const minY = Math.min(scopePlot.bottom - half, scopePlot.top + half);
  const maxY = Math.max(scopePlot.bottom - half, scopePlot.top + half);
  const cx = Math.max(minX, Math.min(maxX, clientX));
  const cy = Math.max(minY, Math.min(maxY, clientY));
  const x = Math.max(0, Math.min(scopeBox.width, cx - scopeBox.left));
  const y = Math.max(0, Math.min(scopeBox.height, cy - scopeBox.top));
  node.style.setProperty('--sx', `${Math.round(x)}px`);
  node.style.setProperty('--sy', `${Math.round(y)}px`);
}

/**
 * Level 1 above 1.1x, level 2 above 2.2x, as the AWP scope. It stands on the zoom focus inside the
 * plot and goes away as soon as the scale is back at 1x. Leaving it fires the rifle.
 */
export function placeScope(
  layer: HTMLElement,
  host: HTMLElement,
  zoom: number,
  pointer: { x: number; y: number },
  svg?: SVGSVGElement,
) {
  const on = scoped ? zoom > 1.03 : zoom > 1.1;
  const found = html(layer.querySelector(':scope > .csgo-scope'));
  if (!on) {
    if (found) {
      found.remove();
      if (scoped) {
        scoped = false;
        playVoice('awp');
        pushKill(zh() ? 'AWP [开镜] 复位' : 'AWP [unscope] reset');
      }
    }
    return;
  }
  const box = host.getBoundingClientRect();
  scopeBox = { left: box.left, top: box.top, width: box.width, height: box.height };
  const plot = svg ? plotBox(svg) : null;
  scopePlot = plot ?? { left: box.left, right: box.right, top: box.top, bottom: box.bottom };
  const scope = found ?? mount(layer, 'csgo-scope');
  if (!found) {
    scope.dataset.testid = 'csgo-scope';
    scope.innerHTML =
      '<svg class="csgo-reticle" viewBox="-60 -60 120 120" width="120" height="120"><circle r="46"/><path d="M-60 0H-12M12 0H60M0 -60V-12M0 12V60"/><path class="csgo-dots" d="M-30 0h1M-20 0h1M20 0h1M30 0h1M0 -30v1M0 -20v1M0 20v1M0 30v1"/></svg><span class="csgo-scope-tag"></span>';
  }
  if (!scoped) {
    scoped = true;
    playClip('click');
    pushKill(zh() ? 'AWP [开镜]' : 'AWP [scope]');
  }
  const level = zoom > 2.2 ? 2 : 1;
  scope.dataset.level = String(level);
  // The reticle and its shade stop at the plot rectangle: no arm ever reaches into the tick gutter.
  const clip = `inset(${Math.max(0, Math.round(scopePlot.top - box.top))}px ${Math.max(0, Math.round(box.right - scopePlot.right))}px ${Math.max(0, Math.round(box.bottom - scopePlot.bottom))}px ${Math.max(0, Math.round(scopePlot.left - box.left))}px)`;
  if (scope.style.clipPath !== clip) scope.style.clipPath = clip;
  const tag = scope.querySelector('.csgo-scope-tag');
  const text = `${zh() ? '倍镜' : 'SCOPE'} ${level}  ×${zoom.toFixed(1)}`;
  if (tag && tag.textContent !== text) tag.textContent = text;
  // The label sits inside the plot rectangle too, so the clip never takes it away.
  if (tag instanceof HTMLElement) {
    const tagTop = `${Math.max(2, Math.round(scopePlot.top - box.top) + 4)}px`;
    const tagRight = `${Math.max(2, Math.round(box.right - scopePlot.right) + 4)}px`;
    if (tag.style.top !== tagTop) tag.style.top = tagTop;
    if (tag.style.right !== tagRight) tag.style.right = tagRight;
  }
  const inPlot =
    pointer.x > scopePlot.left &&
    pointer.x < scopePlot.right &&
    pointer.y > scopePlot.top &&
    pointer.y < scopePlot.bottom;
  const recent = focus && Date.now() - focus.at < 4000 ? focus : null;
  const cx = recent ? recent.x : inPlot ? pointer.x : (scopePlot.left + scopePlot.right) / 2;
  const cy = recent ? recent.y : inPlot ? pointer.y : (scopePlot.top + scopePlot.bottom) / 2;
  trackScope(cx, cy);
}

export function clearSetPieces() {
  hideBoard();
  scoped = false;
  focus = null;
}
