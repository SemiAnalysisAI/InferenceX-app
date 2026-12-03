import { describe, expect, it } from 'bun:test';

import type { PowerxRatingView } from '@/lib/power/rating-share';

import { crossModelRows } from './PowerXRatingRange';

const rating = { points: 1, minPercent: 40, medianPercent: 50, maxPercent: 60, maxP90Percent: 70 };
const gpu = (key: string, label: string, vendor: string) => ({
  gpu: key,
  label,
  vendor,
  tdpWatts: 1000,
  models: [{ model: 'A', points: 1 }],
  rating,
});

describe('crossModelRows', () => {
  it('orders NVIDIA then AMD with a gap, overlay runs under their GPU type', () => {
    const view = {
      gpus: [gpu('mi355x', 'MI355X', 'AMD'), gpu('h100', 'H100', 'NVIDIA')],
      overlays: [
        { runUrl: 'https://run/2', gpus: [gpu('h100', 'H100', 'NVIDIA')], models: [], points: 1 },
      ],
    } as unknown as PowerxRatingView;
    const rows = crossModelRows(view, { 'https://run/2': 1 });
    expect(rows.map((row) => [row.key, row.runIndex, row.gapBefore])).toEqual([
      ['h100-official', undefined, false],
      ['h100-1', 1, false],
      ['mi355x-official', undefined, true],
    ]);
  });
});
