'use client';

import { curveLinear, select, timer, type ScaleContinuousNumeric, type Timer } from 'd3';
import {
  useCallback,
  useEffect,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
  type ComponentProps,
  type ReactNode,
} from 'react';
import { placeLineLabels, renderLineLabels } from '@/components/inference/ui/line-label-layer';
import { Button } from '@/components/ui/button';
import ChartLegend from '@/components/ui/chart-legend';
import { ChartPointDetails } from '@/components/ui/chart-point-details';
import { EmptyState } from '@/components/ui/empty-state';
import { ChartCardSkeleton } from '@/components/ui/skeleton';
import { D3Chart, type D3ChartHandle } from '@/lib/d3-chart/D3Chart';
import type {
  LayerConfig,
  RenderContext,
  ScaleConfig,
  TooltipConfig,
} from '@/lib/d3-chart/D3Chart/types';
import { readableTextColor } from '@/lib/d3-chart/contrast-colors';
import { axisLabelUnit, chartHoverCard, chartHoverCardImage } from '@/lib/d3-chart/tooltip-shell';
import { CHART_TYPE, px } from '@/lib/d3-chart/typography';
import { track } from '@/lib/analytics/analytics';
import { useIsCoarsePointer } from '@/hooks/useMediaQuery';
import { useLocale } from '@/lib/i18n/use-locale';
import { cn } from '@/lib/shared/utils';
import { getShapeKeyForPrecision, POINT_SIZE, type ShapeKey } from '@/lib/charts/chart-rendering';
import { comparePrecisions } from '@/lib/benchmarks/default-precisions';
import { getPrecisionLabel, type Precision } from '@/lib/catalog/data-mappings';
import { getLineLabelVendorIcon } from '@/lib/catalog/vendor-logos';
import { overlayRunColor } from '@/lib/charts/overlay-run-style';
import { logDomain, zeroAnchoredDomain } from './chart-domain';
import {
  clearBoardMarks,
  drawFocus,
  drawGuides,
  markerBoxes,
  pillShown,
  QUIET,
  seriesOpacity,
  type BoardGuides,
  type FocusMarks,
  type LimitMark,
  type PlotScales,
} from './board-marks';
import {
  BADGE_HEIGHT,
  badgeBox,
  boxesOverlap,
  labelShift,
  tapTarget,
  type Box,
} from './chart-marks';
import { mayHaveClips, parseStage, writeStage } from './clip-stage';
import { useStageValue } from './use-stage-value';
import type { VideoPoint } from './metrics';
import VideoPointSheet from './VideoPointSheet';
import { serverSplit } from './deployment';
import { engineLabel } from './engines';
import { boardFigures, figures, kilojoules, reading, usd } from './format';
import { isLossy, lossyLabel, runtimeLabel } from './optimizations';
import { costPerGpuHour, hardwareLabel } from './hardware';
import { chipLimit, raceRows, tierOrder, type RaceBoard, type RaceRow } from './race-board';
import type { ResultCell, ResultsState } from './results';
import {
  RESULTS_X_METRICS,
  RESULTS_Y_METRIC_KEYS,
  RESULTS_Y_METRICS,
  plottedXMetric,
  resultsClip,
  resultsMetricLabel,
  resultsPlotSeries,
  resultsPointKey,
  type ResultsChartPoint,
  type ResultsChartSeries,
} from './results-chart';
import {
  namedPrecision,
  runningFinishers,
  TIER_PHRASES,
  VideoRaceRail,
  type RaceClock,
} from './VideoRaceBoard';
import { detailLinks } from './detail-links';
import { resultsNumber as n } from './VideoResultsCharts';

export const VIDEO_RESULTS_CHART_ID = 'video-results-chart';

export const STRINGS = {
  en: {
    gpus: (count: number | null) => (count === null ? 'GPU count not recorded' : `${count} GPU`),
    labels: 'Deployment Labels',
    logScale: 'Log Scale',
    highContrast: 'High Contrast',
    singleDeployment:
      'Each hardware has one measured deployment for this workload so far. Lines appear once more GPU counts are measured.',
    noData: 'No hardware has both selected metrics for this workload. Choose another axis metric.',
    controls: 'Shift+Scroll to zoom · Drag to pan · Double-click to reset',
    unofficial: 'Unofficial run',
    unofficialPill: 'unofficial',
    conc: (count: number) => `Conc ${count}`,
    realTime: 'Real time',
    computeLimit: (limit: string) => `Compute limit ${limit}× (computed)`,
    ofLimit: (percent: number, limit: string) =>
      `${percent}% of its ${limit}× compute limit (computed)`,
    pastLimit: (limit: string) => `Past its ${limit}× compute limit (computed)`,
    rate: (dollars: string, tier: string) => `${dollars}/GPU-hr, ${tier}`,
    gpusShort: 'GPUs',
    gpuOf: (used: number | null, allocated: number | null) =>
      used === null ? '—' : allocated === null ? String(used) : `${used} of ${allocated}`,
    validOf: (valid: number | null, scheduled: number | null, failed: number | null) =>
      `${valid ?? '—'} / ${scheduled ?? '—'}${failed ? ` (${failed} failed)` : ''}`,
    latency: 'Latency per clip',
    latencyClip: (seconds: number, fps: number) => `Latency per ${seconds} s clip at ${fps} fps`,
    median: 'Median',
    throughputCost: 'Throughput and Cost',
    powerSection: 'Power',
    deployment: 'Deployment',
    replicas: (count: number) => `${count} ${count === 1 ? 'replica' : 'replicas'}`,
    replicasUnknown: 'replicas not recorded',
    notRecorded: 'Not recorded',
    artifactLink: 'Download artifact',
    reproduceLink: 'Reproduce',
    attention: (backend: string) => `${backend} attention`,
    concurrency: 'Concurrency',
    perVideo: 'Cost per video',
    energy: 'Energy per clip',
    power: 'Avg board power',
    valid: 'Valid clips',
    meets: (seconds: string) => `Within ${seconds} s deadline`,
    videoSecondsPerHour: 'Video-seconds per hour',
    powerLimit: 'Enforced power limit',
    runtime: 'Runtime',
    runLink: 'GitHub Actions Run',
    viewTelemetry: 'View telemetry',
    precisions: 'Precisions',
    engineNotRecorded: 'Engine not recorded',
    lossy: 'Lossy optimizations',
    lossyHelp:
      'Adds dashed lines for runs that skip or approximate computation, such as cross-step caching or sparse attention. They never compete for a GPU’s default line, and each brings the lossless line of the same run, engine and layout to compare with. Scoring quality against the same engine’s lossless output is planned.',
    lossySeries: 'Lossy optimization lines',
    playing: 'Playing',
    baseline: 'Baseline',
    tipPlaying: 'Playing below',
    tipBaseline: 'Baseline below',
    tipClick: 'Click to compare below',
    tipHollow: 'Only filled points have clips',
    compareBelow: 'Compare below ↓',
    perClip: '$ per clip',
  },
  zh: {
    gpus: (count: number | null) => (count === null ? '未记录 GPU 数量' : `${count} 张 GPU`),
    labels: '部署标签',
    logScale: '对数缩放',
    highContrast: '高对比度',
    singleDeployment:
      '目前该工作负载在每种硬件上只测得一种部署。测得更多 GPU 数量的部署后，将显示连线。',
    noData: '当前工作负载下，没有硬件同时具备所选的两项指标。请更换坐标轴指标。',
    controls: 'Shift+滚轮缩放 · 拖动平移 · 双击重置',
    unofficial: '非官方运行',
    unofficialPill: '非官方',
    conc: (count: number) => `并发 ${count}`,
    realTime: '实时',
    computeLimit: (limit: string) => `算力上限 ${limit}×（计算值）`,
    ofLimit: (percent: number, limit: string) =>
      `达到其 ${limit}× 算力上限（计算值）的 ${percent}%`,
    pastLimit: (limit: string) => `超过其 ${limit}× 算力上限（计算值）`,
    rate: (dollars: string, tier: string) => `${dollars}/GPU-hr，${tier}`,
    gpusShort: 'GPU',
    gpuOf: (used: number | null, allocated: number | null) =>
      used === null ? '—' : allocated === null ? String(used) : `${used} / ${allocated}`,
    validOf: (valid: number | null, scheduled: number | null, failed: number | null) =>
      `${valid ?? '—'} / ${scheduled ?? '—'}${failed ? `（${failed} 失败）` : ''}`,
    latency: '单条视频延迟',
    latencyClip: (seconds: number, fps: number) => `生成一段 ${seconds} 秒、${fps} fps 视频的延迟`,
    median: '中位',
    throughputCost: '吞吐与成本',
    powerSection: '功耗',
    deployment: '部署',
    replicas: (count: number) => `${count} 个副本`,
    replicasUnknown: '未记录副本数',
    notRecorded: '未记录',
    artifactLink: '下载产物',
    reproduceLink: '复现',
    attention: (backend: string) => `${backend} 注意力`,
    concurrency: '并发数',
    perVideo: '每条视频成本',
    energy: '每条视频能耗',
    power: '板卡平均功率',
    valid: '有效视频',
    meets: (seconds: string) => `${seconds} s 内完成`,
    videoSecondsPerHour: '每小时视频秒数',
    powerLimit: '强制功率上限',
    runtime: 'Runtime',
    runLink: 'GitHub Actions 运行记录',
    viewTelemetry: '查看遥测',
    precisions: '精度',
    engineNotRecorded: '未记录引擎',
    lossy: '有损优化',
    lossyHelp:
      '以虚线加入跳过或近似部分计算的运行，例如跨步 cache 或稀疏注意力。它们不参与每张 GPU 默认线的评选，并会带上同一运行、引擎和布局下的无损对照线。以同一引擎无损输出为基准的质量评分仍在计划中。',
    lossySeries: '有损优化线',
    playing: '播放中',
    baseline: '基线',
    tipPlaying: '正在下方播放',
    tipBaseline: '在下方作为基线播放',
    tipClick: '点击即可在下方对比',
    tipHollow: '只有实心点有视频',
    compareBelow: '在下方对比 ↓',
    perClip: '每条视频成本',
  },
};

interface PlotPoint extends ResultsChartPoint {
  /** Its series' weight precision, which sets the shape. */
  precision: string;
  hardwareKey: string;
  engine: string | null;
  overlay: boolean;
  color: string;
  /** A click loads it on the clip stage; without clips it draws hollow. */
  clips: boolean;
  /** Its series, so hovering one point brings its whole line into focus. */
  series: string;
}

/** The pill that names a drawn series at its line end. */
interface SeriesPill {
  key: string;
  text: string;
  /** The hardware alone, for a plot too narrow to name each line's engine; `text` when that would not tell lines apart. */
  short: string;
  color: string;
  lossy: boolean;
  overlay: boolean;
  hardwareKey: string;
  /** The points its line joins, in order. */
  line: readonly string[];
}

/** What the marks layer reads on every redraw; kept in a ref so it never rebuilds the plot. */
interface MarkInputs {
  link: ClipLink | undefined;
  /** The hovered point's series. */
  hover: string | null;
  /** The hovered race board row. */
  railHover: string | null;
  pills: readonly SeriesPill[];
  /** The point whose sheet a touch screen has open. */
  sheet: string | null;
  /** What the race board brings forward, given the hovered point's series and the hovered row. */
  focus: (pointHover: string | null, railHover: string | null) => FocusMarks;
  guides: BoardGuides;
  /** The plot's scales as last drawn, zoom applied. */
  scales: () => PlotScales | null;
}

interface PlotSize {
  width: number;
  height: number;
}

type Strings = (typeof STRINGS)['en'] | (typeof STRINGS)['zh'];

/** The chart side of the clip stage: the points its two sides play, and a click that loads one. */
export interface ClipLink {
  playing: string | null;
  baseline: string | null;
  /** First frames of the stage's prompt by point key, for the hover card; null once read without one. */
  posters: Readonly<Record<string, string | null>>;
  /** What plays for the stage's prompt by point key, and that prompt, for the point sheet. */
  media?: Readonly<Record<string, string | null>>;
  prompt?: { id: string; seed: number } | null;
  /** Playable points pulse until the reader first picks a clip. */
  pulse: boolean;
  onSelect: (pointKey: string) => void;
  /** The reader rests on a point whose first frame is unknown, so its clips can be read ahead. */
  onPeek: (pointKey: string) => void;
  /** Brings the stage into view. */
  onReveal: () => void;
}

const LOSSY_DASH = '6 4';
const BADGES = 'clip-badges';
const SHEET_RING = 'point-sheet-ring';
const PULSE = 'video-clip-pulse';
/** How long the pointer rests on a point before its clips are read for the hover card, in ms. */
const PEEK_DELAY = 250;

/** A muted line of text under a hover card's values. */
const cardLine = (text: string, attribute: string) =>
  `<div ${attribute} style="font-size: ${px(CHART_TYPE.annotationSub)}; color: var(--muted-foreground);">${text}</div>`;

/** Points without clips draw hollow; that depends on the data only, so it follows each plot render. */
function drawHollow(root: Element) {
  select(root)
    .selectAll<SVGGElement, PlotPoint>('.dot-group')
    .each(function (point) {
      const shape = this.querySelector<SVGElement>('.visible-shape');
      if (!shape) return;
      shape.style.fill = point.clips ? '' : 'var(--card)';
      shape.style.stroke = point.clips ? '' : point.color;
      shape.style.strokeWidth = point.clips ? '' : '1.5px';
    });
}

/** Interactivity's log axis ticks, × real time. */
const LOG_TICKS = [0.001, 0.002, 0.005, 0.01, 0.02, 0.05, 0.1, 0.2, 0.5, 1, 2, 5, 10];
/** The plot's height, which the loading skeleton keeps. */
const PLOT_HEIGHT = 440;
/** How long points and lines glide to new data, as on the inference scatter chart. */
const TRANSITION_MS = 300;
/** One display frame, so the marks' last redraw lands after the points' last step. */
const FRAME_MS = 20;
/** Plot width, in px, below which only focus overlay lines get a pill. */
const NARROW_PLOT = 480;

/** The plot position a point's group was moved to. */
function pointPosition(node: Element): { x: number; y: number } | null {
  const match = /translate\(\s*(?<x>[-\d.e]+)[\s,]+(?<y>[-\d.e]+)\s*\)/u.exec(
    node.getAttribute('transform') ?? '',
  );
  return match?.groups ? { x: Number(match.groups.x), y: Number(match.groups.y) } : null;
}

/** Measuring a text forces a layout and the marks redraw every frame, so each width is measured once per font load. */
const measuredWidths = new Map<string, number>();
if (typeof document !== 'undefined')
  document.fonts?.addEventListener('loadingdone', () => measuredWidths.clear());

/** Rendered text width, with a character estimate where layout is unavailable. */
function textWidth(node: SVGTextElement, size: number, estimate = 0.6): number {
  const text = node.textContent ?? '';
  const key = `${size}\n${node.getAttribute('font-weight') ?? ''}\n${text}`;
  const kept = measuredWidths.get(key);
  if (kept !== undefined) return kept;
  const width = node.getComputedTextLength();
  if (width > 0) measuredWidths.set(key, width);
  return width || [...text].length * size * estimate;
}

/**
 * Rings and labels the two points the stage plays, names each series at its line end, and
 * shows point labels only on the focus series: the playing, baseline and hovered ones. It also
 * draws what the race board asks for: its guides, the asked rows' rings and limits, and the fade
 * of every series nobody asked about or whose row is still racing. Pills and badges sit in
 * groups after every point so no point or label covers them, and copy the points' transforms, so
 * this runs after every plot render, zoom frame, pick and hover, never reordering the points
 * themselves.
 */
function drawMarks(root: Element, size: PlotSize, inputs: MarkInputs, s: Strings) {
  root.querySelector(`.${BADGES}`)?.remove();
  root.querySelector(`.${SHEET_RING}`)?.remove();
  clearBoardMarks(root);
  const points = [...root.querySelectorAll<SVGGElement>('.dot-group')];
  const host = points[0]?.parentNode;
  if (!host) {
    for (const label of root.querySelectorAll('.line-label')) label.remove();
    return;
  }
  // The point a sheet describes keeps a ring in the ink color.
  const chosen = points.find(
    (node) => select<SVGGElement, PlotPoint>(node).datum().key === inputs.sheet,
  );
  if (chosen)
    select(host as SVGGElement)
      .append('circle')
      .attr('class', SHEET_RING)
      .attr('transform', chosen.getAttribute('transform'))
      .attr('r', 11)
      .attr('fill', 'none')
      .attr('stroke', 'var(--foreground)')
      .attr('stroke-width', 2)
      .attr('pointer-events', 'none');
  const { link, hover } = inputs;
  const board = inputs.focus(hover, inputs.railHover);
  const scales = inputs.scales();
  drawGuides(host as Element, scales, size, inputs.guides);
  const nodes = new Map<string, SVGGElement>();
  const focus = new Set<string>([...(hover === null ? [] : [hover]), ...board.asked]);
  // The one place a series' opacity is written, for its points, line, badge and pill alike.
  const fade = (series: string) => {
    const opacity = seriesOpacity(board, series);
    return opacity === 1 ? null : String(opacity);
  };
  for (const node of points) {
    const point = select<SVGGElement, PlotPoint>(node).datum();
    nodes.set(point.key, node);
    node.style.opacity = fade(point.series) ?? '';
    if (link && (point.key === link.playing || point.key === link.baseline))
      focus.add(point.series);
  }
  for (const path of root.querySelectorAll<SVGPathElement>('.line-path'))
    path.style.opacity = fade(path.dataset.lineKey ?? '') ?? '';

  // Badges on the two points the stage plays go first, so labels and pills keep clear of them;
  // their layer is raised over the pills at the end.
  const badgeLayer = link
    ? select(host as SVGGElement)
        .append('g')
        .attr('class', BADGES)
        .attr('pointer-events', 'none')
    : null;
  const badges: Box[] = [];
  const places = new Map(points.map((node) => [node, pointPosition(node)]));
  const spots = [...places.values()].flatMap((at) => at ?? []);
  const lines = inputs.pills.map((pill) =>
    pill.line.flatMap((key) => places.get(nodes.get(key)!) ?? []),
  );
  const rings = drawFocus(
    host as Element,
    (key) => nodes.get(key),
    (node) => places.get(node),
    scales,
    board,
  );
  for (const node of points) {
    const point = select<SVGGElement, PlotPoint>(node).datum();
    const role =
      point.key === link?.playing ? 'playing' : point.key === link?.baseline ? 'baseline' : null;
    node.toggleAttribute('data-clip-role', role !== null);
    if (role) node.dataset.clipRole = role;
    const at = places.get(node);
    if (!role || !badgeLayer || !at) continue;
    const playing = role === 'playing';
    const badge = badgeLayer
      .append('g')
      .attr('data-clip-badge', role)
      .attr('data-point', point.key)
      .attr('opacity', fade(point.series))
      .attr('transform', node.getAttribute('transform'));
    badge
      .append('circle')
      .attr('r', 8)
      .attr('fill', 'none')
      .attr('stroke', point.color)
      .attr('stroke-width', 1.5)
      .attr('stroke-dasharray', playing ? null : '3 2');
    const tag = badge.append('g');
    const text = tag
      .append('text')
      .attr('y', BADGE_HEIGHT / 2)
      .attr('dominant-baseline', 'central')
      .attr('font-size', px(CHART_TYPE.annotationSub))
      .attr('font-weight', 600)
      .attr('fill', playing ? readableTextColor(point.color) : 'var(--foreground)')
      .text(playing ? s.playing : s.baseline);
    const labelWidth = textWidth(text.node()!, CHART_TYPE.annotationSub, 1);
    const icon = playing ? 8 : 0;
    const width = labelWidth + icon + 12;
    text.attr('x', 6 + icon);
    tag
      .insert('rect', 'text')
      .attr('width', width)
      .attr('height', BADGE_HEIGHT)
      .attr('rx', BADGE_HEIGHT / 2)
      .attr('fill', playing ? point.color : 'var(--card)')
      .attr('stroke', playing ? 'none' : point.color)
      .attr('stroke-width', 1);
    if (playing)
      tag
        .append('path')
        .attr('d', `M6 ${BADGE_HEIGHT / 2 - 3} l5 3 l-5 3 z`)
        .attr('fill', readableTextColor(point.color));
    // A point zoomed out of the plot keeps its badge over it, where the plot clips both.
    const inPlot = at.x >= 0 && at.x <= size.width && at.y >= 0 && at.y <= size.height;
    const box = inPlot
      ? badgeBox(at, width, size, { boxes: badges, points: spots, lines })
      : { x0: at.x - width / 2, x1: at.x + width / 2, y0: at.y - 28, y1: at.y - 12 };
    if (inPlot) badges.push(box);
    tag.attr('transform', `translate(${box.x0 - at.x},${box.y0 - at.y})`);
  }

  // Point labels: focus series only, kept inside the plot and off the badges and each other.
  const placed: Box[] = [...badges];
  for (const node of points) {
    const label = node.querySelector<SVGTextElement>('.point-label');
    if (!label) continue;
    const point = select<SVGGElement, PlotPoint>(node).datum();
    const badged = link && (point.key === link.playing || point.key === link.baseline);
    const at = pointPosition(node);
    let shown = !badged && focus.has(point.series) && at !== null;
    label.removeAttribute('transform');
    if (shown && at) {
      // Show before measuring: a hidden label has no layout, so it would measure 0.
      label.style.display = '';
      const width = textWidth(label, CHART_TYPE.dataLabel);
      const shift = labelShift(at.x, width, size.width);
      const box = {
        x0: at.x + shift - width / 2,
        x1: at.x + shift + width / 2,
        y0: at.y - 18,
        y1: at.y - 6,
      };
      shown = !placed.some((other) => boxesOverlap(other, box));
      if (shown) {
        placed.push(box);
        if (shift !== 0) label.setAttribute('transform', `translate(${shift},0)`);
      }
    }
    label.style.display = shown ? '' : 'none';
    node.toggleAttribute('data-labelled', shown);
  }

  // Line labels: the inference chart's pills, clear of the badges, the shown point labels and the
  // rings. The quiet chart names each tier leader's line and the lines asked about, and none
  // mid-race: a pill left out of the layout holds no room, where a hidden one still would.
  const narrow = size.width < NARROW_PLOT;
  const pills = new Map(inputs.pills.map((pill) => [pill.key, pill]));
  const labelled = select(host as SVGGElement);
  renderLineLabels(
    labelled,
    placeLineLabels(
      inputs.pills.flatMap((pill, index) =>
        // A narrow plot has no room to name every overlay line; it names the focus ones.
        !pillShown(board, pill.key) || (pill.overlay && narrow && !focus.has(pill.key))
          ? []
          : {
              key: pill.key,
              seriesId: pill.key,
              // A narrow plot names the hardware alone; the legend under it names the engine.
              label: narrow ? pill.short : pill.text,
              color: pill.color,
              points: lines[index],
            },
      ),
      (x) => x,
      (y) => y,
      { collisionWidth: 120 },
    ),
    {
      seriesAttribute: 'data-series-pill',
      bounds: { left: 0, top: 0, right: size.width, bottom: size.height },
      obstacles: [
        ...placed.map((box) => ({
          left: box.x0,
          right: box.x1,
          top: box.y0,
          bottom: box.y1,
        })),
        ...rings,
        ...markerBoxes(spots, POINT_SIZE),
      ],
      occluders: inputs.pills.map((pill, index) => ({ key: pill.key, points: lines[index] })),
      labelEverySeries: true,
      narrowPillLimit: Infinity,
      iconFor: (label) => getLineLabelVendorIcon(pills.get(label.key)!.hardwareKey),
      configureGroup: (group, label) => {
        const { lossy } = pills.get(label.key)!;
        const opacity = fade(label.key);
        if (opacity !== null) group.style('opacity', opacity);
        group
          .attr('data-lossy', String(lossy))
          .select('.ll-bg')
          .attr('stroke', lossy ? 'var(--foreground)' : null)
          .attr('stroke-dasharray', lossy ? '3 2' : null);
      },
      configureText: (text, label) => {
        const name = hardwareLabel(pills.get(label.key)!.hardwareKey);
        text
          .selectAll('tspan')
          .data([name, label.label.slice(name.length)])
          .join('tspan')
          .attr('font-weight', (_, index) => (index === 0 ? 700 : 400))
          .text(String);
      },
    },
  );
  labelled.selectAll('.line-label').raise();

  // Pulses live inside each point, so a redraw on hover or zoom does not restart them.
  for (const node of points) {
    const point = select<SVGGElement, PlotPoint>(node).datum();
    const on =
      link?.pulse && point.clips && point.key !== link.playing && point.key !== link.baseline;
    let ring = node.querySelector<SVGCircleElement>(`:scope > .${PULSE}`);
    if (!on) {
      ring?.remove();
      continue;
    }
    if (!ring) {
      ring = document.createElementNS('http://www.w3.org/2000/svg', 'circle');
      ring.classList.add(PULSE);
      ring.setAttribute('r', '10');
      ring.setAttribute('fill', 'none');
      ring.setAttribute('stroke-width', '2');
      ring.setAttribute('pointer-events', 'none');
      node.prepend(ring);
    }
    ring.setAttribute('stroke', point.color);
  }

  badgeLayer?.raise();
}

/** "B200 (SGLang)" for a lossless line, "B200 · FirstBlockCache" for a lossy one, as the legend names them. */
function pillText(
  item: ResultsChartSeries,
  s: Strings,
  history: boolean,
  precision: string | null,
): string {
  const hardware = [hardwareLabel(item.hardwareKey), precision].filter(Boolean).join(' ');
  const lossy = item.lossy ? lossyLabel(item.optimizations) : null;
  const name = lossy
    ? `${hardware} · ${lossy}`
    : item.engine
      ? `${hardware} (${engineLabel(item.engine)})`
      : hardware;
  // A Chip config history line is one deployment, so its GPU count tells same-GPU lines apart.
  const gpus = history ? item.points[0]?.cell.point.participating : undefined;
  return [name, gpus === undefined ? null : s.gpus(gpus), item.overlay ? s.unofficialPill : null]
    .filter(Boolean)
    .join(' · ');
}

const SWATCH_SHAPES: Record<ShapeKey, ReactNode> = {
  circle: <circle cx="12" cy="6" r="3.5" />,
  square: <rect x="8.5" y="2.5" width="7" height="7" />,
  diamond: <path d="M12 1.5 L16.5 6 L12 10.5 L7.5 6 Z" />,
  triangle: <path d="M12 2 L16 10 L8 10 Z" />,
};

/** A series' point shape on its line, dashed for a lossy series, as the chart draws them. */
function SeriesSwatch({ shape, dashed }: { shape: ShapeKey; dashed: boolean }) {
  return (
    <svg
      width="24"
      height="12"
      viewBox="0 0 24 12"
      aria-hidden="true"
      className="shrink-0 fill-current stroke-current"
    >
      <line
        x1="1"
        y1="6"
        x2="23"
        y2="6"
        strokeWidth="1.5"
        strokeDasharray={dashed ? LOSSY_DASH : undefined}
      />
      <g stroke="none">{SWATCH_SHAPES[shape]}</g>
    </svg>
  );
}

type DetailPoint = ResultCell['point'];

interface PanelRow {
  label: string;
  value: string;
}

/** A value with its unit, or the bare dash when it was not recorded. */
const unit = (value: string, suffix: string): string =>
  value === '—' || !suffix ? value : `${value} ${suffix}`;

/** Only recorded parts are listed; a "?" placeholder reads as broken data. */
function deploymentText(point: DetailPoint, replicas: string | null, s: Strings): string {
  const split = [
    typeof point.server?.tp === 'number' ? `TP${point.server.tp}` : null,
    typeof point.server?.ulysses === 'number' ? `Ulysses ${point.server.ulysses}` : null,
  ]
    .filter(Boolean)
    .join(' × ');
  return (
    [split, replicas, point.server?.attention ? s.attention(point.server.attention) : null]
      .filter(Boolean)
      .join(' · ') || s.notRecorded
  );
}

/** How the point ran: one row of short facts, then the deployment layout on its own line. */
function PanelSetup({ facts, deployment }: { facts: readonly PanelRow[]; deployment: PanelRow }) {
  return (
    <div data-slot="point-details-setup" className="mt-1.5 border-t border-border/50 pt-1.5">
      <dl className="grid grid-cols-3 gap-x-3">
        {facts.map((fact) => (
          <div key={fact.label} className="min-w-0">
            <dt className="truncate text-muted-foreground" title={fact.label}>
              {fact.label}
            </dt>
            <dd className="font-semibold tabular-nums text-foreground">{fact.value}</dd>
          </div>
        ))}
      </dl>
      <dl className="mt-1 flex items-baseline justify-between gap-3">
        <dt className="shrink-0 text-muted-foreground">{deployment.label}</dt>
        <dd className="min-w-0 text-right font-semibold text-foreground">{deployment.value}</dd>
      </dl>
    </div>
  );
}

/** A titled group of label and value rows, values right-aligned with their units. */
function PanelSection({ title, rows }: { title: string; rows: readonly PanelRow[] }) {
  if (rows.length === 0) return null;
  return (
    <section data-slot="point-details-section" className="mt-1.5 border-t border-border/50 pt-1.5">
      <h4 className="mb-0.5 font-semibold text-foreground">{title}</h4>
      <dl>
        {rows.map((row) => (
          <div key={row.label} className="flex items-baseline justify-between gap-3">
            <dt className="min-w-0 text-muted-foreground">{row.label}</dt>
            <dd className="shrink-0 text-right tabular-nums text-foreground">{row.value}</dd>
          </div>
        ))}
      </dl>
    </section>
  );
}

/** The image digest, shortened in the middle so it fits one line; the full value is the title. */
function PanelRuntime({ label, value }: { label: string; value: string }) {
  const short = value.length > 24 ? `${value.slice(0, 12)}…${value.slice(-8)}` : value;
  return (
    <div
      data-slot="point-details-runtime"
      className="mt-1.5 flex items-baseline justify-between gap-3 border-t border-border/50 pt-1.5"
    >
      <span className="text-muted-foreground">{label}</span>
      <code className="min-w-0 truncate font-mono text-foreground" title={value}>
        {short}
      </code>
    </div>
  );
}

function ResultsChart({
  cells,
  history,
  board,
  clock,
  state,
  colorFor,
  labels,
  onLabelsChange,
  legendExpanded,
  onLegendExpandedChange,
  onUpdate,
  onOpen,
  clipLink,
  heading,
  footer,
  lossyNote,
  phone = false,
}: {
  /** Official and named-run deployment cells across every GPU count. */
  cells: ResultCell[];
  /** Chip config runs to compare over time; null plots the selected run's deployments. */
  history: ResultCell[] | null;
  /** The race board for the chart's metric, which its rail shows and its marks follow. */
  board: RaceBoard;
  /** The race the board's controls start; each line stays faded until its row finishes. */
  clock: RaceClock;
  state: ResultsState;
  colorFor: (hardwareKey: string) => string;
  labels: boolean;
  onLabelsChange: (labels: boolean) => void;
  legendExpanded: boolean;
  onLegendExpandedChange: (expanded: boolean) => void;
  onUpdate: (patch: Partial<ResultsState>) => void;
  onOpen: (pointKey: string, source: 'popover') => void;
  clipLink?: ClipLink;
  /** Chart title; it sits in the chart caption so image exports carry it. */
  heading?: ReactNode;
  /** Result context under the chart. */
  footer?: ReactNode;
  /** Under the legend's lossy line key, shown while a lossy line is charted. */
  lossyNote?: ReactNode;
  /** The phone layout drops the line of zoom gestures, and a tapped race board row opens its numbers. */
  phone?: boolean;
}) {
  const locale = useLocale();
  const s = STRINGS[locale];
  const xKey = plottedXMetric(state.xMetric, history !== null);
  const x = RESULTS_X_METRICS[xKey],
    y = RESULTS_Y_METRICS[state.yMetric];
  const labelsRepeatX = xKey === 'gpus';
  const clip = useMemo(() => resultsClip(history ?? cells), [history, cells]);
  const xLabel = resultsMetricLabel(x, locale, clip),
    yLabel = resultsMetricLabel(y, locale);
  const chart = useRef<D3ChartHandle>(null);
  // Kept out of `layers` and `tooltip`: a new one rebuilds the plot, which closes a pinned panel.
  const link = useRef(clipLink);
  link.current = clipLink;
  /** The point under the pointer, whose hover card may still wait for its first frame. */
  const hovered = useRef<string | null>(null);
  const peekTimer = useRef<ReturnType<typeof setTimeout>>(undefined);
  useEffect(() => () => clearTimeout(peekTimer.current), []);
  const size = useRef<PlotSize>({ width: 0, height: 0 });
  const [transition] = useState(() =>
    typeof window !== 'undefined' && window.matchMedia?.('(prefers-reduced-motion: reduce)').matches
      ? 0
      : TRANSITION_MS,
  );
  /** Redraws the marks while points glide, since the marks copy the points' transforms. */
  const follow = useRef<Timer | null>(null);
  useEffect(() => () => follow.current?.stop(), []);
  const series = useMemo(() => resultsPlotSeries(cells, history, state), [cells, history, state]);
  // As AgentX: each shown precision takes the next point shape.
  const precisions = useMemo(
    () => [...new Set(series.map((item) => item.precision))].toSorted(comparePrecisions),
    [series],
  );
  const plotted = useMemo<PlotPoint[]>(
    () =>
      series.flatMap((item) =>
        item.points.map((point) => ({
          ...point,
          precision: item.precision,
          hardwareKey: item.hardwareKey,
          engine: item.engine,
          overlay: item.overlay,
          color: item.overlay ? overlayRunColor(0) : colorFor(item.hardwareKey),
          clips: mayHaveClips(point.cell.point),
          series: item.key,
        })),
      ),
    [series, colorFor],
  );
  const pills = useMemo<SeriesPill[]>(
    () =>
      series.flatMap((item) => {
        const end = item.points.at(-1);
        const precision = namedPrecision(item.precision, precisions);
        const text = pillText(item, s, history !== null, precision);
        return end
          ? [
              {
                key: item.key,
                text,
                // One lossless line per GPU: the hardware names it, and the legend names its engine.
                short:
                  item.lossy || item.overlay || history
                    ? text
                    : [hardwareLabel(item.hardwareKey), precision].filter(Boolean).join(' '),
                color: item.overlay ? overlayRunColor(0) : colorFor(item.hardwareKey),
                lossy: item.lossy,
                overlay: item.overlay,
                hardwareKey: item.hardwareKey,
                line: item.points.map((point) => point.key),
              },
            ]
          : [];
      }),
    [series, s, history, colorFor, precisions],
  );
  const logScale = useStageValue('log'),
    highContrast = useStageValue('hc');
  // A touch screen opens a point in a sheet (`r_sheet`); a mouse keeps the pinned panel.
  const touch = useIsCoarsePointer();
  const sheetKey = useStageValue('sheet');
  const sheetPoint =
    touch && sheetKey ? plotted.find((point) => point.key === sheetKey) : undefined;
  // A ring costs a style pass and a layout every frame, so the rings rest while the chart is off screen.
  useEffect(() => {
    const root = chart.current
      ?.getSvgElement()
      ?.closest<HTMLElement>(`[data-testid="${VIDEO_RESULTS_CHART_ID}"]`);
    if (!root || typeof IntersectionObserver === 'undefined') return undefined;
    const observer = new IntersectionObserver(([entry]) =>
      root.toggleAttribute('data-off-screen', !entry.isIntersecting),
    );
    observer.observe(root);
    return () => observer.disconnect();
  }, []);
  /** The last point a tap opened, which a tap on the same spot steps past. */
  const lastTapped = useRef<string | null>(null);

  // The race board's rows ask the chart about their lines: the selected row (`r_race_row`) stays
  // forward, the hovered one joins it, and a race fades each line until its row finishes.
  const selected = useStageValue('raceRow');
  const rows = useMemo(() => new Map(raceRows(board).map((row) => [row.key, row])), [board]);
  const rowKeys = useRef(rows);
  rowKeys.current = rows;
  const focus = selected !== null && rows.has(selected) ? selected : null;
  const selectRow = useCallback(
    (key: string | null) => {
      // A row picked during or after a race ends it: a running race shows no ring or limit, and
      // the rail no row numbers while it shows times.
      clock.reset();
      writeStage({ ...parseStage(location.search), raceRow: key });
    },
    [clock],
  );
  const finished = useRef<ReadonlySet<string> | null>(null);
  const scales = useRef<PlotScales | null>(null);
  const focusOf = useCallback(
    (pointHover: string | null, railHover: string | null): FocusMarks => {
      if (history) return { ...QUIET, asked: new Set(pointHover === null ? [] : [pointHover]) };
      const done = finished.current;
      const looked = railHover ?? pointHover;
      // The selected row hovered is one row asking, not two.
      const asked = [...new Set([focus, looked])].flatMap((key) =>
        key === null || !rows.has(key) ? [] : [rows.get(key)!],
      );
      // Every tier's #1, since each precision ranks on its own.
      const leaders = new Set(raceRows(board).flatMap((row) => (row.rank === 1 ? [row.key] : [])));
      const color = (row: RaceRow) =>
        row.overlay ? overlayRunColor(0) : colorFor(row.hardwareKey);
      const counts = board.gpuCounts;
      const limit = (row: RaceRow): LimitMark[] =>
        row.limit === null || board.metric !== 'interactivity'
          ? []
          : [
              {
                key: row.key,
                color: color(row),
                // The limit grows with the GPU count; on the latency axis it is the ranked count's.
                at: xKey === 'gpus' ? (gpus) => (row.limit! * gpus) / row.gpus : () => row.limit!,
                span: xKey === 'gpus' ? [counts[0], counts.at(-1)!] : null,
                label:
                  row.key === (looked ?? focus)
                    ? (value) => s.computeLimit(boardFigures(value))
                    : null,
              },
            ];
      return {
        // A hovered point's own line stays forward with no row to ask for it, as a lossy line or
        // its twin has none; rings and limits are a row's alone.
        asked: done
          ? new Set()
          : new Set([...asked.map((row) => row.key), ...(pointHover === null ? [] : [pointHover])]),
        // The leaders' lines, and lossy lines and their twins, which the board never ranks.
        named: new Set(
          series.flatMap((item) =>
            leaders.has(item.key) || item.lossy || item.twin ? [item.key] : [],
          ),
        ),
        finished: done,
        rings: done
          ? []
          : asked.map((row) => ({ point: row.pointKey, color: color(row), dashed: row.overlay })),
        limits: done ? [] : asked.flatMap(limit),
      };
    },
    [history, focus, rows, board, series, colorFor, xKey, s],
  );
  const realTime = state.yMetric === 'interactivity' ? s.realTime : null,
    band = history === null && xKey === 'gpus' ? board.gpus : null;
  const guides = useMemo<BoardGuides>(() => ({ realTime, band }), [realTime, band]);
  const marks = useRef<MarkInputs>({
    link: clipLink,
    hover: null,
    railHover: null,
    pills,
    sheet: null,
    focus: focusOf,
    guides,
    scales: () => scales.current,
  });
  marks.current = {
    ...marks.current,
    link: clipLink,
    pills,
    sheet: sheetPoint?.key ?? null,
    focus: focusOf,
    guides,
  };
  // On a touch screen a tap opens the sheet of the point `tapTarget` picks; the plot's own
  // handlers, which pin the panel a mouse uses, never see it.
  const openAt = useCallback((clientX: number, clientY: number) => {
    const svg = chart.current?.getSvgElement();
    if (!svg) return false;
    const xAxis = svg.querySelector('.x-axis > .domain')?.getBoundingClientRect();
    const yAxis = svg.querySelector('.y-axis > .domain')?.getBoundingClientRect();
    const found = new Map<string, PlotPoint>();
    const points = [...svg.querySelectorAll<SVGGElement>('.dot-group')].flatMap((node) => {
      const shape = node.querySelector('.visible-shape')?.getBoundingClientRect();
      if (!shape) return [];
      const left = shape.left + shape.width / 2;
      const top = shape.top + shape.height / 2;
      // A zoomed plot clips the points outside it; a tap near its edge must not pick one.
      if (
        xAxis &&
        yAxis &&
        (left < yAxis.left || left > xAxis.right || top < yAxis.top || top > xAxis.top)
      )
        return [];
      const point = select<SVGGElement, PlotPoint>(node).datum();
      found.set(point.key, point);
      return [{ key: point.key, x: left, y: top }];
    });
    const key = tapTarget({ x: clientX, y: clientY }, points, lastTapped.current);
    const point = key === null ? undefined : found.get(key);
    if (!point) return false;
    lastTapped.current = point.key;
    track('video_results_point_sheet_opened', {
      gpu: point.hardwareKey,
      overlay: point.overlay,
      playable: point.clips,
    });
    if (point.clips) link.current?.onPeek(point.key);
    writeStage({ ...parseStage(location.search), sheet: point.key });
    return true;
  }, []);
  useEffect(() => {
    const svg = chart.current?.getSvgElement();
    if (!touch || !svg) return undefined;
    const onClick = (event: MouseEvent) => {
      if (openAt(event.clientX, event.clientY)) event.stopPropagation();
    };
    svg.addEventListener('click', onClick, true);
    return () => svg.removeEventListener('click', onClick, true);
  }, [touch, openAt]);
  const sheetAnchor = useCallback(
    () => chart.current?.getSvgElement()?.querySelector(`.${SHEET_RING}`) ?? null,
    [],
  );
  const closeSheet = useCallback(
    () => writeStage({ ...parseStage(location.search), sheet: null }),
    [],
  );
  // A link that opens on a sheet reads its point's clips too.
  const sheetClips = sheetPoint?.clips ? sheetPoint.key : null;
  useEffect(() => {
    if (sheetClips) link.current?.onPeek(sheetClips);
  }, [sheetClips]);
  const lines = useMemo(
    () =>
      Object.fromEntries(
        series
          .filter((item) => item.points.length > 1)
          .map((item) => [item.key, item.points.map((point) => ({ x: point.x, y: point.y }))]),
      ),
    [series],
  );
  const lineColors = useMemo(
    () =>
      new Map(
        series.map((item) => [
          item.key,
          item.overlay ? overlayRunColor(0) : colorFor(item.hardwareKey),
        ]),
      ),
    [series, colorFor],
  );
  const lineDashes = useMemo(
    () => new Map(series.map((item) => [item.key, item.lossy ? LOSSY_DASH : 'none'])),
    [series],
  );
  const layers = useMemo<LayerConfig<PlotPoint>[]>(
    () => [
      {
        type: 'line',
        key: 'video-results-frontiers',
        lines,
        config: {
          getColor: (key) => lineColors.get(key) ?? 'var(--foreground)',
          getStrokeDasharray: (key) => lineDashes.get(key) ?? 'none',
          strokeWidth: 2.5,
          // A history line joins runs in time order, so x can turn back; a deployment line keeps
          // the layer's monotone curve, as on the inference chart.
          curve: history ? curveLinear : undefined,
        },
      },
      {
        type: 'scatter',
        key: 'video-results-points',
        data: plotted,
        keyFn: (point) => point.key,
        config: {
          getColor: (point) => point.color,
          getShapeKey: (point) => getShapeKeyForPrecision(point.precision, precisions),
          getLabelText: (point) =>
            history ? (point.cell.metadata.date ?? '') : s.gpus(point.cell.point.participating),
          foreground: 'var(--foreground)',
          hideLabels: !labels || labelsRepeatX,
          dataAttrs: {
            hardware: (point) => point.hardwareKey,
            engine: (point) => point.engine ?? 'na',
            overlay: (point) => String(point.overlay),
            point: (point) => point.key,
            clips: (point) => String(point.clips),
          },
        },
      },
      {
        type: 'custom',
        key: 'video-results-clip-marks',
        render: (group, { xScale: drawnX, yScale: drawnY, surface }) => {
          // A PNG export draws its resized clone through this layer; those scales stay with the
          // image, or every later redraw would place the live guides and limits by them.
          if (surface !== 'export')
            scales.current = { x: drawnX as PlotScales['x'], y: drawnY as PlotScales['y'] };
          const root = group.node();
          if (root && link.current) drawHollow(root);
        },
        onZoom: (group, { width, height, newXScale, newYScale }) => {
          scales.current = { x: newXScale as PlotScales['x'], y: newYScale as PlotScales['y'] };
          const root = group.node();
          if (root) drawMarks(root, { width, height }, marks.current, s);
        },
      },
    ],
    [lines, lineColors, lineDashes, plotted, labels, s, history, precisions, labelsRepeatX],
  );
  const playing = clipLink?.playing ?? null,
    baseline = clipLink?.baseline ?? null,
    pulse = clipLink?.pulse ?? false,
    posters = clipLink?.posters;
  const redraw = useCallback(() => {
    const svg = chart.current?.getSvgElement();
    if (svg) drawMarks(svg, size.current, marks.current, s);
  }, [s]);
  useLayoutEffect(redraw, [
    playing,
    baseline,
    pulse,
    pills,
    sheetPoint?.key,
    focusOf,
    guides,
    redraw,
  ]);
  // A hovered row brings its line forward through the marks alone, so the chart does not render.
  const hoverRow = useCallback(
    (key: string | null) => {
      marks.current = { ...marks.current, railHover: key };
      redraw();
    },
    [redraw],
  );
  // A running race fades each line until its row finishes, which redraws a few times a race, not
  // per frame. The chart leaves the race when its last lane finishes, with no reset to wait for.
  useEffect(() => {
    const sync = () => {
      const elapsed = board.metric === 'interactivity' ? clock.read() : null;
      const done = runningFinishers(board, elapsed);
      // Rows only ever finish during a race, so a count that holds means nothing changed.
      if ((done?.size ?? -1) === (finished.current?.size ?? -1)) return;
      finished.current = done;
      redraw();
    };
    const unsubscribe = clock.subscribe(sync);
    // The dashboard resets the clock for a new board after this effect subscribes again, or before
    // it first does, so catch up on a reset this subscription missed.
    sync();
    return unsubscribe;
  }, [clock, board, redraw]);
  // A first frame read after its card opened fills the box the card reserved for it.
  useEffect(() => {
    const key = hovered.current;
    const box = chart.current
      ?.getTooltipElement()
      ?.querySelector<HTMLElement>('[data-hover-image-pending]');
    if (!key || !box || !posters || !(key in posters)) return;
    const url = posters[key];
    if (url) box.outerHTML = chartHoverCardImage(url);
    else box.closest('[data-hover-media]')?.remove();
  }, [posters]);
  // Runs after the plot raises its points, so the badges stay in front, and on every frame
  // of the points' glide to new data, so the badges and pills move with them.
  const onRender = useCallback(
    ({ layout, width, height }: RenderContext) => {
      size.current = { width, height };
      // The x title centres on the plot, and moves over where the chart is too narrow for that.
      const title = layout.svg.select<SVGTextElement>('.x-axis-label').node();
      if (title) {
        const centre = layout.margin.left + width / 2;
        const chartWidth = layout.margin.left + width + layout.margin.right;
        const shift = labelShift(centre, textWidth(title, CHART_TYPE.axisLabel), chartWidth);
        title.setAttribute('x', String(centre + shift));
      }
      const root = layout.zoomGroup.node();
      if (!root) return;
      drawMarks(root, size.current, marks.current, s);
      follow.current?.stop();
      if (transition === 0) return;
      follow.current = timer((elapsed) => {
        // After the frame's transition ticks, which run later in the same timer flush.
        queueMicrotask(() => drawMarks(root, size.current, marks.current, s));
        if (elapsed >= transition + FRAME_MS) follow.current?.stop();
      });
    },
    [s, transition],
  );
  // An image export renders a resized clone, so it must not overwrite the live plot size.
  const onExportRender = useCallback(
    ({ layout, width, height, xScale: exportX, yScale: exportY }: RenderContext) => {
      const root = layout.zoomGroup.node();
      if (!root) return;
      const { link: live, focus: liveFocus } = marks.current;
      const resized = { x: exportX as PlotScales['x'], y: exportY as PlotScales['y'] };
      const still: MarkInputs = {
        ...marks.current,
        hover: null,
        railHover: null,
        link: live && { ...live, pulse: false },
        scales: () => resized,
        // The dashboard ends a race when an export starts. One started while the image is laid
        // out stays out of it too: every line is drawn in full.
        focus: (pointHover, railHover) => ({
          ...liveFocus(pointHover, railHover),
          finished: null,
        }),
      };
      drawMarks(root, { width, height }, still, s);
    },
    [s],
  );
  const pflop = board.transformerPflopPerClip;
  const { tooltip, panel } = useMemo(() => {
    const hoverLatency = RESULTS_X_METRICS[x.rankOn ?? xKey];
    const selection = { basis: state.costBasis, tier: state.costTier };
    const describe = ({ cell, overlay, x: xValue, y: yValue }: PlotPoint) => {
      const { point } = cell;
      return {
        title: hardwareLabel(point.hardwareKey ?? ''),
        subtitle:
          [
            namedPrecision(cell.metadata.precision, precisions),
            runtimeLabel(cell.metadata.engine, cell.metadata.optimizations),
          ]
            .filter(Boolean)
            .join(' · ') || undefined,
        date: point.observedAt?.slice(0, 10) ?? '—',
        strategy: serverSplit(point),
        replicas: point.replicas === null ? null : s.replicas(point.replicas),
        warning: overlay ? `✕ #${point.runId}` : undefined,
        yValue: `${boardFigures(yValue)}${y.suffix}`,
        // A GPU count is whole; a latency reads as the rail and the card read it.
        xValue: x.digits === 0 ? n(xValue, 0) : boardFigures(xValue),
      };
    };
    /**
     * What the value means on the hovered card: its share of the chip limit on Interactivity, which
     * a deployment that skips counted work can pass, or the rate behind a cost.
     */
    const reference = ({ cell, overlay, y: value }: PlotPoint): string | null => {
      const limit = state.yMetric === 'interactivity' && !overlay ? chipLimit(cell, pflop) : null;
      if (limit !== null)
        return value >= limit
          ? s.pastLimit(boardFigures(limit))
          : s.ofLimit(Math.round((value / limit) * 100), boardFigures(limit));
      const rate =
        state.yMetric === 'centsPerVideoSecond' && cell.point.hardwareKey
          ? costPerGpuHour(cell.point.hardwareKey, state.costTier)
          : null;
      return rate === null ? null : s.rate(usd(rate), TIER_PHRASES[state.costTier][locale]);
    };
    /** The run, artifact and reproduce links of a point. */
    const links = (point: VideoPoint) => [
      {
        action: 'run',
        label: s.runLink,
        href: `https://github.com/SemiAnalysisAI/InferenceX/actions/runs/${encodeURIComponent(point.runId)}`,
        external: true,
      },
      ...detailLinks(point)
        .filter((entry) => entry.action !== 'run')
        .map((entry) => ({
          action: entry.action,
          label: entry.action === 'artifact' ? s.artifactLink : s.reproduceLink,
          href: entry.href,
          external: true,
        })),
    ];
    /** What the pinned panel lists under its headline: setup, latency, power, throughput and cost. */
    const sections = (plot: PlotPoint) => {
      const { cell } = plot;
      const { point } = cell;
      const d = describe(plot);
      const cost = cell.cost[state.costBasis];
      return (
        <>
          <PanelSetup
            facts={[
              {
                label: s.concurrency,
                value: point.concurrency === null ? '—' : String(point.concurrency),
              },
              { label: s.gpusShort, value: s.gpuOf(point.participating, point.allocated) },
              {
                label: s.valid,
                value: s.validOf(point.valid, point.scheduled, point.failed),
              },
            ]}
            deployment={{ label: s.deployment, value: deploymentText(point, d.replicas, s) }}
          />
          <PanelSection
            title={clip ? s.latencyClip(clip.seconds, clip.fps) : s.latency}
            rows={[
              { label: s.median, value: unit(reading(point.p50, boardFigures) ?? '—', 's') },
              {
                label: s.meets(n(state.deadlineSeconds)),
                value:
                  cell.deadlineAttainment === null
                    ? '—'
                    : `${n(cell.deadlineAttainment * 100, 0)}%`,
              },
            ]}
          />
          <PanelSection
            title={s.powerSection}
            rows={[
              { label: s.energy, value: kilojoules(cell.joulesPerClip, boardFigures) ?? '—' },
              {
                label: s.power,
                value: unit(point.avgPowerW === null ? '—' : n(point.avgPowerW, 0), 'W'),
              },
              {
                label: s.powerLimit,
                value: unit(point.enforcedLimitW === null ? '—' : n(point.enforcedLimitW, 0), 'W'),
              },
            ]}
          />
          <PanelSection
            title={s.throughputCost}
            rows={[
              ...RESULTS_Y_METRIC_KEYS.filter((key) => key !== state.yMetric).map((key) => {
                const value = RESULTS_Y_METRICS[key].value(cell, selection);
                return {
                  label: RESULTS_Y_METRICS[key].label[locale],
                  value:
                    value === null ? '—' : `${boardFigures(value)}${RESULTS_Y_METRICS[key].suffix}`,
                };
              }),
              { label: s.videoSecondsPerHour, value: n(point.videoSecondsPerHour, 0) },
              { label: s.perVideo, value: cost ? usd(cost.perVideo) : '—' },
            ]}
          />
          {point.runtime && <PanelRuntime label={s.runtime} value={point.runtime} />}
        </>
      );
    };
    const config: TooltipConfig<PlotPoint> = {
      rulerType: 'crosshair',
      getRulerX: (point, scale) => (scale as ScaleContinuousNumeric<number, number>)(point.x),
      getRulerY: (point, scale) => scale(point.y),
      attachToLayer: 1,
      content: (plot) => {
        const { point } = plot.cell;
        const d = describe(plot);
        const pair = link.current;
        const hint =
          pair &&
          (plot.key === pair.playing
            ? s.tipPlaying
            : plot.key === pair.baseline
              ? s.tipBaseline
              : plot.clips
                ? s.tipClick
                : s.tipHollow);
        const note = reference(plot);
        return chartHoverCard({
          image: pair?.posters[plot.key] ?? undefined,
          imagePending: Boolean(pair && plot.clips && !(plot.key in pair.posters)),
          title: d.title,
          subtitle: [d.subtitle, history ? d.date : null].filter(Boolean).join(' · ') || undefined,
          color: plot.color,
          warning: d.warning,
          metrics: [
            { value: d.yValue, label: y.tab[locale] },
            {
              value: reading(hoverLatency.value(plot.cell, selection), boardFigures) ?? '—',
              label:
                hoverLatency.hoverLabel?.[locale] ??
                axisLabelUnit(resultsMetricLabel(hoverLatency, locale, clip)),
            },
          ],
          summary: [
            s.gpus(point.participating),
            d.strategy,
            d.replicas,
            point.concurrency === null ? null : s.conc(point.concurrency),
          ]
            .filter(Boolean)
            .join(' · '),
          body:
            [note && cardLine(note, 'data-board-note'), hint && cardLine(hint, 'data-clip-hint')]
              .filter(Boolean)
              .join('') || undefined,
        });
      },
      details: (plot, _isOverlay, close) => {
        const { point } = plot.cell;
        const d = describe(plot);
        return (
          <ChartPointDetails
            title={d.title}
            subtitle={d.subtitle}
            color={plot.color}
            date={d.date}
            warning={d.warning}
            // Units ride with the values and the clip shape is named once, in the latency heading,
            // so the labels stay short.
            metrics={[
              { value: d.yValue, label: y.label[locale] },
              { value: unit(d.xValue, x.unit), label: x.label[locale] },
            ]}
            // View telemetry sits in the panel's fixed action row, so it never scrolls away.
            links={[...links(point), { action: 'view-telemetry', label: `${s.viewTelemetry} →` }]}
            onClose={close}
            onAction={(action, event) => {
              event.stopPropagation();
              if (action !== 'view-telemetry') return;
              close();
              onOpen(plot.key, 'popover');
            }}
          >
            {sections(plot)}
            {link.current && plot.clips && (
              <Button
                type="button"
                variant="outline"
                size="xs"
                data-action="compare-below"
                className="mt-3 w-full"
                onClick={(event) => {
                  event.stopPropagation();
                  track('video_results_compare_revealed', { gpu: point.hardwareKey });
                  link.current?.onReveal();
                }}
              >
                {s.compareBelow}
              </Button>
            )}
          </ChartPointDetails>
        );
      },
      // The shared default dims the hovered point; a custom handler replaces it, so it keeps that.
      onHoverStart: (target, point) => {
        target.attr('opacity', 0.8);
        hovered.current = point.key;
        clearTimeout(peekTimer.current);
        const pair = link.current;
        if (pair && point.clips && !(point.key in pair.posters))
          peekTimer.current = setTimeout(() => link.current?.onPeek(point.key), PEEK_DELAY);
        marks.current = { ...marks.current, hover: point.series };
        redraw();
      },
      onHoverEnd: (target) => {
        target.attr('opacity', 1);
        hovered.current = null;
        clearTimeout(peekTimer.current);
        marks.current = { ...marks.current, hover: null };
        redraw();
      },
      onPointClick: (point) => {
        const pair = link.current;
        track('video_results_point_pinned', {
          gpu: point.hardwareKey,
          overlay: point.overlay,
          playable: point.clips,
        });
        // The pinned panel covers the rail; closing it shows this line's row selected.
        if (rowKeys.current.has(point.series)) selectRow(point.series);
        if (!pair || !point.clips) return;
        track('video_results_clip_selected', {
          source: 'chart',
          gpu: point.hardwareKey,
          overlay: point.overlay,
          lossy: isLossy(point.cell.point),
          engine: point.engine,
        });
        pair.onSelect(point.key);
      },
    };
    return { tooltip: config, panel: { describe, links, sections } };
  }, [
    locale,
    s,
    state,
    x,
    xKey,
    y,
    xLabel,
    pflop,
    clip,
    history,
    onOpen,
    redraw,
    selectRow,
    precisions,
  ]);

  const lossySeries = series.filter((item) => item.lossy);
  const cellByKey = useMemo(
    () => new Map(cells.map((cell) => [resultsPointKey(cell), cell])),
    [cells],
  );
  // New scale objects rebuild the plot, which closes a pinned panel, so they change only with the data.
  const xScale = useMemo<ScaleConfig>(
    () =>
      x.scale === 'log'
        ? {
            type: 'log',
            domain: logDomain(
              plotted.map((point) => point.x),
              1.25,
            ),
            nice: false,
          }
        : {
            type: 'linear',
            domain: zeroAnchoredDomain(
              plotted.map((point) => point.x),
              1.12,
            ),
            nice: true,
          },
    [x.scale, plotted],
  );
  const yScale = useMemo<ScaleConfig>(() => {
    const values = plotted.map((point) => point.y);
    // Interactivity always reaches real time, the line a deployment races to.
    if (y.scale === 'log')
      return { type: 'log', domain: logDomain([...values, 1], 1.25), nice: false };
    // A log axis cannot place a value at or below zero.
    return logScale && values.every((value) => value > 0)
      ? { type: 'log', domain: logDomain(values, 1.15), nice: false }
      : { type: 'linear', domain: zeroAnchoredDomain(values, 1.15), nice: true };
  }, [y.scale, plotted, logScale]);
  const single = !history && series.length > 0 && series.every((item) => item.measured <= 1);

  let sheet: ReactNode = null;
  if (sheetPoint) {
    const { cell, key } = sheetPoint;
    const d = panel.describe(sheetPoint);
    const cost = cell.cost[state.costBasis];
    const selection = { basis: state.costBasis, tier: state.costTier };
    const playable = sheetPoint.clips && clipLink;
    const poster = clipLink?.posters[key];
    const src = clipLink?.media?.[key] ?? null;
    sheet = (
      <VideoPointSheet
        pointKey={key}
        title={d.title}
        color={sheetPoint.color}
        facts={[d.subtitle, s.gpus(cell.point.participating), d.date, d.warning].filter(
          (fact) => fact !== undefined,
        )}
        // Unread clips show a placeholder; a point read without a first frame or media has none.
        clip={
          !playable || (poster === null && src === null)
            ? null
            : poster === undefined
              ? undefined
              : { poster, src }
        }
        noClips={sheetPoint.clips ? undefined : s.tipHollow}
        prompt={clipLink?.prompt ?? null}
        metrics={[
          [y.label[locale], d.yValue],
          [
            RESULTS_X_METRICS.p50.label[locale],
            unit(reading(RESULTS_X_METRICS.p50.value(cell, selection), boardFigures) ?? '—', 's'),
          ],
          [s.perClip, cost ? usd(cost.perVideo) : '—'],
          [s.energy, kilojoules(cell.joulesPerClip, boardFigures) ?? '—'],
        ]}
        onCompare={
          playable
            ? () => {
                track('video_results_clip_selected', {
                  source: 'sheet',
                  gpu: sheetPoint.hardwareKey,
                  overlay: sheetPoint.overlay,
                  lossy: isLossy(cell.point),
                  engine: sheetPoint.engine,
                });
                clipLink.onSelect(key);
                closeSheet();
                clipLink.onReveal();
              }
            : undefined
        }
        telemetry={`${s.viewTelemetry} →`}
        onTelemetry={() => {
          closeSheet();
          onOpen(key, 'popover');
        }}
        context={{ gpu: sheetPoint.hardwareKey, overlay: sheetPoint.overlay }}
        anchor={sheetAnchor}
        onOutside={openAt}
        onClose={closeSheet}
      >
        {panel.sections(sheetPoint)}
        <div className="mt-2 flex flex-wrap gap-x-5">
          {panel.links(cell.point).map((entry) => (
            <a
              key={entry.action}
              data-action={entry.action}
              href={entry.href}
              target="_blank"
              rel="noreferrer"
              className="inline-flex min-h-11 min-w-11 items-center text-brand-fill hover:underline"
              onClick={() => track('video_results_sheet_link_opened', { action: entry.action })}
            >
              {entry.label}
            </a>
          ))}
        </div>
      </VideoPointSheet>
    );
  }

  const figure = (
    <D3Chart<PlotPoint>
      ref={chart}
      chartId={VIDEO_RESULTS_CHART_ID}
      testId="video-results-chart"
      data={plotted}
      height={PLOT_HEIGHT}
      // The x title centres on the plot, so a wide left margin pushes the zh title past the
      // right edge at 320 px in DM Sans.
      margin={{ top: 24, right: 28, bottom: 64, left: 72 }}
      watermark="logo"
      transitionDuration={transition}
      xScale={xScale}
      yScale={yScale}
      xAxis={
        x.scale === 'log'
          ? {
              label: xLabel,
              tickValues: (scale) => {
                const [lo, hi] = (scale as ScaleContinuousNumeric<number, number>).domain();
                return [...new Set(plotted.map((point) => point.x))]
                  .filter((value) => value >= lo && value <= hi)
                  .toSorted((a, b) => a - b);
              },
              tickFormat: (value) => n(Number(value), x.digits),
            }
          : { label: xLabel, tickCount: 6 }
      }
      yAxis={
        y.scale === 'log'
          ? {
              label: yLabel,
              tickValues: (scale) => {
                const log = scale as ScaleContinuousNumeric<number, number>;
                const [lo, hi] = log.domain();
                const fixed = LOG_TICKS.filter((value) => value >= lo && value <= hi);
                // Zoomed in between two of them, the axis takes the scale's own ticks.
                return fixed.length < 2 ? log.ticks(6) : fixed;
              },
              tickFormat: (value) => `${figures(Number(value))}×`,
            }
          : { label: yLabel, tickCount: 6 }
      }
      layers={layers}
      tooltip={tooltip}
      onRender={onRender}
      onExportRender={onExportRender}
      zoom={{
        enabled: true,
        axes: 'both',
        scaleExtent: [1, 20],
        resetEventName: `video_results_zoom_reset_${VIDEO_RESULTS_CHART_ID}`,
      }}
      // A phone's chart has the reset button above it and no room for a line of gestures.
      instructions={phone ? '' : s.controls}
      noDataOverlay={
        plotted.length === 0 ? (
          <EmptyState bare role="status" className="pointer-events-none absolute inset-0 p-8">
            {s.noData}
          </EmptyState>
        ) : undefined
      }
      caption={heading}
      footer={
        single || footer ? (
          <>
            {single && (
              <p
                className="mb-3 text-xs text-muted-foreground"
                data-testid="video-results-single-note"
              >
                {s.singleDeployment}
              </p>
            )}
            {footer}
          </>
        ) : undefined
      }
      // The rail, or an 18rem sidebar without it, keeps its width, so pinning a point's details in
      // its place never reflows the plot. Under 1024 px `results.module.css` moves the rail above
      // the plot and leaves the legend below it.
      legendElement={
        <div
          data-slot="results-legend-stack"
          className={cn('flex flex-col gap-3', history === null ? 'lg:w-96' : 'lg:min-w-72')}
        >
          {history === null && (
            <VideoRaceRail
              board={board}
              clock={clock}
              colorFor={colorFor}
              cellOf={(key) => cellByKey.get(key)}
              focus={focus}
              onFocus={selectRow}
              onHover={hoverRow}
              costTier={state.costTier}
              costBasis={state.costBasis}
              precisions={precisions}
              phone={phone}
            />
          )}
          {/* The rail and the line-end pills name the lines, so the legend lists none. */}
          <ChartLegend
            variant="sidebar"
            isLegendExpanded={legendExpanded}
            onExpandedChange={(expanded) => {
              onLegendExpandedChange(expanded);
              track('video_results_legend_expanded', { enabled: expanded });
            }}
            switches={[
              // Interactivity is always on a log axis.
              ...(y.scale === 'log'
                ? []
                : [
                    {
                      id: 'video-results-log-scale',
                      label: s.logScale,
                      checked: logScale,
                      onCheckedChange: (enabled: boolean) => {
                        writeStage({ ...parseStage(location.search), log: enabled });
                        track('video_results_log_scale_toggled', { enabled });
                      },
                    },
                  ]),
              {
                id: 'video-results-labels',
                label: s.labels,
                checked: labels,
                onCheckedChange: (enabled) => {
                  onLabelsChange(enabled);
                  track('video_results_labels_toggled', { enabled });
                },
              },
              ...(state.lossy || (!history && cells.some((cell) => isLossy(cell.point)))
                ? [
                    {
                      id: 'video-results-lossy',
                      label: s.lossy,
                      checked: state.lossy,
                      infoTooltip: s.lossyHelp,
                      onCheckedChange: (lossy: boolean) => {
                        onUpdate({ lossy });
                        track('video_results_lossy_toggled', { enabled: lossy });
                      },
                    },
                  ]
                : []),
              {
                id: 'video-results-high-contrast',
                label: s.highContrast,
                advanced: true,
                checked: highContrast,
                onCheckedChange: (enabled) => {
                  writeStage({ ...parseStage(location.search), hc: enabled });
                  track('video_results_high_contrast_toggled', { enabled });
                },
              },
            ]}
            onAdvancedExpandedChange={(enabled) =>
              track('video_results_advanced_controls_toggled', { enabled })
            }
            keyIndicators={
              precisions.length > 1 || lossySeries.length > 0 || state.unofficialRun ? (
                <>
                  {precisions.length > 1 && (
                    <ul
                      className="mt-3 flex flex-col gap-1.5 text-xs text-muted-foreground"
                      aria-label={s.precisions}
                      data-testid="results-precision-key"
                    >
                      {/* In the rail's tier order; each keeps the shape its place in `precisions` gives it. */}
                      {precisions.toSorted(tierOrder).map((precision) => (
                        <li
                          key={precision}
                          className="flex items-center gap-2"
                          data-precision={precision}
                        >
                          <SeriesSwatch
                            shape={getShapeKeyForPrecision(precision, precisions)}
                            dashed={false}
                          />
                          {getPrecisionLabel(precision as Precision)}
                        </li>
                      ))}
                    </ul>
                  )}
                  {lossySeries.length > 0 && (
                    <ul
                      className="mt-3 flex flex-col gap-1.5 text-xs text-muted-foreground"
                      aria-label={s.lossySeries}
                      data-testid="results-lossy-key"
                    >
                      {lossySeries.map((item) => (
                        <li
                          key={item.key}
                          className="flex items-center gap-2"
                          data-series={item.key}
                          style={{
                            color: item.overlay ? overlayRunColor(0) : colorFor(item.hardwareKey),
                          }}
                        >
                          <SeriesSwatch
                            shape={getShapeKeyForPrecision(item.precision, precisions)}
                            dashed
                          />
                          <span className="text-muted-foreground">
                            {`${[hardwareLabel(item.hardwareKey), namedPrecision(item.precision, precisions)].filter(Boolean).join(' ')} (${runtimeLabel(item.engine, item.optimizations)})`}
                          </span>
                        </li>
                      ))}
                    </ul>
                  )}
                  {lossySeries.length > 0 && lossyNote}
                  {state.unofficialRun && (
                    <p className="mt-3 flex items-center gap-2 text-xs text-muted-foreground">
                      <span
                        className="inline-block size-3 shrink-0 rounded-full"
                        style={{ background: overlayRunColor(0) }}
                      />
                      {s.unofficial} #{state.unofficialRun}
                    </p>
                  )}
                </>
              ) : undefined
            }
          />
        </div>
      }
    />
  );
  return (
    <>
      {sheet}
      {figure}
    </>
  );
}

/** The results chart, or the inference page's skeleton while the cohort's first read is out. */
export default function VideoResultsChart({
  loading,
  ...props
}: ComponentProps<typeof ResultsChart> & { loading: boolean }) {
  return loading ? (
    <div data-testid="video-results-chart-skeleton">
      <ChartCardSkeleton plotHeight={PLOT_HEIGHT} />
    </div>
  ) : (
    <ResultsChart {...props} />
  );
}
