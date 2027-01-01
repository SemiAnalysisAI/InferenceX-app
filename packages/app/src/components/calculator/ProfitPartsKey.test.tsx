// @test-environment jsdom
import { describe, expect, it } from 'bun:test';

import { $$, render } from '@/test/dom';

import type { ProfitEstimatorRow } from './profit-estimator';
import { ProfitPartsKey } from './ProfitPartsKey';

function row(hwKey: string, tco: number, labCut: number, profit: number): ProfitEstimatorRow {
  return {
    hwKey,
    resultKey: hwKey,
    gpuHours: 1,
    revenuePerGpuHour: tco + labCut + profit,
    revenue: tco + labCut + profit,
    tco,
    grossMargin: labCut + profit,
    labCut,
    profit,
  };
}

function partsOf(...rows: ProfitEstimatorRow[]): (string | null)[] {
  render(<ProfitPartsKey rows={rows} />);
  return $$('[data-part]').map((part) => part.textContent);
}

describe('ProfitPartsKey', () => {
  it('names the parts top to bottom, as the bars stack them', () => {
    expect(partsOf(row('gb300_vllm', 5, 6.39, 9.91), row('b200_vllm', 3.7, 1.36, -0.52))).toEqual([
      'Profit',
      'Model License Fee',
      'Compute Expense',
      'Loss',
    ]);
    expect($$('[data-part="loss"] path')).toHaveLength(1);
  });

  it('leaves out the license fee when no bar has one', () => {
    expect(partsOf(row('gb300_vllm', 5, 0, 16.3))).toEqual(['Profit', 'Compute Expense']);
  });

  it('leaves out the profit when every chip loses money', () => {
    expect(partsOf(row('h100_vllm', 2, 0, -1.07))).toEqual(['Compute Expense', 'Loss']);
  });
});
