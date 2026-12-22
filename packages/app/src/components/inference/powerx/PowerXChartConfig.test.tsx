// @test-environment jsdom

import { act } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it, vi, mock } from 'bun:test';

import { blur, click, dispatch, get, render, type } from '@/test/dom';
import { CompareAtProbe, compareAt, resetCompareAt } from '@/test/powerx-compare-at-probe';

import { POWER_PERCENT_TDP_METRIC, type PowerXSelection } from './powerx-views';

mock.module('@/lib/i18n/use-locale', () => ({ useLocale: () => 'en' }));
mock.module('@/lib/analytics/analytics', () => ({ track: vi.fn() }));
mock.module('@/hooks/useMediaQuery', () => ({
  useIsMobileViewport: () => false,
  useIsCoarsePointer: () => false,
  useMediaQuery: () => false,
}));
mock.module('@/components/inference/InferenceContext', () => ({
  useInferenceAnalyticsContext: () => ({}),
  useInferenceFilters: () => ({
    selectedModel: 'DeepSeek-V4-Pro',
    selectedScenario: '8k/1k',
    selectedPrecisions: ['fp4'],
  }),
  useInferenceData: () => ({ availableModels: [] }),
  useInferenceActions: () => ({ setSelectedModel: vi.fn() }),
}));
mock.module('@/hooks/api/use-availability', () => ({ useAvailability: () => ({}) }));

import { TooltipProvider } from '@/components/ui/tooltip';

import { PowerXSurfaceProvider } from '../ui/powerx-surface-provider';
import { PowerXChartConfig, PowerXCompareAtPicker, powerXPinFor } from './PowerXChartConfig';

const noop = () => {};
const config = (
  selection: PowerXSelection,
  role: 'all' | 'decode' = 'all',
  roleSplit = true,
  video = false,
  agenticTokenBasis?: 'total' | 'uncached',
  utilization?: { value: number; onChange: (next: number) => void; idleWindow: boolean },
) => (
  <TooltipProvider>
    <PowerXChartConfig
      selection={selection}
      onSelectionChange={noop}
      role={role}
      roleSplit={roleSplit}
      onRoleChange={noop}
      video={video}
      agenticTokenBasis={agenticTokenBasis}
      utilization={utilization}
    />
  </TooltipProvider>
);
const markup = (...args: Parameters<typeof config>) => {
  const container = document.createElement('div');
  container.innerHTML = renderToStaticMarkup(config(...args));
  return container;
};
const buttons = (container: Element, testId: string) => [
  ...container.querySelectorAll<HTMLButtonElement>(`[data-testid="${testId}"] button`),
];
const pressed = (container: Element, testId: string) =>
  buttons(container, testId)
    .filter((button) => button.getAttribute('aria-pressed') === 'true')
    .map((button) => button.textContent);

const utilizationCell = (container: Element) =>
  container.querySelector('[data-testid="powerx-utilization"]');

const facilityTotal: PowerXSelection = {
  metric: 'y_utilityModeledJPerTotalToken',
  compare: 'none',
};
const atUtilization = (value: number, idleWindow: boolean) =>
  config(facilityTotal, 'all', true, false, undefined, { value, onChange: noop, idleWindow });

describe('PowerXChartConfig', () => {
  it('offers video every boundary, with no percentile and the rated bound under Advanced', () => {
    const energy = markup({ metric: 'y_measuredKjPerClip', compare: 'none' }, 'all', false, true);
    const off = buttons(energy, 'powerx-boundary').map((button) => button.disabled);
    expect(off).toEqual([false, false, false, false]);
    expect(energy.querySelector('[data-testid="powerx-energy-per"]')).toBeNull();
    expect(energy.querySelector('[data-testid="powerx-compare-boundaries"]')).toBeNull();

    const power = markup({ metric: 'y_measuredAvgPower', compare: 'none' }, 'all', false, true);
    expect(power.querySelector('[data-testid="powerx-statistic"]')).toBeNull();

    const rated = { metric: 'y_measuredKjPerClip', compare: 'provisioned' } as const;
    const opened = markup(rated, 'all', false, true);
    expect(pressed(opened, 'powerx-compare-boundaries')).toEqual(['All-in provisioned']);
    const { container, rerender } = render(
      config({ ...rated, metric: 'y_measuredJPerTotalToken' }),
    );
    rerender(config(rated, 'all', false, true));
    expect(
      container.querySelector('[data-testid="powerx-advanced-provisioned"]')?.textContent,
    ).toBe('Provisioned Bound: All-in provisioned');
  });

  it('offers Rated Power on Power draw in W per GPU only, and names it when Advanced is closed', () => {
    const rated = { metric: 'y_itModeledWatts', compare: 'provisioned' } as const;
    const { container } = render(config(rated, 'all', false));
    expect(
      container.querySelector('[data-testid="powerx-advanced-provisioned"]')?.textContent,
    ).toBe('Rated Power: TDP & all-in');
    click(get('[data-testid="powerx-advanced-toggle"]', container));
    expect(pressed(container, 'powerx-compare-boundaries')).toEqual(['TDP & all-in']);
    const off = markup({ metric: 'y_measuredAvgPower', compare: 'none' }, 'all', false);
    expect(off.querySelector('[data-testid="powerx-advanced-provisioned"]')).toBeNull();
    const percent = { metric: POWER_PERCENT_TDP_METRIC, compare: 'provisioned' } as const;
    const tdp = render(config(percent, 'all', false)).container;
    click(get('[data-testid="powerx-advanced-toggle"]', tdp));
    expect(tdp.querySelector('[data-testid="powerx-compare-boundaries"]')).toBeNull();
  });

  it('disables the modeled boundaries when energy is per input token', () => {
    const container = markup({ metric: 'y_measuredJPerInputToken', compare: 'none' });
    expect(buttons(container, 'powerx-boundary').map((button) => button.disabled)).toEqual([
      false,
      true,
      true,
      true,
    ]);
  });

  it('offers Active tokens on AgentX only, on the GPU boundary only', () => {
    const total: PowerXSelection = { metric: 'y_measuredJPerTotalToken', compare: 'none' };
    const perOff = (container: Element) =>
      buttons(container, 'powerx-energy-per').map((button) => [
        button.textContent,
        button.disabled,
      ]);
    expect(perOff(markup(total))).toEqual([
      ['All tokens', false],
      ['Output', false],
      ['Input', false],
      ['Query', false],
    ]);
    expect(perOff(markup(total, 'all', true, false, 'total'))).toEqual([
      ['All tokens', false],
      ['Active tokens', false],
      ['Output', false],
      ['Input', false],
      ['Query', false],
    ]);
    const shared = markup(total, 'all', true, false, 'uncached');
    expect(pressed(shared, 'powerx-energy-per')).toEqual(['Uncached']);
    expect(perOff(shared)).toContainEqual(['All tokens', false]);
    const active = markup(
      { metric: 'y_measuredJPerActiveToken', compare: 'none' },
      'all',
      true,
      false,
      'total',
    );
    expect(pressed(active, 'powerx-energy-per')).toEqual(['Active tokens']);
    expect(buttons(active, 'powerx-boundary').map((button) => button.disabled)).toEqual([
      false,
      true,
      true,
      true,
    ]);
  });

  it('disables % of TDP on the IT boundary of Power draw', () => {
    const container = markup({ metric: 'y_itModeledWatts', compare: 'none' });
    expect(pressed(container, 'powerx-boundary')).toEqual(['IT']);
    expect(buttons(container, 'powerx-unit').map((button) => button.disabled)).toEqual([
      false,
      true,
    ]);
  });

  it('shows the pinned values and disables the other boundaries under Decode GPUs', () => {
    const container = markup(facilityTotal, 'decode');
    expect(buttons(container, 'powerx-boundary').map((button) => button.disabled)).toEqual([
      false,
      true,
      true,
      true,
    ]);
    expect(pressed(container, 'powerx-boundary')).toEqual(['GPU']);
    expect(pressed(container, 'powerx-energy-per')).toEqual(['Output']);
    expect(container.querySelector('[data-testid="powerx-pin-line"]')?.textContent).toContain(
      'Set by Decode GPUs',
    );
    // Stored Input has no provisioned bound of its own; the role still shows it pinned off.
    const input: PowerXSelection = { metric: 'y_measuredJPerInputToken', compare: 'none' };
    expect(pressed(markup(input, 'decode'), 'powerx-compare-boundaries')).toEqual(['Off']);
    expect(markup(input).querySelector('[data-testid="powerx-compare-boundaries"]')).toBeNull();
    const all = markup(facilityTotal);
    expect(pressed(all, 'powerx-boundary')).toEqual(['Facility']);
    expect(pressed(all, 'powerx-energy-per')).toEqual(['All tokens']);
    expect(buttons(all, 'powerx-boundary').some((button) => button.disabled)).toBe(false);
    expect(all.querySelector('[data-testid="powerx-pin-line"]')).toBeNull();
  });

  it('keeps Utilization under Advanced on whole-deployment energy under All GPUs only', () => {
    const atDefault = markup(facilityTotal, 'all', true, false, undefined, {
      value: 100,
      onChange: noop,
      idleWindow: true,
    });
    expect(
      atDefault.querySelector('[data-testid="powerx-advanced-toggle"][aria-expanded="false"]'),
    ).not.toBeNull();
    expect(utilizationCell(atDefault)).toBeNull();
    const utilization = { value: 50, onChange: noop, idleWindow: true };
    const scaled = markup(facilityTotal, 'all', true, false, undefined, utilization);
    expect(
      scaled.querySelector('[data-testid="powerx-advanced"] [data-testid="powerx-utilization"]'),
    ).not.toBeNull();
    expect(
      utilizationCell(markup(facilityTotal, 'decode', true, false, undefined, utilization)),
    ).toBeNull();
  });

  it('hides Utilization when no point of the selection has an idle window', () => {
    const { container, rerender } = render(atUtilization(100, true));
    click(get('[data-testid="powerx-advanced-toggle"]'));
    expect(utilizationCell(container)).not.toBeNull();
    rerender(atUtilization(100, false));
    expect(utilizationCell(container)).toBeNull();
  });

  it('keeps a shared link below 100% resettable when no point has an idle window', () => {
    const { container, rerender } = render(atUtilization(50, false));
    expect(utilizationCell(container)).not.toBeNull();
    rerender(atUtilization(100, false));
    expect(utilizationCell(container)).toBeNull();
  });

  it('keeps GPU Role under Advanced: closed on All GPUs, open on a picked role', () => {
    const all = markup(facilityTotal);
    expect(
      all.querySelector('[data-testid="powerx-advanced-toggle"][aria-expanded="false"]'),
    ).not.toBeNull();
    expect(all.querySelector('[data-testid="powerx-role-toggle"]')).toBeNull();
    const decode = markup(facilityTotal, 'decode');
    expect(
      decode.querySelector('[data-testid="powerx-advanced-toggle"][aria-expanded="true"]'),
    ).not.toBeNull();
    expect(pressed(decode, 'powerx-role-toggle')).toEqual(['Decode']);
  });

  it('draws All GPUs, pins nothing and turns the role options off when no result splits', () => {
    const container = markup(facilityTotal, 'decode', false);
    expect(pressed(container, 'powerx-role-toggle')).toEqual(['All GPUs']);
    expect(buttons(container, 'powerx-role-toggle').map((button) => button.disabled)).toEqual([
      false,
      true,
      true,
      true,
    ]);
    expect(pressed(container, 'powerx-boundary')).toEqual(['Facility']);
    expect(buttons(container, 'powerx-boundary').some((button) => button.disabled)).toBe(false);
    expect(container.querySelector('[data-testid="powerx-role-no-data"]')?.textContent).toContain(
      'every result runs aggregated. Showing All GPUs.',
    );
  });

  it('opens Advanced on a per-query median link, switches the statistic on the same boundary and counts points it leaves out', () => {
    const onSelectionChange = vi.fn();
    const view = render(
      <TooltipProvider>
        <PowerXChartConfig
          selection={{
            metric: 'y_itModeledMedianWhPerSuccessfulQuery',
            compare: 'none',
          }}
          onSelectionChange={onSelectionChange}
          role="all"
          roleSplit
          onRoleChange={noop}
          agenticTokenBasis="total"
          queryEnergyOmitted={3}
        />
      </TooltipProvider>,
    );
    expect(pressed(document.body, 'powerx-query-statistic')).toEqual(['Median']);
    expect(pressed(document.body, 'powerx-boundary')).toEqual(['IT']);
    expect(get('[data-testid="powerx-query-omitted"]').textContent).toContain('3');
    click(get('[data-testid="powerx-query-statistic-p90"]'));
    expect(onSelectionChange).toHaveBeenLastCalledWith({
      metric: 'y_itModeledP90WhPerSuccessfulQuery',
      compare: 'none',
    });
    view.unmount();
  });
});

describe('powerXPinFor', () => {
  it('adds the headroom reason on % of TDP under a role', () => {
    const tdp: PowerXSelection = { metric: POWER_PERCENT_TDP_METRIC, compare: 'none' };
    const pin = powerXPinFor(tdp, 'split', 'en')!;
    expect(pin.what).toBe('Boundary GPU, Statistic Avg');
    expect(pin.reasons.some((reason) => reason.includes('Headroom'))).toBe(true);
    const watts = powerXPinFor({ metric: 'y_measuredAvgPower', compare: 'none' }, 'split', 'en')!;
    expect(watts.reasons.some((reason) => reason.includes('Headroom'))).toBe(false);
  });
});

const field = () => get<HTMLInputElement>('[data-testid="powerx-compare-at-input"]');
const slide = (value: number) => {
  const slider = get<HTMLInputElement>('[data-testid="powerx-compare-at-slider"]');
  act(() => {
    Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')!.set!.call(
      slider,
      String(value),
    );
  });
  dispatch(slider, new Event('input', { bubbles: true }));
};

describe('PowerXCompareAtPicker', () => {
  it('keeps a slider move made before the input blurs instead of the typed draft', () => {
    render(
      <PowerXSurfaceProvider>
        <PowerXCompareAtPicker />
      </PowerXSurfaceProvider>,
    );
    type(field(), '{selectall}60');
    slide(120);
    blur(field());
    expect(field().value).toBe('120');
    resetCompareAt();
  });

  it('keeps the covered range as its bounds and shows the value the rows read', () => {
    render(
      <PowerXSurfaceProvider>
        <CompareAtProbe range={[20, 110]} />
        <PowerXCompareAtPicker />
      </PowerXSurfaceProvider>,
    );
    const shown = () => {
      const slider = get<HTMLInputElement>('[data-testid="powerx-compare-at-slider"]');
      return [slider.min, slider.max, slider.value, field().value, compareAt.value];
    };
    click(get('[data-testid="powerx-compare-at-preset-200"]'));
    expect(shown()).toEqual(['20', '110', '110', '110', 110]);
    slide(60);
    expect(shown()).toEqual(['20', '110', '60', '60', 60]);
    slide(110);
    expect(shown()).toEqual(['20', '110', '110', '110', 110]);
    type(field(), '{selectall}300');
    blur(field());
    expect(shown()).toEqual(['20', '110', '110', '110', 110]);
    resetCompareAt();
  });
});
