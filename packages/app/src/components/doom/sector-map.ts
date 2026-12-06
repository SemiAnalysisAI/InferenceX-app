import { formatHoverValue } from '@/components/inference/utils/tooltipUtils';
import { plotBounds } from '@/lib/d3-chart/plot-bounds';
import { axisLabelUnit } from '@/lib/d3-chart/tooltip-shell';
import type { CanvasPointLayerElement } from '@/lib/d3-chart/layers/canvas-points';
import {
  computeVisibleParetoRuns,
  isRunDrawnAndActive,
  normalizeHwSeriesId,
  rankVisibleRuns,
} from './visible-runs';

export interface XY {
  x: number;
  y: number;
}
export type AmmoKind = 'bull' | 'shel' | 'rkt' | 'cell';
export type SectorDot = XY & {
  key: string;
  hw: string;
  hwLabel: string;
  displayName: string;
  shortName: string;
  precision: string;
  ammo: AmmoKind;
  yVal: number;
  xVal: number;
  rate: number;
  outputRate: number;
  totalRate: number;
  cost: number;
  costOutput: number;
  costTotal: number;
  totalTokPerDollar: number;
  joulesOut: number;
  joulesMeasured: number;
  joulesModeled: number;
  joulesIsMeasured: boolean;
  tpPerMw: number;
  conc: number;
  tp: number;
  physicalChips: number;
  disagg: boolean;
  preGpu: number;
  decGpu: number;
  preTp: number;
  decTp: number;
  medInt: number;
  p90Int: number;
  p99Int: number;
  medTtft: number;
  p90Ttft: number;
  p99Ttft: number;
  medE2e: number;
  p90E2e: number;
  p99E2e: number;
  actualDate?: string;
  opacity?: number;
  interactive?: boolean;
};
export type Box = XY & { w: number; h: number; crowded?: boolean };
export const dist = (a: XY, b: XY) => Math.hypot(a.x - b.x, a.y - b.y);
export const clamp = (n: number, a: number, b: number) => Math.max(a, Math.min(b, n));
export const hits = (a: Box, b: Box) =>
  a.x < b.x + b.w && b.x < a.x + a.w && a.y < b.y + b.h && b.y < a.y + a.h;
export const graphs = 'svg[data-testid="d3-chart-svg"],svg[data-testid="waterfall-chart-svg"]';

const measure = (value: unknown) => {
  if (value && typeof value === 'object' && 'y' in value) return Number(value.y) || 0;
  return Number(value) || 0;
};

export const classifyAmmo = (prec: string): AmmoKind => {
  if (/fp4/i.test(prec)) return 'cell';
  if (/fp8/i.test(prec)) return 'rkt';
  if (/bf16|fp16|fp32/i.test(prec)) return 'shel';
  return 'bull';
};

export function activeAmmoBuckets(scope: ParentNode = document): Set<AmmoKind> | null {
  const pm =
    scope.querySelector('[data-testid="precision-multiselect"]') ??
    document.querySelector('[data-testid="precision-multiselect"]');
  let txt = (pm?.textContent || '').trim();
  if (!txt && typeof window !== 'undefined') {
    const sp = new URLSearchParams(window.location.search);
    txt = (sp.get('i_prec') || sp.get('g_prec') || sp.get('prec') || '').trim();
  }
  if (!txt || /^(?:all|全部)$/i.test(txt)) return null;
  const active = new Set<AmmoKind>();
  if (/fp4/i.test(txt)) active.add('cell');
  if (/fp8/i.test(txt)) active.add('rkt');
  if (/bf16|fp16|fp32/i.test(txt)) active.add('shel');
  if (/int4|int8|nf4|w4/i.test(txt)) active.add('bull');
  return active.size > 0 ? active : null;
}

export function sectorMap(svg: SVGSVGElement) {
  const rect = svg.getBoundingClientRect(),
    hostRect = svg.parentElement?.getBoundingClientRect() ?? rect,
    p = plotBounds(svg);
  if (rect.width < 95 || rect.height < 100) return null;
  const area = {
    x: p ? p.left - rect.x : Math.min(54, rect.width * 0.12),
    y: p ? p.top - rect.y : 10,
    w: p ? p.right - p.left : rect.width * 0.82,
    h: p ? p.bottom - p.top : rect.height - 54,
  };
  const xAxisDomain = svg.querySelector<SVGGraphicsElement>('.x-axis path.domain');
  const rawAxisY = xAxisDomain ? xAxisDomain.getBoundingClientRect().top - rect.y : area.y + area.h;
  const axisY =
    Number.isFinite(rawAxisY) && rawAxisY > area.y + 40 && rawAxisY <= rect.height
      ? rawAxisY
      : area.y + area.h;

  // Stock zoom domain inclusion rule: dot center falls within the chart's clip-rect plotBounds(svg).
  const inside = (q: XY) =>
    q.x >= area.x - 0.05 &&
    q.x <= area.x + area.w + 0.05 &&
    q.y >= area.y - 0.05 &&
    q.y <= area.y + area.h + 0.05;

  const insideFallback = (q: XY) =>
    q.x >= area.x - 2 &&
    q.x <= area.x + area.w + 2 &&
    q.y >= area.y - 2 &&
    q.y <= Math.max(area.y + area.h, axisY) + 2;

  let snap: ReturnType<NonNullable<CanvasPointLayerElement['scatterPoints']>>;
  try {
    snap =
      svg.querySelector<CanvasPointLayerElement>('.canvas-point-layer')?.scatterPoints?.() ?? [];
  } catch {
    snap = [];
  }
  const hasPointLayer = Boolean(svg.querySelector('.canvas-point-layer'));

  const ammoVisible: Record<AmmoKind, number> = { bull: 0, shel: 0, rkt: 0, cell: 0 };
  const ammoTotal: Record<AmmoKind, number> = { bull: 0, shel: 0, rkt: 0, cell: 0 };
  const hiddenDots: SectorDot[] = [];

  const legendScope = svg.closest('[data-slot="card"],figure,main') ?? document;
  const legendNames = new Map<string, string>();
  const legendState = new Map<string, boolean>();
  for (const lbl of legendScope.querySelectorAll<HTMLLabelElement>(
    '[data-testid="chart-legend"] label[for^="checkbox-"]',
  )) {
    const rawFor = lbl.getAttribute('for') || '';
    const id = rawFor.replace(/^checkbox-/, '');
    const text = (lbl.textContent || '')
      .replaceAll(/[¹²³⁴⁵⁶⁷⁸⁹⁰]+/g, '')
      .replaceAll(/\s+/g, ' ')
      .trim();
    if (id && text) legendNames.set(id, text);
    if (id && rawFor) {
      const box = legendScope.querySelector<HTMLElement>(`#${CSS.escape(rawFor)}`);
      if (box) {
        const checked =
          box instanceof HTMLInputElement
            ? box.checked
            : box.getAttribute('aria-checked') !== 'false' && box.dataset.state !== 'unchecked';
        legendState.set(normalizeHwSeriesId(id), checked);
      }
    }
  }
  const resolveDisplayNames = (hw: string, fallbackLabel: string) => {
    const fallback =
      (fallbackLabel || hw || 'GPU')
        .replace(/_.*$/, '')
        .replaceAll('-', ' ')
        .replaceAll(/\s+/g, ' ')
        .trim()
        .toUpperCase() || 'GPU';
    const full = legendNames.get(hw) || fallback;
    const short = full.replace(/\s*\([^)]*\)\s*$/, '').trim() || fallback;
    return { displayName: full, shortName: short };
  };

  const parseDot = (q: (typeof snap)[number], idx: number): SectorDot => {
    const d = (q?.datum ?? {}) as Record<string, unknown>;
    const precision = String(d.precision || q.attrs['precision'] || '').toLowerCase();
    const ammo = classifyAmmo(precision);
    const hw = q.attrs['hw-key'] || String(d.hwKey || d.hw || '');
    const hwLabel = String(d.hw || hw)
      .replaceAll('_', ' ')
      .trim();
    const { displayName, shortName } = resolveDisplayNames(
      hw,
      String(d.hw_label || d.label || hwLabel),
    );
    const conc = measure(d.conc);
    const tp = measure(d.tp);
    const preGpu = measure(d.num_prefill_gpu);
    const decGpu = measure(d.num_decode_gpu);
    const preTp = measure(d.prefill_tp);
    const decTp = measure(d.decode_tp);
    const disagg = Boolean(d.disagg) && (preGpu > 0 || decGpu > 0 || preTp > 0 || decTp > 0);
    const yVal = measure(d.y);
    const xVal = measure(d.x);
    const outputRate = measure(d.outputTputPerGpu ?? d.output_tput_per_gpu);
    const totalRate = measure(d.tpPerGpu ?? d.tput_per_gpu);
    const rate = outputRate || totalRate || yVal;
    const joulesMeasured = measure(
      d.joules_per_output_token ?? d.measuredJPerOutputToken ?? d.decode_joules_per_output_token,
    );
    const joulesModeled = measure(
      d.jOutput ??
        d.utilityModeledJPerOutputToken ??
        d.itModeledJPerOutputToken ??
        d.joules_output ??
        d.energy_per_token,
    );
    const joulesIsMeasured = joulesMeasured > 0;
    const joulesOut = joulesMeasured || joulesModeled;
    const tpPerMw = measure(d.tpPerMw ?? d.tput_per_mw ?? d.output_tput_per_mw);
    const costOutput = measure(
      d.costhOutput ??
        d.costrOutput ??
        d.cost_per_mtok ??
        d.costPerMtok ??
        d.cost_output ??
        d.cost_per_million_tokens,
    );
    const costTotal = measure(d.costh ?? d.costr ?? d.costUser);
    const totalTokPerDollar = measure(
      d.tokensPerDollarH ?? d.tokensPerDollarR ?? d.tokensPerDollarUser,
    );
    return {
      key: `${hw}|${precision}|${conc}|${tp}|${preGpu}:${decGpu}|${Math.round((yVal || rate) * 10)}|${idx}`,
      x: q.clientX - rect.x,
      y: q.clientY - rect.y,
      hw,
      hwLabel,
      displayName,
      shortName,
      precision,
      ammo,
      yVal: yVal || rate,
      xVal: xVal || conc,
      rate,
      outputRate,
      totalRate,
      cost: costOutput || costTotal,
      costOutput,
      costTotal,
      totalTokPerDollar,
      joulesOut,
      joulesMeasured,
      joulesModeled,
      joulesIsMeasured,
      tpPerMw,
      conc,
      tp,
      physicalChips: measure(d.physicalChips) || preGpu + decGpu || tp || 0,
      disagg,
      preGpu,
      decGpu,
      preTp,
      decTp,
      medInt: measure(d.median_intvty),
      p90Int: measure(d.p90_intvty),
      p99Int: measure(d.p99_intvty),
      medTtft: measure(d.median_ttft),
      p90Ttft: measure(d.p90_ttft),
      p99Ttft: measure(d.p99_ttft),
      medE2e: measure(d.median_e2el),
      p90E2e: measure(d.p90_e2el),
      p99E2e: measure(d.p99_e2el),
      actualDate: String(d.actualDate || d.date || '').trim(),
      opacity: q.opacity,
      interactive: Boolean(q.interactive),
    };
  };

  const activePrecs = activeAmmoBuckets(legendScope);
  const dots: SectorDot[] = [];
  snap.forEach((q, idx) => {
    if (
      q.attrs['class']?.includes('unofficial') ||
      (q.datum as Record<string, unknown> | undefined)?.unofficial_run
    ) {
      return;
    }
    const dot = parseDot(q, idx);
    if (!inside(dot)) return;
    const isVis = isRunDrawnAndActive(dot, { legendState, activeAmmo: activePrecs });
    if (!isVis && activePrecs && !activePrecs.has(dot.ammo)) return;
    ammoTotal[dot.ammo]++;
    if (isVis) {
      dots.push(dot);
      ammoVisible[dot.ammo]++;
    } else {
      hiddenDots.push(dot);
    }
  });

  if (dots.length === 0)
    [
      ...svg.querySelectorAll<SVGGraphicsElement>(
        '.dot-group,.unofficial-overlay-pt,.bar,.bars rect,.bar-group rect,.data-point,circle.visible-shape,[data-testid="waterfall-step"] rect:nth-last-of-type(1)',
      ),
    ].forEach((e, idx) => {
      const r = e.getBoundingClientRect(),
        precision = (e.dataset.precision || '').toLowerCase(),
        ammo = classifyAmmo(precision),
        hw = e.dataset.hwKey || '',
        names = resolveDisplayNames(hw, hw),
        q: SectorDot = {
          key: `dom|${hw}|${idx}`,
          x: r.x + r.width / 2 - rect.x,
          y: r.y + (e.tagName === 'rect' ? 0 : r.height / 2) - rect.y,
          hw,
          hwLabel: hw,
          displayName: names.displayName,
          shortName: names.shortName,
          precision,
          ammo,
          yVal: 0,
          xVal: 0,
          rate: 0,
          outputRate: 0,
          totalRate: 0,
          cost: 0,
          costOutput: 0,
          costTotal: 0,
          totalTokPerDollar: 0,
          joulesOut: 0,
          joulesMeasured: 0,
          joulesModeled: 0,
          joulesIsMeasured: false,
          tpPerMw: 0,
          conc: 0,
          tp: 0,
          physicalChips: 0,
          disagg: false,
          preGpu: 0,
          decGpu: 0,
          preTp: 0,
          decTp: 0,
          medInt: 0,
          p90Int: 0,
          p99Int: 0,
          medTtft: 0,
          p90Ttft: 0,
          p99Ttft: 0,
          medE2e: 0,
          p90E2e: 0,
          p99E2e: 0,
        };
      if (r.width && insideFallback(q)) {
        dots.push(q);
        ammoVisible[ammo]++;
        ammoTotal[ammo]++;
      }
    });

  const isPathVisible = (line: SVGPathElement): boolean => {
    const cs = getComputedStyle(line);
    if (
      cs.display === 'none' ||
      cs.visibility === 'hidden' ||
      cs.stroke === 'none' ||
      Number(cs.opacity) < 0.15
    ) {
      return false;
    }
    let anc: Element | null = line.parentElement;
    while (anc && anc !== svg) {
      const acs = getComputedStyle(anc);
      if (acs.display === 'none' || acs.visibility === 'hidden' || Number(acs.opacity) < 0.15) {
        return false;
      }
      anc = anc.parentElement;
    }
    return true;
  };

  const paths = [
    ...svg.querySelectorAll<SVGPathElement>(
      'path.roofline-path,path.line-path,path.trend-line,path[data-series]',
    ),
  ].flatMap((line) => {
    const dAttr = (line.getAttribute('d') || '').trim();
    if (!dAttr || !/[MLHVCSQTA]/i.test(dAttr) || !isPathVisible(line)) return [];
    let len: number;
    try {
      len = line.getTotalLength();
    } catch {
      return [];
    }
    const m = line.getScreenCTM();
    if (!m || !Number.isFinite(len) || len < 8) return [];
    const pts: XY[] = [];
    const steps = 16;
    for (let i = 0; i <= steps; i++) {
      try {
        const v = line.getPointAtLength((len * i) / steps).matrixTransform(m),
          q = { x: v.x - rect.x, y: v.y - rect.y };
        if (inside(q)) pts.push(q);
      } catch {
        break;
      }
    }
    return pts.length > 1 ? [{ hw: line.dataset.hwKey || '', pts }] : [];
  });

  const boxOf = (e: Element, pad = 3): Box | null => {
    const cs = getComputedStyle(e);
    if (cs.display === 'none' || cs.visibility === 'hidden' || Number(cs.opacity) < 0.05)
      return null;
    const r = e.getBoundingClientRect();
    if (r.width < 2 || r.height < 2) return null;
    return {
      x: r.x - rect.x - pad,
      y: r.y - rect.y - pad,
      w: r.width + pad * 2,
      h: r.height + pad * 2,
    };
  };

  const hiddenLayerCache = new WeakMap<Element, boolean>();
  const isSvgAncestryHidden = (el: Element | null): boolean => {
    if (!el || el === svg) return false;
    const cached = hiddenLayerCache.get(el);
    if (cached !== undefined) return cached;
    const disp = el.getAttribute('display');
    const vis = el.getAttribute('visibility');
    const op = el.getAttribute('opacity');
    const inlineStyle = (el as HTMLElement).style;
    const selfHidden =
      disp === 'none' ||
      vis === 'hidden' ||
      (op !== null && Number(op) < 0.05) ||
      inlineStyle?.display === 'none' ||
      inlineStyle?.visibility === 'hidden' ||
      (inlineStyle?.opacity !== '' &&
        inlineStyle?.opacity !== undefined &&
        Number(inlineStyle.opacity) < 0.05);
    const res = selfHidden || isSvgAncestryHidden(el.parentElement);
    hiddenLayerCache.set(el, res);
    return res;
  };

  const fastSvgBoxOf = (e: Element, pad = 3): Box | null => {
    if (isSvgAncestryHidden(e)) return null;
    const r = e.getBoundingClientRect();
    if (r.width < 2 || r.height < 2) return null;
    return {
      x: r.x - rect.x - pad,
      y: r.y - rect.y - pad,
      w: r.width + pad * 2,
      h: r.height + pad * 2,
    };
  };

  // Line labels, point labels, bar value texts, bars, annotations, pinned details panels, and tooltips are all real chart marks.
  // Query individual leaf label rects/texts rather than outer layer <g> wrappers (which span the full plot).
  const labels: Box[] = [];
  const measuredLeafNodes = new WeakSet<Element>();
  for (const e of svg.querySelectorAll(
    '.ll-bg,.ll-text,.pl-bg,.pl-text,.gradient-label rect,.gradient-label text,.point-label-layer text',
  )) {
    measuredLeafNodes.add(e);
    const b = fastSvgBoxOf(e, 2);
    if (b) labels.push(b);
  }

  const svgTexts: Box[] = [];
  for (const e of svg.querySelectorAll('text,foreignObject')) {
    if (measuredLeafNodes.has(e)) continue;
    if (!e.textContent?.trim()) continue;
    const b = fastSvgBoxOf(e, 4);
    if (b) svgTexts.push(b);
  }

  const bars: Box[] = [];
  for (const e of svg.querySelectorAll(
    'rect.bar,.bars rect,.bar-group rect,[data-testid="waterfall-step"] rect',
  )) {
    const b = fastSvgBoxOf(e, 6);
    if (b) bars.push(b);
  }

  const annotations: Box[] = [];
  for (const e of svg.querySelectorAll(
    '.known-issue-annotation rect,.known-issue-annotation text,.known-issue-dismiss',
  )) {
    const b = fastSvgBoxOf(e, 4);
    if (b) annotations.push(b);
  }

  const blocked: Box[] = [...labels, ...svgTexts, ...bars, ...annotations];
  const plotHost = svg.parentElement;
  for (const e of plotHost?.querySelectorAll('button,[role="button"],[role="toolbar"]') ?? []) {
    if (e.contains(svg)) continue;
    const b = boxOf(e, 6);
    if (b && b.x < hostRect.width && b.x + b.w > 0 && b.y < rect.height + 20 && b.y + b.h > 0)
      blocked.push(b);
  }
  const cardScope = svg.closest('figure,[data-slot="card"]') ?? plotHost;
  for (const e of cardScope?.querySelectorAll(
    'aside,[data-testid="point-details-panel"],[data-slot="point-details-panel"],[data-chart-tooltip],[data-sheet="true"],[data-testid*="pinned"],[data-testid*="tooltip"],[data-testid*="accuracy"]',
  ) ?? []) {
    if (e.contains(svg)) continue;
    const b = boxOf(e, 6);
    if (b && b.x < hostRect.width && b.x + b.w > 0 && b.y < rect.height + 20 && b.y + b.h > 0)
      blocked.push(b);
  }
  for (const e of document.querySelectorAll(
    '[data-testid="point-details-panel"],[data-slot="point-details-panel"],[data-chart-tooltip],[data-sheet="true"],[data-radix-popper-content-wrapper]',
  )) {
    const b = boxOf(e, 6);
    if (b && b.x < hostRect.width && b.x + b.w > 0 && b.y < rect.height + 20 && b.y + b.h > 0)
      blocked.push(b);
  }

  // Obstacles strictly above the x-axis line (excludes x-axis tick numbers underneath axisY).
  const aboveAxisBlocked = blocked.filter((b) => b.y + b.h * 0.5 < axisY - 1);

  const byHeight = [...dots].sort((a, b) => a.y - b.y);
  const fallbackDot: SectorDot = {
    key: 'empty',
    x: area.x + area.w * 0.5,
    y: Math.max(area.y + 24, axisY - 18),
    hw: '',
    hwLabel: '',
    displayName: 'GPU',
    shortName: 'GPU',
    precision: '',
    ammo: 'rkt',
    yVal: 0,
    xVal: 0,
    rate: 0,
    outputRate: 0,
    totalRate: 0,
    cost: 0,
    costOutput: 0,
    costTotal: 0,
    totalTokPerDollar: 0,
    joulesOut: 0,
    joulesMeasured: 0,
    joulesModeled: 0,
    joulesIsMeasured: false,
    tpPerMw: 0,
    conc: 0,
    tp: 0,
    physicalChips: 0,
    disagg: false,
    preGpu: 0,
    decGpu: 0,
    preTp: 0,
    decTp: 0,
    medInt: 0,
    p90Int: 0,
    p99Int: 0,
    medTtft: 0,
    p90Ttft: 0,
    p99Ttft: 0,
    medE2e: 0,
    p90E2e: 0,
    p99E2e: 0,
  };
  const yAxisTitle = (
    svg.querySelector('.y-axis-label')?.textContent ||
    [...svg.querySelectorAll('.axis-label, text')]
      .slice(0, 6)
      .map((e) => e.textContent)
      .join(' ')
  )
    .replaceAll(/\s+/g, ' ')
    .trim();
  const xAxisTitle = (
    svg.querySelector('.x-axis-label')?.textContent ||
    [...svg.querySelectorAll('.axis-label, text')]
      .slice(0, 12)
      .map((e) => e.textContent)
      .join(' ')
  )
    .replaceAll(/\s+/g, ' ')
    .trim();
  const costMetric = /cost|price|\$\/|成本|价格/i.test(yAxisTitle);
  const latencyX =
    /ttft|latency|e2e|tpot|itl|延迟|耗时/i.test(xAxisTitle) &&
    !/interactivity|交互/i.test(xAxisTitle);

  const rankedDots = rankVisibleRuns(dots, costMetric);
  const bestDot: SectorDot = rankedDots[0] || byHeight[0] || fallbackDot;
  const worstDot: SectorDot = rankedDots.at(-1) || byHeight.at(-1) || bestDot;
  const peak: SectorDot = bestDot;
  const tail: SectorDot = worstDot;

  // Build empirical Pareto frontier across visible dots in data space (handling both throughput and cost Y-axes).
  const paretoSelection = computeVisibleParetoRuns(dots, {
    costMetric,
    latencyX,
    filter: { legendState, activeAmmo: activePrecs },
  });
  const frontier: SectorDot[] = paretoSelection?.frontierDots ?? [];
  const frontierKeySet = new Set(frontier.map((d) => d.key));
  const orderedForDominated = [...dots].sort(
    (a, b) => (latencyX ? a.x - b.x : b.x - a.x) || a.y - b.y,
  );
  const dominated: SectorDot[] = orderedForDominated.filter((d) => !frontierKeySet.has(d.key));

  let knee: SectorDot = frontier[Math.floor(frontier.length / 2)] || byHeight[0] || peak;
  if (frontier.length >= 3) {
    const first = frontier[0],
      last = frontier.at(-1)!,
      dx = last.x - first.x,
      dy = last.y - first.y,
      span = Math.hypot(dx, dy) || 1;
    let bestBend = -Infinity;
    for (let i = 1; i < frontier.length - 1; i++) {
      const f = frontier[i];
      const chordY = first.y + (dx ? ((f.x - first.x) / dx) * dy : 0);
      const lift = (chordY - f.y) / span;
      if (lift > bestBend) {
        bestBend = lift;
        knee = f;
      }
    }
  }

  const seenHw = new Set<string>(knee.hw ? [knee.hw] : []);
  const runners: SectorDot[] = [];
  for (const d of byHeight) {
    if (d.hw && seenHw.has(d.hw)) continue;
    if (dist(d, knee) < 24) continue;
    if (d.hw) seenHw.add(d.hw);
    runners.push(d);
    if (runners.length >= 3) break;
  }

  const costs = costMetric
    ? [...dots].sort((a, b) => (a.cost && b.cost ? a.cost - b.cost : b.y - a.y))
    : dots.filter((d) => d.cost > 0).sort((a, b) => a.cost - b.cost);

  return {
    area,
    axisY,
    hasPointLayer,
    dots,
    hiddenDots,
    legendState,
    frontier,
    dominated,
    knee,
    runners,
    ammoVisible,
    ammoTotal,
    paths,
    labels,
    bars,
    annotations,
    blocked,
    aboveAxisBlocked,
    peak,
    tail,
    bestDot,
    worstDot,
    byHeight,
    costs,
    latencyX,
    costMetric,
    yAxisTitle,
    xAxisTitle,
    w: Math.max(rect.width, hostRect.width),
    h: rect.height,
  };
}
export type SectorMap = NonNullable<ReturnType<typeof sectorMap>>;

export function formatYNumber(val: number, costMetric = false): string {
  if (!Number.isFinite(val) || val <= 0) return '0';
  const formatted = formatHoverValue(val);
  return costMetric ? `$${formatted}` : formatted;
}

export function yMetricUnit(
  map: Pick<SectorMap, 'yAxisTitle' | 'costMetric'>,
  _zh = false,
): string {
  const raw = (map.yAxisTitle || '').trim();
  const unit = raw ? axisLabelUnit(raw) : '';
  if (!unit || unit === raw) {
    return map.costMetric ? '' : ' tok/s/chip';
  }
  if (map.costMetric && unit === '$') return '';
  return ` ${unit}`;
}

export function xMetricUnit(map: Pick<SectorMap, 'xAxisTitle'>): string {
  const raw = (map.xAxisTitle || '').trim();
  const unit = raw ? axisLabelUnit(raw) : '';
  if (unit && unit !== raw) return unit;
  if (/concurrency|并发/i.test(raw)) return 'conc';
  return 'unit';
}

export function formatYMetric(
  val: number,
  map: Pick<SectorMap, 'yAxisTitle' | 'costMetric'>,
  zh = false,
): string {
  return `${formatYNumber(val, map.costMetric)}${yMetricUnit(map, zh)}`;
}

export function formatXMetric(val: number, map: Pick<SectorMap, 'xAxisTitle'>, zh = false): string {
  if (!Number.isFinite(val) || val <= 0) return '0';
  const unit = xMetricUnit(map);
  const formatted = formatHoverValue(val);
  if (unit === 'conc') {
    const intVal = Math.round(val).toLocaleString('en-US');
    return zh ? `并发 ${intVal}` : `conc ${intVal}`;
  }
  return unit && unit !== 'unit' ? `${formatted} ${unit}` : formatted;
}

const clearOfMarks = (
  b: Box,
  occupied: Box[],
  obstacles: Box[],
  dots: SectorDot[],
  dotPad: number,
) =>
  !occupied.some((o) => hits(b, o)) &&
  !obstacles.some((o) => hits(b, o)) &&
  !dots.some(
    (q) =>
      q.x >= b.x - dotPad &&
      q.x <= b.x + b.w + dotPad &&
      q.y >= b.y - dotPad &&
      q.y <= b.y + b.h + dotPad,
  );

// Search for the nearest clear patch beside the chosen mark, strictly inside the plot clip and never resting over a marker, label, or bar value.
export function seat(map: SectorMap, target: XY, w: number, h: number, occupied: Box[]): Box {
  const a = map.area,
    origin = { x: target.x - w / 2, y: target.y - h - 6 },
    minX = Math.max(2, Math.round(a.x + 2)),
    maxX = Math.max(minX, Math.round(a.x + a.w - w - 2)),
    maxY = Math.max(Math.round(a.y + 2), Math.round(map.axisY - h - 1));

  const searchSortedGrid = (startY: number, obstacles: Box[], dotPad: number): Box | undefined => {
    const ys: number[] = [];
    for (let y = startY; y <= maxY; y += 4) ys.push(y);
    ys.sort((u, v) => Math.abs(u - origin.y) - Math.abs(v - origin.y) || u - v);
    const xs: number[] = [];
    for (let x = minX; x <= maxX; x += 4) xs.push(x);
    xs.sort((u, v) => Math.abs(u - origin.x) - Math.abs(v - origin.x) || u - v);

    let best: Box | undefined;
    let bestPrice = Infinity;
    for (const y of ys) {
      const dy2 = (y - origin.y) ** 2;
      if (dy2 > bestPrice) break;
      for (const x of xs) {
        const distance = (x - origin.x) ** 2 + dy2;
        if (distance > bestPrice) break;
        if (distance === bestPrice && best && (y > best.y || (y === best.y && x >= best.x))) {
          continue;
        }
        const b = { x, y, w, h };
        if (!clearOfMarks(b, occupied, obstacles, map.dots, dotPad)) continue;
        best = b;
        bestPrice = distance;
      }
    }
    return best;
  };

  // Tier 1: inside plot area, strict clearance around every marker, text, label, bar, and control.
  const minPlotY = Math.max(4, Math.round(a.y + (map.bars.length > 0 ? 18 : 2)));
  const tier1 = searchSortedGrid(minPlotY, map.blocked, 6);
  if (tier1) return tier1;

  // Tier 2: tighter marker clearance while remaining strictly inside the plot clip.
  const minRelaxY = Math.max(4, Math.round(a.y + 2));
  const tier2 = searchSortedGrid(minRelaxY, map.aboveAxisBlocked, 3);
  if (tier2) return tier2;

  // Tier 3: no clear w×h patch exists without touching data/text — mark crowded inside plot clip so caller yields cleanly.
  return {
    x: clamp(origin.x, minX, maxX),
    y: clamp(origin.y, minRelaxY, maxY),
    w,
    h,
    crowded: true,
  };
}

// Plant Pinky's feet directly on the x-axis domain line (0–1 px gap at both 1440 and 390) without touching markers or labels.
export function seatAxis(
  map: SectorMap,
  targetX: number,
  w: number,
  h: number,
  occupied: Box[],
): Box {
  const a = map.area,
    y = Math.max(Math.round(a.y + 2), Math.round(map.axisY - h)),
    plotMinX = Math.max(2, Math.round(a.x + 2)),
    plotMaxX = Math.max(plotMinX, Math.round(a.x + a.w - w - 2)),
    originX = clamp(targetX - w / 2, plotMinX, plotMaxX);

  for (const [minX, maxX, dotPad, obs] of [
    [plotMinX, plotMaxX, 5, map.aboveAxisBlocked],
    [plotMinX, plotMaxX, 2, map.aboveAxisBlocked],
    [plotMinX, plotMaxX, 2, map.bars],
  ] as const) {
    let best: Box | undefined,
      bestDist = Infinity;
    for (let x = minX; x <= maxX; x += 2) {
      const d = Math.abs(x - originX);
      if (d >= bestDist) continue;
      const b = { x, y, w, h };
      if (!clearOfMarks(b, occupied, obs, map.dots, dotPad)) continue;
      best = b;
      bestDist = d;
    }
    if (best) return best;
  }

  // Keep Pinky anchored on axisY unless solid bars span the entire x-axis.
  if (map.bars.length === 0) {
    return { x: originX, y, w, h };
  }
  return seat(map, { x: targetX, y }, w, h, occupied);
}
