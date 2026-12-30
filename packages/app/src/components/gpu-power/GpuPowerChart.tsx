'use client';

import { HW_REGISTRY } from '@semianalysisai/inferencex-constants';
import * as d3 from 'd3';
import React, { useMemo } from 'react';
import { buildTelemetryData, type ParsedPoint } from './chart-data';

import { D3Chart } from '@/lib/d3-chart/D3Chart';
import { chartHoverCard } from '@/lib/d3-chart/tooltip-shell';
import { ChartPointDetails } from '@/components/ui/chart-point-details';
import type { RenderContext } from '@/lib/d3-chart/D3Chart/types';
import { CHART_TYPE, px } from '@/lib/d3-chart/typography';
import { useLocale } from '@/lib/i18n/use-locale';
import {
  DEFAULT_TELEMETRY_DISPLAY,
  estimateSampleIntervalMs,
  meanAcrossSeries,
  nearestSample,
  rollingTimeAverage,
  type TelemetryDisplayState,
  type TimedSample,
} from './telemetry-smoothing';
import {
  ALL_METRIC_OPTIONS,
  getGpuMetricLabel,
  getGpuMetricYAxisLabel,
  tdpLineFor,
  type GpuMetricKey,
  type GpuMetricRow,
} from './types';

const STRINGS = {
  en: {
    empty: 'No Chip metrics data to display',
    instructions: 'Shift+Scroll to zoom horizontally · Drag to pan · Double-click to reset',
    seconds: 'Time (s)',
    chip: 'Chip',
    sampledAt: 'Sampled at',
    rollingSuffix: (windowS: number) => `${windowS} s rolling avg`,
    smoothing: 'Smoothing',
    meanChips: 'Mean of visible chips',
    meanCount: (n: number) => `${n} chips`,
    rightAxis: 'right axis',
    allIn: 'All-in provisioned',
  },
  zh: {
    empty: '暂无可显示的芯片指标数据',
    instructions: 'Shift+滚轮横向缩放 · 拖动平移 · 双击重置',
    seconds: '时间（秒）',
    chip: '芯片',
    sampledAt: '采样时间',
    rollingSuffix: (windowS: number) => `${windowS} 秒滚动平均`,
    smoothing: '平滑',
    meanChips: '可见芯片均值',
    meanCount: (n: number) => `${n} 个芯片`,
    rightAxis: '右轴',
    allIn: '整体预配功耗',
  },
} as const;

export interface TelemetryOverlaySeries {
  label: string;
  unit: string;
  color: string;
  points: TimedSample[];
}

interface GpuMetricsChartProps {
  data: GpuMetricRow[];
  visibleGpus: Set<number>;
  metricKey: GpuMetricKey;
  artifactName: string;
  hardware?: string;
  /** False for a series whose chip is not known: no rated reference lines at all. */
  ratedReferences?: boolean;
  legendElement?: React.ReactNode;
  caption?: React.ReactNode;
  maxPoints?: number;
  display?: TelemetryDisplayState;
  overlay?: TelemetryOverlaySeries | null;
  showAllIn?: boolean;
}

function buildMeanSeries(groups: Map<number, ParsedPoint[]>, t0Ms: number): ParsedPoint[] {
  const arrays = [...groups.values()];
  if (arrays.length === 0) return [];
  const longest = arrays.reduce((a, b) => (b.length > a.length ? b : a));
  const mean = meanAcrossSeries(arrays, estimateSampleIntervalMs(longest));
  return mean.map((p) => ({
    seconds: (p.ms - t0Ms) / 1000,
    ms: p.ms,
    value: p.value,
    gpuIndex: MEAN_INDEX,
    raw: null,
    count: p.count,
  }));
}

function smoothSeries(points: ParsedPoint[], windowS: number): ParsedPoint[] {
  const averaged = rollingTimeAverage(points, windowS * 1000);
  return points.map((point, i) => ({ ...point, value: averaged[i]!.value, raw: null }));
}

export function allInWattsForHardware(hardware: string | undefined): number | null {
  const power = hardware ? HW_REGISTRY[hardware.toLowerCase()]?.power : undefined;
  return power && power > 0 ? power * 1000 : null;
}

export const GPU_COLORS = d3.schemeTableau10;
const MEAN_INDEX = -1;
const MEAN_KEY = 'mean';
const MEAN_COLOR = 'var(--foreground)';

function lineKey(gpuIndex: number): string {
  return gpuIndex === MEAN_INDEX ? MEAN_KEY : String(gpuIndex);
}

function colorFor(gpuIndex: number): string {
  return gpuIndex === MEAN_INDEX ? MEAN_COLOR : GPU_COLORS[gpuIndex % GPU_COLORS.length]!;
}
const CHART_ID = 'gpu-metrics-line';
const MARGIN = { top: 24, right: 20, bottom: 60, left: 60 };
const MARGIN_WITH_OVERLAY = { ...MARGIN, right: 84 };

interface OverlayPoint {
  x: number;
  y: number;
}

function overlayYScale(points: OverlayPoint[], height: number): d3.ScaleLinear<number, number> {
  const max = d3.max(points, (p) => p.y) ?? 0;
  return d3
    .scaleLinear()
    .domain([0, max > 0 ? max * 1.05 : 1])
    .range([height, 0])
    .nice();
}

function overlayLine(
  xScale: d3.ScaleLinear<number, number>,
  yScale: d3.ScaleLinear<number, number>,
): d3.Line<OverlayPoint> {
  return d3
    .line<OverlayPoint>()
    .x((p) => xScale(p.x))
    .y((p) => yScale(p.y))
    .curve(d3.curveMonotoneX);
}

function renderOverlay(
  group: d3.Selection<SVGGElement, unknown, null, undefined>,
  ctx: RenderContext,
  overlay: TelemetryOverlaySeries | null | undefined,
  points: OverlayPoint[],
): void {
  group.selectAll('.telemetry-overlay').remove();
  ctx.layout.g.selectAll('.telemetry-overlay-axis').remove();
  if (!overlay || points.length === 0) return;
  const xScale = ctx.xScale as d3.ScaleLinear<number, number>;
  const yScale = overlayYScale(points, ctx.height);
  group
    .append('path')
    .attr('class', 'telemetry-overlay')
    .attr('fill', 'none')
    .attr('stroke', overlay.color)
    .attr('stroke-width', 1.75)
    .attr('opacity', 0.9)
    .attr('pointer-events', 'none')
    .attr('d', overlayLine(xScale, yScale)(points));

  const axis = ctx.layout.g
    .append('g')
    .attr('class', 'telemetry-overlay-axis')
    .attr('transform', `translate(${ctx.width},0)`)
    .call(d3.axisRight(yScale).ticks(6).tickSize(4).tickFormat(d3.format('~s')));
  axis.select('.domain').attr('stroke', overlay.color);
  axis.selectAll('.tick line').attr('stroke', overlay.color);
  axis
    .selectAll('.tick text')
    .attr('fill', overlay.color)
    .attr('font-size', px(CHART_TYPE.axisLabel));
  axis
    .append('text')
    .attr('class', 'telemetry-overlay-axis-label')
    .attr('transform', `translate(${ctx.layout.margin.right - 14},${ctx.height / 2}) rotate(90)`)
    .attr('text-anchor', 'middle')
    .attr('fill', overlay.color)
    .attr('font-size', px(CHART_TYPE.axisLabel))
    .text(`${overlay.label} (${overlay.unit})`);
}

const GpuMetricsChart = React.memo(
  ({
    data,
    visibleGpus,
    metricKey,
    artifactName,
    hardware,
    ratedReferences = true,
    legendElement,
    caption,
    maxPoints,
    display = DEFAULT_TELEMETRY_DISPLAY,
    overlay,
    showAllIn = false,
  }: GpuMetricsChartProps) => {
    const locale = useLocale();
    const t = STRINGS[locale];
    const metricConfig = ALL_METRIC_OPTIONS.find((m) => m.key === metricKey)!;
    const rolling = display.mode === 'rolling';
    const showChips = display.series !== 'mean';
    const showMean = display.series !== 'chips';

    const { t0Ms, groups: rawGroups } = useMemo(
      () => buildTelemetryData(data, visibleGpus, metricKey),
      [data, visibleGpus, metricKey],
    );

    const groupedData = useMemo(() => {
      const series = new Map<number, ParsedPoint[]>();
      if (showChips) for (const [gpuIndex, points] of rawGroups) series.set(gpuIndex, points);
      if (showMean) {
        const mean = buildMeanSeries(rawGroups, t0Ms);
        if (mean.length > 0) series.set(MEAN_INDEX, mean);
      }
      if (!rolling) return series;
      const smoothed = new Map<number, ParsedPoint[]>();
      for (const [gpuIndex, points] of series) {
        smoothed.set(gpuIndex, smoothSeries(points, display.windowS));
      }
      return smoothed;
    }, [rawGroups, t0Ms, showChips, showMean, rolling, display.windowS]);

    const allPoints = useMemo(() => {
      const pts: ParsedPoint[] = [];
      for (const points of groupedData.values()) {
        pts.push(...points.filter((point) => Number.isFinite(point.value)));
      }
      return pts;
    }, [groupedData]);

    const lineData = useMemo(() => {
      const result: Record<string, { x: number; y: number }[]> = {};
      for (const [gpuIndex, points] of groupedData) {
        result[lineKey(gpuIndex)] = points.map((p) => ({ x: p.seconds, y: p.value }));
      }
      return result;
    }, [groupedData]);

    const overlaySamples = useMemo<TimedSample[]>(() => {
      if (!overlay) return [];
      return rolling ? rollingTimeAverage(overlay.points, display.windowS * 1000) : overlay.points;
    }, [overlay, rolling, display.windowS]);
    const overlayPoints = useMemo<OverlayPoint[]>(
      () => overlaySamples.map((p) => ({ x: (p.ms - t0Ms) / 1000, y: p.value })),
      [overlaySamples, t0Ms],
    );
    const hasOverlay = Boolean(overlay) && overlayPoints.length > 0;

    const hasMeanLine = groupedData.has(MEAN_INDEX);
    const keyRow =
      hasMeanLine || hasOverlay ? (
        <div
          className="mt-1 flex flex-wrap items-center gap-x-4 gap-y-1 text-xs text-muted-foreground"
          data-testid="gpu-metrics-chart-keys"
        >
          {hasMeanLine && (
            <span className="inline-flex items-center gap-1.5">
              <span
                aria-hidden
                className="inline-block h-0.5 w-4 rounded"
                style={{ background: MEAN_COLOR }}
              />
              {t.meanChips}
            </span>
          )}
          {hasOverlay && overlay && (
            <span
              className="inline-flex items-center gap-1.5"
              data-testid="gpu-metrics-overlay-key"
            >
              <span
                aria-hidden
                className="inline-block h-0.5 w-4 rounded"
                style={{ background: overlay.color }}
              />
              {overlay.label} ({overlay.unit} · {t.rightAxis})
            </span>
          )}
        </div>
      ) : null;
    const resolvedCaption =
      caption || keyRow ? (
        <>
          {caption}
          {keyRow}
        </>
      ) : undefined;

    const xDomain = useMemo(() => {
      if (allPoints.length === 0) return [0, 100] as [number, number];
      const ext = d3.extent(allPoints, (d) => d.seconds) as [number, number];
      return ext;
    }, [allPoints]);

    const tdpInfo =
      metricKey === 'power' && ratedReferences ? tdpLineFor(hardware, artifactName) : null;
    const allInWatts =
      metricKey === 'power' && showAllIn && hardware ? allInWattsForHardware(hardware) : null;

    const yDomain = useMemo(() => {
      if (allPoints.length === 0) return [0, 100] as [number, number];
      const ext = d3.extent(allPoints, (d) => d.value) as [number, number];
      const range = ext[1] - ext[0];
      const padding = Math.max(
        range * 0.05,
        Math.max(Math.abs(ext[0]), Math.abs(ext[1])) * 0.01,
        1,
      );
      const yMin = Math.max(0, ext[0] - padding);
      let yMax = ext[1] + padding;
      const ceiling = Math.max(tdpInfo?.tdp ?? 0, allInWatts ?? 0);
      if (ceiling > yMax) yMax = ceiling * 1.05;
      return [yMin, yMax] as [number, number];
    }, [allPoints, tdpInfo, allInWatts]);

    if (allPoints.length === 0) {
      return (
        <div className="flex min-h-150 items-center justify-center">
          <p className="text-muted-foreground text-sm">{t.empty}</p>
        </div>
      );
    }

    const describePoint = (d: ParsedPoint) => {
      const overlayAt = overlay && hasOverlay ? nearestSample(overlaySamples, d.ms) : null;
      const raw = d.raw;
      return {
        title:
          d.gpuIndex === MEAN_INDEX
            ? `${t.meanChips}${d.count ? ` · ${t.meanCount(d.count)}` : ''}`
            : `${t.chip} ${d.gpuIndex}`,
        color: colorFor(d.gpuIndex),
        time: `${d.seconds.toFixed(1)}${locale === 'zh' ? ' 秒' : 's'}`,
        value: d.value.toFixed(1),
        overlay:
          overlay && overlayAt
            ? {
                value:
                  overlayAt.value >= 100 ? overlayAt.value.toFixed(0) : overlayAt.value.toFixed(1),
                label: overlay.label,
                unit: overlay.unit,
              }
            : null,
        summary: [
          rolling && t.rollingSuffix(display.windowS),
          raw?.power !== undefined && `${raw.power.toFixed(1)} W`,
          raw?.temperature !== undefined && `${raw.temperature}\u00B0C`,
          raw?.gpuUtil !== undefined && `${raw.gpuUtil}%`,
        ]
          .filter(Boolean)
          .join(' · '),
        rows: [
          ...(rolling ? [{ label: t.smoothing, value: t.rollingSuffix(display.windowS) }] : []),
          ...(raw ? [{ label: t.sampledAt, value: raw.timestamp }] : []),
          ...ALL_METRIC_OPTIONS.flatMap((metric) => {
            const reading = raw?.[metric.key];
            if (reading === undefined || !Number.isFinite(reading)) return [];
            const unit =
              metric.unit === '%' || metric.unit === '°C' ? metric.unit : ` ${metric.unit}`;
            return [{ label: getGpuMetricLabel(metric, locale), value: `${reading}${unit}` }];
          }),
        ],
      };
    };

    return (
      <D3Chart<ParsedPoint>
        chartId={CHART_ID}
        data={allPoints}
        height={600}
        margin={hasOverlay ? MARGIN_WITH_OVERLAY : MARGIN}
        watermark="logo"
        testId="gpu-metrics-chart-svg"
        grabCursor={true}
        instructions={t.instructions}
        xScale={{ type: 'linear', domain: xDomain, nice: true }}
        yScale={{ type: 'linear', domain: yDomain, nice: true }}
        xAxis={{
          label: t.seconds,
          tickValues: (scale) => {
            const secondsScale = scale as d3.ScaleLinear<number, number>;
            const [left, right] = secondsScale.range();
            return secondsScale.ticks(Math.max(2, Math.min(10, Math.floor((right - left) / 60))));
          },
        }}
        yAxis={{ label: getGpuMetricYAxisLabel(metricConfig, locale), tickCount: 8 }}
        layers={[
          {
            type: 'custom',
            key: 'reference-lines',
            render: (group, ctx) => {
              group.selectAll('.tdp-line, .all-in-line').remove();
              const yScale = ctx.yScale as d3.ScaleLinear<number, number>;
              const references: {
                className: string;
                watts: number;
                color: string;
                dash: string;
                label: string;
              }[] = [];
              if (tdpInfo) {
                references.push({
                  className: 'tdp-line',
                  watts: tdpInfo.tdp,
                  color: '#ef4444',
                  dash: '6,4',
                  label: `${tdpInfo.sku} TDP: ${tdpInfo.tdp}W`,
                });
              }
              if (allInWatts !== null && hardware) {
                references.push({
                  className: 'all-in-line',
                  watts: allInWatts,
                  color: '#f59e0b',
                  dash: '2,3',
                  label: `${tdpInfo?.sku ?? hardware.toUpperCase()} ${t.allIn}: ${Math.round(allInWatts)}W`,
                });
              }
              for (const reference of references) {
                const lineY = yScale(reference.watts);
                const lineGroup = group.append('g').attr('class', reference.className);
                if (reference.className === 'all-in-line') {
                  lineGroup.attr('data-testid', 'gpu-power-all-in-line');
                }
                lineGroup
                  .append('line')
                  .attr('x1', 0)
                  .attr('x2', ctx.width)
                  .attr('y1', lineY)
                  .attr('y2', lineY)
                  .attr('stroke', reference.color)
                  .attr('stroke-width', 1.5)
                  .attr('stroke-dasharray', reference.dash);
                lineGroup
                  .append('text')
                  .attr('x', ctx.width - 4)
                  .attr('y', lineY - 6)
                  .attr('text-anchor', 'end')
                  .attr('fill', reference.color)
                  .attr('font-size', '11px')
                  .attr('font-weight', '600')
                  .text(reference.label);
              }
            },
          },
          {
            type: 'line',
            key: 'gpu-lines',
            lines: lineData,
            config: {
              getColor: (key) => (key === MEAN_KEY ? MEAN_COLOR : colorFor(parseInt(key, 10))),
              getStrokeWidth: (key) => (key === MEAN_KEY ? 2.5 : rolling ? 1.75 : 1.5),
              curve: d3.curveMonotoneX,
              isDefined: (point) => Number.isFinite(point.y),
            },
          },
          {
            type: 'point',
            key: 'gpu-points',
            data: allPoints,
            config: {
              getCx: () => 0,
              getCy: () => 0,
              getX: (d) => d.seconds,
              getY: (d) => d.value,
              getColor: (d) => (rolling ? 'transparent' : colorFor(d.gpuIndex)),
              getRadius: () => (rolling ? 3 : 2),
              maxPoints,
            },
          },
          {
            type: 'custom',
            key: 'telemetry-overlay',
            render: (group, ctx) => {
              renderOverlay(group, ctx, hasOverlay ? overlay : null, overlayPoints);
            },
            onZoom: (group, ctx) => {
              if (!hasOverlay) return;
              const xScale = ctx.newXScale as d3.ScaleLinear<number, number>;
              group
                .select<SVGPathElement>('.telemetry-overlay')
                .attr(
                  'd',
                  overlayLine(xScale, overlayYScale(overlayPoints, ctx.height))(overlayPoints),
                );
            },
          },
        ]}
        zoom={{
          enabled: true,
          axes: 'x',
          scaleExtent: [1, 20],
          resetEventName: `gpu_metrics_zoom_reset_${CHART_ID}`,
        }}
        tooltip={{
          rulerType: 'crosshair',
          content: (d: ParsedPoint) => {
            const point = describePoint(d);
            return chartHoverCard(
              {
                title: point.title,
                subtitle: point.time,
                color: point.color,
                metrics: [
                  { value: point.value, label: metricConfig.unit },
                  ...(point.overlay
                    ? [
                        {
                          value: point.overlay.value,
                          label: `${point.overlay.label} (${point.overlay.unit})`,
                        },
                      ]
                    : []),
                ],
                summary: point.summary || undefined,
              },
              { pinned: false },
            );
          },
          details: (d: ParsedPoint, _isOverlay: boolean, close: () => void) => {
            const point = describePoint(d);
            return (
              <ChartPointDetails
                title={point.title}
                color={point.color}
                date={point.time}
                metrics={[
                  {
                    value: point.value,
                    label: `${getGpuMetricLabel(metricConfig, locale)} (${metricConfig.unit})`,
                  },
                  ...(point.overlay
                    ? [
                        {
                          value: point.overlay.value,
                          label: `${point.overlay.label} (${point.overlay.unit})`,
                        },
                      ]
                    : []),
                ]}
                rows={point.rows}
                onClose={close}
              />
            );
          },
          getRulerX: (d, xScale) => (xScale as d3.ScaleLinear<number, number>)(d.seconds),
          getRulerY: (d, yScale) => yScale(d.value),
          onHoverStart: (sel, d) => {
            sel
              .attr('r', 5)
              .attr('fill', colorFor(d.gpuIndex))
              .attr('stroke', 'white')
              .attr('stroke-width', 1);
          },
          onHoverEnd: (sel, d) => {
            sel
              .attr('r', rolling ? 3 : 2)
              .attr('fill', rolling ? 'transparent' : colorFor(d.gpuIndex))
              .attr('stroke', 'none');
          },
          attachToLayer: 2,
        }}
        legendElement={legendElement}
        caption={resolvedCaption}
      />
    );
  },
);

GpuMetricsChart.displayName = 'GpuMetricsChart';

export default GpuMetricsChart;
