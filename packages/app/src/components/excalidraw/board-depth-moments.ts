import {
  displayRunName,
  formatConcLabel,
  formatFrameworkDisplay,
  formatSeconds,
  isZhLocale,
  type PlotActorPose,
  type Rect,
  type RichPoint,
  type SetPieceScene,
  shortHardware,
  t,
} from './board-canvas-setpieces';

export const lastDepthPropCoords: Record<
  string,
  { x: number; y: number; w: number; h: number } | undefined
> = {};

export interface SeriesTieSummary {
  tied: boolean;
  pctGap: number;
  seriesA: string;
  seriesB: string;
  runA: RichPoint;
  runB: RichPoint;
  bubbleEn: string;
  bubbleZh: string;
  summaryEn: string;
  summaryZh: string;
}

export interface RobotReactionState {
  poseSprite: 'mood-robot.webp' | 'robot-review.webp' | 'robot-worry.webp' | 'robot-glitch.webp';
  stickShrug: boolean;
  mood: 'placard' | 'shrug-tie' | 'glitch-tail' | 'worry-tail' | 'review' | 'cheer';
  tiltDeg: number;
  bounceAmp: number;
  signLine1: string;
  signLine2: string;
  speech: string;
  ratioValue: number;
  focusPoint: RichPoint;
  tie?: SeriesTieSummary;
}

export interface EraserSweepState {
  mode: 'preview' | 'erase' | 'restore';
  seriesName: string;
  pointsNorm: {
    ux: number;
    uy: number;
    rawX?: number;
    rawY?: number;
    conc?: number;
  }[];
  peakRunLabel: string;
  peakRawY?: number;
  startedAt: number;
  durationMs: number;
  pinned: boolean;
}

export interface LockedPointSnapshot {
  key: string;
  runLabel: string;
  shortHw: string;
  conc?: number;
  rawX?: number;
  rawY?: number;
  normX: number;
  normY: number;
  precision: string;
}

export interface DepthPalette {
  blueprint: boolean;
  ink: string;
  mutedInk: string;
  pillBg: string;
  pillBorder: string;
  accentPurple: string;
  accentTeal: string;
  accentAmber: string;
  laserA: string;
  laserB: string;
}

export interface DepthDrawHelpers {
  drawRoughRect: (
    ctx: CanvasRenderingContext2D,
    x: number,
    y: number,
    w: number,
    h: number,
    seed: number,
    fill?: string,
    strokeWidth?: number,
  ) => void;
  drawRoughLine: (
    ctx: CanvasRenderingContext2D,
    x1: number,
    y1: number,
    x2: number,
    y2: number,
    seed: number,
    strokeWidth?: number,
  ) => void;
  drawRoughEllipse: (
    ctx: CanvasRenderingContext2D,
    cx: number,
    cy: number,
    rx: number,
    ry: number,
    seed: number,
    fill?: string,
    strokeWidth?: number,
  ) => void;
  drawCurvedArrow: (
    ctx: CanvasRenderingContext2D,
    sx: number,
    sy: number,
    cx: number,
    cy: number,
    ex: number,
    ey: number,
    color: string,
    seed: number,
    progress?: number,
  ) => void;
  drawPlotCalloutCard: (
    ctx: CanvasRenderingContext2D,
    lines: string[],
    anchorX: number,
    anchorY: number,
    plotW: number,
    plotH: number,
    borderColor: string,
    bgColor: string,
    inkColor: string,
    seed: number,
    compact: boolean,
    softBlocked: Rect[],
    hardBlocked: Rect[],
  ) => Rect;
  placeNonOverlappingPill: (
    text: string,
    preferX: number,
    preferY: number,
    borderColor: string,
    fontSize: number,
    candidates?: [number, number][],
  ) => Rect | undefined;
  formatCompactNumber: (value: number | undefined) => string;
  rectOverlaps: (a: Rect, b: Rect, pad?: number) => boolean;
}

const ART_BASE = '/decorative/excalidraw/';
const spriteCache = new Map<string, HTMLImageElement>();
const spriteWaiters = new Set<() => void>();

export function getLibrarySprite(
  filename: string,
  onReady?: () => void,
): HTMLImageElement | undefined {
  if (typeof window === 'undefined' || typeof document === 'undefined') return undefined;
  if (!document.documentElement.classList.contains('excalidraw')) return undefined;
  if (onReady) spriteWaiters.add(onReady);
  let img = spriteCache.get(filename);
  if (!img) {
    img = new Image();
    img.decoding = 'async';
    img.addEventListener('load', () => {
      const callbacks = [...spriteWaiters];
      for (const cb of callbacks) cb();
    });
    img.src = `${ART_BASE}${filename}`;
    spriteCache.set(filename, img);
  }
  if (img.complete && img.naturalWidth > 0) return img;
  return undefined;
}

export function clearSpriteWaiter(cb: () => void) {
  spriteWaiters.delete(cb);
}

export function drawSpriteContained(
  ctx: CanvasRenderingContext2D,
  img: HTMLImageElement | undefined,
  x: number,
  y: number,
  w: number,
  h: number,
  alpha = 1,
): boolean {
  if (!img || !img.complete || img.naturalWidth <= 0 || img.naturalHeight <= 0) return false;
  const scale = Math.min(w / img.naturalWidth, h / img.naturalHeight);
  const dw = img.naturalWidth * scale;
  const dh = img.naturalHeight * scale;
  const dx = x + (w - dw) * 0.5;
  const dy = y + (h - dh) * 0.5;
  ctx.save();
  ctx.globalAlpha *= alpha;
  ctx.drawImage(img, dx, dy, dw, dh);
  ctx.restore();
  return true;
}

function drawPropBadgePlate(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
  strokeColor: string,
  blueprint: boolean,
) {
  ctx.save();
  ctx.fillStyle = blueprint ? 'rgba(248, 250, 252, 0.95)' : 'rgba(255, 255, 255, 0.97)';
  ctx.strokeStyle = strokeColor;
  ctx.lineWidth = 1.15;
  ctx.beginPath();
  ctx.roundRect(x - 2, y - 2, w + 4, h + 4, 5);
  ctx.fill();
  ctx.stroke();
  ctx.restore();
}

export function makePointIdentityKey(p: RichPoint): string {
  const hw = shortHardware(p.name || p.hwKey);
  const fw = formatFrameworkDisplay(p.framework, `${p.name} ${p.hwKey}`);
  const conc = p.conc ?? -1;
  const prec = (p.precision || '').toUpperCase();
  return `${hw}|${fw}|${prec}|${conc}`;
}

export function seriesIdentityName(p: RichPoint): string {
  const raw = (p.name || '').trim();
  if (raw) return raw;
  const hw = shortHardware(p.hwKey || p.name);
  const fw = formatFrameworkDisplay(p.framework, `${p.name} ${p.hwKey}`);
  return fw ? `${hw} (${fw})` : hw;
}

function wrapCanvasLine(ctx: CanvasRenderingContext2D, text: string, maxW: number): string[] {
  const cleaned = text.trim();
  if (!cleaned) return [];
  if (ctx.measureText(cleaned).width <= maxW) return [cleaned];
  const hasSpaces = /\s/.test(cleaned);
  if (hasSpaces) {
    const words = cleaned.split(/\s+/);
    const out: string[] = [];
    let cur = '';
    for (const w of words) {
      const cand = cur ? `${cur} ${w}` : w;
      if (ctx.measureText(cand).width <= maxW || !cur) {
        cur = cand;
      } else {
        out.push(cur);
        cur = w;
      }
    }
    if (cur) out.push(cur);
    return out;
  }
  const out: string[] = [];
  let cur = '';
  for (const ch of cleaned) {
    const cand = cur + ch;
    if (ctx.measureText(cand).width <= maxW || !cur) {
      cur = cand;
    } else {
      out.push(cur);
      cur = ch;
    }
  }
  if (cur) out.push(cur);
  return out;
}

function rectOverlapArea(a: Rect, b: Rect, pad = 2): number {
  const ox = Math.max(0, Math.min(a.right + pad, b.right) - Math.max(a.left - pad, b.left));
  const oy = Math.max(0, Math.min(a.bottom + pad, b.bottom) - Math.max(a.top - pad, b.top));
  return ox * oy;
}

export function findCleanPlotSlot(
  plotW: number,
  plotH: number,
  boxW: number,
  boxH: number,
  anchorX: number,
  anchorY: number,
  softBlocked: Rect[],
  hardBlocked: Rect[],
  rectOverlaps: (a: Rect, b: Rect, pad?: number) => boolean,
): { x: number; y: number; cleanHard: boolean } {
  let bestX = Math.max(6, Math.min(plotW - boxW - 6, plotW - boxW - 10));
  let bestY = 8;
  let bestScore = Infinity;
  let bestHardArea = Infinity;
  const steps = 12;
  const spanX = Math.max(0, plotW - boxW - 12);
  const spanY = Math.max(0, plotH - boxH - 12);
  for (let gy = 0; gy <= steps; gy++) {
    for (let gx = 0; gx <= steps; gx++) {
      const cx = Math.round(6 + (spanX * gx) / steps);
      const cy = Math.round(6 + (spanY * gy) / steps);
      const cand: Rect = { left: cx, top: cy, right: cx + boxW, bottom: cy + boxH };
      let hardArea = 0;
      for (const hb of hardBlocked) {
        if (rectOverlaps(cand, hb, 3)) hardArea += Math.max(1, rectOverlapArea(cand, hb, 3));
      }
      let softArea = 0;
      for (const sb of softBlocked) {
        if (rectOverlaps(cand, sb, 2)) softArea += Math.max(1, rectOverlapArea(cand, sb, 2));
      }
      const dist = Math.hypot(cx + boxW * 0.5 - anchorX, cy + boxH * 0.5 - anchorY);
      const score = hardArea * 2_000_000 + softArea * 4_000 + dist * 0.35;
      if (score < bestScore) {
        bestScore = score;
        bestHardArea = hardArea;
        bestX = cx;
        bestY = cy;
        if (hardArea === 0 && softArea === 0 && dist < 130) {
          return { x: bestX, y: bestY, cleanHard: true };
        }
      }
    }
  }
  return { x: bestX, y: bestY, cleanHard: bestHardArea === 0 };
}

export function computeSeriesTieReaction(
  s: SetPieceScene,
  fmtNum: (v: number | undefined) => string,
  hoverPt?: RichPoint,
  pinPt?: RichPoint,
  forceClosest = false,
): SeriesTieSummary | undefined {
  if (s.points.length < 2) return undefined;

  const makeTieSummary = (a: RichPoint, b: RichPoint, pct: number): SeriesTieSummary => {
    const sA = seriesIdentityName(a);
    const sB = seriesIdentityName(b);
    const yA = fmtNum(a.rawY);
    const yB = fmtNum(b.rawY);
    const pctTxt = `${pct.toFixed(1)}%`;
    const valsEn = yA && yB ? ` (${yA} vs ${yB})` : '';
    const valsZh = yA && yB ? `（${yA} 对比 ${yB}）` : '';
    return {
      tied: pct <= 2,
      pctGap: pct,
      seriesA: sA,
      seriesB: sB,
      runA: a,
      runB: b,
      bubbleEn: `¯\\_(ツ)_/¯ ${sA} ≈ ${sB} · Δ${pctTxt}${valsEn}`,
      bubbleZh: `¯\\_(ツ)_/¯ ${sA} ≈ ${sB} · 差 ${pctTxt}${valsZh}`,
      summaryEn: `Tie shrug: ${sA} vs ${sB} within Δ${pctTxt}${valsEn}`,
      summaryZh: `平手耸肩：${sA} 对比 ${sB} 差距 Δ${pctTxt}${valsZh}`,
    };
  };

  const focus = hoverPt ?? pinPt;
  if (focus && focus.rawY !== undefined && focus.rawY > 0) {
    const focusSeries = seriesIdentityName(focus);
    let closestPeer: RichPoint | undefined;
    let closestPct = Infinity;
    for (const p of s.points) {
      const peerSeries = seriesIdentityName(p);
      if (peerSeries === focusSeries || p.rawY === undefined || p.rawY <= 0) continue;
      const denom = Math.max(focus.rawY, p.rawY);
      const pct = (Math.abs(focus.rawY - p.rawY) / denom) * 100;
      if (pct < closestPct) {
        closestPct = pct;
        closestPeer = p;
      }
    }
    if (closestPeer && (closestPct <= 2 || forceClosest)) {
      return makeTieSummary(focus, closestPeer, closestPct);
    }
  }

  // Rank series leaders in the metric's better direction (#1 best series vs #2 runner-up series)
  const lowerBetter = Boolean(s.lowerIsBetterY);
  const bySeries = new Map<string, RichPoint>();
  for (const p of s.points) {
    const key = seriesIdentityName(p);
    if (!key) continue;
    const prev = bySeries.get(key);
    if (
      !prev ||
      (p.rawY !== undefined && prev.rawY !== undefined
        ? lowerBetter
          ? p.rawY < prev.rawY
          : p.rawY > prev.rawY
        : lowerBetter
          ? p.y > prev.y
          : p.y < prev.y)
    ) {
      bySeries.set(key, p);
    }
  }
  const leaders = [...bySeries.values()].sort((a, b) =>
    a.rawY !== undefined && b.rawY !== undefined
      ? lowerBetter
        ? a.rawY - b.rawY
        : b.rawY - a.rawY
      : lowerBetter
        ? b.y - a.y
        : a.y - b.y,
  );

  // Closest cross-series pair across plotted runs (secondary note when #1 and #2 are not tied)
  let bestPair: [RichPoint, RichPoint] | undefined;
  let bestPct = Infinity;
  for (let i = 0; i < leaders.length - 1; i++) {
    const a = leaders[i]!;
    const b = leaders[i + 1]!;
    if (a.rawY !== undefined && b.rawY !== undefined && a.rawY > 0 && b.rawY > 0) {
      const pct = (Math.abs(a.rawY - b.rawY) / Math.max(a.rawY, b.rawY)) * 100;
      if (pct < bestPct) {
        bestPct = pct;
        bestPair = [a, b];
      }
    }
  }
  if (!bestPair || bestPct > 2) {
    for (let i = 0; i < s.points.length; i++) {
      const a = s.points[i]!;
      if (a.rawY === undefined || a.rawY <= 0) continue;
      const sA = seriesIdentityName(a);
      for (let j = i + 1; j < s.points.length; j++) {
        const b = s.points[j]!;
        if (b.rawY === undefined || b.rawY <= 0) continue;
        if (seriesIdentityName(b) === sA) continue;
        const pct = (Math.abs(a.rawY - b.rawY) / Math.max(a.rawY, b.rawY)) * 100;
        if (pct < bestPct) {
          bestPct = pct;
          bestPair = [a, b];
        }
      }
    }
  }

  // Primary comparison: top two series (#1 vs #2)
  if (leaders.length >= 2) {
    const topA = leaders[0]!;
    const topB = leaders[1]!;
    const topPct =
      topA.rawY !== undefined && topB.rawY !== undefined && Math.max(topA.rawY, topB.rawY) > 0
        ? (Math.abs(topA.rawY - topB.rawY) / Math.max(topA.rawY, topB.rawY)) * 100
        : 0;
    if (topPct <= 2) {
      return makeTieSummary(topA, topB, topPct);
    }
    const sTopA = seriesIdentityName(topA);
    const sTopB = seriesIdentityName(topB);
    const yTopA = fmtNum(topA.rawY);
    const yTopB = fmtNum(topB.rawY);
    const topPctTxt = `${topPct.toFixed(1)}%`;
    const topValsEn = yTopA && yTopB ? ` (${yTopA} vs ${yTopB})` : '';
    const topValsZh = yTopA && yTopB ? `（${yTopA} 对比 ${yTopB}）` : '';
    let subEn = '';
    let subZh = '';
    if (bestPair && bestPct <= 2) {
      const sSubA = seriesIdentityName(bestPair[0]);
      const sSubB = seriesIdentityName(bestPair[1]);
      const ySubA = fmtNum(bestPair[0].rawY);
      const ySubB = fmtNum(bestPair[1].rawY);
      const subPctTxt = `${bestPct.toFixed(1)}%`;
      const subValsEn = ySubA && ySubB ? ` (${ySubA} vs ${ySubB})` : '';
      const subValsZh = ySubA && ySubB ? `（${ySubA} 对比 ${ySubB}）` : '';
      subEn = ` · tie ${sSubA} ≈ ${sSubB} · Δ${subPctTxt}${subValsEn}`;
      subZh = ` · 平手 ${sSubA} ≈ ${sSubB} · 差 ${subPctTxt}${subValsZh}`;
    }
    return {
      tied: false,
      pctGap: topPct,
      seriesA: sTopA,
      seriesB: sTopB,
      runA: topA,
      runB: topB,
      bubbleEn: `¯\\_(ツ)_/¯ #1 ${sTopA} vs #2 ${sTopB} · Δ${topPctTxt}${topValsEn}${subEn}`,
      bubbleZh: `¯\\_(ツ)_/¯ #1 ${sTopA} 对比 #2 ${sTopB} · 差 ${topPctTxt}${topValsZh}${subZh}`,
      summaryEn: `Top-2 series: #1 ${sTopA} vs #2 ${sTopB} Δ${topPctTxt}${topValsEn}${subEn}`,
      summaryZh: `榜首双序列：#1 ${sTopA} 对比 #2 ${sTopB} 差 ${topPctTxt}${topValsZh}${subZh}`,
    };
  }

  if (bestPair && (bestPct <= 2 || forceClosest)) {
    return makeTieSummary(bestPair[0], bestPair[1], bestPct);
  }
  return undefined;
}

export function computeRobotReaction(
  s: SetPieceScene,
  fmtNum: (v: number | undefined) => string,
  pinPt?: RichPoint,
  hoverPt?: RichPoint,
  skeptical = false,
  forceTieShrug = false,
): RobotReactionState {
  const tie = computeSeriesTieReaction(s, fmtNum, hoverPt, pinPt, forceTieShrug);
  const focus = pinPt ?? hoverPt ?? s.knee;
  if (tie && (forceTieShrug || (!skeptical && tie.tied))) {
    return {
      poseSprite: 'robot-worry.webp',
      stickShrug: true,
      mood: 'shrug-tie',
      tiltDeg: -7,
      bounceAmp: 2.2,
      signLine1: t(`≈ TIE · Δ${tie.pctGap.toFixed(1)}%`, `≈ 平手 · Δ${tie.pctGap.toFixed(1)}%`),
      signLine2: `${shortHardware(tie.runA.name)} ≈ ${shortHardware(tie.runB.name)}`,
      speech: t(tie.bubbleEn, tie.bubbleZh),
      ratioValue: 1,
      focusPoint: tie.runA,
      tie,
    };
  }

  let ratio: number;
  let signLine1: string;
  if (focus.p99Ttft && focus.medianTtft && focus.medianTtft > 0) {
    ratio = focus.p99Ttft / focus.medianTtft;
    signLine1 = t(`P99/med ${ratio.toFixed(2)}×`, `P99/中位 ${ratio.toFixed(2)}×`);
  } else if (focus.p90Ttft && focus.medianTtft && focus.medianTtft > 0) {
    ratio = focus.p90Ttft / focus.medianTtft;
    signLine1 = t(`P90/med ${ratio.toFixed(2)}×`, `P90/中位 ${ratio.toFixed(2)}×`);
  } else {
    const ys = s.points
      .map((p) => p.rawY)
      .filter((v): v is number => v !== undefined && v > 0)
      .sort((a, b) => a - b);
    const medY =
      ys.length === 0
        ? 1
        : ys.length % 2 === 1
          ? ys[(ys.length - 1) / 2]!
          : (ys[ys.length / 2 - 1]! + ys[ys.length / 2]!) / 2;
    ratio = focus.rawY && medY > 0 ? focus.rawY / medY : 1;
    signLine1 = t(`Y/med ${ratio.toFixed(2)}×`, `产出/中位 ${ratio.toFixed(2)}×`);
  }

  const hwShort = shortHardware(focus.name || focus.hwKey);
  const concSuffix = focus.conc ? `, c${focus.conc}` : '';
  const tailDetail =
    focus.p99Ttft && focus.medianTtft
      ? ` (${formatSeconds(focus.medianTtft)}→${formatSeconds(focus.p99Ttft)})`
      : focus.rawY
        ? ` (${fmtNum(focus.rawY)})`
        : '';
  const signLine2 = `${hwShort}${concSuffix}${tailDetail}`;

  if (skeptical) {
    return {
      poseSprite: 'robot-review.webp',
      stickShrug: false,
      mood: 'review',
      tiltDeg: -5,
      bounceAmp: 1.8,
      signLine1,
      signLine2,
      speech: t('Audit that curve!', '复核这条曲线！'),
      ratioValue: ratio,
      focusPoint: focus,
    };
  }
  if ((pinPt || hoverPt) && focus.p99Ttft && focus.medianTtft && ratio >= 4) {
    return {
      poseSprite: 'robot-glitch.webp',
      stickShrug: false,
      mood: 'glitch-tail',
      tiltDeg: 8,
      bounceAmp: 2.6,
      signLine1,
      signLine2,
      speech: t('⚡ P99 tail spike!', '⚡ P99 尾延陡增！'),
      ratioValue: ratio,
      focusPoint: focus,
    };
  }
  if ((pinPt || hoverPt) && focus.p99Ttft && focus.medianTtft && ratio >= 2.5) {
    return {
      poseSprite: 'robot-worry.webp',
      stickShrug: false,
      mood: 'worry-tail',
      tiltDeg: -6,
      bounceAmp: 2,
      signLine1,
      signLine2,
      speech: t('Watch the P99 gap!', '留意 P99 尾延！'),
      ratioValue: ratio,
      focusPoint: focus,
    };
  }
  return {
    poseSprite: 'mood-robot.webp',
    stickShrug: false,
    mood: pinPt || hoverPt ? 'placard' : 'cheer',
    tiltDeg: pinPt || hoverPt ? 4 : 0,
    bounceAmp: pinPt || hoverPt ? 2.1 : 1.2,
    signLine1,
    signLine2,
    speech: pinPt
      ? t('Pinned run ratio!', '已锁定实测比值！')
      : t('Holding knee ratio!', '举牌帕累托拐点！'),
    ratioValue: ratio,
    focusPoint: focus,
  };
}

export function drawRobotCharacterOverlay(
  ctx: CanvasRenderingContext2D,
  s: SetPieceScene,
  robotScreen: { x: number; y: number; half: number } | undefined,
  reaction: RobotReactionState,
  showPlacard: boolean,
  now: number,
  compact: boolean,
  palette: DepthPalette,
  helpers: DepthDrawHelpers,
  localBlocked: Rect[],
  hardBlockedLocal: Rect[],
  onSpriteReady: () => void,
): Rect | undefined {
  if (!robotScreen) return undefined;
  const rx = robotScreen.x - s.left;
  const ry = robotScreen.y - s.top;
  const half = robotScreen.half;
  if (rx < -20 || rx > s.width + 20 || ry < -20 || ry > s.height + 20) return undefined;

  ctx.save();
  const wobble = Math.sin(now * 0.0085) * 3;
  const tipX = rx + wobble;
  const tipY = Math.max(6, ry - half - 7);
  const sparkCol =
    reaction.mood === 'glitch-tail'
      ? '#e03131'
      : reaction.mood === 'shrug-tie' || reaction.mood === 'worry-tail'
        ? palette.accentAmber
        : palette.accentTeal;

  ctx.strokeStyle = sparkCol;
  ctx.lineWidth = 1.45;
  ctx.beginPath();
  ctx.moveTo(rx, ry - half + 2);
  ctx.quadraticCurveTo(rx - wobble * 0.8, ry - half - 3, tipX, tipY);
  ctx.stroke();

  ctx.fillStyle = sparkCol;
  ctx.beginPath();
  ctx.arc(tipX, tipY, 2.3, 0, Math.PI * 2);
  ctx.fill();

  const wavePhase = (now * 0.003) % 1;
  ctx.globalAlpha = 0.82 - wavePhase * 0.45;
  for (const side of [-1, 1]) {
    ctx.beginPath();
    ctx.arc(
      tipX + side * (4 + wavePhase * 3),
      tipY - 1,
      4.5 + wavePhase * 3.5,
      side > 0 ? -0.65 : Math.PI - 0.65,
      side > 0 ? 0.65 : Math.PI + 0.65,
    );
    ctx.stroke();
  }
  ctx.globalAlpha = 1;

  // When shrug-tie is active, the DOM .excalidraw-tie-bubble renders the full multi-line tie bubble cleanly above stock labels
  if (!showPlacard || reaction.mood === 'shrug-tie') {
    ctx.restore();
    return undefined;
  }

  const font1 = compact
    ? '700 11.5px Excalifont, Virgil, "Comic Sans MS", cursive, sans-serif'
    : '700 12px Excalifont, Virgil, "Comic Sans MS", cursive, sans-serif';
  const font2 = compact
    ? '600 11px Excalifont, Virgil, "Comic Sans MS", cursive, sans-serif'
    : '600 11.5px Excalifont, Virgil, "Comic Sans MS", cursive, sans-serif';
  ctx.font = font1;
  const w1 = ctx.measureText(reaction.signLine1).width;
  ctx.font = font2;
  const w2 = ctx.measureText(reaction.signLine2).width;
  const signW = Math.min(compact ? 196 : 228, Math.max(108, Math.ceil(Math.max(w1, w2)) + 16));
  const signH = compact ? 34 : 37;

  const slot = findCleanPlotSlot(
    s.width,
    s.height,
    signW,
    signH,
    rx,
    ry - half - signH - 12,
    localBlocked,
    hardBlockedLocal,
    helpers.rectOverlaps,
  );
  // On compact viewports, never draw the passive placard if no 0 px² hard-collision-free slot exists
  if (compact && !slot.cleanHard) {
    ctx.restore();
    return undefined;
  }

  const chosenX = slot.x;
  const chosenY = slot.y;
  const placardFill = palette.blueprint ? 'rgba(28, 45, 72, 0.96)' : 'rgba(255, 249, 219, 0.96)';
  const placardBorder = reaction.mood === 'glitch-tail' ? '#e03131' : palette.accentAmber;

  if (Math.hypot(chosenX + signW * 0.5 - rx, chosenY + signH - (ry - half)) < 96) {
    ctx.strokeStyle = placardBorder;
    helpers.drawRoughLine(
      ctx,
      rx - 7,
      ry - half + 6,
      chosenX + signW * 0.34,
      chosenY + signH,
      811,
      1.3,
    );
    helpers.drawRoughLine(
      ctx,
      rx + 7,
      ry - half + 6,
      chosenX + signW * 0.66,
      chosenY + signH,
      813,
      1.3,
    );
  }

  ctx.save();
  ctx.translate(chosenX + signW * 0.5, chosenY + signH * 0.5);
  ctx.strokeStyle = placardBorder;
  helpers.drawRoughRect(ctx, -signW * 0.5, -signH * 0.5, signW, signH, 817, placardFill, 1.55);
  ctx.fillStyle = palette.ink;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.font = font1;
  ctx.fillText(reaction.signLine1, 0, -signH * 0.22);
  ctx.font = font2;
  ctx.fillStyle = palette.mutedInk;
  ctx.fillText(reaction.signLine2, 0, signH * 0.23);
  ctx.restore();

  const placardRect: Rect = {
    left: chosenX,
    top: chosenY,
    right: chosenX + signW,
    bottom: chosenY + signH,
  };
  localBlocked.push(placardRect);
  hardBlockedLocal.push(placardRect);

  if (!compact && reaction.mood === 'placard') {
    const bubbleImg = getLibrarySprite('speech-bubble.webp', onSpriteReady);
    ctx.font = font2;
    const bw = Math.min(168, Math.max(96, Math.ceil(ctx.measureText(reaction.speech).width) + 22));
    const bh = 28;
    const bx = rx + half + bw + 10 < s.width - 4 ? rx + half + 8 : Math.max(6, rx - half - bw - 8);
    const by = Math.max(6, Math.min(s.height - bh - 6, ry - 12));
    const bRect: Rect = { left: bx, top: by, right: bx + bw, bottom: by + bh };
    if (
      !hardBlockedLocal.some((b) => helpers.rectOverlaps(bRect, b, 3)) &&
      !localBlocked.some((b) => helpers.rectOverlaps(bRect, b, 2))
    ) {
      ctx.save();
      if (!palette.blueprint && bubbleImg) {
        ctx.drawImage(bubbleImg, bx, by, bw, bh);
      } else {
        ctx.strokeStyle = palette.accentPurple;
        helpers.drawRoughRect(ctx, bx, by, bw, bh - 2, 823, 'rgba(255, 255, 255, 0.14)', 1.2);
      }
      ctx.fillStyle = palette.ink;
      ctx.font = font2;
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText(reaction.speech, bx + bw * 0.5, by + bh * 0.45);
      ctx.restore();
      localBlocked.push(bRect);
      hardBlockedLocal.push(bRect);
    }
  }

  ctx.restore();
  return placardRect;
}

// ============================================================================
// Moment A: Excalidraw Welcome-Screen Curved Hint Arrows (>= 11.5px–13px font)
// ============================================================================
export function drawWelcomeScreenHints(
  ctx: CanvasRenderingContext2D,
  s: SetPieceScene,
  compact: boolean,
  showCard: boolean,
  palette: DepthPalette,
  helpers: DepthDrawHelpers,
  localBlocked: Rect[],
  hardBlockedLocal: Rect[],
): Rect | undefined {
  ctx.save();
  const fontSize = compact ? 11.5 : 13;
  const placePaperHint = (
    label: string,
    cx: number,
    cy: number,
    accent: string,
    seed: number,
    reserveLeftIcon = false,
  ): Rect | undefined => {
    ctx.font = `700 ${fontSize}px Excalifont, Virgil, "Comic Sans MS", cursive, sans-serif`;
    const iconPad = reserveLeftIcon ? 30 : 0;
    const maxW = Math.max(120, s.width - 14);
    const textLines = wrapCanvasLine(ctx, label, maxW - 14 - iconPad);
    const measuredW = Math.max(...textLines.map((ln) => Math.ceil(ctx.measureText(ln).width)), 64);
    const w = Math.min(maxW, measuredW + 14 + iconPad);
    const lineH = Math.round(fontSize * 1.25);
    const h = Math.max(reserveLeftIcon ? 28 : 22, textLines.length * lineH + 8);
    const slot = findCleanPlotSlot(
      s.width,
      s.height,
      w,
      h,
      cx,
      cy,
      localBlocked,
      hardBlockedLocal,
      helpers.rectOverlaps,
    );
    if (compact && !slot.cleanHard) return undefined;
    const cand: Rect = { left: slot.x, top: slot.y, right: slot.x + w, bottom: slot.y + h };
    ctx.save();
    const bgFill = palette.blueprint ? 'rgba(19, 34, 60, 0.92)' : 'rgba(255, 253, 245, 0.92)';
    ctx.strokeStyle = accent;
    helpers.drawRoughRect(ctx, cand.left, cand.top, w, h, seed, bgFill, 1.3);
    ctx.font = `700 ${fontSize}px Excalifont, Virgil, "Comic Sans MS", cursive, sans-serif`;
    ctx.textAlign = 'left';
    ctx.textBaseline = 'top';
    ctx.fillStyle = palette.ink;
    textLines.forEach((ln, idx) => {
      ctx.fillText(ln, cand.left + 7 + iconPad, cand.top + 4 + idx * lineH);
    });
    ctx.restore();
    localBlocked.push(cand);
    hardBlockedLocal.push(cand);
    return cand;
  };

  const hintInk = palette.blueprint ? '#a5d8ff' : '#3b2e58';
  const hx = s.highest.x - s.left;
  const hy = s.highest.y - s.top;
  const peakY = helpers.formatCompactNumber(s.highest.rawY);
  const lowerBetter = Boolean(s.lowerIsBetterY);
  const leaderPill = placePaperHint(
    compact
      ? t(
          lowerBetter
            ? `★ #1 Low: ${shortHardware(s.highest.name)}${peakY ? ` · ${peakY}` : ''}`
            : `★ Leader: ${shortHardware(s.highest.name)}${peakY ? ` · ${peakY}` : ''}`,
          lowerBetter
            ? `★ 最优最低：${shortHardware(s.highest.name)}${peakY ? ` · ${peakY}` : ''}`
            : `★ 榜首：${shortHardware(s.highest.name)}${peakY ? ` · ${peakY}` : ''}`,
        )
      : t(
          lowerBetter
            ? `★ Welcome hint: #1 Lowest ${displayRunName(s.highest)}${peakY ? ` (${peakY})` : ''}`
            : `★ Welcome hint: #1 ${displayRunName(s.highest)}${peakY ? ` (${peakY})` : ''}`,
          lowerBetter
            ? `★ 欢迎指引：#1 最低 ${displayRunName(s.highest)}${peakY ? `（${peakY}）` : ''}`
            : `★ 欢迎指引：#1 ${displayRunName(s.highest)}${peakY ? `（${peakY}）` : ''}`,
        ),
    Math.min(s.width - 140, hx + 58),
    Math.max(38, hy + (lowerBetter ? -42 : 28)),
    palette.accentAmber,
    905,
    true,
  );
  if (leaderPill) {
    lastDepthPropCoords['welcome-bulb'] = {
      x: Math.round(leaderPill.left + 3),
      y: Math.round(leaderPill.top + Math.max(1, (leaderPill.bottom - leaderPill.top - 26) * 0.5)),
      w: 26,
      h: 26,
    };
    const sx =
      leaderPill.left > hx + 8
        ? leaderPill.left - 2
        : leaderPill.right < hx - 8
          ? leaderPill.right + 2
          : (leaderPill.left + leaderPill.right) * 0.5;
    const sy = leaderPill.top > hy ? leaderPill.top - 2 : leaderPill.bottom + 2;
    const dx = hx - sx;
    const dy = hy - sy;
    const len = Math.max(1, Math.hypot(dx, dy));
    if (len > 14) {
      helpers.drawCurvedArrow(
        ctx,
        sx,
        sy,
        (sx + hx) * 0.5 - dy * 0.16,
        (sy + hy) * 0.5 + dx * 0.12,
        hx - (dx / len) * 10,
        hy - (dy / len) * 10,
        palette.accentAmber,
        907,
        1,
      );
    }
  }

  if (!compact && Math.hypot(s.widest.x - s.highest.x, s.widest.y - s.highest.y) > 26) {
    const wx = s.widest.x - s.left;
    const wy = s.widest.y - s.top;
    const fastX = helpers.formatCompactNumber(s.widest.rawX);
    const fastPill = placePaperHint(
      t(
        `⚡ Highest X: ${displayRunName(s.widest)}${fastX ? ` (${fastX})` : ''}`,
        `⚡ 最高横轴：${displayRunName(s.widest)}${fastX ? `（${fastX}）` : ''}`,
      ),
      Math.max(24, wx - 130),
      Math.max(24, wy - 54),
      palette.accentTeal,
      909,
    );
    if (fastPill) {
      const sx2 = (fastPill.left + fastPill.right) * 0.5;
      const sy2 = fastPill.bottom < wy ? fastPill.bottom + 2 : fastPill.top - 2;
      const dx2 = wx - sx2;
      const dy2 = wy - sy2;
      const len2 = Math.max(1, Math.hypot(dx2, dy2));
      if (len2 > 14) {
        helpers.drawCurvedArrow(
          ctx,
          sx2,
          sy2,
          (sx2 + wx) * 0.5 + 14,
          (sy2 + wy) * 0.5 - 14,
          wx - (dx2 / len2) * 10,
          wy - (dy2 / len2) * 10,
          palette.accentTeal,
          911,
          1,
        );
      }
    }
  }

  const topHint = placePaperHint(
    compact
      ? t('↑ Filters above · / Text→Diagram', '↑ 上方筛选 · 按 / 文本生图')
      : t(
          '↑ Model selector above · press / for Text-to-Diagram · click any dot to pin',
          '↑ 上方切换模型 · 按 / 打开「文本转架构图」· 点击散点钉住对比',
        ),
    Math.round(s.width * 0.5),
    18,
    hintInk,
    915,
  );
  if (topHint && topHint.top > 10) {
    const midTopX = Math.min(s.width - 20, Math.max(20, (topHint.left + topHint.right) * 0.35));
    helpers.drawCurvedArrow(
      ctx,
      midTopX,
      topHint.top - 1,
      midTopX - 10,
      Math.max(5, topHint.top * 0.5),
      midTopX - 4,
      4,
      hintInk,
      919,
      1,
    );
  }

  let cardRect: Rect | undefined;
  if (showCard && !compact) {
    const fastX = helpers.formatCompactNumber(s.widest.rawX);
    const ySpan =
      s.highest.rawY && s.widest.rawY && s.widest.rawY > 0
        ? `${(s.highest.rawY / s.widest.rawY).toFixed(2)}×`
        : `${s.points.length} runs`;
    cardRect = helpers.drawPlotCalloutCard(
      ctx,
      [
        t('✎ Excalidraw Welcome Hints (H)', '✎ Excalidraw 欢迎手绘指引（H）'),
        t(
          `${lowerBetter ? '#1 Lowest' : '#1'} ${displayRunName(s.highest)} (${peakY || 'top'}) · Highest X ${displayRunName(s.widest)} (${fastX ? `${fastX} · ` : ''}${ySpan} Y-span)`,
          `${lowerBetter ? '#1 最低' : '#1'} ${displayRunName(s.highest)}（${peakY || '榜首'}）· 最高横轴 ${displayRunName(s.widest)}（${fastX ? `${fastX} · ` : ''}${ySpan} 跨度）`,
        ),
      ],
      hx,
      hy,
      s.width,
      s.height,
      palette.accentPurple,
      palette.pillBg,
      palette.ink,
      929,
      compact,
      localBlocked,
      hardBlockedLocal,
    );
  }
  ctx.restore();
  return cardRect ?? leaderPill;
}

// ============================================================================
// Moment B: Excalidraw "Text to Diagram ✨" Hardware Pipeline Generator
// ============================================================================
export interface TextToDiagramMatch {
  queryUsed: string;
  seriesHw: string;
  matched: RichPoint[];
  bestPt: RichPoint;
  fastPt: RichPoint;
  refLeader: RichPoint;
  ratioVsRef: number;
  pctDiffText: string;
  stage1Label: string;
  stage2Label: string;
  stage3Label: string;
  summaryEn: string;
  summaryZh: string;
}

export function listDistinctHardwareChips(s: SetPieceScene): string[] {
  const counts = new Map<string, number>();
  for (const p of s.points) {
    const hw = shortHardware(p.name || p.hwKey);
    if (!hw) continue;
    counts.set(hw, (counts.get(hw) ?? 0) + 1);
  }
  return [...counts.entries()]
    .sort((a, b) => b[1] - a[1])
    .slice(0, 5)
    .map(([hw]) => hw);
}

export function resolveTextToDiagram(
  s: SetPieceScene,
  rawQuery: string,
  fmtNum: (v: number | undefined) => string,
): TextToDiagramMatch {
  const chips = listDistinctHardwareChips(s);
  const leaderHw = shortHardware(s.highest.name || s.highest.hwKey);
  const defaultHw = chips.find((h) => h !== leaderHw) ?? chips[0] ?? leaderHw;
  const trimmed = rawQuery.trim();
  const qNorm = (trimmed || defaultHw).toLowerCase();

  let matched = s.points.filter((p) => {
    const hay =
      `${p.name} ${p.hw ?? ''} ${p.hwKey} ${p.framework ?? ''} ${p.precision}`.toLowerCase();
    return hay.includes(qNorm);
  });
  let queryUsed = trimmed || defaultHw;
  if (matched.length === 0) {
    const token = qNorm.split(/\s+/)[0] ?? '';
    if (token) {
      matched = s.points.filter((p) =>
        `${p.name} ${p.hwKey} ${p.framework ?? ''}`.toLowerCase().includes(token),
      );
    }
  }
  if (matched.length === 0) {
    queryUsed = defaultHw;
    matched = s.points.filter((p) => shortHardware(p.name || p.hwKey) === defaultHw);
  }
  if (matched.length === 0) {
    matched = [s.knee];
  }

  const bestPt = matched.reduce(
    (best, p) =>
      p.rawY !== undefined && best.rawY !== undefined
        ? p.rawY > best.rawY
          ? p
          : best
        : p.y < best.y
          ? p
          : best,
    matched[0]!,
  );
  const fastPt = matched.reduce((best, p) => (p.x > best.x ? p : best), matched[0]!);
  const seriesHw = shortHardware(bestPt.name || bestPt.hwKey);

  let refLeader = s.highest;
  if (shortHardware(refLeader.name || refLeader.hwKey) === seriesHw) {
    const runnerUp = s.points
      .filter((p) => shortHardware(p.name || p.hwKey) !== seriesHw)
      .sort((a, b) =>
        a.rawY !== undefined && b.rawY !== undefined
          ? s.lowerIsBetterY
            ? a.rawY - b.rawY
            : b.rawY - a.rawY
          : s.lowerIsBetterY
            ? b.y - a.y
            : a.y - b.y,
      )[0];
    if (runnerUp) refLeader = runnerUp;
  }

  const ratioVsRef =
    bestPt.rawY && refLeader.rawY && refLeader.rawY > 0 ? bestPt.rawY / refLeader.rawY : 1;
  const pct = (ratioVsRef - 1) * 100;
  const pctDiffText = `${pct >= 0 ? '+' : '−'}${Math.abs(pct).toFixed(1)}% (${ratioVsRef.toFixed(2)}×)`;

  const fw = formatFrameworkDisplay(bestPt.framework, `${bestPt.name} ${bestPt.hwKey}`) || 'Engine';
  const par = bestPt.disagg
    ? `P${bestPt.prefillTp ?? bestPt.tp ?? 1}/D${bestPt.decodeTp ?? bestPt.tp ?? 1}`
    : `TP${bestPt.tp ?? 1}${bestPt.ep && bestPt.ep > 1 ? `·EP${bestPt.ep}` : ''}`;
  const yTxt = fmtNum(bestPt.rawY);
  const refYTxt = fmtNum(refLeader.rawY);

  return {
    queryUsed,
    seriesHw,
    matched,
    bestPt,
    fastPt,
    refLeader,
    ratioVsRef,
    pctDiffText,
    stage1Label: `c${bestPt.conc ?? '?'} ${fw}`,
    stage2Label: `${seriesHw} ${par}`,
    stage3Label: `${yTxt || 'peak'} (${ratioVsRef.toFixed(2)}×)`,
    summaryEn: `✨ Text to diagram "${queryUsed}" (${matched.length} runs): ${displayRunName(bestPt)}${yTxt ? ` · ${yTxt}` : ''} vs ${displayRunName(refLeader, false)}${refYTxt ? ` · ${refYTxt}` : ''} (${pctDiffText})`,
    summaryZh: `✨ 文本转架构图「${queryUsed}」（${matched.length} 组）：${displayRunName(bestPt)}${yTxt ? ` · ${yTxt}` : ''} 对比 ${displayRunName(refLeader, false)}${refYTxt ? ` · ${refYTxt}` : ''}（${pctDiffText}）`,
  };
}

export function drawTextToDiagramMoment(
  ctx: CanvasRenderingContext2D,
  s: SetPieceScene,
  match: TextToDiagramMatch,
  compact: boolean,
  _showCard: boolean,
  palette: DepthPalette,
  helpers: DepthDrawHelpers,
  localBlocked: Rect[],
  hardBlockedLocal: Rect[],
  onSpriteReady: () => void,
): Rect | undefined {
  ctx.save();
  const purple = palette.accentPurple;

  ctx.strokeStyle = purple;
  for (const [idx, pt] of match.matched.entries()) {
    const px = pt.x - s.left;
    const py = pt.y - s.top;
    const isPeak = pt === match.bestPt;
    helpers.drawRoughEllipse(
      ctx,
      px,
      py,
      isPeak ? 11 : 7.5,
      isPeak ? 11 : 7.5,
      1013 + idx * 7,
      isPeak ? 'rgba(105, 101, 219, 0.16)' : undefined,
      isPeak ? 2 : 1.3,
    );
  }

  // Self-contained whiteboard frame at >= 11.5px font with full wrapped summary line (zero duplicate card overlap, zero ellipsis)
  const fontTitle = compact
    ? '700 11.5px Excalifont, Virgil, sans-serif'
    : '700 12.5px Excalifont, Virgil, sans-serif';
  const fontNode = compact
    ? '600 11px Excalifont, Virgil, sans-serif'
    : '600 11.5px Excalifont, Virgil, sans-serif';
  const stripW = compact ? Math.min(s.width - 12, 268) : Math.min(s.width - 24, 384);
  const yTxt = helpers.formatCompactNumber(match.bestPt.rawY);
  const refYTxt = helpers.formatCompactNumber(match.refLeader.rawY);
  const footerRaw = isZhLocale()
    ? `${displayRunName(match.bestPt)}${yTxt ? ` · ${yTxt}` : ''} 对比 ${shortHardware(match.refLeader.name)}${refYTxt ? ` ${refYTxt}` : ''}：${match.pctDiffText}`
    : `${displayRunName(match.bestPt)}${yTxt ? ` · ${yTxt}` : ''} vs ${shortHardware(match.refLeader.name)}${refYTxt ? ` ${refYTxt}` : ''}: ${match.pctDiffText}`;
  ctx.font = fontNode;
  const footerLines = wrapCanvasLine(ctx, footerRaw, stripW - 16);
  const nodeRowH = 32;
  const lineH = 14.5;
  const stripH = 24 + nodeRowH + 8 + footerLines.length * lineH + 6;

  const bx = match.bestPt.x - s.left;
  const by = match.bestPt.y - s.top;
  const slot = findCleanPlotSlot(
    s.width,
    s.height,
    stripW,
    stripH,
    bx,
    by,
    localBlocked,
    hardBlockedLocal,
    helpers.rectOverlaps,
  );

  const cardFill = palette.blueprint ? 'rgba(20, 35, 61, 0.96)' : 'rgba(248, 246, 255, 0.97)';
  ctx.strokeStyle = purple;
  helpers.drawRoughRect(ctx, slot.x, slot.y, stripW, stripH, 1031, cardFill, 1.75);

  ctx.font = fontTitle;
  ctx.fillStyle = purple;
  ctx.textAlign = 'left';
  ctx.textBaseline = 'top';
  ctx.fillText(
    t(
      `✨ Text → Diagram: "${match.queryUsed}" (${match.matched.length} runs)`,
      `✨ 文本转架构图：「${match.queryUsed}」（${match.matched.length} 组）`,
    ),
    slot.x + 7,
    slot.y + 5,
  );

  const cloudImg = getLibrarySprite('sysdesign-cloud.webp', onSpriteReady);
  const chipImg = getLibrarySprite('hardware-chip.webp', onSpriteReady);
  const cacheImg = getLibrarySprite('sysdesign-cache.webp', onSpriteReady);

  const innerY = slot.y + 23;
  const gap = compact ? 6 : 10;
  const nodeW = Math.floor((stripW - 14 - gap * 2) / 3);
  const nodes = [
    { label: match.stage1Label, img: cloudImg, fill: 'rgba(99, 230, 190, 0.16)' },
    { label: match.stage2Label, img: chipImg, fill: 'rgba(105, 101, 219, 0.16)' },
    { label: match.stage3Label, img: cacheImg, fill: 'rgba(255, 212, 59, 0.20)' },
  ];

  nodes.forEach((nd, idx) => {
    const nx = slot.x + 7 + idx * (nodeW + gap);
    ctx.strokeStyle = palette.ink;
    helpers.drawRoughRect(ctx, nx, innerY, nodeW, nodeRowH, 1041 + idx * 11, nd.fill, 1.25);
    const iconSize = 24;
    const iconY = Math.round(innerY + (nodeRowH - iconSize) * 0.5);
    let leftPad = 4;
    if (idx === 1) {
      lastDepthPropCoords['t2d-chip'] = {
        x: Math.round(nx + 2),
        y: iconY,
        w: iconSize,
        h: iconSize,
      };
      leftPad = iconSize + 4;
      if (palette.blueprint && chipImg) {
        drawSpriteContained(ctx, chipImg, nx + 2, iconY, iconSize, iconSize, 0.96);
      }
    } else if (!palette.blueprint && nd.img && !compact) {
      drawSpriteContained(ctx, nd.img, nx + 2, iconY, 20, 20, 0.94);
      leftPad = 24;
    }
    ctx.fillStyle = palette.ink;
    ctx.font = fontNode;
    ctx.textAlign = 'left';
    ctx.textBaseline = 'middle';
    const subLines = wrapCanvasLine(ctx, nd.label, Math.max(26, nodeW - leftPad - 3)).slice(0, 2);
    if (subLines.length === 1) {
      ctx.fillText(subLines[0]!, nx + leftPad, innerY + nodeRowH * 0.52);
    } else {
      ctx.fillText(subLines[0]!, nx + leftPad, innerY + nodeRowH * 0.32);
      ctx.fillText(subLines[1]!, nx + leftPad, innerY + nodeRowH * 0.72);
    }
    if (idx < 2) {
      const ax1 = nx + nodeW + 1;
      const ax2 = nx + nodeW + gap - 1;
      const ay = innerY + nodeRowH * 0.5;
      ctx.strokeStyle = purple;
      helpers.drawRoughLine(ctx, ax1, ay, ax2, ay, 1061 + idx * 5, 1.35);
    }
  });

  ctx.font = fontNode;
  ctx.fillStyle = palette.ink;
  ctx.textAlign = 'left';
  ctx.textBaseline = 'top';
  const footerStartY = innerY + nodeRowH + 5;
  footerLines.forEach((ln, idx) => {
    ctx.fillText(ln, slot.x + 8, footerStartY + idx * lineH);
  });

  const stripRect: Rect = {
    left: slot.x,
    top: slot.y,
    right: slot.x + stripW,
    bottom: slot.y + stripH,
  };
  localBlocked.push(stripRect);
  hardBlockedLocal.push(stripRect);

  const startX =
    bx < slot.x ? slot.x : bx > slot.x + stripW ? slot.x + stripW : slot.x + stripW * 0.5;
  const startY = by < slot.y ? slot.y : by > slot.y + stripH ? slot.y + stripH : slot.y + stripH;
  const dx = bx - startX;
  const dy = by - startY;
  const dist = Math.max(1, Math.hypot(dx, dy));
  if (dist > 14) {
    helpers.drawCurvedArrow(
      ctx,
      startX,
      startY,
      (startX + bx) * 0.5 - dy * 0.14,
      (startY + by) * 0.5 + dx * 0.12,
      bx - (dx / dist) * 11,
      by - (dy / dist) * 11,
      purple,
      1087,
      1,
    );
  }

  ctx.restore();
  return stripRect;
}

// ============================================================================
// Moment C: Excalidraw Freedraw Pink Eraser Preview/Sweep & Yellow Pencil Redraw
// ============================================================================
export function buildPreviewEraserSeries(
  s: SetPieceScene,
): { name: string; points: RichPoint[] } | undefined {
  const bySeries = new Map<string, RichPoint[]>();
  for (const p of s.points) {
    const key = shortHardware(p.name || p.hwKey);
    if (!key) continue;
    const list = bySeries.get(key) ?? [];
    list.push(p);
    bySeries.set(key, list);
  }
  const leaderHw = shortHardware(s.highest.name || s.highest.hwKey);
  const candidates = [...bySeries.entries()]
    .filter(([k, pts]) => k !== leaderHw && pts.length >= 2)
    .sort((a, b) => b[1].length - a[1].length);
  const chosen = candidates[0] ?? [...bySeries.entries()].find(([, pts]) => pts.length >= 2);
  if (!chosen) return undefined;
  return {
    name: chosen[0],
    points: [...chosen[1]].sort((a, b) => a.x - b.x || a.y - b.y),
  };
}

export function drawEraserSweepMoment(
  ctx: CanvasRenderingContext2D,
  s: SetPieceScene,
  state: EraserSweepState,
  pinPt: RichPoint | undefined,
  now: number,
  reducedMotion: boolean,
  compact: boolean,
  showCard: boolean,
  palette: DepthPalette,
  helpers: DepthDrawHelpers,
  localBlocked: Rect[],
  hardBlockedLocal: Rect[],
  onSpriteReady: () => void,
): { cardRect?: Rect; animating: boolean } {
  const pts = state.pointsNorm.map((n) => ({
    x: Math.max(8, Math.min(s.width - 8, n.ux * s.width)),
    y: Math.max(8, Math.min(s.height - 8, n.uy * s.height)),
  }));
  if (pts.length === 0) return { animating: false };

  const elapsed = now - state.startedAt;
  const progress = reducedMotion ? 1 : Math.min(1, Math.max(0.15, elapsed / state.durationMs));
  const animating = !reducedMotion && progress < 1;

  ctx.save();
  const isEraseLike = state.mode === 'erase' || state.mode === 'preview';
  const isPreview = state.mode === 'preview';
  const wakeColor = isEraseLike ? 'rgba(255, 107, 107, 0.28)' : 'rgba(250, 176, 5, 0.28)';
  const strokeColor = isEraseLike ? '#e03131' : '#2f9e44';

  const totalSegs = Math.max(1, pts.length - 1);
  const exactIdx = progress * totalSegs;
  const segIdx = Math.min(totalSegs - 1, Math.floor(exactIdx));
  const segFrac = exactIdx - segIdx;
  const pA = pts[segIdx]!;
  const pB = pts[Math.min(pts.length - 1, segIdx + 1)]!;
  const tipX = pts.length === 1 ? pts[0]!.x : pA.x + (pB.x - pA.x) * segFrac;
  const tipY = pts.length === 1 ? pts[0]!.y : pA.y + (pB.y - pA.y) * segFrac;

  ctx.lineCap = 'round';
  ctx.lineJoin = 'round';
  ctx.strokeStyle = wakeColor;
  ctx.lineWidth = compact ? 12 : 16;
  ctx.beginPath();
  pts.forEach((pt, idx) => {
    if (idx === 0) ctx.moveTo(pt.x, pt.y);
    else if (idx <= segIdx) ctx.lineTo(pt.x, pt.y);
  });
  ctx.lineTo(tipX, tipY);
  ctx.stroke();

  ctx.strokeStyle = strokeColor;
  if (isEraseLike) {
    ctx.setLineDash([5, 5]);
    ctx.lineWidth = 1.8;
    ctx.beginPath();
    pts.forEach((pt, idx) => {
      if (idx === 0) ctx.moveTo(pt.x, pt.y);
      else if (idx <= segIdx) ctx.lineTo(pt.x, pt.y);
    });
    ctx.lineTo(tipX, tipY);
    ctx.stroke();
    ctx.setLineDash([]);
  } else {
    for (let i = 1; i <= segIdx; i++) {
      helpers.drawRoughLine(
        ctx,
        pts[i - 1]!.x,
        pts[i - 1]!.y,
        pts[i]!.x,
        pts[i]!.y,
        1210 + i * 7,
        2.2,
      );
    }
    helpers.drawRoughLine(ctx, pA.x, pA.y, tipX, tipY, 1277, 2.2);
  }

  // Place the primary DOM cross/check sprite at the series FAR END (furthest from pinnedPoint, >= 42 px away!)
  const signSprite = getLibrarySprite(
    isEraseLike ? 'imperfect-cross.webp' : 'imperfect-check.webp',
    onSpriteReady,
  );
  const pinLocalX = pinPt ? pinPt.x - s.left : -999;
  const pinLocalY = pinPt ? pinPt.y - s.top : -999;
  let farEndPt = pts.at(-1)!;
  let bestPinDist = -1;
  for (const pt of pts) {
    const d = Math.hypot(pt.x - pinLocalX, pt.y - pinLocalY);
    if (d > bestPinDist) {
      bestPinDist = d;
      farEndPt = pt;
    }
  }
  const crossSlot = findCleanPlotSlot(
    s.width,
    s.height,
    26,
    26,
    farEndPt.x,
    farEndPt.y,
    localBlocked,
    [
      ...hardBlockedLocal,
      ...(pinPt
        ? [
            {
              left: pinLocalX - 36,
              top: pinLocalY - 36,
              right: pinLocalX + 36,
              bottom: pinLocalY + 36,
            },
          ]
        : []),
    ],
    helpers.rectOverlaps,
  );
  const crossRect: Rect = {
    left: crossSlot.x,
    top: crossSlot.y,
    right: crossSlot.x + 26,
    bottom: crossSlot.y + 26,
  };
  localBlocked.push(crossRect);
  hardBlockedLocal.push(crossRect);
  lastDepthPropCoords['eraser-tool'] = {
    x: Math.round(crossSlot.x),
    y: Math.round(crossSlot.y),
    w: 26,
    h: 26,
  };
  if (palette.blueprint && signSprite) {
    drawSpriteContained(ctx, signSprite, crossSlot.x, crossSlot.y, 26, 26, 0.96);
  }

  ctx.save();
  ctx.translate(tipX, tipY);
  ctx.rotate(-0.55);
  ctx.strokeStyle = '#1e1e1e';
  if (isEraseLike) {
    helpers.drawRoughRect(ctx, -4, -15, 13, 15, 1301, '#ffa8a8', 1.45);
    helpers.drawRoughRect(ctx, -4, -26, 13, 11, 1303, '#f8f9fa', 1.45);
  } else {
    helpers.drawRoughRect(ctx, -3.5, -24, 9, 17, 1307, '#ffd43b', 1.4);
    ctx.fillStyle = '#f8f0fc';
    ctx.beginPath();
    ctx.moveTo(-3.5, -7);
    ctx.lineTo(5.5, -7);
    ctx.lineTo(1, 0);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();
  }
  ctx.restore();

  let cardRect: Rect | undefined;
  if (showCard) {
    const activeLeaderY = helpers.formatCompactNumber(s.highest.rawY);
    const sweptPeakY = helpers.formatCompactNumber(state.peakRawY);
    const ratioVal =
      state.peakRawY && s.highest.rawY && s.highest.rawY > 0
        ? `${(state.peakRawY / s.highest.rawY).toFixed(2)}×`
        : '';
    const lines = isPreview
      ? [
          t(
            `⌫ Eraser preview: would erase ${state.seriesName} (${state.pointsNorm.length} pts)`,
            `⌫ 橡皮擦预览：将擦除 ${state.seriesName}（${state.pointsNorm.length} 点）`,
          ),
          t(
            `Would erase peak ${state.peakRunLabel}${sweptPeakY ? ` · ${sweptPeakY}` : ''}${ratioVal ? ` (${ratioVal} vs #1${activeLeaderY ? ` ${activeLeaderY}` : ''})` : ''}`,
            `将擦除峰值 ${state.peakRunLabel}${sweptPeakY ? ` · ${sweptPeakY}` : ''}${ratioVal ? `（榜首${activeLeaderY ? ` ${activeLeaderY}` : ''} 的 ${ratioVal}）` : ''}`,
          ),
        ]
      : state.mode === 'erase'
        ? [
            t(
              `⌫ Erased ${state.seriesName} (${state.pointsNorm.length} pts)`,
              `⌫ 已擦除 ${state.seriesName}（${state.pointsNorm.length} 点）`,
            ),
            t(
              `Erased peak ${state.peakRunLabel}${sweptPeakY ? ` · ${sweptPeakY}` : ''}${ratioVal ? ` (${ratioVal} vs #1${activeLeaderY ? ` ${activeLeaderY}` : ''})` : ''}`,
              `已擦除峰值 ${state.peakRunLabel}${sweptPeakY ? ` · ${sweptPeakY}` : ''}${ratioVal ? `（榜首${activeLeaderY ? ` ${activeLeaderY}` : ''} 的 ${ratioVal}）` : ''}`,
            ),
          ]
        : [
            t(
              `✎ Pencil restored ${state.seriesName} (${state.pointsNorm.length} pts)`,
              `✎ 铅笔重绘恢复 ${state.seriesName}（${state.pointsNorm.length} 点）`,
            ),
            t(
              `Restored ${state.peakRunLabel}${sweptPeakY ? ` · ${sweptPeakY}` : ''}`,
              `已恢复 ${state.peakRunLabel}${sweptPeakY ? ` · ${sweptPeakY}` : ''}`,
            ),
          ];

    cardRect = helpers.drawPlotCalloutCard(
      ctx,
      lines,
      farEndPt.x,
      farEndPt.y,
      s.width,
      s.height,
      strokeColor,
      palette.pillBg,
      palette.ink,
      1319,
      compact,
      localBlocked,
      hardBlockedLocal,
    );
  }

  ctx.restore();
  return { cardRect, animating };
}

// ============================================================================
// Moment D: Third Collaborator "TCO_Auditor" Joins + Cost/Perf Delta Sticky
// ============================================================================
export interface ThirdCollabComparison {
  target: RichPoint;
  leader: RichPoint;
  pctY: number;
  ratioY: number;
  deltaX?: number;
  headlineEn: string;
  headlineZh: string;
  stickyLineEn: string;
  stickyLineZh: string;
}

export function resolveThirdCollaborator(
  s: SetPieceScene,
  pinPt: RichPoint | undefined,
  fmtNum: (v: number | undefined) => string,
  hoverPt?: RichPoint,
): ThirdCollabComparison {
  const lowerBetter = Boolean(s.lowerIsBetterY);
  let target = pinPt ?? hoverPt;
  if (!target || (target.x === s.highest.x && target.y === s.highest.y && !pinPt && !hoverPt)) {
    const leaderHw0 = shortHardware(s.highest.name || s.highest.hwKey);
    target =
      s.points
        .filter((p) => shortHardware(p.name || p.hwKey) !== leaderHw0)
        .sort((a, b) =>
          a.rawY !== undefined && b.rawY !== undefined
            ? lowerBetter
              ? a.rawY - b.rawY
              : b.rawY - a.rawY
            : lowerBetter
              ? b.y - a.y
              : a.y - b.y,
        )[0] ?? s.knee;
  }
  const leader =
    target === s.highest
      ? (s.points
          .filter(
            (p) =>
              shortHardware(p.name || p.hwKey) !== shortHardware(s.highest.name || s.highest.hwKey),
          )
          .sort((a, b) =>
            a.rawY !== undefined && b.rawY !== undefined
              ? lowerBetter
                ? a.rawY - b.rawY
                : b.rawY - a.rawY
              : lowerBetter
                ? b.y - a.y
                : a.y - b.y,
          )[0] ?? s.widest)
      : s.highest;

  const ratioY =
    target.rawY !== undefined && leader.rawY !== undefined && leader.rawY > 0
      ? target.rawY / leader.rawY
      : 1;
  const pctY =
    target.rawY !== undefined && leader.rawY !== undefined && leader.rawY > 0
      ? ((target.rawY - leader.rawY) / leader.rawY) * 100
      : 0;
  const deltaX =
    target.rawX !== undefined && leader.rawX !== undefined ? target.rawX - leader.rawX : undefined;
  const signY = pctY >= 0 ? '+' : '−';
  const signX = deltaX !== undefined && deltaX >= 0 ? '+' : '−';
  const yTargetTxt = fmtNum(target.rawY);
  const yLeadTxt = fmtNum(leader.rawY);
  const xPartEn = deltaX === undefined ? '' : `, ΔX ${signX}${fmtNum(Math.abs(deltaX))}`;
  const xPartZh = deltaX === undefined ? '' : `，横轴差 ${signX}${fmtNum(Math.abs(deltaX))}`;

  return {
    target,
    leader,
    pctY,
    ratioY,
    deltaX,
    headlineEn: `TCO_Auditor · ${displayRunName(target)}`,
    headlineZh: `TCO_审计员 · ${displayRunName(target)}`,
    stickyLineEn: `vs #1 ${displayRunName(leader)}: ${signY}${Math.abs(pctY).toFixed(1)}% Y (${yTargetTxt || '?'} vs ${yLeadTxt || '?'}, ${ratioY.toFixed(2)}×)${xPartEn}`,
    stickyLineZh: `对比榜首 ${displayRunName(leader)}：纵轴 ${signY}${Math.abs(pctY).toFixed(1)}%（${yTargetTxt || '?'} 对 ${yLeadTxt || '?'}，${ratioY.toFixed(2)}×）${xPartZh}`,
  };
}

export function drawThirdCollaboratorMoment(
  ctx: CanvasRenderingContext2D,
  s: SetPieceScene,
  comp: ThirdCollabComparison,
  now: number,
  compact: boolean,
  showCard: boolean,
  palette: DepthPalette,
  helpers: DepthDrawHelpers,
  localBlocked: Rect[],
  hardBlockedLocal: Rect[],
  onSpriteReady: () => void,
): Rect | undefined {
  ctx.save();
  const green = palette.blueprint ? '#51cf66' : '#2f9e44';
  const tx = comp.target.x - s.left;
  const ty = comp.target.y - s.top;
  const lx = comp.leader.x - s.left;
  const ly = comp.leader.y - s.top;

  ctx.strokeStyle = green;
  ctx.setLineDash([4, 4]);
  ctx.lineWidth = 1.65;
  ctx.beginPath();
  ctx.moveTo(tx, ty);
  ctx.lineTo(lx, ly);
  ctx.stroke();
  ctx.setLineDash([]);
  helpers.drawRoughEllipse(ctx, tx, ty, 11, 11, 1409, 'rgba(47, 158, 68, 0.14)', 1.85);
  helpers.drawRoughEllipse(ctx, lx, ly, 9, 9, 1411, undefined, 1.5);

  getLibrarySprite('sticky.webp', onSpriteReady);
  const gopherImg = getLibrarySprite('gopher-peer.webp', onSpriteReady);

  // Place green TCO_Auditor gopher pill FIRST and push to hardBlockedLocal so the card NEVER overlaps the gopher sprite!
  const flagLabel = compact
    ? t('TCO_Auditor', 'TCO_审计')
    : t('● TCO_Auditor (following)', '● TCO_审计员（跟随中）');
  ctx.save();
  ctx.font = '700 11.5px Excalifont, Virgil, sans-serif';
  const tw = Math.ceil(ctx.measureText(flagLabel).width);
  const avatarW = 26;
  const pillW = tw + 14 + avatarW;
  const pillH = 30;
  const flagSlot = findCleanPlotSlot(
    s.width,
    s.height,
    pillW,
    pillH,
    tx + 24 + pillW * 0.5,
    ty - 24,
    localBlocked,
    hardBlockedLocal,
    helpers.rectOverlaps,
  );
  const flagRect: Rect = {
    left: flagSlot.x,
    top: flagSlot.y,
    right: flagSlot.x + pillW,
    bottom: flagSlot.y + pillH,
  };
  localBlocked.push(flagRect);
  hardBlockedLocal.push(flagRect);

  const hoverDx = Math.sin(now * 0.0032) * 2;
  const hoverDy = Math.cos(now * 0.0027) * 1.8;
  const cx = Math.max(10, Math.min(s.width - 14, flagSlot.x - 10 + hoverDx));
  const cy = Math.max(10, Math.min(s.height - 24, flagSlot.y + 6 + hoverDy));

  ctx.fillStyle = green;
  ctx.beginPath();
  ctx.roundRect(flagSlot.x, flagSlot.y, pillW, pillH, 6);
  ctx.fill();
  ctx.strokeStyle = 'rgba(255,255,255,0.9)';
  ctx.lineWidth = 1.1;
  ctx.stroke();
  lastDepthPropCoords['tco-gopher'] = {
    x: Math.round(flagSlot.x + 3),
    y: Math.round(flagSlot.y + 2),
    w: 26,
    h: 26,
  };
  if (palette.blueprint && gopherImg) {
    drawSpriteContained(ctx, gopherImg, flagSlot.x + 3, flagSlot.y + 2, 26, 26, 0.98);
  }
  ctx.fillStyle = '#ffffff';
  ctx.textAlign = 'left';
  ctx.textBaseline = 'middle';
  ctx.fillText(flagLabel, flagSlot.x + 7 + avatarW, flagSlot.y + pillH * 0.52);

  // Small collaborator pointer arrow anchored safely at pill left edge (never piled on pinnedPoint!)
  ctx.save();
  ctx.translate(cx, cy);
  ctx.fillStyle = green;
  ctx.strokeStyle = '#ffffff';
  ctx.lineWidth = 1.3;
  ctx.beginPath();
  ctx.moveTo(0, 0);
  ctx.lineTo(0, 12);
  ctx.lineTo(3.8, 9.2);
  ctx.lineTo(6.6, 14);
  ctx.lineTo(8.8, 13);
  ctx.lineTo(6, 8.2);
  ctx.lineTo(10, 8);
  ctx.closePath();
  ctx.fill();
  ctx.stroke();
  ctx.restore();
  ctx.restore();

  // Place folded sticky sprite cleanly with 0 px² hard overlap before placing the card
  const stickySlot = findCleanPlotSlot(
    s.width,
    s.height,
    26,
    26,
    lx - 26,
    ly + 18,
    localBlocked,
    hardBlockedLocal,
    helpers.rectOverlaps,
  );
  const stickyRect: Rect = {
    left: stickySlot.x,
    top: stickySlot.y,
    right: stickySlot.x + 26,
    bottom: stickySlot.y + 26,
  };
  localBlocked.push(stickyRect);
  hardBlockedLocal.push(stickyRect);
  lastDepthPropCoords['tco-sticky'] = {
    x: Math.round(stickySlot.x),
    y: Math.round(stickySlot.y),
    w: 26,
    h: 26,
  };
  if (palette.blueprint) {
    ctx.strokeStyle = '#e67700';
    helpers.drawRoughRect(ctx, stickySlot.x, stickySlot.y, 26, 26, 1423, '#fff3bf', 1.4);
  }

  let cardRect: Rect | undefined;
  if (showCard) {
    cardRect = helpers.drawPlotCalloutCard(
      ctx,
      [t(`🗒 ${comp.headlineEn}`, `🗒 ${comp.headlineZh}`), t(comp.stickyLineEn, comp.stickyLineZh)],
      tx,
      ty,
      s.width,
      s.height,
      green,
      palette.blueprint ? 'rgba(25, 48, 38, 0.96)' : '#fff9db',
      palette.ink,
      1439,
      compact,
      localBlocked,
      hardBlockedLocal,
    );
  }

  ctx.restore();
  return cardRect ?? flagRect;
}

// ============================================================================
// Moment E: Classic "System Design Interview" Whiteboard Architecture Overlay
// ============================================================================
export function drawSystemDesignMoment(
  ctx: CanvasRenderingContext2D,
  s: SetPieceScene,
  pinPt: RichPoint | undefined,
  compact: boolean,
  _showCard: boolean,
  palette: DepthPalette,
  helpers: DepthDrawHelpers,
  localBlocked: Rect[],
  hardBlockedLocal: Rect[],
  onSpriteReady: () => void,
): Rect | undefined {
  const target = pinPt ?? s.knee;
  const tx = target.x - s.left;
  const ty = target.y - s.top;
  const teal = palette.accentTeal;

  ctx.save();
  // Self-contained whiteboard frame at >= 11.5px font (no separate competing caption card!)
  const fontHeader = compact
    ? '700 11.5px Excalifont, Virgil, sans-serif'
    : '700 12.5px Excalifont, Virgil, sans-serif';
  const fontCell = compact
    ? '600 11px Excalifont, Virgil, sans-serif'
    : '600 11.5px Excalifont, Virgil, sans-serif';

  const boardW = compact ? Math.min(s.width - 8, 308) : Math.min(s.width - 24, 396);
  const runTitle = displayRunName(target);
  const pctOfPeak =
    target.rawY && s.highest.rawY && s.highest.rawY > 0 && target.rawY > 0
      ? `${((s.lowerIsBetterY ? s.highest.rawY / target.rawY : target.rawY / s.highest.rawY) * 100).toFixed(1)}%`
      : '100.0%';
  const yBoxTxt = helpers.formatCompactNumber(target.rawY) || 'tput';
  const xBoxTxt = helpers.formatCompactNumber(target.rawX) || '';
  const headerRaw = t(
    `⊞ System Design: ${runTitle} · ${yBoxTxt} (${pctOfPeak} of #1)`,
    `⊞ 系统设计：${runTitle} · ${yBoxTxt}（榜首的 ${pctOfPeak}）`,
  );
  ctx.font = fontHeader;
  const headerLines = wrapCanvasLine(ctx, headerRaw, boardW - 14);
  const headerH = headerLines.length * 15 + 6;
  const rowH = compact ? 46 : 46;
  const boardH = headerH + rowH + 8;

  const slot = findCleanPlotSlot(
    s.width,
    s.height,
    boardW,
    boardH,
    tx,
    ty,
    localBlocked,
    hardBlockedLocal,
    helpers.rectOverlaps,
  );

  const bg = palette.blueprint ? 'rgba(17, 34, 58, 0.96)' : 'rgba(255, 253, 245, 0.97)';
  ctx.strokeStyle = teal;
  helpers.drawRoughRect(ctx, slot.x, slot.y, boardW, boardH, 1511, bg, 1.8);

  ctx.font = fontHeader;
  ctx.fillStyle = teal;
  ctx.textAlign = 'left';
  ctx.textBaseline = 'top';
  headerLines.forEach((ln, idx) => {
    ctx.fillText(ln, slot.x + 7, slot.y + 4 + idx * 15);
  });

  const lbImg = getLibrarySprite('sysdesign-lb.webp', onSpriteReady);
  const chipImg = getLibrarySprite('hardware-chip.webp', onSpriteReady);
  const cacheImg = getLibrarySprite('sysdesign-cache.webp', onSpriteReady);

  const concTxt = `c${target.conc ?? 1}`;
  const routeMode = target.disagg ? 'P/D' : t('Pool', '单池');
  const hwShort = shortHardware(target.name || target.hwKey);
  const tpTxt = `TP${target.tp ?? 1}${target.ep && target.ep > 1 ? `·EP${target.ep}` : ''}`;
  const kvLine =
    target.medianTtft && target.p99Ttft
      ? `${formatSeconds(target.medianTtft)}→${formatSeconds(target.p99Ttft)}`
      : xBoxTxt || yBoxTxt;

  const boxes = [
    {
      line1: `LB ${concTxt}`,
      line2: routeMode,
      img: lbImg,
      fill: 'rgba(116, 192, 252, 0.16)',
    },
    {
      line1: hwShort,
      line2: tpTxt,
      img: chipImg,
      fill: 'rgba(105, 101, 219, 0.15)',
    },
    {
      line1: 'KV',
      line2: kvLine,
      img: cacheImg,
      fill: 'rgba(99, 230, 190, 0.18)',
    },
  ];

  const rowY = slot.y + headerH;
  const gap = compact ? 5 : 10;
  const colW = Math.floor((boardW - 14 - gap * 2) / 3);

  boxes.forEach((bxItem, idx) => {
    const x = slot.x + 7 + idx * (colW + gap);
    ctx.strokeStyle = palette.ink;
    helpers.drawRoughRect(ctx, x, rowY, colW, rowH, 1523 + idx * 13, bxItem.fill, 1.3);
    const iconW = 24;
    const iconY = Math.round(rowY + 2);
    const spX = Math.round(x + colW - iconW - 2);
    if (idx === 0) {
      lastDepthPropCoords['sysdesign-lb'] = { x: spX, y: iconY, w: iconW, h: 24 };
      if (palette.blueprint && lbImg) {
        drawSpriteContained(ctx, lbImg, spX, iconY, iconW, 24, 0.96);
      }
    } else if (idx === 2) {
      lastDepthPropCoords['sysdesign-kv'] = { x: spX, y: iconY, w: iconW, h: 24 };
      if (palette.blueprint && cacheImg) {
        drawSpriteContained(ctx, cacheImg, spX, iconY, iconW, 24, 0.96);
      }
    } else if (!compact && !palette.blueprint && bxItem.img) {
      drawSpriteContained(ctx, bxItem.img, x + colW - 22, iconY, 20, 20, 0.94);
    }
    const txLeft = x + 5;
    const availLine1W = colW - 5 - iconW - 4;
    const availLine2W = colW - 9;
    ctx.fillStyle = palette.ink;
    ctx.textAlign = 'left';
    ctx.textBaseline = 'top';
    ctx.font = fontCell;
    if (ctx.measureText(bxItem.line1).width > availLine1W) {
      ctx.font = '600 10px Excalifont, Virgil, sans-serif';
    }
    ctx.fillText(bxItem.line1, txLeft, rowY + (compact ? 6 : 5));
    ctx.fillStyle = palette.mutedInk;
    ctx.font = fontCell;
    if (ctx.measureText(bxItem.line2).width > availLine2W) {
      ctx.font = '600 9.8px Excalifont, Virgil, sans-serif';
    }
    ctx.fillText(bxItem.line2, txLeft, rowY + (compact ? 27 : 21));

    if (idx < 2) {
      const a1 = x + colW + 1;
      const a2 = x + colW + gap - 1;
      const ay = rowY + rowH * 0.5;
      ctx.strokeStyle = teal;
      helpers.drawRoughLine(ctx, a1, ay, a2, ay, 1559 + idx * 7, 1.45);
    }
  });

  const boardRect: Rect = {
    left: slot.x,
    top: slot.y,
    right: slot.x + boardW,
    bottom: slot.y + boardH,
  };
  localBlocked.push(boardRect);
  hardBlockedLocal.push(boardRect);

  ctx.strokeStyle = '#6366f1';
  ctx.lineWidth = 2.2;
  ctx.beginPath();
  ctx.arc(tx, ty, 11, 0, Math.PI * 2);
  ctx.stroke();

  const sx = tx < slot.x ? slot.x : tx > slot.x + boardW ? slot.x + boardW : slot.x + boardW * 0.5;
  const sy = ty < slot.y ? slot.y : ty > slot.y + boardH ? slot.y + boardH : slot.y + boardH;
  const dx = tx - sx;
  const dy = ty - sy;
  const len = Math.max(1, Math.hypot(dx, dy));
  if (len > 14) {
    helpers.drawCurvedArrow(
      ctx,
      sx,
      sy,
      (sx + tx) * 0.5 - dy * 0.14,
      (sy + ty) * 0.5 + dx * 0.12,
      tx - (dx / len) * 11,
      ty - (dy / len) * 11,
      '#6366f1',
      1571,
      1,
    );
  }

  ctx.restore();
  return boardRect;
}

// ============================================================================
// Moment F: Excalidraw Locked Selection Frame + Live-Rerouting Bound Arrow
// ============================================================================
export function snapshotLockedPoint(s: SetPieceScene, pt: RichPoint): LockedPointSnapshot {
  return {
    key: makePointIdentityKey(pt),
    runLabel: displayRunName(pt),
    shortHw: shortHardware(pt.name || pt.hwKey),
    conc: pt.conc,
    rawX: pt.rawX,
    rawY: pt.rawY,
    normX: Math.max(0.04, Math.min(0.96, (pt.x - s.left) / Math.max(1, s.width))),
    normY: Math.max(0.06, Math.min(0.94, (pt.y - s.top) / Math.max(1, s.height))),
    precision: pt.precision,
  };
}

export function drawLockedPinMoment(
  ctx: CanvasRenderingContext2D,
  s: SetPieceScene,
  locked: LockedPointSnapshot,
  pinPt: RichPoint | undefined,
  compact: boolean,
  showCard: boolean,
  palette: DepthPalette,
  helpers: DepthDrawHelpers,
  localBlocked: Rect[],
  hardBlockedLocal: Rect[],
  onSpriteReady: () => void,
): Rect | undefined {
  const liveMatch = s.points.find((p) => makePointIdentityKey(p) === locked.key);

  const projectRawToLocal = (
    rawX: number | undefined,
    rawY: number | undefined,
    fallbackNormX: number,
    fallbackNormY: number,
  ): { x: number; y: number; clamped: boolean } => {
    const withX = s.points.filter((p) => p.rawX !== undefined);
    const withY = s.points.filter((p) => p.rawY !== undefined);
    let px = fallbackNormX * s.width;
    let py = fallbackNormY * s.height;
    if (rawX !== undefined && withX.length >= 2) {
      const sortedX = [...withX].sort((a, b) => a.rawX! - b.rawX!);
      const p0 = sortedX[0]!;
      const p1 = sortedX.at(-1)!;
      if (Math.abs(p1.rawX! - p0.rawX!) > 1e-9) {
        const tX = (rawX - p0.rawX!) / (p1.rawX! - p0.rawX!);
        px = p0.x - s.left + tX * (p1.x - p0.x);
      }
    }
    if (rawY !== undefined && withY.length >= 2) {
      const sortedY = [...withY].sort((a, b) => a.rawY! - b.rawY!);
      const q0 = sortedY[0]!;
      const q1 = sortedY.at(-1)!;
      if (Math.abs(q1.rawY! - q0.rawY!) > 1e-9) {
        const tY = (rawY - q0.rawY!) / (q1.rawY! - q0.rawY!);
        py = q0.y - s.top + tY * (q1.y - q0.y);
      }
    }
    const clamped = px < 14 || px > s.width - 14 || py < 14 || py > s.height - 14;
    return {
      x: Math.max(18, Math.min(s.width - 18, px)),
      y: Math.max(20, Math.min(s.height - 20, py)),
      clamped,
    };
  };

  const pos = liveMatch
    ? { x: liveMatch.x - s.left, y: liveMatch.y - s.top, clamped: false }
    : projectRawToLocal(locked.rawX, locked.rawY, locked.normX, locked.normY);

  let peer = pinPt && makePointIdentityKey(pinPt) !== locked.key ? pinPt : s.highest;
  if (makePointIdentityKey(peer) === locked.key) {
    peer = s.points.find((p) => makePointIdentityKey(p) !== locked.key) ?? s.widest;
  }
  const px = peer.x - s.left;
  const py = peer.y - s.top;

  ctx.save();
  const crimson = '#e03131';

  const boxSize = 28;
  ctx.strokeStyle = crimson;
  ctx.fillStyle = 'rgba(224, 49, 49, 0.10)';
  ctx.setLineDash([4, 3]);
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.rect(pos.x - boxSize * 0.5, pos.y - boxSize * 0.5, boxSize, boxSize);
  ctx.fill();
  ctx.stroke();
  ctx.setLineDash([]);

  // Place padlock badge directly adjacent to the 28×28 lock box (never far across the plot!)
  const lockImg = getLibrarySprite('icon-lock.webp', onSpriteReady);
  const cornerCandidates: [number, number][] = [
    [pos.x - boxSize * 0.5 - 26, pos.y - boxSize * 0.5 - 26],
    [pos.x + boxSize * 0.5 - 2, pos.y - boxSize * 0.5 - 26],
    [pos.x - boxSize * 0.5 - 26, pos.y + boxSize * 0.5 - 2],
    [pos.x + boxSize * 0.5 + 2, pos.y - boxSize * 0.5 - 8],
    [pos.x - 14, pos.y - boxSize * 0.5 - 28],
    [pos.x + boxSize * 0.5 + 2, pos.y + boxSize * 0.5 - 12],
    [pos.x - boxSize * 0.5 - 28, pos.y - 14],
    [pos.x - 14, pos.y + boxSize * 0.5 + 2],
  ];
  let badgeX = Math.max(4, Math.min(s.width - 32, cornerCandidates[0]![0]));
  let badgeY = Math.max(4, Math.min(s.height - 32, cornerCandidates[0]![1]));
  let bestCornerScore = Infinity;
  for (const [cxCand, cyCand] of cornerCandidates) {
    const bx = Math.max(4, Math.min(s.width - 32, cxCand));
    const by = Math.max(4, Math.min(s.height - 32, cyCand));
    const cand: Rect = { left: bx, top: by, right: bx + 28, bottom: by + 28 };
    let score = 0;
    for (const hb of hardBlockedLocal) {
      if (helpers.rectOverlaps(cand, hb, 2)) {
        const ox = Math.max(0, Math.min(cand.right, hb.right) - Math.max(cand.left, hb.left));
        const oy = Math.max(0, Math.min(cand.bottom, hb.bottom) - Math.max(cand.top, hb.top));
        score += 1000 + ox * oy;
      }
    }
    for (const sb of localBlocked) {
      if (helpers.rectOverlaps(cand, sb, 1)) score += 25;
    }
    if (score < bestCornerScore) {
      bestCornerScore = score;
      badgeX = bx;
      badgeY = by;
      if (score === 0) break;
    }
  }

  ctx.fillStyle = '#fff5f5';
  ctx.strokeStyle = crimson;
  ctx.lineWidth = 1.25;
  ctx.beginPath();
  ctx.roundRect(badgeX, badgeY, 28, 28, 5);
  ctx.fill();
  ctx.stroke();
  const badgeRect: Rect = { left: badgeX, top: badgeY, right: badgeX + 28, bottom: badgeY + 28 };
  localBlocked.push(badgeRect);
  hardBlockedLocal.push(badgeRect);
  lastDepthPropCoords['lock-padlock'] = {
    x: Math.round(badgeX + 2),
    y: Math.round(badgeY + 2),
    w: 24,
    h: 24,
  };
  if (palette.blueprint && lockImg) {
    drawSpriteContained(ctx, lockImg, badgeX + 2, badgeY + 2, 24, 24, 0.98);
  }

  const dx = px - pos.x;
  const dy = py - pos.y;
  if (Math.hypot(dx, dy) > 16) {
    const sx = pos.x + Math.sign(dx || 1) * (boxSize * 0.5 + 2);
    const sy = pos.y;
    const stopX = px - Math.sign(dx || 1) * 12;
    const stopY = py;
    const midX1 = (sx + stopX) * 0.5;
    const elbowA: [number, number][] = [
      [sx, sy],
      [midX1, sy],
      [midX1, stopY],
      [stopX, stopY],
    ];
    const midY2 =
      sy > s.height * 0.5
        ? Math.max(18, Math.min(sy, stopY) - 28)
        : Math.min(s.height - 18, Math.max(sy, stopY) + 28);
    const elbowB: [number, number][] = [
      [sx, sy],
      [sx, midY2],
      [stopX, midY2],
      [stopX, stopY],
    ];
    const segHits = (pts: [number, number][]) => {
      let hits = 0;
      for (let i = 1; i < pts.length; i++) {
        const r: Rect = {
          left: Math.min(pts[i - 1]![0], pts[i]![0]),
          top: Math.min(pts[i - 1]![1], pts[i]![1]),
          right: Math.max(pts[i - 1]![0], pts[i]![0]),
          bottom: Math.max(pts[i - 1]![1], pts[i]![1]),
        };
        for (const ob of hardBlockedLocal) {
          if (helpers.rectOverlaps(r, ob, 1)) hits += 1;
        }
      }
      return hits;
    };
    const route = segHits(elbowB) < segHits(elbowA) ? elbowB : elbowA;

    ctx.strokeStyle = '#6366f1';
    ctx.lineWidth = 2;
    ctx.beginPath();
    route.forEach(([rxPt, ryPt], idx) => {
      if (idx === 0) ctx.moveTo(rxPt, ryPt);
      else ctx.lineTo(rxPt, ryPt);
    });
    ctx.stroke();

    const prev = route.at(-2)!;
    const tip = route.at(-1)!;
    const ang = Math.atan2(tip[1] - prev[1], tip[0] - prev[0]);
    ctx.beginPath();
    ctx.moveTo(tip[0] - Math.cos(ang - 0.5) * 8, tip[1] - Math.sin(ang - 0.5) * 8);
    ctx.lineTo(tip[0], tip[1]);
    ctx.lineTo(tip[0] - Math.cos(ang + 0.5) * 8, tip[1] - Math.sin(ang + 0.5) * 8);
    ctx.stroke();

    ctx.strokeStyle = 'rgba(99, 102, 241, 0.55)';
    ctx.lineWidth = 3;
    ctx.beginPath();
    ctx.arc(px, py, 12, 0, Math.PI * 2);
    ctx.stroke();
  }

  const ratioVal =
    peer.rawY !== undefined && locked.rawY !== undefined && peer.rawY > 0
      ? locked.rawY / peer.rawY
      : undefined;
  const pctLock =
    peer.rawY !== undefined && locked.rawY !== undefined && peer.rawY > 0
      ? ((locked.rawY - peer.rawY) / peer.rawY) * 100
      : undefined;
  const ratioY =
    ratioVal !== undefined && pctLock !== undefined
      ? `${pctLock >= 0 ? '+' : '−'}${Math.abs(pctLock).toFixed(1)}%, ${ratioVal.toFixed(2)}×`
      : 'bound';

  let cardRect: Rect | undefined;
  if (showCard) {
    const lockY = helpers.formatCompactNumber(locked.rawY);
    const peerY = helpers.formatCompactNumber(peer.rawY);
    cardRect = helpers.drawPlotCalloutCard(
      ctx,
      [
        t(`🔒 Locked: ${locked.runLabel}`, `🔒 锁定散点：${locked.runLabel}`),
        t(
          `Bound → ${displayRunName(peer, false, false)} (${lockY || '?'} vs ${peerY || '?'}, ${ratioY})`,
          `绑定 → ${displayRunName(peer, false, true)}（${lockY || '?'} 对比 ${peerY || '?'}，${ratioY}）`,
        ),
      ],
      pos.x,
      pos.y,
      s.width,
      s.height,
      crimson,
      palette.pillBg,
      palette.ink,
      1613,
      compact,
      localBlocked,
      hardBlockedLocal,
    );
  }

  ctx.restore();
  return cardRect;
}

// ============================================================================
// Moment G (NEW #1): Mermaid-to-Excalidraw Flowchart of Selected Series (N)
// ============================================================================
export function resolveMermaidPlotMoment(
  s: SetPieceScene,
  pinPt: RichPoint | undefined,
  hoverPt: RichPoint | undefined,
  fmtNum: (value: number | undefined) => string,
): {
  focus: RichPoint;
  seriesKey: string;
  pts: RichPoint[];
  lowPt: RichPoint;
  midPt: RichPoint;
  peakPt: RichPoint;
  line1En: string;
  line1Zh: string;
  line2En: string;
  line2Zh: string;
  statusEn: string;
  statusZh: string;
} {
  const focus = pinPt ?? hoverPt ?? s.knee;
  const bothDistinct =
    Boolean(pinPt && hoverPt) && makePointIdentityKey(pinPt!) !== makePointIdentityKey(hoverPt!);
  const seriesKey = seriesIdentityName(focus);
  const seriesPts = s.points
    .filter((p) => seriesIdentityName(p) === seriesKey)
    .sort((a, b) => (a.conc ?? a.rawX ?? a.x) - (b.conc ?? b.rawX ?? b.x));
  const pts = seriesPts.length >= 2 ? seriesPts : [s.widest, s.highest];
  const lowPt = pts[0]!;
  const midPt = pts[Math.floor(pts.length * 0.5)]!;
  const peakPt = pts.reduce((best, p) => ((p.rawY ?? 0) > (best.rawY ?? 0) ? p : best), pts[0]!);

  const lowY = fmtNum(lowPt.rawY);
  const peakY = fmtNum(peakPt.rawY);
  const lowX = fmtNum(lowPt.rawX);
  const scaleGain =
    peakPt.rawY && lowPt.rawY && lowPt.rawY > 0
      ? `${(peakPt.rawY / lowPt.rawY).toFixed(2)}×`
      : '1.00×';

  const lowConcEn =
    lowPt.conc === undefined ? displayRunName(lowPt, false) : formatConcLabel(lowPt.conc, false);
  const lowConcZh =
    lowPt.conc === undefined ? displayRunName(lowPt, false) : formatConcLabel(lowPt.conc, true);
  const midConcEn =
    midPt.conc === undefined ? displayRunName(midPt, false) : formatConcLabel(midPt.conc, false);
  const midConcZh =
    midPt.conc === undefined ? displayRunName(midPt, false) : formatConcLabel(midPt.conc, true);
  const peakConcEn =
    peakPt.conc === undefined
      ? `peak ${displayRunName(peakPt, false)}`
      : `peak ${formatConcLabel(peakPt.conc, false)}`;
  const peakConcZh =
    peakPt.conc === undefined
      ? `峰值 ${displayRunName(peakPt, false)}`
      : `峰值 ${formatConcLabel(peakPt.conc, true)}`;

  const roleNoteEn = bothDistinct
    ? ` [Pinned: ${displayRunName(pinPt!, true, false)} · Hovered: ${displayRunName(hoverPt!, true, false)}]`
    : '';
  const roleNoteZh = bothDistinct
    ? `［已钉选：${displayRunName(pinPt!, true, true)} · 悬停：${displayRunName(hoverPt!, true, true)}］`
    : '';

  const line1En = `◇ Mermaid → Excalidraw: ${seriesKey}${roleNoteEn}`;
  const line1Zh = `◇ Mermaid 转手绘流程图：${seriesKey}${roleNoteZh}`;
  const line2En = `flowchart LR: ${lowConcEn} (${lowY || lowX || 'start'}) → ${midConcEn} → ${peakConcEn} · ${peakY || 'top'} (${scaleGain})`;
  const line2Zh = `flowchart LR：${lowConcZh}（${lowY || lowX || '起点'}）→ ${midConcZh} → ${peakConcZh} · ${peakY || '最高'}（${scaleGain}）`;
  const statusEn = `Stick figure: ${line1En} · ${line2En}.`;
  const statusZh = `火柴人：${line1Zh} · ${line2Zh}。`;

  return {
    focus,
    seriesKey,
    pts,
    lowPt,
    midPt,
    peakPt,
    line1En,
    line1Zh,
    line2En,
    line2Zh,
    statusEn,
    statusZh,
  };
}

export function drawMermaidPlotMoment(
  ctx: CanvasRenderingContext2D,
  s: SetPieceScene,
  pinPt: RichPoint | undefined,
  hoverPt: RichPoint | undefined,
  compact: boolean,
  palette: DepthPalette,
  helpers: DepthDrawHelpers,
  localBlocked: Rect[],
  hardBlockedLocal: Rect[],
  onSpriteReady: () => void,
): { rect?: Rect; captionEn: string; captionZh: string } {
  const info = resolveMermaidPlotMoment(s, pinPt, hoverPt, helpers.formatCompactNumber);
  const { pts, peakPt } = info;

  ctx.save();
  const indigo = '#5f3dc4';
  ctx.strokeStyle = indigo;
  ctx.setLineDash([6, 4]);
  ctx.lineWidth = 2;
  ctx.beginPath();
  pts.forEach((pt, idx) => {
    const x = pt.x - s.left;
    const y = pt.y - s.top;
    if (idx === 0) ctx.moveTo(x, y);
    else ctx.lineTo(x, y);
  });
  ctx.stroke();
  ctx.setLineDash([]);

  const condImg = getLibrarySprite('mermaid-condition.webp', onSpriteReady);
  const fontHdr = compact
    ? '700 11.5px Excalifont, Virgil, sans-serif'
    : '700 12.5px Excalifont, Virgil, sans-serif';
  const fontBody = compact
    ? '600 11px Excalifont, Virgil, sans-serif'
    : '600 11.5px Excalifont, Virgil, sans-serif';

  const boxW = compact ? Math.min(s.width - 10, 276) : Math.min(s.width - 24, 396);
  const line1 = t(info.line1En, info.line1Zh);
  const line2 = t(info.line2En, info.line2Zh);

  ctx.font = fontHdr;
  const hdrLines = wrapCanvasLine(ctx, line1, boxW - 56);
  ctx.font = fontBody;
  const bodyLines = wrapCanvasLine(ctx, line2, boxW - 56);
  const boxH = Math.max(50, (hdrLines.length + bodyLines.length) * 15 + 12);

  const px = peakPt.x - s.left;
  const py = peakPt.y - s.top;
  const slot = findCleanPlotSlot(
    s.width,
    s.height,
    boxW,
    boxH,
    px,
    py,
    localBlocked,
    hardBlockedLocal,
    helpers.rectOverlaps,
  );
  const bg = palette.blueprint ? 'rgba(22, 34, 62, 0.96)' : 'rgba(245, 243, 255, 0.97)';
  ctx.strokeStyle = indigo;
  helpers.drawRoughRect(ctx, slot.x, slot.y, boxW, boxH, 1703, bg, 1.8);

  const spX = Math.round(slot.x + 6);
  const iconY = Math.round(slot.y + (boxH - 31) * 0.5);
  drawPropBadgePlate(ctx, spX, iconY, 38, 31, indigo, palette.blueprint);
  lastDepthPropCoords['mermaid-condition'] = {
    x: spX,
    y: iconY,
    w: 38,
    h: 31,
  };
  void condImg;

  ctx.textAlign = 'left';
  ctx.textBaseline = 'top';
  let curY = slot.y + 6;
  ctx.font = fontHdr;
  ctx.fillStyle = indigo;
  for (const ln of hdrLines) {
    ctx.fillText(ln, slot.x + 50, curY);
    curY += 15;
  }
  ctx.font = fontBody;
  ctx.fillStyle = palette.ink;
  for (const ln of bodyLines) {
    ctx.fillText(ln, slot.x + 50, curY);
    curY += 15;
  }

  const rect: Rect = { left: slot.x, top: slot.y, right: slot.x + boxW, bottom: slot.y + boxH };
  localBlocked.push(rect);
  hardBlockedLocal.push(rect);

  const sx = px < slot.x ? slot.x : px > slot.x + boxW ? slot.x + boxW : slot.x + boxW * 0.5;
  const sy = py < slot.y ? slot.y : py > slot.y + boxH ? slot.y + boxH : slot.y + boxH;
  const d = Math.hypot(px - sx, py - sy);
  if (d > 14) {
    helpers.drawCurvedArrow(
      ctx,
      sx,
      sy,
      (sx + px) * 0.5,
      (sy + py) * 0.5 - 12,
      px - ((px - sx) / d) * 10,
      py - ((py - sy) / d) * 10,
      indigo,
      1709,
      1,
    );
  }

  ctx.restore();
  return {
    rect,
    captionEn: `${info.line1En} · ${info.line2En}`,
    captionZh: `${info.line1Zh} · ${info.line2Zh}`,
  };
}

// ============================================================================
// Moment H (NEW #2): Excalidraw "Wireframe to Code" Sparkle on Export / Y
// ============================================================================
export function resolveWireframeCodeMoment(
  s: SetPieceScene,
  pinPt: RichPoint | undefined,
  hoverPt: RichPoint | undefined,
  fmtNum: (value: number | undefined) => string,
): {
  target: RichPoint;
  cliLine: string;
  line1En: string;
  line1Zh: string;
  metricsLineEn: string;
  metricsLineZh: string;
  statusEn: string;
  statusZh: string;
  panelMatched: boolean;
  panelText: string;
} {
  const target = pinPt ?? hoverPt ?? s.highest;
  const bothDistinct =
    Boolean(pinPt && hoverPt) && makePointIdentityKey(pinPt!) !== makePointIdentityKey(hoverPt!);

  let domHeader = '';
  let domConfig = '';
  let domMetrics = '';
  if (typeof document !== 'undefined' && pinPt) {
    const panel = document.querySelector<HTMLElement>('[data-testid="point-details-panel"]');
    if (panel) {
      domHeader =
        panel.querySelector('p.text-sm')?.textContent?.replaceAll(/\s+/g, ' ').trim() || '';
      const cfg = panel
        .querySelector('[data-pinned-config]')
        ?.textContent?.replaceAll(/\s+/g, ' ')
        .trim();
      const widths = panel
        .querySelector('[data-pinned-widths]')
        ?.textContent?.replaceAll(/\s+/g, ' ')
        .trim();
      domConfig = [cfg, widths].filter(Boolean).join(' · ');
      const metricPairs = [...panel.querySelectorAll('.pinned-metrics > div')]
        .map((row) => {
          const lbl =
            row
              .querySelector('.pinned-metric-label')
              ?.textContent?.replaceAll(/\s+/g, ' ')
              .trim() || '';
          const val =
            row
              .querySelector('.pinned-metric-value')
              ?.textContent?.replaceAll(/\s+/g, ' ')
              .trim() || '';
          return lbl && val ? `${lbl}: ${val}` : '';
        })
        .filter(Boolean);
      domMetrics = metricPairs.slice(0, 2).join(' · ');
    }
  }

  const yTxt = fmtNum(target.rawY);
  const xTxt = fmtNum(target.rawX);
  const runEn = displayRunName(target, true, false);
  const runZh = displayRunName(target, true, true);
  const hoverSuffixEn = bothDistinct
    ? ` · Hovered: ${displayRunName(hoverPt!, true, false)} (${fmtNum(hoverPt!.rawY)} Y)`
    : '';
  const hoverSuffixZh = bothDistinct
    ? ` · 悬停：${displayRunName(hoverPt!, true, true)}（纵轴 ${fmtNum(hoverPt!.rawY)}）`
    : '';

  if (domHeader && domMetrics) {
    const cliLine = domConfig || domHeader;
    const line1En = `✨ Sketch (stock panel): ${domHeader}`;
    const line1Zh = `✨ 草图卡片（钉选面板）：${domHeader}`;
    const metricsLineEn = `${domMetrics}${hoverSuffixEn}`;
    const metricsLineZh = `${domMetrics}${hoverSuffixZh}`;
    const panelText = [domHeader, domConfig, domMetrics].filter(Boolean).join(' · ');
    const statusEn = `Arch_Reviewer: ${line1En} · ${cliLine} · ${metricsLineEn}.`;
    const statusZh = `Arch_Reviewer：${line1Zh} · ${cliLine} · ${metricsLineZh}。`;
    return {
      target,
      cliLine,
      line1En,
      line1Zh,
      metricsLineEn,
      metricsLineZh,
      statusEn,
      statusZh,
      panelMatched: true,
      panelText,
    };
  }

  // Fallback when no point is pinned yet: exact stock PointDetailsPanel labels & formatter (zero invented CLI flags)
  const stockFields: string[] = [];
  const fwLabel = target.framework ? formatFrameworkDisplay(target.framework, '') : '';
  if (fwLabel) stockFields.push(fwLabel);
  if (target.disagg) {
    const pParts: string[] = [];
    if (typeof target.prefillTp === 'number' && target.prefillTp > 0)
      pParts.push(`TP:${target.prefillTp}`);
    if (typeof target.prefillEp === 'number' && target.prefillEp > 1)
      pParts.push(`EP:${target.prefillEp}`);
    const dParts: string[] = [];
    const dTp = target.decodeTp ?? target.tp;
    const dEp = target.decodeEp ?? target.ep;
    if (typeof dTp === 'number' && dTp > 0) dParts.push(`TP:${dTp}`);
    if (typeof dEp === 'number' && dEp > 1) dParts.push(`EP:${dEp}`);
    if (pParts.length > 0 || dParts.length > 0) {
      stockFields.push(`P(${pParts.join(' ')}) → D(${dParts.join(' ')})`);
    }
  } else {
    if (typeof target.tp === 'number' && Number.isFinite(target.tp) && target.tp > 0) {
      stockFields.push(`TP:${target.tp}`);
    }
    if (typeof target.ep === 'number' && Number.isFinite(target.ep) && target.ep > 1) {
      stockFields.push(`EP:${target.ep}`);
    }
  }
  if (typeof target.conc === 'number' && Number.isFinite(target.conc) && target.conc > 0) {
    stockFields.push(`Conc: ${target.conc.toLocaleString('en-US')}`);
  }
  const rawPrec = (target.precision || '').trim().toUpperCase();
  if (rawPrec) {
    stockFields.push(rawPrec);
  }
  const cliLine = stockFields.join(' · ') || shortHardware(target.name || target.hwKey);
  const rawFwSlug = (fwLabel || target.framework || 'engine')
    .toLowerCase()
    .replaceAll(/[^a-z0-9_-]/g, '');
  const sketchParts = [rawFwSlug || 'engine'];
  if (typeof target.tp === 'number' && target.tp > 0) sketchParts.push(`--tp ${target.tp}`);
  if (typeof target.ep === 'number' && target.ep > 1) sketchParts.push(`--ep ${target.ep}`);
  if (typeof target.conc === 'number' && target.conc > 0) sketchParts.push(`--conc ${target.conc}`);
  if (rawPrec) sketchParts.push(`--quant ${rawPrec.toLowerCase()}`);
  const sketchPseudoLine = sketchParts.join(' ');

  const line1En = `✨ Sketch card: ${bothDistinct ? `Pinned ${runEn}` : runEn}`;
  const line1Zh = `✨ 草图卡片：${bothDistinct ? `已钉选 ${runZh}` : runZh}`;
  const metricsLineEn = `Measured run: ${yTxt || '?'} Y${xTxt ? ` · ${xTxt} X` : ''}${hoverSuffixEn}`;
  const metricsLineZh = `实测运行指标：纵轴 ${yTxt || '?'}${xTxt ? ` · 横轴 ${xTxt}` : ''}${hoverSuffixZh}`;
  const statusEn = `Arch_Reviewer: ${line1En} · ${cliLine} · [Sketch — illustrative, not a CLI: ${sketchPseudoLine} · ${metricsLineEn}].`;
  const statusZh = `Arch_Reviewer：${line1Zh} · ${cliLine} · [草图示意，非真实命令：${sketchPseudoLine}] · ${metricsLineZh}。`;

  return {
    target,
    cliLine,
    line1En,
    line1Zh,
    metricsLineEn,
    metricsLineZh,
    statusEn,
    statusZh,
    panelMatched: false,
    panelText: `${cliLine} · ${yTxt || '?'} · ${xTxt || '?'}`,
  };
}

export function drawWireframeCodeMoment(
  ctx: CanvasRenderingContext2D,
  s: SetPieceScene,
  pinPt: RichPoint | undefined,
  hoverPt: RichPoint | undefined,
  compact: boolean,
  palette: DepthPalette,
  helpers: DepthDrawHelpers,
  localBlocked: Rect[],
  hardBlockedLocal: Rect[],
  onSpriteReady: () => void,
): { rect?: Rect; captionEn: string; captionZh: string } {
  const info = resolveWireframeCodeMoment(s, pinPt, hoverPt, helpers.formatCompactNumber);
  const { target, cliLine } = info;
  const vscodeImg = getLibrarySprite('devops-vscode.webp', onSpriteReady);

  const line1 = t(info.line1En, info.line1Zh);
  const metricsLine = t(info.metricsLineEn, info.metricsLineZh);

  ctx.save();
  const cyanInk = palette.blueprint ? '#74c0fc' : '#0b7285';
  const fontHdr = compact
    ? '700 11.5px Excalifont, Virgil, sans-serif'
    : '700 12.5px Excalifont, Virgil, sans-serif';
  const fontCode = compact
    ? '600 11px ui-monospace, monospace'
    : '600 11.5px ui-monospace, monospace';

  const boxW = compact ? Math.min(s.width - 10, 276) : Math.min(s.width - 24, 392);
  ctx.font = fontHdr;
  const hdrLines = wrapCanvasLine(ctx, line1, boxW - 50);
  ctx.font = fontCode;
  const codeLines = wrapCanvasLine(ctx, cliLine, boxW - 50);
  ctx.font = compact
    ? '600 11px Excalifont, Virgil, sans-serif'
    : '600 11.5px Excalifont, Virgil, sans-serif';
  const metLines = wrapCanvasLine(ctx, metricsLine, boxW - 50);
  const boxH = Math.max(52, (hdrLines.length + codeLines.length + metLines.length) * 14.5 + 12);

  const tx = target.x - s.left;
  const ty = target.y - s.top;
  const slot = findCleanPlotSlot(
    s.width,
    s.height,
    boxW,
    boxH,
    tx,
    ty,
    localBlocked,
    hardBlockedLocal,
    helpers.rectOverlaps,
  );

  const bg = palette.blueprint ? 'rgba(15, 32, 54, 0.96)' : 'rgba(236, 253, 245, 0.97)';
  ctx.strokeStyle = cyanInk;
  helpers.drawRoughRect(ctx, slot.x, slot.y, boxW, boxH, 1741, bg, 1.75);

  const spX = Math.round(slot.x + 6);
  const iconY = Math.round(slot.y + (boxH - 34) * 0.5);
  drawPropBadgePlate(ctx, spX, iconY, 32, 34, cyanInk, palette.blueprint);
  lastDepthPropCoords['wirecode-ribbon'] = {
    x: spX,
    y: iconY,
    w: 32,
    h: 34,
  };
  void vscodeImg;

  let curY = slot.y + 6;
  ctx.textAlign = 'left';
  ctx.textBaseline = 'top';
  ctx.font = fontHdr;
  ctx.fillStyle = cyanInk;
  for (const ln of hdrLines) {
    ctx.fillText(ln, slot.x + 44, curY);
    curY += 14.5;
  }
  ctx.font = fontCode;
  ctx.fillStyle = palette.ink;
  for (const ln of codeLines) {
    ctx.fillText(ln, slot.x + 44, curY);
    curY += 14.5;
  }
  ctx.font = compact
    ? '600 11px Excalifont, Virgil, sans-serif'
    : '600 11.5px Excalifont, Virgil, sans-serif';
  ctx.fillStyle = palette.mutedInk;
  for (const ln of metLines) {
    ctx.fillText(ln, slot.x + 44, curY);
    curY += 14.5;
  }

  const rect: Rect = { left: slot.x, top: slot.y, right: slot.x + boxW, bottom: slot.y + boxH };
  localBlocked.push(rect);
  hardBlockedLocal.push(rect);

  ctx.restore();
  return {
    rect,
    captionEn: `${info.line1En} → ${cliLine} (${info.metricsLineEn})`,
    captionZh: `${info.line1Zh} → ${cliLine}（${info.metricsLineZh}）`,
  };
}

// ============================================================================
// Moment I (NEW #3): Excalidraw Laser Pointer Trail + Signed Hover Delta (R)
// ============================================================================
export function resolveHoverLaserMoment(
  s: SetPieceScene,
  hoverPt: RichPoint | undefined,
  pinPt: RichPoint | undefined,
  fmtNum: (value: number | undefined) => string,
): {
  focus: RichPoint;
  leader: RichPoint;
  line1En: string;
  line1Zh: string;
  line2En: string;
  line2Zh: string;
  statusEn: string;
  statusZh: string;
} {
  const lowerBetter = Boolean(s.lowerIsBetterY);
  const focus =
    hoverPt ??
    pinPt ??
    s.points.find(
      (p) => p !== s.highest && shortHardware(p.name) !== shortHardware(s.highest.name),
    ) ??
    s.knee;
  const leader =
    makePointIdentityKey(focus) === makePointIdentityKey(s.highest)
      ? (s.points
          .filter((p) => shortHardware(p.name) !== shortHardware(s.highest.name))
          .sort((a, b) =>
            a.rawY !== undefined && b.rawY !== undefined
              ? lowerBetter
                ? a.rawY - b.rawY
                : b.rawY - a.rawY
              : lowerBetter
                ? b.y - a.y
                : a.y - b.y,
          )[0] ?? s.widest)
      : s.highest;

  const bothDistinct =
    Boolean(hoverPt && pinPt) && makePointIdentityKey(hoverPt!) !== makePointIdentityKey(pinPt!);
  const rolePrefixEn = hoverPt ? 'Hovered ' : pinPt ? 'Pinned ' : '';
  const rolePrefixZh = hoverPt ? '悬停 ' : pinPt ? '已钉选 ' : '';
  const pinCompanionEn = bothDistinct
    ? ` · Pinned: ${displayRunName(pinPt!, true, false)} (${fmtNum(pinPt!.rawY)})`
    : '';
  const pinCompanionZh = bothDistinct
    ? ` · 已钉选：${displayRunName(pinPt!, true, true)}（${fmtNum(pinPt!.rawY)}）`
    : '';

  const pct =
    focus.rawY && leader.rawY && leader.rawY > 0
      ? ((focus.rawY - leader.rawY) / leader.rawY) * 100
      : 0;
  const sign = pct >= 0 ? '+' : '−';
  const fY = fmtNum(focus.rawY);
  const lY = fmtNum(leader.rawY);
  const focusEn = displayRunName(focus, true, false);
  const focusZh = displayRunName(focus, true, true);
  const leaderEn = displayRunName(leader, true, false);
  const leaderZh = displayRunName(leader, true, true);

  const line1En = `☄ Laser pointer: ${rolePrefixEn}${focusEn}${fY ? ` · ${fY}` : ''}`;
  const line1Zh = `☄ 激光笔轨迹：${rolePrefixZh}${focusZh}${fY ? ` · ${fY}` : ''}`;
  const line2En = `Signed delta vs ${leaderEn}${lY ? ` (${lY})` : ''}: ${sign}${Math.abs(pct).toFixed(1)}%${pinCompanionEn}`;
  const line2Zh = `对比 ${leaderZh}${lY ? `（${lY}）` : ''}：${sign}${Math.abs(pct).toFixed(1)}%${pinCompanionZh}`;
  const statusEn = `GPU_Planner: ${line1En} · ${line2En}.`;
  const statusZh = `GPU_Planner：${line1Zh} · ${line2Zh}。`;

  return {
    focus,
    leader,
    line1En,
    line1Zh,
    line2En,
    line2Zh,
    statusEn,
    statusZh,
  };
}

export function drawHoverLaserMoment(
  ctx: CanvasRenderingContext2D,
  s: SetPieceScene,
  hoverPt: RichPoint | undefined,
  pinPt: RichPoint | undefined,
  trailScreen: { x: number; y: number }[],
  compact: boolean,
  showCard: boolean,
  palette: DepthPalette,
  helpers: DepthDrawHelpers,
  localBlocked: Rect[],
  hardBlockedLocal: Rect[],
  onSpriteReady: () => void,
): { rect?: Rect; captionEn: string; captionZh: string } {
  const info = resolveHoverLaserMoment(s, hoverPt, pinPt, helpers.formatCompactNumber);
  const { focus, leader } = info;

  const fx = focus.x - s.left;
  const fy = focus.y - s.top;
  const lx = leader.x - s.left;
  const ly = leader.y - s.top;
  const navImg = getLibrarySprite('icon-navigation.webp', onSpriteReady);

  ctx.save();
  const laserRed = '#fa5252';
  const trailPts =
    trailScreen.length >= 3
      ? trailScreen.map((pt) => ({ x: pt.x - s.left, y: pt.y - s.top }))
      : [
          { x: lx, y: ly },
          { x: (lx + fx) * 0.5 - (fy - ly) * 0.16, y: (ly + fy) * 0.5 + (fx - lx) * 0.12 },
          { x: fx, y: fy },
        ];

  // Glowing outer crimson Excalidraw laser ribbon + crisp inner core
  ctx.lineCap = 'round';
  ctx.lineJoin = 'round';
  ctx.strokeStyle = 'rgba(250, 82, 82, 0.28)';
  ctx.lineWidth = compact ? 9 : 11;
  ctx.beginPath();
  trailPts.forEach((p, idx) => {
    if (idx === 0) ctx.moveTo(p.x, p.y);
    else ctx.lineTo(p.x, p.y);
  });
  ctx.stroke();

  ctx.strokeStyle = laserRed;
  ctx.lineWidth = 2.6;
  ctx.beginPath();
  trailPts.forEach((p, idx) => {
    if (idx === 0) ctx.moveTo(p.x, p.y);
    else ctx.lineTo(p.x, p.y);
  });
  ctx.stroke();

  const line1 = t(info.line1En, info.line1Zh);
  const line2 = t(info.line2En, info.line2Zh);
  void navImg;

  let cardRect: Rect | undefined;
  let tipRect: Rect | undefined;
  if (showCard) {
    const fontHdr = compact
      ? '700 11.5px Excalifont, Virgil, sans-serif'
      : '700 12.5px Excalifont, Virgil, sans-serif';
    const fontBody = compact
      ? '600 11px Excalifont, Virgil, sans-serif'
      : '600 11.5px Excalifont, Virgil, sans-serif';
    const boxW = compact ? Math.min(s.width - 10, 276) : Math.min(s.width - 24, 392);
    ctx.font = fontHdr;
    const hdrLines = wrapCanvasLine(ctx, line1, boxW - 48);
    ctx.font = fontBody;
    const bodyLines = wrapCanvasLine(ctx, line2, boxW - 48);
    const boxH = Math.max(52, (hdrLines.length + bodyLines.length) * 15 + 12);

    const slot = findCleanPlotSlot(
      s.width,
      s.height,
      boxW,
      boxH,
      fx,
      fy,
      localBlocked,
      hardBlockedLocal,
      helpers.rectOverlaps,
    );
    const bg = palette.blueprint ? 'rgba(42, 20, 28, 0.96)' : 'rgba(255, 245, 245, 0.97)';
    ctx.strokeStyle = laserRed;
    helpers.drawRoughRect(ctx, slot.x, slot.y, boxW, boxH, 1777, bg, 1.8);

    const spX = Math.round(slot.x + 6);
    const iconY = Math.round(slot.y + (boxH - 37) * 0.5);
    drawPropBadgePlate(ctx, spX, iconY, 29, 37, laserRed, palette.blueprint);
    lastDepthPropCoords['laser-pointer-tip'] = {
      x: spX,
      y: iconY,
      w: 29,
      h: 37,
    };

    let curY = slot.y + 6;
    ctx.textAlign = 'left';
    ctx.textBaseline = 'top';
    ctx.font = fontHdr;
    ctx.fillStyle = laserRed;
    for (const ln of hdrLines) {
      ctx.fillText(ln, slot.x + 41, curY);
      curY += 15;
    }
    ctx.font = fontBody;
    ctx.fillStyle = palette.ink;
    for (const ln of bodyLines) {
      ctx.fillText(ln, slot.x + 41, curY);
      curY += 15;
    }

    cardRect = { left: slot.x, top: slot.y, right: slot.x + boxW, bottom: slot.y + boxH };
    localBlocked.push(cardRect);
    hardBlockedLocal.push(cardRect);

    const sx = fx < slot.x ? slot.x : fx > slot.x + boxW ? slot.x + boxW : slot.x + boxW * 0.5;
    const sy = fy < slot.y ? slot.y : fy > slot.y + boxH ? slot.y + boxH : slot.y + boxH;
    const d = Math.hypot(fx - sx, fy - sy);
    if (d > 14) {
      helpers.drawCurvedArrow(
        ctx,
        sx,
        sy,
        (sx + fx) * 0.5,
        (sy + fy) * 0.5 - 10,
        fx - ((fx - sx) / d) * 10,
        fy - ((fy - sy) / d) * 10,
        laserRed,
        1783,
        1,
      );
    }
  } else {
    const tipSlot = findCleanPlotSlot(
      s.width,
      s.height,
      33,
      41,
      fx + 18,
      fy - 18,
      localBlocked,
      hardBlockedLocal,
      helpers.rectOverlaps,
    );
    const spX = Math.round(tipSlot.x + 2);
    const spY = Math.round(tipSlot.y + 2);
    drawPropBadgePlate(ctx, spX, spY, 29, 37, laserRed, palette.blueprint);
    tipRect = {
      left: tipSlot.x,
      top: tipSlot.y,
      right: tipSlot.x + 33,
      bottom: tipSlot.y + 41,
    };
    localBlocked.push(tipRect);
    hardBlockedLocal.push(tipRect);
    lastDepthPropCoords['laser-pointer-tip'] = {
      x: spX,
      y: spY,
      w: 29,
      h: 37,
    };
  }

  ctx.restore();
  return {
    rect: cardRect ?? tipRect,
    captionEn: `${info.line1En} · ${info.line2En}`,
    captionZh: `${info.line1Zh} · ${info.line2Zh}`,
  };
}

// ============================================================================
// Moment J (NEW #4): Two-Pin Frame + Bound Arrow Signed Difference (P)
// ============================================================================
export function resolveTwoPinDeltaMoment(
  s: SetPieceScene,
  pinA: RichPoint | undefined,
  pinB: RichPoint | undefined,
  hoverPt: RichPoint | undefined,
  fmtNum: (value: number | undefined) => string,
): {
  ptA: RichPoint;
  ptB: RichPoint;
  line1En: string;
  line1Zh: string;
  line2En: string;
  line2Zh: string;
  statusEn: string;
  statusZh: string;
} {
  const ptA = pinA ?? s.knee;
  let ptB = pinB && makePointIdentityKey(pinB) !== makePointIdentityKey(ptA) ? pinB : s.highest;
  if (makePointIdentityKey(ptB) === makePointIdentityKey(ptA)) {
    ptB =
      s.points.find((p) => shortHardware(p.name) !== shortHardware(ptA.name)) ??
      s.points.find((p) => makePointIdentityKey(p) !== makePointIdentityKey(ptA)) ??
      s.widest;
  }

  const aY = fmtNum(ptA.rawY);
  const bY = fmtNum(ptB.rawY);
  const rawDeltaY =
    ptB.rawY !== undefined && ptA.rawY !== undefined ? ptB.rawY - ptA.rawY : undefined;
  const pctY =
    ptB.rawY !== undefined && ptA.rawY !== undefined && ptA.rawY > 0
      ? ((ptB.rawY - ptA.rawY) / ptA.rawY) * 100
      : 0;
  const rawDeltaX =
    ptB.rawX !== undefined && ptA.rawX !== undefined ? ptB.rawX - ptA.rawX : undefined;
  const signY = (rawDeltaY ?? 0) >= 0 ? '+' : '−';
  const signX = (rawDeltaX ?? 0) >= 0 ? '+' : '−';
  const dYTxt = rawDeltaY === undefined ? '?' : `${signY}${fmtNum(Math.abs(rawDeltaY))}`;
  const dXTxt = rawDeltaX === undefined ? '' : `, ΔX ${signX}${fmtNum(Math.abs(rawDeltaX))}`;

  const hoverExtra =
    hoverPt &&
    makePointIdentityKey(hoverPt) !== makePointIdentityKey(ptA) &&
    makePointIdentityKey(hoverPt) !== makePointIdentityKey(ptB);
  const hoverNoteEn = hoverExtra
    ? ` · Hovered: ${displayRunName(hoverPt!, true, false)} (${fmtNum(hoverPt!.rawY)})`
    : '';
  const hoverNoteZh = hoverExtra
    ? ` · 悬停：${displayRunName(hoverPt!, true, true)}（${fmtNum(hoverPt!.rawY)}）`
    : '';

  const aEn = `${displayRunName(ptA, true, false)}${aY ? ` (${aY})` : ''}`;
  const bEn = `${displayRunName(ptB, true, false)}${bY ? ` (${bY})` : ''}`;
  const aZh = `${displayRunName(ptA, true, true)}${aY ? `（${aY}）` : ''}`;
  const bZh = `${displayRunName(ptB, true, true)}${bY ? `（${bY}）` : ''}`;

  const line1En = `⇄ 2-Pin Frame: ${aEn} → ${bEn}`;
  const line1Zh = `⇄ 双点画框对比：${aZh} → ${bZh}`;
  const line2En = `Signed ΔY ${dYTxt} (${signY}${Math.abs(pctY).toFixed(1)}%)${dXTxt}${hoverNoteEn}`;
  const line2Zh = `有符号差 ΔY ${dYTxt}（${signY}${Math.abs(pctY).toFixed(1)}%）${dXTxt}${hoverNoteZh}`;
  const statusEn = `Arch_Reviewer: ${line1En} · ${line2En}.`;
  const statusZh = `Arch_Reviewer：${line1Zh} · ${line2Zh}。`;

  return {
    ptA,
    ptB,
    line1En,
    line1Zh,
    line2En,
    line2Zh,
    statusEn,
    statusZh,
  };
}

export function drawTwoPinDeltaMoment(
  ctx: CanvasRenderingContext2D,
  s: SetPieceScene,
  pinA: RichPoint | undefined,
  pinB: RichPoint | undefined,
  hoverPt: RichPoint | undefined,
  compact: boolean,
  palette: DepthPalette,
  helpers: DepthDrawHelpers,
  localBlocked: Rect[],
  hardBlockedLocal: Rect[],
  onSpriteReady: () => void,
): { rect?: Rect; captionEn: string; captionZh: string } {
  const info = resolveTwoPinDeltaMoment(s, pinA, pinB, hoverPt, helpers.formatCompactNumber);
  const { ptA, ptB } = info;

  const ax = ptA.x - s.left;
  const ay = ptA.y - s.top;
  const bx = ptB.x - s.left;
  const by = ptB.y - s.top;
  const barsImg = getLibrarySprite('chart-bars.webp', onSpriteReady);

  ctx.save();
  const violet = '#7048e8';
  // Paired Excalidraw named frames around point A and point B
  ctx.strokeStyle = violet;
  helpers.drawRoughRect(ctx, ax - 14, ay - 14, 28, 28, 1801, 'rgba(112, 72, 232, 0.10)', 1.8);
  helpers.drawRoughRect(ctx, bx - 14, by - 14, 28, 28, 1807, 'rgba(112, 72, 232, 0.16)', 1.8);

  const dx = bx - ax;
  const dy = by - ay;
  const d = Math.max(1, Math.hypot(dx, dy));
  if (d > 24) {
    helpers.drawCurvedArrow(
      ctx,
      ax + (dx / d) * 15,
      ay + (dy / d) * 15,
      (ax + bx) * 0.5 - dy * 0.14,
      (ay + by) * 0.5 + dx * 0.14,
      bx - (dx / d) * 15,
      by - (dy / d) * 15,
      violet,
      1811,
      1,
    );
  }

  const line1 = t(info.line1En, info.line1Zh);
  const line2 = t(info.line2En, info.line2Zh);

  const fontHdr = compact
    ? '700 11.5px Excalifont, Virgil, sans-serif'
    : '700 12.5px Excalifont, Virgil, sans-serif';
  const fontBody = compact
    ? '600 11px Excalifont, Virgil, sans-serif'
    : '600 11.5px Excalifont, Virgil, sans-serif';
  const boxW = compact ? Math.min(s.width - 10, 276) : Math.min(s.width - 24, 392);
  ctx.font = fontHdr;
  const hdrLines = wrapCanvasLine(ctx, line1, boxW - 50);
  ctx.font = fontBody;
  const bodyLines = wrapCanvasLine(ctx, line2, boxW - 50);
  const boxH = Math.max(50, (hdrLines.length + bodyLines.length) * 15 + 12);

  const slot = findCleanPlotSlot(
    s.width,
    s.height,
    boxW,
    boxH,
    (ax + bx) * 0.5,
    (ay + by) * 0.5,
    localBlocked,
    hardBlockedLocal,
    helpers.rectOverlaps,
  );
  const bg = palette.blueprint ? 'rgba(24, 32, 64, 0.96)' : 'rgba(243, 240, 255, 0.97)';
  ctx.strokeStyle = violet;
  helpers.drawRoughRect(ctx, slot.x, slot.y, boxW, boxH, 1823, bg, 1.8);

  const spX = Math.round(slot.x + 6);
  const iconY = Math.round(slot.y + (boxH - 33) * 0.5);
  drawPropBadgePlate(ctx, spX, iconY, 32, 33, violet, palette.blueprint);
  lastDepthPropCoords['twopin-bars'] = {
    x: spX,
    y: iconY,
    w: 32,
    h: 33,
  };
  void barsImg;

  let curY = slot.y + 6;
  ctx.textAlign = 'left';
  ctx.textBaseline = 'top';
  ctx.font = fontHdr;
  ctx.fillStyle = violet;
  for (const ln of hdrLines) {
    ctx.fillText(ln, slot.x + 44, curY);
    curY += 15;
  }
  ctx.font = fontBody;
  ctx.fillStyle = palette.ink;
  for (const ln of bodyLines) {
    ctx.fillText(ln, slot.x + 44, curY);
    curY += 15;
  }

  const rect: Rect = { left: slot.x, top: slot.y, right: slot.x + boxW, bottom: slot.y + boxH };
  localBlocked.push(rect);
  hardBlockedLocal.push(rect);

  ctx.restore();
  return {
    rect,
    captionEn: `${info.line1En} · ${info.line2En}`,
    captionZh: `${info.line1Zh} · ${info.line2Zh}`,
  };
}

// ============================================================================
// Moment K (NEW #5): Excalidraw+ Comment Thread on Statistical Outlier (Q)
// ============================================================================
export function findStatisticalOutlierPoint(s: SetPieceScene): {
  point: RichPoint;
  metricEn: string;
  metricZh: string;
} {
  // Derived strictly from InferenceData fields:
  // - p.p99Ttft <- datum.p99_ttft (seconds)
  // - p.medianTtft <- datum.median_ttft (seconds)
  // - ratio = p99_ttft / median_ttft
  let worstTailPt: RichPoint | undefined;
  let worstTailRatio = 0;
  for (const p of s.points) {
    if (p.p99Ttft && p.medianTtft && p.medianTtft > 0) {
      const r = p.p99Ttft / p.medianTtft;
      if (r > worstTailRatio) {
        worstTailRatio = r;
        worstTailPt = p;
      }
    }
  }
  if (worstTailPt && worstTailRatio > 1.05) {
    return {
      point: worstTailPt,
      metricEn: `P99/med ${worstTailRatio.toFixed(2)}× (${formatSeconds(worstTailPt.medianTtft!)} → ${formatSeconds(worstTailPt.p99Ttft!)})`,
      metricZh: `P99/中位 ${worstTailRatio.toFixed(2)}×（${formatSeconds(worstTailPt.medianTtft!)} → ${formatSeconds(worstTailPt.p99Ttft!)}）`,
    };
  }
  // Fallback: point with largest vertical gap against #1 leader rawY
  const lowerBetter = Boolean(s.lowerIsBetterY);
  const leaderY = s.highest.rawY ?? 1;
  let outlier = s.points[0]!;
  let maxGapPct = -1;
  for (const p of s.points) {
    if (p === s.highest || p.rawY === undefined) continue;
    const gapPct = lowerBetter
      ? ((p.rawY - leaderY) / Math.max(1e-9, leaderY)) * 100
      : ((leaderY - p.rawY) / Math.max(1e-9, leaderY)) * 100;
    if (gapPct > maxGapPct) {
      maxGapPct = gapPct;
      outlier = p;
    }
  }
  return {
    point: outlier,
    metricEn: lowerBetter
      ? `+${Math.max(0, maxGapPct).toFixed(1)}% above #1 frontier`
      : `−${Math.max(0, maxGapPct).toFixed(1)}% below #1 frontier`,
    metricZh: lowerBetter
      ? `高于榜首包络线 +${Math.max(0, maxGapPct).toFixed(1)}%`
      : `距榜首包络线 −${Math.max(0, maxGapPct).toFixed(1)}%`,
  };
}

export function resolveOutlierCommentMoment(
  s: SetPieceScene,
  fmtNum: (value: number | undefined) => string,
): {
  point: RichPoint;
  metricEn: string;
  metricZh: string;
  line1En: string;
  line1Zh: string;
  line2En: string;
  line2Zh: string;
  statusEn: string;
  statusZh: string;
} {
  const { point, metricEn, metricZh } = findStatisticalOutlierPoint(s);
  const yTxt = fmtNum(point.rawY);
  const runEn = displayRunName(point, true, false);
  const runZh = displayRunName(point, true, true);
  const line1En = `📌 Excalidraw+ Comment · ${runEn}${yTxt ? ` (${yTxt})` : ''}`;
  const line1Zh = `📌 Excalidraw+ 批注串 · ${runZh}${yTxt ? `（${yTxt}）` : ''}`;
  const line2En = `Arch_Reviewer: Outlier ${metricEn} · GPU_Planner: check batching`;
  const line2Zh = `架构审阅：异常点 ${metricZh} · 算力规划：建议排查批处理`;
  const statusEn = `Perf_Hunter: ${line1En} · ${line2En}.`;
  const statusZh = `Perf_Hunter：${line1Zh} · ${line2Zh}。`;
  return {
    point,
    metricEn,
    metricZh,
    line1En,
    line1Zh,
    line2En,
    line2Zh,
    statusEn,
    statusZh,
  };
}

export function drawOutlierCommentMoment(
  ctx: CanvasRenderingContext2D,
  s: SetPieceScene,
  compact: boolean,
  palette: DepthPalette,
  helpers: DepthDrawHelpers,
  localBlocked: Rect[],
  hardBlockedLocal: Rect[],
  onSpriteReady: () => void,
): { rect?: Rect; captionEn: string; captionZh: string } {
  const info = resolveOutlierCommentMoment(s, helpers.formatCompactNumber);
  const { point } = info;
  const ox = point.x - s.left;
  const oy = point.y - s.top;
  const postitImg = getLibrarySprite('postit-coral.webp', onSpriteReady);

  ctx.save();
  const coral = '#e8590c';
  helpers.drawRoughEllipse(ctx, ox, oy, 13, 13, 1861, 'rgba(232, 89, 12, 0.16)', 2);

  const line1 = t(info.line1En, info.line1Zh);
  const line2 = t(info.line2En, info.line2Zh);

  const fontHdr = compact
    ? '700 11.5px Excalifont, Virgil, sans-serif'
    : '700 12.5px Excalifont, Virgil, sans-serif';
  const fontBody = compact
    ? '600 11px Excalifont, Virgil, sans-serif'
    : '600 11.5px Excalifont, Virgil, sans-serif';
  const boxW = compact ? Math.min(s.width - 10, 276) : Math.min(s.width - 24, 392);
  ctx.font = fontHdr;
  const hdrLines = wrapCanvasLine(ctx, line1, boxW - 50);
  ctx.font = fontBody;
  const bodyLines = wrapCanvasLine(ctx, line2, boxW - 50);
  const boxH = Math.max(50, (hdrLines.length + bodyLines.length) * 15 + 12);

  const slot = findCleanPlotSlot(
    s.width,
    s.height,
    boxW,
    boxH,
    ox,
    oy,
    localBlocked,
    hardBlockedLocal,
    helpers.rectOverlaps,
  );
  const bg = palette.blueprint ? 'rgba(42, 26, 22, 0.96)' : 'rgba(255, 244, 230, 0.97)';
  ctx.strokeStyle = coral;
  helpers.drawRoughRect(ctx, slot.x, slot.y, boxW, boxH, 1871, bg, 1.8);

  const spX = Math.round(slot.x + 6);
  const iconY = Math.round(slot.y + (boxH - 32) * 0.5);
  drawPropBadgePlate(ctx, spX, iconY, 32, 32, coral, palette.blueprint);
  lastDepthPropCoords['outlier-postit'] = {
    x: spX,
    y: iconY,
    w: 32,
    h: 32,
  };
  void postitImg;

  let curY = slot.y + 6;
  ctx.textAlign = 'left';
  ctx.textBaseline = 'top';
  ctx.font = fontHdr;
  ctx.fillStyle = coral;
  for (const ln of hdrLines) {
    ctx.fillText(ln, slot.x + 44, curY);
    curY += 15;
  }
  ctx.font = fontBody;
  ctx.fillStyle = palette.ink;
  for (const ln of bodyLines) {
    ctx.fillText(ln, slot.x + 44, curY);
    curY += 15;
  }

  const rect: Rect = { left: slot.x, top: slot.y, right: slot.x + boxW, bottom: slot.y + boxH };
  localBlocked.push(rect);
  hardBlockedLocal.push(rect);

  const sx = ox < slot.x ? slot.x : ox > slot.x + boxW ? slot.x + boxW : slot.x + boxW * 0.5;
  const sy = oy < slot.y ? slot.y : oy > slot.y + boxH ? slot.y + boxH : slot.y + boxH;
  const d = Math.hypot(ox - sx, oy - sy);
  if (d > 14) {
    helpers.drawCurvedArrow(
      ctx,
      sx,
      sy,
      (sx + ox) * 0.5,
      (sy + oy) * 0.5 - 10,
      ox - ((ox - sx) / d) * 11,
      oy - ((oy - sy) / d) * 11,
      coral,
      1879,
      1,
    );
  }

  ctx.restore();
  return {
    rect,
    captionEn: `${info.line1En} · ${info.line2En}`,
    captionZh: `${info.line1Zh} · ${info.line2Zh}`,
  };
}

// ============================================================================
// Moment L (NEW #6): Hand-Drawn "This is fine" Doodle on Worst Point (V)
// ============================================================================
export function findWorstVisiblePoint(s: SetPieceScene): RichPoint {
  const lowerBetter = Boolean(s.lowerIsBetterY);
  return s.points.reduce(
    (worst, p) =>
      p.rawY !== undefined && worst.rawY !== undefined
        ? lowerBetter
          ? p.rawY > worst.rawY
            ? p
            : worst
          : p.rawY < worst.rawY
            ? p
            : worst
        : lowerBetter
          ? p.y < worst.y
            ? p
            : worst
          : p.y > worst.y
            ? p
            : worst,
    s.points[0]!,
  );
}

export function resolveWorstFineDoodleMoment(
  s: SetPieceScene,
  fmtNum: (value: number | undefined) => string,
): {
  worst: RichPoint;
  line1En: string;
  line1Zh: string;
  line2En: string;
  line2Zh: string;
  statusEn: string;
  statusZh: string;
} {
  const lowerBetter = Boolean(s.lowerIsBetterY);
  const worst = findWorstVisiblePoint(s);
  const wY = fmtNum(worst.rawY);
  const leadY = fmtNum(s.highest.rawY);
  const ratio =
    worst.rawY !== undefined && s.highest.rawY !== undefined && s.highest.rawY > 0
      ? worst.rawY / s.highest.rawY
      : 0;
  const worstEn = displayRunName(worst, true, false);
  const worstZh = displayRunName(worst, true, true);
  const leadEn = displayRunName(s.highest, true, false);
  const leadZh = displayRunName(s.highest, true, true);

  const line1En = `😵 "This is fine" · ${worstEn}${wY ? ` (${wY})` : ''}`;
  const line1Zh = `😵「问题不大」涂鸦 · ${worstZh}${wY ? `（${wY}）` : ''}`;
  let line2En: string;
  let line2Zh: string;
  if (lowerBetter) {
    const excessPct = Math.max(0, (ratio - 1) * 100);
    line2En = `Worst visible (highest Y): +${excessPct.toFixed(1)}% (${ratio.toFixed(2)}×) vs #1 ${leadEn}${leadY ? ` (${leadY})` : ''}`;
    line2Zh = `当前最差（最高值）：较榜首 ${leadZh}${leadY ? `（${leadY}）` : ''} 高 +${excessPct.toFixed(1)}%（${ratio.toFixed(2)}×）`;
  } else {
    const deficitPct = Math.max(0, (1 - ratio) * 100);
    line2En = `Lowest visible Y: −${deficitPct.toFixed(1)}% (${ratio.toFixed(2)}×) vs #1 ${leadEn}${leadY ? ` (${leadY})` : ''}`;
    line2Zh = `当前最低产出：较榜首 ${leadZh}${leadY ? `（${leadY}）` : ''} 差 −${deficitPct.toFixed(1)}%（${ratio.toFixed(2)}×）`;
  }
  const statusEn = `Stick figure: ${line1En} · ${line2En}.`;
  const statusZh = `火柴人：${line1Zh} · ${line2Zh}。`;
  return {
    worst,
    line1En,
    line1Zh,
    line2En,
    line2Zh,
    statusEn,
    statusZh,
  };
}

export function drawWorstFineDoodleMoment(
  ctx: CanvasRenderingContext2D,
  s: SetPieceScene,
  compact: boolean,
  palette: DepthPalette,
  helpers: DepthDrawHelpers,
  localBlocked: Rect[],
  hardBlockedLocal: Rect[],
  onSpriteReady: () => void,
): { rect?: Rect; captionEn: string; captionZh: string } {
  const info = resolveWorstFineDoodleMoment(s, helpers.formatCompactNumber);
  const { worst } = info;
  const wx = worst.x - s.left;
  const wy = worst.y - s.top;
  const dizzyImg = getLibrarySprite('emoji-dizzy.webp', onSpriteReady);

  ctx.save();
  const amberRed = '#d9480f';
  helpers.drawRoughEllipse(ctx, wx, wy, 12, 12, 1901, 'rgba(255, 146, 43, 0.20)', 1.9);
  // Hand-drawn Excalidraw doodle smoke curls rising above the worst point
  ctx.strokeStyle = amberRed;
  ctx.lineWidth = 1.4;
  for (const dxOff of [-6, 5]) {
    ctx.beginPath();
    ctx.moveTo(wx + dxOff, wy - 12);
    ctx.bezierCurveTo(wx + dxOff - 4, wy - 18, wx + dxOff + 5, wy - 23, wx + dxOff - 1, wy - 29);
    ctx.stroke();
  }

  const line1 = t(info.line1En, info.line1Zh);
  const line2 = t(info.line2En, info.line2Zh);

  const fontHdr = compact
    ? '700 11.5px Excalifont, Virgil, sans-serif'
    : '700 12.5px Excalifont, Virgil, sans-serif';
  const fontBody = compact
    ? '600 11px Excalifont, Virgil, sans-serif'
    : '600 11.5px Excalifont, Virgil, sans-serif';
  const boxW = compact ? Math.min(s.width - 10, 276) : Math.min(s.width - 24, 392);
  ctx.font = fontHdr;
  const hdrLines = wrapCanvasLine(ctx, line1, boxW - 50);
  ctx.font = fontBody;
  const bodyLines = wrapCanvasLine(ctx, line2, boxW - 50);
  const boxH = Math.max(50, (hdrLines.length + bodyLines.length) * 15 + 12);

  const slot = findCleanPlotSlot(
    s.width,
    s.height,
    boxW,
    boxH,
    wx,
    wy,
    localBlocked,
    hardBlockedLocal,
    helpers.rectOverlaps,
  );
  const bg = palette.blueprint ? 'rgba(44, 28, 18, 0.96)' : 'rgba(255, 249, 219, 0.97)';
  ctx.strokeStyle = amberRed;
  helpers.drawRoughRect(ctx, slot.x, slot.y, boxW, boxH, 1913, bg, 1.8);

  const spX = Math.round(slot.x + 6);
  const iconY = Math.round(slot.y + (boxH - 34) * 0.5);
  drawPropBadgePlate(ctx, spX, iconY, 32, 34, amberRed, palette.blueprint);
  lastDepthPropCoords['worst-dizzy'] = {
    x: spX,
    y: iconY,
    w: 32,
    h: 34,
  };
  void dizzyImg;

  let curY = slot.y + 6;
  ctx.textAlign = 'left';
  ctx.textBaseline = 'top';
  ctx.font = fontHdr;
  ctx.fillStyle = amberRed;
  for (const ln of hdrLines) {
    ctx.fillText(ln, slot.x + 44, curY);
    curY += 15;
  }
  ctx.font = fontBody;
  ctx.fillStyle = palette.ink;
  for (const ln of bodyLines) {
    ctx.fillText(ln, slot.x + 44, curY);
    curY += 15;
  }

  const rect: Rect = { left: slot.x, top: slot.y, right: slot.x + boxW, bottom: slot.y + boxH };
  localBlocked.push(rect);
  hardBlockedLocal.push(rect);

  const sx = wx < slot.x ? slot.x : wx > slot.x + boxW ? slot.x + boxW : slot.x + boxW * 0.5;
  const sy = wy < slot.y ? slot.y : wy > slot.y + boxH ? slot.y + boxH : slot.y + boxH;
  const d = Math.hypot(wx - sx, wy - sy);
  if (d > 14) {
    helpers.drawCurvedArrow(
      ctx,
      sx,
      sy,
      (sx + wx) * 0.5,
      (sy + wy) * 0.5 - 10,
      wx - ((wx - sx) / d) * 10,
      wy - ((wy - sy) / d) * 10,
      amberRed,
      1931,
      1,
    );
  }

  ctx.restore();
  return {
    rect,
    captionEn: `${info.line1En} · ${info.line2En}`,
    captionZh: `${info.line1Zh} · ${info.line2Zh}`,
  };
}

export function makePoseForPoint(
  actorIndex: 0 | 1 | 2 | 3,
  pt: RichPoint,
  caption: string,
  sprite?: string,
): PlotActorPose {
  return {
    actorIndex,
    x: pt.x,
    y: pt.y,
    sprite,
    caption,
    until: performance.now() + 9000,
  };
}

// ============================================================================
// Web-Researched Excalidraw Moments N1–N7 (Public-Library Sprites >=24x24)
// ============================================================================

export type SloppyPresetName = 'cartoonist' | 'architect' | 'artist';
export type StrokeStyleName = 'dashed' | 'dotted' | 'solid';

const CANVAS_SWATCHES = [
  {
    hex: '#fffce8',
    darkTint: 'rgba(255, 243, 191, 0.08)',
    lightTint: 'rgba(255, 252, 232, 0.44)',
    nameEn: 'Warm cream',
    nameZh: '暖米纸',
  },
  {
    hex: '#e7f5ff',
    darkTint: 'rgba(116, 192, 252, 0.09)',
    lightTint: 'rgba(231, 245, 255, 0.44)',
    nameEn: 'Sky pad',
    nameZh: '晴蓝底',
  },
  {
    hex: '#f8f0fc',
    darkTint: 'rgba(218, 119, 242, 0.08)',
    lightTint: 'rgba(248, 240, 252, 0.44)',
    nameEn: 'Grape vellum',
    nameZh: '浅紫纸',
  },
  {
    hex: '#ebfbee',
    darkTint: 'rgba(105, 219, 124, 0.08)',
    lightTint: 'rgba(235, 251, 238, 0.44)',
    nameEn: 'Mint board',
    nameZh: '薄荷纸',
  },
  {
    hex: '#fff5f5',
    darkTint: 'rgba(255, 135, 135, 0.08)',
    lightTint: 'rgba(255, 245, 245, 0.44)',
    nameEn: 'Rose sheet',
    nameZh: '浅粉纸',
  },
] as const;

function countDistinctSeries(points: RichPoint[]): number {
  const keys = new Set<string>();
  for (const p of points) {
    keys.add(seriesIdentityName(p));
  }
  return Math.max(1, keys.size);
}

function buildTopSeriesPolylines(points: RichPoint[], limit = 3): RichPoint[][] {
  const bySeries = new Map<string, RichPoint[]>();
  for (const p of points) {
    const k = seriesIdentityName(p);
    const arr = bySeries.get(k) ?? [];
    arr.push(p);
    bySeries.set(k, arr);
  }
  return [...bySeries.values()]
    .filter((arr) => arr.length >= 2)
    .sort((a, b) => {
      const maxA = Math.max(...a.map((p) => p.rawY ?? 0));
      const maxB = Math.max(...b.map((p) => p.rawY ?? 0));
      return maxB - maxA;
    })
    .slice(0, limit)
    .map((arr) => [...arr].sort((a, b) => a.x - b.x));
}

// ----------------------------------------------------------------------------
// Moment N1: Excalidraw Pencil Mark + Sloppiness Presets (Architect/Artist/Cartoonist)
// ----------------------------------------------------------------------------
export function resolveSloppyPresetMoment(
  s: SetPieceScene,
  preset: SloppyPresetName,
  fmtNum: (v: number | undefined) => string,
) {
  const nSeries = countDistinctSeries(s.points);
  const nPts = s.points.length;
  const topY = fmtNum(s.highest.rawY) || '0';
  const kneeX = fmtNum(s.knee.rawX) || '0';
  const presetEn =
    preset === 'cartoonist' ? 'Cartoonist' : preset === 'architect' ? 'Architect' : 'Artist';
  const presetZh = preset === 'cartoonist' ? '漫画家' : preset === 'architect' ? '建筑师' : '画师';
  const line1En = `✎ Sloppiness [${presetEn}] · ${nSeries} series (${nPts} pts)`;
  const line1Zh = `✎ 笔触潦草度［${presetZh}］· ${nSeries} 条序列（${nPts} 点）`;
  const line2En = `Leader Y ${topY} · Knee X ${kneeX}`;
  const line2Zh = `榜首 Y ${topY} · 拐点 X ${kneeX}`;
  return {
    preset,
    nSeries,
    nPts,
    topY,
    kneeX,
    line1En,
    line1Zh,
    line2En,
    line2Zh,
    statusEn: `Stick figure: ${line1En} · ${line2En}.`,
    statusZh: `火柴人：${line1Zh} · ${line2Zh}。`,
  };
}

function clampOnPlotBox(
  cx: number,
  cy: number,
  w: number,
  h: number,
  plotW: number,
  plotH: number,
): { x: number; y: number; rect: Rect } {
  const x = Math.round(Math.max(4, Math.min(Math.max(4, plotW - w - 4), cx - w * 0.5)));
  const y = Math.round(Math.max(4, Math.min(Math.max(4, plotH - h - 4), cy - h * 0.5)));
  return { x, y, rect: { left: x - 2, top: y - 2, right: x + w + 2, bottom: y + h + 2 } };
}

export function drawSloppyPresetMoment(
  ctx: CanvasRenderingContext2D,
  s: SetPieceScene,
  preset: SloppyPresetName,
  compact: boolean,
  palette: DepthPalette,
  helpers: DepthDrawHelpers,
  localBlocked: Rect[],
  hardBlockedLocal: Rect[],
  onSpriteReady: () => void,
  drawCard = true,
): { rect: Rect; captionEn: string; captionZh: string } {
  const info = resolveSloppyPresetMoment(s, preset, helpers.formatCompactNumber);
  const pencilImg = getLibrarySprite('pencil-sketch.webp', onSpriteReady);
  void pencilImg;

  ctx.save();
  const topSeries = buildTopSeriesPolylines(s.points, 3);
  const strokeCol =
    preset === 'cartoonist'
      ? palette.accentAmber
      : preset === 'architect'
        ? palette.accentTeal
        : palette.accentPurple;
  ctx.strokeStyle = strokeCol;

  for (let sIdx = 0; sIdx < topSeries.length; sIdx++) {
    const poly = topSeries[sIdx]!;
    for (let i = 1; i < poly.length; i++) {
      const a = poly[i - 1]!;
      const b = poly[i]!;
      const ax = a.x - s.left;
      const ay = a.y - s.top;
      const bx = b.x - s.left;
      const by = b.y - s.top;
      if (preset === 'cartoonist') {
        helpers.drawRoughLine(ctx, ax, ay, bx, by, 2101 + sIdx * 31 + i * 7, 2.7);
        helpers.drawRoughLine(
          ctx,
          ax - 2.4,
          ay + 2,
          bx + 2.6,
          by - 2,
          2137 + sIdx * 29 + i * 11,
          1.6,
        );
      } else if (preset === 'architect') {
        ctx.lineWidth = 2.05;
        ctx.beginPath();
        ctx.moveTo(ax, ay);
        ctx.lineTo(bx, by);
        ctx.stroke();
      } else {
        helpers.drawRoughLine(ctx, ax, ay, bx, by, 2161 + sIdx * 19 + i * 5, 2.15);
      }
    }
  }

  // On-line expression: seat the sketching pencil directly on the #1 leader curve
  const leaderPoly = topSeries[0] ?? (s.frontier.length >= 2 ? s.frontier : [s.knee, s.highest]);
  const traceAnchor =
    leaderPoly[Math.max(0, Math.floor((leaderPoly.length - 1) * 0.6))] ?? s.highest;
  const traceX = traceAnchor.x - s.left;
  const traceY = traceAnchor.y - s.top;
  helpers.drawRoughEllipse(ctx, traceX, traceY, 13, 13, 2179, undefined, 1.7);
  const pencilOnLine = clampOnPlotBox(traceX + 12, traceY - 14, 30, 30, s.width, s.height);
  drawPropBadgePlate(ctx, pencilOnLine.x, pencilOnLine.y, 30, 30, strokeCol, palette.blueprint);
  lastDepthPropCoords['sloppy-pencil-online'] = {
    x: pencilOnLine.x,
    y: pencilOnLine.y,
    w: 30,
    h: 30,
  };
  localBlocked.push(pencilOnLine.rect);
  hardBlockedLocal.push(pencilOnLine.rect);

  if (!drawCard) {
    ctx.restore();
    return {
      rect: pencilOnLine.rect,
      captionEn: `${info.line1En} · ${info.line2En}`,
      captionZh: `${info.line1Zh} · ${info.line2Zh}`,
    };
  }

  const line1 = t(info.line1En, info.line1Zh);
  const line2 = t(info.line2En, info.line2Zh);
  const fontHdr = compact
    ? '700 11px Excalifont, Virgil, sans-serif'
    : '700 12.5px Excalifont, Virgil, sans-serif';
  const fontBody = compact
    ? '600 10.5px Excalifont, Virgil, sans-serif'
    : '600 11.5px Excalifont, Virgil, sans-serif';
  const boxW = compact ? Math.min(s.width - 12, 266) : Math.min(s.width - 24, 384);
  ctx.font = fontHdr;
  const hdrLines = wrapCanvasLine(ctx, line1, boxW - 50);
  ctx.font = fontBody;
  const bodyLines = wrapCanvasLine(ctx, line2, boxW - 50);
  const boxH = Math.max(54, (hdrLines.length + bodyLines.length) * 14.5 + 28);

  const slot = findCleanPlotSlot(
    s.width,
    s.height,
    boxW,
    boxH,
    s.knee.x - s.left,
    s.knee.y - s.top,
    localBlocked,
    hardBlockedLocal,
    helpers.rectOverlaps,
  );
  const bg = palette.blueprint ? 'rgba(20, 28, 48, 0.96)' : 'rgba(255, 252, 235, 0.97)';
  ctx.strokeStyle = strokeCol;
  helpers.drawRoughRect(ctx, slot.x, slot.y, boxW, boxH, 2203, bg, 1.8);

  const spX = Math.round(slot.x + 6);
  const spY = Math.round(slot.y + (boxH - 32) * 0.5);
  drawPropBadgePlate(ctx, spX, spY, 32, 32, strokeCol, palette.blueprint);
  lastDepthPropCoords['sloppy-pencil'] = { x: spX, y: spY, w: 32, h: 32 };

  let curY = slot.y + 6;
  ctx.textAlign = 'left';
  ctx.textBaseline = 'top';
  ctx.font = fontHdr;
  ctx.fillStyle = strokeCol;
  for (const ln of hdrLines) {
    ctx.fillText(ln, slot.x + 44, curY);
    curY += 14.5;
  }
  ctx.font = fontBody;
  ctx.fillStyle = palette.ink;
  for (const ln of bodyLines) {
    ctx.fillText(ln, slot.x + 44, curY);
    curY += 14.5;
  }

  // Iconic Excalidraw 3-preset Sloppiness wave strip (Architect | Artist | Cartoonist)
  const modes: { id: SloppyPresetName; lbl: string }[] = [
    { id: 'architect', lbl: t('Arch', '建筑') },
    { id: 'artist', lbl: t('Artist', '画师') },
    { id: 'cartoonist', lbl: t('Cartoon', '漫画') },
  ];
  let chipX = slot.x + 44;
  const chipY = curY + 2;
  ctx.font = '600 9.5px Excalifont, Virgil, sans-serif';
  for (const m of modes) {
    const cw = Math.max(46, Math.ceil(ctx.measureText(m.lbl).width + 12));
    const active = m.id === preset;
    ctx.fillStyle = active
      ? palette.blueprint
        ? 'rgba(145, 167, 255, 0.32)'
        : 'rgba(103, 65, 217, 0.16)'
      : 'transparent';
    ctx.strokeStyle = active ? strokeCol : palette.pillBorder;
    ctx.lineWidth = active ? 1.5 : 1;
    ctx.beginPath();
    ctx.roundRect(chipX, chipY, cw, 15, 4);
    ctx.fill();
    ctx.stroke();
    ctx.fillStyle = active ? strokeCol : palette.mutedInk;
    ctx.fillText(m.lbl, chipX + 6, chipY + 2.5);
    chipX += cw + 5;
  }

  const rect: Rect = { left: slot.x, top: slot.y, right: slot.x + boxW, bottom: slot.y + boxH };
  localBlocked.push(rect);
  hardBlockedLocal.push(rect);
  ctx.restore();
  return {
    rect,
    captionEn: `${info.line1En} · ${info.line2En}`,
    captionZh: `${info.line1Zh} · ${info.line2Zh}`,
  };
}

// ----------------------------------------------------------------------------
// Moment N2: Stroke-Style (Solid/Dashed/Dotted) & Arrowhead Picker Bound to Series
// ----------------------------------------------------------------------------
export function resolveStrokePickerMoment(
  s: SetPieceScene,
  strokeStyle: StrokeStyleName,
  fmtNum: (v: number | undefined) => string,
) {
  const xs = s.points
    .map((p) => p.rawX)
    .filter((v): v is number => v !== undefined && Number.isFinite(v))
    .sort((a, b) => a - b);
  const minX = fmtNum(xs[0]) || '0';
  const maxX = fmtNum(xs.at(-1)) || '0';
  const peakY = fmtNum(s.highest.rawY) || '0';
  const nPts = s.points.length;
  const styleEn =
    strokeStyle === 'dashed' ? 'Dashed' : strokeStyle === 'dotted' ? 'Dotted' : 'Solid';
  const styleZh = strokeStyle === 'dashed' ? '虚线' : strokeStyle === 'dotted' ? '点线' : '实线';
  const arrowEn = strokeStyle === 'dashed' ? 'Triangle' : strokeStyle === 'dotted' ? 'Dot' : 'Bar';
  const arrowZh =
    strokeStyle === 'dashed' ? '三角箭' : strokeStyle === 'dotted' ? '圆点箭' : '竖杠箭';
  const line1En = `⇢ Stroke [${styleEn} + ${arrowEn}] · ${nPts} pts`;
  const line1Zh = `⇢ 线型［${styleZh} + ${arrowZh}］· ${nPts} 点`;
  const line2En = `Span X ${minX}→${maxX} · Peak Y ${peakY}`;
  const line2Zh = `横轴跨度 ${minX}→${maxX} · 峰值 Y ${peakY}`;
  return {
    strokeStyle,
    nPts,
    minX,
    maxX,
    peakY,
    line1En,
    line1Zh,
    line2En,
    line2Zh,
    statusEn: `Arch_Reviewer: ${line1En} · ${line2En}.`,
    statusZh: `Arch_Reviewer：${line1Zh} · ${line2Zh}。`,
  };
}

export function drawStrokePickerMoment(
  ctx: CanvasRenderingContext2D,
  s: SetPieceScene,
  strokeStyle: StrokeStyleName,
  compact: boolean,
  palette: DepthPalette,
  helpers: DepthDrawHelpers,
  localBlocked: Rect[],
  hardBlockedLocal: Rect[],
  onSpriteReady: () => void,
  drawCard = true,
): { rect: Rect; captionEn: string; captionZh: string } {
  const info = resolveStrokePickerMoment(s, strokeStyle, helpers.formatCompactNumber);
  const trioImg = getLibrarySprite('pencil-trio.webp', onSpriteReady);
  void trioImg;

  ctx.save();
  const topSeries = buildTopSeriesPolylines(s.points, 3);
  const accent = palette.accentPurple;
  ctx.strokeStyle = accent;
  ctx.fillStyle = accent;
  const dashPattern =
    strokeStyle === 'dashed' ? [7, 5] : strokeStyle === 'dotted' ? [2.2, 4.2] : [];

  for (const poly of topSeries) {
    ctx.save();
    ctx.strokeStyle = accent;
    ctx.lineWidth = 2.15;
    ctx.setLineDash(dashPattern);
    ctx.beginPath();
    poly.forEach((pt, idx) => {
      const px = pt.x - s.left;
      const py = pt.y - s.top;
      if (idx === 0) ctx.moveTo(px, py);
      else ctx.lineTo(px, py);
    });
    ctx.stroke();
    ctx.restore();

    const tail = poly.at(-1)!;
    const prev = poly.at(-2)!;
    const tx = tail.x - s.left;
    const ty = tail.y - s.top;
    const angle = Math.atan2(ty - (prev.y - s.top), tx - (prev.x - s.left));
    ctx.save();
    ctx.translate(tx, ty);
    ctx.rotate(angle);
    ctx.lineWidth = 2.2;
    ctx.beginPath();
    if (strokeStyle === 'dashed') {
      ctx.moveTo(3, 0);
      ctx.lineTo(-10, -5.8);
      ctx.lineTo(-10, 5.8);
      ctx.closePath();
      ctx.fill();
    } else if (strokeStyle === 'dotted') {
      ctx.arc(0, 0, 5.5, 0, Math.PI * 2);
      ctx.fill();
    } else {
      ctx.moveTo(0, -7);
      ctx.lineTo(0, 7);
      ctx.stroke();
    }
    ctx.restore();
  }

  // On-point expression: seat pencil-trio directly on the #1 series endpoint / peak
  const strokeAnchor = topSeries[0]?.at(-1) ?? s.highest;
  const trioOnPt = clampOnPlotBox(
    strokeAnchor.x - s.left - 12,
    strokeAnchor.y - s.top - 14,
    30,
    30,
    s.width,
    s.height,
  );
  drawPropBadgePlate(ctx, trioOnPt.x, trioOnPt.y, 30, 30, accent, palette.blueprint);
  lastDepthPropCoords['stroke-trio-online'] = {
    x: trioOnPt.x,
    y: trioOnPt.y,
    w: 30,
    h: 30,
  };
  localBlocked.push(trioOnPt.rect);
  hardBlockedLocal.push(trioOnPt.rect);

  if (!drawCard) {
    ctx.restore();
    return {
      rect: trioOnPt.rect,
      captionEn: `${info.line1En} · ${info.line2En}`,
      captionZh: `${info.line1Zh} · ${info.line2Zh}`,
    };
  }

  const line1 = t(info.line1En, info.line1Zh);
  const line2 = t(info.line2En, info.line2Zh);
  const fontHdr = compact
    ? '700 11px Excalifont, Virgil, sans-serif'
    : '700 12.5px Excalifont, Virgil, sans-serif';
  const fontBody = compact
    ? '600 10.5px Excalifont, Virgil, sans-serif'
    : '600 11.5px Excalifont, Virgil, sans-serif';
  const boxW = compact ? Math.min(s.width - 12, 266) : Math.min(s.width - 24, 384);
  ctx.font = fontHdr;
  const hdrLines = wrapCanvasLine(ctx, line1, boxW - 50);
  ctx.font = fontBody;
  const bodyLines = wrapCanvasLine(ctx, line2, boxW - 50);
  const boxH = Math.max(54, (hdrLines.length + bodyLines.length) * 14.5 + 26);

  const slot = findCleanPlotSlot(
    s.width,
    s.height,
    boxW,
    boxH,
    s.widest.x - s.left,
    s.widest.y - s.top,
    localBlocked,
    hardBlockedLocal,
    helpers.rectOverlaps,
  );
  const bg = palette.blueprint ? 'rgba(22, 26, 46, 0.96)' : 'rgba(248, 246, 255, 0.97)';
  ctx.strokeStyle = accent;
  helpers.drawRoughRect(ctx, slot.x, slot.y, boxW, boxH, 2267, bg, 1.8);

  const spX = Math.round(slot.x + 6);
  const spY = Math.round(slot.y + (boxH - 32) * 0.5);
  drawPropBadgePlate(ctx, spX, spY, 32, 32, accent, palette.blueprint);
  lastDepthPropCoords['stroke-trio'] = { x: spX, y: spY, w: 32, h: 32 };

  let curY = slot.y + 6;
  ctx.textAlign = 'left';
  ctx.textBaseline = 'top';
  ctx.font = fontHdr;
  ctx.fillStyle = accent;
  for (const ln of hdrLines) {
    ctx.fillText(ln, slot.x + 44, curY);
    curY += 14.5;
  }
  ctx.font = fontBody;
  ctx.fillStyle = palette.ink;
  for (const ln of bodyLines) {
    ctx.fillText(ln, slot.x + 44, curY);
    curY += 14.5;
  }

  // Mini Excalidraw stroke-style swatches (───  - - -  · · ·)
  const samples: { id: StrokeStyleName; dash: number[] }[] = [
    { id: 'solid', dash: [] },
    { id: 'dashed', dash: [6, 4] },
    { id: 'dotted', dash: [2, 3.5] },
  ];
  let sx = slot.x + 44;
  const sy = curY + 8;
  for (const smp of samples) {
    const active = smp.id === strokeStyle;
    ctx.save();
    ctx.strokeStyle = active ? accent : palette.mutedInk;
    ctx.lineWidth = active ? 2.2 : 1.4;
    ctx.setLineDash(smp.dash);
    ctx.beginPath();
    ctx.moveTo(sx, sy);
    ctx.lineTo(sx + 34, sy);
    ctx.stroke();
    ctx.restore();
    sx += 44;
  }

  const rect: Rect = { left: slot.x, top: slot.y, right: slot.x + boxW, bottom: slot.y + boxH };
  localBlocked.push(rect);
  hardBlockedLocal.push(rect);
  ctx.restore();
  return {
    rect,
    captionEn: `${info.line1En} · ${info.line2En}`,
    captionZh: `${info.line1Zh} · ${info.line2Zh}`,
  };
}

// ----------------------------------------------------------------------------
// Moment N3: Hamburger Menu "Canvas background" Swatches
// ----------------------------------------------------------------------------
function medianOfSorted(arr: number[]): number | undefined {
  if (arr.length === 0) return undefined;
  return arr.length % 2 === 1
    ? arr[(arr.length - 1) / 2]
    : (arr[arr.length / 2 - 1]! + arr[arr.length / 2]!) / 2;
}

export function resolveCanvasSwatchMoment(
  s: SetPieceScene,
  swatchIndex: number,
  fmtNum: (v: number | undefined) => string,
) {
  const sw = CANVAS_SWATCHES[swatchIndex % CANVAS_SWATCHES.length]!;
  const ys = s.points
    .map((p) => p.rawY)
    .filter((v): v is number => v !== undefined && Number.isFinite(v))
    .sort((a, b) => a - b);
  const xs = s.points
    .map((p) => p.rawX)
    .filter((v): v is number => v !== undefined && Number.isFinite(v))
    .sort((a, b) => a - b);
  const medY = fmtNum(medianOfSorted(ys)) || '0';
  const medX = fmtNum(medianOfSorted(xs)) || '0';
  const nPts = s.points.length;
  const line1En = `☰ Canvas background [${sw.hex}] · ${nPts} runs`;
  const line1Zh = `☰ 画布背景色板［${sw.hex}］· ${nPts} 条运行`;
  const line2En = `Med Y ${medY} · Med X ${medX}`;
  const line2Zh = `中位 Y ${medY} · 中位 X ${medX}`;
  return {
    swatch: sw,
    nPts,
    medY,
    medX,
    line1En,
    line1Zh,
    line2En,
    line2Zh,
    statusEn: `GPU_Planner: ${line1En} · ${line2En}.`,
    statusZh: `GPU_Planner：${line1Zh} · ${line2Zh}。`,
  };
}

export function drawCanvasSwatchMoment(
  ctx: CanvasRenderingContext2D,
  s: SetPieceScene,
  swatchIndex: number,
  compact: boolean,
  palette: DepthPalette,
  helpers: DepthDrawHelpers,
  localBlocked: Rect[],
  hardBlockedLocal: Rect[],
  onSpriteReady: () => void,
  drawCard = true,
): { rect: Rect; captionEn: string; captionZh: string } {
  const info = resolveCanvasSwatchMoment(s, swatchIndex, helpers.formatCompactNumber);
  const menuImg = getLibrarySprite('menu-hamburger.webp', onSpriteReady);
  void menuImg;

  ctx.save();
  ctx.fillStyle = palette.blueprint ? info.swatch.darkTint : info.swatch.lightTint;
  ctx.fillRect(2, 2, Math.max(0, s.width - 4), Math.max(0, s.height - 4));

  const tealInk = palette.accentTeal;
  // On-line expression: rough paper swatch ribbon + hachure strokes draped directly along the Pareto frontier
  const frontSorted = [...(s.frontier.length >= 2 ? s.frontier : s.points.slice(0, 4))].sort(
    (a, b) => a.x - b.x,
  );
  if (frontSorted.length >= 2) {
    ctx.save();
    ctx.beginPath();
    const firstFx = frontSorted[0]!.x - s.left;
    const lastFx = frontSorted.at(-1)!.x - s.left;
    const baseFy = Math.min(s.height - 8, Math.max(...frontSorted.map((p) => p.y - s.top)) + 26);
    ctx.moveTo(firstFx, baseFy);
    for (const fp of frontSorted) {
      ctx.lineTo(fp.x - s.left, fp.y - s.top);
    }
    ctx.lineTo(lastFx, baseFy);
    ctx.closePath();
    ctx.fillStyle = palette.blueprint ? 'rgba(56, 217, 169, 0.14)' : `${info.swatch.hex}cc`;
    ctx.fill();
    ctx.strokeStyle = tealInk;
    ctx.setLineDash([5, 4]);
    ctx.lineWidth = 1.6;
    ctx.stroke();
    ctx.restore();
  }
  const swatchOnKnee = clampOnPlotBox(
    s.knee.x - s.left,
    s.knee.y - s.top - 14,
    28,
    28,
    s.width,
    s.height,
  );
  drawPropBadgePlate(ctx, swatchOnKnee.x, swatchOnKnee.y, 28, 28, tealInk, palette.blueprint);
  lastDepthPropCoords['swatch-menu-online'] = {
    x: swatchOnKnee.x,
    y: swatchOnKnee.y,
    w: 28,
    h: 28,
  };
  localBlocked.push(swatchOnKnee.rect);
  hardBlockedLocal.push(swatchOnKnee.rect);

  if (!drawCard) {
    ctx.restore();
    return {
      rect: swatchOnKnee.rect,
      captionEn: `${info.line1En} · ${info.line2En}`,
      captionZh: `${info.line1Zh} · ${info.line2Zh}`,
    };
  }

  const line1 = t(info.line1En, info.line1Zh);
  const line2 = t(info.line2En, info.line2Zh);
  const fontHdr = compact
    ? '700 11px Excalifont, Virgil, sans-serif'
    : '700 12.5px Excalifont, Virgil, sans-serif';
  const fontBody = compact
    ? '600 10.5px Excalifont, Virgil, sans-serif'
    : '600 11.5px Excalifont, Virgil, sans-serif';
  const boxW = compact ? Math.min(s.width - 12, 266) : Math.min(s.width - 24, 384);
  ctx.font = fontHdr;
  const hdrLines = wrapCanvasLine(ctx, line1, boxW - 48);
  ctx.font = fontBody;
  const bodyLines = wrapCanvasLine(ctx, line2, boxW - 48);
  const boxH = Math.max(56, (hdrLines.length + bodyLines.length) * 14.5 + 28);

  const slot = findCleanPlotSlot(
    s.width,
    s.height,
    boxW,
    boxH,
    24,
    24,
    localBlocked,
    hardBlockedLocal,
    helpers.rectOverlaps,
  );
  const bg = palette.blueprint ? 'rgba(18, 30, 44, 0.96)' : 'rgba(255, 255, 255, 0.97)';
  ctx.strokeStyle = tealInk;
  helpers.drawRoughRect(ctx, slot.x, slot.y, boxW, boxH, 2311, bg, 1.8);

  const spX = Math.round(slot.x + 6);
  const spY = Math.round(slot.y + (boxH - 30) * 0.5);
  drawPropBadgePlate(ctx, spX, spY, 30, 30, tealInk, palette.blueprint);
  lastDepthPropCoords['hamburger-swatch'] = { x: spX, y: spY, w: 30, h: 30 };

  let curY = slot.y + 6;
  ctx.textAlign = 'left';
  ctx.textBaseline = 'top';
  ctx.font = fontHdr;
  ctx.fillStyle = tealInk;
  for (const ln of hdrLines) {
    ctx.fillText(ln, slot.x + 42, curY);
    curY += 14.5;
  }
  ctx.font = fontBody;
  ctx.fillStyle = palette.ink;
  for (const ln of bodyLines) {
    ctx.fillText(ln, slot.x + 42, curY);
    curY += 14.5;
  }

  let swX = slot.x + 42;
  const swY = curY + 2;
  CANVAS_SWATCHES.forEach((sw, idx) => {
    const active = idx === swatchIndex % CANVAS_SWATCHES.length;
    ctx.fillStyle = sw.hex;
    ctx.strokeStyle = active ? tealInk : '#868e96';
    ctx.lineWidth = active ? 2 : 1;
    ctx.beginPath();
    ctx.roundRect(swX, swY, 16, 14, 3);
    ctx.fill();
    ctx.stroke();
    swX += 21;
  });

  const rect: Rect = { left: slot.x, top: slot.y, right: slot.x + boxW, bottom: slot.y + boxH };
  localBlocked.push(rect);
  hardBlockedLocal.push(rect);
  ctx.restore();
  return {
    rect,
    captionEn: `${info.line1En} · ${info.line2En}`,
    captionZh: `${info.line1Zh} · ${info.line2Zh}`,
  };
}

// ----------------------------------------------------------------------------
// Moment N4: Export-to-SVG / "Embed scene (.excalidraw.png)" Joke Card
// ----------------------------------------------------------------------------
export function resolveEmbedSceneMoment(
  s: SetPieceScene,
  fmtNum: (v: number | undefined) => string,
) {
  const xs = s.points
    .map((p) => p.rawX)
    .filter((v): v is number => v !== undefined && Number.isFinite(v));
  const maxXVal = xs.length > 0 ? Math.max(...xs) : s.widest.rawX;
  const topY = fmtNum(s.highest.rawY) || '0';
  const maxX = fmtNum(maxXVal) || '0';
  const nPts = s.points.length;
  const nFront = s.frontier.length;
  const line1En = `🖼 Embed scene (.excalidraw.png) · ${nPts} pts (${nFront} frontier)`;
  const line1Zh = `🖼 嵌入场景（.excalidraw.png）· ${nPts} 点（前沿 ${nFront} 点）`;
  const line2En = `☑ JSON in PNG · Top Y ${topY} · Max X ${maxX}`;
  const line2Zh = `☑ PNG 暗藏 JSON · 最高 Y ${topY} · 最宽 X ${maxX}`;
  return {
    nPts,
    nFront,
    topY,
    maxX,
    line1En,
    line1Zh,
    line2En,
    line2Zh,
    statusEn: `Stick figure: ${line1En} · ${line2En}.`,
    statusZh: `火柴人：${line1Zh} · ${line2Zh}。`,
  };
}

export function drawEmbedSceneMoment(
  ctx: CanvasRenderingContext2D,
  s: SetPieceScene,
  compact: boolean,
  palette: DepthPalette,
  helpers: DepthDrawHelpers,
  localBlocked: Rect[],
  hardBlockedLocal: Rect[],
  onSpriteReady: () => void,
  drawCard = true,
): { rect: Rect; captionEn: string; captionZh: string } {
  const info = resolveEmbedSceneMoment(s, helpers.formatCompactNumber);
  const expImg = getLibrarySprite('export-png-scene.webp', onSpriteReady);
  void expImg;

  ctx.save();
  const col = palette.accentAmber;
  // Export crop corner ticks inside plot
  ctx.strokeStyle = col;
  ctx.lineWidth = 1.6;
  const m = 8;
  const tick = 12;
  ctx.beginPath();
  ctx.moveTo(m, m + tick);
  ctx.lineTo(m, m);
  ctx.lineTo(m + tick, m);
  ctx.moveTo(s.width - m - tick, m);
  ctx.lineTo(s.width - m, m);
  ctx.lineTo(s.width - m, m + tick);
  ctx.moveTo(m, s.height - m - tick);
  ctx.lineTo(m, s.height - m);
  ctx.lineTo(m + tick, s.height - m);
  ctx.moveTo(s.width - m - tick, s.height - m);
  ctx.lineTo(s.width - m, s.height - m);
  ctx.lineTo(s.width - m, s.height - m - tick);
  ctx.stroke();

  // On-point expression: Excalidraw #6965db selection frame + resize handles wrapping the Pareto frontier
  const frontPts = s.frontier.length >= 2 ? s.frontier : [s.highest, s.knee, s.widest];
  const fMinX = Math.max(8, Math.min(...frontPts.map((p) => p.x - s.left)) - 10);
  const fMaxX = Math.min(s.width - 8, Math.max(...frontPts.map((p) => p.x - s.left)) + 10);
  const fMinY = Math.max(8, Math.min(...frontPts.map((p) => p.y - s.top)) - 10);
  const fMaxY = Math.min(s.height - 8, Math.max(...frontPts.map((p) => p.y - s.top)) + 10);
  ctx.save();
  ctx.strokeStyle = palette.accentPurple;
  ctx.setLineDash([5, 3.5]);
  ctx.lineWidth = 1.5;
  ctx.strokeRect(fMinX, fMinY, Math.max(16, fMaxX - fMinX), Math.max(16, fMaxY - fMinY));
  ctx.setLineDash([]);
  for (const [hx, hy] of [
    [fMinX, fMinY],
    [fMaxX, fMinY],
    [fMinX, fMaxY],
    [fMaxX, fMaxY],
  ]) {
    ctx.fillStyle = palette.blueprint ? '#18181f' : '#ffffff';
    ctx.fillRect(hx - 3.5, hy - 3.5, 7, 7);
    ctx.strokeRect(hx - 3.5, hy - 3.5, 7, 7);
  }
  ctx.restore();

  const embedOnPeak = clampOnPlotBox(
    s.highest.x - s.left + 12,
    s.highest.y - s.top + 12,
    30,
    30,
    s.width,
    s.height,
  );
  drawPropBadgePlate(ctx, embedOnPeak.x, embedOnPeak.y, 30, 30, col, palette.blueprint);
  lastDepthPropCoords['embed-scene-online'] = {
    x: embedOnPeak.x,
    y: embedOnPeak.y,
    w: 30,
    h: 30,
  };
  localBlocked.push(embedOnPeak.rect);
  hardBlockedLocal.push(embedOnPeak.rect);

  if (!drawCard) {
    ctx.restore();
    return {
      rect: embedOnPeak.rect,
      captionEn: `${info.line1En} · ${info.line2En}`,
      captionZh: `${info.line1Zh} · ${info.line2Zh}`,
    };
  }

  const line1 = t(info.line1En, info.line1Zh);
  const line2 = t(info.line2En, info.line2Zh);
  const fontHdr = compact
    ? '700 11px Excalifont, Virgil, sans-serif'
    : '700 12.5px Excalifont, Virgil, sans-serif';
  const fontBody = compact
    ? '600 10.5px Excalifont, Virgil, sans-serif'
    : '600 11.5px Excalifont, Virgil, sans-serif';
  const boxW = compact ? Math.min(s.width - 12, 266) : Math.min(s.width - 24, 388);
  ctx.font = fontHdr;
  const hdrLines = wrapCanvasLine(ctx, line1, boxW - 50);
  ctx.font = fontBody;
  const bodyLines = wrapCanvasLine(ctx, line2, boxW - 50);
  const boxH = Math.max(52, (hdrLines.length + bodyLines.length) * 14.5 + 14);

  const slot = findCleanPlotSlot(
    s.width,
    s.height,
    boxW,
    boxH,
    s.highest.x - s.left,
    s.highest.y - s.top,
    localBlocked,
    hardBlockedLocal,
    helpers.rectOverlaps,
  );
  const bg = palette.blueprint ? 'rgba(34, 28, 18, 0.96)' : 'rgba(255, 249, 219, 0.97)';
  ctx.strokeStyle = col;
  helpers.drawRoughRect(ctx, slot.x, slot.y, boxW, boxH, 2381, bg, 1.8);

  const spX = Math.round(slot.x + 6);
  const spY = Math.round(slot.y + (boxH - 32) * 0.5);
  drawPropBadgePlate(ctx, spX, spY, 32, 32, col, palette.blueprint);
  lastDepthPropCoords['export-scene-icon'] = { x: spX, y: spY, w: 32, h: 32 };

  let curY = slot.y + 6;
  ctx.textAlign = 'left';
  ctx.textBaseline = 'top';
  ctx.font = fontHdr;
  ctx.fillStyle = col;
  for (const ln of hdrLines) {
    ctx.fillText(ln, slot.x + 44, curY);
    curY += 14.5;
  }
  ctx.font = fontBody;
  ctx.fillStyle = palette.ink;
  for (const ln of bodyLines) {
    ctx.fillText(ln, slot.x + 44, curY);
    curY += 14.5;
  }

  const rect: Rect = { left: slot.x, top: slot.y, right: slot.x + boxW, bottom: slot.y + boxH };
  localBlocked.push(rect);
  hardBlockedLocal.push(rect);
  ctx.restore();
  return {
    rect,
    captionEn: `${info.line1En} · ${info.line2En}`,
    captionZh: `${info.line1Zh} · ${info.line2Zh}`,
  };
}

// ----------------------------------------------------------------------------
// Moment N5: Collaboration "Live" Room Link (#room=...)
// ----------------------------------------------------------------------------
export function resolveLiveRoomMoment(s: SetPieceScene, fmtNum: (v: number | undefined) => string) {
  const byY = [...s.points]
    .filter((p) => p.rawY !== undefined && Number.isFinite(p.rawY))
    .sort((a, b) => (b.rawY ?? 0) - (a.rawY ?? 0));
  const top1 = byY[0] ?? s.highest;
  const top2 =
    byY.find((p) => shortHardware(p.name || p.hwKey) !== shortHardware(top1.name || top1.hwKey)) ??
    byY[1] ??
    s.knee;
  const y1 = fmtNum(top1.rawY) || '0';
  const y2 = fmtNum(top2.rawY) || '0';
  const nPts = s.points.length;
  const roomTag = `${shortHardware(top1.name || top1.hwKey)
    .replaceAll(/[^a-zA-Z0-9]/g, '')
    .toLowerCase()
    .slice(0, 6)}${nPts}`;
  const line1En = `● Live #room=${roomTag} · 2 peers on ${nPts} pts`;
  const line1Zh = `● 实时协作 #room=${roomTag} · 2 位协作者共看 ${nPts} 点`;
  const line2En = `#1 Y ${y1} vs #2 Y ${y2}`;
  const line2Zh = `榜首 Y ${y1} 对比次席 Y ${y2}`;
  return {
    top1,
    top2,
    roomTag,
    nPts,
    y1,
    y2,
    line1En,
    line1Zh,
    line2En,
    line2Zh,
    statusEn: `Arch_Reviewer: ${line1En} · ${line2En}.`,
    statusZh: `Arch_Reviewer：${line1Zh} · ${line2Zh}。`,
  };
}

export function drawLiveRoomMoment(
  ctx: CanvasRenderingContext2D,
  s: SetPieceScene,
  compact: boolean,
  palette: DepthPalette,
  helpers: DepthDrawHelpers,
  localBlocked: Rect[],
  hardBlockedLocal: Rect[],
  onSpriteReady: () => void,
  drawCard = true,
): { rect: Rect; captionEn: string; captionZh: string } {
  const info = resolveLiveRoomMoment(s, helpers.formatCompactNumber);
  const cansImg = getLibrarySprite('collab-tin-cans.webp', onSpriteReady);
  void cansImg;

  ctx.save();
  const liveGreen = palette.blueprint ? '#69db7c' : '#2b8a3e';
  const x1 = info.top1.x - s.left;
  const y1 = info.top1.y - s.top;
  const x2 = info.top2.x - s.left;
  const y2 = info.top2.y - s.top;
  // On-point expression: taut vibrating catenary tin-can string + tin cans seated on peer #1 and peer #2 leading points
  ctx.strokeStyle = liveGreen;
  ctx.lineWidth = 2;
  const sagY = Math.min(s.height - 10, (y1 + y2) * 0.5 + 18);
  ctx.beginPath();
  ctx.moveTo(x1, y1);
  ctx.quadraticCurveTo((x1 + x2) * 0.5, sagY, x2, y2);
  ctx.stroke();
  ctx.setLineDash([4, 3]);
  helpers.drawRoughLine(ctx, x1, y1, x2, y2, 2417, 1.45);
  ctx.setLineDash([]);

  const can1 = clampOnPlotBox(x1, y1, 28, 28, s.width, s.height);
  const sep = Math.hypot(x2 - x1, y2 - y1);
  const can2 = clampOnPlotBox(
    sep < 34 ? x2 + 32 : x2,
    sep < 34 ? y2 + 22 : y2,
    28,
    28,
    s.width,
    s.height,
  );
  drawPropBadgePlate(ctx, can1.x, can1.y, 28, 28, liveGreen, palette.blueprint);
  drawPropBadgePlate(ctx, can2.x, can2.y, 28, 28, liveGreen, palette.blueprint);
  lastDepthPropCoords['live-cans-peer1'] = { x: can1.x, y: can1.y, w: 28, h: 28 };
  lastDepthPropCoords['live-cans-peer2'] = { x: can2.x, y: can2.y, w: 28, h: 28 };
  localBlocked.push(can1.rect, can2.rect);
  hardBlockedLocal.push(can1.rect, can2.rect);

  if (!drawCard) {
    ctx.restore();
    return {
      rect: can1.rect,
      captionEn: `${info.line1En} · ${info.line2En}`,
      captionZh: `${info.line1Zh} · ${info.line2Zh}`,
    };
  }

  const line1 = t(info.line1En, info.line1Zh);
  const line2 = t(info.line2En, info.line2Zh);
  const fontHdr = compact
    ? '700 11px Excalifont, Virgil, sans-serif'
    : '700 12.5px Excalifont, Virgil, sans-serif';
  const fontBody = compact
    ? '600 10.5px Excalifont, Virgil, sans-serif'
    : '600 11.5px Excalifont, Virgil, sans-serif';
  const boxW = compact ? Math.min(s.width - 12, 266) : Math.min(s.width - 24, 386);
  ctx.font = fontHdr;
  const hdrLines = wrapCanvasLine(ctx, line1, boxW - 50);
  ctx.font = fontBody;
  const bodyLines = wrapCanvasLine(ctx, line2, boxW - 50);
  const boxH = Math.max(52, (hdrLines.length + bodyLines.length) * 14.5 + 14);

  const slot = findCleanPlotSlot(
    s.width,
    s.height,
    boxW,
    boxH,
    (x1 + x2) * 0.5,
    (y1 + y2) * 0.5,
    localBlocked,
    hardBlockedLocal,
    helpers.rectOverlaps,
  );
  const bg = palette.blueprint ? 'rgba(16, 36, 26, 0.96)' : 'rgba(235, 251, 238, 0.97)';
  ctx.strokeStyle = liveGreen;
  helpers.drawRoughRect(ctx, slot.x, slot.y, boxW, boxH, 2441, bg, 1.8);

  const spX = Math.round(slot.x + 6);
  const spY = Math.round(slot.y + (boxH - 32) * 0.5);
  drawPropBadgePlate(ctx, spX, spY, 32, 32, liveGreen, palette.blueprint);
  lastDepthPropCoords['live-collab-cans'] = { x: spX, y: spY, w: 32, h: 32 };

  let curY = slot.y + 6;
  ctx.textAlign = 'left';
  ctx.textBaseline = 'top';
  ctx.font = fontHdr;
  ctx.fillStyle = liveGreen;
  for (const ln of hdrLines) {
    ctx.fillText(ln, slot.x + 44, curY);
    curY += 14.5;
  }
  ctx.font = fontBody;
  ctx.fillStyle = palette.ink;
  for (const ln of bodyLines) {
    ctx.fillText(ln, slot.x + 44, curY);
    curY += 14.5;
  }

  const rect: Rect = { left: slot.x, top: slot.y, right: slot.x + boxW, bottom: slot.y + boxH };
  localBlocked.push(rect);
  hardBlockedLocal.push(rect);
  ctx.restore();
  return {
    rect,
    captionEn: `${info.line1En} · ${info.line2En}`,
    captionZh: `${info.line1Zh} · ${info.line2Zh}`,
  };
}

// ----------------------------------------------------------------------------
// Moment N6: Library Browser Sidebar + Obsidian / tldraw-vs-Excalidraw Vault Note
// ----------------------------------------------------------------------------
export function resolveObsidianLibMoment(
  s: SetPieceScene,
  fmtNum: (v: number | undefined) => string,
) {
  const hwFamilies = new Set<string>();
  for (const p of s.points) {
    hwFamilies.add(shortHardware(p.name || p.hwKey));
  }
  const ys = s.points
    .map((p) => p.rawY)
    .filter((v): v is number => v !== undefined && Number.isFinite(v))
    .sort((a, b) => a - b);
  const topY = fmtNum(s.highest.rawY) || '0';
  const floorY = fmtNum(ys[0]) || '0';
  const nHw = Math.max(1, hwFamilies.size);
  const nPts = s.points.length;
  const line1En = `📚 Library + [[Obsidian]] · ${nHw} HW shelves (${nPts} pts)`;
  const line1Zh = `📚 素材库 + [[Obsidian]] 笔记库 · ${nHw} 组硬件架（${nPts} 点）`;
  const line2En = `Rough > sterile boxes · Top Y ${topY} · Floor Y ${floorY}`;
  const line2Zh = `手绘胜过死板方框 · 峰值 Y ${topY} · 谷值 Y ${floorY}`;
  return {
    nHw,
    nPts,
    topY,
    floorY,
    line1En,
    line1Zh,
    line2En,
    line2Zh,
    statusEn: `Mood robot: ${line1En} · ${line2En}.`,
    statusZh: `情绪机器人：${line1Zh} · ${line2Zh}。`,
  };
}

export function drawObsidianLibMoment(
  ctx: CanvasRenderingContext2D,
  s: SetPieceScene,
  compact: boolean,
  palette: DepthPalette,
  helpers: DepthDrawHelpers,
  localBlocked: Rect[],
  hardBlockedLocal: Rect[],
  onSpriteReady: () => void,
  drawCard = true,
): { rect: Rect; captionEn: string; captionZh: string } {
  const info = resolveObsidianLibMoment(s, helpers.formatCompactNumber);
  const libImg = getLibrarySprite('library-binder.webp', onSpriteReady);
  const obsImg = getLibrarySprite('obsidian-gem.webp', onSpriteReady);
  void libImg;
  void obsImg;

  ctx.save();
  const purple = palette.accentPurple;
  // On-point expression: Obsidian gem seated directly on the Pareto knee + library binder on #1/widest point linked by [[wiki-link]] arc
  const kx = s.knee.x - s.left;
  const ky = s.knee.y - s.top;
  const peerPt =
    Math.hypot(s.highest.x - s.knee.x, s.highest.y - s.knee.y) > 36 ? s.highest : s.widest;
  const lx = peerPt.x - s.left;
  const ly = peerPt.y - s.top;
  ctx.strokeStyle = purple;
  ctx.setLineDash([4, 3]);
  helpers.drawRoughLine(ctx, kx, ky, lx, ly, 2491, 1.7);
  ctx.setLineDash([]);
  const gemKnee = clampOnPlotBox(kx, ky, 30, 30, s.width, s.height);
  const binderPeer = clampOnPlotBox(
    Math.hypot(lx - kx, ly - ky) < 34 ? lx + 34 : lx,
    Math.hypot(lx - kx, ly - ky) < 34 ? ly + 22 : ly,
    28,
    28,
    s.width,
    s.height,
  );
  drawPropBadgePlate(ctx, gemKnee.x, gemKnee.y, 30, 30, purple, palette.blueprint);
  drawPropBadgePlate(ctx, binderPeer.x, binderPeer.y, 28, 28, purple, palette.blueprint);
  lastDepthPropCoords['obsidian-gem-knee'] = { x: gemKnee.x, y: gemKnee.y, w: 30, h: 30 };
  lastDepthPropCoords['library-binder-leader'] = {
    x: binderPeer.x,
    y: binderPeer.y,
    w: 28,
    h: 28,
  };
  localBlocked.push(gemKnee.rect, binderPeer.rect);
  hardBlockedLocal.push(gemKnee.rect, binderPeer.rect);

  if (!drawCard) {
    ctx.restore();
    return {
      rect: gemKnee.rect,
      captionEn: `${info.line1En} · ${info.line2En}`,
      captionZh: `${info.line1Zh} · ${info.line2Zh}`,
    };
  }

  const line1 = t(info.line1En, info.line1Zh);
  const line2 = t(info.line2En, info.line2Zh);
  const fontHdr = compact
    ? '700 10.5px Excalifont, Virgil, sans-serif'
    : '700 12px Excalifont, Virgil, sans-serif';
  const fontBody = compact
    ? '600 10px Excalifont, Virgil, sans-serif'
    : '600 11.5px Excalifont, Virgil, sans-serif';
  const boxW = compact ? Math.min(s.width - 12, 272) : Math.min(s.width - 24, 404);
  const textAvailW = boxW - 84;
  ctx.font = fontHdr;
  const hdrLines = wrapCanvasLine(ctx, line1, textAvailW);
  ctx.font = fontBody;
  const bodyLines = wrapCanvasLine(ctx, line2, textAvailW);
  const boxH = Math.max(52, (hdrLines.length + bodyLines.length) * 14.5 + 14);

  const slot = findCleanPlotSlot(
    s.width,
    s.height,
    boxW,
    boxH,
    s.width - boxW - 12,
    18,
    localBlocked,
    hardBlockedLocal,
    helpers.rectOverlaps,
  );
  const bg = palette.blueprint ? 'rgba(26, 20, 44, 0.96)' : 'rgba(248, 240, 252, 0.97)';
  ctx.strokeStyle = purple;
  helpers.drawRoughRect(ctx, slot.x, slot.y, boxW, boxH, 2503, bg, 1.8);

  const sp1X = Math.round(slot.x + 6);
  const spY = Math.round(slot.y + (boxH - 30) * 0.5);
  const sp2X = Math.round(slot.x + boxW - 36);
  drawPropBadgePlate(ctx, sp1X, spY, 30, 30, purple, palette.blueprint);
  drawPropBadgePlate(ctx, sp2X, spY, 30, 30, purple, palette.blueprint);
  lastDepthPropCoords['library-sidebar-binder'] = { x: sp1X, y: spY, w: 30, h: 30 };
  lastDepthPropCoords['obsidian-vault-gem'] = { x: sp2X, y: spY, w: 30, h: 30 };

  let curY = slot.y + 6;
  ctx.textAlign = 'left';
  ctx.textBaseline = 'top';
  ctx.font = fontHdr;
  ctx.fillStyle = purple;
  for (const ln of hdrLines) {
    ctx.fillText(ln, slot.x + 42, curY);
    curY += 14.5;
  }
  ctx.font = fontBody;
  ctx.fillStyle = palette.ink;
  for (const ln of bodyLines) {
    ctx.fillText(ln, slot.x + 42, curY);
    curY += 14.5;
  }

  const rect: Rect = { left: slot.x, top: slot.y, right: slot.x + boxW, bottom: slot.y + boxH };
  localBlocked.push(rect);
  hardBlockedLocal.push(rect);
  ctx.restore();
  return {
    rect,
    captionEn: `${info.line1En} · ${info.line2En}`,
    captionZh: `${info.line1Zh} · ${info.line2Zh}`,
  };
}

// ----------------------------------------------------------------------------
// Moment N7: Classic "Boxes and Arrows" System Sketch (User -> Queue -> GPU -> KV DB)
// ----------------------------------------------------------------------------
export function resolveBoxesArrowsMoment(
  s: SetPieceScene,
  pinPt: RichPoint | undefined,
  fmtNum: (v: number | undefined) => string,
) {
  const focus = pinPt ?? s.knee;
  const focusY = fmtNum(focus.rawY) || '0';
  const focusX = fmtNum(focus.rawX) || '0';
  const nPts = s.points.length;
  const hw = shortHardware(focus.name || focus.hwKey);
  const line1En = `▭→▭ Boxes & arrows (Queue → ${hw} → KV DB) · ${nPts} pts`;
  const line1Zh = `▭→▭ 方框与箭头（队列 → ${hw} → KV 库）· ${nPts} 点`;
  const line2En = `Focus Y ${focusY} · X ${focusX}`;
  const line2Zh = `焦点 Y ${focusY} · 横轴 ${focusX}`;
  return {
    focus,
    nPts,
    focusY,
    focusX,
    hw,
    line1En,
    line1Zh,
    line2En,
    line2Zh,
    statusEn: `GPU_Planner: ${line1En} · ${line2En}.`,
    statusZh: `GPU_Planner：${line1Zh} · ${line2Zh}。`,
  };
}

export function drawBoxesArrowsMoment(
  ctx: CanvasRenderingContext2D,
  s: SetPieceScene,
  pinPt: RichPoint | undefined,
  compact: boolean,
  palette: DepthPalette,
  helpers: DepthDrawHelpers,
  localBlocked: Rect[],
  hardBlockedLocal: Rect[],
  onSpriteReady: () => void,
  drawCard = true,
): { rect: Rect; captionEn: string; captionZh: string } {
  const info = resolveBoxesArrowsMoment(s, pinPt, helpers.formatCompactNumber);
  const qImg = getLibrarySprite('queue-bucket.webp', onSpriteReady);
  const gpuImg = getLibrarySprite('hardware-chip.webp', onSpriteReady);
  const dbImg = getLibrarySprite('db-cylinder-blue.webp', onSpriteReady);
  void qImg;
  void gpuImg;
  void dbImg;

  ctx.save();
  const blueInk = palette.blueprint ? '#74c0fc' : '#1864ab';
  const fx = info.focus.x - s.left;
  const fy = info.focus.y - s.top;

  // On-point expression: Queue bucket, GPU chip, and KV DB cylinder seated on the 3 focused points with rough arrows strung between them
  const byXAsc = [...s.points].sort((a, b) => a.x - b.x);
  const ingressPt =
    byXAsc.find((p) => Math.hypot(p.x - info.focus.x, p.y - info.focus.y) > 34) ??
    byXAsc[0] ??
    s.frontier[0] ??
    info.focus;
  const peakCandidate =
    Math.hypot(s.highest.x - info.focus.x, s.highest.y - info.focus.y) > 34 &&
    Math.hypot(s.highest.x - ingressPt.x, s.highest.y - ingressPt.y) > 34
      ? s.highest
      : s.widest;
  const ix = ingressPt.x - s.left;
  const iy = ingressPt.y - s.top;
  const px3 = peakCandidate.x - s.left;
  const py3 = peakCandidate.y - s.top;

  helpers.drawCurvedArrow(
    ctx,
    ix,
    iy,
    (ix + fx) * 0.5,
    (iy + fy) * 0.5 - 16,
    fx,
    fy,
    blueInk,
    2591,
    1,
  );
  helpers.drawCurvedArrow(
    ctx,
    fx,
    fy,
    (fx + px3) * 0.5,
    (fy + py3) * 0.5 - 16,
    px3,
    py3,
    blueInk,
    2597,
    1,
  );

  const qBox = clampOnPlotBox(ix, iy, 28, 28, s.width, s.height);
  const gpuBox = clampOnPlotBox(
    Math.hypot(fx - ix, fy - iy) < 32 ? fx + 32 : fx,
    fy,
    28,
    28,
    s.width,
    s.height,
  );
  const dbBox = clampOnPlotBox(
    Math.hypot(px3 - fx, py3 - fy) < 32 ? px3 - 32 : px3,
    Math.hypot(px3 - fx, py3 - fy) < 32 ? py3 + 24 : py3,
    28,
    28,
    s.width,
    s.height,
  );
  drawPropBadgePlate(ctx, qBox.x, qBox.y, 28, 28, blueInk, palette.blueprint);
  drawPropBadgePlate(ctx, gpuBox.x, gpuBox.y, 28, 28, blueInk, palette.blueprint);
  drawPropBadgePlate(ctx, dbBox.x, dbBox.y, 28, 28, blueInk, palette.blueprint);
  lastDepthPropCoords['boxes-queue-point'] = { x: qBox.x, y: qBox.y, w: 28, h: 28 };
  lastDepthPropCoords['boxes-gpu-point'] = { x: gpuBox.x, y: gpuBox.y, w: 28, h: 28 };
  lastDepthPropCoords['boxes-db-point'] = { x: dbBox.x, y: dbBox.y, w: 28, h: 28 };
  localBlocked.push(qBox.rect, gpuBox.rect, dbBox.rect);
  hardBlockedLocal.push(qBox.rect, gpuBox.rect, dbBox.rect);

  if (!drawCard) {
    ctx.restore();
    return {
      rect: gpuBox.rect,
      captionEn: `${info.line1En} · ${info.line2En}`,
      captionZh: `${info.line1Zh} · ${info.line2Zh}`,
    };
  }

  const line1 = t(info.line1En, info.line1Zh);
  const line2 = t(info.line2En, info.line2Zh);
  const fontHdr = compact
    ? '700 10.5px Excalifont, Virgil, sans-serif'
    : '700 12px Excalifont, Virgil, sans-serif';
  const fontBody = compact
    ? '600 10px Excalifont, Virgil, sans-serif'
    : '600 11.5px Excalifont, Virgil, sans-serif';
  const boxW = compact ? Math.min(s.width - 12, 272) : Math.min(s.width - 24, 404);
  const textAvailW = boxW - 84;
  ctx.font = fontHdr;
  const hdrLines = wrapCanvasLine(ctx, line1, textAvailW);
  ctx.font = fontBody;
  const bodyLines = wrapCanvasLine(ctx, line2, textAvailW);
  const boxH = Math.max(54, (hdrLines.length + bodyLines.length) * 14.5 + 16);

  const slot = findCleanPlotSlot(
    s.width,
    s.height,
    boxW,
    boxH,
    fx,
    fy,
    localBlocked,
    hardBlockedLocal,
    helpers.rectOverlaps,
  );
  const bg = palette.blueprint ? 'rgba(16, 28, 48, 0.96)' : 'rgba(231, 245, 255, 0.97)';
  ctx.strokeStyle = blueInk;
  helpers.drawRoughRect(ctx, slot.x, slot.y, boxW, boxH, 2609, bg, 1.8);

  const sp1X = Math.round(slot.x + 6);
  const spY = Math.round(slot.y + (boxH - 30) * 0.5);
  const sp2X = Math.round(slot.x + boxW - 36);
  drawPropBadgePlate(ctx, sp1X, spY, 30, 30, blueInk, palette.blueprint);
  drawPropBadgePlate(ctx, sp2X, spY, 30, 30, blueInk, palette.blueprint);
  lastDepthPropCoords['boxes-queue'] = { x: sp1X, y: spY, w: 30, h: 30 };
  lastDepthPropCoords['boxes-db'] = { x: sp2X, y: spY, w: 30, h: 30 };

  let curY = slot.y + 6;
  ctx.textAlign = 'left';
  ctx.textBaseline = 'top';
  ctx.font = fontHdr;
  ctx.fillStyle = blueInk;
  for (const ln of hdrLines) {
    ctx.fillText(ln, slot.x + 42, curY);
    curY += 14.5;
  }
  ctx.font = fontBody;
  ctx.fillStyle = palette.ink;
  for (const ln of bodyLines) {
    ctx.fillText(ln, slot.x + 42, curY);
    curY += 14.5;
  }

  // Hand-drawn curved arrow from system sketch card directly to focus point
  const sx = fx < slot.x ? slot.x : fx > slot.x + boxW ? slot.x + boxW : slot.x + boxW * 0.5;
  const sy = fy < slot.y ? slot.y : fy > slot.y + boxH ? slot.y + boxH : slot.y + boxH;
  const d = Math.hypot(fx - sx, fy - sy);
  if (d > 14) {
    helpers.drawCurvedArrow(
      ctx,
      sx,
      sy,
      (sx + fx) * 0.5,
      (sy + fy) * 0.5 - 12,
      fx - ((fx - sx) / d) * 9,
      fy - ((fy - sy) / d) * 9,
      blueInk,
      2633,
      1,
    );
  }

  const rect: Rect = { left: slot.x, top: slot.y, right: slot.x + boxW, bottom: slot.y + boxH };
  localBlocked.push(rect);
  hardBlockedLocal.push(rect);
  ctx.restore();
  return {
    rect,
    captionEn: `${info.line1En} · ${info.line2En}`,
    captionZh: `${info.line1Zh} · ${info.line2Zh}`,
  };
}

// ============================================================================
// Public Library & Excalidraw App UI Recognisable Moments (M1 - M6)
// ============================================================================

// M1. Hand-drawn arrow binding that follows a plotted point (startBinding -> endBinding)
export function resolveArrowBindMoment(
  s: SetPieceScene,
  pinPt: RichPoint | undefined,
  fmtNum: (v: number | undefined) => string,
) {
  const livePin =
    pinPt &&
    (s.points.find((p) => pinPt.id && p.id === pinPt.id) ??
      s.points.find((p) => p.name === pinPt.name && Math.hypot(p.x - pinPt.x, p.y - pinPt.y) < 28));
  const rawTarget = livePin ?? pinPt ?? s.highest;
  const target =
    Math.hypot(rawTarget.x - s.knee.x, rawTarget.y - s.knee.y) > 20 ? rawTarget : s.widest;
  const anchor = s.knee;
  const targetHw = shortHardware(target.name || target.hwKey);
  const targetY = fmtNum(target.rawY) || '0';
  const targetX = fmtNum(target.rawX) || '0';
  const kneeY = fmtNum(anchor.rawY) || '0';
  const nPts = s.points.length;
  const line1En = `⇢ Bound arrow → ${targetHw} · ${nPts} pts`;
  const line1Zh = `⇢ 吸附箭头 → ${targetHw} · ${nPts} 点`;
  const line2En = `Target Y ${targetY} · X ${targetX} · Knee Y ${kneeY}`;
  const line2Zh = `目标 Y ${targetY} · X ${targetX} · 拐点 Y ${kneeY}`;
  return {
    anchor,
    target,
    targetHw,
    targetY,
    targetX,
    kneeY,
    nPts,
    line1En,
    line1Zh,
    line2En,
    line2Zh,
    readoutEn: `${line1En} · ${line2En}`,
    readoutZh: `${line1Zh} · ${line2Zh}`,
    statusEn: `Arch_Reviewer: ${line1En} · ${line2En}.`,
    statusZh: `Arch_Reviewer：${line1Zh} · ${line2Zh}。`,
  };
}

export function drawArrowBindMoment(
  ctx: CanvasRenderingContext2D,
  s: SetPieceScene,
  pinPt: RichPoint | undefined,
  compact: boolean,
  palette: DepthPalette,
  helpers: DepthDrawHelpers,
  localBlocked: Rect[],
  hardBlockedLocal: Rect[],
  onSpriteReady: () => void,
  drawCard = true,
): { rect: Rect; captionEn: string; captionZh: string } {
  const info = resolveArrowBindMoment(s, pinPt, helpers.formatCompactNumber);
  void getLibrarySprite('tool-arrow-bind.webp', onSpriteReady);

  ctx.save();
  const bindBlue = palette.blueprint ? '#74c0fc' : '#1971c2';
  const ax = info.anchor.x - s.left;
  const ay = info.anchor.y - s.top;
  const tx = info.target.x - s.left;
  const ty = info.target.y - s.top;

  // Excalidraw startBinding + endBinding snap halos
  ctx.strokeStyle = 'rgba(105, 101, 219, 0.34)';
  ctx.lineWidth = 6.5;
  ctx.beginPath();
  ctx.arc(ax, ay, 12, 0, Math.PI * 2);
  ctx.stroke();
  ctx.beginPath();
  ctx.arc(tx, ty, 14, 0, Math.PI * 2);
  ctx.stroke();

  ctx.strokeStyle = bindBlue;
  helpers.drawRoughEllipse(ctx, ax, ay, 11.5, 11.5, 2701, undefined, 1.7);
  helpers.drawRoughEllipse(ctx, tx, ty, 13.5, 13.5, 2707, undefined, 1.9);

  const dist = Math.max(1, Math.hypot(tx - ax, ty - ay));
  const stopX = tx - ((tx - ax) / dist) * 14;
  const stopY = ty - ((ty - ay) / dist) * 14;
  const ctrlX = (ax + tx) * 0.5 - ((ty - ay) / dist) * 26;
  const ctrlY = Math.max(14, (ay + ty) * 0.5 - 24);
  helpers.drawCurvedArrow(ctx, ax, ay, ctrlX, ctrlY, stopX, stopY, bindBlue, 2713, 1);

  const badge = clampOnPlotBox(tx + 14, ty - 14, 30, 30, s.width, s.height);
  drawPropBadgePlate(ctx, badge.x, badge.y, 30, 30, bindBlue, palette.blueprint);
  lastDepthPropCoords['arrow-bind-badge'] = { x: badge.x, y: badge.y, w: 30, h: 30 };
  localBlocked.push(badge.rect);
  hardBlockedLocal.push(badge.rect);

  if (!drawCard) {
    ctx.restore();
    return {
      rect: badge.rect,
      captionEn: info.readoutEn,
      captionZh: info.readoutZh,
    };
  }

  const boxW = compact ? Math.min(s.width - 12, 268) : Math.min(s.width - 24, 386);
  const fontHdr = compact
    ? '700 10.5px Excalifont, Virgil, sans-serif'
    : '700 12px Excalifont, Virgil, sans-serif';
  const fontBody = compact
    ? '600 10px Excalifont, Virgil, sans-serif'
    : '600 11.5px Excalifont, Virgil, sans-serif';
  ctx.font = fontHdr;
  const hdrLines = wrapCanvasLine(ctx, t(info.line1En, info.line1Zh), boxW - 20);
  ctx.font = fontBody;
  const bodyLines = wrapCanvasLine(ctx, t(info.line2En, info.line2Zh), boxW - 20);
  const boxH = Math.max(48, (hdrLines.length + bodyLines.length) * 14.5 + 12);
  const slot = findCleanPlotSlot(
    s.width,
    s.height,
    boxW,
    boxH,
    ctrlX,
    ctrlY,
    localBlocked,
    hardBlockedLocal,
    helpers.rectOverlaps,
  );
  const bg = palette.blueprint ? 'rgba(20, 24, 48, 0.96)' : 'rgba(237, 242, 255, 0.97)';
  ctx.strokeStyle = bindBlue;
  helpers.drawRoughRect(ctx, slot.x, slot.y, boxW, boxH, 2719, bg, 1.8);
  let curY = slot.y + 6;
  ctx.textAlign = 'left';
  ctx.textBaseline = 'top';
  ctx.font = fontHdr;
  ctx.fillStyle = bindBlue;
  for (const ln of hdrLines) {
    ctx.fillText(ln, slot.x + 10, curY);
    curY += 14.5;
  }
  ctx.font = fontBody;
  ctx.fillStyle = palette.ink;
  for (const ln of bodyLines) {
    ctx.fillText(ln, slot.x + 10, curY);
    curY += 14.5;
  }
  const rect: Rect = { left: slot.x, top: slot.y, right: slot.x + boxW, bottom: slot.y + boxH };
  localBlocked.push(rect);
  hardBlockedLocal.push(rect);
  ctx.restore();
  return { rect, captionEn: info.readoutEn, captionZh: info.readoutZh };
}

// M2. Freedraw pink rubber eraser trail sweeping dominated / tail runs
export function resolveEraserBlockMoment(
  s: SetPieceScene,
  fmtNum: (v: number | undefined) => string,
) {
  const frontierSet = new Set(s.frontier);
  const dominated = s.points.filter((p) => !frontierSet.has(p)).sort((a, b) => a.x - b.x);
  const sweepPts = (
    dominated.length >= 2 ? dominated : [...s.points].sort((a, b) => a.x - b.x)
  ).slice(0, 7);
  const ys = s.points
    .map((p) => p.rawY)
    .filter((v): v is number => v !== undefined && Number.isFinite(v))
    .sort((a, b) => a - b);
  const topY = fmtNum(s.highest.rawY) || '0';
  const minY = fmtNum(ys[0]) || '0';
  const nPts = s.points.length;
  const nDom = dominated.length;
  const line1En = `⌫ Eraser trail · ${nPts} kept (${nDom} off-frontier)`;
  const line1Zh = `⌫ 橡皮擦轨迹 · 保留 ${nPts} 点（非前沿 ${nDom} 点）`;
  const line2En = `Peak Y ${topY} · Floor Y ${minY}`;
  const line2Zh = `峰值 Y ${topY} · 谷值 Y ${minY}`;
  return {
    sweepPts,
    nPts,
    nDom,
    topY,
    minY,
    line1En,
    line1Zh,
    line2En,
    line2Zh,
    readoutEn: `${line1En} · ${line2En}`,
    readoutZh: `${line1Zh} · ${line2Zh}`,
    statusEn: `Stick figure: ${line1En} · ${line2En}.`,
    statusZh: `火柴人：${line1Zh} · ${line2Zh}。`,
  };
}

export function drawEraserBlockMoment(
  ctx: CanvasRenderingContext2D,
  s: SetPieceScene,
  compact: boolean,
  palette: DepthPalette,
  helpers: DepthDrawHelpers,
  localBlocked: Rect[],
  hardBlockedLocal: Rect[],
  onSpriteReady: () => void,
  drawCard = true,
): { rect: Rect; captionEn: string; captionZh: string } {
  const info = resolveEraserBlockMoment(s, helpers.formatCompactNumber);
  void getLibrarySprite('tool-eraser-block.webp', onSpriteReady);

  ctx.save();
  const eraserRose = palette.blueprint ? '#faa2c1' : '#d6336c';
  const pts = info.sweepPts;
  for (let i = 1; i < pts.length; i++) {
    const a = pts[i - 1]!;
    const b = pts[i]!;
    const u = i / Math.max(1, pts.length - 1);
    ctx.save();
    ctx.strokeStyle = palette.blueprint
      ? `rgba(250, 162, 193, ${(0.18 + u * 0.42).toFixed(2)})`
      : `rgba(230, 73, 128, ${(0.16 + u * 0.38).toFixed(2)})`;
    ctx.lineCap = 'round';
    ctx.lineWidth = 4 + u * 11;
    ctx.beginPath();
    ctx.moveTo(a.x - s.left, a.y - s.top);
    ctx.lineTo(b.x - s.left, b.y - s.top);
    ctx.stroke();
    ctx.restore();
  }
  for (const dp of pts) {
    ctx.save();
    ctx.strokeStyle = eraserRose;
    ctx.setLineDash([3, 3]);
    helpers.drawRoughEllipse(ctx, dp.x - s.left, dp.y - s.top, 8.5, 8.5, 2741, undefined, 1.25);
    ctx.restore();
  }

  const head = pts.at(-1) ?? s.knee;
  const eraserBox = clampOnPlotBox(head.x - s.left, head.y - s.top, 30, 30, s.width, s.height);
  drawPropBadgePlate(ctx, eraserBox.x, eraserBox.y, 30, 30, eraserRose, palette.blueprint);
  lastDepthPropCoords['eraser-rubber-block'] = {
    x: eraserBox.x,
    y: eraserBox.y,
    w: 30,
    h: 30,
  };
  localBlocked.push(eraserBox.rect);
  hardBlockedLocal.push(eraserBox.rect);

  if (!drawCard) {
    ctx.restore();
    return { rect: eraserBox.rect, captionEn: info.readoutEn, captionZh: info.readoutZh };
  }

  const boxW = compact ? Math.min(s.width - 12, 268) : Math.min(s.width - 24, 386);
  const fontHdr = compact
    ? '700 10.5px Excalifont, Virgil, sans-serif'
    : '700 12px Excalifont, Virgil, sans-serif';
  const fontBody = compact
    ? '600 10px Excalifont, Virgil, sans-serif'
    : '600 11.5px Excalifont, Virgil, sans-serif';
  ctx.font = fontHdr;
  const hdrLines = wrapCanvasLine(ctx, t(info.line1En, info.line1Zh), boxW - 20);
  ctx.font = fontBody;
  const bodyLines = wrapCanvasLine(ctx, t(info.line2En, info.line2Zh), boxW - 20);
  const boxH = Math.max(48, (hdrLines.length + bodyLines.length) * 14.5 + 12);
  const slot = findCleanPlotSlot(
    s.width,
    s.height,
    boxW,
    boxH,
    head.x - s.left,
    head.y - s.top,
    localBlocked,
    hardBlockedLocal,
    helpers.rectOverlaps,
  );
  const bg = palette.blueprint ? 'rgba(40, 20, 32, 0.96)' : 'rgba(255, 240, 246, 0.97)';
  ctx.strokeStyle = eraserRose;
  helpers.drawRoughRect(ctx, slot.x, slot.y, boxW, boxH, 2753, bg, 1.8);
  let curY = slot.y + 6;
  ctx.textAlign = 'left';
  ctx.textBaseline = 'top';
  ctx.font = fontHdr;
  ctx.fillStyle = eraserRose;
  for (const ln of hdrLines) {
    ctx.fillText(ln, slot.x + 10, curY);
    curY += 14.5;
  }
  ctx.font = fontBody;
  ctx.fillStyle = palette.ink;
  for (const ln of bodyLines) {
    ctx.fillText(ln, slot.x + 10, curY);
    curY += 14.5;
  }
  const rect: Rect = { left: slot.x, top: slot.y, right: slot.x + boxW, bottom: slot.y + boxH };
  localBlocked.push(rect);
  hardBlockedLocal.push(rect);
  ctx.restore();
  return { rect, captionEn: info.readoutEn, captionZh: info.readoutZh };
}

// M3. Excalidraw+ style floating comment pin + thread bubble on pinned/leader point
export function resolvePlusCommentMoment(
  s: SetPieceScene,
  pinPt: RichPoint | undefined,
  fmtNum: (v: number | undefined) => string,
) {
  const byY = [...s.points]
    .filter((p) => p.rawY !== undefined && Number.isFinite(p.rawY))
    .sort((a, b) => (b.rawY ?? 0) - (a.rawY ?? 0));
  const livePin =
    pinPt &&
    (s.points.find((p) => pinPt.id && p.id === pinPt.id) ??
      s.points.find((p) => p.name === pinPt.name && Math.hypot(p.x - pinPt.x, p.y - pinPt.y) < 28));
  const focus = livePin ?? pinPt ?? byY[0] ?? s.highest;
  const rankIdx = Math.max(1, byY.indexOf(focus) + 1 || 1);
  const hw = shortHardware(focus.name || focus.hwKey);
  const focusY = fmtNum(focus.rawY) || '0';
  const focusX = fmtNum(focus.rawX) || '0';
  const nPts = s.points.length;
  const line1En = `Excalidraw+ 💬 @bench · ${hw} (#${rankIdx}/${nPts})`;
  const line1Zh = `Excalidraw+ 批注 💬 @bench · ${hw}（#${rankIdx}/${nPts}）`;
  const line2En = `Pinned Y ${focusY} · X ${focusX} · ✓ Resolved`;
  const line2Zh = `锚定 Y ${focusY} · X ${focusX} · ✓ 已解决`;
  return {
    focus,
    hw,
    rankIdx,
    nPts,
    focusY,
    focusX,
    line1En,
    line1Zh,
    line2En,
    line2Zh,
    readoutEn: `${line1En} · ${line2En}`,
    readoutZh: `${line1Zh} · ${line2Zh}`,
    statusEn: `Mood robot: ${line1En} · ${line2En}.`,
    statusZh: `情绪机器人：${line1Zh} · ${line2Zh}。`,
  };
}

export function drawPlusCommentMoment(
  ctx: CanvasRenderingContext2D,
  s: SetPieceScene,
  pinPt: RichPoint | undefined,
  compact: boolean,
  palette: DepthPalette,
  helpers: DepthDrawHelpers,
  localBlocked: Rect[],
  hardBlockedLocal: Rect[],
  onSpriteReady: () => void,
  drawCard = true,
): { rect: Rect; captionEn: string; captionZh: string } {
  const info = resolvePlusCommentMoment(s, pinPt, helpers.formatCompactNumber);
  void getLibrarySprite('comment-pin-plus.webp', onSpriteReady);

  ctx.save();
  const plusViolet = palette.blueprint ? '#b197fc' : '#6741d9';
  const fx = info.focus.x - s.left;
  const fy = info.focus.y - s.top;
  ctx.strokeStyle = plusViolet;
  helpers.drawRoughEllipse(ctx, fx, fy, 12, 12, 2777, undefined, 1.8);

  const pinBadge = clampOnPlotBox(fx, fy - 16, 30, 30, s.width, s.height);
  drawPropBadgePlate(ctx, pinBadge.x, pinBadge.y, 30, 30, plusViolet, palette.blueprint);
  lastDepthPropCoords['plus-comment-pin'] = {
    x: pinBadge.x,
    y: pinBadge.y,
    w: 30,
    h: 30,
  };
  localBlocked.push(pinBadge.rect);
  hardBlockedLocal.push(pinBadge.rect);

  if (!drawCard) {
    ctx.restore();
    return { rect: pinBadge.rect, captionEn: info.readoutEn, captionZh: info.readoutZh };
  }

  const boxW = compact ? Math.min(s.width - 12, 272) : Math.min(s.width - 24, 392);
  const fontHdr = compact
    ? '700 10.5px Excalifont, Virgil, sans-serif'
    : '700 12px Excalifont, Virgil, sans-serif';
  const fontBody = compact
    ? '600 10px Excalifont, Virgil, sans-serif'
    : '600 11.5px Excalifont, Virgil, sans-serif';
  ctx.font = fontHdr;
  const hdrLines = wrapCanvasLine(ctx, t(info.line1En, info.line1Zh), boxW - 22);
  ctx.font = fontBody;
  const bodyLines = wrapCanvasLine(ctx, t(info.line2En, info.line2Zh), boxW - 22);
  const boxH = Math.max(50, (hdrLines.length + bodyLines.length) * 14.5 + 14);
  const slot = findCleanPlotSlot(
    s.width,
    s.height,
    boxW,
    boxH,
    fx + 24,
    Math.max(12, fy - boxH - 18),
    localBlocked,
    hardBlockedLocal,
    helpers.rectOverlaps,
  );
  const bg = palette.blueprint ? 'rgba(28, 22, 48, 0.97)' : 'rgba(243, 240, 255, 0.98)';
  ctx.strokeStyle = plusViolet;
  helpers.drawRoughRect(ctx, slot.x, slot.y, boxW, boxH, 2789, bg, 1.85);
  // Comment tail tether from Excalidraw+ thread card to the comment pin
  const tailX = Math.max(slot.x + 12, Math.min(slot.x + boxW - 12, fx));
  const tailY = slot.y + boxH < fy ? slot.y + boxH : slot.y;
  ctx.setLineDash([3, 3]);
  helpers.drawRoughLine(ctx, tailX, tailY, fx, fy, 2791, 1.4);
  ctx.setLineDash([]);

  let curY = slot.y + 6;
  ctx.textAlign = 'left';
  ctx.textBaseline = 'top';
  ctx.font = fontHdr;
  ctx.fillStyle = plusViolet;
  for (const ln of hdrLines) {
    ctx.fillText(ln, slot.x + 10, curY);
    curY += 14.5;
  }
  ctx.font = fontBody;
  ctx.fillStyle = palette.ink;
  for (const ln of bodyLines) {
    ctx.fillText(ln, slot.x + 10, curY);
    curY += 14.5;
  }
  const rect: Rect = { left: slot.x, top: slot.y, right: slot.x + boxW, bottom: slot.y + boxH };
  localBlocked.push(rect);
  hardBlockedLocal.push(rect);
  ctx.restore();
  return { rect, captionEn: info.readoutEn, captionZh: info.readoutZh };
}

// M4. Public shape-library stencils (GPU card, K8s pod, AWS cluster, Server rack) on hardware series
export function resolveHwStencilsMoment(
  s: SetPieceScene,
  fmtNum: (v: number | undefined) => string,
) {
  const byY = [...s.points]
    .filter((p) => p.rawY !== undefined && Number.isFinite(p.rawY))
    .sort((a, b) => (b.rawY ?? 0) - (a.rawY ?? 0));
  const leaders: RichPoint[] = [];
  const seenHw = new Set<string>();
  for (const p of byY) {
    const hw = shortHardware(p.name || p.hwKey);
    if (!seenHw.has(hw)) {
      seenHw.add(hw);
      leaders.push(p);
    }
  }
  const p1 = leaders[0] ?? s.highest;
  const p2 = leaders[1] ?? s.knee;
  const p3 = leaders[2] ?? s.widest;
  const p4 = leaders[3] ?? s.widest;
  const hw1 = shortHardware(p1.name || p1.hwKey);
  const hw2 = shortHardware(p2.name || p2.hwKey);
  const y1 = fmtNum(p1.rawY) || '0';
  const y2 = fmtNum(p2.rawY) || '0';
  const nHw = Math.max(1, seenHw.size);
  const nPts = s.points.length;
  const line1En = `🧩 HW stencils (GPU · K8s · AWS · Rack) · ${nHw} series (${nPts} pts)`;
  const line1Zh = `🧩 硬件模具库（GPU · K8s · AWS · 机架）· ${nHw} 组序列（${nPts} 点）`;
  const line2En = `#1 ${hw1} ${y1} · #2 ${hw2} ${y2}`;
  const line2Zh = `榜首 ${hw1} ${y1} · 次席 ${hw2} ${y2}`;
  return {
    p1,
    p2,
    p3,
    p4,
    hw1,
    hw2,
    y1,
    y2,
    nHw,
    nPts,
    line1En,
    line1Zh,
    line2En,
    line2Zh,
    readoutEn: `${line1En} · ${line2En}`,
    readoutZh: `${line1Zh} · ${line2Zh}`,
    statusEn: `GPU_Planner: ${line1En} · ${line2En}.`,
    statusZh: `GPU_Planner：${line1Zh} · ${line2Zh}。`,
  };
}

export function drawHwStencilsMoment(
  ctx: CanvasRenderingContext2D,
  s: SetPieceScene,
  compact: boolean,
  palette: DepthPalette,
  helpers: DepthDrawHelpers,
  localBlocked: Rect[],
  hardBlockedLocal: Rect[],
  onSpriteReady: () => void,
  drawCard = true,
): { rect: Rect; captionEn: string; captionZh: string } {
  const info = resolveHwStencilsMoment(s, helpers.formatCompactNumber);
  void getLibrarySprite('stencil-gpu-card.webp', onSpriteReady);
  void getLibrarySprite('stencil-k8s-pod.webp', onSpriteReady);
  void getLibrarySprite('stencil-server-rack.webp', onSpriteReady);
  void getLibrarySprite('stencil-aws-cluster.webp', onSpriteReady);

  ctx.save();
  const colGpu = palette.accentTeal;
  const colK8s = palette.blueprint ? '#74c0fc' : '#1971c2';
  const colRack = palette.accentAmber;
  const colAws = palette.accentPurple;

  const placed: Rect[] = [];
  const placeStencil = (
    pt: RichPoint,
    id: string,
    w: number,
    h: number,
    col: string,
    dx: number,
    dy: number,
  ) => {
    const px = pt.x - s.left;
    const py = pt.y - s.top;
    ctx.strokeStyle = col;
    helpers.drawRoughEllipse(ctx, px, py, 10, 10, 2803 + id.length * 7, undefined, 1.5);
    const candidates: [number, number][] = [
      [dx, dy],
      [-dx, dy],
      [dx, -dy],
      [-dx, -dy],
      [0, -22],
      [22, 0],
      [-22, 0],
      [0, 22],
    ];
    let cand = clampOnPlotBox(px + dx, py + dy, w, h, s.width, s.height);
    for (const [ox, oy] of candidates) {
      const tryCand = clampOnPlotBox(px + ox, py + oy, w, h, s.width, s.height);
      if (!placed.some((r) => helpers.rectOverlaps(r, tryCand.rect, 3))) {
        cand = tryCand;
        break;
      }
    }
    placed.push(cand.rect);
    drawPropBadgePlate(ctx, cand.x, cand.y, w, h, col, palette.blueprint);
    lastDepthPropCoords[id] = { x: cand.x, y: cand.y, w, h };
    localBlocked.push(cand.rect);
    hardBlockedLocal.push(cand.rect);
    return cand;
  };

  const b1 = placeStencil(info.p1, 'stencil-gpu-leader', 30, 30, colGpu, 0, -16);
  placeStencil(info.p2, 'stencil-k8s-runner', 30, 30, colK8s, -18, 12);
  placeStencil(info.p3, 'stencil-rack-third', 28, 28, colRack, 18, -14);
  placeStencil(info.p4, 'stencil-aws-cloud', 28, 28, colAws, 16, -16);

  if (!drawCard) {
    ctx.restore();
    return { rect: b1.rect, captionEn: info.readoutEn, captionZh: info.readoutZh };
  }

  const boxW = compact ? Math.min(s.width - 12, 272) : Math.min(s.width - 24, 398);
  const fontHdr = compact
    ? '700 10.5px Excalifont, Virgil, sans-serif'
    : '700 12px Excalifont, Virgil, sans-serif';
  const fontBody = compact
    ? '600 10px Excalifont, Virgil, sans-serif'
    : '600 11.5px Excalifont, Virgil, sans-serif';
  ctx.font = fontHdr;
  const hdrLines = wrapCanvasLine(ctx, t(info.line1En, info.line1Zh), boxW - 20);
  ctx.font = fontBody;
  const bodyLines = wrapCanvasLine(ctx, t(info.line2En, info.line2Zh), boxW - 20);
  const boxH = Math.max(48, (hdrLines.length + bodyLines.length) * 14.5 + 12);
  const slot = findCleanPlotSlot(
    s.width,
    s.height,
    boxW,
    boxH,
    18,
    s.height - boxH - 14,
    localBlocked,
    hardBlockedLocal,
    helpers.rectOverlaps,
  );
  const bg = palette.blueprint ? 'rgba(18, 30, 42, 0.96)' : 'rgba(235, 250, 248, 0.97)';
  ctx.strokeStyle = colGpu;
  helpers.drawRoughRect(ctx, slot.x, slot.y, boxW, boxH, 2833, bg, 1.8);
  let curY = slot.y + 6;
  ctx.textAlign = 'left';
  ctx.textBaseline = 'top';
  ctx.font = fontHdr;
  ctx.fillStyle = colGpu;
  for (const ln of hdrLines) {
    ctx.fillText(ln, slot.x + 10, curY);
    curY += 14.5;
  }
  ctx.font = fontBody;
  ctx.fillStyle = palette.ink;
  for (const ln of bodyLines) {
    ctx.fillText(ln, slot.x + 10, curY);
    curY += 14.5;
  }
  const rect: Rect = { left: slot.x, top: slot.y, right: slot.x + boxW, bottom: slot.y + boxH };
  localBlocked.push(rect);
  hardBlockedLocal.push(rect);
  ctx.restore();
  return { rect, captionEn: info.readoutEn, captionZh: info.readoutZh };
}

// M5. Excalidraw laser pointer wand + decaying crimson comet spline along Pareto frontier
export function resolveLaserWandMoment(
  s: SetPieceScene,
  fmtNum: (v: number | undefined) => string,
) {
  const chain = [...(s.frontier.length >= 2 ? s.frontier : s.points.slice(0, 5))].sort(
    (a, b) => (a.rawY ?? 0) - (b.rawY ?? 0),
  );
  const topY = fmtNum(s.highest.rawY) || '0';
  const kneeY = fmtNum(s.knee.rawY) || '0';
  const nFront = s.frontier.length;
  const nPts = s.points.length;
  const line1En = `✦ Laser pointer trail · ${nFront} frontier / ${nPts} pts`;
  const line1Zh = `✦ 激光笔彗尾轨迹 · 前沿 ${nFront} 点 / 共 ${nPts} 点`;
  const line2En = `Knee Y ${kneeY} → Peak Y ${topY}`;
  const line2Zh = `拐点 Y ${kneeY} → 峰值 Y ${topY}`;
  return {
    chain,
    topY,
    kneeY,
    nFront,
    nPts,
    line1En,
    line1Zh,
    line2En,
    line2Zh,
    readoutEn: `${line1En} · ${line2En}`,
    readoutZh: `${line1Zh} · ${line2Zh}`,
    statusEn: `Arch_Reviewer: ${line1En} · ${line2En}.`,
    statusZh: `Arch_Reviewer：${line1Zh} · ${line2Zh}。`,
  };
}

export function drawLaserWandMoment(
  ctx: CanvasRenderingContext2D,
  s: SetPieceScene,
  compact: boolean,
  palette: DepthPalette,
  helpers: DepthDrawHelpers,
  localBlocked: Rect[],
  hardBlockedLocal: Rect[],
  onSpriteReady: () => void,
  drawCard = true,
): { rect: Rect; captionEn: string; captionZh: string } {
  const info = resolveLaserWandMoment(s, helpers.formatCompactNumber);
  void getLibrarySprite('tool-laser-wand.webp', onSpriteReady);

  ctx.save();
  const laserRed = '#e03131';
  const chain = info.chain;
  for (let i = 1; i < chain.length; i++) {
    const a = chain[i - 1]!;
    const b = chain[i]!;
    const u = i / Math.max(1, chain.length - 1);
    const ax = a.x - s.left;
    const ay = a.y - s.top;
    const bx = b.x - s.left;
    const by = b.y - s.top;
    // Outer soft crimson glow
    ctx.strokeStyle = `rgba(224, 49, 49, ${(0.12 + u * 0.24).toFixed(2)})`;
    ctx.lineCap = 'round';
    ctx.lineWidth = 4.5 + u * 8.5;
    ctx.beginPath();
    ctx.moveTo(ax, ay);
    ctx.lineTo(bx, by);
    ctx.stroke();
    // Inner hot core tapering toward tail
    ctx.strokeStyle = `rgba(224, 49, 49, ${(0.35 + u * 0.62).toFixed(2)})`;
    ctx.lineWidth = 1.2 + u * 4.2;
    ctx.beginPath();
    ctx.moveTo(ax, ay);
    ctx.lineTo(bx, by);
    ctx.stroke();
  }

  const tip = chain.at(-1) ?? s.highest;
  const tipX = tip.x - s.left;
  const tipY = tip.y - s.top;
  ctx.fillStyle = 'rgba(224, 49, 49, 0.26)';
  ctx.beginPath();
  ctx.arc(tipX, tipY, 13, 0, Math.PI * 2);
  ctx.fill();

  const wandBox = clampOnPlotBox(tipX + 12, tipY + 12, 30, 30, s.width, s.height);
  drawPropBadgePlate(ctx, wandBox.x, wandBox.y, 30, 30, laserRed, palette.blueprint);
  lastDepthPropCoords['laser-wand-online'] = {
    x: wandBox.x,
    y: wandBox.y,
    w: 30,
    h: 30,
  };
  localBlocked.push(wandBox.rect);
  hardBlockedLocal.push(wandBox.rect);

  if (!drawCard) {
    ctx.restore();
    return { rect: wandBox.rect, captionEn: info.readoutEn, captionZh: info.readoutZh };
  }

  const boxW = compact ? Math.min(s.width - 12, 268) : Math.min(s.width - 24, 386);
  const fontHdr = compact
    ? '700 10.5px Excalifont, Virgil, sans-serif'
    : '700 12px Excalifont, Virgil, sans-serif';
  const fontBody = compact
    ? '600 10px Excalifont, Virgil, sans-serif'
    : '600 11.5px Excalifont, Virgil, sans-serif';
  ctx.font = fontHdr;
  const hdrLines = wrapCanvasLine(ctx, t(info.line1En, info.line1Zh), boxW - 20);
  ctx.font = fontBody;
  const bodyLines = wrapCanvasLine(ctx, t(info.line2En, info.line2Zh), boxW - 20);
  const boxH = Math.max(48, (hdrLines.length + bodyLines.length) * 14.5 + 12);
  const slot = findCleanPlotSlot(
    s.width,
    s.height,
    boxW,
    boxH,
    tipX,
    tipY,
    localBlocked,
    hardBlockedLocal,
    helpers.rectOverlaps,
  );
  const bg = palette.blueprint ? 'rgba(42, 18, 22, 0.96)' : 'rgba(255, 245, 245, 0.97)';
  ctx.strokeStyle = laserRed;
  helpers.drawRoughRect(ctx, slot.x, slot.y, boxW, boxH, 2861, bg, 1.8);
  let curY = slot.y + 6;
  ctx.textAlign = 'left';
  ctx.textBaseline = 'top';
  ctx.font = fontHdr;
  ctx.fillStyle = laserRed;
  for (const ln of hdrLines) {
    ctx.fillText(ln, slot.x + 10, curY);
    curY += 14.5;
  }
  ctx.font = fontBody;
  ctx.fillStyle = palette.ink;
  for (const ln of bodyLines) {
    ctx.fillText(ln, slot.x + 10, curY);
    curY += 14.5;
  }
  const rect: Rect = { left: slot.x, top: slot.y, right: slot.x + boxW, bottom: slot.y + boxH };
  localBlocked.push(rect);
  hardBlockedLocal.push(rect);
  ctx.restore();
  return { rect, captionEn: info.readoutEn, captionZh: info.readoutZh };
}

// M6. Excalidraw Welcome Screen center emblem + curved dotted signposts to stock controls
export function resolveWelcomeScreenMoment(
  s: SetPieceScene,
  fmtNum: (v: number | undefined) => string,
) {
  const xs = s.points
    .map((p) => p.rawX)
    .filter((v): v is number => v !== undefined && Number.isFinite(v));
  const maxXVal = xs.length > 0 ? Math.max(...xs) : s.widest.rawX;
  const topY = fmtNum(s.highest.rawY) || '0';
  const maxX = fmtNum(maxXVal) || '0';
  const nPts = s.points.length;
  const nFront = s.frontier.length;
  const line1En = `✦ EXCALIDRAW Welcome · ${nPts} runs (${nFront} frontier)`;
  const line1Zh = `✦ EXCALIDRAW 欢迎画布 · ${nPts} 条运行（前沿 ${nFront} 点）`;
  const line2En = `#1 Y ${topY} · Highest X ${maxX} · Pick tool or legend`;
  const line2Zh = `#1 Y ${topY} · 最高横轴 ${maxX} · 选择工具或图例`;
  return {
    nPts,
    nFront,
    topY,
    maxX,
    line1En,
    line1Zh,
    line2En,
    line2Zh,
    readoutEn: `${line1En} · ${line2En}`,
    readoutZh: `${line1Zh} · ${line2Zh}`,
    statusEn: `Stick figure: ${line1En} · ${line2En}.`,
    statusZh: `火柴人：${line1Zh} · ${line2Zh}。`,
  };
}

export function drawWelcomeScreenMoment(
  ctx: CanvasRenderingContext2D,
  s: SetPieceScene,
  compact: boolean,
  palette: DepthPalette,
  helpers: DepthDrawHelpers,
  localBlocked: Rect[],
  hardBlockedLocal: Rect[],
  onSpriteReady: () => void,
  drawCard = true,
): { rect: Rect; captionEn: string; captionZh: string } {
  const info = resolveWelcomeScreenMoment(s, helpers.formatCompactNumber);
  void getLibrarySprite('welcome-excal-logo.webp', onSpriteReady);

  ctx.save();
  const indigo = palette.accentPurple;
  const logoCenter = clampOnPlotBox(
    s.width * 0.5,
    Math.min(s.height * 0.42, Math.max(28, s.knee.y - s.top - 28)),
    32,
    32,
    s.width,
    s.height,
  );
  drawPropBadgePlate(ctx, logoCenter.x, logoCenter.y, 32, 32, indigo, palette.blueprint);
  lastDepthPropCoords['welcome-logo-center'] = {
    x: logoCenter.x,
    y: logoCenter.y,
    w: 32,
    h: 32,
  };
  localBlocked.push(logoCenter.rect);
  hardBlockedLocal.push(logoCenter.rect);

  // Authentic Excalidraw WelcomeScreen curved dotted signposts toward toolbar, menu, and legend/frontier
  const lx = logoCenter.x + 16;
  const ly = logoCenter.y + 16;
  ctx.strokeStyle = indigo;
  ctx.setLineDash([4, 4]);
  helpers.drawCurvedArrow(ctx, lx - 18, ly - 10, 32, 24, 18, 12, indigo, 2879, 1);
  helpers.drawCurvedArrow(
    ctx,
    lx,
    ly - 16,
    s.width * 0.5 + 18,
    18,
    s.width * 0.5,
    8,
    indigo,
    2887,
    1,
  );
  helpers.drawCurvedArrow(
    ctx,
    lx + 18,
    ly + 8,
    (lx + (s.highest.x - s.left)) * 0.5,
    (ly + (s.highest.y - s.top)) * 0.5,
    s.highest.x - s.left,
    s.highest.y - s.top,
    indigo,
    2897,
    1,
  );
  ctx.setLineDash([]);

  if (!drawCard) {
    ctx.restore();
    return { rect: logoCenter.rect, captionEn: info.readoutEn, captionZh: info.readoutZh };
  }

  const boxW = compact ? Math.min(s.width - 12, 272) : Math.min(s.width - 24, 396);
  const fontHdr = compact
    ? '700 10.5px Excalifont, Virgil, sans-serif'
    : '700 12px Excalifont, Virgil, sans-serif';
  const fontBody = compact
    ? '600 10px Excalifont, Virgil, sans-serif'
    : '600 11.5px Excalifont, Virgil, sans-serif';
  ctx.font = fontHdr;
  const hdrLines = wrapCanvasLine(ctx, t(info.line1En, info.line1Zh), boxW - 20);
  ctx.font = fontBody;
  const bodyLines = wrapCanvasLine(ctx, t(info.line2En, info.line2Zh), boxW - 20);
  const boxH = Math.max(50, (hdrLines.length + bodyLines.length) * 14.5 + 14);
  const slot = findCleanPlotSlot(
    s.width,
    s.height,
    boxW,
    boxH,
    Math.max(12, lx - boxW * 0.5),
    ly + 22,
    localBlocked,
    hardBlockedLocal,
    helpers.rectOverlaps,
  );
  const bg = palette.blueprint ? 'rgba(22, 24, 46, 0.96)' : 'rgba(248, 249, 255, 0.97)';
  ctx.strokeStyle = indigo;
  helpers.drawRoughRect(ctx, slot.x, slot.y, boxW, boxH, 2903, bg, 1.8);
  let curY = slot.y + 6;
  ctx.textAlign = 'left';
  ctx.textBaseline = 'top';
  ctx.font = fontHdr;
  ctx.fillStyle = indigo;
  for (const ln of hdrLines) {
    ctx.fillText(ln, slot.x + 10, curY);
    curY += 14.5;
  }
  ctx.font = fontBody;
  ctx.fillStyle = palette.ink;
  for (const ln of bodyLines) {
    ctx.fillText(ln, slot.x + 10, curY);
    curY += 14.5;
  }
  const rect: Rect = { left: slot.x, top: slot.y, right: slot.x + boxW, bottom: slot.y + boxH };
  localBlocked.push(rect);
  hardBlockedLocal.push(rect);
  ctx.restore();
  return { rect, captionEn: info.readoutEn, captionZh: info.readoutZh };
}
