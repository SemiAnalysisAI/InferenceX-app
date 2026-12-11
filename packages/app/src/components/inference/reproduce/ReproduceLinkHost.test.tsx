// @test-environment jsdom
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { describe, expect, it } from 'bun:test';

import { eventually, get, render } from '@/test/dom';

import { ReproduceLinkHost } from './ReproduceLinkHost';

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
});
