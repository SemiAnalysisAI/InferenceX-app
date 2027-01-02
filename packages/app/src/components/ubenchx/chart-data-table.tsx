'use client';

import { useMemo } from 'react';

import { type DataTableColumn, DataTable } from '@/components/ui/data-table';

import styles from './ubenchx.module.css';

type Cell = string | number | boolean | null | undefined;

/** The table behind a chart: the one its CSV export writes. */
export interface UbenchxTable {
  headers: readonly string[];
  rows: readonly (readonly Cell[])[];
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
      // Keep the series or hardware identity visible while inspecting distant CSV columns.
      pinned: index === 0 && table.headers.length > 1,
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
      tableClassName={styles.measurements}
      testId={testId}
      analyticsPrefix="ubenchx_table"
    />
  );
}
