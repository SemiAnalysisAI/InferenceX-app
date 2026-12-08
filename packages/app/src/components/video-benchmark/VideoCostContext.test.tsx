// @test-environment jsdom
import { describe, expect, it } from 'bun:test';

import { $, clear, render, type } from '@/test/dom';
import { withProviders } from '@/test/mock-providers';

import { DEFAULT_RESULTS_STATE, type ResultsState } from './results';
import VideoCostContext from './VideoCostContext';

/** Renders the footer and returns every price patch the reader's typing sends. */
function footer(state: Partial<ResultsState>, hardwareKeys: string[]) {
  const patches: unknown[] = [];
  render(
    withProviders(
      <VideoCostContext
        state={{ ...DEFAULT_RESULTS_STATE, ...state }}
        hardwareKeys={hardwareKeys}
        date={null}
        onPrices={(patch) => patches.push(patch)}
      />,
    ),
  );
  return patches;
}

function rentalRates(hardwareKeys: string[]): string[] {
  footer({ costTier: 'r' }, hardwareKeys);
  const table = $('[data-testid="results-tco-table"]');
  return [...(table?.querySelectorAll('tbody td') ?? [])].map((cell) => cell.textContent ?? '');
}

const rate = (key: string) => $<HTMLInputElement>(`[data-testid="results-tco-${key}"]`)!;

describe('VideoCostContext', () => {
  it('lists plotted hardware without a published rental rate as n/a, not a number', () => {
    expect(rentalRates(['h200', 'a100'])).toEqual(['2.90', 'n/a']);
    // The tier is picked in Chart Config; the footer names it beside its rates.
    expect($('[data-testid="result-context-cost-tier"]')?.textContent).toBe('Rent – 3-Year Commit');
    expect($('[data-testid="results-cost-tier"]')).toBeNull();
    expect($('[data-testid="results-tco-table"] input')).toBeNull();
  });

  it('lets the reader type a $/GPU-hr rate, and a cleared one returns to the published rate', () => {
    const patches = footer({ costTier: 'u', userRates: { h200: 2 } }, ['h200', 'a100']);
    expect([rate('h200').value, rate('a100').value]).toEqual(['2.00', '0.78']);
    type(rate('a100'), '{selectall}3');
    clear(rate('h200'));
    expect(patches).toEqual([{ userRates: { h200: 2, a100: 3 } }, { userRates: {} }]);
  });

  it('prices electricity with one $/kWh and says what it leaves out', () => {
    const patches = footer({ costTier: 'e' }, ['h200', 'a100']);
    const price = rate('kwh');
    expect(price.value).toBe('0.10');
    expect($('[data-testid="results-tco-table"]')?.textContent).toContain('$/kWh');
    expect($('[data-testid="results-electricity-note"]')?.textContent).toBe(
      'Measured GPU-board energy × your $/kWh. No host, cooling, idle GPUs or purchase cost.',
    );
    type(price, '{selectall}0');
    expect(patches).toEqual([{ kwhPrice: 0.1 }]);
  });
});
