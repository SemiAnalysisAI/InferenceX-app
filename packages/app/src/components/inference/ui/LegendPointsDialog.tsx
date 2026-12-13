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
import { rememberChartStateInUrl } from '@/lib/routing/url-state';
import { cn } from '@/lib/shared/utils';
import { track } from '@/lib/analytics/analytics';
import { useLocale } from '@/lib/i18n/use-locale';

import {
  type LegendPointsSortKey,
  type LegendPointsTableRow,
  formatRowValue,
  sortLegendPointsRows,
} from '@/components/inference/utils/legend-points-table';

export interface LegendPointsDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  title: string;
  subtitle: string;
  accentColor: string;
  rows: LegendPointsTableRow[];
  isOverlay: boolean;
  onRowClick?: (row: LegendPointsTableRow) => void;
}

interface Column {
  key: LegendPointsSortKey;
  label: string;
  numeric: boolean;
}

const cellValue = (row: LegendPointsTableRow, col: Column): string => {
  if (col.key === 'conc') return String(row.conc);
  if (col.key === 'parallelism') return row.parallelism;
  if (col.key === 'offload') return row.offload ?? '—';
  return formatRowValue(row[col.key]);
};

export default function LegendPointsDialog({
  open,
  onOpenChange,
  title,
  subtitle,
  accentColor,
  rows,
  isOverlay,
  onRowClick,
}: LegendPointsDialogProps) {
  const locale = useLocale();
  const t =
    locale === 'zh'
      ? {
          concurrency: '并发数',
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
        }
      : {
          concurrency: 'Conc',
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
        };
  const [sort, setSort] = useState<{ key: LegendPointsSortKey; dir: 'asc' | 'desc' } | null>(null);
  const ephemeralUrlState = useEphemeralUrlState();

  const hasOffload = rows.some((r) => r.offload !== null);
  const columns = useMemo(
    (): Column[] => [
      { key: 'conc', label: t.concurrency, numeric: true },
      { key: 'parallelism', label: t.parallelism, numeric: false },
      ...(hasOffload ? [{ key: 'offload', label: t.offload, numeric: false } as Column] : []),
      { key: 'tputPerGpu', label: t.throughput, numeric: true },
      { key: 'p90Intvty', label: t.p90Interactivity, numeric: true },
      { key: 'p90Ttft', label: 'p90 TTFT', numeric: true },
    ],
    [hasOffload, t],
  );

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
          className={cn('px-2 py-1', col.numeric ? 'text-right tabular-nums' : 'text-left')}
        >
          {cellValue(row, col)}
        </span>
      ))}
      {hasLinks && (
        <span role="cell" className="text-muted-foreground sm:px-2 sm:py-1">
          {row.href && (
            <a
              href={row.href}
              aria-label={`${row.isExternal ? t.run : t.trace}: ${t.concurrency} ${row.conc}, ${row.parallelism}, ${t.throughput} ${formatRowValue(row.tputPerGpu)}`}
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
        className="sm:max-w-3xl max-h-[80vh] flex flex-col gap-3 max-sm:max-h-[calc(100dvh-2rem)] max-sm:gap-2 max-sm:p-4"
      >
        <DialogHeader>
          <DialogTitle className="flex items-center gap-2 text-base max-sm:pr-7">
            <span
              className="size-3 shrink-0 rounded-full"
              style={{ backgroundColor: accentColor }}
              aria-hidden="true"
            />
            {title}
          </DialogTitle>
          <DialogDescription className="max-sm:mx-8 max-sm:wrap-anywhere">
            {subtitle}
          </DialogDescription>
        </DialogHeader>

        {sortedRows.length === 0 ? (
          <p className="text-sm text-muted-foreground py-4">{t.empty}</p>
        ) : (
          <div
            role="table"
            aria-label={title}
            className="grid content-start overflow-y-auto overflow-x-auto min-h-0 text-sm sm:text-xs"
            style={{ gridTemplateColumns }}
          >
            <div
              role="row"
              className="col-span-full grid grid-cols-subgrid items-center border-b border-border sticky top-0 z-10 bg-background"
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
                  >
                    <button
                      type="button"
                      onClick={() => toggleSort(col.key)}
                      className={cn(
                        'flex w-full max-sm:min-h-11 max-sm:min-w-11 items-center gap-0.5 px-2 py-1.5 font-medium text-muted-foreground hover:text-foreground whitespace-nowrap focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-foreground',
                        col.numeric && 'justify-end',
                      )}
                    >
                      {col.label}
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
                  'col-span-full grid grid-cols-subgrid items-center whitespace-nowrap max-sm:min-h-11',
                  row.href && 'relative rounded-sm hover:bg-accent focus-within:bg-accent',
                )}
              >
                {renderCells(row)}
              </div>
            ))}
          </div>
        )}

        <p className="text-xs text-muted-foreground sm:text-3xs sm:text-muted-foreground/70 sm:leading-tight">
          {isOverlay ? t.overlayFootnote : t.officialFootnote} {t.units}
        </p>
      </DialogContent>
    </Dialog>
  );
}
