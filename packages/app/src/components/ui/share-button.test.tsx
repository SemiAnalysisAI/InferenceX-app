// @test-environment jsdom
import React, { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it, vi, mock } from 'bun:test';
import {
  advanceTimersByTime,
  getTimerCount,
  settle,
  useFakeTimers,
  useRealTimers,
} from '@/test/helpers';

mock.module('@/lib/routing/url-state', () => ({
  buildShareUrl: () => 'https://inferencex.semianalysis.com/?g_model=dsr1#inference',
}));

mock.module('@/lib/analytics/analytics', () => ({
  track: vi.fn(),
}));

const localeState = { pathname: '/' };
mock.module('next/navigation', () => ({ usePathname: () => localeState.pathname }));

import { ShareButton } from '@/components/ui/share-button';

let container: HTMLDivElement;
let root: Root;

function renderUi(ui: React.ReactNode) {
  act(() => root.render(ui));
}

beforeEach(() => {
  localeState.pathname = '/';
  container = document.createElement('div');
  document.body.append(container);
  root = createRoot(container);
});

afterEach(() => {
  act(() => root.unmount());
  container.remove();
});

describe('ShareButton', () => {
  it('shows view-specific sharing limits in place of the default description', async () => {
    const description = 'Custom prices are omitted. Export CSV to share the estimate.';
    renderUi(<ShareButton description={description} />);
    act(() => container.querySelector<HTMLButtonElement>('[data-testid="share-button"]')?.click());
    await settle();
    const notice = document.querySelector('[data-testid="share-popover"]')?.textContent;
    expect(notice).toContain(description);
    expect(notice).not.toContain('current selections and filters');
  });

  it('renders Chinese trigger, dialog chrome, and accessible input name on a Chinese route', async () => {
    localeState.pathname = '/zh/infx/inference';
    renderUi(<ShareButton />);

    const trigger = container.querySelector<HTMLButtonElement>('[data-testid="share-button"]');
    expect(trigger?.textContent).toContain('分享');
    expect(trigger?.title).toBe('分享当前视图');
    // Async: floating-ui positions the popover in a promise after it opens.
    act(() => trigger?.click());
    await settle();

    expect(document.querySelector('[data-testid="share-popover"]')?.textContent).toContain(
      '复制链接',
    );
    expect(
      document.querySelector('[data-testid="share-url-input"]')?.getAttribute('aria-label'),
    ).toBe('当前视图的分享链接');
    expect(document.body.textContent).not.toContain('Share This View');
  });

  it('renders a closed popover trigger by default', () => {
    renderUi(<ShareButton />);

    const trigger = container.querySelector('[data-testid="share-button"]');
    expect(trigger).not.toBeNull();
    expect(trigger?.textContent).toContain('Share');
    expect(document.querySelector('[data-testid="share-popover"]')).toBeNull();
  });

  it('opens the popover with the share URL pre-filled when the trigger is clicked', async () => {
    renderUi(<ShareButton />);

    const trigger = container.querySelector<HTMLButtonElement>('[data-testid="share-button"]');
    expect(trigger).not.toBeNull();

    act(() => trigger?.click());
    await settle();

    const input = document.querySelector<HTMLInputElement>('[data-testid="share-url-input"]');
    expect(input).not.toBeNull();
    expect(input?.value).toBe('https://inferencex.semianalysis.com/?g_model=dsr1#inference');

    expect(document.querySelector('[data-testid="share-copy-button"]')).not.toBeNull();
    expect(document.querySelector('[data-testid="share-twitter"]')).not.toBeNull();
    expect(document.querySelector('[data-testid="share-linkedin"]')).not.toBeNull();
  });
});

async function openAndCopy() {
  Object.defineProperty(navigator, 'clipboard', {
    configurable: true,
    value: { writeText: vi.fn(() => Promise.resolve()) },
  });
  renderUi(<ShareButton />);
  act(() => container.querySelector<HTMLButtonElement>('[data-testid="share-button"]')!.click());
  await settle();
  useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] });
}

const copyButton = () =>
  document.querySelector<HTMLButtonElement>('[data-testid="share-copy-button"]')!;

async function copy() {
  await act(async () => {
    copyButton().click();
    await Promise.resolve();
    await Promise.resolve();
  });
}

describe('ShareButton copy confirmation', () => {
  afterEach(() => useRealTimers());

  it('keeps Copied for the full 2 s after a second copy', async () => {
    await openAndCopy();
    await copy();
    act(() => advanceTimersByTime(1500));
    await copy();
    act(() => advanceTimersByTime(1900));
    expect(copyButton().textContent).toContain('Copied');
    act(() => advanceTimersByTime(200));
    expect(copyButton().textContent).not.toContain('Copied');
  });

  it('leaves no confirmation timer running after unmount', async () => {
    await openAndCopy();
    const idleTimers = getTimerCount();
    await copy();
    expect(getTimerCount()).toBe(idleTimers + 1);
    act(() => root.render(null));
    act(() => advanceTimersByTime(1));
    expect(getTimerCount()).toBe(idleTimers);
  });
});
