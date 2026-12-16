import { expect, it } from 'bun:test';

import { SM_L2_RUNS } from './sm-l2-data';
import { smL2CsvTable, transformSmL2Run } from './sm-l2-transform';

it('writes every cell of the SM matrix to the CSV table, named by SM, GPC and die', () => {
  const { headers, rows } = smL2CsvTable(transformSmL2Run('B200 SXM', SM_L2_RUNS['B200 SXM']));
  expect(headers).toEqual([
    'row_sm',
    'row_gpc',
    'row_die',
    'column_sm',
    'column_gpc',
    'column_die',
    'mean_abs_diff_clock64_cycles',
  ]);
  expect(rows).toHaveLength(148 * 148);
  expect(rows[1]).toEqual([0, 0, 'A', 1, 0, 'A', 65.7]);
  // The last column of the first row is an SM of die B, in the drawn order rather than by id.
  expect(rows[147]).toEqual([0, 0, 'A', 127, 4, 'B', 265.5]);
});
