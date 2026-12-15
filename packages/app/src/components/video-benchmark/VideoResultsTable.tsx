'use client';

import { useMemo, useRef } from 'react';
import { Button } from '@/components/ui/button';
import { DataTable, type DataTableColumn } from '@/components/ui/data-table';
import { track } from '@/lib/analytics/analytics';
import { getPrecisionLabel, type Precision } from '@/lib/catalog/data-mappings';
import { useLocale } from '@/lib/i18n/use-locale';
import { mayHaveClips } from './clip-stage';
import { layoutLabel } from './deployment';
import { cost, figures, type reading } from './format';
import { hardwareLabel } from './hardware';
import { runtimeLabel } from './optimizations';
import type { ResultCell, ResultsState } from './results';
import { costTierName, type ResultsChartPoint, type ResultsChartSeries } from './results-chart';
import styles from './results.module.css';
import { useScrollFade } from './use-scroll-fade';
import { STRINGS as CHART_STRINGS, type ClipLink } from './VideoResultsChart';
import { numberColumn } from './VideoRowList';

const STRINGS = {
  en: {
    ...CHART_STRINGS.en,
    count: 'GPU × count',
    compare: 'Compare',
    costBasis: {
      participating: 'Modelled cost for participating GPUs',
      allocated: 'Modelled cost for allocated GPUs',
    },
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
    count: 'GPU × 数量',
    compare: '对比视频',
    costBasis: {
      participating: '按参与计算的 GPU 估算成本',
      allocated: '按分配的 GPU 估算成本',
    },
    engine: '引擎',
    precision: '精度',
    seconds: '单条视频中位耗时 (s) · 最短–最长',
    perVideoSecond: '每视频秒成本',
    gpuSeconds: '每条视频 GPU 秒数',
    wattHours: '每条视频 GPU 能耗 (Wh)',
    date: '运行日期',
  },
};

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
  clipLink,
}: {
  series: readonly ResultsChartSeries[];
  state: ResultsState;
  /** Chip config runs over time, which only their run date tells apart. */
  history: boolean;
  searchable?: boolean;
  onOpen: (pointKey: string) => void;
  clipLink?: Pick<ClipLink, 'onSelect' | 'onReveal'>;
}) {
  const locale = useLocale();
  const s = STRINGS[locale];
  const wrapper = useRef<HTMLDivElement>(null);
  const rows = useMemo(
    () =>
      series
        .flatMap((item) => item.points.map((point) => ({ series: item, point })))
        .toSorted(
          (a, b) => (a.point.cell.point.p50 ?? Infinity) - (b.point.cell.point.p50 ?? Infinity),
        ),
    [series],
  );
  useScrollFade(wrapper, '.overflow-x-auto', rows.length);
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
    const precision = (row: Row) => getPrecisionLabel(row.series.precision as Precision);
    const layout = ({ point }: Row) => layoutLabel(point.cell.point, locale);
    return [
      {
        header: s.chip,
        headerContent: s.count,
        cell: (row) => {
          const { point, metadata } = row.point.cell;
          const { hardwareKey, overlay, lossy } = row.series;
          const label = (
            <span className="text-left whitespace-normal [overflow-wrap:normal]">
              {hardwareLabel(hardwareKey)} ×{point.participating ?? '—'}
              {overlay && (
                <span className="block text-xs text-muted-foreground"> {s.unofficialPill}</span>
              )}
              {point.preview && (
                <span className="block text-xs text-muted-foreground">{s.preview}</span>
              )}
            </span>
          );
          if (!clipLink || !mayHaveClips(point)) return label;
          return (
            <Button
              type="button"
              variant="ghost"
              className="-mx-1 h-auto min-h-11 flex-col items-start gap-0 px-1 py-1 md:h-auto"
              data-testid="video-results-table-compare"
              aria-label={[
                s.compare,
                chip(row),
                layout(row),
                engine(row),
                precision(row),
                point.preview && s.preview,
                history && metadata.date,
              ]
                .filter(Boolean)
                .join(' · ')}
              onClick={() => {
                track('video_results_compare_revealed', { gpu: hardwareKey });
                track('video_results_clip_selected', {
                  source: 'table',
                  gpu: hardwareKey,
                  overlay,
                  lossy,
                  engine: row.series.engine,
                });
                clipLink.onSelect(row.point.key);
                clipLink.onReveal();
              }}
            >
              {label}
              <span className="text-xs text-brand-fill underline underline-offset-2">
                {s.compare}
              </span>
            </Button>
          );
        },
        sortValue: chip,
        className: 'font-medium max-sm:px-1.5 max-sm:[&>div]:w-24',
        importance: 'key',
        pinned: true,
      },
      {
        ...seconds,
        className: 'whitespace-nowrap max-sm:px-1.5',
        headerContent: (
          <span title={s.seconds}>
            {s.median} (s)
            <span className="block text-xs font-normal">{s.minToMax}</span>
          </span>
        ),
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
      {
        ...number(s.perClip, (cell) => cell.cost[state.costBasis]?.perVideo, cost),
        className: 'max-sm:px-1.5',
      },
      number(s.perVideoSecond, (cell) => cell.cost[state.costBasis]?.perVideoSecond, cost),
      {
        header: s.engine,
        cell: engine,
        sortValue: engine,
        className: 'whitespace-nowrap',
        importance: 'key',
      },
      {
        header: s.precision,
        cell: precision,
        sortValue: (row) => row.series.precision,
        importance: 'key',
      },
      {
        header: s.deployment,
        cell: layout,
        sortValue: ({ point }) => point.cell.point.participating ?? '',
        className: 'whitespace-nowrap',
        importance: 'key',
      },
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
  }, [state.costBasis, history, locale, s, onOpen, clipLink]);

  return (
    <div ref={wrapper}>
      <p data-testid="video-results-table-basis" className="text-xs text-muted-foreground">
        {s.costBasis[state.costBasis]} · {costTierName(state.costTier, locale)}
      </p>
      <DataTable
        data={rows}
        columns={columns}
        scrollClassName={styles.deploymentTable}
        searchable={searchable}
        testId="video-results-table"
        analyticsPrefix="video_results_table"
      />
    </div>
  );
}
