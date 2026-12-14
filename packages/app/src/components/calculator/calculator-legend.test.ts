// @test-environment jsdom
import { afterEach, describe, expect, it } from 'bun:test';
import { select } from 'd3';

import { seededHardwareVisibility, setProfitHardwareSeed } from '@/lib/routing/cross-tab-selection';
import {
  calculatorLegendSelection,
  previewCalculatorBars,
  previewFleetSeries,
} from './calculator-legend';
import { profitVisibilitySeed, syncProfitVisibility } from './profit-visibility';

describe('calculator legend', () => {
  it('solos a visible name after Hide, restores all on a second click and never hides the last GPU', () => {
    const all = new Set(['a', 'b', 'c']);
    const partial = calculatorLegendSelection(all, all, 'c', true);
    expect(partial).toEqual(new Set(['a', 'b']));
    const solo = calculatorLegendSelection(partial, all, 'a', false);
    expect(solo).toEqual(new Set(['a']));
    expect(calculatorLegendSelection(solo, all, 'a', true)).toBe(solo);
    expect(calculatorLegendSelection(solo, all, 'b', false)).toEqual(partial);
    expect(calculatorLegendSelection(solo, all, 'a', false)).toEqual(all);
    expect(calculatorLegendSelection(partial, all, 'overlay-run-1', false)).toBe(partial);
  });

  it('previews matching official and overlay bars without overwriting history fades', () => {
    const root = document.createElement('figure');
    const svg = select(root).append('svg');
    const bars = [
      { hwKey: 'a' },
      { hwKey: 'a', runIndex: 0 },
      { row: { hwKey: 'b' } },
      { winner: { hwKey: 'b' } },
    ].map((d) => svg.append('rect').attr('class', 'bar').attr('opacity', 0.65).datum(d));
    previewCalculatorBars(root, 'a');
    expect(bars.map((bar) => bar.attr('class') === 'bar')).toEqual([true, true, false, false]);
    previewCalculatorBars(root);
    expect(bars.every((bar) => bar.attr('class') === 'bar' && bar.attr('opacity') === '0.65')).toBe(
      true,
    );
  });

  it('previews the pooled fleet chip for a hardware configuration', () => {
    const root = document.createElement('div');
    const svg = select(root).append('svg');
    const line = svg.append('path').attr('class', 'line-path').datum({ key: 'b200' });
    const step = svg.append('g').attr('class', 'dot-group').datum({ seriesKey: 'h100' });
    previewFleetSeries(root, 'b200_vllm');
    expect(line.attr('class')).toBe('line-path');
    expect(step.attr('class')).not.toBe('dot-group');
    previewFleetSeries(root);
    expect(step.attr('class')).toBe('dot-group');
  });
});

describe('profit legend links', () => {
  afterEach(() => {
    window.history.replaceState({}, '', '/');
    setProfitHardwareSeed(null);
  });

  it('restores a whitelisted subset over the cross-tab seed and omits defaults without touching the route', () => {
    const path = '/zh/infx/profit-estimator/deepseek-v4/target/30';
    window.history.replaceState({}, '', `${path}?utm_campaign=test#chart`);
    const keys = ['a', 'b', 'c'];
    syncProfitVisibility(keys, new Set(['b', 'a', 'unknown']));
    expect(window.location.search).toBe('?utm_campaign=test&p_visible=a%2Cb');
    setProfitHardwareSeed({ model: 'model', keys: ['c'] });
    expect(seededHardwareVisibility(profitVisibilitySeed('model'), 'model', keys)).toEqual(
      new Set(['a', 'b']),
    );
    syncProfitVisibility(keys, new Set(keys));
    expect(window.location.pathname + window.location.search + window.location.hash).toBe(
      `${path}?utm_campaign=test#chart`,
    );
  });
});
