// @test-environment jsdom

import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import React, { act } from 'react';
import { createRoot } from 'react-dom/client';
import { afterEach, describe, expect, it, vi, mock } from 'bun:test';

const mocks = { track: vi.fn() };
mock.module('@/lib/analytics/analytics', () => ({ track: mocks.track }));
mock.module('next/link', () => ({
  // `prefetch` is a Link prop, not an anchor attribute, so it stays off the DOM.
  default: ({
    href,
    prefetch: _prefetch,
    ...props
  }: React.AnchorHTMLAttributes<HTMLAnchorElement> & { prefetch?: boolean | null }) => (
    <a href={href} {...props} />
  ),
}));

declare global {
  var IS_REACT_ACT_ENVIRONMENT: boolean;
}
globalThis.IS_REACT_ACT_ENVIRONMENT = true;

import { PowerXTutorialCta } from './powerx-tutorial-cta';

function mount(locale: 'en' | 'zh') {
  const host = document.createElement('div');
  document.body.append(host);
  const root = createRoot(host);
  act(() =>
    root.render(
      <QueryClientProvider client={new QueryClient()}>
        <PowerXTutorialCta locale={locale} />
      </QueryClientProvider>,
    ),
  );
  return { host, root };
}

describe('PowerXTutorialCta', () => {
  afterEach(() => {
    document.body.innerHTML = '';
    localStorage.clear();
    mocks.track.mockClear();
  });

  it('keeps the localized link without repeating the dialog when storage is unavailable', () => {
    const write = vi.spyOn(localStorage, 'setItem').mockImplementation(() => {
      throw new Error('Storage unavailable');
    });
    try {
      const { host, root } = mount('zh');
      expect(document.querySelector('[role="dialog"]')).toBeNull();
      expect(host.querySelector('a')?.getAttribute('href')).toBe('/zh/pwx/tutorial');
      expect(host.textContent).toContain('如何测量功耗');
      act(() => root.unmount());
    } finally {
      write.mockRestore();
    }
  });

  it('tracks the header entry point on click', () => {
    localStorage.setItem('inferencex-powerx-guide-visits', '3');
    const { host, root } = mount('en');
    expect(document.querySelector('[role="dialog"]')).toBeNull();
    const link = host.querySelector<HTMLAnchorElement>('[data-testid="powerx-tutorial-link"]')!;
    // jsdom cannot navigate; cancel after React's root listener has run.
    document.addEventListener('click', (event) => event.preventDefault(), { once: true });
    act(() => link.dispatchEvent(new MouseEvent('click', { bubbles: true, cancelable: true })));
    expect(mocks.track).toHaveBeenCalledWith('powerx_tutorial_section_opened', {
      target: 'powerx-header',
    });
    act(() => root.unmount());
  });
});
