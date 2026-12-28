import { describe, expect, it } from 'bun:test';

import type { InterpolatedResult } from '@/components/calculator/types';

import {
  calculatorTableCostSortValue,
  formatCalculatorTableCost,
  formatCalculatorTableNumber,
} from './CalculatorTable';

describe('formatCalculatorTableNumber', () => {
  it('preserves the existing ungrouped English number formatting', () => {
    expect(formatCalculatorTableNumber(1234.56, 1, 'en')).toBe('1234.6');
    expect(formatCalculatorTableNumber(1234.56, 0, 'en')).toBe('1235');
  });

  it('uses locale-aware grouping for Chinese table values', () => {
    expect(formatCalculatorTableNumber(1234.56, 1, 'zh')).toBe('1,234.6');
    expect(formatCalculatorTableNumber(1234.56, 0, 'zh')).toBe('1,235');
  });
});

describe('calculator table cost column', () => {
  const priced = { cost: 0.52, costInput: 0.1, costOutput: 2.2 } as InterpolatedResult;
  // The selected tier publishes no rate for this hardware: every cost is the 0 sentinel.
  const unpriced = { cost: 0, costInput: 0, costOutput: 0 } as InterpolatedResult;

  it('formats a priced cost per token type', () => {
    expect(formatCalculatorTableCost(priced, 'total')).toBe('$0.520');
    expect(formatCalculatorTableCost(priced, 'input')).toBe('$0.100');
    expect(formatCalculatorTableCost(priced, 'output')).toBe('$2.200');
  });

  it('keeps costs below a cent apart', () => {
    const cheap = { cost: 0.000_474, costInput: 0.0014 } as InterpolatedResult;
    expect(formatCalculatorTableCost(cheap, 'total')).toBe('$0.00047');
    expect(formatCalculatorTableCost(cheap, 'input')).toBe('$0.0014');
  });

  it('shows a dash for unpriced hardware instead of $0.000', () => {
    for (const costType of ['total', 'input', 'output'] as const) {
      expect(formatCalculatorTableCost(unpriced, costType)).toBe('—');
    }
  });

  it('gives unpriced hardware a null sort key so it never sorts as the cheapest', () => {
    expect(calculatorTableCostSortValue(priced, 'total')).toBe(0.52);
    expect(calculatorTableCostSortValue(unpriced, 'total')).toBeNull();
    expect(calculatorTableCostSortValue(unpriced, 'output')).toBeNull();
  });
});
