import { describe, expect, it } from 'bun:test';

import { heatmapCell } from '../topology/measure';
import { shownHeatmapCell } from './view-model';

describe('the heatmap cell whose values are on show', () => {
  const pinned = { row: 0, column: 6 };

  it('is the pair under the pointer or the keys, before the pinned pair', () => {
    const active = { row: 2, column: 3 };
    expect(shownHeatmapCell(active, pinned)).toBe(active);
    expect(shownHeatmapCell(active, null)).toBe(active);
  });

  it('is the pinned pair when nothing is active', () => {
    expect(shownHeatmapCell(null, pinned)).toBe(pinned);
    expect(shownHeatmapCell(null, null)).toBeNull();
  });

  it('stays the pinned pair over a diagonal cell, which has no values', () => {
    for (const kind of ['chip', 'node', 'ultraserver'] as const)
      expect(heatmapCell(kind, 3, 3)).toBeNull();
    expect(shownHeatmapCell({ row: 3, column: 3 }, pinned)).toBe(pinned);
    expect(shownHeatmapCell({ row: 3, column: 3 }, null)).toBeNull();
  });

  it('always names a cell that has values', () => {
    for (const active of [null, { row: 1, column: 1 }, { row: 1, column: 2 }])
      for (const pin of [null, pinned]) {
        const shown = shownHeatmapCell(active, pin);
        if (shown) expect(heatmapCell('chip', shown.row, shown.column)).not.toBeNull();
      }
  });
});
