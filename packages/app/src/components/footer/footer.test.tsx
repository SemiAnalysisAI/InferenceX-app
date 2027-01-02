// @test-environment jsdom
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { act } from 'react';
import { hydrateRoot, type Root } from 'react-dom/client';
import { renderToString } from 'react-dom/server';
import { describe, expect, it, vi } from 'bun:test';

import { registerAnalyticsClient } from '@/lib/analytics/analytics';
import { setSystemTime, stubGlobal, useRealTimers } from '@/test/helpers';
import { click, get, render } from '@/test/dom';

import { Footer } from './footer';

const footer = () => (
  <QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}>
    <Footer />
  </QueryClientProvider>
);

describe('Footer', () => {
  it('shows the official color logo without requiring hover or focus', () => {
    render(footer());
    const link = get('[data-testid="footer-brand-link"]');
    const logo = get('[data-testid="footer-brand-link"] img');
    expect(logo.getAttribute('src')).toBe('/brand/logo-color.webp');
    for (const element of [link, logo]) {
      expect(element.classList.contains('grayscale')).toBe(false);
    }
  });

  it('keeps a page stored last year in place', () => {
    setSystemTime(new Date('2026-12-31T12:00:00Z'));
    const container = document.createElement('div');
    container.innerHTML = renderToString(footer());
    const stored = container.querySelector('footer');
    setSystemTime(new Date('2027-01-02T12:00:00Z'));
    const onRecoverableError = vi.fn();
    let root: Root | undefined;
    act(() => {
      root = hydrateRoot(container, footer(), { onRecoverableError });
    });
    expect(onRecoverableError).not.toHaveBeenCalled();
    expect(container.querySelector('footer')).toBe(stored);
    act(() => root?.unmount());
    useRealTimers();
  });

  it('marks star and share clicks as coming from the footer', () => {
    render(footer());
    const capture = vi.fn();
    registerAnalyticsClient({ capture });
    stubGlobal('open', vi.fn());
    click(get('[data-testid="footer-star-cta"]'));
    expect(capture).toHaveBeenCalledWith('footer_star_starred', { placement: 'footer' });
    click(get('[data-testid="footer"] [data-testid="share-linkedin"]'));
    expect(capture).toHaveBeenCalledWith(
      'social_share_linkedin',
      expect.objectContaining({ placement: 'footer', route_template: expect.any(String) }),
    );
  });
});
