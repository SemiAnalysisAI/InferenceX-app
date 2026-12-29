// @test-environment jsdom
import React, { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it, mock, vi } from 'bun:test';
import { type } from '@/test/dom';
import { settle } from '@/test/helpers';

import { MultiSelect } from '@/components/ui/multi-select';

mock.module('next/navigation', () => ({ usePathname: () => '/infx/inference' }));
mock.module('@/lib/analytics/analytics', () => ({ track: vi.fn() }));

declare global {
  var IS_REACT_ACT_ENVIRONMENT: boolean;
}
globalThis.IS_REACT_ACT_ENVIRONMENT = true;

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

it('uses commas on Chinese pages unless the caller selects a separator', () => {
  mock.module('next/navigation', () => ({ usePathname: () => '/zh/infx/inference' }));
  try {
    const currentRoot = root;
    for (const selectionSeparator of [undefined, '、']) {
      for (const plainSelectedText of [true, false]) {
        act(() =>
          currentRoot.render(
            <MultiSelect
              options={[
                { value: 'fp8', label: 'FP8' },
                { value: 'bf16', label: 'BF16' },
              ]}
              value={['fp8', 'bf16']}
              onChange={() => {}}
              plainSelectedText={plainSelectedText}
              wrapSelectedChips={false}
              selectionSeparator={selectionSeparator}
            />,
          ),
        );
        const slot = container.querySelector('[data-slot="select-values"]')!;
        const trigger = plainSelectedText ? slot.querySelector('[title]')! : slot;
        expect(trigger.getAttribute('title')).toBe(selectionSeparator ? 'FP8、BF16' : 'FP8, BF16');
      }
    }
  } finally {
    mock.module('next/navigation', () => ({ usePathname: () => '/infx/inference' }));
  }
});

it('finds an option by its keywords', () => {
  act(() =>
    root.render(
      <MultiSelect
        open
        options={[
          { value: 'b200_vllm', label: 'B200 (vLLM)', keywords: "NVIDIA 'Blackwell' B200 vLLM" },
          { value: 'mi355x_vllm', label: 'MI355X (vLLM)', keywords: "AMD 'CDNA 4' MI355X vLLM" },
        ]}
      />,
    ),
  );
  type(container.querySelector('input')!, 'amd vllm');
  const options = [...container.querySelectorAll('[role="option"]')];
  expect(options.map((option) => option.textContent)).toEqual(['MI355X (vLLM)']);
});

function Chart({ precisions, pending }: { precisions: string[]; pending: Promise<void> }) {
  if (precisions.includes('fp4')) React.use(pending);
  return <p data-testid="chart">{precisions.join(',')}</p>;
}

function Page({ pending }: { pending: Promise<void> }) {
  const [precisions, setPrecisions] = React.useState(['fp8']);
  return (
    <>
      <MultiSelect
        options={[
          { value: 'fp4', label: 'FP4' },
          { value: 'fp8', label: 'FP8' },
        ]}
        value={precisions}
        onChange={setPrecisions}
        triggerTestId="precision"
      />
      <React.Suspense fallback={<p data-testid="fallback" />}>
        <Chart precisions={precisions} pending={pending} />
      </React.Suspense>
    </>
  );
}

function LockedDialog({ pending }: { pending: Promise<void> }) {
  React.use(pending);
  return <p data-testid="locked" />;
}

function CostPage({ pending }: { pending: Promise<void> }) {
  const [provider, setProvider] = React.useState('hyperscaler');
  const [locked, setLocked] = React.useState(false);
  return (
    <>
      <MultiSelect
        options={[
          { value: 'hyperscaler', label: 'Hyperscaler' },
          { value: 'locked-tier', label: 'Locked Tier' },
        ]}
        value={[provider]}
        onChange={(values) => {
          if (values[0] === 'locked-tier') {
            setLocked(true);
            return false;
          }
          setProvider(values[0]);
        }}
        triggerTestId="cost"
        minSelections={1}
        maxSelections={1}
        plainSelectedText
      />
      <React.Suspense fallback={null}>
        {locked && <LockedDialog pending={pending} />}
      </React.Suspense>
    </>
  );
}

describe('MultiSelect', () => {
  it('allows removing unavailable selections but preserves the minimum and blocks adding them', () => {
    const onChange = vi.fn();
    const menu = (value: string[]) => (
      <MultiSelect
        open
        sections={[
          {
            id: 'modes',
            options: [
              { value: 'normal', label: 'Normal' },
              { value: 'll', label: 'Low-latency', disabled: true },
            ],
          },
        ]}
        value={value}
        minSelections={1}
        onChange={onChange}
      />
    );
    const renderMenu = (values: string[]) => {
      act(() => root.render(menu(values)));
      return container.querySelectorAll<HTMLButtonElement>('[role="option"]')[1];
    };
    const checked = renderMenu(['normal', 'll']);
    expect(checked.disabled).toBe(false);
    act(() => checked.click());
    expect(onChange).toHaveBeenCalledWith(['normal']);
    expect(renderMenu(['normal']).disabled).toBe(true);
    expect(renderMenu(['ll']).disabled).toBe(true);
    expect(onChange).toHaveBeenCalledTimes(1);
  });

  it('shows the pick at once and leaves what it re-renders to a transition', async () => {
    const { promise: pending, resolve: release } = Promise.withResolvers<void>();
    act(() => root.render(<Page pending={pending} />));
    const trigger = container.querySelector<HTMLButtonElement>('[data-testid="precision"]')!;
    act(() => trigger.click());
    const option = [...container.querySelectorAll<HTMLButtonElement>('[role="option"]')].find(
      (item) => item.textContent === 'FP4',
    )!;
    await act(() => option.click());
    // A synchronous update would swap the chart for its fallback while the new data loads.
    const chips = [...container.querySelectorAll('[data-slot="select-chip"]')];
    expect(chips.map((chip) => chip.textContent)).toEqual(['FP8', 'FP4']);
    expect(container.querySelector('[data-testid="fallback"]')).toBeNull();
    expect(container.querySelector('[data-testid="chart"]')?.textContent).toBe('fp8');
    release();
    await settle();
    expect(container.querySelector('[data-testid="chart"]')?.textContent).toBe('fp8,fp4');
  });

  it('never shows a pick the caller rejects, even while the rejection renders', async () => {
    const { promise: pending, resolve: release } = Promise.withResolvers<void>();
    act(() => root.render(<CostPage pending={pending} />));
    const trigger = container.querySelector<HTMLButtonElement>('[data-testid="cost"]')!;
    act(() => trigger.click());
    const option = [...container.querySelectorAll<HTMLButtonElement>('[role="option"]')].find(
      (item) => item.textContent === 'Locked Tier',
    )!;
    await act(() => option.click());
    // The locked-tier dialog is still loading, so the transition that opens it is pending.
    expect(container.querySelector('[data-testid="locked"]')).toBeNull();
    expect(trigger.textContent).toBe('Hyperscaler');
    release();
    await settle();
    expect(container.querySelector('[data-testid="locked"]')).not.toBeNull();
    expect(trigger.textContent).toBe('Hyperscaler');
  });
});
