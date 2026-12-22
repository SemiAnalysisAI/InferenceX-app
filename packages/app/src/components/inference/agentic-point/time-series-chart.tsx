'use client';

import { useContext, useId, useMemo } from 'react';
import { ChartExportFrame } from '@/components/ui/chart-export-frame';
import { useSeriesLegend } from '@/components/agentic-workload-explorer/series-legend';
import { ChartButtons } from '@/components/ui/lazy-chart-buttons';
import { exportToCsv } from '@/lib/export/csv-export';

import type { TimeSeriesPoint } from '@/hooks/api/use-trace-server-metrics';

import { ChartHover, closestSample, TraceChartTitle, type HoverItem } from './chart-hover';
import {
  CHART_PAD,
  ChartEmpty,
  ChartLegend,
  LEGEND_BASELINE_OFFSET,
  chartPadForYTicks,
  fmtCount,
  fmtSeconds,
  type ChartLegendEntry,
} from './chart-shared';
import { layoutChartLegend } from './chart-legend';
import { interpAt, maxTimeSeriesValue, niceAxis, type ChartSeries } from './time-series-math';
import { useLocale } from '@/lib/i18n/use-locale';

export * from './time-series-math';

export interface ReferenceLine {
  value: number;
  label: string;
  color?: string;
}

interface TimeSeriesChartProps {
  series: ChartSeries[];
  durationS: number;
  yMax?: number;
  yFmt?: (v: number) => string;
  yAxisLabel?: string;
  width?: number;
  height?: number;
  refLines?: readonly ReferenceLine[];
}

const NO_REF_LINES: readonly ReferenceLine[] = [];

function validSample({ t, value }: TimeSeriesPoint) {
  return Number.isFinite(t) && Number.isFinite(value);
}

/** The distinct times within the chart, in order. Every series is already in time order. */
function mergeTimes(series: readonly ChartSeries[], xMax: number): Float64Array {
  const times = new Float64Array(series.reduce((sum, s) => sum + s.data.length, 0));
  const next = series.map(() => 0);
  let count = 0;
  for (;;) {
    let t = Infinity;
    for (let i = 0; i < series.length; i++) {
      t = Math.min(t, series[i]!.data[next[i]!]?.t ?? Infinity);
    }
    if (t > xMax) return times.slice(0, count);
    for (let i = 0; i < series.length; i++) {
      while (series[i]!.data[next[i]!]?.t === t) next[i]!++;
    }
    if (t >= 0) times[count++] = t;
  }
}

function samplePositions(times: Float64Array, xMax: number) {
  // Preserve exact sample times: (t / xMax) * xMax can land just before a sample.
  const fractions = times.map((t) => t / xMax);
  return {
    fractions,
    timeAt: (fraction: number) => {
      const index = closestSample(fractions, fraction);
      return fractions[index] === fraction ? times[index]! : fraction * xMax;
    },
  };
}

export function TimeSeriesChart({
  series: inputSeries,
  durationS,
  yMax: yMaxOpt,
  yFmt = fmtCount,
  yAxisLabel,
  width = 720,
  height = 260,
  refLines = NO_REF_LINES,
}: TimeSeriesChartProps) {
  const locale = useLocale();
  const W = width;
  const chartId = `agentx-${useId().replaceAll(/[^a-zA-Z0-9_-]/gu, '')}`;
  const title = useContext(TraceChartTitle);
  const samples = useMemo(
    () => inputSeries.map((s) => ({ ...s, data: s.data.filter(validSample) })),
    [inputSeries],
  );
  const entries = useMemo(
    () =>
      samples
        .filter((s) => !s.hideFromHover && s.data.length > 0)
        .map((s) => ({ key: s.name, label: s.name, color: s.color })),
    [samples],
  );
  const {
    active,
    legend: sidebar,
    highlighted,
    tooltips,
    setExpanded,
  } = useSeriesLegend(entries, true);
  const series = useMemo(
    () => samples.filter((s) => s.hideFromHover || active.has(s.name)),
    [samples, active],
  );
  const hoverSeries = useMemo(() => series.filter((s) => !s.hideFromHover), [series]);

  const legendEntries = useMemo<ChartLegendEntry[]>(
    () =>
      hoverSeries.map((s) => ({ label: s.name, color: s.color, strokeWidth: s.strokeWidth ?? 2 })),
    [hoverSeries],
  );

  const axis = useMemo(() => {
    let refMax = 0;
    for (const refLine of refLines) refMax = Math.max(refMax, refLine.value);
    return yMaxOpt
      ? { top: yMaxOpt, ticks: Array.from({ length: 5 }, (_, i) => (yMaxOpt * i) / 4) }
      : niceAxis(maxTimeSeriesValue(series, Math.max(1e-9, refMax)));
  }, [series, yMaxOpt, refLines]);
  const PAD = useMemo(
    () => chartPadForYTicks(axis.ticks.map(yFmt), Boolean(yAxisLabel), CHART_PAD),
    [axis, yFmt, yAxisLabel],
  );

  const legend = useMemo(
    () =>
      layoutChartLegend(sidebar ? [] : legendEntries.map((e) => e.label), W - PAD.left - PAD.right),
    [legendEntries, W, PAD, sidebar],
  );
  const H = height + legend.extraHeight;
  const padBottom = PAD.bottom + legend.extraHeight;
  const pad = useMemo(() => ({ ...PAD, bottom: padBottom }), [PAD, padBottom]);

  const layout = useMemo(() => {
    const innerW = W - PAD.left - PAD.right;
    const innerH = H - PAD.top - padBottom;
    const xMax = Math.max(durationS, 1);
    const yMax = axis.top;
    const xScale = (t: number) => PAD.left + (t / xMax) * innerW;
    const yScale = (v: number) => PAD.top + (1 - v / yMax) * innerH;
    return { innerW, innerH, xMax, yMax, yTickVals: axis.ticks, xScale, yScale };
  }, [axis, durationS, W, H, PAD, padBottom]);

  const { innerW, innerH, xMax, yMax, yTickVals, xScale, yScale } = layout;

  const { fractions, timeAt } = useMemo(
    () => samplePositions(mergeTimes(hoverSeries, xMax), xMax),
    [hoverSeries, xMax],
  );
  const names = legendEntries.map((e) => e.label).join(locale === 'zh' ? '、' : ', ');
  const metric = yAxisLabel ? `${names} (${yAxisLabel})` : names;

  const subsample = (arr: TimeSeriesPoint[]) => {
    if (arr.length === 0) return arr;
    const stride = Math.max(1, Math.floor(arr.length / innerW));
    return stride > 1 ? arr.filter((_, i) => i % stride === 0) : arr;
  };

  const xTickCount = innerW < 480 ? 3 : 5;
  const xTickVals = Array.from({ length: xTickCount }, (_, i) => (xMax * i) / (xTickCount - 1));

  const resolve = (fraction: number) => {
    const t = timeAt(fraction);
    const items: HoverItem[] = [];
    for (const s of hoverSeries) {
      const v = interpAt(s.data, t);
      if (v === null || !Number.isFinite(v)) continue;
      items.push({ color: s.color, label: s.name, value: yFmt(v) });
    }
    if (items.length === 0) return null;
    return { items, title: fmtSeconds(t) };
  };

  if (series.every((s) => s.data.length === 0)) {
    return (
      <ChartEmpty
        width={W}
        height={height}
        message={
          locale === 'zh'
            ? '数据不可用。所选范围内没有有效样本。'
            : 'Unavailable. No valid samples for this selection.'
        }
      />
    );
  }

  const plot = (
    <ChartHover
      showTooltips={tooltips}
      pad={pad}
      width={W}
      height={H}
      resolve={resolve}
      ariaLabel={locale === 'zh' ? `${metric}随时间的变化` : `${metric} over time`}
      keyboardSteps={fractions.length}
      keyboardFractions={fractions}
    >
      {yTickVals.map((v, i) => {
        const y = yScale(v);
        return (
          <g key={`y${i}`}>
            <line
              x1={PAD.left - 4}
              x2={PAD.left + innerW}
              y1={y}
              y2={y}
              stroke="currentColor"
              opacity={0.12}
            />
            <text
              x={PAD.left - 8}
              y={y + 3}
              fontSize={10}
              fill="currentColor"
              opacity={0.7}
              textAnchor="end"
            >
              {yFmt(v)}
            </text>
          </g>
        );
      })}

      {series
        .filter((s) => s.rawData && s.rawData.length > 0)
        .map((s, si) =>
          subsample(s.rawData!).map((d, i) => (
            <circle
              key={`r${si}-${i}`}
              cx={xScale(d.t)}
              cy={yScale(d.value)}
              r={1.5}
              fill={s.color}
              opacity={highlighted === null || highlighted === s.name ? 0.2 : 0.04}
            />
          )),
        )}

      {series.map((s, si) => {
        if (s.data.length === 0) return null;
        const sampled = subsample(s.data);
        const path = sampled
          .map(
            (d, i) =>
              `${i === 0 ? 'M' : 'L'}${xScale(d.t).toFixed(2)},${yScale(d.value).toFixed(2)}`,
          )
          .join(' ');
        return (
          <path
            key={`l${si}`}
            d={path}
            fill="none"
            stroke={s.color}
            strokeWidth={s.strokeWidth ?? 1.8}
            strokeOpacity={s.strokeOpacity ?? 1}
            opacity={highlighted === null || highlighted === s.name ? 1 : 0.2}
          />
        );
      })}

      {refLines.map((ref, i) => {
        if (!Number.isFinite(ref.value) || ref.value < 0 || ref.value > yMax) return null;
        const y = yScale(ref.value);
        const color = ref.color ?? '#16a34a';
        return (
          <g key={`ref${i}`}>
            <line
              x1={PAD.left}
              x2={PAD.left + innerW}
              y1={y}
              y2={y}
              stroke={color}
              strokeWidth={1.5}
              strokeDasharray="5 4"
              opacity={0.85}
            />
            <text
              x={PAD.left + innerW - 4}
              y={y - 4}
              fontSize={10}
              fill={color}
              opacity={0.95}
              textAnchor="end"
            >
              {ref.label}
            </text>
          </g>
        );
      })}

      <line
        x1={PAD.left}
        x2={PAD.left + innerW}
        y1={PAD.top + innerH}
        y2={PAD.top + innerH}
        stroke="currentColor"
        opacity={0.2}
      />
      {xTickVals.map((v, i) => {
        const x = xScale(v);
        const anchor = i === 0 ? 'start' : i === xTickVals.length - 1 ? 'end' : 'middle';
        return (
          <text
            key={`x${i}`}
            x={x}
            y={PAD.top + innerH + 14}
            fontSize={11}
            fill="currentColor"
            opacity={0.7}
            textAnchor={anchor}
          >
            {fmtSeconds(v)}
          </text>
        );
      })}
      <text
        x={W / 2}
        y={H - legend.extraHeight - 22}
        fontSize={11}
        fill="currentColor"
        opacity={0.7}
        textAnchor="middle"
      >
        {locale === 'zh' ? '时间' : 'time'}
      </text>

      {yAxisLabel && (
        <text
          x={10}
          y={(H - legend.extraHeight) / 2}
          fontSize={11}
          fill="currentColor"
          opacity={0.7}
          textAnchor="middle"
          transform={`rotate(-90 10 ${(H - legend.extraHeight) / 2})`}
        >
          {yAxisLabel}
        </text>
      )}

      {!sidebar && (
        <ChartLegend
          entries={legendEntries}
          layout={legend}
          left={PAD.left}
          baselineY={H - LEGEND_BASELINE_OFFSET}
        />
      )}
    </ChartHover>
  );
  return (
    <>
      <ChartButtons
        chartId={chartId}
        analyticsPrefix="agentic"
        analyticsChart={title ?? metric}
        hideZoomReset
        exportFileName={title ?? metric}
        setIsLegendExpanded={setExpanded}
        onExportCsv={() =>
          exportToCsv(
            title ?? metric,
            ['time_s', 'series', 'value'],
            hoverSeries.flatMap((s) => s.data.map((p) => [p.t, s.name, p.value])),
          )
        }
      />
      <ChartExportFrame chartId={chartId} title={title ?? metric}>
        {plot}
        {sidebar && <div data-slot="chart-legend-wrapper">{sidebar}</div>}
      </ChartExportFrame>
    </>
  );
}

const KNOWN_SOURCE_COLORS: Record<string, string> = {
  local_compute: '#f97316',
  local_cache_hit: '#3b82f6',
  external_kv_transfer: '#a855f7',
  miss: '#f97316',
  'cache hit (HBM)': '#3b82f6',
  'cache hit (gpu)': '#3b82f6',
  'cache hit (LMCache)': '#a855f7',
  'cache hit (remote)': '#a855f7',
  'cache hit (connector)': '#06b6d4',
  'cache hit (storage)': '#8b5cf6',
  'cache hit (CPU offload)': '#22c55e',
  'cache hit': '#3b82f6',
  'compute (miss)': '#f97316',
};

const SOURCE_LABELS: Record<string, Record<string, string>> = {
  en: {
    local_compute: 'Prefill',
    local_cache_hit: 'HBM Cache Hit',
    external_kv_transfer: 'External KV transfer',
    'cache hit (HBM)': 'HBM cache hit',
    'cache hit (gpu)': 'GPU cache hit',
    'cache hit (LMCache)': 'LMCache hit',
    'cache hit (remote)': 'Remote hit',
    'cache hit (connector)': 'Connector hit',
    'cache hit (CPU offload)': 'CPU offload hit',
    'cache hit (storage)': 'Storage hit',
    'cache hit': 'Cache hit',
    'compute (miss)': 'Compute (miss)',
    miss: 'Miss',
  },
  zh: {
    local_compute: '预填充计算',
    local_cache_hit: 'HBM cache 命中',
    external_kv_transfer: '外部 KV 传输',
    'cache hit (HBM)': 'HBM cache 命中',
    'cache hit (gpu)': 'GPU cache 命中',
    'cache hit (LMCache)': 'LMCache 命中',
    'cache hit (remote)': '远端命中',
    'cache hit (connector)': '连接器命中',
    'cache hit (CPU offload)': 'CPU offload 命中',
    'cache hit (storage)': '存储层命中',
    'cache hit': 'cache 命中',
    'compute (miss)': '计算（未命中）',
    miss: '未命中',
  },
};

const FALLBACK_PALETTE = [
  '#3b82f6',
  '#f97316',
  '#22c55e',
  '#a855f7',
  '#ef4444',
  '#06b6d4',
  '#f59e0b',
  '#ec4899',
];

export function StackedAreaChart({
  sourceSeries,
  combinedCache = false,
  atom = false,
  durationS,
  width = 720,
  height = 260,
}: {
  sourceSeries: Record<string, TimeSeriesPoint[]>;
  combinedCache?: boolean;
  atom?: boolean;
  durationS: number;
  width?: number;
  height?: number;
}) {
  const PAD = CHART_PAD;
  const locale = useLocale();
  const sourceLabel = (name: string) => {
    if (combinedCache && name === 'cache hit')
      return locale === 'zh' ? '综合 cache 命中' : 'Combined cache hit';
    if (atom && name === 'cache hit (CPU offload)')
      return locale === 'zh' ? '外部 KV' : 'External KV';
    if (combinedCache && (name === 'cache hit (HBM)' || name === 'local_cache_hit'))
      return locale === 'zh' ? '芯片 + CPU 综合命中' : 'Chip + CPU hit';
    return SOURCE_LABELS[locale][name] ?? name;
  };
  const W = width;
  const xMax = Math.max(durationS, 1);

  const computed = useMemo(() => {
    const entries = Object.entries(sourceSeries)
      .map(([name, data]) => [name, data.filter((p) => validSample(p) && p.value >= 0)] as const)
      .filter(([, v]) => v.length > 0);
    if (entries.length === 0) return null;

    const tValues = [...new Set(entries.flatMap(([, arr]) => arr.map((p) => p.t)))].toSorted(
      (a, b) => a - b,
    );

    // ETL projects rates onto equal-duration ticks, so the common tick width
    // cancels in the share. A gap does not extend the preceding rate.
    const shares: Record<string, (number | null)[]> = {};
    const totals = tValues.map(() => 0);
    for (const [name, arr] of entries) {
      const valByT = new Map<number, number>();
      for (const { t, value } of arr) {
        valByT.set(t, (valByT.get(t) ?? 0) + value);
      }
      let acc: number | null = null;
      shares[name] = tValues.map((t, i) => {
        const value = valByT.get(t);
        if (value !== undefined) acc = (acc ?? 0) + value;
        totals[i]! += acc ?? 0;
        return acc;
      });
    }
    for (const values of Object.values(shares)) {
      for (const [i, count] of values.entries()) {
        values[i] = count !== null && totals[i]! > 0 ? count / totals[i]! : null;
      }
    }
    const times = Float64Array.from(tValues.filter((t) => t >= 0 && t <= xMax));
    return { tValues, shares, ...samplePositions(times, xMax) };
  }, [sourceSeries, xMax]);

  if (!computed) {
    return (
      <ChartEmpty
        width={W}
        height={height}
        message={
          locale === 'zh'
            ? '数据不可用。没有有效的 prompt 来源样本。'
            : 'Unavailable. No valid prompt source samples.'
        }
      />
    );
  }
  const { tValues, shares, fractions, timeAt } = computed;

  const stackOrder = Object.keys(shares);

  const colorByName = new Map<string, string>();
  let fallbackIdx = 0;
  for (const name of stackOrder) {
    const known =
      atom && name === 'cache hit (CPU offload)'
        ? KNOWN_SOURCE_COLORS.external_kv_transfer
        : KNOWN_SOURCE_COLORS[name];
    colorByName.set(name, known ?? FALLBACK_PALETTE[fallbackIdx++ % FALLBACK_PALETTE.length]!);
  }
  const colorFor = (name: string): string => colorByName.get(name) ?? FALLBACK_PALETTE[0]!;

  const legendEntries: ChartLegendEntry[] = stackOrder.map((name) => ({
    label: sourceLabel(name),
    color: colorFor(name),
    swatch: 'area',
    opacity: 0.75,
  }));
  const legend = layoutChartLegend(
    legendEntries.map((e) => e.label),
    W - PAD.left - PAD.right,
  );
  const H = height + legend.extraHeight;
  const padBottom = PAD.bottom + legend.extraHeight;
  const pad = { ...PAD, bottom: padBottom };

  const innerW = W - PAD.left - PAD.right;
  const innerH = H - PAD.top - padBottom;
  const xScale = (t: number) => PAD.left + (t / xMax) * innerW;
  const yScale = (v: number) => PAD.top + (1 - v) * innerH;

  const lower: number[] = Array.from({ length: tValues.length }, () => 0);
  const layers = stackOrder.map((name) => {
    const upper = shares[name]!.map((v, i) => lower[i]! + (v ?? 0));
    const top = upper.map((v, i) => [xScale(tValues[i]!), yScale(v)] as [number, number]);
    const bottom = lower.map((v, i) => [xScale(tValues[i]!), yScale(v)] as [number, number]);
    const d = `${top
      .map(([x, y], i) => `${i === 0 ? 'M' : 'L'}${x.toFixed(2)},${y.toFixed(2)}`)
      .join(' ')} ${[...bottom]
      .toReversed()
      .map(([x, y]) => `L${x.toFixed(2)},${y.toFixed(2)}`)
      .join(' ')} Z`;
    const color = colorFor(name);
    for (let i = 0; i < tValues.length; i++) lower[i] = upper[i]!;
    return { name, color, d };
  });

  const resolve = (fraction: number) => {
    const t = timeAt(fraction);
    let idx = 0;
    let bestDist = Infinity;
    for (let i = 0; i < tValues.length; i++) {
      const d = Math.abs(tValues[i]! - t);
      if (d < bestDist) {
        bestDist = d;
        idx = i;
      }
    }
    const items: HoverItem[] = stackOrder.map((name) => {
      const share = shares[name]![idx];
      return {
        color: colorFor(name),
        label: sourceLabel(name),
        value:
          typeof share === 'number'
            ? `${(share * 100).toFixed(2)}%`
            : locale === 'zh'
              ? '暂无数据'
              : 'N/A',
      };
    });
    return { items, title: fmtSeconds(tValues[idx]!) };
  };

  const xTickCount = innerW < 480 ? 3 : 5;
  const xTickVals = Array.from({ length: xTickCount }, (_, i) => (xMax * i) / (xTickCount - 1));
  const yTickVals = [0, 0.25, 0.5, 0.75, 1];

  return (
    <ChartHover
      pad={pad}
      width={W}
      height={H}
      resolve={resolve}
      ariaLabel={
        locale === 'zh'
          ? '各来源占已记录来源总量的累计比例'
          : 'Cumulative shares of reported token sources'
      }
      keyboardSteps={fractions.length}
      keyboardFractions={fractions}
    >
      {yTickVals.map((v, i) => {
        const y = yScale(v);
        return (
          <g key={`y${i}`}>
            <line
              x1={PAD.left - 4}
              x2={PAD.left + innerW}
              y1={y}
              y2={y}
              stroke="currentColor"
              opacity={0.12}
            />
            <text
              x={PAD.left - 8}
              y={y + 3}
              fontSize={10}
              fill="currentColor"
              opacity={0.7}
              textAnchor="end"
            >
              {(v * 100).toFixed(0)}%
            </text>
          </g>
        );
      })}
      {layers.map((l, i) => (
        <path key={i} d={l.d} fill={l.color} opacity={0.75} />
      ))}
      <line
        x1={PAD.left}
        x2={PAD.left + innerW}
        y1={PAD.top + innerH}
        y2={PAD.top + innerH}
        stroke="currentColor"
        opacity={0.2}
      />
      {xTickVals.map((v, i) => {
        const x = xScale(v);
        const anchor = i === 0 ? 'start' : i === xTickVals.length - 1 ? 'end' : 'middle';
        return (
          <text
            key={`x${i}`}
            x={x}
            y={PAD.top + innerH + 14}
            fontSize={11}
            fill="currentColor"
            opacity={0.7}
            textAnchor={anchor}
          >
            {fmtSeconds(v)}
          </text>
        );
      })}
      <text
        x={W / 2}
        y={H - legend.extraHeight - 22}
        fontSize={11}
        fill="currentColor"
        opacity={0.7}
        textAnchor="middle"
      >
        {locale === 'zh' ? '时间' : 'time'}
      </text>
      <text
        x={10}
        y={(H - legend.extraHeight) / 2}
        fontSize={11}
        fill="currentColor"
        opacity={0.7}
        textAnchor="middle"
        transform={`rotate(-90 10 ${(H - legend.extraHeight) / 2})`}
      >
        {locale === 'zh' ? '占已记录来源总量的比例' : '% of source total'}
      </text>
      <ChartLegend
        entries={legendEntries}
        layout={legend}
        left={PAD.left}
        baselineY={H - LEGEND_BASELINE_OFFSET}
      />
    </ChartHover>
  );
}
