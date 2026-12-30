// @test-environment jsdom
import { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it, mock, vi } from 'bun:test';

import {
  advanceTimersByTime,
  stubGlobal,
  unstubAllGlobals,
  useFakeTimers,
  useRealTimers,
} from '@/test/helpers';

const track = vi.fn();
mock.module('@/lib/analytics/analytics', () => ({ track }));
mock.module('next/navigation', () => ({ usePathname: () => '/infx/inference' }));

import { getSiteSearchEngine } from '@/lib/site-search/site-search-engine';
import SiteSearchDialog from './site-search-dialog';

declare global {
  var IS_REACT_ACT_ENVIRONMENT: boolean;
}
globalThis.IS_REACT_ACT_ENVIRONMENT = true;

let container: HTMLDivElement;
let root: Root;
const trigger = { current: null };

function render(open: boolean) {
  act(() =>
    root.render(
      <SiteSearchDialog
        open={open}
        onOpenChange={() => render(false)}
        trigger={trigger}
        locale="en"
      />,
    ),
  );
}

function type(value: string) {
  const input = document.querySelector<HTMLInputElement>('[data-testid="site-search-input"]')!;
  act(() => {
    Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')!.set!.call(input, value);
    input.dispatchEvent(new Event('input', { bubbles: true }));
  });
}

const searchEvents = () =>
  track.mock.calls.map(([name]) => name).filter((name) => name.startsWith('header_search_'));

beforeEach(() => {
  useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] });
  stubGlobal('fetch', () => new Promise(() => {}));
  track.mockClear();
  const page = document.implementation.createHTMLDocument('Throughput guide');
  page.body.innerHTML =
    '<main><h1>Throughput guide</h1><p>Throughput per GPU explained.</p></main>';
  getSiteSearchEngine('en').indexLiveDocument('/guide', page);
  container = document.createElement('div');
  document.body.append(container);
  root = createRoot(container);
});

afterEach(() => {
  act(() => root.unmount());
  container.remove();
  unstubAllGlobals();
  useRealTimers();
});

describe('header_search_queried', () => {
  it('is sent when the dialog closes before the delay, and not again after it', () => {
    render(true);
    type('throughput');
    act(() => advanceTimersByTime(200));
    render(false);
    expect(track.mock.calls.filter(([name]) => name === 'header_search_queried')).toEqual([
      ['header_search_queried', { query_length: 10, results: 1 }],
    ]);
    act(() => advanceTimersByTime(2000));
    expect(searchEvents()).toEqual(['header_search_queried']);
  });

  it('is sent before the result click that ends the search', () => {
    render(true);
    type('throughput');
    const result = document.querySelector<HTMLAnchorElement>('[data-testid="site-search-result"]')!;
    // jsdom cannot load another document.
    result.addEventListener('click', (event) => event.preventDefault());
    act(() => result.dispatchEvent(new MouseEvent('click', { bubbles: true, metaKey: true })));
    act(() => advanceTimersByTime(2000));
    expect(searchEvents()).toEqual(['header_search_queried', 'header_search_result_clicked']);
  });
});
