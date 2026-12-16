'use client';

import { BarChart3, Table2 } from 'lucide-react';
import { useMemo, useState } from 'react';

import { type DataTableColumn, DataTable } from '@/components/ui/data-table';
import { SegmentedToggle } from '@/components/ui/segmented-toggle';
import { track } from '@/lib/analytics/analytics';
import { useLocale } from '@/lib/i18n/use-locale';

export type UbenchxChartView = 'chart' | 'table';

type Cell = string | number | boolean | null | undefined;

/** The table behind a chart: the one its CSV export writes. */
export interface UbenchxTable {
  headers: readonly string[];
  rows: readonly (readonly Cell[])[];
}

const STRINGS = {
  en: { chart: 'Chart', table: 'Table', aria: 'View mode' },
  zh: { chart: '图表', table: '表格', aria: '视图模式' },
} as const;

export function useUbenchxChartView(chartId: string, test: string) {
  const t = STRINGS[useLocale()];
  const [view, setView] = useState<UbenchxChartView>('chart');
  const toggle = (
    <SegmentedToggle<UbenchxChartView>
      value={view}
      options={[
        {
          value: 'chart',
          label: t.chart,
          icon: <BarChart3 className="size-3.5" />,
          testId: `${chartId}-chart-view-btn`,
        },
        {
          value: 'table',
          label: t.table,
          icon: <Table2 className="size-3.5" />,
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
  return { view, toggle };
}

// The CSV keeps full precision; a table cell shows five significant figures.
export function formatUbenchxCell(value: Cell): string {
  if (value === null || value === undefined) return '';
  if (typeof value !== 'number') return String(value);
  if (Number.isInteger(value)) return value.toLocaleString('en-US');
  return value.toLocaleString('en-US', { maximumSignificantDigits: 5 });
}

export function ubenchxTableColumns(table: UbenchxTable): DataTableColumn<readonly Cell[]>[] {
  return table.headers.map((header, index) => {
    const numeric = table.rows.every(
      (row) => row[index] === null || row[index] === undefined || typeof row[index] === 'number',
    );
    return {
      header,
      align: numeric ? 'right' : 'left',
      className: 'whitespace-nowrap tabular-nums',
      cell: (row) => formatUbenchxCell(row[index]),
      sortValue: (row) => {
        const value = row[index];
        return typeof value === 'number' ? value : String(value ?? '');
      },
    };
  });
}

export function UbenchxDataTable({ table, testId }: { table: UbenchxTable; testId: string }) {
  const columns = useMemo(() => ubenchxTableColumns(table), [table]);
  return (
    <DataTable
      data={table.rows as (readonly Cell[])[]}
      columns={columns}
      testId={testId}
      analyticsPrefix="ubenchx_table"
    />
  );
}
