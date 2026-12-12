'use client';

import { useMemo } from 'react';
import { Button } from '@/components/ui/button';
import { DataTable, type DataTableColumn } from '@/components/ui/data-table';
import { getPrecisionLabel, type Precision } from '@/lib/catalog/data-mappings';
import { useIsMobileViewport } from '@/hooks/useMediaQuery';
import { useLocale } from '@/lib/i18n/use-locale';
import { layoutLabel } from './deployment';
import { cost, figures, type reading } from './format';
import { hardwareLabel } from './hardware';
import { runtimeLabel } from './optimizations';
import type { ResultCell, ResultsState } from './results';
import { costTierName, type ResultsChartPoint, type ResultsChartSeries } from './results-chart';
import { STRINGS as CHART_STRINGS } from './VideoResultsChart';
import { numberColumn } from './VideoRowList';

const STRINGS = {
  en: {
    ...CHART_STRINGS.en,
    engine: 'Engine',
    precision: 'Precision',
    seconds: 'Median s per clip · min–max',
    perVideoSecond: '$ per video-second',
    gpuSeconds: 'GPU-seconds per clip',
    wattHours: 'GPU Wh per clip',
    date: 'Run date',
  },
  zh: {
    ...CHART_STRINGS.zh,
    engine: '引擎',
    precision: '精度',
    seconds: '单条视频中位耗时 (s) · 最短–最长',
    perVideoSecond: '每视频秒成本',
    gpuSeconds: '每条视频 GPU 秒数',
    wattHours: '每条视频 GPU 能耗 (Wh)',
    date: '运行日期',
  },
};

/** The columns ahead of the two costs: chip, engine, precision, deployment and seconds per clip. */
const COST_COLUMN = 5;

interface Row {
  series: ResultsChartSeries;
  point: ResultsChartPoint;
}

/** The deployments the chart plots, one row each, fastest first: what ran, the wait and the cost of a clip. */
export default function VideoResultsTable({
  series,
  state,
  history,
  searchable,
  onOpen,
}: {
  series: readonly ResultsChartSeries[];
  state: ResultsState;
  /** Chip config runs over time, which only their run date tells apart. */
  history: boolean;
  searchable?: boolean;
  onOpen: (pointKey: string) => void;
}) {
  const locale = useLocale();
  const phone = useIsMobileViewport();
  const s = STRINGS[locale];
  const rows = useMemo(
    () =>
      series
        .flatMap((item) => item.points.map((point) => ({ series: item, point })))
        .toSorted(
          (a, b) => (a.point.cell.point.p50 ?? Infinity) - (b.point.cell.point.p50 ?? Infinity),
        ),
    [series],
  );
  const columns = useMemo<DataTableColumn<Row>[]>(() => {
    const number = (
      header: string,
      value: (cell: ResultCell) => number | null | undefined,
      format?: typeof reading,
    ): DataTableColumn<Row> => ({
      ...numberColumn(header, ({ point }: Row) => value(point.cell), format),
      importance: 'key',
    });
    const seconds = number(s.seconds, (cell) => cell.point.p50);
    const chip = (row: Row) =>
      [hardwareLabel(row.series.hardwareKey), row.series.overlay ? s.unofficialPill : null]
        .filter(Boolean)
        .join(' · ');
    const engine = ({ series: item }: Row) =>
      runtimeLabel(item.engine, item.optimizations) ?? s.engineNotRecorded;
    return [
      {
        header: s.chip,
        // The pinned cell wraps anywhere, which would split "MI355X".
        cell: (row) => (
          <>
            <span className="whitespace-nowrap">{chip(row)}</span>
            {/* The chart's preview box is not on screen here, so the row says it. */}
            {row.point.cell.point.preview && (
              <span className="block text-xs font-normal whitespace-nowrap text-muted-foreground">
                {s.preview}
              </span>
            )}
          </>
        ),
        sortValue: chip,
        className: 'font-medium',
        importance: 'key',
        pinned: true,
      },
      {
        header: s.engine,
        cell: engine,
        sortValue: engine,
        className: 'whitespace-nowrap',
        importance: 'key',
      },
      {
        header: s.precision,
        cell: (row) => getPrecisionLabel(row.series.precision as Precision),
        sortValue: (row) => row.series.precision,
        importance: 'key',
      },
      {
        header: s.deployment,
        cell: ({ point }) => layoutLabel(point.cell.point, locale),
        sortValue: ({ point }) => point.cell.point.participating ?? '',
        className: 'whitespace-nowrap',
        importance: 'key',
      },
      {
        ...seconds,
        cell: (row, index) => {
          // Twenty clips give a range, not a tail percentile.
          const { deliveryMin, deliveryMax } = row.point.cell;
          return (
            <>
              {seconds.cell(row, index)}
              {deliveryMin !== null && deliveryMax !== null && (
                <span className="block text-xs text-muted-foreground">
                  {figures(deliveryMin)}–{figures(deliveryMax)}
                </span>
              )}
            </>
          );
        },
      },
      number(s.perClip, (cell) => cell.cost[state.costBasis]?.perVideo, cost),
      number(s.perVideoSecond, (cell) => cell.cost[state.costBasis]?.perVideoSecond, cost),
      number(s.gpuSeconds, (cell) => cell.gpuSecondsPerClip),
      number(s.wattHours, (cell) =>
        cell.joulesPerClip === null ? null : cell.joulesPerClip / 3600,
      ),
      {
        header: s.valid,
        align: 'right',
        cell: ({ point: { cell } }) =>
          s.validOf(cell.point.valid, cell.point.scheduled, cell.point.failed),
        sortValue: ({ point }) => point.cell.point.valid ?? '',
        className: 'whitespace-nowrap',
        importance: 'secondary',
      },
      {
        header: s.date,
        cell: ({ point }) => point.cell.metadata.date ?? '—',
        sortValue: ({ point }) => point.cell.metadata.date ?? '',
        className: 'tabular-nums whitespace-nowrap',
        importance: history ? 'key' : 'secondary',
      },
      {
        header: s.viewTelemetry,
        align: 'right',
        cell: ({ point }) => (
          <Button
            type="button"
            variant="outline"
            size="2xs"
            data-testid="video-results-table-telemetry"
            onClick={() => onOpen(point.key)}
          >
            {s.viewTelemetry}
          </Button>
        ),
        className: 'whitespace-nowrap',
        importance: 'key',
      },
    ];
  }, [state.costBasis, history, locale, s, onOpen]);

  return (
    <DataTable
      data={rows}
      columns={columns}
      // The $/GPU/hr basis of both costs, named as the cost tier select names it. On a phone the
      // header sits off screen over an empty band, and the price table under the rows names the tier.
      headerGroups={
        phone
          ? undefined
          : [
              { header: '', colSpan: COST_COLUMN },
              { header: costTierName(state.costTier, locale), colSpan: 2 },
            ]
      }
      searchable={searchable}
      testId="video-results-table"
      analyticsPrefix="video_results_table"
    />
  );
}
