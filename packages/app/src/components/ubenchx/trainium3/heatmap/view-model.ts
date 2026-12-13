import { trainium3Table, type Trainium3Cell } from '../dataset';
import type { HeatmapKind } from '../topology/measure';
import { HEATMAP_RESULT } from './result';

/** The table behind the CSV export: the cells of one matrix, as the read-only API returns them. */
export function heatmapCsv(kind: HeatmapKind): { headers: string[]; rows: Trainium3Cell[][] } {
  const { rows } = trainium3Table(HEATMAP_RESULT, kind);
  const headers = Object.keys(rows[0]);
  return { headers, rows: rows.map((row) => headers.map((header) => row[header])) };
}

/**
 * The cell whose values are on show: the pair under the pointer or the keys, else the pinned
 * pair. A cell on the diagonal is no pair and has no values, so over it the pinned pair stays on
 * show instead of the tooltip going blank.
 */
export function shownHeatmapCell<Cell extends { row: number; column: number }>(
  active: Cell | null,
  pinned: Cell | null,
): Cell | null {
  return active && active.row !== active.column ? active : pinned;
}
