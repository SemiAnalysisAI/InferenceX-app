import { describe, expect, it } from 'bun:test';

import { coreProfileCsvTable } from './csv';
import { ASCEND_CORE_MEMORY_PROFILE } from './result';

describe('core memory-access profile CSV', () => {
  it('writes every cell of the four panels, named by panel and core ids', () => {
    const { headers, rows } = coreProfileCsvTable(ASCEND_CORE_MEMORY_PROFILE.panels);
    expect(headers).toEqual([
      'panel',
      'core_type',
      'launch_mode',
      'row_core_id',
      'row_die_group',
      'column_core_id',
      'column_die_group',
      'mean_abs_diff_sys_cnt_ticks',
    ]);
    expect(rows).toHaveLength(28 * 28 * 2 + 56 * 56 * 2);
    expect(rows[1]).toEqual([
      'scalar_128MiB_cube_isolated',
      'cube',
      'isolated',
      0,
      'A',
      1,
      'A',
      19.027974446614582,
    ]);
    // The last row of the last panel starts with a pair across the die groups, core 101 and 18.
    expect(rows.at(-56)).toEqual([
      'scalar_128MiB_vector_concurrent',
      'vector',
      'concurrent',
      101,
      'B',
      18,
      'A',
      57.90551757812501,
    ]);
  });
});
