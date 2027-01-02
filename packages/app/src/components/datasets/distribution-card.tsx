'use client';

import { useMemo } from 'react';

import { Card } from '@/components/ui/card';
import { ChartHover, type HoverItem } from '@/components/inference/agentic-point/chart-hover';
import type { Distribution } from '@/hooks/api/use-datasets';
import { useMediaQuery } from '@/hooks/useMediaQuery';
import { useResponsiveChartDimensions } from '@/hooks/useResponsiveChartDimensions';
import { useLocale } from '@/lib/i18n/use-locale';
import { compact, localeNumber } from './format';
import { SEG } from './trace-palette';

const STRINGS = {
  en: {
    noData: 'No data',
    logScale: 'log scale',
    range: 'Range',
    count: 'Count',
    max: 'max',
    units: { tokens: 'tokens', turns: 'turns' },
  },
  zh: {
    noData: '暂无数据',
    logScale: '对数刻度',
    range: '范围',
    count: '数量',
    max: '最大值',
    units: { tokens: 'token', turns: '轮次' },
  },
} as const;

interface DistributionCardProps {
  title: string;
  subtitle?: string;
  unit: string;
  /** Only colour distributions that describe one part of the request. */
  segment?: keyof typeof SEG;
  distribution?: Distribution;
  scale?: 'log' | 'linear';
  formatValue?: (v: number) => string;
}

const PHONE_PAD = { top: 8, right: 4, bottom: 44, left: 4 };
const DESKTOP_PAD = { top: 12, right: 16, bottom: 48, left: 52 };
const PERCENTILES = [
  { key: 'median', label: 'p50', color: 'var(--ix-series-a)', dash: '8 2' },
  { key: 'p75', label: 'p75', color: 'var(--ix-series-c)', dash: '2 3' },
  { key: 'p90', label: 'p90', color: 'var(--muted-foreground)', dash: '6 3 1 3' },
  { key: 'p95', label: 'p95', color: 'var(--ix-series-b)', dash: '4 2' },
] as const;

export function DistributionCard({
  title,
  subtitle,
  unit,
  segment,
  distribution,
  scale = 'linear',
  formatValue = compact,
}: DistributionCardProps) {
  const locale = useLocale();
  const t = STRINGS[locale];
  const localizedUnit = unit === 'tokens' || unit === 'turns' ? t.units[unit] : unit;

  // Match Tailwind's max-md exactly, including fractional viewport widths.
  const mobile = useMediaQuery('(width < 48rem)');
  const { dimensions, setContainerRef } = useResponsiveChartDimensions();
  const width = mobile ? dimensions.width : 720;
  const height = mobile ? 180 : 240;
  const pad = mobile ? PHONE_PAD : DESKTOP_PAD;

  const computed = useMemo(() => {
    const bins = distribution?.bins ?? [];
    if (bins.length === 0) return null;
    const maxCount = Math.max(1, ...bins.map((b) => b.count));
    const innerW = Math.max(0, width - pad.left - pad.right);
    const innerH = height - pad.top - pad.bottom;
    const n = bins.length;
    const barW = innerW / n;
    const valueToX = (v: number): number => {
      for (let i = 0; i < n; i++) {
        if (v >= bins[i].x0 && (v < bins[i].x1 || i === n - 1)) {
          return pad.left + (i + 0.5) * barW;
        }
      }
      if (v <= bins[0].x0) return pad.left + 0.5 * barW;
      return pad.left + (n - 0.5) * barW;
    };
    return { bins, maxCount, innerW, innerH, n, barW, valueToX };
  }, [distribution, width, height, pad]);

  if (!computed) {
    return (
      <Card className="flex-row flex-wrap items-baseline justify-between gap-2 rounded-none border-0 border-t border-border px-0 py-3 md:px-0 md:py-3">
        <h3 className="text-sm font-medium text-foreground">{title}</h3>
        <span className="text-xs text-muted-foreground">{t.noData}</span>
      </Card>
    );
  }

  const { bins, maxCount, innerW, innerH, n, barW, valueToX } = computed;
  const stats = distribution?.stats;

  const guides = PERCENTILES.flatMap((guide) => {
    const value = stats?.[guide.key];
    return typeof value === 'number' ? [{ ...guide, value }] : [];
  });
  const rangeValue = (value: number) =>
    formatValue === compact ? localeNumber(value, locale) : formatValue(value);

  const tickIdxs = [...new Set([0, Math.floor(n / 3), Math.floor((2 * n) / 3), n - 1])];

  const resolve = (fraction: number) => {
    const i = Math.min(n - 1, Math.max(0, Math.floor(fraction * n)));
    const b = bins[i];
    const items: HoverItem[] = [
      {
        color: 'currentColor',
        label: t.range,
        value: `${rangeValue(b.x0)}–${rangeValue(b.x1)} ${localizedUnit}`.trim(),
      },
      { color: 'currentColor', label: t.count, value: localeNumber(b.count, locale) },
    ];
    return { items };
  };

  return (
    <Card className="rounded-none border-0 border-t border-border p-0 pt-3 md:p-0 md:pt-3">
      <div className="mb-1 flex flex-wrap items-baseline justify-between gap-x-2">
        <h3 className="text-base font-medium text-foreground">{title}</h3>
        {scale === 'log' && (
          <span className="text-xs font-medium text-muted-foreground">{t.logScale}</span>
        )}
      </div>
      {subtitle && <div className="mb-1 text-xs text-muted-foreground">{subtitle}</div>}
      {stats && (
        <div className="mb-2 text-xs tabular-nums text-muted-foreground">
          n={localeNumber(stats.count, locale)} · {t.max} {formatValue(stats.max)} {localizedUnit}
          <div className="mt-2 grid grid-cols-2 gap-x-3 gap-y-1 sm:grid-cols-4">
            {guides.map((g) => (
              <span key={g.label} className="flex items-center gap-1.5 text-foreground">
                <svg aria-hidden="true" width="16" height="4" className="shrink-0">
                  <line
                    x1="0"
                    x2="16"
                    y1="2"
                    y2="2"
                    stroke={g.color}
                    strokeWidth="2"
                    strokeDasharray={g.dash}
                  />
                </svg>
                {g.label} {formatValue(g.value)}
              </span>
            ))}
          </div>
        </div>
      )}
      {/* Reserve the phone plot before hydration without showing the desktop SVG. */}
      <div
        ref={setContainerRef}
        className={`w-full text-muted-foreground max-md:h-[180px] [&_[role=tooltip]]:shadow-none max-md:[&_[role=tooltip]]:inset-x-0! max-md:[&_[role=tooltip]]:mx-0! ${mobile ? '' : 'max-md:invisible'}`}
      >
        {innerW > 0 && (
          <ChartHover
            pad={pad}
            width={width}
            height={height}
            resolve={resolve}
            ariaLabel={title}
            keyboardSteps={n}
            formatAriaValueText={
              locale === 'zh'
                ? (items) => items.map((item) => `${item.label}：${item.value}`).join('；')
                : undefined
            }
          >
            {bins.map((b, i) => {
              const h = (b.count / maxCount) * innerH;
              const x = pad.left + i * barW;
              const y = pad.top + (innerH - h);
              return (
                <rect
                  key={i}
                  data-bin-count={b.count}
                  x={x}
                  y={y}
                  width={Math.max(0, barW - 1)}
                  height={h}
                  fill={segment ? SEG[segment] : 'var(--ix-series-b)'}
                  fillOpacity={0.4}
                />
              );
            })}

            {guides.map((g) => {
              const x = valueToX(g.value);
              return (
                <line
                  key={g.label}
                  x1={x}
                  x2={x}
                  y1={pad.top}
                  y2={pad.top + innerH}
                  stroke={g.color}
                  strokeWidth={2}
                  strokeDasharray={g.dash}
                  opacity={0.95}
                />
              );
            })}

            <line
              x1={pad.left}
              x2={pad.left + innerW}
              y1={pad.top + innerH}
              y2={pad.top + innerH}
              stroke="currentColor"
              opacity={0.2}
            />
            {tickIdxs.map((i, k) => {
              const anchor = k === 0 ? 'start' : k === tickIdxs.length - 1 ? 'end' : 'middle';
              const x = pad.left + (i + 0.5) * barW;
              return (
                <text
                  key={i}
                  x={x}
                  y={pad.top + innerH + 14}
                  fontSize={mobile ? 12 : 15}
                  fill="currentColor"
                  opacity={0.85}
                  textAnchor={anchor}
                >
                  {formatValue(bins[i].x0)}
                </text>
              );
            })}
            <text
              data-testid="distribution-unit"
              x={width / 2}
              y={height - 16}
              fontSize={mobile ? 12 : 15}
              fill="currentColor"
              opacity={0.8}
              textAnchor="middle"
            >
              {localizedUnit}
            </text>
          </ChartHover>
        )}
      </div>
    </Card>
  );
}
