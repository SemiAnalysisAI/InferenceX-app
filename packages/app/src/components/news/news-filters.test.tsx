// @test-environment jsdom

import { it, expect } from 'bun:test';
import { act } from 'react';
import { createRoot } from 'react-dom/client';

import { NewsFilters } from './news-filters';

it('reveals a calendar target by clearing only the filter hiding it', () => {
  const original = window.location.href;
  window.history.replaceState(null, '', '/news?engine=vllm,sglang&vendor=amd&ref=rss');
  const container = document.createElement('div');
  document.body.append(container);
  const root = createRoot(container);
  try {
    act(() =>
      root.render(
        <>
          <NewsFilters
            listId="news-list"
            locale="en"
            engines={[
              { value: 'vllm', label: 'vLLM' },
              { value: 'sglang', label: 'SGLang' },
            ]}
            vendors={[{ value: 'amd', label: 'AMD' }]}
            calendar={{
              first: '2026-12',
              last: '2026-12',
              byDate: {
                '2026-12-08': [{ id: '2026-12-08-entry', title: 'Update', tag: 'feature' }],
              },
            }}
          />
          <ol id="news-list">
            <li id="2026-12-08-entry" data-engines="sglang" data-vendors="nvidia" />
          </ol>
        </>,
      ),
    );
    const row = container.querySelector('li')!;
    expect(getComputedStyle(row).display).toBe('none');
    const day = container.querySelector<HTMLAnchorElement>('a[href="#2026-12-08-entry"]')!;
    // jsdom cannot perform the browser's fragment navigation.
    day.addEventListener('click', (event) => event.preventDefault(), { once: true });
    act(() => day.click());
    expect(getComputedStyle(row).display).not.toBe('none');
    expect(new URLSearchParams(window.location.search).get('engine')).toBe('vllm,sglang');
    expect(window.location.search).not.toContain('vendor');
    expect(window.location.search).toContain('ref=rss');
    expect(container.querySelectorAll('[aria-pressed="true"]')).toHaveLength(2);
  } finally {
    act(() => root.unmount());
    container.remove();
    window.history.replaceState(null, '', original);
  }
});
