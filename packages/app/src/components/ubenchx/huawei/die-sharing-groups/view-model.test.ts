import { describe, expect, it } from 'bun:test';

import { trainium3Table } from '../../trainium3/dataset';
import { DIE_SHARING_GROUPS_RESULT, DIE_SHARING_LAYOUT } from './result';
import {
  DIE_SHARING_GROUPS,
  dieGrids,
  dieGroupSummaries,
  dieSharingCsvTable,
  type DieSubsystem,
} from './view-model';

const grids = dieGrids(DIE_SHARING_GROUPS_RESULT, DIE_SHARING_LAYOUT);
const rows = trainium3Table(DIE_SHARING_GROUPS_RESULT, 'subsystems').rows;

describe('die sharing groups view model', () => {
  it('draws the two dies on a five by four grid, every cell filled', () => {
    expect(grids.map((grid) => grid.die)).toEqual([0, 1]);
    for (const grid of grids) {
      expect(grid.cells).toHaveLength(5);
      for (const [row, cells] of grid.cells.entries()) {
        expect(cells).toHaveLength(4);
        for (const [column, cell] of cells.entries())
          expect([cell.die, cell.row, cell.column]).toEqual([grid.die, row, column]);
      }
      expect(grid.observed).toEqual({ cube: 14, vector: 28 });
    }
  });

  it('draws every API subsystem row once, with its IDs', () => {
    const cells = grids.flatMap((grid) =>
      grid.cells.flat().filter((cell): cell is DieSubsystem => cell.kind === 'subsystem'),
    );
    expect(cells).toHaveLength(rows.length);
    for (const row of rows) {
      const cell = cells.find(
        (entry) => entry.die === row.die && entry.subsystem === row.subsystem,
      )!;
      expect([cell.group, cell.row, cell.column, cell.observed, cell.cube]).toEqual([
        row.group as DieSubsystem['group'],
        row.row as number,
        row.column as number,
        row.observed as boolean,
        row.cube as number | null,
      ]);
      expect(cell.vectors).toEqual(
        row.observed ? [row.vector_a as number, row.vector_b as number] : null,
      );
    }
  });

  it('mirrors die 1: a subsystem sits in the same row and the opposite column', () => {
    const cellOf = (die: number, subsystem: number) =>
      grids[die].cells
        .flat()
        .find((cell) => cell.kind === 'subsystem' && cell.subsystem === subsystem)!;
    for (let subsystem = 0; subsystem < 18; subsystem += 1) {
      const [left, right] = [cellOf(0, subsystem), cellOf(1, subsystem)];
      expect(right.row).toBe(left.row);
      expect(right.column).toBe(DIE_SHARING_LAYOUT.columns - 1 - left.column);
    }
    expect(grids[0].cells[0][3].kind).toBe('cpu');
    expect(grids[1].cells[0][0].kind).toBe('cpu');
  });

  it('marks as dashed the subsystems of group E on die 0 and of group F on die 1', () => {
    const dashed = grids.flatMap((grid) =>
      grid.cells
        .flat()
        .filter((cell): cell is DieSubsystem => cell.kind === 'subsystem' && cell.dashed)
        .map((cell) => `${cell.die}/S${cell.subsystem}/${cell.group}`),
    );
    expect(dashed.toSorted()).toEqual(
      ['0/S12/E', '0/S14/E', '0/S16/E', '1/S13/F', '1/S15/F', '1/S17/F'].toSorted(),
    );
  });

  it('lists the groups with their subsystems for the legend', () => {
    expect(DIE_SHARING_GROUPS).toEqual(['A', 'B', 'C', 'D', 'E', 'F']);
    expect(dieGroupSummaries(DIE_SHARING_GROUPS_RESULT)).toEqual([
      { group: 'A', subsystems: [0, 2, 4] },
      { group: 'B', subsystems: [1, 3, 5] },
      { group: 'C', subsystems: [6, 8, 10] },
      { group: 'D', subsystems: [7, 9, 11] },
      { group: 'E', subsystems: [12, 14, 16] },
      { group: 'F', subsystems: [13, 15, 17] },
    ]);
  });

  it('exports one line per subsystem of each die', () => {
    const table = dieSharingCsvTable(DIE_SHARING_GROUPS_RESULT);
    expect(table.headers).toEqual([
      'die',
      'subsystem',
      'group',
      'row',
      'column',
      'observed',
      'cube',
      'vector_a',
      'vector_b',
    ]);
    expect(table.rows).toHaveLength(36);
    expect(table.rows[0]).toEqual([0, 0, 'A', 0, 0, true, 0, 18, 19]);
    expect(table.rows.at(-1)).toEqual([1, 13, 'F', 4, 2, true, 67, 98, 99]);
  });
});
