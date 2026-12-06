import { formatHoverValue } from '@/components/inference/utils/tooltipUtils';
import type { Cue } from './board-audio';
import {
  buildPreviewEraserSeries,
  computeRobotReaction,
  computeSeriesTieReaction,
  type DepthDrawHelpers,
  drawArrowBindMoment,
  drawBoxesArrowsMoment,
  drawCanvasSwatchMoment,
  drawEmbedSceneMoment,
  drawEraserBlockMoment,
  drawEraserSweepMoment,
  drawHoverLaserMoment,
  drawHwStencilsMoment,
  drawLaserWandMoment,
  drawLiveRoomMoment,
  drawLockedPinMoment,
  drawMermaidPlotMoment,
  drawObsidianLibMoment,
  drawOutlierCommentMoment,
  drawPlusCommentMoment,
  drawRobotCharacterOverlay,
  drawSloppyPresetMoment,
  drawSpriteContained,
  drawStrokePickerMoment,
  drawSystemDesignMoment,
  drawTextToDiagramMoment,
  drawThirdCollaboratorMoment,
  drawTwoPinDeltaMoment,
  drawWelcomeScreenHints,
  drawWelcomeScreenMoment,
  drawWireframeCodeMoment,
  drawWorstFineDoodleMoment,
  type EraserSweepState,
  findCleanPlotSlot,
  getLibrarySprite,
  lastDepthPropCoords,
  listDistinctHardwareChips,
  type LockedPointSnapshot,
  makePointIdentityKey,
  makePoseForPoint,
  resolveArrowBindMoment,
  resolveBoxesArrowsMoment,
  resolveCanvasSwatchMoment,
  resolveEmbedSceneMoment,
  resolveEraserBlockMoment,
  resolveHoverLaserMoment,
  resolveHwStencilsMoment,
  resolveLaserWandMoment,
  resolveLiveRoomMoment,
  resolveMermaidPlotMoment,
  resolveObsidianLibMoment,
  resolveOutlierCommentMoment,
  resolvePlusCommentMoment,
  resolveSloppyPresetMoment,
  resolveStrokePickerMoment,
  resolveTextToDiagram,
  resolveThirdCollaborator,
  resolveTwoPinDeltaMoment,
  resolveWelcomeScreenMoment,
  resolveWireframeCodeMoment,
  resolveWorstFineDoodleMoment,
  type RobotReactionState,
  type SloppyPresetName,
  snapshotLockedPoint,
  type StrokeStyleName,
} from './board-depth-moments';
import {
  getOnionStockSnapshot,
  makeOnionConfigKey,
  type OnionConfigPoint,
  subscribeOnionStockSnapshot,
} from './excalidraw-onion-store';

export interface Rect {
  left: number;
  top: number;
  right: number;
  bottom: number;
}

export type HardwareTier = 'rack' | 'node' | 'die';

export interface RichPoint {
  x: number;
  y: number;
  rawX?: number;
  rawY?: number;
  name: string;
  hw?: string;
  hwKey: string;
  framework?: string;
  precision: string;
  color: string;
  disagg: boolean;
  gpus?: number;
  tp?: number;
  ep?: number;
  prefillTp?: number;
  prefillEp?: number;
  decodeTp?: number;
  decodeEp?: number;
  conc?: number;
  medianTtft?: number;
  p90Ttft?: number;
  p99Ttft?: number;
  id?: string;
  date?: number;
  dateStr?: string;
  sliceDateStr?: string;
}

export type SloppinessMode = 'artist' | 'cartoonist' | 'architect';

export interface PlotActorPose {
  actorIndex: 0 | 1 | 2 | 3;
  x: number;
  y: number;
  sprite?: string;
  caption: string;
  until: number;
}

export interface SetPieceScene {
  width: number;
  height: number;
  left: number;
  top: number;
  points: RichPoint[];
  frontier: RichPoint[];
  knee: RichPoint;
  highest: RichPoint;
  widest: RichPoint;
  newest?: RichPoint;
  obstacles: Rect[];
  lowerIsBetterY?: boolean;
  yMetricLabel?: string;
}

interface RestingPulse {
  fromX: number;
  fromY: number;
  toX: number;
  toY: number;
  color: string;
  startedAt: number;
  duration: number;
}

interface DuelTrack {
  seriesAName: string;
  seriesBName: string;
  seriesA: RichPoint[];
  seriesB: RichPoint[];
  crossX: number;
  crossY: number;
  verdictEn: string;
  verdictZh: string;
  startedAt: number;
  duration: number;
  holdUntil: number;
}

interface GhostFrontierSnapshot {
  label: string;
  kneeHw: string;
  kneeY: string;
  kneeNorm: { ux: number; uy: number };
  curveNorm: { ux: number; uy: number }[];
}

interface PlannedStamp {
  leader: RichPoint;
  tier: HardwareTier;
  rect: Rect;
}

const TOOL_SVG_NS = 'http://www.w3.org/2000/svg';
let activeRoughScale = 1;

export function isZhLocale(): boolean {
  return (
    document.documentElement.lang.startsWith('zh') || /^\/zh(?:\/|$)/.test(window.location.pathname)
  );
}

export function t(en: string, zh: string): string {
  return isZhLocale() ? zh : en;
}

export function shortHardware(name: string): string {
  const cleaned = name
    .replaceAll('_', ' ')
    .split(/ \(|\s+DYNAMO|\s+SGLANG|\s+TRTLLM|\s+TRT-LLM|\s+ATOM|\s+VLLM|\s+LMDEPLOY/i)[0]
    ?.trim();
  return cleaned || name.replaceAll('_', ' ').trim() || 'GPU';
}

export function formatFrameworkDisplay(fw?: string, fallbackText = ''): string {
  const raw = `${fw || ''} ${fallbackText}`.toLowerCase();
  if (raw.includes('dynamo')) return 'Dynamo';
  if (raw.includes('sglang')) return 'SGLang';
  if (raw.includes('trtllm') || raw.includes('trt-llm') || raw.includes('tensorrt'))
    return 'TRT-LLM';
  if (raw.includes('vllm')) return 'vLLM';
  if (raw.includes('atom')) return 'ATOM';
  if (raw.includes('lmdeploy')) return 'LMDeploy';
  const cleaned = (fw || '').replaceAll(/[_-]+/g, ' ').trim();
  return cleaned ? cleaned.toUpperCase() : '';
}

export function formatConcLabel(conc: number | string, zh = isZhLocale()): string {
  return zh ? `并发 ${conc}` : `conc ${conc}`;
}

export function displayRunName(point: RichPoint, includeConc = true, zh = isZhLocale()): string {
  const hw = shortHardware(point.name || point.hwKey);
  const fw = formatFrameworkDisplay(point.framework, `${point.name} ${point.hwKey}`);
  const base = fw && !hw.toLowerCase().includes(fw.toLowerCase()) ? `${hw} ${fw}` : hw;
  if (includeConc && point.conc !== undefined && Number.isFinite(point.conc) && point.conc > 0) {
    return `${base}, ${formatConcLabel(point.conc, zh)}`;
  }
  const prec = (point.precision || '').replaceAll('_', ' ').trim().toUpperCase();
  return prec ? `${base} (${prec})` : base;
}

function isTextEditableTarget(el: EventTarget | null): boolean {
  if (!(el instanceof HTMLElement)) return false;
  if (el.isContentEditable || el.tagName === 'TEXTAREA') return true;
  if (el.tagName === 'SELECT') return true;
  if (el.tagName === 'INPUT') {
    const inputType = ((el as HTMLInputElement).type || 'text').toLowerCase();
    return !/^(?:checkbox|radio|button|reset|submit|range|color|file|image)$/.test(inputType);
  }
  return false;
}

export function formatSeconds(sec: number | undefined): string {
  if (sec === undefined || !Number.isFinite(sec) || sec <= 0) return '';
  if (sec >= 10) return `${sec.toFixed(1)}s`;
  if (sec >= 1) return `${sec.toFixed(2)}s`;
  if (sec >= 0.01) return `${sec.toFixed(2)}s`;
  return `${(sec * 1000).toFixed(1)}ms`;
}

export function formatCompactNumber(value: number | undefined): string {
  if (value === undefined || !Number.isFinite(value)) return '';
  return formatHoverValue(value);
}

export function classifyHardwareTier(point: RichPoint): HardwareTier {
  if (
    point.disagg ||
    (point.gpus !== undefined && point.gpus >= 16) ||
    (point.ep !== undefined && point.ep >= 16) ||
    /NVL\d+|GB200|GB300|VR200|POD|RACK|384|72/i.test(point.hwKey || point.name)
  ) {
    return 'rack';
  }
  if (
    (point.tp !== undefined && point.tp >= 4) ||
    (point.gpus !== undefined && point.gpus >= 4) ||
    /B200|B300|H200|H100|MI3\d\d|TPU|TRN|ASCEND/i.test(point.hwKey || point.name)
  ) {
    return 'node';
  }
  return 'die';
}

function seededJitter(seed: number, index: number, scale = 1.4): number {
  const s = Math.sin(seed * 12.9898 + index * 78.233) * 43758.5453;
  return ((s - Math.floor(s)) * 2 - 1) * scale * activeRoughScale;
}

function rectOverlaps(a: Rect, b: Rect, pad = 0): boolean {
  return (
    a.left - pad < b.right &&
    a.right + pad > b.left &&
    a.top - pad < b.bottom &&
    a.bottom + pad > b.top
  );
}

function readBoardPalette() {
  const blueprint = document.documentElement.dataset.excalidrawPaper === 'blueprint';
  const vellum = document.documentElement.dataset.excalidrawPaper === 'vellum';
  if (blueprint) {
    return {
      blueprint: true,
      ink: '#eef4ff',
      mutedInk: '#cfe0ff',
      accentPurple: '#b8bfff',
      accentTeal: '#63e6be',
      accentAmber: '#ffd43b',
      selection: '#a5b4fc',
      pillBg: 'rgba(18, 32, 58, 0.92)',
      pillBorder: 'rgba(184, 191, 255, 0.72)',
      handleFill: '#17284a',
      laserA: '#ff6b8b',
      laserB: '#74c0fc',
      stampRackFill: 'rgba(116, 192, 252, 0.2)',
      stampNodeFill: 'rgba(99, 230, 190, 0.18)',
      stampDieFill: 'rgba(255, 212, 59, 0.18)',
    };
  }
  return {
    blueprint: false,
    ink: '#1e1e1e',
    mutedInk: '#495057',
    accentPurple: '#6741d9',
    accentTeal: '#099268',
    accentAmber: '#d9480f',
    selection: '#6965db',
    pillBg: vellum ? 'rgba(250, 245, 232, 0.93)' : 'rgba(255, 255, 255, 0.93)',
    pillBorder: 'rgba(105, 101, 219, 0.5)',
    handleFill: vellum ? '#faf5e8' : '#ffffff',
    laserA: '#e03131',
    laserB: '#1971c2',
    stampRackFill: 'rgba(165, 216, 255, 0.42)',
    stampNodeFill: 'rgba(178, 242, 187, 0.42)',
    stampDieFill: 'rgba(255, 236, 153, 0.46)',
  };
}

function drawRoughLine(
  ctx: CanvasRenderingContext2D,
  x1: number,
  y1: number,
  x2: number,
  y2: number,
  seed: number,
  width = 1.5,
) {
  ctx.save();
  ctx.lineCap = 'round';
  ctx.lineJoin = 'round';
  for (let pass = 0; pass < 2; pass++) {
    const j = pass === 0 ? 1 : 0.65;
    const mx = (x1 + x2) / 2 + seededJitter(seed, 1 + pass * 3, 1.8 * j);
    const my = (y1 + y2) / 2 + seededJitter(seed, 2 + pass * 3, 1.8 * j);
    ctx.lineWidth = pass === 0 ? width : width * 0.72;
    ctx.beginPath();
    ctx.moveTo(x1 + seededJitter(seed, 3 + pass, 0.8), y1 + seededJitter(seed, 4 + pass, 0.8));
    ctx.quadraticCurveTo(
      mx,
      my,
      x2 + seededJitter(seed, 5 + pass, 0.8),
      y2 + seededJitter(seed, 6 + pass, 0.8),
    );
    ctx.stroke();
  }
  ctx.restore();
}

const roughRectPathCache = new Map<string, readonly [Path2D, Path2D]>();

function getCachedRoughRectPaths(w: number, h: number, seed: number): readonly [Path2D, Path2D] {
  const rw = Math.round(w * 2) / 2;
  const rh = Math.round(h * 2) / 2;
  const key = `${rw}x${rh}:${seed}:${activeRoughScale.toFixed(2)}`;
  const cached = roughRectPathCache.get(key);
  if (cached) return cached;
  if (roughRectPathCache.size >= 512) roughRectPathCache.clear();
  const passes: [Path2D, Path2D] = [new Path2D(), new Path2D()];
  const sides: readonly [number, number, number, number, number][] = [
    [0, 0, rw, 0, seed + 1],
    [rw, 0, rw, rh, seed + 2],
    [rw, rh, 0, rh, seed + 3],
    [0, rh, 0, 0, seed + 4],
  ];
  for (let pass = 0; pass < 2; pass++) {
    const p = passes[pass]!;
    const j = pass === 0 ? 1 : 0.65;
    for (const [x1, y1, x2, y2, s] of sides) {
      const mx = (x1 + x2) / 2 + seededJitter(s, 1 + pass * 3, 1.8 * j);
      const my = (y1 + y2) / 2 + seededJitter(s, 2 + pass * 3, 1.8 * j);
      p.moveTo(x1 + seededJitter(s, 3 + pass, 0.8), y1 + seededJitter(s, 4 + pass, 0.8));
      p.quadraticCurveTo(
        mx,
        my,
        x2 + seededJitter(s, 5 + pass, 0.8),
        y2 + seededJitter(s, 6 + pass, 0.8),
      );
    }
  }
  roughRectPathCache.set(key, passes);
  return passes;
}

function drawRoughRect(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
  seed: number,
  fill?: string,
  strokeWidth = 1.6,
) {
  ctx.save();
  if (fill) {
    ctx.fillStyle = fill;
    ctx.beginPath();
    ctx.roundRect(x + 1, y + 1, Math.max(2, w - 2), Math.max(2, h - 2), 3);
    ctx.fill();
  }
  const [pass0, pass1] = getCachedRoughRectPaths(w, h, seed);
  ctx.translate(x, y);
  ctx.lineCap = 'round';
  ctx.lineJoin = 'round';
  ctx.lineWidth = strokeWidth;
  ctx.stroke(pass0);
  ctx.lineWidth = strokeWidth * 0.72;
  ctx.stroke(pass1);
  ctx.restore();
}

function drawRoughDiamond(
  ctx: CanvasRenderingContext2D,
  cx: number,
  cy: number,
  rx: number,
  ry: number,
  seed: number,
  strokeWidth = 1.65,
) {
  drawRoughLine(ctx, cx, cy - ry, cx + rx, cy, seed + 1, strokeWidth);
  drawRoughLine(ctx, cx + rx, cy, cx, cy + ry, seed + 2, strokeWidth);
  drawRoughLine(ctx, cx, cy + ry, cx - rx, cy, seed + 3, strokeWidth);
  drawRoughLine(ctx, cx - rx, cy, cx, cy - ry, seed + 4, strokeWidth);
}

function drawRoughEllipse(
  ctx: CanvasRenderingContext2D,
  cx: number,
  cy: number,
  rx: number,
  ry: number,
  seed: number,
  fill?: string,
  strokeWidth = 1.6,
) {
  ctx.save();
  if (fill) {
    ctx.fillStyle = fill;
    ctx.beginPath();
    ctx.ellipse(cx, cy, Math.max(2, rx), Math.max(2, ry), 0, 0, Math.PI * 2);
    ctx.fill();
  }
  for (let pass = 0; pass < 2; pass++) {
    ctx.lineWidth = pass === 0 ? strokeWidth : strokeWidth * 0.7;
    ctx.beginPath();
    ctx.ellipse(
      cx + seededJitter(seed, pass + 1, 0.9),
      cy + seededJitter(seed, pass + 4, 0.9),
      Math.max(2, rx + seededJitter(seed, pass + 7, 1.1)),
      Math.max(2, ry + seededJitter(seed, pass + 9, 1.1)),
      seededJitter(seed, pass + 11, 0.03),
      0,
      Math.PI * 2,
    );
    ctx.stroke();
  }
  ctx.restore();
}

function drawCurvedArrow(
  ctx: CanvasRenderingContext2D,
  sx: number,
  sy: number,
  cx: number,
  cy: number,
  ex: number,
  ey: number,
  color: string,
  seed: number,
  progress = 1,
) {
  const clamped = Math.max(0.05, Math.min(1, progress));
  const steps = 28;
  const maxStep = Math.max(1, Math.round(steps * clamped));
  ctx.save();
  ctx.strokeStyle = color;
  ctx.lineCap = 'round';
  ctx.lineJoin = 'round';

  for (let pass = 0; pass < 2; pass++) {
    ctx.lineWidth = pass === 0 ? 1.95 : 1.15;
    ctx.globalAlpha = pass === 0 ? 0.94 : 0.62;
    ctx.beginPath();
    for (let i = 0; i <= maxStep; i++) {
      const u = i / steps;
      const inv = 1 - u;
      const px =
        inv * inv * sx +
        2 * inv * u * (cx + seededJitter(seed, pass + 2, 2.2)) +
        u * u * ex +
        seededJitter(seed, i + pass * 31, 0.45);
      const py =
        inv * inv * sy +
        2 * inv * u * (cy + seededJitter(seed, pass + 5, 2.2)) +
        u * u * ey +
        seededJitter(seed, i + pass * 17, 0.45);
      if (i === 0) ctx.moveTo(px, py);
      else ctx.lineTo(px, py);
    }
    ctx.stroke();
  }

  if (clamped > 0.82) {
    const u = clamped;
    const prev = Math.max(0, u - 0.08);
    const pt = (k: number) => ({
      x: (1 - k) * (1 - k) * sx + 2 * (1 - k) * k * cx + k * k * ex,
      y: (1 - k) * (1 - k) * sy + 2 * (1 - k) * k * cy + k * k * ey,
    });
    const tip = pt(u);
    const tail = pt(prev);
    const angle = Math.atan2(tip.y - tail.y, tip.x - tail.x);
    const wing = 8.5;
    ctx.globalAlpha = 0.96;
    ctx.lineWidth = 1.85;
    ctx.beginPath();
    ctx.moveTo(tip.x - Math.cos(angle - 0.48) * wing, tip.y - Math.sin(angle - 0.48) * wing);
    ctx.lineTo(tip.x, tip.y);
    ctx.lineTo(tip.x - Math.cos(angle + 0.48) * wing, tip.y - Math.sin(angle + 0.48) * wing);
    ctx.stroke();
  }
  ctx.restore();
}

function drawCommentPin(
  ctx: CanvasRenderingContext2D,
  px: number,
  py: number,
  badge: string,
  fill: string,
  ink: string,
  seed: number,
) {
  ctx.save();
  const cx = px;
  const cy = py - 21;
  const r = 11.5;
  ctx.fillStyle = fill;
  ctx.strokeStyle = ink;
  ctx.lineWidth = 1.65;
  ctx.beginPath();
  ctx.arc(cx, cy, r, Math.PI * 0.78, Math.PI * 0.22, false);
  ctx.lineTo(px, py - 2);
  ctx.closePath();
  ctx.fill();
  ctx.stroke();
  drawRoughEllipse(ctx, cx, cy, r - 0.5, r - 0.5, seed, undefined, 1.15);
  ctx.fillStyle = '#ffffff';
  ctx.font = '700 11.5px Excalifont, Virgil, "Comic Sans MS", cursive, sans-serif';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText(badge, cx, cy + 0.5);
  ctx.restore();
}

function drawCurlyBrace(
  ctx: CanvasRenderingContext2D,
  x: number,
  yTop: number,
  yBottom: number,
  dir: 1 | -1,
  color: string,
  seed: number,
) {
  const top = Math.min(yTop, yBottom);
  const bot = Math.max(yTop, yBottom);
  const mid = (top + bot) / 2;
  const w = 8.5 * dir;
  ctx.save();
  ctx.strokeStyle = color;
  ctx.lineCap = 'round';
  ctx.lineJoin = 'round';
  for (let pass = 0; pass < 2; pass++) {
    ctx.lineWidth = pass === 0 ? 1.85 : 1.1;
    ctx.globalAlpha = pass === 0 ? 0.95 : 0.58;
    const jx = seededJitter(seed, pass + 1, 0.75);
    ctx.beginPath();
    ctx.moveTo(x + jx, top);
    ctx.quadraticCurveTo(x + w, top, x + w * 0.85, top + (mid - top) * 0.45);
    ctx.quadraticCurveTo(x + w * 0.85, mid, x + w * 1.65, mid);
    ctx.quadraticCurveTo(x + w * 0.85, mid, x + w * 0.85, bot - (bot - mid) * 0.45);
    ctx.quadraticCurveTo(x + w, bot, x + jx, bot);
    ctx.stroke();
  }
  ctx.restore();
}

function drawRegistrationCross(
  ctx: CanvasRenderingContext2D,
  cx: number,
  cy: number,
  color: string,
  seed: number,
) {
  ctx.save();
  ctx.strokeStyle = color;
  drawRoughEllipse(ctx, cx, cy, 6.5, 6.5, seed, undefined, 1.35);
  drawRoughLine(ctx, cx - 9.5, cy, cx + 9.5, cy, seed + 2, 1.25);
  drawRoughLine(ctx, cx, cy - 9.5, cx, cy + 9.5, seed + 5, 1.25);
  ctx.restore();
}

function drawComponentDiamond(
  ctx: CanvasRenderingContext2D,
  cx: number,
  cy: number,
  isMain: boolean,
  color: string,
  fill: string,
  seed: number,
) {
  ctx.save();
  ctx.strokeStyle = color;
  if (isMain) {
    const s = 5.4;
    for (const [ox, oy] of [
      [0, -s],
      [s, 0],
      [0, s],
      [-s, 0],
    ] as const) {
      ctx.fillStyle = fill;
      ctx.beginPath();
      ctx.moveTo(cx + ox, cy + oy - 3.6);
      ctx.lineTo(cx + ox + 3.6, cy + oy);
      ctx.lineTo(cx + ox, cy + oy + 3.6);
      ctx.lineTo(cx + ox - 3.6, cy + oy);
      ctx.closePath();
      ctx.fill();
      drawRoughDiamond(ctx, cx + ox, cy + oy, 3.8, 3.8, seed + ox + oy, 1.35);
    }
  } else {
    ctx.fillStyle = fill;
    ctx.beginPath();
    ctx.moveTo(cx, cy - 6.5);
    ctx.lineTo(cx + 6.5, cy);
    ctx.lineTo(cx, cy + 6.5);
    ctx.lineTo(cx - 6.5, cy);
    ctx.closePath();
    ctx.fill();
    drawRoughDiamond(ctx, cx, cy, 6.8, 6.8, seed, 1.45);
  }
  ctx.restore();
}

function rectIntersectionArea(a: Rect, b: Rect, pad = 0): number {
  const ox = Math.max(0, Math.min(a.right + pad, b.right) - Math.max(a.left - pad, b.left));
  const oy = Math.max(0, Math.min(a.bottom + pad, b.bottom) - Math.max(a.top - pad, b.top));
  return ox * oy;
}

function clampPropCoord(v: number, size: number, max: number): number {
  return Math.max(2, Math.min(Math.max(2, max - size - 2), Math.round(v)));
}

interface CompactCardBudget {
  drawnCount: number;
  maxOnPlot: number;
  onOverflow: (lines: readonly string[], borderColor: string) => void;
}

let activeCompactCardBudget: CompactCardBudget | null = null;

function wrapLinesFullNoEllipsis(
  ctx: CanvasRenderingContext2D,
  inputLines: readonly string[],
  headerFontSize: number,
  bodyFontSize: number,
  maxInnerW: number,
): { text: string; isHeader: boolean }[] {
  const wrapped: { text: string; isHeader: boolean }[] = [];
  inputLines.forEach((rawLine, lineIdx) => {
    const line = rawLine.trim();
    if (!line) return;
    const isHeader = lineIdx === 0;
    ctx.font = isHeader
      ? `700 ${headerFontSize}px Excalifont, Virgil, "Comic Sans MS", cursive, sans-serif`
      : `600 ${bodyFontSize}px Excalifont, Virgil, "Comic Sans MS", cursive, sans-serif`;
    if (ctx.measureText(line).width <= maxInnerW) {
      wrapped.push({ text: line, isHeader });
      return;
    }
    const hasSpaces = line.includes(' ');
    const tokens = hasSpaces ? line.split(/\s+/) : [...line];
    const joiner = hasSpaces ? ' ' : '';
    let cur = '';
    const flushLongToken = (tok: string) => {
      let chunk = '';
      for (const ch of tok) {
        const cand = `${chunk}${ch}`;
        if (chunk && ctx.measureText(cand).width > maxInnerW) {
          wrapped.push({ text: chunk, isHeader });
          chunk = ch;
        } else {
          chunk = cand;
        }
      }
      cur = chunk;
    };
    for (const tok of tokens) {
      if (ctx.measureText(tok).width > maxInnerW) {
        if (cur) {
          wrapped.push({ text: cur, isHeader });
          cur = '';
        }
        flushLongToken(tok);
        continue;
      }
      const next = cur ? `${cur}${joiner}${tok}` : tok;
      if (cur && ctx.measureText(next).width > maxInnerW) {
        wrapped.push({ text: cur, isHeader });
        cur = tok;
      } else {
        cur = next;
      }
    }
    if (cur) {
      wrapped.push({ text: cur, isHeader });
    }
  });
  return wrapped;
}

function drawPlotCalloutCard(
  ctx: CanvasRenderingContext2D,
  lines: string[],
  anchorX: number,
  anchorY: number,
  canvasW: number,
  canvasH: number,
  borderColor: string,
  bgColor: string,
  inkColor: string,
  seed: number,
  compact: boolean,
  softBlocked: Rect[] = [],
  hardBlocked: Rect[] = [],
): Rect {
  if (
    compact &&
    activeCompactCardBudget &&
    activeCompactCardBudget.drawnCount >= activeCompactCardBudget.maxOnPlot
  ) {
    activeCompactCardBudget.onOverflow(lines, borderColor);
    return { left: anchorX, top: anchorY, right: anchorX, bottom: anchorY };
  }

  const passes = compact
    ? [
        {
          fontSize: 11.5,
          bodyFontSize: 11.5,
          lineGap: 3,
          padX: 6.5,
          padY: 4.5,
          maxW: Math.min(canvasW - 10, 292),
          gridStep: 6,
        },
        {
          fontSize: 11.5,
          bodyFontSize: 11.5,
          lineGap: 2.5,
          padX: 5.5,
          padY: 4,
          maxW: Math.min(canvasW - 10, 236),
          gridStep: 4,
        },
      ]
    : [
        {
          fontSize: 12.2,
          bodyFontSize: 11.6,
          lineGap: 4,
          padX: 8.5,
          padY: 6,
          maxW: Math.min(canvasW - 16, 384),
          gridStep: 10,
        },
        {
          fontSize: 11.6,
          bodyFontSize: 11.5,
          lineGap: 3.2,
          padX: 7,
          padY: 5,
          maxW: Math.min(canvasW - 14, 312),
          gridStep: 6,
        },
      ];

  ctx.save();
  let chosenPass = passes[0]!;
  let chosenWrapped: { text: string; isHeader: boolean }[] = [];
  let chosenBoxW = 120;
  let chosenBoxH = 36;
  let chosenX = 6;
  let chosenY = 6;
  let chosenBestHard = Infinity;

  const evaluateLayout = (
    pass: (typeof passes)[number],
    sourceLines: readonly string[],
  ): {
    wrapped: { text: string; isHeader: boolean }[];
    boxW: number;
    boxH: number;
    bestX: number;
    bestY: number;
    bestHard: number;
  } => {
    const { fontSize, bodyFontSize, lineGap, padX, padY } = pass;
    const lineH = Math.ceil(fontSize + lineGap);
    const maxBoxW = Math.max(96, pass.maxW);
    const maxInnerW = maxBoxW - padX * 2 - 4;
    const wrapped = wrapLinesFullNoEllipsis(ctx, sourceLines, fontSize, bodyFontSize, maxInnerW);
    const textW = Math.max(
      ...wrapped.map((item) => {
        ctx.font = item.isHeader
          ? `700 ${fontSize}px Excalifont, Virgil, "Comic Sans MS", cursive, sans-serif`
          : `600 ${bodyFontSize}px Excalifont, Virgil, "Comic Sans MS", cursive, sans-serif`;
        return ctx.measureText(item.text).width;
      }),
      72,
    );
    const boxW = Math.min(maxBoxW, Math.ceil(textW + padX * 2 + 4));
    const boxH = Math.max(24, wrapped.length * lineH + padY * 2);
    const margin = compact ? 4 : 6;
    const preferLeft = anchorX > canvasW * 0.54;
    const clampX = (cx: number) =>
      Math.max(margin, Math.min(Math.max(margin, canvasW - boxW - margin), Math.round(cx)));
    const clampY = (cy: number) =>
      Math.max(margin, Math.min(Math.max(margin, canvasH - boxH - margin), Math.round(cy)));
    const rightX = clampX(anchorX + 18);
    const leftX = clampX(anchorX - boxW - 18);
    const midX = clampX(anchorX - boxW * 0.5);
    const midY = clampY(anchorY - boxH * 0.5);
    const aboveY = clampY(anchorY - boxH - 22);
    const belowY = clampY(anchorY + 20);
    const primaryX = preferLeft ? leftX : rightX;
    const secondaryX = preferLeft ? rightX : leftX;
    const candidates: [number, number][] = [
      [
        primaryX,
        Math.abs(primaryX - anchorX) < 16 ? (anchorY > canvasH * 0.52 ? aboveY : belowY) : midY,
      ],
      [primaryX, aboveY],
      [primaryX, belowY],
      [secondaryX, midY],
      [secondaryX, aboveY],
      [secondaryX, belowY],
      [midX, clampY(anchorY - boxH - 54)],
      [midX, clampY(anchorY + 52)],
      [margin, margin],
      [Math.max(margin, canvasW - boxW - margin), margin],
      [margin, Math.max(margin, canvasH - boxH - margin)],
      [Math.max(margin, canvasW - boxW - margin), Math.max(margin, canvasH - boxH - margin)],
    ];
    const stepX = Math.max(pass.gridStep, Math.ceil(Math.max(1, canvasW - boxW - margin * 2) / 14));
    const stepY = Math.max(pass.gridStep, Math.ceil(Math.max(1, canvasH - boxH - margin * 2) / 12));
    for (let gy = margin; gy <= canvasH - boxH - margin; gy += stepY) {
      for (let gx = margin; gx <= canvasW - boxW - margin; gx += stepX) {
        candidates.push([gx, gy]);
      }
    }

    let bestX = candidates[0]![0];
    let bestY = candidates[0]![1];
    let bestHard = Infinity;
    let bestScore = Infinity;
    for (let c = 0; c < candidates.length; c++) {
      const [cx, cy] = candidates[c]!;
      const cand: Rect = { left: cx, top: cy, right: cx + boxW, bottom: cy + boxH };
      let hardArea = 0;
      for (const hb of hardBlocked) {
        hardArea += rectIntersectionArea(cand, hb, 2);
      }
      let softArea = 0;
      for (const sb of softBlocked) {
        softArea += rectIntersectionArea(cand, sb, 2);
      }
      const dist = Math.hypot(cx + boxW * 0.5 - anchorX, cy + boxH * 0.5 - anchorY);
      const score = hardArea * 1_000_000 + softArea * 3500 + dist * 0.45 + (c < 8 ? 0 : 12);
      if (score < bestScore) {
        bestScore = score;
        bestHard = hardArea;
        bestX = cx;
        bestY = cy;
        if (hardArea === 0 && softArea === 0 && (c < 8 || dist < 80)) break;
      }
    }
    return { wrapped, boxW, boxH, bestX, bestY, bestHard };
  };

  for (let pIdx = 0; pIdx < passes.length; pIdx++) {
    const pass = passes[pIdx]!;
    const layout = evaluateLayout(pass, lines);
    if (layout.boxH > canvasH - 8 && pIdx < passes.length - 1) continue;
    chosenPass = pass;
    chosenWrapped = layout.wrapped;
    chosenBoxW = layout.boxW;
    chosenBoxH = layout.boxH;
    chosenX = layout.bestX;
    chosenY = layout.bestY;
    chosenBestHard = layout.bestHard;
    if (layout.bestHard === 0 && layout.boxH <= canvasH - 8) break;
  }

  // On compact viewports, never allow a full card to overlap pinned tags, sprites, or other cards:
  // move the full sentence to the caption strip under the plot and keep at most a short clean tag on-plot.
  if (compact && activeCompactCardBudget && (chosenBestHard > 0 || chosenBoxH > canvasH * 0.58)) {
    activeCompactCardBudget.onOverflow(lines, borderColor);
    const rawHead = (lines[0] ?? '').trim();
    const shortTag = rawHead.split(/\s*(?:·|—|→|:|：)\s*/)[0]?.trim() || rawHead;
    const tagPass = {
      fontSize: 11.5,
      bodyFontSize: 11.5,
      lineGap: 2.5,
      padX: 6,
      padY: 3.5,
      maxW: Math.min(canvasW - 10, 176),
      gridStep: 4,
    };
    const tagLayout = shortTag ? evaluateLayout(tagPass, [shortTag]) : undefined;
    if (!tagLayout || tagLayout.bestHard > 0) {
      ctx.restore();
      return { left: anchorX, top: anchorY, right: anchorX, bottom: anchorY };
    }
    chosenPass = tagPass;
    chosenWrapped = tagLayout.wrapped;
    chosenBoxW = tagLayout.boxW;
    chosenBoxH = tagLayout.boxH;
    chosenX = tagLayout.bestX;
    chosenY = tagLayout.bestY;
  }

  const { fontSize, bodyFontSize, lineGap, padX, padY } = chosenPass;
  const lineH = Math.ceil(fontSize + lineGap);
  const x = chosenX;
  const y = chosenY;
  const boxW = chosenBoxW;
  const boxH = chosenBoxH;

  ctx.strokeStyle = borderColor;
  drawRoughRect(ctx, x, y, boxW, boxH, seed, bgColor, 1.65);
  ctx.fillStyle = borderColor;
  ctx.fillRect(x + 2, y + 2, 3.5, Math.max(4, boxH - 4));
  ctx.fillStyle = inkColor;
  ctx.textBaseline = 'middle';
  ctx.textAlign = 'left';
  for (let i = 0; i < chosenWrapped.length; i++) {
    const item = chosenWrapped[i]!;
    ctx.font = item.isHeader
      ? `700 ${fontSize}px Excalifont, Virgil, "Comic Sans MS", cursive, sans-serif`
      : `600 ${bodyFontSize}px Excalifont, Virgil, "Comic Sans MS", cursive, sans-serif`;
    ctx.fillText(item.text, x + padX + 2, y + padY + lineH * (i + 0.5));
  }
  ctx.restore();
  const rect: Rect = { left: x, top: y, right: x + boxW, bottom: y + boxH };
  softBlocked.push(rect);
  hardBlocked.push(rect);
  if (compact && activeCompactCardBudget) {
    activeCompactCardBudget.drawnCount += 1;
  }
  return rect;
}

function fitSingleCompactLine(
  ctx: CanvasRenderingContext2D,
  raw: string,
  maxWidth: number,
  isHeader: boolean,
): { text: string; fontSize: number } {
  const sizes = [11.2, 10.5, 9.8, 9.1, 8.5];
  const weight = isHeader ? 700 : 600;
  for (const fs of sizes) {
    ctx.font = `${weight} ${fs}px Excalifont, Virgil, "Comic Sans MS", cursive, sans-serif`;
    if (ctx.measureText(raw).width <= maxWidth) {
      return { text: raw, fontSize: fs };
    }
  }
  const fs = 8.5;
  ctx.font = `${weight} ${fs}px Excalifont, Virgil, "Comic Sans MS", cursive, sans-serif`;
  let clipped = raw;
  while (clipped.length > 8 && ctx.measureText(`${clipped}…`).width > maxWidth) {
    clipped = clipped.slice(0, -1).trimEnd();
  }
  return { text: `${clipped}…`, fontSize: fs };
}

function drawCompactPhoneSpriteCard(
  ctx: CanvasRenderingContext2D,
  cardLines: readonly string[],
  anchorX: number,
  anchorY: number,
  canvasW: number,
  canvasH: number,
  borderColor: string,
  bgColor: string,
  inkColor: string,
  seed: number,
  spriteSrc: string,
  onSpriteReady: () => void,
  softBlocked: Rect[] = [],
  hardBlocked: Rect[] = [],
): { rect: Rect; spriteX: number; spriteY: number; spriteSize: number } {
  const spriteSize = 24;
  const padX = 6;
  const padY = 5;
  const spriteGap = 5;
  const maxBoxW = Math.max(156, Math.min(canvasW - 8, 314));
  const maxTextW = Math.max(92, maxBoxW - padX * 2 - spriteSize - spriteGap - 4);

  ctx.save();
  const fitted = cardLines.map((ln, idx) => fitSingleCompactLine(ctx, ln, maxTextW, idx === 0));
  const maxLineW = Math.max(
    84,
    ...fitted.map((item, idx) => {
      ctx.font = `${idx === 0 ? 700 : 600} ${item.fontSize}px Excalifont, Virgil, "Comic Sans MS", cursive, sans-serif`;
      return ctx.measureText(item.text).width;
    }),
  );

  const boxW = Math.min(
    maxBoxW,
    Math.max(146, Math.ceil(maxLineW + padX * 2 + spriteSize + spriteGap + 4)),
  );
  const lineH = 14;
  const boxH = Math.max(42, lineH * Math.max(2, fitted.length) + padY * 2);
  const margin = 4;
  const clampX = (cx: number) =>
    Math.max(margin, Math.min(Math.max(margin, canvasW - boxW - margin), Math.round(cx)));
  const clampY = (cy: number) =>
    Math.max(margin, Math.min(Math.max(margin, canvasH - boxH - margin), Math.round(cy)));

  const candidates: [number, number][] = [
    [clampX(anchorX - boxW * 0.5), clampY(anchorY - boxH - 18)],
    [clampX(anchorX - boxW * 0.5), clampY(anchorY + 18)],
    [margin + 2, margin + 2],
    [Math.max(margin, canvasW - boxW - margin - 2), margin + 2],
    [margin + 2, Math.max(margin, canvasH - boxH - margin - 2)],
    [Math.max(margin, canvasW - boxW - margin - 2), Math.max(margin, canvasH - boxH - margin - 2)],
  ];
  const stepX = Math.max(8, Math.ceil(Math.max(1, canvasW - boxW - margin * 2) / 10));
  const stepY = Math.max(8, Math.ceil(Math.max(1, canvasH - boxH - margin * 2) / 10));
  for (let gy = margin; gy <= canvasH - boxH - margin; gy += stepY) {
    for (let gx = margin; gx <= canvasW - boxW - margin; gx += stepX) {
      candidates.push([gx, gy]);
    }
  }

  let bestX = candidates[0]![0];
  let bestY = candidates[0]![1];
  let bestScore = Infinity;
  for (let c = 0; c < candidates.length; c++) {
    const [cx, cy] = candidates[c]!;
    const cand: Rect = { left: cx, top: cy, right: cx + boxW, bottom: cy + boxH };
    let hardArea = 0;
    for (const hb of hardBlocked) {
      hardArea += rectIntersectionArea(cand, hb, 2);
    }
    let softArea = 0;
    for (const sb of softBlocked) {
      softArea += rectIntersectionArea(cand, sb, 2);
    }
    const dist = Math.hypot(cx + boxW * 0.5 - anchorX, cy + boxH * 0.5 - anchorY);
    const score = hardArea * 1_000_000 + softArea * 1200 + dist * 0.4 + (c < 6 ? 0 : 10);
    if (score < bestScore) {
      bestScore = score;
      bestX = cx;
      bestY = cy;
      if (hardArea === 0 && softArea === 0 && c < 6) break;
    }
  }

  ctx.strokeStyle = borderColor;
  drawRoughRect(ctx, bestX, bestY, boxW, boxH, seed, bgColor, 1.65);
  ctx.fillStyle = borderColor;
  ctx.fillRect(bestX + 2, bestY + 2, 3.5, Math.max(4, boxH - 4));

  const spriteX = bestX + padX + 2;
  const spriteY = bestY + Math.round((boxH - spriteSize) * 0.5);
  const spriteFile = spriteSrc.replace(/^\/decorative\/excalidraw\//, '');
  const spriteImg = getLibrarySprite(spriteFile, onSpriteReady);
  if (spriteImg && spriteImg.naturalWidth > 0) {
    drawSpriteContained(ctx, spriteImg, spriteX, spriteY, spriteSize, spriteSize);
  }

  const textX = spriteX + spriteSize + spriteGap;
  ctx.fillStyle = inkColor;
  ctx.textBaseline = 'middle';
  ctx.textAlign = 'left';
  fitted.forEach((item, idx) => {
    ctx.font = `${idx === 0 ? 700 : 600} ${item.fontSize}px Excalifont, Virgil, "Comic Sans MS", cursive, sans-serif`;
    ctx.fillText(item.text, textX, bestY + padY + lineH * (idx + 0.5));
  });
  ctx.restore();

  const rect: Rect = { left: bestX, top: bestY, right: bestX + boxW, bottom: bestY + boxH };
  softBlocked.push(rect);
  hardBlocked.push(rect);
  if (activeCompactCardBudget) {
    activeCompactCardBudget.drawnCount += 1;
  }
  return { rect, spriteX, spriteY, spriteSize };
}

function measureSketchPill(
  ctx: CanvasRenderingContext2D,
  text: string,
  fontSize = 11.5,
): { w: number; h: number } {
  const safeFont = Math.max(11.5, fontSize);
  ctx.save();
  ctx.font = `600 ${safeFont}px Excalifont, Virgil, "Comic Sans MS", cursive, sans-serif`;
  const padX = 7;
  const h = Math.ceil(safeFont + 9);
  const w = Math.ceil(ctx.measureText(text).width + padX * 2);
  ctx.restore();
  return { w, h };
}

function drawSketchPill(
  ctx: CanvasRenderingContext2D,
  text: string,
  x: number,
  y: number,
  borderColor: string,
  textColor: string,
  bgColor: string,
  fontSize = 11.5,
): Rect {
  const safeFont = Math.max(11.5, fontSize);
  ctx.save();
  ctx.font = `600 ${safeFont}px Excalifont, Virgil, "Comic Sans MS", cursive, sans-serif`;
  const padX = 7;
  const h = safeFont + 9;
  const w = Math.ceil(ctx.measureText(text).width + padX * 2);
  const rx = Math.round(x);
  const ry = Math.round(y);
  ctx.fillStyle = bgColor;
  ctx.strokeStyle = borderColor;
  ctx.lineWidth = 1.25;
  ctx.beginPath();
  ctx.roundRect(rx, ry, w, h, 5);
  ctx.fill();
  ctx.stroke();
  ctx.fillStyle = textColor;
  ctx.textBaseline = 'middle';
  ctx.fillText(text, rx + padX, ry + h / 2 + 0.5);
  ctx.restore();
  return { left: rx, top: ry, right: rx + w, bottom: ry + h };
}

function findWhitespaceRect(
  width: number,
  height: number,
  boxW: number,
  boxH: number,
  preferX: number,
  preferY: number,
  blocked: Rect[],
  stepX = 12,
  stepY = 10,
  pad = 3,
): { x: number; y: number } | undefined {
  let best: { x: number; y: number; score: number } | undefined;
  const maxY = height - boxH - 6;
  const maxX = width - boxW - 6;
  const sx = Math.max(stepX, Math.ceil(Math.max(1, maxX - 6) / 16));
  const sy = Math.max(stepY, Math.ceil(Math.max(1, maxY - 6) / 14));
  for (let y = 6; y <= maxY; y += sy) {
    for (let x = 6; x <= maxX; x += sx) {
      const candidate: Rect = { left: x, top: y, right: x + boxW, bottom: y + boxH };
      if (blocked.some((b) => rectOverlaps(candidate, b, pad))) continue;
      const score = Math.hypot(x + boxW / 2 - preferX, y + boxH / 2 - preferY);
      if (!best || score < best.score) best = { x, y, score };
    }
  }
  return best ? { x: best.x, y: best.y } : undefined;
}

function drawOrthogonalElbowArrow(
  ctx: CanvasRenderingContext2D,
  sx: number,
  sy: number,
  ex: number,
  ey: number,
  color: string,
  seed: number,
) {
  ctx.save();
  ctx.strokeStyle = color;
  ctx.lineCap = 'round';
  ctx.lineJoin = 'round';
  const midX = Math.round((sx + ex) / 2);
  const pts: [number, number][] = [
    [sx, sy],
    [midX, sy],
    [midX, ey],
    [ex, ey],
  ];
  for (let pass = 0; pass < 2; pass++) {
    ctx.lineWidth = pass === 0 ? 1.85 : 1.05;
    ctx.globalAlpha = pass === 0 ? 0.96 : 0.55;
    ctx.beginPath();
    pts.forEach(([px, py], i) => {
      const jx = px + seededJitter(seed, i + pass * 11, 0.55);
      const jy = py + seededJitter(seed + 5, i + pass * 13, 0.55);
      if (i === 0) ctx.moveTo(jx, jy);
      else ctx.lineTo(jx, jy);
    });
    ctx.stroke();
  }
  const dx = ex - midX;
  const dy = Math.abs(dx) > 2 ? 0 : ey - sy;
  const angle = Math.abs(dx) > 2 ? (dx >= 0 ? 0 : Math.PI) : dy >= 0 ? Math.PI / 2 : -Math.PI / 2;
  const wing = 8;
  ctx.globalAlpha = 0.98;
  ctx.lineWidth = 1.85;
  ctx.beginPath();
  ctx.moveTo(ex - Math.cos(angle - 0.5) * wing, ey - Math.sin(angle - 0.5) * wing);
  ctx.lineTo(ex, ey);
  ctx.lineTo(ex - Math.cos(angle + 0.5) * wing, ey - Math.sin(angle + 0.5) * wing);
  ctx.stroke();
  ctx.restore();
}

function planTierStamps(
  s: SetPieceScene,
  blockedIn: Rect[],
  highlighted: boolean,
): {
  placed: PlannedStamp[];
  counts: { rack: number; node: number; die: number; total: number };
} {
  const compact = s.width < 520;
  const seenSeries = new Set<string>();
  const tierLeaders: RichPoint[] = [];
  const ordered = [...s.frontier, ...s.points];
  const maxStamps = highlighted ? (compact ? 7 : 12) : compact ? 2 : 3;
  for (const p of ordered) {
    const series = shortHardware(p.name || p.hwKey);
    if (!series || seenSeries.has(series)) continue;
    seenSeries.add(series);
    tierLeaders.push(p);
    if (tierLeaders.length >= maxStamps) break;
  }

  const workingBlocked = [...blockedIn];
  const placed: PlannedStamp[] = [];
  const counts = { rack: 0, node: 0, die: 0, total: 0 };
  const stampW = highlighted ? 24 : 20;
  const stampH = highlighted ? 22 : 18;
  const radii = [24, 38, 54, 72, 92];
  const angles = [-0.65, -2.45, 0.55, 2.55, -1.57, 1.57, 0, Math.PI];

  for (const leader of tierLeaders) {
    const tier = classifyHardwareTier(leader);
    const lx = leader.x - s.left;
    const ly = leader.y - s.top;
    let chosen: Rect | undefined;

    for (const r of radii) {
      for (const ang of angles) {
        const cx = Math.round(
          Math.min(s.width - stampW - 6, Math.max(6, lx + Math.cos(ang) * r - stampW / 2)),
        );
        const cy = Math.round(
          Math.min(s.height - stampH - 6, Math.max(6, ly + Math.sin(ang) * r - stampH / 2)),
        );
        const rect: Rect = { left: cx, top: cy, right: cx + stampW, bottom: cy + stampH };
        if (!workingBlocked.some((b) => rectOverlaps(rect, b, 2))) {
          chosen = rect;
          break;
        }
      }
      if (chosen) break;
    }

    if (!chosen) {
      const ws =
        findWhitespaceRect(s.width, s.height, stampW, stampH, lx, ly, workingBlocked, 10, 10, 2) ??
        findWhitespaceRect(s.width, s.height, stampW, stampH, lx, ly, workingBlocked, 8, 8, 0);
      if (ws) {
        chosen = { left: ws.x, top: ws.y, right: ws.x + stampW, bottom: ws.y + stampH };
      }
    }

    if (!chosen) continue;
    workingBlocked.push(chosen);
    placed.push({ leader, tier, rect: chosen });
    counts[tier] += 1;
    counts.total += 1;
  }

  return { placed, counts };
}

function drawLibraryStampGlyph(
  ctx: CanvasRenderingContext2D,
  tier: HardwareTier,
  cx: number,
  cy: number,
  scale: number,
  stroke: string,
  fill: string,
  seed: number,
  onSpriteReady?: () => void,
) {
  ctx.save();
  const isBlueprint = document.documentElement.dataset.excalidrawPaper === 'blueprint';
  if (!isBlueprint) {
    const spriteName =
      tier === 'rack'
        ? 'architecture-db.webp'
        : tier === 'node'
          ? 'sysdesign-cloud.webp'
          : 'hardware-chip.webp';
    const sprite = getLibrarySprite(spriteName, onSpriteReady);
    const boxW = Math.max(25, 25 * scale);
    const boxH = Math.max(25, 25 * scale);
    if (drawSpriteContained(ctx, sprite, cx - boxW * 0.5, cy - boxH * 0.5, boxW, boxH, 0.96)) {
      ctx.restore();
      return;
    }
  }
  ctx.strokeStyle = stroke;
  if (tier === 'rack') {
    const rx = 9 * scale;
    const ry = 3.4 * scale;
    const h = 12 * scale;
    ctx.fillStyle = fill;
    ctx.beginPath();
    ctx.rect(cx - rx, cy - h / 2, rx * 2, h);
    ctx.fill();
    drawRoughEllipse(ctx, cx, cy - h / 2, rx, ry, seed + 1, fill, 1.35);
    drawRoughLine(ctx, cx - rx, cy - h / 2, cx - rx, cy + h / 2, seed + 3, 1.35);
    drawRoughLine(ctx, cx + rx, cy - h / 2, cx + rx, cy + h / 2, seed + 4, 1.35);
    ctx.beginPath();
    ctx.ellipse(cx, cy + h / 2, rx, ry, 0, 0, Math.PI);
    ctx.lineWidth = 1.35;
    ctx.stroke();
    ctx.beginPath();
    ctx.ellipse(cx, cy, rx * 0.96, ry * 0.85, 0, 0.12, Math.PI - 0.12);
    ctx.lineWidth = 1.05;
    ctx.stroke();
  } else if (tier === 'node') {
    const w = 18 * scale;
    const bladeH = 4.3 * scale;
    for (let row = -1; row <= 1; row++) {
      const by = cy + row * (bladeH + 1.4 * scale) - bladeH / 2;
      drawRoughRect(ctx, cx - w / 2, by, w, bladeH, seed + row * 7, fill, 1.25);
      ctx.fillStyle = stroke;
      ctx.beginPath();
      ctx.arc(cx - w / 2 + 3 * scale, by + bladeH / 2, 1.1 * scale, 0, Math.PI * 2);
      ctx.fill();
    }
  } else {
    const s = 12 * scale;
    drawRoughRect(ctx, cx - s / 2, cy - s / 2, s, s, seed + 2, fill, 1.35);
    drawRoughRect(ctx, cx - s * 0.24, cy - s * 0.24, s * 0.48, s * 0.48, seed + 9, undefined, 1);
    for (const off of [-0.3, 0, 0.3]) {
      const d = s * off;
      drawRoughLine(ctx, cx + d, cy - s / 2 - 2.6 * scale, cx + d, cy - s / 2, seed + 12, 1.1);
      drawRoughLine(ctx, cx + d, cy + s / 2, cx + d, cy + s / 2 + 2.6 * scale, seed + 14, 1.1);
      drawRoughLine(ctx, cx - s / 2 - 2.6 * scale, cy + d, cx - s / 2, cy + d, seed + 16, 1.1);
      drawRoughLine(ctx, cx + s / 2, cy + d, cx + s / 2 + 2.6 * scale, cy + d, seed + 18, 1.1);
    }
  }
  ctx.restore();
}

function drawLaserStream(
  ctx: CanvasRenderingContext2D,
  samples: { x: number; y: number }[],
  color: string,
  alpha = 1,
) {
  if (samples.length < 2 || alpha <= 0.02) return;
  ctx.save();
  ctx.lineCap = 'round';
  ctx.lineJoin = 'round';
  for (let i = 1; i < samples.length; i++) {
    const ratio = i / (samples.length - 1);
    const p0 = samples[i - 1]!;
    const p1 = samples[i]!;
    ctx.globalAlpha = alpha * ratio ** 1.55 * 0.88;
    ctx.strokeStyle = color;
    ctx.lineWidth = 1.4 + ratio * 4.2;
    ctx.beginPath();
    ctx.moveTo(p0.x, p0.y);
    ctx.lineTo(p1.x, p1.y);
    ctx.stroke();

    if (ratio > 0.55) {
      ctx.globalAlpha = alpha * (ratio - 0.5) * 1.3;
      ctx.strokeStyle = '#ffffff';
      ctx.lineWidth = 0.9 + ratio * 1.2;
      ctx.beginPath();
      ctx.moveTo(p0.x, p0.y);
      ctx.lineTo(p1.x, p1.y);
      ctx.stroke();
    }
  }
  const tip = samples.at(-1)!;
  ctx.globalAlpha = Math.min(1, alpha * 0.96);
  ctx.fillStyle = color;
  ctx.beginPath();
  ctx.arc(tip.x, tip.y, 4.2, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = '#ffffff';
  ctx.beginPath();
  ctx.arc(tip.x, tip.y, 1.8, 0, Math.PI * 2);
  ctx.fill();
  ctx.restore();
}

function drawCursorWithFlag(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  label: string,
  color: string,
  plotW = 9999,
) {
  ctx.save();
  ctx.translate(x, y);
  ctx.fillStyle = color;
  ctx.strokeStyle = '#ffffff';
  ctx.lineWidth = 1.4;
  ctx.beginPath();
  ctx.moveTo(0, 0);
  ctx.lineTo(0, 14);
  ctx.lineTo(4.2, 10.6);
  ctx.lineTo(7.4, 16.2);
  ctx.lineTo(9.8, 15);
  ctx.lineTo(6.6, 9.5);
  ctx.lineTo(11.4, 9.2);
  ctx.closePath();
  ctx.fill();
  ctx.stroke();

  ctx.font = '700 11.5px Excalifont, Virgil, sans-serif';
  const tw = Math.ceil(ctx.measureText(label).width);
  const pillW = tw + 10;
  const bx = x + 11 + pillW > plotW - 4 ? -(pillW + 4) : 11;
  const by = 11;
  ctx.fillStyle = color;
  ctx.beginPath();
  ctx.roundRect(bx, by, pillW, 17, 4);
  ctx.fill();
  ctx.strokeStyle = 'rgba(255,255,255,0.85)';
  ctx.lineWidth = 1;
  ctx.stroke();
  ctx.fillStyle = '#ffffff';
  ctx.textBaseline = 'middle';
  ctx.fillText(label, bx + 5, by + 8.5);
  ctx.restore();
}

function interpolatePolyline(points: RichPoint[], progress: number, left: number, top: number) {
  const local = points.map((p) => ({ x: p.x - left, y: p.y - top }));
  if (local.length === 0) return { tip: { x: 0, y: 0 }, tail: [] as { x: number; y: number }[] };
  if (local.length === 1) return { tip: local[0]!, tail: [local[0]!] };

  const lengths: number[] = [0];
  let total = 0;
  for (let i = 1; i < local.length; i++) {
    total += Math.hypot(local[i]!.x - local[i - 1]!.x, local[i]!.y - local[i - 1]!.y);
    lengths.push(total);
  }
  if (total < 1) return { tip: local[0]!, tail: local };

  const sampleAt = (u: number) => {
    const target = Math.max(0, Math.min(1, u)) * total;
    for (let i = 1; i < lengths.length; i++) {
      const prev = lengths[i - 1]!;
      const next = lengths[i]!;
      if (target <= next || i === lengths.length - 1) {
        const seg = Math.max(0.0001, next - prev);
        const f = (target - prev) / seg;
        return {
          x: local[i - 1]!.x + (local[i]!.x - local[i - 1]!.x) * f,
          y: local[i - 1]!.y + (local[i]!.y - local[i - 1]!.y) * f,
        };
      }
    }
    return local.at(-1)!;
  };

  const uEnd = Math.max(0.04, Math.min(1, progress));
  const uStart = Math.max(0, uEnd - 0.42);
  const tail: { x: number; y: number }[] = [];
  const samples = 18;
  for (let i = 0; i <= samples; i++) {
    tail.push(sampleAt(uStart + ((uEnd - uStart) * i) / samples));
  }
  return { tip: tail.at(-1)!, tail };
}

function segmentIntersection(
  a1: RichPoint,
  a2: RichPoint,
  b1: RichPoint,
  b2: RichPoint,
): { x: number; y: number } | undefined {
  const dax = a2.x - a1.x;
  const day = a2.y - a1.y;
  const dbx = b2.x - b1.x;
  const dby = b2.y - b1.y;
  const denom = dax * dby - day * dbx;
  if (Math.abs(denom) < 0.001) return undefined;
  const s = ((a1.x - b1.x) * dby - (a1.y - b1.y) * dbx) / denom;
  const u = ((a1.x - b1.x) * day - (a1.y - b1.y) * dax) / denom;
  if (s >= 0 && s <= 1 && u >= 0 && u <= 1) {
    return { x: a1.x + s * dax, y: a1.y + s * day };
  }
  return undefined;
}

function buildCompetingDuel(
  points: RichPoint[],
  left: number,
  top: number,
  now: number,
  reduced: boolean,
): DuelTrack | undefined {
  if (points.length < 3) return undefined;
  const bySeries = new Map<string, RichPoint[]>();
  for (const p of points) {
    const key = shortHardware(p.name || p.hwKey || 'Series');
    const list = bySeries.get(key) ?? [];
    list.push(p);
    bySeries.set(key, list);
  }
  const ranked = [...bySeries.entries()]
    .map(([name, pts]) => {
      const sorted = [...pts].sort((a, b) => a.x - b.x || a.y - b.y);
      const bestY = Math.min(...sorted.map((p) => p.y));
      return { name, sorted, bestY };
    })
    .filter((entry) => entry.sorted.length >= 2)
    .sort((a, b) => a.bestY - b.bestY);

  let seriesA: RichPoint[];
  let seriesB: RichPoint[];
  let seriesAName: string;
  let seriesBName: string;

  if (ranked.length >= 2) {
    seriesA = ranked[0]!.sorted;
    seriesAName = ranked[0]!.name;
    // Run the second collaborator in the opposite direction so the two laser
    // pointers cross each other along competing curves.
    seriesB = ranked[1]!.sorted.toReversed();
    seriesBName = ranked[1]!.name;
  } else {
    const sorted = [...points].sort((a, b) => a.x - b.x);
    seriesA = sorted.filter((_, idx) => idx % 2 === 0);
    seriesB = sorted.filter((_, idx) => idx % 2 === 1).toReversed();
    if (seriesA.length < 2 || seriesB.length < 2) return undefined;
    seriesAName = shortHardware(seriesA[0]!.name || 'Leader');
    seriesBName = shortHardware(seriesB[0]!.name || 'Challenger');
  }

  let crossing: { x: number; y: number } | undefined;
  for (let i = 1; i < seriesA.length && !crossing; i++) {
    for (let j = 1; j < seriesB.length && !crossing; j++) {
      crossing = segmentIntersection(seriesA[i - 1]!, seriesA[i]!, seriesB[j - 1]!, seriesB[j]!);
    }
  }

  const peakA = seriesA.reduce((best, p) => (p.y < best.y ? p : best), seriesA[0]!);
  const peakB = seriesB.reduce((best, p) => (p.y < best.y ? p : best), seriesB[0]!);
  const focusX = (crossing?.x ?? (peakA.x + peakB.x) / 2) - left;
  const focusY = (crossing?.y ?? (peakA.y + peakB.y) / 2) - top;

  let ratioTxt = '';
  if (peakA.rawY !== undefined && peakB.rawY !== undefined && peakA.rawY > 0 && peakB.rawY > 0) {
    const r = Math.max(peakA.rawY, peakB.rawY) / Math.min(peakA.rawY, peakB.rawY);
    if (Number.isFinite(r) && r >= 1.01) ratioTxt = `${r.toFixed(2)}×`;
  }

  const verdictEn = crossing
    ? `Crossover · ${seriesAName} × ${seriesBName}${ratioTxt ? ` (${ratioTxt} peak)` : ''}`
    : `${seriesAName} vs ${seriesBName}${ratioTxt ? ` · ${ratioTxt} peak` : ''}`;
  const verdictZh = crossing
    ? `交汇对决 · ${seriesAName} × ${seriesBName}${ratioTxt ? `（峰值 ${ratioTxt}）` : ''}`
    : `${seriesAName} 对比 ${seriesBName}${ratioTxt ? ` · 峰值 ${ratioTxt}` : ''}`;

  const duration = reduced ? 1 : 2200;
  return {
    seriesAName,
    seriesBName,
    seriesA,
    seriesB,
    crossX: focusX,
    crossY: focusY,
    verdictEn,
    verdictZh,
    startedAt: now,
    duration,
    holdUntil: now + (reduced ? 5000 : 4800),
  };
}

function makeToolIcon(pathD: string): SVGSVGElement {
  const svg = document.createElementNS(TOOL_SVG_NS, 'svg');
  svg.setAttribute('viewBox', '0 0 16 16');
  svg.setAttribute('width', '13');
  svg.setAttribute('height', '13');
  svg.setAttribute('aria-hidden', 'true');
  const p = document.createElementNS(TOOL_SVG_NS, 'path');
  p.setAttribute('d', pathD);
  p.setAttribute('fill', 'none');
  p.setAttribute('stroke', 'currentColor');
  p.setAttribute('stroke-width', '1.45');
  p.setAttribute('stroke-linecap', 'round');
  p.setAttribute('stroke-linejoin', 'round');
  svg.append(p);
  return svg;
}

function makeToolButton(
  id: string,
  iconPath: string,
  label: string,
  pressed: boolean,
  onClick: () => void,
  keyHint?: string,
): HTMLButtonElement {
  const btn = document.createElement('button');
  btn.type = 'button';
  btn.className = 'excalidraw-plot-tool';
  btn.dataset.excalidrawTool = id;
  btn.setAttribute('aria-pressed', String(pressed));
  btn.append(makeToolIcon(iconPath));
  const textSpan = document.createElement('span');
  textSpan.textContent = label;
  btn.append(textSpan);
  if (keyHint) {
    const kbd = document.createElement('kbd');
    kbd.textContent = keyHint;
    kbd.setAttribute('aria-hidden', 'true');
    btn.append(kbd);
  }
  const activate = (e: Event) => {
    e.stopPropagation();
    onClick();
  };
  btn.addEventListener('click', activate);
  btn.addEventListener('excalidraw-activate', activate);
  return btn;
}

export interface SetPieceController {
  toolbar: HTMLElement;
  overflowStripEl: HTMLElement;
  t2dBarEl: HTMLElement;
  phoneJumpEl: HTMLElement;
  reviewThreadEl: HTMLElement;
  updateScene: (scene: SetPieceScene, resetKneeReveal?: boolean) => void;
  clearScene: () => void;
  setPinnedPoint: (point?: RichPoint) => void;
  setHoveredPoint: (point?: RichPoint) => void;
  recordLaserHoverSample: (clientX: number, clientY: number) => void;
  dismissWelcomeHints: () => void;
  notifySeriesEraseOrRestore: (points: RichPoint[], mode: 'preview' | 'erase' | 'restore') => void;
  getRobotReactionState: () => RobotReactionState | undefined;
  syncRobotFrame: () => void;
  syncPhoneJumpPosition: (svgEl: SVGSVGElement) => void;
  snapshotGhost: (label: string, autoShow?: boolean) => void;
  snapshotOnionSheet: (label: string) => void;
  setEmptyZoom: (empty: boolean, bounds?: Rect) => void;
  getActiveCalloutRect: () => Rect | undefined;
  getProtectedScreenRects: () => Rect[];
  triggerGroupSelection: (points: RichPoint[], reason: 'toolbar' | 'pair' | 'zoom') => void;
  triggerLaserDuel: (reason: 'toolbar' | 'hover' | 'auto') => void;
  triggerReviewThread: (point?: RichPoint) => void;
  triggerOnionSkin: (reason: 'toolbar' | 'date') => void;
  triggerSnapGuides: (rowHint?: string) => void;
  triggerLibraryAudit: (frameworkHint?: string) => void;
  cycleSloppiness: () => void;
  triggerWelcomeHints: () => void;
  triggerTextToDiagram: (query?: string) => void;
  triggerEraserSweep: () => void;
  triggerThirdCollaborator: () => void;
  triggerSystemDesign: () => void;
  toggleLockSelection: () => void;
  toggleTieShrug: () => void;
  triggerMermaidPlot: () => void;
  triggerWireframeCode: (fromExportClick?: boolean) => void;
  triggerHoverLaser: () => void;
  triggerTwoPinDelta: () => void;
  triggerOutlierComment: () => void;
  triggerWorstFineDoodle: () => void;
  triggerSloppyPreset: () => void;
  triggerStrokePicker: () => void;
  triggerCanvasSwatch: () => void;
  triggerEmbedScene: () => void;
  triggerLiveRoom: () => void;
  triggerObsidianLib: () => void;
  triggerBoxesArrows: () => void;
  shiftViewportScroll: (dx: number, dy: number, sharedSeen?: WeakSet<object>) => void;
  syncActiveMomentCaption: (onlyStockBoundMoments?: boolean) => boolean;
  getActiveActorPose: (now?: number) => PlotActorPose | undefined;
  triggerRestingPulse: (
    collaboratorIndex: 0 | 1,
    fromScreenX: number,
    fromScreenY: number,
    target: RichPoint,
  ) => void;
  maybeHoverCrossover: (clientX: number, clientY: number) => void;
  syncLocale: () => void;
  destroy: () => void;
}

type CalloutToolId =
  | 'thread'
  | 'onion'
  | 'guides'
  | 'audit'
  | 'sloppiness'
  | 'hints'
  | 't2d'
  | 'eraser'
  | 'collab3'
  | 'sysdesign'
  | 'lockpin'
  | 'tieshrug'
  | 'mermaidplot'
  | 'wirecode'
  | 'hoverlaser'
  | 'twopin'
  | 'outlier'
  | 'worstfine'
  | 'sloppypreset'
  | 'strokepicker'
  | 'canvasswatch'
  | 'embedscene'
  | 'liveroom'
  | 'obsidianlib'
  | 'boxesarrows'
  | 'arrowbind'
  | 'eraserblock'
  | 'pluscomment'
  | 'hwstencils'
  | 'laserwand'
  | 'welcomescreen';

interface RealOnionPair {
  priorPxX: number;
  priorPxY: number;
  priorRawX: number;
  priorRawY: number;
  priorActualDate: string;
  curActualDate: string;
  live: RichPoint;
  deltaX: number;
  deltaY: number;
  pctY: number;
}

function fitOls(xs: number[], ys: number[]) {
  const n = xs.length;
  const mx = xs.reduce((a, b) => a + b, 0) / n;
  const my = ys.reduce((a, b) => a + b, 0) / n;
  let num = 0;
  let den = 0;
  for (let i = 0; i < n; i++) {
    const dx = xs[i]! - mx;
    num += dx * (ys[i]! - my);
    den += dx * dx;
  }
  const slope = Math.abs(den) > 1e-12 ? num / den : 0;
  const intercept = my - slope * mx;
  let sse = 0;
  for (let i = 0; i < n; i++) {
    const err = intercept + slope * xs[i]! - ys[i]!;
    sse += err * err;
  }
  return { intercept, slope, sse };
}

function fitAxisProjector(
  pairs: readonly { raw: number; px: number }[],
  minPx: number,
  maxPx: number,
): (raw: number) => number {
  if (pairs.length < 2) {
    const fallback = pairs[0]?.px ?? (minPx + maxPx) * 0.5;
    return () => Math.max(minPx, Math.min(maxPx, fallback));
  }
  const lin = fitOls(
    pairs.map((p) => p.raw),
    pairs.map((p) => p.px),
  );
  const allPositive = pairs.every((p) => p.raw > 0);
  if (allPositive) {
    const log = fitOls(
      pairs.map((p) => Math.log10(p.raw)),
      pairs.map((p) => p.px),
    );
    if (log.sse < lin.sse * 0.65) {
      return (raw: number) => {
        const val = raw > 0 ? log.intercept + log.slope * Math.log10(raw) : lin.intercept;
        return Math.max(minPx, Math.min(maxPx, val));
      };
    }
  }
  return (raw: number) => Math.max(minPx, Math.min(maxPx, lin.intercept + lin.slope * raw));
}

function isOverlayOrInteractiveTarget(target: EventTarget | null): boolean {
  if (
    document.querySelector(
      '[role="dialog"], .excalidraw-relay-board, .excalidraw-relay-dialog, .excalidraw-desk-dialog, [data-desk-line="palette"]',
    )
  ) {
    return true;
  }
  if (!(target instanceof HTMLElement)) return false;
  if (target.closest('[data-testid="excalidraw-plot-toolbar"]')) return false;
  return Boolean(
    target.closest(
      'button, a, input, select, textarea, summary, [role="button"], [role="checkbox"], [role="switch"], [role="combobox"], [role="listbox"], [role="option"], [role="slider"], [role="tab"], [role="menuitem"], [tabindex]:not([tabindex="-1"])',
    ),
  );
}

function medOfSortedWithFallback(arr: number[], fallback: number | undefined): number | undefined {
  if (arr.length === 0) return fallback;
  return arr.length % 2 === 1
    ? arr[(arr.length - 1) / 2]
    : (arr[arr.length / 2 - 1]! + arr[arr.length / 2]!) / 2;
}

export function createBoardSetPieces(options: {
  layer: HTMLElement;
  reduced: MediaQueryList;
  onStatus: (message: string, cue?: Cue) => void;
  getCastObstacles?: () => Rect[];
  getRobotScreenState?: () =>
    | { x: number; y: number; half: number; skeptical: boolean }
    | undefined;
  onOverlayLayoutChanged?: () => void;
  onUndoLegendShortcut?: () => { didUndo: boolean; label?: string } | undefined;
}): SetPieceController {
  const { layer, reduced, onStatus } = options;
  const canvas = document.createElement('canvas');
  canvas.className = 'excalidraw-board-canvas no-export';
  canvas.setAttribute('aria-hidden', 'true');
  layer.prepend(canvas);

  const propLayer = document.createElement('div');
  propLayer.className = 'excalidraw-prop-sprites no-export';
  propLayer.setAttribute('aria-hidden', 'true');
  propLayer.style.cssText = 'position:absolute;inset:0;pointer-events:none;overflow:hidden;';
  layer.append(propLayer);

  const tieBubbleEl = document.createElement('div');
  tieBubbleEl.className = 'excalidraw-tie-bubble no-export';
  tieBubbleEl.dataset.testid = 'excalidraw-tie-bubble';
  tieBubbleEl.hidden = true;
  layer.append(tieBubbleEl);

  const overflowStripEl = document.createElement('div');
  overflowStripEl.className = 'excalidraw-overflow-strip no-export';
  overflowStripEl.dataset.testid = 'excalidraw-overflow-strip';
  overflowStripEl.hidden = true;

  const toolbar = document.createElement('div');
  toolbar.className = 'excalidraw-plot-island no-export';
  toolbar.dataset.testid = 'excalidraw-plot-toolbar';
  toolbar.setAttribute('role', 'toolbar');

  const phoneJumpEl = document.createElement('div');
  phoneJumpEl.className = 'excalidraw-phone-jump-bar no-export';
  phoneJumpEl.dataset.testid = 'excalidraw-phone-jump-bar';

  const phoneToolsJumpBtn = document.createElement('button');
  phoneToolsJumpBtn.type = 'button';
  phoneToolsJumpBtn.className = 'excalidraw-phone-tools-jump no-export';
  phoneToolsJumpBtn.dataset.testid = 'excalidraw-phone-tools-jump';
  phoneToolsJumpBtn.hidden = true;
  const activatePhoneToolsSheet = (e: Event) => {
    e.stopPropagation();
    const nextOpen = toolbar.dataset.phoneSheet !== 'open';
    if (nextOpen) {
      toolbar.dataset.phoneSheet = 'open';
    } else {
      delete toolbar.dataset.phoneSheet;
    }
    phoneToolsJumpBtn.setAttribute('aria-expanded', String(nextOpen));
    syncPhoneJumpLabels();
    if (lastBoundSvg) {
      syncPhoneJumpPosition(lastBoundSvg);
    }
    const activeTool = toolbar.querySelector<HTMLButtonElement>(
      'button.excalidraw-plot-tool[tabindex="0"], button.excalidraw-plot-tool',
    );
    activeTool?.focus({ preventScroll: true });
  };
  phoneToolsJumpBtn.addEventListener('click', activatePhoneToolsSheet);
  phoneToolsJumpBtn.addEventListener('excalidraw-activate', activatePhoneToolsSheet);

  const phonePlotJumpBtn = document.createElement('button');
  phonePlotJumpBtn.type = 'button';
  phonePlotJumpBtn.className = 'excalidraw-phone-plot-jump no-export';
  phonePlotJumpBtn.dataset.testid = 'excalidraw-phone-plot-jump';
  let lastBoundSvg: SVGSVGElement | undefined;
  phonePlotJumpBtn.addEventListener('click', (e) => {
    e.stopPropagation();
    const targetSvg =
      lastBoundSvg ?? document.querySelector<SVGSVGElement>('[data-testid="d3-chart-svg"]');
    targetSvg?.scrollIntoView({
      behavior: reduced.matches ? 'instant' : 'smooth',
      block: 'center',
    });
  });
  phoneJumpEl.append(phoneToolsJumpBtn, phonePlotJumpBtn);

  const t2dBarEl = document.createElement('div');
  t2dBarEl.className = 'excalidraw-t2d-bar no-export';
  t2dBarEl.dataset.testid = 'excalidraw-t2d-bar';
  t2dBarEl.hidden = true;

  const reviewThreadEl = document.createElement('div');
  reviewThreadEl.className = 'excalidraw-review-thread no-export';
  reviewThreadEl.dataset.testid = 'excalidraw-review-thread';
  reviewThreadEl.hidden = true;

  let scene: SetPieceScene | undefined;
  let emptyZoomActive = false;
  let emptyZoomBounds: Rect | undefined;
  let activePrecision = '';
  let groupPoints: RichPoint[] = [];
  let groupSticky = false;
  let groupUntil = 0;
  let stampsHighlighted = false;
  let lastDrawnStampCount = 0;
  let lastDrawnStampBreakdown = { total: 0, rack: 0, node: 0, die: 0 };
  let kneeStart = 0;
  let kneeHighlightedUntil = 0;
  let lastKneeDrawn = false;
  let pinnedPoint: RichPoint | undefined;
  let hoveredPoint: RichPoint | undefined;
  let ghostSnapshot: GhostFrontierSnapshot | undefined;
  let ghostActive = false;
  let ghostUntil = 0;
  let followActive = false;
  let duel: DuelTrack | undefined;
  let restingPulses: RestingPulse[] = [];
  let reviewThreadActive = false;
  let reviewThreadPoint: RichPoint | undefined;
  let onionActive = false;
  let snapGuidesActive = false;
  let snapCohortIndex = 0;
  let snapRowHint = '';
  let libraryAuditActive = false;
  let auditFrameworkIndex = 0;
  let auditFrameworkHint = '';
  const INTRO_PARK_MS = 6200;
  const TRIGGER_PARK_MS = 16_000;
  let sloppinessMode: SloppinessMode = 'artist';
  let welcomeHintsAuto = true;
  let welcomeHintsPinned = false;
  let firstSceneReadyAt = 0;
  let welcomeHintsOpenUntil = 0;
  let tieBubbleOpenUntil = 0;
  let overlayParkTimer = 0;
  let cachedStockLabelRects: Rect[] = [];
  let lastStockLabelSig = '';
  let t2dActive = false;
  let t2dQuery = '';
  let t2dChipsSignature = '';
  let eraserState: EraserSweepState | undefined;
  let collabAuditorActive = false;
  let sysdesignActive = false;
  let lockedPointSnap: LockedPointSnapshot | undefined;
  let tieShrugForced = false;
  let mermaidPlotActive = false;
  let wirecodeActive = false;
  let hoverLaserActive = false;
  let laserHoverTrail: { x: number; y: number }[] = [];
  let twoPinActive = false;
  let twoPinAutoOpened = false;
  let prevPinnedPoint: RichPoint | undefined;
  let lastCommittedPinnedPoint: RichPoint | undefined;
  let lastCommittedAxisSig = '';
  let lastActiveCalloutLocalRect: Rect | undefined;
  let lastKneePillLocalRect: Rect | undefined;
  let outlierCommentActive = false;
  let worstFineActive = false;
  let sloppyPresetActive = false;
  let sloppyPresetName: SloppyPresetName = 'cartoonist';
  let sloppyOpenCount = 0;
  let strokePickerActive = false;
  let strokeStyleName: StrokeStyleName = 'dashed';
  let strokeOpenCount = 0;
  let canvasSwatchActive = false;
  let canvasSwatchIndex = 1;
  let swatchOpenCount = 0;
  let embedSceneActive = false;
  let liveRoomActive = false;
  let obsidianLibActive = false;
  let boxesArrowsActive = false;
  let arrowBindActive = false;
  let eraserBlockActive = false;
  let plusCommentActive = false;
  let hwStencilsActive = false;
  let laserWandActive = false;
  let welcomeScreenActive = false;
  let activePhoneCardProp: { id: string; src: string } | undefined;
  let lastOverflowStripSig = '';
  let lastTieBubbleSig = '';
  let lastRobotReaction: RobotReactionState | undefined;
  let activeActorPose: PlotActorPose | undefined;
  let calloutOrder: CalloutToolId[] = [];
  let lastActiveCalloutScreenRect: Rect | undefined;
  let lastProtectedScreenRects: Rect[] = [];
  let lastNotifiedCalloutSig = '';
  let rovingToolIndex = 0;
  let raf = 0;
  let lastAutoCrossHover = -Infinity;
  let toolbarSignature = '';

  const isWelcomeHintsOnPlot = (now = performance.now()): boolean =>
    welcomeHintsPinned
      ? now < welcomeHintsOpenUntil
      : welcomeHintsAuto && firstSceneReadyAt > 0 && now < welcomeHintsOpenUntil;

  const isTieBubbleOnPlot = (now = performance.now()): boolean =>
    tieShrugForced ? now < tieBubbleOpenUntil : firstSceneReadyAt > 0 && now < tieBubbleOpenUntil;

  let overlayParkStepTimer = 0;

  const scheduleOverlayParkTimer = () => {
    window.clearTimeout(overlayParkTimer);
    window.clearTimeout(overlayParkStepTimer);
    overlayParkTimer = 0;
    overlayParkStepTimer = 0;
    const now = performance.now();
    const pendingDeadlines = [welcomeHintsOpenUntil, tieBubbleOpenUntil].filter((ts) => ts > now);
    if (pendingDeadlines.length === 0) return;
    const nextDeadline = Math.min(...pendingDeadlines);
    overlayParkTimer = window.setTimeout(
      () => {
        overlayParkTimer = 0;
        const ts = performance.now();
        if (welcomeHintsAuto && ts >= welcomeHintsOpenUntil) {
          welcomeHintsAuto = false;
        }
        if (welcomeHintsPinned && ts >= welcomeHintsOpenUntil) {
          welcomeHintsPinned = false;
          removeCallout('hints');
        }
        if (tieShrugForced && ts >= tieBubbleOpenUntil) {
          tieShrugForced = false;
          removeCallout('tieshrug');
          if (scene) {
            lastRobotReaction = computeRobotReaction(
              scene,
              formatCompactNumber,
              pinnedPoint,
              hoveredPoint,
              Boolean(options.getRobotScreenState?.()?.skeptical),
              false,
            );
          }
        }
        toolbarSignature = '';
        rebuildToolbar();
        overlayParkStepTimer = window.setTimeout(() => {
          overlayParkStepTimer = 0;
          options.onOverlayLayoutChanged?.();
          scheduleRender();
          scheduleOverlayParkTimer();
        }, 24);
      },
      Math.max(30, Math.ceil(nextDeadline - now) + 20),
    );
  };

  const refreshCachedStockLabelRects = (s: SetPieceScene) => {
    const nextSig = `${s.points.length}:${Math.round(s.left)},${Math.round(s.top)},${Math.round(s.width)}x${Math.round(s.height)}`;
    if (nextSig === lastStockLabelSig) return;
    lastStockLabelSig = nextSig;
    const svgRoot =
      lastBoundSvg ??
      layer.parentElement?.querySelector<SVGSVGElement>('svg[data-testid="d3-chart-svg"], svg');
    if (!svgRoot) {
      cachedStockLabelRects = [];
      return;
    }
    const nextRects: Rect[] = [];
    const stockLabelNodes = svgRoot.querySelectorAll<SVGGraphicsElement>(
      '.line-label, .ll-bg, .point-label, .parallelism-label, .roofline-label, .label-group, text.series-label, g[class*="label"]',
    );
    for (const el of stockLabelNodes) {
      if (el.getAttribute('visibility') === 'hidden' || el.getAttribute('opacity') === '0') {
        continue;
      }
      const r = el.getBoundingClientRect();
      if (r.width < 2 || r.height < 2) continue;
      if (
        r.right < s.left - 2 ||
        r.left > s.left + s.width + 2 ||
        r.bottom < s.top - 2 ||
        r.top > s.top + s.height + 2
      ) {
        continue;
      }
      nextRects.push({
        left: r.left - s.left,
        top: r.top - s.top,
        right: r.right - s.left,
        bottom: r.bottom - s.top,
      });
    }
    cachedStockLabelRects = nextRects;
  };

  const onSpriteReady = () => {
    scheduleRender();
  };

  let lastPropSig = '';
  const propHoldTimers: number[] = [];
  function syncPropSprites(s: SetPieceScene | undefined, now: number) {
    if (!s || s.width < 100 || s.height < 85 || s.points.length === 0) {
      if (lastPropSig !== '') {
        propLayer.replaceChildren();
        lastPropSig = '';
      }
      return;
    }
    const specs: {
      id: string;
      src: string;
      x: number;
      y: number;
      w: number;
      h: number;
      auditKind?: 'override' | 'standard';
    }[] = [];
    if (stampsHighlighted || lastDrawnStampCount > 0) {
      const sp = s.highest;
      let tx = clampPropCoord(sp.x - s.left - 13, 26, s.width);
      let ty = clampPropCoord(sp.y - s.top - 30, 26, s.height);
      const tRect: Rect = { left: tx, top: ty, right: tx + 26, bottom: ty + 26 };
      const overlapsForeground =
        (lastActiveCalloutLocalRect && rectOverlaps(tRect, lastActiveCalloutLocalRect, 3)) ||
        (lastKneePillLocalRect && rectOverlaps(tRect, lastKneePillLocalRect, 3));
      if (overlapsForeground && lastActiveCalloutLocalRect && stampsHighlighted) {
        ty =
          lastActiveCalloutLocalRect.bottom + 30 <= s.height
            ? Math.round(lastActiveCalloutLocalRect.bottom + 4)
            : Math.max(2, Math.round(lastActiveCalloutLocalRect.top - 30));
        tx = clampPropCoord(tx, 26, s.width);
      }
      if (!overlapsForeground || stampsHighlighted) {
        specs.push({
          id: 'tier-stamp',
          src: '/decorative/excalidraw/architecture-db.webp',
          x: tx,
          y: ty,
          w: 26,
          h: 26,
        });
      }
    }
    if (isWelcomeHintsOnPlot(now)) {
      const c = lastDepthPropCoords['welcome-bulb'];
      const wx = clampPropCoord(c ? c.x : s.highest.x - s.left - 14, c?.w ?? 26, s.width);
      const wy = clampPropCoord(c ? c.y : s.highest.y - s.top - 34, c?.h ?? 26, s.height);
      specs.push({
        id: 'welcome-bulb',
        src: '/decorative/excalidraw/speech-bubble.webp',
        x: wx,
        y: wy,
        w: c?.w ?? 26,
        h: c?.h ?? 26,
      });
    }
    if (t2dActive) {
      const c = lastDepthPropCoords['t2d-chip'];
      specs.push({
        id: 't2d-chip',
        src: '/decorative/excalidraw/hardware-chip.webp',
        x: clampPropCoord(c ? c.x : s.width * 0.5 - 12, c?.w ?? 24, s.width),
        y: clampPropCoord(c ? c.y : s.height - 46, c?.h ?? 24, s.height),
        w: c?.w ?? 24,
        h: c?.h ?? 24,
      });
    }
    if (
      eraserState &&
      (eraserState.pinned || now < eraserState.startedAt + eraserState.durationMs)
    ) {
      const c = lastDepthPropCoords['eraser-tool'];
      specs.push({
        id: 'eraser-tool',
        src: '/decorative/excalidraw/imperfect-cross.webp',
        x: clampPropCoord(c ? c.x : s.knee.x - s.left - 13, c?.w ?? 26, s.width),
        y: clampPropCoord(c ? c.y : s.knee.y - s.top - 13, c?.h ?? 26, s.height),
        w: c?.w ?? 26,
        h: c?.h ?? 26,
      });
    }
    if (collabAuditorActive) {
      const target =
        pinnedPoint && pinnedPoint !== s.highest
          ? pinnedPoint
          : s.knee === s.highest
            ? s.widest
            : s.knee;
      const cg = lastDepthPropCoords['tco-gopher'];
      const cs = lastDepthPropCoords['tco-sticky'];
      const gx = clampPropCoord(cg ? cg.x : target.x - s.left + 8, cg?.w ?? 26, s.width);
      const gy = clampPropCoord(cg ? cg.y : target.y - s.top + 6, cg?.h ?? 26, s.height);
      const sx = clampPropCoord(cs ? cs.x : target.x - s.left - 34, cs?.w ?? 28, s.width);
      const sy = clampPropCoord(cs ? cs.y : target.y - s.top + 6, cs?.h ?? 28, s.height);
      const isCollabTop = currentActiveCallout() === 'collab3';
      if (
        isCollabTop ||
        !lastActiveCalloutLocalRect ||
        !rectOverlaps(
          { left: gx, top: gy, right: gx + (cg?.w ?? 26), bottom: gy + (cg?.h ?? 26) },
          lastActiveCalloutLocalRect,
          2,
        )
      ) {
        specs.push({
          id: 'tco-gopher',
          src: '/decorative/excalidraw/gopher-peer.webp',
          x: gx,
          y: gy,
          w: cg?.w ?? 26,
          h: cg?.h ?? 26,
        });
      }
      if (
        isCollabTop ||
        !lastActiveCalloutLocalRect ||
        !rectOverlaps(
          { left: sx, top: sy, right: sx + (cs?.w ?? 28), bottom: sy + (cs?.h ?? 28) },
          lastActiveCalloutLocalRect,
          2,
        )
      ) {
        specs.push({
          id: 'tco-sticky',
          src: '/decorative/excalidraw/sticky.webp',
          x: sx,
          y: sy,
          w: cs?.w ?? 28,
          h: cs?.h ?? 28,
        });
      }
    }
    if (sysdesignActive) {
      const clb = lastDepthPropCoords['sysdesign-lb'];
      const ckv = lastDepthPropCoords['sysdesign-kv'];
      specs.push(
        {
          id: 'sysdesign-lb',
          src: '/decorative/excalidraw/sysdesign-lb.webp',
          x: clampPropCoord(clb ? clb.x : 18, clb?.w ?? 24, s.width),
          y: clampPropCoord(clb ? clb.y : 16, clb?.h ?? 24, s.height),
          w: clb?.w ?? 24,
          h: clb?.h ?? 24,
        },
        {
          id: 'sysdesign-kv',
          src: '/decorative/excalidraw/sysdesign-cache.webp',
          x: clampPropCoord(ckv ? ckv.x : s.width - 46, ckv?.w ?? 24, s.width),
          y: clampPropCoord(ckv ? ckv.y : 16, ckv?.h ?? 24, s.height),
          w: ckv?.w ?? 24,
          h: ckv?.h ?? 24,
        },
      );
    }
    if (lockedPointSnap) {
      const clk = lastDepthPropCoords['lock-padlock'];
      specs.push({
        id: 'lock-padlock',
        src: '/decorative/excalidraw/icon-lock.webp',
        x: clampPropCoord(
          clk ? clk.x : (pinnedPoint ?? s.knee).x - s.left + 8,
          clk?.w ?? 24,
          s.width,
        ),
        y: clampPropCoord(
          clk ? clk.y : (pinnedPoint ?? s.knee).y - s.top - 30,
          clk?.h ?? 24,
          s.height,
        ),
        w: clk?.w ?? 24,
        h: clk?.h ?? 24,
      });
    }
    if (mermaidPlotActive) {
      const cm = lastDepthPropCoords['mermaid-condition'];
      specs.push({
        id: 'mermaid-condition',
        src: '/decorative/excalidraw/mermaid-condition.webp',
        x: clampPropCoord(cm ? cm.x : 18, cm?.w ?? 38, s.width),
        y: clampPropCoord(cm ? cm.y : 18, cm?.h ?? 31, s.height),
        w: cm?.w ?? 38,
        h: cm?.h ?? 31,
      });
    }
    if (wirecodeActive) {
      const cw = lastDepthPropCoords['wirecode-ribbon'];
      specs.push({
        id: 'wirecode-ribbon',
        src: '/decorative/excalidraw/devops-vscode.webp',
        x: clampPropCoord(cw ? cw.x : s.width - 48, cw?.w ?? 32, s.width),
        y: clampPropCoord(cw ? cw.y : 18, cw?.h ?? 34, s.height),
        w: cw?.w ?? 32,
        h: cw?.h ?? 34,
      });
    }
    if (hoverLaserActive) {
      const cl = lastDepthPropCoords['laser-pointer-tip'];
      const focus = hoveredPoint ?? pinnedPoint ?? s.knee;
      specs.push({
        id: 'laser-pointer-tip',
        src: '/decorative/excalidraw/icon-navigation.webp',
        x: clampPropCoord(cl ? cl.x : focus.x - s.left + 8, cl?.w ?? 29, s.width),
        y: clampPropCoord(cl ? cl.y : focus.y - s.top - 38, cl?.h ?? 37, s.height),
        w: cl?.w ?? 29,
        h: cl?.h ?? 37,
      });
    }
    if (twoPinActive) {
      const ct = lastDepthPropCoords['twopin-bars'];
      specs.push({
        id: 'twopin-bars',
        src: '/decorative/excalidraw/chart-bars.webp',
        x: clampPropCoord(ct ? ct.x : s.width * 0.5 - 16, ct?.w ?? 32, s.width),
        y: clampPropCoord(ct ? ct.y : s.height * 0.5 - 16, ct?.h ?? 33, s.height),
        w: ct?.w ?? 32,
        h: ct?.h ?? 33,
      });
    }
    if (outlierCommentActive) {
      const co = lastDepthPropCoords['outlier-postit'];
      specs.push({
        id: 'outlier-postit',
        src: '/decorative/excalidraw/postit-coral.webp',
        x: clampPropCoord(co ? co.x : s.widest.x - s.left - 16, co?.w ?? 32, s.width),
        y: clampPropCoord(co ? co.y : s.widest.y - s.top - 34, co?.h ?? 32, s.height),
        w: co?.w ?? 32,
        h: co?.h ?? 32,
      });
    }
    if (worstFineActive) {
      const cd = lastDepthPropCoords['worst-dizzy'];
      specs.push({
        id: 'worst-dizzy',
        src: '/decorative/excalidraw/emoji-dizzy.webp',
        x: clampPropCoord(cd ? cd.x : s.width - 48, cd?.w ?? 32, s.width),
        y: clampPropCoord(cd ? cd.y : s.height - 48, cd?.h ?? 34, s.height),
        w: cd?.w ?? 32,
        h: cd?.h ?? 34,
      });
    }
    if (activePhoneCardProp) {
      const cp = lastDepthPropCoords[activePhoneCardProp.id];
      if (cp) {
        specs.push({
          id: activePhoneCardProp.id,
          src: activePhoneCardProp.src,
          x: clampPropCoord(cp.x, cp.w, s.width),
          y: clampPropCoord(cp.y, cp.h, s.height),
          w: cp.w,
          h: cp.h,
        });
      }
    }
    if (sloppyPresetActive) {
      const cp = lastDepthPropCoords['sloppy-pencil'];
      const cpo = lastDepthPropCoords['sloppy-pencil-online'];
      specs.push(
        {
          id: 'sloppy-pencil',
          src: '/decorative/excalidraw/pencil-sketch.webp',
          x: clampPropCoord(cp ? cp.x : 18, cp?.w ?? 32, s.width),
          y: clampPropCoord(cp ? cp.y : 18, cp?.h ?? 32, s.height),
          w: cp?.w ?? 32,
          h: cp?.h ?? 32,
        },
        {
          id: 'sloppy-pencil-online',
          src: '/decorative/excalidraw/pencil-sketch.webp',
          x: clampPropCoord(cpo ? cpo.x : s.highest.x - s.left, cpo?.w ?? 30, s.width),
          y: clampPropCoord(cpo ? cpo.y : s.highest.y - s.top, cpo?.h ?? 30, s.height),
          w: cpo?.w ?? 30,
          h: cpo?.h ?? 30,
        },
      );
    }
    if (strokePickerActive) {
      const cs = lastDepthPropCoords['stroke-trio'];
      const cso = lastDepthPropCoords['stroke-trio-online'];
      specs.push(
        {
          id: 'stroke-trio',
          src: '/decorative/excalidraw/pencil-trio.webp',
          x: clampPropCoord(cs ? cs.x : 18, cs?.w ?? 32, s.width),
          y: clampPropCoord(cs ? cs.y : 18, cs?.h ?? 32, s.height),
          w: cs?.w ?? 32,
          h: cs?.h ?? 32,
        },
        {
          id: 'stroke-trio-online',
          src: '/decorative/excalidraw/pencil-trio.webp',
          x: clampPropCoord(cso ? cso.x : s.highest.x - s.left, cso?.w ?? 30, s.width),
          y: clampPropCoord(cso ? cso.y : s.highest.y - s.top, cso?.h ?? 30, s.height),
          w: cso?.w ?? 30,
          h: cso?.h ?? 30,
        },
      );
    }
    if (canvasSwatchActive) {
      const ch = lastDepthPropCoords['hamburger-swatch'];
      const cho = lastDepthPropCoords['swatch-menu-online'];
      specs.push(
        {
          id: 'hamburger-swatch',
          src: '/decorative/excalidraw/menu-hamburger.webp',
          x: clampPropCoord(ch ? ch.x : 18, ch?.w ?? 30, s.width),
          y: clampPropCoord(ch ? ch.y : 18, ch?.h ?? 30, s.height),
          w: ch?.w ?? 30,
          h: ch?.h ?? 30,
        },
        {
          id: 'swatch-menu-online',
          src: '/decorative/excalidraw/menu-hamburger.webp',
          x: clampPropCoord(cho ? cho.x : s.knee.x - s.left, cho?.w ?? 28, s.width),
          y: clampPropCoord(cho ? cho.y : s.knee.y - s.top, cho?.h ?? 28, s.height),
          w: cho?.w ?? 28,
          h: cho?.h ?? 28,
        },
      );
    }
    if (embedSceneActive) {
      const ce = lastDepthPropCoords['export-scene-icon'];
      const ceo = lastDepthPropCoords['embed-scene-online'];
      specs.push(
        {
          id: 'export-scene-icon',
          src: '/decorative/excalidraw/export-png-scene.webp',
          x: clampPropCoord(ce ? ce.x : 18, ce?.w ?? 32, s.width),
          y: clampPropCoord(ce ? ce.y : 18, ce?.h ?? 32, s.height),
          w: ce?.w ?? 32,
          h: ce?.h ?? 32,
        },
        {
          id: 'embed-scene-online',
          src: '/decorative/excalidraw/export-png-scene.webp',
          x: clampPropCoord(ceo ? ceo.x : s.highest.x - s.left, ceo?.w ?? 30, s.width),
          y: clampPropCoord(ceo ? ceo.y : s.highest.y - s.top, ceo?.h ?? 30, s.height),
          w: ceo?.w ?? 30,
          h: ceo?.h ?? 30,
        },
      );
    }
    if (liveRoomActive) {
      const cl = lastDepthPropCoords['live-collab-cans'];
      const cl1 = lastDepthPropCoords['live-cans-peer1'];
      const cl2 = lastDepthPropCoords['live-cans-peer2'];
      specs.push(
        {
          id: 'live-collab-cans',
          src: '/decorative/excalidraw/collab-tin-cans.webp',
          x: clampPropCoord(cl ? cl.x : 18, cl?.w ?? 32, s.width),
          y: clampPropCoord(cl ? cl.y : 18, cl?.h ?? 32, s.height),
          w: cl?.w ?? 32,
          h: cl?.h ?? 32,
        },
        {
          id: 'live-cans-peer1',
          src: '/decorative/excalidraw/collab-tin-cans.webp',
          x: clampPropCoord(cl1 ? cl1.x : s.highest.x - s.left, cl1?.w ?? 28, s.width),
          y: clampPropCoord(cl1 ? cl1.y : s.highest.y - s.top, cl1?.h ?? 28, s.height),
          w: cl1?.w ?? 28,
          h: cl1?.h ?? 28,
        },
        {
          id: 'live-cans-peer2',
          src: '/decorative/excalidraw/collab-tin-cans.webp',
          x: clampPropCoord(cl2 ? cl2.x : s.knee.x - s.left, cl2?.w ?? 28, s.width),
          y: clampPropCoord(cl2 ? cl2.y : s.knee.y - s.top, cl2?.h ?? 28, s.height),
          w: cl2?.w ?? 28,
          h: cl2?.h ?? 28,
        },
      );
    }
    if (obsidianLibActive) {
      const cb = lastDepthPropCoords['library-sidebar-binder'];
      const cg = lastDepthPropCoords['obsidian-vault-gem'];
      const cgk = lastDepthPropCoords['obsidian-gem-knee'];
      const cbl = lastDepthPropCoords['library-binder-leader'];
      specs.push(
        {
          id: 'library-sidebar-binder',
          src: '/decorative/excalidraw/library-binder.webp',
          x: clampPropCoord(cb ? cb.x : 18, cb?.w ?? 30, s.width),
          y: clampPropCoord(cb ? cb.y : 18, cb?.h ?? 30, s.height),
          w: cb?.w ?? 30,
          h: cb?.h ?? 30,
        },
        {
          id: 'obsidian-vault-gem',
          src: '/decorative/excalidraw/obsidian-gem.webp',
          x: clampPropCoord(cg ? cg.x : s.width - 48, cg?.w ?? 30, s.width),
          y: clampPropCoord(cg ? cg.y : 18, cg?.h ?? 30, s.height),
          w: cg?.w ?? 30,
          h: cg?.h ?? 30,
        },
        {
          id: 'obsidian-gem-knee',
          src: '/decorative/excalidraw/obsidian-gem.webp',
          x: clampPropCoord(cgk ? cgk.x : s.knee.x - s.left, cgk?.w ?? 30, s.width),
          y: clampPropCoord(cgk ? cgk.y : s.knee.y - s.top, cgk?.h ?? 30, s.height),
          w: cgk?.w ?? 30,
          h: cgk?.h ?? 30,
        },
        {
          id: 'library-binder-leader',
          src: '/decorative/excalidraw/library-binder.webp',
          x: clampPropCoord(cbl ? cbl.x : s.highest.x - s.left, cbl?.w ?? 28, s.width),
          y: clampPropCoord(cbl ? cbl.y : s.highest.y - s.top, cbl?.h ?? 28, s.height),
          w: cbl?.w ?? 28,
          h: cbl?.h ?? 28,
        },
      );
    }
    if (boxesArrowsActive) {
      const cq = lastDepthPropCoords['boxes-queue'];
      const cdb = lastDepthPropCoords['boxes-db'];
      const cqp = lastDepthPropCoords['boxes-queue-point'];
      const cgp = lastDepthPropCoords['boxes-gpu-point'];
      const cdp = lastDepthPropCoords['boxes-db-point'];
      specs.push(
        {
          id: 'boxes-queue',
          src: '/decorative/excalidraw/queue-bucket.webp',
          x: clampPropCoord(cq ? cq.x : 18, cq?.w ?? 30, s.width),
          y: clampPropCoord(cq ? cq.y : 18, cq?.h ?? 30, s.height),
          w: cq?.w ?? 30,
          h: cq?.h ?? 30,
        },
        {
          id: 'boxes-db',
          src: '/decorative/excalidraw/db-cylinder-blue.webp',
          x: clampPropCoord(cdb ? cdb.x : s.width - 48, cdb?.w ?? 30, s.width),
          y: clampPropCoord(cdb ? cdb.y : 18, cdb?.h ?? 30, s.height),
          w: cdb?.w ?? 30,
          h: cdb?.h ?? 30,
        },
        {
          id: 'boxes-queue-point',
          src: '/decorative/excalidraw/queue-bucket.webp',
          x: clampPropCoord(cqp ? cqp.x : 24, cqp?.w ?? 28, s.width),
          y: clampPropCoord(cqp ? cqp.y : s.height - 40, cqp?.h ?? 28, s.height),
          w: cqp?.w ?? 28,
          h: cqp?.h ?? 28,
        },
        {
          id: 'boxes-gpu-point',
          src: '/decorative/excalidraw/hardware-chip.webp',
          x: clampPropCoord(cgp ? cgp.x : s.knee.x - s.left, cgp?.w ?? 28, s.width),
          y: clampPropCoord(cgp ? cgp.y : s.knee.y - s.top, cgp?.h ?? 28, s.height),
          w: cgp?.w ?? 28,
          h: cgp?.h ?? 28,
        },
        {
          id: 'boxes-db-point',
          src: '/decorative/excalidraw/db-cylinder-blue.webp',
          x: clampPropCoord(cdp ? cdp.x : s.highest.x - s.left, cdp?.w ?? 28, s.width),
          y: clampPropCoord(cdp ? cdp.y : s.highest.y - s.top, cdp?.h ?? 28, s.height),
          w: cdp?.w ?? 28,
          h: cdp?.h ?? 28,
        },
      );
    }
    if (arrowBindActive) {
      const cab = lastDepthPropCoords['arrow-bind-badge'];
      specs.push({
        id: 'arrow-bind-badge',
        src: '/decorative/excalidraw/tool-arrow-bind.webp',
        x: clampPropCoord(cab ? cab.x : s.highest.x - s.left, cab?.w ?? 30, s.width),
        y: clampPropCoord(cab ? cab.y : s.highest.y - s.top, cab?.h ?? 30, s.height),
        w: cab?.w ?? 30,
        h: cab?.h ?? 30,
      });
    }
    if (eraserBlockActive) {
      const ceb = lastDepthPropCoords['eraser-rubber-block'];
      specs.push({
        id: 'eraser-rubber-block',
        src: '/decorative/excalidraw/tool-eraser-block.webp',
        x: clampPropCoord(ceb ? ceb.x : s.knee.x - s.left, ceb?.w ?? 30, s.width),
        y: clampPropCoord(ceb ? ceb.y : s.knee.y - s.top, ceb?.h ?? 30, s.height),
        w: ceb?.w ?? 30,
        h: ceb?.h ?? 30,
      });
    }
    if (plusCommentActive) {
      const cpc = lastDepthPropCoords['plus-comment-pin'];
      specs.push({
        id: 'plus-comment-pin',
        src: '/decorative/excalidraw/comment-pin-plus.webp',
        x: clampPropCoord(cpc ? cpc.x : s.highest.x - s.left, cpc?.w ?? 30, s.width),
        y: clampPropCoord(cpc ? cpc.y : s.highest.y - s.top, cpc?.h ?? 30, s.height),
        w: cpc?.w ?? 30,
        h: cpc?.h ?? 30,
      });
    }
    if (hwStencilsActive) {
      const sg = lastDepthPropCoords['stencil-gpu-leader'];
      const sk = lastDepthPropCoords['stencil-k8s-runner'];
      const sr = lastDepthPropCoords['stencil-rack-third'];
      const sa = lastDepthPropCoords['stencil-aws-cloud'];
      specs.push(
        {
          id: 'stencil-gpu-leader',
          src: '/decorative/excalidraw/stencil-gpu-card.webp',
          x: clampPropCoord(sg ? sg.x : s.highest.x - s.left, sg?.w ?? 30, s.width),
          y: clampPropCoord(sg ? sg.y : s.highest.y - s.top, sg?.h ?? 30, s.height),
          w: sg?.w ?? 30,
          h: sg?.h ?? 30,
        },
        {
          id: 'stencil-k8s-runner',
          src: '/decorative/excalidraw/stencil-k8s-pod.webp',
          x: clampPropCoord(sk ? sk.x : s.knee.x - s.left, sk?.w ?? 30, s.width),
          y: clampPropCoord(sk ? sk.y : s.knee.y - s.top, sk?.h ?? 30, s.height),
          w: sk?.w ?? 30,
          h: sk?.h ?? 30,
        },
        {
          id: 'stencil-rack-third',
          src: '/decorative/excalidraw/stencil-server-rack.webp',
          x: clampPropCoord(sr ? sr.x : s.widest.x - s.left, sr?.w ?? 28, s.width),
          y: clampPropCoord(sr ? sr.y : s.widest.y - s.top, sr?.h ?? 28, s.height),
          w: sr?.w ?? 28,
          h: sr?.h ?? 28,
        },
        {
          id: 'stencil-aws-cloud',
          src: '/decorative/excalidraw/stencil-aws-cluster.webp',
          x: clampPropCoord(sa ? sa.x : s.widest.x - s.left - 34, sa?.w ?? 28, s.width),
          y: clampPropCoord(sa ? sa.y : s.widest.y - s.top, sa?.h ?? 28, s.height),
          w: sa?.w ?? 28,
          h: sa?.h ?? 28,
        },
      );
    }
    if (laserWandActive) {
      const clw = lastDepthPropCoords['laser-wand-online'];
      specs.push({
        id: 'laser-wand-online',
        src: '/decorative/excalidraw/tool-laser-wand.webp',
        x: clampPropCoord(clw ? clw.x : s.highest.x - s.left, clw?.w ?? 30, s.width),
        y: clampPropCoord(clw ? clw.y : s.highest.y - s.top, clw?.h ?? 30, s.height),
        w: clw?.w ?? 30,
        h: clw?.h ?? 30,
      });
    }
    if (welcomeScreenActive) {
      const cws = lastDepthPropCoords['welcome-logo-center'];
      specs.push({
        id: 'welcome-logo-center',
        src: '/decorative/excalidraw/welcome-excal-logo.webp',
        x: clampPropCoord(cws ? cws.x : s.width * 0.5 - 16, cws?.w ?? 32, s.width),
        y: clampPropCoord(cws ? cws.y : s.height * 0.4, cws?.h ?? 32, s.height),
        w: cws?.w ?? 32,
        h: cws?.h ?? 32,
      });
    }
    if (libraryAuditActive) {
      const audit = resolveLibraryAudit(s);
      const overrideSet = new Set(audit.overrides);
      const standardMembers = audit.allPoints.filter((p) => !overrideSet.has(p));
      audit.overrides.forEach((pt, idx) => {
        specs.push({
          id: `audit-override-${idx}`,
          src: '',
          x: clampPropCoord(pt.x - s.left - 6, 12, s.width),
          y: clampPropCoord(pt.y - s.top - 19, 12, s.height),
          w: 12,
          h: 12,
          auditKind: 'override',
        });
      });
      standardMembers.forEach((pt, idx) => {
        specs.push({
          id: `audit-standard-${idx}`,
          src: '',
          x: clampPropCoord(pt.x - s.left - 6, 12, s.width),
          y: clampPropCoord(pt.y - s.top - 17, 12, s.height),
          w: 12,
          h: 12,
          auditKind: 'standard',
        });
      });
    }

    const verifyNamedPropImg = (img: HTMLImageElement) => {
      if (!img.isConnected) return false;
      if (!img.complete || img.naturalWidth <= 0 || img.naturalHeight <= 0) {
        img.addEventListener(
          'load',
          () => {
            verifyNamedPropImg(img);
          },
          { once: true },
        );
        return false;
      }
      const fig = layer.closest(
        '[data-testid="chart-figure"], [data-testid="historical-trend-figure"]',
      );
      const svgEl =
        fig?.querySelector<SVGSVGElement>('svg[data-testid="d3-chart-svg"]') ??
        fig?.querySelector<SVGSVGElement>('svg[data-testid="trend-chart-svg"]') ??
        layer;
      const svgRect = svgEl.getBoundingClientRect();
      const rect = img.getBoundingClientRect();
      const op = Number.parseFloat(window.getComputedStyle(img).opacity || '0');
      const containScale = Math.min(rect.width / img.naturalWidth, rect.height / img.naturalHeight);
      const drawnW = img.naturalWidth * containScale;
      const drawnH = img.naturalHeight * containScale;
      const inPlot =
        rect.left >= svgRect.left - 1.5 &&
        rect.top >= svgRect.top - 1.5 &&
        rect.right <= svgRect.right + 1.5 &&
        rect.bottom <= svgRect.bottom + 1.5;
      const ok =
        inPlot &&
        rect.width >= 24 &&
        rect.height >= 24 &&
        drawnW >= 24 &&
        drawnH >= 24 &&
        op >= 0.9;
      if (!ok) {
        delete img.dataset.propSpecOk;
        delete img.dataset.propHeld1s;
        delete img.dataset.propValidSince;
        return false;
      }
      img.dataset.propSpecOk = '24px-in-plot-op90';
      const ts = performance.now();
      const since = img.dataset.propValidSince ? Number(img.dataset.propValidSince) : ts;
      if (!img.dataset.propValidSince) {
        img.dataset.propValidSince = String(ts);
      }
      if (ts - since >= 1000) {
        img.dataset.propHeld1s = 'true';
      } else if (!img.dataset.propHoldScheduled) {
        img.dataset.propHoldScheduled = '1';
        const timerId = window.setTimeout(
          () => {
            delete img.dataset.propHoldScheduled;
            verifyNamedPropImg(img);
          },
          Math.max(40, 1020 - (ts - since)),
        );
        propHoldTimers.push(timerId);
      }
      return true;
    };

    const sig = specs.map((sp) => `${sp.id}:${sp.x},${sp.y},${sp.w},${sp.h}`).join('|');
    if (sig === lastPropSig) return;
    lastPropSig = sig;
    const prevByProp = new Map<string, HTMLImageElement>();
    const prevByAudit = new Map<string, HTMLSpanElement>();
    for (const child of propLayer.children) {
      if (child instanceof HTMLImageElement && child.dataset.excalidrawProp) {
        prevByProp.set(child.dataset.excalidrawProp, child);
      } else if (child instanceof HTMLSpanElement && child.dataset.auditMark) {
        const key = `${child.dataset.auditMark}:${child.dataset.auditIdx ?? ''}`;
        prevByAudit.set(key, child);
      }
    }
    const keepNodes = new Set<Element>();
    let auditCounter = 0;
    for (const sp of specs) {
      if (sp.auditKind) {
        auditCounter += 1;
        const key = `${sp.auditKind}:${auditCounter}`;
        const existingMark = prevByAudit.get(key);
        const mark = existingMark ?? document.createElement('span');
        mark.dataset.auditMark = sp.auditKind;
        mark.dataset.auditIdx = String(auditCounter);
        const nextCss = `position:absolute;left:${sp.x}px;top:${sp.y}px;width:${sp.w}px;height:${sp.h}px;pointer-events:none;opacity:0.95;`;
        if (mark.style.cssText !== nextCss) {
          mark.style.cssText = nextCss;
        }
        if (!existingMark) propLayer.append(mark);
        keepNodes.add(mark);
      } else {
        const reused = prevByProp.get(sp.id);
        const img = reused ?? document.createElement('img');
        const srcChanged = !reused || img.getAttribute('src') !== sp.src;
        if (srcChanged) {
          img.src = sp.src;
        }
        img.alt = '';
        const sizeChanged = !reused || img.width !== sp.w || img.height !== sp.h;
        if (sizeChanged) {
          img.width = sp.w;
          img.height = sp.h;
        }
        img.dataset.excalidrawProp = sp.id;
        const isNamedDepthProp =
          sp.id === 'mermaid-condition' ||
          sp.id === 'wirecode-ribbon' ||
          sp.id === 'laser-pointer-tip' ||
          sp.id === 'twopin-bars' ||
          sp.id === 'outlier-postit' ||
          sp.id === 'worst-dizzy' ||
          sp.id === 'sloppy-pencil' ||
          sp.id === 'stroke-trio' ||
          sp.id === 'hamburger-swatch' ||
          sp.id === 'export-scene-icon' ||
          sp.id === 'live-collab-cans' ||
          sp.id === 'live-collab-cans-peer' ||
          sp.id === 'library-sidebar-binder' ||
          sp.id === 'obsidian-vault-gem' ||
          sp.id === 'boxes-queue' ||
          sp.id === 'boxes-db' ||
          sp.id === 'sloppy-pencil-online' ||
          sp.id === 'stroke-trio-online' ||
          sp.id === 'swatch-menu-online' ||
          sp.id === 'embed-scene-online' ||
          sp.id === 'live-cans-peer1' ||
          sp.id === 'live-cans-peer2' ||
          sp.id === 'obsidian-gem-knee' ||
          sp.id === 'library-binder-leader' ||
          sp.id === 'boxes-queue-point' ||
          sp.id === 'boxes-gpu-point' ||
          sp.id === 'boxes-db-point' ||
          sp.id === 'arrow-bind-badge' ||
          sp.id === 'eraser-rubber-block' ||
          sp.id === 'plus-comment-pin' ||
          sp.id === 'stencil-gpu-leader' ||
          sp.id === 'stencil-k8s-runner' ||
          sp.id === 'stencil-rack-third' ||
          sp.id === 'stencil-aws-cloud' ||
          sp.id === 'laser-wand-online' ||
          sp.id === 'welcome-logo-center';
        const baseOp = isNamedDepthProp
          ? '1'
          : sp.id === 'welcome-bulb' ||
              sp.id === 'eraser-tool' ||
              sp.id === 'lock-padlock' ||
              sp.id === 'tier-stamp' ||
              sp.id === 'tco-gopher' ||
              sp.id === 'tco-sticky' ||
              sp.id === 'sysdesign-lb' ||
              sp.id === 'sysdesign-kv' ||
              sp.id === 't2d-chip'
            ? '0.96'
            : '0.01';
        if (reused) {
          const pxLeft = `${sp.x}px`;
          const pxTop = `${sp.y}px`;
          const pxW = `${sp.w}px`;
          const pxH = `${sp.h}px`;
          if (img.style.left !== pxLeft) img.style.left = pxLeft;
          if (img.style.top !== pxTop) img.style.top = pxTop;
          if (img.style.width !== pxW) img.style.width = pxW;
          if (img.style.height !== pxH) img.style.height = pxH;
          if (img.style.opacity !== baseOp) img.style.opacity = baseOp;
        } else {
          img.style.cssText = `position:absolute;left:${sp.x}px;top:${sp.y}px;width:${sp.w}px;height:${sp.h}px;object-fit:contain;opacity:${baseOp};pointer-events:none;`;
          img.dataset.canvasBackedSprite = 'true';
          propLayer.append(img);
        }
        keepNodes.add(img);
        if (isNamedDepthProp && (!reused || srcChanged || sizeChanged || !img.dataset.propSpecOk)) {
          propHoldTimers.push(
            window.setTimeout(() => {
              verifyNamedPropImg(img);
            }, 32),
          );
        }
      }
    }
    const staleChildren: Element[] = [];
    for (const child of propLayer.children) {
      if (!keepNodes.has(child)) staleChildren.push(child);
    }
    for (const child of staleChildren) {
      child.remove();
    }
  }

  function pushCallout(id: CalloutToolId) {
    calloutOrder = [...calloutOrder.filter((x) => x !== id), id];
  }

  function removeCallout(id: CalloutToolId) {
    calloutOrder = calloutOrder.filter((x) => x !== id);
  }

  function isCalloutToolActive(id: CalloutToolId): boolean {
    switch (id) {
      case 'thread': {
        return Boolean(pinnedPoint || reviewThreadActive);
      }
      case 'onion': {
        return onionActive;
      }
      case 'guides': {
        return snapGuidesActive;
      }
      case 'audit': {
        return libraryAuditActive;
      }
      case 'sloppiness': {
        return sloppinessMode !== 'artist';
      }
      case 'hints': {
        return isWelcomeHintsOnPlot();
      }
      case 't2d': {
        return t2dActive;
      }
      case 'eraser': {
        return Boolean(eraserState);
      }
      case 'collab3': {
        return collabAuditorActive;
      }
      case 'sysdesign': {
        return sysdesignActive;
      }
      case 'lockpin': {
        return Boolean(lockedPointSnap);
      }
      case 'tieshrug': {
        return isTieBubbleOnPlot();
      }
      case 'mermaidplot': {
        return mermaidPlotActive;
      }
      case 'wirecode': {
        return wirecodeActive;
      }
      case 'hoverlaser': {
        return hoverLaserActive;
      }
      case 'twopin': {
        return twoPinActive;
      }
      case 'outlier': {
        return outlierCommentActive;
      }
      case 'worstfine': {
        return worstFineActive;
      }
      case 'sloppypreset': {
        return sloppyPresetActive;
      }
      case 'strokepicker': {
        return strokePickerActive;
      }
      case 'canvasswatch': {
        return canvasSwatchActive;
      }
      case 'embedscene': {
        return embedSceneActive;
      }
      case 'liveroom': {
        return liveRoomActive;
      }
      case 'obsidianlib': {
        return obsidianLibActive;
      }
      case 'boxesarrows': {
        return boxesArrowsActive;
      }
      case 'arrowbind': {
        return arrowBindActive;
      }
      case 'eraserblock': {
        return eraserBlockActive;
      }
      case 'pluscomment': {
        return plusCommentActive;
      }
      case 'hwstencils': {
        return hwStencilsActive;
      }
      case 'laserwand': {
        return laserWandActive;
      }
      case 'welcomescreen': {
        return welcomeScreenActive;
      }
    }
  }

  function currentActiveCallout(): CalloutToolId | undefined {
    for (let i = calloutOrder.length - 1; i >= 0; i--) {
      const id = calloutOrder[i]!;
      if (isCalloutToolActive(id)) return id;
    }
    return undefined;
  }

  toolbar.addEventListener('keydown', (e) => {
    if (!['ArrowRight', 'ArrowLeft', 'Home', 'End'].includes(e.key)) return;
    const buttons = [...toolbar.querySelectorAll<HTMLButtonElement>('button.excalidraw-plot-tool')];
    if (buttons.length === 0) return;
    e.preventDefault();
    const cur = Math.max(
      0,
      document.activeElement instanceof HTMLButtonElement
        ? buttons.indexOf(document.activeElement)
        : -1,
    );
    if (e.key === 'ArrowRight') rovingToolIndex = (cur + 1) % buttons.length;
    else if (e.key === 'ArrowLeft') rovingToolIndex = (cur - 1 + buttons.length) % buttons.length;
    else if (e.key === 'Home') rovingToolIndex = 0;
    else if (e.key === 'End') rovingToolIndex = buttons.length - 1;
    buttons.forEach((b, idx) => {
      b.tabIndex = idx === rovingToolIndex ? 0 : -1;
    });
    buttons[rovingToolIndex]?.focus();
  });

  function buildLocalBlocked(s: SetPieceScene): Rect[] {
    const blocked: Rect[] = s.obstacles.map((r) => ({
      left: r.left - s.left,
      top: r.top - s.top,
      right: r.right - s.left,
      bottom: r.bottom - s.top,
    }));
    for (const p of s.points) {
      blocked.push({
        left: p.x - s.left - 8,
        top: p.y - s.top - 8,
        right: p.x - s.left + 8,
        bottom: p.y - s.top + 8,
      });
    }
    return blocked;
  }

  function captureNormalizedFrontier(s: SetPieceScene, label: string): GhostFrontierSnapshot {
    const curveSource = s.frontier.length >= 2 ? s.frontier : s.points.slice(0, 5);
    return {
      label,
      kneeHw: shortHardware(s.knee.name),
      kneeY: formatCompactNumber(s.knee.rawY),
      kneeNorm: {
        ux: Math.max(0.04, Math.min(0.96, (s.knee.x - s.left) / Math.max(1, s.width))),
        uy: Math.max(0.04, Math.min(0.96, (s.knee.y - s.top) / Math.max(1, s.height))),
      },
      curveNorm: curveSource.map((p) => ({
        ux: Math.max(0.03, Math.min(0.97, (p.x - s.left) / Math.max(1, s.width))),
        uy: Math.max(0.03, Math.min(0.97, (p.y - s.top) / Math.max(1, s.height))),
      })),
    };
  }

  function buildRunnerUpGhost(s: SetPieceScene): GhostFrontierSnapshot {
    const frontierIds = new Set(s.frontier.map((p) => p.id).filter(Boolean));
    const rest = s.points.filter((p) => (p.id ? !frontierIds.has(p.id) : !s.frontier.includes(p)));
    const pool = rest.length >= 2 ? rest : s.points;
    let top = Infinity;
    const secondEnv = [...pool]
      .sort((a, b) => b.x - a.x || a.y - b.y)
      .filter(({ y }) => {
        if (y >= top - 1) return false;
        top = y;
        return true;
      })
      .toReversed();
    const curve = secondEnv.length >= 2 ? secondEnv : pool.slice(0, Math.min(5, pool.length));
    const mid = curve[Math.floor(curve.length / 2)] ?? s.knee;
    return {
      label: t('Runner-up tier', '次优梯队'),
      kneeHw: shortHardware(mid.name),
      kneeY: formatCompactNumber(mid.rawY),
      kneeNorm: {
        ux: Math.max(0.04, Math.min(0.96, (mid.x - s.left) / Math.max(1, s.width))),
        uy: Math.max(0.04, Math.min(0.96, (mid.y - s.top) / Math.max(1, s.height))),
      },
      curveNorm: curve.map((p) => ({
        ux: Math.max(0.03, Math.min(0.97, (p.x - s.left) / Math.max(1, s.width))),
        uy: Math.max(0.03, Math.min(0.97, (p.y - s.top) / Math.max(1, s.height))),
      })),
    };
  }

  function syncAttributes(now: number) {
    layer.dataset.welcomeArrows =
      now < kneeHighlightedUntil ? 'highlighted' : scene ? 'ready' : 'idle';
    layer.dataset.kneeDrawn = String(lastKneeDrawn);
    layer.dataset.precisionGroup = activePrecision;
    const hasGroup = groupPoints.length >= 2 && (groupSticky || now < groupUntil);
    layer.dataset.groupSelect = hasGroup ? 'active' : 'idle';
    layer.dataset.tierStamps = stampsHighlighted ? 'highlighted' : scene ? 'ready' : 'idle';
    layer.dataset.tierStampsCount = String(lastDrawnStampCount);
    layer.dataset.boundElbow = pinnedPoint ? 'active' : 'idle';
    layer.dataset.undoGhost = ghostActive || now < ghostUntil ? 'active' : 'idle';
    layer.dataset.followSpotlight = followActive ? 'active' : 'idle';
    layer.dataset.laserDuel = duel && now < duel.holdUntil ? 'active' : 'idle';
    layer.dataset.collabRestLaser = restingPulses.some((p) => now - p.startedAt < p.duration)
      ? 'pulsing'
      : 'idle';
    layer.dataset.reviewThread = reviewThreadActive || Boolean(pinnedPoint) ? 'open' : 'idle';
    layer.dataset.onionSkin = onionActive ? 'active' : 'idle';
    if (onionActive && scene) {
      const onionMeta = formatOnionSummary(scene);
      layer.dataset.onionPriorDate = onionMeta.priorRunDate;
      layer.dataset.onionCurDate = onionMeta.curRunDate;
    } else {
      layer.dataset.onionPriorDate = '';
      layer.dataset.onionCurDate = '';
    }
    layer.dataset.snapGuides = snapGuidesActive ? 'latched' : 'idle';
    layer.dataset.libraryAudit = libraryAuditActive ? 'active' : 'idle';
    if (libraryAuditActive && scene) {
      const auditMeta = resolveLibraryAudit(scene);
      layer.dataset.auditOverrides = String(auditMeta.overrides.length);
      layer.dataset.auditStandard = String(
        Math.max(0, auditMeta.allPoints.length - auditMeta.overrides.length),
      );
    } else {
      layer.dataset.auditOverrides = '0';
      layer.dataset.auditStandard = '0';
    }
    layer.dataset.sloppiness = sloppinessMode;
    layer.dataset.welcomeHints = isWelcomeHintsOnPlot(now)
      ? welcomeHintsPinned
        ? 'pinned'
        : 'auto'
      : 'parked';
    layer.dataset.textToDiagram = t2dActive ? 'active' : 'idle';
    layer.dataset.eraserSweep = eraserState ? eraserState.mode : 'idle';
    layer.dataset.collabAuditor = collabAuditorActive ? 'active' : 'idle';
    layer.dataset.sysdesignBoard = sysdesignActive ? 'active' : 'idle';
    layer.dataset.lockedSelection = lockedPointSnap ? 'locked' : 'idle';
    layer.dataset.mermaidPlot = mermaidPlotActive ? 'active' : 'idle';
    layer.dataset.wireframeCode = wirecodeActive ? 'active' : 'idle';
    layer.dataset.hoverLaser = hoverLaserActive ? 'active' : 'idle';
    layer.dataset.twoPinDelta = twoPinActive ? 'active' : 'idle';
    layer.dataset.outlierComment = outlierCommentActive ? 'active' : 'idle';
    layer.dataset.worstFine = worstFineActive ? 'active' : 'idle';
    layer.dataset.sloppyPreset = sloppyPresetActive ? sloppyPresetName : 'idle';
    layer.dataset.strokePicker = strokePickerActive ? strokeStyleName : 'idle';
    layer.dataset.canvasSwatch = canvasSwatchActive ? String(canvasSwatchIndex) : 'idle';
    layer.dataset.embedScene = embedSceneActive ? 'active' : 'idle';
    layer.dataset.liveRoom = liveRoomActive ? 'active' : 'idle';
    layer.dataset.obsidianLib = obsidianLibActive ? 'active' : 'idle';
    layer.dataset.boxesArrows = boxesArrowsActive ? 'active' : 'idle';
    layer.dataset.arrowBind = arrowBindActive ? 'active' : 'idle';
    layer.dataset.eraserBlock = eraserBlockActive ? 'active' : 'idle';
    layer.dataset.plusComment = plusCommentActive ? 'active' : 'idle';
    layer.dataset.hwStencils = hwStencilsActive ? 'active' : 'idle';
    layer.dataset.laserWand = laserWandActive ? 'active' : 'idle';
    layer.dataset.welcomeScreen = welcomeScreenActive ? 'active' : 'idle';
    if (scene && scene.points.length >= 2) {
      if (arrowBindActive) {
        const m = resolveArrowBindMoment(scene, pinnedPoint, formatCompactNumber);
        layer.dataset.momentReadout = t(m.readoutEn, m.readoutZh);
      } else if (eraserBlockActive) {
        const m = resolveEraserBlockMoment(scene, formatCompactNumber);
        layer.dataset.momentReadout = t(m.readoutEn, m.readoutZh);
      } else if (plusCommentActive) {
        const m = resolvePlusCommentMoment(scene, pinnedPoint, formatCompactNumber);
        layer.dataset.momentReadout = t(m.readoutEn, m.readoutZh);
      } else if (hwStencilsActive) {
        const m = resolveHwStencilsMoment(scene, formatCompactNumber);
        layer.dataset.momentReadout = t(m.readoutEn, m.readoutZh);
      } else if (laserWandActive) {
        const m = resolveLaserWandMoment(scene, formatCompactNumber);
        layer.dataset.momentReadout = t(m.readoutEn, m.readoutZh);
      } else if (welcomeScreenActive) {
        const m = resolveWelcomeScreenMoment(scene, formatCompactNumber);
        layer.dataset.momentReadout = t(m.readoutEn, m.readoutZh);
      } else {
        layer.dataset.momentReadout = '';
      }
    } else {
      layer.dataset.momentReadout = '';
    }
    layer.dataset.robotCharacter = lastRobotReaction?.tie
      ? 'tie-shrug'
      : lastRobotReaction?.signLine1
        ? 'placard'
        : 'ready';
    layer.dataset.robotSign = lastRobotReaction?.signLine1 ?? '';
    layer.dataset.robotRatio = lastRobotReaction ? lastRobotReaction.ratioValue.toFixed(2) : '';
    layer.dataset.robotTieGap = lastRobotReaction?.tie
      ? lastRobotReaction.tie.pctGap.toFixed(1)
      : '';
    layer.dataset.robotTieSeriesA = lastRobotReaction?.tie?.seriesA ?? '';
    layer.dataset.robotTieSeriesB = lastRobotReaction?.tie?.seriesB ?? '';
  }

  function scheduleRender() {
    if (raf || document.hidden) return;
    raf = requestAnimationFrame(renderFrame);
  }

  function buildPrecisionGroups(points: RichPoint[]) {
    const groups = new Map<string, RichPoint[]>();
    for (const p of points) {
      const key = (p.precision || '').trim().toUpperCase();
      if (!key) continue;
      const list = groups.get(key) ?? [];
      list.push(p);
      groups.set(key, list);
    }
    if (groups.size === 0) {
      for (const p of points) {
        const fallback = shortHardware(p.name || p.hwKey || 'OBS');
        if (!fallback) continue;
        const list = groups.get(fallback) ?? [];
        list.push(p);
        groups.set(fallback, list);
      }
    }
    return [...groups.entries()]
      .sort((a, b) => b[1].length - a[1].length || a[0].localeCompare(b[0]))
      .slice(0, 3);
  }

  function toggleGhostOverlay(fromCtrlZ = false) {
    if (!scene) return;
    if (fromCtrlZ) {
      const priorFilteredSnap =
        scene.points.length >= 2
          ? captureNormalizedFrontier(scene, t('Filtered slice', '筛选切片'))
          : undefined;
      const undoRes = options.onUndoLegendShortcut?.();
      if (undoRes?.didUndo) {
        if (priorFilteredSnap) ghostSnapshot = priorFilteredSnap;
        ghostActive = true;
        ghostUntil = 0;
        const snap = ghostSnapshot ?? buildRunnerUpGhost(scene);
        onStatus(
          t(
            `Arch_Reviewer: Ctrl+Z restored legend filter (${undoRes.label || 'all series'}) · ghost curve ${snap.kneeHw}${snap.kneeY ? ` (${snap.kneeY})` : ''} preserved.`,
            `Arch_Reviewer：Ctrl+Z 已撤销图例筛选（恢复 ${undoRes.label || '全部序列'}）· 保留筛选前残影 ${snap.kneeHw}${snap.kneeY ? `（${snap.kneeY}）` : ''}。`,
          ),
          'wire',
        );
        toolbarSignature = '';
        rebuildToolbar();
        scheduleRender();
        return;
      }
    }
    if (ghostActive) {
      ghostActive = false;
      ghostUntil = 0;
      onStatus(
        t('Arch_Reviewer: Hid frontier ghost overlay.', 'Arch_Reviewer：已收起前沿残影对比层。'),
        'tap',
      );
    } else {
      ghostActive = true;
      ghostUntil = 0;
      const snap = ghostSnapshot ?? buildRunnerUpGhost(scene);
      const nowHw = shortHardware(scene.knee.name);
      const nowY = formatCompactNumber(scene.knee.rawY);
      onStatus(
        t(
          `Arch_Reviewer: Frontier ghost overlay — ${snap.label} ${snap.kneeHw}${snap.kneeY ? ` (${snap.kneeY})` : ''} vs live knee ${nowHw}${nowY ? ` (${nowY})` : ''}${fromCtrlZ ? ' (no prior legend filter to undo)' : ''}.`,
          `Arch_Reviewer：前沿残影对比层 —— ${snap.label} ${snap.kneeHw}${snap.kneeY ? `（${snap.kneeY}）` : ''} 对比当前拐点 ${nowHw}${nowY ? `（${nowY}）` : ''}${fromCtrlZ ? '（当前无待撤销的图例筛选）' : ''}。`,
        ),
        'wire',
      );
    }
    toolbarSignature = '';
    rebuildToolbar();
    scheduleRender();
  }

  function triggerKneeHighlight() {
    if (!scene) return;
    const ts = performance.now();
    kneeStart = ts;
    kneeHighlightedUntil = ts + 4500;
    const hw = shortHardware(scene.knee.name);
    const xTxt = formatCompactNumber(scene.knee.rawX);
    const yTxt = formatCompactNumber(scene.knee.rawY);
    onStatus(
      t(
        `Stick figure: Curved callout to Pareto knee ${hw}${yTxt ? ` (${xTxt} → ${yTxt})` : ''}.`,
        `火柴人：弯箭头指向帕累托拐点 ${hw}${yTxt ? `（${xTxt} → ${yTxt}）` : ''}。`,
      ),
      'pencil',
    );
    toolbarSignature = '';
    rebuildToolbar();
    scheduleRender();
  }

  function toggleGroupFromToolbar() {
    if (!scene) return;
    if (groupSticky) {
      groupSticky = false;
      groupUntil = 0;
      groupPoints = [];
      onStatus(
        t('Arch_Reviewer: Released group selection.', 'Arch_Reviewer：已取消组合框选。'),
        'tap',
      );
    } else {
      const cluster = selectDefaultCluster(scene);
      groupSticky = true;
      triggerGroupSelection(cluster, 'toolbar');
    }
    toolbarSignature = '';
    rebuildToolbar();
    scheduleRender();
  }

  function toggleStampsFromToolbar() {
    if (!scene) return;
    stampsHighlighted = !stampsHighlighted;
    toolbarSignature = '';
    rebuildToolbar();
    renderFrame();
    const counts = lastDrawnStampBreakdown;
    if (!stampsHighlighted) {
      onStatus(
        t(
          `Mood robot: Resting margin stamps (${counts.total} drawn).`,
          `情绪机器人：架构印章已切回轻描模式（绘出 ${counts.total} 枚）。`,
        ),
        counts.total > 0 ? 'tap' : undefined,
      );
    } else if (counts.total === 0) {
      onStatus(
        t(
          'Mood robot: No free slot to stamp hardware tiers at this zoom.',
          '情绪机器人：当前视野无空位可盖架构印章。',
        ),
        undefined,
      );
    } else {
      const partsEn = [
        counts.rack > 0 ? `${counts.rack} rack/disagg` : '',
        counts.node > 0 ? `${counts.node} node` : '',
        counts.die > 0 ? `${counts.die} single-die` : '',
      ]
        .filter(Boolean)
        .join(', ');
      const partsZh = [
        counts.rack > 0 ? `机柜/分离 ${counts.rack}` : '',
        counts.node > 0 ? `多卡节点 ${counts.node}` : '',
        counts.die > 0 ? `单芯 ${counts.die}` : '',
      ]
        .filter(Boolean)
        .join('、');
      onStatus(
        t(
          `Mood robot: Stamped ${counts.total} library shapes — ${partsEn}.`,
          `情绪机器人：已盖上 ${counts.total} 枚架构印章 —— ${partsZh}。`,
        ),
        'stamp',
      );
    }
  }

  function toggleFollowFromToolbar() {
    if (!scene) return;
    followActive = !followActive;
    const ratio =
      scene.highest.rawY && scene.widest.rawY && scene.widest.rawY > 0
        ? `${(scene.highest.rawY / scene.widest.rawY).toFixed(1)}×`
        : `${scene.frontier.length} pts`;
    onStatus(
      followActive
        ? t(
            `Following Arch_Reviewer · Pareto witness ${ratio} (${shortHardware(scene.highest.name)} vs ${shortHardware(scene.widest.name)}).`,
            `正在跟随 Arch_Reviewer · 帕累托量尺跨度 ${ratio}（${shortHardware(scene.highest.name)} 对比 ${shortHardware(scene.widest.name)}）。`,
          )
        : t('Stopped following Arch_Reviewer viewport.', '已退出跟随 Arch_Reviewer 视角。'),
      followActive ? 'route' : 'tap',
    );
    toolbarSignature = '';
    rebuildToolbar();
    scheduleRender();
  }

  function rebuildToolbar() {
    if (!scene || scene.points.length < 2) {
      if (!emptyZoomActive) toolbar.hidden = true;
      return;
    }
    const precisionEntries = buildPrecisionGroups(scene.points);
    const singlePrecisionAll =
      precisionEntries.length === 1 && precisionEntries[0]![1].length === scene.points.length;
    const zh = isZhLocale();
    const now = performance.now();
    const ghostShowing = ghostActive || now < ghostUntil;
    const reviewShowing = reviewThreadActive || Boolean(pinnedPoint);
    const hintsOnPlot = isWelcomeHintsOnPlot(now);
    const tieOnPlot = isTieBubbleOnPlot(now) && Boolean(lastRobotReaction?.tie);
    const sig = `${zh ? 'zh' : 'en'}|${activePrecision}|${groupSticky}|${stampsHighlighted}|${ghostShowing}|${followActive}|${reviewShowing}|${onionActive}|${snapGuidesActive}|${libraryAuditActive}|${sloppinessMode}|${hintsOnPlot}|${welcomeHintsPinned}|${tieOnPlot}|${t2dActive}|${eraserState?.mode ?? ''}|${collabAuditorActive}|${sysdesignActive}|${Boolean(lockedPointSnap)}|${tieShrugForced}|${mermaidPlotActive}|${wirecodeActive}|${hoverLaserActive}|${twoPinActive}|${outlierCommentActive}|${worstFineActive}|${sloppyPresetActive}:${sloppyPresetName}|${strokePickerActive}:${strokeStyleName}|${canvasSwatchActive}:${canvasSwatchIndex}|${embedSceneActive}|${liveRoomActive}|${obsidianLibActive}|${boxesArrowsActive}|${arrowBindActive}|${eraserBlockActive}|${plusCommentActive}|${hwStencilsActive}|${laserWandActive}|${welcomeScreenActive}|${Boolean(
      duel && now < duel.holdUntil,
    )}|${lastRobotReaction?.tie?.bubbleEn ?? ''}|${precisionEntries.map(([k, list]) => `${k}:${list.length}`).join(',')}`;
    syncPhoneJumpLabels();
    syncT2dBarDom();
    if (sig === toolbarSignature && !toolbar.hidden) return;
    const activeEl = document.activeElement;
    const focusedToolId =
      activeEl instanceof HTMLButtonElement && toolbar.contains(activeEl)
        ? (activeEl.dataset.excalidrawTool ?? '')
        : '';
    toolbarSignature = sig;
    toolbar.hidden = false;
    toolbar.setAttribute(
      'aria-label',
      zh ? 'Excalidraw 画布数据工具栏' : 'Excalidraw canvas data tools',
    );
    toolbar.replaceChildren();

    // 1. Welcome curved arrow to Pareto knee
    toolbar.append(
      makeToolButton(
        'knee',
        'M2 13Q5 4 13 3M10 2L13.5 3L11.5 6.5',
        zh ? '拐点箭头' : 'Knee arrow',
        now < kneeHighlightedUntil,
        () => {
          triggerKneeHighlight();
        },
        '1',
      ),
    );

    // 2..4. Excalidraw Frame containers (precision or Rack-vs-Node split when fixture is all one precision)
    const shapeIcons = ['M2.5 3.5h11v9h-11z', 'M8 2L14 8L8 14L2 8Z', 'M8 3a5.5 5 0 1 0 0.01 0Z'];
    precisionEntries.forEach(([prec, members], idx) => {
      const active = activePrecision === prec;
      const btnLabel = singlePrecisionAll
        ? zh
          ? `${prec} 全量(${members.length})·分框`
          : `${prec} (all ${members.length}) · Frames`
        : `${prec} · ${members.length}`;
      toolbar.append(
        makeToolButton(
          `precision:${prec}`,
          shapeIcons[idx % shapeIcons.length]!,
          btnLabel,
          active,
          () => {
            if (!scene) return;
            if (activePrecision === prec) {
              activePrecision = '';
              onStatus(
                t(
                  `GPU_Planner: Cleared ${prec} frame container.`,
                  `GPU_Planner：已收起 ${prec} 框架容器。`,
                ),
                'tap',
              );
            } else {
              activePrecision = prec;
              if (!groupSticky) groupUntil = 0;
              if (singlePrecisionAll) {
                const rackPts = members.filter((p) => classifyHardwareTier(p) === 'rack');
                const nodePts = members.filter((p) => classifyHardwareTier(p) !== 'rack');
                onStatus(
                  t(
                    `GPU_Planner: All ${members.length} visible runs are ${prec} — framed Rack/Disagg (${rackPts.length}) vs Node (${nodePts.length}) sub-frames.`,
                    `GPU_Planner：当前全部 ${members.length} 个观测均为 ${prec} —— 已按机柜/分离（${rackPts.length}）与单节点（${nodePts.length}）分框对比。`,
                  ),
                  'pick',
                );
              } else {
                const topPt = members.reduce((best, p) => (p.y < best.y ? p : best), members[0]!);
                const yTxt = formatCompactNumber(topPt.rawY);
                onStatus(
                  t(
                    `GPU_Planner: Framed ${members.length} ${prec} points · top ${shortHardware(topPt.name)}${yTxt ? ` (${yTxt})` : ''}.`,
                    `GPU_Planner：已框出 ${members.length} 个 ${prec} 观测点 · 峰值 ${shortHardware(topPt.name)}${yTxt ? `（${yTxt}）` : ''}。`,
                  ),
                  'pick',
                );
              }
            }
            toolbarSignature = '';
            rebuildToolbar();
            scheduleRender();
          },
          String(idx + 2),
        ),
      );
    });

    if (precisionEntries.length >= 2) {
      const multiActive = activePrecision === 'ALL';
      toolbar.append(
        makeToolButton(
          'precision:ALL',
          'M1.5 2.5h5.5v5h-5.5zM9 8.5h5.5v5h-5.5z',
          zh ? '多精度同框' : 'Compare frames',
          multiActive,
          () => {
            if (!scene) return;
            activePrecision = multiActive ? '' : 'ALL';
            onStatus(
              multiActive
                ? t(
                    'GPU_Planner: Closed multi-precision frames.',
                    'GPU_Planner：已关闭多精度同框对比。',
                  )
                : t(
                    `GPU_Planner: Framed ${precisionEntries.map(([k, m]) => `${k} (${m.length})`).join(' vs ')} side-by-side.`,
                    `GPU_Planner：同屏框出 ${precisionEntries.map(([k, m]) => `${k}（${m.length}）`).join(' 对比 ')}。`,
                  ),
              'pick',
            );
            toolbarSignature = '';
            rebuildToolbar();
            scheduleRender();
          },
          'M',
        ),
      );
    }

    // 5. 8-handle Excalidraw group selection box with real spread
    toolbar.append(
      makeToolButton(
        'group',
        'M3 3h10v10H3zM1.8 1.8h2.4v2.4H1.8zM11.8 1.8h2.4v2.4h-2.4zM1.8 11.8h2.4v2.4H1.8zM11.8 11.8h2.4v2.4h-2.4z',
        zh ? '八柄框选' : '8-handle box',
        groupSticky,
        () => {
          toggleGroupFromToolbar();
        },
        'B',
      ),
    );

    // 6. Hardware-tier library stamps — counts strictly match canvas-drawn stamps
    toolbar.append(
      makeToolButton(
        'stamps',
        'M3 4.5a5 2 0 1 0 10 0a5 2 0 1 0 -10 0M3 4.5v7c0 1.1 2.2 2 5 2s5-.9 5-2v-7',
        zh ? '硬件印章' : 'Tier stamps',
        stampsHighlighted,
        () => {
          toggleStampsFromToolbar();
        },
        'S',
      ),
    );

    // 7. Two collaborator cursors with laser trails racing along competing series
    toolbar.append(
      makeToolButton(
        'duel',
        'M2 13L7 8L9 10L14 3M11 3h3v3',
        zh ? '激光对决' : 'Laser duel',
        Boolean(duel && now < duel.holdUntil),
        () => {
          triggerLaserDuel('toolbar');
        },
        'K',
      ),
    );

    // 8. Ctrl+Z Undo Ghost Frontier Layer (Fan addition)
    toolbar.append(
      makeToolButton(
        'ghost',
        'M6 4L2.5 7.5L6 11M3 7.5h6.5a3.5 3.5 0 1 1 0 7H7',
        zh ? '残影对比' : 'Undo ghost',
        ghostShowing,
        () => {
          toggleGhostOverlay(false);
        },
        'Z',
      ),
    );

    // 9. Following Arch_Reviewer green viewport spotlight + Pareto witness ratio (Original addition)
    toolbar.append(
      makeToolButton(
        'follow',
        'M1.8 8s2.4-4.2 6.2-4.2S14.2 8 14.2 8s-2.4 4.2-6.2 4.2S1.8 8 1.8 8zM8 6.2a1.8 1.8 0 1 0 0 3.6a1.8 1.8 0 1 0 0-3.6z',
        zh ? '跟随视角' : 'Follow mode',
        followActive,
        () => {
          toggleFollowFromToolbar();
        },
        'F',
      ),
    );

    // 10. Review-thread pin (#1) + p99 minus median TTFT tail-excess bracket
    toolbar.append(
      makeToolButton(
        'thread',
        'M8 2a4.2 4.2 0 0 1 4.2 4.2c0 2.7-4.2 7.5-4.2 7.5S3.8 8.9 3.8 6.2A4.2 4.2 0 0 1 8 2zM8 4.8v2.8',
        zh ? '评审钉' : 'Review pin',
        reviewShowing,
        () => {
          triggerReviewThread();
        },
        'C',
      ),
    );

    // 11. Version-history onion skin across run dates / tracing sheets
    toolbar.append(
      makeToolButton(
        'onion',
        'M3 5.5L8 3l5 2.5L8 8L3 5.5zM3 8.5L8 11l5-2.5M3 11.2L8 13.7l5-2.5',
        zh ? '描图历史' : 'Onion skin',
        onionActive,
        () => {
          triggerOnionSkin('toolbar');
        },
        'O',
      ),
    );

    // 12. Red object-snap alignment guides across (TP, precision) cohort
    toolbar.append(
      makeToolButton(
        'guides',
        'M2 8h12M8 2v12M5.5 5.5l5 5M10.5 5.5l-5 5',
        zh ? '对齐辅助线' : 'Snap guides',
        snapGuidesActive,
        () => {
          triggerSnapGuides();
        },
        'G',
      ),
    );

    // 13. Reusable library-instance audit (❖ Main -> ◇ Instances & P/D overrides)
    toolbar.append(
      makeToolButton(
        'audit',
        'M8 2.2L10.4 4.6L8 7L5.6 4.6L8 2.2zM8 9L10.4 11.4L8 13.8L5.6 11.4L8 9zM2.4 8L4.8 5.6L7.2 8L4.8 10.4L2.4 8zM8.8 8L11.2 5.6L13.6 8L11.2 10.4L8.8 8z',
        zh ? '组件审计' : 'Library audit',
        libraryAuditActive,
        () => {
          triggerLibraryAudit();
        },
        'L',
      ),
    );

    // 14. Original fan set piece: Excalidraw Sloppiness stroke roughness switcher
    const slopLabel =
      sloppinessMode === 'cartoonist'
        ? zh
          ? '潦草：漫画家'
          : 'Sloppiness: Cartoonist'
        : sloppinessMode === 'architect'
          ? zh
            ? '潦草：建筑师'
            : 'Sloppiness: Architect'
          : zh
            ? '笔触潦草度'
            : 'Sloppiness';
    toolbar.append(
      makeToolButton(
        'sloppiness',
        'M2 5c2-2 4 2 6 0s4 2 6 0M2 9.5c1.5-2.8 3.5 2.8 5.5 0s3.5 2.8 6.5 0M2 13.2h12',
        slopLabel,
        sloppinessMode !== 'artist',
        () => {
          cycleSloppiness();
        },
        'W',
      ),
    );

    // 15. Excalidraw welcome-screen onboarding hint arrows to Leader, Cheapest & Model control
    toolbar.append(
      makeToolButton(
        'hints',
        'M3 3h4v4H3zM9 9h4v4H9zM7 5c2.8 0 4 1.2 4 4M9.4 7.8L11 9.5l1.6-1.7',
        zh ? '导览提示' : 'Welcome hints',
        hintsOnPlot,
        () => {
          triggerWelcomeHints();
        },
        'H',
      ),
    );

    // 16. Excalidraw Text-to-Diagram prompt bar + live pipeline sketch
    toolbar.append(
      makeToolButton(
        't2d',
        'M2 3.5h5v3H2zM9 3.5h5v3H9zM7 5h2M4.5 6.5v3h7v-3M5 10.5h6v2.5H5z',
        zh ? '文本转图' : 'Text → diagram',
        t2dActive,
        () => {
          triggerTextToDiagram();
        },
        '/',
      ),
    );

    // 17. Excalidraw Eraser / Pencil stroke-by-stroke series sweep
    toolbar.append(
      makeToolButton(
        'eraser',
        'M3 11.5L9.5 5a1.5 1.5 0 0 1 2.1 0l1.9 1.9a1.5 1.5 0 0 1 0 2.1L8.5 14H4.5L3 12.5zM6.5 8l4 4',
        eraserState?.mode === 'restore'
          ? zh
            ? '铅笔重描'
            : 'Pencil restore'
          : zh
            ? '橡皮预览'
            : 'Eraser preview',
        Boolean(eraserState),
        () => {
          triggerEraserSweep();
        },
        'E',
      ),
    );

    // 18. Third collaborator TCO_Auditor joins + follows you with cost/perf delta vs leader
    toolbar.append(
      makeToolButton(
        'collab3',
        'M3 3l4.2 9.5l1.6-3.8l3.8-1.6L3 3zM10.5 10.5a2.2 2.2 0 1 0 3.1 3.1a2.2 2.2 0 1 0 -3.1-3.1z',
        zh ? '协作者跟看' : 'TCO follow',
        collabAuditorActive,
        () => {
          triggerThirdCollaborator();
        },
        'J',
      ),
    );

    // 19. System-design interview whiteboard (LB -> GPU Pool -> KV Cache)
    toolbar.append(
      makeToolButton(
        'sysdesign',
        'M1.8 5.5h3.4v5H1.8zM6.3 4h3.4v8H6.3zM10.8 5.5h3.4v5h-3.4zM5.2 8h1.1M9.7 8h1.1',
        zh ? '架构白板' : 'System design',
        sysdesignActive,
        () => {
          triggerSystemDesign();
        },
        'D',
      ),
    );

    // 20. Lock / Unlock pinned observation (red locked selection outline + zoom-safe binding)
    toolbar.append(
      makeToolButton(
        'lockpin',
        'M4.5 7.5V5.6a3.5 3.5 0 0 1 7 0v1.9M3.5 7.5h9v6h-9zM8 9.8v1.6',
        lockedPointSnap ? (zh ? '解锁观测点' : 'Unlock point') : zh ? '锁定观测点' : 'Lock point',
        Boolean(lockedPointSnap),
        () => {
          toggleLockSelection();
        },
        'X',
      ),
    );

    // 21. Robot Tie Shrug bubble (closest two series % delta)
    toolbar.append(
      makeToolButton(
        'tieshrug',
        'M3 9.5l2.5-3h5l2.5 3M5.5 12h5M8 3.5v2',
        zh ? '平局耸肩' : 'Tie shrug',
        tieOnPlot,
        () => {
          toggleTieShrug();
        },
        'T',
      ),
    );

    // 22. Mermaid-to-Excalidraw flowchart of selected series
    toolbar.append(
      makeToolButton(
        'mermaidplot',
        'M2.5 3h4v3h-4zM8 7l2.5 2.5L8 12l-2.5-2.5zM10.5 9.5h3v3h-3z',
        zh ? 'Mermaid流程图' : 'Mermaid flow',
        mermaidPlotActive,
        () => {
          triggerMermaidPlot();
        },
        'N',
      ),
    );

    // 23. Wireframe-to-Code blueprint on Export
    toolbar.append(
      makeToolButton(
        'wirecode',
        'M5.5 4.5L2.5 8l3 3.5M10.5 4.5l3 3.5-3 3.5M8.8 3.5l-1.6 9',
        zh ? '线框转代码' : 'Wireframe → code',
        wirecodeActive,
        () => {
          triggerWireframeCode(false);
        },
        'Y',
      ),
    );

    // 24. Laser pointer trail + signed hover delta
    toolbar.append(
      makeToolButton(
        'hoverlaser',
        'M2.5 13.5C5 10 8 9 12.5 3.5M10 3.2h2.8V6',
        zh ? '激光笔轨迹' : 'Laser trail',
        hoverLaserActive,
        () => {
          triggerHoverLaser();
        },
        'R',
      ),
    );

    // 25. Two-pin frame + arrow binding with signed difference
    toolbar.append(
      makeToolButton(
        'twopin',
        'M2.5 5.5h4v5h-4zM9.5 5.5h4v5h-4zM6.5 8h3',
        zh ? '双钉差值' : 'Two-pin Δ',
        twoPinActive,
        () => {
          triggerTwoPinDelta();
        },
        'P',
      ),
    );

    // 26. Excalidraw+ comment thread on statistical outlier
    toolbar.append(
      makeToolButton(
        'outlier',
        'M2.5 3.5h11v7.5H7l-3 2.5v-2.5H2.5z',
        zh ? '离群批注' : 'Outlier note',
        outlierCommentActive,
        () => {
          triggerOutlierComment();
        },
        'Q',
      ),
    );

    // 27. Hand-drawn "This is fine" doodle on worst visible point
    toolbar.append(
      makeToolButton(
        'worstfine',
        'M8 2.5c2.2 2.4 3.8 4.2 3.8 6.5a3.8 3.8 0 0 1-7.6 0c0-2.3 1.6-4.1 3.8-6.5z',
        zh ? '最差涂鸦' : 'Worst doodle',
        worstFineActive,
        () => {
          triggerWorstFineDoodle();
        },
        'V',
      ),
    );

    // 28. Excalidraw pencil mark + Sloppiness presets (Architect / Artist / Cartoonist)
    toolbar.append(
      makeToolButton(
        'sloppypreset',
        'M2.5 12.5l2.2-.5 6.8-6.8-1.7-1.7-6.8 6.8-.5 2.2zM9.8 3.5l1.7 1.7',
        zh ? '笔触潦草度' : 'Sloppiness',
        sloppyPresetActive,
        () => {
          triggerSloppyPreset();
        },
        '5',
      ),
    );

    // 29. Stroke-style (solid/dashed/dotted) + arrowhead picker
    toolbar.append(
      makeToolButton(
        'strokepicker',
        'M2 5h12M2 8.5h3m2 0h3m2 0h2M2 12h8l2-1.5v3L10 12',
        zh ? '线型箭头' : 'Stroke & arrow',
        strokePickerActive,
        () => {
          triggerStrokePicker();
        },
        '6',
      ),
    );

    // 30. Hamburger menu "Canvas background" swatches
    toolbar.append(
      makeToolButton(
        'canvasswatch',
        'M2.5 4.5h11M2.5 8h11M2.5 11.5h6M11.5 10.5h2v2h-2z',
        zh ? '画布色板' : 'Canvas bg',
        canvasSwatchActive,
        () => {
          triggerCanvasSwatch();
        },
        '7',
      ),
    );

    // 31. Export-to-SVG / "Embed scene (.excalidraw.png)"
    toolbar.append(
      makeToolButton(
        'embedscene',
        'M3 3.5h10v9H3zM5.5 9.5l2-2.2 1.8 1.8 1.5-1.4',
        zh ? '嵌入场景' : 'Embed scene',
        embedSceneActive,
        () => {
          triggerEmbedScene();
        },
        '8',
      ),
    );

    // 32. Collaboration "Live" room link (#room=...)
    toolbar.append(
      makeToolButton(
        'liveroom',
        'M5 8a2.2 2.2 0 1 0 0-4.4A2.2 2.2 0 0 0 5 8zm6 0a2.2 2.2 0 1 0 0-4.4A2.2 2.2 0 0 0 11 8zM2.5 12.5c0-1.6 1.2-2.6 2.8-2.6h5.4c1.6 0 2.8 1 2.8 2.6',
        zh ? '实时房间' : 'Live room',
        liveRoomActive,
        () => {
          triggerLiveRoom();
        },
        '9',
      ),
    );

    // 33. Library browser + Obsidian vault PKM note
    toolbar.append(
      makeToolButton(
        'obsidianlib',
        'M3 3h3v10H3zM7 3h3v10H7zM11 4l2.5 8.8',
        zh ? '素材库笔记' : 'Library + vault',
        obsidianLibActive,
        () => {
          triggerObsidianLib();
        },
        '0',
      ),
    );

    // 34. Classic "Boxes and arrows" system sketch (Queue -> GPU -> KV DB)
    toolbar.append(
      makeToolButton(
        'boxesarrows',
        'M2 5.5h4v5H2zM10 5.5h4v5h-4zM6 8h4m-1.5-1.5L10 8l-1.5 1.5',
        zh ? '方框与箭头' : 'Boxes & arrows',
        boxesArrowsActive,
        () => {
          triggerBoxesArrows();
        },
        'I',
      ),
    );

    // 35. Hand-drawn arrow binding that follows a point
    toolbar.append(
      makeToolButton(
        'arrowbind',
        'M3 12C5 6 9 5 13 4m-2.5-1.2L13 4l-1.2 2.6M13 4a1.5 1.5 0 1 0 0.01 0',
        zh ? '吸附箭头' : 'Bound arrow',
        arrowBindActive,
        () => {
          triggerArrowBind();
        },
        'A',
      ),
    );

    // 36. Freedraw pink rubber eraser trail
    toolbar.append(
      makeToolButton(
        'eraserblock',
        'M4 11.5L9.5 4l3.5 3.2-5.5 7.3H4zM3 14.5h9',
        zh ? '橡皮擦迹' : 'Eraser trail',
        eraserBlockActive,
        () => {
          triggerEraserBlock();
        },
        'U',
      ),
    );

    // 37. Excalidraw+ floating comment pin bubble
    toolbar.append(
      makeToolButton(
        'pluscomment',
        'M8 2.5a4.8 4.8 0 0 1 4.8 4.8c0 2.7-4.8 6.4-4.8 6.4S3.2 10 3.2 7.3A4.8 4.8 0 0 1 8 2.5zM6 7h4M8 5v4',
        zh ? '批注气泡' : 'Excalidraw+ pin',
        plusCommentActive,
        () => {
          triggerPlusComment();
        },
        '[',
      ),
    );

    // 38. Public shape-library stencils (GPU / K8s / AWS / Rack)
    toolbar.append(
      makeToolButton(
        'hwstencils',
        'M2.5 3.5h4.5v4.5H2.5zM9 3.5h4.5v4.5H9zM2.5 9.5h11v3.5h-11z',
        zh ? '硬件模具' : 'HW stencils',
        hwStencilsActive,
        () => {
          triggerHwStencils();
        },
        ']',
      ),
    );

    // 39. Laser pointer decaying crimson trail
    toolbar.append(
      makeToolButton(
        'laserwand',
        'M3 13L11.5 4.5M12 2.5v2M14 4.5h-2M9.5 3l1 1',
        zh ? '激光彗尾' : 'Laser wand',
        laserWandActive,
        () => {
          triggerLaserWand();
        },
        '-',
      ),
    );

    // 40. Excalidraw welcome screen canvas signposts
    toolbar.append(
      makeToolButton(
        'welcomescreen',
        'M3 3.5h10v9H3zM5.5 6.5h5M5.5 9.5h3.5',
        zh ? '欢迎画布' : 'Welcome screen',
        welcomeScreenActive,
        () => {
          triggerWelcomeScreen();
        },
        '=',
      ),
    );

    // Parked chips row for Welcome hints (H) and Tie shrug (T): rendered with stable geometry from first scene
    const parkedRow = document.createElement('div');
    parkedRow.className = 'excalidraw-parked-chips no-export';
    parkedRow.dataset.testid = 'excalidraw-parked-chips';

    const hintsChip = document.createElement('button');
    hintsChip.type = 'button';
    hintsChip.className = 'excalidraw-parked-chip no-export';
    hintsChip.dataset.testid = 'excalidraw-parked-hints-chip';
    hintsChip.dataset.parked = String(!hintsOnPlot);
    hintsChip.setAttribute('aria-pressed', String(hintsOnPlot));
    hintsChip.tabIndex = -1;
    const leadYChip = formatCompactNumber(scene.highest.rawY);
    hintsChip.textContent = zh
      ? `💡 欢迎指引 (H)：榜首 ${shortHardware(scene.highest.name)}${leadYChip ? `（${leadYChip}）` : ''}`
      : `💡 Welcome hints (H): #1 ${shortHardware(scene.highest.name)}${leadYChip ? ` (${leadYChip})` : ''}`;
    hintsChip.addEventListener('click', (e) => {
      e.stopPropagation();
      triggerWelcomeHints();
    });
    parkedRow.append(hintsChip);

    const tieData =
      lastRobotReaction?.tie ??
      computeSeriesTieReaction(scene, formatCompactNumber, hoveredPoint, pinnedPoint, false);
    if (tieData) {
      const tieChip = document.createElement('button');
      tieChip.type = 'button';
      tieChip.className = 'excalidraw-parked-chip no-export';
      tieChip.dataset.testid = 'excalidraw-parked-tie-chip';
      tieChip.dataset.parked = String(!tieOnPlot);
      tieChip.setAttribute('aria-pressed', String(tieOnPlot));
      tieChip.tabIndex = -1;
      tieChip.textContent = zh ? `🤷 ${tieData.bubbleZh} (T)` : `🤷 ${tieData.bubbleEn} (T)`;
      tieChip.addEventListener('click', (e) => {
        e.stopPropagation();
        toggleTieShrug();
      });
      parkedRow.append(tieChip);
    }

    toolbar.append(parkedRow);

    const allBtns = [...toolbar.querySelectorAll<HTMLButtonElement>('button.excalidraw-plot-tool')];
    if (allBtns.length > 0) {
      if (focusedToolId) {
        const matchIdx = allBtns.findIndex((b) => b.dataset.excalidrawTool === focusedToolId);
        if (matchIdx !== -1) rovingToolIndex = matchIdx;
      }
      if (rovingToolIndex >= allBtns.length) rovingToolIndex = 0;
      allBtns.forEach((btn, idx) => {
        btn.tabIndex = idx === rovingToolIndex ? 0 : -1;
      });
      if (focusedToolId) {
        const toFocus =
          allBtns.find((b) => b.dataset.excalidrawTool === focusedToolId) ??
          allBtns[rovingToolIndex];
        toFocus?.focus({ preventScroll: true });
      }
    }
  }

  function summarizeReviewPoint(s: SetPieceScene, pt: RichPoint) {
    const runName = displayRunName(pt);
    let tailEn: string;
    let tailZh: string;
    let braceSpan = 34;
    if (pt.p99Ttft && pt.medianTtft && pt.p99Ttft > pt.medianTtft) {
      const excess = pt.p99Ttft - pt.medianTtft;
      const ratio = pt.p99Ttft / Math.max(0.001, pt.medianTtft);
      braceSpan = Math.max(28, Math.min(58, Math.round(22 + Math.min(4, ratio) * 9)));
      tailEn = `med ${formatSeconds(pt.medianTtft)} → p99 ${formatSeconds(pt.p99Ttft)} (+${formatSeconds(excess)} tail)`;
      tailZh = `中位 ${formatSeconds(pt.medianTtft)} → p99 ${formatSeconds(pt.p99Ttft)}（尾延 +${formatSeconds(excess)}）`;
    } else if (pt.p90Ttft && pt.medianTtft && pt.p90Ttft > pt.medianTtft) {
      const excess = pt.p90Ttft - pt.medianTtft;
      braceSpan = 36;
      tailEn = `med ${formatSeconds(pt.medianTtft)} → p90 ${formatSeconds(pt.p90Ttft)} (+${formatSeconds(excess)} tail)`;
      tailZh = `中位 ${formatSeconds(pt.medianTtft)} → p90 ${formatSeconds(pt.p90Ttft)}（尾延 +${formatSeconds(excess)}）`;
    } else {
      const ys = s.points
        .map((p) => p.rawY)
        .filter((v): v is number => v !== undefined && Number.isFinite(v))
        .sort((a, b) => a - b);
      const medY =
        ys.length === 0
          ? pt.rawY
          : ys.length % 2 === 1
            ? ys[(ys.length - 1) / 2]!
            : (ys[ys.length / 2 - 1]! + ys[ys.length / 2]!) / 2;
      const delta = pt.rawY !== undefined && medY !== undefined ? pt.rawY - medY : 0;
      const sign = delta >= 0 ? '+' : '−';
      tailEn = `Y ${formatCompactNumber(pt.rawY)} vs med ${formatCompactNumber(medY)} (${sign}${formatCompactNumber(Math.abs(delta))})`;
      tailZh = `纵轴 ${formatCompactNumber(pt.rawY)} 对比中位 ${formatCompactNumber(medY)}（${sign}${formatCompactNumber(Math.abs(delta))}）`;
    }
    const parTxt = pt.disagg
      ? `P:TP${pt.prefillTp ?? pt.tp ?? 1}·EP${pt.prefillEp ?? pt.ep ?? 1} → D:TP${pt.decodeTp ?? pt.tp ?? 1}·EP${pt.decodeEp ?? pt.ep ?? 1}`
      : `TP${pt.tp ?? 1}${pt.ep && pt.ep > 1 ? `·EP${pt.ep}` : ''}`;
    const yTxt = formatCompactNumber(pt.rawY);
    const plannerEn = `${parTxt}${yTxt ? ` · ${yTxt}` : ''}`;
    const plannerZh = `${parTxt}${yTxt ? ` · 产出 ${yTxt}` : ''}`;
    return { runName, tailEn, tailZh, plannerEn, plannerZh, braceSpan };
  }

  function syncReviewThreadDom(pt?: RichPoint) {
    if (!scene || !pt || (!reviewThreadActive && !pinnedPoint)) {
      reviewThreadEl.hidden = true;
      reviewThreadEl.replaceChildren();
      return;
    }
    const info = summarizeReviewPoint(scene, pt);
    reviewThreadEl.hidden = false;
    reviewThreadEl.replaceChildren();
    const badge = document.createElement('span');
    badge.className = 'excalidraw-review-thread-badge';
    badge.textContent = '#1';
    const body = document.createElement('span');
    body.className = 'excalidraw-review-thread-body';
    body.textContent = t(
      `${info.runName} — Arch_Reviewer: ${info.tailEn} · GPU_Planner: ${info.plannerEn}`,
      `${info.runName} —— Arch_Reviewer：${info.tailZh} · GPU_Planner：${info.plannerZh}`,
    );
    reviewThreadEl.append(badge, body);
  }

  function triggerReviewThread(explicitPoint?: RichPoint) {
    if (!scene || scene.points.length === 0) return;
    if (explicitPoint) {
      reviewThreadActive = true;
      reviewThreadPoint = explicitPoint;
      pushCallout('thread');
    } else if (reviewThreadActive && !pinnedPoint) {
      reviewThreadActive = false;
      reviewThreadPoint = undefined;
      removeCallout('thread');
      syncReviewThreadDom(undefined);
      onStatus(
        t(
          'Arch_Reviewer: Resolved #1 TTFT tail review thread.',
          'Arch_Reviewer：已收起 #1 尾延评审批注。',
        ),
        'tap',
      );
      toolbarSignature = '';
      rebuildToolbar();
      scheduleRender();
      return;
    } else {
      reviewThreadActive = !reviewThreadActive;
      reviewThreadPoint = pinnedPoint ?? scene.knee;
      if (reviewThreadActive || pinnedPoint) {
        pushCallout('thread');
      } else {
        removeCallout('thread');
      }
    }
    const target = pinnedPoint ?? reviewThreadPoint ?? scene.knee;
    if (!reviewThreadActive && pinnedPoint) {
      syncReviewThreadDom(undefined);
    } else if (reviewThreadActive || pinnedPoint) {
      pushCallout('thread');
      const info = summarizeReviewPoint(scene, target);
      activeActorPose = {
        actorIndex: 2,
        x: target.x,
        y: target.y,
        caption: t(`#1 ${info.runName} · ${info.tailEn}`, `#1 ${info.runName} · ${info.tailZh}`),
        until: performance.now() + 9000,
      };
      syncReviewThreadDom(target);
      onStatus(
        t(
          `Arch_Reviewer (#1 pin on ${info.runName}): ${info.tailEn}.`,
          `Arch_Reviewer（#1 钉选 ${info.runName}）：${info.tailZh}。`,
        ),
        'pencil',
      );
    }
    toolbarSignature = '';
    rebuildToolbar();
    scheduleRender();
  }

  function computeOnionComparison(s: SetPieceScene) {
    const stock = getOnionStockSnapshot();
    const fallbackSelDate =
      stock.selectedDate ||
      s.points.find((p) => p.sliceDateStr)?.sliceDateStr ||
      s.newest?.dateStr ||
      '';
    const prevDate = stock.prevDate || '';
    const projectX = fitAxisProjector(
      s.points
        .filter(
          (p): p is RichPoint & { rawX: number } =>
            typeof p.rawX === 'number' && Number.isFinite(p.rawX),
        )
        .map((p) => ({ raw: p.rawX, px: p.x - s.left })),
      10,
      Math.max(20, s.width - 10),
    );
    const projectY = fitAxisProjector(
      s.points
        .filter(
          (p): p is RichPoint & { rawY: number } =>
            typeof p.rawY === 'number' && Number.isFinite(p.rawY),
        )
        .map((p) => ({ raw: p.rawY, px: p.y - s.top })),
      10,
      Math.max(20, s.height - 10),
    );

    if (stock.status === 'idle' || stock.status === 'loading') {
      return {
        status: 'no-earlier-loaded' as const,
        selectedDate: fallbackSelDate,
        prevDate,
        priorActualDate: prevDate,
        curActualDate: fallbackSelDate,
        pairs: [] as RealOnionPair[],
        targetPoint: pinnedPoint ?? s.knee,
        noMatchDetailEn: 'no earlier run loaded',
        noMatchDetailZh: '未加载更早运行日期数据',
      };
    }

    if (stock.status === 'no-earlier-date' || !prevDate) {
      return {
        status: 'no-earlier-loaded' as const,
        selectedDate: fallbackSelDate,
        prevDate: '',
        priorActualDate: '',
        curActualDate: fallbackSelDate,
        pairs: [] as RealOnionPair[],
        targetPoint: pinnedPoint ?? s.knee,
        noMatchDetailEn: 'no earlier run loaded',
        noMatchDetailZh: '当前切片无更早运行日期',
      };
    }

    const prevByBaseSeries = new Map<string, OnionConfigPoint>();
    for (const entry of stock.prevByConfig.values()) {
      const existing = prevByBaseSeries.get(entry.baseSeriesKey);
      if (!existing || entry.actualDate > existing.actualDate) {
        prevByBaseSeries.set(entry.baseSeriesKey, entry);
      }
    }

    const lookupPrevForPoint = (pt: RichPoint) => {
      const conc = typeof pt.conc === 'number' ? pt.conc : -1;
      const cfgKey = makeOnionConfigKey(pt.hwKey, pt.precision, conc);
      const baseHw = (pt.hw || pt.hwKey.split('_')[0] || '').toLowerCase();
      const baseFw = (pt.framework || '').toLowerCase();
      const baseKey = `${baseHw}|${baseFw}|${(pt.precision || '').toUpperCase()}|${conc}`;
      const curEntry = stock.curByConfig.get(cfgKey);
      const prevEntry = stock.prevByConfig.get(cfgKey) ?? prevByBaseSeries.get(baseKey);
      const curActualDate = curEntry?.actualDate || pt.dateStr || stock.selectedDate;
      return { curEntry, prevEntry, curActualDate };
    };

    const allPairs: RealOnionPair[] = [];
    for (const live of s.points) {
      const { curEntry, prevEntry, curActualDate } = lookupPrevForPoint(live);
      if (!prevEntry) continue;
      // Never compare a carried-forward run against itself on the same measured date.
      if (prevEntry.actualDate >= curActualDate) continue;
      const curRawX = curEntry?.rawX ?? live.rawX;
      const curRawY = curEntry?.rawY ?? live.rawY;
      if (curRawX === undefined || curRawY === undefined) continue;
      const dx = curRawX - prevEntry.rawX;
      const dy = curRawY - prevEntry.rawY;
      if (Math.abs(dx) < 1e-6 && Math.abs(dy) < 1e-6) continue;
      const pct = prevEntry.rawY > 0 ? (dy / prevEntry.rawY) * 100 : 0;
      allPairs.push({
        priorPxX: projectX(prevEntry.rawX),
        priorPxY: projectY(prevEntry.rawY),
        priorRawX: prevEntry.rawX,
        priorRawY: prevEntry.rawY,
        priorActualDate: prevEntry.actualDate,
        curActualDate,
        live,
        deltaX: dx,
        deltaY: dy,
        pctY: pct,
      });
    }

    if (pinnedPoint) {
      const pp = pinnedPoint;
      const pinnedPair = allPairs.find(
        (p) =>
          p.live === pp ||
          (p.live.hwKey === pp.hwKey &&
            p.live.conc === pp.conc &&
            p.live.precision === pp.precision),
      );
      if (pinnedPair) {
        const rest = allPairs.filter((p) => p !== pinnedPair);
        return {
          status: 'matched' as const,
          selectedDate: stock.selectedDate,
          prevDate,
          priorActualDate: pinnedPair.priorActualDate || prevDate,
          curActualDate: pinnedPair.curActualDate || stock.selectedDate,
          pairs: [pinnedPair, ...rest.slice(0, 7)],
          targetPoint: pinnedPoint,
          noMatchDetailEn: '',
          noMatchDetailZh: '',
        };
      }
      const { prevEntry, curActualDate } = lookupPrevForPoint(pinnedPoint);
      const sameCarry = prevEntry && prevEntry.actualDate === curActualDate;
      return {
        status: 'no-match-on-prev' as const,
        selectedDate: stock.selectedDate,
        prevDate,
        priorActualDate: prevEntry?.actualDate || prevDate,
        curActualDate: curActualDate || stock.selectedDate,
        pairs: allPairs.slice(0, 6),
        targetPoint: pinnedPoint,
        noMatchDetailEn: sameCarry
          ? `unchanged since run ${curActualDate}`
          : `no matching run on ${prevDate}`,
        noMatchDetailZh: sameCarry
          ? `沿用 ${curActualDate} 实测未变`
          : `${prevDate} 无匹配历史运行`,
      };
    }

    const frontierSet = new Set(s.frontier);
    allPairs.sort((a, b) => {
      const af = frontierSet.has(a.live) ? 1 : 0;
      const bf = frontierSet.has(b.live) ? 1 : 0;
      if (af !== bf) return bf - af;
      return Math.abs(b.deltaY) - Math.abs(a.deltaY);
    });

    if (allPairs.length > 0) {
      return {
        status: 'matched' as const,
        selectedDate: stock.selectedDate,
        prevDate,
        priorActualDate: allPairs[0]!.priorActualDate || prevDate,
        curActualDate: allPairs[0]!.curActualDate || stock.selectedDate,
        pairs: allPairs.slice(0, 8),
        targetPoint: allPairs[0]!.live,
        noMatchDetailEn: '',
        noMatchDetailZh: '',
      };
    }

    const kneeLookup = lookupPrevForPoint(s.knee);
    const kneeSameCarry =
      kneeLookup.prevEntry && kneeLookup.prevEntry.actualDate === kneeLookup.curActualDate;
    return {
      status: 'no-match-on-prev' as const,
      selectedDate: stock.selectedDate,
      prevDate,
      priorActualDate: kneeLookup.prevEntry?.actualDate || prevDate,
      curActualDate: kneeLookup.curActualDate || stock.selectedDate,
      pairs: [] as RealOnionPair[],
      targetPoint: s.knee,
      noMatchDetailEn: kneeSameCarry
        ? `unchanged since run ${kneeLookup.curActualDate}`
        : `no matching run on ${prevDate}`,
      noMatchDetailZh: kneeSameCarry
        ? `沿用 ${kneeLookup.curActualDate} 实测未变`
        : `${prevDate} 无匹配历史运行`,
    };
  }

  function formatOnionSummary(s: SetPieceScene) {
    const comp = computeOnionComparison(s);
    const best = comp.status === 'matched' ? comp.pairs[0] : undefined;
    const anchor = best?.live ?? comp.targetPoint ?? s.knee;
    if (best) {
      const priorRunDate = best.priorActualDate || comp.prevDate;
      const curRunDate = best.curActualDate || comp.selectedDate;
      const summaryEn = `${displayRunName(best.live)} · ${priorRunDate} → ${curRunDate} · ΔX ${best.deltaX >= 0 ? '+' : '−'}${formatCompactNumber(Math.abs(best.deltaX))} · ΔY ${best.deltaY >= 0 ? '+' : '−'}${formatCompactNumber(Math.abs(best.deltaY))} (${best.pctY >= 0 ? '+' : '−'}${Math.abs(best.pctY).toFixed(1)}%, ${comp.pairs.length} matched)`;
      const summaryZh = `${displayRunName(best.live)} · ${priorRunDate} → ${curRunDate} · ΔX ${best.deltaX >= 0 ? '+' : '−'}${formatCompactNumber(Math.abs(best.deltaX))} · ΔY ${best.deltaY >= 0 ? '+' : '−'}${formatCompactNumber(Math.abs(best.deltaY))}（${best.pctY >= 0 ? '+' : '−'}${Math.abs(best.pctY).toFixed(1)}%，匹配 ${comp.pairs.length} 组）`;
      return { comp, anchor, summaryEn, summaryZh, priorRunDate, curRunDate };
    }
    const priorActual = comp.priorActualDate || comp.prevDate;
    const dateSpan =
      comp.prevDate && comp.selectedDate
        ? priorActual && priorActual !== comp.prevDate
          ? `as of ${comp.prevDate} (run ${priorActual}) → ${comp.selectedDate}`
          : `${comp.prevDate} → ${comp.selectedDate}`
        : comp.selectedDate || t('current slice', '当前切片');
    const targetName = displayRunName(anchor);
    const summaryEn = `${targetName} · ${dateSpan} · ${comp.noMatchDetailEn}`;
    const summaryZh = `${targetName} · ${dateSpan} · ${comp.noMatchDetailZh}`;
    return {
      comp,
      anchor,
      summaryEn,
      summaryZh,
      priorRunDate: priorActual,
      curRunDate: comp.selectedDate,
    };
  }

  function announceOnionState(s: SetPieceScene, playSound: boolean) {
    const { anchor, summaryEn, summaryZh } = formatOnionSummary(s);
    activeActorPose = {
      actorIndex: 3,
      x: anchor.x,
      y: anchor.y,
      caption: t(`⊕ ${summaryEn}`, `⊕ ${summaryZh}`),
      until: performance.now() + 9000,
    };
    onStatus(
      t(`GPU_Planner onion skin: ${summaryEn}.`, `GPU_Planner 历史描图纸：${summaryZh}。`),
      playSound ? 'paper' : undefined,
    );
  }

  function triggerOnionSkin(reason: 'toolbar' | 'date') {
    if (!scene || scene.points.length < 2) return;
    onionActive = reason === 'toolbar' ? !onionActive : true;
    if (onionActive) {
      pushCallout('onion');
      announceOnionState(scene, true);
    } else {
      removeCallout('onion');
      onStatus(
        t(
          'GPU_Planner: Lifted version-history onion-skin sheet.',
          'GPU_Planner：已揭起历史版本描图纸。',
        ),
        'tap',
      );
    }
    toolbarSignature = '';
    rebuildToolbar();
    scheduleRender();
  }

  function buildSnapCohorts(s: SetPieceScene): { label: string; points: RichPoint[] }[] {
    const byTpPrec = new Map<string, RichPoint[]>();
    for (const p of s.points) {
      const tp = p.tp && p.tp > 0 ? `TP${p.tp}` : 'TP1';
      const prec = (p.precision || 'FP8').replaceAll('_', ' ').trim().toUpperCase();
      const label = `${tp} ${prec}`;
      const list = byTpPrec.get(label) ?? [];
      list.push(p);
      byTpPrec.set(label, list);
    }
    const multi = [...byTpPrec.entries()]
      .filter(([, pts]) => pts.length >= 2)
      .sort((a, b) => b[1].length - a[1].length)
      .map(([label, points]) => ({ label, points }));
    if (multi.length > 0) return multi;
    return [{ label: t('All visible', '当前可见'), points: s.points }];
  }

  function resolveSnapCohort(s: SetPieceScene) {
    const cohorts = buildSnapCohorts(s);
    let chosen = cohorts[snapCohortIndex % cohorts.length]!;
    if (snapRowHint) {
      const norm = snapRowHint.toLowerCase();
      const byHint = cohorts.find(
        (c) =>
          norm.includes(c.label.toLowerCase()) ||
          c.points.some((p) => norm.includes(shortHardware(p.name).toLowerCase())),
      );
      if (byHint) chosen = byHint;
    }
    const sortedByX = [...chosen.points].sort((a, b) => (a.rawX ?? a.x) - (b.rawX ?? b.x));
    const medPt = sortedByX[Math.floor(sortedByX.length / 2)] ?? s.knee;
    const xs = sortedByX
      .map((p) => p.rawX)
      .filter((v): v is number => v !== undefined && Number.isFinite(v));
    const ys = [...chosen.points]
      .map((p) => p.rawY)
      .filter((v): v is number => v !== undefined && Number.isFinite(v))
      .sort((a, b) => a - b);
    const medRawY = medOfSortedWithFallback(ys, medPt.rawY);
    const minRawY = ys.length > 0 ? ys[0] : medPt.rawY;
    const maxRawY = ys.length > 0 ? ys.at(-1) : medPt.rawY;
    const medRawX = medOfSortedWithFallback(xs, medPt.rawX);
    return {
      label: chosen.label,
      points: chosen.points,
      anchor: medPt,
      medRawX,
      medRawY,
      minRawY,
      maxRawY,
    };
  }

  function triggerSnapGuides(rowHint?: string) {
    if (!scene || scene.points.length < 2) return;
    const cohorts = buildSnapCohorts(scene);
    if (rowHint !== undefined) {
      snapRowHint = rowHint;
      snapGuidesActive = true;
    } else if (!snapGuidesActive) {
      snapRowHint = '';
      snapGuidesActive = true;
    } else if (snapCohortIndex + 1 < Math.min(3, cohorts.length)) {
      snapCohortIndex += 1;
      snapRowHint = '';
    } else {
      snapGuidesActive = false;
      snapCohortIndex = 0;
      snapRowHint = '';
    }
    if (snapGuidesActive) {
      pushCallout('guides');
      const snap = resolveSnapCohort(scene);
      const msgEn = `Snap ${snap.label} (n=${snap.points.length}) · med Y ${formatCompactNumber(snap.medRawY)} · range ${formatCompactNumber(snap.minRawY)}–${formatCompactNumber(snap.maxRawY)} near ${displayRunName(snap.anchor)}`;
      const msgZh = `对齐 ${snap.label}（样本 n=${snap.points.length}）· 中位 Y ${formatCompactNumber(snap.medRawY)} · 区间 ${formatCompactNumber(snap.minRawY)}–${formatCompactNumber(snap.maxRawY)} · 锚点 ${displayRunName(snap.anchor)}`;
      activeActorPose = {
        actorIndex: 1,
        x: snap.anchor.x,
        y: snap.anchor.y,
        sprite: 'robot-review.webp',
        caption: t(msgEn, msgZh),
        until: performance.now() + 9000,
      };
      onStatus(t(`Mood robot: ${msgEn}.`, `情绪机器人：${msgZh}。`), 'tap');
    } else {
      removeCallout('guides');
      onStatus(
        t(
          'Mood robot: Cleared red object-snap alignment guides.',
          '情绪机器人：已清除红色对齐辅助线。',
        ),
        'tap',
      );
    }
    toolbarSignature = '';
    rebuildToolbar();
    scheduleRender();
  }

  function buildFrameworkGroups(s: SetPieceScene): { fw: string; points: RichPoint[] }[] {
    const map = new Map<string, RichPoint[]>();
    for (const p of s.points) {
      const fw = formatFrameworkDisplay(p.framework, `${p.name} ${p.hwKey}`) || 'Runtime';
      const list = map.get(fw) ?? [];
      list.push(p);
      map.set(fw, list);
    }
    return [...map.entries()]
      .sort((a, b) => b[1].length - a[1].length || a[0].localeCompare(b[0]))
      .map(([fw, points]) => ({ fw, points }));
  }

  function resolveLibraryAudit(s: SetPieceScene) {
    const groups = buildFrameworkGroups(s);
    let chosen = groups[auditFrameworkIndex % groups.length]!;
    if (auditFrameworkHint) {
      const norm = formatFrameworkDisplay(auditFrameworkHint, auditFrameworkHint).toLowerCase();
      const matched = groups.find(
        (g) => g.fw.toLowerCase() === norm || norm.includes(g.fw.toLowerCase()),
      );
      if (matched) chosen = matched;
    }
    const sorted = [...chosen.points].sort((a, b) => a.y - b.y);
    const mainPt = sorted[0] ?? s.highest;
    const instances = sorted.slice(1);
    const overrides = sorted.filter((p) => {
      if (!p.disagg) return false;
      const pTp = p.prefillTp ?? p.tp ?? 1;
      const dTp = p.decodeTp ?? p.tp ?? 1;
      const pEp = p.prefillEp ?? p.ep ?? 1;
      const dEp = p.decodeEp ?? p.ep ?? 1;
      return pTp !== dTp || pEp !== dEp;
    });
    const focusPt = overrides[0] ?? mainPt;
    const ovSample = overrides[0];
    const ovDetail = ovSample
      ? `P:TP${ovSample.prefillTp ?? ovSample.tp ?? 1}·EP${ovSample.prefillEp ?? ovSample.ep ?? 1} → D:TP${ovSample.decodeTp ?? ovSample.tp ?? 1}·EP${ovSample.decodeEp ?? ovSample.ep ?? 1}`
      : `uniform prefill/decode TP${mainPt.tp ?? 1}${mainPt.ep && mainPt.ep > 1 ? `·EP${mainPt.ep}` : ''}`;
    return {
      fw: chosen.fw,
      allPoints: chosen.points,
      mainPt,
      instances,
      overrides,
      focusPt,
      ovDetail,
    };
  }

  function triggerLibraryAudit(frameworkHint?: string) {
    if (!scene || scene.points.length < 2) return;
    const groups = buildFrameworkGroups(scene);
    if (frameworkHint) {
      auditFrameworkHint = frameworkHint;
      libraryAuditActive = true;
    } else if (!libraryAuditActive) {
      auditFrameworkHint = '';
      libraryAuditActive = true;
    } else if (auditFrameworkIndex + 1 < Math.min(3, groups.length)) {
      auditFrameworkIndex += 1;
      auditFrameworkHint = '';
    } else {
      libraryAuditActive = false;
      auditFrameworkIndex = 0;
      auditFrameworkHint = '';
    }
    if (libraryAuditActive) {
      pushCallout('audit');
      const audit = resolveLibraryAudit(scene);
      const detailSuffixEn =
        audit.overrides.length > 0
          ? ` (${displayRunName(audit.focusPt, false)}, ${audit.ovDetail})`
          : ` (${audit.ovDetail})`;
      const detailSuffixZh =
        audit.overrides.length > 0
          ? `（${displayRunName(audit.focusPt, false)}，${audit.ovDetail}）`
          : `（${audit.ovDetail}）`;
      const msgEn = `❖ ${audit.fw} · ${audit.allPoints.length} instances · ${audit.overrides.length} with different prefill/decode parallelism${detailSuffixEn}`;
      const msgZh = `❖ ${audit.fw} · ${audit.allPoints.length} 个实例 · ${audit.overrides.length} 组预填充/解码并行度不同${detailSuffixZh}`;
      activeActorPose = {
        actorIndex: 0,
        x: audit.focusPt.x,
        y: audit.focusPt.y,
        sprite: 'stick-ready.webp',
        caption: t(msgEn, msgZh),
        until: performance.now() + 9000,
      };
      onStatus(t(`Stick figure: ${msgEn}.`, `火柴人：${msgZh}。`), 'stamp');
    } else {
      removeCallout('audit');
      onStatus(
        t('Stick figure: Closed ❖ component library audit.', '火柴人：已关闭 ❖ 组件实例审计。'),
        'tap',
      );
    }
    toolbarSignature = '';
    rebuildToolbar();
    scheduleRender();
  }

  function cycleSloppiness() {
    if (!scene) return;
    sloppinessMode =
      sloppinessMode === 'artist'
        ? 'cartoonist'
        : sloppinessMode === 'cartoonist'
          ? 'architect'
          : 'artist';
    const segs = Math.max(1, scene.frontier.length - 1);
    const kneeLabel = displayRunName(scene.knee);
    const peakY = formatCompactNumber(scene.highest.rawY);
    if (sloppinessMode === 'cartoonist') {
      pushCallout('sloppiness');
      const msgEn = `Sloppiness → Cartoonist (2.85×) · triple-inked ${segs} frontier segments through ${kneeLabel}`;
      const msgZh = `笔触潦草度 → 漫画家（2.85×）· 三重狂草重绘 ${segs} 段帕累托前沿（拐点 ${kneeLabel}）`;
      activeActorPose = {
        actorIndex: 0,
        x: scene.knee.x,
        y: scene.knee.y,
        sprite: 'stick-ready.webp',
        caption: t(
          `Cartoonist! ${segs} segs · ${kneeLabel}`,
          `漫画家笔触！${segs} 段前沿 · ${kneeLabel}`,
        ),
        until: performance.now() + 9000,
      };
      onStatus(t(`Stick figure: ${msgEn}!`, `火柴人：${msgZh}！`), 'pencil');
    } else if (sloppinessMode === 'architect') {
      pushCallout('sloppiness');
      const msgEn = `Sloppiness → Architect (0.08×) · drafted ${segs} straight frontier segments peaking at ${displayRunName(scene.highest, false)}${peakY ? ` (${peakY})` : ''}`;
      const msgZh = `笔触潦草度 → 建筑师（0.08×）· 丁字尺拉直 ${segs} 段前沿，峰值 ${displayRunName(scene.highest, false)}${peakY ? `（${peakY}）` : ''}`;
      activeActorPose = {
        actorIndex: 1,
        x: scene.knee.x,
        y: scene.knee.y,
        sprite: 'robot-review.webp',
        caption: t(`Architect 0.08× · ${segs} segs`, `建筑师直尺 0.08× · ${segs} 段`),
        until: performance.now() + 9000,
      };
      onStatus(t(`Mood robot: ${msgEn}.`, `情绪机器人：${msgZh}。`), 'pencil');
    } else {
      removeCallout('sloppiness');
      activeActorPose = undefined;
      onStatus(
        t(
          'Stick figure: Sloppiness back to Artist (1.0× Virgil hand).',
          '火柴人：笔触潦草度已恢复画师标准（1.0×）。',
        ),
        'tap',
      );
    }
    toolbarSignature = '';
    rebuildToolbar();
    scheduleRender();
  }

  function syncPhoneJumpLabels() {
    const zh = isZhLocale();
    const sheetOpen = toolbar.dataset.phoneSheet === 'open';
    const toolsText = sheetOpen
      ? zh
        ? '✕ 收起工具'
        : '✕ Close tools'
      : zh
        ? '✎ 白板工具'
        : '✎ Tools';
    const plotText = zh ? '↑ 返回图表' : '↑ Plot';
    phoneToolsJumpBtn.tabIndex = 0;
    phonePlotJumpBtn.tabIndex = -1;
    phoneToolsJumpBtn.setAttribute('aria-expanded', String(sheetOpen));
    if (phoneToolsJumpBtn.textContent !== toolsText) {
      phoneToolsJumpBtn.textContent = toolsText;
    }
    phoneToolsJumpBtn.setAttribute(
      'aria-label',
      sheetOpen
        ? zh
          ? '收起 Excalidraw 工具抽屉'
          : 'Close Excalidraw tools sheet'
        : zh
          ? '打开图表底部的 Excalidraw 工具栏'
          : 'Open Excalidraw tools from plot bottom edge',
    );
    if (phonePlotJumpBtn.textContent !== plotText) {
      phonePlotJumpBtn.textContent = plotText;
      phonePlotJumpBtn.setAttribute('aria-label', zh ? '滚回图表顶部' : 'Scroll back to plot');
    }
  }

  function syncPhoneJumpPosition(svgEl: SVGSVGElement) {
    lastBoundSvg = svgEl;
    const isPhone = window.innerWidth < 768;
    if (!isPhone && toolbar.dataset.phoneSheet === 'open') {
      delete toolbar.dataset.phoneSheet;
    }
    syncPhoneJumpLabels();
    const hasScene = Boolean(scene && scene.points.length >= 2 && !toolbar.hidden);
    phoneJumpEl.hidden = !(isPhone && hasScene);
    if (!isPhone || !hasScene) {
      phoneToolsJumpBtn.hidden = true;
      phonePlotJumpBtn.hidden = true;
      return;
    }
    const sheetOpen = toolbar.dataset.phoneSheet === 'open';
    phonePlotJumpBtn.hidden = sheetOpen;
    phoneToolsJumpBtn.hidden = false;
    phoneToolsJumpBtn.setAttribute('aria-expanded', String(sheetOpen));
    if (!sheetOpen) {
      // Closed state: normal-flow static pill inside phoneJumpEl below the chart (0/20 s over plot)
      phoneToolsJumpBtn.style.left = '';
      phoneToolsJumpBtn.style.top = '';
      return;
    }
    const tbRect = toolbar.getBoundingClientRect();
    const measuredBtn = phoneToolsJumpBtn.getBoundingClientRect();
    const pillW = Math.ceil(Math.max(98, measuredBtn.width || 98));
    const pillH = Math.ceil(Math.max(28, measuredBtn.height || 28));
    const fixedX = Math.max(8, window.innerWidth - pillW - 8);
    const fixedY = Math.max(62, Math.round(tbRect.top - pillH - 6));
    phoneToolsJumpBtn.style.left = `${fixedX}px`;
    phoneToolsJumpBtn.style.top = `${fixedY}px`;
  }

  function syncT2dBarDom() {
    if (!t2dActive || !scene || scene.points.length < 2) {
      t2dBarEl.hidden = true;
      return;
    }
    t2dBarEl.hidden = false;
    const zh = isZhLocale();
    const uniqHw: string[] = [];
    for (const pt of [scene.highest, scene.knee, scene.widest, ...scene.points]) {
      const hw = shortHardware(pt.name || pt.hwKey);
      if (hw && !uniqHw.includes(hw)) uniqHw.push(hw);
      if (uniqHw.length >= 4) break;
    }
    const nextSig = `${zh ? 'zh' : 'en'}|${uniqHw.join(',')}`;
    let inputEl = t2dBarEl.querySelector<HTMLInputElement>('[data-testid="excalidraw-t2d-input"]');
    if (nextSig !== t2dChipsSignature || !inputEl) {
      t2dChipsSignature = nextSig;
      t2dBarEl.replaceChildren();
      const labelEl = document.createElement('label');
      labelEl.className = 'excalidraw-t2d-label';
      const inputId = 'excalidraw-t2d-prompt-input';
      labelEl.htmlFor = inputId;
      labelEl.textContent = zh ? '文本 → 架构图：' : 'Text → diagram:';

      inputEl = document.createElement('input');
      inputEl.id = inputId;
      inputEl.type = 'text';
      inputEl.className = 'excalidraw-t2d-input';
      inputEl.dataset.testid = 'excalidraw-t2d-input';
      inputEl.placeholder = zh
        ? '输入硬件（如 B200 / MI355X）…'
        : 'Type hardware (e.g. B200, MI355X)…';
      inputEl.value = t2dQuery;
      inputEl.addEventListener('focus', () => {
        inputEl?.select();
      });
      const applyInputQuery = () => {
        if (!inputEl || !scene) return;
        t2dQuery = inputEl.value;
        const resolved = resolveTextToDiagram(scene, t2dQuery, formatCompactNumber);
        pushCallout('t2d');
        onStatus(
          t(`Stick figure: ${resolved.summaryEn}.`, `火柴人：${resolved.summaryZh}。`),
          'pencil',
        );
        scheduleRender();
      };
      inputEl.addEventListener('input', applyInputQuery);
      inputEl.addEventListener('keydown', (ev) => {
        ev.stopPropagation();
        if (ev.key === 'Enter') {
          ev.preventDefault();
          applyInputQuery();
        }
      });

      const chipsWrap = document.createElement('div');
      chipsWrap.className = 'excalidraw-t2d-chips';
      uniqHw.forEach((hw) => {
        const chip = document.createElement('button');
        chip.type = 'button';
        chip.className = 'excalidraw-t2d-chip';
        chip.dataset.t2dChip = hw;
        chip.textContent = hw;
        chip.addEventListener('click', (ev) => {
          ev.stopPropagation();
          t2dQuery = hw;
          if (inputEl) inputEl.value = hw;
          if (scene) {
            const resolved = resolveTextToDiagram(scene, t2dQuery, formatCompactNumber);
            pushCallout('t2d');
            onStatus(
              t(`Stick figure: ${resolved.summaryEn}.`, `火柴人：${resolved.summaryZh}。`),
              'pencil',
            );
            scheduleRender();
          }
        });
        chipsWrap.append(chip);
      });

      t2dBarEl.append(labelEl, inputEl, chipsWrap);
    } else if (document.activeElement !== inputEl && inputEl.value !== t2dQuery) {
      inputEl.value = t2dQuery;
    }
  }

  function dismissWelcomeHints() {
    if (!welcomeHintsAuto) return;
    welcomeHintsAuto = false;
    welcomeHintsOpenUntil = 0;
    scheduleOverlayParkTimer();
    toolbarSignature = '';
    rebuildToolbar();
    scheduleRender();
  }

  function triggerWelcomeHints() {
    if (!scene || scene.points.length < 2) return;
    if (isWelcomeHintsOnPlot()) {
      welcomeHintsPinned = false;
      welcomeHintsAuto = false;
      welcomeHintsOpenUntil = 0;
      removeCallout('hints');
      onStatus(
        t(
          'Stick figure: Parked welcome-screen hint arrows as toolbar chip.',
          '火柴人：已将欢迎页手绘导览收起至工具栏芯片。',
        ),
        'tap',
      );
    } else {
      welcomeHintsPinned = true;
      welcomeHintsAuto = false;
      welcomeHintsOpenUntil = performance.now() + TRIGGER_PARK_MS;
      pushCallout('hints');
      const peakY = formatCompactNumber(scene.highest.rawY);
      const fastX = formatCompactNumber(scene.widest.rawX);
      const peakRank = scene.lowerIsBetterY ? '#1 Lowest' : '#1';
      const peakRankZh = scene.lowerIsBetterY ? '#1 最低' : '#1';
      const summaryEn = `Welcome hints → ${peakRank} ${displayRunName(scene.highest)}${peakY ? ` (${peakY})` : ''}, Highest X ${displayRunName(scene.widest)}${fastX ? ` (${fastX})` : ''}, plus model selector`;
      const summaryZh = `欢迎页手绘指引 → ${peakRankZh} ${displayRunName(scene.highest)}${peakY ? `（${peakY}）` : ''}、最高横轴 ${displayRunName(scene.widest)}${fastX ? `（${fastX}）` : ''} 及模型选择器`;
      onStatus(t(`Stick figure: ${summaryEn}.`, `火柴人：${summaryZh}。`), 'pencil');
    }
    scheduleOverlayParkTimer();
    toolbarSignature = '';
    rebuildToolbar();
    scheduleRender();
  }

  function triggerTextToDiagram(explicitQuery?: string) {
    if (!scene || scene.points.length < 2) return;
    if (explicitQuery !== undefined) {
      t2dActive = true;
      t2dQuery = explicitQuery;
    } else if (t2dActive) {
      t2dActive = false;
      removeCallout('t2d');
      syncT2dBarDom();
      onStatus(
        t('Stick figure: Closed Text-to-Diagram prompt.', '火柴人：已关闭文本转架构图面板。'),
        'tap',
      );
      toolbarSignature = '';
      rebuildToolbar();
      scheduleRender();
      return;
    } else {
      t2dActive = true;
      if (!t2dQuery.trim()) {
        const chips = listDistinctHardwareChips(scene);
        const leadHw = shortHardware(scene.highest.name || scene.highest.hwKey);
        t2dQuery = chips.find((h) => h !== leadHw) ?? chips[0] ?? leadHw;
      }
    }
    pushCallout('t2d');
    syncT2dBarDom();
    const resolved = resolveTextToDiagram(scene, t2dQuery, formatCompactNumber);
    activeActorPose = makePoseForPoint(
      0,
      resolved.bestPt,
      t(resolved.summaryEn, resolved.summaryZh),
      'stick-ready.webp',
    );
    onStatus(
      t(`Stick figure: ${resolved.summaryEn}.`, `火柴人：${resolved.summaryZh}。`),
      'pencil',
    );
    toolbarSignature = '';
    rebuildToolbar();
    scheduleRender();
  }

  function notifySeriesEraseOrRestore(points: RichPoint[], mode: 'preview' | 'erase' | 'restore') {
    if (!scene || points.length < 2) return;
    const sorted = [...points].sort((a, b) => a.x - b.x);
    const now = performance.now();
    const first = sorted[0]!;
    const peakPt = sorted.reduce(
      (best, p) =>
        p.rawY !== undefined && best.rawY !== undefined
          ? p.rawY > best.rawY
            ? p
            : best
          : p.y < best.y
            ? p
            : best,
      first,
    );
    const seriesName = shortHardware(first.name || first.hwKey || 'Series');
    const nextState: EraserSweepState = {
      mode,
      seriesName,
      pointsNorm: sorted.map((p) => ({
        ux: Math.max(0.02, Math.min(0.98, (p.x - scene!.left) / Math.max(1, scene!.width))),
        uy: Math.max(0.02, Math.min(0.98, (p.y - scene!.top) / Math.max(1, scene!.height))),
        rawX: p.rawX,
        rawY: p.rawY,
        conc: p.conc,
      })),
      peakRunLabel: displayRunName(peakPt),
      peakRawY: peakPt.rawY,
      startedAt: now,
      durationMs: reduced.matches ? 1 : 1250,
      pinned: true,
    };
    eraserState = nextState;
    pushCallout('eraser');
    const verbEn =
      mode === 'preview'
        ? 'Eraser preview: would erase'
        : mode === 'erase'
          ? 'Erased'
          : 'Pencil-restored';
    const verbZh =
      mode === 'preview' ? '橡皮擦预览：将擦除' : mode === 'erase' ? '已擦除' : '铅笔重描恢复';
    onStatus(
      t(
        `Mood robot: ${verbEn} ${nextState.seriesName} (${sorted.length} runs, peak ${formatCompactNumber(nextState.peakRawY)}) vs live knee ${displayRunName(scene.knee)}.`,
        `情绪机器人：${verbZh} ${nextState.seriesName}（共 ${sorted.length} 点，峰值 ${formatCompactNumber(nextState.peakRawY)}）· 当前拐点 ${displayRunName(scene.knee)}。`,
      ),
      mode === 'restore' ? 'pencil' : 'paper',
    );
    toolbarSignature = '';
    rebuildToolbar();
    scheduleRender();
  }

  function triggerEraserSweep() {
    if (!scene || scene.points.length < 2) return;
    if (!eraserState) {
      const preview = buildPreviewEraserSeries(scene);
      notifySeriesEraseOrRestore(preview?.points ?? scene.frontier, 'preview');
    } else if (eraserState.mode === 'preview' || eraserState.mode === 'erase') {
      const now = performance.now();
      const restoredState: EraserSweepState = {
        ...eraserState,
        mode: 'restore',
        startedAt: now,
        durationMs: reduced.matches ? 1 : 1250,
      };
      eraserState = restoredState;
      pushCallout('eraser');
      onStatus(
        t(
          `Stick figure: Pencil-restored ${restoredState.seriesName} stroke-by-stroke (${restoredState.pointsNorm.length} runs, peak ${formatCompactNumber(restoredState.peakRawY)}).`,
          `火柴人：铅笔逐笔重描恢复 ${restoredState.seriesName}（${restoredState.pointsNorm.length} 点，峰值 ${formatCompactNumber(restoredState.peakRawY)}）。`,
        ),
        'pencil',
      );
      toolbarSignature = '';
      rebuildToolbar();
      scheduleRender();
    } else {
      eraserState = undefined;
      removeCallout('eraser');
      onStatus(
        t(
          'Stick figure: Cleared eraser/pencil stroke preview.',
          '火柴人：已收起橡皮/铅笔笔画预览。',
        ),
        'tap',
      );
      toolbarSignature = '';
      rebuildToolbar();
      scheduleRender();
    }
  }

  function triggerThirdCollaborator() {
    if (!scene || scene.points.length < 2) return;
    collabAuditorActive = !collabAuditorActive;
    if (collabAuditorActive) {
      pushCallout('collab3');
      const info = resolveThirdCollaborator(scene, pinnedPoint, formatCompactNumber, hoveredPoint);
      onStatus(
        t(
          `TCO_Auditor: ${info.headlineEn} (${info.stickyLineEn}).`,
          `TCO_Auditor：${info.headlineZh}（${info.stickyLineZh}）。`,
        ),
        'wire',
      );
    } else {
      removeCallout('collab3');
      onStatus(t('TCO_Auditor left live follow mode.', 'TCO_Auditor 已退出实时跟看。'), 'tap');
    }
    toolbarSignature = '';
    rebuildToolbar();
    scheduleRender();
  }

  function triggerSystemDesign() {
    if (!scene || scene.points.length < 2) return;
    sysdesignActive = !sysdesignActive;
    if (sysdesignActive) {
      pushCallout('sysdesign');
      const focus = pinnedPoint ?? scene.knee;
      const ttftTxt = focus.medianTtft ? formatSeconds(focus.medianTtft) : 'live';
      const p99Txt = focus.p99Ttft ? `→P99 ${formatSeconds(focus.p99Ttft)}` : '';
      const yTxt = formatCompactNumber(focus.rawY);
      const summaryEn = `LB (conc ${focus.conc ?? '?'}) → ${shortHardware(focus.name)} GPU Pool (${focus.precision || 'FP8'}) → KV Cache (TTFT ${ttftTxt}${p99Txt}, Y ${yTxt || '?'})`;
      const summaryZh = `负载均衡（并发 ${focus.conc ?? '?'}）→ ${shortHardware(focus.name)} GPU池（${focus.precision || 'FP8'}）→ KV缓存（首字 ${ttftTxt}${p99Txt}，产出 ${yTxt || '?'}）`;
      activeActorPose = makePoseForPoint(1, focus, t(summaryEn, summaryZh), 'robot-review.webp');
      onStatus(
        t(`Arch_Reviewer whiteboard: ${summaryEn}.`, `Arch_Reviewer 系统设计白板：${summaryZh}。`),
        'stamp',
      );
    } else {
      removeCallout('sysdesign');
      onStatus(
        t(
          'Arch_Reviewer: Folded system-design interview whiteboard.',
          'Arch_Reviewer：已收起系统设计面试白板。',
        ),
        'tap',
      );
    }
    toolbarSignature = '';
    rebuildToolbar();
    scheduleRender();
  }

  function toggleLockSelection() {
    if (!scene || scene.points.length === 0) return;
    if (lockedPointSnap) {
      const prevName = lockedPointSnap.runLabel;
      lockedPointSnap = undefined;
      layer.dataset.lockedSelection = 'idle';
      removeCallout('lockpin');
      onStatus(
        t(
          `Mood robot: Unlocked ${prevName} selection outline.`,
          `情绪机器人：已解锁 ${prevName} 的红色锁定框。`,
        ),
        'tap',
      );
    } else {
      const target = pinnedPoint ?? scene.knee;
      lockedPointSnap = snapshotLockedPoint(scene, target);
      layer.dataset.lockedSelection = 'locked';
      pushCallout('lockpin');
      const leader = scene.highest;
      const rawPct =
        target.rawY !== undefined &&
        leader.rawY !== undefined &&
        leader.rawY > 0 &&
        target !== leader
          ? ((target.rawY - leader.rawY) / leader.rawY) * 100
          : undefined;
      const signedPct =
        rawPct === undefined ? '' : `${rawPct >= 0 ? '+' : '−'}${Math.abs(rawPct).toFixed(1)}%`;
      const yGapEn = signedPct ? ` (${signedPct} vs ${shortHardware(leader.name)})` : '';
      const yGapZh = signedPct ? `（对比 ${shortHardware(leader.name)} ${signedPct}）` : '';
      onStatus(
        t(
          `Mood robot: Locked ${displayRunName(target)} (X ${formatCompactNumber(target.rawX)}, Y ${formatCompactNumber(target.rawY)})${yGapEn} — bound arrow re-routes live across zoom.`,
          `情绪机器人：已锁定 ${displayRunName(target)}（横轴 ${formatCompactNumber(target.rawX)}，纵轴 ${formatCompactNumber(target.rawY)}）${yGapZh} —— 缩放时绑定箭头实时重路由。`,
        ),
        'mark',
      );
    }
    toolbarSignature = '';
    rebuildToolbar();
    scheduleRender();
  }

  function toggleTieShrug() {
    if (!scene || scene.points.length < 2) return;
    if (tieShrugForced && isTieBubbleOnPlot()) {
      tieShrugForced = false;
      tieBubbleOpenUntil = 0;
      removeCallout('tieshrug');
      lastRobotReaction = computeRobotReaction(
        scene,
        formatCompactNumber,
        pinnedPoint,
        hoveredPoint,
        Boolean(options.getRobotScreenState?.()?.skeptical),
        false,
      );
      onStatus(
        t(
          'Mood robot: Parked series-tie shrug bubble as toolbar chip.',
          '情绪机器人：已将平局耸肩气泡收起至工具栏芯片。',
        ),
        'tap',
      );
    } else {
      tieShrugForced = true;
      tieBubbleOpenUntil = performance.now() + TRIGGER_PARK_MS;
      pushCallout('tieshrug');
      const tie = computeSeriesTieReaction(
        scene,
        formatCompactNumber,
        hoveredPoint,
        pinnedPoint,
        true,
      );
      lastRobotReaction = computeRobotReaction(
        scene,
        formatCompactNumber,
        pinnedPoint,
        hoveredPoint,
        false,
        true,
      );
      if (tie) {
        onStatus(t(`Mood robot: ${tie.bubbleEn}.`, `情绪机器人：${tie.bubbleZh}。`), 'stamp');
      }
    }
    scheduleOverlayParkTimer();
    options.onOverlayLayoutChanged?.();
    toolbarSignature = '';
    rebuildToolbar();
    scheduleRender();
  }

  function syncActiveMomentCaption(onlyStockBoundMoments = false): boolean {
    if (!scene || scene.points.length < 2) return false;
    const topCallout = calloutOrder.at(-1);
    if (
      onlyStockBoundMoments &&
      topCallout !== 'arrowbind' &&
      topCallout !== 'eraserblock' &&
      topCallout !== 'pluscomment' &&
      topCallout !== 'hwstencils' &&
      topCallout !== 'laserwand' &&
      topCallout !== 'welcomescreen'
    ) {
      return false;
    }
    if (topCallout === 'lockpin' && lockedPointSnap) {
      const leader = scene.highest;
      const rawPct =
        lockedPointSnap.rawY !== undefined &&
        leader.rawY !== undefined &&
        leader.rawY > 0 &&
        Math.abs(lockedPointSnap.rawY - leader.rawY) > 1e-9
          ? ((lockedPointSnap.rawY - leader.rawY) / leader.rawY) * 100
          : undefined;
      const signedPct =
        rawPct === undefined ? '' : `${rawPct >= 0 ? '+' : '−'}${Math.abs(rawPct).toFixed(1)}%`;
      const yGapEn = signedPct ? ` (${signedPct} vs ${shortHardware(leader.name)})` : '';
      const yGapZh = signedPct ? `（对比 ${shortHardware(leader.name)} ${signedPct}）` : '';
      const xStr = formatCompactNumber(lockedPointSnap.rawX);
      const yStr = formatCompactNumber(lockedPointSnap.rawY);
      onStatus(
        t(
          `Mood robot: Locked ${lockedPointSnap.runLabel} (X ${xStr}, Y ${yStr})${yGapEn} — bound arrow re-routes live across zoom.`,
          `情绪机器人：已锁定 ${lockedPointSnap.runLabel}（横轴 ${xStr}，纵轴 ${yStr}）${yGapZh} —— 缩放时绑定箭头实时重路由。`,
        ),
      );
      return true;
    }
    if (topCallout === 'mermaidplot' && mermaidPlotActive) {
      const m = resolveMermaidPlotMoment(scene, pinnedPoint, hoveredPoint, formatCompactNumber);
      onStatus(t(m.statusEn, m.statusZh));
      return true;
    }
    if (topCallout === 'wirecode' && wirecodeActive) {
      const m = resolveWireframeCodeMoment(scene, pinnedPoint, hoveredPoint, formatCompactNumber);
      onStatus(t(m.statusEn, m.statusZh));
      return true;
    }
    if (topCallout === 'hoverlaser' && hoverLaserActive) {
      const m = resolveHoverLaserMoment(scene, hoveredPoint, pinnedPoint, formatCompactNumber);
      onStatus(t(m.statusEn, m.statusZh));
      return true;
    }
    if (topCallout === 'twopin' && twoPinActive) {
      const m = resolveTwoPinDeltaMoment(
        scene,
        pinnedPoint,
        prevPinnedPoint,
        hoveredPoint,
        formatCompactNumber,
      );
      onStatus(t(m.statusEn, m.statusZh));
      return true;
    }
    if (topCallout === 'outlier' && outlierCommentActive) {
      const m = resolveOutlierCommentMoment(scene, formatCompactNumber);
      onStatus(t(m.statusEn, m.statusZh));
      return true;
    }
    if (topCallout === 'worstfine' && worstFineActive) {
      const m = resolveWorstFineDoodleMoment(scene, formatCompactNumber);
      onStatus(t(m.statusEn, m.statusZh));
      return true;
    }
    if (topCallout === 'sloppypreset' && sloppyPresetActive) {
      const m = resolveSloppyPresetMoment(scene, sloppyPresetName, formatCompactNumber);
      onStatus(t(m.statusEn, m.statusZh));
      return true;
    }
    if (topCallout === 'strokepicker' && strokePickerActive) {
      const m = resolveStrokePickerMoment(scene, strokeStyleName, formatCompactNumber);
      onStatus(t(m.statusEn, m.statusZh));
      return true;
    }
    if (topCallout === 'canvasswatch' && canvasSwatchActive) {
      const m = resolveCanvasSwatchMoment(scene, canvasSwatchIndex, formatCompactNumber);
      onStatus(t(m.statusEn, m.statusZh));
      return true;
    }
    if (topCallout === 'embedscene' && embedSceneActive) {
      const m = resolveEmbedSceneMoment(scene, formatCompactNumber);
      onStatus(t(m.statusEn, m.statusZh));
      return true;
    }
    if (topCallout === 'liveroom' && liveRoomActive) {
      const m = resolveLiveRoomMoment(scene, formatCompactNumber);
      onStatus(t(m.statusEn, m.statusZh));
      return true;
    }
    if (topCallout === 'obsidianlib' && obsidianLibActive) {
      const m = resolveObsidianLibMoment(scene, formatCompactNumber);
      onStatus(t(m.statusEn, m.statusZh));
      return true;
    }
    if (topCallout === 'boxesarrows' && boxesArrowsActive) {
      const m = resolveBoxesArrowsMoment(scene, pinnedPoint, formatCompactNumber);
      onStatus(t(m.statusEn, m.statusZh));
      return true;
    }
    if (topCallout === 'arrowbind' && arrowBindActive) {
      const m = resolveArrowBindMoment(scene, pinnedPoint, formatCompactNumber);
      onStatus(t(m.statusEn, m.statusZh));
      return true;
    }
    if (topCallout === 'eraserblock' && eraserBlockActive) {
      const m = resolveEraserBlockMoment(scene, formatCompactNumber);
      onStatus(t(m.statusEn, m.statusZh));
      return true;
    }
    if (topCallout === 'pluscomment' && plusCommentActive) {
      const m = resolvePlusCommentMoment(scene, pinnedPoint, formatCompactNumber);
      onStatus(t(m.statusEn, m.statusZh));
      return true;
    }
    if (topCallout === 'hwstencils' && hwStencilsActive) {
      const m = resolveHwStencilsMoment(scene, formatCompactNumber);
      onStatus(t(m.statusEn, m.statusZh));
      return true;
    }
    if (topCallout === 'laserwand' && laserWandActive) {
      const m = resolveLaserWandMoment(scene, formatCompactNumber);
      onStatus(t(m.statusEn, m.statusZh));
      return true;
    }
    if (topCallout === 'welcomescreen' && welcomeScreenActive) {
      const m = resolveWelcomeScreenMoment(scene, formatCompactNumber);
      onStatus(t(m.statusEn, m.statusZh));
      return true;
    }
    return false;
  }

  function triggerMermaidPlot() {
    if (!scene || scene.points.length < 2) return;
    mermaidPlotActive = !mermaidPlotActive;
    if (mermaidPlotActive) {
      pushCallout('mermaidplot');
      const m = resolveMermaidPlotMoment(scene, pinnedPoint, hoveredPoint, formatCompactNumber);
      onStatus(t(m.statusEn, m.statusZh), 'pencil');
    } else {
      removeCallout('mermaidplot');
      onStatus(
        t('Stick figure: Closed Mermaid flowchart frame.', '火柴人：已收起 Mermaid 手绘流程图。'),
        'tap',
      );
    }
    toolbarSignature = '';
    rebuildToolbar();
    scheduleRender();
  }

  function triggerWireframeCode(fromExportClick = false) {
    if (!scene || scene.points.length < 2) return;
    wirecodeActive = fromExportClick ? true : !wirecodeActive;
    if (wirecodeActive) {
      pushCallout('wirecode');
      const m = resolveWireframeCodeMoment(scene, pinnedPoint, hoveredPoint, formatCompactNumber);
      onStatus(t(m.statusEn, m.statusZh), 'wire');
    } else {
      removeCallout('wirecode');
      onStatus(
        t('Arch_Reviewer: Closed Wireframe-to-Code card.', 'Arch_Reviewer：已收起线框转代码卡片。'),
        'tap',
      );
    }
    toolbarSignature = '';
    rebuildToolbar();
    scheduleRender();
  }

  function recordLaserHoverSample(clientX: number, clientY: number) {
    if (!scene) return;
    if (
      clientX < scene.left ||
      clientX > scene.left + scene.width ||
      clientY < scene.top ||
      clientY > scene.top + scene.height
    ) {
      return;
    }
    const last = laserHoverTrail.at(-1);
    if (last && Math.hypot(clientX - last.x, clientY - last.y) < 8) return;
    laserHoverTrail = [...laserHoverTrail.slice(-17), { x: clientX, y: clientY }];
    if (hoverLaserActive) {
      scheduleRender();
    }
  }

  function triggerHoverLaser() {
    if (!scene || scene.points.length < 2) return;
    hoverLaserActive = !hoverLaserActive;
    if (hoverLaserActive) {
      pushCallout('hoverlaser');
      const m = resolveHoverLaserMoment(scene, hoveredPoint, pinnedPoint, formatCompactNumber);
      onStatus(t(m.statusEn, m.statusZh), 'pencil');
    } else {
      removeCallout('hoverlaser');
      onStatus(
        t('GPU_Planner: Turned off laser pointer trail.', 'GPU_Planner：已关闭激光笔轨迹。'),
        'tap',
      );
    }
    toolbarSignature = '';
    rebuildToolbar();
    scheduleRender();
  }

  function triggerTwoPinDelta() {
    if (!scene || scene.points.length < 2) return;
    if (!(twoPinActive && twoPinAutoOpened)) {
      twoPinActive = !twoPinActive;
    }
    twoPinAutoOpened = false;
    if (twoPinActive) {
      pushCallout('twopin');
      const m = resolveTwoPinDeltaMoment(
        scene,
        pinnedPoint,
        prevPinnedPoint,
        hoveredPoint,
        formatCompactNumber,
      );
      onStatus(t(m.statusEn, m.statusZh), 'wire');
    } else {
      removeCallout('twopin');
      onStatus(
        t('Arch_Reviewer: Closed two-pin signed delta frame.', 'Arch_Reviewer：已收起双钉差值框。'),
        'tap',
      );
    }
    toolbarSignature = '';
    rebuildToolbar();
    scheduleRender();
  }

  function triggerOutlierComment() {
    if (!scene || scene.points.length < 2) return;
    outlierCommentActive = !outlierCommentActive;
    if (outlierCommentActive) {
      pushCallout('outlier');
      const m = resolveOutlierCommentMoment(scene, formatCompactNumber);
      onStatus(t(m.statusEn, m.statusZh), 'mark');
    } else {
      removeCallout('outlier');
      onStatus(
        t('Closed Excalidraw+ outlier comment thread.', '已收起 Excalidraw+ 离群评论便签。'),
        'tap',
      );
    }
    toolbarSignature = '';
    rebuildToolbar();
    scheduleRender();
  }

  function syncSvgSeriesModifiers() {
    const fig = layer.closest(
      '[data-testid="chart-figure"], [data-testid="historical-trend-figure"]',
    );
    const svgEl =
      fig?.querySelector<SVGSVGElement>('svg[data-testid="d3-chart-svg"]') ??
      fig?.querySelector<SVGSVGElement>('svg[data-testid="trend-chart-svg"]');
    if (!svgEl) return;
    if (sloppyPresetActive) {
      svgEl.dataset.excalidrawSloppiness = sloppyPresetName;
    } else {
      delete svgEl.dataset.excalidrawSloppiness;
    }
    if (strokePickerActive) {
      svgEl.dataset.excalidrawStrokeStyle = strokeStyleName;
    } else {
      delete svgEl.dataset.excalidrawStrokeStyle;
    }
  }

  function triggerWorstFineDoodle() {
    if (!scene || scene.points.length < 2) return;
    worstFineActive = !worstFineActive;
    if (worstFineActive) {
      pushCallout('worstfine');
      const m = resolveWorstFineDoodleMoment(scene, formatCompactNumber);
      onStatus(t(m.statusEn, m.statusZh), 'pencil');
    } else {
      removeCallout('worstfine');
      onStatus(t('Stick figure: Wiped worst-point doodle.', '火柴人：已擦除最低点涂鸦。'), 'tap');
    }
    toolbarSignature = '';
    rebuildToolbar();
    scheduleRender();
  }

  function triggerSloppyPreset() {
    if (!scene || scene.points.length < 2) return;
    sloppyPresetActive = !sloppyPresetActive;
    if (sloppyPresetActive) {
      const order: SloppyPresetName[] = ['cartoonist', 'architect', 'artist'];
      sloppyPresetName = order[sloppyOpenCount % order.length]!;
      sloppyOpenCount += 1;
      pushCallout('sloppypreset');
      const m = resolveSloppyPresetMoment(scene, sloppyPresetName, formatCompactNumber);
      onStatus(t(m.statusEn, m.statusZh), 'pencil');
    } else {
      removeCallout('sloppypreset');
      onStatus(
        t('Closed Excalidraw Sloppiness preset card.', '已收起 Excalidraw 笔触潦草度预设卡片。'),
        'tap',
      );
    }
    syncSvgSeriesModifiers();
    toolbarSignature = '';
    rebuildToolbar();
    scheduleRender();
  }

  function triggerStrokePicker() {
    if (!scene || scene.points.length < 2) return;
    strokePickerActive = !strokePickerActive;
    if (strokePickerActive) {
      const order: StrokeStyleName[] = ['dashed', 'dotted', 'solid'];
      strokeStyleName = order[strokeOpenCount % order.length]!;
      strokeOpenCount += 1;
      pushCallout('strokepicker');
      const m = resolveStrokePickerMoment(scene, strokeStyleName, formatCompactNumber);
      onStatus(t(m.statusEn, m.statusZh), 'wire');
    } else {
      removeCallout('strokepicker');
      onStatus(
        t('Closed Excalidraw stroke & arrowhead picker.', '已收起 Excalidraw 线型与箭头选择器。'),
        'tap',
      );
    }
    syncSvgSeriesModifiers();
    toolbarSignature = '';
    rebuildToolbar();
    scheduleRender();
  }

  function triggerCanvasSwatch() {
    if (!scene || scene.points.length < 2) return;
    canvasSwatchActive = !canvasSwatchActive;
    if (canvasSwatchActive) {
      const order = [1, 2, 3, 4, 0];
      canvasSwatchIndex = order[swatchOpenCount % order.length]!;
      swatchOpenCount += 1;
      pushCallout('canvasswatch');
      const m = resolveCanvasSwatchMoment(scene, canvasSwatchIndex, formatCompactNumber);
      onStatus(t(m.statusEn, m.statusZh), 'stamp');
    } else {
      removeCallout('canvasswatch');
      onStatus(t('Closed Canvas background swatches.', '已收起画布背景色板菜单。'), 'tap');
    }
    toolbarSignature = '';
    rebuildToolbar();
    scheduleRender();
  }

  function triggerEmbedScene() {
    if (!scene || scene.points.length < 2) return;
    embedSceneActive = !embedSceneActive;
    if (embedSceneActive) {
      pushCallout('embedscene');
      const m = resolveEmbedSceneMoment(scene, formatCompactNumber);
      onStatus(t(m.statusEn, m.statusZh), 'stamp');
    } else {
      removeCallout('embedscene');
      onStatus(t('Closed Export / Embed scene card.', '已收起导出/嵌入场景卡片。'), 'tap');
    }
    toolbarSignature = '';
    rebuildToolbar();
    scheduleRender();
  }

  function triggerLiveRoom() {
    if (!scene || scene.points.length < 2) return;
    liveRoomActive = !liveRoomActive;
    if (liveRoomActive) {
      pushCallout('liveroom');
      const m = resolveLiveRoomMoment(scene, formatCompactNumber);
      onStatus(t(m.statusEn, m.statusZh), 'wire');
    } else {
      removeCallout('liveroom');
      onStatus(t('Closed Live collaboration room link.', '已收起实时协作房间链接。'), 'tap');
    }
    toolbarSignature = '';
    rebuildToolbar();
    scheduleRender();
  }

  function triggerObsidianLib() {
    if (!scene || scene.points.length < 2) return;
    obsidianLibActive = !obsidianLibActive;
    if (obsidianLibActive) {
      pushCallout('obsidianlib');
      const m = resolveObsidianLibMoment(scene, formatCompactNumber);
      onStatus(t(m.statusEn, m.statusZh), 'mark');
    } else {
      removeCallout('obsidianlib');
      onStatus(
        t('Closed Library browser + Obsidian vault card.', '已收起素材库与黑曜石双链卡片。'),
        'tap',
      );
    }
    toolbarSignature = '';
    rebuildToolbar();
    scheduleRender();
  }

  function triggerBoxesArrows() {
    if (!scene || scene.points.length < 2) return;
    boxesArrowsActive = !boxesArrowsActive;
    if (boxesArrowsActive) {
      pushCallout('boxesarrows');
      const m = resolveBoxesArrowsMoment(scene, pinnedPoint, formatCompactNumber);
      onStatus(t(m.statusEn, m.statusZh), 'wire');
    } else {
      removeCallout('boxesarrows');
      onStatus(
        t('Closed Boxes-and-arrows system sketch.', '已收起经典方框与箭头系统草图。'),
        'tap',
      );
    }
    toolbarSignature = '';
    rebuildToolbar();
    scheduleRender();
  }

  function triggerArrowBind() {
    if (!scene || scene.points.length < 2) return;
    arrowBindActive = !arrowBindActive;
    if (arrowBindActive) {
      pushCallout('arrowbind');
      const m = resolveArrowBindMoment(scene, pinnedPoint, formatCompactNumber);
      onStatus(t(m.statusEn, m.statusZh), 'wire');
    } else {
      removeCallout('arrowbind');
      onStatus(t('Closed bound-arrow follower.', '已收起吸附绑定箭头。'), 'tap');
    }
    toolbarSignature = '';
    rebuildToolbar();
    scheduleRender();
  }

  function triggerEraserBlock() {
    if (!scene || scene.points.length < 2) return;
    eraserBlockActive = !eraserBlockActive;
    if (eraserBlockActive) {
      pushCallout('eraserblock');
      const m = resolveEraserBlockMoment(scene, formatCompactNumber);
      onStatus(t(m.statusEn, m.statusZh), 'pencil');
    } else {
      removeCallout('eraserblock');
      onStatus(t('Closed pink eraser trail.', '已收起橡皮擦轨迹。'), 'tap');
    }
    toolbarSignature = '';
    rebuildToolbar();
    scheduleRender();
  }

  function triggerPlusComment() {
    if (!scene || scene.points.length < 2) return;
    plusCommentActive = !plusCommentActive;
    if (plusCommentActive) {
      pushCallout('pluscomment');
      const m = resolvePlusCommentMoment(scene, pinnedPoint, formatCompactNumber);
      onStatus(t(m.statusEn, m.statusZh), 'mark');
    } else {
      removeCallout('pluscomment');
      onStatus(t('Closed Excalidraw+ comment pin.', '已收起 Excalidraw+ 批注气泡。'), 'tap');
    }
    toolbarSignature = '';
    rebuildToolbar();
    scheduleRender();
  }

  function triggerHwStencils() {
    if (!scene || scene.points.length < 2) return;
    hwStencilsActive = !hwStencilsActive;
    if (hwStencilsActive) {
      pushCallout('hwstencils');
      const m = resolveHwStencilsMoment(scene, formatCompactNumber);
      onStatus(t(m.statusEn, m.statusZh), 'stamp');
    } else {
      removeCallout('hwstencils');
      onStatus(t('Closed hardware shape-library stencils.', '已收起硬件模具库贴标。'), 'tap');
    }
    toolbarSignature = '';
    rebuildToolbar();
    scheduleRender();
  }

  function triggerLaserWand() {
    if (!scene || scene.points.length < 2) return;
    laserWandActive = !laserWandActive;
    if (laserWandActive) {
      pushCallout('laserwand');
      const m = resolveLaserWandMoment(scene, formatCompactNumber);
      onStatus(t(m.statusEn, m.statusZh), 'wire');
    } else {
      removeCallout('laserwand');
      onStatus(t('Closed laser pointer decay trail.', '已收起激光笔彗尾轨迹。'), 'tap');
    }
    toolbarSignature = '';
    rebuildToolbar();
    scheduleRender();
  }

  function triggerWelcomeScreen() {
    if (!scene || scene.points.length < 2) return;
    welcomeScreenActive = !welcomeScreenActive;
    if (welcomeScreenActive) {
      pushCallout('welcomescreen');
      const m = resolveWelcomeScreenMoment(scene, formatCompactNumber);
      onStatus(t(m.statusEn, m.statusZh), 'stamp');
    } else {
      removeCallout('welcomescreen');
      onStatus(t('Closed Excalidraw welcome screen signposts.', '已收起欢迎画布路标。'), 'tap');
    }
    toolbarSignature = '';
    rebuildToolbar();
    scheduleRender();
  }

  function getRobotReactionState(): RobotReactionState | undefined {
    return lastRobotReaction;
  }

  function selectDefaultCluster(s: SetPieceScene): RichPoint[] {
    if (s.frontier.length >= 3) {
      return s.frontier.slice(0, Math.min(6, s.frontier.length));
    }
    const sorted = [...s.points].sort(
      (a, b) =>
        Math.hypot(a.x - s.knee.x, a.y - s.knee.y) - Math.hypot(b.x - s.knee.x, b.y - s.knee.y),
    );
    return sorted.slice(0, Math.min(5, sorted.length));
  }

  function computeSpreadText(cluster: RichPoint[]): { en: string; zh: string } {
    const rawYs = cluster.map((p) => p.rawY).filter((v): v is number => v !== undefined && v > 0);
    const rawXs = cluster
      .map((p) => p.rawX)
      .filter((v): v is number => v !== undefined && Number.isFinite(v));
    const yRatio =
      rawYs.length >= 2 ? `${(Math.max(...rawYs) / Math.min(...rawYs)).toFixed(2)}× Y` : '';
    const xDelta =
      rawXs.length >= 2 ? `ΔX ${formatCompactNumber(Math.max(...rawXs) - Math.min(...rawXs))}` : '';
    const metrics = [yRatio, xDelta].filter(Boolean).join(' · ');
    return {
      en: `${cluster.length} pts${metrics ? ` · ${metrics}` : ''}`,
      zh: `${cluster.length} 点${metrics ? ` · ${metrics}` : ''}`,
    };
  }

  function triggerGroupSelection(cluster: RichPoint[], reason: 'toolbar' | 'pair' | 'zoom') {
    if (cluster.length < 2) return;
    groupPoints = cluster;
    if (reason !== 'toolbar') {
      groupUntil = performance.now() + 5200;
    }
    const spread = computeSpreadText(cluster);
    onStatus(
      t(
        `Arch_Reviewer: Group-selected ${spread.en} with 8 handles.`,
        `Arch_Reviewer：八柄框选 ${spread.zh}。`,
      ),
      'mark',
    );
    toolbarSignature = '';
    rebuildToolbar();
    scheduleRender();
  }

  function triggerLaserDuel(reason: 'toolbar' | 'hover' | 'auto') {
    if (!scene || scene.points.length < 3) return;
    const now = performance.now();
    const built = buildCompetingDuel(scene.points, scene.left, scene.top, now, reduced.matches);
    if (!built) return;
    duel = built;
    onStatus(
      t(
        `Arch_Reviewer: ${built.seriesAName} holds the upper curve · GPU_Planner: ${built.seriesBName} crosses back (${built.verdictEn}).`,
        `Arch_Reviewer：${built.seriesAName} 守住上沿 · GPU_Planner：${built.seriesBName} 反向交汇（${built.verdictZh}）。`,
      ),
      reason === 'auto' ? undefined : 'route',
    );
    toolbarSignature = '';
    rebuildToolbar();
    scheduleRender();
  }

  function triggerRestingPulse(
    collaboratorIndex: 0 | 1,
    fromScreenX: number,
    fromScreenY: number,
    target: RichPoint,
  ) {
    if (!scene || reduced.matches || document.hidden) return;
    const palette = readBoardPalette();
    const now = performance.now();
    restingPulses = restingPulses.filter((p) => now - p.startedAt < p.duration);
    restingPulses.push({
      fromX: fromScreenX - scene.left,
      fromY: fromScreenY - scene.top,
      toX: target.x - scene.left,
      toY: target.y - scene.top,
      color: collaboratorIndex === 0 ? palette.laserA : palette.laserB,
      startedAt: now,
      duration: 1300,
    });
    scheduleRender();
  }

  function maybeHoverCrossover(clientX: number, clientY: number) {
    if (!scene || scene.points.length < 4 || reduced.matches) return;
    const now = performance.now();
    if (now - lastAutoCrossHover < 9000 || (duel && now < duel.holdUntil)) return;
    const candidate = buildCompetingDuel(scene.points, scene.left, scene.top, now, false);
    if (!candidate || !candidate.verdictEn.startsWith('Crossover')) return;
    const lx = clientX - scene.left;
    const ly = clientY - scene.top;
    if (Math.hypot(lx - candidate.crossX, ly - candidate.crossY) < 28) {
      lastAutoCrossHover = now;
      triggerLaserDuel('hover');
    }
  }

  let lastChartPressAt = 0;
  let lastBurstPressAt = 0;
  let deferredPressRenderTimer = 0;
  const onChartPointerDownYield = (e: Event) => {
    if (e.type === 'keydown') {
      if ((e as KeyboardEvent).key === 'Escape') {
        const now = performance.now();
        lastChartPressAt = now;
        lastBurstPressAt = now;
        if (raf) {
          cancelAnimationFrame(raf);
          raf = 0;
        }
      }
      return;
    }
    if (
      e.target instanceof Element &&
      !e.target.closest(
        '.excalidraw-plot-island, .excalidraw-t2d-bar, .excalidraw-phone-jump-bar, .excalidraw-review-thread',
      )
    ) {
      const now = performance.now();
      lastChartPressAt = now;
      if (
        e.target.closest(
          '[data-testid="scatter-reset-filter"], [data-testid="zoom-reset-button"], [data-testid="chart-legend"]',
        )
      ) {
        lastBurstPressAt = now;
      }
      if (raf) {
        cancelAnimationFrame(raf);
        raf = 0;
      }
      const yieldWindow = now - lastBurstPressAt < 720 ? 720 : 240;
      window.clearTimeout(deferredPressRenderTimer);
      deferredPressRenderTimer = window.setTimeout(() => {
        deferredPressRenderTimer = 0;
        scheduleRender();
      }, yieldWindow + 20);
    }
  };

  function renderFrame(now = performance.now()) {
    raf = 0;
    if (document.hidden) return;
    const yieldWindow = now - lastBurstPressAt < 720 ? 720 : 240;
    if (now - lastChartPressAt < yieldWindow) {
      if (!deferredPressRenderTimer) {
        deferredPressRenderTimer = window.setTimeout(
          () => {
            deferredPressRenderTimer = 0;
            scheduleRender();
          },
          Math.max(24, yieldWindow - (now - lastChartPressAt) + 15),
        );
      }
      return;
    }
    if (emptyZoomActive && emptyZoomBounds) {
      const ew = Math.max(100, Math.round(emptyZoomBounds.right - emptyZoomBounds.left));
      const eh = Math.max(85, Math.round(emptyZoomBounds.bottom - emptyZoomBounds.top));
      const dpr = Math.min(window.devicePixelRatio || 1, 2);
      const targetW = Math.round(ew * dpr);
      const targetH = Math.round(eh * dpr);
      if (canvas.width !== targetW || canvas.height !== targetH) {
        canvas.width = targetW;
        canvas.height = targetH;
        canvas.style.width = `${ew}px`;
        canvas.style.height = `${eh}px`;
      }
      const ctx = canvas.getContext('2d');
      if (ctx) {
        ctx.save();
        ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
        ctx.clearRect(0, 0, ew, eh);
        const palette = readBoardPalette();
        const compact = ew < 520;
        const noteText = compact
          ? t('0 runs in zoom window', '当前缩放窗口内 0 组观测')
          : t(
              '0 runs in zoom window · click Reset zoom to restore',
              '当前缩放窗口内 0 组观测 · 点击重置缩放恢复',
            );
        const fontSize = 11.5;
        const { w: pw, h: ph } = measureSketchPill(ctx, noteText, fontSize);
        const px = Math.max(6, Math.round((ew - pw) * 0.5));
        const py = Math.max(12, Math.min(eh - ph - 82, Math.round(eh * 0.28)));
        drawSketchPill(
          ctx,
          noteText,
          px,
          py,
          palette.accentPurple,
          palette.ink,
          palette.pillBg,
          fontSize,
        );
        ctx.restore();
      }
      lastKneeDrawn = false;
      lastDrawnStampCount = 0;
      lastActiveCalloutScreenRect = undefined;
      lastProtectedScreenRects = [];
      syncPropSprites(undefined, now);
      syncAttributes(now);
      return;
    }
    const s = scene;
    if (!s || s.width < 100 || s.height < 85 || s.points.length === 0) {
      const ctx = canvas.getContext('2d');
      ctx?.clearRect(0, 0, canvas.width, canvas.height);
      lastActiveCalloutScreenRect = undefined;
      lastProtectedScreenRects = [];
      syncPropSprites(undefined, now);
      syncAttributes(now);
      return;
    }

    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    const targetW = Math.round(s.width * dpr);
    const targetH = Math.round(s.height * dpr);
    if (canvas.width !== targetW || canvas.height !== targetH) {
      canvas.width = targetW;
      canvas.height = targetH;
      canvas.style.width = `${s.width}px`;
      canvas.style.height = `${s.height}px`;
    }
    const ctx = canvas.getContext('2d');
    if (!ctx) return;
    ctx.save();
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.clearRect(0, 0, s.width, s.height);

    const palette = readBoardPalette();
    const compact = s.width < 520;
    activePhoneCardProp = undefined;
    syncSvgSeriesModifiers();
    const localBlocked = buildLocalBlocked(s);
    const hardBlockedLocal: Rect[] = (options.getCastObstacles?.() ?? []).map((r) => ({
      left: r.left - s.left,
      top: r.top - s.top,
      right: r.right - s.left,
      bottom: r.bottom - s.top,
    }));
    for (const hb of hardBlockedLocal) {
      localBlocked.push(hb);
    }
    for (const lr of cachedStockLabelRects) {
      if (!compact) {
        hardBlockedLocal.push(lr);
      }
      localBlocked.push(lr);
    }
    for (const obs of s.obstacles) {
      const lr: Rect = {
        left: obs.left - s.left,
        top: obs.top - s.top,
        right: obs.right - s.left,
        bottom: obs.bottom - s.top,
      };
      if (!compact) {
        hardBlockedLocal.push(lr);
      }
      localBlocked.push(lr);
    }
    if (activeActorPose && now < activeActorPose.until) {
      const halfActor = s.width < 360 ? 18 : 23;
      const ax = activeActorPose.x - s.left;
      const ay = activeActorPose.y - s.top;
      hardBlockedLocal.push({
        left: ax - halfActor - 4,
        top: ay - halfActor * 2 - 4,
        right: ax + halfActor + 4,
        bottom: ay + 6,
      });
    }
    const initialHardCount = hardBlockedLocal.length;
    const protectedScreenRects: Rect[] = [];
    let drawnCalloutLocalRect: Rect | undefined;
    const activeCallout = currentActiveCallout();
    const mruActiveTools = calloutOrder.filter((id) => isCalloutToolActive(id));
    const allowedCompactSet = compact ? new Set<CalloutToolId>(mruActiveTools.slice(-1)) : null;
    const canDrawToolCard = (id: CalloutToolId): boolean =>
      !allowedCompactSet || allowedCompactSet.has(id);
    const overflowItems: { lines: readonly string[]; borderColor: string }[] = [];
    const pushOverflowLines = (lines: readonly string[], borderColor: string) => {
      const cleaned = lines.map((l) => l.trim()).filter(Boolean);
      if (cleaned.length === 0) return;
      const key = cleaned.join(' · ');
      if (overflowItems.some((it) => it.lines.join(' · ') === key)) return;
      overflowItems.push({ lines: cleaned, borderColor });
    };
    activeCompactCardBudget = compact
      ? {
          drawnCount: 0,
          maxOnPlot: 1,
          onOverflow: pushOverflowLines,
        }
      : null;
    activeRoughScale =
      sloppinessMode === 'cartoonist' ? 2.85 : sloppinessMode === 'architect' ? 0.08 : 1;

    let needsMoreFrames = false;

    const placeNonOverlappingPill = (
      text: string,
      preferX: number,
      preferY: number,
      borderColor: string,
      fontSize: number,
      candidates: [number, number][] = [],
    ): Rect | undefined => {
      const { w, h } = measureSketchPill(ctx, text, fontSize);
      const combinedBlocked = [...localBlocked, ...hardBlockedLocal];
      for (const [cx, cy] of candidates) {
        const rx = Math.round(Math.min(s.width - w - 5, Math.max(5, cx)));
        const ry = Math.round(Math.min(s.height - h - 5, Math.max(5, cy)));
        const rect: Rect = { left: rx, top: ry, right: rx + w, bottom: ry + h };
        if (!combinedBlocked.some((b) => rectOverlaps(rect, b, 2))) {
          const drawn = drawSketchPill(
            ctx,
            text,
            rx,
            ry,
            borderColor,
            palette.ink,
            palette.pillBg,
            fontSize,
          );
          localBlocked.push(drawn);
          hardBlockedLocal.push(drawn);
          return drawn;
        }
      }
      const ws =
        findWhitespaceRect(s.width, s.height, w, h, preferX, preferY, combinedBlocked, 10, 10, 2) ??
        findWhitespaceRect(s.width, s.height, w, h, preferX, preferY, combinedBlocked, 6, 6, 1) ??
        findWhitespaceRect(s.width, s.height, w, h, preferX, preferY, hardBlockedLocal, 6, 6, 1);
      if (ws) {
        const drawn = drawSketchPill(
          ctx,
          text,
          ws.x,
          ws.y,
          borderColor,
          palette.ink,
          palette.pillBg,
          fontSize,
        );
        localBlocked.push(drawn);
        hardBlockedLocal.push(drawn);
        return drawn;
      }
      const clampedX = Math.round(Math.min(s.width - w - 5, Math.max(5, preferX)));
      const clampedY = Math.round(Math.min(s.height - h - 5, Math.max(5, preferY)));
      const fallbackDrawn = drawSketchPill(
        ctx,
        text,
        clampedX,
        clampedY,
        borderColor,
        palette.ink,
        palette.pillBg,
        fontSize,
      );
      localBlocked.push(fallbackDrawn);
      hardBlockedLocal.push(fallbackDrawn);
      return fallbackDrawn;
    };

    // ------------------------------------------------------------------
    // 1. Welcome-screen curved callout arrows to the real Pareto knee
    // ------------------------------------------------------------------
    const kneeElapsed = reduced.matches ? 999 : now - kneeStart;
    const kneeProgress = Math.min(1, Math.max(0.15, kneeElapsed / 620));
    if (kneeProgress < 1) needsMoreFrames = true;

    const kx = s.knee.x - s.left;
    const ky = s.knee.y - s.top;
    const kneeHw = shortHardware(s.knee.name);
    const kneeYText = formatCompactNumber(s.knee.rawY);
    const kneeFontSize = 11.5;
    const kneeCandidatesText = compact
      ? [
          t(
            `Knee · ${kneeHw}${kneeYText ? ` · ${kneeYText}` : ''}`,
            `拐点 · ${kneeHw}${kneeYText ? ` · ${kneeYText}` : ''}`,
          ),
        ]
      : [
          t(
            `Pareto knee · ${kneeHw}${kneeYText ? ` (${kneeYText})` : ''}`,
            `帕累托拐点 · ${kneeHw}${kneeYText ? `（${kneeYText}）` : ''}`,
          ),
          t(
            `Knee · ${kneeHw}${kneeYText ? ` · ${kneeYText}` : ''}`,
            `拐点 · ${kneeHw}${kneeYText ? ` · ${kneeYText}` : ''}`,
          ),
        ];

    let kneePill: Rect | undefined;
    for (const candidateLabel of kneeCandidatesText) {
      kneePill = placeNonOverlappingPill(
        candidateLabel,
        Math.max(46, kx - (compact ? 64 : 118)),
        Math.max(14, ky - (compact ? 44 : 62)),
        palette.accentPurple,
        kneeFontSize,
      );
      if (kneePill) break;
    }
    if (kneePill) {
      lastKneePillLocalRect = kneePill;
      hardBlockedLocal.push(kneePill);
      protectedScreenRects.push({
        left: kneePill.left + s.left,
        top: kneePill.top + s.top,
        right: kneePill.right + s.left,
        bottom: kneePill.bottom + s.top,
      });
    }

    // Always draw the curved knee arrow & highlight ring even when compact plot is dense
    const sx = kneePill
      ? kneePill.right < kx - 12
        ? kneePill.right + 2
        : kneePill.left > kx + 12
          ? kneePill.left - 2
          : (kneePill.left + kneePill.right) / 2
      : kx > s.width * 0.52
        ? Math.max(18, kx - 62)
        : Math.min(s.width - 18, kx + 62);
    const sy = kneePill
      ? kneePill.bottom < ky
        ? kneePill.bottom + 2
        : kneePill.top - 2
      : ky > 56
        ? Math.max(12, ky - 44)
        : Math.min(s.height - 14, ky + 44);
    const dx = kx - sx;
    const dy = ky - sy;
    const len = Math.max(1, Math.hypot(dx, dy));
    const stopX = kx - (dx / len) * 11;
    const stopY = ky - (dy / len) * 11;
    const ctrlX = Math.max(10, Math.min(s.width - 10, (sx + stopX) / 2 - dy * 0.22));
    const ctrlY = Math.max(10, Math.min(s.height - 10, (sy + stopY) / 2 + dx * 0.14 - 14));
    drawCurvedArrow(
      ctx,
      sx,
      sy,
      ctrlX,
      ctrlY,
      stopX,
      stopY,
      palette.accentPurple,
      17,
      kneeProgress,
    );
    ctx.save();
    ctx.strokeStyle = palette.accentPurple;
    if (now < kneeHighlightedUntil) {
      drawRoughEllipse(ctx, kx, ky, 14, 14, 29, undefined, 1.9);
      drawRoughEllipse(ctx, kx, ky, 18, 18, 31, undefined, 1.15);
    } else {
      ctx.globalAlpha = 0.72;
      drawRoughEllipse(ctx, kx, ky, 11.5, 11.5, 29, undefined, 1.3);
    }
    ctx.restore();
    lastKneeDrawn = true;

    if (!compact && s.frontier.length >= 3) {
      const hiVal =
        s.highest.rawY && s.widest.rawY ? Math.max(s.highest.rawY, s.widest.rawY) : undefined;
      const loVal =
        s.highest.rawY && s.widest.rawY ? Math.min(s.highest.rawY, s.widest.rawY) : undefined;
      const spanRatio =
        hiVal && loVal && loVal > 0 ? `${(hiVal / loVal).toFixed(1)}×` : `${s.frontier.length} pts`;
      const spanText = t(
        `Frontier · ${s.frontier.length} pts · ${spanRatio}`,
        `前沿曲线 · ${s.frontier.length} 点 · ${spanRatio}`,
      );
      const wx = s.widest.x - s.left;
      const wy = s.widest.y - s.top;
      const pill2 = placeNonOverlappingPill(
        spanText,
        Math.min(s.width - 90, wx - 90),
        Math.max(22, wy - 64),
        palette.accentTeal,
        11,
      );
      if (pill2) {
        hardBlockedLocal.push(pill2);
        protectedScreenRects.push({
          left: pill2.left + s.left,
          top: pill2.top + s.top,
          right: pill2.right + s.left,
          bottom: pill2.bottom + s.top,
        });
        const sx2 = (pill2.left + pill2.right) / 2;
        const sy2 = pill2.bottom < wy ? pill2.bottom + 2 : pill2.top - 2;
        const dx2 = wx - sx2;
        const dy2 = wy - sy2;
        const len2 = Math.max(1, Math.hypot(dx2, dy2));
        drawCurvedArrow(
          ctx,
          sx2,
          sy2,
          (sx2 + wx) / 2 + 18,
          (sy2 + wy) / 2 - 16,
          wx - (dx2 / len2) * 11,
          wy - (dy2 / len2) * 11,
          palette.accentTeal,
          43,
          kneeProgress,
        );
      }
    }

    // ------------------------------------------------------------------
    // 2. Hardware-tier library shapes stamped beside real series leaders
    // ------------------------------------------------------------------
    const plannedStamps = planTierStamps(s, localBlocked, stampsHighlighted);
    lastDrawnStampCount = plannedStamps.counts.total;
    lastDrawnStampBreakdown = plannedStamps.counts;
    plannedStamps.placed.forEach(({ leader, tier, rect: chosen }, idx) => {
      localBlocked.push(chosen);
      const lx = leader.x - s.left;
      const ly = leader.y - s.top;
      const scx = (chosen.left + chosen.right) / 2;
      const scy = (chosen.top + chosen.bottom) / 2;
      const fill =
        tier === 'rack'
          ? palette.stampRackFill
          : tier === 'node'
            ? palette.stampNodeFill
            : palette.stampDieFill;

      ctx.save();
      ctx.globalAlpha = stampsHighlighted ? 0.96 : 0.78;
      ctx.strokeStyle = stampsHighlighted ? palette.accentPurple : palette.mutedInk;
      ctx.setLineDash([2.5, 2.5]);
      ctx.lineWidth = stampsHighlighted ? 1.2 : 1;
      ctx.beginPath();
      ctx.moveTo(scx, scy);
      ctx.lineTo(lx, ly);
      ctx.stroke();
      ctx.setLineDash([]);
      drawLibraryStampGlyph(
        ctx,
        tier,
        scx,
        scy,
        stampsHighlighted ? 1.04 : 0.84,
        palette.ink,
        fill,
        71 + idx * 13,
        onSpriteReady,
      );
      if (stampsHighlighted) {
        const tag =
          tier === 'rack'
            ? t('Rack/KV', '机柜KV')
            : tier === 'node'
              ? t('Node', '节点')
              : t('Die', '单芯');
        placeNonOverlappingPill(tag, scx, chosen.bottom + 8, palette.pillBorder, 9.2, [
          [scx - 20, chosen.bottom + 2],
          [scx - 20, chosen.top - 19],
          [chosen.right + 3, scy - 9],
          [chosen.left - 48, scy - 9],
        ]);
      }
      ctx.restore();
    });

    // ------------------------------------------------------------------
    // 3. Excalidraw Frame containers (precision or Rack-vs-Node sub-frames)
    // ------------------------------------------------------------------
    const drawExcalidrawFrameCluster = (
      members: RichPoint[],
      titleText: string,
      frameColor: string,
      shape: 'rect' | 'diamond',
      seedBase: number,
      pad = 12,
    ) => {
      if (members.length === 0) return;
      const xs = members.map((p) => p.x - s.left);
      const ys = members.map((p) => p.y - s.top);
      const minX = Math.max(5, Math.min(...xs) - pad);
      const maxX = Math.min(s.width - 5, Math.max(...xs) + pad);
      const minY = Math.max(16, Math.min(...ys) - pad);
      const maxY = Math.min(s.height - 6, Math.max(...ys) + pad);
      const fw = Math.max(24, maxX - minX);
      const fh = Math.max(24, maxY - minY);

      ctx.save();
      ctx.strokeStyle = frameColor;
      if (shape === 'diamond') {
        drawRoughDiamond(ctx, minX + fw / 2, minY + fh / 2, fw / 2 + 5, fh / 2 + 5, seedBase, 1.8);
      } else {
        drawRoughRect(ctx, minX, minY, fw, fh, seedBase, undefined, 1.85);
        drawRoughLine(ctx, minX + 3, minY + 12, minX + 12, minY + 3, seedBase + 2, 1.15);
        drawRoughLine(ctx, minX + 3, minY + 18, minX + 18, minY + 3, seedBase + 3, 1.1);
      }
      for (const m of members) {
        drawRoughEllipse(ctx, m.x - s.left, m.y - s.top, 8, 8, seedBase + 11, undefined, 1.1);
      }
      placeNonOverlappingPill(
        titleText,
        minX + 44,
        Math.max(16, minY - 12),
        frameColor,
        compact ? 9.6 : 10.4,
        [
          [minX + 6, Math.max(14, minY - 20)],
          [minX + 6, minY + 14],
          [minX + 6, Math.min(s.height - 16, maxY + 12)],
        ],
      );
      ctx.restore();
    };

    if (activePrecision) {
      const precisionEntries = buildPrecisionGroups(s.points);
      const singlePrecisionAll =
        precisionEntries.length === 1 && precisionEntries[0]![1].length === s.points.length;

      if (activePrecision === 'ALL') {
        const frameColors = [palette.accentPurple, palette.accentTeal, palette.accentAmber];
        precisionEntries.forEach(([prec, members], idx) => {
          const leader = members.reduce((best, p) => (p.y < best.y ? p : best), members[0]!);
          const leaderY = formatCompactNumber(leader.rawY);
          drawExcalidrawFrameCluster(
            members,
            t(
              `Frame · ${prec} (${members.length}) · ${shortHardware(leader.name)}${leaderY ? ` ${leaderY}` : ''}`,
              `框架 · ${prec}（${members.length}）· ${shortHardware(leader.name)}${leaderY ? ` ${leaderY}` : ''}`,
            ),
            frameColors[idx % frameColors.length]!,
            prec === 'BF16' || prec === 'INT4' ? 'diamond' : 'rect',
            101 + idx * 19,
            11,
          );
        });
      } else {
        const members = s.points.filter(
          (p) =>
            (p.precision || '').toUpperCase() === activePrecision ||
            shortHardware(p.name || p.hwKey) === activePrecision,
        );
        if (members.length > 0) {
          if (singlePrecisionAll) {
            placeNonOverlappingPill(
              t(
                `All ${members.length} pts are ${activePrecision} · split by Rack vs Node`,
                `全部 ${members.length} 点均为 ${activePrecision} · 按机柜与单节点分框`,
              ),
              s.width * 0.5,
              16,
              palette.accentTeal,
              compact ? 9.6 : 10.5,
              [[12, 16]],
            );
            const rackPts = members.filter((p) => classifyHardwareTier(p) === 'rack');
            const nodePts = members.filter((p) => classifyHardwareTier(p) !== 'rack');
            if (rackPts.length > 0 && nodePts.length > 0) {
              const rackTop = rackPts.reduce((best, p) => (p.y < best.y ? p : best), rackPts[0]!);
              const nodeTop = nodePts.reduce((best, p) => (p.y < best.y ? p : best), nodePts[0]!);
              drawExcalidrawFrameCluster(
                rackPts,
                t(
                  `Rack/Disagg ${activePrecision} · ${rackPts.length} pts · ${shortHardware(rackTop.name)}`,
                  `机柜/分离 ${activePrecision} · ${rackPts.length} 点 · ${shortHardware(rackTop.name)}`,
                ),
                palette.accentTeal,
                'rect',
                109,
                11,
              );
              drawExcalidrawFrameCluster(
                nodePts,
                t(
                  `Single-Node ${activePrecision} · ${nodePts.length} pts · ${shortHardware(nodeTop.name)}`,
                  `单节点 ${activePrecision} · ${nodePts.length} 点 · ${shortHardware(nodeTop.name)}`,
                ),
                palette.accentPurple,
                'rect',
                131,
                11,
              );
            } else {
              const leader = members.reduce((best, p) => (p.y < best.y ? p : best), members[0]!);
              drawExcalidrawFrameCluster(
                members,
                t(
                  `All ${members.length} pts ${activePrecision} · top ${shortHardware(leader.name)}`,
                  `全部 ${members.length} 点均为 ${activePrecision} · 峰值 ${shortHardware(leader.name)}`,
                ),
                palette.accentTeal,
                'rect',
                109,
                12,
              );
            }
          } else {
            const frameColor =
              activePrecision === 'FP4'
                ? palette.accentPurple
                : activePrecision === 'FP8'
                  ? palette.accentTeal
                  : palette.accentAmber;
            const leader = members.reduce((best, p) => (p.y < best.y ? p : best), members[0]!);
            const leaderY = formatCompactNumber(leader.rawY);
            drawExcalidrawFrameCluster(
              members,
              t(
                `${activePrecision} · ${members.length} pts · ${shortHardware(leader.name)}${leaderY ? ` (${leaderY})` : ''}`,
                `${activePrecision} · ${members.length} 点 · ${shortHardware(leader.name)}${leaderY ? `（${leaderY}）` : ''}`,
              ),
              frameColor,
              activePrecision === 'BF16' || activePrecision === 'INT4' ? 'diamond' : 'rect',
              109,
              13,
            );
          }
        }
      }
    }

    // ------------------------------------------------------------------
    // 4. 8-handle Excalidraw group selection box with obstacle-free badge
    // ------------------------------------------------------------------
    if (groupPoints.length >= 2 && (groupSticky || now < groupUntil)) {
      if (!groupSticky && now < groupUntil) needsMoreFrames = true;
      const liveIds = new Set(groupPoints.map((p) => p.id).filter(Boolean));
      const matched =
        liveIds.size > 0 ? s.points.filter((p) => p.id && liveIds.has(p.id)) : groupPoints;
      const activeCluster = matched.length >= 2 ? matched : groupPoints;
      const xs = activeCluster.map((p) => p.x - s.left);
      const ys = activeCluster.map((p) => p.y - s.top);
      const pad = 14;
      const gx = Math.max(6, Math.min(...xs) - pad);
      const gy = Math.max(18, Math.min(...ys) - pad);
      const gw = Math.max(26, Math.min(s.width - 6, Math.max(...xs) + pad) - gx);
      const gh = Math.max(26, Math.min(s.height - 20, Math.max(...ys) + pad) - gy);

      ctx.save();
      ctx.strokeStyle = palette.selection;
      ctx.globalAlpha = 0.55;
      ctx.setLineDash([2, 2]);
      ctx.lineWidth = 1;
      for (const p of activeCluster) {
        ctx.strokeRect(p.x - s.left - 7, p.y - s.top - 7, 14, 14);
      }

      ctx.globalAlpha = 0.96;
      ctx.setLineDash([5, 3.5]);
      ctx.lineWidth = 1.5;
      ctx.strokeRect(gx, gy, gw, gh);
      ctx.setLineDash([]);

      const midX = gx + gw / 2;
      ctx.beginPath();
      ctx.moveTo(midX, gy - 3.5);
      ctx.lineTo(midX, gy - 14);
      ctx.stroke();
      ctx.fillStyle = palette.handleFill;
      ctx.beginPath();
      ctx.arc(midX, gy - 17.5, 3.6, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();

      const hs = 6.8;
      const handles: [number, number][] = [
        [gx, gy],
        [midX, gy],
        [gx + gw, gy],
        [gx + gw, gy + gh / 2],
        [gx + gw, gy + gh],
        [midX, gy + gh],
        [gx, gy + gh],
        [gx, gy + gh / 2],
      ];
      for (const [hx, hy] of handles) {
        ctx.fillStyle = palette.handleFill;
        ctx.fillRect(hx - hs / 2, hy - hs / 2, hs, hs);
        ctx.strokeRect(hx - hs / 2, hy - hs / 2, hs, hs);
      }

      const spread = computeSpreadText(activeCluster);
      const spreadLabel = t(spread.en, spread.zh);
      const { w: badgeW, h: badgeH } = measureSketchPill(ctx, spreadLabel, compact ? 9.8 : 10.5);
      const badgeRect = placeNonOverlappingPill(
        spreadLabel,
        midX,
        gy + gh + 12,
        palette.selection,
        compact ? 9.8 : 10.5,
        [
          [midX - badgeW / 2, gy + gh + 7],
          [midX - badgeW / 2, gy - 23 - badgeH],
          [gx + gw + 8, gy + gh / 2 - badgeH / 2],
          [gx - badgeW - 8, gy + gh / 2 - badgeH / 2],
        ],
      );
      if (badgeRect) {
        const bx = (badgeRect.left + badgeRect.right) / 2;
        const by = badgeRect.top > gy + gh ? badgeRect.top : badgeRect.bottom;
        const anchorY = badgeRect.top > gy + gh ? gy + gh : gy;
        if (Math.hypot(bx - midX, by - anchorY) > 14) {
          ctx.strokeStyle = palette.selection;
          ctx.setLineDash([2.5, 2.5]);
          ctx.lineWidth = 1.1;
          ctx.beginPath();
          ctx.moveTo(midX, anchorY);
          ctx.lineTo(bx, by);
          ctx.stroke();
          ctx.setLineDash([]);
        }
      }
      ctx.restore();
    }

    // ------------------------------------------------------------------
    // 4b. Bound 90°-elbow arrow with blue Excalidraw binding halo on pin
    // ------------------------------------------------------------------
    if (pinnedPoint) {
      const livePin =
        (pinnedPoint.id ? s.points.find((p) => p.id === pinnedPoint?.id) : undefined) ??
        s.points.find(
          (p) =>
            p.name === pinnedPoint?.name &&
            Math.hypot(p.x - (pinnedPoint?.x ?? 0), p.y - (pinnedPoint?.y ?? 0)) < 24,
        ) ??
        pinnedPoint;
      const px = livePin.x - s.left;
      const py = livePin.y - s.top;
      if (px >= 2 && px <= s.width - 2 && py >= 2 && py <= s.height - 2) {
        ctx.save();
        ctx.strokeStyle = 'rgba(99, 102, 241, 0.38)';
        ctx.lineWidth = 6.5;
        ctx.beginPath();
        ctx.arc(px, py, 13, 0, Math.PI * 2);
        ctx.stroke();
        ctx.strokeStyle = palette.selection;
        drawRoughEllipse(ctx, px, py, 12.5, 12.5, 163, undefined, 1.6);

        const pinHw = shortHardware(livePin.name || 'Run');
        const pinY = formatCompactNumber(livePin.rawY);
        const pinX = formatCompactNumber(livePin.rawX);
        const pinText = compact
          ? `${pinHw}${pinY ? ` · ${pinY}` : ''}`
          : t(
              `Bound · ${pinHw}${livePin.precision ? ` (${livePin.precision})` : ''}${pinY ? ` · ${pinX} → ${pinY}` : ''}`,
              `吸附 · ${pinHw}${livePin.precision ? `（${livePin.precision}）` : ''}${pinY ? ` · ${pinX} → ${pinY}` : ''}`,
            );
        const preferLeft = px > s.width * 0.55;
        const calloutRect = placeNonOverlappingPill(
          pinText,
          preferLeft ? Math.max(40, px - 135) : Math.min(s.width - 40, px + 135),
          py > s.height * 0.5 ? Math.max(24, py - 58) : Math.min(s.height - 24, py + 58),
          palette.selection,
          compact ? 9.8 : 10.5,
        );
        if (calloutRect) {
          const fromRight = calloutRect.right < px;
          const sxPin = fromRight ? calloutRect.right + 2 : calloutRect.left - 2;
          const syPin = (calloutRect.top + calloutRect.bottom) / 2;
          const stopPinX = px + (sxPin < px ? -14 : 14);
          drawOrthogonalElbowArrow(ctx, sxPin, syPin, stopPinX, py, palette.selection, 173);
        }
        ctx.restore();
      }
    }

    // ------------------------------------------------------------------
    // 4c. Ctrl+Z / Metric-switch Undo Ghost Frontier Layer
    // ------------------------------------------------------------------
    if (ghostActive || now < ghostUntil) {
      if (!ghostActive && now < ghostUntil) needsMoreFrames = true;
      const snap = ghostSnapshot ?? buildRunnerUpGhost(s);
      if (snap.curveNorm.length >= 2) {
        ctx.save();
        ctx.globalAlpha = 0.72;
        ctx.strokeStyle = palette.accentPurple;
        ctx.setLineDash([6, 4]);
        ctx.lineWidth = 2;
        ctx.beginPath();
        snap.curveNorm.forEach(({ ux, uy }, idx) => {
          const gxPt = ux * s.width;
          const gyPt = uy * s.height;
          if (idx === 0) ctx.moveTo(gxPt, gyPt);
          else ctx.lineTo(gxPt, gyPt);
        });
        ctx.stroke();
        ctx.setLineDash([]);
        const gkx = snap.kneeNorm.ux * s.width;
        const gky = snap.kneeNorm.uy * s.height;
        drawRoughEllipse(ctx, gkx, gky, 10, 10, 191, undefined, 1.5);
        drawRoughLine(ctx, gkx, gky, kx, ky, 193, 1.15);
        placeNonOverlappingPill(
          compact
            ? t(
                `Ctrl+Z ghost · ${snap.kneeHw}${snap.kneeY ? ` (${snap.kneeY})` : ''}`,
                `Ctrl+Z 残影 · ${snap.kneeHw}${snap.kneeY ? `（${snap.kneeY}）` : ''}`,
              )
            : t(
                `Ctrl+Z ghost · ${snap.label}: ${snap.kneeHw}${snap.kneeY ? ` (${snap.kneeY})` : ''}`,
                `Ctrl+Z 残影 · ${snap.label}：${snap.kneeHw}${snap.kneeY ? `（${snap.kneeY}）` : ''}`,
              ),
          gkx,
          Math.max(14, gky - 24),
          palette.accentPurple,
          compact ? 9.5 : 10.2,
        );
        ctx.restore();
      }
    }

    // ------------------------------------------------------------------
    // 4d. Following Arch_Reviewer green viewport spotlight + witness lines
    // ------------------------------------------------------------------
    if (followActive) {
      const green = palette.blueprint ? '#51cf66' : '#2f9e44';
      ctx.save();
      ctx.strokeStyle = green;
      drawRoughRect(ctx, 3, 3, s.width - 6, s.height - 6, 223, undefined, 2.1);
      const hx = s.highest.x - s.left;
      const hy = s.highest.y - s.top;
      const wx = s.widest.x - s.left;
      const wy = s.widest.y - s.top;
      const witnessX = Math.min(s.width - 14, Math.max(hx, wx) + 18);
      ctx.setLineDash([3, 3]);
      ctx.lineWidth = 1.2;
      ctx.beginPath();
      ctx.moveTo(hx, hy);
      ctx.lineTo(witnessX, hy);
      ctx.moveTo(wx, wy);
      ctx.lineTo(witnessX, wy);
      ctx.stroke();
      ctx.setLineDash([]);
      drawRoughLine(ctx, witnessX, hy, witnessX, wy, 227, 1.5);
      const ratio =
        s.highest.rawY && s.widest.rawY && s.widest.rawY > 0
          ? `${(s.highest.rawY / s.widest.rawY).toFixed(1)}×`
          : `${s.frontier.length} pts`;
      placeNonOverlappingPill(
        t(`● Following Arch_Reviewer · ${ratio} span`, `● 正在跟随 Arch_Reviewer · ${ratio} 跨度`),
        s.width - 130,
        14,
        green,
        compact ? 9.6 : 10.4,
        [[Math.max(8, s.width - 235), 8]],
      );
      ctx.restore();
    }

    // ------------------------------------------------------------------
    // 5a. Resting collaborator fading laser pulses to newest & leader
    // ------------------------------------------------------------------
    restingPulses = restingPulses.filter((p) => now - p.startedAt < p.duration);
    for (const pulse of restingPulses) {
      needsMoreFrames = true;
      const age = (now - pulse.startedAt) / pulse.duration;
      const head = Math.min(1, age / 0.48);
      const fade = age < 0.45 ? 0.92 : Math.max(0, 1 - (age - 0.45) / 0.55);
      const samples: { x: number; y: number }[] = [];
      const cx = (pulse.fromX + pulse.toX) / 2 + (pulse.fromY - pulse.toY) * 0.16;
      const cy = (pulse.fromY + pulse.toY) / 2 - 18;
      const startU = Math.max(0, head - 0.55);
      for (let i = 0; i <= 14; i++) {
        const u = startU + ((head - startU) * i) / 14;
        const inv = 1 - u;
        samples.push({
          x: inv * inv * pulse.fromX + 2 * inv * u * cx + u * u * pulse.toX,
          y: inv * inv * pulse.fromY + 2 * inv * u * cy + u * u * pulse.toY,
        });
      }
      drawLaserStream(ctx, samples, pulse.color, fade * 0.85);
    }

    // ------------------------------------------------------------------
    // 5b. Two collaborator cursors with laser trails racing competing series
    // ------------------------------------------------------------------
    if (duel && now < duel.holdUntil) {
      needsMoreFrames = !reduced.matches;
      const elapsed = now - duel.startedAt;
      const progress = reduced.matches ? 1 : Math.min(1, elapsed / duel.duration);
      const remain = (duel.holdUntil - now) / 900;
      const alpha = Math.min(1, Math.max(0.15, remain));

      const stateA = interpolatePolyline(duel.seriesA, progress, s.left, s.top);
      const stateB = interpolatePolyline(duel.seriesB, progress, s.left, s.top);

      drawLaserStream(ctx, stateA.tail, palette.laserA, alpha);
      drawLaserStream(ctx, stateB.tail, palette.laserB, alpha);

      if (progress > 0.55) {
        ctx.save();
        ctx.globalAlpha = alpha * Math.min(1, (progress - 0.55) * 2.5);
        ctx.strokeStyle = palette.accentAmber;
        drawRoughEllipse(ctx, duel.crossX, duel.crossY, 12, 12, 211, undefined, 1.75);
        const verdict = t(duel.verdictEn, duel.verdictZh);
        placeNonOverlappingPill(
          verdict,
          duel.crossX,
          duel.crossY > 40 ? duel.crossY - 28 : duel.crossY + 22,
          palette.laserA,
          compact ? 9.8 : 10.5,
          [[duel.crossX - 84, duel.crossY > 40 ? duel.crossY - 32 : duel.crossY + 15]],
        );
        ctx.restore();
      }

      if (compact) {
        drawCursorWithFlag(ctx, stateA.tip.x, stateA.tip.y, 'Reviewer', palette.laserA, s.width);
        drawCursorWithFlag(ctx, stateB.tip.x, stateB.tip.y, 'Planner', palette.laserB, s.width);
      } else {
        drawCursorWithFlag(
          ctx,
          stateA.tip.x,
          stateA.tip.y,
          'Arch_Reviewer',
          palette.laserA,
          s.width,
        );
        drawCursorWithFlag(ctx, stateB.tip.x, stateB.tip.y, 'GPU_Planner', palette.laserB, s.width);
      }
    } else if (duel && now >= duel.holdUntil) {
      duel = undefined;
      toolbarSignature = '';
      rebuildToolbar();
    }

    // ------------------------------------------------------------------
    // 6a. Review-thread pin (#1) + p99 minus median TTFT curly bracket
    // ------------------------------------------------------------------
    const reviewTarget =
      pinnedPoint ?? (reviewThreadActive ? (reviewThreadPoint ?? s.knee) : undefined);
    if (reviewTarget) {
      const rx = reviewTarget.x - s.left;
      const ry = reviewTarget.y - s.top;
      const info = summarizeReviewPoint(s, reviewTarget);
      const braceDir: 1 | -1 = rx > s.width * 0.62 ? -1 : 1;
      const braceX = rx + braceDir * 13;
      const halfSpan = info.braceSpan / 2;
      const yTop = Math.max(8, ry - halfSpan);
      const yBot = Math.min(s.height - 8, ry + halfSpan);
      drawCurlyBrace(ctx, braceX, yTop, yBot, braceDir, palette.accentAmber, 307);
      drawCommentPin(
        ctx,
        rx,
        Math.max(24, ry),
        '#1',
        palette.blueprint ? '#f59f00' : '#f08c00',
        palette.ink,
        313,
      );
      if (activeCallout === 'thread') {
        const fullThreadLines = [
          `#1 ${info.runName}`,
          compact
            ? t(`med ${info.tailEn.replace(/^med\s+/i, '')}`, `评审：${info.tailZh}`)
            : t(`Reviewer: ${info.tailEn}`, `评审：${info.tailZh}`),
          t(`Planner: ${info.plannerEn}`, `规划：${info.plannerZh}`),
        ];
        if (compact) {
          pushOverflowLines(fullThreadLines, palette.accentAmber);
          if (
            canDrawToolCard('thread') &&
            (!activeCompactCardBudget ||
              activeCompactCardBudget.drawnCount < activeCompactCardBudget.maxOnPlot)
          ) {
            const phoneCard = drawCompactPhoneSpriteCard(
              ctx,
              fullThreadLines,
              braceX + braceDir * 10,
              (yTop + yBot) / 2,
              s.width,
              s.height,
              palette.accentAmber,
              palette.pillBg,
              palette.ink,
              319,
              '/decorative/excalidraw/storytelling.webp',
              onSpriteReady,
              localBlocked,
              hardBlockedLocal,
            );
            drawnCalloutLocalRect = phoneCard.rect;
            activePhoneCardProp = {
              id: 'phone-thread-sprite',
              src: '/decorative/excalidraw/storytelling.webp',
            };
            lastDepthPropCoords['phone-thread-sprite'] = {
              x: phoneCard.spriteX,
              y: phoneCard.spriteY,
              w: phoneCard.spriteSize,
              h: phoneCard.spriteSize,
            };
          }
        } else {
          const cardRect = drawPlotCalloutCard(
            ctx,
            fullThreadLines,
            braceX + braceDir * 10,
            (yTop + yBot) / 2,
            s.width,
            s.height,
            palette.accentAmber,
            palette.pillBg,
            palette.ink,
            319,
            compact,
            localBlocked,
            hardBlockedLocal,
          );
          drawnCalloutLocalRect = cardRect;
          localBlocked.push(cardRect);
          hardBlockedLocal.push(cardRect);
        }
      }
    }

    // ------------------------------------------------------------------
    // 6b. Version-history onion-skin vellum sheet across real stock run dates
    // ------------------------------------------------------------------
    if (onionActive) {
      const comp = computeOnionComparison(s);
      ctx.save();
      const pad = compact ? 10 : 16;
      ctx.fillStyle = palette.blueprint ? 'rgba(99, 230, 190, 0.08)' : 'rgba(244, 231, 200, 0.28)';
      ctx.strokeStyle = palette.blueprint ? '#63e6be' : '#b07d3a';
      ctx.setLineDash([7, 5]);
      ctx.lineWidth = 1.3;
      ctx.beginPath();
      ctx.roundRect(pad, pad, Math.max(40, s.width - pad * 2), Math.max(40, s.height - pad * 2), 6);
      ctx.fill();
      ctx.stroke();
      ctx.setLineDash([]);

      const regColor = palette.blueprint ? '#63e6be' : '#9c661f';
      drawRegistrationCross(ctx, pad + 14, pad + 14, regColor, 401);
      drawRegistrationCross(ctx, s.width - pad - 14, pad + 14, regColor, 409);

      for (let i = 0; i < comp.pairs.length; i++) {
        const pair = comp.pairs[i]!;
        const ox = pair.priorPxX;
        const oy = pair.priorPxY;
        const nx = pair.live.x - s.left;
        const ny = pair.live.y - s.top;
        ctx.save();
        ctx.globalAlpha = 0.78;
        ctx.strokeStyle = regColor;
        drawRoughEllipse(
          ctx,
          ox,
          oy,
          6,
          6,
          420 + i * 7,
          palette.blueprint ? 'rgba(99, 230, 190, 0.22)' : 'rgba(217, 167, 96, 0.35)',
          1.4,
        );
        ctx.setLineDash([4, 3]);
        drawRoughLine(ctx, ox, oy, nx, ny, 430 + i * 5, 1.4);
        ctx.setLineDash([]);
        drawRegistrationCross(ctx, ox, oy, regColor, 435 + i * 7);
        drawRegistrationCross(ctx, nx, ny, palette.accentPurple, 439 + i * 7);
        ctx.restore();
      }

      if (activeCallout === 'onion') {
        const best = comp.status === 'matched' ? comp.pairs[0] : undefined;
        const anchorPt = best?.live ?? comp.targetPoint ?? s.newest ?? s.knee;
        const ax = anchorPt.x - s.left;
        const ay = anchorPt.y - s.top;
        const priorRunDate = best
          ? best.priorActualDate || comp.prevDate
          : comp.priorActualDate || comp.prevDate;
        const curRunDate = best ? best.curActualDate || comp.selectedDate : comp.selectedDate;
        layer.dataset.onionPriorDate = priorRunDate || '';
        layer.dataset.onionCurDate = curRunDate || '';
        layer.dataset.onionTargetHw = anchorPt.hwKey || '';
        const dateSpan =
          priorRunDate && curRunDate
            ? !best && comp.prevDate && priorRunDate !== comp.prevDate
              ? t(
                  `as of ${comp.prevDate} (run ${priorRunDate}) → ${curRunDate}`,
                  `截至 ${comp.prevDate}（运行 ${priorRunDate}）→ ${curRunDate}`,
                )
              : `${priorRunDate} → ${curRunDate}`
            : curRunDate || t('Earliest slice', '最早可用切片');
        const lines = best
          ? [
              t(
                `⊕ Onion skin · ${displayRunName(best.live)}`,
                `⊕ 描图历史 · ${displayRunName(best.live)}`,
              ),
              t(
                `${priorRunDate} → ${curRunDate} (${comp.pairs.length} matched)`,
                `${priorRunDate} → ${curRunDate}（匹配 ${comp.pairs.length} 组）`,
              ),
              `ΔX ${best.deltaX >= 0 ? '+' : '−'}${formatCompactNumber(Math.abs(best.deltaX))} · ΔY ${best.deltaY >= 0 ? '+' : '−'}${formatCompactNumber(Math.abs(best.deltaY))} (${best.pctY >= 0 ? '+' : '−'}${Math.abs(best.pctY).toFixed(1)}%)`,
            ]
          : [
              t(
                `⊕ Onion skin · ${displayRunName(anchorPt)}`,
                `⊕ 描图历史 · ${displayRunName(anchorPt)}`,
              ),
              dateSpan,
              t(comp.noMatchDetailEn, comp.noMatchDetailZh),
            ];
        if (compact) {
          pushOverflowLines(lines, regColor);
          if (
            canDrawToolCard('onion') &&
            (!activeCompactCardBudget ||
              activeCompactCardBudget.drawnCount < activeCompactCardBudget.maxOnPlot)
          ) {
            const phoneCard = drawCompactPhoneSpriteCard(
              ctx,
              lines,
              ax,
              ay,
              s.width,
              s.height,
              regColor,
              palette.pillBg,
              palette.ink,
              449,
              '/decorative/excalidraw/pencil-sketch.webp',
              onSpriteReady,
              localBlocked,
              hardBlockedLocal,
            );
            drawnCalloutLocalRect = phoneCard.rect;
            activePhoneCardProp = {
              id: 'phone-onion-sprite',
              src: '/decorative/excalidraw/pencil-sketch.webp',
            };
            lastDepthPropCoords['phone-onion-sprite'] = {
              x: phoneCard.spriteX,
              y: phoneCard.spriteY,
              w: phoneCard.spriteSize,
              h: phoneCard.spriteSize,
            };
          }
        } else {
          const cardRect = drawPlotCalloutCard(
            ctx,
            lines,
            ax,
            ay,
            s.width,
            s.height,
            regColor,
            palette.pillBg,
            palette.ink,
            449,
            compact,
            localBlocked,
            hardBlockedLocal,
          );
          drawnCalloutLocalRect = cardRect;
          localBlocked.push(cardRect);
          hardBlockedLocal.push(cardRect);
        }
      }
      ctx.restore();
    }

    // ------------------------------------------------------------------
    // 6c. Red object-snap alignment guides on (TP, precision) cohort
    // ------------------------------------------------------------------
    if (snapGuidesActive) {
      const snap = resolveSnapCohort(s);
      const snapColor = palette.blueprint ? '#ff8787' : '#e03131';
      const ax = snap.anchor.x - s.left;
      const ay = snap.anchor.y - s.top;
      const xs = snap.points.map((p) => p.x - s.left);
      const ys = snap.points.map((p) => p.y - s.top);
      const minX = Math.max(6, Math.min(...xs) - 18);
      const maxX = Math.min(s.width - 6, Math.max(...xs) + 18);
      const minY = Math.max(6, Math.min(...ys) - 18);
      const maxY = Math.min(s.height - 6, Math.max(...ys) + 18);

      ctx.save();
      ctx.strokeStyle = snapColor;
      ctx.lineWidth = 1.5;
      ctx.setLineDash([5, 4]);
      ctx.beginPath();
      ctx.moveTo(minX, ay);
      ctx.lineTo(maxX, ay);
      ctx.moveTo(ax, minY);
      ctx.lineTo(ax, maxY);
      ctx.stroke();
      ctx.setLineDash([]);

      for (let i = 0; i < snap.points.length; i++) {
        const pt = snap.points[i]!;
        const px = pt.x - s.left;
        const py = pt.y - s.top;
        drawRoughLine(ctx, px - 4.5, py - 4.5, px + 4.5, py + 4.5, 510 + i * 3, 1.45);
        drawRoughLine(ctx, px + 4.5, py - 4.5, px - 4.5, py + 4.5, 511 + i * 3, 1.45);
      }

      if (activeCallout === 'guides') {
        const snapLines = [
          t(
            `┼ Snap ${snap.label} (n=${snap.points.length})`,
            `┼ 对齐 ${snap.label}（样本 n=${snap.points.length}）`,
          ),
          t(
            `med Y ${formatCompactNumber(snap.medRawY)} · range ${formatCompactNumber(snap.minRawY)}–${formatCompactNumber(snap.maxRawY)}`,
            `中位 Y ${formatCompactNumber(snap.medRawY)} · 区间 ${formatCompactNumber(snap.minRawY)}–${formatCompactNumber(snap.maxRawY)}`,
          ),
          t(`Anchor: ${displayRunName(snap.anchor)}`, `基准点：${displayRunName(snap.anchor)}`),
        ];
        if (compact) {
          pushOverflowLines(snapLines, snapColor);
          if (
            canDrawToolCard('guides') &&
            (!activeCompactCardBudget ||
              activeCompactCardBudget.drawnCount < activeCompactCardBudget.maxOnPlot)
          ) {
            const phoneCard = drawCompactPhoneSpriteCard(
              ctx,
              snapLines,
              ax,
              ay,
              s.width,
              s.height,
              snapColor,
              palette.pillBg,
              palette.ink,
              541,
              '/decorative/excalidraw/tool-select.webp',
              onSpriteReady,
              localBlocked,
              hardBlockedLocal,
            );
            drawnCalloutLocalRect = phoneCard.rect;
            activePhoneCardProp = {
              id: 'phone-snap-sprite',
              src: '/decorative/excalidraw/tool-select.webp',
            };
            lastDepthPropCoords['phone-snap-sprite'] = {
              x: phoneCard.spriteX,
              y: phoneCard.spriteY,
              w: phoneCard.spriteSize,
              h: phoneCard.spriteSize,
            };
          }
        } else {
          const cardRect = drawPlotCalloutCard(
            ctx,
            snapLines,
            ax,
            ay,
            s.width,
            s.height,
            snapColor,
            palette.pillBg,
            palette.ink,
            541,
            compact,
            localBlocked,
            hardBlockedLocal,
          );
          drawnCalloutLocalRect = cardRect;
          localBlocked.push(cardRect);
          hardBlockedLocal.push(cardRect);
        }
      }
      ctx.restore();
    }

    // ------------------------------------------------------------------
    // 6d. Reusable library-instance audit (all 21 marked: 10 amber override ◆ + 11 purple standard ◇)
    // ------------------------------------------------------------------
    if (libraryAuditActive) {
      const audit = resolveLibraryAudit(s);
      const compColor = palette.accentPurple;
      const overrideSet = new Set(audit.overrides);
      const standardMembers = audit.allPoints.filter((p) => !overrideSet.has(p));
      layer.dataset.auditTotal = String(audit.allPoints.length);
      layer.dataset.auditOverrides = String(audit.overrides.length);
      layer.dataset.auditStandard = String(standardMembers.length);
      ctx.save();
      // Style 2: 11 standard-member marks (purple hollow ◇ diamond with center dot)
      for (const std of standardMembers) {
        const stdX = std.x - s.left;
        const stdY = std.y - s.top - 11;
        ctx.save();
        ctx.strokeStyle = compColor;
        ctx.fillStyle = palette.pillBg;
        ctx.lineWidth = 1.65;
        ctx.beginPath();
        ctx.moveTo(stdX, stdY - 5.2);
        ctx.lineTo(stdX + 5.2, stdY);
        ctx.lineTo(stdX, stdY + 5.2);
        ctx.lineTo(stdX - 5.2, stdY);
        ctx.closePath();
        ctx.fill();
        ctx.stroke();
        ctx.fillStyle = compColor;
        ctx.beginPath();
        ctx.arc(stdX, stdY, 1.5, 0, Math.PI * 2);
        ctx.fill();
        ctx.restore();
      }
      // Style 1: all 10 P≠D override diamonds in amber (lead included and amber!)
      if (audit.overrides.length > 0) {
        const lead = audit.overrides[0]!;
        const mx = lead.x - s.left;
        const my = lead.y - s.top;
        for (let i = 1; i < audit.overrides.length; i++) {
          const inst = audit.overrides[i]!;
          const ix = inst.x - s.left;
          const iy = inst.y - s.top;
          ctx.save();
          ctx.strokeStyle = palette.accentAmber;
          ctx.globalAlpha = 0.9;
          ctx.setLineDash([3, 4]);
          ctx.lineWidth = 1.6;
          ctx.beginPath();
          ctx.moveTo(mx, my);
          ctx.quadraticCurveTo((mx + ix) / 2, Math.min(my, iy) - 18, ix, iy);
          ctx.stroke();
          ctx.setLineDash([]);
          drawComponentDiamond(
            ctx,
            ix,
            iy - 13,
            false,
            palette.accentAmber,
            palette.accentAmber,
            610 + i * 7,
          );
          ctx.restore();
        }
        drawComponentDiamond(ctx, mx, my - 15, true, palette.accentAmber, palette.accentAmber, 601);
      }

      if (activeCallout === 'audit') {
        const fx = audit.focusPt.x - s.left;
        const fy = audit.focusPt.y - s.top;
        const sampleLine =
          audit.overrides.length > 0
            ? `${displayRunName(audit.focusPt, false)} · ${audit.ovDetail}`
            : t(`All uniform (${audit.ovDetail})`, `全部一致（${audit.ovDetail}）`);
        const auditLines = [
          t(
            `❖ ${audit.fw} · ${audit.allPoints.length} instances`,
            `❖ ${audit.fw} · ${audit.allPoints.length} 个实例`,
          ),
          t(
            `◆ ${audit.overrides.length} amber P≠D · ◇ ${standardMembers.length} purple std`,
            `◆ ${audit.overrides.length} 琥珀异构 · ◇ ${standardMembers.length} 紫框标准`,
          ),
          sampleLine,
        ];
        if (compact) {
          pushOverflowLines(auditLines, compColor);
          if (
            canDrawToolCard('audit') &&
            (!activeCompactCardBudget ||
              activeCompactCardBudget.drawnCount < activeCompactCardBudget.maxOnPlot)
          ) {
            const phoneCard = drawCompactPhoneSpriteCard(
              ctx,
              auditLines,
              fx,
              fy,
              s.width,
              s.height,
              compColor,
              palette.pillBg,
              palette.ink,
              659,
              '/decorative/excalidraw/library-binder.webp',
              onSpriteReady,
              localBlocked,
              hardBlockedLocal,
            );
            drawnCalloutLocalRect = phoneCard.rect;
            activePhoneCardProp = {
              id: 'phone-audit-sprite',
              src: '/decorative/excalidraw/library-binder.webp',
            };
            lastDepthPropCoords['phone-audit-sprite'] = {
              x: phoneCard.spriteX,
              y: phoneCard.spriteY,
              w: phoneCard.spriteSize,
              h: phoneCard.spriteSize,
            };
          }
        } else {
          const cardRect = drawPlotCalloutCard(
            ctx,
            auditLines,
            fx,
            fy,
            s.width,
            s.height,
            compColor,
            palette.pillBg,
            palette.ink,
            659,
            compact,
            localBlocked,
            hardBlockedLocal,
          );
          drawnCalloutLocalRect = cardRect;
          localBlocked.push(cardRect);
          hardBlockedLocal.push(cardRect);
        }
      }
      ctx.restore();
    } else {
      delete layer.dataset.auditTotal;
      delete layer.dataset.auditOverrides;
      delete layer.dataset.auditStandard;
    }

    // ------------------------------------------------------------------
    // 6e. Original set piece: Excalidraw Sloppiness frontier stroke mode
    // ------------------------------------------------------------------
    if (sloppinessMode !== 'artist' && s.frontier.length >= 2) {
      ctx.save();
      const strokeCol = sloppinessMode === 'cartoonist' ? palette.accentAmber : palette.accentTeal;
      ctx.strokeStyle = strokeCol;
      for (let i = 1; i < s.frontier.length; i++) {
        const a = s.frontier[i - 1]!;
        const b = s.frontier[i]!;
        const ax = a.x - s.left;
        const ay = a.y - s.top;
        const bx = b.x - s.left;
        const by = b.y - s.top;
        if (sloppinessMode === 'cartoonist') {
          drawRoughLine(ctx, ax, ay, bx, by, 701 + i * 11, 2.35);
          drawRoughLine(ctx, ax - 2, ay + 1.5, bx + 2.5, by - 1.5, 731 + i * 13, 1.55);
        } else {
          ctx.lineWidth = 1.9;
          ctx.beginPath();
          ctx.moveTo(ax, ay);
          ctx.lineTo(bx, by);
          ctx.stroke();
          ctx.strokeRect(bx - 3, by - 3, 6, 6);
        }
      }
      if (activeCallout === 'sloppiness') {
        const slopKx = s.knee.x - s.left;
        const slopKy = s.knee.y - s.top;
        const segs = Math.max(1, s.frontier.length - 1);
        const lines =
          sloppinessMode === 'cartoonist'
            ? [
                t('≈ Sloppiness: Cartoonist (2.85×)', '≈ 笔触潦草度：漫画家（2.85×）'),
                t(
                  `${segs} segments · knee ${displayRunName(s.knee)}`,
                  `${segs} 段手绘前沿 · 拐点 ${displayRunName(s.knee)}`,
                ),
                compact
                  ? t('Stick figure: Cartoonist mode!', '火柴人：谁调成漫画家模式啦！')
                  : t(
                      'Stick figure: Who set Sloppiness to Cartoonist?!',
                      '火柴人：谁把笔触调成漫画家模式啦？！',
                    ),
              ]
            : [
                t('─ Sloppiness: Architect (0.08×)', '─ 笔触潦草度：建筑师（0.08×）'),
                t(
                  `${segs} segments · peak ${displayRunName(s.highest, false)} (${formatCompactNumber(s.highest.rawY)})`,
                  `${segs} 段直尺前沿 · 峰值 ${displayRunName(s.highest, false)}（${formatCompactNumber(s.highest.rawY)}）`,
                ),
                t('Mood robot: Crisp drafting edges.', '情绪机器人：总算见到笔直制图线了。'),
              ];
        const cardRect = drawPlotCalloutCard(
          ctx,
          lines,
          slopKx,
          slopKy,
          s.width,
          s.height,
          strokeCol,
          palette.pillBg,
          palette.ink,
          787,
          compact,
          localBlocked,
          hardBlockedLocal,
        );
        drawnCalloutLocalRect = cardRect;
        localBlocked.push(cardRect);
        hardBlockedLocal.push(cardRect);
      }
      ctx.restore();
    }

    const depthHelpers: DepthDrawHelpers = {
      drawRoughRect,
      drawRoughLine,
      drawRoughEllipse,
      drawCurvedArrow,
      drawPlotCalloutCard,
      placeNonOverlappingPill,
      formatCompactNumber,
      rectOverlaps,
    };

    // ------------------------------------------------------------------
    // 7a. Welcome-screen onboarding hint arrows (bounded intro, then parked chip; H reopens)
    // ------------------------------------------------------------------
    if (isWelcomeHintsOnPlot(now)) {
      const showHintsCard = activeCallout === 'hints' && canDrawToolCard('hints');
      const hintCard = drawWelcomeScreenHints(
        ctx,
        s,
        compact,
        showHintsCard,
        palette,
        depthHelpers,
        localBlocked,
        hardBlockedLocal,
      );
      if (hintCard && hintCard.right > hintCard.left) {
        drawnCalloutLocalRect = hintCard;
      }
    }

    // ------------------------------------------------------------------
    // 7b. Excalidraw "Text to diagram" prompt -> live hardware pipeline
    // ------------------------------------------------------------------
    if (t2dActive) {
      const t2dMatch = resolveTextToDiagram(s, t2dQuery, formatCompactNumber);
      if (
        !compact ||
        (canDrawToolCard('t2d') &&
          (!activeCompactCardBudget ||
            activeCompactCardBudget.drawnCount < activeCompactCardBudget.maxOnPlot))
      ) {
        const t2dCard = drawTextToDiagramMoment(
          ctx,
          s,
          t2dMatch,
          compact,
          activeCallout === 't2d',
          palette,
          depthHelpers,
          localBlocked,
          hardBlockedLocal,
          onSpriteReady,
        );
        if (t2dCard && t2dCard.right > t2dCard.left) {
          drawnCalloutLocalRect = t2dCard;
          if (compact && activeCompactCardBudget) {
            activeCompactCardBudget.drawnCount += 1;
          }
        }
      } else {
        pushOverflowLines([t(t2dMatch.summaryEn, t2dMatch.summaryZh)], palette.accentPurple);
      }
    }

    // ------------------------------------------------------------------
    // 7c. Excalidraw Eraser / Pencil stroke-by-stroke series sweep
    // ------------------------------------------------------------------
    if (eraserState) {
      const showErCard =
        (activeCallout === 'eraser' || (!compact && Boolean(eraserState))) &&
        canDrawToolCard('eraser');
      const erRes = drawEraserSweepMoment(
        ctx,
        s,
        eraserState,
        pinnedPoint,
        now,
        reduced.matches,
        compact,
        showErCard,
        palette,
        depthHelpers,
        localBlocked,
        hardBlockedLocal,
        onSpriteReady,
      );
      if (erRes.animating) needsMoreFrames = true;
      if (erRes.cardRect && erRes.cardRect.right > erRes.cardRect.left) {
        drawnCalloutLocalRect = erRes.cardRect;
      } else if (compact && !canDrawToolCard('eraser')) {
        const sweptPeakY = formatCompactNumber(eraserState.peakRawY);
        pushOverflowLines(
          [
            eraserState.mode === 'preview'
              ? t(
                  `⌫ Eraser preview: would erase ${eraserState.seriesName} (${eraserState.pointsNorm.length} pts · peak ${eraserState.peakRunLabel}${sweptPeakY ? ` ${sweptPeakY}` : ''})`,
                  `⌫ 橡皮擦预览：将擦除 ${eraserState.seriesName}（${eraserState.pointsNorm.length} 点 · 峰值 ${eraserState.peakRunLabel}${sweptPeakY ? ` ${sweptPeakY}` : ''}）`,
                )
              : eraserState.mode === 'erase'
                ? t(
                    `⌫ Erased ${eraserState.seriesName} (${eraserState.pointsNorm.length} pts · peak ${eraserState.peakRunLabel}${sweptPeakY ? ` ${sweptPeakY}` : ''})`,
                    `⌫ 已擦除 ${eraserState.seriesName}（${eraserState.pointsNorm.length} 点 · 峰值 ${eraserState.peakRunLabel}${sweptPeakY ? ` ${sweptPeakY}` : ''}）`,
                  )
                : t(
                    `✎ Pencil restored ${eraserState.seriesName} (${eraserState.pointsNorm.length} pts)`,
                    `✎ 铅笔恢复 ${eraserState.seriesName}（${eraserState.pointsNorm.length} 点）`,
                  ),
          ],
          palette.laserB,
        );
      }
    }

    // ------------------------------------------------------------------
    // 7d. Third collaborator "TCO_Auditor" joins + follows you with cost/perf delta
    // ------------------------------------------------------------------
    if (collabAuditorActive) {
      const c3Comp = resolveThirdCollaborator(s, pinnedPoint, formatCompactNumber, hoveredPoint);
      const showC3Card =
        (activeCallout === 'collab3' || (!compact && collabAuditorActive)) &&
        canDrawToolCard('collab3');
      const c3Card = drawThirdCollaboratorMoment(
        ctx,
        s,
        c3Comp,
        now,
        compact,
        showC3Card,
        palette,
        depthHelpers,
        localBlocked,
        hardBlockedLocal,
        onSpriteReady,
      );
      if (c3Card && c3Card.right > c3Card.left) {
        drawnCalloutLocalRect = c3Card;
      } else if (compact && !showC3Card) {
        pushOverflowLines(
          [
            t(`● ${c3Comp.headlineEn}`, `● ${c3Comp.headlineZh}`),
            t(c3Comp.stickyLineEn, c3Comp.stickyLineZh),
          ],
          palette.accentAmber,
        );
      }
    }

    // ------------------------------------------------------------------
    // 7e. Classic Excalidraw System-Design Interview Whiteboard (LB -> GPU Pool -> KV Cache)
    // ------------------------------------------------------------------
    if (sysdesignActive) {
      if (
        !compact ||
        (canDrawToolCard('sysdesign') &&
          (!activeCompactCardBudget ||
            activeCompactCardBudget.drawnCount < activeCompactCardBudget.maxOnPlot))
      ) {
        const sdCard = drawSystemDesignMoment(
          ctx,
          s,
          pinnedPoint,
          compact,
          activeCallout === 'sysdesign',
          palette,
          depthHelpers,
          localBlocked,
          hardBlockedLocal,
          onSpriteReady,
        );
        if (sdCard && sdCard.right > sdCard.left) {
          drawnCalloutLocalRect = sdCard;
          if (compact && activeCompactCardBudget) {
            activeCompactCardBudget.drawnCount += 1;
          }
        }
      } else {
        const focus = pinnedPoint ?? s.knee;
        pushOverflowLines(
          [
            t(
              `System Design: ${displayRunName(focus)} · Y ${formatCompactNumber(focus.rawY)}`,
              `系统设计白板：${displayRunName(focus)} · 产出 ${formatCompactNumber(focus.rawY)}`,
            ),
          ],
          palette.accentTeal,
        );
      }
    }

    // ------------------------------------------------------------------
    // 7f. Locked selection outline + zoom-rerouted bound elbow arrow
    // ------------------------------------------------------------------
    if (lockedPointSnap) {
      const showLockCard =
        (activeCallout === 'lockpin' || (!compact && calloutOrder.includes('lockpin'))) &&
        canDrawToolCard('lockpin');
      const lkCard = drawLockedPinMoment(
        ctx,
        s,
        lockedPointSnap,
        pinnedPoint,
        compact,
        showLockCard,
        palette,
        depthHelpers,
        localBlocked,
        hardBlockedLocal,
        onSpriteReady,
      );
      if (lkCard && lkCard.right > lkCard.left) {
        drawnCalloutLocalRect = lkCard;
      } else if (compact && !showLockCard) {
        pushOverflowLines(
          [
            t(
              `🔒 Locked ${lockedPointSnap.runLabel} (Y ${formatCompactNumber(lockedPointSnap.rawY)})`,
              `🔒 已锁定 ${lockedPointSnap.runLabel}（纵轴 ${formatCompactNumber(lockedPointSnap.rawY)}）`,
            ),
          ],
          '#e03131',
        );
      }
    }

    // ------------------------------------------------------------------
    // 7g. Mermaid-to-Excalidraw flowchart of selected series (N)
    // ------------------------------------------------------------------
    if (mermaidPlotActive) {
      if (
        !compact ||
        (canDrawToolCard('mermaidplot') &&
          (!activeCompactCardBudget ||
            activeCompactCardBudget.drawnCount < activeCompactCardBudget.maxOnPlot))
      ) {
        const mRes = drawMermaidPlotMoment(
          ctx,
          s,
          pinnedPoint,
          hoveredPoint,
          compact,
          palette,
          depthHelpers,
          localBlocked,
          hardBlockedLocal,
          onSpriteReady,
        );
        drawnCalloutLocalRect = mRes.rect;
        if (compact && activeCompactCardBudget) {
          activeCompactCardBudget.drawnCount += 1;
        }
      } else {
        const mInfo = resolveMermaidPlotMoment(s, pinnedPoint, hoveredPoint, formatCompactNumber);
        pushOverflowLines(
          [t(`${mInfo.line1En} · ${mInfo.line2En}`, `${mInfo.line1Zh} · ${mInfo.line2Zh}`)],
          palette.accentPurple,
        );
      }
    }

    // ------------------------------------------------------------------
    // 7h. Wireframe-to-Code blueprint on Export (Y)
    // ------------------------------------------------------------------
    if (wirecodeActive) {
      const wcMeta = resolveWireframeCodeMoment(s, pinnedPoint, hoveredPoint, formatCompactNumber);
      layer.dataset.wirecodePanelText = wcMeta.panelText || wcMeta.cliLine;
      layer.dataset.wirecodeFromPanel = wcMeta.panelMatched ? 'true' : 'false';
      if (
        !compact ||
        (canDrawToolCard('wirecode') &&
          (!activeCompactCardBudget ||
            activeCompactCardBudget.drawnCount < activeCompactCardBudget.maxOnPlot))
      ) {
        const wcRes = drawWireframeCodeMoment(
          ctx,
          s,
          pinnedPoint,
          hoveredPoint,
          compact,
          palette,
          depthHelpers,
          localBlocked,
          hardBlockedLocal,
          onSpriteReady,
        );
        if (wcRes.rect && wcRes.rect.right > wcRes.rect.left) {
          drawnCalloutLocalRect = wcRes.rect;
        }
        if (compact && activeCompactCardBudget) {
          activeCompactCardBudget.drawnCount += 1;
        }
      } else {
        pushOverflowLines(
          [
            t(
              `${wcMeta.line1En} → ${wcMeta.cliLine} (${wcMeta.metricsLineEn})`,
              `${wcMeta.line1Zh} → ${wcMeta.cliLine}（${wcMeta.metricsLineZh}）`,
            ),
          ],
          palette.accentTeal,
        );
      }
    } else {
      delete layer.dataset.wirecodePanelText;
      delete layer.dataset.wirecodeFromPanel;
    }

    // ------------------------------------------------------------------
    // 7i. Excalidraw Laser Pointer Trail + Signed Hover Delta (R)
    // ------------------------------------------------------------------
    if (hoverLaserActive) {
      const showHlCard =
        (activeCallout === 'hoverlaser' || !compact) && canDrawToolCard('hoverlaser');
      const hlRes = drawHoverLaserMoment(
        ctx,
        s,
        hoveredPoint,
        pinnedPoint,
        laserHoverTrail,
        compact,
        showHlCard,
        palette,
        depthHelpers,
        localBlocked,
        hardBlockedLocal,
        onSpriteReady,
      );
      if (hlRes.rect && hlRes.rect.right > hlRes.rect.left) {
        drawnCalloutLocalRect = hlRes.rect;
      } else if (compact && !showHlCard) {
        pushOverflowLines([t(hlRes.captionEn, hlRes.captionZh)], '#e03131');
      }
    }

    // ------------------------------------------------------------------
    // 7j. Two-Pin Bound Frame + Arrow Signed Difference (P)
    // ------------------------------------------------------------------
    if (twoPinActive) {
      if (
        !compact ||
        (canDrawToolCard('twopin') &&
          (!activeCompactCardBudget ||
            activeCompactCardBudget.drawnCount < activeCompactCardBudget.maxOnPlot))
      ) {
        const tpRes = drawTwoPinDeltaMoment(
          ctx,
          s,
          pinnedPoint,
          prevPinnedPoint,
          hoveredPoint,
          compact,
          palette,
          depthHelpers,
          localBlocked,
          hardBlockedLocal,
          onSpriteReady,
        );
        drawnCalloutLocalRect = tpRes.rect;
        if (compact && activeCompactCardBudget) {
          activeCompactCardBudget.drawnCount += 1;
        }
      } else {
        const tpInfo = resolveTwoPinDeltaMoment(
          s,
          pinnedPoint,
          prevPinnedPoint,
          hoveredPoint,
          formatCompactNumber,
        );
        pushOverflowLines(
          [t(`${tpInfo.line1En} · ${tpInfo.line2En}`, `${tpInfo.line1Zh} · ${tpInfo.line2Zh}`)],
          palette.selection,
        );
      }
    }

    // ------------------------------------------------------------------
    // 7k. Excalidraw+ Comment Thread on Statistical Outlier (Q)
    // ------------------------------------------------------------------
    if (outlierCommentActive) {
      if (
        !compact ||
        (canDrawToolCard('outlier') &&
          (!activeCompactCardBudget ||
            activeCompactCardBudget.drawnCount < activeCompactCardBudget.maxOnPlot))
      ) {
        const outRes = drawOutlierCommentMoment(
          ctx,
          s,
          compact,
          palette,
          depthHelpers,
          localBlocked,
          hardBlockedLocal,
          onSpriteReady,
        );
        if (outRes.rect && outRes.rect.right > outRes.rect.left) {
          drawnCalloutLocalRect = outRes.rect;
        }
        if (compact && activeCompactCardBudget) {
          activeCompactCardBudget.drawnCount += 1;
        }
      } else {
        const outInfo = resolveOutlierCommentMoment(s, formatCompactNumber);
        pushOverflowLines(
          [t(`${outInfo.line1En} · ${outInfo.line2En}`, `${outInfo.line1Zh} · ${outInfo.line2Zh}`)],
          '#d9480f',
        );
      }
    }

    // ------------------------------------------------------------------
    // 7l. Hand-Drawn "This is fine" Doodle on Worst Point (V)
    // ------------------------------------------------------------------
    if (worstFineActive) {
      if (
        !compact ||
        (canDrawToolCard('worstfine') &&
          (!activeCompactCardBudget ||
            activeCompactCardBudget.drawnCount < activeCompactCardBudget.maxOnPlot))
      ) {
        const wfRes = drawWorstFineDoodleMoment(
          ctx,
          s,
          compact,
          palette,
          depthHelpers,
          localBlocked,
          hardBlockedLocal,
          onSpriteReady,
        );
        if (wfRes.rect && wfRes.rect.right > wfRes.rect.left) {
          drawnCalloutLocalRect = wfRes.rect;
        }
        if (compact && activeCompactCardBudget) {
          activeCompactCardBudget.drawnCount += 1;
        }
      } else {
        const wfInfo = resolveWorstFineDoodleMoment(s, formatCompactNumber);
        pushOverflowLines(
          [t(`${wfInfo.line1En} · ${wfInfo.line2En}`, `${wfInfo.line1Zh} · ${wfInfo.line2Zh}`)],
          '#e8590c',
        );
      }
    }

    // ------------------------------------------------------------------
    // 7m. Excalidraw Pencil Mark + Sloppiness Presets on Series Lines (5)
    // ------------------------------------------------------------------
    if (sloppyPresetActive) {
      const showCard =
        !compact ||
        (canDrawToolCard('sloppypreset') &&
          (!activeCompactCardBudget ||
            activeCompactCardBudget.drawnCount < activeCompactCardBudget.maxOnPlot));
      const spRes = drawSloppyPresetMoment(
        ctx,
        s,
        sloppyPresetName,
        compact,
        palette,
        depthHelpers,
        localBlocked,
        hardBlockedLocal,
        onSpriteReady,
        showCard,
      );
      if (showCard) {
        if (spRes.rect && spRes.rect.right > spRes.rect.left) {
          drawnCalloutLocalRect = spRes.rect;
        }
        if (compact && activeCompactCardBudget) {
          activeCompactCardBudget.drawnCount += 1;
        }
      } else {
        pushOverflowLines([t(spRes.captionEn, spRes.captionZh)], palette.accentPurple);
      }
    }

    // ------------------------------------------------------------------
    // 7n. Stroke-Style (Solid/Dashed/Dotted) & Arrowhead Picker Bound to Series (6)
    // ------------------------------------------------------------------
    if (strokePickerActive) {
      const showCard =
        !compact ||
        (canDrawToolCard('strokepicker') &&
          (!activeCompactCardBudget ||
            activeCompactCardBudget.drawnCount < activeCompactCardBudget.maxOnPlot));
      const stRes = drawStrokePickerMoment(
        ctx,
        s,
        strokeStyleName,
        compact,
        palette,
        depthHelpers,
        localBlocked,
        hardBlockedLocal,
        onSpriteReady,
        showCard,
      );
      if (showCard) {
        if (stRes.rect && stRes.rect.right > stRes.rect.left) {
          drawnCalloutLocalRect = stRes.rect;
        }
        if (compact && activeCompactCardBudget) {
          activeCompactCardBudget.drawnCount += 1;
        }
      } else {
        pushOverflowLines([t(stRes.captionEn, stRes.captionZh)], palette.accentTeal);
      }
    }

    // ------------------------------------------------------------------
    // 7o. Hamburger Menu "Canvas background" Swatches (7)
    // ------------------------------------------------------------------
    if (canvasSwatchActive) {
      const showCard =
        !compact ||
        (canDrawToolCard('canvasswatch') &&
          (!activeCompactCardBudget ||
            activeCompactCardBudget.drawnCount < activeCompactCardBudget.maxOnPlot));
      const csRes = drawCanvasSwatchMoment(
        ctx,
        s,
        canvasSwatchIndex,
        compact,
        palette,
        depthHelpers,
        localBlocked,
        hardBlockedLocal,
        onSpriteReady,
        showCard,
      );
      if (showCard) {
        if (csRes.rect && csRes.rect.right > csRes.rect.left) {
          drawnCalloutLocalRect = csRes.rect;
        }
        if (compact && activeCompactCardBudget) {
          activeCompactCardBudget.drawnCount += 1;
        }
      } else {
        pushOverflowLines([t(csRes.captionEn, csRes.captionZh)], palette.accentPurple);
      }
    }

    // ------------------------------------------------------------------
    // 7p. Export-to-SVG / "Embed scene (.excalidraw.png)" Card (8)
    // ------------------------------------------------------------------
    if (embedSceneActive) {
      const showCard =
        !compact ||
        (canDrawToolCard('embedscene') &&
          (!activeCompactCardBudget ||
            activeCompactCardBudget.drawnCount < activeCompactCardBudget.maxOnPlot));
      const esRes = drawEmbedSceneMoment(
        ctx,
        s,
        compact,
        palette,
        depthHelpers,
        localBlocked,
        hardBlockedLocal,
        onSpriteReady,
        showCard,
      );
      if (showCard) {
        if (esRes.rect && esRes.rect.right > esRes.rect.left) {
          drawnCalloutLocalRect = esRes.rect;
        }
        if (compact && activeCompactCardBudget) {
          activeCompactCardBudget.drawnCount += 1;
        }
      } else {
        pushOverflowLines([t(esRes.captionEn, esRes.captionZh)], palette.accentTeal);
      }
    }

    // ------------------------------------------------------------------
    // 7q. Collaboration "Live" Room Link (#room=...) (9)
    // ------------------------------------------------------------------
    if (liveRoomActive) {
      const showCard =
        !compact ||
        (canDrawToolCard('liveroom') &&
          (!activeCompactCardBudget ||
            activeCompactCardBudget.drawnCount < activeCompactCardBudget.maxOnPlot));
      const lrRes = drawLiveRoomMoment(
        ctx,
        s,
        compact,
        palette,
        depthHelpers,
        localBlocked,
        hardBlockedLocal,
        onSpriteReady,
        showCard,
      );
      if (showCard) {
        if (lrRes.rect && lrRes.rect.right > lrRes.rect.left) {
          drawnCalloutLocalRect = lrRes.rect;
        }
        if (compact && activeCompactCardBudget) {
          activeCompactCardBudget.drawnCount += 1;
        }
      } else {
        pushOverflowLines([t(lrRes.captionEn, lrRes.captionZh)], '#2f9e44');
      }
    }

    // ------------------------------------------------------------------
    // 7r. Library Browser Sidebar + Obsidian Vault PKM Note (0)
    // ------------------------------------------------------------------
    if (obsidianLibActive) {
      const showCard =
        !compact ||
        (canDrawToolCard('obsidianlib') &&
          (!activeCompactCardBudget ||
            activeCompactCardBudget.drawnCount < activeCompactCardBudget.maxOnPlot));
      const olRes = drawObsidianLibMoment(
        ctx,
        s,
        compact,
        palette,
        depthHelpers,
        localBlocked,
        hardBlockedLocal,
        onSpriteReady,
        showCard,
      );
      if (showCard) {
        if (olRes.rect && olRes.rect.right > olRes.rect.left) {
          drawnCalloutLocalRect = olRes.rect;
        }
        if (compact && activeCompactCardBudget) {
          activeCompactCardBudget.drawnCount += 1;
        }
      } else {
        pushOverflowLines([t(olRes.captionEn, olRes.captionZh)], '#7950f2');
      }
    }

    // ------------------------------------------------------------------
    // 7s. Classic "Boxes and Arrows" System Sketch (Queue -> GPU -> KV DB) (I)
    // ------------------------------------------------------------------
    if (boxesArrowsActive) {
      const showCard =
        !compact ||
        (canDrawToolCard('boxesarrows') &&
          (!activeCompactCardBudget ||
            activeCompactCardBudget.drawnCount < activeCompactCardBudget.maxOnPlot));
      const baRes = drawBoxesArrowsMoment(
        ctx,
        s,
        pinnedPoint,
        compact,
        palette,
        depthHelpers,
        localBlocked,
        hardBlockedLocal,
        onSpriteReady,
        showCard,
      );
      if (showCard) {
        if (baRes.rect && baRes.rect.right > baRes.rect.left) {
          drawnCalloutLocalRect = baRes.rect;
        }
        if (compact && activeCompactCardBudget) {
          activeCompactCardBudget.drawnCount += 1;
        }
      } else {
        pushOverflowLines([t(baRes.captionEn, baRes.captionZh)], palette.accentAmber);
      }
    }

    // ------------------------------------------------------------------
    // 7t. Hand-drawn arrow binding that follows a point (A)
    // ------------------------------------------------------------------
    if (arrowBindActive) {
      const showCard =
        !compact ||
        (canDrawToolCard('arrowbind') &&
          (!activeCompactCardBudget ||
            activeCompactCardBudget.drawnCount < activeCompactCardBudget.maxOnPlot));
      const abRes = drawArrowBindMoment(
        ctx,
        s,
        pinnedPoint,
        compact,
        palette,
        depthHelpers,
        localBlocked,
        hardBlockedLocal,
        onSpriteReady,
        showCard,
      );
      if (showCard) {
        if (abRes.rect && abRes.rect.right > abRes.rect.left) {
          drawnCalloutLocalRect = abRes.rect;
        }
        if (compact && activeCompactCardBudget) {
          activeCompactCardBudget.drawnCount += 1;
        }
      } else {
        pushOverflowLines([t(abRes.captionEn, abRes.captionZh)], palette.selection);
      }
    }

    // ------------------------------------------------------------------
    // 7u. Freedraw pink rubber eraser trail (U)
    // ------------------------------------------------------------------
    if (eraserBlockActive) {
      const showCard =
        !compact ||
        (canDrawToolCard('eraserblock') &&
          (!activeCompactCardBudget ||
            activeCompactCardBudget.drawnCount < activeCompactCardBudget.maxOnPlot));
      const ebRes = drawEraserBlockMoment(
        ctx,
        s,
        compact,
        palette,
        depthHelpers,
        localBlocked,
        hardBlockedLocal,
        onSpriteReady,
        showCard,
      );
      if (showCard) {
        if (ebRes.rect && ebRes.rect.right > ebRes.rect.left) {
          drawnCalloutLocalRect = ebRes.rect;
        }
        if (compact && activeCompactCardBudget) {
          activeCompactCardBudget.drawnCount += 1;
        }
      } else {
        pushOverflowLines([t(ebRes.captionEn, ebRes.captionZh)], '#d6336c');
      }
    }

    // ------------------------------------------------------------------
    // 7v. Excalidraw+ floating comment pin bubble ([)
    // ------------------------------------------------------------------
    if (plusCommentActive) {
      const showCard =
        !compact ||
        (canDrawToolCard('pluscomment') &&
          (!activeCompactCardBudget ||
            activeCompactCardBudget.drawnCount < activeCompactCardBudget.maxOnPlot));
      const pcRes = drawPlusCommentMoment(
        ctx,
        s,
        pinnedPoint,
        compact,
        palette,
        depthHelpers,
        localBlocked,
        hardBlockedLocal,
        onSpriteReady,
        showCard,
      );
      if (showCard) {
        if (pcRes.rect && pcRes.rect.right > pcRes.rect.left) {
          drawnCalloutLocalRect = pcRes.rect;
        }
        if (compact && activeCompactCardBudget) {
          activeCompactCardBudget.drawnCount += 1;
        }
      } else {
        pushOverflowLines([t(pcRes.captionEn, pcRes.captionZh)], palette.accentPurple);
      }
    }

    // ------------------------------------------------------------------
    // 7w. Shape-library stencils (GPU / K8s / AWS / Rack) on hardware series (])
    // ------------------------------------------------------------------
    if (hwStencilsActive) {
      const showCard =
        !compact ||
        (canDrawToolCard('hwstencils') &&
          (!activeCompactCardBudget ||
            activeCompactCardBudget.drawnCount < activeCompactCardBudget.maxOnPlot));
      const hsRes = drawHwStencilsMoment(
        ctx,
        s,
        compact,
        palette,
        depthHelpers,
        localBlocked,
        hardBlockedLocal,
        onSpriteReady,
        showCard,
      );
      if (showCard) {
        if (hsRes.rect && hsRes.rect.right > hsRes.rect.left) {
          drawnCalloutLocalRect = hsRes.rect;
        }
        if (compact && activeCompactCardBudget) {
          activeCompactCardBudget.drawnCount += 1;
        }
      } else {
        pushOverflowLines([t(hsRes.captionEn, hsRes.captionZh)], palette.accentTeal);
      }
    }

    // ------------------------------------------------------------------
    // 7x. Laser pointer decaying crimson comet trail (-)
    // ------------------------------------------------------------------
    if (laserWandActive) {
      const showCard =
        !compact ||
        (canDrawToolCard('laserwand') &&
          (!activeCompactCardBudget ||
            activeCompactCardBudget.drawnCount < activeCompactCardBudget.maxOnPlot));
      const lwRes = drawLaserWandMoment(
        ctx,
        s,
        compact,
        palette,
        depthHelpers,
        localBlocked,
        hardBlockedLocal,
        onSpriteReady,
        showCard,
      );
      if (showCard) {
        if (lwRes.rect && lwRes.rect.right > lwRes.rect.left) {
          drawnCalloutLocalRect = lwRes.rect;
        }
        if (compact && activeCompactCardBudget) {
          activeCompactCardBudget.drawnCount += 1;
        }
      } else {
        pushOverflowLines([t(lwRes.captionEn, lwRes.captionZh)], '#e03131');
      }
    }

    // ------------------------------------------------------------------
    // 7y. Excalidraw welcome screen canvas signposts (=)
    // ------------------------------------------------------------------
    if (welcomeScreenActive) {
      const showCard =
        !compact ||
        (canDrawToolCard('welcomescreen') &&
          (!activeCompactCardBudget ||
            activeCompactCardBudget.drawnCount < activeCompactCardBudget.maxOnPlot));
      const wsRes = drawWelcomeScreenMoment(
        ctx,
        s,
        compact,
        palette,
        depthHelpers,
        localBlocked,
        hardBlockedLocal,
        onSpriteReady,
        showCard,
      );
      if (showCard) {
        if (wsRes.rect && wsRes.rect.right > wsRes.rect.left) {
          drawnCalloutLocalRect = wsRes.rect;
        }
        if (compact && activeCompactCardBudget) {
          activeCompactCardBudget.drawnCount += 1;
        }
      } else {
        pushOverflowLines([t(wsRes.captionEn, wsRes.captionZh)], palette.selection);
      }
    }

    // ------------------------------------------------------------------
    // 8. Authentic Library Robot character reaction: wobbling antenna + P99/med placard + <=2% tie shrug bubble
    // ------------------------------------------------------------------
    const robotScreen = options.getRobotScreenState?.();
    if (!lastRobotReaction) {
      lastRobotReaction = computeRobotReaction(
        s,
        formatCompactNumber,
        pinnedPoint,
        hoveredPoint,
        Boolean(robotScreen?.skeptical),
        tieShrugForced,
      );
    }
    const showTieBubbleOnPlot =
      isTieBubbleOnPlot(now) &&
      lastRobotReaction.mood === 'shrug-tie' &&
      Boolean(lastRobotReaction.tie);
    if (showTieBubbleOnPlot && lastRobotReaction.tie) {
      const tie = lastRobotReaction.tie;
      const tieMsg = t(tie.bubbleEn, tie.bubbleZh);
      const anchorLocalX = (tie.runA.x + tie.runB.x) * 0.5 - s.left;
      const anchorLocalY = Math.min(tie.runA.y, tie.runB.y) - s.top;
      const maxBubW = compact ? Math.min(256, s.width - 12) : Math.min(340, s.width - 16);
      const estLines = Math.max(2, Math.ceil((tieMsg.length * 7.1) / Math.max(120, maxBubW - 18)));
      const estH = Math.min(s.height - 12, estLines * 16 + 16);
      const slot = findCleanPlotSlot(
        s.width,
        s.height,
        maxBubW,
        estH,
        anchorLocalX,
        Math.max(10, anchorLocalY - estH - 18),
        localBlocked,
        hardBlockedLocal,
        rectOverlaps,
      );
      const underCompactCap =
        !compact ||
        !activeCompactCardBudget ||
        activeCompactCardBudget.drawnCount < activeCompactCardBudget.maxOnPlot;
      if (underCompactCap && (!compact || slot.cleanHard || tieShrugForced)) {
        if (compact && activeCompactCardBudget) {
          activeCompactCardBudget.drawnCount += 1;
        }
        tieBubbleEl.hidden = false;
        const nextBubbleSig = `${tieMsg}|${slot.x},${slot.y},${maxBubW}`;
        if (nextBubbleSig !== lastTieBubbleSig) {
          lastTieBubbleSig = nextBubbleSig;
          tieBubbleEl.textContent = tieMsg;
          tieBubbleEl.style.left = `${slot.x}px`;
          tieBubbleEl.style.top = `${slot.y}px`;
          tieBubbleEl.style.maxWidth = `${maxBubW}px`;
        }
        const bubRect: Rect = {
          left: slot.x,
          top: slot.y,
          right: slot.x + maxBubW,
          bottom: slot.y + estH,
        };
        localBlocked.push(bubRect);
        hardBlockedLocal.push(bubRect);
      } else {
        tieBubbleEl.hidden = true;
        lastTieBubbleSig = '';
        if (tieShrugForced) {
          pushOverflowLines([tieMsg], palette.accentPurple);
        }
      }
    } else if (!tieBubbleEl.hidden) {
      tieBubbleEl.hidden = true;
      lastTieBubbleSig = '';
    }

    if (robotScreen && robotScreen.x > 0 && robotScreen.y > 0) {
      const wantPlacard =
        Boolean(pinnedPoint || hoveredPoint) && lastRobotReaction.mood !== 'shrug-tie';
      const allowPlacardOnPlot =
        wantPlacard &&
        (!compact || !activeCompactCardBudget || activeCompactCardBudget.drawnCount < 1);
      if (wantPlacard && !allowPlacardOnPlot && lastRobotReaction.signLine1) {
        pushOverflowLines(
          [lastRobotReaction.signLine1, lastRobotReaction.signLine2].filter(Boolean),
          palette.accentPurple,
        );
      }
      drawRobotCharacterOverlay(
        ctx,
        s,
        robotScreen,
        lastRobotReaction,
        allowPlacardOnPlot,
        now,
        compact,
        palette,
        depthHelpers,
        localBlocked,
        hardBlockedLocal,
        onSpriteReady,
      );
    }

    activeCompactCardBudget = null;

    if (compact && overflowItems.length > 0) {
      const nextStripSig = overflowItems
        .map((it) => `${it.borderColor}:${it.lines.join(' · ')}`)
        .join('||');
      overflowStripEl.hidden = false;
      if (nextStripSig !== lastOverflowStripSig) {
        lastOverflowStripSig = nextStripSig;
        overflowStripEl.replaceChildren();
        for (const item of overflowItems) {
          const chip = document.createElement('div');
          chip.className = 'excalidraw-overflow-card no-export';
          chip.style.borderLeftColor = item.borderColor;
          chip.textContent = item.lines.join(' · ');
          overflowStripEl.append(chip);
        }
      }
    } else if (!overflowStripEl.hidden) {
      overflowStripEl.hidden = true;
      overflowStripEl.replaceChildren();
      lastOverflowStripSig = '';
    }

    for (let hi = initialHardCount; hi < hardBlockedLocal.length; hi++) {
      const hr = hardBlockedLocal[hi]!;
      if (hr.right - hr.left >= 4 && hr.bottom - hr.top >= 4) {
        protectedScreenRects.push({
          left: hr.left + s.left,
          top: hr.top + s.top,
          right: hr.right + s.left,
          bottom: hr.bottom + s.top,
        });
      }
    }
    if (drawnCalloutLocalRect && drawnCalloutLocalRect.right > drawnCalloutLocalRect.left) {
      lastActiveCalloutLocalRect = drawnCalloutLocalRect;
      lastActiveCalloutScreenRect = {
        left: drawnCalloutLocalRect.left + s.left,
        top: drawnCalloutLocalRect.top + s.top,
        right: drawnCalloutLocalRect.right + s.left,
        bottom: drawnCalloutLocalRect.bottom + s.top,
      };
      protectedScreenRects.push(lastActiveCalloutScreenRect);
    } else {
      lastActiveCalloutLocalRect = undefined;
      lastActiveCalloutScreenRect = undefined;
    }
    lastProtectedScreenRects = protectedScreenRects;
    const nextCalloutSig = `${activeCallout ?? ''}:${protectedScreenRects.length}:${
      lastActiveCalloutScreenRect
        ? `${Math.round(lastActiveCalloutScreenRect.left)},${Math.round(lastActiveCalloutScreenRect.top)},${Math.round(lastActiveCalloutScreenRect.right)},${Math.round(lastActiveCalloutScreenRect.bottom)}`
        : ''
    }:${lastRobotReaction?.poseSprite ?? ''}:${lastRobotReaction?.stickShrug ? '1' : '0'}`;
    if (nextCalloutSig !== lastNotifiedCalloutSig) {
      lastNotifiedCalloutSig = nextCalloutSig;
      options.onOverlayLayoutChanged?.();
    }

    activeRoughScale = 1;
    ctx.restore();
    syncPropSprites(s, now);
    syncAttributes(now);
    if (needsMoreFrames && !document.hidden) {
      raf = requestAnimationFrame(renderFrame);
    }
  }

  const onProtectPinClick = (e: MouseEvent) => {
    const target = e.target;
    if (!(target instanceof Element)) return;
    const inThemeUi =
      toolbar.contains(target) || t2dBarEl.contains(target) || phoneJumpEl.contains(target);
    if (!inThemeUi) return;
    const hasNativePin = Boolean(
      pinnedPoint ||
      document.querySelector('[data-testid="chart-pin-ring"], [data-testid="point-details-panel"]'),
    );
    if (!hasNativePin) return;
    const btn = target.closest('button');
    if (btn && (toolbar.contains(btn) || t2dBarEl.contains(btn) || phoneJumpEl.contains(btn))) {
      e.stopPropagation();
      btn.dispatchEvent(new CustomEvent('excalidraw-activate'));
      return;
    }
    if (target.closest('input')) {
      e.stopPropagation();
    }
  };

  const onKeyDown = (e: KeyboardEvent) => {
    if (e.key === 'Escape' && toolbar.dataset.phoneSheet === 'open') {
      delete toolbar.dataset.phoneSheet;
      syncPhoneJumpLabels();
      phoneToolsJumpBtn.focus({ preventScroll: true });
      return;
    }
    if (document.hidden || !scene) return;
    if (isTextEditableTarget(e.target)) return;
    if ((e.ctrlKey || e.metaKey) && !e.shiftKey && !e.altKey && e.key.toLowerCase() === 'z') {
      if (
        document.querySelector(
          '[role="dialog"], .excalidraw-relay-board, .excalidraw-relay-dialog, .excalidraw-desk-dialog',
        )
      ) {
        return;
      }
      e.preventDefault();
      toggleGhostOverlay(true);
      return;
    }
    if (e.ctrlKey || e.metaKey || e.altKey) return;
    const isOwnPlotTool =
      e.target instanceof Element && e.target.closest('.excalidraw-plot-tool') !== null;
    if (!isOwnPlotTool && isOverlayOrInteractiveTarget(e.target)) return;
    const key = e.key.toLowerCase();
    switch (key) {
      case '1': {
        e.preventDefault();
        triggerKneeHighlight();
        break;
      }
      case '2':
      case '3':
      case '4': {
        const precBtns = toolbar.querySelectorAll<HTMLButtonElement>(
          'button[data-excalidraw-tool^="precision:"]:not([data-excalidraw-tool="precision:ALL"])',
        );
        const btn = precBtns[Number(key) - 2];
        if (btn) {
          e.preventDefault();
          btn.click();
        }
        break;
      }
      case 'm': {
        const multiBtn = toolbar.querySelector<HTMLButtonElement>(
          'button[data-excalidraw-tool="precision:ALL"]',
        );
        if (multiBtn) {
          e.preventDefault();
          multiBtn.click();
        }
        break;
      }
      case 'b': {
        e.preventDefault();
        toggleGroupFromToolbar();
        break;
      }
      case 's': {
        e.preventDefault();
        toggleStampsFromToolbar();
        break;
      }
      case 'k': {
        e.preventDefault();
        triggerLaserDuel('toolbar');
        break;
      }
      case 'z': {
        e.preventDefault();
        toggleGhostOverlay(false);
        break;
      }
      case 'f': {
        e.preventDefault();
        toggleFollowFromToolbar();
        break;
      }
      case 'c': {
        e.preventDefault();
        triggerReviewThread();
        break;
      }
      case 'o': {
        e.preventDefault();
        triggerOnionSkin('toolbar');
        break;
      }
      case 'g': {
        e.preventDefault();
        triggerSnapGuides();
        break;
      }
      case 'l': {
        e.preventDefault();
        triggerLibraryAudit();
        break;
      }
      case 'w': {
        e.preventDefault();
        cycleSloppiness();
        break;
      }
      case 'h': {
        e.preventDefault();
        triggerWelcomeHints();
        break;
      }
      case '/': {
        e.preventDefault();
        triggerTextToDiagram();
        break;
      }
      case 'e': {
        e.preventDefault();
        triggerEraserSweep();
        break;
      }
      case 'j': {
        e.preventDefault();
        triggerThirdCollaborator();
        break;
      }
      case 'd': {
        e.preventDefault();
        triggerSystemDesign();
        break;
      }
      case 'x': {
        e.preventDefault();
        toggleLockSelection();
        break;
      }
      case 't': {
        e.preventDefault();
        toggleTieShrug();
        break;
      }
      case 'n': {
        e.preventDefault();
        triggerMermaidPlot();
        break;
      }
      case 'y': {
        e.preventDefault();
        triggerWireframeCode(false);
        break;
      }
      case 'r': {
        e.preventDefault();
        triggerHoverLaser();
        break;
      }
      case 'p': {
        e.preventDefault();
        triggerTwoPinDelta();
        break;
      }
      case 'q': {
        e.preventDefault();
        triggerOutlierComment();
        break;
      }
      case 'v': {
        e.preventDefault();
        triggerWorstFineDoodle();
        break;
      }
      case '5': {
        e.preventDefault();
        triggerSloppyPreset();
        break;
      }
      case '6': {
        e.preventDefault();
        triggerStrokePicker();
        break;
      }
      case '7': {
        e.preventDefault();
        triggerCanvasSwatch();
        break;
      }
      case '8': {
        e.preventDefault();
        triggerEmbedScene();
        break;
      }
      case '9': {
        e.preventDefault();
        triggerLiveRoom();
        break;
      }
      case '0': {
        e.preventDefault();
        triggerObsidianLib();
        break;
      }
      case 'i': {
        e.preventDefault();
        triggerBoxesArrows();
        break;
      }
      case 'a': {
        e.preventDefault();
        triggerArrowBind();
        break;
      }
      case 'u': {
        e.preventDefault();
        triggerEraserBlock();
        break;
      }
      case '[': {
        e.preventDefault();
        triggerPlusComment();
        break;
      }
      case ']': {
        e.preventDefault();
        triggerHwStencils();
        break;
      }
      case '-': {
        e.preventDefault();
        triggerLaserWand();
        break;
      }
      case '=': {
        e.preventDefault();
        triggerWelcomeScreen();
        break;
      }
      default: {
        break;
      }
    }
  };

  const onPassiveExportButtonClick = (e: MouseEvent) => {
    if (!scene || scene.points.length < 2) return;
    const target = e.target;
    if (!(target instanceof Element)) return;
    const btn = target.closest('button, [role="menuitem"]');
    if (!btn || toolbar.contains(btn) || phoneJumpEl.contains(btn)) return;
    const testId = btn instanceof HTMLElement ? (btn.dataset.testid ?? '') : '';
    const txt =
      `${btn.textContent ?? ''} ${btn.getAttribute('aria-label') ?? ''} ${testId}`.toLowerCase();
    if (/\b(?:export|download|png|svg|导出|下载)\b/.test(txt)) {
      triggerWireframeCode(true);
    }
  };

  const unsubOnionStock = subscribeOnionStockSnapshot(() => {
    if (onionActive && scene) {
      announceOnionState(scene, false);
      scheduleRender();
    }
  });

  const onVisibility = () => {
    if (document.hidden && raf) {
      cancelAnimationFrame(raf);
      raf = 0;
    } else if (!document.hidden && (scene || emptyZoomActive)) {
      scheduleRender();
    }
  };
  const paletteObserver = new MutationObserver(() => {
    toolbarSignature = '';
    rebuildToolbar();
    scheduleRender();
  });
  paletteObserver.observe(document.documentElement, {
    attributes: true,
    attributeFilter: ['data-excalidraw-paper', 'lang'],
  });
  document.addEventListener('visibilitychange', onVisibility);
  window.addEventListener('pointerdown', onChartPointerDownYield, { capture: true, passive: true });
  window.addEventListener('touchstart', onChartPointerDownYield, { capture: true, passive: true });
  window.addEventListener('click', onChartPointerDownYield, { capture: true, passive: true });
  window.addEventListener('keydown', onChartPointerDownYield, true);
  window.addEventListener('click', onProtectPinClick, true);
  window.addEventListener('click', onPassiveExportButtonClick, false);
  window.addEventListener('keydown', onKeyDown);

  return {
    toolbar,
    overflowStripEl,
    t2dBarEl,
    phoneJumpEl,
    reviewThreadEl,
    updateScene(nextScene: SetPieceScene, resetKneeReveal = false) {
      emptyZoomActive = false;
      emptyZoomBounds = undefined;
      const prevAxisSig = scene ? `${scene.yMetricLabel ?? ''}` : '';
      const nextAxisSig = `${nextScene.yMetricLabel ?? ''}`;
      const axisChanged = Boolean(prevAxisSig && prevAxisSig !== nextAxisSig);
      scene = nextScene;
      if (prevPinnedPoint) {
        prevPinnedPoint = nextScene.points.find(
          (p) => makePointIdentityKey(p) === makePointIdentityKey(prevPinnedPoint!),
        );
      }
      if (lastCommittedPinnedPoint) {
        lastCommittedPinnedPoint = nextScene.points.find(
          (p) => makePointIdentityKey(p) === makePointIdentityKey(lastCommittedPinnedPoint!),
        );
        if (lastCommittedPinnedPoint) {
          lastCommittedAxisSig = nextAxisSig;
        }
      }
      if (axisChanged && !prevPinnedPoint && twoPinActive) {
        twoPinActive = false;
        removeCallout('twopin');
      }
      // Recompute or retire Lock point across metric, precision, legend, filter, scale, zoom, run date
      if (lockedPointSnap) {
        const liveLocked =
          nextScene.points.find((p) => makePointIdentityKey(p) === lockedPointSnap!.key) ??
          nextScene.points.find(
            (p) =>
              shortHardware(p.name || p.hwKey) === lockedPointSnap!.shortHw &&
              (lockedPointSnap!.conc === undefined || p.conc === lockedPointSnap!.conc) &&
              (!lockedPointSnap!.precision ||
                (p.precision || '').toUpperCase() === lockedPointSnap!.precision.toUpperCase()),
          );
        if (liveLocked) {
          lockedPointSnap = snapshotLockedPoint(nextScene, liveLocked);
          layer.dataset.lockedSelection = 'locked';
          if (calloutOrder.includes('lockpin')) {
            pushCallout('lockpin');
          }
        } else {
          lockedPointSnap = undefined;
          layer.dataset.lockedSelection = 'idle';
          removeCallout('lockpin');
          toolbarSignature = '';
        }
      }
      const now = performance.now();
      if (firstSceneReadyAt === 0 && nextScene.points.length >= 2) {
        firstSceneReadyAt = now;
        welcomeHintsOpenUntil = now + INTRO_PARK_MS;
        tieBubbleOpenUntil = now + INTRO_PARK_MS;
        scheduleOverlayParkTimer();
      }
      refreshCachedStockLabelRects(nextScene);
      if (resetKneeReveal || kneeStart === 0) {
        kneeStart = now;
      }
      if (activeActorPose && nextScene.points.length > 0) {
        let nearest: RichPoint | undefined;
        let bestD = Infinity;
        for (const pt of nextScene.points) {
          const d = Math.hypot(pt.x - activeActorPose.x, pt.y - activeActorPose.y);
          if (d < bestD) {
            bestD = d;
            nearest = pt;
          }
        }
        if (bestD > 5 && nearest) {
          const matchedPinned = pinnedPoint
            ? nextScene.points.find((p) => p.id && p.id === pinnedPoint?.id)
            : undefined;
          const fallback = matchedPinned ?? nextScene.knee ?? nearest;
          activeActorPose = {
            ...activeActorPose,
            x: fallback.x,
            y: fallback.y,
          };
        }
      }
      if (
        activePrecision &&
        activePrecision !== 'ALL' &&
        !nextScene.points.some(
          (p) =>
            (p.precision || '').toUpperCase() === activePrecision ||
            shortHardware(p.name || p.hwKey) === activePrecision,
        )
      ) {
        activePrecision = '';
      }
      if (pinnedPoint) {
        syncReviewThreadDom(pinnedPoint);
      }
      if (onionActive) {
        announceOnionState(nextScene, false);
      }
      syncActiveMomentCaption();
      lastRobotReaction = computeRobotReaction(
        nextScene,
        formatCompactNumber,
        pinnedPoint,
        hoveredPoint,
        Boolean(options.getRobotScreenState?.()?.skeptical),
        tieShrugForced,
      );
      rebuildToolbar();
      scheduleRender();
    },
    clearScene() {
      scene = undefined;
      lastKneeDrawn = false;
      lastDrawnStampCount = 0;
      lastActiveCalloutScreenRect = undefined;
      lastProtectedScreenRects = [];
      if (!emptyZoomActive) {
        toolbar.hidden = true;
      }
      overflowStripEl.hidden = true;
      tieBubbleEl.hidden = true;
      t2dBarEl.hidden = true;
      phoneJumpEl.hidden = true;
      phoneToolsJumpBtn.hidden = true;
      reviewThreadEl.hidden = true;
      scheduleRender();
    },
    setEmptyZoom(empty: boolean, bounds?: Rect) {
      emptyZoomActive = empty;
      emptyZoomBounds = empty ? bounds : undefined;
      if (empty) {
        scene = undefined;
        lastKneeDrawn = false;
        lastDrawnStampCount = 0;
        lastActiveCalloutScreenRect = undefined;
        lastProtectedScreenRects = [];
        overflowStripEl.hidden = true;
        tieBubbleEl.hidden = true;
        t2dBarEl.hidden = true;
        phoneJumpEl.hidden = true;
        phoneToolsJumpBtn.hidden = true;
        reviewThreadEl.hidden = true;
      }
      scheduleRender();
    },
    getActiveCalloutRect() {
      return lastActiveCalloutScreenRect;
    },
    getProtectedScreenRects() {
      return lastProtectedScreenRects;
    },
    setHoveredPoint(point?: RichPoint) {
      const prevId = hoveredPoint?.id ?? hoveredPoint?.name;
      const nextId = point?.id ?? point?.name;
      if (prevId === nextId) return;
      hoveredPoint = point;
      if (point) {
        recordLaserHoverSample(point.x, point.y);
      }
      if (scene) {
        lastRobotReaction = computeRobotReaction(
          scene,
          formatCompactNumber,
          pinnedPoint,
          hoveredPoint,
          Boolean(options.getRobotScreenState?.()?.skeptical),
          tieShrugForced,
        );
        syncActiveMomentCaption();
        scheduleRender();
      }
    },
    recordLaserHoverSample,
    dismissWelcomeHints,
    notifySeriesEraseOrRestore,
    getRobotReactionState,
    syncRobotFrame() {
      scheduleRender();
    },
    syncPhoneJumpPosition,
    setPinnedPoint(point?: RichPoint) {
      const prevKey = pinnedPoint ? makePointIdentityKey(pinnedPoint) : '';
      const nextKey = point ? makePointIdentityKey(point) : '';
      const changed =
        prevKey !== nextKey ||
        Boolean(
          point && pinnedPoint && Math.hypot(point.x - pinnedPoint.x, point.y - pinnedPoint.y) >= 4,
        );
      if (point) {
        const curAxisSig = scene ? `${scene.yMetricLabel ?? ''}` : '';
        const committedKey = lastCommittedPinnedPoint
          ? makePointIdentityKey(lastCommittedPinnedPoint)
          : '';
        const isDistinctSequentialPin =
          Boolean(lastCommittedPinnedPoint) &&
          committedKey !== '' &&
          committedKey !== nextKey &&
          lastCommittedAxisSig === curAxisSig;
        if (isDistinctSequentialPin && scene) {
          prevPinnedPoint = lastCommittedPinnedPoint;
          twoPinActive = true;
          twoPinAutoOpened = true;
          pushCallout('twopin');
        }
        lastCommittedPinnedPoint = point;
        lastCommittedAxisSig = curAxisSig;
      }
      pinnedPoint = point;
      if (point && changed && scene) {
        welcomeHintsAuto = false;
        welcomeHintsOpenUntil = welcomeHintsPinned ? welcomeHintsOpenUntil : 0;
        const keepTopMoment =
          onionActive ||
          mermaidPlotActive ||
          wirecodeActive ||
          hoverLaserActive ||
          twoPinActive ||
          outlierCommentActive ||
          worstFineActive;
        if (!keepTopMoment) {
          pushCallout('thread');
        } else if (!calloutOrder.includes('thread')) {
          calloutOrder = ['thread', ...calloutOrder];
        }
        if (
          point !== scene.highest &&
          shortHardware(point.name) !== shortHardware(scene.highest.name)
        ) {
          collabAuditorActive = true;
          if (!calloutOrder.includes('collab3')) {
            calloutOrder = ['collab3', ...calloutOrder];
          }
        }
        const info = summarizeReviewPoint(scene, point);
        activeActorPose = {
          actorIndex: 2,
          x: point.x,
          y: point.y,
          caption: t(`#1 ${info.runName} · ${info.tailEn}`, `#1 ${info.runName} · ${info.tailZh}`),
          until: performance.now() + 9000,
        };
        syncReviewThreadDom(point);
        if (onionActive) {
          announceOnionState(scene, false);
        }
      } else if (!point && !reviewThreadActive) {
        removeCallout('thread');
        syncReviewThreadDom(undefined);
        if (onionActive && scene && changed) {
          announceOnionState(scene, false);
        }
      }
      if (scene) {
        lastRobotReaction = computeRobotReaction(
          scene,
          formatCompactNumber,
          pinnedPoint,
          hoveredPoint,
          Boolean(options.getRobotScreenState?.()?.skeptical),
          tieShrugForced,
        );
      }
      if (changed) {
        syncActiveMomentCaption();
        toolbarSignature = '';
        rebuildToolbar();
        scheduleRender();
      } else if (point) {
        scheduleRender();
      }
    },
    snapshotGhost(label: string, autoShow = true) {
      if (!scene || scene.points.length < 2) return;
      ghostSnapshot = captureNormalizedFrontier(scene, label);
      if (autoShow) {
        ghostUntil = performance.now() + 7000;
      }
      toolbarSignature = '';
      rebuildToolbar();
      scheduleRender();
    },
    snapshotOnionSheet(_label: string) {
      if (onionActive && scene) {
        scheduleRender();
      }
    },
    triggerGroupSelection,
    triggerLaserDuel,
    triggerReviewThread,
    triggerOnionSkin,
    triggerSnapGuides,
    triggerLibraryAudit,
    cycleSloppiness,
    triggerWelcomeHints,
    triggerTextToDiagram,
    triggerEraserSweep,
    triggerThirdCollaborator,
    triggerSystemDesign,
    toggleLockSelection,
    toggleTieShrug,
    triggerMermaidPlot,
    triggerWireframeCode,
    triggerHoverLaser,
    triggerTwoPinDelta,
    triggerOutlierComment,
    triggerWorstFineDoodle,
    triggerSloppyPreset,
    triggerStrokePicker,
    triggerCanvasSwatch,
    triggerEmbedScene,
    triggerLiveRoom,
    triggerObsidianLib,
    triggerBoxesArrows,
    syncActiveMomentCaption,
    shiftViewportScroll(dx: number, dy: number, sharedSeen?: WeakSet<object>) {
      if (!scene || (dx === 0 && dy === 0)) return;
      const seen = sharedSeen ?? new WeakSet<object>();
      const shiftPt = (pt: { x: number; y: number } | undefined) => {
        if (!pt || seen.has(pt)) return;
        seen.add(pt);
        pt.x += dx;
        pt.y += dy;
      };
      const shiftRect = (r: Rect | undefined) => {
        if (!r || seen.has(r)) return;
        seen.add(r);
        r.left += dx;
        r.right += dx;
        r.top += dy;
        r.bottom += dy;
      };
      scene.left += dx;
      scene.top += dy;
      for (const p of scene.points) shiftPt(p);
      for (const p of scene.frontier) shiftPt(p);
      shiftPt(scene.knee);
      shiftPt(scene.highest);
      shiftPt(scene.widest);
      shiftPt(scene.newest);
      shiftPt(pinnedPoint);
      shiftPt(hoveredPoint);
      shiftPt(prevPinnedPoint);
      shiftPt(reviewThreadPoint);
      shiftPt(activeActorPose);
      for (const obs of scene.obstacles) shiftRect(obs);
      shiftRect(lastActiveCalloutScreenRect);
      for (const pr of lastProtectedScreenRects) shiftRect(pr);
      for (const ls of laserHoverTrail) shiftPt(ls);
    },
    getActiveActorPose(now = performance.now()) {
      if (!activeActorPose || now > activeActorPose.until) return undefined;
      return activeActorPose;
    },
    triggerRestingPulse,
    maybeHoverCrossover,
    syncLocale() {
      if (pinnedPoint || reviewThreadActive) {
        syncReviewThreadDom(pinnedPoint ?? reviewThreadPoint ?? scene?.knee);
      }
      syncActiveMomentCaption();
      syncPhoneJumpLabels();
      t2dChipsSignature = '';
      lastOverflowStripSig = '';
      lastTieBubbleSig = '';
      syncT2dBarDom();
      toolbarSignature = '';
      rebuildToolbar();
      scheduleRender();
    },
    destroy() {
      activeRoughScale = 1;
      sloppyPresetActive = false;
      strokePickerActive = false;
      syncSvgSeriesModifiers();
      cancelAnimationFrame(raf);
      window.clearTimeout(deferredPressRenderTimer);
      window.clearTimeout(overlayParkTimer);
      window.clearTimeout(overlayParkStepTimer);
      while (propHoldTimers.length > 0) {
        window.clearTimeout(propHoldTimers.pop());
      }
      unsubOnionStock();
      document.removeEventListener('visibilitychange', onVisibility);
      window.removeEventListener('pointerdown', onChartPointerDownYield, true);
      window.removeEventListener('touchstart', onChartPointerDownYield, true);
      window.removeEventListener('click', onChartPointerDownYield, true);
      window.removeEventListener('keydown', onChartPointerDownYield, true);
      window.removeEventListener('click', onProtectPinClick, true);
      window.removeEventListener('click', onPassiveExportButtonClick, false);
      window.removeEventListener('keydown', onKeyDown);
      paletteObserver.disconnect();
      propLayer.remove();
      tieBubbleEl.remove();
      overflowStripEl.remove();
      canvas.remove();
      toolbar.remove();
      t2dBarEl.remove();
      phoneJumpEl.remove();
      reviewThreadEl.remove();
    },
  };
}
