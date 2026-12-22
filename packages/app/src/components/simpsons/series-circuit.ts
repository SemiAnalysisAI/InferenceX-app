import { bound, dist, sampleRail, type Box, type Plot, type XY } from './chart-rail';
import { boardPose, type RailMark } from './prank-stage';

interface Rider {
  node: HTMLElement;
  w: number;
  h: number;
}
export interface Track {
  hardware: string;
  marks: RailMark[];
}

/** Contact the sample with feet, or hang from it by the shoulders at the top of a crop. */
export function onPoint(p: XY, w: number, h: number, face: Box): Box {
  return {
    x: bound(p.x - w * 0.5, 0, face.w - w),
    y: bound(p.y - (p.y >= h * 0.91 ? h * 0.96 : h * 0.19), 0, face.h - h),
    w,
    h,
  };
}

export function tracksFor(plot: Plot): Track[] {
  const tracks: Track[] = [];
  const options = [...plot.lines];
  // Keep the first (highest) rail. Subsequent rails should cover other
  // regions, not just be the next four hardware names at the same knee.
  while (options.length > 0 && tracks.length < 4) {
    const coverage = (guide: XY[]) =>
      tracks.length > 0
        ? Math.min(
            ...tracks.map((track) =>
              [0.15, 0.5, 0.85].reduce(
                (sum, t) =>
                  sum +
                  dist(
                    guide[Math.round(t * (guide.length - 1))],
                    track.marks[Math.round(t * (track.marks.length - 1))],
                  ),
                0,
              ),
            ),
          )
        : 0;
    if (tracks.length > 0) options.sort((a, b) => coverage(b.guide) - coverage(a.guide));
    const line = options.shift()!;
    if (line.hardware && tracks.some((t) => t.hardware === line.hardware)) continue;
    const marks = sampleRail({ ...plot, lines: [line] }, '');
    if (marks.length > 1) tracks.push({ hardware: line.hardware, marks });
  }
  return tracks;
}

const chasePose = (p: XY, rider: Rider, lift: number, tilt: number) =>
  `translate3d(${p.x - rider.w * 0.52}px,${p.y - rider.h * 0.94 - lift}px,0) rotate(${tilt}deg)`;

/** Separate the riders over the whole measured circuit, not just at its first sample. */
function departure(boardFrames: Keyframe[], saxFrames: Keyframe[], bart: Rider, lisa: Rider) {
  const n = 192;
  const box = (frame: Keyframe, rider: Rider, board: boolean) => {
    // Apply the same transform about the painted wheel/feet pivot in memory.
    // This does not seek the animations or ask the browser to lay anything out.
    const m = new DOMMatrixReadOnly(String(frame.transform)),
      { w, h } = rider,
      ox = (board ? 0.429 : 0.5) * w,
      oy = (board ? 0.872 : 0.9) * h,
      s = board ? 1.38 : 1,
      x = (w / 2 - ox) * s,
      y = (h / 2 - oy) * s;
    return {
      x: m.e + ox + m.a * x + m.c * y,
      y: m.f + oy + m.b * x + m.d * y,
      w: ((Math.abs(m.a) * w + Math.abs(m.c) * h) * s) / 2,
      h: ((Math.abs(m.b) * w + Math.abs(m.d) * h) * s) / 2,
    };
  };
  let k = 0;
  const path = Array.from({ length: n }, (_, i) => {
    const t = i / n;
    while (k < boardFrames.length - 2 && Number(boardFrames[k + 1].offset) <= t) k++;
    const t0 = Number(boardFrames[k].offset),
      amount = (t - t0) / Math.max(0.00001, Number(boardFrames[k + 1].offset) - t0);
    const between = (a: Box, b: Box): Box => ({
      x: a.x + (b.x - a.x) * amount,
      y: a.y + (b.y - a.y) * amount,
      w: a.w + (b.w - a.w) * amount,
      h: a.h + (b.h - a.h) * amount,
    });
    return {
      board: between(box(boardFrames[k], bart, true), box(boardFrames[k + 1], bart, true)),
      sax: between(box(saxFrames[k], lisa, false), box(saxFrames[k + 1], lisa, false)),
    };
  });
  let best = 0,
    cost = Infinity;
  for (let lead = 1; lead < n; lead++) {
    let score = 0;
    for (let i = 0; i < n; i++) {
      const a = path[i].board,
        b = path[(i + lead) % n].sax,
        dx = Math.abs(b.x - a.x) - a.w - b.w,
        dy = Math.abs(b.y - a.y) - a.h - b.h;
      score += Math.max(0, 10 - Math.max(dx, dy)) ** 2;
      if (score >= cost) break;
    }
    if (score < cost) {
      best = lead;
      cost = score;
    }
  }
  return { phase: best / n, swept: path.flatMap((v) => [v.board, v.sax]) };
}

/** Composite a closed, opaque two-rider circuit. Only the transfers leave real SVG rails. */
export function planCircuit(tracks: Track[], bart: Rider, lisa: Rider) {
  const b: Keyframe[] = [],
    l: Keyframe[] = [];
  for (const [j, { marks }] of tracks.entries()) {
    const next = tracks[(j + 1) % tracks.length].marks;
    const stamp = (t: number, bPose: string, lPose: string) => {
      const offset = (j + t) / tracks.length;
      b.push({ offset, transform: bPose });
      l.push({ offset, transform: lPose });
    };
    const last = marks.length - 1;
    for (const [i, pt] of marks.entries()) {
      const t = i / last,
        ahead = marks[i + 1] ?? {
          x: 2 * pt.x - marks[i - 1].x,
          y: 2 * pt.y - marks[i - 1].y,
        },
        // Lisa overtakes Bart on alternate slopes, then springs off the same lip.
        gap = (j % 2 ? 1 : -1) * 0.18 * Math.sin(t * Math.PI),
        follow = marks[Math.round(bound(t + gap, 0, 1) * last)],
        step = Math.sin(t * Math.PI * 5) ** 2;
      stamp(
        t * 0.81,
        boardPose(pt, ahead, bart.w, bart.h),
        chasePose(follow, lisa, step * 5, step * 7),
      );
    }
    const end = marks[last],
      landing = next[0],
      direction = { x: landing.x + next[1].x - next[0].x, y: landing.y + next[1].y - next[0].y };
    for (const t of [0.2, 0.4, 0.6, 0.8, 1]) {
      const jump = Math.sin(t * Math.PI),
        p = { x: end.x + (landing.x - end.x) * t, y: end.y + (landing.y - end.y) * t },
        lift = jump * Math.min(68, 14 + dist(end, landing) * 0.28);
      const bp =
        t === 1
          ? boardPose(landing, direction, bart.w, bart.h)
          : boardPose(p, { x: p.x + (landing.x >= end.x ? 1 : -1), y: p.y }, bart.w, bart.h, lift);
      stamp(0.81 + 0.19 * t, bp, chasePose(p, lisa, lift * 1.28, -18 * jump));
    }
  }
  const timing = { duration: tracks.length * 3650, iterations: Infinity, easing: 'linear' };
  const { phase, swept } = departure(b, l, bart, lisa);
  return {
    swept,
    start() {
      const board = bart.node.animate(b, timing),
        sax = lisa.node.animate(l, timing);
      sax.currentTime = timing.duration * phase;
      return [board, sax];
    },
  };
}
