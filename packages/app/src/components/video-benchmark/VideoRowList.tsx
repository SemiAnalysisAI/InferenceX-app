import type { ReactNode } from 'react';
import { DataTable, type DataTableColumn } from '@/components/ui/data-table';
import { useIsMobileViewport } from '@/hooks/useMediaQuery';
import { cn } from '@/lib/shared/utils';
import { reading } from './format';

/** A right-aligned number, "—" where the row has none. */
export const numberColumn = <T,>(
  header: string,
  value: (row: T) => number | null | undefined,
  format = reading,
): DataTableColumn<T> => ({
  header,
  align: 'right',
  cell: (row) => format(value(row)) ?? '—',
  sortValue: (row) => value(row) ?? '',
});

/**
 * The pinned first column: a row's colour dot and chip name. A phone's row is headed by this
 * column, so it carries `detail` under the name there.
 */
export const chipColumn = <T,>(
  header: string,
  name: (row: T) => string,
  color: (row: T) => string,
  detail: (row: T) => ReactNode,
): DataTableColumn<T> => ({
  header,
  cell: (row) => (
    <>
      <span className="flex items-center gap-2 whitespace-nowrap">
        <span
          aria-hidden="true"
          className="size-2.5 shrink-0 rounded-full"
          style={{ backgroundColor: color(row) }}
        />
        {name(row)}
      </span>
      <span className="block text-xs font-normal md:hidden">{detail(row)}</span>
    </>
  ),
  sortValue: name,
  className: 'font-medium',
  pinned: true,
});

/**
 * A table, and on a phone its rows as a list: the first column heads each row and every other
 * column is a labelled value under it, two to a line, so nothing scrolls sideways at 390 px. It
 * draws the table's own columns with their classes, so a column the table folds into the first
 * one on a phone (`max-md:hidden`) stays folded here.
 */
export default function VideoRowList<T>({
  data,
  columns,
  wide,
  testId,
  analyticsPrefix,
}: {
  data: T[];
  columns: DataTableColumn<T>[];
  /** The header of a column that takes a whole line of the list, ahead of the others. */
  wide?: string;
  testId: string;
  analyticsPrefix: string;
}) {
  if (!useIsMobileViewport())
    return (
      <DataTable
        data={data}
        columns={columns}
        searchable={false}
        paginated={false}
        testId={testId}
        analyticsPrefix={analyticsPrefix}
      />
    );
  const [lead, ...values] = columns;
  return (
    <ul className="mt-3 border-t border-border text-sm" data-testid={testId}>
      {data.map((row, index) => (
        <li key={index} className="border-b border-border/50 py-3">
          <div className={lead.className}>{lead.cell(row, index)}</div>
          <dl className="mt-2 grid grid-cols-2 gap-x-4 gap-y-2">
            {values.map((column) => (
              <div
                key={column.header}
                className={cn(
                  'min-w-0',
                  column.className,
                  column.header === wide && 'col-span-2 -order-1',
                )}
              >
                <dt className="text-xs text-muted-foreground">{column.header}</dt>
                <dd className="tabular-nums">{column.cell(row, index)}</dd>
              </div>
            ))}
          </dl>
        </li>
      ))}
    </ul>
  );
}
