'use client';

import * as d3 from 'd3';
import { useEffect, useMemo, useRef, useState } from 'react';
import type { CollectiveXDataset } from '@semianalysisai/inferencex-db/collectivex/types';
import { Card } from '@/components/ui/card';
import { Heading } from '@/components/ui/heading';
import { SegmentedToggle } from '@/components/ui/segmented-toggle';
import ChartLegend from '@/components/ui/chart-legend';
import { D3Chart, type D3ChartProps } from '@/lib/d3-chart/D3Chart';
import { ChartPointDetails } from '@/components/ui/chart-point-details';
import { useThemeColors } from '@/hooks/useThemeColors';
import {
  formatTick,
  logTicks,
  measuredTicks,
  pointAccess,
  usePlotLifecycle,
  seriesDash,
} from './chart-layout';
import {
  CHART_HEIGHT,
  CHART_MARGIN,
  CHART_CARD,
  CAPTION,
  NOTES,
  ControlGroup,
  FilterCard,
} from './layout';
import { chartHoverCard } from '@/lib/d3-chart/tooltip-shell';
import { CHART_TYPE, px } from '@/lib/d3-chart/typography';
import { track } from '@/lib/analytics/analytics';
import { useCollectiveXChoice } from './use-collectivex-choice';
import { useCollectiveXVisibility } from './use-collectivex-visibility';
import { computeHiddenToggle } from '@/lib/shared/toggle-set';
import { useLocale } from '@/lib/i18n/use-locale';
import { compactLegend, compareHardware } from './legend';
import { collectiveXSkuLabel, normalizeCollectiveXSku } from './data';
import {
  legacySwapAliases,
  swapBlockLabel,
  SWAP_BLOCK_LABELS,
  swapSeedKeys,
  swapColorKey,
  formatSwapBytes,
  swapChartPoints,
  swapRangeBands,
  swapRooflines,
  swapYAxis,
  type SwapChartPoint,
  type SwapRangePoint,
  type SwapRoofline,
  type SwapYAxis,
} from './swap-data';

type LinearScale = d3.ScaleLinear<number, number>;

type PlotGroup = d3.Selection<SVGGElement, unknown, null, undefined>;

/** Pixel span of the axis break (top < bottom), or null when the axis has no break. */
function breakSpan(yScale: LinearScale, rooflines: SwapRoofline[], axis: SwapYAxis) {
  const cut = axis.breakAt;
  if (cut === null) return null;
  const firstFar = rooflines.map((r) => axis.toPlot(r.gbps)).find((y) => y > cut);
  if (firstFar === undefined) return null;
  return {
    top: yScale(cut + (firstFar - cut) * 0.5),
    bottom: yScale(cut + (firstFar - cut) * 0.15),
  };
}

/**
 * Roofline names on the empty left of the plot, plus the axis break: a card-coloured gap across
 * the plot (hiding gridlines) and, on the y-axis itself, a gap in the axis line capped by two
 * parallel slashes. The axis marks live in the axis group because the plot group is clipped.
 */
function drawRooflineAnnotations(
  group: PlotGroup,
  yScale: LinearScale,
  width: number,
  height: number,
  rooflines: SwapRoofline[],
  axis: SwapYAxis,
) {
  const span = breakSpan(yScale, rooflines, axis);
  const spans = span && span.bottom > 0 && span.top < height ? [span] : [];
  group
    .selectAll<SVGRectElement, (typeof spans)[number]>('rect.swap-axis-break')
    .data(spans)
    .join('rect')
    .attr('class', 'swap-axis-break')
    .attr('data-testid', 'swap-axis-break')
    .attr('x', 0)
    .attr('width', width)
    .attr('y', (b) => b.top)
    .attr('height', (b) => b.bottom - b.top)
    .attr('fill', 'var(--card)');
  const svg = group.node()?.ownerSVGElement;
  const yAxisGroup = svg ? d3.select(svg).select<SVGGElement>('g.y-axis') : null;
  if (yAxisGroup && !yAxisGroup.empty()) {
    const stroke = yAxisGroup.select('path.domain').attr('stroke') ?? 'currentColor';
    const marks = yAxisGroup
      .selectAll<SVGGElement, (typeof spans)[number]>('g.swap-axis-break-mark')
      .data(spans)
      .join((enter) => {
        const g = enter.append('g').attr('class', 'swap-axis-break-mark');
        g.append('rect').attr('fill', 'var(--card)');
        g.append('path').attr('fill', 'none').attr('stroke-width', 1.25);
        return g;
      });
    marks
      .select('rect')
      .attr('x', -4)
      .attr('width', 8)
      .attr('y', (b) => b.top)
      .attr('height', (b) => b.bottom - b.top);
    marks
      .select('path')
      .attr('stroke', stroke)
      .attr(
        'd',
        (b) => `M-5,${b.top + 2.5}L5,${b.top - 2.5}M-5,${b.bottom + 2.5}L5,${b.bottom - 2.5}`,
      );
  }
  group
    .selectAll<SVGTextElement, SwapRoofline>('text.swap-roofline-label')
    .data(rooflines, (r) => r.id)
    .join('text')
    .attr('class', 'swap-roofline-label')
    .attr('data-testid', 'swap-roofline-label')
    .attr('x', 8)
    .attr('y', (r) => yScale(axis.toPlot(r.gbps)) - 6)
    .attr('fill', 'var(--muted-foreground)')
    .style('font-size', px(CHART_TYPE.annotation))
    .text((r) => `${r.path} · ${r.gbps.toLocaleString()} GB/s`);
}

/** Roofline device names without form-factor suffixes ("B200 SXM" -> "B200"), as in the legend. */
const shortDevices = (roof: SwapRoofline, separator: string) =>
  [...new Set(roof.devices.map((name) => name.replace(/ (?:SXM|NVL72)$/u, '')))].join(separator);

const legendPool = (p: SwapChartPoint) =>
  p.systemLabel === collectiveXSkuLabel(p.sku) ? undefined : p.sku;
const bandOf = (p: SwapChartPoint) => `${p.runId}__${p.sku}`;

const BAND_FILL = 0.18;
const BAND_FOCUS_FILL = 0.3;
const BAND_FADED_FILL = 0.03;
const FADED_OPACITY = '0.15';

/**
 * Spotlight one legend entry (a series line or a SKU band) as the EP chart does: fade every other
 * line, point and band. Rooflines keep full strength. Null restores everything.
 */
export function spotlightSwap(
  root: Element | null,
  focusId: string | null,
  rooflineIds: Set<string>,
) {
  if (!root) return;
  const chart = d3.select(root);
  const fade = (id: string) => (focusId === null || id === focusId ? null : FADED_OPACITY);
  chart.selectAll<SVGPathElement, unknown>('.line-path').style('opacity', function () {
    const key = this.dataset.lineKey ?? '';
    return rooflineIds.has(key) ? null : fade(key);
  });
  chart
    .selectAll<SVGCircleElement, SwapDisplayPoint>('.point')
    .style('opacity', (p) => (p ? fade(p.legendId) : null));
  chart
    .selectAll<SVGPathElement, { id: string }>('path.swap-range-band')
    .attr('fill-opacity', (band) =>
      focusId === null ? BAND_FILL : band.id === focusId ? BAND_FOCUS_FILL : BAND_FADED_FILL,
    )
    .style('opacity', (band) => fade(band.id));
}

/** A plotted point: one block count's measurement, or a SKU range's median at one block size. */
interface SwapDisplayPoint {
  id: string;
  x: number;
  y: number;
  legendId: string;
  runId: string;
  label: string;
  colorKey: string;
  series?: SwapChartPoint;
  range?: SwapRangePoint;
}

/**
 * vLLM's function name, set as inline code: monospace on a gray chip. Light themes use the
 * muted gray at half strength so the chip stays light; dark themes keep the full tone, which
 * is already only a small step above their background.
 */
export function SwapBlocksName() {
  return (
    <code className="rounded bg-muted/50 px-1 py-0.5 font-mono dark:bg-muted">swap_blocks</code>
  );
}

const STRINGS = {
  en: {
    heading: (
      <>
        vLLM <SwapBlocksName />
      </>
    ),
    metric: 'Swap-block metric',
    direction: 'Swap-block direction',
    layout: 'Swap-block layout',
    percentile: 'Swap-block latency percentile',
    latency: 'Latency',
    bandwidth: 'Bandwidth',
    contiguous: 'Contiguous',
    random: 'Random',
    x: 'Block size (bytes, log)',
    partial: (shown: number, total: number) => `${shown}/${total} series`,
    axisLatency: (p: string) => `Latency · ${p} (µs, log)`,
    axisBandwidth: (p: string) => `Payload bandwidth at ${p} latency (GB/s)`,
    latencyUnit: (p: string) => `${p} (µs)`,
    bandwidthUnit: (p: string) => `at ${p} latency (GB/s)`,
    payload: (size: string) => `Copied payload: ${size}`,
    separator: ', ',
    description:
      'Host-observed copy latency includes submission and CUDA synchronization. Bandwidth counts copied payload once (GB/s, linear).',
    view: 'Swap-block view',
    viewSeries: 'Series',
    viewRange: 'Range by SKU',
    viewBest: 'Best by SKU',
    bestNote:
      'Each line shows the best value (highest bandwidth, lowest latency) across visible series at that block size. The tooltip lists all winners by block count and, when needed, seed.',
    best: 'Best',
    seriesNote: 'Each line holds the number of blocks fixed.',
    rangeNote:
      'Each band spans the lowest to the highest value across visible series at that block size. The line shows the median.',
    rangeMedian: 'Median',
    rangeHeading: 'Range Across Visible Series',
    roofline: 'Nominal hardware roofline: ',
    rooflineNote:
      'Host transfers use one-way link bandwidth per GPU. Same-GPU copies use HBM bandwidth ÷ 2 (read + write); warm-cache points can exceed that HBM reference. Actual throughput also depends on host memory and placement.',
    noData: 'No measured swap-block points match this selection',
    samples: (n: number) => `${n} sample${n === 1 ? '' : 's'}`,
    verified: 'Correctness verified',
    skipped: (n: number) => `${n} combination${n === 1 ? '' : 's'} excluded by the payload budget`,
  },
  zh: {
    heading: (
      <>
        vLLM <SwapBlocksName />
      </>
    ),
    metric: '块交换指标',
    direction: '块交换方向',
    layout: '块交换布局',
    percentile: '块交换延迟分位点',
    latency: '延迟',
    bandwidth: '带宽',
    contiguous: '连续',
    random: '随机',
    x: '块大小（字节，对数）',
    partial: (shown: number, total: number) => `显示 ${shown}/${total} 个序列`,
    axisLatency: (p: string) => `延迟 · ${p}（µs，对数）`,
    axisBandwidth: (p: string) => `有效载荷带宽 · 按 ${p} 延迟计算（GB/s）`,
    latencyUnit: (p: string) => `${p}（µs）`,
    bandwidthUnit: (p: string) => `按 ${p} 延迟计算（GB/s）`,
    payload: (size: string) => `复制的有效载荷：${size}`,
    separator: '、',
    description:
      '主机侧观测的复制延迟包含提交和 CUDA 同步时间。带宽按复制的有效载荷计算一次（GB/s，线性坐标）。',
    view: '块交换视图',
    viewSeries: '序列',
    viewRange: '按 SKU 显示范围',
    viewBest: '按 SKU 显示最佳',
    bestNote:
      '每条线显示该块大小下可见序列的最佳值（最高带宽或最低延迟）。提示框列出所有并列最佳的序列，标明块数，必要时还会标明 seed。',
    best: '最佳',
    seriesNote: '每条线对应固定的块数量。',
    rangeNote: '每个色带表示该块大小下可见序列的最小值到最大值，曲线表示中位数。',
    rangeMedian: '中位数',
    rangeHeading: '可见序列的取值范围',
    roofline: '标称硬件带宽参考线：',
    rooflineNote:
      '主机与 GPU 之间的传输按每个 GPU 的单向链路带宽计算。同一 GPU 内的复制按 HBM 带宽 ÷ 2（读 + 写）计算；缓存命中的数据点可能高于这一 HBM 参考线。实际吞吐量还受主机内存和内存放置位置影响。',
    noData: '当前筛选条件下没有实测块交换数据',
    samples: (n: number) => `${n} 个样本`,
    verified: '正确性校验通过',
    skipped: (n: number) => `${n} 个组合因超出有效载荷预算而未测量`,
  },
} as const;

export function CollectiveXSwapSection({
  datasets,
  runIndexById,
  recovery,
  expanded: controlledExpanded,
  onExpandedChange,
}: {
  recovery?: React.ReactNode;
  expanded?: boolean;
  onExpandedChange?: (expanded: boolean) => void;
  datasets: CollectiveXDataset[];
  runIndexById: ReadonlyMap<string, number>;
}) {
  const locale = useLocale();
  const t = STRINGS[locale];
  const [metric, setMetric] = useCollectiveXChoice('cx_swap_metric');
  const [direction, setDirection] = useCollectiveXChoice('cx_swap_direction');
  const [layout, setLayout] = useCollectiveXChoice('cx_swap_layout');
  const [percentile, setPercentile] = useCollectiveXChoice('cx_swap_percentile');
  const [view, setView] = useCollectiveXChoice('cx_swap_view');
  const [localExpanded, setLocalExpanded] = useState(true);
  const expanded = controlledExpanded ?? localExpanded;
  const setExpanded = onExpandedChange ?? setLocalExpanded;
  const cardRef = useRef<HTMLDivElement>(null);
  // Legend entry of the pinned point, so its spotlight survives hover-end until the pin is dismissed.
  const pinnedRef = useRef<string | null>(null);
  const bySku = view !== 'series';
  const allPoints = useMemo(
    () => swapChartPoints(datasets, { metric, direction, layout, percentile }, locale),
    [datasets, metric, direction, layout, percentile, locale],
  );
  const seriesKeys = useMemo(
    () =>
      new Map(
        allPoints.map((p) => [
          p.seedSeriesId,
          datasets.length === 1
            ? JSON.stringify([p.sku, p.row.layout, p.row.num_blocks, p.row.seed])
            : p.seedSeriesId,
        ]),
      ),
    [allPoints, datasets.length],
  );
  const aliases = useMemo(() => legacySwapAliases(seriesKeys.keys()), [seriesKeys]);
  const [hidden, setHidden] = useCollectiveXVisibility('cx_swap_hidden', seriesKeys, {
    legacy: aliases,
    singleRun: datasets.length === 1,
  });
  // Any view or filter change redraws the chart, so drop the pin and its spotlight: Best and Range
  // reuse line keys (a stale fade would stick), and a band id matches nothing in Series.
  useEffect(() => {
    pinnedRef.current = null;
    spotlightSwap(cardRef.current, null, new Set());
  }, [view, metric, direction, layout, percentile, hidden, datasets]);
  const points = useMemo(
    () => allPoints.filter((p) => !hidden.has(p.seedSeriesId)),
    [allPoints, hidden],
  );
  const seriesByBand = useMemo(() => {
    const map = new Map<string, string[]>();
    for (const p of allPoints) {
      const ids = map.get(bandOf(p)) ?? [];
      if (!ids.includes(p.seedSeriesId)) ids.push(p.seedSeriesId);
      map.set(bandOf(p), ids);
    }
    return map;
  }, [allPoints]);
  // Allocate from the entire run before direction, layout, percentile and legend filters.
  // Prefix only the palette lookup so the theme recognizes the vendor of a pooled SKU.
  const palette = useMemo(() => {
    const keys = new Map<string, string>();
    const split = swapSeedKeys(datasets);
    for (const dataset of datasets)
      for (const result of dataset.swap_blocks ?? []) {
        for (const row of result.points) {
          const key = bySku ? result.sku : swapColorKey(result.sku, row, split);
          keys.set(key, `${normalizeCollectiveXSku(result.sku)}_${key}`);
        }
      }
    return keys;
  }, [datasets, bySku]);
  const colorKeys = useMemo(() => [...palette.keys()].toSorted(), [palette]);
  const activeKeys = useMemo(() => [...palette.values()], [palette]);
  const { resolveColor, getCssColor } = useThemeColors({ highContrast: false, activeKeys });
  const colorOf = useMemo(
    () => (key: string) => getCssColor(resolveColor(palette.get(key)!)),
    [palette, resolveColor, getCssColor],
  );
  const bands = useMemo(() => swapRangeBands(points, metric), [points, metric]);
  const display: SwapDisplayPoint[] = useMemo(
    () =>
      bySku
        ? bands.flatMap((band) =>
            band.points.map((range) => ({
              id: `${band.id}:${range.x}`,
              x: range.x,
              // Members are sorted best first: highest bandwidth or lowest latency.
              y: view === 'best' ? range.members[0].y : range.mid,
              legendId: band.id,
              runId: band.runId,
              label: band.label,
              colorKey: band.sku,
              range,
            })),
          )
        : points.map((p) => ({
            id: `${p.seedSeriesId}:${p.x}`,
            x: p.x,
            y: p.y,
            legendId: p.seedSeriesId,
            runId: p.runId,
            label: p.seriesLabel,
            colorKey: p.seedColorKey,
            series: p,
          })),
    [bySku, view, bands, points],
  );
  const lines = useMemo(() => {
    const grouped: Record<string, { x: number; y: number }[]> = {};
    for (const p of display) (grouped[p.legendId] ??= []).push({ x: p.x, y: p.y });
    for (const line of Object.values(grouped)) line.sort((a, b) => a.x - b.x);
    return grouped;
  }, [display]);
  const sharedBlocks = useMemo(() => {
    const count = allPoints[0]?.row.num_blocks;
    return count !== undefined && allPoints.every((p) => p.row.num_blocks === count)
      ? SWAP_BLOCK_LABELS[locale](count)
      : undefined;
  }, [allPoints, locale]);
  const legendEntries = useMemo(
    () =>
      (bySku
        ? [...seriesByBand].map(([id, ids]) => {
            const p = allPoints.find((item) => bandOf(item) === id)!;
            const shown = ids.filter((sid) => !hidden.has(sid)).length;
            const system =
              shown && shown < ids.length
                ? `${p.systemLabel} · ${t.partial(shown, ids.length)}`
                : p.systemLabel;
            return {
              id,
              sku: p.sku,
              pool: legendPool(p),
              dimensions: { system, blocks: sharedBlocks },
              full: system,
              colorKey: p.sku,
              runId: p.runId,
              active: shown > 0,
            };
          })
        : [...new Map(allPoints.map((p) => [p.seedSeriesId, p])).values()].map((p) => ({
            id: p.seedSeriesId,
            sku: p.sku,
            pool: legendPool(p),
            dimensions: {
              system: p.systemLabel,
              blocks: SWAP_BLOCK_LABELS[locale](p.row.num_blocks),
              seed: p.seed === undefined ? undefined : `seed ${p.seed}`,
            },
            full: p.seriesLabel,
            colorKey: p.seedColorKey,
            runId: p.runId,
            active: !hidden.has(p.seedSeriesId),
          }))
      ).toSorted((a, b) => compareHardware(a.sku, b.sku) || a.id.localeCompare(b.id)),
    [bySku, seriesByBand, allPoints, hidden, t, locale, sharedBlocks],
  );
  const legend = compactLegend(legendEntries, 'system', locale);
  const resetEvent = 'collectivex_swap_zoom_reset';
  const chartRef = usePlotLifecycle(
    display,
    `${metric}:${direction}:${layout}:${display.length === 0}`,
    resetEvent,
  );
  const rooflines = useMemo(
    () => (metric === 'bandwidth' ? swapRooflines(points, direction) : []),
    [metric, points, direction],
  );
  const rooflineIds = useMemo(() => new Set(rooflines.map((r) => r.id)), [rooflines]);
  const plot = useMemo(() => {
    const lineMeta = new Map(display.map((p) => [p.legendId, p]));
    // Always mounted, so leaving the range view redraws it empty.
    const drawRangeBands = (group: PlotGroup, xScale: unknown, yScale: unknown) => {
      const x = xScale as d3.ScaleLogarithmic<number, number>;
      const y = yScale as d3.ScaleContinuousNumeric<number, number>;
      const area = d3
        .area<SwapRangePoint>()
        .x((d) => x(d.x))
        .y0((d) => y(d.lo))
        .y1((d) => y(d.hi))
        .curve(d3.curveLinear);
      group
        .selectAll<SVGPathElement, (typeof bands)[number]>('path.swap-range-band')
        .data(view === 'range' ? bands : [], (band) => band.id)
        .join('path')
        .attr('class', 'swap-range-band')
        .attr('data-testid', 'swap-range-band')
        .attr('fill', (band) => colorOf(band.sku))
        .attr('fill-opacity', BAND_FILL)
        .attr('stroke', (band) => colorOf(band.sku))
        .attr('stroke-opacity', 0.35)
        .attr('stroke-width', 0.75)
        .attr('d', (band) => area(band.points))
        .lower();
      if (pinnedRef.current) spotlightSwap(group.node(), pinnedRef.current, rooflineIds);
    };
    const xValues = [...new Set(points.map((p) => p.x))].sort((a, b) => a - b);
    const xMin = xValues[0] ?? 1;
    const xMax = xValues.at(-1) ?? 10;
    const dataMax = d3.max(points, (p) => p.y) ?? 1;
    const yAxis = swapYAxis(
      dataMax,
      rooflines.map((r) => r.gbps),
    );
    const yMax = Math.max(dataMax, ...rooflines.map((r) => r.gbps));
    const yMin = d3.min(points, (p) => p.y) ?? 1;
    const unit = metric === 'bandwidth' ? t.bandwidthUnit(percentile) : t.latencyUnit(percentile);
    const formatNumber = (value: number) => {
      const fixed = value.toFixed(3);
      const significant = Number(value.toPrecision(5));
      return Math.abs(value - significant) < Math.abs(value - Number(fixed))
        ? String(significant)
        : fixed;
    };
    const formatValue = (y: number) =>
      `${formatNumber(y)} ${metric === 'bandwidth' ? 'GB/s' : 'µs'}`;
    const describe = (p: SwapDisplayPoint) => {
      const base = { title: p.label, subtitle: formatSwapBytes(p.x), color: colorOf(p.colorKey) };
      if (p.range) {
        const range = p.range;
        const top = range.members[0];
        const winners = range.members
          .filter((m) => m.y === top.y)
          .sort((a, b) => a.numBlocks - b.numBlocks || (a.seed ?? 0) - (b.seed ?? 0))
          .map((m) => swapBlockLabel(m.numBlocks, m.seed, locale))
          .join(t.separator);
        return {
          ...base,
          metrics: [
            view === 'best'
              ? {
                  value: formatNumber(top.y),
                  label: `${t.best} · ${winners} · ${unit}`,
                }
              : { value: formatNumber(range.mid), label: `${t.rangeMedian} · ${unit}` },
            {
              value: `${formatValue(range.lo)} – ${formatValue(range.hi)}`,
              label: t.rangeHeading,
            },
          ],
          rows: range.members.map((m) => ({
            label: swapBlockLabel(m.numBlocks, m.seed, locale),
            value: formatValue(m.y),
            wide: true,
          })),
          summary: undefined,
        };
      }
      const row = p.series!.row;
      return {
        ...base,
        metrics: [{ value: formatNumber(p.y), label: unit }],
        rows: [],
        summary: `${t.payload(formatSwapBytes(row.payload_bytes))} · ${t.samples(row.sample_count)} · ${t.verified}`,
      };
    };
    return {
      chartId: 'collectivex-swap',
      testId: 'collectivex-swap-chart',
      data: display,
      height: CHART_HEIGHT,
      margin: CHART_MARGIN,
      watermark: 'logo',
      onRender: pointAccess<SwapDisplayPoint>(
        locale,
        (p) => `${p.label} · ${formatSwapBytes(p.x)} · ${formatNumber(p.y)} ${unit}`,
      ),
      xScale: { type: 'log', domain: [xMin / 1.2, xMax * 1.2], nice: false, paddingPx: 8 },
      yScale: {
        type: metric === 'bandwidth' ? 'linear' : 'log',
        domain: metric === 'bandwidth' ? [0, yAxis.domainMax] : [yMin / 1.2, yMax * 1.2],
        nice: false,
      },
      xAxis: {
        label: t.x,
        tickFormat: (v) => formatSwapBytes(Number(v)),
        tickValues: measuredTicks(xValues, formatSwapBytes),
      },
      yAxis: {
        label: metric === 'bandwidth' ? t.axisBandwidth(percentile) : t.axisLatency(percentile),
        tickCount: 6,
        tickValues:
          metric === 'latency'
            ? logTicks
            : (scale) => {
                const [low, high] = (scale as LinearScale).domain();
                const cut = yAxis.breakAt;
                if (cut === null) return (scale as LinearScale).ticks(6);
                const below = d3
                  .ticks(Math.max(0, low), Math.min(high, cut), 6)
                  .filter((v) => v < cut * 0.92);
                const above = rooflines
                  .map((r) => yAxis.toPlot(r.gbps))
                  .filter((v) => v > cut && v >= low && v <= high);
                return [...below, ...above];
              },
        tickFormat: (v) => {
          const value = metric === 'bandwidth' ? yAxis.fromPlot(Number(v)) : Number(v);
          return value === null ? '' : formatTick(value);
        },
      },
      // With nothing to plot, pass no layers so D3Chart clears the SVG and shows only the
      // no-data message instead of axes on a fallback domain.
      layers:
        display.length === 0
          ? []
          : [
              // Bands first so the median lines and points paint on top of their fill.
              {
                type: 'custom',
                key: 'swap-range-bands',
                render: (group, ctx) => drawRangeBands(group, ctx.xScale, ctx.yScale),
                onZoom: (group, ctx) => drawRangeBands(group, ctx.newXScale, ctx.newYScale),
              },
              {
                type: 'line',
                key: 'swap-lines',
                lines,
                config: {
                  getColor: (key) => colorOf(lineMeta.get(key)!.colorKey),
                  getStrokeDasharray: (key) =>
                    seriesDash(
                      colorKeys,
                      lineMeta.get(key)!.colorKey,
                      runIndexById.get(lineMeta.get(key)!.runId) ?? 0,
                    ),
                  strokeWidth: bySku ? 2 : 1.75,
                  curve: d3.curveLinear,
                },
              },
              {
                type: 'point',
                key: 'swap-points',
                data: display,
                config: {
                  getCx: () => 0,
                  getCy: () => 0,
                  getX: (p) => p.x,
                  getY: (p) => p.y,
                  getColor: (p) => colorOf(p.colorKey),
                  getRadius: () => 3.5,
                  stroke: 'var(--background)',
                  strokeWidth: 1,
                  keyFn: (p) => p.id,
                  maxPoints: Infinity,
                },
              },
              {
                type: 'roofline',
                key: 'swap-rooflines',
                rooflines: Object.fromEntries(
                  rooflines.map((roof) => [
                    roof.id,
                    [
                      { x: xMin / 1.2, y: yAxis.toPlot(roof.gbps) },
                      { x: xMax * 1.2, y: yAxis.toPlot(roof.gbps) },
                    ],
                  ]),
                ),
                config: {
                  getColor: () => 'var(--muted-foreground)',
                  strokeDasharray: '6 4',
                  strokeWidth: 1.5,
                  curve: d3.curveLinear,
                },
              },
              {
                type: 'custom',
                key: 'swap-roofline-labels',
                render: (group, ctx) => {
                  drawRooflineAnnotations(
                    group,
                    ctx.yScale as LinearScale,
                    ctx.width,
                    ctx.height,
                    rooflines,
                    yAxis,
                  );
                },
                onZoom: (group, ctx) =>
                  drawRooflineAnnotations(
                    group,
                    ctx.newYScale as LinearScale,
                    ctx.width,
                    ctx.height,
                    rooflines,
                    yAxis,
                  ),
              },
            ],
      tooltip: {
        preserveReplacementPin: true,
        attachToLayer: 2,
        rulerType: 'crosshair',
        content: (p) => chartHoverCard(describe(p)),
        details: (p, _overlay, close) => {
          const { summary, ...card } = describe(p);
          return <ChartPointDetails {...card} date={summary} onClose={close} />;
        },
        getRulerX: (p, scale) => (scale as d3.ScaleLogarithmic<number, number>)(p.x),
        getRulerY: (p, scale) => scale(p.y),
        onHoverStart: (selection, p) => {
          selection.attr('r', 6);
          spotlightSwap(cardRef.current, p.legendId, rooflineIds);
        },
        onHoverEnd: (selection, p) => {
          selection.attr('r', chartRef.current?.getPinnedPoint() === p ? 6 : 3.5);
          spotlightSwap(cardRef.current, pinnedRef.current, rooflineIds);
        },
        onDetailsClose: () => {
          pinnedRef.current = null;
          spotlightSwap(cardRef.current, null, rooflineIds);
          const svg = chartRef.current?.getSvgElement();
          if (svg) d3.select(svg).selectAll('.point').attr('r', 3.5);
        },
        onPointClick: (p) => {
          pinnedRef.current = p.legendId;
          const svg = chartRef.current?.getSvgElement();
          if (svg)
            d3.select(svg)
              .selectAll<SVGCircleElement, SwapDisplayPoint>('.point')
              .attr('r', (point) => (point.id === p.id ? 6 : 3.5));
          spotlightSwap(cardRef.current, p.legendId, rooflineIds);
        },
      },
      zoom: { enabled: true, axes: 'both', scaleExtent: [1, 20], resetEventName: resetEvent },
    } satisfies D3ChartProps<SwapDisplayPoint>;
  }, [
    display,
    points,
    metric,
    percentile,
    view,
    t,
    locale,
    rooflines,
    rooflineIds,
    bands,
    bySku,
    runIndexById,
    colorKeys,
    colorOf,
    chartRef,
  ]);
  const results = datasets.flatMap((d) => d.swap_blocks ?? []);
  if (results.length === 0) return null;
  const skipped = results.reduce((n, r) => n + r.skipped_points, 0);
  const rooflineNote = rooflines.length > 0 && (
    <div data-testid="swap-roofline-legend" className="text-xs text-muted-foreground">
      {rooflines.map((roof) => (
        <p key={roof.id} title={shortDevices(roof, t.separator)}>
          <span
            aria-hidden="true"
            className="mr-2 inline-block w-5 border-t-2 border-dashed border-current align-middle"
          />
          {t.roofline}
          {roof.gbps.toLocaleString()} GB/s · {roof.path} · {shortDevices(roof, t.separator)}
        </p>
      ))}
      <p className="mt-1 hidden sm:block">{t.rooflineNote}</p>
    </div>
  );
  const toggle = (id: string, hide = false) => {
    const keys = legendEntries.map((entry) => entry.id);
    const inactive = new Set(
      legendEntries.filter((entry) => !entry.active).map((entry) => entry.id),
    );
    const next = computeHiddenToggle(keys, inactive, id, hide);
    const updated = new Set(hidden);
    for (const entry of legendEntries) {
      const shouldHide = next.has(entry.id);
      if (entry.active === !shouldHide && (hide || entry.id !== id)) continue;
      for (const sid of seriesByBand.get(entry.id) ?? [entry.id]) {
        if (shouldHide) updated.add(sid);
        else updated.delete(sid);
      }
    }
    setHidden(updated);
    track('collectivex_swap_series_toggled', { series: id });
  };
  return (
    <div
      ref={cardRef}
      data-testid="collectivex-swap-section"
      className="flex min-w-0 flex-col gap-4"
    >
      <FilterCard
        context={
          recovery || (
            <>
              <Heading level="card">{t.heading}</Heading>
              <div className="h-28 overflow-y-auto text-sm text-muted-foreground sm:h-20">
                <p>{t.description}</p>
                {skipped > 0 && <p className="text-xs">{t.skipped(skipped)}</p>}
              </div>
            </>
          )
        }
      >
        <ControlGroup label={t.view} className="sm:col-span-2">
          <SegmentedToggle
            role="group"
            size="default"
            className="grid w-full grid-cols-[auto_auto_auto]"
            buttonClassName="px-0.5 text-xs leading-tight sm:text-sm"
            value={view}
            options={[
              { value: 'best', label: t.viewBest },
              { value: 'range', label: t.viewRange },
              { value: 'series', label: t.viewSeries },
            ]}
            onValueChange={(v) => {
              setView(v);
              track('collectivex_swap_view_changed', { view: v });
            }}
            ariaLabel={t.view}
            testId="swap-view"
          />
        </ControlGroup>
        <ControlGroup label={t.metric} className="sm:col-span-2 xl:col-span-1">
          <SegmentedToggle
            role="group"
            size="default"
            className="grid w-full grid-cols-2"
            buttonClassName="px-0.5 text-xs leading-tight sm:text-sm"
            value={metric}
            options={[
              { value: 'bandwidth', label: t.bandwidth },
              { value: 'latency', label: t.latency },
            ]}
            onValueChange={(v) => {
              setMetric(v);
              track('collectivex_swap_metric_changed', { metric: v });
            }}
            ariaLabel={t.metric}
            testId="swap-metric"
          />
        </ControlGroup>
        <ControlGroup label={t.direction} className="sm:col-span-2">
          <SegmentedToggle
            role="group"
            size="default"
            className="grid w-full grid-cols-3"
            buttonClassName="px-0.5 text-xs leading-tight sm:text-sm"
            value={direction}
            options={[
              { value: 'h2d', label: 'CPU → GPU' },
              { value: 'd2h', label: 'GPU → CPU' },
              { value: 'd2d', label: 'GPU → GPU' },
            ]}
            onValueChange={(v) => {
              setDirection(v);
              track('collectivex_swap_direction_changed', { direction: v });
            }}
            ariaLabel={t.direction}
            testId="swap-direction"
          />
        </ControlGroup>
        <ControlGroup label={t.layout} className="sm:col-span-2">
          <SegmentedToggle
            role="group"
            size="default"
            className="grid w-full grid-cols-2"
            buttonClassName="px-0.5 text-xs leading-tight sm:text-sm"
            value={layout}
            options={[
              { value: 'contiguous', label: t.contiguous },
              { value: 'random', label: t.random },
            ]}
            onValueChange={(v) => {
              setLayout(v);
              track('collectivex_swap_layout_changed', { layout: v });
            }}
            ariaLabel={t.layout}
            testId="swap-layout"
          />
        </ControlGroup>
        <ControlGroup label={t.percentile} className="sm:col-span-2">
          <SegmentedToggle
            role="group"
            size="default"
            className="grid w-full grid-cols-4"
            buttonClassName="px-0.5 text-xs leading-tight sm:text-sm"
            value={percentile}
            options={(['p50', 'p90', 'p95', 'p99'] as const).map((value) => ({
              value,
              label: value,
            }))}
            onValueChange={(v) => {
              setPercentile(v);
              track('collectivex_swap_percentile_changed', { percentile: v });
            }}
            ariaLabel={t.percentile}
            testId="swap-percentile"
          />
        </ControlGroup>
        <div className="row-span-5 overflow-y-auto text-sm text-muted-foreground sm:hidden">
          <p>{view === 'best' ? t.bestNote : view === 'range' ? t.rangeNote : t.seriesNote}</p>
          {metric === 'bandwidth' && <p className="mt-3">{t.rooflineNote}</p>}
        </div>
      </FilterCard>
      <Card className={CHART_CARD}>
        <D3Chart<SwapDisplayPoint>
          figureLayout
          caption={
            <div className={CAPTION}>
              <p className="hidden text-sm text-muted-foreground sm:block">
                {view === 'best' ? t.bestNote : view === 'range' ? t.rangeNote : t.seriesNote}
              </p>
              {legend.caption && (
                <p
                  data-testid="collectivex-swap-legend-caption"
                  className="text-xs text-muted-foreground"
                >
                  {legend.caption}
                </p>
              )}
            </div>
          }
          ref={chartRef}
          {...plot}
          noDataOverlay={
            display.length === 0 ? (
              <p
                role="status"
                className="absolute inset-0 flex items-center justify-center pointer-events-none text-sm text-muted-foreground"
              >
                {t.noData}
              </p>
            ) : undefined
          }
          legendElement={
            <ChartLegend
              disableActiveSort
              variant="sidebar"
              onItemHover={(id) => spotlightSwap(cardRef.current, id, rooflineIds)}
              onItemHoverEnd={() => spotlightSwap(cardRef.current, pinnedRef.current, rooflineIds)}
              isLegendExpanded={expanded}
              onExpandedChange={(next) => {
                setExpanded(next);
                track('collectivex_swap_legend_expanded', { enabled: next });
              }}
              onItemRemove={(id) => toggle(id, true)}
              reset={{
                id: 'collectivex-swap-reset-filter',
                disabled: hidden.size === 0,
                onClick: () => {
                  setHidden(new Set());
                  track('collectivex_swap_filter_reset');
                },
              }}
              legendItems={legendEntries.map((entry, index) => ({
                ...legend.items[index],
                color: colorOf(entry.colorKey),
                forceLineSwatch: true,
                lineDasharray: seriesDash(
                  colorKeys,
                  entry.colorKey,
                  runIndexById.get(entry.runId) ?? 0,
                ),
                isActive: entry.active,
                onClick: () => toggle(entry.id),
              }))}
            />
          }
        />
        <div className={NOTES}>{rooflineNote}</div>
      </Card>
    </div>
  );
}
