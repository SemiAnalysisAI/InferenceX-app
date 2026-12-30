'use client';

import { useMemo } from 'react';
import { InfoHelp } from '@/components/ui/option-info';

import { ChartHover, type HoverItem } from './chart-hover';
import { ChartEmpty, PERCENTILE_COLORS, chartPadForYTicks } from './chart-shared';
import { niceAxis } from './time-series-math';
import { chartFont, measureTextWidth } from '@/lib/d3-chart/dynamic-margins';
import type { ChartMargin } from '@/lib/d3-chart/types';
import { useLocale } from '@/lib/i18n/use-locale';

export type PercentileKey = 'mean' | 'p50' | 'p75' | 'p90' | 'p95' | 'p99';

interface PercentileLine {
  key: PercentileKey;
  label: string;
  color: string;
}

const PERCENTILE_LINES: PercentileLine[] = [
  { key: 'mean', label: 'Mean', color: PERCENTILE_COLORS.mean },
  { key: 'p50', label: 'P50', color: PERCENTILE_COLORS.p50 },
  { key: 'p75', label: 'P75', color: PERCENTILE_COLORS.p75 },
  { key: 'p90', label: 'P90', color: PERCENTILE_COLORS.p90 },
  { key: 'p95', label: 'P95', color: PERCENTILE_COLORS.p95 },
  { key: 'p99', label: 'P99', color: PERCENTILE_COLORS.p99 },
];

const BASE_PAD = { top: 16, right: 16, bottom: 90, left: 64 };

const LABEL_FONT_SIZE = 10;
const LABEL_LINE_PX = 12;
const LABEL_OFFSET_PX = 8;
const MIN_SLANT = Math.PI / 6;

/** The slant that keeps the labels apart and their overhang within a quarter of the width, and the padding it needs. */
function slantLabels(labels: readonly string[], width: number, pad: ChartMargin) {
  const font = chartFont(LABEL_FONT_SIZE);
  const widths = labels.map((label) => measureTextWidth(label, font));
  const maxReach = width / 4;
  const step = (width - maxReach - LABEL_LINE_PX - pad.right) / Math.max(1, labels.length - 1);
  const slant = Math.max(
    MIN_SLANT,
    Math.asin(Math.min(1, LABEL_LINE_PX / step)),
    ...widths.map((w, i) => Math.acos(Math.min(1, (maxReach + i * step) / w))),
  );
  const reach = Math.max(...widths.map((w, i) => w * Math.cos(slant) - i * step));
  const drop = Math.max(...widths) * Math.sin(slant);
  return {
    degrees: (slant * 180) / Math.PI,
    pad: {
      ...pad,
      left: Math.max(pad.left, Math.ceil(reach) + LABEL_LINE_PX),
      bottom: Math.max(pad.bottom, Math.ceil(drop) + LABEL_OFFSET_PX + LABEL_LINE_PX),
    },
  };
}

export interface AggregatePoint {
  label: string;
  values: Partial<Record<PercentileKey, number>>;
  id?: number;
  chartSample?: boolean;
  missingEndSeconds?: number;
}

export function AggregateChart({
  points,
  unit,
  unavailable,
  yMax,
  yFmt,
  width = 720,
  height = 320,
}: {
  points: readonly AggregatePoint[];
  unit: string;
  unavailable?: string;
  yMax?: number;
  yFmt?: (v: number) => string;
  width?: number;
  height?: number;
}) {
  const locale = useLocale();
  const sampling =
    locale === 'zh' ? 'profiling 阶段内的图表样本' : 'Chart samples within profiling window';
  const help =
    locale === 'zh'
      ? {
          sample:
            '标有 * 的配置使用性能测试阶段的图表采样数据。为避免混入预热数据，统计时会跳过阶段边界附近的样本。',
          partial:
            '图表在性能测试结束前就停止了记录。统计只使用实际记录的时段，不估算末尾缺失的数据。',
          gap: '图中的空缺表示该配置没有可用于计算此指标的样本。实测值为零时，图表仍会显示这个点。',
        }
      : {
          sample:
            'For configurations marked *, the chart uses recorded samples from the profiling phase. It skips samples near the phase boundaries to avoid mixing in warmup data.',
          partial:
            'The chart stopped recording before profiling ended. The statistics use only the recorded portion and do not estimate values for the missing seconds.',
          gap: 'A gap means the configuration has no usable samples for this metric. A measured zero still appears on the chart.',
        };
  const percentileLines = useMemo(
    () =>
      PERCENTILE_LINES.map((line) =>
        line.key === 'mean' && locale === 'zh' ? { ...line, label: '平均值' } : line,
      ),
    [locale],
  );
  const W = width;
  const fmt = (v: number) =>
    yFmt
      ? yFmt(v)
      : v >= 1000
        ? new Intl.NumberFormat('en-US').format(Math.round(v))
        : v < 10
          ? String(Number(v.toFixed(2)))
          : v.toFixed(0);

  const computed = useMemo(() => {
    let yMaxComputed = 0;
    let missing = 0;
    for (const p of points) {
      let present = false;
      for (const line of percentileLines) {
        const v = p.values[line.key];
        if (typeof v !== 'number' || !Number.isFinite(v)) continue;
        present = true;
        if (v > yMaxComputed) yMaxComputed = v;
      }
      if (!present) missing++;
    }
    if (missing === points.length) return null;
    const axis = yMax
      ? { top: yMax, ticks: Array.from({ length: 5 }, (_, i) => (yMax * i) / 4) }
      : niceAxis(yMaxComputed);
    return { yTop: axis.top, yTicks: axis.ticks, missing };
  }, [points, yMax, percentileLines]);

  if (!computed) {
    return <ChartEmpty width={W} height={height} message={unavailable} />;
  }
  const { yTop, yTicks } = computed;
  const labels = points.map(
    (p) => p.label + (p.chartSample ? (p.missingEndSeconds ? ' *†' : ' *') : ''),
  );
  const { degrees, pad: PAD } = slantLabels(
    labels,
    W,
    chartPadForYTicks(yTicks.map(fmt), false, BASE_PAD),
  );
  const H = height + PAD.bottom - BASE_PAD.bottom;
  const innerW = W - PAD.left - PAD.right;
  const innerH = H - PAD.top - PAD.bottom;

  const xOf = (i: number) =>
    points.length === 1 ? PAD.left + innerW / 2 : PAD.left + (i / (points.length - 1)) * innerW;
  const yOf = (v: number) => PAD.top + (1 - v / yTop) * innerH;

  const resolve = (fraction: number) => {
    const idx = Math.round(fraction * (points.length - 1));
    const p = points[Math.max(0, Math.min(points.length - 1, idx))];
    if (!p) return null;
    const items: HoverItem[] = [];
    for (const line of percentileLines) {
      const v = p.values[line.key];
      if (typeof v !== 'number' || !Number.isFinite(v)) continue;
      items.push({ color: line.color, label: line.label, value: fmt(v) });
    }
    if (items.length === 0)
      items.push({
        color: 'currentColor',
        label: locale === 'zh' ? '数据' : 'Data',
        value: unavailable ?? (locale === 'zh' ? '暂无数据' : 'Unavailable'),
      });
    const suffix = p.missingEndSeconds ? ` · ${partial(p.missingEndSeconds)}` : '';
    return { items, title: p.chartSample ? `${p.label} · ${sampling}${suffix}` : p.label };
  };

  function partial(seconds: number) {
    return locale === 'zh'
      ? `仅覆盖部分时段，末尾缺少 ${seconds.toFixed(3)} 秒`
      : `Partial coverage: final ${seconds.toFixed(3)} s missing`;
  }

  return (
    <div className="w-full">
      {points.some((point) => point.chartSample) && (
        <p className="mb-2 text-xs text-muted-foreground">
          * {sampling}
          {locale === 'zh'
            ? '，已排除边界不明确的样本。'
            : '. Ambiguous boundary samples are excluded.'}
          <InfoHelp
            label={sampling}
            value="aggregate-sample"
            triggerClassName="align-middle"
            align="start"
          >
            {help.sample}
          </InfoHelp>
        </p>
      )}
      {points.map((p, i) =>
        p.missingEndSeconds ? (
          <p key={i} className="mb-2 text-xs text-muted-foreground">
            † {p.label}: {partial(p.missingEndSeconds)}
            <InfoHelp
              label={locale === 'zh' ? '仅覆盖部分时段' : 'Partial coverage'}
              value="aggregate-partial"
              triggerClassName="align-middle"
              align="start"
            >
              {help.partial}
            </InfoHelp>
          </p>
        ) : null,
      )}
      {computed.missing > 0 && unavailable && (
        <p className="mb-2 text-xs text-muted-foreground">
          {locale === 'zh'
            ? `${computed.missing} 个配置：`
            : `${computed.missing} / ${points.length}: `}
          {unavailable}
          <InfoHelp
            label={locale === 'zh' ? '缺失的配置数据' : 'Missing configuration data'}
            value="aggregate-gap"
            triggerClassName="align-middle"
            align="start"
          >
            {help.gap}
          </InfoHelp>
        </p>
      )}
      <div className="mb-2 flex flex-wrap items-center gap-x-3 gap-y-1 text-xs">
        {percentileLines.map((line) => (
          <div key={line.key} className="flex items-center gap-1.5">
            <span
              className={line.key === 'mean' ? 'mx-0.5 size-1.5 rotate-45' : 'h-0.5 w-3'}
              style={{ backgroundColor: line.color }}
            />
            <span className="text-muted-foreground">{line.label}</span>
          </div>
        ))}
        <span className="ml-auto text-muted-foreground">
          {locale === 'zh'
            ? `${points.length} 个配置 · 单位：${unit}`
            : `${points.length} configs · units: ${unit}`}
        </span>
      </div>
      <ChartHover
        pad={PAD}
        width={W}
        height={H}
        resolve={resolve}
        ariaLabel={
          locale === 'zh' ? `各配置的百分位数（${unit}）` : `Percentiles by configuration (${unit})`
        }
        keyboardSteps={points.length}
        keyboardFractions={points.map((_, i) =>
          points.length === 1 ? 0.5 : i / (points.length - 1),
        )}
      >
        {yTicks.map((v, i) => {
          const y = yOf(v);
          return (
            <g key={`y${i}`}>
              <line
                x1={PAD.left}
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
                {fmt(v)}
              </text>
            </g>
          );
        })}

        {labels.map((label, i) => {
          const x = xOf(i);
          return (
            <g key={`x${i}`}>
              <line
                x1={x}
                x2={x}
                y1={PAD.top + innerH}
                y2={PAD.top + innerH + 4}
                stroke="currentColor"
                opacity={0.4}
              />
              <text
                x={x}
                y={PAD.top + innerH + LABEL_OFFSET_PX}
                fontSize={LABEL_FONT_SIZE}
                fill="currentColor"
                opacity={0.7}
                textAnchor="end"
                transform={`rotate(${-degrees} ${x} ${PAD.top + innerH + LABEL_OFFSET_PX})`}
              >
                {label}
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
          opacity={0.25}
        />

        {percentileLines.map((line) => {
          const segments: { x1: number; y1: number; x2: number; y2: number }[] = [];
          let prev: { x: number; y: number } | null = null;
          for (let i = 0; i < points.length; i++) {
            const v = points[i]!.values[line.key];
            if (typeof v !== 'number' || !Number.isFinite(v)) {
              prev = null;
              continue;
            }
            const x = xOf(i);
            const y = yOf(v);
            if (prev) segments.push({ x1: prev.x, y1: prev.y, x2: x, y2: y });
            prev = { x, y };
          }
          return (
            <g key={`hline-${line.key}`} opacity={0.35}>
              {segments.map((s, j) => (
                <line
                  key={`s${j}`}
                  x1={s.x1}
                  y1={s.y1}
                  x2={s.x2}
                  y2={s.y2}
                  stroke={line.color}
                  strokeWidth={1}
                />
              ))}
            </g>
          );
        })}

        {points.map((p, i) => {
          const x = xOf(i);
          const present = percentileLines
            .filter(
              (line) =>
                typeof p.values[line.key] === 'number' && Number.isFinite(p.values[line.key]!),
            )
            .map((line) => ({ ...line, value: p.values[line.key]! }));
          if (present.length === 0) return null;
          const pctlOnly = present.filter((p2) => p2.key !== 'mean');
          const bandValues = pctlOnly.length > 0 ? pctlOnly : present;
          const bandYs = bandValues.map((b) => yOf(b.value));
          const yLo = Math.min(...bandYs);
          const yHi = Math.max(...bandYs);
          return (
            <g key={`bar-${i}`}>
              <line
                x1={x}
                x2={x}
                y1={yLo}
                y2={yHi}
                stroke="currentColor"
                strokeWidth={1}
                opacity={0.35}
              />
              {present.map((b) => {
                const ty = yOf(b.value);
                if (b.key === 'mean') {
                  const s = 4;
                  return (
                    <polygon
                      key={`m-${b.key}`}
                      points={`${x},${ty - s} ${x + s},${ty} ${x},${ty + s} ${x - s},${ty}`}
                      fill={b.color}
                      stroke={b.color}
                    />
                  );
                }
                return (
                  <line
                    key={`tk-${b.key}`}
                    x1={x - 6}
                    x2={x + 6}
                    y1={ty}
                    y2={ty}
                    stroke={b.color}
                    strokeWidth={2.5}
                  />
                );
              })}
            </g>
          );
        })}
      </ChartHover>
    </div>
  );
}
