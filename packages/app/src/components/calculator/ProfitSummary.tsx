import { useId } from 'react';

import type { HardwareConfig } from '@/components/inference/types';
import { Skeleton } from '@/components/ui/skeleton';
import { Stat } from '@/components/ui/stat';
import { shownPreviews } from '@/lib/benchmarks/official-preview';
import { getHardwareConfig } from '@/lib/catalog/constants';
import { getModelLabel, Scenario, type Model } from '@/lib/catalog/data-mappings';
import type { Locale } from '@/lib/i18n/i18n';
import { cn } from '@/lib/shared/utils';

import { formatProfitUsd, type ProfitBasis, type ProfitEstimatorRow } from './profit-estimator';
import styles from './profit-estimator.module.css';
import { buildProfitSegments, operatorMarginLabel, stackTopValue } from './ProfitEstimatorChart';
import { PART_INK, PART_OPACITY, ProfitSwatch } from './ProfitPartsKey';

const STRINGS = {
  en: {
    profit: 'Highest estimated profit',
    loss: 'Smallest estimated loss',
    even: 'Break-even',
    target: 'target',
    margin: 'Profit margin',
    unit: { 'chip-hour': 'per GPU-hour', 'gw-year': 'per GW-year' },
    utilization: (value: number) => `${value}% utilization`,
    preview: 'Preview',
    nonstandard: 'Non-standard preview',
    shortfall: 'Hatching marks costs above revenue.',
    revenue: 'Revenue',
    noRevenue: 'No revenue',
    unavailable: 'Estimate unavailable',
    tco: 'Compute',
    labCut: 'License fee',
  },
  zh: {
    profit: '最高预计利润',
    loss: '最低预计亏损',
    even: '盈亏平衡',
    target: '目标',
    margin: '利润率',
    unit: { 'chip-hour': '每 GPU 小时', 'gw-year': '每吉瓦年' },
    utilization: (value: number) => `利用率 ${value}%`,
    preview: '预览',
    nonstandard: '非标准预览',
    shortfall: '斜线表示成本超过收入的部分。',
    revenue: '收入',
    noRevenue: '无收入',
    unavailable: '估算不可用',
    tco: '算力支出',
    labCut: '模型许可费',
  },
} as const;

function validAmounts(row: ProfitEstimatorRow) {
  return (
    Number.isFinite(row.profit) &&
    Number.isFinite(stackTopValue(row)) &&
    row.revenue >= 0 &&
    row.tco >= 0 &&
    row.labCut >= 0
  );
}

// History groups and power pairs preserve adjacency, so the first bar need not lead.
export function leadingProfitRow(rows: readonly ProfitEstimatorRow[]) {
  let best: ProfitEstimatorRow | undefined;
  for (const row of rows) {
    if (row.date || !validAmounts(row)) continue;
    if (!best || row.profit > best.profit) best = row;
  }
  return best;
}

interface SummaryProps {
  row: ProfitEstimatorRow;
  basis: ProfitBasis;
  hardwareConfig: HardwareConfig;
  precision?: string;
  model: Model;
  percentile: string;
  target: number;
  utilization: number;
  locale: Locale;
  runDate?: string;
}

// Each score spans one hundredth of the plotted stack. These are only
// surface marks: boundaries between amounts are always drawn at full precision.
const SCORES = Array.from({ length: 99 }, (_, i) => `M${i + 1} 0v96`).join('');

export function ProfitSummarySkeleton() {
  return (
    <div aria-hidden="true" className={styles.summary}>
      <div className="min-w-0">
        <Skeleton className="h-5 w-44 max-w-full" />
        <Skeleton className={cn(styles.amount, 'mt-1 h-[1em] w-5/6')} />
        <Skeleton className="mt-2 h-5 w-3/4" />
        <Skeleton className="mt-0.5 h-5 w-11/12" />
      </div>
      <div className="min-w-0">
        <dl className={styles.revenue}>
          <Stat
            label={<Skeleton className="h-5 w-20" />}
            value={<Skeleton className="h-[1em] w-16" />}
          />
        </dl>
        <Skeleton className={styles.strip} />
        <dl className={styles.costs}>
          {['tco', 'labCut', 'margin'].map((part) => (
            <Stat
              key={part}
              label={<Skeleton className="h-4 w-16" />}
              value={<Skeleton className="h-6 w-12" />}
            />
          ))}
        </dl>
      </div>
    </div>
  );
}

/**
 * Match the chart's stack from the zero line out. If expenses exceed
 * revenue the hatch covers the shortfall within those same expenses.
 */
function RevenueStrip({ row }: Pick<SummaryProps, 'row'>) {
  const id = useId();
  const total = stackTopValue(row);
  const position = (value: number) => `${total > 0 ? Math.min(100, (value / total) * 100) : 0}%`;
  const segments = buildProfitSegments([row]).filter(({ y0, y1 }) => total > 0 && y1 > y0);
  const loss = row.profit < 0;
  const boundary = position(loss ? row.revenue : row.tco + row.labCut);

  return (
    <svg aria-hidden="true" data-testid="profit-strip" className={styles.strip}>
      <defs>
        <linearGradient id={`${id}-finish`} x2="0" y2="1">
          <stop stopColor="white" stopOpacity=".46" />
          <stop offset=".08" stopColor="white" stopOpacity=".24" />
          <stop offset=".42" stopColor="white" stopOpacity="0" />
          <stop offset=".95" stopColor="#121418" stopOpacity=".2" />
          <stop offset="1" stopColor="#121418" stopOpacity=".36" />
        </linearGradient>
        {row.profit > 0 && (
          <linearGradient id={`${id}-copper`} x2="1" y2=".18">
            <stop stopColor="var(--ix-signal)" stopOpacity=".58" />
            <stop offset=".24" stopColor="var(--ix-signal)" stopOpacity=".97" />
            <stop offset=".32" stopColor="#ff914b" stopOpacity=".88" />
            <stop offset=".42" stopColor="var(--ix-signal)" stopOpacity=".95" />
            <stop offset=".83" stopColor="var(--ix-signal)" stopOpacity=".38" />
            <stop offset="1" stopColor="var(--ix-signal)" stopOpacity=".71" />
          </linearGradient>
        )}
        {loss && (
          <pattern
            id={`${id}-loss`}
            patternUnits="userSpaceOnUse"
            width="6"
            height="6"
            patternTransform="rotate(45)"
          >
            <rect width="6" height="6" fill="white" fillOpacity=".75" />
            <path d="M1 0v6" stroke={PART_INK.loss} strokeWidth="2" />
          </pattern>
        )}
      </defs>
      {segments.length === 0 && <rect width="100%" height="100%" fill="var(--muted)" />}
      {segments.map(({ kind, y0, y1 }) => {
        const x = position(kind === 'loss' ? row.revenue : y0);
        const width = position(y1 - y0);
        return (
          <g key={kind}>
            <rect
              data-estimate-part={kind}
              x={x}
              width={width}
              height="100%"
              fill={kind === 'loss' ? `url(#${id}-loss)` : PART_INK[kind]}
              fillOpacity={PART_OPACITY[kind]}
            />
            {kind === 'profit' && (
              <rect x={x} width={width} height="100%" fill={`url(#${id}-copper)`} />
            )}
          </g>
        );
      })}
      {total > 0 && (
        <>
          <rect width="100%" height="100%" fill={`url(#${id}-finish)`} />
          <svg viewBox="0 0 100 100" width="100%" height="100%" preserveAspectRatio="none">
            <path d={SCORES} stroke="white" strokeOpacity=".82" vectorEffect="non-scaling-stroke" />
          </svg>
          {row.tco > 0 && row.labCut > 0 && (
            <line
              x1={position(row.tco)}
              x2={position(row.tco)}
              y2="96%"
              stroke="white"
              strokeWidth="2"
            />
          )}
          {row.profit !== 0 && (
            <line
              data-testid="profit-boundary"
              x1={boundary}
              x2={boundary}
              y2="96%"
              stroke={loss ? PART_INK.loss : 'white'}
              strokeWidth="2"
            />
          )}
        </>
      )}
    </svg>
  );
}

export function ProfitSummary({
  row,
  basis,
  hardwareConfig,
  precision,
  model,
  percentile,
  target,
  utilization,
  runDate,
  locale,
}: SummaryProps) {
  const t = STRINGS[locale];
  if (!validAmounts(row)) return <p role="status">{t.unavailable}</p>;
  const amount = formatProfitUsd(row.profit, basis);
  const config = hardwareConfig[row.hwKey] ?? getHardwareConfig(row.hwKey, model);
  const detail = [
    config.suffix?.replace(/^\((?<engine>.*)\)$/u, '$<engine>'),
    (row.precision ?? precision)?.toUpperCase(),
    row.powerLabel,
    runDate,
  ]
    .filter(Boolean)
    .join(' · ');
  const [preview] = shownPreviews(
    [row],
    model,
    Scenario.AgenticTraces,
    precision ? [precision] : [],
  );
  const margin = operatorMarginLabel(row);
  const loss = row.profit < 0;
  const resultInk = loss ? PART_INK.loss : row.profit > 0 ? PART_INK.profit : undefined;
  return (
    <div data-testid="profit-summary" className={cn(styles.summary, 'min-w-0 tabular-nums')}>
      <div className="min-w-0">
        <p className="text-sm font-medium">{loss ? t.loss : row.profit > 0 ? t.profit : t.even}</p>
        <div className="mt-1 flex min-w-0 flex-wrap items-baseline gap-x-2">
          <span
            data-testid="profit-amount"
            className={cn(styles.amount, amount.length > 7 && styles.longAmount)}
            style={{ color: resultInk }}
          >
            {amount}
          </span>
          <span className="text-sm font-medium whitespace-nowrap text-muted-foreground">
            {t.unit[basis]}
          </span>
        </div>
        <p className="mt-2 flex flex-wrap items-baseline gap-x-2 [overflow-wrap:anywhere]">
          <span className="text-base font-semibold text-balance">
            {config.label}{' '}
            {preview && (
              <span
                className="inline-block text-xs font-medium text-muted-foreground"
                role="note"
                title={preview.strings[locale].description}
              >
                ({preview.id === 'sn50-official-non-standard-preview' ? t.nonstandard : t.preview})
              </span>
            )}
          </span>{' '}
          {detail && <span className="text-sm">{detail}</span>}
        </p>
        <p className="mt-0.5 text-sm text-muted-foreground">
          {getModelLabel(model)} · {percentile} {t.target} {target} tok/s/user
        </p>
      </div>
      <div className="min-w-0" data-testid="profit-breakdown">
        <dl className={styles.revenue}>
          <Stat
            label={
              <span>
                {t.revenue}{' '}
                <span className="text-muted-foreground">· {t.utilization(utilization)}</span>
              </span>
            }
            value={formatProfitUsd(row.revenue, basis)}
            valueClassName="whitespace-normal [overflow-wrap:anywhere]"
          />
        </dl>
        <RevenueStrip row={row} />
        <dl className={styles.costs}>
          {(['tco', 'labCut'] as const).map((key) => (
            <Stat
              key={key}
              label={
                <span className="flex items-center gap-1.5">
                  {row[key] > 0 && <ProfitSwatch part={key} />}
                  {t[key]}
                </span>
              }
              value={formatProfitUsd(row[key], basis)}
              valueClassName="whitespace-normal [overflow-wrap:anywhere]"
              size="sm"
            />
          ))}
          <Stat
            label={
              <span className="flex items-center gap-1.5">
                {row.profit !== 0 && <ProfitSwatch part={loss ? 'loss' : 'profit'} />}
                {row.revenue === 0 ? t.noRevenue : t.margin}
              </span>
            }
            value={
              margin ? (
                <span data-testid="profit-margin" style={{ color: resultInk }}>
                  {margin}
                </span>
              ) : (
                '—'
              )
            }
            valueClassName="whitespace-normal [overflow-wrap:anywhere]"
            size="sm"
          />
        </dl>
        {loss && <p className="mt-1 text-xs text-muted-foreground">{t.shortfall}</p>}
      </div>
    </div>
  );
}
