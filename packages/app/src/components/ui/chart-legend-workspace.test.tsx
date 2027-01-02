// @test-environment jsdom
import { PathnameContext } from 'next/dist/shared/lib/hooks-client-context.shared-runtime';
import { act, useState } from 'react';
import { expect, it, vi } from 'bun:test';

import { NUDGE_SLOTS, setInlineNudge } from '@/lib/nudges/inline-slot';
import { NUDGE_REGISTRY } from '@/lib/nudges/registry';
import { $, $$, blur, click, focus, get, isVisible, render, setViewport } from '@/test/dom';
import ChartLegend from './chart-legend';

const display = '[data-testid="legend-display-toggle"]';
const series = '[data-testid="legend-series-toggle"]';
const ids = (selector: string) => $$(selector).map((input) => input.id);

it('shows the compared series in readout order and keeps every active series available', () => {
  setViewport(393, 852);
  const keys = ['B300', 'GB300', 'H100', 'B200', 'MI355X', 'MI325X'];
  render(
    <ChartLegend
      variant="workspace"
      isLegendExpanded
      onExpandedChange={() => {}}
      prioritySeries={['MI355X', 'B200', 'H100']}
      legendItems={keys.map((hw) => ({
        name: hw,
        hw,
        label: hw,
        isActive: hw !== 'H100',
        color: '#203040',
        onClick: () => {},
      }))}
    />,
  );
  expect(ids('[data-series-state]:not([data-series-tail]) input')).toEqual([
    'checkbox-MI355X',
    'checkbox-B200',
    'checkbox-B300',
  ]);
  expect(ids('[data-series-state="active"] input')).toHaveLength(5);
  expect(ids('[data-series-state="hidden"] input')).toEqual(['checkbox-H100']);
});

it('links each count to its own table and highlights the focused series until focus leaves the row', () => {
  const onPoints = vi.fn();
  const onHover = vi.fn();
  const onHoverEnd = vi.fn();
  render(
    <ChartLegend
      variant="workspace"
      isLegendExpanded
      onExpandedChange={() => {}}
      onItemHover={onHover}
      onItemHoverEnd={onHoverEnd}
      legendItems={[
        {
          name: 'MI355X',
          hw: 'mi355x_vllm',
          label: 'MI355X (vLLM)',
          seriesName: 'MI355X',
          color: '#007866',
          isActive: true,
          pointCount: 24,
          onShowPoints: onPoints,
          onClick: () => {},
        },
      ]}
    />,
  );
  const points = get('[data-testid="legend-points-mi355x_vllm"]');
  expect(points.textContent).toBe('24');
  expect(points.getAttribute('aria-label')).toBe('View 24 points for MI355X (vLLM)');
  expect(get('[data-series-engine]').textContent).toContain('vLLM');
  focus(get('#checkbox-mi355x_vllm'));
  expect(onHover).toHaveBeenCalledWith('mi355x_vllm');
  focus(points);
  expect(onHoverEnd).not.toHaveBeenCalled();
  blur(points);
  expect(onHoverEnd).toHaveBeenCalledTimes(1);
  click(points);
  expect(onPoints).toHaveBeenCalledWith('mi355x_vllm');
});

function Legend({ onRemove }: { onRemove: (id: string) => void }) {
  const [expanded, setExpanded] = useState(true);
  const [labels, setLabels] = useState(false);
  return (
    <ChartLegend
      variant="workspace"
      isLegendExpanded={expanded}
      onExpandedChange={setExpanded}
      onItemRemove={onRemove}
      legendItems={['overlay-run-17', 'B200', 'H100', 'MI300X'].map((hw) => ({
        name: hw,
        hw,
        label: hw,
        isActive: hw !== 'H100',
        color: '#006e60',
        onClick: () => {},
      }))}
      switches={[
        {
          id: 'test-labels',
          label: 'Line Labels',
          advanced: true,
          checked: labels,
          onCheckedChange: setLabels,
        },
      ]}
    />
  );
}

it('keeps the original filter-hint dismissal and the independent gradient action', () => {
  const slot = NUDGE_SLOTS.inferenceLegend;
  const onDismiss = vi.fn();
  const onAction = vi.fn();
  const show = (id: string) =>
    act(() =>
      setInlineNudge(slot, {
        def: NUDGE_REGISTRY.find((nudge) => nudge.id === id)!,
        onDismiss,
        onAction,
      }),
    );
  render(<Legend onRemove={vi.fn()} />);
  try {
    show('filter-hint');
    const hint = get('[data-testid="filter-hint-nudge"]');
    expect(hint.textContent).toBe('Select a series to isolate it');
    click(get('button', hint));
    expect(onDismiss).toHaveBeenCalledTimes(1);
    show('gradient-label');
    expect($('[data-testid="filter-hint-nudge"]')).toBeNull();
    click(get('[data-testid="gradient-label-nudge"] button:not([aria-label])'));
    expect(onAction).toHaveBeenCalledTimes(1);
  } finally {
    act(() => setInlineNudge(slot, null));
  }
});

it('keeps hidden options and the series preview independent from the selected data', () => {
  setViewport(393, 852);
  const remove = vi.fn();
  render(<Legend onRemove={remove} />);
  expect(get('[data-testid="legend-toolbar"]').textContent).toContain('3 of 4 series visible');
  expect(get(series).getAttribute('aria-expanded')).toBe('false');
  expect(get(display).getAttribute('aria-expanded')).toBe('false');
  expect(get('[data-series-tail] input').id).toBe('checkbox-H100');
  expect($$('[data-series-state="active"]')).toHaveLength(3);
  expect(get('[data-series-state="hidden"] input').id).toBe('checkbox-H100');
  expect(get('[data-series-tail] [data-testid="legend-hidden-heading"]').textContent).toBe(
    '1 hidden series',
  );
  click(get('[data-legend-remove][aria-label="Hide overlay-run-17"]'));
  expect(remove).toHaveBeenCalledWith('overlay-run-17');
  click(get(series));
  expect($('[data-preview]')).toBeNull();
  click(get(display));
  click(get('[data-testid="legend-advanced-toggle"]'));
  click(get('label[for="test-labels"]'));
  expect(get('#test-labels').getAttribute('aria-checked')).toBe('true');
  click(get(display));
  expect(isVisible(get('#test-labels'))).toBe(false);
  expect(get(display).textContent).toContain('Line Labels');
  expect(get(series).getAttribute('aria-expanded')).toBe('true');
  expect($$('ul input:checked')).toHaveLength(3);
});

it('distinguishes software on the same accelerator and preserves access to blocked point tables', () => {
  const onShowPoints = vi.fn();
  const onClick = vi.fn();
  const items = ['Dynamo TileRT', 'TileRT', 'SGLang'].map((engine, index) => ({
    name: `GB300 NVL72 (${engine})`,
    label: `GB300 NVL72 (${engine})`,
    seriesName: 'GB300 NVL72',
    hw: `gb300-${index}`,
    isActive: index === 0,
    blockedReason: index === 2 ? 'Aggregated run' : undefined,
    color: '#006e60',
    pointCount: 5,
    onShowPoints,
    onClick,
  }));
  render(
    <ChartLegend
      variant="workspace"
      isLegendExpanded
      onExpandedChange={() => {}}
      legendItems={items}
    />,
  );
  expect(get('[data-series-state="active"] [data-series-engine]').textContent).toContain(
    'Dynamo TileRT',
  );
  expect(get('[data-series-state="hidden"] [data-series-engine]').textContent).toBe('(TileRT)');
  expect(get('[data-testid="legend-hidden-heading"]').textContent).toBe('2 hidden series');
  click(get('[data-series-state="hidden"] label'));
  expect(onClick).toHaveBeenCalledWith('gb300-1');
  const blocked = get('[data-series-state="blocked"] input');
  expect(blocked.getAttribute('aria-disabled')).toBe('true');
  expect(get(`#${blocked.getAttribute('aria-describedby')}`).textContent).toBe('Aggregated run');
  click(get('[data-testid="legend-points-gb300-2"]'));
  expect(onShowPoints).toHaveBeenCalledWith('gb300-2');
});

it('keeps mixed dates chronological without a misleading hidden section', () => {
  const dates = ['2026-12-01', '2026-12-02', '2026-12-03'];
  render(
    <ChartLegend
      variant="workspace"
      isLegendExpanded
      disableActiveSort
      onExpandedChange={() => {}}
      legendItems={dates.map((date, index) => ({
        name: date,
        label: date,
        color: '#006e60',
        isActive: index !== 1,
        onClick: () => {},
      }))}
    />,
  );
  expect($$('li input').map((input) => input.id)).toEqual(dates.map((date) => `checkbox-${date}`));
  expect($('[data-testid="legend-hidden-heading"]')).toBeNull();
});

it('shows desktop controls in Chinese and preserves keyboard focus across legend collapse', () => {
  setViewport(1440, 960);
  render(
    <PathnameContext.Provider value="/zh/infx/inference">
      <Legend onRemove={vi.fn()} />
    </PathnameContext.Provider>,
  );
  expect($(series)).toBeNull();
  expect(get(display).textContent).toContain('显示设置');
  expect(get('[data-testid="legend-hidden-heading"]').textContent).toBe('已隐藏 1 个系列');
  expect(get(display).getAttribute('aria-expanded')).toBe('true');
  click(get('[data-testid="legend-close-button"]'));
  expect(document.activeElement).toBe(get('[data-testid="legend-open-button"]'));
  click(get('[data-testid="legend-open-button"]'));
  expect(document.activeElement).toBe(get('[data-testid="legend-close-button"]'));
  setViewport(320, 720);
  expect(get(series).textContent).toContain('查看全部 4 个系列');
  expect(get(display).getAttribute('aria-expanded')).toBe('false');
});
