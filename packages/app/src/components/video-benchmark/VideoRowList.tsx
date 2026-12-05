import type { DataTableColumn } from '@/components/ui/data-table';
import { cn } from '@/lib/shared/utils';

/**
 * A table's rows as a phone list: the first column heads each row and every other column is a
 * labelled value under it, two to a line, so nothing scrolls sideways at 390 px. It draws the
 * table's own columns with their classes, so a column the table folds into the first one on a
 * phone (`max-md:hidden`) stays folded here.
 */
export default function VideoRowList<T>({
  data,
  columns: [lead, ...values],
  wide,
  testId,
}: {
  data: readonly T[];
  columns: DataTableColumn<T>[];
  /** The header of a column that takes a whole line, ahead of the others. */
  wide?: string;
  testId: string;
}) {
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
