import type { CoreProfilePanel } from './result';

/** The panels as the CSV export writes them, one row per ordered pair of cores of each panel. */
export function coreProfileCsvTable(panels: readonly CoreProfilePanel[]): {
  headers: string[];
  rows: (string | number)[][];
} {
  return {
    headers: [
      'panel',
      'core_type',
      'launch_mode',
      'row_core_id',
      'row_die_group',
      'column_core_id',
      'column_die_group',
      'mean_abs_diff_sys_cnt_ticks',
    ],
    rows: panels.flatMap((panel) =>
      panel.matrix.flatMap((values, i) =>
        values.map((value, j) => [
          panel.condition,
          panel.coreType,
          panel.launchMode,
          panel.coreIds[i],
          panel.dieGroups[i],
          panel.coreIds[j],
          panel.dieGroups[j],
          value,
        ]),
      ),
    ),
  };
}
