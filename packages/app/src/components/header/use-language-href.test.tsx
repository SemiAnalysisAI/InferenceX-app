// @test-environment jsdom

import { expect, it } from 'bun:test';
import { act } from 'react';
import { createRoot } from 'react-dom/client';
import { renderToString } from 'react-dom/server';

import { notifyClientSearchChange } from '@/lib/routing/client-navigation';
import { useLanguageHref } from './use-language-href';

function Toggle({ pathname }: { pathname: string }) {
  return <a href={useLanguageHref(pathname)}>Switch language</a>;
}

it('keeps the live news entry and query across calendar, filter and history changes', () => {
  const original = window.location.href;
  const list = document.createElement('ol');
  list.id = 'news-list';
  const first = '2026-12-05-entry';
  const second = '2026-12-06-entry';
  for (const id of [first, second]) {
    const row = document.createElement('li');
    row.id = id;
    list.append(row);
  }
  document.body.append(list);
  const container = document.createElement('div');
  const root = createRoot(container);
  const href = () => container.querySelector('a')?.getAttribute('href');
  try {
    window.history.replaceState(null, '', `/news?vendor=amd#${first}`);
    expect(renderToString(<Toggle pathname="/news" />)).toContain('href="/zh/news"');
    act(() => root.render(<Toggle pathname="/news" />));
    expect(href()).toBe(`/zh/news?vendor=amd#${first}`);

    window.history.replaceState(null, '', `#${second}`);
    act(() => {
      window.dispatchEvent(new HashChangeEvent('hashchange'));
    });
    expect(href()).toBe(`/zh/news?vendor=amd#${second}`);

    window.history.replaceState(null, '', `/news?ref=a%20b#${second}`);
    act(() => notifyClientSearchChange(window.location.href));
    expect(href()).toBe(`/zh/news?ref=a%20b#${second}`);

    window.history.replaceState(null, '', `/zh/news#${first}`);
    act(() => root.render(<Toggle pathname="/zh/news" />));
    expect(href()).toBe(`/news#${first}`);
    for (const fragment of ['#missing', '#news-list', '#%ZZ', '']) {
      window.history.replaceState(null, '', `/zh/news?ref=rss${fragment}`);
      act(() => {
        window.dispatchEvent(new PopStateEvent('popstate'));
      });
      expect(href()).toBe('/news?ref=rss');
    }

    window.history.replaceState(null, '', `/about?ref=rss#${first}`);
    act(() => root.render(<Toggle pathname="/about" />));
    expect(href()).toBe('/zh/about?ref=rss');
  } finally {
    act(() => root.unmount());
    list.remove();
    window.history.replaceState(null, '', original);
  }
});
