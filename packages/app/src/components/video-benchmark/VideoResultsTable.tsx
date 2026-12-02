'use client';

import { useMemo } from 'react';
import { Button } from '@/components/ui/button';
import { DataTable, type DataTableColumn } from '@/components/ui/data-table';
import { getPrecisionLabel, type Precision } from '@/lib/catalog/data-mappings';
import { useLocale } from '@/lib/i18n/use-locale';
import { layoutLabel } from './deployment';
import { reading } from './format';
import { hardwareLabel } from './hardware';
import { runtimeLabel } from './optimizations';
import type { ResultsState } from './results';
import {
  RESULTS_X_METRICS,
  RESULTS_Y_METRIC_KEYS,
  RESULTS_Y_METRICS,
  resultsMetricLabel,
  type ResultsChartMetric,
  type ResultsChartPoint,
  type ResultsChartSeries,
} from './results-chart';
import { STRINGS as CHART_STRINGS } from './VideoResultsChart';

const STRINGS = {
  en: {
    ...CHART_STRINGS.en,
    chip: 'Chip',
    engine: 'Engine',
    precision: 'Precision',
    date: 'Run date',
  },
  zh: { ...CHART_STRINGS.zh, chip: '芯片', engine: '引擎', precision: '精度', date: '运行日期' },
};

interface Row {
  series: ResultsChartSeries;
  point: ResultsChartPoint;
}

/** The deployments the chart plots, one row each, with the chart's values and wording. */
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
  const s = STRINGS[locale];
  const rows = useMemo(
    () => series.flatMap((item) => item.points.map((point) => ({ series: item, point }))),
    [series],
  );
  const columns = useMemo<DataTableColumn<Row>[]>(() => {
    const selection = { basis: state.costBasis, tier: state.costTier };
    const metric = (
      m: ResultsChartMetric,
      importance: 'key' | 'secondary',
    ): DataTableColumn<Row> => ({
      header: resultsMetricLabel(m, locale, null, state.costTier),
      align: 'right',
      cell: ({ point }) => reading(m.value(point.cell, selection)) ?? '—',
      sortValue: ({ point }) => m.value(point.cell, selection) ?? '',
      importance,
    });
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
        cell: (row) => <span className="whitespace-nowrap">{chip(row)}</span>,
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
        header: s.concurrency,
        align: 'right',
        cell: ({ point }) => point.cell.point.concurrency ?? '—',
        sortValue: ({ point }) => point.cell.point.concurrency ?? '',
        importance: 'secondary',
      },
      {
        header: s.valid,
        align: 'right',
        cell: ({ point: { cell } }) =>
          s.validOf(cell.point.valid, cell.point.scheduled, cell.point.failed),
        sortValue: ({ point }) => point.cell.point.valid ?? '',
        className: 'whitespace-nowrap',
        importance: 'secondary',
      },
      metric(RESULTS_Y_METRICS[state.yMetric], 'key'),
      metric(RESULTS_X_METRICS.p50, 'key'),
      ...RESULTS_Y_METRIC_KEYS.filter((key) => key !== state.yMetric).map((key) =>
        metric(RESULTS_Y_METRICS[key], 'secondary'),
      ),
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
  }, [state.costBasis, state.costTier, state.yMetric, history, locale, s, onOpen]);

  return (
    <DataTable
      data={rows}
      columns={columns}
      searchable={searchable}
      testId="video-results-table"
      analyticsPrefix="video_results_table"
    />
  );
}
