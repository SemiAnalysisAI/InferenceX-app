'use client';

import * as d3 from 'd3';
import { ChevronUp } from 'lucide-react';
import dynamic from 'next/dynamic';
import { useMemo, useRef, useState } from 'react';

import {
  usePowerXCompareTarget,
  usePowerXIncludeFacility,
  useSetPowerXCompareTarget,
} from './powerx-surface';
import { usePowerLayerHighlight } from './power-layer-highlight';
import { joinHatchPatterns, LAYER_STROKE_OPACITY, layerStyle } from './power-layer-style';
import PowerBreakdownReadout, { type PowerBreakdownReadoutSource } from './PowerBreakdownReadout';
import PowerPartsList from './PowerPartsList';
import { VIDEO_POWERX_NOT_MEASURED } from '@/lib/power/video-powerx-axis';

import { Button } from '@/components/ui/button';
import { ChartButtons } from '@/components/ui/chart-buttons';
import { EmptyState } from '@/components/ui/empty-state';
import { Heading } from '@/components/ui/heading';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select';
import { SegmentedToggle } from '@/components/ui/segmented-toggle';
import { useIsCoarsePointer, useIsMobileViewport } from '@/hooks/useMediaQuery';
import { useThemeColors } from '@/hooks/useThemeColors';
import { useInferenceAnalyticsContext } from '@/components/inference/InferenceContext';
import { track } from '@/lib/analytics/analytics';
import { overlayRunColor } from '@/lib/charts/overlay-run-style';
import { D3Chart } from '@/lib/d3-chart/D3Chart';
import type { CustomLayerConfig, D3ChartHandle, LayerConfig } from '@/lib/d3-chart/D3Chart/types';
import { axisLabelUnit, chartHoverCard } from '@/lib/d3-chart/tooltip-shell';
import { CHART_TYPE } from '@/lib/d3-chart/typography';
import type { ContinuousScale } from '@/lib/d3-chart/types';
import { exportToCsv } from '@/lib/export/csv-export';
import { useLocale } from '@/lib/i18n/use-locale';
import {
  SYSTEM_POWER_CATEGORIES,
  SYSTEM_POWER_MODEL_REVISION,
} from '@/lib/power/system-power-categories';
import { getChartWatermark } from '@/lib/catalog/data-mappings';
import { useUnofficialRun } from '@/providers/unofficial-run-provider';
import { escapeHtml } from '@/lib/shared/utils';
import type { AggDataEntry, InferenceData } from '../types';
import { interactivityAxisTicks } from '../utils/interactivity-format';
import {
  bandAtWatts,
  bandPartsAt,
  bandTarget,
  breakdownPointAtConcurrency,
  breakdownSeriesAtBoundary,
  buildPowerBreakdownsWithOverlays,
  compareBreakdownsAt,
  defaultComparisonInteractivity,
  GPU_POOL_DIMMED_OPACITY,
  GPU_POOLS,
  gpuPoolSegments,
  isHatchedBand,
  MEASURED_POWER_BANDS,
  nearestBreakdownPoint,
  POWER_BAND_OPACITY,
  powerBandsOf,
  powerBreakdownInteractivity,
  powerBreakdownAxis,
  powerBreakdownPointLabels,
  type PowerBreakdownAxis,
  stackedBandsAt,
  stackPowerBands,
  type GpuPool,
  type GpuPoolSegment,
  type PowerBand,
  type PowerBreakdownDisplaySeries,
  type PowerBreakdownPoint,
  type PowerBreakdownSeries,
  type PowerComparedPoints,
  type PowerLayerHighlight,
  type PowerLayerTarget,
  type SystemPowerCategory,
} from '../utils/power-breakdown';
import { powerVariantDash } from '../utils/power-compare';
import { powerXRolePools, type PowerXRole } from '../powerx/powerx-role';
import { POWERX_VOCAB } from '../powerx/powerx-strings';

// The video drill-in reads its deployment's artifact; only the video scenario loads it.
const PowerXVideoGpuSplit = dynamic(() =>
  import('../powerx/PowerXVideoDeployment').then((module) => module.PowerXVideoGpuSplit),
);

export type PowerBreakdownView = 'bars' | 'area';

const STRINGS = {
  en: {
    title: 'System Power Breakdown per GPU',
    subtitle: 'Each point’s whole-system power per GPU, split by what the meter counts',
    source: 'Hardware',
    view: 'Breakdown view',
    collapse: 'Collapse',
    bars: 'Stacked bars',
    area: 'Stacked area',
    xAxis: 'Median Interactivity (tok/s/user)',
    yAxis: 'Power (W/GPU)',
    total: 'All in Measured',
    totalIt: 'IT (no PUE)',
    measured: 'Measured',
    modeled: 'Modeled',
    tdp: 'TDP',
    provisioned: 'All in Provisioned',
    pue: 'PUE',
    extrapolated: 'Partial chassis: the modeled chassis is shared by its measured GPUs.',
    graceModeled: 'Grace sockets are modeled (no validated socket telemetry).',
    clickToCompare: (label: string) => `Click to compare at ${label}`,
    comparedHere: 'Compared here',
    compareAt: (x: string) => `Compare GPUs at ${x}`,
    sliderAt: (x: string) => `Compare At ${x}`,
    sliderAbove: (x: string) => `Compare At ${x} →`,
    sliderBelow: (x: string) => `← Compare At ${x}`,
    note: (revision: string) =>
      `Power model revision ${revision}. Every part is the deployment's share divided by its allocated GPUs, so the stack equals the chart's All in Measured W/GPU. TDP and All in Provisioned are rated references, not measurements.`,
    empty:
      'No point in this view has both validated GPU telemetry and a supported system power model',
    bands: {
      gpu: 'Measured GPU',
      measuredCpu: 'Measured CPU',
      server: 'Server parts',
      fansPsu: 'Fans + PSU loss',
      network: 'Network share',
      facility: 'Facility overhead',
    } satisfies Record<PowerBand, string>,
    pools: POWERX_VOCAB.en.pools,
    poolCount: (gpus: number, w: string) => `${gpus} × ${w} W`,
    categories: {
      gpu: 'GPU',
      measuredCpu: 'Measured CPU',
      cpu: 'CPU',
      memory: 'Memory',
      nic: 'NICs',
      nvswitch: 'NVSwitch',
      storage: 'Storage',
      other: 'PCIe & misc',
      fans: 'Fans',
      psuLoss: 'PSU loss',
      network: 'Network share',
      facility: 'Facility overhead',
    } satisfies Record<SystemPowerCategory, string>,
  },
  zh: {
    title: '每 GPU 系统功耗构成',
    subtitle: '每个点按每 GPU 计的整体系统功耗，拆分为电表计量的各部分',
    source: '硬件',
    view: '构成视图',
    collapse: '收起',
    bars: '堆叠柱状图',
    area: '堆叠面积图',
    xAxis: '中位交互性（tok/s/user）',
    yAxis: '功耗（W/GPU）',
    total: 'All in Measured',
    totalIt: 'IT（不含 PUE）',
    measured: '实测',
    modeled: '建模',
    tdp: 'TDP',
    provisioned: 'All in Provisioned',
    pue: 'PUE',
    extrapolated: '部分机箱：建模的整机箱功耗按实测 GPU 数分摊。',
    graceModeled: 'Grace 插槽功耗为建模值（无有效插槽遥测）。',
    clickToCompare: (label: string) => `点击以在 ${label} 处对比`,
    comparedHere: '当前对比点',
    compareAt: (x: string) => `在 ${x} 处对比各 GPU`,
    sliderAt: (x: string) => `对比点 ${x}`,
    sliderAbove: (x: string) => `对比点 ${x} →`,
    sliderBelow: (x: string) => `← 对比点 ${x}`,
    note: (revision: string) =>
      `功耗模型版本 ${revision}。各部分均为部署分摊值除以已分配 GPU 数，因此堆叠总和等于图表中的 All in Measured W/GPU。TDP 和 All in Provisioned 为额定参考值，并非实测。`,
    empty: '当前视图中没有同时具备有效 GPU 遥测和受支持系统功耗模型的数据点',
    bands: {
      gpu: '实测 GPU',
      measuredCpu: '实测 CPU',
      server: '服务器部件',
      fansPsu: '风扇 + 电源损耗',
      network: '网络分摊',
      facility: '机房开销',
    } satisfies Record<PowerBand, string>,
    pools: POWERX_VOCAB.zh.pools,
    poolCount: (gpus: number, w: string) => `${gpus} × ${w} W`,
    categories: {
      gpu: 'GPU',
      measuredCpu: '实测 CPU',
      cpu: 'CPU',
      memory: '内存',
      nic: '网卡',
      nvswitch: 'NVSwitch',
      storage: '存储',
      other: 'PCIe 及其他',
      fans: '风扇',
      psuLoss: '电源损耗',
      network: '网络分摊',
      facility: '机房开销',
    } satisfies Record<SystemPowerCategory, string>,
  },
};

/**
 * One color per hardware line (the same vendor color as the main chart
 * legend); the six layers step down in opacity of that colour like the Profit
 * Estimator's stacked bars (`POWER_BAND_OPACITY`), modeled layers are hatched
 * at their own stripe angle like its loss segment (`HATCH_ANGLE`), measured
 * layers are solid. The parts list beside the plot carries the per-component
 * detail; hovering a layer, a legend row or a list row raises that layer and
 * fades the rest, and a click pins it.
 */
const SEGMENT_LABEL_MIN_PX = 15;
const SEGMENT_LABEL_MIN_BAND = 30;
const MAX_BAR_PX = 48;
const MARGIN = { top: 40, right: 18, bottom: 56, left: 65 };
/**
 * Touch scrub: the readout above the plot carries the numbers, and the column labels
 * that the top margin keeps room for protrude at most ~10 px above the plot's top
 * (concurrency label at y(total) − 20 with an 8 % y headroom), so the band between
 * the readout and the plot shrinks from 40 px to 24 px, still room for the slider
 * guide's value above the plot (`GUIDE_LABEL_Y`). Mouse charts keep MARGIN.
 */
const TOUCH_MARGIN = { ...MARGIN, top: 24 };
const PLOT_HEIGHT = 380;
/**
 * PowerX on a phone with the touch readout above the plot: the readout carries the
 * numbers, so the plot itself sits at 260 px (188 px inside TOUCH_MARGIN), enough for
 * the stack, the reference lines with their labels, the guide and the scrub rule.
 */
const PHONE_PLOT_HEIGHT = 260;

/** Minimum free width around a column before its total label is drawn. */
const TOTAL_LABEL_MIN_GAP_PX = 46;
const MIN_BAR_PX = 6;
const REFERENCE_LABEL_CHAR_PX = 6.5;
const REFERENCE_LABEL_CLEARANCE_PX = 34;
const BAR_GAP_FRACTION = 0.72;
/** The label that follows the pointer along a layer: name and W/GPU there. */
const CURSOR_LABEL_LINE_HEIGHT = 12;
const CURSOR_LABEL_FONT = `${CHART_TYPE.annotation}px sans-serif`;
const CURSOR_LABEL_CHAR_PX = 6.2;

const CSV_COLUMNS: Record<SystemPowerCategory, string> = {
  gpu: 'measured_gpu_w_per_gpu',
  measuredCpu: 'measured_cpu_w_per_gpu',
  cpu: 'cpu_w_per_gpu',
  memory: 'memory_w_per_gpu',
  nic: 'nic_w_per_gpu',
  nvswitch: 'nvswitch_w_per_gpu',
  storage: 'storage_w_per_gpu',
  other: 'pcie_misc_w_per_gpu',
  fans: 'fans_w_per_gpu',
  psuLoss: 'psu_loss_w_per_gpu',
  network: 'network_share_w_per_gpu',
  facility: 'facility_overhead_w_per_gpu',
};

const watts = d3.format(',.0f');
const percent = d3.format('.0%');
const interactivityFormat = d3.format(',.1f');

interface Column {
  key: string;
  label: string;
  entry: PowerBreakdownPoint;
}

/**
 * Bars sit at each point's interactivity. A bar is as wide as the room to its
 * nearest neighbor allows (capped), so a sweep's tight high-concurrency
 * cluster stays separable while isolated low-concurrency bars stay readable;
 * width carries no data. Each column's hover band runs to the midpoints.
 */
function interactivityColumnLayout(positions: readonly number[], plotWidth: number) {
  return positions.map((center, index) => {
    const left = index === 0 ? 0 : (positions[index - 1] + center) / 2;
    const right = index === positions.length - 1 ? plotWidth : (center + positions[index + 1]) / 2;
    const room = Math.min(
      index === 0 ? Infinity : center - positions[index - 1],
      index === positions.length - 1 ? Infinity : positions[index + 1] - center,
    );
    const edge = 2 * Math.max(0, Math.min(center, plotWidth - center));
    const barWidth = Math.max(
      MIN_BAR_PX,
      Math.min(MAX_BAR_PX, edge, (Number.isFinite(room) ? room : plotWidth) * BAR_GAP_FRACTION),
    );
    return {
      center,
      barWidth,
      hitX: left,
      hitWidth: Math.max(1, right - left),
      room,
    };
  });
}

function hatchId(sectionId: string, band: PowerBand) {
  return `${sectionId}-${band}-hatch`.replaceAll(/[^a-zA-Z0-9_-]/g, '_');
}

let textMeasurer: CanvasRenderingContext2D | null | undefined;
/** Pixel width of a label; a per-character estimate where canvas text is unavailable. */
function measureLabel(text: string, font: string): number {
  try {
    if (textMeasurer === undefined) {
      textMeasurer =
        typeof document === 'undefined' ? null : document.createElement('canvas').getContext('2d');
    }
    if (textMeasurer) {
      textMeasurer.font = font;
      const width = textMeasurer.measureText(text).width;
      if (Number.isFinite(width) && width > 0) return width;
    }
  } catch {
    textMeasurer = null;
  }
  return text.length * CURSOR_LABEL_CHAR_PX;
}

/** The tooltip's layer swatch: a solid tint when measured, a dashed outline when modeled. */
const tooltipSwatch = (band: PowerBand, color: string) =>
  `<span style="display:inline-block;width:8px;height:8px;border-radius:1px;margin-right:4px;vertical-align:middle;background:${isHatchedBand(band) ? 'transparent' : color};opacity:${isHatchedBand(band) ? 1 : POWER_BAND_OPACITY[band]};border:1px ${isHatchedBand(band) ? 'dashed' : 'solid'} ${color}"></span>`;

function tooltipHtml(
  series: PowerBreakdownSeries,
  column: Column,
  color: string,
  xLabel: string,
  t: (typeof STRINGS)['en'],
  totalLabel: string = t.total,
  highlight: PowerLayerHighlight | null = null,
  pools: readonly GpuPool[] = [],
  locale: 'en' | 'zh' = 'en',
) {
  const { entry } = column;
  const poolSegments = pools.length > 0 ? gpuPoolSegments(entry) : null;
  const bands = powerBandsOf(series.categories);
  const cell = (value: number) =>
    `<td class="pr-2 text-right tabular-nums">${watts(value)} W</td><td class="text-right tabular-nums text-muted-foreground">${percent(value / entry.totalWattsPerGpu)}</td>`;
  // Top layer first, as the stack reads; a layer made of several parts lists them under
  // its subtotal, a single-part layer is its own row.
  const rows = stackPowerBands(entry, bands)
    .toReversed()
    .map((band) => {
      const label = t.bands[band.key];
      const basis = MEASURED_POWER_BANDS.has(band.key) ? t.measured : t.modeled;
      const bold = highlight?.band === band.key && highlight.category === null;
      const parts = bandPartsAt(entry, band.key);
      const suffix = band.key === 'facility' ? ` (${t.pue} ${entry.pue})` : '';
      const poolRows =
        band.key === 'gpu' && poolSegments
          ? poolSegments
              .toReversed()
              .map(
                (segment) =>
                  `<tr data-pool="${segment.pool}" class="${pools.includes(segment.pool) ? '' : 'text-muted-foreground'}"><td class="pr-2 pl-4">${escapeHtml(`${t.pools[segment.pool]} · ${t.poolCount(segment.gpus, watts(segment.watts))}`)}</td><td></td>${cell(segment.layerWatts)}</tr>`,
              )
              .join('')
          : '';
      const partRows =
        poolRows ||
        (parts.length > 1
          ? parts
              .toReversed()
              .map(
                (part) =>
                  `<tr data-category="${part.category}" class="${highlight?.category === part.category ? 'font-semibold' : 'text-muted-foreground'}"><td class="pr-2 pl-4">${escapeHtml(t.categories[part.category])}</td><td></td>${cell(part.watts)}</tr>`,
              )
              .join('')
          : '');
      return `<tr data-band="${band.key}" class="font-semibold${bold ? ' bg-muted/60' : ''}"><td class="pr-2">${tooltipSwatch(band.key, color)}${escapeHtml(label)}${escapeHtml(suffix)}</td><td class="pr-2 font-normal text-muted-foreground">${basis}</td>${cell(band.watts)}</tr>${partRows}`;
    })
    .join('');
  // The model revision and the rated-reference caveat live here rather than
  // under the chart, so the panel reads as data first.
  // A video deployment measures the GPU boards only: no model revision applies to it.
  const notes = (
    entry.point.video
      ? [VIDEO_POWERX_NOT_MEASURED[locale]]
      : [
          entry.chassisBasis === 'extrapolated' ? t.extrapolated : null,
          // Flag a missing Grace reading only: most x86 hosts have no CPU telemetry.
          entry.cpuBasis === 'modeled' &&
          entry.point.modeledSystemPower?.status === 'supported' &&
          entry.point.modeledSystemPower.unit === 'nvl72-tray'
            ? t.graceModeled
            : null,
          t.note(SYSTEM_POWER_MODEL_REVISION.slice(0, 7)),
        ]
  )
    .filter(Boolean)
    .map(
      (note) =>
        `<div class="mt-1 text-2xs leading-[14px] text-muted-foreground">${escapeHtml(note!)}</div>`,
    )
    .join('');
  return `<div data-testid="power-breakdown-tooltip">${chartHoverCard(
    {
      title: series.label,
      subtitle: column.label,
      color,
      metrics: [
        {
          value: watts(entry.totalWattsPerGpu),
          label: `${totalLabel} · ${axisLabelUnit(t.yAxis)}`,
        },
        {
          value: interactivityFormat(entry.interactivity),
          label: axisLabelUnit(xLabel),
        },
      ],
      body: `<table class="text-xs"><tbody>${rows}</tbody></table>${notes}`,
      summary: entry.configLabel || undefined,
    },
    { pinned: false, maxWidth: 360 },
  )}</div>`;
}

interface CursorLabel {
  band: PowerBand;
  /** The GPU pool under the cursor when the GPU role splits the GPU layer. */
  pool?: GpuPool;
  x: number;
  y: number;
  watts: number;
  /** Second line: what a click here does (compare at this column, or it is the compared one). */
  hint: string | null;
}

/**
 * The slider guide's value sits above the plot, in the top margin, so it can never
 * land on a reference line's label (All in Provisioned runs along the plot's top)
 * nor on a column's concurrency label, which protrudes at most ~10 px above it.
 */
const GUIDE_LABEL_Y = -12;
/**
 * Where the slider sits against a chip's points (in interactivity order): past the
 * last, before the first, or within (`null`), where the guide is drawn at its value.
 */
export function sliderGuideRange(
  guideAt: number | null,
  interactivities: readonly number[],
): 'above' | 'below' | null {
  if (guideAt === null || interactivities.length === 0) return null;
  if (guideAt > interactivities.at(-1)!) return 'above';
  if (guideAt < interactivities[0]) return 'below';
  return null;
}

/** The compared outline in area view: a slim column around the point, not a bar's width. */
const AREA_MARKER_PX = 16;
const GUIDE_HIT_HALF_WIDTH = 5;
const SCRUB_DOT_RADIUS = 5;

/** A finger landed, moved to another column, or the gesture became a page scroll. */
export type ScrubPhase = 'start' | 'move' | 'cancel';

/**
 * Touch scrub (PowerX on coarse pointers): the column nearest a plot x, by the
 * distance to each column's centre, so a finger anywhere across the plot reads
 * a column and the hit bands' edges carry no meaning.
 */
export function nearestColumnIndex(centers: readonly number[], x: number): number | null {
  if (centers.length === 0) return null;
  let best = 0;
  for (let index = 1; index < centers.length; index += 1) {
    if (Math.abs(centers[index] - x) < Math.abs(centers[best] - x)) best = index;
  }
  return best;
}

/**
 * A finger-driven gesture on the drill-down: the scrubbed column index while a
 * touch moves across the plot. Mouse pointers never scrub; they keep the hover
 * label and the click.
 */
export interface ScrubControls {
  /** The column the readout shows (held by React), drawn as the rule on render. */
  index: number | null;
  onScrub: (index: number | null, phase: ScrubPhase) => void;
}

/** One stacked area: a band, or under a GPU role one GPU pool (or the unsplit GPU layer). */
interface AreaValue {
  x: number;
  y0: number;
  y1: number;
  defined: boolean;
}

interface AreaPiece {
  key: PowerBand;
  pool: GpuPool | null;
  whole: boolean;
  values: AreaValue[];
}

/**
 * CSV columns a GPU role adds: each pool's GPUs, measured W/GPU and slice of the GPU
 * layer. A point that cannot split reads "aggregated" (or "no pool telemetry"), never 0.
 */
const ROLE_CSV_COLUMNS = [
  'prefill_gpus',
  'prefill_measured_w_per_gpu',
  'prefill_gpu_layer_w_per_gpu',
  'decode_gpus',
  'decode_measured_w_per_gpu',
  'decode_gpu_layer_w_per_gpu',
];

function roleCsvCells(entry: PowerBreakdownPoint): (string | number)[] {
  const segments = gpuPoolSegments(entry);
  if (!segments) {
    const reason = entry.point.disagg ? 'no pool telemetry' : 'aggregated';
    return ROLE_CSV_COLUMNS.map(() => reason);
  }
  return segments.flatMap((segment) => [segment.gpus, segment.watts, segment.layerWatts]);
}

/** A stacked bar segment; GPU segments carry their pool when the GPU role splits them. */
interface PoolStackSegment {
  key: PowerBand;
  y0: number;
  y1: number;
  watts: number;
  column: Column;
  pool: GpuPool | null;
}

function BreakdownChart({
  sectionId,
  series,
  color,
  view,
  xLabel,
  t,
  markedIndex = null,
  onColumnClick,
  guideAt = null,
  pinned = false,
  onGuideClick,
  totalLabel,
  highlight,
  onHover,
  onUnpin,
  scrub,
  plotHeight = PLOT_HEIGHT,
  pools,
  unofficial,
  axis,
}: {
  sectionId: string;
  /** An overlay (unofficial) run's series: stamped with the unofficial watermark. */
  unofficial: boolean;
  /** What the x reads in: interactivity, or the video X-Axis Metric. */
  axis: PowerBreakdownAxis;
  series: PowerBreakdownSeries;
  color: string;
  view: PowerBreakdownView;
  /** Plot height in px; PowerX phones with the readout above the plot use `PHONE_PLOT_HEIGHT`. */
  plotHeight?: number;
  xLabel: string;
  t: (typeof STRINGS)['en'];
  /** What the stack total is called in the tooltip (All in Measured, or IT without PUE). */
  totalLabel?: string;
  /** Column the chip comparison above is reading; outlined so the two views line up. */
  markedIndex?: number | null;
  /** Clicking a column pins the chip comparison's row for this chip to that point. */
  onColumnClick?: (entry: PowerBreakdownPoint) => void;
  /** The slider's interactivity: a faint vertical guide, labelled when it is off the compared column. */
  guideAt?: number | null;
  /** True when the compared column is a pin rather than the slider's nearest point. */
  pinned?: boolean;
  /** The guide, or the column under it, was clicked while pinned: back to the slider. */
  onGuideClick?: () => void;
  /** The layer being told apart (legend, plot or parts list), hovered or pinned. */
  highlight: PowerLayerHighlight | null;
  onHover: (target: PowerLayerTarget | null) => void;
  onUnpin: () => void;
  /**
   * PowerX on touch: a drag across the plot scrubs columns into the readout above
   * the chart instead of the hover label and the tooltip; a tap still clicks.
   */
  scrub?: ScrubControls;
  /**
   * The GPU pools the PowerX GPU role draws: each column's GPU segment splits into its
   * prefill and decode pools (outlined dashed / dotted), the pool left out dimmed. A
   * column that cannot split keeps its GPU segment whole, dimmed.
   */
  pools: readonly GpuPool[];
}) {
  const locale = useLocale();
  const labels = powerBreakdownPointLabels(series.points, axis);
  const splitByRole = pools.length > 0;
  const poolsAt = (entry: PowerBreakdownPoint): GpuPoolSegment[] | null =>
    splitByRole ? gpuPoolSegments(entry) : null;
  /** GPU fill under a role: the pool the role leaves out, and an unsplit GPU layer, dim. */
  const gpuFillScale = (pool: GpuPool | null) =>
    splitByRole && (pool === null || !pools.includes(pool)) ? GPU_POOL_DIMMED_OPACITY : 1;
  const columns: Column[] = series.points.map((entry, index) => ({
    key: `${index}`,
    label: labels[index],
    entry,
  }));
  // One evenly spaced slot per benchmark point, in interactivity order. A sweep's
  // points bunch up at low interactivity, so true positions leave slivers there.
  const xDomain: [number, number] = [-0.6, columns.length - 0.4];
  const layoutFor = (x: ContinuousScale, width: number) =>
    interactivityColumnLayout(
      columns.map((column) => x(Number(column.key))),
      width,
    );
  // The slider's guide: on even spacing it sits between the two columns that bracket the
  // slider (log-interpolated), else at its own interactivity; its nearest column is the
  // one the chip comparison reads when the chip is not pinned.
  const interactivities = columns.map((column) => column.entry.interactivity);
  // Filled by the axis's `tickValues` for its `tickFormat`, which D3 calls right after.
  let tickLabels = new Map<number, string>();
  const guideNearestIndex =
    guideAt === null || !(guideAt > 0)
      ? null
      : interactivities.reduce(
          (best, value, index) =>
            Math.abs(Math.log(value / guideAt)) <
            Math.abs(Math.log(interactivities[best] / guideAt))
              ? index
              : best,
          0,
        );
  const guidePosition = (): number | null => {
    if (guideAt === null || !(guideAt > 0) || columns.length === 0) return null;
    if (guideAt <= interactivities[0]) return 0;
    if (guideAt >= interactivities.at(-1)!) return columns.length - 1;
    const right = interactivities.findIndex((value) => value >= guideAt);
    const a = interactivities[right - 1];
    const b = interactivities[right];
    return right - 1 + (b > a ? Math.log(guideAt / a) / Math.log(b / a) : 0);
  };
  /** A click on a column: its point is compared, or, on the guide's column of a pinned chip, the slider's. */
  const clickColumn = (column: Column) => {
    if (pinned && onGuideClick && Number(column.key) === guideNearestIndex) onGuideClick();
    else onColumnClick?.(column.entry);
  };
  // The column the tooltip is pinned on, by key: the columns are rebuilt on every render.
  const chart = useRef<D3ChartHandle>(null);
  const tooltipPinnedOn = (column: Column) =>
    (chart.current?.getPinnedPoint() as Column | null)?.key === column.key;
  const hintFor = (column: Column): string | null =>
    onColumnClick
      ? Number(column.key) === markedIndex
        ? t.comparedHere
        : t.clickToCompare(column.label)
      : null;
  const references = [
    series.tdpWattsPerGpu === null
      ? null
      : { key: 'tdp', label: t.tdp, value: series.tdpWattsPerGpu, dash: '6,4' },
    series.allInProvisionedWattsPerGpu === null
      ? null
      : {
          key: 'provisioned',
          label: t.provisioned,
          value: series.allInProvisionedWattsPerGpu,
          dash: '2,4',
        },
  ].filter((reference) => reference !== null);
  const yMax =
    Math.max(
      ...columns.map((column) => column.entry.totalWattsPerGpu),
      ...references.map((reference) => reference.value),
    ) * 1.08;
  const bands = powerBandsOf(series.categories);
  const nameOf = (band: PowerBand) => t.bands[band];
  const fill = (band: PowerBand) =>
    isHatchedBand(band) ? `url(#${hatchId(sectionId, band)})` : color;
  const hatchedBands = bands.filter(isHatchedBand);

  // The latest highlight the plot shows, hovered from the plot or set from outside, so
  // the hit handlers can style layers before React has re-rendered.
  const liveHighlight = useRef<PowerLayerHighlight | null>(highlight);
  liveHighlight.current = highlight;
  const cursor = useRef<CursorLabel | null>(null);
  const tooltipElement = useRef<HTMLDivElement | null>(null);
  // The touch gesture in flight: which pointer, and the column it last reported.
  const scrubState = useRef<{ pointerId: number | null; index: number | null }>({
    pointerId: null,
    index: null,
  });
  const scrubRef = useRef(scrub);
  scrubRef.current = scrub;

  const applyEmphasis = (
    group: d3.Selection<SVGGElement, unknown, null, undefined>,
    current: PowerLayerHighlight | null,
  ) => {
    const styleOf = (band: PowerBand) => layerStyle(band, current);
    group
      .selectAll<SVGElement, { key: PowerBand }>('.breakdown-area, .breakdown-bar')
      .each(function (d) {
        const style = styleOf(d.key);
        d3.select(this)
          .attr('data-emphasis', style.emphasis)
          .attr('opacity', style.opacity)
          .attr('stroke-width', style.strokeWidth)
          .attr('stroke-opacity', style.strokeOpacity);
      });
    group.selectAll<SVGPathElement, { key: PowerBand }>('.breakdown-edge').each(function (d) {
      const style = styleOf(d.key);
      const top = d.key === bands.at(-1);
      d3.select(this)
        .attr('opacity', style.opacity)
        .attr('stroke-width', top ? Math.max(2, style.strokeWidth) : style.strokeWidth)
        .attr('stroke-opacity', top ? LAYER_STROKE_OPACITY : style.strokeOpacity);
    });
    group
      .selectAll<SVGTextElement, { key: PowerBand }>('.breakdown-segment-label')
      .attr('opacity', (d) => styleOf(d.key).opacity);
    if (tooltipElement.current) {
      const tooltip = d3.select(tooltipElement.current);
      tooltip
        .selectAll<HTMLTableRowElement, unknown>('tr[data-band]')
        .classed('bg-muted/60', function () {
          return (
            current !== null && this.dataset.band === current.band && current.category === null
          );
        });
      tooltip
        .selectAll<HTMLTableRowElement, unknown>('tr[data-category]')
        .classed('font-semibold', function () {
          return this.dataset.category === current?.category;
        })
        .classed('text-muted-foreground', function () {
          return this.dataset.category !== current?.category;
        });
    }
  };

  const drawCursorLabel = (
    group: d3.Selection<SVGGElement, unknown, null, undefined>,
    width: number,
    height: number,
  ) => {
    const label = cursor.current;
    const text = label
      ? `${label.pool ? t.pools[label.pool] : nameOf(label.band)} · ${watts(label.watts)} W`
      : '';
    const hint = label?.hint ?? '';
    const textWidth = Math.max(
      measureLabel(text, CURSOR_LABEL_FONT),
      measureLabel(hint, CURSOR_LABEL_FONT),
    );
    const lines = hint ? 2 : 1;
    const x = label ? Math.min(Math.max(0, label.x), Math.max(0, width - textWidth)) : 0;
    const y = label
      ? Math.min(
          Math.max(CURSOR_LABEL_LINE_HEIGHT, label.y),
          height - 2 - (lines - 1) * CURSOR_LABEL_LINE_HEIGHT,
        )
      : 0;
    group
      .selectAll<SVGTextElement, CursorLabel>('text.breakdown-cursor-label')
      .data(label ? [label] : [])
      .join('text')
      .attr('class', 'breakdown-cursor-label')
      .attr('data-testid', 'power-breakdown-cursor-label')
      .attr('data-band', (d) => d.band)
      .attr('x', x)
      .attr('y', y)
      .attr('font-size', CHART_TYPE.annotation)
      .attr('font-weight', 600)
      .attr('fill', 'var(--foreground)')
      .attr('stroke', 'var(--background)')
      .attr('stroke-width', 3)
      .attr('paint-order', 'stroke')
      .attr('pointer-events', 'none')
      .text(text)
      .raise();
    // The second line teaches the click where it happens: at this column, or that this is
    // the compared one.
    group
      .selectAll<SVGTextElement, CursorLabel>('text.breakdown-cursor-hint')
      .data(label && hint ? [label] : [])
      .join('text')
      .attr('class', 'breakdown-cursor-hint')
      .attr('data-testid', 'power-breakdown-cursor-hint')
      .attr('x', x)
      .attr('y', y + CURSOR_LABEL_LINE_HEIGHT)
      .attr('font-size', CHART_TYPE.annotation)
      .attr('fill', 'var(--muted-foreground)')
      .attr('stroke', 'var(--background)')
      .attr('stroke-width', 3)
      .attr('paint-order', 'stroke')
      .attr('pointer-events', 'none')
      .text(hint)
      .raise();
  };

  const drawDefs: NonNullable<CustomLayerConfig['render']> = (group) => {
    joinHatchPatterns(group, 'breakdown-hatch', hatchedBands, {
      id: (band) => hatchId(sectionId, band),
      band: (band) => band,
      color: () => color,
    }).attr('data-band', (band) => band);
  };

  /** Concurrency + total labels for a column, unless they would sit under a reference label. */
  const labelledColumnsFor = (ctx: Parameters<NonNullable<CustomLayerConfig['render']>>[1]) => {
    const layout = layoutFor(ctx.xScale as ContinuousScale, ctx.width);
    const y = (ctx.renderedYScale ?? ctx.yScale) as ContinuousScale;
    const center = (key: string) => layout[Number(key)].center;
    const referenceBoxes = [...placeReferenceLabels(ctx).values()].map(({ box }) => box);
    return columns.filter((column) => {
      const { room } = layout[Number(column.key)];
      if (room < TOTAL_LABEL_MIN_GAP_PX) return false;
      const top = y(column.entry.totalWattsPerGpu);
      const box = {
        left: center(column.key) - TOTAL_LABEL_MIN_GAP_PX / 2,
        right: center(column.key) + TOTAL_LABEL_MIN_GAP_PX / 2,
        top: top - REFERENCE_LABEL_CLEARANCE_PX,
        bottom: top,
      };
      return !referenceBoxes.some(
        (other) =>
          box.left < other.right &&
          other.left < box.right &&
          box.top < other.bottom &&
          other.top < box.bottom,
      );
    });
  };

  const drawStack: NonNullable<CustomLayerConfig['render']> = (group, ctx) => {
    const x = ctx.xScale as ContinuousScale;
    const y = (ctx.renderedYScale ?? ctx.yScale) as ContinuousScale;
    tooltipElement.current = ctx.tooltipElement;
    const layout = layoutFor(x, ctx.width);
    const barWidth = (key: string) => layout[Number(key)].barWidth;
    const center = (key: string) => layout[Number(key)].center;
    const labelledColumns = labelledColumnsFor(ctx);
    const segments = columns.flatMap((column) => {
      const columnPools = poolsAt(column.entry);
      return stackPowerBands(column.entry, bands)
        .filter((segment) => segment.watts > 0)
        .flatMap((segment): PoolStackSegment[] =>
          segment.key === 'gpu' && columnPools
            ? columnPools.map((pool) => ({
                key: segment.key,
                y0: pool.y0,
                y1: pool.y1,
                watts: pool.layerWatts,
                column,
                pool: pool.pool,
              }))
            : [{ ...segment, column, pool: null }],
        );
    });

    group
      .selectAll<SVGRectElement, (typeof segments)[number]>('rect.breakdown-bar')
      .data(view === 'bars' ? segments : [], (d) => `${d.column.key}-${d.key}-${d.pool ?? ''}`)
      .join('rect')
      .attr('class', 'breakdown-bar')
      .attr('data-testid', 'power-breakdown-bar')
      .attr('data-band', (d) => d.key)
      .attr('data-pool', (d) => d.pool)
      .attr('x', (d) => center(d.column.key) - barWidth(d.column.key) / 2)
      .attr('width', (d) => barWidth(d.column.key))
      .attr('y', (d) => y(d.y1))
      .attr('height', (d) => Math.max(0, y(d.y0) - y(d.y1)))
      .attr('rx', 1)
      .attr('fill', (d) => fill(d.key))
      .attr(
        'fill-opacity',
        (d) => layerStyle(d.key, null).fillOpacity * (d.key === 'gpu' ? gpuFillScale(d.pool) : 1),
      )
      .attr('stroke', color)
      .attr('stroke-dasharray', (d) =>
        d.pool ? powerVariantDash({ kind: 'role', id: d.pool }) : null,
      );

    // Under a GPU role the GPU band is drawn as its pools where a column splits, and
    // whole (dimmed) where it cannot; each piece is undefined on the other columns.
    const areas = bands.flatMap((key): AreaPiece[] => {
      const valuesFor = (pool: GpuPool | null, whole: boolean) =>
        columns.map((column): AreaValue => {
          const segment = stackPowerBands(column.entry, bands).find(
            (candidate) => candidate.key === key,
          )!;
          const columnPools = key === 'gpu' ? poolsAt(column.entry) : null;
          if (pool === null) {
            return {
              x: center(column.key),
              y0: segment.y0,
              y1: segment.y1,
              defined: !whole || columnPools === null,
            };
          }
          const piece = columnPools?.find((candidate) => candidate.pool === pool);
          return {
            x: center(column.key),
            y0: piece?.y0 ?? segment.y0,
            y1: piece?.y1 ?? segment.y1,
            defined: piece !== undefined,
          };
        });
      if (key !== 'gpu' || !splitByRole) {
        return [{ key, pool: null, whole: false, values: valuesFor(null, false) }];
      }
      const pieces: AreaPiece[] = [
        { key, pool: null, whole: true, values: valuesFor(null, true) },
        ...GPU_POOLS.map((pool) => ({ key, pool, whole: false, values: valuesFor(pool, false) })),
      ];
      return pieces.filter((piece) => piece.values.some((value) => value.defined));
    });
    const area = d3
      .area<AreaValue>()
      .defined((d) => d.defined)
      .x((d) => d.x)
      .y0((d) => y(d.y0))
      .y1((d) => y(d.y1))
      .curve(d3.curveMonotoneX);
    const edge = d3
      .line<AreaValue>()
      .defined((d) => d.defined)
      .x((d) => d.x)
      .y((d) => y(d.y1))
      .curve(d3.curveMonotoneX);
    group
      .selectAll<SVGPathElement, (typeof areas)[number]>('path.breakdown-area')
      .data(view === 'area' ? areas : [], (d) => `${d.key}-${d.pool ?? (d.whole ? 'whole' : '')}`)
      .join('path')
      .attr('class', 'breakdown-area')
      .attr('data-testid', 'power-breakdown-area')
      .attr('data-band', (d) => d.key)
      .attr('data-pool', (d) => d.pool)
      .attr('d', (d) => area(d.values))
      .attr('fill', (d) => fill(d.key))
      .attr(
        'fill-opacity',
        (d) => layerStyle(d.key, null).fillOpacity * (d.key === 'gpu' ? gpuFillScale(d.pool) : 1),
      )
      .attr('stroke', 'none');
    // Each layer's top edge, 1 px in the chip colour; the stack's top edge is the chip's total.
    group
      .selectAll<SVGPathElement, (typeof areas)[number]>('path.breakdown-edge')
      .data(view === 'area' ? areas : [], (d) => `${d.key}-${d.pool ?? (d.whole ? 'whole' : '')}`)
      .join('path')
      .attr('class', 'breakdown-edge')
      .attr('data-band', (d) => d.key)
      .attr('data-pool', (d) => d.pool)
      .attr('d', (d) => edge(d.values))
      .attr('fill', 'none')
      .attr('stroke', color)
      .attr('stroke-dasharray', (d) =>
        d.pool ? powerVariantDash({ kind: 'role', id: d.pool }) : null,
      )
      .attr('pointer-events', 'none');
    group
      .selectAll<SVGCircleElement, Column>('circle.breakdown-total-dot')
      .data(view === 'area' ? columns : [], (d) => d.key)
      .join('circle')
      .attr('class', 'breakdown-total-dot')
      .attr('cx', (d) => center(d.key))
      .attr('cy', (d) => y(d.entry.totalWattsPerGpu))
      .attr('r', 3)
      .attr('fill', color);

    const segmentLabels =
      view === 'bars'
        ? segments.filter(
            (segment) =>
              barWidth(segment.column.key) >= SEGMENT_LABEL_MIN_BAND &&
              y(segment.y0) - y(segment.y1) >= SEGMENT_LABEL_MIN_PX,
          )
        : [];
    group
      .selectAll<SVGTextElement, (typeof segments)[number]>('text.breakdown-segment-label')
      .data(
        segmentLabels.filter((d) => d.key !== 'gpu' || gpuFillScale(d.pool) === 1),
        (d) => `${d.column.key}-${d.key}-${d.pool ?? ''}`,
      )
      .join('text')
      .attr('class', 'breakdown-segment-label')
      .attr('x', (d) => center(d.column.key))
      .attr('y', (d) => (y(d.y0) + y(d.y1)) / 2)
      .attr('dy', '0.35em')
      .attr('text-anchor', 'middle')
      .attr('font-size', CHART_TYPE.annotation)
      .attr('fill', 'var(--foreground)')
      .attr('stroke', 'var(--background)')
      .attr('stroke-width', 3)
      .attr('stroke-opacity', 0.75)
      .attr('paint-order', 'stroke')
      .attr('pointer-events', 'none')
      .text((d) => watts(d.watts));

    group
      .selectAll<SVGTextElement, Column>('text.breakdown-total-label')
      .data(labelledColumns, (d) => d.key)
      .join('text')
      .attr('class', 'breakdown-total-label')
      .attr('data-testid', 'power-breakdown-total')
      .attr('x', (d) => center(d.key))
      .attr('y', (d) => y(d.entry.totalWattsPerGpu) - 6)
      .attr('text-anchor', 'middle')
      .attr('font-size', CHART_TYPE.annotation)
      .attr('font-weight', 600)
      .attr('fill', 'var(--foreground)')
      .attr('stroke', 'var(--background)')
      .attr('stroke-width', 3)
      .attr('paint-order', 'stroke')
      .attr('pointer-events', 'none')
      .text((d) => `${watts(d.entry.totalWattsPerGpu)} W`);

    // Concurrency above the total, so a bar still reads as "c14" on an interactivity axis.
    group
      .selectAll<SVGTextElement, Column>('text.breakdown-concurrency-label')
      .data(labelledColumns, (d) => d.key)
      .join('text')
      .attr('class', 'breakdown-concurrency-label')
      .attr('data-testid', 'power-breakdown-concurrency')
      .attr('x', (d) => center(d.key))
      .attr('y', (d) => y(d.entry.totalWattsPerGpu) - 20)
      .attr('text-anchor', 'middle')
      .attr('font-size', CHART_TYPE.annotation)
      .attr('fill', 'var(--muted-foreground)')
      .attr('stroke', 'var(--background)')
      .attr('stroke-width', 3)
      .attr('paint-order', 'stroke')
      .attr('pointer-events', 'none')
      .text((d) => d.label);

    applyEmphasis(group, liveHighlight.current);
    drawCursorLabel(group, ctx.width, ctx.height);
  };

  const referenceText = (reference: (typeof references)[number]) =>
    `${reference.label} ${watts(reference.value)} W`;

  // A reference label goes where no bar (or its concurrency/total labels)
  // reaches up into it: the right end, else the left end, else the widest
  // clear gap along the line.
  const referenceLabelPlacement = (
    ctx: Parameters<NonNullable<CustomLayerConfig['render']>>[1],
    layout: ReturnType<typeof layoutFor>,
    y: ContinuousScale,
    value: number,
    text: string,
  ): { x: number; anchor: 'start' | 'end' } => {
    const labelWidth = text.length * REFERENCE_LABEL_CHAR_PX + 6;
    const lineY = y(value);
    const blocked = (from: number, to: number) =>
      columns.some((column) => {
        const { center, barWidth, room } = layout[Number(column.key)];
        if (center + barWidth / 2 < from || center - barWidth / 2 > to) return false;
        const labelled = room >= TOTAL_LABEL_MIN_GAP_PX ? REFERENCE_LABEL_CLEARANCE_PX : 0;
        return y(column.entry.totalWattsPerGpu) - labelled < lineY + 2;
      });
    if (!blocked(ctx.width - labelWidth, ctx.width)) {
      return { x: ctx.width - 2, anchor: 'end' };
    }
    if (!blocked(0, labelWidth)) return { x: 2, anchor: 'start' };
    const gap = layout
      .slice(1)
      .map((right, index) => {
        const left = layout[index];
        return {
          from: left.center + left.barWidth / 2 + 4,
          to: right.center - right.barWidth / 2 - 4,
        };
      })
      .filter(({ from, to }) => to - from >= labelWidth && !blocked(from, to))
      .toSorted((a, b) => b.to - b.from - (a.to - a.from))[0];
    return gap ? { x: gap.to, anchor: 'end' } : { x: ctx.width - 2, anchor: 'end' };
  };

  /** Reference label positions plus their boxes, so column labels under them can yield. */
  const placeReferenceLabels = (ctx: Parameters<NonNullable<CustomLayerConfig['render']>>[1]) => {
    const y = (ctx.renderedYScale ?? ctx.yScale) as ContinuousScale;
    const layout = layoutFor(ctx.xScale as ContinuousScale, ctx.width);
    return new Map(
      references.map((reference) => {
        const text = referenceText(reference);
        const width = text.length * REFERENCE_LABEL_CHAR_PX + 6;
        const { x, anchor } = referenceLabelPlacement(ctx, layout, y, reference.value, text);
        const left = anchor === 'end' ? x - width : x;
        const top = y(reference.value) - 4 - 12;
        return [
          reference.key,
          {
            x,
            anchor,
            box: { left, right: left + width, top, bottom: top + 14 },
          },
        ];
      }),
    );
  };

  const drawReferences: NonNullable<CustomLayerConfig['render']> = (group, ctx) => {
    const y = (ctx.renderedYScale ?? ctx.yScale) as ContinuousScale;
    const placement = placeReferenceLabels(ctx);
    group
      .selectAll<SVGLineElement, (typeof references)[number]>('line.breakdown-reference')
      .data(references, (d) => d.key)
      .join('line')
      .attr('class', 'breakdown-reference')
      .attr('data-testid', (d) => `power-breakdown-${d.key}-line`)
      .attr('x1', 0)
      .attr('x2', ctx.width)
      .attr('y1', (d) => y(d.value))
      .attr('y2', (d) => y(d.value))
      .attr('stroke', 'currentColor')
      .attr('stroke-dasharray', (d) => d.dash)
      .attr('opacity', 0.6)
      .attr('pointer-events', 'none');
    group
      .selectAll<SVGTextElement, (typeof references)[number]>('text.breakdown-reference-label')
      .data(references, (d) => d.key)
      .join('text')
      .attr('class', 'breakdown-reference-label')
      .attr('x', (d) => placement.get(d.key)!.x)
      .attr('y', (d) => y(d.value) - 4)
      .attr('text-anchor', (d) => placement.get(d.key)!.anchor)
      .attr('font-size', CHART_TYPE.annotation)
      .attr('fill', 'var(--muted-foreground)')
      .attr('stroke', 'var(--background)')
      .attr('stroke-width', 3)
      .attr('paint-order', 'stroke')
      .attr('pointer-events', 'none')
      .text(referenceText);
  };

  /**
   * The layer under a plot position: the hovered column's segment on bars, or
   * the stack interpolated at that x on the area, plus where its label goes.
   */
  const bandAt = (
    ctx: Parameters<NonNullable<CustomLayerConfig['render']>>[1],
    column: Column,
    mx: number,
    my: number,
  ): CursorLabel | null => {
    const x = ctx.xScale as ContinuousScale;
    const y = (ctx.renderedYScale ?? ctx.yScale) as ContinuousScale;
    const layout = layoutFor(x, ctx.width);
    const value = y.invert(my);
    if (view === 'bars') {
      const { center, barWidth } = layout[Number(column.key)];
      const band = bandAtWatts(stackPowerBands(column.entry, bands), value);
      const pool =
        band?.key === 'gpu'
          ? poolsAt(column.entry)?.find((piece) => value >= piece.y0 && value <= piece.y1)
          : undefined;
      return band
        ? {
            band: band.key,
            pool: pool?.pool,
            x: center + barWidth / 2 + 6,
            y: pool ? (y(pool.y0) + y(pool.y1)) / 2 : (y(band.y0) + y(band.y1)) / 2,
            watts: pool?.layerWatts ?? band.watts,
            hint: hintFor(column),
          }
        : null;
    }
    const stack = stackedBandsAt(
      columns.map((entry) => ({
        x: layout[Number(entry.key)].center,
        entry: entry.entry,
      })),
      mx,
      bands,
    );
    const band = bandAtWatts(stack, value);
    return band
      ? {
          band: band.key,
          x: mx + 12,
          y: my - 10,
          watts: band.watts,
          hint: hintFor(column),
        }
      : null;
  };

  /**
   * The touch scrub's mark: a solid rule on the scrubbed column with a dot on its
   * total, distinct from the slider's dashed guide and the compared column's
   * dashed outline. Drawn from the React-held index on render and straight from
   * the pointer handlers while the finger moves.
   */
  const drawScrubRule = (
    group: d3.Selection<SVGGElement, unknown, null, undefined>,
    ctx: Parameters<NonNullable<CustomLayerConfig['render']>>[1],
    index: number | null,
  ) => {
    const layout = layoutFor(ctx.xScale as ContinuousScale, ctx.width);
    const y = (ctx.renderedYScale ?? ctx.yScale) as ContinuousScale;
    const column = index === null ? null : (columns[index] ?? null);
    const centerOf = (d: Column) => layout[Number(d.key)].center;
    group
      .selectAll<SVGLineElement, Column>('line.breakdown-scrub-rule')
      .data(column ? [column] : [], (d) => d.key)
      .join('line')
      .attr('class', 'breakdown-scrub-rule')
      .attr('data-testid', 'power-breakdown-scrub-rule')
      .attr('data-index', (d) => d.key)
      .attr('x1', centerOf)
      .attr('x2', centerOf)
      .attr('y1', 0)
      .attr('y2', ctx.height)
      .attr('stroke', 'var(--foreground)')
      .attr('stroke-width', 1.5)
      .attr('stroke-opacity', 0.75)
      .attr('pointer-events', 'none')
      .raise();
    group
      .selectAll<SVGCircleElement, Column>('circle.breakdown-scrub-dot')
      .data(column ? [column] : [], (d) => d.key)
      .join('circle')
      .attr('class', 'breakdown-scrub-dot')
      .attr('cx', centerOf)
      .attr('cy', (d) => y(d.entry.totalWattsPerGpu))
      .attr('r', SCRUB_DOT_RADIUS)
      .attr('fill', color)
      .attr('stroke', 'var(--background)')
      .attr('stroke-width', 2)
      .attr('pointer-events', 'none')
      .raise();
  };

  const drawHitAreas: NonNullable<CustomLayerConfig['render']> = (group, ctx) => {
    const layout = layoutFor(ctx.xScale as ContinuousScale, ctx.width);
    const showLabel = (label: CursorLabel | null) => {
      cursor.current = label;
      drawCursorLabel(group, ctx.width, ctx.height);
    };
    const y = (ctx.renderedYScale ?? ctx.yScale) as ContinuousScale;
    const scrubbing = scrub !== undefined;
    const hoverBand = (event: MouseEvent, column: Column) => {
      const [mx, my] = d3.pointer(event, group.node());
      const pinnedLayer = liveHighlight.current?.pinned ? liveHighlight.current : null;
      if (pinnedLayer) {
        // The pinned layer keeps the highlight; its label tracks the pointer's x along it.
        const { center, barWidth } = layout[Number(column.key)];
        const stack =
          view === 'bars'
            ? stackPowerBands(column.entry, bands)
            : stackedBandsAt(
                columns.map((entry) => ({
                  x: layout[Number(entry.key)].center,
                  entry: entry.entry,
                })),
                mx,
                bands,
              );
        const band = stack.find((candidate) => candidate.key === pinnedLayer.band);
        showLabel(
          band && band.watts > 0
            ? {
                band: band.key,
                x: view === 'bars' ? center + barWidth / 2 + 6 : mx + 12,
                y: (y(band.y0) + y(band.y1)) / 2,
                watts: band.watts,
                hint: hintFor(column),
              }
            : null,
        );
        return;
      }
      const found = bandAt(ctx, column, mx, my);
      const next = found ? { ...bandTarget(found.band), pinned: false } : null;
      if (next?.band !== liveHighlight.current?.band || liveHighlight.current?.category) {
        liveHighlight.current = next;
        applyEmphasis(group, next);
        onHover(next ? bandTarget(next.band) : null);
      }
      showLabel(found);
    };
    const hits = group
      .selectAll<SVGRectElement, Column>('rect.breakdown-hit')
      .data(columns, (d) => d.key)
      .join('rect')
      .attr('class', 'breakdown-hit')
      .attr('data-testid', 'power-breakdown-hit')
      .attr('x', (d) => layout[Number(d.key)].hitX)
      .attr('width', (d) => layout[Number(d.key)].hitWidth)
      .attr('y', 0)
      .attr('height', ctx.height)
      .attr('fill', 'var(--foreground)')
      .attr('fill-opacity', 0)
      .style('cursor', onColumnClick ? 'pointer' : 'default')
      // Touch scrub: the readout above the plot replaces the hover label, so the
      // compat mouse events a tap synthesises must not draw it.
      .on('mousemove.layer', (event: MouseEvent, d) => {
        // While the tooltip is pinned nothing follows the pointer.
        if (scrubbing || chart.current?.isPinned()) return;
        hoverBand(event, d);
      })
      .on('mouseleave.layer', (event: MouseEvent) => {
        if (scrubbing) return;
        // Crossing into the next column is not leaving the plot.
        const next = event.relatedTarget;
        if (next instanceof Element && next.classList.contains('breakdown-hit')) return;
        showLabel(null);
        if (liveHighlight.current?.pinned) return;
        if (liveHighlight.current !== null) {
          liveHighlight.current = null;
          applyEmphasis(group, null);
          onHover(null);
        }
      })
      // Under a scrub a tap only holds the column. With a mouse the click belongs to the
      // tooltip's listener (`onPointClick` below), registered after this one: a state update
      // here can flush synchronously inside a trusted click, and the re-render re-registers
      // that listener mid-dispatch, which the browser then skips (the tooltip never pinned).
      // Only the pointer's label goes here.
      .on('click.layer', (_event: MouseEvent, d) => {
        if (scrubbing) clickColumn(d);
        else showLabel(null);
      });
    // Touch scrub: a finger anywhere on the plot reads the nearest column; its moves
    // arrive here through the pointer capture a touch gets on its target. A tap keeps
    // its click (above), a drag past the tap slop produces none. The svg's touch-action
    // stays pan-y, so a vertical pan still scrolls the page (the browser cancels the
    // pointer); it is set to none only while a scrub is in progress.
    const centers = layout.map((slot) => slot.center);
    const svgNode = ctx.layout.svg.node();
    const endScrub = (event: PointerEvent, cancelled: boolean) => {
      const state = scrubState.current;
      if (state.pointerId !== event.pointerId) return;
      state.pointerId = null;
      if (svgNode) svgNode.style.touchAction = 'pan-y';
      if (cancelled) {
        state.index = null;
        scrubRef.current?.onScrub(null, 'cancel');
      }
    };
    hits
      .on('pointerdown.scrub', (event: PointerEvent) => {
        if (!scrubbing || event.pointerType === 'mouse' || event.isPrimary === false) return;
        const target = event.currentTarget as Element & {
          setPointerCapture?: (pointerId: number) => void;
        };
        try {
          target.setPointerCapture?.(event.pointerId);
        } catch {
          // Pointer capture is a convenience: a touch is captured implicitly anyway.
        }
        const [mx] = d3.pointer(event, group.node());
        const index = nearestColumnIndex(centers, mx);
        scrubState.current = { pointerId: event.pointerId, index };
        drawScrubRule(group, ctx, index);
        scrubRef.current?.onScrub(index, 'start');
      })
      .on('pointermove.scrub', (event: PointerEvent) => {
        const state = scrubState.current;
        if (!scrubbing || state.pointerId !== event.pointerId) return;
        if (svgNode) svgNode.style.touchAction = 'none';
        const [mx] = d3.pointer(event, group.node());
        const index = nearestColumnIndex(centers, mx);
        if (index === state.index) return;
        state.index = index;
        drawScrubRule(group, ctx, index);
        scrubRef.current?.onScrub(index, 'move');
      })
      .on('pointerup.scrub', (event: PointerEvent) => endScrub(event, false))
      .on('pointercancel.scrub', (event: PointerEvent) => endScrub(event, true));
    drawScrubRule(group, ctx, scrub?.index ?? null);
    const guides: number[] = guidePosition() === null ? [] : [guidePosition()!];
    group
      .selectAll<SVGRectElement, number>('rect.breakdown-guide-hit')
      .data(guides)
      .join('rect')
      .attr('class', 'breakdown-guide-hit')
      .attr('data-testid', 'power-breakdown-guide-hit')
      .attr('x', (d) => (ctx.xScale as ContinuousScale)(d) - GUIDE_HIT_HALF_WIDTH)
      .attr('width', GUIDE_HIT_HALF_WIDTH * 2)
      .attr('y', 0)
      .attr('height', ctx.height)
      .attr('fill', 'transparent')
      // Only a pinned chip has somewhere to go back to; otherwise the column takes the click.
      .attr('pointer-events', pinned && onGuideClick ? 'all' : 'none')
      .style('cursor', 'pointer')
      .on('click.guide', () => onGuideClick?.())
      .raise();
    return hits;
  };

  const drawMarker: NonNullable<CustomLayerConfig['render']> = (group, ctx) => {
    const layout = layoutFor(ctx.xScale as ContinuousScale, ctx.width);
    const y = ctx.yScale as ContinuousScale;
    const marked = markedIndex === null ? [] : columns.filter((c) => Number(c.key) === markedIndex);
    // The outline wraps what the column draws: its bar (or, on the area, a slim band
    // around its point) and, when they are drawn, its concurrency and total labels.
    // It stops at the x axis rather than crossing it.
    const labelled = new Set(labelledColumnsFor(ctx).map((column) => column.key));
    const markerWidth = (key: string) =>
      view === 'bars'
        ? layout[Number(key)].barWidth
        : Math.min(AREA_MARKER_PX, layout[Number(key)].barWidth);
    const markerTop = (d: Column) => y(d.entry.totalWattsPerGpu) - (labelled.has(d.key) ? 30 : 8);
    group
      .selectAll<SVGRectElement, Column>('rect.breakdown-compared')
      .data(marked, (d) => d.key)
      .join('rect')
      .attr('class', 'breakdown-compared')
      .attr('data-testid', 'power-breakdown-compared')
      .attr('x', (d) => layout[Number(d.key)].center - markerWidth(d.key) / 2 - 4)
      .attr('width', (d) => markerWidth(d.key) + 8)
      .attr('y', markerTop)
      .attr('height', (d) => Math.max(0, ctx.height - markerTop(d)))
      .attr('rx', 4)
      .attr('fill', 'none')
      .attr('stroke', 'var(--foreground)')
      .attr('stroke-opacity', 0.55)
      .attr('stroke-dasharray', '4,3')
      .attr('pointer-events', 'none');
    // One mental model: the slider is the global guide, the dashed outline this chip's point.
    // The guide's value is labelled only when it is off the compared column.
    const guideX = guidePosition();
    const guides: number[] = guideX === null ? [] : [guideX];
    const x = ctx.xScale as ContinuousScale;
    group
      .selectAll<SVGLineElement, number>('line.breakdown-guide')
      .data(guides)
      .join('line')
      .attr('class', 'breakdown-guide')
      .attr('data-testid', 'power-breakdown-guide')
      .attr('x1', (d) => x(d))
      .attr('x2', (d) => x(d))
      .attr('y1', 0)
      .attr('y2', ctx.height)
      .attr('stroke', 'var(--muted-foreground)')
      .attr('stroke-width', 1)
      .attr('stroke-opacity', 0.45)
      .attr('stroke-dasharray', '2,3')
      .attr('pointer-events', 'none');
    const guideLabelled = guideX !== null && guideAt !== null && guideNearestIndex !== markedIndex;
    // The guide is clamped to the first or last column when the slider is past this chip's
    // range, so the label then says where the slider is and points the way, its end (or
    // start) on the line; inside the range it centres on the line.
    const offRange = sliderGuideRange(guideAt, interactivities);
    const guideValue = guideAt === null ? '' : `${axis.format(guideAt)}${axis.unit}`;
    const guideText =
      offRange === 'above'
        ? t.sliderAbove(guideValue)
        : offRange === 'below'
          ? t.sliderBelow(guideValue)
          : t.sliderAt(guideValue);
    const guideWidth = measureLabel(guideText, CURSOR_LABEL_FONT);
    const minX = -ctx.layout.margin.left + 2;
    const maxX = ctx.width + ctx.layout.margin.right - 2;
    const guideLabelX = (d: number) =>
      offRange === 'above'
        ? Math.min(Math.max(x(d) + 6, minX + guideWidth), maxX)
        : offRange === 'below'
          ? Math.max(Math.min(x(d) - 6, maxX - guideWidth), minX)
          : Math.min(Math.max(x(d), minX + guideWidth / 2), maxX - guideWidth / 2);
    // The plot's layers are clipped to the plot; the label sits in the top margin, so it
    // goes in an unclipped group of the chart's own.
    const margin = ctx.layout.g
      .selectAll<SVGGElement, null>('g.breakdown-margin-labels')
      .data([null])
      .join('g')
      .attr('class', 'breakdown-margin-labels')
      .attr('pointer-events', 'none');
    // A short stem joins the label to the guide line across the margin.
    margin
      .selectAll<SVGLineElement, number>('line.breakdown-guide-stem')
      .data(guideLabelled ? guides : [])
      .join('line')
      .attr('class', 'breakdown-guide-stem')
      .attr('x1', (d) => x(d))
      .attr('x2', (d) => x(d))
      .attr('y1', GUIDE_LABEL_Y + 3)
      .attr('y2', 0)
      .attr('stroke', 'var(--muted-foreground)')
      .attr('stroke-width', 1)
      .attr('stroke-opacity', 0.45)
      .attr('stroke-dasharray', '2,3');
    margin
      .selectAll<SVGTextElement, number>('text.breakdown-guide-label')
      .data(guideLabelled ? guides : [])
      .join('text')
      .attr('class', 'breakdown-guide-label')
      .attr('data-testid', 'power-breakdown-guide-label')
      .attr('x', guideLabelX)
      .attr('y', GUIDE_LABEL_Y)
      .attr('data-range', offRange ?? 'within')
      .attr('text-anchor', offRange === 'above' ? 'end' : offRange === 'below' ? 'start' : 'middle')
      .attr('font-size', CHART_TYPE.annotation)
      .attr('fill', 'var(--muted-foreground)')
      .attr('stroke', 'var(--background)')
      .attr('stroke-width', 3)
      .attr('paint-order', 'stroke')
      .attr('pointer-events', 'none')
      .text(guideText);
  };

  const layers: LayerConfig<Column>[] = [
    { type: 'custom', key: 'defs', render: drawDefs },
    { type: 'custom', key: `stack-${view}`, render: drawStack },
    { type: 'custom', key: 'references', render: drawReferences },
    { type: 'custom', key: 'marker', render: drawMarker },
    { type: 'custom', key: 'hit', render: drawHitAreas },
  ];

  return (
    <D3Chart<Column>
      ref={chart}
      chartId={`${sectionId}-plot`}
      data={columns}
      height={plotHeight}
      testId={`${sectionId}-plot`}
      watermark={getChartWatermark(unofficial)}
      zoom={{ enabled: false }}
      grabCursor={false}
      instructions=""
      margin={scrub ? TOUCH_MARGIN : MARGIN}
      xScale={{ type: 'linear', domain: xDomain }}
      yScale={{ type: 'linear', domain: [0, yMax], nice: true }}
      xAxis={{
        label: xLabel,
        // Each slot is labelled with its point's interactivity, thinned to fit the plot,
        // at the precision that keeps every shown label distinct.
        tickFormat: (d: d3.AxisDomain) =>
          tickLabels.get(Number(d)) ?? axis.format(interactivities[Number(d)] ?? 0),
        tickValues: (scale) => {
          const [start, end] = (scale as d3.ScaleLinear<number, number>).range();
          const ticks = interactivityAxisTicks(interactivities, end - start);
          // A video axis prints its own values: whole GPUs, not one decimal.
          tickLabels = new Map(
            ticks.map((tick) => [
              tick.index,
              axis.video ? axis.format(interactivities[tick.index]) : tick.label,
            ]),
          );
          return ticks.map((tick) => tick.index);
        },
      }}
      yAxis={{ label: t.yAxis, tickCount: 5 }}
      layers={layers}
      // Touch scrub: the readout carries the column's layers, so no tooltip (and no
      // point sheet on a tap) is attached to the plot.
      tooltip={
        scrub
          ? undefined
          : {
              rulerType: 'none',
              content: (column) =>
                tooltipHtml(
                  series,
                  column,
                  color,
                  xLabel,
                  t,
                  totalLabel,
                  liveHighlight.current,
                  pools,
                  locale,
                ),
              attachToLayer: 4,
              onHoverStart: (selection) => selection.attr('fill-opacity', 0.05),
              onHoverEnd: (selection) => selection.attr('fill-opacity', 0),
              // A click pins the tooltip on its column, as on the scatter chart; a click on
              // the pinned column releases it instead.
              shouldPinPoint: (column) => {
                if (!tooltipPinnedOn(column)) return true;
                chart.current?.dismissTooltip();
                return false;
              },
              // Any mouse click on the plot also drops a pinned layer.
              onPointClick: (column) => {
                clickColumn(column);
                onUnpin();
              },
            }
      }
    />
  );
}

export default function PowerBreakdownPanel({
  chartId,
  data,
  overlayData = [],
  contextLabel,
  xField,
  xLabel,
  selectedKey,
  onSelectKey,
  heading,
  onCollapse,
  layerHighlight,
  onLayerHighlight,
  comparedPoints,
  onPinComparedPoint,
  onUnpinComparedPoint,
  role = 'all',
  view,
  onViewChange,
  highContrastKeys,
}: {
  chartId: string;
  data: InferenceData[];
  /** Unofficial-run overlay points within `data`: their series take the run's colour. */
  overlayData?: readonly InferenceData[];
  contextLabel?: string;
  /**
   * Inline drill-down under a chip-compare bar: the compare legend above the bars already
   * explains the stack, so the title row is one line; the Hardware select and the Stacked
   * bars | Stacked area toggle stay, and a Collapse button closes it.
   */
  onCollapse: () => void;
  /** The hardware line (series key) shown. */
  selectedKey: string;
  onSelectKey: (key: string) => void;
  /** Overrides the panel title and subtitle, e.g. as a drill-down under a comparison. */
  heading?: { title: string; subtitle: string };
  /** The main chart's x field; the breakdown uses it when it is an interactivity axis. */
  xField?: keyof AggDataEntry;
  xLabel?: string;
  /** Shared with the chip comparison's legend on the Breakdown view. */
  layerHighlight: PowerLayerHighlight | null;
  onLayerHighlight: (next: PowerLayerHighlight | null) => void;
  /** Chips compared at a pinned point (series key → concurrency) instead of the slider's. */
  comparedPoints?: PowerComparedPoints;
  /** A column was clicked: the owner pins this chip's compared point to it. */
  onPinComparedPoint?: (series: PowerBreakdownDisplaySeries, entry: PowerBreakdownPoint) => void;
  /** The slider's guide (or the column under it) was clicked: this chip follows the slider again. */
  onUnpinComparedPoint?: (series: PowerBreakdownDisplaySeries) => void;
  /** The PowerX GPU role: off All GPUs each column's GPU segment splits by pool. */
  role?: PowerXRole;
  /** The chart style (`i_pbview`), owned by ChartDisplay. */
  view: PowerBreakdownView;
  /** Off the PowerX layout, whose Chart Config sets it: the drill-down draws the toggle. */
  onViewChange?: (next: PowerBreakdownView) => void;
  /** High Contrast on: the hardware keys the shared palette is built over, as the charts use. */
  highContrastKeys?: string[];
}) {
  const pools = powerXRolePools(role);
  const locale = useLocale();
  const analyticsContext = useInferenceAnalyticsContext();
  const t = STRINGS[locale];
  const interactivity = useMemo(() => powerBreakdownInteractivity(xField), [xField]);
  const axis = useMemo(() => powerBreakdownAxis(xField, locale), [xField, locale]);
  const interactivityLabel = interactivity.fromChart && xLabel ? xLabel : t.xAxis;
  // PowerX drops the facility part while Include facility is off; elsewhere it always counts.
  const includeFacility = usePowerXIncludeFacility();
  const { runIndexByUrl, unofficialRunInfos } = useUnofficialRun();
  const breakdowns = useMemo(
    () =>
      buildPowerBreakdownsWithOverlays(
        data,
        overlayData.length > 0
          ? {
              points: overlayData,
              runIndexByUrl,
              runInfos: unofficialRunInfos ?? [],
            }
          : undefined,
        locale,
        interactivity,
      ).map((entry): PowerBreakdownDisplaySeries => ({
        ...breakdownSeriesAtBoundary(entry, includeFacility),
        overlayRunIndex: entry.overlayRunIndex,
      })),
    [data, overlayData, runIndexByUrl, unofficialRunInfos, locale, interactivity, includeFacility],
  );
  const series = breakdowns.find((entry) => entry.key === selectedKey) ?? breakdowns[0] ?? null;
  // The point the chip comparison reads for this chip: its pinned point, else the one
  // nearest the shared slider. Outlined in the plot; a click pins another.
  const compareTarget = usePowerXCompareTarget();
  const comparedAt = compareTarget ?? defaultComparisonInteractivity(breakdowns);
  const pinnedConcurrency = series ? comparedPoints?.[series.key] : undefined;
  const pinnedEntry =
    series && pinnedConcurrency !== undefined
      ? breakdownPointAtConcurrency(series, pinnedConcurrency, comparedAt)
      : null;
  const comparedEntry =
    pinnedEntry ??
    (series && comparedAt
      ? (compareBreakdownsAt([series], comparedAt).rows[0]?.entry ?? null)
      : null);
  const markedIndex = series && comparedEntry ? series.points.indexOf(comparedEntry) : -1;
  // The parts list reads the compared point; off the comparison's range (a chip picked
  // in the Hardware select that has no bar near the slider) it reads the nearest point.
  const listEntry =
    comparedEntry ??
    (series && comparedAt !== null ? nearestBreakdownPoint(series, comparedAt) : null) ??
    series?.points.at(-1) ??
    null;
  const sectionId = `${chartId}-power-breakdown`;
  // The main chart's vendor color for each hardware line, so a bar here reads
  // as the same series as its line and legend chip above; overlay lines keep
  // their run colour.
  const hwKeys = useMemo(() => [...new Set(data.map((point) => point.hwKey))], [data]);
  const { resolveColor } = useThemeColors({
    highContrast: highContrastKeys !== undefined,
    identifiers: hwKeys,
    activeKeys: hwKeys,
    hcKeys: highContrastKeys,
  });
  const colorOf = (entry: PowerBreakdownDisplaySeries) =>
    entry.overlayRunIndex === undefined
      ? resolveColor(entry.hwKey)
      : overlayRunColor(entry.overlayRunIndex);
  const color = series ? colorOf(series) : 'currentColor';
  const layers = usePowerLayerHighlight(layerHighlight, onLayerHighlight, series?.key);
  const coarsePointer = useIsCoarsePointer();
  const phone = useIsMobileViewport();
  // On a touch-primary device: a drag across the plot scrubs the readout above
  // it, a tap holds the column (pins this chip's compared point) and an explicit
  // button moves the slider; with a mouse the plot keeps its hover label and click.
  const setCompareTarget = useSetPowerXCompareTarget();
  const touchScrub = coarsePointer;
  const [scrubIndex, setScrubIndex] = useState<number | null>(null);
  const scrubBeforeGesture = useRef<number | null>(null);
  // A new compared point (slider, pin, unpin) or another chip ends the scrub: state
  // adjusted during render, so a double-invoked dev render cannot skip the reset.
  const scrubKey = `${series?.key ?? ''}:${comparedAt ?? ''}:${markedIndex}:${pinnedConcurrency ?? ''}`;
  const [scrubFor, setScrubFor] = useState(scrubKey);
  if (scrubFor !== scrubKey) {
    setScrubFor(scrubKey);
    setScrubIndex(null);
  }
  const onScrub = (index: number | null, phase: ScrubPhase) => {
    if (phase === 'start') scrubBeforeGesture.current = scrubIndex;
    // The gesture became a page scroll: back to what the readout showed before it.
    setScrubIndex(phase === 'cancel' ? scrubBeforeGesture.current : index);
  };
  const scrubEntry =
    touchScrub && series && scrubIndex !== null ? (series.points[scrubIndex] ?? null) : null;
  const readoutEntry = scrubEntry ?? comparedEntry ?? listEntry;
  const readoutSource: PowerBreakdownReadoutSource = scrubEntry
    ? 'scrub'
    : pinnedEntry
      ? 'pinned'
      : 'compared';
  const compareAtScrub = () => {
    if (!series || !readoutEntry || !setCompareTarget) return;
    // The slider's own action: a new shared target, which drops every pin.
    setCompareTarget(readoutEntry.interactivity);
    setScrubIndex(null);
    track('powerx_compare_at_scrub', {
      gpu: series.hwKey,
      concurrency: readoutEntry.concurrency,
      interactivity: readoutEntry.interactivity,
      source: readoutSource,
    });
  };

  const exportCsv = () => {
    exportToCsv(
      'InferenceX_power_breakdown',
      [
        'series',
        'configuration',
        'concurrency',
        interactivity.field,
        ...SYSTEM_POWER_CATEGORIES.map((key) => CSV_COLUMNS[key]),
        'all_in_measured_w_per_gpu',
        'pue',
        'chassis_basis',
        'cpu_basis',
        'power_model_revision',
        ...(pools.length > 0 ? ROLE_CSV_COLUMNS : []),
      ],
      breakdowns.flatMap((entry) =>
        entry.points.map((point) => [
          entry.label,
          point.configLabel,
          point.concurrency,
          point.interactivity,
          ...SYSTEM_POWER_CATEGORIES.map((key) => point.wattsPerGpu[key]),
          point.totalWattsPerGpu,
          point.pue,
          point.chassisBasis,
          point.cpuBasis,
          SYSTEM_POWER_MODEL_REVISION,
          ...(pools.length > 0 ? roleCsvCells(point) : []),
        ]),
      ),
      contextLabel ? [contextLabel] : [],
    );
  };

  return (
    <section id={sectionId} className="min-w-0 space-y-3" data-testid="power-breakdown-panel">
      {/* Collapse shares the title's row: an icon button on phones, a text button from md. */}
      <div className="flex items-start gap-2">
        <div className="flex min-w-0 flex-1 flex-wrap items-baseline gap-x-3 gap-y-1">
          <Heading as="h3" level="card">
            {heading?.title ?? t.title}
          </Heading>
          <p className="text-xs text-muted-foreground">{heading?.subtitle ?? t.subtitle}</p>
        </div>
        <Button
          type="button"
          variant="outline"
          size="xs"
          onClick={onCollapse}
          data-testid="power-breakdown-collapse"
          aria-label={t.collapse}
          title={t.collapse}
          className="max-md:w-11 max-md:px-0"
        >
          <ChevronUp className="size-4 md:hidden" aria-hidden />
          <span className="hidden md:inline">{t.collapse}</span>
        </Button>
      </div>
      <p className="export-only hidden text-sm text-muted-foreground">{contextLabel}</p>
      {series === null ? (
        <EmptyState bare className="py-6">
          {t.empty}
        </EmptyState>
      ) : (
        <>
          <div className="no-export flex min-w-0 flex-wrap items-end gap-3">
            <div className="min-w-0 flex-1 basis-64 space-y-1">
              <label
                htmlFor={`${sectionId}-source`}
                className="text-xs font-medium text-muted-foreground"
              >
                {t.source}
              </label>
              <Select
                value={series.key}
                onValueChange={(value) => {
                  onSelectKey(value);
                  track('inference_power_breakdown_source_selected', {
                    ...analyticsContext,
                  });
                }}
              >
                <SelectTrigger
                  id={`${sectionId}-source`}
                  data-testid="power-breakdown-source"
                  className="w-full min-w-0"
                >
                  <SelectValue />
                </SelectTrigger>
                <SelectContent portalled={false}>
                  {breakdowns.map((entry) => (
                    <SelectItem key={entry.key} value={entry.key}>
                      <span className="flex min-w-0 items-center gap-2">
                        <span
                          aria-hidden
                          className="size-2.5 shrink-0 rounded-full"
                          style={{ backgroundColor: colorOf(entry) }}
                        />
                        <span className="truncate">{entry.label}</span>
                      </span>
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
            {onViewChange && (
              <SegmentedToggle<PowerBreakdownView>
                value={view}
                ariaLabel={t.view}
                testId="power-breakdown-view"
                role="group"
                onValueChange={(next) => {
                  onViewChange(next);
                  track('inference_power_breakdown_view_changed', { view: next });
                }}
                options={[
                  {
                    value: 'bars',
                    label: t.bars,
                    testId: 'power-breakdown-view-bars',
                  },
                  {
                    value: 'area',
                    label: t.area,
                    testId: 'power-breakdown-view-area',
                  },
                ]}
              />
            )}
          </div>
          {/* Overview left, detail right from `lg`; the list stacks under the plot below. */}
          <div className="grid min-w-0 grid-cols-1 gap-4 lg:grid-cols-[minmax(0,2fr)_minmax(0,1fr)] lg:items-start">
            <div className="min-w-0">
              {touchScrub && readoutEntry && (
                <PowerBreakdownReadout
                  series={series}
                  entry={readoutEntry}
                  at={axis.at(readoutEntry)}
                  color={color}
                  includeFacility={includeFacility}
                  gpuOnly={Boolean(axis.video)}
                  source={readoutSource}
                  highlight={layers.highlight}
                  onTogglePin={layers.togglePin}
                  onFollowSlider={
                    onUnpinComparedPoint ? () => onUnpinComparedPoint(series) : undefined
                  }
                />
              )}
              <BreakdownChart
                key={`${series.key}-${view}-${role}`}
                sectionId={sectionId}
                series={series}
                unofficial={series.overlayRunIndex !== undefined}
                color={color}
                view={view}
                xLabel={interactivityLabel}
                t={t}
                totalLabel={axis.video ? t.bands.gpu : includeFacility ? t.total : t.totalIt}
                markedIndex={markedIndex >= 0 ? markedIndex : null}
                onColumnClick={
                  onPinComparedPoint ? (entry) => onPinComparedPoint(series, entry) : undefined
                }
                guideAt={comparedAt}
                pinned={pinnedEntry !== null}
                onGuideClick={onUnpinComparedPoint ? () => onUnpinComparedPoint(series) : undefined}
                highlight={layers.highlight}
                onHover={layers.hover}
                onUnpin={layers.unpin}
                scrub={touchScrub ? { index: scrubIndex, onScrub } : undefined}
                plotHeight={touchScrub && phone ? PHONE_PLOT_HEIGHT : PLOT_HEIGHT}
                pools={pools}
                axis={axis}
              />
              {touchScrub && readoutEntry && setCompareTarget && (
                <Button
                  type="button"
                  variant="outline"
                  data-testid="power-breakdown-compare-at"
                  disabled={comparedAt !== null && readoutEntry.interactivity === comparedAt}
                  onClick={compareAtScrub}
                  // Touch-only, so it keeps a 44px target from md up too.
                  className="no-export mt-2 w-full md:h-11"
                >
                  {t.compareAt(`${axis.format(readoutEntry.interactivity)}${axis.unit}`)}
                </Button>
              )}
            </div>
            {listEntry && axis.video ? (
              <PowerXVideoGpuSplit key={listEntry.point.video?.key} point={listEntry.point} />
            ) : (
              listEntry && (
                <PowerPartsList
                  series={series}
                  entry={listEntry}
                  color={color}
                  highlight={layers.highlight}
                  onHover={layers.hover}
                  onTogglePin={layers.togglePin}
                  pools={pools}
                  at={axis.at(listEntry)}
                />
              )
            )}
          </div>
          <div className="max-h-0 overflow-hidden">
            <div id={`${sectionId}-export`} className="p-4" />
          </div>
          <ChartButtons
            chartId={sectionId}
            analyticsPrefix="power_breakdown"
            analyticsContext={analyticsContext}
            hideZoomReset
            onExportCsv={exportCsv}
          />
        </>
      )}
    </section>
  );
}
