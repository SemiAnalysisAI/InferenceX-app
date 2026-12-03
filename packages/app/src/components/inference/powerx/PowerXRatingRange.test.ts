import { describe, expect, it } from 'bun:test';

import type { PowerxRatingView } from '@/lib/power/rating-share';

import { crossModelRows, inlineScenarioLabel, ratingLabels } from './PowerXRatingRange';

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
      ['h100-https://run/2', 1, false],
      ['mi355x-official', undefined, true],
    ]);
  });

  it('resolves overlay runs by run ID and keeps their rows apart from the official row', () => {
    const view = {
      gpus: [gpu('h100', 'H100', 'NVIDIA')],
      overlays: [
        {
          runUrl: 'https://github.com/o/r/actions/runs/77',
          gpus: [gpu('h100', 'H100', 'NVIDIA')],
          models: [],
          points: 1,
        },
        {
          runUrl: 'https://run/unknown',
          gpus: [gpu('h100', 'H100', 'NVIDIA')],
          models: [],
          points: 1,
        },
      ],
    } as unknown as PowerxRatingView;
    const rows = crossModelRows(view, { '77': 2 });
    expect(rows.map((row) => row.runIndex)).toEqual([undefined, 2, 0]);
    expect(new Set(rows.map((row) => row.key)).size).toBe(3);
  });
});

const row = (medianPercent: number, maxP90Percent: number) => ({
  rating: { ...rating, medianPercent, maxP90Percent },
});

describe('ratingLabels', () => {
  it('labels every median on a short chart', () => {
    const labels = ratingLabels([row(50, 90), row(60, 80)]);
    expect([...labels.medians]).toEqual([0, 1]);
    expect(labels.p90s.size).toBe(0);
  });

  it('labels only the lowest and highest median and the lowest P90 on a long chart', () => {
    const labels = ratingLabels([row(46, 96), row(51, 98), row(60, 98), row(68, 100), row(48, 79)]);
    expect([...labels.medians].toSorted()).toEqual([0, 3, 4]);
    expect([...labels.p90s]).toEqual([4]);
  });
});

describe('inlineScenarioLabel', () => {
  it('lowercases a word label and keeps sequence lengths as written', () => {
    expect(['Agentic', '8K / 1K', '智能体'].map(inlineScenarioLabel)).toEqual([
      'agentic',
      '8K / 1K',
      '智能体',
    ]);
  });
});
