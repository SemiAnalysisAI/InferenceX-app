// @test-environment jsdom

import { it, expect } from 'bun:test';
import { act } from 'react';
import { createRoot } from 'react-dom/client';

import { useLanguageHref } from '@/components/header/use-language-href';
import { get, render } from '@/test/dom';
import { NewsFilters } from './news-filters';

function LanguageLink() {
  return <a href={useLanguageHref('/news')}>中文</a>;
}

it('keeps the browsed month and URL filters when switching archive tools', () => {
  const original = window.location.href;
  window.history.replaceState(null, '', '/news?engine=vllm');
  try {
    render(
      <NewsFilters
        listId="news-list"
        locale="en"
        engines={[{ value: 'vllm', label: 'vLLM' }]}
        vendors={[]}
        calendar={{
          first: '2026-10',
          last: '2026-12',
          byDate: {
            '2026-10-02': [{ id: 'a', tag: 'results', title: 'A' }],
            '2026-12-03': [
              { id: 'b', tag: 'results', title: 'B' },
              { id: 'c', tag: 'results', title: 'C' },
            ],
          },
        }}
      />,
    );
    const dates = get('[data-testid="news-calendar-trigger"]');
    const filters = get('[data-testid="news-filters-trigger"]');
    expect(dates.getAttribute('aria-expanded')).toBe('false');
    expect(filters.getAttribute('aria-expanded')).toBe('false');
    const activity = get('[data-testid="news-monthly-activity"]', dates);
    expect([...activity.querySelectorAll('rect')].map((bar) => bar.getAttribute('height'))).toEqual(
      ['12', '0', '24'],
    );
    act(() => dates.click());
    act(() => get('[data-testid="news-calendar-previous"]').click());
    act(() => filters.click());
    expect(dates.getAttribute('aria-expanded')).toBe('false');
    expect(filters.getAttribute('aria-expanded')).toBe('true');
    expect(get('[aria-label="Engine"]').textContent).toBe('vLLM');
    act(() => dates.click());
    expect(get('[aria-live="polite"] h2').textContent).toBe('November 2026');
    expect(window.location.search).toBe('?engine=vllm');
  } finally {
    window.history.replaceState(null, '', original);
  }
});

/** Waits for jsdom to finish `action`, which fires `event` on window in a later task. */
async function settleOn(event: 'hashchange' | 'popstate', action: () => void): Promise<void> {
  const { promise, resolve } = Promise.withResolvers<void>();
  window.addEventListener(event, () => resolve(), { once: true });
  act(action);
  await act(async () => {
    await promise;
  });
}

it('aligns a visible fragment after the initial filter hides preceding entries', () => {
  const original = window.location.href;
  window.history.replaceState(null, '', '/news?vendor=amd#target');
  const container = document.createElement('div');
  document.body.append(container);
  const root = createRoot(container);
  const alignments: string[] = [];
  try {
    act(() =>
      root.render(
        <>
          <NewsFilters
            listId="news-list"
            locale="en"
            engines={[]}
            vendors={[{ value: 'amd', label: 'AMD' }]}
            calendar={{ first: '2026-12', last: '2026-12', byDate: {} }}
          />
          <ol id="news-list">
            <li data-vendors="nvidia" />
            <li
              id="target"
              data-vendors="amd"
              ref={(row) => {
                if (!row) return;
                Object.defineProperty(row, 'offsetParent', { value: container });
                row.scrollIntoView = () =>
                  alignments.push(getComputedStyle(row.previousElementSibling!).display);
              }}
            />
          </ol>
        </>,
      ),
    );
    expect(alignments).toEqual(['none']);
    const clear = [...container.querySelectorAll('button')].find(
      (button) => button.textContent === 'Clear filters',
    )!;
    act(() => clear.click());
    expect(alignments).toEqual(['none']);
  } finally {
    act(() => root.unmount());
    container.remove();
    window.history.replaceState(null, '', original);
  }
});

it('reveals a calendar target by clearing only the filter hiding it', () => {
  const original = window.location.href;
  window.history.replaceState(
    null,
    '',
    '/news?engine=vllm,sglang&vendor=amd&ref=rss#2026-12-08-entry',
  );
  const container = document.createElement('div');
  document.body.append(container);
  const root = createRoot(container);
  try {
    act(() =>
      root.render(
        <>
          <LanguageLink />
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
    expect(container.querySelector('a')?.getAttribute('href')).toBe(
      `/zh/news${window.location.search}#2026-12-08-entry`,
    );
    expect(container.querySelector('[aria-label="Engine"]')?.textContent).toBe('vLLM, SGLang');
    expect(container.querySelector('[aria-label="Accelerator Vendor"]')?.textContent).toBe('All');
  } finally {
    act(() => root.unmount());
    container.remove();
    window.history.replaceState(null, '', original);
  }
});

it('preserves the linked vendor when picking multiple engines from the news dropdown', async () => {
  const originalUrl = window.location.href;
  window.history.replaceState(null, '', '/news?vendor=nvidia');
  const container = document.createElement('div');
  document.body.append(container);
  const root = createRoot(container);
  try {
    act(() =>
      root.render(
        <NewsFilters
          listId="news"
          calendar={{ first: '2026-12', last: '2026-12', byDate: {} }}
          locale="en"
          engines={[
            { value: 'vllm', label: 'vLLM' },
            { value: 'sglang', label: 'SGLang' },
          ]}
          vendors={[{ value: 'nvidia', label: 'NVIDIA' }]}
        />,
      ),
    );
    const trigger = (label: string) =>
      container.querySelector<HTMLButtonElement>(`[role="combobox"][aria-label="${label}"]`)!;
    const engine = trigger('Engine');
    expect(engine?.textContent).toBe('All');
    expect(trigger('Accelerator Vendor')?.textContent).toBe('NVIDIA');
    expect(
      [...container.querySelectorAll('[role="combobox"]')].map((el) =>
        el.getAttribute('aria-label'),
      ),
    ).toEqual(['Accelerator Vendor', 'Engine']);

    act(() => engine.click());
    expect(container.querySelector('input')).toBeNull();
    for (const label of ['vLLM', 'SGLang']) {
      const option = [...container.querySelectorAll<HTMLButtonElement>('[role="option"]')].find(
        (item) => item.textContent === label,
      )!;
      await act(() => option.click());
    }
    expect(engine.textContent).toBe('vLLM, SGLang');
    expect(Object.fromEntries(new URLSearchParams(window.location.search))).toEqual({
      vendor: 'nvidia',
      engine: 'vllm,sglang',
    });
  } finally {
    act(() => root.unmount());
    container.remove();
    window.history.replaceState(null, '', originalUrl);
  }
});

it('shows the filter of the entry Back returns to after a calendar jump', async () => {
  const original = window.location.href;
  window.history.replaceState(null, '', '/news?engine=vllm');
  const container = document.createElement('div');
  document.body.append(container);
  const root = createRoot(container);
  const styleText = () => container.querySelector('style')?.textContent ?? '';
  const clear = () =>
    [...container.querySelectorAll('button')].find(
      (button) => button.textContent === 'Clear filters',
    );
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
            vendors={[]}
            calendar={{
              first: '2026-12',
              last: '2026-12',
              byDate: { '2026-12-08': [{ id: 'entry-a', tag: 'results', title: 'A' }] },
            }}
          />
          <ol id="news-list">
            <li id="entry-a" data-engines="vllm" />
            <li id="entry-b" data-engines="sglang" />
          </ol>
        </>,
      ),
    );
    expect(styleText()).toContain('vllm');

    // The calendar day is a fragment link to a visible entry, so following it pushes an entry.
    await settleOn('hashchange', () =>
      container
        .querySelector<HTMLAnchorElement>('[data-testid="news-calendar-day-2026-12-08"]')!
        .click(),
    );
    expect(window.location.search + window.location.hash).toBe('?engine=vllm#entry-a');
    act(() => clear()!.click());
    expect(window.location.search).toBe('');
    expect(styleText()).toBe('');

    await settleOn('popstate', () => window.history.back());

    expect(window.location.search).toBe('?engine=vllm');
    expect(styleText()).toContain('vllm');
    expect(clear()).toBeDefined();
  } finally {
    act(() => root.unmount());
    container.remove();
    window.history.replaceState(null, '', original);
  }
});
