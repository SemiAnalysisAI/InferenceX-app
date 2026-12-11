// @test-environment jsdom

import React, { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it, mock } from 'bun:test';

import PowerBreakdownReadout from '@/components/inference/ui/PowerBreakdownReadout';

mock.module('@/lib/i18n/use-locale', () => ({ useLocale: () => 'en' }));

type ReadoutProps = React.ComponentProps<typeof PowerBreakdownReadout>;

let container: HTMLDivElement;
let root: Root;

beforeEach(() => {
  (globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
  container = document.createElement('div');
  document.body.append(container);
  root = createRoot(container);
});

afterEach(() => {
  act(() => root.unmount());
  container.remove();
});

const render = (props: Partial<ReadoutProps>) =>
  act(() =>
    root.render(
      <PowerBreakdownReadout
        series={{ categories: [] } as unknown as ReadoutProps['series']}
        entry={{ totalWattsPerGpu: 640, concurrency: 1 } as unknown as ReadoutProps['entry']}
        at="4 GPUs"
        color="#000"
        includeFacility
        source="compared"
        highlight={null}
        onTogglePin={() => {}}
        {...props}
      />,
    ),
  );

const basis = () =>
  container.querySelector<HTMLElement>(
    '[data-testid="power-breakdown-readout-total"] [data-testid="power-basis-pill"]',
  )?.dataset.basis;

describe('PowerBreakdownReadout total basis', () => {
  it('tags a token stack with the boundary it counts', () => {
    render({});
    expect(basis()).toBe('facility');
    render({ includeFacility: false });
    expect(basis()).toBe('it');
  });

  it('tags a video stack GPU, whatever the facility setting, since it measures boards only', () => {
    render({ gpuOnly: true });
    expect(basis()).toBe('gpu');
  });
});
