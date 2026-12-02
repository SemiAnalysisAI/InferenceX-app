/**
 * Line riders. The operators, the chicken and coldzera live on the chart's own series lines:
 * they walk the real roofline paths, stop on real points and hop between series.
 * Reads chart geometry only; the one thing written is the figure's own position.
 */
import { pathPointAt, type Seat } from './csgo-geo';

export interface RailPoint {
  x: number;
  y: number;
}

export interface Rail {
  key: string;
  pts: RailPoint[];
  cum: number[];
  length: number;
}

interface Sampled {
  d: string;
  pts: RailPoint[];
}

const sampled = new WeakMap<SVGPathElement, Sampled>();

function keyOf(path: SVGPathElement): string {
  for (const name of path.classList)
    if (name.startsWith('roofline-') && name !== 'roofline-path') return name;
  return path.getAttribute('d')?.slice(0, 24) ?? 'line';
}

function sampleUser(path: SVGPathElement, total: number): RailPoint[] {
  const d = path.getAttribute('d') ?? '';
  const hit = sampled.get(path);
  if (hit && hit.d === d) return hit.pts;
  const count = Math.max(6, Math.min(160, Math.ceil(total / 5)));
  const pts: RailPoint[] = [];
  for (let i = 0; i <= count; i += 1) {
    const at = pathPointAt(path, i / count);
    if (at) pts.push({ x: at.x, y: at.y });
  }
  sampled.set(path, { d, pts });
  return pts;
}

/** The longest run of points inside the plot: a zoomed chart never walks a figure onto the axes. */
function insideRun(
  pts: RailPoint[],
  box: { left: number; right: number; top: number; bottom: number },
) {
  let best: RailPoint[] = [];
  let run: RailPoint[] = [];
  for (const p of pts) {
    if (
      p.x >= box.left + 2 &&
      p.x <= box.right - 2 &&
      p.y >= box.top + 2 &&
      p.y <= box.bottom - 2
    ) {
      run.push(p);
    } else {
      if (run.length > best.length) best = run;
      run = [];
    }
  }
  return run.length > best.length ? run : best;
}

/** Every drawn series line, as a polyline in client pixels, longest first. */
export function railsOf(
  svg: SVGSVGElement,
  box: { left: number; right: number; top: number; bottom: number } | null,
): Rail[] {
  const out: Rail[] = [];
  for (const node of svg.querySelectorAll('.rooflines-layer path.roofline-path')) {
    if (!(node instanceof SVGPathElement)) continue;
    const style = getComputedStyle(node);
    // The stock chart hides these paths and paints the same lines on its canvas; the geometry is the same.
    if (style.display === 'none') continue;
    if (Number(style.opacity) < 0.25 || Number(style.strokeOpacity) < 0.25) continue;
    const matrix = node.getScreenCTM();
    if (!matrix) continue;
    let total: number;
    try {
      total = node.getTotalLength();
    } catch {
      continue;
    }
    if (total * Math.hypot(matrix.a, matrix.b) < 60) continue;
    const user = sampleUser(node, total);
    let pts = user.map((p) => ({
      x: matrix.a * p.x + matrix.c * p.y + matrix.e,
      y: matrix.b * p.x + matrix.d * p.y + matrix.f,
    }));
    if (box) pts = insideRun(pts, box);
    if (pts.length < 3) continue;
    const cum = [0];
    for (let i = 1; i < pts.length; i += 1) {
      cum.push(cum[i - 1]! + Math.hypot(pts[i]!.x - pts[i - 1]!.x, pts[i]!.y - pts[i - 1]!.y));
    }
    const length = cum.at(-1) ?? 0;
    if (length < 48) continue;
    out.push({ key: keyOf(node), pts, cum, length });
  }
  return out.sort((a, b) => b.length - a.length);
}

export function pointAt(rail: Rail, u: number): RailPoint {
  const s = Math.max(0, Math.min(1, u)) * rail.length;
  let lo = 0;
  let hi = rail.cum.length - 1;
  while (hi - lo > 1) {
    const mid = (lo + hi) >> 1;
    if (rail.cum[mid]! <= s) lo = mid;
    else hi = mid;
  }
  const a = rail.pts[lo]!;
  const b = rail.pts[hi]!;
  const span = rail.cum[hi]! - rail.cum[lo]! || 1;
  const k = (s - rail.cum[lo]!) / span;
  return { x: a.x + (b.x - a.x) * k, y: a.y + (b.y - a.y) * k };
}

/** Where on the line a client point is closest, as a fraction of its length, and how far off it is. */
export function nearOn(rail: Rail, x: number, y: number): { u: number; dist: number } {
  let best = Infinity;
  let at = 0;
  for (let i = 0; i < rail.pts.length; i += 1) {
    const d = Math.hypot(rail.pts[i]!.x - x, rail.pts[i]!.y - y);
    if (d < best) {
      best = d;
      at = i;
    }
  }
  return { u: rail.cum[at]! / (rail.length || 1), dist: best };
}

export function railNear(rails: Rail[], x: number, y: number, skip: string[] = []): Rail | null {
  let pick: Rail | null = null;
  let best = Infinity;
  for (const rail of rails) {
    if (skip.includes(rail.key)) continue;
    const { dist } = nearOn(rail, x, y);
    if (dist < best) {
      best = dist;
      pick = rail;
    }
  }
  return pick ?? rails.find((rail) => !skip.includes(rail.key)) ?? rails[0] ?? null;
}

interface Rider {
  key: string;
  u: number;
  dir: 1 | -1;
  at: number;
  pause: number;
  stop: string;
  anchor: string;
  hopAt: number;
  hopUntil: number;
  x: number;
  y: number;
}

const riders = new WeakMap<HTMLElement, Rider>();

export interface Ride {
  /** Pixels per second along the line. */
  speed: number;
  /** Where the figure begins on a fresh line, as a fraction. */
  start: number;
  /** Chooses the line when it has none or its line is gone. */
  pick: (rails: Rail[]) => Rail | null;
  /** Names the thing the rider is following; a new name sends it to a new line. */
  anchor: string;
  /** Real points on the chart the rider stops at on its way. */
  stops: Seat[];
  /** A real point to walk to and hold. */
  goal?: { x: number; y: number } | null;
  /** How far off the line the goal may be and still be worth walking to, in px. */
  reach?: number;
  /** Hop to another line every so often, in ms. */
  hopEvery?: number;
  /** Stand still on the line (reduced motion, hidden tab). */
  still?: boolean;
  pauseFor?: [number, number];
  /** Re-seat on the nearest point of the picked line at once, without the glide or the pause. */
  snap?: boolean;
  /** Says whether the feet may stand at a client point; when they may not, the rider slides to the nearest spot that is free. */
  clear?: (x: number, y: number) => boolean;
  /**
   * True when the feet may not be shown at a client point right now (a play is on there). Only the
   * shown position slides along the line to the nearest free spot; the rider's own place on the line
   * is untouched, so it is back where it was as soon as the spot is free again.
   */
  avoid?: (x: number, y: number, soft?: boolean) => boolean;
  /** The play's operators alone: when nothing else is free, a rider still never stands on one. */
  core?: (x: number, y: number) => boolean;
  /** The highest the feet may stand (the smallest client y): the figure and its nametag stay inside the plot. */
  floor?: number;
}

export interface Placed {
  x: number;
  y: number;
  face: 1 | -1;
  state: 'walk' | 'hold' | 'hop';
  rail: string;
}

/** Moves one figure along its line by the time since its last step and returns where its feet stand. */
export function ride(
  node: HTMLElement,
  rails: Rail[],
  o: Ride,
  now = performance.now(),
): Placed | null {
  if (rails.length === 0) return null;
  let r = riders.get(node);
  let rail = r ? rails.find((x) => x.key === r!.key) : undefined;
  let state: Placed['state'] = 'walk';
  if (!r || !rail || r.anchor !== o.anchor) {
    const next = o.pick(rails) ?? rails[0]!;
    const moved = r !== undefined;
    const u = moved ? nearOn(next, r!.x, r!.y).u : o.start;
    r = {
      key: next.key,
      u,
      dir: r?.dir ?? 1,
      at: now,
      pause: now + (moved && !o.snap ? 700 : 0),
      stop: r?.stop ?? '',
      anchor: o.anchor,
      hopAt: now + (o.hopEvery ?? 0),
      hopUntil: moved && !o.snap ? now + 700 : 0,
      x: r?.x ?? 0,
      y: r?.y ?? 0,
    };
    riders.set(node, r);
    rail = next;
  }
  const dt = Math.min(0.6, Math.max(0, (now - r.at) / 1000));
  r.at = now;
  if (o.hopEvery && now >= r.hopAt && rails.length > 1 && !o.still) {
    const here = pointAt(rail, r.u);
    const others = rails.filter((x) => x.key !== r!.key);
    const next = railNear(others, here.x, here.y) ?? rail;
    r.key = next.key;
    r.u = nearOn(next, here.x, here.y).u;
    r.hopAt = now + o.hopEvery;
    r.pause = now + 650;
    r.hopUntil = now + 700;
    rail = next;
  }
  const goal = o.goal ? nearOn(rail, o.goal.x, o.goal.y) : null;
  const toward = goal && goal.dist < (o.reach ?? 44) ? goal : null;
  if (o.still) {
    if (toward) r.u = toward.u;
  } else if (now >= r.pause) {
    const step = (o.speed * dt) / rail.length;
    if (toward) {
      const gap = toward.u - r.u;
      if (Math.abs(gap) <= step) {
        r.u = toward.u;
        state = 'hold';
      } else {
        r.dir = gap > 0 ? 1 : -1;
        r.u += r.dir * step;
      }
    } else {
      const before = r.u;
      r.u += r.dir * step;
      if (r.u >= 1 || r.u <= 0) {
        r.u = Math.max(0, Math.min(1, r.u));
        r.dir = r.dir === 1 ? -1 : 1;
        const [lo, hi] = o.pauseFor ?? [1200, 2200];
        r.pause = now + lo + ((r.u * 977) % 1) * (hi - lo);
        state = 'hold';
      } else {
        for (const seat of o.stops) {
          const near = nearOn(rail, seat.clientX, seat.clientY);
          if (near.dist > 9) continue;
          const id = seat.key ?? `${Math.trunc(seat.clientX)}`;
          const crossed = (before - near.u) * (r.u - near.u) <= 0;
          if (crossed && r.stop !== id) {
            r.stop = id;
            r.u = near.u;
            const [lo, hi] = o.pauseFor ?? [1200, 2200];
            r.pause = now + lo + ((near.u * 613) % 1) * (hi - lo);
            state = 'hold';
            break;
          }
        }
      }
    }
  } else if (state === 'walk') {
    state = now < r.pause ? 'hold' : 'walk';
  }
  if (now < r.hopUntil) state = 'hop';
  const low = o.floor;
  /** True where the figure would reach above the plot. */
  const high = (y: number) => low !== undefined && y < low;
  let at = pointAt(rail, r.u);
  if (high(at.y) || (o.clear && !o.clear(at.x, at.y))) {
    let found = false;
    for (let k = 1; k <= 70 && !found; k += 1) {
      for (const sign of [1, -1]) {
        const u = r.u + sign * k * 0.012;
        if (u < 0 || u > 1) continue;
        const p = pointAt(rail, u);
        if (high(p.y) || (o.clear && !o.clear(p.x, p.y))) continue;
        r.u = u;
        at = p;
        found = true;
        break;
      }
    }
  }
  r.x = at.x;
  r.y = at.y;
  let shown = at;
  let shownRail = rail.key;
  const avoid = o.avoid;
  if (avoid?.(at.x, at.y) || high(at.y)) {
    // Looks for a free spot: first with the full margins (nametag included), then with the figure alone.
    // Last resort: the play's pieces matter more than a spot that is clear of the other riders.
    for (const [soft, share, only] of [
      [false, true, false],
      [true, true, false],
      [true, false, false],
      [true, false, true],
    ] as const) {
      const blocked = (x: number, y: number) =>
        only
          ? (o.core?.(x, y) ?? false) || high(y)
          : (avoid?.(x, y, soft) ?? false) ||
            high(y) ||
            (share && o.clear !== undefined && !o.clear(x, y));
      let found = false;
      for (let k = 1; k <= 90 && !found; k += 1) {
        for (const sign of [1, -1]) {
          const u = r.u + sign * k * 0.011;
          if (u < 0 || u > 1) continue;
          const p = pointAt(rail, u);
          if (blocked(p.x, p.y)) continue;
          shown = p;
          found = true;
          break;
        }
      }
      // A play can fill the whole stretch of the rider's own line: the shown spot then moves to the
      // nearest free spot on another line. The rider's own place on its line is untouched.
      if (!found || Math.hypot(shown.x - at.x, shown.y - at.y) > 140) {
        let best = found ? Math.hypot(shown.x - at.x, shown.y - at.y) : Infinity;
        for (const other of rails) {
          if (other.key === rail.key) continue;
          for (let k = 0; k <= 50; k += 1) {
            const p = pointAt(other, k / 50);
            const d = Math.hypot(p.x - at.x, p.y - at.y);
            if (d >= best || blocked(p.x, p.y)) continue;
            best = d;
            shown = p;
            shownRail = other.key;
            found = true;
          }
        }
      }
      if (found) break;
    }
  }
  // A line that runs wholly above the floor: the feet stay on the floor so the figure never leaves the plot.
  if (low !== undefined && shown.y < low) shown = { ...shown, y: low };
  return { x: shown.x, y: shown.y, face: r.dir, state, rail: shownRail };
}

/** Forget a figure's line, so it picks a fresh one the next time it is placed. */
export function dismount(node: HTMLElement) {
  riders.delete(node);
}
