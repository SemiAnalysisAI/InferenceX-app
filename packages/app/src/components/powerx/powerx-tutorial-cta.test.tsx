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

import { usePowerXGuide } from './powerx-tutorial-cta';

function Guide({ locale, enabled }: { locale: 'en' | 'zh'; enabled: boolean }) {
  const { intro, link } = usePowerXGuide(locale, enabled);
  return (
    <>
      {intro}
      {link}
    </>
  );
}

function mount(locale: 'en' | 'zh' = 'en', enabled = true) {
  const host = document.createElement('div');
  document.body.append(host);
  const root = createRoot(host);
  const client = new QueryClient();
  const render = (nextLocale: 'en' | 'zh', show = true) =>
    act(() =>
      root.render(
        <React.StrictMode>
          <QueryClientProvider client={client}>
            <Guide locale={nextLocale} enabled={show} />
          </QueryClientProvider>
        </React.StrictMode>,
      ),
    );
  render(locale, enabled);
  return { host, render, leave: () => act(() => root.unmount()) };
}

describe('PowerX tutorial', () => {
  afterEach(() => {
    document.body.innerHTML = '';
    localStorage.clear();
    mocks.track.mockClear();
  });

  it('features the guide for three visits, without consuming visits on rerenders or a locale change', () => {
    for (let visit = 1; visit <= 3; visit++) {
      const { host, render, leave } = mount('en', visit > 1);
      if (visit === 1) expect(host.querySelector('a')).toBeNull();
      render('en');
      expect(host.querySelector('a')?.getAttribute('href')).toBe('/pwx/tutorial');
      expect(host.textContent).toContain('How we measure power');
      render('zh');
      expect(host.querySelector('a')?.getAttribute('href')).toBe('/zh/pwx/tutorial');
      expect(host.textContent).toContain('如何测量功耗');
      expect(host.querySelector('button')?.getAttribute('aria-label')).toBe('关闭指南');
      expect(mocks.track).toHaveBeenCalledTimes(visit);
      expect(mocks.track).toHaveBeenCalledWith('powerx_tutorial_intro_shown', { visit });
      leave();
    }
    const { host, leave } = mount();
    expect(host.querySelector('button')).toBeNull();
    expect(host.querySelector('a')?.getAttribute('aria-label')).toContain('How we measure power');
    expect(host.textContent).toContain('Guide');
    leave();
  });

  it('offers the compact link when the browser blocks storage', () => {
    const write = vi.spyOn(localStorage, 'setItem').mockImplementation(() => {
      throw new Error('Storage unavailable');
    });
    try {
      const { host, leave } = mount();
      expect(host.querySelector('button')).toBeNull();
      expect(host.querySelector('a')?.getAttribute('href')).toBe('/pwx/tutorial');
      leave();
    } finally {
      write.mockRestore();
    }
  });

  it('keeps the compact link after dismissing or following the introduction', () => {
    for (const action of ['button', 'a']) {
      localStorage.clear();
      const { host, leave } = mount();
      // jsdom cannot navigate; cancel after React's root listener has run.
      document.addEventListener('click', (event) => event.preventDefault(), { once: true });
      act(() => host.querySelector<HTMLElement>(action)!.click());
      if (action === 'button') {
        expect(mocks.track).toHaveBeenCalledWith('powerx_tutorial_intro_dismissed');
      } else {
        expect(mocks.track).toHaveBeenCalledWith('powerx_tutorial_section_opened', {
          target: 'powerx-intro',
        });
      }
      expect(host.querySelector('button')).toBeNull();
      expect(host.querySelector('a')?.getAttribute('href')).toBe('/pwx/tutorial');
      leave();

      const next = mount('zh');
      expect(next.host.querySelector('button')).toBeNull();
      expect(next.host.querySelector('a')?.getAttribute('href')).toBe('/zh/pwx/tutorial');
      expect(next.host.textContent).toContain('指南');
      next.leave();
    }
  });
});
