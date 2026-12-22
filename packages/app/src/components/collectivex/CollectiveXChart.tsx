'use client';

import * as d3 from 'd3';
import { useEffect, useMemo, type RefObject } from 'react';

import { D3Chart, type D3ChartProps } from '@/lib/d3-chart/D3Chart';
import { formatTick, logTicks, measuredTicks, pointAccess, usePlotLifecycle } from './chart-layout';
import { CHART_HEIGHT, CHART_MARGIN } from './layout';
import { ChartPointDetails } from '@/components/ui/chart-point-details';
import { chartHoverCard } from '@/lib/d3-chart/tooltip-shell';
import { useLocale } from '@/lib/i18n/use-locale';
import type { Locale } from '@/lib/i18n/i18n';

import {
  chartPoints,
  EP_LABELS,
  collectiveXTopologyLabel,
  collectiveXRunDasharray,
  collectiveXColorKey,
  collectiveXRangeColorKey,
  poolCaseKey,
  formatLatency,
  fitAlphaBeta,
  formatCollectiveXLatencyPercentiles,
  type CollectiveXRangeBand,
} from './data';
import type {
  CollectiveXChartPoint,
  CollectiveXCoverage,
  CollectiveXOperation,
  CollectiveXPercentile,
  CollectiveXPhase,
  CollectiveXPrecision,
  CollectiveXRunSeries,
  CollectiveXYAxis,
} from './types';

interface CollectiveXChartProps {
  chartId: string;
  emptyMessage?: string;
  unavailableReason?: string;
  pinned: RefObject<string | null>;
  series: CollectiveXRunSeries[];
  matchedSeries: CollectiveXRunSeries[];
  coverage: CollectiveXCoverage[];
  variants?: ReadonlySet<string>;
  /** When set, draw these SKU ranges (band plus median line) instead of one line per series. */
  ranges?: CollectiveXRangeBand[];
  /** `range` draws each band and its median; `best` draws only the best value at each point. */
  rangeMode?: 'range' | 'best';
  colors: Record<string, string>;
  phase: CollectiveXPhase;
  precision: CollectiveXPrecision;
  operation: CollectiveXOperation;
  percentile: CollectiveXPercentile;
  yAxis: CollectiveXYAxis;
  caption?: React.ReactNode;
  legendElement?: React.ReactNode;
  testId?: string;
}

const STRINGS = {
  en: {
    ...EP_LABELS.en,
    xAxis: 'Source tokens/rank (log)',
    unavailable: (operation: string, metric: string, percentile: string) =>
      `No positive ${percentile} values for ${operation} · ${metric} on the log scale`,
    tokenCounts: (perRank: string, global: string) =>
      `${perRank} token${perRank === '1' ? '' : 's'}/rank · ${global} global token${global === '1' ? '' : 's'}`,
    latencyRanks: 'Latency p50 / p90 / p95 / p99',
    fit: (p: string, beta: string, alpha: string) =>
      `Fit β=${beta} GB/s · α=${alpha} µs (${p}, per chip)`,
    fitUnreliable: (p: string, r2: string, share: string) =>
      `No reliable ${p} bandwidth estimate (R²=${r2}, transfer share ${share}%)`,
    noFit: (p: string) => `No bandwidth fit available at ${p} latency.`,
    missing: '— indicates unavailable latency data.',
    tied: 'Tied for best',
    configurations: (n: number) => `${n} configurations`,
    rangeHeading: 'Range Across Libraries',
    rangeMedian: 'Median',
    rangeCount: (n: number) => `${n} librar${n === 1 ? 'y' : 'ies'} at this point`,
    eager: 'Eager',
    graph: 'CUDA graph replay',
    unstable: 'unstable level: trials disagree',
    best: 'Best',
    aria: 'CollectiveX expert-parallel performance chart',
  },
  zh: {
    ...EP_LABELS.zh,
    xAxis: '每 rank 源 token 数（对数）',
    unavailable: (operation: string, metric: string, percentile: string) =>
      `${operation} · ${metric} 在 ${percentile} 延迟分位点没有可在对数轴上显示的正值`,
    tokenCounts: (perRank: string, global: string) =>
      `每 rank ${perRank} 个 token · 全局 ${global} 个 token`,
    latencyRanks: '延迟 p50 / p90 / p95 / p99',
    fit: (p: string, beta: string, alpha: string) =>
      `拟合 β=${beta} GB/s · α=${alpha} µs（${p}，每芯片）`,
    fitUnreliable: (p: string, r2: string, share: string) =>
      `无法根据 ${p} 延迟可靠估算带宽（R²=${r2}，传输占比 ${share}%）`,
    noFit: (p: string) => `无法根据 ${p} 延迟拟合带宽。`,
    missing: '— 表示该项延迟数据不可用。',
    tied: '并列最佳',
    configurations: (n: number) => `${n} 种配置`,
    rangeHeading: '各集合通信库的范围',
    rangeMedian: '中位数',
    rangeCount: (n: number) => `该点共 ${n} 个集合通信库`,
    eager: '即时执行',
    graph: 'CUDA Graph 回放',
    unstable: '延迟水平不稳定，各次试验结果不一致',
    best: '最佳',
    aria: 'CollectiveX 专家并行性能图表',
  },
} as const;

function paddedDomain(values: number[]): [number, number] {
  if (values.length === 0) return [1, 10];
  const min = d3.min(values) ?? 1;
  const max = d3.max(values) ?? 1;
  return min === max ? [min / 2, max * 2] : [min / 1.08, max * 1.08];
}

function formatTokenCount(value: number, locale: Locale): string {
  return Number.isInteger(value)
    ? value.toLocaleString(locale === 'zh' ? 'zh-CN' : 'en-US')
    : formatTick(value);
}

function metricUnit(yAxis: CollectiveXYAxis) {
  return yAxis === 'latency' ? 'µs' : yAxis === 'tokens-per-second' ? 'tokens/s' : 'GB/s';
}

function formatMetric(value: number, yAxis: CollectiveXYAxis): string {
  const number =
    yAxis === 'latency'
      ? formatLatency(value)
      : yAxis === 'tokens-per-second'
        ? formatTick(value)
        : Number(value.toPrecision(5)).toString();
  return `${number} ${metricUnit(yAxis)}`;
}

// Light enough that overlapping SKUs stay readable; a hovered or pinned point lifts its own band
// and fades the rest.
const BAND_FILL = 0.16;
const BAND_STROKE = 0.6;
const BAND_FOCUS_FILL = 0.3;
const BAND_FOCUS_STROKE = 0.95;
const BAND_FADED_FILL = 0.03;
const BAND_FADED_STROKE = 0.15;

/**
 * Every measured point, left to right. The token count is a ladder we set, not an outcome, so no
 * point is filtered as dominated; the monotone curve smooths between them.
 */
function sortedLine<T extends { x: number }>(points: readonly T[]): T[] {
  return points.toSorted((a, b) => a.x - b.x);
}

/** Mean log-height of a band, i.e. how wide it looks on the log y axis. */
function bandSpread(band: CollectiveXRangeBand): number {
  if (band.points.length === 0) return 0;
  let total = 0;
  for (const item of band.points) total += Math.log(item.hi / item.lo);
  return total / band.points.length;
}

/** Lift the band `focusId` and fade the others; null restores every band. */
function highlightBands(root: Element | null, focusId: string | null): void {
  if (!root) return;
  d3.select(root)
    .selectAll<SVGPathElement, { id: string }>('path.collectivex-range-band')
    .attr('fill-opacity', (band) =>
      focusId === null ? BAND_FILL : band.id === focusId ? BAND_FOCUS_FILL : BAND_FADED_FILL,
    )
    .attr('stroke-opacity', (band) =>
      focusId === null ? BAND_STROKE : band.id === focusId ? BAND_FOCUS_STROKE : BAND_FADED_STROKE,
    )
    .attr('data-focused', (band) => (focusId !== null && band.id === focusId ? 'true' : null));
}

const SERIES_FADED_OPACITY = '0.15';

/**
 * Legend hover: fade every line, point and band that is not `focusId`; null restores them.
 */
export function isolateCollectiveXSeries(root: Element | null, focusId: string | null): void {
  if (!root) return;
  const chart = d3.select(root);
  const fade = (id: string) => (focusId === null || id === focusId ? null : SERIES_FADED_OPACITY);
  chart.selectAll<SVGPathElement, unknown>('.line-path').style('opacity', function () {
    return fade(this.dataset.lineKey ?? '');
  });
  chart
    .selectAll<SVGCircleElement, CollectiveXChartPoint>('.point')
    .style('opacity', (point) => fade(point.seriesId));
  highlightBands(root, focusId);
}

/** Legend hover end: restore every series, and the band focus a pinned point had. */
export function restoreCollectiveXSeries(root: Element | null, pinnedBandId: string | null): void {
  isolateCollectiveXSeries(root, null);
  highlightBands(root, pinnedBandId);
}

export function CollectiveXChart({
  chartId,
  emptyMessage,
  unavailableReason,
  pinned,
  series,
  matchedSeries,
  coverage,
  variants,
  ranges,
  rangeMode = 'range',
  colors,
  phase,
  precision,
  operation,
  percentile,
  yAxis,
  caption,
  legendElement,
  testId,
}: CollectiveXChartProps) {
  const locale = useLocale();
  const t = STRINGS[locale];
  useEffect(
    () => () => {
      pinned.current = null;
    },
    [pinned],
  );
  const points = useMemo<CollectiveXChartPoint[]>(
    () =>
      ranges
        ? ranges.flatMap((band) =>
            band.points.map((item) => ({
              seriesId: band.id,
              seriesLabel: band.label,
              colorKey: band.colorKey,
              x: item.x,
              y: rangeMode === 'best' ? item.members[0].y : item.mid,
              point: item.members[0].point,
              range: {
                lo: item.lo,
                hi: item.hi,
                libraries: item.libraries,
                members: item.members,
              },
            })),
          )
        : chartPoints(series, operation, percentile, yAxis, locale, variants),
    [ranges, rangeMode, series, operation, percentile, yAxis, locale, variants],
  );
  const seriesById = useMemo(() => new Map(series.map((item) => [item.series_id, item])), [series]);
  const fitsBySeries = useMemo(
    () =>
      new Map(
        (ranges ? [] : series).map((item) => [
          item.series_id,
          fitAlphaBeta(item, operation, percentile),
        ]),
      ),
    [series, operation, percentile, ranges],
  );
  // Only break a band where none of its contributors has a drawable value.
  // Keep gap sentinels local to the paths, out of the markers, scales and API.
  const lines = useMemo(() => {
    interface Vertex {
      x: number;
      y: number;
      lo: number;
      hi: number;
    }
    const vertices = new Map<string, Map<number, Vertex>>();
    for (const { seriesId, x, y, range } of points) {
      const line = vertices.get(seriesId) ?? new Map<number, Vertex>();
      line.set(x, { x, y, lo: range?.lo ?? y, hi: range?.hi ?? y });
      vertices.set(seriesId, line);
    }
    // The explorer shows one run. Match requested rungs by both pool and opaque case ID.
    const requested = new Map(coverage.map((c) => [poolCaseKey(c), c.points]));
    for (const item of matchedSeries) {
      const id = ranges ? `${item.run_id}:${collectiveXRangeColorKey(item)}` : item.series_id;
      const line = vertices.get(id);
      if (!line) continue;
      const key = poolCaseKey(item);
      for (const { tokens_per_rank: x } of [...item.points, ...(requested.get(key) ?? [])]) {
        if (x > 0 && Number.isFinite(x) && !line.has(x)) {
          line.set(x, { x, y: NaN, lo: NaN, hi: NaN });
        }
      }
    }
    return Object.fromEntries(
      [...vertices].map(([id, line]) => [id, sortedLine([...line.values()])]),
    );
  }, [points, matchedSeries, coverage, ranges]);

  const xDomain = useMemo(() => paddedDomain(points.map((point) => point.x)), [points]);
  const yDomain = useMemo(
    () =>
      paddedDomain(
        points.flatMap((point) =>
          point.range && rangeMode === 'range' ? [point.range.lo, point.range.hi] : [point.y],
        ),
      ),
    [points, rangeMode],
  );
  const resetEvent = `collectivex_zoom_reset_${chartId}`;
  const chartRef = usePlotLifecycle(points, `${operation}:${yAxis}`, resetEvent);

  // Keep the band join when switching to lines. Empty plots clear all layers.
  const rangeLayer = useMemo(() => {
    // Widest first, so it paints at the bottom and narrower bands stay visible on top of it.
    const bands =
      rangeMode === 'range' ? (ranges ?? []).toSorted((a, b) => bandSpread(b) - bandSpread(a)) : [];
    const draw = (
      group: d3.Selection<SVGGElement, unknown, null, undefined>,
      xScale: unknown,
      yScale: unknown,
    ) => {
      const x = xScale as d3.ScaleLogarithmic<number, number>;
      const y = yScale as d3.ScaleLogarithmic<number, number>;
      const area = d3
        .area<{ x: number; lo: number; hi: number }>()
        .defined((item) => Number.isFinite(item.lo))
        .x((item) => x(item.x))
        .y0((item) => y(item.lo))
        .y1((item) => y(item.hi))
        .curve(d3.curveMonotoneX);
      group
        .selectAll<SVGGElement, null>('g.collectivex-bands')
        .data([null])
        .join('g')
        .attr('class', 'collectivex-bands')
        .lower()
        .selectAll<SVGPathElement, CollectiveXRangeBand>('path.collectivex-range-band')
        .data(bands, (band) => band.id)
        .join('path')
        .attr('class', 'collectivex-range-band')
        .attr('data-testid', 'collectivex-range-band')
        .attr('fill', (band) => colors[band.colorKey] ?? '#888')
        .attr('fill-opacity', BAND_FILL)
        .attr('stroke', (band) => colors[band.colorKey] ?? '#888')
        .attr('stroke-opacity', BAND_STROKE)
        .attr('stroke-width', 1)
        .attr('pointer-events', 'none')
        .attr('d', (band) => area(lines[band.id]))
        .order();
      if (pinned.current) highlightBands(group.node(), pinned.current);
    };
    return {
      type: 'custom' as const,
      key: 'collectivex-range-bands',
      render: (
        group: d3.Selection<SVGGElement, unknown, null, undefined>,
        ctx: { xScale: unknown; yScale: unknown; tooltipElement: HTMLDivElement },
      ) => {
        draw(group, ctx.xScale, ctx.yScale);
      },
      onZoom: (
        group: d3.Selection<SVGGElement, unknown, null, undefined>,
        ctx: { newXScale: unknown; newYScale: unknown },
      ) => {
        draw(group, ctx.newXScale, ctx.newYScale);
      },
    };
  }, [ranges, rangeMode, colors, pinned, lines]);
  const noDataOverlay =
    points.length === 0 ? (
      <div
        role="status"
        data-testid={emptyMessage ? 'collectivex-empty-state' : undefined}
        className="absolute inset-0 flex items-center justify-center text-center pointer-events-none"
      >
        <p className="text-sm text-muted-foreground">
          {emptyMessage ??
            unavailableReason ??
            t.unavailable(t.operation[operation], t.metric[yAxis], percentile)}
        </p>
      </div>
    ) : undefined;

  const plot = useMemo(() => {
    const describe = (point: CollectiveXChartPoint) => {
      const measurement = point.point;
      const details = (id: string, sample: typeof measurement) => {
        const replay = seriesById.get(id)?.cuda_graph_replay;
        return [
          typeof replay === 'boolean' ? (replay ? t.graph : t.eager) : null,
          operation === 'pair_period' && sample.components.pair_period?.trials?.multimodal
            ? t.unstable
            : null,
        ]
          .filter(Boolean)
          .join(' · ');
      };
      const op = `${t.operation[operation]} · ${yAxis === 'latency' ? percentile : t.atLatency(percentile)}`;
      const summary = t.tokenCounts(
        formatTokenCount(measurement.tokens_per_rank, locale),
        formatTokenCount(measurement.global_tokens, locale),
      );
      const base = {
        title: point.seriesLabel,
        topology: undefined,
        warning: undefined,
        missing: undefined,
        note: undefined,
        subtitle: op,
        color: colors[point.colorKey] ?? '#888',
        summary,
      };
      if (point.range) {
        const { libraries, lo, hi } = point.range;
        // Keep performance order and break ties by display name, independently of upload order.
        const members = point.range.members.toSorted(
          (a, b) =>
            (yAxis === 'latency' ? a.y - b.y : b.y - a.y) || a.label.localeCompare(b.label, locale),
        );
        const winners = members.filter((m) => m.y === members[0].y).map((m) => m.label);
        const bestLabel = `${winners.length > 1 ? t.tied : t.best} · ${winners.join(locale === 'zh' ? '、' : ', ')}`;
        const count = [
          t.rangeCount(libraries),
          members.length !== libraries && t.configurations(members.length),
        ]
          .filter(Boolean)
          .join(' · ');
        return {
          ...base,
          subtitle: [t.phase[phase], precision.toUpperCase(), op, t.metric[yAxis]].join(' · '),
          date: `${summary} · ${count}`,
          metrics: [
            {
              value: formatMetric(point.y, yAxis),
              label: rangeMode === 'best' ? bestLabel : t.rangeMedian,
            },
            ...(members.length > 1
              ? [
                  {
                    value: `${formatMetric(lo, yAxis)} – ${formatMetric(hi, yAxis)}`,
                    label: t.rangeHeading,
                  },
                ]
              : []),
          ],
          rows: members.map((member) => ({
            label: [member.label, details(member.seriesId, member.point)]
              .filter(Boolean)
              .join(' · '),
            value: formatMetric(member.y, yAxis),
            wide: true,
          })),
        };
      }
      const fit = fitsBySeries.get(point.seriesId);
      const system = seriesById.get(point.seriesId)?.system;
      const rows = (['pair_period', 'dispatch', 'stage', 'combine', 'roundtrip'] as const).map(
        (key) => ({
          label: t.operation[key],
          value: formatCollectiveXLatencyPercentiles(measurement.components[key], '—'),
          wide: true,
        }),
      );
      const warning =
        fit && !fit.betaReliable
          ? t.fitUnreliable(
              percentile,
              // Truncate so values below the reliability thresholds stay below them.
              (Math.floor(fit.r2 * 1000) / 1000).toFixed(3),
              (Math.floor(fit.bandwidthShare * 1000) / 10).toFixed(1),
            )
          : undefined;
      return {
        ...base,
        date: [summary, t.latencyRanks, details(point.seriesId, measurement)]
          .filter(Boolean)
          .join(' · '),
        metrics: [{ value: formatMetric(point.y, yAxis), label: t.metric[yAxis] }],
        rows,
        topology: system && collectiveXTopologyLabel(system, locale),
        missing: rows.some(({ value }) => value.includes('—')) ? t.missing : undefined,
        warning,
        note: fit
          ? (warning ??
            t.fit(
              percentile,
              fit.betaGbps.toFixed(fit.betaGbps >= 100 ? 0 : 1),
              fit.alphaUs.toFixed(1),
            ))
          : t.noFit(percentile),
      };
    };

    const unit = metricUnit(yAxis);

    return {
      chartId,
      data: points,
      height: CHART_HEIGHT,
      margin: CHART_MARGIN,
      watermark: 'logo',
      onRender: pointAccess<CollectiveXChartPoint>(
        locale,
        (point) =>
          `${point.seriesLabel} · ${formatTokenCount(point.x, locale)} · ${formatMetric(point.y, yAxis)}`,
      ),
      xScale: { type: 'log', domain: xDomain, nice: false, paddingPx: 8 },
      yScale: { type: 'log', domain: yDomain, nice: false, paddingPx: 8 },
      xAxis: {
        label: t.xAxis,
        tickCount: 8,
        tickValues: measuredTicks(
          points.map((p) => p.x),
          (value) => formatTokenCount(value, locale),
        ),
        tickFormat: (value) => formatTokenCount(Number(value), locale),
      },
      yAxis: {
        label: t.metric[yAxis] + (locale === 'zh' ? `（${unit}）` : ` (${unit})`),
        tickValues: logTicks,
        tickFormat: (value) => formatTick(Number(value)),
      },
      layers:
        points.length > 0
          ? [
              rangeLayer,
              {
                type: 'line',
                key: 'collectivex-lines',
                lines,
                config: {
                  getColor: (key) => {
                    const band = ranges?.find((item) => item.id === key);
                    if (band) return colors[band.colorKey] ?? '#888';
                    const item = seriesById.get(key);
                    return colors[item ? collectiveXColorKey(item) : ''] ?? '#888';
                  },
                  getStrokeDasharray: (key) => {
                    const band = ranges?.find((item) => item.id === key);
                    if (band) return collectiveXRunDasharray(band.runIndex);
                    const item = seriesById.get(key);
                    return item ? collectiveXRunDasharray(item.run_index) : 'none';
                  },
                  isDefined: (point) => Number.isFinite(point.y),
                  strokeWidth: 2.25,
                  curve: d3.curveMonotoneX,
                },
              },
              {
                type: 'point',
                key: 'collectivex-points',
                data: points,
                config: {
                  getCx: () => 0,
                  getCy: () => 0,
                  getX: (point) => point.x,
                  getY: (point) => point.y,
                  getColor: (point) => colors[point.colorKey] ?? '#888',
                  getRadius: () => 3.5,
                  stroke: 'var(--background)',
                  strokeWidth: 1,
                  keyFn: (point) => `${point.seriesId}-${point.x}`,
                  maxPoints: Infinity,
                },
              },
            ]
          : [],
      zoom: {
        enabled: true,
        axes: 'both',
        scaleExtent: [1, 20],
        resetEventName: resetEvent,
      },
      tooltip: {
        preserveReplacementPin: true,
        rulerType: 'crosshair',
        attachToLayer: 2,
        content: (point, isPinned) => {
          const card = describe(point);
          return chartHoverCard(
            {
              title: card.title,
              subtitle: card.subtitle,
              color: card.color,
              metrics: card.metrics,
              summary: card.summary,
              warning:
                [
                  card.warning,
                  operation === 'pair_period' &&
                    (point.range
                      ? point.range.members.some(
                          (member) => member.point.components.pair_period?.trials?.multimodal,
                        )
                      : point.point.components.pair_period?.trials?.multimodal) &&
                    t.unstable,
                ]
                  .filter(Boolean)
                  .join(' · ') || undefined,
            },
            { pinned: isPinned },
          );
        },
        details: (point, _isOverlay, close) => {
          const card = describe(point);
          return (
            <ChartPointDetails
              title={card.title}
              subtitle={card.subtitle}
              color={card.color}
              date={card.date}
              metrics={card.metrics}
              rows={card.rows}
              onClose={close}
            >
              {card.topology && <p className="mt-3 [overflow-wrap:anywhere]">{card.topology}</p>}
              {card.missing && <p className="text-muted-foreground">{card.missing}</p>}
              {card.note && <p className="mt-3 text-muted-foreground">{card.note}</p>}
            </ChartPointDetails>
          );
        },
        getRulerX: (point, scale) =>
          (scale as d3.ScaleLinear<number, number> | d3.ScaleLogarithmic<number, number>)(point.x),
        getRulerY: (point, scale) => scale(point.y),
        onHoverStart: (selection, point) => {
          selection.attr('r', 6);
          if (point.range)
            highlightBands(selection.node()?.ownerSVGElement ?? null, point.seriesId);
        },
        onHoverEnd: (selection, point) => {
          selection.attr('r', 3.5);
          if (point.range)
            highlightBands(selection.node()?.ownerSVGElement ?? null, pinned.current);
        },
        onPointClick: (point) => {
          pinned.current = point.range ? point.seriesId : null;
          highlightBands(chartRef.current?.getSvgElement() ?? null, pinned.current);
        },
        onDetailsClose: () => {
          pinned.current = null;
          const svg = chartRef.current?.getSvgElement() ?? null;
          highlightBands(svg, null);
          if (svg) d3.select(svg).selectAll('.point').attr('r', 3.5);
        },
      },
      transitionDuration: 200,
    } satisfies D3ChartProps<CollectiveXChartPoint>;
  }, [
    chartId,
    points,
    locale,
    yAxis,
    xDomain,
    yDomain,
    t,
    rangeLayer,
    lines,
    ranges,
    colors,
    seriesById,
    resetEvent,
    operation,
    percentile,
    phase,
    precision,
    rangeMode,
    fitsBySeries,
    chartRef,
    pinned,
  ]);
  return (
    <div role="group" aria-label={t.aria}>
      <D3Chart<CollectiveXChartPoint>
        figureLayout
        ref={chartRef}
        {...plot}
        testId={testId}
        legendElement={legendElement}
        noDataOverlay={noDataOverlay}
        caption={caption}
      />
    </div>
  );
}
