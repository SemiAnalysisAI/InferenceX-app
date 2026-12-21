// @test-environment jsdom
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { describe, expect, it } from 'bun:test';
import { act } from 'react';

import { REPRODUCE_OPENED_EVENT, replaceReproduceLink } from '@/lib/reproduce/reproduce-link';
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

  it('yields to a drawer opened from a chart, and ignores other clicks', () => {
    window.history.replaceState(null, '', '/infx?reproduce=5');
    globalThis.fetch = (() => new Promise(() => {})) as unknown as typeof fetch;
    renderHost();
    act(() => {
      document.body.dispatchEvent(new MouseEvent('click', { bubbles: true }));
    });
    expect(document.querySelector('[data-testid="reproduce-link-status"]')).not.toBeNull();
    act(() => {
      window.dispatchEvent(new Event(REPRODUCE_OPENED_EVENT));
    });
    expect(document.querySelector('[data-testid="reproduce-link-status"]')).toBeNull();
    window.history.replaceState(null, '', '/');
  });

  it('drops a failed link from the address bar when the notice is dismissed', async () => {
    window.history.replaceState(null, '', '/infx?g_model=x&reproduce=5&reproduce_tab=config');
    globalThis.fetch = (() =>
      Promise.resolve(new Response(null, { status: 404 }))) as unknown as typeof fetch;
    renderHost();
    await eventually(() => get('[data-testid="reproduce-link-status"] button'));
    act(() => get<HTMLButtonElement>('[data-testid="reproduce-link-status"] button').click());
    expect(document.querySelector('[data-testid="reproduce-link-status"]')).toBeNull();
    expect(window.location.search).toBe('?g_model=x');
    window.history.replaceState(null, '', '/');
  });

  it('drops the yielded link when the drawer that opened writes none, as an overlay point does', () => {
    window.history.replaceState(null, '', '/infx?reproduce=5&reproduce_tab=config');
    globalThis.fetch = (() => new Promise(() => {})) as unknown as typeof fetch;
    renderHost();
    act(() => {
      window.dispatchEvent(new Event(REPRODUCE_OPENED_EVENT));
    });
    expect(window.location.search).toBe('');
    window.history.replaceState(null, '', '/');
  });

  it('keeps the link of a stored point drawer that opened while the shared link loaded', () => {
    window.history.replaceState(null, '', '/infx?reproduce=5');
    globalThis.fetch = (() => new Promise(() => {})) as unknown as typeof fetch;
    renderHost();
    const chartDrawer = {};
    act(() => {
      replaceReproduceLink({ id: 7, tab: 'command' }, chartDrawer);
      window.dispatchEvent(new Event(REPRODUCE_OPENED_EVENT));
    });
    expect(window.location.search).toBe('?reproduce=7');
    replaceReproduceLink(null, chartDrawer);
    window.history.replaceState(null, '', '/');
  });
});
