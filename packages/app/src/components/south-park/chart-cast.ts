import { readStockGoals } from '@/components/effects/chart-goals';
import {
  arrange,
  boys,
  intersects,
  leaderOf,
  readPaper,
  type Box,
  type Boy,
  type ChartPaper,
  type Dot,
  type Seat,
  type Want,
  type XY,
} from './cast-seats';
import { chartCases, logChartCase, type Cause } from './cast-script';
import { bestOnScreen, seriesName, seriesRanks, worstOnScreen } from './chart-ranks';
import { COUNTY_LINES, recordLine } from './county-lines';
import {
  bonedCaption,
  lastPlaceCaption,
  rankDrop,
  rankDropCaption,
  idleCaption,
  fastCaption,
  slowCaption,
  type PlotRun,
  comparePinCaption,
  filterNote,
  tegridyCaption,
  tailNote,
  pinCaption,
  plotLive,
  plotRuns,
  liveRuns,
  precisionCaption,
  runAt,
  seconds,
  skiCaption,
} from './plot-moments';
import { mountScorecardCast } from './scorecard-cast';
import type { Clip } from './radio';
import './chart-cast.css';

const art = '/decorative/south-park/art/';
const throwPoint = (el: HTMLElement) => {
  const r = el.getBoundingClientRect();
  return { x: r.left + r.width / 2, y: r.top + r.height * 0.55 };
};
const surfaces = 'svg[data-testid="d3-chart-svg"],svg.recharts-surface,svg[data-sp-native-chart]';
const excluded = '[id$="-export"],.sp-chart-stage,.sp-chart-rail,[aria-hidden="true"][inert]';
const shape =
  '.roofline-path,.line-path,.zoom-group,.dot-group,.ll-bg,.bar,.breakdown-bar,.histogram-bar,.canvas-point-layer,.chart-root,.recharts-line-curve';
const cn = (en: string, zh: string) => (document.documentElement.lang.startsWith('zh') ? zh : en);
const file = (name: string) => `${art}${name}.webp`;
const xy = (x: number, y: number) =>
  `translate(${Math.round(x * 2) / 2}px,${Math.round(y * 2) / 2}px)`;
const sq = (x: number) => x * x;
const cut = (v: number, a: number, b: number) => Math.min(b, Math.max(a, v));
function node<K extends keyof HTMLElementTagNameMap>(tag: K, cls: string) {
  const n = document.createElement(tag);
  n.className = cls;
  return n;
}
/** A legend checkbox id (`checkbox-<series>`) belongs to exactly one series; `b300_x` must not claim `gb300_x`. */
const owns = (legendId: string, series: string) =>
  legendId === series || legendId.endsWith(`-${series}`);
function img(name: string) {
  const n = document.createElement('img');
  n.alt = '';
  n.draggable = false;
  n.src = file(name);
  return n;
}
interface CastKid {
  body: HTMLDivElement;
  image: HTMLImageElement;
  thread: HTMLElement;
  seat?: Seat;
  want?: Want;
}
type IdleProp = 'school-bus' | 'town-sign' | 'visitors' | 'kitty' | 'gnomes' | 'proof' | 'ice';
interface Unit {
  svg: SVGSVGElement;
  host: HTMLElement;
  box: HTMLDivElement;
  kids: Map<Boy, CastKid>;
  data: ChartPaper | null;
  observer: MutationObserver;
  view: boolean;
  last: number;
  task: number;
  trailing: number;
  gestureZoom: number;
  resetUntil: number;
  picked: Dot | null;
  hovered: string;
  hoverTimer: number;
  acting: Cause | null;
  dead: boolean;
  action: number;
  sulk: boolean;
  leader: string;
  model: string;
  awaitingRedraw?: number;
  timmyAt?: number;
  /** True while Timmy's toast is queued behind Cartman's swear; Kenny's muffled reply to the same event waits for it. */
  toastDue?: boolean;
  pinFor?: XY;
  /** Until when a tap's own moments (the ones a hover would raise) are still waiting their turn; Stan's pin reading yields to them. */
  momentDue?: number;
  /** When Cartman's swear about a lost lead was handed to the speech queue. */
  damnAt?: number;
  damnWords?: string;
  /** When the second pin's comparison with the first was last asked for. */
  pairing?: number;
  moments?: Record<string, number>;
  visiting?: Boy;
  said?: { until: number; who: string; box?: Box; sig?: string; bound?: boolean };
  /** A second bubble: a line from a different speaker may be up beside the first instead of waiting for it. */
  said2?: { until: number; who: string; box?: Box; sig?: string; bound?: boolean };
  sayQ?: {
    who: Boy | string;
    words: string;
    ms: number;
    docket?: string;
    at: number;
    first?: boolean;
    front?: boolean;
    sig?: string;
    bound?: boolean;
  }[];
  zoomWait?: boolean;
  zoomPrev?: number;
  staged?: boolean;
  stop: HTMLElement;
  leaderAt?: number;
  zoomSeen?: number;
  eventLeader?: string;
  hateAt?: number;
  logAt?: number;
  cartmanAt?: number;
  printReady?: boolean;
  queuedCase?: {
    id: Cause;
    point?: XY;
    label?: string;
    oldSeat?: Seat;
    note?: string;
  };
  temp: Set<number>;
  speech: HTMLElement;
  /** A speaker whose scripted line is about to be said: his ambient lines wait behind it. */
  hold?: { who: string; until: number };
  grant?: { key: string; at: number };
  speech2: HTMLElement;
  prop: HTMLElement;
  rats: HTMLImageElement;
  guests: HTMLElement[];
  visit: boolean;
  wasStatic: boolean;
  chartIndex: number;
}
function local(u: Unit, e: { clientX: number; clientY: number }) {
  const r = u.box.getBoundingClientRect();
  return { x: e.clientX - r.left, y: e.clientY - r.top };
}
function hit(u: Unit, p: XY) {
  let d: Dot | null = null,
    best = 13 * 13;
  for (const v of u.data?.dots ?? []) {
    const distance = sq(v.x - p.x) + sq(v.y - p.y);
    if (distance < best) {
      d = v;
      best = distance;
    }
  }
  return d;
}
function zoomLevel(svg: SVGSVGElement) {
  return (svg as SVGSVGElement & { __zoom?: { k: number } }).__zoom?.k ?? 1;
}
/** First and last tick of both axes as printed on the chart, for captions that name the visible range. */
function axisRange(svg: SVGSVGElement) {
  const ends = (axis: string) => {
    const t = [...svg.querySelectorAll(`g.${axis} .tick text`)]
      .map((n) => n.textContent?.trim() ?? '')
      .filter(Boolean);
    return t.length > 1 ? `${t[0]}–${t.at(-1)}` : '';
  };
  const x = ends('x-axis'),
    y = ends('y-axis');
  return x && y ? `x ${x} · y ${y}` : x ? `x ${x}` : y ? `y ${y}` : '';
}
function hide(...nodes: HTMLElement[]) {
  for (const n of nodes) n.hidden = true;
}
function placeKid(k: CastKid, s: Seat) {
  k.body.style.transform = xy(s.x, s.y);
  k.body.style.width = `${s.w}px`;
  k.body.style.height = `${s.h}px`;
  k.body.style.setProperty('--sp-seat-ink', s.color);
  k.body.dataset.series = s.series;
  k.body.dataset.rank = String(s.rank);
  k.body.dataset.foot = `${Math.round(s.foot.x)},${Math.round(s.foot.y)}`;
  const x = s.x + s.w / 2,
    y = s.y + s.h,
    l = Math.hypot(s.foot.x - x, s.foot.y - y);
  k.thread.hidden = l < 6;
  if (!k.thread.hidden) {
    k.thread.style.width = `${l}px`;
    k.thread.style.setProperty('--sp-seat-ink', s.color);
    k.thread.style.transform = `${xy(x, y)} rotate(${Math.atan2(s.foot.y - y, s.foot.x - x)}rad)`;
  }
  k.seat = s;
}
const translationNote = 'south-park-translation-pending';
/** Mirrors "a cast stage is showing" onto the page root and its chart rail, so the stylesheet needs no :has() over the chart. */
function syncStage() {
  const live = document.querySelector('.sp-chart-stage:not([hidden])') !== null;
  const root = document.documentElement;
  if (live !== Object.hasOwn(root.dataset, 'spStage')) root.toggleAttribute('data-sp-stage', live);
  for (const rail of document.querySelectorAll('.sp-chart-rail')) {
    const next = rail.nextElementSibling;
    const on = Boolean(
      next?.matches('figure') && next.querySelector('.sp-chart-stage:not([hidden])'),
    );
    if (on !== Object.hasOwn((rail as HTMLElement).dataset, 'spStaged'))
      rail.toggleAttribute('data-sp-staged', on);
  }
}

export function mountChartCast(
  voice: (clip: Clip, start?: () => void) => void,
  recordDeath: () => void,
) {
  const stop = new AbortController(),
    opts = { signal: stop.signal },
    passive = { ...opts, passive: true };
  const reduced = matchMedia('(prefers-reduced-motion: reduce)'),
    forced = matchMedia('(forced-colors: active)');
  mountScorecardCast(stop.signal);
  const charts = new Map<SVGSVGElement, Unit>(),
    timers = new Map<number, { native: number; remaining: number; due: number; run: () => void }>();
  const released = new Map<HTMLElement, number>();
  let printOrder: { unit: Unit; until: number } | undefined;
  let sighting: { path: string; figure: Element | null; title: string; after: number } | undefined;
  let clock = 0,
    scanTimer = 0,
    serial = 0,
    lastVisible: Unit | null = null,
    lastActivity = Date.now(),
    idleTurn = 0,
    idleCase = 0,
    pendingFilter = 0,
    beforeTitle = '',
    beforeLeader = '',
    route = location.pathname;
  let hoverUnit: Unit | null = null,
    emptyRandy: HTMLImageElement | null = null,
    closed = false;
  let translationAt = '',
    metricWait: { from: number; until: number } | undefined,
    tegridyWait: { from: number; until: number; seen: string } | undefined,
    lastSelector = { metric: false, at: 0 },
    lostFor: Element | null = null,
    emptyCast: HTMLElement[] = [];
  /** The legend's name for a series on this chart (hardware with its framework). */
  const nameOf = (u: Unit, id: string) => seriesName(id, u.data?.model);
  function later(fn: () => void, ms: number, u?: Unit) {
    const h = ++clock;
    const run = () => {
      timers.delete(h);
      u?.temp.delete(h);
      if (!closed && (!u || u.svg.isConnected)) fn();
    };
    timers.set(h, {
      native: document.hidden ? 0 : window.setTimeout(run, ms),
      remaining: ms,
      due: performance.now() + ms,
      run,
    });
    u?.temp.add(h);
    return h;
  }
  function cancel(h: number, u?: Unit) {
    window.clearTimeout(timers.get(h)?.native);
    timers.delete(h);
    u?.temp.delete(h);
  }
  const visible = (u: Unit) =>
    u.view &&
    !document.hidden &&
    !forced.matches &&
    u.svg.isConnected &&
    u.data !== null &&
    !u.box.hidden;
  function onScreen(u: Unit) {
    const r = u.box.getBoundingClientRect();
    return visible(u) && r.bottom > 90 && r.top < innerHeight - 28 && r.width > 0;
  }
  function primary() {
    return lastVisible && onScreen(lastVisible) ? lastVisible : [...charts.values()].find(onScreen);
  }
  function slide(u: Unit, el: HTMLElement, frames: Keyframe[], ms: number) {
    if (reduced.matches || document.hidden) return;
    for (const a of el.getAnimations()) a.cancel();
    el.animate(frames, { duration: ms, easing: 'ease-out', fill: 'none' });
  }
  function rest(u: Unit, quick = false, everyone = false) {
    if (!u.data) return;
    const wants: Partial<Record<Boy, Want>> = {};
    for (const n of boys) {
      const w = u.kids.get(n)?.want;
      if (w) wants[n] = w;
    }
    const seats = arrange(u.data, u.sulk, wants);
    let moving = 0;
    for (const n of boys) {
      if (n === 'kenny' && ((u.acting && !u.dead) || u.zoomWait)) continue;
      const k = u.kids.get(n)!,
        s = seats.get(n),
        prev = k.seat;
      if (!s) {
        hide(k.body, k.thread);
        k.seat = undefined;
        continue;
      }
      placeKid(k, s);
      k.body.hidden = n === 'kenny' && u.dead;
      if (k.body.hidden) k.thread.hidden = true;
      if (
        !quick &&
        prev &&
        prev.series !== s.series &&
        !u.acting &&
        moving < (everyone ? 5 : 2) &&
        Math.hypot(s.x - prev.x, s.y - prev.y) > 5
      ) {
        moving++;
        slide(
          u,
          k.body,
          [
            { transform: `${xy(prev.x, prev.y)} rotate(-4deg)` },
            {
              transform: `${xy((s.x + prev.x) / 2, Math.max(0, (s.y + prev.y) / 2 - 34))} rotate(5deg)`,
              offset: 0.55,
            },
            { transform: xy(s.x, s.y) },
          ],
          640,
        );
      }
    }
    u.box.dataset.seated = String(seats.size);
  }
  let roamTurn = 0,
    roamTick = 0;
  /**
   * The boys live on the plotted lines: one of them walks along his own line to another
   * real point every couple of seconds, and Stan or Kyle now and then hop across to a
   * neighbouring series. The route comes from the paper read at the last redraw.
   */
  function roam(u: Unit) {
    const d = u.data;
    if (!d || reduced.matches || document.hidden || u.acting || u.dead || !onScreen(u)) return;
    const n = boys[roamTurn++ % boys.length]!;
    const k = u.kids.get(n)!,
      s = k.seat;
    if (!s || k.body.hidden || u.visiting === n || k.body.getAnimations().length > 0) return;
    const axis = s.series === 'x-axis',
      g = d.lines.find((l) => l.id === s.series),
      fx = s.foot.x;
    const spot = (p: XY, lift = 0): XY => ({
      x: cut(p.x - s.w / 2, 2, d.room.w - s.w - 2),
      y: cut(p.y - s.h - 1 - lift, 2, d.room.h - s.h - (axis ? 0 : 2)),
    });
    const pool = axis
      ? Array.from({ length: 42 }, (_, j) => ({
          x: (d.room.w * (j + 0.5)) / 42,
          y: d.room.h + 1,
        }))
      : (g?.trail ?? []).toSorted((a, c) => a.x - c.x);
    if (pool.length < 3) return;
    const crowded = (p: XY, id: string) =>
      boys.some((o) => {
        const q = u.kids.get(o)?.seat;
        return o !== n && q && q.series === id && Math.abs(q.foot.x - p.x) < 40;
      });
    const run = (frames: Keyframe[], ms: number, easing: string) => {
      if (document.hidden) return;
      for (const a of k.body.getAnimations()) a.cancel();
      k.body.animate(frames, { duration: ms, easing, fill: 'none' });
    };
    const others = d.lines.filter((l) => l.id !== s.series && l.trail.length > 0);
    if ((n === 'stan' || n === 'kyle') && !axis && others.length > 0 && roamTurn % 3 === 0) {
      const other = others[Math.floor(Math.random() * others.length)]!;
      const to = other.trail.reduce((a, c) => (Math.abs(a.x - fx) <= Math.abs(c.x - fx) ? a : c));
      if (crowded(to, other.id)) return;
      const at = spot(to);
      const next: Seat = {
        ...s,
        ...at,
        foot: to,
        series: other.id,
        color: other.color,
        rank: d.lines.indexOf(other) + 1,
      };
      k.want = { frac: to.x / d.room.w, series: other.id };
      placeKid(k, next);
      run(
        [
          { transform: `${xy(s.x, s.y)} rotate(-6deg)` },
          {
            transform: `${xy((s.x + at.x) / 2, Math.min(s.y, at.y) - 38)} rotate(8deg)`,
            offset: 0.5,
          },
          { transform: xy(at.x, at.y) },
        ],
        900,
        'ease-in-out',
      );
      return;
    }
    const own = axis ? pool : g && g.dots.length > 1 ? g.dots.toSorted((a, c) => a.x - c.x) : pool;
    const far = own.filter((p) => Math.abs(p.x - fx) > 55 && Math.abs(p.x - fx) < 280);
    const list = far.length > 0 ? far : own.filter((p) => Math.abs(p.x - fx) > 30);
    const tp = list[Math.floor(Math.random() * list.length)];
    if (!tp || crowded(tp, s.series)) return;
    const lo = Math.min(fx, tp.x),
      hi = Math.max(fx, tp.x);
    const mid = pool.filter((p) => p.x > lo && p.x < hi);
    if (tp.x < fx) mid.reverse();
    const path = [s.foot, ...mid, tp];
    let total = 0;
    const cum = path.map(
      (p, i) => (total += i === 0 ? 0 : Math.hypot(p.x - path[i - 1]!.x, p.y - path[i - 1]!.y)),
    );
    if (total < 20) return;
    const end = spot(tp);
    const frames: Keyframe[] = path.map((p, i) => {
      const at =
        i === 0 ? { x: s.x, y: s.y } : i === path.length - 1 ? end : spot(p, i % 2 ? 3 : 0);
      return { transform: xy(at.x, at.y), offset: cum[i]! / total };
    });
    k.want = { frac: tp.x / d.room.w, series: k.want?.series };
    k.image.style.transform = tp.x < fx ? 'scaleX(-1)' : '';
    placeKid(k, { ...s, ...end, foot: { x: tp.x, y: tp.y } });
    run(frames, Math.min(9000, Math.max(2600, (total / 34) * 1000)), 'linear');
  }
  /** When each line last went up, so a visitor can stay until his own line has been read. */
  const shownAt = new Map<string, number>();
  /** Clears the visitors; with `soft` a visitor whose line has not yet been up for 2.7 s (and his companions) stays. */
  function hideGuests(u: Unit, soft = false) {
    const speaking = u.guests.some((g) => {
      const at = g.dataset.says ? shownAt.get(g.dataset.says) : undefined;
      return g.dataset.says && (at === undefined || performance.now() - at < 2700);
    });
    if (soft && speaking) return;
    for (const g of u.guests) g.remove();
    u.guests = [];
    for (const k of u.kids.values()) delete k.body.dataset.visitorShift;
  }
  const laneEl = (u: Unit, n: number) => (n ? u.speech2 : u.speech);
  const laneSaid = (u: Unit, n: number) => (n ? u.said2 : u.said);
  const setSaid = (u: Unit, n: number, v: Unit['said']) => {
    if (n) u.said2 = v;
    else u.said = v;
  };
  /** True while a bubble is up and has more than a moment left. */
  const lit = (u: Unit, n: number) => {
    const said = laneSaid(u, n);
    return !laneEl(u, n).hidden && said !== undefined && performance.now() < said.until - 150;
  };
  /** Both bubbles gone and nothing waiting. */
  function silence(u: Unit) {
    for (const n of [0, 1]) {
      laneEl(u, n).hidden = true;
      laneEl(u, n).dataset.turn = String(++serial);
      setSaid(u, n, undefined);
    }
    u.sayQ = [];
  }
  /** The next waiting line takes a free bubble once the one before it is done or could not be shown. */
  function sayNext(u: Unit) {
    const q = u.sayQ;
    if (!q || (lit(u, 0) && lit(u, 1))) return;
    if (u.grant && performance.now() - u.grant.at < 600) return;
    for (let i = 0; i < q.length; i++) {
      const n = q[i]!;
      // A line a visitor is waiting to say keeps its place longer than an ambient one.
      if (performance.now() - n.at > (n.first ? 30000 : 14000)) {
        q.splice(i--, 1);
        continue;
      }
      if (!n.first && u.hold?.who === n.who && performance.now() < u.hold.until) continue;
      q.splice(i, 1);
      // The line holds the free bubble through the beat before it is shown: nothing else may take it meanwhile.
      u.grant = { key: `${n.who}|${n.words}`, at: performance.now() };
      later(
        () => {
          text(u, n.who, n.words, n.ms, n.docket, n.front ? 'front' : n.first);
          // The other bubble may be free as well: hand it on at once.
          sayNext(u);
        },
        160,
        u,
      );
      break;
    }
  }
  /** Takes down every caption that states numbers of a plot that has since changed, and the visitor who stood on it. */
  function retire(u: Unit) {
    const { sig } = plotLive(u.svg);
    u.sayQ = u.sayQ?.filter((e) => !e.bound || e.sig === sig);
    let gone = false;
    for (const n of [0, 1]) {
      const said = laneSaid(u, n);
      if (!lit(u, n) || !said?.bound || said.sig === sig) continue;
      laneEl(u, n).hidden = true;
      laneEl(u, n).dataset.turn = String(++serial);
      setSaid(u, n, undefined);
      const g = u.guests.find((e) => e.dataset.chartCast === said.who);
      if (g) {
        g.remove();
        u.guests = u.guests.filter((e) => e !== g);
        if (u.guests.length === 0)
          for (const k of u.kids.values()) delete k.body.dataset.visitorShift;
      }
      gone = true;
    }
    if (gone) sayNext(u);
  }
  /** One frame loop that runs only for a few seconds after the visitor changes something on the page. */
  let watchUntil = 0,
    watching = false;
  /** Captions that are up and keep beside their speaker: read in one pass, then written in one pass. */
  interface Follower {
    alive: () => boolean;
    release: () => void;
    read: () => Box | undefined;
    write: (a: Box) => void;
  }
  const followers = new Set<Follower>();
  let pumping = false;
  function pumpFollowers() {
    if (pumping) return;
    pumping = true;
    requestAnimationFrame(() => {
      pumping = false;
      const seen: [Follower, Box | undefined][] = [];
      for (const f of followers) {
        if (f.alive()) seen.push([f, f.read()]);
        else {
          f.release();
          followers.delete(f);
        }
      }
      for (const [f, a] of seen) if (a) f.write(a);
      if (followers.size > 0) pumpFollowers();
    });
  }
  function guard() {
    watching = false;
    const now = performance.now();
    let more = false;
    for (const u of charts.values()) {
      if (!u.view || !u.svg.isConnected) continue;
      if (now >= watchUntil) continue;
      if (u.staged) {
        more = true;
        // The first frame with points back on the plot takes the sign and the line-up caption down.
        const k = zoomLevel(u.svg),
          falling = u.zoomPrev !== undefined && k < u.zoomPrev - 0.001 && k < 1.35;
        u.zoomPrev = k;
        if (!u.stop.hidden && (falling || plotLive(u.svg).n > 0)) {
          u.stop.hidden = true;
          silence(u);
        }
      }
      if (lit(u, 0) || lit(u, 1) || u.guests.length > 0 || u.sayQ?.length) {
        more = true;
        retire(u);
      }
    }
    if (more && !closed) {
      watching = true;
      requestAnimationFrame(guard);
    }
  }
  function wake() {
    watchUntil = performance.now() + 3200;
    if (!watching && !closed) {
      watching = true;
      requestAnimationFrame(guard);
    }
  }
  /** Two bubbles at most per chart: a line that arrives while the bubbles are taken waits its turn instead of replacing one. */
  function text(
    u: Unit,
    who: Boy | string,
    words: string,
    ms = 2200,
    docket?: string,
    first: boolean | 'front' = false,
    tries = 0,
  ) {
    if (!visible(u) || !u.data) return;
    const enqueue = () => {
      u.sayQ ??= [];
      const q = u.sayQ;
      const line = {
        who,
        words,
        ms,
        docket,
        at: performance.now(),
        first: Boolean(first),
        front: first === 'front',
        sig: plotLive(u.svg).sig,
        bound: /\d/.test(words + (docket ?? '')),
      };
      if (first === 'front') q.unshift(line);
      else if (first) q.splice(q.findLastIndex((e) => e.first) + 1, 0, line);
      else q.push(line);
      if (q.length > 7) {
        // Ambient lines give way first; a line with a visitor waiting on it is dropped only when nothing else can be.
        const spare = q.findIndex((e) => !e.first);
        if (spare !== -1) q.splice(spare, 1);
        else if (first) q.pop();
        else q.shift();
      }
    };
    const granted = u.grant?.key === `${who}|${words}`;
    if (granted) u.grant = undefined;
    const holding = u.grant !== undefined && performance.now() - u.grant.at < 600;
    // Lines already waiting go first: a new line joins the queue (in its priority place) instead of taking a bubble that is about to be handed on.
    const hushed = !first && u.hold?.who === who && performance.now() < u.hold.until;
    const jumps = tries === 0 && !granted && (hushed || Boolean(u.sayQ?.length || holding));
    const lane = jumps
      ? undefined
      : [0, 1].find((n) => !lit(u, n) && !(lit(u, 1 - n) && laneSaid(u, 1 - n)?.who === who));
    if (lane === undefined) {
      enqueue();
      if (jumps) sayNext(u);
      return;
    }
    const other = lit(u, 1 - lane) ? laneSaid(u, 1 - lane)?.box : undefined;
    const speakerBox = (): Box | undefined => {
      const kid = u.kids.get(who as Boy),
        k = kid?.seat;
      if (k && kid) {
        // While he is still walking to his seat he is drawn between where he was and where he will stand:
        // the caption keeps clear of both.
        const r = kid.body.getBoundingClientRect(),
          sb = u.box.getBoundingClientRect();
        if (r.width <= 0) return k;
        const x = Math.min(k.x, r.left - sb.left),
          y = Math.min(k.y, r.top - sb.top);
        return {
          x,
          y,
          w: Math.max(k.x + k.w, r.right - sb.left) - x,
          h: Math.max(k.y + k.h, r.bottom - sb.top) - y,
        };
      }
      const g = u.guests.find((e) => e.dataset.chartCast === who) ?? u.guests[0];
      return g
        ? {
            x: Number(g.dataset.x),
            y: Number(g.dataset.y),
            w: g.offsetWidth || 32,
            h: g.offsetHeight || 36,
          }
        : undefined;
    };
    const anchor0 = speakerBox();
    if (!anchor0) {
      sayNext(u);
      return;
    }
    const b = laneEl(u, lane),
      room = u.data.room;
    b.textContent = words;
    if (docket) {
      const slip = node('small', 'sp-case-caption');
      slip.textContent = docket;
      b.prepend(slip);
    }
    b.hidden = false;
    b.dataset.speaker = who;
    const mark = String(++serial);
    b.dataset.turn = mark;
    const w = b.offsetWidth,
      h = b.offsetHeight;
    /** The clearest patch of paper nearest the speaker, never over the speaker, the other cast, labels or dots. */
    const seatFor = (anchor: Box, strict = true) => {
      const extra: Box[] = [];
      const tooltip = tooltipBox(u);
      if (tooltip) extra.push(tooltip);
      const blocks = [
        ...u.data!.labels,
        ...extra,
        ...[...u.kids.values()].flatMap((v) => (v.seat && !v.body.hidden ? [v.seat] : [])),
        ...u.guests.map((e) => ({
          x: Number(e.dataset.x),
          y: Number(e.dataset.y),
          w: e.offsetWidth || 32,
          h: e.offsetHeight || 36,
        })),
        ...(lit(u, 1 - lane) && laneSaid(u, 1 - lane)?.box ? [laneSaid(u, 1 - lane)!.box!] : []),
        { x: anchor.x, y: anchor.y, w: anchor.w, h: anchor.h },
      ];
      const poses = [
        { x: anchor.x + anchor.w * 0.2, y: anchor.y - h - 7 },
        { x: anchor.x - w - 4, y: anchor.y - h * 0.3 },
        { x: anchor.x + anchor.w + 3, y: anchor.y - h * 0.3 },
        { x: anchor.x - w / 2, y: anchor.y + anchor.h + 3 },
      ];
      // Stand the caption as close to the speaker as the clear paper allows: rings above and below him first.
      for (let dy = -h - 7; dy >= -h - 150; dy -= 18)
        for (let dx = -w - 4; dx <= anchor.w + 3; dx += 22)
          poses.push({ x: anchor.x + dx, y: anchor.y + dy });
      for (let dy = anchor.h + 3; dy <= anchor.h + 110; dy += 18)
        for (let dx = -w - 4; dx <= anchor.w + 3; dx += 22)
          poses.push({ x: anchor.x + dx, y: anchor.y + dy });
      for (let y = 4; y + h < room.h; y += h / 2 + 5)
        for (let x = 4; x + w < room.w; x += w / 2 + 5) poses.push({ x, y });
      const clamped = poses.map((p) => ({
        x: Math.max(2, Math.min(room.w - w - 2, p.x)),
        y: Math.max(2, Math.min(room.h - h - 5, p.y)),
        w,
        h,
      }));
      const clear = clamped
        .filter(
          (p) =>
            !blocks.some((q) => intersects(p, q, 2)) &&
            !u.data!.dots.some((d) => d.x > p.x && d.x < p.x + w && d.y > p.y && d.y < p.y + h),
        )
        .sort(
          (a, c) =>
            Math.hypot(a.x + w / 2 - anchor.x - anchor.w / 2, a.y + h - anchor.y) -
            Math.hypot(c.x + w / 2 - anchor.x - anchor.w / 2, c.y + h - anchor.y),
        )[0];
      if (clear || strict) return clear;
      const beside = lit(u, 1 - lane) ? laneSaid(u, 1 - lane)?.box : undefined;
      return clamped
        .filter((p) => !intersects(p, anchor, 2) && !(beside && intersects(p, beside, 2)))
        .sort(
          (a, c) =>
            Math.hypot(a.x + w / 2 - anchor.x - anchor.w / 2, a.y + h - anchor.y) -
            Math.hypot(c.x + w / 2 - anchor.x - anchor.w / 2, c.y + h - anchor.y),
        )[0];
    };
    // A line a visitor stands waiting on may take the nearest paper beside him when no patch is wholly clear.
    const good = seatFor(anchor0, first !== 'front' && !other && !(first && tries > 0));
    if (!good) {
      b.hidden = true;
      setSaid(u, lane, undefined);
      // The first bubble is in the way: this line waits for it instead.
      if (other) {
        enqueue();
        return;
      }
      // No clear patch of paper right now: try again as the boys move on.
      if (tries < 6)
        later(() => text(u, who, words, ms, docket, first, tries + 1), first ? 400 : 800, u);
      else sayNext(u);
      return;
    }
    b.style.transform = xy(good.x, good.y);
    /** A thin dashed line from the caption to its speaker whenever the clear paper puts them more than 60 px apart. */
    const link = node('i', 'sp-cast-link');
    link.hidden = true;
    b.append(link);
    // The line is rewritten only when what it shows changes, so a caption that is simply waiting beside a
    // still speaker dirties nothing.
    let drawn = '';
    const tie = (at: Box, a: Box | undefined) => {
      if (!a) return;
      const dx = Math.max(0, a.x - (at.x + w), at.x - (a.x + a.w)),
        dy = Math.max(0, a.y - (at.y + h), at.y - (a.y + a.h)),
        gap = Math.hypot(dx, dy);
      if (gap <= 60) {
        if (!link.hidden) link.hidden = true;
        drawn = '';
        return;
      }
      if (link.hidden) link.hidden = false;
      const from = {
          x: Math.max(at.x, Math.min(at.x + w, a.x + a.w / 2)),
          y: Math.max(at.y, Math.min(at.y + h, a.y + a.h / 2)),
        },
        to = {
          x: Math.max(a.x, Math.min(a.x + a.w, at.x + w / 2)),
          y: Math.max(a.y, Math.min(a.y + a.h, at.y + h / 2)),
        },
        len = Math.hypot(to.x - from.x, to.y - from.y);
      const left = `${from.x - at.x - 1}px`,
        top = `${from.y - at.y - 1}px`,
        width = `${Math.round(len)}px`,
        turn = `rotate(${Math.atan2(to.y - from.y, to.x - from.x)}rad)`,
        now = `${left} ${top} ${width} ${turn}`;
      if (now === drawn) return;
      drawn = now;
      link.style.left = left;
      link.style.top = top;
      link.style.width = width;
      link.style.transform = turn;
    };
    tie(good, anchor0);
    shownAt.set(words, performance.now());
    const said = {
      until: performance.now() + ms,
      who: String(who),
      box: good as Box,
      // A line that prints numbers is true only for the plot it was read from.
      sig: plotLive(u.svg).sig,
      bound: /\d/.test(words + (docket ?? '')),
    };
    setSaid(u, lane, said);
    // While the line is up the caption stays beside its speaker: when he walks, it is seated again, so it
    // never sits on his face and never trails far behind him.
    let seat = good;
    // The speaker of a line that is up is never dimmed by the pointer resting near him.
    const mouth = u.kids.get(who as Boy)?.body ?? u.guests.find((e) => e.dataset.chartCast === who);
    if (mouth) mouth.dataset.speaking = String(Number(mouth.dataset.speaking ?? 0) + 1);
    let freed = false;
    const release = () => {
      if (freed || !mouth) return;
      freed = true;
      const left = Number(mouth.dataset.speaking ?? 1) - 1;
      if (left > 0) mouth.dataset.speaking = String(left);
      else delete mouth.dataset.speaking;
    };
    // Every frame while the line is up, so a speaker who moves fast is never left under his own caption.
    // All the lines that are up share one frame loop that reads every speaker's box first and writes after,
    // so a frame never reads layout that an earlier caption in the same frame has just dirtied.
    followers.add({
      alive: () => !(b.dataset.turn !== mark || b.hidden || performance.now() > said.until + 400),
      release,
      read: speakerBox,
      write: (a) => {
        const gap = Math.hypot(seat.x + w / 2 - (a.x + a.w / 2), seat.y + h / 2 - (a.y + a.h / 2));
        if (intersects(seat, a, 10) || gap > Math.max(w, h) / 2 + Math.max(a.w, a.h) + 40) {
          const next = seatFor(a, false);
          if (next) {
            seat = next;
            said.box = next;
            b.style.transform = xy(next.x, next.y);
          }
        }
        tie(seat, a);
      },
    });
    pumpFollowers();
    later(
      () => {
        if (b.dataset.turn !== mark) return;
        release();
        b.hidden = true;
        setSaid(u, lane, undefined);
        sayNext(u);
      },
      ms,
      u,
    );
  }
  /** The stock hover tooltip, when it is showing, in the chart box's own coordinates. */
  function tooltipBox(u: Unit): Box | undefined {
    const tooltip = document.querySelector<HTMLElement>(
      '[data-chart-tooltip]:not([style*="display: none"])',
    );
    if (!tooltip) return undefined;
    const r = tooltip.getBoundingClientRect(),
      sb = u.box.getBoundingClientRect();
    return r.width > 0
      ? { x: r.left - sb.left, y: r.top - sb.top, w: r.width, h: r.height }
      : undefined;
  }
  function guest(
    u: Unit,
    name: string,
    p: XY,
    words?: string,
    other = false,
    tracks?: XY[],
    force = false,
  ) {
    if (!visible(u) || !u.data || u.acting) return;
    if (!other) hideGuests(u, true);
    const { room, labels, dots } = u.data;
    // Mr. Mackey and ManBearPig, the two data guests, stand at least as tall as the tallest of the boys (Stan).
    // Mr. Slave stands 68 px tall at both sizes, so his 0.45 box is 30.6 px wide (it was 24.3 and 24).
    const h =
        name === 'mr-slave'
          ? 68
          : innerWidth < 600
            ? name === 'mackey' || name === 'manbearpig'
              ? 43
              : 37
            : name === 'mackey' || name === 'manbearpig'
              ? 64
              : 54,
      // No guest is drawn narrower than 24 px: the sprite stays whole inside its box (object-fit: contain).
      w = Math.max(
        24,
        h *
          ({
            towelie: 0.65,
            'mr-hankey': 0.45,
            'member-berries': 0.62,
            mackey: 0.6,
            randy: 0.41,
            'farmer-randy': 0.53,
            terrance: 0.37,
            phillip: 0.37,
            manbearpig: 0.9,
            'mr-garrison': 0.44,
            'mr-slave': 0.45,
            chef: 0.79,
            timmy: 0.51,
            craig: 0.64,
            tweek: 0.9,
            jimmy: 0.7,
            'professor-chaos': 0.88,
            'pc-principal': 0.86,
          }[name] ?? 0.7),
      );
    if (other) {
      const sub = u.kids.get('butters');
      if (sub && u.visiting !== 'butters') sub.body.dataset.visitorShift = '';
    }
    const busy = [...u.kids.values()].flatMap((v) =>
      v.seat && !v.body.hidden && v.body.dataset.visitorShift === undefined ? [v.seat] : [],
    );
    const candidates: Box[] = [];
    for (let y = 2; y + h < room.h; y += h * 0.34)
      for (let x = 2; x + w < room.w; x += w * 0.5) candidates.push({ x, y, w, h });
    const crowded = (q: Box) =>
      [...labels, ...busy].filter((z) => intersects(q, z, 2)).length * 3 +
      dots.filter((d) => d.x > q.x - 2 && d.x < q.x + w + 2 && d.y > q.y - 2 && d.y < q.y + h + 2)
        .length +
      u.guests.filter((z) =>
        intersects(
          q,
          {
            x: Number(z.dataset.x),
            y: Number(z.dataset.y),
            w: z.offsetWidth,
            h: z.offsetHeight,
          },
          2,
        ),
      ).length *
        3;
    const taken = (q: Box) =>
      busy.some((z) => intersects(q, z, 2)) ||
      u.guests.some((z) =>
        intersects(
          q,
          {
            x: Number(z.dataset.x),
            y: Number(z.dataset.y),
            w: z.offsetWidth,
            h: z.offsetHeight,
          },
          2,
        ),
      );
    // The stock tooltip (when it is up) is never stood behind: a guest on a line takes the side of the point away from it.
    const tip = tooltipBox(u),
      awaySign = tip ? (tip.x + tip.w / 2 > p.x ? -1 : 1) : 0,
      clear = (q: Box) => !tip || !intersects(q, tip, 6),
      wrongSide = (q: Box) =>
        awaySign !== 0 && Math.sign(q.x + w / 2 - p.x || awaySign) !== awaySign ? 1 : 0;
    // Visitors stand on the plotted lines themselves, on the line point nearest the spot asked for.
    const onLine = tracks?.length
      ? undefined
      : u.data.lines
          .flatMap((l) => l.trail)
          .map((f) => ({
            x: Math.max(2, Math.min(room.w - w - 2, f.x - w / 2)),
            y: Math.max(2, Math.min(room.h - h - 2, f.y - h - 1)),
            w,
            h,
          }))
          .filter((q) => !taken(q) && clear(q))
          .sort(
            (a, b) =>
              wrongSide(a) - wrongSide(b) ||
              Math.hypot(a.x + w / 2 - p.x, a.y + h - p.y) -
                Math.hypot(b.x + w / 2 - p.x, b.y + h - p.y),
          )[0];
    const pos =
      onLine ??
      candidates
        .filter(
          (q) =>
            clear(q) &&
            ![...labels, ...busy].some((z) => intersects(q, z, 2)) &&
            !dots.some(
              (d) => d.x > q.x - 2 && d.x < q.x + w + 2 && d.y > q.y - 2 && d.y < q.y + h + 2,
            ) &&
            !u.guests.some((z) =>
              intersects(
                q,
                {
                  x: Number(z.dataset.x),
                  y: Number(z.dataset.y),
                  w: z.offsetWidth,
                  h: z.offsetHeight,
                },
                2,
              ),
            ),
        )
        .sort(
          (a, b) =>
            Math.hypot(a.x + w / 2 - p.x, a.y + h - p.y) -
            Math.hypot(b.x + w / 2 - p.x, b.y + h - p.y),
        )[0] ??
      (force
        ? (candidates.toSorted(
            (a, b) =>
              crowded(a) - crowded(b) ||
              Math.hypot(a.x + w / 2 - p.x, a.y + h - p.y) -
                Math.hypot(b.x + w / 2 - p.x, b.y + h - p.y),
          )[0] ?? {
            x: Math.max(2, room.w - w - 2),
            y: Math.max(2, room.h - h - 2),
            w,
            h,
          })
        : undefined);
    if (!pos) return;
    const g = node('div', 'sp-cast-guest');
    g.dataset.chartCast = name;
    g.dataset.x = String(pos.x);
    g.dataset.y = String(pos.y);
    g.style.transform = xy(pos.x, pos.y);
    g.style.width = `${w}px`;
    g.style.height = `${h}px`;
    g.append(img(name === 'member-berries' ? 'berries' : name));
    u.box.append(g);
    u.guests.push(g);
    if (tracks?.length) {
      g.dataset.spSighting = '';
      const frames = tracks.map((t) => ({
        transform: xy(
          Math.min(room.w - w, Math.max(1, t.x - w / 2)),
          Math.min(room.h - h, Math.max(1, t.y - h - 10)),
        ),
      }));
      slide(u, g, [...frames, { transform: xy(pos.x, pos.y) }], 2300);
    }
    if (name === 'terrance' || name === 'phillip') {
      const original = g.querySelector('img')!;
      const top = original.cloneNode() as HTMLImageElement;
      top.className = 'sp-canadian-jaw';
      g.append(top);
      slide(
        u,
        top,
        [
          { transform: 'translateY(0)' },
          { transform: 'translateY(-2px) rotate(-5deg)', offset: 0.25 },
          { transform: 'translateY(0)', offset: 0.51 },
          { transform: 'translateY(-2px) rotate(4deg)', offset: 0.74 },
          { transform: 'translateY(0)' },
        ],
        960,
      );
    } else if (!tracks?.length)
      slide(
        u,
        g,
        [
          { opacity: 0.15, transform: xy(pos.x, pos.y + 7) },
          { opacity: 1, transform: xy(pos.x, pos.y) },
        ],
        280,
      );
    if (words) {
      shownAt.delete(words);
      text(u, name, words, 2900, undefined, true);
    }
    // A visitor with a line stays until the line has been up for at least 2.7 s (or has been dropped).
    if (words) g.dataset.says = words;
    const leave = (tries = 0) => {
      // A companion without a line of his own stays as long as the guest beside him is still saying his.
      const line = words ?? u.guests.find((e) => e !== g && e.dataset.says)?.dataset.says;
      if (line && tries < 100) {
        const at = shownAt.get(line);
        if (at === undefined || performance.now() - at < 2700) {
          later(() => leave(tries + 1), 300, u);
          return;
        }
      }
      g.remove();
      u.guests = u.guests.filter((e) => e !== g);
      if (u.guests.length === 0)
        for (const k of u.kids.values()) delete k.body.dataset.visitorShift;
    };
    later(() => leave(), 3800, u);
    return g;
  }
  /** A cast member walks onto a plotted point, says one line about it, and goes back to the seat. */
  function canVisit(u: Unit, who: Boy, key: string, gap: number) {
    const k = u.kids.get(who);
    return Boolean(
      k?.seat &&
      !k.body.hidden &&
      u.data &&
      onScreen(u) &&
      !u.acting &&
      !u.dead &&
      !u.visiting &&
      Date.now() - (u.moments?.[key] ?? 0) > gap,
    );
  }
  function visit(
    u: Unit,
    who: Boy,
    key: string,
    at: XY,
    say: string,
    o: { art?: string; from?: XY; lead?: number; hold?: number; front?: boolean } = {},
  ) {
    const k = u.kids.get(who),
      s = k?.seat;
    if (!k || !s || !u.data) return;
    const { room } = u.data;
    const spot = (p: XY) => ({
      x: cut(p.x - s.w / 2, 2, room.w - s.w - 2),
      y: cut(p.y - s.h, 2, room.h - s.h - 2),
    });
    const to: Seat = { ...s, ...spot(at), foot: at };
    u.visiting = who;
    delete k.body.dataset.visitorShift;
    (u.moments ??= {})[key] = Date.now();
    // A walk along his own line is still running: end it so he stands where the caption is.
    for (const a of k.body.getAnimations()) a.cancel();
    placeKid(k, to);
    const lead = o.from ? (o.lead ?? 1500) : 0,
      hold = o.hold ?? 3200;
    if (o.art) k.image.src = file(o.art);
    if (o.from) {
      const f = spot(o.from);
      slide(u, k.body, [{ transform: xy(f.x, f.y) }, { transform: xy(to.x, to.y) }], lead);
    }
    later(
      () => {
        // A visitor on a plotted point says his line ahead of the ordinary queue, while he is still standing there.
        if (u.visiting === who) text(u, who, say, hold, undefined, o.front ? 'front' : true);
      },
      lead,
      u,
    );
    later(
      () => {
        if (u.visiting !== who) return;
        u.visiting = undefined;
        if (o.art) k.image.src = file(who);
        if (k.seat === to) placeKid(k, s);
      },
      lead + hold + 500,
      u,
    );
  }
  /** Stan reads the newest pin once Kenny and the visitors are free; an older pin gives its place to a newer one. */
  function pinReading(u: Unit, d: Dot, tries = 0) {
    if (!u.svg.isConnected || !u.data || u.pinFor?.x !== d.x || u.pinFor?.y !== d.y) return;
    if (!u.picked || u.picked.x !== d.x || u.picked.y !== d.y) return;
    if (!document.querySelector('[data-testid="point-details-panel"]')) {
      if (tries < 4) later(() => pinReading(u, d, tries + 1), 500, u);
      return;
    }
    if (u.momentDue && Date.now() < u.momentDue) {
      if (tries < 40) later(() => pinReading(u, d, tries + 1), 600, u);
      return;
    }
    const run = runAt(plotRuns(u.svg, u.data), d, 4);
    if (!run) return;
    // The comparison of two pins is Butters' line: Stan's reading of the newest pin follows it.
    if (
      u.acting ||
      u.dead ||
      Date.now() - (u.pairing ?? 0) < 9000 ||
      !canVisit(u, 'stan', 'pin', 8000)
    ) {
      if (tries < 40) later(() => pinReading(u, d, tries + 1), 600, u);
      return;
    }
    visit(u, 'stan', 'pin', { x: d.x, y: d.y }, pinCaption(cn, run));
  }
  /** Waits for an incident in progress to finish, then runs the moment. */
  function whenIdle(u: Unit, run: () => void, tries = 0) {
    if (!u.svg.isConnected) return;
    if (u.acting || u.dead) {
      if (tries < 9) later(() => whenIdle(u, run, tries + 1), 700, u);
      return;
    }
    run();
  }
  /** True when the point is the run with the highest concurrency among the runs on the plot. */
  function widestRun(u: Unit, d: Dot) {
    if (!u.data) return false;
    const runs = plotRuns(u.svg, u.data);
    const most = Math.max(0, ...runs.map((r) => r.conc ?? 0));
    const here = runAt(runs, d, 4);
    return most > 0 && here?.conc === most;
  }
  /** The widest run also being the highest point: once Timmy has rolled off, Cartman says his line about that run. */
  function bonedAfterTimmy(u: Unit, d: Dot, tries = 0) {
    if (!widestRun(u, d)) return;
    if (u.guests.length > 0 || u.acting || u.visiting || u.dead) {
      // Guests from the same tap (Timmy, Randy, Butters) can queue for a while; Cartman waits for his turn instead of giving up.
      if (tries < 60) later(() => bonedAfterTimmy(u, d, tries + 1), 500, u);
      return;
    }
    if (u.data && onScreen(u) && canVisit(u, 'cartman', 'boned', 14000)) {
      const runs = plotRuns(u.svg, u.data);
      const here = runAt(runs, d, 4);
      if (here?.conc && recordLine('scale')) {
        visit(u, 'cartman', 'boned', { x: d.x, y: d.y }, bonedCaption(cn, here));
        voice('fat');
      }
    }
  }
  function plotMoment(u: Unit, d: Dot) {
    if (!u.data) return false;
    if (canVisit(u, 'cartman', 'boned', 14000)) {
      const runs = plotRuns(u.svg, u.data);
      const most = Math.max(0, ...runs.map((r) => r.conc ?? 0));
      // Any run among the widest quarter of the plot (legend, filter and zoom changes all feed `runs`; the very top point belongs to Timmy).
      const here = runAt(runs, d, 4);
      if (here?.conc && here.conc >= Math.max(256, most * 0.25) && recordLine('scale')) {
        visit(u, 'cartman', 'boned', { x: d.x, y: d.y }, bonedCaption(cn, here));
        voice('fat');
        return true;
      }
    }
    const goal = u.data.goal;
    if (goal && (u.moments?.slave ?? 0) < Date.now() - 16000) {
      const runs = plotRuns(u.svg, u.data),
        ranked = seriesRanks(runs, goal),
        last = ranked.at(-1),
        lead = ranked[0];
      if (
        ranked.length >= 3 &&
        last &&
        lead &&
        runAt(runs, d, 4) === last &&
        guest(
          u,
          'mr-slave',
          d,
          lastPlaceCaption(cn, last, lead, ranked.length),
          false,
          undefined,
          true,
        )
      ) {
        (u.moments ??= {}).slave = Date.now();
        return true;
      }
    }
    if (canVisit(u, 'kyle', 'ski', 15000)) {
      const line = u.data.lines.find((l) => l.id === d.series);
      const trail = line?.trail.toSorted((a, b) => a.x - b.x) ?? [];
      const runs = plotRuns(u.svg, u.data).filter((r) => r.series === d.series);
      if (trail.length >= 4 && runs.length > 0) {
        let near = 0;
        trail.forEach((v, i) => {
          if (
            Math.hypot(v.x - d.x, v.y - d.y) <
            Math.hypot(trail[near]!.x - d.x, trail[near]!.y - d.y)
          )
            near = i;
        });
        const from =
          trail[
            near > trail.length / 2 ? Math.max(0, near - 4) : Math.min(trail.length - 1, near + 4)
          ]!;
        visit(u, 'kyle', 'ski', { x: d.x, y: d.y }, skiCaption(cn, runs[0]!.hw, runs), {
          art: 'kyle-ski',
          from,
        });
        return true;
      }
    }
    return false;
  }
  /** Mr. Mackey stands by the slowest first token on the plot; ManBearPig by the fastest one. */
  function dataMoment(u: Unit, d: Dot) {
    if (!u.data || u.acting || u.dead) return false;
    const runs = plotRuns(u.svg, u.data);
    if (runs.length < 5) return false;
    const here = runAt(runs, d, 4);
    if (!here) return false;
    const slowest = runs.reduce<PlotRun | undefined>(
      (q, r) => (r.ttft && (!q || r.ttft > (q.ttft ?? 0)) ? r : q),
      undefined,
    );
    const now = Date.now();
    if (here === slowest && here.ttft && now - (u.moments?.slow ?? 0) > 16000) {
      if (!guest(u, 'mackey', d, slowCaption(cn, here, runs.length), false, undefined, true))
        return false;
      (u.moments ??= {}).slow = now;
      voice('mackey');
      return true;
    }
    const fastest = runs.reduce<PlotRun | undefined>(
      (q, r) => (r.ttft && (!q || r.ttft < (q.ttft ?? Infinity)) ? r : q),
      undefined,
    );
    if (here === fastest && here.ttft && now - (u.moments?.fast ?? 0) > 16000) {
      if (!guest(u, 'manbearpig', d, fastCaption(cn, here, runs.length), false, undefined, true))
        return false;
      (u.moments ??= {}).fast = now;
      return true;
    }
    return false;
  }
  /** Towelie turns up on a chart nobody has touched for a while and counts what is on it. */
  function towelieIdle(u: Unit) {
    if (!u.data || u.acting || !onScreen(u)) return;
    const runs = plotRuns(u.svg, u.data).length,
      lines = new Set(plotRuns(u.svg, u.data).map((r) => r.series)).size;
    if (runs === 0) return;
    guest(
      u,
      'towelie',
      { x: u.data.room.w * 0.86, y: u.data.room.h * 0.2 },
      idleCaption(cn, runs, lines),
      false,
      undefined,
      true,
    );
    voice('towel');
  }
  /** The picker redraws the plot: look the chart up again after it settles, and wait for the visitor to see it. */
  function precisionSoon(tries: number, ms: number) {
    later(() => {
      const u = primary();
      if (!u?.data || u.acting || u.dead) {
        if (tries < 24) precisionSoon(tries + 1, 1000);
        return;
      }
      precisionCheck(u);
    }, ms);
  }
  function precisionCheck(u: Unit) {
    if (!u.data || Date.now() - (u.moments?.precision ?? 0) < 6000) return;
    // The picker closes on a choice, so read the chips the stock control shows in its field.
    const picked = [
      ...(document
        .querySelector('[data-testid="precision-multiselect"]')
        ?.querySelectorAll('[data-slot="select-chip"] > span:first-child') ?? []),
    ]
      .map((n) => n.textContent?.trim().replaceAll(/\s+/g, ' ') ?? '')
      .filter(Boolean);
    if (picked.length === 0) return;
    const runs = plotRuns(u.svg, u.data);
    const top = u.data.dots.reduce<Dot | undefined>((q, v) => (!q || v.y < q.y ? v : q), undefined);
    (u.moments ??= {}).precision = Date.now();
    guest(
      u,
      'pc-principal',
      top ?? { x: u.data.room.w * 0.6, y: u.data.room.h * 0.3 },
      precisionCaption(cn, picked.join(' + '), runs.length),
      false,
      undefined,
      true,
    );
  }
  function showSighting(u: Unit) {
    const pending = sighting;
    if (
      !pending ||
      performance.now() < pending.after ||
      pending.path !== location.pathname ||
      pending.title !== u.model ||
      u.acting ||
      u.guests.some((g) => g.dataset.chartCast === 'chef') ||
      !onScreen(u)
    )
      return;
    const figure = u.svg.closest('figure');
    if (pending.figure?.isConnected && pending.figure !== figure) return;
    if (figure?.querySelector('h2')?.textContent !== pending.title) return;
    const leader = u.data?.lines[0];
    const path: XY[] = leader?.trail.length
      ? leader.trail
      : (u.data?.dots ?? []).map((d) => ({ x: d.x, y: d.y }));
    if (path.length === 0) return;
    const bounds = u.box.getBoundingClientRect();
    const seen = path.filter((p) => bounds.top + p.y > 95 && bounds.top + p.y < innerHeight);
    const tracks = (seen.length > 0 ? seen : path)
      .toSorted((a, b) => a.x - b.x)
      .filter((_, i, all) => all.length <= 10 || i % Math.ceil(all.length / 10) === 0);
    const title = leader ? nameOf(u, leader.id) : u.model;
    const appeared = guest(
      u,
      'manbearpig',
      tracks.at(-1)!,
      cn(
        `I'm super cereal! ManBearPig tracks on ${title}.`,
        `我是认真的！${title} 线上发现人熊猪的足迹。`,
      ),
      false,
      tracks,
      true,
    );
    if (appeared) sighting = undefined;
  }
  function revive(u: Unit) {
    u.action++;
    u.acting = null;
    u.dead = false;
    delete u.box.dataset.cause;
    delete u.box.dataset.phase;
    delete u.box.dataset.idleCase;
    hide(u.prop, u.rats);
    const k = u.kids.get('kenny');
    if (k?.seat) {
      k.body.getAnimations().forEach((a) => a.cancel());
      k.body.hidden = false;
      placeKid(k, k.seat);
    }
  }
  const busFile = 'south-park-first-bus';
  const kennyClips: Clip[] = ['kenny', 'kenny-b', 'kenny-c'];
  let kennyTurn = 0;
  let repinClickAt = 0;
  function incident(
    u: Unit,
    id: Cause,
    point?: XY,
    label?: string,
    oldSeat?: Seat,
    idleProp?: IdleProp,
    note?: string,
  ): boolean {
    if (
      !onScreen(u) ||
      !u.data ||
      u.box.closest('[aria-hidden=true][inert]') ||
      document.querySelector('[role="dialog"][data-state="open"]')
    )
      return false;
    const k = u.kids.get('kenny')!,
      s = oldSeat ?? k.seat;
    if (!s) return false;
    if (u.acting || u.dead) {
      if (!idleProp && u.box.dataset.cause !== id)
        u.queuedCase = { id, point, label, oldSeat, note };
      return false;
    }
    revive(u);
    if (oldSeat) placeKid(k, oldSeat);
    hideGuests(u, true);
    const uid = ++u.action;
    u.acting = id;
    lastActivity = Date.now();
    if (!idleProp) logChartCase(id);
    recordDeath();
    u.box.dataset.cause = id;
    u.box.dataset.phase = 'impact';
    u.box.dataset.victimSeries = s.series;
    const a = { x: s.x + s.w / 2, y: s.y + s.h * 0.55 },
      p = point ?? s.foot,
      base = xy(s.x, s.y),
      prop = u.prop;
    prop.hidden = false;
    prop.dataset.prop = idleProp ?? id;
    if (idleProp) u.box.dataset.idleCase = idleProp;
    prop.textContent =
      !idleProp && (id === 'label' || id === 'leader')
        ? `${label ?? nameOf(u, s.series)}${id === 'leader' ? ' ▲' : ''}`
        : !idleProp && id === 'log'
          ? 'LOG'
          : id === 'stamp' || idleProp === 'proof'
            ? 'PNG'
            : id === 'rewind'
              ? '↶'
              : id === 'zh'
                ? cn('中', 'EN')
                : id === 'metric'
                  ? '⇅'
                  : !idleProp && id === 'lost'
                    ? '404'
                    : null;
    prop.style.setProperty('--sp-seat-ink', s.color);
    const end = { x: a.x - (id === 'label' ? 18 : 13), y: a.y - 10 },
      start = id === 'shove' ? (u.kids.get('cartman')?.seat ?? p) : p;
    prop.style.transform = xy(end.x, end.y);
    const from =
      id === 'label' || id === 'stamp' || id === 'zh' || id === 'leader' || id === 'log'
        ? xy(start.x, Math.min(start.y, s.y - 34))
        : id === 'rewind'
          ? xy(u.data.room.w - 25, s.y)
          : xy(start.x, start.y);
    slide(
      u,
      prop,
      [
        { transform: from, opacity: 0.25 },
        { transform: xy(end.x, end.y), opacity: 1, offset: 0.57 },
        { transform: xy(end.x, end.y), opacity: 1 },
      ],
      780,
    );
    const poseFor: Record<Cause, string> = {
      repin: 'translateY(-2px) rotate(-82deg) scale(.82,.5)',
      metric: 'translateY(-4px) rotate(180deg) scale(.86,.62)',
      zh: 'translateY(12px) scale(1.2,.18)',
      empty: 'translateY(16px) scale(.8,.38)',
      lost: 'rotate(-78deg) scale(.9,.62)',
      drop: 'translateY(8px) rotate(75deg)',
      label: 'rotate(-12deg) scaleY(.35)',
      crosshair: 'rotate(-64deg) scale(.88,.74)',
      squeeze: 'scale(.47,.91) rotate(6deg)',
      redraw: 'skewX(-28deg) scaleY(.65)',
      pin: 'rotate(12deg) scaleY(.29)',
      shove: 'translate(8px,3px) rotate(68deg)',
      rewind: 'rotate(-92deg) scaleX(.68)',
      stamp: 'translateY(12px) scale(1.28,.14)',
      leader: 'rotate(-14deg) scaleY(.31)',
      zoom: 'translateY(6px) scale(.34,.95) rotate(-4deg)',
      log: 'translateY(14px) scale(1.45,.2)',
      bus: 'translateY(8px) scale(1.3,.3)',
    };
    let pose = poseFor[id];
    const miss = Math.min(65, Math.max(6, u.data.room.h - s.y - s.h));
    let held = id === 'drop' ? `${xy(s.x + 8, s.y + miss)} rotate(88deg)` : `${base} ${pose}`;
    slide(
      u,
      k.body,
      [
        { transform: base },
        { transform: `${base} rotate(-7deg)`, offset: 0.28 },
        {
          transform:
            id === 'drop' ? `${xy(s.x - 4, s.y + miss * 0.45)} rotate(40deg)` : `${base} ${pose}`,
          offset: 0.56,
        },
        {
          transform: id === 'drop' ? `${xy(s.x + 8, s.y + miss)} rotate(88deg)` : `${base} ${pose}`,
        },
      ],
      1400,
    );
    let busEnds = 0;
    if (id === 'bus') {
      // The bus drives the whole width of the plot along Kenny's line and keeps going.
      const w = 150,
        h = 48,
        y = Math.max(0, s.y + s.h - h + 3),
        fromX = Math.max(-w - 10, s.x - 390),
        toX = u.data.room.w + 8,
        speed = Math.max(0.14, (s.x + s.w / 2 - w / 2 + 14 - fromX) / 780);
      busEnds = Math.min(5200, (toX - fromX) / speed);
      prop.style.transform = xy(s.x + s.w / 2 - w / 2, y);
      if (!reduced.matches && !document.hidden) {
        for (const q of prop.getAnimations()) q.cancel();
        prop.animate([{ transform: xy(fromX, y) }, { transform: xy(toX, y) }], {
          duration: busEnds,
          easing: 'linear',
          fill: 'none',
        });
      }
    }
    if (id === 'shove' && !reduced.matches) {
      const c = u.kids.get('cartman')!,
        top = c.seat;
      if (top) {
        const side = top.x < u.data.room.w / 2 ? 1 : -1;
        const clash = Math.max(2, Math.min(u.data.room.w - s.w - 2, top.x + side * top.w * 0.69));
        const y = Math.max(2, top.y + top.h - s.h);
        prop.hidden = true;
        slide(
          u,
          k.body,
          [
            { transform: base },
            { transform: `${xy(clash, y - 9)} rotate(-7deg)`, offset: 0.32 },
            { transform: xy(clash, y), offset: 0.48 },
            {
              transform: `${xy(clash + side * 20, y + 12)} rotate(${side * 62}deg)`,
              offset: 0.66,
            },
            { transform: `${base} rotate(${side * 76}deg)` },
          ],
          1400,
        );
        held = `${base} rotate(${side * 76}deg)`;
        slide(
          u,
          c.body,
          [
            { transform: xy(top.x, top.y) },
            {
              transform: `${xy(top.x - 3 * side, top.y)} rotate(${-7 * side}deg)`,
              offset: 0.38,
            },
            {
              transform: `${xy(top.x + side * 13, top.y - 2)} rotate(${side * 11}deg)`,
              offset: 0.51,
            },
            { transform: xy(top.x, top.y) },
          ],
          960,
        );
      }
    }
    // After the hit he stays where it left him, so the cause and the result can both be read.
    k.body.style.transform = held;
    recordLine('kenny');
    const causeLine =
      idleProp === 'school-bus'
        ? cn('Mrs. Crabtree missed the stop.', '克拉布特里太太错过了车站。')
        : idleProp === 'town-sign'
          ? cn('The town sign fell on him.', '镇牌倒在他身上了。')
          : idleProp === 'visitors'
            ? cn('The visitors took the wrong kid.', '外星访客带错孩子了。')
            : idleProp === 'gnomes'
              ? cn('Phase one: collect Kenny.', '第一步：收集肯尼。')
              : idleProp === 'kitty'
                ? cn('Kitty found the parka.', '猫咪发现了连帽衫。')
                : idleProp === 'proof'
                  ? cn('The proof press slipped.', '校样印机滑了。')
                  : idleProp === 'ice'
                    ? cn('The snowbank froze solid.', '雪堆冻成了冰。')
                    : cn(chartCases[id][1], chartCases[id][2]);
    voice(kennyClips[kennyTurn++ % kennyClips.length]!);
    text(
      u,
      'stan',
      cn(COUNTY_LINES.kenny[0], COUNTY_LINES.kenny[1]),
      1600,
      note ? `${causeLine} ${note}` : causeLine,
      'front',
    );
    const run = (ms: number, fn: () => void) =>
      later(
        () => {
          if (u.action === uid) fn();
        },
        ms,
        u,
      );
    // A flattened Kenny stays on the plot's paper: a pose that ends below its bottom edge is lifted back.
    if (id !== 'drop' && id !== 'shove')
      run(1480, () => {
        if (u.dead) return;
        const r = k.body.getBoundingClientRect(),
          over = r.bottom - (u.box.getBoundingClientRect().bottom - 3);
        if (over <= 0 || r.height === 0) return;
        pose = `translateY(${-Math.round(over)}px) ${pose}`;
        held = `${base} ${pose}`;
        k.body.style.transform = held;
      });
    if (id !== 'bus' && id !== 'shove')
      run(1000, () => {
        if (prop.hidden || !u.data) return;
        const pw = prop.offsetWidth || 40,
          ph = prop.offsetHeight || 20,
          right = s.x + s.w + 8 + pw < u.data.room.w,
          aside = {
            x: right ? s.x + s.w + 8 : Math.max(2, s.x - pw - 8),
            y: cut(s.y + s.h - ph, 2, u.data.room.h - ph - 2),
          };
        slide(
          u,
          prop,
          [
            { transform: xy(end.x, end.y) },
            { transform: xy(aside.x, aside.y - 16), offset: 0.45 },
            { transform: xy(aside.x, aside.y) },
          ],
          520,
        );
        prop.style.transform = xy(aside.x, aside.y);
      });
    run(id === 'bus' ? 2700 : 2800, () => {
      u.box.dataset.phase = 'rats';
      if (id !== 'bus') u.prop.hidden = true;
      const r = u.rats;
      r.hidden = false;
      const dest = {
        x: s.x < u.data!.room.w / 2 ? u.data!.room.w - 43 : 3,
        y: u.data!.room.h - 21,
      };
      r.style.width = '41px';
      r.style.height = '21px';
      r.style.transform = xy(dest.x, dest.y);
      const via = xy(s.x, dest.y);
      slide(
        u,
        r,
        [
          { transform: xy(s.x, s.y + s.h - 14) },
          { transform: via, offset: 0.32 },
          { transform: xy(dest.x, dest.y) },
        ],
        1520,
      );
      slide(
        u,
        k.body,
        [
          { transform: `${base} ${pose}` },
          {
            transform: `${xy(s.x, dest.y - 22)} rotate(76deg) scale(.6)`,
            offset: 0.32,
          },
          {
            transform: `${xy(dest.x, dest.y - 22)} rotate(76deg) scale(.6)`,
            opacity: 0.15,
          },
        ],
        1520,
      );
      text(u, 'kyle', cn('You bastards!', '你们这群混蛋！'), 1850);
    });
    run(id === 'bus' ? 4250 : 4350, () => {
      u.dead = true;
      hide(k.body, k.thread);
      u.rats.hidden = true;
      u.box.dataset.phase = 'filed';
    });
    if (id === 'bus') run(busEnds + 60, () => (u.prop.hidden = true));
    run(id === 'bus' ? 5150 : 5250, () => {
      u.acting = null;
    });
    if (id === 'metric' && !idleProp)
      run(5310, () => {
        if (!recordLine('chef')) return;
        const at = u.kids.get('kenny')?.seat;
        guest(
          u,
          'chef',
          at?.foot ?? { x: u.data?.room.w ?? 0, y: u.data?.room.h ?? 0 },
          cn(COUNTY_LINES.chef[0], COUNTY_LINES.chef[1]),
          false,
          undefined,
          true,
        );
        voice('chef');
      });
    run(id === 'bus' ? 5600 : 5700, () => {
      if (!u.dead) return;
      revive(u);
      rest(u, true);
      walkIn(u);
      const q = u.queuedCase;
      delete u.queuedCase;
      if (q)
        later(() => incident(u, q.id, q.point, q.label, q.oldSeat, undefined, q.note), 2600, u);
    });
    return true;
  }
  /** Kenny comes back from the plot edge to his line, muffled and unbothered. */
  function walkIn(u: Unit) {
    const k = u.kids.get('kenny'),
      s = k?.seat;
    if (!k || !s || !u.data) return;
    const fromLeft = s.x + s.w / 2 < u.data.room.w / 2,
      x0 = fromLeft ? 2 : u.data.room.w - s.w - 2;
    const hop = (f: number) => xy(x0 + (s.x - x0) * f, s.y - (f > 0 && f < 1 ? 5 : 0));
    k.image.style.transform = fromLeft ? '' : 'scaleX(-1)';
    slide(
      u,
      k.body,
      [0, 0.2, 0.4, 0.6, 0.8, 1].map((f) => ({ transform: hop(f), offset: f })),
      1700,
    );
    const mumble = (tries = 0) => {
      k.image.style.transform = '';
      if (u.dead) return;
      if (u.toastDue && tries < 60) {
        later(() => mumble(tries + 1), 400, u);
        return;
      }
      text(
        u,
        'kenny',
        cn("Mmph mmph mmph! (I'm fine.)", '唔唔唔！（我没事。）'),
        2600,
        undefined,
        'front',
      );
      voice(kennyClips[kennyTurn++ % kennyClips.length]!);
    };
    later(() => mumble(), 1750, u);
  }
  /** Timmy rolls out of the peak sample and along its frontier, shouting his name. */
  function rollTimmy(u: Unit, d: Dot) {
    if (!u.data || u.acting || !onScreen(u) || Date.now() - (u.timmyAt ?? 0) < 12000) return;
    if (!recordLine('timmy')) return;
    u.timmyAt = Date.now();
    const line = u.data.lines.find((l) => l.id === d.series) ?? u.data.lines[0];
    const own: XY[] = line?.trail.length
      ? line.trail
      : u.data.dots.filter((v) => v.series === d.series).map((v) => ({ x: v.x, y: v.y }));
    const way = d.x < u.data.room.w / 2 ? 1 : -1;
    const tracks = [{ x: d.x, y: d.y }, ...own.toSorted((a, b) => way * (a.x - b.x))]
      .filter((_, i, all) => all.length <= 10 || i % Math.ceil(all.length / 10) === 0)
      .slice(0, 10);
    guest(
      u,
      'timmy',
      d,
      cn(COUNTY_LINES.timmy[0], COUNTY_LINES.timmy[1]),
      false,
      tracks.length > 1 ? tracks : undefined,
      true,
    );
    voice('timmy');
  }
  function askMrHat(u: Unit, seriesId: string) {
    if (!u.data || u.acting || !onScreen(u) || !recordLine('hat')) return;
    const line = u.data.lines.find((l) => owns(seriesId, l.id));
    const at = line?.trail.at(-1) ?? {
      x: u.data.room.w * 0.6,
      y: u.data.room.h * 0.3,
    };
    guest(
      u,
      'mr-garrison',
      at,
      cn(COUNTY_LINES.hat[0], COUNTY_LINES.hat[1]),
      false,
      undefined,
      true,
    );
    voice('hat');
  }
  function twins(u: Unit) {
    if (!u.data || u.acting || !onScreen(u) || !recordLine('pfft')) return;
    const at = { x: u.data.room.w * 0.7, y: u.data.room.h * 0.3 };
    guest(u, 'terrance', at, undefined, false, undefined, true);
    guest(
      u,
      'phillip',
      { x: at.x + 30, y: at.y },
      cn(COUNTY_LINES.pfft[0], COUNTY_LINES.pfft[1]),
      true,
      undefined,
      true,
    );
    window.dispatchEvent(new CustomEvent('sp-cast-cue', { detail: 'pfft' }));
  }
  /** Terrance and Phillip with the shipment count, read from the runs on the plot. */
  function canada(u: Unit, at?: XY) {
    if (!u.data || u.acting || !onScreen(u)) return;
    const n = u.data.dots.length;
    const p = at ?? { x: u.data.room.w * 0.7, y: u.data.room.h * 0.3 };
    guest(u, 'terrance', p, undefined, false, undefined, true);
    guest(
      u,
      'phillip',
      { x: p.x + 30, y: p.y },
      cn(
        `Shipping ${n} measured ${n === 1 ? 'run' : 'runs'} to Canada.`,
        `把 ${n} 次实测运往加拿大。`,
      ),
      true,
      undefined,
      true,
    );
  }
  function lost(u: Unit, note?: string) {
    const k = u.kids.get('cartman'),
      s = k?.seat;
    if (!k || !s || !u.data) return;
    u.sulk = true;
    u.box.dataset.cartman = 'going-home';
    // He swears at losing the lead first, then storms off; both wait their turn behind Kenny's lines.
    u.cartmanAt = Date.now();
    u.hold = { who: 'cartman', until: performance.now() + 2800 };
    later(() => sayNext(u), 2850, u);
    if (recordLine('damn')) {
      // A caption of the swear stands ahead of the ordinary lines, so the queue cannot push it out
      // and Timmy's toast (which waits for it) follows it.
      const words = cn(COUNTY_LINES.damn[0], COUNTY_LINES.damn[1]);
      u.damnAt = Date.now();
      u.damnWords = words;
      shownAt.delete(words);
      text(u, 'cartman', words, 2200, note, true);
      voice('damn');
    }
    later(
      () => {
        if (!recordLine('home')) return;
        text(u, 'cartman', cn(COUNTY_LINES.home[0], COUNTY_LINES.home[1]), 2600, note, true);
        voice('home');
      },
      2300,
      u,
    );
    slide(
      u,
      k.body,
      [
        { transform: xy(s.x, s.y) },
        { transform: `${xy(s.x + 14, s.y - 3)} rotate(6deg)`, offset: 0.2 },
        { transform: `${xy(u.data.room.w + 15, s.y)} rotate(-5deg)` },
      ],
      850,
    );
    later(
      () => {
        rest(u, true);
        u.box.dataset.cartman = 'second-line';
      },
      870,
      u,
    );
  }
  /** On a visitor's first chart the school bus drives over the plot along Kenny's line; once per browser, only when the chart is idle. */
  function busCrossing(u: Unit, tries = 0) {
    let seen = false;
    try {
      seen = localStorage.getItem(busFile) === '1';
    } catch {}
    if (seen || !u.svg.isConnected) return;
    const quiet = Date.now() - lastActivity > 6000;
    const s = u.kids.get('kenny')?.seat;
    if (!u.data || !s || u.acting || u.dead || !onScreen(u) || !quiet) {
      if (tries < 30) later(() => busCrossing(u, tries + 1), 1500, u);
      return;
    }
    const runs = u.data.dots.length;
    if (
      !incident(
        u,
        'bus',
        undefined,
        undefined,
        undefined,
        undefined,
        cn(`${runs} runs on the plot`, `图上共 ${runs} 次运行`),
      )
    ) {
      if (tries < 30) later(() => busCrossing(u, tries + 1), 1500, u);
      return;
    }
    try {
      localStorage.setItem(busFile, '1');
    } catch {}
    later(
      () => {
        if (u.acting || !onScreen(u)) return;
        recordLine('crap');
        text(
          u,
          'stan',
          cn(COUNTY_LINES.crap[0], COUNTY_LINES.crap[1]),
          2400,
          cn('Bus driver', '校车司机'),
        );
        voice('crap');
      },
      5300,
      u,
    );
  }
  /** Log Scale redraws the y axis: Kenny is flattened by it, Cartman does what he wants on the leader line. */
  function logToggle(u: Unit) {
    if (!u.data || !onScreen(u)) return;
    const range = axisRange(u.svg),
      lead = leaderOf(u.data),
      s = u.kids.get('kenny')?.seat;
    if (!u.acting && !u.dead)
      incident(
        u,
        'log',
        s ? { x: s.foot.x, y: 0 } : undefined,
        undefined,
        undefined,
        undefined,
        range,
      );
    cartmanSays(u, 'whatever', lead ? `${nameOf(u, lead)} · ${range}` : range, u.acting ? 4100 : 0);
  }
  /** Plotted runs of a series, from the data and the legend state. */
  const runsOn = (u: Unit, id: string) => {
    const f = u.data?.facts?.find((v) => v.id === id);
    return f
      ? f.runs
      : u.data?.facts
        ? 0
        : (u.data?.dots.filter((v) => v.series === id).length ?? 0);
  };
  /** Cartman's recorded lines about the leader line he stands on; the note is read from the plotted data. `still` re-checks, when the line is finally said, that the note is still true. */
  function cartmanSays(
    u: Unit,
    key: 'damn' | 'whatever' | 'hate',
    note: string,
    wait = 0,
    still?: () => boolean,
  ) {
    // A line that lands while Kenny is mid-incident or Cartman has just spoken waits for the gap
    // instead of being dropped; it gives up after about eleven seconds.
    const fire = (tries = 0) => {
      if (!u.data || !u.svg.isConnected || (still && !still())) return;
      // His swear about the lost lead is a caption, not a walk: it does not wait for Kenny's incident to end, and it
      // stands ahead of the ordinary lines so Timmy's toast always follows it.
      const swear = key === 'damn';
      if (
        !onScreen(u) ||
        (u.acting && !swear) ||
        (!swear && Date.now() - (u.cartmanAt ?? 0) < 6000)
      ) {
        if (tries < 22) later(() => fire(tries + 1), 500, u);
        return;
      }
      u.cartmanAt = Date.now();
      const words = cn(COUNTY_LINES[key][0], COUNTY_LINES[key][1]);
      if (swear) {
        u.damnAt = Date.now();
        u.damnWords = words;
        shownAt.delete(words);
      }
      recordLine(key);
      text(u, 'cartman', words, 4200, note, swear);
      voice(key);
    };
    if (wait > 0) later(() => fire(), wait, u);
    else fire();
  }
  /** A series other than the old leader now tops the plot: Kenny is struck, Timmy toasts it, Cartman swears. */
  function newLeader(u: Unit, sulked: boolean) {
    const lead = leaderOf(u.data);
    if (!u.data || !lead || !onScreen(u) || Date.now() - (u.leaderAt ?? 0) < 9000) return;
    u.leaderAt = Date.now();
    const name = nameOf(u, lead),
      runs = runsOn(u, lead),
      range = axisRange(u.svg),
      note =
        runs > 0
          ? cn(`${name} leads · ${runs} runs`, `${name} 领跑 · ${runs} 次运行`)
          : cn(`${name} leads · ${range}`, `${name} 领跑 · ${range}`),
      s = u.kids.get('kenny')?.seat;
    if (!u.acting && !u.dead)
      incident(
        u,
        'leader',
        s ? { x: s.foot.x, y: 0 } : undefined,
        name,
        undefined,
        undefined,
        note,
      );
    const wait = u.acting ? 6000 : 300;
    const startedAt = Date.now();
    // Timmy's toast is queued behind Cartman's swear: it waits until that line has been up for its full
    // time, then until Kenny is free and the chart is on screen, and it is never dropped silently.
    // Both lines name this leader, so each is dropped if another series has taken the lead by the time it would show.
    const stillLeads = () => Boolean(u.data && u.svg.isConnected && leaderOf(u.data) === lead);
    const toast = (tries = 0) => {
      const now = u.data?.lines.find((l) => l.id === lead);
      if (!u.data || !now || !stillLeads()) {
        u.toastDue = false;
        return;
      }
      // The swear is either already up (sulked: it was said as the lead changed) or fires within a few
      // seconds; without one the toast goes ahead after twelve seconds.
      const swore = (u.damnAt ?? 0) >= startedAt - 1500;
      const heard = shownAt.get(u.damnWords ?? '');
      const cartmanDone =
        Date.now() - startedAt > (swore ? 24000 : 12000) ||
        (swore && heard !== undefined && performance.now() - heard >= 1800);
      if (!onScreen(u) || u.acting || !cartmanDone) {
        if (tries < 60) later(() => toast(tries + 1), 400, u);
        else u.toastDue = false;
        return;
      }
      const at = now.trail.at(-1) ?? {
        x: u.data.room.w * 0.8,
        y: u.data.room.h * 0.3,
      };
      if (
        guest(
          u,
          'timmy',
          at,
          cn(`Timmy! ${name} takes the lead.`, `提米！${name} 登上榜首。`),
          false,
          undefined,
          true,
        )
      ) {
        u.toastDue = false;
        recordLine('timmy');
        voice('timmy');
      } else if (tries < 60) later(() => toast(tries + 1), 400, u);
      else u.toastDue = false;
    };
    u.toastDue = true;
    later(() => toast(), wait + 2900, u);
    if (!sulked) cartmanSays(u, 'damn', note, 3200, stillLeads);
  }
  /** The new frontier waits for the chart to be on screen and Kenny to be free; it is never dropped silently. */
  function tryRedraw(u: Unit) {
    if (!u.awaitingRedraw) return;
    if (Date.now() > u.awaitingRedraw) {
      u.awaitingRedraw = undefined;
      return;
    }
    if (!u.data || u.acting || u.dead || !onScreen(u)) return;
    if (incident(u, 'redraw', u.data.lines[0]?.trail[0] ?? u.data.dots[0]))
      u.awaitingRedraw = undefined;
  }
  /** Kenny is cut down on the run whose P90 first-token time is the worst on the plot (not the slowest median, which Mr. Mackey owns). */
  /** The note for the run with the worst P90 first-token time, when `d` is that run (null otherwise). */
  function tailFor(u: Unit, d: Dot) {
    if (!u.data || Date.now() - (u.moments?.tail ?? 0) < 16000) return null;
    const runs = plotRuns(u.svg, u.data);
    if (runs.length < 5) return null;
    const worst = runs.reduce<PlotRun | undefined>(
        (q, r) => (r.p90 && (!q || r.p90 > (q.p90 ?? 0)) ? r : q),
        undefined,
      ),
      slowest = runs.reduce<PlotRun | undefined>(
        (q, r) => (r.ttft && (!q || r.ttft > (q.ttft ?? 0)) ? r : q),
        undefined,
      );
    if (!worst || worst === slowest || runAt(runs, d, 4) !== worst) return null;
    return tailNote(cn, worst, runs.filter((r) => r.p90).length);
  }
  function tailKill(u: Unit, d: Dot) {
    if (u.acting || u.dead) return false;
    const note = tailFor(u, d);
    if (!note || !incident(u, 'crosshair', d, undefined, undefined, undefined, note)) return false;
    (u.moments ??= {}).tail = Date.now();
    return true;
  }
  /** Randy walks onto what is left after a legend entry is switched off, and reads the new count off the plot. `stillOff` re-checks the entry is still off when he arrives. */
  function randyFoul(u: Unit, at: XY, name: string, gone: number, stillOff: () => boolean) {
    if (!u.data || !stillOff() || !recordLine('foul')) return;
    const left = liveRuns(u.svg);
    if (left === 0) return;
    guest(
      u,
      'randy',
      at,
      `${cn(COUNTY_LINES.foul[0], COUNTY_LINES.foul[1])} ${filterNote(cn, name, gone, left)}`,
      false,
      undefined,
      true,
    );
  }
  /** Butters, when switching a series on pushes another series down the ranking (best run first under the chart's goals). He steps in as soon as the chart is free of an incident. */
  function butterRank(u: Unit, before: PlotRun[], tries = 0) {
    if (!u.svg.isConnected) return;
    if (!u.data || !canVisit(u, 'butters', 'rank', 8000)) {
      if (tries < 100) later(() => butterRank(u, before, tries + 1), 400);
      return;
    }
    const goal = u.data.goal;
    const drop = goal && rankDrop(before, seriesRanks(plotRuns(u.svg, u.data), goal));
    if (drop)
      visit(u, 'butters', 'rank', { x: drop.run.x, y: drop.run.y }, rankDropCaption(cn, drop), {
        front: true,
        hold: 5200,
      });
  }
  /** Randy Marsh, farmer, stands on the best run once the y axis shows tokens per dollar of TCO. */
  const tokensPerDollar = /^y_(?:tokens|outputTokens|inputTokens)PerDollar/u;
  const axisText = (svg?: SVGSVGElement) =>
    [...((svg ?? primary()?.svg)?.querySelectorAll('text') ?? [])]
      .map((t) => t.textContent)
      .join('|');
  function tryTegridy(u: Unit) {
    const w = tegridyWait;
    if (!w) return;
    if (Date.now() > w.until) {
      tegridyWait = undefined;
      return;
    }
    if (Date.now() < w.from || !u.data || !onScreen(u)) return;
    // Only once the plot has been redrawn for the newly chosen axis (its labels differ from those at the click).
    const now = axisText(u.svg);
    const goals = readStockGoals();
    if (now === w.seen || !goals?.maximizeY || !tokensPerDollar.test(goals.yKey)) return;
    tegridyWait = undefined;
    whenFree(
      u,
      () => {
        if (!u.data) return;
        const runs = plotRuns(u.svg, u.data).filter((r) => r.val),
          best = seriesRanks(runs, goals)[0];
        if (!best || runs.length < 2) return;
        guest(
          u,
          'farmer-randy',
          best,
          tegridyCaption(cn, best, runs.length),
          false,
          undefined,
          true,
        );
      },
      900,
    );
  }
  function tryMetric(u: Unit) {
    const w = metricWait;
    if (!w) return;
    if (Date.now() > w.until) {
      metricWait = undefined;
      return;
    }
    if (Date.now() < w.from || !u.data || u.acting || u.dead || !onScreen(u)) return;
    const s = u.kids.get('kenny')?.seat;
    if (incident(u, 'metric', s ? { x: s.x, y: 0 } : undefined)) metricWait = undefined;
  }
  function measure(u: Unit) {
    if (
      !u.svg.isConnected ||
      (!u.view && !(beforeTitle && pendingFilter > Date.now())) ||
      forced.matches ||
      document.hidden
    )
      return;
    u.last = performance.now();
    const paper = readPaper(u.svg, readStockGoals());
    if (!paper) {
      if (!u.box.hidden) {
        u.box.hidden = true;
        syncStage();
      }
      return;
    }
    const parent = u.host.getBoundingClientRect();
    const top = paper.origin.y - parent.top - u.host.clientTop + u.host.scrollTop,
      left = paper.origin.x - parent.left - u.host.clientLeft + u.host.scrollLeft;
    Object.assign(u.box.style, {
      left: `${left}px`,
      top: `${top}px`,
      width: `${paper.room.w}px`,
      height: `${paper.room.h}px`,
    });
    if (u.box.hidden) {
      u.box.hidden = false;
      syncStage();
    }
    const old = beforeLeader || u.leader;
    u.data = paper;
    const next = leaderOf(paper);
    const m = u.svg.closest('figure')?.querySelector('h2')?.textContent ?? '';
    const armed = pendingFilter > Date.now();
    const changed = Boolean((beforeTitle || u.model) && m && m !== (beforeTitle || u.model));
    u.leader = next;
    u.model = m;
    // Cartman goes home only when the series he led is really switched off (no live run anywhere on the
    // plot), read from the data: a legend hover that merely dims it, or a series that outranks it, never does.
    const ledGone = Boolean(old && (paper.on ? !paper.on.has(old) : true));
    const sulked = Boolean(
      old && next && old !== next && ledGone && armed && !u.sulk && onScreen(u),
    );
    if (sulked) {
      beforeLeader = '';
      const name = nameOf(u, next),
        runs = runsOn(u, next);
      lost(
        u,
        runs > 0 ? cn(`${name} leads · ${runs} runs`, `${name} 领跑 · ${runs} 次运行`) : undefined,
      );
    }
    const kenBefore = u.kids.get('kenny')?.seat;
    // With every line zoomed out of the window the boys wait at the bus stop sign on the x axis.
    // A stub of line (a few samples) or a couple of markers is too little to stand on as well.
    const mark = paper.lines.reduce((n, l) => n + l.trail.length, 0);
    const sparse = mark < 9 && paper.dots.length < 4;
    const rich = mark >= 16 || paper.dots.length >= 8;
    const empty = zoomLevel(u.svg) > 1.01 && (sparse || (Boolean(u.staged) && !rich));
    const back = Boolean(u.staged) && !empty;
    if (empty)
      for (const [n, frac] of [
        ['cartman', 0.28],
        ['stan', 0.38],
        ['kyle', 0.62],
        ['kenny', 0.72],
        ['butters', 0.82],
      ] as const) {
        const w = u.kids.get(n);
        if (w) w.want = { frac };
      }
    else if (back) {
      for (const w of u.kids.values()) w.want = undefined;
      // The first restored frame clears whatever was said over the empty plot.
      silence(u);
    }
    if (empty && paper.lines.length > 0)
      u.data = { ...paper, lines: [], dots: [], facts: paper.facts ? [] : null };
    rest(u, false, back);
    if (empty !== Boolean(u.staged) && (empty || back)) {
      u.staged = empty;
      u.stop.hidden = !empty;
      if (empty) {
        u.stop.textContent = cn('BUS STOP', '公交站');
        u.stop.style.transform = xy(paper.room.w * 0.5 - 28, paper.room.h - 51);
        later(
          () => {
            if (u.staged && !u.acting)
              text(u, 'stan', cn("Dude, there's nothing here.", '兄弟，这里什么都没有。'), 3200);
          },
          900,
          u,
        );
      }
    }
    if (
      kenBefore &&
      kenBefore.series !== 'x-axis' &&
      paper.lines.length > 0 &&
      !paper.lines.some((l) => l.id === kenBefore.series) &&
      zoomLevel(u.svg) > 1.01 &&
      !u.acting &&
      !u.dead &&
      onScreen(u)
    ) {
      zoomDeath(u, kenBefore);
    }
    const seen = u.eventLeader;
    if (next) u.eventLeader = next;
    // Zooming or panning re-ranks only what is in view; that is not a new leader in the data.
    if (zoomLevel(u.svg) > 1.01) u.zoomSeen = Date.now();
    if (
      !changed &&
      seen &&
      next &&
      seen !== next &&
      paper.lines.length > 0 &&
      Date.now() - (u.zoomSeen ?? 0) > 2500
    )
      newLeader(u, sulked);
    if (changed && (next || paper.dots.length > 0)) {
      beforeTitle = '';
      u.awaitingRedraw = metricWait ? undefined : Date.now() + 180000;
      sighting = {
        path: location.pathname,
        figure: u.svg.closest('figure'),
        title: m,
        after: performance.now() + 4400,
      };
      window.dispatchEvent(
        new CustomEvent('sp-live-news', {
          detail: {
            headline: m,
            leader: next && nameOf(u, next),
          },
        }),
      );
    }
    tryRedraw(u);
    if (!u.visit && onScreen(u) && paper.lines.length > 0) {
      u.visit = true;
      later(() => busCrossing(u), 4500, u);
      later(
        () => {
          if (!onScreen(u) || u.acting || !u.data) return;
          if (location.pathname.includes('historical')) {
            const d = u.data.dots.toSorted((a, b) => (a.date ?? a.x) - (b.date ?? b.x))[0];
            const who = d?.hw && nameOf(u, d.series);
            if (d)
              guest(
                u,
                'member-berries',
                d,
                cn(`’Member ${who || 'this run'}?`, `记得${who || '这次跑分'}吗？`),
              );
          } else if (document.documentElement.lang.startsWith('zh') || u.chartIndex > 0) {
            canada(u);
          }
        },
        7000,
        u,
      );
    }
  }
  function schedule(u: Unit, settle = false) {
    if (
      !u.svg.isConnected ||
      (!u.view && !(beforeTitle && pendingFilter > Date.now())) ||
      forced.matches
    )
      return;
    if (!u.task)
      u.task = later(
        () => {
          u.task = 0;
          measure(u);
        },
        Math.max(0, 145 - (performance.now() - u.last)),
        u,
      );
    if (settle) {
      cancel(u.trailing, u);
      u.trailing = later(
        () => {
          u.trailing = 0;
          measure(u);
        },
        500,
        u,
      );
    }
  }
  const io = new IntersectionObserver(
    (entries) => {
      for (const e of entries) {
        const u = charts.get(e.target as SVGSVGElement);
        if (!u) continue;
        u.view = e.isIntersecting;
        if (u.view) schedule(u, true);
        else {
          u.hovered = '';
          silence(u);
        }
      }
    },
    { rootMargin: '160px' },
  );
  let scrollWait = 0;
  window.addEventListener(
    'scroll',
    () => {
      if (scrollWait || document.hidden) return;
      scrollWait = window.setTimeout(() => {
        scrollWait = 0;
        for (const u of charts.values()) if (!u.visit && u.view) schedule(u);
      }, 300);
    },
    { passive: true },
  );
  const ro = new ResizeObserver((entries) => {
    for (const e of entries) {
      const u = charts.get(e.target as SVGSVGElement);
      if (u) schedule(u, true);
    }
  });
  function mount(svg: SVGSVGElement) {
    if (charts.has(svg) || svg.closest(excluded) || !(svg.parentElement instanceof HTMLElement))
      return;
    const host = svg.parentElement,
      box = node('div', 'sp-chart-stage no-export');
    box.setAttribute('aria-hidden', 'true');
    box.hidden = true;
    const wasStatic = getComputedStyle(host).position === 'static';
    if (wasStatic) {
      host.classList.add('sp-cast-host');
      released.set(host, (released.get(host) ?? 0) + 1);
    }
    const kids = new Map<Boy, CastKid>();
    for (const n of boys) {
      const body = node('div', 'sp-cast-body'),
        thread = node('i', 'sp-cast-thread'),
        image = img(n);
      body.dataset.chartCast = n;
      body.append(image);
      hide(body, thread);
      box.append(thread, body);
      kids.set(n, { body, image, thread });
    }
    const speech = node('div', 'sp-cast-speech'),
      speech2 = node('div', 'sp-cast-speech'),
      prop = node('i', 'sp-cast-prop'),
      sign = node('i', 'sp-cast-stop'),
      rats = img('rats');
    sign.textContent = cn('BUS STOP', '公交站');
    sign.hidden = true;
    rats.className = 'sp-cast-prop';
    rats.dataset.chartCast = 'rats';
    hide(speech, speech2, prop, rats);
    box.append(sign, prop, rats, speech, speech2);
    host.append(box);
    const u: Unit = {
      svg,
      host,
      box,
      kids,
      data: null,
      observer: new MutationObserver((recs) => {
        if (
          recs.some(
            (r) =>
              r.target instanceof Element &&
              r.target.matches(shape) &&
              !r.target.classList.contains('visible-shape'),
          )
        )
          schedule(u, true);
      }),
      view: false,
      last: -1000,
      task: 0,
      trailing: 0,
      gestureZoom: 1,
      resetUntil: 0,
      picked: null,
      hovered: '',
      hoverTimer: 0,
      acting: null,
      dead: false,
      action: 0,
      sulk: false,
      leader: '',
      model: '',
      temp: new Set(),
      speech,
      speech2,
      prop,
      stop: sign,
      rats,
      guests: [],
      visit: false,
      wasStatic,
      chartIndex: charts.size,
    };
    charts.set(svg, u);
    u.observer.observe(svg, {
      subtree: true,
      attributes: true,
      attributeFilter: [
        'd',
        'transform',
        'data-points-joined',
        'opacity',
        'style',
        'width',
        'height',
      ],
    });
    io.observe(svg);
    ro.observe(svg);
  }
  function unmount(u: Unit) {
    u.observer.disconnect();
    io.unobserve(u.svg);
    ro.unobserve(u.svg);
    for (const t of u.temp) cancel(t);
    u.temp.clear();
    u.box.getAnimations({ subtree: true }).forEach((a) => a.cancel());
    u.box.remove();
    syncStage();
    if (u.wasStatic) {
      const n = (released.get(u.host) ?? 1) - 1;
      if (n) released.set(u.host, n);
      else {
        u.host.classList.remove('sp-cast-host');
        released.delete(u.host);
      }
    }
    charts.delete(u.svg);
    if (hoverUnit === u) hoverUnit = null;
    if (lastVisible === u) lastVisible = null;
  }
  function scan() {
    scanTimer = 0;
    for (const u of charts.values()) if (!u.svg.isConnected) unmount(u);
    if (forced.matches) return;
    for (const svg of document.querySelectorAll<SVGSVGElement>(surfaces)) mount(svg);
    if (route !== location.pathname) {
      route = location.pathname;
      if (sighting?.path !== route) sighting = undefined;
      lastActivity = Date.now();
    }
  }
  const dom = new MutationObserver((rs) => {
    if (scanTimer) return;
    if (
      rs.some((r) =>
        [...r.addedNodes, ...r.removedNodes].some(
          (n) =>
            n instanceof Element &&
            !n.closest('.sp-chart-stage') &&
            (n.matches(surfaces) ||
              (!(n instanceof SVGElement) && n.firstElementChild && n.querySelector(surfaces))),
        ),
      )
    )
      scanTimer = later(scan, 35);
  });
  dom.observe(document.body, { subtree: true, childList: true });
  scan();
  function getUnit(e: Event) {
    const el = e.target instanceof Element ? e.target : null;
    const svg = el?.closest<SVGSVGElement>(surfaces);
    if (svg) return charts.get(svg);
    if (el?.matches('canvas.canvas-point-surface')) {
      const s = el.parentElement?.querySelector<SVGSVGElement>(surfaces);
      if (s) return charts.get(s);
    }
    return undefined;
  }
  function clearHover(u: Unit) {
    u.hovered = '';
    cancel(u.hoverTimer, u);
    for (const { body } of u.kids.values()) delete body.dataset.near;
    for (const g of u.guests) delete g.dataset.near;
  }
  /** What resting on, or tapping, a plotted run sets off: the worst and best points (by the chart's goals), the leader, the data and plot moments. */
  function pointMoments(u: Unit, d: Dot) {
    const goal = u.data!.goal;
    const worst = goal ? (worstOnScreen(u.data!.dots, goal) ?? d) : null;
    if (worst && Math.hypot(worst.x - d.x, worst.y - d.y) < 3) {
      guest(u, 'mr-hankey', worst, cn('Howdy ho!', '嗨哟！'));
      voice('howdy');
      return;
    }
    const peak = goal ? (bestOnScreen(u.data!.dots, goal) ?? d) : null;
    if (
      peak &&
      Math.hypot(peak.x - d.x, peak.y - d.y) < 3 &&
      Date.now() - (u.timmyAt ?? 0) > 12000
    ) {
      // The best point can also be the widest one: Timmy rolls first, then Cartman owns up to being big-boned.
      rollTimmy(u, d);
      bonedAfterTimmy(u, d);
      return;
    }
    if (tailKill(u, d)) return;
    const k = u.kids.get('kenny')?.seat;
    if (d.series === u.leader || (k && Math.abs(k.foot.x - d.x) < 28)) incident(u, 'crosshair', d);
    else if (dataMoment(u, d) || plotMoment(u, d)) return;
    if (d.series === u.leader && Date.now() - (u.hateAt ?? 0) > 20000) {
      u.hateAt = Date.now();
      const n = nameOf(u, d.series),
        runs = runsOn(u, d.series);
      cartmanSays(
        u,
        'hate',
        cn(`${n} · ${runs} runs`, `${n} · ${runs} 次运行`),
        u.acting ? 4100 : 0,
      );
    }
  }
  /** A phone tap pins the run; the moments a hover would raise follow once the pin's own clip is done. */
  function touchMoments(u: Unit, d: Dot, tries = 0) {
    if (!onScreen(u) || !u.data) {
      u.momentDue = undefined;
      return;
    }
    if (u.acting || u.visiting) {
      if (tries < 20) later(() => touchMoments(u, d, tries + 1), 700, u);
      else u.momentDue = undefined;
      return;
    }
    u.momentDue = undefined;
    pointMoments(u, d);
  }
  const onPointer = (e: PointerEvent) => {
    const u = getUnit(e);
    if (hoverUnit && hoverUnit !== u) clearHover(hoverUnit);
    hoverUnit = u ?? null;
    if (!u?.data || !visible(u)) return;
    lastVisible = u;
    const p = local(u, e);
    for (const k of u.kids.values()) {
      const s = k.seat;
      if (s)
        k.body.toggleAttribute(
          'data-near',
          Math.hypot(
            Math.max(s.x - p.x, 0, p.x - s.x - s.w),
            Math.max(s.y - p.y, 0, p.y - s.y - s.h),
          ) < 50,
        );
    }
    for (const g of u.guests) {
      if (g.dataset.spSighting !== undefined) {
        const r = g.getBoundingClientRect();
        g.toggleAttribute(
          'data-near',
          Math.hypot(e.clientX - r.left - r.width / 2, e.clientY - r.top - r.height / 2) < 55,
        );
        continue;
      }
      const a = Number(g.dataset.x),
        b = Number(g.dataset.y);
      g.toggleAttribute(
        'data-near',
        Math.hypot(p.x - a - g.offsetWidth / 2, p.y - b - g.offsetHeight / 2) < 52,
      );
    }
    const d = hit(u, p);
    const id = d ? `${d.series}|${d.x}|${d.y}` : '';
    if (id === u.hovered) return;
    u.hovered = id;
    cancel(u.hoverTimer, u);
    if (!d) return;
    lastActivity = Date.now();
    // A hover that lands while a clip or a visit is playing waits for the clip to end (up to ~8 s) instead of being lost.
    const fire = (tries = 0): void => {
      if (!onScreen(u) || u.hovered !== id) return;
      if (u.acting || u.visiting) {
        if (tries < 12) u.hoverTimer = later(() => fire(tries + 1), 700, u);
        return;
      }
      pointMoments(u, d);
    };
    u.hoverTimer = later(fire, 420, u);
  };
  document.addEventListener('pointermove', onPointer, passive);
  document.addEventListener(
    'pointerdown',
    (e) => {
      if (e.pointerType === 'touch') onPointer(e);
    },
    passive,
  );
  document.addEventListener(
    'pointerout',
    (e) => {
      if (
        hoverUnit &&
        e.relatedTarget instanceof Element &&
        !hoverUnit.host.contains(e.relatedTarget)
      ) {
        clearHover(hoverUnit);
        hoverUnit = null;
      }
    },
    passive,
  );
  function input(e: Event) {
    const t = e.target instanceof Element ? e.target : null;
    if (!t || t.closest('.sp-arcade')) return;
    if (e.type === 'click' && t.closest('[data-testid="language-toggle"]')) {
      translationAt = `${document.documentElement.lang.startsWith('zh') ? 'zh' : 'en'}|${Date.now()}`;
      try {
        sessionStorage.setItem(translationNote, translationAt);
      } catch {}
    }
    if (
      e.type === 'click' &&
      t.closest('[role="option"]') &&
      (t.closest('[role="listbox"]')?.id ?? '-') ===
        document
          .querySelector('[data-testid="precision-multiselect"]')
          ?.getAttribute('aria-controls')
    )
      precisionSoon(0, 1100);
    const u = getUnit(e) ?? primary() ?? [...charts.values()].find((c) => c.data);
    if (!u) return;
    if (e.type === 'click' && t.closest('[data-testid="export-button"]')) {
      const figure = t.closest('figure');
      const unit = [...charts.values()].find((item) => figure?.contains(item.svg)) ?? u;
      printOrder = { unit, until: 0 };
    } else if (e.type === 'click' && t.closest('[data-testid="export-png-button"]')) {
      printOrder = { unit: printOrder?.unit ?? u, until: Date.now() + 30000 };
      const shipper = printOrder.unit;
      // The PNG shows no characters; once the file is on its way the pair ship the runs.
      const until = Date.now() + 24000;
      const ship = () => {
        if (Date.now() > until || !shipper.svg.isConnected) return;
        if (shipper.acting || !shipper.data || !onScreen(shipper)) later(ship, 900, shipper);
        else canada(shipper);
      };
      later(ship, 3400, shipper);
    }
    if (
      e.type === 'click' &&
      t.closest('[data-testid="zoom-reset-button"]') &&
      zoomLevel(u.svg) > 1.01
    ) {
      // The stock reset control (the only phone path back to the full range): ManBearPig shows the range.
      u.resetUntil = Date.now() + 1200;
      later(() => edge(u, 4, 0.33), 700, u);
    }
    if (e.type === 'click') {
      const sw = t.closest('[role="switch"],label,button');
      if (
        sw &&
        (/log-scale/.test(sw.id) ||
          /log-scale/.test(sw.getAttribute('for') ?? '') ||
          /^(?<name>log scale|对数缩放)/i.test(sw.textContent?.trim() ?? '')) &&
        Date.now() - (u.logAt ?? 0) > 1500
      ) {
        u.logAt = Date.now();
        later(() => logToggle(u), 950, u);
      }
    }
    if (e instanceof MouseEvent && getUnit(e)) {
      const d = hit(u, local(u, e)),
        was = u.picked;
      const panelOpen = Boolean(document.querySelector('[data-testid="point-details-panel"]'));
      if (d) u.picked = d;
      lastVisible = u;
      if (d && e.type === 'click' && panelOpen && was && (was.x !== d.x || was.y !== d.y))
        repinClickAt = Date.now();
      if (d && e.type === 'click' && u.data && (e as PointerEvent).pointerType === 'touch') {
        u.momentDue = Date.now() + 15500;
        later(() => touchMoments(u, d), 450, u);
      }
      if (d && e.type === 'click' && u.data) {
        // Pins that follow each other quickly share one reading: the newest pin takes it once the queue drains.
        u.pinFor = { x: d.x, y: d.y };
        later(() => pinReading(u, d), 900, u);
      }
      if (d && e.type === 'click' && panelOpen && was && (was.x !== d.x || was.y !== d.y)) {
        u.pairing = Date.now();
      }
      if (d && e.type === 'click' && panelOpen && was && (was.x !== d.x || was.y !== d.y))
        later(
          () =>
            whenIdle(u, () => {
              if (!document.querySelector('[data-testid="point-details-panel"]') || !u.data) return;
              const runs = plotRuns(u.svg, u.data);
              const a = runAt(runs, was, 4),
                b = runAt(runs, d, 4);
              if (a && b && canVisit(u, 'butters', 'pair', 8000))
                visit(u, 'butters', 'pair', { x: d.x, y: d.y }, comparePinCaption(cn, a, b));
            }),
          900,
          u,
        );
      if (
        d &&
        e.type === 'click' &&
        panelOpen &&
        was &&
        (was.series !== d.series || was.x !== d.x || was.y !== d.y)
      )
        later(
          () => {
            if (document.querySelector('[data-testid="point-details-panel"]'))
              incident(u, 'repin', d);
          },
          380,
          u,
        );
    }
    const hideButton = t.closest('[data-testid="chart-legend"] [data-legend-remove]');
    const legend =
      t.closest<HTMLInputElement>('[data-testid="chart-legend"] input[type=checkbox]') ??
      hideButton?.parentElement?.querySelector<HTMLInputElement>('input[type=checkbox]');
    if (legend && e.type === 'click') {
      pendingFilter = Date.now() + 6500;
      crowd(u);
      beforeLeader = u.leader;
      beforeTitle = u.model;
      const leader = u.leader,
        ranked = u.data?.goal ? seriesRanks(plotRuns(u.svg, u.data), u.data.goal) : [];
      const old = u.kids.get('kenny')?.seat,
        // Every series the legend has on, from the data (a hover on one row dims the others, it does not drop them).
        list: { id: string; trail: XY[] }[] = u.data?.facts ?? u.data?.lines ?? [],
        counts = new Map(list.map((g) => [g.id, runsOn(u, g.id)]));
      const container = legend.closest('[data-testid="chart-legend"]');
      const before = list.map((g) => {
        const label = [...u.svg.querySelectorAll<SVGGElement>('.line-label')].find(
          (chip) =>
            (chip.dataset.hwKey === g.id || chip.getAttribute('class')?.includes(g.id)) &&
            Number(getComputedStyle(chip).opacity) > 0.49,
        );
        const r = label?.getBoundingClientRect(),
          rect = u.box.getBoundingClientRect();
        return {
          id: g.id,
          origin: r ? { x: r.left - rect.left, y: r.top - rect.top } : g.trail[0],
        };
      });
      later(
        () => {
          if (!container?.isConnected) return;
          const checked = [
            ...container.querySelectorAll<HTMLInputElement>('input[type=checkbox]:checked'),
          ];
          if (checked.includes(legend) && !before.some((g) => owns(legend.id, g.id)))
            later(() => askMrHat(u, legend.id), 800, u);
          if (checked.includes(legend) && ranked.length > 0)
            later(() => butterRank(u, ranked), 1500);
          const gone = before.filter((g) => !checked.some((c) => owns(c.id, g.id)));
          const shut = gone.find((g) => owns(legend.id, g.id)) ?? gone[0];
          if (shut && (counts.get(shut.id) ?? 0) > 0) {
            // Randy speaks a beat later: by then the entry may be back on, and his count would be stale.
            const stillOff = () =>
              !u.data?.on?.has(shut.id) &&
              ![
                ...document.querySelectorAll<HTMLInputElement>(
                  '[data-testid="chart-legend"] input[type=checkbox]:checked',
                ),
              ].some((c) => owns(c.id, shut.id));
            whenFree(
              u,
              () =>
                randyFoul(u, shut.origin, nameOf(u, shut.id), counts.get(shut.id) ?? 0, stillOff),
              1500,
            );
          }
          if (!old) return;
          const victim = gone.find((g) => g.id === old.series);
          const removed = victim ?? gone.find((g) => owns(legend.id, g.id)) ?? gone[0];
          if (!removed) return;
          const t0 = Date.now() - 100;
          if (!victim && list.length > 1 && removed.id === leader) {
            // The leader itself was switched off: the new leader strikes Kenny once the plot redraws.
            later(
              () => {
                if ((u.leaderAt ?? 0) < t0 && !u.acting && !u.dead)
                  incident(u, 'label', removed.origin, nameOf(u, removed.id), old);
              },
              2600,
              u,
            );
            return;
          }
          incident(u, victim ? 'drop' : 'label', removed.origin, nameOf(u, removed.id), old);
        },
        48,
        u,
      );
      schedule(u, true);
    } else if (
      t.closest(
        '[role="option"],[data-select-option="true"],[role="menuitemradio"],[role="menuitemcheckbox"],[data-testid^="quick-filter-"],[data-testid^="scatter-empty-"],select',
      )
    ) {
      beforeLeader = u.leader;
      beforeTitle = u.model;
      pendingFilter = Date.now() + 22000;
      u.sulk = false;
      schedule(u, true);
    }
  }
  document.addEventListener(
    'pointerdown',
    (e) => {
      const t = e.target instanceof Element ? e.target : null;
      if (
        !t?.closest(
          '[role="option"],[data-select-option="true"],[role="menuitemradio"],[role="menuitemcheckbox"]',
        )
      )
        return;
      if (
        t.closest('[role="option"],[data-select-option="true"]') &&
        lastSelector.metric &&
        Date.now() - lastSelector.at < 30000
      ) {
        lastSelector.metric = false;
        metricWait = { from: Date.now() + 900, until: Date.now() + 120000 };
        tegridyWait = { from: Date.now() + 900, until: Date.now() + 60000, seen: axisText() };
      }
      const u = primary() ?? [...charts.values()].find((c) => c.model) ?? [...charts.values()][0];
      if (u) {
        beforeTitle = u.model || u.svg.closest('figure')?.querySelector('h2')?.textContent || '';
        beforeLeader = u.leader;
        pendingFilter = Date.now() + 22000;
      }
    },
    { ...passive, capture: true },
  );
  document.addEventListener(
    'pointerdown',
    (e) => {
      const t = e.target instanceof Element ? e.target : null;
      if (!t) return;
      if (
        t.closest(
          '[data-testid="yaxis-metric-selector"],[data-testid="x-axis-mode-selector"],[data-testid="fixed-sequence-statistic-selector"]',
        )
      )
        lastSelector = { metric: true, at: Date.now() };
      else if (t.closest('[data-testid$="-selector"],[data-testid$="multiselect"]'))
        lastSelector = { metric: false, at: Date.now() };
    },
    { ...passive, capture: true },
  );
  for (const type of [
    'pointerdown',
    'pointerup',
    'click',
    'wheel',
    'keydown',
    'change',
    'touchmove',
  ])
    document.addEventListener(type, wake, { ...passive, capture: true });
  document.addEventListener('pointermove', (e) => e.buttons > 0 && wake(), passive);
  document.addEventListener('click', input, { ...opts, capture: true });
  document.addEventListener('change', input, passive);
  window.addEventListener(
    'inferencex:action',
    () => {
      if (printOrder && printOrder.until > Date.now()) {
        printOrder.unit.printReady = true;
        printOrder = undefined;
      }
    },
    opts,
  );
  /** ManBearPig at the right edge of a fully reset plot, naming the axis range now on screen; waits out any incident. */
  function edge(u: Unit, inset: number, at: number, tries = 0) {
    if (!u.data || zoomLevel(u.svg) > 1.01) return;
    if (u.acting || !onScreen(u)) {
      if (tries < 16) later(() => edge(u, inset, at, tries + 1), 450, u);
      return;
    }
    const range = axisRange(u.svg);
    guest(
      u,
      'manbearpig',
      { x: u.data.room.w - inset, y: u.data.room.h * at },
      range
        ? cn(`Super cereal: full range again, ${range}.`, `认真的：回到完整范围，${range}。`)
        : undefined,
      false,
      undefined,
      true,
    );
  }
  /** Kenny's line has left the zoom window: the caption names the axis range once the wheel has stopped. */
  function zoomDeath(u: Unit, k: Seat, squeeze = false) {
    if (u.zoomWait) return;
    u.zoomWait = true;
    const check = (prev: string, n: number) => {
      const range = axisRange(u.svg);
      if (range !== prev && n < 12) {
        later(() => check(range, n + 1), 380, u);
        return;
      }
      u.zoomWait = false;
      const now = readPaper(u.svg, readStockGoals());
      if (
        !now ||
        now.lines.length === 0 ||
        now.lines.some((l) => l.id === k.series) ||
        zoomLevel(u.svg) <= 1.01
      ) {
        // Kenny's line is still in the window: the axes squeeze him instead, once the gesture is over.
        if (squeeze && zoomLevel(u.svg) > 1.01 && !incident(u, 'squeeze')) rest(u, true);
        else if (!squeeze) rest(u, true);
        return;
      }
      const out = `${nameOf(u, k.series)} ${cn('is out of', '已超出')} ${range}`;
      if (incident(u, 'zoom', { x: k.foot.x, y: 0 }, undefined, k, undefined, out))
        cartmanSays(u, 'damn', out, 7000);
      else rest(u, true);
    };
    later(() => check(axisRange(u.svg), 0), 380, u);
  }
  function zoomCheck(u: Unit, before: number) {
    if (Date.now() < u.resetUntil) return;
    const after = zoomLevel(u.svg);
    if (Math.abs(after - before) > 0.006) {
      if (after <= 1.01 && u.data) edge(u, 4, 0.35);
      else {
        const k = u.kids.get('kenny')?.seat;
        if (k && k.series !== 'x-axis' && !u.acting && !u.dead) zoomDeath(u, k, true);
        else if (!u.acting && !u.dead && !u.zoomWait) incident(u, 'squeeze');
      }
      schedule(u, true);
    }
  }
  document.addEventListener(
    'wheel',
    (e) => {
      const u = getUnit(e);
      if (!u) return;
      const z = zoomLevel(u.svg);
      later(() => zoomCheck(u, z), 170, u);
    },
    { ...passive, capture: true },
  );
  document.addEventListener(
    'pointerdown',
    (e) => {
      const u = getUnit(e);
      if (u) u.gestureZoom = zoomLevel(u.svg);
    },
    { ...passive, capture: true },
  );
  document.addEventListener(
    'pointerup',
    (e) => {
      const u = getUnit(e);
      if (u) {
        const before = u.gestureZoom;
        later(() => zoomCheck(u, before), 210, u);
      }
    },
    passive,
  );
  document.addEventListener(
    'dblclick',
    (e) => {
      const u = getUnit(e);
      if (u) {
        u.resetUntil = Date.now() + 3900;
        incident(u, 'rewind', local(u, e));
        later(
          () => {
            if (u.data && zoomLevel(u.svg) <= 1.01) edge(u, 3, 0.3);
          },
          3950,
          u,
        );
      }
    },
    passive,
  );
  window.addEventListener(
    'sp-county-receipt',
    (e) => {
      const tag = (e as CustomEvent<string>).detail,
        u = primary();
      if (tag === 'gone') {
        const empty = document.querySelector<HTMLElement>(
          '[data-testid="scatter-empty-state"],[data-testid="chart-empty-state"]',
        );
        const note = empty?.querySelector('.sp-wire-note');
        if (!note || forced.matches) return;
        emptyRandy?.remove();
        emptyRandy = img('randy');
        emptyRandy.className = 'sp-cast-empty-guest no-export';
        emptyRandy.dataset.chartCast = 'randy';
        emptyRandy.title = cn(COUNTY_LINES.foul[0], COUNTY_LINES.foul[1]);
        note.prepend(emptyRandy);
        const bubble = node('q', 'sp-empty-cast-line');
        bubble.textContent = emptyRandy.title;
        emptyRandy.after(bubble);
        later(() => {
          emptyRandy?.remove();
          bubble.remove();
        }, 3800);
        dropKenny(note as HTMLElement, bubble);
        return;
      }
      if (!u?.data) return;
      if (tag === 'towel') {
        const handoff = () =>
          guest(
            u,
            'towelie',
            { x: (u.data?.room.w ?? 0) * 0.9, y: (u.data?.room.h ?? 0) * 0.2 },
            cn(COUNTY_LINES.towel[0], COUNTY_LINES.towel[1]),
          );
        later(handoff, 4200, u);
      }
      if (tag === 'badge' && u.picked) {
        const d = u.picked;
        if (Date.now() - repinClickAt > 2500) {
          // Pinning the run with the worst P90 first-token time reads that figure out instead of the plain pin line.
          const note = tailFor(u, d);
          if (
            incident(
              u,
              note ? 'crosshair' : 'pin',
              d,
              undefined,
              undefined,
              undefined,
              note ?? undefined,
            ) &&
            note
          )
            (u.moments ??= {}).tail = Date.now();
        }
        const peak = u.data.goal && bestOnScreen(u.data.dots, u.data.goal);
        if (peak && Math.hypot(peak.x - d.x, peak.y - d.y) < 3)
          later(
            () => {
              if (u.picked !== d) return;
              rollTimmy(u, d);
              bonedAfterTimmy(u, d);
            },
            6000,
            u,
          );
        if (d.series === u.leader) {
          const c = u.kids.get('cartman')!;
          c.image.src = file('cop');
          u.box.dataset.cartman = 'authority';
          later(
            () => {
              if (onScreen(u) && !u.acting) {
                text(u, 'cartman', cn(COUNTY_LINES.badge[0], COUNTY_LINES.badge[1]));
                voice('authority');
              }
            },
            4600,
            u,
          );
          later(
            () => {
              c.image.src = file('cartman');
              delete u.box.dataset.cartman;
            },
            3000,
            u,
          );
        }
      }
    },
    opts,
  );
  window.addEventListener(
    'sp-ttft-pin',
    () => {
      const u = primary();
      if (!u?.data) return;
      const until = Date.now() + 22000;
      const attempt = () => {
        if (Date.now() > until) return;
        if (u.acting || u.dead || !onScreen(u)) later(attempt, 1000, u);
        else twins(u);
      };
      later(attempt, 5400, u);
    },
    opts,
  );
  /** Runs a visitor once the chart is free and in view, retrying for a few seconds. */
  function whenFree(u: Unit, fn: () => void, delay: number, tries = 40) {
    let calm = false;
    const go = () => {
      if (!u.svg.isConnected) return;
      if (!u.data || u.acting || !onScreen(u)) {
        calm = false;
        if (--tries > 0) later(go, 500, u);
        return;
      }
      // A queued case starts 850 ms after the revive; only show once the chart stayed free past that.
      if (!calm) {
        calm = true;
        later(go, 1000, u);
        return;
      }
      fn();
    };
    later(go, delay, u);
  }
  /** Jimmy sets up the joke with the slowest first-token wait on the plot; the second line lands a beat later. */
  window.addEventListener(
    'sp-late-token',
    (e) => {
      const u = primary(),
        d = (e as CustomEvent<{ ttft: number; runs: number }>).detail;
      if (!u || !d) return;
      const t = seconds(d.ttft);
      whenFree(
        u,
        () => {
          if (!u.data) return;
          guest(
            u,
            'jimmy',
            { x: u.data.room.w * 0.55, y: u.data.room.h * 0.25 },
            cn(
              `Slowest median wait of ${d.runs} runs: ${t} s to the first token...`,
              `${d.runs} 次里首词元延迟中位数最长：${t} s……`,
            ),
            false,
            undefined,
            true,
          );
          later(
            () => {
              if (u.guests.some((g) => g.dataset.chartCast === 'jimmy'))
                text(u, 'jimmy', cn('Wait for it. Great crowd!', '等一下。观众真棒！'), 2300);
            },
            2300,
            u,
          );
        },
        1300,
      );
    },
    opts,
  );
  /** Butters as Professor Chaos forecasts what switching from the first pin to the second would change. */
  window.addEventListener(
    'sp-chaos-forecast',
    (e) => {
      const u = primary(),
        d = (
          e as CustomEvent<{
            from: string;
            to: string;
            pct: number;
            unit: string;
          }>
        ).detail;
      if (!u || !d || !Number.isFinite(d.pct)) return;
      const pct = `${d.pct >= 0 ? '+' : '−'}${Math.abs(d.pct).toFixed(Math.abs(d.pct) < 10 ? 1 : 0)}%`;
      whenFree(
        u,
        () => {
          if (!u.data) return;
          guest(
            u,
            'professor-chaos',
            { x: u.data.room.w * 0.3, y: u.data.room.h * 0.2 },
            cn(
              `Forecast: ${d.to} over ${d.from} is ${pct} ${d.unit}.`,
              `预测：${d.to} 对比 ${d.from}，${d.unit} ${pct}。`,
            ),
            false,
            undefined,
            true,
          );
        },
        900,
      );
    },
    opts,
  );
  /** Tweek panics when the legend puts six or more lines on the plot; Craig shrugs at the last one. */
  const crowdAt = [0, 0];
  function crowd(u: Unit, tries = 0) {
    whenFree(
      u,
      () => {
        const on = [
          ...document.querySelectorAll<HTMLInputElement>(
            '[data-testid="chart-legend"] input[type="checkbox"]:checked',
          ),
        ];
        const n = on.length;
        if (!u.data || (n < 6 && n !== 1)) return;
        const at = { x: u.data.room.w * 0.45, y: u.data.room.h * 0.25 };
        const [lead, side] = n >= 6 ? ['tweek', 'craig'] : ['craig', 'tweek'];
        const kind = n >= 6 ? 0 : 1;
        if (Date.now() - crowdAt[kind]! < 25000) return;
        const before = crowdAt[kind]!;
        crowdAt[kind] = Date.now();
        const tag = on[0]
          ? (on[0].closest('label') ??
            document.querySelector(`label[for="${CSS.escape(on[0].id)}"]`))
          : null;
        const label =
          (tag?.textContent ?? '').trim().replaceAll(/\s+/g, ' ') ||
          nameOf(u, on[0]?.id.replace(/^checkbox-/, '') ?? '');
        const shown = guest(
          u,
          lead,
          at,
          n >= 6
            ? cn(
                `GAH! ${n} series on at once! Too much pressure!`,
                `啊！同时开着 ${n} 个系列！压力太大了！`,
              )
            : cn(`Just ${label}. Whatever.`, `只剩 ${label}。随便。`),
          false,
          undefined,
          true,
        );
        // A visitor that could not be drawn (a clip started in between) is tried again, not skipped.
        if (!shown) {
          crowdAt[kind] = before;
          if (tries < 14) later(() => crowd(u, tries + 1), 1500, u);
          return;
        }
        guest(u, side, { x: at.x + 40, y: at.y }, undefined, true, undefined, true);
      },
      2600,
      70,
    );
  }
  /** Kenny drops through the empty state; the clip waits for the line already playing. */
  function dropKenny(note: HTMLElement, after: HTMLElement) {
    for (const n of emptyCast) n.remove();
    emptyCast = [];
    const hole = node('span', 'sp-empty-kenny no-export');
    hole.dataset.chartCast = 'kenny';
    hole.append(img('kenny'), node('i', 'sp-empty-hole'));
    const caption = node('q', 'sp-empty-cast-line sp-empty-kenny-line');
    caption.hidden = true;
    caption.textContent = cn(COUNTY_LINES.kenny[0], COUNTY_LINES.kenny[1]);
    after.after(hole, caption);
    emptyCast = [hole, caption];
    later(() => {
      if (!hole.isConnected) return;
      hole.dataset.falling = '';
      logChartCase('empty');
      recordDeath();
      recordLine('kenny');
      voice('kenny', () => {
        caption.hidden = false;
      });
    }, 1100);
    later(() => {
      hole.remove();
      caption.remove();
      emptyCast = emptyCast.filter((n) => n !== hole && n !== caption);
    }, 9500);
  }
  function throwAt(u: Unit, from: Boy, to: Boy, snack: boolean) {
    const v = u.kids.get(from),
      other = [...charts.values()].find((n) => n !== u && onScreen(n) && n.data);
    const w = (other ?? u).kids.get(to);
    if (!v || !w || v.body.hidden || w.body.hidden) return;
    window.dispatchEvent(
      new CustomEvent('sp-town-throw', {
        detail: { from: throwPoint(v.body), to: throwPoint(w.body), snack },
      }),
    );
  }
  window.addEventListener(
    'sp-cast-toss',
    (e) => {
      const u = primary(),
        d = (e as CustomEvent<{ from: Boy; to: Boy; snack: boolean }>).detail;
      if (u && !u.acting) throwAt(u, d.from, d.to, d.snack);
    },
    opts,
  );
  window.addEventListener(
    'sp-cast-line',
    (e) => {
      const d = (e as CustomEvent<{ who: Boy; text: string; duration: number }>).detail;
      // A line that arrives while an incident is playing waits for it to end instead of being dropped.
      const speak = (tries: number) => {
        const u = primary();
        if (!u || document.hidden) return;
        if (!u.acting) text(u, d.who, d.text, d.duration);
        else if (tries < 8) later(() => speak(tries + 1), 700, u);
      };
      speak(0);
    },
    opts,
  );
  window.addEventListener(
    'sp-cast-dress',
    (e) => {
      const u = primary();
      if (!u || u.acting) return;
      const { mode, time } = (e as CustomEvent<{ mode: string; time: number }>).detail;
      const n = mode === 'ski' ? 'kyle' : mode === 'hero' ? 'kenny' : 'cartman',
        k = u.kids.get(n)!;
      k.image.src = file(mode === 'ski' ? 'kyle-ski' : mode === 'hero' ? 'mysterion' : 'cop');
      if (mode === 'ski')
        slide(
          u,
          k.image,
          [
            { transform: 'rotate(-12deg)' },
            { transform: 'translateY(-30px) rotate(17deg)', offset: 0.48 },
            { transform: 'none' },
          ],
          850,
        );
      later(
        () => {
          k.image.src = file(n);
        },
        time,
        u,
      );
    },
    opts,
  );
  window.addEventListener(
    'sp-cast-visitor',
    (e) => {
      const u = primary();
      if (!u?.data || u.acting) return;
      const n = (e as CustomEvent<string>).detail,
        p = u.kids.get('cartman')?.seat?.foot;
      if (p) guest(u, n, p);
    },
    opts,
  );
  const opened = new WeakSet<Unit>();
  try {
    translationAt = sessionStorage.getItem(translationNote) ?? '';
  } catch {}
  function translated(u: Unit) {
    if (!translationAt) return;
    const [from, at] = translationAt.split('|');
    if (Date.now() - Number(at) > 300000) {
      translationAt = '';
      return;
    }
    if (from === (document.documentElement.lang.startsWith('zh') ? 'zh' : 'en')) return;
    if (u.acting || u.dead || !u.data || !onScreen(u)) return;
    const s = u.kids.get('kenny')?.seat;
    if (incident(u, 'zh', s ? { x: s.x, y: 0 } : undefined)) {
      translationAt = '';
      try {
        sessionStorage.removeItem(translationNote);
      } catch {}
    }
  }
  /** On the 404 page Kenny is flattened by the sign, carried off by the rats, and comes back. */
  function lostPage() {
    const eyebrow = document.querySelector<HTMLElement>(
      'div.items-center.justify-center.text-center > [data-slot="eyebrow"].tabular-nums:first-child',
    );
    if (!eyebrow || eyebrow.textContent?.trim() !== '404' || lostFor === eyebrow) return;
    lostFor = eyebrow;
    const wrap = node('div', 'sp-lost-kenny no-export');
    wrap.setAttribute('aria-hidden', 'true');
    wrap.dataset.chartCast = 'kenny';
    const stage = node('span', 'sp-lost-stage'),
      sign = node('i', 'sp-lost-sign'),
      note = node('small', 'sp-lost-note'),
      rats = img('rats');
    sign.textContent = '404';
    rats.className = 'sp-lost-rats';
    note.textContent = cn('Kenny: 404, not found', '肯尼：404，未找到');
    stage.append(img('kenny'), sign, rats);
    wrap.append(stage, note);
    eyebrow.after(wrap);
    const phase = (name: string, ms: number) =>
      later(() => {
        if (wrap.isConnected) wrap.dataset.phase = name;
      }, ms);
    wrap.dataset.phase = 'stand';
    if (reduced.matches) {
      wrap.dataset.phase = 'flat';
      return;
    }
    phase('sign', 900);
    phase('flat', 1250);
    later(() => {
      if (!wrap.isConnected) return;
      logChartCase('lost');
      recordDeath();
      recordLine('kenny');
      voice('kenny');
    }, 1300);
    phase('rats', 3000);
    phase('gone', 4800);
    phase('back', 11000);
  }
  const interval = window.setInterval(() => {
    if (document.hidden || forced.matches) return;
    if (sighting && !document.querySelector('[role="dialog"][data-state="open"]')) {
      for (const item of charts.values()) showSighting(item);
    }
    for (const item of charts.values()) {
      tryRedraw(item);
      tryMetric(item);
      tryTegridy(item);
      translated(item);
    }
    lostPage();
    syncStage();
    const u = primary();
    if (!u || !u.data || document.querySelector('[role="dialog"][data-state="open"]')) return;
    if (u.printReady && !u.dead && !u.acting) {
      const r = u.kids.get('kenny')?.body.getBoundingClientRect();
      if (r && r.top >= 55 && r.bottom <= innerHeight) {
        u.printReady = false;
        incident(u, 'stamp', u.picked ?? u.kids.get('kenny')?.seat?.foot);
      }
    }
    if (++roamTick % 2 === 0) roam(u);
    if (!opened.has(u) && !reduced.matches) {
      opened.add(u);
      later(
        () => {
          if (onScreen(u) && !u.acting) {
            throwAt(u, 'stan', 'cartman', false);
            text(u, 'stan', cn('Dude, heads up!', '伙计，小心！'), 1800);
            later(
              () => {
                if (onScreen(u) && !u.acting) {
                  throwAt(u, 'cartman', 'kenny', false);
                  later(
                    () => {
                      const k = u.kids.get('kenny');
                      if (!k || !onScreen(u) || u.acting || u.dead) return;
                      slide(
                        u,
                        k.image,
                        [
                          { transform: 'rotate(0)' },
                          {
                            transform: 'rotate(-57deg) translateX(-5px)',
                            offset: 0.38,
                          },
                          { transform: 'rotate(7deg)', offset: 0.78 },
                          { transform: 'rotate(0)' },
                        ],
                        790,
                      );
                    },
                    780,
                    u,
                  );
                }
              },
              1200,
              u,
            );
          }
        },
        3000,
        u,
      );
    }
    if (!u.acting && !u.dead && Date.now() - lastActivity > 26500) {
      const s = u.kids.get('kenny')?.seat;
      const turn = idleCase++ % 8;
      if (!s || turn === 0) {
        incident(u, 'shove', u.kids.get('cartman')?.seat);
        // Towelie follows the first push on a chart nobody has touched, once the push has played out.
        whenFree(u, () => towelieIdle(u), 1500);
      } else if (turn === 1)
        incident(u, 'drop', { x: 1, y: s.foot.y }, undefined, undefined, 'school-bus');
      else if (turn === 2)
        incident(u, 'label', { x: s.x, y: 0 }, undefined, undefined, 'town-sign');
      else if (turn === 3)
        incident(u, 'redraw', { x: u.data.room.w - 38, y: 0 }, undefined, undefined, 'visitors');
      else if (turn === 4)
        incident(u, 'pin', { x: s.x - 42, y: s.y }, undefined, undefined, 'kitty');
      else if (turn === 5) incident(u, 'stamp', { x: s.x, y: 0 }, undefined, undefined, 'proof');
      else if (turn === 6)
        incident(u, 'drop', { x: 0, y: u.data.room.h - 25 }, undefined, undefined, 'gnomes');
      else incident(u, 'rewind', { x: u.data.room.w - 35, y: s.y }, undefined, undefined, 'ice');
      lastActivity = Date.now();
    } else if (!u.acting && !reduced.matches && ++idleTurn % 9 === 0) {
      const c = u.kids.get('cartman')!;
      c.body.dataset.snacking = '';
      slide(
        u,
        c.image,
        [
          { transform: 'rotate(0)' },
          { transform: 'rotate(-4deg) scaleY(.96)', offset: 0.5 },
          { transform: 'rotate(0)' },
        ],
        440,
      );
      later(() => delete c.body.dataset.snacking, 2200, u);
    }
  }, 1000);
  document.addEventListener(
    'visibilitychange',
    () => {
      lastActivity = Date.now();
      for (const ticker of timers.values()) {
        if (document.hidden && ticker.native) {
          clearTimeout(ticker.native);
          ticker.native = 0;
          ticker.remaining = Math.max(0, ticker.due - performance.now());
        } else if (!document.hidden && !ticker.native) {
          ticker.due = performance.now() + ticker.remaining;
          ticker.native = window.setTimeout(ticker.run, ticker.remaining);
        }
      }
      for (const u of charts.values()) {
        for (const a of u.box.getAnimations({ subtree: true }))
          if (document.hidden) a.pause();
          else a.play();
        if (!document.hidden) schedule(u, true);
      }
    },
    opts,
  );
  forced.addEventListener(
    'change',
    () => {
      if (forced.matches) {
        for (const u of charts.values()) unmount(u);
      } else scan();
    },
    opts,
  );
  reduced.addEventListener(
    'change',
    () => {
      for (const u of charts.values()) {
        u.box.getAnimations({ subtree: true }).forEach((a) => a.cancel());
        schedule(u);
      }
    },
    opts,
  );
  return () => {
    closed = true;
    stop.abort();
    dom.disconnect();
    window.clearInterval(interval);
    for (const u of charts.values()) unmount(u);
    io.disconnect();
    ro.disconnect();
    for (const t of timers.keys()) cancel(t);
    emptyRandy?.remove();
    document.querySelectorAll('.sp-empty-cast-line,.sp-lost-kenny').forEach((n) => n.remove());
  };
}
