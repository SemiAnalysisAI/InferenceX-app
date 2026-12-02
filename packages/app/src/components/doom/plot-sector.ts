import { METRIC_REGISTRY } from '@/components/inference/metric-registry';
import { formatHoverValue } from '@/components/inference/utils/tooltipUtils';
import { axisLabelUnit } from '@/lib/d3-chart/tooltip-shell';
import {
  clamp,
  dist,
  formatXMetric,
  formatYMetric,
  formatYNumber,
  graphs,
  hits,
  seat,
  sectorMap,
  xMetricUnit,
  yMetricUnit,
  type Box,
  type SectorDot,
  type SectorMap,
  type XY,
} from './sector-map';
import type { Cue } from './signals';
import { matrixSector } from './sector-matrix';
import {
  computeVisibleParetoRuns,
  rankVisibleRuns,
  selectRunnerUpFromData,
  selectVisibleLeader,
  selectVisibleRuns,
} from './visible-runs';

const root = '/decorative/doom/';
const STOCK_MOMENT_SELECTOR =
  '[data-testid="uac-plot-pareto-crucible"],[data-testid="uac-plot-perfruler-cyber"],[data-testid="uac-plot-gpulabels-baron"],[data-testid="uac-plot-conclabels-swarm"],[data-testid="uac-plot-chipprice-archvile"],[data-testid="uac-plot-bfg-model"],[data-testid="uac-plot-invuln-pin"],[data-testid="uac-plot-automap"],[data-testid="uac-plot-spawncube"],[data-testid="uac-plot-riptear-span"]';

interface Actor {
  name: string;
  el: HTMLElement;
  box: Box;
}

interface Stage {
  svg: SVGSVGElement;
  under: HTMLDivElement;
  layer: HTMLDivElement;
  map: SectorMap;
  actors: Actor[];
  timers: Set<number>;
  actCleanup: Map<string, number>;
  removed: Map<string, XY[]>;
  knownPaths: Map<string, XY[]>;
  legendState: Map<string, boolean>;
  everHidden: Set<string>;
  lastDominated: SectorDot[];
  lastPin: SectorDot | null;
  lastPinAt: number;
  leaderHw: string;
  leaderPt: SectorDot | null;
  seqSig: string;
  seqLeaderPt: SectorDot | null;
  seqPrevLabel: string;
  iconWallUntil: number;
  lastHoverSeries: string;
  lastHoverActAt: number;
  lastZoomActAt: number;
  zoomCooldownUntil: number;
  suppressEmptyUntil: number;
  queuedSecretTimer: number;
  actMountedAt: number;
  actQueueTimer: number;
  hoverTrailTimer: number;
  pinChainTimers: Set<number>;
  bypassActQueue: boolean;
  prevMapW: number;
  secretsFound: Set<string>;
  lastFilterBefore: { families: number; runs: number; dots: SectorDot[] } | null;
  legendWatchUntil: number;
  pendingAllowSaw: boolean;
  concCursor: number;
  wallCourse: number;
  patrolBeat: number;
  optimalChecked: boolean;
  pinnedDamage: number;
  hoverSide: number | null;
  hoverDamage: number | null;
  zoomSig: string | null;
  actorSeries: string[];
  labelLayoutQueued: boolean;
  grin: number;
  hot: number;
  god: boolean;
  leaderHoverGod: boolean;
  origin: XY;
  raised: boolean;
}

const cast = [
  ['doomguy', 'face-tiers'],
  ['cacodemon', 'caco'],
  ['imp', 'imp-walk'],
  ['pinky', 'pinky-chew'],
  ['cyberdemon', 'cyber-strip'],
  ['revenant', 'revenant'],
  ['marine', 'marine-walk'],
] as const;

const pos = (el: HTMLElement, p: XY) => {
  el.style.left = `${Math.round(p.x)}px`;
  el.style.top = `${Math.round(p.y)}px`;
};

const posActor = (el: HTMLElement, p: XY) => {
  if (typeof el.getAnimations === 'function') {
    for (const anim of el.getAnimations()) {
      if (!(anim as CSSAnimation).animationName) anim.cancel();
    }
  }
  el.style.left = '0px';
  el.style.top = '0px';
  el.style.translate = `${Math.round(p.x)}px ${Math.round(p.y)}px`;
};

const announce = (text: string, cue: Cue) =>
  window.dispatchEvent(new CustomEvent('doom-sector-report', { detail: { text, cue } }));

const gapTier = (m: SectorMap, p?: SectorDot | null) => {
  if (!p) return 0;
  const ratio =
    m.peak.rate > 0 && p.rate > 0
      ? 1 - p.rate / m.peak.rate
      : dist(p, m.peak) / Math.max(1, Math.hypot(m.area.w, m.area.h));
  return Math.round(4 * clamp(ratio, 0, 1));
};

const cleanHw = (hw: string) =>
  (hw || 'GPU').replace(/_.*$/, '').replaceAll('-', ' ').toUpperCase();

const dispHw = (d?: { displayName?: string; hw?: string } | null, map?: SectorMap) => {
  if (d?.displayName && d.displayName !== 'GPU') return d.displayName;
  if (d?.hw && map) {
    const hit = map.dots.find((q) => q.hw === d.hw);
    if (hit?.displayName && hit.displayName !== 'GPU') return hit.displayName;
  }
  return cleanHw(d?.hw || '');
};

const shortHw = (
  d?: { shortName?: string; displayName?: string; hw?: string } | null,
  map?: SectorMap,
) => {
  if (d?.shortName && d.shortName !== 'GPU') return d.shortName;
  if (d?.hw && map) {
    const hit = map.dots.find((q) => q.hw === d.hw);
    if (hit?.shortName && hit.shortName !== 'GPU') return hit.shortName;
  }
  return cleanHw(d?.hw || '');
};

// Tight spiral pickup seating so medkit and green armor stay right beside the #1 and #2 lowest-cost runs (even at 390 px).
function seatPickup(map: SectorMap, target: XY, w: number, h: number, occupied: Box[]): Box {
  const a = map.area,
    minX = Math.max(2, Math.round(a.x)),
    maxX = Math.max(minX, Math.round(a.x + a.w - w)),
    minY = Math.max(2, Math.round(a.y)),
    maxY = Math.max(minY, Math.round(map.axisY - h - 1));

  for (let radius = 11; radius <= 46; radius += 3) {
    for (let step = 0; step < 20; step++) {
      const ang = (step * Math.PI * 2) / 20 - Math.PI * 0.5;
      const x = Math.round(clamp(target.x + Math.cos(ang) * radius - w * 0.5, minX, maxX));
      const y = Math.round(clamp(target.y + Math.sin(ang) * radius - h * 0.5, minY, maxY));
      const b: Box = { x, y, w, h };
      if (
        occupied.some((o) => hits(b, o)) ||
        map.blocked.some((o) => hits(b, o)) ||
        map.dots.some((q) => q.x >= x - 2 && q.x <= x + w + 2 && q.y >= y - 2 && q.y <= y + h + 2)
      )
        continue;
      return b;
    }
  }
  return seat(map, target, w, h, occupied);
}

function pingPong<T>(arr: T[], step: number): T {
  if (arr.length <= 1) return arr[0];
  const span = arr.length - 1;
  const mod = step % (span * 2);
  return arr[mod <= span ? mod : span * 2 - mod];
}

function clampActor(map: SectorMap, x: number, y: number, w: number, h: number): Box {
  const minX = Math.max(2, Math.round(map.area.x + 2));
  const maxX = Math.max(minX, Math.round(map.area.x + map.area.w - w - 2));
  const minY = Math.max(2, Math.round(map.area.y + 2));
  const maxY = Math.max(minY, Math.round(Math.min(map.h - h - 2, map.axisY - h)));
  return {
    x: Math.round(clamp(x, minX, maxX)),
    y: Math.round(clamp(y, minY, maxY)),
    w,
    h,
  };
}

function anchorActorToPoint(map: SectorMap, pt: XY, w: number, h: number): Box {
  const minX = Math.max(2, Math.ceil(map.area.x + 2));
  const maxX = Math.max(minX, Math.floor(map.area.x + map.area.w - w - 2));
  const x = Math.round(clamp(pt.x - w * 0.5, minX, maxX));
  const cx = x + w * 0.5;
  let footY = pt.y;
  if (Math.abs(cx - pt.x) > 1.5 && map.paths.length > 0) {
    let bestD = Infinity;
    for (const path of map.paths) {
      const pts = path.pts;
      for (let i = 0; i + 1 < pts.length; i++) {
        const a = pts[i]!;
        const b = pts[i + 1]!;
        const lo = Math.min(a.x, b.x) - 1;
        const hi = Math.max(a.x, b.x) + 1;
        if (cx < lo || cx > hi) continue;
        const t = Math.abs(b.x - a.x) < 0.01 ? 0.5 : clamp((cx - a.x) / (b.x - a.x), 0, 1);
        const yOnSeg = a.y + (b.y - a.y) * t;
        const d = Math.abs(yOnSeg - pt.y);
        if (d < bestD && d < 72) {
          bestD = d;
          footY = yOnSeg;
        }
      }
    }
  }
  const minY = Math.max(2, Math.ceil(map.area.y + 2));
  const maxY = Math.max(minY, Math.floor(Math.min(map.area.y + map.area.h - h - 2, map.axisY - h)));
  return {
    x,
    y: Math.round(clamp(footY - h + 2, minY, maxY)),
    w,
    h,
  };
}

function interpTrack(pts: XY[], targetCount = 8): XY[] {
  if (pts.length === 0) return [];
  if (pts.length >= targetCount || pts.length === 1) return pts;
  const out: XY[] = [];
  const segs = pts.length - 1;
  const perSeg = Math.max(1, Math.ceil((targetCount - 1) / segs));
  for (let i = 0; i < segs; i++) {
    const u = pts[i],
      v = pts[i + 1];
    for (let k = 0; k < perSeg; k++) {
      const t = k / perSeg;
      out.push({ x: u.x + (v.x - u.x) * t, y: u.y + (v.y - u.y) * t });
    }
  }
  out.push(pts.at(-1)!);
  return out;
}

interface VisibleTrace {
  hw: string;
  pts: XY[];
  mid: XY;
  isPath: boolean;
}

function collectVisibleTraces(map: SectorMap): VisibleTrace[] {
  const out: VisibleTrace[] = [];
  const seenHw = new Set<string>();
  for (const l of map.paths) {
    if (l.pts.length < 2) continue;
    const sorted = [...l.pts].sort((u, v) => u.x - v.x);
    const mid = sorted[Math.floor(sorted.length * 0.5)]!;
    out.push({ hw: l.hw || `path-${out.length}`, pts: sorted, mid, isPath: true });
    if (l.hw) seenHw.add(l.hw);
  }
  const byHw = new Map<string, XY[]>();
  for (const d of map.dots) {
    const key = d.hw || `dot-${d.key}`;
    if (seenHw.has(key)) continue;
    const arr = byHw.get(key) || [];
    arr.push({ x: d.x, y: d.y });
    byHw.set(key, arr);
  }
  for (const [hw, pts] of byHw) {
    const sorted = [...pts].sort((u, v) => u.x - v.x);
    out.push({ hw, pts: sorted, mid: sorted[Math.floor(sorted.length * 0.5)]!, isPath: false });
  }
  out.sort((u, v) => {
    if (u.isPath !== v.isPath) return u.isPath ? -1 : 1;
    const spanU = u.pts.at(-1)!.x - u.pts[0].x + u.pts.length * 4;
    const spanV = v.pts.at(-1)!.x - v.pts[0].x + v.pts.length * 4;
    return spanV - spanU || u.mid.y - v.mid.y;
  });
  return out;
}

const boxOverlapRatio = (a: Box, b: Box): number => {
  const ox = Math.max(0, Math.min(a.x + a.w, b.x + b.w) - Math.max(a.x, b.x));
  const oy = Math.max(0, Math.min(a.y + a.h, b.y + b.h) - Math.max(a.y, b.y));
  const inter = ox * oy;
  if (inter <= 0) return 0;
  return inter / Math.max(1, Math.min(a.w * a.h, b.w * b.h));
};

function pickSeriesTracePoint(
  map: SectorMap,
  traces: VisibleTrace[],
  prevHw: string,
  slotIdx: number,
  phase: number,
  w: number,
  h: number,
  prevBox?: Box,
  takenPts: XY[] = [],
  placedBoxes: Box[] = [],
): { hw: string; pt: XY } {
  if (traces.length === 0) {
    if (map.bars.length > 0) {
      const sortedBars = [...map.bars].sort((b1, b2) => b1.y - b2.y);
      const bar = sortedBars[slotIdx % sortedBars.length]!;
      const frac = [0.28, 0.52, 0.76, 0.4, 0.68][slotIdx % 5]!;
      return { hw: `bar-${slotIdx}`, pt: { x: bar.x + bar.w * frac, y: bar.y + 4 } };
    }
    return { hw: '', pt: map.peak };
  }
  const footErr = (pt: XY) => {
    const b = anchorActorToPoint(map, pt, w, h);
    return Math.hypot(b.x + w * 0.5 - pt.x, b.y + h - pt.y);
  };
  const maxBoxOverlap = (pt: XY) => {
    if (placedBoxes.length === 0) return 0;
    const cand = anchorActorToPoint(map, pt, w, h);
    let worst = 0;
    for (const pb of placedBoxes) {
      const r = boxOverlapRatio(cand, pb);
      if (r > worst) worst = r;
    }
    return worst;
  };
  const isClear = (pt: XY, minSep = 26, maxOv = 0.16) =>
    takenPts.every((t) => Math.hypot(t.x - pt.x, t.y - pt.y) >= minSep) &&
    maxBoxOverlap(pt) <= maxOv;

  const targetFracs = [0.22, 0.68, 0.44, 0.84, 0.12, 0.54, 0.76];
  const prefFrac = targetFracs[(slotIdx + Math.max(0, phase)) % targetFracs.length]!;
  const targetX = map.area.x + map.area.w * prefFrac;

  let chosen = traces.find(
    (t) => prevHw && t.hw === prevHw && t.pts.some((q) => footErr(q) <= 8 && isClear(q, 20, 0.16)),
  );
  if (!chosen) {
    const clearFitting = traces.filter((t) =>
      t.pts.some((q) => footErr(q) <= 8 && isClear(q, 20, 0.16)),
    );
    const lowOvFitting =
      clearFitting.length > 0
        ? clearFitting
        : traces.filter((t) => t.pts.some((q) => footErr(q) <= 10 && maxBoxOverlap(q) <= 0.18));
    const fittingTraces =
      lowOvFitting.length > 0
        ? lowOvFitting
        : traces.filter((t) => t.pts.some((q) => footErr(q) <= 8));
    const searchTraces = fittingTraces.length > 0 ? fittingTraces : traces;
    if (prevBox && prevBox.w > 0 && slotIdx > 0) {
      const ref: XY = { x: prevBox.x + prevBox.w * 0.5, y: prevBox.y + prevBox.h };
      let bestD = Infinity;
      for (const tr of searchTraces) {
        for (const q of tr.pts) {
          if (fittingTraces.length > 0 && footErr(q) > 10) continue;
          if (lowOvFitting.length > 0 && maxBoxOverlap(q) > 0.18) continue;
          const d = Math.hypot(q.x - ref.x, q.y - ref.y);
          if (d < bestD) {
            bestD = d;
            chosen = tr;
          }
        }
      }
    }
    if (!chosen) chosen = searchTraces[slotIdx % searchTraces.length]!;
  }
  const a = map.area;
  const inBounds = (q: XY) =>
    q.x >= a.x + w * 0.5 + 2 &&
    q.x <= a.x + a.w - w * 0.5 - 2 &&
    q.y >= a.y + h - 2 &&
    q.y <= map.axisY - 2;
  const strictPool = chosen.pts.filter((q) => footErr(q) <= 8 && isClear(q, 22, 0.16));
  const nonOverlapPool = chosen.pts.filter((q) => footErr(q) <= 10 && maxBoxOverlap(q) <= 0.18);
  if (strictPool.length > 0 || nonOverlapPool.length > 0) {
    const pool = strictPool.length > 0 ? strictPool : nonOverlapPool;
    let bestPt = pool[0]!;
    let bestDistX = Infinity;
    for (const q of pool) {
      const dx = Math.abs(q.x - targetX);
      if (dx < bestDistX) {
        bestDistX = dx;
        bestPt = q;
      }
    }
    return { hw: chosen.hw, pt: bestPt };
  }

  // If the chosen trace is crowded (e.g. phone 390 lower-right convergence), scan all visible traces & dots, then axisY floor ledges so no two cast boxes ever overlap > 18%.
  let globalBest: { hw: string; pt: XY; ov: number; dist: number } | null = null;
  for (const tr of traces) {
    for (const q of tr.pts) {
      if (footErr(q) > 12 && !inBounds(q)) continue;
      const ov = maxBoxOverlap(q);
      const d = Math.abs(q.x - targetX);
      if (
        !globalBest ||
        (ov <= 0.18 && globalBest.ov > 0.18) ||
        (Math.abs(ov - globalBest.ov) < 0.03 && d < globalBest.dist) ||
        ov < globalBest.ov - 0.03
      ) {
        globalBest = { hw: tr.hw, pt: q, ov, dist: d };
      }
    }
  }
  if (!globalBest || globalBest.ov > 0.18) {
    for (let step = 0; step <= 16; step++) {
      const fx = a.x + w * 0.5 + 4 + ((a.w - w - 8) * step) / 16;
      const floorPt: XY = { x: fx, y: map.axisY };
      const ov = maxBoxOverlap(floorPt);
      const d = Math.abs(fx - targetX);
      if (
        !globalBest ||
        ov < globalBest.ov - 0.02 ||
        (ov <= 0.18 && globalBest.ov <= 0.18 && d < globalBest.dist)
      ) {
        globalBest = { hw: chosen.hw, pt: floorPt, ov, dist: d };
      }
    }
  }
  if (globalBest) return { hw: globalBest.hw, pt: globalBest.pt };

  const fitPts = chosen.pts.filter(inBounds);
  const pool = fitPts.length > 0 ? fitPts : chosen.pts;
  const idx = clamp(Math.round(prefFrac * (pool.length - 1)), 0, pool.length - 1);
  return { hw: chosen.hw, pt: pool[idx]! };
}

function buildLineTracks(map: SectorMap) {
  const a = map.area;
  if (map.paths.length === 0 && map.bars.length > 0) {
    const sortedBars = [...map.bars].sort((b1, b2) => b1.y - b2.y);
    const topBar = sortedBars[0];
    const midBar = sortedBars[Math.min(1, sortedBars.length - 1)];
    const lowBar = sortedBars[Math.min(2, sortedBars.length - 1)];
    return {
      frontier: [
        { x: topBar.x + topBar.w * 0.24, y: topBar.y + 4 },
        { x: topBar.x + topBar.w * 0.58, y: topBar.y + 4 },
        { x: topBar.x + topBar.w * 0.88, y: topBar.y + 4 },
      ],
      second: [
        { x: midBar.x + midBar.w * 0.3, y: midBar.y + 4 },
        { x: midBar.x + midBar.w * 0.78, y: midBar.y + 4 },
        { x: lowBar.x + lowBar.w * 0.55, y: lowBar.y + 4 },
      ],
      seriesHops: sortedBars.slice(0, 4).map((b) => ({
        x: b.x + b.w * 0.84,
        y: b.y + b.h * 0.5,
      })),
      kneeWalk: [
        { x: midBar.x + midBar.w * 0.72, y: midBar.y + 4 },
        { x: topBar.x + topBar.w * 0.72, y: topBar.y + 4 },
      ],
      axisXs: [a.x + a.w * 0.18, a.x + a.w * 0.52, a.x + a.w * 0.82],
      lowPoint: { x: lowBar.x + lowBar.w * 0.45, y: Math.min(map.axisY, lowBar.y + lowBar.h) },
    };
  }

  const traces = collectVisibleTraces(map);
  const p0 = traces[0]?.pts || (map.dots.length > 0 ? [map.peak] : [map.knee]);
  const p1 = traces[1]?.pts || p0;
  const hops: XY[] = traces
    .slice(0, 4)
    .map((tr, i) => tr.pts[Math.floor(tr.pts.length * ([0.62, 0.48, 0.36, 0.72][i] ?? 0.5))]!)
    .filter(Boolean);

  let kneePt: XY = p0[Math.floor(p0.length * 0.5)] || map.knee;
  let bestDist = Infinity;
  let kneeIdx = 0;
  p0.forEach((pt, idx) => {
    const d = dist(pt, map.knee);
    if (d < bestDist) {
      bestDist = d;
      kneePt = pt;
      kneeIdx = idx;
    }
  });
  const kneeWalk = [
    p0[Math.max(0, kneeIdx - 2)] || kneePt,
    kneePt,
    p0[Math.min(p0.length - 1, kneeIdx + 2)] || kneePt,
  ];
  const lowDot =
    [...map.dots].sort((u, v) => v.y - u.y)[Math.min(1, Math.max(0, map.dots.length - 1))] ||
    map.tail;
  const axisXs = [
    Math.max(a.x + 28, Math.min(a.x + a.w - 34, a.x + a.w * 0.24)),
    Math.max(a.x + 28, Math.min(a.x + a.w - 34, a.x + a.w * 0.54)),
    Math.max(a.x + 28, Math.min(a.x + a.w - 34, p0.at(-1)?.x ?? a.x + a.w * 0.82)),
  ];
  return {
    frontier: p0,
    second: p1,
    seriesHops: hops.length > 0 ? hops : [p0[0] || map.peak],
    kneeWalk,
    axisXs,
    lowPoint: lowDot,
  };
}

function readSequenceLabel(): string {
  const sp = new URLSearchParams(location.search);
  const qSeq = sp.get('i_seq') || sp.get('g_seq') || sp.get('sequence') || '';
  const btnText =
    document
      .querySelector<HTMLElement>(
        '[data-testid="scenario-selector"],#scenario-select,[id^="scenario-select"]',
      )
      ?.textContent?.trim() || '';
  return (btnText || qSeq || '8K / 1K').replaceAll(/\s+/g, ' ');
}

const dotMetricVal = (d: SectorDot) => (d.yVal > 0 ? d.yVal : Math.max(0.01, d.rate));
const dotChainVal = (d: SectorDot) => (d.yVal > 0 ? d.yVal : Math.max(1, d.rate));

const overlapArea = (a: Box, b: Box) => {
  const ox = Math.max(0, Math.min(a.x + a.w, b.x + b.w) - Math.max(a.x, b.x));
  const oy = Math.max(0, Math.min(a.y + a.h, b.y + b.h) - Math.max(a.y, b.y));
  return ox * oy;
};

const makeMonsterTag = (
  map: SectorMap,
  cx: number,
  footY: number,
  text: string,
  tone = '',
): HTMLSpanElement => {
  const tag = document.createElement('span');
  tag.className = 'uac-monster-tag';
  if (tone) tag.dataset.tone = tone;
  tag.dataset.anchorX = String(Math.round(cx));
  tag.dataset.anchorY = String(Math.round(footY));
  tag.textContent = text;
  const estW = Math.max(54, text.length * 7.4 + 14);
  const minX = Math.max(4, Math.round(map.area.x + 4));
  const maxX = Math.max(minX, Math.round(map.area.x + map.area.w - estW - 4));
  const minY = Math.max(4, Math.round(map.area.y + 4));
  const maxY = Math.max(minY, Math.round(map.axisY - 20));
  pos(tag, { x: clamp(cx - estW * 0.5, minX, maxX), y: clamp(footY + 2, minY, maxY) });
  return tag;
};

const fmtSec = (v: number) => `${v.toFixed(2)}s`;

const findSoulsphereDot = (map: SectorMap): { dot: SectorDot; metric: string } | null => {
  const byJoules = map.dots
    .filter((d) => d.joulesOut > 0)
    .sort((a, b) => a.joulesOut - b.joulesOut);
  if (byJoules[0]) {
    return {
      dot: byJoules[0],
      metric: `${formatHoverValue(byJoules[0].joulesOut)} J/tok`,
    };
  }
  const byMw = map.dots.filter((d) => d.tpPerMw > 0).sort((a, b) => b.tpPerMw - a.tpPerMw);
  if (byMw[0]) {
    return {
      dot: byMw[0],
      metric: `${formatHoverValue(byMw[0].tpPerMw)} tok/s/MW`,
    };
  }
  if (map.costs[0] && map.costs[0].cost > 0) {
    return {
      dot: map.costs[0],
      metric: `$${formatHoverValue(map.costs[0].cost)}`,
    };
  }
  return map.dots[0]
    ? {
        dot: map.peak,
        metric: `${formatHoverValue(map.peak.rate)} tok/s/chip`,
      }
    : null;
};

const beatenOnBothAxes = (map: SectorMap, target: SectorDot): SectorDot[] =>
  map.dots.filter((q) => {
    if (q.key === target.key) return false;
    const betterX = map.latencyX ? target.x <= q.x + 0.5 : target.x >= q.x - 0.5;
    const betterY = map.costMetric ? target.y >= q.y - 0.5 : target.y <= q.y + 0.5;
    return betterX && betterY && (Math.abs(target.x - q.x) > 1 || Math.abs(target.y - q.y) > 1);
  });

const evalNightmareDot = (d: SectorDot) => {
  if (d.medTtft > 0 && d.p99Ttft > 0) {
    return { ratio: d.p99Ttft / d.medTtft, med: d.medTtft, p99: d.p99Ttft, tag: 'TTFT' };
  }
  if (d.medE2e > 0 && d.p99E2e > 0) {
    return { ratio: d.p99E2e / d.medE2e, med: d.medE2e, p99: d.p99E2e, tag: 'E2E' };
  }
  return null;
};

const isZh = () =>
  /^zh/i.test(document.documentElement.lang || '') || location.pathname.startsWith('/zh');

const worstVisibleP99Info = (map?: SectorMap | null) => {
  let worst = 0;
  let worstDot: SectorDot | null = null;
  let kind: 'P99 TTFT' | 'P99 E2E' = 'P99 TTFT';
  if (map) {
    for (const d of map.dots) {
      const ttft = d.p99Ttft || 0;
      const e2e = d.p99E2e || 0;
      if (ttft >= e2e && ttft > worst) {
        worst = ttft;
        worstDot = d;
        kind = 'P99 TTFT';
      } else if (e2e > ttft && e2e > worst) {
        worst = e2e;
        worstDot = d;
        kind = 'P99 E2E';
      }
    }
  }
  const tier =
    worst <= 0 ? 0 : worst < 3.5 ? 0 : worst < 10 ? 1 : worst < 25 ? 2 : worst < 55 ? 3 : 4;
  return { worst, tier, dot: worstDot, kind };
};

const dotSig = (m: SectorMap | null) =>
  !m || m.dots.length === 0
    ? ''
    : `${m.dots.length}|${m.xAxisTitle}|${m.yAxisTitle}|${m.dots
        .slice(0, 14)
        .map((d) => `${d.key}:${Math.round(d.x * 2)},${Math.round(d.y * 2)}`)
        .join(';')}`;

const formatTokPerDollar = (v: number): string => formatHoverValue(v);

const tokenizeLosslessCaption = (s: string): string[] => {
  const out: string[] = [];
  let buf = '';
  for (const ch of s) {
    if (ch === ' ') {
      if (buf) out.push(`${buf} `);
      buf = '';
    } else if (ch === '（' && buf) {
      out.push(buf);
      buf = ch;
    } else if (ch === '）' || ch === '，' || ch === '；') {
      buf += ch;
      out.push(buf);
      buf = '';
    } else {
      buf += ch;
    }
  }
  if (buf) out.push(buf);
  return out;
};

const appendLineBreaksAtSeparators = (badge: HTMLSpanElement, text: string): boolean => {
  if (
    innerWidth >= 660 ||
    badge.closest('.uac-table-crucible-overlay') ||
    text.length < 28 ||
    (!text.includes(' // ') && !text.includes(' · '))
  ) {
    return false;
  }
  const tokens = text.split(/(?<sep> \/\/ | · )/);
  if (tokens.length < 3) return false;
  const totalW = estWeightedChars(text);
  if (totalW <= 34) return false;
  const targetSplit = totalW * 0.48;
  let bestBreakIdx = -1;
  let bestDiff = Infinity;
  let accW = 0;
  for (let i = 0; i < tokens.length - 2; i += 2) {
    accW += estWeightedChars(`${tokens[i] ?? ''}${tokens[i + 1] ?? ''}`);
    const remW = totalW - accW;
    if (accW >= 14 && remW >= 12 && accW <= 54 && remW <= 54) {
      const diff = Math.abs(accW - targetSplit);
      if (diff < bestDiff) {
        bestDiff = diff;
        bestBreakIdx = i;
      }
    }
  }
  if (bestBreakIdx < 0) return false;
  badge.textContent = '';
  for (let i = 0; i < tokens.length; i += 2) {
    const chunk = `${tokens[i] ?? ''}${tokens[i + 1] ?? ''}`;
    badge.append(document.createTextNode(chunk));
    if (i === bestBreakIdx) {
      badge.append(document.createElement('br'));
    }
  }
  return true;
};

const renderBadgePageContent = (
  badge: HTMLSpanElement,
  pages: string[],
  pageIndex: number,
  desktopMultiline: boolean,
  rawText: string,
) => {
  const total = pages.length;
  const safeIdx = clamp(pageIndex, 0, Math.max(0, total - 1));
  badge.dataset.platePage = String(safeIdx + 1);
  badge.dataset.platePages = String(total);
  badge.textContent = '';
  if (desktopMultiline && total === 1) {
    const rows = rawText.split('\n').filter(Boolean);
    if (rows.length > 1) {
      badge.dataset.multirow = 'true';
      for (const row of rows) {
        const span = document.createElement('span');
        span.className = 'uac-badge-row';
        span.textContent = row;
        badge.append(span);
      }
      return;
    }
  }
  delete badge.dataset.multirow;
  const pageText = pages[safeIdx] ?? rawText;
  if (
    innerWidth < 660 &&
    !desktopMultiline &&
    total === 1 &&
    appendLineBreaksAtSeparators(badge, pageText)
  ) {
    return;
  }
  badge.textContent = pageText;
  if (total > 1) {
    const pip = document.createElement('em');
    pip.className = 'uac-badge-pip';
    pip.textContent = `[${safeIdx + 1}/${total}]`;
    badge.append(pip);
  }
};

const countChangelogDrawerCommits = (popRoot: HTMLElement | null): number => {
  if (!popRoot) return 0;
  let commitCount = 0;
  for (const ul of popRoot.querySelectorAll<HTMLUListElement>('ul')) {
    const prevLabel = (ul.previousElementSibling?.textContent || '').trim().toLowerCase();
    if (prevLabel === 'description' || prevLabel === '说明') {
      commitCount += ul.querySelectorAll(':scope > li').length;
    }
  }
  if (commitCount === 0) {
    commitCount = popRoot.querySelectorAll('ul.list-disc > li').length;
  }
  return commitCount;
};

const parallelWidthScore = (d: SectorDot) =>
  Math.max(d.tp || 0, (d.preGpu || 0) + (d.decGpu || 0), d.decTp || 0, d.preTp || 0);

const readActiveTcoBasisLabel = (): string => {
  const candidates = [
    ...document.querySelectorAll<HTMLElement>(
      '[data-testid="tco-basis-toggle"] [aria-pressed="true"],[data-testid="tco-basis-toggle"] [data-state="on"],[data-testid="tco-basis-toggle"] button.bg-background',
    ),
  ];
  const visible = candidates.find((el) => el.getBoundingClientRect().width > 0) || candidates[0];
  return (visible?.textContent || '').replaceAll(/\s+/g, ' ').trim();
};

const readCostTierUiSig = (): string => {
  const tText = (
    document.querySelector<HTMLElement>('[data-testid="cost-tier-selector"]')?.textContent || ''
  )
    .replaceAll(/\s+/g, ' ')
    .trim();
  return `${tText}|${readActiveTcoBasisLabel()}`;
};

type StockMomentSpec =
  | { kind: 'pareto' }
  | { kind: 'perfruler' }
  | { kind: 'gpulabels' }
  | { kind: 'conclabels' }
  | { kind: 'parallelcaco' }
  | { kind: 'chipprice'; chipKey: string }
  | null;

const EN_SHORT_MONTHS = [
  'Jan',
  'Feb',
  'Mar',
  'Apr',
  'May',
  'Jun',
  'Jul',
  'Aug',
  'Sep',
  'Oct',
  'Nov',
  'Dec',
];

const formatIsoDateStock = (raw: string, zh: boolean, useShortEn = false): string => {
  const m = /^(?<yr>\d{4})-(?<mo>\d{2})-(?<dy>\d{2})$/.exec(raw.trim());
  if (!m?.groups) return raw.trim();
  const yr = Number(m.groups.yr);
  const mo = Number(m.groups.mo);
  const dy = Number(m.groups.dy);
  if (zh) return `${yr}年${mo}月${dy}日`;
  if (useShortEn && mo >= 1 && mo <= 12) return `${EN_SHORT_MONTHS[mo - 1]} ${dy}, ${yr}`;
  return raw.trim();
};

const estWeightedChars = (txt: string): number => {
  let w = 0;
  for (let i = 0; i < txt.length; i++) {
    w += (txt.codePointAt(i) ?? 0) > 11903 ? 1.78 : 1;
  }
  return w;
};

const isTableNumericCell = (v: string): boolean =>
  /\$?\d/.test(v) && !/^(?:fp\d+|int\d+|bf16|nvfp4|mxfp\d+)$/i.test(v.trim());

const normDotChipHay = (d: SectorDot): string =>
  `${d.hw} ${d.displayName} ${d.shortName}`.replaceAll(/[^a-z0-9]/gi, '').toLowerCase();

const readActiveRunDateButtonText = (fallbackIso = '', zh = false): string => {
  const btns = [
    ...document.querySelectorAll<HTMLElement>(
      '[data-testid="inference-run-context"] button:not(#run-select):not([data-testid="run-changelog-trigger"]):not([aria-label])',
    ),
  ];
  for (const b of btns) {
    const txt = (b.textContent || '').replaceAll(/\s+/g, ' ').trim();
    if (/\b20\d{2}\b|20\d{2}年/.test(txt)) return txt;
  }
  if (fallbackIso) return formatIsoDateStock(fallbackIso, zh, true);
  return '';
};

const latchedStockSwitches = new Map<string, boolean>();
const isStockSwitchOn = (testId: string): boolean => {
  const btn = document.querySelector<HTMLElement>(
    `[data-testid="${testId}"],#${CSS.escape(testId)}`,
  );
  if (btn) {
    const on = btn.getAttribute('aria-checked') === 'true' || btn.dataset.state === 'checked';
    latchedStockSwitches.set(testId, on);
    return on;
  }
  if (
    testId === 'chart-0-pareto-frontier' &&
    document.querySelector('svg[data-testid="d3-chart-svg"] path.global-pareto-frontier')
  ) {
    return true;
  }
  if (
    testId === 'scatter-perf-ruler' &&
    document.querySelector('svg[data-testid="d3-chart-svg"] g.perf-rulers-layer')
  ) {
    return true;
  }
  if (
    document.querySelector(graphs) ||
    document.querySelector('[data-testid="legend-advanced-toggle"]')
  ) {
    return latchedStockSwitches.get(testId) ?? false;
  }
  return false;
};

const fallbackActiveStockSwitch = (): StockMomentSpec => {
  if (isStockSwitchOn('chart-0-pareto-frontier')) return { kind: 'pareto' };
  if (isStockSwitchOn('scatter-perf-ruler')) return { kind: 'perfruler' };
  if (isStockSwitchOn('scatter-point-labels')) return { kind: 'gpulabels' };
  if (isStockSwitchOn('scatter-concurrency-labels')) return { kind: 'conclabels' };
  if (isStockSwitchOn('scatter-parallelism-labels')) return { kind: 'parallelcaco' };
  return null;
};

const normalizeHwStem = (raw: string): string =>
  raw
    .toLowerCase()
    .replace(/_(?:trt|sglang|vllm|dynamo|nim|mori|atom|mtp|disagg|ep\d+|tp\d+|dp\d+).*$/i, '')
    .replaceAll(/[^a-z0-9]/g, '');

const stampStockBadge = (badge: HTMLSpanElement, rawNumbers: string) => {
  badge.dataset.stockNumbers = 'true';
  badge.dataset.printedNumbers = rawNumbers;
  return badge;
};

const gpuCountOf = (d: SectorDot): number =>
  Math.max(1, Math.round(d.physicalChips || d.preGpu + d.decGpu || d.tp || 1));

const isAnyCostAxisActive = (map: SectorMap): boolean =>
  map.costMetric ||
  /cost|\$|tok\/\$|per\s+million|成本|美元|每百万/i.test(`${map.xAxisTitle} ${map.yAxisTitle}`);

const formatStockPerfRatioNum = (raw: number): string => {
  const r = Math.max(1, raw);
  if (!Number.isFinite(r)) return '1.00';
  if (r >= 100) return String(Math.round(r));
  if (r >= 10) return r.toFixed(1);
  return r.toFixed(2);
};

const interpSeriesYAtX = (pts: XY[], targetX: number): number | null => {
  if (pts.length === 0) return null;
  const sorted = [...pts].sort((a, b) => a.x - b.x);
  if (targetX < sorted[0]!.x - 16 || targetX > sorted.at(-1)!.x + 16) return null;
  if (sorted.length === 1) return sorted[0]!.y;
  for (let i = 0; i < sorted.length - 1; i++) {
    const p0 = sorted[i]!;
    const p1 = sorted[i + 1]!;
    if (targetX >= p0.x - 0.5 && targetX <= p1.x + 0.5) {
      const dx = p1.x - p0.x;
      if (Math.abs(dx) < 0.01) return (p0.y + p1.y) * 0.5;
      const t = clamp((targetX - p0.x) / dx, 0, 1);
      return p0.y + (p1.y - p0.y) * t;
    }
  }
  return Math.abs(targetX - sorted[0]!.x) < Math.abs(targetX - sorted.at(-1)!.x)
    ? sorted[0]!.y
    : sorted.at(-1)!.y;
};

const readModelButtonLabel = (): string =>
  (document.querySelector<HTMLElement>('[data-testid="model-selector"]')?.textContent || '')
    .replaceAll(/\s+/g, ' ')
    .trim();

const readActivePrecisions = (): string[] => {
  const out = new Set<string>();
  const raw = (
    document.querySelector<HTMLElement>('[data-testid="precision-multiselect"]')?.textContent || ''
  ).toUpperCase();
  for (const m of raw.matchAll(/NVFP4|MXFP4|MXFP8|BF16|FP16|FP8|FP4|INT8|INT4/g)) {
    out.add(m[0]);
  }
  const urlPrec = new URLSearchParams(location.search).get('i_prec') || '';
  for (const part of urlPrec.split(',')) {
    const clean = part.trim().toUpperCase();
    if (clean) out.add(clean);
  }
  return [...out];
};

const collectVisibleSeriesLeaders = (map: SectorMap): SectorDot[] => {
  const byHw = new Map<string, SectorDot>();
  for (const d of map.dots) {
    const k = cleanHw(d.hw || d.shortName) || d.key;
    const cur = byHw.get(k);
    if (
      !cur ||
      (map.costMetric
        ? (d.yVal || d.rate) < (cur.yVal || cur.rate)
        : (d.yVal || d.rate) > (cur.yVal || cur.rate))
    ) {
      byHw.set(k, d);
    }
  }
  return [...byHw.values()]
    .sort((a, b) =>
      map.costMetric
        ? (a.yVal || a.rate) - (b.yVal || b.rate)
        : (b.yVal || b.rate) - (a.yVal || a.rate),
    )
    .slice(0, 14);
};

interface ObsRect {
  x: number;
  y: number;
  r: number;
  b: number;
  wgt: number;
}
interface BudgetSizes {
  wBudget: number;
  bw: number;
  bh: number;
}
const toObs = (bx: Box, wgt: number): ObsRect => ({
  x: bx.x,
  y: bx.y,
  r: bx.x + bx.w,
  b: bx.y + bx.h,
  wgt,
});
const hitsAnyObs = (bx: Box, list: ObsRect[]): boolean => {
  const rx = bx.x + bx.w;
  const by = bx.y + bx.h;
  for (const o of list) {
    if (bx.x < o.r && rx > o.x && bx.y < o.b && by > o.y) return true;
  }
  return false;
};

export function mountSector() {
  const clearMatrix = matrixSector();
  const stages = new Map<SVGSVGElement, Stage>(),
    reduce = matchMedia('(prefers-reduced-motion: reduce)'),
    forced = matchMedia('(forced-colors: active)');
  let zh = isZh();
  const late2 = 0,
    late3 = 0;
  let queued = 0,
    late = 0,
    dead = false,
    refreshTimer = 0,
    scrollFrame = 0,
    idleTimer = 0,
    idleBeat = 0,
    lastModel = new URLSearchParams(location.search).get('g_model') || '',
    volleyDue = 0,
    lastMetric = location.search,
    cheat = 0,
    pulseTimer = 0,
    pulseRaf1 = 0,
    pulseRaf2 = 0,
    pulseAt = -5000,
    pulse: HTMLElement | null = null,
    summonTimer = 0,
    summonBanner: HTMLElement | null = null,
    prevEmpty = false,
    activeMenu:
      | 'none'
      | 'model'
      | 'precision'
      | 'run'
      | 'stat'
      | 'xaxis'
      | 'yaxis'
      | 'costtier'
      | 'gpu'
      | 'sequence' = 'none',
    prevPrecisionList: string[] = [],
    svgDragActive = false,
    svgDragStart: XY = { x: 0, y: 0 },
    svgDragMoved = false,
    modelSweepFollowTimer = 0,
    tableCrucibleTimer = 0,
    tableCrucibleHoldTimer = 0,
    tableCruciblePageTimers: number[] = [],
    tableCrucibleActive = false,
    tableObserver: MutationObserver | null = null,
    observedTableRoot: HTMLElement | null = null,
    lastTableCrucibleSig = '',
    viewportPlate: HTMLDivElement | null = null,
    viewportPlateTimer = 0,
    badgeProbeHost: HTMLDivElement | null = null,
    badgeProbe: HTMLSpanElement | null = null,
    badgeProbePool: HTMLSpanElement[] = [],
    pendingChangelogTimer = 0,
    pendingRunStepTimer = 0,
    pendingCostTierTimer = 0,
    costTierPrevY = 0,
    costTierPrevSig = '',
    runMenuOpenedAt = 0,
    lastTableLead: {
      hwName: string;
      shortName: string;
      conc: number;
      metricEn: string;
      metricZh: string;
      rowCount: number;
    } | null = null,
    pendingBeforeFamilies = 0,
    pendingBeforeRuns = 0,
    pendingBeforeDots: SectorDot[] = [],
    pinchSpan = 0,
    lastPinchAt = -2000;
  const touchPts = new Map<number, XY>();

  const cleanups: (() => void)[] = [];
  const listen = (
    o: EventTarget,
    name: string,
    fn: EventListener,
    options?: AddEventListenerOptions | boolean,
  ) => {
    o.addEventListener(name, fn, options);
    cleanups.push(() => o.removeEventListener(name, fn, options));
  };
  const L = (en: string, cn: string) => {
    zh = isZh();
    return zh ? cn : en;
  };
  const fmtConc = (n: number): string => {
    const formatted = Number.isFinite(n) ? n.toLocaleString('en-US') : String(n);
    return L(`conc ${formatted}`, `并发 ${formatted}`);
  };
  const after = (s: Stage, ms: number, fn: () => void): number => {
    const id = window.setTimeout(() => {
      s.timers.delete(id);
      if (!dead && s?.svg?.isConnected && s?.map) fn();
    }, ms);
    s.timers.add(id);
    return id;
  };
  const primary = () =>
    [...stages.values()].sort(
      (a, b) =>
        Math.abs(a.origin.y - innerHeight * 0.25) - Math.abs(b.origin.y - innerHeight * 0.25),
    )[0];

  const clearViewportMomentPlate = () => {
    clearTimeout(viewportPlateTimer);
    viewportPlateTimer = 0;
    viewportPlate?.remove();
    viewportPlate = null;
  };

  const isStageVisibleInViewport = (s: Stage, minPx = 112): boolean => {
    const r = s.svg.getBoundingClientRect();
    if (r.top < 48) return false;
    const visH = Math.min(r.bottom, innerHeight) - Math.max(r.top, 56);
    return visH >= minPx;
  };

  const showViewportMomentPlate = (s: Stage, iconCls: string, caption: string, holdMs = 4400) => {
    if (
      dead ||
      innerWidth >= 660 ||
      Object.hasOwn(document.documentElement.dataset, 'inferencexEmbed') ||
      isStageVisibleInViewport(s, 112)
    ) {
      clearViewportMomentPlate();
      return;
    }
    clearTimeout(viewportPlateTimer);
    if (!viewportPlate || !viewportPlate.isConnected) {
      const wrap = document.createElement('div');
      wrap.className = 'uac-viewport-moment-plate no-export';
      wrap.dataset.testid = 'uac-viewport-moment-plate';
      wrap.setAttribute('aria-hidden', 'true');
      document.body.append(wrap);
      viewportPlate = wrap;
    }
    viewportPlate.textContent = '';
    const icon = document.createElement('i');
    icon.className = `uac-viewport-moment-icon ${iconCls}`;
    const txt = document.createElement('span');
    txt.className = 'uac-viewport-moment-text';
    txt.textContent = caption
      .replaceAll(/\s*\n+\s*/g, ' · ')
      .replaceAll(/\s+/g, ' ')
      .trim();
    viewportPlate.append(icon, txt);
    viewportPlateTimer = window.setTimeout(() => {
      viewportPlateTimer = 0;
      clearViewportMomentPlate();
    }, holdMs);
  };

  const idleSides = [1, 0, 1, 2] as const;
  const face = (s: Stage, side?: number, damage?: number) => {
    const look =
      side ?? s.hoverSide ?? (reduce.matches ? 1 : idleSides[idleBeat % idleSides.length]);
    const p99Info = worstVisibleP99Info(s.map);
    const tier =
      p99Info.worst > 0
        ? Math.max(p99Info.tier, damage ?? 0)
        : (damage ?? s.hoverDamage ?? s.pinnedDamage);
    const isGod = s.god || s.leaderHoverGod;
    const isGrin = performance.now() < s.grin;
    const index = isGod ? 20 : Math.min(4, tier) * 4 + (isGrin ? 3 : look);
    const posStr = `${index * 5}% center`;
    s.actors[0].el.style.backgroundPosition = posStr;
    s.actors[0].el.dataset.frame = String(index);
    s.actors[0].el.dataset.gaze = look === 0 ? 'left' : look === 2 ? 'right' : 'center';
    s.actors[0].el.dataset.bloodTier = String(Math.min(4, tier));
    if (isGrin) s.actors[0].el.dataset.grin = 'true';
    else delete s.actors[0].el.dataset.grin;
    if (isGod) s.actors[0].el.dataset.godAura = 'true';
    else delete s.actors[0].el.dataset.godAura;

    const hudMug = s.layer.querySelector<HTMLElement>('.uac-act-doomguy-mug');
    if (hudMug) {
      hudMug.style.backgroundPosition = posStr;
      hudMug.dataset.frame = String(index);
      hudMug.dataset.gaze = s.actors[0].el.dataset.gaze;
      hudMug.dataset.bloodTier = s.actors[0].el.dataset.bloodTier;
    }
  };

  const glideActor = (actor: Actor, next: Box, jumpArc = 0) => {
    const prev = actor.box;
    if (Math.hypot(next.x - prev.x, next.y - prev.y) < 2) return;
    if (next.x < prev.x - 2) actor.el.dataset.flip = 'left';
    else if (next.x > prev.x + 2) delete actor.el.dataset.flip;
    actor.box = next;
    posActor(actor.el, next);
    if (reduce.matches) return;
    actor.el.getAnimations().forEach((a) => {
      if ((a as CSSAnimation).animationName) return;
      a.cancel();
    });
    const frames =
      jumpArc > 0
        ? [
            { translate: `${Math.round(prev.x)}px ${Math.round(prev.y)}px` },
            {
              translate: `${Math.round((prev.x + next.x) * 0.5)}px ${Math.max(2, Math.round(Math.min(prev.y, next.y) - jumpArc))}px`,
            },
            { translate: `${Math.round(next.x)}px ${Math.round(next.y)}px` },
          ]
        : [
            { translate: `${Math.round(prev.x)}px ${Math.round(prev.y)}px` },
            { translate: `${Math.round(next.x)}px ${Math.round(next.y)}px` },
          ];
    actor.el.animate(frames, {
      duration: 1850,
      easing: jumpArc > 0 ? 'cubic-bezier(0.25, 0.7, 0.35, 1)' : 'ease-in-out',
    });
  };

  const spawnSkirmishFireball = (s: Stage, from: Box, to: Box) => {
    if (reduce.matches) return;
    const ball = document.createElement('img');
    ball.src = `${root}plasma.webp`;
    ball.alt = '';
    ball.className = 'uac-sector-guest uac-skirmish-ball';
    ball.dataset.action = 'skirmish';
    const sx = from.x + from.w * 0.5 - 8,
      sy = from.y + from.h * 0.42 - 8,
      tx = to.x + to.w * 0.5 - 8,
      ty = to.y + to.h * 0.42 - 8;
    posActor(ball, { x: sx, y: sy });
    s.layer.append(ball);
    ball.animate(
      [
        {
          translate: `${Math.round(sx)}px ${Math.round(sy)}px`,
          opacity: 0.96,
          scale: '0.85',
        },
        {
          translate: `${Math.round((sx + tx) * 0.5)}px ${Math.round(Math.min(sy, ty) - 18)}px`,
          opacity: 1,
          scale: '1.12',
        },
        {
          translate: `${Math.round(tx)}px ${Math.round(ty)}px`,
          opacity: 0.15,
          scale: '0.7',
        },
      ],
      { duration: 920, easing: 'ease-out', fill: 'forwards' },
    );
    after(s, 960, () => ball.remove());
  };

  const stepLinePatrol = (s: Stage) => {
    const map = s.map;
    if (
      !map ||
      s.layer.querySelector('.uac-act, .uac-act-badge, .uac-monster-tag') ||
      (map.bars.length === 0 &&
        map.dots.length === 0 &&
        (map.hasPointLayer || map.paths.length === 0))
    )
      return;
    s.patrolBeat = (s.patrolBeat + 1) % 24;
    const beat = s.patrolBeat;
    const traces = collectVisibleTraces(map);
    const tracks = buildLineTracks(map);

    const patrolPlaced: Box[] = [];
    if (s.actors[0]?.box.w) patrolPlaced.push(s.actors[0].box);
    const patrolPts: XY[] = [];

    // 3) Pinky charges along the X-axis inside plot clip, landing flush on axisY.
    const pinky = s.actors[3];
    if (pinky?.box.w) {
      const targetX = pingPong(tracks.axisXs, beat);
      const lunge = beat % 4 === 2 && map.bars.length === 0;
      const targetY = Math.round(map.axisY - pinky.box.h);
      const minX = Math.max(2, Math.round(map.area.x + 2));
      const maxX = Math.max(minX, Math.round(map.area.x + map.area.w - pinky.box.w - 2));
      const pinkyNext: Box = {
        x: Math.round(
          clamp(
            lunge ? tracks.lowPoint.x - pinky.box.w * 0.5 : targetX - pinky.box.w * 0.5,
            minX,
            maxX,
          ),
        ),
        y: Math.max(2, targetY),
        w: pinky.box.w,
        h: pinky.box.h,
      };
      glideActor(pinky, pinkyNext, 0);
      patrolPlaced.push(pinkyNext);
    }

    // 1) Cacodemon glides point-by-point along the primary visible trace.
    const caco = s.actors[1];
    if (caco?.box.w) {
      const pick = pickSeriesTracePoint(
        map,
        traces,
        s.actorSeries[1] || '',
        0,
        beat + 2,
        caco.box.w,
        caco.box.h,
        caco.box,
        patrolPts,
        patrolPlaced,
      );
      s.actorSeries[1] = pick.hw;
      patrolPts.push(pick.pt);
      const nextBox = anchorActorToPoint(map, pick.pt, caco.box.w, caco.box.h);
      patrolPlaced.push(nextBox);
      glideActor(caco, nextBox);
    }

    // 2) Imp climbs along the competing #2 visible series curve.
    const imp = s.actors[2];
    if (imp?.box.w) {
      const pick = pickSeriesTracePoint(
        map,
        traces,
        s.actorSeries[2] || '',
        1,
        beat + 3,
        imp.box.w,
        imp.box.h,
        imp.box,
        patrolPts,
        patrolPlaced,
      );
      s.actorSeries[2] = pick.hw;
      patrolPts.push(pick.pt);
      const nextBox = anchorActorToPoint(map, pick.pt, imp.box.w, imp.box.h);
      patrolPlaced.push(nextBox);
      glideActor(imp, nextBox);
    }

    // 4) Cyberdemon patrols real points straddling the Pareto knee right on a visible curve.
    const cyber = s.actors[4];
    if (cyber?.box.w) {
      const pick = pickSeriesTracePoint(
        map,
        traces,
        s.actorSeries[4] || '',
        2,
        beat,
        cyber.box.w,
        cyber.box.h,
        cyber.box,
        patrolPts,
        patrolPlaced,
      );
      s.actorSeries[4] = pick.hw;
      patrolPts.push(pick.pt);
      const nextBox = anchorActorToPoint(map, pick.pt, cyber.box.w, cyber.box.h);
      patrolPlaced.push(nextBox);
      glideActor(cyber, nextBox);
    }

    // 5) Revenant jumps from series line to series line across visible runner-up curves.
    const rev = s.actors[5];
    if (rev?.box.w) {
      const hopSlot = traces.length > 0 ? beat % Math.min(4, traces.length) : 2;
      const pick = pickSeriesTracePoint(
        map,
        traces,
        '',
        hopSlot,
        beat + 1,
        rev.box.w,
        rev.box.h,
        rev.box,
        patrolPts,
        patrolPlaced,
      );
      s.actorSeries[5] = pick.hw;
      patrolPts.push(pick.pt);
      const nextBox = anchorActorToPoint(map, pick.pt, rev.box.w, rev.box.h);
      patrolPlaced.push(nextBox);
      glideActor(rev, nextBox, 4);
    }

    // 6) Full-body DOOMguy Marine runs along the frontier trace and vaults onto #2 series to duel the Imp.
    const marine = s.actors[6];
    if (marine?.box.w) {
      const raidSecond = beat % 5 === 3;
      const pick = pickSeriesTracePoint(
        map,
        traces,
        raidSecond ? '' : s.actorSeries[6] || '',
        raidSecond ? 4 : 3,
        beat + 5,
        marine.box.w,
        marine.box.h,
        marine.box,
        patrolPts,
        patrolPlaced,
      );
      s.actorSeries[6] = pick.hw;
      patrolPts.push(pick.pt);
      const nextBox = anchorActorToPoint(map, pick.pt, marine.box.w, marine.box.h);
      patrolPlaced.push(nextBox);
      glideActor(marine, nextBox, raidSecond ? 4 : 2);
      if (imp?.box.w && beat % 2 === 0) {
        spawnSkirmishFireball(
          s,
          beat % 4 === 0 ? imp.box : marine.box,
          beat % 4 === 0 ? marine.box : imp.box,
        );
      }
    }
  };

  const syncIdleLoop = () => {
    clearInterval(idleTimer);
    idleTimer = 0;
    if (dead || document.hidden || reduce.matches) return;
    idleTimer = window.setInterval(() => {
      if (dead || document.hidden || reduce.matches) return;
      idleBeat = (idleBeat + 1) % 4;
      for (const s of stages.values()) {
        if (s.hoverSide === null) face(s);
        if (idleBeat % 2 === 0) stepLinePatrol(s);
      }
    }, 1050);
  };

  const updateRailStatus = (s: Stage, text: string, holdMs = 3800) => {
    const surface = s.svg.closest('figure,[data-slot="card"]');
    const status =
      surface?.querySelector<HTMLElement>(
        '.uac-scan-rail [role="status"], .uac-scan-rail .uac-rail-status',
      ) ||
      document.querySelector<HTMLElement>(
        '.uac-scan-rail [role="status"], .uac-scan-rail .uac-rail-status',
      );
    if (!status) return;
    const now = Date.now();
    if (holdMs < 1500 && Number(status.dataset.holdUntil || 0) > now) return;
    status.textContent = text;
    if (holdMs > 0) status.dataset.holdUntil = String(now + holdMs);
  };

  const bayToolSpecs = [
    ['caliper', 'Tail caliper', '尾延迟卡尺'],
    ['mancubus', 'Prefill:Decode', '预填充:解码'],
    ['lost-soul', 'Conc skull', '并发火魂'],
    ['icon-wall', 'Icon wall', '罪恶石墙'],
    ['baron', 'Baron gap', '男爵钩爪'],
    ['duel', 'Frontier duel', '前沿决斗'],
    ['archvile', 'Vile flame', '祭司圣火'],
    ['god-leader', 'IDDQD gold', 'IDDQD金眸'],
    ['berserk', 'Berserk fist', '狂暴铁拳'],
    ['bfg-fan', 'BFG 10% cone', 'BFG十成扇'],
    ['bruisers', 'E1M8 Bruisers', '双男爵并立'],
    ['soulsphere', 'Soulsphere', '灵魂宝球'],
    ['nightmare', 'Nightmare 5x', '梦魇尾峰'],
    ['pain-dominated', 'Pain Elemental', '痛苦元素'],
    ['radsuit', 'Radsuit J/tok', '防辐射服'],
    ['precision-duel', 'FP4 vs FP8', 'FP4对FP8'],
    ['vile-p99', 'Vile P99 LOS', '祭司P99火柱'],
    ['chaingun-slope', 'Chaingun slope', '机枪陡降段'],
    ['secret-cost', 'Secret cost', '隐藏低成本'],
    ['cyber-laser', 'Cyber aim laser', '巨魔激光瞄准'],
    ['idkfa', 'IDKFA arsenal', 'IDKFA全武库'],
    ['berserk-2x', 'Rip & Tear 2x', '狂暴超二倍'],
    ['intermission', 'Intermission %', '过关统计屏'],
    ['keycard-door', 'Keycard door', '权限门禁卡'],
    ['doomguy-hud', 'Doomguy mug', '陆战队员面容'],
    ['rip-tear', 'Glory-kill #1', '斩杀夺魁'],
    ['can-run-doom', 'Can it run DOOM?', '能跑DOOM吗'],
    ['bfg-zoom', 'BFG zoom rays', 'BFG缩放射线'],
    ['invuln-hc', 'Invuln sphere', '无敌反色球'],
    ['barrel-chain', 'Barrel chain', '毒桶同列爆'],
    ['idclip', 'IDCLIP phase', 'IDCLIP穿墙'],
    ['e1m1-riff', 'E1M1 pin riff', 'E1M1首钉曲'],
  ] as const;

  const ensureTacticalBay = (s: Stage): HTMLElement | null => {
    const surface = s.svg.closest('figure,[data-slot="card"]');
    const hud = surface?.nextElementSibling?.matches('.uac-chart-hud')
      ? (surface.nextElementSibling as HTMLElement)
      : document.querySelector<HTMLElement>('.uac-chart-hud');
    if (!hud) return null;
    const curLang = isZh() ? 'zh' : 'en';
    let bay = hud.querySelector<HTMLElement>('[data-testid="uac-tactical-bay"]');
    if (!bay) {
      bay = document.createElement('div');
      bay.className = 'uac-tactical-bay no-export';
      bay.dataset.testid = 'uac-tactical-bay';
      bay.dataset.lang = curLang;
      const tools = document.createElement('div');
      tools.className = 'uac-tactical-tools';
      for (const [id, en, cn] of bayToolSpecs) {
        const btn = document.createElement('button');
        btn.type = 'button';
        btn.dataset.uacTool = id;
        btn.textContent = L(en, cn);
        tools.append(btn);
      }
      const deck = document.createElement('div');
      deck.className = 'uac-tactical-deck';
      deck.setAttribute('role', 'status');
      deck.setAttribute('aria-live', 'polite');
      bay.append(tools, deck);
      hud.append(bay);
    } else if (bay.dataset.lang !== curLang) {
      bay.dataset.lang = curLang;
      for (const [id, en, cn] of bayToolSpecs) {
        const btn = bay.querySelector<HTMLButtonElement>(`[data-uac-tool="${id}"]`);
        if (btn) btn.textContent = L(en, cn);
      }
    }
    return bay.querySelector<HTMLElement>('.uac-tactical-deck') ?? bay;
  };

  const upsertCard = (
    s: Stage,
    testId: string,
    sprite: string,
    title: string,
    detail: string,
    extra?: HTMLElement,
  ) => {
    const deck = ensureTacticalBay(s);
    if (!deck) return null;
    let card = deck.querySelector<HTMLElement>(`[data-testid="${testId}"]`);
    if (!card) {
      card = document.createElement('div');
      card.className = `uac-tac-card ${testId}`;
      card.dataset.testid = testId;
      deck.prepend(card);
    }
    card.replaceChildren();
    const icon = document.createElement('i');
    icon.className = `uac-tac-sprite uac-sprite-${sprite}`;
    icon.style.backgroundImage = `url("${root}${sprite}.webp")`;
    icon.setAttribute('aria-hidden', 'true');
    const body = document.createElement('div');
    body.className = 'uac-tac-body';
    const strong = document.createElement('strong');
    strong.textContent = title;
    const span = document.createElement('span');
    span.textContent = detail;
    body.append(strong, span);
    if (extra) body.append(extra);
    card.append(icon, body);
    while (deck.children.length > 5) deck.lastElementChild?.remove();
    updateRailStatus(s, `${title} · ${detail}`);
    return card;
  };

  const showLegendSummon = (sprite: string, title: string, detail: string) => {
    clearTimeout(summonTimer);
    summonBanner?.remove();
    const banner = document.createElement('div');
    banner.className = `uac-legend-summon no-export uac-summon-${sprite}`;
    banner.dataset.testid = 'uac-legend-summon';
    banner.setAttribute('role', 'status');
    banner.setAttribute('aria-live', 'polite');
    const icon = document.createElement('i');
    icon.className = `uac-tac-sprite uac-sprite-${sprite}`;
    icon.style.backgroundImage = `url("${root}${sprite}.webp")`;
    icon.setAttribute('aria-hidden', 'true');
    const copy = document.createElement('div');
    const b = document.createElement('strong');
    b.textContent = title;
    const sm = document.createElement('span');
    sm.textContent = detail;
    copy.append(b, sm);
    banner.append(icon, copy);
    document.body.append(banner);
    summonBanner = banner;
    summonTimer = window.setTimeout(() => {
      banner.remove();
      if (summonBanner === banner) summonBanner = null;
    }, 2250);
  };

  const emitArchvileSeriesBannerAndCard = (s: Stage, hintHw?: string) => {
    const trimmed = (hintHw || '').trim();
    const trimmedKey = trimmed.replaceAll(/[^a-z0-9]/gi, '').toLowerCase();
    const matchedDot = trimmedKey
      ? s.map.dots.find(
          (d) =>
            d.hw === trimmed ||
            d.displayName === trimmed ||
            `${d.hw} ${d.displayName || ''} ${d.shortName || ''}`
              .replaceAll(/[^a-z0-9]/gi, '')
              .toLowerCase()
              .includes(trimmedKey),
        )
      : undefined;
    const hwName = matchedDot
      ? dispHw(matchedDot, s.map)
      : /[ ()]/.test(trimmed)
        ? trimmed
        : dispHw({ hw: trimmed || s.map.peak?.hw || s.map.dots[0]?.hw || 'GPU' }, s.map);
    const title = L('ARCH-VILE // SERIES RAISED', '大祭司 // 系列复活');
    const detail = L(
      `${hwName} · ${s.map.dots.length} VISIBLE RUNS`,
      `${hwName} · 当前可见 ${s.map.dots.length} 个实测`,
    );
    upsertCard(s, 'uac-archvile-card', 'archvile', title, detail);
    showLegendSummon('archvile', title, detail);
    updateRailStatus(s, `${title} · ${detail}`);
  };

  const armPulse = (node: HTMLElement) => {
    clearTimeout(pulseTimer);
    cancelAnimationFrame(pulseRaf1);
    cancelAnimationFrame(pulseRaf2);
    node.dataset.armed = 'pending';
    pulseRaf1 = requestAnimationFrame(() => {
      pulseRaf2 = requestAnimationFrame(() => {
        if (dead || !node.isConnected || pulse !== node) return;
        node.dataset.armed = 'live';
        const holdMs = node.classList.contains('uac-bfg') ? 2550 : 2350;
        pulseTimer = window.setTimeout(() => {
          if (pulse === node) {
            node.remove();
            pulse = null;
          }
        }, holdMs);
      });
    });
  };

  const scene = (kind: string, caption: string) => {
    const now = performance.now();
    if (
      pulse?.isConnected &&
      pulse.classList.contains('uac-bfg') &&
      kind !== 'bfg' &&
      now - pulseAt < 2100
    ) {
      return;
    }
    if (pulse?.isConnected && pulse.classList.contains(`uac-${kind}`) && now - pulseAt < 650) {
      const existing = pulse.querySelector('span');
      if (existing) existing.textContent = caption;
      pulseAt = now;
      armPulse(pulse);
      return;
    }
    clearTimeout(pulseTimer);
    cancelAnimationFrame(pulseRaf1);
    cancelAnimationFrame(pulseRaf2);
    pulse?.remove();
    pulse = document.createElement('div');
    pulse.className = `uac-page-moment no-export uac-${kind}`;
    pulse.dataset.testid = `uac-page-${kind}`;
    pulse.setAttribute('aria-hidden', 'true');
    if (kind === 'bfg') {
      const orb = document.createElement('i');
      orb.className = 'uac-page-bfg-orb';
      orb.setAttribute('aria-hidden', 'true');
      pulse.append(orb);
    }
    const tag = document.createElement('span');
    tag.textContent = caption;
    pulse.append(tag);
    document.body.append(pulse);
    pulseAt = now;
    armPulse(pulse);
  };

  const retire = (s: Stage) => {
    for (const n of s.timers) clearTimeout(n);
    s.under.remove();
    s.layer.remove();
    resize.unobserve(s.svg);
    stages.delete(s.svg);
  };

  const frame = (_s: Stage, el: HTMLElement, course: XY[], ms: number) => {
    if (!Array.isArray(course) || reduce.matches || document.hidden || course.length < 2) return;
    const start = course[0];
    el.animate(
      course.map((p) => ({ transform: `translate(${p.x - start.x}px,${p.y - start.y}px)` })),
      { duration: ms, easing: 'ease-in-out' },
    );
  };

  const verifySpriteNode = (s: Stage, el: HTMLElement): boolean => {
    if (!el.isConnected || !s.svg.isConnected) return false;
    const cs = getComputedStyle(el);
    if (cs.display === 'none' || cs.visibility === 'hidden' || Number(cs.opacity) < 0.9) {
      return false;
    }
    const hasArt =
      (cs.backgroundImage && cs.backgroundImage !== 'none') ||
      (el instanceof HTMLImageElement && el.complete && el.naturalWidth > 0);
    if (!hasArt) return false;
    const r = el.getBoundingClientRect();
    if (r.width < 23.5 || r.height < 23.5) return false;
    const sr = s.svg.getBoundingClientRect();
    const insidePlot =
      r.left >= sr.left - 4 &&
      r.right <= sr.right + 4 &&
      r.top >= sr.top - 4 &&
      r.bottom <= sr.bottom + 4;
    return insidePlot;
  };

  const scheduleSpriteVerification = (s: Stage, rootEl: ParentNode) => {
    const pickTargets = (): HTMLElement[] => {
      const list = [
        ...(rootEl instanceof HTMLElement &&
        (Object.hasOwn(rootEl.dataset, 'action') ||
          Object.hasOwn(rootEl.dataset, 'chartCast') ||
          rootEl.classList.contains('uac-loot') ||
          rootEl.classList.contains('uac-soulsphere-prop') ||
          rootEl.classList.contains('uac-barrel-prop'))
          ? [rootEl]
          : []),
        ...rootEl.querySelectorAll<HTMLElement>(
          '[data-action],[data-chart-cast],.uac-loot,.uac-soulsphere-prop,.uac-barrel-prop,.uac-act-skull img',
        ),
      ];
      return list;
    };
    const verifyPlot24 = (el: HTMLElement): boolean => {
      if (!verifySpriteNode(s, el)) return false;
      const r = el.getBoundingClientRect();
      if (r.width < 24 || r.height < 24) return false;
      const sr = s.svg.getBoundingClientRect();
      const a = s.map.area;
      return (
        r.left >= sr.left + a.x - 2 &&
        r.right <= sr.left + a.x + a.w + 2 &&
        r.top >= sr.top + a.y - 2 &&
        r.bottom <= sr.top + a.y + a.h + 2
      );
    };
    after(s, 65, () => {
      for (const el of pickTargets()) {
        if (verifySpriteNode(s, el)) el.dataset.spritePainted = 'true';
        if (verifyPlot24(el)) el.dataset.spritePlotStart = 'true';
      }
    });
    after(s, 520, () => {
      for (const el of pickTargets()) {
        if (el.dataset.spritePainted === 'true' && verifySpriteNode(s, el)) {
          el.dataset.spriteMid = 'true';
        }
        if (el.dataset.spritePlotStart === 'true' && verifyPlot24(el)) {
          el.dataset.spritePlotMid = 'true';
        }
      }
    });
    after(s, 1065, () => {
      for (const el of pickTargets()) {
        if (
          (el.dataset.spriteMid === 'true' || verifySpriteNode(s, el)) &&
          verifySpriteNode(s, el)
        ) {
          el.dataset.spritePainted = 'true';
          el.dataset.spriteHeld = '1s';
        }
        if (el.dataset.spritePlotMid === 'true' && verifyPlot24(el)) {
          el.dataset.spritePlot24 = '1s';
        }
      }
    });
  };

  const effect = (s: Stage, id: string, course: XY[], ms: number, character?: string) => {
    if (!Array.isArray(course) || course.length === 0) return;
    s.layer.querySelector(`.uac-sector-guest[data-action="${id}"]`)?.remove();
    const el = document.createElement('img');
    el.className = 'uac-sector-guest';
    el.alt = '';
    el.src = `${root}${id}.webp`;
    el.dataset.action = id;
    if (character) el.dataset.chartCast = character;
    pos(el, { x: course[0].x - 19, y: course[0].y - 39 });
    s.layer.append(el);
    scheduleSpriteVerification(s, el);
    frame(s, el, course, ms);
    after(s, ms, () => el.remove());
  };

  const readLegend = (s: Stage) => {
    const scope = s.svg.closest('[data-slot="card"]') || document;
    const boxes = scope.querySelectorAll<HTMLInputElement>(
      '[data-testid="chart-legend"] input[type="checkbox"]',
    );
    const out = new Map<string, boolean>();
    for (const box of boxes) {
      const id = (box.id || '').replace(/^checkbox-/, '');
      if (id) out.set(id, box.checked);
    }
    return out;
  };

  const rememberSeriesPaths = (s: Stage, map: SectorMap) => {
    for (const line of map.paths) {
      if (line.hw && line.pts.length > 0) s.knownPaths.set(line.hw, line.pts);
    }
    const byHw = new Map<string, XY[]>();
    for (const d of map.dots) {
      if (!d.hw) continue;
      const arr = byHw.get(d.hw) || [];
      arr.push({ x: d.x, y: d.y });
      byHw.set(d.hw, arr);
    }
    for (const [hw, pts] of byHw) {
      if (!s.knownPaths.has(hw) || pts.length > 1) {
        s.knownPaths.set(
          hw,
          pts.sort((a, b) => a.x - b.x),
        );
      }
    }
  };

  const findSeriesCoords = (s: Stage, id: string): XY[] => {
    const match = (hw: string) => hw === id || Boolean(hw && (id.endsWith(hw) || hw.endsWith(id)));
    for (const [hw, pts] of s.removed) if (match(hw) && pts.length > 0) return pts;
    for (const [hw, pts] of s.knownPaths) if (match(hw) && pts.length > 0) return pts;
    const live =
      s.map.paths.find((l) => match(l.hw))?.pts ||
      s.map.dots.filter((p) => match(p.hw)).sort((a, b) => a.x - b.x);
    return live.length > 0 ? live : [s.map.peak];
  };

  const svgNs = 'http://www.w3.org/2000/svg';

  // Unified placement routine used by every moment caption (.uac-act-badge) and name tag (.uac-monster-tag):
  // generates candidates around the anchor, rejects any intersecting own/moment sprites, resting cast sprites,
  // already-placed captions/tags, or plot clip edges; picks the first that fits; draws a thin leader line if moved.
  const layoutActBadges = (s: Stage) => {
    s.labelLayoutQueued = false;
    if (!s.layer?.isConnected || !s.svg?.isConnected || !s.map) return;
    const badges = [...s.layer.querySelectorAll<HTMLElement>('.uac-act-badge')].toReversed();
    const tags = [...s.layer.querySelectorAll<HTMLElement>('.uac-monster-tag')];
    const labels: HTMLElement[] = [...badges, ...tags];

    let leaderSvg = s.layer.querySelector<SVGSVGElement>(':scope > svg.uac-label-leaders');
    if (labels.length === 0) {
      leaderSvg?.remove();
      return;
    }

    const mobile = innerWidth < 660;
    const a = s.map.area;
    const minX = Math.max(4, Math.round(a.x + 4));
    const maxX = Math.max(minX + 56, Math.round(Math.min(s.map.w - 4, a.x + a.w - 4)));
    const minY = Math.max(4, Math.round(a.y + 4));
    const maxY = Math.max(minY + 20, Math.round(Math.min(s.map.h - 4, s.map.axisY - 4)));
    const maxBadgeW = Math.min(mobile ? 216 : 300, Math.max(76, maxX - minX - 4));
    const svgW = Math.max(1, Math.round(s.map.w));
    const svgH = Math.max(1, Math.round(s.map.h));

    // Phase 1: Pure DOM reads BEFORE any DOM writes (zero forced layout flushes).
    const svgRect = s.svg.getBoundingClientRect();
    const layerRect = s.layer.getBoundingClientRect();
    const panelBoxes: Box[] = [];
    const cardScope = s.svg.closest('figure,[data-slot="card"],main') ?? document;
    for (const el of cardScope.querySelectorAll<HTMLElement>(
      '[data-testid="point-details-panel"],[data-slot="point-details-panel"],aside,[data-chart-tooltip],[data-sheet="true"]',
    )) {
      if (el.contains(s.svg)) continue;
      const r = el.getBoundingClientRect();
      if (r.width < 4 || r.height < 4) continue;
      const cs = getComputedStyle(el);
      if (cs.display === 'none' || cs.visibility === 'hidden' || Number(cs.opacity) < 0.05)
        continue;
      const pb: Box = {
        x: r.left - svgRect.left - 3,
        y: r.top - svgRect.top - 3,
        w: r.width + 6,
        h: r.height + 6,
      };
      if (pb.x < maxX && pb.x + pb.w > minX && pb.y < maxY && pb.y + pb.h > minY) {
        panelBoxes.push(pb);
      }
    }
    for (const ki of s.svg.querySelectorAll<SVGGraphicsElement>(
      '[data-testid="known-issue-annotation"]',
    )) {
      const kr = ki.getBoundingClientRect();
      if (kr.width >= 4 && kr.height >= 4) {
        panelBoxes.push({
          x: kr.left - svgRect.left - 3,
          y: kr.top - svgRect.top - 3,
          w: kr.width + 6,
          h: kr.height + 6,
        });
      }
    }

    const rawCastBoxes: Box[] = [];
    for (const actor of s.actors) {
      if (actor.el.style.display === 'none' || actor.el.style.visibility === 'hidden') continue;
      const ar = actor.el.getBoundingClientRect();
      if (ar.width >= 2 && ar.height >= 2) {
        const rx = ar.left - layerRect.left;
        const ry = ar.top - layerRect.top;
        const x1 = actor.box.w > 0 ? Math.min(rx, actor.box.x) : rx;
        const y1 = actor.box.h > 0 ? Math.min(ry, actor.box.y) : ry;
        const x2 =
          actor.box.w > 0 ? Math.max(rx + ar.width, actor.box.x + actor.box.w) : rx + ar.width;
        const y2 =
          actor.box.h > 0 ? Math.max(ry + ar.height, actor.box.y + actor.box.h) : ry + ar.height;
        rawCastBoxes.push({ x: x1, y: y1, w: x2 - x1, h: y2 - y1 });
      } else if (actor.box.w > 0 && actor.box.h > 0) {
        rawCastBoxes.push({
          x: actor.box.x,
          y: actor.box.y,
          w: actor.box.w,
          h: actor.box.h,
        });
      }
    }

    const actObstacleSkip =
      'svg, .uac-act-badge, .uac-monster-tag, .uac-label-leaders, .uac-berserk-ring, .uac-berserk-aura, .uac-bfg-hit, .uac-bfg-fizzle-ring, .uac-chaingun-spark, .uac-god-halo, .uac-nightmare-ring, .uac-bruiser-sigil, .uac-radsuit-leak, .uac-cyber-laser-dot, .uac-mancubus-ball, .uac-baron-ball, .uac-bfg-ball, .uac-spawn-cube, .uac-act-bfg-orb';
    const allSpriteBoxes: Box[] = [];
    const ownBoxesByAct = new WeakMap<HTMLElement, Box[]>();
    for (const actNode of s.layer.querySelectorAll<HTMLElement>(':scope > .uac-act')) {
      const boxesForAct: Box[] = [];
      if (actNode.dataset.corridorBoxes) {
        try {
          const parsed = JSON.parse(actNode.dataset.corridorBoxes) as Box[];
          for (const cb of parsed) {
            boxesForAct.push(cb);
            allSpriteBoxes.push(cb);
          }
        } catch {
          /* ignore malformed corridor box list */
        }
      }
      for (const child of actNode.children) {
        if (!(child instanceof HTMLElement) || child.matches(actObstacleSkip)) continue;
        const cr = child.getBoundingClientRect();
        if (cr.width < 2 || cr.height < 2) continue;
        const b: Box = {
          x: cr.left - layerRect.left - 2,
          y: cr.top - layerRect.top - 2,
          w: cr.width + 4,
          h: cr.height + 4,
        };
        boxesForAct.push(b);
        allSpriteBoxes.push(b);
      }
      ownBoxesByAct.set(actNode, boxesForAct);
    }
    for (const propEl of s.layer.querySelectorAll<HTMLElement>(
      ':scope > .uac-loot, :scope > .uac-soulsphere-prop, :scope > .uac-barrel-prop, :scope > .uac-plot-face, :scope > [data-testid="uac-empty-sector-plate"]',
    )) {
      const pr = propEl.getBoundingClientRect();
      if (pr.width < 2 || pr.height < 2) continue;
      allSpriteBoxes.push({
        x: pr.left - layerRect.left - 2,
        y: pr.top - layerRect.top - 2,
        w: pr.width + 4,
        h: pr.height + 4,
      });
    }

    const svgLineLabelBoxes: Box[] = [];
    for (const ll of s.svg.querySelectorAll<SVGGraphicsElement>(
      '.ll-bg, .line-label, g[class*="line-label"], [data-testid="known-issue-annotation"]',
    )) {
      const lr = ll.getBoundingClientRect();
      if (lr.width < 4 || lr.height < 4) continue;
      const lx = lr.left - layerRect.left - 3;
      const ly = lr.top - layerRect.top - 3;
      if (lx < maxX && lx + lr.width + 6 > minX && ly < maxY && ly + lr.height + 6 > minY) {
        svgLineLabelBoxes.push({
          x: lx,
          y: ly,
          w: lr.width + 6,
          h: lr.height + 6,
        });
      }
    }

    // Phase 2: Measure all unlocked label budgets in ONE batch inside `contain: strict` probe host.
    const measuredByLabel = new Map<HTMLElement, BudgetSizes[]>();
    const probeJobs: { label: HTMLElement; isTag: boolean; budgets: number[]; offset: number }[] =
      [];
    let totalProbesNeeded = 0;
    for (const label of labels) {
      const isTag = label.classList.contains('uac-monster-tag');
      const rawBudgets = isTag
        ? mobile
          ? [Math.max(72, maxX - minX), 156, 118]
          : [Math.max(72, maxX - minX), 184, 136]
        : mobile
          ? [Math.min(244, maxBadgeW), Math.min(198, maxBadgeW), Math.min(162, maxBadgeW)]
          : [Math.min(272, maxBadgeW), Math.min(224, maxBadgeW), Math.min(176, maxBadgeW)];
      const uniqBudgets: number[] = [];
      for (const wb of rawBudgets) {
        if (!uniqBudgets.includes(wb)) uniqBudgets.push(wb);
      }
      probeJobs.push({ label, isTag, budgets: uniqBudgets, offset: totalProbesNeeded });
      totalProbesNeeded += uniqBudgets.length;
    }

    const pool = getBadgeProbePool(totalProbesNeeded);
    for (const job of probeJobs) {
      for (let i = 0; i < job.budgets.length; i++) {
        const wBudget = job.budgets[i]!;
        const p = pool[job.offset + i]!;
        p.className = job.label.className;
        p.replaceChildren(...[...job.label.childNodes].map((n) => n.cloneNode(true)));
        if (job.isTag) {
          if (wBudget < 120) {
            p.style.maxWidth = `${wBudget}px`;
            p.style.whiteSpace = 'normal';
          } else {
            p.style.maxWidth = '';
            p.style.whiteSpace = 'nowrap';
          }
        } else {
          p.style.maxWidth = `${wBudget}px`;
          p.style.whiteSpace = 'normal';
        }
      }
    }
    for (const job of probeJobs) {
      const sizes: BudgetSizes[] = [];
      for (let i = 0; i < job.budgets.length; i++) {
        const wBudget = job.budgets[i]!;
        const rect = pool[job.offset + i]!.getBoundingClientRect();
        const bw = Math.min(
          maxX - minX,
          Math.max(job.isTag ? 28 : 48, Math.ceil(rect.width || 84)),
        );
        const bh = Math.max(job.isTag ? 12 : 17, Math.ceil(rect.height || 18));
        sizes.push({ wBudget, bw, bh });
      }
      measuredByLabel.set(job.label, sizes);
    }

    // Phase 3: Pure JS placement math + single-batch DOM writes (zero post-write layout reads).
    const placedLabels: Box[] = [];
    const leaderNodes: SVGElement[] = [];

    for (const label of labels) {
      const isTag = label.classList.contains('uac-monster-tag');
      const cPadX = isTag ? 4 : 6;
      const cPadY = isTag ? 6 : 8;
      const actEl = label.closest<HTMLElement>('.uac-act');
      const ax = Number(label.dataset.anchorX ?? a.x + a.w * 0.5);
      const ay = Number(label.dataset.anchorY ?? a.y + 24);
      const leaderTargetX = Number(label.dataset.leaderX ?? ax);
      const leaderTargetY = Number(label.dataset.leaderY ?? ay);
      const ownBoxes: Box[] = actEl ? (ownBoxesByAct.get(actEl) ?? []) : [];

      const obs: ObsRect[] = [];
      for (const b of ownBoxes) obs.push(toObs(b, 85000));
      for (const b of allSpriteBoxes) obs.push(toObs(b, 45000));
      for (const b of rawCastBoxes) {
        obs.push({
          x: b.x - cPadX,
          y: b.y - cPadY,
          r: b.x + b.w + cPadX,
          b: b.y + b.h + cPadY,
          wgt: 18000,
        });
      }
      for (const b of placedLabels) obs.push(toObs(b, 9000));
      if (!isTag) {
        for (const b of svgLineLabelBoxes) obs.push(toObs(b, 4500));
      }
      for (const b of panelBoxes) obs.push(toObs(b, 2000));

      if (actEl && label.dataset.lockedBox) {
        try {
          const prev = JSON.parse(label.dataset.lockedBox) as Box;
          if (
            prev.x >= minX &&
            prev.x + prev.w <= maxX + 2 &&
            prev.y >= minY &&
            prev.y + prev.h <= maxY + 2 &&
            !hitsAnyObs(prev, obs)
          ) {
            if (label.style.display) label.style.display = '';
            if (label.style.transform && label.style.transform !== 'none')
              label.style.transform = 'none';
            placedLabels.push({
              x: prev.x - 2,
              y: prev.y - 2,
              w: prev.w + 4,
              h: prev.h + 4,
            });
            const anchorClampedX = clamp(leaderTargetX, minX, maxX);
            const anchorClampedY = clamp(leaderTargetY, minY, maxY);
            const nearX = clamp(anchorClampedX, prev.x, prev.x + prev.w);
            const nearY = clamp(anchorClampedY, prev.y, prev.y + prev.h);
            if (Math.hypot(nearX - anchorClampedX, nearY - anchorClampedY) > 8) {
              label.dataset.leaderMoved = 'true';
              const ln = document.createElementNS(svgNs, 'line');
              ln.setAttribute('class', 'uac-label-leader-line');
              ln.setAttribute('x1', nearX.toFixed(1));
              ln.setAttribute('y1', nearY.toFixed(1));
              ln.setAttribute('x2', anchorClampedX.toFixed(1));
              ln.setAttribute('y2', anchorClampedY.toFixed(1));
              const dot = document.createElementNS(svgNs, 'circle');
              dot.setAttribute('class', 'uac-label-leader-dot');
              dot.setAttribute('cx', anchorClampedX.toFixed(1));
              dot.setAttribute('cy', anchorClampedY.toFixed(1));
              dot.setAttribute('r', '2');
              leaderNodes.push(ln, dot);
            }
            continue;
          }
        } catch {
          /* recompute if invalid */
        }
      }

      const sizes = measuredByLabel.get(label) ?? [{ wBudget: maxBadgeW, bw: 84, bh: 18 }];
      let chosenBox: Box | null = null;
      let chosenWBudget = sizes[0]!.wBudget;
      let fallbackBox: Box | null = null;
      let fallbackWBudget = sizes[0]!.wBudget;
      let fallbackScore = Infinity;

      const evalCand = (
        tx: number,
        ty: number,
        bw: number,
        bh: number,
        wBudget: number,
      ): boolean => {
        if (tx < minX || tx + bw > maxX || ty < minY || ty + bh > maxY) return false;
        const rx = tx + bw;
        const by = ty + bh;
        const baseDist = Math.hypot(tx + bw * 0.5 - ax, ty + bh * 0.5 - ay);
        let pen = baseDist;
        let hit = false;
        for (const o of obs) {
          const ox = Math.min(rx, o.r) - Math.max(tx, o.x);
          if (ox <= 0) continue;
          const oy = Math.min(by, o.b) - Math.max(ty, o.y);
          if (oy <= 0) continue;
          hit = true;
          pen += ox * oy * o.wgt;
          if (pen >= fallbackScore) break;
        }
        if (!hit) {
          chosenBox = { x: tx, y: ty, w: bw, h: bh };
          chosenWBudget = wBudget;
          return true;
        }
        if (pen < fallbackScore) {
          fallbackScore = pen;
          fallbackBox = { x: tx, y: ty, w: bw, h: bh };
          fallbackWBudget = wBudget;
        }
        return false;
      };

      for (const { wBudget, bw, bh } of sizes) {
        const hiX = minX + Math.max(0, maxX - minX - bw);
        const hiY = minY + Math.max(0, maxY - minY - bh);

        const rawCands: XY[] = [
          { x: ax - bw * 0.5, y: ay - bh - 6 },
          { x: ax - bw * 0.5, y: ay + 6 },
          { x: ax + 8, y: ay - bh * 0.5 },
          { x: ax - bw - 8, y: ay - bh * 0.5 },
        ];
        if (ownBoxes.length > 0) {
          let uLeft = Infinity;
          let uTop = Infinity;
          let uRight = -Infinity;
          let uBottom = -Infinity;
          for (const o of ownBoxes) {
            if (o.x < uLeft) uLeft = o.x;
            if (o.y < uTop) uTop = o.y;
            if (o.x + o.w > uRight) uRight = o.x + o.w;
            if (o.y + o.h > uBottom) uBottom = o.y + o.h;
          }
          const uMidX = (uLeft + uRight) * 0.5;
          const uMidY = (uTop + uBottom) * 0.5;
          rawCands.push(
            { x: uMidX - bw * 0.5, y: uTop - bh - 4 },
            { x: uMidX - bw * 0.5, y: uBottom + 4 },
            { x: uRight + 4, y: uMidY - bh * 0.5 },
            { x: uLeft - bw - 4, y: uMidY - bh * 0.5 },
            { x: uRight + 4, y: uTop },
            { x: uRight + 4, y: uBottom - bh },
            { x: uLeft - bw - 4, y: uTop },
            { x: uLeft - bw - 4, y: uBottom - bh },
            { x: uLeft, y: uTop - bh - 4 },
            { x: uRight - bw, y: uTop - bh - 4 },
            { x: uLeft, y: uBottom + 4 },
            { x: uRight - bw, y: uBottom + 4 },
          );
        }

        let found = false;
        for (const rc of rawCands) {
          if (evalCand(Math.round(rc.x), Math.round(rc.y), bw, bh, wBudget)) {
            found = true;
            break;
          }
        }
        if (found) break;

        const stepX = Math.max(7, Math.round((hiX - minX) / 18));
        const stepY = Math.max(7, Math.round((hiY - minY) / 15));
        const gridCands: XY[] = [];
        for (let gy = minY; gy <= hiY; gy += stepY) {
          for (let gx = minX; gx <= hiX; gx += stepX) {
            gridCands.push({ x: gx, y: gy });
          }
          if (hiX > minX) gridCands.push({ x: hiX, y: gy });
        }
        if (hiY > minY) {
          for (let gx = minX; gx <= hiX; gx += stepX) gridCands.push({ x: gx, y: hiY });
          gridCands.push({ x: hiX, y: hiY });
        }
        gridCands.sort(
          (u, v) =>
            Math.hypot(u.x + bw * 0.5 - ax, u.y + bh * 0.5 - ay) -
            Math.hypot(v.x + bw * 0.5 - ax, v.y + bh * 0.5 - ay),
        );
        for (const gc of gridCands) {
          if (evalCand(Math.round(gc.x), Math.round(gc.y), bw, bh, wBudget)) {
            found = true;
            break;
          }
        }
        if (found) break;
      }

      const finalWBudget = chosenBox ? chosenWBudget : fallbackWBudget;
      const finalBox: Box = chosenBox ||
        fallbackBox || {
          x: clamp(Math.round(ax - 32), minX, Math.max(minX, maxX - 64)),
          y: clamp(Math.round(ay - 10), minY, Math.max(minY, maxY - 18)),
          w: sizes[0]!.bw,
          h: sizes[0]!.bh,
        };

      if (label.style.display) label.style.display = '';
      if (label.style.transform && label.style.transform !== 'none') label.style.transform = 'none';
      if (isTag) {
        if (finalWBudget < 120) {
          label.style.maxWidth = `${finalWBudget}px`;
          label.style.whiteSpace = 'normal';
        } else {
          label.style.maxWidth = '';
          label.style.whiteSpace = '';
        }
      } else {
        label.style.maxWidth = `${finalWBudget}px`;
      }
      posActor(label, finalBox);

      const realW = finalBox.w;
      const realH = finalBox.h;
      if (actEl) {
        label.dataset.lockedBox = JSON.stringify({
          x: finalBox.x,
          y: finalBox.y,
          w: realW,
          h: realH,
        });
      }
      placedLabels.push({
        x: finalBox.x - 2,
        y: finalBox.y - 2,
        w: realW + 4,
        h: realH + 4,
      });

      const anchorClampedX = clamp(leaderTargetX, minX, maxX);
      const anchorClampedY = clamp(leaderTargetY, minY, maxY);
      const nearX = clamp(anchorClampedX, finalBox.x, finalBox.x + realW);
      const nearY = clamp(anchorClampedY, finalBox.y, finalBox.y + realH);
      const moveDist = Math.hypot(nearX - anchorClampedX, nearY - anchorClampedY);
      if (moveDist > 8) {
        label.dataset.leaderMoved = 'true';
        const ln = document.createElementNS(svgNs, 'line');
        ln.setAttribute('class', 'uac-label-leader-line');
        ln.setAttribute('x1', nearX.toFixed(1));
        ln.setAttribute('y1', nearY.toFixed(1));
        ln.setAttribute('x2', anchorClampedX.toFixed(1));
        ln.setAttribute('y2', anchorClampedY.toFixed(1));
        const dot = document.createElementNS(svgNs, 'circle');
        dot.setAttribute('class', 'uac-label-leader-dot');
        dot.setAttribute('cx', anchorClampedX.toFixed(1));
        dot.setAttribute('cy', anchorClampedY.toFixed(1));
        dot.setAttribute('r', '2');
        leaderNodes.push(ln, dot);
      } else {
        delete label.dataset.leaderMoved;
      }
    }

    if (!leaderSvg) {
      leaderSvg = document.createElementNS(svgNs, 'svg');
      leaderSvg.setAttribute('class', 'uac-label-leaders no-export');
      leaderSvg.setAttribute('aria-hidden', 'true');
      s.layer.append(leaderSvg);
    }
    leaderSvg.setAttribute('viewBox', `0 0 ${svgW} ${svgH}`);
    leaderSvg.setAttribute('width', String(svgW));
    leaderSvg.setAttribute('height', String(svgH));
    leaderSvg.replaceChildren(...leaderNodes);
  };

  const queueLabelLayout = (s: Stage) => {
    if (s.labelLayoutQueued) return;
    s.labelLayoutQueued = true;
    requestAnimationFrame(() => {
      if (!dead && s.layer?.isConnected) layoutActBadges(s);
    });
  };

  const clearPinChain = (s: Stage) => {
    for (const tid of s.pinChainTimers) {
      clearTimeout(tid);
      s.timers.delete(tid);
    }
    s.pinChainTimers.clear();
    if (s.actQueueTimer) {
      clearTimeout(s.actQueueTimer);
      s.timers.delete(s.actQueueTimer);
      s.actQueueTimer = 0;
    }
  };

  const enqueueAct = (s: Stage, fn: () => void, minPaintMs = 1250) => {
    if (s.actQueueTimer) {
      clearTimeout(s.actQueueTimer);
      s.timers.delete(s.actQueueTimer);
      s.actQueueTimer = 0;
    }
    if (s.bypassActQueue) {
      fn();
      return;
    }
    const activeAct = s.layer.querySelector<HTMLElement>(':scope > .uac-act');
    const elapsed = performance.now() - s.actMountedAt;
    if (activeAct && elapsed >= 0 && elapsed < minPaintMs) {
      const waitMs = Math.max(40, Math.ceil(minPaintMs - elapsed));
      const tid = after(s, waitMs, () => {
        s.actQueueTimer = 0;
        fn();
      });
      s.actQueueTimer = tid;
      return;
    }
    fn();
  };

  const mountAct = (
    s: Stage,
    host: HTMLElement,
    testId: string,
    cls: string,
    holdMs: number,
    coexist = false,
  ): HTMLDivElement => {
    if (host === s.layer) {
      const nowMount = performance.now();
      for (const prior of host.querySelectorAll<HTMLElement>(':scope > .uac-act')) {
        const pid = prior.dataset.testid;
        if ((coexist || prior.dataset.coexist === 'true') && pid !== testId) continue;
        if (
          testId === 'uac-plot-costtier-armor' &&
          pid === 'uac-plot-baron' &&
          nowMount - Number(prior.dataset.mountedAt || 0) < 4600
        ) {
          continue;
        }
        if (pid) {
          const t = s.actCleanup.get(pid);
          if (t) {
            clearTimeout(t);
            s.timers.delete(t);
            s.actCleanup.delete(pid);
          }
        }
        if (pid === 'uac-plot-invuln-pin') {
          s.svg.closest('figure')?.classList.remove('uac-invuln-figure');
        }
        prior.remove();
      }
      if (!coexist) s.actMountedAt = performance.now();
    } else {
      const prevTimer = s.actCleanup.get(testId);
      if (prevTimer) {
        clearTimeout(prevTimer);
        s.timers.delete(prevTimer);
        s.actCleanup.delete(testId);
      }
      host.querySelector(`[data-testid="${testId}"]`)?.remove();
    }
    const wrap = document.createElement('div');
    wrap.className = `uac-act ${cls}`;
    wrap.dataset.testid = testId;
    wrap.dataset.holdMs = String(holdMs);
    wrap.dataset.mountedAt = String(performance.now());
    if (coexist) wrap.dataset.coexist = 'true';
    host.append(wrap);
    scheduleSpriteVerification(s, wrap);
    queueLabelLayout(s);
    if (holdMs > 0) {
      const tid = window.setTimeout(() => {
        s.timers.delete(tid);
        s.actCleanup.delete(testId);
        wrap.remove();
        if (!dead && s.layer.isConnected) layoutActBadges(s);
      }, holdMs);
      s.timers.add(tid);
      s.actCleanup.set(testId, tid);
    }
    return wrap;
  };

  const makeActSvg = (map: SectorMap): SVGSVGElement => {
    const el = document.createElementNS(svgNs, 'svg');
    const w = Math.max(1, Math.round(map.w));
    const h = Math.max(1, Math.round(map.h));
    el.setAttribute('class', 'uac-act-svg');
    el.setAttribute('viewBox', `0 0 ${w} ${h}`);
    el.setAttribute('width', String(w));
    el.setAttribute('height', String(h));
    el.setAttribute('aria-hidden', 'true');
    return el;
  };

  const makeSvgLine = (
    x1: number,
    y1: number,
    x2: number,
    y2: number,
    cls: string,
  ): SVGLineElement => {
    const ln = document.createElementNS(svgNs, 'line');
    ln.setAttribute('x1', x1.toFixed(1));
    ln.setAttribute('y1', y1.toFixed(1));
    ln.setAttribute('x2', x2.toFixed(1));
    ln.setAttribute('y2', y2.toFixed(1));
    ln.setAttribute('class', cls);
    return ln;
  };

  const makeSvgPolyline = (pts: XY[], cls: string): SVGPolylineElement => {
    const pl = document.createElementNS(svgNs, 'polyline');
    const safePts = Array.isArray(pts) ? pts : [];
    pl.setAttribute('points', safePts.map((p) => `${p.x.toFixed(1)},${p.y.toFixed(1)}`).join(' '));
    pl.setAttribute('fill', 'none');
    pl.setAttribute('class', cls);
    return pl;
  };

  const PROBE_SPAN_STYLE =
    'display:inline-block;box-sizing:border-box;width:max-content;font-family:UacChakra,UacChakraFallback,sans-serif;font-weight:700;font-size:12px;line-height:1.26;letter-spacing:0.004em;padding:3px 6px;border:1px solid transparent;white-space:normal;overflow-wrap:normal;word-break:normal;';

  const ensureBadgeProbeHost = (): HTMLDivElement => {
    if (badgeProbeHost && badgeProbeHost.isConnected) return badgeProbeHost;
    const host = document.createElement('div');
    host.setAttribute('aria-hidden', 'true');
    host.style.cssText =
      'position:fixed;left:-9999px;top:0;width:440px;height:440px;contain:strict;overflow:hidden;visibility:hidden;pointer-events:none;z-index:-1;';
    document.body.append(host);
    badgeProbeHost = host;
    badgeProbe = null;
    badgeProbePool = [];
    return host;
  };

  const getBadgeProbe = (): HTMLSpanElement => {
    if (badgeProbe && badgeProbe.isConnected) return badgeProbe;
    const host = ensureBadgeProbeHost();
    const p = document.createElement('span');
    p.className = 'uac-act-badge';
    p.setAttribute('aria-hidden', 'true');
    p.style.cssText = PROBE_SPAN_STYLE;
    host.append(p);
    badgeProbe = p;
    return p;
  };

  const getBadgeProbePool = (count: number): HTMLSpanElement[] => {
    const host = ensureBadgeProbeHost();
    while (badgeProbePool.length < count) {
      const p = document.createElement('span');
      p.className = 'uac-act-badge';
      p.setAttribute('aria-hidden', 'true');
      p.style.cssText = PROBE_SPAN_STYLE;
      host.append(p);
      badgeProbePool.push(p);
    }
    return badgeProbePool;
  };

  const LEGACY_PAGED_BADGE_RE =
    /\b(?:uac-badge-mastermind|uac-badge-pinky|uac-badge-slayer|uac-badge-caco|uac-badge-costtier|uac-badge-bfg-zoom)\b/;

  const paginateMobileCaption = (
    fullText: string,
    maxWidthPx: number,
    preserveLegacySplit = false,
  ): string[] => {
    const trimmed = fullText.trim();
    if (!trimmed) return [''];
    const clampedMaxW = Math.max(148, Math.round(maxWidthPx));
    const probe = getBadgeProbe();
    probe.style.maxWidth = `${clampedMaxW}px`;
    const charCapNoPip = preserveLegacySplit ? (clampedMaxW >= 248 ? 132 : 88) : 138;
    const charCapPip = clampedMaxW >= 248 ? 124 : preserveLegacySplit ? 78 : 96;
    const singleMaxH = preserveLegacySplit ? 56 : 82;
    const pipMaxH = preserveLegacySplit ? 69 : 76;
    const measureFits = (txt: string, pip: string): boolean => {
      const cap = pip ? charCapPip : charCapNoPip;
      if (estWeightedChars(txt) > cap) return false;
      probe.textContent = '';
      if (!pip && !preserveLegacySplit && appendLineBreaksAtSeparators(probe, txt)) {
        return probe.getBoundingClientRect().height <= singleMaxH;
      }
      probe.textContent = txt;
      if (pip) {
        const em = document.createElement('em');
        em.className = 'uac-badge-pip';
        em.textContent = `[${pip}]`;
        probe.append(em);
      }
      return probe.getBoundingClientRect().height <= (pip ? pipMaxH : singleMaxH);
    };
    const singleLineNormalized = trimmed
      .replaceAll(/\s*\n+\s*/g, ' · ')
      .replaceAll(/\s+/g, ' ')
      .replaceAll(/^\s*·\s*|\s*·\s*$/g, '');
    if (measureFits(singleLineNormalized, '')) {
      return [singleLineNormalized];
    }
    const rawClauses = singleLineNormalized
      .split(/\s*·\s*/)
      .map((c) => c.trim())
      .filter(Boolean);
    const pages: string[] = [];
    let cur = '';
    const flushCur = () => {
      const cleaned = cur.replaceAll(/^\s*·\s*|\s*·\s*$/g, '').trim();
      if (cleaned) pages.push(cleaned);
      cur = '';
    };
    for (const clause of rawClauses) {
      const candidate = cur ? `${cur} · ${clause}` : clause;
      if (measureFits(candidate, '9/9')) {
        cur = candidate;
        continue;
      }
      if (cur) flushCur();
      if (measureFits(clause, '9/9')) {
        cur = clause;
        continue;
      }
      const subTokens = tokenizeLosslessCaption(clause);
      for (const tok of subTokens) {
        const nextSub = cur ? `${cur}${tok}` : tok.trimStart();
        if (!cur || measureFits(nextSub.trim(), '9/9')) {
          cur = nextSub;
        } else {
          flushCur();
          cur = tok.trimStart();
        }
      }
    }
    flushCur();
    return pages.length > 0 ? pages : [singleLineNormalized];
  };

  const applyBadgePages = (
    badge: HTMLSpanElement,
    text: string,
    mobileMaxWidthPx: number,
    externalTimers?: number[],
    preserveLegacySplit = false,
  ): string[] => {
    const mobile = innerWidth < 660;
    const forceBfgTwoPage =
      mobile && /\buac-badge-bfg-zoom\b/.test(badge.className) && text.includes('·');
    const pages = forceBfgTwoPage
      ? text
          .split(/\s*·\s*/)
          .map((c) => c.trim())
          .filter(Boolean)
      : mobile
        ? paginateMobileCaption(text, mobileMaxWidthPx, preserveLegacySplit)
        : [text];
    badge.dataset.fullCaption = text;
    pages.forEach((pg, idx) => {
      badge.dataset[`page${idx + 1}`] = pg;
    });
    renderBadgePageContent(badge, pages, 0, !mobile && text.includes('\n'), text);
    if (mobile && pages.length > 1) {
      const stepMs = 2150;
      badge.dataset.pageStepMs = String(stepMs);
      const schedulePageStep = (stageRef: Stage | undefined, pIdx: number) => {
        const tid = window.setTimeout(() => {
          if (stageRef) stageRef.timers.delete(tid);
          if (dead || !badge.isConnected) return;
          delete badge.dataset.lockedBox;
          renderBadgePageContent(badge, pages, pIdx, false, text);
          if (stageRef && stageRef.layer.isConnected) layoutActBadges(stageRef);
        }, pIdx * stepMs);
        if (stageRef) stageRef.timers.add(tid);
        if (externalTimers) externalTimers.push(tid);
      };
      queueMicrotask(() => {
        if (dead || !badge.isConnected) return;
        const stage = [...stages.values()].find((st) => st.layer.contains(badge));
        const actWrap = badge.closest<HTMLElement>('.uac-act[data-testid]');
        const actId = actWrap?.dataset.testid;
        const explicitHold = Number(actWrap?.dataset.holdMs || 0);
        if (stage && actWrap && actId && explicitHold > 0) {
          const prevClean = stage.actCleanup.get(actId);
          if (prevClean) {
            clearTimeout(prevClean);
            stage.timers.delete(prevClean);
          }
          const extendedHold = Math.max(explicitHold, 6600, pages.length * stepMs + 2350);
          actWrap.dataset.holdMs = String(extendedHold);
          const cleanTid = window.setTimeout(() => {
            stage.timers.delete(cleanTid);
            stage.actCleanup.delete(actId);
            actWrap.remove();
            if (!dead && stage.layer.isConnected) layoutActBadges(stage);
          }, extendedHold);
          stage.timers.add(cleanTid);
          stage.actCleanup.set(actId, cleanTid);
        }
        for (let pIdx = 1; pIdx < pages.length; pIdx++) {
          schedulePageStep(stage, pIdx);
        }
      });
    }
    return pages;
  };

  const makeBadge = (
    map: SectorMap,
    cx: number,
    cy: number,
    text: string,
    cls = '',
    testId?: string,
  ): HTMLSpanElement => {
    const mobile = innerWidth < 660;
    const badge = document.createElement('span');
    badge.className = `uac-act-badge ${cls}`.trim();
    if (testId) badge.dataset.testid = testId;
    badge.dataset.anchorX = String(Math.round(cx));
    badge.dataset.anchorY = String(Math.round(cy));
    const minX = Math.max(4, Math.round(map.area.x + 8));
    const maxX = Math.max(minX + 60, Math.round(map.area.x + map.area.w - 8));
    const preserveLegacySplit = LEGACY_PAGED_BADGE_RE.test(cls);
    const mobileProbeW = preserveLegacySplit
      ? Math.min(196, Math.max(148, maxX - minX - 12))
      : Math.min(242, Math.max(152, maxX - minX - 8));
    const pages = applyBadgePages(badge, text, mobileProbeW, undefined, preserveLegacySplit);
    const activeSample = pages[0] ?? text;
    const lines = activeSample.split('\n').filter(Boolean);
    const maxLineLen = lines.reduce((acc, l) => Math.max(acc, l.length), activeSample.length);
    const estW = Math.min(
      mobile ? Math.min(244, maxX - minX) : maxX - minX,
      Math.max(64, maxLineLen * (zh ? 12.2 : 7.2) + 18),
    );
    const bx = Math.round(clamp(cx - estW * 0.5, minX, Math.max(minX, maxX - estW)));
    const by = Math.round(clamp(cy - 11, Math.max(4, map.area.y + 8), Math.max(8, map.axisY - 28)));
    posActor(badge, { x: bx, y: by });
    return badge;
  };

  const flyCourse = (
    el: HTMLElement,
    pts: XY[],
    halfW: number,
    halfH: number,
    duration: number,
    rotate = false,
  ) => {
    if (!Array.isArray(pts) || pts.length === 0) return;
    if (reduce.matches || document.hidden || pts.length < 2) {
      const rest = pts[Math.min(pts.length - 1, Math.floor(pts.length * 0.6))];
      pos(el, { x: rest.x - halfW, y: rest.y - halfH });
      return;
    }
    pos(el, { x: pts[0].x - halfW, y: pts[0].y - halfH });
    const frames = pts.map((pt, idx) => {
      const nxt = pts[Math.min(pts.length - 1, idx + 1)];
      const prv = pts[Math.max(0, idx - 1)];
      const refFrom = idx < pts.length - 1 ? pt : prv;
      const refTo = idx < pts.length - 1 ? nxt : pt;
      const ang = Math.round(
        (Math.atan2(refTo.y - refFrom.y, refTo.x - refFrom.x) * 180) / Math.PI,
      );
      return rotate
        ? {
            left: `${Math.round(pt.x - halfW)}px`,
            top: `${Math.round(pt.y - halfH)}px`,
            transform: `rotate(${ang}deg)`,
          }
        : {
            left: `${Math.round(pt.x - halfW)}px`,
            top: `${Math.round(pt.y - halfH)}px`,
          };
    });
    el.animate(frames, { duration, easing: 'linear', fill: 'forwards' });
  };

  // Act 7: Arch-vile resurrection flame directly under any series restored from the legend (1440 & 390).
  const triggerArchvileRestore = (
    s: Stage,
    restoredId: string,
    fallbackCoords?: XY[],
    playSound = true,
    holdOverrideMs = 4450,
  ) => {
    const renderVile = (holdMs: number) => {
      const match = (hw: string) =>
        hw === restoredId || Boolean(hw && (restoredId.endsWith(hw) || hw.endsWith(restoredId)));
      const liveDots = s.map.dots.filter((d) => match(d.hw)).sort((a, b) => a.x - b.x);
      const livePath = s.map.paths.find((l) => match(l.hw))?.pts;
      const raw =
        liveDots.length >= 2
          ? liveDots
          : livePath && livePath.length >= 2
            ? [...livePath].sort((a, b) => a.x - b.x)
            : fallbackCoords && fallbackCoords.length > 0
              ? [...fallbackCoords].sort((a, b) => a.x - b.x)
              : buildLineTracks(s.map).frontier;
      const curve = raw.length >= 2 ? raw : [raw[0] || s.map.peak, s.map.knee];
      const mobile = innerWidth < 660;
      const act = mountAct(s, s.layer, 'uac-plot-archvile', 'uac-act-vile-wrap', holdMs);
      act.dataset.coexist = 'true';
      const svg = makeActSvg(s.map);
      const underPts = curve.map((p) => ({
        x: clamp(p.x, s.map.area.x + 4, s.map.area.x + s.map.area.w - 4),
        y: clamp(p.y + 6, s.map.area.y + 8, s.map.axisY - 2),
      }));
      svg.append(
        makeSvgPolyline(underPts, 'uac-svg-vile-halo'),
        makeSvgPolyline(underPts, 'uac-svg-vile-core'),
      );
      act.append(svg);

      const sampleCount = Math.min(mobile ? 5 : 7, curve.length);
      for (let k = 0; k < sampleCount; k++) {
        const idx =
          sampleCount === 1 ? 0 : Math.round((k * (curve.length - 1)) / (sampleCount - 1));
        const pt = curve[idx];
        const pw = mobile ? 24 : 28;
        const ph = mobile ? 38 : 44;
        const pillar = document.createElement('i');
        pillar.className = 'uac-vile-pillar';
        pillar.dataset.action = 'archvile-flame';
        pos(pillar, {
          x: clamp(pt.x - pw * 0.5, s.map.area.x + 2, s.map.area.x + s.map.area.w - pw - 2),
          y: clamp(pt.y - ph * 0.35 + 6, s.map.area.y + 4, s.map.axisY - ph),
        });
        act.append(pillar);
      }

      const midPt = curve[Math.floor(curve.length * 0.5)] || s.map.peak;
      const vw = mobile ? 52 : 68;
      const vh = mobile ? 66 : 86;
      const casterX = clamp(
        midPt.x - vw * 0.5,
        s.map.area.x + 4,
        Math.max(s.map.area.x + 4, s.map.area.x + s.map.area.w - vw - 4),
      );
      const casterY = clamp(
        midPt.y - vh * 0.45,
        s.map.area.y + 4,
        Math.max(s.map.area.y + 4, s.map.axisY - vh),
      );
      const caster = document.createElement('i');
      caster.className = 'uac-act-archvile';
      caster.dataset.action = 'archvile';
      pos(caster, { x: casterX, y: casterY });
      act.append(
        caster,
        makeMonsterTag(s.map, casterX + vw * 0.5, casterY + vh, L('ARCH-VILE', '大祭司')),
      );

      const hwName = dispHw({ hw: restoredId }, s.map);
      const restoredLead =
        s.map.dots.find((d) => cleanHw(d.hw) === cleanHw(restoredId)) || s.map.peak;
      const restoredConc = restoredLead.conc > 0 ? ` · ${fmtConc(restoredLead.conc)}` : '';
      const restoredVal = formatYMetric(restoredLead.yVal || restoredLead.rate, s.map, isZh());
      act.append(
        makeBadge(
          s.map,
          midPt.x,
          Math.max(s.map.area.y + 14, casterY - 10),
          L(
            `VILE FLAME // ${hwName}${restoredConc} · ${restoredVal}`,
            `圣火复活 // ${hwName}${restoredConc} · ${restoredVal}`,
          ),
          'uac-badge-vile',
        ),
      );
    };

    renderVile(holdOverrideMs);
    after(s, 220, () => {
      refresh();
      if (s.layer.querySelector('[data-testid="uac-plot-archvile"]')) {
        renderVile(Math.max(1200, holdOverrideMs - 220));
      }
    });

    const hwName = dispHw({ hw: restoredId }, s.map);
    const title = L('ARCH-VILE // SERIES RAISED', '大祭司 // 系列复活');
    const detail = L(
      `${hwName} · ${s.map.dots.length} VISIBLE RUNS`,
      `${hwName} · 当前可见 ${s.map.dots.length} 个实测`,
    );
    upsertCard(s, 'uac-archvile-card', 'archvile', title, detail);
    showLegendSummon('archvile', title, detail);
    updateRailStatus(s, `${title} · ${detail}`);
    if (playSound) announce(`${title} · ${hwName}`, 'alarm');
  };

  let forwardIconWall:
    | ((
        st: Stage,
        beforeFamilies: number,
        beforeRuns: number,
        playSound?: boolean,
        beforeDots?: SectorDot[],
      ) => void)
    | null = null;
  let forwardChainsawFloor: ((st: Stage) => void) | null = null;
  const userCutLegendIds = new Set<string>();

  const syncLegend = (
    s: Stage,
    allowSaw = true,
    beforeOverride?: { fam: number; runs: number; dots: SectorDot[] },
    silent = false,
  ) => {
    const next = readLegend(s);
    if (next.size === 0) return;
    if (s.legendState.size === 0) {
      s.legendState = next;
      for (const [id, on] of next) if (!on) s.everHidden.add(id);
      return;
    }
    let prevActiveFam = 0;
    for (const on of s.legendState.values()) if (on) prevActiveFam++;
    const cut: string[] = [];
    const raised: string[] = [];
    for (const [id, on] of next) {
      const prev = s.legendState.get(id);
      if (prev === undefined) {
        if (!on) s.everHidden.add(id);
        continue;
      }
      if (prev && !on) {
        cut.push(id);
        s.everHidden.add(id);
        s.removed.set(id, findSeriesCoords(s, id));
      } else if (!prev && on && (s.everHidden.has(id) || s.removed.has(id))) {
        raised.push(id);
      }
    }
    s.legendState = next;
    if (silent || s.layer.querySelector(STOCK_MOMENT_SELECTOR)) {
      for (const id of raised) {
        s.removed.delete(id);
        userCutLegendIds.delete(id);
      }
      return;
    }

    if (raised.length > 0) {
      const pick = raised.find((id) => s.removed.has(id)) || raised[0];
      const coords = findSeriesCoords(s, pick);
      for (const id of raised) {
        s.removed.delete(id);
        userCutLegendIds.delete(id);
      }
      if (userCutLegendIds.size === 0) {
        const sawEl = s.layer.querySelector<HTMLElement>('[data-testid="uac-plot-chainsaw-floor"]');
        if (sawEl) sawEl.remove();
      }
      triggerArchvileRestore(s, pick, coords, true);
    } else if (allowSaw && cut.length >= 2 && forwardIconWall) {
      userCutLegendIds.clear();
      const sawEl = s.layer.querySelector<HTMLElement>('[data-testid="uac-plot-chainsaw-floor"]');
      if (sawEl) sawEl.remove();
      forwardIconWall(
        s,
        beforeOverride?.fam ?? prevActiveFam,
        beforeOverride?.runs ?? s.map.dots.length + cut.length,
        true,
        beforeOverride?.dots ?? [],
      );
    } else if (allowSaw && cut.length > 0) {
      for (const id of cut) userCutLegendIds.add(id);
      const pick = cut[0];
      const coords = findSeriesCoords(s, pick);
      effect(s, 'saw', coords, 1650);
      const hwName = dispHw({ hw: pick }, s.map);
      const title = L('CHAINSAW // SERIES CUT', '链锯 // 系列切除');
      const detail = L(
        `${hwName} · ${s.map.dots.length} REMAINING`,
        `${hwName} · 剩余 ${s.map.dots.length} 个实测`,
      );
      showLegendSummon('saw', title, detail);
      updateRailStatus(s, `${title} · ${detail}`);
      window.dispatchEvent(new CustomEvent('doom-frag', { detail: 1 }));
      announce(`${title} · ${hwName}`, 'saw');
      forwardChainsawFloor?.(s);
    }
  };

  // Set piece 1: Cyberdemon rocket salvo from the Pareto knee to runner-up series peaks.
  const salvo = (s: Stage) => {
    const cyber = s.actors[4];
    if (!cyber) return;
    const knee = s.map.knee;
    const targets =
      s.map.runners.length > 0
        ? s.map.runners.slice(0, 3)
        : [
            {
              ...knee,
              x: s.map.area.x + s.map.area.w * 0.24,
              y: s.map.area.y + s.map.area.h * 0.58,
            },
          ];

    cyber.el.dataset.firing = 'salvo';
    after(s, 1180, () => delete cyber.el.dataset.firing);

    const launchOrigin = {
      x: cyber.box.x + cyber.box.w * 0.5,
      y: cyber.box.y + cyber.box.h * 0.42,
    };

    targets.forEach((dest, idx) => {
      after(s, idx * 105, () => {
        const rocket = document.createElement('i');
        rocket.className = `uac-fx-rocket-${idx}`;
        rocket.dataset.action = 'cyber-rocket';
        const startX = clamp(launchOrigin.x - 16, 4, Math.max(4, s.map.w - 36));
        const startY = clamp(launchOrigin.y - 16, 4, Math.max(4, s.map.h - 36));
        const endX = clamp(dest.x - 16, 4, Math.max(4, s.map.w - 44));
        const endY = clamp(dest.y - 16, 4, Math.max(4, s.map.h - 44));
        const dx = endX - startX,
          dy = endY - startY,
          angle = (Math.atan2(dy, dx) * 180) / Math.PI;
        pos(rocket, { x: startX, y: startY });
        rocket.style.setProperty('--uac-rot', `${Math.round(angle)}deg`);
        s.layer.append(rocket);
        scheduleSpriteVerification(s, rocket);

        if (!reduce.matches && !document.hidden) {
          rocket.animate(
            [
              { transform: `translate(0px,0px) rotate(${Math.round(angle)}deg)` },
              {
                transform: `translate(${Math.round(dx)}px,${Math.round(dy)}px) rotate(${Math.round(angle)}deg)`,
              },
            ],
            { duration: 580, easing: 'cubic-bezier(0.22, 0.72, 0.35, 1)', fill: 'forwards' },
          );
        } else {
          pos(rocket, { x: endX, y: endY });
        }

        after(s, reduce.matches ? 80 : 980, () => {
          rocket.dataset.phase = 'blast';
          pos(rocket, {
            x: clamp(dest.x - 20, 4, Math.max(4, s.map.w - 44)),
            y: clamp(dest.y - 20, 4, Math.max(4, s.map.h - 44)),
          });
          rocket.getAnimations().forEach((a) => a.cancel());
        });
        after(s, 1750, () => rocket.remove());
      });
    });

    const hw = cleanHw(knee.hw);
    const rateStr = formatYMetric(knee.yVal || knee.rate, s.map, zh);
    const msg = L(
      `CYBERDEMON // PARETO KNEE ${hw} · ${rateStr}`,
      `机械巨魔 // 帕累托拐点 ${hw} · ${rateStr}`,
    );
    updateRailStatus(s, msg);
    announce(msg, 'rocket');
  };

  // Checker Fan Addition 1: Pain Elemental at the Pareto knee spitting Lost Souls to dominated runs.
  const triggerDominatedSouls = (
    s: Stage,
    targetsRaw: SectorDot[],
    restoredCount: number,
    playSound = false,
  ) => {
    const origin = s.map.knee || s.map.bestDot;
    const a = s.map.area;
    const mobile = innerWidth < 660;
    const pw = mobile ? 72 : 96;
    const ph = mobile ? 49 : 65;
    const sw = mobile ? 24 : 30;
    const sh = mobile ? 26 : 32;
    const act = mountAct(s, s.layer, 'uac-plot-dominated-souls', 'uac-act-souls-wrap', 4400);
    const boss = document.createElement('i');
    boss.className = 'uac-act-pain-elemental';
    boss.dataset.action = 'pain-elemental';
    const bx = clamp(origin.x - pw * 0.5, a.x + 8, Math.max(a.x + 8, a.x + a.w - pw - 8));
    const by = clamp(origin.y - ph * 0.55, a.y + 8, Math.max(a.y + 8, s.map.axisY - ph - 18));
    pos(boss, { x: bx, y: by });
    act.append(
      boss,
      makeMonsterTag(s.map, bx + pw * 0.5, by + ph + 8, L('PAIN ELEMENTAL', '痛苦元素')),
    );
    const safeTargets = Array.isArray(targetsRaw) ? targetsRaw : [];
    const pool =
      safeTargets.length > 0
        ? safeTargets
        : s.map.dominated.length > 0
          ? s.map.dominated
          : s.map.dots.slice(-4);
    const count = Math.max(1, restoredCount > 0 ? restoredCount : pool.length);
    const mouth: XY = { x: bx + pw * 0.5, y: by + ph * 0.62 };
    pool.slice(0, mobile ? 5 : 7).forEach((pt, idx) => {
      const spawnSoul = () => {
        if (!act.isConnected) return;
        const soul = document.createElement('i');
        soul.className = 'uac-act-pain-soul';
        soul.dataset.action = 'lost-soul-charge';
        if (pt.x < mouth.x) soul.dataset.flip = 'left';
        const dst: XY = {
          x: clamp(pt.x, a.x + sw * 0.5 + 4, a.x + a.w - sw * 0.5 - 4),
          y: clamp(pt.y, a.y + sh * 0.5 + 4, s.map.axisY - sh * 0.5 - 4),
        };
        act.append(soul);
        flyCourse(soul, interpTrack([mouth, dst], 8), sw * 0.5, sh * 0.5, 760, false);
        queueLabelLayout(s);
      };
      if (idx < 2) spawnSoul();
      else after(s, idx * 85, spawnSoul);
    });
    const frontierHw = dispHw(origin, s.map);
    const caption = L(
      `PAIN ELEMENTAL // +${count} DOMINATED RUNS SPAWNED · ${frontierHw}`,
      `痛苦元素 // 吐出 +${count} 个被支配次优实测 · ${frontierHw}`,
    );
    const badge = makeBadge(s.map, bx + pw * 0.5, by + ph * 0.5, caption, 'uac-badge-souls');
    act.append(badge);
    layoutActBadges(s);
    upsertCard(
      s,
      'uac-pain-dominated-card',
      'pain-elemental',
      L('PAIN ELEMENTAL // DOMINATED RUNS', '痛苦元素 // 被支配次优实测'),
      caption,
    );
    if (playSound) announce(caption, 'slop');
  };

  // Set piece 2: Real Optimal Only barrel count & distinct restore callout.
  const handleBarrelToggle = (s: Stage, beforeDotsRaw: SectorDot[], nowOptimalOnly: boolean) => {
    const beforeDots = Array.isArray(beforeDotsRaw) ? beforeDotsRaw : [];
    const afterDots = s.map?.dots ?? [];
    if (nowOptimalOnly) {
      const afterSet = new Set(
        afterDots.map((d) => `${d.hw}|${d.precision}|${d.conc}|${Math.round(d.rate)}`),
      );
      const removedPts = beforeDots.filter(
        (d) => !afterSet.has(`${d.hw}|${d.precision}|${d.conc}|${Math.round(d.rate)}`),
      );
      const removedCount = Math.max(0, beforeDots.length - afterDots.length);
      if (removedCount > 0) {
        const blasts = (removedPts.length > 0 ? removedPts : beforeDots).slice(
          0,
          Math.min(6, removedCount),
        );
        blasts.forEach((pt, idx) => {
          after(s, idx * 80, () => {
            const boom = document.createElement('i');
            boom.className = `uac-fx-barrel-${idx}`;
            boom.dataset.action = 'barrel-blast';
            pos(boom, {
              x: clamp(pt.x - 22, 4, Math.max(4, s.map.w - 48)),
              y: clamp(pt.y - 26, 4, Math.max(4, s.map.h - 52)),
            });
            s.layer.append(boom);
            scheduleSpriteVerification(s, boom);
            after(s, 1680, () => boom.remove());
          });
        });
        window.dispatchEvent(new CustomEvent('doom-frag', { detail: removedCount }));
        const title = L('BARREL CHAIN // OPTIMAL ONLY', '毒桶连爆 // 仅看最优');
        const detail = L(
          `${removedCount} SUB-OPTIMAL RUNS CLEARED (${afterDots.length} VISIBLE)`,
          `已清除 ${removedCount} 个次优实测（当前 ${afterDots.length} 个）`,
        );
        const msg = `${title} · ${detail}`;
        showLegendSummon('barrel', title, detail);
        updateRailStatus(s, msg, 5200);
        announce(msg, 'barrel');
      } else {
        const title = L('OPTIMAL FILTER ON', '仅看最优开启');
        const detail = L(
          `0 SUB-OPTIMAL RUNS REMOVED (${afterDots.length} ALREADY PARETO)`,
          `移除 0 个次优实测（当前 ${afterDots.length} 个均为前沿）`,
        );
        const msg = `${title} · ${detail}`;
        showLegendSummon('barrel', title, detail);
        updateRailStatus(s, msg, 4200);
        announce(msg, 'tick');
      }
    } else {
      const beforeSet = new Set(
        beforeDots.map((d) => `${d.hw}|${d.precision}|${d.conc}|${Math.round(d.rate)}`),
      );
      const restoredPts = afterDots.filter(
        (d) => !beforeSet.has(`${d.hw}|${d.precision}|${d.conc}|${Math.round(d.rate)}`),
      );
      const restoredCount = Math.max(restoredPts.length, afterDots.length - beforeDots.length);
      if (restoredCount > 0) {
        triggerDominatedSouls(
          s,
          restoredPts.length > 0 ? restoredPts : afterDots,
          restoredCount,
          false,
        );
      }
      const title =
        restoredCount > 0
          ? L('BARRELS ARMED // SUB-OPTIMAL SHOWN', '毒桶复位 // 次优已显示')
          : L('ALL RUNS SHOWN', '已显示全部实测');
      const detail =
        restoredCount > 0
          ? L(
              `+${restoredCount} SUB-OPTIMAL RUNS RESTORED (${afterDots.length} VISIBLE)`,
              `+${restoredCount} 个次优实测已返回（共 ${afterDots.length} 个）`,
            )
          : L(
              `0 HIDDEN SUB-OPTIMAL RUNS (${afterDots.length} VISIBLE)`,
              `无隐藏次优点可恢复（共 ${afterDots.length} 个）`,
            );
      const msg = `${title} · ${detail}`;
      showLegendSummon('barrel', title, detail);
      updateRailStatus(s, msg, 5200);
      announce(msg, restoredCount > 0 ? 'teleport' : 'tick');
    }
  };

  // Set piece 4: Revenant homing missile with curved smoke trail between run steps or pinned points.
  const launchTracer = (s: Stage, from: SectorDot, to: SectorDot) => {
    const rev = document.createElement('i');
    rev.className = 'uac-fx-revenant';
    rev.dataset.action = 'revenant';
    pos(rev, {
      x: clamp(from.x - 22, s.map.area.x, s.map.area.x + s.map.area.w - 44),
      y: clamp(from.y - 46, s.map.area.y, s.map.area.y + s.map.area.h - 48),
    });
    if (to.x < from.x) rev.dataset.flip = 'left';
    s.layer.append(rev);
    after(s, 1550, () => rev.remove());

    const midX = (from.x + to.x) * 0.5,
      arch = clamp(dist(from, to) * 0.34, 28, 78),
      ctrl = { x: midX, y: Math.max(s.map.area.y + 8, Math.min(from.y, to.y) - arch) };

    const bezier = (t: number): XY => {
      const u = 1 - t;
      return {
        x: u * u * from.x + 2 * u * t * ctrl.x + t * t * to.x,
        y: u * u * from.y + 2 * u * t * ctrl.y + t * t * to.y,
      };
    };

    for (let k = 1; k <= 5; k++) {
      const t = k / 6,
        pt = bezier(t);
      after(s, reduce.matches ? 0 : k * 75, () => {
        const puff = document.createElement('i');
        puff.className = `uac-fx-smoke-${k}`;
        puff.dataset.action = 'tracer-smoke';
        pos(puff, { x: pt.x - 6, y: pt.y - 6 });
        s.layer.append(puff);
        after(s, 860, () => puff.remove());
      });
    }

    const missile = document.createElement('i');
    missile.className = 'uac-fx-tracer';
    missile.dataset.action = 'revenant-tracer';
    const mStartX = clamp(from.x - 16, 4, Math.max(4, s.map.w - 36));
    const mStartY = clamp(from.y - 16, 4, Math.max(4, s.map.h - 36));
    pos(missile, { x: mStartX, y: mStartY });
    s.layer.append(missile);
    scheduleSpriteVerification(s, missile);

    if (!reduce.matches && !document.hidden) {
      const steps = Array.from({ length: 10 }, (_, idx) => {
        const t = idx / 9,
          cur = bezier(t),
          nxt = bezier(Math.min(1, t + 0.08)),
          ang = Math.round((Math.atan2(nxt.y - cur.y, nxt.x - cur.x) * 180) / Math.PI);
        const cx = clamp(cur.x - 16, 4, Math.max(4, s.map.w - 36));
        const cy = clamp(cur.y - 16, 4, Math.max(4, s.map.h - 36));
        return {
          transform: `translate(${Math.round(cx - mStartX)}px,${Math.round(cy - mStartY)}px) rotate(${ang}deg)`,
        };
      });
      missile.animate(steps, { duration: 680, easing: 'linear', fill: 'forwards' });
    } else {
      pos(missile, {
        x: clamp(to.x - 16, 4, Math.max(4, s.map.w - 36)),
        y: clamp(to.y - 16, 4, Math.max(4, s.map.h - 36)),
      });
    }

    after(s, reduce.matches ? 80 : 980, () => {
      missile.dataset.phase = 'blast';
      pos(missile, {
        x: clamp(to.x - 20, 4, Math.max(4, s.map.w - 44)),
        y: clamp(to.y - 20, 4, Math.max(4, s.map.h - 44)),
      });
      missile.getAnimations().forEach((a) => a.cancel());
    });
    after(s, 1750, () => missile.remove());

    const deltaVal = (to.yVal || to.rate) - (from.yVal || from.rate);
    const sign = deltaVal >= 0 ? `+${formatHoverValue(deltaVal)}` : formatHoverValue(deltaVal);
    const unit = yMetricUnit(s.map, zh);
    const hw = cleanHw(to.hw || from.hw);
    const msg = L(`REVENANT TRACER // ${hw} ${sign}${unit}`, `亡魂追踪弹 // ${hw} ${sign}${unit}`);
    updateRailStatus(s, msg);
    announce(msg, 'rocket');
  };

  // Set piece 5: Classic green pentagram teleport fog on Log Scale switch.
  const spawnFogBatch = (s: Stage, spots: XY[], tag: string) => {
    spots.slice(0, 5).forEach((pt, idx) => {
      const fog = document.createElement('i');
      fog.className = `uac-fx-tfog-${tag}-${idx}`;
      fog.dataset.action = 'tfog';
      pos(fog, {
        x: clamp(pt.x - 21, 4, Math.max(4, s.map.w - 46)),
        y: clamp(pt.y - 21, 4, Math.max(4, s.map.h - 46)),
      });
      s.layer.append(fog);
      scheduleSpriteVerification(s, fog);
      after(s, 1680, () => fog.remove());
    });
  };

  const teleportScale = (s: Stage, toLog: boolean) => {
    const depart = s.actors.map((a) => ({
      x: a.box.x + a.box.w * 0.5,
      y: a.box.y + a.box.h * 0.5,
    }));
    spawnFogBatch(s, depart, 'out');
    after(s, 230, () => {
      refresh();
      const arrive = s.actors.map((a) => ({
        x: a.box.x + a.box.w * 0.5,
        y: a.box.y + a.box.h * 0.5,
      }));
      spawnFogBatch(s, arrive, 'in');
    });
    after(s, 620, refresh);
    const msg = toLog
      ? L('TELEPORT FOG // LOG SCALE ENGAGED', '传送迷雾 // 对数刻度已启用')
      : L('TELEPORT FOG // LINEAR SCALE RESTORED', '传送迷雾 // 线性刻度已恢复');
    updateRailStatus(s, msg);
    announce(msg, 'teleport');
  };

  // Act 1: Spider Mastermind stands on widest P99/median TTFT spread point, strafes chaingun tracer to median point, caliper spans both.
  const triggerTailCaliper = (s: Stage, playSound = true) => {
    const statLabel =
      document.querySelector('#fixed-sequence-statistic-select')?.textContent?.trim() || 'P99';
    const useP90 = /p90/i.test(statLabel);
    let bestDot: SectorDot | null = null,
      bestRatio = 1,
      medVal = 0,
      p90Val = 0,
      tailVal = 0,
      metricKind: 'ttft' | 'e2e' | 'int' | 'px' = 'ttft';

    for (const d of s.map.dots) {
      const med = d.medTtft > 0 ? d.medTtft : d.medE2e > 0 ? d.medE2e : d.medInt;
      const p90 = d.medTtft > 0 ? d.p90Ttft : d.medE2e > 0 ? d.p90E2e : d.p90Int;
      const tail =
        d.medTtft > 0
          ? useP90
            ? d.p90Ttft
            : d.p99Ttft || d.p90Ttft
          : d.medE2e > 0
            ? useP90
              ? d.p90E2e
              : d.p99E2e || d.p90E2e
            : useP90
              ? d.p90Int
              : d.p99Int || d.p90Int;
      if (med > 0 && tail > 0) {
        const ratio = Math.max(tail / med, med / tail);
        if (ratio >= bestRatio) {
          bestRatio = ratio;
          bestDot = d;
          medVal = med;
          p90Val = p90;
          tailVal = tail;
          metricKind = d.medTtft > 0 ? 'ttft' : d.medE2e > 0 ? 'e2e' : 'int';
        }
      }
    }
    if (!bestDot) {
      bestDot = s.map.peak;
      const tailRef = s.map.tail;
      medVal = Math.max(1, Math.round(bestDot.x));
      tailVal = Math.max(1, Math.round(tailRef.x));
      bestRatio = Math.max(tailVal / medVal, medVal / tailVal);
      metricKind = 'px';
    }

    const a = s.map.area;
    const sameSeries = s.map.dots
      .filter((d) => d.hw === bestDot!.hw)
      .sort((u, v) => (u.medTtft || u.x) - (v.medTtft || v.x));
    const distinctSeriesPeer =
      sameSeries.find((d) => d !== bestDot && dist(d, bestDot!) >= 28) || sameSeries.at(-1) || null;
    let medianPt: XY;
    let tracerPts: XY[];
    if (distinctSeriesPeer && dist(distinctSeriesPeer, bestDot) >= 28) {
      medianPt = { x: distinctSeriesPeer.x, y: distinctSeriesPeer.y };
      const ordered = [...sameSeries].sort((u, v) => u.x - v.x);
      const i0 = ordered.indexOf(bestDot);
      const i1 = ordered.indexOf(distinctSeriesPeer);
      if (i0 !== -1 && i1 !== -1) {
        const slice = i0 <= i1 ? ordered.slice(i0, i1 + 1) : ordered.slice(i1, i0 + 1).toReversed();
        tracerPts = slice.map((p) => ({ x: p.x, y: p.y }));
      } else {
        tracerPts = [{ x: bestDot.x, y: bestDot.y }, medianPt];
      }
    } else {
      const fallbackPeer =
        s.map.frontier.find((d) => dist(d, bestDot!) >= 42) ||
        s.map.dots.find((d) => dist(d, bestDot!) >= 42);
      medianPt = fallbackPeer
        ? { x: fallbackPeer.x, y: fallbackPeer.y }
        : {
            x: clamp(
              bestDot.x > a.x + a.w * 0.5 ? bestDot.x - a.w * 0.32 : bestDot.x + a.w * 0.32,
              a.x + 16,
              a.x + a.w - 16,
            ),
            y: clamp(bestDot.y + 14, a.y + 14, s.map.axisY - 12),
          };
      tracerPts = [{ x: bestDot.x, y: bestDot.y }, medianPt];
    }

    const mobile = innerWidth < 660;
    const act = mountAct(s, s.layer, 'uac-plot-mastermind', 'uac-act-mastermind-wrap', 4300);
    const svg = makeActSvg(s.map);
    const dx = medianPt.x - bestDot.x;
    const dy = medianPt.y - bestDot.y;
    const len = Math.max(1, Math.hypot(dx, dy));
    const nx = (-dy / len) * 11;
    const ny = (dx / len) * 11;
    const offX = (-dy / len) * -14;
    const offY = (dx / len) * -14;

    svg.append(
      makeSvgLine(bestDot.x, bestDot.y, bestDot.x + offX, bestDot.y + offY, 'uac-svg-caliper-leg'),
      makeSvgLine(
        medianPt.x,
        medianPt.y,
        medianPt.x + offX,
        medianPt.y + offY,
        'uac-svg-caliper-leg',
      ),
      makeSvgLine(
        bestDot.x + offX - nx * 0.55,
        bestDot.y + offY - ny * 0.55,
        bestDot.x + offX + nx * 0.55,
        bestDot.y + offY + ny * 0.55,
        'uac-svg-caliper-jaw',
      ),
      makeSvgLine(
        medianPt.x + offX - nx * 0.55,
        medianPt.y + offY - ny * 0.55,
        medianPt.x + offX + nx * 0.55,
        medianPt.y + offY + ny * 0.55,
        'uac-svg-caliper-jaw',
      ),
      makeSvgLine(
        bestDot.x + offX,
        bestDot.y + offY,
        medianPt.x + offX,
        medianPt.y + offY,
        'uac-svg-caliper-bar',
      ),
      makeSvgPolyline(tracerPts, 'uac-svg-chaingun-glow'),
      makeSvgPolyline(tracerPts, 'uac-svg-chaingun-tracer'),
    );
    act.append(svg);

    const mw = mobile ? 112 : 152;
    const mh = mobile ? 54 : 74;
    const spiderX = clamp(bestDot.x - mw * 0.5, a.x + 2, Math.max(a.x + 2, s.map.w - mw - 2));
    const spiderY = clamp(bestDot.y - mh + 6, a.y + 2, Math.max(a.y + 2, s.map.axisY - mh));
    const spider = document.createElement('i');
    spider.className = 'uac-act-mastermind';
    spider.dataset.action = 'mastermind';
    if (medianPt.x < bestDot.x) spider.dataset.flip = 'left';
    pos(spider, { x: spiderX, y: spiderY });
    act.append(
      spider,
      makeMonsterTag(s.map, spiderX + mw * 0.5, spiderY + mh, L('SPIDER MASTERMIND', '蜘蛛主脑')),
    );

    const denseTracer = interpTrack(tracerPts, 8);
    for (const delay of [0, 950, 1900, 2850]) {
      after(s, delay, () => {
        if (!act.isConnected) return;
        const spark = document.createElement('i');
        spark.className = 'uac-chaingun-spark';
        act.append(spark);
        flyCourse(spark, denseTracer, 7, 7, 860);
        after(s, 900, () => spark.remove());
      });
    }

    const hw = shortHw(bestDot, s.map);
    const fullHw = dispHw(bestDot, s.map);
    const statTag = useP90 ? 'P90' : 'P99';
    const medStr =
      metricKind === 'ttft' || metricKind === 'e2e' ? fmtSec(medVal) : formatHoverValue(medVal);
    const p90Str =
      p90Val > 0 && (metricKind === 'ttft' || metricKind === 'e2e') ? fmtSec(p90Val) : '';
    const tailStr =
      metricKind === 'ttft'
        ? `${fmtSec(tailVal)} ${statTag} TTFT`
        : metricKind === 'e2e'
          ? `${fmtSec(tailVal)} ${statTag} E2E`
          : `${formatHoverValue(tailVal)} ${statTag}`;
    const midCalX = (bestDot.x + medianPt.x) * 0.5 + offX;
    const midCalY = (bestDot.y + medianPt.y) * 0.5 + offY - 12;
    act.append(
      makeBadge(
        s.map,
        midCalX,
        midCalY,
        L(
          `${hw} · MED ${medStr} → ${tailStr} (${bestRatio.toFixed(1)}×)`,
          `${hw} · 中位 ${medStr} → ${tailStr}（${bestRatio.toFixed(1)}×）`,
        ),
        'uac-badge-caliper',
      ),
    );

    const pct = clamp(Math.round(((bestRatio - 1) / 1.5) * 72) + 22, 20, 96);
    const bar = document.createElement('div');
    bar.className = 'uac-caliper-bar';
    const fill = document.createElement('span');
    fill.style.width = `${pct}%`;
    const leftTick = document.createElement('small');
    leftTick.textContent = p90Str && !useP90 ? `MED ${medStr} · P90 ${p90Str}` : `MED ${medStr}`;
    const rightTick = document.createElement('small');
    rightTick.textContent = !useP90 && metricKind === 'ttft' ? `EXTRA ${tailStr}` : tailStr;
    bar.append(leftTick, fill, rightTick);

    const title = L(
      `SPIDER MASTERMIND // ${statTag} TTFT CALIPER`,
      `蜘蛛主脑 // ${statTag} 首字延迟卡尺`,
    );
    const detail = L(
      `${fullHw} · MED ${medStr}${p90Str && !useP90 ? ` / P90 ${p90Str}` : ''} · ${useP90 ? '' : 'EXTRA '}${tailStr} (${bestRatio.toFixed(2)}×)`,
      `${fullHw} · 中位 ${medStr}${p90Str && !useP90 ? ` / P90 ${p90Str}` : ''} · ${tailStr}（${bestRatio.toFixed(2)}×）`,
    );
    upsertCard(s, 'uac-tail-caliper', 'mastermind', title, detail, bar);
    if (playSound) announce(`${title} · ${hw} ${bestRatio.toFixed(2)}×`, 'chaingun');
  };

  // Act 2: Mancubus stands between 8K/1K & 1K/8K leaders (or on leading point) and fires two fireballs along neighbouring series.
  const triggerMancubusPlot = (
    s: Stage,
    primaryLeader?: SectorDot | null,
    prevSeqLeader?: SectorDot | null,
    seqLabelOverride?: string,
    playSound = false,
    holdMs = 4300,
  ) => {
    const a = s.map.area;
    const leadA = primaryLeader || s.map.peak;
    const leadB =
      prevSeqLeader && dist(prevSeqLeader, leadA) >= 22
        ? prevSeqLeader
        : s.map.runners[0] && dist(s.map.runners[0], leadA) >= 22
          ? s.map.runners[0]
          : null;
    const standPt: XY = leadB
      ? { x: (leadA.x + leadB.x) * 0.5, y: (leadA.y + leadB.y) * 0.5 }
      : { x: leadA.x, y: leadA.y };

    const seriesMap = new Map<string, XY[]>();
    for (const p of s.map.paths) {
      if (p.hw && p.pts.length >= 2) {
        seriesMap.set(
          p.hw,
          [...p.pts].sort((u, v) => u.x - v.x),
        );
      }
    }
    for (const d of s.map.dots) {
      if (!d.hw) continue;
      const list = seriesMap.get(d.hw) || [];
      if (!s.map.paths.some((p) => p.hw === d.hw && p.pts.length >= 2)) {
        list.push({ x: d.x, y: d.y });
        seriesMap.set(d.hw, list);
      }
    }
    const candidates = [...seriesMap.entries()]
      .map(([hw, pts]) => {
        const sorted = [...pts].sort((u, v) => u.x - v.x);
        const minD = Math.min(...sorted.map((q) => dist(q, standPt)));
        return { hw, pts: sorted, minD };
      })
      .filter((c) => c.pts.length >= 2)
      .sort((u, v) => u.minD - v.minD);

    const tracks = buildLineTracks(s.map);
    const orientFromStand = (pts: XY[]): XY[] => {
      if (pts.length < 2) return [standPt, s.map.knee];
      return dist(pts[0], standPt) <= dist(pts.at(-1)!, standPt) ? pts : pts.toReversed();
    };
    const trackA = interpTrack(
      [standPt, ...orientFromStand(candidates[0]?.pts || tracks.frontier)],
      8,
    );
    const trackB = interpTrack(
      [standPt, ...orientFromStand(candidates[1]?.pts || tracks.second)],
      8,
    );

    const mobile = innerWidth < 660;
    const act = mountAct(s, s.layer, 'uac-plot-mancubus', 'uac-act-mancubus-wrap', holdMs);
    const corridorPad = mobile ? 18 : 22;
    const corridorBoxes: Box[] = [];
    for (const course of [trackA, trackB]) {
      for (const pt of course) {
        corridorBoxes.push({
          x: Math.round(pt.x - corridorPad),
          y: Math.round(pt.y - corridorPad),
          w: corridorPad * 2,
          h: corridorPad * 2,
        });
      }
    }
    act.dataset.corridorBoxes = JSON.stringify(corridorBoxes);

    const svg = makeActSvg(s.map);
    if (leadB) {
      svg.append(makeSvgLine(leadA.x, leadA.y, leadB.x, leadB.y, 'uac-svg-mancubus-span'));
    }
    svg.append(
      makeSvgPolyline(trackA, 'uac-svg-mancubus-arc'),
      makeSvgPolyline(trackB, 'uac-svg-mancubus-arc'),
    );
    act.append(svg);

    const mw = mobile ? 84 : 112;
    const mh = mobile ? 64 : 85;
    const mancubusX = clamp(standPt.x - mw * 0.5, a.x + 2, Math.max(a.x + 2, s.map.w - mw - 2));
    const mancubusY = clamp(standPt.y - mh * 0.65, a.y + 2, Math.max(a.y + 2, s.map.axisY - mh));
    const mancubus = document.createElement('i');
    mancubus.className = 'uac-act-mancubus';
    mancubus.dataset.action = 'mancubus';
    pos(mancubus, { x: mancubusX, y: mancubusY });

    const hwA = shortHw({ hw: candidates[0]?.hw || leadA.hw }, s.map);
    const hwB = shortHw({ hw: candidates[1]?.hw || leadB?.hw || s.map.knee.hw }, s.map);
    const badgeText =
      seqLabelOverride || L(`8K/1K ↔ 1K/8K · ${hwA} / ${hwB}`, `8K/1K ↔ 1K/8K · ${hwA} / ${hwB}`);
    const badge = makeBadge(
      s.map,
      standPt.x,
      Math.max(a.y + 14, mancubusY - 18),
      badgeText,
      'uac-badge-mancubus',
    );
    act.append(
      mancubus,
      makeMonsterTag(
        s.map,
        mancubusX + mw * 0.5,
        mancubusY + mh,
        L('MANCUBUS', '肥球怪'),
        'mancubus',
      ),
      badge,
    );
    layoutActBadges(s);

    for (const delay of [0, 1750]) {
      after(s, delay, () => {
        if (!act.isConnected) return;
        for (const [idx, course] of [trackA, trackB].entries()) {
          const fb = document.createElement('img');
          fb.src = `${root}plasma.webp`;
          fb.alt = '';
          fb.className = `uac-mancubus-ball uac-mancubus-ball-${idx}`;
          fb.dataset.action = 'mancubus-fireball';
          act.append(fb);
          flyCourse(fb, course, 12, 12, 1450, true);
          after(s, 1550, () => fb.remove());
        }
      });
    }
    if (playSound) announce(`MANCUBUS // ${badgeText}`, 'plasma');
  };

  // Fan set piece B: Mancubus dual-cannon prefill/decode split card + on-plot dual fireball act.
  const syncMancubusSplit = (
    s: Stage,
    dot: SectorDot | null,
    playSound = false,
    mountPlot = true,
    holdMs = 4300,
  ) => {
    const deck = ensureTacticalBay(s);
    const existing = deck?.querySelector<HTMLElement>('[data-testid="uac-mancubus-split"]');
    if (!dot || !dot.disagg) {
      existing?.remove();
      return false;
    }
    const pre = dot.preGpu || dot.preTp || 1;
    const dec = dot.decGpu || dot.decTp || 1;
    const total = Math.max(1, pre + dec);
    const prePct = Math.round((pre / total) * 100);
    const decPct = 100 - prePct;

    const split = document.createElement('div');
    split.className = 'uac-mancubus-bars';
    const pBar = document.createElement('span');
    pBar.className = 'uac-cannon-prefill';
    pBar.style.width = `${Math.max(14, prePct)}%`;
    pBar.textContent = `P:${pre}`;
    const dBar = document.createElement('span');
    dBar.className = 'uac-cannon-decode';
    dBar.style.width = `${Math.max(14, decPct)}%`;
    dBar.textContent = `D:${dec}`;
    split.append(pBar, dBar);

    const hw = cleanHw(dot.hw);
    const unitTag = dot.preGpu || dot.decGpu ? 'GPU' : 'TP';
    const title = L('MANCUBUS // DUAL-CANNON DISAGG', '肥球怪 // 双炮预填充:解码分离');
    const detail = L(
      `${hw} · PREFILL ${pre} ${unitTag} (${prePct}%) : DECODE ${dec} ${unitTag} (${decPct}%)`,
      `${hw} · 预填充 ${pre} ${unitTag} (${prePct}%) : 解码 ${dec} ${unitTag} (${decPct}%)`,
    );
    upsertCard(s, 'uac-mancubus-split', 'mancubus', title, detail, split);
    if (mountPlot) {
      triggerMancubusPlot(s, dot, s.seqLeaderPt, `${hw} P:${pre}/D:${dec}`, false, holdMs);
    }
    if (playSound) announce(`${title} · ${pre}P:${dec}D`, 'plasma');
    return true;
  };

  // Act 3: Lost Souls — one skull per concurrency step flies the hovered/leading series, leaving a flame trail on the line.
  const triggerLostSoulTrail = (
    s: Stage,
    dot: SectorDot,
    _prevDot?: SectorDot | null,
    playSound = false,
  ) => {
    const sameHw = s.map.dots
      .filter((d) => d.hw === dot.hw && (dot.precision ? d.precision === dot.precision : true))
      .sort((a, b) => a.conc - b.conc || a.x - b.x);
    const fallbackSeries =
      sameHw.length >= 2
        ? sameHw
        : s.map.dots
            .filter((d) => d.hw === s.map.peak.hw)
            .sort((a, b) => a.conc - b.conc || a.x - b.x);
    const seriesDots =
      fallbackSeries.length >= 2 ? fallbackSeries : [...s.map.frontier].sort((a, b) => a.x - b.x);
    const concs = [
      ...new Set((sameHw.length > 0 ? sameHw : seriesDots).map((d) => d.conc).filter(Boolean)),
    ].sort((a, b) => a - b);
    if (concs.length === 0 && dot.conc > 0) concs.push(dot.conc);

    const rail = document.createElement('div');
    rail.className = 'uac-conc-notches';
    for (const c of concs.slice(0, 8)) {
      const chip = document.createElement('span');
      chip.className = 'uac-conc-notch';
      chip.dataset.active = String(c === dot.conc);
      chip.textContent = fmtConc(c);
      rail.append(chip);
    }

    const mobile = innerWidth < 660;
    const act = mountAct(s, s.layer, 'uac-plot-lost-souls', 'uac-act-souls-wrap', 4100);
    const svg = makeActSvg(s.map);
    const curvePts =
      seriesDots.length >= 2
        ? seriesDots.map((p) => ({ x: p.x, y: p.y }))
        : buildLineTracks(s.map).frontier;
    svg.append(
      makeSvgPolyline(curvePts, 'uac-svg-soul-trail-outer'),
      makeSvgPolyline(curvePts, 'uac-svg-soul-trail-core'),
    );
    act.append(svg);

    const maxSkulls = Math.min(mobile ? 5 : 8, Math.max(2, seriesDots.length));
    const stepNodes: SectorDot[] = [];
    for (let i = 0; i < maxSkulls; i++) {
      const idx =
        seriesDots.length <= 1
          ? 0
          : Math.round((i * (seriesDots.length - 1)) / Math.max(1, maxSkulls - 1));
      const picked = seriesDots[idx] || dot;
      stepNodes.push(picked);
    }

    const sw = mobile ? 24 : 30;
    let lastTaggedPt: XY | null = null;
    stepNodes.forEach((node, idx) => {
      const ember = document.createElement('i');
      ember.className = 'uac-soul-ember';
      pos(ember, { x: node.x - 7, y: node.y - 7 });
      act.append(ember);

      const nextNode = stepNodes[idx + 1] ||
        stepNodes[0] || {
          ...node,
          x: clamp(node.x + 36, s.map.area.x + 10, s.map.area.x + s.map.area.w - 10),
        };
      const skull = document.createElement('div');
      skull.className = 'uac-act-skull';
      skull.dataset.action = 'lost-soul';
      if (nextNode.x < node.x) skull.dataset.flip = 'left';
      const img = document.createElement('img');
      img.src = `${root}lost-soul.webp`;
      img.alt = '';
      skull.append(img);
      const fitsSkullTag =
        node.conc > 0 &&
        (!mobile ||
          idx === 0 ||
          idx === stepNodes.length - 1 ||
          node.conc === dot.conc ||
          !lastTaggedPt ||
          Math.hypot(node.x - lastTaggedPt.x, node.y - lastTaggedPt.y) >= 68);
      if (fitsSkullTag) {
        const tag = document.createElement('small');
        tag.textContent = fmtConc(node.conc);
        skull.append(tag);
        lastTaggedPt = node;
      }
      act.append(skull);
      const clampSkullPt = (p: XY): XY => ({
        x: clamp(p.x, sw * 0.5 + 4, Math.max(sw * 0.5 + 4, s.map.w - sw * 0.5 - 4)),
        y: clamp(p.y, 18, Math.max(18, s.map.h - 24)),
      });
      const leg = interpTrack([clampSkullPt(node), clampSkullPt(nextNode)], 5);
      flyCourse(skull, leg, sw * 0.5, sw * 0.55, 1750);
      after(s, 1850, () => {
        if (skull.isConnected) flyCourse(skull, leg, sw * 0.5, sw * 0.55, 1750);
      });
    });

    const hw = shortHw(seriesDots[0] || dot, s.map);
    const fullHw = dispHw(seriesDots[0] || dot, s.map);
    const metricVal = formatYMetric(dot.yVal || dot.rate, s.map, zh);
    const concText =
      dot.conc > 0
        ? fmtConc(dot.conc)
        : L(`${stepNodes.length} STEPS`, `${stepNodes.length} 级并发`);
    act.append(
      makeBadge(
        s.map,
        curvePts[Math.floor(curvePts.length * 0.5)]?.x ?? dot.x,
        Math.max(s.map.area.y + 12, (curvePts[Math.floor(curvePts.length * 0.5)]?.y ?? dot.y) - 22),
        L(
          `LOST SOULS // ${hw} · ${concText} · ${metricVal} (${stepNodes.length} STEPS)`,
          `迷失之魂 // ${hw} · ${concText} · ${metricVal}（${stepNodes.length} 级并发）`,
        ),
        'uac-badge-souls',
      ),
    );

    const title = L('LOST SOUL // CONCURRENCY TRAIL', '迷失之魂 // 并发刻度轨迹');
    const detail = L(
      `${fullHw} · ${concText} · ${metricVal} (${Math.max(concs.length, stepNodes.length)} MEASURED NOTCHES)`,
      `${fullHw} · ${concText} · ${metricVal}（${Math.max(concs.length, stepNodes.length)} 个实测刻度）`,
    );
    upsertCard(s, 'uac-lost-soul-trail', 'lost-soul', title, detail, rail);
    if (playSound) announce(`${title} · ${hw} ${concText}`, 'teleport');
  };

  // Act 4a: Persistent low-opacity Icon of Sin wall face behind the plot lines whenever a Quick Filter or legend isolation filter is active.
  const syncIconWallBackdrop = (s: Stage, map: SectorMap) => {
    const qfBar = Boolean(document.querySelector('[data-testid="active-quick-filters"]'));
    const scope = s.svg.closest('[data-slot="card"]') || document;
    const resetActive = Boolean(
      scope.querySelector('[data-testid="scatter-reset-filter"]:not([disabled])'),
    );
    const active = qfBar || resetActive || performance.now() < s.iconWallUntil;
    let backdrop = s.under.querySelector<HTMLElement>('[data-testid="uac-plot-icon-wall"]');
    if (!active) {
      backdrop?.remove();
      return;
    }
    if (!backdrop) {
      backdrop = document.createElement('div');
      backdrop.className = 'uac-icon-backdrop';
      backdrop.dataset.testid = 'uac-plot-icon-wall';
      s.under.append(backdrop);
    }
    pos(backdrop, { x: map.area.x, y: map.area.y });
    backdrop.style.width = `${Math.max(40, Math.round(map.area.w))}px`;
    backdrop.style.height = `${Math.max(40, Math.round(map.axisY - map.area.y))}px`;
    backdrop.style.setProperty('--uac-course-shift', `${s.wallCourse * -8}px`);
  };

  // Act 4b: Icon of Sin rises behind plot, spawn cubes arc onto kept points, removed points crumble.
  const triggerIconWall = (
    s: Stage,
    beforeFamiliesArg: number,
    beforeRunsArg: number,
    playSound = true,
    beforeDotsRaw: SectorDot[] = [],
  ) => {
    if (!s?.map) return;
    const afterFamilies = new Set(s.map.dots.map((d) => d.hw).filter(Boolean)).size;
    const afterRuns = s.map.dots.length;
    if (Array.isArray(beforeDotsRaw) && beforeDotsRaw.length > 0 && beforeRunsArg !== afterRuns) {
      s.lastFilterBefore = {
        families: beforeFamiliesArg,
        runs: beforeRunsArg,
        dots: beforeDotsRaw,
      };
    }
    const useSaved =
      (!Array.isArray(beforeDotsRaw) ||
        beforeDotsRaw.length === 0 ||
        beforeRunsArg === afterRuns) &&
      s.lastFilterBefore !== null &&
      s.lastFilterBefore.runs !== afterRuns;
    const beforeDots = useSaved
      ? s.lastFilterBefore!.dots
      : Array.isArray(beforeDotsRaw)
        ? beforeDotsRaw
        : [];
    const beforeFamilies = useSaved ? s.lastFilterBefore!.families : beforeFamiliesArg;
    const beforeRuns = useSaved ? s.lastFilterBefore!.runs : beforeRunsArg;
    const delta = Math.abs(afterFamilies - beforeFamilies);
    if (delta > 0) s.wallCourse = (s.wallCourse + delta) % 8;

    s.iconWallUntil = performance.now() + 4500;
    syncIconWallBackdrop(s, s.map);
    after(s, 4550, () => syncIconWallBackdrop(s, s.map));

    const a = s.map.area;
    const mobile = innerWidth < 660;
    const act = mountAct(s, s.layer, 'uac-plot-icon-act', 'uac-act-icon-wrap', 4300);
    const svg = makeActSvg(s.map);
    act.append(svg);

    const spitter: XY = {
      x: a.x + a.w * 0.5,
      y: a.y + Math.min(26, a.h * 0.12),
    };
    const spitterW = mobile ? 32 : 36;
    const spitterH = mobile ? 38 : 42;
    const spitterBoss = document.createElement('i');
    spitterBoss.className = 'uac-act-icon-spitter';
    spitterBoss.dataset.action = 'icon-spitter';
    pos(spitterBoss, {
      x: clamp(spitter.x - spitterW * 0.5, a.x + 6, Math.max(a.x + 6, a.x + a.w - spitterW - 6)),
      y: clamp(spitter.y - spitterH * 0.35, a.y + 4, Math.max(a.y + 4, s.map.axisY - spitterH - 8)),
    });
    act.append(spitterBoss);
    const keptPool = s.map.dots.length > 0 ? s.map.dots : [s.map.peak];
    const cubeCount = Math.min(mobile ? 5 : 7, keptPool.length);
    for (let k = 0; k < cubeCount; k++) {
      const idx = cubeCount === 1 ? 0 : Math.round((k * (keptPool.length - 1)) / (cubeCount - 1));
      const target = keptPool[idx];
      const ctrl: XY = {
        x: (spitter.x + target.x) * 0.5,
        y: Math.max(a.y + 4, Math.min(spitter.y, target.y) - 34),
      };
      const arcPts = Array.from({ length: 9 }, (_, step) => {
        const t = step / 8;
        const u = 1 - t;
        return {
          x: u * u * spitter.x + 2 * u * t * ctrl.x + t * t * target.x,
          y: u * u * spitter.y + 2 * u * t * ctrl.y + t * t * target.y,
        };
      });
      svg.append(makeSvgPolyline(arcPts, 'uac-svg-cube-arc'));

      const cube = document.createElement('i');
      cube.className = 'uac-spawn-cube';
      cube.dataset.action = 'spawn-cube';
      act.append(cube);
      flyCourse(cube, arcPts, mobile ? 12 : 13, mobile ? 12 : 13, 1250 + k * 110, true);
    }

    const keptKeys = new Set(
      s.map.dots.map((d) => `${d.hw}|${d.precision}|${d.conc}|${Math.round(d.rate)}`),
    );
    const diffRemoved = beforeDots.filter(
      (d) => !keptKeys.has(`${d.hw}|${d.precision}|${d.conc}|${Math.round(d.rate)}`),
    );
    const crumbleSource =
      diffRemoved.length > 0
        ? diffRemoved
        : s.map.hiddenDots.length > 0
          ? s.map.hiddenDots
          : s.map.dominated;
    crumbleSource.slice(0, mobile ? 5 : 8).forEach((pt) => {
      const rubble = document.createElement('i');
      rubble.className = 'uac-crumble-point';
      rubble.dataset.action = 'crumble';
      pos(rubble, {
        x: clamp(pt.x - 12, a.x + 2, a.x + a.w - 26),
        y: clamp(pt.y - 12, a.y + 2, s.map.axisY - 26),
      });
      act.append(rubble);
    });

    act.append(
      makeBadge(
        s.map,
        spitter.x,
        a.y + 12,
        L(
          `ICON OF SIN // ${afterRuns} KEPT · ${crumbleSource.length} CRUMBLED`,
          `罪恶之像 // 保留 ${afterRuns} · 崩解 ${crumbleSource.length}`,
        ),
        'uac-badge-icon',
      ),
    );

    const wall = document.createElement('div');
    wall.className = 'uac-masonry-strip';
    wall.style.backgroundPosition = `${s.wallCourse * 18}px ${s.wallCourse * 10}px`;
    wall.dataset.courses = String(delta);
    wall.textContent = L(
      delta > 0
        ? `SHIFTED ${delta} COURSE${delta === 1 ? '' : 'S'}`
        : '0 COURSES MOVED (UNCHANGED)',
      delta > 0 ? `石墙移动 ${delta} 层` : '移动 0 层（家族数未变）',
    );

    const title = L('ICON OF SIN // QUICK-FILTER WALL', '罪恶之像 // 快筛石墙');
    const detail = L(
      `FAMILIES ${beforeFamilies} → ${afterFamilies} · RUNS ${beforeRuns} → ${afterRuns}`,
      `硬件家族 ${beforeFamilies} → ${afterFamilies} · 实测 ${beforeRuns} → ${afterRuns}`,
    );
    upsertCard(s, 'uac-icon-wall', 'icon-of-sin', title, detail, wall);
    if (playSound)
      announce(`${title} · ${beforeFamilies}→${afterFamilies}`, delta > 0 ? 'stone' : 'tick');
  };
  forwardIconWall = triggerIconWall;

  // Act 5: Baron of Hell stays on last-place series endpoint for >= 4 s (4.6 s), hurls green plasma across gap, multiplier on gap.
  const triggerBaronGap = (s: Stage, playSound = true) => {
    const leader = s.map.bestDot;
    const otherPool = s.map.dots.filter((d) => d.yVal > 0 && (!leader.hw || d.hw !== leader.hw));
    const candPool = otherPool.length > 0 ? otherPool : s.map.dots.filter((d) => d.yVal > 0);
    const laggard =
      candPool.length > 0
        ? [...candPool].sort((u, v) =>
            s.map.costMetric ? v.yVal - u.yVal || v.y - u.y : u.yVal - v.yVal || v.y - u.y,
          )[0]
        : s.map.worstDot;

    const hiY = Math.max(leader.yVal, laggard.yVal);
    const loY = Math.min(leader.yVal, laggard.yVal);
    const ratio = hiY > 0 && loY > 0 ? hiY / loY : Math.max(1.2, dist(leader, laggard) / 90);
    const mult = Math.max(1, ratio).toFixed(1);

    const a = s.map.area;
    const mobile = innerWidth < 660;
    const holdMs = 5800;
    const act = mountAct(s, s.layer, 'uac-plot-baron', 'uac-act-baron-wrap', holdMs);
    const svg = makeActSvg(s.map);
    svg.append(
      makeSvgLine(laggard.x, laggard.y, leader.x, leader.y, 'uac-svg-baron-halo'),
      makeSvgLine(laggard.x, laggard.y, leader.x, leader.y, 'uac-svg-baron-beam'),
    );
    act.append(svg);

    const bw = mobile ? 68 : 90;
    const bh = mobile ? 72 : 95;
    const baronX = clamp(laggard.x - bw * 0.5, a.x + 2, Math.max(a.x + 2, s.map.w - bw - 2));
    const baronY = clamp(laggard.y - bh + 8, a.y + 2, Math.max(a.y + 2, s.map.axisY - bh));
    const baronEl = document.createElement('i');
    baronEl.className = 'uac-fx-baron uac-act-baron';
    baronEl.dataset.action = 'baron-roar';
    if (leader.x < laggard.x) baronEl.dataset.flip = 'left';
    pos(baronEl, { x: baronX, y: baronY });
    act.append(
      baronEl,
      makeMonsterTag(
        s.map,
        baronX + bw * 0.5,
        baronY + bh,
        L('BARON OF HELL', '地狱男爵'),
        'baron',
      ),
    );

    const plasmaTrack = interpTrack(
      [
        { x: laggard.x, y: laggard.y - bh * 0.35 },
        { x: leader.x, y: leader.y },
      ],
      9,
    );
    for (const delay of [0, 1400, 2800]) {
      after(s, delay, () => {
        if (!act.isConnected) return;
        const ball = document.createElement('i');
        ball.className = 'uac-baron-ball';
        ball.dataset.action = 'baron-plasma';
        act.append(ball);
        flyCourse(ball, plasmaTrack, mobile ? 15 : 19, mobile ? 14 : 18, 1080, true);
        after(s, reduce.matches ? 80 : 1040, () => {
          ball.dataset.phase = 'burst';
          pos(ball, {
            x: leader.x - (mobile ? 15 : 19),
            y: leader.y - (mobile ? 14 : 18),
          });
        });
        after(s, 1340, () => ball.remove());
      });
    }

    const leadHw = shortHw(leader, s.map);
    const tailHw = shortHw(laggard, s.map);
    const leadFull = dispHw(leader, s.map);
    const tailFull = dispHw(laggard, s.map);
    const leadMetric = formatYMetric(leader.yVal, s.map, zh);
    const tailMetric = formatYMetric(laggard.yVal, s.map, zh);
    const leadNum = formatYNumber(leader.yVal, s.map.costMetric);
    const baronCaption = L(
      `${mult}× GAP · ${leadHw} ${leadNum} vs ${tailHw} ${tailMetric}`,
      `${mult}× 跨度 · ${leadHw} ${leadNum} 对 ${tailHw} ${tailMetric}`,
    );
    act.append(
      makeBadge(
        s.map,
        (laggard.x + leader.x) * 0.5,
        (laggard.y + leader.y) * 0.5,
        baronCaption,
        'uac-badge-baron',
        'uac-baron-multiplier',
      ),
    );

    const title = L('BARON MEATHOOK // EFFICIENCY GAP', '地狱男爵 // 肉钩效率跨度');
    const detail = L(
      `#1 ${leadFull} (${leadMetric}) vs ${tailFull} (${tailMetric}) · ${mult}×`,
      `#1 ${leadFull}（${leadMetric}）对 ${tailFull}（${tailMetric}）· ${mult}×`,
    );
    upsertCard(s, 'uac-baron-gap', 'baron', title, detail);
    showViewportMomentPlate(s, 'uac-act-baron', baronCaption, 5800);
    if (playSound) announce(`${title} · ${leadHw} ${mult}× VS ${tailHw}`, 'baron');
  };

  // Act 6: Cyberdemon vs Doomguy duel on leader change — rocket travels frontier, loser gibs at dethroned point.
  const triggerFrontierDuel = (
    s: Stage,
    prevLeaderPt?: SectorDot | null,
    prevLeaderHw?: string,
    nextLeaderPt?: SectorDot | null,
    playSound = true,
  ) => {
    const a = s.map.area;
    const mobile = innerWidth < 660;
    const winner = nextLeaderPt || s.map.peak;
    const clampedOld = prevLeaderPt
      ? {
          ...prevLeaderPt,
          x: clamp(prevLeaderPt.x, a.x + 16, a.x + a.w - 16),
          y: clamp(prevLeaderPt.y, a.y + 18, s.map.axisY - 14),
        }
      : null;
    const dethroned: XY & { hw?: string } =
      clampedOld && dist(clampedOld, winner) >= 34
        ? clampedOld
        : s.map.runners.find((r) => dist(r, winner) >= 34) ||
          [...s.map.frontier].sort((u, v) => dist(v, winner) - dist(u, winner))[0] || {
            x: clamp(
              winner.x > a.x + a.w * 0.5 ? a.x + a.w * 0.22 : a.x + a.w * 0.78,
              a.x + 18,
              a.x + a.w - 18,
            ),
            y: clamp(winner.y + a.h * 0.28, a.y + 24, s.map.axisY - 16),
            hw: prevLeaderHw || s.map.tail.hw,
          };

    const sortedFrontier =
      s.map.frontier.length >= 2 ? [...s.map.frontier].sort((u, v) => u.x - v.x) : [];
    const midFrontier = sortedFrontier.filter(
      (p) =>
        p.x >= Math.min(winner.x, dethroned.x) - 8 &&
        p.x <= Math.max(winner.x, dethroned.x) + 8 &&
        dist(p, winner) > 10 &&
        dist(p, dethroned) > 10,
    );
    if (dethroned.x < winner.x) midFrontier.reverse();
    const rawFrontierCourse: XY[] = [
      { x: winner.x, y: winner.y },
      ...midFrontier.map((p) => ({ x: p.x, y: p.y })),
      { x: dethroned.x, y: dethroned.y },
    ];
    const rocketCourse = interpTrack(rawFrontierCourse, 10);

    const act = mountAct(s, s.layer, 'uac-plot-duel', 'uac-act-duel-wrap', 4400);
    const svg = makeActSvg(s.map);
    svg.append(
      makeSvgPolyline(rawFrontierCourse, 'uac-svg-duel-glow'),
      makeSvgPolyline(rawFrontierCourse, 'uac-svg-duel-frontier'),
    );
    act.append(svg);

    const cw = mobile ? 44 : 56;
    const ch = mobile ? 47 : 60;
    const cyber = document.createElement('i');
    cyber.className = 'uac-duel-cyber';
    cyber.dataset.action = 'duel-cyber';
    if (dethroned.x < winner.x) cyber.dataset.flip = 'left';
    pos(cyber, {
      x: clamp(winner.x - cw * 0.5, a.x + 2, Math.max(a.x + 2, s.map.w - cw - 2)),
      y: clamp(winner.y - ch + 8, a.y + 2, Math.max(a.y + 2, s.map.axisY - ch)),
    });
    act.append(cyber);

    const lw = mobile ? 30 : 36;
    const lh = mobile ? 44 : 54;
    const loser = document.createElement('i');
    loser.className = 'uac-duel-loser';
    loser.dataset.action = 'duel-loser';
    if (winner.x < dethroned.x) loser.dataset.flip = 'left';
    pos(loser, {
      x: clamp(dethroned.x - lw * 0.5, a.x + 2, Math.max(a.x + 2, s.map.w - lw - 2)),
      y: clamp(dethroned.y - lh + 6, a.y + 2, Math.max(a.y + 2, s.map.axisY - lh)),
    });
    act.append(loser);

    const gibs = document.createElement('i');
    gibs.className = 'uac-duel-gibs';
    gibs.dataset.action = 'duel-gibs';
    const gw = mobile ? 46 : 57;
    const gh = mobile ? 27 : 33;
    pos(gibs, {
      x: clamp(dethroned.x - gw * 0.5, a.x + 2, Math.max(a.x + 2, s.map.w - gw - 2)),
      y: clamp(dethroned.y - gh * 0.65, a.y + 4, Math.max(a.y + 4, s.map.axisY - gh)),
    });

    const fireFrontierRocket = (initialImpact: boolean) => {
      if (!act.isConnected) return;
      const rkt = document.createElement('i');
      rkt.className = 'uac-fx-rocket-0 uac-duel-rocket';
      rkt.dataset.action = 'duel-rocket';
      act.append(rkt);
      flyCourse(rkt, rocketCourse, 16, 16, 980, true);
      after(s, reduce.matches ? 40 : 940, () => {
        if (!act.isConnected) return;
        rkt.dataset.phase = 'blast';
        pos(rkt, { x: dethroned.x - 20, y: dethroned.y - 20 });
        if (initialImpact) {
          loser.remove();
          act.append(gibs);
          if (playSound) announce(L('GIBBED AT DETHRONED POINT', '旧榜首被火箭粉碎'), 'slop');
        }
      });
      after(s, 1320, () => rkt.remove());
    };
    fireFrontierRocket(true);
    after(s, 2200, () => fireFrontierRocket(false));

    const winHw = shortHw(winner, s.map);
    const oldHw = shortHw({ hw: prevLeaderHw || dethroned.hw || s.map.tail.hw }, s.map);
    const badgeLabel = L(
      `${winHw} DETHRONED ${oldHw} // GIBBED`,
      `${winHw} 取代 ${oldHw} // 前沿粉碎`,
    );
    act.append(
      makeBadge(
        s.map,
        (winner.x + dethroned.x) * 0.5,
        Math.min(winner.y, dethroned.y) - 14,
        badgeLabel,
        'uac-badge-duel',
      ),
    );
    const title = L('CYBERDEMON VS DOOMGUY // FRONTIER DUEL', '机械巨魔对决毁灭战士 // 前沿易主');
    upsertCard(s, 'uac-frontier-duel', 'cyber-strip', title, badgeLabel);
    if (playSound) announce(`${title} · ${winHw}`, 'rocket');
  };

  // Task 3 Moment 1: IDDQD God-Mode Overall Leader — gold-eyes STFGOD0 face + pulsing gold aura on #1 leader point.
  const triggerGodLeader = (s: Stage, playSound = true, holdMs = 4300) => {
    const leader = s.map.bestDot;
    if (!leader || leader.key === 'empty') return;
    s.leaderHoverGod = true;
    face(s);
    after(s, Math.max(1800, holdMs + 100), () => {
      s.leaderHoverGod = false;
      face(s);
    });

    const a = s.map.area;
    const mobile = innerWidth < 660;
    const gw = mobile ? 40 : 48;
    const gh = mobile ? 40 : 48;
    const act = mountAct(s, s.layer, 'uac-plot-god-leader', 'uac-act-god-wrap', holdMs);
    const halo = document.createElement('i');
    halo.className = 'uac-god-halo';
    pos(halo, {
      x: clamp(leader.x - 24, a.x + 2, Math.max(a.x + 2, a.x + a.w - 50)),
      y: clamp(leader.y - 24, a.y + 2, Math.max(a.y + 2, s.map.axisY - 50)),
    });
    const portrait = document.createElement('i');
    portrait.className = 'uac-act-god-face';
    portrait.dataset.action = 'god-leader';
    const px = clamp(leader.x + 10, a.x + 8, Math.max(a.x + 8, a.x + a.w - gw - 8));
    const py = clamp(leader.y - gh * 0.5, a.y + 8, Math.max(a.y + 8, s.map.axisY - gh - 18));
    pos(portrait, { x: px, y: py });
    const tag = makeMonsterTag(s.map, px + gw * 0.5, py + gh + 10, L('IDDQD LEADER', 'IDDQD 榜首'));
    const hwName = dispHw(leader, s.map);
    const valText = formatYMetric(leader.yVal || leader.rate, s.map, zh);
    const caption = L(
      `IDDQD LEADER // ${hwName} · ${valText}`,
      `IDDQD 榜首金眸 // ${hwName} · ${valText}`,
    );
    const badge = makeBadge(s.map, px + gw * 0.5, py + gh * 0.5, caption, 'uac-badge-god');
    act.append(halo, portrait, tag, badge);
    layoutActBadges(s);

    const title = L('IDDQD GOD MODE // OVERALL #1 LEADER', 'IDDQD 神模式 // 全场榜首锁定');
    upsertCard(s, 'uac-god-leader', 'face-tiers', title, `${hwName} · ${valText}`);
    if (playSound) announce(`${title} · ${hwName}`, 'powerup');
  };

  // Task 3 Moment 2: "RIP AND TEAR!" Berserk Pack fist when a point dominates visible peers on both axes.
  const triggerBerserkPack = (s: Stage, seedDot?: SectorDot | null, playSound = true) => {
    if (s.map.dots.length === 0) return false;
    const a = s.map.area;
    let target = seedDot || null;
    let beaten = target ? beatenOnBothAxes(s.map, target) : [];
    if (!target || beaten.length === 0) {
      let bestCand = s.map.peak;
      let bestBeaten = beatenOnBothAxes(s.map, bestCand);
      let bestScore = bestBeaten.length * 10 - (bestCand.y > s.map.axisY - 36 ? 18 : 0);
      const candidates = s.lastPin ? [s.lastPin, ...s.map.frontier] : s.map.frontier;
      for (const d of candidates) {
        const b = beatenOnBothAxes(s.map, d);
        if (b.length === 0) continue;
        const sc = b.length * 10 - (d.y > s.map.axisY - 36 ? 18 : 0);
        if (sc > bestScore) {
          bestScore = sc;
          bestCand = d;
          bestBeaten = b;
        }
      }
      target = bestCand;
      beaten = bestBeaten;
    }
    if (beaten.length === 0) return false;

    const mobile = innerWidth < 660;
    const act = mountAct(s, s.layer, 'uac-plot-berserk', 'uac-act-berserk-wrap', 4200);
    const svg = makeActSvg(s.map);
    const sample = beaten.slice(0, mobile ? 5 : 8);
    for (const victim of sample) {
      svg.append(makeSvgLine(target.x, target.y, victim.x, victim.y, 'uac-svg-berserk-shock'));
      const ring = document.createElement('i');
      ring.className = 'uac-berserk-ring';
      pos(ring, { x: victim.x - 9, y: victim.y - 9 });
      act.append(ring);
    }
    act.prepend(svg);

    const fw = mobile ? 96 : 124;
    const fh = mobile ? 50 : 64;
    const fx = clamp(target.x - fw * 0.5, a.x + 8, Math.max(a.x + 8, a.x + a.w - fw - 8));
    const fy = clamp(target.y - fh * 0.65, a.y + 8, Math.max(a.y + 8, s.map.axisY - fh - 22));
    const aura = document.createElement('i');
    aura.className = 'uac-berserk-aura';
    const aw = mobile ? 58 : 72;
    pos(aura, { x: fx + (fw - aw) * 0.5, y: fy + (fh - aw) * 0.5 });
    const fist = document.createElement('i');
    fist.className = 'uac-act-berserk-fist';
    fist.dataset.action = 'berserk-fist';
    pos(fist, { x: fx, y: fy });
    const tag = makeMonsterTag(s.map, fx + fw * 0.5, fy + fh + 10, L('BERSERK FIST', '狂暴铁拳'));

    const peers = Math.max(1, s.map.dots.length - 1);
    const uncontested = beaten.length >= peers;
    const hwName = dispHw(target, s.map);
    const caption = uncontested
      ? L(
          `RIP AND TEAR // ${hwName} BEATS ALL ${beaten.length} RUNS`,
          `狂暴撕裂 // ${hwName} 双轴横扫全部 ${beaten.length} 项实测`,
        )
      : L(
          `RIP AND TEAR // ${hwName} BEATS ${beaten.length}/${peers} ON BOTH AXES`,
          `狂暴撕裂 // ${hwName} 双轴击败 ${beaten.length}/${peers} 项实测`,
        );
    const badge = makeBadge(s.map, fx + fw * 0.5, fy + fh * 0.5, caption, 'uac-badge-berserk');
    act.append(aura, fist, tag, badge);
    layoutActBadges(s);

    const title = L('BERSERK PACK // RIP AND TEAR DOMINANCE', '狂暴药剂 // 双轴压制铁拳');
    upsertCard(s, 'uac-berserk-pack', 'berserk-fist', title, caption);
    if (playSound) announce(caption, 'punch');
    return true;
  };

  // Task 3 Moment 3: BFG 9000 40-tracer cone naming how many visible runs sit within ±10% of the pinned run.
  // When 0 runs sit within ±10%, the orb fizzles with zero rays and a dedicated "NO TARGETS IN 10%" beat.
  const triggerBfgFan = (s: Stage, seedDot?: SectorDot | null, playSound = true) => {
    if (s.map.dots.length === 0) return;
    const origin = seedDot || s.lastPin || s.map.knee || s.map.peak;
    const a = s.map.area;
    const mobile = innerWidth < 660;
    const metricOf = (d: SectorDot) =>
      d.yVal > 0 ? d.yVal : s.map.costMetric && d.cost > 0 ? d.cost : Math.max(1, d.rate);
    const baseVal = Math.max(1e-6, metricOf(origin));
    const hits10 = s.map.dots.filter(
      (q) => q.key !== origin.key && Math.abs(metricOf(q) - baseVal) / baseVal <= 0.1,
    );
    const count = hits10.length;
    const isFizzle = count === 0;

    const act = mountAct(s, s.layer, 'uac-plot-bfg-fan', 'uac-act-bfg-wrap', 4300);
    if (isFizzle) {
      act.dataset.fizzle = 'true';
    } else {
      act.dataset.fizzle = 'false';
      const svg = makeActSvg(s.map);
      for (const q of hits10.slice(0, 14)) {
        svg.append(
          makeSvgLine(origin.x, origin.y, q.x, q.y, 'uac-svg-bfg-glow'),
          makeSvgLine(origin.x, origin.y, q.x, q.y, 'uac-svg-bfg-ray'),
        );
        const hitEl = document.createElement('i');
        hitEl.className = 'uac-bfg-hit';
        hitEl.dataset.action = 'bfg-tracer-hit';
        pos(hitEl, { x: q.x - 8, y: q.y - 8 });
        act.append(hitEl);
      }
      act.prepend(svg);
    }

    const mw = mobile ? 32 : 40;
    const mh = mobile ? 48 : 60;
    const ow = mobile ? 38 : 48;
    const oh = mobile ? 35 : 44;
    const ox = clamp(origin.x - ow * 0.5, a.x + mw + 8, Math.max(a.x + mw + 8, a.x + a.w - ow - 8));
    const oy = clamp(origin.y - oh * 0.5, a.y + 10, Math.max(a.y + 10, s.map.axisY - mh - 18));
    const marine = document.createElement('i');
    marine.className = 'uac-act-bfg-marine';
    marine.dataset.action = 'bfg-marine';
    const mx = clamp(ox - mw - 2, a.x + 6, Math.max(a.x + 6, a.x + a.w - mw - 8));
    const my = clamp(oy - (mh - oh) * 0.5, a.y + 8, Math.max(a.y + 8, s.map.axisY - mh - 18));
    pos(marine, { x: mx, y: my });

    const orb = document.createElement('i');
    orb.className = `uac-baron-ball uac-act-bfg-orb${isFizzle ? ' uac-act-bfg-orb-fizzle' : ''}`;
    orb.dataset.action = isFizzle ? 'bfg-orb-fizzle' : 'bfg-orb';
    pos(orb, { x: ox, y: oy });

    if (isFizzle) {
      const fizzRing = document.createElement('i');
      fizzRing.className = 'uac-bfg-fizzle-ring';
      fizzRing.dataset.testid = 'uac-bfg-fizzle-ring';
      pos(fizzRing, { x: ox + ow * 0.5 - 24, y: oy + oh * 0.5 - 24 });
      act.append(fizzRing);
    }

    const tag = makeMonsterTag(
      s.map,
      (mx + ox + ow) * 0.5,
      Math.max(my + mh, oy + oh) + 10,
      isFizzle ? L('BFG FIZZLE', 'BFG 湮灭') : L('BFG 9000', 'BFG 9000'),
      'baron',
    );

    const hwName = dispHw(origin, s.map);
    const caption = isFizzle
      ? L(
          `BFG 9000 FIZZLE // NO TARGETS IN 10% OF ${hwName}`,
          `BFG 9000 湮灭 // ${hwName} ±10% 内无目标`,
        )
      : L(
          `BFG 9000 CONE // ${count} RUN${count === 1 ? '' : 'S'} WITHIN 10% OF ${hwName}`,
          `BFG 9000 射线扇 // ${hwName} ±10% 内命中 ${count} 项实测`,
        );
    const badge = makeBadge(s.map, ox + ow * 0.5, oy + oh * 0.5, caption, 'uac-badge-bfg');
    act.append(marine, orb, tag, badge);
    layoutActBadges(s);

    const title = isFizzle
      ? L('BFG 9000 // ORB FIZZLE (0 IN ±10%)', 'BFG 9000 // 电球湮灭（±10% 无目标）')
      : L('BFG 9000 // ±10% TRACER CONE', 'BFG 9000 // ±10% 追踪射线扇');
    upsertCard(s, 'uac-bfg-fan', 'baron', title, caption);
    if (playSound) announce(caption, isFizzle ? 'slop' : 'nova');
  };

  // Task 3 Moment 4: E1M8 Bruiser Brothers — twin Barons of Hell flank two hardware series within 3% (or tightest pair at pinned X).
  const triggerBruiserBrothers = (s: Stage, anchorDot?: SectorDot | null, playSound = true) => {
    if (s.map.dots.length < 2) return false;
    const metricOf = (d: SectorDot) =>
      d.yVal > 0 ? d.yVal : s.map.costMetric && d.cost > 0 ? d.cost : Math.max(1, d.rate);
    const refX = anchorDot?.x ?? s.lastPin?.x ?? null;
    const maxDx = Math.max(36, s.map.area.w * 0.14);
    let bestPair: [SectorDot, SectorDot] | null = null;
    let bestGapPct = Infinity;
    let bestScore = Infinity;

    for (let i = 0; i < s.map.dots.length; i++) {
      const u = s.map.dots[i];
      for (let j = i + 1; j < s.map.dots.length; j++) {
        const v = s.map.dots[j];
        if (!u.hw || !v.hw || u.hw === v.hw) continue;
        const sameConc = u.conc > 0 && u.conc === v.conc;
        const dx = Math.abs(u.x - v.x);
        if (!sameConc && dx > maxDx) continue;
        const mu = metricOf(u);
        const mv = metricOf(v);
        const hi = Math.max(mu, mv, 1e-6);
        const gapPct = (Math.abs(mu - mv) / hi) * 100;
        const refPenalty = refX === null ? 0 : Math.abs((u.x + v.x) * 0.5 - refX) * 0.04;
        const score = gapPct + refPenalty + (sameConc ? -0.8 : 0);
        if (score < bestScore) {
          bestScore = score;
          bestGapPct = gapPct;
          bestPair = u.x <= v.x ? [u, v] : [v, u];
        }
      }
    }

    if (!bestPair) {
      const lead = s.map.bestDot;
      const second = s.map.dots.find((d) => d.hw && d.hw !== lead.hw) || s.map.worstDot;
      bestPair = lead.x <= second.x ? [lead, second] : [second, lead];
      const m1 = metricOf(bestPair[0]);
      const m2 = metricOf(bestPair[1]);
      bestGapPct = (Math.abs(m1 - m2) / Math.max(m1, m2, 1e-6)) * 100;
    }

    const [leftDot, rightDot] = bestPair;
    const a = s.map.area;
    const mobile = innerWidth < 660;
    const bw = mobile ? 68 : 90;
    const bh = mobile ? 72 : 95;
    const act = mountAct(s, s.layer, 'uac-plot-bruisers', 'uac-act-bruisers-wrap', 4500);
    const svg = makeActSvg(s.map);
    svg.append(
      makeSvgLine(leftDot.x, leftDot.y, rightDot.x, rightDot.y, 'uac-svg-baron-halo'),
      makeSvgLine(leftDot.x, leftDot.y, rightDot.x, rightDot.y, 'uac-svg-baron-beam'),
    );
    act.append(svg);

    const midX = (leftDot.x + rightDot.x) * 0.5;
    const midY = (leftDot.y + rightDot.y) * 0.5;
    const sigil = document.createElement('i');
    sigil.className = 'uac-bruiser-sigil';
    pos(sigil, { x: midX - 17, y: midY - 17 });
    act.append(sigil);

    const baronL = document.createElement('i');
    baronL.className = 'uac-fx-baron uac-act-baron uac-bruiser-left';
    baronL.dataset.action = 'bruiser-brother';
    const lx = clamp(leftDot.x - bw - 4, a.x + 6, Math.max(a.x + 6, a.x + a.w - bw * 2 - 14));
    const ly = clamp(leftDot.y - bh * 0.72, a.y + 8, Math.max(a.y + 8, s.map.axisY - bh - 18));
    pos(baronL, { x: lx, y: ly });
    const baronR = document.createElement('i');
    baronR.className = 'uac-fx-baron uac-act-baron uac-bruiser-right';
    baronR.dataset.action = 'bruiser-brother';
    baronR.dataset.flip = 'left';
    const rx = clamp(
      Math.max(rightDot.x + 4, lx + bw + 8),
      lx + bw + 6,
      Math.max(lx + bw + 6, a.x + a.w - bw - 6),
    );
    const ry = clamp(rightDot.y - bh * 0.72, a.y + 8, Math.max(a.y + 8, s.map.axisY - bh - 18));
    pos(baronR, { x: rx, y: ry });
    const tag = makeMonsterTag(
      s.map,
      (lx + rx + bw) * 0.5,
      Math.max(ly, ry) + bh + 9,
      L('BRUISER BROTHERS', '双地狱男爵'),
      'baron',
    );

    const nameA = shortHw(leftDot, s.map);
    const nameB = shortHw(rightDot, s.map);
    const concNote =
      leftDot.conc > 0 && leftDot.conc === rightDot.conc ? ` · ${fmtConc(leftDot.conc)}` : '';
    const caption =
      bestGapPct <= 3.05
        ? L(
            `E1M8 BRUISERS // ${nameA} ≈ ${nameB} (${bestGapPct.toFixed(1)}%${concNote})`,
            `E1M8 双男爵 // ${nameA} ≈ ${nameB}（差 ${bestGapPct.toFixed(1)}%${concNote}）`,
          )
        : L(
            `E1M8 BRUISERS // ${nameA} VS ${nameB} (${bestGapPct.toFixed(1)}% GAP${concNote})`,
            `E1M8 双男爵 // ${nameA} 对 ${nameB}（跨度 ${bestGapPct.toFixed(1)}%${concNote}）`,
          );
    const badge = makeBadge(
      s.map,
      (lx + rx + bw) * 0.5,
      Math.min(ly, ry) - 18,
      caption,
      'uac-badge-baron',
    );
    act.append(baronL, baronR, tag, badge);
    layoutActBadges(s);

    const title = L('E1M8 BRUISER BROTHERS // SERIES DEAD-HEAT', 'E1M8 双男爵 // 双系并立');
    upsertCard(
      s,
      'uac-bruiser-pair',
      'baron',
      title,
      `${dispHw(leftDot, s.map)} vs ${dispHw(rightDot, s.map)} · ${bestGapPct.toFixed(1)}%`,
    );
    if (playSound) announce(caption, 'baron');
    return bestGapPct <= 3.05;
  };

  // Task 3 Moment 5a: Soulsphere +100% pickup burst on the #1 energy-efficiency (or cost-efficiency) point.
  const triggerSoulspherePickup = (s: Stage, playSound = true) => {
    const pick = findSoulsphereDot(s.map);
    if (!pick) return;
    const { dot, metric } = pick;
    const a = s.map.area;
    const mobile = innerWidth < 660;
    const sw = mobile ? 42 : 52;
    const sh = mobile ? 42 : 52;
    const act = mountAct(s, s.layer, 'uac-plot-soulsphere', 'uac-act-soulsphere-wrap', 3900);
    const sx = clamp(dot.x - sw * 0.5, a.x + 8, Math.max(a.x + 8, a.x + a.w - sw - 8));
    const sy = clamp(dot.y - sh * 0.65, a.y + 8, Math.max(a.y + 8, s.map.axisY - sh - 20));
    const ring = document.createElement('i');
    ring.className = 'uac-god-halo';
    ring.style.borderColor = '#5ec2ff';
    pos(ring, { x: sx + sw * 0.5 - 24, y: sy + sh * 0.5 - 24 });
    const sphere = document.createElement('i');
    sphere.className = 'uac-act-soulsphere';
    sphere.dataset.action = 'soulsphere-orb';
    pos(sphere, { x: sx, y: sy });
    const tag = makeMonsterTag(s.map, sx + sw * 0.5, sy + sh + 10, L('SOULSPHERE', '灵魂宝球'));
    const hwName = dispHw(dot, s.map);
    const caption = L(
      `SOULSPHERE +100% // ${hwName} · ${metric}`,
      `灵魂宝球 +100% // ${hwName} · ${metric}`,
    );
    const badge = makeBadge(s.map, sx + sw * 0.5, sy + sh * 0.5, caption, 'uac-badge-soulsphere');
    act.append(ring, sphere, tag, badge);
    layoutActBadges(s);
    const title = L('SOULSPHERE +100% // PEAK EFFICIENCY', '灵魂宝球 +100% // 最佳能效实测');
    upsertCard(s, 'uac-soulsphere-card', 'soulsphere', title, `${hwName} · ${metric}`);
    if (playSound) announce(caption, 'powerup');
  };

  // Task 3 Moment 5b: Nightmare! skill banner when P99 TTFT > 5× median (or steepest tail spike on demand).
  const triggerNightmareBanner = (
    s: Stage,
    seedDot?: SectorDot | null,
    requireFiveX = false,
    playSound = true,
  ) => {
    let spikeDot: SectorDot | null = null;
    let bestRatio = 0;
    let medSec = 0;
    let p99Sec = 0;
    let kindTag = 'TTFT';
    if (seedDot) {
      const ev = evalNightmareDot(seedDot);
      if (ev && (!requireFiveX || ev.ratio >= 5)) {
        spikeDot = seedDot;
        bestRatio = ev.ratio;
        medSec = ev.med;
        p99Sec = ev.p99;
        kindTag = ev.tag;
      }
    }
    if (!spikeDot) {
      for (const d of s.map.dots) {
        const ev = evalNightmareDot(d);
        if (ev && ev.ratio > bestRatio) {
          bestRatio = ev.ratio;
          spikeDot = d;
          medSec = ev.med;
          p99Sec = ev.p99;
          kindTag = ev.tag;
        }
      }
    }
    if (!spikeDot || (requireFiveX && bestRatio < 5)) return false;

    const a = s.map.area;
    const mobile = innerWidth < 660;
    const nw = mobile ? 156 : 168;
    const nh = 24;
    const sw = mobile ? 24 : 30;
    const sh = mobile ? 26 : 32;
    const act = mountAct(s, s.layer, 'uac-plot-nightmare', 'uac-act-nightmare-wrap', 4400);
    const ring = document.createElement('i');
    ring.className = 'uac-nightmare-ring';
    pos(ring, {
      x: clamp(spikeDot.x - 19, a.x + 2, Math.max(a.x + 2, a.x + a.w - 40)),
      y: clamp(spikeDot.y - 19, a.y + 2, Math.max(a.y + 2, s.map.axisY - 40)),
    });
    const banner = document.createElement('i');
    banner.className = 'uac-act-nightmare-banner';
    banner.dataset.action = 'nightmare-skill';
    const bx = clamp(spikeDot.x - nw * 0.5, a.x + 8, Math.max(a.x + 8, a.x + a.w - nw - 8));
    const by = clamp(spikeDot.y - nh - 18, a.y + 8, Math.max(a.y + 8, s.map.axisY - nh - 24));
    pos(banner, { x: bx, y: by });

    const skull = document.createElement('i');
    skull.className = 'uac-act-pain-soul';
    skull.style.zIndex = '7';
    pos(skull, {
      x: clamp(bx + (nw - sw) * 0.5, a.x + 8, Math.max(a.x + 8, a.x + a.w - sw - 8)),
      y: clamp(by + nh + 2, a.y + 8, Math.max(a.y + 8, s.map.axisY - sh - 8)),
    });

    const hwName = dispHw(spikeDot, s.map);
    const caption = L(
      `NIGHTMARE! // ${hwName} · MED ${medSec.toFixed(2)}s → P99 ${kindTag} ${p99Sec.toFixed(2)}s (${bestRatio.toFixed(1)}×)`,
      `梦魇难度! // ${hwName} · 中位 ${medSec.toFixed(2)}s → P99 ${kindTag} ${p99Sec.toFixed(2)}s（${bestRatio.toFixed(1)}×）`,
    );
    const badge = makeBadge(
      s.map,
      bx + nw * 0.5,
      by + nh + sh + 12,
      caption,
      'uac-badge-nightmare',
    );
    // Treat skull as hero obstacle too for Nightmare so badge never covers the skull!
    skull.classList.remove('uac-act-pain-soul');
    skull.classList.add('uac-act-pain-soul-hero');
    skull.style.position = 'absolute';
    skull.style.display = 'block';
    skull.style.width = `${sw}px`;
    skull.style.height = `${sh}px`;
    skull.style.background = "url('/decorative/doom/lost-soul.webp') center / contain no-repeat";
    skull.style.imageRendering = 'pixelated';
    skull.style.filter = 'brightness(1.18) drop-shadow(0 0 8px #ff4538cc)';
    act.append(ring, banner, skull, badge);
    layoutActBadges(s);

    const title = L('NIGHTMARE! SKILL // P99 TAIL SPIKE', '梦魇难度! // P99 尾延迟尖峰');
    upsertCard(s, 'uac-nightmare-card', 'nightmare', title, caption);
    if (playSound) announce(caption, 'alarm');
    return true;
  };

  // Checker Fan Addition 2: Radiation-Suit J/output token shield drain meter on pin.
  const triggerRadsuitPin = (s: Stage, seedDot?: SectorDot | null, playSound = false): boolean => {
    const energyDots = s.map.dots.filter((d) => d.joulesOut > 0);
    const measuredDots = energyDots.filter((d) => d.joulesIsMeasured);
    const useJoules = energyDots.length > 0;
    const pool = useJoules
      ? [...energyDots].sort((a, b) => a.joulesOut - b.joulesOut)
      : [...s.map.dots].filter((d) => d.cost > 0).sort((a, b) => a.cost - b.cost);
    if (pool.length === 0) return false;
    const bestDot = pool[0]!;
    const defaultEnergyTarget =
      measuredDots.length > 0
        ? [...measuredDots].sort((a, b) => b.joulesOut - a.joulesOut)[0]!
        : pool[Math.min(pool.length - 1, Math.max(1, Math.floor(pool.length * 0.65)))] || bestDot;
    const target =
      seedDot && ((useJoules && seedDot.joulesOut > 0) || (!useJoules && seedDot.cost > 0))
        ? seedDot
        : useJoules
          ? defaultEnergyTarget
          : pool[Math.min(pool.length - 1, Math.max(1, Math.floor(pool.length * 0.65)))] || bestDot;
    const bestVal = useJoules ? bestDot.joulesOut : bestDot.cost;
    const curVal = useJoules ? target.joulesOut : target.cost;
    if (bestVal <= 0 || curVal <= 0) return false;
    const bestRound = Number(bestVal.toFixed(2));
    const curRound = Number(curVal.toFixed(2));
    const rawPct = clamp((bestRound / Math.max(0.01, curRound)) * 100, 0.1, 100);
    const pctStr = rawPct >= 99.95 ? '100%' : `${rawPct.toFixed(1)}%`;
    const meterFillPct = Math.round(clamp(rawPct, 8, 100));

    const a = s.map.area;
    const mobile = innerWidth < 660;
    const rw = mobile ? 124 : 148;
    const rh = mobile ? 54 : 60;
    const act = mountAct(s, s.layer, 'uac-plot-radsuit', 'uac-act-radsuit-wrap', 4300);
    act.dataset.targetKey = target.key;
    act.dataset.targetMeasured = target.joulesIsMeasured ? 'true' : 'false';
    act.dataset.bestMeasured = bestDot.joulesIsMeasured ? 'true' : 'false';
    if (curVal > bestVal * 1.15) {
      const leak = document.createElement('i');
      leak.className = 'uac-radsuit-leak';
      pos(leak, {
        x: clamp(target.x - 21, a.x + 4, Math.max(a.x + 4, a.x + a.w - 44)),
        y: clamp(target.y + 4, a.y + 8, Math.max(a.y + 8, s.map.axisY - 16)),
      });
      act.append(leak);
    }
    const meterBox = document.createElement('div');
    meterBox.className = 'uac-act-radsuit';
    meterBox.style.setProperty('--uac-rad-pct', `${meterFillPct}%`);
    const suitSprite = document.createElement('i');
    suitSprite.className = 'uac-act-radsuit-sprite';
    suitSprite.dataset.action = 'radsuit-pickup';
    const visor = document.createElement('i');
    visor.className = 'uac-radsuit-visor';
    const meter = document.createElement('i');
    meter.className = 'uac-radsuit-meter';
    const fill = document.createElement('i');
    fill.className = 'uac-radsuit-fill';
    meter.append(fill);
    meterBox.append(suitSprite, visor, meter);
    const mx = clamp(
      target.x > a.x + a.w * 0.55 ? target.x - rw - 10 : target.x + 10,
      a.x + 8,
      Math.max(a.x + 8, a.x + a.w - rw - 8),
    );
    const my = clamp(target.y - rh * 0.5, a.y + 8, Math.max(a.y + 8, s.map.axisY - rh - 20));
    pos(meterBox, { x: mx, y: my });
    const tag = makeMonsterTag(
      s.map,
      mx + rw * 0.5,
      my + rh + 10,
      L(`RADSUIT ${pctStr}`, `防辐射服 ${pctStr}`),
      'baron',
    );
    const hwName = dispHw(target, s.map);
    const bestHw = shortHw(bestDot, s.map);
    const jTokUnit = axisLabelUnit(METRIC_REGISTRY.jOutput[zh ? 'labelZh' : 'label']) || 'J/tok';
    const unit = useJoules ? jTokUnit : '$/MTOK';
    const curOrigin = useJoules
      ? target.joulesIsMeasured
        ? L(' (measured)', '（实测）')
        : L(' (modelled)', '（模型估算）')
      : '';
    const bestOrigin = useJoules
      ? bestDot.joulesIsMeasured
        ? L(' measured', ' 实测')
        : L(' modelled', ' 模型估算')
      : '';
    const concTag = target.conc > 0 ? ` · ${fmtConc(target.conc)}` : '';
    const caption = L(
      `RADSUIT ${pctStr} // ${hwName}${concTag} · ${formatHoverValue(curRound)} ${unit}${curOrigin} vs BEST ${bestHw} ${formatHoverValue(bestRound)}${bestOrigin}`,
      `防辐射服 ${pctStr} // ${hwName}${concTag} · ${formatHoverValue(curRound)} ${unit}${curOrigin} 对比最佳 ${bestHw} ${formatHoverValue(bestRound)}${bestOrigin}`,
    );
    const badge = makeBadge(s.map, mx + rw * 0.5, my + rh * 0.5, caption, 'uac-badge-radsuit');
    act.append(meterBox, tag, badge);
    layoutActBadges(s);
    upsertCard(
      s,
      'uac-radsuit-card',
      'radsuit',
      L('RADIATION SUIT // J/TOKEN DRAIN', '防辐射服 // 单词元能耗损耗'),
      caption,
    );
    if (playSound) announce(caption, 'powerup');
    return true;
  };

  // Checker Fan Addition 3: Hell Knight (FP8 peak) & Baron of Hell (FP4 peak) precision fireball duel.
  const triggerPrecisionKnights = (s: Stage, playSound = true) => {
    const allPool = [...s.map.dots, ...s.map.hiddenDots];
    const score = (d: SectorDot) =>
      s.map.costMetric ? (d.yVal > 0 ? 1 / d.yVal : 0) : d.yVal || d.rate;
    const fp4Dots = s.map.dots
      .filter((d) => /fp4/i.test(d.precision))
      .sort((a, b) => score(b) - score(a));
    const fp8Dots = s.map.dots
      .filter((d) => /fp8/i.test(d.precision))
      .sort((a, b) => score(b) - score(a));
    const fp4Fallback = allPool
      .filter((d) => /fp4/i.test(d.precision))
      .sort((a, b) => score(b) - score(a));
    const fp8Fallback = allPool
      .filter((d) => /fp8/i.test(d.precision))
      .sort((a, b) => score(b) - score(a));

    const fp4Peak = fp4Dots[0] || fp4Fallback[0] || s.map.bestDot;
    let fp8Peak =
      fp8Dots.find((d) => cleanHw(d.hw) === cleanHw(fp4Peak.hw)) ||
      fp8Dots[0] ||
      fp8Fallback[0] ||
      s.map.runners[0] ||
      s.map.knee;
    if (dist(fp4Peak, fp8Peak) < 10 && s.map.runners[0]) {
      fp8Peak = s.map.runners[0];
    }

    const v4 = Math.max(1e-6, fp4Peak.yVal || fp4Peak.rate);
    const v8 = Math.max(1e-6, fp8Peak.yVal || fp8Peak.rate);
    const ratio = s.map.costMetric ? Math.max(v8 / v4, v4 / v8) : Math.max(v4 / v8, v8 / v4);
    const ballScale = clamp(0.85 + Math.min(ratio, 3.2) * 0.36, 1, 2.05).toFixed(2);

    const a = s.map.area;
    const mobile = innerWidth < 660;
    const bw = mobile ? 68 : 90;
    const bh = mobile ? 72 : 95;
    const act = mountAct(s, s.layer, 'uac-plot-precision-duel', 'uac-act-precision-wrap', 4600);
    const svg = makeActSvg(s.map);
    svg.append(
      makeSvgLine(fp8Peak.x, fp8Peak.y, fp4Peak.x, fp4Peak.y, 'uac-svg-baron-halo'),
      makeSvgLine(fp8Peak.x, fp8Peak.y, fp4Peak.x, fp4Peak.y, 'uac-svg-baron-beam'),
    );
    act.append(svg);

    let kx = clamp(fp8Peak.x - bw * 0.5, a.x + 6, Math.max(a.x + 6, a.x + a.w - bw - 6));
    let rx = clamp(fp4Peak.x - bw * 0.5, a.x + 6, Math.max(a.x + 6, a.x + a.w - bw - 6));
    const ky = clamp(fp8Peak.y - bh * 0.72, a.y + 8, Math.max(a.y + 8, s.map.axisY - bh - 18));
    const ry = clamp(fp4Peak.y - bh * 0.72, a.y + 8, Math.max(a.y + 8, s.map.axisY - bh - 18));

    // Separate horizontally when both peaks share similar concurrency X so both monsters & tags read cleanly.
    const minSep = mobile ? bw + 26 : bw + 34;
    if (Math.abs(kx - rx) < minSep) {
      const center = clamp(
        (kx + rx + bw) * 0.5,
        a.x + minSep * 0.5 + bw * 0.5 + 6,
        Math.max(a.x + minSep * 0.5 + bw * 0.5 + 6, a.x + a.w - minSep * 0.5 - bw * 0.5 - 6),
      );
      if (fp8Peak.x <= fp4Peak.x) {
        kx = clamp(
          center - minSep * 0.5 - bw * 0.5,
          a.x + 6,
          Math.max(a.x + 6, a.x + a.w - bw * 2 - 14),
        );
        rx = clamp(kx + minSep, kx + bw + 6, Math.max(kx + bw + 6, a.x + a.w - bw - 6));
      } else {
        rx = clamp(
          center - minSep * 0.5 - bw * 0.5,
          a.x + 6,
          Math.max(a.x + 6, a.x + a.w - bw * 2 - 14),
        );
        kx = clamp(rx + minSep, rx + bw + 6, Math.max(rx + bw + 6, a.x + a.w - bw - 6));
      }
    }

    const knight = document.createElement('i');
    knight.className = 'uac-fx-baron uac-act-baron uac-act-hellknight';
    knight.dataset.action = 'hell-knight-fp8';
    if (rx < kx) knight.dataset.flip = 'left';
    pos(knight, { x: kx, y: ky });

    const baron = document.createElement('i');
    baron.className = 'uac-fx-baron uac-act-baron';
    baron.dataset.action = 'baron-fp4';
    if (kx < rx) baron.dataset.flip = 'left';
    pos(baron, { x: rx, y: ry });

    const tagK = makeMonsterTag(
      s.map,
      kx + bw * 0.5,
      ky + bh + 9,
      L('HELL KNIGHT (FP8)', '地狱骑士 (FP8)'),
      'baron',
    );
    const tagB = makeMonsterTag(
      s.map,
      rx + bw * 0.5,
      ry + bh + 9,
      L('BARON OF HELL (FP4)', '地狱男爵 (FP4)'),
      'baron',
    );

    const fromCenter: XY = { x: rx + bw * 0.5, y: ry + bh * 0.48 };
    const toCenter: XY = { x: kx + bw * 0.5, y: ky + bh * 0.48 };
    const track = interpTrack([fromCenter, toCenter], 9);
    for (const delay of [0, 1450]) {
      after(s, delay, () => {
        if (!act.isConnected) return;
        const ball = document.createElement('i');
        ball.className = 'uac-baron-ball uac-precision-fireball';
        ball.style.setProperty('--uac-ball-scale', ballScale);
        act.append(ball);
        flyCourse(ball, track, mobile ? 15 : 19, mobile ? 14 : 18, 1020, true);
        after(s, 1120, () => ball.remove());
      });
    }

    const hw4 = shortHw(fp4Peak, s.map);
    const hw8 = shortHw(fp8Peak, s.map);
    const m4 = formatYMetric(fp4Peak.yVal, s.map, zh);
    const m8 = formatYMetric(fp8Peak.yVal, s.map, zh);
    const p4Tag = (fp4Peak.precision || 'FP4').toUpperCase();
    const p8Tag = (fp8Peak.precision || 'FP8').toUpperCase();
    const caption = L(
      `${p4Tag} BARON vs ${p8Tag} KNIGHT // ${hw4} ${m4} vs ${hw8} ${m8} (${ratio.toFixed(2)}×)`,
      `${p4Tag} 男爵对 ${p8Tag} 骑士 // ${hw4} ${m4} 对 ${hw8} ${m8}（${ratio.toFixed(2)}×）`,
    );
    const badge = makeBadge(
      s.map,
      (kx + rx + bw) * 0.5,
      Math.min(ky, ry) - 18,
      caption,
      'uac-badge-baron',
    );
    act.append(knight, tagK, baron, tagB, badge);
    layoutActBadges(s);
    upsertCard(
      s,
      'uac-precision-duel-card',
      'baron',
      L('HELL KNIGHT VS BARON // PRECISION RATIO', '地狱骑士对男爵 // 精度效能比'),
      caption,
    );
    if (playSound) announce(caption, 'baron');
  };

  const refreshStageMapOnly = (s: Stage): boolean => {
    if (dead || !s.svg.isConnected) return false;
    const r = s.svg.getBoundingClientRect();
    if (!r.width || r.width < 95) return false;
    const nextMap = sectorMap(s.svg);
    if (!nextMap) return false;
    s.origin = { x: r.x, y: r.y };
    s.map = nextMap;
    return true;
  };

  const whenPlotSettled = (s: Stage, cb: () => void, minDelay = 190) => {
    let prevSig = '';
    let fired = false;
    const rawDelays = [110, 220, 340, 480, 650, 860];
    const delays = rawDelays.filter(
      (ms, idx) => idx === rawDelays.length - 1 || (rawDelays[idx + 1] ?? ms) >= minDelay,
    );
    delays.forEach((ms, idx) => {
      after(s, ms, () => {
        if (fired || dead || !s.svg.isConnected) return;
        refreshStageMapOnly(s);
        const cur = dotSig(s.map);
        if (ms >= minDelay && cur && cur === prevSig) {
          fired = true;
          requestAnimationFrame(() => {
            if (!dead && s.svg.isConnected) cb();
          });
          return;
        }
        prevSig = cur;
        if (idx === delays.length - 1 && !fired) {
          fired = true;
          requestAnimationFrame(() => {
            if (!dead && s.svg.isConnected) cb();
          });
        }
      });
    });
  };

  // Depth Moment 1: Arch-Vile line-of-sight flame pillar on the visible run with the worst P99 latency.
  const triggerVileWorstP99 = (s: Stage, playSound = true): boolean => {
    if (s.map.dots.length === 0) return false;
    const a = s.map.area;
    const mobile = innerWidth < 660;
    let worstDot: SectorDot | null = null;
    let worstP99 = 0;
    let medVal = 0;
    let p99Kind = 'P99 TTFT';
    const preferE2e = /e2e|end-to-end|端到端/i.test(s.map.xAxisTitle);
    for (const d of s.map.dots) {
      const cand = preferE2e
        ? d.p99E2e > 0
          ? { val: d.p99E2e, med: d.medE2e, kind: 'P99 E2E' }
          : d.p99Ttft > 0
            ? { val: d.p99Ttft, med: d.medTtft, kind: 'P99 TTFT' }
            : null
        : d.p99Ttft > 0
          ? { val: d.p99Ttft, med: d.medTtft, kind: 'P99 TTFT' }
          : d.p99E2e > 0
            ? { val: d.p99E2e, med: d.medE2e, kind: 'P99 E2E' }
            : null;
      if (cand && cand.val > worstP99) {
        worstP99 = cand.val;
        medVal = cand.med;
        p99Kind = cand.kind;
        worstDot = d;
      }
    }
    if (!worstDot) {
      worstDot = [...s.map.dots].sort((u, v) => v.x - u.x)[0] || s.map.peak;
    }

    const vw = mobile ? 46 : 58;
    const vh = mobile ? 57 : 72;
    const fw = mobile ? 24 : 28;
    const fh = mobile ? 38 : 44;

    // Seat the casting Arch-vile on a visible series curve dot (or axis floor) separated from worstDot so his raised-arms beam spans cleanly across the plot.
    const minCasterSep = mobile ? 56 : 98;
    const curveSeats = s.map.dots
      .filter(
        (d) =>
          d.key !== worstDot?.key &&
          Math.abs(d.x - worstDot!.x) >= minCasterSep &&
          d.y >= a.y + vh * 0.7 &&
          d.y <= s.map.axisY + 2,
      )
      .sort(
        (u, v) =>
          Math.abs(Math.abs(u.x - worstDot!.x) - a.w * 0.42) -
          Math.abs(Math.abs(v.x - worstDot!.x) - a.w * 0.42),
      );
    const fallbackCasterX =
      worstDot.x > a.x + a.w * 0.5 ? a.x + Math.max(vw, a.w * 0.24) : a.x + a.w * 0.76;
    const casterAnchor: XY = curveSeats[0] || { x: fallbackCasterX, y: s.map.axisY };
    const vileBox = anchorActorToPoint(s.map, casterAnchor, vw, vh);
    const vx = vileBox.x;
    const vy = vileBox.y;
    const fx = clamp(worstDot.x - fw * 0.5, a.x + 6, Math.max(a.x + 6, a.x + a.w - fw - 6));
    const fy = clamp(worstDot.y - fh + 6, a.y + 6, Math.max(a.y + 6, s.map.axisY - fh - 2));

    const act = mountAct(s, s.layer, 'uac-plot-vile-p99', 'uac-act-vile-p99-wrap', 4500);
    const svg = makeActSvg(s.map);
    const handX = vx + vw * 0.5;
    const handY = vy + vh * 0.18;

    svg.append(
      makeSvgLine(handX, handY, worstDot.x, worstDot.y, 'uac-svg-vile-los-glow'),
      makeSvgLine(handX, handY, worstDot.x, worstDot.y, 'uac-svg-vile-los'),
    );
    act.append(svg);

    const vile = document.createElement('i');
    vile.className = 'uac-act-vile';
    vile.dataset.action = 'archvile-los';
    if (worstDot.x < handX) vile.dataset.flip = 'left';
    pos(vile, { x: vx, y: vy });

    const flame = document.createElement('i');
    flame.className = 'uac-vile-pillar';
    flame.dataset.action = 'vile-p99-pillar';
    pos(flame, { x: fx, y: fy });

    const tag = makeMonsterTag(s.map, vx + vw * 0.5, vy + vh + 8, L('ARCH-VILE', '大祭司'));
    const hwName = dispHw(worstDot, s.map);
    const concStr = worstDot.conc > 0 ? ` · ${fmtConc(worstDot.conc)}` : '';
    const metricNote =
      worstP99 > 0
        ? medVal > 0
          ? L(
              `${p99Kind} ${worstP99.toFixed(2)}s (${(worstP99 / medVal).toFixed(1)}× MED ${medVal.toFixed(2)}s)`,
              `${p99Kind} ${worstP99.toFixed(2)}秒（中位 ${medVal.toFixed(2)}秒 的 ${(worstP99 / medVal).toFixed(1)}×）`,
            )
          : L(`${p99Kind} ${worstP99.toFixed(2)}s`, `${p99Kind} ${worstP99.toFixed(2)}秒`)
        : formatYMetric(worstDot.yVal || worstDot.rate, s.map, isZh());
    const caption = L(
      `VILE P99 LOS // WORST ${hwName}${concStr} · ${metricNote}`,
      `祭司 P99 视线火柱 // 最差 ${hwName}${concStr} · ${metricNote}`,
    );
    const badgeAnchorX = worstDot.x >= handX ? vx + vw + 10 : vx - 10;
    const badgeAnchorY = vy + vh * 0.38;
    const badge = makeBadge(s.map, badgeAnchorX, badgeAnchorY, caption, 'uac-badge-vile');
    act.append(vile, flame, tag, badge);
    layoutActBadges(s);

    upsertCard(
      s,
      'uac-vile-p99-card',
      'archvile-cast',
      L('ARCH-VILE LOS // WORST P99 FLAME', '大祭司视线 // 最差 P99 火柱'),
      caption,
    );
    if (playSound) announce(caption, 'burst');
    return true;
  };

  // Depth Moment 2: Heavy Weapon Dude (Chaingunner) tracer burst along the steepest same-series segment per X-axis unit.
  const triggerChaingunSlope = (s: Stage, playSound = true): boolean => {
    if (s.map.dots.length < 2) return false;
    const a = s.map.area;
    const mobile = innerWidth < 660;
    const metricOf = (d: SectorDot) =>
      d.yVal > 0 ? d.yVal : s.map.costMetric && d.cost > 0 ? d.cost : Math.max(1, d.rate);

    // Group strictly by ONE series key (hw|precision) so endpoints are ALWAYS adjacent points of the same series in X order on the current X-axis.
    const bySeries = new Map<string, SectorDot[]>();
    for (const d of s.map.dots) {
      if (!d.hw) continue;
      const seriesKey = `${d.hw}|${d.precision || ''}`;
      const arr = bySeries.get(seriesKey) || [];
      arr.push(d);
      bySeries.set(seriesKey, arr);
    }

    let segA: SectorDot | null = null;
    let segB: SectorDot | null = null;
    let bestSlope = 0;
    let chosenSeriesKey = '';
    for (const [sKey, pts] of bySeries.entries()) {
      if (pts.length < 2) continue;
      const ordered = [...pts].sort((u, v) =>
        Math.abs(u.xVal - v.xVal) > 1e-9 ? u.xVal - v.xVal : u.x - v.x,
      );
      for (let i = 0; i < ordered.length - 1; i++) {
        const u = ordered[i]!;
        const v = ordered[i + 1]!;
        const dxPx = v.x - u.x;
        if (dxPx < 3) continue;
        const mu = metricOf(u);
        const mv = metricOf(v);
        if (mv >= mu || v.y <= u.y + 1) continue;
        const rawDx = v.xVal - u.xVal;
        if (rawDx <= 1e-6) continue;
        const slope = (mv - mu) / rawDx;
        if (slope < bestSlope) {
          bestSlope = slope;
          segA = u;
          segB = v;
          chosenSeriesKey = sKey;
        }
      }
    }

    // If no same-series downward segment exists on the current X-axis (e.g. End-to-End Latency where curves climb left-to-right),
    // pick the steepest same-series adjacent segment by absolute slope ("STEEPEST CLIMB"); NEVER mix two series.
    let slopeMode: 'down' | 'climb' = 'down';
    if (!segA || !segB) {
      let bestAbs = 0;
      for (const [sKey, pts] of bySeries.entries()) {
        if (pts.length < 2) continue;
        const ordered = [...pts].sort((u, v) =>
          Math.abs(u.xVal - v.xVal) > 1e-9 ? u.xVal - v.xVal : u.x - v.x,
        );
        for (let i = 0; i < ordered.length - 1; i++) {
          const u = ordered[i]!;
          const v = ordered[i + 1]!;
          if (Math.hypot(v.x - u.x, v.y - u.y) < 4) continue;
          const rawDx = v.xVal - u.xVal;
          if (rawDx <= 1e-6) continue;
          const mu = metricOf(u);
          const mv = metricOf(v);
          const slope = (mv - mu) / rawDx;
          if (Math.abs(slope) > bestAbs) {
            bestAbs = Math.abs(slope);
            bestSlope = slope;
            segA = u;
            segB = v;
            chosenSeriesKey = sKey;
            slopeMode = slope < 0 ? 'down' : 'climb';
          }
        }
      }
    }
    if (!segA || !segB) return false;

    const cw = mobile ? 44 : 56;
    const ch = mobile ? 48 : 62;
    const act = mountAct(s, s.layer, 'uac-plot-chaingun-slope', 'uac-act-chaingun-wrap', 4400);
    act.dataset.segKeyA = segA.key;
    act.dataset.segKeyB = segB.key;
    act.dataset.seriesKey = chosenSeriesKey;
    act.dataset.slopeMode = slopeMode;
    act.dataset.segCoords = `${Math.round(segA.x)},${Math.round(segA.y)},${Math.round(segB.x)},${Math.round(segB.y)}`;
    act.dataset.axisSig = `${s.map.xAxisTitle}|${s.map.yAxisTitle}`;
    const svg = makeActSvg(s.map);

    const cx = clamp(segA.x - cw * 0.5, a.x + 8, Math.max(a.x + 8, a.x + a.w - cw - 8));
    const cy = clamp(segA.y - ch * 0.85, a.y + 8, Math.max(a.y + 8, s.map.axisY - ch - 12));
    const muzzleX = segB.x >= segA.x ? cx + cw * 0.82 : cx + cw * 0.18;
    const muzzleY = cy + ch * 0.46;

    svg.append(
      makeSvgLine(segA.x, segA.y, segB.x, segB.y, 'uac-svg-chaingun-seg'),
      makeSvgLine(muzzleX, muzzleY, segB.x, segB.y, 'uac-svg-chaingun-stream'),
      makeSvgLine(
        muzzleX,
        muzzleY + 3,
        (segA.x + segB.x) * 0.5,
        (segA.y + segB.y) * 0.5,
        'uac-svg-chaingun-core',
      ),
    );
    act.append(svg);

    for (const t of [0.35, 0.7, 1]) {
      const spark = document.createElement('i');
      spark.className = 'uac-chaingun-spark';
      pos(spark, {
        x: segA.x + (segB.x - segA.x) * t - 6,
        y: segA.y + (segB.y - segA.y) * t - 6,
      });
      act.append(spark);
    }

    const gunner = document.createElement('i');
    gunner.className = 'uac-act-chaingunner';
    gunner.dataset.action = 'chaingunner-burst';
    if (segB.x < segA.x) gunner.dataset.flip = 'left';
    pos(gunner, { x: cx, y: cy });

    const tag = makeMonsterTag(s.map, cx + cw * 0.5, cy + ch + 8, L('CHAINGUNNER', '重机枪兵'));
    const valA = metricOf(segA);
    const valB = metricOf(segB);
    const absSlope = Math.abs(bestSlope);
    const slopeNum = formatYNumber(absSlope, s.map.costMetric);
    const slopeSign = bestSlope < 0 ? '−' : '+';
    const xUnit = xMetricUnit(s.map);
    const slopeStr = `${slopeSign}${slopeNum}/${xUnit}`;
    const hwName = dispHw(segA, s.map);
    const concPair =
      segA.conc > 0 && segB.conc > 0 ? ` · ${fmtConc(segA.conc)} → ${fmtConc(segB.conc)}` : '';
    const strA = formatYNumber(valA, s.map.costMetric);
    const strB = formatYMetric(valB, s.map, isZh());
    const leadEn = slopeMode === 'down' ? 'STEEPEST SLOPE' : 'STEEPEST CLIMB';
    const leadZh = slopeMode === 'down' ? '最陡下降斜率' : '最陡爬升斜率';
    const caption = L(
      `${leadEn} // ${hwName}${concPair} · ${strA} → ${strB} (${slopeStr})`,
      `${leadZh} // ${hwName}${concPair} · ${strA} → ${strB}（${slopeStr}）`,
    );
    const midX = (segA.x + segB.x) * 0.5;
    const midY = (segA.y + segB.y) * 0.5;
    const badge = makeBadge(s.map, midX, midY, caption, 'uac-badge-chaingun');
    act.append(gunner, tag, badge);
    layoutActBadges(s);

    upsertCard(
      s,
      'uac-chaingun-slope-card',
      'chaingunner',
      L('CHAINGUNNER // STEEPEST SLOPE TRACER', '重机枪兵 // 最陡下降斜率曳光弹'),
      caption,
    );
    showViewportMomentPlate(s, 'uac-act-chaingunner', caption, 4400);
    if (playSound) announce(caption, 'chaingun');
    return true;
  };

  // Depth Moment 3: "A SECRET IS REVEALED!" MegaArmor sector cache on the single lowest-cost visible run.
  const triggerSecretCost = (
    s: Stage,
    seedDot?: SectorDot | null,
    playSound = true,
    holdMs = 4500,
  ): boolean => {
    if (s.map.dots.length === 0) return false;
    const a = s.map.area;
    const mobile = innerWidth < 660;
    const cheapest = s.map.costs[0] || null;
    const bestCostDot =
      (seedDot && cheapest && dist(seedDot, cheapest) <= 10 ? cheapest : null) ||
      cheapest ||
      seedDot ||
      [...s.map.dots].sort((u, v) => (u.cost || Infinity) - (v.cost || Infinity))[0] ||
      s.map.bestDot;
    if (!bestCostDot) return false;
    s.secretsFound.add('cost-cache');

    const sw = mobile ? 48 : 58;
    const sh = mobile ? 40 : 46;
    const act = mountAct(s, s.layer, 'uac-plot-secret-cost', 'uac-act-secret-wrap', holdMs);
    act.dataset.coexist = 'true';
    const sx = clamp(
      bestCostDot.x - sw * 0.5,
      Math.ceil(a.x + 6),
      Math.max(Math.ceil(a.x + 6), Math.floor(a.x + a.w - sw - 6)),
    );
    const sy = clamp(
      bestCostDot.y - sh - 6,
      Math.ceil(a.y + 6),
      Math.max(Math.ceil(a.y + 6), Math.floor(Math.min(a.y + a.h - sh - 4, s.map.axisY - sh - 8))),
    );

    const ring = document.createElement('i');
    ring.className = 'uac-god-halo uac-secret-ring';
    pos(ring, { x: bestCostDot.x - 24, y: bestCostDot.y - 24 });

    const cache = document.createElement('i');
    cache.className = 'uac-act-secret-cache';
    cache.dataset.action = 'secret-megaarmor';
    const armourSprite = document.createElement('i');
    armourSprite.className = 'uac-act-secret-armour';
    armourSprite.dataset.action = 'megaarmor-pickup';
    cache.append(armourSprite);
    pos(cache, { x: sx, y: sy });

    const tag = makeMonsterTag(
      s.map,
      sx + sw * 0.5,
      sy + sh + 8,
      L('MEGAARMOR SECRET', '蓝甲隐藏点'),
      'baron',
    );
    const hwName = dispHw(bestCostDot, s.map);
    const concTag = bestCostDot.conc > 0 ? ` · ${fmtConc(bestCostDot.conc)}` : '';
    const row1 = L(
      `SECRET FOUND! // #1 LOW COST ${hwName}${concTag}`,
      `发现隐藏秘密! // 全场最低成本 ${hwName}${concTag}`,
    );
    const row2 =
      bestCostDot.costOutput > 0
        ? L(
            `$${formatHoverValue(bestCostDot.costOutput)} per M output tokens`,
            `每百万输出 token $${formatHoverValue(bestCostDot.costOutput)}`,
          )
        : bestCostDot.costTotal > 0
          ? L(
              `$${formatHoverValue(bestCostDot.costTotal)} per M total tokens`,
              `每百万总 token $${formatHoverValue(bestCostDot.costTotal)}`,
            )
          : bestCostDot.cost > 0
            ? L(
                `$${formatHoverValue(bestCostDot.cost)} per M tokens`,
                `每百万 token $${formatHoverValue(bestCostDot.cost)}`,
              )
            : L('LOWEST VISIBLE UNIT COST', '全场最低可见单位成本');
    const row3 =
      bestCostDot.totalTokPerDollar > 0
        ? L(
            `${formatTokPerDollar(bestCostDot.totalTokPerDollar)} total tokens per $`,
            `每美元 ${formatTokPerDollar(bestCostDot.totalTokPerDollar)} 总 token`,
          )
        : L(
            `${formatYMetric(bestCostDot.yVal || bestCostDot.rate, s.map, false)} active throughput`,
            `当前指标 ${formatYMetric(bestCostDot.yVal || bestCostDot.rate, s.map, true)}`,
          );
    const caption = `${row1}\n${row2}\n${row3}`;
    const cardSummary = `${row1} · ${row2} · ${row3}`;
    const badge = makeBadge(s.map, sx + sw * 0.5, sy + sh * 0.5, caption, 'uac-badge-secret');
    act.append(ring, cache, tag, badge);
    layoutActBadges(s);

    upsertCard(
      s,
      'uac-secret-cost-card',
      'megaarmor',
      L('SECRET FOUND // MEGAARMOR COST CACHE', '隐藏扇区揭示 // 蓝甲最低成本实测'),
      cardSummary,
    );
    showViewportMomentPlate(s, 'uac-act-secret-armour', cardSummary, holdMs);
    window.dispatchEvent(new CustomEvent('doom-secret'));
    if (playSound) announce(cardSummary, 'secret');
    return true;
  };

  // Depth Moment 4: Cyberdemon single-dot red aim laser telegraph at the Pareto knee before firing rocket salvo.
  const triggerCyberLaserSalvo = (s: Stage, playSound = true): boolean => {
    if (s.map.dots.length === 0) return false;
    const a = s.map.area;
    const mobile = innerWidth < 660;
    const knee = s.map.knee || s.map.bestDot;
    const target =
      s.map.runners.find((r) => dist(r, knee) >= 42) ||
      s.map.dots.find((d) => dist(d, knee) >= 42) ||
      s.map.tail ||
      knee;

    const bw = mobile ? 46 : 58;
    const bh = mobile ? 50 : 64;
    const cyberBox = anchorActorToPoint(s.map, knee, bw, bh);
    const muzzle: XY = {
      x: target.x >= cyberBox.x + bw * 0.5 ? cyberBox.x + bw * 0.82 : cyberBox.x + bw * 0.18,
      y: cyberBox.y + bh * 0.44,
    };

    const act = mountAct(s, s.layer, 'uac-plot-cyber-laser', 'uac-act-cyber-laser-wrap', 4500);
    const svg = makeActSvg(s.map);
    svg.append(
      makeSvgLine(muzzle.x, muzzle.y, target.x, target.y, 'uac-svg-cyber-laser-glow'),
      makeSvgLine(muzzle.x, muzzle.y, target.x, target.y, 'uac-svg-cyber-laser'),
    );
    act.append(svg);

    const laserDot = document.createElement('i');
    laserDot.className = 'uac-cyber-laser-dot';
    pos(laserDot, { x: target.x - 6, y: target.y - 6 });

    const cyber = document.createElement('i');
    cyber.className = 'uac-act-cyber-spotter';
    cyber.dataset.action = 'cyberdemon-spotter';
    if (target.x < cyberBox.x + bw * 0.5) cyber.dataset.flip = 'left';
    pos(cyber, { x: cyberBox.x, y: cyberBox.y });

    const rocket = document.createElement('i');
    rocket.className = 'uac-cyber-salvo-rocket';
    rocket.dataset.action = 'cyber-rocket';
    const dx = target.x - muzzle.x;
    const dy = target.y - muzzle.y;
    const ang = Math.round((Math.atan2(dy, dx) * 180) / Math.PI);
    rocket.style.setProperty('--uac-rot', `${ang}deg`);
    pos(rocket, { x: muzzle.x - 16, y: muzzle.y - 16 });

    // Hold single-dot laser telegraph at muzzle for 780 ms, then streak rocket along laser to target and hold impact sprite.
    after(s, reduce.matches ? 40 : 780, () => {
      if (!act.isConnected) return;
      if (!reduce.matches && !document.hidden) {
        rocket.animate(
          [
            {
              left: `${Math.round(muzzle.x - 16)}px`,
              top: `${Math.round(muzzle.y - 16)}px`,
              transform: `rotate(${ang}deg)`,
            },
            {
              left: `${Math.round(target.x - 16)}px`,
              top: `${Math.round(target.y - 16)}px`,
              transform: `rotate(${ang}deg)`,
            },
          ],
          { duration: 560, easing: 'cubic-bezier(0.22, 0.72, 0.35, 1)', fill: 'forwards' },
        );
      } else {
        pos(rocket, { x: target.x - 16, y: target.y - 16 });
      }
      after(s, reduce.matches ? 60 : 580, () => {
        if (!act.isConnected) return;
        rocket.dataset.phase = 'blast';
        rocket.getAnimations().forEach((an) => an.cancel());
        pos(rocket, { x: target.x - 20, y: target.y - 20 });
      });
    });

    const tag = makeMonsterTag(
      s.map,
      cyberBox.x + bw * 0.5,
      cyberBox.y + bh + 8,
      L('CYBERDEMON AIM', '巨魔激光锁敌'),
    );
    const kneeHw = dispHw(knee, s.map);
    const tgtHw = shortHw(target, s.map);
    const kneeStr = formatYMetric(knee.yVal || knee.rate, s.map, isZh());
    const caption = L(
      `CYBER LASER LOCK // KNEE ${kneeHw} (${kneeStr}) → ${tgtHw}`,
      `机械巨魔激光锁敌 // 帕累托拐点 ${kneeHw}（${kneeStr}）→ ${tgtHw}`,
    );
    const badge = makeBadge(
      s.map,
      (muzzle.x + target.x) * 0.5,
      Math.max(a.y + 16, Math.min(cyberBox.y, target.y) - 10),
      caption,
      'uac-badge-cyber-laser',
    );
    act.append(laserDot, cyber, rocket, tag, badge);
    layoutActBadges(s);

    upsertCard(
      s,
      'uac-cyber-laser-card',
      'cyber',
      L('CYBERDEMON // PARETO KNEE LASER TELEGRAPH', '机械巨魔 // 帕累托拐点激光预瞄'),
      caption,
    );
    if (playSound) announce(caption, 'rocket');
    return true;
  };

  // Depth Moment 5: "IDKFA" all-weapons arsenal rack when every legend series is enabled (or IDKFA typed).
  const triggerIdkfaArsenal = (s: Stage, playSound = true): boolean => {
    const a = s.map.area;
    const mobile = innerWidth < 660;
    const legend = readLegend(s);
    const hwSetSize = new Set(s.map.dots.map((d) => d.hw).filter(Boolean)).size;
    const totalSeries = legend.size > 0 ? legend.size : hwSetSize > 0 ? hwSetSize : 1;
    let armedSeries = 0;
    if (legend.size > 0) {
      for (const on of legend.values()) if (on) armedSeries++;
    } else {
      armedSeries = totalSeries;
    }
    s.secretsFound.add('idkfa');
    document.documentElement.dataset.uacArsenal = 'on';

    const rw = mobile ? 202 : 316;
    const rh = mobile ? 36 : 42;
    const rx = Math.round(
      clamp(a.x + (a.w - rw) * 0.5, a.x + 6, Math.max(a.x + 6, a.x + a.w - rw - 6)),
    );
    const ry = Math.round(clamp(a.y + 10, a.y + 6, Math.max(a.y + 6, s.map.axisY - rh - 34)));

    const act = mountAct(s, s.layer, 'uac-plot-idkfa-arsenal', 'uac-act-idkfa-wrap', 4500);
    const rack = document.createElement('div');
    rack.className = 'uac-act-idkfa-rack';
    rack.dataset.action = 'idkfa-arsenal';
    const weaponNames = ['chainsaw', 'shotgun', 'chaingun', 'rocket-launcher', 'bfg9000'] as const;
    weaponNames.forEach((wName, idx) => {
      const slot = document.createElement('i');
      slot.className = 'uac-idkfa-weapon';
      slot.dataset.weapon = String(idx);
      slot.dataset.action = `idkfa-${wName}`;
      rack.append(slot);
    });
    pos(rack, { x: rx, y: ry });

    const caption = L(
      `IDKFA FULL ARSENAL // ${armedSeries}/${totalSeries} SERIES ARMED · ${s.map.dots.length} RUNS`,
      `IDKFA 全武库解锁 // ${armedSeries}/${totalSeries} 系列齐装 · ${s.map.dots.length} 个实测`,
    );
    const badge = makeBadge(s.map, rx + rw * 0.5, ry + rh + 14, caption, 'uac-badge-idkfa');
    act.append(rack, badge);
    layoutActBadges(s);

    upsertCard(
      s,
      'uac-idkfa-card',
      'arsenal-pickups',
      L('IDKFA // VERY HAPPY AMMO & ALL SERIES', 'IDKFA // 全系列满弹武库'),
      caption,
    );
    if (playSound) announce(caption, 'powerup');
    return true;
  };

  // Depth Moment 6: "RIP AND TEAR" Berserk fist when a pinned run beats its immediate same-series concurrency neighbour by >2x.
  const findBerserkNeighbourPair = (
    s: Stage,
    seedDot?: SectorDot | null,
  ): { winner: SectorDot; neighbour: SectorDot; ratio: number } | null => {
    const scoreOf = (d: SectorDot) =>
      s.map.costMetric
        ? d.yVal > 0
          ? 1 / d.yVal
          : d.cost > 0
            ? 1 / d.cost
            : 0
        : d.yVal > 0
          ? d.yVal
          : d.rate;
    const byHw = new Map<string, SectorDot[]>();
    for (const d of s.map.dots) {
      const k = d.hw || 'series';
      const arr = byHw.get(k) || [];
      arr.push(d);
      byHw.set(k, arr);
    }

    const checkDot = (cand: SectorDot) => {
      const curve = [...(byHw.get(cand.hw || 'series') || [])].sort(
        (u, v) => (u.conc || u.x) - (v.conc || v.x),
      );
      const idx = curve.findIndex((d) => d.key === cand.key || dist(d, cand) < 3);
      if (idx === -1 || curve.length < 2) return null;
      const cs = scoreOf(cand);
      if (cs <= 0) return null;
      let bestNb: SectorDot | null = null;
      let bestRatio = 0;
      for (const nIdx of [idx - 1, idx + 1]) {
        const nb = curve[nIdx];
        if (!nb) continue;
        const ns = scoreOf(nb);
        if (ns <= 0) continue;
        const r = cs / ns;
        if (r > bestRatio) {
          bestRatio = r;
          bestNb = nb;
        }
      }
      return bestNb && bestRatio > 2 ? { winner: cand, neighbour: bestNb, ratio: bestRatio } : null;
    };

    if (seedDot) {
      return checkDot(seedDot);
    }

    let globalBest: { winner: SectorDot; neighbour: SectorDot; ratio: number } | null = null;
    for (const d of s.map.dots) {
      const hit = checkDot(d);
      if (hit && (!globalBest || hit.ratio > globalBest.ratio)) {
        globalBest = hit;
      }
    }
    return globalBest;
  };

  const triggerBerserkNeighbour2x = (
    s: Stage,
    seedDot?: SectorDot | null,
    playSound = true,
  ): boolean => {
    const pair =
      findBerserkNeighbourPair(s, seedDot) || (seedDot ? null : findBerserkNeighbourPair(s, null));
    if (!pair) return false;
    const { winner, neighbour, ratio } = pair;
    const a = s.map.area;
    const mobile = innerWidth < 660;
    const fw = mobile ? 96 : 124;
    const fh = mobile ? 50 : 64;

    const act = mountAct(s, s.layer, 'uac-plot-berserk-2x', 'uac-act-berserk-2x-wrap', 4400);
    const svg = makeActSvg(s.map);
    svg.append(
      makeSvgLine(neighbour.x, neighbour.y, winner.x, winner.y, 'uac-svg-berserk-2x-glow'),
      makeSvgLine(neighbour.x, neighbour.y, winner.x, winner.y, 'uac-svg-berserk-2x-arc'),
    );
    act.append(svg);

    const ring = document.createElement('i');
    ring.className = 'uac-berserk-ring';
    pos(ring, { x: winner.x - 21, y: winner.y - 21 });

    const fx = clamp(winner.x - fw * 0.5, a.x + 6, Math.max(a.x + 6, a.x + a.w - fw - 6));
    const fy = clamp(winner.y - fh - 6, a.y + 6, Math.max(a.y + 6, s.map.axisY - fh - 12));
    const fist = document.createElement('i');
    fist.className = 'uac-act-berserk-fist';
    fist.dataset.action = 'berserk-2x-fist';
    if (neighbour.x > winner.x) fist.dataset.flip = 'left';
    pos(fist, { x: fx, y: fy });

    const hwName = dispHw(winner, s.map);
    const winConc = winner.conc > 0 ? fmtConc(winner.conc) : '#1';
    const nbConc = neighbour.conc > 0 ? fmtConc(neighbour.conc) : '#2';
    const winStr = formatYMetric(winner.yVal || winner.rate, s.map, isZh());
    const nbStr = formatYNumber(neighbour.yVal || neighbour.rate, s.map.costMetric);
    const caption = L(
      `RIP AND TEAR! // ${hwName} ${winConc} BEATS ${nbConc} BY ${ratio.toFixed(2)}× (${winStr} vs ${nbStr})`,
      `狂暴撕裂! // ${hwName} ${winConc} 超相邻 ${nbConc} 达 ${ratio.toFixed(2)}×（${winStr} 对 ${nbStr}）`,
    );
    const badge = makeBadge(
      s.map,
      (winner.x + neighbour.x) * 0.5,
      Math.min(fy, neighbour.y) - 8,
      caption,
      'uac-badge-berserk-2x',
    );
    act.append(ring, fist, badge);
    layoutActBadges(s);

    upsertCard(
      s,
      'uac-berserk-2x-card',
      'berserk-fist',
      L('RIP AND TEAR // >2× NEIGHBOUR SURGE', '狂暴铁拳 // 邻点超二倍跃升'),
      caption,
    );
    if (playSound) announce(caption, 'punch');
    return true;
  };

  // Depth Moment 7: Classic DOOM intermission "FINISHED / KILLS ITEMS SECRET %" tally screen on export (strictly .no-export so exported files remain 100% character-free).
  const triggerIntermissionTally = (s: Stage, playSound = true, holdMs = 4600): boolean => {
    const a = s.map.area;
    const mobile = innerWidth < 660;
    const scopeEl = s.svg.closest('figure,[data-slot="card"],main') ?? document;
    const hudRack =
      scopeEl.querySelector('[data-uac-ammo="top-rack"],[data-uac-ammo="rack"]') ??
      document.querySelector('[data-uac-ammo="top-rack"],[data-uac-ammo="rack"]');
    let rackVis = 0;
    let rackTot = 0;
    if (hudRack) {
      for (const b of hudRack.querySelectorAll('b')) {
        const parts = (b.textContent || '').trim().split('/');
        if (parts.length === 2) {
          const vNum = Number(parts[0]?.trim());
          const tNum = Number(parts[1]?.trim());
          if (Number.isFinite(vNum) && Number.isFinite(tNum) && tNum >= 0) {
            rackVis += vNum;
            rackTot += tNum;
          }
        }
      }
    }
    const ammoVisSum =
      rackTot > 0 ? rackVis : Object.values(s.map.ammoVisible).reduce((acc, v) => acc + v, 0);
    const ammoTotSum =
      rackTot > 0 ? rackTot : Object.values(s.map.ammoTotal).reduce((acc, v) => acc + v, 0);
    const visRuns = ammoVisSum > 0 ? ammoVisSum : s.map.dots.length + s.map.bars.length;
    const totalRuns = Math.max(
      visRuns,
      ammoTotSum > 0 ? ammoTotSum : visRuns + s.map.hiddenDots.length,
      1,
    );
    const killsPct = Math.round((visRuns / totalRuns) * 100);

    const legend = readLegend(s);
    const hwCount = new Set(s.map.dots.map((d) => d.hw).filter(Boolean)).size;
    const visSeries =
      legend.size > 0 ? [...legend.values()].filter(Boolean).length : hwCount > 0 ? hwCount : 1;
    const totalSeries = Math.max(visSeries, legend.size > 0 ? legend.size : visSeries, 1);
    const itemsPct = Math.round((visSeries / totalSeries) * 100);

    const secCount = s.secretsFound.size;
    const secTotal = Math.max(4, secCount);
    const secPct = Math.round((secCount / secTotal) * 100);

    const cardW = mobile ? 202 : 244;
    const cardH = mobile ? 92 : 104;
    const cx = Math.round(
      clamp(a.x + (a.w - cardW) * 0.5, a.x + 6, Math.max(a.x + 6, a.x + a.w - cardW - 6)),
    );
    const cy = Math.round(clamp(a.y + 14, a.y + 6, Math.max(a.y + 6, s.map.axisY - cardH - 28)));

    const act = mountAct(
      s,
      s.layer,
      'uac-plot-intermission',
      'uac-act-intermission-wrap no-export',
      holdMs,
    );
    act.dataset.killsRatio = `${visRuns}/${totalRuns}`;
    act.dataset.secretsRatio = `${secCount}/${secTotal}`;
    const card = document.createElement('div');
    card.className = 'uac-act-intermission-card no-export';
    card.dataset.action = 'intermission-tally';

    const finSprite = document.createElement('i');
    finSprite.className = 'uac-intermission-finished';
    finSprite.dataset.action = 'intermission-finished';

    const grid = document.createElement('div');
    grid.className = 'uac-intermission-grid';

    const lblSprite = document.createElement('i');
    lblSprite.className = 'uac-intermission-labels';
    lblSprite.dataset.action = 'intermission-labels';

    const counts = document.createElement('div');
    counts.className = 'uac-intermission-counts';
    for (const txt of [
      `${visRuns}/${totalRuns} (${killsPct}%)`,
      `${visSeries}/${totalSeries} (${itemsPct}%)`,
      `${secCount}/${secTotal} (${secPct}%)`,
    ]) {
      const row = document.createElement('span');
      row.textContent = txt;
      counts.append(row);
    }

    grid.append(lblSprite, counts);
    card.append(finSprite, grid);
    pos(card, { x: cx, y: cy });

    const caption = L(
      `SECTOR FINISHED // KILLS ${visRuns}/${totalRuns} (${killsPct}%) · ITEMS ${visSeries}/${totalSeries} (${itemsPct}%) · SECRETS ${secCount}/${secTotal} (${secPct}%)`,
      `扇区结算 // 实测点 ${visRuns}/${totalRuns} (${killsPct}%) · 系列 ${visSeries}/${totalSeries} (${itemsPct}%) · 秘密 ${secCount}/${secTotal} (${secPct}%)`,
    );
    const badge = makeBadge(
      s.map,
      cx + cardW * 0.5,
      cy + cardH + 14,
      caption,
      'uac-badge-intermission',
    );
    act.append(card, badge);
    layoutActBadges(s);

    upsertCard(
      s,
      'uac-intermission-card',
      'intermission-finished',
      L('INTERMISSION // EXPORT TALLY', '过关统计 // 导出扇区结算'),
      caption,
    );
    if (playSound) announce(caption, 'card');
    return true;
  };

  // Depth Moment 8: UAC Keycard security bulkhead (Blue=FP4, Yellow=FP8, Red=BF16/FP16/INT8) on precision filters.
  const triggerKeycardDoor = (s: Stage, playSound = true): boolean => {
    const a = s.map.area;
    const mobile = innerWidth < 660;
    const precSet = new Set(
      s.map.dots.map((d) => (d.precision || '').toUpperCase().trim()).filter(Boolean),
    );
    if (precSet.size === 0) {
      const chips = document.querySelectorAll(
        '[data-testid="precision-multiselect"] [data-slot="select-chip"]',
      );
      chips.forEach((c) => {
        const t = (c.textContent || '').replaceAll('×', '').trim().toUpperCase();
        if (t) precSet.add(t);
      });
    }
    const activePrecs = precSet.size > 0 ? [...precSet] : ['FP4', 'FP8'];
    const cards: ('blue' | 'yellow' | 'red')[] = [];
    if (activePrecs.some((p) => /FP4|NVFP4|MXFP4/.test(p))) cards.push('blue');
    if (activePrecs.some((p) => /FP8|MXFP8/.test(p))) cards.push('yellow');
    if (activePrecs.some((p) => /BF16|FP16|INT8|INT4|FP32/.test(p))) cards.push('red');
    if (cards.length === 0) cards.push('yellow');

    const dw = mobile ? 92 : 112;
    const dh = mobile ? 46 : 54;
    const dx = Math.round(clamp(a.x + 12, a.x + 6, Math.max(a.x + 6, a.x + a.w - dw - 6)));
    const dy = Math.round(
      clamp(a.y + a.h * 0.28, a.y + 8, Math.max(a.y + 8, s.map.axisY - dh - 28)),
    );

    const act = mountAct(s, s.layer, 'uac-plot-keycard-door', 'uac-act-keycard-wrap', 4500);
    const door = document.createElement('div');
    door.className = 'uac-act-keycard-door';
    door.dataset.doorColor = cards[0]!;
    door.dataset.action = 'keycard-bulkhead';
    cards.slice(0, 3).forEach((color) => {
      const kc = document.createElement('i');
      kc.className = 'uac-keycard-sprite';
      kc.dataset.card = color;
      kc.dataset.action = `${color}-keycard`;
      door.append(kc);
    });
    pos(door, { x: dx, y: dy });

    const colorNamesEn = cards
      .map((c) =>
        c === 'blue' ? 'BLUE (FP4)' : c === 'yellow' ? 'YELLOW (FP8)' : 'RED (BF16/INT)',
      )
      .join(' + ');
    const colorNamesZh = cards
      .map((c) => (c === 'blue' ? '蓝卡(FP4)' : c === 'yellow' ? '黄卡(FP8)' : '红卡(BF16/INT)'))
      .join(' + ');
    const precLabel = activePrecs.slice(0, 4).join('/');
    const caption = L(
      `KEYCARD DOOR // ${colorNamesEn} · ${precLabel} (${s.map.dots.length} RUNS)`,
      `权限门禁 // ${colorNamesZh} · ${precLabel}（${s.map.dots.length} 个实测）`,
    );
    const badge = makeBadge(s.map, dx + dw + 12, dy + dh * 0.5, caption, 'uac-badge-keycard');
    act.append(door, badge);
    layoutActBadges(s);

    upsertCard(
      s,
      'uac-keycard-door-card',
      'keycards',
      L('KEYCARD BULKHEAD // PRECISION CLEARANCE', '权限门禁卡 // 数值精度通行证'),
      caption,
    );
    showViewportMomentPlate(s, 'uac-keycard-sprite', caption, 4500);
    if (playSound) announce(caption, 'door');
    return true;
  };

  // Depth Moment 9: Status-bar Doomguy mugshot HUD readout (tracks pointer left/right side of chart, grins on new leader, bloodied by worst visible P99).
  const triggerDoomguyHud = (s: Stage, playSound = true): boolean => {
    const a = s.map.area;
    const mobile = innerWidth < 660;
    const p99Info = worstVisibleP99Info(s.map);
    const boxW = mobile ? 50 : 62;
    const boxH = mobile ? 50 : 62;
    const portrait = s.actors[0]?.box;
    const bx = Math.round(
      clamp(
        portrait && portrait.w > 0 ? portrait.x - boxW - 10 : a.x + a.w - boxW - 14,
        a.x + 8,
        Math.max(a.x + 8, a.x + a.w - boxW - 8),
      ),
    );
    const by = Math.round(
      clamp(
        portrait && portrait.h > 0 ? portrait.y : a.y + 12,
        a.y + 8,
        Math.max(a.y + 8, s.map.axisY - boxH - 22),
      ),
    );

    const act = mountAct(s, s.layer, 'uac-plot-doomguy-hud', 'uac-act-doomguy-hud-wrap', 4500);
    const holder = document.createElement('div');
    holder.className = 'uac-act-doomguy-box';
    holder.dataset.action = 'doomguy-status-box';
    const mug = document.createElement('i');
    mug.className = 'uac-act-doomguy-mug';
    mug.dataset.action = 'doomguy-mugshot';
    holder.append(mug);
    pos(holder, { x: bx, y: by });
    act.append(holder);

    // Sync mugshot frame immediately with current pointer side, leader grin, and worst-P99 blood tier.
    face(s);

    const gaze = (s.actors[0]?.el.dataset.gaze || 'center').toUpperCase();
    const gazeZh = gaze === 'LEFT' ? '左视' : gaze === 'RIGHT' ? '右视' : '正视';
    const isGrin = performance.now() < s.grin;
    const leadHw = shortHw(s.map.bestDot, s.map);
    const worstTag = p99Info.dot
      ? `${shortHw(p99Info.dot, s.map)}${p99Info.dot.conc > 0 ? ` (${fmtConc(p99Info.dot.conc)})` : ''} `
      : '';
    const p99Note =
      p99Info.worst > 0
        ? L(
            `WORST ${p99Info.kind} ${worstTag}${p99Info.worst.toFixed(2)}s (BLOOD ${p99Info.tier}/4)`,
            `最差 ${p99Info.kind} ${worstTag}${p99Info.worst.toFixed(2)}s（血损 ${p99Info.tier}/4）`,
          )
        : L(`BLOOD TIER ${p99Info.tier}/4`, `血损等级 ${p99Info.tier}/4`);
    const grinNote = isGrin ? L(' · LEADER GRIN!', ' · 新王狞笑!') : '';
    const caption = L(
      `DOOMGUY STATUS // GAZE ${gaze}${grinNote} · #1 ${leadHw} · ${p99Note}`,
      `陆战队员状态栏 // ${gazeZh}${grinNote} · #1 ${leadHw} · ${p99Note}`,
    );
    const badge = makeBadge(s.map, bx + boxW * 0.5, by + boxH + 12, caption, 'uac-badge-doomguy');
    act.append(badge);
    layoutActBadges(s);

    upsertCard(
      s,
      'uac-doomguy-hud-card',
      'face-tiers',
      L('STATUS-BAR DOOMGUY // P99 DAMAGE & GAZE', '状态栏陆战队员 // P99 血损与视线'),
      caption,
    );
    if (playSound) announce(caption, 'card');
    return true;
  };

  // Deeper Moment: "Rip and tear" — pinning #1 leader makes Doomguy glory-kill the previous leader / runner-up, status face grins, plate gives exact lead margin.
  // Pick the least-crowded quadrant inside the plot (avoiding stock series callouts, resting cast, and plotted clusters).
  const freePlotAnchor = (s: Stage, extraBusy: Box[] = []): XY => {
    const a = s.map.area;
    const plotH = Math.max(48, s.map.axisY - a.y);
    const layerRect = s.layer.getBoundingClientRect();
    const obstacles: Box[] = [...extraBusy];
    for (const actor of s.actors) {
      if (actor.box.w > 0 && actor.box.h > 0) obstacles.push(actor.box);
    }
    for (const ll of s.svg.querySelectorAll<SVGGraphicsElement>(
      '.ll-bg, .line-label, g[class*="line-label"], [data-testid="known-issue-annotation"]',
    )) {
      const lr = ll.getBoundingClientRect();
      if (lr.width >= 4 && lr.height >= 4) {
        obstacles.push({
          x: lr.left - layerRect.left,
          y: lr.top - layerRect.top,
          w: lr.width,
          h: lr.height,
        });
      }
    }
    const cands: XY[] = [
      { x: a.x + a.w * 0.78, y: a.y + plotH * 0.16 },
      { x: a.x + a.w * 0.78, y: a.y + plotH * 0.36 },
      { x: a.x + a.w * 0.78, y: a.y + plotH * 0.5 },
      { x: a.x + a.w * 0.78, y: a.y + plotH * 0.68 },
      { x: a.x + a.w * 0.24, y: a.y + plotH * 0.16 },
      { x: a.x + a.w * 0.24, y: a.y + plotH * 0.48 },
    ];
    const probeW = innerWidth < 660 ? 216 : 260;
    const probeH = innerWidth < 660 ? 58 : 48;
    let best = cands[0]!;
    let bestPen = Infinity;
    for (const c of cands) {
      const box: Box = {
        x: clamp(c.x - probeW * 0.5, a.x + 6, Math.max(a.x + 6, a.x + a.w - probeW - 6)),
        y: clamp(c.y - probeH * 0.5, a.y + 6, Math.max(a.y + 6, s.map.axisY - probeH - 6)),
        w: probeW,
        h: probeH,
      };
      let pen = obstacles.reduce((acc, ob) => acc + overlapArea(box, ob) * 100, 0);
      for (const d of s.map.dots) {
        if (
          d.x >= box.x - 4 &&
          d.x <= box.x + box.w + 4 &&
          d.y >= box.y - 4 &&
          d.y <= box.y + box.h + 4
        ) {
          pen += 18;
        }
      }
      if (pen < bestPen) {
        bestPen = pen;
        best = { x: box.x + probeW * 0.5, y: box.y + probeH * 0.5 };
      }
    }
    return best;
  };

  // Deeper Moment: "Rip and tear" — leader glory-kills previous/runner-up leader with >=48px marine-glory on leader marker + fallen frame on previous leader's marker.
  const triggerRipAndTearGloryKill = (
    s: Stage,
    prevLeader?: SectorDot | null,
    playSound = true,
  ): boolean => {
    if (s.map.dots.length === 0) return false;
    const a = s.map.area;
    const mobile = innerWidth < 660;
    const metricOf = (d: SectorDot) =>
      d.yVal > 0 ? d.yVal : s.map.costMetric && d.cost > 0 ? d.cost : Math.max(1, d.rate);
    const ranked = [...s.map.dots].sort((u, v) =>
      s.map.costMetric ? metricOf(u) - metricOf(v) : metricOf(v) - metricOf(u),
    );
    const leaderDot = s.map.bestDot || ranked[0]!;
    const minSep = mobile ? 46 : 58;
    const runnerUp =
      (prevLeader && prevLeader.key !== leaderDot.key ? prevLeader : null) ||
      ranked.find(
        (d) => d.hw !== leaderDot.hw && d.key !== leaderDot.key && dist(d, leaderDot) >= minSep,
      ) ||
      ranked.find((d) => d.hw !== leaderDot.hw && d.key !== leaderDot.key) ||
      ranked.find((d) => d.key !== leaderDot.key && dist(d, leaderDot) >= minSep) ||
      ranked.find((d) => d.key !== leaderDot.key) ||
      leaderDot;

    s.grin = performance.now() + 3400;
    face(s);
    const hudFace = document.querySelector<HTMLElement>('.uac-status-face');
    if (hudFace) hudFace.dataset.grin = 'true';
    after(s, 3400, () => {
      if (hudFace) delete hudFace.dataset.grin;
      face(s);
    });
    window.dispatchEvent(new CustomEvent('doom-frag', { detail: 1 }));

    const mw = mobile ? 48 : 60;
    const mh = mobile ? 59 : 74;
    const vw = mobile ? 44 : 54;
    const vh = mobile ? 54 : 66;
    const sw = mobile ? 36 : 44;
    const sh = mobile ? 18 : 20;
    // Center the >=48px marine-glory directly on the #1 leader marker, and the fallen frame directly on the previous/runner-up marker.
    const lx = Math.round(
      clamp(leaderDot.x - mw * 0.5, a.x + 2, Math.max(a.x + 2, a.x + a.w - mw - 2)),
    );
    const ly = Math.round(
      clamp(leaderDot.y - mh * 0.5, a.y + 2, Math.max(a.y + 2, s.map.axisY - mh - 2)),
    );
    const vx = Math.round(
      clamp(
        runnerUp.key === leaderDot.key ? lx + mw + 14 : runnerUp.x - vw * 0.5,
        a.x + 2,
        Math.max(a.x + 2, a.x + a.w - vw - 2),
      ),
    );
    const vy = Math.round(
      clamp(
        runnerUp.key === leaderDot.key ? ly + 10 : runnerUp.y - vh * 0.5,
        a.y + 2,
        Math.max(a.y + 2, s.map.axisY - vh - 2),
      ),
    );

    const act = mountAct(s, s.layer, 'uac-plot-rip-tear', 'uac-act-rip-tear-wrap', 4400);
    act.dataset.leaderKey = leaderDot.key;
    act.dataset.victimKey = runnerUp.key;
    const svg = makeActSvg(s.map);
    svg.append(
      makeSvgLine(leaderDot.x, leaderDot.y, runnerUp.x, runnerUp.y, 'uac-svg-glory-slash'),
    );
    for (const [cx, cy] of [
      [leaderDot.x, leaderDot.y],
      [runnerUp.x, runnerUp.y],
    ] as const) {
      const c = document.createElementNS(svgNs, 'circle');
      c.setAttribute('cx', cx.toFixed(1));
      c.setAttribute('cy', cy.toFixed(1));
      c.setAttribute('r', '7');
      c.setAttribute('class', 'uac-svg-glory-ring');
      svg.append(c);
    }
    act.append(svg);

    const marine = document.createElement('i');
    marine.className = 'uac-act-glory-marine';
    marine.dataset.action = 'glory-kill-marine';
    if (vx < lx) marine.dataset.flip = 'left';
    pos(marine, { x: lx, y: ly });

    const victim = document.createElement('i');
    victim.className = 'uac-act-glory-victim';
    victim.dataset.action = 'glory-kill-victim';
    pos(victim, { x: vx, y: vy });

    const saw = document.createElement('i');
    saw.className = 'uac-act-glory-saw';
    saw.dataset.action = 'glory-kill-saw';
    pos(saw, {
      x: Math.round(
        clamp(
          (leaderDot.x + runnerUp.x - sw) * 0.5,
          a.x + 4,
          Math.max(a.x + 4, a.x + a.w - sw - 4),
        ),
      ),
      y: Math.round(
        clamp(
          (leaderDot.y + runnerUp.y - sh) * 0.5,
          a.y + 4,
          Math.max(a.y + 4, s.map.axisY - sh - 6),
        ),
      ),
    });

    const leadVal = metricOf(leaderDot);
    const vicVal = metricOf(runnerUp);
    const diff = Math.abs(leadVal - vicVal);
    const base = s.map.costMetric ? Math.max(leadVal, 1e-6) : Math.max(vicVal, 1e-6);
    const pctLead = ((diff / base) * 100).toFixed(1);
    const leadHw = shortHw(leaderDot, s.map);
    const vicHw = shortHw(runnerUp, s.map);
    const leadMetric = formatYMetric(leadVal, s.map, isZh());
    const vicStr = formatYNumber(vicVal, s.map.costMetric);
    const diffStr = formatYNumber(diff, s.map.costMetric);
    const caption = L(
      `RIP AND TEAR! // #1 ${leadHw} (${leadMetric}) GLORY-KILLS ${vicHw} (${vicStr}) · +${diffStr} (+${pctLead}%)`,
      `撕裂斩杀! // #1 ${leadHw}（${leadMetric}）斩杀 ${vicHw}（${vicStr}）· 领先 +${diffStr}（+${pctLead}%）`,
    );
    const freePt = freePlotAnchor(s, [
      { x: lx, y: ly, w: mw, h: mh },
      { x: vx, y: vy, w: vw, h: vh },
    ]);
    const badge = makeBadge(s.map, freePt.x, freePt.y, caption, 'uac-badge-rip-tear');
    badge.dataset.leaderX = String(Math.round(leaderDot.x));
    badge.dataset.leaderY = String(Math.round(leaderDot.y));
    act.append(victim, saw, marine, badge);
    layoutActBadges(s);

    upsertCard(
      s,
      'uac-rip-tear-card',
      'marine-glory',
      L('RIP AND TEAR // LEADER GLORY KILL', '撕裂斩杀 // 榜首荣耀处决'),
      caption,
    );
    if (playSound) announce(caption, 'sawful');
    return true;
  };

  // Deeper Moment: "Can it run DOOM?" — spinning M_DOOM emblem seated directly on the lowest-throughput visible run with real tok/s vs 35 Hz DOOM tic rate.
  const triggerCanItRunDoom = (s: Stage, seedDot?: SectorDot | null, playSound = true): boolean => {
    if (s.map.dots.length === 0) return false;
    const a = s.map.area;
    const mobile = innerWidth < 660;
    const dotsWithRate = s.map.dots.filter((d) => d.rate > 0);
    const sortedLow =
      dotsWithRate.length > 0
        ? [...dotsWithRate].sort((u, v) => u.rate - v.rate)
        : [...s.map.dots].sort((u, v) =>
            s.map.costMetric
              ? dotMetricVal(v) - dotMetricVal(u)
              : dotMetricVal(u) - dotMetricVal(v),
          );
    const lowDot = seedDot || sortedLow[0]!;
    const rateDef =
      lowDot.outputRate > 0 ? METRIC_REGISTRY.outputTputPerGpu : METRIC_REGISTRY.tpPerGpu;
    const hasRate = lowDot.outputRate > 0 || lowDot.totalRate > 0;
    const val =
      lowDot.outputRate > 0
        ? lowDot.outputRate
        : lowDot.totalRate > 0
          ? lowDot.totalRate
          : dotMetricVal(lowDot);
    const ticMult = val / 35;
    const ticMultStr = formatHoverValue(ticMult);

    const lw = mobile ? 56 : 68;
    const lh = mobile ? 28 : 34;
    // Seat M_DOOM perched directly above lowDot inside the plot clip (clear of x-axis ticks and exposing lowDot's ring).
    const lx = Math.round(
      clamp(lowDot.x - lw * 0.5, a.x + 2, Math.max(a.x + 2, a.x + a.w - lw - 2)),
    );
    const ly = Math.round(
      clamp(lowDot.y - lh - 6, a.y + 4, Math.max(a.y + 4, s.map.axisY - lh - 6)),
    );

    const act = mountAct(s, s.layer, 'uac-plot-can-run-doom', 'uac-act-can-run-wrap', 4400);
    act.dataset.targetKey = lowDot.key;
    const svg = makeActSvg(s.map);
    const ring = document.createElementNS(svgNs, 'circle');
    ring.setAttribute('cx', lowDot.x.toFixed(1));
    ring.setAttribute('cy', lowDot.y.toFixed(1));
    ring.setAttribute('r', '5.5');
    ring.setAttribute('class', 'uac-svg-can-run-ring');
    svg.append(
      ring,
      makeSvgLine(lx + lw * 0.5, ly + lh, lowDot.x, lowDot.y, 'uac-svg-secret-arrow'),
    );
    act.append(svg);

    const logo = document.createElement('i');
    logo.className = 'uac-act-can-run-logo';
    logo.dataset.action = 'can-run-doom-logo';
    pos(logo, { x: lx, y: ly });

    const hwName = dispHw(lowDot, s.map);
    const concTag = lowDot.conc > 0 ? ` · ${fmtConc(lowDot.conc)}` : '';
    const valFormatted = formatHoverValue(val);
    const metricEn = hasRate
      ? `${rateDef.title} ${valFormatted} ${axisLabelUnit(rateDef.label)}`
      : formatYMetric(val, s.map, false);
    const metricZh = hasRate
      ? `${rateDef.titleZh} ${valFormatted} ${axisLabelUnit(rateDef.labelZh)}`
      : formatYMetric(val, s.map, true);
    const caption = L(
      `CAN IT RUN DOOM? YES! // ${hwName}${concTag} · ${metricEn} (${ticMultStr}× 35 Hz)`,
      `能跑 DOOM 吗？能！ // ${hwName}${concTag} · ${metricZh}（${ticMultStr}× 35 Hz）`,
    );
    const freePt = freePlotAnchor(s, [{ x: lx, y: ly, w: lw, h: lh }]);
    const badge = makeBadge(s.map, freePt.x, freePt.y, caption, 'uac-badge-can-run-doom');
    badge.dataset.leaderX = String(Math.round(lowDot.x));
    badge.dataset.leaderY = String(Math.round(lowDot.y));
    act.append(logo, badge);
    layoutActBadges(s);

    s.secretsFound.add('can-run-doom');
    upsertCard(
      s,
      'uac-can-run-doom-card',
      'm-doom',
      L('CAN IT RUN DOOM? // LOWEST VISIBLE RUN', '能跑 DOOM 吗？ // 最低吞吐实测点'),
      caption,
    );
    if (playSound) announce(caption, 'powerup');
    return true;
  };

  // Deeper Moment: BFG 9000 on Reset Zoom — green plasma orb crosses the plot, 40-ray style tracers lock onto every visible series' last point, plate counts points restored.
  const triggerBfgResetZoom = (s: Stage, beforeZoomRuns = 0, playSound = true): boolean => {
    if (s.map.dots.length === 0) return false;
    const a = s.map.area;
    const mobile = innerWidth < 660;
    const bySeries = new Map<string, SectorDot>();
    for (const d of s.map.dots) {
      const k = `${d.hw}|${d.precision || ''}`;
      const prev = bySeries.get(k);
      if (!prev || d.x > prev.x || (d.x === prev.x && d.xVal > prev.xVal)) {
        bySeries.set(k, d);
      }
    }
    const lastPts = [...bySeries.values()].sort((u, v) => u.y - v.y);
    // Inclusion rule matching stock zoom domain: every visible point whose center falls inside plotBounds(svg) clip-rect (area.x..area.x+area.w, area.y..area.y+area.h).
    const afterRuns = s.map.dots.length;
    const restoredDelta =
      beforeZoomRuns > 0 && afterRuns > beforeZoomRuns ? afterRuns - beforeZoomRuns : afterRuns;

    const gw = mobile ? 48 : 61;
    const gh = mobile ? 28 : 36;
    const ow = mobile ? 48 : 64;
    const oh = mobile ? 42 : 56;
    const gx = Math.round(a.x + 10);
    const gy = Math.round(
      clamp(
        a.y + a.h * (mobile ? 0.62 : 0.46) - gh * 0.5,
        a.y + 10,
        Math.max(a.y + 10, s.map.axisY - gh - 16),
      ),
    );
    const orbMidX = Math.round(a.x + a.w * 0.46);
    const orbMidY = Math.round(gy + gh * 0.5);

    const bfgHoldMs = mobile ? 6200 : 4400;
    const act = mountAct(s, s.layer, 'uac-plot-bfg-zoom', 'uac-act-bfg-zoom-wrap', bfgHoldMs);
    act.dataset.inclusionRule = 'center-in-plotBounds-clip-rect';
    act.dataset.beforeZoomCount = String(beforeZoomRuns);
    act.dataset.restoredCount = String(afterRuns);
    act.dataset.seriesEndpoints = String(lastPts.length);
    act.dataset.corridorBoxes = JSON.stringify([
      {
        x: Math.round(a.x),
        y: Math.round(orbMidY - oh * 0.5 - 6),
        w: Math.round(a.w),
        h: Math.round(oh + 12),
      },
    ]);
    const svg = makeActSvg(s.map);
    svg.append(makeSvgLine(gx + gw, gy + gh * 0.5, a.x + a.w - 14, orbMidY, 'uac-svg-bfg-core'));
    for (const ep of lastPts) {
      svg.append(makeSvgLine(orbMidX, orbMidY, ep.x, ep.y, 'uac-svg-bfg-ray'));
    }
    act.append(svg);

    const gun = document.createElement('i');
    gun.className = 'uac-act-bfg-gun';
    gun.dataset.action = 'bfg-zoom-gun';
    pos(gun, { x: gx, y: gy });

    const orb = document.createElement('i');
    orb.className = 'uac-act-bfg-orb';
    orb.dataset.action = 'bfg-zoom-orb';
    const orbStart: XY = { x: gx + gw + 8, y: orbMidY };
    const orbEnd: XY = { x: Math.max(orbStart.x + 24, a.x + a.w - ow - 12), y: orbMidY };
    pos(orb, { x: orbMidX - ow * 0.5, y: orbMidY - oh * 0.5 });

    const caption = L(
      `BFG 9000 CLEAR! // ${afterRuns} POINTS RESTORED (+${restoredDelta}) · TRACERS HIT ${lastPts.length} SERIES ENDPOINTS`,
      `BFG 9000 清场! // 恢复 ${afterRuns} 个实测点（+${restoredDelta}）· 射线命中 ${lastPts.length} 条系列末点`,
    );
    const badge = makeBadge(s.map, orbMidX, a.y + 14, caption, 'uac-badge-bfg-zoom');
    act.append(gun, orb, badge);
    layoutActBadges(s);
    flyCourse(
      orb,
      interpTrack([orbStart, { x: orbMidX, y: orbMidY }, orbEnd], 6),
      ow * 0.5,
      oh * 0.5,
      1650,
    );

    upsertCard(
      s,
      'uac-bfg-zoom-card',
      'bfg-pickup',
      L('BFG 9000 // ZOOM RESET TRACER SWEEP', 'BFG 9000 // 重置缩放全系列射线清场'),
      caption,
    );
    if (playSound) announce(caption, 'rxplod');
    return true;
  };

  // Deeper Moment: Invulnerability Sphere on High Contrast — classic DOOM COLORMAP 32 negative demon face strictly on the sprite only.
  const triggerInvulnHighContrast = (s: Stage, playSound = true): boolean => {
    if (s.map.dots.length === 0) return false;
    const a = s.map.area;
    const mobile = innerWidth < 660;
    const hcSwitch = document.querySelector<HTMLElement>(
      '#scatter-high-contrast,[data-testid="scatter-high-contrast"],#gpu-high-contrast',
    );
    const hcOn = Boolean(
      hcSwitch?.matches('[data-state="checked"],[aria-checked="true"]') ||
      hcSwitch?.getAttribute('aria-pressed') === 'true',
    );
    const peakDot = s.map.bestDot || s.map.dots[0]!;
    const sw = mobile ? 42 : 50;
    const sx = Math.round(
      clamp(
        peakDot.x > a.x + a.w * 0.65 ? peakDot.x - sw - 12 : peakDot.x + 12,
        a.x + 8,
        Math.max(a.x + 8, a.x + a.w - sw - 8),
      ),
    );
    const sy = Math.round(
      clamp(peakDot.y - sw * 0.5, a.y + 8, Math.max(a.y + 8, s.map.axisY - sw - 16)),
    );

    const act = mountAct(s, s.layer, 'uac-plot-invuln-hc', 'uac-act-invuln-wrap', 4400);
    act.dataset.highContrast = hcOn ? 'on' : 'standby';
    const sphere = document.createElement('i');
    sphere.className = 'uac-act-invuln-sphere';
    sphere.dataset.action = 'invuln-sphere';
    pos(sphere, { x: sx, y: sy });

    const seriesCount = new Set(s.map.dots.map((d) => `${d.hw}|${d.precision || ''}`)).size;
    const peakVal = peakDot.yVal > 0 ? peakDot.yVal : peakDot.rate;
    const peakStr = formatYMetric(peakVal, s.map, isZh());
    const peakHw = shortHw(peakDot, s.map);
    const peakConc = peakDot.conc > 0 ? ` · ${fmtConc(peakDot.conc)}` : '';
    const caption = L(
      `INVULNERABILITY! // #1 ${peakHw}${peakConc} · ${peakStr} · HIGH CONTRAST ${hcOn ? 'ON' : 'READY'} · ${seriesCount} SERIES`,
      `无敌神球! // #1 ${peakHw}${peakConc} · ${peakStr} · 高对比度${hcOn ? '已开启' : '就绪'} · ${seriesCount} 条系列`,
    );
    const tag = makeMonsterTag(s.map, sx + sw * 0.5, sy + sw + 8, L('INVULN', '无敌球'));
    const freePt = freePlotAnchor(s, [{ x: sx, y: sy, w: sw, h: sw + 18 }]);
    const badge = makeBadge(s.map, freePt.x, freePt.y, caption, 'uac-badge-invuln-hc');
    badge.dataset.leaderX = String(Math.round(sx + sw * 0.5));
    badge.dataset.leaderY = String(Math.round(sy + sw * 0.5));
    act.append(sphere, tag, badge);
    layoutActBadges(s);

    s.secretsFound.add('invuln-hc');
    upsertCard(
      s,
      'uac-invuln-hc-card',
      'invuln-sphere',
      L('INVULNERABILITY SPHERE // SPRITE-ONLY GOD MAP', '无敌神球 // 仅精灵反色护盾'),
      caption,
    );
    showViewportMomentPlate(s, 'uac-act-invuln-sphere', caption, 4400);
    if (playSound) announce(caption, 'powerup');
    return true;
  };

  // Deeper Moment: Toxic Barrel Chain — pinning a point next to a barrel sprite detonates neighbours along the SAME series, counting points in the chain.
  const triggerBarrelSeriesChain = (
    s: Stage,
    seedDot?: SectorDot | null,
    playSound = true,
  ): boolean => {
    if (s.map.dots.length === 0) return false;
    const a = s.map.area;
    const mobile = innerWidth < 660;
    const bySeries = new Map<string, SectorDot[]>();
    for (const d of s.map.dots) {
      if (!d.hw) continue;
      const k = `${d.hw}|${d.precision || ''}`;
      const arr = bySeries.get(k) || [];
      arr.push(d);
      bySeries.set(k, arr);
    }

    let chosenKey = '';
    if (seedDot?.hw) {
      const k = `${seedDot.hw}|${seedDot.precision || ''}`;
      if ((bySeries.get(k)?.length || 0) >= 1) chosenKey = k;
    }
    if (!chosenKey) {
      const propBarrel = s.layer.querySelector<HTMLElement>(
        ':scope > .uac-barrel-prop[data-series-key]',
      );
      const propSeries = propBarrel?.dataset.seriesKey || '';
      if (propSeries && (bySeries.get(propSeries)?.length || 0) >= 2) {
        chosenKey = propSeries;
      }
    }
    if (!chosenKey) {
      let bestLen = 0;
      for (const [k, pts] of bySeries.entries()) {
        if (pts.length > bestLen) {
          bestLen = pts.length;
          chosenKey = k;
        }
      }
    }
    const rawSeries = bySeries.get(chosenKey) || s.map.dots.slice(0, 4);
    const chainPts = [...rawSeries].sort((u, v) =>
      Math.abs(u.xVal - v.xVal) > 1e-9 ? u.xVal - v.xVal : u.x - v.x,
    );
    if (chainPts.length === 0) return false;

    const bw = mobile ? 30 : 38;
    const bh = mobile ? 34 : 42;
    const act = mountAct(s, s.layer, 'uac-plot-barrel-chain', 'uac-act-barrel-chain-wrap', 4400);
    act.dataset.seriesKey = chosenKey;
    act.dataset.chainCount = String(chainPts.length);
    const svg = makeActSvg(s.map);
    for (let i = 0; i < chainPts.length - 1; i++) {
      svg.append(
        makeSvgLine(
          chainPts[i]!.x,
          chainPts[i]!.y,
          chainPts[i + 1]!.x,
          chainPts[i + 1]!.y,
          'uac-svg-barrel-chain-arc',
        ),
      );
    }
    act.append(svg);

    chainPts.forEach((pt, idx) => {
      const blast = document.createElement('i');
      blast.className = 'uac-act-barrel-chain-blast';
      blast.dataset.action = idx === 0 ? 'barrel-series-blast' : `barrel-series-hop-${idx}`;
      blast.style.animationDelay = `${idx * 70}ms`;
      pos(blast, {
        x: clamp(pt.x - bw * 0.5, a.x + 4, Math.max(a.x + 4, a.x + a.w - bw - 4)),
        y: clamp(pt.y - bh * 0.65, a.y + 4, Math.max(a.y + 4, s.map.axisY - bh - 8)),
      });
      act.append(blast);
    });

    const firstPt = chainPts[0]!;
    const lastPt = chainPts.at(-1)!;
    const firstStr = formatYNumber(dotChainVal(firstPt), s.map.costMetric);
    const lastStr = formatYMetric(dotChainVal(lastPt), s.map, isZh());
    const concSpan =
      firstPt.conc > 0 && lastPt.conc > 0 && firstPt.conc !== lastPt.conc
        ? `${fmtConc(firstPt.conc)} → ${fmtConc(lastPt.conc)} · `
        : '';
    const hwName = dispHw(firstPt, s.map);
    const caption = L(
      `BARREL CHAIN! // ${hwName} · ${chainPts.length} POINTS IN SERIES (${concSpan}${firstStr} → ${lastStr})`,
      `毒桶连环爆! // ${hwName} · 同系列引爆 ${chainPts.length} 点（${concSpan}${firstStr} → ${lastStr}）`,
    );
    const midPt = chainPts[Math.floor(chainPts.length * 0.5)]!;
    const badge = makeBadge(s.map, midPt.x, midPt.y - bh - 12, caption, 'uac-badge-barrel-chain');
    act.append(badge);
    layoutActBadges(s);

    window.dispatchEvent(new CustomEvent('doom-frag', { detail: chainPts.length }));
    upsertCard(
      s,
      'uac-barrel-chain-card',
      'barrel-exp',
      L('TOXIC BARREL CHAIN // SAME-SERIES DETONATION', '毒桶连环爆 // 同系列邻点顺爆'),
      caption,
    );
    if (playSound) announce(caption, 'barrel');
    return true;
  };

  // Deeper Moment: "IDCLIP" typed lets the Lost Soul phase one-at-a-time through a clean corridor of live series labels while keeping stock labels readable.
  const triggerIdclipPhase = (s: Stage, playSound = true): boolean => {
    if (s.map.dots.length === 0) return false;
    const a = s.map.area;
    const mobile = innerWidth < 660;
    const svgRect = s.svg.getBoundingClientRect();
    type LabelBox = Box & { text: string };
    const rawLabels: LabelBox[] = [];
    const candidates = s.svg.querySelectorAll<SVGGraphicsElement>(
      'g[class*="line-label"], .line-label',
    );
    const sourceNodes =
      candidates.length > 0
        ? candidates
        : s.svg.querySelectorAll<SVGGraphicsElement>('.ll-bg, [data-testid*="line-label"]');
    for (const node of sourceNodes) {
      const bg = node.querySelector<SVGGraphicsElement>('.ll-bg') || node;
      const r = bg.getBoundingClientRect();
      if (r.width < 8 || r.height < 6) continue;
      const lx = r.left - svgRect.left;
      const ly = r.top - svgRect.top;
      if (
        lx < a.x - 4 ||
        lx + r.width > a.x + a.w + 8 ||
        ly < a.y - 4 ||
        ly + r.height > s.map.axisY
      )
        continue;
      const txt = (node.textContent || '').trim().replaceAll(/\s+/g, ' ');
      if (rawLabels.some((b) => Math.hypot(b.x - lx, b.y - ly) < 22)) continue;
      rawLabels.push({ x: lx, y: ly, w: r.width, h: r.height, text: txt });
    }
    if (rawLabels.length === 0) {
      const byHw = new Map<string, SectorDot>();
      for (const d of s.map.dots) {
        if (!byHw.has(d.hw) || d.x > byHw.get(d.hw)!.x) byHw.set(d.hw, d);
      }
      for (const ep of [...byHw.values()].slice(0, 5)) {
        rawLabels.push({
          x: ep.x - 18,
          y: ep.y - 10,
          w: 36,
          h: 20,
          text: shortHw(ep, s.map),
        });
      }
    }
    rawLabels.sort((u, v) => u.x - v.x || u.y - v.y);
    // Select a clean flight corridor of at most 5 well-spaced labels so the Lost Soul is always the unmistakable focal sprite.
    const maxPass = Math.min(mobile ? 4 : 5, rawLabels.length);
    const passedBoxes: LabelBox[] = [];
    if (rawLabels.length <= maxPass) {
      passedBoxes.push(...rawLabels);
    } else {
      for (let i = 0; i < maxPass; i++) {
        const idx = Math.round((i * (rawLabels.length - 1)) / Math.max(1, maxPass - 1));
        const pick = rawLabels[idx]!;
        if (!passedBoxes.includes(pick)) passedBoxes.push(pick);
      }
    }

    const sw = mobile ? 44 : 52;
    const sh = mobile ? 46 : 55;
    const clampSoulCenter = (pt: XY): XY => ({
      x: clamp(pt.x, a.x + sw * 0.5 + 4, Math.max(a.x + sw * 0.5 + 4, a.x + a.w - sw * 0.5 - 4)),
      y: clamp(pt.y, a.y + sh * 0.5 + 4, Math.max(a.y + sh * 0.5 + 4, s.map.axisY - sh * 0.5 - 4)),
    });
    const waypoints = passedBoxes.map((lb) =>
      clampSoulCenter({ x: lb.x + lb.w * 0.5, y: lb.y + lb.h * 0.5 }),
    );
    const finalPt = waypoints.at(-1) || clampSoulCenter({ x: a.x + a.w * 0.5, y: a.y + a.h * 0.4 });
    const finalSoulBox: Box = {
      x: Math.round(finalPt.x - sw * 0.5),
      y: Math.round(finalPt.y - sh * 0.5),
      w: sw,
      h: sh,
    };

    const act = mountAct(s, s.layer, 'uac-plot-idclip', 'uac-act-idclip-wrap', 4400);
    act.dataset.phasedCount = String(passedBoxes.length);
    act.dataset.totalLabels = String(rawLabels.length);
    act.dataset.phasedLabels = JSON.stringify(passedBoxes.map((b) => b.text).filter(Boolean));
    act.dataset.corridorBoxes = JSON.stringify([finalSoulBox]);

    const svg = makeActSvg(s.map);
    if (waypoints.length >= 2) {
      svg.append(makeSvgPolyline(waypoints, 'uac-svg-idclip-path'));
    }
    // Single active phase outline rect — highlights ONLY the one label currently being passed, with fill:none so stock labels stay readable.
    const activeRect = document.createElementNS(svgNs, 'rect');
    activeRect.setAttribute('class', 'uac-svg-idclip-box');
    const setPhaseBox = (lb: LabelBox) => {
      activeRect.setAttribute('x', (lb.x - 2).toFixed(1));
      activeRect.setAttribute('y', (lb.y - 2).toFixed(1));
      activeRect.setAttribute('width', (lb.w + 4).toFixed(1));
      activeRect.setAttribute('height', (lb.h + 4).toFixed(1));
    };
    if (passedBoxes[0]) {
      setPhaseBox(passedBoxes[0]);
      svg.append(activeRect);
    }
    act.append(svg);

    const soul = document.createElement('i');
    soul.className = 'uac-act-idclip-soul';
    soul.dataset.action = 'idclip-soul-anchor';
    pos(soul, { x: finalSoulBox.x, y: finalSoulBox.y });
    act.append(soul);

    if (waypoints.length >= 2) {
      const flightMs = 1260;
      flyCourse(soul, interpTrack(waypoints, 5), sw * 0.5, sh * 0.5, flightMs);
      passedBoxes.forEach((lb, idx) => {
        if (idx === 0) return;
        const stepDelay = Math.round((idx / Math.max(1, passedBoxes.length - 1)) * flightMs);
        after(s, stepDelay, () => {
          if (act.isConnected) setPhaseBox(lb);
        });
      });
    }

    const peakDot = s.map.bestDot || s.map.dots[0]!;
    const peakVal = peakDot.yVal > 0 ? peakDot.yVal : peakDot.rate;
    const peakStr = formatYMetric(peakVal, s.map, isZh());
    const peakHw = shortHw(peakDot, s.map);
    const idclipConc = peakDot.conc > 0 ? ` · ${fmtConc(peakDot.conc)}` : '';
    const caption = L(
      `IDCLIP NO-CLIPPING! // #1 ${peakHw}${idclipConc} · ${peakStr} · LOST SOUL PHASED THROUGH ${passedBoxes.length} LABELS`,
      `IDCLIP 穿墙开启! // #1 ${peakHw}${idclipConc} · ${peakStr} · 迷失之魂穿透 ${passedBoxes.length} 个标签`,
    );
    const freePt = freePlotAnchor(s, [finalSoulBox]);
    const badge = makeBadge(s.map, freePt.x, freePt.y, caption, 'uac-badge-idclip');
    badge.dataset.leaderX = String(Math.round(finalPt.x));
    badge.dataset.leaderY = String(Math.round(finalPt.y));
    act.append(badge);
    layoutActBadges(s);

    s.secretsFound.add('idclip');
    upsertCard(
      s,
      'uac-idclip-card',
      'lost-soul',
      L('IDCLIP // LOST SOUL LABEL PHASE', 'IDCLIP // 迷失之魂穿标飞行'),
      caption,
    );
    if (playSound) announce(caption, 'teleport');
    return true;
  };

  // Deeper Moment: E1M1 Hangar riff on the very first pin after the visitor switches music on.
  const triggerE1M1FirstPin = (s: Stage, seedDot?: SectorDot | null, playSound = true): boolean => {
    if (s.map.dots.length === 0) return false;
    const a = s.map.area;
    const mobile = innerWidth < 660;
    const target = seedDot || s.map.bestDot || s.map.dots[0]!;
    const lw = mobile ? 54 : 66;
    const lh = mobile ? 26 : 32;
    const lx = Math.round(
      clamp(target.x - lw * 0.5, a.x + 4, Math.max(a.x + 4, a.x + a.w - lw - 4)),
    );
    const ly = Math.round(
      clamp(target.y - lh * 0.5, a.y + 4, Math.max(a.y + 4, s.map.axisY - lh - 6)),
    );

    const act = mountAct(s, s.layer, 'uac-plot-e1m1-pin', 'uac-act-e1m1-pin-wrap', 4400);
    act.dataset.targetKey = target.key;
    const logo = document.createElement('i');
    logo.className = 'uac-act-e1m1-logo';
    logo.dataset.action = 'e1m1-logo';
    pos(logo, { x: lx, y: ly });

    const val = target.yVal > 0 ? target.yVal : Math.max(1, target.rate);
    const metricStr = formatYMetric(val, s.map, isZh());
    const hwName = dispHw(target, s.map);
    const concTag = target.conc > 0 ? ` · ${fmtConc(target.conc)}` : '';
    const caption = L(
      `E1M1: AT DOOM'S GATE // ${hwName}${concTag} · ${metricStr} · FIRST PIN RIFF`,
      `E1M1: 毁灭之门 // ${hwName}${concTag} · ${metricStr} · 首钉主旋律`,
    );
    const freePt = freePlotAnchor(s, [{ x: lx, y: ly, w: lw, h: lh }]);
    const badge = makeBadge(s.map, freePt.x, freePt.y, caption, 'uac-badge-e1m1-pin');
    badge.dataset.leaderX = String(Math.round(target.x));
    badge.dataset.leaderY = String(Math.round(target.y));
    act.append(logo, badge);
    layoutActBadges(s);

    upsertCard(
      s,
      'uac-e1m1-pin-card',
      'm-doom',
      L("E1M1: AT DOOM'S GATE // FIRST PIN RIFF", 'E1M1: 毁灭之门 // 首枚钉选主旋律'),
      caption,
    );
    if (playSound) {
      window.dispatchEvent(new CustomEvent('doom-e1m1-first-pin'));
    }
    return true;
  };

  // Stock Control Moment A: Table View Switch ([data-testid="inference-table-view-btn"] / [data-testid="inference-chart-view-btn"]) -> Crucible + Slayer on #1 run row / dot.
  const disconnectTableObserver = () => {
    if (tableObserver) {
      tableObserver.disconnect();
      tableObserver = null;
    }
    observedTableRoot = null;
  };

  const clearTableCrucible = (stopWatching = false) => {
    clearTimeout(tableCrucibleTimer);
    clearTimeout(tableCrucibleHoldTimer);
    tableCrucibleTimer = 0;
    tableCrucibleHoldTimer = 0;
    tableCruciblePageTimers.forEach(clearTimeout);
    tableCruciblePageTimers = [];
    lastTableCrucibleSig = '';
    if (stopWatching) {
      tableCrucibleActive = false;
      disconnectTableObserver();
    }
    document
      .querySelectorAll<HTMLElement>('.uac-table-crucible-overlay')
      .forEach((n) => n.remove());
    document
      .querySelectorAll<HTMLElement>('figure.uac-table-figure')
      .forEach((n) => n.classList.remove('uac-table-figure'));
  };

  const captureTableLeadSnapshot = (s: Stage | null) => {
    if (!s || s.map.dots.length === 0) return lastTableLead;
    const peak = s.map.peak || s.map.bestDot || s.map.dots[0]!;
    const val = peak.yVal > 0 ? peak.yVal : peak.rate;
    const snap = {
      hwName: dispHw(peak, s.map),
      shortName: shortHw(peak, s.map),
      conc: peak.conc,
      metricEn: formatYMetric(val, s.map, false),
      metricZh: formatYMetric(val, s.map, true),
      rowCount: s.map.dots.length,
    };
    lastTableLead = snap;
    return snap;
  };

  const computeTableCrucibleData = (tableRoot: HTMLElement) => {
    const dataRows = [...tableRoot.querySelectorAll<HTMLTableRowElement>('table tbody tr')].filter(
      (tr) => tr.querySelectorAll('td').length >= 2 && !tr.querySelector('td[colspan]'),
    );
    if (dataRows.length === 0) return null;

    const thNodes = [...tableRoot.querySelectorAll<HTMLTableCellElement>('table thead th')];
    const rawHeaders = thNodes.map((th) => (th.textContent || '').replaceAll(/\s+/g, ' ').trim());
    const headers = rawHeaders.map((h) => h.replace(/^[↑↓▲▼]\s*/, '').trim());
    const firstRow = dataRows[0]!;
    const cells = [...firstRow.querySelectorAll('td')].map((td) =>
      (td.textContent || '').replaceAll(/\s+/g, ' ').trim(),
    );
    const hwName = cells[0] || '';
    if (!hwName) return null;

    const concColIdx = headers.findIndex((h) => /^(?:conc\b|concurrency\b|并发)/i.test(h));
    const precColIdx = headers.findIndex((h) => /^(?:precision\b|精度|量化)/i.test(h));

    const sortedColIdx = thNodes.findIndex((th, idx) => {
      if (idx <= 0 || idx === concColIdx || idx === precColIdx) return false;
      const ariaSort = th.getAttribute('aria-sort');
      if (ariaSort === 'ascending' || ariaSort === 'descending') return true;
      const rawH = rawHeaders[idx] || '';
      if (/^[↑↓▲▼]/.test(rawH)) return true;
      return Boolean(
        th.querySelector('svg.lucide-arrow-up, svg.lucide-arrow-down') &&
        !th.querySelector('svg.lucide-arrow-up-down'),
      );
    });

    const yAxisSelText = (
      document.querySelector<HTMLElement>('#y-axis-select,[data-testid="yaxis-metric-selector"]')
        ?.textContent || ''
    )
      .replaceAll(/\s+/g, ' ')
      .trim()
      .toLowerCase();

    const yMatchIdx =
      yAxisSelText.length >= 3
        ? headers.findIndex((h, idx) => {
            if (idx <= 0 || idx === concColIdx || idx === precColIdx) return false;
            const stem = h
              .replace(/\s*\([^)]*\)\s*$/, '')
              .replace(/\s*（[^）]*）\s*$/, '')
              .trim()
              .toLowerCase();
            return (
              stem.length >= 3 &&
              (h.toLowerCase().includes(yAxisSelText) || yAxisSelText.includes(stem)) &&
              isTableNumericCell(cells[idx] || '')
            );
          })
        : -1;

    const fallbackNumIdx = cells.findIndex(
      (c, idx) => idx > 0 && idx !== concColIdx && idx !== precColIdx && isTableNumericCell(c),
    );
    let valIdx = fallbackNumIdx;
    if (sortedColIdx !== -1) valIdx = sortedColIdx;
    else if (yMatchIdx !== -1) valIdx = yMatchIdx;

    const rawVal = valIdx === -1 ? '' : cells[valIdx] || '';
    const chosenHeader = valIdx === -1 ? '' : headers[valIdx] || '';
    const unitMatch = /\((?<enU>[^()]+)\)\s*$|（(?<zhU>[^（）]+)）\s*$/.exec(chosenHeader);
    const headerUnit = (unitMatch?.groups?.enU || unitMatch?.groups?.zhU || '').trim();
    let metricStr = '';
    if (rawVal) {
      if (rawVal.startsWith('$')) metricStr = rawVal;
      else if (headerUnit === '$') metricStr = `$${rawVal}`;
      else if (!headerUnit || rawVal.toLowerCase().includes(headerUnit.toLowerCase())) {
        metricStr = rawVal;
      } else {
        metricStr = `${rawVal} ${headerUnit}`;
      }
    }

    const precStr = precColIdx !== -1 && cells[precColIdx] ? cells[precColIdx]! : '';
    const concVal =
      concColIdx !== -1 && cells[concColIdx]
        ? Number(cells[concColIdx]!.replaceAll(/[^0-9.]/g, ''))
        : 0;
    const precTag = precStr ? ` · ${precStr}` : '';
    const concTag = concVal > 0 ? ` · ${fmtConc(concVal)}` : '';

    const summaryRaw = (
      tableRoot.querySelector<HTMLElement>('[data-testid="data-table-pagination-summary"]')
        ?.textContent || ''
    )
      .replaceAll(/\s+/g, ' ')
      .trim();
    const numMatches = summaryRaw.match(/\d+/g);
    const firstRowNum = numMatches && numMatches[0] ? Math.max(1, Number(numMatches[0])) : 1;

    const runSelRaw = (document.querySelector<HTMLElement>('#run-select')?.textContent || '')
      .replaceAll(/\s+/g, ' ')
      .trim();
    const runRatioMatch = /(?:Run\s+|第\s*)(?<cur>\d+)\/(?<tot>\d+)/i.exec(runSelRaw);
    const isHistoricalRun = Boolean(
      runRatioMatch?.groups && Number(runRatioMatch.groups.cur) < Number(runRatioMatch.groups.tot),
    );
    const urlSearch = new URLSearchParams(window.location.search);
    const hasExplicitUrlDate = Boolean(
      urlSearch.get('g_date') || urlSearch.get('i_date') || urlSearch.get('date'),
    );
    const latestBtn = [
      ...document.querySelectorAll<HTMLButtonElement>(
        '[data-testid="inference-run-context"] button',
      ),
    ].find((btn) => /^(?:Latest|最新)$/i.test((btn.textContent || '').trim()));
    const isNonLatestDate = Boolean(latestBtn && !latestBtn.disabled);
    const runDateLbl =
      isHistoricalRun || hasExplicitUrlDate || isNonLatestDate
        ? readActiveRunDateButtonText('', isZh())
        : '';
    const runParts: string[] = [];
    if (isHistoricalRun && runSelRaw) runParts.push(runSelRaw);
    if (runDateLbl && !runSelRaw.includes(runDateLbl)) runParts.push(runDateLbl);
    const runTag = runParts.length > 0 ? ` · ${runParts.join(' · ')}` : '';

    const countEn = summaryRaw ? `(${summaryRaw})` : `(${dataRows.length} RUNS)`;
    const countZh = summaryRaw ? `（${summaryRaw}）` : `（共 ${dataRows.length} 项）`;
    const caption = L(
      `CRUCIBLE LEDGER // ROW #${firstRowNum} ${hwName}${precTag}${concTag} · ${metricStr}${runTag} ${countEn}`,
      `裁决之剑账本 // 第 ${firstRowNum} 行 ${hwName}${precTag}${concTag} · ${metricStr}${runTag}${countZh}`,
    );
    const sig = `${isZh() ? 'zh' : 'en'}|${firstRowNum}|${hwName}|${precStr}|${concVal}|${metricStr}|${runTag}|${summaryRaw}|${headers.length}`;
    return { caption, firstRowNum, sig };
  };

  const ensureTableObserver = (tableRoot: HTMLElement) => {
    if (observedTableRoot === tableRoot && tableObserver) return;
    disconnectTableObserver();
    observedTableRoot = tableRoot;
    tableObserver = new MutationObserver(() => {
      if (dead || !tableCrucibleActive) return;
      clearTimeout(tableCrucibleTimer);
      tableCrucibleTimer = window.setTimeout(() => {
        tableCrucibleTimer = 0;
        if (!dead && tableCrucibleActive) {
          syncTableCrucibleDom(false);
        }
      }, 24);
    });
    tableObserver.observe(tableRoot, {
      childList: true,
      subtree: true,
      characterData: true,
      attributes: true,
      attributeFilter: ['aria-sort', 'data-state', 'class'],
    });
    const runCtxRoot = document.querySelector<HTMLElement>('[data-testid="inference-run-context"]');
    if (runCtxRoot) {
      tableObserver.observe(runCtxRoot, {
        childList: true,
        subtree: true,
        characterData: true,
        attributes: true,
        attributeFilter: ['disabled', 'data-state'],
      });
    }
  };

  const syncTableCrucibleDom = (playSound = false): boolean => {
    if (dead || !tableCrucibleActive) return false;
    const tableRoot = document.querySelector<HTMLElement>(
      '[data-testid="inference-results-table"]',
    );
    if (!tableRoot) {
      clearTableCrucible(true);
      return false;
    }
    ensureTableObserver(tableRoot);
    const tableFig = tableRoot.closest<HTMLElement>('figure[data-testid="chart-figure"]');
    const computed = computeTableCrucibleData(tableRoot);
    const existing = tableRoot.querySelector<HTMLElement>(':scope > .uac-table-crucible-overlay');
    if (!computed) {
      tableFig?.classList.remove('uac-table-figure');
      if (existing) {
        tableCruciblePageTimers.forEach(clearTimeout);
        tableCruciblePageTimers = [];
        lastTableCrucibleSig = '';
        existing.remove();
      }
      return false;
    }
    tableFig?.classList.add('uac-table-figure');
    if (existing && lastTableCrucibleSig === computed.sig) {
      return true;
    }
    lastTableCrucibleSig = computed.sig;
    const badgeMaxW =
      innerWidth >= 960
        ? Math.min(680, Math.max(360, innerWidth - 620))
        : Math.max(268, Math.min(314, innerWidth - 76));
    if (existing) {
      existing.dataset.anchorRow = String(computed.firstRowNum);
      existing.dataset.recomputeSig = computed.sig;
      const badge = existing.querySelector<HTMLElement>('.uac-act-badge');
      if (badge) {
        applyBadgePages(badge, computed.caption, badgeMaxW, tableCruciblePageTimers);
      }
      if (playSound) announce(computed.caption, 'saw');
      return true;
    }

    const overlay = document.createElement('div');
    overlay.className = 'uac-act uac-table-crucible-overlay no-export';
    overlay.dataset.testid = 'uac-table-crucible';
    overlay.dataset.anchorRow = String(computed.firstRowNum);
    overlay.dataset.recomputeSig = computed.sig;
    const slayer = document.createElement('i');
    slayer.className = 'uac-act-crucible-slayer';
    slayer.dataset.action = 'crucible-slayer';
    const blade = document.createElement('i');
    blade.className = 'uac-act-crucible-blade';
    blade.dataset.action = 'crucible-blade';
    const badge = document.createElement('span');
    badge.className = 'uac-act-badge uac-badge-crucible';
    overlay.append(slayer, blade, badge);

    const scrollBox =
      tableRoot.querySelector<HTMLElement>(':scope > .overflow-x-auto') ||
      tableRoot.querySelector<HTMLElement>('table')?.parentElement;
    if (scrollBox && scrollBox.parentElement === tableRoot) {
      scrollBox.before(overlay);
    } else {
      tableRoot.prepend(overlay);
    }
    applyBadgePages(badge, computed.caption, badgeMaxW, tableCruciblePageTimers);

    clearTimeout(tableCrucibleHoldTimer);
    tableCrucibleHoldTimer = window.setTimeout(() => {
      if (overlay.isConnected) overlay.dataset.spriteHeld = '1s';
    }, 1000);
    if (playSound) announce(computed.caption, 'saw');
    return true;
  };

  const triggerTableCrucible = (
    mode: 'table' | 'chart',
    playSound = true,
    _preferDomRow = false,
  ): boolean => {
    const zhNow = isZh();
    const s = primary();
    captureTableLeadSnapshot(s);

    if (mode === 'chart') {
      clearTableCrucible(true);
      if (!s || s.map.dots.length === 0) return false;
      const target = s.map.peak || s.map.bestDot || s.map.dots[0]!;
      const mobile = innerWidth < 660;
      const bw = mobile ? 18 : 24;
      const bh = mobile ? 44 : 58;
      const sw = mobile ? 38 : 46;
      const sh = mobile ? 54 : 64;
      const act = mountAct(s, s.layer, 'uac-table-crucible', 'uac-act-crucible-wrap', 5400);
      const slayerBox = anchorActorToPoint(s.map, target, sw, sh);
      const bladeBox = clampActor(s.map, slayerBox.x + sw - 4, slayerBox.y + sh - bh, bw, bh);
      const slayer = document.createElement('i');
      slayer.className = 'uac-act-sku-slayer';
      slayer.dataset.action = 'crucible-slayer';
      pos(slayer, slayerBox);
      const blade = document.createElement('i');
      blade.className = 'uac-act-crucible-blade';
      blade.dataset.action = 'crucible-blade';
      pos(blade, bladeBox);
      const tag = makeMonsterTag(
        s.map,
        slayerBox.x + sw * 0.5,
        slayerBox.y + sh + 8,
        L('CRUCIBLE', '裁决之剑'),
      );
      const hwName = dispHw(target, s.map);
      const concTag = target.conc > 0 ? ` · ${fmtConc(target.conc)}` : '';
      const metricStr = formatYMetric(target.yVal || target.rate, s.map, zhNow);
      const caption = L(
        `CRUCIBLE LEDGER // #1 ${hwName}${concTag} · ${metricStr} (${s.map.dots.length} RUNS)`,
        `裁决之剑账本 // #1 ${hwName}${concTag} · ${metricStr}（共 ${s.map.dots.length} 项）`,
      );
      const freePt = freePlotAnchor(s, [slayerBox, bladeBox]);
      const badge = makeBadge(s.map, freePt.x, freePt.y, caption, 'uac-badge-crucible');
      badge.dataset.leaderX = String(Math.round(target.x));
      badge.dataset.leaderY = String(Math.round(target.y));
      act.append(slayer, blade, tag, badge);
      layoutActBadges(s);
      upsertCard(
        s,
        'uac-table-crucible-card',
        'crucible',
        L('CRUCIBLE LEDGER // CHART & TABLE #1', '裁决之剑 // 图表账本榜首'),
        caption,
      );
      if (playSound) announce(caption, 'saw');
      return true;
    }

    tableCrucibleActive = true;
    clearTimeout(tableCrucibleTimer);
    let pollCount = 0;
    const mountOnReadyTable = () => {
      tableCrucibleTimer = 0;
      if (dead || !tableCrucibleActive) return;
      const tableRoot = document.querySelector<HTMLElement>(
        '[data-testid="inference-results-table"]',
      );
      const firstRow = tableRoot?.querySelector<HTMLElement>('table tbody tr');
      if ((!tableRoot || !firstRow) && pollCount < 45) {
        pollCount++;
        tableCrucibleTimer = window.setTimeout(mountOnReadyTable, 24);
        return;
      }
      if (!tableRoot) return;
      syncTableCrucibleDom(playSound);
    };

    mountOnReadyTable();
    return true;
  };

  // Stock Control Moment B: Run Stepper / Run Select ([data-slot="run-field"] button, #run-select, Run date step) -> Spider Mastermind on #1 run.
  const triggerRunMastermind = (s: Stage, prevPeak: XY | null, playSound = true): boolean => {
    if (s.map.dots.length === 0) return false;
    const target = s.map.peak || s.map.bestDot || s.map.dots[0]!;
    const mobile = innerWidth < 660;
    const mw = mobile ? 112 : 152;
    const mh = mobile ? 56 : 74;
    const act = mountAct(s, s.layer, 'uac-plot-run-mastermind', 'uac-act-mastermind-wrap', 5400);
    if (prevPeak && dist(prevPeak, target) >= 14) {
      const svg = makeActSvg(s.map);
      svg.append(
        makeSvgLine(prevPeak.x, prevPeak.y, target.x, target.y, 'uac-svg-chaingun-tracer-core'),
      );
      act.append(svg);
    }
    const spiderBox = anchorActorToPoint(s.map, target, mw, mh);
    const spider = document.createElement('i');
    spider.className = 'uac-act-mastermind';
    spider.dataset.action = 'run-mastermind';
    pos(spider, spiderBox);
    const tag = makeMonsterTag(
      s.map,
      spiderBox.x + mw * 0.5,
      spiderBox.y + mh + 8,
      L('MASTERMIND', '蜘蛛主脑'),
    );
    const runTextRaw = (document.querySelector<HTMLElement>('#run-select')?.textContent || '')
      .replaceAll(/\s+/g, ' ')
      .trim();
    const zhNow = isZh();
    const runDateBtnText = readActiveRunDateButtonText(target.actualDate || '', zhNow);
    const rawActual = (target.actualDate || '').trim();
    const actualDateStr = rawActual ? formatIsoDateStock(rawActual, zhNow, false) : runDateBtnText;
    const runLabel = runTextRaw || L('RUN SNAPSHOT', '轮次快照');
    const runCtx =
      actualDateStr && !runLabel.includes(actualDateStr)
        ? `${runLabel} · ${actualDateStr}`
        : runLabel;
    act.dataset.runLabel = runLabel;
    act.dataset.actualDate = actualDateStr;
    const hwName = dispHw(target, s.map);
    const concTag = target.conc > 0 ? ` · ${fmtConc(target.conc)}` : '';
    const metricStr = formatYMetric(target.yVal || target.rate, s.map, zhNow);
    const caption = L(
      `SPIDER MASTERMIND // #1 ${hwName}${concTag} · ${metricStr} · ${runCtx}`,
      `蜘蛛主脑轮次巡检 // #1 ${hwName}${concTag} · ${metricStr} · ${runCtx}`,
    );
    const freePt = freePlotAnchor(s, [spiderBox]);
    const badge = makeBadge(
      s.map,
      freePt.x,
      freePt.y,
      caption,
      'uac-badge-caliper uac-badge-mastermind',
    );
    badge.dataset.leaderX = String(Math.round(target.x));
    badge.dataset.leaderY = String(Math.round(target.y));
    act.append(spider, tag, badge);
    layoutActBadges(s);
    upsertCard(
      s,
      'uac-run-mastermind-card',
      'mastermind',
      L('SPIDER MASTERMIND // RUN STEP AUDIT', '蜘蛛主脑 // 运行轮次切换'),
      caption,
    );
    showViewportMomentPlate(s, 'uac-act-mastermind', caption, 5400);
    if (playSound) announce(caption, 'chaingun');
    return true;
  };

  const scheduleRunMastermind = (prevPeak: SectorDot | null) => {
    clearTimeout(pendingRunStepTimer);
    const prevSvg = primary()?.svg ?? null;
    const prevRunText = (document.querySelector('#run-select')?.textContent || '').trim();
    let tries = 0;
    let settledFrames = 0;
    const pollRunStage = () => {
      pendingRunStepTimer = 0;
      if (dead) return;
      queue();
      refresh();
      const cur = primary();
      const curRunText = (document.querySelector('#run-select')?.textContent || '').trim();
      const runSwapped =
        (prevSvg && cur && cur.svg !== prevSvg) ||
        (prevRunText.length > 0 && curRunText.length > 0 && curRunText !== prevRunText);
      if (cur && cur.svg.isConnected && cur.map.dots.length > 0 && (runSwapped || tries >= 7)) {
        if (++settledFrames >= 2) {
          const nextTarget =
            prevPeak && dist(prevPeak, cur.map.peak) >= 18
              ? cur.map.peak
              : cur.map.runners[0] || cur.map.knee;
          if (prevPeak) launchTracer(cur, prevPeak, nextTarget);
          triggerRunMastermind(cur, prevPeak, true);
          return;
        }
      } else {
        settledFrames = 0;
      }
      if (++tries < 32) {
        pendingRunStepTimer = window.setTimeout(pollRunStage, 120);
      }
    };
    pendingRunStepTimer = window.setTimeout(pollRunStage, 160);
  };

  // Stock Control Moment C: Run Changelog Open ([data-testid="run-changelog-trigger"]) -> Pinky Demon on logged/peak run.
  const triggerChangelogPinky = (s: Stage, playSound = true): boolean => {
    if (s.map.dots.length === 0) return false;
    const popRoot = document.querySelector<HTMLElement>('[data-radix-popper-content-wrapper]');
    const popText = (popRoot?.textContent || '').toLowerCase();
    const commitCount = countChangelogDrawerCommits(popRoot);
    const matchedDot =
      s.map.dots.find((d) => {
        const stem = d.hw.split('_')[0]?.toLowerCase() || '';
        return stem.length >= 3 && popText.includes(stem);
      }) ||
      s.map.peak ||
      s.map.dots[0]!;
    const mobile = innerWidth < 660;
    const pw = mobile ? 42 : 52;
    const ph = mobile ? 38 : 48;
    const act = mountAct(s, s.layer, 'uac-plot-changelog-pinky', 'uac-act-pinky-wrap', 5600);
    act.dataset.commitCount = String(commitCount);
    const pinkyBox = anchorActorToPoint(s.map, matchedDot, pw, ph);
    const pinky = document.createElement('i');
    pinky.className = 'uac-act-changelog-pinky';
    pinky.dataset.action = 'changelog-pinky';
    pos(pinky, pinkyBox);
    const tag = makeMonsterTag(
      s.map,
      pinkyBox.x + pw * 0.5,
      pinkyBox.y + ph + 8,
      L('PINKY DEMON', '粉红恶魔'),
    );
    const zhPinky = isZh();
    const dateBtnText = readActiveRunDateButtonText(matchedDot.actualDate || '', zhPinky);
    const dateTag = dateBtnText ? `${dateBtnText} · ` : '';
    const hwName = dispHw(matchedDot, s.map);
    const concTag = matchedDot.conc > 0 ? ` · ${fmtConc(matchedDot.conc)}` : '';
    const metricStr = formatYMetric(matchedDot.yVal || matchedDot.rate, s.map, zhPinky);
    const commitPhrase = L(
      `${commitCount} ${commitCount === 1 ? 'COMMIT' : 'COMMITS'}`,
      `${commitCount} 条提交`,
    );
    const caption = L(
      `PINKY CHANGELOG // #1 ${hwName}${concTag} · ${metricStr} · ${dateTag}${commitPhrase}`,
      `粉红魔更新日志 // #1 ${hwName}${concTag} · ${metricStr} · ${dateTag}${commitPhrase}`,
    );
    const freePt = freePlotAnchor(s, [pinkyBox]);
    const badge = makeBadge(s.map, freePt.x, freePt.y, caption, 'uac-badge-pinky');
    badge.dataset.leaderX = String(Math.round(matchedDot.x));
    badge.dataset.leaderY = String(Math.round(matchedDot.y));
    act.append(pinky, tag, badge);
    layoutActBadges(s);
    upsertCard(
      s,
      'uac-changelog-pinky-card',
      'pinky',
      L('PINKY DEMON // RUN CHANGELOG AUDIT', '粉红恶魔 // 运行日志巡检'),
      caption,
    );
    showViewportMomentPlate(s, 'uac-act-changelog-pinky', caption, 5600);
    if (playSound) announce(caption, 'pinky');
    return true;
  };

  const scheduleChangelogPinky = () => {
    clearTimeout(pendingChangelogTimer);
    let tries = 0;
    const pollDrawer = () => {
      pendingChangelogTimer = 0;
      if (dead) return;
      const pop = document.querySelector<HTMLElement>('[data-radix-popper-content-wrapper]');
      if (!pop && tries < 14) {
        tries++;
        pendingChangelogTimer = window.setTimeout(pollDrawer, 55);
        return;
      }
      refresh();
      const cur = primary();
      if (cur) triggerChangelogPinky(cur, true);
    };
    pendingChangelogTimer = window.setTimeout(pollDrawer, 90);
  };

  // Stock Control Moment D: Chip Config Select ([data-testid="gpu-multiselect"]) -> Marauder on selected chip config's peak run.
  const triggerChipMarauder = (s: Stage, pickedHint = '', playSound = true): boolean => {
    if (s.map.dots.length === 0) {
      const stale = s.layer.querySelector<HTMLElement>('[data-testid="uac-plot-chip-marauder"]');
      if (stale) retireActNode(s, stale);
      return false;
    }
    const fullNeedle = pickedHint.replaceAll(/[^a-z0-9]/gi, '').toLowerCase();
    const needle = fullNeedle.slice(0, 10);
    const exactMatches = fullNeedle
      ? s.map.dots.filter((d) => normDotChipHay(d).includes(fullNeedle))
      : [];
    const matchingDots =
      exactMatches.length > 0
        ? exactMatches
        : needle
          ? s.map.dots.filter((d) => {
              const hay = normDotChipHay(d);
              return (
                hay.includes(needle) || needle.includes(d.hw.split('_')[0]?.toLowerCase() || '__')
              );
            })
          : [];
    const pool = matchingDots.length > 0 ? matchingDots : s.map.dots;
    const target = [...pool].sort((a, b) => (b.yVal || b.rate) - (a.yVal || a.rate))[0]!;
    const mobile = innerWidth < 660;
    const mw = mobile ? 38 : 46;
    const mh = mobile ? 56 : 68;
    const act = mountAct(s, s.layer, 'uac-plot-chip-marauder', 'uac-act-marauder-wrap', 5400);
    act.dataset.pickedHint = pickedHint;
    act.dataset.recomputeSig = `${target.key}|${Math.round(target.x)}|${Math.round(target.y)}|${pool.length}`;
    const mBox = anchorActorToPoint(s.map, target, mw, mh);
    const marauder = document.createElement('i');
    marauder.className = 'uac-act-chip-marauder';
    marauder.dataset.action = 'chip-marauder';
    pos(marauder, mBox);
    const tag = makeMonsterTag(s.map, mBox.x + mw * 0.5, mBox.y + mh + 8, L('MARAUDER', '掠夺者'));
    const hwName = dispHw(target, s.map);
    const concTag = target.conc > 0 ? ` · ${fmtConc(target.conc)}` : '';
    const metricStr = formatYMetric(target.yVal || target.rate, s.map, isZh());
    const caption = L(
      `MARAUDER CHIP LOCK // ${hwName}${concTag} · ${metricStr} (${pool.length} PTS)`,
      `掠夺者芯片锁定 // ${hwName}${concTag} · ${metricStr}（${pool.length} 个实测）`,
    );
    const freePt = freePlotAnchor(s, [mBox]);
    const badge = makeBadge(s.map, freePt.x, freePt.y, caption, 'uac-badge-marauder');
    badge.dataset.leaderX = String(Math.round(target.x));
    badge.dataset.leaderY = String(Math.round(target.y));
    act.append(marauder, tag, badge);
    layoutActBadges(s);
    upsertCard(
      s,
      'uac-chip-marauder-card',
      'marauder',
      L('MARAUDER // CHIP CONFIG TARGET LOCK', '掠夺者 // 芯片配置锁定'),
      caption,
    );
    armSpritePlot24(s, act);
    showViewportMomentPlate(s, 'uac-act-chip-marauder', caption, 5400);
    if (playSound) announce(caption, 'burst');
    return true;
  };

  // Stock Control Moment E: Legend Quick Filter "Best per SKU" ([data-testid="quick-filter-best-per-sku"]) -> Doom Slayer on #1 SKU champion.
  let latchedBestPerSku: boolean | null = null;
  const triggerBestSkuSlayer = (s: Stage, playSound = true): boolean => {
    if (s.map.dots.length === 0) return false;
    const target = s.map.peak || s.map.bestDot || s.map.dots[0]!;
    const skuCount = new Set(
      s.map.dots.map((d) => d.hw.split('_')[0] || cleanHw(d.hw)).filter(Boolean),
    ).size;
    const seriesCount = new Set(s.map.dots.map((d) => d.hw).filter(Boolean)).size;
    const totalPlotted = s.map.dots.length;
    const bestPerSkuActive = latchedBestPerSku ?? seriesCount <= Math.max(skuCount, 1);
    const mobile = innerWidth < 660;
    const sw = mobile ? 38 : 46;
    const sh = mobile ? 54 : 64;
    const act = mountAct(s, s.layer, 'uac-plot-sku-champion', 'uac-act-slayer-wrap', 5600);
    act.dataset.skuFilterState = bestPerSkuActive ? 'best-per-sku' : 'all-runs';
    const sBox = anchorActorToPoint(s.map, target, sw, sh);
    const slayer = document.createElement('i');
    slayer.className = 'uac-act-sku-slayer';
    slayer.dataset.action = 'sku-slayer';
    pos(slayer, sBox);
    const tag = makeMonsterTag(
      s.map,
      sBox.x + sw * 0.5,
      sBox.y + sh + 8,
      bestPerSkuActive
        ? L('DOOM SLAYER', '毁灭战士')
        : L(`DOOM SLAYER · ${totalPlotted} RUNS`, `毁灭战士 · 全量 ${totalPlotted} 项`),
    );
    const hwName = dispHw(target, s.map);
    const concTag = target.conc > 0 ? ` · ${fmtConc(target.conc)}` : '';
    const metricStr = formatYMetric(target.yVal || target.rate, s.map, isZh());
    const caption = bestPerSkuActive
      ? L(
          `SLAYER BEST PER SKU // #1 ${hwName}${concTag} · ${metricStr} (${skuCount} SKUS)`,
          `毁灭战士同芯最优 // #1 ${hwName}${concTag} · ${metricStr}（${skuCount} 款芯片）`,
        )
      : L(
          `SLAYER BEST PER SKU // #1 ${hwName}${concTag} · ${metricStr} (${skuCount} SKUS) · OFF / ${totalPlotted} RUNS`,
          mobile
            ? `毁灭战士同芯最优 // #1 ${hwName}${concTag} · ${metricStr}（${skuCount} 款芯片）`
            : `毁灭战士同芯最优 // #1 ${hwName}${concTag} · ${metricStr}（${skuCount} 款芯片） · 已关 / 全量 ${totalPlotted} 项`,
        );
    const freePt = freePlotAnchor(s, [sBox]);
    const badge = makeBadge(s.map, freePt.x, freePt.y, caption, 'uac-badge-slayer');
    badge.dataset.leaderX = String(Math.round(target.x));
    badge.dataset.leaderY = String(Math.round(target.y));
    act.append(slayer, tag, badge);
    layoutActBadges(s);
    armSpritePlot24(s, act);
    upsertCard(
      s,
      'uac-sku-slayer-card',
      'slayer',
      bestPerSkuActive
        ? L('DOOM SLAYER // BEST PER SKU CHAMPIONS', '毁灭战士 // 同款芯片最优阵容')
        : L('DOOM SLAYER // UNFILTERED FLEET RESTORED', '毁灭战士 // 全量实测阵容恢复'),
      caption,
    );
    showViewportMomentPlate(s, 'uac-act-sku-slayer', caption, 5600);
    if (playSound) announce(caption, 'powerup');
    return true;
  };

  const stageVisibleRuns = (s: Stage): SectorDot[] => {
    const liveLegend = readLegend(s);
    if (liveLegend.size > 0) s.legendState = liveLegend;
    return selectVisibleRuns(s.map.dots, {
      legendState: liveLegend.size > 0 ? liveLegend : s.map.legendState,
    });
  };

  const computeParallelCacoState = (s: Stage) => {
    const vis = stageVisibleRuns(s);
    if (vis.length === 0) return null;
    const target = [...vis].sort(
      (a, b) =>
        parallelWidthScore(b) - parallelWidthScore(a) || (b.yVal || b.rate) - (a.yVal || a.rate),
    )[0]!;
    const chips = Math.max(target.tp || 0, (target.preGpu || 0) + (target.decGpu || 0), 1);
    const topoTag =
      target.disagg && target.preGpu + target.decGpu > 0
        ? `${target.preGpu}P+${target.decGpu}D`
        : `TP${chips}`;
    const hwName = dispHw(target, s.map);
    const concTag = target.conc > 0 ? ` · ${fmtConc(target.conc)}` : '';
    const metricStr = formatYMetric(target.yVal || target.rate, s.map, isZh());
    const sig = [
      isZh() ? 'zh' : 'en',
      hwName,
      topoTag,
      target.conc,
      metricStr,
      Math.round(target.x / 6),
      Math.round(target.y / 6),
    ].join('|');
    return { target, topoTag, hwName, concTag, metricStr, sig };
  };

  // Stock Control Moment F: Legend Parallelism Labels Switch ([data-testid="scatter-parallelism-labels"]) -> Cacodemon on widest-parallelism run.
  const triggerParallelCaco = (s: Stage, playSound = true): boolean => {
    const st = computeParallelCacoState(s);
    if (!st) return false;
    const { target, topoTag, hwName, concTag, metricStr, sig } = st;
    const existing = s.layer.querySelector<HTMLElement>('[data-testid="uac-plot-parallel-caco"]');
    if (existing && existing.dataset.recomputeSig === sig) {
      return true;
    }
    const mobile = innerWidth < 660;
    const cw = mobile ? 42 : 52;
    const ch = mobile ? 46 : 56;
    const act = mountAct(s, s.layer, 'uac-plot-parallel-caco', 'uac-act-caco-wrap', 6800);
    act.dataset.recomputeSig = sig;
    act.dataset.stockControl = 'scatter-parallelism-labels';
    const cBox = anchorActorToPoint(s.map, target, cw, ch);
    const caco = document.createElement('i');
    caco.className = 'uac-act-parallel-caco';
    caco.dataset.action = 'parallel-caco';
    pos(caco, cBox);
    const tag = makeMonsterTag(
      s.map,
      cBox.x + cw * 0.5,
      cBox.y + ch + 8,
      L('CACODEMON', '巨口恶魔'),
    );
    const caption = L(
      `CACODEMON PARALLELISM // ${hwName} (${topoTag})${concTag} · ${metricStr}`,
      `巨口魔并行拓扑 // ${hwName}（${topoTag}）${concTag} · ${metricStr}`,
    );
    const freePt = freePlotAnchor(s, [cBox]);
    const badge = makeBadge(s.map, freePt.x, freePt.y, caption, 'uac-badge-caco');
    badge.dataset.leaderX = String(Math.round(target.x));
    badge.dataset.leaderY = String(Math.round(target.y));
    act.append(caco, tag, badge);
    layoutActBadges(s);
    armSpritePlot24(s, act);
    upsertCard(
      s,
      'uac-parallel-caco-card',
      'caco',
      L('CACODEMON // PARALLELISM TOPOLOGY', '巨口恶魔 // 并行拓扑标签'),
      caption,
    );
    showViewportMomentPlate(s, 'uac-act-parallel-caco', caption, 5600);
    if (playSound) announce(caption, 'plasma');
    return true;
  };

  // Stock Control Moment G: Cost Tier Selector ([data-testid="cost-tier-selector"] / [data-testid="tco-basis-toggle"]) -> MegaArmor on repriced #1 TCO run.
  const triggerCostTierArmor = (s: Stage, playSound = true): boolean => {
    if (s.map.dots.length === 0) return false;
    const target = s.map.peak || s.map.bestDot || s.map.dots[0]!;
    const mobile = innerWidth < 660;
    const aw = mobile ? 48 : 54;
    const ah = 32;
    const act = mountAct(s, s.layer, 'uac-plot-costtier-armor', 'uac-act-costtier-wrap', 5600);
    const aBox = anchorActorToPoint(s.map, target, aw, ah);
    const armor = document.createElement('i');
    armor.className = 'uac-act-costtier-armor';
    armor.dataset.action = 'costtier-armor';
    pos(armor, aBox);
    const tag = makeMonsterTag(
      s.map,
      aBox.x + aw * 0.5,
      aBox.y + ah + 8,
      L('MEGAARMOR TCO', '蓝甲成本重算'),
    );
    const tierText = (
      document.querySelector<HTMLElement>('[data-testid="cost-tier-selector"]')?.textContent || ''
    )
      .replaceAll(/\s+/g, ' ')
      .trim();
    const basisActive = readActiveTcoBasisLabel();
    const tierFull = basisActive && tierText ? `${tierText} (${basisActive})` : tierText;
    const tierClause = tierFull ? ` · ${tierFull}` : '';
    const hwName = dispHw(target, s.map);
    const concTag = target.conc > 0 ? ` · ${fmtConc(target.conc)}` : '';
    const metricStr = formatYMetric(target.yVal || target.rate, s.map, isZh());
    const caption = L(
      `MEGAARMOR TCO // #1 ${hwName}${concTag} · ${metricStr}${tierClause}`,
      `蓝甲成本阶梯 // #1 ${hwName}${concTag} · ${metricStr}${tierClause}`,
    );
    const freePt = freePlotAnchor(s, [aBox]);
    const badge = makeBadge(s.map, freePt.x, freePt.y, caption, 'uac-badge-costtier');
    badge.dataset.leaderX = String(Math.round(target.x));
    badge.dataset.leaderY = String(Math.round(target.y));
    act.append(armor, tag, badge);
    layoutActBadges(s);
    upsertCard(
      s,
      'uac-costtier-armor-card',
      'megaarmor',
      L('MEGAARMOR // COST TIER REPRICING', '超级蓝甲 // 成本阶梯重定价'),
      caption,
    );
    armSpritePlot24(s, act);
    showViewportMomentPlate(s, 'uac-act-costtier-armor', caption, 5600);
    if (playSound) announce(caption, 'card');
    return true;
  };

  const scheduleCostTierArmor = (prevY: number, _prevUiSig: string) => {
    clearTimeout(pendingCostTierTimer);
    const s0 = primary();
    const prevDataSig = s0 ? dotSig(s0.map) : '';
    let tries = 0;
    let settled = 0;
    let lastSeenSig = '';
    const pollCost = () => {
      pendingCostTierTimer = 0;
      if (dead) return;
      const cur = primary();
      if (cur) refreshStageMapOnly(cur);
      const vis = cur ? stageVisibleRuns(cur) : [];
      const curLead = cur ? selectVisibleLeader(vis, cur.map.costMetric) : null;
      const curY = curLead?.yVal ?? cur?.map.peak?.yVal ?? 0;
      const curDataSig = cur ? dotSig(cur.map) : '';
      const dataChanged =
        Math.abs(curY - prevY) > 1e-5 || Boolean(curDataSig && curDataSig !== prevDataSig);
      if (cur && cur.svg.isConnected && vis.length > 0 && (dataChanged || tries >= 14)) {
        if (curDataSig && curDataSig === lastSeenSig) {
          settled++;
        } else {
          settled = 1;
          lastSeenSig = curDataSig;
        }
        if (settled >= 2) {
          requestAnimationFrame(() => {
            if (!dead && cur.svg.isConnected) {
              refresh();
              triggerCostTierArmor(cur, true);
            }
          });
          return;
        }
      } else {
        settled = 0;
        lastSeenSig = curDataSig;
      }
      if (++tries < 24) {
        pendingCostTierTimer = window.setTimeout(pollCost, 55);
      }
    };
    pendingCostTierTimer = window.setTimeout(pollCost, 75);
  };

  const rememberOrigins = () => {
    scrollFrame = 0;
    for (const s of stages.values()) {
      const r = s.svg.getBoundingClientRect();
      s.origin = { x: r.x, y: r.y };
      if (viewportPlate && isStageVisibleInViewport(s, 136)) {
        clearViewportMomentPlate();
      }
    }
  };
  const moveOrigin = () => {
    if (!scrollFrame) scrollFrame = requestAnimationFrame(rememberOrigins);
  };

  let lastChargeCue = 0;
  const charge = (s: Stage) => {
    const a = s.map.area,
      b = s.actors[3].box;
    if (!b.w || b.crowded) return;
    s.actors[3].el.dataset.charge = 'axis';
    after(s, 960, () => delete s.actors[3].el.dataset.charge);
    const farX = b.x < a.x + a.w * 0.5 ? a.x + a.w - b.w - 3 : a.x + 3;
    if (!reduce.matches && !document.hidden) {
      s.actors[3].el.animate(
        [
          { translate: `${Math.round(b.x)}px ${Math.round(b.y)}px` },
          { translate: `${Math.round(farX)}px ${Math.round(b.y)}px` },
          { translate: `${Math.round(b.x)}px ${Math.round(b.y)}px` },
        ],
        { duration: 920, easing: 'ease-in-out' },
      );
    }
    const now = performance.now();
    if (now - lastChargeCue > 900) {
      lastChargeCue = now;
      const msg = L('PINKY DEMON // X-AXIS CHARGE', '粉红恶魔 // 横轴冲锋');
      updateRailStatus(s, msg, 900);
      announce(msg, 'pinky');
    }
  };

  const seatNearDot = (s: Stage, target: XY, w: number, h: number, busy: Box[]): Box => {
    const a = s.map.area;
    const minX = Math.round(a.x + 3);
    const maxX = Math.max(minX, Math.round(a.x + a.w - w - 3));
    const minY = Math.round(a.y + 3);
    const maxY = Math.max(minY, Math.round(Math.min(a.y + a.h - h - 3, s.map.axisY - h - 2)));
    const obstacles: Box[] = [...busy];
    for (const actor of s.actors) {
      if (actor.box.w > 0 && actor.box.h > 0) obstacles.push(actor.box);
    }
    const layerRect = s.layer.getBoundingClientRect();
    for (const propEl of s.layer.querySelectorAll<HTMLElement>(
      ':scope > .uac-plot-face, :scope > .uac-soulsphere-prop, :scope > .uac-loot',
    )) {
      const pr = propEl.getBoundingClientRect();
      if (pr.width >= 4 && pr.height >= 4) {
        obstacles.push({
          x: pr.left - layerRect.left,
          y: pr.top - layerRect.top,
          w: pr.width,
          h: pr.height,
        });
      }
    }
    const offsets: [number, number][] = [
      [-w * 0.5, -h * 0.55],
      [-w - 6, -h * 0.5],
      [6, -h * 0.5],
      [-w * 0.5, -h - 6],
      [-w * 0.5, 6],
      [-w - 14, -h + 4],
      [14, -h + 4],
    ];
    let best: Box = {
      x: clamp(Math.round(target.x - w * 0.5), minX, maxX),
      y: clamp(Math.round(target.y - h * 0.55), minY, maxY),
      w,
      h,
    };
    let bestPen = Infinity;
    for (const [dx, dy] of offsets) {
      const cand: Box = {
        x: clamp(Math.round(target.x + dx), minX, maxX),
        y: clamp(Math.round(target.y + dy), minY, maxY),
        w,
        h,
      };
      const pen =
        obstacles.reduce((acc, ob) => acc + overlapArea(cand, ob) * 120, 0) +
        Math.hypot(cand.x + w * 0.5 - target.x, cand.y + h * 0.5 - target.y) * 0.35;
      if (pen < bestPen) {
        bestPen = pen;
        best = cand;
        if (pen < 18) break;
      }
    }
    return best;
  };

  const sampleLiveSvgPath = (s: Stage, pathEl: SVGPathElement | null, fallback: XY[]): XY[] => {
    if (!pathEl) return fallback;
    try {
      const total = pathEl.getTotalLength();
      if (!Number.isFinite(total) || total < 6) return fallback;
      const svgRect = s.svg.getBoundingClientRect();
      const ctm = pathEl.getScreenCTM();
      if (!ctm) return fallback;
      const a = s.map.area;
      const steps = Math.min(28, Math.max(8, Math.round(total / 26)));
      const pts: XY[] = [];
      for (let i = 0; i <= steps; i++) {
        const pt = pathEl.getPointAtLength((total * i) / steps);
        const sx = pt.x * ctm.a + pt.y * ctm.c + ctm.e - svgRect.left;
        const sy = pt.x * ctm.b + pt.y * ctm.d + ctm.f - svgRect.top;
        if (
          Number.isFinite(sx) &&
          Number.isFinite(sy) &&
          sx >= a.x - 2 &&
          sx <= a.x + a.w + 2 &&
          sy >= a.y - 2 &&
          sy <= a.y + a.h + 2
        ) {
          pts.push({ x: clamp(sx, a.x + 1, a.x + a.w - 1), y: clamp(sy, a.y + 1, a.y + a.h - 1) });
        }
      }
      return pts.length >= 2 ? pts : fallback;
    } catch {
      return fallback;
    }
  };

  const checkSpriteInPlot24 = (s: Stage, sp: HTMLElement): boolean => {
    if (!sp.isConnected) return false;
    const cs = getComputedStyle(sp);
    if (
      cs.display === 'none' ||
      cs.visibility === 'hidden' ||
      cs.backgroundImage === 'none' ||
      Number.parseFloat(cs.opacity || '0') < 0.9
    ) {
      return false;
    }
    const zoomEl =
      s.svg.querySelector<SVGGraphicsElement>('rect.zoom-overlay, rect.plot-bg') || s.svg;
    const pr = zoomEl.getBoundingClientRect();
    const r = sp.getBoundingClientRect();
    const inW = Math.min(r.right, pr.right) - Math.max(r.left, pr.left);
    const inH = Math.min(r.bottom, pr.bottom) - Math.max(r.top, pr.top);
    return inW >= 24 && inH >= 24;
  };

  const armSpritePlot24 = (s: Stage, act: HTMLElement) => {
    const passedStart = new WeakSet<HTMLElement>();
    const t0 = window.setTimeout(() => {
      s.timers.delete(t0);
      if (dead || !act.isConnected) return;
      for (const sp of act.querySelectorAll<HTMLElement>('[data-action]')) {
        if (checkSpriteInPlot24(s, sp)) {
          passedStart.add(sp);
          sp.dataset.spritePlotHeld = 'painting';
        }
      }
    }, 40);
    s.timers.add(t0);
    const t1 = window.setTimeout(() => {
      s.timers.delete(t1);
      if (dead || !act.isConnected) return;
      for (const sp of act.querySelectorAll<HTMLElement>('[data-action]')) {
        if (passedStart.has(sp) && checkSpriteInPlot24(s, sp)) {
          sp.dataset.spritePlotHeld = '1s';
        } else {
          delete sp.dataset.spritePlotHeld;
        }
      }
    }, 1060);
    s.timers.add(t1);
  };

  const computeParetoState = (s: Stage) => {
    const map = s.map;
    const liveLegend = readLegend(s);
    if (liveLegend.size > 0) s.legendState = liveLegend;
    const legendFilter = liveLegend.size > 0 ? liveLegend : map.legendState;
    const vis = selectVisibleRuns(map.dots, { legendState: legendFilter });
    if (vis.length === 0) return null;
    const paretoPathEl = s.svg.querySelector<SVGPathElement>('path.global-pareto-frontier');
    const prelim = computeVisibleParetoRuns(vis, {
      costMetric: map.costMetric,
      latencyX: map.latencyX,
      filter: { legendState: legendFilter },
      paretoPolyPts: null,
    });
    if (!prelim) return null;
    const polyPts = sampleLiveSvgPath(
      s,
      paretoPathEl,
      prelim.frontierDots.map((d) => ({ x: d.x, y: d.y })),
    );
    const resolved = computeVisibleParetoRuns(vis, {
      costMetric: map.costMetric,
      latencyX: map.latencyX,
      filter: { legendState: legendFilter },
      paretoPolyPts: paretoPathEl && polyPts.length >= 2 ? polyPts : null,
    });
    if (!resolved) return null;
    const { frontierDots, apex, tail } = resolved;
    const zoomSig = s.svg.querySelector('.zoom-group')?.getAttribute('transform') || '';
    const sig = [
      map.xAxisTitle,
      map.yAxisTitle,
      Math.round(map.w),
      Math.round(map.h),
      zoomSig,
      vis.length,
      frontierDots.length,
      apex.key,
      Math.round(apex.x / 6),
      Math.round(apex.y / 6),
      apex.xVal.toFixed(4),
      apex.yVal.toFixed(4),
      tail.key,
      Math.round(tail.x / 6),
      Math.round(tail.y / 6),
      tail.xVal.toFixed(4),
      tail.yVal.toFixed(4),
    ].join('|');
    return { frontierDots, apex, tail, polyPts, sig };
  };

  // Stock-Control Moment 1: [data-testid="chart-0-pareto-frontier"] — Doom Slayer cleaves the live Pareto frontier polyline with the Argent Crucible.
  const triggerParetoCrucible = (s: Stage, playSound = true): boolean => {
    const st = computeParetoState(s);
    if (!st) return false;
    const { frontierDots, apex, tail, polyPts, sig } = st;
    const map = s.map;
    const mobile = innerWidth < 660;
    const act = mountAct(s, s.layer, 'uac-plot-pareto-crucible', 'uac-act-pareto-wrap', 0);
    act.dataset.recomputeSig = sig;
    act.dataset.stockControl = 'chart-0-pareto-frontier';

    const svg = makeActSvg(map);
    if (polyPts.length >= 2) {
      svg.append(makeSvgPolyline(polyPts, 'uac-svg-pareto-cleave'));
    }
    for (const fd of frontierDots) {
      const c = document.createElementNS(svgNs, 'circle');
      c.setAttribute('cx', fd.x.toFixed(1));
      c.setAttribute('cy', fd.y.toFixed(1));
      c.setAttribute('r', fd.key === apex.key ? '6.5' : '4');
      c.setAttribute('class', 'uac-svg-pareto-node');
      svg.append(c);
    }
    act.append(svg);

    const busy: Box[] = [];
    const sw = mobile ? 42 : 50;
    const sh = mobile ? 52 : 62;
    const slayerBox = seatNearDot(s, apex, sw, sh, busy);
    busy.push(slayerBox);
    const slayer = document.createElement('i');
    slayer.className = 'uac-act-pareto-slayer';
    slayer.dataset.action = 'pareto-slayer';
    if (tail.x < apex.x) slayer.dataset.flip = 'left';
    pos(slayer, slayerBox);

    const bw = mobile ? 25 : 26;
    const bh = mobile ? 46 : 54;
    const bladeBox = seatNearDot(
      s,
      { x: slayerBox.x + (tail.x < apex.x ? -8 : sw + 8), y: slayerBox.y + sh * 0.45 },
      bw,
      bh,
      busy,
    );
    busy.push(bladeBox);
    const blade = document.createElement('i');
    blade.className = 'uac-act-pareto-blade';
    blade.dataset.action = 'pareto-crucible';
    pos(blade, bladeBox);

    const ow = 26;
    const oh = 26;
    const orbBox = seatNearDot(s, tail, ow, oh, busy);
    busy.push(orbBox);
    const orb = document.createElement('i');
    orb.className = 'uac-act-pareto-orb';
    orb.dataset.action = 'pareto-orb';
    pos(orb, orbBox);

    const hw = cleanHw(apex.hw || apex.shortName);
    const apexY = formatYMetric(apex.yVal, map, zh);
    const apexConc = fmtConc(apex.conc);
    const tailX = formatXMetric(tail.xVal, map, zh);
    const labelAnchor = freePlotAnchor(s, busy);
    const caption = L(
      `PARETO ${hw} (${apexConc}) ${apexY} → ${tailX}`,
      `帕累托斩 ${hw} · ${apexConc} · ${apexY} → ${tailX}`,
    );
    const badge = stampStockBadge(
      makeBadge(map, labelAnchor.x, labelAnchor.y, caption, 'uac-badge-crucible'),
      `${apexConc}|${apexY}|${tailX}`,
    );
    badge.dataset.leaderX = String(Math.round(apex.x));
    badge.dataset.leaderY = String(Math.round(apex.y));

    const slayerTag = makeMonsterTag(
      map,
      mobile ? slayerBox.x + sw * 0.5 : Math.max(slayerBox.x + sw * 0.5, bladeBox.x + bw + 38),
      mobile ? slayerBox.y + sh : slayerBox.y + sh * 0.72,
      L('DOOM SLAYER', '毁灭战士'),
      'gold',
    );
    slayerTag.dataset.leaderX = String(Math.round(slayerBox.x + sw * 0.5));
    slayerTag.dataset.leaderY = String(Math.round(slayerBox.y + sh * 0.65));
    act.append(slayer, blade, orb, slayerTag, badge);
    layoutActBadges(s);
    armSpritePlot24(s, act);
    upsertCard(
      s,
      'uac-pareto-crucible-card',
      'crucible',
      L('PARETO CRUCIBLE CLEAVE', '帕累托裁决之刃'),
      caption,
    );
    if (playSound) announce(caption, 'powerup');
    return true;
  };

  const computePerfRulerState = (s: Stage) => {
    const map = s.map;
    const vis = stageVisibleRuns(s);
    if (vis.length < 2) return null;

    // Check if the visitor placed an iso-X ruler in stock (`g.perf-ruler`).
    const placedNodes = [...s.svg.querySelectorAll<SVGGElement>('g.perf-ruler')];
    const lastPlaced = placedNodes.at(-1) || null;
    const prLine = lastPlaced?.querySelector<SVGLineElement>('line.pr-line') || null;
    const prText = (
      lastPlaced?.querySelector<SVGTextElement>('.pr-text-ratio')?.textContent || ''
    ).trim();
    if (lastPlaced && prLine && prText) {
      const svgRect = s.svg.getBoundingClientRect();
      const lineRect = prLine.getBoundingClientRect();
      if (svgRect.width > 0 && lineRect.height >= 1) {
        const rx = (lineRect.left + lineRect.right) * 0.5 - svgRect.left;
        const ryTop = lineRect.top - svgRect.top;
        const ryBot = lineRect.bottom - svgRect.top;
        const matchEndpointDot = (
          epY: number,
          excludeHw?: string,
          excludeKey?: string,
        ): SectorDot => {
          let bestPathHw = '';
          let bestPathDy = Infinity;
          for (const pathItem of map.paths) {
            if (!pathItem.hw) continue;
            if (excludeHw && cleanHw(pathItem.hw) === excludeHw) continue;
            const iy = interpSeriesYAtX(pathItem.pts, rx);
            if (iy === null) continue;
            const dy = Math.abs(iy - epY);
            if (dy < bestPathDy) {
              bestPathDy = dy;
              bestPathHw = pathItem.hw;
            }
          }
          const seriesPool =
            bestPathHw && bestPathDy <= 28
              ? vis.filter((d) => cleanHw(d.hw) === cleanHw(bestPathHw))
              : [];
          const candPool =
            seriesPool.length > 0
              ? seriesPool
              : vis.filter(
                  (d) =>
                    (!excludeHw || cleanHw(d.hw) !== excludeHw) &&
                    (!excludeKey || d.key !== excludeKey),
                );
          const finalPool =
            candPool.length > 0 ? candPool : vis.filter((d) => d.key !== excludeKey);
          const rankedByEp = [...(finalPool.length > 0 ? finalPool : vis)].sort(
            (u, v) =>
              Math.hypot((u.x - rx) * 0.65, u.y - epY) - Math.hypot((v.x - rx) * 0.65, v.y - epY),
          );
          return rankedByEp[0] || vis[0]!;
        };
        const topDot = matchEndpointDot(ryTop);
        const botDot = matchEndpointDot(ryBot, cleanHw(topDot.hw), topDot.key);
        const lead = map.costMetric ? botDot : topDot;
        const runner = map.costMetric ? topDot : botDot;
        const ratio = prText.replace(/x$/i, '').trim() || '1.00';
        const zoomSig = s.svg.querySelector('.zoom-group')?.getAttribute('transform') || '';
        const sig = [
          'placed',
          placedNodes.length,
          ratio,
          Math.round(rx),
          Math.round(ryTop),
          Math.round(ryBot),
          map.xAxisTitle,
          map.yAxisTitle,
          zoomSig,
          lead.key,
          runner.key,
        ].join('|');
        return { lead, runner, ratio, sig };
      }
    }

    const pair = selectRunnerUpFromData(vis, map.costMetric, (d) => cleanHw(d.hw));
    if (!pair) return null;
    const { lead, runner } = pair;
    const rawRatio = map.costMetric
      ? dotMetricVal(runner) / Math.max(0.0001, dotMetricVal(lead))
      : dotMetricVal(lead) / Math.max(0.0001, dotMetricVal(runner));
    const ratio = formatStockPerfRatioNum(rawRatio);
    const zoomSig = s.svg.querySelector('.zoom-group')?.getAttribute('transform') || '';
    const sig = [
      'switch',
      map.xAxisTitle,
      map.yAxisTitle,
      Math.round(map.w),
      Math.round(map.h),
      zoomSig,
      vis.length,
      lead.key,
      Math.round(lead.x / 6),
      Math.round(lead.y / 6),
      lead.xVal.toFixed(4),
      lead.yVal.toFixed(4),
      runner.key,
      Math.round(runner.x / 6),
      Math.round(runner.y / 6),
      runner.xVal.toFixed(4),
      runner.yVal.toFixed(4),
    ].join('|');
    return { lead, runner, ratio, sig };
  };

  // Stock-Control Moment 2: [data-testid="scatter-perf-ruler"] — Cyberdemon locks a ΔX/ΔY targeting caliper between #1 leader and #2 runner-up.
  const triggerPerfRulerCyber = (s: Stage, playSound = true): boolean => {
    const st = computePerfRulerState(s);
    if (!st) return false;
    const { lead, runner, ratio, sig } = st;
    const map = s.map;
    const mobile = innerWidth < 660;
    const act = mountAct(s, s.layer, 'uac-plot-perfruler-cyber', 'uac-act-perfruler-wrap', 0);
    act.dataset.recomputeSig = sig;
    act.dataset.stockControl = 'scatter-perf-ruler';

    const svg = makeActSvg(map);
    svg.append(
      makeSvgLine(lead.x, lead.y, runner.x, lead.y, 'uac-svg-perfruler-leg'),
      makeSvgLine(runner.x, lead.y, runner.x, runner.y, 'uac-svg-perfruler-leg'),
      makeSvgLine(lead.x, lead.y, runner.x, runner.y, 'uac-svg-perfruler-beam'),
    );
    for (const pt of [lead, runner]) {
      const c = document.createElementNS(svgNs, 'circle');
      c.setAttribute('cx', pt.x.toFixed(1));
      c.setAttribute('cy', pt.y.toFixed(1));
      c.setAttribute('r', '5.5');
      c.setAttribute('class', 'uac-svg-pareto-node');
      svg.append(c);
    }
    act.append(svg);

    const busy: Box[] = [];
    const cw = mobile ? 38 : 44;
    const ch = mobile ? 46 : 54;
    const cyberBox = seatNearDot(s, lead, cw, ch, busy);
    busy.push(cyberBox);
    const cyber = document.createElement('i');
    cyber.className = 'uac-act-perfruler-cyber';
    cyber.dataset.action = 'perfruler-cyber';
    if (runner.x < lead.x) cyber.dataset.flip = 'left';
    pos(cyber, cyberBox);

    const orbBox = seatNearDot(s, runner, 26, 26, busy);
    busy.push(orbBox);
    const orb = document.createElement('i');
    orb.className = 'uac-act-perfruler-orb';
    orb.dataset.action = 'perfruler-orb';
    pos(orb, orbBox);

    const leadHw = cleanHw(lead.hw || lead.shortName);
    const runHw = cleanHw(runner.hw || runner.shortName);
    const leadY = formatYMetric(lead.yVal, map, zh);
    const runY = formatYMetric(runner.yVal, map, zh);
    const leadConc = fmtConc(lead.conc);
    const labelAnchor = freePlotAnchor(s, busy);
    const caption = L(
      `RULER ${ratio}x · ${leadHw} (${leadConc}) ${leadY} vs ${runHw} ${runY}`,
      `标尺 ${ratio}x · ${leadHw} (${leadConc}) ${leadY} vs ${runHw} ${runY}`,
    );
    const badge = stampStockBadge(
      makeBadge(map, labelAnchor.x, labelAnchor.y, caption, 'uac-badge-duel'),
      `${ratio}x|${leadConc}|${leadY}|${runY}`,
    );
    badge.dataset.leaderX = String(Math.round((lead.x + runner.x) * 0.5));
    badge.dataset.leaderY = String(Math.round((lead.y + runner.y) * 0.5));

    const cyberTag = makeMonsterTag(
      map,
      cyberBox.x + cw * 0.5,
      cyberBox.y + ch,
      L('CYBERDEMON', '机械恶魔'),
      'crimson',
    );
    act.append(cyber, orb, cyberTag, badge);
    layoutActBadges(s);
    armSpritePlot24(s, act);
    upsertCard(
      s,
      'uac-perfruler-cyber-card',
      'cyber',
      L('CYBERDEMON PERF RULER', '机械恶魔性能标尺'),
      caption,
    );
    if (playSound) announce(caption, 'rocket');
    return true;
  };

  const computeGpuLabelsState = (s: Stage) => {
    const map = s.map;
    const vis = stageVisibleRuns(s);
    if (vis.length < 2) return null;
    const better = (u: SectorDot, v: SectorDot) =>
      map.costMetric ? dotMetricVal(u) - dotMetricVal(v) : dotMetricVal(v) - dotMetricVal(u);
    const byGpusDesc = [...vis].sort((u, v) => {
      const diff = gpuCountOf(v) - gpuCountOf(u);
      return diff === 0 ? better(u, v) : diff;
    });
    const rack = byGpusDesc[0]!;
    const singleNodePool = vis.filter((d) => d.key !== rack.key && gpuCountOf(d) <= 8).sort(better);
    const lowGpuPool = [...vis]
      .filter((d) => d.key !== rack.key)
      .sort((u, v) => {
        const diff = gpuCountOf(u) - gpuCountOf(v);
        return diff === 0 ? better(u, v) : diff;
      });
    const node = singleNodePool[0] || lowGpuPool[0] || vis.at(-1)!;
    const zoomSig = s.svg.querySelector('.zoom-group')?.getAttribute('transform') || '';
    const sig = [
      map.xAxisTitle,
      map.yAxisTitle,
      Math.round(map.w),
      Math.round(map.h),
      zoomSig,
      map.dots.length,
      rack.key,
      gpuCountOf(rack),
      Math.round(rack.x / 6),
      Math.round(rack.y / 6),
      rack.xVal.toFixed(4),
      rack.yVal.toFixed(4),
      node.key,
      gpuCountOf(node),
      Math.round(node.x / 6),
      Math.round(node.y / 6),
      node.xVal.toFixed(4),
      node.yVal.toFixed(4),
    ].join('|');
    return { rack, node, rackGpu: gpuCountOf(rack), nodeGpu: gpuCountOf(node), sig };
  };

  // Stock-Control Moment 3: [data-testid="scatter-point-labels"] (# of GPUs Label) — Baron of Hell on max-GPU rack run bridged to Imp on single-node run.
  const triggerGpuLabelsBaron = (s: Stage, playSound = true): boolean => {
    const st = computeGpuLabelsState(s);
    if (!st) return false;
    const { rack, node, rackGpu, nodeGpu, sig } = st;
    const map = s.map;
    const mobile = innerWidth < 660;
    const act = mountAct(s, s.layer, 'uac-plot-gpulabels-baron', 'uac-act-gpulabels-wrap', 0);
    act.dataset.recomputeSig = sig;
    act.dataset.stockControl = 'scatter-point-labels';

    const svg = makeActSvg(map);
    svg.append(makeSvgLine(node.x, node.y, rack.x, rack.y, 'uac-svg-gpulabel-bridge'));
    for (const pt of [rack, node]) {
      const c = document.createElementNS(svgNs, 'circle');
      c.setAttribute('cx', pt.x.toFixed(1));
      c.setAttribute('cy', pt.y.toFixed(1));
      c.setAttribute('r', '5.5');
      c.setAttribute('class', 'uac-svg-pareto-node');
      svg.append(c);
    }
    act.append(svg);

    const busy: Box[] = [];
    const bw = mobile ? 40 : 46;
    const bh = mobile ? 48 : 56;
    const baronBox = seatNearDot(s, rack, bw, bh, busy);
    busy.push(baronBox);
    const baron = document.createElement('i');
    baron.className = 'uac-act-gpulabels-baron';
    baron.dataset.action = 'gpulabels-baron';
    if (node.x < rack.x) baron.dataset.flip = 'left';
    pos(baron, baronBox);

    const iw = mobile ? 28 : 30;
    const ih = mobile ? 34 : 36;
    const impBox = seatNearDot(s, node, iw, ih, busy);
    busy.push(impBox);
    const imp = document.createElement('i');
    imp.className = 'uac-act-gpulabels-imp';
    imp.dataset.action = 'gpulabels-imp';
    if (rack.x < node.x) imp.dataset.flip = 'left';
    pos(imp, impBox);

    const rackHw = cleanHw(rack.hw || rack.shortName);
    const nodeHw = cleanHw(node.hw || node.shortName);
    const rackY = formatYMetric(rack.yVal, map, zh);
    const nodeY = formatYMetric(node.yVal, map, zh);
    const rackConc = fmtConc(rack.conc);
    const labelAnchor = freePlotAnchor(s, busy);
    const caption = L(
      `RACK ${rackGpu}x GPU ${rackHw} (${rackConc}) ${rackY} vs ${nodeGpu}x ${nodeHw} ${nodeY}`,
      `机架 ${rackGpu}x GPU ${rackHw} (${rackConc}) ${rackY} vs ${nodeGpu}x ${nodeHw} ${nodeY}`,
    );
    const badge = stampStockBadge(
      makeBadge(map, labelAnchor.x, labelAnchor.y, caption, 'uac-badge-slayer'),
      `${rackGpu}|${rackConc}|${rackY}|${nodeGpu}|${nodeY}`,
    );
    badge.dataset.leaderX = String(Math.round(rack.x));
    badge.dataset.leaderY = String(Math.round(rack.y));

    const baronTag = makeMonsterTag(
      map,
      baronBox.x + bw * 0.5,
      baronBox.y + bh,
      L('BARON OF HELL', '地狱男爵'),
      'emerald',
    );
    act.append(baron, imp, baronTag, badge);
    layoutActBadges(s);
    armSpritePlot24(s, act);
    upsertCard(
      s,
      'uac-gpulabels-baron-card',
      'baron-ball',
      L('BARON RACK-SCALE BRIDGE', '地狱男爵机架跨度'),
      caption,
    );
    if (playSound) announce(caption, 'baron');
    return true;
  };

  const computeConcLabelsState = (s: Stage) => {
    const map = s.map;
    const vis = stageVisibleRuns(s);
    if (vis.length < 2) return null;
    const visLeader = selectVisibleLeader(vis, map.costMetric) || map.bestDot;
    const groups = new Map<string, SectorDot[]>();
    for (const d of vis) {
      if (d.conc <= 0) continue;
      const gk = `${d.hw}|${d.precision || ''}`;
      const arr = groups.get(gk) || [];
      arr.push(d);
      groups.set(gk, arr);
    }
    let chosenSeries: SectorDot[] = [];
    let bestScore = -1;
    for (const arr of groups.values()) {
      if (arr.length < 2) continue;
      const sorted = [...arr].sort((u, v) => u.conc - v.conc);
      const lo = sorted[0]!;
      const hi = sorted.at(-1)!;
      const spanRatio = hi.conc / Math.max(1, lo.conc);
      const score =
        spanRatio * 10 + arr.length + (cleanHw(hi.hw) === cleanHw(visLeader.hw) ? 8 : 0);
      if (score > bestScore && dist(lo, hi) >= 24) {
        bestScore = score;
        chosenSeries = sorted;
      }
    }
    if (chosenSeries.length < 2) {
      const byConc = [...vis].sort((u, v) => u.conc - v.conc);
      chosenSeries = [byConc[0]!, byConc.at(-1)!];
    }
    const lo = chosenSeries[0]!;
    const hi = chosenSeries.at(-1)!;
    const matchingRoofline = s.svg.querySelector<SVGPathElement>(
      `path.roofline-path[data-hw-key="${CSS.escape(hi.hw)}"]`,
    );
    const polyPts = sampleLiveSvgPath(
      s,
      matchingRoofline,
      [...chosenSeries].sort((u, v) => u.x - v.x).map((d) => ({ x: d.x, y: d.y })),
    );
    const zoomSig = s.svg.querySelector('.zoom-group')?.getAttribute('transform') || '';
    const sig = [
      map.xAxisTitle,
      map.yAxisTitle,
      Math.round(map.w),
      Math.round(map.h),
      zoomSig,
      map.dots.length,
      lo.key,
      lo.conc,
      Math.round(lo.x / 6),
      Math.round(lo.y / 6),
      lo.xVal.toFixed(4),
      lo.yVal.toFixed(4),
      hi.key,
      hi.conc,
      Math.round(hi.x / 6),
      Math.round(hi.y / 6),
      hi.xVal.toFixed(4),
      hi.yVal.toFixed(4),
    ].join('|');
    return { chosenSeries, lo, hi, polyPts, sig };
  };

  // Stock-Control Moment 4: [data-testid="scatter-concurrency-labels"] — Pain Elemental & Lost Soul trace the widest concurrency roofline from min C to max C.
  const triggerConcLabelsSwarm = (s: Stage, playSound = true): boolean => {
    const st = computeConcLabelsState(s);
    if (!st) return false;
    const { chosenSeries, lo, hi, polyPts, sig } = st;
    const map = s.map;
    const mobile = innerWidth < 660;
    const act = mountAct(s, s.layer, 'uac-plot-conclabels-swarm', 'uac-act-conclabels-wrap', 0);
    act.dataset.recomputeSig = sig;
    act.dataset.stockControl = 'scatter-concurrency-labels';

    const svg = makeActSvg(map);
    if (polyPts.length >= 2) {
      svg.append(makeSvgPolyline(polyPts, 'uac-svg-conc-swarm-track'));
    }
    for (const pt of chosenSeries) {
      const c = document.createElementNS(svgNs, 'circle');
      c.setAttribute('cx', pt.x.toFixed(1));
      c.setAttribute('cy', pt.y.toFixed(1));
      c.setAttribute('r', pt.key === hi.key || pt.key === lo.key ? '5.5' : '3.5');
      c.setAttribute('class', 'uac-svg-pareto-node');
      svg.append(c);
    }
    act.append(svg);

    const busy: Box[] = [];
    const pw = mobile ? 42 : 48;
    const ph = mobile ? 38 : 44;
    const painBox = seatNearDot(s, hi, pw, ph, busy);
    busy.push(painBox);
    const pain = document.createElement('i');
    pain.className = 'uac-act-conc-pain';
    pain.dataset.action = 'conclabels-pain';
    if (lo.x < hi.x) pain.dataset.flip = 'left';
    pos(pain, painBox);

    const lw = mobile ? 28 : 30;
    const lh = mobile ? 30 : 32;
    const soulBox = seatNearDot(s, lo, lw, lh, busy);
    busy.push(soulBox);
    const soul = document.createElement('i');
    soul.className = 'uac-act-conc-soul';
    soul.dataset.action = 'conclabels-soul';
    if (hi.x < lo.x) soul.dataset.flip = 'left';
    pos(soul, soulBox);

    const hw = cleanHw(hi.hw || hi.shortName);
    const loConc = fmtConc(lo.conc);
    const hiConc = fmtConc(hi.conc);
    const loY = formatYMetric(lo.yVal, map, zh);
    const hiY = formatYMetric(hi.yVal, map, zh);
    const labelAnchor = freePlotAnchor(s, busy);
    const caption = L(
      `SWARM ${hw} · ${loConc} (${loY}) → ${hiConc} (${hiY})`,
      `并发群 ${hw} · ${loConc} (${loY}) → ${hiConc} (${hiY})`,
    );
    const badge = stampStockBadge(
      makeBadge(map, labelAnchor.x, labelAnchor.y, caption, 'uac-badge-marauder'),
      `${loConc}|${loY}|${hiConc}|${hiY}`,
    );
    badge.dataset.leaderX = String(Math.round(hi.x));
    badge.dataset.leaderY = String(Math.round(hi.y));

    const painTag = makeMonsterTag(
      map,
      painBox.x + pw * 0.5,
      painBox.y + ph,
      L('PAIN ELEMENTAL', '痛苦元素'),
      'gold',
    );
    act.append(pain, soul, painTag, badge);
    layoutActBadges(s);
    armSpritePlot24(s, act);
    upsertCard(
      s,
      'uac-conclabels-swarm-card',
      'lost-soul',
      L('CONCURRENCY SWARM SPAN', '并发蜂群跨度'),
      caption,
    );
    if (playSound) announce(caption, 'plasma');
    return true;
  };

  const computeChipPriceState = (s: Stage, chipKey: string, priceOverride?: string) => {
    const map = s.map;
    const vis = stageVisibleRuns(s);
    if (vis.length === 0 || !isAnyCostAxisActive(map)) return null;
    const stem = normalizeHwStem(chipKey);
    if (!stem) return null;
    const inputEl = document.querySelector<HTMLInputElement>(
      `input[data-testid="cost-input-${CSS.escape(chipKey)}"]`,
    );
    const rawVal = (priceOverride ?? inputEl?.value ?? '').trim();
    const rateNum = Number(rawVal);
    if (!Number.isFinite(rateNum) || rateNum <= 0) return null;
    const matching = vis.filter((d) => {
      const dStem = normalizeHwStem(d.hw || d.shortName);
      return dStem === stem || dStem.startsWith(stem) || stem.startsWith(dStem);
    });
    if (matching.length === 0) return null;
    const sorted = rankVisibleRuns(matching, map.costMetric);
    const best = sorted[0]!;
    const seriesDots = matching
      .filter((d) => d.hw === best.hw && d.precision === best.precision)
      .sort((u, v) => u.x - v.x);
    const rooflineEl = s.svg.querySelector<SVGPathElement>(
      `path.roofline-path[data-hw-key="${CSS.escape(best.hw)}"]`,
    );
    const polyPts = sampleLiveSvgPath(
      s,
      rooflineEl,
      (seriesDots.length >= 2 ? seriesDots : matching.sort((u, v) => u.x - v.x)).map((d) => ({
        x: d.x,
        y: d.y,
      })),
    );
    const priceFmt = formatHoverValue(rateNum);
    const zoomSig = s.svg.querySelector('.zoom-group')?.getAttribute('transform') || '';
    const sig = [
      chipKey,
      priceFmt,
      map.xAxisTitle,
      map.yAxisTitle,
      Math.round(map.w),
      Math.round(map.h),
      zoomSig,
      map.dots.length,
      matching.length,
      best.key,
      Math.round(best.x / 6),
      Math.round(best.y / 6),
      best.xVal.toFixed(4),
      best.yVal.toFixed(4),
    ].join('|');
    return { best, matching, polyPts, rateNum, priceFmt, sig };
  };

  // Stock-Control Moment 5: input[data-testid^="cost-input-"] — Arch-Vile & Hellfire ignite the repriced chip's live cost roofline and top point.
  const triggerChipPriceArchvile = (
    s: Stage,
    chipKey: string,
    priceOverride?: string,
    playSound = true,
  ): boolean => {
    const st = computeChipPriceState(s, chipKey, priceOverride);
    if (!st) return false;
    const { best, polyPts, priceFmt, sig } = st;
    const map = s.map;
    const mobile = innerWidth < 660;
    const act = mountAct(s, s.layer, 'uac-plot-chipprice-archvile', 'uac-act-chipprice-wrap', 0);
    act.dataset.recomputeSig = sig;
    act.dataset.stockControl = `cost-input-${chipKey}`;
    act.dataset.chipKey = chipKey;
    act.dataset.priceVal = priceFmt;

    const svg = makeActSvg(map);
    if (polyPts.length >= 2) {
      svg.append(makeSvgPolyline(polyPts, 'uac-svg-chipprice-arc'));
    }
    const c = document.createElementNS(svgNs, 'circle');
    c.setAttribute('cx', best.x.toFixed(1));
    c.setAttribute('cy', best.y.toFixed(1));
    c.setAttribute('r', '6');
    c.setAttribute('class', 'uac-svg-pareto-node');
    svg.append(c);
    act.append(svg);

    const busy: Box[] = [];
    const vw = mobile ? 36 : 40;
    const vh = mobile ? 46 : 52;
    const vileBox = seatNearDot(s, best, vw, vh, busy);
    busy.push(vileBox);
    const vile = document.createElement('i');
    vile.className = 'uac-act-chipprice-vile';
    vile.dataset.action = 'chipprice-archvile';
    if (best.x > map.area.x + map.area.w * 0.62) vile.dataset.flip = 'left';
    pos(vile, vileBox);

    const fw = mobile ? 26 : 30;
    const fh = mobile ? 34 : 38;
    const flameBox = seatNearDot(
      s,
      { x: best.x, y: Math.max(map.area.y + fh * 0.6, best.y - 8) },
      fw,
      fh,
      busy,
    );
    busy.push(flameBox);
    const flame = document.createElement('i');
    flame.className = 'uac-act-chipprice-flame';
    flame.dataset.action = 'chipprice-flame';
    pos(flame, flameBox);

    const hw = cleanHw(best.hw || best.shortName || chipKey);
    const bestConc = fmtConc(best.conc);
    const bestY = formatYMetric(best.yVal, map, zh);
    const labelAnchor = freePlotAnchor(s, busy);
    const caption = L(
      `REPRICE ${hw} @ $${priceFmt}/hr · ${bestConc} → ${bestY}`,
      `${hw} $${priceFmt}/时 · ${bestConc} → ${bestY}`,
    );
    const badge = stampStockBadge(
      makeBadge(map, labelAnchor.x, labelAnchor.y, caption, 'uac-badge-costtier'),
      `$${priceFmt}|${bestConc}|${bestY}`,
    );
    badge.dataset.leaderX = String(Math.round(best.x));
    badge.dataset.leaderY = String(Math.round(best.y));

    const vileTag = makeMonsterTag(
      map,
      vileBox.x + vw * 0.5,
      vileBox.y + vh,
      L('ARCH-VILE', '大恶魔'),
      'gold',
    );
    act.append(vile, flame, vileTag, badge);
    layoutActBadges(s);
    armSpritePlot24(s, act);
    upsertCard(
      s,
      'uac-chipprice-archvile-card',
      'archvile',
      L('ARCH-VILE CHIP REPRICE', '大恶魔芯片重定价'),
      caption,
    );
    if (playSound) announce(caption, 'teleport');
    return true;
  };

  const retireActNode = (s: Stage, el: HTMLElement) => {
    const pid = el.dataset.testid;
    if (pid) {
      const t = s.actCleanup.get(pid);
      if (t) {
        clearTimeout(t);
        s.timers.delete(t);
        s.actCleanup.delete(pid);
      }
    }
    el.remove();
  };

  let activeStockMoment: StockMomentSpec = null;
  let modelSweepTargetLabel = '';
  let automapArmed = false;
  let spawnCubePrecision = '';
  let ripTearZoomLatched = false;
  let invulnPinTimer = 0;
  let invulnPinnedKey = '';
  let invulnPinnedHw = '';
  let invulnPinnedConc = 0;

  const hasSyncedNewMoment = () =>
    Boolean(
      modelSweepTargetLabel ||
      userCutLegendIds.size > 0 ||
      automapArmed ||
      spawnCubePrecision ||
      ripTearZoomLatched ||
      isStockSwitchOn('scatter-gradient-labels') ||
      ((invulnPinnedKey || invulnPinnedHw) && isStockSwitchOn('scatter-high-contrast')),
    );

  const readHiddenLegendCount = (_s: Stage): number =>
    userCutLegendIds.size > 0 ? userCutLegendIds.size : 0;

  const clearInvulnColormap = (s: Stage) => {
    s.svg.closest('figure')?.classList.remove('uac-invuln-figure');
    s.under.querySelectorAll('.uac-invuln-colormap').forEach((n) => n.remove());
    s.layer.querySelectorAll('.uac-invuln-colormap').forEach((n) => n.remove());
  };

  const computeBfgModelState = (s: Stage) => {
    const vis = stageVisibleRuns(s);
    if (!modelSweepTargetLabel || vis.length === 0) return null;
    const leaders = collectVisibleSeriesLeaders({ ...s.map, dots: vis });
    if (leaders.length === 0) return null;
    const topDot = leaders[0]!;
    const modelShort =
      (readModelButtonLabel() || modelSweepTargetLabel)
        .replace(/\s+\d+(?:\.\d+)?[BT]\b/i, '')
        .trim() || modelSweepTargetLabel;
    const topHw = cleanHw(topDot.hw || topDot.shortName);
    const topY = formatYMetric(topDot.yVal, s.map, zh);
    const sig = [
      modelShort,
      leaders.length,
      topDot.key,
      Math.round(topDot.x),
      Math.round(topDot.y),
      topY,
      s.map.xAxisTitle,
      s.map.yAxisTitle,
    ].join('|');
    return { leaders, topDot, modelShort, topHw, topY, sig };
  };

  const triggerBfgModelSweep = (s: Stage, playSound = true): boolean => {
    const st = computeBfgModelState(s);
    if (!st) return false;
    const { leaders, topDot, modelShort, topHw, topY, sig } = st;
    const map = s.map;
    const mobile = innerWidth < 660;
    const act = mountAct(s, s.layer, 'uac-plot-bfg-model', 'uac-act-bfg-model-wrap', 0, true);
    act.dataset.recomputeSig = sig;
    act.dataset.leaderCount = String(leaders.length);

    const svg = makeActSvg(map);
    const originX = clamp(topDot.x, map.area.x + 16, map.area.x + map.area.w - 16);
    const originY = clamp(topDot.y, map.area.y + 16, map.area.y + map.area.h - 16);
    for (const ld of leaders) {
      if (ld.key !== topDot.key) {
        svg.append(makeSvgLine(originX, originY, ld.x, ld.y, 'uac-svg-bfg-tracer'));
      }
      const c = document.createElementNS(svgNs, 'circle');
      c.setAttribute('cx', ld.x.toFixed(1));
      c.setAttribute('cy', ld.y.toFixed(1));
      c.setAttribute('r', ld.key === topDot.key ? '7' : '4.8');
      c.setAttribute('class', 'uac-svg-bfg-hit');
      svg.append(c);
    }
    act.append(svg);

    const busy: Box[] = [];
    const cw = mobile ? 46 : 56;
    const ch = mobile ? 28 : 34;
    const cannonBox = seatNearDot(s, topDot, cw, ch, busy);
    busy.push(cannonBox);
    const cannon = document.createElement('i');
    cannon.className = 'uac-act-bfg-cannon';
    cannon.dataset.action = 'bfg-model-cannon';
    pos(cannon, cannonBox);

    const orbTarget = leaders[Math.min(1, leaders.length - 1)] || topDot;
    const ow = mobile ? 42 : 52;
    const oh = mobile ? 36 : 44;
    const orbBox = seatNearDot(s, orbTarget, ow, oh, busy);
    busy.push(orbBox);
    const orb = document.createElement('i');
    orb.className = 'uac-act-bfg-orb';
    orb.dataset.action = 'bfg-model-orb';
    pos(orb, orbBox);

    const labelAnchor = freePlotAnchor(s, busy);
    const caption = L(
      `BFG9000 SWEEP // ${modelShort} · ${leaders.length} LEADERS · #1 ${topHw} ${topY}`,
      `BFG9000 射线扫射 // ${modelShort} · ${leaders.length} 条领跑线 · #1 ${topHw} ${topY}`,
    );
    const badge = stampStockBadge(
      makeBadge(map, labelAnchor.x, labelAnchor.y, caption, 'uac-badge-bfg'),
      `${modelShort}|${leaders.length}|${topHw}|${topY}`,
    );
    badge.dataset.leaderX = String(Math.round(topDot.x));
    badge.dataset.leaderY = String(Math.round(topDot.y));
    act.append(cannon, orb, badge);
    layoutActBadges(s);
    armSpritePlot24(s, act);
    if (playSound) announce(caption, 'nova');
    return true;
  };

  const computeChainsawFloorState = (s: Stage) => {
    const hiddenCount = readHiddenLegendCount(s);
    const vis = stageVisibleRuns(s);
    if (hiddenCount <= 0 || vis.length === 0) return null;
    const groups = new Map<string, SectorDot[]>();
    for (const d of vis) {
      const k = cleanHw(d.hw || d.shortName) || 'series';
      const arr = groups.get(k);
      if (arr) arr.push(d);
      else groups.set(k, [d]);
    }
    const multi = [...groups.entries()].filter(([, pts]) => pts.length >= 2);
    const chosenPool =
      multi.length > 0
        ? multi.sort((a, b) => {
            const bestA = Math.max(...a[1].map((d) => d.yVal || d.rate));
            const bestB = Math.max(...b[1].map((d) => d.yVal || d.rate));
            return s.map.costMetric ? bestA - bestB : bestB - bestA;
          })[0]![1]
        : vis;
    const sorted = [...chosenPool].sort((a, b) =>
      s.map.costMetric
        ? (b.yVal || b.rate) - (a.yVal || a.rate)
        : (a.yVal || a.rate) - (b.yVal || b.rate),
    );
    const floorDot = sorted[0]!;
    const peakDot = sorted.at(-1)!;
    const seriesHw = cleanHw(floorDot.hw || floorDot.shortName);
    const floorY = formatYMetric(floorDot.yVal, s.map, zh);
    const peakY = formatYMetric(peakDot.yVal, s.map, zh);
    const sig = [
      hiddenCount,
      seriesHw,
      floorDot.key,
      Math.round(floorDot.x),
      Math.round(floorDot.y),
      floorY,
      peakY,
      s.map.yAxisTitle,
    ].join('|');
    return { hiddenCount, chosenPool, floorDot, peakDot, seriesHw, floorY, peakY, sig };
  };

  const triggerChainsawSeriesFloor = (s: Stage, playSound = false): boolean => {
    const st = computeChainsawFloorState(s);
    if (!st) return false;
    const { hiddenCount, chosenPool, floorDot, peakDot, seriesHw, floorY, peakY, sig } = st;
    const map = s.map;
    const mobile = innerWidth < 660;
    const act = mountAct(
      s,
      s.layer,
      'uac-plot-chainsaw-floor',
      'uac-act-chainsaw-floor-wrap',
      0,
      true,
    );
    act.dataset.recomputeSig = sig;
    act.dataset.hiddenSeries = String(hiddenCount);

    const svg = makeActSvg(map);
    const orderedX = [...chosenPool].sort((a, b) => a.x - b.x);
    if (orderedX.length >= 2) {
      svg.append(makeSvgPolyline(orderedX, 'uac-svg-chainsaw-cut'));
    } else {
      svg.append(makeSvgLine(peakDot.x, peakDot.y, floorDot.x, floorDot.y, 'uac-svg-chainsaw-cut'));
    }
    const c = document.createElementNS(svgNs, 'circle');
    c.setAttribute('cx', floorDot.x.toFixed(1));
    c.setAttribute('cy', floorDot.y.toFixed(1));
    c.setAttribute('r', '6.5');
    c.setAttribute('class', 'uac-svg-pareto-node');
    svg.append(c);
    act.append(svg);

    const busy: Box[] = [];
    const sw = mobile ? 44 : 54;
    const sh = mobile ? 28 : 34;
    const sawBox = seatNearDot(s, floorDot, sw, sh, busy);
    busy.push(sawBox);
    const saw = document.createElement('i');
    saw.className = 'uac-act-chainsaw-floor';
    saw.dataset.action = 'chainsaw-series-floor';
    if (peakDot.x < floorDot.x) saw.dataset.flip = 'left';
    pos(saw, sawBox);

    const labelAnchor = freePlotAnchor(s, busy);
    const caption = L(
      `CHAINSAW FLOOR // ${seriesHw} LOWEST ${floorY} vs ${peakY} (${hiddenCount} HIDDEN)`,
      `电锯切底 // ${seriesHw} 最低实测 ${floorY} 对比 ${peakY}（已隐 ${hiddenCount} 线）`,
    );
    const badge = stampStockBadge(
      makeBadge(map, labelAnchor.x, labelAnchor.y, caption, 'uac-badge-chainsaw'),
      `${seriesHw}|${floorY}|${peakY}|${hiddenCount}`,
    );
    badge.dataset.leaderX = String(Math.round(floorDot.x));
    badge.dataset.leaderY = String(Math.round(floorDot.y));
    act.append(saw, badge);
    layoutActBadges(s);
    armSpritePlot24(s, act);
    if (playSound) announce(caption, 'saw');
    return true;
  };
  forwardChainsawFloor = (st) => {
    triggerChainsawSeriesFloor(st, false);
  };

  const computeInvulnPinState = (s: Stage) => {
    const vis = stageVisibleRuns(s);
    if (
      (!invulnPinnedKey && !invulnPinnedHw) ||
      !isStockSwitchOn('scatter-high-contrast') ||
      vis.length === 0
    ) {
      return null;
    }
    const pinDot =
      vis.find((d) => d.key === invulnPinnedKey) ||
      vis.find(
        (d) =>
          cleanHw(d.hw) === invulnPinnedHw && (!invulnPinnedConc || d.conc === invulnPinnedConc),
      ) ||
      vis.find((d) => cleanHw(d.hw) === invulnPinnedHw) ||
      null;
    if (!pinDot) return null;
    const pinHw = cleanHw(pinDot.hw || pinDot.shortName);
    const pinConc = fmtConc(pinDot.conc);
    const pinY = formatYMetric(pinDot.yVal, s.map, zh);
    const seriesPts = vis.filter((d) => cleanHw(d.hw) === cleanHw(pinDot.hw));
    const xs = (seriesPts.length > 0 ? seriesPts : [pinDot]).map((d) => d.x);
    const ys = (seriesPts.length > 0 ? seriesPts : [pinDot]).map((d) => d.y);
    const padX = 28;
    const padY = 24;
    const bandLeft = Math.round(
      clamp(Math.min(...xs) - padX, s.map.area.x + 2, s.map.area.x + s.map.area.w - 44),
    );
    const bandRight = Math.round(
      clamp(Math.max(...xs) + padX, bandLeft + 42, s.map.area.x + s.map.area.w - 2),
    );
    const bandTop = Math.round(
      clamp(Math.min(...ys) - padY, s.map.area.y + 2, s.map.area.y + s.map.area.h - 44),
    );
    const bandBottom = Math.round(
      clamp(Math.max(...ys) + padY, bandTop + 42, s.map.area.y + s.map.area.h - 2),
    );
    const sig = [
      pinDot.key,
      Math.round(pinDot.x),
      Math.round(pinDot.y),
      pinY,
      pinConc,
      s.map.yAxisTitle,
    ].join('|');
    return {
      pinDot,
      pinHw,
      pinConc,
      pinY,
      band: { x: bandLeft, y: bandTop, w: bandRight - bandLeft, h: bandBottom - bandTop },
      sig,
    };
  };

  const triggerInvulnPinnedRun = (s: Stage, playSound = false): boolean => {
    const st = computeInvulnPinState(s);
    if (!st) {
      clearInvulnColormap(s);
      return false;
    }
    const { pinDot, pinHw, pinConc, pinY, band, sig } = st;
    const map = s.map;
    const mobile = innerWidth < 660;

    clearInvulnColormap(s);
    s.svg.closest('figure')?.classList.add('uac-invuln-figure');
    const act = mountAct(s, s.layer, 'uac-plot-invuln-pin', 'uac-act-invuln-pin-wrap', 0, true);
    act.dataset.recomputeSig = sig;
    act.dataset.colormapInverted = 'true';

    const cmap = document.createElement('div');
    cmap.className = 'uac-invuln-colormap no-export';
    cmap.dataset.testid = 'uac-invuln-colormap';
    cmap.style.left = `${band.x}px`;
    cmap.style.top = `${band.y}px`;
    cmap.style.width = `${band.w}px`;
    cmap.style.height = `${band.h}px`;
    act.append(cmap);

    const svg = makeActSvg(map);
    const halo = document.createElementNS(svgNs, 'circle');
    halo.setAttribute('cx', pinDot.x.toFixed(1));
    halo.setAttribute('cy', pinDot.y.toFixed(1));
    halo.setAttribute('r', mobile ? '15' : '19');
    halo.setAttribute('class', 'uac-svg-invuln-halo');
    svg.append(
      halo,
      makeSvgLine(band.x, pinDot.y, band.x + band.w, pinDot.y, 'uac-svg-invuln-ray'),
      makeSvgLine(pinDot.x, band.y, pinDot.x, band.y + band.h, 'uac-svg-invuln-ray'),
    );
    act.append(svg);

    const busy: Box[] = [];
    const iw = mobile ? 36 : 42;
    const ih = mobile ? 36 : 42;
    const sphereBox = seatNearDot(s, pinDot, iw, ih, busy);
    busy.push(sphereBox);
    const sphere = document.createElement('i');
    sphere.className = 'uac-act-invuln-sphere';
    sphere.dataset.action = 'invuln-pin-sphere';
    pos(sphere, sphereBox);

    const labelAnchor = freePlotAnchor(s, busy);
    const concBit = pinDot.conc > 0 ? ` (${pinConc})` : '';
    const caption = L(
      `INVULNERABILITY // PINNED ${pinHw}${concBit} · ${pinY}`,
      `无敌神球反相 // 锁定 ${pinHw}${concBit} · ${pinY}`,
    );
    const badge = stampStockBadge(
      makeBadge(map, labelAnchor.x, labelAnchor.y, caption, 'uac-badge-invuln'),
      `${pinHw}|${pinConc}|${pinY}`,
    );
    badge.dataset.leaderX = String(Math.round(pinDot.x));
    badge.dataset.leaderY = String(Math.round(pinDot.y));
    act.append(sphere, badge);
    layoutActBadges(s);
    armSpritePlot24(s, act);
    if (playSound) announce(caption, 'secret');
    return true;
  };

  const computeAutomapState = (s: Stage) => {
    const vis = stageVisibleRuns(s);
    if (!automapArmed || vis.length === 0) return null;
    const groups = new Map<string, SectorDot[]>();
    for (const d of vis) {
      const k = `${cleanHw(d.hw || d.shortName)}|${d.precision || ''}`;
      const arr = groups.get(k);
      if (arr) arr.push(d);
      else groups.set(k, [d]);
    }
    const seriesList = [...groups.entries()]
      .map(([k, pts]) => ({
        key: k,
        pts: [...pts].sort((a, b) => a.x - b.x),
        best: Math.max(...pts.map((p) => p.yVal || p.rate)),
      }))
      .sort((a, b) => (s.map.costMetric ? a.best - b.best : b.best - a.best));
    let linedefCount = 0;
    for (const sr of seriesList) {
      linedefCount += Math.max(1, sr.pts.length - 1);
    }
    const topDot = selectVisibleLeader(vis, s.map.costMetric) || s.map.bestDot;
    const topHw = cleanHw(topDot.hw || topDot.shortName);
    const topY = formatYMetric(topDot.yVal, s.map, zh);
    const sig = [
      linedefCount,
      seriesList.length,
      vis.length,
      topDot.key,
      Math.round(topDot.x),
      Math.round(topDot.y),
      topY,
      s.map.xAxisTitle,
      s.map.yAxisTitle,
    ].join('|');
    return { seriesList, linedefCount, topDot, topHw, topY, sig };
  };

  const triggerAutomapVector = (s: Stage, playSound = true): boolean => {
    const st = computeAutomapState(s);
    if (!st) return false;
    const { seriesList, linedefCount, topDot, topHw, topY, sig } = st;
    const map = s.map;
    const mobile = innerWidth < 660;
    const act = mountAct(s, s.layer, 'uac-plot-automap', 'uac-act-automap-wrap', 0, true);
    act.dataset.recomputeSig = sig;
    act.dataset.linedefs = String(linedefCount);

    const svg = makeActSvg(map);
    const stepX = Math.max(48, Math.round(map.area.w / 6));
    const stepY = Math.max(44, Math.round(map.area.h / 5));
    for (let gx = map.area.x + stepX; gx < map.area.x + map.area.w - 8; gx += stepX) {
      svg.append(
        makeSvgLine(gx, map.area.y + 2, gx, map.area.y + map.area.h - 2, 'uac-svg-automap-grid'),
      );
    }
    for (let gy = map.area.y + stepY; gy < map.area.y + map.area.h - 8; gy += stepY) {
      svg.append(
        makeSvgLine(map.area.x + 2, gy, map.area.x + map.area.w - 2, gy, 'uac-svg-automap-grid'),
      );
    }
    seriesList.slice(0, 18).forEach((sr, idx) => {
      const cls =
        idx === 0
          ? 'uac-svg-automap-red'
          : idx <= Math.max(2, Math.floor(seriesList.length * 0.45))
            ? 'uac-svg-automap-yellow'
            : 'uac-svg-automap-brown';
      if (sr.pts.length >= 2) {
        svg.append(makeSvgPolyline(sr.pts, cls));
      }
    });
    for (const d of map.dots.slice(0, 28)) {
      const tri = document.createElementNS(svgNs, 'polygon');
      tri.setAttribute(
        'points',
        `${d.x.toFixed(1)},${(d.y - 4.5).toFixed(1)} ${(d.x - 4).toFixed(1)},${(d.y + 3.5).toFixed(1)} ${(d.x + 4).toFixed(1)},${(d.y + 3.5).toFixed(1)}`,
      );
      tri.setAttribute('class', 'uac-svg-automap-thing');
      svg.append(tri);
    }
    const ax = clamp(topDot.x, map.area.x + 16, map.area.x + map.area.w - 16);
    const ay = clamp(topDot.y, map.area.y + 16, map.area.y + map.area.h - 16);
    svg.append(
      makeSvgLine(ax - 11, ay, ax + 11, ay, 'uac-svg-automap-arrow'),
      makeSvgLine(ax + 11, ay, ax + 4, ay - 6, 'uac-svg-automap-arrow'),
      makeSvgLine(ax + 11, ay, ax + 4, ay + 6, 'uac-svg-automap-arrow'),
      makeSvgLine(ax - 11, ay, ax - 15, ay - 4, 'uac-svg-automap-arrow'),
      makeSvgLine(ax - 11, ay, ax - 15, ay + 4, 'uac-svg-automap-arrow'),
    );
    act.append(svg);

    const busy: Box[] = [];
    const mw = mobile ? 38 : 46;
    const mh = mobile ? 26 : 32;
    const scannerBox = seatNearDot(s, topDot, mw, mh, busy);
    busy.push(scannerBox);
    const scanner = document.createElement('i');
    scanner.className = 'uac-act-automap-scanner';
    scanner.dataset.action = 'automap-scanner';
    pos(scanner, scannerBox);

    const labelAnchor = freePlotAnchor(s, busy);
    const caption = L(
      `TAB AUTOMAP // ${linedefCount} LINEDEFS · ${seriesList.length} SERIES · #1 ${topHw} ${topY}`,
      `TAB 自动地图 // ${linedefCount} 条线段 · ${seriesList.length} 条序列 · #1 ${topHw} ${topY}`,
    );
    const badge = stampStockBadge(
      makeBadge(map, labelAnchor.x, labelAnchor.y, caption, 'uac-badge-automap'),
      `${linedefCount}|${seriesList.length}|${topHw}|${topY}`,
    );
    badge.dataset.leaderX = String(Math.round(topDot.x));
    badge.dataset.leaderY = String(Math.round(topDot.y));
    act.append(scanner, badge);
    layoutActBadges(s);
    armSpritePlot24(s, act);
    if (playSound) announce(caption, 'secret');
    return true;
  };

  const computeSpawnCubeState = (s: Stage) => {
    const vis = stageVisibleRuns(s);
    if (!spawnCubePrecision || vis.length === 0) return null;
    const activePrecs = readActivePrecisions();
    const targetPrec = spawnCubePrecision.toUpperCase();
    if (activePrecs.length > 0 && !activePrecs.some((p) => p.includes(targetPrec))) {
      return null;
    }
    const matching = vis.filter((d) => (d.precision || '').toUpperCase().includes(targetPrec));
    const pool = matching.length > 0 ? matching : vis;
    const sorted = rankVisibleRuns(pool, s.map.costMetric);
    const leadDot = sorted[0]!;
    const leadHw = cleanHw(leadDot.hw || leadDot.shortName);
    const leadY = formatYMetric(leadDot.yVal, s.map, zh);
    const sig = [
      targetPrec,
      pool.length,
      leadDot.key,
      Math.round(leadDot.x),
      Math.round(leadDot.y),
      leadY,
      s.map.yAxisTitle,
    ].join('|');
    return { targetPrec, pool, leadDot, leadHw, leadY, sig };
  };

  const triggerSpawnCubePrecision = (s: Stage, playSound = true): boolean => {
    const st = computeSpawnCubeState(s);
    if (!st) return false;
    const { targetPrec, pool, leadDot, leadHw, leadY, sig } = st;
    const map = s.map;
    const mobile = innerWidth < 660;
    const act = mountAct(s, s.layer, 'uac-plot-spawncube', 'uac-act-spawncube-wrap', 0, true);
    act.dataset.recomputeSig = sig;
    act.dataset.precisionAdded = targetPrec;

    const svg = makeActSvg(map);
    const launchX = clamp(map.area.x + map.area.w - 18, map.area.x + 24, map.w - 8);
    const launchY = clamp(map.area.y + 18, 8, map.area.y + map.area.h - 24);
    const midX = (launchX + leadDot.x) * 0.5;
    const midY = Math.max(map.area.y + 10, Math.min(launchY, leadDot.y) - 34);
    const pathEl = document.createElementNS(svgNs, 'path');
    pathEl.setAttribute(
      'd',
      `M ${launchX.toFixed(1)} ${launchY.toFixed(1)} Q ${midX.toFixed(1)} ${midY.toFixed(1)} ${leadDot.x.toFixed(1)} ${leadDot.y.toFixed(1)}`,
    );
    pathEl.setAttribute('class', 'uac-svg-spawncube-arc');
    svg.append(pathEl);
    for (const pt of pool.slice(0, 6)) {
      const c = document.createElementNS(svgNs, 'circle');
      c.setAttribute('cx', pt.x.toFixed(1));
      c.setAttribute('cy', pt.y.toFixed(1));
      c.setAttribute('r', pt.key === leadDot.key ? '6.5' : '4.2');
      c.setAttribute('class', 'uac-svg-pareto-node');
      svg.append(c);
    }
    act.append(svg);

    const busy: Box[] = [];
    const cw = mobile ? 32 : 38;
    const ch = mobile ? 32 : 38;
    const cubeBox = seatNearDot(s, leadDot, cw, ch, busy);
    busy.push(cubeBox);
    const cube = document.createElement('i');
    cube.className = 'uac-act-spawncube';
    cube.dataset.action = 'spawncube-boss';
    pos(cube, cubeBox);

    const fw = mobile ? 28 : 34;
    const fh = mobile ? 34 : 42;
    const fireTarget = pool[Math.min(1, pool.length - 1)] || leadDot;
    const fireBox = seatNearDot(s, fireTarget, fw, fh, busy);
    busy.push(fireBox);
    const flame = document.createElement('i');
    flame.className = 'uac-act-spawnfire';
    flame.dataset.action = 'spawncube-fire';
    pos(flame, fireBox);

    const labelAnchor = freePlotAnchor(s, busy);
    const caption = L(
      `SPAWN CUBE // +${targetPrec} ${leadHw} · ${leadY} (${pool.length} RUNS)`,
      `罪恶之像魔方 // +${targetPrec} ${leadHw} · ${leadY}（${pool.length} 个实测）`,
    );
    const badge = stampStockBadge(
      makeBadge(map, labelAnchor.x, labelAnchor.y, caption, 'uac-badge-spawncube'),
      `${targetPrec}|${leadHw}|${leadY}|${pool.length}`,
    );
    badge.dataset.leaderX = String(Math.round(leadDot.x));
    badge.dataset.leaderY = String(Math.round(leadDot.y));
    act.append(cube, flame, badge);
    layoutActBadges(s);
    armSpritePlot24(s, act);
    if (playSound) announce(caption, 'teleport');
    return true;
  };

  const computeRipTearState = (s: Stage) => {
    const gradOn = isStockSwitchOn('scatter-gradient-labels');
    const vis = stageVisibleRuns(s);
    if ((!ripTearZoomLatched && !gradOn) || vis.length < 2) return null;
    const topDot = selectVisibleLeader(vis, s.map.costMetric) || s.map.bestDot;
    const sameSeries = vis
      .filter((d) => cleanHw(d.hw) === cleanHw(topDot.hw))
      .sort((a, b) => a.x - b.x);
    const spanPool = sameSeries.length >= 2 ? sameSeries : [...vis].sort((a, b) => a.x - b.x);
    const startDot = spanPool[0]!;
    const endDot = spanPool.at(-1)!;
    const leadHw = cleanHw(topDot.hw || topDot.shortName);
    const leadY = formatYMetric(topDot.yVal, s.map, zh);
    const endTarget = endDot.key === topDot.key ? startDot : endDot;
    const tailY = formatYMetric(endTarget.yVal, s.map, zh);
    const sig = [
      gradOn ? 'grad' : 'zoom',
      vis.length,
      topDot.key,
      Math.round(topDot.x),
      Math.round(topDot.y),
      Math.round(endTarget.x),
      Math.round(endTarget.y),
      leadY,
      tailY,
      s.map.xAxisTitle,
      s.map.yAxisTitle,
    ].join('|');
    return { topDot, endTarget, leadHw, leadY, tailY, visibleCount: vis.length, sig };
  };

  const triggerRipAndTearZoom = (s: Stage, playSound = true): boolean => {
    const st = computeRipTearState(s);
    if (!st) return false;
    const { topDot, endTarget, leadHw, leadY, tailY, visibleCount, sig } = st;
    const map = s.map;
    const mobile = innerWidth < 660;
    const act = mountAct(s, s.layer, 'uac-plot-riptear-span', 'uac-act-riptear-wrap', 0, true);
    act.dataset.recomputeSig = sig;
    act.dataset.visiblePoints = String(visibleCount);

    const svg = makeActSvg(map);
    const gx = Math.round(Math.min(topDot.x, endTarget.x));
    const gy = Math.round(Math.min(topDot.y, endTarget.y));
    const gw = Math.max(28, Math.round(Math.abs(endTarget.x - topDot.x)));
    const gh = Math.max(24, Math.round(Math.abs(endTarget.y - topDot.y)));
    const rect = document.createElementNS(svgNs, 'rect');
    rect.setAttribute('x', String(clamp(gx, map.area.x + 2, map.area.x + map.area.w - 30)));
    rect.setAttribute('y', String(clamp(gy, map.area.y + 2, map.area.y + map.area.h - 26)));
    rect.setAttribute('width', String(Math.min(gw, map.area.w - 8)));
    rect.setAttribute('height', String(Math.min(gh, map.area.h - 8)));
    rect.setAttribute('class', 'uac-svg-riptear-gate');
    svg.append(
      rect,
      makeSvgLine(topDot.x, topDot.y, endTarget.x, endTarget.y, 'uac-svg-riptear-slash'),
      makeSvgLine(
        topDot.x,
        clamp(topDot.y + 10, map.area.y + 4, map.area.y + map.area.h - 4),
        endTarget.x,
        clamp(endTarget.y - 10, map.area.y + 4, map.area.y + map.area.h - 4),
        'uac-svg-riptear-slash',
      ),
    );
    act.append(svg);

    const busy: Box[] = [];
    const fw = mobile ? 38 : 48;
    const fh = mobile ? 28 : 36;
    const fistBox = seatNearDot(s, topDot, fw, fh, busy);
    busy.push(fistBox);
    const fist = document.createElement('i');
    fist.className = 'uac-act-riptear-fist';
    fist.dataset.action = 'riptear-berserk-fist';
    if (endTarget.x < topDot.x) fist.dataset.flip = 'left';
    pos(fist, fistBox);

    const sw = mobile ? 36 : 44;
    const sh = mobile ? 32 : 40;
    const slayerBox = seatNearDot(s, endTarget, sw, sh, busy);
    busy.push(slayerBox);
    const slayer = document.createElement('i');
    slayer.className = 'uac-act-riptear-slayer';
    slayer.dataset.action = 'riptear-slayer';
    if (topDot.x < endTarget.x) slayer.dataset.flip = 'left';
    pos(slayer, slayerBox);

    const labelAnchor = freePlotAnchor(s, busy);
    const caption = L(
      `RIP AND TEAR // ${leadHw} ${leadY} → ${tailY} (${visibleCount} PTS)`,
      `狂暴撕裂 // ${leadHw} ${leadY} → ${tailY}（${visibleCount} 个实测）`,
    );
    const badge = stampStockBadge(
      makeBadge(map, labelAnchor.x, labelAnchor.y, caption, 'uac-badge-riptear'),
      `${leadHw}|${leadY}|${tailY}|${visibleCount}`,
    );
    badge.dataset.leaderX = String(Math.round(topDot.x));
    badge.dataset.leaderY = String(Math.round(topDot.y));
    act.append(fist, slayer, badge);
    layoutActBadges(s);
    armSpritePlot24(s, act);
    if (playSound) announce(caption, 'punch');
    return true;
  };

  const syncStockControlMoments = (s: Stage, playSound = false) => {
    const bfgModelEl = s.layer.querySelector<HTMLElement>('[data-testid="uac-plot-bfg-model"]');
    if (modelSweepTargetLabel) {
      const st = computeBfgModelState(s);
      if (st && (!bfgModelEl || bfgModelEl.dataset.recomputeSig !== st.sig)) {
        triggerBfgModelSweep(s, !bfgModelEl && playSound);
      } else if (!st && bfgModelEl) {
        retireActNode(s, bfgModelEl);
      }
    } else if (bfgModelEl) {
      retireActNode(s, bfgModelEl);
    }

    const sawFloorEl = s.layer.querySelector<HTMLElement>(
      '[data-testid="uac-plot-chainsaw-floor"]',
    );
    if (readHiddenLegendCount(s) > 0) {
      const st = computeChainsawFloorState(s);
      if (st && (!sawFloorEl || sawFloorEl.dataset.recomputeSig !== st.sig)) {
        triggerChainsawSeriesFloor(s, false);
      } else if (!st && sawFloorEl) {
        retireActNode(s, sawFloorEl);
      }
    } else if (sawFloorEl) {
      retireActNode(s, sawFloorEl);
    }

    const invulnPinEl = s.layer.querySelector<HTMLElement>('[data-testid="uac-plot-invuln-pin"]');
    if ((invulnPinnedKey || invulnPinnedHw) && isStockSwitchOn('scatter-high-contrast')) {
      const st = computeInvulnPinState(s);
      if (!st) {
        if (invulnPinEl) retireActNode(s, invulnPinEl);
        clearInvulnColormap(s);
      } else if (!invulnPinEl || invulnPinEl.dataset.recomputeSig !== st.sig) {
        triggerInvulnPinnedRun(s, false);
      }
    } else if (invulnPinEl || s.layer.querySelector('.uac-invuln-colormap')) {
      if (invulnPinEl) retireActNode(s, invulnPinEl);
      clearInvulnColormap(s);
    }

    const automapEl = s.layer.querySelector<HTMLElement>('[data-testid="uac-plot-automap"]');
    if (automapArmed) {
      const st = computeAutomapState(s);
      if (st && (!automapEl || automapEl.dataset.recomputeSig !== st.sig)) {
        triggerAutomapVector(s, false);
      } else if (!st && automapEl) {
        retireActNode(s, automapEl);
      }
    } else if (automapEl) {
      retireActNode(s, automapEl);
    }

    const spawnCubeEl = s.layer.querySelector<HTMLElement>('[data-testid="uac-plot-spawncube"]');
    if (spawnCubePrecision) {
      const st = computeSpawnCubeState(s);
      if (!st) {
        spawnCubePrecision = '';
        if (spawnCubeEl) retireActNode(s, spawnCubeEl);
      } else if (!spawnCubeEl || spawnCubeEl.dataset.recomputeSig !== st.sig) {
        triggerSpawnCubePrecision(s, false);
      }
    } else if (spawnCubeEl) {
      retireActNode(s, spawnCubeEl);
    }

    const ripTearEl = s.layer.querySelector<HTMLElement>('[data-testid="uac-plot-riptear-span"]');
    if (ripTearZoomLatched || isStockSwitchOn('scatter-gradient-labels')) {
      const st = computeRipTearState(s);
      if (!st) {
        if (ripTearEl) retireActNode(s, ripTearEl);
      } else if (!ripTearEl || ripTearEl.dataset.recomputeSig !== st.sig) {
        triggerRipAndTearZoom(s, false);
      }
    } else if (ripTearEl) {
      retireActNode(s, ripTearEl);
    }
    const paretoEl = s.layer.querySelector<HTMLElement>('[data-testid="uac-plot-pareto-crucible"]');
    if (paretoEl) {
      if (isStockSwitchOn('chart-0-pareto-frontier')) {
        const st = computeParetoState(s);
        if (!st) retireActNode(s, paretoEl);
        else if (paretoEl.dataset.recomputeSig !== st.sig) {
          triggerParetoCrucible(s, false);
        }
      } else {
        retireActNode(s, paretoEl);
      }
    }
    const rulerEl = s.layer.querySelector<HTMLElement>('[data-testid="uac-plot-perfruler-cyber"]');
    if (rulerEl) {
      if (isStockSwitchOn('scatter-perf-ruler')) {
        const st = computePerfRulerState(s);
        if (!st) retireActNode(s, rulerEl);
        else if (rulerEl.dataset.recomputeSig !== st.sig) {
          triggerPerfRulerCyber(s, false);
        }
      } else {
        retireActNode(s, rulerEl);
      }
    } else if (isStockSwitchOn('scatter-perf-ruler')) {
      const st = computePerfRulerState(s);
      if (st?.sig.startsWith('placed|')) {
        triggerPerfRulerCyber(s, false);
      }
    }
    const gpuEl = s.layer.querySelector<HTMLElement>('[data-testid="uac-plot-gpulabels-baron"]');
    if (gpuEl) {
      if (isStockSwitchOn('scatter-point-labels')) {
        const st = computeGpuLabelsState(s);
        if (!st) retireActNode(s, gpuEl);
        else if (gpuEl.dataset.recomputeSig !== st.sig) {
          triggerGpuLabelsBaron(s, false);
        }
      } else {
        retireActNode(s, gpuEl);
      }
    }
    const concEl = s.layer.querySelector<HTMLElement>('[data-testid="uac-plot-conclabels-swarm"]');
    if (concEl) {
      if (isStockSwitchOn('scatter-concurrency-labels')) {
        const st = computeConcLabelsState(s);
        if (!st) retireActNode(s, concEl);
        else if (concEl.dataset.recomputeSig !== st.sig) {
          triggerConcLabelsSwarm(s, false);
        }
      } else {
        retireActNode(s, concEl);
      }
    }
    const cacoEl = s.layer.querySelector<HTMLElement>('[data-testid="uac-plot-parallel-caco"]');
    if (cacoEl) {
      if (isStockSwitchOn('scatter-parallelism-labels')) {
        const st = computeParallelCacoState(s);
        if (!st) retireActNode(s, cacoEl);
        else if (cacoEl.dataset.recomputeSig !== st.sig) {
          triggerParallelCaco(s, false);
        }
      } else {
        retireActNode(s, cacoEl);
      }
    }
    const priceEl = s.layer.querySelector<HTMLElement>(
      '[data-testid="uac-plot-chipprice-archvile"]',
    );
    if (priceEl) {
      const ck = priceEl.dataset.chipKey || '';
      const st = ck ? computeChipPriceState(s, ck) : null;
      if (!st) {
        retireActNode(s, priceEl);
      } else if (priceEl.dataset.recomputeSig !== st.sig) {
        triggerChipPriceArchvile(s, ck, undefined, false);
      }
    }
    const marauderEl = s.layer.querySelector<HTMLElement>('[data-testid="uac-plot-chip-marauder"]');
    if (marauderEl) {
      if (s.map.dots.length === 0) {
        retireActNode(s, marauderEl);
      } else {
        const hint = marauderEl.dataset.pickedHint || '';
        const fullN = hint.replaceAll(/[^a-z0-9]/gi, '').toLowerCase();
        const shortN = fullN.slice(0, 10);
        const ex = fullN ? s.map.dots.filter((d) => normDotChipHay(d).includes(fullN)) : [];
        const mt =
          ex.length > 0
            ? ex
            : shortN
              ? s.map.dots.filter((d) => {
                  const hy = normDotChipHay(d);
                  return (
                    hy.includes(shortN) ||
                    shortN.includes(d.hw.split('_')[0]?.toLowerCase() || '__')
                  );
                })
              : [];
        const pl = mt.length > 0 ? mt : s.map.dots;
        const tgt = [...pl].sort((a, b) => (b.yVal || b.rate) - (a.yVal || a.rate))[0];
        const sig = tgt ? `${tgt.key}|${Math.round(tgt.x)}|${Math.round(tgt.y)}|${pl.length}` : '';
        if (!sig) retireActNode(s, marauderEl);
        else if (marauderEl.dataset.recomputeSig !== sig) {
          triggerChipMarauder(s, hint, false);
        }
      }
    }

    if (!activeStockMoment) return;

    if (activeStockMoment.kind === 'pareto') {
      if (!isStockSwitchOn('chart-0-pareto-frontier')) {
        activeStockMoment = fallbackActiveStockSwitch();
        return;
      }
      const st = computeParetoState(s);
      const cur = s.layer.querySelector<HTMLElement>('[data-testid="uac-plot-pareto-crucible"]');
      if (!st) {
        if (cur) retireActNode(s, cur);
      } else if (!cur || cur.dataset.recomputeSig !== st.sig) {
        triggerParetoCrucible(s, playSound);
      }
      return;
    }

    if (activeStockMoment.kind === 'perfruler') {
      if (!isStockSwitchOn('scatter-perf-ruler')) {
        activeStockMoment = fallbackActiveStockSwitch();
        return;
      }
      const st = computePerfRulerState(s);
      const cur = s.layer.querySelector<HTMLElement>('[data-testid="uac-plot-perfruler-cyber"]');
      if (!st) {
        if (cur) retireActNode(s, cur);
      } else if (!cur || cur.dataset.recomputeSig !== st.sig) {
        triggerPerfRulerCyber(s, playSound);
      }
      return;
    }

    if (activeStockMoment.kind === 'gpulabels') {
      if (!isStockSwitchOn('scatter-point-labels')) {
        activeStockMoment = fallbackActiveStockSwitch();
        return;
      }
      const st = computeGpuLabelsState(s);
      const cur = s.layer.querySelector<HTMLElement>('[data-testid="uac-plot-gpulabels-baron"]');
      if (!st) {
        if (cur) retireActNode(s, cur);
      } else if (!cur || cur.dataset.recomputeSig !== st.sig) {
        triggerGpuLabelsBaron(s, playSound);
      }
      return;
    }

    if (activeStockMoment.kind === 'conclabels') {
      if (!isStockSwitchOn('scatter-concurrency-labels')) {
        activeStockMoment = fallbackActiveStockSwitch();
        return;
      }
      const st = computeConcLabelsState(s);
      const cur = s.layer.querySelector<HTMLElement>('[data-testid="uac-plot-conclabels-swarm"]');
      if (!st) {
        if (cur) retireActNode(s, cur);
      } else if (!cur || cur.dataset.recomputeSig !== st.sig) {
        triggerConcLabelsSwarm(s, playSound);
      }
      return;
    }

    if (activeStockMoment.kind === 'parallelcaco') {
      if (!isStockSwitchOn('scatter-parallelism-labels')) {
        activeStockMoment = fallbackActiveStockSwitch();
        return;
      }
      const st = computeParallelCacoState(s);
      const cur = s.layer.querySelector<HTMLElement>('[data-testid="uac-plot-parallel-caco"]');
      if (!st) {
        if (cur) retireActNode(s, cur);
      } else if (!cur || cur.dataset.recomputeSig !== st.sig) {
        triggerParallelCaco(s, playSound);
      }
      return;
    }

    if (activeStockMoment.kind === 'chipprice') {
      const ck = activeStockMoment.chipKey;
      const st = computeChipPriceState(s, ck);
      const cur = s.layer.querySelector<HTMLElement>('[data-testid="uac-plot-chipprice-archvile"]');
      if (!st) {
        if (cur) retireActNode(s, cur);
        activeStockMoment = fallbackActiveStockSwitch();
      } else if (!cur || cur.dataset.recomputeSig !== st.sig) {
        triggerChipPriceArchvile(s, ck, undefined, false);
      }
    }
  };

  const draw = (s: Stage, map: SectorMap) => {
    zh = isZh();
    s.map = map;
    rememberSeriesPaths(s, map);
    if (map.dominated.length > 0) s.lastDominated = map.dominated;
    if (s.legendState.size === 0) {
      s.legendState = readLegend(s);
      for (const [id, on] of s.legendState) if (!on) s.everHidden.add(id);
    }

    for (const actor of s.actors) {
      actor.el.getAnimations().forEach((anim) => {
        if ((anim as CSSAnimation).animationName) return;
        anim.cancel();
      });
    }

    const a = map.area,
      p = map.peak,
      mobile = innerWidth < 660,
      width = mobile ? 36 : 52;

    const sizes: [number, number][] = [
      [width, width], // 0: doomguy status portrait beside #1 peak
      [width, width + 2], // 1: cacodemon gliding on upper Pareto frontier
      [Math.round(width * 0.84), width + 2], // 2: imp climbing #2 competing curve
      [mobile ? 38 : 52, mobile ? 34 : 46], // 3: pinky charging right along X-axis
      [mobile ? 40 : 54, mobile ? 44 : 58], // 4: cyberdemon straddling the Pareto knee
      [mobile ? 34 : 44, mobile ? 40 : 50], // 5: revenant jumping between runner-up curves
      [mobile ? 28 : 35, mobile ? 42 : 54], // 6: full-body DOOMguy marine running the frontier
    ];

    const d3z = (s.svg as unknown as { __zoom?: { k?: number; x?: number; y?: number } }).__zoom;
    const zTransform = s.svg.querySelector('.zoom-group')?.getAttribute('transform') || '';
    const z = d3z
      ? `${zTransform}|${(d3z.k ?? 1).toFixed(3)}:${Math.round(d3z.x ?? 0)}:${Math.round(d3z.y ?? 0)}`
      : zTransform;

    const isEmptySector =
      performance.now() >= s.suppressEmptyUntil &&
      map.bars.length === 0 &&
      map.dots.length === 0 &&
      (map.hasPointLayer || map.paths.length === 0);

    const wall = s.layer.querySelector<HTMLElement>('.uac-wall')!;

    if (isEmptySector) {
      s.layer.dataset.emptySector = 'true';
      // Dismiss any active moment in layer or under while the zoom window has zero points.
      for (const host of [s.layer, s.under]) {
        for (const actEl of host.querySelectorAll<HTMLElement>(':scope > .uac-act')) {
          const pid = actEl.dataset.testid;
          if (pid) {
            const t = s.actCleanup.get(pid);
            if (t) {
              clearTimeout(t);
              s.timers.delete(t);
              s.actCleanup.delete(pid);
            }
          }
          actEl.remove();
        }
      }
      s.layer.querySelector<SVGSVGElement>(':scope > svg.uac-label-leaders')?.remove();
      s.layer
        .querySelectorAll(
          '.uac-loot,.uac-barrel-prop,.uac-soulsphere-prop,.uac-skirmish-bolt,.uac-fx,[class^="uac-fx-barrel-"]',
        )
        .forEach((e) => e.remove());
      s.iconWallUntil = 0;
      syncIconWallBackdrop(s, map);
      if (wall) wall.style.display = 'none';

      // Stage all seven cast members in a clean floor line-up inside the plot clip, never overlapping each other or stock plaques.
      const clipLeft = Math.max(4, Math.round(a.x + 6));
      const clipRight = Math.max(clipLeft + 140, Math.round(Math.min(map.w - 4, a.x + a.w - 6)));
      const availW = Math.max(120, clipRight - clipLeft);
      const sumBaseW = sizes.reduce((acc, [w]) => acc + w, 0);
      const minGap = mobile ? 5 : 12;
      const scale =
        sumBaseW + minGap * 6 > availW
          ? Math.max(0.56, (availW - minGap * 6) / Math.max(1, sumBaseW))
          : 1;
      const scaledSizes = sizes.map(
        ([w, h]) =>
          [Math.max(16, Math.floor(w * scale)), Math.max(18, Math.floor(h * scale))] as const,
      );
      const totalActorW = scaledSizes.reduce((acc, [w]) => acc + w, 0);
      const gap = Math.min(mobile ? 12 : 24, Math.max(4, Math.floor((availW - totalActorW) / 6)));
      const spanW = totalActorW + gap * 6;
      const startX = Math.round(clipLeft + Math.max(0, (availW - spanW) * 0.5));
      const maxActorH = Math.max(...scaledSizes.map(([, h]) => h));
      let floorY = Math.round(Math.min(map.h - 4, map.axisY - 2));
      // If a stock issue plaque sits at the bottom of the plot, step above it while staying inside the plot clip.
      const floorBand: Box = {
        x: startX,
        y: floorY - maxActorH,
        w: spanW,
        h: maxActorH,
      };
      for (const plaque of map.annotations) {
        if (overlapArea(floorBand, plaque) > 0 && plaque.y - 6 - maxActorH >= a.y + 28) {
          floorY = Math.round(plaque.y - 6);
        }
      }

      let curX = startX;
      s.actors.forEach((actor, i) => {
        const [w, h] = scaledSizes[i]!;
        const bx = Math.round(clamp(curX, clipLeft, Math.max(clipLeft, clipRight - w)));
        const by = Math.round(clamp(floorY - h, Math.max(4, a.y + 4), Math.max(4, floorY - h)));
        const b: Box = { x: bx, y: by, w, h };
        curX = bx + w + gap;
        delete actor.el.dataset.crowded;
        delete actor.el.dataset.charge;
        actor.box = b;
        posActor(actor.el, b);
        actor.el.style.width = `${w}px`;
        actor.el.style.height = `${h}px`;
      });

      let plate = s.layer.querySelector<HTMLElement>('[data-testid="uac-empty-sector-plate"]');
      if (!plate) {
        plate = document.createElement('div');
        plate.className = 'uac-empty-sector-plate no-export';
        plate.dataset.testid = 'uac-empty-sector-plate';
        plate.setAttribute('aria-hidden', 'true');
        s.layer.append(plate);
      }
      plate.textContent = L('NO CONTACTS IN SECTOR', '扇区无目标信号');
      const pr = plate.getBoundingClientRect();
      const pw = Math.min(availW, Math.max(120, Math.ceil(pr.width || plate.offsetWidth || 176)));
      const ph = Math.max(20, Math.ceil(pr.height || plate.offsetHeight || 22));
      const px = Math.round(
        clamp(a.x + (a.w - pw) * 0.5, clipLeft, Math.max(clipLeft, clipRight - pw)),
      );
      let py = Math.round(
        clamp(
          floorY - maxActorH - ph - 10,
          Math.max(6, a.y + 8),
          Math.max(6, floorY - maxActorH - ph - 4),
        ),
      );
      const checkPlaque = (bx: number, by: number) => {
        const cand: Box = { x: bx, y: by, w: pw, h: ph };
        return (
          map.annotations.some((ob) => overlapArea(cand, ob) > 0) ||
          s.actors.some((ac) => overlapArea(cand, ac.box) > 0)
        );
      };
      if (checkPlaque(px, py)) {
        for (
          let ty = Math.round(floorY - maxActorH - ph - 6);
          ty >= Math.round(a.y + 8);
          ty -= 10
        ) {
          if (!checkPlaque(px, ty)) {
            py = ty;
            break;
          }
        }
      }
      pos(plate, { x: px, y: py });

      s.zoomSig = z;
      face(s);
      ensureTacticalBay(s);
      return;
    }

    delete s.layer.dataset.emptySector;
    s.layer.querySelector('[data-testid="uac-empty-sector-plate"]')?.remove();
    if (wall) wall.style.display = '';

    const traces = collectVisibleTraces(map);
    const tracks = buildLineTracks(map);
    const beat = s.patrolBeat;
    const raidSecond = beat % 5 === 3;

    const portraitRawX = p.x < a.x + sizes[0][0] + 12 ? p.x + 10 : p.x - sizes[0][0] - 8;
    const portraitRawY = p.y - sizes[0][1] * 0.35;
    const box0 = clampActor(map, portraitRawX, portraitRawY, sizes[0][0], sizes[0][1]);

    const pinkyMinX = Math.max(2, Math.round(a.x + 2));
    const pinkyMaxX = Math.max(pinkyMinX, Math.round(a.x + a.w - sizes[3][0] - 2));
    const pinkyBaseX = pingPong(tracks.axisXs, beat) ?? a.x + a.w * 0.24;
    let box3: Box = {
      x: Math.round(clamp(pinkyBaseX - sizes[3][0] * 0.5, pinkyMinX, pinkyMaxX)),
      y: Math.max(2, Math.round(map.axisY - sizes[3][1])),
      w: sizes[3][0],
      h: sizes[3][1],
    };
    if (boxOverlapRatio(box3, box0) > 0.16) {
      for (let step = 0; step <= 10; step++) {
        const tryX = Math.round(pinkyMinX + ((pinkyMaxX - pinkyMinX) * step) / 10);
        const cand: Box = { x: tryX, y: box3.y, w: box3.w, h: box3.h };
        if (boxOverlapRatio(cand, box0) <= 0.16) {
          box3 = cand;
          break;
        }
      }
    }

    const placedCastBoxes: Box[] = [box0, box3];
    const takenTracePts: XY[] = [];
    const hasPinnedPanel = Boolean(document.querySelector('[data-testid="point-details-panel"]'));
    const pinnedShadowDot =
      s.lastPin && (hasPinnedPanel || performance.now() - s.lastPinAt < 15000)
        ? map.dots.find((d) => d.key === s.lastPin!.key) || s.lastPin
        : null;
    let box1: Box;
    if (pinnedShadowDot) {
      s.actorSeries[1] = pinnedShadowDot.hw;
      takenTracePts.push(pinnedShadowDot);
      const cacoSeat = seat(map, pinnedShadowDot, sizes[1][0], sizes[1][1], [
        ...placedCastBoxes,
        {
          x: pinnedShadowDot.x - 16,
          y: pinnedShadowDot.y - 16,
          w: 32,
          h: 32,
        },
      ]);
      box1 = { x: cacoSeat.x, y: cacoSeat.y, w: sizes[1][0], h: sizes[1][1] };
    } else {
      const pick1 = pickSeriesTracePoint(
        map,
        traces,
        s.actorSeries[1] || '',
        0,
        beat + 2,
        sizes[1][0],
        sizes[1][1],
        s.actors[1]?.box,
        takenTracePts,
        placedCastBoxes,
      );
      s.actorSeries[1] = pick1.hw;
      takenTracePts.push(pick1.pt);
      box1 = anchorActorToPoint(map, pick1.pt, sizes[1][0], sizes[1][1]);
    }
    placedCastBoxes.push(box1);

    const pick2 = pickSeriesTracePoint(
      map,
      traces,
      s.actorSeries[2] || '',
      1,
      beat + 3,
      sizes[2][0],
      sizes[2][1],
      s.actors[2]?.box,
      takenTracePts,
      placedCastBoxes,
    );
    s.actorSeries[2] = pick2.hw;
    takenTracePts.push(pick2.pt);
    const box2 = anchorActorToPoint(map, pick2.pt, sizes[2][0], sizes[2][1]);
    placedCastBoxes.push(box2);

    const pick4 = pickSeriesTracePoint(
      map,
      traces,
      s.actorSeries[4] || '',
      2,
      beat,
      sizes[4][0],
      sizes[4][1],
      s.actors[4]?.box,
      takenTracePts,
      placedCastBoxes,
    );
    s.actorSeries[4] = pick4.hw;
    takenTracePts.push(pick4.pt);
    const box4 = anchorActorToPoint(map, pick4.pt, sizes[4][0], sizes[4][1]);
    placedCastBoxes.push(box4);

    const pick5 = pickSeriesTracePoint(
      map,
      traces,
      s.actorSeries[5] || '',
      3,
      beat + 1,
      sizes[5][0],
      sizes[5][1],
      s.actors[5]?.box,
      takenTracePts,
      placedCastBoxes,
    );
    s.actorSeries[5] = pick5.hw;
    takenTracePts.push(pick5.pt);
    const box5 = anchorActorToPoint(map, pick5.pt, sizes[5][0], sizes[5][1]);
    placedCastBoxes.push(box5);

    const pick6 = pickSeriesTracePoint(
      map,
      traces,
      raidSecond ? '' : s.actorSeries[6] || '',
      raidSecond ? 4 : 5,
      beat + 5,
      sizes[6][0],
      sizes[6][1],
      s.actors[6]?.box,
      takenTracePts,
      placedCastBoxes,
    );
    s.actorSeries[6] = pick6.hw;
    takenTracePts.push(pick6.pt);
    const box6 = anchorActorToPoint(map, pick6.pt, sizes[6][0], sizes[6][1]);
    placedCastBoxes.push(box6);

    const boxes: Box[] = [box0, box1, box2, box3, box4, box5, box6];

    const used: Box[] = [];
    s.actors.forEach((actor, i) => {
      const [w, h] = sizes[i];
      const b = boxes[i]!;
      delete actor.el.dataset.crowded;
      actor.box = b;
      posActor(actor.el, b);
      actor.el.style.width = `${w}px`;
      actor.el.style.height = `${h}px`;
    });
    face(s);
    if (s.layer.querySelector('.uac-act-badge, .uac-monster-tag')) {
      queueLabelLayout(s);
    }

    const wallH = Math.round(clamp(a.h * 0.14, 28, 51));
    let wallY = Math.round(a.y + a.h * 0.64);
    for (let tryY = wallY; tryY >= a.y + 4; tryY -= 8) {
      const wb: Box = { x: a.x + 2, y: tryY, w: 10, h: wallH };
      if (!map.blocked.some((o) => hits(wb, o)) && !used.some((o) => hits(wb, o))) {
        wallY = tryY;
        break;
      }
    }
    pos(wall, { x: a.x + 2, y: wallY });
    wall.style.height = `${wallH}px`;

    const keptLoot = new Set<HTMLElement>();
    for (const [i, d] of map.costs.slice(0, 2).entries()) {
      const b = seatPickup(map, d, 24, 24, used);
      if (b.crowded) continue;
      const file = ['medikit.webp', 'armour.webp'][i];
      let el = s.layer.querySelector<HTMLImageElement>(`img.uac-loot[data-loot-slot="${i}"]`);
      if (!el) {
        el = document.createElement('img');
        el.alt = '';
        el.className = 'uac-loot';
        el.dataset.lootSlot = String(i);
        el.src = root + file;
        s.layer.append(el);
      }
      pos(el, b);
      used.push(b);
      keptLoot.add(el);
    }
    for (const el of s.layer.querySelectorAll<HTMLElement>('.uac-loot')) {
      if (!keptLoot.has(el)) el.remove();
    }

    // Seat animated Soulsphere orb right beside the #1 energy-efficiency (lowest J/tok / best tok/MW) run.
    let keptSoul = false;
    const soulPick = findSoulsphereDot(map);
    if (soulPick && map.dots.length > 0) {
      const sw = 24;
      const sb = seatPickup(map, soulPick.dot, sw, sw, used);
      if (!sb.crowded) {
        let orb = s.layer.querySelector<HTMLElement>(':scope > .uac-soulsphere-prop');
        if (!orb) {
          orb = document.createElement('i');
          orb.className = 'uac-soulsphere-prop';
          orb.dataset.prop = 'soulsphere';
          s.layer.append(orb);
        }
        pos(orb, sb);
        used.push(sb);
        keptSoul = true;
      }
    }
    if (!keptSoul) {
      s.layer.querySelectorAll(':scope > .uac-soulsphere-prop').forEach((e) => e.remove());
    }

    // Seat bubbling green toxic barrels on dominated points at rest (both 1440 and 390), preferring a multi-point series so pinning next to a barrel triggers same-series chain detonation.
    const keptBarrels = new Set<HTMLElement>();
    const seriesCounts = new Map<string, number>();
    for (const d of map.dots) {
      const sk = `${d.hw}|${d.precision || ''}`;
      seriesCounts.set(sk, (seriesCounts.get(sk) || 0) + 1);
    }
    const barrelRatePool = map.dots.filter((d) => d.rate > 0);
    const lowestRateDot =
      barrelRatePool.length > 0
        ? [...barrelRatePool].sort((u, v) => u.rate - v.rate)[0]
        : map.dots.length > 0
          ? [...map.dots].sort((u, v) =>
              map.costMetric
                ? (v.yVal || v.rate) - (u.yVal || u.rate)
                : (u.yVal || u.rate) - (v.yVal || v.rate),
            )[0]
          : null;
    const rawBarrelPool = map.dominated.length > 0 ? map.dominated : map.dots.slice(-2);
    const preferredChainDot =
      rawBarrelPool.find(
        (d) =>
          !d.joulesIsMeasured &&
          d.key !== map.bestDot.key &&
          d.key !== lowestRateDot?.key &&
          (seriesCounts.get(`${d.hw}|${d.precision || ''}`) || 0) >= 3,
      ) ||
      rawBarrelPool.find(
        (d) =>
          d.key !== map.bestDot.key &&
          d.key !== lowestRateDot?.key &&
          (seriesCounts.get(`${d.hw}|${d.precision || ''}`) || 0) >= 3,
      ) ||
      rawBarrelPool.find(
        (d) =>
          d.key !== map.bestDot.key &&
          d.key !== lowestRateDot?.key &&
          (seriesCounts.get(`${d.hw}|${d.precision || ''}`) || 0) >= 2,
      );
    const barrelPool = preferredChainDot
      ? [preferredChainDot, ...rawBarrelPool.filter((d) => d.key !== preferredChainDot.key)]
      : rawBarrelPool;
    if (barrelPool.length > 0) {
      const firstIdx = 0;
      const secondIdx = Math.min(
        barrelPool.length - 1,
        Math.max(firstIdx + 1, Math.floor(barrelPool.length * 0.65)),
      );
      const picks =
        barrelPool.length > 1
          ? [barrelPool[firstIdx], barrelPool[secondIdx]]
          : [barrelPool[firstIdx]];
      picks.filter(Boolean).forEach((d, idx) => {
        const bw = 34;
        const bh = 31;
        const bx = Math.round(
          clamp(d.x - bw * 0.5, a.x + 2, Math.max(a.x + 2, a.x + a.w - bw - 2)),
        );
        const by = Math.round(clamp(d.y - bh + 4, a.y + 2, Math.max(a.y + 2, a.y + a.h - bh - 2)));
        const b: Box = { x: bx, y: by, w: bw, h: bh };
        used.push(b);
        let barrel = s.layer.querySelector<HTMLElement>(
          `:scope > .uac-barrel-prop[data-barrel-slot="${idx}"]`,
        );
        if (!barrel) {
          barrel = document.createElement('i');
          barrel.className = `uac-barrel-${idx} uac-barrel-prop`;
          barrel.dataset.prop = 'barrel';
          barrel.dataset.barrelSlot = String(idx);
          s.layer.append(barrel);
        }
        barrel.dataset.anchorKey = d.key;
        barrel.dataset.seriesKey = `${d.hw}|${d.precision || ''}`;
        barrel.dataset.dotX = String(Math.round(d.x));
        barrel.dataset.dotY = String(Math.round(d.y));
        pos(barrel, b);
        keptBarrels.add(barrel);
      });
    }
    for (const el of s.layer.querySelectorAll<HTMLElement>(':scope > .uac-barrel-prop')) {
      if (!keptBarrels.has(el)) el.remove();
    }

    const unverifiedBase = s.layer.querySelector<HTMLElement>(
      ':scope > [data-chart-cast]:not([data-sprite-held="1s"]), :scope > .uac-loot:not([data-sprite-held="1s"]), :scope > .uac-soulsphere-prop:not([data-sprite-held="1s"]), :scope > .uac-barrel-prop:not([data-sprite-held="1s"])',
    );
    if (unverifiedBase && s.layer.dataset.baseVerifyPending !== '1') {
      s.layer.dataset.baseVerifyPending = '1';
      scheduleSpriteVerification(s, s.layer);
      after(s, 1120, () => {
        delete s.layer.dataset.baseVerifyPending;
      });
    }

    ensureTacticalBay(s);
    syncIconWallBackdrop(s, map);
    if (performance.now() < s.legendWatchUntil) {
      syncLegend(s, s.pendingAllowSaw);
    }

    const svgWidthChanged = s.prevMapW > 0 && Math.abs(map.w - s.prevMapW) >= 4;
    s.prevMapW = map.w;
    const zoomChanged = s.zoomSig !== null && z !== s.zoomSig && !svgWidthChanged;
    if (zoomChanged && map.dots.length > 0) {
      const now = performance.now();
      s.zoomCooldownUntil = now + 900;
      charge(s);
      if (
        now - s.lastZoomActAt > 1100 &&
        now - s.lastPinAt > 1500 &&
        !ripTearZoomLatched &&
        !s.layer.querySelector(`${STOCK_MOMENT_SELECTOR},[data-testid="uac-plot-chainsaw-floor"]`)
      ) {
        s.lastZoomActAt = now;
        enqueueAct(s, () => triggerTailCaliper(s, false));
      }
    }
    s.zoomSig = z;

    if (map.dots.length > 0) {
      const curSeq = readSequenceLabel();
      const topDot = map.bestDot;
      if (!s.seqSig) {
        s.seqSig = curSeq;
        s.seqLeaderPt = { ...topDot };
      } else if (curSeq !== s.seqSig) {
        const prevSeq = s.seqSig;
        const prevSeqLead = s.seqLeaderPt;
        s.seqSig = curSeq;
        s.seqLeaderPt = { ...topDot };
        if (!s.layer.querySelector(STOCK_MOMENT_SELECTOR)) {
          triggerMancubusPlot(s, topDot, prevSeqLead, `${prevSeq} ↔ ${curSeq}`, true);
        }
      }

      if (topDot.hw) {
        const peakChip = cleanHw(topDot.hw);
        if (!s.leaderHw) {
          s.leaderHw = peakChip;
          s.leaderPt = { ...topDot };
        } else if (peakChip === s.leaderHw) {
          s.leaderPt = { ...topDot };
        } else {
          const oldHw = s.leaderHw;
          const oldPt = s.leaderPt;
          s.leaderHw = peakChip;
          s.leaderPt = { ...topDot };
          s.grin = performance.now() + 2800;
          face(s);
          if (
            performance.now() >= s.zoomCooldownUntil &&
            !s.everHidden.has(topDot.hw) &&
            !s.layer.querySelector(
              `[data-testid="uac-plot-archvile"],[data-testid="uac-plot-parallel-caco"],[data-testid="uac-plot-sku-champion"],[data-testid="uac-plot-costtier-armor"],[data-testid="uac-plot-run-mastermind"],[data-testid="uac-plot-changelog-pinky"],[data-testid="uac-plot-chip-marauder"],[data-testid="uac-plot-preset-keycard"],[data-testid="uac-plot-chainsaw-floor"],${STOCK_MOMENT_SELECTOR}`,
            )
          ) {
            triggerFrontierDuel(s, oldPt, oldHw, topDot, true);
          }
        }
      }

      // Keep Chaingunner steepest-slope endpoints locked to live D3 dot coordinates if an axis/scale redraw finishes after mount.
      const liveChaingun = s.layer.querySelector<HTMLElement>(
        '[data-testid="uac-plot-chaingun-slope"]',
      );
      if (liveChaingun && map.dots.length >= 2) {
        const curAxisSig = `${map.xAxisTitle}|${map.yAxisTitle}`;
        const ka = liveChaingun.dataset.segKeyA || '';
        const kb = liveChaingun.dataset.segKeyB || '';
        const prevCoords = liveChaingun.dataset.segCoords || '';
        const da = map.dots.find((d) => d.key === ka);
        const db = map.dots.find((d) => d.key === kb);
        const curCoords =
          da && db
            ? `${Math.round(da.x)},${Math.round(da.y)},${Math.round(db.x)},${Math.round(db.y)}`
            : '';
        if (liveChaingun.dataset.axisSig !== curAxisSig || !curCoords || curCoords !== prevCoords) {
          triggerChaingunSlope(s, false);
        }
      }
    }

    syncStockControlMoments(s);
    if (s.layer.querySelector('.uac-act-badge, .uac-monster-tag')) {
      queueLabelLayout(s);
    } else {
      s.layer.querySelector(':scope > svg.uac-label-leaders')?.remove();
    }
  };

  const resize = new ResizeObserver(() => {
    clearTimeout(refreshTimer);
    refreshTimer = window.setTimeout(queue, 90);
  });
  const refresh = () => {
    queued = 0;
    if (dead || document.hidden) return;
    for (const s of stages.values()) if (!s.svg.isConnected || forced.matches) retire(s);
    if (forced.matches || Object.hasOwn(document.documentElement.dataset, 'inferencexEmbed'))
      return;
    if (document.querySelector('[data-testid="inference-results-table"]')) {
      tableCrucibleActive = true;
      syncTableCrucibleDom(false);
    } else if (tableCrucibleActive) {
      clearTableCrucible(Boolean(document.querySelector(graphs)));
    }
    const measured: {
      svg: SVGSVGElement;
      hostEl: HTMLElement;
      r: DOMRect;
      parentRect: DOMRect;
      map: SectorMap;
    }[] = [];
    for (const svg of document.querySelectorAll<SVGSVGElement>(graphs)) {
      const hostEl = svg.parentElement;
      if (!hostEl || svg.closest('[id$="-export"],[hidden],.uac-game')) continue;
      const r = svg.getBoundingClientRect();
      if (!r.width || r.width < 95) continue;
      const parentRect = hostEl.getBoundingClientRect();
      const map = sectorMap(svg);
      if (!map) continue;
      measured.push({ svg, hostEl, r, parentRect, map });
    }
    for (const { svg, hostEl, r, parentRect, map } of measured) {
      let s = stages.get(svg);
      if (!s) {
        hostEl.classList.add('uac-sector-host');
        const under = document.createElement('div');
        under.className = 'uac-sector-under no-export';
        under.setAttribute('aria-hidden', 'true');
        svg.before(under);

        const layer = document.createElement('div');
        layer.className = 'uac-sector no-export';
        layer.setAttribute('aria-hidden', 'true');
        const actors: Actor[] = cast.map(([name, file]) => {
          const el = document.createElement('i');
          el.className = `uac-cast-${name}`;
          el.dataset.chartCast = name;
          el.style.backgroundImage = `url("${root}${file}.webp")`;
          layer.append(el);
          return { name, el, box: { x: 0, y: 0, w: 0, h: 0 } };
        });
        const wall = document.createElement('i');
        wall.className = 'uac-wall';
        layer.append(wall);
        svg.after(layer);
        s = {
          svg,
          under,
          layer,
          actors,
          actorSeries: ['', '', '', '', '', '', ''],
          labelLayoutQueued: false,
          map,
          timers: new Set(),
          actCleanup: new Map(),
          removed: new Map(),
          knownPaths: new Map(),
          legendState: new Map(),
          everHidden: new Set(),
          lastDominated: [],
          lastPin: null,
          lastPinAt: 0,
          leaderHw: '',
          leaderPt: null,
          seqSig: '',
          seqLeaderPt: null,
          seqPrevLabel: '',
          iconWallUntil: 0,
          lastHoverSeries: '',
          lastHoverActAt: 0,
          lastZoomActAt: 0,
          zoomCooldownUntil: 0,
          suppressEmptyUntil: 0,
          queuedSecretTimer: 0,
          actMountedAt: 0,
          actQueueTimer: 0,
          hoverTrailTimer: 0,
          pinChainTimers: new Set(),
          bypassActQueue: false,
          prevMapW: 0,
          secretsFound: new Set(),
          lastFilterBefore: null,
          legendWatchUntil: 0,
          pendingAllowSaw: false,
          concCursor: 0,
          wallCourse: 0,
          patrolBeat: 0,
          optimalChecked: Boolean(
            document
              .querySelector('#scatter-hide-non-optimal,#gpu-hide-non-optimal')
              ?.matches('[data-state="checked"],[aria-checked="true"]'),
          ),
          pinnedDamage: 0,
          hoverSide: null,
          hoverDamage: null,
          zoomSig: null,
          grin: 0,
          hot: -1,
          god: Boolean(cheat & 1),
          leaderHoverGod: false,
          raised: false,
          origin: { x: r.x, y: r.y },
        };
        stages.set(svg, s);
        resize.observe(svg);
      }
      s.origin = { x: r.x, y: r.y };
      const ox = `${r.left - parentRect.left}px`;
      const oy = `${r.top - parentRect.top}px`;
      const wPx = `${r.width}px`;
      const hPx = `${r.height}px`;
      if (s.under.style.width !== wPx) s.under.style.width = wPx;
      if (s.under.style.height !== hPx) s.under.style.height = hPx;
      if (s.under.style.left !== ox) s.under.style.left = ox;
      if (s.under.style.top !== oy) s.under.style.top = oy;
      if (s.layer.style.width !== wPx) s.layer.style.width = wPx;
      if (s.layer.style.height !== hPx) s.layer.style.height = hPx;
      if (s.layer.style.left !== ox) s.layer.style.left = ox;
      if (s.layer.style.top !== oy) s.layer.style.top = oy;
      draw(s, map);
    }
    const model = `${location.pathname}|${new URLSearchParams(location.search).get('g_model') || ''}`;
    if (model !== lastModel) {
      lastModel = model;
      volleyDue = performance.now() + 320;
      clearTimeout(late);
      late = window.setTimeout(queue, 350);
    } else if (location.search !== lastMetric) {
      const s = primary();
      if (s) charge(s);
    }
    lastMetric = location.search;
    if (
      volleyDue &&
      performance.now() >= volleyDue &&
      [...stages.values()].some((s) => s.map.paths.length > 0 || s.map.dots.length > 0)
    ) {
      volleyDue = 0;
      fire();
    }
    const empty = Boolean(document.querySelector('[data-testid="scatter-empty-state"]'));
    if (prevEmpty && !empty) scene('bulkhead-open', L('SECTOR UNSEALED', '扇区解封'));
    prevEmpty = empty;
  };

  const sectorBootAt = performance.now();
  lastModel = `${location.pathname}|${new URLSearchParams(location.search).get('g_model') || ''}`;
  let panelAvoidTimer = 0;
  let pointerRaf = 0;
  let lastPointerEvt: PointerEvent | null = null;
  function queue() {
    if (!dead && !queued && !document.hidden) queued = requestAnimationFrame(refresh);
  }
  const settle = () => {
    const now = performance.now();
    const pinAt = (window as Window & { __uacPinAt?: number }).__uacPinAt || 0;
    if (pinAt > 0 && now - pinAt < 220) {
      clearTimeout(refreshTimer);
      refreshTimer = window.setTimeout(queue, 185);
      return;
    }
    if (now - sectorBootAt < 1700) {
      clearTimeout(refreshTimer);
      refreshTimer = window.setTimeout(queue, stages.size === 0 ? 115 : 155);
      clearTimeout(late);
      late = window.setTimeout(queue, 520);
      return;
    }
    queue();
    clearTimeout(late);
    clearTimeout(late2);
    clearTimeout(late3);
    late = window.setTimeout(queue, 320);
  };
  const fire = () => {
    const s = primary();
    if (!s) return;
    const line = s.map.paths[0]?.pts || [...s.map.dots].sort((a, b) => a.x - b.x);
    if (line.length > 1) effect(s, 'plasma', line, 1650);
    announce(L('IMP / FRONTIER FIRE', '小恶魔 / 前沿火球'), 'plasma');
  };

  const obs = new MutationObserver((records) => {
    if (dead || document.hidden) return;
    let sawPanelOnly = false;
    let sawPerfRulerOnly = false;
    let sawLabelChurnOnly = false;
    for (const r of records) {
      const el = r.target instanceof Element ? r.target : null;
      if (
        !el ||
        el.closest(
          '.uac-sector,.uac-sector-under,.uac-annex,.uac-page-moment,.uac-arrival,.uac-tactical-bay,.uac-legend-summon,.uac-table-crucible-overlay,.uac-viewport-moment-plate,[id$="-export"]',
        )
      )
        continue;
      if (r.type === 'attributes') {
        if (el.matches('.ll-bg,.line-label')) {
          sawLabelChurnOnly = true;
          continue;
        }
        if (el.matches('.perf-ruler,.pr-line,.pr-text-ratio,.perf-rulers-layer')) {
          sawPerfRulerOnly = true;
          continue;
        }
        if (
          el.matches(
            '.zoom-group,.chart-root,.rooflines-layer,path.roofline-path,path.line-path,path.trend-line,.canvas-point-layer,[data-testid^="legend-"],[data-testid="scatter-log-scale"]',
          )
        ) {
          clearTimeout(refreshTimer);
          refreshTimer = window.setTimeout(settle, 85);
          return;
        }
      } else {
        const nodes = [...r.addedNodes, ...r.removedNodes];
        if (
          nodes.some(
            (n) =>
              n instanceof Element &&
              (n.matches(
                `${graphs},[data-testid="inference-results-table"],.zoom-group,.canvas-point-layer,figure,[data-testid="scatter-empty-state"]`,
              ) ||
                n.querySelector?.(`${graphs},[data-testid="inference-results-table"]`)),
          )
        ) {
          settle();
          return;
        }
        if (
          nodes.some(
            (n) =>
              n instanceof Element &&
              n.matches(
                '.ll-bg,.ll-text,.line-label,.pl-bg,.known-issue-annotations,.known-issue-annotation',
              ),
          )
        ) {
          sawLabelChurnOnly = true;
        }
        if (
          nodes.some(
            (n) =>
              n instanceof Element &&
              (n.matches('.perf-ruler,.pr-text-ratio,.perf-rulers-layer') ||
                n.querySelector?.('.perf-ruler')),
          )
        ) {
          sawPerfRulerOnly = true;
        }
        if (
          nodes.some(
            (n) =>
              n instanceof Element &&
              (n.matches(
                'aside,[data-testid="point-details-panel"],[data-chart-tooltip],[data-sheet="true"]',
              ) ||
                n.querySelector?.('aside,[data-testid="point-details-panel"],[data-sheet="true"]')),
          )
        ) {
          sawPanelOnly = true;
        }
        if (el.matches('.perf-ruler,.pr-text-ratio,.perf-rulers-layer')) {
          sawPerfRulerOnly = true;
        }
      }
    }
    if (sawLabelChurnOnly) {
      clearTimeout(refreshTimer);
      refreshTimer = window.setTimeout(queue, 165);
    }
    if (sawPerfRulerOnly || sawPanelOnly) {
      const needRulerSync = sawPerfRulerOnly;
      const pinAge =
        performance.now() - ((window as Window & { __uacPinAt?: number }).__uacPinAt ?? -9999);
      const delayMs = !needRulerSync && pinAge >= 0 && pinAge < 420 ? 280 : 95;
      clearTimeout(panelAvoidTimer);
      panelAvoidTimer = window.setTimeout(() => {
        panelAvoidTimer = 0;
        if (dead || document.hidden) return;
        for (const st of stages.values()) {
          if (needRulerSync) syncStockControlMoments(st);
          if (st.layer.querySelector(':scope > .uac-act')) queueLabelLayout(st);
        }
      }, delayMs);
    }
  });
  obs.observe(document.body, {
    subtree: true,
    childList: true,
    attributes: true,
    attributeFilter: [
      'd',
      'transform',
      'data-points-joined',
      'style',
      'opacity',
      'visibility',
      'class',
      'aria-checked',
      'data-state',
      'x1',
      'y1',
      'y2',
    ],
  });

  const runPointer = (e: PointerEvent) => {
    for (const s of stages.values()) {
      const q = { x: e.clientX - s.origin.x, y: e.clientY - s.origin.y },
        m = s.map;
      if (!m || (m.dots.length === 0 && m.bars.length === 0)) continue;
      if (q.x < 0 || q.y < 0 || q.x > m.w || q.y > m.h) {
        if (s.hoverSide !== null || s.hot !== -1 || s.leaderHoverGod) {
          s.hoverSide = null;
          s.hoverDamage = null;
          s.leaderHoverGod = false;
          if (s.hot === -1) {
            face(s);
          } else {
            s.hot = -1;
            draw(s, m);
          }
        }
        for (const a of s.actors) if (a.el.dataset.yield) delete a.el.dataset.yield;
        continue;
      }
      let nearest = -1,
        best = 56;
      m.dots.forEach((p, i) => {
        const d = dist(p, q);
        if (d < best) {
          best = d;
          nearest = i;
        }
      });
      const p = m.dots[nearest],
        closeDot = best <= 24 ? p : undefined,
        overallLeader = m.costMetric && m.costs[0] ? m.costs[0] : m.peak,
        midPlotX = m.area.x + m.area.w * 0.5,
        gazeBand = Math.max(14, m.area.w * 0.06);
      s.hoverSide = q.x < midPlotX - gazeBand ? 0 : q.x > midPlotX + gazeBand ? 2 : 1;
      s.hoverDamage = p ? gapTier(m, p) : s.pinnedDamage;
      s.leaderHoverGod = Boolean(closeDot && dist(closeDot, overallLeader) <= 8);
      face(s, s.hoverSide, s.hoverDamage);

      const glideIdx = closeDot ? nearest : -1;
      if (glideIdx !== s.hot) {
        s.hot = glideIdx;
        if (closeDot) {
          const c = s.actors[1],
            b = seat(
              m,
              closeDot,
              c.box.w,
              c.box.h,
              s.actors.filter((a) => a !== c && !a.box.crowded).map((a) => a.box),
            );
          if (!b.crowded) {
            if (!reduce.matches && !document.hidden) {
              c.el.getAnimations().forEach((anim) => anim.cancel());
              c.el.animate(
                [
                  { translate: `${Math.round(c.box.x)}px ${Math.round(c.box.y)}px` },
                  { translate: `${Math.round(b.x)}px ${Math.round(b.y)}px` },
                ],
                { duration: 340, easing: 'ease-out' },
              );
            }
            posActor(c.el, b);
            c.box = b;
            delete c.el.dataset.crowded;
          }
          const now = performance.now();
          if (
            (closeDot.hw !== s.lastHoverSeries || now - s.lastHoverActAt > 2600) &&
            now - s.lastPinAt > 1600 &&
            !s.layer.querySelector(':scope > .uac-act')
          ) {
            s.lastHoverSeries = closeDot.hw;
            s.lastHoverActAt = now;
            if (s.hoverTrailTimer) {
              clearTimeout(s.hoverTrailTimer);
              s.timers.delete(s.hoverTrailTimer);
            }
            const hoverTarget = closeDot;
            s.hoverTrailTimer = after(s, 130, () => {
              s.hoverTrailTimer = 0;
              if (
                performance.now() - s.lastPinAt > 1200 &&
                !s.layer.querySelector(':scope > .uac-act')
              ) {
                triggerLostSoulTrail(s, hoverTarget, null, false);
              }
            });
          }
        } else draw(s, m);
      }
      for (const a of s.actors) {
        const b = a.box,
          near =
            Math.hypot(q.x - clamp(q.x, b.x, b.x + b.w), q.y - clamp(q.y, b.y, b.y + b.h)) <= 50;
        if (near) a.el.dataset.yield = '';
        else delete a.el.dataset.yield;
      }
    }
  };
  const pointer = (event: Event) => {
    if (document.hidden || !(event instanceof PointerEvent)) return;
    lastPointerEvt = event;
    if (pointerRaf) return;
    pointerRaf = requestAnimationFrame(() => {
      pointerRaf = 0;
      if (!dead && lastPointerEvt) runPointer(lastPointerEvt);
    });
  };

  const clearEmptySectorImmediately = (s: Stage) => {
    const wasEmpty =
      Boolean(s.layer.dataset.emptySector) || (s.map.dots.length === 0 && s.map.bars.length === 0);
    s.suppressEmptyUntil = performance.now() + 950;
    delete s.layer.dataset.emptySector;
    s.layer.querySelector('[data-testid="uac-empty-sector-plate"]')?.remove();
    const wall = s.layer.querySelector<HTMLElement>('.uac-wall');
    if (wall) wall.style.display = '';
    if (!wasEmpty) return;
    let framesLeft = 10;
    const pollRestoredFrame = () => {
      if (dead || !s.svg.isConnected || framesLeft-- <= 0) return;
      refresh();
      if (s.map.dots.length === 0 && s.map.bars.length === 0) {
        requestAnimationFrame(pollRestoredFrame);
      }
    };
    requestAnimationFrame(pollRestoredFrame);
  };

  let lastResetBfgAt = 0;
  let pendingExportStage: Stage | null = null;
  let pendingExportFallbackTimer = 0;
  let pendingPinTimer = 0;
  let pendingPinRaf = 0;
  let pendingLegendAfterTid = 0;
  let pendingIdkfaTid = 0;
  let suppressPinClickUntil = 0;
  let lastDblTapAt = 0;
  let lastTapAt = 0;
  let lastTapClient: XY = { x: -999, y: -999 };
  let lastTapStage: Stage | undefined;
  let pinPtrDown: XY = { x: 0, y: 0 };
  let pinPtrMoved = false;

  const fireResetBfg = (el: Element): boolean => {
    const resetBtn = el.closest<HTMLButtonElement>(
      '[data-testid="scatter-reset-filter"],[data-testid="zoom-reset-button"],[data-testid="reset-zoom-button"],[data-testid$="-reset-filter"]',
    );
    if (!resetBtn || resetBtn.closest('.uac-game')) return false;
    const now = performance.now();
    if (now - lastResetBfgAt < 450) return false;
    lastResetBfgAt = now;
    const isZoomReset = resetBtn.matches(
      '[data-testid="zoom-reset-button"],[data-testid="reset-zoom-button"]',
    );
    ripTearZoomLatched = false;
    if (!isZoomReset) {
      invulnPinnedKey = '';
      invulnPinnedHw = '';
      invulnPinnedConc = 0;
    }
    const s = primary();
    const preZoomRuns = s ? s.map.dots.length : 0;
    const curLeg = s
      ? s.legendState.size > 0
        ? s.legendState
        : readLegend(s)
      : new Map<string, boolean>();
    const uncheckedIds = [...curLeg.entries()].filter(([, on]) => !on).map(([id]) => id);
    const restoredPick =
      uncheckedIds[0] || [...(s?.everHidden ?? [])][0] || [...(s?.removed.keys() ?? [])][0] || '';
    const restoredCoords = restoredPick && s ? s.removed.get(restoredPick) : undefined;
    if (s) {
      if (pendingLegendAfterTid) {
        clearTimeout(pendingLegendAfterTid);
        s.timers.delete(pendingLegendAfterTid);
        pendingLegendAfterTid = 0;
      }
      if (pendingIdkfaTid) {
        clearTimeout(pendingIdkfaTid);
        s.timers.delete(pendingIdkfaTid);
        pendingIdkfaTid = 0;
      }
      clearPinChain(s);
      clearEmptySectorImmediately(s);
      s.zoomCooldownUntil = now + 900;
      if (!isZoomReset) {
        s.layer.dataset.bfg = '';
        after(s, 1800, () => delete s.layer.dataset.bfg);
      }
    }
    if (isZoomReset) {
      if (s) {
        whenPlotSettled(
          s,
          () => {
            s.lastZoomActAt = performance.now();
            triggerBfgResetZoom(s, preZoomRuns, true);
          },
          480,
        );
      }
    } else {
      scene('bfg', L('BFG 9000 / SECTOR RESET', 'BFG 9000 / 扇区重置'));
      announce(L('BFG 9000 / sector reset', 'BFG 9000 / 扇区重置'), 'nova');
      window.dispatchEvent(new CustomEvent('doom-reset-tally'));
      if (s) {
        const launchResetSkirmish = () => {
          if (dead || !s.svg.isConnected) return;
          const fromBox: Box = s.actors[1]?.box.w
            ? s.actors[1].box
            : { x: s.map.peak.x - 16, y: s.map.peak.y - 16, w: 32, h: 32 };
          const toBox: Box = s.actors[2]?.box.w
            ? s.actors[2].box
            : { x: s.map.knee.x - 16, y: s.map.knee.y - 16, w: 32, h: 32 };
          spawnSkirmishFireball(s, fromBox, toBox);
        };
        whenPlotSettled(
          s,
          () => {
            userCutLegendIds.clear();
            s.legendState = readLegend(s);
            s.removed.clear();
            s.everHidden.clear();
            ripTearZoomLatched = false;
            launchResetSkirmish();
            after(s, 1180, launchResetSkirmish);
            const raisedSeries =
              Boolean(restoredPick) ||
              Boolean(s.layer.querySelector('[data-testid="uac-plot-archvile"]')) ||
              s.map.dots.length > preZoomRuns;
            requestAnimationFrame(() => {
              if (dead || !s.svg.isConnected) return;
              if (raisedSeries) {
                const targetHw = restoredPick || s.map.runners[0]?.hw || s.map.peak.hw;
                triggerArchvileRestore(s, targetHw, restoredCoords, true, 4450);
                const tid = after(s, 2450, () => {
                  s.pinChainTimers.delete(tid);
                  s.lastZoomActAt = performance.now();
                  triggerBfgResetZoom(s, preZoomRuns, false);
                });
                s.pinChainTimers.add(tid);
              } else {
                s.lastZoomActAt = performance.now();
                triggerBfgResetZoom(s, preZoomRuns, false);
              }
              after(s, 48, queue);
            });
          },
          260,
        );
      }
    }
    return true;
  };

  const click = (event: Event) => {
    if (!(event instanceof MouseEvent) || !(event.target instanceof Element)) return;
    const el = event.target;
    const isDirectResetBtn = Boolean(
      el.closest(
        '[data-testid="scatter-reset-filter"],[data-testid="zoom-reset-button"],[data-testid="reset-zoom-button"],[data-testid$="-reset-filter"]',
      ) && !el.closest('.uac-game'),
    );
    if (isDirectResetBtn) {
      fireResetBfg(el);
      return;
    }
    const s = primary();
    if (el.closest('[data-testid="inference-table-view-btn"]')) {
      captureTableLeadSnapshot(s);
      tableCrucibleActive = true;
      triggerTableCrucible('table', true, true);
      return;
    }
    if (el.closest('[data-testid="inference-chart-view-btn"]')) {
      clearTableCrucible(true);
      settle();
      tableCrucibleTimer = window.setTimeout(() => {
        if (dead) return;
        queue();
        refresh();
        triggerTableCrucible('chart', true, false);
      }, 360);
      return;
    }
    if (tableCrucibleActive || document.querySelector('[data-testid="inference-results-table"]')) {
      tableCrucibleActive = true;
      clearTimeout(tableCrucibleTimer);
      tableCrucibleTimer = window.setTimeout(() => {
        tableCrucibleTimer = 0;
        if (!dead && tableCrucibleActive) syncTableCrucibleDom(false);
      }, 48);
    }
    if (el.closest('[data-testid="model-selector"],#model-select,[id^="model-select"]')) {
      activeMenu = 'model';
      return;
    }
    const modelOpt =
      activeMenu === 'model'
        ? el.closest<HTMLElement>(
            '[role="option"],[data-slot="select-item"],[data-select-option],[data-value]:not([role="combobox"])',
          )
        : null;
    if (modelOpt) {
      activeMenu = 'none';
      const optLabel = (modelOpt.getAttribute('aria-label') || modelOpt.textContent || '')
        .replaceAll(/\s+/g, ' ')
        .trim();
      modelSweepTargetLabel = optLabel || readModelButtonLabel() || 'MODEL';
      clearTimeout(modelSweepFollowTimer);
      settle();
      modelSweepFollowTimer = window.setTimeout(() => {
        modelSweepFollowTimer = 0;
        if (dead) return;
        refresh();
        const nextStage = primary();
        if (nextStage) syncStockControlMoments(nextStage, true);
        settle();
      }, 360);
      return;
    }
    if (!s) return;

    // Tactical HUD direct triggers (also serve as 1-tap phone paths for all tactical set pieces).
    const toolBtn = el.closest<HTMLElement>('[data-uac-tool]');
    if (toolBtn) {
      clearPinChain(s);
      s.bypassActQueue = true;
      queueMicrotask(() => {
        s.bypassActQueue = false;
      });
      const tool = toolBtn.dataset.uacTool;
      if (tool === 'caliper') triggerTailCaliper(s);
      else if (tool === 'baron') triggerBaronGap(s);
      else if (tool === 'duel') {
        const peakChip = cleanHw(s.map.peak.hw);
        const runner =
          s.map.runners.find((d) => d.hw && cleanHw(d.hw) !== peakChip) ||
          s.map.dots.find((d) => d.hw && cleanHw(d.hw) !== peakChip) ||
          s.map.runners[0] ||
          s.map.tail;
        triggerFrontierDuel(s, runner, runner.hw, s.map.peak, true);
      } else if (tool === 'archvile') {
        const restoreHw = [...s.everHidden][0] || s.map.runners[0]?.hw || s.map.peak.hw;
        triggerArchvileRestore(s, restoreHw, undefined, true);
      } else if (tool === 'icon-wall') {
        const fams = new Set(s.map.dots.map((d) => d.hw).filter(Boolean)).size;
        const prevFilterDots =
          s.lastFilterBefore && s.lastFilterBefore.runs > s.map.dots.length
            ? s.lastFilterBefore.dots
            : [];
        triggerIconWall(s, fams, s.map.dots.length, true, prevFilterDots);
      } else if (tool === 'mancubus') {
        const disaggDot = s.map.dots.find((d) => d.disagg);
        if (disaggDot) {
          s.lastPin = disaggDot;
          syncMancubusSplit(s, disaggDot, true);
        } else {
          upsertCard(
            s,
            'uac-mancubus-split',
            'mancubus',
            L('MANCUBUS // DUAL-SERIES VOLLEY', '肥球怪 // 双线邻列齐射'),
            L(
              '8K/1K ↔ 1K/8K LEADERS · 0 DISAGGREGATED RUNS ON VIEW',
              '8K/1K ↔ 1K/8K 领跑线 · 当前无分离部署实测',
            ),
          );
          triggerMancubusPlot(
            s,
            s.map.peak,
            s.seqLeaderPt || s.map.runners[0] || null,
            undefined,
            true,
          );
        }
      } else if (tool === 'lost-soul') {
        const targetHw = s.lastPin?.hw || s.map.peak.hw;
        const curve = s.map.dots
          .filter((d) => d.hw === targetHw)
          .sort((a, b) => a.conc - b.conc || a.x - b.x);
        const list = curve.length > 0 ? curve : s.map.dots;
        if (list.length > 0) {
          const prev = list[s.concCursor % list.length];
          s.concCursor = (s.concCursor + 1) % list.length;
          const nextDot = list[s.concCursor];
          s.lastPin = nextDot;
          triggerLostSoulTrail(s, nextDot, prev, true);
        }
      } else if (tool === 'god-leader') {
        triggerGodLeader(s, true);
      } else if (tool === 'soulsphere') {
        triggerSoulspherePickup(s, true);
      } else if (tool === 'berserk') {
        triggerBerserkPack(s, s.lastPin, true);
      } else if (tool === 'bfg-fan') {
        triggerBfgFan(s, s.lastPin, true);
      } else if (tool === 'bruisers') {
        triggerBruiserBrothers(s, s.lastPin, true);
      } else if (tool === 'nightmare') {
        triggerNightmareBanner(s, s.lastPin, false, true);
      } else if (tool === 'pain-dominated') {
        triggerDominatedSouls(s, s.lastDominated, s.lastDominated.length, true);
      } else if (tool === 'radsuit') {
        triggerRadsuitPin(s, s.lastPin, true);
      } else if (tool === 'precision-duel') {
        triggerPrecisionKnights(s, true);
      } else if (tool === 'vile-p99') {
        triggerVileWorstP99(s, true);
      } else if (tool === 'chaingun-slope') {
        triggerChaingunSlope(s, true);
      } else if (tool === 'secret-cost') {
        triggerSecretCost(s, s.lastPin, true);
      } else if (tool === 'cyber-laser') {
        triggerCyberLaserSalvo(s, true);
      } else if (tool === 'idkfa') {
        triggerIdkfaArsenal(s, true);
      } else if (tool === 'berserk-2x') {
        triggerBerserkNeighbour2x(s, s.lastPin, true);
      } else if (tool === 'intermission') {
        triggerIntermissionTally(s, true);
      } else if (tool === 'keycard-door') {
        triggerKeycardDoor(s, true);
      } else if (tool === 'doomguy-hud') {
        triggerDoomguyHud(s, true);
      } else if (tool === 'rip-tear') {
        triggerRipAndTearGloryKill(s, s.lastPin, true);
      } else if (tool === 'can-run-doom') {
        triggerCanItRunDoom(s, null, true);
      } else if (tool === 'bfg-zoom') {
        triggerBfgResetZoom(s, 0, true);
      } else if (tool === 'invuln-hc') {
        triggerInvulnHighContrast(s, true);
      } else if (tool === 'barrel-chain') {
        triggerBarrelSeriesChain(s, s.lastPin, true);
      } else if (tool === 'idclip') {
        triggerIdclipPhase(s, true);
      } else if (tool === 'e1m1-riff') {
        triggerE1M1FirstPin(s, s.lastPin, true);
      }
      return;
    }

    // Export action -> wait until PNG/CSV download completes (`inferencex:action`) so exportToImage() runs at stock speed, then hold tally >= 4.4 s after download completes.
    if (
      el.closest(
        '[data-testid="export-png-button"],[data-testid="export-csv-button"],[data-testid="export-mp4-button"]',
      )
    ) {
      if (el.closest('[data-testid="export-mp4-button"]')) {
        triggerIntermissionTally(s, true, 4600);
      } else {
        pendingExportStage = s;
        clearTimeout(pendingExportFallbackTimer);
        pendingExportFallbackTimer = window.setTimeout(() => {
          const st = pendingExportStage;
          pendingExportStage = null;
          pendingExportFallbackTimer = 0;
          if (st && !dead) triggerIntermissionTally(st, false, 4400);
        }, 2100);
      }
    }

    // Track which chart control dropdown opened.
    if (
      el.closest(
        '[data-testid="scenario-selector"],#scenario-select,[id^="scenario-select"],#sequence-select',
      )
    ) {
      s.seqPrevLabel = readSequenceLabel();
      s.seqLeaderPt = { ...s.map.peak };
      activeMenu = 'sequence';
      return;
    }
    if (el.closest('[data-testid="precision-multiselect"],#precision-select')) {
      if (el.closest('[aria-label^="Remove "],[data-slot="select-chip"] button')) {
        activeMenu = 'none';
        spawnCubePrecision = '';
        after(s, 180, () => {
          refresh();
          salvo(s);
          syncStockControlMoments(s);
          triggerPrecisionKnights(s, false);
        });
        after(s, 4700, () => {
          if (!s.layer.querySelector('.uac-act')) {
            triggerKeycardDoor(s, false);
          }
        });
        settle();
        return;
      }
      prevPrecisionList = readActivePrecisions();
      activeMenu = 'precision';
      return;
    }
    if (el.closest('[data-testid="gpu-multiselect"]')) {
      s.zoomCooldownUntil = performance.now() + 1500;
      s.legendWatchUntil = 0;
      const gpuOpt = el.closest<HTMLElement>(
        '[role="option"],[data-slot="select-item"],[aria-label^="Remove "],[data-slot="select-chip"] button',
      );
      if (gpuOpt) {
        const optText = (
          gpuOpt.getAttribute('title') ||
          gpuOpt.getAttribute('aria-label')?.replace(/^Remove\s+/i, '') ||
          gpuOpt.textContent ||
          ''
        ).trim();
        whenPlotSettled(
          s,
          () => {
            syncLegend(s, false, undefined, true);
            emitArchvileSeriesBannerAndCard(s, optText);
            triggerChipMarauder(s, optText, true);
            syncStockControlMoments(s);
          },
          280,
        );
        settle();
        return;
      }
      activeMenu = 'gpu';
      return;
    }
    if (el.closest('[data-testid="run-changelog-trigger"]')) {
      scheduleChangelogPinky();
      settle();
      return;
    }
    if (el.closest('[data-slot="run-field"] button:not(#run-select):not([disabled])')) {
      const prevPeak = { ...s.map.peak };
      scheduleRunMastermind(prevPeak);
      settle();
      return;
    }
    if (el.closest('#run-select,[aria-label="Run"]')) {
      activeMenu = 'run';
      return;
    }
    if (
      el.closest(
        '#fixed-sequence-statistic-select,[data-testid="fixed-sequence-statistic-selector"]',
      )
    ) {
      activeMenu = 'stat';
      return;
    }
    if (
      el.closest(
        '#x-axis-mode-select,[data-testid="x-axis-mode-selector"],[data-testid="xaxis-metric-selector"]',
      )
    ) {
      activeMenu = 'xaxis';
      return;
    }
    if (el.closest('[data-testid="cost-tier-selector"]')) {
      costTierPrevY = s.map.peak?.yVal ?? 0;
      costTierPrevSig = readCostTierUiSig();
      activeMenu = 'costtier';
      return;
    }
    if (el.closest('[data-testid="tco-basis-toggle"] button')) {
      scheduleCostTierArmor(s.map.peak?.yVal ?? 0, readCostTierUiSig());
      settle();
      return;
    }
    if (el.closest('#y-axis-select,[data-testid="yaxis-metric-selector"]')) {
      activeMenu = 'yaxis';
      return;
    }

    // Quick Filters dialog open + preset pills -> Best per SKU summons Doom Slayer; other pills fire Icon of Sin wall shift.
    if (el.closest('[data-testid="scatter-quick-filters"]')) {
      pendingBeforeFamilies = new Set(s.map.dots.map((d) => d.hw).filter(Boolean)).size;
      pendingBeforeRuns = s.map.dots.length;
      pendingBeforeDots = [...s.map.dots];
      return;
    }
    const bestSkuBtn = el.closest<HTMLElement>('[data-testid="quick-filter-best-per-sku"]');
    if (bestSkuBtn) {
      const wasChecked =
        bestSkuBtn.getAttribute('aria-checked') === 'true' ||
        bestSkuBtn.dataset.state === 'checked';
      latchedBestPerSku = !wasChecked;
      s.zoomCooldownUntil = performance.now() + 1400;
      s.legendWatchUntil = 0;
      whenPlotSettled(
        s,
        () => {
          const liveBtn = document.querySelector<HTMLElement>(
            '[data-testid="quick-filter-best-per-sku"]',
          );
          if (liveBtn) {
            latchedBestPerSku =
              liveBtn.getAttribute('aria-checked') === 'true' ||
              liveBtn.dataset.state === 'checked';
          }
          syncLegend(s, false, undefined, true);
          emitArchvileSeriesBannerAndCard(s);
          if (!latchedBestPerSku) {
            const fromBox: Box = s.actors[1]?.box.w
              ? s.actors[1].box
              : { x: s.map.peak.x - 16, y: s.map.peak.y - 16, w: 32, h: 32 };
            const toBox: Box = s.actors[2]?.box.w
              ? s.actors[2].box
              : { x: s.map.knee.x - 16, y: s.map.knee.y - 16, w: 32, h: 32 };
            spawnSkirmishFireball(s, fromBox, toBox);
          }
          triggerBestSkuSlayer(s, true);
          syncStockControlMoments(s);
        },
        260,
      );
      settle();
      return;
    }
    if (
      el.closest('[data-testid^="quick-filter-"]') ||
      el.closest('[data-testid="clear-active-quick-filters"]') ||
      (el.closest('[data-testid="quick-filters-dialog"]') &&
        el.closest('button,[role="switch"]') &&
        !el.closest('[data-slot="dialog-close"],[aria-label="Close"]'))
    ) {
      const liveDots = sectorMap(s.svg)?.dots ?? s.map.dots;
      const beforeSnapshot = liveDots.length > 0 ? [...liveDots] : [...pendingBeforeDots];
      const beforeFam = new Set(beforeSnapshot.map((d) => d.hw).filter(Boolean)).size;
      const beforeRuns = beforeSnapshot.length;
      after(s, 240, () => {
        refresh();
        syncLegend(s, false);
        triggerIconWall(s, beforeFam, beforeRuns, true, beforeSnapshot);
      });
      settle();
      return;
    }

    // Optimal Only toggle -> real removed sub-optimal count & distinct restore message.
    const optSwitch =
      el.closest<HTMLElement>(
        '[data-testid="scatter-hide-non-optimal"],#scatter-hide-non-optimal,#gpu-hide-non-optimal',
      ) ||
      (el.closest('label[for="scatter-hide-non-optimal"],label[for="gpu-hide-non-optimal"]')
        ? document.querySelector<HTMLElement>('#scatter-hide-non-optimal,#gpu-hide-non-optimal')
        : null);
    if (optSwitch) {
      const liveBefore = sectorMap(s.svg)?.dots;
      const beforeDots = liveBefore && liveBefore.length > 0 ? liveBefore : [...s.map.dots];
      const toggledState =
        optSwitch.dataset.state === 'checked' || optSwitch.getAttribute('aria-checked') === 'true';
      const nextChecked = toggledState === s.optimalChecked ? !s.optimalChecked : toggledState;
      s.optimalChecked = nextChecked;
      after(s, 380, () => {
        refresh();
        const finalChecked =
          optSwitch.dataset.state === 'checked' ||
          optSwitch.getAttribute('aria-checked') === 'true';
        s.optimalChecked = finalChecked;
        handleBarrelToggle(s, beforeDots, finalChecked);
      });
      settle();
      return;
    }

    // Roofline / line-labels toggle -> Chaingunner tracer burst along steepest drop segment.
    const slopeSwitch =
      el.closest<HTMLElement>(
        '[data-testid="scatter-show-rooflines"],#scatter-show-rooflines,[data-testid="scatter-line-labels"],#scatter-line-labels',
      ) ||
      (el.closest('label[for="scatter-show-rooflines"],label[for="scatter-line-labels"]')
        ? document.querySelector<HTMLElement>('#scatter-show-rooflines,#scatter-line-labels')
        : null);
    if (slopeSwitch) {
      whenPlotSettled(s, () => triggerChaingunSlope(s, true));
      settle();
      return;
    }

    // Gradient Labels switch -> Rip and Tear Berserk span across the visible series window.
    const gradSwitch =
      el.closest<HTMLElement>('[data-testid="scatter-gradient-labels"],#scatter-gradient-labels') ||
      (el.closest('label[for="scatter-gradient-labels"]')
        ? document.querySelector<HTMLElement>('#scatter-gradient-labels')
        : null);
    if (gradSwitch) {
      whenPlotSettled(
        s,
        () => {
          if (isStockSwitchOn('scatter-gradient-labels') || ripTearZoomLatched) {
            triggerRipAndTearZoom(s, true);
          } else {
            syncStockControlMoments(s);
          }
        },
        140,
      );
      settle();
      return;
    }

    // Parallelism Labels switch -> Cacodemon anchored on widest-parallelism plotted run.
    const parallelSwitch =
      el.closest<HTMLElement>(
        '[data-testid="scatter-parallelism-labels"],#scatter-parallelism-labels',
      ) ||
      (el.closest('label[for="scatter-parallelism-labels"]')
        ? document.querySelector<HTMLElement>('#scatter-parallelism-labels')
        : null);
    if (parallelSwitch) {
      whenPlotSettled(
        s,
        () => {
          if (isStockSwitchOn('scatter-parallelism-labels')) {
            activeStockMoment = { kind: 'parallelcaco' };
            triggerParallelCaco(s, true);
          } else {
            syncStockControlMoments(s);
          }
        },
        180,
      );
      settle();
      return;
    }

    // High Contrast switch -> Invulnerability Sphere (COLORMAP 32 plot palette inversion on pinned run, or leader sphere).
    const hcSwitch =
      el.closest<HTMLElement>(
        '[data-testid="scatter-high-contrast"],#scatter-high-contrast,#gpu-high-contrast',
      ) ||
      (el.closest('label[for="scatter-high-contrast"],label[for="gpu-high-contrast"]')
        ? document.querySelector<HTMLElement>('#scatter-high-contrast,#gpu-high-contrast')
        : null);
    if (hcSwitch) {
      whenPlotSettled(
        s,
        () => {
          if (isStockSwitchOn('scatter-high-contrast') && (invulnPinnedKey || invulnPinnedHw)) {
            triggerInvulnPinnedRun(s, true);
          } else {
            syncStockControlMoments(s);
            triggerInvulnHighContrast(s, true);
          }
        },
        180,
      );
      settle();
      return;
    }

    // Log Scale switch -> classic green pentagram teleport fog + steepest-slope Chaingunner recomputed after D3 log redraw settles.
    const logSwitch =
      el.closest<HTMLElement>('[data-testid="scatter-log-scale"],#scatter-log-scale') ||
      (el.closest('label[for="scatter-log-scale"]')
        ? document.querySelector<HTMLElement>('#scatter-log-scale')
        : null);
    if (logSwitch) {
      const wasLog =
        logSwitch.dataset.state === 'checked' || logSwitch.getAttribute('aria-checked') === 'true';
      teleportScale(s, !wasLog);
      whenPlotSettled(
        s,
        () => {
          if (activeStockMoment) syncStockControlMoments(s);
          else triggerChaingunSlope(s, false);
        },
        260,
      );
      settle();
      return;
    }

    // Run / Run-date stepping -> Revenant homing tracer from prior peak to updated peak.
    const stepBtn = el.closest<HTMLElement>(
      'button[aria-label="Previous run"],button[aria-label="Next run"],button[aria-label="Previous available date"],button[aria-label="Next available date"]',
    );
    if (stepBtn && !stepBtn.hasAttribute('disabled')) {
      const prevPeak = { ...s.map.peak };
      after(s, 280, () => {
        refresh();
        const nextTarget =
          dist(prevPeak, s.map.peak) >= 18
            ? s.map.peak
            : s.map.runners[0] || {
                ...s.map.peak,
                x: clamp(prevPeak.x + 110, s.map.area.x + 18, s.map.area.x + s.map.area.w - 18),
                y: clamp(prevPeak.y + 48, s.map.area.y + 18, s.map.area.y + s.map.area.h - 18),
              };
        launchTracer(s, prevPeak, nextTarget);
      });
      settle();
      return;
    }

    if (
      el.closest('[data-testid="legend-advanced-toggle"],[data-testid="legend-advanced-controls"]')
    ) {
      settle();
      return;
    }

    // Legend interactions (checkbox, swatch hide/show, label isolate/un-isolate, Reset filter, Select All).
    if (el.closest('[data-testid="chart-legend"]')) {
      if (s.legendState.size === 0) {
        s.legendState = readLegend(s);
      }
      const beforeFam = new Set(s.map.dots.map((d) => d.hw).filter(Boolean)).size;
      const beforeRuns = s.map.dots.length;
      const beforeDots = [...s.map.dots];
      const isReset = Boolean(el.closest('[data-testid="scatter-reset-filter"]'));
      const isBulkBtn = Boolean(
        el.closest('button') && !el.closest('label') && !el.closest('[role="checkbox"]'),
      );

      // Deterministic swatch / label tracking before React transition runs:
      const legendLabel = el.closest<HTMLLabelElement>('label[for^="checkbox-"]');
      const legendInput = legendLabel?.querySelector<HTMLInputElement>('input[type="checkbox"]');
      const clickedId = legendInput?.id.replace(/^checkbox-/, '') || '';
      const clickedSwatchHide = Boolean(legendLabel && el.closest('[role="button"]'));
      const wasUnchecked = Boolean(legendInput && !legendInput.checked);

      if (clickedId && clickedSwatchHide && legendInput?.checked) {
        s.everHidden.add(clickedId);
        const coords = findSeriesCoords(s, clickedId);
        if (coords.length > 0) s.removed.set(clickedId, coords);
      } else if (clickedId && wasUnchecked) {
        s.everHidden.add(clickedId);
      }

      s.legendWatchUntil = performance.now() + 950;
      s.pendingAllowSaw = !isReset;

      if (isReset) {
        scene('bfg', L('BFG 9000 / SECTOR RESET', 'BFG 9000 / 扇区重置'));
        s.layer.dataset.bfg = '';
        after(s, 1800, () => delete s.layer.dataset.bfg);
        if (s.removed.size === 0 && s.everHidden.size === 0) {
          announce(L('BFG 9000 / sector reset', 'BFG 9000 / 扇区重置'), 'nova');
        }
      }
      after(s, 110, () => {
        if (dead || !s.svg.isConnected) return;
        refreshStageMapOnly(s);
        requestAnimationFrame(() => {
          if (dead || !s.svg.isConnected) return;
          if (isReset) {
            userCutLegendIds.clear();
            s.legendState = readLegend(s);
            s.removed.clear();
            s.everHidden.clear();
          } else {
            syncLegend(s, true);
            if (isBulkBtn) {
              triggerIconWall(s, beforeFam, beforeRuns, true, beforeDots);
            }
          }
          queue();
        });
      });
      const hadHiddenBefore =
        [...s.legendState.values()].some((on) => !on) || s.everHidden.size > 0;
      if (pendingLegendAfterTid) {
        clearTimeout(pendingLegendAfterTid);
        s.timers.delete(pendingLegendAfterTid);
        pendingLegendAfterTid = 0;
      }
      pendingLegendAfterTid = after(s, 290, () => {
        pendingLegendAfterTid = 0;
        if (dead || !s.svg.isConnected) return;
        refreshStageMapOnly(s);
        requestAnimationFrame(() => {
          if (dead || !s.svg.isConnected) return;
          if (isReset) {
            s.legendState = readLegend(s);
          } else {
            syncLegend(s, false);
            if (
              clickedId &&
              wasUnchecked &&
              legendInput?.checked &&
              !s.layer.querySelector('[data-testid="uac-plot-archvile"]')
            ) {
              triggerArchvileRestore(s, clickedId, s.removed.get(clickedId));
            }
            const latestLegend = readLegend(s);
            const allSeriesArmed =
              latestLegend.size >= 2 && [...latestLegend.values()].every(Boolean);
            if (
              allSeriesArmed &&
              hadHiddenBefore &&
              performance.now() - lastResetBfgAt > 6500 &&
              !s.layer.querySelector('[data-testid="uac-plot-bfg-zoom"]')
            ) {
              const hasActiveVile = Boolean(
                s.layer.querySelector('[data-testid="uac-plot-archvile"]'),
              );
              const idkfaDelay = hasActiveVile && !isBulkBtn ? 4500 : 80;
              if (pendingIdkfaTid) {
                clearTimeout(pendingIdkfaTid);
                s.timers.delete(pendingIdkfaTid);
              }
              pendingIdkfaTid = after(s, idkfaDelay, () => {
                pendingIdkfaTid = 0;
                if (
                  performance.now() - lastResetBfgAt <= 6500 ||
                  s.layer.querySelector('[data-testid="uac-plot-bfg-zoom"]')
                ) {
                  return;
                }
                const cur = readLegend(s);
                if (cur.size >= 2 && [...cur.values()].every(Boolean)) {
                  triggerIdkfaArsenal(s, true);
                }
              });
            }
          }
          queue();
        });
      });
      queue();
      return;
    }

    const optHit = el.closest(
      '[role="option"],[data-slot="select-item"],[data-select-option],[role="menuitem"],[role="menuitemcheckbox"]',
    );
    const btn =
        optHit ||
        el.closest(
          'button,[role="button"],[role="option"],[role="menuitem"],[role="menuitemcheckbox"]',
        ),
      label = `${btn?.getAttribute('aria-label') || ''} ${btn?.getAttribute('title') || ''} ${btn?.textContent || ''}`;

    if (activeMenu === 'run' && performance.now() - runMenuOpenedAt < 120) return;

    if (
      btn &&
      (btn.matches('[role="option"],[data-slot="select-item"],[data-select-option]') ||
        (activeMenu !== 'none' && btn.matches('[data-value]:not([role="combobox"])')))
    ) {
      const pickedMenu = activeMenu;
      if (pickedMenu !== 'precision' && pickedMenu !== 'gpu') activeMenu = 'none';
      if (pickedMenu === 'sequence') {
        const prevLabel = s.seqPrevLabel || '8K / 1K';
        const prevSeqLead = s.seqLeaderPt;
        after(s, 280, () => {
          refresh();
          const curLabel = readSequenceLabel();
          s.seqSig = curLabel;
          s.seqLeaderPt = { ...s.map.peak };
          if (activeStockMoment || hasSyncedNewMoment()) {
            syncStockControlMoments(s);
            return;
          }
          const disaggDot = s.map.dots.find((d) => d.disagg) || null;
          if (!syncMancubusSplit(s, disaggDot, false, false)) {
            upsertCard(
              s,
              'uac-mancubus-split',
              'mancubus',
              L('MANCUBUS // SEQUENCE SPLIT', '肥球怪 // 序列切换双炮齐射'),
              L(
                `${prevLabel} → ${curLabel} · DUAL SERIES VOLLEY`,
                `${prevLabel} → ${curLabel} · 邻近双线齐射`,
              ),
            );
          }
          triggerMancubusPlot(s, s.map.peak, prevSeqLead, `${prevLabel} ↔ ${curLabel}`, true);
        });
        settle();
        return;
      }
      if (pickedMenu === 'precision') {
        const pickedPrecToken =
          /\b(?<prec>NVFP4|FP4|INT4|BF16|FP8|FP16|INT8)\b/i.exec(label)?.[1]?.toUpperCase() || '';
        const prevSnap = [...prevPrecisionList];
        whenPlotSettled(s, () => {
          salvo(s);
          const nextPrecs = readActivePrecisions();
          const newlyAdded =
            nextPrecs.find((p) => !prevSnap.includes(p)) ||
            (pickedPrecToken &&
            nextPrecs.includes(pickedPrecToken) &&
            !prevSnap.includes(pickedPrecToken)
              ? pickedPrecToken
              : '');
          prevPrecisionList = nextPrecs;
          if (newlyAdded) {
            spawnCubePrecision = newlyAdded;
            triggerSpawnCubePrecision(s, true);
            if (activeStockMoment) syncStockControlMoments(s);
          } else {
            if (spawnCubePrecision && !nextPrecs.includes(spawnCubePrecision)) {
              spawnCubePrecision = '';
            }
            if (activeStockMoment || hasSyncedNewMoment()) syncStockControlMoments(s);
            else triggerKeycardDoor(s, true);
          }
        });
        settle();
        return;
      }
      if (pickedMenu === 'run') {
        const prevPeak = { ...s.map.peak };
        if (activeStockMoment || hasSyncedNewMoment()) {
          whenPlotSettled(s, () => syncStockControlMoments(s), 280);
        } else {
          scheduleRunMastermind(prevPeak);
        }
        settle();
        return;
      }
      if (pickedMenu === 'costtier') {
        if (activeStockMoment || hasSyncedNewMoment()) {
          whenPlotSettled(s, () => syncStockControlMoments(s), 220);
        } else {
          scheduleCostTierArmor(costTierPrevY, costTierPrevSig);
        }
        settle();
        return;
      }
      if (pickedMenu === 'gpu') {
        s.zoomCooldownUntil = performance.now() + 1500;
        s.legendWatchUntil = 0;
        whenPlotSettled(
          s,
          () => {
            syncLegend(s, false, undefined, true);
            emitArchvileSeriesBannerAndCard(s, label);
            if (activeStockMoment || hasSyncedNewMoment()) syncStockControlMoments(s);
            else triggerChipMarauder(s, label, true);
          },
          280,
        );
        settle();
        return;
      }
      if (pickedMenu === 'stat' || pickedMenu === 'xaxis') {
        const choseP99 = pickedMenu === 'stat' && /p99/i.test(label);
        const choseStatChoice = pickedMenu === 'stat';
        const choseE2e = pickedMenu === 'xaxis' && /e2e|end-to-end|端到端/i.test(label);
        whenPlotSettled(s, () => {
          if (activeStockMoment || hasSyncedNewMoment()) {
            syncStockControlMoments(s);
            return;
          }
          if (choseP99 && triggerNightmareBanner(s, null, true, true)) return;
          if (choseStatChoice && triggerVileWorstP99(s, true)) return;
          if (choseE2e && triggerChaingunSlope(s, true)) return;
          triggerTailCaliper(s);
        });
        settle();
        return;
      }
      if (pickedMenu === 'yaxis') {
        whenPlotSettled(
          s,
          () => {
            refresh();
            if (activeStockMoment || hasSyncedNewMoment()) {
              syncStockControlMoments(s);
            } else {
              triggerBaronGap(s);
            }
          },
          240,
        );
        after(s, 620, () => {
          refresh();
          if (activeStockMoment || hasSyncedNewMoment()) {
            syncStockControlMoments(s);
          }
        });
        settle();
        return;
      }
      after(s, 140, () => syncLegend(s, true));
      after(s, 390, () => {
        settle();
        syncLegend(s, false);
      });
      after(s, 820, settle);
    } else if (btn?.matches('[role="menuitem"],[role="menuitemcheckbox"]')) {
      const liveFamCount = new Set(s.map.dots.map((d) => d.hw).filter(Boolean)).size;
      const beforeFam = pendingBeforeFamilies > 0 ? pendingBeforeFamilies : liveFamCount;
      const liveRunCount = s.map.dots.length;
      const beforeRuns = pendingBeforeRuns > 0 ? pendingBeforeRuns : liveRunCount;
      after(s, 140, () => {
        refresh();
        syncLegend(s, true);
        triggerIconWall(s, beforeFam, beforeRuns);
      });
      after(s, 320, () => {
        refresh();
        syncLegend(s, false);
      });
      settle();
      return;
    } else if (!el.closest('[role="listbox"],[data-radix-popper-content-wrapper]')) {
      activeMenu = 'none';
    }

    if (btn && /reset|重置|还原|复位/i.test(label) && !btn.closest('.uac-game')) {
      fireResetBfg(btn);
      return;
    }

    if (el.closest('figure') === s.svg.closest('figure')) {
      if (el.closest('button,a,input,label,[role="button"],[data-chart-tooltip],.uac-tactical-bay'))
        return;
      const clickClientX = event.clientX;
      const clickClientY = event.clientY;
      const hitSvg =
        el.closest<SVGSVGElement>(graphs) ??
        (el.matches('canvas.canvas-point-surface')
          ? el.parentElement?.querySelector<SVGSVGElement>(graphs)
          : null);
      const stageHit = hitSvg ? stages.get(hitSvg) : undefined;
      if (
        stageHit &&
        el.closest(
          '.dot-hit-area,.dot-group,circle.dot,.unofficial-overlay-pt,canvas.canvas-point-surface',
        )
      ) {
        if (!pinPtrMoved && performance.now() >= suppressPinClickUntil) {
          cancelAnimationFrame(pendingPinRaf);
          clearTimeout(pendingPinTimer);
          pendingPinRaf = requestAnimationFrame(() => {
            pendingPinRaf = 0;
            if (dead || performance.now() < suppressPinClickUntil) return;
            pendingPinTimer = window.setTimeout(
              () => {
                pendingPinTimer = 0;
                if (dead || !stageHit.svg.isConnected || performance.now() < suppressPinClickUntil)
                  return;
                if (isStockSwitchOn('scatter-perf-ruler')) {
                  syncStockControlMoments(stageHit, false);
                  return;
                }
                const box = stageHit.svg.getBoundingClientRect();
                stageHit.origin = { x: box.left, y: box.top };
                const pt = { x: clickClientX - box.left, y: clickClientY - box.top };
                let hitDot: SectorDot | null = null;
                let best = innerWidth < 660 ? 28 : 24;
                for (const q of stageHit.map.dots) {
                  const d = dist(pt, q);
                  if (d < best) {
                    best = d;
                    hitDot = q;
                  }
                }
                if (hitDot) runPointPinReaction(stageHit, hitDot);
              },
              innerWidth < 660 ? 275 : 240,
            );
          });
        }
        return;
      }

      const svgBox = s.svg.getBoundingClientRect();
      s.origin = { x: svgBox.left, y: svgBox.top };
      const p = { x: clickClientX - svgBox.left, y: clickClientY - svgBox.top },
        a = s.map.area;

      if (Math.abs(p.x - a.x) <= 14) {
        const wallEl = s.layer.querySelector<HTMLElement>('.uac-wall');
        const wallTop = wallEl ? wallEl.offsetTop : a.y + a.h * 0.64;
        const wallH = wallEl ? wallEl.offsetHeight || 56 : a.h * 0.19;
        if (p.y >= wallTop - 10 && p.y <= wallTop + wallH + 10) {
          s.layer.dataset.wall = 'open';
          s.secretsFound.add('bulkhead');
          scene('bulkhead-open', L('SECRET FOUND', '发现秘密'));
          announce(L('A secret is revealed!', '发现秘密！'), 'secret');
          after(s, 2200, () => delete s.layer.dataset.wall);
        }
      }
    }
  };

  const runPointPinReaction = (s: Stage, hitDot: SectorDot) => {
    const now = performance.now();
    const prevPin = s.lastPin && now - s.lastPinAt < 30000 ? s.lastPin : null;
    const prevPinDeltaMs = now - s.lastPinAt;
    s.lastPin = hitDot;
    s.lastPinAt = now;
    invulnPinnedKey = hitDot.key;
    invulnPinnedHw = cleanHw(hitDot.hw || hitDot.shortName);
    invulnPinnedConc = hitDot.conc;
    if (isStockSwitchOn('scatter-high-contrast')) {
      clearTimeout(invulnPinTimer);
      invulnPinTimer = window.setTimeout(() => {
        invulnPinTimer = 0;
        if (!dead && s.svg.isConnected && isStockSwitchOn('scatter-high-contrast')) {
          triggerInvulnPinnedRun(s, true);
        }
      }, 60);
    }
    const overallLeader = s.map.bestDot;
    const isOverallLeader = dist(hitDot, overallLeader) <= 8 || hitDot.key === overallLeader.key;
    s.leaderHoverGod = isOverallLeader;
    s.pinnedDamage = gapTier(s.map, hitDot);
    s.grin = now + 1850;
    face(s);
    s.actors[0].el.dataset.pin = 'lock';
    after(s, 1900, () => {
      delete s.actors[0].el.dataset.pin;
      face(s);
    });

    // First pin right after the visitor switches music on -> E1M1 Hangar riff + emblem plate.
    let e1m1Armed = document.documentElement.dataset.doomMusicSwitchedOn === '1';
    try {
      if (sessionStorage.getItem('doom-e1m1-next-pin') === '1') e1m1Armed = true;
    } catch {
      /* optional */
    }
    if (e1m1Armed) {
      delete document.documentElement.dataset.doomMusicSwitchedOn;
      try {
        sessionStorage.removeItem('doom-e1m1-next-pin');
      } catch {
        /* optional */
      }
      triggerE1M1FirstPin(s, hitDot, true);
      return;
    }

    // Seat Cacodemon on the nearest clear patch beside the newly pinned marker without a full stage redraw.
    const cacoActor = s.actors[1];
    if (cacoActor) {
      const mobilePin = innerWidth < 660;
      const cw = mobilePin ? 36 : 52;
      const ch = cw + 2;
      const cacoSeat = seat(s.map, hitDot, cw, ch, [
        s.actors[0].box,
        s.actors[3].box,
        { x: hitDot.x - 16, y: hitDot.y - 16, w: 32, h: 32 },
      ]);
      cacoActor.box = { x: cacoSeat.x, y: cacoSeat.y, w: cw, h: ch };
      posActor(cacoActor.el, cacoActor.box);
    }
    clearPinChain(s);

    requestAnimationFrame(() => {
      if (dead || !s.svg.isConnected || s.lastPin?.key !== hitDot.key) return;
      runPointPinMomentStep(s, hitDot, prevPin, prevPinDeltaMs, isOverallLeader);
    });
  };

  const runPointPinMomentStep = (
    s: Stage,
    hitDot: SectorDot,
    prevPin: SectorDot | null,
    prevPinDeltaMs: number,
    isOverallLeader: boolean,
  ) => {
    const showedSplit = syncMancubusSplit(s, hitDot, false, false);
    const soulTarget = findSoulsphereDot(s.map);
    const peers = Math.max(1, s.map.dots.length - 1);
    const beatenCount = beatenOnBothAxes(s.map, hitDot).length;
    const isCheapestRun = Boolean(s.map.costs[0] && dist(hitDot, s.map.costs[0]) <= 10);
    const hasNeighbour2x = Boolean(findBerserkNeighbourPair(s, hitDot));
    const ratePool = s.map.dots.filter((d) => d.rate > 0);
    const lowestDot =
      s.map.dots.length > 1
        ? ratePool.length > 0
          ? [...ratePool].sort((u, v) => u.rate - v.rate)[0]
          : [...s.map.dots].sort((u, v) =>
              s.map.costMetric
                ? dotMetricVal(v) - dotMetricVal(u)
                : dotMetricVal(u) - dotMetricVal(v),
            )[0]
        : null;
    const isLowestThroughput = Boolean(
      lowestDot &&
      !isOverallLeader &&
      (hitDot.key === lowestDot.key || dist(hitDot, lowestDot) <= 8),
    );
    const nearBarrelProp = [
      ...s.layer.querySelectorAll<HTMLElement>(':scope > .uac-barrel-prop'),
    ].some((bEl) => {
      if (bEl.dataset.anchorKey === hitDot.key) return true;
      const bx = Number(bEl.dataset.dotX ?? -999);
      const by = Number(bEl.dataset.dotY ?? -999);
      return Math.hypot(hitDot.x - bx, hitDot.y - by) <= 22;
    });

    if (s.queuedSecretTimer) {
      clearTimeout(s.queuedSecretTimer);
      s.timers.delete(s.queuedSecretTimer);
      s.queuedSecretTimer = 0;
    }

    const hasPrevPinPair = Boolean(
      prevPin && (prevPin !== hitDot || dist(prevPin, hitDot) >= 4) && prevPinDeltaMs < 30000,
    );
    if (hasPrevPinPair && prevPin) {
      launchTracer(s, prevPin, hitDot);
    }

    const pinnedKey = hitDot.key;
    const schedulePinStep = (delayMs: number, fn: () => void) => {
      const tid = after(s, delayMs, () => {
        s.pinChainTimers.delete(tid);
        if (s.lastPin?.key === pinnedKey) fn();
      });
      s.pinChainTimers.add(tid);
    };

    let secretPlayedDirectly = false;
    if (isOverallLeader) {
      secretPlayedDirectly = true;
      enqueueAct(s, () => {
        triggerGodLeader(s, true, 1650);
        if (isCheapestRun) {
          schedulePinStep(1650, () => triggerSecretCost(s, hitDot, true, 4450));
          schedulePinStep(3300, () => triggerRipAndTearGloryKill(s, prevPin, true));
        } else {
          schedulePinStep(1650, () => triggerRipAndTearGloryKill(s, prevPin, true));
        }
      });
    } else if (isLowestThroughput) {
      enqueueAct(s, () => triggerCanItRunDoom(s, hitDot, true));
    } else if (nearBarrelProp) {
      enqueueAct(s, () => triggerBarrelSeriesChain(s, hitDot, true));
    } else if (hasPrevPinPair) {
      if (!s.layer.querySelector('[data-testid="uac-plot-lost-souls"]')) {
        enqueueAct(s, () => triggerLostSoulTrail(s, hitDot, prevPin, false));
      }
      if (hitDot.joulesIsMeasured) {
        schedulePinStep(1850, () => triggerRadsuitPin(s, hitDot, true));
      }
    } else if (showedSplit && hitDot.joulesIsMeasured) {
      const pre = hitDot.preGpu || hitDot.preTp || 1;
      const dec = hitDot.decGpu || hitDot.decTp || 1;
      const hw = cleanHw(hitDot.hw);
      enqueueAct(s, () => {
        triggerMancubusPlot(s, hitDot, s.seqLeaderPt, `${hw} P:${pre}/D:${dec}`, true, 1850);
        schedulePinStep(1850, () => triggerRadsuitPin(s, hitDot, true));
      });
    } else if (hitDot.joulesIsMeasured) {
      enqueueAct(s, () => triggerRadsuitPin(s, hitDot, true));
    } else if (showedSplit) {
      const pre = hitDot.preGpu || hitDot.preTp || 1;
      const dec = hitDot.decGpu || hitDot.decTp || 1;
      const hw = cleanHw(hitDot.hw);
      enqueueAct(s, () => {
        triggerMancubusPlot(s, hitDot, s.seqLeaderPt, `${hw} P:${pre}/D:${dec}`, true, 4300);
      });
    } else if (isCheapestRun) {
      secretPlayedDirectly = true;
      enqueueAct(s, () => triggerSecretCost(s, hitDot, true));
    } else if (beatenCount >= peers) {
      enqueueAct(s, () => triggerBerserkPack(s, hitDot, true));
    } else if (hitDot.medTtft > 0 && hitDot.p99Ttft / hitDot.medTtft >= 5) {
      enqueueAct(s, () => triggerNightmareBanner(s, hitDot, true, true));
    } else if (hasNeighbour2x) {
      enqueueAct(s, () => triggerBerserkNeighbour2x(s, hitDot, true));
    } else if (soulTarget && dist(hitDot, soulTarget.dot) <= 10) {
      enqueueAct(s, () => triggerSoulspherePickup(s, true));
    } else if (
      hitDot.joulesOut > 0 &&
      soulTarget &&
      hitDot.joulesOut > soulTarget.dot.joulesOut * 1.15
    ) {
      enqueueAct(s, () => triggerRadsuitPin(s, hitDot, true));
    } else {
      enqueueAct(s, () => {
        if (!triggerBruiserBrothers(s, hitDot, false)) {
          if (dist(hitDot, s.map.tail) <= 10) {
            triggerBaronGap(s, true);
          } else {
            triggerBfgFan(s, hitDot, true);
          }
        }
      });
    }

    if (
      isCheapestRun &&
      !secretPlayedDirectly &&
      !isOverallLeader &&
      !isLowestThroughput &&
      !nearBarrelProp
    ) {
      s.queuedSecretTimer = after(s, 1750, () => {
        s.queuedSecretTimer = 0;
        if (s.lastPin?.key === pinnedKey) {
          triggerSecretCost(s, hitDot, true);
        }
      });
    }
  };

  listen(
    document,
    'dblclick',
    (event) => {
      if (!(event instanceof MouseEvent) || !(event.target instanceof Element)) return;
      if (performance.now() - lastDblTapAt < 550) return;
      if (event.target.closest('button,a,input,label,[role="button"],.uac-tactical-bay')) return;
      const fig = event.target.closest('figure');
      if (!fig) return;
      const svg = fig.querySelector<SVGSVGElement>(graphs);
      const s = svg ? stages.get(svg) : undefined;
      if (!s || s.map.dots.length === 0) return;
      const svgBox = s.svg.getBoundingClientRect();
      s.origin = { x: svgBox.left, y: svgBox.top };
      const p = { x: event.clientX - svgBox.left, y: event.clientY - svgBox.top };
      const dg = s.actors[0]?.box;
      if (
        dg &&
        p.x >= dg.x - 12 &&
        p.x <= dg.x + dg.w + 12 &&
        p.y >= dg.y - 12 &&
        p.y <= dg.y + dg.h + 12
      ) {
        cancelAnimationFrame(pendingPinRaf);
        clearTimeout(pendingPinTimer);
        suppressPinClickUntil = performance.now() + 450;
        lastDblTapAt = performance.now();
        triggerDoomguyHud(s, true);
        return;
      }
      if (dist(p, s.map.knee) <= 44) {
        cancelAnimationFrame(pendingPinRaf);
        clearTimeout(pendingPinTimer);
        suppressPinClickUntil = performance.now() + 450;
        lastDblTapAt = performance.now();
        triggerCyberLaserSalvo(s, true);
      }
    },
    true,
  );

  listen(
    document,
    'pointerdown',
    (event) => {
      if (!(event instanceof PointerEvent) || !event.isPrimary) return;
      pinPtrDown = { x: event.clientX, y: event.clientY };
      pinPtrMoved = false;
      if (pointerRaf) {
        cancelAnimationFrame(pointerRaf);
        pointerRaf = 0;
      }
      const inPlotSvg = Boolean(
        (event.target as Element)?.closest?.(
          'svg[data-testid="d3-chart-svg"],canvas.canvas-point-surface',
        ),
      );
      svgDragActive = inPlotSvg;
      svgDragStart = { x: event.clientX, y: event.clientY };
      svgDragMoved = false;
      for (const st of stages.values()) {
        if (inPlotSvg) {
          st.actors[1]?.el.getAnimations().forEach((anim) => anim.cancel());
        }
        if (st.hoverTrailTimer) {
          clearTimeout(st.hoverTrailTimer);
          st.timers.delete(st.hoverTrailTimer);
          st.hoverTrailTimer = 0;
        }
      }
    },
    { passive: true, capture: true },
  );
  listen(
    document,
    'pointermove',
    (event) => {
      if (!(event instanceof PointerEvent) || !event.isPrimary) return;
      const movedDist = Math.hypot(event.clientX - pinPtrDown.x, event.clientY - pinPtrDown.y);
      if (movedDist > 14) {
        pinPtrMoved = true;
      }
      if (
        svgDragActive &&
        Math.hypot(event.clientX - svgDragStart.x, event.clientY - svgDragStart.y) >= 18
      ) {
        svgDragMoved = true;
        ripTearZoomLatched = true;
      }
    },
    { passive: true, capture: true },
  );

  // Two-finger pinch-zoom on mobile/touch triggers Pinky's x-axis charge + Rip and Tear zoom span + Spider Mastermind P99 caliper.
  const triggerPinchCharge = (span: number) => {
    const now = performance.now();
    if (pinchSpan > 0 && Math.abs(span - pinchSpan) > 10 && now - lastPinchAt > 900) {
      lastPinchAt = now;
      pinchSpan = span;
      ripTearZoomLatched = true;
      const s = primary();
      if (s) {
        s.zoomCooldownUntil = now + 900;
        charge(s);
        after(s, 140, () => {
          refresh();
          triggerRipAndTearZoom(s, true);
          if (s.map.dots.length > 0 && performance.now() - s.lastZoomActAt > 1100) {
            s.lastZoomActAt = performance.now();
            triggerTailCaliper(s, false);
          }
        });
      }
      settle();
    }
  };
  listen(
    document,
    'pointerdown',
    (e) => {
      const pe = e as PointerEvent;
      if ((pe.target as Element)?.closest?.('#run-select,[aria-label="Run"]')) {
        activeMenu = 'run';
        runMenuOpenedAt = performance.now();
      }
      if (
        pe.pointerType === 'touch' &&
        (pe.target as Element)?.closest?.('figure,[data-testid="d3-chart-svg"]')
      ) {
        touchPts.set(pe.pointerId, { x: pe.clientX, y: pe.clientY });
        if (touchPts.size >= 2) {
          const [p0, p1] = [...touchPts.values()];
          pinchSpan = Math.hypot(p1.x - p0.x, p1.y - p0.y);
        }
      }
    },
    { capture: true, passive: true },
  );
  listen(
    document,
    'pointerup',
    (e) => {
      const pe = e as PointerEvent;
      if (svgDragActive) {
        const didZoomDrag = svgDragMoved;
        svgDragActive = false;
        svgDragMoved = false;
        if (didZoomDrag) {
          ripTearZoomLatched = true;
          const s = primary();
          if (s) {
            whenPlotSettled(
              s,
              () => {
                triggerRipAndTearZoom(s, true);
              },
              140,
            );
          }
          settle();
        }
      }
      if (
        activeMenu === 'run' &&
        performance.now() - runMenuOpenedAt >= 80 &&
        (pe.target as Element)?.closest?.('[role="option"],[data-slot="select-item"]')
      ) {
        activeMenu = 'none';
        const s = primary();
        scheduleRunMastermind(s ? { ...s.map.peak } : null);
      }
    },
    { capture: true, passive: true },
  );
  listen(
    document,
    'pointermove',
    (e) => {
      const pe = e as PointerEvent;
      if (pe.pointerType === 'touch' && touchPts.has(pe.pointerId)) {
        touchPts.set(pe.pointerId, { x: pe.clientX, y: pe.clientY });
        if (touchPts.size >= 2) {
          const [p0, p1] = [...touchPts.values()];
          triggerPinchCharge(Math.hypot(p1.x - p0.x, p1.y - p0.y));
        }
      }
    },
    { passive: true },
  );
  const clearPointerTouch = (e: Event) => {
    touchPts.delete((e as PointerEvent).pointerId);
    if (touchPts.size < 2) pinchSpan = 0;
  };
  listen(
    document,
    'pointerup',
    (e) => {
      const pe = e as PointerEvent;
      clearPointerTouch(e);
      if (svgDragActive) {
        const didZoomDrag = svgDragMoved;
        svgDragActive = false;
        svgDragMoved = false;
        if (didZoomDrag) {
          ripTearZoomLatched = true;
          const s = primary();
          if (s) {
            whenPlotSettled(
              s,
              () => {
                triggerRipAndTearZoom(s, true);
              },
              140,
            );
          }
          settle();
        }
      }
      if (pe.target instanceof Element) {
        const hitReset = pe.target.closest<HTMLButtonElement>(
          '[data-testid="scatter-reset-filter"]:not([disabled]),[data-testid="zoom-reset-button"]:not([disabled]),[data-testid="reset-zoom-button"]:not([disabled]),[data-testid$="-reset-filter"]:not([disabled])',
        );
        if (hitReset && !hitReset.closest('.uac-game')) {
          fireResetBfg(hitReset);
          return;
        }
        if (
          activeMenu === 'run' &&
          performance.now() - runMenuOpenedAt >= 80 &&
          pe.target.closest('[data-slot="select-content"] [role="option"]')
        ) {
          activeMenu = 'none';
          const s = primary();
          if (s) {
            const prevPeak = { ...s.map.peak };
            whenPlotSettled(
              s,
              () => {
                const nextTarget =
                  dist(prevPeak, s.map.peak) >= 18 ? s.map.peak : s.map.runners[0] || s.map.knee;
                launchTracer(s, prevPeak, nextTarget);
                triggerRunMastermind(s, prevPeak, true);
              },
              280,
            );
            settle();
          }
          return;
        }
        // Two-tap gesture on touch/phone (and pointer fallback) for Cyberdemon laser salvo & Doomguy HUD.
        // Note: on mobile, Tap #1 near the Pareto knee pins the point and mounts [data-testid="chart-sheet-backdrop"]
        // (portalled outside <figure>), so Tap #2 within 750 ms / 44 px resolves against lastTapStage using live SVG bounds.
        if (
          pe.isPrimary &&
          !pinPtrMoved &&
          !pe.target.closest('button,a,input,label,[role="button"],.uac-tactical-bay')
        ) {
          const now = performance.now();
          const isSecondTap =
            now - lastTapAt <= 750 &&
            Math.hypot(pe.clientX - lastTapClient.x, pe.clientY - lastTapClient.y) <= 44;
          const fig = pe.target.closest('figure');
          const sheetHit = Boolean(
            pe.target.closest(
              '[data-testid="chart-sheet-backdrop"],[data-testid="point-details-panel"]',
            ),
          );
          if (isSecondTap && (fig || (sheetHit && lastTapStage))) {
            lastTapAt = 0;
            const svg = fig ? fig.querySelector<SVGSVGElement>(graphs) : lastTapStage?.svg;
            const s = svg ? stages.get(svg) : lastTapStage;
            lastTapStage = undefined;
            if (s && s.map.dots.length > 0) {
              const svgRect = s.svg.getBoundingClientRect();
              const p = { x: pe.clientX - svgRect.left, y: pe.clientY - svgRect.top };
              const dg = s.actors[0]?.box;
              if (
                dg &&
                p.x >= dg.x - 18 &&
                p.x <= dg.x + dg.w + 18 &&
                p.y >= dg.y - 18 &&
                p.y <= dg.y + dg.h + 18
              ) {
                cancelAnimationFrame(pendingPinRaf);
                clearTimeout(pendingPinTimer);
                suppressPinClickUntil = now + 450;
                lastDblTapAt = now;
                triggerDoomguyHud(s, true);
                return;
              }
              const cyberBox = s.actors[1]?.box;
              const onCyberSprite =
                cyberBox &&
                p.x >= cyberBox.x - 22 &&
                p.x <= cyberBox.x + cyberBox.w + 22 &&
                p.y >= cyberBox.y - 22 &&
                p.y <= cyberBox.y + cyberBox.h + 22;
              if (dist(p, s.map.knee) <= 60 || onCyberSprite) {
                cancelAnimationFrame(pendingPinRaf);
                clearTimeout(pendingPinTimer);
                suppressPinClickUntil = now + 450;
                lastDblTapAt = now;
                triggerCyberLaserSalvo(s, true);
              }
            }
          } else if (fig) {
            const svg = fig.querySelector<SVGSVGElement>(graphs);
            lastTapStage = svg ? stages.get(svg) : undefined;
            lastTapAt = now;
            lastTapClient = { x: pe.clientX, y: pe.clientY };
          }
        }
      }
    },
    { passive: true },
  );
  listen(document, 'pointercancel', clearPointerTouch, { passive: true });
  listen(
    document,
    'touchstart',
    (e) => {
      const te = e as TouchEvent;
      if (
        te.touches.length >= 2 &&
        (te.target as Element)?.closest?.('figure,[data-testid="d3-chart-svg"]')
      ) {
        const [t0, t1] = [te.touches[0], te.touches[1]];
        pinchSpan = Math.hypot(t1.clientX - t0.clientX, t1.clientY - t0.clientY);
      }
    },
    { passive: true },
  );
  listen(
    document,
    'touchmove',
    (e) => {
      const te = e as TouchEvent;
      if (
        te.touches.length >= 2 &&
        pinchSpan > 0 &&
        (te.target as Element)?.closest?.('figure,[data-testid="d3-chart-svg"]')
      ) {
        const [t0, t1] = [te.touches[0], te.touches[1]];
        triggerPinchCharge(Math.hypot(t1.clientX - t0.clientX, t1.clientY - t0.clientY));
      }
    },
    { passive: true },
  );
  listen(
    document,
    'touchend',
    () => {
      pinchSpan = 0;
    },
    { passive: true },
  );

  listen(document, 'click', click, true);
  listen(document, 'pointermove', pointer, { passive: true });
  listen(window, 'resize', settle);
  listen(window, 'scroll', moveOrigin, { capture: true, passive: true });
  listen(
    document,
    'wheel',
    (e) => {
      if ((e.target as Element)?.closest?.('figure')) {
        const we = e as WheelEvent;
        const s = primary();
        if (s) {
          const isChartZoom = we.shiftKey || we.ctrlKey || we.metaKey;
          if (isChartZoom) {
            s.zoomCooldownUntil = performance.now() + 900;
            ripTearZoomLatched = true;
          }
          charge(s);
          if (isChartZoom) {
            after(s, 140, () => {
              refresh();
              triggerRipAndTearZoom(s, true);
              const now = performance.now();
              if (s.map.dots.length > 0 && now - s.lastZoomActAt > 1100) {
                s.lastZoomActAt = now;
                triggerTailCaliper(s, false);
              }
            });
          }
        }
        settle();
      }
    },
    { passive: true },
  );
  listen(
    document,
    'keydown',
    (e) => {
      if (!(e instanceof KeyboardEvent) || e.altKey || e.ctrlKey || e.metaKey) return;
      const tgt = e.target instanceof HTMLElement ? e.target : null;
      if (tgt?.closest('input,textarea,select,[contenteditable="true"]')) return;
      if (e.key === 'Tab') {
        if (document.querySelector('[role="dialog"][data-state="open"],[role="listbox"]')) return;
        if (!automapArmed) {
          automapArmed = true;
          const s = primary();
          if (s && s.map.dots.length > 0) {
            triggerAutomapVector(s, true);
          }
        }
      } else if (e.key === 'Escape' && automapArmed) {
        automapArmed = false;
        const s = primary();
        if (s) syncStockControlMoments(s);
      }
    },
    { passive: true },
  );
  listen(window, 'inferencex:action', (e) => {
    const detail = (e as CustomEvent<{ type?: string }>).detail;
    if (detail?.type === 'export' || pendingExportStage) {
      const st = pendingExportStage || primary();
      pendingExportStage = null;
      if (pendingExportFallbackTimer) {
        clearTimeout(pendingExportFallbackTimer);
        pendingExportFallbackTimer = 0;
      }
      if (st && !dead) {
        triggerIntermissionTally(st, true, 4400);
      }
    }
  });
  listen(window, 'doom-cheat', (e) => {
    const n = (e as CustomEvent<number>).detail;
    cheat |= 1 << n;
    for (const s of stages.values()) {
      if (n) {
        face(s);
        triggerIdkfaArsenal(s, false);
      } else {
        s.god = true;
        face(s);
        triggerGodLeader(s, false);
      }
    }
    if (n === 0) {
      document.documentElement.dataset.uacGod = 'on';
      document
        .querySelectorAll<HTMLElement>('.uac-status-face')
        .forEach((el) => (el.dataset.god = 'true'));
    }
    if (n) document.documentElement.dataset.uacArsenal = 'on';
  });
  listen(window, 'doom-idclip', () => {
    const s = primary();
    if (s) triggerIdclipPhase(s, true);
  });
  let stockSwitchTimer = 0;
  let chipPriceTimer = 0;
  const handleStockSwitchClick = (e: Event) => {
    const tgt = e.target instanceof Element ? e.target : null;
    if (!tgt) return;
    const lbl = tgt.closest<HTMLLabelElement>(
      'label[for="chart-0-pareto-frontier"],label[for="scatter-perf-ruler"],label[for="scatter-point-labels"],label[for="scatter-concurrency-labels"]',
    );
    const switchBtn =
      tgt.closest<HTMLElement>(
        '[data-testid="chart-0-pareto-frontier"],[data-testid="scatter-perf-ruler"],[data-testid="scatter-point-labels"],[data-testid="scatter-concurrency-labels"]',
      ) || (lbl ? document.querySelector<HTMLElement>(`#${CSS.escape(lbl.htmlFor)}`) : null);
    if (switchBtn) {
      const tid = switchBtn.dataset.testid || switchBtn.id || '';
      clearTimeout(stockSwitchTimer);
      stockSwitchTimer = window.setTimeout(() => {
        if (dead) return;
        const s = primary();
        if (!s) return;
        refreshStageMapOnly(s);
        if (!isStockSwitchOn(tid)) {
          syncStockControlMoments(s);
          queueLabelLayout(s);
          return;
        }
        if (tid === 'chart-0-pareto-frontier') activeStockMoment = { kind: 'pareto' };
        else if (tid === 'scatter-perf-ruler') activeStockMoment = { kind: 'perfruler' };
        else if (tid === 'scatter-point-labels') activeStockMoment = { kind: 'gpulabels' };
        else if (tid === 'scatter-concurrency-labels') activeStockMoment = { kind: 'conclabels' };
        whenPlotSettled(
          s,
          () => {
            syncStockControlMoments(s, true);
          },
          70,
        );
      }, 36);
      return;
    }
    if (tgt.closest('[data-testid="inference-tco-reset"],[data-testid="reset-tco-costs"]')) {
      if (activeStockMoment?.kind === 'chipprice') {
        activeStockMoment = fallbackActiveStockSwitch();
      }
      clearTimeout(chipPriceTimer);
      chipPriceTimer = window.setTimeout(() => {
        if (dead) return;
        const s = primary();
        if (!s) return;
        refreshStageMapOnly(s);
        const priceEl = s.layer.querySelector<HTMLElement>(
          '[data-testid="uac-plot-chipprice-archvile"]',
        );
        if (priceEl) retireActNode(s, priceEl);
        syncStockControlMoments(s);
        queueLabelLayout(s);
      }, 60);
    }
  };
  const handleChipPriceEdit = (e: Event) => {
    const tgt = e.target instanceof HTMLElement ? e.target : null;
    if (!tgt) return;
    const costInput = tgt.closest<HTMLInputElement>('input[data-testid^="cost-input-"]');
    if (!costInput) return;
    const tid = costInput.dataset.testid || '';
    const chipKey = tid.replace(/^cost-input-/, '').trim();
    if (!chipKey) return;
    const typedVal = costInput.value;
    activeStockMoment = { kind: 'chipprice', chipKey };
    clearTimeout(chipPriceTimer);
    chipPriceTimer = window.setTimeout(() => {
      if (dead) return;
      refresh();
      const s = primary();
      if (!s) return;
      whenPlotSettled(
        s,
        () => {
          const cur = s.layer.querySelector<HTMLElement>(
            '[data-testid="uac-plot-chipprice-archvile"]',
          );
          const st = computeChipPriceState(s, chipKey, typedVal);
          if (!cur || !st || cur.dataset.recomputeSig !== st.sig) {
            triggerChipPriceArchvile(s, chipKey, typedVal, true);
          }
        },
        80,
      );
    }, 120);
  };
  listen(document, 'click', handleStockSwitchClick);
  listen(document, 'input', (e) => {
    handleChipPriceEdit(e);
    if (tableCrucibleActive || document.querySelector('[data-testid="inference-results-table"]')) {
      tableCrucibleActive = true;
      clearTimeout(tableCrucibleTimer);
      tableCrucibleTimer = window.setTimeout(() => {
        tableCrucibleTimer = 0;
        if (!dead && tableCrucibleActive) syncTableCrucibleDom(false);
      }, 36);
    }
  });
  if (typeof document !== 'undefined' && document.fonts?.load) {
    document.fonts.load('700 12px UacChakra').catch(() => {});
  }
  listen(window, 'change', (e) => {
    handleChipPriceEdit(e);
    const tgt = e.target as HTMLElement | null;
    if (
      tgt?.closest('[data-testid="inference-tco-prices"]') &&
      !tgt?.matches('input[data-testid^="cost-input-"]')
    ) {
      const s = primary();
      if (s) {
        scheduleCostTierArmor(s.map.peak?.yVal ?? 0, readCostTierUiSig());
        settle();
      }
    }
  });
  listen(window, 'popstate', settle);
  listen(window, 'resize', settle, { passive: true });
  listen(forced, 'change', settle);
  listen(reduce, 'change', () => {
    syncIdleLoop();
    settle();
  });
  listen(document, 'visibilitychange', () => {
    syncIdleLoop();
    for (const s of stages.values()) {
      for (const a of s.layer.getAnimations({ subtree: true }))
        if (document.hidden) a.pause();
        else if (!reduce.matches) a.play();
      for (const a of s.under.getAnimations({ subtree: true }))
        if (document.hidden) a.pause();
        else if (!reduce.matches) a.play();
    }
    if (!document.hidden) settle();
  });
  syncIdleLoop();
  const timers = [135, 580].map((n) => window.setTimeout(queue, n));
  return () => {
    dead = true;
    clearInterval(idleTimer);
    clearMatrix();
    obs.disconnect();
    resize.disconnect();
    cleanups.forEach((f) => f());
    timers.forEach(clearTimeout);
    clearTimeout(refreshTimer);
    clearTimeout(panelAvoidTimer);
    cancelAnimationFrame(pointerRaf);
    cancelAnimationFrame(pendingPinRaf);
    clearTimeout(pendingPinTimer);
    clearTimeout(invulnPinTimer);
    clearTimeout(modelSweepFollowTimer);
    clearTimeout(late);
    clearTimeout(late2);
    clearTimeout(late3);
    cancelAnimationFrame(queued);
    cancelAnimationFrame(scrollFrame);
    clearTimeout(pulseTimer);
    cancelAnimationFrame(pulseRaf1);
    cancelAnimationFrame(pulseRaf2);
    clearTimeout(summonTimer);
    clearTimeout(pendingRunStepTimer);
    clearTimeout(pendingChangelogTimer);
    clearTimeout(pendingCostTierTimer);
    clearTimeout(stockSwitchTimer);
    clearTimeout(chipPriceTimer);
    clearTableCrucible(true);
    clearViewportMomentPlate();
    badgeProbeHost?.remove();
    badgeProbeHost = null;
    badgeProbe = null;
    badgeProbePool = [];
    pulse?.remove();
    summonBanner?.remove();
    document.querySelectorAll('[data-testid="uac-tactical-bay"]').forEach((n) => n.remove());
    for (const s of stages.values()) retire(s);
    delete document.documentElement.dataset.uacArsenal;
  };
}
