import { describe, expect, it } from 'bun:test';

import { moveMatrixCell } from './matrix-navigation';

describe('SM matrix keyboard navigation', () => {
  it('starts at the first off-diagonal pair and keeps the same row across both dies', () => {
    const start = moveMatrixCell('ArrowRight', null, 212);
    expect(start).toEqual({ i: 0, j: 1 });
    const down = moveMatrixCell('ArrowDown', start, 212);
    expect(down).toEqual({ i: 1, j: 1 });
    const end = moveMatrixCell('End', down, 212);
    expect(end).toEqual({ i: 1, j: 211 });
    expect(moveMatrixCell('Home', end, 212)).toEqual({ i: 1, j: 0 });
  });

  it('stays within the matrix and leaves unrelated keys to the browser', () => {
    const start = { i: 0, j: 0 };
    const end = { i: 147, j: 147 };
    for (const key of ['ArrowUp', 'ArrowLeft'])
      expect(moveMatrixCell(key, start, 148)).toEqual(start);
    for (const key of ['ArrowDown', 'ArrowRight'])
      expect(moveMatrixCell(key, end, 148)).toEqual(end);
    expect(moveMatrixCell('Tab', end, 148)).toBeNull();
    expect(moveMatrixCell('ArrowDown', null, 0)).toBeNull();
  });
});
