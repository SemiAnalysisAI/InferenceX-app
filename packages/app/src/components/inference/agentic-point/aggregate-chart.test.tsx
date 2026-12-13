// @test-environment jsdom
import { afterAll, beforeAll, expect, it } from 'bun:test';

import { focus, get, press, render } from '@/test/dom';
import { stubGlobal, unstubAllGlobals } from '@/test/helpers';

import { AggregateChart } from './aggregate-chart';

beforeAll(() => {
  stubGlobal(
    'OffscreenCanvas',
    class {
      getContext() {
        return { font: '', measureText: (text: string) => ({ width: text.length * 6 }) };
      }
    },
  );
});
afterAll(() => unstubAllGlobals());

it('announces each configuration, including gaps in the percentile data', () => {
  render(
    <AggregateChart
      unit="ms"
      points={[
        { label: 'Batch 1', values: { p50: 12 } },
        { label: 'Batch 2', values: {} },
        { label: 'Batch 4', values: { p99: 30 } },
      ]}
    />,
  );
  const slider = get('[role="slider"]');
  expect(slider.getAttribute('aria-label')).toBe('Percentiles by configuration (ms)');
  focus(slider);
  expect(slider.getAttribute('aria-valuetext')).toContain('P50: 12');
  press('ArrowRight', slider);
  expect(slider.getAttribute('aria-valuetext')).toContain('Batch 2');
  expect(slider.getAttribute('aria-valuetext')).toContain('Unavailable');
  expect(get('[role="tooltip"]').textContent).toContain('Unavailable');
  press('ArrowRight', slider);
  expect(slider.getAttribute('aria-valuetext')).toContain('P99: 30');
});
