// @test-environment jsdom
import { PathnameContext } from 'next/dist/shared/lib/hooks-client-context.shared-runtime';
import React, { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it, vi } from 'bun:test';

import {
  EditableTcoBadges,
  TcoPriceTable,
  TcoPriceTableSlotsProvider,
  tcoSliderMax,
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

function renderRateHeader(path: string, editable: boolean, showEditHint: boolean) {
  act(() =>
    root.render(
      <PathnameContext.Provider value={path}>
        <TcoPriceTable
          items={ITEMS}
          editable={editable}
          showEditHint={showEditHint}
          testId="table"
          cellTestId="cell"
          inputIdPrefix="cost"
        />
      </PathnameContext.Provider>,
    ),
  );
  return container.querySelector('thead th')!;
}

describe('TcoPriceTable', () => {
  it('only invites edits on editable workspace prices and keeps the units in exports', () => {
    const english = renderRateHeader('/infx/inference', true, true);
    expect(english.querySelector('.no-export')?.textContent).toBe('Edit chip prices');
    expect(english.lastChild?.textContent).toBe('$/chip/hr');
    const chinese = renderRateHeader('/zh/infx/inference', true, true);
    expect(chinese.querySelector('.no-export')?.textContent).toBe('编辑芯片价格');
    expect(chinese.lastChild?.textContent).toBe('$/芯片/小时');
    expect(renderRateHeader('/infx/inference', false, true).textContent).toBe('$/chip/hr');
    expect(renderRateHeader('/infx/inference', true, false).textContent).toBe('$/chip/hr');
  });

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
});

describe('TCO cost slider', () => {
  it('opens a slider on tap and sends each step through onChange', async () => {
    const onChange = vi.fn();
    act(() =>
      root.render(
        <TcoPriceTable
          items={ITEMS}
          editable
          onChange={onChange}
          testId="table"
          cellTestId="cell"
          inputIdPrefix="cost-input"
        />,
      ),
    );
    const input = container.querySelector<HTMLInputElement>('[data-testid="cost-input-gb300"]');
    if (!input) throw new Error('missing input');
    expect(document.querySelector('[data-testid="cost-input-gb300-slider"]')).toBeNull();
    act(() => input.focus());
    expect(document.querySelector('[data-testid="cost-input-gb300-slider"]')).toBeNull();
    const tap = new MouseEvent('pointerdown', { bubbles: true });
    Object.defineProperty(tap, 'pointerType', { value: 'touch' });
    act(() => {
      input.dispatchEvent(tap);
    });
    for (
      let i = 0;
      i < 50 && !document.querySelector('[data-testid="cost-input-gb300-slider"]');
      i++
    ) {
      await act(
        () =>
          new Promise<void>((resolve) => {
            setTimeout(resolve, 20);
          }),
      );
    }
    const slider = document.querySelector<HTMLInputElement>(
      '[data-testid="cost-input-gb300-slider"]',
    );
    if (!slider) throw new Error('missing slider');
    expect(slider.type).toBe('range');
    expect(slider.min).toBe('0.1');
    expect(slider.max).toBe('7');
    expect(slider.value).toBe('2.31');
    expect(slider.classList.contains('range-slider')).toBe(true);
    act(() => {
      const setter = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')?.set;
      setter?.call(slider, '4.5');
      slider.dispatchEvent(new Event('input', { bubbles: true }));
    });
    expect(onChange).toHaveBeenCalledWith('gb300', '4.50');
  });

  it('commits the dragged value on window pointerup even if released outside the slider', async () => {
    const onChange = vi.fn();
    const onCommit = vi.fn();
    act(() =>
      root.render(
        <TcoPriceTable
          items={ITEMS}
          editable
          onChange={onChange}
          onCommit={onCommit}
          testId="table"
          cellTestId="cell"
          inputIdPrefix="cost-input"
        />,
      ),
    );
    const input = container.querySelector<HTMLInputElement>('[data-testid="cost-input-gb300"]');
    if (!input) throw new Error('missing input');
    const tap = new MouseEvent('pointerdown', { bubbles: true });
    Object.defineProperty(tap, 'pointerType', { value: 'touch' });
    act(() => {
      input.dispatchEvent(tap);
    });
    for (
      let i = 0;
      i < 50 && !document.querySelector('[data-testid="cost-input-gb300-slider"]');
      i++
    ) {
      await act(
        () =>
          new Promise<void>((resolve) => {
            setTimeout(resolve, 20);
          }),
      );
    }
    const slider = document.querySelector<HTMLInputElement>(
      '[data-testid="cost-input-gb300-slider"]',
    );
    if (!slider) throw new Error('missing slider');
    act(() => {
      slider.dispatchEvent(new MouseEvent('pointerdown', { bubbles: true }));
      const setter = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')?.set;
      setter?.call(slider, '3.75');
      slider.dispatchEvent(new Event('input', { bubbles: true }));
    });
    expect(onCommit).not.toHaveBeenCalled();
    act(() => {
      window.dispatchEvent(new MouseEvent('pointerup', { bubbles: true }));
    });
    expect(onCommit).toHaveBeenCalledWith('gb300', '3.75');
  });

  it('uses finer bounds and custom unit for non-two-decimal rates like $/kWh', async () => {
    const onChange = vi.fn();
    act(() =>
      root.render(
        <TcoPriceTable
          items={[{ base: 'electricity', label: 'Electricity', value: '0.08' }]}
          editable
          twoDecimals={false}
          header="$/kWh"
          onChange={onChange}
          testId="table"
          cellTestId="cell"
          inputIdPrefix="cost-input"
        />,
      ),
    );
    const input = container.querySelector<HTMLInputElement>(
      '[data-testid="cost-input-electricity"]',
    );
    if (!input) throw new Error('missing input');
    const tap = new MouseEvent('pointerdown', { bubbles: true });
    Object.defineProperty(tap, 'pointerType', { value: 'touch' });
    act(() => {
      input.dispatchEvent(tap);
    });
    for (
      let i = 0;
      i < 50 && !document.querySelector('[data-testid="cost-input-electricity-slider"]');
      i++
    ) {
      await act(
        () =>
          new Promise<void>((resolve) => {
            setTimeout(resolve, 20);
          }),
      );
    }
    const slider = document.querySelector<HTMLInputElement>(
      '[data-testid="cost-input-electricity-slider"]',
    );
    if (!slider) throw new Error('missing slider');
    expect(slider.min).toBe('0.01');
    expect(slider.max).toBe('0.5');
    expect(slider.step).toBe('0.005');
    expect(
      document.querySelector('[data-testid="cost-input-electricity-popover"]')?.textContent,
    ).toContain('$/kWh');
    act(() => {
      const setter = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')?.set;
      setter?.call(slider, '0.125');
      slider.dispatchEvent(new Event('input', { bubbles: true }));
    });
    expect(onChange).toHaveBeenCalledWith('electricity', '0.125');
  });

  it('scales the slider to three times the first value, at least $2/hr', () => {
    expect(tcoSliderMax('1.27')).toBe(4);
    expect(tcoSliderMax('0.3')).toBe(2);
    expect(tcoSliderMax('')).toBe(3);
    expect(tcoSliderMax('10')).toBe(30);
    expect(tcoSliderMax('0.08', false)).toBe(0.5);
    expect(tcoSliderMax('0.25', false)).toBe(1);
  });
});

describe('custom price colour', () => {
  it('colours a custom price like its curve and keeps published prices plain', () => {
    act(() =>
      root.render(
        <div>
          <svg>
            <path className="roofline-path" data-hw-key="gb300_dynamo-sglang" stroke="#c00" />
          </svg>
          <TcoPriceTable
            items={[
              { base: 'gb300', label: 'GB300', value: '1.50', overridden: true },
              { base: 'mi355x', label: 'MI355X', value: '1.50', overridden: true },
              { base: 'b300', label: 'B300', value: '2.26' },
            ]}
            editable
            testId="table"
            cellTestId="cell"
            inputIdPrefix="cost-input"
          />
        </div>,
      ),
    );
    const gb300 = container.querySelector<HTMLInputElement>('[data-testid="cost-input-gb300"]');
    const mi355x = container.querySelector<HTMLInputElement>('[data-testid="cost-input-mi355x"]');
    const b300 = container.querySelector<HTMLInputElement>('[data-testid="cost-input-b300"]');
    expect(gb300?.getAttribute('style')).toContain(
      'color-mix(in oklab, #c00 70%, var(--foreground))',
    );
    expect(gb300?.classList.contains('text-brand')).toBe(false);
    expect(mi355x?.style.color).toBe('');
    expect(mi355x?.classList.contains('text-brand')).toBe(true);
    expect(b300?.style.color).toBe('');
    expect(b300?.classList.contains('text-foreground')).toBe(true);
  });
});
