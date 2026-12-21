// @test-environment jsdom
import React, { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it, vi } from 'bun:test';

import {
  computeTcoSliderBounds,
  EditableTcoBadges,
  TcoPriceTable,
  TcoPriceTableSlotsProvider,
} from '@/components/ui/editable-tco-badges';

let container: HTMLDivElement;
let root: Root;

beforeEach(() => {
  container = document.createElement('div');
  document.body.append(container);
  root = createRoot(container);
});

afterEach(() => {
  act(() => root.unmount());
  container.remove();
});

const ITEMS = [
  { base: 'gb300', label: 'GB300', value: '2.31' },
  { base: 'mi355x', label: 'MI355X', value: '' },
];

function render(onChange = vi.fn(), onCommit = vi.fn()) {
  act(() =>
    root.render(
      <EditableTcoBadges
        label="TCO $/chip/hr:"
        items={ITEMS}
        onChange={onChange}
        onCommit={onCommit}
        inputLabel={(chip) => `${chip} $/chip/hr`}
        testId="badges"
        badgeTestId="badge"
        inputIdPrefix="cost-input"
      />,
    ),
  );
  return { onChange, onCommit };
}

describe('EditableTcoBadges', () => {
  it('renders one labelled number input per chip with the value inside the badge', () => {
    render();
    const inputs = [...container.querySelectorAll<HTMLInputElement>('[data-testid="badge"] input')];
    expect(inputs).toHaveLength(2);
    expect(inputs[0].value).toBe('2.31');
    expect(inputs[0].type).toBe('number');
    expect(inputs[0].getAttribute('aria-label')).toBe('GB300 $/chip/hr');
    expect(inputs[0].id).toBe('cost-input-gb300');
    expect(container.querySelector('label[for="cost-input-gb300"]')?.textContent).toBe('GB300');
    expect(inputs[1].value).toBe('');
    expect(container.querySelector('[data-testid="badges"]')?.textContent).toContain(
      'TCO $/chip/hr:',
    );
  });

  it('keeps a plain-text twin for PNG export and hides the input from it', () => {
    render();
    const badge = container.querySelector('[data-testid="badge"]');
    expect(badge?.querySelector('input')?.classList.contains('no-export')).toBe(true);
    const twin = badge?.querySelector('.export-only');
    expect(twin?.textContent).toBe('2.31');
    expect(twin?.classList.contains('hidden')).toBe(true);
  });

  it('reports edits by chip and commits on blur', () => {
    const { onChange, onCommit } = render();
    const input = container.querySelector<HTMLInputElement>('[data-testid="cost-input-gb300"]');
    if (!input) throw new Error('missing input');
    act(() => {
      const setter = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')?.set;
      setter?.call(input, '9');
      input.dispatchEvent(new Event('input', { bubbles: true }));
    });
    expect(onChange).toHaveBeenCalledWith('gb300', '9');
    expect(onCommit).not.toHaveBeenCalled();
    act(() => {
      input.dispatchEvent(new FocusEvent('focusout', { bubbles: true }));
    });
    expect(onCommit).toHaveBeenCalledWith('gb300', '2.31');
  });

  it('sizes each input to the digits it holds', () => {
    render();
    const inputs = [...container.querySelectorAll<HTMLInputElement>('[data-testid="badge"] input')];
    expect(inputs[0].style.width).toBe('5.5ch');
    expect(inputs[1].style.width).toBe('2.5ch');
  });
});

function renderTable(items: typeof ITEMS) {
  act(() =>
    root.render(
      <TcoPriceTable
        items={items}
        editable
        testId="table"
        cellTestId="cell"
        inputIdPrefix="cost-input"
      />,
    ),
  );
}

describe('TcoPriceTable', () => {
  it('keeps the focused cell mounted while its chip drops out of the items', () => {
    renderTable(ITEMS);
    const input = container.querySelector<HTMLInputElement>('[data-testid="cost-input-gb300"]');
    if (!input) throw new Error('missing input');
    act(() => input.focus());
    renderTable(ITEMS.slice(1));
    expect(container.querySelector('[data-testid="cost-input-gb300"]')).toBe(input);
    expect(document.activeElement).toBe(input);
    renderTable(ITEMS);
    expect(container.querySelector('[data-testid="cost-input-gb300"]')).toBe(input);
    act(() => input.blur());
    renderTable(ITEMS.slice(1));
    expect(container.querySelector('[data-testid="cost-input-gb300"]')).toBeNull();
  });

  it('shows the default row label and no footnote outside a chart footer', () => {
    act(() =>
      root.render(
        <TcoPriceTable items={ITEMS} testId="table" cellTestId="cell" inputIdPrefix="cost" />,
      ),
    );
    expect(container.querySelector('tbody th')?.textContent).toBe('TCO');
    expect(container.querySelector('[data-testid="table"]')?.nextElementSibling).toBeNull();
  });

  it('takes its row label and footnote from the footer, with Reset beside the footnote', () => {
    act(() =>
      root.render(
        <TcoPriceTableSlotsProvider
          rowLabel={<span data-testid="tier">Rent – 3-Year Commit</span>}
          footnote={<span data-testid="source">Prices: model</span>}
        >
          <TcoPriceTable
            items={ITEMS}
            editable
            onReset={() => {}}
            resetTestId="reset"
            testId="table"
            cellTestId="cell"
            inputIdPrefix="cost"
          />
        </TcoPriceTableSlotsProvider>,
      ),
    );
    expect(container.querySelector('tbody th')?.textContent).toBe('Rent – 3-Year Commit');
    const footnote = container.querySelector('[data-testid="table"]')?.nextElementSibling;
    expect([...(footnote?.children ?? [])].map((el) => (el as HTMLElement).dataset.testid)).toEqual(
      ['source', 'reset'],
    );
    expect(container.querySelector('[data-testid="reset"]')?.classList.contains('no-export')).toBe(
      true,
    );
  });

  it('opens a hover pop-up slider on pointer hover and updates live while dragging', () => {
    const onChange = vi.fn();
    const onCommit = vi.fn();
    act(() =>
      root.render(
        <TcoPriceTable
          items={[{ base: 'jalapeno', label: 'OpenAI Jalapeño', value: '1.27' }]}
          editable
          onChange={onChange}
          onCommit={onCommit}
          testId="table"
          cellTestId="cell"
          inputIdPrefix="cost-input"
        />,
      ),
    );

    const input = container.querySelector<HTMLInputElement>('[data-testid="cost-input-jalapeno"]');
    if (!input) throw new Error('missing input');
    expect(document.querySelector('[data-testid="cost-input-jalapeno-slider"]')).toBeNull();

    // Touch hover does not pop open the slider.
    act(() => {
      const touchEnter = new Event('pointerover', { bubbles: true });
      Object.defineProperty(touchEnter, 'pointerType', { value: 'touch' });
      input.dispatchEvent(touchEnter);
    });
    expect(document.querySelector('[data-testid="cost-input-jalapeno-slider"]')).toBeNull();

    // Mouse hover opens the pop-up slider.
    act(() => {
      const mouseEnter = new Event('pointerover', { bubbles: true });
      Object.defineProperty(mouseEnter, 'pointerType', { value: 'mouse' });
      input.dispatchEvent(mouseEnter);
    });

    const slider = document.querySelector<HTMLInputElement>(
      '[data-testid="cost-input-jalapeno-slider"]',
    );
    if (!slider) throw new Error('missing slider');
    expect(slider.type).toBe('range');
    expect(slider.min).toBe('0.1');
    expect(slider.max).toBe('10');
    expect(slider.value).toBe('1.27');
    expect(
      document.querySelector('[data-testid="cost-input-jalapeno-slider-value"]')?.textContent,
    ).toBe('$1.27');

    // Dragging emits live onChange and commits on pointerup.
    act(() => {
      slider.dispatchEvent(new Event('pointerdown', { bubbles: true }));
      const setter = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')?.set;
      setter?.call(slider, '3.5');
      slider.dispatchEvent(new Event('input', { bubbles: true }));
    });
    expect(onChange).toHaveBeenCalledWith('jalapeno', '3.50');
    expect(onCommit).not.toHaveBeenCalled();

    act(() => {
      window.dispatchEvent(new Event('pointerup', { bubbles: true }));
    });
    expect(onCommit).toHaveBeenCalledWith('jalapeno', '3.50');
  });
});

describe('computeTcoSliderBounds', () => {
  it('returns $0.10 to at least $10.00 with $0.01 step for $/chip/hr', () => {
    expect(computeTcoSliderBounds(1.27, true)).toEqual({ min: 0.1, max: 10, step: 0.01 });
    expect(computeTcoSliderBounds(8.5, true)).toEqual({ min: 0.1, max: 26, step: 0.01 });
    expect(computeTcoSliderBounds(0, true)).toEqual({ min: 0.1, max: 10, step: 0.01 });
  });

  it('uses finer bounds for non-two-decimal rates like $/kWh', () => {
    expect(computeTcoSliderBounds(0.08, false)).toEqual({ min: 0.01, max: 0.5, step: 0.005 });
    expect(computeTcoSliderBounds(0.25, false)).toEqual({ min: 0.01, max: 1, step: 0.005 });
  });
});
