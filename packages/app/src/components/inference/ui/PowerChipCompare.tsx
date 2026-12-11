'use client';

import * as d3 from 'd3';
import { Pin } from 'lucide-react';
import { useEffect, useId, useMemo, useRef, useState } from 'react';

import { useIsMobileViewport } from '@/hooks/useMediaQuery';
import { useThemeColors } from '@/hooks/useThemeColors';
import { useInferenceAnalyticsContext } from '@/components/inference/InferenceContext';
import { ChartHoverCardBody } from '@/components/ui/chart-hover-card';
import { DisclosureToggle } from '@/components/ui/disclosure-toggle';
import { EmptyState } from '@/components/ui/empty-state';
import { track } from '@/lib/analytics/analytics';
import { getChartWatermark } from '@/lib/catalog/data-mappings';
import { overlayRunColor } from '@/lib/charts/overlay-run-style';
import { FloatingTooltip } from '@/lib/d3-chart/floating-tooltip';
import {
  createLogoWatermark,
  createUnofficialWatermark,
  positionUnofficialWatermarkImage,
} from '@/lib/d3-chart/watermark';
import { useLocale } from '@/lib/i18n/use-locale';
import { getDomainAwareChartWatermark } from '@/lib/runtime/unofficial-domain';
import { cn } from '@/lib/shared/utils';
import { useUnofficialRun } from '@/providers/unofficial-run-provider';
import type { AggDataEntry, InferenceData } from '../types';
import { layerStyle, swatchStyle } from './power-layer-style';
import { usePowerLayerHighlight } from './power-layer-highlight';
import {
  bandPartsAt,
  bandTarget,
  bandWattsPerGpu,
  breakdownItWattsPerGpu,
  breakdownSeriesAtBoundary,
  buildPowerBreakdownsWithOverlays,
  compareBreakdownsAt,
  defaultComparisonInteractivity,
  GPU_POOL_DIMMED_OPACITY,
  GPU_POOLS,
  gpuPoolSegments,
  type GpuPool,
  type GpuPoolSegment,
  layerHighlightOn,
  MEASURED_POWER_BANDS,
  POWER_BANDS,
  powerBreakdownAxis,
  powerBreakdownInteractivity,
  powerLayerEmphasis,
  type PowerBand,
  type PowerBreakdownDisplaySeries,
  type PowerBreakdownPoint,
  type PowerComparedPoints,
  type PowerLayerHighlight,
  type SystemPowerCategory,
} from '../utils/power-breakdown';
import { chipsWithoutSystemModel } from '../utils/power-chip-coverage';
import { PowerBasisPill } from '../powerx/PowerBasisPill';
import { FACILITY_PUE_NOTE } from '@/lib/power/facility-pue';
import { VIDEO_POWERX_NOT_MEASURED } from '@/lib/power/video-powerx-axis';
import { powerXRolePools, type PowerXRole } from '../powerx/powerx-role';
import { POWERX_VOCAB } from '../powerx/powerx-strings';
import {
  usePowerXCompareTarget,
  usePowerXIncludeFacility,
  usePowerXSurface,
} from './powerx-surface';

const STRINGS = {
  en: {
    gpuShare: (pct: string) => `GPU ${pct}`,
    outOfRange: (labels: string) => `Not benchmarked near this interactivity: ${labels}`,
    measured: 'Measured',
    modeled: 'Modeled (hatched)',
    pinnedPoint: (name: string) => `Pinned to ${name} · click to follow Compare At`,
    comparedAt: (x: string, at: string) => `Pinned point at ${x} · Compare At ${at}`,
    legend: 'Power layers',
    key: 'Key',
    unpin: 'Follow Compare At again',
    ofTotal: 'of total',
    bands: {
      gpu: 'GPU',
      measuredCpu: 'Measured CPU',
      server: 'Server parts',
      fansPsu: 'Fans + PSU loss',
      network: 'Network share',
      facility: 'Facility (PUE)',
    } satisfies Record<PowerBand, string>,
    pools: POWERX_VOCAB.en.pools,
    poolShare: (prefill: string, decode: string) => `Prefill ${prefill} · Decode ${decode}`,
    poolCount: (gpus: number, w: string) => `${gpus} × ${w} W`,
    aggregated: 'Aggregated',
    aggregatedNote:
      'Aggregated: every GPU does both prefill and decode, so its GPU layer stays whole.',
    noPoolTelemetry: 'No pool telemetry',
    noPoolTelemetryNote: 'No per-pool GPU telemetry for this run, so its GPU layer stays whole.',
    roleNote:
      'Only the measured GPU layer splits by role; server, network and facility are modeled for the whole deployment.',
    perGpu: 'W per GPU, all-in',
    perGpuIt: 'W per GPU, IT (no PUE)',
    itSubtotal: (watts: string) => `IT ${watts} W`,
    empty: 'No GPU has a benchmark point near Compare At',
    noModel: (labels: string) =>
      `Not shown: ${labels}. Its GPU power is measured, but there is no whole-system model for this setup yet.`,
    video: {
      outOfRange: (labels: string) => `No deployment near this Compare At: ${labels}`,
      perGpu: 'W per GPU, measured GPU board power',
      share: 'GPU only',
      empty: 'No GPU has a deployment with valid measured GPU power near Compare At',
    },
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
      facility: 'Facility (PUE)',
    } satisfies Record<SystemPowerCategory, string>,
  },
  zh: {
    gpuShare: (pct: string) => `GPU ${pct}`,
    outOfRange: (labels: string) => `未在该交互性附近测试：${labels}`,
    measured: '实测',
    modeled: '建模（斜线）',
    pinnedPoint: (name: string) => `已固定在 ${name} · 点击后跟随对比点`,
    comparedAt: (x: string, at: string) => `固定点 ${x} · 对比点 ${at}`,
    legend: '功耗分层',
    key: '图例',
    unpin: '重新跟随对比点',
    ofTotal: '占总功耗',
    bands: {
      gpu: 'GPU',
      measuredCpu: '实测 CPU',
      server: '服务器部件',
      fansPsu: '风扇 + 电源损耗',
      network: '网络分摊',
      facility: '机房开销（PUE）',
    } satisfies Record<PowerBand, string>,
    pools: POWERX_VOCAB.zh.pools,
    poolShare: (prefill: string, decode: string) => `预填充 ${prefill} · 解码 ${decode}`,
    poolCount: (gpus: number, w: string) => `${gpus} × ${w} W`,
    aggregated: '聚合',
    aggregatedNote: '聚合部署：每个 GPU 同时承担预填充和解码，因此其 GPU 层保持完整。',
    noPoolTelemetry: '无分池遥测',
    noPoolTelemetryNote: '该运行没有按 GPU 池的遥测数据，因此其 GPU 层保持完整。',
    roleNote: '只有实测的 GPU 层按角色拆分；服务器、网络和机房开销均按整个部署建模。',
    perGpu: '每 GPU 整体功耗（W）',
    perGpuIt: '每 GPU IT 功耗（W，不含 PUE）',
    itSubtotal: (watts: string) => `IT ${watts} W`,
    empty: '没有 GPU 在对比点附近有基准测试点',
    noModel: (labels: string) => `未显示：${labels}。其 GPU 功耗为实测，但该配置暂无整机功耗模型。`,
    video: {
      outOfRange: (labels: string) => `该对比点附近没有部署：${labels}`,
      perGpu: '每 GPU 实测 GPU 板卡功耗（W）',
      share: '仅 GPU',
      empty: '没有 GPU 在对比点附近有具备有效 GPU 实测功耗的部署',
    },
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
      facility: '机房开销（PUE）',
    } satisfies Record<SystemPowerCategory, string>,
  },
};

const watts = d3.format(',.0f');
const pct = d3.format('.0%');
const MIN_LABEL_SHARE = 0.08;

/** One hue for the shared legend: the layers are told apart by name, not by chip colour. */
const LEGEND_COLOR = 'var(--muted-foreground)';
/** The pin accent, on the pin glyph and the pinned row's point so both read as "off Compare at". */
export const PIN_ACCENT_CLASS = 'text-secondary dark:text-primary';

/** A GPU pool's outline: prefill dashed, decode dotted, like the chart's role lines. */
const poolOutline = (pool: GpuPool): React.CSSProperties => ({
  borderStyle: pool === 'prefill' ? 'dashed' : 'dotted',
  // Keep the fill out from under the border, or the gaps would not show.
  backgroundClip: 'padding-box',
});
/** A tight background glow, so an in-bar number stays readable over a layer's hatch. */
const LABEL_HALO = {
  textShadow: Array.from({ length: 8 }, () => '0 0 2px var(--background)').join(', '),
};

/** One stacked segment: a layer (or a GPU pool) of one chip's bar. */
interface Segment {
  band: PowerBand;
  pool: GpuPoolSegment | null;
  watts: number;
  dimmed: boolean;
}

/** Where a row's five parts sit: one line on desktop, a two-line card over its bar on phones. */
const ROW_LAYOUT = {
  desktop: {
    row: 'grid-cols-subgrid gap-x-4 gap-y-1 py-1.5 sm:gap-y-0',
    name: 'sm:col-start-1 sm:row-start-1',
    point: 'sm:col-start-1 sm:row-start-2',
    bar: 'h-7 sm:col-start-2 sm:row-span-2 sm:row-start-1',
    total: 'sm:col-start-3 sm:row-start-1',
    share: 'sm:col-start-3 sm:row-start-2',
  },
  compact: {
    row: 'min-h-14 grid-cols-[minmax(0,1fr)_auto] gap-x-3 gap-y-0.5 py-1',
    name: 'col-start-1 row-start-1',
    point: 'col-start-1 row-start-2',
    bar: 'col-span-2 row-start-3 h-2',
    total: 'col-start-2 row-start-1',
    share: 'col-start-2 row-start-2',
  },
} as const;

/** The plot side whose logo is the tables' 192 px: the chart logo is 0.6 of the shorter side. */
const LOGO_PLOT = 320;

/**
 * The chart watermark on the rows, drawn by the charts' own functions at their opacity. It lies
 * over the rows, as the bars would hide all but a strip of it. The logo (and the unofficial
 * stamp's figure) is centred on the taller run of rows beside the open drill-down, which sits
 * above it and carries its plot's own mark; the unofficial stamp repeats across every row.
 */
function RowsWatermark({ unofficial, openKey }: { unofficial: boolean; openKey: string | null }) {
  const ref = useRef<SVGSVGElement>(null);
  const id = `power-chip-compare-${useId().replaceAll(/\W/gu, '')}`;
  useEffect(() => {
    const node = ref.current;
    if (!node) return;
    const draw = () => {
      const svg = d3.select(node);
      svg.selectAll('*').remove();
      const { width, height } = node.getBoundingClientRect();
      const open = node
        .closest('ol')
        ?.querySelector<HTMLElement>('[data-testid="power-chip-compare-drilldown"]');
      const above = open ? open.offsetTop : height;
      const below = open ? height - open.offsetTop - open.offsetHeight : 0;
      const rows = { top: below > above ? height - below : 0, height: Math.max(above, below) };
      const edges = { right: 0, bottom: 0, left: 0 };
      const kind = getDomainAwareChartWatermark(getChartWatermark(unofficial), location.hostname);
      if (kind === 'logo') {
        const margin = {
          ...edges,
          top: rows.top + (rows.height - LOGO_PLOT) / 2,
          left: (width - LOGO_PLOT) / 2,
        };
        const defs = svg.append('defs');
        createLogoWatermark(svg, defs, width, height, LOGO_PLOT, LOGO_PLOT, margin, id);
      } else if (kind === 'unofficial') {
        createUnofficialWatermark(svg, svg.append('defs'), width, height, { ...edges, top: 0 }, id);
        positionUnofficialWatermarkImage(svg, width, rows.height, { ...edges, top: rows.top });
      }
    };
    draw();
    const observer = new ResizeObserver(draw);
    observer.observe(node);
    return () => observer.disconnect();
  }, [unofficial, openKey, id]);
  return (
    <li aria-hidden className="pointer-events-none absolute inset-0 z-10">
      <svg ref={ref} className="size-full" data-testid="power-chip-compare-watermark" />
    </li>
  );
}

export default function PowerChipCompare({
  data,
  overlayData = [],
  xField,
  selectedKey,
  onSelectKey,
  expandedKey,
  renderExpanded,
  onNearestKeyChange,
  layerHighlight,
  onLayerHighlight,
  comparedPoints = {},
  onUnpinComparedPoint,
  role = 'all',
  highContrastKeys,
}: {
  data: InferenceData[];
  /** Unofficial-run overlay points within `data`: their bars take the run's colour. */
  overlayData?: readonly InferenceData[];
  xField?: keyof AggDataEntry;
  selectedKey: string | null;
  onSelectKey: (key: string) => void;
  /** Series whose drill-down renders inline under its bar. */
  expandedKey: string | null;
  renderExpanded: (key: string) => React.ReactNode;
  /** Reports the chip whose point sits nearest Compare at; the drill-down opens on it. */
  onNearestKeyChange: (key: string | null) => void;
  /** Shared with the drill-down's plot on the Breakdown view. */
  layerHighlight: PowerLayerHighlight | null;
  onLayerHighlight: (next: PowerLayerHighlight | null) => void;
  /** Chips compared at a pinned point (series key → concurrency) instead of Compare at. */
  comparedPoints?: PowerComparedPoints;
  /** The row's pin marker was clicked: that chip follows Compare at again. */
  onUnpinComparedPoint?: (series: PowerBreakdownDisplaySeries) => void;
  /**
   * The PowerX GPU role. Off All GPUs, each disaggregated chip's measured GPU layer splits
   * into its prefill and decode pools (the pool the role leaves out dimmed); aggregated
   * chips stay listed with their GPU layer whole and dimmed.
   */
  role?: PowerXRole;
  /** High Contrast on: the hardware keys the shared palette is built over, as the charts use. */
  highContrastKeys?: string[];
}) {
  const locale = useLocale();
  const analyticsContext = useInferenceAnalyticsContext();
  const t = STRINGS[locale];
  const interactivity = useMemo(() => powerBreakdownInteractivity(xField), [xField]);
  // The rows and the drill-down print the x alike: interactivity, or the video X-Axis Metric.
  const axis = useMemo(() => powerBreakdownAxis(xField, locale), [xField, locale]);
  const video = axis.video !== null;
  const empty = video ? t.video.empty : t.empty;
  const powerX = usePowerXSurface();
  // PowerX under `md`: each chip is a two-line card over a thin bar with no in-bar watt
  // labels (the readout and the parts rows carry the numbers).
  const mobile = useIsMobileViewport();
  const compactRows = powerX && mobile;
  // PowerX phones fold the layer key behind one toggle, closed by default, so the bars come first.
  const [keyOpen, setKeyOpen] = useState(false);
  const keyId = useId();
  const showKey = !compactRows || keyOpen;
  // PowerX drops the facility part while Include facility is off; elsewhere it always counts.
  const includeFacility = usePowerXIncludeFacility();
  const { runIndexByUrl, unofficialRunInfos, isUnofficialRun } = useUnofficialRun();
  const series = useMemo(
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
  const layers = usePowerLayerHighlight(layerHighlight, onLayerHighlight);
  const pools = powerXRolePools(role);
  const splitByRole = pools.length > 0;
  const unmodeled = useMemo(() => chipsWithoutSystemModel(data, series), [data, series]);
  const hwKeys = useMemo(() => [...new Set(series.map((entry) => entry.hwKey))], [series]);
  const { resolveColor } = useThemeColors({
    highContrast: highContrastKeys !== undefined,
    identifiers: hwKeys,
    activeKeys: hwKeys,
    hcKeys: highContrastKeys,
  });

  const fallback = useMemo(() => defaultComparisonInteractivity(series), [series]);
  // Compare at (a Chart Config control) is shared with the drill-down and the other tabs; the
  // geometric middle is only a fallback outside PowerX.
  const target = usePowerXCompareTarget();
  const value = target ?? fallback;

  // Rows keep the series order (registry order, overlays last) whatever Compare at reads.
  const { rows, outOfRange } = useMemo(
    () =>
      value
        ? compareBreakdownsAt(series, value, undefined, comparedPoints)
        : { rows: [], outOfRange: [] },
    [series, value, comparedPoints],
  );
  // The compared chip: the one whose point is closest to Compare at. A
  // pinned chip counts by its point nearest Compare at, not its pin, so pinning never moves
  // the drill-down to another chip.
  const nearestKey = useMemo(() => {
    if (value === null) return null;
    let best: string | null = null;
    let bestDistance = Infinity;
    for (const row of compareBreakdownsAt(series, value).rows) {
      const distance = Math.abs(Math.log(row.entry.interactivity / value));
      if (distance < bestDistance) {
        best = row.series.key;
        bestDistance = distance;
      }
    }
    return best;
  }, [series, value]);
  useEffect(() => onNearestKeyChange(nearestKey), [nearestKey, onNearestKeyChange]);
  const maxTotal = Math.max(1, ...rows.map((row) => row.entry.totalWattsPerGpu));
  const bands = POWER_BANDS.filter((band) =>
    rows.some((row) => bandWattsPerGpu(row.entry, band) > 0),
  );
  const highlight = layers.highlight;
  const layout = compactRows ? ROW_LAYOUT.compact : ROW_LAYOUT.desktop;
  const [segmentHover, setSegmentHover] = useState<{
    x: number;
    y: number;
    label: string;
    color: string;
    band: PowerBand;
    pool: GpuPoolSegment | null;
    point: PowerBreakdownPoint;
  } | null>(null);

  // The key, in stack order: the measured layers, then the modeled (hatched) ones.
  const keyGroups = [
    { basis: t.measured, bands: bands.filter((band) => MEASURED_POWER_BANDS.has(band)) },
    { basis: t.modeled, bands: bands.filter((band) => !MEASURED_POWER_BANDS.has(band)) },
  ].filter((group) => group.bands.length > 0);

  const hoveredParts =
    segmentHover && !segmentHover.pool ? bandPartsAt(segmentHover.point, segmentHover.band) : [];
  const hoveredWatts = segmentHover
    ? (segmentHover.pool?.layerWatts ?? bandWattsPerGpu(segmentHover.point, segmentHover.band))
    : 0;
  // No chip in this selection has a whole-system model: say so instead of leaving a gap.
  if (series.length === 0 || value === null) {
    return (
      <section className="min-w-0 space-y-3" data-testid="power-chip-compare">
        <EmptyState bare className="py-4">
          {empty}
        </EmptyState>
        {unmodeled.length > 0 && (
          <p className="text-xs text-muted-foreground" data-testid="power-chip-compare-unmodeled">
            {t.noModel(unmodeled.join(', '))}
          </p>
        )}
      </section>
    );
  }

  return (
    <section className="min-w-0 space-y-3" data-testid="power-chip-compare">
      {compactRows && (
        <DisclosureToggle
          open={keyOpen}
          aria-controls={keyId}
          data-testid="power-chip-compare-key-toggle"
          onClick={() => {
            const open = !keyOpen;
            setKeyOpen(open);
            track('powerx_breakdown_key_toggled', { enabled: open });
          }}
          className="min-h-11 text-xs"
        >
          {t.key}
        </DisclosureToggle>
      )}
      <ul
        id={keyId}
        hidden={!showKey}
        className="flex flex-wrap items-center gap-x-4 gap-y-0.5 text-xs text-muted-foreground"
        aria-label={t.legend}
        data-testid="power-chip-compare-legend"
      >
        {keyGroups.map((group) => (
          <li key={group.basis} className="flex flex-wrap items-center gap-x-1 md:flex-nowrap">
            <span className="mr-1">{group.basis}</span>
            {group.bands.flatMap((band) => {
              const pinned =
                highlight?.pinned === true &&
                highlight.band === band &&
                highlight.category === null;
              const emphasis = powerLayerEmphasis(band, highlight);
              // Under a GPU role the GPU entry is the two pools.
              return (band === 'gpu' && splitByRole ? GPU_POOLS : [null]).map((pool) => (
                <button
                  key={pool ?? band}
                  type="button"
                  data-testid="power-chip-compare-legend-item"
                  data-band={band}
                  data-pool={pool ?? undefined}
                  data-emphasis={emphasis}
                  aria-pressed={pinned}
                  onMouseEnter={() => layers.hover(bandTarget(band))}
                  onMouseLeave={() => layers.hover(null)}
                  onFocus={() => layers.hover(bandTarget(band))}
                  onBlur={() => layers.hover(null)}
                  onClick={() => layers.togglePin(bandTarget(band))}
                  className={cn(
                    'flex min-h-7 items-center gap-1.5 rounded-md px-1.5 py-0.5 whitespace-nowrap hover:bg-muted/60',
                    powerX && 'max-md:min-h-11',
                    pinned && 'bg-muted ring-1 ring-border',
                    emphasis !== 'faded' && 'font-medium text-foreground',
                  )}
                >
                  <span
                    aria-hidden
                    className="inline-block h-3 w-5 shrink-0 rounded-[2px]"
                    style={{
                      ...swatchStyle(band, LEGEND_COLOR, highlight),
                      ...(pool && poolOutline(pool)),
                    }}
                  />
                  {pool ? t.pools[pool] : t.bands[band]}
                </button>
              ));
            })}
          </li>
        ))}
      </ul>

      {rows.length === 0 ? (
        <EmptyState bare className="py-4">
          {empty}
        </EmptyState>
      ) : (
        <ol
          className={cn(
            'relative isolate grid gap-y-1.5',
            !compactRows && 'sm:grid-cols-[fit-content(16rem)_minmax(0,1fr)_max-content]',
          )}
          data-testid="power-chip-compare-rows"
        >
          <RowsWatermark unofficial={isUnofficialRun} openKey={expandedKey} />
          {rows.map(({ series: entry, entry: point, pinned }) => {
            const color =
              entry.overlayRunIndex === undefined
                ? resolveColor(entry.hwKey)
                : overlayRunColor(entry.overlayRunIndex);
            // A hover on another chip's bar or drill-down leaves this bar as it is.
            const lit = layerHighlightOn(highlight, entry.key);
            const expanded = entry.key === expandedKey;
            // The bar whose drill-down is open is the active one.
            const active = entry.key === (expandedKey ?? selectedKey);
            const poolSegments = splitByRole ? gpuPoolSegments(point) : null;
            const unsplit = splitByRole && poolSegments === null;
            // The stack: each layer, the GPU layer cut into its pools under a GPU role (the
            // pool the role leaves out dimmed; a GPU layer that cannot split dimmed whole).
            const segments = bands.flatMap((band): Segment[] => {
              const w = bandWattsPerGpu(point, band);
              if (w <= 0) return [];
              return band === 'gpu' && poolSegments
                ? poolSegments.map((pool) => ({
                    band,
                    pool,
                    watts: pool.layerWatts,
                    dimmed: !pools.includes(pool.pool),
                  }))
                : [{ band, pool: null, watts: w, dimmed: band === 'gpu' && unsplit }];
            });
            return (
              <li key={entry.key} className="col-span-full grid grid-cols-subgrid">
                <button
                  type="button"
                  onClick={(event) => {
                    setSegmentHover(null);
                    // The pin marker sits inside the row: a click on it unpins, nothing else.
                    if (
                      pinned &&
                      onUnpinComparedPoint &&
                      event.target instanceof Element &&
                      event.target.closest('[data-testid="power-chip-compare-unpin"]')
                    ) {
                      onUnpinComparedPoint(entry);
                      return;
                    }
                    onSelectKey(entry.key);
                    track('inference_power_compare_chip_selected', {
                      ...analyticsContext,
                    });
                  }}
                  aria-pressed={active}
                  aria-expanded={expanded}
                  data-testid="power-chip-compare-row"
                  data-pinned={pinned ? 'true' : undefined}
                  data-role-split={splitByRole ? (poolSegments ? 'split' : 'whole') : undefined}
                  data-layout={compactRows ? 'compact' : undefined}
                  className={cn(
                    'col-span-full grid items-center rounded-md px-2 text-left transition-colors',
                    layout.row,
                    powerX && !compactRows && 'max-md:min-h-11',
                    active ? 'bg-muted/60 ring-1 ring-border' : 'hover:bg-muted/40',
                  )}
                >
                  <span
                    className={cn(
                      'flex min-w-0 items-center gap-2 text-sm font-medium',
                      layout.name,
                    )}
                  >
                    <span
                      aria-hidden
                      data-testid="power-chip-compare-swatch"
                      className="size-2.5 shrink-0 rounded-full"
                      style={{ backgroundColor: color }}
                    />
                    <span
                      className="truncate"
                      title={entry.label}
                      data-testid="power-chip-compare-name"
                    >
                      {entry.label}
                    </span>
                  </span>
                  {/* A pinned row is off Compare at: its point reads in the pin's accent and
                      its title says where Compare at is. */}
                  <span
                    className={cn(
                      'flex min-w-0 items-center gap-1 pl-4.5 text-xs',
                      pinned ? PIN_ACCENT_CLASS : 'text-muted-foreground',
                      layout.point,
                    )}
                  >
                    {pinned && onUnpinComparedPoint && (
                      <span
                        data-testid="power-chip-compare-unpin"
                        title={t.pinnedPoint(axis.pointName(point.concurrency))}
                        aria-label={t.unpin}
                        className={cn(
                          'inline-flex size-4 shrink-0 items-center justify-center rounded-sm hover:bg-muted hover:text-foreground',
                          powerX && 'max-md:-m-2 max-md:size-8',
                        )}
                      >
                        <Pin className="size-3" fill="currentColor" aria-hidden />
                      </span>
                    )}
                    <span
                      className="truncate"
                      data-testid="power-chip-compare-point"
                      title={
                        pinned
                          ? t.comparedAt(
                              `${axis.format(point.interactivity)}${axis.unit}`,
                              `${axis.format(value)}${axis.unit}`,
                            )
                          : undefined
                      }
                    >
                      {axis.at(point)}
                    </span>
                    {unsplit && (
                      <span
                        className="shrink-0 text-2xs text-muted-foreground"
                        data-testid="power-chip-compare-unsplit"
                        data-reason={point.point.disagg ? 'no-pool-telemetry' : 'aggregated'}
                        title={point.point.disagg ? t.noPoolTelemetryNote : t.aggregatedNote}
                      >
                        {point.point.disagg ? t.noPoolTelemetry : t.aggregated}
                      </span>
                    )}
                  </span>
                  <span className={cn('flex min-w-0', layout.bar)}>
                    <span
                      className="flex h-full overflow-hidden rounded-sm"
                      style={{
                        width: `${(point.totalWattsPerGpu / maxTotal) * 100}%`,
                      }}
                    >
                      {segments.map(({ band, pool, watts: w, dimmed }) => (
                        <span
                          key={pool?.pool ?? band}
                          data-testid="power-chip-compare-segment"
                          data-band={band}
                          data-pool={pool?.pool}
                          data-pool-emphasis={pool ? (dimmed ? 'dimmed' : 'shown') : undefined}
                          data-emphasis={powerLayerEmphasis(band, lit)}
                          onMouseEnter={(event) => {
                            layers.hover(bandTarget(band), entry.key);
                            setSegmentHover({
                              x: event.clientX,
                              y: event.clientY,
                              label: entry.label,
                              color,
                              band,
                              pool,
                              point,
                            });
                          }}
                          onMouseMove={(event) =>
                            setSegmentHover(
                              (prev) =>
                                prev && {
                                  ...prev,
                                  x: event.clientX,
                                  y: event.clientY,
                                },
                            )
                          }
                          onMouseLeave={() => {
                            layers.hover(null);
                            setSegmentHover(null);
                          }}
                          className="flex h-full items-center justify-center text-xs font-medium tabular-nums text-foreground"
                          style={{
                            width: `${(w / point.totalWattsPerGpu) * 100}%`,
                            ...swatchStyle(band, color, lit),
                            ...(pool && poolOutline(pool.pool)),
                            ...(dimmed && {
                              opacity: layerStyle(band, lit).opacity * GPU_POOL_DIMMED_OPACITY,
                            }),
                          }}
                        >
                          {!compactRows && !dimmed && w / maxTotal >= MIN_LABEL_SHARE && (
                            <span style={LABEL_HALO}>{watts(w)}</span>
                          )}
                        </span>
                      ))}
                    </span>
                  </span>
                  <span
                    className={cn(
                      'text-right text-sm font-semibold whitespace-nowrap tabular-nums',
                      layout.total,
                    )}
                    data-testid="power-chip-compare-total"
                  >
                    {watts(point.totalWattsPerGpu)} W
                    <PowerBasisPill tag={video ? 'gpu' : includeFacility ? 'facility' : 'it'} />
                  </span>
                  {/* IT subtotal (facility basis), then the GPU share, or the prefill and
                      decode shares when the GPU layer splits by pool. */}
                  <span
                    className={cn(
                      'text-right text-xs whitespace-nowrap text-muted-foreground tabular-nums',
                      layout.share,
                    )}
                    data-testid="power-chip-compare-share"
                  >
                    {includeFacility &&
                      !video &&
                      `${t.itSubtotal(watts(breakdownItWattsPerGpu(point)))} · `}
                    {video
                      ? t.video.share
                      : poolSegments
                        ? t.poolShare(
                            pct(poolSegments[0].layerWatts / point.totalWattsPerGpu),
                            pct(poolSegments[1].layerWatts / point.totalWattsPerGpu),
                          )
                        : t.gpuShare(pct(point.wattsPerGpu.gpu / point.totalWattsPerGpu))}
                  </span>
                </button>
                {expanded && (
                  <div
                    className="relative z-20 col-span-full mt-1.5 mb-3 rounded-lg border border-border/30 bg-card p-3"
                    data-testid="power-chip-compare-drilldown"
                  >
                    {renderExpanded(entry.key)}
                  </div>
                )}
              </li>
            );
          })}
        </ol>
      )}
      {segmentHover && (
        <FloatingTooltip
          x={segmentHover.x}
          y={segmentHover.y}
          data-testid="power-chip-compare-hover-card"
        >
          <ChartHoverCardBody
            title={segmentHover.label}
            subtitle={`${segmentHover.pool ? t.pools[segmentHover.pool.pool] : t.bands[segmentHover.band]} · ${
              MEASURED_POWER_BANDS.has(segmentHover.band) ? t.measured : t.modeled
            }`}
            color={segmentHover.color}
            metrics={[
              { value: watts(hoveredWatts), label: 'W/GPU' },
              {
                value: pct(hoveredWatts / segmentHover.point.totalWattsPerGpu),
                label: t.ofTotal,
              },
            ]}
            summary={[
              ...(segmentHover.pool
                ? [t.poolCount(segmentHover.pool.gpus, watts(segmentHover.pool.watts))]
                : []),
              ...(hoveredParts.length > 1
                ? hoveredParts.map(
                    (part) => `${t.categories[part.category]} ${watts(part.watts)} W`,
                  )
                : []),
              axis.at(segmentHover.point),
            ].join(' · ')}
          />
        </FloatingTooltip>
      )}
      {/* A chip picked in the drill-down's Hardware select may have no bar near this
          interactivity; its drill-down then follows the list instead of vanishing. */}
      {expandedKey !== null && !rows.some((row) => row.series.key === expandedKey) && (
        <div
          className="rounded-lg border border-border/30 p-3"
          data-testid="power-chip-compare-drilldown"
        >
          {renderExpanded(expandedKey)}
        </div>
      )}
      <p className="text-xs text-muted-foreground" data-testid="power-chip-compare-basis">
        {video ? t.video.perGpu : includeFacility ? t.perGpu : t.perGpuIt}
        {outOfRange.length > 0 &&
          ` · ${(video ? t.video.outOfRange : t.outOfRange)(outOfRange.map((entry) => entry.label).join(', '))}`}
      </p>
      {splitByRole && rows.some((row) => !row.entry.point.disagg) && (
        <p className="text-xs text-muted-foreground" data-testid="power-chip-compare-unsplit-note">
          {t.aggregatedNote}
        </p>
      )}
      {splitByRole &&
        rows.some((row) => row.entry.point.disagg && gpuPoolSegments(row.entry) === null) && (
          <p
            className="text-xs text-muted-foreground"
            data-testid="power-chip-compare-unsplit-note"
          >
            {t.noPoolTelemetryNote}
          </p>
        )}
      {splitByRole && (
        <p className="text-xs text-muted-foreground" data-testid="power-chip-compare-role-note">
          {t.roleNote}
        </p>
      )}
      {video ? (
        <p className="text-xs text-muted-foreground" data-testid="power-chip-compare-not-measured">
          {VIDEO_POWERX_NOT_MEASURED[locale]}
        </p>
      ) : (
        <p className="text-xs text-muted-foreground" data-testid="power-chip-compare-facility-note">
          {FACILITY_PUE_NOTE[locale]}
        </p>
      )}
      {unmodeled.length > 0 && (
        <p className="text-xs text-muted-foreground" data-testid="power-chip-compare-unmodeled">
          {t.noModel(unmodeled.join(', '))}
        </p>
      )}
    </section>
  );
}
