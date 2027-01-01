// @test-environment jsdom
import React, { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it, mock, vi } from 'bun:test';
import { PathnameContext } from 'next/dist/shared/lib/hooks-client-context.shared-runtime';

import { advanceTimersByTime, useFakeTimers, useRealTimers } from '@/test/helpers';

const track = vi.fn();
mock.module('@/lib/i18n/use-locale', () => ({ useLocale: () => 'en' }));
mock.module('@/lib/analytics/analytics', () => ({ track }));

import { BottomToast } from '@/components/ui/bottom-toast';
import { GRADIENT_NUDGE_EVENT, NUDGE_SLOTS } from '@/lib/nudges/inline-slot';
import { InlineNudgeSlot } from './inline-nudge-slot';
import { NudgeEngine } from './nudge-engine';

declare global {
  var IS_REACT_ACT_ENVIRONMENT: boolean;
}
globalThis.IS_REACT_ACT_ENVIRONMENT = true;

const REPRO_KEY = 'inferencex-reproducibility-nudge-dismissed';
const roots: { root: Root; container: HTMLElement }[] = [];

function mount(element: React.ReactElement) {
  const container = document.createElement('div');
  document.body.append(container);
  const root = createRoot(container);
  act(() => root.render(element));
  roots.push({ root, container });
  return container;
}

const trackCount = (event: string) => track.mock.calls.filter(([name]) => name === event).length;
const repro = () => document.querySelector('[data-testid="reproducibility-nudge"]');
const star = () => document.querySelector('[data-testid="star-nudge"]');
const filterHint = () => document.querySelector('[data-testid="filter-hint-nudge"]');

beforeEach(() => {
  useFakeTimers();
  localStorage.clear();
  sessionStorage.clear();
  track.mockClear();
});

afterEach(() => {
  for (const { root, container } of roots.splice(0)) {
    act(() => root.unmount());
    container.remove();
  }
  useRealTimers();
});

describe('NudgeEngine toast dismissal', () => {
  it('does not record the reproducibility nudge as dismissed when another toast replaces it', () => {
    mount(<NudgeEngine scope="dashboard" />);
    act(() => advanceTimersByTime(1600));
    expect(repro()).not.toBeNull();

    mount(<BottomToast testId="other-toast" icon={null} title="Other" description="tip" />);
    act(() => advanceTimersByTime(400));

    expect(repro()).toBeNull();
    expect(localStorage.getItem(REPRO_KEY)).toBeNull();
    expect(trackCount('reproducibility_nudge_dismissed')).toBe(0);
  });

  it('does not bring back a toast nudge pushed out by another toast in the same page view', () => {
    mount(<NudgeEngine scope="dashboard" />);
    act(() => advanceTimersByTime(1600));
    mount(<BottomToast testId="other-toast" icon={null} title="Other" description="tip" />);
    act(() => advanceTimersByTime(400));
    act(() => advanceTimersByTime(2000));

    expect(repro()).toBeNull();
    expect(trackCount('reproducibility_nudge_shown')).toBe(1);
  });

  it('records one dismissal for a double click on the close button', () => {
    mount(<NudgeEngine scope="dashboard" />);
    act(() => advanceTimersByTime(1600));
    const close = document.querySelector<HTMLButtonElement>(
      '[data-testid="reproducibility-nudge"] button[aria-label="Dismiss"]',
    )!;
    act(() => close.click());
    act(() => advanceTimersByTime(100));
    act(() => close.click());
    act(() => advanceTimersByTime(400));

    expect(repro()).toBeNull();
    expect(localStorage.getItem(REPRO_KEY)).toBe('1');
    expect(trackCount('reproducibility_nudge_dismissed')).toBe(1);
    expect(trackCount('toast_dismissed')).toBe(1);
  });
});

function dashboard(pathname: string) {
  window.history.replaceState(null, '', pathname);
  return (
    <PathnameContext.Provider value={pathname}>
      <NudgeEngine scope="dashboard" />
    </PathnameContext.Provider>
  );
}

describe('Dashboard navigation', () => {
  afterEach(() => window.history.replaceState(null, '', '/'));

  it('keeps inline help when moving from a toast to full chart controls', () => {
    mount(dashboard('/infx/evaluation'));
    const { root } = roots[0];
    act(() => advanceTimersByTime(1600));
    expect(repro()).not.toBeNull();
    act(() => root.render(dashboard('/zh/infx/inference/deepseek-v41-flash')));
    mount(<InlineNudgeSlot slot={NUDGE_SLOTS.inferenceLegend} />);
    expect(filterHint()).not.toBeNull();
    expect(repro()).toBeNull();
    expect(trackCount('reproducibility_nudge_dismissed')).toBe(0);
    expect(localStorage.getItem(REPRO_KEY)).toBeNull();
    act(() => advanceTimersByTime(2000));
    expect(trackCount('reproducibility_nudge_shown')).toBe(1);
  });

  it('cancels a scheduled star prompt before entering a calculator without consuming it', () => {
    mount(dashboard('/infx/evaluation'));
    const { root } = roots[0];
    act(() => {
      window.dispatchEvent(new CustomEvent('inferencex:action'));
      advanceTimersByTime(500);
    });
    act(() => root.render(dashboard('/infx/profit-estimator-per-gigawatt/kimi-k3/target/45')));
    act(() => advanceTimersByTime(2000));
    expect(repro()).toBeNull();
    expect(star()).toBeNull();
    expect(trackCount('star_nudge_shown')).toBe(0);
    expect(sessionStorage.getItem('inferencex-star-nudge-shown')).toBeNull();
    act(() => root.render(dashboard('/infx/gpu-specs')));
    act(() => advanceTimersByTime(1600));
    expect(repro()).not.toBeNull();
  });
});

describe('NudgeEngine inline hints', () => {
  const legend = <InlineNudgeSlot slot={NUDGE_SLOTS.inferenceLegend} />;

  afterEach(() => window.history.replaceState(null, '', '/'));

  it('shows the filter hint together with the legend after a tab change', () => {
    window.history.replaceState(null, '', '/infx/evaluation');
    mount(<NudgeEngine scope="dashboard" />);
    act(() => advanceTimersByTime(5000));
    expect(filterHint()).toBeNull();

    window.history.replaceState(null, '', '/infx/inference');
    mount(legend);
    expect(filterHint()).not.toBeNull();
  });

  it('shows the filter hint at once when the legend was there before the engine', () => {
    window.history.replaceState(null, '', '/infx/inference');
    mount(legend);
    mount(<NudgeEngine scope="dashboard" />);
    expect(filterHint()).not.toBeNull();
  });

  it('shows the answers hint together with the evaluation table', () => {
    mount(<NudgeEngine scope="evaluation" />);
    mount(<InlineNudgeSlot slot={NUDGE_SLOTS.evaluationTable} />);
    expect(document.querySelector('[data-testid="eval-samples-nudge"]')).not.toBeNull();
  });
});

describe('NudgeEngine delayed star prompt', () => {
  it('still shows the star prompt when an inline nudge appears during its delay', () => {
    localStorage.setItem(REPRO_KEY, '1');
    localStorage.setItem('inferencex-filter-hint-nudge-dismissed', '1');
    mount(<InlineNudgeSlot slot={NUDGE_SLOTS.inferenceLegend} />);
    mount(<NudgeEngine scope="dashboard" />);

    act(() => {
      window.dispatchEvent(new CustomEvent('inferencex:action'));
    });
    act(() => advanceTimersByTime(500));
    act(() => {
      window.dispatchEvent(
        new CustomEvent(GRADIENT_NUDGE_EVENT, { detail: { enableGradient: () => {} } }),
      );
    });
    expect(document.querySelector('[data-testid="gradient-label-nudge"]')).not.toBeNull();
    act(() => advanceTimersByTime(1500));

    expect(star()).not.toBeNull();
  });
});
