/**
 * What the die sharing groups schematic draws: each die as a grid of cells (a subsystem or an AI
 * CPU cluster), the sharing groups with their subsystems, and the CSV table. Pure, and every
 * value is a cell of the result module's tables, so the page, its tests and the read-only API
 * cannot disagree.
 */
import { trainium3Table, type Trainium3Cell, type Trainium3Result } from '../../trainium3/dataset';

export const DIE_SHARING_GROUPS = ['A', 'B', 'C', 'D', 'E', 'F'] as const;
export type DieSharingGroup = (typeof DIE_SHARING_GROUPS)[number];

export interface DieSubsystem {
  kind: 'subsystem';
  die: number;
  subsystem: number;
  group: DieSharingGroup;
  row: number;
  column: number;
  observed: boolean;
  /** The Cube core and the two Vector cores of an observed subsystem; null when unobserved. */
  cube: number | null;
  vectors: [number, number] | null;
  /** The figure outlines the subsystem's group with a dashed line on this die. */
  dashed: boolean;
}

export interface DieCpuCluster {
  kind: 'cpu';
  die: number;
  row: number;
  column: number;
}

export type DieCell = DieSubsystem | DieCpuCluster;

export interface DieGrid {
  die: number;
  /** Row by row, left to right, as the figure draws the die. */
  cells: DieCell[][];
  observed: { cube: number; vector: number };
}

export interface DieGroupSummary {
  group: DieSharingGroup;
  /** The within-die subsystems of the group, the same on both dies. */
  subsystems: number[];
}

export function dieGrids(result: Trainium3Result, layout: { rows: number; columns: number }) {
  const dashed = new Set(
    trainium3Table(result, 'groups')
      .rows.filter((row) => row.dashed === true)
      .map((row) => `${row.die}/${row.group}`),
  );
  const cells: DieCell[] = [
    ...trainium3Table(result, 'subsystems').rows.map((row): DieSubsystem => {
      const observed = row.observed === true;
      return {
        kind: 'subsystem',
        die: row.die as number,
        subsystem: row.subsystem as number,
        group: row.group as DieSharingGroup,
        row: row.row as number,
        column: row.column as number,
        observed,
        cube: observed ? (row.cube as number) : null,
        vectors: observed ? [row.vector_a as number, row.vector_b as number] : null,
        dashed: dashed.has(`${row.die}/${row.group}`),
      };
    }),
    ...trainium3Table(result, 'ai_cpu_clusters').rows.map((row): DieCpuCluster => ({
      kind: 'cpu',
      die: row.die as number,
      row: row.row as number,
      column: row.column as number,
    })),
  ];
  const dies = [...new Set(cells.map((cell) => cell.die))].toSorted((a, b) => a - b);
  return dies.map((die): DieGrid => {
    const own = cells.filter((cell) => cell.die === die);
    const grid = Array.from({ length: layout.rows }, (_cells, row) =>
      Array.from({ length: layout.columns }, (_cell, column) => {
        const cell = own.find((entry) => entry.row === row && entry.column === column);
        if (!cell) throw new Error(`die ${die} has no cell at row ${row}, column ${column}`);
        return cell;
      }),
    );
    const observed = own.filter(
      (cell): cell is DieSubsystem => cell.kind === 'subsystem' && cell.observed,
    );
    return { die, cells: grid, observed: { cube: observed.length, vector: observed.length * 2 } };
  });
}

/** The groups with their subsystems, for the legend: "A: 0, 2, 4". */
export function dieGroupSummaries(result: Trainium3Result): DieGroupSummary[] {
  const { rows } = trainium3Table(result, 'subsystems');
  return DIE_SHARING_GROUPS.map((group) => ({
    group,
    subsystems: [
      ...new Set(rows.filter((row) => row.group === group).map((row) => row.subsystem as number)),
    ].toSorted((a, b) => a - b),
  }));
}

/** The CSV table: one line per subsystem of each die. */
export function dieSharingCsvTable(result: Trainium3Result): {
  headers: string[];
  rows: Trainium3Cell[][];
} {
  const { rows } = trainium3Table(result, 'subsystems');
  const headers = Object.keys(rows[0]);
  return { headers, rows: rows.map((row) => headers.map((header) => row[header])) };
}
