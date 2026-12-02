/**
 * Chart-bound moments that read the point a visitor plants the bomb on: the AWP drop on a
 * disaggregated point, the Zeus arc on a series' lowest-concurrency point whose neighbour falls away, and the
 * armor read from p99 against median TTFT. Each states numbers from the same point data as the
 * stock tooltip and draws inside the plot. Nothing here takes the pointer.
 */
import { htmlEl, svgEl } from './csgo-dom';
import { playClip } from './csgo-audio';
import { callName, calm, pushKill } from './csgo-feed';
import {
  axisText,
  frontierRead,
  labelsOf,
  lowerBetter,
  num,
  type Seat,
  shownBox,
  zh,
} from './csgo-geo';
import { DRAGON_LORE_SRC } from './csgo-icons';

const SVG_NS = 'http://www.w3.org/2000/svg';

interface Datum {
  hwKey?: unknown;
  disagg?: unknown;
  num_prefill_gpu?: unknown;
  num_decode_gpu?: unknown;
  conc?: unknown;
  x?: unknown;
  y?: unknown;
  median_ttft?: unknown;
  p99_ttft?: unknown;
}

function datumOf(seat: Seat): Datum {
  return (seat.datum ?? {}) as Datum;
}

function stackOf(seat: Seat): string {
  const key = datumOf(seat).hwKey;
  return typeof key === 'string' ? key : (seat.hw ?? seat.name);
}

/* ---------- armor from p99 against median TTFT ---------- */

export type ArmorTier = 'full' | 'kevlar' | 'none';

export interface Armor {
  tier: ArmorTier;
  ratio: number;
}

/** Kevlar and helmet while the p99 stays within twice the median, kevlar to four times, none beyond. */
export function armorOf(seat: Seat): Armor | null {
  const median = num(datumOf(seat).median_ttft);
  const p99 = num(datumOf(seat).p99_ttft);
  if (median === null || p99 === null || median <= 0) return null;
  const ratio = p99 / median;
  return { tier: ratio <= 2 ? 'full' : ratio <= 4 ? 'kevlar' : 'none', ratio };
}

export function armorWord(tier: ArmorTier): string {
  if (zh()) return tier === 'full' ? '护甲加头盔' : tier === 'kevlar' ? '护甲' : '无护甲';
  return tier === 'full' ? 'KEVLAR + HELMET' : tier === 'kevlar' ? 'KEVLAR' : 'NO ARMOR';
}

/** The shield and helmet icons, 16 by 16, drawn in the badge's own colour. */
function armorIcon(parts: SVGElement[]): HTMLElement {
  return htmlEl(
    'i',
    { class: 'csgo-armor-icon' },
    svgEl('svg', { viewBox: '0 0 16 16', width: 14, height: 14, 'aria-hidden': 'true' }, ...parts),
  );
}

export function armorBadge(armor: Armor | null): HTMLElement | null {
  if (!armor) return null;
  const ink = { fill: 'currentColor', stroke: '#101820', 'stroke-width': 1 };
  const shield =
    armor.tier === 'none'
      ? null
      : armorIcon([
          svgEl('path', { d: 'M8 1 14 3v5c0 3.2-2.4 5.5-6 7-3.6-1.5-6-3.8-6-7V3z', ...ink }),
        ]);
  const helmet =
    armor.tier === 'full'
      ? armorIcon([
          svgEl('path', { d: 'M2 10a6 6 0 0 1 12 0v2H2z', ...ink }),
          svgEl('path', { d: 'M8 4v3', stroke: '#101820', 'stroke-width': 1.2 }),
        ])
      : null;
  return htmlEl(
    'em',
    {
      class: 'csgo-armor',
      'data-armor': armor.tier,
      role: 'img',
      'aria-label': `${armorWord(armor.tier)}, ${armor.ratio.toFixed(1)}x`,
    },
    shield,
    helmet,
    htmlEl('u', {}, `${armor.ratio.toFixed(1)}x`),
  );
}

export function armorLegend(): string {
  return zh()
    ? '护甲：p99 首 token 延迟不超过中位数 2 倍为护甲加头盔，4 倍内为护甲，超过则无'
    : 'Armor: p99 TTFT within 2x median = kevlar + helmet, within 4x = kevlar, beyond = none';
}

/** The series leader the visitor sees on the board: highest on the y axis. */
export function leaderOf(seats: Seat[], svg: SVGSVGElement): Seat | null {
  const low = lowerBetter(axisText(svg, '.y-axis-label'));
  let best: Seat | null = null;
  let value = 0;
  for (const seat of seats) {
    const y = num(datumOf(seat).y);
    if (y === null || armorOf(seat) === null) continue;
    if (best === null || (low ? y < value : y > value)) {
      best = seat;
      value = y;
    }
  }
  return best;
}

let lastStat = '';

/** The Service Statistic picker changed: read the armor of the leader again and dink if it holds a helmet. */
export function watchStatistic(svg: SVGSVGElement, seats: Seat[]) {
  const trigger = document.querySelector('#fixed-sequence-statistic-select');
  const label = (trigger?.textContent ?? '').trim();
  if (!label) return;
  if (!lastStat) {
    lastStat = label;
    return;
  }
  if (label === lastStat) return;
  lastStat = label;
  const lead = leaderOf(seats, svg);
  const armor = lead ? armorOf(lead) : null;
  if (!lead || !armor) return;
  const name = callName(lead.name);
  const x = armor.ratio.toFixed(1);
  pushKill(
    zh()
      ? `[${armorWord(armor.tier)}] ${name} p99 是中位数 ${x} 倍`
      : `[${armorWord(armor.tier)}] ${name} p99 TTFT ${x}x median`,
  );
  if (armor.tier === 'full') playClip('click');
}

export function resetStatistic() {
  lastStat = '';
}

/* ---------- shared drawing ---------- */

/** The stock legend name ("GB300 NVL72 Dynamo SGLang"), never the raw series key. */
export function displayName(seat: Seat): string {
  const hw = stackOf(seat);
  const title = [...document.querySelectorAll('[data-testid="chart-legend"] label[for]')]
    .find((label) => label.getAttribute('for') === `checkbox-${hw}`)
    ?.getAttribute('title');
  const raw = (title || seat.name).replaceAll("'", '').trim();
  const match = /^(?<gpu>.*?)\s*\((?<stack>[^,)]*)/.exec(raw);
  const base = match ? `${match.groups?.gpu ?? ''} ${match.groups?.stack ?? ''}`.trim() : raw;
  return base || seat.name;
}

/** Just the GPU part of the legend name ("GB300 NVL72"), for tight captions. */
export function gpuName(seat: Seat): string {
  return displayName(seat).split(' ').slice(0, 2).join(' ');
}

/** A small operator cut-out standing on a point, lifted from the one already on the plot. */
export function stand(
  layer: HTMLElement,
  host: HTMLElement,
  side: 'ct' | 't',
  at: { x: number; y: number },
  cls: string,
): HTMLElement | null {
  const source = layer.querySelector(`[data-chart-cast="${side}"] img`);
  if (!(source instanceof HTMLImageElement) || !source.src) return null;
  const box = host.getBoundingClientRect();
  const fig = document.createElement('div');
  fig.className = `csgo-moment-fig ${cls}`;
  fig.dataset.side = side;
  const img = document.createElement('img');
  img.src = source.src;
  img.alt = '';
  img.draggable = false;
  fig.append(img);
  layer.append(fig);
  fig.style.left = `${Math.round(at.x - box.left - 13)}px`;
  fig.style.top = `${Math.round(at.y - box.top - 52)}px`;
  return fig;
}

/**
 * Removes every caption, figure and prop of the moment on the chart at once: one moment at a time, the
 * newest one clears what the last one left (its words stay in the radio log).
 */
/** A plate lives at least this long, so it can be read, whatever the next play or input does. */
const MIN_PLATE_LIFE = 1500;

/** When the plate that is still being read has had its second, as a timestamp; 0 when none is. */
let plateSeq = 0;

function lingerEnd(layer: HTMLElement): number {
  let end = 0;
  for (const node of layer.querySelectorAll<HTMLElement>('.csgo-moment-tag[data-lingers]'))
    end = Math.max(end, Number(node.dataset.lingers));
  return end;
}

/** Removes a plate, figure or prop once it has had its own time on screen. */
export function retire(old: HTMLElement) {
  const born = Number(old.dataset.born ?? 0);
  const now = performance.now();
  const life = old.classList.contains('csgo-moment-tag') ? MIN_PLATE_LIFE : MIN_FIGURE_LIFE;
  if (old.dataset.lingers !== undefined) return;
  if (born > 0 && now - born < life) {
    old.dataset.lingers = String(born + life);
    window.setTimeout(() => old.remove(), born + life - now + 20);
    return;
  }
  old.remove();
}

/** A figure or prop is on screen at least this long once drawn (its fade-in included), so it can be seen and read. */
const MIN_FIGURE_LIFE = 1500;

const stamped = new WeakSet<HTMLElement>();

function mark(node: Node) {
  if (!(node instanceof HTMLElement) || node.dataset.born !== undefined) return;
  node.dataset.born = String(Math.round(performance.now()));
}

/** Stamps every figure and prop with the time it was drawn, wherever in the code it was added. */
export function watchBorn(layer: HTMLElement) {
  if (stamped.has(layer)) return;
  stamped.add(layer);
  const watcher = new MutationObserver((list) => {
    for (const rec of list) for (const node of rec.addedNodes) mark(node);
  });
  watcher.observe(layer, { childList: true });
  for (const node of layer.children) mark(node);
}

export function clearMoments(layer: HTMLElement) {
  const now = performance.now();
  const all = [
    ...layer.querySelectorAll<HTMLElement>(
      '.csgo-moment-tag, .csgo-moment-fig, .csgo-moment-ring, .csgo-moment-flame, .csgo-awp, .csgo-zeus, .csgo-play, .csgo-prop, .csgo-killcam',
    ),
  ];
  // The plates that have not had their second yet set the time the whole moment may go.
  let holdUntil = 0;
  for (const old of all) {
    if (!old.classList.contains('csgo-moment-tag')) continue;
    const born = Number(old.dataset.born ?? 0);
    if (old.dataset.lingers !== undefined)
      holdUntil = Math.max(holdUntil, Number(old.dataset.lingers));
    else if (born > 0 && now - born < MIN_PLATE_LIFE)
      holdUntil = Math.max(holdUntil, born + MIN_PLATE_LIFE);
  }
  for (const old of all) {
    if (old.dataset.lingers !== undefined) continue;
    const born = Number(old.dataset.born ?? 0);
    if (old.classList.contains('csgo-moment-tag')) {
      // A plate that has not had its second yet stays until it has.
      if (born > 0 && now - born < MIN_PLATE_LIFE) {
        old.dataset.lingers = String(born + MIN_PLATE_LIFE);
        window.setTimeout(() => old.remove(), born + MIN_PLATE_LIFE - now + 20);
        continue;
      }
      old.remove();
      continue;
    }
    // Figures and props leave with their plate, and never before they have had their own time on screen.
    const until = Math.max(born > 0 ? born + MIN_FIGURE_LIFE : 0, holdUntil);
    if (until > now) {
      old.dataset.lingers = String(until);
      window.setTimeout(() => old.remove(), until - now + 20);
      continue;
    }
    old.remove();
  }
  delete layer.dataset.moment;
}

function strip(layer: HTMLElement, cls: string) {
  for (const old of layer.querySelectorAll(`.${cls}`)) old.remove();
}

interface Block {
  l: number;
  t: number;
  r: number;
  b: number;
}

/** Area where a box at (x, y) of the given size overlaps the listed rectangles. */
function overlap(x: number, y: number, wide: number, high: number, list: Block[]): number {
  let hit = 0;
  for (const r of list) {
    const w = Math.min(x + wide, r.r) - Math.max(x, r.l);
    const h = Math.min(y + high, r.b) - Math.max(y, r.t);
    if (w > 0 && h > 0) hit += w * h;
  }
  return hit;
}

/**
 * A one-line caption seated inside the plot, near a point. The longest wording that fits the plot
 * is used, and the spot with the least overlap with line labels, axis text and other captions wins.
 */
export interface PlateIcon {
  src: string;
  w: number;
  h: number;
  id?: string;
  /** Drawn faded: part of a row whose lit member is the one that applies. */
  dim?: boolean;
}

export function caption(
  layer: HTMLElement,
  host: HTMLElement,
  svg: SVGSVGElement,
  at: { x: number; y: number },
  wanted: string[],
  cls: string,
  below = false,
  icons: PlateIcon[] = [],
): HTMLElement {
  const tag = document.createElement('div');
  tag.className = `csgo-moment-tag ${cls}${icons.length > 0 ? ' csgo-iconed' : ''}`;
  tag.dataset.born = String(Math.round(performance.now()));
  layer.append(tag);
  // One plate at a time: the plate on screen has its second, then plates that came earlier, and only then does this one appear.
  plateSeq += 1;
  tag.dataset.seq = String(plateSeq);
  /** Milliseconds until nothing else is owed the screen: a plate still inside its second, or one queued ahead of this. */
  const owed = (): number => {
    const now = performance.now();
    let until = lingerEnd(layer);
    for (const other of layer.querySelectorAll<HTMLElement>('.csgo-moment-tag')) {
      if (other === tag) continue;
      if (other.style.visibility === 'hidden') {
        // A plate queued ahead of this one is drawn first.
        if (Number(other.dataset.seq) < plateSeq) until = Math.max(until, now + 120);
        continue;
      }
      until = Math.max(until, Number(other.dataset.born ?? 0) + MIN_PLATE_LIFE);
    }
    return until - now;
  };
  if (owed() > 0) {
    tag.style.visibility = 'hidden';
    const reveal = () => {
      if (!tag.isConnected) return;
      const more = owed();
      if (more > 0) {
        window.setTimeout(reveal, more + 30);
        return;
      }
      tag.style.visibility = '';
      tag.dataset.born = String(Math.round(performance.now()));
    };
    window.setTimeout(reveal, owed() + 30);
  }
  /** The words, led by the plate's sourced icons; every icon has its size set so the plate never changes size after it is drawn. */
  const paint = (text: string) => {
    tag.replaceChildren();
    for (const icon of icons) {
      const img = document.createElement('img');
      img.className = 'csgo-plate-icon';
      img.src = icon.src;
      img.width = icon.w;
      img.height = icon.h;
      img.alt = '';
      img.draggable = false;
      if (icon.dim) img.dataset.dim = '1';
      if (icon.id) img.dataset.icon = icon.id;
      tag.append(img);
    }
    const words = document.createElement('span');
    words.textContent = text;
    tag.append(words);
  };
  // On a narrow plot a plate that carries a play's numbers wraps to a second line; it never drops them.
  const alts =
    cls.includes('csgo-wrap') && window.matchMedia('(max-width: 700px)').matches
      ? [wanted[0] ?? '']
      : wanted;
  /** Every figure on the chart, riders and moment figures alike: a caption never sits under one. */
  const figures = (): Block[] => {
    const box = host.getBoundingClientRect();
    return [
      ...layer.querySelectorAll('.csgo-actor:not([data-chart-cast="c4"]), .csgo-moment-fig'),
      // The riders' name plates hang outside their boxes: words never sit over those either.
      ...layer.querySelectorAll('.csgo-actor:not([data-chart-cast="c4"]) .csgo-nametag'),
      ...host.querySelectorAll(':scope > .csgo-jump'),
    ]
      .map((node) => node.getBoundingClientRect())
      .filter((r) => r.width > 4 && r.height > 4)
      .map((r) => ({
        l: r.left - box.left - 8,
        t: r.top - box.top - 4,
        r: r.right - box.left + 8,
        b: r.bottom - box.top + 4,
      }));
  };
  /** The MVP's player card by its laid-out box (its entrance animation scales it, which would shrink a measured rect). */
  const cardsOf = (): Block[] =>
    [...layer.querySelectorAll<HTMLElement>('.csgo-mvp')].map((card) => {
      const l = Number.parseFloat(card.style.left) || 0;
      const t = Number.parseFloat(card.style.top) || 0;
      return { l: l - 8, t: t - 6, r: l + card.offsetWidth + 8, b: t + card.offsetHeight + 6 };
    });
  const seat = () => {
    const box = host.getBoundingClientRect();
    const area = shownBox(svg);
    const cards = cardsOf();
    const left = (area ? area.left : box.left) - box.left;
    const right = (area ? area.right : box.right) - box.left;
    const top = (area ? area.top : box.top) - box.top;
    const bottom = (area ? area.bottom : box.bottom) - box.top;
    const blocked: Block[] = labelsOf(svg).map((r) => ({
      l: r.left - box.left,
      t: r.top - box.top,
      r: r.right - box.left,
      b: r.bottom - box.top,
    }));
    // Another caption under these words is worse than a label under them.
    // The stock gesture hint under the title stays readable: a plate over it costs more than one over a figure.
    const hint: Block[] = [...document.querySelectorAll('[data-testid="chart-instructions"]')].map(
      (node) => {
        const r = node.getBoundingClientRect();
        return {
          l: r.left - box.left,
          t: r.top - box.top,
          r: r.right - box.left,
          b: r.bottom - box.top,
        };
      },
    );
    const others: Block[] = [
      ...layer.querySelectorAll('.csgo-moment-tag, .csgo-win-card[data-on="1"] > span'),
    ]
      .filter((other) => other !== tag)
      .map((other) => {
        const r = (other as HTMLElement).getBoundingClientRect();
        return {
          l: r.left - box.left,
          t: r.top - box.top,
          r: r.right - box.left,
          b: r.bottom - box.top,
        };
      });
    const people = figures();
    const px = at.x - box.left;
    const py = at.y - box.top;
    let best: { x: number; y: number; hit: number; text: string } | null = null;
    for (const text of alts) {
      paint(text);
      const wide = tag.offsetWidth;
      const high = tag.offsetHeight;
      if (wide > right - left - 4 && text !== alts.at(-1)) continue;
      const rows = below
        ? [22, -high - 26, 52, -high - 56, 84, -high - 88, 116, -high - 120, 148, -high - 152]
        : [-high - 26, 22, -high - 56, 52, -high - 88, 84, -high - 120, 116, -high - 152, 148];
      const cols = [
        0,
        -wide / 3,
        wide / 3,
        -wide * 0.6,
        wide * 0.6,
        -wide * 0.9,
        wide * 0.9,
        -wide * 1.2,
        wide * 1.2,
      ];
      for (const dy of rows) {
        for (const dx of cols) {
          const x = Math.max(left + 2, Math.min(right - wide - 2, px - wide / 2 + dx));
          const y = Math.max(top + 2, Math.min(bottom - high - 2, py + dy));
          // A figure over the words costs far more than a label under them.
          const hit =
            Math.min(overlap(x, y, wide, high, blocked), wide * high) * 6 +
            overlap(x, y, wide, high, others) * 8 +
            overlap(x, y, wide, high, hint) * 400 +
            overlap(x, y, wide, high, cards) * 2000 +
            overlap(x, y, wide, high, people) * 2000;
          const score = hit + alts.indexOf(text) * 500;
          if (best === null || score < best.hit) best = { x, y, hit: score, text };
          if (score === 0) break;
        }
        if (best && best.hit === 0) break;
      }
      // Nothing near the point is free: the free side of the plot, the nearest spot with the least under it.
      if (best && best.hit > 0 && best.text === text) {
        const stepY = Math.max(10, Math.round(high / 2));
        for (let y = top + 2; y <= bottom - high - 2; y += stepY) {
          for (let x = left + 2; x <= right - wide - 2; x += 24) {
            const hit: number =
              Math.min(overlap(x, y, wide, high, blocked), wide * high) * 6 +
              overlap(x, y, wide, high, others) * 8 +
              overlap(x, y, wide, high, hint) * 400 +
              overlap(x, y, wide, high, cards) * 2000 +
              overlap(x, y, wide, high, people) * 2000;
            const score: number =
              hit + alts.indexOf(text) * 500 + Math.hypot(x + wide / 2 - px, y - py) * 0.4;
            if (score < best.hit) best = { x, y, hit: score, text };
          }
        }
      }
      if (best && best.hit === 0) break;
    }
    paint(best?.text ?? alts.at(-1) ?? '');
    tag.style.left = `${Math.round(best?.x ?? left)}px`;
    tag.style.top = `${Math.round(best?.y ?? top)}px`;
  };
  seat();
  // The riders keep walking while the caption is up: when one reaches the words, the caption moves aside.
  const watch = window.setInterval(() => {
    if (!tag.isConnected) {
      window.clearInterval(watch);
      return;
    }
    const box = host.getBoundingClientRect();
    const mine = tag.getBoundingClientRect();
    const here = {
      l: mine.left - box.left,
      t: mine.top - box.top,
      r: mine.right - box.left,
      b: mine.bottom - box.top,
    };
    if (overlap(here.l, here.t, mine.width, mine.height, figures()) > 0) seat();
  }, 120);
  return tag;
}

const AWP_SPRITE =
  '<svg viewBox="0 0 56 18" width="56" height="18" aria-hidden="true"><path d="M1 8h10l3-2h14l3-3h6v3h8l6 2v2h-5l-3 2h-9l-2 6h-4l1-6H14l-2 3H8l1-3H1z" fill="#2c3a2f" stroke="#101820" stroke-width="1"/><rect x="26" y="1.5" width="12" height="3" fill="#e6bd68" stroke="#101820" stroke-width=".8"/><path d="M42 9h10" stroke="#e6bd68" stroke-width="1.2"/></svg>';

/* ---------- AWP drop on a disaggregated point ---------- */

export function awpDrop(
  layer: HTMLElement,
  host: HTMLElement,
  svg: SVGSVGElement,
  seat: Seat,
  thrower: { x: number; y: number } | null,
  /** A moment with a higher call is on the chart: the drop goes to the radio log only. */
  aside = false,
): boolean {
  const data = datumOf(seat);
  if (data.disagg !== true) return false;
  const prefill = num(data.num_prefill_gpu);
  const decode = num(data.num_decode_gpu);
  if (prefill === null || decode === null) return false;
  if (aside) {
    const said = `${prefill}P -> ${decode}D`;
    pushKill(
      zh()
        ? `${callName(seat.name)} [AWP] 空投 ${said}`
        : `${callName(seat.name)} [AWP] drop ${said}`,
    );
    return true;
  }
  clearMoments(layer);
  strip(layer, 'csgo-awp');
  strip(layer, 'csgo-awp-tag');
  strip(layer, 'csgo-awp-fig');
  const box = host.getBoundingClientRect();
  const from = thrower ?? { x: seat.clientX - 40, y: seat.clientY - 50 };
  const ax = from.x - box.left;
  const ay = from.y - box.top;
  const bx = seat.clientX - box.left;
  const by = seat.clientY - box.top;
  const sprite = document.createElement('div');
  sprite.className = 'csgo-awp no-export';
  sprite.dataset.testid = 'csgo-awp';
  sprite.setAttribute('aria-hidden', 'true');
  const dragon = frontierRead(svg).outright;
  if (dragon) {
    sprite.replaceChildren(
      htmlEl('img', { src: DRAGON_LORE_SRC, width: 67, height: 25, alt: '', draggable: 'false' }),
    );
  } else sprite.innerHTML = AWP_SPRITE;
  if (dragon) sprite.dataset.skin = 'dragon-lore';
  layer.append(sprite);
  const picker = stand(layer, host, 'ct', { x: seat.clientX, y: seat.clientY }, 'csgo-awp-fig');
  if (picker) {
    picker.dataset.testid = 'csgo-awp-fig';
    picker.style.left = `${Math.round(bx - 4)}px`;
  }
  const lift = Math.max(24, Math.min(70, Math.hypot(bx - ax, by - ay) * 0.35));
  const frames: Keyframe[] = [];
  for (let step = 0; step <= 8; step += 1) {
    const t = step / 8;
    const x = ax + (bx - ax) * t - (dragon ? 33 : 28);
    const y = ay + (by - ay) * t - 4 * lift * t * (1 - t) - (dragon ? 12 : 9);
    frames.push({
      transform: `translate(${x.toFixed(1)}px, ${y.toFixed(1)}px) rotate(${(-18 + 36 * t).toFixed(1)}deg)`,
    });
  }
  const rest = frames.at(-1)!;
  sprite.style.transform = String(rest.transform);
  if (!calm()) sprite.animate(frames, { duration: 1100, easing: 'ease-in-out' });
  const ids = `${prefill}P -> ${decode}D`;
  const conc = num(data.conc) ?? '';
  const full = `${displayName(seat)} ${zh() ? '并发' : 'conc'} ${conc}`.trim();
  const mid = `${gpuName(seat)} ${zh() ? '并发' : 'conc'} ${conc}`.trim();
  const tag = caption(
    layer,
    host,
    svg,
    { x: seat.clientX, y: seat.clientY },
    zh()
      ? [
          `${full} · 空投 ${ids} 分离式交接`,
          `${mid} · 空投 ${ids}`,
          `${gpuName(seat)} · 空投 ${ids}`,
        ]
      : [
          `${full} · DROP ${ids} disagg handoff`,
          `${mid} · DROP ${ids}`,
          `${gpuName(seat)} · DROP ${ids}`,
        ],
    'csgo-awp-tag',
    true,
  );
  tag.dataset.testid = 'csgo-awp-tag';
  pushKill(
    zh() ? `${callName(seat.name)} [AWP] 空投 ${ids}` : `${callName(seat.name)} [AWP] drop ${ids}`,
  );
  playClip('awp');
  window.setTimeout(() => {
    sprite.remove();
    tag.remove();
    picker?.remove();
  }, 4200);
  return true;
}

/* ---------- Zeus arc on a concurrency-1 point ---------- */

/** The axis the arc reads: the interactivity (tokens per second per user) one, on x or y. */
function readsInteractivity(svg: SVGSVGElement): 'x' | 'y' | null {
  const pattern = /interactivity|tok\/s\/user|每用户/i;
  if (pattern.test(axisText(svg, '.x-axis-label'))) return 'x';
  if (pattern.test(axisText(svg, '.y-axis-label'))) return 'y';
  return null;
}

export interface Zeus {
  next: Seat;
  from: number;
  to: number;
  drop: number;
  conc: number;
  peak: number;
}

/**
 * The lowest concurrency the series shows is its peak interactivity. The nearest higher
 * concurrency of the same series follows it down: more than a quarter lost fires the bolt.
 */
export function zeusOf(svg: SVGSVGElement, seat: Seat, seats: Seat[]): Zeus | null {
  const peak = num(datumOf(seat).conc);
  if (peak === null) return null;
  const axis = readsInteractivity(svg);
  if (!axis) return null;
  const start = num(datumOf(seat)[axis]);
  if (start === null || start <= 0) return null;
  let next: Seat | null = null;
  let nextConc = Infinity;
  for (const other of seats) {
    if (other === seat || stackOf(other) !== stackOf(seat)) continue;
    const conc = num(datumOf(other).conc);
    if (conc === null || conc < peak) return null;
    if (conc === peak || conc >= nextConc) continue;
    if (num(datumOf(other)[axis]) === null) continue;
    next = other;
    nextConc = conc;
  }
  if (!next) return null;
  const end = num(datumOf(next)[axis])!;
  const drop = (start - end) / start;
  if (drop <= 0.25) return null;
  return { next, from: start, to: end, drop, conc: nextConc, peak };
}

function jagged(a: { x: number; y: number }, b: { x: number; y: number }): string {
  const dx = b.x - a.x;
  const dy = b.y - a.y;
  const len = Math.hypot(dx, dy) || 1;
  const nx = -dy / len;
  const ny = dx / len;
  const steps = Math.max(5, Math.min(11, Math.round(len / 14)));
  const pts = [`${a.x.toFixed(1)},${a.y.toFixed(1)}`];
  for (let i = 1; i < steps; i += 1) {
    const t = i / steps;
    const kick = (i % 2 === 0 ? 1 : -1) * Math.min(9, len * 0.07) * (i % 3 === 0 ? 1.4 : 0.8);
    pts.push(`${(a.x + dx * t + nx * kick).toFixed(1)},${(a.y + dy * t + ny * kick).toFixed(1)}`);
  }
  pts.push(`${b.x.toFixed(1)},${b.y.toFixed(1)}`);
  return pts.join(' ');
}

export function zeusArc(
  layer: HTMLElement,
  host: HTMLElement,
  svg: SVGSVGElement,
  seat: Seat,
  zeus: Zeus,
  /** A moment with a higher call is on the chart: the arc goes to the radio log only. */
  aside = false,
) {
  if (aside) {
    const cut = Math.round(zeus.drop * 100);
    pushKill(
      zh()
        ? `${callName(seat.name)} [电击枪 x27] 并发 ${zeus.peak} 峰值 -> -${cut}% @ 并发 ${zeus.conc}`
        : `${callName(seat.name)} [ZEUS x27] conc ${zeus.peak} peak -> -${cut}% @ conc ${zeus.conc}`,
    );
    return;
  }
  clearMoments(layer);
  strip(layer, 'csgo-zeus');
  strip(layer, 'csgo-zeus-tag');
  strip(layer, 'csgo-zeus-fig');
  const box = host.getBoundingClientRect();
  const a = { x: seat.clientX - box.left, y: seat.clientY - box.top };
  const b = { x: zeus.next.clientX - box.left, y: zeus.next.clientY - box.top };
  const bolt = document.createElementNS(SVG_NS, 'svg');
  bolt.setAttribute('class', 'csgo-zeus no-export');
  bolt.dataset.testid = 'csgo-zeus';
  bolt.setAttribute('aria-hidden', 'true');
  bolt.setAttribute('width', String(Math.round(box.width)));
  bolt.setAttribute('height', String(Math.round(box.height)));
  const path = jagged(a, b);
  bolt.replaceChildren(
    svgEl('polyline', { class: 'csgo-zeus-glow', points: path }),
    svgEl('polyline', { class: 'csgo-zeus-core', points: path }),
  );
  layer.append(bolt);
  const pct = Math.round(zeus.drop * 100);
  const victim = stand(
    layer,
    host,
    't',
    { x: zeus.next.clientX, y: zeus.next.clientY },
    'csgo-zeus-fig',
  );
  if (victim) victim.dataset.testid = 'csgo-zeus-fig';
  const who = displayName(seat);
  const gpu = gpuName(seat);
  const tag = caption(
    layer,
    host,
    svg,
    { x: zeus.next.clientX, y: zeus.next.clientY },
    zh()
      ? [
          `${who} · 电击枪 x27 · 并发 ${zeus.peak} -> ${zeus.conc}，每用户速度 -${pct}%`,
          `${gpu} · 电击枪 x27 · 并发 ${zeus.peak} -> ${zeus.conc} · -${pct}%`,
          `${gpu} · 电击枪 x27 · -${pct}%`,
        ]
      : [
          `${who} · ZEUS x27 · conc ${zeus.peak} -> ${zeus.conc}, tok/s/user -${pct}%`,
          `${gpu} · ZEUS x27 · conc ${zeus.peak} -> ${zeus.conc} · -${pct}%`,
          `${gpu} · ZEUS x27 · -${pct}%`,
        ],
    'csgo-zeus-tag',
  );
  tag.dataset.testid = 'csgo-zeus-tag';
  pushKill(
    zh()
      ? `${callName(seat.name)} [电击枪 x27] 并发 ${zeus.peak} 峰值 -> -${pct}% @ 并发 ${zeus.conc}`
      : `${callName(seat.name)} [ZEUS x27] conc ${zeus.peak} peak -> -${pct}% @ conc ${zeus.conc}`,
  );
  playClip('beep');
  window.setTimeout(() => {
    bolt.remove();
    tag.remove();
    victim?.remove();
  }, 3600);
}
