'use client';

import { BarChart3, Table2 } from 'lucide-react';
import dynamic from 'next/dynamic';
import { type ReactNode, useState } from 'react';

import { Card } from '@/components/ui/card';
import { ChartButtons } from '@/components/ui/chart-buttons';
import { ChartSection } from '@/components/ui/chart-section';
import { EmptyState } from '@/components/ui/empty-state';
import { SegmentedToggle } from '@/components/ui/segmented-toggle';
import { track } from '@/lib/analytics/analytics';
import { exportToCsv } from '@/lib/export/csv-export';
import { useLocale } from '@/lib/i18n/use-locale';

import styles from './ubenchx.module.css';

type UbenchxChartView = 'chart' | 'table';

export interface UbenchxCsv {
  headers: string[];
  rows: (string | number | boolean | null)[][];
  notes?: string[];
}

const STRINGS = {
  en: { chart: 'Chart', table: 'Table', aria: 'View mode', loading: 'Loading measurements…' },
  zh: { chart: '图表', table: '表格', aria: '视图模式', loading: '正在加载测量数据…' },
} as const;

// Fetched when a reader first opens the table, so a chart's first load does not carry it.
const UbenchxDataTable = dynamic(
  () => import('./chart-data-table').then((module) => module.UbenchxDataTable),
  { loading: TableLoading },
);

function TableLoading() {
  const t = STRINGS[useLocale()];
  return (
    <EmptyState bare role="status" className="min-h-40">
      {t.loading}
    </EmptyState>
  );
}

/** Keep 234 px for the lines after the 24/62 px margins, even at the narrowest phone width. */
export const linePlotHeight = (width: number) =>
  Math.min(440, Math.max(320, Math.round(width * 0.88)));

/** The plot, table, and download always belong to the same measurement selection. */
export function UbenchxChartFrame({
  chartId,
  test,
  csv,
  caption,
  footer,
  zoom = true,
  setIsLegendExpanded,
  children,
}: {
  chartId: string;
  test: string;
  csv?: () => UbenchxCsv;
  caption: ReactNode;
  footer?: ReactNode;
  zoom?: boolean;
  setIsLegendExpanded: (expanded: boolean) => void;
  children: ReactNode;
}) {
  const t = STRINGS[useLocale()];
  const [view, setView] = useState<UbenchxChartView>('chart');
  const toggle = (
    <SegmentedToggle<UbenchxChartView>
      value={view}
      className="gap-4 rounded-none border-0"
      buttonClassName="rounded-none border-0 border-b-2 border-transparent px-0 focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-ring"
      activeButtonClassName="border-brand font-semibold text-foreground"
      options={[
        {
          value: 'chart',
          label: t.chart,
          icon: <BarChart3 className="size-4" />,
          testId: `${chartId}-chart-view-btn`,
        },
        {
          value: 'table',
          label: t.table,
          icon: <Table2 className="size-4" />,
          testId: `${chartId}-table-view-btn`,
        },
      ]}
      onValueChange={(next) => {
        setView(next);
        track('ubenchx_view_changed', { test, view: next });
      }}
      ariaLabel={t.aria}
      testId={`${chartId}-view-toggle`}
    />
  );
  const table = view === 'table' && csv ? csv() : null;
  const exportFileName = `InferenceX_${chartId}`;
  const actions = {
    chartId,
    analyticsPrefix: 'ubenchx',
    exportFileName,
    setIsLegendExpanded,
    hideImageExport: table !== null,
    leadingControls: csv ? toggle : undefined,
    onExportCsv: csv
      ? () => {
          const { headers, rows, notes } = table ?? csv();
          exportToCsv(exportFileName, headers, rows, notes);
          track('ubenchx_csv_exported', { test });
        }
      : undefined,
  };
  const content = table ? (
    <>
      <figcaption>{caption}</figcaption>
      <UbenchxDataTable table={table} testId={`${chartId}-table`} />
      {footer && <div data-slot="chart-footer">{footer}</div>}
    </>
  ) : (
    children
  );

  if (zoom) {
    return (
      <ChartSection
        {...actions}
        className={styles.result}
        zoomResetEvent={`ubenchx_zoom_reset_${chartId}`}
      >
        {content}
      </ChartSection>
    );
  }
  // Band and column charts have categorical axes, so they omit the zoom action.
  return (
    <section className={styles.result}>
      <figure className="relative min-w-0">
        <Card className="relative">
          <ChartButtons {...actions} hideZoomReset className="md:absolute md:z-10 md:mb-0" />
          {content}
        </Card>
      </figure>
    </section>
  );
}
