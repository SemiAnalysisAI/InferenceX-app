// @test-environment jsdom
import { describe, expect, it } from 'bun:test';
import { act, createRef } from 'react';

import { Model } from '@/lib/catalog/data-mappings';
import { $, $$, click, get, render } from '@/test/dom';
import { stubGlobal, unstubAllGlobals } from '@/test/helpers';

import type { ProfitEstimatorRow } from './profit-estimator';
import { ProfitAssumptions } from './ProfitAssumptions';
import { leadingProfitRow, ProfitSummary, ProfitSummarySkeleton } from './ProfitSummary';

const current: ProfitEstimatorRow = {
  hwKey: 'b200_vllm',
  resultKey: 'b200_vllm',
  gpuHours: 1,
  revenuePerGpuHour: 10,
  revenue: 6,
  tco: 3,
  grossMargin: 3,
  labCut: 1.5,
  profit: 1.5,
};

const props = {
  row: current,
  basis: 'chip-hour',
  hardwareConfig: {},
  precision: 'fp4',
  model: Model.Kimi_K3,
  utilization: 60,
  percentile: 'P90',
  target: 60,
  locale: 'en',
} as const;

describe('leadingProfitRow', () => {
  it('compares the current bars even when a historic bar leads and power pairs are unsorted', () => {
    const dated = { ...current, date: '2026-09-19~r8', profit: 8 };
    const paired = { ...current, resultKey: 'b200_vllm__modeled', profit: 2.5 };
    const visible = [dated, current, paired];
    expect(leadingProfitRow(visible)).toBe(paired);
    expect(visible).toEqual([dated, current, paired]);
    expect(leadingProfitRow([dated, current])).toBe(current);
    expect(leadingProfitRow([dated])).toBeUndefined();
    expect(leadingProfitRow([])).toBeUndefined();
  });

  it('excludes invalid amounts, chooses the smallest loss and keeps chart order for ties', () => {
    const first = { ...current, profit: -2 };
    expect(
      leadingProfitRow([
        { ...current, profit: Number.NaN },
        { ...current, revenue: Infinity },
        { ...current, tco: Number.NaN },
        { ...current, labCut: -1 },
        { ...current, tco: Number.MAX_VALUE, labCut: Number.MAX_VALUE },
        { ...current, profit: -5 },
        first,
        { ...first, resultKey: 'another' },
      ]),
    ).toBe(first);
  });
});

describe('ProfitSummary', () => {
  it('reserves the revenue strip and prices while the current estimate loads', () => {
    const { container } = render(<ProfitSummarySkeleton />);
    expect(container.firstElementChild?.getAttribute('aria-hidden')).toBe('true');
    expect($$('[data-slot="stat"]')).toHaveLength(6);
    expect($('[data-testid="profit-amount"]')).toBeNull();
    expect(container.textContent).toBe('');
  });

  it('reconciles compute, the license fee and operator profit to revenue at the target', () => {
    const { container } = render(<ProfitSummary {...props} />);
    expect(get('[data-testid="profit-amount"]').textContent).toBe('$1.50');
    for (const text of [
      'per GPU-hour',
      'Profit margin',
      'B200',
      'FP4',
      'Kimi K3',
      'P90 target 60',
    ]) {
      expect(container.textContent).toContain(text);
    }
    expect(container.textContent).toContain('60% utilization');
    expect(get('[data-testid="profit-margin"]').textContent).toBe('25.0%');
    expect($$('[data-testid="profit-breakdown"] dd').map((node) => node.textContent)).toEqual([
      '$6.00',
      '$3.00',
      '$1.50',
      '$1.50',
    ]);
    expect($$('[data-testid="profit-breakdown"] dt').map((node) => node.textContent)).toEqual([
      'Revenue · 60% utilization',
      'Compute',
      'License fee',
      'Profit',
    ]);
    expect(
      $$('[data-estimate-part]').map((node) => [
        node.dataset.estimatePart,
        node.getAttribute('x'),
        node.getAttribute('width'),
      ]),
    ).toEqual([
      ['tco', '0%', '50%'],
      ['labCut', '50%', '25%'],
      ['profit', '75%', '25%'],
    ]);
    expect(get('[data-testid="profit-boundary"]').getAttribute('x1')).toBe('75%');
  });

  it('keeps sub-percent amounts and matches the three swatches to their own amounts', () => {
    const row = {
      ...current,
      revenue: 128,
      tco: 48.5,
      grossMargin: 79.5,
      labCut: 79.25,
      profit: 0.25,
    };
    render(<ProfitSummary {...props} row={row} />);
    const profit = get('[data-estimate-part="profit"]');
    expect(profit.getAttribute('x')).toBe('99.8046875%');
    expect(profit.getAttribute('width')).toBe('0.1953125%');
    expect(get('[data-testid="profit-boundary"]').getAttribute('x1')).toBe('99.8046875%');
    const keys = $$('[data-testid="profit-breakdown"] dt rect');
    for (const [index, part] of ['tco', 'labCut', 'profit'].entries()) {
      const bar = get(`[data-estimate-part="${part}"]`);
      for (const attribute of ['fill', 'fill-opacity']) {
        expect(bar.getAttribute(attribute)).not.toBeNull();
        expect(bar.getAttribute(attribute)).toBe(keys[index]!.getAttribute(attribute));
      }
    }
  });

  it('uses the selected GW-year basis on both the headline and the entire breakdown', () => {
    const row = {
      ...current,
      revenue: 6e9,
      tco: 3e9,
      grossMargin: 3e9,
      labCut: 1.5e9,
      profit: 1.5e9,
    };
    render(<ProfitSummary {...props} row={row} basis="gw-year" />);
    expect(get('[data-testid="profit-amount"]').textContent).toBe('$1.5B');
    expect(get('[data-testid="profit-margin"]').textContent).toBe('25.0%');
    expect($$('[data-testid="profit-breakdown"] dd').map((node) => node.textContent)).toEqual([
      '$6.0B',
      '$3.0B',
      '$1.5B',
      '$1.5B',
    ]);
  });

  it('draws a loss over the uncovered costs without adding it to total expenses', () => {
    const row = { ...current, tco: 6.5, grossMargin: -0.5, profit: -2 };
    const { container } = render(<ProfitSummary {...props} row={row} />);
    expect(get('[data-estimate-part="tco"]').getAttribute('width')).toBe('81.25%');
    expect(get('[data-estimate-part="labCut"]').getAttribute('width')).toBe('18.75%');
    const loss = get('[data-estimate-part="loss"]');
    expect(loss.getAttribute('width')).toBe('25%');
    expect(loss.getAttribute('x')).toBe('75%');
    expect(loss.getAttribute('fill')).toBe(`url(#${get('pattern').id})`);
    expect(get('[data-testid="profit-boundary"]').getAttribute('x1')).toBe('75%');
    expect(get('[data-testid="profit-margin"]').textContent).toBe('-33.3%');
    expect(get('[data-testid="profit-breakdown"]').textContent).toContain('Loss');
    expect($$('[data-testid="profit-breakdown"] dd').at(-1)?.textContent).toBe('−$2.00');
    expect($('[data-estimate-part="profit"]')).toBeNull();
    expect($('linearGradient[id$="-copper"]')).toBeNull();
    expect(container.textContent).toContain('Hatching marks costs above revenue.');
  });

  it('labels a preview next to its chip and leaves zero-width parts out at break-even', () => {
    const row = {
      ...current,
      hwKey: 'vr200_dynamo-vllm',
      tco: 6,
      grossMargin: 0,
      labCut: 0,
      profit: 0,
    };
    const { container } = render(<ProfitSummary {...props} row={row} />);
    expect(container.textContent).toContain('Break-even');
    expect(container.textContent).toContain('Vera Rubin NVL72');
    expect(container.textContent).toContain('Dynamo vLLM · FP4');
    const preview = get('[role="note"]');
    expect(preview.textContent).toBe('(Preview)');
    expect(preview.parentElement!.textContent).toContain('Vera Rubin NVL72');
    expect(preview.parentElement!.textContent).not.toContain('Dynamo');
    expect($$('[data-estimate-part]')).toHaveLength(1);
    expect(get('[data-estimate-part="tco"]').getAttribute('width')).toBe('100%');
    expect($('[data-testid="profit-boundary"]')).toBeNull();
    expect(get('[data-testid="profit-margin"]').textContent).toBe('0.0%');
  });

  it('names a loss even without color, omits undefined margin and carries the power label', () => {
    const loss = {
      ...current,
      revenue: 0,
      tco: 2e9,
      labCut: 0,
      profit: -2e9,
      precision: 'fp8',
      powerLabel: '整机外推',
    };
    const { container } = render(
      <ProfitSummary {...props} row={loss} basis="gw-year" locale="zh" utilization={0} />,
    );
    expect(get('[data-testid="profit-amount"]').textContent).toBe('−$2.0B');
    for (const text of ['亏损', '每吉瓦年', 'FP8', '整机外推']) {
      expect(container.textContent).toContain(text);
    }
    expect(container.textContent).not.toContain('利润率');
    expect(container.textContent).not.toContain('FP4');
    expect(container.textContent).toContain('无收入');
    expect(get('[data-estimate-part="loss"]').getAttribute('width')).toBe('100%');
    expect(get('[data-estimate-part="loss"]').getAttribute('x')).toBe('0%');
  });

  it('leaves an empty scale when both spend and revenue are zero', () => {
    const row = { ...current, revenue: 0, tco: 0, labCut: 0, grossMargin: 0, profit: 0 };
    const { container } = render(<ProfitSummary {...props} row={row} />);
    expect(container.textContent).toContain('No revenue');
    expect($('[data-testid="profit-margin"]')).toBeNull();
    expect($$('[data-estimate-part]')).toHaveLength(0);
    expect(container.innerHTML).not.toMatch(/NaN|Infinity/u);
  });

  it('never labels a non-finite result as a break-even estimate', () => {
    const row = { ...current, profit: Number.NaN };
    render(<ProfitSummary {...props} row={row} />);
    expect(get('[role="status"]').textContent).toBe('Estimate unavailable');
    expect($('[data-testid="profit-amount"]')).toBeNull();
    expect($('svg')).toBeNull();
  });

  it('keeps a large negative margin readable and does not print infinite percentages', () => {
    const row = { ...current, revenue: 1, tco: 1001, labCut: 0, grossMargin: -1000, profit: -1000 };
    const { container, rerender } = render(<ProfitSummary {...props} row={row} />);
    expect(get('[data-testid="profit-margin"]').textContent).toBe('-100000.0%');
    expect(get('[data-testid="profit-margin"]').closest('dl')?.dataset.longMargin).toBe('true');
    rerender(<ProfitSummary {...props} row={{ ...row, revenue: Number.MIN_VALUE }} />);
    expect(container.innerHTML).not.toMatch(/NaN|Infinity/u);
  });
});

it('carries the current amount into the open editor only when the estimate is offscreen', () => {
  let notify!: (visible: boolean) => void;
  class Observer extends IntersectionObserver {
    constructor(callback: IntersectionObserverCallback) {
      super(callback);
      notify = (visible) => {
        const entry = {
          isIntersecting: visible,
          boundingClientRect: { bottom: visible ? 100 : -20 },
        } as IntersectionObserverEntry;
        act(() => callback([entry], this));
      };
    }
  }
  stubGlobal('IntersectionObserver', Observer);
  try {
    const summaryRef = createRef<HTMLDivElement>();
    const editor = (estimate: string) => (
      <>
        <div tabIndex={-1} ref={summaryRef} />
        <ProfitAssumptions
          locale="en"
          costTier="Rental"
          priceSource="OpenRouter"
          summaryRef={summaryRef}
          changed={1}
          estimate={estimate}
        >
          <input aria-label="Cost" />
        </ProfitAssumptions>
      </>
    );
    const { rerender } = render(editor('$1.50 · Per GPU-hour'));
    const trigger = get('[data-testid="profit-secondary-controls"] > button');
    click(trigger);
    notify(true);
    expect(trigger.textContent).not.toContain('$1.50');
    notify(false);
    expect(trigger.textContent).toContain('$1.50 · Per GPU-hour');
    rerender(editor('−$2.00 · Per GPU-hour'));
    expect(trigger.textContent).toContain('−$2.00 · Per GPU-hour');
    click(trigger);
    expect(document.activeElement).toBe(summaryRef.current!);
    expect(trigger.textContent).toContain('Rental · OpenRouter');
  } finally {
    unstubAllGlobals();
  }
});

it('returns focus to the estimate while preserving edits in the assumptions editor', () => {
  const summaryRef = createRef<HTMLDivElement>();
  render(
    <>
      <div tabIndex={-1} ref={summaryRef} />
      <ProfitAssumptions
        locale="en"
        costTier="Rental"
        priceSource="OpenRouter"
        summaryRef={summaryRef}
        changed={1}
      >
        <input aria-label="Price" defaultValue="3" />
      </ProfitAssumptions>
    </>,
  );
  const trigger = get('[data-testid="profit-secondary-controls"] > button');
  expect(trigger.getAttribute('aria-expanded')).toBe('false');
  expect(trigger.textContent).toContain('Rental · OpenRouter');
  click(trigger);
  expect(trigger.getAttribute('aria-expanded')).toBe('true');
  const panel = get(`[id="${trigger.getAttribute('aria-controls')}"]`);
  get<HTMLInputElement>('input', panel).value = '7';
  click(get('button', panel));
  expect(document.activeElement).toBe(summaryRef.current!);
  expect(trigger.getAttribute('aria-expanded')).toBe('false');
  click(trigger);
  expect(get<HTMLInputElement>('input', panel).value).toBe('7');
});
