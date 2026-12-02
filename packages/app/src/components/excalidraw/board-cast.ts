import type { CanvasPointLayerElement } from '@/lib/d3-chart/layers/canvas-points';
import { plotBounds } from '@/lib/d3-chart/plot-bounds';
import type { BoardAudio, Cue } from './board-audio';
import {
  createBoardSetPieces,
  formatCompactNumber,
  isZhLocale,
  shortHardware,
  type Rect,
  type RichPoint,
  type SetPieceController,
} from './board-canvas-setpieces';
import { publishOnionChartContext } from './excalidraw-onion-store';

const chartSelector = [
  'svg[data-testid="d3-chart-svg"]',
  'svg[data-testid="trend-chart-svg"]',
  'svg[data-testid="calculator-bar-chart"]',
  'svg[data-testid="profit-estimator-chart"]',
  'svg[data-testid="first-token-chart"]',
  'svg[data-testid="cache-reuse-chart"]',
  'svg[data-testid="calculator-lifecycle-chart-svg"]',
  'figure[id^="ubenchx-"] svg',
  'svg[data-testid="waterfall-chart-svg"]',
].join(',');
const primaryCanvasChartSelector =
  'svg[data-testid="d3-chart-svg"], svg[data-testid="trend-chart-svg"]';
const art = '/decorative/excalidraw/';
const names = ['stick-figure', 'mood-robot', 'arch_reviewer', 'gpu_planner'] as const;
const files = ['stick-shrug', 'mood-robot', 'tool-select', 'tool-select'];
const inks = ['#7c4bb0', '#007d83', '#a4417b', '#2b65b1'];
const collabFlags = ['', '', 'Arch_Reviewer', 'GPU_Planner'] as const;
const ns = 'http://www.w3.org/2000/svg';
let showedEntrance = false;

type Bounds = NonNullable<ReturnType<typeof plotBounds>>;

interface Stage {
  svg: SVGSVGElement;
  host: HTMLElement;
  layer: HTMLElement;
  ink: SVGSVGElement;
  cast: HTMLElement[];
  castImgs: (HTMLImageElement | null)[];
  notes: HTMLElement[];
  arrows: SVGPathElement[];
  points: RichPoint[];
  frontier: RichPoint[];
  seriesTracks: RichPoint[][];
  cachedLineLabelRects: Rect[];
  cachedSamplePool: { x: number; y: number; nearest: RichPoint }[];
  lastRobotSyncAt: number;
  resting: RichPoint[];
  actorScreenPos: { x: number; y: number }[];
  actorSeriesKey: (string | undefined)[];
  scrollAtRefresh: { x: number; y: number };
  collabPhase: number;
  stickBurstUntil: number;
  robotSkepticalUntil: number;
  lastPulseAt: number;
  pulseTurn: 0 | 1;
  caption: HTMLElement;
  toast: HTMLElement;
  toastTimer?: number;
  diagram: HTMLElement;
  mermaid: HTMLElement;
  rail: HTMLElement;
  railNotes: HTMLElement[];
  dock?: HTMLDivElement;
  dockHost?: HTMLElement;
  recoveryStartedAt?: number;
  setPieces?: SetPieceController;
  box?: Bounds;
  metric: string;
  legend: string;
  dateSig: string;
  scene: string;
  baselineKey: string;
  baselineCount: number;
  wasZoomed: boolean;
  emptyZoom: boolean;
  restoringFrontierUntil: number;
  lastCanvasSig: string;
  lastLegendState?: {
    ids: string[];
    checked: boolean[];
    allChecked: boolean;
  };
  undoLegendState?: {
    ids: string[];
    checked: boolean[];
    allChecked: boolean;
  };
  isUndoingLegend: boolean;
  hover?: RichPoint;
  pin?: RichPoint;
  lastCommittedPin?: RichPoint;
  lastPinModelKey: string;
  laser?: SVGPathElement;
  laserTimer?: number;
  tail: RichPoint[];
  wheelAt: number;
  ready: boolean;
  erased?: RichPoint[];
  traces: Map<SVGPathElement, { expiry: number; tool?: SVGGElement }>;
}

function yMetricLabelOf(svg: SVGSVGElement): string {
  return (
    document.querySelector('[data-testid="yaxis-metric-selector"]')?.textContent?.trim() ||
    svg.querySelector('.y-axis-label')?.textContent?.trim() ||
    ''
  );
}

function isLowerBetterYMetric(yLabel: string): boolean {
  if (!yLabel) return false;
  if (/tokens\s+per|tok\/\$|throughput|interactivity|每\s*1\s*美元|吞吐|交互/i.test(yLabel)) {
    return false;
  }
  return /(?:cost|price|\$\s*\/|per\s+million.*\$|ttft|tpot|itl|latency|e2el|time\s+to|成本|价格|延迟|耗时|首\s*token)/i.test(
    yLabel,
  );
}

function metrics(svg: SVGSVGElement) {
  const yText = yMetricLabelOf(svg);
  const xText =
    document.querySelector('[data-testid="xaxis-metric-selector"]')?.textContent?.trim() ||
    svg.querySelector('.x-axis-label')?.textContent?.trim() ||
    '';
  const modelText =
    document.querySelector('[data-testid="model-selector"]')?.textContent?.trim() || '';
  return [yText, xText, modelText].filter(Boolean).join(' · ');
}

function chartRootOf(svg: SVGSVGElement, fallback: HTMLElement): HTMLElement {
  return (
    svg.closest<HTMLElement>('[data-testid="inference-chart-display"]') ??
    svg.closest('figure')?.parentElement ??
    svg.closest<HTMLElement>('figure') ??
    fallback
  );
}

function captureLegendState(scope: ParentNode) {
  const inputs = [
    ...scope.querySelectorAll<HTMLInputElement>(
      '[data-slot="chart-legend-wrapper"] input[type="checkbox"], .legend-container input[type="checkbox"], [data-testid="chart-legend"] input[type="checkbox"]',
    ),
  ];
  const ids = inputs.map((el) => el.id);
  const checked = inputs.map((el) => el.checked);
  return {
    ids,
    checked,
    allChecked: checked.length > 0 && checked.every(Boolean),
  };
}

function readLegendSignature(scope: ParentNode): string {
  const inputs = [
    ...scope.querySelectorAll<HTMLInputElement>(
      '[data-slot="chart-legend-wrapper"] input, .legend-container input',
    ),
  ];
  const switches = [
    ...scope.querySelectorAll<HTMLElement>(
      '[data-slot="chart-legend-wrapper"] [role="switch"], .legend-container [role="switch"]',
    ),
  ];
  const switchSig = switches
    .map(
      (sw) =>
        `${sw.id || sw.textContent?.trim().slice(0, 12) || 'sw'}:${sw.getAttribute('aria-checked') ?? ''}`,
    )
    .join(',');
  if (inputs.length > 0) {
    return `${inputs.map((el) => (el.checked ? '1' : '0')).join('')}|${switchSig}`;
  }
  const labels = [
    ...scope.querySelectorAll<HTMLElement>(
      '[data-testid="chart-legend"] label, .legend-container label',
    ),
  ];
  return `${labels
    .map((lbl) => {
      const muted =
        Boolean(lbl.querySelector('.opacity-50, .line-through')) ||
        lbl.classList.contains('opacity-50');
      const txt = lbl.textContent?.trim().slice(0, 18) ?? '';
      return `${txt}:${muted ? '0' : '1'}`;
    })
    .join('|')}|${switchSig}`;
}

function findAfterChartAndLegendAnchor(host: HTMLElement): Element {
  const row = host.parentElement?.parentElement;
  if (row?.querySelector(':scope > [data-slot="chart-legend-wrapper"]')) {
    return row;
  }
  const figure = host.closest('figure');
  const legendWrap = figure?.querySelector('[data-slot="chart-legend-wrapper"]');
  if (legendWrap?.parentElement && legendWrap.parentElement.contains(host)) {
    return legendWrap.parentElement;
  }
  return host;
}

const KNOWN_X_FIELDS = [
  'median_intvty',
  'mean_intvty',
  'p75_intvty',
  'p90_intvty',
  'p95_intvty',
  'p99_intvty',
  'median_tpot',
  'mean_tpot',
  'p90_tpot',
  'p99_tpot',
  'median_ttft',
  'mean_ttft',
  'p90_ttft',
  'p99_ttft',
  'median_e2el',
  'mean_e2el',
  'p90_e2el',
  'p99_e2el',
  'conc',
  'tput_per_gpu',
  'output_tput_per_gpu',
  'input_tput_per_gpu',
] as const;

const KNOWN_Y_METRICS = [
  'tpPerGpu',
  'tokensPerDollarH',
  'tokensPerDollarR',
  'tokensPerDollarUser',
  'outputTokensPerDollarH',
  'outputTokensPerDollarR',
  'inputTokensPerDollarH',
  'inputTokensPerDollarR',
  'costh',
  'costr',
  'costUser',
  'costhOutput',
  'costrOutput',
  'costhi',
  'costri',
  'tpPerMw',
  'outputTputPerGpu',
  'inputTputPerGpu',
  'outputTputPerMw',
  'inputTputPerMw',
  'jTotal',
  'jOutput',
  'jInput',
  'tokenRevenuePerGpuHour',
  'powerUser',
  'measuredAvgPower',
  'measuredP75Power',
  'measuredP90Power',
] as const;

function syncOnionContextFromChart(svg: SVGSVGElement, scope: ParentNode) {
  const raw = svg.querySelector<CanvasPointLayerElement>('.canvas-point-layer')?.scatterPoints?.();
  if (!Array.isArray(raw) || raw.length === 0) return;
  const sampleDatum = (raw.find((p) => p.opacity > 0.05 && p.interactive !== false)?.datum ??
    raw[0]?.datum) as Record<string, unknown> | null;
  const model = typeof sampleDatum?.model === 'string' ? sampleDatum.model : '';
  if (!model) return;
  const isl = typeof sampleDatum?.isl === 'number' ? sampleDatum.isl : 0;
  const osl = typeof sampleDatum?.osl === 'number' ? sampleDatum.osl : 0;
  const benchmarkType =
    typeof sampleDatum?.benchmark_type === 'string' ? sampleDatum.benchmark_type : '';
  const precSet = new Set<string>();
  const sliceDates = new Set<string>();
  const precSelectorText =
    (
      scope.querySelector<HTMLElement>('[data-testid="precision-multiselect"]') ??
      document.querySelector<HTMLElement>('[data-testid="precision-multiselect"]')
    )?.textContent ?? '';
  for (const match of precSelectorText.matchAll(
    /\b(?:nvfp4|mxfp4|fp4|fp8|bf16|fp16|int4|int8)\b/gi,
  )) {
    if (match[0]) precSet.add(match[0].toLowerCase());
  }
  const collectPrecFromPoints = precSet.size === 0;
  for (const pt of raw) {
    const d = pt.datum as Record<string, unknown> | null;
    if (
      collectPrecFromPoints &&
      pt.opacity > 0.05 &&
      pt.interactive !== false &&
      typeof d?.precision === 'string' &&
      d.precision
    ) {
      precSet.add(d.precision.toLowerCase());
    }
    if (
      pt.opacity > 0.05 &&
      pt.interactive !== false &&
      typeof d?.date === 'string' &&
      d.date.length >= 10
    ) {
      sliceDates.add(d.date.slice(0, 10));
    }
  }
  if (precSet.size === 0) {
    for (const pt of raw) {
      const d = pt.datum as Record<string, unknown> | null;
      if (typeof d?.precision === 'string' && d.precision) {
        precSet.add(d.precision.toLowerCase());
      }
    }
  }
  let xField = 'median_intvty';
  const rawX = typeof sampleDatum?.x === 'number' ? sampleDatum.x : NaN;
  if (Number.isFinite(rawX)) {
    for (const key of KNOWN_X_FIELDS) {
      const val = sampleDatum?.[key];
      if (
        typeof val === 'number' &&
        Math.abs(val - rawX) <= Math.max(1e-6, Math.abs(rawX) * 1e-6)
      ) {
        xField = key;
        break;
      }
    }
  }
  let yMetricKey = 'tpPerGpu';
  const rawY = typeof sampleDatum?.y === 'number' ? sampleDatum.y : NaN;
  if (Number.isFinite(rawY)) {
    for (const key of KNOWN_Y_METRICS) {
      const box = sampleDatum?.[key] as { y?: number } | undefined;
      if (
        typeof box?.y === 'number' &&
        Math.abs(box.y - rawY) <= Math.max(1e-6, Math.abs(rawY) * 1e-6)
      ) {
        yMetricKey = key;
        break;
      }
    }
  }
  const prevBtn =
    scope.querySelector<HTMLElement>(
      '[aria-label="Previous available date"], [aria-label="上一个可用日期"]',
    ) ??
    document.querySelector<HTMLElement>(
      '[aria-label="Previous available date"], [aria-label="上一个可用日期"]',
    );
  const datePickerText =
    prevBtn?.parentElement?.querySelector('span.tabular-nums')?.textContent?.trim() ?? '';
  const params = new URLSearchParams(window.location.search);
  const urlRunDate = params.get('g_rundate') ?? params.get('i_date') ?? params.get('date') ?? '';
  const uniformSliceDate = sliceDates.size === 1 ? [...sliceDates][0]! : '';

  publishOnionChartContext({
    model,
    isl,
    osl,
    benchmarkType,
    precisions: [...precSet].sort(),
    xField,
    yMetricKey,
    datePickerText,
    urlRunDate,
    uniformSliceDate,
  });
}

function readCanvasSettleSig(svg: SVGSVGElement, bounds: Bounds): string {
  const boundsSig = `${Math.round(bounds.left)},${Math.round(bounds.top)},${Math.round(bounds.right)},${Math.round(bounds.bottom)}`;
  const pinRing = svg.querySelector<SVGGraphicsElement>('[data-testid="chart-pin-ring"]');
  const pinRect = pinRing?.getBoundingClientRect();
  const pinSig =
    pinRect && pinRect.width > 0
      ? `${Math.round(pinRect.left - bounds.left)},${Math.round(pinRect.top - bounds.top)}`
      : 'nopin';
  let curveCount = 0;
  let curveHash = 5381;
  for (const curve of svg.querySelectorAll<SVGPathElement>('.roofline-path:not(.no-export)')) {
    const inlineOp = curve.style.opacity.trim();
    if (inlineOp !== '' && Number(inlineOp) < 0.05) continue;
    const st = getComputedStyle(curve);
    if (st.display !== 'none' && Number(st.opacity) >= 0.05) {
      curveCount += 1;
      const d = curve.getAttribute('d') ?? '';
      const step = Math.max(1, Math.floor(d.length / 24));
      for (let i = 0; i < d.length; i += step) {
        curveHash = Math.trunc(((curveHash << 5) + curveHash) ^ (d.codePointAt(i) ?? 0));
      }
      curveHash = Math.trunc(((curveHash << 5) + curveHash) ^ d.length);
    }
  }
  const raw = svg.querySelector<CanvasPointLayerElement>('.canvas-point-layer')?.scatterPoints?.();
  if (!Array.isArray(raw)) return `non-canvas|${boundsSig}|${pinSig}|${curveCount}:${curveHash}`;
  const vis = raw.filter(
    (p) =>
      p.opacity > 0.05 &&
      p.interactive !== false &&
      p.clientX >= bounds.left - 1 &&
      p.clientX <= bounds.right + 1 &&
      p.clientY >= bounds.top - 1 &&
      p.clientY <= bounds.bottom + 1,
  );
  if (vis.length === 0) return `0|${boundsSig}|${pinSig}|${curveCount}:${curveHash}`;
  const first = vis[0]!;
  const mid = vis[Math.floor(vis.length / 2)]!;
  const last = vis.at(-1)!;
  const q = (p: typeof first) =>
    `${Math.round(p.clientX - bounds.left)},${Math.round(p.clientY - bounds.top)}`;
  return `${vis.length}:${q(first)}:${q(mid)}:${q(last)}|${boundsSig}|${pinSig}|${curveCount}:${curveHash}`;
}

function read(svg: SVGSVGElement, bounds: Bounds): RichPoint[] {
  const raw = svg.querySelector<CanvasPointLayerElement>('.canvas-point-layer')?.scatterPoints?.();
  const hasCanvasPoints = Array.isArray(raw);
  const points: RichPoint[] = (raw ?? [])
    .filter((p) => p.opacity > 0.05 && p.interactive !== false)
    .map((p) => {
      const datum = p.datum as {
        x?: number;
        y?: number;
        hw?: string;
        framework?: string;
        precision?: string;
        conc?: number;
        disagg?: boolean;
        tp?: number;
        ep?: number;
        prefill_tp?: number;
        prefill_ep?: number;
        decode_tp?: number;
        decode_ep?: number;
        median_ttft?: number;
        p90_ttft?: number;
        p99_ttft?: number;
        num_gpus?: number;
        num_prefill_gpu?: number;
        num_decode_gpu?: number;
        actualDate?: string;
        date?: string | number | Date;
        curve_date?: string | number | Date;
        timestamp?: string | number;
      } | null;
      const date = datum?.actualDate ?? datum?.date ?? datum?.curve_date ?? datum?.timestamp;
      const dateMs = date === undefined ? undefined : new Date(date).valueOf();
      const sliceDateStr =
        typeof datum?.date === 'string' && datum.date.length >= 10
          ? datum.date.slice(0, 10)
          : undefined;
      const dateStr =
        typeof datum?.actualDate === 'string' && datum.actualDate.length >= 10
          ? datum.actualDate.slice(0, 10)
          : (sliceDateStr ??
            (dateMs !== undefined && Number.isFinite(dateMs)
              ? new Date(dateMs).toISOString().slice(0, 10)
              : undefined));
      const rawHw = p.attrs['hw-key'] ?? '';
      const prefillGpu = Number(datum?.num_prefill_gpu ?? 0);
      const decodeGpu = Number(datum?.num_decode_gpu ?? 0);
      const totalDisaggGpus = prefillGpu + decodeGpu;
      const gpus =
        typeof datum?.num_gpus === 'number'
          ? datum.num_gpus
          : totalDisaggGpus > 0
            ? totalDisaggGpus
            : undefined;
      return {
        x: p.clientX,
        y: p.clientY,
        rawX: typeof datum?.x === 'number' ? datum.x : undefined,
        rawY: typeof datum?.y === 'number' ? datum.y : undefined,
        id: p.key,
        hw: typeof datum?.hw === 'string' ? datum.hw : undefined,
        hwKey: rawHw,
        name: rawHw.replaceAll('_', ' ').toUpperCase(),
        framework: (datum?.framework ?? p.attrs.framework ?? '').toUpperCase() || undefined,
        precision: (datum?.precision ?? p.attrs.precision ?? '').toUpperCase(),
        color: p.color || '#6965db',
        disagg: Boolean(datum?.disagg),
        gpus,
        tp: datum?.tp ?? datum?.decode_tp,
        ep: datum?.ep ?? datum?.decode_ep,
        prefillTp: typeof datum?.prefill_tp === 'number' ? datum.prefill_tp : undefined,
        prefillEp: typeof datum?.prefill_ep === 'number' ? datum.prefill_ep : undefined,
        decodeTp: typeof datum?.decode_tp === 'number' ? datum.decode_tp : undefined,
        decodeEp: typeof datum?.decode_ep === 'number' ? datum.decode_ep : undefined,
        conc: typeof datum?.conc === 'number' ? datum.conc : undefined,
        medianTtft:
          typeof datum?.median_ttft === 'number' && datum.median_ttft > 0
            ? datum.median_ttft
            : undefined,
        p90Ttft:
          typeof datum?.p90_ttft === 'number' && datum.p90_ttft > 0 ? datum.p90_ttft : undefined,
        p99Ttft:
          typeof datum?.p99_ttft === 'number' && datum.p99_ttft > 0 ? datum.p99_ttft : undefined,
        date: dateMs,
        dateStr,
        sliceDateStr,
      };
    });
  if (!hasCanvasPoints && points.length === 0) {
    const marks = svg.querySelectorAll<SVGGraphicsElement>(
      '.dot-group .visible-shape, rect.bar, rect[data-hw-key], circle[data-hw-key], circle.point, .point circle, [data-testid="waterfall-step"] > rect:nth-of-type(2)',
    );
    for (const mark of marks) {
      const rect = mark.getBoundingClientRect();
      const hasThemeInk = mark.nextElementSibling?.classList.contains('excalidraw-micro-marker');
      if (rect.width && rect.height && (hasThemeInk || getComputedStyle(mark).opacity !== '0')) {
        const hw = (mark.closest<SVGElement>('[data-hw-key]')?.dataset.hwKey ?? '').toUpperCase();
        points.push({
          x: rect.left + rect.width / 2,
          y: rect.top + (mark.tagName === 'rect' ? Math.min(3, rect.height / 2) : rect.height / 2),
          hwKey: hw,
          name: hw,
          precision: '',
          color: mark.getAttribute('fill') || '#6965db',
          disagg: /NVL|DISAGG/i.test(hw),
        });
      }
    }
  }
  const inBounds = points.filter(
    ({ x, y }) =>
      x >= bounds.left - 1 &&
      x <= bounds.right + 1 &&
      y >= bounds.top - 1 &&
      y <= bounds.bottom + 1,
  );
  if (!hasCanvasPoints && inBounds.length === 0) {
    const linePaths = svg.querySelectorAll<SVGPathElement>(
      'path.line:not(.no-export), .line-group path:not(.no-export), g.lines path:not(.no-export)',
    );
    let idx = 0;
    for (const lp of linePaths) {
      const st = getComputedStyle(lp);
      if (st.display === 'none' || st.visibility === 'hidden' || Number(st.opacity) < 0.1) continue;
      const ctm = lp.getScreenCTM();
      if (!ctm) continue;
      let total: number;
      try {
        total = lp.getTotalLength();
      } catch {
        continue;
      }
      if (!Number.isFinite(total) || total < 4) continue;
      const stroke = lp.getAttribute('stroke') || st.stroke || '#6965db';
      const hw = (
        lp.closest<SVGElement>('[data-hw-key]')?.dataset.hwKey ?? `line_${idx}`
      ).toUpperCase();
      const steps = 16;
      const visibleRun: RichPoint[] = [];
      for (let s = 0; s <= steps; s++) {
        const pt = lp.getPointAtLength((total * s) / steps);
        const sx = pt.x * ctm.a + pt.y * ctm.c + ctm.e;
        const sy = pt.x * ctm.b + pt.y * ctm.d + ctm.f;
        if (
          sx >= bounds.left + 2 &&
          sx <= bounds.right - 2 &&
          sy >= bounds.top + 2 &&
          sy <= bounds.bottom - 2
        ) {
          visibleRun.push({
            x: sx,
            y: sy,
            id: `${hw}_${s}`,
            hwKey: hw,
            name: hw.replaceAll('_', ' '),
            precision: '',
            color: stroke,
            disagg: false,
          });
        }
      }
      if (visibleRun.length >= 2) {
        inBounds.push(...visibleRun);
      }
      idx += 1;
    }
  }
  return inBounds;
}

function frontierOf(points: RichPoint[], lowerIsBetterY = false) {
  if (
    points.length > 0 &&
    points.every(
      (p) =>
        p.rawX !== undefined &&
        Number.isFinite(p.rawX) &&
        p.rawY !== undefined &&
        Number.isFinite(p.rawY),
    )
  ) {
    if (lowerIsBetterY) {
      let bestY = Infinity;
      return [...points]
        .sort((a, b) => b.rawX! - a.rawX! || a.rawY! - b.rawY!)
        .filter((p) => {
          if (p.rawY! >= bestY) return false;
          bestY = p.rawY!;
          return true;
        })
        .toReversed();
    }
    let bestY = -Infinity;
    return [...points]
      .sort((a, b) => b.rawX! - a.rawX! || b.rawY! - a.rawY!)
      .filter((p) => {
        if (p.rawY! <= bestY) return false;
        bestY = p.rawY!;
        return true;
      })
      .toReversed();
  }
  if (lowerIsBetterY) {
    let bottom = -Infinity;
    return [...points]
      .sort((a, b) => b.x - a.x || b.y - a.y)
      .filter(({ y }) => {
        if (y <= bottom + 1) return false;
        bottom = y;
        return true;
      })
      .toReversed();
  }
  let top = Infinity;
  return [...points]
    .sort((a, b) => b.x - a.x || a.y - b.y)
    .filter(({ y }) => {
      if (y >= top - 1) return false;
      top = y;
      return true;
    })
    .toReversed();
}

function pickBestYPoint(points: RichPoint[], lowerIsBetterY: boolean): RichPoint | undefined {
  return points.reduce<RichPoint | undefined>((best, p) => {
    if (!best) return p;
    if (p.rawY !== undefined && best.rawY !== undefined) {
      return lowerIsBetterY ? (p.rawY < best.rawY ? p : best) : p.rawY > best.rawY ? p : best;
    }
    return lowerIsBetterY ? (p.y > best.y ? p : best) : p.y < best.y ? p : best;
  }, undefined);
}

function dist(a: { x: number; y: number }, b: { x: number; y: number }) {
  return Math.hypot(a.x - b.x, a.y - b.y);
}

function bend(p: RichPoint, high: RichPoint, wide: RichPoint) {
  return Math.abs((wide.y - high.y) * (p.x - high.x) - (wide.x - high.x) * (p.y - high.y));
}

const curveLocalSampleCache = new Map<string, { x: number; y: number }[]>();

function sampleCurveLocalPoints(curve: SVGPathElement): { x: number; y: number }[] | null {
  const dAttr = curve.getAttribute('d') ?? '';
  if (!dAttr) return null;
  const cached = curveLocalSampleCache.get(dAttr);
  if (cached) return cached;
  let total: number;
  try {
    total = curve.getTotalLength();
  } catch {
    return null;
  }
  if (!Number.isFinite(total) || total < 6) return null;
  const steps = Math.min(28, Math.max(12, Math.round(total / 16)));
  const localPts: { x: number; y: number }[] = [];
  for (let s = 0; s <= steps; s++) {
    const pt = curve.getPointAtLength((total * s) / steps);
    localPts.push({ x: pt.x, y: pt.y });
  }
  if (curveLocalSampleCache.size >= 256) {
    const firstKey = curveLocalSampleCache.keys().next().value;
    if (firstKey) curveLocalSampleCache.delete(firstKey);
  }
  curveLocalSampleCache.set(dAttr, localPts);
  return localPts;
}

function buildSeriesTracks(svg: SVGSVGElement, bounds: Bounds, points: RichPoint[]): RichPoint[][] {
  if (points.length === 0) return [];
  const tracks: RichPoint[][] = [];
  const visibleCurves = svg.querySelectorAll<SVGPathElement>(
    '.roofline-path:not(.no-export), .overlay-roofline-path:not(.no-export), .line-path:not(.no-export), path.line:not(.no-export)',
  );
  for (const curve of visibleCurves) {
    if (curve.classList.contains('exiting') || curve.closest('.exiting')) continue;
    const attrOp = curve.getAttribute('opacity');
    if (attrOp !== null && Number(attrOp) < 0.05) continue;
    const inlineOp = curve.style.opacity.trim();
    if (inlineOp !== '' && Number(inlineOp) < 0.05) continue;
    const st = getComputedStyle(curve);
    const isCanvasUnderlay = curve.dataset.canvasUnderlay !== undefined;
    if (
      st.display === 'none' ||
      (!isCanvasUnderlay && st.visibility === 'hidden') ||
      Number(st.opacity) < 0.05
    ) {
      continue;
    }
    const parentEl = curve.parentElement;
    if (parentEl && Number(getComputedStyle(parentEl).opacity) < 0.05) continue;
    const clsKey =
      [...curve.classList]
        .find((c) => c.startsWith('roofline-') && c !== 'roofline-path')
        ?.slice('roofline-'.length) ?? '';
    const hwAttr =
      curve.dataset.hwKey ?? curve.closest<SVGElement>('[data-hw-key]')?.dataset.hwKey ?? clsKey;
    const precAttr = (curve.dataset.precision ?? '').trim().toUpperCase();
    const hasExactHw = hwAttr ? points.some((p) => p.hwKey === hwAttr) : false;
    const matchesPoint = (p: RichPoint) => {
      if (precAttr && p.precision && p.precision.trim().toUpperCase() !== precAttr) {
        return false;
      }
      if (!hwAttr) return true;
      if (hasExactHw) return p.hwKey === hwAttr;
      return p.hwKey === hwAttr || hwAttr.startsWith(p.hwKey) || p.hwKey.startsWith(hwAttr);
    };
    if (hwAttr && !points.some(matchesPoint)) {
      continue;
    }
    const ctm = curve.getScreenCTM();
    if (!ctm) continue;
    const localPts = sampleCurveLocalPoints(curve);
    if (!localPts) continue;
    const seriesPool = hwAttr ? points.filter(matchesPoint) : points;
    let currentSegment: RichPoint[] = [];
    const flushSegment = () => {
      if (currentSegment.length >= 2) {
        tracks.push(currentSegment);
      }
      currentSegment = [];
    };
    for (const pt of localPts) {
      const sx = pt.x * ctm.a + pt.y * ctm.c + ctm.e;
      const sy = pt.x * ctm.b + pt.y * ctm.d + ctm.f;
      const insidePlot =
        sx >= bounds.left + 1 &&
        sx <= bounds.right - 1 &&
        sy >= bounds.top + 1 &&
        sy <= bounds.bottom - 1;
      if (!insidePlot) {
        flushSegment();
        continue;
      }
      let nearest = seriesPool[0]!;
      let bestD = dist({ x: sx, y: sy }, nearest);
      for (let k = 1; k < seriesPool.length; k++) {
        const d = dist({ x: sx, y: sy }, seriesPool[k]!);
        if (d < bestD) {
          bestD = d;
          nearest = seriesPool[k]!;
        }
      }
      currentSegment.push({
        ...nearest,
        x: sx,
        y: sy,
      });
    }
    flushSegment();
  }

  tracks.sort((a, b) => {
    const minA = Math.min(...a.map((p) => p.y));
    const minB = Math.min(...b.map((p) => p.y));
    return minA - minB || b.length - a.length;
  });

  if (tracks.length > 0) {
    return tracks;
  }

  const bySeries = new Map<string, RichPoint[]>();
  for (const p of points) {
    const key = p.hwKey || p.name || p.color || 'series';
    const arr = bySeries.get(key) ?? [];
    arr.push(p);
    bySeries.set(key, arr);
  }
  const sortedSeries = [...bySeries.values()]
    .map((arr) => [...arr].sort((a, b) => a.x - b.x))
    .filter((arr) => arr.length >= 2)
    .sort((a, b) => {
      const minA = Math.min(...a.map((p) => p.y));
      const minB = Math.min(...b.map((p) => p.y));
      return minA - minB || b.length - a.length;
    });
  for (const tr of sortedSeries) {
    tracks.push(tr);
  }
  if (tracks.length === 0) {
    for (const p of [...points].sort((a, b) => a.y - b.y)) {
      tracks.push([p]);
    }
  }
  return tracks;
}

function samplePolyline(
  pts: RichPoint[],
  rawT: number,
): { x: number; y: number; slopeDeg: number; nearest: RichPoint; atVertex: boolean } {
  if (pts.length === 1) {
    return { x: pts[0]!.x, y: pts[0]!.y, slopeDeg: 0, nearest: pts[0]!, atVertex: true };
  }
  const t = clamp(rawT, 0, 1);
  const segLengths: number[] = [];
  let total = 0;
  for (let i = 0; i < pts.length - 1; i++) {
    const len = Math.max(1, dist(pts[i]!, pts[i + 1]!));
    segLengths.push(len);
    total += len;
  }
  const target = t * total;
  let acc = 0;
  for (let i = 0; i < segLengths.length; i++) {
    const seg = segLengths[i]!;
    if (acc + seg >= target || i === segLengths.length - 1) {
      const a = pts[i]!;
      const b = pts[i + 1]!;
      const local = clamp((target - acc) / seg, 0, 1);
      const x = a.x + (b.x - a.x) * local;
      const y = a.y + (b.y - a.y) * local;
      const slopeDeg = clamp((Math.atan2(b.y - a.y, b.x - a.x) * 180) / Math.PI, -18, 18);
      const nearest = local < 0.5 ? a : b;
      const atVertex = Math.min(dist({ x, y }, a), dist({ x, y }, b)) < 7;
      return { x, y, slopeDeg, nearest, atVertex };
    }
    acc += seg;
  }
  const last = pts.at(-1)!;
  return { x: last.x, y: last.y, slopeDeg: 0, nearest: last, atVertex: true };
}

function newPath(ink: SVGSVGElement, kind: string) {
  const path = document.createElementNS(ns, 'path');
  path.setAttribute('class', kind);
  ink.append(path);
  return path;
}

function lang(en: string, zh: string) {
  return isZhLocale() ? zh : en;
}

function makeSyntheticPoint(x: number, y: number): RichPoint {
  return { x, y, name: '', hwKey: '', precision: '', color: '#6965db', disagg: false };
}

function pathD(points: { x: number; y: number }[], box: Bounds) {
  return points
    .map(
      ({ x, y }, i) => `${i ? 'L' : 'M'}${(x - box.left).toFixed(1)} ${(y - box.top).toFixed(1)}`,
    )
    .join('');
}

function formatStickyText(label: string, point: RichPoint, detail?: string) {
  const hardware = point.name.split(/ \(|\s+DYNAMO|\s+SGLANG|\s+TRTLLM|\s+ATOM|\s+VLLM/)[0];
  return detail
    ? `${label}\n${detail}${hardware ? ` · ${hardware}` : ''}`
    : hardware
      ? `${label} · ${hardware}`
      : label;
}

function applySticky(noteEl: HTMLElement, text: string, hasDetail: boolean) {
  if (noteEl.textContent !== text) {
    noteEl.textContent = text;
    noteEl.dataset.wrap = String(hasDetail);
    noteEl.title = text.replaceAll('\n', ' ');
  }
}

function clamp(val: number, lo: number, hi: number): number {
  return Math.max(lo, Math.min(hi, val));
}

function erasedTrack(previous: RichPoint[], next: RichPoint[]) {
  const live = new Set(next.map((p) => p.id).filter(Boolean));
  const groups = new Map<string, RichPoint[]>();
  for (const p of previous) {
    if (p.id ? live.has(p.id) : next.some((q) => p.name === q.name && dist(p, q) < 3)) continue;
    const seriesKey = `${p.name}|${p.framework ?? ''}|${p.precision}`;
    const group = groups.get(seriesKey) ?? [];
    group.push(p);
    groups.set(seriesKey, group);
  }
  return (
    [...groups.values()]
      .sort((a, b) => b.length - a.length)[0]
      ?.sort((a, b) => a.x - b.x || a.y - b.y) ?? []
  );
}

function entranceCopyForPage(): [string, string] {
  const cleanPath = location.pathname.replace(/^\/zh(?=\/|$)/, '') || '/';
  const headingText = document.querySelector('main h1, h1')?.textContent?.trim() ?? '';
  const mainSnippet = document.querySelector('main')?.textContent?.slice(0, 320) ?? '';
  const isNotFound =
    Boolean(document.querySelector('[data-testid="not-found"]')) ||
    /\b404\b|not found|page doesn['’]t exist|找不到|未找到/i.test(
      `${headingText} ${document.title} ${mainSnippet}`,
    );

  if (isNotFound) {
    return [
      lang('404 · Blank whiteboard', '404 · 空白白板'),
      lang('Nobody sketched this route yet.', '这个路由还没人动笔画过。'),
    ];
  }
  if (cleanPath === '/') {
    return [
      lang('Pull up a whiteboard', '拉出一张白板'),
      lang('One simple diagram…', '一个简单的图……'),
    ];
  }
  if (
    /^\/(?:infx|ubx|agentx|calculator|gpu-specs)(?:\/|$)/.test(cleanPath) ||
    Boolean(document.querySelector(chartSelector))
  ) {
    return [
      lang('The chart is now a whiteboard', '图表变成白板了'),
      lang('Real points, wobbly ink.', '真实观测，手绘笔迹。'),
    ];
  }
  if (cleanPath.startsWith('/about')) {
    return [
      lang('Methodology, on the whiteboard', '白板上的评测方法'),
      lang('Boxes, arrows, and benchmark notes.', '方框、箭头与基准批注。'),
    ];
  }
  return [
    lang('Open the whiteboard', '铺开白板'),
    lang('Sketched notes beside the benchmarks.', '基准旁的手绘批注。'),
  ];
}

function rectIntersectsArea(a: Rect, b: Rect, pad = 0): number {
  const ox = Math.max(0, Math.min(a.right + pad, b.right) - Math.max(a.left - pad, b.left));
  const oy = Math.max(0, Math.min(a.bottom + pad, b.bottom) - Math.max(a.top - pad, b.top));
  return ox * oy;
}

function actualActorSize() {
  return window.innerWidth <= 767 ? 38 : 56;
}

function computeCollabFlagRect(
  cx: number,
  cy: number,
  size: number,
  actorIndex: number,
  side: 'right' | 'left' | 'above',
): Rect {
  const half = size / 2;
  const left0 = cx - half;
  const top0 = cy - half;
  const mobile = window.innerWidth <= 767;
  const tagW = actorIndex === 2 ? (mobile ? 72 : 88) : mobile ? 62 : 76;
  const tagH = mobile ? 14 : 16;
  if (side === 'above') {
    const topOff = mobile ? -14 : -16;
    return {
      left: cx - tagW / 2,
      top: top0 + topOff,
      right: cx + tagW / 2,
      bottom: top0 + topOff + tagH,
    };
  }
  const edgeOff = mobile ? 20 : 30;
  const topOff = mobile ? 18 : 26;
  if (side === 'left') {
    return {
      left: left0 + size - edgeOff - tagW,
      top: top0 + topOff,
      right: left0 + size - edgeOff,
      bottom: top0 + topOff + tagH,
    };
  }
  return {
    left: left0 + edgeOff,
    top: top0 + topOff,
    right: left0 + edgeOff + tagW,
    bottom: top0 + topOff + tagH,
  };
}

function isSameRichPoint(a: RichPoint | undefined, b: RichPoint): boolean {
  if (!a) return false;
  if (a.id && b.id) return a.id === b.id;
  if (a.conc !== undefined && b.conc !== undefined && a.hwKey && b.hwKey) {
    return a.hwKey === b.hwKey && a.conc === b.conc && a.precision === b.precision;
  }
  return dist(a, b) < 4;
}

export function mountBoardCast(audio: BoardAudio) {
  const reduced = matchMedia('(prefers-reduced-motion: reduce)');
  const contrast = matchMedia('(forced-colors: active)');
  const stages = new Map<SVGSVGElement, Stage>();
  const extraTimers = new Set<number>();
  const mountedAt = performance.now();
  let disposed = false;
  let timer = 0;
  let collabTimer = 0;
  let spectacleTimer = 0;
  let pointerFrame = 0;
  let pointerEvent: PointerEvent | undefined;
  let spectacle: HTMLElement | undefined;
  let lastCue = 0;
  let pendingLegendStage: Stage | undefined;
  let resetAt = -Infinity;

  function sound(cue: Cue) {
    const now = performance.now();
    if (now - lastCue < 320) return;
    lastCue = now;
    audio.cue(cue);
  }

  function showPage(kind: 'entrance' | 'wobble', text: string, detail: string, stage?: Stage) {
    if (
      disposed ||
      !document.documentElement.classList.contains('excalidraw') ||
      document.hidden ||
      contrast.matches
    )
      return;
    if (reduced.matches && kind === 'entrance') return;
    spectacle?.remove();
    window.clearTimeout(spectacleTimer);
    spectacle = document.createElement('aside');
    spectacle.className = 'excalidraw-cast-spectacle no-export';
    spectacle.dataset.scene = kind;
    spectacle.dataset.testid = `excalidraw-spectacle-${kind}`;
    spectacle.setAttribute('aria-hidden', 'true');
    const sticker = document.createElement('img');
    sticker.src = `${art}${kind === 'entrance' ? 'stick-shrug' : 'despair'}.webp`;
    sticker.alt = '';
    const copy = document.createElement('div');
    const title = document.createElement('strong');
    title.textContent = text;
    const sub = document.createElement('span');
    sub.textContent = detail;
    copy.append(title, sub);
    const runner = document.createElement('span');
    runner.className = 'excalidraw-spectacle-runner';
    runner.textContent =
      kind === 'entrance'
        ? lang(
            'Arch_Reviewer · GPU_Planner · sketching live →',
            'Arch_Reviewer · GPU_Planner · 现场起稿 →',
          )
        : lang('Ctrl+A · re-ink frame →', 'Ctrl+A · 重描整框 →');
    spectacle.append(sticker, copy, runner);
    document.body.append(spectacle);
    const placeSpectacleCleanly = () => {
      if (!spectacle) return;
      const rectNow = spectacle.getBoundingClientRect();
      const w = Math.max(160, Math.ceil(rectNow.width || spectacle.offsetWidth || 280));
      const h = Math.max(64, Math.ceil(rectNow.height || spectacle.offsetHeight || 88));
      const pad = 12;
      const avoidBoxes: Rect[] = [];
      for (const el of document.querySelectorAll('[data-testid="header"], header, h1')) {
        const r = el.getBoundingClientRect();
        if (r.width > 2 && r.height > 2 && r.bottom > 0 && r.top < window.innerHeight) {
          avoidBoxes.push({ left: r.left, top: r.top, right: r.right, bottom: r.bottom });
        }
      }
      const headerEl = document.querySelector('[data-testid="header"], header');
      const headerBottom = headerEl ? Math.max(0, headerEl.getBoundingClientRect().bottom) : 52;
      const svgRect = stage?.svg.getBoundingClientRect() ?? stage?.layer.getBoundingClientRect();
      const candYs: number[] = [];
      if (
        svgRect &&
        svgRect.top > headerBottom &&
        svgRect.top + 12 + h <= window.innerHeight - pad
      ) {
        candYs.push(Math.round(svgRect.top + 12));
      }
      candYs.push(Math.round(headerBottom + 10));
      for (let gy = Math.round(headerBottom + 10); gy <= window.innerHeight - h - pad; gy += 18) {
        candYs.push(gy);
      }
      const candXs = [
        Math.max(pad, Math.min(window.innerWidth - w - pad, window.innerWidth - w - 18)),
        Math.max(pad, Math.round((window.innerWidth - w) / 2)),
        pad,
      ];
      let bestX = candXs[0]!;
      let bestY = Math.max(
        pad,
        Math.min(window.innerHeight - h - pad, Math.round(headerBottom + 10)),
      );
      let bestArea = Infinity;
      for (const cy of candYs) {
        if (cy < pad || cy + h > window.innerHeight - pad) continue;
        for (const cx of candXs) {
          if (cx < pad || cx + w > window.innerWidth - pad) continue;
          const cand: Rect = { left: cx, top: cy, right: cx + w, bottom: cy + h };
          let area = 0;
          for (const ab of avoidBoxes) {
            area += rectIntersectsArea(cand, ab, 2);
          }
          if (area < bestArea) {
            bestArea = area;
            bestX = cx;
            bestY = cy;
            if (area === 0) break;
          }
        }
        if (bestArea === 0) break;
      }
      spectacle.style.left = `${bestX}px`;
      spectacle.style.top = `${bestY}px`;
      spectacle.style.right = 'auto';
      spectacle.style.bottom = 'auto';
    };
    placeSpectacleCleanly();
    void document.fonts?.ready.then(() => {
      placeSpectacleCleanly();
    });
    spectacleTimer = window.setTimeout(() => spectacle?.remove(), 3600);
    sound(kind === 'entrance' ? 'pencil' : 'wire');
  }

  function trace(stage: Stage, points: { x: number; y: number }[], kind: string, life = 1800) {
    if (!stage.box || points.length < 2 || document.hidden) return;
    for (const [old, effect] of stage.traces) {
      if (!old.classList.contains(kind)) continue;
      old.remove();
      effect.tool?.remove();
      window.clearTimeout(effect.expiry);
      stage.traces.delete(old);
    }
    const box = stage.box;
    const path = newPath(stage.ink, `excalidraw-cast-trace ${kind}`);
    path.setAttribute('d', pathD(points, box));
    path.setAttribute('pathLength', '1');
    let tool: SVGGElement | undefined;
    if (!reduced.matches && kind !== 'wobble') {
      const eraser = kind === 'eraser';
      tool = document.createElementNS(ns, 'g');
      tool.setAttribute('class', `excalidraw-cast-tool ${kind}`);
      const glyph = newPath(stage.ink, 'excalidraw-cast-tool-glyph');
      glyph.setAttribute(
        'd',
        eraser
          ? 'M-5-1L3-12Q5-15 8-13L14-9Q16-7 14-5L7 4H0Z M0-7L9 0'
          : 'M0 0L1-7L11-18Q13-20 15-17L17-15L6-3Z M1-7L6-3 M10-17L15-12',
      );
      tool.append(glyph);
      stage.ink.append(tool);
      const track = eraser ? points.toReversed() : points;
      tool.animate(
        [
          ...track.map(({ x, y }, i) => ({
            transform: `translate(${x - box.left}px,${y - box.top}px)`,
            opacity: i === 0 ? 0.45 : 0.92,
            offset: (0.88 * i) / (track.length - 1),
          })),
          {
            transform: `translate(${track.at(-1)!.x - box.left}px,${track.at(-1)!.y - box.top}px)`,
            opacity: 0,
            offset: 1,
          },
        ],
        { duration: life - 100, easing: 'ease-in-out', fill: 'forwards' },
      );
    }
    const expiry = window.setTimeout(() => {
      path.remove();
      tool?.remove();
      stage.traces.delete(path);
    }, life);
    stage.traces.set(path, { expiry, tool });
    return path;
  }

  function showToast(stage: Stage, text: string, duration = 2900) {
    window.clearTimeout(stage.toastTimer);
    stage.toast.textContent = text;
    stage.toast.hidden = false;
    stage.toastTimer = window.setTimeout(() => {
      stage.toast.hidden = true;
    }, duration);
  }

  function note(stage: Stage, text: string, cue?: Cue, inViewToast = false, toastDuration = 2900) {
    stage.caption.textContent = text;
    if (inViewToast) showToast(stage, text, toastDuration);
    if (cue) sound(cue);
  }

  function renderMermaidSketch(stage: Stage, target: RichPoint | undefined, pinned: boolean) {
    if (!target) {
      stage.mermaid.hidden = true;
      return;
    }
    stage.mermaid.hidden = false;
    stage.mermaid.dataset.pinned = String(pinned);
    const hw = shortHardware(target.name || target.hwKey) || 'GPU';
    const prec = (target.precision || 'FP8').toUpperCase();
    const parParts: string[] = [];
    if (target.tp) parParts.push(`TP${target.tp}`);
    if (target.ep) parParts.push(`EP${target.ep}`);
    if (parParts.length === 0 && target.gpus) parParts.push(`${target.gpus}×GPU`);
    const parLabel = parParts.join('·') || 'KV';
    const xVal = Number.isFinite(target.rawX) ? formatCompactNumber(target.rawX!) : '—';
    const yVal = Number.isFinite(target.rawY) ? formatCompactNumber(target.rawY!) : '—';
    const srcTag = pinned
      ? lang('Pinned run → Mermaid sketch', '锚定观测 → Mermaid 草图')
      : lang('Frontier knee → Mermaid sketch', '前沿拐点 → Mermaid 草图');

    stage.mermaid.replaceChildren();
    const head = document.createElement('div');
    head.className = 'excalidraw-mermaid-head';
    const badge = document.createElement('span');
    badge.className = 'excalidraw-mermaid-badge';
    badge.textContent = `flowchart LR · ${srcTag}`;
    const codeChip = document.createElement('code');
    codeChip.className = 'excalidraw-mermaid-code';
    codeChip.textContent = `[${hw} ${prec}] --> [(${parLabel})] --> {${xVal} → ${yVal}}`;
    head.append(badge, codeChip);

    const svgEl = document.createElementNS(ns, 'svg');
    svgEl.setAttribute('viewBox', '0 0 540 54');
    svgEl.setAttribute('class', 'excalidraw-mermaid-svg');
    svgEl.setAttribute('aria-hidden', 'true');

    const boxes: {
      x: number;
      w: number;
      label: string;
      sub: string;
      shape: 'rect' | 'cyl' | 'dia';
    }[] = [
      { x: 6, w: 148, label: `${hw} · ${prec}`, sub: lang('Prefill', '预填充'), shape: 'rect' },
      { x: 194, w: 144, label: `${parLabel}`, sub: lang('KV Cache', 'KV 缓存'), shape: 'cyl' },
      { x: 378, w: 156, label: `${xVal} → ${yVal}`, sub: lang('Decode', '解码输出'), shape: 'dia' },
    ];

    for (const b of boxes) {
      const shapePath = document.createElementNS(ns, 'path');
      shapePath.setAttribute('class', 'excalidraw-mermaid-box');
      if (b.shape === 'rect') {
        shapePath.setAttribute(
          'd',
          `M${b.x} 8 L${b.x + b.w} 7 L${b.x + b.w - 1} 46 L${b.x + 1} 47 Z`,
        );
      } else if (b.shape === 'cyl') {
        shapePath.setAttribute(
          'd',
          `M${b.x} 12 Q${b.x + b.w / 2} 5 ${b.x + b.w} 12 L${b.x + b.w} 43 Q${b.x + b.w / 2} 49 ${b.x} 43 Z`,
        );
      } else {
        shapePath.setAttribute(
          'd',
          `M${b.x + 10} 7 L${b.x + b.w - 10} 7 L${b.x + b.w} 27 L${b.x + b.w - 10} 47 L${b.x + 10} 47 L${b.x} 27 Z`,
        );
      }
      svgEl.append(shapePath);

      const t1 = document.createElementNS(ns, 'text');
      t1.setAttribute('x', String(b.x + b.w / 2));
      t1.setAttribute('y', '25');
      t1.setAttribute('text-anchor', 'middle');
      t1.setAttribute('class', 'excalidraw-mermaid-title');
      t1.textContent = b.label;

      const t2 = document.createElementNS(ns, 'text');
      t2.setAttribute('x', String(b.x + b.w / 2));
      t2.setAttribute('y', '40');
      t2.setAttribute('text-anchor', 'middle');
      t2.setAttribute('class', 'excalidraw-mermaid-sub');
      t2.textContent = b.sub;
      svgEl.append(t1, t2);
    }

    for (const [x1, x2] of [
      [156, 191],
      [340, 375],
    ] as const) {
      const arr = document.createElementNS(ns, 'path');
      arr.setAttribute('class', 'excalidraw-mermaid-arrow');
      arr.setAttribute(
        'd',
        `M${x1} 27 Q${(x1 + x2) / 2} 24 ${x2} 27 M${x2 - 6} 23 L${x2} 27 L${x2 - 6} 31`,
      );
      svgEl.append(arr);
    }

    stage.mermaid.append(head, svgEl);
  }

  function create(svg: SVGSVGElement) {
    const host = svg.parentElement;
    if (!(host instanceof HTMLElement)) return;
    const layer = document.createElement('div');
    layer.className = 'excalidraw-live-cast no-export';
    layer.setAttribute('aria-hidden', 'true');
    if (getComputedStyle(host).position === 'static') host.classList.add('excalidraw-cast-host');
    const ink = document.createElementNS(ns, 'svg');
    layer.append(ink);
    const cast: HTMLElement[] = [];
    const notes: HTMLElement[] = [];
    const arrows: SVGPathElement[] = [];
    names.forEach((name, i) => {
      const figure = document.createElement('span');
      figure.dataset.chartCast = name;
      if (collabFlags[i]) {
        figure.dataset.collabFlag = collabFlags[i];
      }
      figure.style.setProperty('--cast-ink', inks[i]);
      const image = document.createElement('img');
      image.src = `${art}${files[i]}.webp`;
      image.alt = '';
      image.dataset.testid = `excalidraw-cast-sprite-${name}`;
      const flag = document.createElement('span');
      flag.className = 'excalidraw-cast-note';
      figure.append(image, flag);
      layer.append(figure);
      const arrow = newPath(ink, 'excalidraw-cast-arrow');
      arrow.style.stroke = inks[i];
      cast.push(figure);
      notes.push(flag);
      arrows.push(arrow);
    });
    const toast = document.createElement('div');
    toast.className = 'excalidraw-cast-toast no-export';
    toast.dataset.testid = 'excalidraw-cast-toast';
    toast.hidden = true;

    const caption = document.createElement('p');
    caption.className = 'excalidraw-cast-caption no-export';
    caption.dataset.testid = 'excalidraw-cast-caption';
    caption.setAttribute('role', 'status');
    const rail = document.createElement('div');
    rail.className = 'excalidraw-cast-note-rail no-export';
    rail.dataset.testid = 'excalidraw-cast-note-rail';
    rail.setAttribute('role', 'group');
    rail.setAttribute('aria-label', lang('Notes from the plot', '图表便签'));
    rail.hidden = true;
    const railNotes = inks.map((color) => {
      const card = document.createElement('span');
      card.style.setProperty('--cast-ink', color);
      rail.append(card);
      return card;
    });
    const diagram = document.createElement('div');
    diagram.className = 'excalidraw-cast-pipeline no-export';
    diagram.setAttribute('aria-label', lang('Inference stages', '推理阶段'));
    for (const text of [
      lang('Route', '路由'),
      lang('Prefill', '预填充'),
      lang('Cache', '缓存'),
      lang('Decode', '解码'),
    ]) {
      const node = document.createElement('span');
      node.textContent = text;
      diagram.append(node);
    }

    const mermaid = document.createElement('div');
    mermaid.className = 'excalidraw-mermaid-sketch no-export';
    mermaid.dataset.testid = 'excalidraw-mermaid-sketch';
    mermaid.hidden = true;

    const stage: Stage = {
      svg,
      host,
      layer,
      ink,
      cast,
      castImgs: cast.map((el) => el.querySelector('img')),
      notes,
      arrows,
      points: [],
      frontier: [],
      seriesTracks: [],
      cachedLineLabelRects: [],
      cachedSamplePool: [],
      lastRobotSyncAt: 0,
      resting: [],
      actorScreenPos: [
        { x: 0, y: 0 },
        { x: 0, y: 0 },
        { x: 0, y: 0 },
        { x: 0, y: 0 },
      ],
      actorSeriesKey: [undefined, undefined, undefined, undefined],
      scrollAtRefresh: { x: 0, y: 0 },
      collabPhase: 0,
      stickBurstUntil: 0,
      robotSkepticalUntil: 0,
      lastPulseAt: 0,
      pulseTurn: 0,
      caption,
      toast,
      diagram,
      mermaid,
      rail,
      railNotes,
      metric: '',
      legend: '',
      dateSig: '',
      scene: '',
      baselineKey: '',
      baselineCount: 0,
      wasZoomed: false,
      emptyZoom: false,
      restoringFrontierUntil: 0,
      lastCanvasSig: '',
      isUndoingLegend: false,
      lastPinModelKey: '',
      tail: [],
      wheelAt: 0,
      ready: false,
      traces: new Map(),
    };

    if (svg.matches(primaryCanvasChartSelector)) {
      stage.setPieces = createBoardSetPieces({
        layer,
        reduced,
        onStatus: (message, cue) => note(stage, message, cue, true),
        onUndoLegendShortcut: () => undoLastLegendFilter(stage),
        getCastObstacles: () => getCastObstacleRects(stage),
        getRobotScreenState: () => {
          const pos = stage.actorScreenPos[1];
          if (!pos || (pos.x === 0 && pos.y === 0)) return undefined;
          return {
            x: pos.x,
            y: pos.y,
            half: actualActorSize() / 2,
            skeptical: performance.now() < stage.robotSkepticalUntil,
          };
        },
        onOverlayLayoutChanged: () => {
          if (!disposed && !stage.emptyZoom && stage.box && stage.points.length > 0) {
            repositionCastClearOfOverlays(stage);
          }
        },
      });
    }

    host.append(layer);
    const afterNodes: HTMLElement[] = stage.setPieces
      ? [
          toast,
          stage.setPieces.toolbar,
          stage.setPieces.overflowStripEl,
          stage.setPieces.t2dBarEl,
          stage.setPieces.phoneJumpEl,
          stage.setPieces.reviewThreadEl,
          diagram,
          mermaid,
          caption,
          rail,
        ]
      : [toast, diagram, caption, rail];
    const dock = document.createElement('div');
    dock.className = 'excalidraw-stage-dock no-export';
    const dockVariant = stage.setPieces ? 'primary' : 'secondary';
    dock.dataset.dockVariant = dockVariant;
    dock.append(...afterNodes);
    stage.dock = dock;
    if (host.closest('figure')) {
      const anchor = findAfterChartAndLegendAnchor(host);
      const dockParent = anchor.parentElement ?? host;
      dockParent.dataset.excalidrawDockMounted = dockVariant;
      stage.dockHost = dockParent;
      anchor.after(dock);
    } else {
      host.dataset.excalidrawDockMounted = dockVariant;
      stage.dockHost = host;
      host.append(dock);
    }

    stages.set(svg, stage);
    return stage;
  }

  function getCastObstacleRects(stage: Stage): Rect[] {
    if (!stage.box || stage.layer.hidden || stage.emptyZoom) return [];
    const size = actualActorSize();
    const half = size / 2;
    const dx = window.scrollX - stage.scrollAtRefresh.x;
    const dy = window.scrollY - stage.scrollAtRefresh.y;
    const out: Rect[] = [];
    for (let i = 0; i < stage.cast.length; i++) {
      const pos = stage.actorScreenPos[i];
      if (!pos || (pos.x === 0 && pos.y === 0)) continue;
      const sx = pos.x - dx;
      const sy = pos.y - dy;
      out.push({
        left: sx - half,
        top: sy - half,
        right: sx + half,
        bottom: sy + half,
      });
      if (i >= 2) {
        const flagEl = stage.cast[i]?.querySelector<HTMLElement>('[data-collab-flag], span');
        const liveFlagRect = flagEl?.getBoundingClientRect();
        if (liveFlagRect && liveFlagRect.width > 2 && liveFlagRect.height > 2) {
          out.push({
            left: liveFlagRect.left,
            top: liveFlagRect.top,
            right: liveFlagRect.right,
            bottom: liveFlagRect.bottom,
          });
        } else {
          const side =
            (stage.cast[i]?.dataset.flagSide as 'right' | 'left' | 'above' | undefined) ?? 'right';
          out.push(computeCollabFlagRect(sx, sy, size, i, side));
        }
      }
    }
    return out;
  }

  function placeCastActor(
    stage: Stage,
    box: Bounds,
    actorIndex: number,
    desired: { x: number; y: number; nearest: RichPoint },
    candidates: { x: number; y: number; nearest: RichPoint }[],
    placedRects: Rect[],
    placedCenters: { x: number; y: number }[],
    protectedRects: Rect[],
  ): { cx: number; cy: number; flagSide: 'right' | 'left' | 'above'; anchor: RichPoint } {
    const size = actualActorSize();
    const half = size / 2;
    const width = box.right - box.left;
    const minSepPx = 34;
    const lineLabelRects = stage.cachedLineLabelRects;
    const toActorCoords = (px: number, py: number) => ({
      cx: clamp(px, box.left + 2, box.right - 2),
      cy: clamp(py - half + 1, box.top - half + 2, box.bottom - half),
    });

    const evalPoint = (pt: { x: number; y: number; nearest: RichPoint }, distPenalty: number) => {
      const { cx, cy } = toActorCoords(pt.x, pt.y);
      const footDist = Math.hypot(cx - pt.x, cy + half - pt.y);
      const edgeOverflow = Math.max(0, box.left + half - cx) + Math.max(0, cx + half - box.right);
      const spriteRect: Rect = {
        left: cx - half,
        top: cy - half,
        right: cx + half,
        bottom: cy + half,
      };
      let protSprite = 0;
      for (const pr of protectedRects) {
        protSprite += rectIntersectsArea(spriteRect, pr, 3);
      }
      let softCrowding = 0;
      const midPad = size * 0.32;
      const midLeft = cx - midPad;
      const midRight = cx + midPad;
      const midTop = cy - midPad;
      const midBottom = cy + midPad;
      for (const sp of stage.points) {
        if (sp.x > midLeft && sp.x < midRight && sp.y > midTop && sp.y < midBottom) {
          softCrowding += 350;
        }
      }
      for (const lr of lineLabelRects) {
        const iw = Math.min(lr.right, midRight) - Math.max(lr.left, midLeft);
        const ih = Math.min(lr.bottom, midBottom) - Math.max(lr.top, midTop);
        const lArea = (lr.right - lr.left) * (lr.bottom - lr.top);
        if (iw > 0 && ih > 0 && lArea > 0 && (iw * ih) / lArea > 0.22) {
          softCrowding += 2_200;
        }
      }
      let peerSprite = 0;
      for (const pl of placedRects) {
        peerSprite += rectIntersectsArea(spriteRect, pl, 2);
      }
      let minPeerDist = Infinity;
      for (const pc of placedCenters) {
        const pd = Math.hypot(cx - pc.x, cy - pc.y);
        if (pd < minPeerDist) minPeerDist = pd;
      }
      const sepPenalty = minPeerDist < minSepPx ? (minSepPx - minPeerDist) * 250_000 : 0;
      const pinKeepoutPenalty =
        actorIndex !== 2 && stage.pin
          ? (() => {
              const dp = Math.hypot(pt.x - stage.pin.x, pt.y - stage.pin.y);
              const dc = Math.hypot(cx - stage.pin.x, cy + half - stage.pin.y);
              const md = Math.min(dp, dc);
              return md < minSepPx ? (minSepPx - md) * 220_000 : 0;
            })()
          : 0;
      const seatPenalty =
        (footDist > 3.2 ? footDist * 2_500_000 : footDist * 18) +
        edgeOverflow * 25 +
        softCrowding +
        sepPenalty +
        pinKeepoutPenalty;

      if (actorIndex < 2) {
        return {
          cx,
          cy,
          footDist,
          flagSide: 'right' as const,
          anchor: pt.nearest,
          spriteRect,
          flagRect: null as Rect | null,
          protArea:
            protSprite + (footDist > 3.2 || sepPenalty > 0 || pinKeepoutPenalty > 0 ? 1 : 0),
          score: protSprite * 1_000_000 + peerSprite * 2_000 + seatPenalty + distPenalty,
        };
      }

      const preferLeft = cx > box.left + width * 0.52;
      const sideOrder: ('right' | 'left' | 'above')[] = preferLeft
        ? ['left', 'above', 'right']
        : ['right', 'above', 'left'];

      let bestFlagSide: 'right' | 'left' | 'above' = sideOrder[0]!;
      let bestFlagRect: Rect = computeCollabFlagRect(cx, cy, size, actorIndex, bestFlagSide);
      let bestFlagProt = Infinity;
      let bestFlagScore = Infinity;

      for (let sIdx = 0; sIdx < sideOrder.length; sIdx++) {
        const side = sideOrder[sIdx]!;
        const fr = computeCollabFlagRect(cx, cy, size, actorIndex, side);
        const outLeft = Math.max(0, box.left + 2 - fr.left);
        const outRight = Math.max(0, fr.right - (box.right - 2));
        const outTop = Math.max(0, box.top + 2 - fr.top);
        const outBottom = Math.max(0, fr.bottom - (box.bottom - 2));
        const clipArea = (outLeft + outRight) * 16 + (outTop + outBottom) * 40;
        let protFlag = 0;
        for (const pr of protectedRects) {
          protFlag += rectIntersectsArea(fr, pr, 3);
        }
        let peerFlag = 0;
        for (const pl of placedRects) {
          peerFlag += rectIntersectsArea(fr, pl, 2);
        }
        const sideScore =
          (protSprite + protFlag) * 1_000_000 +
          clipArea * 50_000 +
          (peerSprite + peerFlag) * 2_000 +
          seatPenalty +
          sIdx * 8;
        if (sideScore < bestFlagScore) {
          bestFlagScore = sideScore;
          bestFlagSide = side;
          bestFlagRect = fr;
          bestFlagProt =
            protSprite +
            protFlag +
            clipArea +
            (footDist > 3.2 || sepPenalty > 0 || pinKeepoutPenalty > 0 ? 1 : 0);
        }
      }

      return {
        cx,
        cy,
        footDist,
        flagSide: bestFlagSide,
        anchor: pt.nearest,
        spriteRect,
        flagRect: bestFlagRect,
        protArea: bestFlagProt,
        score: bestFlagScore + distPenalty,
      };
    };

    let best = evalPoint(desired, 0);
    if (
      best.protArea > 0 ||
      best.footDist > 3.2 ||
      placedRects.some((pl) => rectIntersectsArea(best.spriteRect, pl, 2) > 0)
    ) {
      for (const cand of candidates) {
        const d = Math.hypot(cand.x - desired.x, cand.y - desired.y) * 0.35;
        const next = evalPoint(cand, d);
        if (next.score < best.score) {
          best = next;
          if (best.protArea === 0 && best.footDist <= 3.2 && d < 36) break;
        }
      }
    }

    placedRects.push(best.spriteRect);
    placedCenters.push({ x: best.cx, y: best.cy });
    if (best.flagRect) placedRects.push(best.flagRect);
    return {
      cx: best.cx,
      cy: best.cy,
      flagSide: best.flagSide,
      anchor: best.anchor,
    };
  }

  function buildTrackSamplePool(stage: Stage): { x: number; y: number; nearest: RichPoint }[] {
    const out: { x: number; y: number; nearest: RichPoint }[] = [];
    const box = stage.box;
    const inSafePlot = (x: number, y: number) =>
      !box || (x >= box.left + 4 && x <= box.right - 4 && y >= box.top + 3 && y <= box.bottom - 2);
    const denseSteps = 32;
    for (const tr of stage.seriesTracks) {
      if (tr.length === 0) continue;
      if (tr.length === 1) {
        if (inSafePlot(tr[0]!.x, tr[0]!.y)) {
          out.push({ x: tr[0]!.x, y: tr[0]!.y, nearest: tr[0]! });
        }
        continue;
      }
      for (let i = 0; i <= denseSteps; i++) {
        const s = samplePolyline(tr, i / denseSteps);
        if (inSafePlot(s.x, s.y)) {
          out.push({ x: s.x, y: s.y, nearest: s.nearest });
        }
      }
    }
    for (const p of stage.points) {
      if (inSafePlot(p.x, p.y)) {
        out.push({ x: p.x, y: p.y, nearest: p });
      }
    }
    if (out.length === 0) {
      for (const p of stage.points) {
        out.push({ x: p.x, y: p.y, nearest: p });
      }
    }
    return out;
  }

  let lastUndoAt = 0;

  function undoLastLegendFilter(stage: Stage): { didUndo: boolean; label?: string } | undefined {
    const scope = chartRootOf(stage.svg, stage.host);
    const prev = stage.undoLegendState;
    const live = captureLegendState(scope);
    if (!prev || prev.ids.length === 0 || live.ids.length === 0) return { didUndo: false };
    const differs =
      prev.ids.length === live.ids.length
        ? prev.checked.some((val, idx) => val !== live.checked[idx])
        : true;
    if (!differs) return { didUndo: false };

    const activeEl = document.activeElement instanceof HTMLElement ? document.activeElement : null;
    const activeId = activeEl?.id ?? '';
    const restoredCount = prev.checked.filter(Boolean).length;
    const label = prev.allChecked
      ? lang(`all ${prev.ids.length} series`, `全部 ${prev.ids.length} 组序列`)
      : lang(
          `${restoredCount}/${prev.ids.length} series`,
          `${restoredCount}/${prev.ids.length} 组序列`,
        );

    stage.isUndoingLegend = true;
    lastUndoAt = performance.now();
    try {
      if (prev.allChecked) {
        const resetBtn = scope.querySelector<HTMLButtonElement>(
          '[data-testid="scatter-reset-filter"]:not([disabled])',
        );
        if (resetBtn) {
          resetBtn.click();
        } else {
          for (let i = 0; i < live.ids.length; i++) {
            if (!live.checked[i] && live.ids[i]) {
              const el = document.querySelector(`#${CSS.escape(live.ids[i]!)}`);
              if (el instanceof HTMLInputElement) el.click();
            }
          }
        }
      } else {
        for (let i = 0; i < prev.ids.length; i++) {
          const id = prev.ids[i];
          if (!id) continue;
          const el = document.querySelector(`#${CSS.escape(id)}`);
          if (el instanceof HTMLInputElement && el.checked !== prev.checked[i]) {
            el.click();
          }
        }
      }
      stage.lastLegendState = prev;
      stage.undoLegendState = undefined;
    } finally {
      stage.isUndoingLegend = false;
    }

    const restoreFocus = () => {
      if (activeId) {
        const byId = document.querySelector(`#${CSS.escape(activeId)}`);
        if (byId instanceof HTMLElement) {
          byId.focus({ preventScroll: true });
          return;
        }
      }
      if (activeEl?.isConnected) {
        activeEl.focus({ preventScroll: true });
      }
    };
    restoreFocus();
    requestAnimationFrame(restoreFocus);
    queue();
    scheduleSettleDraws();
    return { didUndo: true, label };
  }

  function clearExtraTimers() {
    for (const id of extraTimers) {
      window.clearTimeout(id);
    }
    extraTimers.clear();
  }

  function scheduleSettleDraws() {
    clearExtraTimers();
    const inHydration = performance.now() - mountedAt < 1650;
    for (const ms of inHydration ? [320, 720] : [220, 560, 960]) {
      scheduleExtraDraw(ms);
    }
  }
  function repositionCastClearOfOverlays(stage: Stage) {
    const box = stage.box;
    if (!box || stage.emptyZoom || stage.points.length === 0 || stage.seriesTracks.length === 0) {
      return;
    }
    const size = actualActorSize();
    const half = size / 2;
    const points = stage.points;
    const frontier = stage.frontier;
    const width = box.right - box.left;
    const height = box.bottom - box.top;
    const centre = makeSyntheticPoint(box.left + width / 2, box.top + height / 2);
    const lowerBetter = isLowerBetterYMetric(stage.metric.split(' · ')[0] || '');
    const highest = pickBestYPoint(points, lowerBetter) ?? points[0] ?? centre;
    const widest = frontier.at(-1) ?? points.at(-1) ?? highest;
    const newest =
      points.reduce<RichPoint | undefined>(
        (max, p) => (Number.isFinite(p.date) && (!max || p.date! > max.date!) ? p : max),
        undefined,
      ) ?? widest;
    const knee =
      frontier.length > 2
        ? frontier
            .slice(1, -1)
            .reduce((best, curr) =>
              bend(curr, highest, widest) > bend(best, highest, widest) ? curr : best,
            )
        : (frontier[0] ?? highest);

    const trackA = stage.seriesTracks[0]!;
    const trackB = stage.seriesTracks[1] ?? trackA;
    const trackC = stage.seriesTracks[2] ?? trackB;
    const s0 =
      trackA.length > 1 ? samplePolyline(trackA, 0.35) : { x: knee.x, y: knee.y, nearest: knee };
    const s1 =
      trackB.length > 1
        ? samplePolyline(trackB, 0.62)
        : { x: widest.x, y: widest.y, nearest: widest };
    const s2 = stage.pin
      ? { x: stage.pin.x, y: stage.pin.y, nearest: stage.pin }
      : trackA.length > 1
        ? samplePolyline(trackA, 0.14)
        : { x: highest.x, y: highest.y, nearest: highest };
    const s3 =
      trackC.length > 1
        ? samplePolyline(trackC, 0.78)
        : { x: newest.x, y: newest.y, nearest: newest };

    const desiredAnchors = [s0, s1, s2, s3];
    const activePoseNow = stage.setPieces?.getActiveActorPose(performance.now()) ?? null;
    const robotReaction = stage.setPieces?.getRobotReactionState();
    const protectedRects = stage.setPieces?.getProtectedScreenRects() ?? [];
    const samplePool =
      stage.cachedSamplePool.length > 0 ? stage.cachedSamplePool : buildTrackSamplePool(stage);
    const placedRects: Rect[] = [];
    const placedCenters: { x: number; y: number }[] = [];

    const placementOrder = stage.pin ? [2, 1, 0, 3] : [0, 1, 2, 3];
    const assignedPoints: RichPoint[] = Array.from({ length: 4 });
    stage.stickBurstUntil = 0;

    for (const i of placementOrder) {
      const des = desiredAnchors[i]!;
      const prevPos = stage.actorScreenPos[i];
      const prevSeries = stage.actorSeriesKey[i];
      const poseForActor = activePoseNow?.actorIndex === i ? activePoseNow : null;
      const desiredTarget =
        poseForActor &&
        (!stage.pin ||
          i === 2 ||
          Math.hypot(poseForActor.x - stage.pin.x, poseForActor.y - stage.pin.y) >= 34)
          ? samplePool.length > 0
            ? samplePool.reduce((best, cand) =>
                dist(cand, poseForActor) < dist(best, poseForActor) ? cand : best,
              )
            : {
                x: poseForActor.x,
                y: poseForActor.y,
                nearest: makeSyntheticPoint(poseForActor.x, poseForActor.y),
              }
          : des;
      const placed = placeCastActor(
        stage,
        box,
        i,
        desiredTarget,
        samplePool,
        placedRects,
        placedCenters,
        protectedRects,
      );
      if (
        prevSeries &&
        prevPos &&
        (prevPos.x !== 0 || prevPos.y !== 0) &&
        !points.some((p) => p.hwKey === prevSeries)
      ) {
        const oldFoot = { x: prevPos.x, y: prevPos.y + half - 1 };
        const newFoot = { x: placed.cx, y: placed.cy + half - 1 };
        if (Math.hypot(newFoot.x - oldFoot.x, newFoot.y - oldFoot.y) >= 6) {
          const mid = {
            x: (oldFoot.x + newFoot.x) * 0.5,
            y: Math.min(oldFoot.y, newFoot.y) - 18,
          };
          trace(stage, [oldFoot, mid, newFoot], 'excalidraw-cast-hop-arrow', 2800);
          stage.layer.dataset.lastCastHop = `${prevSeries}->${placed.anchor.hwKey}`;
        }
      }
      stage.actorSeriesKey[i] = placed.anchor.hwKey;
      const chosenPoint = makeSyntheticPoint(placed.cx, placed.cy);
      stage.actorScreenPos[i] = { x: placed.cx, y: placed.cy };
      stage.cast[i]!.dataset.skating = String(!reduced.matches && !contrast.matches);
      stage.cast[i]!.style.transform =
        `translate3d(${(placed.cx - box.left - half).toFixed(1)}px,${(placed.cy - box.top - half).toFixed(1)}px,0)`;
      if (stage.castImgs[i]) {
        const img = stage.castImgs[i]!;
        let nextSprite = poseForActor?.sprite;
        if (!nextSprite && i === 1 && robotReaction?.poseSprite) {
          nextSprite = robotReaction.poseSprite;
        } else if (i === 1 && robotReaction?.mood === 'shrug-tie') {
          nextSprite = 'robot-worry.webp';
        } else if (i === 0 && robotReaction?.stickShrug) {
          nextSprite = 'stick-shrug.webp';
        } else if (!nextSprite && i === 0) {
          nextSprite = 'stick-ready.webp';
        }
        if (nextSprite && !img.src.endsWith(nextSprite)) {
          img.src = `${art}${nextSprite}`;
        }
      }
      if (i >= 2) {
        stage.cast[i]!.dataset.flagSide = placed.flagSide;
      }
      const footPt = { x: placed.cx, y: placed.cy + half - 1 };
      stage.arrows[i]!.setAttribute(
        'd',
        pathD(
          [
            footPt,
            { x: (footPt.x + placed.anchor.x) / 2, y: (footPt.y + placed.anchor.y) / 2 },
            placed.anchor,
          ],
          box,
        ),
      );
      assignedPoints[i] = chosenPoint;
    }
    stage.resting = assignedPoints;
  }

  function syncLasso(stage: Stage, box: Bounds, points: RichPoint[]) {
    const modelKey =
      document.querySelector('[data-testid="model-selector"]')?.textContent?.trim() ??
      location.search;
    if (stage.lastPinModelKey && stage.lastPinModelKey !== modelKey) {
      stage.lastCommittedPin = undefined;
    }
    stage.lastPinModelKey = modelKey;

    const ring = stage.svg.querySelector('[data-testid="chart-pin-ring"]');
    const lasso = stage.ink.querySelector('.excalidraw-cast-lasso');
    if (!ring) {
      lasso?.remove();
      if (stage.pin) {
        stage.pin = undefined;
        stage.setPieces?.setPinnedPoint(undefined);
      }
      return;
    }
    const rect = ring.getBoundingClientRect();
    if (!rect.width || !rect.height) return;
    const dxScroll = window.scrollX - stage.scrollAtRefresh.x;
    const dyScroll = window.scrollY - stage.scrollAtRefresh.y;
    const x = rect.left + rect.width / 2 + dxScroll;
    const y = rect.top + rect.height / 2 + dyScroll;
    if (x < box.left - 4 || x > box.right + 4 || y < box.top - 4 || y > box.bottom + 4) {
      lasso?.remove();
      stage.setPieces?.setPinnedPoint(undefined);
      return;
    }
    const target = makeSyntheticPoint(x, y);
    let point: RichPoint = target;
    let bestD = 12;
    for (const candidate of points) {
      const d = dist(candidate, target);
      if (d < bestD) {
        bestD = d;
        point = candidate;
      }
    }
    const previous = stage.pin;
    const prevCommit = stage.lastCommittedPin;
    const changed = !isSameRichPoint(previous, point);

    stage.pin = point;
    stage.setPieces?.setPinnedPoint(point);

    if (changed) {
      const pairPrev = previous && !isSameRichPoint(previous, point) ? previous : prevCommit;
      if (pairPrev && !isSameRichPoint(pairPrev, point) && stage.setPieces) {
        const minX = Math.min(pairPrev.x, point.x) - 1.5;
        const maxX = Math.max(pairPrev.x, point.x) + 1.5;
        const minY = Math.min(pairPrev.y, point.y) - 1.5;
        const maxY = Math.max(pairPrev.y, point.y) + 1.5;
        const spanCluster = points.filter(
          (p) => p.x >= minX && p.x <= maxX && p.y >= minY && p.y <= maxY,
        );
        stage.setPieces.triggerGroupSelection(
          spanCluster.length >= 2 ? spanCluster : [pairPrev, point],
          'pair',
        );
      } else {
        note(
          stage,
          lang(
            `Arch_Reviewer: Bound elbow arrow + lasso on ${point.name || 'this measurement'}.`,
            `Arch_Reviewer：已绑定肘形箭头并套索选中${point.name || '这条观测'}。`,
          ),
          'mark',
          true,
        );
      }
      stage.lastCommittedPin = point;
      stage.setPieces?.syncActiveMomentCaption();
    }
    const u = x - box.left;
    const v = y - box.top;
    const path = `M${u - 13} ${v - 11}q13-3 26 0l-1 23q-13 2-25-1z M${u - 16} ${v - 14}h6v6h-6z M${u + 10} ${v - 14}h6v6h-6z M${u + 10} ${v + 9}h6v6h-6z M${u - 16} ${v + 9}h6v6h-6z`;
    if (!lasso || lasso.getAttribute('d') !== path)
      (lasso ?? newPath(stage.ink, 'excalidraw-cast-lasso')).setAttribute('d', path);
  }

  function refresh(stage: Stage) {
    const { svg, layer, host } = stage;
    const measures = svg.getBoundingClientRect();
    const box = plotBounds(svg) ?? {
      left: measures.left + 28,
      right: measures.right - 8,
      top: measures.top + 8,
      bottom: measures.bottom - 33,
    };
    const width = box.right - box.left;
    const height = box.bottom - box.top;
    if (width < 100 || height < 85) return;
    const frame = host.getBoundingClientRect();
    const previousBox = stage.box;
    stage.box = box;
    layer.style.left = `${box.left - frame.left + host.scrollLeft}px`;
    layer.style.top = `${box.top - frame.top + host.scrollTop}px`;
    layer.style.width = `${width}px`;
    layer.style.height = `${height}px`;
    stage.ink.setAttribute('viewBox', `0 0 ${width} ${height}`);
    const scope = chartRootOf(svg, host);
    if (stage.setPieces && host.closest('figure')) {
      const anchor = findAfterChartAndLegendAnchor(host);
      if (
        anchor !== host &&
        Boolean(
          anchor.compareDocumentPosition(stage.setPieces.toolbar) &
          Node.DOCUMENT_POSITION_PRECEDING,
        )
      ) {
        anchor.after(
          stage.toast,
          stage.setPieces.toolbar,
          stage.setPieces.overflowStripEl,
          stage.setPieces.reviewThreadEl,
          stage.diagram,
          stage.mermaid,
          stage.caption,
          stage.rail,
        );
      }
    }
    syncOnionContextFromChart(svg, scope);

    const liveLegendState = captureLegendState(scope);
    const suppressUndoRecord = performance.now() - lastUndoAt < 900;
    if (!stage.isUndoingLegend && liveLegendState.ids.length > 0) {
      if (
        !suppressUndoRecord &&
        stage.lastLegendState &&
        stage.lastLegendState.ids.length === liveLegendState.ids.length &&
        stage.lastLegendState.checked.some((v, idx) => v !== liveLegendState.checked[idx])
      ) {
        stage.undoLegendState = stage.lastLegendState;
      }
      stage.lastLegendState = liveLegendState;
    }

    const zoomResetPresent = Boolean(scope.querySelector('[data-testid="zoom-reset-button"]'));
    stage.scrollAtRefresh = { x: window.scrollX, y: window.scrollY };
    const points = read(svg, box);
    if (points.length === 0 && zoomResetPresent) {
      const emptyScene = `empty-zoom:${Math.round(width)}:${Math.round(height)}:${document.documentElement.lang}`;
      syncLasso(stage, box, []);
      stage.emptyZoom = true;
      stage.restoringFrontierUntil = 0;
      stage.layer.hidden = false;
      stage.rail.hidden = true;
      stage.mermaid.hidden = true;
      stage.points = [];
      stage.frontier = [];
      stage.seriesTracks = [];
      stage.cachedLineLabelRects = [];
      stage.cachedSamplePool = [];
      stage.lastCanvasSig = readCanvasSettleSig(svg, box);
      stage.scrollAtRefresh = { x: window.scrollX, y: window.scrollY };
      for (const { expiry } of stage.traces.values()) window.clearTimeout(expiry);
      stage.traces.clear();
      stage.ink.querySelectorAll('path').forEach((p) => p.remove());
      stage.arrows.forEach((a) => a.setAttribute('d', ''));

      const size = actualActorSize();
      const half = size / 2;
      const baseCy = Math.max(box.top + half + 18, box.bottom - half - 2);
      const slots = [0.12, 0.34, 0.6, 0.87];
      const stagedResting: RichPoint[] = slots.map((rx, idx) => {
        const cx = clamp(box.left + width * rx, box.left + half + 4, box.right - half - 4);
        stage.actorScreenPos[idx] = { x: cx, y: baseCy };
        stage.cast[idx]!.dataset.skating = 'false';
        stage.cast[idx]!.style.transform =
          `translate3d(${(cx - box.left - half).toFixed(1)}px,${(baseCy - box.top - half).toFixed(1)}px,0)`;
        if (idx >= 2) {
          stage.cast[idx]!.dataset.flagSide = 'above';
        }
        return makeSyntheticPoint(cx, baseCy);
      });
      stage.resting = stagedResting;
      if (stage.castImgs[0] && !stage.castImgs[0].src.endsWith('stick-shrug.webp')) {
        stage.castImgs[0].src = `${art}stick-shrug.webp`;
      }
      if (stage.castImgs[1] && !stage.castImgs[1].src.endsWith('robot-review.webp')) {
        stage.castImgs[1].src = `${art}robot-review.webp`;
      }
      stage.setPieces?.setEmptyZoom(true, box);
      if (stage.scene !== emptyScene) {
        note(
          stage,
          lang(
            '0 runs in zoom window — hit Reset zoom to return to the frontier.',
            '缩放视窗内 0 条观测 —— 点击重置缩放返回前沿。',
          ),
          undefined,
          false,
        );
        stage.scene = emptyScene;
      }
      return;
    }

    if (points.length > 0 && spectacle?.isConnected) {
      const specText = spectacle.textContent ?? '';
      if (/(?:^|\D)0\s*(?:observations|条观测)/i.test(specText)) {
        window.clearTimeout(spectacleTimer);
        spectacle.remove();
        spectacle = undefined;
      } else if (spectacle.dataset.scene === 'wobble') {
        const sub = spectacle.querySelector('div > span');
        if (sub) {
          sub.textContent = lang(
            `${points.length} ${points.length === 1 ? 'observation' : 'observations'} · re-used, not erased`,
            `${points.length} 条观测 · 重画，不删除`,
          );
        }
      }
    }

    if (stage.emptyZoom) {
      stage.emptyZoom = false;
      stage.restoringFrontierUntil = performance.now() + 3600;
      stage.setPieces?.setEmptyZoom(false);
      if (points.length === 0 && stage.toast) {
        stage.toast.dataset.visible = 'false';
        stage.toast.textContent = '';
      }
    }

    const capNow = stage.caption.textContent ?? '';
    if (
      points.length > 0 &&
      (performance.now() < stage.restoringFrontierUntil ||
        capNow.startsWith('Frontier restored —') ||
        capNow.startsWith('前沿已恢复 ——'))
    ) {
      const restoredCopy = lang(
        `Frontier restored — ${points.length} active ${points.length === 1 ? 'run' : 'runs'} back on the board.`,
        `前沿已恢复 —— ${points.length} 条有效观测重回白板。`,
      );
      if (stage.caption.textContent !== restoredCopy) {
        note(stage, restoredCopy, undefined, true);
      }
      if (
        stage.toast?.dataset.visible === 'true' &&
        (stage.toast.textContent?.startsWith('Frontier restored —') ||
          stage.toast.textContent?.startsWith('前沿已恢复 ——')) &&
        stage.toast.textContent !== restoredCopy
      ) {
        stage.toast.textContent = restoredCopy;
      }
    }

    syncLasso(stage, box, points);
    stage.layer.hidden = points.length === 0;
    if (points.length === 0) {
      stage.rail.hidden = true;
      stage.mermaid.hidden = true;
      stage.scene = '';
      stage.lastCanvasSig = readCanvasSettleSig(svg, box);
      stage.setPieces?.clearScene();
      return;
    }
    const yLabel = yMetricLabelOf(svg);
    const lowerIsBetterY = isLowerBetterYMetric(yLabel);
    const frontier = frontierOf(points, lowerIsBetterY);
    const metric = metrics(svg);
    const legend = readLegendSignature(scope);
    const canvasSig = readCanvasSettleSig(svg, box);
    const svgLabelCount = svg.querySelectorAll(
      '.ll-bg, .point-label, .line-label, .parallelism-label',
    ).length;
    const svgCurveSig = [
      ...svg.querySelectorAll<SVGPathElement>(
        '.roofline-path:not(.no-export), .overlay-roofline-path:not(.no-export), .line-path:not(.no-export), path.line:not(.no-export)',
      ),
    ]
      .filter((el) => {
        if (el.classList.contains('exiting')) return false;
        if (el.getAttribute('visibility') === 'hidden' || el.getAttribute('display') === 'none') {
          return false;
        }
        const op = el.getAttribute('opacity');
        return op === null || Number(op) >= 0.05;
      })
      .map((el) => el.getAttribute('d')?.slice(0, 48) ?? '')
      .join('|');
    const scene = `${location.pathname}:${location.search}:${metric}:${points.length}:${svgLabelCount}:${svgCurveSig}:${canvasSig}:${frontier.map((p) => p.name).join(',')}`;
    if (
      previousBox &&
      Math.abs(previousBox.left - box.left) < 1 &&
      Math.abs(previousBox.top - box.top) < 1 &&
      Math.abs(previousBox.right - box.right) < 1 &&
      Math.abs(previousBox.bottom - box.bottom) < 1 &&
      stage.scene === scene &&
      stage.legend === legend &&
      !stage.erased &&
      points.length === stage.points.length &&
      points.every((p, i) => p.id === stage.points[i]?.id && dist(p, stage.points[i]!) < 1)
    )
      return;

    const centre = makeSyntheticPoint(box.left + width / 2, box.top + height / 2);
    const edge = (rx: number, ry: number): RichPoint =>
      makeSyntheticPoint(box.left + width * rx, box.top + height * ry);

    const highest =
      pickBestYPoint(points, lowerIsBetterY) ?? edge(0.35, lowerIsBetterY ? 0.92 : 0.05);
    const widest = frontier.at(-1) ?? edge(0.95, 0.68);
    const newest = points.reduce<RichPoint | undefined>(
      (max, p) => (Number.isFinite(p.date) && (!max || p.date! > max.date!) ? p : max),
      undefined,
    );
    const knee =
      frontier.length > 2
        ? frontier
            .slice(1, -1)
            .reduce((best, curr) =>
              bend(curr, highest, widest) > bend(best, highest, widest) ? curr : best,
            )
        : (frontier[0] ?? centre);

    const newestTag = newest?.dateStr
      ? lang(`Newest ${newest.dateStr}`, `最新 ${newest.dateStr}`)
      : newest
        ? lang('Newest', '最新')
        : lang('Far edge', '最右观测');
    const leaderRoleTag = lowerIsBetterY
      ? lang('Leader (lowest)', '最优最低')
      : lang('Leader', '最高观测');
    const stickyEntries: [string, boolean][] = [
      [formatStickyText(lang('Frontier knee', '前沿拐点'), knee), false],
      [formatStickyText(lang('Furthest right', '最右观测'), widest), false],
      [formatStickyText('Arch_Reviewer', highest, leaderRoleTag), true],
      [formatStickyText('GPU_Planner', newest ?? widest, newestTag), true],
    ];
    stickyEntries.forEach(([txt, hasDetail], i) => {
      applySticky(stage.notes[i]!, txt, hasDetail);
      stage.notes[i]!.hidden = true;
    });

    const obstacleElements: Element[] = [
      ...svg.querySelectorAll(
        '.ll-bg, .point-label, .line-label, .parallelism-label, .roofline-label, .known-issue-annotation, [data-testid="known-issue-annotation"]',
      ),
      ...scope.querySelectorAll(
        '[data-testid="chart-instructions"], [data-testid="zoom-reset-button"], [data-testid="scatter-reset-filter"]',
      ),
      ...document.querySelectorAll('[data-testid="point-details-panel"]'),
    ];
    const isVisiblyPainted = (el: Element): boolean => {
      let cur: Element | null = el;
      while (cur && cur !== document.body) {
        if ((cur as HTMLElement).hidden) return false;
        const attrOp = cur.getAttribute('opacity');
        if (attrOp !== null && Number(attrOp) < 0.08) return false;
        const attrVis = cur.getAttribute('visibility');
        if (attrVis === 'hidden') return false;
        const attrDisp = cur.getAttribute('display');
        if (attrDisp === 'none') return false;
        const inlineStyle = (cur as HTMLElement).style;
        if (
          inlineStyle &&
          (inlineStyle.display === 'none' ||
            inlineStyle.visibility === 'hidden' ||
            (inlineStyle.opacity !== '' && Number(inlineStyle.opacity) < 0.08))
        ) {
          return false;
        }
        if (cur === svg) break;
        cur = cur.parentElement;
      }
      return true;
    };
    const obstacles: Rect[] = [];
    const nextLineLabelRects: Rect[] = [];
    for (const el of obstacleElements) {
      if (el.closest('.excalidraw-live-cast')) continue;
      if (el.classList.contains('canvas-point-layer') || el.querySelector('.canvas-point-layer')) {
        continue;
      }
      if (!isVisiblyPainted(el)) continue;
      const r = el.getBoundingClientRect();
      if (r.width > 0 && r.height > 0) {
        if (el.classList.contains('ll-bg') && r.width > 4 && r.height > 4) {
          nextLineLabelRects.push({
            left: r.left,
            top: r.top,
            right: r.right,
            bottom: r.bottom,
          });
        }
        obstacles.push({
          left: r.left - 6,
          top: r.top - 6,
          right: r.right + 6,
          bottom: r.bottom + 6,
        });
      }
    }

    const seriesTracks = buildSeriesTracks(svg, box, points);

    stage.seriesTracks = seriesTracks;
    stage.cachedLineLabelRects = nextLineLabelRects;
    stage.scrollAtRefresh = { x: window.scrollX, y: window.scrollY };
    stage.points = points;
    stage.frontier = frontier;
    stage.cachedSamplePool = buildTrackSamplePool(stage);
    stage.lastCanvasSig = canvasSig;
    stage.rail.hidden = false;
    stage.railNotes.forEach((card, i) => {
      const item = stage.notes[i]!;
      card.hidden = false;
      if (card.textContent !== item.title) card.textContent = item.title;
    });

    if (svg.matches(primaryCanvasChartSelector)) {
      renderMermaidSketch(stage, stage.pin ?? knee, Boolean(stage.pin));
    }

    const params = new URLSearchParams(location.search);
    const prevDateBtn =
      scope.querySelector<HTMLElement>(
        '[aria-label="Previous available date"], [aria-label="上一个可用日期"]',
      ) ??
      document.querySelector<HTMLElement>(
        '[aria-label="Previous available date"], [aria-label="上一个可用日期"]',
      );
    const pickerDateText =
      prevDateBtn?.parentElement?.querySelector('span.tabular-nums')?.textContent?.trim() ?? '';
    const runCtxDate =
      pickerDateText ||
      (document
        .querySelector('[data-testid="inference-run-context"], #date-picker')
        ?.textContent?.match(/\d{4}-\d{2}-\d{2}/)?.[0] ??
        '');
    const dateSig =
      params.get('g_rundate') ||
      params.get('i_date') ||
      params.get('date') ||
      params.get('start_date') ||
      runCtxDate ||
      '';
    const legendChanged = stage.legend !== legend;
    const metricChanged = metric !== stage.metric;
    const dateChanged = Boolean(
      stage.ready &&
      !legendChanged &&
      !metricChanged &&
      stage.dateSig &&
      dateSig &&
      dateSig !== stage.dateSig,
    );

    const recentUndo = performance.now() - lastUndoAt < 1800;
    // Snapshot previous frontier / run-date BEFORE updateScene replaces scene!
    if (stage.ready && dateChanged) {
      stage.setPieces?.snapshotOnionSheet(stage.dateSig);
    }
    if (stage.ready && legendChanged && !recentUndo) {
      stage.setPieces?.snapshotGhost(lang('Prev frontier', '先前前沿'), false);
    } else if (stage.ready && metricChanged) {
      stage.setPieces?.snapshotGhost(stage.metric.split(' · ')[0] || 'Prev', true);
    }

    const sceneChanged = !stage.ready || scene !== stage.scene;
    stage.setPieces?.updateScene(
      {
        width,
        height,
        left: box.left,
        top: box.top,
        points,
        frontier,
        knee,
        highest,
        widest,
        newest,
        obstacles,
        lowerIsBetterY,
        yMetricLabel: yLabel,
      },
      sceneChanged,
    );
    stage.setPieces?.syncPhoneJumpPosition(svg);

    repositionCastClearOfOverlays(stage);
    if ((sceneChanged || legendChanged || metricChanged) && extraTimers.size === 0) {
      scheduleExtraDraw(280);
    }

    if (dateChanged && !legendChanged && !metricChanged) {
      stage.setPieces?.triggerOnionSkin('date');
    }

    // Detect zoom-in on real chart data to frame the zoomed cluster with 8 handles
    const baseKey = `${location.pathname}:${location.search}:${metric}:${legend}`;
    if (stage.baselineKey === baseKey) {
      const isZoomedNow =
        zoomResetPresent || (points.length >= 2 && points.length <= stage.baselineCount * 0.85);
      if (isZoomedNow && !stage.wasZoomed && stage.setPieces) {
        stage.setPieces.triggerGroupSelection(
          frontier.length >= 2 ? frontier : points.slice(0, Math.min(6, points.length)),
          'zoom',
        );
      }
      if (!isZoomedNow && points.length > stage.baselineCount) {
        stage.baselineCount = points.length;
      }
      stage.wasZoomed = isZoomedNow;
    } else {
      stage.baselineKey = baseKey;
      stage.baselineCount = points.length;
      stage.wasZoomed = zoomResetPresent;
    }

    stage.diagram.dataset.active = /cache|kv|缓存/i.test(metric)
      ? '2'
      : /ttft|prefill|input (?:token )?(?:throughput|tput)|首|预填充|输入(?: token )?吞吐/i.test(
            metric,
          )
        ? '1'
        : /cost|tco|成本|tokens per \$|每美元/i.test(metric)
          ? 'all'
          : /rate|throughput|tput|tpot|interactivity|吞吐|生成|交互/i.test(metric)
            ? '3'
            : '0';
    const crossed =
      pendingLegendStage === stage && stage.erased ? erasedTrack(stage.erased, points) : [];
    const restored =
      pendingLegendStage === stage && stage.erased ? erasedTrack(points, stage.erased) : [];
    if (stage.ready && (legendChanged || crossed.length > 0 || restored.length > 0)) {
      window.dispatchEvent(new CustomEvent('excalidraw:sketch-count'));
      if (crossed.length === 1) {
        const [p] = crossed;
        trace(
          stage,
          [
            { ...p!, x: p!.x - 9 },
            { ...p!, x: p!.x + 9 },
          ],
          'eraser',
          1900,
        );
      } else if (crossed.length > 1) {
        trace(stage, crossed, 'eraser', 1900);
      } else if (restored.length > 1) {
        trace(stage, restored, 'pen', 1900);
      } else if (restored.length === 1) {
        const [p] = restored;
        trace(
          stage,
          [
            { ...p!, x: p!.x - 9 },
            { ...p!, x: p!.x + 9 },
          ],
          'pen',
          1900,
        );
      }
      if (!recentUndo) {
        if (crossed.length >= 2) {
          stage.setPieces?.notifySeriesEraseOrRestore(crossed, 'erase');
        } else if (restored.length >= 2) {
          stage.setPieces?.notifySeriesEraseOrRestore(restored, 'restore');
        }
        if (!stage.setPieces?.syncActiveMomentCaption(true)) {
          note(
            stage,
            crossed.length > 0
              ? lang(
                  `GPU_Planner: Erase this layer${crossed[0]!.name ? ` (${crossed[0]!.name})` : ''}, not the readings.`,
                  `GPU_Planner：擦掉图层${crossed[0]!.name ? `（${crossed[0]!.name}）` : ''}，别擦掉读数。`,
                )
              : restored.length > 0
                ? lang(
                    `GPU_Planner: Reattached ${restored[0]!.name || 'the layer'} from the sketchbook.`,
                    `GPU_Planner：已从草图本重画并接回${restored[0]!.name ? `（${restored[0]!.name}）` : '图层'}。`,
                  )
                : lang('GPU_Planner: Redraw the selected layers.', 'GPU_Planner：重画已选图层。'),
            crossed.length > 0 ? 'vent' : 'pencil',
            true,
          );
        }
      }
      stage.erased = undefined;
      if (pendingLegendStage === stage) pendingLegendStage = undefined;
    } else if (stage.ready && metricChanged) {
      window.dispatchEvent(new CustomEvent('excalidraw:sketch-count'));
      stage.robotSkepticalUntil = performance.now() + 4500;
      const img = stage.castImgs[1];
      if (img) {
        if (!img.src.endsWith('robot-review.webp')) img.src = `${art}robot-review.webp`;
        if (!reduced.matches) {
          img.animate(
            [
              { transform: 'translateY(0) scale(1)' },
              { transform: 'translateY(-6px) scale(1.08)' },
              { transform: 'translateY(0) scale(1)' },
            ],
            { duration: 420, easing: 'ease-out' },
          );
        }
      }
      stage.diagram.dataset.rebuilt = 'true';
      window.setTimeout(() => {
        delete stage.diagram.dataset.rebuilt;
      }, 1400);
      if (!stage.setPieces?.syncActiveMomentCaption()) {
        note(
          stage,
          lang(
            `Mood robot: Redraw the diagram for ${metric} (Ctrl+Z ghost saved).`,
            `情绪机器人：为「${metric}」重画流程（已保存 Ctrl+Z 残影）。`,
          ),
          'drop',
          true,
        );
      }
    }
    if (sceneChanged && frontier.length > 1) trace(stage, frontier, 'pen');
    if (!stage.ready)
      note(
        stage,
        lang(
          'Live sketch · two local collaborators, one real frontier.',
          '现场草图 · 两个本地协作者，一条真实前沿。',
        ),
      );
    stage.ready = true;
    stage.metric = metric;
    stage.legend = legend;
    stage.dateSig = dateSig || stage.dateSig;
    stage.scene = scene;
  }

  function shiftStageForScroll(stage: Stage) {
    if (!stage.box) return;
    const dx = stage.scrollAtRefresh.x - window.scrollX;
    const dy = stage.scrollAtRefresh.y - window.scrollY;
    if (dx === 0 && dy === 0) return;
    stage.scrollAtRefresh = { x: window.scrollX, y: window.scrollY };
    const seen = new WeakSet<object>();
    const shiftPt = (p: { x: number; y: number } | undefined) => {
      if (!p || seen.has(p)) return;
      seen.add(p);
      p.x += dx;
      p.y += dy;
    };
    const shiftRect = (r: Rect | undefined) => {
      if (!r || seen.has(r)) return;
      seen.add(r);
      r.left += dx;
      r.right += dx;
      r.top += dy;
      r.bottom += dy;
    };
    stage.box = {
      left: stage.box.left + dx,
      right: stage.box.right + dx,
      top: stage.box.top + dy,
      bottom: stage.box.bottom + dy,
    };
    for (const p of stage.points) shiftPt(p);
    for (const p of stage.frontier) shiftPt(p);
    for (const tr of stage.seriesTracks) {
      for (const p of tr) shiftPt(p);
    }
    for (const lr of stage.cachedLineLabelRects) shiftRect(lr);
    for (const s of stage.cachedSamplePool) shiftPt(s);
    if (stage.pin) {
      stage.pin = { ...stage.pin, x: stage.pin.x + dx, y: stage.pin.y + dy };
      seen.add(stage.pin);
    }
    for (const r of stage.resting) shiftPt(r);
    for (const pos of stage.actorScreenPos) shiftPt(pos);
    stage.setPieces?.shiftViewportScroll?.(dx, dy, seen);
  }

  function syncPinOnly() {
    if (disposed || !document.documentElement.classList.contains('excalidraw')) return;
    stages.forEach((stage) => {
      if (!stage.svg.isConnected || !stage.box || stage.points.length === 0) return;
      shiftStageForScroll(stage);
      const prevPinId = stage.pin
        ? `${stage.pin.id ?? stage.pin.name}:${Math.round(stage.pin.x)}`
        : '';
      syncLasso(stage, stage.box, stage.points);
      const nextPinId = stage.pin
        ? `${stage.pin.id ?? stage.pin.name}:${Math.round(stage.pin.x)}`
        : '';
      if (prevPinId !== nextPinId) {
        if (stage.svg.matches(primaryCanvasChartSelector)) {
          const fallback =
            stage.frontier[Math.floor(stage.frontier.length / 2)] ?? stage.points[0]!;
          renderMermaidSketch(stage, stage.pin ?? fallback, Boolean(stage.pin));
        }
        repositionCastClearOfOverlays(stage);
      }
    });
  }

  let pinSyncTimer = 0;
  let pinSyncRaf1 = 0;
  let pinSyncRaf2 = 0;
  function cancelPendingPinSync() {
    window.clearTimeout(pinSyncTimer);
    pinSyncTimer = 0;
    if (pinSyncRaf1) {
      cancelAnimationFrame(pinSyncRaf1);
      pinSyncRaf1 = 0;
    }
    if (pinSyncRaf2) {
      cancelAnimationFrame(pinSyncRaf2);
      pinSyncRaf2 = 0;
    }
  }
  function schedulePinSync(delay = 40) {
    if (disposed || !document.documentElement.classList.contains('excalidraw')) return;
    cancelPendingPinSync();
    // Always yield past two animation frames so stock point-details-panel paints first.
    pinSyncRaf1 = requestAnimationFrame(() => {
      pinSyncRaf1 = 0;
      pinSyncRaf2 = requestAnimationFrame(() => {
        pinSyncRaf2 = 0;
        pinSyncTimer = window.setTimeout(() => {
          pinSyncTimer = 0;
          syncPinOnly();
        }, delay);
      });
    });
  }

  let castAnimFrame = 0;
  let castResumeTimer = 0;
  let quietCastTimer = 0;
  let quietApplyTimer = 0;
  let lastCastTick = 0;
  let lastUserPointerDownAt = 0;

  function quietCastAnimations(durationMs = 820) {
    // Defer DOM dataset mutation past the active click/pin/reset frame so zero style invalidation
    // runs synchronously before the stock panel or scatter restore paints.
    window.clearTimeout(quietApplyTimer);
    quietApplyTimer = window.setTimeout(() => {
      quietApplyTimer = 0;
      if (disposed) return;
      stages.forEach((st) => {
        if (st.layer.dataset.quiet !== '1') st.layer.dataset.quiet = '1';
      });
      if (spectacle && spectacle.dataset.quiet !== '1') {
        spectacle.dataset.quiet = '1';
      }
    }, 240);
    window.clearTimeout(quietCastTimer);
    quietCastTimer = window.setTimeout(
      () => {
        quietCastTimer = 0;
        window.clearTimeout(quietApplyTimer);
        quietApplyTimer = 0;
        stages.forEach((st) => {
          delete st.layer.dataset.quiet;
        });
        if (spectacle) {
          delete spectacle.dataset.quiet;
        }
      },
      Math.max(durationMs, 420),
    );
  }

  function stepCastOnLines(now = performance.now()) {
    castAnimFrame = 0;
    if (
      disposed ||
      !document.documentElement.classList.contains('excalidraw') ||
      document.hidden ||
      reduced.matches ||
      contrast.matches
    )
      return;
    const sinceInteract = now - lastUserPointerDownAt;
    if (sinceInteract < 480) {
      if (!castResumeTimer) {
        castResumeTimer = window.setTimeout(
          () => {
            castResumeTimer = 0;
            if (!disposed && !castAnimFrame) castAnimFrame = requestAnimationFrame(stepCastOnLines);
          },
          Math.max(48, 500 - sinceInteract),
        );
      }
      return;
    }
    if (now - lastCastTick >= 40) {
      lastCastTick = now;
      const size = actualActorSize();
      const half = size / 2;

      stages.forEach((stage) => {
        if (
          stage.svg.isConnected &&
          stage.box &&
          (window.scrollX !== stage.scrollAtRefresh.x || window.scrollY !== stage.scrollAtRefresh.y)
        ) {
          shiftStageForScroll(stage);
        }
        const box = stage.box;
        if (
          !box ||
          stage.emptyZoom ||
          stage.points.length === 0 ||
          stage.layer.hidden ||
          stage.seriesTracks.length === 0
        )
          return;
        const trackA = stage.seriesTracks[0]!;
        const trackB = stage.seriesTracks[1] ?? trackA;
        const trackC = stage.seriesTracks[2] ?? trackB;
        if (trackA.length === 0) return;
        for (const actorEl of stage.cast) {
          actorEl.dataset.skating = 'true';
        }

        const activePose = stage.setPieces?.getActiveActorPose(now) ?? null;
        const protectedRects = stage.setPieces?.getProtectedScreenRects() ?? [];
        const samplePool =
          stage.cachedSamplePool.length > 0 ? stage.cachedSamplePool : buildTrackSamplePool(stage);
        const placedRects: Rect[] = [];
        const placedCenters: { x: number; y: number }[] = [];

        // 0. Stick figure: skates smoothly back-and-forth along trackA (no mid-air jumps)
        if (activePose?.actorIndex === 0 || now >= stage.stickBurstUntil) {
          let s0Desired: { x: number; y: number; nearest: RichPoint };
          let tilt = 0;
          let flip = 1;
          let stickPose = 'stick-ready.webp';

          if (activePose?.actorIndex === 0) {
            const pt = makeSyntheticPoint(activePose.x, activePose.y);
            s0Desired = { x: activePose.x, y: activePose.y, nearest: pt };
            stickPose = activePose.sprite ?? 'stick-ready.webp';
          } else {
            const cycle = ((now * 0.001) % 11) / 11;
            const forward = cycle < 0.52;
            const u = forward ? cycle / 0.52 : 1 - (cycle - 0.52) / 0.48;
            const s = samplePolyline(trackA, u);
            s0Desired = { x: s.x, y: s.y, nearest: s.nearest };
            tilt = (forward ? 1 : -1) * s.slopeDeg * 0.35;
            flip = forward ? 1 : -1;
            if (stage.setPieces?.getRobotReactionState()?.stickShrug || (!forward && u < 0.08)) {
              stickPose = 'stick-shrug.webp';
            }
          }

          const p0 = placeCastActor(
            stage,
            box,
            0,
            s0Desired,
            samplePool,
            placedRects,
            placedCenters,
            protectedRects,
          );
          stage.actorSeriesKey[0] = p0.anchor.hwKey;
          stage.actorScreenPos[0] = { x: p0.cx, y: p0.cy };
          stage.resting[0] = makeSyntheticPoint(p0.cx, p0.cy);
          stage.cast[0]!.style.transform =
            activePose?.actorIndex === 0
              ? `translate3d(${(p0.cx - box.left - half).toFixed(1)}px,${(p0.cy - box.top - half).toFixed(1)}px,0)`
              : `translate3d(${(p0.cx - box.left - half).toFixed(1)}px,${(p0.cy - box.top - half).toFixed(1)}px,0) scaleX(${flip}) rotate(${tilt.toFixed(1)}deg)`;
          const stickImg = stage.castImgs[0];
          if (stickImg && !stickImg.src.endsWith(stickPose)) {
            stickImg.src = `${art}${stickPose}`;
          }
          const foot0 = { x: p0.cx, y: p0.cy + half - 1 };
          stage.arrows[0]!.setAttribute(
            'd',
            pathD(
              [
                foot0,
                { x: (foot0.x + p0.anchor.x) / 2, y: (foot0.y + p0.anchor.y) / 2 + 1 },
                p0.anchor,
              ],
              box,
            ),
          );
        } else if (stage.actorScreenPos[0]) {
          placedRects.push({
            left: stage.actorScreenPos[0].x - half,
            top: stage.actorScreenPos[0].y - half,
            right: stage.actorScreenPos[0].x + half,
            bottom: stage.actorScreenPos[0].y + half,
          });
          placedCenters.push({ x: stage.actorScreenPos[0].x, y: stage.actorScreenPos[0].y });
        }

        // 1. Mood robot: climbs smoothly back-and-forth along trackB with data-bound pose & tilt
        const robotReaction = stage.setPieces?.getRobotReactionState();
        let s1Desired: { x: number; y: number; nearest: RichPoint };
        let rTilt = 0;
        let rBounce = 0;
        let robotPose: string;
        if (activePose?.actorIndex === 1) {
          const pt = makeSyntheticPoint(activePose.x, activePose.y);
          s1Desired = { x: activePose.x, y: activePose.y, nearest: pt };
          robotPose = activePose.sprite ?? robotReaction?.poseSprite ?? 'robot-review.webp';
          if (!reduced.matches) {
            rBounce = Math.sin(now * 0.0052) * 1.1;
          }
        } else {
          const rCycle = ((now * 0.001 + 3.4) % 13) / 13;
          const u = rCycle < 0.5 ? rCycle / 0.5 : 1 - (rCycle - 0.5) / 0.5;
          const s = samplePolyline(trackB, u);
          s1Desired = { x: s.x, y: s.y, nearest: s.nearest };
          rTilt = s.slopeDeg * 0.25 + (robotReaction?.tiltDeg ?? 0) * 0.45;
          if (!reduced.matches) {
            rBounce =
              Math.sin(now * 0.0058) * Math.min(1.1, (robotReaction?.bounceAmp ?? 1) * 0.45);
          }
          if (now < stage.robotSkepticalUntil) {
            robotPose = 'robot-review.webp';
          } else if (robotReaction) {
            robotPose =
              s.atVertex && robotReaction.poseSprite === 'mood-robot.webp'
                ? 'robot-review.webp'
                : robotReaction.poseSprite;
          } else {
            robotPose = s.atVertex ? 'robot-review.webp' : 'mood-robot.webp';
          }
        }
        const p1 = placeCastActor(
          stage,
          box,
          1,
          s1Desired,
          samplePool,
          placedRects,
          placedCenters,
          protectedRects,
        );
        stage.actorSeriesKey[1] = p1.anchor.hwKey;
        stage.actorScreenPos[1] = { x: p1.cx, y: p1.cy };
        stage.resting[1] = makeSyntheticPoint(p1.cx, p1.cy);
        stage.cast[1]!.style.transform =
          activePose?.actorIndex === 1
            ? `translate3d(${(p1.cx - box.left - half).toFixed(1)}px,${(p1.cy - box.top - half + rBounce).toFixed(1)}px,0)`
            : `translate3d(${(p1.cx - box.left - half).toFixed(1)}px,${(p1.cy - box.top - half + rBounce).toFixed(1)}px,0) rotate(${rTilt.toFixed(1)}deg)`;
        const robotImg = stage.castImgs[1];
        if (robotImg && !robotImg.src.endsWith(robotPose)) {
          robotImg.src = `${art}${robotPose}`;
        }
        if (
          now - mountedAt > 1750 &&
          now - stage.lastRobotSyncAt >= 180 &&
          Boolean(stage.pin || stage.hover || now < stage.robotSkepticalUntil)
        ) {
          stage.lastRobotSyncAt = now;
          stage.setPieces?.syncRobotFrame();
        }
        const foot1 = { x: p1.cx, y: p1.cy + half - 1 };
        stage.arrows[1]!.setAttribute(
          'd',
          pathD(
            [foot1, { x: (foot1.x + p1.anchor.x) / 2, y: (foot1.y + p1.anchor.y) / 2 }, p1.anchor],
            box,
          ),
        );

        // 2. Arch_Reviewer cursor: traces trackA or stands on pinned/active point
        let s2Desired: { x: number; y: number; nearest: RichPoint };
        if (activePose?.actorIndex === 2) {
          const pt = makeSyntheticPoint(activePose.x, activePose.y);
          s2Desired = { x: activePose.x, y: activePose.y, nearest: pt };
        } else if (stage.pin) {
          s2Desired = { x: stage.pin.x, y: stage.pin.y, nearest: stage.pin };
        } else {
          const at = 0.5 - 0.5 * Math.cos(now * 0.00082);
          const sA = samplePolyline(trackA, at);
          s2Desired = { x: sA.x, y: sA.y, nearest: sA.nearest };
        }
        const p2 = placeCastActor(
          stage,
          box,
          2,
          s2Desired,
          samplePool,
          placedRects,
          placedCenters,
          protectedRects,
        );
        stage.actorSeriesKey[2] = p2.anchor.hwKey;
        stage.actorScreenPos[2] = { x: p2.cx, y: p2.cy };
        stage.cast[2]!.dataset.flagSide = p2.flagSide;
        stage.cast[2]!.style.transform = `translate3d(${(p2.cx - box.left - half).toFixed(1)}px,${(p2.cy - box.top - half).toFixed(1)}px,0)`;
        stage.arrows[2]!.setAttribute(
          'd',
          pathD([{ x: p2.cx, y: p2.cy + half - 3 }, p2.anchor], box),
        );

        // 3. GPU_Planner cursor: traces trackC (or trackB) in counter-phase
        let s3Desired: { x: number; y: number; nearest: RichPoint };
        if (activePose?.actorIndex === 3) {
          const pt = makeSyntheticPoint(activePose.x, activePose.y);
          s3Desired = { x: activePose.x, y: activePose.y, nearest: pt };
        } else {
          const gt = 0.5 + 0.5 * Math.cos(now * 0.00074 + 1.2);
          const sG = samplePolyline(trackC, gt);
          s3Desired = { x: sG.x, y: sG.y, nearest: sG.nearest };
        }
        const p3 = placeCastActor(
          stage,
          box,
          3,
          s3Desired,
          samplePool,
          placedRects,
          placedCenters,
          protectedRects,
        );
        stage.actorSeriesKey[3] = p3.anchor.hwKey;
        stage.actorScreenPos[3] = { x: p3.cx, y: p3.cy };
        stage.cast[3]!.dataset.flagSide = p3.flagSide;
        stage.cast[3]!.style.transform = `translate3d(${(p3.cx - box.left - half).toFixed(1)}px,${(p3.cy - box.top - half).toFixed(1)}px,0)`;
        stage.arrows[3]!.setAttribute(
          'd',
          pathD([{ x: p3.cx, y: p3.cy + half - 3 }, p3.anchor], box),
        );

        // Emit alternating collaborator laser pulses along the real series lines
        const pulseInterval = stage.lastPulseAt === 0 ? 550 : 2100;
        if (now - stage.lastPulseAt >= pulseInterval) {
          stage.lastPulseAt = now;
          if (stage.pulseTurn === 0) {
            stage.setPieces?.triggerRestingPulse(0, p2.cx, p2.cy, p2.anchor);
            stage.pulseTurn = 1;
          } else {
            stage.setPieces?.triggerRestingPulse(1, p3.cx, p3.cy, p3.anchor);
            stage.pulseTurn = 0;
          }
        }
      });
    }
    castAnimFrame = requestAnimationFrame(stepCastOnLines);
  }

  function checkCanvasSettle() {
    if (
      disposed ||
      !document.documentElement.classList.contains('excalidraw') ||
      document.hidden ||
      contrast.matches ||
      performance.now() - lastUserPointerDownAt < 180 ||
      performance.now() - lastResetClickAt < 380
    )
      return;
    stages.forEach((stage) => {
      if (!stage.svg.isConnected || !stage.box) return;
      const liveBounds = plotBounds(stage.svg) ?? stage.box;
      const sig = readCanvasSettleSig(stage.svg, liveBounds);
      if (sig !== stage.lastCanvasSig) {
        refresh(stage);
      } else if (
        window.scrollX !== stage.scrollAtRefresh.x ||
        window.scrollY !== stage.scrollAtRefresh.y
      ) {
        shiftStageForScroll(stage);
      }
    });
  }

  function syncCollabHeartbeat() {
    window.clearInterval(collabTimer);
    collabTimer = 0;
    cancelAnimationFrame(castAnimFrame);
    castAnimFrame = 0;
    const active = !document.hidden && !reduced.matches && !contrast.matches;
    stages.forEach((stage) => {
      stage.cast.forEach((el) => {
        el.dataset.skating = String(active && !stage.emptyZoom);
      });
    });
    if (!document.hidden && !contrast.matches) {
      collabTimer = window.setInterval(checkCanvasSettle, 900);
    }
    if (active) {
      castAnimFrame = requestAnimationFrame(stepCastOnLines);
    }
  }

  const resize = new ResizeObserver(() => {
    const now = performance.now();
    if (now - lastUserPointerDownAt < 340 || now - lastResetClickAt < 580) {
      const deferTid = window.setTimeout(() => {
        extraTimers.delete(deferTid);
        if (!disposed) queue();
      }, 380);
      extraTimers.add(deferTid);
      return;
    }
    queue();
  });
  function remove(stage: Stage) {
    resize.unobserve(stage.svg);
    for (const { expiry } of stage.traces.values()) window.clearTimeout(expiry);
    window.clearTimeout(stage.laserTimer);
    window.clearTimeout(stage.toastTimer);
    stage.setPieces?.destroy();
    stage.layer.remove();
    stage.toast.remove();
    stage.caption.remove();
    stage.diagram.remove();
    stage.mermaid.remove();
    stage.rail.remove();
    stage.dock?.remove();
    if (stage.dockHost) {
      delete stage.dockHost.dataset.excalidrawDockMounted;
    }
    stage.host.classList.remove('excalidraw-cast-host');
    stages.delete(stage.svg);
  }

  function draw() {
    timer = 0;
    if (
      disposed ||
      !document.documentElement.classList.contains('excalidraw') ||
      document.hidden ||
      contrast.matches
    )
      return;
    stages.forEach((stage) => {
      if (!stage.svg.isConnected) remove(stage);
    });
    for (const svg of document.querySelectorAll<SVGSVGElement>(chartSelector)) {
      if (svg.closest('[id$="-export"], [aria-hidden="true"]')) continue;
      let stage = stages.get(svg);
      if (!stage) {
        stage = create(svg);
        if (stage) {
          resize.observe(svg);
          // Split initial DOM construction and geometry sampling across separate macrotasks.
          scheduleExtraDraw(18);
          continue;
        }
      }
      if (stage) refresh(stage);
    }
    for (const empty of document.querySelectorAll<HTMLElement>(
      '[data-testid="scatter-empty-state"], [data-testid="chart-empty-state"]',
    )) {
      let post = empty.querySelector<HTMLElement>('.excalidraw-empty-review');
      const copy = lang(
        'Arch_Reviewer: We need an observation before this can be a diagram.',
        'Arch_Reviewer：得先有一条观测，才能画这张图。',
      );
      if (post) {
        const span = post.querySelector('span');
        if (span && span.textContent !== copy) {
          span.textContent = copy;
        }
      } else {
        post = document.createElement('p');
        post.className = 'excalidraw-empty-review no-export';
        const icon = document.createElement('img');
        icon.src = `${art}tool-select.webp`;
        icon.alt = '';
        icon.width = 28;
        icon.height = 28;
        icon.dataset.excalidrawSprite = 'arch_reviewer';
        icon.style.cssText =
          'width:28px;height:28px;object-fit:contain;vertical-align:middle;margin-right:6px;opacity:0.96;pointer-events:none;display:inline-block;';
        const span = document.createElement('span');
        span.textContent = copy;
        post.append(icon, span);
        empty.append(post);
        sound('danger');
      }
    }
  }

  let lastResetClickAt = 0;
  let lastPinClickAt = 0;
  let pendingResetZoom: boolean | null = null;
  let resetCounterTimer = 0;
  let resetDrawTimer = 0;
  let recoveryRaf = 0;
  let recoveryPollTimer = 0;

  function hasActiveEmptyRecovery(): boolean {
    if (spectacle?.isConnected) return true;
    for (const stage of stages.values()) {
      if (stage.emptyZoom || performance.now() < stage.restoringFrontierUntil) return true;
      const capText = stage.caption.textContent ?? '';
      if (capText.startsWith('Frontier restored —') || capText.startsWith('前沿已恢复 ——')) {
        return true;
      }
    }
    return false;
  }

  function syncFastRecoveryFrame() {
    recoveryRaf = 0;
    if (disposed || !document.documentElement.classList.contains('excalidraw')) return;
    if (!hasActiveEmptyRecovery()) return;
    const now = performance.now();
    let keepPolling = false;
    stages.forEach((stage) => {
      if (!stage.svg.isConnected) return;
      const capText = stage.caption.textContent ?? '';
      const hasZeroSpec = Boolean(
        spectacle?.isConnected &&
        /(?:^|\D)0\s*(?:observations|条观测)/i.test(spectacle.textContent ?? ''),
      );
      const isWobbleSpec = Boolean(spectacle?.isConnected && spectacle.dataset.scene === 'wobble');
      const inRecovery =
        stage.emptyZoom ||
        hasZeroSpec ||
        isWobbleSpec ||
        now < stage.restoringFrontierUntil ||
        capText.startsWith('Frontier restored —') ||
        capText.startsWith('前沿已恢复 ——');
      if (!inRecovery) return;
      const box = plotBounds(stage.svg) ?? stage.box;
      if (!box) return;
      const n = read(stage.svg, box).length;
      if (n > 0) {
        if (hasZeroSpec && spectacle) {
          window.clearTimeout(spectacleTimer);
          spectacle.remove();
          spectacle = undefined;
        } else if (isWobbleSpec && spectacle) {
          const sub = spectacle.querySelector('div > span');
          if (sub) {
            sub.textContent = lang(
              `${n} ${n === 1 ? 'observation' : 'observations'} · re-used, not erased`,
              `${n} 条观测 · 重画，不删除`,
            );
          }
        }
        const wasEmpty = stage.emptyZoom;
        if (stage.emptyZoom) {
          stage.emptyZoom = false;
          stage.recoveryStartedAt = now;
          stage.restoringFrontierUntil = now + 3600;
          stage.setPieces?.setEmptyZoom(false);
        }
        if (
          wasEmpty ||
          now < stage.restoringFrontierUntil ||
          capText.startsWith('Frontier restored —') ||
          capText.startsWith('前沿已恢复 ——')
        ) {
          const restoredCopy = lang(
            `Frontier restored — ${n} active ${n === 1 ? 'run' : 'runs'} back on the board.`,
            `前沿已恢复 —— ${n} 条有效观测重回白板。`,
          );
          if (stage.caption.textContent !== restoredCopy) {
            stage.caption.textContent = restoredCopy;
            stage.caption.hidden = false;
            if (stage.points.length !== n) {
              scheduleExtraDraw(90);
            }
          }
          if (stage.toast?.dataset.visible === 'true' && stage.toast.textContent !== restoredCopy) {
            stage.toast.textContent = restoredCopy;
          }
          const recStart = stage.recoveryStartedAt ?? now;
          if (now - recStart < 2600) {
            keepPolling = true;
          }
        }
      } else if (stage.emptyZoom) {
        keepPolling = now - lastResetClickAt < 2600;
      }
    });
    if (keepPolling && !recoveryPollTimer) {
      recoveryPollTimer = window.setTimeout(() => {
        recoveryPollTimer = 0;
        syncFastRecoveryFrame();
      }, 75);
    }
  }

  function scheduleFastRecovery() {
    if (!recoveryRaf && hasActiveEmptyRecovery()) {
      recoveryRaf = requestAnimationFrame(syncFastRecoveryFrame);
    }
  }

  let pendingResetCounterSent = false;
  function schedulePendingResetWork(delayCounter = 520, delayDraw = 580) {
    if (pendingResetZoom === null) return;
    window.clearTimeout(resetCounterTimer);
    window.clearTimeout(resetDrawTimer);
    resetCounterTimer = window.setTimeout(() => {
      resetCounterTimer = 0;
      if (disposed || !document.documentElement.classList.contains('excalidraw')) return;
      const zoomFlag = pendingResetZoom ?? false;
      const alreadySent = pendingResetCounterSent;
      pendingResetZoom = null;
      pendingResetCounterSent = false;
      const st = stages.values().next().value;
      resetSketch(st, zoomFlag, alreadySent);
    }, delayCounter);
    resetDrawTimer = window.setTimeout(() => {
      resetDrawTimer = 0;
      if (disposed || !document.documentElement.classList.contains('excalidraw')) return;
      draw();
    }, delayDraw);
  }

  function queue() {
    if (disposed || !document.documentElement.classList.contains('excalidraw')) return;
    const now = performance.now();
    const inHydration = now - mountedAt < 1650;
    const inResetWindow = now - lastResetClickAt < 260 || pendingResetZoom !== null;
    if ((inHydration && stages.size > 0) || inResetWindow) {
      window.clearTimeout(timer);
      timer = window.setTimeout(draw, inResetWindow ? 240 : 180);
      return;
    }
    if (!timer) timer = window.setTimeout(draw, 110);
  }

  function scheduleExtraDraw(ms: number) {
    if (disposed || !document.documentElement.classList.contains('excalidraw')) return;
    const id = window.setTimeout(() => {
      extraTimers.delete(id);
      draw();
    }, ms);
    extraTimers.add(id);
  }

  function inside(stage: Stage, x: number, y: number) {
    if (!stage.box) return false;
    const dx = window.scrollX - stage.scrollAtRefresh.x;
    const dy = window.scrollY - stage.scrollAtRefresh.y;
    const left = stage.box.left - dx;
    const right = stage.box.right - dx;
    const top = stage.box.top - dy;
    const bottom = stage.box.bottom - dy;
    return x >= left && x <= right && y >= top && y <= bottom;
  }

  function move() {
    pointerFrame = 0;
    if (
      disposed ||
      !document.documentElement.classList.contains('excalidraw') ||
      !pointerEvent ||
      pointerEvent.pointerType === 'touch' ||
      performance.now() - lastUserPointerDownAt < 240 ||
      document.hidden ||
      contrast.matches
    )
      return;
    const { clientX: x, clientY: y } = pointerEvent;
    stages.forEach((stage) => {
      const dxScroll = window.scrollX - stage.scrollAtRefresh.x;
      const dyScroll = window.scrollY - stage.scrollAtRefresh.y;
      stage.cast.forEach((actor, idx) => {
        const pos = stage.actorScreenPos[idx];
        const vx = (pos?.x ?? -999) - dxScroll;
        const vy = (pos?.y ?? -999) - dyScroll;
        actor.dataset.duck = String(Math.hypot(vx - x, vy - y) < 46);
      });
      if (!stage.box || !inside(stage, x, y)) {
        stage.hover = undefined;
        stage.setPieces?.setHoveredPoint(undefined);
        stage.laser?.remove();
        stage.laser = undefined;
        stage.tail = [];
        return;
      }
      const current = makeSyntheticPoint(x + dxScroll, y + dyScroll);
      if (!reduced.matches) {
        stage.tail.push(current);
        stage.tail = stage.tail.slice(-9);
        stage.laser ??= newPath(stage.ink, 'excalidraw-laser');
        stage.laser.setAttribute('d', pathD(stage.tail, stage.box));
        window.clearTimeout(stage.laserTimer);
        stage.laserTimer = window.setTimeout(() => {
          stage.laser?.remove();
          stage.laser = undefined;
          stage.tail = [];
        }, 1350);
      }
      stage.setPieces?.recordLaserHoverSample(current.x, current.y);
      stage.setPieces?.maybeHoverCrossover(current.x, current.y);

      let hovered: RichPoint | undefined;
      for (const p of stage.points)
        if (dist(p, current) < 13 && (!hovered || dist(p, current) < dist(hovered, current)))
          hovered = p;
      const newPoint =
        hovered &&
        (!stage.hover ||
          (hovered.id ? hovered.id !== stage.hover.id : dist(hovered, stage.hover) >= 3));
      if (hovered && newPoint) {
        note(
          stage,
          lang(
            `Stick figure: Waiting for the first output${hovered.name ? ` on ${hovered.name}` : ''}… now run!`,
            `火柴人：等待首个输出${hovered.name ? `（${hovered.name}）` : ''}……现在跑！`,
          ),
          'pencil',
        );
        if (!reduced.matches && stage.frontier.length > 1) {
          stage.stickBurstUntil = performance.now() + 1750;
          const rest = stage.resting[0];
          const actor = stage.castImgs[0];
          actor?.getAnimations().forEach((a) => a.cancel());
          if (actor instanceof HTMLImageElement) {
            actor.src = `${art}stick-ready.webp`;
          }
          if (rest && actor instanceof HTMLImageElement) {
            const animation = actor.animate(
              [
                { transform: 'translate(0,0) rotate(0deg)', offset: 0 },
                { transform: 'translate(0,-4px) rotate(-11deg)', offset: 0.38 },
                ...stage.frontier.slice(0, 7).map((p, i, all) => ({
                  transform: `translate(${p.x - rest.x}px,${p.y - rest.y - 23}px) rotate(12deg)`,
                  offset: 0.44 + (0.45 * i) / Math.max(1, all.length - 1),
                })),
                { transform: 'translate(0,0) rotate(0deg)', offset: 1 },
              ],
              { duration: 1700 },
            );
            animation.onfinish = () => {
              actor.src = `${art}stick-shrug.webp`;
            };
          }
        }
      }
      stage.hover = hovered;
      stage.setPieces?.setHoveredPoint(hovered);
    });
  }

  const pointer = (event: PointerEvent) => {
    if (event.pointerType === 'touch') return;
    if (performance.now() - lastUserPointerDownAt < 240) return;
    pointerEvent = event;
    if (!pointerFrame) pointerFrame = requestAnimationFrame(move);
  };

  function resetSketch(stage: Stage | undefined, zoom: boolean, skipCounterEvent = false) {
    const now = performance.now();
    if (now - resetAt < 220) return;
    resetAt = now;
    if (!skipCounterEvent) {
      window.dispatchEvent(new CustomEvent('excalidraw:sketch-count'));
    }
    const liveCount = stage
      ? stage.points.length > 0
        ? stage.points.length
        : stage.box
          ? read(stage.svg, stage.box).length
          : 0
      : 0;
    if (!(zoom && liveCount === 0)) {
      showPage(
        'wobble',
        lang('Redraw the whole board', '重画整张白板'),
        zoom
          ? lang(
              `${liveCount} ${liveCount === 1 ? 'observation' : 'observations'} · re-used, not erased`,
              `${liveCount} 条观测 · 重画，不删除`,
            )
          : lang('Previously filtered layers come back.', '恢复之前筛掉的图层。'),
        stage,
      );
    }
    if (!stage) return;
    const box = stage.box;
    if (box) {
      const outline = [
        makeSyntheticPoint(box.left, box.top),
        makeSyntheticPoint(box.left, box.bottom),
        makeSyntheticPoint(box.right, box.bottom),
        makeSyntheticPoint(box.right, box.top),
        makeSyntheticPoint(box.left, box.top),
      ];
      const strokes = [outline, stage.frontier]
        .filter((pts) => pts.length > 1)
        .map((pts) => pathD(pts, box));
      trace(stage, outline, 'wobble', 3400)?.setAttribute('d', strokes.join(' '));
    }
    if (!stage.setPieces?.syncActiveMomentCaption(true)) {
      note(
        stage,
        zoom
          ? lang(
              'Arch_Reviewer: Undo the zoom; keep the observations.',
              'Arch_Reviewer：撤销缩放，保留观测。',
            )
          : lang(
              'Arch_Reviewer: Bring back the filtered layers.',
              'Arch_Reviewer：恢复筛掉的图层。',
            ),
      );
    }
  }

  function maybeSnapshotPreChangeLegend(target: Element) {
    if (
      !target.closest(
        '[data-slot="chart-legend-wrapper"], .legend-container, [data-testid="chart-legend"]',
      )
    ) {
      return;
    }
    const local = [...stages.values()].find((s) => chartRootOf(s.svg, s.host).contains(target));
    if (!local || local.isUndoingLegend) return;
    const scope = chartRootOf(local.svg, local.host);
    const snap = captureLegendState(scope);
    if (snap.ids.length > 0) {
      local.lastLegendState = snap;
    }
    const box = plotBounds(local.svg) ?? local.box;
    if (box) {
      const prePoints = read(local.svg, box);
      if (prePoints.length > 0) {
        local.erased = prePoints;
      }
    }
  }

  function click(event: MouseEvent) {
    if (!(event.target instanceof Element)) return;
    const target = event.target;
    if (
      target.closest(
        '.excalidraw-plot-island, .excalidraw-t2d-bar, .excalidraw-phone-jump-bar, .excalidraw-review-thread',
      )
    )
      return;
    const local = [...stages.values()].find((s) => chartRootOf(s.svg, s.host).contains(target));
    const first = local ?? stages.values().next().value;
    if (
      local ||
      target.closest(
        '[data-testid="model-selector"], [data-testid="yaxis-metric-selector"], [data-testid="xaxis-metric-selector"], [role="combobox"], [role="option"]',
      )
    ) {
      const dismissTid = window.setTimeout(() => {
        extraTimers.delete(dismissTid);
        if (!disposed) first?.setPieces?.dismissWelcomeHints();
      }, 380);
      extraTimers.add(dismissTid);
    }
    const resetZoom = target.closest('[data-testid="zoom-reset-button"]');
    const resetFilter = target.closest('[data-testid="scatter-reset-filter"]');
    const dateNavBtn = target.closest(
      '[aria-label="Previous available date"], [aria-label="Next available date"], [aria-label="上一个可用日期"], [aria-label="下一个可用日期"]',
    );
    const frameworkChip = target.closest<HTMLElement>(
      '[data-testid^="quick-filter-framework-"], [data-testid^="remove-filter-framework-"]',
    );
    const tableRow = target.closest<HTMLElement>(
      '[data-testid="frontier-points-row"], [data-testid="legend-points-row"], [data-testid="frontier-points-table"] tbody tr, [data-testid="inference-chart-display"] table tbody tr',
    );
    if (resetZoom || resetFilter) {
      lastResetClickAt = performance.now();
      lastUserPointerDownAt = lastResetClickAt;
      quietCastAnimations(920);
      if (castAnimFrame) {
        cancelAnimationFrame(castAnimFrame);
        castAnimFrame = 0;
      }
      window.clearTimeout(castResumeTimer);
      castResumeTimer = window.setTimeout(() => {
        castResumeTimer = 0;
        if (!disposed && !castAnimFrame) castAnimFrame = requestAnimationFrame(stepCastOnLines);
      }, 880);
      clearExtraTimers();
      window.clearTimeout(timer);
      timer = 0;
      pendingResetZoom = Boolean(resetZoom);
      pendingResetCounterSent = false;
      const counterTid = window.setTimeout(() => {
        extraTimers.delete(counterTid);
        if (!disposed && pendingResetZoom !== null && !pendingResetCounterSent) {
          pendingResetCounterSent = true;
          window.dispatchEvent(new CustomEvent('excalidraw:sketch-count'));
        }
      }, 780);
      extraTimers.add(counterTid);
      schedulePendingResetWork(940, 1040);
      if (hasActiveEmptyRecovery() && !recoveryPollTimer) {
        recoveryPollTimer = window.setTimeout(() => {
          recoveryPollTimer = 0;
          syncFastRecoveryFrame();
        }, 60);
      }
    } else if (first && target.closest('[data-testid="export-png-button"]')) {
      first.robotSkepticalUntil = performance.now() + 5500;
      const robotImg = first.castImgs[1];
      if (robotImg && !robotImg.src.endsWith('robot-review.webp')) {
        robotImg.src = `${art}robot-review.webp`;
      }
      if (!first.setPieces?.syncActiveMomentCaption()) {
        note(
          first,
          lang(
            'Mood robot: One clean copy. Keep the doodles here.',
            '情绪机器人：导出干净副本，涂鸦留在白板上。',
          ),
          'stamp',
          true,
          4800,
        );
      }
    } else if (first && dateNavBtn) {
      first.setPieces?.snapshotOnionSheet(first.dateSig || 'prev');
      queue();
      scheduleSettleDraws();
      const tid = window.setTimeout(() => {
        extraTimers.delete(tid);
        if (disposed) return;
        const st = stages.values().next().value;
        if (st) syncOnionContextFromChart(st.svg, chartRootOf(st.svg, st.host));
        st?.setPieces?.triggerOnionSkin('date');
      }, 320);
      extraTimers.add(tid);
    } else if (first && frameworkChip) {
      const tidAttr = frameworkChip.dataset.testid ?? '';
      const fwKey = tidAttr.replace(/^(?:quick-filter|remove-filter)-framework-/, '');
      queue();
      scheduleSettleDraws();
      const tid = window.setTimeout(() => {
        extraTimers.delete(tid);
        if (disposed) return;
        const st = stages.values().next().value;
        st?.setPieces?.triggerLibraryAudit(fwKey || undefined);
      }, 180);
      extraTimers.add(tid);
    } else if (first && tableRow && !target.closest('a, button, input')) {
      const hintText = tableRow.textContent?.trim() ?? '';
      const tid = window.setTimeout(() => {
        extraTimers.delete(tid);
        if (disposed) return;
        const st = local ?? stages.values().next().value;
        st?.setPieces?.triggerSnapGuides(hintText);
      }, 60);
      extraTimers.add(tid);
      queue();
    } else if (
      local &&
      target.closest(
        '[data-slot="chart-legend-wrapper"], .legend-container, [data-testid="chart-legend"]',
      ) &&
      target.closest('label, button, input, [role="switch"], [role="checkbox"]')
    ) {
      pendingLegendStage = local;
      local.erased ??= local.points;
      window.clearTimeout(timer);
      timer = window.setTimeout(draw, 220);
    } else if (local && target.closest(chartSelector)) {
      // Plot clicks pin/unpin a point; sync pin strictly after stock panel's first paint.
      lastPinClickAt = performance.now();
      quietCastAnimations(320);
      schedulePinSync(140);
      const retryTid = window.setTimeout(() => {
        extraTimers.delete(retryTid);
        syncPinOnly();
      }, 280);
      extraTimers.add(retryTid);
    } else if (local) {
      queue();
      scheduleSettleDraws();
    } else if (
      target.closest(
        '[data-testid="model-selector"], [data-testid="yaxis-metric-selector"], [data-testid="xaxis-metric-selector"], [role="combobox"], [role="option"], [role="tab"]',
      )
    ) {
      scheduleSettleDraws();
    }
  }

  function doubleClick(event: MouseEvent) {
    if (!(event.target instanceof Element)) return;
    const chart = event.target.closest(chartSelector);
    if (!(chart instanceof SVGSVGElement)) return;
    const stage = stages.get(chart);
    if (stage && inside(stage, event.clientX, event.clientY)) resetSketch(stage, true);
  }

  let lastTapAt = 0;
  let lastTapX = 0;
  let lastTapY = 0;

  const pointerDown = (event: PointerEvent | TouchEvent) => {
    if (!document.documentElement.classList.contains('excalidraw')) return;
    const isThemeTool =
      event.target instanceof Element &&
      Boolean(
        event.target.closest(
          '.excalidraw-plot-island, .excalidraw-t2d-bar, .excalidraw-phone-jump-bar, .excalidraw-review-thread',
        ),
      );
    if (!isThemeTool) {
      lastUserPointerDownAt = performance.now();
      quietCastAnimations(780);
      if (pointerFrame) {
        cancelAnimationFrame(pointerFrame);
        pointerFrame = 0;
      }
      if (castAnimFrame) {
        cancelAnimationFrame(castAnimFrame);
        castAnimFrame = 0;
      }
      window.clearTimeout(castResumeTimer);
      castResumeTimer = window.setTimeout(() => {
        castResumeTimer = 0;
        if (!disposed && !castAnimFrame) castAnimFrame = requestAnimationFrame(stepCastOnLines);
      }, 780);
      if (pendingResetZoom !== null) {
        schedulePendingResetWork(940, 1040);
        if (hasActiveEmptyRecovery() && !recoveryPollTimer) {
          recoveryPollTimer = window.setTimeout(() => {
            recoveryPollTimer = 0;
            syncFastRecoveryFrame();
          }, 60);
        }
      }
    }
    if (event.target instanceof Element) {
      if (
        event.target.closest(
          '[data-testid="scatter-reset-filter"], [data-testid="zoom-reset-button"], [data-testid="d3-chart-svg"], .dot-hit-area, [data-testid="point-details-close"]',
        )
      ) {
        if (
          event.target.closest('.dot-hit-area, [data-testid="point-details-close"]') ||
          event.target.closest('[data-testid="d3-chart-svg"]')
        ) {
          lastPinClickAt = performance.now();
        }
        if (
          event.target.closest(
            '[data-testid="scatter-reset-filter"], [data-testid="zoom-reset-button"]',
          )
        ) {
          lastResetClickAt = performance.now();
        }
        if (recoveryRaf) {
          cancelAnimationFrame(recoveryRaf);
          recoveryRaf = 0;
        }
        window.clearTimeout(timer);
        timer = 0;
        cancelPendingPinSync();
        clearExtraTimers();
      } else if (
        event.target.closest(
          '[data-testid="chart-legend"], .legend-container, [data-slot="chart-legend-wrapper"]',
        )
      ) {
        maybeSnapshotPreChangeLegend(event.target);
      }
    }
    if ('pointerType' in event && event.pointerType === 'touch' && !isThemeTool) {
      const clientX = event.clientX;
      const clientY = event.clientY;
      const tid = window.setTimeout(() => {
        extraTimers.delete(tid);
        if (
          disposed ||
          !document.documentElement.classList.contains('excalidraw') ||
          reduced.matches ||
          performance.now() - lastUserPointerDownAt < 440
        )
          return;
        const stage = [...stages.values()].find((s) => inside(s, clientX, clientY));
        if (!stage || !stage.box) return;
        const pt = makeSyntheticPoint(clientX, clientY);
        const arc: RichPoint[] = [
          makeSyntheticPoint(pt.x - 18, pt.y + 8),
          pt,
          makeSyntheticPoint(pt.x + 18, pt.y - 8),
        ];
        stage.tail = arc;
        stage.laser ??= newPath(stage.ink, 'excalidraw-laser');
        stage.laser.setAttribute('d', pathD(stage.tail, stage.box));
        window.clearTimeout(stage.laserTimer);
        stage.laserTimer = window.setTimeout(() => {
          stage.laser?.remove();
          stage.laser = undefined;
          stage.tail = [];
        }, 1250);
      }, 480);
      extraTimers.add(tid);
    }
  };

  const preKeyDown = (event: KeyboardEvent) => {
    if (event.key === 'Escape') {
      lastUserPointerDownAt = performance.now();
      if (pendingResetZoom !== null) {
        schedulePendingResetWork(920, 1020);
      }
    }
    if ((event.key === ' ' || event.key === 'Enter') && event.target instanceof Element) {
      maybeSnapshotPreChangeLegend(event.target);
    }
  };

  const pointerUp = (event: PointerEvent) => {
    if (event.pointerType !== 'touch') return;
    if (!(event.target instanceof Element)) return;
    if (event.target.closest('button, a, label, input, .excalidraw-plot-island')) return;
    const stage = [...stages.values()].find((s) => inside(s, event.clientX, event.clientY));
    if (!stage) return;
    const now = performance.now();
    if (
      now - lastTapAt < 380 &&
      Math.hypot(event.clientX - lastTapX, event.clientY - lastTapY) < 34
    ) {
      lastTapAt = 0;
      resetSketch(stage, true);
      return;
    }
    lastTapAt = now;
    lastTapX = event.clientX;
    lastTapY = event.clientY;
  };

  const wheel = (event: WheelEvent) => {
    const stage = [...stages.values()].find((s) => inside(s, event.clientX, event.clientY));
    if (!stage) return;
    stage.setPieces?.dismissWelcomeHints();
    queue();
    scheduleSettleDraws();
    if (performance.now() - stage.wheelAt < 1500) return;
    stage.wheelAt = performance.now();
    note(
      stage,
      lang(
        'GPU_Planner: Re-seat the notes at this scale.',
        'GPU_Planner：按当前比例重新贴好便签。',
      ),
      'pick',
      true,
    );
  };

  const relevant =
    '.zoom-group, .line-path, .roofline-path, .dot-hit-area, .point-label, .line-label, .parallelism-label, [data-slot="chart-legend-wrapper"], .legend-container, [data-testid="chart-legend"], [role="switch"], [data-testid="yaxis-metric-selector"], [data-testid="xaxis-metric-selector"], [data-testid="model-selector"], [data-testid="scatter-empty-state"], [data-testid="chart-empty-state"]';
  const pinRelevant = '[data-testid="chart-pin-ring"], [data-testid="point-details-panel"]';
  const ignoredChrome =
    '[data-chart-tooltip], .excalidraw-live-cast, .excalidraw-cast-caption, .excalidraw-cast-toast, .excalidraw-cast-pipeline, .excalidraw-mermaid-sketch, .excalidraw-cast-note-rail, .excalidraw-empty-review, .excalidraw-plot-island, .excalidraw-t2d-bar, .excalidraw-phone-jump-bar, .excalidraw-review-thread, .excalidraw-overflow-strip, .excalidraw-rough-card-frame';
  const observer = new MutationObserver((records) => {
    if (!document.documentElement.classList.contains('excalidraw')) return;
    const nowObs = performance.now();
    // Fast-path during active Pin/Unpin or Reset burst: zero DOM/selector scanning before stock paint!
    if (
      nowObs - lastPinClickAt < 180 &&
      pendingResetZoom === null &&
      nowObs - lastResetClickAt > 260
    ) {
      schedulePinSync(140);
      return;
    }
    if (
      (nowObs - lastResetClickAt < 260 || pendingResetZoom !== null) &&
      !hasActiveEmptyRecovery()
    ) {
      if (pendingResetZoom !== null) schedulePendingResetWork(920, 1020);
      return;
    }
    let sawChartChange = false;
    let sawPinChange = false;
    for (const r of records) {
      const owner = r.target instanceof Element ? r.target : r.target.parentElement;
      if (owner?.closest(ignoredChrome)) continue;
      if (owner?.closest(pinRelevant)) {
        sawPinChange = true;
        continue;
      }
      if (owner?.closest(relevant)) {
        sawChartChange = true;
        break;
      }
      for (const n of [...r.addedNodes, ...r.removedNodes]) {
        if (!(n instanceof Element)) continue;
        if (n.matches(ignoredChrome)) continue;
        if (n.matches(pinRelevant) || n.querySelector?.(pinRelevant)) {
          sawPinChange = true;
          continue;
        }
        if (n.matches(`${chartSelector},${relevant}`) || n.querySelector?.(chartSelector)) {
          sawChartChange = true;
          break;
        }
      }
      if (sawChartChange) break;
    }
    if (sawChartChange) {
      const now = performance.now();
      if (now - lastPinClickAt < 180 && pendingResetZoom === null && now - lastResetClickAt > 260) {
        schedulePinSync(140);
      } else if (now - lastResetClickAt < 260 || pendingResetZoom !== null) {
        if (pendingResetZoom !== null) schedulePendingResetWork(920, 1020);
      } else if (now - lastUserPointerDownAt < 380) {
        scheduleFastRecovery();
        window.clearTimeout(timer);
        timer = window.setTimeout(draw, 190);
      } else {
        scheduleFastRecovery();
        queue();
        scheduleSettleDraws();
      }
    } else if (sawPinChange) {
      schedulePinSync(140);
    }
  });
  observer.observe(document.body, {
    childList: true,
    subtree: true,
    attributes: true,
    characterData: true,
    attributeFilter: [
      'd',
      'transform',
      'opacity',
      'style',
      'class',
      'data-model',
      'data-state',
      'aria-checked',
    ],
  });

  const onVisibilityChange = () => {
    syncCollabHeartbeat();
    if (!document.hidden) queue();
  };

  let scrollPhoneRaf = 0;
  let scrollPhoneTimer = 0;
  const onScrollSyncPhone = () => {
    if (disposed || window.innerWidth >= 768) return;
    const now = performance.now();
    lastUserPointerDownAt = now;
    if (now - lastResetClickAt < 880 || now - lastPinClickAt < 280) {
      window.clearTimeout(scrollPhoneTimer);
      scrollPhoneTimer = window.setTimeout(() => {
        scrollPhoneTimer = 0;
        if (disposed || window.innerWidth >= 768) return;
        stages.forEach((st) => {
          st.setPieces?.syncPhoneJumpPosition(st.svg);
        });
      }, 240);
      return;
    }
    if (scrollPhoneRaf) return;
    scrollPhoneRaf = requestAnimationFrame(() => {
      scrollPhoneRaf = 0;
      if (disposed || window.innerWidth >= 768) return;
      stages.forEach((st) => {
        st.setPieces?.syncPhoneJumpPosition(st.svg);
      });
    });
  };

  window.addEventListener('pointerdown', pointerDown, { capture: true, passive: true });
  window.addEventListener('touchstart', pointerDown, { capture: true, passive: true });
  window.addEventListener('keydown', preKeyDown, true);
  window.addEventListener('pointerup', pointerUp, { passive: true });
  window.addEventListener('pointermove', pointer, { passive: true });
  window.addEventListener('click', click, true);
  window.addEventListener('dblclick', doubleClick, true);
  window.addEventListener('wheel', wheel, { passive: true });
  window.addEventListener('scroll', onScrollSyncPhone, { passive: true });
  window.addEventListener('resize', queue);
  window.addEventListener('popstate', queue);
  document.addEventListener('visibilitychange', onVisibilityChange);
  reduced.addEventListener('change', syncCollabHeartbeat);
  contrast.addEventListener('change', onVisibilityChange);
  syncCollabHeartbeat();

  // Wait past initial hydration so Strict Mode and route headings settle cleanly.
  const entranceFrame = window.setTimeout(() => {
    if (disposed || !document.documentElement.classList.contains('excalidraw')) return;
    if (showedEntrance || document.hidden || contrast.matches) return;
    showedEntrance = true;
    const [headline, subtitle] = entranceCopyForPage();
    showPage('entrance', headline, subtitle);
  }, 140);
  queue();

  return () => {
    disposed = true;
    observer.disconnect();
    resize.disconnect();
    window.removeEventListener('pointerdown', pointerDown, true);
    window.removeEventListener('touchstart', pointerDown, true);
    window.removeEventListener('keydown', preKeyDown, true);
    window.removeEventListener('pointerup', pointerUp);
    window.removeEventListener('pointermove', pointer);
    window.removeEventListener('click', click, true);
    window.removeEventListener('dblclick', doubleClick, true);
    window.removeEventListener('wheel', wheel);
    window.removeEventListener('scroll', onScrollSyncPhone);
    window.removeEventListener('resize', queue);
    window.removeEventListener('popstate', queue);
    document.removeEventListener('visibilitychange', onVisibilityChange);
    reduced.removeEventListener('change', syncCollabHeartbeat);
    contrast.removeEventListener('change', onVisibilityChange);
    window.clearTimeout(entranceFrame);
    cancelPendingPinSync();
    window.clearTimeout(castResumeTimer);
    window.clearTimeout(quietCastTimer);
    window.clearTimeout(quietApplyTimer);
    window.clearTimeout(scrollPhoneTimer);
    cancelAnimationFrame(recoveryRaf);
    window.clearTimeout(recoveryPollTimer);
    window.clearTimeout(resetCounterTimer);
    window.clearTimeout(resetDrawTimer);
    cancelAnimationFrame(scrollPhoneRaf);
    cancelAnimationFrame(pointerFrame);
    cancelAnimationFrame(castAnimFrame);
    window.clearInterval(collabTimer);
    for (const id of extraTimers) window.clearTimeout(id);
    extraTimers.clear();
    if (!document.documentElement.classList.contains('excalidraw')) showedEntrance = false;
    window.clearTimeout(timer);
    window.clearTimeout(spectacleTimer);
    spectacle?.remove();
    stages.forEach(remove);
    document
      .querySelectorAll(
        '.excalidraw-live-cast, .excalidraw-stage-dock, .excalidraw-cast-toast, .excalidraw-cast-caption, .excalidraw-cast-pipeline, .excalidraw-mermaid-sketch, .excalidraw-cast-note-rail, .excalidraw-plot-island, .excalidraw-t2d-bar, .excalidraw-phone-jump-bar, .excalidraw-review-thread, .excalidraw-empty-review',
      )
      .forEach((el) => el.remove());
    document.querySelectorAll<HTMLElement>('[data-excalidraw-dock-mounted]').forEach((el) => {
      delete el.dataset.excalidrawDockMounted;
    });
  };
}
