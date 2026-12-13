'use client';

import { useMemo } from 'react';

import { Card } from '@/components/ui/card';
import { ChartHover, type HoverItem } from '@/components/inference/agentic-point/chart-hover';
import type { Distribution } from '@/hooks/api/use-datasets';
import { useIsMobileViewport } from '@/hooks/useMediaQuery';
import { useResponsiveChartDimensions } from '@/hooks/useResponsiveChartDimensions';
import { useLocale } from '@/lib/i18n/use-locale';
import { compact, localeNumber } from './format';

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
  distribution?: Distribution;
  scale?: 'log' | 'linear';
  formatValue?: (v: number) => string;
}

const PHONE_PAD = { top: 8, right: 4, bottom: 44, left: 4 };
const DESKTOP_PAD = { top: 12, right: 16, bottom: 48, left: 52 };

export function DistributionCard({
  title,
  subtitle,
  unit,
  distribution,
  scale = 'linear',
  formatValue = compact,
}: DistributionCardProps) {
  const locale = useLocale();
  const t = STRINGS[locale];
  const localizedUnit = unit === 'tokens' || unit === 'turns' ? t.units[unit] : unit;

  const mobile = useIsMobileViewport();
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
      <Card className="p-4">
        <div className="mb-1 text-sm font-medium text-foreground">{title}</div>
        <div className="grid h-[240px] place-items-center text-xs text-muted-foreground">
          {t.noData}
        </div>
      </Card>
    );
  }

  const { bins, maxCount, innerW, innerH, n, barW, valueToX } = computed;
  const stats = distribution?.stats;

  const guides: { label: string; value: number; color: string }[] = stats
    ? [
        { label: 'p50', value: stats.median, color: '#3b82f6' },
        ...(typeof stats.p75 === 'number'
          ? [{ label: 'p75', value: stats.p75, color: '#22c55e' }]
          : []),
        { label: 'p90', value: stats.p90, color: '#f59e0b' },
        ...(typeof stats.p95 === 'number'
          ? [{ label: 'p95', value: stats.p95, color: '#ef4444' }]
          : []),
      ]
    : [];

  const tickIdxs = [...new Set([0, Math.floor(n / 3), Math.floor((2 * n) / 3), n - 1])];

  const resolve = (fraction: number) => {
    const i = Math.min(n - 1, Math.max(0, Math.floor(fraction * n)));
    const b = bins[i];
    const items: HoverItem[] = [
      {
        color: 'currentColor',
        label: t.range,
        value: `${formatValue(b.x0)}–${formatValue(b.x1)} ${localizedUnit}`,
      },
      { color: 'currentColor', label: t.count, value: localeNumber(b.count, locale) },
    ];
    return { items };
  };

  return (
    <Card className="p-4">
      <div className="mb-0.5 flex items-baseline justify-between gap-2">
        <span className="text-sm font-medium text-foreground">{title}</span>
        {scale === 'log' && (
          <span className="text-xs text-muted-foreground font-medium">{t.logScale}</span>
        )}
      </div>
      {subtitle && <div className="mb-1 text-xs text-muted-foreground">{subtitle}</div>}
      {stats && !mobile && (
        <div className="mb-2 text-xs text-muted-foreground">
          n={localeNumber(stats.count, locale)} · p50 {formatValue(stats.median)}
          {typeof stats.p75 === 'number' && <> · p75 {formatValue(stats.p75)}</>} · p90{' '}
          {formatValue(stats.p90)}
          {typeof stats.p95 === 'number' && <> · p95 {formatValue(stats.p95)}</>} · {t.max}{' '}
          {formatValue(stats.max)} {localizedUnit}
        </div>
      )}
      {stats && mobile && (
        <div className="mb-2 text-xs text-muted-foreground">
          n={localeNumber(stats.count, locale)} · {t.max} {formatValue(stats.max)} {localizedUnit}
          <div className="mt-2 grid grid-cols-2 gap-x-3 gap-y-1 tabular-nums sm:grid-cols-4">
            {guides.map((g) => (
              <span key={g.label} className="flex items-center gap-1.5">
                <span
                  aria-hidden="true"
                  className="w-4 shrink-0 border-t-2 border-dashed"
                  style={{ borderColor: g.color }}
                />
                {g.label} {formatValue(g.value)}
              </span>
            ))}
          </div>
        </div>
      )}
      {/* Reserve the phone plot before hydration without showing the desktop SVG. */}
      <div
        ref={setContainerRef}
        className={`w-full text-muted-foreground max-md:h-[180px] ${mobile ? '' : 'max-md:invisible'}`}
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
                  x={x}
                  y={y}
                  width={Math.max(0, barW - 1)}
                  height={h}
                  className="fill-primary/55"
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
                  strokeDasharray="5 3"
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
                  fontSize={mobile ? 12 : 11}
                  fill="currentColor"
                  opacity={mobile ? 0.85 : 0.7}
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
              fontSize={mobile ? 12 : 11}
              fill="currentColor"
              opacity={mobile ? 0.8 : 0.55}
              textAnchor="middle"
            >
              {localizedUnit}
            </text>

            {!mobile &&
              guides.map((g, i) => (
                <g key={g.label} transform={`translate(${pad.left + i * 110}, ${pad.top})`}>
                  <line
                    x1={0}
                    x2={12}
                    y1={4}
                    y2={4}
                    stroke={g.color}
                    strokeWidth={2}
                    strokeDasharray="5 3"
                  />
                  <text x={16} y={7} fontSize={10} fill="currentColor" opacity={0.85}>
                    {g.label} {formatValue(g.value)}
                  </text>
                </g>
              ))}
          </ChartHover>
        )}
      </div>
    </Card>
  );
}
