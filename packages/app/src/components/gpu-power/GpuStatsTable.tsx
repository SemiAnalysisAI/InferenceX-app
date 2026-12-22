'use client';

import React, { useMemo, useState } from 'react';
import type { GpuMetricStatRow } from '@semianalysisai/inferencex-db/queries/gpu-metrics';

import { track } from '@/lib/analytics/analytics';
import { useLocale } from '@/lib/i18n/use-locale';
import { storedGpuStatsForMetric } from './stored-gpu-stats';

import {
  type GpuMetricKey,
  type GpuMetricRow,
  type GpuStats,
  computeGpuStats,
  ALL_METRIC_OPTIONS,
} from './types';

interface GpuStatsTableProps {
  data: GpuMetricRow[];
  metricKey: GpuMetricKey;
  storedStats?: readonly GpuMetricStatRow[];
  /** What span the statistics cover; defaults to the full-record note. */
  scope?: string;
}

type SortCol = keyof GpuStats;

const fmtStat = (v: number) => (v >= 1000 ? v.toFixed(0) : v.toFixed(1));

const GpuStatsTable = React.memo(({ data, metricKey, storedStats, scope }: GpuStatsTableProps) => {
  const locale = useLocale();
  const [sortCol, setSortCol] = useState<SortCol>('gpuIndex');
  const [sortAsc, setSortAsc] = useState(true);

  const stats = useMemo(
    () =>
      storedStats === undefined
        ? computeGpuStats(data, metricKey)
        : storedGpuStatsForMetric(storedStats, metricKey),
    [data, metricKey, storedStats],
  );
  const metricConfig = ALL_METRIC_OPTIONS.find((m) => m.key === metricKey)!;

  const sorted = useMemo(
    () =>
      [...stats].toSorted((a, b) => {
        const av = a[sortCol];
        const bv = b[sortCol];
        return sortAsc ? (av as number) - (bv as number) : (bv as number) - (av as number);
      }),
    [stats, sortCol, sortAsc],
  );

  const handleSort = (col: SortCol) => {
    const newAsc = sortCol === col ? !sortAsc : true;
    track('gpu_power_table_sorted', { sort_key: col, sort_dir: newAsc ? 'asc' : 'desc' });
    if (sortCol === col) {
      setSortAsc((prev) => !prev);
    } else {
      setSortCol(col);
      setSortAsc(true);
    }
  };

  if (stats.length === 0) return null;

  const cols: { key: SortCol; label: string }[] = [
    { key: 'gpuIndex', label: locale === 'zh' ? '芯片' : 'Chip' },
    { key: 'count', label: locale === 'zh' ? '样本数' : 'Samples' },
    { key: 'min', label: locale === 'zh' ? '最小值' : 'Min' },
    { key: 'max', label: locale === 'zh' ? '最大值' : 'Max' },
    { key: 'mean', label: locale === 'zh' ? '平均值' : 'Mean' },
    { key: 'median', label: locale === 'zh' ? '中位数' : 'Median' },
    { key: 'p95', label: 'P95' },
    { key: 'p99', label: 'P99' },
    { key: 'stddev', label: locale === 'zh' ? '标准差' : 'StdDev' },
  ];

  return (
    <div>
      <p className="mb-2 text-xs text-muted-foreground" data-testid="gpu-stats-scope">
        {scope ??
          (locale === 'zh'
            ? '全记录统计，包含服务启动与 warmup；不随图表所选时间窗口变化。'
            : 'Full-record statistics include startup and warmup; the selected chart window does not change this table.')}
      </p>
      <div className="overflow-x-auto">
        <table className="w-full text-xs tabular-nums">
          <thead>
            <tr className="border-b border-border/30">
              {cols.map((c) => (
                <th
                  key={c.key}
                  className={`px-2 py-1.5 font-medium whitespace-nowrap text-muted-foreground ${c.key === 'gpuIndex' ? 'text-left' : 'text-right'}`}
                  aria-sort={sortCol === c.key ? (sortAsc ? 'ascending' : 'descending') : 'none'}
                >
                  <button
                    type="button"
                    className="cursor-pointer select-none hover:text-foreground"
                    onClick={() => handleSort(c.key)}
                  >
                    {c.label}
                    {c.key !== 'gpuIndex' && c.key !== 'count' ? ` (${metricConfig.unit})` : ''}
                    {sortCol === c.key && (sortAsc ? ' \u2191' : ' \u2193')}
                  </button>
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {sorted.map((s) => (
              <tr key={s.gpuIndex} className="border-b border-border/30 hover:bg-muted/40">
                <td className="px-2 py-1 font-medium">{s.gpuIndex}</td>
                <td className="px-2 py-1 text-right">
                  {locale === 'zh' ? s.count.toLocaleString('zh-CN') : s.count.toLocaleString()}
                </td>
                <td className="px-2 py-1 text-right">{fmtStat(s.min)}</td>
                <td className="px-2 py-1 text-right">{fmtStat(s.max)}</td>
                <td className="px-2 py-1 text-right">{fmtStat(s.mean)}</td>
                <td className="px-2 py-1 text-right">{fmtStat(s.median)}</td>
                <td className="px-2 py-1 text-right">{fmtStat(s.p95)}</td>
                <td className="px-2 py-1 text-right">{fmtStat(s.p99)}</td>
                <td className="px-2 py-1 text-right">{fmtStat(s.stddev)}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
});

GpuStatsTable.displayName = 'GpuStatsTable';

export default GpuStatsTable;
