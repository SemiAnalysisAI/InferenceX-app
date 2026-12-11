import type { Trainium3Cell } from './dataset';

export interface Trainium3MergedTable {
  headers: string[];
  rows: Trainium3Cell[][];
}

/**
 * Stacks the tables of several charts into one table, for a graph that draws more than one chart
 * of the read-only API. The columns are `series`, then `column` (which chart a line comes from),
 * the columns every table has, then each table's own; a cell is null where its table has no such
 * column.
 */
export function mergeTrainium3Tables(
  column: string,
  tables: readonly {
    /** The value of `column` for every line of this table. */
    name: string;
    headers: readonly string[];
    rows: readonly Trainium3Cell[][];
  }[],
): Trainium3MergedTable {
  const all = [...new Set(tables.flatMap((table) => table.headers))].filter(
    (header) => header !== 'series',
  );
  const shared = all.filter((header) => tables.every((table) => table.headers.includes(header)));
  const columns = [...shared, ...all.filter((header) => !shared.includes(header))];
  return {
    headers: ['series', column, ...columns],
    rows: tables.flatMap((table) => {
      const index = new Map(table.headers.map((header, position) => [header, position]));
      const cell = (row: readonly Trainium3Cell[], header: string) => {
        const position = index.get(header);
        return position === undefined ? null : row[position];
      };
      return table.rows.map((row) => [
        cell(row, 'series'),
        table.name,
        ...columns.map((header) => cell(row, header)),
      ]);
    }),
  };
}
