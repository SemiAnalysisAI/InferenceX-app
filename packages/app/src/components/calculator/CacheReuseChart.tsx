'use client';

import * as d3 from 'd3';
import React, { useMemo, useRef } from 'react';

import type { HardwareConfig } from '@/components/inference/types';
import {
  ChartPointDetails,
  type ChartPointDetailsProps,
} from '@/components/ui/chart-point-details';
import { useMediaQuery } from '@/hooks/useMediaQuery';
import { getHardwareConfig } from '@/lib/catalog/constants';
import { CHART_TYPE, px } from '@/lib/d3-chart/typography';
import { D3Chart } from '@/lib/d3-chart/D3Chart';
import { chartHoverCard } from '@/lib/d3-chart/tooltip-shell';
import type { CustomLayerConfig, D3ChartHandle, RenderContext } from '@/lib/d3-chart/D3Chart/types';
import { getChartWatermark } from '@/lib/catalog/data-mappings';
import type { Locale } from '@/lib/i18n/i18n';
import { overlayRunColor } from '@/lib/charts/overlay-run-style';
import { useLocale } from '@/lib/i18n/use-locale';
import { getDisplayLabel } from '@/lib/shared/utils';

import {
  CACHE_TIER_COLORS,
  formatShare,
  recipeLabelOf,
  type CacheReuseBar,
  type CacheReuseResult,
  type CacheTier,
} from './cache-reuse';
import {
  HORIZONTAL_LAYOUT_QUERY,
  HORIZONTAL_MARGIN,
  horizontalChartHeight,
  labelFits,
  verticalLabelMode,
  type CacheReuseOrientation,
} from './cache-reuse-layout';

export const CACHE_REUSE_STRINGS = {
  en: {
    xTitle: 'Concurrency',
    yTitle: 'Share of Prompt Tokens',
    hbm: 'HBM cache',
    host: 'Host cache',
    combined: 'HBM + host cache (reported together)',
    unreused: 'Not reused',
    ceiling: 'Theoretical ceiling',
    noTiers: 'No cache tiers reported',
    instructions: 'Hover a bar for the breakdown',
    unofficialRun: 'Unofficial run',
    concurrency: 'Concurrency',
    hostSource: 'Cache source',
    hostOrExternal: 'Host / external cache',
    includedHost: 'Of which host',
    external: 'router / external cache',
    cpu: 'CPU offload',
    reportedTotal: 'Reported total',
    overReported: 'above 100%, clamped',
    precision: 'Precision',
    recipe: 'Recipe',
    viewRun: 'View workflow run',
    viewOfficial: 'View raw result on GitHub',
  },
  zh: {
    xTitle: '并发数',
    yTitle: 'prompt token 占比',
    hbm: 'HBM 缓存',
    host: '主机缓存',
    combined: 'HBM + 主机缓存（合并上报）',
    unreused: '未复用',
    ceiling: '理论上限',
    noTiers: '未上报缓存层级',
    instructions: '悬停柱形查看拆分',
    unofficialRun: '非官方运行',
    concurrency: '并发数',
    hostSource: '缓存来源',
    hostOrExternal: '主机 / 外部缓存',
    includedHost: '其中主机缓存',
    external: 'router / 外部缓存',
    cpu: 'CPU offload',
    reportedTotal: '上报合计',
    overReported: '超过 100%，已截断',
    precision: '精度',
    recipe: '方案',
    viewRun: '查看工作流运行',
    viewOfficial: '在 GitHub 查看原始结果',
  },
} as const;

export function configLabel(hwKey: string, hardwareConfig: HardwareConfig): string {
  const config = hardwareConfig[hwKey] ?? getHardwareConfig(hwKey);
  return config ? getDisplayLabel(config) : hwKey;
}

export function tierLabel(tier: CacheTier, combined: boolean, locale: Locale): string {
  const t = CACHE_REUSE_STRINGS[locale];
  if (tier === 'hbm') return combined ? t.combined : t.hbm;
  return t[tier];
}

interface Segment {
  bar: CacheReuseBar;
  tier: CacheTier;
  y0: number;
  y1: number;
}

function segmentsOf(bars: readonly CacheReuseBar[]): Segment[] {
  const out: Segment[] = [];
  for (const bar of bars) {
    const { hbm, host, unreused } = bar.share;
    out.push({ bar, tier: 'hbm', y0: 0, y1: hbm });
    if (host > 0) out.push({ bar, tier: 'host', y0: hbm, y1: hbm + host });
    if (unreused > 0)
      out.push({ bar, tier: 'unreused', y0: hbm + host, y1: hbm + host + unreused });
  }
  return out;
}

export function cacheReusePointDetails(
  bar: CacheReuseBar,
  options: {
    hardwareConfig: HardwareConfig;
    runInfoByIndex: Record<number, { branch: string; url: string }>;
    locale: Locale;
  },
): Omit<ChartPointDetailsProps<'run'>, 'onClose'> & { summary: string } {
  const { hardwareConfig, runInfoByIndex, locale } = options;
  const t = CACHE_REUSE_STRINGS[locale];
  const { share, point } = bar;
  const external = share.hostSource === 'external';
  const host = point.sourceRow?.metrics.server_cpu_cache_hit_rate;
  const isOverlay = bar.runIndex !== undefined;
  const runInfo = isOverlay ? runInfoByIndex[bar.runIndex!] : undefined;
  const runUrl = isOverlay ? runInfo?.url : point.sourceRow?.run_url;
  const config = hardwareConfig[point.hwKey] ?? getHardwareConfig(point.hwKey);
  const recipe = recipeLabelOf(point);
  return {
    title: config?.label ?? point.hwKey,
    subtitle: [
      config?.suffix?.replace(/^\((?<inner>.*)\)$/u, '$<inner>'),
      point.precision.toUpperCase(),
    ]
      .filter(Boolean)
      .join(' · '),
    warning: isOverlay ? `✕ ${runInfo?.branch || t.unofficialRun}` : undefined,
    date: point.date,
    metrics: [
      { value: formatShare(share.hbm), label: tierLabel('hbm', share.combined, locale) },
      ...(share.combined
        ? []
        : [{ value: formatShare(share.host), label: external ? t.external : t.host }]),
      { value: formatShare(share.unreused), label: t.unreused },
    ],
    summary: [`${t.concurrency} ${point.concurrency}`, recipe].join(' · '),
    rows: [
      { label: t.concurrency, value: String(point.concurrency) },
      ...(share.hostSource === null ? [] : [{ label: t.hostSource, value: t[share.hostSource] }]),
      ...(external && typeof host === 'number' && host >= 0 && host <= share.host
        ? [{ label: t.includedHost, value: formatShare(host) }]
        : []),
      ...(share.theoretical === null
        ? []
        : [{ label: t.ceiling, value: formatShare(share.theoretical) }]),
      ...(share.reportedTotal > 1.005
        ? [
            {
              label: t.reportedTotal,
              value: `${formatShare(share.reportedTotal)} (${t.overReported})`,
              wide: true,
            },
          ]
        : []),
      { label: t.precision, value: point.precision.toUpperCase() },
      { label: t.recipe, value: recipe },
    ],
    links: runUrl
      ? [
          {
            action: 'run',
            label: isOverlay ? t.viewRun : t.viewOfficial,
            href: runUrl,
            external: true,
          },
        ]
      : [],
  };
}

interface CacheReuseChartProps {
  result: CacheReuseResult;
  hardwareConfig: HardwareConfig;
  showCeiling: boolean;
  runInfoByIndex: Record<number, { branch: string; url: string }>;
  legendElement?: React.ReactNode;
  caption?: React.ReactNode;
  footer?: React.ReactNode;
}

const MARGIN = { top: 16, right: 20, bottom: 64, left: 64 };
const HEIGHT = 480;
const SERIES_PADDING = 0.12;
const LABEL_FONT_SIZE = CHART_TYPE.annotation;

const labelText = (s: Segment) => formatShare(s.y1 - s.y0);

interface BarSlot {
  start: number;
  thickness: number;
}

const CacheReuseChart = React.memo(
  ({
    result,
    hardwareConfig,
    showCeiling,
    runInfoByIndex,
    legendElement,
    caption,
    footer,
  }: CacheReuseChartProps) => {
    const locale = useLocale();
    const t = CACHE_REUSE_STRINGS[locale];
    const chartRef = useRef<D3ChartHandle | null>(null);
    const orientation: CacheReuseOrientation = useMediaQuery(HORIZONTAL_LAYOUT_QUERY)
      ? 'horizontal'
      : 'vertical';
    const horizontal = orientation === 'horizontal';

    const seriesKeys = useMemo(() => result.series.map((s) => s.key), [result.series]);
    const segments = useMemo(() => segmentsOf(result.bars), [result.bars]);

    const bandScale = useMemo(
      () => ({
        type: 'band' as const,
        domain: horizontal
          ? result.concurrencies.map(String).toReversed()
          : result.concurrencies.map(String),
        padding: horizontal ? 0.18 : seriesKeys.length > 1 ? 0.22 : 0.35,
      }),
      [result.concurrencies, seriesKeys.length, horizontal],
    );
    const shareScale = useMemo(
      () => ({ type: 'linear' as const, domain: [0, 1] as [number, number], nice: false }),
      [],
    );
    const bandAxis = useMemo(() => ({ grid: false, label: t.xTitle }), [t]);
    const shareAxis = useMemo(
      () => ({
        label: t.yTitle,
        tickFormat: (d: d3.AxisDomain) => d3.format('.0%')(Number(d)),
        tickCount: horizontal ? 4 : 5,
      }),
      [t, horizontal],
    );
    const height = horizontal
      ? horizontalChartHeight(result.concurrencies.length, seriesKeys.length)
      : HEIGHT;

    const layers = useMemo<CustomLayerConfig[]>(() => {
      const render = (
        group: d3.Selection<SVGGElement, unknown, null, undefined>,
        ctx: RenderContext,
      ) => {
        const band = (horizontal ? ctx.yScale : ctx.xScale) as d3.ScaleBand<string>;
        const share = (horizontal ? ctx.xScale : ctx.yScale) as d3.ScaleLinear<number, number>;
        const inner = d3
          .scaleBand<string>()
          .domain(seriesKeys)
          .range([0, band.bandwidth()])
          .padding(seriesKeys.length > 1 ? SERIES_PADDING : 0);
        const thickness = inner.bandwidth();
        const slot = (concurrency: number, seriesKey: string): BarSlot => ({
          start: (band(String(concurrency)) ?? 0) + (inner(seriesKey) ?? 0),
          thickness,
        });
        const extent = (from: number, to: number) => Math.abs(share(to) - share(from));
        const center = (s: Segment) => {
          const { start } = slot(s.bar.concurrency, s.bar.seriesKey);
          const mid = (share(s.y0) + share(s.y1)) / 2;
          return horizontal
            ? { x: mid, y: start + thickness / 2 }
            : { x: start + thickness / 2, y: mid };
        };

        group
          .selectAll<SVGRectElement, Segment>('.cr-segment')
          .data(segments, (s) => `${s.bar.key}|${s.tier}`)
          .join('rect')
          .attr('class', (s) => `cr-segment cr-${s.tier}`)
          .attr('data-tier', (s) => s.tier)
          .attr('data-series', (s) => s.bar.seriesKey)
          .attr('data-conc', (s) => s.bar.concurrency)
          .each(function (s) {
            const { start } = slot(s.bar.concurrency, s.bar.seriesKey);
            const length = Math.max(0, extent(s.y0, s.y1));
            const rect = d3.select(this);
            if (horizontal) {
              rect
                .attr('x', share(s.y0))
                .attr('width', length)
                .attr('y', start)
                .attr('height', thickness);
            } else {
              rect
                .attr('x', start)
                .attr('width', thickness)
                .attr('y', share(s.y1))
                .attr('height', length);
            }
          })
          .attr('fill', (s) => CACHE_TIER_COLORS[s.tier])
          .style('pointer-events', 'none');

        const rotated =
          !horizontal &&
          verticalLabelMode(thickness, segments.map(labelText), LABEL_FONT_SIZE) === 'rotated';
        const fits = (s: Segment) => {
          const length = extent(s.y0, s.y1);
          return horizontal || rotated
            ? labelFits(labelText(s), LABEL_FONT_SIZE, length, thickness)
            : labelFits(labelText(s), LABEL_FONT_SIZE, thickness, length);
        };

        group
          .selectAll<SVGTextElement, Segment>('.cr-value')
          .data(segments.filter(fits), (s) => `${s.bar.key}|${s.tier}`)
          .join('text')
          .attr('class', 'cr-value')
          .attr('data-orientation', rotated ? 'rotated' : 'upright')
          .attr('x', (s) => center(s).x)
          .attr('y', (s) => center(s).y)
          .attr('transform', (s) => {
            if (!rotated) return null;
            const { x, y } = center(s);
            return `rotate(-90 ${x} ${y})`;
          })
          .attr('dy', '0.35em')
          .attr('text-anchor', 'middle')
          .attr('font-size', px(LABEL_FONT_SIZE))
          .attr('font-weight', '600')
          .style('fill', (s) => (s.tier === 'unreused' ? '#f5f5f5' : '#0b0f14'))
          .style('pointer-events', 'none')
          .text(labelText);

        group
          .selectAll<SVGLineElement, CacheReuseBar>('.cr-ceiling')
          .data(
            showCeiling ? result.bars.filter((b) => b.share.theoretical !== null) : [],
            (b) => b.key,
          )
          .join('line')
          .attr('class', 'cr-ceiling')
          .each(function (b) {
            const { start } = slot(b.concurrency, b.seriesKey);
            const at = share(b.share.theoretical!);
            const line = d3.select(this);
            if (horizontal) {
              line
                .attr('x1', at)
                .attr('x2', at)
                .attr('y1', start - 3)
                .attr('y2', start + thickness + 3);
            } else {
              line
                .attr('x1', start - 3)
                .attr('x2', start + thickness + 3)
                .attr('y1', at)
                .attr('y2', at);
            }
          })
          .attr('stroke', 'var(--foreground)')
          .attr('stroke-width', 1.5)
          .attr('stroke-dasharray', '4 3')
          .style('pointer-events', 'none')
          .append('title')
          .text((b) => `${t.ceiling}: ${formatShare(b.share.theoretical!)}`);

        group
          .selectAll<SVGTextElement, CacheReuseResult['unmeasured'][number]>('.cr-empty')
          .data(result.unmeasured, (u) => `${u.concurrency}|${u.seriesKey}`)
          .join('text')
          .attr('class', 'cr-empty')
          .attr('x', (u) =>
            horizontal ? 8 : slot(u.concurrency, u.seriesKey).start + thickness / 2,
          )
          .attr('y', (u) =>
            horizontal ? slot(u.concurrency, u.seriesKey).start + thickness / 2 : ctx.height - 8,
          )
          .attr('dy', horizontal ? '0.35em' : null)
          .attr('text-anchor', horizontal ? 'start' : 'middle')
          .attr('font-size', px(CHART_TYPE.dataLabel))
          .style('fill', 'var(--muted-foreground)')
          .style('pointer-events', 'none')
          .text('—')
          .append('title')
          .text(t.noTiers);

        return group
          .selectAll<SVGRectElement, CacheReuseBar>('.cr-bar')
          .data(result.bars, (b) => b.key)
          .join('rect')
          .attr('class', 'cr-bar bar')
          .attr('data-series', (b) => b.seriesKey)
          .attr('data-conc', (b) => b.concurrency)
          .each(function (b) {
            const { start } = slot(b.concurrency, b.seriesKey);
            const length = Math.max(0, extent(0, 1));
            const rect = d3.select(this);
            if (horizontal) {
              rect
                .attr('x', share(0))
                .attr('width', length)
                .attr('y', start)
                .attr('height', thickness);
            } else {
              rect
                .attr('x', start)
                .attr('width', thickness)
                .attr('y', share(1))
                .attr('height', length);
            }
          })
          .attr('fill', 'transparent')
          .attr('stroke', (b) => (b.runIndex === undefined ? 'none' : overlayRunColor(b.runIndex)))
          .attr('stroke-width', 2)
          .attr('cursor', 'pointer');
      };
      return [{ type: 'custom', key: 'cache-reuse-bars', render }];
    }, [segments, seriesKeys, result.bars, result.unmeasured, showCeiling, t, horizontal]);

    const tooltipStateRef = useRef({ hardwareConfig, runInfoByIndex, locale });
    tooltipStateRef.current = { hardwareConfig, runInfoByIndex, locale };

    const hoveredBarRef = useRef({ x: 0, y: 0 });
    const tooltip = useMemo(
      () => ({
        rulerType: 'none' as const,
        content: (bar: CacheReuseBar) => {
          const { title, subtitle, warning, metrics, summary } = cacheReusePointDetails(
            bar,
            tooltipStateRef.current,
          );
          return chartHoverCard({ title, subtitle, warning, metrics: [...metrics], summary });
        },
        details: (bar: CacheReuseBar, _isOverlay: boolean, close: () => void) => {
          const { summary: _summary, ...details } = cacheReusePointDetails(
            bar,
            tooltipStateRef.current,
          );
          return (
            <ChartPointDetails
              {...details}
              onClose={close}
              onAction={(_action, event) => event.stopPropagation()}
            />
          );
        },
        getRulerX: () => hoveredBarRef.current.x,
        getRulerY: () => hoveredBarRef.current.y,
        onHoverStart: (
          selection: d3.Selection<SVGRectElement, CacheReuseBar, SVGGElement, unknown>,
        ) => {
          const x = Number(selection.attr('x'));
          const y = Number(selection.attr('y'));
          const barWidth = Number(selection.attr('width'));
          const barHeight = Number(selection.attr('height'));
          hoveredBarRef.current =
            barWidth > barHeight
              ? { x: x + barWidth, y: y + barHeight / 2 }
              : { x: x + barWidth / 2, y };
          selection.attr('stroke', 'var(--foreground)').attr('stroke-width', 1.5);
        },
        onHoverEnd: (
          selection: d3.Selection<SVGRectElement, CacheReuseBar, SVGGElement, unknown>,
        ) => {
          selection
            .attr('stroke', (b) =>
              b.runIndex === undefined ? 'none' : overlayRunColor(b.runIndex),
            )
            .attr('stroke-width', 2);
        },
        attachToLayer: 0,
      }),
      [],
    );

    const zoom = useMemo(() => ({ enabled: false }), []);

    return (
      <D3Chart<CacheReuseBar>
        ref={chartRef}
        chartId="cache-reuse"
        data={result.bars}
        height={height}
        margin={horizontal ? HORIZONTAL_MARGIN : MARGIN}
        watermark={getChartWatermark()}
        testId="cache-reuse-chart"
        clipContent={false}
        xScale={horizontal ? shareScale : bandScale}
        yScale={horizontal ? bandScale : shareScale}
        xAxis={horizontal ? shareAxis : bandAxis}
        yAxis={horizontal ? bandAxis : shareAxis}
        layers={layers}
        zoom={zoom}
        instructions={t.instructions}
        tooltip={tooltip}
        legendElement={legendElement}
        caption={caption}
        footer={footer}
      />
    );
  },
);
CacheReuseChart.displayName = 'CacheReuseChart';

export default CacheReuseChart;
