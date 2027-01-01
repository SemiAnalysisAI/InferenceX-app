import { describe, expect, it } from 'bun:test';

import { formatUbenchxCell, ubenchxTableColumns } from './chart-data-table';

describe('formatUbenchxCell', () => {
  it('groups integers and keeps five significant figures of a fraction', () => {
    expect(formatUbenchxCell(67108864)).toBe('67,108,864');
    expect(formatUbenchxCell(492.22059718789194)).toBe('492.22');
    expect(formatUbenchxCell(0.00051234567)).toBe('0.00051235');
    expect(formatUbenchxCell(12345.678)).toBe('12,346');
  });

  it('leaves text as written and an empty cell blank', () => {
    expect(formatUbenchxCell('load_static')).toBe('load_static');
    expect(formatUbenchxCell(null)).toBe('');
    expect(formatUbenchxCell(false)).toBe('false');
  });
});

describe('ubenchxTableColumns', () => {
  const table = {
    headers: ['series', 'bytes', 'note'],
    rows: [
      ['a', 9, null],
      ['b', 10, 'flagged'],
      ['c', null, null],
    ],
  };
  const [series, bytes, note] = ubenchxTableColumns(table);

  it('keeps just the row identity pinned when the measurement columns scroll', () => {
    expect(ubenchxTableColumns(table).map((column) => column.pinned)).toEqual([true, false, false]);
    expect(ubenchxTableColumns({ headers: ['cycles'], rows: [[32]] })[0].pinned).toBe(false);
  });

  it('right-aligns a column whose filled cells are all numbers', () => {
    expect(series.align).toBe('left');
    expect(bytes.align).toBe('right');
    expect(note.align).toBe('left');
  });

  it('sorts numbers by value, not by their text', () => {
    const values = table.rows.map((row) => bytes.sortValue!(row));
    expect(values.slice(0, 2)).toEqual([9, 10]);
    expect(typeof values[0]).toBe('number');
  });
});
