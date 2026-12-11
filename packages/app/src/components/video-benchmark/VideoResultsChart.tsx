'use client';

import {
  curveLinear,
  scaleLog,
  select,
  timer,
  type AxisDomain,
  type ScaleContinuousNumeric,
  type Timer,
} from 'd3';
import dynamic from 'next/dynamic';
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
import {
  placeLineLabels,
  placePointLabels,
  renderLineLabels,
} from '@/components/inference/ui/line-label-layer';
import ChartLegend, { type CommonLegendItemProps } from '@/components/ui/chart-legend';
import { ChartPointDetails } from '@/components/ui/chart-point-details';
import { EmptyState } from '@/components/ui/empty-state';
import { UnplottedNote } from '@/components/ui/unplotted-note';
import ChartNotices from '@/components/inference/ui/ChartNotices';
import { ChartCardSkeleton } from '@/components/ui/skeleton';
import { D3Chart, type D3ChartHandle } from '@/lib/d3-chart/D3Chart';
import type {
  LayerConfig,
  RenderContext,
  ScaleConfig,
  TooltipConfig,
} from '@/lib/d3-chart/D3Chart/types';
import { readableTextColor } from '@/lib/d3-chart/contrast-colors';
import { betterCornerLayer } from '@/lib/d3-chart/layers/better-corner';
import {
  axisLabelUnit,
  chartHoverCardImage,
  SCATTER_HOVER_HINT,
  scatterHoverCard,
} from '@/lib/d3-chart/tooltip-shell';
import { CHART_TYPE, px } from '@/lib/d3-chart/typography';
import { track } from '@/lib/analytics/analytics';
import { useIsCoarsePointer } from '@/hooks/useMediaQuery';
import { useLocale } from '@/lib/i18n/use-locale';
import {
  compactAxisTickFormat,
  getShapeKeyForPrecision,
  logTickFormat,
  type ShapeKey,
} from '@/lib/charts/chart-rendering';
import { comparePrecisions } from '@/lib/benchmarks/default-precisions';
import { getHardwareConfig, getModelSortIndex } from '@/lib/catalog/constants';
import { getPrecisionLabel, type Precision } from '@/lib/catalog/data-mappings';
import { formatNumber, getDisplayLabel } from '@/lib/shared/utils';
import { computeToggle } from '@/lib/shared/toggle-set';
import { getLineLabelVendorIcon } from '@/lib/catalog/vendor-logos';
import { overlayRunColor } from '@/lib/charts/overlay-run-style';
import { logDomain, zeroAnchoredDomain } from './chart-domain';
import { BADGE_HEIGHT, badgeBox, labelShift, tapTarget, type Box } from './chart-marks';
import { mayHaveClips, parseStage, writeStage, type StagePair } from './clip-stage';
import { useStageValue } from './use-stage-value';
import type { VideoPoint } from './metrics';
import VideoPointSheet from './VideoPointSheet';
import { serverSplit } from './deployment';
import { engineLabel } from './engines';
import { figures, kilojoules, reading, usd } from './format';
import { isLossy, lossyLabel, runtimeLabel } from './optimizations';
import { REFERENCE_PRECISION } from './precision';
import { repeatability, repeatabilityRows } from './repeatability';
import { hardwareLabel } from './hardware';
import type { ResultCell, ResultsState } from './results';
import {
  RESULTS_X_METRICS,
  RESULTS_Y_METRIC_KEYS,
  RESULTS_Y_METRICS,
  plottedXMetric,
  costTierName,
  resultsClip,
  resultsMetricLabel,
  resultsMetricName,
  resultsPlotSeries,
  resultsUnplotted,
  type ResultsChartPoint,
  type ResultsChartSeries,
} from './results-chart';
import { detailLinks } from './detail-links';
import { resultsNumber as n } from './VideoResultsCharts';

const VideoPointReproduceSheet = dynamic(
  () => import('./VideoReproduceSheet').then((module) => module.VideoPointReproduceSheet),
  { ssr: false },
);

export const VIDEO_RESULTS_CHART_ID = 'video-results-chart';

export const STRINGS = {
  en: {
    unplotted: {
      rate: (points: number, tier: string) =>
        `Not drawn: ${points} ${points === 1 ? 'point has' : 'points have'} no published “${tier}” rate.`,
      power: (points: number) =>
        `Not drawn: ${points} ${points === 1 ? 'point has' : 'points have'} no valid GPU power measurement.`,
    },
    unplottedReason: { rate: 'No published rate', power: 'No GPU power measurement' },
    gpus: (count: number | null) => (count === null ? 'GPU count not recorded' : `${count} GPU`),
    optimal: 'Optimal Only',
    optimalHelp:
      "On: each hardware's Pareto-optimal deployments only. Off: dominated deployments are shown faded.",
    labels: 'Deployment Labels',
    logScale: 'Log Scale',
    highContrast: 'High Contrast',
    lineLabels: 'Line Labels',
    frameworkLabel: 'Framework Line Label',
    singleDeployment:
      'Each hardware has one measured deployment for this workload so far. Frontier curves appear once more GPU counts are measured.',
    noData:
      'No visible hardware has both selected metrics for this workload. Choose another axis metric or show more hardware.',
    controls: 'Shift+Scroll to zoom · Drag to pan · Double-click to reset',
    unofficial: 'Unofficial run',
    unofficialPill: 'unofficial',
    conc: (count: number) => `Conc ${count}`,
    gpusShort: 'GPUs',
    chip: 'Chip',
    gpuOf: (used: number | null, allocated: number | null) =>
      used === null ? '—' : allocated === null ? String(used) : `${used} of ${allocated}`,
    validOf: (valid: number | null, scheduled: number | null, failed: number | null) =>
      `${valid ?? '—'} / ${scheduled ?? '—'}${failed ? ` (${failed} failed)` : ''}`,
    latency: 'Time to generate one clip',
    latencyClip: (seconds: number, fps: number) =>
      `Time to generate one ${seconds} s clip at ${fps} fps`,
    median: 'Median',
    minToMax: 'Min to max',
    clips: (valid: number, scheduled: number) =>
      valid < scheduled ? `${valid} valid clips of ${scheduled}` : `${valid} clips`,
    clipTimes: (min: string, max: string, clips: string) => `${min} to ${max} s across ${clips}`,
    throughputCost: 'Throughput and Cost',
    powerSection: 'Power',
    deployment: 'Deployment',
    replicas: (count: number) => `${count} ${count === 1 ? 'replica' : 'replicas'}`,
    notRecorded: 'Not recorded',
    artifactLink: 'Download artifact',
    reproduceLink: 'Reproduce',
    attention: (backend: string) => `${backend} attention`,
    concurrency: 'Concurrency',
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
    tipPlaying: 'Playing above',
    tipBaseline: 'Baseline above',
    tipClick: 'Click to compare above',
    tipHollow: 'Only filled points have clips',
    compareAbove: 'Compare above ↑',
    perClip: '$ per clip',
  },
  zh: {
    unplotted: {
      rate: (points: number, tier: string) =>
        `图中未绘制 ${points} 个点：“${tier}”下没有公开价格。`,
      power: (points: number) => `图中未绘制 ${points} 个点：没有有效的 GPU 功耗测量。`,
    },
    unplottedReason: { rate: '暂无公开价格', power: '无有效 GPU 功耗测量' },
    gpus: (count: number | null) => (count === null ? '未记录 GPU 数量' : `${count} 张 GPU`),
    optimal: '仅最优',
    optimalHelp: '开启时只显示各硬件的 Pareto 最优部署；关闭时以淡色显示被支配的部署。',
    labels: '部署标签',
    logScale: '对数缩放',
    highContrast: '高对比度',
    lineLabels: '曲线标签',
    frameworkLabel: '曲线框架标签',
    singleDeployment:
      '目前该工作负载在每种硬件上只测得一种部署。测得更多 GPU 数量的部署后，将显示前沿曲线。',
    noData: '当前工作负载下，没有可见硬件同时具备所选的两项指标。请更换坐标轴指标或显示更多硬件。',
    controls: 'Shift+滚轮缩放 · 拖动平移 · 双击重置',
    unofficial: '非官方运行',
    unofficialPill: '非官方',
    conc: (count: number) => `并发 ${count}`,
    gpusShort: 'GPU',
    chip: '芯片',
    gpuOf: (used: number | null, allocated: number | null) =>
      used === null ? '—' : allocated === null ? String(used) : `${used} / ${allocated}`,
    validOf: (valid: number | null, scheduled: number | null, failed: number | null) =>
      `${valid ?? '—'} / ${scheduled ?? '—'}${failed ? `（${failed} 失败）` : ''}`,
    latency: '生成一条视频的耗时',
    latencyClip: (seconds: number, fps: number) => `生成一段 ${seconds} 秒、${fps} fps 视频的耗时`,
    median: '中位',
    minToMax: '最短至最长',
    clips: (valid: number, scheduled: number) =>
      valid < scheduled ? `${scheduled} 条视频中 ${valid} 条有效` : `${valid} 条视频`,
    clipTimes: (min: string, max: string, clips: string) => `${clips}：${min}–${max} s`,
    throughputCost: '吞吐与成本',
    powerSection: '功耗',
    deployment: '部署',
    replicas: (count: number) => `${count} 个副本`,
    notRecorded: '未记录',
    artifactLink: '下载产物',
    reproduceLink: '复现',
    attention: (backend: string) => `${backend} 注意力`,
    concurrency: '并发数',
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
    tipPlaying: '正在上方播放',
    tipBaseline: '在上方作为基线播放',
    tipClick: '点击即可在上方对比',
    tipHollow: '只有实心点有视频',
    compareAbove: '在上方对比 ↑',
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
  /** The points its line joins, in order: its frontier, or its best point without one. */
  line: readonly string[];
}

/** What the marks layer reads on every redraw; kept in a ref so it never rebuilds the plot. */
interface MarkInputs {
  link: ClipLink | undefined;
  /** The hovered point's series. */
  hover: string | null;
  /** The hovered legend row's hardware, which dims every other hardware. */
  spotlight: string | null;
  pills: readonly SeriesPill[];
  /** The point whose sheet a touch screen has open. */
  sheet: string | null;
  /** Line Labels: the pills at all. Framework Line Label: each lossless pill names its engine. */
  lineLabels: boolean;
  frameworkLabel: boolean;
}

interface PlotSize {
  width: number;
  height: number;
}

type Strings = (typeof STRINGS)['en'] | (typeof STRINGS)['zh'];

/** The chart side of the clip stage: the points its two sides play, and a click that loads one. */
export interface ClipLink extends StagePair {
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

/** Opacity of the hardware a hovered legend row does not name, as on the inference chart. */
const DIMMED = 0.15;
/** Half the side of the square a point's mark takes on the plot, which pills and labels keep off. */
const MARK_REACH = 7;
const pointOpacity = (point: PlotPoint) => (point.optimal ? 1 : 0.35);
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
 * shows point labels only on the focus series: the playing, baseline and hovered ones. Pills
 * and badges sit in groups after every point so no point or label covers them, and copy the
 * points' transforms, so this runs after every plot render, zoom frame, pick and hover,
 * never reordering the points themselves.
 */
function drawMarks(root: Element, size: PlotSize, inputs: MarkInputs, s: Strings) {
  root.querySelector(`.${BADGES}`)?.remove();
  root.querySelector(`.${SHEET_RING}`)?.remove();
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
  const { link, hover, spotlight } = inputs;
  const nodes = new Map<string, SVGGElement>();
  const focus = new Set<string>(hover === null ? [] : [hover]);
  const dimmed = new Set<string>();
  for (const node of points) {
    const point = select<SVGGElement, PlotPoint>(node).datum();
    nodes.set(point.key, node);
    const dim = spotlight !== null && point.hardwareKey !== spotlight;
    if (dim) dimmed.add(point.series);
    node.style.opacity = String(dim ? DIMMED : pointOpacity(point));
    if (link && (point.key === link.playing || point.key === link.baseline))
      focus.add(point.series);
  }
  for (const path of root.querySelectorAll<SVGPathElement>('.line-path'))
    path.style.opacity = dimmed.has(path.dataset.lineKey ?? '') ? String(DIMMED) : '';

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
      .attr('opacity', dimmed.has(point.series) ? DIMMED : null)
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

  // Line labels first, as on the inference chart: its pills, clear of the badges and every point.
  const plotBounds = { left: 0, top: 0, right: size.width, bottom: size.height };
  const badgeBounds = badges.map((box) => ({
    left: box.x0,
    right: box.x1,
    top: box.y0,
    bottom: box.y1,
  }));
  const narrow = size.width < NARROW_PLOT;
  const pills = new Map(inputs.pills.map((pill) => [pill.key, pill]));
  const labelled = select(host as SVGGElement);
  renderLineLabels(
    labelled,
    placeLineLabels(
      inputs.pills.flatMap((pill, index) =>
        // A narrow plot has no room to name every overlay line; it names the focus ones.
        !inputs.lineLabels || (pill.overlay && narrow && !focus.has(pill.key))
          ? []
          : {
              key: pill.key,
              seriesId: pill.key,
              // A narrow plot, or Framework Line Label off, names the hardware alone; the legend
              // names the engine.
              label: narrow || !inputs.frameworkLabel ? pill.short : pill.text,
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
      bounds: plotBounds,
      obstacles: [
        ...badgeBounds,
        ...spots.map((at) => ({
          left: at.x - MARK_REACH,
          right: at.x + MARK_REACH,
          top: at.y - MARK_REACH,
          bottom: at.y + MARK_REACH,
        })),
      ],
      occluders: inputs.pills.map((pill, index) => ({ key: pill.key, points: lines[index] })),
      labelEverySeries: true,
      narrowPillLimit: Infinity,
      iconFor: (label) => getLineLabelVendorIcon(pills.get(label.key)!.hardwareKey),
      configureGroup: (group, label) => {
        const { lossy } = pills.get(label.key)!;
        if (dimmed.has(label.key)) group.style('opacity', DIMMED);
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

  // Point labels: focus series only, placed by the inference chart's point-label layout, above
  // or below each point, inside the plot and off the pills, badges, other points and each other.
  for (const node of points) {
    const label = node.querySelector<SVGTextElement>('.point-label');
    if (!label) continue;
    const point = select<SVGGElement, PlotPoint>(node).datum();
    const badged = link && (point.key === link.playing || point.key === link.baseline);
    label.removeAttribute('transform');
    label.style.display = !badged && focus.has(point.series) && places.get(node) ? '' : 'none';
  }
  placePointLabels(labelled, {
    bounds: plotBounds,
    obstacles: badgeBounds,
    markerReach: MARK_REACH,
  });
  for (const node of points) {
    const label = node.querySelector<SVGTextElement>('.point-label');
    node.toggleAttribute(
      'data-labelled',
      label !== null && label.style.display !== 'none' && label.style.opacity !== '0',
    );
  }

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

/** As AgentX's line labels: a precision is named once two are shown, or when the one shown is not BF16. */
export const namedPrecision = (precision: string, shown: readonly string[]): string | null =>
  shown.length > 1 || precision !== REFERENCE_PRECISION
    ? getPrecisionLabel(precision as Precision)
    : null;

/** "B200 (SGLang)" for a lossless line, "B200 · FirstBlockCache" for a lossy one, as the legend names them. */
export function pillText(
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

/** A series' point shape on its frontier line, dashed for a lossy series, as the chart draws them. */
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
function deploymentText(
  point: DetailPoint,
  replicas: string | null,
  s: Strings,
  locale: 'en' | 'zh',
): string {
  const split =
    serverSplit(point, locale) ??
    [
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

/**
 * What a point's median summarises: its fastest and slowest clip and how many were timed, with a
 * shortfall from the scheduled clips said. Null when neither is known.
 */
function sampleLine({ point, deliveryMin, deliveryMax }: ResultCell, s: Strings): string | null {
  const { valid, scheduled } = point;
  if (valid === null || scheduled === null) return null;
  const clips = s.clips(valid, scheduled);
  return deliveryMin !== null && deliveryMax !== null
    ? s.clipTimes(deliveryMin.toFixed(1), deliveryMax.toFixed(1), clips)
    : valid < scheduled
      ? clips
      : null;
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
  published,
  history,
  state,
  colorFor,
  labels,
  onLabelsChange,
  legendExpanded,
  onLegendExpandedChange,
  onUpdate,
  onOpen,
  onShowPoints,
  clipLink,
  heading,
  footer,
  lossyNote,
  phone = false,
}: {
  /** Official and named-run deployment cells across every GPU count, hidden hardware included. */
  cells: ResultCell[];
  /** Every published point, for a point's repeatability; null until the whole History is read. */
  published: readonly VideoPoint[] | null;
  /** Chip config runs to compare over time; null plots the selected run's deployments. */
  history: ResultCell[] | null;
  state: ResultsState;
  colorFor: (hardwareKey: string) => string;
  labels: boolean;
  onLabelsChange: (labels: boolean) => void;
  legendExpanded: boolean;
  onLegendExpandedChange: (expanded: boolean) => void;
  onUpdate: (patch: Partial<ResultsState>) => void;
  onOpen: (pointKey: string, source: 'popover') => void;
  /** Opens the table of one legend row's deployments. */
  onShowPoints: (hardwareKey: string) => void;
  clipLink?: ClipLink;
  /** Chart title; it sits in the chart caption so image exports carry it. */
  heading?: ReactNode;
  /** Result context under the chart. */
  footer?: ReactNode;
  /** Under the legend's lossy line key, shown while a lossy line is charted. */
  lossyNote?: ReactNode;
  /** The phone layout drops the line of zoom gestures. */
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
    yLabel = resultsMetricLabel(y, locale, null, state.costTier);
  const chart = useRef<D3ChartHandle>(null);
  // Kept out of `layers` and `tooltip`: a new one rebuilds the plot, which closes a pinned panel.
  const link = useRef(clipLink);
  link.current = clipLink;
  const [reproducing, setReproducing] = useState<{
    cell: ResultCell;
    meta: string;
    details: string;
  } | null>(null);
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
  // Hidden hardware is dropped after ranking, so its legend entry still names its engine.
  const ranked = useMemo(() => resultsPlotSeries(cells, history, state), [cells, history, state]);
  const series = useMemo(
    () => ranked.filter((item) => !state.hidden.includes(item.hardwareKey)),
    [ranked, state.hidden],
  );
  // As AgentX: each shown precision takes the next point shape. Hidden hardware still counts, so
  // toggling a GPU never reshapes the others.
  const precisions = useMemo(
    () => [...new Set(ranked.map((item) => item.precision))].toSorted(comparePrecisions),
    [ranked],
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
  const better = y.better === 'higher' ? 1 : -1;
  const pills = useMemo<SeriesPill[]>(
    () =>
      series.flatMap((item) => {
        const end =
          item.frontier.at(-1) ??
          item.points.reduce<ResultsChartPoint | undefined>(
            (best, point) => (!best || better * (point.y - best.y) > 0 ? point : best),
            undefined,
          );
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
                line: (item.frontier.length > 0 ? item.frontier : [end]).map((point) => point.key),
              },
            ]
          : [];
      }),
    [series, s, history, colorFor, better, precisions],
  );
  const logScale = useStageValue('log'),
    highContrast = useStageValue('hc'),
    lineLabels = useStageValue('lineLabels'),
    frameworkLabel = useStageValue('frameworkLabel');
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
  const marks = useRef<MarkInputs>({
    link: clipLink,
    hover: null,
    spotlight: null,
    pills,
    sheet: null,
    lineLabels,
    frameworkLabel,
  });
  marks.current = {
    ...marks.current,
    link: clipLink,
    pills,
    sheet: sheetPoint?.key ?? null,
    lineLabels,
    frameworkLabel,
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
      optimal: point.optimal,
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
          .filter((item) => item.frontier.length > 1)
          .map((item) => [item.key, item.frontier.map((point) => ({ x: point.x, y: point.y }))]),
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
          // A history line joins runs in time order, so x can turn back; a frontier keeps the
          // layer's monotone curve, as on the inference chart.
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
          getOpacity: pointOpacity,
          getLabelText: (point) =>
            history ? (point.cell.metadata.date ?? '') : s.gpus(point.cell.point.participating),
          foreground: 'var(--foreground)',
          hideLabels: !labels || labelsRepeatX,
          dataAttrs: {
            hardware: (point) => point.hardwareKey,
            engine: (point) => point.engine ?? 'na',
            overlay: (point) => String(point.overlay),
            point: (point) => point.key,
            optimal: (point) => String(point.optimal),
            clips: (point) => String(point.clips),
          },
        },
      },
      {
        type: 'custom',
        key: 'video-results-clip-marks',
        render: (group) => {
          const root = group.node();
          if (root && link.current) drawHollow(root);
        },
        onZoom: (group, { width, height }) => {
          const root = group.node();
          if (root) drawMarks(root, { width, height }, marks.current, s);
        },
      },
      betterCornerLayer(
        { maximizeX: x.better === 'higher', maximizeY: y.better === 'higher' },
        locale,
      ),
    ],
    [
      x,
      y,
      locale,
      lines,
      lineColors,
      lineDashes,
      plotted,
      labels,
      s,
      history,
      precisions,
      labelsRepeatX,
    ],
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
    lineLabels,
    frameworkLabel,
    redraw,
  ]);
  const spotlightHardware = useCallback(
    (key: string | null) => {
      marks.current = { ...marks.current, spotlight: key };
      redraw();
    },
    [redraw],
  );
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
    ({ layout, width, height }: RenderContext) => {
      const root = layout.zoomGroup.node();
      if (!root) return;
      const { link: live } = marks.current;
      const still = { ...marks.current, hover: null, link: live && { ...live, pulse: false } };
      drawMarks(root, { width, height }, still, s);
    },
    [s],
  );
  // Read when a point is described, so the artifact reads that land after load do not rebuild the
  // chart and close a pinned point.
  const publishedRef = useRef(published);
  publishedRef.current = published;
  const { tooltip, panel } = useMemo(() => {
    const hoverLatency = RESULTS_X_METRICS[x.rankOn ?? xKey];
    const selection = { basis: state.costBasis };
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
        strategy: serverSplit(point, locale),
        replicas: point.replicas === null ? null : s.replicas(point.replicas),
        warning: overlay ? `✕ #${point.runId}` : undefined,
        yValue: figures(yValue),
        xValue: figures(xValue),
      };
    };
    /** What the Reproduce sheet of a point names it by: the panel's headline and date. */
    const reproduceOf = (plot: PlotPoint) => {
      const d = describe(plot);
      return {
        cell: plot.cell,
        meta: [d.title, d.subtitle, d.strategy].filter(Boolean).join(' · '),
        details: d.date,
      };
    };
    /** The run and artifact links of a point, and its Reproduce sheet. */
    const links = (point: VideoPoint) => [
      {
        action: 'run',
        label: s.runLink,
        href: `https://github.com/SemiAnalysisAI/InferenceX/actions/runs/${encodeURIComponent(point.runId)}`,
        external: true,
      },
      ...detailLinks(point)
        .filter((entry) => entry.action === 'artifact')
        .map((entry) => ({
          action: entry.action,
          label: s.artifactLink,
          href: entry.href,
          external: true,
        })),
      { action: 'reproduce', label: s.reproduceLink },
    ];
    /**
     * What the pinned panel lists under its headline: setup, power, latency, throughput and cost.
     * Power leads the sections so it shows in a panel as tall as the plot, before any scrolling.
     */
    const sections = (plot: PlotPoint) => {
      const { cell } = plot;
      const { point } = cell;
      const d = describe(plot);
      const sample = sampleLine(cell, s);
      const saved = publishedRef.current;
      const repeat = saved && repeatability(point, saved);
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
            deployment={{
              label: s.deployment,
              value: deploymentText(point, d.replicas, s, locale),
            }}
          />
          <PanelSection
            title={s.powerSection}
            rows={[
              ...(state.yMetric === 'kjPerClip'
                ? []
                : [{ label: s.energy, value: kilojoules(cell.joulesPerClip) ?? '—' }]),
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
            title={clip ? s.latencyClip(clip.seconds, clip.fps) : s.latency}
            rows={[
              { label: s.median, value: unit(reading(point.p50) ?? '—', 's') },
              ...(sample ? [{ label: s.minToMax, value: sample }] : []),
              ...(repeat ? repeatabilityRows(repeat, locale) : []),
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
            title={s.throughputCost}
            rows={[
              ...RESULTS_Y_METRIC_KEYS.filter(
                (key) => key !== state.yMetric && key !== 'kjPerClip',
              ).map((key) => ({
                label: resultsMetricLabel(RESULTS_Y_METRICS[key], locale, null, state.costTier),
                value: reading(RESULTS_Y_METRICS[key].value(cell, selection)) ?? '—',
              })),
              { label: s.videoSecondsPerHour, value: n(point.videoSecondsPerHour, 0) },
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
        const runtime = runtimeLabel(plot.cell.metadata.engine, plot.cell.metadata.optimizations);
        return scatterHoverCard({
          notice: d.warning,
          image: pair?.posters[plot.key] ?? undefined,
          imagePending: Boolean(pair && plot.clips && !(plot.key in pair.posters)),
          // Named as the inference scatter names a point: GPU (framework), then what qualifies it.
          title: runtime ? `${d.title} (${runtime})` : d.title,
          color: plot.color,
          aside: [
            namedPrecision(plot.cell.metadata.precision, precisions),
            point.concurrency === null ? null : s.conc(point.concurrency),
          ]
            .filter(Boolean)
            .join(' · '),
          context: history ? d.date : undefined,
          values: [
            { value: d.yValue, label: axisLabelUnit(yLabel) },
            {
              value: reading(hoverLatency.value(plot.cell, selection)) ?? '—',
              label:
                hoverLatency.hoverLabel?.[locale] ??
                axisLabelUnit(resultsMetricLabel(hoverLatency, locale, clip)),
            },
          ],
          setup: [s.gpus(point.participating), d.strategy, d.replicas].filter(Boolean).join(' · '),
          // Video rows: the sample under the median it qualifies, and what a click does to the clips.
          body:
            [
              ['data-clip-sample', sampleLine(plot.cell, s)],
              ['data-clip-hint', hint],
            ]
              .map(([slot, line]) =>
                line
                  ? `<div ${slot} style="margin-top: 2px; font-size: ${px(CHART_TYPE.annotationSub)}; color: var(--muted-foreground);">${line}</div>`
                  : '',
              )
              .join('') || undefined,
          hint: SCATTER_HOVER_HINT[locale],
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
              {
                value: unit(d.yValue, y.unit),
                label: resultsMetricName(y, locale, state.costTier),
              },
              { value: unit(d.xValue, x.unit), label: x.label[locale] },
            ]}
            // The panel is as tall as the plot and scrolls inside, as on the inference chart, so
            // both actions sit in its fixed action row and never scroll away.
            links={[
              ...links(point),
              ...(link.current && plot.clips
                ? [{ action: 'compare-above', label: s.compareAbove }]
                : []),
              { action: 'view-telemetry', label: `${s.viewTelemetry} →` },
            ]}
            onClose={close}
            onAction={(action, event) => {
              event.stopPropagation();
              if (action === 'compare-above') {
                track('video_results_compare_revealed', { gpu: point.hardwareKey });
                link.current?.onReveal();
              }
              if (action === 'reproduce') {
                close();
                setReproducing(reproduceOf(plot));
              }
              if (action !== 'view-telemetry') return;
              close();
              onOpen(plot.key, 'popover');
            }}
          >
            {sections(plot)}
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
          optimal: point.optimal,
          playable: point.clips,
        });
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
    return { tooltip: config, panel: { describe, links, reproduceOf, sections } };
  }, [
    locale,
    s,
    state.costBasis,
    state.costTier,
    state.yMetric,
    state.deadlineSeconds,
    x,
    xKey,
    y,
    xLabel,
    yLabel,
    clip,
    history,
    onOpen,
    redraw,
    precisions,
  ]);

  const hidden = new Set(state.hidden);
  // As on the inference chart, the legend lists only hardware with data on this chart: a GPU
  // without a run, or without a rate or power measurement the Y metric needs, has no row; the
  // chart notices below say which GPUs a missing rate or measurement left out.
  const withData = new Set(
    cells.flatMap((cell) =>
      cell.point.hardwareKey && y.value(cell, { basis: state.costBasis }) !== null
        ? [cell.point.hardwareKey]
        : [],
    ),
  );
  const unplotted = resultsUnplotted(history ?? cells, state);
  /** Hides every listed GPU outside `active`; hidden GPUs this chart does not list stay hidden. */
  const show = (active: ReadonlySet<string>) => {
    // A hidden row no longer reports the pointer leaving it.
    spotlightHardware(null);
    onUpdate({
      hidden: [
        ...state.hidden.filter((key) => !withData.has(key)),
        ...[...withData].filter((key) => !active.has(key)),
      ],
    });
  };
  const active = new Set([...withData].filter((key) => !hidden.has(key)));
  // The inference legend's toggle: a click isolates a shown GPU, restores all from the last one
  // and adds a hidden one back; the row's remove button hides only that GPU.
  const toggle = (key: string) => {
    const next = computeToggle(active, key, withData);
    show(next);
    track('video_results_hardware_toggled', { gpu: key, enabled: next.has(key) });
  };
  const remove = (key: string) => {
    show(new Set([...active].filter((item) => item !== key)));
    track('video_results_hardware_removed', { gpu: key });
  };
  /** "H100 (NVIDIA Sol Engine)": the engines of the GPU's lossless lines, as inference labels a framework. */
  const legendLabel = (key: string) => {
    const engines = [
      ...new Set(
        ranked.flatMap((item) =>
          item.hardwareKey === key && !item.lossy && item.engine ? [engineLabel(item.engine)] : [],
        ),
      ),
    ];
    return getDisplayLabel({
      label: hardwareLabel(key),
      suffix: engines.length > 0 ? `(${engines.join(', ')})` : '',
    });
  };
  const lossySeries = series.filter((item) => item.lossy);
  const legendItems: CommonLegendItemProps[] = [...withData]
    .toSorted((a, b) => getModelSortIndex(a) - getModelSortIndex(b) || a.localeCompare(b))
    .map((key) => ({
      name: key,
      hw: key,
      label: legendLabel(key),
      color: colorFor(key),
      lineDasharray: 'none',
      title: getHardwareConfig(key).gpu,
      isActive: !hidden.has(key),
      onClick: toggle,
      onShowPoints,
    }));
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
    // A log axis cannot place a value at or below zero.
    return logScale && values.every((value) => value > 0)
      ? { type: 'log', domain: logDomain(values, 1.15), nice: false }
      : { type: 'linear', domain: zeroAnchoredDomain(values, 1.15), nice: true };
  }, [plotted, logScale]);
  const yTickFormat = useMemo(() => {
    const domain = yScale.domain as [number, number];
    const format =
      yScale.type === 'log'
        ? logTickFormat(scaleLog().domain(domain))
        : compactAxisTickFormat(domain);
    return (value: AxisDomain) => format(Number(value));
  }, [yScale]);
  const single = !history && series.length > 0 && series.every((item) => item.measured <= 1);

  let sheet: ReactNode = null;
  if (sheetPoint) {
    const { cell, key } = sheetPoint;
    const d = panel.describe(sheetPoint);
    const cost = cell.cost[state.costBasis];
    const selection = { basis: state.costBasis };
    const perSecond = RESULTS_Y_METRICS.usdPerVideoSecond;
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
          [
            RESULTS_X_METRICS.p50.label[locale],
            unit(reading(RESULTS_X_METRICS.p50.value(cell, selection)) ?? '—', 's'),
          ],
          [
            resultsMetricName(RESULTS_Y_METRICS.usdPerClip, locale, state.costTier),
            cost ? usd(cost.perVideo) : '—',
          ],
          [
            resultsMetricName(perSecond, locale, state.costTier),
            reading(perSecond.value(cell, selection)) ?? '—',
          ],
          [s.energy, kilojoules(cell.joulesPerClip) ?? '—'],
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
          {panel.links(cell.point).map((entry) =>
            entry.href ? (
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
            ) : (
              <button
                key={entry.action}
                type="button"
                data-action={entry.action}
                className="inline-flex min-h-11 min-w-11 items-center text-brand-fill hover:underline"
                onClick={() => {
                  closeSheet();
                  setReproducing(panel.reproduceOf(sheetPoint));
                }}
              >
                {entry.label}
              </button>
            ),
          )}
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
      // The inference scatter's axes: ten ticks, `formatNumber` on x, `compactAxisTickFormat` on a
      // linear y and `logTickFormat` on a log y. A GPU-count axis ticks only the measured counts.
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
              tickFormat: (value) => formatNumber(Number(value)),
            }
          : { label: xLabel, tickCount: 10, tickFormat: (value) => formatNumber(Number(value)) }
      }
      yAxis={{ label: yLabel, tickCount: 10, tickFormat: yTickFormat }}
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
        single || footer || unplotted.length > 0 ? (
          <>
            <ChartNotices
              chartId={VIDEO_RESULTS_CHART_ID}
              notices={
                unplotted.length > 0 &&
                unplotted.map(({ reason, chips }) => {
                  const points = chips.reduce((sum, chip) => sum + chip.points, 0);
                  return (
                    <UnplottedNote
                      key={reason}
                      testId="video-unplotted-note"
                      heading={
                        reason === 'rate'
                          ? s.unplotted.rate(points, costTierName(state.costTier, locale))
                          : s.unplotted.power(points)
                      }
                      groups={[
                        {
                          reason,
                          label: s.unplottedReason[reason],
                          chips: chips.map((chip) => ({
                            label: hardwareLabel(chip.hardwareKey),
                            points: chip.points,
                            overlayRunIndex: chip.overlay ? 0 : undefined,
                          })),
                        },
                      ]}
                      unofficial={s.unofficial}
                    />
                  );
                })
              }
            />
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
      // An 18rem sidebar keeps a pinned point's details readable; it is sized before
      // the pin so pinning never reflows the plot.
      legendElement={
        <div className="flex min-h-0 flex-1 flex-col lg:min-w-72">
          <ChartLegend
            variant="sidebar"
            legendItems={legendItems}
            disableActiveSort={false}
            onItemRemove={remove}
            onItemHover={spotlightHardware}
            onItemHoverEnd={() => spotlightHardware(null)}
            isLegendExpanded={legendExpanded}
            onExpandedChange={(expanded) => {
              onLegendExpandedChange(expanded);
              track('video_results_legend_expanded', { enabled: expanded });
            }}
            // As on the inference chart, Reset is off while every listed GPU is shown, even when
            // the link hides hardware this chart does not list, and it shows every GPU again.
            reset={{
              id: 'video-results-legend-reset',
              disabled: active.size >= withData.size,
              onClick: () => {
                onUpdate({ hidden: [] });
                track('video_results_legend_reset');
              },
            }}
            switches={[
              {
                id: 'video-results-log-scale',
                label: s.logScale,
                checked: logScale,
                onCheckedChange: (enabled) => {
                  writeStage({ ...parseStage(location.search), log: enabled });
                  track('video_results_log_scale_toggled', { enabled });
                },
              },
              {
                id: 'video-results-optimal',
                label: s.optimal,
                checked: state.optimal,
                infoTooltip: s.optimalHelp,
                onCheckedChange: (optimal) => {
                  onUpdate({ optimal });
                  track('video_results_optimal_toggled', { enabled: optimal });
                },
              },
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
              {
                id: 'video-results-line-labels',
                label: s.lineLabels,
                advanced: true,
                checked: lineLabels,
                onCheckedChange: (enabled) => {
                  writeStage({ ...parseStage(location.search), lineLabels: enabled });
                  track('video_results_line_labels_toggled', { enabled });
                },
              },
              {
                id: 'video-results-framework-label',
                label: s.frameworkLabel,
                advanced: true,
                checked: frameworkLabel,
                onCheckedChange: (enabled) => {
                  writeStage({ ...parseStage(location.search), frameworkLabel: enabled });
                  track('video_results_framework_label_toggled', { enabled });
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
                      {precisions.map((precision) => (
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
      {reproducing && (
        <VideoPointReproduceSheet
          point={reproducing.cell.point}
          meta={reproducing.meta}
          details={reproducing.details}
          overlay={reproducing.cell.overlay}
          unofficialRun={state.unofficialRun}
          source="chart"
          onClose={() => setReproducing(null)}
        />
      )}
      {figure}
    </>
  );
}

/** The inference page's chart skeleton at this chart's plot height. */
export function VideoResultsChartSkeleton() {
  return (
    <div data-testid="video-results-chart-skeleton">
      <ChartCardSkeleton plotHeight={PLOT_HEIGHT} />
    </div>
  );
}

/** The results chart, or its skeleton while the cohort's first read is out. */
export default function VideoResultsChart({
  loading,
  ...props
}: ComponentProps<typeof ResultsChart> & { loading: boolean }) {
  return loading ? <VideoResultsChartSkeleton /> : <ResultsChart {...props} />;
}
