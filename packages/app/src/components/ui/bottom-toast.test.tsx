// @test-environment jsdom

import React, { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it, vi, mock } from 'bun:test';
import {
  advanceTimersByTime,
  stubGlobal,
  unstubAllGlobals,
  useFakeTimers,
  useRealTimers,
} from '@/test/helpers';

mock.module('@/lib/i18n/use-locale', () => ({ useLocale: () => 'en' }));
mock.module('@/lib/analytics/analytics', () => ({ track: vi.fn() }));

import { getBottomRightToastClearance } from '@/lib/ui/bottom-right-toast-stack';

import { BottomToast } from './bottom-toast';

declare global {
  var IS_REACT_ACT_ENVIRONMENT: boolean;
}
globalThis.IS_REACT_ACT_ENVIRONMENT = true;

let container: HTMLDivElement;
let root: Root;

beforeEach(() => {
  useFakeTimers();
  container = document.createElement('div');
  document.body.append(container);
  root = createRoot(container);
});

afterEach(() => {
  act(() => root.unmount());
  container.remove();
  useRealTimers();
});

function touch(type: 'touchstart' | 'touchend', x: number, y: number) {
  const point = { clientX: x, clientY: y, identifier: 0 };
  const event = new Event(type, { bubbles: true, cancelable: true });
  Object.assign(event, {
    touches: type === 'touchend' ? [] : [point],
    changedTouches: [point],
  });
  return event;
}

function renderToast(onDismiss: () => void) {
  act(() =>
    root.render(
      <BottomToast
        icon={null}
        title="Every result is reproducible"
        description="Each point links to its run."
        onDismiss={onDismiss}
        testId="toast"
      />,
    ),
  );
  return container.querySelector<HTMLElement>('[data-testid="toast"]')!;
}

describe('BottomToast swipe to dismiss', () => {
  it('dismisses on a quick horizontal flick with no touchmove', () => {
    const onDismiss = vi.fn();
    const toast = renderToast(onDismiss);
    act(() => {
      toast.dispatchEvent(touch('touchstart', 200, 700));
      toast.dispatchEvent(touch('touchend', 320, 705));
    });
    act(() => advanceTimersByTime(400));
    expect(onDismiss).toHaveBeenCalledTimes(1);
  });

  it('stays open for a short tap', () => {
    const onDismiss = vi.fn();
    const toast = renderToast(onDismiss);
    act(() => {
      toast.dispatchEvent(touch('touchstart', 200, 700));
      toast.dispatchEvent(touch('touchend', 210, 702));
    });
    act(() => advanceTimersByTime(400));
    expect(onDismiss).not.toHaveBeenCalled();
  });

  it('stays open when a vertical page-scroll gesture starts on it', () => {
    const onDismiss = vi.fn();
    const toast = renderToast(onDismiss);
    act(() => {
      toast.dispatchEvent(touch('touchstart', 200, 600));
      toast.dispatchEvent(touch('touchend', 230, 760));
    });
    act(() => advanceTimersByTime(400));
    expect(onDismiss).not.toHaveBeenCalled();
  });
});

function stubViewport(isPhone: boolean, height: number) {
  stubGlobal(
    'matchMedia',
    vi.fn((query: string) => ({
      matches: isPhone,
      media: query,
      addEventListener: vi.fn(),
      removeEventListener: vi.fn(),
    })),
  );
  stubGlobal(
    'ResizeObserver',
    class {
      observe() {}
      disconnect() {}
    },
  );
  vi.spyOn(HTMLElement.prototype, 'getBoundingClientRect').mockReturnValue({
    height,
  } as DOMRect);
}

describe('BottomToast phone layout', () => {
  afterEach(() => {
    unstubAllGlobals();
    vi.restoreAllMocks();
    document.body.style.paddingBottom = '';
  });

  it('reserves the docked bar height below the page on phones and releases it on dismiss', () => {
    stubViewport(true, 56);
    renderToast(vi.fn());
    expect(document.body.style.paddingBottom).toBe('56px');
    expect(document.documentElement.style.scrollPaddingBottom).toBe('56px');

    act(() => {
      container.querySelector<HTMLButtonElement>('button[aria-label="Dismiss"]')!.click();
    });
    act(() => advanceTimersByTime(400));
    expect(document.body.style.paddingBottom).toBe('');
    expect(document.documentElement.style.scrollPaddingBottom).toBe('');
  });

  it('keeps the space reserved when a new toast replaces the one on screen', () => {
    stubViewport(true, 56);
    renderToast(vi.fn());

    const nextContainer = document.createElement('div');
    document.body.append(nextContainer);
    const nextRoot = createRoot(nextContainer);
    act(() =>
      nextRoot.render(
        <BottomToast icon={null} title="Star us" description="On GitHub." testId="next-toast" />,
      ),
    );
    // The outgoing toast finishes its exit animation after the replacement mounted.
    act(() => advanceTimersByTime(400));
    expect(container.querySelector('[data-testid="toast"]')).toBeNull();
    expect(document.body.style.paddingBottom).toBe('56px');

    act(() => {
      nextContainer.querySelector<HTMLButtonElement>('button[aria-label="Dismiss"]')!.click();
    });
    act(() => advanceTimersByTime(400));
    expect(document.body.style.paddingBottom).toBe('');

    act(() => nextRoot.unmount());
    nextContainer.remove();
  });

  it('leaves page spacing alone on wider screens where the toast floats in a corner', () => {
    stubViewport(false, 120);
    renderToast(vi.fn());
    expect(document.body.style.paddingBottom).toBe('');
  });
});

describe('BottomToast stacking clearance', () => {
  it('publishes its top edge for the engine conflict popup and clears it on unmount', () => {
    const rect = vi
      .spyOn(HTMLElement.prototype, 'getBoundingClientRect')
      .mockReturnValue({ top: window.innerHeight - 160, height: 136 } as DOMRect);
    renderToast(() => {});
    expect(getBottomRightToastClearance()).toBe(160);
    act(() => root.render(null));
    expect(getBottomRightToastClearance()).toBe(0);
    rect.mockRestore();
  });
});
