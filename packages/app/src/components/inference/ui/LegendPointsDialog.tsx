'use client';

import { ArrowDown, ArrowUp, ExternalLink } from 'lucide-react';
import { useMemo, useState } from 'react';

import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';
import { useEphemeralUrlState } from '@/hooks/useUrlState';
import { useMediaQuery } from '@/hooks/useMediaQuery';
import { rememberChartStateInUrl } from '@/lib/routing/url-state';
import { cn } from '@/lib/shared/utils';
import { track } from '@/lib/analytics/analytics';
import { getPrecisionLabel, type Precision } from '@/lib/catalog/data-mappings';
import { useLocale } from '@/lib/i18n/use-locale';
import { formatValue } from '@/components/inference/benchmark/benchmark-scale';

import {
  type LegendPointsSortKey,
  type LegendPointsTableRow,
  formatRowValue,
  sortLegendPointsRows,
} from '@/components/inference/utils/legend-points-table';
import styles from './inference-workspace.module.css';

export interface LegendPointsDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  title: string;
  subtitle: string;
  accentColor: string;
  rows: LegendPointsTableRow[];
  /** The workspace supplies the exact axes and units shown on the current graph. */
  axes?: {
    xField: string;
    xLabel: string;
    yMetric: string;
    yLabel: string;
  };
  isOverlay: boolean;
  onRowClick?: (row: LegendPointsTableRow) => void;
}

interface Column {
  key: LegendPointsSortKey;
  label: string;
  numeric: boolean;
  unit?: string;
}

const precisionLabel = (row: LegendPointsTableRow) =>
  getPrecisionLabel(row.precision as Precision) || '—';

const cellValue = (row: LegendPointsTableRow, col: Column): string => {
  if (col.key === 'conc') return String(row.conc);
  if (col.key === 'precision') return precisionLabel(row);
  if (col.key === 'parallelism') return row.parallelism;
  if (col.key === 'offload') return row.offload ?? '—';
  if (col.key === 'testDate') return row.testDate ?? '—';
  if (col.key === 'plotY' && row.plotY !== null && row.plotY >= 1e6) {
    return formatValue(row.plotY, 5);
  }
  return formatRowValue(row[col.key]);
};

export default function LegendPointsDialog({
  open,
  onOpenChange,
  title,
  subtitle,
  accentColor,
  rows,
  axes,
  isOverlay,
  onRowClick,
}: LegendPointsDialogProps) {
  const locale = useLocale();
  const phone = useMediaQuery('(max-width: 639px)');
  const t =
    locale === 'zh'
      ? {
          concurrency: '并发数',
          precision: '精度',
          testDate: '测试日期',
          moreColumns: '横向滚动可查看更多列。',
          details: '数据点详情',
          run: 'GitHub Actions 运行记录（在新标签页中打开）',
          trace: 'Trace 详情',
          parallelism: '并行配置',
          offload: 'offload',
          throughput: '单芯片吞吐量',
          p90Interactivity: 'p90 交互性',
          empty: '当前筛选条件下，该系列没有可见数据点。',
          overlayFootnote: '非官方叠加数据点没有存储的基准测试记录，仅提供指标，不提供详情链接。',
          officialFootnote:
            '点击数据行可查看数据点详情：Agentic 数据点会打开 trace 详情页，固定序列数据点会打开 GitHub Actions 运行记录。',
          units: '交互性单位为 tok/s/user · TTFT 单位为 s · 吞吐量单位为 tok/s/chip。',
          more: '横向滚动可查看延迟和并行配置。',
          open: '点按一行可查看 trace 详情或运行记录。',
        }
      : {
          concurrency: 'Conc',
          precision: 'Precision',
          testDate: 'Test date',
          moreColumns: 'Scroll sideways for more columns.',
          details: 'Point details',
          run: 'GitHub Actions run (opens in a new tab)',
          trace: 'Trace details',
          parallelism: 'Parallelism',
          offload: 'Offload',
          throughput: 'Tput/Chip',
          p90Interactivity: 'p90 Interactivity',
          empty: 'No visible points for this series under the current filters.',
          overlayFootnote:
            'Unofficial overlay points have no stored benchmark records — metrics only, no detail links.',
          officialFootnote:
            'Click a row for the point detail — agentic points open the trace detail page, fixed-seq points open the GitHub Actions run.',
          units: 'Interactivity in tok/s/user · TTFT in s · throughput in tok/s/chip.',
          more: 'Scroll sideways for latency and parallelism.',
          open: 'Tap a row to open its trace or run.',
        };
  const [sort, setSort] = useState<{ key: LegendPointsSortKey; dir: 'asc' | 'desc' } | null>(null);
  const ephemeralUrlState = useEphemeralUrlState();

  const hasOffload = rows.some((r) => r.offload !== null);
  const mixedPrecision = rows.some((r) => r.precision !== rows[0].precision);
  const singleDate =
    axes && rows.every((r) => r.testDate === rows[0].testDate) ? rows[0]?.testDate : null;
  const dateColumn = Boolean(axes && !singleDate && rows.some((r) => r.testDate));
  const columns = useMemo((): Column[] => {
    const conc: Column = { key: 'conc', label: t.concurrency, numeric: true };
    const precision: Column[] = mixedPrecision
      ? [{ key: 'precision', label: t.precision, numeric: false }]
      : [];
    const hardware: Column[] = [{ key: 'parallelism', label: t.parallelism, numeric: false }];
    if (hasOffload) hardware.push({ key: 'offload', label: t.offload, numeric: false });
    const throughput: Column = {
      key: 'tputPerGpu',
      label: t.throughput,
      numeric: true,
      unit: 'tok/s/chip',
    };
    const speed: Column = {
      key: 'p90Intvty',
      label: t.p90Interactivity,
      numeric: true,
      unit: 'tok/s/user',
    };
    const ttft: Column = { key: 'p90Ttft', label: 'p90 TTFT', numeric: true, unit: 's' };
    if (axes) {
      const metrics: Column[] = [
        { key: 'plotX', label: axes.xLabel, numeric: true },
        { key: 'plotY', label: axes.yLabel, numeric: true },
        ...precision,
      ];
      if (axes.yMetric !== 'y_tpPerGpu') metrics.push(throughput);
      if (axes.xField !== 'p90_intvty') metrics.push(speed);
      if (axes.xField !== 'p90_ttft') metrics.push(ttft);
      if (dateColumn) metrics.push({ key: 'testDate', label: t.testDate, numeric: false });
      return [conc, ...metrics, ...hardware];
    }
    return phone
      ? [conc, speed, throughput, ...precision, ttft, ...hardware]
      : [conc, ...precision, ...hardware, throughput, speed, ttft];
  }, [axes, dateColumn, hasOffload, mixedPrecision, phone, t]);

  const sortedRows = useMemo(
    () => (sort ? sortLegendPointsRows(rows, sort.key, sort.dir) : rows),
    [rows, sort],
  );

  const toggleSort = (key: LegendPointsSortKey) => {
    track('inference_legend_points_table_sorted', { key });
    setSort((prev) =>
      prev?.key === key ? (prev.dir === 'asc' ? { key, dir: 'desc' } : null) : { key, dir: 'asc' },
    );
  };

  const hasLinks = rows.some((row) => row.href);
  const gridTemplateColumns = `${columns.map(() => 'auto').join(' ')}${hasLinks ? ' min-content' : ''}`;

  const renderCells = (row: LegendPointsTableRow) => (
    <>
      {columns.map((col) => (
        <span
          role="cell"
          key={col.key}
          data-column={col.key}
          title={col.key === 'plotY' && row.plotY !== null ? formatRowValue(row.plotY) : undefined}
          className={cn(
            'px-2 py-1 max-sm:px-1.5',
            col.numeric ? 'text-right tabular-nums' : 'text-left',
            col.key === 'plotY' && 'font-medium',
            col.key === 'conc' &&
              'max-sm:sticky max-sm:left-0 max-sm:self-stretch max-sm:flex max-sm:items-center max-sm:justify-end max-sm:bg-muted max-sm:font-medium',
          )}
        >
          {cellValue(row, col)}
        </span>
      ))}
      {hasLinks && (
        <span role="cell" className="text-muted-foreground sm:px-2 sm:py-1">
          {row.href && (
            <a
              href={row.href}
              aria-label={`${row.isExternal ? t.run : t.trace}: ${t.concurrency} ${row.conc}, ${t.precision} ${precisionLabel(row)}, ${row.parallelism}, ${t.throughput} ${formatRowValue(row.tputPerGpu)}`}
              {...(row.isExternal ? { target: '_blank', rel: 'noopener noreferrer' } : {})}
              onClick={() => {
                if (!row.isExternal && !ephemeralUrlState) rememberChartStateInUrl();
                onRowClick?.(row);
              }}
              className="block scroll-mt-10 max-sm:flex max-sm:min-h-11 max-sm:min-w-11 max-sm:scroll-mt-12 max-sm:items-center max-sm:justify-center after:absolute after:inset-0 focus-visible:outline-none focus-visible:after:outline-2 focus-visible:after:-outline-offset-2 focus-visible:after:outline-foreground"
            >
              {row.isExternal ? (
                <ExternalLink size={12} aria-hidden="true" />
              ) : (
                <span aria-hidden="true">&rarr;</span>
              )}
            </a>
          )}
        </span>
      )}
    </>
  );

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent
        data-testid="legend-points-dialog"
        className={cn(
          'sm:max-w-4xl max-h-[80vh] flex flex-col gap-3 max-sm:max-h-[calc(100dvh-2rem)] max-sm:gap-2 max-sm:p-3 max-sm:[&>button]:right-1 max-sm:[&>button]:top-1 max-sm:[&>button]:size-11',
          axes && styles.pointsDialog,
        )}
      >
        <DialogHeader className="pr-9 text-left wrap-anywhere sm:pr-6">
          <DialogTitle className="flex items-center gap-2 text-base">
            <span
              className="size-3 shrink-0 rounded-full"
              style={{ backgroundColor: accentColor }}
              aria-hidden="true"
            />
            {title}
          </DialogTitle>
          <DialogDescription className="max-sm:pl-5">
            {subtitle}
            {singleDate && (
              <span className="block tabular-nums">
                {t.testDate} · {singleDate}
              </span>
            )}
          </DialogDescription>
        </DialogHeader>

        {sortedRows.length === 0 ? (
          <p className="text-sm text-muted-foreground py-4">{t.empty}</p>
        ) : (
          <div
            role="table"
            aria-label={title}
            className={cn(
              'grid content-start overflow-auto min-h-0 text-sm',
              axes && 'scroll-pt-16 max-sm:scroll-pl-12',
            )}
            style={{ gridTemplateColumns }}
          >
            <div
              role="row"
              className="col-span-full grid grid-cols-subgrid items-end border-b border-border sticky top-0 z-10 bg-background max-sm:text-xs"
            >
              {columns.map((col) => {
                const active = sort?.key === col.key;
                return (
                  <div
                    role="columnheader"
                    aria-sort={
                      active ? (sort!.dir === 'asc' ? 'ascending' : 'descending') : undefined
                    }
                    key={col.key}
                    data-metric={col.key}
                    className={
                      col.key === 'conc'
                        ? 'max-sm:sticky max-sm:left-0 max-sm:flex max-sm:items-end max-sm:self-stretch max-sm:bg-muted'
                        : undefined
                    }
                  >
                    <button
                      type="button"
                      onClick={() => toggleSort(col.key)}
                      className={cn(
                        'flex w-full max-sm:min-h-11 max-sm:min-w-11 items-center gap-0.5 px-2 max-sm:px-1.5 py-1.5 font-medium text-muted-foreground hover:text-foreground whitespace-nowrap focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-foreground',
                        col.numeric && 'justify-end',
                      )}
                    >
                      <span
                        className={cn(
                          col.numeric && 'text-right',
                          (col.key === 'plotX' || col.key === 'plotY') &&
                            'min-w-0 whitespace-normal wrap-anywhere text-balance sm:w-36 sm:shrink-0',
                        )}
                      >
                        {col.label}
                        {(phone || axes) && col.unit && (
                          <span className="block font-normal"> {col.unit}</span>
                        )}
                      </span>
                      {active &&
                        (sort!.dir === 'asc' ? <ArrowUp size={11} /> : <ArrowDown size={11} />)}
                    </button>
                  </div>
                );
              })}
              {hasLinks && (
                <span role="columnheader" className="px-2">
                  <span className="sr-only">{t.details}</span>
                </span>
              )}
            </div>
            {sortedRows.map((row) => (
              <div
                role="row"
                data-testid="legend-points-row"
                key={row.key}
                className={cn(
                  'col-span-full grid min-h-10 grid-cols-subgrid items-center whitespace-nowrap border-b border-border/60 max-sm:min-h-11',
                  row.href && 'relative rounded-sm hover:bg-accent focus-within:bg-accent',
                )}
              >
                {renderCells(row)}
              </div>
            ))}
          </div>
        )}

        <p className="text-xs leading-relaxed text-muted-foreground sm:text-sm">
          {axes ? phone && t.moreColumns : phone ? t.more : t.units}{' '}
          {isOverlay ? t.overlayFootnote : hasLinks && (phone ? t.open : t.officialFootnote)}
        </p>
      </DialogContent>
    </Dialog>
  );
}
