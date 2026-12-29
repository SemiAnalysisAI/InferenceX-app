// @test-environment jsdom
import React, { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it, mock, vi } from 'bun:test';

import { advanceTimersByTime, useFakeTimers, useRealTimers } from '@/test/helpers';

const track = vi.fn();
mock.module('@/lib/i18n/use-locale', () => ({ useLocale: () => 'en' }));
mock.module('@/lib/analytics/analytics', () => ({ track }));

import RecapVideo from '@/components/landing/recap-video';
import { BottomToast } from '@/components/ui/bottom-toast';
import { GRADIENT_NUDGE_EVENT, NUDGE_SLOTS } from '@/lib/nudges/inline-slot';
import {
  RECAP_MODAL_END,
  RECAP_MODAL_ID,
  RECAP_MODAL_REPEAT_MS,
  RECAP_MODAL_STORAGE_KEY,
} from '@/lib/nudges/recap-modal';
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
const dialog = () => document.querySelector<HTMLDialogElement>('[data-testid="recap-modal"]');
const filterHint = () => document.querySelector('[data-testid="filter-hint-nudge"]');
const closeButton = () => dialog()!.querySelector<HTMLButtonElement>('button')!;
const video = () => dialog()!.querySelector('video')!;
/** Moves the player to `time`; `timeupdate` is how the page learns of it. */
const playTo = (time: number, seeking = false) => {
  Object.defineProperty(video(), 'currentTime', { configurable: true, value: time });
  Object.defineProperty(video(), 'seeking', { configurable: true, value: seeking });
  act(() => void video().dispatchEvent(new Event('timeupdate')));
};
const press = (key: string) => {
  const event = new KeyboardEvent('keydown', { key, bubbles: true, cancelable: true });
  act(() => void dialog()!.dispatchEvent(event));
  return event;
};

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

describe('NudgeEngine recap dialog', () => {
  const bodies = { [RECAP_MODAL_ID]: <RecapVideo locale="en" /> };

  const closers: Record<string, () => void> = {
    'the close button': () => act(() => closeButton().click()),
    'a close request': () =>
      act(() => void dialog()!.dispatchEvent(new Event('cancel', { cancelable: true }))),
    'a click outside': () =>
      act(() => {
        // jsdom lays nothing out, so every point is outside the dialog.
        dialog()!.dispatchEvent(new MouseEvent('pointerdown', { bubbles: true, clientX: 5 }));
        dialog()!.dispatchEvent(new MouseEvent('click', { bubbles: true, clientX: 5 }));
      }),
  };
  const open = () => {
    mount(<NudgeEngine scope="landing" modalBodies={bodies} />);
    act(() => advanceTimersByTime(100));
    expect(dialog()).not.toBeNull();
  };

  beforeEach(() => {
    useFakeTimers({ now: Date.parse(RECAP_MODAL_END) - 24 * 60 * 60 * 1000 });
    // jsdom has neither method.
    Object.assign(HTMLDialogElement.prototype, { showModal: vi.fn(), close: vi.fn() });
  });
  for (const [name, request] of Object.entries(closers)) {
    it(`ignores ${name} until 30 seconds of the video have played`, () => {
      open();
      request();
      playTo(0);
      playTo(29.9);
      expect(closeButton().getAttribute('aria-label')).toBe('Watch 1s to close');
      request();
      expect(dialog()).not.toBeNull();
      expect(localStorage.getItem(RECAP_MODAL_STORAGE_KEY)).toBeNull();
      expect(trackCount('recap_modal_dismissed')).toBe(0);

      playTo(30);
      expect(closeButton().getAttribute('aria-label')).toBe('Close');
      request();
      expect(dialog()).toBeNull();
      expect(localStorage.getItem(RECAP_MODAL_STORAGE_KEY)).toBe(String(Date.now()));
      expect(trackCount('recap_modal_dismissed')).toBe(1);
    });
  }

  it('stops Escape before the browser can close the dialog', () => {
    open();
    expect(dialog()!.getAttribute('closedby')).toBe('none');
    expect(press('Escape').defaultPrevented).toBe(true);
    expect(press('Enter').defaultPrevented).toBe(false);
    playTo(0);
    playTo(30);
    expect(dialog()!.hasAttribute('closedby')).toBe(false);
    expect(press('Escape').defaultPrevented).toBe(false);
  });

  it('counts neither time spent waiting nor skipped video', () => {
    open();
    act(() => advanceTimersByTime(10 * 60 * 1000));
    expect(closeButton().disabled).toBe(true);
    playTo(0);
    playTo(10);
    playTo(80, true);
    playTo(80);
    playTo(85);
    expect(closeButton().getAttribute('aria-label')).toBe('Watch 15s to close');
  });

  it('can be closed when the video fails to load', () => {
    open();
    act(() => void video().dispatchEvent(new Event('error')));
    expect(closeButton().disabled).toBe(false);
    // Playback that recovers must not lock it again.
    playTo(0);
    playTo(1);
    expect(closeButton().disabled).toBe(false);
  });

  it('asks for 30 seconds again when it returns six hours later', () => {
    localStorage.setItem(RECAP_MODAL_STORAGE_KEY, String(Date.now() - RECAP_MODAL_REPEAT_MS));
    open();
    expect(closeButton().getAttribute('aria-label')).toBe('Watch 30s to close');
  });
});
