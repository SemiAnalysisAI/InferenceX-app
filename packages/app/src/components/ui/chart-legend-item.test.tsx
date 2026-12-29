// @test-environment jsdom
import React, { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it, mock } from 'bun:test';

import { restoreLegendLabelsForExport } from '@/lib/export/chart-image-export';
import ChartLegendItem from './chart-legend-item';

let locale = 'en';
mock.module('@/lib/i18n/use-locale', () => ({ useLocale: () => locale }));

let container: HTMLDivElement;
let root: Root;

beforeEach(() => {
  (globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
  locale = 'en';
  container = document.createElement('div');
  document.body.append(container);
  root = createRoot(container);
});

afterEach(() => {
  act(() => root.unmount());
  container.remove();
});

function render(props: Partial<React.ComponentProps<typeof ChartLegendItem>>) {
  act(() =>
    root.render(
      <ul>
        <ChartLegendItem
          name="h100"
          label="H100"
          color="#000"
          isActive={false}
          onClick={() => undefined}
          {...props}
        />
      </ul>,
    ),
  );
  return container.querySelector('input')!;
}

describe('ChartLegendItem blocked state', () => {
  it('renders a static key without suggesting a clickable series or adding a tab stop', () => {
    render({ staticKey: true, isActive: true, onRemove: () => {}, onShowPoints: () => {} });
    expect(container.textContent).toContain('H100');
    expect(container.querySelector('input, label, button, [tabindex]')).toBeNull();
  });

  it('exposes the block reason on the focusable checkbox', () => {
    const input = render({ blockedReason: 'Pick one engine first' });
    expect(input.getAttribute('aria-disabled')).toBe('true');
    expect(input.className).toContain('sr-only');
    expect(input.className).not.toContain('hidden');
    const description = document.querySelector(`#${input.getAttribute('aria-describedby')}`);
    expect(description?.textContent).toBe('Pick one engine first');
  });

  it('has no disabled description when not blocked', () => {
    const input = render({});
    expect(input.hasAttribute('aria-disabled')).toBe(false);
    expect(input.hasAttribute('aria-describedby')).toBe(false);
  });

  it('ignores the block reason for an active item', () => {
    const input = render({ isActive: true, blockedReason: 'Pick one engine first' });
    expect(input.hasAttribute('aria-disabled')).toBe(false);
  });
});

function move(from: Element, to: Element) {
  from.dispatchEvent(new MouseEvent('mouseout', { bubbles: true, relatedTarget: to }));
  to.dispatchEvent(new MouseEvent('mouseover', { bubbles: true, relatedTarget: from }));
}

const nameTooltip = () => container.querySelector<HTMLElement>('label > span:last-child')!.title;

describe('ChartLegendItem interactions and accessible names', () => {
  it('keeps the series highlighted across the label and Hide', () => {
    const onHover = mock();
    const onHoverEnd = mock();
    render({ isActive: true, onHover, onHoverEnd, onRemove: mock() });
    const hide = container.querySelector('[data-legend-remove]')!;
    const label = container.querySelector('label')!;
    move(document.body, hide);
    expect(onHover).toHaveBeenCalledWith('h100');
    move(hide, label);
    move(label, hide);
    expect(onHover).toHaveBeenCalledTimes(1);
    expect(onHoverEnd).not.toHaveBeenCalled();
    move(hide, document.body);
    expect(onHoverEnd).toHaveBeenCalledTimes(1);
  });

  it.each(['[data-legend-remove]', 'input'])(
    'ends the hover when %s hides the series',
    (control) => {
      const onHoverEnd = mock();
      render({ isActive: true, onHover: mock(), onHoverEnd, onRemove: mock() });
      const target = container.querySelector<HTMLElement>(control)!;
      move(document.body, target);
      act(() => target.click());
      expect(onHoverEnd).toHaveBeenCalledTimes(1);
    },
  );

  it('keeps hide and points outside the label and returns focus before hide disappears', () => {
    const onClick = mock();
    const onRemove = mock();
    const onShowPoints = mock();
    const input = render({ isActive: true, onClick, onRemove, onShowPoints });
    const hide = container.querySelector<HTMLButtonElement>('button[data-legend-remove]')!;
    const points = container.querySelector<HTMLButtonElement>(
      '[data-testid="legend-points-h100"]',
    )!;
    expect(container.querySelector('label :is(button, [role="button"])')).toBeNull();
    expect(hide.tabIndex).toBe(0);
    expect(points.tabIndex).toBe(0);
    act(() => points.click());
    expect(onShowPoints).toHaveBeenCalledWith('h100');
    expect(onRemove).not.toHaveBeenCalled();
    hide.focus();
    act(() => hide.click());
    expect(document.activeElement).toBe(input);
    expect(onRemove).toHaveBeenCalledWith('h100');
    expect(onClick).not.toHaveBeenCalled();
    render({ isActive: false, onClick, onRemove, onShowPoints });
    expect(container.querySelector('[data-legend-remove]')).toBeNull();
    expect(document.activeElement).toBe(input);
  });

  it('names the checkbox by its visible label alone when no other name is given', () => {
    const input = render({ isActive: true, onRemove: () => undefined });
    expect(input.hasAttribute('aria-label')).toBe(false);
    expect(container.querySelector('label')!.textContent).toBe('H100');
    expect(container.querySelector('button[data-legend-remove]')!.getAttribute('aria-label')).toBe(
      'Hide H100',
    );
  });

  it('says that clicking a name hides the other series, only while others are visible', () => {
    render({ isActive: true, onRemove: () => undefined });
    expect(nameTooltip()).toBe('Show only H100');
    render({ isActive: true });
    expect(nameTooltip()).toBe('');
    render({ isActive: false, onRemove: () => undefined });
    expect(nameTooltip()).toBe('');
    locale = 'zh';
    render({ isActive: true, onRemove: () => undefined });
    expect(nameTooltip()).toBe('只显示 H100');
  });

  it('reads the given name on the checkbox and on its controls, and keeps the visible label', () => {
    const input = render({
      isActive: true,
      label: 'bf16',
      accessibleLabel: 'bf16, 1 NeuronCore',
      onRemove: () => undefined,
      onShowPoints: () => undefined,
    });
    expect(input.getAttribute('aria-label')).toBe('bf16, 1 NeuronCore');
    expect(container.querySelector('label')!.textContent).toBe('bf16');
    expect(container.querySelector('button[data-legend-remove]')!.getAttribute('aria-label')).toBe(
      'Hide bf16, 1 NeuronCore',
    );
    expect(
      container.querySelector('[data-testid="legend-points-h100"]')!.getAttribute('aria-label'),
    ).toContain('bf16, 1 NeuronCore');
  });
});

it('opts into Chinese spacing, conditional hide instructions and font measurement together', () => {
  locale = 'zh';
  const useFontsVersion = mock(() => 0);
  mock.module('@/lib/d3-chart/dynamic-margins', () => ({
    useFontsVersion,
    measureTextWidth: () => 10,
  }));
  const props = { isActive: true, onRemove: () => {} };
  render(props);
  expect(useFontsVersion).not.toHaveBeenCalled();
  const hide = () => container.querySelector('button')!;
  expect(hide().title).toBe('隐藏H100');
  expect(hide().getAttribute('aria-label')).toBe('隐藏H100');
  const oneLine = { dense: false, fallback: 'H100', id: '#1' };
  render({ ...props, oneLine });
  expect(useFontsVersion).toHaveBeenCalled();
  expect(hide().title).toBe('隐藏 H100');
  expect(hide().getAttribute('aria-label')).toBe('隐藏 H100');
  render({ isActive: true, oneLine });
  expect(hide()).toBeNull();
  expect(container.textContent).toContain('显示多个序列时');
});

it('measures compact labels on resize and preserves topology, accessible and exported names', () => {
  const Observer = globalThis.ResizeObserver;
  let resize: () => void;
  globalThis.ResizeObserver = class {
    constructor(callback: () => void) {
      resize = callback;
    }
    observe() {}
    unobserve() {}
    disconnect() {}
  } as unknown as typeof ResizeObserver;
  mock.module('@/lib/d3-chart/dynamic-margins', () => ({
    measureTextWidth: (s: string) => s.length * 8,
    useFontsVersion: () => 0,
  }));
  try {
    const full = 'H200 · DeepEP V2 · EP8 · Normal · Decode · BF16 · DeepSeek V4 Pro';
    const title = `${full} · 1×8 · NVLink`;
    const label = 'H200 · DeepEP V2 · Normal';
    const input = render({
      label,
      title,
      isLegendExpanded: false,
      sidebarMode: true,
      accessibleLabel: full,
      oneLine: { dense: false, fallback: 'DeepEP V2 #2', id: '#2' },
    });
    const slot = container.querySelector<HTMLElement>('[data-export-label]')!;
    expect(slot.closest('label')!.title).toBe(title);
    for (const [width, shown] of [
      [140, 'DeepEP V2 #2'],
      [30, '#2'],
      [300, label],
    ] as const) {
      Object.defineProperty(slot, 'clientWidth', { configurable: true, value: width });
      act(resize!);
      expect(slot.textContent).toBe(shown);
      expect(input.getAttribute('aria-label')).toContain(full);
      const clone = container.cloneNode(true) as HTMLElement;
      restoreLegendLabelsForExport(clone);
      expect(clone.querySelector('label')!.textContent).toBe(full);
      expect(slot.textContent).toBe(shown);
    }
  } finally {
    globalThis.ResizeObserver = Observer;
  }
});
