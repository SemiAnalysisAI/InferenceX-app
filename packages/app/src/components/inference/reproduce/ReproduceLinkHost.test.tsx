// @test-environment jsdom
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { describe, expect, it } from 'bun:test';
import { act } from 'react';

import { eventually, get, render } from '@/test/dom';

import { ReproduceLinkHost } from './ReproduceLinkHost';

const renderHost = () =>
  render(
    <QueryClientProvider
      client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}
    >
      <ReproduceLinkHost />
    </QueryClientProvider>,
  );

describe('ReproduceLinkHost', () => {
  it('says so when the linked result cannot be loaded', async () => {
    window.history.replaceState(null, '', '/infx?reproduce=5');
    globalThis.fetch = (() => Promise.reject(new TypeError('network'))) as unknown as typeof fetch;
    render(
      <QueryClientProvider
        client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}
      >
        <ReproduceLinkHost />
      </QueryClientProvider>,
    );
    expect(get('[data-testid="reproduce-link-status"]').textContent).toContain('Opening');
    await eventually(() =>
      expect(get('[data-testid="reproduce-link-status"]').textContent).toBe(
        'The linked result could not be loaded.',
      ),
    );
    window.history.replaceState(null, '', '/');
  });

  it('says so when the linked result no longer exists', async () => {
    window.history.replaceState(null, '', '/infx?reproduce=5');
    globalThis.fetch = (() =>
      Promise.resolve(new Response(null, { status: 404 }))) as unknown as typeof fetch;
    renderHost();
    await eventually(() =>
      expect(get('[data-testid="reproduce-link-status"]').textContent).toBe(
        'The linked result could not be loaded.',
      ),
    );
    window.history.replaceState(null, '', '/');
  });

  it('keeps the link through scrolling and drops it when the reader clicks the page while it loads', () => {
    window.history.replaceState(null, '', '/infx?reproduce=5');
    globalThis.fetch = (() => new Promise(() => {})) as unknown as typeof fetch;
    renderHost();
    expect(document.querySelector('[data-testid="reproduce-link-status"]')).not.toBeNull();
    act(() => {
      document.body.dispatchEvent(new Event('pointerdown', { bubbles: true }));
    });
    expect(document.querySelector('[data-testid="reproduce-link-status"]')).not.toBeNull();
    act(() => {
      document.body.dispatchEvent(new MouseEvent('click', { bubbles: true }));
    });
    expect(document.querySelector('[data-testid="reproduce-link-status"]')).toBeNull();
    window.history.replaceState(null, '', '/');
  });
});
