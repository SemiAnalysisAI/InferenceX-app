// @test-environment jsdom
import { act } from 'react';
import { createRoot } from 'react-dom/client';
import { afterEach, beforeEach, expect, it, mock, vi } from 'bun:test';

import type { D3ChartProps } from '@/lib/d3-chart/D3Chart';
import { advanceTimersByTime, useFakeTimers, useRealTimers } from '@/test/helpers';

import type { ComparisonModel } from '../compare/model';
import { OpxChart } from './kit';

let tooltip: D3ChartProps<number>['tooltip'];
mock.module('@/lib/d3-chart/D3Chart', () => ({
  D3Chart: (props: D3ChartProps<number>) => {
    tooltip = props.tooltip;
    return null;
  },
}));
mock.module('@/components/ui/lazy-chart-buttons', () => ({ ChartButtons: () => null }));

declare global {
  var IS_REACT_ACT_ENVIRONMENT: boolean;
}
globalThis.IS_REACT_ACT_ENVIRONMENT = true;

const sel = { attr: () => sel } as never;

beforeEach(() => useFakeTimers());
afterEach(() => useRealTimers());

function mount(preview: (caseIndex: number) => void) {
  const root = createRoot(document.createElement('div'));
  act(() =>
    root.render(
      <OpxChart<number>
        chartId="opx-test"
        data={[]}
        csv={{ headers: [], row: () => [] }}
        tooltip={{ rulerType: 'none', content: () => '' } as never}
        inspect={{ model: { preview } as unknown as ComparisonModel, caseOf: (d) => d }}
        {...({} as Omit<D3ChartProps<number>, 'chartId' | 'data' | 'tooltip'>)}
      />,
    ),
  );
  return root;
}

it('prefetches a case only once the pointer rests on it, never for points it passes over', () => {
  const preview = vi.fn();
  const root = mount(preview);

  for (const d of [1, 2, 3]) {
    tooltip!.onHoverStart!(sel, d);
    advanceTimersByTime(20);
    tooltip!.onHoverEnd!(sel, d);
  }
  tooltip!.onHoverStart!(sel, 4);
  tooltip!.onHoverEnd!(sel, 4);
  advanceTimersByTime(1000);
  expect(preview).not.toHaveBeenCalled();

  tooltip!.onHoverStart!(sel, 5);
  advanceTimersByTime(1000);
  expect(preview.mock.calls).toEqual([[5]]);
  act(() => root.unmount());
});

it('does not prefetch a hovered case once the chart has closed', () => {
  const preview = vi.fn();
  const root = mount(preview);
  tooltip!.onHoverStart!(sel, 1);
  act(() => root.unmount());
  advanceTimersByTime(1000);
  expect(preview).not.toHaveBeenCalled();
});
